import { prisma } from "../../lib/prisma.js";

export class BoostService {
  list(userId?: string) {
    return prisma.playerBoost.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  create(data: {
    userId: string;
    chainId: number;
    boostType: string;
    value: string;
  }) {
    return prisma.playerBoost.create({ data });
  }
}
