import type { FastifyPluginAsync } from "fastify";
import { AdministrationService } from "./service.js";

const service = new AdministrationService();

export const administrationModule: FastifyPluginAsync = async (app) => {
  app.get("/users", async () => service.users());
  app.get("/transactions", async () => service.transactions());
  app.get("/audit-logs", async () => service.auditLogs());
};
