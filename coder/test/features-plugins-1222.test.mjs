// THE ACCOUNT'S PLUGINS, MARKETPLACES AND SAVED SKILLS AT THEIR LIMITS (2026-12-22; docs/features/plugins-skills.md): Coder's real
// server code on storage in memory with R2's conditional writes, a stand-in GitHub, and the desktop side's unpacking. Each test
// failed on the code before that day unless it says "limit". No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as P from "../src/coder-plugins.mjs";
import * as MK from "../src/coder-marketplace.mjs";
import * as MCP from "../src/coder-mcp.mjs";
import * as LP from "../container/local-plugins.mjs";
import * as PF from "../container/coder-pluginfiles.mjs";
import { github, marketFiles } from "./features-plugins-scenarios.mjs";

const U = "u1", ENV = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
/** Storage as R2's: a version on each file, If-Match and If-None-Match, a pause at each step so two changes really cross. */
function bucket() {
  const m = new Map(); let v = 0; const b = { m, bad: null };
  const tick = () => new Promise((r) => setTimeout(r, 1));
  b.get = async (k) => { await tick(); if (b.bad && b.bad.test(k)) throw new Error("storage down (test)"); const x = m.get(k); return x ? { text: async () => (typeof x.v === "string" ? x.v : Buffer.from(x.v).toString()), arrayBuffer: async () => x.v, httpEtag: '"' + x.e + '"', etag: String(x.e) } : null; };
  b.put = async (k, val, o = {}) => { await tick(); const h = o.onlyIf, x = m.get(k); if (h) { const im = h.get("if-match"), nm = h.get("if-none-match"); if (im && (!x || im !== '"' + x.e + '"')) return null; if (nm === "*" && x) return null; } m.set(k, { v: typeof val === "string" ? val : new Uint8Array(val), e: ++v }); return { etag: String(v) }; };
  b.delete = async (k) => { m.delete(k); };
  b.json = (k) => JSON.parse(m.get("coder/" + U + "/" + k).v);
  return b;
}
const route = (b, g, method, path, body) => P.handlePluginRoutes(new Request("https://gofarther.dev/api/coder/" + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }), b, U, path.split("?")[0].split("/"), { fetchFn: g.fetchFn, env: ENV }).then(async (r) => ({ status: r.status, data: await r.json() }));
const one = (n, more = {}) => ({ [n]: { files: { "skills/hi/SKILL.md": "---\ndescription: Hi\n---\nHI" }, ...more } });
const names = (b) => b.json("plugins.json").map(P.pluginId).sort();

test("FP1 adding a marketplace: a wrong address, a damaged list and a repository without one each say what is wrong", async () => {
  const b = bucket(), g = github();
  g.repo("acme/bad", { files: { ".claude-plugin/marketplace.json": "{ not json" } });
  g.repo("acme/none", { files: { "README.md": "x" } });
  g.repo("acme/list", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "list", plugins: {} }) } });
  const say = async (source) => { const r = await route(b, g, "POST", "plugins/marketplaces", { source }); assert.equal(r.status, 400, source); return r.data.error; };
  assert.match(await say("acme/bad"), /not valid JSON/);
  assert.match(await say("acme/none"), /No marketplace was found at acme\/none.*marketplace\.json/);
  assert.match(await say("acme/nowhere#v9"), /No marketplace was found at acme\/nowhere#v9.*branch or tag/);
  assert.match(await say("acme/list"), /plugins list/);
  assert.match(await say(""), /Git URL/);
  assert.match(await say("./my-folder"), /Git URL/);
  assert.match(await say("https://gitlab.com/a/b.git"), /other Git hosts/);
  assert.match(await say("http://example.com/marketplace.json"), /Git URL/);
  assert.match(await say("https://127.0.0.1/marketplace.json"), /loopback/);
  g.down = true; assert.match(await say("acme/list"), /could not be|failed|reach/i);
  assert.ok(!b.m.has("coder/u1/marketplaces.json"), "nothing saved");
});

