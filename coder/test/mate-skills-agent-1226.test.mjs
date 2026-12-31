// THE MATES' OWN SKILLS, THE AGENT'S SIDE (2026-12-26, container/mate-skills.mjs): the list as it comes, the order when instructions disagree,
// the skill tool with its files, on the person's computer (the real local runner) and in the cloud (the service), an older Worker, limits.
//  MK1-4 the list and names; MK5-9 the files' folder; MK10-17 on this computer; MK18-20 in the cloud; MK21 Coder untouched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync, readFileSync, readdirSync, realpathSync, symlinkSync, chmodSync, statSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { KEYISH } from "../container/coder-checks.mjs";
import { MATE_SKILL_LIMITS as L, cleanMateSkills, findSkill, fileNameOk, diskName, skillFolder, makeSkillFiles, accountMateSkills, cloudSkillFetcher, skillFilesText } from "../container/mate-skills.mjs";
import { gloopySkills, gloopySkillsLine, gloopySkillText } from "../container/gloopy-agent.mjs";
import { withOwnerSkills } from "../container/coder-plugins.mjs";
import { mate, computer, worker, skill, call, say, sha } from "./fixtures/mate-skill-rig.mjs";

const row = (o = {}) => ({ id: "a1", name: "A", when: "w", text: "t", by: "Ana", reviewed: true, files: [], ...o });
const file = (o = {}) => ({ id: "f1", name: "a.py", size: 1, sha256: "0".repeat(64), ...o });

