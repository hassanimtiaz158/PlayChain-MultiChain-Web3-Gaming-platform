import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { validateScore } from "../game-events/validation.js";

function extractScore(data: unknown): number {
  if (typeof data === "object" && data !== null && "score" in data) {
    const value = (data as { score: unknown }).score;
    if (typeof value === "number" || typeof value === "string") {
      return Number(value);
    }
  }
  return 0;
}

export type SubmitScoreInput = {
  sessionId?: string;
  gameSessionId?: string;
  chainId: number;
  score?: number | string;
  gameOverData?: unknown;
};

export class ScoreService {
  list(chainId?: number) {
    return prisma.playerScore.findMany({
      where: chainId ? { chainId } : undefined,
    });
  }

  create(data: {
    gameSessionId: string;
    userId: string;
    chainId: number;
    score: number;
  }) {
    return prisma.playerScore.create({ data });
  }

  findById(id: string) {
    return prisma.playerScore.findUnique({ where: { id } });
  }

  async submitScore(input: SubmitScoreInput) {
    const sessionId = input.sessionId ?? input.gameSessionId;
    if (!sessionId) {
      throw new AppError(400, "SESSION_REQUIRED", "A game session is required");
    }

    const session = await prisma.gameSession.findUnique({
      where: { id: sessionId },
    });
    if (!session) throw new NotFoundError("Game session not found");
    if (session.status !== "active") {
      throw new AppError(
        409,
        "INVALID_SESSION_STATUS",
        "Game session is not active",
      );
    }
    if (session.chainId !== input.chainId) {
      throw new AppError(
        400,
        "CHAIN_MISMATCH",
        "Score chain does not match session",
      );
    }

    const duplicate = await prisma.playerScore.findUnique({
      where: { gameSessionId: session.id },
    });
    if (duplicate) {
      throw new AppError(409, "DUPLICATE_SCORE", "Score already submitted");
    }

    const eventKey = `score:${session.id}`;
    const existingEvent = await prisma.gameEvent.findUnique({
      where: { eventKey },
    });
    if (existingEvent) {
      throw new AppError(
        409,
        "DUPLICATE_EVENT",
        "Score event already recorded",
      );
    }

    const rawScore =
      input.score !== undefined
        ? Number(input.score)
        : extractScore(input.gameOverData);
    const durationMs = Date.now() - session.createdAt.getTime();
    const { value, suspicious } = validateScore(rawScore, durationMs);

    await prisma.gameEvent.create({
      data: {
        gameSessionId: session.id,
        chainId: session.chainId,
        eventType: "ReactGameOver",
        eventKey,
        payload: JSON.stringify(input.gameOverData ?? { score: value }),
        validated: !suspicious,
        suspicious,
      },
    });

    const record = await prisma.playerScore.create({
      data: {
        gameSessionId: session.id,
        userId: session.userId,
        chainId: session.chainId,
        score: value,
      },
    });

    return { record, suspicious };
  }
}
