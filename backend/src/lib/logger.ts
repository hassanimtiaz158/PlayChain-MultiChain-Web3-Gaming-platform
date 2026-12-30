import pino from "pino";
import { env } from "../config/env.js";

const e2eLogFile = process.env.E2E_SERVER_LOG;

export const logger = e2eLogFile
  ? pino(
      { level: env.NODE_ENV === "test" ? "silent" : "info" },
      pino.destination(e2eLogFile),
    )
  : pino({
      level: env.NODE_ENV === "test" ? "silent" : "info",
      ...(env.NODE_ENV === "development"
        ? {
            transport: {
              target: "pino-pretty",
              options: { colorize: true },
            },
          }
        : {}),
    });
