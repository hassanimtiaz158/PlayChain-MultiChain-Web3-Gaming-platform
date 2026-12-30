import type { ChainKey } from "../../blockchain/config.js";
import { verifyTransactionReceipt } from "../../blockchain/verification.js";
import { env } from "../../config/env.js";
import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  GAMEPLAY_CHAIN_IDS,
  REWARD_EVENT_ABI,
  RewardRulesService,
  type RewardRuleItem,
} from "./rules.js";

const rulesService = new RewardRulesService();

function chainKeyFor(chainId: number): ChainKey | null {
  if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) return null;
  return chainId === 1 ? "ethereum" : "bsc";
}

function economyContract(chainId: number): string {
  return chainId === 1
    ? env.GAME_PAYMENT_ETHEREUM_ADDRESS
    : env.GAME_PAYMENT_BSC_ADDRESS;
}

type RewardRecordLike = {
  id: string;
  userId: string;
  chainId: number;
  rewardId: string | null;
  amount: string;
  status: string;
  nonce: number | null;
};

export class RewardService {
  list(userId?: string, chainId?: number) {
    return prisma.rewardRecord.findMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(chainId ? { chainId } : {}),
      },
    });
  }

  findById(id: string) {
    return prisma.rewardRecord.findUnique({ where: { id } });
  }

  listRules(chainId?: number) {
    return rulesService.list(chainId);
  }

  upsertRule(input: Parameters<RewardRulesService["upsert"]>[0]) {
    return rulesService.upsert(input);
  }

  approve(id: string) {
    return prisma.rewardRecord.update({
      where: { id },
      data: { status: "approved", approvedAt: new Date() },
    });
  }

  /** Validates a submitted gameplay event and score, then approves an eligible reward. */
  async process(input: { sessionId: string; chainId: number }) {
    if (!GAMEPLAY_CHAIN_IDS.includes(input.chainId)) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Rewards are only supported on Ethereum and BSC",
      );
    }

    const session = await prisma.gameSession.findUnique({
      where: { id: input.sessionId },
    });
    if (!session) throw new NotFoundError("Game session not found");
    if (session.chainId !== input.chainId) {
      throw new AppError(
        400,
        "CHAIN_MISMATCH",
        "Reward chain does not match session",
      );
    }

    const score = await prisma.playerScore.findUnique({
      where: { gameSessionId: session.id },
    });
    if (!score) {
      throw new AppError(
        400,
        "NO_SCORE",
        "No score submitted for this session",
      );
    }

    const event = await prisma.gameEvent.findFirst({
      where: { gameSessionId: session.id, eventType: "ReactGameOver" },
    });
    if (!event || !event.validated || event.suspicious) {
      throw new AppError(
        400,
        "INVALID_GAMEPLAY_EVENT",
        "Gameplay event failed validation",
      );
    }

    const duplicate = await prisma.rewardRecord.findUnique({
      where: { gameSessionId: session.id },
    });
    if (duplicate) {
      throw new AppError(
        409,
        "DUPLICATE_REWARD",
        "Reward already issued for session",
      );
    }

    const rule: RewardRuleItem | null = await rulesService.resolve(
      input.chainId,
      score.score,
    );
    if (!rule) {
      return {
        eligible: false,
        score: score.score,
        reason: "SCORE_BELOW_THRESHOLD",
      };
    }

    // RewardRecord.nonce is a PostgreSQL 32-bit integer; Date.now() overflows it.
    const nonce = Math.floor(Date.now() / 1000);
    const reward = await prisma.rewardRecord.create({
      data: {
        userId: session.userId,
        chainId: input.chainId,
        gameSessionId: session.id,
        rewardId: rule.rewardId,
        amount: rule.amount,
        status: "approved",
        nonce,
        approvedAt: new Date(),
      },
    });

    return {
      eligible: true,
      score: score.score,
      rule,
      reward,
      claim: await this.buildClaimPayload(reward),
    };
  }

  async claimPayload(id: string) {
    const reward = await this.findById(id);
    if (!reward) throw new NotFoundError("Reward not found");
    return this.buildClaimPayload(reward);
  }

  private async buildClaimPayload(
    reward: RewardRecordLike & { rewardId: string | null },
  ) {
    if (reward.status === "claimed") {
      throw new AppError(
        409,
        "ALREADY_CLAIMED",
        "Reward has already been claimed",
      );
    }
    const chainKey = chainKeyFor(reward.chainId);
    if (!chainKey) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Rewards are only supported on Ethereum and BSC",
      );
    }
    const wallet = await prisma.wallet.findFirst({
      where: { userId: reward.userId, chainId: reward.chainId },
    });
    if (!wallet) throw new NotFoundError("Wallet not found for this network");

    const contract = economyContract(reward.chainId);
    return {
      chainKey,
      chainId: reward.chainId,
      ...(contract ? { contract } : {}),
      player: wallet.address,
      rewardId: Number(reward.rewardId ?? 1),
      nonce: reward.nonce ?? Math.floor(Date.now() / 1000),
      amount: reward.amount,
    };
  }

  async claimByWallet(walletAddress: string, chainId: number, txHash?: string) {
    const wallet = await prisma.wallet.findFirst({
      where: { address: walletAddress, chainId },
    });
    if (!wallet) throw new NotFoundError("Wallet not found");

    const reward = await prisma.rewardRecord.findFirst({
      where: {
        userId: wallet.userId,
        chainId,
        status: { in: ["eligible", "approved"] },
      },
      orderBy: { createdAt: "asc" },
    });
    if (!reward) throw new NotFoundError("No claimable reward found");

    return this.finalizeClaim(reward, txHash);
  }

  async claim(id: string, txHash?: string) {
    const reward = await this.findById(id);
    if (!reward) throw new NotFoundError("Reward not found");
    if (reward.status === "claimed") {
      throw new AppError(
        409,
        "ALREADY_CLAIMED",
        "Reward has already been claimed",
      );
    }
    return this.finalizeClaim(reward, txHash);
  }

  private async finalizeClaim(reward: RewardRecordLike, txHash?: string) {
    if (!txHash || !/^0x[0-9a-fA-F]+$/.test(txHash)) {
      throw new AppError(
        400,
        "TX_HASH_REQUIRED",
        "A valid transaction hash is required",
      );
    }
    const chainKey = chainKeyFor(reward.chainId);
    if (!chainKey) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Rewards are only supported on Ethereum and BSC",
      );
    }

    const contract = economyContract(reward.chainId);
    let receipt: Awaited<ReturnType<typeof verifyTransactionReceipt>>;
    try {
      receipt = await verifyTransactionReceipt(chainKey, txHash, {
        ...(contract ? { expectedContract: contract } : {}),
        expectedEvent: "Reward",
        eventAbi: REWARD_EVENT_ABI,
      });
    } catch (error) {
      throw new AppError(
        400,
        "REWARD_VERIFICATION_FAILED",
        error instanceof Error
          ? error.message
          : "Reward transaction could not be verified",
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const record = await tx.rewardRecord.update({
        where: { id: reward.id },
        data: { status: "claimed", txHash, claimedAt: new Date() },
      });
      await tx.tokenTransaction.create({
        data: {
          userId: reward.userId,
          chainId: reward.chainId,
          txHash,
          type: "reward",
          amount: reward.amount,
          status: "verified",
        },
      });
      return record;
    });

    return {
      reward: updated,
      verified: receipt.verified,
      transactionHash: receipt.transactionHash ?? txHash,
    };
  }
}
