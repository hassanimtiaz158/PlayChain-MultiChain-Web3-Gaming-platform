"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { getUpgradeCatalog } from "@/lib/game/api";
import { createUpgrade } from "@/lib/token/api";
import StatusBanner from "@/app/_components/StatusBanner";
import TransactionStatus from "@/app/_components/TransactionStatus";

export default function UpgradeInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [txHash, setTxHash] = useState(null);
  const [selected, setSelected] = useState(null);

  const { data: upgrades = [], isLoading } = useQuery({
    queryKey: ["upgrades", chainId],
    retry: 0,
    queryFn: () => getUpgradeCatalog(chainId),
  });

  const buy = useMutation({
    mutationFn: (upgrade) =>
      createUpgrade({
        wallet: address,
        chainId,
        upgradeId: upgrade.upgradeId ?? upgrade.id,
      }),
    onSuccess: (data, upgrade) => {
      setSelected(upgrade);
      setTxHash(data.txHash ?? null);
    },
  });

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Upgrades</h2>
      {isLoading && <StatusBanner loading message="Loading upgrades…" />}
      {!isLoading && (!Array.isArray(upgrades) || upgrades.length === 0) ? (
        <p>No upgrades configured.</p>
      ) : (
        upgrades.map((upgrade) => (
          <button
            key={upgrade.upgradeId ?? upgrade.id}
            className="text-left text-[var(--color-text-brand)]"
            disabled={!address || buy.isPending}
            onClick={() => buy.mutate(upgrade)}
          >
            {upgrade.name ?? upgrade.upgradeId} —{" "}
            {upgrade.price ?? "price on request"}
            {Number(upgrade.minTokenBalance) > 0
              ? ` (requires ${upgrade.minTokenBalance} WHITE)`
              : ""}
          </button>
        ))
      )}
      {buy.isPending && (
        <StatusBanner tone="pending" loading message="Submitting upgrade…" />
      )}
      {buy.isSuccess && (
        <StatusBanner
          tone="success"
          message={`${selected?.name ?? "Upgrade"} purchase submitted`}
        />
      )}
      {buy.error && (
        <StatusBanner
          tone="error"
          error={buy.error}
          onRetry={() => selected && buy.mutate(selected)}
        />
      )}
      <TransactionStatus
        hash={txHash}
        chainId={chainId}
        onRetry={() => selected && buy.mutate(selected)}
      />
    </section>
  );
}
