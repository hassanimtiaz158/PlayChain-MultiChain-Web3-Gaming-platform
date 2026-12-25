import type { Abi } from "viem";
import { env } from "../config/env.js";
import { BRIDGE_ADAPTER_ADDRESSES } from "./bridge-config.js";
import { CHAIN_CONFIG, type ChainKey } from "./config.js";

/** Original GateLayer WHITE token (not redeployed). */
export const ORIGINAL_GATELAYER_TOKEN_ADDRESS =
  "0xd5b45862ba301255c93d811564bfb47ccc4e73df";

export type IndexingCategory =
  | "token"
  | "bridge-adapter"
  | "game-payments"
  | "rewards"
  | "upgrades"
  | "boosts";

export type IndexingSource = {
  id: string;
  categories: IndexingCategory[];
  chainKey: ChainKey;
  chainId: number;
  address: string;
  abi: Abi;
  eventNames: string[];
};

export const ERC20_EVENT_ABI = [
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Approval",
    inputs: [
      { name: "owner", type: "address", indexed: true },
      { name: "spender", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as Abi;

export const BRIDGED_TOKEN_EVENT_ABI = [
  ...ERC20_EVENT_ABI,
  {
    type: "event",
    name: "BridgeMint",
    inputs: [
      { name: "to", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BridgeBurn",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
] as Abi;

export const BRIDGE_ADAPTER_EVENT_ABI = [
  {
    type: "event",
    name: "DepositLocked",
    inputs: [
      { name: "user", type: "address", indexed: true },
      { name: "nonce", type: "uint256", indexed: true },
      { name: "destinationEid", type: "uint32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "messageId", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ReleaseCompleted",
    inputs: [
      { name: "user", type: "address", indexed: true },
      { name: "nonce", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "messageId", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "TokenMinted",
    inputs: [
      { name: "to", type: "address", indexed: true },
      { name: "sourceEid", type: "uint32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "messageId", type: "bytes32", indexed: true },
    ],
  },
  {
    type: "event",
    name: "ReturnBurned",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "destinationEid", type: "uint32", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
      { name: "nonce", type: "uint256", indexed: false },
      { name: "messageId", type: "bytes32", indexed: false },
    ],
  },
] as Abi;

export const GAME_ECONOMY_FULL_EVENT_ABI = [
  {
    type: "event",
    name: "Payment",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Purchase",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "packageId", type: "uint256", indexed: true },
      { name: "price", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "Reward",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "rewardId", type: "uint256", indexed: true },
      { name: "amount", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "UpgradePurchased",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "upgradeId", type: "uint256", indexed: true },
      { name: "level", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "BoostActivated",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "boostId", type: "uint256", indexed: true },
      { name: "until", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ConfigUpdated",
    inputs: [
      { name: "key", type: "string", indexed: true },
      { name: "id", type: "uint256", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "NonceConsumed",
    inputs: [
      { name: "player", type: "address", indexed: true },
      { name: "nonce", type: "uint256", indexed: false },
    ],
  },
] as Abi;

const GAME_ECONOMY_EVENTS = [
  "Payment",
  "Purchase",
  "Reward",
  "UpgradePurchased",
  "BoostActivated",
  "ConfigUpdated",
  "NonceConsumed",
];

function buildSources(): IndexingSource[] {
  const candidates: IndexingSource[] = [
    {
      id: "gatelayer-original-token",
      categories: ["token"],
      chainKey: "gatelayer",
      chainId: CHAIN_CONFIG.gatelayer.id,
      address:
        env.GATELAYER_ORIGINAL_TOKEN_ADDRESS ||
        ORIGINAL_GATELAYER_TOKEN_ADDRESS,
      abi: ERC20_EVENT_ABI,
      eventNames: ["Transfer", "Approval"],
    },
    {
      id: "gatelayer-bridge-adapter",
      categories: ["bridge-adapter", "token"],
      chainKey: "gatelayer",
      chainId: CHAIN_CONFIG.gatelayer.id,
      address: BRIDGE_ADAPTER_ADDRESSES.gatelayer,
      abi: BRIDGE_ADAPTER_EVENT_ABI,
      eventNames: [
        "DepositLocked",
        "ReleaseCompleted",
        "TokenMinted",
        "ReturnBurned",
      ],
    },
    {
      id: "ethereum-bridged-token",
      categories: ["token"],
      chainKey: "ethereum",
      chainId: CHAIN_CONFIG.ethereum.id,
      address: CHAIN_CONFIG.ethereum.tokenAddress,
      abi: BRIDGED_TOKEN_EVENT_ABI,
      eventNames: ["Transfer", "Approval", "BridgeMint", "BridgeBurn"],
    },
    {
      id: "bsc-bridged-token",
      categories: ["token"],
      chainKey: "bsc",
      chainId: CHAIN_CONFIG.bsc.id,
      address: CHAIN_CONFIG.bsc.tokenAddress,
      abi: BRIDGED_TOKEN_EVENT_ABI,
      eventNames: ["Transfer", "Approval", "BridgeMint", "BridgeBurn"],
    },
    {
      id: "ethereum-game-economy",
      categories: ["game-payments", "rewards", "upgrades", "boosts"],
      chainKey: "ethereum",
      chainId: CHAIN_CONFIG.ethereum.id,
      address: env.GAME_PAYMENT_ETHEREUM_ADDRESS,
      abi: GAME_ECONOMY_FULL_EVENT_ABI,
      eventNames: GAME_ECONOMY_EVENTS,
    },
    {
      id: "bsc-game-economy",
      categories: ["game-payments", "rewards", "upgrades", "boosts"],
      chainKey: "bsc",
      chainId: CHAIN_CONFIG.bsc.id,
      address: env.GAME_PAYMENT_BSC_ADDRESS,
      abi: GAME_ECONOMY_FULL_EVENT_ABI,
      eventNames: GAME_ECONOMY_EVENTS,
    },
  ];

  return candidates.filter((source) => Boolean(source.address));
}

export const CATEGORY_EVENTS: Record<IndexingCategory, string[]> = {
  token: [
    "Transfer",
    "Approval",
    "BridgeMint",
    "BridgeBurn",
    "DepositLocked",
    "ReleaseCompleted",
    "TokenMinted",
    "ReturnBurned",
  ],
  "bridge-adapter": [
    "DepositLocked",
    "ReleaseCompleted",
    "TokenMinted",
    "ReturnBurned",
  ],
  "game-payments": ["Payment", "Purchase", "ConfigUpdated", "NonceConsumed"],
  rewards: ["Reward"],
  upgrades: ["UpgradePurchased"],
  boosts: ["BoostActivated"],
};

export function getIndexingSources(
  filter: { category?: IndexingCategory; chainId?: number } = {},
): IndexingSource[] {
  return buildSources()
    .filter(
      (source) =>
        (!filter.category || source.categories.includes(filter.category)) &&
        (!filter.chainId || source.chainId === filter.chainId),
    )
    .map((source) => ({
      ...source,
      eventNames: filter.category
        ? source.eventNames.filter((name) =>
            CATEGORY_EVENTS[filter.category as IndexingCategory].includes(name),
          )
        : source.eventNames,
    }));
}
