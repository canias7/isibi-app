// THE SECURITY REVIEW AFTER EACH TURN (owner, 2026-12-19, approved): Settings, General, "Security review after each turn",
// a switch off by default, "One extra Grok call after a turn that changed code." Claude Code's security-guidance plugin's
// end-of-turn review (code.claude.com/docs/en/security-guidance, "Checks at the end of each turn", and the plugin's own
// rubric): the turn's git diff of code files, capped, goes to one separate call with the security checklist and no tools,
// after the answer (never delaying it). Findings show as a short plain note after Coder's answer ("Possible security issue:
// login.js:40, ... Want me to fix it?"); nothing is changed; a clean review shows nothing; a failed call is only logged.
// Through the real local runner, a real git repository and a scripted model: no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as SR from "../container/coder-secreview.mjs";
import * as R from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const src = (f) => readFileSync(join(here, "..", f), "utf8");
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const ISSUE = JSON.stringify({ hasVulnerabilities: true, vulnerabilities: [{ filePath: "login.js", line: 3, category: "Insecure Password Hashing", vulnerableCode: "if (pw === user.password)", explanation: "The password is compared in plain text.", fix: "Store a bcrypt hash and compare with bcrypt.compare", severity: "high" }] });
const CLEAN = JSON.stringify({ hasVulnerabilities: false, vulnerabilities: [] });
const LOGIN = "export function login(user, pw) {\n  // check\n  if (pw === user.password) return true;\n  return false;\n}\n";

async function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sec1219-")));
  const home = join(top, "home"), proj = join(top, "proj");
  for (const d of [join(home, ".coder"), proj]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "README.md"), "# app\n");
  const git = (...a) => execFileSync("git", a, { cwd: proj, env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });
  git("init", "-q"); git("add", "-A"); git("commit", "-q", "-m", "start");
  const box = { queue: [], reviews: [], answer: CLEAN, fail: false };
  const send = async (req) => {
    const first = (req.messages || [])[0];
    if (first && first.role === "system" && first.content === SR.SEC_REVIEW_RUBRIC) {
      box.reviews.push(req);
      if (box.fail) throw new Error("xAI said 500");
      return say(box.answer);
    }
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
    if (!(req.tools || []).length) return say("ok");
    return box.queue.shift() || say("Done.");
  };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  S.setLocalSandbox(null);
  let n = 0;
  const project = "local-sec1219";
  const turn = async (steps, { on = true, text = "go", deny = [] } = {}) => {
    box.queue = [...steps, say("Done, I changed the files.")]; box.reviews = [];
    const since0 = n++ === 0 ? 0 : (await r.call("GET", "/state?project=" + project + "&since=0")).body.next || 0;
    const t = await r.call("POST", "/turn", { project, text, messages: [], mode: "auto", rules: { allow: [], ...(deny.length ? { deny } : {}), toolsPage: { ...startingChoices() } }, ...(on ? { account: { prefs: { secReview: true } } } : {}) });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null;
    for (let k = 0; k < 1500 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(15); }
    assert.ok(st && st.result, "the turn ended");
    const result = st.result, reviewsAtEnd = box.reviews.length;
    // (The review comes after the turn: looked for as the page does, while the runner says it is still coming.)
    for (let k = 0; k < 600 && st.secReviewing; k++) { await sleep(20); st = (await r.call("GET", "/state?project=" + project + "&since=0&wait=200")).body; }
    const ev = (st.events || []).slice(since0);
    return { result, reviewsAtEnd, reviews: box.reviews.slice(), notes: ev.filter((e) => e.type === "note" && Array.isArray(e.secReview)), done: ev.filter((e) => e.type === "done"), events: ev };
  };
  return { top, home, proj, box, turn, r, project, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}

test("SR1 the switch off (the default): a turn that changes code makes no review call and shows nothing", async () => {
  const c = await computer();
  try {
    const t = await c.turn([callTool("write", { path: "login.js", content: LOGIN })], { on: false });
    assert.equal(t.result.status, "done");
    assert.equal(t.reviews.length, 0, "no review call");
    assert.equal(t.notes.length, 0);
    assert.equal(t.result.secReviewing, undefined);
  } finally { await c.done(); }
});

