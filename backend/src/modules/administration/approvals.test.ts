import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminApprovalService } from "./approvals.js";

const spies = vi.hoisted(() => ({
  requestCreate: vi.fn(),
  requestFindUnique: vi.fn(),
  requestFindMany: vi.fn(),
  requestCount: vi.fn(),
  requestUpdate: vi.fn(),
  voteCreate: vi.fn(),
  voteFindUnique: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    adminApprovalRequest: {
      create: spies.requestCreate,
      findUnique: spies.requestFindUnique,
      findMany: spies.requestFindMany,
      count: spies.requestCount,
      update: spies.requestUpdate,
    },
    adminApprovalVote: {
      create: spies.voteCreate,
      findUnique: spies.voteFindUnique,
    },
    adminAuditLog: {
      create: spies.auditCreate,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

const TX_HASH = `0x${"a".repeat(64)}`;

beforeEach(() => {
  vi.resetAllMocks();
  spies.requestCreate.mockImplementation(async ({ data }) => ({
    id: "approval-1",
    status: "PENDING",
    approvals: [],
    ...data,
  }));
  spies.requestFindUnique.mockResolvedValue(null);
  spies.requestFindMany.mockResolvedValue([]);
  spies.requestCount.mockResolvedValue(0);
  spies.requestUpdate.mockImplementation(async ({ data }) => ({
    id: "approval-1",
    ...data,
  }));
  spies.voteCreate.mockImplementation(async ({ data }) => ({
    id: "vote-1",
    ...data,
  }));
  spies.voteFindUnique.mockResolvedValue(null);
  spies.auditCreate.mockImplementation(async ({ data }) => ({
    id: "audit-1",
    ...data,
  }));
});

describe("AdminApprovalService", () => {
  it("lists approval requests with filters and pagination", async () => {
    const service = new AdminApprovalService();
    await expect(service.listRequests()).resolves.toEqual([]);
    expect(spies.requestFindMany).toHaveBeenCalledWith({
      where: {},
      include: expect.objectContaining({
        createdBy: { select: { id: true, address: true, role: true } },
        approvals: expect.any(Object),
      }),
      orderBy: { createdAt: "desc" },
    });

    spies.requestCount.mockResolvedValueOnce(3);
    const page = await service.listRequests(
      { status: "PENDING", operation: "treasury.withdraw" },
      { page: 2, limit: 2 },
    );
    expect(page).toMatchObject({
      data: [],
      meta: { page: 2, limit: 2, total: 3, totalPages: 2 },
    });
    expect(spies.requestFindMany).toHaveBeenLastCalledWith({
      skip: 2,
      take: 2,
      where: { status: "PENDING", operation: "treasury.withdraw" },
      include: expect.any(Object),
      orderBy: { createdAt: "desc" },
    });
  });

  it("finds a request or throws when missing", async () => {
    const service = new AdminApprovalService();
    await expect(service.findRequest("missing")).rejects.toMatchObject({
      statusCode: 404,
    });
    spies.requestFindUnique.mockResolvedValueOnce({
      id: "approval-1",
      operation: "treasury.withdraw",
    });
    await expect(service.findRequest("approval-1")).resolves.toMatchObject({
      id: "approval-1",
    });
  });

  it("creates pending requests with a valid quorum and records an audit entry", async () => {
    const service = new AdminApprovalService();
    const created = await service.createRequest(
      {
        operation: "  treasury.withdraw  ",
        payload: { chainId: 1, amount: "100" },
        requiredApprovals: 3,
      },
      { adminId: "admin-1" },
    );
    expect(created).toMatchObject({
      operation: "treasury.withdraw",
      requiredApprovals: 3,
      createdById: "admin-1",
      status: "PENDING",
    });
    expect(spies.requestCreate).toHaveBeenCalledWith({
      data: {
        operation: "treasury.withdraw",
        payload: JSON.stringify({ chainId: 1, amount: "100" }),
        requiredApprovals: 3,
        createdById: "admin-1",
      },
      include: expect.any(Object),
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.approval.create",
        payload: JSON.stringify({
          requestId: "approval-1",
          operation: "treasury.withdraw",
          requiredApprovals: 3,
        }),
      },
    });

    await expect(
      service.createRequest({ operation: "treasury.withdraw", payload: {} }),
    ).rejects.toMatchObject({ statusCode: 401 });
    await expect(
      service.createRequest(
        { operation: "   ", payload: {} },
        { adminId: "admin-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: "OPERATION_REQUIRED" });
    await expect(
      service.createRequest(
        { operation: "treasury.withdraw", payload: {}, requiredApprovals: 1 },
        { adminId: "admin-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_QUORUM" });
    await expect(
      service.createRequest(
        { operation: "treasury.withdraw", payload: {}, requiredApprovals: 11 },
        { adminId: "admin-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_QUORUM" });
  });

  it("records votes, enforces one vote per admin and advances quorum", async () => {
    const service = new AdminApprovalService();
    const pendingRequest = {
      id: "approval-1",
      operation: "treasury.withdraw",
      status: "PENDING",
      requiredApprovals: 2,
      approvals: [],
    };

    spies.requestFindUnique.mockResolvedValueOnce(pendingRequest);
    spies.requestFindUnique.mockResolvedValueOnce({
      ...pendingRequest,
      approvals: [{ decision: "APPROVED" }],
    });

    const first = await service.vote(
      "approval-1",
      { decision: "APPROVED", note: "checked" },
      { adminId: "admin-1" },
    );
    expect(first).toMatchObject({ status: "PENDING" });
    expect(spies.voteCreate).toHaveBeenCalledWith({
      data: {
        requestId: "approval-1",
        adminId: "admin-1",
        decision: "APPROVED",
        note: "checked",
      },
    });
    expect(spies.requestUpdate).toHaveBeenCalledWith({
      where: { id: "approval-1" },
      data: { status: "PENDING" },
      include: expect.any(Object),
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.approval.approve",
        payload: JSON.stringify({
          requestId: "approval-1",
          decision: "APPROVED",
          status: "PENDING",
          approvedCount: 1,
          requiredApprovals: 2,
        }),
      },
    });

    const second = await service.vote(
      "approval-1",
      { decision: "APPROVED" },
      { adminId: "admin-2" },
    );
    expect(second).toMatchObject({ status: "APPROVED" });
    expect(spies.requestUpdate).toHaveBeenLastCalledWith({
      where: { id: "approval-1" },
      data: { status: "APPROVED" },
      include: expect.any(Object),
    });
    expect(spies.auditCreate).toHaveBeenLastCalledWith({
      data: {
        adminId: "admin-2",
        action: "admin.approval.approve",
        payload: JSON.stringify({
          requestId: "approval-1",
          decision: "APPROVED",
          status: "APPROVED",
          approvedCount: 2,
          requiredApprovals: 2,
        }),
      },
    });
  });

  it("rejects requests and blocks duplicate, missing or closed votes", async () => {
    const service = new AdminApprovalService();
    const pendingRequest = {
      id: "approval-1",
      operation: "treasury.withdraw",
      status: "PENDING",
      requiredApprovals: 2,
      approvals: [],
    };

    spies.requestFindUnique.mockResolvedValueOnce(pendingRequest);
    const rejected = await service.vote(
      "approval-1",
      { decision: "REJECTED", note: "risk" },
      { adminId: "admin-1" },
    );
    expect(rejected).toMatchObject({ status: "REJECTED" });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "admin-1",
        action: "admin.approval.reject",
        payload: expect.stringContaining('"status":"REJECTED"'),
      },
    });

    spies.requestFindUnique.mockResolvedValueOnce(pendingRequest);
    spies.voteFindUnique.mockResolvedValueOnce({ id: "vote-existing" });
    await expect(
      service.vote(
        "approval-1",
        { decision: "APPROVED" },
        { adminId: "admin-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: "ALREADY_VOTED" });

    spies.requestFindUnique.mockResolvedValueOnce({
      ...pendingRequest,
      status: "APPROVED",
    });
    await expect(
      service.vote(
        "approval-1",
        { decision: "APPROVED" },
        { adminId: "admin-2" },
      ),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "APPROVAL_NOT_PENDING",
    });

    spies.requestFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.vote("missing", { decision: "APPROVED" }, { adminId: "admin-2" }),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      service.vote("approval-1", { decision: "APPROVED" }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("executes only approved requests with a valid transaction hash", async () => {
    const service = new AdminApprovalService();

    await expect(
      service.executeRequest(
        "approval-1",
        { txHash: "0xbad" },
        { adminId: "super-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_TX_HASH" });

    await expect(
      service.executeRequest("approval-1", { txHash: TX_HASH }),
    ).rejects.toMatchObject({ statusCode: 401 });

    spies.requestFindUnique.mockResolvedValueOnce(null);
    await expect(
      service.executeRequest(
        "missing",
        { txHash: TX_HASH },
        { adminId: "super-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 404 });

    spies.requestFindUnique.mockResolvedValueOnce({
      id: "approval-1",
      operation: "treasury.withdraw",
      status: "PENDING",
    });
    await expect(
      service.executeRequest(
        "approval-1",
        { txHash: TX_HASH },
        { adminId: "super-1" },
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: "APPROVAL_REQUIRED" });

    spies.requestFindUnique.mockResolvedValueOnce({
      id: "approval-1",
      operation: "treasury.withdraw",
      status: "APPROVED",
    });
    const executed = await service.executeRequest(
      "approval-1",
      { txHash: TX_HASH.toUpperCase().replace("0X", "0x") },
      { adminId: "super-1" },
    );
    expect(executed).toMatchObject({
      status: "EXECUTED",
      executedById: "super-1",
      executionTxHash: TX_HASH,
    });
    expect(spies.requestUpdate).toHaveBeenCalledWith({
      where: { id: "approval-1" },
      data: {
        status: "EXECUTED",
        executedById: "super-1",
        executedAt: expect.any(Date),
        executionTxHash: TX_HASH,
      },
      include: expect.any(Object),
    });
    expect(spies.auditCreate).toHaveBeenCalledWith({
      data: {
        adminId: "super-1",
        action: "admin.approval.execute",
        payload: JSON.stringify({
          requestId: "approval-1",
          operation: "treasury.withdraw",
          txHash: TX_HASH,
        }),
      },
    });
  });
});
