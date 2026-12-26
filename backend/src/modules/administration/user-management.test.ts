import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserManagementService } from "./user-management.js";

const spies = vi.hoisted(() => ({
  userFindMany: vi.fn(),
  userCount: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  walletFindMany: vi.fn(),
  progressFindMany: vi.fn(),
  sessionGroupBy: vi.fn(),
  scoreGroupBy: vi.fn(),
  rewardGroupBy: vi.fn(),
  paymentGroupBy: vi.fn(),
  purchaseGroupBy: vi.fn(),
  upgradeGroupBy: vi.fn(),
  boostGroupBy: vi.fn(),
  tokenGroupBy: vi.fn(),
  historyGroupBy: vi.fn(),
  historyFindMany: vi.fn(),
  bridgeGroupBy: vi.fn(),
  adminFindUnique: vi.fn(),
  adminUpsert: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    user: {
      findMany: spies.userFindMany,
      count: spies.userCount,
      findUnique: spies.userFindUnique,
      update: spies.userUpdate,
    },
    wallet: { findMany: spies.walletFindMany },
    playerProgress: { findMany: spies.progressFindMany },
    gameSession: { groupBy: spies.sessionGroupBy },
    playerScore: { groupBy: spies.scoreGroupBy },
    rewardRecord: { groupBy: spies.rewardGroupBy },
    gamePayment: { groupBy: spies.paymentGroupBy },
    purchase: { groupBy: spies.purchaseGroupBy },
    upgrade: { groupBy: spies.upgradeGroupBy },
    playerBoost: { groupBy: spies.boostGroupBy },
    tokenTransaction: { groupBy: spies.tokenGroupBy },
    transactionHistory: {
      groupBy: spies.historyGroupBy,
      findMany: spies.historyFindMany,
    },
    bridgeTransaction: { groupBy: spies.bridgeGroupBy },
    adminUser: {
      findUnique: spies.adminFindUnique,
      upsert: spies.adminUpsert,
    },
    adminAuditLog: { create: spies.auditCreate },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.userFindMany.mockResolvedValue([]);
  spies.userCount.mockResolvedValue(0);
  spies.userFindUnique.mockResolvedValue(null);
  spies.userUpdate.mockImplementation(async ({ data }) => ({
    id: "user-1",
    ...data,
  }));
  spies.walletFindMany.mockResolvedValue([]);
  spies.progressFindMany.mockResolvedValue([]);
  spies.sessionGroupBy.mockResolvedValue([]);
  spies.scoreGroupBy.mockResolvedValue([]);
  spies.rewardGroupBy.mockResolvedValue([]);
  spies.paymentGroupBy.mockResolvedValue([]);
  spies.purchaseGroupBy.mockResolvedValue([]);
  spies.upgradeGroupBy.mockResolvedValue([]);
  spies.boostGroupBy.mockResolvedValue([]);
  spies.tokenGroupBy.mockResolvedValue([]);
  spies.historyGroupBy.mockResolvedValue([]);
  spies.historyFindMany.mockResolvedValue([]);
  spies.bridgeGroupBy.mockResolvedValue([]);
  spies.adminFindUnique.mockResolvedValue({ id: "admin-1" });
  spies.adminUpsert.mockResolvedValue({ id: "system-admin" });
  spies.auditCreate.mockImplementation(async ({ data }) => ({
    id: "audit-1",
    ...data,
  }));
});

describe("Admin user management", () => {
  it("lists users with status, wallet associations and filters", async () => {
    const user = {
      id: "user-1",
      status: "active",
      wallets: [{ address: "0xAbC", chainId: 1, network: { chainId: 1 } }],
    };
    spies.userFindMany.mockResolvedValueOnce([user]);
    spies.userCount.mockResolvedValueOnce(1);
    const service = new UserManagementService();

    const page = await service.list(
      { status: "active", wallet: "0xAbC", chainId: 1 },
      { page: 1, limit: 10 },
    );

    expect(page).toMatchObject({
      data: [user],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    expect(spies.userFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 10,
      where: {
        status: "active",
        wallets: {
          some: {
            chainId: 1,
            address: { equals: "0xAbC", mode: "insensitive" },
          },
        },
      },
      include: {
        wallets: {
          include: { network: true },
          orderBy: { chainId: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    spies.userFindMany.mockResolvedValueOnce([user]);
    const all = await service.list({ status: "active" });
    expect(all).toEqual([user]);
  });

  it("returns account status, wallets and per-network activity in user detail", async () => {
    const service = new UserManagementService();
    spies.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      status: "active",
      wallets: [
        { address: "0xabc", chainId: 1 },
        { address: "0xdef", chainId: 56 },
      ],
    });
    spies.walletFindMany.mockResolvedValue([
      { address: "0xabc", chainId: 1 },
      { address: "0xdef", chainId: 56 },
    ]);
    spies.progressFindMany.mockResolvedValue([
      { chainId: 1, level: 3, energy: 5 },
      { chainId: 56, level: 2, energy: 0 },
    ]);
    spies.sessionGroupBy.mockResolvedValue([
      { chainId: 1, _count: { _all: 2 } },
      { chainId: 56, _count: { _all: 1 } },
    ]);
    spies.scoreGroupBy.mockResolvedValue([{ chainId: 1, _count: { _all: 3 } }]);
    spies.rewardGroupBy.mockResolvedValue([
      { chainId: 56, _count: { _all: 4 } },
    ]);
    spies.paymentGroupBy.mockResolvedValue([
      { chainId: 1, _count: { _all: 1 } },
    ]);
    spies.purchaseGroupBy.mockResolvedValue([
      { chainId: 1, _count: { _all: 1 } },
    ]);
    spies.upgradeGroupBy.mockResolvedValue([
      { chainId: 1, _count: { _all: 2 } },
    ]);
    spies.boostGroupBy.mockResolvedValue([
      { chainId: 56, _count: { _all: 1 } },
    ]);
    spies.tokenGroupBy.mockResolvedValue([{ chainId: 1, _count: { _all: 5 } }]);
    spies.historyGroupBy.mockResolvedValue([
      { chainId: 56, _count: { _all: 6 } },
    ]);
    spies.bridgeGroupBy.mockImplementation(async ({ by }: { by: string[] }) => {
      if (by[0] === "sourceChainId") {
        return [{ sourceChainId: 1, _count: { _all: 2 } }];
      }
      if (by[0] === "destinationChainId") {
        return [{ destinationChainId: 56, _count: { _all: 1 } }];
      }
      return [{ chainId: 1, _count: { _all: 3 } }];
    });
    spies.historyFindMany.mockImplementation(
      async ({ where }: { where: { chainId: number } }) => [
        { id: `history-${where.chainId}`, chainId: where.chainId },
      ],
    );

    const detail = await service.detail("user-1");

    expect(detail.accountStatus).toBe("active");
    expect(detail.networkActivity).toHaveLength(3);

    const ethereum = detail.networkActivity.find(
      (entry) => entry.chainId === 1,
    );
    expect(ethereum).toMatchObject({
      name: "Ethereum Mainnet",
      gameplay: true,
      walletAddresses: ["0xabc"],
      gameSessions: 2,
      scores: 3,
      rewards: 0,
      payments: 1,
      purchases: 1,
      upgrades: 2,
      boosts: 0,
      tokenTransactions: 5,
      transactionHistory: 0,
      bridge: {
        sourceTransactions: 2,
        destinationTransactions: 0,
        chainTransactions: 3,
      },
      progress: { chainId: 1, level: 3, energy: 5 },
      recentTransactions: [{ id: "history-1", chainId: 1 }],
    });

    const bsc = detail.networkActivity.find((entry) => entry.chainId === 56);
    expect(bsc).toMatchObject({
      walletAddresses: ["0xdef"],
      gameSessions: 1,
      scores: 0,
      rewards: 4,
      boosts: 1,
      transactionHistory: 6,
      bridge: {
        sourceTransactions: 0,
        destinationTransactions: 1,
        chainTransactions: 0,
      },
      progress: { chainId: 56, level: 2, energy: 0 },
      recentTransactions: [{ id: "history-56", chainId: 56 }],
    });

    const gatelayer = detail.networkActivity.find(
      (entry) => entry.chainId === 10088,
    );
    expect(gatelayer).toMatchObject({
      gameplay: false,
      walletAddresses: [],
      gameSessions: 0,
      transactionHistory: 0,
      progress: null,
    });
    expect(
      spies.historyFindMany.mock.calls.map(
        (call) => (call[0] as { where: { chainId: number } }).where.chainId,
      ),
    ).toEqual([1, 56, 10088]);
  });

  it("serves chain-filtered activity and rejects unknown chains or users", async () => {
    const service = new UserManagementService();
    spies.userFindUnique.mockResolvedValue({ id: "user-1", status: "active" });

    const activity = await service.activity("user-1", 56);
    expect(activity).toMatchObject({
      userId: "user-1",
      accountStatus: "active",
      chainId: 56,
      activity: [
        {
          chainId: 56,
          name: "BNB Smart Chain Mainnet",
          gameSessions: 0,
          bridge: { sourceTransactions: 0, destinationTransactions: 0 },
        },
      ],
    });
    expect(spies.sessionGroupBy.mock.calls.at(-1)?.[0].where.chainId).toBe(56);
    expect(spies.historyFindMany.mock.calls.at(-1)?.[0].where.chainId).toBe(56);

    spies.userFindUnique.mockResolvedValueOnce({ id: "user-1" });
    await expect(service.activity("user-1", 999)).rejects.toMatchObject({
      statusCode: 400,
      code: "UNSUPPORTED_NETWORK",
    });

    spies.userFindUnique.mockResolvedValueOnce(null);
    await expect(service.activity("missing")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });

    spies.userFindUnique.mockResolvedValueOnce(null);
    await expect(service.detail("missing")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
  });

  it("updates account status and records an admin audit entry", async () => {
    const service = new UserManagementService();
    spies.userFindUnique.mockResolvedValueOnce({
      id: "user-1",
      status: "active",
    });

    const updated = await service.updateStatus("user-1", "suspended", {
      adminAddress: "0xadmin",
    });

    expect(updated).toMatchObject({ id: "user-1", status: "suspended" });
    expect(spies.userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { status: "suspended" },
    });
    expect(spies.adminFindUnique).toHaveBeenCalledWith({
      where: { address: "0xadmin" },
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.user.status.update",
        payload: expect.stringContaining('"previousStatus":"active"'),
      },
    });
    expect(spies.auditCreate.mock.calls[0][0].data.payload).toContain(
      '"status":"suspended"',
    );

    spies.userFindUnique.mockResolvedValueOnce(null);
    spies.auditCreate.mockClear();
    await expect(
      service.updateStatus("missing", "disabled"),
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });
    expect(spies.auditCreate).not.toHaveBeenCalled();
  });
});
