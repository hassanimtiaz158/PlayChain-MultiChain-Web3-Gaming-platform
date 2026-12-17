import { env } from "../config/env.js";

export type BridgeChainKey = "ethereum" | "bsc" | "gatelayer";

export const LAYERZERO_EIDS: Record<BridgeChainKey, number> = {
  ethereum: 30101,
  bsc: 30102,
  gatelayer: 30389,
};

export const LAYERZERO_ENDPOINTS: Record<BridgeChainKey, `0x${string}`> = {
  ethereum: "0x1a44076050125825900e736c501f859c50fE728c",
  bsc: "0x1a44076050125825900e736c501f859c50fE728c",
  gatelayer: "0xcb566e3B6934Fa77258d68ea18E931fa75e1aaAa",
};

export const GATELAYER_MESSAGING = {
  sendUln302: "0xe1844c5D63a9543023008D332Bd3d2e6f1FE1043" as const,
  receiveUln302: "0x2367325334447C5E1E0f1b3a6fB947b262F58312" as const,
  executor: "0x4208D6E27538189bB48E603D6123A94b8Abe0A0b" as const,
  blockedLibrary: "0x26463a4af811c256f669524ec2dc1ba7e7a83c37" as const,
};

export const BRIDGE_ROUTES = [
  { id: "gatelayer-to-ethereum", from: "gatelayer", to: "ethereum" },
  { id: "gatelayer-to-bsc", from: "gatelayer", to: "bsc" },
  { id: "ethereum-to-gatelayer", from: "ethereum", to: "gatelayer" },
  { id: "bsc-to-gatelayer", from: "bsc", to: "gatelayer" },
  { id: "ethereum-to-bsc", from: "ethereum", to: "bsc" },
  { id: "bsc-to-ethereum", from: "bsc", to: "ethereum" },
] as const;

export const BRIDGE_STATUSES = [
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
] as const;

export const BRIDGE_SECURITY = {
  requiredDvns: env.BRIDGE_REQUIRED_DVNS,
  confirmations: env.BRIDGE_CONFIRMATIONS,
  libraryGracePeriod: 0,
  enforcedReceiveGas: 200_000n,
  rateLimitsEnabled: true,
};

export const BRIDGE_EVENTS = {
  depositLocked: "DepositLocked(address,uint256,uint32,uint256,bytes32)",
  releaseCompleted: "ReleaseCompleted(address,uint256,uint256,bytes32)",
  tokenMinted: "TokenMinted(address,uint32,uint256,bytes32)",
  returnBurned: "ReturnBurned(address,uint32,uint256,uint256,bytes32)",
  bridgeMint: "BridgeMint(address,uint256)",
  bridgeBurn: "BridgeBurn(address,uint256)",
} as const;

export const BRIDGE_ADAPTER_ADDRESSES: Record<BridgeChainKey, string> = {
  gatelayer: env.GATELAYER_ADAPTER_ADDRESS,
  ethereum: env.ETHEREUM_ADAPTER_ADDRESS,
  bsc: env.BSC_ADAPTER_ADDRESS,
};

export function getBridgeRoute(from: BridgeChainKey, to: BridgeChainKey) {
  return (
    BRIDGE_ROUTES.find((route) => route.from === from && route.to === to) ??
    null
  );
}

export function getEndpointId(chain: BridgeChainKey) {
  return LAYERZERO_EIDS[chain];
}