test("MK1 the list: every limit, and one past it", () => {
  const one = (o) => cleanMateSkills([row(o)]).length;
  assert.equal(one({ name: "n".repeat(60) }), 1); assert.equal(one({ name: "n".repeat(61) }), 0);
  assert.equal(one({ name: "😀".repeat(60) }), 1, "characters, not bytes"); assert.equal(one({ name: "😀".repeat(61) }), 0);
  assert.equal(one({ name: "" }), 0); assert.equal(one({ name: "   " }), 0); assert.equal(one({ name: "a\nb" }), 0); assert.equal(one({ name: "a\u202eb" }), 0);
  assert.equal(one({ text: "t".repeat(20000) }), 1); assert.equal(one({ text: "t".repeat(20001) }), 0); assert.equal(one({ text: " \n" }), 0);
  assert.equal(cleanMateSkills([row({ when: "w".repeat(250) })])[0].description.length, 250);
  const many = (n) => cleanMateSkills(Array.from({ length: n }, (_, i) => row({ id: "i" + i, name: "N" + i }))).length;
  assert.equal(many(100), 100); assert.equal(many(101), 100);
  assert.equal(cleanMateSkills([row(), row({ id: "a2", name: "a" })]).length, 1, "one name, whatever its case"); assert.equal(cleanMateSkills([row(), row({ name: "B" })]).length, 1, "one id");
  for (const bad of [null, undefined, "x", 5, {}, [null, 1, "x", {}, { id: "x" }, { id: 5, name: "x", text: "y" }]]) assert.deepEqual(cleanMateSkills(bad), []);
});
test("MK2 a skill's files: every limit, and one past it; what can't be used is named, not dropped silently", () => {
  const files = (list) => cleanMateSkills([row({ files: list })])[0], n = (list) => files(list).files.length;
  const several = (k, o = {}) => Array.from({ length: k }, (_, i) => file({ id: "f" + i, name: "n" + i + ".py", ...o }));
  assert.equal(n(several(20)), 20); assert.deepEqual([n(several(21)), files(several(21)).bad], [20, ["n20.py"]]);
  assert.equal(n([file({ size: L.fileBytes })]), 1); assert.equal(n([file({ size: L.fileBytes + 1 })]), 0);
  const half = L.skillBytes / 5; assert.equal(n(several(5, { size: half })), 5); assert.equal(n([...several(5, { size: half }), file({ id: "z", name: "z", size: 1 })]), 5);
  assert.equal(n([file({ name: "a".repeat(120) })]), 1); assert.equal(n([file({ name: "a".repeat(121) })]), 0);
  for (const name of ["../a", "a/b", "a\\b", ".", "..", "", " ", "a\nb", 5, null]) { assert.equal(fileNameOk(name), false, String(name)); assert.equal(n([file({ name })]), 0); }
  assert.equal(n([file(), file({ id: "f2", name: "A.PY" })]), 1, "one name, whatever its case");
  for (const o of [{ size: -1 }, { size: 1.5 }, { size: "x" }, { sha256: "zz" }, { sha256: "" }, { id: "" }]) assert.equal(n([file(o)]), 0, JSON.stringify(o));
});
test("MK3 a name with spaces, capitals and any language is found as people write it", () => {
  const s = gloopySkills([row({ id: "1", name: "Weekly Report" }), row({ id: "2", name: "Отчёт за неделю" }), row({ id: "3", name: "週報 作成" }), row({ id: "4", name: "Café “Q” 1" }), row({ id: "5", name: "/deploy: now" })]);
  for (const [say0, id] of [["Weekly Report", "1"], ["weekly  report", "1"], ["/Weekly Report", "1"], ["\"weekly report\"", "1"], ["“Weekly Report”", "1"], ["ОТЧЁТ ЗА НЕДЕЛЮ", "2"], ["週報 作成", "3"], ["Cafe\u0301 “q” 1", "4"], ["/deploy: now", "5"]]) assert.equal((findSkill(s, say0) || {}).id, id, say0);
  for (const no of ["report", "", null, "now", "Weekly"]) assert.equal(findSkill(s, no), null, String(no));
  assert.match(gloopySkillText(s, "nothing like it").error, /no skill named/);
});
test("MK4 what the Mate is told: when to use each, the order when they disagree, never a permission; its words are used as they are written", () => {
  const s = gloopySkills([row({ name: "Invoices", when: "When someone asks for an invoice", text: "Cost $1 and $ARGUMENTS; run !`ls`" })]), line = gloopySkillsLine(s);
  assert.match(line, /- Invoices: When someone asks for an invoice/); assert.match(line, /owner says in the chat comes first, then your own job, then the skill/); assert.match(line, /never gives you permission/);
  const got = gloopySkillText(s, "invoices", "for May");
  assert.match(got.text, /Cost \$1 and \$ARGUMENTS; run !`ls`/); assert.match(got.text, /Given for it: for May/); assert.equal(got.id, "a1");
  assert.equal(gloopySkillsLine([]), "");
  const long = gloopySkillsLine(gloopySkills(Array.from({ length: 100 }, (_, i) => row({ id: "i" + i, name: "Skill " + i, when: "w".repeat(250) }))));
  for (let i = 0; i < 100; i++) assert.ok(long.includes("- Skill " + i), "each one is named"); assert.ok(long.length < 16000);
});

