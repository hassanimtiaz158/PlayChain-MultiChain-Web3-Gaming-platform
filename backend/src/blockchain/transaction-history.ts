import type { Log } from "viem";
import { env } from "../config/env.js";
import { AppError, NotFoundError } from "../lib/errors.js";
import {
  paginated,
  paginationArgs,
  type Pagination,
} from "../lib/pagination.js";
import { prisma } from "../lib/prisma.js";
import { getPublicClient } from "./client.js";
import type { ChainKey } from "./config.js";
import { getIndexingSources, type IndexingSource } from "./indexing-sources.js";

export type TransactionStatus = "pending" | "confirmed" | "failed" | "reorged";

export type EventArgs = Record<string, unknown>;

export const TRANSACTION_TYPES: Record<string, string> = {
  Transfer: "token:transfer",
  Approval: "token:approval",
  BridgeMint: "bridge:mint",
  BridgeBurn: "bridge:burn",
  DepositLocked: "bridge:deposit",
  ReleaseCompleted: "bridge:release",
  TokenMinted: "bridge:token-mint",
  ReturnBurned: "bridge:return-burn",
  Payment: "payment",
  Purchase: "purchase",
  Reward: "reward",
  UpgradePurchased: "upgrade",
  BoostActivated: "boost",
  ConfigUpdated: "config:update",
  NonceConsumed: "payment:nonce",
};

function chainKeyFor(chainId: number): ChainKey | null {
  if (chainId === 1) return "ethereum";
  if (chainId === 56) return "bsc";
  if (chainId === 10088) return "gatelayer";
  return null;
}

function asString(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "bigint") return value.toString();
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  return null;
}

function asAddress(value: unknown): string | null {
  const text = asString(value);
  return text ? text.toLowerCase() : null;
}

function serializeJson(value: unknown): string {
  return JSON.stringify(value ?? {}, (_key, item) =>
    typeof item === "bigint" ? item.toString() : item,
  );
}

type EventMapping = {
  walletAddress: string | null;
  amount: string | null;
  operation: string | null;
};

function mapEventArgs(eventName: string, args: EventArgs): EventMapping {
  const address = (key: string) => asAddress(args[key]);
  const text = (key: string) => asString(args[key]);

  switch (eventName) {
    case "Transfer": {
      const from = address("from");
      const to = address("to");
      return {
        walletAddress: to,
        amount: text("value"),
        operation: `transfer:${from ?? "unknown"}->${to ?? "unknown"}`,
      };
    }
    case "Approval":
      return {
        walletAddress: address("owner"),
        amount: text("value"),
        operation: `approval:${text("spender") ?? "unknown"}`,
      };
    case "BridgeMint":
      return {
        walletAddress: address("to"),
        amount: text("amount"),
        operation: `bridge:mint:${text("to") ?? "unknown"}`,
      };
    case "BridgeBurn":
      return {
        walletAddress: address("from"),
        amount: text("amount"),
        operation: `bridge:burn:${text("from") ?? "unknown"}`,
      };
    case "DepositLocked":
      return {
        walletAddress: address("user"),
        amount: text("amount"),
        operation: `bridge:deposit:${text("nonce") ?? "unknown"}`,
      };
    case "ReleaseCompleted":
      return {
        walletAddress: address("user"),
        amount: text("amount"),
        operation: `bridge:release:${text("nonce") ?? "unknown"}`,
      };
    case "TokenMinted":
      return {
        walletAddress: address("to"),
        amount: text("amount"),
        operation: `bridge:token-mint:${text("sourceEid") ?? "unknown"}`,
      };
    case "ReturnBurned":
      return {
        walletAddress: address("from"),
        amount: text("amount"),
        operation: `bridge:return-burn:${text("destinationEid") ?? "unknown"}`,
      };
    case "Payment":
      return {
        walletAddress: address("player"),
        amount: text("amount"),
        operation: "game:payment",
      };
    case "Purchase":
      return {
        walletAddress: address("player"),
        amount: text("price"),
        operation: `game:purchase:${text("packageId") ?? "unknown"}`,
      };
    case "Reward":
      return {
        walletAddress: address("player"),
        amount: text("amount"),
        operation: `game:reward:${text("rewardId") ?? "unknown"}`,
      };
    case "UpgradePurchased":
      return {
        walletAddress: address("player"),
        amount: null,
        operation: `game:upgrade:${text("upgradeId") ?? "unknown"}:level:${text("level") ?? "?"}`,
      };
    case "BoostActivated":
      return {
        walletAddress: address("player"),
        amount: null,
        operation: `game:boost:${text("boostId") ?? "unknown"}`,
      };
    case "ConfigUpdated":
      return {
        walletAddress: null,
        amount: text("value"),
        operation: `game:config:${text("key") ?? "unknown"}:${text("id") ?? "unknown"}`,
      };
    case "NonceConsumed":
      return {
        walletAddress: address("player"),
        amount: null,
        operation: `game:nonce:${text("nonce") ?? "unknown"}`,
      };
    default: {
      const fallback = Object.values(args).find(
        (value): value is string =>
          typeof value === "string" && /^0x[a-fA-F0-9]{40}$/.test(value),
      );
      return {
        walletAddress: fallback ? fallback.toLowerCase() : null,
        amount: null,
        operation: `event:${eventName.toLowerCase()}`,
      };
    }
  }
}

