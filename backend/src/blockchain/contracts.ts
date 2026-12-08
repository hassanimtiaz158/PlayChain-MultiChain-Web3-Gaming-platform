import { getPublicClient } from "./client.js";
import type { ChainKey } from "./config.js";

export const ERC20_ABI = [
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
  {
    name: "totalSupply",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

export function getTokenBalance(
  chainKey: ChainKey,
  tokenAddress: string,
  walletAddress: string,
) {
  return getPublicClient(chainKey).readContract({
    address: tokenAddress as `0x${string}`,
    abi: ERC20_ABI,
    functionName: "balanceOf",
    args: [walletAddress as `0x${string}`],
  });
}

export function getTokenMetadata(chainKey: ChainKey, tokenAddress: string) {
  const client = getPublicClient(chainKey);
  const address = tokenAddress as `0x${string}`;

  return Promise.all([
    client.readContract({ address, abi: ERC20_ABI, functionName: "name" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "symbol" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({
      address,
      abi: ERC20_ABI,
      functionName: "totalSupply",
    }),
  ]).then(([name, symbol, decimals, totalSupply]) => ({
    name,
    symbol,
    decimals,
    totalSupply: totalSupply.toString(),
  }));
}
