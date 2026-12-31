"use client";

import { useChainId, useSwitchChain } from "wagmi";

const GAMEPLAY_NETWORKS =
  process.env.NEXT_PUBLIC_STAGING === "true"
    ? [
        { id: 11155111, name: "Sepolia" },
        { id: 97, name: "BNB Smart Chain Testnet" },
      ]
    : [
        { id: 1, name: "Ethereum" },
        { id: 56, name: "BNB Smart Chain" },
      ];

export default function NetworkSelector() {
  const chainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();
  const active = GAMEPLAY_NETWORKS.find((network) => network.id === chainId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>
        Network: {active ? active.name : `Unsupported (chain ${chainId})`}
      </span>
      {GAMEPLAY_NETWORKS.map((network) => (
        <button
          key={network.id}
          className="text-[var(--color-text-brand)]"
          disabled={isPending || chainId === network.id}
          onClick={() => switchChain({ chainId: network.id })}
        >
          {network.name}
        </button>
      ))}
      {!active && (
        <span className="text-red-400">Switch to a supported network</span>
      )}
    </div>
  );
}
