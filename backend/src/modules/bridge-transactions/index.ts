import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AppError, NotFoundError } from "../../lib/errors.js";
import { prisma } from "../../lib/prisma.js";
import { adminGuard } from "../administration/security.js";
import { authenticate } from "../auth/middleware.js";
import {
  assertAuthenticatedUser,
  assertOwnedBridgeTransaction,
  requireFound,
} from "../helpers.js";
import { BridgeTransactionService } from "./service.js";

const service = new BridgeTransactionService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
  walletAddress: z.string().min(1).optional(),
  route: z.string().min(1),
  amount: z.string().min(1),
  chainId: z.number().int().optional(),
  sourceTx: z.string().min(1).optional(),
  destTx: z.string().min(1).optional(),
});
const querySchema = z.object({
  route: z.string().min(1),
  amount: z.string().min(1),
});
const transitionSchema = z.object({
  status: z.string().min(1),
  sourceTx: z.string().optional(),
  destTx: z.string().optional(),
  error: z.string().optional(),
});
const failSchema = z.object({ error: z.string().min(1) });
const retrySchema = z.object({
  stage: z.enum(["source", "message", "destination"]),
});
const refundSchema = z.object({ reason: z.string().min(1) });
const reconcileSchema = z.object({
  sourceTx: z.string().optional(),
  destTx: z.string().optional(),
  onChainStatus: z.string().min(1),
});

export const bridgeTransactionsModule: FastifyPluginAsync = async (app) => {
  app.get("/routes", async () => service.routes());
  app.get("/quote", async (request) => {
    const query = querySchema.parse(request.query);
    return service.quote(query.route, query.amount);
  });
  app.get("/", async () => service.list());
  app.get("/history", async () => service.list());

  app.post("/", { preHandler: authenticate }, async (request) => {
    const body = createSchema.parse(request.body);
    const walletAddress = body.wallet ?? body.walletAddress;
    let userId = body.userId;
    if (userId) assertAuthenticatedUser(userId, request);
    if (!userId && walletAddress) {
      const wallet = await prisma.wallet.findFirst({
        where: {
          address: walletAddress,
          ...(body.chainId ? { chainId: body.chainId } : {}),
        },
      });
      if (!wallet) throw new NotFoundError("Wallet is not registered");
      userId = wallet.userId;
      assertAuthenticatedUser(userId, request);
    }
    if (!userId) {
      throw new AppError(400, "USER_REQUIRED", "A user or wallet is required");
    }
    return service.create({
      userId,
      route: body.route,
      amount: body.amount,
      chainId: body.chainId,
      sourceTx: body.sourceTx,
      destTx: body.destTx,
    });
  });

  app.post(
    "/:id/fail",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = failSchema.parse(request.body);
      return service.fail(id, body.error);
    },
  );

  app.post("/:id/retry", { preHandler: authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = retrySchema.parse(request.body);
    await assertOwnedBridgeTransaction(id, request);
    return service.retry(id, body.stage);
  });

  app.post("/:id/refund", { preHandler: authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = refundSchema.parse(request.body);
    await assertOwnedBridgeTransaction(id, request);
    return service.requestRefund(id, body.reason);
  });

  app.post(
    "/:id/refund/complete",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const { id } = request.params as { id: string };
      return service.completeRefund(id);
    },
  );

  app.post(
    "/:id/delay",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const { id } = request.params as { id: string };
      return service.markDelayed(id);
    },
  );

  app.post(
    "/:id/reconcile",
    { preHandler: adminGuard("transactions.monitor") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = reconcileSchema.parse(request.body);
      return service.reconcile(id, body);
    },
  );

  app.patch("/:id/status", { preHandler: authenticate }, async (request) => {
    const { id } = request.params as { id: string };
    const body = transitionSchema.parse(request.body);
    await assertOwnedBridgeTransaction(id, request);
    return service.transition(id, body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(
      await service.findById(id),
      "Bridge transaction not found",
    );
  });
};
