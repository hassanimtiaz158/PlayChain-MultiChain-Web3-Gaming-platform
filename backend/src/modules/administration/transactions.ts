import type { Prisma } from "@prisma/client";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";

export type AdminTokenTransactionFilter = {
  chainId?: number;
  userId?: string;
  type?: string;
  status?: string;
  txHash?: string;
  from?: Date;
  to?: Date;
};

export type AdminRewardFilter = {
  chainId?: number;
  userId?: string;
  gameSessionId?: string;
  rewardId?: string;
  status?: string;
  txHash?: string;
  from?: Date;
  to?: Date;
};

export type AdminPurchaseFilter = {
  chainId?: number;
  userId?: string;
  packageId?: string;
  status?: string;
  from?: Date;
  to?: Date;
};

export type AdminBridgeFilter = {
  chainId?: number;
  sourceChainId?: number;
  destinationChainId?: number;
  userId?: string;
  route?: string;
  status?: string;
  delayed?: boolean;
  from?: Date;
  to?: Date;
};

export type FailedTransactionFilter = {
  chainId?: number;
  userId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
};

export type TransactionHealthFilter = {
  chainId?: number;
  userId?: string;
  from?: Date;
  to?: Date;
};

const FAILED_TOKEN_STATUSES = ["failed", "reverted"];
const FAILED_REWARD_STATUSES = ["failed", "rejected"];
const FAILED_PURCHASE_STATUSES = ["failed", "reverted", "cancelled"];
const FAILED_BRIDGE_STATUSES = ["FAILED", "RETRY_REQUIRED"];
const FAILED_HISTORY_STATUSES = ["failed", "reorged"];

function range(
  from?: Date,
  to?: Date,
  field: "createdAt" | "occurredAt" = "createdAt",
) {
  if (!from && !to) return {};
  return {
    [field]: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    },
  };
}

function chainField(chainId?: number) {
  return chainId ? { chainId } : {};
}

function bridgeChainWhere(
  chainId?: number,
): Prisma.BridgeTransactionWhereInput {
  if (!chainId) return {};
  return {
    OR: [
      { chainId },
      { sourceChainId: chainId },
      { destinationChainId: chainId },
    ],
  };
}

function userField(userId?: string) {
  return userId ? { userId } : {};
}

export type FailedTransactionItem = {
  source:
    | "tokenTransaction"
    | "reward"
    | "purchase"
    | "bridgeTransaction"
    | "transactionHistory";
  id: string;
  chainId: number | null;
  userId: string | null;
  status: string;
  amount: string;
  txHash: string | null;
  reason: string | null;
  createdAt: Date;
  entity: unknown;
};

function countMap(
  rows: Array<{ _count: { _all: number } }>,
  field: string,
): Record<string, number> {
  return Object.fromEntries(
    rows.map((row) => [
      String((row as Record<string, unknown>)[field]),
      row._count._all,
    ]),
  );
}

