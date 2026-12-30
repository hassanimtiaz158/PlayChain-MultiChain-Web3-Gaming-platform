import { expect, test } from "@playwright/test";
import { privateKeyToAccount } from "viem/accounts";

const PLAYER_KEY = `0x${"b".repeat(64)}`;
const ACCOUNT = privateKeyToAccount(PLAYER_KEY);
const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3199/api/v1";

/**
 * Injected EIP-1193 wallet stub. Signing is delegated to a Node-side viem
 * account exposed on window.__playwrightSignMessage, so the real AuthProvider
 * nonce -> personal_sign -> /auth/verify flow runs unmodified.
 */
function walletInit(initialChainId = "0x1") {
  return `
(() => {
  const address = ${JSON.stringify(ACCOUNT.address)};
  let chainId = ${JSON.stringify(initialChainId)};
  const listeners = new Map();
  const emit = (event, payload) => {
    for (const fn of (listeners.get(event) || [])) fn(payload);
  };
  const provider = {
    isMetaMask: true,
    get isConnected() { return true; },
    async request({ method, params }) {
      switch (method) {
        case "eth_requestAccounts":
        case "eth_accounts":
          return [address];
        case "eth_chainId":
          return chainId;
        case "net_version":
          return String(parseInt(chainId, 16));
        case "personal_sign": {
          // wagmi passes a hex-encoded message; decode to UTF-8 before signing.
          const raw = params?.[0] ?? "";
          const text = raw.startsWith("0x")
            ? new TextDecoder().decode(
                Uint8Array.from(
                  raw
                    .slice(2)
                    .match(/.{2}/g)
                    ?.map((b) => parseInt(b, 16)) ?? [],
                ),
              )
            : raw;
          return await window.__playwrightSignMessage(text);
        }
        case "eth_signTypedData_v4": {
          const data = JSON.parse(params?.[1] ?? "{}");
          return await window.__playwrightSignTypedData(data);
        }
        case "wallet_switchEthereumChain": {
          chainId = params?.[0]?.chainId ?? chainId;
          emit("chainChanged", chainId);
          emit("accountsChanged", [address]);
          return null;
        }
        case "wallet_addEthereumChain":
          return null;
        case "eth_call": {
          // Even a zero-return lets wagmi/viem decode uint256 responses.
          return "0x" + "0".repeat(64);
        }
        case "eth_getBalance":
          return "0xde0b6b3a7640000";
        case "eth_blockNumber":
          return "0x1406f40";
        case "eth_getTransactionReceipt":
        case "eth_getTransactionByHash":
          return null;
        case "eth_gasPrice":
          return "0x3b9aca00";
        case "eth_estimateGas":
          return "0x5208";
        case "eth_getCode":
          return "0x60806040";
        default:
          return null;
      }
    },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(fn);
    },
    removeListener(event, fn) {
      listeners.set(event, (listeners.get(event) || []).filter((f) => f !== fn));
    },
  };
  window.ethereum = provider;
})();
`;
}

async function installWallet(page, chainId = "0x1") {
  await page.exposeFunction("__playwrightSignMessage", (message) =>
    ACCOUNT.signMessage({ message }),
  );
  await page.exposeFunction("__playwrightSignTypedData", (data) =>
    ACCOUNT.signTypedData({
      domain: data.domain,
      types: data.types,
      primaryType: data.primaryType,
      message: data.message,
    }),
  );
  await page.addInitScript(walletInit(chainId));
}

async function connectAndSignIn(page) {
  const connect = page.getByRole("button", { name: /Connect/ });
  await expect(connect).toBeVisible({ timeout: 15_000 });
  await connect.click();
  await expect(page.getByText("Signed in")).toBeVisible({ timeout: 25_000 });
}

