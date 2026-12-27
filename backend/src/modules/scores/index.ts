import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { authenticate } from "../auth/middleware.js";
import { assertOwnedGameSession, requireFound } from "../helpers.js";
import { ScoreService } from "./service.js";

const service = new ScoreService();
const submitSchema = z.object({
  sessionId: z.string().min(1).optional(),
  gameSessionId: z.string().min(1).optional(),
  chainId: z.number().int(),
  score: z.union([z.number(), z.string()]).optional(),
  gameOverData: z.unknown().optional(),
});

export const scoresModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = z
      .object({ chainId: z.coerce.number().int().optional() })
      .parse(request.query);
    return service.list(query.chainId);
  });

  app.post("/", { preHandler: authenticate }, async (request) => {
    const body = submitSchema.parse(request.body);
    const sessionId = body.sessionId ?? body.gameSessionId;
    if (sessionId) await assertOwnedGameSession(sessionId, request);
    return service.submitScore(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Score not found");
  });
};
