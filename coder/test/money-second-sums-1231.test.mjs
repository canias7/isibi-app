// MONEY, BY A SECOND SET OF SUMS (2026-12-31): made-up lives of one person's plan and of a team, a few of the thousands that were played when the billing was
// checked again. After every step what was charged, what may be used and what the pages say is compared with books of their own (the two fixtures), which use none
// of the app's functions. A life that stops says its seed: `LOG=1 node test/fixtures/money-own-life.mjs <seed> 1 <steps>` plays it again, each step in words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { life as own } from "./fixtures/money-own-life.mjs";
import { life as team } from "./fixtures/money-team-life.mjs";

const quiet = async (fn) => { const log = console.log, said = []; console.log = (...x) => said.push(x.join(" ")); try { return [await fn(), said]; } finally { console.log = log; } };
for (const from of [41, 61]) test("ten lives of a person's plan, from seed " + from, async () => {
  for (let seed = from; seed < from + 10; seed++) { const stats = {}; await quiet(() => own(seed, 100, { stats })); assert.ok(stats.compared > 20, "seed " + seed); }
});
for (const from of [41, 51]) test("ten lives of a team, from seed " + from, async () => {
  for (let seed = from; seed < from + 10; seed++) { const [ok, said] = await quiet(() => team(seed, 70, {})); assert.ok(ok, said.filter((l) => !/^plan|^billing|^team/.test(l)).join("\n")); }
});
