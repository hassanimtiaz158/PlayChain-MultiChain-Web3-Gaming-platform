"use client";

import { useAccount, useChainId, useReadContract } from "wagmi";
import { formatUnits } from "viem";
import { getTokenAddress } from "@/app/chain/addresses";

const erc20Abi = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
];

export default function TokenBalance() {
  const { address } = useAccount();
  const chainId = useChainId();
  const tokenAddress = getTokenAddress(chainId);

  const { data: balance, isLoading } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address],
    chainId,
    query: { enabled: Boolean(address && tokenAddress) },
  });

  const { data: decimals } = useReadContract({
    address: tokenAddress,
    abi: erc20Abi,
    functionName: "decimals",
    chainId,
    query: { enabled: Boolean(tokenAddress) },
  });

  if (!tokenAddress) {
    return <span>WHITE token address not configured for this network</span>;
  }
  if (!address) return null;
  if (isLoading) return <span>Loading WHITE balance…</span>;

  return <span>WHITE: {formatUnits(balance ?? 0n, decimals ?? 18)}</span>;
}
