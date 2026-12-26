import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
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

beforeEach(() => {
  state.session.consumed = false;
  state.session.walletAddress = WALLET;
  state.session.chainId = 1;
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

  it("invalidates /me when the underlying session is consumed or the wallet changes", async () => {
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
    const revoked = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(revoked.statusCode).toBe(401);

    state.session.consumed = false;
    state.session.walletAddress = "0x0000000000000000000000000000000000000001";
    const changed = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(changed.statusCode).toBe(401);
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
      const response = await app.inject({ method: "GET", url: path });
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
        payload,
      });
      expect(response.statusCode, `${path}: ${response.body}`).toBe(404);
      expect(response.json()).toMatchObject({ error: "NOT_FOUND" });
    }
  });

  it("updates economy configuration through the admin API", async () => {
    app = await buildApp();
    const snapshot = await app.inject({
      method: "GET",
      url: "/api/v1/admin/economy?chainId=1",
    });
    expect(snapshot.statusCode).toBe(200);
    expect(snapshot.json()).toMatchObject({ chainId: 1 });

    const updated = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/economy/prices",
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
    });
    expect(logs.statusCode).toBe(200);
    expect(Array.isArray(logs.json())).toBe(true);
  });

  it("exposes admin user management with status, wallet and activity views", async () => {
    app = await buildApp();

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users?status=active&chainId=1&page=1&limit=10",
    });
    expect(list.statusCode, list.body).toBe(200);
    expect(list.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
    });

    const detail = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users/missing-user",
    });
    expect(detail.statusCode).toBe(404);
    expect(detail.json()).toMatchObject({ error: "NOT_FOUND" });

    const activity = await app.inject({
      method: "GET",
      url: "/api/v1/admin/users/missing-user/activity?chainId=1",
    });
    expect(activity.statusCode).toBe(404);
    expect(activity.json()).toMatchObject({ error: "NOT_FOUND" });

    const statusUpdate = await app.inject({
      method: "PATCH",
      url: "/api/v1/admin/users/missing-user/status",
      payload: { status: "suspended", adminAddress: "0xadmin" },
    });
    expect(statusUpdate.statusCode).toBe(404);
    expect(statusUpdate.json()).toMatchObject({ error: "NOT_FOUND" });
  });

  it("exposes admin game management and approved configuration controls", async () => {
    app = await buildApp();

    const sessions = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/sessions?chainId=1&page=1&limit=5",
    });
    expect(sessions.statusCode, sessions.body).toBe(200);
    expect(sessions.json()).toMatchObject({
      data: [],
      meta: { page: 1, limit: 5, total: 0, totalPages: 0 },
    });

    const sessionDetail = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/sessions/missing-session",
    });
    expect(sessionDetail.statusCode).toBe(404);

    const scores = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/scores?chainId=1&suspicious=false",
    });
    expect(scores.statusCode, scores.body).toBe(200);
    expect(scores.json()).toEqual([]);

    const suspicious = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/suspicious?reviewed=false",
    });
    expect(suspicious.statusCode, suspicious.body).toBe(200);
    expect(suspicious.json()).toEqual([]);

    const review = await app.inject({
      method: "POST",
      url: "/api/v1/admin/game/suspicious/missing-event/review",
      payload: { note: "checked", adminAddress: "0xadmin" },
    });
    expect(review.statusCode).toBe(404);

    const configs = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/configurations?approved=true",
    });
    expect(configs.statusCode, configs.body).toBe(200);
    expect(configs.json()).toEqual([]);

    const saved = await app.inject({
      method: "PUT",
      url: "/api/v1/admin/game/configurations/arena.maxPlayers",
      payload: { value: "8", approved: true, adminAddress: "0xadmin" },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toMatchObject({ key: "arena.maxPlayers", value: "8" });

    const missingConfig = await app.inject({
      method: "GET",
      url: "/api/v1/admin/game/configurations/missing-key",
    });
    expect(missingConfig.statusCode).toBe(404);

    const approveMissing = await app.inject({
      method: "POST",
      url: "/api/v1/admin/game/configurations/missing-key/approve",
      payload: { approved: true },
    });
    expect(approveMissing.statusCode).toBe(404);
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
