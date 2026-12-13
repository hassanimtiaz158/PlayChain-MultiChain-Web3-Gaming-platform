import { prisma } from "../../lib/prisma.js";

export class BoostService {
  list(userId?: string) {
    return prisma.playerBoost.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  findById(id: string) {
    return prisma.playerBoost.findUnique({ where: { id } });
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
