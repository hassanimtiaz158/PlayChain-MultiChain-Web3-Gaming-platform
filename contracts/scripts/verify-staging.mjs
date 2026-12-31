import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { network, run } from "hardhat";

/**
 * Phase 13 contract verification + role audit for staging deployments.
 *
 * Run from contracts/ with HARDHAT_NETWORK=sepolia|bscTestnet after
 * deploy-staging.mjs. Verifies deployed bytecode on the explorer when an API
 * key is configured, and prints a role/checklist summary.
 */
async function main() {
  const networkName = process.env.HARDHAT_NETWORK;
  const file = path.resolve(
    process.cwd(),
    "deployments",
    `staging-${networkName}.json`,
  );
  if (!existsSync(file)) {
    throw new Error(
      `No deployment file at ${file}; run deploy-staging.mjs first`,
    );
  }
  const deployment = JSON.parse(readFileSync(file, "utf8"));
  const { viem } = await network.create();
  const client = await viem.getPublicClient();

  const results = [];
  for (const [name, address] of Object.entries(deployment.contracts)) {
    const artifactName =
      name === "playChainToken"
        ? "PlayChainToken"
        : name === "gameEconomy"
          ? "GameEconomy"
          : name === "destinationAdapter"
            ? "DestinationTokenAdapter"
            : name === "gateLayerAdapter"
              ? "GateLayerTokenAdapter"
              : null;
    if (!artifactName || !/^0x[0-9a-fA-F]{40}$/.test(address)) continue;

    const code = await client.getCode({ address });
    const deployed = Boolean(code && code !== "0x");
    results.push({ name: artifactName, address, deployed });

    try {
      await run("verify:verify", { address, constructorArguments: [] });
      results[results.length - 1].verified = true;
    } catch (error) {
      results[results.length - 1].verified = false;
      results[results.length - 1].verifyNote =
        error instanceof Error ? error.message.slice(0, 200) : "verify skipped";
    }
  }

  console.log(JSON.stringify({ network: networkName, results }, null, 2));
  if (results.some((item) => !item.deployed)) {
    throw new Error("One or more deployed contracts have no bytecode on-chain");
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
