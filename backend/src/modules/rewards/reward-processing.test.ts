import { beforeEach, describe, expect, it, vi } from "vitest";
import { RewardService } from "./service.js";
import {
  DEFAULT_REWARD_RULES,
  RewardRulesService,
  selectBestRule,
} from "./rules.js";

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
    const created = spies.rewardCreate.mock.calls[0][0].data as {
      nonce: number;
    };
    expect(spies.rewardCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      chainId: 1,
      gameSessionId: "session-1",
      rewardId: "2",
      amount: "5",
      status: "approved",
    });
    // RewardRecord.nonce is a 32-bit integer; millisecond timestamps overflow it.
    expect(created.nonce).toBeGreaterThan(0);
    expect(created.nonce).toBeLessThanOrEqual(2_147_483_647);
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

  it("rejects reward processing on unsupported networks and missing sessions", async () => {
    const service = new RewardService();

    await expect(
      service.process({ sessionId: "session-1", chainId: 10088 }),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_NETWORK" });

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.process({ sessionId: "missing", chainId: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects missing, unsupported, invalid-hash and already-claimed rewards", async () => {
    const service = new RewardService();

    spies.walletFindFirst.mockResolvedValueOnce(null);
    await expect(
      service.claimByWallet("0xunknown", 1, "0xdef456"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    spies.rewardFindFirst.mockResolvedValueOnce(null);
    await expect(
      service.claimByWallet("0xabc", 1, "0xdef456"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await expect(
      service.claimByWallet("0xabc", 1, "not-a-hash"),
    ).rejects.toMatchObject({ code: "TX_HASH_REQUIRED" });
    expect(spies.verifyReceipt).not.toHaveBeenCalled();

    spies.rewardFindUnique.mockResolvedValueOnce({
      id: "reward-1",
      userId: "user-1",
      chainId: 1,
      rewardId: "2",
      amount: "5",
      status: "claimed",
      nonce: 123456,
    });
    await expect(service.claim("reward-1", "0xdef456")).rejects.toMatchObject({
      code: "ALREADY_CLAIMED",
    });

    spies.rewardFindUnique.mockResolvedValueOnce({
      id: "reward-unsupported",
      userId: "user-1",
      chainId: 10088,
      rewardId: "1",
      amount: "1",
      status: "approved",
      nonce: 123456,
    });
    await expect(
      service.claim("reward-unsupported", "0xdef456"),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_NETWORK" });
    expect(spies.verifyReceipt).not.toHaveBeenCalled();
  });

  it("verifies BSC reward claims and builds claim payloads", async () => {
    const service = new RewardService();
    const bscReward = {
      id: "reward-bsc",
      userId: "user-1",
      chainId: 56,
      rewardId: "3",
      amount: "20",
      status: "approved",
      nonce: 654321,
    };
    spies.rewardFindFirst.mockResolvedValueOnce(bscReward);

    const claim = await service.claimByWallet("0xabc", 56, "0xdef456");
    expect(spies.verifyReceipt).toHaveBeenCalledWith(
      "bsc",
      "0xdef456",
      expect.objectContaining({ expectedEvent: "Reward" }),
    );
    expect(
      spies.tokenTransactionCreate.mock.calls.at(-1)?.[0].data,
    ).toMatchObject({
      chainId: 56,
      type: "reward",
      amount: "20",
      status: "verified",
    });
    expect(claim).toMatchObject({
      verified: true,
      transactionHash: "0xdef456",
    });

    spies.rewardFindUnique.mockResolvedValueOnce({
      ...bscReward,
      status: "approved",
      nonce: 777,
    });
    await expect(service.claimPayload("reward-bsc")).resolves.toMatchObject({
      chainKey: "bsc",
      chainId: 56,
      player: "0xabc",
      rewardId: 3,
      nonce: 777,
      amount: "20",
    });

    spies.rewardFindUnique.mockResolvedValueOnce({
      ...bscReward,
      status: "claimed",
    });
    await expect(service.claimPayload("reward-bsc")).rejects.toMatchObject({
      code: "ALREADY_CLAIMED",
    });

    spies.rewardFindUnique.mockResolvedValueOnce(null);
    await expect(service.claimPayload("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("calculates eligibility thresholds and respects disabled and custom rules", async () => {
    const chainOneRules = DEFAULT_REWARD_RULES.filter(
      (rule) => rule.chainId === 1,
    );

    expect(selectBestRule(chainOneRules, 99)).toBeNull();
    expect(selectBestRule(chainOneRules, 100)).toMatchObject({
      rewardId: "1",
      amount: "1",
    });
    expect(selectBestRule(chainOneRules, 499)).toMatchObject({
      rewardId: "1",
    });
    expect(selectBestRule(chainOneRules, 500)).toMatchObject({
      rewardId: "2",
      amount: "5",
    });
    expect(selectBestRule(chainOneRules, 2000)).toMatchObject({
      rewardId: "3",
      amount: "20",
    });

    const withoutSilver = chainOneRules.map((rule) =>
      rule.rewardId === "2" ? { ...rule, enabled: false } : rule,
    );
    expect(selectBestRule(withoutSilver, 600)).toMatchObject({
      rewardId: "1",
    });

    const customRules = [
      ...chainOneRules,
      {
        chainId: 1,
        rewardId: "4",
        name: "Platinum",
        minScore: 5000,
        amount: "50",
        enabled: true,
      },
    ];
    expect(selectBestRule(customRules, 5000)).toMatchObject({
      rewardId: "4",
      amount: "50",
    });

    const rulesService = new RewardRulesService();
    spies.ruleFindMany.mockResolvedValueOnce([
      {
        chainId: 1,
        rewardId: "2",
        name: "Silver+",
        minScore: 500,
        amount: "8",
        enabled: true,
      },
      {
        chainId: 1,
        rewardId: "4",
        name: "Platinum",
        minScore: 5000,
        amount: "50",
        enabled: true,
      },
    ]);
    const merged = await rulesService.list(1);
    expect(merged).toHaveLength(4);
    expect(merged.find((rule) => rule.rewardId === "2")).toEqual({
      chainId: 1,
      rewardId: "2",
      name: "Silver+",
      minScore: 500,
      amount: "8",
      enabled: true,
    });
    expect(merged.find((rule) => rule.rewardId === "4")).toMatchObject({
      name: "Platinum",
      amount: "50",
    });

    let unsupportedError: unknown;
    try {
      rulesService.upsert({
        chainId: 10088,
        rewardId: "1",
        name: "Invalid",
        minScore: 100,
        amount: "1",
        enabled: true,
      });
    } catch (error) {
      unsupportedError = error;
    }
    expect(unsupportedError).toMatchObject({ code: "UNSUPPORTED_NETWORK" });

    await rulesService.upsert({
      chainId: 56,
      rewardId: "2",
      name: "Silver BSC",
      minScore: 400,
      amount: "6",
      enabled: true,
    });
    expect(spies.ruleUpsert).toHaveBeenCalledWith({
      where: { chainId_rewardId: { chainId: 56, rewardId: "2" } },
      create: {
        chainId: 56,
        rewardId: "2",
        name: "Silver BSC",
        minScore: 400,
        amount: "6",
        enabled: true,
      },
      update: {
        name: "Silver BSC",
        minScore: 400,
        amount: "6",
        enabled: true,
      },
    });
  });
});
