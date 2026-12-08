import { prisma } from "../../lib/prisma.js";

export class ScoreService {
  list() {
    return prisma.playerScore.findMany();
  }

  create(data: {
    gameSessionId: string;
    userId: string;
    chainId: number;
    score: number;
  }) {
    return prisma.playerScore.create({ data });
  }
}
