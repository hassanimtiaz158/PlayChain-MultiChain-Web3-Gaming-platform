import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { adminGuard } from "../administration/security.js";
import { EconomyConfigService } from "../administration/economy-config.js";
import { authenticate } from "../auth/middleware.js";
import { requireFound, resolveOwnedWallet } from "../helpers.js";
import { PAYMENT_KINDS } from "./catalog.js";
import { PaymentService } from "./service.js";

const service = new PaymentService();
const economy = new EconomyConfigService();
const kindSchema = z.enum(PAYMENT_KINDS);
const listSchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().optional(),
});
const catalogSchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const priceSchema = z.object({
  chainId: z.number().int(),
  kind: kindSchema,
  itemId: z.string().min(1),
  price: z.union([z.number().nonnegative(), z.string().min(1)]),
  bonus: z.number().int().nonnegative().nullable().optional(),
  enabled: z.boolean().optional(),
  adminId: z.string().min(1).optional(),
  adminAddress: z.string().min(1).optional(),
});
const submitSchema = z.object({
  walletAddress: z.string().min(1),
  chainId: z.number().int(),
  kind: kindSchema,
  itemId: z.string().min(1),
  amount: z.union([z.number().nonnegative(), z.string().min(1)]).optional(),
  txHash: z.string().min(1),
  nonce: z.number().int().positive(),
});

export const paymentsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = listSchema.parse(request.query);
    return service.list(query.chainId, query.userId);
  });

  app.get("/catalog", async (request) => {
    const query = catalogSchema.parse(request.query);
    return service.listPrices(query.chainId);
  });

  app.put(
    "/prices",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = priceSchema.parse(request.body);
      return economy.updatePrice(body, body);
    },
  );

  app.post("/submit", { preHandler: authenticate }, async (request) => {
    const body = submitSchema.parse(request.body);
    await resolveOwnedWallet(body.walletAddress, body.chainId, request);
    return service.submit(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Payment not found");
  });
};
