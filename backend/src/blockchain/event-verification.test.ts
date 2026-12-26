import {
  encodeAbiParameters,
  encodeEventTopics,
  parseAbi,
  toEventSelector,
  type Log,
} from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyContractEvent } from "./event-verification.js";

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
  getChainId: vi.fn(),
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
    blockNumber: 50n,
    blockHash: BLOCK_HASH,
    logIndex: 3,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

function makeReceipt(overrides: Record<string, unknown> = {}) {
  const log = makeLog();
  return {
    status: "success",
    transactionHash: TX_HASH,
    blockNumber: 50n,
    logs: [log],
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.getChainId.mockResolvedValue(1);
  state.getBlockNumber.mockResolvedValue(60n);
  state.getTransactionReceipt.mockImplementation(async () => makeReceipt());
});

describe("On-chain event verification", () => {
  it("verifies contract, chain, receipt, signature, parameters, block and tx hash", async () => {
    const result = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
      requiredConfirmations: 5,
      expectedParams: { player: PLAYER, rewardId: 2, amount: 100 },
    });

    expect(result.verified).toBe(true);
    expect(result.reasons).toEqual([]);
    expect(result.chainId).toBe(1);
    expect(result.blockNumber).toBe(50n);
    expect(result.transactionHash).toBe(TX_HASH);
    expect(result.confirmations).toBe(11);
    expect(result.eventName).toBe("Reward");
  });

  it("rejects contract address, chain ID and event signature mismatches", async () => {
    const result = await verifyContractEvent({
      chainKey: "ethereum",
      address: "0x3333333333333333333333333333333333333333",
      abi: ABI,
      eventName: "Reward",
      log: {
        ...makeLog(),
        topics: [toEventSelector("Transfer(address,address,uint256)")],
      },
    });
    expect(result.verified).toBe(false);
    expect(result.reasons.join(" ")).toContain("Contract address mismatch");
    expect(result.reasons.join(" ")).toContain("Event signature mismatch");

    state.getChainId.mockResolvedValueOnce(56);
    const wrongChain = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
    });
    expect(wrongChain.reasons.join(" ")).toContain("Chain ID mismatch");
  });

  it("rejects reverted receipts, block/hash mismatches, bad parameters and low confirmations", async () => {
    state.getTransactionReceipt.mockResolvedValueOnce(
      makeReceipt({ status: "reverted" }),
    );
    const reverted = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
    });
    expect(reverted.reasons.join(" ")).toContain("status is not success");

    state.getTransactionReceipt.mockResolvedValueOnce(
      makeReceipt({ blockNumber: 51n, transactionHash: "0xccc" }),
    );
    const mismatch = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
    });
    expect(mismatch.reasons.join(" ")).toContain("Block number mismatch");
    expect(mismatch.reasons.join(" ")).toContain("Transaction hash mismatch");

    const params = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
      expectedParams: { amount: 999 },
    });
    expect(params.reasons.join(" ")).toContain(
      "Event parameter amount mismatch",
    );

    const confirmations = await verifyContractEvent({
      chainKey: "ethereum",
      address: CONTRACT,
      abi: ABI,
      eventName: "Reward",
      log: makeLog(),
      requiredConfirmations: 20,
    });
    expect(confirmations.reasons.join(" ")).toContain(
      "Insufficient confirmations",
    );
  });
});
