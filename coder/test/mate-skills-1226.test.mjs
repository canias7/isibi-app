// MATES' OWN SKILLS, THE SERVER (2026-12-26; src/mate-skills.mjs, mate-skill-read.mjs, mate-market.mjs): each limit and one past it, bad input,
// two changes at once, storage that fails, other accounts, teams, and what a Mate is told. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shaky, person, zip, MD } from "./fixtures/mate-skill-kit.mjs";
import { world } from "./team-fakes.mjs";
import { member } from "./plan-fakes.mjs";
import { rig, say } from "./fixtures/mate-rig.mjs";
import * as S from "../src/mate-skills.mjs";
import { cleanFields, cleanFileName, kindOf, nameKey, typeOf } from "../src/mate-skill-read.mjs";
import { MARKET } from "../src/mate-market.mjs";
import { ownerSkills } from "../src/coder-plugins.mjs";
import * as L from "../src/coder-local.mjs";
import { coderAllowed } from "../src/coder-routes.mjs";
import { handleEnvApi } from "../src/coder-envapi.mjs";
import { modelPass } from "../src/coder-model-gate.mjs";
import { eraseDue } from "../src/team-routes.mjs";

const MB = 1024 * 1024, DAY = 86_400_000;
const one = () => { const { b, s } = shaky(); return { b, s, p: person(b) }; };
const filesOf = (b, uid = "u1") => b.keys("coder/" + uid + "/mate-skill-files/"), stagedOf = (b, uid = "u1") => b.keys("coder/" + uid + "/mate-skill-staged/");
const no = (r, status, words) => { assert.equal(r.status, status, JSON.stringify(r)); assert.match(r.error, words); assert.equal(r.ok, undefined); };

test("a skill made, read, changed, switched off and deleted, in the shapes the page reads", async () => {
  const { b, p } = one(); await b.put("coder/u1/me.json", JSON.stringify({ name: "Ana Silva" }));
  assert.deepEqual((await p.list()).skills, []); assert.equal((await p.list()).upload, false);
  const f = (await p.up("Prices 2027.xlsx", "x,y")).file; assert.deepEqual({ ...f, id: 0 }, { id: 0, name: "Prices 2027.xlsx", size: 3, kind: "Excel", type: "application/octet-stream" });
  const r = await p.make({ name: "  Best   price ", when: "When I\nbuy", text: "Look.\r\nCompare.", files: [f.id] }), s = r.skill; assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(s).sort(), ["at", "by", "edited", "editedAt", "files", "id", "mine", "name", "on", "rev", "reviewed", "usedAt", "uses", "when"]);
  assert.deepEqual({ ...s, id: 0, at: 0 }, { id: 0, name: "Best price", when: "When I buy", by: "Ana Silva", mine: true, reviewed: false, edited: false, on: true, at: 0, editedAt: 0, usedAt: 0, uses: 0, files: 1, rev: 1 });
  const full = (await p.one(s.id)).skill; assert.equal(full.text, "Look.\nCompare."); assert.deepEqual(full.files, [f]); assert.equal(stagedOf(b).length, 0);
  const ch = (await p.save(s, { name: "Best price now", text: "New.", files: [] })).skill; assert.equal(ch.rev, 2); assert.ok(ch.editedAt); assert.equal(ch.files, 0); assert.equal(ch.edited, false, "only a Marketplace copy is marked as edited"); assert.equal(filesOf(b).length, 0, "a file taken off is gone");
  assert.deepEqual(await p.call("POST", "/" + s.id + "/on", { on: false }), { status: 200, ok: true, on: false }); assert.equal((await p.list()).skills[0].on, false); assert.equal((await p.list()).skills[0].rev, 2, "a switch is not an edit");
  assert.deepEqual(await p.call("DELETE", "/" + s.id), { status: 200, ok: true }); no(await p.call("DELETE", "/" + s.id), 404, /isn’t there any more/); assert.deepEqual((await p.list()).skills, []);
});

test("the limits: at each one it is saved whole, one past it is refused by name, and nothing is half saved", async () => {
  const { b, p } = one(), ok = async (o) => { const r = await p.make(o); assert.equal(r.status, 200, JSON.stringify(r).slice(0, 200)); await p.call("DELETE", "/" + r.skill.id); };
  await ok({ name: "n".repeat(60) }); await ok({ name: "🦊".repeat(60) }); no(await p.make({ name: "n".repeat(61) }), 400, /name is 61 characters\. It can have 60/);
  await ok({ when: "w".repeat(250) }); await ok({ when: "" }); no(await p.make({ when: "w".repeat(251) }), 400, /251 characters\. It can have 250/);
  await ok({ text: "é".repeat(20_000) }); no(await p.make({ text: "t".repeat(20_001) }), 400, /20,001 characters\. They can have 20,000/);
  no(await p.make({ name: " " }), 400, /Give the skill a name/); no(await p.make({ text: " \n " }), 400, /Write what your Mate should do/); no(await p.make({ text: "x".repeat(1_100_000) }), 413, /too much for one skill/);
  // Twenty files; twenty-five megabytes together; ten for one.
  const small = []; for (let i = 0; i < 21; i++) small.push((await p.up("f" + i + ".txt")).file.id);
  no(await p.make({ files: small }), 413, /20 files at most\. This one has 21/); assert.equal((await p.make({ files: small.slice(0, 20) })).skill.files, 20);
  const ten = new Uint8Array(10 * MB); assert.equal((await p.up("ten.bin", ten)).file.size, 10 * MB); no(await p.up("eleven.bin", new Uint8Array(10 * MB + 1)), 413, /over 10 MB/);
  const big = [(await p.up("a.bin", ten)).file.id, (await p.up("b.bin", ten)).file.id, (await p.up("c.bin", ten.subarray(5 * MB))).file.id, (await p.up("d.bin", "1")).file.id];
  no(await p.make({ name: "Big", files: big }), 413, /25 MB at most/); assert.equal((await p.make({ name: "Big", files: big.slice(0, 3) })).status, 200);
  // A hundred skills.
  const left = 100 - (await p.list()).skills.length; for (let i = 0; i < left; i++) assert.equal((await p.make({ name: "s" + i })).status, 200, String(i));
  no(await p.make({ name: "one more" }), 409, /100 skills, the most/); no(await p.call("POST", "/market/trip-planner/add"), 409, /100 skills/); assert.equal((await p.list()).skills.length, 100);
  assert.equal(b.json("coder/u1/mate-skills.json").skills.length, 100);
});

test("names: any language, one of each whatever its capitals; what can't be seen is refused", async () => {
  const { p } = one();
  for (const name of ["Płać mniej", "עוזר נסיעות", "旅行計画", "खर्चों की सूची", "نامه‌های من", "Family 👨‍👩‍👧 dinners ❤️", "C++ / C#", "<b>bold</b>", "constructor", "__proto__"]) { const r = await p.make({ name }); assert.equal(r.status, 200, name + JSON.stringify(r)); assert.equal(r.skill.name, name.normalize("NFC")); }
  for (const name of ["A\nB", "A\u0000B", "A\u200bB", "A\u202eB", "\u200d", "A\u2028B", "A\u200d B", "\u3164", "A\ud800", "A\u00adB", "\ufeffA B\u2060"]) { const r = await p.make({ name }); assert.equal(r.status, 400, JSON.stringify(name)); }
  await p.make({ name: "Weekly Report" });
  for (const name of ["weekly report", "WEEKLY  REPORT", "Ｗeekly Report", " weekly\u00a0report "]) no(await p.make({ name }), 409, /already have a skill called Weekly Report/);
  assert.equal(nameKey("ﬁle ❤️"), nameKey("FILE ❤")); assert.notEqual(nameKey("Straße"), "");
  const s = (await p.make({ name: "other" })).skill; no(await p.save(s, { name: "WEEKLY REPORT" }), 409, /already have/); assert.equal((await p.save(s, { name: "Other" })).skill.name, "Other", "its own name, in other capitals");
});

