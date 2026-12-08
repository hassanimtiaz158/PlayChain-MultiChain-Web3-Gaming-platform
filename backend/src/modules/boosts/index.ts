import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { BoostService } from "./service.js";

const service = new BoostService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
  boostType: z.string().min(1),
  value: z.string().min(1),
});

export const boostsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });
};
