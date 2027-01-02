// HOW MATES USE THEIR SKILLS, TRIED AT THE EDGES (2026-12-26, container/mate-skills.mjs): two chats loading one skill at once, slow and broken
// downloads, a list changed between messages, uses counted once, a skill kept past a summary, and Coder's chats left as they were.
//  MU1-3 the list; MU4-7 the files; MU8-11 the ways to the Worker; MU12-15 on this computer; MU16-19 a summary; MU20 Coder; MU21 a helper.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFileSync, chmodSync, chownSync, mkdtempSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import { accountMateSkills, cleanMateSkills, cloudSkillFetcher, diskName, findSkill, makeSkillFiles, skillsAgain, sameName, fileNameOk } from "../container/mate-skills.mjs";
import { cleanFields, cleanFileName, nameKey } from "../src/mate-skill-read.mjs";
import { gloopySkills, gloopySkillsLine, gloopySkillText, GLOOPY_SKILL_TOOL, GLOOPY_SYSTEM, GLOOPY_TOOLS } from "../container/gloopy-agent.mjs";
import { runCoder } from "../container/coder-agent.mjs";
import { mate, computer, worker, skill, call, say, sha, sleep } from "./fixtures/mate-skill-rig.mjs";

const row = (o = {}) => ({ id: "a1", name: "A", when: "w", text: "t", by: "Ana", reviewed: true, files: [], ...o });
const via = { url: "https://x.dev/api/coder/model", headers: { "x-pass": "p" } };
const made = (id, files) => { const k = skill(id, "S " + id, files); return { s: cleanMateSkills([k.row])[0], bytes: k.bytes }; };
const folder = () => { const top = mkdtempSync(join(tmpdir(), "mu-")); return { top, root: join(top, "skills"), done() { makeSkillFiles({ root: join(top, "skills") }).clean([]); rmSync(top, { recursive: true, force: true }); } }; };

test("MU1 when to use it, at its 250 characters in any alphabet: whole, never half an emoji", () => {
  for (const ch of ["w", "я", "語", "😀"]) { const kept = cleanFields({ name: "A", text: "t", when: ch.repeat(250) }); assert.equal(cleanMateSkills([row({ when: kept.when })])[0].description, ch.repeat(250), ch); }
  const long = cleanMateSkills([row({ when: "a" + "😀".repeat(300) })])[0].description; assert.equal([...long].length, 250); assert.ok(long.isWellFormed());
});
test("MU2 a hundred skills of one's own and the team's beside them: the Mate is told of all", () => {
  const own = (n) => Array.from({ length: n }, (_, i) => row({ id: "sk-" + i, name: "Own " + i })), team = (n) => Array.from({ length: n }, (_, i) => row({ id: "team-t" + i, name: "Team " + i }));
  for (const [a, b, all] of [[99, 1, 100], [100, 1, 101], [100, 50, 150], [101, 50, 150], [100, 51, 150], [0, 50, 50]]) assert.equal(cleanMateSkills([...own(a), ...team(b)]).length, all, a + " and " + b);
  const line = gloopySkillsLine(gloopySkills([...own(100), ...team(50)])); assert.ok(line.includes("- Own 99")); assert.ok(line.includes("- Team 49"));
  // Every one is named at the longest names and words there can be, in any alphabet; the list stays within reach.
  for (const ch of ["w", "語", "😀"]) {
    const full = Array.from({ length: 150 }, (_, i) => row({ id: (i < 100 ? "sk-" : "team-t") + i, name: String(i).padStart(3, "0") + ch.repeat(57), when: ch.repeat(250) })), told = gloopySkillsLine(gloopySkills(full));
    for (const s of full) assert.ok(told.includes("\n- " + s.name), s.name); assert.ok(told.length < 12_000 + 150 * 125 + 1000, String(told.length)); assert.ok(told.isWellFormed());
  }
});
test("MU3 a name or a file's name that can be saved can be used: both sides agree on every character", () => {
  const bad = [];
  for (let c = 32; c < 0x20000; c++) {
    if (c >= 0xd800 && c < 0xe000) continue; const ch = String.fromCodePoint(c);
    for (const n of ["a" + ch + "b", ch]) { const r = cleanFields({ name: n, text: "t" }); if (r.error) continue; if (!cleanMateSkills([row({ name: r.name })]).length || nameKey(r.name) !== sameName(r.name)) bad.push("name " + c.toString(16)); }
    const f = cleanFileName("a" + ch + ".txt"); if (!f.error && !fileNameOk(f.name)) bad.push("file " + c.toString(16));
  }
  assert.deepEqual(bad, []);
  // Names that look alike but are two are two; each is found as itself.
  const near = gloopySkills([row({ id: "1", name: "Report" }), row({ id: "2", name: "Report." }), row({ id: "3", name: "Rероrt" }), row({ id: "4", name: "Reports" }), row({ id: "5", name: "/Report" }), row({ id: "6", name: "“Report”" }), row({ id: "7", name: "Straße" })]);
  assert.equal(near.length, 7); for (const s of near) assert.equal(findSkill(near, s.name).id, s.id, s.name); assert.equal(findSkill(near, "STRASSE").id, "7");
});

