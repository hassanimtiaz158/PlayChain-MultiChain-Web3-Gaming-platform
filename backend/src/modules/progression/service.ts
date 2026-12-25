import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { PaymentService } from "../payments/service.js";
import {
  assertTokenRequirement,
  BoostCatalogService,
  UpgradeCatalogService,
  type BoostConfigItem,
  type UpgradeConfigItem,
} from "./catalog.js";

const upgradeCatalog = new UpgradeCatalogService();
const boostCatalog = new BoostCatalogService();
const paymentService = new PaymentService();

export type BuyUpgradeInput = {
  walletAddress: string;
  chainId: number;
  upgradeId: string;
  txHash: string;
  nonce: number;
  amount?: string | number;
};

export type ActivateBoostInput = {
  walletAddress: string;
  chainId: number;
  boostType: string;
  txHash: string;
  nonce: number;
  amount?: string | number;
};

export class ProgressionService {
  listUpgrades(chainId?: number) {
    return upgradeCatalog.list(chainId);
  }

  upsertUpgrade(input: UpgradeConfigItem) {
    return upgradeCatalog.upsert(input);
  }

  listBoostRules(chainId?: number) {
    return boostCatalog.list(chainId);
  }

  upsertBoostRule(input: BoostConfigItem) {
    return boostCatalog.upsert(input);
  }

  async buyUpgrade(input: BuyUpgradeInput) {
    const config = await upgradeCatalog.resolve(input.chainId, input.upgradeId);
    if (!config) {
      throw new AppError(404, "NOT_CONFIGURED", "Upgrade is not configured");
    }
    const wallet = await prisma.wallet.findFirst({
      where: { address: input.walletAddress, chainId: input.chainId },
    });
    if (!wallet) {
      throw new NotFoundError("Wallet is not registered for this network");
    }
    await assertTokenRequirement(
      input.walletAddress,
      input.chainId,
      config.minTokenBalance,
    );

    const current = await prisma.upgrade.findUnique({
      where: {
        userId_chainId_upgradeId: {
          userId: wallet.userId,
          chainId: input.chainId,
          upgradeId: input.upgradeId,
        },
      },
    });
    const level = current?.level ?? 0;
    if (level >= config.maxLevel) {
      throw new AppError(
        409,
        "MAX_LEVEL_REACHED",
        "Upgrade is at maximum level",
      );
    }

    const result = await paymentService.submit({
      walletAddress: input.walletAddress,
      chainId: input.chainId,
      kind: "upgrade",
      itemId: input.upgradeId,
      amount: input.amount ?? config.price,
      priceOverride: config.price,
      txHash: input.txHash,
      nonce: input.nonce,
    });

    return {
      ...result,
      upgradeId: input.upgradeId,
      level: level + 1,
      maxLevel: config.maxLevel,
      price: config.price,
    };
  }

  async activateBoost(input: ActivateBoostInput) {
    const config = await boostCatalog.resolve(input.chainId, input.boostType);
    if (!config) {
      throw new AppError(404, "NOT_CONFIGURED", "Boost is not configured");
    }
    const wallet = await prisma.wallet.findFirst({
      where: { address: input.walletAddress, chainId: input.chainId },
    });
    if (!wallet) {
      throw new NotFoundError("Wallet is not registered for this network");
    }
    await assertTokenRequirement(
      input.walletAddress,
      input.chainId,
      config.minTokenBalance,
    );

    const result = await paymentService.submit({
      walletAddress: input.walletAddress,
      chainId: input.chainId,
      kind: "boost",
      itemId: config.boostType,
      amount: input.amount ?? config.price,
      priceOverride: config.price,
      boostEffect: {
        value: config.value,
        durationSeconds: config.durationSeconds,
      },
      txHash: input.txHash,
      nonce: input.nonce,
    });

    return {
      ...result,
      boostType: config.boostType,
      value: config.value,
      durationSeconds: config.durationSeconds,
      expiresAt: new Date(Date.now() + config.durationSeconds * 1000),
    };
  }
}
