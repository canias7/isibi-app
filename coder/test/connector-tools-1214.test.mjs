// WHAT A COMPUTER CONNECTOR NEEDS (owner, 2026-12-14): the person's own npx / uvx first, else the desktop app's own copies
// (their folders at the END of the connector's PATH only, never the AI's commands' or the runner's), and a connector whose
// program isn't installed says which one, with a link (Docker, Node.js, Python), in /mcp and on the Connectors page.
// coder/container/local-tools.mjs; the desktop side is coder/desktop/test/bundled-tools-1214.test.mjs. No model call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as T from "../container/local-tools.mjs";
import * as M from "../container/local-mcp.mjs";
import * as RUN from "../container/coder-local.mjs";
import { connectStdio } from "../container/coder-agentmcp.mjs";

const NODE_BIN = "/Applications/Go Farther.app/Contents/Resources/node/bin";
const UV_BIN = "/Applications/Go Farther.app/Contents/Resources/uv/mac/arm64";

test("CT1 the message names the missing program, with its download page: Docker, Node.js, Python; any other by its name", () => {
  assert.equal(T.missingMessage("docker"), "This connector needs Docker, which isn't installed on this computer. Get it from https://www.docker.com/get-started, then use Reconnect.");
  assert.equal(T.missingMessage("npx"), "This connector needs Node.js, which isn't installed on this computer. Get it from https://nodejs.org, then use Reconnect.");
  assert.equal(T.missingMessage("C:\\Python312\\python.exe"), "This connector needs Python, which isn't installed on this computer. Get it from https://www.python.org/downloads, then use Reconnect.");
  assert.equal(T.missingMessage("deno"), "This connector needs deno, which isn't installed on this computer.");
  assert.equal(T.missingMessage("uvx"), "This connector needs uv, which isn't installed on this computer.");
  for (const c of ["docker", "npx", "deno"]) assert.doesNotMatch(T.missingMessage(c), /Claude|Anthropic|stdio/);
});

