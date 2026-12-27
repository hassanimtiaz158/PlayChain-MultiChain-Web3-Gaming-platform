import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeAbiParameters, keccak256, type Address } from "viem";
import { network } from "hardhat";

const GATELAYER_EID = 30389;
const ETHEREUM_EID = 30101;
const BSC_EID = 30102;

type Outgoing = readonly [
  user: `0x${string}`,
  destinationEid: number,
  amount: bigint,
  timestamp: bigint,
  messageId: `0x${string}`,
  status: number,
];

function bridgeMessageId(
  chainId: number,
  adapter: Address,
  user: Address,
  nonce: bigint,
  destinationEid: number,
  amount: bigint,
): `0x${string}` {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "uint256" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint32" },
        { type: "uint256" },
      ],
      [BigInt(chainId), adapter, user, nonce, destinationEid, amount],
    ),
  );
}

async function setup() {
  const { viem } = await network.create();
  const [admin, user, relayer, outsider] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  const original = await viem.deployContract("PlayChainToken", [
    admin.account.address,
  ]);
  const gate = await viem.deployContract("GateLayerTokenAdapter", [
    original.address,
    admin.account.address,
  ]);
  const originalRole = await original.read.BRIDGE_ROLE();
  await original.write.grantRole([originalRole, admin.account.address]);
  await original.write.mint([user.account.address, 1_000_000n]);

  const deploySide = async (eid: number) => {
    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const adapter = await viem.deployContract("DestinationTokenAdapter", [
      token.address,
      eid,
      admin.account.address,
    ]);
    const role = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([role, adapter.address]);
    return { token, adapter, role };
  };

  const ethereum = await deploySide(ETHEREUM_EID);
  const bsc = await deploySide(BSC_EID);

  return {
    viem,
    admin,
    user,
    relayer,
    outsider,
    chainId,
    original,
    gate,
    ethereum,
    bsc,
  };
}

