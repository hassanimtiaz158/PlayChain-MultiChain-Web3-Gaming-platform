import { beforeEach, describe, expect, it, vi } from "vitest";
import { TokenTransactionService } from "./token-transactions/service.js";
import { TokenBalanceService } from "./token-transactions/balance-service.js";
import { UserService } from "./users/service.js";
import { WalletService } from "./wallets/service.js";
import { BridgeTransactionService } from "./bridge-transactions/service.js";

const spies = vi.hoisted(() => ({
  userFindMany: vi.fn(),
  userCount: vi.fn(),
  userCreate: vi.fn(),
  userFindUnique: vi.fn(),
  userUpdate: vi.fn(),
  walletFindMany: vi.fn(),
  walletCreate: vi.fn(),
  walletFindFirst: vi.fn(),
  balanceUpsert: vi.fn(),
  balanceFindMany: vi.fn(),
  tokenTransactionFindMany: vi.fn(),
  tokenTransactionCount: vi.fn(),
  tokenTransactionFindUnique: vi.fn(),
  bridgeTransactionCreate: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    user: {
      findMany: spies.userFindMany,
      count: spies.userCount,
      create: spies.userCreate,
      findUnique: spies.userFindUnique,
      update: spies.userUpdate,
    },
    wallet: {
      findMany: spies.walletFindMany,
      create: spies.walletCreate,
      findFirst: spies.walletFindFirst,
    },
    tokenBalance: {
      upsert: spies.balanceUpsert,
      findMany: spies.balanceFindMany,
    },
    tokenTransaction: {
      findMany: spies.tokenTransactionFindMany,
      count: spies.tokenTransactionCount,
      findUnique: spies.tokenTransactionFindUnique,
    },
    bridgeTransaction: { create: spies.bridgeTransactionCreate },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  spies.userFindMany.mockResolvedValue([]);
  spies.userCount.mockResolvedValue(0);
  spies.userCreate.mockImplementation(async ({ data }: { data: object }) => ({
    id: "user-1",
    ...data,
  }));
  spies.userFindUnique.mockResolvedValue({ id: "user-1", status: "active" });
  spies.userUpdate.mockImplementation(
    async ({ where, data }: { where: object; data: object }) => ({
      ...where,
      ...data,
    }),
  );
  spies.walletFindMany.mockResolvedValue([]);
  spies.walletCreate.mockImplementation(async ({ data }: { data: object }) => ({
    id: "wallet-1",
    ...data,
  }));
  spies.walletFindFirst.mockResolvedValue(null);
  spies.balanceUpsert.mockImplementation(
    async ({ create, update }: { create: object; update: object }) => ({
      id: "balance-1",
      ...create,
      ...update,
    }),
  );
  spies.balanceFindMany.mockResolvedValue([]);
  spies.tokenTransactionFindMany.mockResolvedValue([]);
  spies.tokenTransactionCount.mockResolvedValue(0);
  spies.tokenTransactionFindUnique.mockResolvedValue(null);
  spies.bridgeTransactionCreate.mockImplementation(
    async ({ data }: { data: object }) => ({
      id: "bridge-1",
      ...data,
    }),
  );
});

describe("Database persistence services", () => {
  it("persists users and wallets and supports paginated user reads", async () => {
    const users = new UserService();
    const created = await users.create({ status: "active" });
    expect(spies.userCreate).toHaveBeenCalledWith({
      data: { status: "active" },
    });
    expect(created).toMatchObject({ id: "user-1", status: "active" });

    await users.update("user-1", "suspended");
    expect(spies.userUpdate).toHaveBeenCalledWith({
      where: { id: "user-1" },
      data: { status: "suspended" },
    });

    spies.userFindMany.mockResolvedValueOnce([{ id: "user-1" }]);
    spies.userCount.mockResolvedValueOnce(3);
    const page = await users.list({ page: 2, limit: 2 });
    expect(spies.userFindMany).toHaveBeenCalledWith({ skip: 2, take: 2 });
    expect(page).toEqual({
      data: [{ id: "user-1" }],
      meta: { page: 2, limit: 2, total: 3, totalPages: 2 },
    });

    const wallets = new WalletService();
    await wallets.create({
      userId: "user-1",
      address: "0xabc",
      chainId: 1,
    });
    expect(spies.walletCreate).toHaveBeenCalledWith({
      data: { userId: "user-1", address: "0xabc", chainId: 1 },
    });
    await wallets.findByAddress("0xabc");
    expect(spies.walletFindFirst).toHaveBeenCalledWith({
      where: { address: "0xabc" },
    });
    await wallets.list();
    expect(spies.walletFindMany).toHaveBeenCalledTimes(1);
  });

  it("upserts chain-scoped balance snapshots and filters them", async () => {
    const balances = new TokenBalanceService();
    const snapshot = await balances.snapshot(
      "user-1",
      56,
      "1500000000000000000",
    );

    expect(spies.balanceUpsert).toHaveBeenCalledWith({
      where: { userId_chainId: { userId: "user-1", chainId: 56 } },
      create: { userId: "user-1", chainId: 56, balance: "1500000000000000000" },
      update: { balance: "1500000000000000000" },
    });
    expect(snapshot).toMatchObject({
      userId: "user-1",
      chainId: 56,
      balance: "1500000000000000000",
    });

    spies.balanceFindMany.mockResolvedValueOnce([snapshot]);
    await balances.list("user-1", 56);
    expect(spies.balanceFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1", chainId: 56 },
    });
  });

  it("stores token transaction queries and derives bridge chain metadata", async () => {
    const transactions = new TokenTransactionService();
    spies.tokenTransactionFindMany.mockResolvedValueOnce([{ id: "tx-1" }]);
    spies.tokenTransactionCount.mockResolvedValueOnce(1);

    const page = await transactions.list(1, { page: 1, limit: 20 }, "user-1");
    expect(spies.tokenTransactionFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 20,
      where: { chainId: 1, userId: "user-1" },
    });
    expect(page).toMatchObject({
      data: [{ id: "tx-1" }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });

    await transactions.findByHash(1, "0xabc");
    expect(spies.tokenTransactionFindUnique).toHaveBeenCalledWith({
      where: { chainId_txHash: { chainId: 1, txHash: "0xabc" } },
    });

    const bridge = new BridgeTransactionService();
    const created = await bridge.create({
      userId: "user-1",
      route: "ethereum-to-bsc",
      amount: "10",
      sourceTx: "0xsource",
    });
    expect(spies.bridgeTransactionCreate).toHaveBeenCalledWith({
      data: {
        userId: "user-1",
        route: "ethereum-to-bsc",
        amount: "10",
        chainId: 1,
        sourceChainId: 1,
        destinationChainId: 56,
        status: "CREATED",
        attempts: 1,
        sourceTx: "0xsource",
      },
    });
    expect(created).toMatchObject({
      route: "ethereum-to-bsc",
      sourceChainId: 1,
      destinationChainId: 56,
      status: "CREATED",
    });
  });
});