test("FP2 two marketplaces with one name: the second is refused by its source, the first and its plugins stay; the same one again is a refresh", async () => {
  const b = bucket(), g = github();
  g.repo("acme/tools", { files: marketFiles("tools", one("kit")) });
  g.repo("other/tools", { files: marketFiles("tools", one("kit")) });
  assert.equal((await route(b, g, "POST", "plugins/marketplaces", { source: "acme/tools" })).status, 200);
  assert.equal((await route(b, g, "POST", "plugins", { name: "kit@tools", accepted: true })).status, 200);
  const r = await route(b, g, "POST", "plugins/marketplaces", { source: "other/tools" });
  assert.equal(r.status, 400);
  assert.equal(r.data.error, "You already have a marketplace called tools, from acme/tools. Remove it first to add the one from other/tools.");
  assert.equal(b.json("marketplaces.json")[0].source.repo, "acme/tools");
  assert.equal((await route(b, g, "POST", "plugins/marketplaces", { source: "https://github.com/Acme/Tools.git" })).status, 200, "the same repository, written another way");
  // Its list takes another name: said, not added beside it.
  g.repo("acme/tools", { files: marketFiles("renamed", one("kit")) });
  const f = await route(b, g, "POST", "plugins/marketplaces/tools/refresh");
  assert.match(f.data.error, /is called renamed now\. Remove tools/);
  assert.deepEqual(b.json("marketplaces.json").map((m) => m.name), ["tools"]);
  assert.match(b.json("marketplaces.json")[0].refreshError, /renamed/);
});

test("FP3 names kept for plugins that come from nowhere, and names that read like the official ones, are refused", async () => {
  const b = bucket(), g = github();
  for (const n of ["synced", "inline", "builtin", "skills-dir", "claudeai-mine", "claude-plugins-official.", "official-claude-plugins", "claude-plugin-directory", "agent-skills"]) {
    g.repo("acme/m", { files: marketFiles(n, one("kit")) });
    const r = await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
    assert.match(r.error || "", /reserved|official/, n);
    assert.doesNotMatch(r.error, /Claude|Anthropic/, "no product names on the page");
  }
  g.repo("acme/m", { files: marketFiles("claudette-tools", one("kit")) });
  assert.ok((await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn })).ok, "an ordinary name");
});

test("FP4 what a list holds that can't be used is counted and named; Coder's own folder name and a byte-order mark are read", async () => {
  const b = bucket(), g = github();
  const src = "./plugins/a";
  const plugins = [{ name: "a", source: src }, { name: "A", source: src }, { name: "no source" }, { name: "b" }, null, ...Array.from({ length: 1000 }, (_, i) => ({ name: "p" + i, source: src }))];
  g.repo("acme/m", { files: { ".coder-plugin/marketplace.json": "\uFEFF" + JSON.stringify({ name: "m", plugins }) } });
  const r = await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
  assert.ok(r.ok, r.error);
  assert.equal(r.marketplace.plugins.length, 1000);
  assert.equal(r.marketplace.leftOut.count, 5);
  assert.deepEqual(r.marketplace.leftOut.first, ["A: the list has that name twice, the first is used", "no source: its name is not valid", "b: it has no source", "entry 5: its name is not valid", "p999: past the 1000 plugins Coder reads from one list"]);
  assert.equal((await route(b, g, "GET", "plugins")).data.marketplaces[0].leftOut.count, 5, "the page is told");
  // A plugin with its manifest in Coder's own folder.
  g.repo("acme/own", { files: { ".claude-plugin/marketplace.json": JSON.stringify({ name: "own", plugins: [{ name: "kit", source: "./kit" }] }), "kit/.coder-plugin/plugin.json": "\uFEFF" + JSON.stringify({ name: "kit", description: "Own", version: "3.0.0" }), "kit/skills/hi/SKILL.md": "HI" } });
  await P.addMarketplace(b, U, "acme/own", { fetchFn: g.fetchFn });
  assert.equal((await P.installFromMarketplace(b, U, "kit", "own", { fetchFn: g.fetchFn })).version, "3.0.0");
});

