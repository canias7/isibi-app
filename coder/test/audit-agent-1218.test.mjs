// AUDIT FOLLOW-UP, 2026-12-18 (the agent's permission checks):
//  AA-glob*   a wildcard is matched against the files on disk and each file it names is held to the Read and Edit rules;
//             with no way to work it out, it asks while such rules are set; the folder before a wildcard with no slash.
//  AA-opt*    files named by long options (diff --from-file/--to-file, grep --exclude-from, du/wc --files0-from, du -X).
//  AA-git*    git show / cat-file / log / blame / diff: the path in `rev:path`, after `--`, and plain words.
//  AA-dir*    du, readlink and realpath: their paths are checked against the working folders, as ls's are.
//  AA-req*    a big tool request's file is the owner's only (0600).
//  AA-cc*     computer control and the chat's mode. (Changed 2026-12-19: only the voice uses the screen. A chat has no screen
//             tools, so a chat's "type" or "click" is never done, whatever its mode; the desktop app's gate is kept in
//             computer-run.js and checked here on its own.)
// No model calls: every model answer is a stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const P = await import("../container/coder-perms.mjs");
const B = await import("../container/coder-bashcheck.mjs");
const CK = await import("../container/coder-checker.mjs");
const A = await import("../container/coder-agent.mjs");
const require = createRequire(import.meta.url);
const C = require("../desktop/computer.js");
const R = require("../desktop/computer-run.js");
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

function folder() {
  const d = mkdtempSync(join(tmpdir(), "aa-"));
  writeFileSync(join(d, ".env"), "SECRET=1");
  writeFileSync(join(d, "a.js"), "");
  mkdirSync(join(d, "sub"));
  writeFileSync(join(d, "sub", ".env"), "");
  return d;
}
const RULES = { allow: [], deny: ["Read(./.env)"], ask: [] };
const decide = (cmd, d, more = {}) => P.bashDecision(cmd, { mode: "default", rules: RULES, cwd: d, workdirs: [d], home: "/home/u", expand: (p) => B.expandGlob(p), ...more });

// ── WILDCARDS ──
test("AA-glob1 expandGlob names what bash would: dot files only for a dotted pattern, [..] and [!..] sets, several folders deep", () => {
  const d = folder();
  const rel = (p) => { const r = B.expandGlob(d + "/" + p); return r && r.map((x) => x.slice(d.length)).sort(); };
  assert.deepEqual(rel(".en?"), ["/.env"]);
  assert.deepEqual(rel(".e*"), ["/.env"]);
  assert.deepEqual(rel(".[e]nv"), ["/.env"]);
  assert.deepEqual(rel(".[!x]nv"), ["/.env"]);
  assert.deepEqual(rel("*"), ["/a.js", "/sub"], "a plain * leaves dot files out");
  assert.deepEqual(rel("*/.env"), ["/sub/.env"]);
  assert.deepEqual(rel("[a-z].js"), ["/a.js"]);
  assert.deepEqual(rel("nothing*"), []);
  assert.equal(B.expandGlob(d + "/[[:alpha:]]*"), null, "a character class can't be worked out");
  assert.equal(B.expandGlob("/no-such-folder-aa/*"), null, "nor a folder that isn't there");
});

test("AA-glob2 with a Read deny rule on .env, a wildcard that names it is refused, in Manual and in Auto", () => {
  const d = folder();
  for (const mode of ["default", "auto"]) {
    for (const cmd of ["cat .en?", "cat .e*", "cat .[e]nv", "head -n5 .en*", "grep -h . .e?v", "cat < .en?"]) {
      const r = decide(cmd, d, { mode });
      assert.equal(r.verdict, "deny", mode + " " + cmd + " " + JSON.stringify(r));
    }
    assert.equal(decide("cat *.js", d, { mode }).verdict, "allow", "a wildcard that names no protected file is as before");
  }
});

test("AA-glob3 with no way to work a wildcard out, it asks while Read rules are set; with none set, nothing changes", () => {
  const d = folder();
  const r = P.bashDecision("cat .en?", { mode: "auto", rules: RULES, cwd: d, workdirs: [d] });
  assert.equal(r.verdict, "ask"); assert.match(r.why, /wildcard expansion/);
  assert.equal(P.bashDecision("cat .en?", { mode: "default", rules: { allow: [], deny: [], ask: [] }, cwd: d, workdirs: [d] }).verdict, "allow");
});

