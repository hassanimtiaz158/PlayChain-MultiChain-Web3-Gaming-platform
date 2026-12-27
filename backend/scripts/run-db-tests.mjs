import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const vitestCli = path.join(
  backendRoot,
  "node_modules",
  "vitest",
  "vitest.mjs",
);

const result = spawnSync(process.execPath, [vitestCli, "run", "src/database"], {
  cwd: backendRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    RUN_DATABASE_TESTS: "true",
  },
});

process.exit(result.status ?? 1);
