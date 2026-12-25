"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  useAccount,
  useChainId,
  useReadContract,
  useSwitchChain,
  useWriteContract,
} from "wagmi";
import { parseUnits } from "viem";
import {
  createBridgeTransaction,
  getBridgeQuote,
  getBridgeRoutes,
} from "@/lib/token/api";
import TransactionStatus from "@/app/_components/TransactionStatus";
import BridgeStatus from "@/app/_components/BridgeStatus";
import StatusBanner from "@/app/_components/StatusBanner";
import NetworkGuard from "@/app/_components/NetworkGuard";
import BalanceGuard from "@/app/_components/BalanceGuard";

const ERC20_ABI = [
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
];

export default function BridgeInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  const [routeId, setRouteId] = useState("");
  const [amount, setAmount] = useState("");
  const [sourceTx, setSourceTx] = useState("");
  const [approvalHash, setApprovalHash] = useState(null);
  const [bridgeId, setBridgeId] = useState(null);

  const { data: routes = [], isLoading: routesLoading } = useQuery({
    queryKey: ["bridge-routes"],
    retry: 0,
    queryFn: getBridgeRoutes,
  });
  const routeList = Array.isArray(routes) ? routes : [];
  const selectedRoute = routeId || routeList[0]?.id || "";

  const { data: quote, isLoading: quoteLoading } = useQuery({
    queryKey: ["bridge-quote", selectedRoute, amount],
    enabled: Boolean(selectedRoute && Number(amount) > 0),
    retry: 0,
    queryFn: () => getBridgeQuote(selectedRoute, amount),
  });

  const required = Number(amount) > 0 ? parseUnits(amount, 18) : 0n;
  const { data: allowance } = useReadContract({
    address: quote?.tokenAddress,
    abi: ERC20_ABI,
    functionName: "allowance",
    args: [address, quote?.spender],
    chainId: quote?.sourceChainId,
    query: {
      enabled: Boolean(address && quote?.tokenAddress && quote?.spender),
    },
  });

  const approve = useMutation({
    mutationFn: () =>
      writeContractAsync({
        address: quote.tokenAddress,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [quote.spender, required],
        chainId: quote.sourceChainId,
      }),
    onSuccess: (hash) => setApprovalHash(hash),
  });

  const bridge = useMutation({
    mutationFn: () =>
      createBridgeTransaction({
        wallet: address,
        chainId: quote?.sourceChainId ?? chainId,
        route: selectedRoute,
        amount,
        ...(sourceTx ? { sourceTx } : {}),
      }),
    onSuccess: (data) => setBridgeId(data.id ?? null),
  });

  const needsApproval = Boolean(
    quote?.tokenAddress && quote?.spender && (allowance ?? 0n) < required,
  );
  const wrongSourceChain = Boolean(
    quote?.sourceChainId && chainId !== quote.sourceChainId,
  );

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Bridge WHITE</h2>
      {routesLoading && (
        <StatusBanner loading message="Loading bridge routes…" />
      )}
      {quoteLoading && (
        <StatusBanner loading message="Fetching bridge quote…" />
      )}
      <NetworkGuard expectedChainId={quote?.sourceChainId} />
      <BalanceGuard requiredWhite={amount || "0"} />
      <select
        aria-label="Bridge route"
        value={selectedRoute}
        onChange={(event) => setRouteId(event.target.value)}
      >
        {routeList.length === 0 ? (
          <option value="">No routes available</option>
        ) : (
          routeList.map((route) => (
            <option key={route.id} value={route.id}>
              {route.from} → {route.to}
            </option>
          ))
        )}
      </select>
      <input
        aria-label="Amount"
        inputMode="decimal"
        placeholder="Amount"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      {quote && (
        <p>
          Quote: {quote.amount} WHITE — fee {quote.bridgeFee}, est. gas{" "}
          {quote.estimatedGas}
        </p>
      )}
      {wrongSourceChain && (
        <div className="flex flex-wrap items-center gap-2">
          <span>Switch to the source network to continue.</span>
          <button onClick={() => switchChain({ chainId: quote.sourceChainId })}>
            Switch network
          </button>
        </div>
      )}
      {needsApproval && (
        <button
          className="text-[var(--color-text-brand)]"
          disabled={!address || wrongSourceChain || approve.isPending}
          onClick={() => approve.mutate()}
        >
          Approve WHITE
        </button>
      )}
      <input
        aria-label="Source transaction hash"
        placeholder="Source transaction hash (optional)"
        value={sourceTx}
        onChange={(event) => setSourceTx(event.target.value)}
      />
      <button
        className="text-[var(--color-text-brand)]"
        disabled={
          !address || !selectedRoute || !amount || !quote || bridge.isPending
        }
        onClick={() => bridge.mutate()}
      >
        Bridge
      </button>
      {approve.isPending && (
        <StatusBanner tone="pending" loading message="Approving WHITE…" />
      )}
      {approve.isSuccess && (
        <StatusBanner tone="success" message="WHITE approval submitted" />
      )}
      {approve.error && (
        <StatusBanner
          tone="error"
          error={approve.error}
          onRetry={() => approve.mutate()}
        />
      )}
      {bridge.isPending && (
        <StatusBanner
          tone="pending"
          loading
          message="Submitting bridge transaction…"
        />
      )}
      {bridge.isSuccess && (
        <StatusBanner
          tone="success"
          message="Bridge transaction created — tracking progress below"
        />
      )}
      {bridge.error && (
        <StatusBanner
          tone="error"
          error={bridge.error}
          onRetry={() => bridge.mutate()}
        />
      )}
      <BridgeStatus id={bridgeId} />
      <TransactionStatus
        hash={approvalHash}
        chainId={quote?.sourceChainId}
        onRetry={() => approve.mutate()}
      />
    </section>
  );
}
