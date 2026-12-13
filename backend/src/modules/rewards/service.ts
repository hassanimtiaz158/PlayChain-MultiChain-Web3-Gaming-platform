import { prisma } from "../../lib/prisma.js";

export class RewardService {
  list(userId?: string) {
    return prisma.rewardRecord.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  findById(id: string) {
    return prisma.rewardRecord.findUnique({ where: { id } });
  }

  claim(id: string, txHash: string) {
    return prisma.rewardRecord.update({
      where: { id },
      data: { status: "claimed", txHash },
    });
  }
}
