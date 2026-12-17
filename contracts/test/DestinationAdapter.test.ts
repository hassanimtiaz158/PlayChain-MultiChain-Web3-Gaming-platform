import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

describe("DestinationTokenAdapter", () => {
  it("receives messages, mints tokens and burns on return", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const adapter = await viem.deployContract("DestinationTokenAdapter", [
      token.address,
      30101,
      admin.account.address,
    ]);

    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, adapter.address]);

    const messageId = `0x${"11".repeat(32)}` as `0x${string}`;
    await adapter.write.credit([
      player.account.address,
      30389,
      500n,
      messageId,
    ]);
    assert.equal(await token.read.balanceOf([player.account.address]), 500n);
    assert.equal(await token.read.totalSupply(), 500n);

    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 500n, messageId]),
    );

    await assert.rejects(
      adapter.write.debit([100n, 30389, 1n], { account: player.account }),
    );

    await token.write.approve([adapter.address, 200n], {
      account: player.account,
    });
    await adapter.write.debit([200n, 30389, 1n], { account: player.account });

    assert.equal(await token.read.balanceOf([player.account.address]), 300n);
    assert.equal(await token.read.totalSupply(), 300n);
    await assert.rejects(
      adapter.write.debit([1n, 30389, 1n], { account: player.account }),
    );
  });

  it("restricts message reception and pauses operations", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const adapter = await viem.deployContract("DestinationTokenAdapter", [
      token.address,
      30102,
      admin.account.address,
    ]);
    assert.equal(await adapter.read.localEid(), 30102);

    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, adapter.address]);

    const messageId = `0x${"22".repeat(32)}` as `0x${string}`;
    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 10n, messageId], {
        account: player.account,
      }),
    );

    await adapter.write.pause();
    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 10n, messageId]),
    );
    await adapter.write.unpause();
  });
});
