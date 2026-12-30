import type { ChainKey } from "../../blockchain/config.js";
import { verifyTransactionReceipt } from "../../blockchain/verification.js";
import { env } from "../../config/env.js";
import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import {
  DEFAULT_CATALOG,
  EVENT_BY_KIND,
  GAME_ECONOMY_EVENT_ABI,
  GAMEPLAY_CHAIN_IDS,
  PAYMENT_KINDS,
  pricesEqual,
  type CatalogItem,
  type PaymentKind,
} from "./catalog.js";

export type PriceInput = {
  chainId: number;
  kind: PaymentKind;
  itemId: string;
  price: string | number;
  bonus?: number | null;
  enabled?: boolean;
};

export type SubmitPaymentInput = {
  walletAddress: string;
  chainId: number;
  kind: PaymentKind;
  itemId: string;
  amount?: string | number;
  txHash: string;
  nonce: number;
  priceOverride?: string;
  boostEffect?: { value: string; durationSeconds: number };
};

function chainKeyFor(chainId: number): ChainKey | null {
  if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) return null;
  return chainId === 1 ? "ethereum" : "bsc";
}

function paymentContract(chainId: number): string {
  return chainId === 1
    ? env.GAME_PAYMENT_ETHEREUM_ADDRESS
    : env.GAME_PAYMENT_BSC_ADDRESS;
}

function catalogKey(item: {
  chainId: number;
  kind: string;
  itemId: string;
}): string {
  return `${item.chainId}:${item.kind}:${item.itemId}`;
}

export class PaymentService {
  list(chainId?: number, userId?: string) {
    return prisma.gamePayment.findMany({
      where: {
        ...(chainId ? { chainId } : {}),
        ...(userId ? { userId } : {}),
      },
    });
  }

  findById(id: string) {
    return prisma.gamePayment.findUnique({ where: { id } });
  }

  async listPrices(chainId?: number): Promise<CatalogItem[]> {
    const stored = await prisma.economyPrice.findMany({
      where: chainId ? { chainId } : undefined,
    });
    const overrides = new Map(stored.map((item) => [catalogKey(item), item]));

    const merged = DEFAULT_CATALOG.filter(
      (item) => !chainId || item.chainId === chainId,
    ).map((item) => {
      const override = overrides.get(catalogKey(item));
      if (!override) return item;
      overrides.delete(catalogKey(item));
      return {
        ...item,
        price: override.price,
        bonus: override.bonus,
        enabled: override.enabled,
      };
    });

    for (const item of overrides.values()) {
      merged.push({
        chainId: item.chainId,
        kind: item.kind as PaymentKind,
        itemId: item.itemId,
        price: item.price,
        bonus: item.bonus,
        enabled: item.enabled,
      });
    }
    return merged;
  }

