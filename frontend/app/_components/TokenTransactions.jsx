"use client";

import { useQuery } from "@tanstack/react-query";
import { useAccount, useChainId } from "wagmi";
import { apiGet } from "@/lib/api/client";
import TransactionStatus from "@/app/_components/TransactionStatus";

export default function TokenTransactions() {
  const { address } = useAccount();
  const chainId = useChainId();

  const { data: transactions = [], isLoading } = useQuery({
    queryKey: ["transactions", address, chainId],
    enabled: Boolean(address),
    retry: 0,
    queryFn: () => apiGet(`/transactions?wallet=${address}&chainId=${chainId}`),
  });

  if (!address) return null;
  if (isLoading) return <p>Loading transactions…</p>;
  const list = Array.isArray(transactions) ? transactions : [];
  if (list.length === 0) return <p>No token transactions yet.</p>;

  return (
    <ul className="flex flex-col gap-2">
      {list.map((transaction) => (
        <li key={transaction.hash ?? transaction.id}>
          <span>{transaction.type ?? "transfer"}</span>
          <TransactionStatus
            hash={transaction.hash}
            chainId={transaction.chainId ?? chainId}
          />
        </li>
      ))}
    </ul>
  );
}
