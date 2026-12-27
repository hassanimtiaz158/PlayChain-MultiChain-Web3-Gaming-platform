import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

async function loadEnv(overrides: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return import("./env.js");
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.resetModules();
});

describe("Backend environment security validation", () => {
  it("allows development defaults outside production", async () => {
    const { env } = await loadEnv({
      NODE_ENV: "development",
      JWT_SECRET: "dev-only-jwt-secret",
      SESSION_SECRET: "dev-only-session-secret",
    });

    expect(env.JWT_SECRET).toBe("dev-only-jwt-secret");
    expect(env.SESSION_SECRET).toBe("dev-only-session-secret");
  });

  it("accepts strong non-default secrets in production", async () => {
    const jwt = "j".repeat(48);
    const session = "s".repeat(48);
    const { env } = await loadEnv({
      NODE_ENV: "production",
      JWT_SECRET: jwt,
      SESSION_SECRET: session,
      DATABASE_URL:
        "postgresql://playchain_app:strong-pass@db.internal.example:5432/playchain?schema=public",
      CORS_ORIGIN: "https://playchain.example.com",
    });

    expect(env.NODE_ENV).toBe("production");
    expect(env.JWT_SECRET).toBe(jwt);
    expect(env.SESSION_SECRET).toBe(session);
  });

  it.each([
    ["JWT default", "dev-only-jwt-secret", "s".repeat(48)],
    ["SESSION default", "j".repeat(48), "dev-only-session-secret"],
    ["JWT placeholder", "replace-me", "s".repeat(48)],
    ["SESSION placeholder", "j".repeat(48), "replace-me"],
    ["short JWT", "short-secret", "s".repeat(48)],
    ["short SESSION", "j".repeat(48), "short-secret"],
  ])("rejects %s secrets in production", async (_name, jwt, session) => {
    await expect(
      loadEnv({
        NODE_ENV: "production",
        JWT_SECRET: jwt,
        SESSION_SECRET: session,
        DATABASE_URL:
          "postgresql://playchain_app:strong-pass@db.internal.example:5432/playchain?schema=public",
        CORS_ORIGIN: "https://playchain.example.com",
      }),
    ).rejects.toThrow(/must be a strong non-default value/);
  });

  it.each([
    [
      "localhost database",
      "postgresql://playchain:playchain_dev@localhost:5432/playchain?schema=public",
    ],
    [
      "loopback database",
      "postgresql://playchain:playchain_dev@127.0.0.1:5433/playchain_dev?schema=public",
    ],
    [
      "placeholder database",
      "postgresql://USER:PASSWORD@STAGING_HOST:5432/playchain_staging?schema=public",
    ],
    [
      "non-postgres database",
      "mysql://root:pass@db.internal.example:3306/playchain",
    ],
  ])("rejects %s configuration in production", async (_name, databaseUrl) => {
    await expect(
      loadEnv({
        NODE_ENV: "production",
        JWT_SECRET: "j".repeat(48),
        SESSION_SECRET: "s".repeat(48),
        DATABASE_URL: databaseUrl,
        CORS_ORIGIN: "https://playchain.example.com",
      }),
    ).rejects.toThrow(
      /DATABASE_URL must point to an explicit production database/,
    );
  });

  it.each(["*", "http://localhost:3000", "https://127.0.0.1:3000"])(
    "rejects insecure CORS origin %s in production",
    async (origin) => {
      await expect(
        loadEnv({
          NODE_ENV: "production",
          JWT_SECRET: "j".repeat(48),
          SESSION_SECRET: "s".repeat(48),
          DATABASE_URL:
            "postgresql://playchain_app:strong-pass@db.internal.example:5432/playchain?schema=public",
          CORS_ORIGIN: origin,
        }),
      ).rejects.toThrow(/CORS_ORIGIN must be an explicit non-localhost origin/);
    },
  );

  it("enforces minimum bridge DVN and confirmation thresholds", async () => {
    await expect(
      loadEnv({
        NODE_ENV: "development",
        BRIDGE_REQUIRED_DVNS: "1",
      }),
    ).rejects.toThrow();
    await expect(
      loadEnv({
        NODE_ENV: "development",
        BRIDGE_CONFIRMATIONS: "5",
      }),
    ).rejects.toThrow();
  });
});
