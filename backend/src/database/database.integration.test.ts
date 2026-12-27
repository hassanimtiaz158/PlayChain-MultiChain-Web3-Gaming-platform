import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import path from "node:path";
import "dotenv/config";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const RUN_DATABASE_TESTS = process.env.RUN_DATABASE_TESTS === "true";
const describeDatabase = RUN_DATABASE_TESTS ? describe : describe.skip;

const BACKEND_ROOT = process.cwd();
const PRISMA_CLI = path.join(
  BACKEND_ROOT,
  "node_modules",
  "prisma",
  "build",
  "index.js",
);
const MIGRATIONS_DIR = path.join(BACKEND_ROOT, "prisma", "migrations");

const DOMAIN_TABLES = [
  "User",
  "Wallet",
  "Session",
  "Network",
  "GameSession",
  "GameEvent",
  "PlayerScore",
  "PlayerProgress",
  "Leaderboard",
  "TokenTransaction",
  "TokenBalance",
  "RewardRecord",
  "RewardRule",
  "Purchase",
  "Upgrade",
  "PlayerBoost",
  "EconomyPrice",
  "GamePayment",
  "UpgradeConfig",
  "BoostConfig",
  "BridgeTransaction",
  "ContractEvent",
  "IndexerCheckpoint",
  "IndexerRetryQueue",
  "EventReconciliation",
  "GameConfiguration",
  "AdminUser",
  "AdminAuditLog",
  "AdminAuthChallenge",
  "AdminAuthSession",
  "AdminApprovalRequest",
  "AdminApprovalVote",
  "TransactionHistory",
] as const;

type DatabaseError = Error & {
  code?: string;
  constraint?: string;
  column?: string;
};

type PlanNode = {
  "Node Type": string;
  "Index Name"?: string;
  "Relation Name"?: string;
  Plans?: PlanNode[];
};

type ExplainResult = {
  Plan: PlanNode;
  "Execution Time": number;
};

let adminClient: Client;
let pool: Pool;
let databaseName: string;
let testPgUrl: string;
let testPrismaUrl: string;
let deployOutput = "";

function runCommand(
  command: string,
  args: string[],
  options: { env?: NodeJS.ProcessEnv } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      {
        cwd: BACKEND_ROOT,
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024,
        env: options.env ?? process.env,
      },
      (error, stdout, stderr) => {
        if (error) {
          Object.assign(error, { stdout, stderr });
          reject(error);
          return;
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

function runPrisma(args: string[], databaseUrl: string) {
  return runCommand(process.execPath, [PRISMA_CLI, ...args], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      CHECKPOINT_DISABLE: "1",
      PRISMA_HIDE_UPDATE_MESSAGE: "1",
    },
  });
}

async function expectDatabaseError(
  query: Promise<unknown>,
  code: string,
  options: { constraint?: string; column?: string } = {},
): Promise<DatabaseError> {
  let caught: DatabaseError | undefined;
  try {
    await query;
  } catch (error) {
    caught = error as DatabaseError;
  }

  expect(caught, "Expected the database query to fail").toBeDefined();
  expect(caught?.code).toBe(code);
  if (options.constraint) {
    expect(caught?.constraint).toBe(options.constraint);
  }
  if (options.column) {
    expect(caught?.column).toBe(options.column);
  }
  return caught as DatabaseError;
}

async function resetDatabase() {
  const tables = DOMAIN_TABLES.map((table) => `"${table}"`).join(", ");
  await pool.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

async function seedNetworks() {
  await pool.query(`
    INSERT INTO "Network" ("chainId", "name", "gameplay", "rpcUrl")
    VALUES
      (1, 'Ethereum Mainnet', true, 'https://ethereum.example'),
      (56, 'BNB Smart Chain Mainnet', true, 'https://bsc.example'),
      (10088, 'GateLayer Mainnet', false, 'https://gatelayer.example')
  `);
}

async function seedUsers() {
  await pool.query(`
    INSERT INTO "User" ("id", "updatedAt")
    VALUES ('u1', CURRENT_TIMESTAMP), ('u2', CURRENT_TIMESTAMP)
  `);
}

function flattenPlan(node: PlanNode): PlanNode[] {
  return [node, ...(node.Plans ?? []).flatMap((child) => flattenPlan(child))];
}

async function explain(
  sql: string,
  params: unknown[] = [],
): Promise<ExplainResult[]> {
  const result = await pool.query<{ "QUERY PLAN": ExplainResult[] }>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
    params,
  );
  return result.rows[0]["QUERY PLAN"];
}

async function expectIndexedPlan(
  sql: string,
  params: unknown[],
  indexName: string,
) {
  const [result] = await explain(sql, params);
  const nodes = flattenPlan(result.Plan);
  const planText = JSON.stringify(result.Plan, null, 2);

  expect(
    nodes.some((node) => node["Index Name"] === indexName),
    `Expected plan to use ${indexName}:\n${planText}`,
  ).toBe(true);
  expect(
    result["Execution Time"],
    `Query took too long:\n${planText}`,
  ).toBeLessThan(1_000);
}

function runBackup() {
  if (process.platform === "win32") {
    return runCommand("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(BACKEND_ROOT, "scripts", "backup-db.ps1"),
      "-Container",
      process.env.POSTGRES_CONTAINER ?? "playchain-postgres",
      "-DbUser",
      decodeURIComponent(new URL(process.env.DATABASE_URL!).username),
      "-DbName",
      databaseName,
    ]);
  }

  return runCommand(
    "bash",
    [path.join(BACKEND_ROOT, "scripts", "backup-db.sh")],
    {
      env: {
        ...process.env,
        POSTGRES_CONTAINER:
          process.env.POSTGRES_CONTAINER ?? "playchain-postgres",
        POSTGRES_USER: decodeURIComponent(
          new URL(process.env.DATABASE_URL!).username,
        ),
        POSTGRES_DB: databaseName,
      },
    },
  );
}

function runRestore(backupFile: string) {
  if (process.platform === "win32") {
    return runCommand("powershell.exe", [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(BACKEND_ROOT, "scripts", "restore-db.ps1"),
      "-BackupFile",
      backupFile,
      "-Container",
      process.env.POSTGRES_CONTAINER ?? "playchain-postgres",
      "-DbUser",
      decodeURIComponent(new URL(process.env.DATABASE_URL!).username),
      "-DbName",
      databaseName,
    ]);
  }

  return runCommand(
    "bash",
    [path.join(BACKEND_ROOT, "scripts", "restore-db.sh"), backupFile],
    {
      env: {
        ...process.env,
        POSTGRES_CONTAINER:
          process.env.POSTGRES_CONTAINER ?? "playchain-postgres",
        POSTGRES_USER: decodeURIComponent(
          new URL(process.env.DATABASE_URL!).username,
        ),
        POSTGRES_DB: databaseName,
      },
    },
  );
}

