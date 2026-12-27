import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { env } from "../../config/env.js";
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

const AUTH_RATE_LIMIT = {
  rateLimit: { max: 20, timeWindow: "1 minute" },
};

export const authModule: FastifyPluginAsync = async (app) => {
  app.post("/nonce", { config: AUTH_RATE_LIMIT }, async (request) => {
    const body = walletSchema.parse(request.body);
    return service.createNonce(body.walletAddress, body.chainId);
  });

  app.post("/verify", { config: AUTH_RATE_LIMIT }, async (request) => {
    const body = verifySchema.parse(request.body);
    const { user, session } = await service.verify(
      body.walletAddress,
      body.chainId,
      body.nonce,
      body.signature,
    );

    const token = app.jwt.sign(
      {
        sub: user.id,
        sessionId: session.id,
        walletAddress: body.walletAddress,
        chainId: body.chainId,
      },
      { expiresIn: env.AUTH_SESSION_TTL_SECONDS },
    );

    return { token, user };
  });

  app.get("/me", { preHandler: authenticate }, async (request) => {
    return service.getUser(currentUser(request).sub);
  });

  app.post("/refresh", { preHandler: authenticate }, async (request) => {
    const payload = currentUser(request);
    return {
      token: app.jwt.sign(
        {
          sub: payload.sub,
          sessionId: payload.sessionId,
          walletAddress: payload.walletAddress,
          chainId: payload.chainId,
        },
        { expiresIn: env.AUTH_SESSION_TTL_SECONDS },
      ),
    };
  });

  app.post("/logout", { preHandler: authenticate }, async (request) => {
    await service.logout(currentUser(request).sessionId);
    return { success: true };
  });
};
