import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseUnits } from "viem";
import BridgeInterface from "./BridgeInterface";

const ACCOUNT = "0x1234567890123456789012345678901234567890";
const TOKEN = "0x1111111111111111111111111111111111111111";
const SPENDER = "0x2222222222222222222222222222222222222222";

const ROUTES = [
  { id: "ethereum-to-gatelayer", from: "Ethereum", to: "GateLayer" },
  { id: "bsc-to-gatelayer", from: "BNB Smart Chain", to: "GateLayer" },
];

const QUOTE = {
  amount: "1",
  bridgeFee: "0.01",
  estimatedGas: "0.002",
  tokenAddress: TOKEN,
  spender: SPENDER,
  sourceChainId: 1,
};

const state = vi.hoisted(() => ({
  address: "0x1234567890123456789012345678901234567890",
  chainId: 1,
  allowance: 0n,
  lastReadContract: null,
  writeContractAsync: vi.fn(),
  switchChain: vi.fn(),
  getBridgeRoutes: vi.fn(),
  getBridgeQuote: vi.fn(),
  createBridgeTransaction: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({ address: state.address }),
  useChainId: () => state.chainId,
  useSwitchChain: () => ({ switchChain: state.switchChain }),
  useWriteContract: () => ({ writeContractAsync: state.writeContractAsync }),
  useReadContract: (args) => {
    state.lastReadContract = args;
    return { data: state.allowance };
  },
}));

vi.mock("@/lib/token/api", () => ({
  getBridgeRoutes: state.getBridgeRoutes,
  getBridgeQuote: state.getBridgeQuote,
  createBridgeTransaction: state.createBridgeTransaction,
}));

vi.mock("@/app/_components/TransactionStatus", () => ({
  default: ({ hash, chainId, onRetry }) =>
    hash ? (
      <div data-testid="tx-status" data-chain={chainId}>
        {hash}
        <button onClick={onRetry}>Retry transaction</button>
      </div>
    ) : null,
}));

vi.mock("@/app/_components/BridgeStatus", () => ({
  default: ({ id }) =>
    id ? <div data-testid="bridge-status">{id}</div> : null,
}));

vi.mock("@/app/_components/NetworkGuard", () => ({
  default: ({ expectedChainId }) =>
    expectedChainId ? (
      <div data-testid="network-guard">{expectedChainId}</div>
    ) : null,
}));

vi.mock("@/app/_components/BalanceGuard", () => ({
  default: ({ requiredWhite }) => (
    <div data-testid="balance-guard">{requiredWhite}</div>
  ),
}));

beforeEach(() => {
  vi.resetAllMocks();
  state.address = ACCOUNT;
  state.chainId = 1;
  state.allowance = 0n;
  state.lastReadContract = null;
  state.getBridgeRoutes.mockResolvedValue(ROUTES);
  state.getBridgeQuote.mockResolvedValue(QUOTE);
  state.createBridgeTransaction.mockResolvedValue({ id: "bridge-1" });
  state.writeContractAsync.mockResolvedValue("0xapprovalHash");
});

afterEach(() => cleanup());

function renderBridge() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BridgeInterface />
    </QueryClientProvider>,
  );
}

async function loadQuote(amount = "1") {
  await waitFor(() =>
    expect(
      screen.getByRole("option", { name: "Ethereum → GateLayer" }),
    ).toBeInTheDocument(),
  );
  fireEvent.change(screen.getByLabelText("Amount"), {
    target: { value: amount },
  });
  await waitFor(() =>
    expect(
      screen.getByText(/Quote: 1 WHITE — fee 0\.01, est\. gas 0\.002/),
    ).toBeInTheDocument(),
  );
}