async function setupTemporaryDatabase() {
  const sourceUrl = process.env.DATABASE_URL;
  if (!sourceUrl) {
    throw new Error("DATABASE_URL is required to run database tests");
  }

  databaseName = `playchain_test_${Date.now()}_${process.pid}`;
  const adminUrl = new URL(sourceUrl);
  adminUrl.pathname = "/postgres";
  adminUrl.search = "";

  adminClient = new Client({ connectionString: adminUrl.toString() });
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE "${databaseName}"`);

  const prismaUrl = new URL(sourceUrl);
  prismaUrl.pathname = `/${databaseName}`;
  prismaUrl.searchParams.set("schema", "public");
  testPrismaUrl = prismaUrl.toString();

  const pgUrl = new URL(prismaUrl);
  pgUrl.searchParams.delete("schema");
  testPgUrl = pgUrl.toString();
}

describeDatabase("Phase 12.3 Database Testing", () => {
  beforeAll(async () => {
    await setupTemporaryDatabase();
    try {
      const result = await runPrisma(["migrate", "deploy"], testPrismaUrl);
      deployOutput = `${result.stdout}\n${result.stderr}`;
      pool = new Pool({ connectionString: testPgUrl });
      await pool.query("SELECT 1");
    } catch (error) {
      await adminClient
        .query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`)
        .catch(() => undefined);
      await adminClient.end().catch(() => undefined);
      throw error;
    }
  }, 120_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    if (adminClient) {
      await adminClient
        .query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`)
        .catch(() => undefined);
      await adminClient.end().catch(() => undefined);
    }
  }, 120_000);

  beforeEach(async () => {
    await resetDatabase();
  });

  describe("migration testing", () => {
    it("applies all checked-in migrations to a fresh database and verifies checksums", async () => {
      expect(deployOutput).toMatch(/migrations? .*applied/i);

      const migrationNames = readdirSync(MIGRATIONS_DIR, {
        withFileTypes: true,
      })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();

      const applied = await pool.query<{
        migration_name: string;
        checksum: string;
        finished_at: Date | null;
        rolled_back_at: Date | null;
      }>(`
        SELECT migration_name, checksum, finished_at, rolled_back_at
        FROM "_prisma_migrations"
        ORDER BY migration_name
      `);

      expect(applied.rows.map((row) => row.migration_name)).toEqual(
        migrationNames,
      );
      for (const row of applied.rows) {
        const sqlPath = path.join(
          MIGRATIONS_DIR,
          row.migration_name,
          "migration.sql",
        );
        const checksum = createHash("sha256")
          .update(readFileSync(sqlPath))
          .digest("hex");
        expect(row.checksum, row.migration_name).toBe(checksum);
        expect(row.finished_at, row.migration_name).not.toBeNull();
        expect(row.rolled_back_at, row.migration_name).toBeNull();
      }

      const status = await runPrisma(["migrate", "status"], testPrismaUrl);
      expect(`${status.stdout}\n${status.stderr}`).toMatch(
        /Database schema is up to date/i,
      );

      const replay = await runPrisma(["migrate", "deploy"], testPrismaUrl);
      expect(`${replay.stdout}\n${replay.stderr}`).toMatch(
        /No pending migrations/i,
      );
      const count = await pool.query<{ count: number }>(`
        SELECT count(*)::int AS count FROM "_prisma_migrations"
      `);
      expect(count.rows[0].count).toBe(migrationNames.length);
    }, 120_000);

    it("creates all expected tables and migration columns without importing historical data", async () => {
      const tables = await pool.query<{ table_name: string }>(`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
        ORDER BY table_name
      `);
      expect(tables.rows.map((row) => row.table_name)).toEqual(
        [...DOMAIN_TABLES, "_prisma_migrations"].sort(),
      );

      const columns = await pool.query<{
        table_name: string;
        column_name: string;
      }>(`
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
        ORDER BY table_name, ordinal_position
      `);
      const columnsByTable = new Map<string, Set<string>>();
      for (const row of columns.rows) {
        if (!columnsByTable.has(row.table_name)) {
          columnsByTable.set(row.table_name, new Set());
        }
        columnsByTable.get(row.table_name)?.add(row.column_name);
      }

      const expectedColumns: Record<string, string[]> = {
        BridgeTransaction: [
          "chainId",
          "sourceChainId",
          "destinationChainId",
          "statusUpdatedAt",
          "attempts",
          "lastError",
          "delayedSince",
        ],
        GameSession: ["walletId"],
        GameEvent: [
          "chainId",
          "eventKey",
          "validated",
          "suspicious",
          "reviewed",
          "reviewedAt",
          "reviewNote",
        ],
        RewardRecord: [
          "gameSessionId",
          "rewardId",
          "nonce",
          "approvedAt",
          "claimedAt",
        ],
        ContractEvent: [
          "address",
          "blockNumber",
          "blockHash",
          "confirmations",
          "status",
          "verified",
        ],
        GameConfiguration: ["approved", "approvedAt"],
        AdminUser: ["lastLoginAt"],
      };
      for (const [table, expected] of Object.entries(expectedColumns)) {
        for (const column of expected) {
          expect(
            columnsByTable.get(table)?.has(column),
            `${table}.${column} should exist`,
          ).toBe(true);
        }
      }

      const counts = await pool.query<Record<string, number>>(`
        SELECT ${DOMAIN_TABLES.map(
          (table) => `(SELECT count(*)::int FROM "${table}") AS "${table}"`,
        ).join(", ")}
      `);
      for (const table of DOMAIN_TABLES) {
        expect(counts.rows[0][table], `${table} should start empty`).toBe(0);
      }
    });
  });

  describe("relationship validation", () => {
    it("enforces documented foreign-key actions across the schema", async () => {
      const result = await pool.query<{
        conname: string;
        action: string;
      }>(`
        SELECT conname, confdeltype AS action
        FROM pg_constraint
        WHERE contype = 'f'
        ORDER BY conname
      `);
      const actions = Object.fromEntries(
        result.rows.map((row) => [row.conname, row.action]),
      );

      expect(actions).toMatchObject({
        Wallet_userId_fkey: "c",
        Wallet_chainId_fkey: "r",
        Session_userId_fkey: "c",
        Session_chainId_fkey: "r",
        GameSession_userId_fkey: "c",
        GameSession_walletId_fkey: "n",
        GameSession_chainId_fkey: "r",
        GameEvent_gameSessionId_fkey: "c",
        GameEvent_chainId_fkey: "r",
        PlayerScore_gameSessionId_fkey: "c",
        PlayerScore_userId_fkey: "c",
        PlayerScore_chainId_fkey: "r",
        PlayerProgress_userId_fkey: "c",
        PlayerProgress_chainId_fkey: "r",
        Leaderboard_userId_fkey: "c",
        Leaderboard_chainId_fkey: "r",
        TokenTransaction_userId_fkey: "c",
        TokenTransaction_chainId_fkey: "r",
        TokenBalance_userId_fkey: "c",
        TokenBalance_chainId_fkey: "r",
        RewardRecord_userId_fkey: "c",
        RewardRecord_chainId_fkey: "r",
        RewardRecord_gameSessionId_fkey: "c",
        RewardRule_chainId_fkey: "r",
        Purchase_userId_fkey: "c",
        Purchase_chainId_fkey: "r",
        Upgrade_userId_fkey: "c",
        Upgrade_chainId_fkey: "r",
        PlayerBoost_userId_fkey: "c",
        PlayerBoost_chainId_fkey: "r",
        EconomyPrice_chainId_fkey: "r",
        GamePayment_userId_fkey: "c",
        GamePayment_chainId_fkey: "r",
        UpgradeConfig_chainId_fkey: "r",
        BoostConfig_chainId_fkey: "r",
        BridgeTransaction_userId_fkey: "c",
        BridgeTransaction_chainId_fkey: "n",
        BridgeTransaction_sourceChainId_fkey: "n",
        BridgeTransaction_destinationChainId_fkey: "n",
        ContractEvent_chainId_fkey: "r",
        IndexerCheckpoint_chainId_fkey: "r",
        IndexerRetryQueue_chainId_fkey: "r",
        EventReconciliation_chainId_fkey: "r",
        AdminAuditLog_adminId_fkey: "c",
        AdminAuthChallenge_adminId_fkey: "c",
        AdminAuthSession_adminId_fkey: "c",
        AdminApprovalRequest_createdById_fkey: "r",
        AdminApprovalRequest_executedById_fkey: "n",
        AdminApprovalVote_requestId_fkey: "c",
        AdminApprovalVote_adminId_fkey: "c",
        TransactionHistory_userId_fkey: "n",
        TransactionHistory_chainId_fkey: "r",
        TransactionHistory_gameSessionId_fkey: "n",
      });
    });

    it("cascades user and session relations while nulling optional history and wallet links", async () => {
      await seedNetworks();
      await pool.query(`
        INSERT INTO "User" ("id", "updatedAt")
        VALUES ('rel-user', CURRENT_TIMESTAMP), ('rel-other', CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
        VALUES ('rel-wallet', 'rel-user', '0xrelwallet', 1)
      `);
      await pool.query(`
        INSERT INTO "Session" ("id", "userId", "walletAddress", "chainId", "nonce", "expiresAt")
        VALUES ('rel-session', 'rel-user', '0xrelwallet', 1, 'rel-nonce', now() + interval '1 hour')
      `);
      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "walletId", "chainId")
        VALUES
          ('rel-game', 'rel-user', 'rel-wallet', 1),
          ('rel-game-wallet', 'rel-user', 'rel-wallet', 1)
      `);
      await pool.query(`
        INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload")
        VALUES ('rel-event', 'rel-game', 1, 'PlayerAction', '{}')
      `);
      await pool.query(`
        INSERT INTO "PlayerScore" ("id", "gameSessionId", "userId", "chainId", "score")
        VALUES ('rel-score', 'rel-game', 'rel-user', 1, 42)
      `);
      await pool.query(`
        INSERT INTO "PlayerProgress" ("id", "userId", "chainId", "updatedAt")
        VALUES ('rel-progress', 'rel-user', 1, CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "Leaderboard" ("id", "chainId", "period", "userId", "score", "rank")
        VALUES ('rel-leaderboard', 1, 'weekly', 'rel-user', 42, 1)
      `);
      await pool.query(`
        INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
        VALUES ('rel-token-tx', 'rel-user', 1, '0xreltoken', 'reward', '5')
      `);
      await pool.query(`
        INSERT INTO "TokenBalance" ("id", "userId", "chainId", "updatedAt")
        VALUES ('rel-balance', 'rel-user', 1, CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "RewardRecord" ("id", "userId", "chainId", "gameSessionId", "amount")
        VALUES ('rel-reward', 'rel-user', 1, 'rel-game', '5')
      `);
      await pool.query(`
        INSERT INTO "Purchase" ("id", "userId", "chainId", "packageId", "amount")
        VALUES ('rel-purchase', 'rel-user', 1, 'starter', '5')
      `);
      await pool.query(`
        INSERT INTO "Upgrade" ("id", "userId", "chainId", "upgradeId")
        VALUES ('rel-upgrade', 'rel-user', 1, 'speed')
      `);
      await pool.query(`
        INSERT INTO "PlayerBoost" ("id", "userId", "chainId", "boostType", "value")
        VALUES ('rel-boost', 'rel-user', 1, 'HP', '10')
      `);
      await pool.query(`
        INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
        VALUES ('rel-payment', 'rel-user', '0xrelwallet', 1, 'upgrade', 'speed', '5', '0xrelpay', 1)
      `);
      await pool.query(`
        INSERT INTO "BridgeTransaction" ("id", "userId", "chainId", "sourceChainId", "destinationChainId", "route", "amount")
        VALUES ('rel-bridge', 'rel-user', 10088, 10088, 10088, 'gatelayer-to-ethereum', '5')
      `);
      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "userId", "gameSessionId", "updatedAt")
        VALUES ('rel-history', 1, '0xrelhist', 0, '0xcontract', 'reward', 'rel-user', 'rel-game', CURRENT_TIMESTAMP)
      `);

      await expectDatabaseError(
        pool.query(`DELETE FROM "Network" WHERE "chainId" = 1`),
        "23503",
      );

      await pool.query(`DELETE FROM "GameSession" WHERE "id" = 'rel-game'`);
      const afterGameDelete = await pool.query<{
        events: number;
        scores: number;
        rewards: number;
        history_game_session_id: string | null;
      }>(`
        SELECT
          (SELECT count(*)::int FROM "GameEvent" WHERE "id" = 'rel-event') AS events,
          (SELECT count(*)::int FROM "PlayerScore" WHERE "id" = 'rel-score') AS scores,
          (SELECT count(*)::int FROM "RewardRecord" WHERE "id" = 'rel-reward') AS rewards,
          (SELECT "gameSessionId" FROM "TransactionHistory" WHERE "id" = 'rel-history') AS history_game_session_id
      `);
      expect(afterGameDelete.rows[0]).toEqual({
        events: 0,
        scores: 0,
        rewards: 0,
        history_game_session_id: null,
      });

      await pool.query(`DELETE FROM "Network" WHERE "chainId" = 10088`);
      const bridge = await pool.query<{
        chainId: number | null;
        sourceChainId: number | null;
        destinationChainId: number | null;
      }>(`
        SELECT "chainId", "sourceChainId", "destinationChainId"
        FROM "BridgeTransaction"
        WHERE "id" = 'rel-bridge'
      `);
      expect(bridge.rows[0]).toEqual({
        chainId: null,
        sourceChainId: null,
        destinationChainId: null,
      });

      await pool.query(`DELETE FROM "Wallet" WHERE "id" = 'rel-wallet'`);
      const walletLink = await pool.query<{ walletId: string | null }>(`
        SELECT "walletId" FROM "GameSession" WHERE "id" = 'rel-game-wallet'
      `);
      expect(walletLink.rows[0].walletId).toBeNull();

      await pool.query(`DELETE FROM "User" WHERE "id" = 'rel-user'`);
      const remaining = await pool.query<{
        users: number;
        sessions: number;
        game_sessions: number;
        progress: number;
        leaderboard: number;
        token_transactions: number;
        token_balances: number;
        purchases: number;
        upgrades: number;
        boosts: number;
        payments: number;
        bridges: number;
        history: number;
        history_user_id: string | null;
      }>(`
        SELECT
          (SELECT count(*)::int FROM "User" WHERE "id" = 'rel-user') AS users,
          (SELECT count(*)::int FROM "Session" WHERE "userId" = 'rel-user') AS sessions,
          (SELECT count(*)::int FROM "GameSession" WHERE "userId" = 'rel-user') AS game_sessions,
          (SELECT count(*)::int FROM "PlayerProgress" WHERE "userId" = 'rel-user') AS progress,
          (SELECT count(*)::int FROM "Leaderboard" WHERE "userId" = 'rel-user') AS leaderboard,
          (SELECT count(*)::int FROM "TokenTransaction" WHERE "userId" = 'rel-user') AS token_transactions,
          (SELECT count(*)::int FROM "TokenBalance" WHERE "userId" = 'rel-user') AS token_balances,
          (SELECT count(*)::int FROM "Purchase" WHERE "userId" = 'rel-user') AS purchases,
          (SELECT count(*)::int FROM "Upgrade" WHERE "userId" = 'rel-user') AS upgrades,
          (SELECT count(*)::int FROM "PlayerBoost" WHERE "userId" = 'rel-user') AS boosts,
          (SELECT count(*)::int FROM "GamePayment" WHERE "userId" = 'rel-user') AS payments,
          (SELECT count(*)::int FROM "BridgeTransaction" WHERE "userId" = 'rel-user') AS bridges,
          (SELECT count(*)::int FROM "TransactionHistory" WHERE "id" = 'rel-history') AS history,
          (SELECT "userId" FROM "TransactionHistory" WHERE "id" = 'rel-history') AS history_user_id
      `);
      expect(remaining.rows[0]).toEqual({
        users: 0,
        sessions: 0,
        game_sessions: 0,
        progress: 0,
        leaderboard: 0,
        token_transactions: 0,
        token_balances: 0,
        purchases: 0,
        upgrades: 0,
        boosts: 0,
        payments: 0,
        bridges: 0,
        history: 1,
        history_user_id: null,
      });

      const otherUser = await pool.query<{ count: number }>(`
        SELECT count(*)::int AS count FROM "User" WHERE "id" = 'rel-other'
      `);
      expect(otherUser.rows[0].count).toBe(1);
    });

    it("enforces administrative approval, vote and session relationships", async () => {
      await pool.query(`
        INSERT INTO "AdminUser" ("id", "address")
        VALUES ('admin-1', '0xadmin1'), ('admin-2', '0xadmin2')
      `);
      await pool.query(`
        INSERT INTO "AdminAuditLog" ("id", "adminId", "action", "payload")
        VALUES ('audit-1', 'admin-1', 'TEST_ACTION', '{}')
      `);
      await pool.query(`
        INSERT INTO "AdminAuthChallenge" ("id", "adminId", "nonce", "expiresAt")
        VALUES ('challenge-1', 'admin-1', 'admin-nonce-1', now() + interval '1 hour')
      `);
      await pool.query(`
        INSERT INTO "AdminAuthSession" ("id", "adminId", "expiresAt")
        VALUES ('auth-session-1', 'admin-1', now() + interval '1 hour')
      `);
      await pool.query(`
        INSERT INTO "AdminApprovalRequest" ("id", "operation", "payload", "createdById", "executedById", "updatedAt")
        VALUES ('approval-req-1', 'CONFIG_UPDATE', '{}', 'admin-1', 'admin-2', CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "AdminApprovalVote" ("id", "requestId", "adminId")
        VALUES ('approval-vote-1', 'approval-req-1', 'admin-2')
      `);

      await expectDatabaseError(
        pool.query(`DELETE FROM "AdminUser" WHERE "id" = 'admin-1'`),
        "23503",
        { constraint: "AdminApprovalRequest_createdById_fkey" },
      );

      await pool.query(`DELETE FROM "AdminUser" WHERE "id" = 'admin-2'`);
      const requestAfterAdminDelete = await pool.query<{
        executedById: string | null;
        votes: number;
      }>(`
        SELECT
          r."executedById",
          (SELECT count(*)::int FROM "AdminApprovalVote" WHERE "requestId" = r."id") AS votes
        FROM "AdminApprovalRequest" r
        WHERE r."id" = 'approval-req-1'
      `);
      expect(requestAfterAdminDelete.rows[0]).toEqual({
        executedById: null,
        votes: 0,
      });

      await pool.query(
        `DELETE FROM "AdminApprovalRequest" WHERE "id" = 'approval-req-1'`,
      );
      await pool.query(`DELETE FROM "AdminUser" WHERE "id" = 'admin-1'`);
      const adminDependents = await pool.query<{
        admins: number;
        audit_logs: number;
        challenges: number;
        sessions: number;
      }>(`
        SELECT
          (SELECT count(*)::int FROM "AdminUser" WHERE "id" = 'admin-1') AS admins,
          (SELECT count(*)::int FROM "AdminAuditLog" WHERE "adminId" = 'admin-1') AS audit_logs,
          (SELECT count(*)::int FROM "AdminAuthChallenge" WHERE "adminId" = 'admin-1') AS challenges,
          (SELECT count(*)::int FROM "AdminAuthSession" WHERE "adminId" = 'admin-1') AS sessions
      `);
      expect(adminDependents.rows[0]).toEqual({
        admins: 0,
        audit_logs: 0,
        challenges: 0,
        sessions: 0,
      });
    });

    it("allows pending auth challenges before a user exists and binds them after verification", async () => {
      await seedNetworks();
      await seedUsers();

      const pending = await pool.query<{ userId: string | null }>(`
        INSERT INTO "Session" ("id", "userId", "walletAddress", "chainId", "nonce", "expiresAt")
        VALUES ('pending-session', NULL, '0xpending', 1, 'pending-nonce', now() + interval '5 minutes')
        RETURNING "userId"
      `);
      expect(pending.rows[0].userId).toBeNull();

      const bound = await pool.query<{ userId: string | null }>(`
        UPDATE "Session"
        SET "userId" = 'u1', "consumed" = true
        WHERE "id" = 'pending-session'
        RETURNING "userId"
      `);
      expect(bound.rows[0].userId).toBe("u1");
      await pool.query(`DELETE FROM "Session" WHERE "id" = 'pending-session'`);
    });
  });

  describe("constraint validation", () => {
    it("enforces gameplay, reward and event uniqueness with per-chain isolation", async () => {
      await seedNetworks();
      await seedUsers();

      await pool.query(`
        INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
        VALUES ('w1', 'u1', '0xsame', 1)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
          VALUES ('w2', 'u2', '0xsame', 1)
        `),
        "23505",
        { constraint: "Wallet_address_chainId_key" },
      );
      await pool.query(`
        INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
        VALUES ('w2', 'u2', '0xsame', 56)
      `);

      await pool.query(`
        INSERT INTO "Session" ("id", "userId", "walletAddress", "chainId", "nonce", "expiresAt")
        VALUES ('s1', 'u1', '0xsame', 1, 'nonce-1', now() + interval '1 hour')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Session" ("id", "userId", "walletAddress", "chainId", "nonce", "expiresAt")
          VALUES ('s2', 'u2', '0xsame', 56, 'nonce-1', now() + interval '1 hour')
        `),
        "23505",
        { constraint: "Session_nonce_key" },
      );

      await pool.query(`
        INSERT INTO "PlayerProgress" ("id", "userId", "chainId", "updatedAt")
        VALUES ('p1', 'u1', 1, CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "PlayerProgress" ("id", "userId", "chainId", "updatedAt")
          VALUES ('p2', 'u1', 1, CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "PlayerProgress_userId_chainId_key" },
      );
      await pool.query(`
        INSERT INTO "PlayerProgress" ("id", "userId", "chainId", "updatedAt")
        VALUES ('p2', 'u1', 56, CURRENT_TIMESTAMP)
      `);

      await pool.query(`
        INSERT INTO "Leaderboard" ("id", "chainId", "period", "userId", "score", "rank")
        VALUES ('lb1', 1, 'weekly', 'u1', 100, 1)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Leaderboard" ("id", "chainId", "period", "userId", "score", "rank")
          VALUES ('lb2', 1, 'weekly', 'u1', 200, 2)
        `),
        "23505",
        { constraint: "Leaderboard_chainId_period_userId_key" },
      );

      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "chainId")
        VALUES ('g1', 'u1', 1), ('g2', 'u2', 1)
      `);
      await pool.query(`
        INSERT INTO "PlayerScore" ("id", "gameSessionId", "userId", "chainId", "score")
        VALUES ('score1', 'g1', 'u1', 1, 50)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "PlayerScore" ("id", "gameSessionId", "userId", "chainId", "score")
          VALUES ('score2', 'g1', 'u1', 1, 60)
        `),
        "23505",
        { constraint: "PlayerScore_gameSessionId_key" },
      );

      await pool.query(`
        INSERT INTO "RewardRecord" ("id", "userId", "chainId", "gameSessionId", "amount")
        VALUES ('r1', 'u1', 1, 'g1', '5')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "RewardRecord" ("id", "userId", "chainId", "gameSessionId", "amount")
          VALUES ('r2', 'u1', 1, 'g1', '10')
        `),
        "23505",
        { constraint: "RewardRecord_gameSessionId_key" },
      );
      await pool.query(`
        INSERT INTO "RewardRecord" ("id", "userId", "chainId", "amount")
        VALUES ('r3', 'u1', 1, '1'), ('r4', 'u1', 1, '2')
      `);

      await pool.query(`
        INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload", "eventKey")
        VALUES ('e1', 'g1', 1, 'PlayerAction', '{}', 'dedupe-key')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload", "eventKey")
          VALUES ('e2', 'g2', 1, 'PlayerAction', '{}', 'dedupe-key')
        `),
        "23505",
        { constraint: "GameEvent_eventKey_key" },
      );

      await pool.query(`
        INSERT INTO "Upgrade" ("id", "userId", "chainId", "upgradeId")
        VALUES ('up1', 'u1', 1, 'speed')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Upgrade" ("id", "userId", "chainId", "upgradeId")
          VALUES ('up2', 'u1', 1, 'speed')
        `),
        "23505",
        { constraint: "Upgrade_userId_chainId_upgradeId_key" },
      );
      await pool.query(`
        INSERT INTO "Upgrade" ("id", "userId", "chainId", "upgradeId")
        VALUES ('up2', 'u1', 56, 'speed')
      `);

      await pool.query(`
        INSERT INTO "ContractEvent" ("id", "chainId", "txHash", "logIndex", "eventName", "payload")
        VALUES ('ce1', 1, '0xeventtx', 0, 'Reward', '{}')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "ContractEvent" ("id", "chainId", "txHash", "logIndex", "eventName", "payload")
          VALUES ('ce2', 1, '0xeventtx', 0, 'Reward', '{}')
        `),
        "23505",
        { constraint: "ContractEvent_chainId_txHash_logIndex_key" },
      );
      await pool.query(`
        INSERT INTO "ContractEvent" ("id", "chainId", "txHash", "logIndex", "eventName", "payload")
        VALUES ('ce2', 1, '0xeventtx', 1, 'Reward', '{}')
      `);
    });

    it("enforces financial, payment, configuration and indexing uniqueness", async () => {
      await seedNetworks();
      await seedUsers();
      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "chainId")
        VALUES ('g1', 'u1', 1)
      `);

      await pool.query(`
        INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
        VALUES ('tt1', 'u1', 1, '0xsamehash', 'reward', '5')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
          VALUES ('tt2', 'u2', 1, '0xsamehash', 'reward', '5')
        `),
        "23505",
        { constraint: "TokenTransaction_chainId_txHash_key" },
      );
      await pool.query(`
        INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
        VALUES ('tt2', 'u1', 56, '0xsamehash', 'reward', '5')
      `);

      await pool.query(`
        INSERT INTO "TokenBalance" ("id", "userId", "chainId", "updatedAt")
        VALUES ('tb1', 'u1', 1, CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "TokenBalance" ("id", "userId", "chainId", "updatedAt")
          VALUES ('tb2', 'u1', 1, CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "TokenBalance_userId_chainId_key" },
      );
      await pool.query(`
        INSERT INTO "TokenBalance" ("id", "userId", "chainId", "updatedAt")
        VALUES ('tb2', 'u1', 56, CURRENT_TIMESTAMP)
      `);

      await pool.query(`
        INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
        VALUES ('gp1', 'u1', '0xwallet', 1, 'upgrade', 'speed', '5', '0xpayhash', 7)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
          VALUES ('gp2', 'u2', '0xwallet', 1, 'upgrade', 'speed', '5', '0xpayhash', 8)
        `),
        "23505",
        { constraint: "GamePayment_chainId_txHash_key" },
      );
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
          VALUES ('gp3', 'u1', '0xwallet', 1, 'upgrade', 'speed', '5', '0xpayhash2', 7)
        `),
        "23505",
        { constraint: "GamePayment_userId_chainId_nonce_key" },
      );
      await pool.query(`
        INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
        VALUES ('gp4', 'u1', '0xwallet', 56, 'upgrade', 'speed', '5', '0xpayhash', 7)
      `);

      await pool.query(`
        INSERT INTO "EconomyPrice" ("id", "chainId", "kind", "itemId", "price", "updatedAt")
        VALUES ('ep1', 1, 'upgrade', 'speed', '5', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "EconomyPrice" ("id", "chainId", "kind", "itemId", "price", "updatedAt")
          VALUES ('ep2', 1, 'upgrade', 'speed', '6', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "EconomyPrice_chainId_kind_itemId_key" },
      );
      await pool.query(`
        INSERT INTO "EconomyPrice" ("id", "chainId", "kind", "itemId", "price", "updatedAt")
        VALUES ('ep2', 56, 'upgrade', 'speed', '6', CURRENT_TIMESTAMP)
      `);

      await pool.query(`
        INSERT INTO "RewardRule" ("id", "chainId", "rewardId", "name", "minScore", "amount", "updatedAt")
        VALUES ('rr1', 1, '1', 'Bronze', 100, '1', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "RewardRule" ("id", "chainId", "rewardId", "name", "minScore", "amount", "updatedAt")
          VALUES ('rr2', 1, '1', 'Duplicate reward', 200, '2', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "RewardRule_chainId_rewardId_key" },
      );
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "RewardRule" ("id", "chainId", "rewardId", "name", "minScore", "amount", "updatedAt")
          VALUES ('rr3', 1, '2', 'Duplicate threshold', 100, '2', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "RewardRule_chainId_minScore_key" },
      );
      await pool.query(`
        INSERT INTO "RewardRule" ("id", "chainId", "rewardId", "name", "minScore", "amount", "updatedAt")
        VALUES ('rr2', 56, '1', 'Bronze BSC', 100, '1', CURRENT_TIMESTAMP)
      `);

      await pool.query(`
        INSERT INTO "UpgradeConfig" ("id", "chainId", "upgradeId", "name", "price", "updatedAt")
        VALUES ('uc1', 1, 'speed', 'Speed', '5', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "UpgradeConfig" ("id", "chainId", "upgradeId", "name", "price", "updatedAt")
          VALUES ('uc2', 1, 'speed', 'Speed', '5', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "UpgradeConfig_chainId_upgradeId_key" },
      );

      await pool.query(`
        INSERT INTO "BoostConfig" ("id", "chainId", "boostType", "name", "price", "value", "updatedAt")
        VALUES ('bc1', 1, 'HP', 'Health', '5', '10', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "BoostConfig" ("id", "chainId", "boostType", "name", "price", "value", "updatedAt")
          VALUES ('bc2', 1, 'HP', 'Health', '5', '10', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "BoostConfig_chainId_boostType_key" },
      );

      await pool.query(`
        INSERT INTO "IndexerCheckpoint" ("id", "chainId", "sourceId", "updatedAt")
        VALUES ('ic1', 1, 'game', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "IndexerCheckpoint" ("id", "chainId", "sourceId", "updatedAt")
          VALUES ('ic2', 1, 'game', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "IndexerCheckpoint_chainId_sourceId_key" },
      );

      await pool.query(`
        INSERT INTO "IndexerRetryQueue" ("id", "chainId", "sourceId", "eventName", "txHash", "logIndex", "updatedAt")
        VALUES ('iq1', 1, 'game', 'Reward', '0xretry', 0, CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "IndexerRetryQueue" ("id", "chainId", "sourceId", "eventName", "txHash", "logIndex", "updatedAt")
          VALUES ('iq2', 1, 'game', 'Reward', '0xretry', 0, CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "IndexerRetryQueue_chainId_txHash_logIndex_key" },
      );

      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "updatedAt")
        VALUES ('th1', 1, '0xhistory', 0, '0xcontract', 'reward', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "updatedAt")
          VALUES ('th2', 1, '0xhistory', 0, '0xcontract', 'reward', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "TransactionHistory_chainId_txHash_logIndex_key" },
      );
      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "updatedAt")
        VALUES ('th2', 56, '0xhistory', 0, '0xcontract', 'reward', CURRENT_TIMESTAMP)
      `);

      await pool.query(`
        INSERT INTO "GameConfiguration" ("id", "key", "value", "updatedAt")
        VALUES ('cfg1', 'feature', 'enabled', CURRENT_TIMESTAMP)
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "GameConfiguration" ("id", "key", "value", "updatedAt")
          VALUES ('cfg2', 'feature', 'disabled', CURRENT_TIMESTAMP)
        `),
        "23505",
        { constraint: "GameConfiguration_key_key" },
      );

      await pool.query(`
        INSERT INTO "AdminUser" ("id", "address")
        VALUES ('adm1', '0xadmin')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "AdminUser" ("id", "address")
          VALUES ('adm2', '0xadmin')
        `),
        "23505",
        { constraint: "AdminUser_address_key" },
      );

      await pool.query(`
        INSERT INTO "AdminAuthChallenge" ("id", "adminId", "nonce", "expiresAt")
        VALUES ('ac1', 'adm1', 'admin-challenge', now() + interval '1 hour')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "AdminAuthChallenge" ("id", "adminId", "nonce", "expiresAt")
          VALUES ('ac2', 'adm1', 'admin-challenge', now() + interval '1 hour')
        `),
        "23505",
        { constraint: "AdminAuthChallenge_nonce_key" },
      );

      await pool.query(`
        INSERT INTO "AdminApprovalRequest" ("id", "operation", "payload", "createdById", "updatedAt")
        VALUES ('apr1', 'CONFIG', '{}', 'adm1', CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "AdminApprovalVote" ("id", "requestId", "adminId")
        VALUES ('av1', 'apr1', 'adm1')
      `);
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "AdminApprovalVote" ("id", "requestId", "adminId")
          VALUES ('av2', 'apr1', 'adm1')
        `),
        "23505",
        { constraint: "AdminApprovalVote_requestId_adminId_key" },
      );
    });

    it("rejects invalid foreign keys and missing required values, and applies defaults", async () => {
      await seedNetworks();
      await seedUsers();

      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
          VALUES ('bad-user', 'missing-user', '0xbad1', 1)
        `),
        "23503",
        { constraint: "Wallet_userId_fkey" },
      );
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
          VALUES ('bad-chain', 'u1', '0xbad2', 999)
        `),
        "23503",
        { constraint: "Wallet_chainId_fkey" },
      );
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload")
          VALUES ('bad-event', 'missing-session', 1, 'PlayerAction', '{}')
        `),
        "23503",
        { constraint: "GameEvent_gameSessionId_fkey" },
      );
      await expectDatabaseError(
        pool.query(`
          INSERT INTO "Wallet" ("id", "userId", "chainId")
          VALUES ('missing-address', 'u1', 1)
        `),
        "23502",
        { column: "address" },
      );

      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "chainId")
        VALUES ('default-game', 'u1', 1)
      `);
      await pool.query(`
        INSERT INTO "PlayerProgress" ("id", "userId", "chainId", "updatedAt")
        VALUES ('default-progress', 'u1', 1, CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "TokenBalance" ("id", "userId", "chainId", "updatedAt")
        VALUES ('default-balance', 'u1', 1, CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload")
        VALUES ('default-event', 'default-game', 1, 'PlayerAction', '{}')
      `);
      await pool.query(`
        INSERT INTO "BridgeTransaction" ("id", "userId", "route", "amount")
        VALUES ('default-bridge', 'u1', 'ethereum-to-bsc', '5')
      `);
      await pool.query(`
        INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
        VALUES ('default-token-tx', 'u1', 1, '0xdefaulttoken', 'reward', '5')
      `);
      await pool.query(`
        INSERT INTO "RewardRecord" ("id", "userId", "chainId", "amount")
        VALUES ('default-reward', 'u1', 1, '5')
      `);
      await pool.query(`
        INSERT INTO "Purchase" ("id", "userId", "chainId", "packageId", "amount")
        VALUES ('default-purchase', 'u1', 1, 'starter', '5')
      `);
      await pool.query(`
        INSERT INTO "GamePayment" ("id", "userId", "walletAddress", "chainId", "kind", "itemId", "amount", "txHash", "nonce")
        VALUES ('default-payment', 'u1', '0xwallet', 1, 'upgrade', 'speed', '5', '0xdefaultpay', 1)
      `);
      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "updatedAt")
        VALUES ('default-history', 1, '0xdefaulthistory', 0, '0xcontract', 'reward', CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "AdminUser" ("id", "address")
        VALUES ('default-admin', '0xdefaultadmin')
      `);
      await pool.query(`
        INSERT INTO "AdminApprovalRequest" ("id", "operation", "payload", "createdById", "updatedAt")
        VALUES ('default-approval', 'CONFIG', '{}', 'default-admin', CURRENT_TIMESTAMP)
      `);

      const defaults = await pool.query<{
        user_status: string;
        game_status: string;
        level: number;
        energy: number;
        balance: string;
        event_validated: boolean;
        event_suspicious: boolean;
        event_reviewed: boolean;
        bridge_status: string;
        bridge_attempts: number;
        bridge_status_updated_at: Date | null;
        token_tx_status: string;
        reward_status: string;
        purchase_status: string;
        payment_status: string;
        history_status: string;
        history_confirmations: number;
        history_occurred_at: Date | null;
        approval_required: number;
        approval_status: string;
      }>(`
        SELECT
          (SELECT "status" FROM "User" WHERE "id" = 'u1') AS user_status,
          (SELECT "status" FROM "GameSession" WHERE "id" = 'default-game') AS game_status,
          (SELECT "level" FROM "PlayerProgress" WHERE "id" = 'default-progress') AS level,
          (SELECT "energy" FROM "PlayerProgress" WHERE "id" = 'default-progress') AS energy,
          (SELECT "balance" FROM "TokenBalance" WHERE "id" = 'default-balance') AS balance,
          (SELECT "validated" FROM "GameEvent" WHERE "id" = 'default-event') AS event_validated,
          (SELECT "suspicious" FROM "GameEvent" WHERE "id" = 'default-event') AS event_suspicious,
          (SELECT "reviewed" FROM "GameEvent" WHERE "id" = 'default-event') AS event_reviewed,
          (SELECT "status" FROM "BridgeTransaction" WHERE "id" = 'default-bridge') AS bridge_status,
          (SELECT "attempts" FROM "BridgeTransaction" WHERE "id" = 'default-bridge') AS bridge_attempts,
          (SELECT "statusUpdatedAt" FROM "BridgeTransaction" WHERE "id" = 'default-bridge') AS bridge_status_updated_at,
          (SELECT "status" FROM "TokenTransaction" WHERE "id" = 'default-token-tx') AS token_tx_status,
          (SELECT "status" FROM "RewardRecord" WHERE "id" = 'default-reward') AS reward_status,
          (SELECT "status" FROM "Purchase" WHERE "id" = 'default-purchase') AS purchase_status,
          (SELECT "status" FROM "GamePayment" WHERE "id" = 'default-payment') AS payment_status,
          (SELECT "status" FROM "TransactionHistory" WHERE "id" = 'default-history') AS history_status,
          (SELECT "confirmations" FROM "TransactionHistory" WHERE "id" = 'default-history') AS history_confirmations,
          (SELECT "occurredAt" FROM "TransactionHistory" WHERE "id" = 'default-history') AS history_occurred_at,
          (SELECT "requiredApprovals" FROM "AdminApprovalRequest" WHERE "id" = 'default-approval') AS approval_required,
          (SELECT "status" FROM "AdminApprovalRequest" WHERE "id" = 'default-approval') AS approval_status
      `);
      expect(defaults.rows[0]).toMatchObject({
        user_status: "active",
        game_status: "created",
        level: 1,
        energy: 0,
        balance: "0",
        event_validated: false,
        event_suspicious: false,
        event_reviewed: false,
        bridge_status: "CREATED",
        bridge_attempts: 1,
        token_tx_status: "submitted",
        reward_status: "eligible",
        purchase_status: "submitted",
        payment_status: "verified",
        history_status: "pending",
        history_confirmations: 0,
        approval_required: 2,
        approval_status: "PENDING",
      });
      expect(defaults.rows[0].bridge_status_updated_at).not.toBeNull();
      expect(defaults.rows[0].history_occurred_at).not.toBeNull();
    });
  });

  describe("query performance", () => {
    it("uses expected indexes and stays within a latency budget on representative data", async () => {
      await seedNetworks();
      await pool.query(`
        INSERT INTO "User" ("id", "updatedAt")
        SELECT 'perf-user-' || g, CURRENT_TIMESTAMP
        FROM generate_series(1, 500) AS g
      `);
      await pool.query(`
        INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
        SELECT 'perf-wallet-' || g, 'perf-user-' || g, '0xperf' || g, CASE WHEN g % 2 = 0 THEN 1 ELSE 56 END
        FROM generate_series(1, 500) AS g
      `);
      await pool.query(`
        INSERT INTO "Session" ("id", "userId", "walletAddress", "chainId", "nonce", "expiresAt")
        SELECT 'perf-session-auth-' || g, 'perf-user-' || g, '0xperf' || g, CASE WHEN g % 2 = 0 THEN 1 ELSE 56 END, 'perf-nonce-' || g, now() + interval '1 hour'
        FROM generate_series(1, 500) AS g
      `);
      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "chainId")
        SELECT 'perf-game-' || g, 'perf-user-' || (g % 500 + 1), 1
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query(`
        INSERT INTO "PlayerScore" ("id", "gameSessionId", "userId", "chainId", "score")
        SELECT 'perf-score-' || g, 'perf-game-' || g, 'perf-user-' || (g % 500 + 1), 1, (g * 37) % 10000
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query(`
        INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload")
        SELECT 'perf-event-' || g, 'perf-game-' || g, 1, CASE WHEN g % 2 = 0 THEN 'PlayerAction' ELSE 'GameTick' END, '{}'
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "walletAddress", "contractAddress", "type", "status", "userId", "gameSessionId", "occurredAt", "updatedAt")
        SELECT 'perf-history-' || g, 1, '0xperfhist' || g, 0, '0xperfwallet' || (g % 500), '0xcontract', 'payment', 'confirmed', 'perf-user-' || (g % 500 + 1), 'perf-game-' || g, now() - (g || ' seconds')::interval, CURRENT_TIMESTAMP
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query(`
        INSERT INTO "TokenTransaction" ("id", "userId", "chainId", "txHash", "type", "amount")
        SELECT 'perf-token-tx-' || g, 'perf-user-' || (g % 500 + 1), 1, '0xperftoken' || g, 'reward', '5'
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query(`
        INSERT INTO "Leaderboard" ("id", "chainId", "period", "userId", "score", "rank")
        SELECT 'perf-lb-' || g, 1, 'period-' || ((g - 1) / 500)::int, 'perf-user-' || (((g - 1) % 500) + 1), 10000 - g, g
        FROM generate_series(1, 6000) AS g
      `);
      await pool.query("ANALYZE");

      await expectIndexedPlan(
        `SELECT * FROM "Wallet" WHERE "address" = $1 AND "chainId" = $2`,
        ["0xperf123", 56],
        "Wallet_address_chainId_key",
      );
      await expectIndexedPlan(
        `SELECT * FROM "Session" WHERE "walletAddress" = $1 AND "chainId" = $2`,
        ["0xperf123", 56],
        "Session_walletAddress_chainId_idx",
      );
      await expectIndexedPlan(
        `SELECT "id", "score" FROM "PlayerScore" WHERE "chainId" = $1 ORDER BY "score" DESC LIMIT 50`,
        [1],
        "PlayerScore_chainId_score_idx",
      );
      await expectIndexedPlan(
        `SELECT * FROM "Leaderboard" WHERE "chainId" = $1 AND "period" = $2 ORDER BY "rank" LIMIT 50`,
        [1, "period-0"],
        "Leaderboard_chainId_period_rank_idx",
      );
      await expectIndexedPlan(
        `SELECT * FROM "GameEvent" WHERE "gameSessionId" = $1 ORDER BY "createdAt" DESC LIMIT 20`,
        ["perf-game-42"],
        "GameEvent_gameSessionId_idx",
      );
      await expectIndexedPlan(
        `SELECT * FROM "TransactionHistory" WHERE "userId" = $1 AND "chainId" = $2 ORDER BY "occurredAt" DESC LIMIT 20`,
        ["perf-user-42", 1],
        "TransactionHistory_userId_chainId_occurredAt_idx",
      );
      await expectIndexedPlan(
        `SELECT * FROM "TokenTransaction" WHERE "userId" = $1 AND "chainId" = $2 ORDER BY "createdAt" DESC LIMIT 20`,
        ["perf-user-42", 1],
        "TokenTransaction_userId_chainId_idx",
      );
    }, 60_000);
  });

  describe("backup and recovery", () => {
    it("backs up a populated database and restores schema, constraints and data after data loss", async () => {
      await seedNetworks();
      await pool.query(`
        INSERT INTO "User" ("id", "updatedAt")
        VALUES ('backup-user', CURRENT_TIMESTAMP)
      `);
      await pool.query(`
        INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
        VALUES ('backup-wallet', 'backup-user', '0xbackupwallet', 1)
      `);
      await pool.query(`
        INSERT INTO "GameSession" ("id", "userId", "walletId", "chainId")
        VALUES ('backup-game', 'backup-user', 'backup-wallet', 1)
      `);
      await pool.query(`
        INSERT INTO "GameEvent" ("id", "gameSessionId", "chainId", "eventType", "payload")
        VALUES ('backup-event', 'backup-game', 1, 'PlayerAction', '{"checkpoint":42}')
      `);
      await pool.query(`
        INSERT INTO "PlayerScore" ("id", "gameSessionId", "userId", "chainId", "score")
        VALUES ('backup-score', 'backup-game', 'backup-user', 1, 9001)
      `);
      await pool.query(`
        INSERT INTO "RewardRecord" ("id", "userId", "chainId", "gameSessionId", "amount", "status")
        VALUES ('backup-reward', 'backup-user', 1, 'backup-game', '5', 'approved')
      `);
      await pool.query(`
        INSERT INTO "TransactionHistory" ("id", "chainId", "txHash", "logIndex", "contractAddress", "type", "status", "userId", "gameSessionId", "updatedAt")
        VALUES ('backup-history', 1, '0xbackuphash', 0, '0xcontract', 'reward', 'confirmed', 'backup-user', 'backup-game', CURRENT_TIMESTAMP)
      `);

      const before = await pool.query<{
        index_count: number;
        fk_count: number;
        migration_count: number;
      }>(`
        SELECT
          (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS index_count,
          (SELECT count(*)::int FROM pg_constraint WHERE contype = 'f') AS fk_count,
          (SELECT count(*)::int FROM "_prisma_migrations") AS migration_count
      `);
      const beforeCounts = before.rows[0];

      let backupFile = "";
      try {
        const backup = await runBackup();
        const match = backup.stdout.match(/Backup written to (.+)/);
        expect(match, backup.stdout).not.toBeNull();
        backupFile = path.resolve(BACKEND_ROOT, match![1].trim());
        expect(existsSync(backupFile)).toBe(true);
        expect(statSync(backupFile).size).toBeGreaterThan(0);
        expect(readFileSync(backupFile).subarray(0, 5).toString()).toBe(
          "PGDMP",
        );

        await resetDatabase();
        const wiped = await pool.query<{ users: number }>(
          `SELECT count(*)::int AS users FROM "User"`,
        );
        expect(wiped.rows[0].users).toBe(0);

        await runRestore(backupFile);

        const restored = await pool.query<{
          networks: number;
          users: number;
          wallets: number;
          game_sessions: number;
          events: number;
          scores: number;
          rewards: number;
          history: number;
        }>(`
          SELECT
            (SELECT count(*)::int FROM "Network") AS networks,
            (SELECT count(*)::int FROM "User") AS users,
            (SELECT count(*)::int FROM "Wallet") AS wallets,
            (SELECT count(*)::int FROM "GameSession") AS game_sessions,
            (SELECT count(*)::int FROM "GameEvent") AS events,
            (SELECT count(*)::int FROM "PlayerScore") AS scores,
            (SELECT count(*)::int FROM "RewardRecord") AS rewards,
            (SELECT count(*)::int FROM "TransactionHistory") AS history
        `);
        expect(restored.rows[0]).toEqual({
          networks: 3,
          users: 1,
          wallets: 1,
          game_sessions: 1,
          events: 1,
          scores: 1,
          rewards: 1,
          history: 1,
        });

        const restoredValues = await pool.query<{
          score: number;
          payload: string;
          reward_status: string;
          history_tx_hash: string;
        }>(`
          SELECT
            (SELECT "score" FROM "PlayerScore" WHERE "id" = 'backup-score') AS score,
            (SELECT "payload" FROM "GameEvent" WHERE "id" = 'backup-event') AS payload,
            (SELECT "status" FROM "RewardRecord" WHERE "id" = 'backup-reward') AS reward_status,
            (SELECT "txHash" FROM "TransactionHistory" WHERE "id" = 'backup-history') AS history_tx_hash
        `);
        expect(restoredValues.rows[0]).toEqual({
          score: 9001,
          payload: '{"checkpoint":42}',
          reward_status: "approved",
          history_tx_hash: "0xbackuphash",
        });

        const after = await pool.query<{
          index_count: number;
          fk_count: number;
          migration_count: number;
        }>(`
          SELECT
            (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS index_count,
            (SELECT count(*)::int FROM pg_constraint WHERE contype = 'f') AS fk_count,
            (SELECT count(*)::int FROM "_prisma_migrations") AS migration_count
        `);
        expect(after.rows[0]).toEqual(beforeCounts);

        await expectDatabaseError(
          pool.query(`
            INSERT INTO "Wallet" ("id", "userId", "address", "chainId")
            VALUES ('backup-duplicate', 'backup-user', '0xbackupwallet', 1)
          `),
          "23505",
          { constraint: "Wallet_address_chainId_key" },
        );
      } finally {
        if (backupFile) {
          rmSync(backupFile, { force: true });
        }
      }
    }, 120_000);

    it("rejects restoring from a missing backup file", async () => {
      const missing = path.join(BACKEND_ROOT, "backups", "missing-test.dump");
      await expect(runRestore(missing)).rejects.toMatchObject({
        code: 1,
      });
    });
  });
});
