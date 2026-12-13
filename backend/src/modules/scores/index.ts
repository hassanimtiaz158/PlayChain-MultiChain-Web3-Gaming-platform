import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { ScoreService } from "./service.js";

const service = new ScoreService();
const createSchema = z.object({
  gameSessionId: z.string().min(1),
  userId: z.string().min(1),
  chainId: z.number().int(),
  score: z.number().int().nonnegative(),
});

export const scoresModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Score not found");
  });
};
