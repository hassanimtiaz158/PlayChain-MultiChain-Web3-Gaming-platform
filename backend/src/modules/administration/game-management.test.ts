import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameManagementService } from "./game-management.js";

const spies = vi.hoisted(() => ({
  sessionFindMany: vi.fn(),
  sessionCount: vi.fn(),
  sessionFindUnique: vi.fn(),
  scoreFindMany: vi.fn(),
  scoreCount: vi.fn(),
  eventFindMany: vi.fn(),
  eventCount: vi.fn(),
  eventFindUnique: vi.fn(),
  eventUpdate: vi.fn(),
  configFindMany: vi.fn(),
  configFindUnique: vi.fn(),
  configUpsert: vi.fn(),
  configUpdate: vi.fn(),
  configDelete: vi.fn(),
  adminFindUnique: vi.fn(),
  adminUpsert: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    gameSession: {
      findMany: spies.sessionFindMany,
      count: spies.sessionCount,
      findUnique: spies.sessionFindUnique,
    },
    playerScore: {
      findMany: spies.scoreFindMany,
      count: spies.scoreCount,
    },
    gameEvent: {
      findMany: spies.eventFindMany,
      count: spies.eventCount,
      findUnique: spies.eventFindUnique,
      update: spies.eventUpdate,
    },
    gameConfiguration: {
      findMany: spies.configFindMany,
      findUnique: spies.configFindUnique,
      upsert: spies.configUpsert,
      update: spies.configUpdate,
      delete: spies.configDelete,
    },
    adminUser: {
      findUnique: spies.adminFindUnique,
      upsert: spies.adminUpsert,
    },
    adminAuditLog: { create: spies.auditCreate },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.sessionFindMany.mockResolvedValue([]);
  spies.sessionCount.mockResolvedValue(0);
  spies.sessionFindUnique.mockResolvedValue(null);
  spies.scoreFindMany.mockResolvedValue([]);
  spies.scoreCount.mockResolvedValue(0);
  spies.eventFindMany.mockResolvedValue([]);
  spies.eventCount.mockResolvedValue(0);
  spies.eventFindUnique.mockResolvedValue(null);
  spies.eventUpdate.mockImplementation(async ({ data }) => ({
    id: "event-1",
    ...data,
  }));
  spies.configFindMany.mockResolvedValue([]);
  spies.configFindUnique.mockResolvedValue(null);
  spies.configUpsert.mockImplementation(async ({ create }) => ({
    id: "config-1",
    ...create,
  }));
  spies.configUpdate.mockImplementation(async ({ where, data }) => ({
    id: "config-1",
    key: where?.key ?? "arena.maxPlayers",
    ...data,
  }));
  spies.configDelete.mockResolvedValue({ id: "config-1" });
  spies.adminFindUnique.mockResolvedValue({ id: "admin-1" });
  spies.adminUpsert.mockResolvedValue({ id: "system-admin" });
  spies.auditCreate.mockImplementation(async ({ data }) => ({
    id: "audit-1",
    ...data,
  }));
});

describe("Admin game management", () => {
  it("lists game sessions with chain, wallet and suspicious filters", async () => {
    const row = {
      id: "session-1",
      chainId: 1,
      status: "active",
      events: [{ id: "event-1", suspicious: true }],
    };
    spies.sessionFindMany.mockResolvedValueOnce([row]);
    spies.sessionCount.mockResolvedValueOnce(1);
    const service = new GameManagementService();
    const from = new Date("2026-01-01");
    const to = new Date("2026-01-31");

    const page = await service.listSessions(
      {
        chainId: 1,
        userId: "user-1",
        wallet: "0xAbC",
        status: "active",
        suspicious: true,
        from,
        to,
      },
      { page: 2, limit: 5 },
    );

    expect(page).toMatchObject({
      data: [row],
      meta: { page: 2, limit: 5, total: 1, totalPages: 1 },
    });
    expect(spies.sessionFindMany).toHaveBeenCalledWith({
      skip: 5,
      take: 5,
      where: {
        chainId: 1,
        userId: "user-1",
        status: "active",
        wallet: {
          address: { equals: "0xAbC", mode: "insensitive" },
        },
        createdAt: { gte: from, lte: to },
        events: { some: { suspicious: true } },
      },
      include: expect.objectContaining({
        user: { select: { id: true, status: true, createdAt: true } },
        wallet: { select: { id: true, address: true, chainId: true } },
        network: { select: { chainId: true, name: true, gameplay: true } },
        _count: { select: { events: true, scores: true, rewards: true } },
      }),
      orderBy: { createdAt: "desc" },
    });

    spies.sessionFindMany.mockResolvedValueOnce([]);
    await expect(service.listSessions()).resolves.toEqual([]);
  });

  it("returns full session detail and rejects missing sessions", async () => {
    const service = new GameManagementService();
    const detail = {
      id: "session-1",
      scores: [{ id: "score-1", score: 100 }],
      events: [{ id: "event-1", suspicious: true }],
      transactionHistory: [{ id: "txh-1", chainId: 1 }],
    };
    spies.sessionFindUnique.mockResolvedValueOnce(detail);

    await expect(service.sessionDetail("session-1")).resolves.toBe(detail);
    expect(spies.sessionFindUnique).toHaveBeenCalledWith({
      where: { id: "session-1" },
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

    await expect(service.sessionDetail("missing")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
  });

  it("lists player scores with suspicious annotations and score filters", async () => {
    spies.scoreFindMany.mockResolvedValueOnce([
      {
        id: "score-1",
        score: 90000,
        gameSession: { id: "session-1", events: [{ id: "event-1" }] },
      },
      {
        id: "score-2",
        score: 100,
        gameSession: { id: "session-2", events: [] },
      },
    ]);
    spies.scoreCount.mockResolvedValueOnce(2);
    const service = new GameManagementService();
    const from = new Date("2026-02-01");

    const result = await service.listScores(
      {
        chainId: 56,
        userId: "user-1",
        suspicious: true,
        minScore: 10,
        maxScore: 100000,
        from,
      },
      { page: 1, limit: 10 },
    );
    if (Array.isArray(result)) throw new Error("Expected paginated scores");

    expect(result.data).toEqual([
      expect.objectContaining({ id: "score-1", suspicious: true }),
      expect.objectContaining({ id: "score-2", suspicious: false }),
    ]);
    expect(result.meta).toEqual({
      page: 1,
      limit: 10,
      total: 2,
      totalPages: 1,
    });
    expect(spies.scoreFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 10,
      where: {
        chainId: 56,
        userId: "user-1",
        score: { gte: 10, lte: 100000 },
        createdAt: { gte: from },
        gameSession: {
          events: { some: { suspicious: true } },
        },
      },
      include: expect.objectContaining({
        user: { select: { id: true, status: true } },
        network: { select: { chainId: true, name: true } },
        gameSession: expect.objectContaining({
          select: expect.objectContaining({
            events: expect.objectContaining({
              where: { suspicious: true },
            }),
          }),
        }),
      }),
      orderBy: { createdAt: "desc" },
    });
  });

  it("reviews suspicious activity, logs the review and handles missing events", async () => {
    const service = new GameManagementService();
    spies.eventFindUnique.mockResolvedValueOnce({
      id: "event-1",
      gameSessionId: "session-1",
      chainId: 1,
    });

    const reviewed = await service.reviewSuspicious(
      "event-1",
      { note: "Verified replay" },
      { adminAddress: "0xadmin" },
    );

    expect(reviewed).toMatchObject({
      id: "event-1",
      reviewed: true,
      reviewNote: "Verified replay",
      reviewedAt: expect.any(Date),
    });
    expect(spies.eventUpdate).toHaveBeenCalledWith({
      where: { id: "event-1" },
      data: {
        reviewed: true,
        reviewedAt: expect.any(Date),
        reviewNote: "Verified replay",
      },
    });
    expect(spies.adminFindUnique).toHaveBeenCalledWith({
      where: { address: "0xadmin" },
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "game.suspicious.review",
        payload: expect.stringContaining('"eventId":"event-1"'),
      },
    });

    spies.auditCreate.mockClear();
    await expect(service.reviewSuspicious("missing")).rejects.toMatchObject({
      statusCode: 404,
      code: "NOT_FOUND",
    });
    expect(spies.auditCreate).not.toHaveBeenCalled();
  });

  it("lists suspicious events with review, validation and chain filters", async () => {
    const service = new GameManagementService();
    const from = new Date("2026-03-01");
    const to = new Date("2026-03-02");
    spies.eventFindMany.mockResolvedValueOnce([{ id: "event-1" }]);
    spies.eventCount.mockResolvedValueOnce(1);

    const page = await service.listSuspicious(
      {
        chainId: 1,
        userId: "user-1",
        gameSessionId: "session-1",
        reviewed: false,
        validated: false,
        from,
        to,
      },
      { page: 1, limit: 20 },
    );
    expect(page).toMatchObject({
      data: [{ id: "event-1" }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(spies.eventFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 20,
      where: {
        AND: [
          { OR: [{ suspicious: true }, { validated: false }] },
          { chainId: 1 },
          { gameSession: { userId: "user-1" } },
          { gameSessionId: "session-1" },
          { reviewed: false },
          { validated: false },
          { createdAt: { gte: from, lte: to } },
        ],
      },
      include: expect.objectContaining({
        gameSession: expect.objectContaining({
          select: expect.objectContaining({
            user: { select: { id: true, status: true } },
            wallet: { select: { id: true, address: true, chainId: true } },
          }),
        }),
      }),
      orderBy: { createdAt: "desc" },
    });
  });

  it("lists, creates, approves and deletes approved game configurations with audits", async () => {
    const service = new GameManagementService();

    spies.configFindMany.mockResolvedValueOnce([{ key: "arena.max" }]);
    await service.listConfigurations({ approved: true });
    expect(spies.configFindMany).toHaveBeenCalledWith({
      where: { approved: true },
      orderBy: { key: "asc" },
    });

    spies.configFindUnique.mockResolvedValueOnce(null);
    const created = await service.upsertConfiguration(
      { key: " arena.max ", value: "8" },
      { adminAddress: "0xadmin" },
    );
    expect(created).toMatchObject({
      key: "arena.max",
      value: "8",
      approved: false,
      approvedAt: null,
    });
    expect(spies.configUpsert).toHaveBeenCalledWith({
      where: { key: "arena.max" },
      create: {
        key: "arena.max",
        value: "8",
        approved: false,
        approvedAt: null,
      },
      update: { value: "8", approved: false, approvedAt: null },
    });
    expect(spies.auditCreate.mock.calls[0][0].data.action).toBe(
      "game.configuration.update",
    );

    const approvedAt = new Date("2026-01-01");
    spies.configFindUnique.mockResolvedValueOnce({
      key: "arena.max",
      value: "8",
      approved: true,
      approvedAt,
    });
    await service.upsertConfiguration({ key: "arena.max", value: "10" });
    expect(spies.configUpsert).toHaveBeenLastCalledWith({
      where: { key: "arena.max" },
      create: expect.objectContaining({
        key: "arena.max",
        value: "10",
        approved: true,
        approvedAt,
      }),
      update: { value: "10", approved: true, approvedAt },
    });

    spies.configFindUnique.mockResolvedValueOnce({
      key: "arena.max",
      approved: false,
      approvedAt: null,
    });
    const approved = await service.setConfigurationApproval("arena.max", true, {
      adminAddress: "0xadmin",
    });
    expect(approved).toMatchObject({
      key: "arena.max",
      approved: true,
      approvedAt: expect.any(Date),
    });
    expect(spies.auditCreate.mock.calls.at(-1)?.[0].data.action).toBe(
      "game.configuration.approve",
    );

    spies.configFindUnique.mockResolvedValueOnce({
      key: "arena.max",
      value: "10",
    });
    const deleted = await service.deleteConfiguration("arena.max", {
      adminAddress: "0xadmin",
    });
    expect(deleted).toEqual({ deleted: true, key: "arena.max" });
    expect(spies.configDelete).toHaveBeenCalledWith({
      where: { key: "arena.max" },
    });
    expect(spies.auditCreate.mock.calls.at(-1)?.[0].data.action).toBe(
      "game.configuration.delete",
    );
  });

  it("rejects invalid configuration keys and missing configurations without audits", async () => {
    const service = new GameManagementService();
    await expect(
      service.upsertConfiguration({ key: "bad key!", value: "1" }),
    ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_CONFIG_KEY" });
    expect(spies.configUpsert).not.toHaveBeenCalled();

    spies.auditCreate.mockClear();
    await expect(service.getConfiguration("missing")).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(
      service.setConfigurationApproval("missing", true),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.deleteConfiguration("missing")).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(spies.auditCreate).not.toHaveBeenCalled();
  });
});
