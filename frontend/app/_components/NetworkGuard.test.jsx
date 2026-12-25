import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import NetworkGuard from "./NetworkGuard";

const state = vi.hoisted(() => ({
  chainId: 1,
  switchChain: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useChainId: () => state.chainId,
  useSwitchChain: () => ({ switchChain: state.switchChain, isPending: false }),
}));

afterEach(() => cleanup());

describe("NetworkGuard", () => {
  it("warns on network mismatch and offers to switch", () => {
    state.chainId = 1;
    render(<NetworkGuard expectedChainId={56} />);

    expect(screen.getByRole("alert").textContent).toContain("Network mismatch");
    fireEvent.click(screen.getByRole("button", { name: "Switch network" }));
    expect(state.switchChain).toHaveBeenCalledWith({ chainId: 56 });
  });

  it("renders nothing when the network matches", () => {
    state.chainId = 56;
    const { container } = render(<NetworkGuard expectedChainId={56} />);
    expect(container.textContent).toBe("");
  });
});
