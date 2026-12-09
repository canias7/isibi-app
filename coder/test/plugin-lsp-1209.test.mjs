// LANGUAGE SERVERS FROM A LOCAL CHAT'S PLUGINS (owner-approved, 2026-12-09): the reference app's code intelligence plugins.
// A plugin installed and on in a local chat that declares `lspServers` (.lsp.json, its manifest, or its marketplace entry saved
// with the install) has its server started for its file extensions, used by the lsp tool, and its diagnostics reported after
// writes and edits; a missing program gives a clear error naming it; Coder's own TypeScript and Python servers stay.
// A tiny fake language server (written below) stands in, so no real program is needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const L = await import("../container/coder-lsp.mjs");
const P = await import("../container/coder-lsp-plugins.mjs");
const LP = await import("../container/local-plugins.mjs");
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// THE FAKE SERVER: answers initialize, hover ("fake hover for <languageId>") and shutdown; reports an error for each line with
// BAD in a file it is sent; prints the env var FAKE_ECHO in its hover when set.
const FAKE = `
let buf = Buffer.alloc(0); const docs = {};
const send = (m) => { const b = Buffer.from(JSON.stringify({ jsonrpc: "2.0", ...m })); process.stdout.write("Content-Length: " + b.length + "\\r\\n\\r\\n"); process.stdout.write(b); };
const diag = (uri, text) => send({ method: "textDocument/publishDiagnostics", params: { uri, diagnostics: text.split("\\n").flatMap((l, i) => l.includes("BAD") ? [{ range: { start: { line: i, character: 0 }, end: { line: i, character: 3 } }, severity: 1, message: "bad: " + l.trim(), source: "Fake" }] : []) } });
process.stdin.on("data", (d) => {
  buf = Buffer.concat([buf, d]);
  for (;;) {
    const h = buf.indexOf("\\r\\n\\r\\n"); if (h < 0) return;
    const n = Number(/Content-Length: (\\d+)/i.exec(buf.slice(0, h).toString())[1]);
    if (buf.length < h + 4 + n) return;
    const m = JSON.parse(buf.slice(h + 4, h + 4 + n).toString()); buf = buf.slice(h + 4 + n);
    if (m.method === "initialize") send({ id: m.id, result: { capabilities: { hoverProvider: true, textDocumentSync: 1 } } });
    else if (m.method === "textDocument/didOpen") { docs[m.params.textDocument.uri] = m.params.textDocument.languageId; diag(m.params.textDocument.uri, m.params.textDocument.text); }
    else if (m.method === "textDocument/didChange") diag(m.params.textDocument.uri, m.params.contentChanges[0].text);
    else if (m.method === "textDocument/hover") send({ id: m.id, result: { contents: { kind: "plaintext", value: "fake hover for " + docs[m.params.textDocument.uri] + (process.env.FAKE_ECHO ? " " + process.env.FAKE_ECHO : "") } } });
    else if (m.method === "shutdown") send({ id: m.id, result: null });
    else if (m.method === "exit") process.exit(0);
    else if (m.id !== undefined) send({ id: m.id, result: null });
  }
});
`;

/** A person's home with one plugin installed and on, and a project folder. `files`: the plugin's files. */
async function setup({ files = {}, on = true, entry, id = "go-tools@acme" } = {}) {
  const home = await mkdtemp(join(tmpdir(), "coder-plsp-home-"));
  const proj = await mkdtemp(join(tmpdir(), "coder-plsp-proj-"));
  const root = join(home, ".coder", "plugins", "cache", "acme", "go-tools", "1.0.0");
  await mkdir(root, { recursive: true });
  await writeFile(join(root, "fake-server.mjs"), FAKE);
  for (const [p, t] of Object.entries(files)) { await mkdir(join(root, p, ".."), { recursive: true }); await writeFile(join(root, p), typeof t === "string" ? t : JSON.stringify(t)); }
  await writeFile(join(home, ".coder", "plugins", "installed_plugins.json"), JSON.stringify({ version: 2, plugins: { [id]: [{ scope: "user", installPath: root, version: "1.0.0", ...(entry !== undefined ? { lspServers: entry } : {}) }] } }));
  await writeFile(join(home, ".coder", "settings.json"), JSON.stringify({ enabledPlugins: { [id]: on } }));
  return { home, proj, root };
}
const fakeServer = (extra = {}) => ({ command: process.execPath, args: ["${CLAUDE_PLUGIN_ROOT}/fake-server.mjs"], extensionToLanguage: { ".go": "go", ".C": "cpp" }, ...extra });

