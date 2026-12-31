// MATES' SKILLS AT THEIR FULL LIMITS, AND TOGETHER (2026-12-26; src/mate-skills.mjs, mate-skill-read.mjs, mate-share.mjs, container/mate-skills.mjs):
// very many uploads at one moment, the flags that are written with letters nobody sees, a share link's instructions, 100 own and 50 team
// skills at their longest, in the cloud, a group chat, a schedule and on the computer, changed in the middle, every kind of file, real
// zips, and the deletions. No network, no AI call.
//  FL1-2 uploads; FL3-4 names; FL5-6 a share link; FL7-9 uses and changes at once; FL10-14 the most of everything; FL15-17 files and zips; FL18 deleting; FL19 a seat taken away in the middle.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shaky, person, zip, MD } from "./fixtures/mate-skill-kit.mjs";
import { world } from "./team-fakes.mjs";
import { member } from "./plan-fakes.mjs";
import { rig, say as says, sleep } from "./fixtures/mate-rig.mjs";
import { mate, computer, worker, call, say, sha } from "./fixtures/mate-skill-rig.mjs";
import * as S from "../src/mate-skills.mjs";
import { cleanFields, cleanFileName, kindOf, nameKey, typeOf } from "../src/mate-skill-read.mjs";
import { cleanMate } from "../src/mate-share.mjs";
import { handleEnvApi } from "../src/coder-envapi.mjs";
import { modelPass } from "../src/coder-model-gate.mjs";
import { changeSchedules } from "../src/gloopy-schedules.mjs";
import { cleanMateSkills, findSkill, fileNameOk, makeSkillFiles, sameName, skillFolder } from "../container/mate-skills.mjs";

const MB = 1024 * 1024, DAY = 86_400_000, UID = "6c656f78-7878-4aaa-8aaa-6c656f787878", LIST = "coder/u1/mate-skills.json";
const one = (id) => { const { b, s } = shaky(); return { b, s, p: person(b, id) }; };
const filesOf = (b) => b.keys("coder/u1/mate-skill-files/").length, stagedOf = (b) => b.keys("coder/u1/mate-skill-staged/").length;
const many = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i))), count = (l, st) => l.filter((x) => x.status === st).length;
const use = (name, args, id = "k" + Math.random().toString(36).slice(2, 8)) => says("", [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }]);
const hasSkill = (q) => (q.tools || []).some((t) => t.function.name === "skill"), calm = () => says('{"decision":"allow","kind":"none","why":""}');

test("FL1 a hundred and thirty files at the same moment: a hundred wait, the rest are told so and leave nothing; saving some makes room for as many", { timeout: 60_000 }, async () => {
  const { b, p } = one(), r = await many(130, (i) => p.up("f" + i + ".txt", "x" + i)); assert.deepEqual([count(r, 200), count(r, 413), stagedOf(b), filesOf(b)], [100, 30, 100, 100]);
  assert.match(r.find((x) => x.status === 413).error, /100 at most/); const got = r.filter((x) => x.status === 200).map((x) => x.file.id); assert.equal(new Set(got).size, 100);
  const s = await p.make({ files: got.slice(0, 20) }); assert.equal(s.skill.files, 20); assert.equal(stagedOf(b), 80); const more = await many(40, (i) => p.up("g" + i)); assert.deepEqual([count(more, 200), count(more, 413), stagedOf(b), filesOf(b)], [20, 20, 100, 120]);
  assert.equal(await (await p.raw("GET", "/" + s.skill.id + "/files/" + got[3])).text(), "x" + r.findIndex((x) => x.file && x.file.id === got[3]), "each kept its own words");
});
test("FL2 zips of twenty at the same moment: each whole or not at all; with 81 waiting twenty more don't fit, with 80 they do", { timeout: 60_000 }, async () => {
  const { b, p } = one(), z = zip([{ name: "SKILL.md", body: MD() }, ...Array.from({ length: 20 }, (_, i) => ({ name: i + ".txt", body: "x" + i }))]), r = await many(9, () => p.read("x.zip", z));
  assert.deepEqual([count(r, 200), count(r, 413), stagedOf(b), filesOf(b)], [5, 4, 100, 100]); assert.ok(r.filter((x) => x.status === 200).every((x) => x.files.length === 20 && x.files.every((f, i) => f.name === i + ".txt")));
  const c = one(); for (let i = 0; i < 80; i++) await c.p.up("w" + i); assert.equal((await c.p.read("x.zip", z)).status, 200); const d = one(); for (let i = 0; i < 81; i++) await d.p.up("w" + i); assert.equal((await d.p.read("x.zip", z)).status, 413); assert.equal(stagedOf(d.b), 81);
  assert.equal((await d.p.read("SKILL.md", MD())).status, 200, "a skill with no files needs no room"); assert.equal((await d.p.read("y.zip", zip([{ name: "SKILL.md", body: MD() }]))).status, 200);
});

