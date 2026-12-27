import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { paginationSchema } from "../../lib/pagination.js";
import { adminGuard } from "../administration/security.js";
import { requireFound } from "../helpers.js";
import { UserService } from "./service.js";

const service = new UserService();
const createSchema = z.object({ status: z.string().optional() });
const updateSchema = z.object({ status: z.string().min(1) });

export const usersModule: FastifyPluginAsync = async (app) => {
  app.get("/", async (request) => {
    const query = request.query as { page?: unknown; limit?: unknown };
    const pagination =
      query.page !== undefined || query.limit !== undefined
        ? paginationSchema.parse(query)
        : undefined;
    return service.list(pagination);
  });

  app.post("/", { preHandler: adminGuard("users.write") }, async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "User not found");
  });

  app.patch(
    "/:id",
    { preHandler: adminGuard("users.write") },
    async (request) => {
      const { id } = request.params as { id: string };
      const body = updateSchema.parse(request.body);
      return service.update(id, body.status);
    },
  );
};