  upsertPrice(input: PriceInput) {
    const data = {
      price: String(input.price),
      bonus: input.bonus ?? null,
      enabled: input.enabled ?? true,
    };
    return prisma.economyPrice.upsert({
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
  }

  async getPrice(
    chainId: number,
    kind: PaymentKind,
    itemId: string,
  ): Promise<CatalogItem> {
    const stored = await prisma.economyPrice.findUnique({
      where: {
        chainId_kind_itemId: { chainId, kind, itemId },
      },
    });
    const fallback = DEFAULT_CATALOG.find(
      (item) =>
        item.chainId === chainId &&
        item.kind === kind &&
        item.itemId === itemId,
    );
    const item: CatalogItem | undefined = stored
      ? {
          chainId,
          kind,
          itemId,
          price: stored.price,
          bonus: stored.bonus,
          enabled: stored.enabled,
        }
      : fallback;

    if (!item || !item.enabled) {
      throw new AppError(
        404,
        "NOT_CONFIGURED",
        "Payment item is not configured for this network",
      );
    }
    return item;
  }

  async submit(input: SubmitPaymentInput) {
    if (!GAMEPLAY_CHAIN_IDS.includes(input.chainId)) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Payments are only supported on Ethereum and BSC",
      );
    }
    if (!PAYMENT_KINDS.includes(input.kind)) {
      throw new AppError(
        400,
        "INVALID_PAYMENT_KIND",
        "Unsupported payment kind",
      );
    }
    if (!Number.isInteger(input.nonce) || input.nonce <= 0) {
      throw new AppError(400, "INVALID_NONCE", "A positive nonce is required");
    }
    if (!/^0x[0-9a-fA-F]+$/.test(input.txHash)) {
      throw new AppError(400, "INVALID_TX_HASH", "Invalid transaction hash");
    }

    const wallet = await prisma.wallet.findFirst({
      where: { address: input.walletAddress, chainId: input.chainId },
    });
    if (!wallet) {
      throw new NotFoundError("Wallet is not registered for this network");
    }

    const duplicate = await prisma.gamePayment.findUnique({
      where: {
        chainId_txHash: { chainId: input.chainId, txHash: input.txHash },
      },
    });
    if (duplicate) {
      throw new AppError(
        409,
        "DUPLICATE_PAYMENT",
        "Payment transaction was already recorded",
      );
    }
    const nonceUsed = await prisma.gamePayment.findUnique({
      where: {
        userId_chainId_nonce: {
          userId: wallet.userId,
          chainId: input.chainId,
          nonce: input.nonce,
        },
      },
    });
    if (nonceUsed) {
      throw new AppError(
        409,
        "DUPLICATE_NONCE",
        "Payment nonce was already used",
      );
    }

    const price = input.priceOverride
      ? {
          chainId: input.chainId,
          kind: input.kind,
          itemId: input.itemId,
          price: input.priceOverride,
          bonus: null,
          enabled: true,
        }
      : await this.getPrice(input.chainId, input.kind, input.itemId);
    const amount =
      input.amount === undefined ? price.price : String(input.amount);
    if (!pricesEqual(amount, price.price)) {
      throw new AppError(
        400,
        "PRICE_MISMATCH",
        "Payment amount does not match the configured price",
      );
    }

    const chainKey = chainKeyFor(input.chainId);
    if (!chainKey) {
      throw new AppError(
        400,
        "UNSUPPORTED_NETWORK",
        "Payments are only supported on Ethereum and BSC",
      );
    }
    const contract = paymentContract(input.chainId);
    let receipt: Awaited<ReturnType<typeof verifyTransactionReceipt>>;
    try {
      receipt = await verifyTransactionReceipt(chainKey, input.txHash, {
        ...(contract ? { expectedContract: contract } : {}),
        expectedEvent: EVENT_BY_KIND[input.kind],
        eventAbi: GAME_ECONOMY_EVENT_ABI,
      });
    } catch (error) {
      throw new AppError(
        400,
        "PAYMENT_VERIFICATION_FAILED",
        error instanceof Error
          ? error.message
          : "Transaction could not be verified",
      );
    }

    const payment = await prisma.$transaction(async (tx) => {
      const record = await tx.gamePayment.create({
        data: {
          userId: wallet.userId,
          walletAddress: input.walletAddress,
          chainId: input.chainId,
          kind: input.kind,
          itemId: input.itemId,
          amount,
          txHash: input.txHash,
          nonce: input.nonce,
          status: "verified",
        },
      });

      await tx.tokenTransaction.create({
        data: {
          userId: wallet.userId,
          chainId: input.chainId,
          txHash: input.txHash,
          type: `payment:${input.kind}`,
          amount,
          status: "verified",
        },
      });

      const bonus = price.bonus ?? 0;
      if (input.kind === "energy") {
        await tx.playerProgress.upsert({
          where: {
            userId_chainId: { userId: wallet.userId, chainId: input.chainId },
          },
          create: {
            userId: wallet.userId,
            chainId: input.chainId,
            level: 1,
            energy: bonus,
          },
          update: { energy: { increment: bonus } },
        });
        await tx.purchase.create({
          data: {
            userId: wallet.userId,
            chainId: input.chainId,
            packageId: `energy:${input.itemId}`,
            amount,
            status: "verified",
          },
        });
      } else if (input.kind === "package") {
        await tx.purchase.create({
          data: {
            userId: wallet.userId,
            chainId: input.chainId,
            packageId: input.itemId,
            amount,
            status: "verified",
          },
        });
      } else if (input.kind === "upgrade") {
        await tx.upgrade.upsert({
          where: {
            userId_chainId_upgradeId: {
              userId: wallet.userId,
              chainId: input.chainId,
              upgradeId: input.itemId,
            },
          },
          create: {
            userId: wallet.userId,
            chainId: input.chainId,
            upgradeId: input.itemId,
            level: 1,
          },
          update: { level: { increment: 1 } },
        });
      } else if (input.kind === "boost") {
        await tx.playerBoost.create({
          data: {
            userId: wallet.userId,
            chainId: input.chainId,
            boostType: input.itemId,
            value: input.boostEffect?.value ?? String(bonus),
            ...(input.boostEffect
              ? {
                  expiresAt: new Date(
                    Date.now() + input.boostEffect.durationSeconds * 1000,
                  ),
                }
              : {}),
          },
        });
      }

      return record;
    });

    return {
      payment,
      verified: receipt.verified,
      chainId: input.chainId,
      blockNumber:
        receipt.blockNumber != null ? Number(receipt.blockNumber) : null,
      transactionHash: receipt.transactionHash ?? input.txHash,
      effect: { kind: input.kind, itemId: input.itemId, bonus: price.bonus },
    };
  }
}