test("FP5 two changes at the same moment both stay: installs, skills, marketplaces, a switch beside an install", async () => {
  const b = bucket(), g = github();
  for (const n of ["m1", "m2", "m3"]) g.repo("acme/" + n, { files: marketFiles(n, one("kit" + n)) });
  await Promise.all(["m1", "m2", "m3"].map((n) => P.addMarketplace(b, U, "acme/" + n, { fetchFn: g.fetchFn })));
  assert.deepEqual(b.json("marketplaces.json").map((m) => m.name).sort(), ["m1", "m2", "m3"]);
  await P.installPlugin(b, U, "testing");
  const all = await Promise.all([...["m1", "m2", "m3"].map((n) => P.installFromMarketplace(b, U, "kit" + n, n, { fetchFn: g.fetchFn })), P.installPlugin(b, U, "frontend"), P.setPluginEnabled(b, U, "testing", false), P.setPluginFavorite(b, U, "testing", true)]);
  assert.ok(all.every((r) => r.ok), JSON.stringify(all.map((r) => r.error)));
  assert.deepEqual(names(b), ["frontend", "kitm1@m1", "kitm2@m2", "kitm3@m3", "testing"]);
  const t = b.json("plugins.json").find((p) => p.name === "testing");
  assert.equal(t.enabled, false); assert.equal(t.favorite, true);
  await Promise.all([1, 2, 3, 4].map((i) => P.saveSkill(b, U, { name: "s" + i, body: "x" + i })));
  assert.equal(b.json("skills.json").length, 4);
  // The same button twice: one plugin.
  await Promise.all([P.installPlugin(b, U, "database"), P.installPlugin(b, U, "database")]);
  assert.equal(names(b).filter((n) => n === "database").length, 1);
  await Promise.all([P.removeSkill(b, U, "s1"), P.removeSkill(b, U, "s2")]);
  assert.deepEqual(b.json("skills.json").map((s) => s.name).sort(), ["s3", "s4"]);
});

test("FP6 a list that can't be read is never written over: the change fails and says so", async () => {
  const b = bucket(), g = github();
  await b.put("coder/u1/plugins.json", "{damaged"); await b.put("coder/u1/skills.json", "[damaged"); await b.put("coder/u1/marketplaces.json", "damaged");
  g.repo("acme/m", { files: marketFiles("m", one("kit")) });
  for (const [m, p, body] of [["POST", "plugins", { name: "testing" }], ["GET", "plugins"], ["POST", "owner-skills", { name: "explain-code" }], ["DELETE", "owner-skills/x"], ["POST", "plugins/marketplaces", { source: "acme/m" }], ["GET", "owner-skills"], ["DELETE", "plugins/testing"]]) {
    const r = await route(b, g, m, p, body);
    assert.equal(r.status, 503, m + " " + p); assert.match(r.data.error, /storage is having trouble/);
  }
  assert.equal(b.m.get("coder/u1/plugins.json").v, "{damaged"); assert.equal(b.m.get("coder/u1/skills.json").v, "[damaged"); assert.equal(b.m.get("coder/u1/marketplaces.json").v, "damaged");
});

test("FP7 an update changes the plugin's connectors too, keeps the switch, the settings and the star; a connector there is no room for is named", async () => {
  const b = bucket(), g = github();
  const ver = (v, servers) => g.repo("acme/m", { files: marketFiles("m", { kit: { manifest: { version: v, mcpServers: servers, userConfig: { R: { type: "string", title: "R" } } }, files: {} } }) });
  const web = (u) => ({ type: "http", url: u });
  ver("1.0.0", { a: web("https://a.acme.dev/mcp"), b: web("https://b.acme.dev/mcp"), c: web("https://c.acme.dev/mcp") });
  await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
  await P.installFromMarketplace(b, U, "kit", "m", { fetchFn: g.fetchFn });
  await P.setPluginFavorite(b, U, "kit@m", true); await P.setPluginConfig(ENV, b, U, "kit@m", { R: "eu" }); await P.setPluginEnabled(b, U, "kit@m", false);
  const conns = await MCP.readConnectors(b, U); conns.find((c) => c.name.endsWith(":a")).status = "on"; await MCP.changeConnectors(b, U, () => conns);
  ver("2.0.0", { a: web("https://a.acme.dev/mcp"), b: web("https://b2.acme.dev/mcp"), d: web("https://d.acme.dev/mcp") });
  assert.equal((await P.updatePlugin(b, U, "kit@m", { fetchFn: g.fetchFn })).updated, true);
  const now = await MCP.readConnectors(b, U);
  assert.deepEqual(now.map((c) => [c.name.split(":").pop(), c.url, c.status, c.disabled === true]).sort(), [["a", "https://a.acme.dev/mcp", "on", true], ["b", "https://b2.acme.dev/mcp", "auth", true], ["d", "https://d.acme.dev/mcp", "auth", true]]);
  const p = b.json("plugins.json")[0];
  assert.deepEqual([p.enabled, p.favorite, p.config.R, p.version], [false, true, "eu", "2.0.0"]);
  // No room: 20 connectors is the most.
  const b2 = bucket();
  await MCP.changeConnectors(b2, U, () => Array.from({ length: MCP.CONNECTORS_MAX - 1 }, (_, i) => ({ id: "x" + i, name: "x" + i, url: "https://x" + i + ".dev/mcp" })));
  await P.addMarketplace(b2, U, "acme/m", { fetchFn: g.fetchFn });
  const r = await P.installFromMarketplace(b2, U, "kit", "m", { fetchFn: g.fetchFn });
  assert.equal(r.added.length, 1); assert.deepEqual(r.connectorsLeft, ["plugin:kit:b", "plugin:kit:d"]);
});

