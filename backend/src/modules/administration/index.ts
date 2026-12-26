import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { PAYMENT_KINDS } from "../payments/catalog.js";
import { EconomyConfigService } from "./economy-config.js";
import { GameManagementService } from "./game-management.js";
import { AdministrationService } from "./service.js";
import { UserManagementService } from "./user-management.js";

const service = new AdministrationService();
const economy = new EconomyConfigService();
const users = new UserManagementService();
const games = new GameManagementService();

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

const usersQuerySchema = z.object({
  status: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
  chainId: z.coerce.number().int().optional(),
});
const activityQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
});
const userStatusSchema = z.object({
  status: z.enum(["active", "suspended", "disabled"]),
  ...actorFields,
});
const booleanQuery = z
  .union([
    z.boolean(),
    z.enum(["true", "false"]),
    z.literal("1"),
    z.literal("0"),
  ])
  .transform((value) => value === true || value === "true" || value === "1");
const sessionQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  suspicious: booleanQuery.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const scoreQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  gameSessionId: z.string().min(1).optional(),
  suspicious: booleanQuery.optional(),
  minScore: z.coerce.number().int().nonnegative().optional(),
  maxScore: z.coerce.number().int().nonnegative().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const suspiciousQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  gameSessionId: z.string().min(1).optional(),
  reviewed: booleanQuery.optional(),
  validated: booleanQuery.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const reviewSchema = z.object({
  note: z.string().max(1000).optional(),
  ...actorFields,
});
const configurationQuerySchema = z.object({
  approved: booleanQuery.optional(),
});
const configurationSchema = z.object({
  value: z.string().min(1),
  approved: z.boolean().optional(),
  ...actorFields,
});
const configurationApprovalSchema = z.object({
  approved: z.boolean(),
  ...actorFields,
});
const actorSchema = z.object(actorFields);

function paginationFrom(query: { page?: unknown; limit?: unknown }) {
  return query.page !== undefined || query.limit !== undefined
    ? paginationSchema.parse(query)
    : undefined;
}

export const administrationModule: FastifyPluginAsync = async (app) => {
  app.get("/users", async (request) => {
    const query = usersQuerySchema.parse(request.query);
    const raw = request.query as { page?: unknown; limit?: unknown };
    const pagination =
      raw.page !== undefined || raw.limit !== undefined
        ? paginationSchema.parse(raw)
        : undefined;
    return users.list(query, pagination);
  });

  app.get("/users/:id", async (request) => {
    const { id } = request.params as { id: string };
    return users.detail(id);
  });

  app.get("/users/:id/activity", async (request) => {
    const { id } = request.params as { id: string };
    const query = activityQuerySchema.parse(request.query);
    return users.activity(id, query.chainId);
  });

  app.patch("/users/:id/status", async (request) => {
    const { id } = request.params as { id: string };
    const body = userStatusSchema.parse(request.body);
    return users.updateStatus(id, body.status, body);
  });

  app.get("/game/sessions", async (request) => {
    const query = sessionQuerySchema.parse(request.query);
    return games.listSessions(
      query,
      paginationFrom(request.query as { page?: unknown; limit?: unknown }),
    );
  });

  app.get("/game/sessions/:id", async (request) => {
    const { id } = request.params as { id: string };
    return games.sessionDetail(id);
  });

  app.get("/game/scores", async (request) => {
    const query = scoreQuerySchema.parse(request.query);
    return games.listScores(
      query,
      paginationFrom(request.query as { page?: unknown; limit?: unknown }),
    );
  });

  app.get("/game/suspicious", async (request) => {
    const query = suspiciousQuerySchema.parse(request.query);
    return games.listSuspicious(
      query,
      paginationFrom(request.query as { page?: unknown; limit?: unknown }),
    );
  });

  app.post("/game/suspicious/:id/review", async (request) => {
    const { id } = request.params as { id: string };
    const body = reviewSchema.parse(request.body ?? {});
    return games.reviewSuspicious(id, { note: body.note }, body);
  });

  app.get("/game/configurations", async (request) => {
    const query = configurationQuerySchema.parse(request.query);
    return games.listConfigurations(query);
  });

  app.get("/game/configurations/:key", async (request) => {
    const { key } = request.params as { key: string };
    return games.getConfiguration(key);
  });

  app.put("/game/configurations/:key", async (request) => {
    const { key } = request.params as { key: string };
    const body = configurationSchema.parse(request.body);
    return games.upsertConfiguration({ ...body, key }, body);
  });

  app.post("/game/configurations/:key/approve", async (request) => {
    const { key } = request.params as { key: string };
    const body = configurationApprovalSchema.parse(request.body);
    return games.setConfigurationApproval(key, body.approved, body);
  });

  app.delete("/game/configurations/:key", async (request) => {
    const { key } = request.params as { key: string };
    const body = actorSchema.parse(request.body ?? {});
    return games.deleteConfiguration(key, body);
  });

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
