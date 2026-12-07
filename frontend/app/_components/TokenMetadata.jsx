"use client";

import { useChainId, useReadContract } from "wagmi";
import { getTokenAddress } from "@/app/chain/addresses";

const erc20MetadataAbi = [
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
];

export default function TokenMetadata() {
  const chainId = useChainId();
  const address = getTokenAddress(chainId);

  const { data: name } = useReadContract({
    address,
    abi: erc20MetadataAbi,
    functionName: "name",
    chainId,
    query: { enabled: Boolean(address) },
  });
  const { data: symbol } = useReadContract({
    address,
    abi: erc20MetadataAbi,
    functionName: "symbol",
    chainId,
    query: { enabled: Boolean(address) },
  });
  const { data: decimals } = useReadContract({
    address,
    abi: erc20MetadataAbi,
    functionName: "decimals",
    chainId,
    query: { enabled: Boolean(address) },
  });

  if (!address) {
    return <p>Token metadata unavailable — address not configured.</p>;
  }

  return (
    <p>
      Token: {name} ({symbol}) — {decimals} decimals
    </p>
  );
}
