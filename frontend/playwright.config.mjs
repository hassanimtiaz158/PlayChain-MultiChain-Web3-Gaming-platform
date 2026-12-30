import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_FRONTEND_PORT ?? 3198);
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.mjs",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  reporter: [
    ["list"],
    ["json", { outputFile: "../reports/browser-results.json" }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
  },
  // The E2E runner starts the built Next.js server itself so the same origin
  // is shared with the JSON-RPC stub and backend. Set PLAYWRIGHT_WEB_SERVER=1
  // to let Playwright manage the server directly.
  ...(process.env.PLAYWRIGHT_WEB_SERVER === "1"
    ? {
        webServer: {
          command: `npx next start -H 127.0.0.1 -p ${PORT}`,
          cwd: ".",
          url: BASE_URL,
          reuseExistingServer: false,
          timeout: 90_000,
        },
      }
    : {}),
});
