// THE GREP, GLOB AND NOTEBOOK_EDIT FINDINGS FIXED (2026-12-21; docs/tool-by-tool.md sections 5 to 7: FG1, FG2, FL1, FL2, FW1,
// FW2, FW3, and the owner's call O2), and the Permissions page's "Reading files outside this chat's folders" row offering Ask
// in the Auto list too (the owner, 2026-12-21). Coder's real loop with its real file tools where the machine allows it; the
// Windows paths through the same checks with Windows spellings (D:\a\proj\x). No AI call. The whole suite through the real
// runner: files-limits-1221.test.mjs (and the test buttons' files-dry on a real Mac and Windows).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { realpathSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const A = await import("../container/coder-agent.mjs");
const TC = await import("../container/coder-toolchoices.mjs");
const SE = await import("../container/coder-search.mjs");
const FR = await import("../container/coder-filerules.mjs");
const P = await import("../container/coder-perms.mjs");
const T = await import("../container/coder-tools.mjs");
const S = await import("../container/server.mjs");
const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const pageRules = (over = {}) => TC.applyToolChoices({ allow: [], ask: [], deny: [] }, over, { starting: true });

/** Coder's loop with its real file tools in `d` (as outsideread-1214.test.mjs's). */
async function loop(d, steps, { mode = "default", rules = pageRules(), ask = async () => ({ choice: "yes" }), home = "" } = {}) {
  const events = [], seen = [];
  let n = 0;
  const deps = {
    send: async (req) => {
      seen.push(req);
      if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
      if (!(req && Array.isArray(req.tools) && req.tools.length)) return say("ok");
      return steps[Math.min(n++, steps.length - 1)];
    },
    exec: async (x) => {
      const tm = /coder-tools\.mjs (\S+)$/.exec(String(x.command));
      if (!tm) return { code: 0, output: "" };
      const req = tm[1] === "@REQUEST" ? JSON.parse(x.payload) : JSON.parse(Buffer.from(tm[1], "base64").toString("utf8"));
      const out = spawnSync(process.execPath, ["--no-warnings", TOOLS, Buffer.from(JSON.stringify(req)).toString("base64")], { cwd: d, encoding: "utf8", env: { PATH: process.env.PATH, ...(home ? { HOME: home } : {}) } });
      return { code: out.status, output: out.stdout };
    },
    emit: (e) => events.push(e), sleep: async () => {}, here: () => d, root: d, ...(home ? { home } : {}), chatId: "fx-" + Math.random().toString(36).slice(2), where: (p) => (p.startsWith("/") ? p : d + "/" + p),
    ask: async (pid) => ask(events.find((e) => e.type === "permission" && e.pid === pid) || {}), toolSearch: "false", nestedSkills: false,
  };
  // (A local chat, as the desktop app's: its Auto mode and the Permissions page's Auto list.)
  const r = await A.runCoder(deps, { searchTools: true, text: "go", mode, messages: [], rules, local: { folder: d, home: home || d, platform: process.platform } });
  const told = (id) => { for (const q of [{ messages: r.messages }, ...seen]) for (const m of q.messages || []) if (m.role === "tool" && m.tool_call_id === id) return String(m.content || "").replace(/^\u0000coder-facts\u0000[^\n]*\n/, ""); return ""; };
  return { r, events, told, cards: events.filter((e) => e.type === "permission") };
}
async function computer() {
  const d = realpathSync(await mkdtemp(join(tmpdir(), "coder-fx1221-")));
  const proj = join(d, "proj"), out = join(d, "outside"), home = join(d, "home");
  await mkdir(join(proj, "src"), { recursive: true }); await mkdir(out); await mkdir(home);
  await writeFile(join(proj, "src", "a.js"), "foo\n"); await writeFile(join(proj, "src", "b.ts"), "foo\n");
  await writeFile(join(proj, "notes.md"), "foo\n"); await writeFile(join(proj, "c.py"), "foo\n");
  await writeFile(join(proj, "crlf.txt"), "hello\r\nworld\r\n");
  await writeFile(join(out, "o.txt"), "far away\n");
  return { d, proj, out, home };
}

