import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameSessionService } from "./service.js";

const spies = vi.hoisted(() => ({
  sessionCreate: vi
    .fn()
    .mockImplementation(({ data }: { data: unknown }) =>
      Promise.resolve({ id: "session-1", ...(data as object) }),
    ),
  sessionFindMany: vi.fn(),
  sessionFindUnique: vi.fn(),
  sessionUpdate: vi
    .fn()
    .mockImplementation(({ data }: { data: unknown }) =>
      Promise.resolve({ id: "session-1", ...(data as object) }),
    ),
  walletFindFirst: vi.fn(),
  progressUpsert: vi
    .fn()
    .mockImplementation(({ create }: { create: unknown }) =>
      Promise.resolve({ id: "progress-1", ...(create as object) }),
    ),
  progressFindUnique: vi.fn(),
  boostFindMany: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    gameSession: {
      create: spies.sessionCreate,
      findMany: spies.sessionFindMany,
      findUnique: spies.sessionFindUnique,
      update: spies.sessionUpdate,
    },
    wallet: { findFirst: spies.walletFindFirst },
    playerProgress: {
      upsert: spies.progressUpsert,
      findUnique: spies.progressFindUnique,
    },
    playerBoost: { findMany: spies.boostFindMany },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  spies.sessionFindMany.mockResolvedValue([]);
  spies.progressFindUnique.mockResolvedValue(null);
  spies.boostFindMany.mockResolvedValue([]);
  spies.walletFindFirst.mockResolvedValue({
    id: "wallet-1",
    userId: "user-1",
    address: "0xabc",
    chainId: 1,
  });
  spies.sessionFindUnique.mockResolvedValue({
    id: "session-1",
    userId: "user-1",
    walletId: "wallet-1",
    chainId: 1,
    status: "created",
  });
});

describe("Game session integration", () => {
  it("creates sessions for an authenticated wallet on the selected network", async () => {
    const service = new GameSessionService();
    const session = await service.create({
      walletAddress: "0xabc",
      chainId: 1,
      playGameData: { level: 1 },
    });

    expect(spies.sessionCreate.mock.calls[0][0].data).toMatchObject({
      userId: "user-1",
      walletId: "wallet-1",
      chainId: 1,
      status: "created",
    });
    expect(session).toMatchObject({ id: "session-1" });
  });

  it("rejects unregistered wallets and missing users", async () => {
    const service = new GameSessionService();
    spies.walletFindFirst.mockResolvedValue(null);

    await expect(
      service.create({ walletAddress: "0xunknown", chainId: 1 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(service.create({ chainId: 1 })).rejects.toMatchObject({
      code: "USER_REQUIRED",
    });
  });

  it("validates session status on start and end", async () => {
    const service = new GameSessionService();
    await service.start("session-1");
    expect(spies.sessionUpdate.mock.calls[0][0].data).toMatchObject({
      status: "active",
    });

    spies.sessionFindUnique.mockResolvedValue({
      id: "session-1",
      userId: "user-1",
      chainId: 1,
      status: "completed",
    });
    await expect(service.end("session-1")).rejects.toMatchObject({
      code: "INVALID_SESSION_STATUS",
    });
  });

  it("stores network-specific progress against the session user", async () => {
    const service = new GameSessionService();
    await service.saveProgress("session-1", { level: 3, energy: 7 });

    expect(spies.progressUpsert.mock.calls[0][0]).toMatchObject({
      where: {
        userId_chainId: { userId: "user-1", chainId: 1 },
      },
      create: { level: 3, energy: 7 },
    });
  });

  it("lists sessions and validates missing sessions and state transitions", async () => {
    const service = new GameSessionService();

    spies.sessionFindMany.mockResolvedValueOnce([{ id: "session-1" }]);
    await expect(service.list()).resolves.toEqual([{ id: "session-1" }]);

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(service.findById("missing")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      userId: "user-1",
      chainId: 1,
      status: "active",
    });
    await expect(service.start("session-1")).rejects.toMatchObject({
      code: "INVALID_SESSION_STATUS",
    });

    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      userId: "user-1",
      chainId: 1,
      status: "created",
    });
    await expect(service.assertActive("session-1")).rejects.toMatchObject({
      code: "INVALID_SESSION_STATUS",
    });

    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      userId: "user-1",
      chainId: 1,
      status: "active",
    });
    await expect(service.assertActive("session-1")).resolves.toMatchObject({
      id: "session-1",
    });
    await service.end("session-1");
    let update = spies.sessionUpdate.mock.calls.at(-1)?.[0];
    expect(update.data).toMatchObject({ status: "completed" });
    expect(update.data.endedAt).toBeInstanceOf(Date);

    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      userId: "user-1",
      chainId: 1,
      status: "created",
    });
    await service.end("session-1");
    update = spies.sessionUpdate.mock.calls.at(-1)?.[0];
    expect(update.data).toMatchObject({ status: "completed" });
    expect(update.data.endedAt).toBeInstanceOf(Date);
  });

  it("persists partial progress updates and reads progress by session", async () => {
    const service = new GameSessionService();
    spies.progressFindUnique.mockResolvedValueOnce({
      id: "progress-1",
      userId: "user-1",
      chainId: 1,
      level: 4,
      energy: 9,
    });

    await service.saveProgress("session-1", { energy: 9 });
    const upsert = spies.progressUpsert.mock.calls[0][0];
    expect(upsert.create).toEqual({
      userId: "user-1",
      chainId: 1,
      level: 1,
      energy: 9,
    });
    expect(upsert.update).toEqual({ energy: 9 });
    expect(upsert.update).not.toHaveProperty("level");

    await expect(
      service.getProgressBySession("session-1"),
    ).resolves.toMatchObject({ level: 4, energy: 9 });
    expect(spies.progressFindUnique).toHaveBeenCalledWith({
      where: { userId_chainId: { userId: "user-1", chainId: 1 } },
    });

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(service.getProgressBySession("missing")).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
  });

  it("returns chain-specific progress fallbacks and aggregates boosts", async () => {
    const service = new GameSessionService();

    spies.walletFindFirst.mockResolvedValueOnce(null);
    await expect(service.getProgressByWallet("0xunknown", 56)).resolves.toEqual(
      { chainId: 56, level: 1, energy: 0 },
    );
    expect(spies.progressFindUnique).not.toHaveBeenCalled();

    await expect(service.getProgressByWallet("0xabc", 1)).resolves.toEqual({
      chainId: 1,
      level: 1,
      energy: 0,
      userId: "user-1",
    });

    spies.progressFindUnique.mockResolvedValueOnce({
      id: "progress-1",
      userId: "user-1",
      chainId: 1,
      level: 6,
      energy: 20,
    });
    await expect(
      service.getProgressByWallet("0xabc", 1),
    ).resolves.toMatchObject({ level: 6, energy: 20 });

    spies.walletFindFirst.mockResolvedValueOnce(null);
    await expect(service.boost("0xunknown", 1)).resolves.toEqual({
      HP: 0,
      Armor: 0,
      Speed: 0,
      Luck: 0,
    });

    spies.boostFindMany.mockResolvedValueOnce([
      { boostType: "HP", value: "2" },
      { boostType: "Speed", value: "invalid" },
      { boostType: "Luck", value: "3" },
    ]);
    await expect(service.boost("0xabc", 1)).resolves.toEqual({
      HP: 2,
      Armor: 0,
      Speed: 0,
      Luck: 3,
    });
    expect(spies.boostFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1", chainId: 1 },
    });
    expect(service.guestBoost()).toEqual({
      HP: 0,
      Armor: 0,
      Speed: 0,
      Luck: 0,
    });
  });
});
