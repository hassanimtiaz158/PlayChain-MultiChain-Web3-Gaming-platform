import { network } from "hardhat";

async function main() {
  const tokenAddress = process.env.ORIGINAL_TOKEN_ADDRESS;
  if (!tokenAddress) {
    throw new Error("ORIGINAL_TOKEN_ADDRESS is required");
  }

  const { viem } = await network.create();
  const [admin] = await viem.getWalletClients();

  const adapter = await viem.deployContract("GateLayerTokenAdapter", [
    tokenAddress as `0x${string}`,
    admin.account.address,
  ]);

  console.log(
    JSON.stringify(
      {
        network: process.env.HARDHAT_NETWORK ?? "default",
        originalToken: tokenAddress,
        adapter: adapter.address,
        releaseRole: await adapter.read.RELEASE_ROLE(),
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
