import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createGameSession,
  endGameSession,
  getBoostRules,
  getGameBoost,
  getGameConfig,
  getGuestBoost,
  getLeaderboard,
  getPlayerProgress,
  getScores,
  getSessionProgress,
  getSessionStatus,
  getUpgradeCatalog,
  saveSessionProgress,
  startGameSession,
  submitScore,
} from "./api";

const state = vi.hoisted(() => ({
  apiGet: vi.fn().mockResolvedValue([]),
  apiPost: vi.fn().mockResolvedValue({ id: "session-1" }),
}));

vi.mock("@/lib/api/client", () => ({
  apiGet: state.apiGet,
  apiPost: state.apiPost,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Game API integration helpers", () => {
  it("reads configuration, boosts, progress and leaderboards per chain", async () => {
    await getGameConfig(1);
    await getGameBoost("0xabc", 56);
    await getGuestBoost();
    await getUpgradeCatalog(56);
    await getBoostRules(56);
    await getPlayerProgress("0xabc", 1);
    await getSessionProgress("session-1");
    await getScores(1);
    await getLeaderboard(1, "weekly");

    expect(state.apiGet.mock.calls.map(([path]) => path)).toEqual([
      "/game/config?chainId=1",
      "/game/boost?wallet=0xabc&chainId=56",
      "/game/boost/guest",
      "/upgrades/catalog?chainId=56",
      "/boosts/rules?chainId=56",
      "/game/progress?wallet=0xabc&chainId=1",
      "/game/sessions/session-1/progress",
      "/scores?chainId=1",
      "/leaderboard?chainId=1&period=weekly",
    ]);
  });

  it("manages sessions, progress and score submission", async () => {
    await createGameSession({
      walletAddress: "0xabc",
      chainId: 1,
      playGameData: { level: 1 },
    });
    await startGameSession("session-1");
    await saveSessionProgress("session-1", { level: 2, energy: 10 });
    await submitScore({ sessionId: "session-1", chainId: 1, score: 42 });
    await getSessionStatus("session-1");
    await endGameSession("session-1");

    expect(state.apiPost.mock.calls).toEqual([
      [
        "/game/sessions",
        { walletAddress: "0xabc", chainId: 1, playGameData: { level: 1 } },
      ],
      ["/game/sessions/session-1/start", {}],
      ["/game/sessions/session-1/progress", { level: 2, energy: 10 }],
      ["/scores", { sessionId: "session-1", chainId: 1, score: 42 }],
      ["/game/sessions/session-1/end", {}],
    ]);
    expect(state.apiGet).toHaveBeenCalledWith(
      "/game/sessions/session-1/status",
    );
  });
});