test("a plugin's servers: .lsp.json, then the manifest's, then its marketplace entry's; a later name replaces an earlier one", async () => {
  const { root } = await setup({ files: { ".lsp.json": { gopls: fakeServer(), other: { command: "x", extensionToLanguage: { ".x": "x" } } }, "extra.json": { other: { command: "y", extensionToLanguage: { ".y": "y" } } }, ".coder-plugin/plugin.json": { name: "go-tools", lspServers: ["./extra.json", { inline: { command: "z", extensionToLanguage: { ".z": "z" } } }] } } });
  const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(join(root, ".coder-plugin", "plugin.json"), "utf8"));
  const r = P.pluginLspServers(root, { manifest, entry: { last: { command: "w", extensionToLanguage: { ".w": "w" } } }, vars: { CLAUDE_PLUGIN_ROOT: root, CLAUDE_PLUGIN_DATA: "/d", CLAUDE_PROJECT_DIR: "/p" } });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(Object.keys(r.servers), ["gopls", "other", "inline", "last"]);
  assert.equal(r.servers.other.command, "y");
  assert.deepEqual(r.servers.gopls.args, [root + "/fake-server.mjs"], "${CLAUDE_PLUGIN_ROOT} filled in args");
  assert.equal(r.servers.gopls.env.CLAUDE_PLUGIN_ROOT, root);
  assert.equal(r.servers.gopls.env.CLAUDE_PLUGIN_DATA, "/d");
});

test("strict configs: a file with an invalid entry is skipped whole; '..' and absolute paths are not read", async () => {
  const { root } = await setup({ files: { ".lsp.json": { good: fakeServer(), bad: { command: "x", extensionToLanguage: { ".x": "x" }, color: "red" } } } });
  const r = P.pluginLspServers(root, { manifest: { lspServers: ["../up.json", "/abs.json", "./missing.json"] } });
  assert.deepEqual(Object.keys(r.servers), []);
  assert.match(r.errors[0], /^Invalid LSP server config for "\.lsp\.json": bad: unknown key "color"$/);
  assert.match(r.errors[1], /^lsp-servers path not read: \.\.\/up\.json is absolute or has a "\.\." part$/);
  assert.match(r.errors[2], /^lsp-servers path not read: \/abs\.json/);
  assert.match(r.errors[3], /missing\.json/);
  assert.match(P.lspConfigError({ command: "my server", extensionToLanguage: { ".a": "a" } }), /spaces/);
  assert.match(P.lspConfigError({ command: "s", extensionToLanguage: {} }), /at least one/);
  assert.match(P.lspConfigError({ command: "s", extensionToLanguage: { go: "go" } }), /start with a dot/);
  assert.match(P.lspConfigError({ command: "s", extensionToLanguage: { ".go": "go" }, startupTimeout: 0 }), /positive integer/);
  assert.equal(P.lspConfigError({ command: "s", extensionToLanguage: { ".go": "go" }, args: [], transport: "stdio", env: {}, initializationOptions: {}, settings: {}, workspaceFolder: ".", startupTimeout: 1, shutdownTimeout: 1, requestTimeout: 1, restartOnCrash: true, maxRestarts: 0, diagnostics: false }), "");
});

test("only plugins on, only in a local chat; plugin servers come first and Coder's own TypeScript and Python servers stay", async () => {
  const s = await setup({ files: { ".lsp.json": { gopls: fakeServer() } } });
  const got = P.pluginLspFor(s.proj, { home: s.home, local: true });
  assert.deepEqual(Object.keys(got.servers), ["plugin:go-tools:gopls"]);
  assert.equal(got.servers["plugin:go-tools:gopls"].plugin, "go-tools");
  assert.equal(got.servers["plugin:go-tools:gopls"].env.CLAUDE_PLUGIN_DATA, LP.pluginDataDir(s.home, "go-tools@acme"));
  assert.deepEqual(P.pluginLspFor(s.proj, { home: s.home, local: false }).servers, {}, "not in the cloud");
  const all = L.serversFor(s.proj, { home: s.home, local: true, fresh: true });
  assert.deepEqual(Object.keys(all), ["plugin:go-tools:gopls", "typescript", "pyright"]);
  assert.equal(L.serversFor(s.proj, { home: s.home, local: false }), L.LSP_SERVERS);
  assert.equal(L.needsKeeper("lsp", { filePath: "main.go" }, all), true);
  assert.equal(L.needsKeeper("lsp", { filePath: "main.go" }), false, "Coder's own servers do not take .go");
  assert.equal(L.needsKeeper("edit", { path: "a.ts" }, all), true);
  const off = await setup({ files: { ".lsp.json": { gopls: fakeServer() } }, on: false });
  assert.deepEqual(P.pluginLspFor(off.proj, { home: off.home, local: true }).servers, {});
});

