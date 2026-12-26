import type { FastifyRequest } from "fastify";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminGuard,
  adminPermissions,
  AdminAuthService,
  AdminSecurityService,
  assertAdminRole,
  authenticateAdmin,
  currentAdminActor,
  hasAdminPermission,
} from "./security.js";

const spies = vi.hoisted(() => ({
  adminFindFirst: vi.fn(),
  adminFindUnique: vi.fn(),
  adminFindMany: vi.fn(),
  adminCount: vi.fn(),
  adminUpdate: vi.fn(),
  challengeCreate: vi.fn(),
  challengeFindUnique: vi.fn(),
  challengeUpdate: vi.fn(),
  sessionCreate: vi.fn(),
  sessionFindUnique: vi.fn(),
  sessionFindMany: vi.fn(),
  sessionCount: vi.fn(),
  sessionUpdate: vi.fn(),
  auditCreate: vi.fn(),
  auditFindMany: vi.fn(),
  auditCount: vi.fn(),
  verifyMessage: vi.fn(),
}));

vi.mock("../../config/env.js", () => ({
  env: {
    ADMIN_NONCE_TTL_SECONDS: 300,
    ADMIN_SESSION_TTL_SECONDS: 1800,
  },
}));

vi.mock("viem", () => ({ verifyMessage: spies.verifyMessage }));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    adminUser: {
      findFirst: spies.adminFindFirst,
      findUnique: spies.adminFindUnique,
      findMany: spies.adminFindMany,
      count: spies.adminCount,
      update: spies.adminUpdate,
    },
    adminAuthChallenge: {
      create: spies.challengeCreate,
      findUnique: spies.challengeFindUnique,
      update: spies.challengeUpdate,
    },
    adminAuthSession: {
      create: spies.sessionCreate,
      findUnique: spies.sessionFindUnique,
      findMany: spies.sessionFindMany,
      count: spies.sessionCount,
      update: spies.sessionUpdate,
    },
    adminAuditLog: {
      create: spies.auditCreate,
      findMany: spies.auditFindMany,
      count: spies.auditCount,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

const admin = {
  id: "admin-1",
  address: "0xAdmin",
  role: "admin",
  lastLoginAt: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  spies.adminFindFirst.mockResolvedValue(admin);
  spies.adminFindUnique.mockResolvedValue(admin);
  spies.adminFindMany.mockResolvedValue([]);
  spies.adminCount.mockResolvedValue(2);
  spies.adminUpdate.mockImplementation(async ({ data }) => ({
    ...admin,
    ...data,
  }));
  spies.challengeCreate.mockImplementation(async ({ data }) => ({
    id: "challenge-1",
    ...data,
  }));
  spies.challengeFindUnique.mockResolvedValue({
    id: "challenge-1",
    adminId: "admin-1",
    nonce: "nonce-1",
    consumed: false,
    expiresAt: new Date(Date.now() + 60_000),
    admin,
  });
  spies.challengeUpdate.mockResolvedValue({ id: "challenge-1" });
  spies.sessionCreate.mockImplementation(async ({ data }) => ({
    id: "admin-session-1",
    ...data,
  }));
  spies.sessionFindUnique.mockResolvedValue({
    id: "admin-session-1",
    adminId: "admin-1",
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
    admin,
  });
  spies.sessionFindMany.mockResolvedValue([]);
  spies.sessionCount.mockResolvedValue(0);
  spies.sessionUpdate.mockResolvedValue({
    id: "admin-session-1",
    revokedAt: new Date(),
  });
  spies.auditCreate.mockImplementation(async ({ data }) => ({
    id: "audit-1",
    ...data,
  }));
  spies.auditFindMany.mockResolvedValue([]);
  spies.auditCount.mockResolvedValue(0);
  spies.verifyMessage.mockResolvedValue(true);
});

