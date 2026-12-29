// AUDIT FOLLOW-UP, 2026-12-18 (the agent's permission checks):
//  AA-glob*   a wildcard is matched against the files on disk and each file it names is held to the Read and Edit rules;
//             with no way to work it out, it asks while such rules are set; the folder before a wildcard with no slash.
//  AA-opt*    files named by long options (diff --from-file/--to-file, grep --exclude-from, du/wc --files0-from, du -X).
//  AA-git*    git show / cat-file / log / blame / diff: the path in `rev:path`, after `--`, and plain words.
//  AA-dir*    du, readlink and realpath: their paths are checked against the working folders, as ls's are.
//  AA-req*    a big tool request's file is the owner's only (0600).
// No model calls: every model answer is a stub.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const P = await import("../container/coder-perms.mjs");
const B = await import("../container/coder-bashcheck.mjs");
const A = await import("../container/coder-agent.mjs");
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
