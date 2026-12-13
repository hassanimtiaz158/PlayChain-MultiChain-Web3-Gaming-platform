import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { RewardService } from "./service.js";

const service = new RewardService();
const querySchema = z.object({ userId: z.string().optional() });
const claimSchema = z.object({ txHash: z.string().min(1) });

export const rewardsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = querySchema.parse(request.query);
    return service.list(query.userId);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Reward not found");
  });

  app.post("/:id/claim", async (request) => {
    const { id } = request.params as { id: string };
    const body = claimSchema.parse(request.body);
    return service.claim(id, body.txHash);
  });
};
