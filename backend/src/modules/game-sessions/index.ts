import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { authenticate } from "../auth/middleware.js";
import { getChainConfig } from "../../blockchain/config.js";
import { EconomyConfigService } from "../administration/economy-config.js";
import {
  assertAuthenticatedUser,
  assertOwnedGameSession,
  resolveOwnedWallet,
} from "../helpers.js";
import { GAMEPLAY_CHAIN_IDS } from "../payments/catalog.js";
import { GameSessionService } from "./service.js";

const service = new GameSessionService();
const economy = new EconomyConfigService();
const createSchema = z.object({
  userId: z.string().min(1).optional(),
  walletAddress: z.string().min(1).optional(),
  chainId: z.number().int(),
  playGameData: z.unknown().optional(),
});
const boostSchema = z.object({
  wallet: z.string().min(1),
  chainId: z.coerce.number().int(),
});
const progressQuerySchema = z.object({
  wallet: z.string().min(1),
  chainId: z.coerce.number().int(),
});
const progressSchema = z.object({
  level: z.number().int().nonnegative().optional(),
  energy: z.number().int().nonnegative().optional(),
});
const configQuerySchema = z.object({
  chainId: z.coerce.number().int(),
});

export const gameSessionsModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.get("/config", async (request) => {
    const { chainId } = configQuerySchema.parse(request.query);
    if (!GAMEPLAY_CHAIN_IDS.includes(chainId)) {
      return { chainId, supported: false };
    }
    const chain = getChainConfig(chainId);
    const catalog = await economy.snapshot(chainId);
    return {
      supported: true,
      network: chain
        ? {
            chainId: chain.id,
            name: chain.name,
            tokenAddress: chain.tokenAddress,
            explorer: chain.explorer,
          }
        : null,
      ...catalog,
    };
  });

  app.get("/progress", async (request) => {
    const query = progressQuerySchema.parse(request.query);
    return service.getProgressByWallet(query.wallet, query.chainId);
  });

  app.get("/boost", async (request) => {
    const query = boostSchema.parse(request.query);
    return service.boost(query.wallet, query.chainId);
  });

  app.get("/boost/guest", async () => service.guestBoost());

  app.post("/sessions", { preHandler: authenticate }, async (request) => {
    const body = createSchema.parse(request.body);
    if (body.userId) assertAuthenticatedUser(body.userId, request);
    if (body.walletAddress) {
      const wallet = await resolveOwnedWallet(
        body.walletAddress,
        body.chainId,
        request,
      );
      return service.create({ ...body, userId: wallet.userId });
    }
    return service.create(body);
  });

  app.get("/sessions/:id", async (request) => {
    const { id } = request.params as { id: string };
    return service.findById(id);
  });

  app.get("/sessions/:id/status", async (request) => {
    const { id } = request.params as { id: string };
    const session = await service.findById(id);
    return { id: session.id, status: session.status, chainId: session.chainId };
  });

  app.post(
    "/sessions/:id/start",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      await assertOwnedGameSession(id, request);
      return service.start(id);
    },
  );

  app.get("/sessions/:id/progress", async (request) => {
    const { id } = request.params as { id: string };
    return service.getProgressBySession(id);
  });

  app.post(
    "/sessions/:id/progress",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = progressSchema.parse(request.body);
      await assertOwnedGameSession(id, request);
      return service.saveProgress(id, body);
    },
  );

  app.post(
    "/sessions/:id/end",
    { preHandler: authenticate },
    async (request) => {
      const { id } = request.params as { id: string };
      await assertOwnedGameSession(id, request);
      return service.end(id);
    },
  );
};