test("AA-glob4 the folder before a wildcard with no slash is the folder it runs in", () => {
  const f = P.commandFiles(P.readCommand("cat .en?", { cwd: "/w" }), { cwd: "/w" });
  assert.equal(f[0].path, "/w"); assert.equal(f[0].pat, "/w/.en?");
  assert.equal(P.commandFiles(P.readCommand("cat src/*.js", { cwd: "/w" }), { cwd: "/w" })[0].path, "/w/src");
});

test("AA-glob5 the machine hands the expander to its permission checks", () => {
  const agent = read("container/coder-agent.mjs");
  assert.match(agent, /realPath, expandGlob, leadsTo/);
  assert.ok((agent.match(/expand: \((p|q)\) => expandGlob\(\1\)/g) || []).length >= 6);
});

// ── FILES NAMED BY OPTIONS ──
test("AA-opt1 diff --from-file / --to-file (and their short starts), grep --exclude-from: held to the rules and the folders", () => {
  const d = folder();
  for (const cmd of ["diff --from-file=.env /dev/null", "diff --from=.env /dev/null", "diff --from-file .env x", "grep --exclude-from=.env x ."]) assert.equal(decide(cmd, d).verdict, "deny", cmd);
  const out = decide("diff a --to-file=/home/u/.ssh/id_rsa", d);
  assert.equal(out.verdict, "ask"); assert.match(out.why, /diff in '\/home\/u\/\.ssh\/id_rsa' was blocked/);
  assert.equal(decide("grep --exclude-from=/etc/shadow x .", d).verdict, "ask");
  assert.equal(decide("diff a.js b.js", d).verdict, "allow");
});

test("AA-opt2 --files0-from: outside the folder asks; the files listed inside can't be checked, so it is not read-only and asks while Read rules are set", () => {
  const d = folder();
  for (const cmd of ["du --files0-from=/home/u/list", "wc --files0-from=/home/u/list", "du -X /home/u/x ."]) assert.equal(decide(cmd, d).verdict, "ask", cmd);
  const none = { allow: [], deny: [], ask: [] };
  assert.equal(P.bashDecision("wc --files0-from=list", { mode: "default", rules: none, cwd: d, workdirs: [d] }).verdict, "ask", "Manual asks: not read-only");
  const r = P.bashDecision("wc --files0-from=list", { mode: "auto", rules: RULES, cwd: d, workdirs: [d], expand: (p) => B.expandGlob(p) });
  assert.equal(r.verdict, "ask"); assert.match(r.why, /files0-from/);
});

// ── GIT'S HISTORY ──
test("AA-git1 git show / cat-file / log / blame / diff can't print a denied file from history", () => {
  const d = folder();
  for (const cmd of ["git show :.env", "git show HEAD:.env", "git show :0:.env", "git show main~2:.env", "git cat-file -p HEAD:.env", "git log -p -- .env", "git log -p .env", "git blame .env", "git diff HEAD:.env HEAD~1:.env", "git -C . show HEAD:.env"]) {
    for (const mode of ["default", "auto"]) assert.equal(decide(cmd, d, { mode }).verdict, "deny", mode + " " + cmd);
  }
  for (const cmd of ["git show HEAD", "git log --oneline -n 5", "git show HEAD:a.js", "git log --format=%H -- src", "git cat-file -t HEAD", "git show :/fix"]) assert.equal(decide(cmd, d).verdict, "allow", cmd);
});

// ── FOLDERS ──
test("AA-dir1 du, readlink and realpath outside the working folders ask, as ls does; inside they run", () => {
  const d = folder();
  const none = { allow: [], deny: [], ask: [] };
  const at = (cmd) => P.bashDecision(cmd, { mode: "default", rules: none, cwd: d, workdirs: [d], home: "/home/u" });
  for (const cmd of ["du -s /home/u", "readlink /home/u/x", "realpath /home/u/x", "ls /home/u"]) { const r = at(cmd); assert.equal(r.verdict, "ask", cmd); assert.match(r.why, /was blocked/); }
  assert.match(at("du -s /home/u").why, /estimate file space usage in/);
  for (const cmd of ["du -sh .", "readlink -f ./a.js", "realpath a.js"]) assert.equal(at(cmd).verdict, "allow", cmd);
});

