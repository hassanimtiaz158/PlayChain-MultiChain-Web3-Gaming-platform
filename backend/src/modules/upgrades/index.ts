import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { UpgradeService } from "./service.js";

const service = new UpgradeService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
  upgradeId: z.string().min(1),
});

export const upgradesModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Upgrade not found");
  });
};
