"use client";

import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { getBoostRules, getBoostStats } from "@/lib/token/api";
import StatusBanner from "@/app/_components/StatusBanner";

export default function BoostInterface() {
  const { address } = useAccount();
  const chainId = useChainId();

  const { data: boost = {}, isLoading } = useQuery({
    queryKey: ["boost", address, chainId],
    enabled: Boolean(address),
    retry: 0,
    queryFn: () => getBoostStats(address, chainId),
  });

  const { data: rules = [], isLoading: rulesLoading } = useQuery({
    queryKey: ["boost-rules", chainId],
    retry: 0,
    queryFn: () => getBoostRules(chainId),
  });

  if (!address) return null;
  if (isLoading) return <p>Loading boost…</p>;

  const stats = boost.boostStats ?? {};
  const ruleList = Array.isArray(rules) ? rules : [];

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Boost</h2>
      {Object.entries(stats).length === 0 ? (
        <p>No active boost.</p>
      ) : (
        Object.entries(stats).map(([key, value]) => (
          <p key={key}>
            {key}: {value}
          </p>
        ))
      )}
      {rulesLoading && <StatusBanner loading message="Loading boost rules…" />}
      {ruleList.length > 0 && (
        <ul>
          {ruleList.map((rule) => (
            <li key={rule.boostType}>
              {rule.name ?? rule.boostType} — +{rule.value} for{" "}
              {rule.durationSeconds}s ({rule.price} WHITE
              {Number(rule.minTokenBalance) > 0
                ? `, requires ${rule.minTokenBalance} WHITE`
                : ""}
              )
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
