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

  await app.register(helmet);
  await app.register(cors, { origin: env.CORS_ORIGIN });
  await app.register(rateLimit, { max: 100, timeWindow: "1 minute" });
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

    if (error.statusCode === 400) {
      reply.code(400).send({
        error: "BAD_REQUEST",
        message: error.message,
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
