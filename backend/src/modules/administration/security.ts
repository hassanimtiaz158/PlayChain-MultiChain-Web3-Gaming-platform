import { randomUUID } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { verifyMessage } from "viem";
import { env } from "../../config/env.js";
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "../../lib/errors.js";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../../lib/pagination.js";
import { prisma } from "../../lib/prisma.js";
import { recordAdminAudit, type AdminActor } from "./audit.js";

export const ADMIN_ROLES = [
  "super_admin",
  "admin",
  "operator",
  "viewer",
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_PERMISSIONS = [
  "admin.read",
  "admins.manage",
  "users.read",
  "users.write",
  "game.read",
  "game.write",
  "economy.read",
  "economy.write",
  "transactions.read",
  "transactions.monitor",
  "audit.read",
  "approvals.read",
  "approvals.create",
  "approvals.approve",
  "approvals.execute",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set(ADMIN_PERMISSIONS),
  admin: new Set<AdminPermission>([
    "admin.read",
    "users.read",
    "users.write",
    "game.read",
    "game.write",
    "economy.read",
    "economy.write",
    "transactions.read",
    "transactions.monitor",
    "audit.read",
    "approvals.read",
    "approvals.create",
    "approvals.approve",
  ]),
  operator: new Set<AdminPermission>([
    "admin.read",
    "users.read",
    "game.read",
    "game.write",
    "economy.read",
    "transactions.read",
    "transactions.monitor",
    "audit.read",
    "approvals.read",
  ]),
  viewer: new Set<AdminPermission>([
    "admin.read",
    "users.read",
    "game.read",
    "economy.read",
    "transactions.read",
    "audit.read",
    "approvals.read",
  ]),
};

export function isAdminRole(value: unknown): value is AdminRole {
  return (
    typeof value === "string" &&
    (ADMIN_ROLES as readonly string[]).includes(value)
  );
}

export function assertAdminRole(value: string): AdminRole {
  if (!isAdminRole(value)) {
    throw new AppError(
      400,
      "INVALID_ADMIN_ROLE",
      "Unsupported administrator role",
    );
  }
  return value;
}

export function hasAdminPermission(
  role: string,
  permission: AdminPermission,
): boolean {
  return isAdminRole(role) && ROLE_PERMISSIONS[role].has(permission);
}

export function adminPermissions(role: string): AdminPermission[] {
  if (!isAdminRole(role)) return [];
  return ADMIN_PERMISSIONS.filter((permission) =>
    ROLE_PERMISSIONS[role].has(permission),
  );
}

export type AdminContext = {
  admin: {
    id: string;
    address: string;
    role: AdminRole;
    lastLoginAt: Date | null;
  };
  sessionId: string;
};

type AdminJwtPayload = {
  type?: string;
  adminId?: string;
  address?: string;
  role?: string;
  sessionId?: string;
};

declare module "fastify" {
  interface FastifyRequest {
    adminContext?: AdminContext;
  }
}

export async function authenticateAdmin(
  request: FastifyRequest,
): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    throw new UnauthorizedError("Invalid or expired administrator session");
  }

  const payload = request.user as AdminJwtPayload;
  if (payload.type !== "admin" || !payload.adminId || !payload.sessionId) {
    throw new UnauthorizedError("Administrator authentication required");
  }

  const session = await prisma.adminAuthSession.findUnique({
    where: { id: payload.sessionId },
    include: { admin: true },
  });
  if (
    !session ||
    session.revokedAt ||
    session.adminId !== payload.adminId ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    throw new UnauthorizedError("Invalid or expired administrator session");
  }
  if (!isAdminRole(session.admin.role)) {
    throw new ForbiddenError("Administrator role is not recognized");
  }

  request.adminContext = {
    admin: {
      id: session.admin.id,
      address: session.admin.address,
      role: session.admin.role,
      lastLoginAt: session.admin.lastLoginAt ?? null,
    },
    sessionId: session.id,
  };
}