export function statusFromVerification(verification: {
  verified: boolean;
  reasons?: string[];
}): TransactionStatus {
  if (verification.verified) return "confirmed";
  const reasons = verification.reasons ?? [];
  if (reasons.some((reason) => /reorg/i.test(reason))) return "reorged";
  if (reasons.length === 0) return "pending";
  const delayed = reasons.every((reason) =>
    /Insufficient confirmations|unavailable|could not be verified/i.test(
      reason,
    ),
  );
  return delayed ? "pending" : "failed";
}

export type BuildHistoryInput = {
  chainId: number;
  txHash: string;
  logIndex: number;
  contractAddress: string;
  eventName: string;
  args?: EventArgs;
  blockNumber?: bigint | null;
  blockHash?: string | null;
  confirmations?: number;
  verified: boolean;
  reasons?: string[];
};

export type TransactionHistoryFields = {
  chainId: number;
  txHash: string;
  logIndex: number;
  walletAddress: string | null;
  contractAddress: string;
  type: string;
  amount: string | null;
  status: TransactionStatus;
  blockNumber: bigint | null;
  blockHash: string | null;
  confirmations: number;
  eventName: string;
  gameOperation: string | null;
  metadata: string;
};

/** Maps a decoded on-chain event into chain-specific transaction history fields. */
export function buildTransactionHistoryRecord(
  input: BuildHistoryInput,
): TransactionHistoryFields {
  const args = input.args ?? {};
  const mapped = mapEventArgs(input.eventName, args);
  const operationId = asString(args.operationId);
  return {
    chainId: input.chainId,
    txHash: input.txHash.toLowerCase(),
    logIndex: input.logIndex,
    walletAddress: mapped.walletAddress,
    contractAddress: input.contractAddress.toLowerCase(),
    type: TRANSACTION_TYPES[input.eventName] ?? `event:${input.eventName}`,
    amount: mapped.amount,
    status: statusFromVerification(input),
    blockNumber: input.blockNumber ?? null,
    blockHash: input.blockHash ?? null,
    confirmations: input.confirmations ?? (input.verified ? 1 : 0),
    eventName: input.eventName,
    gameOperation: operationId ?? mapped.operation,
    metadata: serializeJson({ eventName: input.eventName, args }),
  };
}

export type RecordEventInput = BuildHistoryInput & {
  userId?: string | null;
  gameSessionId?: string | null;
  gameOperation?: string | null;
};

export type RecordLogInput = {
  source: IndexingSource;
  eventName: string;
  log: Log;
  args?: EventArgs;
  verified: boolean;
  reasons?: string[];
  confirmations?: number;
};

export type TransactionHistoryFilter = {
  chainId?: number;
  wallet?: string;
  userId?: string;
  type?: string;
  status?: string;
  gameSessionId?: string;
  txHash?: string;
  from?: Date;
  to?: Date;
};

