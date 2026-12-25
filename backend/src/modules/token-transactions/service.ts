import { verifyTransactionReceipt } from "../../blockchain/verification.js";
import type { ChainKey } from "../../blockchain/config.js";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";

export class TokenTransactionService {
  async list(chainId?: number, pagination?: Pagination, userId?: string) {
    const where = {
      ...(chainId ? { chainId } : {}),
      ...(userId ? { userId } : {}),
    };
    if (!pagination) return prisma.tokenTransaction.findMany({ where });

    const [items, total] = await Promise.all([
      prisma.tokenTransaction.findMany({
        ...paginationArgs(pagination),
        where,
      }),
      prisma.tokenTransaction.count({ where }),
    ]);
    return paginated(items, total, pagination);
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
