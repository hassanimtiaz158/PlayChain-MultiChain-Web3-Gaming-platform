import type { Log } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventProcessingService } from "./reliability.js";
import { getIndexingSources } from "./indexing-sources.js";

const spies = vi.hoisted(() => ({
  eventFindUnique: vi.fn(),
  eventFindMany: vi.fn(),
  eventUpsert: vi.fn(),
  eventUpdate: vi.fn(),
  checkpointFindUnique: vi.fn(),
  checkpointUpsert: vi.fn(),
  checkpointFindMany: vi.fn(),
  retryFindUnique: vi.fn(),
  retryFindMany: vi.fn(),
  retryUpsert: vi.fn(),
  retryUpdate: vi.fn(),
  reconciliationCreate: vi.fn(),
  reconciliationFindMany: vi.fn(),
  historyUpsert: vi.fn(),
  historyUpdateMany: vi.fn(),
  walletFindFirst: vi.fn(),
  verifyContractEvent: vi.fn(),
  getContractEvents: vi.fn(),
  getBlock: vi.fn(),
  getTransactionReceipt: vi.fn(),
}));

vi.mock("../config/env.js", () => ({
  env: {
    ETHEREUM_RPC_URL: "http://eth",
    BSC_RPC_URL: "http://bsc",
    GATELAYER_RPC_URL: "http://gl",
    WHITE_TOKEN_ETHEREUM_ADDRESS: "0xethtoken",
    WHITE_TOKEN_BSC_ADDRESS: "0xbsctoken",
    GATELAYER_ORIGINAL_TOKEN_ADDRESS: "0xoriginal",
    GAME_PAYMENT_ETHEREUM_ADDRESS: "0xethgame",
    GAME_PAYMENT_BSC_ADDRESS: "0xbscgame",
    GATELAYER_ADAPTER_ADDRESS: "0xgladapter",
    ETHEREUM_ADAPTER_ADDRESS: "0xethadapter",
    BSC_ADAPTER_ADDRESS: "0xbscadapter",
    BRIDGE_REQUIRED_DVNS: 2,
    BRIDGE_CONFIRMATIONS: 15,
  },
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    contractEvent: {
      findUnique: spies.eventFindUnique,
      findMany: spies.eventFindMany,
      upsert: spies.eventUpsert,
      update: spies.eventUpdate,
    },
    indexerCheckpoint: {
      findUnique: spies.checkpointFindUnique,
      upsert: spies.checkpointUpsert,
      findMany: spies.checkpointFindMany,
    },
    indexerRetryQueue: {
      findUnique: spies.retryFindUnique,
      findMany: spies.retryFindMany,
      upsert: spies.retryUpsert,
      update: spies.retryUpdate,
    },
    eventReconciliation: {
      create: spies.reconciliationCreate,
      findMany: spies.reconciliationFindMany,
    },
    transactionHistory: {
      upsert: spies.historyUpsert,
      updateMany: spies.historyUpdateMany,
    },
    wallet: {
      findFirst: spies.walletFindFirst,
    },
  },
}));

vi.mock("./event-verification.js", () => ({
  verifyContractEvent: spies.verifyContractEvent,
}));
vi.mock("./events.js", () => ({ getContractEvents: spies.getContractEvents }));
vi.mock("./client.js", () => ({
  getPublicClient: () => ({
    getBlock: spies.getBlock,
    getTransactionReceipt: spies.getTransactionReceipt,
  }),
}));

const source = getIndexingSources({ chainId: 1, category: "rewards" })[0];
const log = {
  address: source.address,
  topics: ["0xtopic"],
  data: "0x",
  transactionHash: "0xabc123",
  blockNumber: 100n,
  blockHash: "0xblockhash",
  logIndex: 2,
} as unknown as Log;

beforeEach(() => {
  vi.clearAllMocks();
  spies.eventFindUnique.mockResolvedValue(null);
  spies.eventFindMany.mockResolvedValue([]);
  spies.eventUpsert.mockImplementation(async ({ create }) => ({
    id: "event-1",
    ...create,
  }));
  spies.eventUpdate.mockResolvedValue({ id: "event-1", status: "reorged" });
  spies.checkpointFindUnique.mockResolvedValue(null);
  spies.checkpointUpsert.mockImplementation(async ({ create }) => ({
    id: "cp-1",
    ...create,
  }));
  spies.retryFindUnique.mockResolvedValue(null);
  spies.retryUpsert.mockImplementation(async ({ create }) => ({
    id: "retry-1",
    ...create,
  }));
  spies.retryUpdate.mockResolvedValue({ id: "retry-1" });
  spies.reconciliationCreate.mockImplementation(async ({ data }) => ({
    id: "rec-1",
    ...data,
  }));
  spies.historyUpsert.mockImplementation(async ({ create }) => ({
    id: "txh-1",
    ...create,
  }));
  spies.historyUpdateMany.mockResolvedValue({ count: 1 });
  spies.walletFindFirst.mockResolvedValue(null);
  spies.verifyContractEvent.mockResolvedValue({
    verified: true,
    reasons: [],
    chainId: 1,
    confirmations: 6,
    args: { amount: 100 },
    eventName: "Reward",
  });
  spies.getContractEvents.mockResolvedValue([log]);
  spies.getBlock.mockResolvedValue({ hash: "0xblockhash" });
  spies.getTransactionReceipt.mockResolvedValue({ logs: [log] });
});

