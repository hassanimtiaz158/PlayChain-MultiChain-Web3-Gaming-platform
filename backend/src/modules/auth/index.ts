import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { authenticate, currentUser } from "./middleware.js";
import { AuthService } from "./service.js";

const service = new AuthService();

const walletSchema = z.object({
  walletAddress: z.string().min(1),
  chainId: z.number().int(),
});

const verifySchema = walletSchema.extend({
  nonce: z.string().min(1),
  signature: z.string().min(1),
});

export const authModule: FastifyPluginAsync = async (app) => {
  app.get("/", async () => service.listSessions());

  app.post("/nonce", async (request) => {
    const body = walletSchema.parse(request.body);
    return service.createNonce(body.walletAddress, body.chainId);
  });

  app.post("/verify", async (request) => {
    const body = verifySchema.parse(request.body);
    const { user, session } = await service.verify(
      body.walletAddress,
      body.chainId,
      body.nonce,
      body.signature,
    );

    const token = app.jwt.sign({
      sub: user.id,
      sessionId: session.id,
      walletAddress: body.walletAddress,
      chainId: body.chainId,
    });

    return { token, user };
  });

  app.get("/me", { preHandler: authenticate }, async (request) => {
    return service.getUser(currentUser(request).sub);
  });

  app.post("/refresh", { preHandler: authenticate }, async (request) => {
    return { token: app.jwt.sign(currentUser(request)) };
  });

  app.post("/logout", { preHandler: authenticate }, async (request) => {
    await service.logout(currentUser(request).sessionId);
    return { success: true };
  });
};
