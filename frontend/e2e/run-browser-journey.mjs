import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalChain } from "./local-chain.mjs";
import { writeReport } from "./report.mjs";

const FRONTEND = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const ROOT = path.resolve(FRONTEND, "..");
const BACKEND = path.join(ROOT, "backend");
const API_PORT = Number(process.env.E2E_API_PORT ?? 3199);
const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT ?? 3198);

function createDatabase() {
  const dbName = `playchain_browser_${Date.now()}_${process.pid}`;
  const source = new URL(
    process.env.DATABASE_URL ??
      "postgresql://playchain:playchain_dev@127.0.0.1:5432/playchain_dev?schema=public",
  );
  const url = new URL(source.toString());
  url.pathname = `/${dbName}`;
  const psql = path.join("C:\\Program Files\\PostgreSQL\\18\\bin", "psql.exe");
  const run = (db, sql) => {
    const result = spawnSync(
      psql,
      [
        "-U",
        decodeURIComponent(source.username),
        "-h",
        source.hostname,
        "-p",
        source.port,
        "-d",
        db,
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
    if (result.status !== 0) throw new Error(result.stderr || result.stdout);
  };
  run("postgres", `CREATE DATABASE "${dbName}"`);
  const migrate = spawnSync("npm.cmd", ["run", "db:migrate:deploy"], {
    cwd: BACKEND,
    shell: true,
    env: { ...process.env, DATABASE_URL: url.toString() },
    encoding: "utf8",
  });
  if (migrate.status !== 0) throw new Error(migrate.stdout + migrate.stderr);
  return { dbName, connectionString: url.toString(), run };
}

async function waitFor(url) {
  for (let i = 0; i < 80; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // still starting
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const chains = {
    ethereum: await createLocalChain({ chainId: 1 }),
    bsc: await createLocalChain({ chainId: 56 }),
    gatelayer: await createLocalChain({ chainId: 10088 }),
  };
  const db = createDatabase();
  db.run(
    db.dbName,
    `INSERT INTO "Network" ("chainId", "name", "gameplay", "rpcUrl") VALUES
      (1, 'Ethereum Mainnet', true, '${chains.ethereum.rpcUrl}'),
      (56, 'BNB Smart Chain Mainnet', true, '${chains.bsc.rpcUrl}'),
      (10088, 'GateLayer Mainnet', false, '${chains.gatelayer.rpcUrl}');
     INSERT INTO "AdminUser" ("id", "address", "role", "createdAt")
       VALUES ('e2e-admin', '0x8fd379246834eac74b8419ffda202cf8051f7a03', 'super_admin', now());`,
  );

  const logFile = path.join(
    mkdtempSync(path.join(tmpdir(), "playchain-browser-")),
    "backend.log",
  );
  const backend = spawn(
    process.execPath,
    [path.join(BACKEND, "dist", "server.js")],
    {
      cwd: BACKEND,
      env: {
        ...process.env,
        NODE_ENV: "development",
        E2E_SERVER_LOG: logFile,
        HOST: "127.0.0.1",
        PORT: String(API_PORT),
        DATABASE_URL: db.connectionString,
        CORS_ORIGIN: `http://127.0.0.1:${FRONTEND_PORT}`,
        JWT_SECRET: "e2e-only-jwt-secret-not-for-production",
        SESSION_SECRET: "e2e-only-session-secret-not-for-production",
        ETHEREUM_RPC_URL: chains.ethereum.rpcUrl,
        BSC_RPC_URL: chains.bsc.rpcUrl,
        GATELAYER_RPC_URL: chains.gatelayer.rpcUrl,
        WHITE_TOKEN_ETHEREUM_ADDRESS:
          "0x1111111111111111111111111111111111111111",
        WHITE_TOKEN_BSC_ADDRESS: "0x1111111111111111111111111111111111111111",
        GATELAYER_ORIGINAL_TOKEN_ADDRESS:
          "0x1111111111111111111111111111111111111111",
        GAME_PAYMENT_ETHEREUM_ADDRESS:
          "0x2222222222222222222222222222222222222222",
        GAME_PAYMENT_BSC_ADDRESS: "0x2222222222222222222222222222222222222222",
      },
      stdio: "ignore",
    },
  );

  // NEXT_PUBLIC_* is inlined at build time; build with the E2E values so the
  // browser talks to the local backend and RPC stubs rather than mainnet.
  const build = spawnSync("npx.cmd", ["next", "build"], {
    cwd: FRONTEND,
    shell: true,
    encoding: "utf8",
    env: {
      ...process.env,
      NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
      NEXT_PUBLIC_ETHEREUM_RPC_URL: chains.ethereum.rpcUrl,
      NEXT_PUBLIC_BSC_RPC_URL: chains.bsc.rpcUrl,
      NEXT_PUBLIC_GATELAYER_RPC_URL: chains.gatelayer.rpcUrl,
      NEXT_PUBLIC_WHITE_TOKEN_ETHEREUM:
        "0x1111111111111111111111111111111111111111",
      NEXT_PUBLIC_WHITE_TOKEN_BSC: "0x1111111111111111111111111111111111111111",
      NEXT_PUBLIC_WHITE_TOKEN_GATELAYER:
        "0x1111111111111111111111111111111111111111",
      NEXT_PUBLIC_GAME_CONTRACT_ETHEREUM:
        "0x2222222222222222222222222222222222222222",
      NEXT_PUBLIC_GAME_CONTRACT_BSC:
        "0x2222222222222222222222222222222222222222",
    },
  });
  if (build.status !== 0) {
    throw new Error(`Frontend build failed:\n${build.stdout}\n${build.stderr}`);
  }

  const frontend = spawn(
    "npx.cmd",
    ["next", "start", "-H", "127.0.0.1", "-p", String(FRONTEND_PORT)],
    {
      cwd: FRONTEND,
      shell: true,
      env: {
        ...process.env,
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        NEXT_PUBLIC_ETHEREUM_RPC_URL: chains.ethereum.rpcUrl,
        NEXT_PUBLIC_BSC_RPC_URL: chains.bsc.rpcUrl,
        NEXT_PUBLIC_GATELAYER_RPC_URL: chains.gatelayer.rpcUrl,
        NEXT_PUBLIC_WHITE_TOKEN_ETHEREUM:
          "0x1111111111111111111111111111111111111111",
        NEXT_PUBLIC_WHITE_TOKEN_BSC:
          "0x1111111111111111111111111111111111111111",
        NEXT_PUBLIC_WHITE_TOKEN_GATELAYER:
          "0x1111111111111111111111111111111111111111",
        NEXT_PUBLIC_GAME_CONTRACT_ETHEREUM:
          "0x2222222222222222222222222222222222222222",
        NEXT_PUBLIC_GAME_CONTRACT_BSC:
          "0x2222222222222222222222222222222222222222",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let frontendLogs = "";
  frontend.stdout.on("data", (d) => (frontendLogs += d.toString()));
  frontend.stderr.on("data", (d) => (frontendLogs += d.toString()));

  let results = [];
  try {
    await waitFor(`http://127.0.0.1:${API_PORT}/health`);
    try {
      await waitFor(`http://127.0.0.1:${FRONTEND_PORT}/`);
    } catch (error) {
      console.error("Frontend logs:\n" + frontendLogs.slice(-4000));
      throw error;
    }

    const jsonOutput = path.join(ROOT, "reports", "browser-results.json");
    rmSync(jsonOutput, { force: true });
    const playwright = spawnSync(
      "npx.cmd",
      ["playwright", "test", "--reporter=json"],
      {
        cwd: FRONTEND,
        shell: true,
        encoding: "utf8",
        env: {
          ...process.env,
          PLAYWRIGHT_JSON_OUTPUT_NAME: jsonOutput,
          NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        },
      },
    );
    console.log(playwright.stdout);
    if (playwright.stderr) console.error(playwright.stderr);

    try {
      const json = JSON.parse(
        readFileSync(
          path.join(ROOT, "reports", "browser-results.json"),
          "utf8",
        ),
      );
      const walk = (suites) =>
        suites.flatMap((suite) => [
          ...suite.specs.map((spec) => ({
            name: spec.title,
            file: spec.file,
            status:
              (spec.tests[0]?.results?.[0]?.status ?? "SKIP").toUpperCase() ===
              "PASSED"
                ? "PASS"
                : (spec.tests[0]?.results?.[0]?.status ?? "SKIP").toUpperCase(),
            ms: spec.tests[0]?.results?.[0]?.duration ?? 0,
            error: spec.tests[0]?.results?.[0]?.error?.message,
          })),
          ...walk(suite.suites ?? []),
        ]);
      results = walk(json.suites ?? []);
    } catch {
      results = [
        {
          name: "Playwright execution",
          status: playwright.status === 0 ? "PASS" : "FAIL",
          ms: 0,
          error: playwright.stderr?.slice(0, 500),
        },
      ];
    }
    if (playwright.status !== 0) process.exitCode = 1;
  } finally {
    backend.kill("SIGTERM");
    frontend.kill("SIGTERM");
    await Promise.all(Object.values(chains).map((chain) => chain.close()));
    writeReport("phase-12-7-browser-journey.md", {
      title: "Phase 12.7 Browser Journey Report",
      results,
      findings: [
        {
          id: "E2E-004",
          severity: "high",
          area: "Frontend / Unity gameplay",
          title:
            "Unity WebGL build artifacts are absent from frontend/public/build",
          detail:
            "The /game and /game-guest shell renders, but the Unity runtime cannot initialize without build.loader.js/.data.br/.framework.js.br/.wasm.br. Browser E2E covers home, wallet connect/auth signing, token page, purchases, network guards and bridge quote/state wiring with an injected EIP-1193 wallet; actual 3D gameplay requires hosting the Unity build before release.",
          status: "OPEN — Phase 13 deployment blocker",
        },
      ],
    });
    db.run("postgres", `DROP DATABASE IF EXISTS "${db.dbName}" WITH (FORCE);`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
