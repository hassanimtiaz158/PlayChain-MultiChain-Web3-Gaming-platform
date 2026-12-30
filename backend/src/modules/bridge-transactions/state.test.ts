import { beforeEach, describe, expect, it, vi } from "vitest";
import { BRIDGE_STATUSES } from "../../blockchain/bridge-config.js";
import { AppError } from "../../lib/errors.js";
import {
  assertBridgeStatus,
  assertTransition,
  canTransition,
} from "./state.js";
import { BridgeTransactionService } from "./service.js";

const spies = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock("../../lib/prisma.js", () => {
  const prisma = {
    bridgeTransaction: {
      findUnique: spies.findUnique,
      update: spies.update,
    },
  };
  return {
    prisma: {
      ...prisma,
      $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma),
    },
  };
});

beforeEach(() => {
  vi.clearAllMocks();
  spies.findUnique.mockResolvedValue({
    id: "bridge-1",
    status: "CREATED",
    sourceTx: null,
    destTx: null,
  });
  spies.update.mockImplementation(async ({ data }: { data: unknown }) => ({
    id: "bridge-1",
    ...(data as object),
  }));
});

describe("Bridge state machine", () => {
  it("defines all PRD statuses", () => {
    expect(BRIDGE_STATUSES).toEqual([
      "CREATED",
      "SOURCE_PENDING",
      "SOURCE_CONFIRMED",
      "MESSAGE_PENDING",
      "DESTINATION_PENDING",
      "COMPLETED",
      "FAILED",
      "RETRY_REQUIRED",
      "REFUND_PENDING",
      "REFUNDED",
    ]);
  });

  it("allows the happy path and failure/recovery transitions", () => {
    expect(canTransition("CREATED", "SOURCE_PENDING")).toBe(true);
    expect(canTransition("DESTINATION_PENDING", "COMPLETED")).toBe(true);
    expect(canTransition("FAILED", "REFUND_PENDING")).toBe(true);
    expect(canTransition("RETRY_REQUIRED", "SOURCE_PENDING")).toBe(true);
    expect(canTransition("REFUND_PENDING", "REFUNDED")).toBe(true);
  });

  it("rejects invalid and terminal transitions", () => {
    expect(() => assertTransition("COMPLETED", "SOURCE_PENDING")).toThrow(
      AppError,
    );
    expect(() => assertTransition("REFUNDED", "FAILED")).toThrow(AppError);
    expect(() => assertBridgeStatus("UNKNOWN")).toThrow(AppError);
  });

  it("updates status and retry metadata through the service", async () => {
    const service = new BridgeTransactionService();
    const result = await service.transition("bridge-1", {
      status: "SOURCE_PENDING",
      sourceTx: "0xsource",
    });

    expect(spies.update).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      status: "SOURCE_PENDING",
      sourceTx: "0xsource",
    });
  });

  it("increments attempts on retry and refuses invalid transitions", async () => {
    const service = new BridgeTransactionService();
    spies.findUnique.mockResolvedValue({
      id: "bridge-1",
      status: "SOURCE_PENDING",
      sourceTx: null,
      destTx: null,
    });
    await service.transition("bridge-1", { status: "RETRY_REQUIRED" });
    expect(spies.update.mock.calls[0][0].data.attempts).toEqual({
      increment: 1,
    });

    spies.update.mockClear();
    spies.findUnique.mockResolvedValue({
      id: "bridge-1",
      status: "FAILED",
      sourceTx: null,
      destTx: null,
    });
    await service.retry("bridge-1", "source");
    expect(spies.update.mock.calls[0][0].data.attempts).toEqual({
      increment: 1,
    });

    spies.findUnique.mockResolvedValue({
      id: "bridge-1",
      status: "COMPLETED",
      sourceTx: null,
      destTx: null,
    });
    await expect(
      service.transition("bridge-1", { status: "SOURCE_PENDING" }),
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("handles failures, retries, refunds, delays and reconciliation", async () => {
    const service = new BridgeTransactionService();
    const base = {
      id: "bridge-1",
      sourceTx: null,
      destTx: null,
    };

    spies.findUnique.mockResolvedValue({ ...base, status: "CREATED" });
    await service.fail("bridge-1", "rpc timeout");
    expect(spies.update.mock.calls.at(-1)?.[0].data).toMatchObject({
      status: "FAILED",
      lastError: "rpc timeout",
    });

    spies.findUnique.mockResolvedValue({ ...base, status: "FAILED" });
    await service.retry("bridge-1", "source");
    expect(spies.update.mock.calls.at(-1)?.[0].data).toMatchObject({
      status: "SOURCE_PENDING",
      lastError: null,
    });

    spies.findUnique.mockResolvedValue({ ...base, status: "FAILED" });
    await service.requestRefund("bridge-1", "message lost");
    expect(spies.update.mock.calls.at(-1)?.[0].data).toMatchObject({
      status: "REFUND_PENDING",
      lastError: "message lost",
    });

    spies.findUnique.mockResolvedValue({ ...base, status: "REFUND_PENDING" });
    await service.completeRefund("bridge-1");
    expect(spies.update.mock.calls.at(-1)?.[0].data).toMatchObject({
      status: "REFUNDED",
    });

    spies.findUnique.mockResolvedValue({ ...base, status: "MESSAGE_PENDING" });
    await service.markDelayed("bridge-1");
    expect(
      spies.update.mock.calls.at(-1)?.[0].data.delayedSince,
    ).toBeInstanceOf(Date);

    spies.findUnique.mockResolvedValue({ ...base, status: "SOURCE_CONFIRMED" });
    await service.reconcile("bridge-1", {
      sourceTx: "0xsource",
      destTx: "0xdest",
      onChainStatus: "MESSAGE_PENDING",
    });
    expect(spies.update.mock.calls.at(-1)?.[0].data).toMatchObject({
      status: "MESSAGE_PENDING",
      sourceTx: "0xsource",
      destTx: "0xdest",
    });
  });
});