export class TransactionHistoryService {
  /** Records a verified or pending event idempotently by (chainId, txHash, logIndex). */
  async recordEvent(input: RecordEventInput) {
    const record = buildTransactionHistoryRecord(input);
    const userId =
      input.userId ??
      (await this.resolveUserId(record.walletAddress, input.chainId));
    const requestedSession =
      input.gameSessionId ?? asString(input.args?.gameSessionId);
    const gameSessionId = await this.resolveGameSessionId(
      input.chainId,
      requestedSession,
    );
    const gameOperation = input.gameOperation ?? record.gameOperation;

    return prisma.transactionHistory.upsert({
      where: {
        chainId_txHash_logIndex: {
          chainId: record.chainId,
          txHash: record.txHash,
          logIndex: record.logIndex,
        },
      },
      create: { ...record, userId, gameSessionId, gameOperation },
      update: {
        status: record.status,
        confirmations: record.confirmations,
        blockNumber: record.blockNumber,
        blockHash: record.blockHash,
        walletAddress: record.walletAddress,
        amount: record.amount,
        metadata: record.metadata,
        ...(userId ? { userId } : {}),
        ...(gameSessionId ? { gameSessionId } : {}),
        ...(gameOperation ? { gameOperation } : {}),
      },
    });
  }

  recordFromLog(input: RecordLogInput) {
    const { log } = input;
    if (!log.transactionHash || log.logIndex == null) return null;
    return this.recordEvent({
      chainId: input.source.chainId,
      txHash: log.transactionHash,
      logIndex: log.logIndex,
      contractAddress: input.source.address,
      eventName: input.eventName,
      args: input.args ?? {},
      blockNumber: log.blockNumber ?? null,
      blockHash: log.blockHash ?? null,
      confirmations: input.confirmations,
      verified: input.verified,
      reasons: input.reasons,
    });
  }

  async resolveUserId(walletAddress: string | null, chainId: number) {
    if (!walletAddress) return null;
    const wallet = await prisma.wallet.findFirst({
      where: {
        chainId,
        address: { equals: walletAddress, mode: "insensitive" },
      },
    });
    return wallet?.userId ?? null;
  }

  async resolveGameSessionId(chainId: number, value?: string | null) {
    if (!value) return null;
    const session = await prisma.gameSession.findUnique({
      where: { id: value },
    });
    return session && session.chainId === chainId ? session.id : null;
  }

