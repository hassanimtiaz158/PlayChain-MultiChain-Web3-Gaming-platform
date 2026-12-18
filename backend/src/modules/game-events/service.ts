import { randomUUID } from "node:crypto";
import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { validateEventType, validatePayload } from "./validation.js";

export class GameEventService {
  list(chainId?: number, suspicious?: boolean) {
    return prisma.gameEvent.findMany({
      where: {
        ...(chainId ? { chainId } : {}),
        ...(suspicious !== undefined ? { suspicious } : {}),
      },
    });
  }

  async create(data: {
    gameSessionId: string;
    eventType: string;
    payload: string;
    eventKey?: string;
  }) {
    validateEventType(data.eventType);
    validatePayload(data.payload);

    const session = await prisma.gameSession.findUnique({
      where: { id: data.gameSessionId },
    });
    if (!session) throw new NotFoundError("Game session not found");
    if (session.status !== "active") {
      throw new AppError(
        409,
        "INVALID_SESSION_STATUS",
        "Game session is not active",
      );
    }

    const eventKey = data.eventKey ?? `${randomUUID()}`;
    const existing = await prisma.gameEvent.findUnique({ where: { eventKey } });
    if (existing) {
      throw new AppError(409, "DUPLICATE_EVENT", "Event was already submitted");
    }

    return prisma.gameEvent.create({
      data: {
        gameSessionId: data.gameSessionId,
        chainId: session.chainId,
        eventType: data.eventType,
        eventKey,
        payload: data.payload,
        validated: true,
      },
    });
  }
}
