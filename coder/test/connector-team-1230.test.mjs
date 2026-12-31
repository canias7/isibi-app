// A TEAM'S CONNECTORS WHEN SOMETHING ABOUT THE TEAM CHANGES (2026-12-30): brought back, somebody invited again, removed in the middle of a
// sign-in, the same account in two places, an app the admin turned off, and a sign-in that comes back in another tab. The real Worker's code and
// the real page, with pretend services (fixtures/team-apps.mjs). No network, no AI call.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { world } from "./team-fakes.mjs";
import { member } from "./plan-fakes.mjs";
import { apps } from "./fixtures/team-apps.mjs";
import { d1 } from "./fixtures/d1.mjs";
import * as K from "./team-page-kit.mjs";
import * as M from "../src/coder-mcp.mjs";
import * as W from "../src/gloopy-watches.mjs";
import * as S from "../src/gloopy-schedules.mjs";
import * as C from "../src/coder-schedules.mjs";
import * as DB from "../src/alerts-db.mjs";
import { liveFor } from "../src/mate-live.mjs";
import { proofFor } from "../src/coder-auth.mjs";

const HOME = "https://gofarther.test", N = "https://mcp.notion.com/mcp", L = "https://mcp.linear.app/mcp", G = "https://mcp.gmail.example/mcp", more = { APP_ORIGIN: HOME, CODER_PUBLIC_URL: HOME };
const soon = () => new Promise((r) => setTimeout(r, 60));
async function team(t, extra = {}) {
  const w = world({ mail: true, more: { ...more, ...extra } }), A = apps(w), ana = w.as("ana"), mia = w.as("mia"), tm = await w.team(ana), T = "/team/" + tm.id, p = (await w.join(tm, ana, mia)).place;
  await member(w.env, mia.id, "active", w.clock()); // (a plan of their own too: without one nothing can be connected in Personal)
  const agree = async () => mia.post(T + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer }); await agree(); t.after(() => { A.end(); w.end(); });
  const list = async (who, at, side = "") => (await who.get("/connectors" + side, { team: at })).d.connectors.map((c) => c.name + ":" + c.status);
  return { w, A, B: w.bucket, ana, mia, id: tm.id, T, P: p, agree, list };
}

for (const how of ["the team is brought back", "invited again"]) test("CT1 what runs by itself, after " + how + ": what it says is what happens", async (t) => {
  const x = await team(t, { ALERTS_DB: d1() }), { w, B, P } = x, now = w.clock(), a = { on: ["changed"], again: true, minutes: 60, next: now + 60e3, until: now + 90 * 864e5, at: now, task: "say", chat: "gloopy" };
  await DB.moveIn(w.env, "mates", P, "mia@shop.test", { alerts: [{ ...a, id: "wpage000001", name: "Price", kind: "page", url: "https://shop.example/" }, { ...a, id: "wgit0000001", name: "PRs", kind: "github", repo: "o/r", on: ["pr_opened"], minutes: 0 }] }, W.whereMates, now);
  await S.changeSchedules(B, P, "mia@shop.test", (d) => { d.items.push({ id: "sdaily001", name: "Morning", task: "Read Notion", every: "day", time: "08:00", tz: "UTC", hours: 24, anchor: now, next: now + 3600e3, at: now }); return true; });
  await C.writeTriggers(B, P, "mia@shop.test", { back: true, items: [{ id: "trig_abc123456789", name: "Nightly", prompt: "Do it", cron: "0 3 * * *", tz: "UTC", enabled: true, next: now + 3600e3, at: now, repo: "" }], day: "", runs: 0 });
  const due = () => w.env.ALERTS_DB.sql.prepare("SELECT id FROM alerts WHERE next IS NOT NULL").all().length, gh = () => w.env.ALERTS_DB.sql.prepare("SELECT id FROM gh_alerts").all().length, files = () => [...B.keys("coder/gloopy-due/"), ...B.keys("coder/trigger-due/")].length;
  const on = async () => [...(await S.readSchedules(B, P)).items.map((i) => i.paused !== true), ...(await C.readTriggers(B, P)).items.map((i) => i.enabled), ...(await W.readWatches(w.env, P)).map((i) => i.paused !== true && !i.ended)];
  const before = [due(), gh(), files()];
  if (how === "invited again") { await x.ana.post(x.T + "/remove", { uid: x.mia.id }); assert.equal(files(), 0); w.forward(6e4); await w.join({ id: x.id }, x.ana, x.mia); await x.agree(); assert.deepEqual(await on(), [false, false, false, false]); assert.equal(gh(), before[1], "GitHub's alerts can be turned on again"); }
  else { assert.equal((await x.ana.post(x.T + "/delete", { confirm: "Sunny Shop" })).status, 200); assert.equal(files(), 0); w.forward(6e4); assert.equal((await x.ana.post(x.T + "/undo")).status, 200); assert.deepEqual(await on(), [true, true, true, true]); assert.deepEqual([due(), gh(), files()], before); }
});

