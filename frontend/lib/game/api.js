import { apiGet, apiPost } from "@/lib/api/client";

// Game configuration
export function getGameConfig(chainId) {
  return apiGet(`/game/config?chainId=${chainId}`);
}

export function getGameBoost(wallet, chainId) {
  return apiGet(`/game/boost?wallet=${wallet}&chainId=${chainId}`);
}

export function getGuestBoost() {
  return apiGet("/game/boost/guest");
}

export function getUpgradeCatalog(chainId) {
  return apiGet(`/upgrades/catalog?chainId=${chainId}`);
}

export function getBoostRules(chainId) {
  return apiGet(`/boosts/rules?chainId=${chainId}`);
}

// Player progress
export function getPlayerProgress(wallet, chainId) {
  return apiGet(`/game/progress?wallet=${wallet}&chainId=${chainId}`);
}

export function getSessionProgress(sessionId) {
  return apiGet(`/game/sessions/${sessionId}/progress`);
}

export function saveSessionProgress(sessionId, progress) {
  return apiPost(`/game/sessions/${sessionId}/progress`, progress);
}

// Game sessions
export function createGameSession({ walletAddress, chainId, playGameData }) {
  return apiPost("/game/sessions", { walletAddress, chainId, playGameData });
}

export function getGameSession(sessionId) {
  return apiGet(`/game/sessions/${sessionId}`);
}

export function getSessionStatus(sessionId) {
  return apiGet(`/game/sessions/${sessionId}/status`);
}

export function startGameSession(sessionId) {
  return apiPost(`/game/sessions/${sessionId}/start`, {});
}

export function endGameSession(sessionId) {
  return apiPost(`/game/sessions/${sessionId}/end`, {});
}

// Scores and leaderboards
export function submitScore(payload) {
  return apiPost("/scores", payload);
}

export function getScores(chainId) {
  return apiGet(chainId ? `/scores?chainId=${chainId}` : "/scores");
}

export function getLeaderboard(chainId, period) {
  const params = [
    chainId ? `chainId=${chainId}` : "",
    period ? `period=${encodeURIComponent(period)}` : "",
  ]
    .filter(Boolean)
    .join("&");
  return apiGet(params ? `/leaderboard?${params}` : "/leaderboard");
}