// ── THE REQUEST FILE ──
test("AA-req1 a big tool request's file is written readable by its owner only (0600), as a hook reads it", async () => {
  const S = await import("../container/server.mjs");
  assert.equal(S.REQUEST_FILE_MODE, 0o600);
  assert.match(read("container/server.mjs"), /constants\.O_NOFOLLOW, REQUEST_FILE_MODE\);/);
  // On a real machine: a PreToolUse hook (its input arrives through that file) records the file's mode.
  const roots = { root: mkdtempSync(join(tmpdir(), "aa-r-")), gitRoot: mkdtempSync(join(tmpdir(), "aa-g-")), memRoot: mkdtempSync(join(tmpdir(), "aa-m-")), bgRoot: mkdtempSync(join(tmpdir(), "aa-b-")), home: mkdtempSync(join(tmpdir(), "aa-h-")) };
  const out = join(mkdtempSync(join(tmpdir(), "aa-o-")), "mode.txt");
  const hookCmd = "node -e " + JSON.stringify("const fs = require('fs'); const st = fs.fstatSync(0); fs.writeFileSync(process.argv[1], (st.isFile() ? 'file ' : 'other ') + (st.mode & 0o777).toString(8))") + " " + JSON.stringify(out);
  const hooks = { hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: hookCmd }] }] } };
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const steps = [say("", [call("bash", { command: "echo hi", description: "Say hi" }, "b1")]), say("Done.")];
  let n = 0;
  const isSuggest = (req) => { const m = req && Array.isArray(req.messages) ? req.messages.at(-1) : null; return !!(m && m.content === A.SUGGEST_ASK); };
  const srv = http.createServer(S.createApp({ ...roots, send: async (req) => (isSuggest(req) ? say("NONE") : steps[Math.min(n++, steps.length - 1)]) }));
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + srv.address().port;
  try {
    const t = await fetch(base + "/turn", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ mode: "auto", project: "aa-req", text: "go", messages: [], hooks }) });
    assert.equal(t.status, 200);
    let st;
    for (let i = 0; i < 400; i++) { st = await (await fetch(base + "/state?project=aa-req&since=0")).json(); if (st.result) break; await new Promise((ok) => setTimeout(ok, 50)); }
    assert.ok(st && st.result, "the turn ended");
    assert.ok(existsSync(out), "the hook ran: " + JSON.stringify(st.events.filter((e) => !["skills", "startup"].includes(e.type))).slice(0, 1500));
    assert.equal(readFileSync(out, "utf8"), "file 600", "its input is the request file, 0600");
  } finally { srv.close(); }
});

// ── COMPUTER CONTROL AND THE CHAT'S MODE ──
test("AA-cc1 which steps act (changed 2026-12-19: the chat's side of this list is gone with its screen tools)", () => {
  assert.equal(existsSync(new URL("../container/coder-computer.mjs", import.meta.url)), false);
  for (const s of ["look", "list_elements", "scroll", "show_on_screen"]) assert.ok(!C.ACTING_STEPS.includes(s), s);
});

function rig({ mode = "full", apps = [], front = { name: "Notes" } } = {}) {
  const did = [];
  const native = {
    frontApp: async () => front, appAt: async () => front, windows: async () => [],
    click: async (...a) => { did.push(["click", ...a]); }, type: async (t) => { did.push(["type", t]); }, key: async (...a) => { did.push(["key", ...a]); },
    scroll: async (...a) => { did.push(["scroll", ...a]); }, drag: async (...a) => { did.push(["drag", ...a]); }, openApp: async (n) => { did.push(["open", n]); }, elements: async () => ({ elements: [] }),
  };
  const capture = async () => ({ type: "jpeg", data: "AAAA", width: 1372, height: 887, bounds: { x: 0, y: 0, width: 1728, height: 1117 } });
  const overlay = { show: () => {}, hide: () => {}, countdown: async () => true, cancelCountdown: () => {}, draw: () => {} };
  const comp = R.makeComputer({ settings: () => ({ mode, apps }), native, capture, overlay, isSelf: () => false, selfRects: () => [], sleep: async () => {}, settleMs: 0, riskyMs: 0 });
  return { comp, did };
}

