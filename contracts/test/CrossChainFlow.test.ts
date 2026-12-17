import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeAbiParameters, keccak256, type Address } from "viem";
import { network } from "hardhat";

const GATELAYER_EID = 30389;
const ETHEREUM_EID = 30101;
const BSC_EID = 30102;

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
  const [admin, user] = await viem.getWalletClients();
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
    await token.write.grantRole([role, admin.account.address]);
    const messageRole = await adapter.read.MESSAGE_ROLE();
    await adapter.write.grantRole([messageRole, user.account.address]);
    return { token, adapter };
  };

  const ethereum = await deploySide(ETHEREUM_EID);
  const bsc = await deploySide(BSC_EID);

  return { viem, admin, user, chainId, original, gate, ethereum, bsc };
}

describe("Cross-chain transfer flows (mock relayer)", () => {
  it("GateLayer -> Ethereum", async () => {
    const { user, chainId, original, gate, ethereum } = await setup();
    const amount = 100n;

    await original.write.approve([gate.address, amount], {
      account: user.account,
    });
    await gate.write.depositAndLock([amount, ETHEREUM_EID, 1n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      gate.address,
      user.account.address,
      1n,
      ETHEREUM_EID,
      amount,
    );
    await ethereum.adapter.write.credit(
      [user.account.address, GATELAYER_EID, amount, messageId],
      { account: user.account },
    );

    assert.equal(
      await ethereum.token.read.balanceOf([user.account.address]),
      amount,
    );
    assert.equal(await gate.read.lockedBalance(), amount);
  });

  it("GateLayer -> BSC", async () => {
    const { user, chainId, original, gate, bsc } = await setup();
    const amount = 200n;

    await original.write.approve([gate.address, amount], {
      account: user.account,
    });
    await gate.write.depositAndLock([amount, BSC_EID, 2n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      gate.address,
      user.account.address,
      2n,
      BSC_EID,
      amount,
    );
    await bsc.adapter.write.credit(
      [user.account.address, GATELAYER_EID, amount, messageId],
      { account: user.account },
    );

    assert.equal(
      await bsc.token.read.balanceOf([user.account.address]),
      amount,
    );
  });

  it("Ethereum -> GateLayer", async () => {
    const { user, chainId, original, gate, ethereum } = await setup();
    const amount = 100n;

    await original.write.approve([gate.address, amount], {
      account: user.account,
    });
    await gate.write.depositAndLock([amount, ETHEREUM_EID, 3n], {
      account: user.account,
    });

    await ethereum.token.write.mint([user.account.address, amount]);
    await ethereum.token.write.approve([ethereum.adapter.address, amount], {
      account: user.account,
    });
    await ethereum.adapter.write.debit([amount, GATELAYER_EID, 3n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      gate.address,
      user.account.address,
      3n,
      ETHEREUM_EID,
      amount,
    );
    await gate.write.release([user.account.address, 3n, messageId]);

    assert.equal(
      await original.read.balanceOf([user.account.address]),
      1_000_000n,
    );
    assert.equal(await gate.read.lockedBalance(), 0n);
  });

  it("BSC -> GateLayer", async () => {
    const { user, chainId, original, gate, bsc } = await setup();
    const amount = 150n;

    await original.write.approve([gate.address, amount], {
      account: user.account,
    });
    await gate.write.depositAndLock([amount, BSC_EID, 4n], {
      account: user.account,
    });

    await bsc.token.write.mint([user.account.address, amount]);
    await bsc.token.write.approve([bsc.adapter.address, amount], {
      account: user.account,
    });
    await bsc.adapter.write.debit([amount, GATELAYER_EID, 4n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      gate.address,
      user.account.address,
      4n,
      BSC_EID,
      amount,
    );
    await gate.write.release([user.account.address, 4n, messageId]);

    assert.equal(
      await original.read.balanceOf([user.account.address]),
      1_000_000n,
    );
  });

  it("Ethereum -> BSC (direct)", async () => {
    const { user, chainId, ethereum, bsc } = await setup();
    const amount = 75n;

    await ethereum.token.write.mint([user.account.address, amount]);
    await ethereum.token.write.approve([ethereum.adapter.address, amount], {
      account: user.account,
    });
    await ethereum.adapter.write.debit([amount, BSC_EID, 5n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      ethereum.adapter.address,
      user.account.address,
      5n,
      BSC_EID,
      amount,
    );
    await bsc.adapter.write.credit(
      [user.account.address, ETHEREUM_EID, amount, messageId],
      { account: user.account },
    );

    assert.equal(
      await bsc.token.read.balanceOf([user.account.address]),
      amount,
    );
    assert.equal(
      await ethereum.token.read.balanceOf([user.account.address]),
      0n,
    );
    await assert.rejects(
      bsc.adapter.write.credit(
        [user.account.address, ETHEREUM_EID, amount, messageId],
        { account: user.account },
      ),
    );
  });

  it("BSC -> Ethereum (direct)", async () => {
    const { user, chainId, ethereum, bsc } = await setup();
    const amount = 125n;

    await bsc.token.write.mint([user.account.address, amount]);
    await bsc.token.write.approve([bsc.adapter.address, amount], {
      account: user.account,
    });
    await bsc.adapter.write.debit([amount, ETHEREUM_EID, 6n], {
      account: user.account,
    });
    const messageId = bridgeMessageId(
      chainId,
      bsc.adapter.address,
      user.account.address,
      6n,
      ETHEREUM_EID,
      amount,
    );
    await ethereum.adapter.write.credit(
      [user.account.address, BSC_EID, amount, messageId],
      { account: user.account },
    );

    assert.equal(
      await ethereum.token.read.balanceOf([user.account.address]),
      amount,
    );
    assert.equal(await bsc.token.read.balanceOf([user.account.address]), 0n);
  });
});
