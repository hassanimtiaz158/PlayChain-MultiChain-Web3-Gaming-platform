import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { network } from "hardhat";
import { keccak256, toHex } from "viem";
import {
  STAGING_CHAINS,
  stagingRpc,
} from "../../deploy/staging/staging-chains.mjs";

/**
 * Phase 13 testnet deployment + role configuration.
 *
 * Run from contracts/ with:
 *   HARDHAT_NETWORK=sepolia node scripts/deploy-staging.mjs
 *   HARDHAT_NETWORK=bscTestnet node scripts/deploy-staging.mjs
 *
 * Required env: DEPLOYER_PRIVATE_KEY, <network>_RPC_URL.
 * Optional env: STAGING_ADMIN_ADDRESS (multisig / operations owner),
 *               ORIGINAL_TOKEN_ADDRESS / DESTINATION_TOKEN_ADDRESS /
 *               DESTINATION_ADAPTER_ADDRESS / DESTINATION_EID.
 *
 * Writes deployment JSON to contracts/deployments/staging-<network>.json
 * (gitignored via deployments/localhost pattern? No — deployments/staging-*
 * is intentionally written outside tracked code; keep secrets out of it).
 */
const CHAIN_BY_NETWORK = {
  sepolia: "ethereum",
  bscTestnet: "bsc",
  gatelayerTestnet: "gatelayer",
};

async function main() {
  const networkName = process.env.HARDHAT_NETWORK;
  const chainKey = CHAIN_BY_NETWORK[networkName];
  if (!chainKey) {
    throw new Error(
      `Unsupported staging network "${networkName}". Use sepolia, bscTestnet or gatelayerTestnet.`,
    );
  }
  const chain = STAGING_CHAINS[chainKey];
  const rpc = stagingRpc(chainKey);
  if (!rpc) {
    throw new Error(`${chain.rpcEnv} is required for ${chain.name}`);
  }

  const { viem } = await network.create();
  const [deployer] = await viem.getWalletClients();
  const admin = process.env.STAGING_ADMIN_ADDRESS || deployer.account.address;
  const bridgeRole = keccak256(toHex("BRIDGE_ROLE"));
  const defaultAdminRole = keccak256(toHex("DEFAULT_ADMIN_ROLE"));
  const releaseRole = keccak256(toHex("RELEASE_ROLE"));
  const messageRole = keccak256(toHex("MESSAGE_ROLE"));

  const deployment = {
    network: networkName,
    chainKey,
    chainId: chain.id,
    eid: chain.eid,
    deployer: deployer.account.address,
    admin,
    timestamp: new Date().toISOString(),
    contracts: {},
  };

  if (chainKey === "gatelayer") {
    const tokenAddress = process.env.ORIGINAL_TOKEN_ADDRESS;
    if (!tokenAddress) {
      throw new Error(
        "ORIGINAL_TOKEN_ADDRESS is required for GateLayer testnet",
      );
    }
    const adapter = await viem.deployContract("GateLayerTokenAdapter", [
      tokenAddress,
      admin,
    ]);
    deployment.contracts.originalToken = tokenAddress;
    deployment.contracts.gateLayerAdapter = adapter.address;
    deployment.roles = { releaseRole, messageRole, defaultAdminRole };
  } else {
    const token = await viem.deployContract("PlayChainToken", [admin]);
    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin,
    ]);
    await token.write.grantRole([bridgeRole, admin]);

    const adapter = await viem.deployContract("DestinationTokenAdapter", [
      token.address,
      chain.eid,
      admin,
    ]);
    await token.write.grantRole([bridgeRole, adapter.address]);
    await adapter.write.grantRole([messageRole, admin]);

    const configuredAdapter = process.env.DESTINATION_ADAPTER_ADDRESS;
    if (configuredAdapter) {
      await token.write.grantRole([bridgeRole, configuredAdapter]);
    }

    deployment.contracts.playChainToken = token.address;
    deployment.contracts.gameEconomy = economy.address;
    deployment.contracts.destinationAdapter = adapter.address;
    deployment.roles = {
      bridgeRole,
      messageRole,
      defaultAdminRole,
      gameRole: keccak256(toHex("GAME_ROLE")),
      configRole: keccak256(toHex("CONFIG_ROLE")),
    };
  }

  const outDir = path.resolve(process.cwd(), "deployments");
  const outFile = path.join(outDir, `staging-${networkName}.json`);
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(deployment, null, 2)}\n`);
  console.log(JSON.stringify(deployment, null, 2));
  console.log(`Deployment written to ${outFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