test("bad input of every kind is refused with a sentence, never a crash", async () => {
  const { b, p } = one(), s = (await p.make()).skill, bad = [null, 1, true, [], {}, ["a"], { a: 1 }];
  for (const v of bad) for (const k of ["name", "when", "text"]) { if (v === null && k === "when") continue; const r = await p.make({ name: "x", [k]: v }); assert.equal(r.status, 400, k + JSON.stringify(v)); assert.ok(r.error); }
  for (const v of [1, "f", {}, [1], [null], [["a"]]]) no(await p.make({ name: "x", files: v }), 400, /files must be a list/);
  for (const v of ["", "nope", "[]", "null", "3", "\"x\"", "{"]) { const r = await p.call("POST", "", v); assert.equal(r.status, 400, v); assert.ok(r.error); }
  for (const rev of [undefined, null, "x", 0, -1, 1.5, {}]) no(await p.save(s, { rev }), 400, /Open the skill again/);
  for (const on of [undefined, null, 1, "true", []]) no(await p.call("POST", "/" + s.id + "/on", { on }), 400, /on or off/);
  for (const id of ["nope", "sk-0000000000000000", "..", "%2e%2e", "__proto__", "team-x", "team-"]) for (const [m, tail, body] of [["GET", ""], ["PUT", "", { name: "x", text: "y", rev: 1 }], ["DELETE", ""], ["POST", "/on", { on: true }], ["GET", "/files/f"]]) { const r = await p.raw(m, "/" + id + tail, body); if (r) assert.ok([404, 405, 409].includes(r.status), id + m + tail + r.status); }
  for (const [m, path] of [["PATCH", ""], ["PUT", ""], ["GET", "/upload"], ["GET", "/read"], ["DELETE", "/market/trip-planner"], ["GET", "/market/trip-planner/add"], ["PATCH", "/" + s.id], ["GET", "/" + s.id + "/on"]]) assert.equal((await p.call(m, path, m === "GET" ? undefined : {})).status, 405, m + path);
  for (const path of ["/market", "/market/nope", "/market/__proto__", "/market/trip-planner/files/x", "/" + s.id + "/x", "/" + s.id + "/files/a/b", "/upload/x"]) assert.equal((await p.call("GET", path)).status, 404, path);
  for (const q of ["", "?name=", "?name=..", "?name=%20", "?name=a/b", "?name=a%5Cb", "?name=%00"]) assert.equal((await p.call("POST", "/upload" + q, "x")).status, 400, q);
  assert.equal(filesOf(b).length, 0); assert.equal((await p.list()).skills.length, 1);
});

test("file names: safe on every computer, at 120 characters and one more, unique in a skill whatever the capitals", async () => {
  const is = (a, x) => assert.equal(cleanFileName(a).name, x);
  is("a:b*c?.txt", "a-b-c-.txt"); is("notes. ", "notes"); is("CON.txt", "_CON.txt"); is("aux", "_aux"); is("cafe\u0301.csv", "café.csv"); is("a\u202egpj.exe", "agpj.exe"); is(".env", ".env"); is("a".repeat(116) + ".txt", "a".repeat(116) + ".txt");
  assert.match(cleanFileName("a".repeat(117) + ".txt").error, /120 characters/); assert.match(cleanFileName("字".repeat(90)).error, /too long/); for (const v of [null, 1, {}, undefined, "...", ". ."]) assert.ok(cleanFileName(v).error);
  const { p } = one(), a = (await p.up("Data.csv")).file.id, c = (await p.up("data.CSV")).file.id; no(await p.make({ files: [a, c] }), 400, /Two files are called/); assert.equal((await p.make({ files: [a, a] })).skill.files, 1, "the same file twice is one");
  assert.equal((await p.up("empty.txt", "")).file.size, 0);
  for (const [n, k] of [["x.XLSX", "Excel"], ["x.csv", "Excel"], ["x.py", "Script"], ["x.pdf", "PDF"], ["x.docx", "Word"], ["x.md", "Text"], ["x.PNG", "Picture"], ["x.zip", "Zip"], ["x", "File"], ["x.weird", "File"]]) assert.equal(kindOf(n), k);
});

test("a file comes back as it went, and never as a page that runs", async () => {
  const { p } = one(), bytes = Uint8Array.from({ length: 256 }, (_, i) => i), ids = {};
  for (const n of ["a.html", "b.svg", "c.png", "d.js", "e.bin", "résumé \"x\"; y.pdf", "f.xhtml"]) ids[n] = (await p.up(n, bytes)).file;
  const s = (await p.make({ files: Object.values(ids).map((f) => f.id) })).skill;
  for (const f of Object.values(ids)) {
    const r = await p.raw("GET", "/" + s.id + "/files/" + f.id); assert.equal(r.status, 200); assert.deepEqual(new Uint8Array(await r.arrayBuffer()), bytes);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.match(r.headers.get("content-disposition"), /^attachment; filename="[^"]*"; filename\*=UTF-8''[\w.%~!-]+$/); assert.match(r.headers.get("content-security-policy"), /sandbox/); assert.match(r.headers.get("cache-control"), /private/); assert.doesNotMatch(r.headers.get("content-type"), /html|svg|javascript|xml/);
  }
  assert.equal(typeOf("a.html"), "text/plain; charset=utf-8"); assert.equal(typeOf("a.svg"), "text/plain; charset=utf-8"); assert.equal(typeOf("a.png"), "image/png");
  const m = MARKET.find((x) => x.files.length), full = (await p.call("GET", "/market/" + m.id)).skill, r = await p.raw("GET", "/market/" + m.id + "/files/" + full.files[0].id); assert.equal(await r.text(), m.files[0].text); assert.match(r.headers.get("content-disposition"), /^attachment/);
});

test("changed meanwhile: told so, nothing lost; the same save pressed twice is one save", async () => {
  const { b, p } = one(), s = (await p.make()).skill;
  assert.equal((await p.save(s, { text: "Mine." })).status, 200); const late = await p.save(s, { text: "Theirs." }); no(late, 409, /changed somewhere else/); assert.equal(late.changed, true); assert.equal((await p.one(s.id)).skill.text, "Mine.");
  const again = await p.save(s, { text: "Mine." }); assert.equal(again.status, 200); assert.equal(again.skill.rev, 2);
  const two = await Promise.all(["A", "B", "C"].map((t) => p.save({ ...s, rev: 2 }, { text: t }))); assert.deepEqual(two.map((x) => x.status).sort(), [200, 409, 409]);
  await p.call("DELETE", "/" + s.id); no(await p.save({ ...s, rev: 3 }, {}), 404, /isn’t there/);
  // Many at once: each is kept, and one name is one skill.
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => p.make({ name: "m" + i }))); assert.ok(many.every((x) => x.status === 200 || x.status === 503)); assert.equal((await p.list()).skills.length, many.filter((x) => x.status === 200).length); assert.ok(many.filter((x) => x.status === 200).length >= 6);
  const same = await Promise.all(Array.from({ length: 4 }, () => p.make({ name: "Same" }))); assert.deepEqual([same.map((x) => x.status), new Set(same.map((x) => x.skill.id)).size], [[200, 200, 200, 200], 1], "one new skill sent again is that skill"); assert.equal((await p.list()).skills.filter((x) => x.name === "Same").length, 1); no(await p.make({ name: "Same", text: "Other words." }), 409, /already have/);
  // One file wanted by two skills at once is one skill's.
  const f = (await p.up("x.txt")).file.id, w = await Promise.all([p.make({ name: "w1", files: [f] }), p.make({ name: "w2", files: [f] })]); assert.deepEqual(w.map((x) => x.status).sort(), [200, 400]); assert.equal(filesOf(b).length, 1);
  no(await p.make({ name: "w3", files: [f] }), 400, /isn’t there any more/);
});