test("CT2 removed while the sign-in is finishing: nothing is connected, and it is cancelled at the service", async (t) => {
  const x = await team(t), r = await x.mia.post("/connectors", { name: "Notion", url: N }, { team: x.id }); x.A.hooks.granted = () => x.ana.post(x.T + "/remove", { uid: x.mia.id });
  const f = await x.A.finish(r); assert.match(f.to, /connector=failed/); assert.deepEqual(x.A.alive(), []); await x.w.join({ id: x.id }, x.ana, x.mia); await x.agree(); assert.deepEqual(await x.list(x.mia, x.id), ["Notion:auth"]);
});

test("CT2b removed while the sign-in is finishing, with the same account in Personal: Personal's stays signed in", async (t) => {
  const x = await team(t); x.A.google = true; const mine = await x.A.connect(x.mia, "", "Gmail", G), works = async () => !(await M.callTool(x.w.env, x.B, x.mia.id, mine.id, "search", {}, {})).isError;
  const r = await x.mia.post("/connectors", { name: "Gmail", url: G }, { team: x.id }); x.A.hooks.granted = () => x.ana.post(x.T + "/remove", { uid: x.mia.id });
  assert.match((await x.A.finish(r)).to, /connector=failed/); await soon(); assert.equal(await works(), true, "after they were removed");
  await x.w.join({ id: x.id }, x.ana, x.mia); await x.agree(); const c = (await x.mia.get("/connectors", { team: x.id })).d.connectors[0], r2 = await x.mia.post("/connectors/" + c.id, {}, { team: x.id }); x.A.hooks.granted = () => x.mia.call("DELETE", "/connectors/" + c.id, undefined, { team: x.id });
  assert.match((await x.A.finish({ d: { signIn: r2.d.signIn, connector: { id: c.id } } })).to, /connector=failed/); await soon(); assert.equal(await works(), true, "after it was disconnected in the team");
});

test("CT3 disconnected while the sign-in is renewed: the tool isn't asked, and the new sign-in is cancelled", async (t) => {
  const x = await team(t); x.A.ttl = 1; const c = await x.A.connect(x.mia, x.id, "Notion", N); x.A.ttl = 3600; x.A.calls.length = 0; x.A.hooks.granted = () => x.mia.call("DELETE", "/connectors/" + c.id, undefined, { team: x.id });
  const r = await M.callTool(x.w.env, x.B, x.P, c.id, "search", {}, {}); await soon(); assert.equal(r.isError, true); assert.equal(x.A.calls.length, 0); assert.deepEqual(x.A.alive(), []);
});

test("CT4 the same account in Personal and in the team: letting go of one leaves the other signed in; a deleted account ends both", async (t) => {
  const x = await team(t); x.A.google = true; const mine = await x.A.connect(x.mia, "", "Gmail", G), ours = await x.A.connect(x.mia, x.id, "Gmail", G), works = async (uid, id) => !(await M.callTool(x.w.env, x.B, uid, id, "search", {}, {})).isError;
  assert.equal(await works(x.P, ours.id), true); await x.mia.post(x.T + "/leave", {}); await soon(); assert.equal(await works(x.mia.id, mine.id), true, "Personal goes on after they left the team");
  await x.w.join({ id: x.id }, x.ana, x.mia); await x.agree(); const o2 = await x.A.finish(await x.mia.post("/connectors/" + ours.id, {}, { team: x.id }).then((r) => ({ d: { signIn: r.d.signIn, connector: { id: ours.id } } })));
  assert.match(o2.to, /connector=connected/); await x.mia.call("DELETE", "/connectors/" + mine.id); await soon(); assert.equal(await works(x.P, ours.id), true, "the team's goes on after Personal's was disconnected");
  await x.A.connect(x.mia, "", "Gmail", G); assert.equal((await x.mia.post("/account/delete", { confirm: "DELETE" })).status, 200); await soon(); assert.deepEqual(x.A.alive(), []);
});

