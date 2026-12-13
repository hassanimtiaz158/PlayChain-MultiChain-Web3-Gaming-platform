import { prisma } from "../../lib/prisma.js";

const ROUTES = [
  { id: "gatelayer-to-ethereum", from: "gatelayer", to: "ethereum" },
  { id: "gatelayer-to-bsc", from: "gatelayer", to: "bsc" },
  { id: "ethereum-to-gatelayer", from: "ethereum", to: "gatelayer" },
  { id: "bsc-to-gatelayer", from: "bsc", to: "gatelayer" },
  { id: "ethereum-to-bsc", from: "ethereum", to: "bsc" },
  { id: "bsc-to-ethereum", from: "bsc", to: "ethereum" },
] as const;

export class BridgeTransactionService {
  list(userId?: string) {
    return prisma.bridgeTransaction.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  routes() {
    return ROUTES;
  }

  quote(route: string, amount: string) {
    return {
      route,
      amount,
      bridgeFee: "0",
      estimatedGas: "0",
      note: "Quote populated after bridge provider configuration",
    };
  }

  create(data: { userId: string; route: string; amount: string }) {
    return prisma.bridgeTransaction.create({ data });
  }

  findById(id: string) {
    return prisma.bridgeTransaction.findUnique({ where: { id } });
  }
}