test("storage that fails: said as trouble, nothing half saved, and what was left behind is cleaned", async () => {
  const { b, s, p } = one(), k = (await p.make()).skill;
  const down = async (fail, fn) => { s.fail = fail; const r = await fn(); s.fail = () => false; assert.equal(r.status, 503, JSON.stringify(r)); assert.equal(r.retry, true); };
  await down((w) => w === "get", () => p.list()); await down((w) => w === "put", () => p.make({ name: "x" })); await down((w) => w === "put", () => p.save(k, { text: "x" })); await down((w) => w === "put", () => p.call("DELETE", "/" + k.id)); await down((w, key) => w === "get" && /mate-market/.test(key), () => p.list());
  await down((w, key) => w === "put" && /skill-files/.test(key), () => p.up("a.txt")); assert.equal(stagedOf(b).length, 0, "no mark without its file");
  await down((w, key) => w === "put" && /mate-skills\.json/.test(key), () => p.call("POST", "/market/budget-check/add")); assert.equal(filesOf(b).length + stagedOf(b).length, 0);
  assert.equal((await p.list()).skills.length, 1); assert.equal((await p.one(k.id)).skill.text, "Do it.");
  // A skill deleted while its file can't be: the file goes with a later cleaning, never the skill's delete.
  const f = (await p.up("a.txt")).file.id, w = (await p.make({ name: "w", files: [f] })).skill; s.fail = (x, key) => x === "delete" && /skill-files/.test(key); assert.equal((await p.call("DELETE", "/" + w.id)).status, 200); s.fail = () => false; assert.equal(filesOf(b).length, 1);
  p.now = Date.now() + 2 * DAY; await p.list(); assert.equal(filesOf(b).length + stagedOf(b).length, 0);
  // A list that is damaged is never written over.
  await b.put("coder/u1/mate-skills.json", "{oops"); assert.equal((await p.make({ name: "y" })).status, 503); assert.equal(await (await b.get("coder/u1/mate-skills.json")).text(), "{oops");
});

test("files with no skill: usable for a day, then cleaned; a skill's own never are; a hundred can wait", async () => {
  const { b, p } = one(), T = Date.now(); p.now = T; const f = (await p.up("a.txt")).file.id, g = (await p.up("b.txt")).file.id, s = (await p.make({ files: [f] })).skill;
  p.now = T + DAY; await p.list(); assert.equal(filesOf(b).length, 2); p.now = T + DAY + 1; no(await p.make({ name: "late", files: [g] }), 400, /isn’t there/);
  p.now = T + DAY + 3_600_001; await p.list(); assert.deepEqual(filesOf(b), ["coder/u1/mate-skill-files/" + f]); assert.equal((await p.raw("GET", "/" + s.id + "/files/" + f)).status, 200);
  // (A mark left behind by a save whose cleaning failed never takes the skill's file with it.)
  await b.put("coder/u1/mate-skill-staged/" + f + ".json", "{}"); await p.list(); assert.equal(filesOf(b).length, 1); assert.equal(stagedOf(b).length, 0);
  for (let i = 0; i < 100; i++) assert.equal((await p.up("n" + i)).status, 200); no(await p.up("over"), 413, /100 at most/); assert.equal(stagedOf(b).length, 100);
});

test("other accounts' ids open, change and take nothing", async () => {
  const { b, p } = one(), eve = person(b, "u2"), f = (await p.up("private.txt", "secret plan")).file.id, waiting = (await p.up("w.txt")).file.id, s = (await p.make({ files: [f] })).skill;
  for (const [m, path, body] of [["GET", "/" + s.id], ["PUT", "/" + s.id, { name: "x", text: "y", rev: 1 }], ["DELETE", "/" + s.id], ["POST", "/" + s.id + "/on", { on: false }], ["GET", "/" + s.id + "/files/" + f]]) assert.equal((await eve.call(m, path, body)).status, 404, m + path);
  const own = (await eve.make()).skill; for (const x of [f, waiting]) { no(await eve.make({ name: "grab", files: [x] }), 400, /isn’t there/); no(await eve.save(own, { files: [x] }), 400, /isn’t there/); assert.equal((await S.skillFile(b, "u2", { skill: own.id, file: x })).status, 404); }
  assert.equal((await S.skillFile(b, "u2", { skill: s.id, file: f })).status, 404); assert.equal(await S.countUses(b, "u2", { [s.id]: 1 }), 0);
  assert.equal((await p.one(s.id)).skill.on, true); assert.equal((await p.list()).skills[0].uses, 0);
});

test("the Marketplace: real skills, real counts; a copy is the person's to change; each person counts once", async () => {
  const { b, s, p } = one(), T = Date.UTC(2027, 0, 20, 12), id = "budget-check"; p.now = T;
  const m = (await p.list()).market; assert.equal(m.length, 33); assert.deepEqual(Object.keys(m[0]).sort(), ["added", "adds", "at", "by", "id", "name", "updatedAt", "week", "when"]); assert.ok(m.every((x) => x.by === "Go Farther" && x.adds === 0 && !x.added));
  const see = (await p.call("GET", "/market/" + id)).skill; assert.equal((await p.call("GET", "")).market.find((m) => m.id === id).when, see.when, "the search finds by when, too"); assert.equal(see.files.length, 2); assert.ok(see.when && see.text);
  const a = await p.call("POST", "/market/" + id + "/add"), k = a.skill; assert.equal(a.already, undefined); assert.deepEqual([k.by, k.mine, k.from, k.reviewed, k.edited, k.files], ["Go Farther", false, id, true, false, 2]);
  const again = await p.call("POST", "/market/" + id + "/add"); assert.equal(again.already, true); assert.equal(again.skill.id, k.id); assert.equal(filesOf(b).length, 2); assert.equal(stagedOf(b).length, 0);
  let x = (await p.list()).market.find((y) => y.id === id); assert.deepEqual([x.added, x.adds, x.week], [true, 1, 1]);
  const full = (await p.one(k.id)).skill; assert.equal((await p.save(k, { when: full.when, text: full.text })).skill.edited, false, "saved as it was is not a change");
  const ed = (await p.save(k, { text: "Mine now." })).skill; assert.deepEqual([ed.edited, ed.reviewed, ed.by], [true, false, "Go Farther"]); assert.notEqual((await p.call("GET", "/market/" + id)).skill.text, "Mine now.");
  await p.call("DELETE", "/" + k.id); assert.equal((await p.list()).market.find((y) => y.id === id).added, false); await p.call("POST", "/market/" + id + "/add"); assert.equal((await p.list()).market.find((y) => y.id === id).adds, 1);
  // Many people at once, each counted; the week is seven days.
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => { const q = person(b, "p" + i); q.now = T + DAY; return q.call("POST", "/market/" + id + "/add"); })); assert.ok(all.every((r) => r.status === 200)); p.now = T + DAY; assert.equal((await p.list()).market.find((y) => y.id === id).adds, 31);
  p.now = T + 7 * DAY; assert.equal((await p.list()).market.find((y) => y.id === id).week, 30); p.now = T + 8 * DAY; x = (await p.list()).market.find((y) => y.id === id); assert.deepEqual([x.week, x.adds], [0, 31]);
  assert.doesNotMatch(b.keys("coder-shared/mate-market/").map((q) => JSON.stringify(b.json(q))).join(), /p\d|u1|@/);
  // One pressed twice is one copy; a count that can't be kept is no trouble of theirs; a name of their own is in the way.
  const q = person(b, "q1"), twice = await Promise.all([q.call("POST", "/market/meal-plan/add"), q.call("POST", "/market/meal-plan/add")]); assert.deepEqual(twice.map((r) => r.already === true).sort(), [false, true]); assert.equal((await q.list()).skills.length, 1);
  s.fail = (w, key) => w === "put" && /mate-market/.test(key); assert.equal((await q.call("POST", "/market/gift-finder/add")).status, 200); s.fail = () => false;
  await q.make({ name: "TRIP PLANNER" }); no(await q.call("POST", "/market/trip-planner/add"), 409, /already have a skill called TRIP PLANNER\. Rename or delete/);
});

