"use client";

import { useWaitForTransactionReceipt } from "wagmi";
import StatusBanner from "@/app/_components/StatusBanner";
import { PENDING_TX_LABEL } from "@/lib/ux/feedback";

export default function TransactionStatus({
  hash,
  chainId,
  onRetry,
  pendingLabel,
}) {
  const { isLoading, isSuccess, isError, error, data } =
    useWaitForTransactionReceipt({
      hash,
      chainId,
      query: { enabled: Boolean(hash) },
    });

  if (!hash) return null;

  if (isLoading) {
    return (
      <StatusBanner
        tone="pending"
        loading
        message={pendingLabel ?? `${PENDING_TX_LABEL} (${hash})`}
      />
    );
  }

  if (isError) {
    return (
      <StatusBanner
        tone="error"
        message={`Transaction failed (${hash})`}
        error={error}
        onRetry={onRetry}
      />
    );
  }

  if (isSuccess) {
    return (
      <StatusBanner
        tone="success"
        message={`Transaction confirmed in block ${data?.blockNumber?.toString()}`}
      />
    );
  }

  return <StatusBanner tone="pending" message="Transaction submitted…" />;
}
