import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { WalletService } from "./service.js";

const service = new WalletService();
const createSchema = z.object({
  userId: z.string().min(1),
  address: z.string().min(1),
  chainId: z.number().int(),
});

export const walletsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:address", async (request) => {
    const { address } = request.params as { address: string };
    return requireFound(
      await service.findByAddress(address),
      "Wallet not found",
    );
  });
};