test("FP7b a plugin's settings: a number's bounds and a list's default are kept, one past is refused with the bounds, nothing half saved", async () => {
  const b = bucket(), g = github();
  g.repo("acme/m", { files: marketFiles("m", { kit: { manifest: { userConfig: { N: { type: "number", title: "Number", min: 1, max: 5 }, LO: { type: "number", title: "Low", min: 0 }, L: { type: "string", title: "List", multiple: true, default: ["a", "b"] }, O: { type: "string", title: "One of", options: ["x", "y"] } } }, files: {} } }) });
  await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn }); await P.installFromMarketplace(b, U, "kit", "m", { fetchFn: g.fetchFn });
  const set = (values) => P.setPluginConfig(ENV, b, U, "kit@m", values);
  for (const N of [1, 5, "3"]) assert.ok((await set({ N })).ok, String(N));
  for (const N of [0, 6]) assert.equal((await set({ N })).error, "Number must be from 1 to 5.");
  assert.equal((await set({ N: "x" })).error, "Number must be a number."); assert.equal((await set({ LO: -1 })).error, "Low must be at least 0."); assert.equal((await set({ O: "z" })).error, "One of must be one of x, y.");
  const p = b.json("plugins.json")[0];
  assert.equal(p.config.N, 3); assert.deepEqual(P.optionValues(p).L, ["a", "b"]);
  // Damaged storage: the settings of the others stay sealed as they are.
  await set({ L: "q, r" }); assert.deepEqual(b.json("plugins.json")[0].config.L, ["q", "r"]);
});

test("FP8 the plugins a plugin needs come with it, or neither is installed; one still needed can't be turned off", async () => {
  const b = bucket(), g = github();
  g.repo("acme/m", { files: marketFiles("m", { ...one("base", { manifest: { version: "1.2.0" } }), ...one("mid", { manifest: { dependencies: ["base"] } }), ...one("top", { manifest: { dependencies: [{ name: "mid", version: "^1.0.0" }] } }), ...one("odd", { manifest: { dependencies: [{ name: "base", version: "^9.0.0" }] } }), ...one("lost", { manifest: { dependencies: ["base", "nowhere"] } }), ...one("loop1", { manifest: { dependencies: ["loop2"] } }), ...one("loop2", { manifest: { dependencies: ["loop1"] } }) }) });
  await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
  const add = (n) => P.installFromMarketplace(b, U, n, "m", { fetchFn: g.fetchFn });
  assert.match((await add("lost")).error, /^lost@m needs nowhere@m, which could not be installed/);
  assert.match((await add("odd")).error, /^odd@m needs base@m \^9\.0\.0, and the one here is 1\.2\.0/);
  assert.deepEqual(await P.readPlugins(b, U), [], "nothing half installed");
  assert.deepEqual([...b.m.keys()].filter((k) => k.includes("plugin-zips")), []);
  assert.deepEqual((await add("top")).dependencies, ["mid@m", "base@m"]);
  assert.deepEqual(names(b), ["base@m", "mid@m", "top@m"]);
  assert.equal((await P.setPluginEnabled(b, U, "base@m", false)).error, "mid@m needs base@m. Turn it off first.");
  for (const n of ["top@m", "mid@m", "base@m"]) assert.ok((await P.setPluginEnabled(b, U, n, false)).ok);
  assert.deepEqual((await P.setPluginEnabled(b, U, "top@m", true)).alsoOn, ["mid@m", "base@m"]);
  assert.ok((await P.readPlugins(b, U)).every(P.isEnabled));
  assert.ok((await add("loop1")).ok, "two that need each other");
  assert.ok((await P.setPluginEnabled(b, U, "loop1@m", true)).ok);
});