export function requireAdminPermission(permission: AdminPermission) {
  return async function enforceAdminPermission(
    request: FastifyRequest,
  ): Promise<void> {
    const context = request.adminContext;
    if (!context) {
      throw new UnauthorizedError("Administrator authentication required");
    }
    if (!hasAdminPermission(context.admin.role, permission)) {
      throw new ForbiddenError(
        `Administrator role ${context.admin.role} lacks ${permission}`,
      );
    }
  };
}

export function adminGuard(permission: AdminPermission) {
  return [authenticateAdmin, requireAdminPermission(permission)];
}

export function currentAdminActor(request: FastifyRequest): AdminActor {
  const context = request.adminContext;
  if (!context) {
    throw new UnauthorizedError("Administrator authentication required");
  }
  return { adminId: context.admin.id };
}

export function buildAdminAuthMessage(address: string, nonce: string): string {
  return `PlayChain administrator authentication\nAdmin: ${address}\nNonce: ${nonce}`;
}

export class AdminAuthService {
  /** Creates a single-use wallet-signature challenge for a registered admin. */
  async createChallenge(address: string) {
    const admin = await prisma.adminUser.findFirst({
      where: { address: { equals: address, mode: "insensitive" } },
    });
    if (!admin) throw new UnauthorizedError("Admin access required");

    const nonce = randomUUID();
    const expiresAt = new Date(Date.now() + env.ADMIN_NONCE_TTL_SECONDS * 1000);
    await prisma.adminAuthChallenge.create({
      data: { adminId: admin.id, nonce, expiresAt },
    });
    return {
      nonce,
      message: buildAdminAuthMessage(admin.address, nonce),
      expiresAt,
    };
  }

  /** Verifies the admin wallet signature and issues a persisted admin session. */
  async verify(input: { address: string; nonce: string; signature: string }) {
    const challenge = await prisma.adminAuthChallenge.findUnique({
      where: { nonce: input.nonce },
      include: { admin: true },
    });
    if (
      !challenge ||
      challenge.consumed ||
      challenge.expiresAt.getTime() <= Date.now()
    ) {
      throw new UnauthorizedError("Invalid or expired administrator nonce");
    }
    if (challenge.admin.address.toLowerCase() !== input.address.toLowerCase()) {
      throw new UnauthorizedError(
        "Administrator nonce does not match wallet address",
      );
    }

    const valid = await verifyMessage({
      address: input.address as `0x${string}`,
      message: buildAdminAuthMessage(challenge.admin.address, challenge.nonce),
      signature: input.signature as `0x${string}`,
    }).catch(() => false);
    if (!valid) throw new UnauthorizedError("Invalid administrator signature");

    const expiresAt = new Date(
      Date.now() + env.ADMIN_SESSION_TTL_SECONDS * 1000,
    );
    return prisma.$transaction(async (tx) => {
      await tx.adminAuthChallenge.update({
        where: { id: challenge.id },
        data: { consumed: true },
      });
      const session = await tx.adminAuthSession.create({
        data: { adminId: challenge.adminId, expiresAt },
      });
      const admin = await tx.adminUser.update({
        where: { id: challenge.adminId },
        data: { lastLoginAt: new Date() },
      });
      await recordAdminAudit(
        "admin.auth.login",
        {
          sessionId: session.id,
          address: challenge.admin.address,
        },
        { adminId: challenge.adminId },
        tx,
      );
      return { admin, session };
    });
  }

  async logout(adminId: string, sessionId: string) {
    return prisma.$transaction(async (tx) => {
      const session = await tx.adminAuthSession.findUnique({
        where: { id: sessionId },
      });
      if (!session || session.adminId !== adminId) {
        throw new NotFoundError("Administrator session not found");
      }
      await tx.adminAuthSession.update({
        where: { id: sessionId },
        data: { revokedAt: new Date() },
      });
      await recordAdminAudit(
        "admin.auth.logout",
        { sessionId },
        { adminId },
        tx,
      );
      return { success: true };
    });
  }

