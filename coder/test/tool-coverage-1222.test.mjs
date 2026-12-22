// EVERY PARAMETER AND VALUE OF EVERY TOOL HAS A TEST CALL (2026-12-22). test/tool-coverage.json lists, for each tool, what the
// recorded calls of the free suites gave it (test/tool-coverage.mjs makes it; a name in a test's text doesn't count). This fails
// when a tool, a parameter, a value of a list, a yes/no or a limit is in a definition and not in that list. The way to make it
// pass: write the scenario, then record that suite again (the head of test/tool-coverage.mjs says how).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { toolDefs, facetsOf, facetsShown, wrongCalls } from "./tool-facets.mjs";
import { NO_TEST_CALL } from "./params-expected.mjs";

const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
const LIST = JSON.parse(read("./tool-coverage.json"));

test("every tool's every parameter, value and limit has a test call", async () => {
  const defs = await toolDefs(), missing = [], needless = [];
  assert.ok(defs.size > 80, defs.size + " tools found");
  for (const [n, forms] of defs) for (const x of new Set(forms.flatMap((p) => [...facetsOf(p)]))) {
    const has = !!(LIST[n] && LIST[n][x]), out = (NO_TEST_CALL[n] || []).includes("*") || (NO_TEST_CALL[n] || []).includes(x);
    if (!has && !out) missing.push(n + ": " + x);
    if (has && (NO_TEST_CALL[n] || []).includes(x)) needless.push(n + ": " + x);
  }
  assert.deepEqual(missing, [], "no test calls the tool with these: write one, then record its suite again (test/tool-coverage.mjs)");
  assert.deepEqual(needless, [], "these have a test call now: take them out of NO_TEST_CALL (test/params-expected.mjs)");
});

test("the list names suites that are there, and tools that are", async () => {
  const defs = await toolDefs(), by = new Set(Object.values(LIST).flatMap((t) => Object.values(t)));
  for (const b of by) assert.ok(existsSync(new URL("./" + b + ".mjs", import.meta.url)) || existsSync(new URL("../desktop/test/" + b + ".mjs", import.meta.url)), b + " is a test file");
  for (const n of Object.keys(LIST)) assert.ok(defs.has(n), n + " is a tool");
});

test("a new parameter, a new value and a new limit would each be asked for", () => {
  const p = { type: "object", properties: { mode: { type: "string", enum: ["a", "b"] }, n: { type: "integer", minimum: 1, maximum: 9 }, on: { type: "boolean" }, list: { type: "array", items: { type: "object", properties: { id: { type: "string" } }, required: ["id"] }, maxItems: 2 } }, required: ["mode"] };
  const want = [...facetsOf(p)];
  for (const x of ["mode", "mode (missing)", "mode=a", "mode=b", "mode (wrong type)", "n (minimum)", "n (over maximum)", "on=true", "on=false", "list (most)", "list[].id (missing)", "(unknown key)"]) assert.ok(want.includes(x), x);
  const got = facetsShown(p, { mode: "a", n: 9, on: false, list: [{ id: "x" }, {}] });
  for (const x of ["mode=a", "n (maximum)", "on=false", "list (most)", "list[].id", "list[].id (missing)"]) assert.ok(got.has(x), x);
  for (const x of ["mode=b", "n (minimum)", "on=true", "(unknown key)", "mode (missing)"]) assert.ok(!got.has(x), x);
  // (And the wrong calls made from it show every wrong facet.)
  const shown = new Set(wrongCalls([p], { mode: "a", list: [{ id: "x" }] }).flatMap((w) => [...facetsShown(p, w.args)]));
  assert.deepEqual(want.filter((x) => /missing|wrong type|under|over|few|many|another|unknown/.test(x) && !shown.has(x)), []);
});
