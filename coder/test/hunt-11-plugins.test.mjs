// Plugins installed on this computer from a marketplace folder: what an entry adds, what plugins need of each other, and what a
// failed update leaves behind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir, tmpdir } from "node:os";
import { makeLocalPlugins, parseMarketplaceSource } from "../container/local-plugin-install.mjs";
import { localPlugins, localPluginRows, readPlugin } from "../container/local-plugins.mjs";

const skill = (n) => "---\nname: " + n + "\ndescription: does " + n + "\n---\nText of " + n;
/** A home and a marketplace folder "shop": plugins: { name: { files: {path: text or object}, ...entry fields } }. */
function shop(plugins, root = {}) {
  const d = mkdtempSync(join(tmpdir(), "h11p-")), home = join(d, "home"), mk = join(d, "shop"), folder = join(d, "work");
  mkdirSync(home); mkdirSync(folder);
  const put = (f, v) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof v === "string" ? v : JSON.stringify(v)); };
  const write = (ps, atRoot = root) => {
    rmSync(mk, { recursive: true, force: true });
    for (const [f, v] of Object.entries(atRoot)) put(join(mk, f), v);
    put(join(mk, ".coder-plugin", "marketplace.json"), { name: "shop", owner: { name: "x" }, plugins: Object.entries(ps).map(([name, { files, ...e }]) => ({ name, source: "./plugins/" + name, ...e })) });
    for (const [name, { files }] of Object.entries(ps)) { mkdirSync(join(mk, "plugins", name), { recursive: true }); for (const [f, v] of Object.entries(files || {})) put(join(mk, "plugins", name, f), v); }
  };
  write(plugins);
  let t = 1000;
  const p = makeLocalPlugins({ home, now: () => ++t });
  return { p, home, folder, mk, write, load: () => localPlugins(home, folder), done: () => rmSync(d, { recursive: true, force: true }) };
}
const man = (name, more = {}) => ({ ".coder-plugin/plugin.json": { name, version: "1.0.0", ...more } });

test("a plugin's .mcp.json without the mcpServers wrapper gives its servers", () => {
  const s = shop({});
  try {
    const r = join(s.home, "flat");
    mkdirSync(r); writeFileSync(join(r, ".mcp.json"), JSON.stringify({ tracker: { type: "http", url: "https://mcp.tracker.example/mcp" }, note: "text" }));
    assert.deepEqual(Object.keys(readPlugin(s.home, "flat@shop", r).servers), ["tracker"]);
    writeFileSync(join(r, ".mcp.json"), JSON.stringify({ mcpServers: { a: { command: "a" } } }));
    assert.deepEqual(Object.keys(readPlugin(s.home, "flat@shop", r).servers), ["a"]);
  } finally { s.done(); }
});

test("two plugins that need the same third are installed; a real cycle is refused", async () => {
  const s = shop({ top: { files: man("top", { dependencies: ["left", "right"] }) }, left: { files: man("left", { dependencies: ["base"] }) }, right: { files: man("right", { dependencies: ["base"] }) }, base: { files: man("base") }, x: { files: man("x", { dependencies: ["y"] }) }, y: { files: man("y", { dependencies: ["x"] }) } });
  try {
    await s.p.addMarketplace(s.mk);
    const r = await s.p.installPlugin("top@shop");
    assert.equal(r.error, undefined);
    assert.deepEqual(r.autoInstalled.sort(), ["base@shop", "left@shop", "right@shop"]);
    assert.match((await s.p.installPlugin("x@shop")).error, /cycle/);
    assert.equal(s.p.listInstalled().some((q) => /^[xy]@/.test(q.id)), false);
  } finally { s.done(); }
});

test("an update that fails leaves the plugin as it was: files, record and switch", async () => {
  const files = { ...man("tool"), "skills/one/SKILL.md": skill("one") }, s = shop({ tool: { files } });
  try {
    await s.p.addMarketplace(s.mk);
    await s.p.installPlugin("tool@shop");
    const was = s.p.listInstalled()[0];
    // The same version number, now needing a plugin that isn't there; then a new version needing it.
    for (const version of ["1.0.0", "2.0.0"]) {
      s.write({ tool: { files: { ...files, ...man("tool", { version, dependencies: ["missing"] }) } } });
      assert.match((await s.p.updatePlugin("tool@shop")).error, /missing/);
      assert.deepEqual(s.p.listInstalled(), [was], version);
      assert.deepEqual(s.load().ownerSkills.map((x) => x.name), ["tool:one"], version);
    }
    // Turned off, it stays off.
    s.p.setPluginEnabled("tool@shop", false);
    assert.match((await s.p.updatePlugin("tool@shop")).error, /missing/);
    assert.equal(s.p.listInstalled()[0].enabled, false);
  } finally { s.done(); }
});

