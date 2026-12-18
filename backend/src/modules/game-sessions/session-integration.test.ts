import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameSessionService } from "./service.js";

const spies = vi.hoisted(() => ({
  sessionCreate: vi
    .fn()
    .mockImplementation(({ data }: { data: unknown }) =>
      Promise.resolve({ id: "session-1", ...(data as object) }),
    ),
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
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    gameSession: {
      create: spies.sessionCreate,
      findUnique: spies.sessionFindUnique,
      update: spies.sessionUpdate,
    },
    wallet: { findFirst: spies.walletFindFirst },
    playerProgress: { upsert: spies.progressUpsert },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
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
});
