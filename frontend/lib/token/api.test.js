import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimReward,
  createBridgeTransaction,
  createPurchase,
  createUpgrade,
  getBalanceSnapshots,
  getBoostRules,
  getBoostStats,
  getBridgeHistory,
  getBridgeQuote,
  getBridgeRoutes,
  getBridgeTransaction,
  getPaymentCatalog,
  getRewards,
  getTokenTransactions,
  getWalletBalance,
  refundBridgeTransaction,
  retryBridgeTransaction,
  submitPayment,
  transitionBridgeTransaction,
  verifyTokenTransaction,
} from "./api";

const state = vi.hoisted(() => ({
  apiGet: vi.fn().mockResolvedValue([]),
  apiPost: vi.fn().mockResolvedValue({}),
  apiPatch: vi.fn().mockResolvedValue({}),
}));

vi.mock("@/lib/api/client", () => ({
  apiGet: state.apiGet,
  apiPost: state.apiPost,
  apiPatch: state.apiPatch,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Token and bridge API helpers", () => {
  it("connects balances, history, payment catalog, rewards, upgrades and boosts", async () => {
    await getWalletBalance("0xabc", 1);
    await getBalanceSnapshots({ userId: "user-1", chainId: 56 });
    await getTokenTransactions("0xabc", 1);
    await verifyTokenTransaction("ethereum", "0xhash");
    await getPaymentCatalog(1);
    await submitPayment({ walletAddress: "0xabc", chainId: 1 });
    await getRewards("0xabc", 1);
    await claimReward({ wallet: "0xabc", chainId: 1, txHash: "0xhash" });
    await createPurchase({
      wallet: "0xabc",
      chainId: 1,
      packageId: "basic",
      amount: "0.03",
    });
    await createUpgrade({ wallet: "0xabc", chainId: 1, upgradeId: "1" });
    await getBoostStats("0xabc", 1);
    await getBoostRules(1);

    expect(state.apiGet.mock.calls.map(([path]) => path)).toEqual([
      "/token/wallet-balance?wallet=0xabc&chainId=1",
      "/token/snapshots?userId=user-1&chainId=56",
      "/transactions?wallet=0xabc&chainId=1",
      "/payments/catalog?chainId=1",
      "/rewards?wallet=0xabc&chainId=1",
      "/game/boost?wallet=0xabc&chainId=1",
      "/boosts/rules?chainId=1",
    ]);
    expect(state.apiPost.mock.calls.map(([path]) => path)).toEqual([
      "/token/verify",
      "/payments/submit",
      "/rewards/claim",
      "/purchases",
      "/upgrades",
    ]);
  });

  it("connects bridge routes, quotes, submission and tracking actions", async () => {
    await getBridgeRoutes();
    await getBridgeQuote("ethereum-to-gatelayer", "1.5");
    await createBridgeTransaction({
      wallet: "0xabc",
      chainId: 1,
      route: "ethereum-to-gatelayer",
      amount: "1.5",
      sourceTx: "0xsrc",
    });
    await getBridgeTransaction("bridge-1");
    await getBridgeHistory();
    await transitionBridgeTransaction("bridge-1", {
      status: "SOURCE_CONFIRMED",
    });
    await retryBridgeTransaction("bridge-1", "message");
    await refundBridgeTransaction("bridge-1", "Stuck");

    expect(state.apiGet.mock.calls.map(([path]) => path)).toEqual([
      "/bridge/routes",
      "/bridge/quote?route=ethereum-to-gatelayer&amount=1.5",
      "/bridge/bridge-1",
      "/bridge/history",
    ]);
    expect(state.apiPost.mock.calls).toEqual([
      [
        "/bridge",
        {
          wallet: "0xabc",
          chainId: 1,
          route: "ethereum-to-gatelayer",
          amount: "1.5",
          sourceTx: "0xsrc",
        },
      ],
      ["/bridge/bridge-1/retry", { stage: "message" }],
      ["/bridge/bridge-1/refund", { reason: "Stuck" }],
    ]);
    expect(state.apiPatch).toHaveBeenCalledWith("/bridge/bridge-1/status", {
      status: "SOURCE_CONFIRMED",
    });
  });
});
