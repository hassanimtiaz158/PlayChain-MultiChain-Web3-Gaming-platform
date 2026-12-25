import type { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";

export type AdminActor = {
  adminId?: string;
  adminAddress?: string;
};

/**
 * Resolves an administrator record and appends an immutable audit entry.
 * When no admin identity is supplied, a reserved system actor is used so
 * every configuration change is still recorded.
 */
export async function recordAdminAudit(
  action: string,
  payload: unknown,
  actor: AdminActor = {},
  tx: typeof prisma | Prisma.TransactionClient = prisma,
) {
  let adminId = actor.adminId;
  if (!adminId && actor.adminAddress) {
    const admin = await tx.adminUser.findUnique({
      where: { address: actor.adminAddress },
    });
    if (admin) adminId = admin.id;
  }
  if (!adminId) {
    const system = await tx.adminUser.upsert({
      where: { address: "system" },
      create: { address: "system", role: "system" },
      update: {},
    });
    adminId = system.id;
  }

  return tx.adminAuditLog.create({
    data: {
      adminId,
      action,
      payload: JSON.stringify(payload),
    },
  });
}
