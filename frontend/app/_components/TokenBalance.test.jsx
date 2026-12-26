import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TokenBalance from "./TokenBalance";

const ACCOUNT = "0x1234567890123456789012345678901234567890";

const state = vi.hoisted(() => ({
  address: "0x1234567890123456789012345678901234567890",
  chainId: 1,
  tokenAddresses: {},
  balance: undefined,
  decimals: undefined,
  isLoading: false,
  readContract: vi.fn(),
  getWalletBalance: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({ address: state.address }),
  useChainId: () => state.chainId,
  useReadContract: (args) => state.readContract(args),
}));

vi.mock("@/app/chain/addresses", () => ({
  getTokenAddress: (chainId) => state.tokenAddresses[chainId],
}));

vi.mock("@/lib/token/api", () => ({
  getWalletBalance: state.getWalletBalance,
}));

beforeEach(() => {
  vi.resetAllMocks();
  state.address = ACCOUNT;
  state.chainId = 1;
  state.tokenAddresses = {
    1: "0xEthereumToken",
    56: "0xBscToken",
  };
  state.balance = undefined;
  state.decimals = undefined;
  state.isLoading = false;
  state.readContract.mockImplementation((args) => {
    if (args.functionName === "balanceOf") {
      return { data: state.balance, isLoading: state.isLoading };
    }
    return { data: state.decimals, isLoading: false };
  });
  state.getWalletBalance.mockResolvedValue({ balance: "0" });
});

afterEach(() => cleanup());

describe("TokenBalance", () => {
  it("displays a formatted on-chain WHITE balance and syncs the wallet balance", async () => {
    state.balance = 1_500_000n;
    state.decimals = 6;

    render(<TokenBalance />);

    expect(screen.getByText("WHITE: 1.5")).toBeInTheDocument();
    await waitFor(() =>
      expect(state.getWalletBalance).toHaveBeenCalledWith(ACCOUNT, 1),
    );
    expect(state.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "0xEthereumToken",
        functionName: "balanceOf",
        args: [ACCOUNT],
        chainId: 1,
        query: { enabled: true },
      }),
    );
    expect(state.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "0xEthereumToken",
        functionName: "decimals",
        chainId: 1,
        query: { enabled: true },
      }),
    );
  });

  it("shows a loading state while the token balance is being read", () => {
    state.isLoading = true;

    render(<TokenBalance />);

    expect(screen.getByText("Loading WHITE balance…")).toBeInTheDocument();
  });

  it("renders nothing when no wallet is connected", () => {
    state.address = null;
    const { container } = render(<TokenBalance />);

    expect(container.textContent).toBe("");
    expect(state.getWalletBalance).not.toHaveBeenCalled();
    expect(state.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: "balanceOf",
        query: { enabled: false },
      }),
    );
  });

  it("explains when the selected network has no WHITE token address", () => {
    state.chainId = 10088;

    render(<TokenBalance />);

    expect(
      screen.getByText("WHITE token address not configured for this network"),
    ).toBeInTheDocument();
    expect(state.getWalletBalance).not.toHaveBeenCalled();
  });

  it("defaults to 18 decimals and formats zero balances", () => {
    state.balance = 2_000_000_000_000_000_000n;
    const { rerender } = render(<TokenBalance />);
    expect(screen.getByText("WHITE: 2")).toBeInTheDocument();

    state.balance = 0n;
    rerender(<TokenBalance />);
    expect(screen.getByText("WHITE: 0")).toBeInTheDocument();
  });

  it("switches to the chain-specific WHITE token when the network changes", async () => {
    state.chainId = 56;
    state.balance = 3_000_000_000_000_000_000n;
    state.decimals = 18;

    render(<TokenBalance />);

    expect(screen.getByText("WHITE: 3")).toBeInTheDocument();
    await waitFor(() =>
      expect(state.getWalletBalance).toHaveBeenCalledWith(ACCOUNT, 56),
    );
    expect(state.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "0xBscToken",
        functionName: "balanceOf",
        chainId: 56,
      }),
    );
  });
});
