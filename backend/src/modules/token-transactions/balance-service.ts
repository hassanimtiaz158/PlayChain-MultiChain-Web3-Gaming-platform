import { prisma } from "../../lib/prisma.js";

export class TokenBalanceService {
  snapshot(userId: string, chainId: number, balance: string) {
    return prisma.tokenBalance.upsert({
      where: { userId_chainId: { userId, chainId } },
      create: { userId, chainId, balance },
      update: { balance },
    });
  }

  list(userId?: string, chainId?: number) {
    return prisma.tokenBalance.findMany({
      where: {
        ...(userId ? { userId } : {}),
        ...(chainId ? { chainId } : {}),
      },
    });
  }
}
