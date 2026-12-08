import { prisma } from "../../lib/prisma.js";

export class UpgradeService {
  list(userId?: string) {
    return prisma.upgrade.findMany({ where: userId ? { userId } : undefined });
  }

  create(data: { userId: string; chainId: number; upgradeId: string }) {
    return prisma.upgrade.create({ data });
  }
}
