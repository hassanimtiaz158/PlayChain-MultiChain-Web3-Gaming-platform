import { verifyTransactionReceipt } from "../../blockchain/verification.js";
import type { ChainKey } from "../../blockchain/config.js";
import { prisma } from "../../lib/prisma.js";

export class TokenTransactionService {
  list(chainId?: number) {
    return prisma.tokenTransaction.findMany({
      where: chainId ? { chainId } : undefined,
    });
  }

  findByHash(chainId: number, txHash: string) {
    return prisma.tokenTransaction.findUnique({
      where: { chainId_txHash: { chainId, txHash } },
    });
  }

  verify(chain: ChainKey, hash: string) {
    return verifyTransactionReceipt(chain, hash);
  }
}
