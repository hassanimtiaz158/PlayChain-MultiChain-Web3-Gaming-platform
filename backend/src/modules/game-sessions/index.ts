import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { NotFoundError } from "../../lib/errors.js";
import { GameSessionService } from "./service.js";

const service = new GameSessionService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
});

export const gameSessionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/sessions", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/sessions/:id", async (request) => {
    const { id } = request.params as { id: string };
    const session = await service.findById(id);
    if (!session) throw new NotFoundError("Game session not found");
    return session;
  });

  app.post("/sessions/:id/end", async (request) => {
    const { id } = request.params as { id: string };
    return service.end(id);
  });
};
