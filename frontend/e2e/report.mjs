import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const REPORT_DIR = path.join(ROOT, "reports");

export function writeReport(
  filename,
  { title, results, findings = [], notes = [] },
) {
  mkdirSync(REPORT_DIR, { recursive: true });
  const isPass = (r) => r.status === "PASS" || r.status === "PASSED";
  const passed = results.filter(isPass).length;
  const failed = results.length - passed;
  const lines = [
    `# ${title ?? filename}`,
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    `**Result:** ${passed}/${results.length} passed, ${failed} failed`,
    "",
    "| Step | Status | Duration | Detail |",
    "| --- | --- | ---: | --- |",
    ...results.map(
      (r) =>
        `| ${r.name} | ${r.status} | ${r.ms}ms | ${r.detail ?? r.error ?? ""} |`,
    ),
    "",
  ];
  if (notes.length) {
    lines.push("## Notes", "", ...notes.map((n) => `- ${n}`), "");
  }
  if (findings.length) {
    lines.push(
      "## Findings",
      "",
      "| ID | Severity | Area | Title | Status |",
      "| --- | --- | --- | --- | --- |",
      ...findings.map(
        (f) =>
          `| ${f.id} | ${f.severity} | ${f.area} | ${f.title} | ${f.status} |`,
      ),
      "",
    );
  }
  const out = path.join(REPORT_DIR, filename);
  writeFileSync(out, lines.join("\n"), "utf8");
  return out;
}
