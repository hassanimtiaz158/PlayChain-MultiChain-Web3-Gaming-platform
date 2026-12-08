import { env } from "../config/env.js";

export type ChainKey = "ethereum" | "bsc" | "gatelayer";

export type ChainDefinition = {
  id: number;
  name: string;
  rpcUrl: string;
  explorer: string;
  tokenAddress: string;
  gameplay: boolean;
};

export const CHAIN_CONFIG: Record<ChainKey, ChainDefinition> = {
  ethereum: {
    id: 1,
    name: "Ethereum Mainnet",
    rpcUrl: env.ETHEREUM_RPC_URL,
    explorer: "https://etherscan.io",
    tokenAddress: env.WHITE_TOKEN_ETHEREUM_ADDRESS,
    gameplay: true,
  },
  bsc: {
    id: 56,
    name: "BNB Smart Chain Mainnet",
    rpcUrl: env.BSC_RPC_URL,
    explorer: "https://bscscan.com",
    tokenAddress: env.WHITE_TOKEN_BSC_ADDRESS,
    gameplay: true,
  },
  gatelayer: {
    id: 10088,
    name: "GateLayer Mainnet",
    rpcUrl: env.GATELAYER_RPC_URL,
    explorer: "https://www.gatescan.org/gatelayer",
    tokenAddress: env.GATELAYER_ORIGINAL_TOKEN_ADDRESS,
    gameplay: false,
  },
};

export const CHAIN_KEYS = Object.keys(CHAIN_CONFIG) as ChainKey[];

export function getChainConfig(
  chain: ChainKey | number,
): ChainDefinition | null {
  if (typeof chain === "number") {
    return (
      CHAIN_KEYS.map((key) => CHAIN_CONFIG[key]).find((c) => c.id === chain) ??
      null
    );
  }
  return CHAIN_CONFIG[chain] ?? null;
}
