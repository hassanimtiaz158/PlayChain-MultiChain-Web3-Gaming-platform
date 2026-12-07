"use client";

import { useWaitForTransactionReceipt } from "wagmi";

export default function TransactionStatus({ hash, chainId }) {
  const { isLoading, isSuccess, isError, data } = useWaitForTransactionReceipt({
    hash,
    chainId,
    query: { enabled: Boolean(hash) },
  });

  if (!hash) return null;

  if (isLoading) {
    return <p>Transaction submitted ({hash}) — waiting for confirmation…</p>;
  }

  if (isError) {
    return <p>Transaction failed ({hash})</p>;
  }

  if (isSuccess) {
    return (
      <p>Transaction confirmed in block {data?.blockNumber?.toString()}</p>
    );
  }

  return <p>Transaction submitted…</p>;
}
