// THE ACCOUNT'S PLUGINS IN LOCAL CHATS, AND list_plugins (2026-12-09; Claude Code's changelog 6675 and 8222, and its
// settings-reference syncClaudeAiPlugins: synced plugins load whole as name@synced, never over a same-named plugin installed
// on the computer, and can be turned off all at once or one at a time). list_plugins marks every plugin (on) or (off) (the
// owner's choice: Claude Code lists only enabled ones) and, in a local chat, lists this computer's plugins too. No paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as P from "../container/local-plugins.mjs";
import * as C from "../container/coder-plugins.mjs";
import * as L from "../src/coder-local.mjs";
import * as R from "../src/coder-routes.mjs";

const require = createRequire(import.meta.url);
const { makePluginSync } = require("../desktop/plugin-sync.js");
const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PKG = JSON.parse(readFileSync(new URL("../desktop/package.json", import.meta.url), "utf8"));
const RUNNER = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");
const home = () => mkdtempSync(join(tmpdir(), "p1209-"));

// (`skills`: this computer's switch for the account's saved skills, syncAccountSkills, added 2026-12-09; on unless turned off.)
test("PS1 this computer's switches: ~/.coder/settings.json syncAccountPlugins and enabledPlugins \"<name>@synced\": false, the rest of the file kept", () => {
  const h = home();
  try {
    assert.deepEqual(P.pluginSyncFor(h), { all: true, skills: true, off: [] }, "on by default, no file");
    mkdirSync(join(h, ".coder"));
    writeFileSync(join(h, ".coder", "settings.json"), JSON.stringify({ model: "x", enabledPlugins: { "kit@market": true } }));
    assert.deepEqual(P.setPluginSync(h, { name: "Deploy", on: false }), { all: true, skills: true, off: ["deploy"] });
    assert.deepEqual(P.setPluginSync(h, { all: false }), { all: false, skills: true, off: ["deploy"] });
    let j = JSON.parse(readFileSync(join(h, ".coder", "settings.json"), "utf8"));
    assert.equal(j.model, "x", "kept"); assert.equal(j.enabledPlugins["kit@market"], true, "kept");
    assert.equal(j.enabledPlugins["deploy@synced"], false); assert.equal(j.syncAccountPlugins, false);
    assert.deepEqual(P.setPluginSync(h, { all: true }), { all: true, skills: true, off: ["deploy"] });
    assert.deepEqual(P.setPluginSync(h, { name: "deploy@synced", on: true }), { all: true, skills: true, off: [] });
    j = JSON.parse(readFileSync(join(h, ".coder", "settings.json"), "utf8"));
    assert.equal("syncAccountPlugins" in j, false); assert.deepEqual(j.enabledPlugins, { "kit@market": true });
    assert.throws(() => P.setPluginSync(h, { name: "../x", on: false }), /not a plugin name/);
    writeFileSync(join(h, ".coder", "settings.json"), "{ broken");
    assert.throws(() => P.setPluginSync(h, { all: false }), /could not be read/);
    assert.equal(readFileSync(join(h, ".coder", "settings.json"), "utf8"), "{ broken", "a broken file is never overwritten");
    assert.equal(P.syncedOn("deploy", { all: true, skills: true, off: ["deploy"] }), false);
    assert.equal(P.syncedOn("deploy", { all: false, skills: true, off: [] }), false);
    assert.equal(P.syncedOn("other", { all: true, skills: true, off: ["deploy"] }), true);
  } finally { rmSync(h, { recursive: true, force: true }); }
});

