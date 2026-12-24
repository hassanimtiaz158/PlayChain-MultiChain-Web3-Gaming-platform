import { beforeEach, describe, expect, it, vi } from "vitest";
import { RewardService } from "./service.js";

const spies = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  scoreFindUnique: vi.fn(),
  eventFindFirst: vi.fn(),
  rewardFindUnique: vi.fn(),
  rewardFindFirst: vi.fn(),
  rewardCreate: vi.fn(),
  rewardUpdate: vi.fn(),
  ruleFindMany: vi.fn(),
  ruleUpsert: vi.fn(),
  walletFindFirst: vi.fn(),
  tokenTransactionCreate: vi.fn(),
  verifyReceipt: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    gameSession: { findUnique: spies.sessionFindUnique },
    playerScore: { findUnique: spies.scoreFindUnique },
    gameEvent: { findFirst: spies.eventFindFirst },
    rewardRecord: {
      findUnique: spies.rewardFindUnique,
      findFirst: spies.rewardFindFirst,
      create: spies.rewardCreate,
      update: spies.rewardUpdate,
    },
    rewardRule: {
      findMany: spies.ruleFindMany,
      upsert: spies.ruleUpsert,
    },
    wallet: { findFirst: spies.walletFindFirst },
    tokenTransaction: { create: spies.tokenTransactionCreate },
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

const session = {
  id: "session-1",
  userId: "user-1",
  chainId: 1,
  status: "active",
};
const score = {
  id: "score-1",
  gameSessionId: "session-1",
  userId: "user-1",
  chainId: 1,
  score: 600,
};
const event = {
  id: "event-1",
  gameSessionId: "session-1",
  eventType: "ReactGameOver",
  validated: true,
  suspicious: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  spies.sessionFindUnique.mockResolvedValue(session);
  spies.scoreFindUnique.mockResolvedValue(score);
  spies.eventFindFirst.mockResolvedValue(event);
  spies.rewardFindUnique.mockImplementation(
    async ({ where }: { where: { id?: string; gameSessionId?: string } }) =>
      where.id
        ? {
            id: where.id,
            userId: "user-1",
            chainId: 1,
            rewardId: "2",
            amount: "5",
            status: "approved",
            nonce: 123456,
          }
        : null,
  );
  spies.rewardFindFirst.mockResolvedValue({
    id: "reward-1",
    userId: "user-1",
    chainId: 1,
    rewardId: "2",
    amount: "5",
    status: "approved",
    nonce: 123456,
  });
  spies.ruleFindMany.mockResolvedValue([]);
  spies.walletFindFirst.mockResolvedValue({
    id: "wallet-1",
    userId: "user-1",
    address: "0xabc",
    chainId: 1,
  });
  spies.rewardCreate.mockImplementation(
    async ({ data }: { data: unknown }) => ({
      id: "reward-1",
      ...(data as object),
    }),
  );
  spies.rewardUpdate.mockImplementation(
    async ({ data }: { data: unknown }) => ({
      id: "reward-1",
      ...(data as object),
    }),
  );
  spies.tokenTransactionCreate.mockResolvedValue({ id: "token-tx-1" });
  spies.verifyReceipt.mockResolvedValue({
    verified: true,
    transactionHash: "0xdef456",
  });
});

describe("Reward processing", () => {
  it("validates gameplay events, calculates eligibility and approves a reward", async () => {
    const service = new RewardService();
    const result = await service.process({
      sessionId: "session-1",
      chainId: 1,
    });

    expect(result.eligible).toBe(true);
    expect(result.rule).toMatchObject({ rewardId: "2", amount: "5" });
    expect(spies.rewardCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      chainId: 1,
      gameSessionId: "session-1",
      rewardId: "2",
      amount: "5",
      status: "approved",
    });
    expect(result.claim).toMatchObject({
      chainKey: "ethereum",
      player: "0xabc",
      rewardId: 2,
      amount: "5",
    });
    expect(spies.verifyReceipt).not.toHaveBeenCalled();
  });

  it("rejects suspicious events, missing scores and chain mismatches", async () => {
    const service = new RewardService();

    spies.eventFindFirst.mockResolvedValueOnce({ ...event, suspicious: true });
    await expect(
      service.process({ sessionId: "session-1", chainId: 1 }),
    ).rejects.toMatchObject({ code: "INVALID_GAMEPLAY_EVENT" });

    spies.scoreFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.process({ sessionId: "session-1", chainId: 1 }),
    ).rejects.toMatchObject({ code: "NO_SCORE" });

    await expect(
      service.process({ sessionId: "session-1", chainId: 56 }),
    ).rejects.toMatchObject({ code: "CHAIN_MISMATCH" });
  });

  it("returns not eligible when the score is below the lowest threshold", async () => {
    const service = new RewardService();
    spies.scoreFindUnique.mockResolvedValueOnce({ ...score, score: 10 });

    const result = await service.process({
      sessionId: "session-1",
      chainId: 1,
    });
    expect(result).toMatchObject({
      eligible: false,
      reason: "SCORE_BELOW_THRESHOLD",
    });
    expect(spies.rewardCreate).not.toHaveBeenCalled();
  });

  it("prevents duplicate rewards for the same game session", async () => {
    const service = new RewardService();
    spies.rewardFindUnique.mockResolvedValueOnce({ id: "reward-1" });

    await expect(
      service.process({ sessionId: "session-1", chainId: 1 }),
    ).rejects.toMatchObject({ code: "DUPLICATE_REWARD" });
  });

  it("verifies the on-chain reward transaction and updates database status", async () => {
    const service = new RewardService();
    const result = await service.claimByWallet("0xabc", 1, "0xdef456");

    expect(spies.verifyReceipt).toHaveBeenCalledWith(
      "ethereum",
      "0xdef456",
      expect.objectContaining({ expectedEvent: "Reward" }),
    );
    expect(spies.rewardUpdate.mock.calls[0][0]).toMatchObject({
      where: { id: "reward-1" },
      data: { status: "claimed", txHash: "0xdef456" },
    });
    expect(spies.tokenTransactionCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      chainId: 1,
      txHash: "0xdef456",
      type: "reward",
      amount: "5",
      status: "verified",
    });
    expect(result.verified).toBe(true);
  });

  it("rejects claims with a missing hash or failed verification", async () => {
    const service = new RewardService();

    await expect(service.claimByWallet("0xabc", 1)).rejects.toMatchObject({
      code: "TX_HASH_REQUIRED",
    });

    spies.verifyReceipt.mockRejectedValueOnce(
      new Error("Transaction reverted"),
    );
    await expect(service.claim("reward-1", "0xdead01")).rejects.toMatchObject({
      code: "REWARD_VERIFICATION_FAILED",
    });
  });

  it("applies configured reward rule overrides per chain", async () => {
    const service = new RewardService();
    spies.ruleFindMany.mockResolvedValue([
      {
        chainId: 1,
        rewardId: "2",
        name: "Silver+",
        minScore: 500,
        amount: "8",
        enabled: true,
      },
    ]);

    const result = await service.process({
      sessionId: "session-1",
      chainId: 1,
    });
    expect(result.rule).toMatchObject({ rewardId: "2", amount: "8" });
    expect(result.reward).toMatchObject({ amount: "8" });
  });
});
