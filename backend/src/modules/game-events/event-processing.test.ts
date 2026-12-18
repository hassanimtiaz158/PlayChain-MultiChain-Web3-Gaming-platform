import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameEventService } from "./service.js";
import { ScoreService } from "../scores/service.js";

const spies = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  eventFindUnique: vi.fn(),
  eventCreate: vi.fn(),
  scoreFindUnique: vi.fn(),
  scoreCreate: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    gameSession: { findUnique: spies.sessionFindUnique },
    gameEvent: { findUnique: spies.eventFindUnique, create: spies.eventCreate },
    playerScore: {
      findUnique: spies.scoreFindUnique,
      create: spies.scoreCreate,
    },
  },
}));

const session = {
  id: "session-1",
  userId: "user-1",
  chainId: 1,
  status: "active",
  createdAt: new Date(Date.now() - 120_000),
};

beforeEach(() => {
  vi.clearAllMocks();
  spies.sessionFindUnique.mockResolvedValue(session);
  spies.eventFindUnique.mockResolvedValue(null);
  spies.scoreFindUnique.mockResolvedValue(null);
  spies.eventCreate.mockImplementation(async ({ data }: { data: unknown }) => ({
    id: "event-1",
    ...(data as object),
  }));
  spies.scoreCreate.mockImplementation(async ({ data }: { data: unknown }) => ({
    id: "score-1",
    ...(data as object),
  }));
});

describe("Gameplay event processing", () => {
  it("stores validated events and rejects unsupported or duplicate ones", async () => {
    const service = new GameEventService();
    const event = await service.create({
      gameSessionId: "session-1",
      eventType: "PlayerAction",
      payload: '{"action":"jump"}',
      eventKey: "action-1",
    });

    expect(spies.eventCreate.mock.calls[0][0].data).toMatchObject({
      eventKey: "action-1",
      chainId: 1,
      validated: true,
    });
    expect(event).toMatchObject({ id: "event-1" });

    await expect(
      service.create({
        gameSessionId: "session-1",
        eventType: "UnknownEvent",
        payload: "{}",
      }),
    ).rejects.toMatchObject({ code: "INVALID_EVENT_TYPE" });

    spies.eventFindUnique.mockResolvedValue({ id: "event-1" });
    await expect(
      service.create({
        gameSessionId: "session-1",
        eventType: "PlayerAction",
        payload: "{}",
        eventKey: "action-1",
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_EVENT" });
  });

  it("validates scores, stores approved data and flags suspicious activity", async () => {
    const service = new ScoreService();
    const result = await service.submitScore({
      sessionId: "session-1",
      chainId: 1,
      score: 42,
      gameOverData: { score: 42 },
    });

    expect(spies.scoreCreate.mock.calls[0][0].data).toMatchObject({
      gameSessionId: "session-1",
      userId: "user-1",
      chainId: 1,
      score: 42,
    });
    expect(result.suspicious).toBe(false);

    spies.eventFindUnique.mockResolvedValue(null);
    spies.scoreFindUnique.mockResolvedValue({ id: "score-1" });
    await expect(
      service.submitScore({ sessionId: "session-1", chainId: 1, score: 10 }),
    ).rejects.toMatchObject({ code: "DUPLICATE_SCORE" });
  });

  it("rejects invalid scores and flags impossible scores as suspicious", async () => {
    const service = new ScoreService();

    await expect(
      service.submitScore({ sessionId: "session-1", chainId: 1, score: -1 }),
    ).rejects.toMatchObject({ code: "INVALID_SCORE" });

    spies.eventFindUnique.mockResolvedValue(null);
    const result = await service.submitScore({
      sessionId: "session-1",
      chainId: 1,
      score: 500_000,
    });
    expect(result.suspicious).toBe(true);
    expect(spies.eventCreate.mock.calls.at(-1)?.[0].data).toMatchObject({
      suspicious: true,
      validated: false,
    });
  });
});