test("PS2 the desktop app's switch (Settings, the Plugins panel) writes the same file the runner reads", () => {
  const h = home();
  try {
    const s = makePluginSync({ home: h });
    assert.deepEqual(s.get(), { all: true, skills: true, off: [] });
    assert.deepEqual(s.set({ name: "deploy", on: false }), { all: true, skills: true, off: ["deploy"] });
    assert.deepEqual(s.set({ all: false }), { all: false, skills: true, off: ["deploy"] });
    assert.deepEqual(P.pluginSyncFor(h), { all: false, skills: true, off: ["deploy"] }, "the runner reads it");
    writeFileSync(join(h, ".coder", "settings.json"), "[1]");
    assert.match(s.get().error, /could not be read/);
    assert.throws(() => s.set({ all: true }), /could not be read/);
    assert.match(PRELOAD, /pluginSync: \(\) => ipcRenderer\.invoke\("local:pluginSync"\)/);
    assert.match(PRELOAD, /setPluginSync: \(o\) => ipcRenderer\.invoke\("local:setPluginSync"/);
    assert.match(MAIN, /ipcMain\.handle\("local:pluginSync", allowed\(/);
    assert.match(MAIN, /ipcMain\.handle\("local:setPluginSync", allowed\(/);
    assert.ok(PKG.build.files.includes("plugin-sync.js"), "packed with the app");
  } finally { rmSync(h, { recursive: true, force: true }); }
});

const PARTS = {
  hooks: [
    { plugin: "deploy", id: "deploy@acme", enabled: true, root: "/opt/coder-plugins/cache/acme/deploy/1.0.0", data: "/opt/coder-plugins/data/deploy-acme", options: {}, hooks: { PostToolUse: [{ hooks: [{ type: "command", command: "${CLAUDE_PLUGIN_ROOT}/bin/check" }] }] } },
    { plugin: "offkit", id: "offkit@acme", enabled: false, hooks: { Stop: [] } },
    { plugin: "kit", id: "kit@acme", enabled: true, hooks: { Stop: [] } },
  ],
  agents: [{ plugin: "deploy", id: "deploy@acme", enabled: true, file: "shipper.md", text: "---\nname: shipper\n---\nRun /opt/coder-plugins/cache/acme/deploy/1.0.0/bin/ship" }],
  files: [
    { id: "deploy@acme", enabled: true, key: "coder/u/plugin-zips/deploy@acme/1.0.0.zip", base: "", root: "/opt/coder-plugins/cache/acme/deploy/1.0.0", data: "/opt/coder-plugins/data/deploy-acme" },
    { id: "offkit@acme", enabled: false, key: "k2", base: "", root: "/opt/coder-plugins/cache/acme/offkit/1", data: "/opt/coder-plugins/data/offkit-acme" },
  ],
};

test("PS3 the account's plugins in a local chat load whole (hooks, agents, files, local-command servers) as name@synced, with this computer's paths", () => {
  const h = "/home/me";
  const got = P.syncedParts(PARTS, { home: h, sync: { all: true, off: [] }, localNames: ["kit"], readUnpacked: (root) => (root.endsWith("deploy/1.0.0") ? { local: { command: "node", args: ["s.js"] }, remote: { url: "https://x.y/mcp" } } : {}) });
  assert.deepEqual(got.pluginHooks.map((x) => x.id), ["deploy@synced"], "on for the account only; kit is this computer's own");
  assert.equal(got.pluginHooks[0].root, "/home/me/.coder/plugins/synced/cache/acme/deploy/1.0.0");
  assert.equal(got.pluginHooks[0].data, "/home/me/.coder/plugins/synced/data/deploy-acme");
  assert.equal(got.pluginHooks[0].synced, true);
  assert.match(got.pluginAgents[0].text, /\/home\/me\/\.coder\/plugins\/synced\/cache\/acme\/deploy\/1\.0\.0\/bin\/ship/);
  assert.equal(got.pluginAgents[0].id, "deploy@synced");
  assert.deepEqual(got.pluginFiles.map((f) => [f.id, f.enabled, "key" in f]), [["deploy@synced", true, false]]);
  assert.deepEqual(got.unpack.map((f) => f.id), ["deploy@synced"], "the files of every plugin on for the account, to unpack");
  assert.equal(got.unpack[0].root, "/opt/coder-plugins/cache/acme/deploy/1.0.0", "unpacked through ensurePluginFiles' map");
  assert.deepEqual(got.plugins, [{ id: "deploy@synced", plugin: "deploy", root: "/home/me/.coder/plugins/synced/cache/acme/deploy/1.0.0", data: "/home/me/.coder/plugins/synced/data/deploy-acme", servers: { local: { command: "node", args: ["s.js"] } } }], "remote servers come as the account's connectors");
  assert.deepEqual(got.names, ["deploy"]);
  // Switched off on this computer: one, then all.
  const one = P.syncedParts(PARTS, { home: h, sync: { all: true, off: ["deploy"] } });
  assert.deepEqual([one.pluginHooks.length, one.pluginAgents.length, one.pluginFiles.length], [1, 0, 0]);
  assert.deepEqual(one.pluginHooks.map((x) => x.id), ["kit@synced"]);
  assert.equal(one.unpack.length, 1, "still unpacked, so its data folder is kept");
  const none = P.syncedParts(PARTS, { home: h, sync: { all: false, off: [] } });
  assert.deepEqual([none.pluginHooks.length, none.pluginAgents.length, none.pluginFiles.length, none.names.length], [0, 0, 0, 0]);
  // Skills: the same switches and the same name rule.
  const skills = [{ name: "deploy:ship", plugin: "deploy@acme" }, { name: "kit:lint", plugin: "kit@acme" }, { name: "notes", source: "saved" }];
  assert.deepEqual(P.syncedSkills(skills, { all: true, off: [] }, ["kit"]).map((s) => s.name), ["deploy:ship", "notes"]);
  assert.deepEqual(P.syncedSkills(skills, { all: true, off: ["deploy"] }).map((s) => s.name), ["kit:lint", "notes"]);
  assert.deepEqual(P.syncedSkills(skills, { all: false, off: [] }).map((s) => s.name), ["notes"], "saved skills are not plugins");
});

test("PS4 the runner merges them into each turn and asks the Worker for them with the desktop app's credential", async () => {
  assert.match(RUNNER, /pluginHooks: \[\.\.\.plugins\.pluginHooks, \.\.\.synced\.pluginHooks\]/);
  assert.match(RUNNER, /pluginAgents: \[\.\.\.plugins\.pluginAgents, \.\.\.synced\.pluginAgents\]/);
  assert.match(RUNNER, /plugins: \(\) => \[\.\.\.plugins\.plugins, \.\.\.synced\.plugins\]/);
  assert.match(RUNNER, /ensurePluginFiles\(pre\.unpack\.filter\(\(f\) => !wait\(f\)\), zipFetcher\(via, fetchFn\), \{ home: syncedHome\(realHome\)/);
  assert.match(RUNNER, /syncedOff: "all"/);
  const seen = [];
  const f = async (url, o) => { seen.push([url, JSON.parse(o.body), o.headers["x-coder-desktop"]]); return new Response(JSON.stringify({ ok: true, ...PARTS }), { status: 200 }); };
  const a = P.accountPluginParts({ url: "https://gofarther.dev/api/coder/model", headers: { "x-coder-desktop": "cred" } }, f);
  const got = await a.get();
  assert.deepEqual(seen[0], ["https://gofarther.dev/api/coder/mcp", { plugins: true }, "cred"]);
  assert.equal(got.hooks.length, 3);
  const down = P.accountPluginParts({ url: "https://gofarther.dev/api/coder/model", headers: {} }, async () => { throw new Error("offline"); });
  assert.deepEqual(await down.get(), { hooks: [], agents: [], files: [] }, "never throws");
});

test("PS5 the Worker: { plugins: true } answers the account's plugin parts; { list: true, syncedOff } leaves those plugins' connectors out", async () => {
  const m = new Map();
  const bucket = { async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { objects: [], truncated: false }; } };
  const env = { CODER_ON: "on", CODER_USERS: "me@x.y", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_BUCKET: bucket };
  const uid = "user-1234567890abcdef", INSTALL = "0123456789abcdef0123456789abcdef";
  const deps = { authUser: async () => ({ id: uid, email: "me@x.y" }), coderAllowed: R.coderAllowed };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Mac" }) }), env, deps);
  const cred = (await reg.json()).credential;
  await bucket.put("coder/" + uid + "/local-abc1/meta.json", JSON.stringify(L.localChatMeta("local-abc1", { folder: "/Users/a/p", computer: "Mac", computerId: INSTALL })));
  await bucket.put("coder/" + uid + "/plugins.json", JSON.stringify([
    { name: "deploy", description: "Deploys", agents: [{ file: "shipper.md", text: "---\nname: shipper\n---\nShip it" }], hooks: { hooks: { Stop: [{ hooks: [{ type: "command", command: "true" }] }] } } },
    { name: "quiet", description: "Off", enabled: false, agents: [{ file: "q.md", text: "---\nname: q\n---\nq" }] },
  ]));
  const req = (body) => new Request("https://gofarther.dev/api/coder/mcp", { method: "POST", headers: { authorization: "Bearer t", [L.DESKTOP_HEADER]: cred, "x-coder-local-chat": "local-abc1", "content-type": "application/json" }, body: JSON.stringify(body) });
  const r = await L.handleLocalMcp(req({ plugins: true }), env, deps);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.agents.map((a) => [a.id, a.enabled]), [["code-review", true], ["deploy", true], ["quiet", false]]);
  assert.deepEqual(j.hooks.map((x) => x.id), ["deploy"]);
  // The connectors of an account plugin this computer turned off: left out of this one list, nothing saved.
  await bucket.put("connectors/" + uid + ".json", JSON.stringify([{ id: "c1", name: "plugin:deploy:api", url: "https://a.b/mcp", fromPlugin: "deploy" }, { id: "c2", name: "Mine", url: "https://c.d/mcp" }]));
  const meta = { id: "local-abc1", connectorsOff: ["c9"] };
  assert.deepEqual((await L.withSyncedOff(bucket, uid, meta, ["deploy@synced"])).connectorsOff, ["c9", "c1"]);
  assert.deepEqual((await L.withSyncedOff(bucket, uid, meta, "all")).connectorsOff, ["c9", "c1"]);
  assert.equal(await L.withSyncedOff(bucket, uid, meta, []), meta);
  assert.equal(await L.withSyncedOff(bucket, uid, meta, ["other"]), meta);
});

const ACCOUNT = [
  { name: "deploy", description: "Deploys the app.", contents: "1 skill, 2 hooks", enabled: true, installed: true },
  { name: "quiet", description: "Quiet things.", contents: "1 agent", enabled: false, installed: true },
  { name: "kit", description: "A kit.", contents: "1 skill", enabled: true, installed: true },
];
const run = async (args = {}, plugins = ACCOUNT) => {
  const out = [], api = [];
  await C.pluginTool("list_plugins", { args, id: "t", deps: { envApi: async (b) => { api.push(b); return plugins ? { ok: true, plugins } : { error: "error: Coder's server did not answer" }; } }, emit: () => {}, reply: (t) => out.push(t) });
  return { text: out.at(-1), api };
};

test("PL1 list_plugins: every plugin, marked (on) or (off), never \"(installed)\"; its description says whose plugins it lists", async () => {
  P.setLocalPluginList(null);
  const { text } = await run();
  assert.match(text, /^The owner's plugins:/);
  assert.match(text, /- deploy \(on\): Deploys the app\. Contains: 1 skill, 2 hooks\./);
  assert.match(text, /- quiet \(off\): Quiet things\./, "an off plugin is listed, marked off (the owner's choice)");
  assert.doesNotMatch(text, /\(installed\)/);
  assert.doesNotMatch(text, /this computer/, "a cloud chat says nothing of a computer");
  const def = C.PLUGIN_TOOLS.find((t) => (t.function || t).name === "list_plugins");
  const desc = (def.function || def).description;
  assert.match(desc, /each marked \(on\) or \(off\)/);
  assert.match(desc, /on their Coder account/);
  assert.match(desc, /installed on that computer too/);
  assert.match(desc, /name@synced/);
  assert.doesNotMatch(desc, /Claude|Anthropic/);
  assert.match((await run({}, [])).text, /no plugins on their Coder account\.[\s\S]*search_plugins finds plugins/);
});

test("PL2 list_plugins in a local chat: the account's as name@synced (off here when this computer turned them off, or has its own), and this computer's, on and off", async () => {
  const h = home();
  try {
    const inst = (n) => { const d = join(h, "p", n); mkdirSync(join(d, ".coder-plugin"), { recursive: true }); mkdirSync(join(d, "skills", "go"), { recursive: true }); writeFileSync(join(d, ".coder-plugin", "plugin.json"), JSON.stringify({ name: n, description: "Local " + n + "." })); writeFileSync(join(d, "skills", "go", "SKILL.md"), "---\ndescription: go\n---\nGo"); return d; };
    mkdirSync(join(h, ".coder", "plugins"), { recursive: true });
    writeFileSync(join(h, ".coder", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "kit@local": { installPath: inst("kit") }, "lint@local": { installPath: inst("lint") } } }));
    writeFileSync(join(h, ".coder", "settings.json"), JSON.stringify({ enabledPlugins: { "kit@local": true, "deploy@synced": false } }));
    P.setLocalPluginList(() => ({ local: P.localPluginRows(h, join(h, "proj")), sync: P.pluginSyncFor(h) }));
    let { text } = await run();
    assert.match(text, /On the owner's Coder account \(here as name@synced\):/);
    assert.match(text, /- deploy@synced \(off on this computer\):/);
    assert.match(text, /- quiet@synced \(off\):/);
    assert.match(text, /- kit@synced \(off on this computer: its own plugin kit is used\):/);
    assert.match(text, /Installed on this computer:\n- kit@local \(on\): Local kit\. Contains: 1 skill\.\n- lint@local \(off\): Local lint\./);
    assert.doesNotMatch(text, /\(installed\)/);
    P.setPluginSync(h, { all: false });
    ({ text } = await run());
    assert.match(text, /- deploy@synced \(off on this computer: account plugins are off here\)/);
    ({ text } = await run({ keywords: ["lint"] }));
    assert.match(text, /lint@local/); assert.doesNotMatch(text, /kit@local/);
    // The Worker down: this computer's plugins are still listed.
    ({ text } = await run({}, null));
    assert.match(text, /could not be listed: Coder's server did not answer/);
    assert.match(text, /kit@local \(on\)/);
  } finally { P.setLocalPluginList(null); rmSync(h, { recursive: true, force: true }); }
});

test("PL3 Settings and a plugin's page show this computer's switch (desktop app only), with no Claude or Anthropic on the page", () => {
  assert.match(PUBLIC, /Use your account’s plugins on this computer<\/b><br>/);
  assert.match(PUBLIC, /id="cdSetPlugSync"/);
  assert.match(PUBLIC, /data-plug-sync="/);
  assert.match(PUBLIC, /if \(!DESKTOP_LOCAL \|\| typeof DESKTOP_LOCAL\.pluginSync !== 'function'\) return '';/, "none in a browser");
  assert.match(PUBLIC, /plugSyncSet\(\{ all: e\.currentTarget\.checked \}\)/);
  const FROM = readFileSync(new URL("../public/from-github.js", import.meta.url), "utf8");
  assert.match(FROM, /class="cd-switch" role="switch" id="fgHere" data-fg-here/);
  assert.match(FROM, /HERE\.setPluginSync\(\{ name: p\.name, on: b\.checked \}\)/);
  const block = PUBLIC.slice(PUBLIC.indexOf("const plugSyncRows"), PUBLIC.indexOf("const sbxRows"));
  assert.doesNotMatch(block, /Claude|Anthropic/);
});
