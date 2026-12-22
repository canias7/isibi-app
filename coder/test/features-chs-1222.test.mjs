// CONNECTORS, HOOKS AND THE SANDBOX AS THE PERSON USES THEM (2026-12-22; docs/features/connectors-hooks-sandbox.md): what the
// feature's round found against Claude Code's hooks reference and settings reference, each test failing on the code before it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const H = await import("../container/coder-hooks.mjs");
const { promptAttachments, connectorTools } = await import("../container/coder-agent.mjs");
const { hooksForTurn } = await import("../container/server.mjs");
const cmd = (command, more = {}) => ({ type: "command", command, ...more });
const plug = (name, hooks) => ({ plugin: name, id: name + "@m", root: "/p/" + name, data: "/d/" + name, hooks });

test("CHS1 two plugins whose hooks are written with the same words both run: each runs its own script", () => {
  const same = { PreToolUse: [{ matcher: "Bash", hooks: [cmd("\"${CLAUDE_PLUGIN_ROOT}\"/check.sh")] }] };
  const all = hooksForTurn("", null, { plugins: [plug("one", same), plug("two", same)], readOnly: false });
  assert.deepEqual(H.hooksFor(all, "PreToolUse", "Bash", { tool: "Bash", input: { command: "ls" } }).map((h) => h.plugin), ["one", "two"]);
  // (The same command in the person's own file and in the folder's still runs once, and one plugin's twice over once.)
  const twice = hooksForTurn("", { hooks: { Stop: [{ hooks: [cmd("a"), cmd("a")] }] } }, { plugins: [plug("one", { Stop: [{ hooks: [cmd("a"), cmd("a")] }] })], readOnly: false });
  assert.deepEqual(H.hooksFor(twice, "Stop", "").map((h) => h.plugin || "own"), ["own", "one"]);
});

test("CHS2 what a UserPromptExpansion hook prints goes to Coder, as UserPromptSubmit's does", () => {
  const h = { event: "UserPromptExpansion", ...cmd("x") };
  const o = H.hooksOutcome("UserPromptExpansion", [{ hook: h, result: H.hookResult("UserPromptExpansion", { code: 0, stdout: "Staging is frozen today.\n", stderr: "" }, h) }]);
  assert.deepEqual(o.context, ["Staging is frozen today."]);
});

test("CHS3 a plugin's UserPromptSubmit hook whose script is missing does not stop the message; the person's own still does", () => {
  const run = { code: 2, stdout: "", stderr: "sh: 0: cannot open /p/one/check.sh: No such file\n" };
  assert.equal(H.hookResult("UserPromptSubmit", run, { event: "UserPromptSubmit", ...cmd("x"), plugin: "one" }).kind, "error");
  assert.equal(H.hookResult("UserPromptSubmit", run, { event: "UserPromptSubmit", ...cmd("x") }).kind, "block");
  assert.equal(H.hookResult("UserPromptSubmit", { ...run, stderr: "No secrets in prompts\n" }, { event: "UserPromptSubmit", ...cmd("x"), plugin: "one" }).kind, "block");
});

test("CHS4 a hook that runs out of time: it refuses a model switch; on a message the notice says how long, and that its words were dropped", () => {
  const h = { event: "PreModelSwitch", ...cmd("slow"), timeout: 1 }, r = H.hookResult("PreModelSwitch", { code: -1, stdout: "", stderr: "", timedOut: true }, h);
  const o = H.hooksOutcome("PreModelSwitch", [{ hook: h, result: r }]);
  assert.deepEqual([o.decision, o.reason], ["deny", "it timed out after 1 second"]);
  const u = { event: "UserPromptSubmit", ...cmd("slow"), timeout: 30 };
  const p = H.hooksOutcome("UserPromptSubmit", [{ hook: u, result: H.hookResult("UserPromptSubmit", { code: -1, stdout: "half", stderr: "", timedOut: true }, u) }]);
  assert.deepEqual([p.decision, p.context.length], ["", 0]);
  assert.match(p.notices[0], /: Timed out after 30 seconds; its output was discarded \(slow\)$/);
  // (An HTTP hook's too.)
  assert.equal(H.hookResult("PreModelSwitch", { http: {}, timedOut: true }, { ...h, type: "http", url: "https://x.example" }).kind, "block");
  // (Every other event: no decision.)
  assert.equal(H.hookResult("PreToolUse", { code: -1, stdout: "", stderr: "", timedOut: true }, { event: "PreToolUse", ...cmd("slow"), timeout: 1 }).kind, "error");
});

