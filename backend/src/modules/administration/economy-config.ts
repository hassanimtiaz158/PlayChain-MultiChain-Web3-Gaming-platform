import { AppError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { GAMEPLAY_CHAIN_IDS } from "../payments/catalog.js";
import { PaymentService } from "../payments/service.js";
import { ProgressionService } from "../progression/service.js";
import { RewardService } from "../rewards/service.js";
import { recordAdminAudit, type AdminActor } from "./audit.js";

const payments = new PaymentService();
const progression = new ProgressionService();
const rewards = new RewardService();

export type EconomyPriceInput = Omit<
  Parameters<PaymentService["upsertPrice"]>[0],
  "enabled"
> & { enabled?: boolean };
export type RewardRuleInput = Omit<
  Parameters<RewardService["upsertRule"]>[0],
  "enabled"
> & { enabled?: boolean };
export type UpgradeConfigInput = Omit<
  Parameters<ProgressionService["upsertUpgrade"]>[0],
  "enabled"
> & { enabled?: boolean };
export type BoostConfigInput = Omit<
  Parameters<ProgressionService["upsertBoostRule"]>[0],
  "enabled"
> & { enabled?: boolean };

function assertGameplayChain(chainId: number): void {
  if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) {
    throw new AppError(
      400,
      "UNSUPPORTED_NETWORK",
      "Economy configuration is only supported on Ethereum and BSC",
    );
  }
}

export class EconomyConfigService {
  snapshot(chainId?: number) {
    return Promise.all([
      payments.listPrices(chainId),
      rewards.listRules(chainId),
      progression.listUpgrades(chainId),
      progression.listBoostRules(chainId),
    ]).then(([prices, rewardRules, upgrades, boosts]) => ({
      chainId: chainId ?? null,
      prices,
      rewardRules,
      upgrades,
      boosts,
    }));
  }

  listAuditLogs(action?: string) {
    return prisma.adminAuditLog.findMany({
      where: action ? { action } : undefined,
      orderBy: { createdAt: "desc" },
    });
  }

  async updatePrice(input: EconomyPriceInput, actor: AdminActor = {}) {
    assertGameplayChain(input.chainId);
    return prisma.$transaction(async (tx) => {
      const data = {
        price: String(input.price),
        bonus: input.bonus ?? null,
        enabled: input.enabled ?? true,
      };
      const config = await tx.economyPrice.upsert({
        where: {
          chainId_kind_itemId: {
            chainId: input.chainId,
            kind: input.kind,
            itemId: input.itemId,
          },
        },
        create: {
          chainId: input.chainId,
          kind: input.kind,
          itemId: input.itemId,
          ...data,
        },
        update: data,
      });
      await recordAdminAudit(
        "economy.price.update",
        { input, config },
        actor,
        tx,
      );
      return config;
    });
  }

  async updateRewardRule(input: RewardRuleInput, actor: AdminActor = {}) {
    assertGameplayChain(input.chainId);
    return prisma.$transaction(async (tx) => {
      const data = {
        name: input.name,
        minScore: input.minScore,
        amount: input.amount,
        enabled: input.enabled ?? true,
      };
      const rule = await tx.rewardRule.upsert({
        where: {
          chainId_rewardId: {
            chainId: input.chainId,
            rewardId: input.rewardId,
          },
        },
        create: {
          chainId: input.chainId,
          rewardId: input.rewardId,
          ...data,
        },
        update: data,
      });
      await recordAdminAudit(
        "economy.rewardRule.update",
        { input, rule },
        actor,
        tx,
      );
      return rule;
    });
  }

  async updateUpgradeConfig(input: UpgradeConfigInput, actor: AdminActor = {}) {
    assertGameplayChain(input.chainId);
    return prisma.$transaction(async (tx) => {
      const data = {
        name: input.name,
        price: input.price,
        maxLevel: input.maxLevel,
        minTokenBalance: input.minTokenBalance,
        enabled: input.enabled ?? true,
      };
      const config = await tx.upgradeConfig.upsert({
        where: {
          chainId_upgradeId: {
            chainId: input.chainId,
            upgradeId: input.upgradeId,
          },
        },
        create: {
          chainId: input.chainId,
          upgradeId: input.upgradeId,
          ...data,
        },
        update: data,
      });
      await recordAdminAudit(
        "economy.upgradeConfig.update",
        { input, config },
        actor,
        tx,
      );
      return config;
    });
  }

  async updateBoostConfig(input: BoostConfigInput, actor: AdminActor = {}) {
    assertGameplayChain(input.chainId);
    return prisma.$transaction(async (tx) => {
      const data = {
        name: input.name,
        price: input.price,
        value: input.value,
        durationSeconds: input.durationSeconds,
        minTokenBalance: input.minTokenBalance,
        enabled: input.enabled ?? true,
      };
      const config = await tx.boostConfig.upsert({
        where: {
          chainId_boostType: {
            chainId: input.chainId,
            boostType: input.boostType,
          },
        },
        create: {
          chainId: input.chainId,
          boostType: input.boostType,
          ...data,
        },
        update: data,
      });
      await recordAdminAudit(
        "economy.boostConfig.update",
        { input, config },
        actor,
        tx,
      );
      return config;
    });
  }
}
