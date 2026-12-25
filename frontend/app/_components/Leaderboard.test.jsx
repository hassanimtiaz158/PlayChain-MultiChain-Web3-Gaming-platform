import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import Leaderboard from "./Leaderboard";

const state = vi.hoisted(() => ({
  getLeaderboard: vi.fn(),
}));

vi.mock("wagmi", () => ({ useChainId: () => 1 }));
vi.mock("@/lib/game/api", () => ({ getLeaderboard: state.getLeaderboard }));

afterEach(() => cleanup());

describe("Leaderboard component", () => {
  it("loads chain-specific scores from the backend", async () => {
    state.getLeaderboard.mockResolvedValue([
      { chainId: 1, userId: "user-1", score: 900, rank: 1 },
    ]);
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <Leaderboard />
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText(/#1 — user-1 — 900/)).toBeInTheDocument(),
    );
    expect(state.getLeaderboard).toHaveBeenCalledWith(1, undefined);
  });
});
