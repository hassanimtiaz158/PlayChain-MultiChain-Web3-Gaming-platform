import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireFound } from "../helpers.js";
import { UserService } from "./service.js";

const service = new UserService();
const createSchema = z.object({ status: z.string().optional() });
const updateSchema = z.object({ status: z.string().min(1) });

export const usersModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    return requireFound(await service.findById(id), "User not found");
  });

  app.patch("/:id", async (request) => {
    const { id } = request.params as { id: string };
    const body = updateSchema.parse(request.body);
    return service.update(id, body.status);
  });
};
