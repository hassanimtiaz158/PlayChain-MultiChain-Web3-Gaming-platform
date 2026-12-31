import { network } from "hardhat";

/** Deploys a complete local bridge fixture for Phase 13 rehearsal. */
async function main() {
  const { viem } = await network.create();
  const [admin] = await viem.getWalletClients();
  const token = await viem.deployContract("PlayChainToken", [
    admin.account.address,
  ]);
  const source = await viem.deployContract("GateLayerTokenAdapter", [
    token.address,
    admin.account.address,
  ]);
  const destination = await viem.deployContract("PlayChainToken", [
    admin.account.address,
  ]);
  const destAdapter = await viem.deployContract("DestinationTokenAdapter", [
    destination.address,
    40161,
    admin.account.address,
  ]);
  const bridgeRole = await token.read.BRIDGE_ROLE();
  await token.write.grantRole([bridgeRole, admin.account.address]);
  await token.write.grantRole([bridgeRole, source.address]);
  await token.write.grantRole([bridgeRole, destAdapter.address]);
  await destination.write.grantRole([bridgeRole, destAdapter.address]);
  await destination.write.grantRole([bridgeRole, admin.account.address]);

  console.log(
    JSON.stringify({
      originalToken: token.address,
      sourceAdapter: source.address,
      destinationToken: destination.address,
      destinationAdapter: destAdapter.address,
    }),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
