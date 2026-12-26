import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameEventService } from "./service.js";
import { validateScore } from "./validation.js";
import { ScoreService } from "../scores/service.js";

const spies = vi.hoisted(() => ({
  sessionFindUnique: vi.fn(),
  eventFindUnique: vi.fn(),
  eventFindMany: vi.fn(),
  eventCreate: vi.fn(),
  scoreFindUnique: vi.fn(),
  scoreFindMany: vi.fn(),
  scoreCreate: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => ({
  prisma: {
    gameSession: { findUnique: spies.sessionFindUnique },
    gameEvent: {
      findUnique: spies.eventFindUnique,
      findMany: spies.eventFindMany,
      create: spies.eventCreate,
    },
    playerScore: {
      findUnique: spies.scoreFindUnique,
      findMany: spies.scoreFindMany,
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
  spies.eventFindMany.mockResolvedValue([]);
  spies.scoreFindUnique.mockResolvedValue(null);
  spies.scoreFindMany.mockResolvedValue([]);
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

  it("rejects missing sessions, inactive sessions and oversized event payloads", async () => {
    const service = new GameEventService();

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.create({
        gameSessionId: "missing",
        eventType: "PlayerAction",
        payload: "{}",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    spies.sessionFindUnique.mockResolvedValueOnce({
      ...session,
      status: "completed",
    });
    await expect(
      service.create({
        gameSessionId: "session-1",
        eventType: "PlayerAction",
        payload: "{}",
      }),
    ).rejects.toMatchObject({ code: "INVALID_SESSION_STATUS" });

    await expect(
      service.create({
        gameSessionId: "session-1",
        eventType: "PlayerAction",
        payload: "x".repeat(8_193),
      }),
    ).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("validates score session ownership, chain, duplicates and score bounds", async () => {
    const service = new ScoreService();

    await expect(
      service.submitScore({ chainId: 1, score: 10 }),
    ).rejects.toMatchObject({ code: "SESSION_REQUIRED" });

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.submitScore({ sessionId: "missing", chainId: 1, score: 10 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    spies.sessionFindUnique.mockResolvedValueOnce({
      ...session,
      status: "completed",
    });
    await expect(
      service.submitScore({ sessionId: "session-1", chainId: 1, score: 10 }),
    ).rejects.toMatchObject({ code: "INVALID_SESSION_STATUS" });

    await expect(
      service.submitScore({ sessionId: "session-1", chainId: 56, score: 10 }),
    ).rejects.toMatchObject({ code: "CHAIN_MISMATCH" });

    spies.eventFindUnique.mockResolvedValueOnce({ id: "existing-event" });
    await expect(
      service.submitScore({ sessionId: "session-1", chainId: 1, score: 10 }),
    ).rejects.toMatchObject({ code: "DUPLICATE_EVENT" });

    spies.eventFindUnique.mockResolvedValue(null);
    for (const score of [1.5, 1_000_001, "not-a-number"]) {
      await expect(
        service.submitScore({ sessionId: "session-1", chainId: 1, score }),
      ).rejects.toMatchObject({ code: "INVALID_SCORE" });
    }
  });

  it("extracts game-over scores, dedupes score events and validates scoring rate limits", async () => {
    const service = new ScoreService();
    const result = await service.submitScore({
      sessionId: "session-1",
      chainId: 1,
      gameOverData: { score: 321, level: 2 },
    });

    expect(result).toMatchObject({ suspicious: false });
    expect(spies.eventCreate).toHaveBeenCalledWith({
      data: {
        gameSessionId: "session-1",
        chainId: 1,
        eventType: "ReactGameOver",
        eventKey: "score:session-1",
        payload: JSON.stringify({ score: 321, level: 2 }),
        validated: true,
        suspicious: false,
      },
    });
    expect(spies.scoreCreate).toHaveBeenCalledWith({
      data: {
        gameSessionId: "session-1",
        userId: "user-1",
        chainId: 1,
        score: 321,
      },
    });

    expect(validateScore(10_000, 60_000)).toEqual({
      value: 10_000,
      suspicious: false,
    });
    expect(validateScore(10_001, 60_000)).toEqual({
      value: 10_001,
      suspicious: true,
    });
    expect(validateScore(166, 1_000).suspicious).toBe(false);
    expect(validateScore(167, 1_000).suspicious).toBe(true);
  });

  it("filters events and scores by chain and suspicious status", async () => {
    spies.eventFindMany.mockResolvedValueOnce([{ id: "event-1" }]);
    await expect(new GameEventService().list(56, true)).resolves.toEqual([
      { id: "event-1" },
    ]);
    expect(spies.eventFindMany).toHaveBeenCalledWith({
      where: { chainId: 56, suspicious: true },
    });

    spies.scoreFindMany.mockResolvedValueOnce([{ id: "score-1" }]);
    await expect(new ScoreService().list(1)).resolves.toEqual([
      { id: "score-1" },
    ]);
    expect(spies.scoreFindMany).toHaveBeenCalledWith({
      where: { chainId: 1 },
    });
  });
});
