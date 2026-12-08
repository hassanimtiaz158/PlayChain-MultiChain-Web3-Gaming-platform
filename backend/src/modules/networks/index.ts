import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { NetworkService } from "./service.js";

const service = new NetworkService();
const upsertSchema = z.object({
  chainId: z.number().int(),
  name: z.string().min(1),
  gameplay: z.boolean().optional(),
  rpcUrl: z.string().optional(),
});

export const networksModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());
  app.get("/configured", async () => service.configured());
  app.get("/health", async () => service.health());

  app.put("/", async (request) => {
    const body = upsertSchema.parse(request.body);
    return service.upsert(body);
  });
};
