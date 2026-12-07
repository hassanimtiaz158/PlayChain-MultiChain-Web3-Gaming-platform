"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { apiPost } from "@/lib/api/client";
import TransactionStatus from "@/app/_components/TransactionStatus";

const ROUTES = [
  { id: "gl-to-eth", label: "GateLayer → Ethereum" },
  { id: "gl-to-bsc", label: "GateLayer → BSC" },
  { id: "eth-to-gl", label: "Ethereum → GateLayer" },
  { id: "bsc-to-gl", label: "BSC → GateLayer" },
  { id: "eth-to-bsc", label: "Ethereum → BSC (if supported)" },
  { id: "bsc-to-eth", label: "BSC → Ethereum (if supported)" },
];

export default function BridgeInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [routeId, setRouteId] = useState(ROUTES[0].id);
  const [amount, setAmount] = useState("");
  const [txHash, setTxHash] = useState(null);

  const bridge = useMutation({
    mutationFn: () =>
      apiPost("/bridge", { wallet: address, chainId, route: routeId, amount }),
    onSuccess: (data) => setTxHash(data.txHash ?? null),
  });

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Bridge WHITE</h2>
      <select
        aria-label="Bridge route"
        value={routeId}
        onChange={(event) => setRouteId(event.target.value)}
      >
        {ROUTES.map((route) => (
          <option key={route.id} value={route.id}>
            {route.label}
          </option>
        ))}
      </select>
      <input
        aria-label="Amount"
        inputMode="decimal"
        placeholder="Amount"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <button
        className="text-[var(--color-text-brand)]"
        disabled={!address || !amount || bridge.isPending}
        onClick={() => bridge.mutate()}
      >
        Bridge
      </button>
      {bridge.error && <p>{bridge.error.message}</p>}
      <TransactionStatus hash={txHash} chainId={chainId} />
    </section>
  );
}
