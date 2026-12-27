import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../../config/env.js";
import { paginationSchema } from "../../lib/pagination.js";
import { TransactionHistoryService } from "../../blockchain/transaction-history.js";
import { PAYMENT_KINDS } from "../payments/catalog.js";
import { AdminApprovalService, APPROVAL_DECISIONS } from "./approvals.js";
import { EconomyConfigService } from "./economy-config.js";
import { GameManagementService } from "./game-management.js";
import {
  adminGuard,
  adminPermissions,
  AdminAuthService,
  AdminSecurityService,
  authenticateAdmin,
  currentAdminActor,
} from "./security.js";
import { TransactionManagementService } from "./transactions.js";
import { UserManagementService } from "./user-management.js";

const economy = new EconomyConfigService();
const users = new UserManagementService();
const games = new GameManagementService();
const adminAuth = new AdminAuthService();
const security = new AdminSecurityService();
const approvals = new AdminApprovalService();
const transactions = new TransactionManagementService();
const transactionHistory = new TransactionHistoryService();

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

const auditLogQuerySchema = z.object({
  action: z.string().min(1).optional(),
  adminId: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const adminSessionQuerySchema = z.object({
  adminId: z.string().min(1).optional(),
  active: booleanQuery.optional(),
});
const adminRoleSchema = z.object({
  role: z.string().min(1),
});

const tokenTransactionQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  txHash: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const rewardQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  gameSessionId: z.string().min(1).optional(),
  rewardId: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  txHash: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const purchaseQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  packageId: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const bridgeQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  sourceChainId: z.coerce.number().int().optional(),
  destinationChainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  route: z.string().min(1).optional(),
  status: z.string().min(1).optional(),
  delayed: booleanQuery.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const failedQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
});
const healthQuerySchema = z.object({
  chainId: z.coerce.number().int().optional(),
  userId: z.string().min(1).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const monitorSchema = z.object({
  chainId: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
  confirmations: z.coerce.number().int().nonnegative().optional(),
});
const approvalQuerySchema = z.object({
  status: z.string().min(1).optional(),
  operation: z.string().min(1).optional(),
});
const approvalCreateSchema = z.object({
  operation: z.string().min(1).max(120),
  payload: z.unknown().optional(),
  requiredApprovals: z.number().int().min(2).max(10).optional(),
});
const approvalVoteSchema = z.object({
  decision: z.enum(APPROVAL_DECISIONS),
  note: z.string().max(1000).optional(),
});
const approvalExecuteSchema = z.object({
  txHash: z.string().min(1),
});

function paginationFrom(query: { page?: unknown; limit?: unknown }) {
  return query.page !== undefined || query.limit !== undefined
    ? paginationSchema.parse(query)
    : undefined;
}

export const administrationModule: FastifyPluginAsync = async (app) => {
  const authRateLimit = {
    rateLimit: { max: 20, timeWindow: "1 minute" },
  };

  // Administrator authentication: challenge, verify, profile and logout.
  app.post("/auth/nonce", { config: authRateLimit }, async (request) => {
    const body = z.object({ address: z.string().min(1) }).parse(request.body);
    return adminAuth.createChallenge(body.address);
  });

  app.post("/auth/verify", { config: authRateLimit }, async (request) => {
    const body = z
      .object({
        address: z.string().min(1),
        nonce: z.string().min(1),
        signature: z.string().min(1),
      })
      .parse(request.body);
    const { admin, session } = await adminAuth.verify(body);
    const token = app.jwt.sign(
      {
        type: "admin",
        adminId: admin.id,
        address: admin.address,
        role: admin.role,
        sessionId: session.id,
      },
      { expiresIn: env.ADMIN_SESSION_TTL_SECONDS },
    );
    return {
      token,
      admin: {
        id: admin.id,
        address: admin.address,
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
      expiresAt: session.expiresAt,
    };
  });

  app.get("/auth/me", { preHandler: authenticateAdmin }, async (request) => {
    const context = request.adminContext!;
    return {
      ...(await adminAuth.me(context.admin.id)),
      sessionId: context.sessionId,
      permissions: adminPermissions(context.admin.role),
    };
  });

  app.post(
    "/auth/logout",
    { preHandler: authenticateAdmin },
    async (request) => {
      const context = request.adminContext!;
      return adminAuth.logout(context.admin.id, context.sessionId);
    },
  );

  // Role and session administration.
  app.get(
    "/security/admins",
    { preHandler: adminGuard("admin.read") },
    async () => security.listAdmins(),
  );

  app.patch(
    "/security/admins/:id/role",
    { preHandler: adminGuard("admins.manage") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = adminRoleSchema.parse(request.body);
      return security.updateRole(id, body.role, currentAdminActor(request));
    },
  );

  app.get(
    "/security/sessions",
    { preHandler: adminGuard("admins.manage") },
    async (request) => {
      const query = adminSessionQuerySchema.parse(request.query);
      return security.listSessions(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.post(
    "/security/sessions/:id/revoke",
    { preHandler: adminGuard("admins.manage") },
    async (request) => {
      const { id } = request.params as { id: string };
      return security.revokeSession(id, currentAdminActor(request));
    },
  );

  // Multisignature approvals for sensitive on-chain administrative operations.
  app.get(
    "/approvals",
    { preHandler: adminGuard("approvals.read") },
    async (request) => {
      const query = approvalQuerySchema.parse(request.query);
      return approvals.listRequests(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/approvals/:id",
    { preHandler: adminGuard("approvals.read") },
    async (request) => {
      const { id } = request.params as { id: string };
      return approvals.findRequest(id);
    },
  );

  app.post(
    "/approvals",
    { preHandler: adminGuard("approvals.create") },
    async (request) => {
      const body = approvalCreateSchema.parse(request.body);
      return approvals.createRequest(
        {
          operation: body.operation,
          payload: body.payload ?? {},
          requiredApprovals: body.requiredApprovals,
        },
        currentAdminActor(request),
      );
    },
  );

  app.post(
    "/approvals/:id/votes",
    { preHandler: adminGuard("approvals.approve") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = approvalVoteSchema.parse(request.body);
      return approvals.vote(id, body, currentAdminActor(request));
    },
  );

  app.post(
    "/approvals/:id/execute",
    { preHandler: adminGuard("approvals.execute") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = approvalExecuteSchema.parse(request.body);
      return approvals.executeRequest(id, body, currentAdminActor(request));
    },
  );

  // User management.
  app.get(
    "/users",
    { preHandler: adminGuard("users.read") },
    async (request) => {
      const query = usersQuerySchema.parse(request.query);
      const raw = request.query as { page?: unknown; limit?: unknown };
      const pagination =
        raw.page !== undefined || raw.limit !== undefined
          ? paginationSchema.parse(raw)
          : undefined;
      return users.list(query, pagination);
    },
  );

  app.get(
    "/users/:id",
    { preHandler: adminGuard("users.read") },
    async (request) => {
      const { id } = request.params as { id: string };
      return users.detail(id);
    },
  );

  app.get(
    "/users/:id/activity",
    { preHandler: adminGuard("users.read") },
    async (request) => {
      const { id } = request.params as { id: string };
      const query = activityQuerySchema.parse(request.query);
      return users.activity(id, query.chainId);
    },
  );

  app.patch(
    "/users/:id/status",
    { preHandler: adminGuard("users.write") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = userStatusSchema.parse(request.body);
      return users.updateStatus(id, body.status, currentAdminActor(request));
    },
  );

  // Game management.
  app.get(
    "/game/sessions",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const query = sessionQuerySchema.parse(request.query);
      return games.listSessions(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/game/sessions/:id",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const { id } = request.params as { id: string };
      return games.sessionDetail(id);
    },
  );

  app.get(
    "/game/scores",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const query = scoreQuerySchema.parse(request.query);
      return games.listScores(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/game/suspicious",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const query = suspiciousQuerySchema.parse(request.query);
      return games.listSuspicious(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.post(
    "/game/suspicious/:id/review",
    { preHandler: adminGuard("game.write") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = reviewSchema.parse(request.body ?? {});
      return games.reviewSuspicious(
        id,
        { note: body.note },
        currentAdminActor(request),
      );
    },
  );

  app.get(
    "/game/configurations",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const query = configurationQuerySchema.parse(request.query);
      return games.listConfigurations(query);
    },
  );

  app.get(
    "/game/configurations/:key",
    { preHandler: adminGuard("game.read") },
    async (request) => {
      const { key } = request.params as { key: string };
      return games.getConfiguration(key);
    },
  );

  app.put(
    "/game/configurations/:key",
    { preHandler: adminGuard("game.write") },
    async (request) => {
      const { key } = request.params as { key: string };
      const body = configurationSchema.parse(request.body);
      return games.upsertConfiguration(
        { key, value: body.value, approved: body.approved },
        currentAdminActor(request),
      );
    },
  );

  app.post(
    "/game/configurations/:key/approve",
    { preHandler: adminGuard("game.write") },
    async (request) => {
      const { key } = request.params as { key: string };
      const body = configurationApprovalSchema.parse(request.body);
      return games.setConfigurationApproval(
        key,
        body.approved,
        currentAdminActor(request),
      );
    },
  );

  app.delete(
    "/game/configurations/:key",
    { preHandler: adminGuard("game.write") },
    async (request) => {
      const { key } = request.params as { key: string };
      return games.deleteConfiguration(key, currentAdminActor(request));
    },
  );

  // Transaction management and monitoring.
  app.get(
    "/transactions",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = tokenTransactionQuerySchema.parse(request.query);
      return transactions.listTokenTransactions(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/transactions/token",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = tokenTransactionQuerySchema.parse(request.query);
      return transactions.listTokenTransactions(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/transactions/rewards",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = rewardQuerySchema.parse(request.query);
      return transactions.listRewards(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/transactions/purchases",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = purchaseQuerySchema.parse(request.query);
      return transactions.listPurchases(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/transactions/bridge",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = bridgeQuerySchema.parse(request.query);
      return transactions.listBridgeTransactions(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/transactions/failed",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = failedQuerySchema.parse(request.query);
      return transactions.monitorFailedTransactions(query);
    },
  );

  app.get(
    "/transactions/health",
    { preHandler: adminGuard("transactions.read") },
    async (request) => {
      const query = healthQuerySchema.parse(request.query);
      return transactions.health(query);
    },
  );

  app.post(
    "/transactions/monitor",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const body = monitorSchema.parse(request.body ?? {});
      return transactionHistory.monitorPending(body);
    },
  );

  // Audit logs and economy configuration.
  app.get(
    "/audit-logs",
    { preHandler: adminGuard("audit.read") },
    async (request) => {
      const query = auditLogQuerySchema.parse(request.query);
      return security.listAuditLogs(
        query,
        paginationFrom(request.query as { page?: unknown; limit?: unknown }),
      );
    },
  );

  app.get(
    "/economy",
    { preHandler: adminGuard("economy.read") },
    async (request) => {
      const query = z
        .object({ chainId: z.coerce.number().int().optional() })
        .parse(request.query);
      return economy.snapshot(query.chainId);
    },
  );

  app.put(
    "/economy/prices",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = priceSchema.parse(request.body);
      return economy.updatePrice(body, currentAdminActor(request));
    },
  );

  app.put(
    "/economy/reward-rules",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = rewardRuleSchema.parse(request.body);
      return economy.updateRewardRule(body, currentAdminActor(request));
    },
  );

  app.put(
    "/economy/upgrades",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = upgradeSchema.parse(request.body);
      return economy.updateUpgradeConfig(body, currentAdminActor(request));
    },
  );

  app.put(
    "/economy/boosts",
    { preHandler: adminGuard("economy.write") },
    async (request) => {
      const body = boostSchema.parse(request.body);
      return economy.updateBoostConfig(body, currentAdminActor(request));
    },
  );
};
