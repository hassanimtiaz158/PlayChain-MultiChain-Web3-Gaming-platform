import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { GameSessionService } from "./service.js";

const service = new GameSessionService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
});
const boostSchema = z.object({
  wallet: z.string().min(1),
  chainId: z.coerce.number().int(),
});

export const gameSessionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.get("/boost", async (request) => {
    const query = boostSchema.parse(request.query);
    return service.boost(query.wallet, query.chainId);
  });

  app.get("/boost/guest", async () => service.guestBoost());

  app.post("/sessions", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/sessions/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Game session not found");
  });

  app.post("/sessions/:id/end", async (request) => {
    const { id } = request.params as { id: string };
    return service.end(id);
  });
};