// ── FG1 ──
test("FG1 grep's glob: a brace list then a comma is two globs (Claude Code 2.1.334); commas inside braces stay", async () => {
  assert.deepEqual(SE.grepGlobs("*.{js,ts},*.md"), ["*.{js,ts}", "*.md"]);
  assert.deepEqual(SE.grepGlobs("*.ts,*.tsx *.md"), ["*.ts", "*.tsx", "*.md"]);
  assert.deepEqual(SE.grepGlobs("*.{js,ts}"), ["*.{js,ts}"]);
  assert.deepEqual(SE.grepGlobs("{a,{b,c}},d"), ["{a,{b,c}}", "d"]);
  const c = await computer();
  const t = await loop(c.proj, [say("", [call("grep", { pattern: "foo", glob: "*.{js,ts},*.md" }, "g1")]), say("Done.")]);
  const got = t.told("g1");
  assert.match(got, /^Found 3 files\n/);
  assert.match(got, /a\.js/); assert.match(got, /b\.ts/); assert.match(got, /notes\.md/); assert.doesNotMatch(got, /c\.py/);
});

// ── FG2 ──
test("FG2 grep: $ matches at the end of a CRLF line (Claude Code 2.1.346); counts still read right", async () => {
  const c = await computer();
  const t = await loop(c.proj, [
    say("", [call("grep", { pattern: "hello$", output_mode: "content", path: "crlf.txt" }, "g1")]),
    say("", [call("grep", { pattern: "foo", output_mode: "count" }, "g2")]),
    say("Done."),
  ]);
  assert.equal(t.told("g1"), "1:hello");
  assert.match(t.told("g2"), /Found 4 total occurrences across 4 files\./);
});

// ── FL1 ──
test("FL1 glob: a pattern starting with ./ counts from the search's folder (Claude Code 2.1.334)", async () => {
  const c = await computer();
  const t = await loop(c.proj, [say("", [call("glob", { pattern: "./src/*.ts" }, "l1")]), say("", [call("glob", { pattern: "././src/*.js" }, "l2")]), say("Done.")]);
  assert.equal(t.told("l1"), join("src", "b.ts"));
  assert.equal(t.told("l2"), join("src", "a.js"));
});

// ── FL2 ──
test("FL2 Glob's switches from a project's .coder/settings.json: Claude Code's names and Coder's own; Claude Code's wins when both", () => {
  const d = realpathSync(spawnSync("mktemp", ["-d"], { encoding: "utf8" }).stdout.trim());
  mkdirSync(join(d, ".coder"));
  writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ env: { CODER_GLOB_HIDDEN: "false", CODER_GLOB_NO_IGNORE: "false" } }));
  let own = S.repoSettings(d, { trust: true, launch: null }).own;
  assert.equal(own.CODER_GLOB_HIDDEN, "false"); assert.equal(own.CODER_GLOB_NO_IGNORE, "false");
  assert.deepEqual([SE.searchSettingsFrom(own).hidden, SE.searchSettingsFrom(own).noIgnore], [false, false]);
  writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_GLOB_HIDDEN: "false" } }));
  own = S.repoSettings(d, { trust: true, launch: null }).own;
  assert.equal(own.CODER_GLOB_HIDDEN, "false");
  writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ env: { CODER_GLOB_HIDDEN: "true", CLAUDE_CODE_GLOB_HIDDEN: "false" } }));
  assert.equal(S.repoSettings(d, { trust: true, launch: null }).own.CODER_GLOB_HIDDEN, "false");
  // (A name no repository may set stays out, by either name.)
  writeFileSync(join(d, ".coder", "settings.json"), JSON.stringify({ env: { CODER_NOT_A_SETTING: "1" } }));
  assert.equal(S.repoSettings(d, { trust: true, launch: null }).own.CODER_NOT_A_SETTING, undefined);
});

