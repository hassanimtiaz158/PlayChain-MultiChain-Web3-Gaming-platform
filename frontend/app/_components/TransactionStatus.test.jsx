import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TransactionStatus from "./TransactionStatus";
import { PENDING_TX_LABEL } from "@/lib/ux/feedback";

const state = vi.hoisted(() => ({
  lastArgs: null,
  receipt: {
    isLoading: false,
    isSuccess: false,
    isError: false,
    error: undefined,
    data: undefined,
  },
}));

vi.mock("wagmi", () => ({
  useWaitForTransactionReceipt: (args) => {
    state.lastArgs = args;
    return state.receipt;
  },
}));

beforeEach(() => {
  state.lastArgs = null;
  state.receipt = {
    isLoading: false,
    isSuccess: false,
    isError: false,
    error: undefined,
    data: undefined,
  };
});

afterEach(() => cleanup());

describe("TransactionStatus", () => {
  it("renders nothing when no transaction hash is available", () => {
    const { container } = render(<TransactionStatus />);

    expect(container.textContent).toBe("");
    expect(state.lastArgs).toMatchObject({
      hash: undefined,
      chainId: undefined,
      query: { enabled: false },
    });
  });

  it("shows a submitted state before the receipt is being watched", () => {
    render(<TransactionStatus hash="0xhash" chainId={1} />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Transaction submitted…",
    );
    expect(state.lastArgs).toMatchObject({
      hash: "0xhash",
      chainId: 1,
      query: { enabled: true },
    });
  });

  it("shows loading with the default pending label or a custom label", () => {
    state.receipt.isLoading = true;
    const { rerender } = render(
      <TransactionStatus hash="0xhash" chainId={1} />,
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      `${PENDING_TX_LABEL} (0xhash)`,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");

    rerender(
      <TransactionStatus
        hash="0xhash"
        chainId={1}
        pendingLabel="Waiting for bridge confirmation"
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Waiting for bridge confirmation",
    );
  });

  it("shows the confirmed block number on success", () => {
    state.receipt.isSuccess = true;
    state.receipt.data = { blockNumber: 12345n };

    render(<TransactionStatus hash="0xhash" chainId={56} />);

    expect(screen.getByRole("status")).toHaveTextContent(
      "Transaction confirmed in block 12345",
    );
  });

  it("shows retryable errors with a retry action", () => {
    state.receipt.isError = true;
    state.receipt.error = {
      code: "INSUFFICIENT_GAS",
      message: "Insufficient funds for gas",
    };
    const onRetry = vi.fn();

    render(<TransactionStatus hash="0xhash" chainId={1} onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Transaction failed (0xhash)",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("native gas");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("hides retry for non-retryable duplicate failures", () => {
    state.receipt.isError = true;
    state.receipt.error = {
      code: "DUPLICATE_PAYMENT",
      message: "Already recorded",
    };

    render(<TransactionStatus hash="0xhash" chainId={1} onRetry={vi.fn()} />);

    expect(screen.getByRole("alert")).toHaveTextContent("already submitted");
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