test("FP9 limits: 30 plugins, 20 marketplaces, 50 saved skills, 20,000 characters, a name with dots, each and one past", async () => {
  const b = bucket(), g = github();
  const many = {}; for (let i = 0; i < 31; i++) Object.assign(many, one("k" + i)); Object.assign(many, one("my.plugin"));
  g.repo("acme/m", { files: marketFiles("m", many) });
  await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
  assert.ok((await P.installFromMarketplace(b, U, "my.plugin", "m", { fetchFn: g.fetchFn })).ok);
  for (let i = 0; i < 29; i++) assert.ok((await P.installFromMarketplace(b, U, "k" + i, "m", { fetchFn: g.fetchFn })).ok, "k" + i);
  assert.ok(names(b).includes("my.plugin@m"), "a dotted name stays installed (it was lost)");
  assert.match((await P.installFromMarketplace(b, U, "k30", "m", { fetchFn: g.fetchFn })).error, /30 plugins, the most/);
  assert.match((await P.installPlugin(b, U, "testing")).error, /30 plugins, the most/);
  for (let i = 1; i < 21; i++) { g.repo("acme/n" + i, { files: marketFiles("n" + i, one("kit")) }); const r = await P.addMarketplace(b, U, "acme/n" + i, { fetchFn: g.fetchFn }); if (i < 20) assert.ok(r.ok, "n" + i); else assert.match(r.error, /20 marketplaces, the most/); }
  assert.ok((await P.addMarketplace(b, U, "acme/n3", { fetchFn: g.fetchFn })).ok, "one already there is still refreshed at the limit");
  assert.ok((await P.saveSkill(b, U, { name: "big", body: "a".repeat(20_000) })).ok);
  assert.equal((await P.saveSkill(b, U, { name: "big2", body: "a".repeat(20_001) })).error, "These instructions are 20,001 characters. A saved skill can have at most 20,000.", "said, not cut");
  for (let i = 0; i < 49; i++) assert.ok((await P.saveSkill(b, U, { name: "s" + i, body: "x" })).ok);
  assert.match((await P.saveSkill(b, U, { name: "s50", body: "x" })).error, /50 saved skills, the most/);
  for (const n of ["", "has space", "a/b", "../x", "x".repeat(65)]) assert.match((await P.saveSkill(b, U, { name: n, body: "x" })).error, /needs a name/, n);
});

