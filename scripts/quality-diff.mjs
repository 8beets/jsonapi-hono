import { relative } from "node:path";

// A zero-context diff lists only the new side of each change in its +range.
// Deletions have length zero. Pure renames have no hunks.
export function addedLines(diff) {
  const files = new Map();
  let lines;
  for (const line of diff.split("\n")) {
    if (line.startsWith("diff --git ")) lines = undefined;
    if (!lines && line.startsWith("+++ b/")) {
      lines = new Set();
      files.set(line.slice(6).replace(/\t$/, ""), lines);
    }
    const hunk = /^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk || !lines) continue;
    const start = Number(hunk[1]);
    const count = Number(hunk[2] ?? 1);
    for (let i = 0; i < count; i++) lines.add(start + i);
  }
  return files;
}

// Mirror Istanbul's line coverage: any hit on a statement starting on the line counts.
export function patchCoverage(root, path, changes, coverage) {
  let total = 0;
  const missed = [];
  for (const [file, data] of Object.entries(coverage)) {
    const name = relative(root, file);
    const added = changes.get(name);
    if (!added || !name.startsWith(path + "/")) continue;
    const lines = new Map();
    for (const [id, statement] of Object.entries(data.statementMap)) {
      const line = statement.start.line;
      if (added.has(line)) lines.set(line, lines.get(line) || data.s[id] > 0);
    }
    total += lines.size;
    for (const [line, hit] of lines) if (!hit) missed.push(`${name}:${line}`);
  }
  const covered = total - missed.length;
  return { covered, total, missed, passed: covered * 100 >= total * 80 };
}

export function regressed(base, head) {
  // Compare exact fractions, even when both displayed percentages round to the same value.
  return head.covered * base.total < base.covered * head.total;
}

export function complexFunctions(files, limit) {
  return files.flatMap(file => (file.functions ?? [])
    .filter(fn => fn.complexity > limit)
    .map(fn => ({ ...fn, path: file.path })));
}

// Match by file and name, ignoring line shifts and consuming each previous warning once.
export function introduced(current, previous) {
  const remaining = previous.slice();
  return current.filter(fn => {
    const index = remaining.findIndex(old => old.name === fn.name && old.path === fn.path);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
}

export function coverageDelta(current, previous) {
  if (!Number.isFinite(previous)) return "—";
  const delta = Math.round(current * 100) - Math.round(previous * 100);
  return (delta > 0 ? "+" : "") + (delta / 100).toFixed(2);
}
