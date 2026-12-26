import { beforeEach, describe, expect, it, vi } from "vitest";
import { TransactionManagementService } from "./transactions.js";

const spies = vi.hoisted(() => ({
  tokenFindMany: vi.fn(),
  tokenCount: vi.fn(),
  tokenGroupBy: vi.fn(),
  rewardFindMany: vi.fn(),
  rewardCount: vi.fn(),
  rewardGroupBy: vi.fn(),
  purchaseFindMany: vi.fn(),
  purchaseCount: vi.fn(),
  purchaseGroupBy: vi.fn(),
  bridgeFindMany: vi.fn(),
  bridgeCount: vi.fn(),
  bridgeGroupBy: vi.fn(),
  historyFindMany: vi.fn(),
  historyCount: vi.fn(),
  historyGroupBy: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    tokenTransaction: {
      findMany: spies.tokenFindMany,
      count: spies.tokenCount,
      groupBy: spies.tokenGroupBy,
    },
    rewardRecord: {
      findMany: spies.rewardFindMany,
      count: spies.rewardCount,
      groupBy: spies.rewardGroupBy,
    },
    purchase: {
      findMany: spies.purchaseFindMany,
      count: spies.purchaseCount,
      groupBy: spies.purchaseGroupBy,
    },
    bridgeTransaction: {
      findMany: spies.bridgeFindMany,
      count: spies.bridgeCount,
      groupBy: spies.bridgeGroupBy,
    },
    transactionHistory: {
      findMany: spies.historyFindMany,
      count: spies.historyCount,
      groupBy: spies.historyGroupBy,
    },
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  for (const spy of [
    spies.tokenFindMany,
    spies.rewardFindMany,
    spies.purchaseFindMany,
    spies.bridgeFindMany,
    spies.historyFindMany,
    spies.tokenGroupBy,
    spies.rewardGroupBy,
    spies.purchaseGroupBy,
    spies.bridgeGroupBy,
    spies.historyGroupBy,
  ]) {
    spy.mockResolvedValue([]);
  }
  for (const spy of [
    spies.tokenCount,
    spies.rewardCount,
    spies.purchaseCount,
    spies.bridgeCount,
    spies.historyCount,
  ]) {
    spy.mockResolvedValue(0);
  }
});

describe("TransactionManagementService listings", () => {
  it("lists token transactions with filters and optional pagination", async () => {
    const service = new TransactionManagementService();
    const from = new Date("2026-01-01");
    const to = new Date("2026-01-31");

    await service.listTokenTransactions({
      chainId: 1,
      userId: "user-1",
      type: "transfer",
      status: "confirmed",
      txHash: "0xABC",
      from,
      to,
    });
    expect(spies.tokenFindMany).toHaveBeenCalledWith({
      where: {
        chainId: 1,
        userId: "user-1",
        type: "transfer",
        status: "confirmed",
        txHash: "0xabc",
        createdAt: { gte: from, lte: to },
      },
      include: {
        user: { select: { id: true, status: true } },
        network: { select: { chainId: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(spies.tokenCount).not.toHaveBeenCalled();

    spies.tokenCount.mockResolvedValueOnce(5);
    const page = await service.listTokenTransactions(
      { chainId: 56 },
      {
        page: 2,
        limit: 2,
      },
    );
    expect(page).toMatchObject({
      data: [],
      meta: { page: 2, limit: 2, total: 5, totalPages: 3 },
    });
    expect(spies.tokenFindMany).toHaveBeenLastCalledWith({
      skip: 2,
      take: 2,
      where: { chainId: 56 },
      include: expect.any(Object),
      orderBy: { createdAt: "desc" },
    });
  });

  it("lists rewards with game session and reward filters", async () => {
    const service = new TransactionManagementService();
    const from = new Date("2026-02-01");
    const to = new Date("2026-02-02");
    spies.rewardCount.mockResolvedValueOnce(4);
    const page = await service.listRewards(
      {
        chainId: 10088,
        userId: "user-1",
        gameSessionId: "game-1",
        rewardId: "daily",
        status: "claimed",
        txHash: "0xDEF",
        from,
        to,
      },
      { page: 1, limit: 10 },
    );
    expect(spies.rewardFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 10,
      where: {
        chainId: 10088,
        userId: "user-1",
        gameSessionId: "game-1",
        rewardId: "daily",
        status: "claimed",
        txHash: "0xdef",
        createdAt: { gte: from, lte: to },
      },
      include: {
        user: { select: { id: true, status: true } },
        network: { select: { chainId: true, name: true } },
        gameSession: {
          select: { id: true, status: true, chainId: true, createdAt: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    expect(page).toMatchObject({ meta: { total: 4 } });

    await service.listRewards();
    expect(spies.rewardFindMany).toHaveBeenLastCalledWith({
      where: {},
      include: expect.any(Object),
      orderBy: { createdAt: "desc" },
    });
  });

  it("lists purchases with package and status filters", async () => {
    const service = new TransactionManagementService();
    await service.listPurchases({
      chainId: 1,
      userId: "user-1",
      packageId: "basic",
      status: "completed",
    });
    expect(spies.purchaseFindMany).toHaveBeenCalledWith({
      where: {
        chainId: 1,
        userId: "user-1",
        packageId: "basic",
        status: "completed",
      },
      include: {
        user: { select: { id: true, status: true } },
        network: { select: { chainId: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    spies.purchaseCount.mockResolvedValueOnce(1);
    const page = await service.listPurchases(
      { packageId: "basic" },
      { page: 1, limit: 5 },
    );
    expect(page).toMatchObject({
      meta: {
        page: 1,
        limit: 5,
        total: 1,
        totalPages: 1,
      },
    });
  });

  it("lists bridge transactions with chain, route and delay filters", async () => {
    const service = new TransactionManagementService();
    const from = new Date("2026-03-01");
    const to = new Date("2026-03-02");

    await service.listBridgeTransactions({
      chainId: 1,
      sourceChainId: 1,
      destinationChainId: 10088,
      userId: "user-1",
      route: "ethereum-to-gatelayer",
      status: "PENDING",
      delayed: true,
      from,
      to,
    });
    expect(spies.bridgeFindMany).toHaveBeenCalledWith({
      where: {
        OR: [{ chainId: 1 }, { sourceChainId: 1 }, { destinationChainId: 1 }],
        sourceChainId: 1,
        destinationChainId: 10088,
        userId: "user-1",
        route: "ethereum-to-gatelayer",
        status: "PENDING",
        delayedSince: { not: null },
        createdAt: { gte: from, lte: to },
      },
      include: {
        user: { select: { id: true, status: true } },
        network: { select: { chainId: true, name: true } },
        sourceNetwork: { select: { chainId: true, name: true } },
        destinationNetwork: { select: { chainId: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    await service.listBridgeTransactions({ delayed: false });
    expect(spies.bridgeFindMany).toHaveBeenLastCalledWith({
      where: { delayedSince: null },
      include: expect.any(Object),
      orderBy: { createdAt: "desc" },
    });

    spies.bridgeCount.mockResolvedValueOnce(6);
    const page = await service.listBridgeTransactions(
      {},
      { page: 2, limit: 4 },
    );
    expect(page).toMatchObject({
      data: [],
      meta: { page: 2, limit: 4, total: 6, totalPages: 2 },
    });
  });
});

describe("TransactionManagementService monitoring", () => {
  it("aggregates failed transactions across sources and bridge health", async () => {
    const service = new TransactionManagementService();
    const from = new Date("2026-01-01");
    const to = new Date("2026-01-31");
    spies.tokenFindMany.mockResolvedValue([
      {
        id: "t1",
        chainId: 1,
        userId: "u1",
        status: "failed",
        amount: "5",
        txHash: "0xt",
        createdAt: new Date("2026-01-03"),
      },
    ]);
    spies.tokenCount.mockResolvedValue(3);
    spies.rewardFindMany.mockResolvedValue([
      {
        id: "r1",
        chainId: 1,
        userId: "u1",
        status: "rejected",
        amount: "2",
        txHash: null,
        createdAt: new Date("2026-01-04"),
      },
    ]);
    spies.rewardCount.mockResolvedValue(2);
    spies.purchaseFindMany.mockResolvedValue([
      {
        id: "p1",
        chainId: 1,
        userId: "u1",
        status: "cancelled",
        amount: "3",
        createdAt: new Date("2026-01-02"),
      },
    ]);
    spies.purchaseCount.mockResolvedValue(1);
    spies.bridgeFindMany.mockResolvedValue([
      {
        id: "b1",
        sourceChainId: 1,
        chainId: 1,
        userId: "u1",
        status: "RETRY_REQUIRED",
        amount: "4",
        sourceTx: "0xs",
        destTx: null,
        lastError: "rpc timeout",
        createdAt: new Date("2026-01-05"),
      },
    ]);
    spies.bridgeCount.mockResolvedValue(2);
    spies.historyFindMany.mockResolvedValue([
      {
        id: "h1",
        chainId: 1,
        userId: "u1",
        status: "reorged",
        amount: null,
        txHash: "0xh",
        eventName: "Transfer",
        occurredAt: new Date("2026-01-01"),
      },
    ]);
    spies.historyCount.mockResolvedValue(4);
    spies.bridgeGroupBy.mockResolvedValue([
      { status: "COMPLETED", _count: { _all: 2 } },
      { status: "FAILED", _count: { _all: 1 } },
      { status: "RETRY_REQUIRED", _count: { _all: 1 } },
    ]);
    spies.bridgeCount.mockResolvedValueOnce(2).mockResolvedValueOnce(2);

    const result = await service.monitorFailedTransactions({
      chainId: 1,
      userId: "u1",
      from,
      to,
      limit: 500,
    });

    expect(result.limit).toBe(200);
    expect(result.filters).toEqual({
      chainId: 1,
      userId: "u1",
      from,
      to,
    });
    expect(result.totals).toEqual({
      tokenTransactions: 3,
      rewards: 2,
      purchases: 1,
      bridgeTransactions: 2,
      transactionHistory: 4,
      total: 12,
    });
    expect(result.bridgeHealth).toEqual({
      statuses: { COMPLETED: 2, FAILED: 1, RETRY_REQUIRED: 1 },
      failed: 1,
      retryRequired: 1,
      delayed: 2,
    });
    expect(result.items.map((item) => item.id)).toEqual([
      "b1",
      "r1",
      "t1",
      "p1",
      "h1",
    ]);
    expect(result.items[0]).toMatchObject({
      source: "bridgeTransaction",
      status: "RETRY_REQUIRED",
      txHash: "0xs",
      reason: "rpc timeout",
      chainId: 1,
    });
    expect(result.items[3]).toMatchObject({
      source: "purchase",
      txHash: null,
      amount: "3",
    });
    expect(result.items[4]).toMatchObject({
      source: "transactionHistory",
      amount: "0",
      reason: "Transfer",
    });

    expect(spies.tokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          chainId: 1,
          userId: "u1",
          createdAt: { gte: from, lte: to },
          status: { in: ["failed", "reverted"] },
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    );
    expect(spies.rewardFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["failed", "rejected"] },
        }),
      }),
    );
    expect(spies.purchaseFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["failed", "reverted", "cancelled"] },
        }),
      }),
    );
    expect(spies.historyFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: ["failed", "reorged"] },
          occurredAt: { gte: from, lte: to },
        }),
        orderBy: { occurredAt: "desc" },
        take: 200,
      }),
    );
    expect(spies.bridgeGroupBy).toHaveBeenCalledWith({
      by: ["status"],
      where: {
        AND: [
          {
            OR: [
              { chainId: 1 },
              { sourceChainId: 1 },
              { destinationChainId: 1 },
            ],
          },
          { userId: "u1" },
          { createdAt: { gte: from, lte: to } },
        ],
      },
      _count: { _all: true },
    });
    expect(spies.bridgeCount).toHaveBeenLastCalledWith({
      where: {
        AND: [
          {
            AND: [
              {
                OR: [
                  { chainId: 1 },
                  { sourceChainId: 1 },
                  { destinationChainId: 1 },
                ],
              },
              { userId: "u1" },
              { createdAt: { gte: from, lte: to } },
            ],
          },
          { delayedSince: { not: null } },
        ],
      },
    });
  });

  it("clamps failed monitoring limit to at least 1", async () => {
    const service = new TransactionManagementService();
    const result = await service.monitorFailedTransactions({ limit: 0 });
    expect(result.limit).toBe(1);
    expect(result.items).toEqual([]);
    expect(result.totals.total).toBe(0);
    expect(spies.tokenFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 1 }),
    );
  });

  it("returns per-status transaction health counts and delayed bridges", async () => {
    const service = new TransactionManagementService();
    const from = new Date("2026-04-01");
    const to = new Date("2026-04-30");
    spies.tokenGroupBy.mockResolvedValue([
      { status: "confirmed", _count: { _all: 4 } },
    ]);
    spies.rewardGroupBy.mockResolvedValue([
      { status: "claimed", _count: { _all: 3 } },
    ]);
    spies.purchaseGroupBy.mockResolvedValue([
      { status: "completed", _count: { _all: 2 } },
    ]);
    spies.bridgeGroupBy.mockResolvedValue([
      { status: "COMPLETED", _count: { _all: 5 } },
      { status: "FAILED", _count: { _all: 2 } },
      { status: "RETRY_REQUIRED", _count: { _all: 1 } },
    ]);
    spies.historyGroupBy.mockResolvedValue([
      { status: "confirmed", _count: { _all: 7 } },
      { status: "failed", _count: { _all: 1 } },
    ]);
    spies.bridgeCount.mockResolvedValue(3);

    const result = await service.health({
      chainId: 56,
      userId: "u2",
      from,
      to,
    });

    expect(result.filters).toEqual({
      chainId: 56,
      userId: "u2",
      from,
      to,
    });
    expect(result.transactions).toEqual({
      tokenTransactions: { confirmed: 4 },
      rewards: { claimed: 3 },
      purchases: { completed: 2 },
      transactionHistory: { confirmed: 7, failed: 1 },
    });
    expect(result.bridge).toEqual({
      statuses: { COMPLETED: 5, FAILED: 2, RETRY_REQUIRED: 1 },
      failed: 2,
      retryRequired: 1,
      delayed: 3,
    });
    expect(spies.tokenGroupBy).toHaveBeenCalledWith({
      by: ["status"],
      where: {
        chainId: 56,
        userId: "u2",
        createdAt: { gte: from, lte: to },
      },
      _count: { _all: true },
    });
    expect(spies.historyGroupBy).toHaveBeenCalledWith({
      by: ["status"],
      where: {
        chainId: 56,
        userId: "u2",
        occurredAt: { gte: from, lte: to },
      },
      _count: { _all: true },
    });
    expect(spies.bridgeGroupBy).toHaveBeenCalledWith({
      by: ["status"],
      where: {
        AND: [
          {
            OR: [
              { chainId: 56 },
              { sourceChainId: 56 },
              { destinationChainId: 56 },
            ],
          },
          { userId: "u2" },
          { createdAt: { gte: from, lte: to } },
        ],
      },
      _count: { _all: true },
    });
  });
});