describe("Phase 12.5 cross-chain validation and failure recovery", () => {
  it("locks original tokens and mints exact destination supply for GateLayer -> Ethereum and BSC", async () => {
    const { user, chainId, original, gate, ethereum, bsc } = await setup();
    const initialSupply = (await original.read.totalSupply()) as bigint;
    let lockedTotal = 0n;
    for (const [index, side, destinationEid] of [
      [0, ethereum, ETHEREUM_EID],
      [1, bsc, BSC_EID],
    ] as const) {
      const amount = index === 0 ? 100n : 250n;
      const nonce = BigInt(index + 1);
      const userBefore = (await original.read.balanceOf([
        user.account.address,
      ])) as bigint;

      await original.write.approve([gate.address, amount], {
        account: user.account,
      });
      await gate.write.depositAndLock([amount, destinationEid, nonce], {
        account: user.account,
      });
      lockedTotal += amount;

      assert.equal(await original.read.totalSupply(), initialSupply);
      assert.equal(
        await original.read.balanceOf([user.account.address]),
        userBefore - amount,
      );
      assert.equal(await gate.read.lockedBalance(), lockedTotal);

      const record = (await gate.read.outgoing([
        user.account.address,
        nonce,
      ])) as unknown as Outgoing;
      const expectedMessageId = bridgeMessageId(
        chainId,
        gate.address,
        user.account.address,
        nonce,
        destinationEid,
        amount,
      );
      assert.equal(record[0].toLowerCase(), user.account.address.toLowerCase());
      assert.equal(record[1], destinationEid);
      assert.equal(record[2], amount);
      assert.equal(record[4], expectedMessageId);
      assert.equal(record[5], 0);

      assert.equal(await side.token.read.totalSupply(), 0n);
      await side.adapter.write.credit([
        user.account.address,
        GATELAYER_EID,
        amount,
        expectedMessageId,
      ]);
      assert.equal(await side.token.read.totalSupply(), amount);
      assert.equal(
        await side.token.read.balanceOf([user.account.address]),
        amount,
      );
      assert.equal(
        await side.adapter.read.processedMessages([expectedMessageId]),
        true,
      );

      // Replaying the same verified message never mints additional supply.
      await assert.rejects(
        side.adapter.write.credit([
          user.account.address,
          GATELAYER_EID,
          amount,
          expectedMessageId,
        ]),
      );
      assert.equal(await side.token.read.totalSupply(), amount);
    }
    assert.equal(await gate.read.lockedBalance(), 350n);
    assert.equal(await original.read.totalSupply(), initialSupply);
  });

  it("burns destination tokens and releases original tokens for Ethereum -> GateLayer and BSC -> GateLayer", async () => {
    const { admin, user, original, gate, ethereum, bsc } = await setup();

    for (const [index, side, destinationEid] of [
      [0, ethereum, ETHEREUM_EID],
      [1, bsc, BSC_EID],
    ] as const) {
      const amount = index === 0 ? 120n : 180n;
      const lockNonce = BigInt(index + 1);
      const burnNonce = BigInt(index + 1);

      await original.write.approve([gate.address, amount], {
        account: user.account,
      });
      await gate.write.depositAndLock([amount, destinationEid, lockNonce], {
        account: user.account,
      });
      const record = (await gate.read.outgoing([
        user.account.address,
        lockNonce,
      ])) as unknown as Outgoing;
      const lockMessageId = record[4];

      // Inbound message mints the wrapped destination tokens.
      await side.adapter.write.credit([
        user.account.address,
        GATELAYER_EID,
        amount,
        lockMessageId,
      ]);
      assert.equal(await side.token.read.totalSupply(), amount);

      // Return path burns destination tokens with an explicit allowance.
      await assert.rejects(
        side.adapter.write.debit([amount, GATELAYER_EID, burnNonce], {
          account: user.account,
        }),
      );
      await side.token.write.approve([side.adapter.address, amount], {
        account: user.account,
      });
      await side.adapter.write.debit([amount, GATELAYER_EID, burnNonce], {
        account: user.account,
      });
      assert.equal(await side.token.read.totalSupply(), 0n);
      assert.equal(await side.token.read.balanceOf([user.account.address]), 0n);

      // Failed verification or unauthorized release leaves the lock intact.
      await assert.rejects(
        gate.write.release(
          [user.account.address, lockNonce, `0x${"11".repeat(32)}`],
          { account: admin.account },
        ),
      );
      await assert.rejects(
        gate.write.release([user.account.address, lockNonce, lockMessageId], {
          account: user.account,
        }),
      );
      assert.equal(await gate.read.processedMessages([lockMessageId]), false);
      assert.equal(await gate.read.lockedBalance(), amount);

      await gate.write.release([
        user.account.address,
        lockNonce,
        lockMessageId,
      ]);
      assert.equal(await gate.read.lockedBalance(), 0n);
      assert.equal(
        await original.read.balanceOf([user.account.address]),
        1_000_000n,
      );
      await assert.rejects(
        gate.write.release([user.account.address, lockNonce, lockMessageId]),
      );
      await assert.rejects(
        side.adapter.write.debit([1n, GATELAYER_EID, burnNonce], {
          account: user.account,
        }),
      );
    }
  });

  it("preserves combined supply for direct Ethereum <-> BSC routes and rejects replay", async () => {
    const { user, chainId, ethereum, bsc } = await setup();

    const seedEthereumMessage = bridgeMessageId(
      chainId,
      ethereum.adapter.address,
      user.account.address,
      1n,
      ETHEREUM_EID,
      500n,
    );
    await ethereum.adapter.write.credit([
      user.account.address,
      BSC_EID,
      500n,
      seedEthereumMessage,
    ]);
    const seedBscMessage = bridgeMessageId(
      chainId,
      bsc.adapter.address,
      user.account.address,
      1n,
      BSC_EID,
      500n,
    );
    await bsc.adapter.write.credit([
      user.account.address,
      ETHEREUM_EID,
      500n,
      seedBscMessage,
    ]);

    const combinedBefore =
      ((await ethereum.token.read.totalSupply()) as bigint) +
      ((await bsc.token.read.totalSupply()) as bigint);
    assert.equal(combinedBefore, 1_000n);

    // Ethereum -> BSC.
    await ethereum.token.write.approve([ethereum.adapter.address, 75n], {
      account: user.account,
    });
    await ethereum.adapter.write.debit([75n, BSC_EID, 1n], {
      account: user.account,
    });
    assert.equal(await ethereum.token.read.totalSupply(), 425n);
    const ethToBscMessage = bridgeMessageId(
      chainId,
      ethereum.adapter.address,
      user.account.address,
      1n,
      BSC_EID,
      75n,
    );
    await bsc.adapter.write.credit([
      user.account.address,
      ETHEREUM_EID,
      75n,
      ethToBscMessage,
    ]);
    assert.equal(await bsc.token.read.totalSupply(), 575n);
    assert.equal(
      ((await ethereum.token.read.totalSupply()) as bigint) +
        ((await bsc.token.read.totalSupply()) as bigint),
      combinedBefore,
    );
    await assert.rejects(
      bsc.adapter.write.credit([
        user.account.address,
        ETHEREUM_EID,
        75n,
        ethToBscMessage,
      ]),
    );

    // BSC -> Ethereum.
    await bsc.token.write.approve([bsc.adapter.address, 125n], {
      account: user.account,
    });
    await bsc.adapter.write.debit([125n, ETHEREUM_EID, 2n], {
      account: user.account,
    });
    assert.equal(await bsc.token.read.totalSupply(), 450n);
    const bscToEthMessage = bridgeMessageId(
      chainId,
      bsc.adapter.address,
      user.account.address,
      2n,
      ETHEREUM_EID,
      125n,
    );
    await ethereum.adapter.write.credit([
      user.account.address,
      BSC_EID,
      125n,
      bscToEthMessage,
    ]);
    assert.equal(await ethereum.token.read.totalSupply(), 550n);
    assert.equal(
      ((await ethereum.token.read.totalSupply()) as bigint) +
        ((await bsc.token.read.totalSupply()) as bigint),
      combinedBefore,
    );
    assert.equal(
      await ethereum.token.read.balanceOf([user.account.address]),
      550n,
    );
    assert.equal(await bsc.token.read.balanceOf([user.account.address]), 450n);
  });

  it("recovers from failed message processing and enforces bridge pause/admin controls", async () => {
    const { user, relayer, outsider, chainId, original, gate, ethereum } =
      await setup();
    const amount = 200n;
    const nonce = 1n;
    const messageId = bridgeMessageId(
      chainId,
      gate.address,
      user.account.address,
      nonce,
      ETHEREUM_EID,
      amount,
    );

    // Admin can pause, non-admin cannot; a paused lock cannot move funds.
    await assert.rejects(gate.write.pause([], { account: outsider.account }));
    await gate.write.pause();
    await original.write.approve([gate.address, amount], {
      account: user.account,
    });
    await assert.rejects(
      gate.write.depositAndLock([amount, ETHEREUM_EID, nonce], {
        account: user.account,
      }),
    );
    assert.equal(await gate.read.lockedBalance(), 0n);
    assert.equal(
      await original.read.balanceOf([user.account.address]),
      1_000_000n,
    );
    await gate.write.unpause();

    await gate.write.depositAndLock([amount, ETHEREUM_EID, nonce], {
      account: user.account,
    });

    // Paused destination rejects credit without consuming the message id.
    await assert.rejects(
      ethereum.adapter.write.pause([], {
        account: relayer.account,
      }),
    );
    await ethereum.adapter.write.pause();
    await assert.rejects(
      ethereum.adapter.write.credit([
        user.account.address,
        GATELAYER_EID,
        amount,
        messageId,
      ]),
    );
    assert.equal(
      await ethereum.adapter.read.processedMessages([messageId]),
      false,
    );
    assert.equal(await ethereum.token.read.totalSupply(), 0n);
    await ethereum.adapter.write.unpause();

    // Non-message role cannot credit; retrying the same valid message succeeds.
    await assert.rejects(
      ethereum.adapter.write.credit(
        [user.account.address, GATELAYER_EID, amount, messageId],
        { account: outsider.account },
      ),
    );
    assert.equal(
      await ethereum.adapter.read.processedMessages([messageId]),
      false,
    );
    await ethereum.adapter.write.credit([
      user.account.address,
      GATELAYER_EID,
      amount,
      messageId,
    ]);
    assert.equal(await ethereum.token.read.totalSupply(), amount);

    // Burn destination tokens, then verify paused release failure and recovery.
    await ethereum.token.write.approve([ethereum.adapter.address, amount], {
      account: user.account,
    });
    await ethereum.adapter.write.debit([amount, GATELAYER_EID, 1n], {
      account: user.account,
    });
    await gate.write.pause();
    await assert.rejects(
      gate.write.release([user.account.address, nonce, messageId]),
    );
    assert.equal(await gate.read.processedMessages([messageId]), false);
    assert.equal(await gate.read.lockedBalance(), amount);
    await gate.write.unpause();

    // Role grants remain admin-only and revocation removes access.
    const releaseRole = await gate.read.RELEASE_ROLE();
    await assert.rejects(
      gate.write.grantRole([releaseRole, relayer.account.address], {
        account: outsider.account,
      }),
    );
    await gate.write.grantRole([releaseRole, relayer.account.address]);
    await gate.write.release([user.account.address, nonce, messageId], {
      account: relayer.account,
    });
    assert.equal(await gate.read.lockedBalance(), 0n);
    assert.equal(await ethereum.token.read.totalSupply(), 0n);
    assert.equal(
      await original.read.balanceOf([user.account.address]),
      1_000_000n,
    );
  });
});
