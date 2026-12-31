"use client";

import { useChainId, useSwitchChain } from "wagmi";
import StatusBanner from "@/app/_components/StatusBanner";
import { requiresNetworkSwitch } from "@/lib/ux/feedback";

const NETWORK_NAMES = {
  1: "Ethereum",
  56: "BNB Smart Chain",
  10088: "GateLayer",
  11155111: "Sepolia",
  97: "BNB Smart Chain Testnet",
  100881: "GateLayer Testnet",
};

const STAGING_NETWORK_IDS = [11155111, 97, 100881];
const PRODUCTION_NETWORK_IDS = [1, 56, 10088];

export default function NetworkGuard({ expectedChainId }) {
  const activeChainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();
  const supported =
    process.env.NEXT_PUBLIC_STAGING === "true"
      ? STAGING_NETWORK_IDS
      : PRODUCTION_NETWORK_IDS;
  const mismatch = expectedChainId
    ? requiresNetworkSwitch(expectedChainId, activeChainId)
    : !supported.includes(activeChainId);
  if (!mismatch) return null;

  const targetChainId = expectedChainId ?? supported[0];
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