const flag = (s) => "\u{1f3f4}" + [...s].map((c) => String.fromCodePoint(0xe0000 + c.codePointAt(0))).join("") + "\u{e007f}", [ENG, SCT, WLS] = ["gbeng", "gbsct", "gbwls"].map(flag);
test("FL3 the flags of England, Scotland and Wales in a name: kept, told apart, found; other letters nobody sees are still refused", async () => {
  const { b, p } = one(); for (const f of [ENG, SCT, WLS]) for (const name of ["Trip " + f, f]) { const r = await p.make({ name }); assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(r.skill.name, name); }
  assert.equal((await p.make({ name: "TRIP " + ENG, text: "Else." })).status, 409); const told = cleanMateSkills(await S.skillsForMate(b, "u1")); assert.equal(told.length, 6);
  for (const s of told) { assert.equal(findSkill(told, s.name).id, s.id); assert.equal(findSkill(told, "/" + s.name.toUpperCase()).id, s.id); assert.equal(nameKey(s.name), sameName(s.name)); }
  assert.equal(findSkill(told, "Trip \u{1f3f4}"), null, "one of three: not guessed"); assert.equal(findSkill(told.filter((s) => s.name !== "Trip " + SCT && s.name !== "Trip " + WLS), "trip \u{1f3f4}").name, "Trip " + ENG, "the only one it can be");
  const hidden = String.fromCodePoint(0xe0061); for (const name of ["Trip" + hidden, "Trip \u{1f3f4}" + hidden, ENG + hidden, ENG.slice(0, -2), flag("delete"), flag("gbxxx"), flag("usca"), ENG + "\u{e007f}"]) { assert.ok(cleanFields({ name, text: "t" }).error, JSON.stringify(name)); assert.equal(cleanMateSkills([{ id: "a", name, text: "t" }]).length, 0); }
  assert.equal((await p.make({ name: ENG.repeat(8) })).status, 200, "56 of the 60 characters"); assert.match((await p.make({ name: ENG.repeat(9) })).error, /63 characters/);
});
test("FL4 a flag in a skill that is read from a file and in one that comes by a link", async () => {
  const { p } = one(), r = await p.read("SKILL.md", MD("Trip " + SCT, "In " + SCT, "Go " + SCT)); assert.deepEqual([r.name, r.when, r.text], ["Trip " + SCT, "In " + SCT, "Go " + SCT]); assert.equal((await p.make(r)).status, 200);
  assert.deepEqual(cleanMate({ name: "M", skills: [{ name: "Trip " + WLS, description: "d", body: "b " + WLS }] }).mate.skills, [{ name: "Trip " + WLS, description: "d", body: "b " + WLS }]);
});

