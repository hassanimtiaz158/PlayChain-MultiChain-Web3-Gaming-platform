import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

describe("GameEconomy", () => {
  it("handles payments, rewards, upgrades and boosts", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);

    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin.account.address,
    ]);

    await token.write.approve([economy.address, 500n], {
      account: player.account,
    });

    await economy.write.pay([100n], { account: player.account });
    assert.equal(await token.read.balanceOf([economy.address]), 100n);

    await economy.write.reward([player.account.address, 50n]);
    assert.equal(await token.read.balanceOf([player.account.address]), 950n);

    await economy.write.buyUpgrade([100n], { account: player.account });
    assert.equal(await economy.read.upgradeLevel([player.account.address]), 1n);

    await economy.write.activateBoost([100n, 3600n], {
      account: player.account,
    });
    const until = (await economy.read.boostUntil([
      player.account.address,
    ])) as bigint;
    assert.ok(until > 0n);
  });
});
