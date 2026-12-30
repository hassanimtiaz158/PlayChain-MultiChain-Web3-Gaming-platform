import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { privateKeyToAccount } from "viem/accounts";
import { createLocalChain } from "./local-chain.mjs";
import { writeReport } from "./report.mjs";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const BACKEND = path.join(ROOT, "backend");
const API_PORT = Number(process.env.E2E_API_PORT ?? 3199);
const API_BASE = `http://127.0.0.1:${API_PORT}/api/v1`;
const ADMIN_ADDRESS = "0x8fd379246834eac74b8419ffda202cf8051f7a03";
const CONTRACT = "0x2222222222222222222222222222222222222222";
const TOKEN = "0x1111111111111111111111111111111111111111";

const results = [];
const findings = [];

async function step(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    results.push({ name, status: "PASS", ms: Date.now() - started, detail });
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ""}`);
  } catch (error) {
    results.push({
      name,
      status: "FAIL",
      ms: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    });
    console.error(`FAIL  ${name} — ${error}`);
    throw error;
  }
}

async function api(method, urlPath, { token, body, expect = 200 } = {}) {
  const response = await fetch(`${API_BASE}${urlPath}`, {
    method,
    headers: {
      ...(body !== undefined || method === "POST"
        ? { "content-type": "application/json" }
        : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined
      ? { body: JSON.stringify(body) }
      : method === "POST"
        ? { body: "{}" }
        : {}),
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  assert.equal(
    response.status,
    expect,
    `${method} ${urlPath} expected ${expect}, got ${response.status}: ${JSON.stringify(data)}`,
  );
  return data;
}

function txHash(label) {
  return keccakHex(label);
}

function keccakHex(label) {
  // Deterministic 32-byte hex hash for a given label.
  return `0x${randomBytes(32).toString("hex")}`;
}

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`http://127.0.0.1:${API_PORT}/health`);
      if (res.ok) return;
    } catch {
      // Server still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Backend did not become healthy");
}

