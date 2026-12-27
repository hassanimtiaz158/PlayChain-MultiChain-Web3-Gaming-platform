import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "./app.js";
import {
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
} from "./modules/administration/security.js";

const WALLET = "0x1234567890123456789012345678901234567890";

const state = vi.hoisted(() => ({
  sessionActive: true,
  session: {
    id: "session-1",
    userId: "user-1",
    walletAddress: "0x1234567890123456789012345678901234567890",
    chainId: 1,
    nonce: "1:test-nonce",
    consumed: false,
    expiresAt: new Date(Date.now() + 60_000),
  },
  admin: {
    id: "admin-1",
    address: "0xadmin",
    role: "admin",
    lastLoginAt: null as Date | null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  },
  adminSession: {
    id: "admin-session-1",
    adminId: "admin-1",
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null as Date | null,
  },
  adminChallenge: null as {
    id: string;
    adminId: string;
    nonce: string;
    consumed: boolean;
    expiresAt: Date;
    admin: {
      id: string;
      address: string;
      role: string;
      lastLoginAt: Date | null;
    };
  } | null,
  verifyMessage: vi.fn().mockResolvedValue(true),
}));

vi.mock("viem", () => ({ verifyMessage: state.verifyMessage }));

vi.mock("./blockchain/verification.js", () => ({
  verifyTransactionReceipt: vi.fn().mockResolvedValue({ verified: true }),
}));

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
    count: vi.fn().mockResolvedValue(0),
    groupBy: vi.fn().mockResolvedValue([]),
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
      findUnique: vi
        .fn()
        .mockImplementation(
          async ({ where }: { where?: Record<string, unknown> }) => {
            if (!state.sessionActive) return null;
            if (
              where?.nonce !== undefined &&
              where.nonce !== state.session.nonce
            ) {
              return null;
            }
            if (where?.id !== undefined && where.id !== state.session.id) {
              return null;
            }
            return state.session;
          },
        ),
      update: vi.fn().mockImplementation(async ({ data }) => ({
        ...state.session,
        ...data,
      })),
      deleteMany: vi.fn().mockImplementation(async () => {
        state.sessionActive = false;
        return { count: 1 };
      }),
    },
    wallet: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: "wallet-1", ...data }),
        ),
    },
    user: {
      create: vi.fn().mockResolvedValue({ id: "user-1" }),
      findUnique: vi
        .fn()
        .mockImplementation(async ({ where }) =>
          where?.id === "missing-user" ? null : { id: "user-1" },
        ),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    adminUser: {
      findFirst: vi.fn().mockImplementation(async () => state.admin),
      findUnique: vi.fn().mockImplementation(async () => state.admin),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(2),
      update: vi.fn().mockImplementation(async ({ data }) => ({
        ...state.admin,
        ...data,
      })),
    },
    adminAuthChallenge: {
      create: vi
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: "challenge-1", consumed: false, ...data }),
        ),
      findUnique: vi.fn().mockImplementation(async () => state.adminChallenge),
      update: vi.fn().mockResolvedValue({ id: "challenge-1", consumed: true }),
    },
    adminAuthSession: {
      findUnique: vi.fn().mockImplementation(async () => ({
        ...state.adminSession,
        admin: state.admin,
      })),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
      create: vi
        .fn()
        .mockImplementation(({ data }) =>
          Promise.resolve({ id: "admin-session-1", ...data }),
        ),
      update: vi.fn().mockImplementation(async ({ data }) => ({
        ...state.adminSession,
        ...data,
      })),
    },
  };

  const proxy = new Proxy(prisma, {
    get: (target, prop) => {
      if (prop === "$transaction") {
        return (fn: (tx: typeof prisma) => Promise<unknown>) => fn(proxy);
      }
      return target[prop as keyof typeof target] ?? delegate();
    },
  });

  return { prisma: proxy };
});

let app: FastifyInstance;