test("a plugin turned off stays off when an update follows its new name", async () => {
  const s = shop({ old: { files: man("old") } });
  try {
    await s.p.addMarketplace(s.mk);
    await s.p.installPlugin("old@shop");
    s.p.setPluginEnabled("old@shop", false);
    s.write({ fresh: { files: man("fresh") } });
    const f = join(s.mk, ".coder-plugin", "marketplace.json"), j = JSON.parse(readFileSync(f, "utf8"));
    writeFileSync(f, JSON.stringify({ ...j, renames: { old: "fresh" } }));
    assert.equal((await s.p.updatePlugin("old@shop")).id, "fresh@shop");
    assert.deepEqual(s.p.listInstalled().map((x) => [x.id, x.enabled]), [["fresh@shop", false]]);
  } finally { s.done(); }
});

test("an update that another plugin's version range doesn't allow is not made, and an update keeps every plugin that needs it", async () => {
  const s = shop({ a: { files: man("a", { dependencies: [{ name: "base", version: "^1.0" }] }) }, b: { files: man("b", { dependencies: ["base"] }) }, base: { files: man("base") } });
  try {
    await s.p.addMarketplace(s.mk);
    await s.p.installPlugin("a@shop"); await s.p.installPlugin("b@shop");
    s.write({ base: { files: man("base", { version: "2.0.0" }) } });
    assert.match((await s.p.updatePlugin("base@shop")).error, /a@shop needs "base@shop" \^1\.0, and the newest version is 2\.0\.0/);
    assert.equal(s.p.listInstalled().find((x) => x.id === "base@shop").version, "1.0.0");
    s.write({ base: { files: man("base", { version: "1.4.0" }) } });
    assert.equal((await s.p.updatePlugin("base@shop")).version, "1.4.0");
    assert.deepEqual(s.p.listInstalled().find((x) => x.id === "base@shop").requiredBy, ["a@shop", "b@shop"]);
  } finally { s.done(); }
});

test("a marketplace entry's own parts: the whole manifest without a plugin.json, added to one, refused beside one when strict is false", async () => {
  const cmd = "---\ndescription: d\n---\nDo it";
  const s = shop({
    bare: { files: { "extra/hello.md": cmd, "commands/hidden.md": cmd }, commands: ["./extra/hello.md"], mcpServers: { db: { command: "db" } }, hooks: { Stop: [{ hooks: [{ type: "command", command: "bare" }] }] }, dependencies: ["plus"] },
    plus: { files: { ...man("plus", { hooks: { Stop: [{ hooks: [{ type: "command", command: "own" }] }], PreToolUse: [{ hooks: [{ type: "command", command: "own" }] }] } }), "commands/main.md": cmd, "extra/hello.md": cmd, "skills/one/SKILL.md": skill("one"), "more/two/SKILL.md": skill("two"), "bots/helper.md": "---\nname: helper\ndescription: h\n---\nHelp" }, commands: "./extra/hello.md", skills: ["./more"], agents: ["./bots/helper.md"], hooks: { Stop: [{ hooks: [{ type: "command", command: "entry" }] }] } },
    clash: { files: man("clash"), strict: false, commands: ["./x.md"] },
    fine: { files: man("fine"), strict: false },
  });
  try {
    await s.p.addMarketplace(s.mk);
    assert.equal((await s.p.installPlugin("bare@shop")).error, undefined);
    assert.match((await s.p.installPlugin("clash@shop")).error, /Plugin clash has conflicting manifests: both plugin\.json and marketplace entry specify components/);
    assert.equal((await s.p.installPlugin("fine@shop")).error, undefined);
    const l = s.load(), bare = l.plugins.find((x) => x.plugin === "bare"), plus = l.plugins.find((x) => x.plugin === "plus");
    assert.deepEqual(bare.skills.map((x) => x.name), ["bare:hello"]);
    assert.deepEqual(Object.keys(bare.servers), ["db"]);
    assert.equal(bare.hooks.Stop[0].hooks[0].command, "bare");
    assert.deepEqual(plus.skills.map((x) => x.name).sort(), ["plus:hello", "plus:main", "plus:one", "plus:two"]);
    assert.deepEqual(plus.agents.map((x) => x.file), ["helper.md"]);
    assert.deepEqual([plus.hooks.Stop, plus.hooks.PreToolUse].map((g) => g.map((x) => x.hooks[0].command)), [["entry"], ["own"]]);
    assert.deepEqual(plus.issues, []);
    assert.match(localPluginRows(s.home, s.folder).find((x) => x.id === "bare@shop").contents, /1 skill, 1 hook, 1 connector/);
    assert.match(s.p.removePlugin("plus@shop").error, /bare@shop depends on it/);
  } finally { s.done(); }
});

