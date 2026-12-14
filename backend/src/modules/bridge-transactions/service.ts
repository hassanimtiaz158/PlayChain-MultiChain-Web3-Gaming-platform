import { prisma } from "../../lib/prisma.js";

const ROUTES = [
  {
    id: "gatelayer-to-ethereum",
    from: "gatelayer",
    to: "ethereum",
    sourceChainId: 10088,
    destinationChainId: 1,
  },
  {
    id: "gatelayer-to-bsc",
    from: "gatelayer",
    to: "bsc",
    sourceChainId: 10088,
    destinationChainId: 56,
  },
  {
    id: "ethereum-to-gatelayer",
    from: "ethereum",
    to: "gatelayer",
    sourceChainId: 1,
    destinationChainId: 10088,
  },
  {
    id: "bsc-to-gatelayer",
    from: "bsc",
    to: "gatelayer",
    sourceChainId: 56,
    destinationChainId: 10088,
  },
  {
    id: "ethereum-to-bsc",
    from: "ethereum",
    to: "bsc",
    sourceChainId: 1,
    destinationChainId: 56,
  },
  {
    id: "bsc-to-ethereum",
    from: "bsc",
    to: "ethereum",
    sourceChainId: 56,
    destinationChainId: 1,
  },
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
    const selected = ROUTES.find((item) => item.id === route);
    return {
      route,
      amount,
      sourceChainId: selected?.sourceChainId ?? null,
      destinationChainId: selected?.destinationChainId ?? null,
      bridgeFee: "0",
      estimatedGas: "0",
      note: "Quote populated after bridge provider configuration",
    };
  }

  create(data: {
    userId: string;
    route: string;
    amount: string;
    chainId?: number;
  }) {
    const selected = ROUTES.find((item) => item.id === data.route);
    return prisma.bridgeTransaction.create({
      data: {
        userId: data.userId,
        route: data.route,
        amount: data.amount,
        chainId: data.chainId ?? selected?.sourceChainId,
        sourceChainId: selected?.sourceChainId,
        destinationChainId: selected?.destinationChainId,
      },
    });
  }

  findById(id: string) {
    return prisma.bridgeTransaction.findUnique({ where: { id } });
  }
}