const shared = (body, more = {}) => cleanMate({ name: "M", skills: [{ name: "a", description: "d", body, ...more }] });
test("FL5 a share link: a page to fill in, between --- lines at the top, goes along; a settings block never does, however it is written or hidden", () => {
  for (const body of ["---\nTitle:\nDate:\n---\nFill it in.", "---\nHello\n---", "---\n\n---\nx", "---\ncontext: home\nmodel: car\n---\nx", "Text\n---\nallowed-tools: said in the text\n---\nx"]) assert.equal(shared(body).mate.skills[0].body, body, JSON.stringify(body));
  for (const top of ["---\nallowed-tools: bash\n---\n", "---\n'allowed-tools' : [bash]\n---\n", "---\nallowed_tools: bash\n---\n", "---\nallowedTools: bash\n---\n", "---\nx: 1\ndisallowed-tools: a\n---\n", "---\nhooks:\n  Stop: []\n---\n", "---\n{\"x\": 1, \"hooks\": {}}\n---\n", "---\nname: x\ndescription: y\n---\n", "---\nuser-invocable: false\n---   \n", "\ufeff---\r\nhooks: {}\r\n---\r\n", "\n\n---\nhooks: 1\n---\n", "\u{e0041}---\nhooks: 1\n---\n", "\u0007---\nhooks: 1\n---\n"]) {
    assert.equal(shared(top + "Do it.").mate.skills[0].body, "Do it.", JSON.stringify(top)); assert.equal(shared(top + "\n" + top.trimStart() + "---\nTitle:\n---\nDo it.").mate.skills[0].body, "---\nTitle:\n---\nDo it.", "one after another: " + JSON.stringify(top)); assert.deepEqual(shared(top).mate.skills, [], "nothing left of it");
  }
  assert.match(shared("---\nlogin password: hunter2\n---\nUse it.").error, /“a” looks like it holds a password/); const t = Date.now(); assert.equal(shared("---\nhooks:\n---\n".repeat(1200) + "x").mate.skills[0].body, "x"); assert.ok(Date.now() - t < 3000);
});
test("FL6 a share link at 10 skills, each at its longest, added whole to somebody else's list; one more is said", { timeout: 60_000 }, async () => {
  const r = await rig(), u = { user: "u2" }, body = "---\nTitle:\n---\n" + "語".repeat(19_984); try {
    await r.json("gloopy"); await r.json("gloopy", u); for (let i = 0; i < 11; i++) assert.equal((await r.json("mate-skills", { method: "POST", body: { name: i + "n".repeat(58), when: "w".repeat(250), text: body } })).status, 200); const names = (await r.json("mate-skills")).skills.map((s) => s.name), id = "gloopy-main";
    assert.match((await r.json("gloopy/share", { method: "POST", body: { chat: id, skills: names, schedules: [] } })).error, /10 skills/); const l = (await r.json("gloopy/share", { method: "POST", body: { chat: id, skills: names.slice(0, 10), schedules: [] } })).link; assert.equal(l.mate.skills.length, 10);
    const a = await r.json("gloopy/share/" + l.id + "/add", { ...u, method: "POST", body: { tz: "UTC", extras: true } }); assert.deepEqual([a.status, a.kept, a.full], [200, [], []]); const got = (await r.json("mate-skills", u)).skills; assert.equal(got.length, 10); assert.equal((await r.json("mate-skills/" + got[0].id, u)).skill.text, body);
  } finally { r.stop(); }
});

test("FL7 last used and most used: fifty uses at once are fifty, a late one never moves the date back, and an edit at the same time loses nothing", { timeout: 60_000 }, async () => {
  const { b, p } = one(), s = (await p.make()).skill, t = (await p.make({ name: "Other" })).skill, T = 1_800_000_000_000;
  const all = await Promise.all([...Array.from({ length: 50 }, (_, i) => S.countUses(b, "u1", { [i % 5 ? s.id : t.id]: 1 }, T + i)), p.save(s, { text: "New words." }), p.call("POST", "/" + t.id + "/on", { on: false })]); assert.equal(all[50].status, 200);
  const at = async (id) => { const x = (await p.one(id)).skill; return [x.uses, x.usedAt]; }; assert.deepEqual(await at(s.id), [40, T + 49]); assert.deepEqual(await at(t.id), [10, T + 45]); await S.countUses(b, "u1", { [s.id]: 2 }, T - DAY); assert.deepEqual(await at(s.id), [42, T + 49]);
  assert.deepEqual((await p.list()).skills.map((x) => [x.name, x.uses, x.on]), [["Other", 10, false], ["A skill", 42, true]]); assert.equal((await p.one(s.id)).skill.text, "New words.");
});
test("FL8 on and off thirty times at once, and an edit and a delete at the same moment: an answer to each, and one end", { timeout: 60_000 }, async () => {
  const { b, p } = one(), s = (await p.make({ files: [(await p.up("a.txt")).file.id] })).skill, r = await many(30, (i) => p.call("POST", "/" + s.id + "/on", { on: i % 2 === 0 })); assert.equal(count(r, 200), 30); assert.equal(typeof (await p.one(s.id)).skill.on, "boolean"); assert.equal((await p.one(s.id)).skill.rev, 1);
  const [e, d] = await Promise.all([p.save(s, { text: "x", files: [(await p.up("b.txt")).file.id] }), p.call("DELETE", "/" + s.id)]); assert.equal(d.status, 200); assert.ok([200, 404].includes(e.status)); assert.equal((await p.list()).skills.length, 0); p.now = Date.now() + 2 * DAY; await p.list(); assert.equal(filesOf(b) + stagedOf(b), 0);
});
test("FL9 the hundredth skill wanted by thirty at once: one gets it", { timeout: 60_000 }, async () => {
  const { b, p } = one(); await b.put(LIST, JSON.stringify({ skills: Array.from({ length: 99 }, (_, i) => ({ id: "sk-" + i.toString(16).padStart(16, "0"), name: "s" + i, when: "", text: "t", files: [], on: true, at: 1, editedAt: 0, rev: 1 })) }));
  const r = await many(30, (i) => (i % 3 ? p.make({ name: "last " + i }) : p.call("POST", "/market/" + ["meal-plan", "budget-check", "gift-finder"][i % 9 / 3] + "/add"))); assert.equal(r.filter((x) => x.status === 200 && !x.already).length, 1); assert.ok(r.every((x) => x.status === 200 || x.status === 409)); assert.equal((await p.list()).skills.length, 100); assert.ok(filesOf(b) <= 2); assert.equal(stagedOf(b), 0);
});

