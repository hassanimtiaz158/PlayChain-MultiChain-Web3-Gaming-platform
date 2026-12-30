import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import jwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import Fastify, { type FastifyError } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
} from "fastify-type-provider-zod";
import { ZodError } from "zod";
import { env } from "./config/env.js";
import { AppError, NotFoundError } from "./lib/errors.js";
import { logger } from "./lib/logger.js";
import { registerRoutes } from "./routes/index.js";

export async function buildApp() {
  const app = Fastify({
    logger: false,
    routerOptions: { ignoreTrailingSlash: true },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Some admin/indexing responses carry viem bigint values; normalize them to
  // decimal strings before Fastify JSON serialization instead of failing 500.
  app.addHook("preSerialization", async (_request, _reply, payload) =>
    JSON.parse(
      JSON.stringify(payload, (_key, value) =>
        typeof value === "bigint" ? value.toString() : value,
      ),
    ),
  );

  await app.register(helmet);
  await app.register(cors, { origin: env.CORS_ORIGIN });
  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute",
    errorResponseBuilder: (_request, context) =>
      new AppError(
        429,
        "RATE_LIMIT_EXCEEDED",
        `Too many requests, retry in ${context.after}`,
      ),
  });
  await app.register(jwt, { secret: env.JWT_SECRET });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "PlayChain API",
        version: "1.0.0",
        description: "Backend API for the PlayChain multichain Web3 game",
      },
      servers: [{ url: `http://${env.HOST}:${env.PORT}` }],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: "/docs" });

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error instanceof AppError) {
      reply.code(error.statusCode).send({
        error: error.code,
        message: error.message,
      });
      return;
    }

    if (error instanceof ZodError) {
      reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Invalid request",
        details: error.issues,
      });
      return;
    }

    if (
      typeof error.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 500
    ) {
      const code =
        error.statusCode === 400
          ? "BAD_REQUEST"
          : error.statusCode === 413
            ? "PAYLOAD_TOO_LARGE"
            : error.statusCode === 415
              ? "UNSUPPORTED_MEDIA_TYPE"
              : error.statusCode === 429
                ? "RATE_LIMIT_EXCEEDED"
                : "CLIENT_ERROR";
      reply.code(error.statusCode).send({
        error: code,
        message:
          error.statusCode === 400
            ? error.message
            : "Request could not be processed",
      });
      return;
    }

    logger.error({ err: error }, "Unhandled backend error");
    reply.code(500).send({
      error: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    const error = new NotFoundError("Route not found");
    reply.code(error.statusCode).send({
      error: error.code,
      message: error.message,
    });
  });

  await registerRoutes(app);

  return app;
}
