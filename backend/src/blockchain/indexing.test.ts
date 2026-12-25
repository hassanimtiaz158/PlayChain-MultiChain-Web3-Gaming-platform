import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContractEventIndexer } from "./indexer.js";
import { getIndexingSources } from "./indexing-sources.js";

const spies = vi.hoisted(() => ({
  getContractEvents: vi.fn(),
  upsert: vi.fn(),
  findMany: vi.fn().mockResolvedValue([]),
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

vi.mock("./events.js", () => ({
  getContractEvents: spies.getContractEvents,
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    contractEvent: {
      upsert: spies.upsert,
      findMany: spies.findMany,
    },
  },
}));

const sampleLog = {
  transactionHash: "0xabc123",
  logIndex: 4,
  blockNumber: 12345n,
  args: { player: "0xuser", amount: 1000000000000000000n },
};

beforeEach(() => {
  vi.clearAllMocks();
  spies.getContractEvents.mockResolvedValue([sampleLog]);
  spies.upsert.mockImplementation(async ({ create }: { create: unknown }) => ({
    id: "event-1",
    ...(create as object),
  }));
});

describe("Blockchain event indexing", () => {
  it("defines configured sources for tokens, adapters, payments, rewards, upgrades and boosts", () => {
    const sources = getIndexingSources();
    expect(sources.map((source) => source.id)).toEqual([
      "gatelayer-original-token",
      "gatelayer-bridge-adapter",
      "ethereum-bridged-token",
      "bsc-bridged-token",
      "ethereum-game-economy",
      "bsc-game-economy",
    ]);
    expect(getIndexingSources({ category: "rewards" })).toHaveLength(2);
    expect(getIndexingSources({ category: "boosts" })).toHaveLength(2);
    expect(getIndexingSources({ category: "upgrades" })).toHaveLength(2);
    expect(getIndexingSources({ chainId: 10088 })).toHaveLength(2);
  });

  it("stores contract address, block number and serialized event payload", async () => {
    const indexer = new ContractEventIndexer();
    const result = await indexer.index(
      "ethereum",
      "0xethgame",
      getIndexingSources({ category: "rewards" })[0].abi,
      "Reward",
      100n,
    );

    expect(spies.getContractEvents).toHaveBeenCalledWith(
      "ethereum",
      "0xethgame",
      expect.anything(),
      "Reward",
      100n,
    );
    expect(spies.upsert.mock.calls[0][0].create).toMatchObject({
      chainId: 1,
      address: "0xethgame",
      blockNumber: 12345n,
      txHash: "0xabc123",
      logIndex: 4,
      eventName: "Reward",
    });
    expect(spies.upsert.mock.calls[0][0].create.payload).toContain(
      '"amount":"1000000000000000000"',
    );
    expect(result).toMatchObject({ chainId: 1, found: 1, indexed: 1 });
  });

  it("indexes a category across chains without halting on RPC errors", async () => {
    const indexer = new ContractEventIndexer();
    spies.getContractEvents
      .mockResolvedValueOnce([sampleLog])
      .mockRejectedValueOnce(new Error("RPC unavailable"));

    const summary = await indexer.indexSources({ category: "rewards" });
    expect(summary.sources).toBe(2);
    expect(summary.found).toBe(1);
    expect(summary.indexed).toBe(1);
    expect(summary.results[1]).toMatchObject({
      eventName: "Reward",
      error: "RPC unavailable",
    });
  });
});
