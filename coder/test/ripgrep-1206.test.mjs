// RIPGREP SHIPPED WITH THE DESKTOP APP, AND GREP AND GLOB ON WINDOWS (2026-12-06). The reference app ships its own `rg`
// (USE_BUILTIN_RIPGREP=0: "use system-installed rg instead of rg included with Claude Code"), and its tools reference says
// Glob and Grep are "part of the default tool set" on Windows, left out on macOS and Linux.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SR = await import("../container/coder-search.mjs");

test("the runner picks the app's own ripgrep first, the one on PATH second, and USE_BUILTIN_RIPGREP=0 picks PATH", () => {
  const yes = () => true, no = () => false;
  assert.deepEqual(SR.ripgrepCommand({ bundled: "/app/ripgrep/mac/arm64/rg", useBuiltin: true, exists: yes }), { cmd: "/app/ripgrep/mac/arm64/rg", source: "bundled" });
  // An app from before (no copy) or a copy that is gone: PATH, as always.
  assert.deepEqual(SR.ripgrepCommand({ bundled: "", useBuiltin: true, exists: yes }), { cmd: "rg", source: "system" });
  assert.deepEqual(SR.ripgrepCommand({ bundled: "/app/rg", useBuiltin: true, exists: no }), { cmd: "rg", source: "system" });
  assert.deepEqual(SR.ripgrepCommand({ bundled: "/app/rg", useBuiltin: false, exists: yes }), { cmd: "rg", source: "system" });
  // setRipgrep reads the reference's switch: 0, false, no, off.
  for (const v of ["0", "false", "no", "OFF", false]) { SR.setRipgrep({ bundled: "/app/rg", useBuiltin: v }); assert.equal(SR.ripgrepCommand({ exists: yes }).source, "system", String(v)); }
  for (const v of [undefined, "1", "true", ""]) { SR.setRipgrep({ bundled: "/app/rg", useBuiltin: v }); assert.equal(SR.ripgrepCommand({ exists: yes }).source, "bundled", String(v)); }
  // Only a full path counts.
  SR.setRipgrep({ bundled: "rg-somewhere" });
  assert.equal(SR.ripgrepCommand({ exists: yes }).cmd, "rg");
  SR.setRipgrep({});
});

// (Its stand-in "ripgrep" is a shell script, which Windows cannot start; the real Windows choice of ripgrep is the test above
// and the packaging tests in coder/desktop/test/ripgrep-1206.test.mjs.)
test("a search runs the app's own ripgrep when there is one, falls back to PATH, and says clearly when there is none", { skip: process.platform === "win32" && "the stand-in ripgrep is a shell script" }, async () => {
  const d = mkdtempSync(join(tmpdir(), "coder-rg-"));
  const fake = join(d, "rg");
  writeFileSync(fake, "#!/bin/sh\nprintf 'from-bundled.js\\0'\n");
  chmodSync(fake, 0o755);
  SR.setRipgrep({ bundled: fake });
  try {
    const r = await SR.runRipgrep(["--files"], ".", { cwd: d });
    assert.deepEqual(r.lines, ["from-bundled.js\u0000"]);
    // The switch off: the one on PATH (this machine's) runs instead.
    SR.setRipgrep({ bundled: fake, useBuiltin: "0" });
    const sys = await SR.runRipgrep(["--files"], ".", { cwd: d });
    assert.ok(sys.lines.some((l) => /(^|\/)rg$/.test(l)), sys.lines.join("|"));
    // Neither: a clear message naming both ways out.
    const PATH = process.env.PATH;
    process.env.PATH = d + "/none";
    try {
      await assert.rejects(SR.runRipgrep(["--files"], ".", { cwd: d }), (e) => /ripgrep not found on PATH, and USE_BUILTIN_RIPGREP=0 turned off the ripgrep that came with the app/.test(e.message) && /remove USE_BUILTIN_RIPGREP=0/.test(e.message) );
      SR.setRipgrep({});
      await assert.rejects(SR.runRipgrep(["--files"], ".", { cwd: d }), (e) => /this app has no ripgrep of its own/.test(e.message) && /update the desktop app/.test(e.message));
    } finally { process.env.PATH = PATH; }
  } finally { SR.setRipgrep({}); }
  assert.match(SR.rgMissingText("bundled"), /USE_BUILTIN_RIPGREP=0/);
});

test("the local runner is told about the app's ripgrep and the person's USE_BUILTIN_RIPGREP", () => {
  const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
  assert.match(server, /if \(LOCAL_DIR\) setRipgrep\(\{ bundled: String\(\(env && env\.CODER_RIPGREP_PATH\) \|\| ""\), useBuiltin: \(localEnv && localEnv\.USE_BUILTIN_RIPGREP\) \?\? \(env && env\.USE_BUILTIN_RIPGREP\) \}\);/);
  const search = readFileSync(new URL("../container/coder-search.mjs", import.meta.url), "utf8");
  assert.match(search, /spawn\(ripgrepCommand\(\)\.cmd, argv,/);
  assert.doesNotMatch(search, /spawn\("rg"/);
});

test("Windows local chats get Grep and Glob from the start; Mac and Linux chats don't (the reference's default tool sets); Never on the Tools page takes one away", async () => {
  const A = await import("../container/coder-agent.mjs");
  const ROOT = "/work/shop";
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  const toolsFor = async (opts) => {
    const seen = [];
    await A.runCoder({ send: async (req) => { seen.push(req); return say("done"); }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p) }, { text: "hi", mode: "acceptEdits", ...opts });
    return seen[0].tools.map((t) => t.function.name);
  };
  const win = await toolsFor({ local: { folder: ROOT, home: "/home/x", platform: "win32", os: "Windows", shell: "" } });
  assert.ok(win.includes("grep") && win.includes("glob"), win.join(","));
  for (const platform of ["darwin", "linux"]) {
    const t = await toolsFor({ local: { folder: ROOT, home: "/home/x", platform, os: platform, shell: "/bin/zsh" } });
    assert.ok(!t.includes("grep") && !t.includes("glob"), platform + ": " + t.join(","));
  }
  const winNoGlob = await toolsFor({ local: { folder: ROOT, home: "/home/x", platform: "win32", os: "Windows", shell: "" }, rules: { allow: [], ask: [], deny: ["Glob"] } });
  assert.ok(winNoGlob.includes("grep") && !winNoGlob.includes("glob"), winNoGlob.join(","));
  // A chat that started without them keeps its list (the reference fixes the tool list at the session's start).
  const kept = await toolsFor({ local: { folder: ROOT, home: "/home/x", platform: "win32", os: "Windows", shell: "" }, messages: [{ role: "user", content: "earlier" }, { role: "assistant", content: "ok", toolsDeclared: ["bash", "read"] }] });
  assert.ok(!kept.includes("grep"), kept.join(","));
});