// (A skill's folder is closed to writing, so whoever is no administrator opens it before it can go.)
const open = (p) => { for (const e of readdirSync(p, { withFileTypes: true })) if (e.isDirectory()) { try { chmodSync(join(p, e.name), 0o700); } catch { /* somebody else's: an administrator needs none */ } open(join(p, e.name)); } };
test("MU4 two chats load the same skill at the same moment, each in its own process: both get every file", { timeout: 120_000 }, async () => {
  const d = mkdtempSync(join(tmpdir(), "mu4-")), lib = fileURLToPath(new URL("../container/mate-skills.mjs", import.meta.url));
  copyFileSync(lib, join(d, "lib.mjs")); mkdirSync(join(d, "home"));
  writeFileSync(join(d, "go.mjs"), `import { makeSkillFiles, cleanMateSkills } from "./lib.mjs"; import { createHash } from "node:crypto"; import { readFileSync } from "node:fs";
    const bytes = {}, files = []; for (let i = 0; i < 20; i++) { const b = Buffer.from("file " + i); bytes["f" + i] = b; files.push({ id: "f" + i, name: "n" + i + ".py", size: b.length, sha256: createHash("sha256").update(b).digest("hex") }); }
    const [s] = cleanMateSkills([{ id: "sk1", name: "S", text: "t", files }]); let bad = 0; const rest = () => new Promise((ok) => setTimeout(ok, Math.random() * 4));
    for (let r = 0; r < 25; r++) await Promise.all([1, 2, 3].map(async () => { const st = makeSkillFiles({ root: new URL("./home/r" + r, import.meta.url).pathname, fetchFile: async (_s, f) => { await rest(); return bytes[f]; } }); await rest(); const g = await st.load(s); bad += g.failed.length + (20 - g.files.length); for (const f of g.files) if (readFileSync(f.path, "utf8") !== String(bytes[files.find((x) => x.name === f.name).id])) bad++; }));
    process.stdout.write(String(bad));`);
  // (An administrator can write in a closed folder, so there it is run as somebody else.)
  const as = process.getuid && process.getuid() === 0 ? { uid: 65534, gid: 65534 } : {}; if (as.uid) { chmodSync(d, 0o755); chownSync(join(d, "home"), 65534, 65534); }
  const one = () => new Promise((ok) => { const p = spawn(process.execPath, [join(d, "go.mjs")], { cwd: d, env: { PATH: process.env.PATH }, ...as }); let out = "", err = ""; p.stdout.on("data", (x) => { out += x; }); p.stderr.on("data", (x) => { err += x; }); p.on("error", (e) => ok(String(e))); p.on("close", () => ok(out || err)); });
  try { assert.deepEqual(await Promise.all([one(), one()]), ["0", "0"]); } finally { open(d); rmSync(d, { recursive: true, force: true }); }
});
test("MU5 the most a skill can have: 20 files, one of 10 MB, 25 MB together; one byte more is named, the rest is there", async () => {
  const d = folder(), MB = 1024 * 1024, sizes = [10 * MB, 10 * MB, 5 * MB - 17, ...Array(17).fill(1)], bytes = {};
  const files = sizes.map((n, i) => { const b = Buffer.alloc(n, i + 1); bytes["f" + i] = b; return { id: "f" + i, name: "n" + i + ".bin", size: n, sha256: sha(b) }; });
  try {
    const [s] = cleanMateSkills([row({ files })]), got = await makeSkillFiles({ root: d.root, fetchFile: async (_s, f) => bytes[f] }).load(s);
    assert.equal(got.files.length, 20); assert.deepEqual(got.failed, []); assert.deepEqual(got.files.map((f) => statSync(f.path).size), sizes);
    const [over] = cleanMateSkills([row({ files: [...files.slice(0, 19), { ...files[19], size: 2 }] })]); assert.deepEqual([over.files.length, over.bad], [19, ["n19.bin"]]);
  } finally { d.done(); }
});
test("MU6 names a disk can't hold never land on another file's, however the others are called", async () => {
  const d = folder(), long = "я".repeat(110) + ".py", a = made("s1", { "file-3.py": "one", "file-3-file-3.py": "two", [long]: "three", "file-3-2.py": "four", [long.replace("я", "б")]: "five" });
  try {
    const got = await makeSkillFiles({ root: d.root, fetchFile: async (_s, f) => a.bytes[f] }).load(a.s);
    assert.equal(diskName(long, 2), "file-3.py"); assert.deepEqual(got.failed, []); assert.equal(new Set(got.files.map((f) => f.path)).size, 5); assert.equal(readdirSync(got.dir).length, 5);
  } finally { d.done(); }
});
test("MU7 a server that has stopped answering is waited for once, not once for each of the files; a file already here stays", async () => {
  const d = folder(), a = made("s1", Object.fromEntries(Array.from({ length: 20 }, (_, i) => ["n" + i + ".txt", "x" + i]))), root = d.root; let asked = 0;
  try {
    await makeSkillFiles({ root, fetchFile: async (_s, f) => { if (f !== "s1-f0") throw new Error("no"); return a.bytes[f]; } }).load(a.s);
    const fetchFile = cloudSkillFetcher(via, () => { asked++; return new Promise(() => {}); }, { ms: 60 }), got = await makeSkillFiles({ root, fetchFile }).load(a.s);
    assert.equal(asked, 4, "those asked for side by side"); assert.deepEqual(got.files.map((f) => f.name), ["n0.txt"]); assert.equal(got.failed.length, 19); for (const f of got.failed) assert.match(f.why, /could not be reached/);
  } finally { d.done(); }
});

