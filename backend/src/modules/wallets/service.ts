import { prisma } from "../../lib/prisma.js";

export class WalletService {
  list() {
    return prisma.wallet.findMany();
  }

  create(data: { userId: string; address: string; chainId: number }) {
    return prisma.wallet.create({ data });
  }
}
