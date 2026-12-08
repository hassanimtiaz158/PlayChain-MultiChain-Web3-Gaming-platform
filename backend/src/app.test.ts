import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";

const WALLET = "0x1234567890123456789012345678901234567890";

const state = vi.hoisted(() => ({
  session: {
    id: "session-1",
    userId: "pending",
    walletAddress: "0x1234567890123456789012345678901234567890",
    chainId: 1,
    nonce: "1:test-nonce",
    consumed: false,
    expiresAt: new Date(Date.now() + 60_000),
  },
  verifyMessage: vi.fn().mockResolvedValue(true),
}));

vi.mock("viem", () => ({ verifyMessage: state.verifyMessage }));

vi.mock("./lib/prisma.js", () => {
  const delegate = () => ({
    findMany: vi.fn().mockResolvedValue([]),
    findUnique: vi.fn().mockResolvedValue(null),
    findFirst: vi.fn().mockResolvedValue(null),
    create: vi
      .fn()
      .mockImplementation(({ data }) =>
        Promise.resolve({ id: "mock-id", ...data }),
      ),
    update: vi
      .fn()
      .mockImplementation(({ data }) =>
        Promise.resolve({ id: "mock-id", ...data }),
      ),
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    upsert: vi
      .fn()
      .mockImplementation(({ create }) =>
        Promise.resolve({ id: "mock-id", ...create }),
      ),
  });

  const prisma = {
    session: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: "session-1", consumed: false, ...data }),
        ),
      findUnique: vi.fn().mockImplementation(async () => state.session),
      update: vi.fn().mockImplementation(async ({ data }) => ({
        ...state.session,
        ...data,
      })),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    wallet: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: "wallet-1", ...data }),
        ),
    },
    user: {
      create: vi.fn().mockResolvedValue({ id: "user-1" }),
      findUnique: vi.fn().mockResolvedValue({ id: "user-1" }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };

  return {
    prisma: new Proxy(prisma, {
      get: (target, prop) => target[prop as keyof typeof target] ?? delegate(),
    }),
  };
});

let app: FastifyInstance;

beforeEach(() => {
  state.session.consumed = false;
  state.session.expiresAt = new Date(Date.now() + 60_000);
  state.verifyMessage.mockClear().mockResolvedValue(true);
});

afterEach(async () => {
  await app?.close();
});

describe("PlayChain backend modules", () => {
  it("exposes a health endpoint", async () => {
    app = await buildApp();
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "ok",
      uptime: expect.any(Number),
    });
  }, 15000);

  it("returns a structured 404 for unknown routes", async () => {
    app = await buildApp();
    const response = await app.inject({ method: "GET", url: "/unknown" });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: "NOT_FOUND" });
  });

  it("lists users through a real service call", async () => {
    app = await buildApp();
    const response = await app.inject({ method: "GET", url: "/api/v1/users/" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });

  it("validates request bodies", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/wallets/",
      payload: { address: 123 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: "VALIDATION_ERROR" });
  });

  it("serves API documentation", async () => {
    app = await buildApp();
    const response = await app.inject({ method: "GET", url: "/docs/" });

    expect(response.statusCode).toBe(200);
  });
});

describe("Authentication", () => {
  it("creates a nonce and signing message", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/nonce",
      payload: { walletAddress: WALLET, chainId: 1 },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      nonce: expect.stringContaining("1:"),
      message: expect.stringContaining(WALLET),
    });
  });

  it("verifies a signature, creates a user, and issues a JWT", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsignature",
      },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ token: expect.any(String) });
    expect(state.verifyMessage).toHaveBeenCalled();
  });

  it("rejects an invalid signature", async () => {
    state.verifyMessage.mockResolvedValueOnce(false);
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xbad",
      },
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: "UNAUTHORIZED" });
  });

  it("rejects an expired nonce", async () => {
    state.session.expiresAt = new Date(Date.now() - 1000);
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsignature",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("prevents replay of a consumed nonce", async () => {
    state.session.consumed = true;
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsignature",
      },
    });

    expect(response.statusCode).toBe(401);
  });

  it("protects /me and allows access with a valid JWT", async () => {
    app = await buildApp();
    const denied = await app.inject({ method: "GET", url: "/api/v1/auth/me" });
    expect(denied.statusCode).toBe(401);

    const verified = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsignature",
      },
    });
    const { token } = verified.json();

    const allowed = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json()).toMatchObject({ id: "user-1" });
  });

  it("logs out an authenticated session", async () => {
    app = await buildApp();
    const verified = await app.inject({
      method: "POST",
      url: "/api/v1/auth/verify",
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsignature",
      },
    });
    const { token } = verified.json();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ success: true });
  });
});
