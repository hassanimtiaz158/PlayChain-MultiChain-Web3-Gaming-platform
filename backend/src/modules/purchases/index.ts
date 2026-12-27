import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { AppError } from "../../lib/errors.js";
import { authenticate } from "../auth/middleware.js";
import {
  assertAuthenticatedUser,
  requireFound,
  resolveOwnedWallet,
} from "../helpers.js";
import { PurchaseService } from "./service.js";

const service = new PurchaseService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  wallet: z.string().min(1).optional(),
  chainId: z.number().int(),
  packageId: z.string().min(1),
  amount: z.string().min(1),
});
const listSchema = z.object({
  userId: z.string().optional(),
  chainId: z.coerce.number().int().optional(),
});

export const purchasesModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = listSchema.parse(request.query);
    return service.list(query.userId, query.chainId);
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
      packageId: body.packageId,
      amount: body.amount,
    });
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "Purchase not found");
  });
};