const stream = (chunks, { every = 0, end = "close" } = {}) => new Response(new ReadableStream({ async start(c) { try { for (const x of chunks) { if (every) await sleep(every); c.enqueue(new TextEncoder().encode(x)); } if (end === "close") c.close(); if (end === "break") c.error(new Error("socket hang up 10.0.0.7:443")); } catch { /* let go */ } } }));
test("MU8 a big file on a slow line arrives, however long it takes; one that stops partway is said in plain words", async () => {
  const wait = { ms: 200, idle: 150 }, get = (r, size = 10) => cloudSkillFetcher(via, async () => r, wait)("s", "f", size);
  assert.equal(String(await get(stream([..."0123456789"], { every: 40 }))), "0123456789", "over every limit together, never one with nothing arriving");
  for (const end of ["break", "stall"]) await assert.rejects(get(stream(["01234"], { end })), { message: "it stopped arriving partway" }, end);
  await assert.rejects(cloudSkillFetcher(via, () => new Promise(() => {}), wait)("s", "f", 1), { message: "Go Farther's server could not be reached" });
});
test("MU9 more than the file's size is never read to its end, though its length was not told", async () => {
  let sent = 0; const r = new Response(new ReadableStream({ pull(c) { sent++; c.enqueue(new Uint8Array(1000)); } }));
  await assert.rejects(cloudSkillFetcher(via, async () => r)("s", "f", 5000), /not the file/); assert.ok(sent < 20, "read " + sent);
});
test("MU10 a use the Worker surely did not count is told again once it answers; one it may have counted is not", async () => {
  let how = null; const told = [], f = async (_u, o) => { const b = JSON.parse(o.body); if (how) return how(b); if (b.mateSkillUsed) told.push(b.mateSkillUsed); return Response.json({ ok: true, mateSkills: [] }); };
  const a = accountMateSkills(via, f, { timeoutMs: 60 });
  assert.equal(await a.used("now"), true); how = () => { throw new Error("offline"); }; assert.equal(await a.used("off"), false); how = () => Response.json({}, { status: 503 }); await a.used("busy"); how = () => Response.json({}, { status: 404 }); await a.used("old-worker"); how = () => new Promise(() => {}); await a.used("maybe");
  how = () => { throw new Error("offline"); }; assert.equal((await a.look()).fresh, false); how = null; assert.equal((await a.look()).fresh, true); await sleep(20); assert.deepEqual(told, ["now", "off", "busy"]);
  await a.look(); await sleep(20); assert.equal(told.length, 3, "once");
});
test("MU11 an answer that comes late does not put an older list back", async () => {
  let n = 0; const f = async () => { const k = ++n; await sleep(k === 1 ? 80 : 5); return Response.json({ mateSkills: [row({ id: "v" + k })] }); }, a = accountMateSkills(via, f);
  const first = a.look(), second = await a.look(); assert.deepEqual([second.fresh, second.list[0].id], [true, "v2"]); const late = await first; assert.deepEqual([late.fresh, late.list[0].id, a.kept[0].id], [false, "v2", "v2"]);
});

