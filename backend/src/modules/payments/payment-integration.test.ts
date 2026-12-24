import { beforeEach, describe, expect, it, vi } from "vitest";
import { PaymentService } from "./service.js";

const spies = vi.hoisted(() => ({
  walletFindFirst: vi.fn(),
  gamePaymentFindMany: vi.fn().mockResolvedValue([]),
  gamePaymentFindUnique: vi.fn(),
  gamePaymentCreate: vi.fn(),
  economyPriceFindMany: vi.fn(),
  economyPriceFindUnique: vi.fn(),
  economyPriceUpsert: vi.fn(),
  tokenTransactionCreate: vi.fn(),
  playerProgressUpsert: vi.fn(),
  purchaseCreate: vi.fn(),
  upgradeUpsert: vi.fn(),
  playerBoostCreate: vi.fn(),
  verifyReceipt: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    wallet: { findFirst: spies.walletFindFirst },
    gamePayment: {
      findMany: spies.gamePaymentFindMany,
      findUnique: spies.gamePaymentFindUnique,
      create: spies.gamePaymentCreate,
    },
    economyPrice: {
      findMany: spies.economyPriceFindMany,
      findUnique: spies.economyPriceFindUnique,
      upsert: spies.economyPriceUpsert,
    },
    tokenTransaction: { create: spies.tokenTransactionCreate },
    playerProgress: { upsert: spies.playerProgressUpsert },
    purchase: { create: spies.purchaseCreate },
    upgrade: { upsert: spies.upgradeUpsert },
    playerBoost: { create: spies.playerBoostCreate },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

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
  spies.gamePaymentFindUnique.mockResolvedValue(null);
  spies.economyPriceFindUnique.mockResolvedValue(null);
  spies.economyPriceFindMany.mockResolvedValue([]);
  spies.verifyReceipt.mockResolvedValue({
    verified: true,
    blockNumber: 123,
    transactionHash: "0xabc123",
  });
  spies.gamePaymentCreate.mockImplementation(
    async ({ data }: { data: unknown }) => ({
      id: "payment-1",
      ...(data as object),
    }),
  );
  spies.tokenTransactionCreate.mockResolvedValue({ id: "tx-record-1" });
  spies.playerProgressUpsert.mockResolvedValue({ id: "progress-1" });
  spies.purchaseCreate.mockResolvedValue({ id: "purchase-1" });
  spies.upgradeUpsert.mockResolvedValue({ id: "upgrade-1" });
  spies.playerBoostCreate.mockResolvedValue({ id: "boost-1" });
});

describe("Token payment integration", () => {
  it("verifies an energy payment and credits network-specific progress", async () => {
    const service = new PaymentService();
    const result = await service.submit({
      walletAddress: "0xabc",
      chainId: 1,
      kind: "energy",
      itemId: "basic",
      amount: "0.03",
      txHash: "0xabc123",
      nonce: 1,
    });

    expect(spies.verifyReceipt).toHaveBeenCalledWith(
      "ethereum",
      "0xabc123",
      expect.objectContaining({ expectedEvent: "Payment" }),
    );
    expect(spies.gamePaymentCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      chainId: 1,
      kind: "energy",
      amount: "0.03",
      status: "verified",
    });
    expect(spies.playerProgressUpsert.mock.calls[0][0]).toMatchObject({
      where: { userId_chainId: { userId: "user-1", chainId: 1 } },
      create: { energy: 25 },
      update: { energy: { increment: 25 } },
    });
    expect(spies.purchaseCreate.mock.calls[0][0].data).toMatchObject({
      packageId: "energy:basic",
      status: "verified",
    });
    expect(result).toMatchObject({
      verified: true,
      chainId: 1,
      effect: { kind: "energy", itemId: "basic", bonus: 25 },
    });
  });

  it("applies package, upgrade and boost effects on the selected chain", async () => {
    const service = new PaymentService();

    await service.submit({
      walletAddress: "0xabc",
      chainId: 56,
      kind: "package",
      itemId: "premium",
      txHash: "0xaaa111",
      nonce: 1,
    });
    expect(spies.purchaseCreate.mock.calls[0][0].data).toMatchObject({
      chainId: 56,
      packageId: "premium",
      amount: "0.25",
    });

    await service.submit({
      walletAddress: "0xabc",
      chainId: 56,
      kind: "upgrade",
      itemId: "2",
      txHash: "0xbbb222",
      nonce: 2,
    });
    expect(spies.upgradeUpsert.mock.calls[0][0]).toMatchObject({
      where: {
        userId_chainId_upgradeId: {
          userId: "user-1",
          chainId: 56,
          upgradeId: "2",
        },
      },
      update: { level: { increment: 1 } },
    });

    await service.submit({
      walletAddress: "0xabc",
      chainId: 56,
      kind: "boost",
      itemId: "HP",
      txHash: "0xccc333",
      nonce: 3,
    });
    expect(spies.playerBoostCreate.mock.calls[0][0].data).toMatchObject({
      chainId: 56,
      boostType: "HP",
      value: "2",
    });
    expect(spies.verifyReceipt.mock.calls[0][0]).toBe("bsc");
  });

  it("rejects unsupported networks, bad nonces and price mismatches", async () => {
    const service = new PaymentService();

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 10088,
        kind: "energy",
        itemId: "basic",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_NETWORK" });

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        txHash: "0xabc123",
        nonce: 0,
      }),
    ).rejects.toMatchObject({ code: "INVALID_NONCE" });

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        amount: "99",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "PRICE_MISMATCH" });
  });

  it("prevents replayed transactions and reused nonces", async () => {
    const service = new PaymentService();
    spies.gamePaymentFindUnique
      .mockResolvedValueOnce({ id: "payment-1" })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "payment-2" });

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_PAYMENT" });

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        txHash: "0xdef456",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_NONCE" });
  });

  it("uses configured price overrides and rejects disabled items", async () => {
    const service = new PaymentService();
    spies.economyPriceFindUnique.mockResolvedValue({
      price: "0.5",
      bonus: 10,
      enabled: false,
    });

    await expect(
      service.submit({
        walletAddress: "0xabc",
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        txHash: "0xabc123",
        nonce: 1,
      }),
    ).rejects.toMatchObject({ code: "NOT_CONFIGURED" });

    spies.economyPriceFindUnique.mockResolvedValue({
      price: "0.5",
      bonus: 10,
      enabled: true,
    });
    const result = await service.submit({
      walletAddress: "0xabc",
      chainId: 1,
      kind: "energy",
      itemId: "basic",
      amount: "0.5",
      txHash: "0xabc123",
      nonce: 1,
    });
    expect(result.payment).toMatchObject({ amount: "0.5" });
    expect(spies.playerProgressUpsert.mock.calls[0][0].create).toMatchObject({
      energy: 10,
    });
  });

  it("serves a configurable, chain-specific price catalog", async () => {
    const service = new PaymentService();
    spies.economyPriceFindMany.mockResolvedValue([
      {
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        price: "0.07",
        bonus: 30,
        enabled: true,
      },
    ]);

    const catalog = await service.listPrices(1);
    expect(catalog).toHaveLength(14);
    expect(
      catalog.find((item) => item.itemId === "basic" && item.kind === "energy"),
    ).toMatchObject({
      price: "0.07",
      bonus: 30,
    });
    expect(catalog.every((item) => item.chainId === 1)).toBe(true);
  });
});
