import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { TransactionHistoryService } from "../../blockchain/transaction-history.js";
import { paginationSchema } from "../../lib/pagination.js";
import { adminGuard } from "../administration/security.js";

const service = new TransactionHistoryService();

const statusSchema = z.enum(["pending", "confirmed", "failed", "reorged"]);
const listQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  wallet: z.string().min(1).optional(),
  walletAddress: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  status: statusSchema.optional(),
  gameSessionId: z.string().min(1).optional(),
  txHash: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
const hashQuerySchema = z.object({
  chainId: z.coerce.number().int(),
});
const syncSchema = z.object({
  chainId: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().positive().max(1000).optional(),
});
const monitorSchema = z.object({
  chainId: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
  confirmations: z.coerce.number().int().nonnegative().optional(),
});
const linkSchema = z.object({
  chainId: z.coerce.number().int(),
  txHash: z.string().min(1),
  logIndex: z.coerce.number().int().nonnegative().optional(),
  gameSessionId: z.string().min(1).optional(),
  gameOperation: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
});

export const transactionHistoryModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = listQuerySchema.parse(request.query);
    const pagination = paginationSchema.parse({
      page: query.page,
      limit: query.limit,
    });
    return service.list(
      {
        chainId: query.chainId,
        wallet: query.wallet ?? query.walletAddress,
        userId: query.userId,
        type: query.type,
        status: query.status,
        gameSessionId: query.gameSessionId,
        txHash: query.txHash,
        from: query.from,
        to: query.to,
      },
      pagination,
    );
  });

  app.post(
    "/sync",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = syncSchema.parse(request.body ?? {});
      return service.syncIndexedEvents(body);
    },
  );

  app.post(
    "/monitor",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = monitorSchema.parse(request.body ?? {});
      return service.monitorPending(body);
    },
  );

  app.post(
    "/link",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = linkSchema.parse(request.body);
      return service.linkOperation(body);
    },
  );

  app.get("/id/:id", async (request) => {
    const { id } = request.params as { id: string };
    return service.findById(z.string().min(1).parse(id));
  });

  app.get("/:hash", async (request) => {
    const { hash } = request.params as { hash: string };
    const query = hashQuerySchema.parse(request.query);
    return service.findByHash(query.chainId, hash);
  });
};