// ── FW1 ──
test("FW1 Windows: a full Glob pattern from a drive names its folder (split at \\ too); Linux and Mac unchanged", () => {
  assert.deepEqual(SE.splitPattern("D:\\a\\proj\\src\\*.js", { win: true }), { baseDir: "D:\\a\\proj\\src", relativePattern: "*.js" });
  assert.deepEqual(SE.splitPattern("D:\\a\\proj\\src\\**\\*.js", { win: true }), { baseDir: "D:\\a\\proj\\src", relativePattern: "**/*.js" });
  assert.deepEqual(SE.splitPattern("D:/a/proj/src/*.js", { win: true }), { baseDir: "D:/a/proj/src", relativePattern: "*.js" });
  assert.deepEqual(SE.splitPattern("D:\\*.js", { win: true }), { baseDir: "D:\\", relativePattern: "*.js" });
  assert.deepEqual(SE.splitPattern("/a/b/*.js", { win: false }), { baseDir: "/a/b", relativePattern: "*.js" });
  assert.deepEqual(SE.splitPattern("/a/b\\*.js", { win: false }), { baseDir: "/a", relativePattern: "b\\*.js" });
  assert.equal(SE.fullGlobPattern("D:\\a\\*.js", true), true);
  assert.equal(SE.fullGlobPattern("D:\\a\\*.js", false), false);
  assert.equal(SE.fullGlobPattern("/a/*.js", false), true);
  assert.equal(SE.fullGlobPattern("src/*.js", true), false);
});

// ── FW2 and FW3: rules on Windows paths ──
const WIN = { root: "D:\\a\\proj", cwd: "D:\\a\\proj", home: "C:\\Users\\ana", roots: [] };
test("FW2 Windows: Grep with path into a folder a Read(secret/**) rule covers is refused in Claude Code's words", () => {
  const rules = { allow: [], ask: [], deny: ["Read(secret/**)"] };
  const d = P.fileToolDecision("grep", "D:\\a\\proj\\secret", { rules, ...WIN });
  assert.equal(d.verdict, "deny");
  assert.equal(d.why, "Permission to read D:\\a\\proj\\secret has been denied.");
  assert.equal(P.fileToolDecision("glob", "D:\\a\\proj\\secret\\sub", { rules, ...WIN }).verdict, "deny");
  assert.equal(P.fileToolDecision("grep", "D:\\a\\proj\\open", { rules, ...WIN }).verdict, "");
  // (A read, and the search's own result check: coder-search's denyCheck goes through the same matcher.)
  assert.equal(FR.fileRuleHit(rules.deny, "Read", "D:\\a\\proj\\secret\\s.txt", "deny", WIN), "Read(secret/**)");
  // (Every anchor, in POSIX form as Claude Code's docs say: //d/…, /…, ~/….)
  assert.equal(FR.fileRuleHit(["Read(//d/a/proj/secret/**)"], "Read", "D:\\a\\proj\\secret\\s.txt", "deny", WIN), "Read(//d/a/proj/secret/**)");
  assert.equal(FR.fileRuleHit(["Read(/secret/**)"], "Read", "D:\\a\\proj\\secret\\s.txt", "deny", WIN), "Read(/secret/**)");
  assert.equal(FR.fileRuleHit(["Read(~/.env)"], "Read", "C:\\Users\\ana\\.env", "deny", WIN), "Read(~/.env)");
  // (Where a link leads, looked up in Windows spelling and matched in POSIX form.)
  const asked = [];
  const real = (p) => { asked.push(p); return p === "D:\\a\\proj\\link" ? "D:\\a\\proj\\secret\\s.txt" : p; };
  assert.equal(FR.fileRuleHit(rules.deny, "Read", "D:\\a\\proj\\link", "deny", { ...WIN, real }), "Read(secret/**)");
  assert.ok(asked.every((p) => !p.startsWith("/")), "real() is given Windows paths: " + asked.join(" "));
  // (Linux and Mac: nothing changes.)
  assert.equal(FR.withPosixPaths("/a/proj/x", { root: "/a/proj" }), null);
  const lin = P.fileToolDecision("grep", "/a/proj/secret", { rules, root: "/a/proj", cwd: "/a/proj" });
  assert.equal(lin.why, "Permission to read /a/proj/secret has been denied.");
});
test("FW3 Windows: an Edit(locked/**) rule refuses notebook_edit before any card, as on Linux and Mac", () => {
  const rules = { allow: [], ask: [], deny: ["Edit(locked/**)"] };
  for (const tool of ["notebook_edit", "edit", "write"]) {
    const d = P.fileToolDecision(tool, "D:\\a\\proj\\locked\\l.ipynb", { rules, ...WIN });
    assert.equal(d.verdict, "deny", tool);
    assert.equal(d.why, "File is in a directory that is denied by your permission settings.", tool);
  }
  assert.equal(P.fileToolDecision("notebook_edit", "D:\\a\\proj\\in.ipynb", { rules, ...WIN }).verdict !== "deny", true);
  assert.equal(P.fileToolDecision("notebook_edit", "/a/proj/locked/l.ipynb", { rules, root: "/a/proj" }).verdict, "deny");
});