  async me(adminId: string) {
    const admin = await prisma.adminUser.findUnique({
      where: { id: adminId },
      select: {
        id: true,
        address: true,
        role: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    if (!admin) throw new NotFoundError("Admin user not found");
    return admin;
  }
}

export type AuditLogFilter = {
  action?: string;
  adminId?: string;
  from?: Date;
  to?: Date;
};

export type AdminSessionFilter = {
  adminId?: string;
  active?: boolean;
};

export class AdminSecurityService {
  /** Lists administrator accounts and roles. */
  listAdmins() {
    return prisma.adminUser.findMany({
      select: {
        id: true,
        address: true,
        role: true,
        lastLoginAt: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });
  }

  /** Changes an administrator role, protecting the last super administrator. */
  async updateRole(adminId: string, role: string, actor: AdminActor = {}) {
    const nextRole = assertAdminRole(role);
    return prisma.$transaction(async (tx) => {
      const existing = await tx.adminUser.findUnique({
        where: { id: adminId },
      });
      if (!existing) throw new NotFoundError("Admin user not found");

      if (existing.role === "super_admin" && nextRole !== "super_admin") {
        const superAdmins = await tx.adminUser.count({
          where: { role: "super_admin" },
        });
        if (superAdmins <= 1) {
          throw new AppError(
            409,
            "LAST_SUPER_ADMIN",
            "Cannot demote the last super administrator",
          );
        }
      }

      const updated = await tx.adminUser.update({
        where: { id: adminId },
        data: { role: nextRole },
        select: {
          id: true,
          address: true,
          role: true,
          lastLoginAt: true,
          createdAt: true,
        },
      });
      await recordAdminAudit(
        "admin.role.update",
        { adminId, previousRole: existing.role, role: nextRole },
        actor,
        tx,
      );
      return updated;
    });
  }

  /** Lists audit logs with action, admin and date filters. */
  listAuditLogs(filter: AuditLogFilter | string = {}, pagination?: Pagination) {
    const normalized = typeof filter === "string" ? { action: filter } : filter;
    const where = {
      ...(normalized.action ? { action: normalized.action } : {}),
      ...(normalized.adminId ? { adminId: normalized.adminId } : {}),
      ...(normalized.from || normalized.to
        ? {
            createdAt: {
              ...(normalized.from ? { gte: normalized.from } : {}),
              ...(normalized.to ? { lte: normalized.to } : {}),
            },
          }
        : {}),
    };
    const include = {
      admin: { select: { id: true, address: true, role: true } },
    };
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.adminAuditLog.findMany({ where, include, orderBy });
    }

    return Promise.all([
      prisma.adminAuditLog.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.adminAuditLog.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Lists persisted administrator sessions, optionally active only. */
  listSessions(filter: AdminSessionFilter = {}, pagination?: Pagination) {
    const now = new Date();
    const where = {
      ...(filter.adminId ? { adminId: filter.adminId } : {}),
      ...(filter.active === true
        ? { revokedAt: null, expiresAt: { gt: now } }
        : filter.active === false
          ? {
              OR: [{ revokedAt: { not: null } }, { expiresAt: { lte: now } }],
            }
          : {}),
    };
    const include = {
      admin: { select: { id: true, address: true, role: true } },
    };
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.adminAuthSession.findMany({ where, include, orderBy });
    }

    return Promise.all([
      prisma.adminAuthSession.findMany({
        ...paginationArgs(pagination),
        where,
        include,
        orderBy,
      }),
      prisma.adminAuthSession.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  /** Revokes an administrator session immediately. */
  async revokeSession(sessionId: string, actor: AdminActor = {}) {
    return prisma.$transaction(async (tx) => {
      const session = await tx.adminAuthSession.findUnique({
        where: { id: sessionId },
      });
      if (!session) throw new NotFoundError("Administrator session not found");
      if (session.revokedAt) {
        throw new AppError(
          409,
          "SESSION_ALREADY_REVOKED",
          "Administrator session is already revoked",
        );
      }
      const updated = await tx.adminAuthSession.update({
        where: { id: sessionId },
        data: { revokedAt: new Date() },
      });
      await recordAdminAudit(
        "admin.session.revoke",
        { sessionId, adminId: session.adminId },
        actor,
        tx,
      );
      return updated;
    });
  }
}
