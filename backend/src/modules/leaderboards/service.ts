import { prisma } from "../../lib/prisma.js";

export class LeaderboardService {
  list(chainId?: number, period?: string) {
    return prisma.leaderboard.findMany({
      where: {
        ...(chainId ? { chainId } : {}),
        ...(period ? { period } : {}),
      },
      orderBy: [{ chainId: "asc" }, { rank: "asc" }],
    });
  }
}
