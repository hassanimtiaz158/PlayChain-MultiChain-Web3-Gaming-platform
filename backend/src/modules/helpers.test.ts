import type { FastifyRequest } from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertAuthenticatedUser,
  assertOwnedBridgeTransaction,
  assertOwnedGameSession,
  assertOwnedReward,
  resolveOwnedWallet,
} from "./helpers.js";

const spies = vi.hoisted(() => ({
  walletFindFirst: vi.fn(),
  gameSessionFindUnique: vi.fn(),
  rewardRecordFindUnique: vi.fn(),
  bridgeTransactionFindUnique: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    wallet: { findFirst: spies.walletFindFirst },
    gameSession: { findUnique: spies.gameSessionFindUnique },
    rewardRecord: { findUnique: spies.rewardRecordFindUnique },
    bridgeTransaction: { findUnique: spies.bridgeTransactionFindUnique },
  },
}));

const WALLET = "0x1234567890123456789012345678901234567890";
const request = {
  user: {
    sub: "user-1",
    sessionId: "session-1",
    walletAddress: WALLET,
    chainId: 1,
  },
} as unknown as FastifyRequest;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Authenticated resource ownership helpers", () => {
  it("binds explicit user ids to the authenticated subject", () => {
    expect(assertAuthenticatedUser(undefined, request)).toBe("user-1");
    expect(assertAuthenticatedUser("user-1", request)).toBe("user-1");
    expect(() => assertAuthenticatedUser("user-2", request)).toThrowError(
      expect.objectContaining({ statusCode: 403, code: "FORBIDDEN" }),
    );
  });

  it("only resolves wallets registered to the authenticated user", async () => {
    spies.walletFindFirst.mockResolvedValueOnce({
      id: "wallet-1",
      userId: "user-1",
      address: WALLET,
      chainId: 1,
    });
    await expect(resolveOwnedWallet(WALLET, 1, request)).resolves.toMatchObject(
      {
        id: "wallet-1",
      },
    );

    spies.walletFindFirst.mockResolvedValueOnce({
      id: "wallet-2",
      userId: "user-2",
      address: WALLET,
      chainId: 1,
    });
    await expect(resolveOwnedWallet(WALLET, 1, request)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    spies.walletFindFirst.mockResolvedValueOnce(null);
    await expect(resolveOwnedWallet(WALLET, 1, request)).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
  });

  it("enforces game session, reward and bridge transaction ownership", async () => {
    spies.gameSessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      userId: "user-1",
    });
    await expect(
      assertOwnedGameSession("session-1", request),
    ).resolves.toMatchObject({ id: "session-1" });

    spies.gameSessionFindUnique.mockResolvedValueOnce({
      id: "session-2",
      userId: "user-2",
    });
    await expect(
      assertOwnedGameSession("session-2", request),
    ).rejects.toMatchObject({ statusCode: 403 });

    spies.gameSessionFindUnique.mockResolvedValueOnce(null);
    await expect(
      assertOwnedGameSession("missing", request),
    ).rejects.toMatchObject({ statusCode: 404 });

    spies.rewardRecordFindUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
    });
    await expect(assertOwnedReward("reward-1", request)).resolves.toMatchObject(
      { id: "reward-1" },
    );

    spies.rewardRecordFindUnique.mockResolvedValueOnce({
      id: "reward-2",
      userId: "user-2",
    });
    await expect(assertOwnedReward("reward-2", request)).rejects.toMatchObject({
      statusCode: 403,
    });

    spies.rewardRecordFindUnique.mockResolvedValueOnce(null);
    await expect(assertOwnedReward("missing", request)).rejects.toMatchObject({
      statusCode: 404,
    });

    spies.bridgeTransactionFindUnique.mockResolvedValueOnce({
      id: "bridge-1",
      userId: "user-1",
    });
    await expect(
      assertOwnedBridgeTransaction("bridge-1", request),
    ).resolves.toMatchObject({ id: "bridge-1" });

    spies.bridgeTransactionFindUnique.mockResolvedValueOnce({
      id: "bridge-2",
      userId: "user-2",
    });
    await expect(
      assertOwnedBridgeTransaction("bridge-2", request),
    ).rejects.toMatchObject({ statusCode: 403 });

    spies.bridgeTransactionFindUnique.mockResolvedValueOnce(null);
    await expect(
      assertOwnedBridgeTransaction("missing", request),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
