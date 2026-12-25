export const LOADING_LABEL = "Loading…";
export const PENDING_TX_LABEL =
  "Transaction pending — waiting for confirmation…";

const GUIDANCE = {
  "insufficient-balance":
    "Acquire more WHITE on this network, or bridge tokens from another chain, then try again.",
  "insufficient-gas":
    "Add native gas (ETH/BNB/GT) to your wallet to cover transaction fees, then retry.",
  "network-mismatch":
    "Switch your wallet to the required network and try again.",
  "expired-session":
    "Your session expired. Reconnect your wallet to sign a fresh authentication challenge.",
  duplicate: "This action was already submitted. Check transaction history.",
  retryable:
    "The transaction could not be confirmed. Check the block explorer, then retry if it is not pending.",
  unknown: "Check your connection and try again.",
};

export function classifyError(error) {
  const code = typeof error?.code === "string" ? error.code : "";
  const raw =
    typeof error === "string"
      ? error
      : String(error?.message ?? error?.error ?? "Request failed");

  if (
    code === "INSUFFICIENT_TOKEN_BALANCE" ||
    /insufficient white/i.test(raw)
  ) {
    return {
      kind: "insufficient-balance",
      message: raw || "Insufficient WHITE balance",
      guidance: GUIDANCE["insufficient-balance"],
      retryable: true,
    };
  }
  if (
    code === "INSUFFICIENT_GAS" ||
    /insufficient funds|insufficient gas|intrinsic transaction cost|gas required exceeds/i.test(
      raw,
    )
  ) {
    return {
      kind: "insufficient-gas",
      message: raw || "Insufficient gas balance",
      guidance: GUIDANCE["insufficient-gas"],
      retryable: true,
    };
  }
  if (
    code === "CHAIN_MISMATCH" ||
    code === "UNSUPPORTED_NETWORK" ||
    /wrong network|chain mismatch|unsupported network|switch.*network/i.test(
      raw,
    )
  ) {
    return {
      kind: "network-mismatch",
      message: raw || "Network mismatch",
      guidance: GUIDANCE["network-mismatch"],
      retryable: true,
    };
  }
  if (
    code === "UNAUTHORIZED" ||
    /\b401\b|invalid or expired session/i.test(raw)
  ) {
    return {
      kind: "expired-session",
      message: raw || "Session expired",
      guidance: GUIDANCE["expired-session"],
      retryable: true,
    };
  }
  if (
    code.startsWith("DUPLICATE_") ||
    /already (submitted|recorded|claimed|used)/i.test(raw)
  ) {
    return {
      kind: "duplicate",
      message: raw || "Duplicate submission",
      guidance: GUIDANCE.duplicate,
      retryable: false,
    };
  }
  if (
    code.includes("VERIFICATION_FAILED") ||
    /reverted|timed out|network error|failed to fetch|transaction failed|api request failed: 5/i.test(
      raw,
    )
  ) {
    return {
      kind: "retryable",
      message: raw || "Transaction could not be confirmed",
      guidance: GUIDANCE.retryable,
      retryable: true,
    };
  }
  return {
    kind: "unknown",
    message: raw,
    guidance: GUIDANCE.unknown,
    retryable: false,
  };
}

export function requiresNetworkSwitch(expectedChainId, activeChainId) {
  return Boolean(
    expectedChainId && activeChainId && expectedChainId !== activeChainId,
  );
}

export function isBelowRequired(available, required) {
  if (!required || required <= 0n) return false;
  return (available ?? 0n) < required;
}
