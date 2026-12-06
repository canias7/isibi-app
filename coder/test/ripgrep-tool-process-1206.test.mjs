// RIPGREP IN THE TOOL'S OWN PROCESS (2026-12-06, the live test): Grep and Glob run in a fresh `node coder-tools.mjs` per
// call, which never saw the runner's setRipgrep, so the app's ripgrep (CODER_RIPGREP_PATH) and USE_BUILTIN_RIPGREP were
// ignored there. The runner's choice now travels in the search settings (`rg`) to the tool process, in the main chat and in helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const TOOLS = new URL("../container/coder-tools.mjs", import.meta.url).pathname;
const NODE_DIR = join(process.execPath, "..");
const unix = process.platform === "win32" && "the stand-in ripgrep is a shell script";

// A stand-in ripgrep in its own folder, NOT on PATH, and a PATH of node alone (no rg).
function setup() {
  const d = mkdtempSync(join(tmpdir(), "coder-rgproc-"));
  const bin = join(d, "app-rg");
  mkdirSync(bin);
  const fake = join(bin, "rg");
  writeFileSync(fake, "#!/bin/sh\nprintf 'from-app-ripgrep.txt\\n'\n");
  chmodSync(fake, 0o755);
  const work = join(d, "work");
  mkdirSync(work);
  writeFileSync(join(work, "a.txt"), "hi\n");
  return { fake, work };
}
function runTool(req, cwd) {
  const b64 = Buffer.from(JSON.stringify(req)).toString("base64");
  try { return { code: 0, out: execFileSync(process.execPath, [TOOLS, b64], { cwd, env: { HOME: tmpdir(), PATH: NODE_DIR, CODER_LOCAL: "1", CODER_CWD: cwd }, encoding: "utf8" }) }; }
  catch (e) { return { code: e.status, out: String(e.stdout || "") + String(e.stderr || "") }; }
}

test("the tool process runs the app's ripgrep the runner chose, though it is not on PATH (Grep and Glob)", { skip: unix }, () => {
  const { fake, work } = setup();
  const g = runTool({ tool: "grep", args: { pattern: "hi", path: work, output_mode: "files_with_matches" }, ctx: { rg: { bundled: fake, useBuiltin: true } } }, work);
  assert.doesNotMatch(g.out, /not found on PATH/);
  assert.match(g.out, /from-app-ripgrep\.txt/);
  const gl = runTool({ tool: "glob", args: { pattern: "*.txt", path: work }, ctx: { rg: { bundled: fake, useBuiltin: true } } }, work);
  assert.doesNotMatch(gl.out, /not found on PATH/);
});

test("USE_BUILTIN_RIPGREP=0 is honoured in the tool process, and the message says so truthfully", { skip: unix }, () => {
  const { fake, work } = setup();
  const g = runTool({ tool: "grep", args: { pattern: "hi", path: work, output_mode: "files_with_matches" }, ctx: { rg: { bundled: fake, useBuiltin: false } } }, work);
  assert.doesNotMatch(g.out, /from-app-ripgrep/);
  assert.match(g.out, /USE_BUILTIN_RIPGREP=0 turned off the ripgrep that came with the app/);
  const missing = runTool({ tool: "grep", args: { pattern: "hi", path: work }, ctx: { rg: { bundled: fake + "-gone", useBuiltin: true } } }, work);
  assert.match(missing.out, /the ripgrep that came with the app is missing/);
  const none = runTool({ tool: "grep", args: { pattern: "hi", path: work }, ctx: {} }, work);
  assert.match(none.out, /this app has no ripgrep of its own/);
});

test("the runner puts its choice in the search settings, so the main chat and its helpers carry it", async () => {
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /searchSettings: \{ \.\.\.searchSettingsFrom\(rawVars\), rg: ripgrepChoice\(\) \}/);
  const SR = await import("../container/coder-search.mjs");
  SR.setRipgrep({ bundled: "/app/rg", useBuiltin: "0" });
  try { assert.deepEqual(SR.ripgrepChoice(), { bundled: "/app/rg", useBuiltin: false }); } finally { SR.setRipgrep({}); }

  // A local Windows chat (Grep is in its tool set) whose model asks a helper, and the helper greps; the main chat greps too.
  const C = await import("../container/coder-agent.mjs");
  const ROOT = "/work/shop";
  const rg = { bundled: "/app/ripgrep/rg", useBuiltin: true };
  const sent = [];
  const call = (name, args) => ({ message: { role: "assistant", content: "", tool_calls: [{ id: "c" + Math.random().toString(36).slice(2, 8), type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  const exec = async (o) => {
    const m = /coder-tools\.mjs ([A-Za-z0-9+/=]+)$/.exec(String(o.command || ""));
    if (m) { try { sent.push(JSON.parse(Buffer.from(m[1], "base64").toString("utf8"))); } catch { /* not a request */ } }
    return { code: 0, output: "a.txt" };
  };
  let mainStep = 0;
  const send = async (req) => {
    const last = req.messages[req.messages.length - 1];
    const isHelper = req.messages.some((m) => m.role === "user" && JSON.stringify(m.content).includes("grep for helper"));
    if (isHelper) {
      if (last.role === "tool" && sent.some((r) => r.tool === "grep" && r.args.pattern === "helper")) return say("found");
      return call("grep", { pattern: "helper", path: ROOT });
    }
    mainStep += 1;
    if (mainStep === 1) return call("grep", { pattern: "main", path: ROOT });
    if (mainStep === 2) return call("agent", { description: "look", prompt: "grep for helper", subagent_type: "general-purpose", run_in_background: false });
    return say("done");
  };
  await C.runCoder({ send, exec, emit: () => {}, here: () => ROOT, root: ROOT, where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p), searchSettings: { timeoutMs: 20000, rg } }, { text: "hi", mode: "bypassPermissions", local: { folder: ROOT, home: "/home/x", platform: "win32", os: "Windows", shell: "" } });
  const greps = sent.filter((r) => r.tool === "grep");
  const main = greps.find((r) => r.args.pattern === "main");
  const helper = greps.find((r) => r.args.pattern === "helper");
  assert.ok(main, JSON.stringify(sent.map((r) => r.tool)));
  assert.deepEqual(main.ctx.rg, rg);
  assert.ok(helper, "the helper's grep: " + JSON.stringify(sent.map((r) => r.tool)));
  assert.deepEqual(helper.ctx.rg, rg);
});
