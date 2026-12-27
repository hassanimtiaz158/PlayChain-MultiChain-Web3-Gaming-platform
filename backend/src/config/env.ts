import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().positive().default(3001),

  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      "postgresql://postgres:postgres@localhost:5432/playchain?schema=public",
    ),

  JWT_SECRET: z.string().min(1).default("dev-only-jwt-secret"),
  SESSION_SECRET: z.string().min(1).default("dev-only-session-secret"),
  AUTH_NONCE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  ADMIN_NONCE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  ADMIN_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(1800),

  REDIS_URL: z.string().default("redis://localhost:6379"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),

  ETHEREUM_RPC_URL: z.string().default("https://ethereum-rpc.publicnode.com"),
  BSC_RPC_URL: z.string().default("https://bsc.drpc.org"),
  GATELAYER_RPC_URL: z
    .string()
    .default("https://gatelayer-mainnet.gatenode.cc"),

  WHITE_TOKEN_ETHEREUM_ADDRESS: z.string().default(""),
  WHITE_TOKEN_BSC_ADDRESS: z.string().default(""),
  GATELAYER_ORIGINAL_TOKEN_ADDRESS: z.string().default(""),
  GAME_PAYMENT_ETHEREUM_ADDRESS: z.string().default(""),
  GAME_PAYMENT_BSC_ADDRESS: z.string().default(""),

  GATELAYER_ADAPTER_ADDRESS: z.string().default(""),
  ETHEREUM_ADAPTER_ADDRESS: z.string().default(""),
  BSC_ADAPTER_ADDRESS: z.string().default(""),
  BRIDGE_REQUIRED_DVNS: z.coerce.number().int().min(2).default(2),
  BRIDGE_CONFIRMATIONS: z.coerce.number().int().min(15).default(15),
  TRANSACTION_CONFIRMATIONS: z.coerce.number().int().nonnegative().default(12),
});

export const env = envSchema.parse(process.env);

if (env.NODE_ENV === "production") {
  const insecureSecrets = new Set([
    "dev-only-jwt-secret",
    "dev-only-session-secret",
    "replace-me",
  ]);
  for (const [key, value] of [
    ["JWT_SECRET", env.JWT_SECRET],
    ["SESSION_SECRET", env.SESSION_SECRET],
  ] as const) {
    if (insecureSecrets.has(value) || value.length < 32) {
      throw new Error(
        `${key} must be a strong non-default value before production deployment`,
      );
    }
  }

  if (
    !/^postgres(?:ql)?:\/\//i.test(env.DATABASE_URL) ||
    /(?:^|@)(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/|$)/i.test(
      env.DATABASE_URL,
    ) ||
    /USER:PASSWORD|STAGING_HOST|CHANGE_ME/i.test(env.DATABASE_URL)
  ) {
    throw new Error(
      "DATABASE_URL must point to an explicit production database before production deployment",
    );
  }

  if (
    env.CORS_ORIGIN === "*" ||
    /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/i.test(env.CORS_ORIGIN)
  ) {
    throw new Error(
      "CORS_ORIGIN must be an explicit non-localhost origin before production deployment",
    );
  }
}
