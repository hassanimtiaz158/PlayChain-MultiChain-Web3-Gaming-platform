import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { adminGuard } from "../administration/security.js";
import { authenticate } from "../auth/middleware.js";
import { EconomyConfigService } from "../administration/economy-config.js";
import {
  assertAuthenticatedUser,
  requireFound,
  resolveOwnedWallet,
} from "../helpers.js";
import { ProgressionService } from "../progression/service.js";
import { BoostService } from "./service.js";

const service = new BoostService();
const progression = new ProgressionService();
const economy = new EconomyConfigService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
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

  app.put(
    "/rules",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = rulesUpsertSchema.parse(request.body);
      return economy.updateBoostConfig(
        { ...body, enabled: body.enabled ?? true },
        body,
      );
    },
  );

  app.post("/activate", { preHandler: authenticate }, async (request) => {
    const body = activateSchema.parse(request.body);
    await resolveOwnedWallet(body.walletAddress, body.chainId, request);
    return progression.activateBoost(body);
  });

  app.post("/", { preHandler: authenticate }, async (request) => {
    const body = createSchema.parse(request.body);
    const userId =
      body.userId ??
      (body.wallet
        ? (await resolveOwnedWallet(body.wallet, body.chainId, request)).userId
        : undefined);
    if (!userId) {
      throw new AppError(400, "USER_REQUIRED", "A user or wallet is required");
    }
    assertAuthenticatedUser(userId, request);
    return service.create({
      userId,
      chainId: body.chainId,
      boostType: body.boostType,
      value: body.value,
    });
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Boost not found");
  });
};
