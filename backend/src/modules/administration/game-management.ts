import type { Prisma } from "@prisma/client";
import { AppError, NotFoundError } from "../../lib/errors.js";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { recordAdminAudit, type AdminActor } from "./audit.js";

const CONFIG_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/;

export type AdminGameSessionFilter = {
  chainId?: number;
  userId?: string;
  wallet?: string;
  status?: string;
  suspicious?: boolean;
  from?: Date;
  to?: Date;
};

export type AdminPlayerScoreFilter = {
  chainId?: number;
  userId?: string;
  gameSessionId?: string;
  suspicious?: boolean;
  minScore?: number;
  maxScore?: number;
  from?: Date;
  to?: Date;
};

export type AdminSuspiciousFilter = {
  chainId?: number;
  userId?: string;
  gameSessionId?: string;
  reviewed?: boolean;
  validated?: boolean;
  from?: Date;
  to?: Date;
};

export type GameConfigurationInput = {
  key: string;
  value: string;
  approved?: boolean;
};

function dateRange(from?: Date, to?: Date) {
  if (!from && !to) return {};
  return {
    createdAt: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    },
  };
}

function assertConfigKey(key: string): string {
  const normalized = key.trim();
  if (!CONFIG_KEY_PATTERN.test(normalized)) {
    throw new AppError(
      400,
      "INVALID_CONFIG_KEY",
      "Game configuration key contains unsupported characters",
    );
  }
  return normalized;
}

function withSuspiciousFlag<
  T extends { gameSession?: { events?: unknown[] } | null },
>(row: T) {
  return {
    ...row,
    suspicious: (row.gameSession?.events?.length ?? 0) > 0,
  };
}

