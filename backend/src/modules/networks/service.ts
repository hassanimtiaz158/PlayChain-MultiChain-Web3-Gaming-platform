import { getAllRpcHealth } from "../../blockchain/client.js";
import { CHAIN_CONFIG } from "../../blockchain/config.js";
import { prisma } from "../../lib/prisma.js";

export class NetworkService {
  list() {
    return prisma.network.findMany();
  }

  configured() {
    return Object.values(CHAIN_CONFIG);
  }

  findByChainId(chainId: number) {
    return prisma.network.findUnique({ where: { chainId } });
  }

  health() {
    return getAllRpcHealth();
  }

  upsert(data: {
    chainId: number;
    name: string;
    gameplay?: boolean;
    rpcUrl?: string;
  }) {
    return prisma.network.upsert({
      where: { chainId: data.chainId },
      create: data,
      update: data,
    });
  }
}
