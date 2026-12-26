import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BalanceGuard from "./BalanceGuard";

const ACCOUNT = "0x1234567890123456789012345678901234567890";

const state = vi.hoisted(() => ({
  address: "0x1234567890123456789012345678901234567890",
  chainId: 1,
  tokenAddresses: {},
  whiteBalance: undefined,
  nativeBalance: undefined,
  readContract: vi.fn(),
  useBalance: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useAccount: () => ({ address: state.address }),
  useChainId: () => state.chainId,
  useReadContract: (args) => state.readContract(args),
  useBalance: (args) => state.useBalance(args),
}));

vi.mock("@/app/chain/addresses", () => ({
  getTokenAddress: (chainId) => state.tokenAddresses[chainId],
}));

beforeEach(() => {
  vi.resetAllMocks();
  state.address = ACCOUNT;
  state.chainId = 1;
  state.tokenAddresses = { 1: "0xEthereumToken" };
  state.whiteBalance = undefined;
  state.nativeBalance = undefined;
  state.readContract.mockImplementation(() => ({ data: state.whiteBalance }));
  state.useBalance.mockImplementation(() => ({ data: state.nativeBalance }));
});

afterEach(() => cleanup());

describe("BalanceGuard", () => {
  it("renders nothing when no wallet is connected", () => {
    state.address = null;
    const { container } = render(<BalanceGuard requiredWhite="1" />);
    expect(container.textContent).toBe("");
  });

  it("warns about insufficient WHITE and native gas balances", () => {
    state.whiteBalance = 0n;
    state.nativeBalance = { value: 0n };

    render(<BalanceGuard requiredWhite="1.5" />);

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(2);
    expect(alerts[0].textContent).toContain(
      "Insufficient WHITE balance: need 1.5, have 0",
    );
    expect(alerts[0].textContent).toContain("Acquire more WHITE");
    expect(alerts[1].textContent).toContain("Insufficient gas balance");
    expect(state.readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: "0xEthereumToken",
        functionName: "balanceOf",
        args: [ACCOUNT],
        chainId: 1,
        query: { enabled: true },
      }),
    );
    expect(state.useBalance).toHaveBeenCalledWith(
      expect.objectContaining({ address: ACCOUNT, chainId: 1 }),
    );
  });

  it("warns only about WHITE when native gas is available", () => {
    state.whiteBalance = 500_000_000_000_000_000n;
    state.nativeBalance = { value: 1n };

    render(<BalanceGuard requiredWhite="1" />);

    expect(
      screen.getByText("Insufficient WHITE balance: need 1, have 0.5"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Insufficient gas balance"),
    ).not.toBeInTheDocument();
  });

  it("renders nothing when both balances are sufficient", () => {
    state.whiteBalance = 5_000_000_000_000_000_000n;
    state.nativeBalance = { value: 10n };
    const { container } = render(<BalanceGuard requiredWhite="1" />);

    expect(container.textContent).toBe("");
  });

  it("skips the WHITE warning when no WHITE amount is required", () => {
    state.whiteBalance = 0n;
    state.nativeBalance = { value: 10n };
    const { container } = render(<BalanceGuard requiredWhite="0" />);

    expect(container.textContent).toBe("");
  });
});
