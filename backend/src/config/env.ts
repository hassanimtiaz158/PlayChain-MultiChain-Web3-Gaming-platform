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
  BRIDGE_REQUIRED_DVNS: z.coerce.number().int().positive().default(2),
  BRIDGE_CONFIRMATIONS: z.coerce.number().int().positive().default(15),
  TRANSACTION_CONFIRMATIONS: z.coerce.number().int().nonnegative().default(12),
});

export const env = envSchema.parse(process.env);

if (env.NODE_ENV === "production" && env.JWT_SECRET === "dev-only-jwt-secret") {
  throw new Error("JWT_SECRET must be changed before production deployment");
}
