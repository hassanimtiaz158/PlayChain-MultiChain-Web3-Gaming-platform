import { describe, expect, it } from "vitest";
import {
  classifyError,
  isBelowRequired,
  requiresNetworkSwitch,
} from "./feedback";

describe("UX error classification", () => {
  it("classifies token and gas failures", () => {
    expect(
      classifyError({
        code: "INSUFFICIENT_TOKEN_BALANCE",
        message: "Wallet does not meet the token holding requirement",
      }).kind,
    ).toBe("insufficient-balance");
    expect(
      classifyError(new Error("insufficient funds for gas * price + value"))
        .kind,
    ).toBe("insufficient-gas");
  });

  it("classifies network mismatches and expired sessions", () => {
    expect(
      classifyError({
        code: "CHAIN_MISMATCH",
        message: "Score chain does not match",
      }).kind,
    ).toBe("network-mismatch");
    expect(
      classifyError({
        code: "UNAUTHORIZED",
        message: "API request failed: 401",
      }).kind,
    ).toBe("expired-session");
  });

  it("classifies duplicates and retryable verification failures", () => {
    const duplicate = classifyError({
      code: "DUPLICATE_PAYMENT",
      message: "Already recorded",
    });
    expect(duplicate.kind).toBe("duplicate");
    expect(duplicate.retryable).toBe(false);

    const failed = classifyError({
      code: "PAYMENT_VERIFICATION_FAILED",
      message: "Transaction reverted",
    });
    expect(failed.kind).toBe("retryable");
    expect(failed.retryable).toBe(true);
    expect(failed.guidance).toContain("retry");
  });

  it("provides network and balance guards", () => {
    expect(requiresNetworkSwitch(56, 1)).toBe(true);
    expect(requiresNetworkSwitch(1, 1)).toBe(false);
    expect(isBelowRequired(5n, 10n)).toBe(true);
    expect(isBelowRequired(10n, 10n)).toBe(false);
    expect(isBelowRequired(undefined, 0n)).toBe(false);
  });
});