test("two plugins cut out of one marketplace folder load only the skills each names", async () => {
  const s = shop({ docs: { source: "./", strict: false, skills: ["./skills/pdf", "./skills/word"] }, art: { source: "./", strict: false, skills: ["./skills/draw"] } }, Object.fromEntries(["pdf", "word", "draw", "other"].map((n) => ["skills/" + n + "/SKILL.md", skill(n)])));
  try {
    await s.p.addMarketplace(s.mk);
    await s.p.installPlugin("docs@shop"); await s.p.installPlugin("art@shop");
    assert.deepEqual(s.load().ownerSkills.map((x) => x.name).sort(), ["art:draw", "docs:pdf", "docs:word"]);
  } finally { s.done(); }
});

test("the forms a marketplace's address may have", () => {
  const is = (t) => parseMarketplaceSource(t, { cwd: "/nowhere" });
  assert.deepEqual(is("acme/tools@v1.2"), { source: "github", repo: "acme/tools", ref: "v1.2" });
  assert.deepEqual(is("acme/tools#main"), { source: "github", repo: "acme/tools", ref: "main" });
  assert.deepEqual(is("https://dev.azure.com/acme/p/_git/tools"), { source: "git", url: "https://dev.azure.com/acme/p/_git/tools" });
  assert.deepEqual(is("https://gitlab.com/acme/group/tools"), { source: "git", url: "https://gitlab.com/acme/group/tools" });
  assert.deepEqual(is("deploy@git.acme.example:team/tools.git#v2"), { source: "git", url: "deploy@git.acme.example:team/tools.git", ref: "v2" });
  assert.equal(is("https://acme.example/marketplace.json").source, "url");
  assert.equal(is("https://gitlab.com/acme/tools/-/raw/main/marketplace.json").source, "url");
  assert.equal(is("~/shop").path, join(homedir(), "shop"));
  assert.ok(is("acme/tools@--upload-pack=x").error);
  assert.ok(is("ext::sh -c x").error);
});

test("the 31st plugin, the 31st agent and the 101st command are said, not left out without a word", async () => {
  const agent = "---\nname: a\ndescription: d\n---\nx", many = (n, f, t) => Object.fromEntries(Array.from({ length: n }, (_, i) => [f + i + ".md", t]));
  const s = shop({ ...Object.fromEntries(Array.from({ length: 31 }, (_, i) => ["p" + i, { files: i < 2 ? { ...man("p" + i), ...many(16, "agents/a", agent) } : man("p" + i) }])) });
  try {
    await s.p.addMarketplace(s.mk);
    for (let i = 0; i < 31; i++) assert.equal((await s.p.installPlugin("p" + i + "@shop")).error, undefined);
    const l = s.load();
    assert.equal(l.plugins.length, 30);
    assert.deepEqual(l.failed.map((x) => [x.id, x.why]), [["p30@shop", "a chat loads at most 30 plugins: turn one off to use this one"]]);
    assert.equal(l.pluginAgents.length, 30);
    assert.deepEqual(l.pluginIssues.map((x) => x.id + " " + x.text), ["p1@shop only its first 14 agents are used: a chat takes 30 plugin agents in all"]);
    const r = join(s.home, "big");
    for (const [n, want] of [[100, []], [101, ["only its first 100 commands are used"]]]) { rmSync(r, { recursive: true, force: true }); mkdirSync(join(r, "commands"), { recursive: true }); for (const [f, t] of Object.entries(many(n, "c", "x"))) writeFileSync(join(r, "commands", f), t); assert.deepEqual(readPlugin(s.home, "big@shop", r).issues, want); }
    for (const [n, want] of [[30, []], [31, ["only the first 30 agents are used"]]]) { rmSync(r, { recursive: true, force: true }); mkdirSync(join(r, "agents"), { recursive: true }); for (const [f, t] of Object.entries(many(n, "a", agent))) writeFileSync(join(r, "agents", f), t); assert.deepEqual(readPlugin(s.home, "big@shop", r).issues, want); }
    writeFileSync(join(r, "agents", "a0.md"), agent + "y".repeat(20_001 - agent.length)); rmSync(join(r, "agents", "a1.md"));
    assert.deepEqual(readPlugin(s.home, "big@shop", r).issues, ["agent a0.md is 20,001 characters: only its first 20,000 are used"]);
  } finally { s.done(); }
});