test("a marketplace entry's servers saved with the install (the official *-lsp plugins are strict: false) load", async () => {
  const s = await setup({ entry: { gopls: { command: "gopls", extensionToLanguage: { ".go": "go" } } } });
  assert.deepEqual(LP.installedFor(s.home, s.proj)[0].lsp, { gopls: { command: "gopls", extensionToLanguage: { ".go": "go" } } });
  const got = P.pluginLspFor(s.proj, { home: s.home, local: true });
  assert.equal(got.servers["plugin:go-tools:gopls"].command, "gopls");
  // Its details list it.
  assert.match(LP.localPluginRows(s.home, s.proj)[0].contents, /1 LSP server/);
});

test("the plugin's server is started for its files: the lsp tool's hover, the language ID by exact extension, diagnostics after a change", async () => {
  const s = await setup({ files: { ".lsp.json": { gopls: fakeServer({ env: { FAKE_ECHO: "${CLAUDE_PLUGIN_DATA}" } }) } } });
  await writeFile(join(s.proj, "main.go"), "package main\n");
  await writeFile(join(s.proj, "x.C"), "int x;\n");
  const servers = L.serversFor(s.proj, { home: s.home, local: true, fresh: true });
  const mgr = new L.LspManager(s.proj, { servers });
  try {
    const r = await L.lookupIn(mgr, { file: join(s.proj, "main.go"), operation: "hover", line: 1, character: 1 });
    assert.match(L.formatResult("hover", r.result, s.proj).formatted, /fake hover for go .*data/);
    const c = await L.lookupIn(mgr, { file: join(s.proj, "x.C"), operation: "hover", line: 1, character: 1 });
    assert.match(L.formatResult("hover", c.result, s.proj).formatted, /fake hover for cpp/);
    await mgr.changeFile(join(s.proj, "main.go"), "package main\nBAD here\n");
    for (let i = 0; i < 50 && !mgr.registry.takePending().length; i++) await sleep(50);
  } finally { await mgr.shutdown(2000); }
  // Diagnostics end to end, through the keeper, as after a write.
  const env0 = { HOME: process.env.HOME, CODER_LOCAL: process.env.CODER_LOCAL };
  process.env.HOME = s.home; process.env.CODER_LOCAL = "1";
  const k = await L.serveKeeper(s.proj, await L.socketFor(s.proj, s.home), { idle: 0, exit: () => {} });
  try {
    const look = await L.keeperCall(s.proj, { op: "lookup", file: join(s.proj, "main.go"), operation: "hover", line: 1, character: 1 }, 20_000);
    assert.ok(look && look.result, "the keeper answered from the plugin's server");
    assert.equal(await L.syncAfterWrite({ abs: join(s.proj, "main.go"), text: "package main\nBAD one\n" }, { root: s.proj }), true);
    let news = null;
    for (let i = 0; i < 60; i++) { news = await L.takeNews(s.proj); if (news && news.note) break; await sleep(50); }
    assert.match(news.note, /<new-diagnostics>[\s\S]*main\.go:[\s\S]*bad: BAD one/);
  } finally { await k.close(0); process.env.HOME = env0.HOME; if (env0.CODER_LOCAL === undefined) delete process.env.CODER_LOCAL; else process.env.CODER_LOCAL = env0.CODER_LOCAL; }
});

