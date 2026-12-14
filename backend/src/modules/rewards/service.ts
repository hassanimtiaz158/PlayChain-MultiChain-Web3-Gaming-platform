import { prisma } from "../../lib/prisma.js";
import { NotFoundError } from "../../lib/errors.js";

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

  async claimByWallet(walletAddress: string, chainId: number, txHash?: string) {
    return prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findFirst({
        where: { address: walletAddress, chainId },
      });
      if (!wallet) throw new NotFoundError("Wallet not found");

      const reward = await tx.rewardRecord.findFirst({
        where: { userId: wallet.userId, chainId, status: "eligible" },
      });
      if (!reward) throw new NotFoundError("No eligible reward found");

      return tx.rewardRecord.update({
        where: { id: reward.id },
        data: { status: "claimed", txHash: txHash ?? "pending" },
      });
    });
  }
}