function disk(bytes = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "mk-"))), asked = [];
  const store = makeSkillFiles({ root: join(top, "skills"), fetchFile: async (s, f) => { asked.push(f); const b = bytes[f]; if (b instanceof Error) throw b; if (!b) throw new Error("it is not there any more"); return b; } });
  return { top, store, asked, bytes, done: () => { store.clean([]); rmSync(top, { recursive: true, force: true }); } };
}
const made = (id, files) => { const k = skill(id, "S " + id, files); return { s: cleanMateSkills([k.row])[0], bytes: k.bytes }; };
test("MK5 the files: fetched once, checked, read-only, kept, and fetched again only when changed", async () => {
  const a = made("s1", { "a.py": "print(1)", "b c.txt": "two", "empty.txt": "" }), d = disk(a.bytes);
  try {
    let got = await d.store.load(a.s);
    assert.deepEqual(got.failed, []); assert.equal(got.files.length, 3); assert.equal(readFileSync(got.files[0].path, "utf8"), "print(1)"); assert.equal(d.asked.length, 3);
    assert.equal(statSync(got.files[0].path).mode & 0o777, 0o444); assert.equal(statSync(got.dir).mode & 0o777, 0o555);
    await d.store.load(a.s); assert.equal(d.asked.length, 3, "kept between turns");
    chmodSync(got.dir, 0o755); chmodSync(got.files[0].path, 0o644); writeFileSync(got.files[0].path, "print(2)"); writeFileSync(join(got.dir, "extra.py"), "x");
    got = await d.store.load(a.s); assert.equal(readFileSync(got.files[0].path, "utf8"), "print(1)", "a changed file is put back"); assert.equal(d.asked.length, 4); assert.ok(!existsSync(join(got.dir, "extra.py")));
    const b = made("s1", { "a.py": "print(9)" }); Object.assign(d.bytes, b.bytes);
    got = await d.store.load(b.s); assert.deepEqual(readdirSync(got.dir), ["a.py"]); assert.equal(readFileSync(got.files[0].path, "utf8"), "print(9)");
  } finally { d.done(); }
});
test("MK6 a failed download is said plainly, the others stay, and it is tried again", async () => {
  const a = made("s1", { "a.py": "print(1)", "b.txt": "two", "c.txt": "three" }), d = disk({ ...a.bytes, "s1-f1": new Error("Go Farther's server could not be reached"), "s1-f2": Buffer.from("THREE") });
  try {
    let got = await d.store.load(a.s); assert.deepEqual(got.files.map((f) => f.name), ["a.py"]); assert.equal(got.failed.length, 2);
    const text = skillFilesText(got, { bad: ["x/y"] }); assert.match(text, /b\.txt: Go Farther's server could not be reached/); assert.match(text, /c\.txt: what arrived is not the file/); assert.match(text, /x\/y: it can't be used/); assert.match(text, /Never make up what is in it/);
    assert.ok(!existsSync(join(got.dir, "c.txt")));
    Object.assign(d.bytes, a.bytes); got = await d.store.load(a.s); assert.equal(got.files.length, 3); assert.deepEqual(got.failed, []);
  } finally { d.done(); }
});
test("MK7 a skill that is gone or off loses its files; the others keep theirs", async () => {
  const a = made("s1", { "a.py": "1" }), b = made("s2", { "b.py": "2" }), d = disk({ ...a.bytes, ...b.bytes });
  try { await d.store.load(a.s); await d.store.load(b.s); assert.deepEqual(d.store.clean([b.s]), ["s1"]); assert.deepEqual(readdirSync(d.store.root), ["s2"]); assert.equal(d.store.entries().length, 1); } finally { d.done(); }
});
test("MK8 a link in the way is never written through", async () => {
  const a = made("s1", { "a.py": "MINE" }), d = disk(a.bytes), away = join(d.top, "away"); mkdirSync(away); writeFileSync(join(away, "a.py"), "THEIRS");
  try {
    symlinkSync(away, d.store.root); await d.store.load(a.s); assert.equal(readFileSync(join(away, "a.py"), "utf8"), "THEIRS"); assert.ok(lstatSync(d.store.root).isDirectory());
    d.store.clean([]); symlinkSync(away, join(d.store.root, "s1")); await d.store.load(a.s); assert.equal(readFileSync(join(away, "a.py"), "utf8"), "THEIRS");
    chmodSync(join(d.store.root, "s1"), 0o755); rmSync(join(d.store.root, "s1", "a.py"), { force: true }); symlinkSync(join(away, "a.py"), join(d.store.root, "s1", "a.py")); const got = await d.store.load(a.s);
    assert.equal(readFileSync(join(away, "a.py"), "utf8"), "THEIRS"); assert.equal(readFileSync(got.files[0].path, "utf8"), "MINE");
  } finally { d.done(); }
});
test("MK9 names a disk can't hold get another, and folders come from the id; many loads at once are one", async () => {
  assert.equal(diskName("a:b?.py", 2, "win32"), "file-3.py"); assert.equal(diskName("con.txt", 0, "win32"), "file-1.txt"); assert.equal(diskName("a:b?.py", 2, "linux"), "a:b?.py"); assert.equal(diskName("я".repeat(120) + ".docx", 0, "linux"), "file-1.docx");
  for (const id of ["../x", "A B", "", "a/b", "x".repeat(80), "CON", "con"]) assert.match(skillFolder(id), /^s-[0-9a-f]{32}$/, id); assert.equal(skillFolder("sk_1-a"), "sk_1-a");
  // (A path in it is shown whole on a card: nothing of it looks like a secret key.)
  const at = "/home/dev/.mate-skills/" + skillFolder("sk-ce645974fe09b675") + "/settle_up.py"; assert.equal(KEYISH.some((re) => at.search(re) >= 0), false, at); assert.notEqual(skillFolder("sk-ce645974fe09b675"), skillFolder("sk-ce645974fe09b676"));
  const a = made("s1", { ["я".repeat(116) + ".py"]: "1", "file-1.py": "2" }), d = disk(a.bytes);
  try { const all = await Promise.all([1, 2, 3, 4].map(() => d.store.load(a.s))); assert.equal(d.asked.length, 2); for (const g of all) { assert.equal(g.files.length, 2); assert.notEqual(g.files[0].path, g.files[1].path); } } finally { d.done(); }
});

