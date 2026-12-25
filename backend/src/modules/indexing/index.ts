import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { ContractEventIndexer } from "../../blockchain/indexer.js";

const indexer = new ContractEventIndexer();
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
  fromBlock: z.coerce.bigint().optional(),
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

  app.post("/run", async (request) => {
    const body = runSchema.parse(request.body);
    return indexer.indexSources(body, body.fromBlock);
  });
};
