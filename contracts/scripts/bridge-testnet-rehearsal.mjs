import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { defineChain } from "viem";

/**
 * Phase 13.4 bridge rehearsal.
 *
 * Exercises the real contract sequence (lock -> credit/mint -> burn ->
 * release, duplicate-message rejection, failed-message retry and supply
 * accounting) against a Hardhat local node. Live testnet bridge execution
 * additionally requires LayerZero endpoint/peer/DVN wiring and funded wallets.
 */
const CONTRACTS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const PORT = 8545;
const RPC = `http://127.0.0.1:${PORT}`;
const DEPLOYER = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const CHAIN = defineChain({
  id: 31337,
  name: "Hardhat Staging Rehearsal",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [RPC] } },
});
const publicClient = createPublicClient({ chain: CHAIN, transport: http(RPC) });
const deployer = createWalletClient({
  account: DEPLOYER,
  chain: CHAIN,
  transport: http(RPC),
});

function runHardhat(args, env = {}) {
  const result = spawnSync("npx.cmd", ["hardhat", ...args], {
    cwd: CONTRACTS,
    shell: true,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  if (result.status !== 0) {
    throw new Error(
      `hardhat ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`,
    );
  }
  return result.stdout;
}

function readArtifact(name) {
  return JSON.parse(
    readFileSync(
      path.join(
        CONTRACTS,
        "artifacts",
        "contracts",
        `${name}.sol`,
        `${name}.json`,
      ),
      "utf8",
    ),
  );
}

async function waitForRpc() {
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await publicClient.getChainId()) === 31337) return;
    } catch {
      // node still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Hardhat node did not start");
}

async function main() {
  const steps = [];
  const check = (name, detail) => {
    steps.push({ name, status: "PASS", detail });
    console.log(`PASS  ${name}${detail ? ` â€” ${detail}` : ""}`);
  };

  // Hold our own Hardhat node open for the whole rehearsal.
  const hardhatNode = spawn(
    "npx.cmd",
    ["hardhat", "node", "--port", String(PORT)],
    { cwd: CONTRACTS, shell: true, stdio: "ignore" },
  );

  try {
    await waitForRpc();
    runHardhat(["compile"]);
    const output = runHardhat(
      [
        "run",
        path.join(CONTRACTS, "scripts", "local-bridge-fixture.mjs"),
        "--network",
        "localhost",
      ],
      { HARDHAT_NETWORK: "localhost" },
    );
    const addresses = JSON.parse(output.trim().split("\n").at(-1));
    const sender = deployer.account.address;

    const tokenAbi = readArtifact("PlayChainToken").abi;
    const sourceAbi = readArtifact("GateLayerTokenAdapter").abi;
    const destAbi = readArtifact("DestinationTokenAdapter").abi;
    const original = { address: addresses.originalToken, abi: tokenAbi };
    const source = { address: addresses.sourceAdapter, abi: sourceAbi };
    const wrapped = { address: addresses.destinationToken, abi: tokenAbi };
    const dest = { address: addresses.destinationAdapter, abi: destAbi };

    const amount = parseUnits("10", 18);
    await deployer.writeContract({
      ...original,
      functionName: "mint",
      args: [sender, amount],
    });
    await deployer.writeContract({
      ...original,
      functionName: "approve",
      args: [source.address, amount],
    });

    const sourceEid = 40389;
    const destinationEid = 40161;
    const nonce = 1n;

    // 1. Lock-and-mint
    await deployer.writeContract({
      ...source,
      functionName: "depositAndLock",
      args: [amount, destinationEid, nonce],
    });
    // Read the exact messageId emitted by the contract for this lock.
    const lockMessageId = await publicClient.readContract({
      ...source,
      functionName: "outgoing",
      args: [sender, nonce],
    });
    const messageId = Array.isArray(lockMessageId)
      ? lockMessageId[4]
      : lockMessageId.messageId;
    await deployer.writeContract({
      ...dest,
      functionName: "credit",
      args: [sender, sourceEid, amount, messageId],
    });
    const locked = await publicClient.readContract({
      ...original,
      functionName: "balanceOf",
      args: [source.address],
    });
    const minted = await publicClient.readContract({
      ...wrapped,
      functionName: "balanceOf",
      args: [sender],
    });
    assert.equal(locked, amount);
    assert.equal(minted, amount);
    check("lock-and-mint", `locked=${locked}, minted=${minted}`);

    // 2. Duplicate message rejection
    let duplicateRejected = false;
    try {
      await deployer.writeContract({
        ...dest,
        functionName: "credit",
        args: [sender, sourceEid, amount, messageId],
      });
    } catch {
      duplicateRejected = true;
    }
    assert.equal(duplicateRejected, true);
    check("duplicate message rejected", messageId.slice(0, 18));

    // 3. Burn-and-release with failed-message handling and retry
    await deployer.writeContract({
      ...wrapped,
      functionName: "approve",
      args: [dest.address, amount],
    });
    await deployer.writeContract({
      ...dest,
      functionName: "debit",
      args: [amount, sourceEid, 1n],
    });
    await deployer.writeContract({ ...source, functionName: "pause" });
    let failedDeliveryBlocked = false;
    try {
      await deployer.writeContract({
        ...source,
        functionName: "release",
        args: [sender, 1n, messageId],
      });
    } catch {
      failedDeliveryBlocked = true;
    }
    assert.equal(failedDeliveryBlocked, true);
    check("failed message handling", "paused adapter blocks release");

    await deployer.writeContract({ ...source, functionName: "unpause" });
    await deployer.writeContract({
      ...source,
      functionName: "release",
      args: [sender, 1n, messageId],
    });
    const finalLock = await publicClient.readContract({
      ...original,
      functionName: "balanceOf",
      args: [source.address],
    });
    const finalWrapped = await publicClient.readContract({
      ...wrapped,
      functionName: "balanceOf",
      args: [sender],
    });
    assert.equal(finalLock, 0n);
    assert.equal(finalWrapped, 0n);
    check(
      "retry after failure + supply accounting",
      "source lock=0, wrapped=0",
    );
  } finally {
    hardhatNode.kill("SIGTERM");
  }
  return steps;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