test("FP10 on this computer: a data folder outlives turning off, another account and Keep; uninstall takes it; the same version again is unpacked again; old versions go after 14 days", async () => {
  const b = bucket(), g = github(), home = mkdtempSync(join(tmpdir(), "fp10-"));
  try {
    const text = (t) => g.repo("acme/m", { files: marketFiles("m", { kit: { files: { "skills/hi/SKILL.md": t } }, ...one("two"), ...one("kept") }) });
    text("FIRST");
    await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
    for (const n of ["kit", "two", "kept"]) await P.installFromMarketplace(b, U, n, "m", { fetchFn: g.fetchFn, now: 1000 });
    const via = { url: "https://gofarther.dev/api/coder/model", headers: {} };
    let uid = U; const parts = LP.accountPluginParts(via, async () => new Response(JSON.stringify({ ok: true, ...(await P.ownerPluginParts(b, uid, ENV)) })));
    const go = async () => {
      const got = await parts.get(), s = LP.syncedParts(got, { home, sync: { all: true, off: [] } });
      const others = LP.othersDataFolders(home, got.account, s.dataFolders);
      return PF.ensurePluginFiles(s.unpack, async (k) => Buffer.from(b.m.get(k).v), { home: LP.syncedHome(home), map: (x) => LP.toSyncedPaths(x, home), keep: [...got.keepData, ...s.dataFolders, ...others], clean: got.real === true });
    };
    const data = (n) => join(LP.syncedHome(home), "data", n + "-m"), skill = () => readFileSync(join(LP.syncedHome(home), "cache", "m", "kit", "1.0.0", "skills", "hi", "SKILL.md"), "utf8");
    assert.deepEqual(await go(), []);
    for (const n of ["kit", "two", "kept"]) writeFileSync(join(data(n), "mine.txt"), n);
    assert.equal(skill(), "FIRST");
    await P.setPluginEnabled(b, U, "two@m", false); await go();
    assert.ok(existsSync(join(data("two"), "mine.txt")), "turned off on the account: its data stays");
    await P.removePlugin(b, U, "kept@m", ENV, { keepData: true }); await go();
    assert.ok(existsSync(join(data("kept"), "mine.txt")), "Keep data keeps it");
    uid = "u2"; await go();
    assert.ok(existsSync(join(data("kit"), "mine.txt")), "another account signed in here deletes nothing of the first's");
    uid = U; text("SECOND");
    await P.removePlugin(b, U, "kit@m", ENV, { keepData: true });
    await P.installFromMarketplace(b, U, "kit", "m", { fetchFn: g.fetchFn, now: 2000 }); await go();
    assert.equal(skill(), "SECOND", "installed again after its author changed it, same version");
    await P.removePlugin(b, U, "two@m", ENV); await P.removePlugin(b, U, "kit@m", ENV); await P.removePlugin(b, U, "kept@m", ENV); await go();
    assert.ok(!existsSync(data("two")) && !existsSync(data("kit")), "uninstalled: gone, the last one's too");
    const old = join(LP.syncedHome(home), "cache", "m", "two", "1.0.0");
    assert.ok(existsSync(old), "a version just left stays a while: a chat may be using it");
    const past = Date.now() / 1000 - 15 * 24 * 3600; utimesSync(join(old, ".coder-unpacked"), past, past); await go();
    assert.ok(!existsSync(old), "after 14 days it goes");
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("FP11 a plugin past the download limits is refused before anything is kept (limit)", async () => {
  const b = bucket(), g = github();
  g.repo("acme/m", { files: marketFiles("m", { bomb: { files: { "big.txt": Buffer.alloc(60 * 1024 * 1024) } } }) });
  await P.addMarketplace(b, U, "acme/m", { fetchFn: g.fetchFn });
  assert.match((await P.installFromMarketplace(b, U, "bomb", "m", { fetchFn: g.fetchFn })).error, /50|times/);
  assert.deepEqual([...b.m.keys()].filter((k) => k.includes("plugin")), []);
  assert.equal(MK.MARKETPLACE_JSON_MAX, 5 * 1024 * 1024);
});

test("FP12 this computer's own installer: a list beside its plugins, a byte-order mark, a needed plugin that fails, and the data folder on uninstall", async () => {
  const { makeLocalPlugins } = await import("../container/local-plugin-install.mjs");
  const home = mkdtempSync(join(tmpdir(), "fp12-")), mk = join(home, "market"), put = (f, t) => { mkdirSync(join(mk, f, ".."), { recursive: true }); writeFileSync(join(mk, f), t); };
  try {
    put("marketplace.json", "\uFEFF" + JSON.stringify({ name: "near", owner: { name: "A" }, plugins: ["kit", "need", "bad"].map((n) => ({ name: n, source: "./" + n })) }));
    for (const [n, dep] of [["kit", []], ["need", []], ["bad", ["need", "nowhere"]]]) put(n + "/.coder-plugin/plugin.json", "\uFEFF" + JSON.stringify({ name: n, version: "1.0.0", dependencies: dep }));
    const api = makeLocalPlugins({ home });
    const a = await api.addMarketplace({ source: "file", path: join(mk, "marketplace.json") }); assert.ok(!a.error, a.error);
    const i = await api.installPlugin("kit@near"); assert.ok(i.ok, i.error); assert.equal(i.version, "1.0.0");
    assert.match((await api.installPlugin("bad@near")).error, /nowhere/);
    const j = () => Object.keys(JSON.parse(readFileSync(join(home, ".coder", "plugins", "installed_plugins.json"), "utf8")).plugins);
    assert.deepEqual(j(), ["kit@near"], "what came along for the failed one is gone too");
    const data = LP.pluginDataDir(home, "kit@near"); mkdirSync(data, { recursive: true }); writeFileSync(join(data, "x"), "x");
    assert.ok((await api.updatePlugin("kit@near")).ok); assert.ok(existsSync(join(data, "x")), "an update keeps it");
    api.removePlugin("kit@near"); assert.ok(!existsSync(data));
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("FP13 Windows: an account plugin's folder, written with /, is one of the person's plugin folders written with \\; a neighbour is not", async () => {
  // (isAbsolute is this system's: the module is read with node:path's Windows half, as a Windows computer has it.)
  const src = readFileSync(new URL("../container/coder-pluginpath.mjs", import.meta.url), "utf8").replace('import { isAbsolute } from "node:path";', 'import { win32 } from "node:path"; const { isAbsolute } = win32;');
  const m = await import("data:text/javascript," + encodeURIComponent(src));
  m.setLocalPluginHomes(["D:\\Users\\ana\\.coder\\plugins"]);
  for (const p of ["D:/Users/ana/.coder/plugins/synced/cache/a/b/1", "D:\\Users\\ana\\.coder\\plugins\\cache\\a", "d:/users/ana/.coder/plugins"]) assert.equal(m.pluginPathOk(p), true, p);
  for (const p of ["D:/Users/ana/.coder/plugins-other/x", "D:/Users/ana/.coder/plugins/../x", "C:/Users/ana/.coder/plugins/x", "/etc/passwd"]) assert.equal(m.pluginPathOk(p), false, p);
});
