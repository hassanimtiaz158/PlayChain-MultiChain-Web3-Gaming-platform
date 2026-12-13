import { prisma } from "../../lib/prisma.js";

export class PurchaseService {
  list(userId?: string) {
    return prisma.purchase.findMany({ where: userId ? { userId } : undefined });
  }

  findById(id: string) {
    return prisma.purchase.findUnique({ where: { id } });
  }

  create(data: {
    userId: string;
    chainId: number;
    packageId: string;
    amount: string;
  }) {
    return prisma.purchase.create({ data });
  }
}
