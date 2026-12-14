import { NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";

export class GameEventService {
  list(chainId?: number) {
    return prisma.gameEvent.findMany({
      where: chainId ? { chainId } : undefined,
    });
  }

  async create(data: {
    gameSessionId: string;
    eventType: string;
    payload: string;
  }) {
    const session = await prisma.gameSession.findUnique({
      where: { id: data.gameSessionId },
    });
    if (!session) throw new NotFoundError("Game session not found");

    return prisma.gameEvent.create({
      data: {
        gameSessionId: data.gameSessionId,
        chainId: session.chainId,
        eventType: data.eventType,
        payload: data.payload,
      },
    });
  }
}
