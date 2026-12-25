import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { PAYMENT_KINDS } from "../payments/catalog.js";
import { EconomyConfigService } from "./economy-config.js";
import { AdministrationService } from "./service.js";

const service = new AdministrationService();
const economy = new EconomyConfigService();

const actorFields = {
  adminId: z.string().min(1).optional(),
  adminAddress: z.string().min(1).optional(),
};
const priceSchema = z.object({
  chainId: z.number().int(),
  kind: z.enum(PAYMENT_KINDS),
  itemId: z.string().min(1),
  price: z.union([z.number().nonnegative(), z.string().min(1)]),
  bonus: z.number().int().nonnegative().nullable().optional(),
  enabled: z.boolean().optional(),
  ...actorFields,
});
const rewardRuleSchema = z.object({
  chainId: z.number().int(),
  rewardId: z.string().min(1),
  name: z.string().min(1),
  minScore: z.number().int().nonnegative(),
  amount: z.string().min(1),
  enabled: z.boolean().optional(),
  ...actorFields,
});
const upgradeSchema = z.object({
  chainId: z.number().int(),
  upgradeId: z.string().min(1),
  name: z.string().min(1),
  price: z.string().min(1),
  maxLevel: z.number().int().positive(),
  minTokenBalance: z.string().min(1).default("0"),
  enabled: z.boolean().optional(),
  ...actorFields,
});
const boostSchema = z.object({
  chainId: z.number().int(),
  boostType: z.string().min(1),
  name: z.string().min(1),
  price: z.string().min(1),
  value: z.string().min(1),
  durationSeconds: z.number().int().positive(),
  minTokenBalance: z.string().min(1).default("0"),
  enabled: z.boolean().optional(),
  ...actorFields,
});

export const administrationModule: FastifyPluginAsync = async (app) => {
  app.get("/users", async () => service.users());
  app.get("/transactions", async () => service.transactions());
  app.get("/audit-logs", async (request) => {
    const query = z
      .object({ action: z.string().min(1).optional() })
      .parse(request.query);
    return economy.listAuditLogs(query.action);
  });

  app.get("/economy", async (request) => {
    const query = z
      .object({ chainId: z.coerce.number().int().optional() })
      .parse(request.query);
    return economy.snapshot(query.chainId);
  });

  app.put("/economy/prices", async (request) => {
    const body = priceSchema.parse(request.body);
    return economy.updatePrice(body, body);
  });

  app.put("/economy/reward-rules", async (request) => {
    const body = rewardRuleSchema.parse(request.body);
    return economy.updateRewardRule(body, body);
  });

  app.put("/economy/upgrades", async (request) => {
    const body = upgradeSchema.parse(request.body);
    return economy.updateUpgradeConfig(body, body);
  });

  app.put("/economy/boosts", async (request) => {
    const body = boostSchema.parse(request.body);
    return economy.updateBoostConfig(body, body);
  });
};
