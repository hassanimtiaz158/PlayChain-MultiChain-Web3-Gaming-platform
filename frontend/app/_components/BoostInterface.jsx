"use client";

import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { apiGet } from "@/lib/api/client";

export default function BoostInterface() {
  const { address } = useAccount();
  const chainId = useChainId();

  const { data: boost = {}, isLoading } = useQuery({
    queryKey: ["boost", address, chainId],
    enabled: Boolean(address),
    retry: 0,
    queryFn: () => apiGet(`/game/boost?wallet=${address}&chainId=${chainId}`),
  });

  if (!address) return null;
  if (isLoading) return <p>Loading boost…</p>;

  const stats = boost.boostStats ?? {};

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
    </section>
  );
}