export class TransactionManagementService {
  listTokenTransactions(
    filter: AdminTokenTransactionFilter = {},
    pagination?: Pagination,
  ) {
    const where: Prisma.TokenTransactionWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...(filter.type ? { type: filter.type } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.txHash ? { txHash: filter.txHash.toLowerCase() } : {}),
      ...range(filter.from, filter.to),
    };
    const include = {
      user: { select: { id: true, status: true } },
      network: { select: { chainId: true, name: true } },
    } satisfies Prisma.TokenTransactionInclude;
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.tokenTransaction.findMany({ where, include, orderBy });
    }
    return Promise.all([
      prisma.tokenTransaction.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.tokenTransaction.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  listRewards(filter: AdminRewardFilter = {}, pagination?: Pagination) {
    const where: Prisma.RewardRecordWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...(filter.gameSessionId ? { gameSessionId: filter.gameSessionId } : {}),
      ...(filter.rewardId ? { rewardId: filter.rewardId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.txHash ? { txHash: filter.txHash.toLowerCase() } : {}),
      ...range(filter.from, filter.to),
    };
    const include = {
      user: { select: { id: true, status: true } },
      network: { select: { chainId: true, name: true } },
      gameSession: {
        select: { id: true, status: true, chainId: true, createdAt: true },
      },
    } satisfies Prisma.RewardRecordInclude;
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.rewardRecord.findMany({ where, include, orderBy });
    }
    return Promise.all([
      prisma.rewardRecord.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.rewardRecord.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  listPurchases(filter: AdminPurchaseFilter = {}, pagination?: Pagination) {
    const where: Prisma.PurchaseWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...(filter.packageId ? { packageId: filter.packageId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...range(filter.from, filter.to),
    };
    const include = {
      user: { select: { id: true, status: true } },
      network: { select: { chainId: true, name: true } },
    } satisfies Prisma.PurchaseInclude;
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.purchase.findMany({ where, include, orderBy });
    }
    return Promise.all([
      prisma.purchase.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.purchase.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  listBridgeTransactions(
    filter: AdminBridgeFilter = {},
    pagination?: Pagination,
  ) {
    const where: Prisma.BridgeTransactionWhereInput = {
      ...bridgeChainWhere(filter.chainId),
      ...(filter.sourceChainId ? { sourceChainId: filter.sourceChainId } : {}),
      ...(filter.destinationChainId
        ? { destinationChainId: filter.destinationChainId }
        : {}),
      ...userField(filter.userId),
      ...(filter.route ? { route: filter.route } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.delayed === true
        ? { delayedSince: { not: null } }
        : filter.delayed === false
          ? { delayedSince: null }
          : {}),
      ...range(filter.from, filter.to),
    };
    const include = {
      user: { select: { id: true, status: true } },
      network: { select: { chainId: true, name: true } },
      sourceNetwork: { select: { chainId: true, name: true } },
      destinationNetwork: { select: { chainId: true, name: true } },
    } satisfies Prisma.BridgeTransactionInclude;
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.bridgeTransaction.findMany({ where, include, orderBy });
    }
    return Promise.all([
      prisma.bridgeTransaction.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.bridgeTransaction.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Aggregates failed token, reward, purchase, bridge and indexed history transactions. */
  async monitorFailedTransactions(filter: FailedTransactionFilter = {}) {
    const limit = Math.min(Math.max(filter.limit ?? 50, 1), 200);
    const created = range(filter.from, filter.to);
    const occurred = range(filter.from, filter.to, "occurredAt");
    const tokenWhere: Prisma.TokenTransactionWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
      status: { in: FAILED_TOKEN_STATUSES },
    };
    const rewardWhere: Prisma.RewardRecordWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
      status: { in: FAILED_REWARD_STATUSES },
    };
    const purchaseWhere: Prisma.PurchaseWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
      status: { in: FAILED_PURCHASE_STATUSES },
    };
    const bridgeWhere: Prisma.BridgeTransactionWhereInput = {
      AND: [
        bridgeChainWhere(filter.chainId),
        userField(filter.userId),
        created,
        { status: { in: FAILED_BRIDGE_STATUSES } },
      ],
    };
    const historyWhere: Prisma.TransactionHistoryWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...occurred,
      status: { in: FAILED_HISTORY_STATUSES },
    };
    const bridgeHealthWhere: Prisma.BridgeTransactionWhereInput = {
      AND: [
        bridgeChainWhere(filter.chainId),
        userField(filter.userId),
        created,
      ],
    };

    const [
      tokenFailed,
      tokenTotal,
      rewardFailed,
      rewardTotal,
      purchaseFailed,
      purchaseTotal,
      bridgeFailed,
      bridgeTotal,
      historyFailed,
      historyTotal,
      bridgeStatusRows,
      delayedBridge,
    ] = await Promise.all([
      prisma.tokenTransaction.findMany({
        where: tokenWhere,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.tokenTransaction.count({ where: tokenWhere }),
      prisma.rewardRecord.findMany({
        where: rewardWhere,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.rewardRecord.count({ where: rewardWhere }),
      prisma.purchase.findMany({
        where: purchaseWhere,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.purchase.count({ where: purchaseWhere }),
      prisma.bridgeTransaction.findMany({
        where: bridgeWhere,
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.bridgeTransaction.count({ where: bridgeWhere }),
      prisma.transactionHistory.findMany({
        where: historyWhere,
        orderBy: { occurredAt: "desc" },
        take: limit,
      }),
      prisma.transactionHistory.count({ where: historyWhere }),
      prisma.bridgeTransaction.groupBy({
        by: ["status"],
        where: bridgeHealthWhere,
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.count({
        where: { AND: [bridgeHealthWhere, { delayedSince: { not: null } }] },
      }),
    ]);

    const items: FailedTransactionItem[] = [
      ...tokenFailed.map((row) => ({
        source: "tokenTransaction" as const,
        id: row.id,
        chainId: row.chainId,
        userId: row.userId,
        status: row.status,
        amount: row.amount,
        txHash: row.txHash,
        reason: null,
        createdAt: row.createdAt,
        entity: row,
      })),
      ...rewardFailed.map((row) => ({
        source: "reward" as const,
        id: row.id,
        chainId: row.chainId,
        userId: row.userId,
        status: row.status,
        amount: row.amount,
        txHash: row.txHash,
        reason: null,
        createdAt: row.createdAt,
        entity: row,
      })),
      ...purchaseFailed.map((row) => ({
        source: "purchase" as const,
        id: row.id,
        chainId: row.chainId,
        userId: row.userId,
        status: row.status,
        amount: row.amount,
        txHash: null,
        reason: null,
        createdAt: row.createdAt,
        entity: row,
      })),
      ...bridgeFailed.map((row) => ({
        source: "bridgeTransaction" as const,
        id: row.id,
        chainId: row.sourceChainId ?? row.chainId ?? null,
        userId: row.userId,
        status: row.status,
        amount: row.amount,
        txHash: row.sourceTx ?? row.destTx ?? null,
        reason: row.lastError ?? null,
        createdAt: row.createdAt,
        entity: row,
      })),
      ...historyFailed.map((row) => ({
        source: "transactionHistory" as const,
        id: row.id,
        chainId: row.chainId,
        userId: row.userId,
        status: row.status,
        amount: row.amount ?? "0",
        txHash: row.txHash,
        reason: row.eventName ?? null,
        createdAt: row.occurredAt,
        entity: row,
      })),
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const bridgeStatuses = countMap(bridgeStatusRows, "status");
    return {
      generatedAt: new Date(),
      filters: {
        chainId: filter.chainId ?? null,
        userId: filter.userId ?? null,
        from: filter.from ?? null,
        to: filter.to ?? null,
      },
      limit,
      totals: {
        tokenTransactions: tokenTotal,
        rewards: rewardTotal,
        purchases: purchaseTotal,
        bridgeTransactions: bridgeTotal,
        transactionHistory: historyTotal,
        total:
          tokenTotal + rewardTotal + purchaseTotal + bridgeTotal + historyTotal,
      },
      bridgeHealth: {
        statuses: bridgeStatuses,
        failed: bridgeStatuses.FAILED ?? 0,
        retryRequired: bridgeStatuses.RETRY_REQUIRED ?? 0,
        delayed: delayedBridge,
      },
      items,
    };
  }

  /** Returns per-status transaction and bridge health counts for operational monitoring. */
  async health(filter: TransactionHealthFilter = {}) {
    const created = range(filter.from, filter.to);
    const occurred = range(filter.from, filter.to, "occurredAt");
    const tokenWhere: Prisma.TokenTransactionWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
    };
    const rewardWhere: Prisma.RewardRecordWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
    };
    const purchaseWhere: Prisma.PurchaseWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...created,
    };
    const bridgeWhere: Prisma.BridgeTransactionWhereInput = {
      AND: [
        bridgeChainWhere(filter.chainId),
        userField(filter.userId),
        created,
      ],
    };
    const historyWhere: Prisma.TransactionHistoryWhereInput = {
      ...chainField(filter.chainId),
      ...userField(filter.userId),
      ...occurred,
    };

    const [
      tokenRows,
      rewardRows,
      purchaseRows,
      bridgeRows,
      historyRows,
      delayedBridge,
    ] = await Promise.all([
      prisma.tokenTransaction.groupBy({
        by: ["status"],
        where: tokenWhere,
        _count: { _all: true },
      }),
      prisma.rewardRecord.groupBy({
        by: ["status"],
        where: rewardWhere,
        _count: { _all: true },
      }),
      prisma.purchase.groupBy({
        by: ["status"],
        where: purchaseWhere,
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.groupBy({
        by: ["status"],
        where: bridgeWhere,
        _count: { _all: true },
      }),
      prisma.transactionHistory.groupBy({
        by: ["status"],
        where: historyWhere,
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.count({
        where: { AND: [bridgeWhere, { delayedSince: { not: null } }] },
      }),
    ]);

    const bridgeStatuses = countMap(bridgeRows, "status");
    return {
      generatedAt: new Date(),
      filters: {
        chainId: filter.chainId ?? null,
        userId: filter.userId ?? null,
        from: filter.from ?? null,
        to: filter.to ?? null,
      },
      transactions: {
        tokenTransactions: countMap(tokenRows, "status"),
        rewards: countMap(rewardRows, "status"),
        purchases: countMap(purchaseRows, "status"),
        transactionHistory: countMap(historyRows, "status"),
      },
      bridge: {
        statuses: bridgeStatuses,
        failed: bridgeStatuses.FAILED ?? 0,
        retryRequired: bridgeStatuses.RETRY_REQUIRED ?? 0,
        delayed: delayedBridge,
      },
    };
  }
}
