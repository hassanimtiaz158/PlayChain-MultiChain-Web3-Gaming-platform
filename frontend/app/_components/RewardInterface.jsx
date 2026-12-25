"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { claimReward, getRewards } from "@/lib/token/api";
import StatusBanner from "@/app/_components/StatusBanner";
import TransactionStatus from "@/app/_components/TransactionStatus";

export default function RewardInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [claimHash, setClaimHash] = useState("");
  const [txHash, setTxHash] = useState(null);

  const { data: rewards = [], isLoading } = useQuery({
    queryKey: ["rewards", address, chainId],
    enabled: Boolean(address),
    retry: 0,
    queryFn: () => getRewards(address, chainId),
  });

  const claim = useMutation({
    mutationFn: () =>
      claimReward({ wallet: address, chainId, txHash: claimHash }),
    onSuccess: (data) => {
      setTxHash(data.transactionHash ?? data.reward?.txHash ?? null);
    },
  });

  const list = Array.isArray(rewards)
    ? rewards
    : [rewards].filter((item) => item && !item.error);

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Rewards</h2>
      {isLoading && <StatusBanner loading message="Loading rewards…" />}
      {!isLoading && list.length === 0 ? (
        <p>No rewards yet.</p>
      ) : (
        <ul>
          {list.map((reward) => (
            <li key={reward.id}>
              {reward.amount} WHITE — {reward.status}
            </li>
          ))}
        </ul>
      )}
      <input
        aria-label="Reward claim transaction hash"
        placeholder="Claim transaction hash"
        value={claimHash}
        onChange={(event) => setClaimHash(event.target.value)}
      />
      <button
        className="text-[var(--color-text-brand)]"
        disabled={!address || !claimHash || claim.isPending}
        onClick={() => claim.mutate()}
      >
        Verify claim
      </button>
      {claim.isPending && (
        <StatusBanner
          tone="pending"
          loading
          message="Verifying reward claim…"
        />
      )}
      {claim.isSuccess && (
        <StatusBanner tone="success" message="Reward claim verified" />
      )}
      {claim.error && (
        <StatusBanner
          tone="error"
          error={claim.error}
          onRetry={() => claim.mutate()}
        />
      )}
      <TransactionStatus
        hash={txHash}
        chainId={chainId}
        onRetry={() => claim.mutate()}
      />
    </section>
  );
}