test("SR2 on, a code change: exactly one call, after the answer, with only the checklist and that turn's diff, no tools, Low effort; its finding shows as the note", async () => {
  const c = await computer();
  try {
    c.box.answer = ISSUE;
    const t = await c.turn([callTool("write", { path: "login.js", content: LOGIN }), callTool("write", { path: "NOTES.md", content: "# notes\n" }, "c2")]);
    assert.equal(t.result.status, "done");
    assert.equal(t.done.length, 1, "Coder's answer came first");
    assert.equal(t.reviews.length, 1, "exactly one review call");
    const req = t.reviews[0];
    assert.equal(req.messages.length, 2);
    assert.equal(req.messages[0].content, SR.SEC_REVIEW_RUBRIC, "the checklist as its instructions");
    assert.match(req.messages[1].content, /=== DIFF: login\.js ===/);
    assert.match(req.messages[1].content, /\+  if \(pw === user\.password\) return true;/, "the diff's + lines");
    assert.doesNotMatch(req.messages[1].content, /NOTES\.md/, "a document changed in the same turn is not sent");
    assert.doesNotMatch(req.messages[1].content, /Done, I changed the files/, "none of the conversation goes with it");
    assert.ok(!(req.tools || []).length, "no tools");
    assert.equal(req.effort, "low");
    assert.equal(t.notes.length, 1, "the note");
    const note = t.notes[0];
    assert.equal(note.text, "Possible security issue: login.js:3, the password is compared in plain text. Suggested fix: store a bcrypt hash and compare with bcrypt.compare. Want me to fix it?");
    assert.equal(note.warn, true);
    assert.ok(t.events.indexOf(note) > t.events.indexOf(t.done[0]), "after Coder's answer");
    assert.equal(readFileSync(join(c.proj, "login.js"), "utf8"), LOGIN, "nothing was changed");
    // (Coder is told with the next message, once, so "yes, fix it" means something; that turn changes no code: no review.)
    const next = await c.turn([], { text: "yes, fix it" });
    assert.equal(next.reviews.length, 0, "a turn that changed nothing: no call");
    assert.equal(S.secNewsTake(c.project), "", "told once, then gone");
  } finally { await c.done(); }
});

test("SR3 on, a docs-only or config-only turn: no call", async () => {
  const c = await computer();
  try {
    const t = await c.turn([callTool("write", { path: "README.md", content: "# app\n\nMore words.\n" }), callTool("write", { path: "config.json", content: "{\"a\":1}\n" }, "c2")]);
    assert.equal(t.result.status, "done");
    assert.equal(t.reviews.length, 0);
    assert.equal(t.notes.length, 0);
  } finally { await c.done(); }
});

test("SR4 on, no issues: nothing is shown (as Claude Code's clean review)", async () => {
  const c = await computer();
  try {
    c.box.answer = CLEAN;
    const t = await c.turn([callTool("write", { path: "app.py", content: "print('hi')\n" })]);
    assert.equal(t.reviews.length, 1);
    assert.equal(t.notes.length, 0);
    assert.ok(!t.events.some((e) => /security/i.test(String(e.text || ""))), "no line at all");
  } finally { await c.done(); }
});

test("SR5 on, the call fails or answers nonsense: the turn's answer is unaffected, nothing is shown", async () => {
  const c = await computer();
  try {
    c.box.fail = true;
    const logged = [], log0 = console.log;
    console.log = (...a) => { logged.push(a.join(" ")); };
    let t;
    try { t = await c.turn([callTool("write", { path: "server.js", content: "app.get('/x', (q, s) => s.send(q.query.a));\n" })]); } finally { console.log = log0; }
    assert.equal(t.result.status, "done");
    assert.equal(t.done.length, 1);
    assert.equal(t.reviews.length, 1);
    assert.equal(t.notes.length, 0);
    assert.ok(!t.events.some((e) => e.type === "error"), "no error step");
    assert.ok(logged.some((l) => /^coder: security review: the review call failed: xAI said 500/.test(l)), "logged: " + logged.join(" | "));
    c.box.fail = false; c.box.answer = "I could not tell.";
    const u = await c.turn([callTool("write", { path: "server2.js", content: "app.get('/y', (q, s) => s.send('y'));\n" })]);
    assert.equal(u.reviews.length, 1);
    assert.equal(u.notes.length, 0);
  } finally { await c.done(); }
});

test("SR6 the diff is the turn's own: earlier uncommitted work is not sent again; a command's change counts; outside a git repository nothing runs", async () => {
  const c = await computer();
  try {
    writeFileSync(join(c.proj, "old.js"), "const before = 1;\n");
    const t = await c.turn([callTool("bash", { command: "printf 'const x = eval(process.argv[2]);\\n' > run.js", description: "write a file" })]);
    assert.equal(t.reviews.length, 1);
    assert.match(t.reviews[0].messages[1].content, /=== DIFF: run\.js ===/, "a change made by a command");
    assert.doesNotMatch(t.reviews[0].messages[1].content, /old\.js/, "a change from before the turn is not this turn's");
  } finally { await c.done(); }
  const top = realpathSync(mkdtempSync(join(tmpdir(), "sec1219n-")));
  try { assert.equal(await SR.snapshotTree(top), null, "not a repository: no baseline, so no review"); } finally { rmSync(top, { recursive: true, force: true }); }
});

