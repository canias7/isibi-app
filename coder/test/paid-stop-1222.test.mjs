// THE HARD STOP OF THE PAID TEST RUNS (test/paid-stop.mjs): looked at before every model call, so a run never passes its cap.
// No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { paidStop, scenariosOf } from "./paid-stop.mjs";

test("PS1222-1 the cap is $1.20 at most; usd=… lowers it and never raises it", () => {
  assert.equal(paidStop({ max: "5" }).limit, 1.2);
  assert.equal(paidStop({ max: "0.9" }).limit, 0.9);
  assert.equal(paidStop({ only: ["messages", "usd=0.6"] }).limit, 0.6);
  assert.equal(paidStop({ only: ["usd=9"] }).limit, 1.2);
  assert.deepEqual(scenariosOf(["messages", "usd=0.6"]), ["messages"]);
});
test("PS1222-2 a call that could pass the cap is never made, the calls on their way counted; after that none is", () => {
  const s = paidStop({ only: ["usd=0.3"] });
  let made = 0;
  for (let i = 0; i < 50; i++) { const no = s.before(); if (no) { assert.equal(no.status, 400); break; } made++; s.after({ cost_in_usd_ticks: 0.04 * 1e10 }); }
  assert.ok(made >= 5 && made <= 7, String(made));
  assert.ok(s.spent <= 0.3);
  assert.ok(s.over && s.full() && s.before());
  const p = paidStop({ only: ["usd=0.3"] });
  let flying = 0;
  while (!p.before()) flying++;
  assert.ok(flying * 0.04 <= 0.3, flying + " calls at once");
});
test("PS1222-3 a call with no price is counted high from its tokens; one cut off at the dearest call's price", () => {
  const s = paidStop({});
  s.before(); assert.ok(s.after({ input_tokens: 20000, output_tokens: 1000 }) >= 0.07 * 1e10);
  s.before(); s.after(null);
  assert.equal(s.unseen, s.dearest);
  assert.match(s.line(), /cut-off calls counted at \$0\.0\d+ more/);
});
