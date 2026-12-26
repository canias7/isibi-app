// Adding a connector on this computer: /mcp add's options, Windows paths, and how its program is started on Windows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import * as G from "../container/local-mcp-manage.mjs";
import { computer, local } from "./hunt-11-kit.mjs";

test("/mcp add: options after a web address count, as in the guide's own example; one that isn't known is said", () => {
  const p = G.parseMcpAdd('--transport http secure-api https://api.example.com/mcp --header "Authorization: Bearer t" --scope user --callback-port 8080 --client-id me');
  assert.deepEqual([p.error, p.kind, p.name, p.url, p.keys, p.scope, p.callbackPort, p.clientId], [undefined, "web", "secure-api", "https://api.example.com/mcp", { Authorization: "Bearer t" }, "user", "8080", "me"]);
  assert.match(G.parseMcpAdd("api https://api.example.com/mcp --colour red").error, /Unknown option --colour/);
  assert.match(G.parseMcpAdd("api https://api.example.com/mcp extra").error, /extra/);
  assert.deepEqual(G.parseMcpAdd("files npx -y some-server --header x").args, ["-y", "some-server", "--header", "x"], "a command keeps its own");
});

test("a Windows path keeps its backslashes on Windows; elsewhere \\ still escapes", () => {
  assert.deepEqual(G.words('C:\\Users\\me\\docs "C:\\Program Files\\x\\y" say \\"hi\\"', "win32"), ["C:\\Users\\me\\docs", "C:\\Program Files\\x\\y", "say", '"hi"']);
  assert.deepEqual(G.words('"C:\\My Files\\" next', "win32"), ["C:\\My Files\\", "next"]);
  assert.deepEqual(G.words("a\\ b c", "linux"), ["a b", "c"]);
  assert.deepEqual(G.parseMcpAdd("files node C:\\s\\srv.js D:\\data", { platform: "win32" }).args, ["C:\\s\\srv.js", "D:\\data"]);
  // The page's own split of the Command box (its first word may be a quoted path).
  const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const split = new Function(/function mcpSplitCommand\(line\) \{[\s\S]*?\n  \}/.exec(src)[0] + "; return mcpSplitCommand;")();
  assert.deepEqual(split('"C:\\Program Files\\nodejs\\node.exe" srv.js'), { command: "C:\\Program Files\\nodejs\\node.exe", argsLine: "srv.js" });
});

test("on Windows a connector's program and its arguments are started as they are, spaces and all, with no shell to split them", async () => {
  const c = computer({ files: { command: "C:\\Program Files\\nodejs\\node.exe", args: ["C:\\My Files\\srv.js", "a&b"] }, own: { command: "tool", args: ["x y"] } });
  const ran = [];
  const spawn = (file, args, o) => { ran.push({ file, args, o }); const p = new EventEmitter(); p.stdin = Object.assign(new EventEmitter(), { write() {}, end() {} }); p.stdout = new EventEmitter(); p.stderr = new EventEmitter(); p.exitCode = null; p.signalCode = null; p.kill = () => {}; setImmediate(() => { p.exitCode = 1; p.emit("exit", 1, null); p.emit("close", 1, null); }); return p; };
  const files = new Set(["C:\\Program Files\\nodejs\\node.exe", "C:\\bin\\tool.cmd"]);
  const mcp = local(c, { platform: "win32", spawn, exists: (f) => files.has(f), env: { PATH: "C:\\bin", ComSpec: "C:\\W\\cmd.exe" } });
  try {
    await mcp.sync();
    const a = ran.find((x) => /node\.exe$/.test(x.file));
    assert.deepEqual(a && [a.file, a.args, !!a.o.shell], ["C:\\Program Files\\nodejs\\node.exe", ["C:\\My Files\\srv.js", "a&b"], false]);
    const b = ran.find((x) => /cmd\.exe$/.test(x.file));
    assert.ok(b && b.o.windowsVerbatimArguments && !b.o.shell, "a .cmd goes through cmd.exe, its words quoted");
    assert.match(b.args[3], /x\^+ y/);
  } finally { await mcp.close(); c.done(); }
});
