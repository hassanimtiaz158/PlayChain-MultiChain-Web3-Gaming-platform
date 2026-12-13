import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { LeaderboardService } from "./service.js";

const service = new LeaderboardService();
const querySchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const paramsSchema = z.object({ networkId: z.coerce.number().int() });

export const leaderboardsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = querySchema.parse(request.query);
    return service.list(query.chainId);
  });

  app.get("/:networkId", async (request) => {
    const { networkId } = paramsSchema.parse(request.params);
    return service.list(networkId);
  });
};
