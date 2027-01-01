// /security-scan (2026-12-19, owner-approved): a whole-project security scan, read-only, in the chat's folder. Copied from the
// reference's security scan plugin and its security-review command: the steps (scope, threat model, scanning, verify, rank,
// fix), the HIGH / MEDIUM / LOW scale, the exclusions, a coverage section, and caps on big folders. The model is faked: no
// paid call anywhere in this file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const A = await import("../container/coder-agent.mjs");
const S = await import("../container/coder-secscan.mjs");
const R = await import("../src/coder-routes.mjs");
const { BUILTIN_PROMPT_COMMANDS } = await import("../container/coder-hookevents.mjs");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const ROUTES = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });

/** A fake folder: `n` risky files, plus what the scan must leave out. */
function fakeRepo(n = 10) {
  const root = mkdtempSync(join(tmpdir(), "secscan-"));
  mkdirSync(join(root, "src/routes"), { recursive: true });
  mkdirSync(join(root, "src/auth"), { recursive: true });
  mkdirSync(join(root, "node_modules/left"), { recursive: true });
  mkdirSync(join(root, "test"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "x", dependencies: { express: "*" } }));
  writeFileSync(join(root, "package-lock.json"), "{}");
  writeFileSync(join(root, "README.md"), "# x");
  writeFileSync(join(root, "logo.png"), "png");
  writeFileSync(join(root, "node_modules/left/index.js"), "require('child_process').exec(x)");
  writeFileSync(join(root, "test/auth.test.js"), "exec(req.query.x)");
  writeFileSync(join(root, "src/big-handler.js"), "// handler\n" + "x".repeat(S.SCAN_CAPS.fileBytes + 10));
  writeFileSync(join(root, "src/util.js"), "export const add = (a, b) => a + b;\n");
  for (let i = 0; i < n; i++) writeFileSync(join(root, "src/routes/r" + i + ".js"), "app.get('/r" + i + "', (req, res) => require('child_process').exec('ls ' + req.query.dir));\n" + "// pad\n".repeat(2000));
  writeFileSync(join(root, "src/auth/login.js"), "const jwt = require('jsonwebtoken'); const password = req.body.password;\n");
  return root;
}

async function run(steps, { secScan = true, root = "/work/secscan", deps = {} } = {}) {
  const seen = [], events = [], ran = [];
  let n = 0;
  const out = await A.runCoder({
    send: async (req) => { seen.push(req); return steps[Math.min(n++, steps.length - 1)]; },
    exec: async (x) => { ran.push(String(x.command || "")); return { code: 0, output: "" }; },
    emit: (e) => events.push(e), sleep: async () => {}, here: () => root, root, home: "/home/dev", chatId: "secscan",
    where: (p) => (p.startsWith("/") ? p : root + "/" + p), ask: async () => ({ choice: "yes" }), toolSearch: "false", nestedSkills: false, ...deps,
  }, { text: S.secScanTurn(""), mode: "auto", secScan });
  const told = (id) => { for (const m of out.messages) if (m.role === "tool" && m.tool_call_id === id) return String(m.content); return ""; };
  const names = (k = 0) => (seen[k].tools || []).map((t) => t.function && t.function.name).filter(Boolean);
  return { out, seen, events, ran, told, names };
}

