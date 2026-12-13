import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { getTokenBalance } from "../../blockchain/contracts.js";
import { getChainConfig, type ChainKey } from "../../blockchain/config.js";
import { TokenTransactionService } from "./service.js";

const service = new TokenTransactionService();
const querySchema = z.object({
  chainId: z.coerce.number().int().optional(),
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

export const tokenTransactionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = querySchema.parse(request.query);
    return service.list(query.chainId);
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
