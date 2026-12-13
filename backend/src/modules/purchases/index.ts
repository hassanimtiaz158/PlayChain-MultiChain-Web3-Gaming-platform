import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { PurchaseService } from "./service.js";

const service = new PurchaseService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
  packageId: z.string().min(1),
  amount: z.string().min(1),
});

export const purchasesModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Purchase not found");
  });
};
