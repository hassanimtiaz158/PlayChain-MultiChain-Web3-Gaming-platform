import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;
const ZERO_MESSAGE_ID = `0x${"00".repeat(32)}` as const;

type Outgoing = readonly [
  user: `0x${string}`,
  destinationEid: number,
  amount: bigint,
  timestamp: bigint,
  messageId: `0x${string}`,
  status: number,
];

describe("Smart contract unit, access-control and pause coverage", () => {
  it("PlayChainToken enforces role separation and emergency pause controls", async () => {
    const { viem } = await network.create();
    const [admin, bridge, player, spender] = await viem.getWalletClients();

    await assert.rejects(viem.deployContract("PlayChainToken", [ZERO_ADDRESS]));

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    const adminRole = await token.read.DEFAULT_ADMIN_ROLE();

    assert.equal(
      await token.read.hasRole([adminRole, admin.account.address]),
      true,
    );
    assert.equal(
      await token.read.hasRole([bridgeRole, bridge.account.address]),
      false,
    );

    await assert.rejects(
      token.write.mint([player.account.address, 100n], {
        account: bridge.account,
      }),
    );
    await assert.rejects(
      token.write.burnFrom([player.account.address, 1n], {
        account: bridge.account,
      }),
    );
    await assert.rejects(
      token.write.grantRole([bridgeRole, bridge.account.address], {
        account: player.account,
      }),
    );

    await token.write.grantRole([bridgeRole, bridge.account.address]);
    await token.write.mint([player.account.address, 1_000n], {
      account: bridge.account,
    });
    await token.write.approve([bridge.account.address, 400n], {
      account: player.account,
    });

    // Non-admin holders of operational roles cannot pause or unpause.
    await assert.rejects(token.write.pause([], { account: bridge.account }));
    await assert.rejects(token.write.pause([], { account: player.account }));
    await token.write.pause();

    await assert.rejects(
      token.write.mint([player.account.address, 10n], {
        account: bridge.account,
      }),
    );
    await assert.rejects(
      token.write.burnFrom([player.account.address, 10n], {
        account: bridge.account,
      }),
    );
    await assert.rejects(
      token.write.transfer([spender.account.address, 10n], {
        account: player.account,
      }),
    );
    await assert.rejects(
      token.write.transferFrom(
        [player.account.address, spender.account.address, 10n],
        { account: spender.account },
      ),
    );
    assert.equal(await token.read.totalSupply(), 1_000n);
    assert.equal(await token.read.balanceOf([player.account.address]), 1_000n);

    await token.write.unpause();
    await assert.rejects(
      token.write.burnFrom([player.account.address, 401n], {
        account: bridge.account,
      }),
    );
    await token.write.burnFrom([player.account.address, 400n], {
      account: bridge.account,
    });
    assert.equal(await token.read.totalSupply(), 600n);
    assert.equal(await token.read.balanceOf([player.account.address]), 600n);
    assert.equal(
      await token.read.allowance([
        player.account.address,
        bridge.account.address,
      ]),
      0n,
    );
  });

  it("GameEconomy separates configuration, game rewards and player operations", async () => {
    const { viem } = await network.create();
    const [admin, game, player, other, outsider] =
      await viem.getWalletClients();

    await assert.rejects(
      viem.deployContract("GameEconomy", [ZERO_ADDRESS, admin.account.address]),
    );

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    await assert.rejects(
      viem.deployContract("GameEconomy", [token.address, ZERO_ADDRESS]),
    );
    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin.account.address,
    ]);

    const bridgeRole = await token.read.BRIDGE_ROLE();
    const gameRole = await economy.read.GAME_ROLE();
    const configRole = await economy.read.CONFIG_ROLE();

    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 10_000n]);
    await token.write.mint([other.account.address, 10_000n]);

    // Configuration is restricted to CONFIG_ROLE / DEFAULT_ADMIN_ROLE.
    for (const action of [
      () =>
        economy.write.setPackagePrice([1n, 50n], {
          account: outsider.account,
        }),
      () =>
        economy.write.setUpgradePrice([2n, 100n], {
          account: player.account,
        }),
      () =>
        economy.write.setBoostPrice([3n, 100n], {
          account: outsider.account,
        }),
      () =>
        economy.write.setBoostDuration([3n, 3_600n], {
          account: outsider.account,
        }),
      () =>
        economy.write.setRewardAmount([4n, 50n], {
          account: player.account,
        }),
    ]) {
      await assert.rejects(action());
    }

    await economy.write.setPackagePrice([1n, 50n]);
    await economy.write.setUpgradePrice([2n, 100n]);
    await economy.write.setBoostPrice([3n, 100n]);
    await economy.write.setBoostDuration([3n, 3_600n]);
    await economy.write.setRewardAmount([4n, 50n]);

    assert.equal(await economy.read.upgradePrices([2n]), 100n);
    assert.equal(await economy.read.boostDurations([3n]), 3_600n);
    assert.equal(
      await economy.read.hasRole([configRole, admin.account.address]),
      true,
    );

    // Reward calls require GAME_ROLE and reject zero recipients.
    await assert.rejects(
      economy.write.reward([player.account.address, 4n, 1n], {
        account: player.account,
      }),
    );
    await assert.rejects(economy.write.reward([ZERO_ADDRESS, 4n, 1n]));
    await economy.write.grantRole([gameRole, game.account.address]);

    // Nonces are isolated per player: both players can use nonce 1.
    await token.write.approve([economy.address, 1_000n], {
      account: player.account,
    });
    await token.write.approve([economy.address, 1_000n], {
      account: other.account,
    });

    await economy.write.pay([10n, 1n], { account: player.account });
    await economy.write.pay([20n, 1n], { account: other.account });
    assert.equal(await economy.read.lastNonce([player.account.address]), 1n);
    assert.equal(await economy.read.lastNonce([other.account.address]), 1n);

    await assert.rejects(
      economy.write.purchase([1n, 1n], { account: player.account }),
    );
    await assert.rejects(
      economy.write.purchase([99n, 2n], { account: player.account }),
    );

    // A failed transfer does not consume the player's nonce.
    await economy.write.purchase([1n, 2n], { account: player.account });
    assert.equal(await economy.read.lastNonce([player.account.address]), 2n);

    await assert.rejects(economy.write.setBoostDuration([3n, 0n]));
    await assert.rejects(
      economy.write.activateBoost([3n, 3n], { account: outsider.account }),
    );
    await economy.write.activateBoost([3n, 3n], { account: player.account });
    assert.equal(await economy.read.lastNonce([player.account.address]), 3n);
    const boostUntil = (await economy.read.boostUntil([
      player.account.address,
    ])) as bigint;
    assert.ok(boostUntil > 0n);

    await assert.rejects(
      economy.write.activateBoost([3n, 3n], { account: player.account }),
    );
    await assert.rejects(
      economy.write.activateBoost([99n, 4n], { account: player.account }),
    );

    // Reward funds come from the economy contract balance and require GAME_ROLE.
    assert.equal(await token.read.balanceOf([economy.address]), 180n);
    await economy.write.reward([player.account.address, 4n, 4n], {
      account: game.account,
    });
    assert.equal(await token.read.balanceOf([economy.address]), 130n);

    // Every token-moving operation is blocked while paused.
    await economy.write.pause();
    for (const action of [
      () => economy.write.pay([1n, 5n], { account: player.account }),
      () => economy.write.purchase([1n, 5n], { account: player.account }),
      () =>
        economy.write.reward([player.account.address, 4n, 5n], {
          account: game.account,
        }),
      () => economy.write.buyUpgrade([2n, 5n], { account: player.account }),
      () => economy.write.activateBoost([3n, 5n], { account: player.account }),
    ]) {
      await assert.rejects(action());
    }
    await assert.rejects(economy.write.pause([], { account: player.account }));
    await assert.rejects(economy.write.unpause([], { account: game.account }));
    await economy.write.unpause();
    await economy.write.pay([10n, 5n], { account: player.account });
    assert.equal(await economy.read.lastNonce([player.account.address]), 5n);
  });

  it("GateLayerTokenAdapter isolates per-user nonces and validates releases", async () => {
    const { viem } = await network.create();
    const [admin, player, other, outsider] = await viem.getWalletClients();

    await assert.rejects(
      viem.deployContract("GateLayerTokenAdapter", [
        ZERO_ADDRESS,
        admin.account.address,
      ]),
    );
    await assert.rejects(
      viem.deployContract("GateLayerTokenAdapter", [
        ZERO_ADDRESS,
        ZERO_ADDRESS,
      ]),
    );

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000n]);
    await token.write.mint([other.account.address, 1_000n]);

    const adapter = await viem.deployContract("GateLayerTokenAdapter", [
      token.address,
      admin.account.address,
    ]);

    await token.write.approve([adapter.address, 1_000n], {
      account: player.account,
    });
    await token.write.approve([adapter.address, 1_000n], {
      account: other.account,
    });

    await assert.rejects(
      adapter.write.depositAndLock([0n, 30101, 1n], {
        account: player.account,
      }),
    );
    await assert.rejects(
      adapter.write.depositAndLock([10n, 0, 1n], {
        account: player.account,
      }),
    );
    await assert.rejects(
      adapter.write.depositAndLock([10n, 30101, 0n], {
        account: player.account,
      }),
    );

    await adapter.write.depositAndLock([100n, 30101, 1n], {
      account: player.account,
    });
    // Same nonce from a different user must not overwrite the first record.
    await adapter.write.depositAndLock([250n, 30102, 1n], {
      account: other.account,
    });

    const first = (await adapter.read.outgoing([
      player.account.address,
      1n,
    ])) as unknown as Outgoing;
    const second = (await adapter.read.outgoing([
      other.account.address,
      1n,
    ])) as unknown as Outgoing;
    assert.equal(first[0].toLowerCase(), player.account.address.toLowerCase());
    assert.equal(first[1], 30101);
    assert.equal(first[2], 100n);
    assert.equal(second[0].toLowerCase(), other.account.address.toLowerCase());
    assert.equal(second[1], 30102);
    assert.equal(second[2], 250n);
    assert.equal(await adapter.read.lockedBalance(), 350n);
    assert.equal(await adapter.read.lastNonce([player.account.address]), 1n);
    assert.equal(await adapter.read.lastNonce([other.account.address]), 1n);

    // Non-role release and wrong message/user attempts leave records locked.
    await assert.rejects(
      adapter.write.release([player.account.address, 1n, first[4]], {
        account: outsider.account,
      }),
    );
    await assert.rejects(
      adapter.write.release([other.account.address, 1n, first[4]]),
    );
    await assert.rejects(
      adapter.write.release([player.account.address, 1n, second[4]]),
    );
    await assert.rejects(
      adapter.write.release([player.account.address, 1n, ZERO_MESSAGE_ID]),
    );
    await assert.rejects(adapter.write.release([ZERO_ADDRESS, 1n, first[4]]));
    await assert.rejects(
      adapter.write.release([player.account.address, 2n, first[4]]),
    );
    assert.equal(await adapter.read.lockedBalance(), 350n);

    await adapter.write.release([player.account.address, 1n, first[4]]);
    assert.equal(await token.read.balanceOf([player.account.address]), 1_000n);
    assert.equal(await adapter.read.lockedBalance(), 250n);

    // Replaying a released transfer or its message id is rejected.
    await assert.rejects(
      adapter.write.release([player.account.address, 1n, first[4]]),
    );
    await assert.rejects(
      adapter.write.depositAndLock([10n, 30101, 1n], {
        account: player.account,
      }),
    );

    await adapter.write.pause();
    await assert.rejects(
      adapter.write.depositAndLock([10n, 30101, 2n], {
        account: player.account,
      }),
    );
    await assert.rejects(
      adapter.write.release([other.account.address, 1n, second[4]]),
    );
    await assert.rejects(adapter.write.pause([], { account: player.account }));
    await adapter.write.unpause();
    await adapter.write.release([other.account.address, 1n, second[4]]);
    assert.equal(await adapter.read.lockedBalance(), 0n);
  });

  it("DestinationTokenAdapter verifies message metadata and enforces roles and pauses", async () => {
    const { viem } = await network.create();
    const [admin, relayer, player, outsider] = await viem.getWalletClients();

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    await assert.rejects(
      viem.deployContract("DestinationTokenAdapter", [
        token.address,
        0,
        admin.account.address,
      ]),
    );
    await assert.rejects(
      viem.deployContract("DestinationTokenAdapter", [
        token.address,
        30101,
        ZERO_ADDRESS,
      ]),
    );

    const adapter = await viem.deployContract("DestinationTokenAdapter", [
      token.address,
      30101,
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    const messageRole = await adapter.read.MESSAGE_ROLE();
    await token.write.grantRole([bridgeRole, adapter.address]);
    await adapter.write.grantRole([messageRole, relayer.account.address]);

    const messageId = `0x${"ab".repeat(32)}` as const;
    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 100n, messageId], {
        account: outsider.account,
      }),
    );
    await assert.rejects(
      adapter.write.credit([ZERO_ADDRESS, 30389, 100n, messageId], {
        account: relayer.account,
      }),
    );
    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 0n, messageId], {
        account: relayer.account,
      }),
    );
    await assert.rejects(
      adapter.write.credit(
        [player.account.address, 30389, 100n, ZERO_MESSAGE_ID],
        {
          account: relayer.account,
        },
      ),
    );
    await assert.rejects(
      adapter.write.credit([player.account.address, 0, 100n, messageId], {
        account: relayer.account,
      }),
    );
    await assert.rejects(
      adapter.write.credit([player.account.address, 30101, 100n, messageId], {
        account: relayer.account,
      }),
    );
    assert.equal(await adapter.read.processedMessages([messageId]), false);

    await adapter.write.credit(
      [player.account.address, 30389, 300n, messageId],
      { account: relayer.account },
    );
    assert.equal(await adapter.read.processedMessages([messageId]), true);
    assert.equal(await token.read.totalSupply(), 300n);
    await assert.rejects(
      adapter.write.credit([player.account.address, 30389, 300n, messageId], {
        account: relayer.account,
      }),
    );

    await assert.rejects(
      adapter.write.debit([100n, 30389, 1n], { account: player.account }),
    );
    await token.write.approve([adapter.address, 250n], {
      account: player.account,
    });
    for (const [amount, destinationEid, nonce] of [
      [0n, 30389, 1n],
      [10n, 0, 1n],
      [10n, 30101, 1n],
      [10n, 30389, 0n],
    ] as const) {
      await assert.rejects(
        adapter.write.debit([amount, destinationEid, nonce], {
          account: player.account,
        }),
      );
    }
    await adapter.write.debit([200n, 30389, 1n], {
      account: player.account,
    });
    assert.equal(await token.read.totalSupply(), 100n);
    await assert.rejects(
      adapter.write.debit([10n, 30389, 1n], { account: player.account }),
    );
    await assert.rejects(
      adapter.write.debit([10n, 30389, 1n], { account: outsider.account }),
    );

    await adapter.write.pause();
    await assert.rejects(
      adapter.write.credit(
        [player.account.address, 30389, 50n, `0x${"cd".repeat(32)}`],
        { account: relayer.account },
      ),
    );
    await assert.rejects(
      adapter.write.debit([10n, 30389, 2n], { account: player.account }),
    );
    await assert.rejects(adapter.write.pause([], { account: relayer.account }));
    await adapter.write.unpause();
    await adapter.write.debit([50n, 30389, 2n], {
      account: player.account,
    });
    assert.equal(await token.read.totalSupply(), 50n);
  });
});
