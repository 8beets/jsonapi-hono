import assert from "node:assert/strict";
import test from "node:test";
import { coverageDelta, addedLines, complexFunctions, introduced, patchCoverage, regressed } from "./quality-diff.mjs";

test("diff ignores deletions and pure renames, and handles multiple hunks and files", () => {
  const changes = addedLines(`diff --git a/a b/b
rename from a
rename to b
diff --git a/src/a.ts b/src/a.ts
+++ b/src/a.ts
@@ -1 +1 @@
@@ -5,2 +4,0 @@
@@ -8,0 +7,2 @@
diff --git a/b b/b
+++ b/b
@@ -0,0 +1 @@`);
  assert.deepEqual([...changes.get("src/a.ts")], [1, 7, 8]);
  assert.deepEqual([...changes.get("b")], [1]);
  assert.equal(changes.size, 2);
});

test("80% passes, counting executable lines once, excluding comments and unchanged lines", () => {
  const changes = new Map([["src/a.ts", new Set([1, 2, 3, 4, 5, 6])]]);
  const data = {
    statementMap: [1, 1, 2, 3, 4, 5, 7].map(line => ({ start: { line } })),
    s: [0, 1, 1, 1, 1, 0, 0],
  };
  const measure = path => patchCoverage("/repo", path, changes, { "/repo/src/a.ts": data });
  assert.deepEqual(measure("src"), { covered: 4, total: 5, missed: ["src/a.ts:5"], passed: true });
  assert.equal(measure("test").passed, true);
  data.s[2] = 0;
  assert.equal(measure("src").passed, false);
});

test("the ratchet detects sub-rounding drops and accepts equal or improved ratios", () => {
  const base = { covered: 1, total: 2 };
  assert.ok(regressed(base, { covered: 50001, total: 100003 }));
  assert.ok(!regressed(base, { covered: 2, total: 4 }));
  assert.ok(!regressed(base, { covered: 3, total: 4 }));
});

test("complexity ignores line shifts, detects threshold crossings and counts duplicate names", () => {
  const scan = functions => complexFunctions([{ path: "a.ts", functions }], 15);
  const old = scan([{ name: "a", complexity: 16, start_line: 1 }, { name: "b", complexity: 15 }]);
  const head = scan([{ name: "a", complexity: 16, start_line: 2 }, { name: "a", complexity: 20 },
    { name: "b", complexity: 16 }]);
  assert.deepEqual(introduced(head, old), head.slice(1));
});

test("coverage changes compare displayed percentages with the base", () => {
  assert.equal(coverageDelta(50, 0), "+50.00");
  assert.equal(coverageDelta(80.11, 80.12), "-0.01");
  assert.equal(coverageDelta(80, 80), "0.00");
  assert.equal(coverageDelta(80, undefined), "—");
});
