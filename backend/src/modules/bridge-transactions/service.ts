import { prisma } from "../../lib/prisma.js";

export class BridgeTransactionService {
  list(userId?: string) {
    return prisma.bridgeTransaction.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  create(data: { userId: string; route: string; amount: string }) {
    return prisma.bridgeTransaction.create({ data });
  }

  findById(id: string) {
    return prisma.bridgeTransaction.findUnique({ where: { id } });
  }
}
