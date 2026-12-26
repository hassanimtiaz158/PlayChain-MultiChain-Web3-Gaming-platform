import type { FastifyInstance } from "fastify";
import {
  administrationModule,
  authModule,
  boostsModule,
  bridgeTransactionsModule,
  gameEventsModule,
  gameSessionsModule,
  indexingModule,
  leaderboardsModule,
  networksModule,
  paymentsModule,
  purchasesModule,
  rewardsModule,
  scoresModule,
  tokenTransactionsModule,
  transactionHistoryModule,
  upgradesModule,
  usersModule,
  walletsModule,
} from "../modules/index.js";

export async function registerRoutes(app: FastifyInstance): Promise<void> {
  app.get("/", async () => ({
    name: "PlayChain API",
    version: "1.0.0",
    docs: "/docs",
  }));

  app.get("/health", async () => ({
    status: "ok",
    uptime: process.uptime(),
  }));

  await app.register(authModule, { prefix: "/api/v1/auth" });
  await app.register(usersModule, { prefix: "/api/v1/users" });
  await app.register(walletsModule, { prefix: "/api/v1/wallets" });
  await app.register(networksModule, { prefix: "/api/v1/networks" });
  await app.register(gameSessionsModule, { prefix: "/api/v1/game" });
  await app.register(gameEventsModule, { prefix: "/api/v1/game/events" });
  await app.register(scoresModule, { prefix: "/api/v1/scores" });
  await app.register(leaderboardsModule, { prefix: "/api/v1/leaderboard" });
  await app.register(tokenTransactionsModule, { prefix: "/api/v1/token" });
  await app.register(tokenTransactionsModule, {
    prefix: "/api/v1/transactions",
  });
  await app.register(rewardsModule, { prefix: "/api/v1/rewards" });
  await app.register(purchasesModule, { prefix: "/api/v1/purchases" });
  await app.register(upgradesModule, { prefix: "/api/v1/upgrades" });
  await app.register(upgradesModule, { prefix: "/api/v1/config/upgrades" });
  await app.register(boostsModule, { prefix: "/api/v1/boosts" });
  await app.register(paymentsModule, { prefix: "/api/v1/payments" });
  await app.register(bridgeTransactionsModule, { prefix: "/api/v1/bridge" });
  await app.register(administrationModule, { prefix: "/api/v1/admin" });
  await app.register(indexingModule, { prefix: "/api/v1/indexing" });
  await app.register(transactionHistoryModule, { prefix: "/api/v1/history" });
  await app.register(transactionHistoryModule, {
    prefix: "/api/v1/transactions/history",
  });
}
