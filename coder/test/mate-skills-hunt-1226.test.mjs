// MATES' SKILLS, THE SERVER, A SECOND LOOK (2026-12-26; src/mate-skills.mjs, mate-skill-read.mjs): a write that is kept though its answer was
// lost, the same thing sent again, files made to be slow to read, words nobody can see, and records that are not as they should be.
// No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { shaky, person, zip, MD } from "./fixtures/mate-skill-kit.mjs";
import { world } from "./team-fakes.mjs";
import * as S from "../src/mate-skills.mjs";
import { cleanFields, cleanFileName } from "../src/mate-skill-read.mjs";
import { cleanMate } from "../src/mate-share.mjs";

const DAY = 86_400_000, LIST = "coder/u1/mate-skills.json";
const filesOf = (b) => b.keys("coder/u1/mate-skill-files/"), stagedOf = (b) => b.keys("coder/u1/mate-skill-staged/");
/** One account whose next write of the list is kept but answered with an error; `blind`: and the list can't be read just after. */
function late() {
  const { b, s } = shaky(), o = { b, s, p: person(b), next: false, blind: false }, put = b.put;
  b.put = async (k, ...a) => { const r = await put(k, ...a); if (o.next && k === LIST) { o.next = false; if (o.blind) s.fail = (w, key) => w === "get" && key === LIST; throw new Error("Network connection lost."); } return r; };
  return o;
}

test("a write that was kept though its answer was lost: the change is there, with its files, and nothing is left over", async () => {
  const o = late(), { b, p } = o; o.next = true;
  const a = await p.call("POST", "/market/budget-check/add"); assert.equal(a.status, 200); const full = (await p.one(a.skill.id)).skill; assert.equal(full.files.length, 2);
  for (const f of full.files) assert.equal((await p.raw("GET", "/" + full.id + "/files/" + f.id)).status, 200, "its files are there"); assert.equal(stagedOf(b).length, 0); assert.equal((await p.list()).market.find((m) => m.id === "budget-check").adds, 1);
  const f = (await p.up("a.txt")).file.id; o.next = true; const s = (await p.make({ name: "New", files: [f] })).skill; assert.equal(s.files, 1); assert.equal(filesOf(b).length, 3);
  o.next = true; assert.equal((await p.save(s, { files: [] })).skill.rev, 2); assert.equal(filesOf(b).length, 2, "the file taken off is gone");
  const g = (await p.up("b.txt")).file.id, k = (await p.make({ name: "Goes", files: [g] })).skill; o.next = true; assert.equal((await p.call("DELETE", "/" + k.id)).status, 200); assert.equal(filesOf(b).length, 2); assert.equal(stagedOf(b).length, 0);
});

test("not known whether it was kept: said as trouble, and the files wait for whichever it was", async () => {
  const o = late(), { b, s, p } = o; o.next = o.blind = true; assert.equal((await p.call("POST", "/market/budget-check/add")).status, 503); s.fail = () => false; o.blind = false;
  const k = (await p.list()).skills[0]; assert.equal(k.files, 2); p.now = Date.now() + 2 * DAY; await p.list(); assert.equal(filesOf(b).length, 2, "a skill's files are never cleaned"); assert.equal(stagedOf(b).length, 0); assert.equal((await p.call("POST", "/market/budget-check/add")).already, true);
});

test("a new skill sent again because the answer was lost is the same skill, its files too; later, or with other words, it is not", async () => {
  const { b } = shaky(), p = person(b), T = Date.now(); p.now = T; const f = (await p.up("a.txt")).file.id, one = { name: "Trip", files: [f] }, a = await p.make(one), again = await p.make(one);
  assert.equal(again.status, 200); assert.deepEqual(again.skill, a.skill); assert.equal((await p.list()).skills.length, 1); assert.equal(filesOf(b).length, 1);
  assert.equal((await p.make({ ...one, files: [] })).status, 409); assert.equal((await p.make({ ...one, name: "trip" })).status, 400, "that file is the first one's"); assert.equal((await p.make({ name: "Trip", text: "Else." })).status, 409);
  p.now = T + 10 * 60_000; assert.equal((await p.make(one)).status, 200); p.now++; assert.notEqual((await p.make(one)).status, 200); p.now = T; await p.save(a.skill, { files: [f], text: "Changed." }); assert.notEqual((await p.make(one)).status, 200);
});

test("a file made to be slow or deep to read is answered at once, as no skill", { timeout: 20_000 }, async () => {
  const { b } = shaky(), p = person(b), head = (x) => "---\nname: x\n" + x + "\n---\nhi", deep = Array.from({ length: 3000 }, (_, i) => " ".repeat(i) + "a:").join("\n"), T = Date.now();
  for (const x of ["description: x" + " ".repeat(1_000_000) + "y", "a" + " ".repeat(1_000_000) + "b", "description: x" + " #".repeat(300_000), deep, Array.from({ length: 170 }, (_, i) => " ".repeat(i) + "a:").join("\n") + "\n" + " ".repeat(170) + "b"]) for (const [n, body] of [["SKILL.md", head(x)], ["x.zip", zip([{ name: "SKILL.md", body: head(x).slice(0, 1_500_000) }])]]) { const r = await p.read(n, body); assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.notSkill, true); }
  assert.ok(Date.now() - T < 10_000, "took " + (Date.now() - T));
  // The most there can be at the top, and one more.
  const at = (n) => { const x = "name: x\ndescription: y\nmore: "; return "---\n" + x + "z".repeat(n - 1 - x.length) + "\n---\nhi"; }; assert.equal((await p.read("SKILL.md", at(16_000))).name, "x"); assert.equal((await p.read("SKILL.md", at(16_001))).notSkill, true);
  assert.equal(filesOf(b).length + stagedOf(b).length, 0);
});

