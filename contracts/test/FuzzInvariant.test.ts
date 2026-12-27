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

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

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

function randomBytes32(rng: () => number): `0x${string}` {
  let hex = "";
  for (let i = 0; i < 64; i += 1) {
    hex += randomInt(rng, 0, 15).toString(16);
  }
  return `0x${hex}`;
}

describe("Fuzz and invariant testing", () => {
  it("fuzzes GameEconomy operation sequences for balance and nonce invariants", async () => {
    const { viem } = await network.create();
    const [admin, player] = await viem.getWalletClients();
    const rng = createRng(0x5eed1234);

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    await token.write.mint([player.account.address, 1_000_000n]);

    const economy = await viem.deployContract("GameEconomy", [
      token.address,
      admin.account.address,
    ]);
    await economy.write.setPackagePrice([1n, 25n]);
    await economy.write.setUpgradePrice([2n, 40n]);
    await economy.write.setBoostPrice([3n, 30n]);
    await economy.write.setBoostDuration([3n, 3_600n]);
    await economy.write.setRewardAmount([4n, 15n]);
    await token.write.approve([economy.address, 1_000_000n], {
      account: player.account,
    });

    let playerBalance = 1_000_000n;
    let economyBalance = 0n;
    let lastNonce = 0n;
    const supply = 1_000_000n;

    for (let step = 0; step < 80; step += 1) {
      const operation = randomInt(rng, 0, 4);
      const replay = lastNonce > 0n && rng() < 0.2;

      if (operation === 4) {
        if (economyBalance >= 15n) {
          const nonce = lastNonce + 1n;
          lastNonce = nonce;
          await economy.write.reward([player.account.address, 4n, nonce]);
          economyBalance -= 15n;
          playerBalance += 15n;
        }
      } else {
        const nonce = replay
          ? BigInt(randomInt(rng, 1, Number(lastNonce)))
          : lastNonce + BigInt(randomInt(rng, 1, 3));
        let cost: bigint;
        let execute: () => Promise<unknown>;

        if (operation === 0) {
          cost = BigInt(randomInt(rng, 1, 120));
          execute = () =>
            economy.write.pay([cost, nonce], { account: player.account });
        } else if (operation === 1) {
          cost = 25n;
          execute = () =>
            economy.write.purchase([1n, nonce], { account: player.account });
        } else if (operation === 2) {
          cost = 40n;
          execute = () =>
            economy.write.buyUpgrade([2n, nonce], { account: player.account });
        } else {
          cost = 30n;
          execute = () =>
            economy.write.activateBoost([3n, nonce], {
              account: player.account,
            });
        }

        if (replay) {
          await assert.rejects(execute());
        } else {
          // Unconfigured IDs must leave nonce and balances unchanged.
          if (rng() < 0.1) {
            await assert.rejects(
              economy.write.purchase([99n, nonce], { account: player.account }),
            );
          } else {
            await execute();
            lastNonce = nonce;
            playerBalance -= cost;
            economyBalance += cost;
          }
        }
      }

      assert.equal(
        await token.read.balanceOf([player.account.address]),
        playerBalance,
        `player balance mismatch at step ${step}`,
      );
      assert.equal(
        await token.read.balanceOf([economy.address]),
        economyBalance,
        `economy balance mismatch at step ${step}`,
      );
      assert.equal(
        await economy.read.lastNonce([player.account.address]),
        lastNonce,
        `nonce mismatch at step ${step}`,
      );
      assert.equal(await token.read.totalSupply(), supply);
    }
  });

  it("fuzzes GateLayer deposits and releases across two users and random nonces", async () => {
    const { viem } = await network.create();
    const [admin, firstUser, secondUser, outsider] =
      await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();
    const chainId = await publicClient.getChainId();
    const rng = createRng(0x0badc0de);

    const token = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const bridgeRole = await token.read.BRIDGE_ROLE();
    await token.write.grantRole([bridgeRole, admin.account.address]);
    const users = [firstUser, secondUser];
    for (const user of users) {
      await token.write.mint([user.account.address, 1_000_000n]);
    }

    const adapter = await viem.deployContract("GateLayerTokenAdapter", [
      token.address,
      admin.account.address,
    ]);
    for (const user of users) {
      await token.write.approve([adapter.address, 1_000_000n], {
        account: user.account,
      });
    }

    const balances = new Map<string, bigint>([
      [firstUser.account.address.toLowerCase(), 1_000_000n],
      [secondUser.account.address.toLowerCase(), 1_000_000n],
    ]);
    const lastNonces = new Map<string, bigint>([
      [firstUser.account.address.toLowerCase(), 0n],
      [secondUser.account.address.toLowerCase(), 0n],
    ]);
    const records: Array<{
      userIndex: number;
      nonce: bigint;
      amount: bigint;
      destinationEid: number;
      messageId: `0x${string}`;
      locked: boolean;
    }> = [];
    let adapterBalance = 0n;

    for (let step = 0; step < 60; step += 1) {
      const userIndex = randomInt(rng, 0, 1);
      const user = users[userIndex];
      const key = user.account.address.toLowerCase();
      const action = rng();

      if (action < 0.45) {
        const amount = BigInt(randomInt(rng, 1, 500));
        const nonce = lastNonces.get(key)! + BigInt(randomInt(rng, 1, 4));
        const destinationEid = rng() < 0.5 ? ETHEREUM_EID : BSC_EID;
        await adapter.write.depositAndLock([amount, destinationEid, nonce], {
          account: user.account,
        });
        const messageId = bridgeMessageId(
          chainId,
          adapter.address,
          user.account.address,
          nonce,
          destinationEid,
          amount,
        );
        const record = records.find(
          (item) =>
            item.userIndex === userIndex && item.nonce === nonce && item.locked,
        );
        assert.equal(record, undefined);
        records.push({
          userIndex,
          nonce,
          amount,
          destinationEid,
          messageId,
          locked: true,
        });
        lastNonces.set(key, nonce);
        balances.set(key, balances.get(key)! - amount);
        adapterBalance += amount;
      } else if (action < 0.55) {
        const staleNonce = lastNonces.get(key)!;
        await assert.rejects(
          adapter.write.depositAndLock([1n, ETHEREUM_EID, staleNonce], {
            account: user.account,
          }),
        );
      } else {
        const locked = records.filter((record) => record.locked);
        if (locked.length === 0) {
          continue;
        }
        const record = locked[randomInt(rng, 0, locked.length - 1)];
        const owner = users[record.userIndex].account;
        const ownerKey = owner.address.toLowerCase();

        if (rng() < 0.2) {
          const invalidMessage = randomBytes32(rng);
          await assert.rejects(
            adapter.write.release(
              [owner.address, record.nonce, invalidMessage],
              { account: admin.account },
            ),
          );
          continue;
        }

        if (rng() < 0.15) {
          await assert.rejects(
            adapter.write.release(
              [owner.address, record.nonce, record.messageId],
              { account: outsider.account },
            ),
          );
          continue;
        }

        await adapter.write.release(
          [owner.address, record.nonce, record.messageId],
          { account: admin.account },
        );
        record.locked = false;
        balances.set(ownerKey, balances.get(ownerKey)! + record.amount);
        adapterBalance -= record.amount;
      }

      for (const user of users) {
        const key = user.account.address.toLowerCase();
        assert.equal(
          await token.read.balanceOf([user.account.address]),
          balances.get(key)!,
          `balance mismatch at step ${step}`,
        );
        assert.equal(
          await adapter.read.lastNonce([user.account.address]),
          lastNonces.get(key)!,
          `nonce mismatch at step ${step}`,
        );
      }
      assert.equal(await adapter.read.lockedBalance(), adapterBalance);
      assert.equal(
        await token.read.balanceOf([adapter.address]),
        adapterBalance,
      );
      assert.equal(await token.read.totalSupply(), 2_000_000n);

      for (const record of records) {
        const recordOwner = users[record.userIndex].account.address;
        const onChain = (await adapter.read.outgoing([
          recordOwner,
          record.nonce,
        ])) as unknown as Outgoing;
        assert.equal(onChain[4], record.messageId);
        assert.equal(onChain[5], record.locked ? 0 : 1);
      }
    }
  });

  it("maintains cross-chain supply and lock invariants over random operation sequences", async () => {
    const { viem } = await network.create();
    const [admin, user] = await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();
    const chainId = await publicClient.getChainId();
    const rng = createRng(0xc0ffee42);

    const original = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const originalBridgeRole = await original.read.BRIDGE_ROLE();
    await original.write.grantRole([originalBridgeRole, admin.account.address]);
    await original.write.mint([user.account.address, 1_000_000n]);

    const gate = await viem.deployContract("GateLayerTokenAdapter", [
      original.address,
      admin.account.address,
    ]);
    const destinationToken = await viem.deployContract("PlayChainToken", [
      admin.account.address,
    ]);
    const destination = await viem.deployContract("DestinationTokenAdapter", [
      destinationToken.address,
      ETHEREUM_EID,
      admin.account.address,
    ]);
    const destinationBridgeRole = await destinationToken.read.BRIDGE_ROLE();
    await destinationToken.write.grantRole([
      destinationBridgeRole,
      destination.address,
    ]);

    await original.write.approve([gate.address, 1_000_000n], {
      account: user.account,
    });
    await destinationToken.write.approve([destination.address, 1_000_000n], {
      account: user.account,
    });

    const records: Array<{
      nonce: bigint;
      amount: bigint;
      destinationEid: number;
      messageId: `0x${string}`;
      minted: boolean;
      released: boolean;
    }> = [];
    let gateNonce = 0n;
    let destinationNonce = 0n;
    let gateBalance = 1_000_000n;
    let destinationBalance = 0n;
    let locked = 0n;
    let destinationSupply = 0n;

    for (let step = 0; step < 48; step += 1) {
      const action = randomInt(rng, 0, 3);

      if (action === 0 || records.every((record) => record.minted)) {
        const amount = BigInt(randomInt(rng, 1, 400));
        const destinationEid = rng() < 0.5 ? ETHEREUM_EID : BSC_EID;
        const nonce = gateNonce + 1n;
        await gate.write.depositAndLock([amount, destinationEid, nonce], {
          account: user.account,
        });
        const messageId = bridgeMessageId(
          chainId,
          gate.address,
          user.account.address,
          nonce,
          destinationEid,
          amount,
        );
        records.push({
          nonce,
          amount,
          destinationEid,
          messageId,
          minted: false,
          released: false,
        });
        gateNonce = nonce;
        gateBalance -= amount;
        locked += amount;
      } else if (action === 1) {
        const unminted = records.filter((record) => !record.minted);
        if (unminted.length === 0) continue;
        const record = unminted[randomInt(rng, 0, unminted.length - 1)];
        await destination.write.credit([
          user.account.address,
          GATELAYER_EID,
          record.amount,
          record.messageId,
        ]);
        record.minted = true;
        destinationBalance += record.amount;
        destinationSupply += record.amount;
      } else if (action === 2) {
        if (destinationBalance === 0n) continue;
        const amount = BigInt(randomInt(rng, 1, Number(destinationBalance)));
        const nonce = destinationNonce + 1n;
        await destination.write.debit([amount, GATELAYER_EID, nonce], {
          account: user.account,
        });
        destinationNonce = nonce;
        destinationBalance -= amount;
        destinationSupply -= amount;
      } else {
        const lockedRecords = records.filter((record) => !record.released);
        if (lockedRecords.length === 0) continue;
        const record =
          lockedRecords[randomInt(rng, 0, lockedRecords.length - 1)];
        await gate.write.release([
          user.account.address,
          record.nonce,
          record.messageId,
        ]);
        record.released = true;
        gateBalance += record.amount;
        locked -= record.amount;
      }

      assert.equal(await gate.read.lockedBalance(), locked);
      assert.equal(await original.read.balanceOf([gate.address]), locked);
      assert.equal(
        await original.read.balanceOf([user.account.address]),
        gateBalance,
      );
      assert.equal(await original.read.totalSupply(), 1_000_000n);
      assert.equal(
        await destinationToken.read.totalSupply(),
        destinationSupply,
      );
      assert.equal(
        await destinationToken.read.balanceOf([user.account.address]),
        destinationBalance,
      );
      assert.equal(
        locked,
        records
          .filter((record) => !record.released)
          .reduce((sum, record) => sum + record.amount, 0n),
      );
    }
  });
});
