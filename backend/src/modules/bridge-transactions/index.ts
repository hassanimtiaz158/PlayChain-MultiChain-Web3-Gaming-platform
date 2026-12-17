import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { BridgeTransactionService } from "./service.js";

const service = new BridgeTransactionService();
const createSchema = z.object({
  userId: z.string().min(1),
  route: z.string().min(1),
  amount: z.string().min(1),
  chainId: z.number().int().optional(),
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

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.post("/:id/fail", async (request) => {
    const { id } = request.params as { id: string };
    const body = failSchema.parse(request.body);
    return service.fail(id, body.error);
  });

  app.post("/:id/retry", async (request) => {
    const { id } = request.params as { id: string };
    const body = retrySchema.parse(request.body);
    return service.retry(id, body.stage);
  });

  app.post("/:id/refund", async (request) => {
    const { id } = request.params as { id: string };
    const body = refundSchema.parse(request.body);
    return service.requestRefund(id, body.reason);
  });

  app.post("/:id/refund/complete", async (request) => {
    const { id } = request.params as { id: string };
    return service.completeRefund(id);
  });

  app.post("/:id/delay", async (request) => {
    const { id } = request.params as { id: string };
    return service.markDelayed(id);
  });

  app.post("/:id/reconcile", async (request) => {
    const { id } = request.params as { id: string };
    const body = reconcileSchema.parse(request.body);
    return service.reconcile(id, body);
  });

  app.patch("/:id/status", async (request) => {
    const { id } = request.params as { id: string };
    const body = transitionSchema.parse(request.body);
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
