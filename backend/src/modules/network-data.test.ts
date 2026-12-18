import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameSessionService } from "./game-sessions/service.js";
import { GameEventService } from "./game-events/service.js";
import { WalletService } from "./wallets/service.js";
import { TokenTransactionService } from "./token-transactions/service.js";
import { TokenBalanceService } from "./token-transactions/balance-service.js";

const spies = vi.hoisted(() => ({
  gameSessionCreate: vi
    .fn()
    .mockImplementation(({ data }) =>
      Promise.resolve({ id: "session-1", ...data }),
    ),
  gameSessionFindUnique: vi
    .fn()
    .mockResolvedValue({ id: "session-1", chainId: 1 }),
  gameEventCreate: vi
    .fn()
    .mockImplementation(({ data }) =>
      Promise.resolve({ id: "event-1", ...data }),
    ),
  gameEventFindMany: vi.fn().mockResolvedValue([]),
  gameEventFindUnique: vi.fn().mockResolvedValue(null),
  walletCreate: vi
    .fn()
    .mockImplementation(({ data }) =>
      Promise.resolve({ id: "wallet-1", ...data }),
    ),
  tokenTransactionFindMany: vi.fn().mockResolvedValue([]),
  tokenBalanceUpsert: vi
    .fn()
    .mockImplementation(({ create }) =>
      Promise.resolve({ id: "balance-1", ...create }),
    ),
  tokenBalanceFindMany: vi.fn().mockResolvedValue([]),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    gameSession: {
      create: spies.gameSessionCreate,
      findUnique: spies.gameSessionFindUnique,
    },
    gameEvent: {
      create: spies.gameEventCreate,
      findMany: spies.gameEventFindMany,
      findUnique: spies.gameEventFindUnique,
    },
    wallet: { create: spies.walletCreate },
    tokenTransaction: { findMany: spies.tokenTransactionFindMany },
    tokenBalance: {
      upsert: spies.tokenBalanceUpsert,
      findMany: spies.tokenBalanceFindMany,
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  spies.gameSessionFindUnique.mockResolvedValue({
    id: "session-1",
    chainId: 1,
    status: "active",
  });
  spies.gameEventFindUnique.mockResolvedValue(null);
});

describe("Network-specific data isolation", () => {
  it("keeps Ethereum and BSC game sessions separate via chainId", async () => {
    const service = new GameSessionService();
    await service.create({ userId: "user-1", chainId: 1 });
    await service.create({ userId: "user-1", chainId: 56 });

    expect(spies.gameSessionCreate.mock.calls[0][0].data.chainId).toBe(1);
    expect(spies.gameSessionCreate.mock.calls[1][0].data.chainId).toBe(56);
  });

  it("associates wallet activity with the correct chain", async () => {
    const service = new WalletService();
    await service.create({
      userId: "user-1",
      address: "0xabc",
      chainId: 56,
    });

    expect(spies.walletCreate.mock.calls[0][0].data.chainId).toBe(56);
  });

  it("filters transaction records by chain ID", async () => {
    const service = new TokenTransactionService();
    await service.list(1);
    await service.list(56);

    expect(spies.tokenTransactionFindMany.mock.calls[0][0].where).toEqual({
      chainId: 1,
    });
    expect(spies.tokenTransactionFindMany.mock.calls[1][0].where).toEqual({
      chainId: 56,
    });
  });

  it("stores balance snapshots under a user + chain key", async () => {
    const service = new TokenBalanceService();
    await service.snapshot("user-1", 1, "100");
    await service.snapshot("user-1", 56, "200");

    expect(spies.tokenBalanceUpsert.mock.calls[0][0].where).toEqual({
      userId_chainId: { userId: "user-1", chainId: 1 },
    });
    expect(spies.tokenBalanceUpsert.mock.calls[1][0].where).toEqual({
      userId_chainId: { userId: "user-1", chainId: 56 },
    });
  });

  it("derives game event chain IDs from their game session", async () => {
    const service = new GameEventService();
    await service.create({
      gameSessionId: "session-1",
      eventType: "ReactGameOver",
      payload: '{"score":10}',
    });

    expect(spies.gameEventCreate.mock.calls[0][0].data.chainId).toBe(1);

    await service.list(56);
    expect(spies.gameEventFindMany.mock.calls[0][0].where).toEqual({
      chainId: 56,
    });
  });
});
