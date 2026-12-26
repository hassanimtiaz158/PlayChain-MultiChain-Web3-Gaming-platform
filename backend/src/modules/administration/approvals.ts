import type { Prisma } from "@prisma/client";
import {
  AppError,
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

export const APPROVAL_DECISIONS = ["APPROVED", "REJECTED"] as const;
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number];

export type ApprovalRequestFilter = {
  status?: string;
  operation?: string;
};

export type CreateApprovalInput = {
  operation: string;
  payload: unknown;
  requiredApprovals?: number;
};

const adminSummary = {
  select: { id: true, address: true, role: true },
} as const;

const approvalInclude = {
  createdBy: adminSummary,
  executedBy: adminSummary,
  approvals: {
    include: { admin: adminSummary },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.AdminApprovalRequestInclude;

function requireAdminId(actor: AdminActor): string {
  if (!actor.adminId) {
    throw new UnauthorizedError("Administrator authentication required");
  }
  return actor.adminId;
}

export class AdminApprovalService {
  /** Lists multisignature approval requests for on-chain administrative actions. */
  listRequests(filter: ApprovalRequestFilter = {}, pagination?: Pagination) {
    const where = {
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.operation ? { operation: filter.operation } : {}),
    };
    const orderBy = { createdAt: "desc" as const };

    if (!pagination) {
      return prisma.adminApprovalRequest.findMany({
        where,
        include: approvalInclude,
        orderBy,
      });
    }

    return Promise.all([
      prisma.adminApprovalRequest.findMany({
        ...paginationArgs(pagination),
        where,
        include: approvalInclude,
        orderBy,
      }),
      prisma.adminApprovalRequest.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  async findRequest(id: string) {
    const request = await prisma.adminApprovalRequest.findUnique({
      where: { id },
      include: approvalInclude,
    });
    if (!request) throw new NotFoundError("Approval request not found");
    return request;
  }

  /** Creates a pending multisignature approval request for a sensitive on-chain operation. */
  async createRequest(input: CreateApprovalInput, actor: AdminActor = {}) {
    const adminId = requireAdminId(actor);
    const operation = input.operation.trim();
    if (!operation) {
      throw new AppError(
        400,
        "OPERATION_REQUIRED",
        "Approval operation is required",
      );
    }
    const requiredApprovals = input.requiredApprovals ?? 2;
    if (requiredApprovals < 2 || requiredApprovals > 10) {
      throw new AppError(
        400,
        "INVALID_QUORUM",
        "Approval quorum must be between 2 and 10 administrators",
      );
    }

    return prisma.$transaction(async (tx) => {
      const request = await tx.adminApprovalRequest.create({
        data: {
          operation,
          payload: JSON.stringify(input.payload ?? {}),
          requiredApprovals,
          createdById: adminId,
        },
        include: approvalInclude,
      });
      await recordAdminAudit(
        "admin.approval.create",
        {
          requestId: request.id,
          operation,
          requiredApprovals,
        },
        actor,
        tx,
      );
      return request;
    });
  }

  /** Records an administrator's approval or rejection and advances the quorum. */
  async vote(
    requestId: string,
    input: { decision: ApprovalDecision; note?: string },
    actor: AdminActor = {},
  ) {
    const adminId = requireAdminId(actor);
    return prisma.$transaction(async (tx) => {
      const request = await tx.adminApprovalRequest.findUnique({
        where: { id: requestId },
        include: { approvals: true },
      });
      if (!request) throw new NotFoundError("Approval request not found");
      if (request.status !== "PENDING") {
        throw new AppError(
          409,
          "APPROVAL_NOT_PENDING",
          "Approval request is no longer pending",
        );
      }

      const existing = await tx.adminApprovalVote.findUnique({
        where: {
          requestId_adminId: { requestId, adminId },
        },
      });
      if (existing) {
        throw new AppError(
          409,
          "ALREADY_VOTED",
          "Administrator already voted on this request",
        );
      }

      await tx.adminApprovalVote.create({
        data: {
          requestId,
          adminId,
          decision: input.decision,
          note: input.note ?? null,
        },
      });
      const approvedCount =
        request.approvals.filter((vote) => vote.decision === "APPROVED")
          .length + (input.decision === "APPROVED" ? 1 : 0);
      const status =
        input.decision === "REJECTED"
          ? "REJECTED"
          : approvedCount >= request.requiredApprovals
            ? "APPROVED"
            : "PENDING";

      const updated = await tx.adminApprovalRequest.update({
        where: { id: requestId },
        data: { status },
        include: approvalInclude,
      });
      await recordAdminAudit(
        input.decision === "REJECTED"
          ? "admin.approval.reject"
          : "admin.approval.approve",
        {
          requestId,
          decision: input.decision,
          status,
          approvedCount,
          requiredApprovals: request.requiredApprovals,
        },
        actor,
        tx,
      );
      return updated;
    });
  }

  /** Records execution of an approved on-chain administrative operation. */
  async executeRequest(
    requestId: string,
    input: { txHash: string },
    actor: AdminActor = {},
  ) {
    const adminId = requireAdminId(actor);
    const txHash = input.txHash.toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(txHash)) {
      throw new AppError(
        400,
        "INVALID_TX_HASH",
        "A valid 32-byte transaction hash is required",
      );
    }

    return prisma.$transaction(async (tx) => {
      const request = await tx.adminApprovalRequest.findUnique({
        where: { id: requestId },
      });
      if (!request) throw new NotFoundError("Approval request not found");
      if (request.status !== "APPROVED") {
        throw new AppError(
          409,
          "APPROVAL_REQUIRED",
          "Operation must be fully approved before execution",
        );
      }

      const updated = await tx.adminApprovalRequest.update({
        where: { id: requestId },
        data: {
          status: "EXECUTED",
          executedById: adminId,
          executedAt: new Date(),
          executionTxHash: txHash,
        },
        include: approvalInclude,
      });
      await recordAdminAudit(
        "admin.approval.execute",
        { requestId, operation: request.operation, txHash },
        actor,
        tx,
      );
      return updated;
    });
  }
}
