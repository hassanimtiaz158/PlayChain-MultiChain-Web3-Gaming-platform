"use client";

import { useChainId, useSwitchChain } from "wagmi";
import StatusBanner from "@/app/_components/StatusBanner";
import { requiresNetworkSwitch } from "@/lib/ux/feedback";

const NETWORK_NAMES = {
  1: "Ethereum",
  56: "BNB Smart Chain",
  10088: "GateLayer",
};

export default function NetworkGuard({ expectedChainId }) {
  const activeChainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();
  const mismatch = expectedChainId
    ? requiresNetworkSwitch(expectedChainId, activeChainId)
    : activeChainId !== 1 && activeChainId !== 56 && activeChainId !== 10088;
  if (!mismatch) return null;

  const targetChainId = expectedChainId ?? 1;
  return (
    <StatusBanner
      tone="error"
      message={`Network mismatch: connected to chain ${activeChainId}`}
      guidance={`Switch your wallet to ${NETWORK_NAMES[targetChainId] ?? `chain ${targetChainId}`} to continue.`}
    >
      <button
        disabled={isPending}
        onClick={() => switchChain({ chainId: targetChainId })}
      >
        Switch network
      </button>
    </StatusBanner>
  );
}