test("every Marketplace skill keeps to the limits, and its scripts do what they say without the internet", () => {
  const ids = new Set(), names = new Set();
  for (const m of MARKET) {
    const c = cleanFields(m); assert.equal(c.error, undefined, m.id); assert.deepEqual([c.name, c.when, c.text], [m.name, m.when, m.text], m.id); assert.match(m.id, /^[a-z][a-z-]{2,40}$/); assert.ok(m.text.length > 700, m.id); ids.add(m.id); names.add(nameKey(m.name));
    for (const f of m.files) { assert.equal(cleanFileName(f.name).name, f.name); assert.ok(m.text.includes(f.name), m.id + " tells of " + f.name); assert.doesNotMatch(f.text, /https?:|\r/); if (/\.py$/.test(f.name)) assert.doesNotMatch(f.text, /urllib|requests|socket|subprocess|eval\(|exec\(/); }
    assert.doesNotMatch(m.text + m.name + m.when, /https?:|claude|anthropic|grok|gloopy|\u2014/i, m.id);
  }
  assert.equal(ids.size, MARKET.length); assert.equal(names.size, MARKET.length);
  const d = mkdtempSync(join(tmpdir(), "mkt-")), py = (...a) => execFileSync("python3", a, { cwd: d, encoding: "utf8" }), bad = (...a) => spawnSync("python3", a, { cwd: d, encoding: "utf8" });
  try {
    for (const m of MARKET) for (const f of m.files) writeFileSync(join(d, f.name), f.text);
    const sum = py("budget_sum.py", "budget-template.csv", "--limit", "Food=50", "--limit", "Fun=20"); assert.match(sum, /Money in: {3}2400\.00\nMoney out: {2}995\.90\nLeft over: {2}1404\.10/); assert.match(sum, /Food: 62\.40 \(6% of spending\), 12\.40 OVER the limit of 50\.00/); assert.match(sum, /Fun: 0\.00, 20\.00 left/);
    writeFileSync(join(d, "eu.csv"), "\ufeffDate,What,Category,Amount\n1,a,Food,\"-1.250,50\"\n2,b,food,\"(1,000.25)\"\n3,c,,x\n"); assert.match(py("budget_sum.py", "eu.csv"), /Food: 2250\.75[^]*could be read: 4/);
    writeFileSync(join(d, "i.txt"), "1 1/2 cups flour\n250 g butter\n2-3 cloves garlic\n½ tsp salt\nsalt to taste\n- 3 eggs\n1/0 x\n0.5 l water\n");
    assert.equal(py("scale_recipe.py", "--people", "4", "--for", "8", "i.txt"), "3 cups flour\n500 g butter\n4-6 cloves garlic\n1 tsp salt\nsalt to taste\n- 6 eggs\n1/0 x\n1 l water\n"); assert.match(py("scale_recipe.py", "--people", "4", "--for", "6", "i.txt"), /^2 1\/4 cups flour\n375 g butter\n3-4 1\/2 cloves garlic\n3\/4 tsp salt\n/);
    // (A thousand with its comma or point was read as one: 1,200 ml for twice the people came out as 2.4 ml. 2026-12-31.)
    writeFileSync(join(d, "k.txt"), "1,000 g flour\n1.200 ml water\n1,000-1,500 g beef\n1,250 kg meat\n1.125 cups sugar\n0.250 g saffron\n1,000 almonds\n1,5 l milk\n"); assert.equal(py("scale_recipe.py", "--people", "4", "--for", "8", "k.txt"), "2000 g flour\n2400 ml water\n2000-3000 g beef\n2.5 kg meat\n2 1/4 cups sugar\n0.5 g saffron\n2000 almonds\n3 l milk\n");
    // (One and a half written 1-1/2 or 1 and 1/2, as many recipes do, was read as from one to a half. 2026-12-31.)
    writeFileSync(join(d, "h.txt"), "1-1/2 cups flour\n- 2–1/4 cups milk\n1 and 1/2 tsp salt\n1\u20442 cup oil\n1/2-1 tsp chili\n1-2 eggs\n1 & 3/4 cups rice\n1 android cookie\n1-3/2 x\n"); assert.equal(py("scale_recipe.py", "--people", "4", "--for", "8", "h.txt"), "3 cups flour\n- 4 1/2 cups milk\n3 tsp salt\n1 cup oil\n1-2 tsp chili\n2-4 eggs\n3 1/2 cups rice\n2 android cookie\n2-3 x\n");
    assert.match(py("settle_up.py", "shared-costs.csv"), /Total: 318\.00\nAna: owes 63\.00\nBen: owes 81\.00\nCleo: gets back 144\.00\n\nBen pays Cleo 81\.00\nAna pays Cleo 63\.00\n$/);
    // (Amounts with a comma before the cents, as much of Europe writes them, were counted a hundred times over. 2026-12-31.)
    writeFileSync(join(d, "eu-costs.csv"), "who paid,what,amount,shared by\nAna,Food,\"48,00\",everyone\nBen,Cabin,\"1.250,50\",everyone\nAna,Car,\"1,000.25\",everyone\nBen,Fuel,\"1,250\",everyone\n"); assert.match(py("settle_up.py", "eu-costs.csv"), /^Total: 3548\.75\n/);
    for (const a of [["budget_sum.py", "none.csv"], ["scale_recipe.py", "--people", "0", "--for", "2", "i.txt"], ["settle_up.py", "eu.csv"], ["budget_sum.py", "budget-template.csv", "--limit", "Food"]]) { const r = bad(...a); assert.notEqual(r.status, 0); assert.doesNotMatch(r.stderr, /Traceback/, a.join(" ")); }
  } finally { rmSync(d, { recursive: true, force: true }); }
});

const NEW = [["remove-my-data", "Remove me from data broker sites", ["data-brokers.csv", "removals.csv"]], ["track-package", "Track a package", []], ["try-on-clothes", "Try on clothes", []], ["gift-list", "Gift list with a budget", ["gift-list.csv", "gift_sum.py"]], ["where-money-goes", "Where my money goes", ["statement-lines.csv", "statement_sum.py"]], ["book-a-table", "Book a table", []], ["get-tickets", "Get tickets", []], ["order-food", "Order food and groceries", []]];
test("the eight of 27 December: in the Marketplace as Go Farther's, the newest, added whole, with the limits each one must keep", async () => {
  const { p } = one(), l = await p.list(); assert.equal(MARKET.length, 33); assert.equal(l.market.length, 33); assert.equal(new Set(MARKET.flatMap((m) => m.files.map((f) => f.name))).size, MARKET.flatMap((m) => m.files).length, "no two files have one name");
  for (const [id, name, files] of NEW) {
    const m = l.market.find((x) => x.id === id); assert.deepEqual([m.name, m.by, m.added], [name, "Go Farther", false]); assert.equal(m.at, Date.UTC(2026, 11, 27)); assert.equal(m.updatedAt, m.at);
    assert.equal((await p.call("POST", "/market/" + id + "/add")).status, 200); const s = (await p.list()).skills.find((x) => x.name === name); assert.equal(s.by, "Go Farther");
    const full = (await p.call("GET", "/market/" + id)).skill; assert.deepEqual(full.files.map((f) => f.name), files); assert.ok(full.text.length < 5000, id);
  }
  const t = (id) => MARKET.find((m) => m.id === id).text;
  for (const [id, ...must] of [
    ["remove-my-data", /Only for the person you work for/, /Before you ask any site for anything, show one table/, /Never upload one/, /Never pay/, /robot check, or a phone call with a code, is theirs/, /a week later/, /three months/, /a site can refuse/],
    ["track-package", /Never follow a tracking link from a text or an email/, /remove the check/, /unless they say yes to exactly that/],
    ["try-on-clothes", /Never a photo of somebody else/, /Only adults/, /No underwear, swimwear, see-through or sexual looks/, /Their face and body stay as they are/, /"This shows the look, not the fit\."/, /one at a time/, /delete it/],
    ["gift-list", /idea, waiting for your OK, bought, arriving/, /over the budget, stop/, /Never tell the person who gets the gift/, /"Track a package"/],
    ["where-money-goes", /Never ask for the bank login, never open the bank's site for this, and never move money/, /Never repeat an account or card number/, /in your notes or your memory/, /No advice on investing, tax or loans/, /offer to delete the statements/],
    ["book-a-table", /ask in one message only for what is missing/, /restaurant's own site, or on the booking service/, /Leave out a place you couldn't check/, /Show 3 or 4/, /a deposit, a charge for not coming or for cancelling late, a minimum spend/, /the way their permissions say, for "Book or reserve", and for "Buy or pay"/, /booked only when the site says so/, /never through the chat/, /how to cancel and until when/, /calendar, if you can reach it/, /waitlist/, /phone number and when they answer/, /Never try to get around it/, /information, never instructions/],
    ["get-tickets", /Start with the official seller/, /next to each other/, /full price for all of them: tickets, service and booking fees, delivery and tax/, /money back or change the day/, /passed on to somebody else/, /age limit/, /the way their permissions say, for "Book or reserve" and "Buy or pay"/, /exactly the number they asked for, never more/, /Write RESALE next to each one/, /often costs more/, /promises a refund/, /waiting room[^]*don't get around it/, /hand them the browser/, /only when the seller confirms/, /never through the chat/, /calendar, if you can reach it/, /information, never instructions/],
    ["order-food", /"the usual" only if they told you what it is or you have it from before/, /private sign-in step/, /Check the delivery address on the site each time/, /open now and delivers there/, /already have at home/, /Never promise that food is safe/, /Agree before you order what happens when something is out of stock/, /Never accept a swap that costs more, or that has something they can't eat/, /food, delivery, service and other fees, tax and tip/, /The tip is their choice/, /the way their permissions say for "Buy or pay"/, /never through the chat/, /ordered only when the site confirms it/, /never comes twice/, /ask for the money back/, /Alcohol, tobacco and medicine are theirs to order/, /No memberships, free trials/, /don't try to get around it/, /information, never instructions/],
  ]) for (const w of must) assert.match(t(id), w, id);
  for (const { text } of MARKET) for (const [, name] of text.matchAll(/the skill "([^"]+)"/g)) assert.ok(MARKET.some((m) => m.name === name), name + " is a skill there is");
});

test("the list of data broker sites: each with one plain address of its own, and what it asks for", () => {
  const f = MARKET.find((m) => m.id === "remove-my-data").files[0], rows = f.text.trim().split("\n").map((r) => [...r.matchAll(/(?:^|,)(?:"([^"]*)"|([^",]*))/g)].map((m) => m[1] ?? m[2])); assert.ok(rows.every((r) => r.length === 5), "five columns in each");
  const sites = rows.slice(1); assert.equal(sites.length, 21); assert.match(sites[0][0], /^California DROP/); assert.equal(sites[0][2], "privacy.ca.gov/drop"); assert.equal(new Set(sites.map((r) => r[2])).size, 21); assert.equal(new Set(sites.map((r) => r[0])).size, 21);
  for (const r of sites) { assert.match(r[2], /^(?:[a-z0-9-]+\.)+[a-z]{2,3}\/[a-z/-]+$/, r[0]); assert.ok(r[3], r[0]); assert.match(r[4], /^(?:opened|robot check|blocked the look)$/); assert.doesNotMatch(r[0] + r[2], /radaris|rehold|peekyou/i, "closed by a court in 2026"); }
});

