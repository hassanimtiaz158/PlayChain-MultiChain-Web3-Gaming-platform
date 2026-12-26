import type { Log } from "viem";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import type { ChainKey } from "./config.js";
import { getPublicClient } from "./client.js";
import { getContractEvents } from "./events.js";
import { verifyContractEvent } from "./event-verification.js";
import { getIndexingSources, type IndexingSource } from "./indexing-sources.js";
import {
  statusFromVerification,
  TransactionHistoryService,
} from "./transaction-history.js";

const MAX_ATTEMPTS = 5;

function chainKeyFor(chainId: number): ChainKey | null {
  if (chainId === 1) return "ethereum";
  if (chainId === 56) return "bsc";
  if (chainId === 10088) return "gatelayer";
  return null;
}

function backoffDate(attempts: number): Date {
  return new Date(Date.now() + Math.min(2 ** attempts, 64) * 1000);
}

function serializePayload(value: unknown): string {
  return JSON.stringify(value ?? {}, (_key, item) =>
    typeof item === "bigint" ? item.toString() : item,
  );
}

export type ProcessLogsOptions = {
  source: IndexingSource;
  eventName: string;
  requiredConfirmations?: number;
  expectedParams?: Record<string, string | number | bigint>;
};

export class EventProcessingService {
  private readonly history = new TransactionHistoryService();

  async getCheckpoint(chainId: number, sourceId: string): Promise<bigint> {
    const checkpoint = await prisma.indexerCheckpoint.findUnique({
      where: { chainId_sourceId: { chainId, sourceId } },
    });
    return checkpoint?.lastBlock ?? 0n;
  }

  async advanceCheckpoint(
    chainId: number,
    sourceId: string,
    blockNumber: bigint,
  ): Promise<bigint> {
    const current = await this.getCheckpoint(chainId, sourceId);
    const latest = blockNumber > current ? blockNumber : current;
    await prisma.indexerCheckpoint.upsert({
      where: { chainId_sourceId: { chainId, sourceId } },
      create: { chainId, sourceId, lastBlock: latest },
      update: { lastBlock: latest },
    });
    return latest;
  }

  async isDuplicate(
    chainId: number,
    txHash: string,
    logIndex: number,
  ): Promise<boolean> {
    const existing = await prisma.contractEvent.findUnique({
      where: { chainId_txHash_logIndex: { chainId, txHash, logIndex } },
    });
    return Boolean(existing);
  }

  async enqueueRetry(input: {
    chainId: number;
    sourceId: string;
    eventName: string;
    txHash: string;
    logIndex: number;
    error: string;
    payload?: string;
  }) {
    const where = {
      chainId_txHash_logIndex: {
        chainId: input.chainId,
        txHash: input.txHash,
        logIndex: input.logIndex,
      },
    };
    const existing = await prisma.indexerRetryQueue.findUnique({ where });
    const attempts = (existing?.attempts ?? 0) + 1;
    const status = attempts >= MAX_ATTEMPTS ? "DEAD_LETTER" : "PENDING";
    return prisma.indexerRetryQueue.upsert({
      where,
      create: {
        chainId: input.chainId,
        sourceId: input.sourceId,
        eventName: input.eventName,
        txHash: input.txHash,
        logIndex: input.logIndex,
        attempts,
        nextAttemptAt: backoffDate(attempts),
        status,
        lastError: input.error,
        payload: input.payload ?? null,
      },
      update: {
        attempts,
        nextAttemptAt: backoffDate(attempts),
        status,
        lastError: input.error,
      },
    });
  }

