// The team's seats and bill when people move at the same time, hand over or go. The real Worker, a pretend Stripe (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { CONFIRM_WORD } from "../src/coder-account-delete.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const part = (w, id, uid) => { const p = w.env.TEAM.of(id).people[uid]; return p.part.list.reduce((a, x) => a + x.ticks, 0); };
const turn = async (w, boss, url) => { w.forward(31 * DAY); w.stripe.renew(); return (await boss.get(url + "?fresh=1")).d; };

run("two seats made smaller for the same day both change, whoever joined first", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), mia = w.as("mia"), t = await w.team(ana), url = "/team/" + t.id;
  await w.join(t, ana, leo, { kind: "premium" }); w.forward(1000); await w.join(t, ana, mia, { kind: "premium" });
  await ana.post(url + "/seat", { uid: leo.id, kind: "standard" }); await ana.post(url + "/seat", { uid: mia.id, kind: "standard" });
  const v = await turn(w, ana, url), kind = (p) => v.people.find((x) => x.uid === p.id);
  assert.equal(kind(mia).kind, "standard"); assert.equal(kind(leo).kind, "standard"); assert.equal(kind(leo).next, undefined);
  assert.ok(part(w, t.id, leo.id) > 0, "and there is something to use");
});
run("handed to somebody whose seat was to get smaller: they keep it, and the next bill is for it", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id;
  await w.join(t, ana, leo, { kind: "premium" }); await w.join(t, ana, w.as("mia")); await ana.post(url + "/seat", { uid: leo.id, kind: "standard" }); assert.equal(w.stripe.bill(), 17500);
  assert.equal((await ana.post(url + "/hand", { uid: leo.id })).status, 200);
  assert.equal(w.stripe.bill(), 27500);
  await turn(w, leo, url); for (const p of [ana, leo]) assert.ok(part(w, t.id, p.id) > 0, p.name);
});
run("an account deleted: its seat stays, empty, till the admin takes it off", async (w) => {
  const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana); await w.join(t, ana, w.as("leo")); await w.join(t, ana, mia); assert.equal(w.stripe.bill(), 17500);
  assert.equal((await mia.post("/account/delete", { confirm: CONFIRM_WORD })).status, 200);
  assert.equal(w.stripe.bill(), 17500); assert.equal((await ana.get("/team/" + t.id)).d.seats.spare.standard, 1);
  assert.equal((await ana.post("/team/" + t.id + "/seats", { seats: { standard: 1, premium: 1 } })).status, 200); assert.equal(w.stripe.bill(), 15000);
});
run("three leaving in one moment: three empty seats, and the bill is the same", async (w) => {
  const ana = w.as("ana"), all = ["leo", "mia", "sam"].map((n) => w.as(n)), t = await w.team(ana), url = "/team/" + t.id;
  for (const p of all) await w.join(t, ana, p); assert.equal(w.stripe.bill(), 20000);
  const quick = w.stripe.fetch; w.stripe.fetch = async (u, i = {}) => { await new Promise((ok) => setTimeout(ok, i.method === "POST" ? 60 : 5)); return quick(u, i); }; // (as far away as the real one)
  const r = await Promise.all(all.map((p, n) => new Promise((ok) => setTimeout(ok, n * 15)).then(() => p.post(url + "/leave")))); assert.deepEqual(r.map((x) => x.status), [200, 200, 200]);
  assert.equal(w.stripe.bill(), 20000); assert.equal((await ana.get(url)).d.seats.spare.standard, 3); await turn(w, ana, url); assert.equal(w.stripe.charges.at(-1).amount, 20000);
});
run("somebody who had asked for more becomes the owner: no question to themselves is left waiting", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo, { kind: "premium" });
  await leo.post(url + "/ask"); assert.equal((await ana.get("/team")).d.teams[0].asks, 1);
  await ana.post(url + "/hand", { uid: leo.id });
  const x = (await leo.get("/team")).d.teams[0]; assert.equal(x.role, "owner"); assert.equal(x.asks || 0, 0);
  assert.equal((await leo.get(url)).d.people.find((p) => p.uid === leo.id).ask, 0);
});
