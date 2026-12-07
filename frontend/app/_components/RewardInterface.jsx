"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { apiGet, apiPost } from "@/lib/api/client";
import TransactionStatus from "@/app/_components/TransactionStatus";

export default function RewardInterface() {
  const { address } = useAccount();
  const chainId = useChainId();
  const [txHash, setTxHash] = useState(null);

  const { data: reward = {} } = useQuery({
    queryKey: ["rewards", address, chainId],
    enabled: Boolean(address),
    retry: 0,
    queryFn: () => apiGet(`/rewards?wallet=${address}&chainId=${chainId}`),
  });

  const claim = useMutation({
    mutationFn: () => apiPost("/rewards/claim", { wallet: address, chainId }),
    onSuccess: (data) => setTxHash(data.txHash ?? null),
  });

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg">Rewards</h2>
      <p>Eligible: {reward.eligibleAmount ?? 0}</p>
      <button
        className="text-[var(--color-text-brand)]"
        disabled={!address || !reward.eligible || claim.isPending}
        onClick={() => claim.mutate()}
      >
        Claim reward
      </button>
      {claim.error && <p>{claim.error.message}</p>}
      <TransactionStatus hash={txHash} chainId={chainId} />
    </section>
  );
}
