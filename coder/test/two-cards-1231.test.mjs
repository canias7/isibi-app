// SEVERAL CARDS THAT WAIT AT ONCE (2026-12-31; src/coder-push.mjs keepNews): a chat's helpers can each ask. The newest one answered, the chat was taken
// for one that waits for nobody: its task on the Schedule page said "Running" while the first card stood there, and its run could not go on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bucketOf } from "./fixtures/mate-rig.mjs";
import { keepNews, readNews } from "../src/coder-push.mjs";

const C = "sched-abc-1", ask = (pid, type = "permission") => ({ type, pid }), ans = (pid) => ({ type: "permanswer", pid, choice: "yes" });
test("TC1 it waits until every card has its answer, in any order; one card is as before; the end of the job ends them all", async () => {
  const b = bucketOf(), step = async (...e) => { await keepNews(b, "u1", C, e, []); return (await readNews(b, "u1")).asks.includes(C); };
  assert.equal(await step(ask("a")), true); assert.equal(await step(ask("b", "question")), true); assert.equal(await step(ans("b")), true, "the first still waits"); assert.equal(await step(ans("b")), true); assert.equal(await step(ans("a")), false);
  assert.equal(await step(ask("a"), ask("b"), ask("c")), true); assert.equal(await step(ans("a")), true); assert.equal(await step(ans("c")), true); assert.equal(await step({ type: "error", text: "x" }), true); assert.equal(await step(ans("b")), false);
  assert.equal(await step(ask("a")), true); assert.equal(await step(ans("other")), true); assert.equal(await step(ans("a")), false); assert.equal(await step(ans("a")), false);
  assert.equal(await step(ask("a"), ask("b")), true); assert.equal(await step({ type: "done" }), false); assert.equal(await step(ask("c"), ask("c")), true); assert.equal(await step(ans("c")), false);
});
