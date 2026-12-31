// WHAT RANDOM LIVES OF ACCOUNTS AND TEAMS FOUND (2026-12-31): two years of buying, changing, cancelling, declined cards, money given back and
// disputes, played against the rules. Each case here is one that ended differently from what the person had paid for.
import test from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";

const run = (name, fn, more = {}) => test(name, async () => { const w = world({ more: { CODER_PLANS_ALL: "on", STRIPE_MANAGED: "off", ...more } }); try { await fn(w); } finally { w.end(); } });
const plan = async (p) => (await p.get("/plan?fresh=1")).d;
const buy = async (w, p, what = { plan: "pro", every: "month" }) => { const r = await p.post("/plan/checkout", { kind: "plan", ...what }); assert.equal(r.status, 200, JSON.stringify(r.d)); const c = w.stripe.pay(r.d.url); assert.ok(c); assert.equal((await plan(p)).state, "active"); return c; };
const over = (w) => { const s = w.stripe.subs.at(-1); w.forward(s.p.end * 1000 - w.clock() + 1000); };

run("a dispute about a plan that is over doesn't pause the next one", async (w) => {
  const ana = w.as("ana"), c = await buy(w, ana);
  w.stripe.fight(c, "needs_response"); assert.equal((await plan(ana)).state, "disputed");
  assert.equal((await ana.post("/plan/checkout", { kind: "plan", plan: "pro", every: "month" })).status, 409, "nothing is sold while the plan itself is disputed");
  assert.equal((await ana.post("/plan/cancel")).status, 200); over(w); w.stripe.renew();
  assert.equal((await plan(ana)).state, "ended");
  await buy(w, ana, { plan: "max", every: "month" });
  // (The bank says at last what became of the old payment: nothing of the new plan.)
  for (const how of ["lost", "won"]) { w.stripe.fight(c, how); assert.equal((await plan(ana)).state, "active", how); }
  // (Its own payment disputed pauses it, also one of an earlier month.)
  const own = w.stripe.charges.at(-1); over(w); w.stripe.renew(); w.stripe.fight(own, "needs_response"); assert.equal((await plan(ana)).state, "disputed");
});
run("the same for a team", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, state = async () => (await ana.get(url + "?fresh=1")).d.state, c = w.stripe.charges[0];
  w.stripe.fight(c, "needs_response"); assert.equal(await state(), "stopped");
  assert.equal((await ana.post(url + "/cancel")).status, 200); over(w); w.stripe.renew(); assert.equal(await state(), "ended");
  const r = await ana.post(url + "/checkout", { kind: "team", every: "month" }); assert.equal(r.status, 200, JSON.stringify(r.d)); assert.ok(w.stripe.pay(r.d.url));
  assert.equal(await state(), "active");
  w.stripe.fight(w.stripe.charges.at(-1), "needs_response"); assert.equal(await state(), "stopped");
});
