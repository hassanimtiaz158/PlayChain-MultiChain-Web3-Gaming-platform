"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { apiPost } from "@/lib/api/client";
import { ENERGY_PACKAGES, MULTIPLY_PACKAGES } from "@/app/game/constants";
import TransactionStatus from "@/app/_components/TransactionStatus";

export default function PurchaseInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [txHash, setTxHash] = useState(null);

  const purchase = useMutation({
    mutationFn: (pkg) =>
      apiPost("/purchases", { wallet: address, chainId, package: pkg }),
    onSuccess: (data) => setTxHash(data.txHash ?? null),
  });

  const packages = [...ENERGY_PACKAGES, ...MULTIPLY_PACKAGES];

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Purchases</h2>
      {packages.map((pkg) => (
        <button
          key={`${pkg.type}-${pkg.tier}`}
          className="text-left text-[var(--color-text-brand)]"
          disabled={!address || purchase.isPending}
          onClick={() => purchase.mutate(pkg)}
        >
          {pkg.label} {pkg.type} — {pkg.bonus}
        </button>
      ))}
      {purchase.error && <p>{purchase.error.message}</p>}
      <TransactionStatus hash={txHash} chainId={chainId} />
    </section>
  );
}