  /** Idempotently verifies and persists a batch of logs with duplicate detection. */
  async processLogs(logs: readonly Log[], options: ProcessLogsOptions) {
    const {
      source,
      eventName,
      requiredConfirmations = 0,
      expectedParams,
    } = options;
    const summary = {
      processed: 0,
      duplicates: 0,
      verified: 0,
      pending: 0,
      failed: 0,
      checkpoint: await this.getCheckpoint(source.chainId, source.id),
    };
    let maxBlock = 0n;

    for (const log of logs) {
      if (!log.transactionHash || log.logIndex == null) {
        summary.failed += 1;
        continue;
      }
      if (
        await this.isDuplicate(
          source.chainId,
          log.transactionHash,
          log.logIndex,
        )
      ) {
        summary.duplicates += 1;
        continue;
      }

      const verification = await verifyContractEvent({
        chainKey: source.chainKey,
        address: source.address,
        abi: source.abi,
        eventName,
        log,
        requiredConfirmations,
        expectedParams,
      });
      const payload = serializePayload(verification.args ?? {});
      await prisma.contractEvent.upsert({
        where: {
          chainId_txHash_logIndex: {
            chainId: source.chainId,
            txHash: log.transactionHash,
            logIndex: log.logIndex,
          },
        },
        create: {
          chainId: source.chainId,
          address: source.address,
          blockNumber: log.blockNumber ?? null,
          blockHash: log.blockHash ?? null,
          txHash: log.transactionHash,
          logIndex: log.logIndex,
          eventName,
          payload,
          confirmations:
            verification.confirmations ?? (verification.verified ? 1 : 0),
          status: verification.verified ? "confirmed" : "pending",
          verified: verification.verified,
        },
        update: {},
      });

      await this.history.recordFromLog({
        source,
        eventName,
        log,
        args: verification.args ?? {},
        verified: verification.verified,
        reasons: verification.reasons,
        confirmations:
          verification.confirmations ?? (verification.verified ? 1 : 0),
      });

      if (verification.verified) {
        summary.verified += 1;
      } else {
        summary.pending += 1;
        await this.enqueueRetry({
          chainId: source.chainId,
          sourceId: source.id,
          eventName,
          txHash: log.transactionHash,
          logIndex: log.logIndex,
          error: verification.reasons.join("; "),
          payload,
        });
      }
      summary.processed += 1;
      if (log.blockNumber != null && log.blockNumber > maxBlock) {
        maxBlock = log.blockNumber;
      }
    }

    if (maxBlock > 0n) {
      summary.checkpoint = await this.advanceCheckpoint(
        source.chainId,
        source.id,
        maxBlock,
      );
    }
    return summary;
  }

  /** Marks events whose block hash is no longer canonical and queues them for replay. */
  async handleReorg(
    chainId: number,
    sourceId: string,
    fromBlock: bigint,
    toBlock: bigint,
  ) {
    const chainKey = chainKeyFor(chainId);
    if (!chainKey) throw new Error(`Unknown chain ID: ${chainId}`);
    const client = getPublicClient(chainKey);
    const events = await prisma.contractEvent.findMany({
      where: {
        chainId,
        blockNumber: { gte: fromBlock, lte: toBlock },
        status: { not: "reorged" },
        blockHash: { not: null },
      },
    });

    let reorged = 0;
    for (const event of events) {
      if (!event.blockNumber || !event.blockHash) continue;
      const canonical = await client.getBlock({
        blockNumber: event.blockNumber,
      });
      if (canonical.hash?.toLowerCase() !== event.blockHash.toLowerCase()) {
        await prisma.contractEvent.update({
          where: { id: event.id },
          data: { status: "reorged", verified: false },
        });
        await this.history.markReorged(chainId, event.txHash, event.logIndex);
        await this.enqueueRetry({
          chainId,
          sourceId,
          eventName: event.eventName,
          txHash: event.txHash,
          logIndex: event.logIndex,
          error: "Chain reorganization invalidated block hash",
          payload: event.payload,
        });
        reorged += 1;
      }
    }

    let checkpoint: bigint;
    if (reorged > 0) {
      const rewindTo = fromBlock > 0n ? fromBlock - 1n : 0n;
      await prisma.indexerCheckpoint.upsert({
        where: { chainId_sourceId: { chainId, sourceId } },
        create: { chainId, sourceId, lastBlock: rewindTo },
        update: { lastBlock: rewindTo },
      });
      checkpoint = rewindTo;
    } else {
      checkpoint = await this.getCheckpoint(chainId, sourceId);
    }

    return { checked: events.length, reorged, checkpoint };
  }

