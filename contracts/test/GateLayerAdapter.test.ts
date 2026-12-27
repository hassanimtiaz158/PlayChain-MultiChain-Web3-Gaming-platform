import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

type Outgoing = readonly [
  user: `0x${string}`,
  destinationEid: number,
  amount: bigint,
  timestamp: bigint,
  messageId: `0x${string}`,
  status: number,
];

describe("GateLayerTokenAdapter", () => {
  it("accepts, locks, tracks and releases original tokens", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);

    const adapter = await viem.deployContract("GateLayerTokenAdapter", [
      token.address,
      admin.account.address,
    ]);

    await token.write.approve([adapter.address, 100n], {
      account: player.account,
    });
    await adapter.write.depositAndLock([100n, 30101, 1n], {
      account: player.account,
    });

    assert.equal(await token.read.balanceOf([adapter.address]), 100n);
    assert.equal(await adapter.read.lockedBalance(), 100n);

    const record = (await adapter.read.outgoing([
      player.account.address,
      1n,
    ])) as unknown as Outgoing;
    assert.equal(record[0].toLowerCase(), player.account.address.toLowerCase());
    assert.equal(record[1], 30101);
    assert.equal(record[2], 100n);
    assert.equal(record[5], 0);

    await assert.rejects(
      adapter.write.depositAndLock([100n, 30101, 1n], {
        account: player.account,
      }),
    );

    await assert.rejects(
      adapter.write.release([player.account.address, 1n, record[4]], {
        account: player.account,
      }),
    );

    await adapter.write.release([player.account.address, 1n, record[4]]);
    assert.equal(await token.read.balanceOf([player.account.address]), 1_000n);
    assert.equal(await adapter.read.lockedBalance(), 0n);

    const released = (await adapter.read.outgoing([
      player.account.address,
      1n,
    ])) as unknown as Outgoing;
    assert.equal(released[5], 1);
    await assert.rejects(
      adapter.write.release([player.account.address, 1n, record[4]]),
    );
  });

  it("rejects invalid amounts and pauses deposits", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const adapter = await viem.deployContract("GateLayerTokenAdapter", [
      token.address,
      admin.account.address,
    ]);

    await assert.rejects(
      adapter.write.depositAndLock([0n, 30101, 1n], {
        account: player.account,
      }),
    );

    await adapter.write.pause();
    await assert.rejects(
      adapter.write.depositAndLock([1n, 30101, 2n], {
        account: player.account,
      }),
    );
    await adapter.write.unpause();
  });
});