test("CT5 an app the admin turned off is said so everywhere, and what is shared can be connected and is listed once", async (t) => {
  const x = await team(t), c = await x.A.connect(x.mia, x.id, "Notion", N, { side: "mates" }), PG = "pabcdefghij"; await x.A.connect(x.mia, x.id, "Notion", N);
  await x.B.put("coder/" + x.P + "/gloopy/live/" + PG + ".json", JSON.stringify({ values: [], buttons: [{ id: "s", name: "Send", plugin: c.id, tool: "send", input: { to: "Bo" } }], now: {} }));
  const window = async () => (await liveFor(x.B, x.P, PG, async () => ({ items: [] }))).buttons[0]; assert.match((await window()).what, /^Uses Notion/);
  await x.ana.post(x.T + "/part", { url: N, on: false }); assert.equal((await window()).gone, "Its app is turned off by your team’s admin.");
  const seen = await x.mia.post("/connectors/" + c.id + "/state?for=mates", { seen: true }, { team: x.id }), perm = await x.mia.post("/connectors/" + c.id + "/perms?for=mates", { tool: "search", perm: "allow" }, { team: x.id });
  for (const r of [seen, perm]) assert.equal(r.d.connector.status, "disabled", JSON.stringify(r.d).slice(0, 200));
  assert.match((await M.callTool(x.w.env, x.B, x.P, c.id, "search", {}, { side: "mates" })).text, /switched off by the team's admin/);
  for (const url of ["https://10.0.0.5/mcp", "https://localhost/mcp"]) { const r = await x.ana.post(x.T + "/connector", { name: "Inside", url }); assert.equal(r.status, 400); assert.match(r.d.error, /private network|address/); }
  await x.ana.post(x.T + "/connector", { name: "Our Linear", url: "https://mcp.linear.app/sse" }); const cat = (await x.mia.get("/connectors", { team: x.id })).d.catalog.filter((k) => /linear/i.test(k.url)); assert.deepEqual(cat.map((k) => k.name), ["Our Linear"]);
});

// ── BACK FROM A SIGN-IN, in the real page ──
after(() => K.done());
test("CT6 a sign-in that comes back in another tab opens where it was begun; somebody else's says nothing", async (t) => {
  const x = await K.shop({ more }), A = apps(x.w), T = x.t.id; await x.agree("mia"); await member(x.w.env, x.mia.id, "active", x.w.clock()); t.after(() => { A.end(); x.w.end(); });
  const back = async () => { const u = new URL((await A.connect(x.mia, T, "Notion", N)).to); return HOME + "/" + u.search; }, to = await back();
  const a = await K.open(x.w, x.mia, { at: "/" }), on = (p) => p.evaluate(() => (window.Auth.team() || "") + "|" + (document.body.innerText.match(/Signed in: the connector is ready/) || [""])[0]);
  // (A new tab, whose last place was Personal.)
  const n = await a.ctx.newPage(); await n.goto(to); await n.waitForSelector(".mcx-row[data-row]"); assert.equal(await on(n), T + "|Signed in: the connector is ready"); assert.match(await n.innerText("body"), /Notion/);
  assert.equal(await a.p.evaluate(() => window.Auth.team()), "", "the other tab stays in Personal");
  // (A card's sign-in begun in the team's chat isn't what a Personal one's return is.)
  await a.p.evaluate((uid) => localStorage.setItem("gf_signin_chat", JSON.stringify({ chat: "cteamchat01", mates: false, state: "s", of: uid, at: Date.now() })), x.at.mia.place || x.at.mia);
  const mine = new URL((await A.connect(x.mia, "", "Linear", L)).to), m = await a.ctx.newPage(); await m.goto(HOME + "/" + mine.search); await m.waitForSelector(".mcx-row[data-row]"); assert.equal(await on(m), "|Signed in: the connector is ready"); await a.ctx.close();
  // (Somebody else signed in on this browser meanwhile, in the same team or not.)
  for (const who of [x.sam, x.w.as("eve")]) {
    const e = await K.open(x.w, who, { at: "/" }), p = await e.ctx.newPage(); await p.goto(to); await p.waitForFunction(() => !location.search); await p.waitForTimeout(800); assert.equal(await on(p), "|", who.name); await e.ctx.close();
  }
});

test("CT7 one's own sign-in can be ended in a team that isn't paid for, and before agreeing; nothing else can be written there", async (t) => {
  for (const how of ["unpaid", "agree"]) {
    const x = await team(t, { GITHUB_APP_CLIENT_ID: "x", GITHUB_APP_CLIENT_SECRET: "x" }), { w, A } = x, leo = w.as("leo"), who = how === "agree" ? x.ana : x.mia, o = { team: x.id }; await w.join({ id: x.id }, x.ana, leo, { kind: "premium" });
    const c = await A.connect(who, x.id, "Notion", N), m = await A.connect(who, x.id, "Notion", N, { side: "mates", as: "shop@x.com" }), place = (await who.get("/team")).d.teams[0].place; await w.bucket.put("coder/" + place + "/github.json", JSON.stringify({ login: "gh", at: 1 }));
    if (how === "unpaid") { w.stripe.renew(false); w.forward(40 * 864e5); for (let i = 0; i < 3; i++) await x.ana.get("/team?paid=1"); } else await x.ana.post(x.T + "/hand", { uid: leo.id });
    for (const [method, path, body] of [["POST", "/connectors", { name: "L", url: L }], ["POST", "/connectors/" + c.id, {}], ["POST", "/connectors/" + c.id + "/state", { disabled: true }], ["DELETE", "/connectors"], ["DELETE", "/connectors/" + c.id + "/state"], ["POST", "/github/connect", {}]]) { const r = await who.call(method, path, body, o); assert.equal(r.status, 403, how + " " + method + " " + path); assert.equal(r.d.place, how); }
    assert.equal(A.alive().length, 2); const seat = await who.call("DELETE", "/connectors/" + c.id, undefined, { ...o, headers: { "x-coder-seat": x.mia.id } }); assert.equal(seat.status, 403, "never from somebody's opened seat");
    for (const p of ["/connectors/" + c.id, "/connectors/" + m.id + "?for=mates"]) assert.equal((await who.call("DELETE", p, undefined, o)).status, 200, how + " " + p);
    assert.equal((await who.post("/github/disconnect", {}, o)).status, 200); assert.equal((w.bucket.json("coder/" + place + "/github.json") || {}).login, undefined); assert.deepEqual(A.alive(), []); assert.deepEqual(await x.list(who, x.id), []);
    A.end(); w.end();
  }
});

test("CT8 an address the team shares already isn't shared twice, however it is written: it says which one is there", async (t) => {
  const x = await team(t), share = (name, url) => x.ana.post(x.T + "/connector", { name, url });
  assert.equal((await share("Our Linear", L)).status, 200);
  for (const url of [L, L + "/", "https://mcp.linear.app/sse", "https://MCP.linear.app/mcp"]) { const r = await share("Linear 2", url); assert.equal(r.status, 409, url); assert.equal(r.d.error, "Your team shares that address already, as “Our Linear”."); }
  await x.ana.post(x.T + "/connector", { name: "Our Linear", on: false }); assert.equal((await share("Linear 2", L)).d.error, "Your team shares that address already, as “Our Linear”. It is switched off: switch it on instead.");
  const two = await Promise.all([share("Notion A", N), share("Notion B", N)]); assert.deepEqual(two.map((r) => r.status).sort(), [200, 409], "two at the same moment"); assert.equal((await share("Our Linear", L)).status, 200, "the same one again is that one");
  const shared = x.B.json("coder/teams/" + x.id + ".json").connectors; assert.equal(shared.length, 2);
});

test("CT9 another app shared under a name the team has already is not put in that one's place: it says so, and the one there stays", async (t) => {
  const x = await team(t), share = (name, url) => x.ana.post(x.T + "/connector", { name, url, add: true }), list = () => x.B.json("coder/teams/" + x.id + ".json").connectors.map((c) => [c.name, c.url]);
  assert.equal((await share("Stock", L)).status, 200);
  for (const name of ["Stock", "stock"]) { const r = await share(name, N); assert.equal(r.status, 409); assert.equal(r.d.error, "Your team already has a connector called “Stock”. Give this one another name."); }
  assert.deepEqual(list(), [["Stock", L]]); assert.equal((await share("Stock", L)).status, 200, "the same one again is that one"); assert.equal((await share("Stock 2", N)).status, 200); assert.equal(list().length, 2);
  assert.match(readFileSync(new URL("../public/team-pages.js", import.meta.url), "utf8"), /url: st\.url, add: true/, "the team's page says that it is a new one");
});
