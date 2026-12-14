import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { GameEventService } from "./service.js";

const service = new GameEventService();
const createSchema = z.object({
  gameSessionId: z.string().min(1),
  eventType: z.string().min(1),
  payload: z.string(),
});

export const gameEventsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = z
      .object({ chainId: z.coerce.number().int().optional() })
      .parse(request.query);
    return service.list(query.chainId);
  });

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });
};