export class GameManagementService {
  /** Lists game sessions with players, wallet associations and activity summaries. */
  listSessions(filter: AdminGameSessionFilter = {}, pagination?: Pagination) {
    const where = {
      ...(filter.chainId ? { chainId: filter.chainId } : {}),
      ...(filter.userId ? { userId: filter.userId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.wallet
        ? {
            wallet: {
              address: { equals: filter.wallet, mode: "insensitive" as const },
            },
          }
        : {}),
      ...dateRange(filter.from, filter.to),
      ...(filter.suspicious !== undefined
        ? { events: { some: { suspicious: filter.suspicious } } }
        : {}),
    };
    const include = {
      user: {
        select: { id: true, status: true, createdAt: true },
      },
      wallet: {
        select: { id: true, address: true, chainId: true },
      },
      network: {
        select: { chainId: true, name: true, gameplay: true },
      },
      scores: {
        select: { id: true, score: true, createdAt: true },
        orderBy: { createdAt: "desc" as const },
      },
      events: {
        where: {
          OR: [{ suspicious: true }, { validated: false }],
        },
        select: {
          id: true,
          eventType: true,
          suspicious: true,
          validated: true,
          reviewed: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" as const },
      },
      _count: {
        select: { events: true, scores: true, rewards: true },
      },
    };
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.gameSession.findMany({ where, include, orderBy });
    }

    return Promise.all([
      prisma.gameSession.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.gameSession.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Returns a game session with scores, events, rewards and on-chain history. */
  async sessionDetail(id: string) {
    const session = await prisma.gameSession.findUnique({
      where: { id },
      include: {
        user: {
          include: {
            wallets: {
              include: { network: true },
              orderBy: { chainId: "asc" },
            },
          },
        },
        wallet: true,
        network: true,
        scores: { orderBy: { createdAt: "desc" } },
        events: { orderBy: { createdAt: "desc" } },
        rewards: { orderBy: { createdAt: "desc" } },
        transactionHistory: { orderBy: { occurredAt: "desc" } },
      },
    });
    if (!session) throw new NotFoundError("Game session not found");
    return session;
  }

  /** Lists player scores, isolated per chain, with suspicious-event annotations. */
  async listScores(
    filter: AdminPlayerScoreFilter = {},
    pagination?: Pagination,
  ) {
    const where: Prisma.PlayerScoreWhereInput = {
      ...(filter.chainId ? { chainId: filter.chainId } : {}),
      ...(filter.userId ? { userId: filter.userId } : {}),
      ...(filter.gameSessionId ? { gameSessionId: filter.gameSessionId } : {}),
      ...(filter.minScore !== undefined || filter.maxScore !== undefined
        ? {
            score: {
              ...(filter.minScore !== undefined
                ? { gte: filter.minScore }
                : {}),
              ...(filter.maxScore !== undefined
                ? { lte: filter.maxScore }
                : {}),
            },
          }
        : {}),
      ...dateRange(filter.from, filter.to),
      ...(filter.suspicious !== undefined
        ? {
            gameSession: {
              events: { some: { suspicious: filter.suspicious } },
            },
          }
        : {}),
    };
    const include = {
      user: { select: { id: true, status: true } },
      network: { select: { chainId: true, name: true } },
      gameSession: {
        select: {
          id: true,
          status: true,
          chainId: true,
          createdAt: true,
          endedAt: true,
          events: {
            where: { suspicious: true },
            select: {
              id: true,
              eventType: true,
              payload: true,
              suspicious: true,
              validated: true,
              reviewed: true,
              reviewedAt: true,
              reviewNote: true,
              createdAt: true,
            },
            orderBy: { createdAt: "desc" as const },
          },
        },
      },
    } satisfies Prisma.PlayerScoreInclude;
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      const items = await prisma.playerScore.findMany({
        where,
        include,
        orderBy,
      });
      return items.map(withSuspiciousFlag);
    }

    const [items, total] = await Promise.all([
      prisma.playerScore.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.playerScore.count({ where }),
    ]);
    return paginated(items.map(withSuspiciousFlag), total, pagination);
  }

  /** Lists suspicious or rejected game events for administrative review. */
  listSuspicious(filter: AdminSuspiciousFilter = {}, pagination?: Pagination) {
    const where = {
      AND: [
        { OR: [{ suspicious: true }, { validated: false }] },
        ...(filter.chainId ? [{ chainId: filter.chainId }] : []),
        ...(filter.userId ? [{ gameSession: { userId: filter.userId } }] : []),
        ...(filter.gameSessionId
          ? [{ gameSessionId: filter.gameSessionId }]
          : []),
        ...(filter.reviewed !== undefined
          ? [{ reviewed: filter.reviewed }]
          : []),
        ...(filter.validated !== undefined
          ? [{ validated: filter.validated }]
          : []),
        ...(filter.from || filter.to
          ? [
              {
                createdAt: {
                  ...(filter.from ? { gte: filter.from } : {}),
                  ...(filter.to ? { lte: filter.to } : {}),
                },
              },
            ]
          : []),
      ],
    };
    const include = {
      gameSession: {
        select: {
          id: true,
          userId: true,
          chainId: true,
          status: true,
          createdAt: true,
          endedAt: true,
          user: { select: { id: true, status: true } },
          wallet: { select: { id: true, address: true, chainId: true } },
          network: { select: { chainId: true, name: true } },
          scores: {
            select: { id: true, score: true, createdAt: true },
          },
        },
      },
    };
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.gameEvent.findMany({ where, include, orderBy });
    }

    return Promise.all([
      prisma.gameEvent.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.gameEvent.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Marks a suspicious event as reviewed and writes an audit log entry. */
  async reviewSuspicious(
    eventId: string,
    input: { note?: string } = {},
    actor: AdminActor = {},
  ) {
    return prisma.$transaction(async (tx) => {
      const event = await tx.gameEvent.findUnique({ where: { id: eventId } });
      if (!event) throw new NotFoundError("Game event not found");

      const updated = await tx.gameEvent.update({
        where: { id: eventId },
        data: {
          reviewed: true,
          reviewedAt: new Date(),
          reviewNote: input.note ?? null,
        },
      });
      await recordAdminAudit(
        "game.suspicious.review",
        {
          eventId,
          gameSessionId: event.gameSessionId,
          chainId: event.chainId,
          note: input.note ?? null,
        },
        actor,
        tx,
      );
      return updated;
    });
  }

  /** Lists approved (or all) game configurations. */
  listConfigurations(options: { approved?: boolean } = {}) {
    return prisma.gameConfiguration.findMany({
      where:
        options.approved !== undefined
          ? { approved: options.approved }
          : undefined,
      orderBy: { key: "asc" },
    });
  }

  async getConfiguration(key: string) {
    const normalized = assertConfigKey(key);
    const config = await prisma.gameConfiguration.findUnique({
      where: { key: normalized },
    });
    if (!config) throw new NotFoundError("Game configuration not found");
    return config;
  }

  /** Creates or updates a game configuration and records the administrative change. */
  async upsertConfiguration(
    input: GameConfigurationInput,
    actor: AdminActor = {},
  ) {
    const key = assertConfigKey(input.key);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameConfiguration.findUnique({
        where: { key },
      });
      const approved = input.approved ?? existing?.approved ?? false;
      const approvedAt = approved
        ? existing?.approved && existing.approvedAt
          ? existing.approvedAt
          : new Date()
        : null;
      const data = { value: input.value, approved, approvedAt };
      const config = await tx.gameConfiguration.upsert({
        where: { key },
        create: { key, ...data },
        update: data,
      });
      await recordAdminAudit(
        "game.configuration.update",
        { key, config },
        actor,
        tx,
      );
      return config;
    });
  }

  /** Approves or revokes a game configuration and records the decision. */
  async setConfigurationApproval(
    key: string,
    approved: boolean,
    actor: AdminActor = {},
  ) {
    const normalized = assertConfigKey(key);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameConfiguration.findUnique({
        where: { key: normalized },
      });
      if (!existing) throw new NotFoundError("Game configuration not found");

      const approvedAt = approved
        ? existing.approved && existing.approvedAt
          ? existing.approvedAt
          : new Date()
        : null;
      const config = await tx.gameConfiguration.update({
        where: { key: normalized },
        data: { approved, approvedAt },
      });
      await recordAdminAudit(
        "game.configuration.approve",
        { key: normalized, approved, config },
        actor,
        tx,
      );
      return config;
    });
  }

  /** Deletes a game configuration and records the administrative action. */
  async deleteConfiguration(key: string, actor: AdminActor = {}) {
    const normalized = assertConfigKey(key);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.gameConfiguration.findUnique({
        where: { key: normalized },
      });
      if (!existing) throw new NotFoundError("Game configuration not found");

      await tx.gameConfiguration.delete({ where: { key: normalized } });
      await recordAdminAudit(
        "game.configuration.delete",
        { key: normalized, configuration: existing },
        actor,
        tx,
      );
      return { deleted: true, key: normalized };
    });
  }
}