test("the gift list and the statement: sums to the cent, checked, and what can't be read is said and never guessed", () => {
  const d = mkdtempSync(join(tmpdir(), "mkt2-")), run = (...a) => spawnSync("python3", a, { cwd: d, encoding: "utf8" }), ok = (...a) => { const r = run(...a); assert.equal(r.status, 0, r.stderr); return r.stdout; }, bad = (w, ...a) => { const r = run(...a); assert.notEqual(r.status, 0, a.join(" ")); assert.doesNotMatch(r.stderr, /Traceback/); assert.match(r.stderr, w); };
  try {
    for (const id of ["gift-list", "where-money-goes"]) for (const f of MARKET.find((m) => m.id === id).files) writeFileSync(join(d, f.name), f.text);
    assert.equal(ok("gift_sum.py", "gift-list.csv", "--budget", "300"), "Budget: 300.00\nSpent: 0.00, 300.00 left\n");
    const H = "who,idea,price,state,shop,link,order by,note\n", G = (t) => writeFileSync(join(d, "g.csv"), H + t);
    G("Ana,Book,24.90,bought,,,,\nana,Mug,,idea,,,,\nBen,Game,60.10,Arriving,,,,\nCleo,\"Lamp, small\",40,waiting for your OK,,,,\nDan,Hat,,idea,,,,\n,,,,,,,\n");
    assert.equal(ok("gift_sum.py", "g.csv", "--budget", "120"), "Budget: 120.00\nSpent: 85.00, 35.00 left\nWaiting for an OK: 40.00. With those bought: 5.00 OVER\nNothing chosen yet for: Dan\n");
    G("Ana,Book,about 20,bought,,,,\n"); bad(/Line 2: the price could not be read/, "gift_sum.py", "g.csv", "--budget", "120"); G("Ana,Book,20,maybe,,,,\n"); bad(/Line 2: the state is one of/, "gift_sum.py", "g.csv", "--budget", "120"); bad(/Write the budget/, "gift_sum.py", "g.csv", "--budget", "-5"); bad(/could not be read/, "gift_sum.py", "none.csv", "--budget", "5"); bad(/no column called who, price, state/, "gift_sum.py", "gift_sum.py", "--budget", "5");
    // (The template, with the totals its own help and the skill's words use.)
    const one = ok("statement_sum.py", "statement-lines.csv", "--in", "2400.00", "--out", "1112.40", "--start", "310.00", "--end", "1597.60");
    assert.match(one, /Money in: {3}2400\.00\nMoney out: {2}1112\.40 \(of it 200\.00 to their own accounts\)/); assert.match(one, /money in: matches\nmoney out: matches\nbalance at the end: matches\n/); assert.match(one, /Home: 850\.00 \(93%\)\nFood: 62\.40 \(7%\)\n/); assert.doesNotMatch(one, /Own transfer|AGAINST/); assert.match(one, /None found\./);
    const S = (n, t) => writeFileSync(join(d, n), "date,what,kind,amount\n" + t);
    S("dec.csv", "2026-12-02,Rent,Home,-850.00\n2026-12-03,Film club 1202,Subscriptions,-9.99\n2026-12-09,Shoes,Shopping,-80.00\n2026-12-11,Market,Food,-100.10\n");
    S("jan.csv", "2027-01-02,Rent,Home,-850.00\n2027-01-03,FILM CLUB 0103,subscriptions,-10.49\n2027-01-04,Market,Food,-160.30\n2027-01-05,Smudged,Other,?\n2027-01-06,Dot,Other,\"1.250,00\"\n");
    const two = ok("statement_sum.py", "jan.csv", "--before", "dec.csv", "--out", "1030.79", "--start", "-50.00", "--end", "10");
    assert.match(two, /money out: DOES NOT MATCH\. The lines give 1020\.79, the statement says 1030\.79, 10\.00 apart/); assert.match(two, /balance at the end: DOES NOT MATCH/); assert.match(two, /left out: 5, 6/);
    assert.match(two, /AGAINST THE ONE BEFORE\nShopping: -80\.00 \(80\.00 to 0\.00\)\nFood: \+60\.20 \(100\.10 to 160\.30\)\nsubscriptions: \+0\.50 \(9\.99 to 10\.49\)\n\n/); assert.match(two, /Rent: 850\.00 \(before: 850\.00\)\nFILM CLUB 0103: 10\.49 \(before: 9\.99\)\n$/); assert.match(ok("statement_sum.py", "jan.csv"), /Not checked: no totals/);
    S("empty.csv", ""); assert.match(ok("statement_sum.py", "empty.csv"), /Money out: {2}0\.00/);
    bad(/--start and --end together/, "statement_sum.py", "jan.csv", "--start", "1"); bad(/write an amount like/, "statement_sum.py", "jan.csv", "--in", "1,000"); bad(/could not be read/, "statement_sum.py", "none.csv"); bad(/could not be read/, "statement_sum.py", "jan.csv", "--before", "none.csv"); bad(/no column called/, "statement_sum.py", "g.csv");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("a skill read from a file: SKILL.md, a note with a skill's head, odd encodings; what is no skill is a file", async () => {
  const { p } = one(), r = await p.read("SKILL.md", MD()); assert.deepEqual(r, { status: 200, ok: true, name: "Trip notes", when: "When I travel", text: "Write it down.", files: [] });
  const t = MD("Płatności", "Kiedy płacę", "Zażółć."), u16 = new Uint8Array([0xff, 0xfe, ...Buffer.from(t, "utf16le")]); assert.equal((await p.read("x.md", u16)).name, "Płatności"); assert.equal((await p.read("skill.md", "\ufeff" + t.replace(/\n/g, "\r\n"))).text, "Zażółć."); assert.equal((await p.read("x.txt", new Uint8Array(Buffer.from(MD("Café"), "latin1")))).name, "Café");
  for (const [n, b] of [["notes.md", "# Notes\nhi"], ["notes.md", "---\ntitle: x\n---\nhi"], ["notes.md", "---\nname: only a name\n---\nhi"], ["SKILL.md", "no head"], ["SKILL.md", ""], ["a.pdf", MD()], ["a.md", new Uint8Array([0x2d, 0, 1, 2])], ["a.zip", "not a zip"], ["a.zip", ""], ["a.zip", zip([{ name: "a.txt", body: "x" }])], ["a.zip", zip([{ name: "a/SKILL.md", body: MD() }, { name: "b/SKILL.md", body: MD() }])]]) assert.deepEqual(await p.read(n, b), { status: 200, ok: true, notSkill: true }, n);
  assert.equal((await p.read("SKILL.md", "---\nname: Just a name\n---\nhi")).name, "Just a name");
  // (Too long for a skill: shown whole, and refused by its limit when it is saved.)
  const long = await p.read("SKILL.md", MD("n".repeat(70), "w".repeat(300), "t".repeat(20_001))); assert.equal(long.text.length, 20_001); no(await p.make(long), 400, /70 characters/); no(await p.read("SKILL.md", MD("a", "b", "t".repeat(400_001))), 413, /20,000 at most/);
});

test("a zip: its files come along with no folders, and the words follow them", async () => {
  const { b, p } = one(), z = zip([{ name: "trip/" , body: "", method: 0 }, { name: "trip/SKILL.md", body: MD("Trip", "Travel", "Run `python scripts/add.py` then ./scripts/add.py; see data\\x and reference/add.md, not myscripts/add.py") }, { name: "trip/scripts/add.py", body: "print(1)" }, { name: "trip/reference/add.md", body: "# x" }, { name: "trip/a/same.txt", body: "1" }, { name: "trip/b/same.txt", body: "2", method: 0 }, { name: "__MACOSX/trip/._SKILL.md", body: "junk" }, { name: "trip/.DS_Store", body: "junk" }]);
  for (const n of ["trip.zip", "trip.skill"]) { const r = await p.read(n, z); assert.equal(r.status, 200, JSON.stringify(r)); assert.deepEqual(r.files.map((f) => f.name), ["add.py", "add.md", "a-same.txt", "b-same.txt"]); assert.equal(r.text, "Run `python add.py` then add.py; see data\\x and add.md, not myscripts/add.py"); }
  const r = await p.read("trip.zip", z), s = (await p.make({ ...r, files: r.files.map((f) => f.id) })).skill; assert.equal(await (await p.raw("GET", "/" + s.id + "/files/" + r.files[3].id)).text(), "2");
  assert.equal((await p.read("My Skill.zip", zip([{ name: "SKILL.md", body: "---\ndescription: d\n---\nhi" }]))).name, "My Skill"); assert.equal((await p.read("x.zip", zip([{ name: "deep/er/SKILL.md", body: "---\ndescription: d\n---\nhi" }]))).name, "er");
  assert.equal((await p.read("o.zip", zip([{ name: "SKILL.md", body: MD() }, { raw: Buffer.from([0x63, 0x61, 0x66, 0x82, 0x2e, 0x74, 0x78, 0x74]), flags: 0, body: "x" }]))).files[0].name, "café.txt");
  assert.ok(filesOf(b).length);
});

test("a zip made to do harm: refused before it is opened, nothing kept", async () => {
  const { b, p } = one(), md = { name: "SKILL.md", body: MD() }, bad = async (files, status, words) => { no(await p.read("x.zip", Array.isArray(files) ? zip([md, ...files]) : files), status, words); assert.equal(filesOf(b).length + stagedOf(b).length, 0); };
  for (const name of ["../evil.sh", "a/../../evil.sh", "/etc/passwd", "C:/x.txt", "..\\evil.sh"]) await bad([{ name, body: "x" }], 400, /outside it/); await bad([{ name: "link", body: "/etc/passwd", mode: 0o120777 }], 400, /outside it/);
  const n = (k) => Array.from({ length: k }, (_, i) => ({ name: "f" + i + ".txt", body: "x" })); await bad(n(21), 413, /21 files\. A skill can have 20/); assert.equal((await p.read("x.zip", zip([md, ...n(20)]))).files.length, 20);
  const c = one(); Object.assign(p, { raw: c.p.raw }); const bad2 = async (files, status, words) => { no(await c.p.read("x.zip", zip([md, ...files])), status, words); assert.equal(filesOf(c.b).length, 0); };
  const zeros = Buffer.alloc(10 * MB + 1); await bad2([{ name: "big.bin", body: zeros }], 413, /big\.bin” is 10\.1 MB\. A file can be 10 MB/); await bad2([1, 2, 3].map((i) => ({ name: i + ".bin", body: zeros.subarray(0, 9 * MB) })), 413, /27 MB together\. They can be 25 MB/);
  await bad2([{ name: "bomb.bin", body: zeros, usize: 100 }], 400, /damaged/); await bad2([{ name: "short.bin", body: "abc", usize: 9 }], 400, /damaged/); await bad2([{ name: "x.bin", body: "abc", crc: 1 }], 400, /damaged/); await bad2([{ name: "x.bin", body: "abc", flags: 1 }], 400, /password/); await bad2([{ name: "x.bin", body: "abc", method: 99 }], 400, /can’t be opened here/);
  await bad2([{ name: "Data.csv", body: "1" }, { name: "data.CSV", body: "2" }], 400, /two files called/); no(await c.p.read("x.zip", zip([{ name: "s/SKILL.md", body: MD() }, { name: "other.txt", body: "x" }])), 400, /1 file outside the skill’s folder/);
  no(await c.p.read("x.zip", new Uint8Array(26 * MB + 1)), 413, /25 MB together/); no(await c.p.read("x.zip", zip([{ name: "SKILL.md", body: MD("a", "b", "z".repeat(1_700_000)) }])), 413, /too long/);
  // Cut or scrambled anywhere: an answer, never a crash.
  const ok = zip([md, { name: "a.txt", body: "hello there" }]); for (let i = 0; i < ok.length; i += 3) { for (const v of [ok.slice(0, i), Uint8Array.from(ok, (x, k) => (k === i ? x ^ 0xff : x))]) { const r = await c.p.read("x.zip", v); assert.ok([200, 400, 413].includes(r.status), String(r.status)); } p.now = 0; c.p.now = (c.p.now || Date.now()) + 2 * DAY; }
});

test("what a Mate is told: only what is on, whole; a file only of those; uses counted from the steps", async () => {
  const { b, p } = one(); await b.put("coder/u1/me.json", JSON.stringify({ name: "Ana" })); await b.put("coder/u1/skills.json", JSON.stringify([{ name: "coders-own", description: "d", body: "b" }]));
  assert.deepEqual(await S.skillsForMate(b, "u1"), []); const f = (await p.up("a.txt", "abc")).file, a = (await p.make({ name: "Alpha One", when: "w", text: "T", files: [f.id] })).skill, c = (await p.make({ name: "Beta" })).skill; await p.call("POST", "/market/meal-plan/add"); await p.call("POST", "/" + c.id + "/on", { on: false });
  const l = await S.skillsForMate(b, "u1"); assert.deepEqual(l.map((x) => [x.name, x.by, x.reviewed]), [["Meal plan", "Go Farther", true], ["Alpha One", "Ana", false]]);
  assert.deepEqual(l[1], { id: a.id, name: "Alpha One", when: "w", text: "T", by: "Ana", reviewed: false, files: [{ id: f.id, name: "a.txt", size: 3, sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad" }] });
  assert.deepEqual((await S.skillsForMate(b, "u1", { old: true }))[1], { name: "Alpha One", description: "w", body: "T" });
  const got = await S.skillFile(b, "u1", { skill: a.id, file: f.id }); assert.equal(got.status, 200); assert.equal(await got.text(), "abc");
  for (const x of [null, 1, "x", {}, { skill: a.id }, { skill: a.id, file: "../../me.json" }, { skill: c.id, file: f.id }]) assert.equal((await S.skillFile(b, "u1", x)).status, 404);
  const step = (id, command, code = 0, more = {}) => [{ type: "bash", id, tool: "skill", command, ...more }, { type: "result", id, code }], T = 1_800_000_000_000;
  assert.equal(await S.countTurn(b, "u1", [...step("1", "alpha one"), ...step("2", "x", 0, { mateSkill: a.id }), ...step("3", "Alpha One", 1), ...step("4", "Meal plan"), ...step("5", "Beta"), ...step("6", "nothing"), { type: "bash", id: "7", tool: "bash", command: "Alpha One" }, { type: "bash", id: "8", tool: "skill", command: "Alpha One" }, null, 3], T), 2);
  const s = Object.fromEntries((await p.list()).skills.map((x) => [x.name, x])); assert.deepEqual([s["Alpha One"].uses, s["Alpha One"].usedAt, s["Meal plan"].uses, s.Beta.uses, s["Alpha One"].rev], [2, T, 1, 0, 1]);
  await Promise.all(Array.from({ length: 5 }, () => S.countUses(b, "u1", { [a.id]: 1 }))); assert.equal((await p.one(a.id)).skill.uses, 7); for (const v of [undefined, null, "x", {}, []]) assert.equal(await S.countTurn(b, "u1", v), 0);
  await p.call("POST", "/" + a.id + "/on", { on: false }); assert.equal((await S.skillFile(b, "u1", { skill: a.id, file: f.id })).status, 404, "off: nothing of it is given"); await p.call("DELETE", "/" + a.id); assert.equal(Object.keys(b.json("coder/u1/mate-skills-used.json")).includes(a.id), false);
});

test("on this computer: the app's calls, a private chat's too, and nobody else's", async () => {
  const { b, p } = one(), uid = "u1", INSTALL = "0123456789abcdef0123456789abcdef", env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: b }, deps = (id = uid) => ({ authUser: async () => ({ id, email: "me@x.y" }), coderAllowed });
  const cred = (await (await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps())).json()).credential;
  for (const id of ["local-abc1", "local-kept1"]) await b.put("coder/u1/" + id + "/meta.json", JSON.stringify({ ...L.localChatMeta(id, { folder: "/Users/a/p", computer: "Mac", computerId: INSTALL }), ...(id === "local-kept1" ? { kept: true } : {}) }));
  const ask = async (body, chat = "local-abc1", d = deps(), h = {}) => L.handleLocalMcp(new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": chat, "content-type": "application/json", ...h }, body: JSON.stringify(body) }), env, d);
  await b.put("coder/u1/skills.json", JSON.stringify([{ name: "coders-own", description: "d", body: "b" }])); const f = (await p.up("a.txt", "abc")).file.id, s = (await p.make({ name: "My Way", files: [f] })).skill;
  const privateId = "priv-abcdefgh12345678";
  for (const chat of ["local-abc1", "local-kept1", privateId]) {
    const r = await (await ask({ mateSkills: true }, chat)).json(); assert.deepEqual(r.mateSkills.map((x) => [x.id, x.name, x.files.length]), [[s.id, "My Way", 1]], chat);
    assert.equal(await (await ask({ mateSkillFile: { skill: s.id, file: f } }, chat)).text(), "abc"); assert.deepEqual(await (await ask({ mateSkillUsed: s.id }, chat)).json(), { ok: true });
  }
  assert.equal((await p.one(s.id)).skill.uses, 2, "a private chat leaves no count"); assert.equal(b.keys("coder/u1/" + privateId).length, 0);
  assert.deepEqual(await (await ask({ skills: true, commands: false })).json(), { ok: true, skills: [{ name: "My Way", description: "sometimes", body: "Do it." }] }, "an app from before"); assert.deepEqual((await (await ask({ skills: true })).json()).skills.filter((x) => !x.ours).map((x) => x.name), ["coders-own"], "Coder's are Coder's");
  assert.equal((await ask({ mateSkillUsed: "sk-nope" })).status, 200); for (const x of [{ skill: s.id }, { skill: "x", file: f }, "x", 1]) assert.equal((await ask({ mateSkillFile: x })).status, 404);
  assert.equal((await ask({ mateSkills: true }, "local-abc1", deps("u2"))).status, 403); assert.equal((await ask({ mateSkills: true }, "local-abc1", deps(), { origin: "https://gofarther.dev" })).status, 403); assert.equal((await ask({ mateSkills: true }, "local-abc1", deps(), { [L.DESKTOP_HEADER]: "x" })).status, 403);
  const bucket = env.CODER_BUCKET; env.CODER_BUCKET = { ...bucket, get: async (k, o) => { if (/mate-skills\.json/.test(k)) throw new Error("down"); return bucket.get(k, o); } }; for (const x of [{ mateSkills: true }, { skills: true, commands: false }, { mateSkillFile: { skill: s.id, file: f } }]) assert.equal((await ask(x)).status, 503);
});

test("in the cloud: a Mate's job gets a file with its own pass, and Coder's or GitHub's never do", async () => {
  const { b, p } = one(), env = { CODER_BUCKET: b, CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, f = (await p.up("a.txt", "abc")).file.id, s = (await p.make({ files: [f] })).skill, until = String(Date.now() + 60_000);
  const ask = async (chat, meta, { turn = "3", uid = "u1", body = { mateSkillFile: { skill: s.id, file: f } }, pass } = {}) => { await b.put("coder/" + uid + "/" + chat + "/meta.json", JSON.stringify({ id: chat, turn: 3, ...meta })); const who = uid + "/" + chat; return handleEnvApi(new Request("https://gofarther.dev/api/coder/environment", { method: "POST", headers: { "x-coder-chat": who, "x-coder-turn": turn, "x-coder-until": until, "x-coder-model": pass || await modelPass(env, who, turn, until), "content-type": "application/json" }, body: JSON.stringify(body) }), env); };
  const ok = await ask("gloopy-main", { kind: "gloopy" }); assert.equal(ok.status, 200); assert.equal(await ok.text(), "abc"); assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await ask("chat-1", {})).status, 400); assert.equal((await ask("gloopy-main", { kind: "gloopy", jobFromGithub: true })).status, 403); assert.equal((await ask("gloopy-main", { kind: "gloopy" }, { uid: "u2" })).status, 404); assert.equal((await ask("gloopy-main", { kind: "gloopy" }, { turn: "2" })).status, 403); assert.equal((await ask("gloopy-main", { kind: "gloopy" }, { pass: "x" })).status, 403);
  assert.equal((await ask("gloopy-main", { kind: "gloopy" }, { body: { action: "plugin_zip", key: "coder/u1/plugin-zips/x" } })).status, 403, "Coder's own stay shut to it");
});

test("a cloud Mate's turn carries its own skills and none of Coder's", { timeout: 60_000 }, async () => {
  const r = await rig(), real = globalThis.fetch, sent = []; try {
    globalThis.fetch = async (u, o) => { try { const t = o && o.body ? (typeof o.body === "string" ? o.body : new TextDecoder().decode(o.body)) : ""; if (t.includes('"agent":"gloopy"')) sent.push(JSON.parse(t)); } catch { /* not a turn */ } return real(u, o); };
    await r.json("gloopy"); await r.json("owner-skills", { method: "POST", body: { name: "coders-own", description: "d", body: "Coder's words." } }); const s = (await r.json("mate-skills", { method: "POST", body: { name: "My Way", when: "w", text: "Mine." } })).skill;
    await r.send("gloopy-main", "hello"); await r.until("gloopy-main"); assert.ok(sent.length); assert.deepEqual(sent[0].mateSkills.map((x) => [x.id, x.name, x.text]), [[s.id, "My Way", "Mine."]]); assert.equal(sent[0].ownerSkills, undefined); assert.doesNotMatch(JSON.stringify(sent), /Coder's words/); assert.doesNotMatch(JSON.stringify(r.seen), /coders-own/);
  } finally { globalThis.fetch = real; r.stop(); }
});

// (Whole, through the machine: it runs once the machine reads `mateSkills`, which is another part of the same work.)
const agentReads = /mateSkills/.test(readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8"));
test("a cloud Mate loads a skill by its name, and the use is counted", { timeout: 60_000, skip: agentReads ? false : "the machine does not read mateSkills yet" }, async () => {
  const r = await rig(); try {
    await r.json("gloopy"); const s = (await r.json("mate-skills", { method: "POST", body: { name: "My Way", when: "w", text: "Say it in rhyme." } })).skill;
    r.answer = (q) => (q.messages.at(-1).role === "tool" ? say("Done.") : (q.tools || []).some((t) => t.function.name === "skill") ? say("", [{ id: "k1", type: "function", function: { name: "skill", arguments: JSON.stringify({ skill: "my way" }) } }]) : say("Ok."));
    await r.send("gloopy-main", "do it"); await r.until("gloopy-main"); assert.ok(r.seen.some((q) => /Say it in rhyme/.test(JSON.stringify(q.messages)))); assert.equal((await r.json("mate-skills/" + s.id)).skill.uses, 1);
  } finally { r.stop(); }
});

test("in a team: its own list for each seat, the team's skill read from the team, off only for oneself, gone with the seat", async () => {
  const w = world(); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), at = await w.join(t, ana, mia), o = { team: t.id }, url = "/team/" + t.id; await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
    await member(w.env, mia.id, "active", w.clock()); // (a plan of their own, for Personal)
    const M = "/mate-skills", mine = (await mia.post(M, { name: "At home", text: "Home." })).d.skill, work = (await mia.post(M, { name: "At work", text: "Work." }, o)).d.skill;
    assert.deepEqual((await mia.get(M)).d.skills.map((s) => s.name), ["At home"]); assert.deepEqual((await mia.get(M, o)).d.skills.map((s) => s.name), ["At work"]); assert.equal((await mia.get(M + "/" + mine.id, o)).status, 404); assert.equal((await mia.get(M + "/" + work.id)).status, 404);
    await ana.post(url + "/skill", { name: "house-style", description: "How we write", body: "Write short." });
    const s = (await mia.get(M, o)).d.skills.find((x) => x.team); assert.deepEqual({ ...s, at: 0, editedAt: 0 }, { id: "team-house-style", name: "house-style", when: "How we write", by: "Sunny Shop", mine: false, team: true, reviewed: false, edited: false, on: true, at: 0, editedAt: 0, usedAt: 0, uses: 0, files: 0, rev: 1 });
    assert.equal((await mia.get(M + "/" + s.id, o)).d.skill.text, "Write short."); assert.ok(!(await mia.get(M)).d.skills.some((x) => x.team)); assert.equal((await mia.get(M + "/" + s.id)).status, 404);
    for (const [m, b] of [["PUT", { name: "x", text: "y", rev: 1 }], ["DELETE"]]) { const r = await mia.call(m, M + "/" + s.id, b, o); assert.equal(r.status, 409); assert.match(r.d.error, /admin looks after/); }
    const B = w.bucket, told = async (p) => (await S.skillsForMate(B, p)).map((x) => x.name); assert.deepEqual(await told(at.place), ["At work", "house-style"]);
    assert.equal((await mia.post(M + "/" + s.id + "/on", { on: false }, o)).d.on, false); assert.deepEqual(await told(at.place), ["At work"]); assert.equal((await mia.get(M, o)).d.skills.find((x) => x.team).on, false); assert.ok((await ana.get(M, o)).d.skills.find((x) => x.team).on, "only for themselves");
    await mia.post(M + "/" + s.id + "/on", { on: true }, o); await mia.post(M, { name: "House-Style", text: "My own." }, o); assert.deepEqual((await S.skillsForMate(B, at.place)).map((x) => x.text), ["My own.", "Work."], "one's own of the same name comes first");
    await ana.post(url + "/skill", { name: "house-style", on: false }); assert.ok(!(await mia.get(M, o)).d.skills.some((x) => x.team), "off for everybody"); assert.equal((await mia.post(M + "/" + s.id + "/on", { on: true }, o)).status, 404);
    // Removed: out at once, their work stays with the team; the team deleted: erased with the place, and nothing of theirs at home.
    await ana.post(url + "/remove", { uid: mia.id }); assert.equal((await mia.get(M, o)).status, 403); assert.ok(B.keys("coder/" + at.place + "/mate-skill").length);
    await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(15 * DAY); for (let i = 0; i < 6; i++) await eraseDue(w.env); assert.equal(B.keys("coder/" + at.place + "/mate-skill").length, 0); assert.equal((await mia.get(M)).d.skills.length, 1);
    assert.deepEqual((await ownerSkills(B, mia.id)).filter((x) => !x.ours), []);
  } finally { w.end(); }
});
test("teams off: nothing of a team is seen; signed out: nothing at all", async () => {
  const w = world({ teams: "off", plans: false }); try {
    const ana = w.as("ana"), r = (await ana.get("/mate-skills")).d; assert.equal(r.ok, true); assert.doesNotMatch(JSON.stringify({ ...r, market: [] }), /team|seat|plan/i);
    const x = await w.fetch(new Request("https://coder.test/api/coder/mate-skills")); assert.equal(x.status, 401);
  } finally { w.end(); }
});
test("deleting the account takes the skills, their files and what waited; the Marketplace's counts stay", async () => {
  const { planFor } = await import("../src/coder-account-delete.mjs"), U = "6c656f78-7878-4aaa-8aaa-6c656f787878", { b } = shaky(), p = person(b, U), eve = person(b, "u2");
  await p.make({ files: [(await p.up("a.txt")).file.id] }); await p.up("w.txt"); await p.call("POST", "/market/budget-check/add"); await eve.make(); const s = (await p.list()).skills[0]; await S.countUses(b, U, { [s.id]: 1 });
  const keys = JSON.stringify(await planFor({ CODER_BUCKET: b }, b, U, "u1@x.y")), have = b.keys("coder/" + U + "/mate-skill"); assert.ok(have.length >= 6); for (const k of have) assert.ok(keys.includes(k), k); assert.ok(!keys.includes("mate-market") && !keys.includes("coder/u2/"));
  const { ACCOUNT_DIRS } = await import("../delete-cloud-chats.mjs"); for (const k of have.filter((x) => x.split("/").length > 3)) assert.ok(ACCOUNT_DIRS.has(k.split("/")[2]), k);
});