describe("Admin roles and permissions", () => {
  it("enforces role-based permissions across super admin, admin, operator and viewer", () => {
    expect(hasAdminPermission("super_admin", "admins.manage")).toBe(true);
    expect(hasAdminPermission("super_admin", "approvals.execute")).toBe(true);
    expect(hasAdminPermission("admin", "economy.write")).toBe(true);
    expect(hasAdminPermission("admin", "approvals.execute")).toBe(false);
    expect(hasAdminPermission("operator", "transactions.monitor")).toBe(true);
    expect(hasAdminPermission("operator", "economy.write")).toBe(false);
    expect(hasAdminPermission("operator", "approvals.create")).toBe(false);
    expect(hasAdminPermission("viewer", "game.read")).toBe(true);
    expect(hasAdminPermission("viewer", "game.write")).toBe(false);
    expect(hasAdminPermission("unknown", "game.read")).toBe(false);

    expect(adminPermissions("viewer")).toContain("transactions.read");
    expect(adminPermissions("viewer")).not.toContain("economy.write");
    expect(adminPermissions("unknown")).toEqual([]);
    expect(assertAdminRole("operator")).toBe("operator");
    expect(() => assertAdminRole("owner")).toThrow(/Unsupported/);
  });

  it("authenticates admin JWTs against active persisted sessions and permissions", async () => {
    const request = {
      jwtVerify: vi.fn().mockResolvedValue(undefined),
      user: { type: "admin", adminId: "admin-1", sessionId: "admin-session-1" },
    } as unknown as FastifyRequest;

    await authenticateAdmin(request);
    expect(request.adminContext).toMatchObject({
      admin: { id: "admin-1", role: "admin" },
      sessionId: "admin-session-1",
    });
    expect(currentAdminActor(request)).toEqual({ adminId: "admin-1" });

    const viewerRequest = {
      jwtVerify: vi.fn().mockResolvedValue(undefined),
      user: { type: "admin", adminId: "admin-1", sessionId: "admin-session-1" },
    } as unknown as FastifyRequest;
    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "admin-session-1",
      adminId: "admin-1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      admin: { ...admin, role: "viewer" },
    });
    await authenticateAdmin(viewerRequest);
    const enforceWrite = requireAdminPermissionForTest("economy.write");
    await expect(enforceWrite(viewerRequest)).rejects.toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN",
    });

    const invalidRequest = {
      jwtVerify: vi.fn().mockRejectedValue(new Error("bad token")),
      user: {},
    } as unknown as FastifyRequest;
    await expect(authenticateAdmin(invalidRequest)).rejects.toMatchObject({
      statusCode: 401,
    });

    const nonAdminRequest = {
      jwtVerify: vi.fn().mockResolvedValue(undefined),
      user: { sub: "user-1" },
    } as unknown as FastifyRequest;
    await expect(authenticateAdmin(nonAdminRequest)).rejects.toMatchObject({
      statusCode: 401,
    });

    const revokedRequest = {
      jwtVerify: vi.fn().mockResolvedValue(undefined),
      user: { type: "admin", adminId: "admin-1", sessionId: "admin-session-1" },
    } as unknown as FastifyRequest;
    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "admin-session-1",
      adminId: "admin-1",
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(),
      admin,
    });
    await expect(authenticateAdmin(revokedRequest)).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(adminGuard("admin.read")).toHaveLength(2);
  });
});

function requireAdminPermissionForTest(
  permission: Parameters<typeof adminGuard>[0],
) {
  return adminGuard(permission)[1];
}

