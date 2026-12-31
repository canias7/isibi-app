// The teams' parameters and limits one by one: missing, empty, a wrong kind, at the limit, one under, one over. What goes over is
// refused in words, never cut without a word. The real Worker (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";
import { newTeamId } from "../src/team-place.mjs";
import { SKILL_BODY_MAX, SKILL_DESC_KEPT } from "../src/coder-plugins.mjs";
import { team } from "../src/team-ledger.mjs";

const DAY = 86400000;
const run = (name, fn, o) => test(name, async () => { const w = world(o); try { await fn(w); } finally { w.end(); } });
const mails = (n, a = "m") => Array.from({ length: n }, (_, i) => a + i + "@x.test");
const FREE = { plans: false, free: "ana@shop.test" };

run("making a team: its name, its first people (20 at most), and each refusal in its own words", async (w) => {
  const ana = w.as("ana"), make = (b) => ana.post("/team", b);
  for (const name of [null, "", "   ", "\u200b", 7, {}, ["Shop"], true]) { const r = await make({ name }); assert.equal(r.status, 400, JSON.stringify(name)); assert.match(r.d.error, /name/); }
  const many = await make({ name: "Shop", emails: mails(21) }); assert.equal(many.status, 400); assert.match(many.d.error, /20/);
  const own = await make({ name: "Shop", emails: [ana.email] }); assert.equal(own.status, 400); assert.match(own.d.error, /your own/i);
  for (const emails of [["x"], [null], [""]]) assert.match((await make({ name: "Shop", emails })).d.error, /Check the email/);
  assert.equal((await make({ name: "Shop", kind: "gold" })).status, 400);
  const r = await make({ name: "x".repeat(60), emails: mails(20) }); assert.equal(r.status, 200); assert.equal(r.d.made.sent.length, 20); assert.equal(r.d.made.name.length, 60);
}, FREE);
run("one team to own or be in, and not one more; after leaving it, another", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), left = []; await w.team(ana, "A"); const no = await ana.post("/team", { name: "B" }); assert.equal(no.status, 409); assert.equal(no.d.why, "one"); assert.match(no.d.error, /already in a team/);
  for (let i = 0; i < 3; i++) {
    const id = newTeamId(), secret = "s".repeat(31) + "abc"[i], h = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("team-invite:" + secret))).toString("hex");
    await team(w.env, id, "make", { id, uid: "owner-of-" + i + "-------", email: "o@x.test", team: "T" + i, place: "p", free: true }); await team(w.env, id, "invite", { by: "owner-of-" + i + "-------", emails: [leo.email], kind: "standard", hashes: [h], ids: ["i"] });
    const join = () => leo.post("/team/join", { team: id, secret }); let r = await join(); assert.equal(r.status, i ? 409 : 200, i + JSON.stringify(r.d));
    if (i === 1) { assert.equal(r.d.why, "one"); assert.equal((await leo.post("/team/" + left[0] + "/leave")).status, 200); r = await join(); assert.equal(r.status, 200, "the same invite, once they have left"); } left.push(id);
  }
  assert.deepEqual((await leo.get("/team")).d.teams.map((x) => x.id), [left[1]]);
}, FREE);
run("a shared skill: every part at its limit is kept whole; one letter over is said, and nothing is cut", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id + "/skill", k = (o) => ({ name: "house-style", description: "When", body: "Do", ...o });
  for (const o of [{ name: "" }, { name: undefined }, { name: "!!!" }, { description: "" }, { description: "  " }, { body: "" }, { body: undefined }]) assert.equal((await ana.post(url, k(o))).status, 400, JSON.stringify(o));
  const max = await ana.post(url, k({ description: "d".repeat(SKILL_DESC_KEPT), body: "b".repeat(SKILL_BODY_MAX) })); assert.equal(max.status, 200); assert.equal(max.d.skills[0].description.length, SKILL_DESC_KEPT); assert.equal(max.d.skills[0].body.length, SKILL_BODY_MAX);
  const long = await ana.post(url, k({ description: "d".repeat(SKILL_DESC_KEPT + 1) })); assert.equal(long.status, 400); assert.match(long.d.error, /250/);
  const big = await ana.post(url, k({ body: "b".repeat(SKILL_BODY_MAX + 1) })); assert.equal(big.status, 400); assert.match(big.d.error, /20,000/);
  assert.equal((await ana.get("/team/" + t.id + "/shared")).d.skills[0].body.length, SKILL_BODY_MAX, "the one before is as it was");
}, FREE);
run("fifty shared of each and not one more; an address up to 500 letters, which can be switched off too", async (w) => {
  const ana = w.as("ana"), t = await w.team(ana), url = "/team/" + t.id, add = (name, at) => ana.post(url + "/connector", { name, url: at }), long = (n) => "https://x.test/" + "a".repeat(n - 15);
  for (const at of [undefined, "", "http://x.test/", "https://x.test/?key=1", "https://a:b@x.test/", "https://localhost/", "x", long(501)]) assert.equal((await add("One", at)).status, 400, String(at).slice(0, 40)); assert.equal((await add("", long(20))).status, 400);
  for (const n of [299, 309, 500]) { assert.equal((await add("L" + n, long(n))).status, 200); const r = await ana.post(url + "/part", { url: long(n), on: false }); assert.equal(r.status, 200, n + JSON.stringify(r.d)); assert.equal(r.d.apps.find((a) => a.url === long(n)).on, false); }
  for (let i = 3; i < 50; i++) assert.equal((await add("C" + i, "https://x.test/" + i)).status, 200);
  const no = await add("C50", "https://x.test/50"); assert.equal(no.status, 409); assert.match(no.d.error, /50/); assert.equal((await add("C49", "https://x.test/new")).status, 200, "one that is there can be changed");
  for (const b of [{}, { key: "voice" }, { key: "voice", on: "yes" }, { key: "x", on: true }, { url: "http://x.test", on: true }, { url: long(501), on: false }]) assert.equal((await ana.post(url + "/part", b)).status, 400, JSON.stringify(b).slice(0, 40));
}, FREE);
run("days, to the second: asking once a day, fourteen days of grace", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo); const ask = async () => (await leo.post(url + "/ask")).d.sent;
  assert.equal(await ask(), true); w.forward(DAY - 5000); assert.equal(await ask(), false); w.forward(5000); assert.equal(await ask(), true);
  w.forward(w.stripe.subs[0].p.end * 1000 - w.clock()); w.stripe.renew(false); const state = async () => (await ana.get(url + "?fresh=1")).d.state; assert.equal(await state(), "past_due"); w.forward(14 * DAY - 5000); assert.equal(await state(), "past_due"); w.forward(6000); assert.equal(await state(), "unpaid"); assert.equal((await ana.post(url + "/invite", { emails: ["x@x.test"], kind: "standard", pay: true })).d.why, "unpaid");
});
run("every action with nothing, or the wrong kind of thing, in it: refused or without effect, never a crash", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id; await w.join(t, ana, leo); const was = () => { const { log, setup, ...x } = structuredClone(w.env.TEAM.of(t.id)); return JSON.stringify(x); }, had = was();
  for (const k of ["invite", "resend", "uninvite", "remove", "seat", "hand", "clear", "wait", "perm", "connector", "skill", "part", "delete", "set", "agree", "nothing"]) for (const v of [undefined, null, 7, "x", "x".repeat(5000), [], {}, true]) {
    if (k === "seat" && v === undefined) continue; const r = await ana.post(url + "/" + k, { uid: v, id: v, emails: v, kind: v, name: k === "set" ? v || "" : v, url: v, key: v, mode: v, confirm: v, what: v, ver: v, more: k === "set" ? v : undefined });
    assert.ok(r.status < 500, k + " " + JSON.stringify(v)?.slice(0, 20) + " " + r.status); if (k === "set" && r.status === 200) await ana.post(url + "/set", { name: "Sunny Shop" });
  }
  assert.equal(was(), had);
  for (const raw of ["", "{", "null", "7", '"x"', "[]"]) { const r = await w.fetch(new Request("https://coder.test/api/coder/team", { method: "POST", headers: { authorization: "Bearer " + ana.token, "x-coder-proof": (await (await import("../src/coder-auth.mjs")).proofFor(w.env, "sid-ana")) }, body: raw })); assert.equal(r.status, 409, raw + ": no name is asked for before paying, and she has a team"); }
});
run("joined where everybody needs two-step sign-in: they are in, and the answer says what is still missing", async (w) => {
  const ana = w.as("ana"), leo = w.as("leo"), t = await w.team(ana), url = "/team/" + t.id, r = await ana.post(url + "/invite", { emails: [leo.email], kind: "standard", pay: true });
  w.env.TEAM.all.get(t.id).it.s.sec = { mfa: { on: true, also: false }, sso: {}, domains: [], events: [], resets: {} };
  const j = await leo.post("/team/join", { team: t.id, secret: r.d.sent[0].link.split(".").at(-1) }); assert.equal(j.status, 200, JSON.stringify(j.d)); assert.equal(j.d.team.stop, "mfa"); assert.equal(j.d.team.id, t.id);
  assert.equal((await leo.get("/projects", { team: t.id })).d.place, "mfa", "and the team is not open yet");
});