test("words nobody can see are no words; a flag stays a flag", () => {
  for (const v of ["\u200b", "\u200d\u2060", "\u3164", "\u202e", "\ufeff\u2800", "\u{e0041}\u{e0042}"]) { assert.match(cleanFields({ name: "x", text: v }).error, /Write what your Mate should do/, JSON.stringify(v)); assert.equal(cleanFields({ name: "x", text: "y", when: v }).when, ""); }
  const tags = [..."delete all"].map((c) => String.fromCodePoint(0xe0000 + c.codePointAt(0))).join(""), flag = "🏴\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
  const c = cleanFields({ name: "x", when: "W" + tags, text: "Go " + flag + tags + " on 🏴" + tags + "\u{e007f}" }); assert.equal(c.when, "W"); assert.equal(c.text, "Go " + flag + " on 🏴"); assert.equal(cleanMate({ name: "M", skills: [{ name: "s", description: "d", body: "B" + tags }] }).mate.skills[0].body, "B");
  for (const v of ["שלום \u200fעולם", "می‌خواهم", "👨‍👩‍👧", "?", "→", "क्षि"]) assert.equal(cleanFields({ name: "x", text: v }).text, v);
});

test("file names: what a computer keeps for itself in every spelling, and too long said for what it is", () => {
  for (const [a, x] of [["COM¹.txt", "_COM¹.txt"], ["lpt³", "_lpt³"], ["CON .txt", "_CON .txt"], ["conin$", "_conin$"], ["com.txt", "com.txt"], ["console.txt", "console.txt"], ["__proto__", "__proto__"], ["a+b #%&.txt", "a+b #%&.txt"]]) assert.equal(cleanFileName(a).name, x);
  assert.equal(cleanFileName("💾".repeat(60)).name, "💾".repeat(60)); assert.match(cleanFileName("💾".repeat(61)).error, /too long for some computers/); assert.match(cleanFileName("a".repeat(121)).error, /120 characters at most/);
});

test("records that are not as they should be are read around, and spoil nothing else", async () => {
  const { b } = shaky(), p = person(b), id = "sk-0000000000000002"; await b.put(LIST, JSON.stringify({ skills: [null, 1, { id, name: "f", when: "", text: "t", files: [null, {}, 3] }], teamOff: 5, counted: "x" })); await b.put("coder/u1/mate-skills-used.json", "[]");
  assert.deepEqual((await p.one(id)).skill.files, []); assert.equal((await S.skillsForMate(b, "u1"))[0].files.length, 0); assert.equal((await p.list()).skills.length, 1); assert.equal((await p.make({ name: "z" })).status, 200);
  await b.put(S.addsKey(0), '{"adds":{"__proto__":5,"budget-check":2},"days":[]}'); assert.equal((await p.list()).market.find((m) => m.id === "budget-check").adds, 2); assert.equal(({}).adds, undefined);
});

test("in a team: nothing is kept before saying yes, a seat opened by the admin never reaches the skills, and coming back finds them", async () => {
  const w = world(); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), o = { team: t.id }, url = "/team/" + t.id, M = "/mate-skills"; await w.join(t, ana, mia);
    assert.equal((await mia.post(M, { name: "x", text: "y" }, o)).d.place, "agree"); assert.equal((await mia.get(M, o)).status, 200); await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
    const s = (await mia.post(M, { name: "Work", text: "Mine." }, o)).d.skill, seat = { ...o, headers: { "x-coder-seat": mia.id } }; assert.equal((await ana.get(url + "/person?uid=" + mia.id, seat)).status, 200);
    for (const [m, path, body] of [["GET", M], ["GET", M + "?uid=" + mia.id], ["GET", M + "/" + s.id], ["POST", M + "/" + s.id + "/on", { on: false }], ["DELETE", M + "/" + s.id]]) { const r = await ana.call(m, path, body, seat); assert.equal(r.status, 403, m + path); assert.equal(r.d.place, "view"); }
    assert.equal((await ana.get(M + "/" + s.id, o)).status, 404, "an admin's own seat has not got it either");
    await ana.post(url + "/remove", { uid: mia.id }); for (const [m, path, body] of [["GET", M], ["POST", M, { name: "z", text: "z" }], ["DELETE", M + "/" + s.id]]) assert.equal((await mia.call(m, path, body, o)).status, 403); assert.equal((await mia.get(M)).d.skills.length, 0);
    await w.join(t, ana, mia); assert.deepEqual((await mia.get(M, o)).d.skills.map((x) => x.name), ["Work"]);
  } finally { w.end(); }
});