describe("BridgeInterface", () => {
  it("loads bridge routes and only requests a quote after an amount is entered", async () => {
    renderBridge();

    await screen.findByRole("option", { name: "Ethereum → GateLayer" });
    expect(state.getBridgeRoutes).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Bridge route")).toHaveValue(
      "ethereum-to-gatelayer",
    );
    expect(state.getBridgeQuote).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Bridge" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "1" },
    });

    await waitFor(() =>
      expect(state.getBridgeQuote).toHaveBeenCalledWith(
        "ethereum-to-gatelayer",
        "1",
      ),
    );
    expect(
      await screen.findByText(/Quote: 1 WHITE — fee 0\.01, est\. gas 0\.002/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("balance-guard")).toHaveTextContent("1");
    expect(screen.getByTestId("network-guard")).toHaveTextContent("1");
  });

  it("shows route and quote loading states", async () => {
    state.getBridgeRoutes.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderBridge();

    expect(
      await screen.findByText("Loading bridge routes…"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "No routes available" }),
    ).toBeInTheDocument();
    unmount();

    state.getBridgeRoutes.mockResolvedValue(ROUTES);
    state.getBridgeQuote.mockReturnValue(new Promise(() => {}));
    renderBridge();
    await waitFor(() =>
      expect(
        screen.getByRole("option", { name: "Ethereum → GateLayer" }),
      ).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "2" },
    });

    expect(
      await screen.findByText("Fetching bridge quote…"),
    ).toBeInTheDocument();
  });

  it("approves WHITE when needed and submits a bridge transaction with tracking", async () => {
    renderBridge();
    await loadQuote("1");

    expect(state.lastReadContract).toMatchObject({
      address: TOKEN,
      functionName: "allowance",
      args: [ACCOUNT, SPENDER],
      chainId: 1,
    });
    const approveButton = screen.getByRole("button", {
      name: "Approve WHITE",
    });
    expect(approveButton).toBeEnabled();

    fireEvent.click(approveButton);
    await waitFor(() =>
      expect(state.writeContractAsync).toHaveBeenCalledWith({
        address: TOKEN,
        abi: expect.any(Array),
        functionName: "approve",
        args: [SPENDER, parseUnits("1", 18)],
        chainId: 1,
      }),
    );
    expect(
      await screen.findByText("WHITE approval submitted"),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("tx-status")).toHaveTextContent(
      "0xapprovalHash",
    );

    fireEvent.change(screen.getByLabelText("Source transaction hash"), {
      target: { value: "0xsource" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bridge" }));

    await waitFor(() =>
      expect(state.createBridgeTransaction).toHaveBeenCalledWith({
        wallet: ACCOUNT,
        chainId: 1,
        route: "ethereum-to-gatelayer",
        amount: "1",
        sourceTx: "0xsource",
      }),
    );
    expect(
      await screen.findByText(
        "Bridge transaction created — tracking progress below",
      ),
    ).toBeInTheDocument();
    expect(await screen.findByTestId("bridge-status")).toHaveTextContent(
      "bridge-1",
    );
  });

  it("skips approval when the existing allowance is sufficient", async () => {
    state.allowance = parseUnits("5", 18);
    renderBridge();
    await loadQuote("1");

    expect(
      screen.queryByRole("button", { name: "Approve WHITE" }),
    ).not.toBeInTheDocument();
  });

  it("uses the selected route for quotes and bridge submission", async () => {
    state.getBridgeQuote.mockResolvedValue({
      ...QUOTE,
      amount: "2",
      bridgeFee: "0.02",
    });
    renderBridge();
    await waitFor(() =>
      expect(
        screen.getByRole("option", { name: "Ethereum → GateLayer" }),
      ).toBeInTheDocument(),
    );

    fireEvent.change(screen.getByLabelText("Bridge route"), {
      target: { value: "bsc-to-gatelayer" },
    });
    fireEvent.change(screen.getByLabelText("Amount"), {
      target: { value: "2" },
    });

    await waitFor(() =>
      expect(state.getBridgeQuote).toHaveBeenCalledWith(
        "bsc-to-gatelayer",
        "2",
      ),
    );
    await screen.findByText(/Quote: 2 WHITE — fee 0\.02/);
    fireEvent.click(screen.getByRole("button", { name: "Bridge" }));

    await waitFor(() =>
      expect(state.createBridgeTransaction).toHaveBeenCalledWith({
        wallet: ACCOUNT,
        chainId: 1,
        route: "bsc-to-gatelayer",
        amount: "2",
      }),
    );
  });

  it("warns when the wallet is on the wrong source network and switches", async () => {
    state.chainId = 56;
    renderBridge();
    await loadQuote("1");

    expect(
      screen.getByText("Switch to the source network to continue."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Approve WHITE" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Switch network" }));
    expect(state.switchChain).toHaveBeenCalledWith({ chainId: 1 });
  });

  it("shows bridge submission failures with a retry action", async () => {
    state.createBridgeTransaction
      .mockRejectedValueOnce(new Error("API request failed: 500"))
      .mockResolvedValueOnce({ id: "bridge-2" });
    renderBridge();
    await loadQuote("1");

    fireEvent.click(screen.getByRole("button", { name: "Bridge" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "API request failed: 500",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() =>
      expect(state.createBridgeTransaction).toHaveBeenCalledTimes(2),
    );
    expect(await screen.findByTestId("bridge-status")).toHaveTextContent(
      "bridge-2",
    );
  });
});
