"use client";

import { useAccount, useChainId, useBalance, useReadContract } from "wagmi";
import { formatUnits, parseUnits } from "viem";
import { getTokenAddress } from "@/app/chain/addresses";
import StatusBanner from "@/app/_components/StatusBanner";
import { isBelowRequired } from "@/lib/ux/feedback";

const ERC20_BALANCE_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
];

export default function BalanceGuard({ requiredWhite = "0" }) {
  const { address } = useAccount();
  const chainId = useChainId();
  const tokenAddress = getTokenAddress(chainId);
  const required =
    Number(requiredWhite) > 0 ? parseUnits(String(requiredWhite), 18) : 0n;

  const { data: whiteBalance } = useReadContract({
    address: tokenAddress,
    abi: ERC20_BALANCE_ABI,
    functionName: "balanceOf",
    args: [address],
    chainId,
    query: { enabled: Boolean(address && tokenAddress) },
  });

  const { data: nativeBalance } = useBalance({
    address,
    chainId,
    query: { enabled: Boolean(address) },
  });

  if (!address) return null;
  const lowWhite = isBelowRequired(whiteBalance, required);
  const lowGas = Boolean(nativeBalance && nativeBalance.value === 0n);
  if (!lowWhite && !lowGas) return null;

  return (
    <div className="flex flex-col gap-2">
      {lowWhite && (
        <StatusBanner
          tone="error"
          message={`Insufficient WHITE balance: need ${requiredWhite}, have ${formatUnits(whiteBalance ?? 0n, 18)}`}
          guidance="Acquire more WHITE on this network or bridge tokens from another chain, then retry."
        />
      )}
      {lowGas && (
        <StatusBanner
          tone="error"
          message="Insufficient gas balance"
          guidance="Add native gas (ETH/BNB/GT) to your wallet to cover transaction fees, then retry."
        />
      )}
    </div>
  );
}
