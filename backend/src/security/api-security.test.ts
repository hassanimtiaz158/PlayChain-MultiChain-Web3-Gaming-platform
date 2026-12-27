import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { env } from "../config/env.js";

vi.mock("../lib/prisma.js", () => {
  const delegate = () => ({
    findMany: vi.fn().mockResolvedValue([]),
    findUnique: vi.fn().mockResolvedValue(null),
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi
      .fn()
      .mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ id: "mock-id", ...data }),
      ),
    update: vi
      .fn()
      .mockImplementation(({ data }: { data: object }) =>
        Promise.resolve({ id: "mock-id", ...data }),
      ),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    count: vi.fn().mockResolvedValue(0),
    groupBy: vi.fn().mockResolvedValue([]),
    upsert: vi
      .fn()
      .mockImplementation(({ create }: { create: object }) =>
        Promise.resolve({ id: "mock-id", ...create }),
      ),
  });

  const prisma = new Proxy(
    {},
    {
      get: (_target, property) => {
        if (property === "$transaction") {
          return (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma);
        }
        return delegate();
      },
    },
  );
  return { prisma };
});

let app: FastifyInstance;

beforeEach(async () => {
  app = await buildApp();
});

afterEach(async () => {
  await app.close();
});

describe("API security middleware and error handling", () => {
  it("adds security headers from Helmet to API responses", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["content-security-policy"]).toContain(
      "default-src 'self'",
    );
  });

  it("restricts CORS to the configured frontend origin", async () => {
    const allowed = await app.inject({
      method: "OPTIONS",
      url: "/api/v1/auth/nonce",
      headers: {
        origin: env.CORS_ORIGIN,
        "access-control-request-method": "POST",
      },
    });
    expect(allowed.statusCode).toBe(204);
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      env.CORS_ORIGIN,
    );

    const denied = await app.inject({
      method: "OPTIONS",
      url: "/api/v1/auth/nonce",
      headers: {
        origin: "https://evil.example",
        "access-control-request-method": "POST",
      },
    });
    expect(denied.statusCode).toBe(204);
    expect(denied.headers["access-control-allow-origin"]).not.toBe(
      "https://evil.example",
    );
    if (denied.headers["access-control-allow-origin"] !== undefined) {
      expect(denied.headers["access-control-allow-origin"]).toBe(
        env.CORS_ORIGIN,
      );
    }
    expect(denied.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it("enforces the global rate limit with a structured 429 response", async () => {
    const first = await app.inject({ method: "GET", url: "/health" });
    expect(first.headers["x-ratelimit-limit"]).toBe("100");
    expect(first.headers["x-ratelimit-remaining"]).toBe("99");

    for (let index = 0; index < 99; index += 1) {
      const response = await app.inject({ method: "GET", url: "/health" });
      expect(response.statusCode).toBe(200);
    }

    const limited = await app.inject({ method: "GET", url: "/health" });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({
      error: "RATE_LIMIT_EXCEEDED",
      message: expect.stringContaining("Too many requests"),
    });
    expect(limited.headers["retry-after"]).toBeDefined();
  });

  it("applies a stricter rate limit to wallet authentication challenges", async () => {
    for (let index = 0; index < 20; index += 1) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/nonce",
        payload: {},
      });
      expect(response.statusCode).toBe(400);
    }

    const limited = await app.inject({
      method: "POST",
      url: "/api/v1/auth/nonce",
      payload: {},
    });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({
      error: "RATE_LIMIT_EXCEEDED",
    });
  });

  it("returns structured validation errors for invalid JSON and unsupported media types", async () => {
    const malformed = await app.inject({
      method: "POST",
      url: "/api/v1/auth/nonce",
      headers: { "content-type": "application/json" },
      payload: "{",
    });
    expect(malformed.statusCode).toBe(400);
    expect(malformed.json()).toMatchObject({ error: "BAD_REQUEST" });

    const unsupported = await app.inject({
      method: "POST",
      url: "/api/v1/auth/nonce",
      headers: { "content-type": "application/xml" },
      payload: "<nonce/>",
    });
    expect(unsupported.statusCode).toBe(415);
    expect(unsupported.json()).toEqual({
      error: "UNSUPPORTED_MEDIA_TYPE",
      message: "Request could not be processed",
    });

    const invalid = await app.inject({
      method: "POST",
      url: "/api/v1/auth/nonce",
      payload: { walletAddress: 12, chainId: "ethereum" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toMatchObject({
      error: "VALIDATION_ERROR",
      message: "Invalid request",
    });
  });

  it("does not leak internal error details or stack traces", async () => {
    const sensitiveMessage =
      "connect failed: postgresql://admin:secret@database.internal/playchain";
    app.get("/__test/internal-error", async () => {
      throw new Error(sensitiveMessage);
    });

    const response = await app.inject({
      method: "GET",
      url: "/__test/internal-error",
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: "INTERNAL_SERVER_ERROR",
      message: "Internal server error",
    });
    expect(response.body).not.toContain("postgresql://");
    expect(response.body).not.toContain("secret");
    expect(response.body).not.toContain("stack");
  });

  it("removed the unauthenticated session listing route", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: "NOT_FOUND",
      message: "Route not found",
    });
    expect(response.body).not.toContain("nonce");
    expect(response.body).not.toContain("walletAddress");
  });

  it("rejects unauthenticated writes and administrative access", async () => {
    const protectedRequests = [
      ["POST", "/api/v1/game/sessions"],
      ["POST", "/api/v1/payments/submit"],
      ["POST", "/api/v1/rewards/process"],
      ["POST", "/api/v1/bridge/"],
      ["PUT", "/api/v1/token/snapshot"],
      ["PUT", "/api/v1/rewards/rules"],
      ["POST", "/api/v1/indexing/run"],
      ["POST", "/api/v1/history/sync"],
      ["GET", "/api/v1/admin/users"],
      ["POST", "/api/v1/admin/transactions/monitor"],
    ] as const;

    for (const [method, url] of protectedRequests) {
      const response = await app.inject({
        method,
        url,
        ...(method === "GET" ? {} : { payload: {} }),
      });
      expect(response.statusCode, `${method} ${url}`).toBe(401);
    }
  });
});
