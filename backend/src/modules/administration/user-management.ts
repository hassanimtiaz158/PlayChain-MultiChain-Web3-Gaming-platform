import {
  CHAIN_CONFIG,
  CHAIN_KEYS,
  getChainConfig,
} from "../../blockchain/config.js";
import { AppError, NotFoundError } from "../../lib/errors.js";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { recordAdminAudit, type AdminActor } from "./audit.js";

export type AdminUserFilter = {
  status?: string;
  wallet?: string;
  chainId?: number;
};

function toCountMap<T extends { _count: { _all: number } }>(
  rows: T[],
  getChainId: (row: T) => number | null,
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const row of rows) {
    const chainId = getChainId(row);
    if (chainId !== null) {
      counts.set(chainId, row._count?._all ?? 0);
    }
  }
  return counts;
}

export class UserManagementService {
  /** Lists users with wallet associations and optional admin filters. */
  list(filter: AdminUserFilter = {}, pagination?: Pagination) {
    const where = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.wallet || filter.chainId
        ? {
            wallets: {
              some: {
                ...(filter.chainId ? { chainId: filter.chainId } : {}),
                ...(filter.wallet
                  ? {
                      address: {
                        equals: filter.wallet,
                        mode: "insensitive" as const,
                      },
                    }
                  : {}),
              },
            },
          }
        : {}),
    };
    const include = {
      wallets: {
        include: { network: true },
        orderBy: { chainId: "asc" as const },
      },
    };

    if (!pagination) {
      return prisma.user.findMany({
        where,
        include,
        orderBy: { createdAt: "desc" },
      });
    }

    return Promise.all([
      prisma.user.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Returns one user with wallet associations, account status and per-network activity. */
  async detail(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        wallets: {
          include: { network: true },
          orderBy: { chainId: "asc" },
        },
      },
    });
    if (!user) throw new NotFoundError("User not found");

    const networkActivity = await this.activityForUser(userId);
    return {
      ...user,
      accountStatus: user.status,
      networkActivity,
    };
  }

  /** Returns network-specific activity for a user, isolated per chain ID. */
  async activity(userId: string, chainId?: number) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError("User not found");
    const activity = await this.activityForUser(userId, chainId);
    return {
      userId: user.id,
      accountStatus: user.status,
      chainId: chainId ?? null,
      activity,
    };
  }

  private async activityForUser(userId: string, chainId?: number) {
    const chainFilter = chainId !== undefined ? { chainId } : {};
    const chainDefinitions =
      chainId !== undefined
        ? (() => {
            const chain = getChainConfig(chainId);
            if (!chain) {
              throw new AppError(
                400,
                "UNSUPPORTED_NETWORK",
                `Unsupported chain ID: ${chainId}`,
              );
            }
            return [chain];
          })()
        : CHAIN_KEYS.map((key) => CHAIN_CONFIG[key]);

    const [
      wallets,
      progressRows,
      sessions,
      scores,
      rewards,
      payments,
      purchases,
      upgrades,
      boosts,
      tokenTransactions,
      transactionHistory,
      bridgeSource,
      bridgeDestination,
      bridgeChain,
      recentByChain,
    ] = await Promise.all([
      prisma.wallet.findMany({ where: { userId, ...chainFilter } }),
      prisma.playerProgress.findMany({ where: { userId, ...chainFilter } }),
      prisma.gameSession.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.playerScore.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.rewardRecord.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.gamePayment.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.purchase.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.upgrade.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.playerBoost.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.tokenTransaction.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.transactionHistory.groupBy({
        by: ["chainId"],
        where: { userId, ...chainFilter },
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.groupBy({
        by: ["sourceChainId"],
        where: { userId, sourceChainId: { not: null } },
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.groupBy({
        by: ["destinationChainId"],
        where: { userId, destinationChainId: { not: null } },
        _count: { _all: true },
      }),
      prisma.bridgeTransaction.groupBy({
        by: ["chainId"],
        where: { userId, chainId: { not: null } },
        _count: { _all: true },
      }),
      Promise.all(
        chainDefinitions.map((chain) =>
          prisma.transactionHistory.findMany({
            where: { userId, chainId: chain.id },
            orderBy: { occurredAt: "desc" },
            take: 5,
          }),
        ),
      ),
    ]);

    const sessionCounts = toCountMap(sessions, (row) => row.chainId);
    const scoreCounts = toCountMap(scores, (row) => row.chainId);
    const rewardCounts = toCountMap(rewards, (row) => row.chainId);
    const paymentCounts = toCountMap(payments, (row) => row.chainId);
    const purchaseCounts = toCountMap(purchases, (row) => row.chainId);
    const upgradeCounts = toCountMap(upgrades, (row) => row.chainId);
    const boostCounts = toCountMap(boosts, (row) => row.chainId);
    const tokenCounts = toCountMap(tokenTransactions, (row) => row.chainId);
    const historyCounts = toCountMap(transactionHistory, (row) => row.chainId);
    const bridgeSourceCounts = toCountMap(
      bridgeSource,
      (row) => row.sourceChainId,
    );
    const bridgeDestinationCounts = toCountMap(
      bridgeDestination,
      (row) => row.destinationChainId,
    );
    const bridgeChainCounts = toCountMap(bridgeChain, (row) => row.chainId);

    return chainDefinitions.map((chain, index) => ({
      chainId: chain.id,
      name: chain.name,
      gameplay: chain.gameplay,
      walletAddresses: wallets
        .filter((wallet) => wallet.chainId === chain.id)
        .map((wallet) => wallet.address),
      gameSessions: sessionCounts.get(chain.id) ?? 0,
      scores: scoreCounts.get(chain.id) ?? 0,
      rewards: rewardCounts.get(chain.id) ?? 0,
      payments: paymentCounts.get(chain.id) ?? 0,
      purchases: purchaseCounts.get(chain.id) ?? 0,
      upgrades: upgradeCounts.get(chain.id) ?? 0,
      boosts: boostCounts.get(chain.id) ?? 0,
      tokenTransactions: tokenCounts.get(chain.id) ?? 0,
      transactionHistory: historyCounts.get(chain.id) ?? 0,
      bridge: {
        sourceTransactions: bridgeSourceCounts.get(chain.id) ?? 0,
        destinationTransactions: bridgeDestinationCounts.get(chain.id) ?? 0,
        chainTransactions: bridgeChainCounts.get(chain.id) ?? 0,
      },
      progress:
        progressRows.find((progress) => progress.chainId === chain.id) ?? null,
      recentTransactions: recentByChain[index],
    }));
  }

  /** Updates account status and records the administrative action. */
  async updateStatus(userId: string, status: string, actor: AdminActor = {}) {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundError("User not found");
      const updated = await tx.user.update({
        where: { id: userId },
        data: { status },
      });
      await recordAdminAudit(
        "admin.user.status.update",
        { userId, previousStatus: user.status, status },
        actor,
        tx,
      );
      return updated;
    });
  }
}
