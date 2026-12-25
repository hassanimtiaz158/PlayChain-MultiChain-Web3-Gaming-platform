"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { createPurchase, getPaymentCatalog } from "@/lib/token/api";
import { ENERGY_PACKAGES, MULTIPLY_PACKAGES } from "@/app/game/constants";
import StatusBanner from "@/app/_components/StatusBanner";
import TransactionStatus from "@/app/_components/TransactionStatus";

const TIERS = ["basic", "popular", "premium"];

export default function PurchaseInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [txHash, setTxHash] = useState(null);
  const [selected, setSelected] = useState(null);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ["payment-catalog", chainId],
    retry: 0,
    queryFn: () => getPaymentCatalog(chainId),
  });

  const purchase = useMutation({
    mutationFn: (pkg) => {
      const kind = pkg.type === "Energy" ? "energy" : "package";
      const itemId = TIERS[pkg.tier] ?? "basic";
      const configured = Array.isArray(catalog)
        ? catalog.find(
            (item) =>
              item.chainId === chainId &&
              item.kind === kind &&
              item.itemId === itemId,
          )
        : null;
      return createPurchase({
        wallet: address,
        chainId,
        packageId: configured ? `${kind}:${itemId}` : `${kind}:${pkg.tier}`,
        amount: String(configured?.price ?? pkg.amount),
      });
    },
    onSuccess: (data, pkg) => {
      setSelected(pkg);
      setTxHash(data.txHash ?? null);
    },
  });

  const packages = [...ENERGY_PACKAGES, ...MULTIPLY_PACKAGES];

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Purchases</h2>
      {isLoading && <StatusBanner loading message="Loading packages…" />}
      {packages.map((pkg) => (
        <button
          key={`${pkg.type}-${pkg.tier}`}
          className="text-left text-[var(--color-text-brand)]"
          disabled={!address || purchase.isPending}
          onClick={() => purchase.mutate(pkg)}
        >
          {pkg.label} {pkg.type} — {pkg.bonus} ({pkg.amount} WHITE)
        </button>
      ))}
      {purchase.isPending && (
        <StatusBanner tone="pending" loading message="Submitting purchase…" />
      )}
      {purchase.isSuccess && (
        <StatusBanner
          tone="success"
          message={`${selected?.label ?? "Package"} purchase submitted`}
        />
      )}
      {purchase.error && (
        <StatusBanner
          tone="error"
          error={purchase.error}
          onRetry={() => selected && purchase.mutate(selected)}
        />
      )}
      <TransactionStatus
        hash={txHash}
        chainId={chainId}
        onRetry={() => selected && purchase.mutate(selected)}
      />
    </section>
  );
}