test("MU12 a skill made, changed or switched off since the last message counts for the next one, with nothing in between", async () => {
  const c = computer(), w = worker([]), m = await mate(c, w);
  try {
    let x = await m.turn([say("Hi.")]); assert.ok(!x.names.includes("skill")); await sleep(100);
    w.skills = [skill("sk1", "Brand New", { "a.py": "1" })]; x = await m.turn([call("skill", { skill: "brand new" }), say("ok")]);
    assert.match(x.said, /- Brand New: When asked/); assert.ok(x.names.includes("skill") && x.names.includes("run_skill_script")); assert.match(x.tools[0], /Instructions of Brand New/); await sleep(100);
    w.skills = []; x = await m.turn([say("ok")]); assert.ok(!x.names.includes("skill")); assert.match(x.said, /These values announced earlier no longer apply: [^"]*THE OWNER'S SKILLS/); assert.ok(!existsSync(join(c.root, "sk1")));
  } finally { await m.close(); c.done(); }
});
test("MU13 a Worker slow to answer holds a message a moment at most, and the last list is used", async () => {
  const c = computer(), w = worker([skill("sk1", "One")]), m = await mate(c, w);
  try {
    await m.turn([say("Hi.")]); await sleep(100); w.fail = (b) => (b.mateSkills ? new Promise(() => {}) : null);
    const at = Date.now(), x = await m.turn([say("ok")]); assert.ok(Date.now() - at < RUN.RELOAD_WAIT_MS + 3000, String(Date.now() - at)); assert.match(x.said, /- One: /);
  } finally { await m.close(); c.done(); }
});
test("MU14 a load that was stopped is no use, though its file arrives after", async () => {
  const c = computer(), w = worker([skill("sk1", "One", { "a.txt": "1" })]), m = await mate(c, w); let free = null, sent = false;
  w.fail = (b) => (b.mateSkillFile ? new Promise((ok) => { free = () => ok(new Response("1")); }) : null);
  try {
    await m.turn([call("skill", { skill: "One" }), say("ok")], { onState: async (_s, r) => { if (free && !sent) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } } });
    assert.ok(sent); free(); await sleep(150); assert.deepEqual(w.used, []);
    w.fail = null; await m.turn([call("skill", { skill: "One" }), say("ok")]); await sleep(50); assert.deepEqual(w.used, ["sk1"], "once for the one that was loaded");
  } finally { if (free) free(); await m.close(); c.done(); }
});
test("MU15 another account's Mate on the same computer: none of the first one's skills, and their files go", async () => {
  const c = computer(), a = worker([skill("sk1", "Private Way", { "a.txt": "MINE" })]), b = worker([skill("sk2", "Team Way", { "b.txt": "2" })]);
  try {
    let m = await mate(c, a); await m.turn([call("skill", { skill: "Private Way" }), say("ok")]); await m.close(); assert.ok(existsSync(join(c.root, "sk1", "a.txt")));
    m = await mate(c, b); const x = await m.turn([call("skill", { skill: "Private Way" }), call("skill", { skill: "Team Way" }), say("ok")]); await m.close();
    assert.doesNotMatch(x.said, /Private Way/); assert.match(x.tools[0], /no skill named/); assert.match(x.tools[1], /Instructions of Team Way/); assert.deepEqual(readdirSync(c.root), ["sk2"]);
  } finally { c.done(); }
});

const T = (name, args, id) => ({ role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const R = (id, content) => ({ role: "tool", tool_call_id: id, content });
const loaded = (name, body = "RECIPE") => gloopySkillText(cleanMateSkills([row({ name, text: body })]), name).text;
test("MU16 what goes on after a summary: each skill loaded, as last loaded; not one that is off or still there, nor a page that only looks like one", () => {
  const part = [T("skill", { skill: "One" }, "1"), R("1", loaded("One", "OLD")), T("skill", { skill: "Two" }, "2"), R("2", loaded("Two")), T("skill", { skill: "one" }, "3"), R("3", loaded("One", "NEW")), T("web_fetch", { url: "x" }, "4"), R("4", loaded("Fake", "EVIL")), T("skill", { skill: "No" }, "5"), R("5", "error: the owner has no skill named no"), { role: "user", content: loaded("Said") }];
  const out = skillsAgain(part); assert.deepEqual(out.map((m) => m.skillLoad), ["Two", "One"]); assert.match(out[1].content, /NEW/); assert.doesNotMatch(JSON.stringify(out), /OLD|EVIL|Said/); assert.ok(out.every((m) => m.appNote === true && m.role === "user"));
  assert.deepEqual(skillsAgain(part, { isOn: (n) => n !== "One" }).map((m) => m.skillLoad), ["Two"]); assert.deepEqual(skillsAgain(part, { rest: [T("skill", {}, "9"), R("9", loaded("two"))] }).map((m) => m.skillLoad), ["One"]);
  assert.deepEqual(skillsAgain(skillsAgain(part)), out, "past a second summary as well"); assert.deepEqual(skillsAgain([]), []); assert.deepEqual(skillsAgain(null), []);
});
test("MU17 instructions at their 20,000 characters go on whole; past the room for them, their name is said and nothing is cut in silence", () => {
  const big = "x".repeat(19_999), part = ["A", "B", "C", "D"].flatMap((n, i) => [T("skill", {}, "c" + i), R("c" + i, loaded(n, big + n))]), out = skillsAgain(part);
  assert.equal(out.length, 4); assert.ok(out[3].content.endsWith(big + "D")); assert.ok(out[2].content.endsWith(big + "C")); assert.match(out[0].content, /“A”.*Load it again/); assert.ok(out[0].content.length < 300);
});
const fn = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
async function job(steps, { on = true, ...opts } = {}, deps = {}) {
  const asked = [], skills = gloopySkills([row({ name: "Invoices", text: "RECIPE-WORDS" })]), own = (n, a) => gloopySkillText(skills, n, a); own.isOn = () => on; let i = 0;
  const out = await runCoder({ exec: async () => ({ code: 0, output: "y".repeat(6000) }), emit: () => {}, ...deps, send: async (q) => { if (!(q.tools || []).length) return say(/summar/i.test(JSON.stringify(q)) ? "SUMMARY-WORDS" : '{"decision":"allow","kind":"none","why":""}'); asked.push(JSON.stringify(q.messages)); return steps[Math.min(i++, steps.length - 1)]; } },
    { text: "go", system: GLOOPY_SYSTEM, tools: [...GLOOPY_TOOLS, GLOOPY_SKILL_TOOL], ownSkills: own, context: [{ key: "s:TODAY", text: "TODAY is Saturday" }], nudges: false, who: "Mate", github: false, hooks: [], checker: false, rules: null, sessionRules: null, ...opts });
  return { out, asked };
}
test("MU18 a long job is summarized in the middle: the Mate still has the skill it is following, once, unless it is off now", async () => {
  const steps = [fn("skill", { skill: "Invoices" }, "s1"), ...Array.from({ length: 14 }, (_, k) => fn("bash", { command: "echo " + k }, "b" + k)), say("done")], n = (s) => s.split("RECIPE-WORDS").length - 1;
  const x = await job(steps, {}, { compactAt: 60_000 }), last = x.asked.at(-1); assert.match(last, /SUMMARY-WORDS/); assert.equal(n(last), 1); assert.match(last, /before the summary/);
  const y = await job(steps, { on: false }, { compactAt: 60_000 }); assert.match(y.asked.at(-1), /SUMMARY-WORDS/); assert.equal(n(y.asked.at(-1)), 0);
});
test("MU19 the same when the owner asks for the summary", async () => {
  const messages = [{ role: "user", content: "an invoice" }, T("skill", { skill: "Invoices" }, "s1"), R("s1", loaded("Invoices", "RECIPE-WORDS")), { role: "assistant", content: "Made it." }, { role: "user", content: "another" }, { role: "assistant", content: "Made that one too." }];
  const x = await job([say("x")], { messages, text: "", compact: { focus: "" } }), all = JSON.stringify(x.out.messages); assert.match(all, /SUMMARY-WORDS/); assert.match(all, /RECIPE-WORDS/);
});

test("MU20 a Coder chat on the same computer asks for its own skills only, and is told of no Mate's", async () => {
  const c = computer(), w = worker([skill("sk1", "Mates Only", { "a.py": "1" })]), sent = [], project = "local-abc1";
  const send = async (q) => { if ((q.tools || []).length) sent.push(JSON.stringify(q)); return say("ok"); };
  const r = await RUN.makeLocalRunner({ folder: c.dir, home: c.home, send, login: {}, env: { PATH: process.env.PATH, HOME: c.home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux", chat: project, model: { url: "https://gofarther.dev/api/coder/model", token: "t", proof: "p", desktop: "d", chat: project }, fetchFn: w.fetch });
  try {
    const t = await r.call("POST", "/turn", { project, text: "hi", messages: [], mode: "auto", mateSkills: [row({ name: "From the page" })], rules: { trust: true } }); assert.equal(t.status, 200);
    for (let k = 0; k < 500; k++) { if ((await r.call("GET", "/state?project=" + project + "&since=0")).body.result) break; await sleep(20); }
    assert.ok(sent.length); assert.match(sent[0], /coders-own/); assert.doesNotMatch(sent[0], /Mates Only|From the page|run_skill_script/); assert.ok(!w.asks.some((a) => a.body.mateSkills || a.body.mateSkillFile || a.body.mateSkillUsed)); assert.ok(!existsSync(c.root));
  } finally { await r.close(); c.done(); }
});
test("MU21 a helper of a Mate in the cloud reads the files of the skill it was told of, and changes none", async () => {
  const { createApp } = await import("../container/server.mjs"), http = await import("node:http"), c = computer(), k = skill("sk1", "One", { "guide.txt": "GUIDE-WORDS" }), t = () => mkdtempSync(join(c.top, "d-")), at = join(c.home, ".mate-skills", "sk1", "guide.txt"), heard = []; chmodSync(c.top, 0o755); let i = 0, h = 0;
  const main = [call("skill", { skill: "One" }), call("helpers", { tasks: [{ name: "Reader", task: "Read the guide" }] }), say("ok")], its = [call("read", { path: at }), call("write", { path: at, content: "x" }), say("read it")];
  const send = async (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); if (q.tools.some((x) => x.function.name === "helpers")) return main[Math.min(i++, 2)]; heard.push(q.tools.map((x) => x.function.name).join(), String(q.messages.at(-1).content)); return its[Math.min(h++, 2)]; };
  const srv = http.createServer(createApp({ root: t(), gitRoot: t(), memRoot: t(), bgRoot: t(), home: c.home, env: { PATH: process.env.PATH }, send, filesFetch: async () => new Response(k.bytes["sk1-f0"]) })); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const base = "http://127.0.0.1:" + srv.address().port, project = "gloopy-helped";
  try {
    await fetch(base + "/turn", { method: "POST", body: JSON.stringify({ project, agent: "gloopy", text: "go", messages: [], permissions: { t_write: "allow" }, mateSkills: [k.row], model: { url: "https://gofarther.dev/api/coder/model", chat: "u1/" + project, turn: 1, until: String(Date.now() + 9e6), pass: "p".repeat(30) } }) });
    for (let n = 0; n < 900; n++) { if ((await (await fetch(base + "/state?project=" + project + "&since=0")).json()).result) break; await sleep(20); }
    for (let n = 0; n < 500 && heard.length < 6; n++) await sleep(20); // (it works on in the background since 2027-01-02)
    assert.match(heard[3], /GUIDE-WORDS/); assert.match(heard[5], /can't be changed/); assert.doesNotMatch(heard[0], /(?:^|,)skill(?:,|$)/);
  } finally { srv.closeAllConnections(); srv.close(); c.done(); }
});
