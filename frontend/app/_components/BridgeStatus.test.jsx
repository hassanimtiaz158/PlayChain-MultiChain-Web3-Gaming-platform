import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import BridgeStatus from "./BridgeStatus";

const state = vi.hoisted(() => ({
  getBridgeTransaction: vi.fn(),
  retryBridgeTransaction: vi
    .fn()
    .mockResolvedValue({ status: "RETRY_REQUIRED" }),
  refundBridgeTransaction: vi
    .fn()
    .mockResolvedValue({ status: "REFUND_PENDING" }),
}));

vi.mock("@/lib/token/api", () => state);
vi.mock("@/app/_components/TransactionStatus", () => ({
  default: ({ hash }) => <span>{hash}</span>,
}));

afterEach(() => cleanup());

describe("Bridge status tracking", () => {
  it("shows source/destination transactions and failure notifications with recovery actions", async () => {
    state.getBridgeTransaction.mockResolvedValue({
      id: "bridge-1",
      status: "FAILED",
      sourceTx: "0xsourcehash",
      destTx: "0xdestHash",
      lastError: "LayerZero message failed",
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <BridgeStatus id="bridge-1" />
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText(/LayerZero message failed/)).toBeInTheDocument(),
    );
    expect(screen.getByText("0xsourcehash")).toBeInTheDocument();
    expect(screen.getByText("0xdestHash")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry message" }));
    fireEvent.click(screen.getByRole("button", { name: "Request refund" }));

    await waitFor(() =>
      expect(state.retryBridgeTransaction).toHaveBeenCalledWith(
        "bridge-1",
        "message",
      ),
    );
    expect(state.refundBridgeTransaction).toHaveBeenCalledWith(
      "bridge-1",
      "User requested refund",
    );
  });
});