test("a missing program: the tool's answer names it and its plugin; the warning ends with the reference's sentence", async () => {
  const s = await setup({ files: { ".lsp.json": { gopls: { command: "gopls-not-installed-1209", extensionToLanguage: { ".go": "go" } } } } });
  await writeFile(join(s.proj, "main.go"), "package main\n");
  const env0 = { HOME: process.env.HOME, CODER_LOCAL: process.env.CODER_LOCAL };
  process.env.HOME = join(s.home, "nowhere-for-the-keeper"); process.env.CODER_LOCAL = "1";
  let out;
  try {
    // (No keeper: the tool starts the server for the one call; the servers come from the person's real home.)
    const servers = L.serversFor(s.proj, { home: s.home, local: true, fresh: true });
    const mgr = new L.LspManager(s.proj, { servers });
    const got = await L.lookupIn(mgr, { file: join(s.proj, "main.go"), operation: "hover", line: 1, character: 1 }).catch((e) => ({ error: e.message }));
    const notices = mgr.takeNotices();
    await mgr.shutdown(1000);
    assert.match(got.error, /Executable not found in \$PATH: "gopls-not-installed-1209"/);
    out = L.notInstalledText(join(s.proj, "main.go"), servers, "gopls-not-installed-1209");
    assert.equal(out, "No LSP server available for file type: .go. The plugin \"go-tools\" gives a language server for it, but its program \"gopls-not-installed-1209\" was not found on the PATH of this computer. Install it (its plugin's page says how), then try again; until then use grep and read.");
    assert.equal(notices.length, 1);
    assert.equal(L.noticeText(notices[0]), "Language server \"plugin:go-tools:gopls\" couldn't start: its program \"gopls-not-installed-1209\" wasn't found. Check that it's installed and on your PATH. If you don't need it, disable the plugin that provides it.");
  } finally { process.env.HOME = env0.HOME; if (env0.CODER_LOCAL === undefined) delete process.env.CODER_LOCAL; else process.env.CODER_LOCAL = env0.CODER_LOCAL; }
  const gopls = { "plugin:g:gopls": { command: "gopls", extensionToLanguage: { ".go": "go" }, plugin: "g" } };
  assert.match(L.notInstalledText("/x/a.go", gopls, "gopls"), /Install it \(go install golang\.org\/x\/tools\/gopls@latest\)/);
  // Coder's own servers keep their wording; a name that is none of them and no plugin's shows nothing.
  assert.match(L.notInstalledText("/x/a.py"), /"pyright-langserver" was not found on the PATH/);
  assert.equal(L.noticeText({ name: "plugin:x:y", code: "ENOENT" }), "", "a plugin notice needs its program");
  assert.equal(L.noticeText({ name: "evil\nname", code: "ENOENT", command: "x" }), "");
});

test("a server that can't start gives way to the next one for the same extension", async () => {
  const s = await setup({ files: { ".lsp.json": { broken: { command: "nope-not-installed-1209", extensionToLanguage: { ".go": "go" } }, gopls: fakeServer() } } });
  await writeFile(join(s.proj, "main.go"), "package main\n");
  const mgr = new L.LspManager(s.proj, { servers: L.serversFor(s.proj, { home: s.home, local: true, fresh: true }) });
  try {
    const r = await L.lookupIn(mgr, { file: join(s.proj, "main.go"), operation: "hover", line: 1, character: 1 });
    assert.match(L.formatResult("hover", r.result, s.proj).formatted, /fake hover for go/);
    assert.equal(mgr.serverForFile(join(s.proj, "main.go")).name, "plugin:go-tools:gopls");
  } finally { await mgr.shutdown(2000); }
});

test("per-server fields: requestTimeout, startupTimeout, maxRestarts, restartOnCrash and workspaceFolder", () => {
  const s = new L.LspServer("x", { command: "c", extensionToLanguage: { ".a": "a" }, requestTimeout: 1234, startupTimeout: 99, maxRestarts: 7, workspaceFolder: "sub" }, { root: "/p" });
  assert.equal(s.requestMs, 1234); assert.equal(s.startupMs, 99); assert.equal(s.maxRestarts, 7); assert.equal(s.root, "/p/sub"); assert.equal(s.project, "/p");
  assert.equal(new L.LspServer("x", { command: "c", extensionToLanguage: { ".a": "a" }, restartOnCrash: false }, { root: "/p" }).maxRestarts, 0);
  assert.equal(L.languageOf({ extensionToLanguage: { ".c": "c", ".C": "cpp" } }, "/a/x.C"), "cpp");
  assert.equal(L.languageOf({ extensionToLanguage: { ".c": "c", ".C": "cpp" } }, "/a/x.c"), "c");
});

test("the plugin details list LSP servers (the page, from a plugin's folder)", async () => {
  const src = await (await import("node:fs/promises")).readFile(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  assert.match(src, /part\('MCP server', 'MCP servers', p\.connectors\), part\('LSP server', 'LSP servers', p\.lspServers\)/);
  const out = (await import("../src/coder-plugins.mjs")).pluginOut({ name: "go-tools", description: "d", lspServers: ["gopls"] });
  assert.deepEqual(out.lspServers, ["gopls"]);
});