test("CT2 a program that isn't there: Node's ENOENT, cmd.exe's \"not recognized\", exit codes 127 and 9009 (and nothing else)", () => {
  for (const e of ["spawn docker ENOENT", "'docker' is not recognized as an internal or external command,", "sh: docker: command not found", "the server exited with code 127", "the server exited with code 9009"]) assert.equal(T.notFound(e), true, e);
  for (const e of ["the server exited with code 1", "the server exited", "initialize got no answer", "EACCES"]) assert.equal(T.notFound(e), false, e);
  assert.equal(M.startError("the stdio server x could not be started: spawn docker ENOENT", "docker"), T.missingMessage("docker"));
  assert.equal(M.startError("the stdio server x could not be started: the server exited with code 9009", "uvx"), T.missingMessage("uvx"));
  assert.match(M.startError("the stdio server x could not be started: the server exited with code 1", "npx"), /^This computer's connector failed to start: /);
});

test("CT3 looked up before it starts: a bare command on no PATH folder (on Windows also the folder it starts in, by PATHEXT)", () => {
  const has = (...f) => { const s = new Set(f.map((x) => x.toLowerCase())); return (p) => s.has(String(p).toLowerCase()); };
  assert.equal(T.missingCommand("docker", { env: { PATH: "/usr/bin:/bin" }, platform: "darwin", exists: () => false }), T.missingMessage("docker"));
  assert.equal(T.missingCommand("docker", { env: { PATH: "/usr/bin:/usr/local/bin" }, platform: "darwin", exists: has("/usr/local/bin/docker") }), "");
  assert.equal(T.missingCommand("docker", { env: { Path: "C:\\Windows" }, platform: "win32", exists: has("C:\\Program Files\\Docker\\docker.exe") }), T.missingMessage("docker"));
  assert.equal(T.missingCommand("docker", { env: { Path: "C:\\Windows;C:\\Program Files\\Docker" }, platform: "win32", exists: has("C:\\Program Files\\Docker\\docker.exe") }), "");
  assert.equal(T.missingCommand("serve", { env: { Path: "C:\\Windows" }, platform: "win32", cwd: "D:\\proj", exists: has("D:\\proj\\serve.bat") }), "");
  // (A command that names a folder, or a whole command line, is simply started; its failure is read afterwards.)
  for (const c of ["/opt/x/server", "./server", "C:\\x\\s.exe", "npx -y thing"]) assert.equal(T.missingCommand(c, { env: { PATH: "" }, platform: "darwin", exists: () => false }), "", c);
});

test("CT4 the connector's own environment: the app's npx and uvx folders at the END of its PATH, no ELECTRON_RUN_AS_NODE; a missing Docker is said without starting it", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ct1214-")));
  try {
    const home = join(top, "home"), proj = join(top, "proj");
    mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj);
    writeFileSync(join(home, ".coder.json"), JSON.stringify({ mcpServers: { files: { command: "npx", args: ["-y", "some-server"] }, py: { command: "uvx", args: ["some-py-server"] }, box: { command: "docker", args: ["run", "-i", "x"] } } }));
    const seen = [];
    const spawn = (cmd, args, opts) => {
      seen.push({ cmd, env: opts.env });
      const p = new EventEmitter(); p.stdin = new PassThrough(); p.stdout = new PassThrough(); p.pid = 0; p.exitCode = null; p.kill = () => {};
      // (A server that says nothing and exits: as npx would if the package failed; the start then fails, which is fine here.)
      setTimeout(() => { p.exitCode = 1; p.emit("exit", 1); }, 5);
      return p;
    };
    const files = new Set([NODE_BIN + "/npx", UV_BIN + "/uvx"]);
    const mcp = M.makeLocalMcp({ home, folder: proj, env: { PATH: "/usr/bin:/bin", HOME: home, MCP_TIMEOUT: "2000" }, spawn, bundled: { node: NODE_BIN, uv: UV_BIN }, exists: (p) => files.has(p) });
    const st = await mcp.sync();
    const npx = seen.find((s) => s.cmd === "npx"), uvx = seen.find((s) => s.cmd === "uvx");
    assert.ok(npx && uvx, "both started");
    for (const s of [npx, uvx]) {
      assert.equal(s.env.PATH, "/usr/bin:/bin:" + NODE_BIN + ":" + UV_BIN);
      assert.equal("ELECTRON_RUN_AS_NODE" in s.env, false);
      assert.equal(s.env.CLAUDE_PROJECT_DIR, proj);
    }
    assert.equal(seen.some((s) => s.cmd === "docker"), false, "never started");
    const box = st.find((x) => x.name === "box");
    assert.equal(box.status, "failed");
    assert.equal(box.why, T.missingMessage("docker"));
    // (Their own npx appears: used at the next start, the app's folder no longer added for it.)
    files.add("/usr/local/bin/npx");
    await mcp.act({ action: "reconnect", server: "files" });
    assert.equal(seen.filter((s) => s.cmd === "npx").pop().env.PATH, "/usr/bin:/bin:/usr/local/bin:" + UV_BIN);
    await mcp.close();
  } finally { rmSync(top, { recursive: true, force: true }); }
});

test("CT5 the runner keeps the app's folders to itself: never in the AI's commands' environment", () => {
  for (const k of ["CODER_BUNDLED_NODE_BIN", "CODER_BUNDLED_UV_BIN", "ELECTRON_RUN_AS_NODE"]) assert.ok(RUN.LOCAL_ENV_DROP.includes(k), k);
  const env = RUN.localUserEnv({ env: { PATH: "/usr/bin", CODER_BUNDLED_NODE_BIN: NODE_BIN, CODER_BUNDLED_UV_BIN: UV_BIN }, platform: "darwin", home: "/Users/ana" });
  assert.equal("CODER_BUNDLED_NODE_BIN" in env, false);
  assert.equal(env.PATH, "/usr/bin", "the AI's commands get no bundled folder");
});

test("CT6 a stdio server's exit code is said (so 127 and 9009 read as a missing program)", async () => {
  const p = new EventEmitter(); p.stdin = new PassThrough(); p.stdout = new PassThrough(); p.pid = 0; p.exitCode = null; p.kill = () => {};
  setTimeout(() => { p.exitCode = 9009; p.emit("exit", 9009); }, 5);
  const s = await connectStdio("x", { command: "uvx" }, { spawnFn: () => p, timeoutMs: 2000 });
  assert.match(s.error, /the server exited with code 9009/);
  assert.equal(T.notFound(s.error), true);
});