test("SR6b a file a Read rule on Deny covers is left out of what the review is sent, by its old name too (2026-12-31)", async () => {
  const c = await computer();
  try {
    // (A script of the project's own makes the changes, as a code maker or a pull does.)
    mkdirSync(join(c.proj, "own")); writeFileSync(join(c.proj, "own/b.js"), "const kept = 'left out one';\n" + "const x = 1;\n".repeat(8)); writeFileSync(join(c.proj, "own/d.js"), "const x = 1;\n");
    writeFileSync(join(c.proj, "make.sh"), "echo 'const a = 1;' > open.js\nmv own/b.js c.js\necho 'const y = 2;' >> c.js\necho \"const z = 'left out two';\" >> own/d.js\n");
    const t = await c.turn([callTool("bash", { command: "sh make.sh", description: "Make the files" })], { deny: ["Read(own/**)"] });
    assert.equal(t.reviews.length, 1);
    assert.match(t.reviews[0].messages[1].content, /=== DIFF: open\.js ===/);
    assert.doesNotMatch(JSON.stringify(t.reviews), /left out/);
  } finally { await c.done(); }
});

test("SR7 the pieces: which files are code, the caps, the answer read, the notes", () => {
  for (const f of ["a.js", "src/x.ts", "app.py", "main.go", "Dockerfile", "bin/deploy", ".github/workflows/ci.yml", "views/a.ejs", "s.sh"]) assert.equal(SR.isReviewableCode(f), true, f);
  for (const f of ["README.md", "docs/a.txt", "package.json", "config.yaml", "a.toml", "LICENSE", "node_modules/x/a.js", "dist/a.js", "a.min.js", "yarn.lock", "x.d.ts", "img.png"]) assert.equal(SR.isReviewableCode(f), false, f);
  const capped = SR.capDiffs([["a.js", "x".repeat(25_000)], ["b.js", "y".repeat(25_000)], ["c.js", "w".repeat(25_000)], ["d.js", "z"]]);
  assert.ok(capped[0][1].endsWith("[truncated: file exceeds the per-file size cap]"));
  assert.ok(capped[2][1].endsWith("[truncated: the total diff size cap was reached]"));
  assert.equal(capped[3][1], "[omitted: the total diff size cap was reached]");
  assert.ok(capped.reduce((n, [, c]) => n + c.length, 0) < SR.SEC_TOTAL_BYTES + 500);
  assert.deepEqual(SR.parseReview(CLEAN), { findings: [] });
  assert.equal(SR.parseReview("no"), null);
  assert.equal(SR.parseReview("```json\n" + ISSUE + "\n```").findings[0].line, 3, "a fenced answer");
  assert.equal(SR.parseReview(JSON.stringify({ hasVulnerabilities: true, vulnerabilities: [{ filePath: "a.js", severity: "low", explanation: "x" }] })).findings.length, 0, "low is dropped, as Claude Code drops it");
  const two = SR.findingsNote([{ file: "a.js", line: 1, issue: "SQL built from text", fix: "use placeholders", severity: "high" }, { file: "b.js", line: 0, issue: "Token in the URL.", fix: "", severity: "medium" }]);
  assert.equal(two, "Possible security issues:\n• a.js:1, SQL built from text. Suggested fix: use placeholders.\n• b.js, token in the URL.\nWant me to fix them?");
  assert.match(SR.findingsForCoder([{ file: "a.js", line: 1, issue: "x", fix: "y", severity: "high" }]), /^\(Note from Coder's app, not the owner: .*nothing was changed/);
  assert.equal(SR.findingsNote([]), "");
  // (The checklist is the plugin's, with nothing of the reference's name in it: the model's words never show its name.)
  assert.match(SR.SEC_REVIEW_RUBRIC, /^You are a security expert reviewing code for CONCRETE security vulnerabilities/);
  assert.match(SR.SEC_REVIEW_RUBRIC, /\*\*SSRF \(Server-Side Request Forgery\)\*\*/);
  assert.doesNotMatch(SR.SEC_REVIEW_RUBRIC, /Claude|Anthropic/);
});

test("SR8 the setting: off unless turned on, checked, kept, and sent to the runner only when on", () => {
  assert.equal(R.prefsOf({}).secReview, false);
  assert.equal(R.prefsOf({ secReview: true }).secReview, true);
  assert.equal(R.prefsChange({}, { secReview: "yes" }).error, "The security review after each turn is on or off.");
  assert.equal(R.prefsChange({}, { secReview: true }).prefs.secReview, true);
  assert.equal(R.prefsChange({ secReview: true }, { suggestOff: true }).prefs.secReview, true, "another change keeps it");
  assert.equal(R.machinePrefs({}).secReview, undefined);
  assert.equal(R.machinePrefs({ secReview: true }).secReview, true);
  assert.ok(R.LOCAL_ACCOUNT_PREFS.includes("secReview"));
  assert.ok(RUN.ACCOUNT_PREFS.includes("secReview"));
  assert.deepEqual(RUN.withAccount({ prefs: { secReview: true } }).prefs, { secReview: true });
  assert.equal(S.prefsIn({ secReview: true }).secReview, true);
  assert.equal(S.prefsIn({}).secReview, undefined);
  // (The page: a switch, never a tick box, with the owner's one line, in Settings, General.)
  const page = src("public/coder.js");
  assert.match(page, /<input type="checkbox" class="cd-switch" role="switch" id="cdSetSecReview"' \+ \(prefs\.secReview \? ' checked' : ''\) \+ '><span><b>Security review after each turn<\/b><br>One extra Grok call after a turn that changed code\.<\/span><\/label>/);
  assert.match(page, /on\('cdSetSecReview'\)\.onchange = \(e\) => save\('secReview', e\.currentTarget\.checked\);/);
  assert.match(page, /if \(result && result\.secReviewing === true\) ltSecWatch\(run\.id, run\.next\);/);
});

test("SR9 a note saved after the turn (`after`) only adds the step: the chat's record and conversation stay as they are", async () => {
  const store = new Map();
  const bucket = {
    async get(k) { const v = store.get(k); return v === undefined ? null : { etag: "e" + v.length, async text() { return v; }, async json() { return JSON.parse(v); } }; },
    async head(k) { const v = store.get(k); return v === undefined ? null : { etag: "e" + v.length }; },
    async put(k, v) { store.set(k, typeof v === "string" ? v : String(v)); return { etag: "e" + String(v).length }; },
  };
  const meta = { id: "p1", where: "local", turn: 4, title: "t", status: "idle" };
  store.set("coder/u/p1/events.json", JSON.stringify([{ type: "done", text: "hi" }]));
  store.set("coder/u/p1/messages.json", JSON.stringify([{ role: "user", content: "x" }]));
  const note = { type: "note", warn: true, secReview: [{ file: "a.js", line: 1, issue: "x", fix: "y", severity: "high" }], text: "Possible security issue: a.js:1, x. Want me to fix it?" };
  const out = await L.saveLocalTurn(bucket, "u", meta, { events: [note], after: true });
  assert.deepEqual(out, meta, "the record is unchanged (no new turn counted)");
  assert.deepEqual(L.localTurnMeta(meta, { after: true, events: [note] }), meta);
  assert.equal(JSON.parse(store.get("coder/u/p1/events.json")).length, 2);
  assert.equal(JSON.parse(store.get("coder/u/p1/messages.json")).length, 1, "the conversation untouched");
});

test("SR10 the source keeps the order: the baseline is taken before Coder starts; the call is handed over after the answer and the suggestion", () => {
  const s = src("container/server.mjs"), a = src("container/coder-agent.mjs");
  assert.match(s, /const secOn = !!LOCAL && !gloopy && body\.github !== true && PREFS\.secReview === true;/);
  assert.match(s, /Promise\.all\(\[picsIn\(Array\.isArray\(body\.messages\) \? body\.messages : \[\], picsTo\), secBaseP\]\)\.then\(\(\[msgsIn\]\) => runCoder\(turnDeps, \{ (?:\.\.\.\(ownFiles \? \{ skillsRoot: ownFiles\.store\.root \} : \{\}\), )?(?:cloudModes: [^,]+, )?parts: LOCAL \? body\.parts : null, earlier: earlierBox, notices, secNote: secNewsTake\(project, body\.secFound\),/);
  const i = a.indexOf('emit({ type: "done", text: scrub(String(await displayedText(scrub(sg.text))))'), j = a.indexOf("deps.secReviewLater((messages, signal)"), k = a.indexOf('return end("done", { summary: scrub(sg.text)');
  assert.ok(i > 0 && j > i && k > j, "done, then the review handed over, then the turn's end");
});