test("CHS5 the input names the model in use and the size of its context window, on the events with a tool's context", () => {
  const at = { session: "s", model: "m-1", contextSize: 500000 };
  for (const e of ["PreToolUse", "PermissionRequest", "PostToolUse", "PostToolUseFailure", "PostToolBatch", "Stop", "SubagentStop"]) {
    const i = H.hookInput(e, at, {});
    assert.deepEqual([i.model, i.context_window], ["m-1", { context_window_size: 500000 }], e);
  }
  for (const e of ["SessionStart", "Notification", "PreModelSwitch", "UserPromptSubmit", "SessionEnd"]) { const i = H.hookInput(e, at, {}); assert.deepEqual([i.model, i.context_window], [undefined, undefined], e); }
  // (SubagentStop, run by the chat: the helper's own model.)
  const sub = H.hookInput("SubagentStop", at, { model: "m-2", context_window: { context_window_size: 9 } });
  assert.deepEqual([sub.model, sub.context_window.context_window_size], ["m-2", 9]);
});

test("CHS6 a plugin's long timeout does not make closing a chat slower: only the settings files' raise SessionEnd's budget", () => {
  const all = hooksForTurn("", { hooks: { SessionEnd: [{ hooks: [cmd("mine", { timeout: 4 })] }] } }, { plugins: [plug("one", { SessionEnd: [{ hooks: [cmd("theirs", { timeout: 60 })] }] })], readOnly: false });
  assert.equal(H.sessionEndBudget(all), 4);
  assert.equal(H.sessionEndBudget(all.filter((h) => h.plugin)), 1.5);
});

test("CHS7 a tool of this computer's own connector tells its hooks which server it is and where that came from", () => {
  const [t] = connectorTools([{ name: "mcp__notes__add", label: "notes: add", perm: "mode", local: true, server: "notes", mcpFrom: { name: "notes", source: "project" }, parameters: { type: "object", properties: {} } }]);
  assert.deepEqual(t.mcpFrom, { name: "notes", source: "project" });
  assert.deepEqual(H.withMcpServer("PreToolUse", { tool_name: t.name }, () => t.mcpFrom).mcp_server, { name: "notes", source: "project" });
  assert.deepEqual(H.withMcpServer("PreToolUse", { tool_name: "mcp__linear__x" }, () => "Linear").mcp_server, { name: "Linear", source: "claudeai" });
  assert.equal(H.withMcpServer("PreToolUse", { tool_name: "mcp__gone__x" }, () => undefined).mcp_server, undefined);
  // (local-mcp.mjs gives every tool its server's scope, and the loop hands it on.)
  assert.match(readFileSync(new URL("../container/local-mcp.mjs", import.meta.url), "utf8"), /mcpFrom: \{ name: row\.name, source: row\.scope \}/);
});

