import { network } from "hardhat";

async function main() {
  const tokenAddress = process.env.DESTINATION_TOKEN_ADDRESS;
  if (!tokenAddress) {
    throw new Error("DESTINATION_TOKEN_ADDRESS is required");
  }

  const eid = Number(process.env.DESTINATION_EID ?? "30101");
  if (!Number.isInteger(eid) || eid <= 0) {
    throw new Error("DESTINATION_EID must be a positive integer");
  }

  const { viem } = await network.create();
  const [admin] = await viem.getWalletClients();

  const token = await viem.getContractAt(
    "PlayChainToken",
    tokenAddress as `0x${string}`,
  );
  const adapter = await viem.deployContract("DestinationTokenAdapter", [
    tokenAddress as `0x${string}`,
    eid,
    admin.account.address,
  ]);

  const bridgeRole = await token.read.BRIDGE_ROLE();
  await token.write.grantRole([bridgeRole, adapter.address]);

  console.log(
    JSON.stringify(
      {
        network: process.env.HARDHAT_NETWORK ?? "default",
        token: tokenAddress,
        localEid: eid,
        adapter: adapter.address,
        bridgeRole,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