test("AA-cc2 the desktop app's gate: Manual holds a step until the app is allowed this turn; Auto holds every step until it is passed; looking is never held", async () => {
  const { comp, did } = rig();
  let r = await comp.act("c", "type", { text: "hi" }, { gate: "manual", passed: [] });
  assert.equal(r.ok, false); assert.deepEqual(r.gate, { app: "Notes", step: "type" }); assert.equal(did.length, 0);
  assert.equal((await comp.act("c", "type", { text: "hi" }, { gate: "manual", passed: ["Notes"] })).ok, true, "passed for this step");
  comp.grant("c", "Notes", "once");
  assert.equal((await comp.act("c", "key", { keys: "cmd+s" }, { gate: "manual", passed: [] })).ok, true, "allowed for the turn");
  comp.endTurn("c");
  assert.ok((await comp.act("c", "type", { text: "x" }, { gate: "manual", passed: [] })).gate, "asked again next turn");
  comp.grant("c", "Notes", "once");
  assert.ok((await comp.act("c", "type", { text: "x" }, { gate: "auto", passed: [] })).gate, "Auto: every step, whatever was granted");
  assert.equal((await comp.act("c", "look", {}, { gate: "auto", passed: [] })).ok, true);
  assert.equal((await comp.act("c", "type", { text: "y" })).ok, true, "no gate asked for: as before");
  // (Changed 2026-12-19: main.js no longer passes a chat's gate on; it refuses a chat's step: AA-cc5.)
  assert.match(read("desktop/main.js"), /const CHAT_SCREEN_REFUSED = "Screen control is only for the voice\.";/);
});

// (AA-cc3 and AA-cc4 tested the chat's computerCall, its Manual card and the safety check's line for a screen step: gone with
//  the chats' screen tools, 2026-12-19. What is left: the safety check has no screen step's line any more.)
test("AA-cc4 the safety check has no line of its own for a screen step any more (changed 2026-12-19)", () => {
  assert.doesNotMatch(read("container/coder-checker.mjs"), /name === "computer"\) return "computer: "/);
  assert.match(CK.actionShown("computer", { step: "type", app: "Terminal", text: "x" }), /^computer: \{/, "only the generic line, as for any tool");
});

async function turnWith(mode, { block = false, gate = true } = {}) {
  const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
  const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
  const steps = [say("", [call("type", { text: "hello" }, "t1")]), say("", [call("click", { x: 1, y: 1 }, "t2")]), say("done")];
  let n = 0;
  const events = [], acts = [], checks = [];
  const granted = new Set();
  const hub = { mode: "frames", gate, act: async (name, args, label, more) => { acts.push([name, more]); if (more && more.gate && !more.passed.includes("Notes") && (more.gate === "auto" || !granted.has("Notes"))) return { ok: false, gate: { app: "Notes", step: name } }; return { ok: true, text: "Done: " + name }; }, grant: async (app) => { granted.add(app); } };
  const r = await A.runCoder({
    send: async (req) => {
      if (/safety checker/i.test(String((req.messages[0] || {}).content || ""))) { checks.push(JSON.stringify(req.messages)); return say(block ? '{"decision":"block","rule":"R1","reason":"types into another app"}' : '{"decision":"allow"}'); }
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async () => ({ code: 0, output: "" }), emit: (e) => events.push(e), here: () => "/w", root: "/w", chatId: "aa", where: (p) => p,
    ask: async () => ({ choice: "yes" }), computer: hub, mode: () => mode,
  }, { text: "go", mode, messages: [], local: { folder: "/w", home: "/h", platform: "darwin" }, checker: true });
  return { r, events, acts, checks, cards: events.filter((e) => e.type === "permission" || (e.tool === "computer_app" && e.what)) };
}

// (Changed 2026-12-19: only the voice uses the screen. A chat's "type" and "click" are no tools of its, in any mode: nothing
//  is asked, checked or done, even with a desktop app's computer handed in.)
test("AA-cc5 a chat's screen steps are never done, in Manual, Auto or Bypass permissions: no card, no check, no step", async () => {
  for (const mode of ["default", "auto", "bypassPermissions"]) {
    const t = await turnWith(mode);
    assert.equal(t.r.status, "done", mode);
    assert.equal(t.acts.length, 0, mode + ": the desktop app was never asked");
    assert.equal(t.events.filter((e) => e && e.tool === "computer_app").length, 0, mode);
    assert.equal(t.events.filter((e) => e && e.tool === "computer").length, 0, mode);
    assert.equal(t.checks.length, 0, mode);
    const said = t.r.messages.filter((m) => m.role === "tool").map((m) => String(m.content));
    assert.equal(said.length, 2, mode);
    for (const m of said) assert.doesNotMatch(m, /^Done/, mode + ": " + m);
  }
});
