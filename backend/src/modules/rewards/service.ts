import { prisma } from "../../lib/prisma.js";

export class RewardService {
  list(userId?: string) {
    return prisma.rewardRecord.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  claim(id: string, txHash: string) {
    return prisma.rewardRecord.update({
      where: { id },
      data: { status: "claimed", txHash },
    });
  }
}
