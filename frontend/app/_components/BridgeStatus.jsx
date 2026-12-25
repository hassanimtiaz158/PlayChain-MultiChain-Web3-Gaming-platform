"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getBridgeTransaction,
  refundBridgeTransaction,
  retryBridgeTransaction,
} from "@/lib/token/api";
import TransactionStatus from "@/app/_components/TransactionStatus";
import StatusBanner from "@/app/_components/StatusBanner";

const FAILURE_STATUSES = [
  "FAILED",
  "RETRY_REQUIRED",
  "REFUND_PENDING",
  "REFUNDED",
];
const TERMINAL_STATUSES = ["COMPLETED", "REFUNDED"];

export default function BridgeStatus({ id }) {
  const queryClient = useQueryClient();
  const { data: transfer, isLoading } = useQuery({
    queryKey: ["bridge-transfer", id],
    enabled: Boolean(id),
    retry: 0,
    refetchInterval: (query) =>
      TERMINAL_STATUSES.includes(query.state.data?.status) ? false : 5000,
    queryFn: () => getBridgeTransaction(id),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ["bridge-transfer", id] });
  const retry = useMutation({
    mutationFn: (stage) => retryBridgeTransaction(id, stage),
    onSuccess: invalidate,
  });
  const refund = useMutation({
    mutationFn: () => refundBridgeTransaction(id, "User requested refund"),
    onSuccess: invalidate,
  });

  if (!id) return null;
  if (isLoading)
    return <StatusBanner loading message="Bridge status: loading" />;
  if (!transfer)
    return <StatusBanner tone="error" message="Bridge status: unavailable" />;

  return (
    <section className="flex flex-col gap-2">
      <p>Bridge status: {transfer.status ?? "CREATED"}</p>
      {transfer.sourceTx && (
        <div>
          <span>Source transaction: </span>
          <TransactionStatus
            hash={transfer.sourceTx}
            chainId={transfer.sourceChainId}
          />
        </div>
      )}
      {transfer.destTx && (
        <div>
          <span>Destination transaction: </span>
          <TransactionStatus
            hash={transfer.destTx}
            chainId={transfer.destinationChainId}
          />
        </div>
      )}
      {transfer.delayedSince && (
        <p>Bridge delayed since {transfer.delayedSince}</p>
      )}
      {transfer.status === "COMPLETED" && (
        <StatusBanner tone="success" message="Bridge transfer completed" />
      )}
      {FAILURE_STATUSES.includes(transfer.status) && (
        <StatusBanner
          tone="error"
          message={`Bridge issue: ${transfer.lastError ?? transfer.status}`}
          guidance={
            ["FAILED", "RETRY_REQUIRED"].includes(transfer.status)
              ? "Retry the failed stage, or request a refund if the transfer cannot complete."
              : "A refund has been requested or completed. Check the destination or source explorer for status."
          }
        >
          {["FAILED", "RETRY_REQUIRED"].includes(transfer.status) && (
            <div className="flex flex-wrap gap-2">
              {["source", "message", "destination"].map((stage) => (
                <button
                  key={stage}
                  disabled={retry.isPending}
                  onClick={() => retry.mutate(stage)}
                >
                  Retry {stage}
                </button>
              ))}
            </div>
          )}
          {["FAILED", "REFUND_PENDING"].includes(transfer.status) && (
            <button disabled={refund.isPending} onClick={() => refund.mutate()}>
              Request refund
            </button>
          )}
        </StatusBanner>
      )}
      {retry.error && <StatusBanner tone="error" error={retry.error} />}
      {refund.error && <StatusBanner tone="error" error={refund.error} />}
    </section>
  );
}