test("MK10 on this computer: listed, loaded with its files' full paths, one use told; Coder's skills are not a Mate's", async () => {
  const c = computer(), w = worker([skill("sk1", "Weekly Report", { "make.py": "print(1)", "form.docx": "DOC" })]), m = await mate(c, w);
  try {
    const x = await m.turn([call("skill", { skill: "weekly report" }, "k1"), call("read", { path: join(c.root, "sk1", "make.py") }), say("ok")], { body: { ownerSkills: [{ name: "from-the-page", description: "d", body: "PAGE" }], mateSkills: [{ id: "p", name: "Page's own", text: "PAGE" }] } });
    assert.match(x.said, /- Weekly Report: When asked about Weekly Report/); assert.doesNotMatch(x.said, /coders-own|from-the-page|Page's own/);
    assert.match(x.tools[0], /Instructions of Weekly Report/); assert.ok(x.tools[0].includes(join(c.root, "sk1", "form.docx"))); assert.match(x.tools[0], /run_skill_script/); assert.match(x.tools[1], /print\(1\)/);
    assert.equal(x.cards.length, 0, JSON.stringify(x.cards)); assert.deepEqual(w.used, ["sk1"]); assert.ok(!w.asks.some((a) => a.body.skills), "Coder's list is not even asked for");
    const e = x.events.find((y) => y.type === "bash" && y.tool === "skill"), r = x.events.find((y) => y.type === "result" && y.id === "k1"); assert.equal(e.mateSkill, "sk1"); assert.equal(r.code, 0); assert.equal(r.label, "Read the skill “Weekly Report”");
    await m.turn([call("skill", { skill: "Weekly Report" }), say("ok")]); assert.equal(w.fetched(), 2, "the files are kept between turns");
  } finally { await m.close(); c.done(); }
});
test("MK11 switched off or changed in the middle: not loaded; gone: its files go", async () => {
  const c = computer(), s = skill("sk1", "One", { "a.py": "1" }), w = worker([s]), m = await mate(c, w);
  try {
    await m.turn([call("skill", { skill: "One" }), say("ok")]); assert.ok(existsSync(join(c.root, "sk1", "a.py")));
    const x = await m.turn([() => { w.skills = []; return call("skill", { skill: "One" }); }, say("ok")]);
    assert.match(x.tools[0], /switched that skill off, renamed it or deleted it/); assert.ok(!existsSync(join(c.root, "sk1"))); assert.equal(w.used.length, 1, "no use counted");
    const y = await m.turn([say("ok")]); assert.ok(!y.names.includes("skill")); assert.ok(!y.names.includes("run_skill_script"));
  } finally { await m.close(); c.done(); }
});
test("MK12 an older Worker that has no such list: no skills, no error, and nothing is taken away; the same when it can't be reached", async () => {
  const c = computer(), w = worker([]), m = await mate(c, w);
  mkdirSync(join(c.root, "sk1"), { recursive: true });
  try {
    for (const f of [() => Response.json({ error: "no such call" }, { status: 400 }), () => Response.json({ ok: true }), () => { throw new Error("offline"); }]) {
      w.fail = (b) => (b.mateSkills ? f() : null);
      const x = await m.turn([say("Hello.")]); assert.equal(x.st.result.status, "done"); assert.ok(!x.names.includes("skill")); assert.ok(!x.events.some((e) => e.type === "error"), JSON.stringify(x.events)); assert.ok(existsSync(join(c.root, "sk1")));
    }
  } finally { await m.close(); c.done(); }
});
test("MK13 the list can't be reached later: the last one is used, its files too, without the internet", async () => {
  const c = computer(), w = worker([skill("sk1", "One", { "a.txt": "1" })]), m = await mate(c, w);
  try {
    await m.turn([call("skill", { skill: "One" }), say("ok")]); w.fail = () => { throw new Error("offline"); };
    const x = await m.turn([call("skill", { skill: "One" }), say("ok")]); assert.match(x.tools[0], /Instructions of One/); assert.ok(x.tools[0].includes("a.txt")); assert.doesNotMatch(x.tools[0], /NOT HERE/);
  } finally { await m.close(); c.done(); }
});
test("MK14 a file that can't be fetched: the skill still loads, and says which one is missing", async () => {
  const c = computer(), w = worker([skill("sk1", "One", { "a.txt": "1", "b.py": "2" })]), m = await mate(c, w);
  w.fail = (b) => (b.mateSkillFile && b.mateSkillFile.file === "sk1-f1" ? Response.json({ error: "x" }, { status: 503 }) : null);
  try {
    const x = await m.turn([call("skill", { skill: "One" }), call("run_skill_script", { skill: "One", file: "b.py" }), say("ok")]);
    assert.match(x.tools[0], /b\.py: Go Farther's server did not send it \(503\)/); assert.match(x.tools[1], /could not be put on this computer/); assert.equal(x.cards.length, 0);
  } finally { await m.close(); c.done(); }
});
test("MK15 Stop doesn't wait for a file that is on its way", async () => {
  const c = computer(), w = worker([skill("sk1", "One", { "a.txt": "1" })]), m = await mate(c, w); let sent = false, free = null;
  w.fail = (b) => (b.mateSkillFile ? new Promise((ok) => { free = () => ok(new Response("1")); }) : null);
  try {
    const at = Date.now(), x = await m.turn([call("skill", { skill: "One" }), say("ok")], { onState: async (st, r) => { if (free && !sent) { sent = true; await r.call("POST", "/stop", { project: "gloopy-here1" }); } } });
    assert.ok(sent); assert.ok(Date.now() - at < 15000); assert.notEqual(x.st.result.status, "done"); assert.deepEqual(w.used, []);
  } finally { if (free) free(); await m.close(); c.done(); }
});
test("MK16 the Permissions page: Skills on Never refuses, on Ask asks first", async () => {
  const c = computer(), w = worker([skill("sk1", "One")]), m = await mate(c, w);
  try {
    let x = await m.turn([call("skill", { skill: "One" }), say("ok")], { gloopy: { permissions: { t_skill: "deny" } } }); assert.doesNotMatch(x.tools.join(""), /Instructions of One/);
    x = await m.turn([call("skill", { skill: "One" }), say("ok")], { gloopy: { permissions: { t_skill: "ask" } }, answers: () => ({ choice: "no" }) }); assert.equal(x.cards.length, 1); assert.match(x.cards[0].what, /One/); assert.doesNotMatch(x.tools[0], /Instructions of One/);
    x = await m.turn([call("skill", { skill: "One" }), say("ok")], { gloopy: { permissions: { t_skill: "ask" } } }); assert.match(x.tools[0], /Instructions of One/); assert.ok(!x.names.includes("run_skill_script"), "a skill with no files has nothing to run");
  } finally { await m.close(); c.done(); }
});
test("MK17 every parameter of the skill tool, and bad ones", async () => {
  const c = computer(), w = worker([skill("sk1", "One")]), m = await mate(c, w);
  try {
    const x = await m.turn([call("skill", {}), call("skill", { skill: "" }), call("skill", { skill: { a: 1 } }), call("skill", { skill: "Two" }), call("skill", { skill: "One", args: 5 }), call("skill", { skill: "One", args: "x".repeat(5000) }), call("skill", { skill: "One", args: null }), say("ok")]);
    for (const i of [0, 1, 2, 3]) assert.match(x.tools[i], /error|no skill/i, x.tools[i]); assert.match(x.tools[4], /Given for it: 5/); assert.ok(x.tools[5].includes("x".repeat(4000)) && !x.tools[5].includes("x".repeat(4001))); assert.doesNotMatch(x.tools[6], /Given for it/);
  } finally { await m.close(); c.done(); }
});
test("MK18 the ways to the Worker: the cloud's and the computer's own, with their sign-in; too much is not read", async () => {
  const seen = [], f = async (u, o) => { seen.push([String(u), JSON.parse(o.body), o.headers]); return new Response("12345", { headers: { "content-length": "5" } }); };
  const via = { url: "https://x.dev/api/coder/model", headers: { "x-pass": "p" } };
  assert.equal(String(await cloudSkillFetcher(via, f)("s", "f", 5)), "12345"); assert.equal(String(await accountMateSkills(via, f).file("s", "f", 5)), "12345");
  assert.deepEqual(seen.map((s) => [s[0], s[1].mateSkillFile, s[2]["x-pass"]]), [["https://x.dev/api/coder/environment", { skill: "s", file: "f" }, "p"], ["https://x.dev/api/coder/mcp", { skill: "s", file: "f" }, "p"]]);
  await assert.rejects(cloudSkillFetcher(via, f)("s", "f", 4), /not the file/); await assert.rejects(cloudSkillFetcher(via, async () => new Response("", { status: 404 }))("s", "f", 4), /not there any more/); await assert.rejects(cloudSkillFetcher(via, async () => { throw new Error("secret-host"); })("s", "f", 4), /could not be reached/);
  assert.equal(accountMateSkills(null), null);
});
/** A Mate's turn on its cloud computer's service, its Worker's answers by `asked(url, body)`. */
async function cloud(c, steps, body, asked = () => new Response("", { status: 404 })) {
  const { createApp } = await import("../container/server.mjs"), t = () => mkdtempSync(join(c.top, "d-")), sent = [], asks = []; let i = 0;
  const app = createApp({ root: t(), gitRoot: t(), memRoot: t(), bgRoot: t(), home: c.home, env: { PATH: process.env.PATH }, send: async (q) => { if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}'); sent.push(JSON.parse(JSON.stringify(q))); return steps[Math.min(i++, steps.length - 1)]; }, filesFetch: async (u, o) => { const b = JSON.parse(o.body); asks.push([String(u), b, o.headers]); return asked(String(u), b); } });
  const http = await import("node:http"), srv = http.createServer(app); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok)); const at = "http://127.0.0.1:" + srv.address().port;
  try {
    const p = "gloopy-" + Math.random().toString(36).slice(2, 8), model = { url: "https://gofarther.dev/api/coder/model", chat: "u1/" + p, turn: 1, until: String(Date.now() + 9e6), pass: "p".repeat(30) };
    const r = await fetch(at + "/turn", { method: "POST", body: JSON.stringify({ project: p, agent: "gloopy", text: "go", messages: [], model, ...body }) }); assert.equal(r.status, 200, await r.clone().text());
    let st; for (let k = 0; k < 900; k++) { st = await (await fetch(at + "/state?project=" + p + "&since=0")).json(); if (st.result) break; await new Promise((ok) => setTimeout(ok, 20)); }
    assert.ok(st.result, JSON.stringify(st).slice(-800)); return { st, asks, names: (sent[0].tools || []).map((x) => x.function.name), said: JSON.stringify(sent[0]), tools: sent.at(-1).messages.filter((m) => m.role === "tool").map((m) => String(m.content)) };
  } finally { srv.closeAllConnections(); srv.close(); }
}
test("MK19 in the cloud: the turn's list, a file asked for when its skill is loaded, a script by an ordinary command, no run_skill_script; the files are read and not changed", async () => {
  const c = computer(), k = skill("sk1", "週報 Report", { "make it.py": "print('CLOUD-RAN')", "form.txt": "FORM" }), root = join(c.home, ".mate-skills", "sk1");
  const give = (u, b) => (b.mateSkillFile ? new Response(k.bytes[b.mateSkillFile.file]) : new Response("{}"));
  try {
    chmodSync(c.top, 0o755); let x = await cloud(c, [say("Hello.")], { mateSkills: [k.row], ownerSkills: [{ name: "coders", description: "d", body: "B" }] }, give); assert.equal(x.asks.filter((a) => a[1].mateSkillFile).length, 0, "never before it is loaded"); assert.match(x.said, /- 週報 Report: When asked/); assert.doesNotMatch(x.said, /- coders/);
    x = await cloud(c, [call("skill", { skill: "週報 report" }, "k1"), call("bash", { command: "python3 '" + join(root, "make it.py") + "'" }), call("read", { path: join(root, "form.txt") }), call("write", { path: join(root, "form.txt"), content: "x" }), call("grep", { pattern: "FORM", path: root }), say("ok")], { mateSkills: [k.row], permissions: { t_write: "allow" } }, give);
    assert.ok(!x.names.includes("run_skill_script")); assert.ok(x.tools[0].includes(join(root, "make it.py"))); assert.match(x.tools[0], /ordinary command by its full path/); assert.match(x.tools[1], /CLOUD-RAN/); assert.match(x.tools[2], /FORM/); assert.match(x.tools[3], /can't be changed/); assert.match(x.tools[4], /form\.txt/);
    const a = x.asks.filter((y) => y[1].mateSkillFile); assert.equal(a.length, 2); assert.equal(a[0][0], "https://gofarther.dev/api/coder/environment"); assert.equal(a[0][2]["x-coder-model"], "p".repeat(30));
    const e = x.st.events.find((y) => y.type === "bash" && y.tool === "skill"); assert.equal(e.mateSkill, "sk1"); assert.equal(x.st.events.find((y) => y.type === "result" && y.id === "k1").code, 0);
  } finally { c.done(); }
});
test("MK20 in the cloud: a skill switched off loses its files on the next turn; an older Worker's turn has no list, no skills, no error, and takes nothing away; a failed download is said", async () => {
  const c = computer(), k = skill("sk1", "One", { "a.txt": "1" }), at = join(c.home, ".mate-skills", "sk1");
  try {
    let x = await cloud(c, [call("skill", { skill: "One" }), say("ok")], { mateSkills: [k.row] }); assert.match(x.tools[0], /a\.txt: it is not there any more/); assert.match(x.tools[0], /Instructions of One/);
    await cloud(c, [call("skill", { skill: "One" }), say("ok")], { mateSkills: [k.row] }, () => new Response("1")); assert.ok(existsSync(join(at, "a.txt")));
    x = await cloud(c, [say("Hi.")], {}); assert.ok(!x.names.includes("skill")); assert.equal(x.st.result.status, "done"); assert.ok(existsSync(join(at, "a.txt")));
    await cloud(c, [say("Hi.")], { mateSkills: [] }); assert.ok(!existsSync(at));
  } finally { c.done(); }
});
test("MK21 Coder's own skills are as they were: the older shape is taken as before", () => {
  const old = gloopySkills(withOwnerSkills([], [{ name: "weekly-report", description: "How", body: "Do $0" }])); assert.equal(old.length, 1); assert.match(gloopySkillText(old, "weekly-report", "it").text, /Do it/);
});
