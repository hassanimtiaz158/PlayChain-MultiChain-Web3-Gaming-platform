import { parseUnits } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProgressionService } from "./service.js";

const spies = vi.hoisted(() => ({
  walletFindFirst: vi.fn(),
  upgradeFindUnique: vi.fn(),
  upgradeUpsert: vi.fn(),
  playerBoostCreate: vi.fn(),
  gamePaymentFindUnique: vi.fn(),
  gamePaymentCreate: vi.fn(),
  tokenTransactionCreate: vi.fn(),
  upgradeConfigFindMany: vi.fn(),
  upgradeConfigFindUnique: vi.fn(),
  upgradeConfigUpsert: vi.fn(),
  boostConfigFindMany: vi.fn(),
  boostConfigFindUnique: vi.fn(),
  boostConfigUpsert: vi.fn(),
  getTokenBalance: vi.fn(),
  verifyReceipt: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    wallet: { findFirst: spies.walletFindFirst },
    upgrade: {
      findUnique: spies.upgradeFindUnique,
      upsert: spies.upgradeUpsert,
    },
    playerBoost: { create: spies.playerBoostCreate },
    gamePayment: {
      findUnique: spies.gamePaymentFindUnique,
      create: spies.gamePaymentCreate,
    },
    tokenTransaction: { create: spies.tokenTransactionCreate },
    upgradeConfig: {
      findMany: spies.upgradeConfigFindMany,
      findUnique: spies.upgradeConfigFindUnique,
      upsert: spies.upgradeConfigUpsert,
    },
    boostConfig: {
      findMany: spies.boostConfigFindMany,
      findUnique: spies.boostConfigFindUnique,
      upsert: spies.boostConfigUpsert,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

vi.mock("../../blockchain/contracts.js", () => ({
  getTokenBalance: spies.getTokenBalance,
}));

vi.mock("../../blockchain/config.js", () => ({
  getChainConfig: (chainId: number) =>
    chainId === 1 || chainId === 56
      ? {
          id: chainId,
          name: chainId === 1 ? "Ethereum Mainnet" : "BNB Smart Chain Mainnet",
          gameplay: true,
          tokenAddress: "0xtoken",
        }
      : null,
}));

vi.mock("../../blockchain/verification.js", () => ({
  verifyTransactionReceipt: spies.verifyReceipt,
}));

beforeEach(() => {
  vi.clearAllMocks();
  spies.walletFindFirst.mockResolvedValue({
    id: "wallet-1",
    userId: "user-1",
    address: "0xabc",
    chainId: 1,
  });
  spies.upgradeFindUnique.mockResolvedValue(null);
  spies.upgradeUpsert.mockResolvedValue({ id: "upgrade-1" });
  spies.playerBoostCreate.mockResolvedValue({ id: "boost-1" });
  spies.gamePaymentFindUnique.mockResolvedValue(null);
  spies.gamePaymentCreate.mockImplementation(
    async ({ data }: { data: unknown }) => ({
      id: "payment-1",
      ...(data as object),
    }),
  );
  spies.tokenTransactionCreate.mockResolvedValue({ id: "token-tx-1" });
  spies.upgradeConfigFindMany.mockResolvedValue([]);
  spies.upgradeConfigFindUnique.mockResolvedValue(null);
  spies.upgradeConfigUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "cfg-1",
      ...(create as object),
    }),
  );
  spies.boostConfigFindMany.mockResolvedValue([]);
  spies.boostConfigFindUnique.mockResolvedValue(null);
  spies.boostConfigUpsert.mockImplementation(
    async ({ create }: { create: unknown }) => ({
      id: "cfg-2",
      ...(create as object),
    }),
  );
  spies.getTokenBalance.mockResolvedValue(parseUnits("1000", 18));
  spies.verifyReceipt.mockResolvedValue({
    verified: true,
    transactionHash: "0xabc123",
  });
});

describe("Upgrades and boosts", () => {
  it("serves a chain-specific upgrade catalog and boost rules", async () => {
    const service = new ProgressionService();
    const upgrades = await service.listUpgrades(1);
    const boosts = await service.listBoostRules(56);

    expect(upgrades).toHaveLength(3);
    expect(upgrades.every((item) => item.chainId === 1)).toBe(true);
    expect(boosts).toHaveLength(4);
    expect(boosts.every((item) => item.chainId === 56)).toBe(true);

    await service.upsertUpgrade({
      chainId: 1,
      upgradeId: "1",
      name: "Health Core+",
      price: "0.08",
      maxLevel: 8,
      minTokenBalance: "20",
      enabled: true,
    });
    expect(spies.upgradeConfigUpsert.mock.calls[0][0].create).toMatchObject({
      price: "0.08",
      maxLevel: 8,
      minTokenBalance: "20",
    });
  });

  it("validates token requirements, on-chain settlement and updates upgrade level", async () => {
    const service = new ProgressionService();
    const result = await service.buyUpgrade({
      walletAddress: "0xabc",
      chainId: 1,
      upgradeId: "2",
      txHash: "0xabc123",
      nonce: 1,
    });

    expect(spies.getTokenBalance).toHaveBeenCalledWith(
      "ethereum",
      "0xtoken",
      "0xabc",
    );
    expect(spies.verifyReceipt).toHaveBeenCalledWith(
      "ethereum",
      "0xabc123",
      expect.objectContaining({ expectedEvent: "UpgradePurchased" }),
    );
    expect(spies.upgradeUpsert.mock.calls[0][0]).toMatchObject({
      where: {
        userId_chainId_upgradeId: {
          userId: "user-1",
          chainId: 1,
          upgradeId: "2",
        },
      },
      update: { level: { increment: 1 } },
    });
    expect(spies.gamePaymentCreate.mock.calls[0][0].data).toMatchObject({
      kind: "upgrade",
      amount: "0.1",
      status: "verified",
    });
    expect(result).toMatchObject({
      verified: true,
      level: 1,
      maxLevel: 5,
      price: "0.1",
    });
  });

  it("rejects maxed-out upgrades, insufficient balances and failed verification", async () => {
    const service = new ProgressionService();

    spies.upgradeFindUnique.mockResolvedValueOnce({ level: 5 });
    await expect(
      service.buyUpgrade({
        walletAddress: "0xabc",
        chainId: 1,
        upgradeId: "1",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "MAX_LEVEL_REACHED" });

    spies.getTokenBalance.mockResolvedValueOnce(parseUnits("1", 18));
    await expect(
      service.buyUpgrade({
        walletAddress: "0xabc",
        chainId: 1,
        upgradeId: "2",
        txHash: "0xabc123",
        nonce: 2,
      }),
    ).rejects.toMatchObject({ code: "INSUFFICIENT_TOKEN_BALANCE" });

    spies.verifyReceipt.mockRejectedValueOnce(
      new Error("Transaction reverted"),
    );
    await expect(
      service.buyUpgrade({
        walletAddress: "0xabc",
        chainId: 1,
        upgradeId: "1",
        txHash: "0xdef456",
        nonce: 3,
      }),
    ).rejects.toMatchObject({ code: "PAYMENT_VERIFICATION_FAILED" });
  });

  it("activates a boost with configured value and expiry after verification", async () => {
    const service = new ProgressionService();
    const result = await service.activateBoost({
      walletAddress: "0xabc",
      chainId: 1,
      boostType: "Armor",
      txHash: "0xabc123",
      nonce: 1,
    });

    expect(spies.verifyReceipt).toHaveBeenCalledWith(
      "ethereum",
      "0xabc123",
      expect.objectContaining({ expectedEvent: "BoostActivated" }),
    );
    expect(spies.playerBoostCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      chainId: 1,
      boostType: "Armor",
      value: "3",
      expiresAt: expect.any(Date),
    });
    expect(spies.gamePaymentCreate.mock.calls[0][0].data).toMatchObject({
      kind: "boost",
      amount: "0.02",
      status: "verified",
    });
    expect(result).toMatchObject({
      verified: true,
      boostType: "Armor",
      value: "3",
      durationSeconds: 3600,
    });
  });

  it("rejects disabled or unknown items", async () => {
    const service = new ProgressionService();
    spies.upgradeConfigFindUnique.mockResolvedValueOnce({
      chainId: 1,
      upgradeId: "1",
      name: "Health Core",
      price: "0.05",
      maxLevel: 5,
      minTokenBalance: "0",
      enabled: false,
    });

    await expect(
      service.buyUpgrade({
        walletAddress: "0xabc",
        chainId: 1,
        upgradeId: "1",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "NOT_CONFIGURED" });

    await expect(
      service.activateBoost({
        walletAddress: "0xabc",
        chainId: 1,
        boostType: "Unknown",
        txHash: "0xabc123",
        nonce: 2,
      }),
    ).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });
});