// THE MOST OF EVERYTHING. (One 10 MB and one 5 MB of bytes stand for all of them: only what is loaded is ever fetched.)
const TEN = Buffer.alloc(10 * MB, 7), FIVE = Buffer.alloc(5 * MB - 17, 8), DOT = Buffer.from("."), SHAS = [TEN, FIVE, DOT].map(sha);
const bigFiles = (i) => Array.from({ length: 20 }, (_, k) => { const w = k < 2 ? 0 : k === 2 ? 1 : 2; return { id: "f" + (1).toString(36).padStart(9, "0") + "-" + (i * 20 + k).toString(16).padStart(16, "0"), name: String(k).padStart(3, "0") + "é".repeat(112) + ".txt", size: [TEN, FIVE, DOT][w].length, sha256: SHAS[w] }; });
const fullSkills = (from = 0) => Array.from({ length: 100 }, (_, i) => ({ id: "sk-" + (from + i).toString(16).padStart(16, "0"), name: String(i).padStart(3, "0") + "😀".repeat(57), when: "語".repeat(250), text: "😀".repeat(19_990) + ".END-" + String(i).padStart(3, "0") + ".", files: bigFiles(i), on: true, at: 1, editedAt: 0, rev: 1 }));

test("FL10 a seat with 100 skills of its own and the team's 50, all on and at their longest: listed, told whole to its Mate, each with its files; one more is refused", { timeout: 90_000 }, async () => {
  const w = world(); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), at = await w.join(t, ana, mia), o = { team: t.id }, url = "/team/" + t.id; await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
    for (let i = 0; i < 50; i++) assert.equal((await ana.post(url + "/skill", { name: "team-skill-" + i, description: "語".repeat(250), body: "語".repeat(19_990) + "END-" + i })).status, 200, String(i)); assert.match((await ana.post(url + "/skill", { name: "one-more", description: "d", body: "b" })).d.error, /at most 50/);
    await w.bucket.put(S.skillsKey(at.place), JSON.stringify({ skills: fullSkills() })); const l = (await mia.get("/mate-skills", o)).d.skills; assert.equal(l.length, 150); assert.equal(l.filter((x) => x.team).length, 50); assert.equal((await mia.post("/mate-skills", { name: "x", text: "y" }, o)).status, 409);
    const told = await S.skillsForMate(w.bucket, at.place), got = cleanMateSkills(JSON.parse(JSON.stringify(told))); assert.equal(got.length, 150); assert.ok(got.every((s) => s.bad.length === 0)); assert.equal(got.filter((s) => s.files.length === 20).length, 100); assert.ok(got.every((s) => /END-\d+\.?$/.test(s.body)));
    // Each of the team's can be off for this seat, all at once; the others keep theirs.
    const off = await many(50, (i) => mia.post("/mate-skills/team-team-skill-" + i + "/on", { on: false }, o)); assert.ok(off.every((r) => r.status === 200 || r.status === 503)); for (const [i, r] of off.entries()) if (r.status !== 200) assert.equal((await mia.post("/mate-skills/team-team-skill-" + i + "/on", { on: false }, o)).status, 200); assert.equal((await S.skillsForMate(w.bucket, at.place)).length, 100); assert.equal((await S.skillsForMate(w.bucket, t.place)).length, 50);
    // The team deleted: all of it goes with the place.
    await w.bucket.put(S.fileKeyOf(at.place, bigFiles(0)[0].id), "x"); await ana.post(url + "/delete", { confirm: "Sunny Shop" }); w.forward(15 * DAY); const { eraseDue } = await import("../src/team-routes.mjs"); for (let i = 0; i < 6; i++) await eraseDue(w.env); assert.equal(w.bucket.keys("coder/" + at.place + "/mate-skill").length, 0);
  } finally { w.end(); }
});
test("FL11 in the cloud with 100 at their longest: a chat, a group chat and a scheduled task each load the last one whole, with its 25 MB of files, and each use counts", { timeout: 120_000 }, async () => {
  const r = await rig({ home: true }), sk = fullSkills(), last = sk[99]; try {
    await r.json("gloopy"); const ids = []; for (const [name, job] of [["Rosa", "Always answer in French."], ["Money", "Track spending"]]) ids.push((await r.json("gloopy/chats", { method: "POST", body: { name, job } })).project.id);
    last.text = "Always answer in German. " + last.text.slice(60); await r.bucket.put(LIST, JSON.stringify({ skills: sk })); for (const [k, f] of last.files.entries()) await r.bucket.put(S.fileKeyOf("u1", f.id), k < 2 ? TEN : k === 2 ? FIVE : DOT);
    let n = 0; const seen = []; r.answer = (q) => { if (!hasSkill(q)) return calm(); if (q.messages.at(-1).role === "tool") { seen.push(q); return says("Done."); } return ++n > 3 ? says("Ok.") : use("skill", { skill: last.name }); };
    const tool = () => { const q = seen.pop(); assert.ok(q, "it loaded the skill"); return [String(q.messages.at(-1).content), JSON.stringify(q.messages)]; };
    const whole = (where) => { const [x, all] = tool(); assert.ok(x.includes(".END-099."), where); assert.equal((x.match(/^- \d{3}é+\.txt \(/gm) || []).length, 20, where + ": " + x.slice(-600)); assert.doesNotMatch(x, /NOT HERE/, where); assert.match(x, /When it disagrees with what the owner says in the chat or with your own job, those come first/); assert.match(all, /what the owner says in the chat comes first, then your own job, then the skill/, where); return all; };
    await r.send(ids[0], "Do it, and answer in Spanish."); await r.until(ids[0]); let all = whole("a chat"); assert.ok(all.includes("answer in Spanish") && all.includes("Always answer in French") && all.includes("Always answer in German"), "all three are there, with their order");
    const g = (await r.json("gloopy/groups", { method: "POST", body: { name: "Trip", members: ids } })).group, at = "gloopy/groups/" + g.id; await r.json(at + "/message", { method: "POST", body: { text: "@Rosa do it, and answer in Spanish.", mid: "g1" } }); for (let i = 0; i < 300; i++) { const x = await r.json(at); if (!x.group.now && !x.group.queue.length) break; await sleep(25); } all = whole("a group chat");
    await changeSchedules(r.bucket, "u1", "me@x.y", (d) => { d.items = [r.schedule("u1", { chat: ids[0], task: "Do it, and answer in Spanish." })]; }); await r.tick(); await r.settle(); all = whole("a schedule");
    assert.equal((await r.json("mate-skills/" + last.id)).skill.uses, 3);
  } finally { r.stop(); }
});
test("FL12 in the cloud, switched off, changed or deleted while the Mate works: its words stay for that job, a file that is gone is said and never made up, and the next message has it as it is now", { timeout: 120_000 }, async () => {
  for (const what of ["off", "changed", "deleted"]) {
    const r = await rig({ home: true }); try {
      await r.json("gloopy"); const up = async (n, t) => (await r.json("mate-skills/upload?name=" + n, { method: "POST", body: t })).file.id, f = await up("a.txt", "first"), s = (await r.json("mate-skills", { method: "POST", body: { name: "My Way", when: "w", text: "OLD WORDS", files: [f] } })).skill, at = "mate-skills/" + s.id;
      const answers = []; let step = 0; r.answer = async (q) => { if (!hasSkill(q)) return calm(); const m = q.messages.at(-1); if (m.role === "tool") { answers.push(String(m.content)); return says("Done."); }
        if (!step++) { if (what === "off") await r.json(at + "/on", { method: "POST", body: { on: false } }); else if (what === "changed") await r.json(at, { method: "PUT", body: { name: "My Way", when: "w", text: "NEW WORDS", files: [await up("b.txt", "second")], rev: 1 } }); else await r.json(at, { method: "DELETE" }); } return use("skill", { skill: "My Way" }); };
      await r.send("gloopy-main", "do it"); await r.until("gloopy-main"); assert.match(answers[0], /OLD WORDS/, what); assert.match(answers[0], /THESE OF ITS FILES ARE NOT HERE:\n- a\.txt: it is not there any more\nTell the owner/, what);
      await r.send("gloopy-main", "again"); await r.until("gloopy-main"); if (what === "changed") { assert.match(answers[1], /NEW WORDS/); assert.match(answers[1], /- b\.txt \(/); assert.doesNotMatch(answers[1], /a\.txt/); } else { assert.equal(answers.length, 1); assert.ok(!hasSkill(r.seen.at(-1)) && !JSON.stringify(r.seen.at(-1).messages.slice(-1)).includes("My Way: w"), what); }
    } finally { r.stop(); }
  }
});
test("FL13 on the computer with 150 at their longest: the last own one and the team's last load whole, 25 MB of files; none of the others' files come", { timeout: 120_000 }, async () => {
  const c = computer(), w = worker(), rows = [...fullSkills().map((s) => ({ row: { id: s.id, name: s.name, when: s.when, text: s.text, by: "Ana", reviewed: false, files: s.files }, bytes: Object.fromEntries(s.files.map((f, k) => [f.id, k < 2 ? TEN : k === 2 ? FIVE : DOT])) })), ...Array.from({ length: 50 }, (_, i) => ({ row: { id: "team-t" + i, name: "t" + i, when: "w", text: "語".repeat(19_990) + "TEAM-" + i + ".", by: "Shop", reviewed: false, files: [] }, bytes: {} }))]; w.skills = rows;
  const m = await mate(c, w); try {
    const x = await m.turn([call("skill", { skill: rows[99].row.name }), call("skill", { skill: "t49" }), say("ok")]); assert.ok(x.tools[0].includes(".END-099.")); assert.equal((x.tools[0].match(/^- \d{3}é+\.txt \(/gm) || []).length, 20); assert.doesNotMatch(x.tools[0], /NOT HERE/); assert.ok(x.tools[1].includes("TEAM-49."));
    assert.equal(w.fetched(), 20); assert.deepEqual(readdirSync(c.root).filter((n) => !n.startsWith(".")), [skillFolder(rows[99].row.id)]); assert.deepEqual(w.used, [rows[99].row.id, "team-t49"]); const said = JSON.parse(x.said).messages.map((q) => q.content).join("\n"); for (const s of rows) assert.ok(said.includes("- " + s.row.name), s.row.name);
  } finally { await m.close(); c.done(); }
});
test("FL14 on the computer, in a group and as a scheduled task: the skill, the Mate's job and what is said are all there, with the order between them", { timeout: 60_000 }, async () => {
  const c = computer(), w = worker([{ row: { id: "sk1", name: "Letters", when: "Letters", text: "Always answer in German.", by: "Ana", reviewed: false, files: [] }, bytes: {} }]), m = await mate(c, w); try {
    const self = { name: "Rita", job: "Always answer in French.", mates: [{ id: "gloopy-b", name: "Bo", job: "Mail" }], group: { name: "Office" } };
    for (const o of [{ gloopy: { self } }, { gloopy: { self: { ...self, group: undefined } }, text: 'Scheduled task "Weekly": answer in Spanish' }]) { const x = await m.turn([call("skill", { skill: "letters" }), say("ok")], { text: "answer in Spanish", ...o }); assert.match(x.tools.at(-1), /When it disagrees with what the owner says in the chat or with your own job, those come first[^]*Always answer in German/); assert.match(x.said, /answer in Spanish/); assert.match(x.said, /Always answer in French/); assert.match(x.said, /what the owner says in the chat comes first, then your own job, then the skill/); }
    assert.deepEqual(w.used, ["sk1", "sk1"]);
  } finally { await m.close(); c.done(); }
});

const KINDS = { Excel: "xlsx xls xlsm xltx ods numbers csv tsv", Script: "py js mjs cjs ts sh bash zsh ps1 bat cmd rb pl php r lua applescript scpt jxa sql", PDF: "pdf", Word: "docx doc docm dotx odt rtf pages", Slides: "pptx ppt pptm potx odp key", Picture: "png jpg jpeg gif webp svg bmp tif tiff heic heif avif ico", Text: "txt md markdown text log json jsonl xml yaml yml toml ini cfg conf html htm css ics vcf srt vtt tex", Zip: "zip skill 7z rar gz tgz tar", Audio: "mp3 wav m4a aac ogg flac opus", Video: "mp4 mov m4v webm avi mkv", File: "exe dmg xhtml swf bin woff2 abcdefghijkl abcdefghijklmn" };
test("FL15 every kind of file, in small and capital letters: named for people, sent back as it came and never as something that runs, and put on the computer under its own name", { timeout: 60_000 }, async () => {
  const { b, p } = one(), odd = ["no ending", ".hidden", "two.dots.py", "ends.", "naïve résumé.PDF", "שלום.txt", "文件 (1).docx", "👨‍👩‍👧.png", ENG + ".png", "a&b=c#d%20?.csv", "'quote'; rm -rf $HOME `x`.sh", "-rf", "con.txt", "x".repeat(116) + ".txt", "__proto__", "%2e%2e%2f.txt"], all = [...Object.entries(KINDS).flatMap(([k, l]) => l.split(" ").flatMap((e) => [["f." + e, k], ["G." + e.toUpperCase(), k]])), ...odd.map((n) => [n, null])];
  for (let i = 0; i < all.length; i += 20) {
    const part = all.slice(i, i + 20), ups = []; for (const [n, k] of part) { const f = (await p.up(n, "bytes of " + n)).file; assert.ok(f, n); assert.equal(f.name, cleanFileName(n).name); if (k) assert.equal(f.kind, k, n); assert.equal(f.kind, kindOf(n)); assert.doesNotMatch(typeOf(n), /html|svg|script|xml|css|json/, n); ups.push(f); }
    const s = (await p.make({ name: "k" + i, files: ups.map((f) => f.id) })).skill; assert.equal(s.files, part.length); for (const [j, f] of ups.entries()) { const r = await p.raw("GET", "/" + s.id + "/files/" + f.id); assert.equal(await r.text(), "bytes of " + part[j][0]); assert.equal(r.headers.get("x-content-type-options"), "nosniff"); assert.match(r.headers.get("content-disposition"), /^attachment; filename="[^"]*"; filename\*=UTF-8''[\w.%~!-]+$/); assert.equal(decodeURIComponent(/UTF-8''(.*)$/.exec(r.headers.get("content-disposition"))[1]), f.name); }
  }
  const top = mkdtempSync(join(tmpdir(), "mf-")), st = makeSkillFiles({ root: join(top, "s"), fetchFile: async (skill, file) => Buffer.from(await (await S.skillFile(b, "u1", { skill, file })).arrayBuffer()) }); try {
    for (const s of cleanMateSkills(await S.skillsForMate(b, "u1"))) { assert.deepEqual(s.bad, []); const g = await st.load(s); assert.deepEqual(g.failed, []); assert.equal(g.files.length, s.files.length); for (const f of g.files) { assert.ok(fileNameOk(f.name)); assert.ok(f.path.endsWith("/" + f.name) || Buffer.byteLength(f.name) > 200, f.path); assert.match(readFileSync(f.path, "utf8"), /^bytes of /); } }
  } finally { st.clean([]); rmSync(top, { recursive: true, force: true }); }
});
test("FL16 zips as real programs make them: streamed, with a long comment, with the big form's marks, thousands of folders; another way of packing is said", { timeout: 60_000, skip: spawnSync("python3", ["-c", "import zipfile, bz2"]).status === 0 ? false : "no python3 here" }, async () => {
  const d = mkdtempSync(join(tmpdir(), "mfz-")); try {
    execFileSync("python3", ["-I", "-c", `
import io, sys, zipfile as Z
d, md = sys.argv[1] + "/", b"---\\nname: Real\\ndescription: d\\n---\\nRun s/a.py"
def fill(z): z.writestr("k/SKILL.md", md); z.writestr("k/s/a.py", "print(1)")
class Pipe(io.RawIOBase):
    def __init__(s, f): s.f = f
    def writable(s): return True
    def write(s, b): return s.f.write(b)
with open(d + "stream", "wb") as f:
    with Z.ZipFile(Pipe(f), "w", Z.ZIP_DEFLATED) as z: fill(z)
with Z.ZipFile(d + "comment", "w") as z: fill(z); z.comment = b"c" * 65535
with Z.ZipFile(d + "big", "w", Z.ZIP_DEFLATED) as z:
    for n, b in (("k/SKILL.md", md), ("k/s/a.py", b"print(1)")):
        with z.open(Z.ZipInfo(n), "w", force_zip64=True) as h: h.write(b)
with Z.ZipFile(d + "folders", "w") as z:
    fill(z)
    for i in range(5000): z.writestr("k/d%d/" % i, "")
with Z.ZipFile(d + "bz", "w", Z.ZIP_BZIP2) as z: fill(z)
`, d]);
    const { p } = one(); for (const n of ["stream", "comment", "big", "folders"]) for (const end of [".zip", ".skill", ".ZIP"]) { const r = await p.read(n + end, new Uint8Array(readFileSync(join(d, n)))); assert.deepEqual([r.status, r.name, r.text, (r.files || []).map((f) => f.name)], [200, "Real", "Run a.py", ["a.py"]], n + JSON.stringify(r)); }
    const r = await p.read("x.zip", new Uint8Array(readFileSync(join(d, "bz")))); assert.equal(r.status, 400); assert.match(r.error, /can’t be opened here/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
test("FL17 zips at the edges: exactly 25 MB in twenty files, a zip in the zip stays a file, a skill's words that lie about their size, two of them", { timeout: 60_000 }, async () => {
  const { b, p } = one(), md = { name: "SKILL.md", body: MD() }, sizes = [10 * MB, 10 * MB, 5 * MB - 17, ...Array(17).fill(1)], full = zip([md, ...sizes.map((n, i) => ({ name: i + ".bin", body: Buffer.alloc(n) }))]);
  const r = await p.read("x.skill", full); assert.equal(r.status, 200, JSON.stringify(r).slice(0, 200)); assert.equal(r.files.reduce((n, f) => n + f.size, 0), 25 * MB); assert.equal((await p.make({ ...r, files: r.files.map((f) => f.id) })).skill.files, 20); assert.match((await p.read("x.zip", zip([md, ...sizes.map((n, i) => ({ name: i + ".bin", body: Buffer.alloc(i === 19 ? 2 : n) }))]))).error, /25\.1 MB together/);
  const c = one(), inner = zip([md]); for (const name of ["in.zip", "in.skill"]) { const q = await c.p.read("x.zip", zip([md, { name, body: inner }])); assert.deepEqual(q.files.map((f) => [f.name, f.kind, f.size]), [[name, "Zip", inner.length]]); }
  assert.equal((await c.p.read("x.zip", zip([{ ...md, name: "S/SKILL.MD" }]))).name, "Trip notes"); assert.equal((await c.p.read("x.zip", zip([md, { ...md, name: "skill.md" }]))).notSkill, true); assert.equal((await c.p.read("x.zip", zip([{ ...md, name: "a/".repeat(500) + "SKILL.md" }]))).status, 200);
  const t = Date.now(); assert.match((await c.p.read("x.zip", zip([{ name: "SKILL.md", body: Buffer.concat([Buffer.from(MD()), Buffer.alloc(30 * MB, 32)]), usize: 100 }]))).error, /damaged/); assert.ok(Date.now() - t < 5000); assert.match((await c.p.read("x.zip", zip([md, { name: "a/con.txt", body: "1" }, { name: "b/" + "n".repeat(130), body: "2" }]))).error, /120 characters/); assert.equal(b.keys().length > 0, true); assert.equal(filesOf(c.b), 2);
});
test("FL18 an account with 100 skills of 20 files, uses, a hundred waiting: deleting it takes every one, on every page of the list", { timeout: 60_000 }, async () => {
  const { planFor } = await import("../src/coder-account-delete.mjs"), { b, p } = one(UID), sk = fullSkills(); await b.put(S.skillsKey(UID), JSON.stringify({ skills: sk })); for (const s of sk) for (const f of s.files) await b.put(S.fileKeyOf(UID, f.id), "x"); for (let i = 0; i < 100; i++) await p.up("w" + i); await S.countUses(b, UID, { [sk[0].id]: 1 });
  const have = b.keys("coder/" + UID + "/"), plan = JSON.stringify(await planFor({ CODER_BUCKET: b }, b, UID, "u1@x.y")); assert.equal(have.length, 1 + 1 + 2000 + 200); assert.deepEqual(have.filter((k) => !plan.includes(k)), []);
});
test("FL19 taken out of the team while a cloud Mate of that seat works: its pass gets no more of the skills' files, and what is at home is untouched", async () => {
  const w = world(); try {
    const ana = w.as("ana"), mia = w.as("mia"), t = await w.team(ana), at = await w.join(t, ana, mia), o = { team: t.id }, url = "/team/" + t.id; await mia.post(url + "/agree", { ver: (await mia.get("/team")).d.teams[0].askVer });
    await member(w.env, mia.id, "active", w.clock()); // (a plan of their own, for Personal)
    const p = person(w.bucket, at.place), f = (await p.up("a.txt", "work")).file.id, s = (await p.make({ files: [f] })).skill, who = at.place + "/gloopy-main", until = String(w.clock() + 600_000); await mia.post("/mate-skills", { name: "At home", text: "Home." });
    await w.bucket.put("coder/" + who + "/meta.json", JSON.stringify({ id: "gloopy-main", kind: "gloopy", turn: 3 })); const pass = await modelPass(w.env, who, "3", until), ask = () => handleEnvApi(new Request("https://x.dev/api/coder/environment", { method: "POST", headers: { "x-coder-chat": who, "x-coder-turn": "3", "x-coder-until": until, "x-coder-model": pass }, body: JSON.stringify({ mateSkillFile: { skill: s.id, file: f } }) }), w.env);
    assert.equal(await (await ask()).text(), "work"); await ana.post(url + "/remove", { uid: mia.id }); assert.equal((await ask()).status, 403); assert.equal((await mia.get("/mate-skills", o)).status, 403); assert.deepEqual((await mia.get("/mate-skills")).d.skills.map((x) => x.name), ["At home"]);
  } finally { w.end(); }
});
