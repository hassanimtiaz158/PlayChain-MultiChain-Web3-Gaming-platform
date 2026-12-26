import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildTransactionHistoryRecord,
  statusFromVerification,
  TransactionHistoryService,
} from "./transaction-history.js";

const spies = vi.hoisted(() => ({
  transactionFindMany: vi.fn(),
  transactionCount: vi.fn(),
  transactionFindUnique: vi.fn(),
  transactionUpsert: vi.fn(),
  transactionUpdate: vi.fn(),
  transactionUpdateMany: vi.fn(),
  walletFindFirst: vi.fn(),
  gameSessionFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
  contractEventFindMany: vi.fn(),
  contractEventFindUnique: vi.fn(),
  contractEventUpdateMany: vi.fn(),
  retryFindUnique: vi.fn(),
  retryUpsert: vi.fn(),
  receipt: vi.fn(),
  blockNumber: vi.fn(),
  getBlock: vi.fn(),
}));

vi.mock("../config/env.js", () => ({
  env: {
    ETHEREUM_RPC_URL: "http://eth",
    BSC_RPC_URL: "http://bsc",
    GATELAYER_RPC_URL: "http://gl",
    WHITE_TOKEN_ETHEREUM_ADDRESS: "0xethtoken",
    WHITE_TOKEN_BSC_ADDRESS: "0xbsctoken",
    GATELAYER_ORIGINAL_TOKEN_ADDRESS: "0xorigtoken",
    GAME_PAYMENT_ETHEREUM_ADDRESS: "0xethgame",
    GAME_PAYMENT_BSC_ADDRESS: "0xbscgame",
    GATELAYER_ADAPTER_ADDRESS: "0xgladapter",
    ETHEREUM_ADAPTER_ADDRESS: "0xethadapter",
    BSC_ADAPTER_ADDRESS: "0xbscadapter",
    BRIDGE_REQUIRED_DVNS: 2,
    BRIDGE_CONFIRMATIONS: 15,
    TRANSACTION_CONFIRMATIONS: 12,
  },
}));

