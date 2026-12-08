import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { NotFoundError } from "../../lib/errors.js";
import { BridgeTransactionService } from "./service.js";

const service = new BridgeTransactionService();
const createSchema = z.object({
  userId: z.string().min(1),
  route: z.string().min(1),
  amount: z.string().min(1),
});

export const bridgeTransactionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    const transaction = await service.findById(id);
    if (!transaction) throw new NotFoundError("Bridge transaction not found");
    return transaction;
  });
};
