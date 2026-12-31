// A PACK IN A TEAM IS USED ONCE (2026-12-31): somebody given more for this month who then takes another seat, or goes and comes back, has what is left in that seat and what is left
// of the pack. The sums are the prices' own, in dollars of AI: two thirds of $20 and of $100 for the seats, two thirds of $50 for the pack.
import test from "node:test";
import assert from "node:assert/strict";
import { account } from "../src/plan-ledger.mjs";
import { world } from "./team-fakes.mjs";

const USD = 1e10, near = (a, b, what) => assert.ok(Math.abs(a - b) < 1.6, what + ": " + a + ", and not " + b);
/** As much AI as there is for them, a dollar at a time, or `usd`. → how much */
const use = async (w, id, usd = 500) => { let n = 0; for (; n < usd; n++) { const c = "c" + Math.random(), r = await account(w.env, id, "open", { id: c, est: USD / 100, by: id }); if (!r.ok) break; await account(w.env, id, "close", { id: c, ticks: USD }); } return n; };
const shop = async (fn) => {
  const w = world(); try {
    const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana, "Shop", { seats: { standard: 1, premium: 2 } }), at = "/team/" + t.id, L = await w.join(t, ana, leo);
    await ana.post(at + "/set", { more: { on: true, cap: 20000, each: 20000 } }); w.stripe.pay((await ana.post(at + "/checkout", { kind: "pack", uid: leo.id, cents: 5000 })).d.url); await ana.get(at + "?fresh=1");
    const back = async () => { assert.equal((await leo.post(at + "/leave", {})).status, 200); assert.equal((await w.join(t, ana, leo)).place, L.place); }, to = async (kind) => assert.equal((await ana.post(at + "/seat", { uid: leo.id, kind })).status, 200), said = async () => (await leo.get("/plan", { team: t.id })).d.month.used;
    await fn({ w, L, back, to, said });
  } finally { w.end(); }
};

test("all used, and then gone and back in the same seat: nothing is left", () => shop(async ({ w, L, back, said }) => {
  near(await use(w, L.place), 13.33 + 33.35, "the seat and the pack"); for (let i = 0; i < 3; i++) { await back(); assert.equal(await use(w, L.place), 0, "back, time " + (i + 1)); assert.equal(await said(), 100); }
}));
test("all used, and then an empty bigger seat, and the smaller one again: the bigger seat's use once, and nothing more", () => shop(async ({ w, L, to }) => {
  await use(w, L.place); await to("premium"); near(await use(w, L.place), 66.67, "the bigger seat"); await to("standard"); assert.equal(await use(w, L.place), 0); await to("premium"); assert.equal(await use(w, L.place), 0);
}));
test("a part of the pack used: the rest of it is there after going and coming back, and in another seat", () => shop(async ({ w, L, back, to, said }) => {
  assert.equal(await use(w, L.place, 30), 30); await back(); assert.equal(await said(), Math.floor((30 / (13.33 + 33.35)) * 100)); await to("premium"); near(await use(w, L.place), 66.67 + 13.33 + 33.35 - 30, "the bigger seat and the rest of the pack");
}));
test("none of the pack used, a part of the seat: both go on", () => shop(async ({ w, L, back }) => {
  assert.equal(await use(w, L.place, 5), 5); await back(); near(await use(w, L.place), 13.33 + 33.35 - 5, "the rest");
}));