vi.mock("./client.js", () => ({
  getPublicClient: () => ({
    getTransactionReceipt: spies.receipt,
    getBlockNumber: spies.blockNumber,
    getBlock: spies.getBlock,
  }),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    transactionHistory: {
      findMany: spies.transactionFindMany,
      count: spies.transactionCount,
      findUnique: spies.transactionFindUnique,
      upsert: spies.transactionUpsert,
      update: spies.transactionUpdate,
      updateMany: spies.transactionUpdateMany,
    },
    wallet: { findFirst: spies.walletFindFirst },
    gameSession: { findUnique: spies.gameSessionFindUnique },
    user: { findUnique: spies.userFindUnique },
    contractEvent: {
      findMany: spies.contractEventFindMany,
      findUnique: spies.contractEventFindUnique,
      updateMany: spies.contractEventUpdateMany,
    },
    indexerRetryQueue: {
      findUnique: spies.retryFindUnique,
      upsert: spies.retryUpsert,
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  spies.transactionFindMany.mockResolvedValue([]);
  spies.transactionCount.mockResolvedValue(0);
  spies.transactionFindUnique.mockResolvedValue(null);
  spies.transactionUpsert.mockImplementation(async ({ create }) => ({
    id: "txh-1",
    ...create,
  }));
  spies.transactionUpdate.mockImplementation(async ({ data }) => ({
    id: "txh-existing",
    ...data,
  }));
  spies.transactionUpdateMany.mockResolvedValue({ count: 1 });
  spies.walletFindFirst.mockResolvedValue(null);
  spies.gameSessionFindUnique.mockResolvedValue(null);
  spies.userFindUnique.mockResolvedValue({ id: "user-1" });
  spies.contractEventFindMany.mockResolvedValue([]);
  spies.contractEventFindUnique.mockResolvedValue(null);
  spies.contractEventUpdateMany.mockResolvedValue({ count: 1 });
  spies.retryFindUnique.mockResolvedValue(null);
  spies.retryUpsert.mockResolvedValue({ id: "retry-1" });
  spies.blockNumber.mockResolvedValue(120n);
  spies.getBlock.mockResolvedValue({ hash: "0xcanonical" });
});

describe("Transaction history mapping", () => {
  it("stores all required fields from token, bridge and game economy events", () => {
    const reward = buildTransactionHistoryRecord({
      chainId: 1,
      txHash: "0xABC",
      logIndex: 2,
      contractAddress: "0xGAME",
      eventName: "Reward",
      args: { player: "0xPlayer", rewardId: 2n, amount: 100n },
      blockNumber: 55n,
      blockHash: "0xblock",
      confirmations: 5,
      verified: true,
      reasons: [],
    });
    expect(reward).toMatchObject({
      chainId: 1,
      txHash: "0xabc",
      logIndex: 2,
      walletAddress: "0xplayer",
      contractAddress: "0xgame",
      type: "reward",
      amount: "100",
      status: "confirmed",
      blockNumber: 55n,
      blockHash: "0xblock",
      confirmations: 5,
      eventName: "Reward",
      gameOperation: "game:reward:2",
    });
    expect(JSON.parse(reward.metadata).args).toEqual({
      player: "0xPlayer",
      rewardId: "2",
      amount: "100",
    });

    const deposit = buildTransactionHistoryRecord({
      chainId: 10088,
      txHash: "0xDEF",
      logIndex: 0,
      contractAddress: "0xADAPTER",
      eventName: "DepositLocked",
      args: {
        user: "0xUser",
        nonce: 4n,
        destinationEid: 30101n,
        amount: 50n,
        messageId: "0xmsg",
      },
      verified: false,
      reasons: ["Insufficient confirmations: 2 of 12"],
    });
    expect(deposit).toMatchObject({
      chainId: 10088,
      walletAddress: "0xuser",
      type: "bridge:deposit",
      amount: "50",
      status: "pending",
      gameOperation: "bridge:deposit:4",
    });

    const config = buildTransactionHistoryRecord({
      chainId: 56,
      txHash: "0xF00",
      logIndex: 1,
      contractAddress: "0xGAME",
      eventName: "ConfigUpdated",
      args: { key: "price", id: 1n, value: 10n },
      verified: true,
    });
    expect(config).toMatchObject({
      type: "config:update",
      walletAddress: null,
      amount: "10",
      status: "confirmed",
      gameOperation: "game:config:price:1",
    });
  });

  it("derives accurate statuses from verification results", () => {
    expect(statusFromVerification({ verified: true })).toBe("confirmed");
    expect(
      statusFromVerification({
        verified: false,
        reasons: ["Insufficient confirmations: 1 of 12"],
      }),
    ).toBe("pending");
    expect(
      statusFromVerification({
        verified: false,
        reasons: ["Transaction receipt unavailable"],
      }),
    ).toBe("pending");
    expect(
      statusFromVerification({
        verified: false,
        reasons: ["Transaction receipt status is not success"],
      }),
    ).toBe("failed");
    expect(
      statusFromVerification({
        verified: false,
        reasons: ["Reorganized event"],
      }),
    ).toBe("reorged");
  });
});

describe("TransactionHistoryService", () => {
  it("records indexed events idempotently with user and game operation links", async () => {
    spies.walletFindFirst.mockResolvedValue({ userId: "user-1" });
    const service = new TransactionHistoryService();
    const input = {
      chainId: 1,
      txHash: "0xAbC",
      logIndex: 3,
      contractAddress: "0xGame",
      eventName: "Reward",
      args: { player: "0xPlayer", rewardId: 1n, amount: 25n },
      blockNumber: 10n,
      blockHash: "0xhash",
      confirmations: 4,
      verified: true,
      reasons: [],
    };

    await service.recordEvent(input);
    await service.recordEvent(input);

    expect(spies.transactionUpsert).toHaveBeenCalledTimes(2);
    const call = spies.transactionUpsert.mock.calls[0][0];
    expect(call.where).toEqual({
      chainId_txHash_logIndex: {
        chainId: 1,
        txHash: "0xabc",
        logIndex: 3,
      },
    });
    expect(call.create).toMatchObject({
      chainId: 1,
      txHash: "0xabc",
      logIndex: 3,
      walletAddress: "0xplayer",
      contractAddress: "0xgame",
      type: "reward",
      amount: "25",
      status: "confirmed",
      userId: "user-1",
      gameOperation: "game:reward:1",
    });
  });

  it("lists and retrieves history strictly per chain", async () => {
    spies.transactionFindMany
      .mockResolvedValueOnce([{ id: "tx-1", chainId: 1 }])
      .mockResolvedValueOnce([{ id: "tx-1", chainId: 1 }]);
    spies.transactionCount.mockResolvedValueOnce(1);
    const service = new TransactionHistoryService();

    const page = await service.list(
      {
        chainId: 1,
        wallet: "0xPlayer",
        type: "reward",
        status: "confirmed",
      },
      { page: 1, limit: 20 },
    );
    expect(page).toMatchObject({
      data: [{ id: "tx-1", chainId: 1 }],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    expect(spies.transactionFindMany).toHaveBeenCalledWith({
      skip: 0,
      take: 20,
      where: {
        chainId: 1,
        walletAddress: { equals: "0xPlayer", mode: "insensitive" },
        type: "reward",
        status: "confirmed",
      },
      orderBy: [{ occurredAt: "desc" }, { logIndex: "desc" }],
    });

    await service.findByHash(56, "0xABC");
    expect(spies.transactionFindMany).toHaveBeenLastCalledWith({
      where: { chainId: 56, txHash: "0xabc" },
      orderBy: { logIndex: "asc" },
    });
  });

  it("links transactions to same-chain game sessions and rejects cross-chain links", async () => {
    const service = new TransactionHistoryService();
    spies.gameSessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      chainId: 56,
    });
    await expect(
      service.linkOperation({
        chainId: 1,
        txHash: "0xabc",
        gameSessionId: "session-1",
      }),
    ).rejects.toMatchObject({ code: "CHAIN_MISMATCH" });

    spies.gameSessionFindUnique.mockResolvedValueOnce({
      id: "session-1",
      chainId: 1,
    });
    spies.transactionFindMany.mockResolvedValueOnce([{ id: "tx-1" }]);
    const result = await service.linkOperation({
      chainId: 1,
      txHash: "0xABC",
      logIndex: 2,
      gameSessionId: "session-1",
      gameOperation: "level-complete",
      userId: "user-1",
    });
    expect(result).toMatchObject({ updated: 1, chainId: 1, txHash: "0xabc" });
    expect(spies.transactionUpdateMany).toHaveBeenCalledWith({
      where: { chainId: 1, txHash: "0xabc", logIndex: 2 },
      data: {
        gameSessionId: "session-1",
        gameOperation: "level-complete",
        userId: "user-1",
      },
    });
  });

  it("backfills transaction history from indexed contract events", async () => {
    spies.contractEventFindMany.mockResolvedValue([
      {
        chainId: 1,
        txHash: "0xabc",
        logIndex: 0,
        address: "0xethgame",
        eventName: "Payment",
        payload: JSON.stringify({ player: "0xPlayer", amount: "50" }),
        blockNumber: 100n,
        blockHash: "0xhash",
        confirmations: 3,
        verified: true,
        status: "confirmed",
      },
      {
        chainId: 1,
        txHash: "0xdef",
        logIndex: 1,
        address: "0xethgame",
        eventName: "Reward",
        payload: JSON.stringify({ player: "0xPlayer", amount: "25" }),
        blockNumber: 101n,
        blockHash: "0xhash2",
        confirmations: 0,
        verified: false,
        status: "reorged",
      },
    ]);

    const result = await new TransactionHistoryService().syncIndexedEvents({
      chainId: 1,
    });
    expect(result).toEqual({ scanned: 2, recorded: 2 });
    expect(spies.transactionUpsert.mock.calls[0][0].create).toMatchObject({
      type: "payment",
      status: "confirmed",
      amount: "50",
    });
    expect(spies.transactionUpsert.mock.calls[1][0].create).toMatchObject({
      type: "reward",
      status: "reorged",
    });
  });

  it("monitors pending transactions, confirms, fails and handles reorgs", async () => {
    spies.transactionFindMany.mockResolvedValueOnce([
      {
        id: "tx-confirm",
        chainId: 1,
        txHash: "0xtxconfirm",
        logIndex: 0,
        blockHash: "0xcanonical",
        contractAddress: "0xethgame",
        metadata: "{}",
      },
      {
        id: "tx-reorg",
        chainId: 1,
        txHash: "0xtxreorg",
        logIndex: 1,
        blockHash: "0xstale",
        contractAddress: "0xethgame",
        metadata: "{}",
      },
      {
        id: "tx-failed",
        chainId: 1,
        txHash: "0xtxfailed",
        logIndex: 2,
        blockHash: "0xcanonical",
        contractAddress: "0xethgame",
        metadata: "{}",
      },
    ]);
    spies.receipt
      .mockResolvedValueOnce({
        status: "success",
        blockNumber: 100n,
      })
      .mockResolvedValueOnce({
        status: "success",
        blockNumber: 100n,
      })
      .mockResolvedValueOnce({ status: "reverted", blockNumber: 100n });
    spies.contractEventFindUnique.mockResolvedValue({
      eventName: "Reward",
      address: "0xethgame",
      payload: "{}",
    });

    const summary = await new TransactionHistoryService().monitorPending({
      chainId: 1,
    });
    expect(summary).toMatchObject({
      checked: 3,
      confirmed: 1,
      reorged: 1,
      failed: 1,
      errors: [],
    });
    expect(spies.transactionUpdate).toHaveBeenCalledWith({
      where: { id: "tx-confirm" },
      data: {
        status: "confirmed",
        confirmations: 21,
        blockNumber: 100n,
        blockHash: "0xcanonical",
      },
    });
    expect(spies.contractEventUpdateMany).toHaveBeenCalledWith({
      where: { chainId: 1, txHash: "0xtxreorg", logIndex: 1 },
      data: { status: "reorged", verified: false },
    });
    expect(spies.retryUpsert).toHaveBeenCalled();
  });
});
