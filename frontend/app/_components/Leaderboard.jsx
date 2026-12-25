"use client";

import { useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";
import { getLeaderboard } from "@/lib/game/api";

export default function Leaderboard({ chainId, period }) {
  const activeChainId = useChainId();
  const networkId = chainId ?? activeChainId;
  const { data, isLoading } = useQuery({
    queryKey: ["leaderboard", networkId, period],
    retry: 0,
    queryFn: () => getLeaderboard(networkId, period),
  });

  const entries = Array.isArray(data) ? data : [];

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Leaderboard</h2>
      {isLoading ? (
        <p>Loading leaderboard…</p>
      ) : entries.length === 0 ? (
        <p>No scores recorded for this network yet.</p>
      ) : (
        <ol>
          {entries.map((entry) => (
            <li key={`${entry.chainId ?? networkId}-${entry.userId}`}>
              #{entry.rank} — {entry.userId} — {entry.score}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