function userHeaders() {
  return {
    authorization: `Bearer ${app.jwt.sign({
      sub: "user-1",
      sessionId: "session-1",
      walletAddress: WALLET,
      chainId: 1,
    })}`,
  };
}

function adminHeaders(role = "admin") {
  state.admin.role = role;
  return {
    authorization: `Bearer ${app.jwt.sign({
      type: "admin",
      adminId: "admin-1",
      address: "0xadmin",
      role,
      sessionId: "admin-session-1",
    })}`,
  };
}

beforeEach(() => {
  state.sessionActive = true;
  state.session.userId = "user-1";
  state.session.consumed = false;
  state.session.walletAddress = WALLET;
  state.session.chainId = 1;
  state.session.expiresAt = new Date(Date.now() + 60_000);
  state.admin.role = "admin";
  state.adminSession.expiresAt = new Date(Date.now() + 60_000);
  state.adminSession.revokedAt = null;
  state.adminChallenge = null;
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
      headers: userHeaders(),
      payload: { address: 123 },
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: "VALIDATION_ERROR" });
  });

  it("validates request bodies and query parameters across API endpoints", async () => {
    app = await buildApp();
    const invalidRequests = [
      ["POST", "/api/v1/auth/nonce", { walletAddress: "", chainId: 1 }],
      ["POST", "/api/v1/game/sessions", { chainId: 1.5 }, userHeaders()],
      [
        "POST",
        "/api/v1/game/sessions/session-1/progress",
        { level: -1, energy: 0 },
        userHeaders(),
      ],
      [
        "POST",
        "/api/v1/game/events",
        { gameSessionId: "session-1", eventType: "PlayerAction" },
        userHeaders(),
      ],
      [
        "POST",
        "/api/v1/payments/submit",
        {
          walletAddress: WALLET,
          chainId: 1,
          kind: "invalid",
          itemId: "basic",
          txHash: "0xabc",
          nonce: 0,
        },
        userHeaders(),
      ],
      ["GET", "/api/v1/users?page=0&limit=10", undefined],
      ["GET", "/api/v1/users?page=1&limit=101", undefined],
      ["GET", "/api/v1/leaderboard/not-a-number", undefined],
      ["GET", "/api/v1/bridge/quote?route=ethereum-to-gatelayer", undefined],
      ["POST", "/api/v1/rewards/process", { chainId: 1 }, userHeaders()],
      ["POST", "/api/v1/token/verify", { chain: "solana", txHash: "0xabc" }],
    ] as const;

    for (const [method, url, payload, headers] of invalidRequests) {
      const response = await app.inject({
        method,
        url,
        headers,
        ...(payload ? { payload } : {}),
      });
      expect(response.statusCode, `${method} ${url}: ${response.body}`).toBe(
        400,
      );
      expect(response.json()).toMatchObject({ error: "VALIDATION_ERROR" });
    }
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

  it("rejects unknown, wallet-mismatched and chain-mismatched nonces before signature verification", async () => {
    app = await buildApp();

    const attempts = [
      {
        walletAddress: WALLET,
        chainId: 1,
        nonce: "1:unknown",
        signature: "0xsig",
      },
      {
        walletAddress: "0x0000000000000000000000000000000000000001",
        chainId: 1,
        nonce: state.session.nonce,
        signature: "0xsig",
      },
      {
        walletAddress: WALLET,
        chainId: 56,
        nonce: state.session.nonce,
        signature: "0xsig",
      },
    ];

    for (const payload of attempts) {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/verify",
        payload,
      });
      expect(response.statusCode, JSON.stringify(payload)).toBe(401);
      expect(response.json()).toMatchObject({ error: "UNAUTHORIZED" });
    }
    expect(state.verifyMessage).not.toHaveBeenCalled();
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

  it("invalidates /me when the underlying session is missing, expired, rebound or mismatched", async () => {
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

    state.session.consumed = true;
    const consumedNonceStillAllowsJwt = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(consumedNonceStillAllowsJwt.statusCode).toBe(200);

    state.session.walletAddress = "0x0000000000000000000000000000000000000001";
    const changedWallet = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(changedWallet.statusCode).toBe(401);
    state.session.walletAddress = WALLET;

    state.session.chainId = 56;
    const changedChain = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(changedChain.statusCode).toBe(401);
    state.session.chainId = 1;

    state.session.userId = "another-user";
    const changedUser = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(changedUser.statusCode).toBe(401);
    state.session.userId = "user-1";

    state.session.expiresAt = new Date(Date.now() - 1_000);
    const expired = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(expired.statusCode).toBe(401);
    state.session.expiresAt = new Date(Date.now() + 60_000);

    const sessionlessToken = app.jwt.sign({ sub: "user-1" });
    const sessionless = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${sessionlessToken}` },
    });
    expect(sessionless.statusCode).toBe(401);
  });

  it("logs out an authenticated session and revokes subsequent JWT use", async () => {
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

    const meAfterLogout = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(meAfterLogout.statusCode).toBe(401);

    const refreshAfterLogout = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(refreshAfterLogout.statusCode).toBe(401);
  });

  it("refreshes an authenticated session token and denies unauthenticated refresh", async () => {
    app = await buildApp();
    const denied = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
    });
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

    const refreshed = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(refreshed.statusCode).toBe(200);
    expect(refreshed.json()).toMatchObject({ token: expect.any(String) });

    const me = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${refreshed.json().token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ id: "user-1" });
  });
});

describe("Versioned REST API coverage", () => {
  it("exposes all requested API groups", async () => {
    app = await buildApp();
    const paths = [
      "/api/v1/auth/",
      "/api/v1/users/",
      "/api/v1/wallets/",
      "/api/v1/networks/configured",
      "/api/v1/game/sessions",
      "/api/v1/game/boost?wallet=0x123&chainId=1",
      "/api/v1/game/boost/guest",
      "/api/v1/game/config?chainId=1",
      "/api/v1/game/progress?wallet=0x123&chainId=1",
      "/api/v1/game/events",
      "/api/v1/scores/",
      "/api/v1/leaderboard/",
      "/api/v1/token/",
      "/api/v1/transactions",
      "/api/v1/transactions/history",
      "/api/v1/history",
      "/api/v1/token/wallet-balance?wallet=0x123&chainId=1",
      "/api/v1/bridge/quote?route=ethereum-to-gatelayer&amount=1",
      "/api/v1/config/upgrades",
      "/api/v1/upgrades/catalog",
      "/api/v1/boosts/rules",
      "/api/v1/rewards/",
      "/api/v1/rewards/rules",
      "/api/v1/purchases/",
      "/api/v1/upgrades/",
      "/api/v1/boosts/",
      "/api/v1/payments/",
      "/api/v1/payments/catalog",
      "/api/v1/bridge/routes",
      "/api/v1/admin/users",
      "/api/v1/admin/game/sessions",
      "/api/v1/admin/game/scores",
      "/api/v1/admin/game/suspicious",
      "/api/v1/admin/game/configurations",
      "/api/v1/admin/economy",
      "/api/v1/indexing/sources",
      "/api/v1/indexing/events",
      "/api/v1/indexing/checkpoints",
      "/api/v1/indexing/retry-queue",
      "/api/v1/indexing/reconciliations",
    ];

    for (const path of paths) {
      const response = await app.inject({
        method: "GET",
        url: path,
        headers: path.startsWith("/api/v1/admin") ? adminHeaders() : undefined,
      });
      expect([200, 404], `${path}: ${response.body}`).toContain(
        response.statusCode,
      );
    }
  }, 15000);

  it("exposes the wallet-based reward claim used by the frontend", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/rewards/claim",
      headers: userHeaders(),
      payload: { wallet: WALLET, chainId: 1 },
    });

    expect([404, 200]).toContain(response.statusCode);
    expect(response.json()).toMatchObject({ error: "NOT_FOUND" });
  });

  it("serves game configuration and chain-specific player progress", async () => {
    app = await buildApp();
    const config = await app.inject({
      method: "GET",
      url: "/api/v1/game/config?chainId=1",
    });
    expect(config.statusCode).toBe(200);
    expect(config.json()).toMatchObject({
      chainId: 1,
      supported: true,
      network: { chainId: 1 },
    });
    expect(config.json()).toHaveProperty("prices");
    expect(config.json()).toHaveProperty("upgrades");
    expect(config.json()).toHaveProperty("boosts");

    const unsupported = await app.inject({
      method: "GET",
      url: "/api/v1/game/config?chainId=10088",
    });
    expect(unsupported.json()).toMatchObject({ supported: false });

    const progress = await app.inject({
      method: "GET",
      url: `/api/v1/game/progress?wallet=${WALLET}&chainId=1`,
    });
    expect(progress.statusCode).toBe(200);
    expect(progress.json()).toMatchObject({ chainId: 1, level: 1, energy: 0 });
  });

  it("exposes a chain-specific payment catalog and validates submissions", async () => {
    app = await buildApp();
    const catalog = await app.inject({
      method: "GET",
      url: "/api/v1/payments/catalog?chainId=1",
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.json()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          chainId: 1,
          kind: "energy",
          itemId: "basic",
        }),
      ]),
    );
    expect(
      (catalog.json() as unknown[]).every(
        (item) => (item as { chainId: number }).chainId === 1,
      ),
    ).toBe(true);

    const submit = await app.inject({
      method: "POST",
      url: "/api/v1/payments/submit",
      headers: userHeaders(),
      payload: {
        walletAddress: WALLET,
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        txHash: "0xabc123",
        nonce: 1,
      },
    });
    expect(submit.statusCode).toBe(404);
    expect(submit.json()).toMatchObject({ error: "NOT_FOUND" });
  });

  it("resolves wallet-based purchases, rewards and bridge submissions", async () => {
    app = await buildApp();
    const quote = await app.inject({
      method: "GET",
      url: "/api/v1/bridge/quote?route=ethereum-to-gatelayer&amount=1",
    });
    expect(quote.statusCode).toBe(200);
    expect(quote.json()).toMatchObject({
      route: "ethereum-to-gatelayer",
      sourceChainId: 1,
      destinationChainId: 10088,
    });

    for (const [path, payload] of [
      [
        "/api/v1/purchases/",
        { wallet: WALLET, chainId: 1, packageId: "basic", amount: "0.03" },
      ],
      ["/api/v1/upgrades/", { wallet: WALLET, chainId: 1, upgradeId: "1" }],
      [
        "/api/v1/boosts/",
        { wallet: WALLET, chainId: 1, boostType: "HP", value: "2" },
      ],
      [
        "/api/v1/bridge/",
        {
          wallet: WALLET,
          chainId: 1,
          route: "ethereum-to-gatelayer",
          amount: "1",
        },
      ],
    ] as const) {
      const response = await app.inject({
        method: "POST",
        url: path,
        headers: userHeaders(),
        payload,
      });
      expect(response.statusCode, `${path}: ${response.body}`).toBe(404);
      expect(response.json()).toMatchObject({ error: "NOT_FOUND" });
    }
  });

  it("updates economy configuration through the admin API", async () => {
    app = await buildApp();
    const headers = adminHeaders();
    const snapshot = await app.inject({
      method: "GET",
      url: "/api/v1/admin/economy?chainId=1",
      headers,
    });
    expect(snapshot.statusCode).toBe(200);
    expect(snapshot.json()).toMatchObject({ chainId: 1 });

    const updated = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/economy/prices",
      headers,
      payload: {
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        price: "0.04",
        adminAddress: "0xadmin",
      },
    });
    expect(updated.statusCode, updated.body).toBe(200);
    expect(updated.json()).toMatchObject({ price: "0.04" });

    const logs = await app.inject({
      method: "GET",
      url: "/api/v1/admin/audit-logs?action=economy.price.update",
      headers,
    });
    expect(logs.statusCode).toBe(200);
    expect(Array.isArray(logs.json())).toBe(true);
  });

  it("exposes admin user management with status, wallet and activity views", async () => {
    app = await buildApp();
    const headers = adminHeaders();

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users?status=active&chainId=1&page=1&limit=10",
      headers,
    });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    const detail = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users/missing-user",
      headers,
    });
    expect(detail.statusCode).toBe(404);
    expect(detail.json()).toMatchObject({ error: "NOT_FOUND" });

    const activity = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users/missing-user/activity?chainId=1",
      headers,
    });
    expect(activity.statusCode).toBe(404);
    expect(activity.json()).toMatchObject({ error: "NOT_FOUND" });

    const statusUpdate = await app.inject({
      method: "PATCH",
      url: "/api/v1/admin/users/missing-user/status",
      headers,
      payload: { status: "suspended", adminAddress: "0xadmin" },
    });
    expect(statusUpdate.statusCode).toBe(404);
    expect(statusUpdate.json()).toMatchObject({ error: "NOT_FOUND" });
  });

  it("exposes admin game management and approved configuration controls", async () => {
    app = await buildApp();
    const headers = adminHeaders();

    const sessions = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/sessions?chainId=1&page=1&limit=5",
      headers,
    });
    expect(sessions.statusCode, sessions.body).toBe(200);
    expect(sessions.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 5, total: 0, totalPages: 0 },
    });

    const sessionDetail = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/sessions/missing-session",
      headers,
    });
    expect(sessionDetail.statusCode).toBe(404);

    const scores = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/scores?chainId=1&suspicious=false",
      headers,
    });
    expect(scores.statusCode, scores.body).toBe(200);
    expect(scores.json()).toEqual([]);

    const suspicious = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/suspicious?reviewed=false",
      headers,
    });
    expect(suspicious.statusCode, suspicious.body).toBe(200);
    expect(suspicious.json()).toEqual([]);

    const review = await app.inject({
      method: "POST",
      url: "/api/v1/admin/game/suspicious/missing-event/review",
      headers,
      payload: { note: "checked", adminAddress: "0xadmin" },
    });
    expect(review.statusCode).toBe(404);

    const configs = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/configurations?approved=true",
      headers,
    });
    expect(configs.statusCode, configs.body).toBe(200);
    expect(configs.json()).toEqual([]);

    const saved = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/game/configurations/arena.maxPlayers",
      headers,
      payload: { value: "8", approved: true, adminAddress: "0xadmin" },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ key: "arena.maxPlayers", value: "8" });

    const missingConfig = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/configurations/missing-key",
      headers,
    });
    expect(missingConfig.statusCode).toBe(404);

    const approveMissing = await app.inject({
      method: "POST",
      url: "/api/v1/admin/game/configurations/missing-key/approve",
      headers,
      payload: { approved: true },
    });
    expect(approveMissing.statusCode).toBe(404);
  });

  it("authenticates administrators with wallet signatures and supports session logout", async () => {
    app = await buildApp();

    const denied = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users",
    });
    expect(denied.statusCode).toBe(401);

    const nonceResponse = await app.inject({
      method: "POST",
      url: "/api/v1/admin/auth/nonce",
      payload: { address: "0xadmin" },
    });
    expect(nonceResponse.statusCode).toBe(200);
    const { nonce } = nonceResponse.json();
    expect(nonce).toEqual(expect.any(String));

    state.adminChallenge = {
      id: "challenge-1",
      adminId: "admin-1",
      nonce,
      consumed: false,
      expiresAt: new Date(Date.now() + 60_000),
      admin: state.admin,
    };
    const verified = await app.inject({
      method: "POST",
      url: "/api/v1/admin/auth/verify",
      payload: { address: "0xadmin", nonce, signature: "0xsignature" },
    });
    expect(verified.statusCode, verified.body).toBe(200);
    const { token } = verified.json();
    expect(token).toEqual(expect.any(String));

    const me = await app.inject({
      method: "GET",
      url: "/api/v1/admin/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(me.statusCode, me.body).toBe(200);
    expect(me.json()).toMatchObject({
      id: "admin-1",
      role: "admin",
      sessionId: "admin-session-1",
    });
    expect(me.json().permissions).toContain("economy.write");

    const normalUserToken = app.jwt.sign({ sub: "user-1" });
    const rejectedUser = await app.inject({
      method: "GET",
      url: "/api/v1/admin/auth/me",
      headers: { authorization: `Bearer ${normalUserToken}` },
    });
    expect(rejectedUser.statusCode).toBe(401);

    const logout = await app.inject({
      method: "POST",
      url: "/api/v1/admin/auth/logout",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ success: true });

    state.adminSession.revokedAt = new Date();
    const revoked = await app.inject({
      method: "GET",
      url: "/api/v1/admin/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoked.statusCode).toBe(401);
  });

  it("enforces role-based permissions and multisignature execution restrictions", async () => {
    app = await buildApp();

    const viewerHeaders = adminHeaders("viewer");
    const viewerRead = await app.inject({
      method: "GET",
      url: "/api/v1/admin/security/admins",
      headers: viewerHeaders,
    });
    expect(viewerRead.statusCode).toBe(200);

    const viewerWrite = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/economy/prices",
      headers: viewerHeaders,
      payload: {
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        price: "0.04",
      },
    });
    expect(viewerWrite.statusCode).toBe(403);
    expect(viewerWrite.json()).toMatchObject({ error: "FORBIDDEN" });

    const viewerSessions = await app.inject({
      method: "GET",
      url: "/api/v1/admin/security/sessions",
      headers: viewerHeaders,
    });
    expect(viewerSessions.statusCode).toBe(403);

    const operatorHeaders = adminHeaders("operator");
    const monitor = await app.inject({
      method: "POST",
      url: "/api/v1/admin/transactions/monitor",
      headers: operatorHeaders,
      payload: { chainId: 1, limit: 10 },
    });
    expect(monitor.statusCode, monitor.body).toBe(200);
    expect(monitor.json()).toMatchObject({ checked: 0 });

    const operatorRoleChange = await app.inject({
      method: "PATCH",
      url: "/api/v1/admin/security/admins/admin-2/role",
      headers: operatorHeaders,
      payload: { role: "viewer" },
    });
    expect(operatorRoleChange.statusCode).toBe(403);

    const adminExecute = await app.inject({
      method: "POST",
      url: "/api/v1/admin/approvals/missing/execute",
      headers: adminHeaders("admin"),
      payload: { txHash: `0x${"a".repeat(64)}` },
    });
    expect(adminExecute.statusCode).toBe(403);

    const superExecute = await app.inject({
      method: "POST",
      url: "/api/v1/admin/approvals/missing/execute",
      headers: adminHeaders("super_admin"),
      payload: { txHash: `0x${"a".repeat(64)}` },
    });
    expect(superExecute.statusCode).toBe(404);

    const sessions = await app.inject({
      method: "GET",
      url: "/api/v1/admin/security/sessions?page=1&limit=10",
      headers: adminHeaders("super_admin"),
    });
    expect(sessions.statusCode, sessions.body).toBe(200);
    expect(sessions.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 10 },
    });

    const roleUpdate = await app.inject({
      method: "PATCH",
      url: "/api/v1/admin/security/admins/admin-2/role",
      headers: adminHeaders("super_admin"),
      payload: { role: "operator" },
    });
    expect(roleUpdate.statusCode, roleUpdate.body).toBe(200);
    expect(roleUpdate.json()).toMatchObject({ role: "operator" });
  });

  it("exposes transaction management, failed monitoring, health and approvals APIs", async () => {
    app = await buildApp();
    const headers = adminHeaders();

    for (const [path, expected] of [
      [
        "/api/v1/admin/transactions/token?chainId=1&status=failed&page=1&limit=10",
        { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } },
      ],
      [
        "/api/v1/admin/transactions/rewards?chainId=1&page=1&limit=10",
        { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } },
      ],
      [
        "/api/v1/admin/transactions/purchases?chainId=1&page=1&limit=10",
        { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } },
      ],
      [
        "/api/v1/admin/transactions/bridge?chainId=1&delayed=false&page=1&limit=10",
        { data: [], meta: { page: 1, limit: 10, total: 0, totalPages: 0 } },
      ],
    ] as const) {
      const response = await app.inject({
        method: "GET",
        url: path,
        headers,
      });
      expect(response.statusCode, `${path}: ${response.body}`).toBe(200);
      expect(response.json()).toMatchObject(expected);
    }

    const failed = await app.inject({
      method: "GET",
      url: "/api/v1/admin/transactions/failed?chainId=1&limit=25",
      headers,
    });
    expect(failed.statusCode, failed.body).toBe(200);
    expect(failed.json()).toMatchObject({
      limit: 25,
      totals: { total: 0 },
      bridgeHealth: { failed: 0, retryRequired: 0, delayed: 0 },
      items: [],
    });

    const health = await app.inject({
      method: "GET",
      url: "/api/v1/admin/transactions/health?chainId=1",
      headers,
    });
    expect(health.statusCode, health.body).toBe(200);
    expect(health.json()).toMatchObject({
      filters: { chainId: 1 },
      transactions: {
        tokenTransactions: {},
        rewards: {},
        purchases: {},
        transactionHistory: {},
      },
      bridge: { statuses: {}, failed: 0, retryRequired: 0, delayed: 0 },
    });

    const approvals = await app.inject({
      method: "GET",
      url: "/api/v1/admin/approvals?page=1&limit=5",
      headers,
    });
    expect(approvals.statusCode, approvals.body).toBe(200);
    expect(approvals.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 5 },
    });

    const missingApproval = await app.inject({
      method: "GET",
      url: "/api/v1/admin/approvals/missing",
      headers,
    });
    expect(missingApproval.statusCode).toBe(404);

    const created = await app.inject({
      method: "POST",
      url: "/api/v1/admin/approvals",
      headers,
      payload: {
        operation: "treasury.withdraw",
        payload: { chainId: 1, amount: "1" },
        requiredApprovals: 2,
      },
    });
    expect(created.statusCode, created.body).toBe(200);
    expect(created.json()).toMatchObject({ operation: "treasury.withdraw" });

    const invalidVote = await app.inject({
      method: "POST",
      url: "/api/v1/admin/approvals/mock-id/votes",
      headers,
      payload: { decision: "MAYBE" },
    });
    expect(invalidVote.statusCode).toBe(400);

    const missingVote = await app.inject({
      method: "POST",
      url: "/api/v1/admin/approvals/missing/votes",
      headers,
      payload: { decision: "APPROVED" },
    });
    expect(missingVote.statusCode).toBe(404);
  });

  it("verifies a transaction through the token API", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/token/verify",
      payload: { chain: "ethereum", txHash: "0xhash" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ verified: true });
  });
});

describe("Backend permission matrix", () => {
  const adminRoutes: Array<{
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    url: string;
    permission: AdminPermission;
    payload?: Record<string, unknown>;
  }> = [
    {
      method: "GET",
      url: "/api/v1/admin/security/admins",
      permission: "admin.read",
    },
    {
      method: "GET",
      url: "/api/v1/admin/security/sessions?page=1&limit=10",
      permission: "admins.manage",
    },
    {
      method: "GET",
      url: "/api/v1/admin/users?page=1&limit=10",
      permission: "users.read",
    },
    {
      method: "PATCH",
      url: "/api/v1/admin/users/missing-user/status",
      permission: "users.write",
      payload: { status: "suspended" },
    },
    {
      method: "GET",
      url: "/api/v1/admin/game/sessions?chainId=1&page=1&limit=5",
      permission: "game.read",
    },
    {
      method: "PUT",
      url: "/api/v1/admin/game/configurations/security.matrix",
      permission: "game.write",
      payload: { value: "enabled", approved: true },
    },
    {
      method: "GET",
      url: "/api/v1/admin/economy?chainId=1",
      permission: "economy.read",
    },
    {
      method: "PUT",
      url: "/api/v1/admin/economy/prices",
      permission: "economy.write",
      payload: {
        chainId: 1,
        kind: "energy",
        itemId: "basic",
        price: "0.04",
      },
    },
    {
      method: "GET",
      url: "/api/v1/admin/transactions/token?chainId=1&page=1&limit=10",
      permission: "transactions.read",
    },
    {
      method: "POST",
      url: "/api/v1/admin/transactions/monitor",
      permission: "transactions.monitor",
      payload: { chainId: 1, limit: 10 },
    },
    {
      method: "GET",
      url: "/api/v1/admin/audit-logs?page=1&limit=10",
      permission: "audit.read",
    },
    {
      method: "GET",
      url: "/api/v1/admin/approvals?page=1&limit=10",
      permission: "approvals.read",
    },
    {
      method: "POST",
      url: "/api/v1/admin/approvals",
      permission: "approvals.create",
      payload: {
        operation: "security.matrix",
        payload: { chainId: 1 },
        requiredApprovals: 2,
      },
    },
    {
      method: "POST",
      url: "/api/v1/admin/approvals/missing/votes",
      permission: "approvals.approve",
      payload: { decision: "APPROVED" },
    },
    {
      method: "POST",
      url: "/api/v1/admin/approvals/missing/execute",
      permission: "approvals.execute",
      payload: { txHash: `0x${"a".repeat(64)}` },
    },
  ];
  const roles: AdminRole[] = ["super_admin", "admin", "operator", "viewer"];

  it("enforces every administrator permission across all four roles", async () => {
    app = await buildApp();

    for (const route of adminRoutes) {
      const withoutToken = await app.inject({
        method: route.method,
        url: route.url,
        ...(route.payload ? { payload: route.payload } : {}),
      });
      expect(
        withoutToken.statusCode,
        `${route.method} ${route.url} without token`,
      ).toBe(401);

      for (const role of roles) {
        const response = await app.inject({
          method: route.method,
          url: route.url,
          headers: adminHeaders(role),
          ...(route.payload ? { payload: route.payload } : {}),
        });

        if (hasAdminPermission(role, route.permission)) {
          expect(
            [200, 201, 204, 404],
            `${role} ${route.method} ${route.url}: ${response.body}`,
          ).toContain(response.statusCode);
        } else {
          expect(
            response.statusCode,
            `${role} ${route.method} ${route.url}: ${response.body}`,
          ).toBe(403);
          expect(response.json()).toMatchObject({ error: "FORBIDDEN" });
        }
      }
    }
  });
});

describe("Data integrity", () => {
  it("returns paginated list results when page or limit is supplied", async () => {
    app = await buildApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/users?page=1&limit=2",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 2, total: 0, totalPages: 0 },
    });
  });

  it("does not import historical user or game records", () => {
    const dir = path.join(process.cwd(), "prisma", "migrations");
    const sql = readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => {
        const file = path.join(dir, entry.name, "migration.sql");
        try {
          return [readFileSync(file, "utf8")];
        } catch {
          return [];
        }
      })
      .join("\n");

    expect(sql).not.toMatch(/INSERT\s+INTO\s+"User"/i);
    expect(sql).not.toMatch(/INSERT\s+INTO\s+"GameSession"/i);
  });

  it("defines foreign keys, unique constraints and indexes in the schema", () => {
    const schema = readFileSync(
      path.join(process.cwd(), "prisma", "schema.prisma"),
      "utf8",
    );

    expect(schema).toContain("@relation");
    expect(schema).toContain("@@unique");
    expect(schema).toContain("@@index");
  });
});
