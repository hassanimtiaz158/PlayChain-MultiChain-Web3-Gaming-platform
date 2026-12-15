import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

describe("Bridge lockbox (lock and release)", () => {
  it("approves, locks and releases tokens with role control", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);

    const lockbox = await viem.deployContract("MockBridgeLockbox", [
      token.address,
      admin.account.address,
    ]);

    await token.write.approve([lockbox.address, 400n], {
      account: player.account,
    });
    await lockbox.write.lock([400n], { account: player.account });

    assert.equal(await token.read.balanceOf([lockbox.address]), 400n);
    assert.equal(await lockbox.read.locked([player.account.address]), 400n);

    const releaseRole = await lockbox.read.RELEASE_ROLE();
    await assert.rejects(
      lockbox.write.release([player.account.address, 100n], {
        account: player.account,
      }),
    );

    await lockbox.write.grantRole([releaseRole, admin.account.address]);
    await lockbox.write.release([player.account.address, 100n]);
    assert.equal(await token.read.balanceOf([lockbox.address]), 300n);
    assert.equal(await lockbox.read.locked([player.account.address]), 300n);
  });

  it("rejects locking without approval, zero amounts and over-release", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 100n]);

    const lockbox = await viem.deployContract("MockBridgeLockbox", [
      token.address,
      admin.account.address,
    ]);

    await assert.rejects(
      lockbox.write.lock([10n], { account: player.account }),
    );
    await assert.rejects(lockbox.write.lock([0n], { account: player.account }));

    await token.write.approve([lockbox.address, 100n], {
      account: player.account,
    });
    await lockbox.write.lock([100n], { account: player.account });
    await assert.rejects(lockbox.write.release([player.account.address, 101n]));
  });
});
