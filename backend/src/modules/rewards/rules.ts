import type { Abi } from "viem";
import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export type RewardRuleItem = {
  chainId: number;
  rewardId: string;
  name: string;
  minScore: number;
  amount: string;
  enabled: boolean;
};

export type RewardRuleInput = RewardRuleItem;

export const GAMEPLAY_CHAIN_IDS = [1, 56];

/** Amounts are expressed in whole WHITE tokens; on-chain rewardAmounts use 18 decimals. */
const BASE_RULES: Omit<RewardRuleItem, "chainId">[] = [
  { rewardId: "1", name: "Bronze", minScore: 100, amount: "1", enabled: true },
  { rewardId: "2", name: "Silver", minScore: 500, amount: "5", enabled: true },
  { rewardId: "3", name: "Gold", minScore: 2000, amount: "20", enabled: true },
];

export const DEFAULT_REWARD_RULES: RewardRuleItem[] =
  GAMEPLAY_CHAIN_IDS.flatMap((chainId) =>
    BASE_RULES.map((rule) => ({ chainId, ...rule })),
  );

export const REWARD_EVENT_ABI = [
  {
    type: "event",
    name: "Reward",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "rewardId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
] as Abi;

export function selectBestRule(
  rules: RewardRuleItem[],
  score: number,
): RewardRuleItem | null {
  return (
    rules
      .filter((rule) => rule.enabled && rule.minScore <= score)
      .sort((a, b) => b.minScore - a.minScore)[0] ?? null
  );
}

function ruleKey(rule: { chainId: number; rewardId: string }): string {
  return `${rule.chainId}:${rule.rewardId}`;
}

export class RewardRulesService {
  async list(chainId?: number): Promise<RewardRuleItem[]> {
    const stored = await prisma.rewardRule.findMany({
      where: chainId ? { chainId } : undefined,
    });
    const overrides = new Map(stored.map((rule) => [ruleKey(rule), rule]));

    const merged = DEFAULT_REWARD_RULES.filter(
      (rule) => !chainId || rule.chainId === chainId,
    ).map((rule) => {
      const override = overrides.get(ruleKey(rule));
      if (!override) return rule;
      overrides.delete(ruleKey(rule));
      return {
        chainId: rule.chainId,
        rewardId: rule.rewardId,
        name: override.name,
        minScore: override.minScore,
        amount: override.amount,
        enabled: override.enabled,
      };
    });

    for (const rule of overrides.values()) {
      merged.push({
        chainId: rule.chainId,
        rewardId: rule.rewardId,
        name: rule.name,
        minScore: rule.minScore,
        amount: rule.amount,
        enabled: rule.enabled,
      });
    }
    return merged;
  }

  upsert(input: RewardRuleInput) {
    if (!GAMEPLAY_CHAIN_IDS.includes(input.chainId)) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Rewards are only supported on Ethereum and BSC",
      );
    }
    const data = {
      name: input.name,
      minScore: input.minScore,
      amount: input.amount,
      enabled: input.enabled,
    };
    return prisma.rewardRule.upsert({
      where: {
        chainId_rewardId: { chainId: input.chainId, rewardId: input.rewardId },
      },
      create: {
        chainId: input.chainId,
        rewardId: input.rewardId,
        ...data,
      },
      update: data,
    });
  }

  async resolve(
    chainId: number,
    score: number,
  ): Promise<RewardRuleItem | null> {
    const rules = await this.list(chainId);
    return selectBestRule(rules, score);
  }
}
