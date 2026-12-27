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
import { UpgradeService } from "./service.js";

const service = new UpgradeService();
const progression = new ProgressionService();
const economy = new EconomyConfigService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
  chainId: z.number().int(),
  upgradeId: z.string().min(1),
});
const catalogQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const catalogUpsertSchema = z.object({
  chainId: z.number().int(),
  upgradeId: z.string().min(1),
  name: z.string().min(1),
  price: z.string().min(1),
  maxLevel: z.number().int().positive(),
  minTokenBalance: z.string().min(1).default("0"),
  enabled: z.boolean().optional(),
  adminId: z.string().min(1).optional(),
  adminAddress: z.string().min(1).optional(),
});
const buySchema = z.object({
  walletAddress: z.string().min(1),
  chainId: z.number().int(),
  upgradeId: z.string().min(1),
  amount: z.union([z.number().nonnegative(), z.string().min(1)]).optional(),
  txHash: z.string().min(1),
  nonce: z.number().int().positive(),
});

export const upgradesModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.get("/catalog", async (request) => {
    const query = catalogQuerySchema.parse(request.query);
    return progression.listUpgrades(query.chainId);
  });

  app.put(
    "/catalog",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = catalogUpsertSchema.parse(request.body);
      return economy.updateUpgradeConfig(
        { ...body, enabled: body.enabled ?? true },
        body,
      );
    },
  );

  app.post("/buy", { preHandler: authenticate }, async (request) => {
    const body = buySchema.parse(request.body);
    await resolveOwnedWallet(body.walletAddress, body.chainId, request);
    return progression.buyUpgrade(body);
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
      upgradeId: body.upgradeId,
    });
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Upgrade not found");
  });
};
