// Writes the Code Quality report as Markdown, to stdout and to the `report` step output.
// Run after `npm run coverage` and `npm run build`. Set QUALITY_BASE to a checkout of the base commit, with
// its own coverage and build, to compare against it. KM names the Kimün binary (advisory health and complexity).
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, readFileSync } from "node:fs";
import config from "../vitest.config.ts";
import { addedLines, complexFunctions, coverageDelta, introduced, patchCoverage, regressed } from "./quality-diff.mjs";

const source = "src";
const limit = 15;
const base = process.env.QUALITY_BASE;
const read = (file, root = ".") => JSON.parse(readFileSync(`${root}/${file}`, "utf8"));
const failures = [];

function scan(command, cwd = ".") {
  try {
    return JSON.parse(execFileSync(process.env.KM || "km", [command, source, "--format", "json"], {
      cwd, timeout: 10000, maxBuffer: 8 * 1024 * 1024,
    }));
  } catch {
    console.warn(`Kimün ${command} unavailable in ${cwd}`);
  }
}

function healthScore(cwd) {
  const report = scan("score", cwd);
  if (report?.files_analyzed && Number.isFinite(report.score)) return Math.round(report.score * 10) / 10;
}

function coverage(root = ".") {
  const { total } = read("coverage/coverage-summary.json", root);
  return Object.fromEntries(["lines", "statements", "functions", "branches"].map(metric => {
    const { covered, total: count } = total[metric];
    const pct = count ? Math.floor(covered * 10000 / count) / 100 : 100;
    const min = config.test.coverage.thresholds[metric];
    return [metric, { metric, covered, total: count, pct, min, status: pct < min ? "❌" : "✅" }];
  }));
}

function packageSize(root = ".") {
  try {
    const [pack] = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    return pack.size;
  } catch {
    console.warn(`Package size unavailable in ${root}`);
  }
}

const signed = value => (value > 0 ? "+" : "") + value;
const cell = value => String(value).replace(/[`|\r\n]/g, "_").slice(0, 200);

const head = coverage();
const prior = base ? coverage(base) : {};
const health = healthScore();
const oldHealth = base && healthScore(base);
const healthCell = health == null ? "Unavailable"
  : health.toFixed(1) + (Number.isFinite(oldHealth) ? ` (${signed(Math.round((health - oldHealth) * 10) / 10)})` : "");

let comparison = "— | —";
let missed = [];
if (base) {
  const ref = execFileSync("git", ["rev-parse", "HEAD"], { cwd: base, encoding: "utf8" }).trim();
  const changes = addedLines(execFileSync("git", ["-c", "core.quotePath=false", "diff", "--no-color",
    "--find-renames", "--unified=0", ref, "HEAD", "--", source], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
  const patch = patchCoverage(process.cwd(), source, changes, read("coverage/coverage-final.json"));
  const decreased = regressed(prior.lines, head.lines);
  if (decreased) failures.push(`Line coverage decreased (${prior.lines.covered}/${prior.lines.total} → ${head.lines.covered}/${head.lines.total}).`);
  if (!patch.passed) failures.push("Added-line coverage is below 80%.");
  missed = patch.missed;
  const added = patch.total
    ? `${(100 * patch.covered / patch.total).toFixed(1)}% (${patch.covered}/${patch.total}) ${patch.passed ? "✅" : "❌"}`
    : "—";
  comparison = `${prior.lines.pct}% ${decreased ? "❌" : ""}| ${added}`;
}

const { lines, functions, branches } = head;
const rows = [
  "## Code quality", "",
  "| Kimün / 100 (Δ vs base) | Lines | Functions | Δ functions (pp) | Branches | Δ branches (pp) | Line minimum | Base lines | Added lines |",
  "| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  `| ${healthCell} | ${lines.pct}% | ${functions.pct}% | ${coverageDelta(functions.pct, prior.functions?.pct)} | ${branches.pct}% | ${coverageDelta(branches.pct, prior.branches?.pct)} | ${lines.min}% ${lines.status} | ${comparison} |`,
];

const size = packageSize();
const oldSize = base && packageSize(base);
const sizeDelta = Number.isFinite(oldSize) && size ? ` (${signed(size - oldSize)} bytes vs base)` : "";
rows.push("", "### Advisory checks", "",
  "- Package tarball (npm pack, gzip) · " + (size ? `${(size / 1024).toFixed(1)} KiB${sizeDelta}` : "Unavailable"));

if (base) {
  rows.push("", "Pull requests need 80% coverage on added executable lines and no decrease in line coverage.");
  for (const failure of failures) rows.push(`- ❌ ${failure}`);
}

const files = scan("cycom");
const warnings = Array.isArray(files) ? complexFunctions(files, limit) : [];
const old = base && scan("cycom", base);
const newWarnings = Array.isArray(old) ? introduced(warnings, complexFunctions(old, limit)) : [];
if (newWarnings.length) rows.push("", `⚠️ **${newWarnings.length} new complexity warnings** listed first below.`);
rows.push("", "Health and complexity are advisory.", "",
  "<details>", `<summary>Cyclomatic complexity above ${limit} (${warnings.length})</summary>`, "");
if (!Array.isArray(files)) rows.push("Scan unavailable.", "");
if (warnings.length) rows.push("| Score | File and line | Function |", "| ---: | --- | --- |");
for (const fn of newWarnings) {
  console.warn(`::warning file=${fn.path},line=${fn.start_line}::New cyclomatic complexity above ${limit} (${fn.complexity})`);
}
warnings.sort((a, b) => Number(newWarnings.includes(b)) - Number(newWarnings.includes(a)) ||
  b.complexity - a.complexity || a.path.localeCompare(b.path));
for (const fn of warnings) {
  rows.push(`| ${newWarnings.includes(fn) ? "New " : ""}${fn.complexity} | \`${cell(fn.path)}:${fn.start_line}\` | \`${cell(fn.name)}\` |`);
}
rows.push("", "</details>", "", "<details>", "<summary>Detailed coverage</summary>", "",
  "| Metric | Covered | Coverage | Minimum |", "| --- | ---: | ---: | ---: |");
for (const m of Object.values(head)) rows.push(`| ${m.metric} | ${m.covered}/${m.total} | ${m.pct}% | ${m.min}% ${m.status} |`);
if (missed.length) {
  rows.push("", "Uncovered added lines (up to 50)", "");
  for (const line of missed.slice(0, 50)) rows.push(`- \`${cell(line)}\``);
}
rows.push("", "</details>");

const markdown = rows.join("\n");
console.log(markdown);
if (process.env.GITHUB_OUTPUT) {
  const delimiter = randomUUID();
  appendFileSync(process.env.GITHUB_OUTPUT, `report<<${delimiter}\n${markdown}\n${delimiter}\n`);
}
if (failures.length) {
  for (const failure of failures) console.error(failure);
  process.exitCode = 1;
}
