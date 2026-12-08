import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./lib/logger.js";

async function start(): Promise<void> {
  try {
    const app = await buildApp();
    await app.listen({ host: env.HOST, port: env.PORT });
    logger.info(
      `PlayChain API listening on http://${env.HOST}:${env.PORT} (docs: /docs)`,
    );
  } catch (error) {
    logger.error({ err: error }, "Failed to start PlayChain API");
    process.exit(1);
  }
}

void start();