  /** Compares on-chain logs with stored events in a block range and repairs gaps. */
  async reconcile(
    chainId: number,
    sourceId: string,
    fromBlock: bigint,
    toBlock: bigint,
  ) {
    const source = getIndexingSources().find(
      (item) => item.chainId === chainId && item.id === sourceId,
    );
    if (!source) throw new Error(`Unknown indexing source: ${sourceId}`);

    const onChain: Array<{ log: Log; eventName: string }> = [];
    const seen = new Set<string>();
    for (const eventName of source.eventNames) {
      const logs = await getContractEvents(
        source.chainKey,
        source.address,
        source.abi,
        eventName,
        fromBlock,
      );
      for (const log of logs) {
        if (log.blockNumber == null || log.blockNumber > toBlock) continue;
        const key = log.transactionHash
          ? `${log.transactionHash.toLowerCase()}:${log.logIndex}`
          : null;
        if (key) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        onChain.push({ log, eventName });
      }
    }

    const stored = await prisma.contractEvent.findMany({
      where: {
        chainId,
        address: source.address,
        blockNumber: { gte: fromBlock, lte: toBlock },
        status: { not: "reorged" },
      },
    });
    const storedKeys = new Set(
      stored.map((event) => `${event.txHash.toLowerCase()}:${event.logIndex}`),
    );
    const missing = onChain.filter(
      ({ log }) =>
        log.transactionHash &&
        !storedKeys.has(`${log.transactionHash.toLowerCase()}:${log.logIndex}`),
    );

    for (const { log, eventName } of missing) {
      await this.processLogs([log], { source, eventName });
    }

    const report = await prisma.eventReconciliation.create({
      data: {
        chainId,
        sourceId,
        fromBlock,
        toBlock,
        expected: onChain.length,
        found: onChain.length - missing.length,
        missing: missing.length,
        status: missing.length === 0 ? "MATCHED" : "RECONCILED",
        details: missing.length
          ? `Reprocessed ${missing.length} missing event(s)`
          : "All events present",
      },
    });

    await this.advanceCheckpoint(chainId, sourceId, toBlock);
    return report;
  }

  /** Retries due items from the retry queue with backoff and dead-letter support. */
  async drainRetryQueue(options: { limit?: number; now?: Date } = {}) {
    const { limit = 20, now = new Date() } = options;
    const due = await prisma.indexerRetryQueue.findMany({
      where: { status: "PENDING", nextAttemptAt: { lte: now } },
      take: limit,
      orderBy: { nextAttemptAt: "asc" },
    });

    const summary = {
      processed: 0,
      completed: 0,
      requeued: 0,
      deadLettered: 0,
    };
    for (const item of due) {
      summary.processed += 1;
      const chainKey = chainKeyFor(item.chainId);
      const source = getIndexingSources().find(
        (entry) => entry.id === item.sourceId && entry.chainId === item.chainId,
      );
      if (!chainKey || !source) {
        await prisma.indexerRetryQueue.update({
          where: { id: item.id },
          data: { status: "DEAD_LETTER", lastError: "Unknown chain or source" },
        });
        summary.deadLettered += 1;
        continue;
      }

      let verified = false;
      let reason = "Log no longer present in transaction receipt";
      let log: Log | undefined;
      let verification: Awaited<ReturnType<typeof verifyContractEvent>> | null =
        null;
      try {
        const receipt = await getPublicClient(chainKey).getTransactionReceipt({
          hash: item.txHash as `0x${string}`,
        });
        log = receipt.logs.find(
          (entry) =>
            Number(entry.logIndex) === item.logIndex &&
            entry.address?.toLowerCase() === source.address.toLowerCase(),
        );
        if (log) {
          const result = await verifyContractEvent({
            chainKey,
            address: source.address,
            abi: source.abi,
            eventName: item.eventName,
            log,
          });
          verification = result;
          verified = result.verified;
          reason = result.reasons.join("; ");
        }
      } catch (error) {
        reason = error instanceof Error ? error.message : "Verification failed";
      }

      if (verified && log) {
        await prisma.contractEvent.upsert({
          where: {
            chainId_txHash_logIndex: {
              chainId: item.chainId,
              txHash: item.txHash,
              logIndex: item.logIndex,
            },
          },
          create: {
            chainId: item.chainId,
            address: source.address,
            blockNumber: log.blockNumber ?? null,
            blockHash: log.blockHash ?? null,
            txHash: item.txHash,
            logIndex: item.logIndex,
            eventName: item.eventName,
            payload: item.payload ?? "{}",
            confirmations: 1,
            status: "confirmed",
            verified: true,
          },
          update: { status: "confirmed", verified: true },
        });
        await this.history.recordFromLog({
          source,
          eventName: item.eventName,
          log,
          args: verification?.args ?? {},
          verified: true,
          reasons: [],
          confirmations: verification?.confirmations ?? 1,
        });
        await prisma.indexerRetryQueue.update({
          where: { id: item.id },
          data: { status: "COMPLETED", lastError: null },
        });
        summary.completed += 1;
        continue;
      }

      const attempts = item.attempts + 1;
      const dead = attempts >= MAX_ATTEMPTS;
      await prisma.indexerRetryQueue.update({
        where: { id: item.id },
        data: {
          attempts,
          status: dead ? "DEAD_LETTER" : "PENDING",
          nextAttemptAt: backoffDate(attempts),
          lastError: reason,
        },
      });
      if (dead) {
        const status = statusFromVerification({
          verified: false,
          reasons: [reason],
        });
        await this.history.markStatus(
          item.chainId,
          item.txHash,
          item.logIndex,
          status,
        );
        summary.deadLettered += 1;
      } else summary.requeued += 1;
    }
    return summary;
  }

