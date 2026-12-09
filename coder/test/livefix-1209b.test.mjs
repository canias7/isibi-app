// LIVE CHECK FIXES (2026-12-09, Code Mode + plugin language servers on test.gofarther.dev):
// 1. Code Mode's glob() and grep() give arrays, not text (Grok's `for (const f of await glob(...))` walked characters).
// 2. A plugin installed from the Plugins page (the account's, loaded on the computer as name@synced) brings its language
//    servers, including a strict:false marketplace entry's own.
// 3. The installed list counts a plugin's LSP servers.
// 4. The Worker's own marketplace URL is served from inside it, never fetched from its own hostname (522/523).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { startRepl, replAnswer, globList, grepList, REPL_DESCRIPTION } from "../container/coder-codemode.mjs";
import { pluginLspFor } from "../container/coder-lsp-plugins.mjs";
import { writeSyncedLspIndex, syncedLspIndex, syncedParts } from "../container/local-plugins.mjs";
import { readMarketplace, entryLspOf } from "../src/coder-marketplace.mjs";
import { selfMarketplaceFetch, MARKETPLACE_PATH, MARKETPLACE } from "../src/gofarther-marketplace.mjs";
import { ownerPluginParts } from "../src/coder-plugins.mjs";

const GOPLS = { gopls: { command: "gopls", extensionToLanguage: { ".go": "go" } } };

