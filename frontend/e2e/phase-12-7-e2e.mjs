import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..");

function run(script) {
  console.log(`\n=== Running ${script} ===`);
  const result = spawnSync(process.execPath, [path.join(HERE, script)], {
    cwd: FRONTEND,
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run("api-journey.mjs");
run("run-browser-journey.mjs");
