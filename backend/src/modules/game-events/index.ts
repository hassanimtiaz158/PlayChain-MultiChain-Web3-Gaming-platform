import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { GameEventService } from "./service.js";

const service = new GameEventService();
const createSchema = z.object({
  gameSessionId: z.string().min(1),
  eventType: z.string().min(1),
  payload: z.string(),
  eventKey: z.string().min(1).optional(),
});
const listSchema = z.object({
  chainId: z.coerce.number().int().optional(),
  suspicious: z.coerce.boolean().optional(),
});

export const gameEventsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = listSchema.parse(request.query);
    return service.list(query.chainId, query.suspicious);
  });

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });
};
