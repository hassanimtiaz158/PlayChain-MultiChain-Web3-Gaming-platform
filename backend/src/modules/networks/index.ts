import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { adminGuard } from "../administration/security.js";
import { requireFound } from "../helpers.js";
import { NetworkService } from "./service.js";

const service = new NetworkService();
const upsertSchema = z.object({
  chainId: z.number().int(),
  name: z.string().min(1),
  gameplay: z.boolean().optional(),
  rpcUrl: z.string().optional(),
});
const chainIdSchema = z.object({ chainId: z.coerce.number().int() });

export const networksModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());
  app.get("/configured", async () => service.configured());
  app.get("/health", async () => service.health());
  app.get("/:chainId", async (request) => {
    const { chainId } = chainIdSchema.parse(request.params);
    return requireFound(
      await service.findByChainId(chainId),
      "Network not found",
    );
  });

  app.put("/", { preHandler: adminGuard("game.write") }, async (request) => {
    const body = upsertSchema.parse(request.body);
    return service.upsert(body);
  });
};