  /** Runs reconciliation across configured sources using checkpoints and confirmation depth. */
  async runReconciliationJob(
    options: {
      chainId?: number;
      sourceId?: string;
      fromBlock?: bigint;
      toBlock?: bigint;
      windowBlocks?: number;
      confirmations?: number;
    } = {},
  ) {
    const sources = getIndexingSources({ chainId: options.chainId }).filter(
      (source) => !options.sourceId || source.id === options.sourceId,
    );
    const confirmationDepth =
      options.confirmations ?? env.TRANSACTION_CONFIRMATIONS ?? 12;
    const window = BigInt(options.windowBlocks ?? 500);
    const results: Array<Record<string, unknown>> = [];

    for (const source of sources) {
      try {
        let toBlock = options.toBlock;
        if (toBlock == null) {
          const chainKey = chainKeyFor(source.chainId);
          if (!chainKey) throw new Error(`Unknown chain ID: ${source.chainId}`);
          const latest = await getPublicClient(chainKey).getBlockNumber();
          const safe = latest - BigInt(confirmationDepth);
          toBlock = safe > 0n ? safe : 0n;
        }
        let fromBlock = options.fromBlock;
        if (fromBlock == null) {
          const checkpoint = await this.getCheckpoint(
            source.chainId,
            source.id,
          );
          if (checkpoint > 0n) {
            fromBlock = checkpoint + 1n;
          } else {
            fromBlock = toBlock > window ? toBlock - window + 1n : 0n;
          }
        }
        if (fromBlock > toBlock) {
          results.push({
            sourceId: source.id,
            chainId: source.chainId,
            fromBlock,
            toBlock,
            status: "UP_TO_DATE",
          });
          continue;
        }
        const report = await this.reconcile(
          source.chainId,
          source.id,
          fromBlock,
          toBlock,
        );
        results.push({
          sourceId: source.id,
          chainId: source.chainId,
          fromBlock,
          toBlock,
          expected: report.expected,
          found: report.found,
          missing: report.missing,
          status: report.status,
        });
      } catch (error) {
        results.push({
          sourceId: source.id,
          chainId: source.chainId,
          error:
            error instanceof Error ? error.message : "Reconciliation failed",
        });
      }
    }

    return {
      sources: sources.length,
      reconciled: results.filter(
        (result) =>
          result.status === "MATCHED" || result.status === "RECONCILED",
      ).length,
      results,
    };
  }

  async listCheckpoints() {
    return prisma.indexerCheckpoint.findMany({ orderBy: [{ chainId: "asc" }] });
  }

  async listRetryQueue(status?: string) {
    return prisma.indexerRetryQueue.findMany({
      where: status ? { status } : undefined,
      orderBy: { nextAttemptAt: "asc" },
    });
  }

  async listReconciliations(chainId?: number) {
    return prisma.eventReconciliation.findMany({
      where: chainId ? { chainId } : undefined,
      orderBy: { createdAt: "desc" },
    });
  }
}
