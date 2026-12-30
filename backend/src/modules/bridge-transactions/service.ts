import { prisma } from "../../lib/prisma.js";
import { NotFoundError } from "../../lib/errors.js";
import { getChainConfig } from "../../blockchain/config.js";
import { BRIDGE_ADAPTER_ADDRESSES } from "../../blockchain/bridge-config.js";
import {
  assertBridgeStatus,
  assertTransition,
  type BridgeStatus,
} from "./state.js";

const ROUTES = [
  {
    id: "gatelayer-to-ethereum",
    from: "gatelayer",
    to: "ethereum",
    sourceChainId: 10088,
    destinationChainId: 1,
  },
  {
    id: "gatelayer-to-bsc",
    from: "gatelayer",
    to: "bsc",
    sourceChainId: 10088,
    destinationChainId: 56,
  },
  {
    id: "ethereum-to-gatelayer",
    from: "ethereum",
    to: "gatelayer",
    sourceChainId: 1,
    destinationChainId: 10088,
  },
  {
    id: "bsc-to-gatelayer",
    from: "bsc",
    to: "gatelayer",
    sourceChainId: 56,
    destinationChainId: 10088,
  },
  {
    id: "ethereum-to-bsc",
    from: "ethereum",
    to: "bsc",
    sourceChainId: 1,
    destinationChainId: 56,
  },
  {
    id: "bsc-to-ethereum",
    from: "bsc",
    to: "ethereum",
    sourceChainId: 56,
    destinationChainId: 1,
  },
] as const;

export type BridgeTransitionInput = {
  status: string;
  sourceTx?: string;
  destTx?: string;
  error?: string;
};

export class BridgeTransactionService {
  list(userId?: string) {
    return prisma.bridgeTransaction.findMany({
      where: userId ? { userId } : undefined,
    });
  }

  routes() {
    return ROUTES;
  }

  quote(route: string, amount: string) {
    const selected = ROUTES.find((item) => item.id === route);
    return {
      route,
      amount,
      sourceChainId: selected?.sourceChainId ?? null,
      destinationChainId: selected?.destinationChainId ?? null,
      tokenAddress: selected
        ? (getChainConfig(selected.sourceChainId)?.tokenAddress ?? null)
        : null,
      spender: selected
        ? (BRIDGE_ADAPTER_ADDRESSES[selected.from] ?? null)
        : null,
      bridgeFee: "0",
      estimatedGas: "0",
      note: "Quote populated after bridge provider configuration",
    };
  }

  create(data: {
    userId: string;
    route: string;
    amount: string;
    chainId?: number;
    sourceTx?: string;
    destTx?: string;
  }) {
    const selected = ROUTES.find((item) => item.id === data.route);
    return prisma.bridgeTransaction.create({
      data: {
        userId: data.userId,
        route: data.route,
        amount: data.amount,
        chainId: data.chainId ?? selected?.sourceChainId,
        sourceChainId: selected?.sourceChainId,
        destinationChainId: selected?.destinationChainId,
        status: "CREATED",
        attempts: 1,
        ...(data.sourceTx ? { sourceTx: data.sourceTx } : {}),
        ...(data.destTx ? { destTx: data.destTx } : {}),
      },
    });
  }

  findById(id: string) {
    return prisma.bridgeTransaction.findUnique({ where: { id } });
  }

  fail(id: string, error: string) {
    return this.transition(id, { status: "FAILED", error });
  }

  retry(id: string, stage: "source" | "message" | "destination") {
    const status =
      stage === "source"
        ? "SOURCE_PENDING"
        : stage === "message"
          ? "MESSAGE_PENDING"
          : "DESTINATION_PENDING";
    return this.transition(id, { status, error: undefined });
  }

  requestRefund(id: string, reason: string) {
    return this.transition(id, { status: "REFUND_PENDING", error: reason });
  }

  completeRefund(id: string) {
    return this.transition(id, { status: "REFUNDED" });
  }

  async markDelayed(id: string) {
    const current = await prisma.bridgeTransaction.findUnique({
      where: { id },
    });
    if (!current) throw new NotFoundError("Bridge transaction not found");

    return prisma.bridgeTransaction.update({
      where: { id },
      data: { delayedSince: new Date() },
    });
  }

  async reconcile(
    id: string,
    data: {
      sourceTx?: string;
      destTx?: string;
      onChainStatus: string;
    },
  ) {
    return this.transition(id, {
      status: data.onChainStatus,
      sourceTx: data.sourceTx,
      destTx: data.destTx,
    });
  }

  async transition(id: string, input: BridgeTransitionInput) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.bridgeTransaction.findUnique({ where: { id } });
      if (!current) throw new NotFoundError("Bridge transaction not found");

      const from = assertBridgeStatus(current.status);
      const to = assertBridgeStatus(input.status) as BridgeStatus;
      assertTransition(from, to);

      const incrementAttempt =
        to === "RETRY_REQUIRED" ||
        from === "RETRY_REQUIRED" ||
        from === "FAILED";

      return tx.bridgeTransaction.update({
        where: { id },
        data: {
          status: to,
          statusUpdatedAt: new Date(),
          sourceTx: input.sourceTx ?? current.sourceTx,
          destTx: input.destTx ?? current.destTx,
          lastError: input.error ?? null,
          ...(incrementAttempt ? { attempts: { increment: 1 } } : {}),
        },
      });
    });
  }
}