test("home page renders and wallet connect completes signed authentication", async ({
  page,
}) => {
  await installWallet(page);
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "PlayChain", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Leaderboard" }),
  ).toBeVisible();

  // Wallet controls are rendered on /token and /game; the home page only shows
  // the leaderboard. Navigate to /token to exercise injected-wallet auth.
  await page.goto("/token");
  // A newly built chunk may transiently 500 on Windows; retry once if needed.
  await expect(page.getByRole("button", { name: /Connect/ })).toBeVisible({
    timeout: 15_000,
  });
  await connectAndSignIn(page);

  const token = await page.evaluate(() =>
    window.localStorage.getItem("playchain_auth_token"),
  );
  expect(token).toBeTruthy();
  const me = await fetch(`${API_BASE}/auth/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(me.status).toBe(200);
  const user = await me.json();
  expect(user.id).toBeTruthy();
});

test("token page shows catalog, purchases, upgrades, boosts, rewards and bridge routes", async ({
  page,
}) => {
  await installWallet(page);
  await page.goto("/token");
  // A newly built chunk may transiently 500 on Windows; retry once if needed.
  await expect(page.getByRole("button", { name: /Connect/ })).toBeVisible({
    timeout: 15_000,
  });
  await connectAndSignIn(page);

  await expect(
    page.getByRole("heading", { name: "PlayChain Token" }),
  ).toBeVisible();
  for (const section of [
    "Purchases",
    "Rewards",
    "Upgrades",
    "Boost",
    "Bridge WHITE",
  ]) {
    await expect(page.getByRole("heading", { name: section })).toBeVisible();
  }
  await expect(
    page.getByRole("button", { name: /Basic Energy/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Health Core/ })).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "Bridge route" }),
  ).toBeVisible();
  const options = await page
    .getByRole("combobox", { name: "Bridge route" })
    .locator("option")
    .allTextContents();
  expect(options.length).toBe(6);
  expect(options.join("|")).toContain("ethereum");
  expect(options.join("|")).toContain("gatelayer");
  expect(options.join("|")).toContain("bsc");
});

test("purchase UI submits an authenticated purchase to the backend", async ({
  page,
}) => {
  await installWallet(page);
  await page.goto("/token");
  // A newly built chunk may transiently 500 on Windows; retry once if needed.
  await expect(page.getByRole("button", { name: /Connect/ })).toBeVisible({
    timeout: 15_000,
  });
  await connectAndSignIn(page);

  await page.getByRole("button", { name: /Basic Energy/ }).click();
  await expect(page.getByText("Basic purchase submitted")).toBeVisible({
    timeout: 15_000,
  });
});

test("network selector switches chains and recovers", async ({ page }) => {
  await installWallet(page);
  await page.goto("/token");
  await expect(page.getByText("Network: Ethereum").first()).toBeVisible();

  await page.getByRole("button", { name: "BNB Smart Chain" }).first().click();
  await expect(
    page.getByText("Network: BNB Smart Chain").first(),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Ethereum" }).first(),
  ).toBeEnabled();

  await page.getByRole("button", { name: "Ethereum" }).first().click();
  await expect(page.getByText("Network: Ethereum").first()).toBeVisible({
    timeout: 15_000,
  });
});

test("bridge route selection fetches a quote from the backend", async ({
  page,
}) => {
  await installWallet(page);
  await page.goto("/token");
  // A newly built chunk may transiently 500 on Windows; retry once if needed.
  await expect(page.getByRole("button", { name: /Connect/ })).toBeVisible({
    timeout: 15_000,
  });
  await connectAndSignIn(page);

  await page
    .getByRole("combobox", { name: "Bridge route" })
    .selectOption("ethereum-to-gatelayer");
  await page.getByRole("textbox", { name: "Amount" }).fill("1");
  await expect(page.getByText(/Quote: 1 WHITE/)).toBeVisible({
    timeout: 15_000,
  });
});

test("game shell mounts without Unity artifacts", async ({ page }) => {
  const response = await page.goto("/game-guest");
  expect(response?.status()).toBe(200);
  await expect(page.locator("body")).not.toBeEmpty();
});