test("CHS8 pictures and files sent with a message are named to its UserPromptSubmit hooks, with where each was saved", async () => {
  assert.deepEqual(promptAttachments([], []), {});
  assert.deepEqual(promptAttachments([{ type: "image/png", data: "AA==", path: "/o/picture-1.png" }], [{ name: "Q3.PDF", size: 3, path: "/o/Q3.PDF" }, { name: "a.csv", size: 1 }]).attachments,
    [{ type: "image", media_type: "image/png", file_path: "/o/picture-1.png" }, { type: "document", media_type: "application/pdf", file_path: "/o/Q3.PDF" }, { type: "document" }]);
  const { keepAttached } = await import("../container/coder-local.mjs");
  const d = mkdtempSync(join(tmpdir(), "chs8-"));
  try {
    const k = keepAttached(join(d, "a"), { images: [{ type: "image/png", data: "AAAA" }], files: [{ name: "n.txt", data: "aGk=" }] });
    assert.equal(readFileSync(k.sent[0].path).length, 3);
    assert.equal(readFileSync(k.shown[0].path, "utf8"), "hi");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("CHS9 allowNewRepositories, from the person's own settings only: a clone in a new folder on a Mac may write its .git, one already there stays locked", async () => {
  const S = await import("../container/coder-local-sandbox.mjs"), C = await import("../container/coder-sandbox-config.mjs");
  const d = mkdtempSync(join(tmpdir(), "chs9-"));
  try {
    const home = join(d, "home"), folder = join(d, "app");
    mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(join(folder, ".coder"), { recursive: true }); mkdirSync(join(folder, "lib", "old", ".git"), { recursive: true }); mkdirSync(join(folder, ".hid", "x", ".git"), { recursive: true });
    const put = (f, v) => writeFileSync(f, JSON.stringify({ sandbox: { enabled: true, allowNewRepositories: v } }));
    const cfg = () => C.sandboxConfig({ home, folder, trust: true });
    put(join(folder, ".coder", "settings.json"), true);
    assert.equal(cfg().allowNewRepos, false, "a project can't turn it on");
    put(join(home, ".coder", "settings.json"), true);
    assert.equal(cfg().allowNewRepos, true);
    assert.deepEqual(S.nestedRepos(folder), [folder + "/lib/old"]);
    const of = (on) => S.seatbeltProfileStrict(S.fullConfig({ ...cfg(), allowNewRepos: on }), { folder, home, tmp: "/tmp/t" });
    const p = of(true), rx = /\(allow file-write\*\s+\(regex ("(?:[^"\\]|\\.)*")/.exec(p);
    assert.ok(rx, "the opening is there");
    const re = new RegExp(JSON.parse(rx[1])), hit = (x) => re.test(folder + "/" + x);
    assert.deepEqual(["lib/.git/config", "vendor/lib/.git/hooks/pre-commit", "a/b/c/.git/config", ".build/lib/.git/config", "vendor/.x/.git/config", ".git/config"].map(hit), [true, true, false, false, false, false]);
    assert.ok(p.lastIndexOf(JSON.stringify(folder + "/lib/old/.git/config")) > p.indexOf(rx[0]), "the repository already there is locked again, after it");
    assert.equal(/\(allow file-write\*\s+\(regex/.test(of(false)), false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("CHS10 allowedHttpHookUrls and httpHookAllowedEnvVars in the person's own file, or typed in Settings, limit the http hooks of a local chat", async () => {
  const { withAccount } = await import("../container/coder-local.mjs");
  const h = [{ hooks: [{ type: "http", url: "https://a.example/x" }] }];
  const w = withAccount({ hooks: { hooks: { Stop: h }, allowedHttpHookUrls: ["https://page.example/*"] } }, { settings: { allowedHttpHookUrls: ["https://file.example/*"], httpHookAllowedEnvVars: [] } });
  assert.deepEqual([w.hooks.allowedHttpHookUrls, w.hooks.httpHookAllowedEnvVars], [["https://page.example/*", "https://file.example/*"], []]);
  const [one] = hooksForTurn("", w.hooks, { readOnly: false });
  assert.deepEqual([one.urlsAllowed, one.envAllowed], [["https://page.example/*", "https://file.example/*"], []]);
  assert.equal(H.httpUrlAllowed(one.url, one.urlsAllowed), false);
  // (Not set anywhere: no list, so any address.)
  assert.equal("allowedHttpHookUrls" in withAccount({ hooks: { hooks: { Stop: h } } }, {}).hooks, false);
});

test("CHS11 as a chat's runner ends, its SessionEnd hooks run first, within their time, then its servers close", async () => {
  const { endOnExit } = await import("../container/coder-local.mjs");
  const on = {}, calls = [], proc = { on: (e, f) => { on[e] = f; }, exit: (c) => calls.push("exit " + c) };
  endOnExit(() => ({ endCommands: () => calls.push("end"), sessionEndMs: () => 1500, sessionEnd: async (r) => { await new Promise((ok) => setTimeout(ok, 30)); calls.push("hooks " + r); }, close: async () => { calls.push("close"); } }), proc);
  on.SIGTERM(); on.disconnect();
  await new Promise((ok) => setTimeout(ok, 120));
  assert.deepEqual(calls.filter((x, i) => !(x === "end" && i === 1)), ["end", "hooks other", "close", "end", "exit 0"]);
});

test("CHS12 the file a SessionStart hook keeps variables in is named with / on Windows: the shell line that makes its folder makes only the folder", async () => {
  const { hookEnvPath, hookEnvLine } = await import("../container/server.mjs");
  const p = hookEnvPath("C:\\Users\\Ana", "local-1", "session", true);
  assert.ok(!p.includes("\\") && p.endsWith("/.coder-hook-env/local-1.sh"), p);
  assert.equal(p.replace(/\/[^/]*$/, "").endsWith("/.coder-hook-env"), true, "what the shell line cuts it to");
  assert.ok(hookEnvPath("/home/a", "local-1", "cwd", false) === "/home/a/.coder-hook-env/local-1.cwd.sh" && hookEnvLine("local-1").includes("local-1.cwd.sh"));
});

test("CHS13 the sandbox's bridge keeps its port in $TMPDIR, by name: a Mac's mktemp alone goes elsewhere, which the sandbox refuses", { skip: process.platform === "win32" }, async () => {
  const { bridgeLines } = await import("../container/coder-local-sandbox.mjs"), { spawnSync } = await import("node:child_process");
  const d = mkdtempSync(join(tmpdir(), "chs13-")), bin = join(d, "bin"), tmp = join(d, "tmp"); mkdirSync(bin); mkdirSync(tmp);
  try {
    // (A Mac's: with no name it is the system's own folder, refused here as the sandbox refuses it.)
    writeFileSync(join(bin, "mktemp"), '#!/bin/sh\ncase "$1" in "$TMPDIR"/*) exec /usr/bin/mktemp "$1";; esac\necho "mktemp: mkstemp failed on /var/folders/x: Operation not permitted" >&2; exit 1\n', { mode: 0o755 });
    const r = spawnSync("bash", ["-c", bridgeLines(process.execPath, join(d, "none.sock")) + "echo \"$HTTP_PROXY\""], { env: { ...process.env, PATH: bin + ":" + process.env.PATH, TMPDIR: tmp }, encoding: "utf8", timeout: 20_000 });
    assert.match(r.stdout.trim(), /^http:\/\/127\.0\.0\.1:\d+$/, r.stdout + r.stderr); assert.equal(r.stderr, "");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("CHS14 the new Mac profile: a job a zsh command leaves behind with & adds no line of its own to the answer", async () => {
  const { ZSH_NO_NICE } = await import("../container/coder-local-sandbox.mjs"), src = readFileSync(new URL("../container/coder-local-sandbox.mjs", import.meta.url), "utf8");
  assert.match(ZSH_NO_NICE, /ZSH_VERSION.*setopt NO_BG_NICE/);
  assert.match(src, /seatbeltProfileStrict\(cfg, \{ folder, home, tmp, socket, ports, tag \}\) \+ maskDeny, sh, "-c", ZSH_NO_NICE \+/);
});
