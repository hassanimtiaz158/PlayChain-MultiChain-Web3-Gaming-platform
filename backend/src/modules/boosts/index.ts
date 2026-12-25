import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { EconomyConfigService } from "../administration/economy-config.js";
import { requireFound } from "../helpers.js";
import { ProgressionService } from "../progression/service.js";
import { BoostService } from "./service.js";

const service = new BoostService();
const progression = new ProgressionService();
const economy = new EconomyConfigService();
const createSchema = z.object({
  userId: z.string().min(1),
  chainId: z.number().int(),
  boostType: z.string().min(1),
  value: z.string().min(1),
});
const rulesQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const rulesUpsertSchema = z.object({
  chainId: z.number().int(),
  boostType: z.string().min(1),
  name: z.string().min(1),
  price: z.string().min(1),
  value: z.string().min(1),
  durationSeconds: z.number().int().positive(),
  minTokenBalance: z.string().min(1).default("0"),
  enabled: z.boolean().optional(),
  adminId: z.string().min(1).optional(),
  adminAddress: z.string().min(1).optional(),
});
const activateSchema = z.object({
  walletAddress: z.string().min(1),
  chainId: z.number().int(),
  boostType: z.string().min(1),
  amount: z.union([z.number().nonnegative(), z.string().min(1)]).optional(),
  txHash: z.string().min(1),
  nonce: z.number().int().positive(),
});

export const boostsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.get("/rules", async (request) => {
    const query = rulesQuerySchema.parse(request.query);
    return progression.listBoostRules(query.chainId);
  });

  app.put("/rules", async (request) => {
    const body = rulesUpsertSchema.parse(request.body);
    return economy.updateBoostConfig(
      { ...body, enabled: body.enabled ?? true },
      body,
    );
  });

  app.post("/activate", async (request) => {
    const body = activateSchema.parse(request.body);
    return progression.activateBoost(body);
  });

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Boost not found");
  });
};
