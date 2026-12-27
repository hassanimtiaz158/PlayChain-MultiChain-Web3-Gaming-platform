import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

describe("GameEconomy", () => {
  it("handles payments, purchases, rewards, upgrades and boosts", async () => {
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

    await economy.write.setPackagePrice([1n, 50n]);
    await economy.write.setUpgradePrice([2n, 100n]);
    await economy.write.setBoostPrice([3n, 100n]);
    await economy.write.setBoostDuration([3n, 3_600n]);
    await economy.write.setRewardAmount([4n, 50n]);

    await token.write.approve([economy.address, 1_000n], {
      account: player.account,
    });

    await economy.write.pay([100n, 1n], { account: player.account });
    await economy.write.purchase([1n, 2n], { account: player.account });
    await economy.write.reward([player.account.address, 4n, 3n]);
    await economy.write.buyUpgrade([2n, 4n], { account: player.account });
    await economy.write.activateBoost([3n, 5n], {
      account: player.account,
    });

    assert.equal(await token.read.balanceOf([economy.address]), 300n);
    assert.equal(await token.read.balanceOf([player.account.address]), 700n);
    assert.equal(await economy.read.upgradeLevel([player.account.address]), 1n);
    const until = (await economy.read.boostUntil([
      player.account.address,
    ])) as bigint;
    assert.ok(until > 0n);
  });

  it("rejects replayed nonces", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin.account.address,
    ]);
    await economy.write.setPackagePrice([1n, 50n]);

    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 200n]);
    await token.write.approve([economy.address, 200n], {
      account: player.account,
    });

    await economy.write.purchase([1n, 1n], { account: player.account });
    await assert.rejects(
      economy.write.purchase([1n, 1n], { account: player.account }),
    );
    assert.equal(await economy.read.lastNonce([player.account.address]), 1n);
  });

  it("restricts configuration to admins and pauses operations", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin.account.address,
    ]);

    await assert.rejects(
      economy.write.setPackagePrice([1n, 50n], { account: player.account }),
    );
    await assert.rejects(
      economy.write.purchase([99n, 1n], { account: player.account }),
    );
    await assert.rejects(
      economy.write.pay([0n, 2n], { account: player.account }),
    );

    await economy.write.setRewardAmount([1n, 10n]);
    await assert.rejects(
      economy.write.reward([player.account.address, 1n, 3n], {
        account: player.account,
      }),
    );

    await economy.write.pause();
    await assert.rejects(
      economy.write.pay([1n, 1n], { account: player.account }),
    );
    await economy.write.unpause();
  });
});