  list(filter: TransactionHistoryFilter = {}, pagination?: Pagination) {
    const where = {
      ...(filter.chainId ? { chainId: filter.chainId } : {}),
      ...(filter.wallet
        ? {
            walletAddress: {
              equals: filter.wallet,
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(filter.userId ? { userId: filter.userId } : {}),
      ...(filter.type ? { type: filter.type } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.gameSessionId ? { gameSessionId: filter.gameSessionId } : {}),
      ...(filter.txHash ? { txHash: filter.txHash.toLowerCase() } : {}),
      ...(filter.from || filter.to
        ? {
            occurredAt: {
              ...(filter.from ? { gte: filter.from } : {}),
              ...(filter.to ? { lte: filter.to } : {}),
            },
          }
        : {}),
    };
    const orderBy = [
      { occurredAt: "desc" as const },
      { logIndex: "desc" as const },
    ];

    if (!pagination) {
      return prisma.transactionHistory.findMany({ where, orderBy });
    }

    return Promise.all([
      prisma.transactionHistory.findMany({
        ...paginationArgs(pagination),
        where,
        orderBy,
      }),
      prisma.transactionHistory.count({ where }),
    ]).then(([items, total]) => paginated(items, total, pagination));
  }

  findByHash(chainId: number, txHash: string) {
    return prisma.transactionHistory.findMany({
      where: { chainId, txHash: txHash.toLowerCase() },
      orderBy: { logIndex: "asc" },
    });
  }

  async findById(id: string) {
    const record = await prisma.transactionHistory.findUnique({
      where: { id },
    });
    if (!record) throw new NotFoundError("Transaction not found");
    return record;
  }

  async linkOperation(input: {
    chainId: number;
    txHash: string;
    logIndex?: number;
    gameSessionId?: string;
    gameOperation?: string;
    userId?: string;
  }) {
    if (input.gameSessionId) {
      const session = await prisma.gameSession.findUnique({
        where: { id: input.gameSessionId },
      });
      if (!session) throw new NotFoundError("Game session not found");
      if (session.chainId !== input.chainId) {
        throw new AppError(
          400,
          "CHAIN_MISMATCH",
          "Game session chain does not match transaction chain",
        );
      }
    }
    if (input.userId) {
      const user = await prisma.user.findUnique({
        where: { id: input.userId },
      });
      if (!user) throw new NotFoundError("User not found");
    }

    const where = {
      chainId: input.chainId,
      txHash: input.txHash.toLowerCase(),
      ...(input.logIndex != null ? { logIndex: input.logIndex } : {}),
    };
    const existing = await prisma.transactionHistory.findMany({ where });
    if (existing.length === 0) {
      throw new NotFoundError("Transaction not found on this chain");
    }

    const result = await prisma.transactionHistory.updateMany({
      where,
      data: {
        ...(input.gameSessionId ? { gameSessionId: input.gameSessionId } : {}),
        ...(input.gameOperation ? { gameOperation: input.gameOperation } : {}),
        ...(input.userId ? { userId: input.userId } : {}),
      },
    });
    return {
      updated: result.count,
      chainId: input.chainId,
      txHash: where.txHash,
    };
  }

  /** Backfills transaction history from previously indexed contract events. */
  async syncIndexedEvents(options: { chainId?: number; limit?: number } = {}) {
    const events = await prisma.contractEvent.findMany({
      where: options.chainId ? { chainId: options.chainId } : undefined,
      orderBy: [{ chainId: "asc" }, { blockNumber: "asc" }],
      take: options.limit ?? 500,
    });

    let recorded = 0;
    for (const event of events) {
      if (!event.address) continue;
      let args: EventArgs;
      try {
        args = JSON.parse(event.payload) as EventArgs;
      } catch {
        args = {};
      }
      await this.recordEvent({
        chainId: event.chainId,
        txHash: event.txHash,
        logIndex: event.logIndex,
        contractAddress: event.address,
        eventName: event.eventName,
        args,
        blockNumber: event.blockNumber,
        blockHash: event.blockHash,
        confirmations: event.confirmations,
        verified: event.verified,
        reasons: event.status === "reorged" ? ["Reorganized event"] : [],
      });
      recorded += 1;
    }
    return { scanned: events.length, recorded };
  }

  markReorged(chainId: number, txHash: string, logIndex: number) {
    return prisma.transactionHistory.updateMany({
      where: { chainId, txHash: txHash.toLowerCase(), logIndex },
      data: { status: "reorged", confirmations: 0 },
    });
  }

  markStatus(
    chainId: number,
    txHash: string,
    logIndex: number,
    status: TransactionStatus,
  ) {
    return prisma.transactionHistory.updateMany({
      where: { chainId, txHash: txHash.toLowerCase(), logIndex },
      data: { status },
    });
  }

  /** Monitors pending/reorged transactions and refreshes status from receipts. */
  async monitorPending(
    options: { chainId?: number; limit?: number; confirmations?: number } = {},
  ) {
    const threshold =
      options.confirmations ?? env.TRANSACTION_CONFIRMATIONS ?? 12;
    const pending = await prisma.transactionHistory.findMany({
      where: {
        ...(options.chainId ? { chainId: options.chainId } : {}),
        status: { in: ["pending", "reorged"] },
      },
      orderBy: [{ occurredAt: "asc" }],
      take: options.limit ?? 20,
    });

    const summary: {
      checked: number;
      confirmed: number;
      pending: number;
      failed: number;
      reorged: number;
      errors: string[];
    } = {
      checked: 0,
      confirmed: 0,
      pending: 0,
      failed: 0,
      reorged: 0,
      errors: [],
    };

    const groups = new Map<string, typeof pending>();
    for (const record of pending) {
      const key = `${record.chainId}:${record.txHash}`;
      const group = groups.get(key) ?? [];
      group.push(record);
      groups.set(key, group);
    }

    for (const records of groups.values()) {
      const { chainId, txHash } = records[0];
      const chainKey = chainKeyFor(chainId);
      if (!chainKey) {
        summary.errors.push(`Unknown chain ID: ${chainId}`);
        continue;
      }
      try {
        const client = getPublicClient(chainKey);
        const receipt = await client.getTransactionReceipt({
          hash: txHash as `0x${string}`,
        });
        if (receipt.status !== "success") {
          for (const record of records) {
            await prisma.transactionHistory.update({
              where: { id: record.id },
              data: { status: "failed", confirmations: 0 },
            });
            summary.checked += 1;
            summary.failed += 1;
          }
          continue;
        }

        const latest = await client.getBlockNumber();
        const confirmations =
          latest >= receipt.blockNumber
            ? Number(latest - receipt.blockNumber + 1n)
            : 0;
        const block = await client.getBlock({
          blockNumber: receipt.blockNumber,
        });
        const canonicalHash = block.hash ?? null;

        for (const record of records) {
          let status: TransactionStatus;
          if (
            record.blockHash &&
            canonicalHash &&
            record.blockHash.toLowerCase() !== canonicalHash.toLowerCase()
          ) {
            status = "reorged";
          } else {
            status = confirmations >= threshold ? "confirmed" : "pending";
          }

          await prisma.transactionHistory.update({
            where: { id: record.id },
            data: {
              status,
              confirmations,
              blockNumber: receipt.blockNumber,
              blockHash: canonicalHash,
            },
          });

          if (status === "reorged") {
            await prisma.contractEvent.updateMany({
              where: { chainId, txHash, logIndex: record.logIndex },
              data: { status: "reorged", verified: false },
            });
            await this.enqueueReorgRetry({
              chainId,
              txHash,
              logIndex: record.logIndex,
              contractAddress: record.contractAddress,
              metadata: record.metadata,
            });
          } else if (status === "confirmed") {
            await prisma.contractEvent.updateMany({
              where: {
                chainId,
                txHash,
                logIndex: record.logIndex,
                status: { not: "confirmed" },
              },
              data: { status: "confirmed", verified: true, confirmations },
            });
          }

          summary.checked += 1;
          summary[status] += 1;
        }
      } catch (error) {
        summary.errors.push(
          `${chainId}:${txHash}: ${
            error instanceof Error
              ? error.message
              : "Transaction monitoring failed"
          }`,
        );
      }
    }

    return summary;
  }

  private async enqueueReorgRetry(input: {
    chainId: number;
    txHash: string;
    logIndex: number;
    contractAddress: string;
    metadata: string | null;
  }) {
    const where = {
      chainId_txHash_logIndex: {
        chainId: input.chainId,
        txHash: input.txHash,
        logIndex: input.logIndex,
      },
    };
    const event = await prisma.contractEvent.findUnique({ where });
    const address = event?.address ?? input.contractAddress;
    const source = getIndexingSources({ chainId: input.chainId }).find(
      (entry) => entry.address.toLowerCase() === address?.toLowerCase(),
    );
    if (!source) return;

    const existing = await prisma.indexerRetryQueue.findUnique({ where });
    const attempts = (existing?.attempts ?? 0) + 1;
    const error = "Chain reorganization detected during transaction monitoring";
    await prisma.indexerRetryQueue.upsert({
      where,
      create: {
        chainId: input.chainId,
        sourceId: source.id,
        eventName: event?.eventName ?? source.eventNames[0] ?? "Unknown",
        txHash: input.txHash,
        logIndex: input.logIndex,
        attempts,
        nextAttemptAt: new Date(),
        status: "PENDING",
        lastError: error,
        payload: event?.payload ?? input.metadata,
      },
      update: {
        attempts,
        nextAttemptAt: new Date(),
        status: "PENDING",
        lastError: error,
      },
    });
  }
}