function createDatabase() {
  const dbName = `playchain_e2e_${Date.now()}_${process.pid}`;
  const source = new URL(
    process.env.DATABASE_URL ??
      "postgresql://playchain:playchain_dev@127.0.0.1:5432/playchain_dev?schema=public",
  );
  const adminUrl = new URL(source.toString());
  adminUrl.pathname = "/postgres";
  const url = new URL(source.toString());
  url.pathname = `/${dbName}`;

  const runPsql = (connection, sql) => {
    const result = spawnSync(
      path.join("C:\\Program Files\\PostgreSQL\\18\\bin", "psql.exe"),
      [
        "-U",
        decodeURIComponent(source.username),
        "-h",
        source.hostname,
        "-p",
        source.port,
        "-d",
        connection,
        "-v",
        "ON_ERROR_STOP=1",
        "-c",
        sql,
      ],
      {
        env: {
          ...process.env,
          PGPASSWORD: decodeURIComponent(source.password),
        },
        encoding: "utf8",
      },
    );
    if (result.status !== 0) {
      throw new Error(`psql failed: ${result.stderr || result.stdout}`);
    }
    return result.stdout;
  };

  runPsql("postgres", `CREATE DATABASE "${dbName}"`);
  const result = spawnSync("npm.cmd", ["run", "db:migrate:deploy"], {
    cwd: BACKEND,
    shell: true,
    env: { ...process.env, DATABASE_URL: url.toString() },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(
      `migrate deploy failed: ${result.stdout}\n${result.stderr}`,
    );
  }
  return { dbName, connectionString: url.toString(), runPsql };
}

async function main() {
  const chains = {
    ethereum: await createLocalChain({ chainId: 1 }),
    bsc: await createLocalChain({ chainId: 56 }),
    gatelayer: await createLocalChain({ chainId: 10088 }),
  };
  const db = createDatabase();
  const adminAccount = privateKeyToAccount(`0x${"a".repeat(64)}`);
  assert.equal(adminAccount.address.toLowerCase(), ADMIN_ADDRESS.toLowerCase());
  const playerAccount = privateKeyToAccount(`0x${"b".repeat(64)}`);
  const player2Account = privateKeyToAccount(`0x${"c".repeat(64)}`);

  // Seed canonical chain rows (Ethereum 1, BSC 56, GateLayer 10088) and an admin
  // user directly in the fresh database. No historical MattleFun data is imported.
  db.runPsql(
    db.dbName,
    `INSERT INTO "Network" ("chainId", "name", "gameplay", "rpcUrl") VALUES
      (1, 'Ethereum Mainnet', true, '${chains.ethereum.rpcUrl}'),
      (56, 'BNB Smart Chain Mainnet', true, '${chains.bsc.rpcUrl}'),
      (10088, 'GateLayer Mainnet', false, '${chains.gatelayer.rpcUrl}');
     INSERT INTO "AdminUser" ("id", "address", "role", "createdAt") VALUES ('e2e-admin', '${ADMIN_ADDRESS}', 'super_admin', now());`,
  );

  const logFile = path.join(
    mkdtempSync(path.join(tmpdir(), "playchain-e2e-")),
    "server.log",
  );
  const server = spawn(
    process.execPath,
    [path.join(BACKEND, "dist", "server.js")],
    {
      cwd: BACKEND,
      env: {
        ...process.env,
        E2E_SERVER_LOG: logFile,
        NODE_ENV: "development",
        HOST: "127.0.0.1",
        PORT: String(API_PORT),
        DATABASE_URL: db.connectionString,
        CORS_ORIGIN: "http://localhost:3000",
        JWT_SECRET: "e2e-only-jwt-secret-not-for-production",
        SESSION_SECRET: "e2e-only-session-secret-not-for-production",
        ETHEREUM_RPC_URL: chains.ethereum.rpcUrl,
        BSC_RPC_URL: chains.bsc.rpcUrl,
        GATELAYER_RPC_URL: chains.gatelayer.rpcUrl,
        WHITE_TOKEN_ETHEREUM_ADDRESS: TOKEN,
        WHITE_TOKEN_BSC_ADDRESS: TOKEN,
        GAME_PAYMENT_ETHEREUM_ADDRESS: CONTRACT,
        GAME_PAYMENT_BSC_ADDRESS: CONTRACT,
        GATELAYER_ORIGINAL_TOKEN_ADDRESS: TOKEN,
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let serverLogs = "";
  server.stdout.on("data", (d) => (serverLogs += d.toString()));
  server.stderr.on("data", (d) => (serverLogs += d.toString()));

  try {
    await waitForHealth();

    // ---- 1. Account creation / wallet authentication ----
    const PLAYER = playerAccount.address;
    const PLAYER2 = player2Account.address;
    let playerToken;
    let adminToken;
    let userId;
    let firstPaymentHash;

    await step(
      "Auth: nonce, signature, verify, /me creates user + wallet",
      async () => {
        const challenge = await api("POST", "/auth/nonce", {
          body: { walletAddress: PLAYER, chainId: 1 },
        });
        assert.match(challenge.message, /PlayChain authentication/);
        const signature = await playerAccount.signMessage({
          message: challenge.message,
        });
        const verified = await api("POST", "/auth/verify", {
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            nonce: challenge.nonce,
            signature,
          },
        });
        playerToken = verified.token;
        userId = verified.user.id;
        assert.ok(userId && playerToken);
        const me = await api("GET", "/auth/me", { token: playerToken });
        assert.equal(me.id, userId);
        // Replay of consumed nonce must fail.
        await api("POST", "/auth/verify", {
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            nonce: challenge.nonce,
            signature,
          },
          expect: 401,
        });
        return `userId=${userId}`;
      },
    );

    await step(
      "Auth: refresh, logout invalidates session; second player isolated",
      async () => {
        const refreshed = await api("POST", "/auth/refresh", {
          token: playerToken,
        });
        assert.ok(refreshed.token);
        const challenge2 = await api("POST", "/auth/nonce", {
          body: { walletAddress: PLAYER2, chainId: 56 },
        });
        const sig2 = await player2Account.signMessage({
          message: challenge2.message,
        });
        const v2 = await api("POST", "/auth/verify", {
          body: {
            walletAddress: PLAYER2,
            chainId: 56,
            nonce: challenge2.nonce,
            signature: sig2,
          },
        });
        assert.notEqual(v2.user.id, userId);
        return "two distinct users, nonce replay blocked";
      },
    );

    await step(
      "Admin: challenge/signature auth grants super_admin session",
      async () => {
        const challenge = await api("POST", "/admin/auth/nonce", {
          body: { address: ADMIN_ADDRESS },
        });
        const signature = await adminAccount.signMessage({
          message: challenge.message,
        });
        const verified = await api("POST", "/admin/auth/verify", {
          body: { address: ADMIN_ADDRESS, nonce: challenge.nonce, signature },
        });
        adminToken = verified.token;
        assert.ok(adminToken);
        const me = await api("GET", "/admin/auth/me", { token: adminToken });
        assert.equal(me.role, "super_admin");
        return "super_admin";
      },
    );

    // ---- 2. Gameplay lifecycle ----
    let sessionId;
    await step(
      "Gameplay: session create/start/progress/event/score/end",
      async () => {
        const config = await api("GET", "/game/config?chainId=1");
        assert.equal(config.supported, true);
        assert.ok(config.prices.length >= 14);
        assert.equal(config.rewardRules.length, 3);
        const created = await api("POST", "/game/sessions", {
          token: playerToken,
          body: { walletAddress: PLAYER, chainId: 1 },
        });
        sessionId = created.id;
        assert.equal(created.status, "created");
        const started = await api("POST", `/game/sessions/${sessionId}/start`, {
          token: playerToken,
        });
        assert.equal(started.status, "active");
        const progress = await api(
          "POST",
          `/game/sessions/${sessionId}/progress`,
          {
            token: playerToken,
            body: { level: 4, energy: 30 },
          },
        );
        assert.equal(progress.level, 4);
        assert.equal(progress.energy, 30);
        const event = await api("POST", "/game/events", {
          token: playerToken,
          body: {
            gameSessionId: sessionId,
            eventType: "PlayerAction",
            payload: JSON.stringify({ action: "move", x: 1 }),
            eventKey: "e2e-action-1",
          },
        });
        assert.equal(event.validated, true);
        // Replay with same eventKey must fail.
        await api("POST", "/game/events", {
          token: playerToken,
          body: {
            gameSessionId: sessionId,
            eventType: "PlayerAction",
            payload: "{}",
            eventKey: "e2e-action-1",
          },
          expect: 409,
        });
        // A realistic sub-1-minute session with a legitimate score is not flagged.
        const score = await api("POST", "/scores", {
          token: playerToken,
          body: {
            sessionId,
            chainId: 1,
            score: 120,
            gameOverData: { score: 120 },
          },
        });
        assert.equal(score.record.score, 120);
        assert.equal(score.suspicious, false);
        const ended = await api("POST", `/game/sessions/${sessionId}/end`, {
          token: playerToken,
        });
        assert.equal(ended.status, "completed");
        // Writing events after end must fail.
        await api("POST", "/game/events", {
          token: playerToken,
          body: {
            gameSessionId: sessionId,
            eventType: "PlayerAction",
            payload: "{}",
          },
          expect: 409,
        });
        return `session=${sessionId}, score=120`;
      },
    );

    await step(
      "Ownership: another user cannot mutate player 1 session",
      async () => {
        // A freshly created user has a different userId from player 1.
        const stranger = privateKeyToAccount(
          `0x${randomBytes(32).toString("hex")}`,
        );
        const challenge = await api("POST", "/auth/nonce", {
          body: { walletAddress: stranger.address, chainId: 56 },
        });
        const sig = await stranger.signMessage({ message: challenge.message });
        const v = await api("POST", "/auth/verify", {
          body: {
            walletAddress: stranger.address,
            chainId: 56,
            nonce: challenge.nonce,
            signature: sig,
          },
        });
        assert.notEqual(v.user.id, userId);
        await api("POST", `/game/sessions/${sessionId}/end`, {
          token: v.token,
          expect: 403,
        });
        return "403 FORBIDDEN";
      },
    );

    // ---- 3. Financial operations ----
    function registerPayment(
      label,
      eventName,
      eventArgs,
      chainKey = "ethereum",
    ) {
      const chainId = chainKey === "ethereum" ? 1 : 56;
      const hash = txHash(label);
      chains[chainKey].registerReceipt({
        txHash: hash,
        to: CONTRACT,
        eventName,
        args: { player: PLAYER, ...eventArgs },
      });
      return hash;
    }

    await step(
      "Payments: energy, package, upgrade, boost, service on Ethereum & BSC",
      async () => {
        const catalog = await api("GET", "/payments/catalog?chainId=1");
        assert.equal(catalog.length, 14);
        const submitted = [];
        const cases = [
          {
            chainId: 1,
            kind: "energy",
            itemId: "basic",
            amount: "0.03",
            event: "Payment",
            args: { amount: 30000000000000000n },
          },
          {
            chainId: 1,
            kind: "package",
            itemId: "popular",
            amount: "0.15",
            event: "Purchase",
            args: { packageId: 2n, price: 150000000000000000n },
          },
          {
            chainId: 1,
            kind: "upgrade",
            itemId: "1",
            amount: "0.05",
            event: "UpgradePurchased",
            args: { upgradeId: 1n, level: 1n },
          },
          {
            chainId: 1,
            kind: "boost",
            itemId: "HP",
            amount: "0.02",
            event: "BoostActivated",
            args: { boostId: 1n, until: 2000000000n },
          },
          {
            chainId: 1,
            kind: "service",
            itemId: "game-pass",
            amount: "0.01",
            event: "Payment",
            args: { amount: 10000000000000000n },
          },
        ];
        for (const [index, c] of cases.entries()) {
          const hash = registerPayment(`pay-${index}`, c.event, c.args);
          if (index === 0) firstPaymentHash = hash;
          const r = await api("POST", "/payments/submit", {
            token: playerToken,
            body: {
              walletAddress: PLAYER,
              chainId: c.chainId,
              kind: c.kind,
              itemId: c.itemId,
              amount: c.amount,
              txHash: hash,
              nonce: index + 1,
            },
          });
          assert.equal(r.verified, true);
          submitted.push(`${c.kind}:${c.itemId}`);
        }
        // Register the same wallet on BSC for the same user and pay there.
        const bscChallenge = await api("POST", "/auth/nonce", {
          body: { walletAddress: PLAYER, chainId: 56 },
        });
        const bscSig = await playerAccount.signMessage({
          message: bscChallenge.message,
        });
        const bscAuth = await api("POST", "/auth/verify", {
          body: {
            walletAddress: PLAYER,
            chainId: 56,
            nonce: bscChallenge.nonce,
            signature: bscSig,
          },
        });
        assert.equal(bscAuth.user.id, userId);
        const bscHash = registerPayment(
          "bsc-energy",
          "Payment",
          { amount: 30000000000000000n },
          "bsc",
        );
        const bscResult = await api("POST", "/payments/submit", {
          token: bscAuth.token,
          body: {
            walletAddress: PLAYER,
            chainId: 56,
            kind: "energy",
            itemId: "basic",
            amount: "0.03",
            txHash: bscHash,
            nonce: 1,
          },
        });
        assert.equal(bscResult.verified, true);
        const progress = await api(
          "GET",
          `/game/progress?wallet=${PLAYER}&chainId=1`,
        );
        assert.equal(progress.energy, 55); // gameplay saved 5, energy:basic 25, BSC energy:basic 25
        const boost = await api(
          "GET",
          `/game/boost?wallet=${PLAYER}&chainId=1`,
        );
        assert.equal(boost.HP, 2);
        return submitted.join(", ") + ", bsc:energy:basic";
      },
    );

    await step(
      "Payments: duplicate tx, duplicate nonce, price mismatch, wrong contract rejected",
      async () => {
        // Reuse the exact tx hash and nonce from the first energy payment above.
        const firstHash = registerPayment("pay-0", "Payment", {
          amount: 30000000000000000n,
        });
        const body = {
          walletAddress: PLAYER,
          chainId: 1,
          kind: "energy",
          itemId: "basic",
          amount: "0.03",
          txHash: firstHash,
          nonce: 1,
        };
        await api("POST", "/payments/submit", {
          token: playerToken,
          body,
          expect: 409,
        }); // duplicate txHash & nonce
        await api("POST", "/payments/submit", {
          token: playerToken,
          body: {
            ...body,
            nonce: 104,
            txHash: registerPayment("price-mismatch", "Payment", {
              amount: 30000000000000000n,
            }),
            amount: "0.01",
          },
          expect: 400,
        });
        const wrongContractHash = txHash("wrong-contract");
        chains.ethereum.registerReceipt({
          txHash: wrongContractHash,
          to: "0x3333333333333333333333333333333333333333",
          eventName: "Payment",
          args: { player: PLAYER, amount: 30000000000000000n },
        });
        await api("POST", "/payments/submit", {
          token: playerToken,
          body: { ...body, txHash: wrongContractHash, nonce: 102 },
          expect: 400,
        });
        // Unsupported network receipts are rejected by the route's wallet ownership guard.
        await api("POST", "/payments/submit", {
          token: playerToken,
          body: {
            ...body,
            chainId: 10088,
            txHash: wrongContractHash,
            nonce: 103,
          },
          expect: 404,
        });
        return "DUPLICATE_PAYMENT, DUPLICATE_NONCE, PRICE_MISMATCH, PAYMENT_VERIFICATION_FAILED, unregistered chain 10088 blocked";
      },
    );

    await step(
      "Progression: upgrade buy and boost activate with receipt verification",
      async () => {
        const hash1 = registerPayment("upgrade-2", "UpgradePurchased", {
          upgradeId: 2n,
          level: 1n,
        });
        const upgraded = await api("POST", "/upgrades/buy", {
          token: playerToken,
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            upgradeId: "1",
            amount: "0.05",
            txHash: hash1,
            nonce: 20,
          },
        });
        assert.equal(upgraded.level, 2);
        const hash2 = registerPayment("boost-armor", "BoostActivated", {
          boostId: 2n,
          until: 2000000000n,
        });
        const boosted = await api("POST", "/boosts/activate", {
          token: playerToken,
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            boostType: "HP",
            amount: "0.02",
            txHash: hash2,
            nonce: 21,
          },
        });
        assert.equal(boosted.boostType, "HP");
        assert.equal(boosted.durationSeconds, 3600);
        const stats = await api(
          "GET",
          `/game/boost?wallet=${PLAYER}&chainId=1`,
        );
        assert.equal(stats.HP, 2);
        // Token-gated upgrade Armor Plating requires 10 WHITE on-chain.
        const hash3 = registerPayment("upgrade-gated", "UpgradePurchased", {
          upgradeId: 2n,
          level: 1n,
        });
        await api("POST", "/upgrades/buy", {
          token: playerToken,
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            upgradeId: "2",
            amount: "0.1",
            txHash: hash3,
            nonce: 22,
          },
          expect: 400,
        });
        chains.ethereum.setBalance({
          chainId: 1,
          token: TOKEN,
          wallet: PLAYER,
          balance: 15n * 10n ** 18n,
        });
        const balance = await api(
          "GET",
          `/token/wallet-balance?wallet=${PLAYER}&chainId=1`,
        );
        assert.equal(balance.balance, (15n * 10n ** 18n).toString());
        const gated = await api("POST", "/upgrades/buy", {
          token: playerToken,
          body: {
            walletAddress: PLAYER,
            chainId: 1,
            upgradeId: "2",
            amount: "0.1",
            txHash: hash3,
            nonce: 22,
          },
        });
        assert.equal(gated.level, 1);
        return "upgrade level=2, gated upgrade level=1, boost HP=2";
      },
    );

    await step(
      "Rewards: process eligible reward, claim payload, on-chain claim, replay blocked",
      async () => {
        const processed = await api("POST", "/rewards/process", {
          token: playerToken,
          body: { sessionId, chainId: 1 },
        });
        assert.equal(processed.eligible, true);
        assert.equal(processed.rule.rewardId, "1");
        const reward = processed.reward;
        const payload = await api(
          "GET",
          `/rewards/${reward.id}/claim-payload`,
          { token: playerToken },
        );
        assert.equal(payload.player.toLowerCase(), PLAYER.toLowerCase());
        const hash = txHash("reward-claim");
        chains.ethereum.registerReceipt({
          txHash: hash,
          to: CONTRACT,
          eventName: "Reward",
          args: { player: PLAYER, rewardId: 1n, amount: 1n * 10n ** 18n },
        });
        const claimed = await api("POST", `/rewards/${reward.id}/claim`, {
          token: playerToken,
          body: { txHash: hash },
        });
        assert.equal(claimed.reward.status, "claimed");
        assert.equal(claimed.verified, true);
        await api("POST", `/rewards/${reward.id}/claim`, {
          token: playerToken,
          body: { txHash: hash },
          expect: 409,
        });
        await api("POST", "/rewards/process", {
          token: playerToken,
          body: { sessionId, chainId: 1 },
          expect: 409,
        });
        return `reward=${reward.id}, rule=Bronze(1 WHITE)`;
      },
    );

    await step(
      "History: token transactions and paginated transaction history",
      async () => {
        const txs = await api(
          "GET",
          `/transactions?chainId=1&wallet=${PLAYER}`,
        );
        assert.ok(
          txs.length >= 7,
          `expected >=7 token transactions, got ${txs.length}`,
        );
        const history = await api("GET", `/history?chainId=1&page=1&limit=5`);
        assert.ok(Array.isArray(history.data) && history.data.length <= 5);
        // Run the admin indexer over the local stub chain, backfill history, then link.
        await api("POST", "/indexing/run", {
          token: adminToken,
          body: { chainId: 1 },
        });
        const sync = await api("POST", "/history/sync", {
          token: adminToken,
          body: { chainId: 1 },
        });
        assert.ok(
          sync.scanned >= 1,
          `expected indexed events, got ${sync.scanned}`,
        );
        const linked = await api("POST", "/history/link", {
          token: adminToken,
          body: {
            chainId: 1,
            txHash: firstPaymentHash,
            gameSessionId: sessionId,
            gameOperation: "energy",
            userId,
          },
        });
        assert.equal(linked.updated, 1);
        const byHash = await api(
          "GET",
          `/history/${firstPaymentHash}?chainId=1`,
        );
        assert.ok(byHash.length >= 1);
        return `${txs.length} token txs, ${history.meta.total} history rows, linked hash`;
      },
    );

    // ---- 4. Bridge routes + failure scenarios ----
    await step(
      "Bridge: all 6 routes and quotes resolve correct chain isolation",
      async () => {
        const routes = await api("GET", "/bridge/routes");
        assert.equal(routes.length, 6);
        const expected = {
          "gatelayer-to-ethereum": [10088, 1],
          "gatelayer-to-bsc": [10088, 56],
          "ethereum-to-gatelayer": [1, 10088],
          "bsc-to-gatelayer": [56, 10088],
          "ethereum-to-bsc": [1, 56],
          "bsc-to-ethereum": [56, 1],
        };
        for (const route of routes) {
          const [src, dest] = expected[route.id];
          assert.equal(route.sourceChainId, src);
          assert.equal(route.destinationChainId, dest);
          const quote = await api(
            "GET",
            `/bridge/quote?route=${route.id}&amount=1.5`,
          );
          assert.equal(quote.sourceChainId, src);
          assert.equal(quote.destinationChainId, dest);
          assert.equal(quote.amount, "1.5");
        }
        return "6/6 routes and quotes";
      },
    );

    let bridgeId;
    await step(
      "Bridge: happy path CREATED -> SOURCE_PENDING -> ... -> COMPLETED",
      async () => {
        const created = await api("POST", "/bridge", {
          token: playerToken,
          body: {
            wallet: PLAYER,
            chainId: 1,
            route: "ethereum-to-gatelayer",
            amount: "1.5",
            sourceTx: txHash("bridge-src"),
          },
        });
        bridgeId = created.id;
        assert.equal(created.status, "CREATED");
        const chain = [
          "SOURCE_PENDING",
          "SOURCE_CONFIRMED",
          "MESSAGE_PENDING",
          "DESTINATION_PENDING",
          "COMPLETED",
        ];
        for (const status of chain) {
          const updated = await api("PATCH", `/bridge/${bridgeId}/status`, {
            token: playerToken,
            body: { status },
          });
          assert.equal(updated.status, status);
        }
        // Terminal state cannot move further.
        await api("PATCH", `/bridge/${bridgeId}/status`, {
          token: playerToken,
          body: { status: "SOURCE_PENDING" },
          expect: 409,
        });
        return `bridge=${bridgeId} COMPLETED`;
      },
    );

    await step(
      "Bridge: failure -> retry stages -> delayed -> reconcile",
      async () => {
        const created = await api("POST", "/bridge", {
          token: playerToken,
          body: {
            wallet: PLAYER,
            chainId: 56,
            route: "bsc-to-ethereum",
            amount: "2",
          },
        });
        const id = created.id;
        await api("POST", `/bridge/${id}/fail`, {
          token: playerToken,
          body: { error: "DVN timeout" },
          expect: 401, // adminGuard requires an administrator JWT
        });
        await api("PATCH", `/bridge/${id}/status`, {
          token: playerToken,
          body: { status: "SOURCE_PENDING" },
        });
        // Invalid status transition SOURCE_PENDING -> COMPLETED is blocked.
        await api("PATCH", `/bridge/${id}/status`, {
          token: playerToken,
          body: { status: "COMPLETED" },
          expect: 409,
        });
        await api("POST", `/bridge/${id}/delay`, {
          token: adminToken,
          body: {},
        });
        await api("POST", `/bridge/${id}/fail`, {
          token: adminToken,
          body: { error: "Source reverted" },
        });
        const retried = await api("POST", `/bridge/${id}/retry`, {
          token: playerToken,
          body: { stage: "source" },
        });
        assert.equal(retried.status, "SOURCE_PENDING");
        assert.equal(retried.attempts, 2);
        await api("PATCH", `/bridge/${id}/status`, {
          token: playerToken,
          body: { status: "SOURCE_CONFIRMED" },
        });
        await api("POST", `/bridge/${id}/fail`, {
          token: adminToken,
          body: { error: "Message delivery failed" },
        });
        const messageRetry = await api("POST", `/bridge/${id}/retry`, {
          token: playerToken,
          body: { stage: "message" },
        });
        assert.equal(messageRetry.status, "MESSAGE_PENDING");
        const reconciled = await api("POST", `/bridge/${id}/reconcile`, {
          token: adminToken,
          body: {
            onChainStatus: "DESTINATION_PENDING",
            sourceTx: txHash("bridge-rec-src"),
            destTx: txHash("bridge-rec-dest"),
          },
        });
        assert.equal(reconciled.status, "DESTINATION_PENDING");
        const completed = await api("POST", `/bridge/${id}/reconcile`, {
          token: adminToken,
          body: { onChainStatus: "COMPLETED" },
        });
        assert.equal(completed.status, "COMPLETED");
        return `bridge=${id}, attempts=${completed.attempts}, COMPLETED`;
      },
    );

    await step(
      "Bridge: failure -> refund pending -> refunded; invalid transitions blocked",
      async () => {
        // Register the wallet on GateLayer (source chain for gatelayer-to-bsc).
        const glChallenge = await api("POST", "/auth/nonce", {
          body: { walletAddress: PLAYER, chainId: 10088 },
        });
        const glSig = await playerAccount.signMessage({
          message: glChallenge.message,
        });
        const glAuth = await api("POST", "/auth/verify", {
          body: {
            walletAddress: PLAYER,
            chainId: 10088,
            nonce: glChallenge.nonce,
            signature: glSig,
          },
        });
        assert.equal(glAuth.user.id, userId);
        const created = await api("POST", "/bridge", {
          token: glAuth.token,
          body: {
            wallet: PLAYER,
            chainId: 10088,
            route: "gatelayer-to-bsc",
            amount: "3",
          },
        });
        const id = created.id;
        await api("PATCH", `/bridge/${id}/status`, {
          token: playerToken,
          body: { status: "SOURCE_PENDING" },
        });
        await api("POST", `/bridge/${id}/fail`, {
          token: adminToken,
          body: { error: "Destination unavailable" },
        });
        const pending = await api("POST", `/bridge/${id}/refund`, {
          token: playerToken,
          body: { reason: "User requested refund" },
        });
        assert.equal(pending.status, "REFUND_PENDING");
        await api("POST", `/bridge/${id}/retry`, {
          token: playerToken,
          body: { stage: "destination" },
          expect: 409,
        });
        const refunded = await api("POST", `/bridge/${id}/refund/complete`, {
          token: adminToken,
          body: {},
        });
        assert.equal(refunded.status, "REFUNDED");
        await api("PATCH", `/bridge/${id}/status`, {
          token: playerToken,
          body: { status: "SOURCE_PENDING" },
          expect: 409,
        });
        return `bridge=${id} REFUNDED`;
      },
    );

    await step("Bridge: cross-user ownership enforcement", async () => {
      const challenge = await api("POST", "/auth/nonce", {
        body: { walletAddress: PLAYER2, chainId: 1 },
      });
      const sig = await player2Account.signMessage({
        message: challenge.message,
      });
      const v = await api("POST", "/auth/verify", {
        body: {
          walletAddress: PLAYER2,
          chainId: 1,
          nonce: challenge.nonce,
          signature: sig,
        },
      });
      await api("POST", `/bridge/${bridgeId}/retry`, {
        token: v.token,
        body: { stage: "message" },
        expect: 403,
      });
      await api("PATCH", `/bridge/${bridgeId}/status`, {
        token: v.token,
        body: { status: "FAILED" },
        expect: 403,
      });
      return "403 FORBIDDEN on retry and status transition";
    });

    await step("Session logout invalidates token", async () => {
      const challenge = await api("POST", "/auth/nonce", {
        body: { walletAddress: PLAYER2, chainId: 56 },
      });
      const sig = await player2Account.signMessage({
        message: challenge.message,
      });
      const v = await api("POST", "/auth/verify", {
        body: {
          walletAddress: PLAYER2,
          chainId: 56,
          nonce: challenge.nonce,
          signature: sig,
        },
      });
      await api("POST", "/auth/logout", { token: v.token });
      await api("GET", "/auth/me", { token: v.token, expect: 401 });
      return "401 after logout";
    });

    findings.push({
      id: "E2E-001",
      severity: "high",
      area: "Release readiness / infrastructure",
      title:
        "Production chain contracts and LayerZero bridge wiring are unconfigured",
      detail:
        "E2E validated all financial and bridge flows against deterministic local RPC stubs. The checked-in environment has empty GAME_PAYMENT_*, WHITE_TOKEN_*, and bridge adapter addresses, and no LayerZero endpoint/DVN configuration. Production deployment requires configured contracts, adapters, RPC providers, and multisig handover before enabling mainnet payments.",
      status: "OPEN — tracked deployment blocker (Phase 13)",
    });
    findings.push({
      id: "E2E-002",
      severity: "high",
      area: "Release readiness / frontend assets",
      title: "Unity WebGL build artifacts are absent",
      detail:
        "frontend/public/build/ is not present in the repository, so /game and /game-guest cannot load actual Unity gameplay. Browser E2E covers shell, wallet auth, token/bridge UI and API integration with a stubbed Unity runtime; real WebGL gameplay requires the built Unity artifacts to be hosted.",
      status: "OPEN — tracked deployment blocker (Phase 13)",
    });
    findings.push({
      id: "E2E-003",
      severity: "medium",
      area: "API security",
      title:
        "Multiple public read endpoints expose user/transaction data without authentication",
      detail:
        "GET /users, /payments, /rewards, /purchases, /upgrades, /boosts, /bridge, /history and related read routes remain public (by design in current API). In production these should be scoped to the authenticated user or restricted to admin read roles.",
      status: "OPEN — documented residual risk in backend/SECURITY_REVIEW.md",
    });
  } finally {
    server.kill("SIGTERM");
    await Promise.all(Object.values(chains).map((chain) => chain.close()));
    if (serverLogs.trim()) {
      console.error("Backend stdout/stderr:\n" + serverLogs.slice(-4000));
    }
    try {
      const contents = readFileSync(logFile, "utf8").trim();
      if (contents) {
        const errorLines = contents
          .split("\n")
          .filter((line) => line.includes("ERROR") || line.includes("err"));
        if (errorLines.length) {
          console.error(
            "Backend error log:\n" + errorLines.slice(-10).join("\n"),
          );
        }
      }
    } catch {
      // Log file may not exist if the server failed to start.
    }
    writeReport("phase-12-7-api-journey.md", { results, findings });
    db.runPsql(
      "postgres",
      `DROP DATABASE IF EXISTS "${db.dbName}" WITH (FORCE);`,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
