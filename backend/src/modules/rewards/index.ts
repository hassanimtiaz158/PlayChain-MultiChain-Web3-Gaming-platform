import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { adminGuard } from "../administration/security.js";
import { authenticate } from "../auth/middleware.js";
import { EconomyConfigService } from "../administration/economy-config.js";
import {
  assertOwnedGameSession,
  assertOwnedReward,
  requireFound,
  resolveOwnedWallet,
  resolveWalletUser,
} from "../helpers.js";
import { RewardService } from "./service.js";

const service = new RewardService();
const economy = new EconomyConfigService();
const listSchema = z.object({
  userId: z.string().optional(),
  wallet: z.string().optional(),
  chainId: z.coerce.number().int().optional(),
});
const ruleQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const ruleSchema = z.object({
  chainId: z.number().int(),
  rewardId: z.string().min(1),
  name: z.string().min(1),
  minScore: z.number().int().nonnegative(),
  amount: z.string().min(1),
  enabled: z.boolean().optional(),
  adminId: z.string().min(1).optional(),
  adminAddress: z.string().min(1).optional(),
});
const processSchema = z.object({
  sessionId: z.string().min(1),
  chainId: z.number().int(),
});
const claimSchema = z.object({
  txHash: z.string().optional(),
});
const walletClaimSchema = z.object({
  wallet: z.string().min(1),
  chainId: z.number().int(),
  txHash: z.string().optional(),
});

export const rewardsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = listSchema.parse(request.query);
    const userId =
      query.userId ??
      (query.wallet && query.chainId
        ? (await resolveWalletUser(query.wallet, query.chainId)).userId
        : undefined);
    return service.list(userId, query.chainId);
  });

  app.get("/rules", async (request) => {
    const query = ruleQuerySchema.parse(request.query);
    return service.listRules(query.chainId);
  });

  app.put(
    "/rules",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = ruleSchema.parse(request.body);
      return economy.updateRewardRule(
        { ...body, enabled: body.enabled ?? true },
        body,
      );
    },
  );

  app.post("/process", { preHandler: authenticate }, async (request) => {
    const body = processSchema.parse(request.body);
    await assertOwnedGameSession(body.sessionId, request);
    return service.process(body);
  });

  app.post("/claim", { preHandler: authenticate }, async (request) => {
    const body = walletClaimSchema.parse(request.body);
    await resolveOwnedWallet(body.wallet, body.chainId, request);
    return service.claimByWallet(body.wallet, body.chainId, body.txHash);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Reward not found");
  });

  app.get(
    "/:id/claim-payload",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      await assertOwnedReward(id, request);
      return service.claimPayload(id);
    },
  );

  app.post(
    "/:id/approve",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const { id } = request.params as { id: string };
      return service.approve(id);
    },
  );

  app.post("/:id/claim", { preHandler: authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = claimSchema.parse(request.body);
    await assertOwnedReward(id, request);
    return service.claim(id, body.txHash);
  });
};