// ── O2 ──
test("O2 notebook_edit: an edit_mode or cell_type it does not have is refused in Claude Code's words (InputValidationError)", () => {
  const nb = "/x/n.ipynb";
  const m = T.notebookInputProblem({ notebook_path: nb, new_source: "a", edit_mode: "move" });
  assert.equal(m, 'InputValidationError: [\n  {\n    "code": "invalid_value",\n    "values": [\n      "replace",\n      "insert",\n      "delete"\n    ],\n    "path": [\n      "edit_mode"\n    ],\n    "message": "Invalid option: expected one of \\"replace\\"|\\"insert\\"|\\"delete\\""\n  }\n]');
  const c = T.notebookInputProblem({ notebook_path: nb, new_source: "a", cell_type: "raw" });
  assert.match(c, /^InputValidationError: \[/);
  assert.match(c, /"path": \[\n {6}"cell_type"\n {4}\]/);
  assert.match(c, /expected one of \\"code\\"\|\\"markdown\\"/);
  assert.match(T.notebookInputProblem({ notebook_path: nb, new_source: "a", edit_mode: 5 }), /^InputValidationError: /);
  assert.equal(T.notebookInputProblem({ notebook_path: nb, new_source: "a", cell_type: "code", edit_mode: "insert" }), "");
});

// ── OUTSIDE READS: ASK IN AUTO TOO ──
test("OA1 the outside-read row offers Ask in the Auto list (still Always allow to start); the choice is kept and reaches the machine", () => {
  const rd = TC.FOLDER_ROWS.find((r) => r.id === TC.OUTSIDE_READ);
  assert.deepEqual(TC.rowChoices(rd, "auto"), ["allow", "ask", "deny"]);
  assert.deepEqual(TC.rowChoices(rd, "manual").sort(), ["allow", "ask", "deny"]);
  assert.equal(TC.rowDefault(rd, "auto"), "allow");
  const ch = TC.changeToolChoice({}, TC.OUTSIDE_READ, "ask", "auto");
  assert.equal(ch.error, undefined);
  assert.equal(ch.choices["auto:" + TC.OUTSIDE_READ], "ask");
  assert.equal(TC.cleanToolChoices(ch.choices)["auto:" + TC.OUTSIDE_READ], "ask", "kept by the cleaner");
  const a = TC.applyToolChoices({ allow: [] }, ch.choices, { starting: true });
  assert.deepEqual([a.toolChoices.outsideRead, a.forAuto.toolChoices.outsideRead], ["ask", "ask"]);
  // (Other ordinary rows still offer Always allow and Never only in Auto.)
  assert.match(TC.changeToolChoice({}, "edit", "ask", "auto").error || "", /Always allow or Never/);
});
test("OA2 Auto with the row on Ask: read, grep and glob outside the folders show the outside card (No: not run); on Always allow, none", async () => {
  const c = await computer();
  const steps = () => [
    say("", [call("read", { file_path: join(c.out, "o.txt") }, "r1")]),
    say("", [call("grep", { pattern: "far", path: c.out }, "g1")]),
    say("", [call("glob", { pattern: "*.txt", path: c.out }, "l1")]),
    say("", [call("read", { file_path: join(c.proj, "notes.md") }, "r2")]),
    say("Done."),
  ];
  const open = await loop(c.proj, steps(), { mode: "auto", home: c.home, rules: pageRules(), ask: async () => { throw new Error("no card expected"); } });
  assert.deepEqual(open.cards.map((x) => x.why), []);
  assert.match(open.told("r1"), /far away/); assert.match(open.told("l1"), /o\.txt/);
  const asked = await loop(c.proj, steps(), { mode: "auto", home: c.home, rules: pageRules({ ["auto:" + TC.OUTSIDE_READ]: "ask" }), ask: async () => ({ choice: "no", comment: "No to this one. Go on with the next item." }) });
  assert.deepEqual(asked.cards.map((x) => [x.tool, x.why]), [
    ["read", "Coder wants to read " + join(c.out, "o.txt") + ", which is outside the working folders."],
    ["grep", "Coder wants to search " + c.out + ", which is outside the working folders."],
    ["glob", "Coder wants to search " + c.out + ", which is outside the working folders."],
  ]);
  for (const id of ["r1", "g1", "l1"]) assert.doesNotMatch(asked.told(id), /far away|o\.txt/, id);
  assert.match(asked.told("r2"), /foo/);
});

// ── AY3 and PW1: the same root, Windows paths (docs/tool-by-tool.md sections 9 and 10) ──
test("AY3 Windows: send_user_file's check (read's, on the file's path) refuses a file a Read(secret/**) rule covers", async () => {
  const rules = { allow: [], ask: [], deny: ["Read(secret/**)"] };
  // (send_user_file asks fileToolDecision("read", …) for each file before anything is looked at: coder-agent.mjs.)
  const d = P.fileToolDecision("read", "D:\\a\\proj\\secret\\s.txt", { rules, ...WIN, input: { path: "secret\\s.txt" } });
  assert.equal(d.verdict, "deny");
  assert.equal(d.why, "File is in a directory that is denied by your permission settings.");
  assert.equal(P.fileToolDecision("read", "D:\\a\\proj\\open.txt", { rules, ...WIN }).verdict !== "deny", true);
  assert.equal(P.fileToolDecision("read", "/a/proj/secret/s.txt", { rules, root: "/a/proj" }).why, "File is in a directory that is denied by your permission settings.");
  const agent = (await import("node:fs")).readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.match(agent, /c\.name === "send_user_file" && isLocal\)[\s\S]{0,6000}fileToolDecision\("read", targetFor\("read", \{ path \}\)/);
});
test("PW1 Windows: the chat's plan file (D:\\…) is written in Plan with no card, as on Mac and Linux; other files still ask", async () => {
  const W = await import("../container/coder-winpath.mjs");
  const B = await import("../container/coder-bashcheck.mjs");
  assert.equal(W.posixFull("D:\\a\\x.md"), "/d/a/x.md"); assert.equal(W.posixFull("D:/a/x.md"), "/d/a/x.md"); assert.equal(W.posixFull("/a/x.md"), "/a/x.md"); assert.equal(W.posixFull("x.md"), "");
  const rules = pageRules();
  const PF = "C:\\Users\\ana\\.coder\\projects\\p\\c.plans\\fix-it.md";
  for (const tool of ["write", "edit"]) {
    assert.equal(P.fileToolDecision(tool, PF, { rules, ...WIN, mode: "plan", planFile: PF }).verdict, "", tool + ": the plan file, no card");
    assert.equal(P.fileToolDecision(tool, "C:/Users/ana/.coder/projects/p/c.plans/fix-it.md", { rules, ...WIN, mode: "plan", planFile: PF }).verdict, "", tool + ": in either spelling");
    assert.equal(P.fileToolDecision(tool, PF, { rules, ...WIN, mode: "plan", planFile: "" }).verdict, "ask", tool + ": no plan file, the page's row asks");
    assert.equal(P.fileToolDecision(tool, "D:\\a\\proj\\other.md", { rules, ...WIN, mode: "plan", planFile: PF }).verdict, "ask", tool + ": another file asks");
  }
  // (Linux and Mac unchanged.)
  assert.equal(P.fileToolDecision("write", "/h/p.md", { rules, root: "/a", mode: "plan", planFile: "/h/p.md" }).verdict, "");
  // A command writing it (bashDecision, Accept edits): as on Linux, not "outside the working directories".
  const bd = (pf) => P.bashDecision("echo x > C:/Users/ana/.coder/projects/p/c.plans/fix-it.md", { mode: "acceptEdits", rules: { allow: [], ask: [], deny: [] }, cwd: "D:\\a\\proj", workdirs: ["D:\\a\\proj"], real: (p) => p, home: "C:\\Users\\ana", planFile: pf });
  assert.equal(bd(PF).verdict, "allow"); assert.equal(bd("").verdict, "ask");
  // commandAsk: the plan file in .coder\plans is no protected-file card; another file there is.
  const ROOT = "D:\\a\\proj", IN = ROOT + "\\.coder\\plans\\p.md";
  const deps = { root: ROOT, home: "C:\\Users\\ana", where: (p) => (/^[A-Za-z]:/.test(p) ? p : ROOT + "\\" + p.replace(/\//g, "\\")) };
  const ca = (cmd, pf) => A.commandAsk(cmd, deps, ROOT, { real: (p) => B.realPath(p), allowed: () => false, planFile: pf });
  assert.equal(ca("echo x > .coder/plans/p.md", IN), null);
  assert.equal(ca("echo x > .coder/plans/p.md", "").kind, "protected");
  assert.equal(ca("echo x > .coder/plans/o.md", IN).kind, "protected");
});

// ── O-AY2: send_user_file outside the folders follows the outside-read row in every mode ──
test("O-AY2 send_user_file of a file outside the chat's folders: Always allow sends, Ask shows the card, Never refuses, in Manual and Auto alike", async () => {
  const c = await computer();
  const steps = () => [say("", [call("send_user_file", { files: [join(c.out, "o.txt")], status: "normal" }, "s1")]), say("Done.")];
  const seen = {};
  for (const mode of ["default", "auto"]) {
    const list = mode === "auto" ? "auto:" : "";
    for (const v of ["allow", "ask", "deny"]) {
      let carded = 0;
      const t = await loop(c.proj, steps(), { mode, home: c.home, rules: pageRules({ [list + TC.OUTSIDE_READ]: v }), ask: async () => { carded++; return { choice: "no", comment: "No to this one. Go on." }; } });
      const out = t.told("s1");
      seen[mode + "/" + v] = [carded, /^sent: /.test(out), /not sent/.test(out)];
      if (v === "ask") assert.equal(t.cards[0] && t.cards[0].why, "Coder wants to read " + join(c.out, "o.txt") + ", which is outside the working folders.", mode);
    }
  }
  assert.deepEqual(seen, {
    "default/allow": [0, true, false], "default/ask": [1, false, true], "default/deny": [0, false, true],
    "auto/allow": [0, true, false], "auto/ask": [1, false, true], "auto/deny": [0, false, true],
  });
  // (The starting lists: Manual asks, Auto sends.)
  let n = 0;
  await loop(c.proj, steps(), { mode: "auto", home: c.home, ask: async () => { n++; return { choice: "no" }; } });
  assert.equal(n, 0);
});
