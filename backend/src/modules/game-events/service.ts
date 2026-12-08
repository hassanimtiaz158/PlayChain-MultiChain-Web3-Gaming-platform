import { prisma } from "../../lib/prisma.js";

export class GameEventService {
  list() {
    return prisma.gameEvent.findMany();
  }

  create(data: { gameSessionId: string; eventType: string; payload: string }) {
    return prisma.gameEvent.create({ data });
  }
}