test("SS1 /security-scan is registered: the / menu (both wordings), a local chat's turn command, the server's turn and the hook events", () => {
  assert.match(PAGE, /\['\/security-scan', 'Look for security risks in the whole project and list them, the worst first; it changes nothing/);
  assert.match(PAGE, /'\/security-scan': 'Look for security risks in this whole folder and list them, the worst first; it changes nothing/);
  assert.match(PAGE, /const LOCAL_TURN_CMDS = \/\^\\\/\(init\|review\|code-review\|security-review\|security-scan\|/);
  assert.ok(PAGE.includes("'/security-review', '/security-scan', '/skill-doctor'"));
  assert.ok(PAGE.includes("...(turn && turn.secScan === true ? { secScan: true } : {})"), "the page sends the flag with the turn");
  assert.ok(BUILTIN_PROMPT_COMMANDS.includes("security-scan"));
  const t = R.slashTurn("/security-scan", { local: true });
  assert.equal(t.secScan, true);
  assert.equal(t.label, "/security-scan");
  assert.equal(t.text, S.SECSCAN_TEXT);
  const f = R.slashTurn("/security-scan the payments API", { local: true });
  assert.match(f.text, /The person added \(an area to focus on, or something about the system\): the payments API$/);
  // (Cloud chats run it too since 2026-12-24, and as here only with the read-only runner: the flag goes to their computer with the turn.)
  const cloud = R.slashTurn("/security-scan", { local: false });
  assert.deepEqual([cloud.secScan, cloud.text], [true, S.SECSCAN_TEXT]);
  assert.match(ROUTES, /post\("\/turn", \{[^\n]*secScan/, "a cloud turn hands the flag to its computer");
  assert.ok(ROUTES.includes("...(turn.secScan ? { secScan: true } : {})"), "local-setup hands the flag to the page");
  assert.ok(SERVER.includes("secScan: !gloopy && body.github !== true && body.secScan === true"), "the runner passes it to runCoder");
});

test("SS2 the scan's ask copies the reference's structure: steps, categories, the severity scale, exclusions, the report and its last line", () => {
  const t = S.SECSCAN_TEXT;
  for (const k of ["1. Scope", "2. Threat model and attack surface", "3. Scanning", "4. Verify each candidate", "5. Rank", "6. Suggest a fix", "HIGH = directly exploitable", "MEDIUM = needs specific conditions", "LOW = defense in depth", "more than 80% sure", "below 0.8", "DO NOT REPORT: denial of service", "## Findings", "## Coverage", "**What's wrong:**", "**Why it matters:**", "**Fix:**", "End with the line: Which should I fix?", "Change nothing now"]) assert.ok(t.includes(k), k);
  for (const k of ["Input validation", "Authentication and authorization", "Crypto and secrets", "Injection and code execution", "Data exposure", "Dependencies"]) assert.ok(t.includes(k), k);
  assert.doesNotMatch(t, /Claude|Anthropic/, "nothing about the reference in what the person can see");
});

test("SS3 the scan offers only read, grep and glob; a write, a command, the web or a helper is refused before it runs", async () => {
  const steps = [say("", [
    call("write", { path: "x.txt", content: "pwned" }, "w1"), call("edit", { path: "a.js", old_string: "a", new_string: "b" }, "e1"),
    call("bash", { command: "rm -rf build" }, "b1"), call("web_fetch", { url: "https://example.com", prompt: "x" }, "f1"),
    call("agent", { description: "d", prompt: "p", subagent_type: "general-purpose" }, "a1"), call("read", { path: "src/app.js" }, "r1"),
  ]), say("Scanned 1 file: 0 high, 0 medium, 0 low.\n\nNo high-confidence vulnerabilities found.\n\n## Coverage\n\nsrc/app.js\n\nWhich should I fix?")];
  const r = await run(steps);
  assert.deepEqual(r.names(0).sort(), ["glob", "grep", "read"]);
  for (const id of ["w1", "e1", "b1", "f1", "a1"]) assert.match(r.told(id), /^error: the security scan is read-only: \w+ is not available during it/, id);
  assert.doesNotMatch(r.told("r1"), /read-only/);
  assert.ok(!r.ran.some((c) => /rm -rf|pwned|example\.com/.test(c)), "nothing that changes anything ran");
  assert.deepEqual(r.out.edited, []);
  assert.equal(r.out.status, "done");
  // (The read-only chat's filter is the base: every scan tool is one it keeps; its questions and plan tools are not the scan's.)
  const RO = await import("../container/coder-readonly.mjs");
  for (const n of S.SECSCAN_TOOLS) assert.ok(RO.readOnlyKeeps(n) && S.secScanTool(n), n);
  for (const n of ["ask_user", "exit_plan_mode", "task_create", "lsp", "bash", "write"]) assert.equal(S.secScanTool(n), false, n);
  // (Without the flag, the same chat has its usual tools: the filter is the scan's only.)
  const plain = await run([say("hi")], { secScan: false });
  assert.ok(plain.names(0).includes("write") && plain.names(0).includes("bash"));
});

test("SS4 the scan's map is given to the model first: risky areas, picked files and what was skipped", async () => {
  const root = fakeRepo(3);
  try {
    const r = await run([say("Done.\n\nWhich should I fix?")], { root });
    const note = r.seen[0].messages.map((m) => String(m.content || "")).find((c) => c.includes("for /security-scan: the project map."));
    assert.ok(note, "the map note was sent");
    assert.match(note, /src\/auth\/login\.js \[auth/);
    assert.match(note, /package\.json \[.*deps/);
    assert.match(note, /folders not mapped: node_modules/);
    assert.match(note, /files over 256 KB: src\/big-handler\.js/);
    assert.match(note, /1 lock file/);
    assert.doesNotMatch(note, /node_modules\/left|test\/auth\.test\.js|util\.js/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("SS5 caps on a big fake folder: at most 60 files and 800 KB picked, the rest named as skipped; reads, searches and rounds capped in the run", async () => {
  const root = fakeRepo(400);
  try {
    const m = S.scanMap(root);
    assert.equal(m.picked.length <= S.SCAN_CAPS.files, true);
    assert.ok(m.bytes <= S.SCAN_CAPS.bytes, "bytes " + m.bytes);
    assert.ok(m.left.length > 300, "the rest is counted: " + m.left.length);
    assert.equal(m.picked[0].path, "package.json", "the dependency list first");
    assert.match(S.mapNote(m), /\d+ more risky files past the cap: /);
    const small = S.scanMap(root, { caps: { ...S.SCAN_CAPS, walk: 50 } });
    assert.equal(small.walkCut, true);
    assert.match(S.mapNote(small, { ...S.SCAN_CAPS, walk: 50 }), /the walk stopped at 50 files/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // (The run: 85 different reads and 45 searches; past the caps each is refused, so the model writes its report.)
  const reads = Array.from({ length: 85 }, (_, i) => call("read", { path: "f" + i + ".js" }, "r" + i));
  const searches = Array.from({ length: 45 }, (_, i) => call("grep", { pattern: "exec" + i }, "g" + i));
  const r = await run([say("", reads), say("", searches), say("", [call("read", { path: "f0.js" }, "again")]), say("Report.\n\nWhich should I fix?")]);
  assert.equal(r.told("r79").startsWith("error: the scan's limit"), false);
  assert.equal(r.told("r80"), S.SCAN_READS_DONE);
  assert.equal(r.told("r84"), S.SCAN_READS_DONE);
  assert.equal(r.told("g39").startsWith("error: the scan's limit"), false);
  assert.equal(r.told("g40"), S.SCAN_SEARCHES_DONE);
  assert.doesNotMatch(r.told("again"), /limit/, "reading a file already read is free");
  // (Rounds: a model that never stops is ended at the scan's cap.)
  const loop = await run([say("", [call("glob", { pattern: "*.js" }, "x")])]);
  assert.equal(loop.out.status, "rounds");
  assert.equal(loop.out.rounds, S.SCAN_CAPS.rounds);
  // (The counter alone.)
  const b = S.scanBudget({ ...S.SCAN_CAPS, reads: 2, searches: 1 });
  assert.equal(b.check("read", { path: "a" }), ""); assert.equal(b.check("read", { path: "b" }), ""); assert.equal(b.peek("read", { path: "c" }), S.SCAN_READS_DONE);
  assert.equal(b.check("read", { path: "a" }), ""); assert.equal(b.check("glob", { pattern: "x" }), ""); assert.equal(b.check("grep", { pattern: "y" }), S.SCAN_SEARCHES_DONE);
  assert.match(b.check("write", {}), /read-only/);
});

test("SS6 the scan stops cleanly when the person presses Stop: nothing more runs and nothing was changed", async () => {
  let stopNow = false;
  const steps = [say("", [call("read", { path: "a.js" }, "r1")]), say("", [call("write", { path: "x", content: "y" }, "w1")]), say("never")];
  let n = 0;
  const r = await run(steps, { deps: { send: async () => { const s = steps[Math.min(n++, steps.length - 1)]; stopNow = true; return s; }, stopped: async () => stopNow } });
  assert.equal(r.out.status, "stopped");
  assert.ok(r.events.some((e) => e.type === "stopped"));
  assert.equal(n, 1, "no second model call");
  assert.deepEqual(r.out.edited, []);
});

test("SS7 the report shows in the chat as an ordinary message: summary, findings by severity with file:line, the fix, then the question", () => {
  const src = PAGE;
  const grab = (name) => src.slice(src.indexOf("  function " + name + "("), src.indexOf("\n  }\n", src.indexOf("  function " + name + "(")) + 4);
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const prose = new Function("esc", grab("noColor") + grab("inline") + grab("blocks") + grab("prose") + "return prose;")(esc);
  const report = "Scanned 38 files across sign-in, routes and uploads: 1 high, 1 medium, 0 low.\n\n## Findings\n\n### 1. HIGH: Command injection in the file list\n\n`src/routes/files.js:42`\n\n**What's wrong:** the folder name from the URL goes into a shell command.\n\n**Why it matters:** anyone can run commands on the server with `?dir=;rm -rf ~`.\n\n**Fix:** use `execFile('ls', [dir])` and check `dir` against the uploads folder.\n\nConfidence: 0.95\n\n### 2. MEDIUM: Session cookie without HttpOnly\n\n`src/auth/session.js:17`\n\n**What's wrong:** the cookie is readable from scripts.\n\n**Why it matters:** an XSS anywhere steals sessions.\n\n**Fix:** set `httpOnly: true, secure: true`.\n\nConfidence: 0.85\n\n## Coverage\n\nExamined: sign-in, routes, uploads, package.json. Skipped: node_modules, 2 files over 256 KB.\n\nWhich should I fix?";
  const h = prose(report);
  assert.match(h, /^<p>Scanned 38 files/);
  assert.match(h, /<h4>Findings<\/h4>/);
  assert.match(h, /<h4>1\. HIGH: Command injection in the file list<\/h4>/);
  assert.match(h, /<code[^>]*>src\/routes\/files\.js:42<\/code>/);
  assert.match(h, /<b>What&#39;s wrong:<\/b>/);
  assert.match(h, /<h4>Coverage<\/h4>/);
  assert.match(h, /<p>Which should I fix\?<\/p>$/);
  assert.doesNotMatch(h, /cd-card|class="[^"]*box/, "no card or box around it");
});
