import { apiGet, apiPatch, apiPost } from "@/lib/api/client";

// Balance and transaction history
export function getWalletBalance(wallet, chainId) {
  return apiGet(`/token/wallet-balance?wallet=${wallet}&chainId=${chainId}`);
}

export function getBalanceSnapshots({ userId, chainId } = {}) {
  const params = [
    userId ? `userId=${userId}` : "",
    chainId ? `chainId=${chainId}` : "",
  ]
    .filter(Boolean)
    .join("&");
  return apiGet(params ? `/token/snapshots?${params}` : "/token/snapshots");
}

export function getTokenTransactions(wallet, chainId) {
  return apiGet(`/transactions?wallet=${wallet}&chainId=${chainId}`);
}

export function verifyTokenTransaction(chain, txHash) {
  return apiPost("/token/verify", { chain, txHash });
}

// Payments, purchases and rewards
export function getPaymentCatalog(chainId) {
  return apiGet(`/payments/catalog?chainId=${chainId}`);
}

export function submitPayment(payload) {
  return apiPost("/payments/submit", payload);
}

export function getRewards(wallet, chainId) {
  return apiGet(`/rewards?wallet=${wallet}&chainId=${chainId}`);
}

export function claimReward(payload) {
  return apiPost("/rewards/claim", payload);
}

export function createPurchase(payload) {
  return apiPost("/purchases", payload);
}

// Upgrades and boosts
export function createUpgrade(payload) {
  return apiPost("/upgrades", payload);
}

export function getBoostStats(wallet, chainId) {
  return apiGet(`/game/boost?wallet=${wallet}&chainId=${chainId}`);
}

export function getBoostRules(chainId) {
  return apiGet(`/boosts/rules?chainId=${chainId}`);
}

// Bridge
export function getBridgeRoutes() {
  return apiGet("/bridge/routes");
}

export function getBridgeQuote(route, amount) {
  return apiGet(
    `/bridge/quote?route=${encodeURIComponent(route)}&amount=${encodeURIComponent(amount)}`,
  );
}

export function createBridgeTransaction(payload) {
  return apiPost("/bridge", payload);
}

export function getBridgeTransaction(id) {
  return apiGet(`/bridge/${id}`);
}

export function getBridgeHistory() {
  return apiGet("/bridge/history");
}

export function transitionBridgeTransaction(id, payload) {
  return apiPatch(`/bridge/${id}/status`, payload);
}

export function retryBridgeTransaction(id, stage) {
  return apiPost(`/bridge/${id}/retry`, { stage });
}

export function refundBridgeTransaction(id, reason) {
  return apiPost(`/bridge/${id}/refund`, { reason });
}
