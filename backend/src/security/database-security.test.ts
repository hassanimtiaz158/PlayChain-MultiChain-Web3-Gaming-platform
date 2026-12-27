import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const backendRoot = process.cwd();

function read(...segments: string[]): string {
  return fs.readFileSync(path.join(backendRoot, ...segments), "utf8");
}

function collectFiles(directory: string, extension: RegExp): string[] {
  const absolute = path.join(backendRoot, directory);
  const files: string[] = [];
  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    const relative = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(relative, extension));
    } else if (
      extension.test(entry.name) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".d.ts")
    ) {
      files.push(relative);
    }
  }
  return files;
}

describe("Database security review", () => {
  it("keeps the Prisma datasource on PostgreSQL with integrity constraints", () => {
    const schema = read("prisma", "schema.prisma");

    expect(schema).toContain('provider = "postgresql"');
    expect(schema).toContain("@@unique([address, chainId])");
    expect(schema).toContain("nonce        String   @unique");
    expect(schema).toContain("@@unique([gameSessionId])");
    expect(schema).toContain("@@unique([chainId, txHash])");
    expect(schema).toContain("@@unique([userId, chainId, nonce])");
    expect(schema).toContain("onDelete: Cascade");

    const foreignKeys = schema.match(/@relation\(/g) ?? [];
    expect(foreignKeys.length).toBeGreaterThanOrEqual(20);
  });

  it("ships reversible, non-destructive migrations", () => {
    const migrationsRoot = path.join(backendRoot, "prisma", "migrations");
    const directories = fs
      .readdirSync(migrationsRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory());
    expect(directories.length).toBeGreaterThanOrEqual(16);

    let allSql = "";
    for (const directory of directories) {
      const migration = read(
        "prisma",
        "migrations",
        directory.name,
        "migration.sql",
      );
      expect(migration.trim().length).toBeGreaterThan(0);
      allSql += `${migration}\n`;
    }

    expect(allSql).not.toMatch(/\bDROP\s+DATABASE\b/i);
    expect(allSql).not.toMatch(/\bTRUNCATE\b/i);
    expect(allSql).not.toMatch(/\bCREATE\s+ROLE\b/i);
    expect(allSql).not.toMatch(/\bALTER\s+ROLE\b/i);
    expect(allSql).not.toMatch(/\bSUPERUSER\b/i);
    expect(allSql).not.toMatch(/\bGRANT\s+/i);
  });

  it("uses Prisma's typed parameterized API instead of raw SQL in application code", () => {
    const files = collectFiles("src", /\.(?:ts|js|mjs)$/).filter(
      (file) => !file.replace(/\\/g, "/").startsWith("src/database/"),
    );
    expect(files.length).toBeGreaterThan(20);

    for (const file of files) {
      const content = read(file);
      expect(content, file).not.toMatch(/\$queryRawUnsafe\b/);
      expect(content, file).not.toMatch(/\$executeRawUnsafe\b/);
      expect(content, file).not.toMatch(/\$queryRaw\b/);
      expect(content, file).not.toMatch(/\$executeRaw\b/);
      expect(content, file).not.toMatch(/\b(?:pool|client)\.query\s*\(/);
    }
  });

  it("keeps local database services loopback-only and templates free of real secrets", () => {
    const compose = read("docker-compose.db.yml");
    expect(compose).toContain('"127.0.0.1:5433:5432"');
    expect(compose).not.toMatch(/^\s*-\s*["']?5433:5432["']?\s*$/m);

    const example = read(".env.example");
    expect(example).toContain("JWT_SECRET=replace-me");
    expect(example).toContain("SESSION_SECRET=replace-me");

    const staging = read(".env.staging.example");
    expect(staging).toContain("JWT_SECRET=REPLACE_WITH_STRONG_SECRET");
    expect(staging).toContain("SESSION_SECRET=REPLACE_WITH_STRONG_SECRET");
    expect(staging).toContain("DATABASE_URL=postgresql://USER:PASSWORD@");

    const gitignore = fs.readFileSync(
      path.join(backendRoot, "..", ".gitignore"),
      "utf8",
    );
    expect(gitignore).toMatch(/^\.env$/m);
    expect(gitignore).toMatch(/^\*\.dump$/m);
    expect(gitignore).toMatch(/^\*\.key$/m);
  });
});
