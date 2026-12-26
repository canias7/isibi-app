// A team whose customer was deleted at the payment service (with it go its subscriptions): it can be paid for again and deleted, and
// it doesn't go on as if it were paid. The real Worker and a pretend Stripe (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { world } from "./team-fakes.mjs";
import { eraseDue } from "../src/team-routes.mjs";

const DAY = 86400000, HOOK = "whsec_hunt3";
/** As Stripe does it. `lists`: its lists still answer for that customer, or know nothing of it. */
function forget(w, lists) {
  const c = Object.values(w.stripe.customers).find((x) => x.metadata.team && !x.deleted); w.stripe.customers[c.id] = { id: c.id, object: "customer", deleted: true };
  for (const s of w.stripe.subs) if (s.customer === c.id) s.status = "canceled"; for (const s of w.stripe.sessions) if (s.customer === c.id && s.status === "open") s.status = "expired";
  const quick = w.stripe.fetch, gone = () => Response.json({ error: { code: "resource_missing" } }, { status: 404 });
  w.stripe.fetch = async (url, init = {}) => { const u = new URL(url), m = init.method || "GET"; return (m === "POST" && new URLSearchParams(String(init.body || "")).get("customer") === c.id) || (!lists && m === "GET" && u.searchParams.get("customer") === c.id) || (m === "POST" && w.stripe.subs.some((s) => s.customer === c.id && u.pathname.endsWith("/subscriptions/" + s.id))) ? gone() : quick(url, init); };
  return c.id;
}
const run = (name, fn) => { for (const lists of [true, false]) test(name + (lists ? "" : " (nothing listed for it)"), async () => { const w = world({ more: { STRIPE_WEBHOOK_SECRET: HOOK } }), was = globalThis.fetch; globalThis.fetch = (u, i) => (String((u && u.url) || u).startsWith("https://api.stripe.com/") ? w.stripe.fetch(String(u), i) : was(u, i)); try { await fn(w, lists); } finally { globalThis.fetch = was; w.end(); } }); };

run("the team is paid for again, with a new customer", async (w, lists) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo); const old = forget(w, lists);
  assert.equal((await ana.get(url + "?fresh=1")).d.state, "ended"); const r = await ana.post(url + "/checkout", { kind: "team", every: "month" }); assert.equal(r.status, 200, JSON.stringify(r.d));
  const s = w.stripe.sessions.at(-1); assert.notEqual(s.customer, old); w.stripe.pay(s.url); assert.equal((await ana.get(url + "?fresh=1")).d.state, "active"); assert.equal(w.stripe.bill(), 15000); assert.equal((await leo.get(url)).d.works, true);
  assert.equal(Object.values(w.stripe.customers).filter((c) => c.metadata && c.metadata.team).length, 1, "one new customer");
});
run("the team can be deleted, and is erased when its days are over", async (w, lists) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id; forget(w, lists);
  const r = await ana.post(url + "/delete", { confirm: "Sunny Shop" }); assert.equal(r.status, 200, JSON.stringify(r.d)); w.forward(14 * DAY + 1000); for (let i = 0; i < 4; i++) await eraseDue(w.env); assert.deepEqual(w.bucket.keys("coder/team-erase/"), [], "nothing is left to erase"); assert.equal((await ana.post(url + "/undo")).status, 404);
});
run("the news of it ends the team's membership; the same news about another customer does nothing", async (w, lists) => {
  const ana = w.as("ana"), t = await w.team(ana), id = forget(w, lists), news = async (customer) => { const at = Math.floor(w.clock() / 1000), body = JSON.stringify({ id: "evt_" + customer, type: "customer.deleted", data: { object: { id: customer, object: "customer", metadata: { team: t.id } } } }); return (await w.fetch(new Request("https://coder.test/api/coder/plan/webhook", { method: "POST", body, headers: { "stripe-signature": "t=" + at + ",v1=" + createHmac("sha256", HOOK).update(at + "." + body).digest("hex") } }))).status; };
  const state = () => w.env.TEAM.of(t.id).bill.sub.status; w.stripe.customers.cus_other = { id: "cus_other", object: "customer", deleted: true };
  assert.equal(await news("cus_other"), 200); assert.equal(state(), "active"); assert.equal(await news(id), 200); assert.equal(state(), "ended");
});
