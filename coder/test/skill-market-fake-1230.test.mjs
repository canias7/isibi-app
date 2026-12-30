// THE MADE-UP SERVER THE PAGE IS BUILT AGAINST (2026-12-30, fixtures/mate-skills-fake.mjs with `send`) gives what the real one gives: the same addresses, the
// same parts in every answer, the same answers to the same mistakes. In memory; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mateSkills } from "./fixtures/mate-skills-fake.mjs";
import { person, shaky } from "./fixtures/mate-skill-kit.mjs";
import { decide, readItem } from "../src/skill-market.mjs";
const FORM = { name: "Trip planner", about: "Plans a trip.", category: "travel", by: "Ana Silva", mine: true }, ANA = "11111111-1111-4111-8111-111111111111", BEN = "22222222-2222-4222-8222-222222222222";
const keys = (o) => Object.keys(o).filter((k) => k !== "status").sort();
/** The fake with the same call as the kit's person. */
function fake(o) { const g = mateSkills({ send: true, ...o }), call = async (m, p, body) => { const r = await g.api(m + " /mate-skills" + p, body, new URL("https://x.example/mate-skills" + p)); return Array.isArray(r) ? { status: r[0], ...r[1] } : { status: 200, ...r }; }; return { g, call }; }

test("without `send` it is as it was: nothing of all this", async () => {
  const f = fake({ send: false }), l = await f.call("GET", ""); assert.deepEqual(keys(l), ["market", "ok", "skills", "upload"]); assert.ok(l.skills.every((s) => !("sent" in s)) && l.market.every((m) => !("category" in m))); assert.equal((await f.call("GET", "/s1/check")).status, 404);
});

test("the same parts in the list, in one opened, in the Marketplace, and in every answer", async () => {
  const { b } = shaky(), env = { CODER_BUCKET: b, SKILL_SUBMIT: "on" }, ana = person(b, ANA, {}, { env }), ben = person(b, BEN, {}, { env }), f = fake(), all = async (p, m, x) => p.call(m, x[0], x[1]);
  const mk = async (n, text) => (await ana.make({ name: n, text })).skill, one = await mk("Trip planner", "Plan the days one by one."), two = await mk("Budget check", "Add up what was spent this month."), sent = [];
  for (const [real, made] of [[one, "s1"], [two, "s4"]]) { const r = [await all(ana, "GET", ["/" + real.id + "/check"]), await all(f, "GET", ["/" + made + "/check"])]; assert.deepEqual(keys(r[1]), keys(r[0])); const s = [await ana.call("POST", "/" + real.id + "/submit", { ...FORM, name: real.name }), await f.call("POST", "/" + made + "/submit", FORM)]; assert.deepEqual(keys(s[1]), keys(s[0])); assert.deepEqual(keys(s[1].sent), keys(s[0].sent)); sent.push(s[0].sent.id); }
  const v = (await readItem(b, ANA, sent[1])).wait; await decide(b, ANA, sent[1], { v: v.v, hash: v.hash, what: "approve" }); f.g.decide("s4", "market"); const L = [await ana.list(), await f.call("GET", "")]; assert.deepEqual(keys(L[1]), keys(L[0])); for (const k of ["submit"]) assert.deepEqual(keys(L[1][k]), keys(L[0][k])); assert.deepEqual(L[1].categories, L[0].categories);
  const at = (l, id) => l.skills.find((s) => s.id === id); assert.deepEqual(keys(at(L[1], "s1").sent), keys(at(L[0], one.id).sent)); assert.equal(at(L[0], two.id).sent.state, "market"); const people = (l) => l.market.find((m) => m.reviewed), ours = (l) => l.market.find((m) => m.by === "Go Farther"); assert.deepEqual(keys(people(L[1])), keys(people(L[0]))); assert.deepEqual(keys(ours(L[1])), keys(ours(L[0])));
  assert.deepEqual(keys((await f.call("GET", "/s1")).skill.sent), keys((await ana.one(one.id)).skill.sent)); const M = [await ben.call("GET", "/market/" + sent[1]), await f.call("GET", "/market/m2")]; assert.deepEqual(keys(M[1].skill), keys(M[0].skill));
  for (const [r, m] of [[ben, sent[1]], [f, "m2"]]) { assert.deepEqual(keys(await r.call("POST", "/market/" + m + "/report", { why: "Rude" })), ["ok"]); assert.deepEqual(keys(await r.call("POST", "/market/" + m + "/report", { why: "Rude" })), ["already", "ok"]); }
  for (const [r, m] of [[ana, one.id], [f, "s1"]]) { const t = await r.call("POST", "/" + m + "/take-back", {}); assert.deepEqual([keys(t), t.sent], [["ok", "sent"], null]); } for (const [r, m] of [[ana, two.id], [f, "s4"]]) assert.equal((await r.call("POST", "/" + m + "/unlist", {})).sent, null);
});

test("the same mistakes get the same answer", async () => {
  const { b } = shaky(), env = { CODER_BUCKET: b, SKILL_SUBMIT: "on" }, ana = person(b, ANA, {}, { env }), f = fake(), one = (await ana.make({ name: "My trips" })).skill, py = (await ana.up("a.py", "print(1)")).file, run = (await ana.make({ name: "Runs", files: [py.id] })).skill, theirs = (await ana.call("POST", "/market/trip-planner/add", {})).skill;
  for (const x of [{ mine: false }, { about: "" }, { by: "" }, { by: "ana@x.y" }, { category: "nope" }]) { const r = [await ana.call("POST", "/" + one.id + "/submit", { ...FORM, ...x }), await f.call("POST", "/s1/submit", { ...FORM, ...x })]; assert.deepEqual([r[1].status, r[1].field, r[1].error], [r[0].status, r[0].field, r[0].error]); }
  for (const [real, made] of [[run.id, "s2"], [theirs.id, "s3"], ["sk-0000000000000000", "nope"]]) { const r = [await ana.call("POST", "/" + real + "/submit", FORM), await f.call("POST", "/" + made + "/submit", FORM)]; assert.equal(r[1].status, r[0].status); assert.equal(r[1].error.replace(/“.*?”/, ""), r[0].error.replace(/“.*?”/, "")); }
});
