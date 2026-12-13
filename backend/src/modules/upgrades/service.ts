import { prisma } from "../../lib/prisma.js";

export class UpgradeService {
  list(userId?: string) {
    return prisma.upgrade.findMany({ where: userId ? { userId } : undefined });
  }

  findById(id: string) {
    return prisma.upgrade.findUnique({ where: { id } });
  }

  create(data: { userId: string; chainId: number; upgradeId: string }) {
    return prisma.upgrade.create({ data });
  }
}
