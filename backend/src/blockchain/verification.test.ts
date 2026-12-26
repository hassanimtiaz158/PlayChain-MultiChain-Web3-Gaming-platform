import {
  encodeAbiParameters,
  encodeEventTopics,
  parseAbi,
  type Log,
} from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyTransactionReceipt } from "./verification.js";

const ABI = parseAbi([
  "event Reward(address indexed player, uint256 indexed rewardId, uint256 amount)",
]);
const CONTRACT = "0x1111111111111111111111111111111111111111";
const PLAYER = "0x2222222222222222222222222222222222222222";
const TX_HASH =
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const BLOCK_HASH =
  "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

const state = vi.hoisted(() => ({
  getTransactionReceipt: vi.fn(),
  getBlockNumber: vi.fn(),
}));

vi.mock("./client.js", () => ({
  getPublicClient: () => state,
}));

function makeLog(): Log {
  return {
    address: CONTRACT,
    topics: encodeEventTopics({
      abi: ABI,
      eventName: "Reward",
      args: { player: PLAYER, rewardId: 2n },
    }),
    data: encodeAbiParameters([{ type: "uint256" }], [100n]),
    transactionHash: TX_HASH,
    blockNumber: 100n,
    blockHash: BLOCK_HASH,
    logIndex: 1,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function makeReceipt(overrides: Record<string, unknown> = {}) {
  return {
    status: "success",
    to: CONTRACT,
    transactionHash: TX_HASH,
    blockNumber: 100n,
    logs: [makeLog()],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.getTransactionReceipt.mockResolvedValue(makeReceipt());
  state.getBlockNumber.mockResolvedValue(112n);
});

describe("Transaction receipt verification", () => {
  it("verifies a successful receipt, confirmations and decoded event logs", async () => {
    const result = await verifyTransactionReceipt("ethereum", TX_HASH, {
      expectedContract: CONTRACT.toUpperCase().replace("0X", "0x"),
      expectedEvent: "Reward",
      eventAbi: ABI,
      confirmations: 12,
    });

    expect(state.getTransactionReceipt).toHaveBeenCalledWith({
      hash: TX_HASH,
    });
    expect(state.getBlockNumber).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      verified: true,
      chainId: 1,
      blockNumber: 100n,
      transactionHash: TX_HASH,
      contractAddress: CONTRACT,
    });
    expect(result.logs).toHaveLength(1);
    expect(result.logs[0]).toMatchObject({
      eventName: "Reward",
      args: { player: PLAYER, rewardId: 2n, amount: 100n },
    });
  });

  it("maps BSC receipts to chain 56 and skips log parsing without an ABI", async () => {
    const result = await verifyTransactionReceipt("bsc", TX_HASH);

    expect(result).toMatchObject({
      verified: true,
      chainId: 56,
      logs: [],
    });
    expect(state.getBlockNumber).not.toHaveBeenCalled();
  });

  it("rejects reverted transactions and unexpected contracts", async () => {
    state.getTransactionReceipt.mockResolvedValueOnce(
      makeReceipt({ status: "reverted" }),
    );
    await expect(verifyTransactionReceipt("ethereum", TX_HASH)).rejects.toThrow(
      "Transaction reverted",
    );

    state.getTransactionReceipt.mockResolvedValueOnce(
      makeReceipt({
        to: "0x3333333333333333333333333333333333333333",
      }),
    );
    await expect(
      verifyTransactionReceipt("ethereum", TX_HASH, {
        expectedContract: CONTRACT,
      }),
    ).rejects.toThrow("Unexpected emitting contract");
  });

  it("rejects receipts that do not meet the confirmation threshold", async () => {
    state.getBlockNumber.mockResolvedValueOnce(111n);

    await expect(
      verifyTransactionReceipt("ethereum", TX_HASH, { confirmations: 12 }),
    ).rejects.toThrow("Insufficient confirmations");
  });
});
