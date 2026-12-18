import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { GameSessionService } from "./service.js";

const service = new GameSessionService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  walletAddress: z.string().min(1).optional(),
  chainId: z.number().int(),
  playGameData: z.unknown().optional(),
});
const boostSchema = z.object({
  wallet: z.string().min(1),
  chainId: z.coerce.number().int(),
});
const progressSchema = z.object({
  level: z.number().int().nonnegative().optional(),
  energy: z.number().int().nonnegative().optional(),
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
    return service.findById(id);
  });

  app.get("/sessions/:id/status", async (request) => {
    const { id } = request.params as { id: string };
    const session = await service.findById(id);
    return { id: session.id, status: session.status, chainId: session.chainId };
  });

  app.post("/sessions/:id/start", async (request) => {
    const { id } = request.params as { id: string };
    return service.start(id);
  });

  app.post("/sessions/:id/progress", async (request) => {
    const { id } = request.params as { id: string };
    const body = progressSchema.parse(request.body);
    return service.saveProgress(id, body);
  });

  app.post("/sessions/:id/end", async (request) => {
    const { id } = request.params as { id: string };
    return service.end(id);
  });
};
