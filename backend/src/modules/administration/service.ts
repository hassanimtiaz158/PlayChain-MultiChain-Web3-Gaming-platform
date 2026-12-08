import { prisma } from "../../lib/prisma.js";

export class AdministrationService {
  users() {
    return prisma.user.findMany();
  }

  transactions() {
    return prisma.tokenTransaction.findMany();
  }

  auditLogs() {
    return prisma.adminAuditLog.findMany();
  }
}
