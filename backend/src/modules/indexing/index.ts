import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { getContractEvents } from "../../blockchain/events.js";
import { ContractEventIndexer } from "../../blockchain/indexer.js";
import { getIndexingSources } from "../../blockchain/indexing-sources.js";
import { EventProcessingService } from "../../blockchain/reliability.js";
import { adminGuard } from "../administration/security.js";

const indexer = new ContractEventIndexer();
const reliability = new EventProcessingService();
const categorySchema = z.enum([
  "token",
  "bridge-adapter",
  "game-payments",
  "rewards",
  "upgrades",
  "boosts",
]);
const querySchema = z.object({
  category: categorySchema.optional(),
  chainId: z.coerce.number().int().optional(),
});
const eventsQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  eventName: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
});
const runSchema = z.object({
  category: categorySchema.optional(),
  chainId: z.coerce.number().int().optional(),
  sourceId: z.string().min(1).optional(),
  eventName: z.string().min(1).optional(),
  fromBlock: z.coerce.bigint().optional(),
  confirmations: z.coerce.number().int().nonnegative().optional(),
});
const rangeSchema = z.object({
  chainId: z.coerce.number().int(),
  sourceId: z.string().min(1),
  fromBlock: z.coerce.bigint(),
  toBlock: z.coerce.bigint(),
});
const drainSchema = z.object({
  limit: z.coerce.number().int().positive().optional(),
});

export const indexingModule: FastifyPluginAsync = async (app) => {
  app.get("/sources", async (request) => {
    const query = querySchema.parse(request.query);
    return indexer.sources(query);
  });

  app.get("/events", async (request) => {
    const query = eventsQuerySchema.parse(request.query);
    return indexer.listEvents(query);
  });

  app.get("/checkpoints", async () => reliability.listCheckpoints());

  app.get("/retry-queue", async (request) => {
    const query = z
      .object({ status: z.string().min(1).optional() })
      .parse(request.query);
    return reliability.listRetryQueue(query.status);
  });

  app.get("/reconciliations", async (request) => {
    const query = z
      .object({ chainId: z.coerce.number().int().optional() })
      .parse(request.query);
    return reliability.listReconciliations(query.chainId);
  });

  app.post(
    "/retry-queue/drain",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = drainSchema.parse(request.body ?? {});
      return reliability.drainRetryQueue(body);
    },
  );

  app.post(
    "/run",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = runSchema.parse(request.body ?? {});
      const sources = getIndexingSources(body).filter(
        (source) => !body.sourceId || source.id === body.sourceId,
      );
      const results: Array<Record<string, unknown>> = [];

      for (const source of sources) {
        const eventNames = body.eventName
          ? source.eventNames.filter((name) => name === body.eventName)
          : source.eventNames;
        for (const eventName of eventNames) {
          try {
            const logs = await getContractEvents(
              source.chainKey,
              source.address,
              source.abi,
              eventName,
              body.fromBlock,
            );
            const summary = await reliability.processLogs(logs, {
              source,
              eventName,
              requiredConfirmations: body.confirmations,
            });
            results.push({ sourceId: source.id, eventName, ...summary });
          } catch (error) {
            results.push({
              sourceId: source.id,
              eventName,
              error: error instanceof Error ? error.message : "Indexing failed",
            });
          }
        }
      }
      return { sources: sources.length, results };
    },
  );

  app.post(
    "/reorg",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = rangeSchema.parse(request.body);
      return reliability.handleReorg(
        body.chainId,
        body.sourceId,
        body.fromBlock,
        body.toBlock,
      );
    },
  );

  app.post(
    "/reconcile",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = rangeSchema.parse(request.body);
      return reliability.reconcile(
        body.chainId,
        body.sourceId,
        body.fromBlock,
        body.toBlock,
      );
    },
  );

  app.post(
    "/reconcile-jobs",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = z
        .object({
          chainId: z.coerce.number().int().optional(),
          sourceId: z.string().min(1).optional(),
          fromBlock: z.coerce.bigint().optional(),
          toBlock: z.coerce.bigint().optional(),
          windowBlocks: z.coerce.number().int().positive().optional(),
          confirmations: z.coerce.number().int().nonnegative().optional(),
        })
        .parse(request.body ?? {});
      return reliability.runReconciliationJob(body);
    },
  );
};
