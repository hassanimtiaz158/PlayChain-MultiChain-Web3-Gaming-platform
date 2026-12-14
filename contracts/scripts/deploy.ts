import { network } from "hardhat";

async function main() {
  const { viem } = await network.create();
  const [deployer] = await viem.getWalletClients();

  const token = await viem.deployContract("PlayChainToken", [
    deployer.account.address,
  ]);
  const economy = await viem.deployContract("GameEconomy", [
    token.address,
    deployer.account.address,
  ]);

  const bridgeRole = await token.read.BRIDGE_ROLE();
  await token.write.grantRole([bridgeRole, deployer.account.address]);

  console.log(
    JSON.stringify(
      {
        network: process.env.HARDHAT_NETWORK ?? "default",
        deployer: deployer.account.address,
        playChainToken: token.address,
        gameEconomy: economy.address,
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
