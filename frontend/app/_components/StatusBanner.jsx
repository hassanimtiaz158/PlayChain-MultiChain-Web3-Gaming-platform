"use client";

import { classifyError } from "@/lib/ux/feedback";

const TONE_COLOR = {
  info: "text-blue-300",
  pending: "text-yellow-300",
  success: "text-green-300",
  error: "text-red-400",
};

export default function StatusBanner({
  tone = "info",
  loading = false,
  message,
  error,
  guidance,
  onRetry,
  retryLabel = "Retry",
  children,
}) {
  const classified = error ? classifyError(error) : null;
  const resolvedTone = error ? "error" : tone;
  const text = message ?? classified?.message ?? null;
  if (!loading && !text && !children) return null;

  return (
    <div
      role={resolvedTone === "error" ? "alert" : "status"}
      data-tone={resolvedTone}
      className={`flex flex-col gap-1 ${TONE_COLOR[resolvedTone] ?? TONE_COLOR.info}`}
    >
      {loading && <span>Loading…</span>}
      {text && <span>{text}</span>}
      {(guidance ?? classified?.guidance) && (
        <p>{guidance ?? classified.guidance}</p>
      )}
      {onRetry && (!classified || classified.retryable) && (
        <button onClick={onRetry}>{retryLabel}</button>
      )}
      {children}
    </div>
  );
}
