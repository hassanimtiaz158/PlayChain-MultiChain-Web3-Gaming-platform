import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { getTokenBalance } from "../../blockchain/contracts.js";
import { getChainConfig, type ChainKey } from "../../blockchain/config.js";
import { adminGuard } from "../administration/security.js";
import { resolveWalletUser } from "../helpers.js";
import { TokenTransactionService } from "./service.js";
import { TokenBalanceService } from "./balance-service.js";

const service = new TokenTransactionService();
const balanceService = new TokenBalanceService();
const querySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  wallet: z.string().optional(),
});
const hashSchema = z.object({
  chainId: z.coerce.number().int(),
  txHash: z.string().min(1),
});
const balanceSchema = z.object({
  chain: z.enum(["ethereum", "bsc", "gatelayer"]),
  walletAddress: z.string().min(1),
});
const verifySchema = z.object({
  chain: z.enum(["ethereum", "bsc", "gatelayer"]),
  txHash: z.string().min(1),
  confirmations: z.number().int().nonnegative().optional(),
});
const snapshotSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
  balance: z.string().min(1),
});
const snapshotQuerySchema = z.object({
  userId: z.string().optional(),
  chainId: z.coerce.number().int().optional(),
});

export const tokenTransactionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const raw = request.query as {
      chainId?: unknown;
      wallet?: unknown;
      page?: unknown;
      limit?: unknown;
    };
    const query = querySchema.parse(raw);
    const userId =
      query.wallet && query.chainId
        ? (await resolveWalletUser(query.wallet, query.chainId)).userId
        : undefined;
    const pagination =
      raw.page !== undefined || raw.limit !== undefined
        ? paginationSchema.parse(raw)
        : undefined;
    return service.list(query.chainId, pagination, userId);
  });

  app.get("/balance", async (request) => {
    const query = balanceSchema.parse(request.query);
    const chain = getChainConfig(query.chain as ChainKey);
    if (!chain || !chain.tokenAddress) {
      return { chain: query.chain, balance: "0", configured: false };
    }
    try {
      const balance = await getTokenBalance(
        query.chain as ChainKey,
        chain.tokenAddress,
        query.walletAddress,
      );
      return {
        chain: query.chain,
        balance: balance.toString(),
        configured: true,
      };
    } catch {
      return {
        chain: query.chain,
        balance: "0",
        configured: true,
        error: true,
      };
    }
  });

  app.get("/snapshots", async (request) => {
    const query = snapshotQuerySchema.parse(request.query);
    return balanceService.list(query.userId, query.chainId);
  });

  app.put(
    "/snapshot",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = snapshotSchema.parse(request.body);
      return balanceService.snapshot(body.userId, body.chainId, body.balance);
    },
  );

  app.get("/wallet-balance", async (request) => {
    const query = z
      .object({
        wallet: z.string().min(1),
        chainId: z.coerce.number().int(),
      })
      .parse(request.query);
    const chain = getChainConfig(query.chainId);
    const chainKey =
      query.chainId === 1 ? "ethereum" : query.chainId === 56 ? "bsc" : null;
    if (!chain || !chain.tokenAddress || !chainKey) {
      return { chainId: query.chainId, balance: "0", configured: false };
    }

    const wallet = await prisma.wallet.findFirst({
      where: { address: query.wallet, chainId: query.chainId },
    });
    try {
      const balance = await getTokenBalance(
        chainKey,
        chain.tokenAddress,
        query.wallet,
      );
      const snapshot = wallet
        ? await balanceService.snapshot(
            wallet.userId,
            query.chainId,
            balance.toString(),
          )
        : null;
      return {
        chainId: query.chainId,
        balance: balance.toString(),
        configured: true,
        snapshot,
      };
    } catch {
      return {
        chainId: query.chainId,
        balance: "0",
        configured: true,
        error: true,
      };
    }
  });

  app.post("/verify", async (request) => {
    const body = verifySchema.parse(request.body);
    return service.verify(body.chain as ChainKey, body.txHash);
  });

  app.get("/:hash", async (request) => {
    const { hash } = request.params as { hash: string };
    const query = hashSchema.parse({
      chainId: (request.query as { chainId?: unknown }).chainId,
      txHash: hash,
    });
    return service.findByHash(query.chainId, query.txHash);
  });
};