describe("Event processing reliability", () => {
  it("processes events idempotently, detects duplicates and advances checkpoints", async () => {
    const service = new EventProcessingService();
    const summary = await service.processLogs([log], {
      source,
      eventName: "Reward",
      requiredConfirmations: 3,
    });

    expect(summary).toMatchObject({
      processed: 1,
      duplicates: 0,
      verified: 1,
      pending: 0,
      checkpoint: 100n,
    });
    expect(spies.eventUpsert.mock.calls[0][0].create).toMatchObject({
      status: "confirmed",
      verified: true,
      confirmations: 6,
      address: source.address,
    });
    expect(spies.checkpointUpsert).toHaveBeenCalledWith({
      where: { chainId_sourceId: { chainId: 1, sourceId: source.id } },
      create: { chainId: 1, sourceId: source.id, lastBlock: 100n },
      update: { lastBlock: 100n },
    });

    spies.eventFindUnique.mockResolvedValueOnce({ id: "event-1" });
    const replay = await service.processLogs([log], {
      source,
      eventName: "Reward",
    });
    expect(replay).toMatchObject({ duplicates: 1, processed: 0 });
    expect(spies.eventUpsert).toHaveBeenCalledTimes(1);
  });

  it("enqueues retries for unverified or low-confirmation logs", async () => {
    spies.verifyContractEvent.mockResolvedValueOnce({
      verified: false,
      reasons: ["Insufficient confirmations: 1 of 5"],
      chainId: 1,
      confirmations: 1,
      args: {},
    });
    const service = new EventProcessingService();
    const summary = await service.processLogs([log], {
      source,
      eventName: "Reward",
      requiredConfirmations: 5,
    });

    expect(summary).toMatchObject({ pending: 1, verified: 0 });
    expect(spies.retryUpsert.mock.calls[0][0].create).toMatchObject({
      status: "PENDING",
      eventName: "Reward",
      txHash: "0xabc123",
      lastError: "Insufficient confirmations: 1 of 5",
    });
  });

  it("detects reorganizations, marks stale events and rewinds the checkpoint", async () => {
    spies.eventFindMany.mockResolvedValueOnce([
      {
        id: "event-1",
        chainId: 1,
        blockNumber: 100n,
        blockHash: "0xstalehash",
        txHash: "0xabc123",
        logIndex: 2,
        eventName: "Reward",
        payload: "{}",
      },
    ]);
    spies.checkpointFindUnique.mockResolvedValueOnce({ lastBlock: 150n });
    const service = new EventProcessingService();
    const result = await service.handleReorg(1, source.id, 90n, 110n);

    expect(result).toMatchObject({ checked: 1, reorged: 1, checkpoint: 89n });
    expect(spies.eventUpdate).toHaveBeenCalledWith({
      where: { id: "event-1" },
      data: { status: "reorged", verified: false },
    });
    expect(spies.retryUpsert).toHaveBeenCalled();
  });

  it("reconciles missing events and records a report", async () => {
    const service = new EventProcessingService();
    const report = await service.reconcile(1, source.id, 90n, 110n);

    expect(report).toMatchObject({
      chainId: 1,
      sourceId: source.id,
      expected: 1,
      found: 0,
      missing: 1,
      status: "RECONCILED",
    });
    expect(spies.eventUpsert).toHaveBeenCalledTimes(1);
    expect(spies.checkpointUpsert).toHaveBeenCalled();
  });

  it("runs a reconciliation job across sources and records reports", async () => {
    spies.getContractEvents.mockResolvedValueOnce([]);
    const service = new EventProcessingService();
    const result = await service.runReconciliationJob({
      chainId: 1,
      sourceId: "ethereum-game-economy",
      fromBlock: 1n,
      toBlock: 10n,
    });

    expect(result).toMatchObject({
      sources: 1,
      reconciled: 1,
      results: [
        {
          sourceId: "ethereum-game-economy",
          chainId: 1,
          fromBlock: 1n,
          toBlock: 10n,
          expected: 0,
          found: 0,
          missing: 0,
          status: "MATCHED",
        },
      ],
    });
  });

  it("drains the retry queue and dead-letters exhausted items", async () => {
    const service = new EventProcessingService();
    spies.retryFindMany.mockResolvedValueOnce([
      {
        id: "retry-1",
        chainId: 1,
        sourceId: source.id,
        eventName: "Reward",
        txHash: "0xabc123",
        logIndex: 2,
        attempts: 4,
        payload: "{}",
      },
      {
        id: "retry-2",
        chainId: 1,
        sourceId: source.id,
        eventName: "Reward",
        txHash: "0xdead01",
        logIndex: 3,
        attempts: 5,
        payload: "{}",
      },
    ]);
    spies.verifyContractEvent.mockResolvedValueOnce({
      verified: true,
      reasons: [],
      chainId: 1,
      confirmations: 2,
      args: {},
    });

    const summary = await service.drainRetryQueue({ now: new Date() });
    expect(summary).toMatchObject({
      processed: 2,
      completed: 1,
      deadLettered: 1,
    });
    expect(spies.retryUpdate.mock.calls[0][0].data.status).toBe("COMPLETED");
    expect(spies.retryUpdate.mock.calls[1][0].data.status).toBe("DEAD_LETTER");
  });
});