describe("Admin strong authentication", () => {
  it("creates wallet-signature challenges only for registered admins", async () => {
    const auth = new AdminAuthService();
    const challenge = await auth.createChallenge("0xadmin");
    expect(challenge).toMatchObject({
      nonce: expect.any(String),
      message: expect.stringContaining("PlayChain administrator auth"),
      expiresAt: expect.any(Date),
    });
    expect(spies.adminFindFirst).toHaveBeenCalledWith({
      where: { address: { equals: "0xadmin", mode: "insensitive" } },
    });
    expect(spies.challengeCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        nonce: challenge.nonce,
        expiresAt: challenge.expiresAt,
      },
    });

    spies.adminFindFirst.mockResolvedValueOnce(null);
    await expect(auth.createChallenge("0xunknown")).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it("verifies admin signatures, persists sessions and writes audit entries", async () => {
    const auth = new AdminAuthService();
    const result = await auth.verify({
      address: "0xadmin",
      nonce: "nonce-1",
      signature: "0xsig",
    });

    expect(result.admin).toMatchObject({ id: "admin-1" });
    expect(result.session).toMatchObject({ id: "admin-session-1" });
    expect(spies.verifyMessage).toHaveBeenCalledWith({
      address: "0xadmin",
      message: expect.stringContaining("Nonce: nonce-1"),
      signature: "0xsig",
    });
    expect(spies.challengeUpdate).toHaveBeenCalledWith({
      where: { id: "challenge-1" },
      data: { consumed: true },
    });
    expect(spies.adminUpdate).toHaveBeenCalledWith({
      where: { id: "admin-1" },
      data: { lastLoginAt: expect.any(Date) },
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.auth.login",
        payload: expect.stringContaining('"sessionId":"admin-session-1"'),
      },
    });

    spies.verifyMessage.mockResolvedValueOnce(false);
    await expect(
      auth.verify({
        address: "0xadmin",
        nonce: "nonce-1",
        signature: "0xbad",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    spies.challengeFindUnique.mockResolvedValueOnce({
      id: "challenge-1",
      adminId: "admin-1",
      nonce: "nonce-1",
      consumed: true,
      expiresAt: new Date(Date.now() + 60_000),
      admin,
    });
    await expect(
      auth.verify({
        address: "0xadmin",
        nonce: "nonce-1",
        signature: "0xsig",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    spies.challengeFindUnique.mockResolvedValueOnce({
      id: "challenge-1",
      adminId: "admin-1",
      nonce: "nonce-1",
      consumed: false,
      expiresAt: new Date(Date.now() - 1000),
      admin,
    });
    await expect(
      auth.verify({
        address: "0xadmin",
        nonce: "nonce-1",
        signature: "0xsig",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    spies.challengeFindUnique.mockResolvedValueOnce({
      id: "challenge-1",
      adminId: "admin-1",
      nonce: "nonce-1",
      consumed: false,
      expiresAt: new Date(Date.now() + 60_000),
      admin: { ...admin, address: "0xother" },
    });
    await expect(
      auth.verify({
        address: "0xadmin",
        nonce: "nonce-1",
        signature: "0xsig",
      }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("logs out admin sessions and returns current admin profile", async () => {
    const auth = new AdminAuthService();
    await expect(auth.logout("admin-1", "admin-session-1")).resolves.toEqual({
      success: true,
    });
    expect(spies.sessionUpdate).toHaveBeenCalledWith({
      where: { id: "admin-session-1" },
      data: { revokedAt: expect.any(Date) },
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.auth.logout",
        payload: expect.stringContaining("admin-session-1"),
      },
    });

    await expect(
      auth.logout("other-admin", "admin-session-1"),
    ).rejects.toMatchObject({ statusCode: 404 });

    spies.adminFindUnique.mockResolvedValueOnce({
      id: "admin-1",
      address: "0xAdmin",
      role: "admin",
      lastLoginAt: null,
      createdAt: new Date(),
    });
    await expect(auth.me("admin-1")).resolves.toMatchObject({
      id: "admin-1",
      role: "admin",
    });
  });
});

describe("AdminSecurityService", () => {
  it("updates roles while protecting the last super administrator", async () => {
    const service = new AdminSecurityService();
    spies.adminFindUnique.mockResolvedValueOnce({
      id: "admin-1",
      address: "0xAdmin",
      role: "admin",
    });
    const updated = await service.updateRole("admin-1", "operator", {
      adminId: "super-1",
    });
    expect(updated).toMatchObject({ role: "operator" });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "super-1",
        action: "admin.role.update",
        payload: expect.stringContaining('"previousRole":"admin"'),
      },
    });

    spies.adminFindUnique.mockResolvedValueOnce({
      id: "super-1",
      address: "0xSuper",
      role: "super_admin",
    });
    spies.adminCount.mockResolvedValueOnce(1);
    await expect(
      service.updateRole("super-1", "admin", { adminId: "super-1" }),
    ).rejects.toMatchObject({ statusCode: 409, code: "LAST_SUPER_ADMIN" });

    spies.adminFindUnique.mockResolvedValueOnce(null);
    await expect(service.updateRole("missing", "admin")).rejects.toMatchObject({
      statusCode: 404,
    });
    await expect(service.updateRole("admin-1", "owner")).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_ADMIN_ROLE",
    });
  });

  it("lists audit logs and sessions with filters and pagination", async () => {
    const service = new AdminSecurityService();
    const from = new Date("2026-01-01");
    const to = new Date("2026-01-02");
    spies.auditCount.mockResolvedValueOnce(1);
    const logs = await service.listAuditLogs(
      { action: "economy.price.update", adminId: "admin-1", from, to },
      { page: 2, limit: 5 },
    );
    expect(logs).toMatchObject({
      data: [],
      meta: { page: 2, limit: 5, total: 1, totalPages: 1 },
    });
    expect(spies.auditFindMany).toHaveBeenCalledWith({
      skip: 5,
      take: 5,
      where: {
        action: "economy.price.update",
        adminId: "admin-1",
        createdAt: { gte: from, lte: to },
      },
      include: {
        admin: { select: { id: true, address: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    spies.sessionCount.mockResolvedValueOnce(1);
    await service.listSessions(
      { adminId: "admin-1", active: true },
      { page: 1, limit: 10 },
    );
    expect(spies.sessionFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 10,
      where: {
        adminId: "admin-1",
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      },
      include: {
        admin: { select: { id: true, address: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    });
  });

  it("revokes sessions and rejects missing or already revoked sessions", async () => {
    const service = new AdminSecurityService();
    const revoked = await service.revokeSession("admin-session-1", {
      adminId: "super-1",
    });
    expect(revoked).toMatchObject({ revokedAt: expect.any(Date) });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "super-1",
        action: "admin.session.revoke",
        payload: expect.stringContaining('"adminId":"admin-1"'),
      },
    });

    spies.sessionFindUnique.mockResolvedValueOnce(null);
    await expect(service.revokeSession("missing")).rejects.toMatchObject({
      statusCode: 404,
    });

    spies.sessionFindUnique.mockResolvedValueOnce({
      id: "admin-session-1",
      adminId: "admin-1",
      revokedAt: new Date(),
    });
    await expect(
      service.revokeSession("admin-session-1"),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "SESSION_ALREADY_REVOKED",
    });
  });
});
