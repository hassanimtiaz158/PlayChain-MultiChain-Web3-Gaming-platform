import { prisma } from "../../lib/prisma.js";

export class GameSessionService {
  list() {
    return prisma.gameSession.findMany();
  }

  create(data: { userId: string; chainId: number }) {
    return prisma.gameSession.create({ data });
  }

  findById(id: string) {
    return prisma.gameSession.findUnique({ where: { id } });
  }

  end(id: string) {
    return prisma.gameSession.update({
      where: { id },
      data: { status: "completed", endedAt: new Date() },
    });
  }
}
