import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { NotFoundError } from "../../lib/errors.js";
import { UserService } from "./service.js";

const service = new UserService();
const createSchema = z.object({ status: z.string().optional() });

export const usersModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.list());

  app.post("/", async (request) => {
    const body = createSchema.parse(request.body);
    return service.create(body);
  });

  app.get("/:id", async (request) => {
    const { id } = request.params as { id: string };
    const user = await service.findById(id);
    if (!user) throw new NotFoundError("User not found");
    return user;
  });
};
