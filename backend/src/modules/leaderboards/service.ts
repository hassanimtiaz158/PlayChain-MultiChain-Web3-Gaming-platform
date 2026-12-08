import { prisma } from "../../lib/prisma.js";

export class LeaderboardService {
  list(chainId?: number) {
    return prisma.leaderboard.findMany({
      where: chainId ? { chainId } : undefined,
      orderBy: [{ chainId: "asc" }, { rank: "asc" }],
    });
  }
}