test("LF1 Code Mode: glob() gives an array of paths and grep() an array by output_mode", async () => {
  assert.deepEqual(globList("item1.txt\nitem2.txt"), ["item1.txt", "item2.txt"]);
  assert.deepEqual(globList("No files found"), []);
  assert.deepEqual(grepList("Found 2 files\na.js\nb.js"), ["a.js", "b.js"]);
  assert.deepEqual(grepList("No files found"), []);
  assert.deepEqual(grepList("a.js:3:Buy now\nb.js:1:Buy now", "content"), ["a.js:3:Buy now", "b.js:1:Buy now"]);
  assert.deepEqual(grepList("No matches found", "content"), []);
  assert.deepEqual(grepList("a.js:3\nb.js:1\n\nFound 4 total occurrences across 2 files.", "count"), [{ path: "a.js", count: 3 }, { path: "b.js", count: 1 }]);
  assert.match(REPL_DESCRIPTION, /glob\(pattern, \{ path \}\) gives an array of the matching paths/);
  assert.match(REPL_DESCRIPTION, /grep\([^\n]*gives an array/);
  // In a run: iterating glob's answer walks paths, not characters.
  const r = startRepl("const out = [];\nfor (const f of await glob('item*.txt')) out.push(f);\nconst g = await grep('Buy', { output_mode: 'files_with_matches' });\n({ out, g })");
  let b = await r.next();
  assert.equal(b.calls[0].name, "glob");
  r.answer(b.calls[0].id, "item1.txt\nitem2.txt", undefined, false);
  b = await r.next();
  assert.equal(b.calls[0].name, "grep");
  r.answer(b.calls[0].id, "Found 1 file\nitem1.txt", undefined, false);
  const d = (await r.next()).done;
  assert.equal(d.error, "");
  assert.deepEqual(JSON.parse(d.result), { out: ["item1.txt", "item2.txt"], g: ["item1.txt"] });
  assert.match(replAnswer(d), /item2\.txt/);
});

test("LF2 a strict:false marketplace entry's servers go with a Plugins-page install to the synced plugin's language servers", async () => {
  // The marketplace keeps the entry's server configs; names-only entries keep nothing.
  const mk = readMarketplace(JSON.stringify({ name: "m", plugins: [{ name: "gopls-lsp", source: "./x", strict: false, lspServers: GOPLS }, { name: "plain", source: "./y", lspServers: "./lsp.json" }] }));
  assert.deepEqual(mk.plugins[0].lspServers, GOPLS);
  assert.equal(mk.plugins[1].lspServers, undefined);
  assert.deepEqual(entryLspOf({ lspServers: "x.json" }), {});
  // The account's parts carry them with the plugin's files.
  const store = new Map();
  const rec = [{ name: "gopls-lsp", marketplace: "m", version: "1.0.0", zip: { key: "k", base: "" }, entryLsp: GOPLS, lspServers: ["gopls"] }];
  store.set("coder/u1/plugins.json", JSON.stringify(rec));
  const bucket = { get: async (k) => (store.has(k) ? { json: async () => JSON.parse(store.get(k)), text: async () => store.get(k) } : null), put: async () => {}, delete: async () => {}, list: async () => ({ objects: [] }) };
  const parts = await ownerPluginParts(bucket, "u1");
  assert.equal(parts.files.length, 1);
  assert.deepEqual(parts.files[0].lsp, GOPLS);
  // On the computer: the synced plugin's files keep `lsp`, the runner writes the index, and pluginLspFor reads it.
  const home = await mkdtemp(join(tmpdir(), "lf2-")), proj = join(home, "proj");
  await mkdir(proj, { recursive: true });
  const sp = syncedParts({ files: [{ id: "gopls-lsp@m", enabled: true, key: "k", base: "", root: "/opt/coder-plugins/cache/m/gopls-lsp/1.0.0", data: "/opt/coder-plugins/data/gopls-lsp-m", lsp: GOPLS }] }, { home, sync: { all: true, off: [] } });
  assert.equal(sp.pluginFiles.length, 1);
  assert.deepEqual(sp.pluginFiles[0].lsp, GOPLS);
  await mkdir(sp.pluginFiles[0].root, { recursive: true });
  writeSyncedLspIndex(home, sp.pluginFiles);
  assert.equal(syncedLspIndex(home).length, 1);
  const got = pluginLspFor(proj, { home, local: true });
  const s = got.servers["plugin:gopls-lsp:gopls"];
  assert.ok(s, "the synced plugin's server is there: " + JSON.stringify(got));
  assert.equal(s.command, "gopls");
  assert.equal(s.pluginId, "gopls-lsp@synced");
  assert.equal(s.env.CLAUDE_PLUGIN_ROOT, sp.pluginFiles[0].root);
  // Turned off on this computer: the runner writes an empty list, and it is gone.
  writeSyncedLspIndex(home, []);
  assert.deepEqual(pluginLspFor(proj, { home, local: true }).servers, {});
  // The runner writes it each time it reads the account's plugins.
  assert.match(readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8"), /writeSyncedLspIndex\(realHome, synced\.pluginFiles\)/);
});

test("LF3 the installed list counts LSP servers", () => {
  const src = readFileSync(new URL("../public/coder-plugins.js", import.meta.url), "utf8");
  const m = /function shownContents\(p\) \{[\s\S]*?\n  \}/.exec(src);
  assert.ok(m);
  const fn = vm.runInNewContext("(" + m[0].replace(/^function shownContents/, "function") + ")");
  assert.equal(fn({ skills: [], connectors: [], lspServers: ["gopls"] }), "1 LSP server");
  assert.equal(fn({ skills: [{}], connectors: [], lspServers: ["a", "b"] }), "1 skill · 2 LSP servers");
  assert.equal(fn({}), "no skills or connectors");
});

test("LF4 the Worker's own marketplace URL is answered inside it, never fetched", async () => {
  const seen = [];
  const f = selfMarketplaceFetch("https://test.gofarther.dev", async (u) => { seen.push(String(u)); return new Response("{}", { status: 200 }); });
  const r = await f("https://test.gofarther.dev" + MARKETPLACE_PATH, { redirect: "manual" });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), MARKETPLACE);
  assert.deepEqual(seen, [], "no self-fetch");
  await f("https://gofarther.dev" + MARKETPLACE_PATH);
  await f("https://test.gofarther.dev/other");
  assert.deepEqual(seen, ["https://gofarther.dev" + MARKETPLACE_PATH, "https://test.gofarther.dev/other"]);
  const src = readFileSync(new URL("../src/coder-plugins.mjs", import.meta.url), "utf8");
  assert.match(src, /fetchFn = selfMarketplaceFetch\(new URL\(request\.url\)\.origin, fetchFn\)/);
});
