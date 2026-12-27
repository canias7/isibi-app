// PLUGINS MADE TO MATCH CLAUDE CODE (2026-12-15, the five "Plugins" items of the overnight docs check): (1) the account's
// installs take github, url and git-subdir sources with their sha and ref pins (GitHub's archive at the pinned commit), so
// every entry of our own gofarther marketplace but its one command source resolves; (2) defaultEnabled: false on this
// computer's installs; (3) the manifest's commands and agents keys replace their default folders, subfolders add name
// segments, inline commands, a folder for agents refused; (4) dependencies checked at every load; (5) a mod's hooks.json
// gives only its real hooks. No network and no AI call: downloads are faked, plugins are folders in a temporary directory.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateRawSync } from "node:zlib";
import * as MK from "../src/coder-marketplace.mjs";
import * as PL from "../src/coder-plugins.mjs";
import { MARKETPLACE } from "../src/gofarther-marketplace.mjs";
import * as I from "../container/local-plugin-install.mjs";
import * as P from "../container/local-plugins.mjs";

const tmp = () => mkdtempSync(join(tmpdir(), "plug-1215-"));
const put = (f, s) => { mkdirSync(join(f, ".."), { recursive: true }); writeFileSync(f, typeof s === "string" ? s : JSON.stringify(s)); };
const SHA = "faf5305385de8afed9468904e8639be737aff39e";
const OTHER = "1111111111111111111111111111111111111111";

/** A zip as GitHub's archive gives it: every file under one top folder, the commit SHA as the zip's comment. */
function zip(files, comment = "") {
  const local = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), comp = deflateRawSync(raw), nb = Buffer.from(name);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), cm = Buffer.from(comment), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(Object.keys(files).length, 8); e.writeUInt16LE(Object.keys(files).length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); e.writeUInt16LE(cm.length, 20);
  return new Uint8Array(Buffer.concat([...local, cd, e, cm]));
}
const memBucket = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), arrayBuffer: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); } }; };

// ── 1. SOURCES ──
test("1: every entry of our own gofarther marketplace resolves to GitHub's archive at its pinned commit; a command source says why it can't", () => {
  const mk = MK.readMarketplace(JSON.stringify(MARKETPLACE));
  assert.equal(mk.plugins.length, MARKETPLACE.plugins.length, "all of them are read (was 200)");
  const self = { name: "gofarther", source: { kind: "url", url: "https://gofarther.dev/plugins/marketplace.json" } };
  const ok = [], bad = [];
  for (const e of mk.plugins) { const d = MK.entryDownload(self, e); (d.error ? bad : ok).push([e, d]); }
  assert.deepEqual(bad.map(([e, d]) => [e.name, d.error]), []);
  // (None of ours starts with a command any more; another marketplace's may.)
  assert.match(MK.entryDownload(self, { name: "xcode", source: { source: "command", command: "xcrun agent plugin path" } }).error, /runs a command on your computer/);
  for (const [e, d] of ok) {
    assert.match(d.url, /^https:\/\/codeload\.github\.com\/[\w-]+\/[\w.-]+\/zip\//, e.name);
    if (e.source.sha) { assert.equal(d.sha, e.source.sha, e.name); assert.ok(d.url.endsWith("/zip/" + e.source.sha), e.name + ": sha wins over ref"); }
    else if (e.source.ref) assert.ok(d.url.endsWith("/zip/" + e.source.ref), e.name);
    if (e.source.source === "git-subdir") assert.equal(d.root, e.source.path.replace(/^\.?\/+|\/+$/g, ""));
  }
  const kinds = {}; for (const [e] of ok) kinds[e.source.source] = (kinds[e.source.source] || 0) + 1;
  assert.ok(kinds.url > 100 && kinds["git-subdir"] > 50 && kinds.github > 30, JSON.stringify(kinds));
});

test("1: url and git-subdir sources: github.com in each git URL form; other hosts refused by name; sha checked; paths stay inside", () => {
  const m = { name: "m", source: { kind: "url", url: "https://x.dev/m.json" } };
  const d = (source) => MK.entryDownload(m, { name: "p", source });
  assert.deepEqual(d({ source: "url", url: "git@github.com:acme/tools.git", ref: "v2" }), { url: "https://codeload.github.com/acme/tools/zip/v2", root: "", top: true });
  assert.equal(d({ source: "url", url: "https://github.com/acme/tools" }).url, "https://codeload.github.com/acme/tools/zip/HEAD");
  assert.equal(d({ source: "github", repo: "acme/tools", ref: "main", sha: SHA }).url, "https://codeload.github.com/acme/tools/zip/" + SHA);
  assert.deepEqual(d({ source: "git-subdir", url: "acme/mono", path: "./tools/fmt/", sha: SHA }), { url: "https://codeload.github.com/acme/mono/zip/" + SHA, root: "tools/fmt", top: true, sha: SHA });
  assert.match(d({ source: "url", url: "acme/tools" }).error, /not a full git URL/, "url takes no owner/repo shorthand");
  assert.match(d({ source: "url", url: "https://gitlab.example.com/g/f.git" }).error, /on gitlab\.example\.com, and Coder can download plugins only from github\.com/);
  assert.match(d({ source: "git-subdir", url: "https://dev.azure.com/o/p/_git/r", path: "x" }).error, /on dev\.azure\.com/);
  assert.match(d({ source: "url", url: "https://github.com/a/b", sha: "abc" }).error, /sha must be a full 40-character lowercase commit SHA/);
  assert.match(d({ source: "git-subdir", url: "a/b", path: "../x" }).error, /does not stay inside the repository/);
  assert.match(d({ source: "git-subdir", url: "a/b" }).error, /needs a path/);
  assert.match(d({ source: "npm", package: "x" }).error, /\(npm\) is not one Coder can download: a relative path, github, url, git-subdir or archive/);
});

test("1: installing a git-subdir plugin to the account downloads the pinned commit's archive; a different commit is refused", async () => {
  const mjson = JSON.stringify({ name: "acme", plugins: [{ name: "fmt", source: { source: "git-subdir", url: "https://github.com/acme/mono.git", path: "tools/fmt", ref: "v1", sha: SHA } }, { name: "linter", source: { source: "url", url: "https://github.com/acme/linter.git", sha: OTHER } }] });
  const good = zip({ ["mono-" + SHA + "/tools/fmt/.claude-plugin/plugin.json"]: JSON.stringify({ name: "fmt", description: "Formats." }), ["mono-" + SHA + "/tools/fmt/skills/go/SKILL.md"]: "---\nname: go\ndescription: Format.\n---\nformat it", ["mono-" + SHA + "/README.md"]: "x" }, SHA);
  const moved = zip({ "linter-x/.claude-plugin/plugin.json": JSON.stringify({ name: "linter" }), "linter-x/skills/l/SKILL.md": "---\nname: l\ndescription: l\n---\nl" }, SHA);
  const seen = [];
  const fetchFn = async (u) => {
    seen.push(String(u));
    if (u === "https://acme.dev/m.json") return new Response(mjson);
    if (u === "https://codeload.github.com/acme/mono/zip/" + SHA) return new Response(good);
    if (u === "https://codeload.github.com/acme/linter/zip/" + OTHER) return new Response(moved);
    return new Response("", { status: 404 });
  };
  const b = memBucket();
  assert.ok((await PL.addMarketplace(b, "u1", "https://acme.dev/m.json", { fetchFn })).ok);
  const r = await PL.installFromMarketplace(b, "u1", "fmt", "acme", { fetchFn });
  assert.ok(r.ok, r.error);
  assert.equal(r.version, SHA.slice(0, 12), "the commit, shortened to 12, as Claude Code computes it");
  assert.deepEqual(r.plugin.skills, ["go"], "only the pinned commit's tools/fmt folder");
  const bad = await PL.installFromMarketplace(b, "u1", "linter", "acme", { fetchFn });
  assert.match(bad.error, /The checked-out commit faf5305385de8afed9468904e8639be737aff39e is not the pinned 1111111111111111111111111111111111111111/);
  assert.ok(!seen.some((u) => /\/zip\/(v1|HEAD)$/.test(u)), "the ref is not fetched when a sha is pinned");
});

// ── 2. defaultEnabled ──
test("2: defaultEnabled false: installed on this computer but left off; the entry's value wins; dependencies of an enabled plugin start on; an update keeps the switch", async () => {
  const d = tmp(), home = join(d, "home"), mk = join(d, "mk");
  const plugin = (dir, name, extra = {}) => { put(join(dir, ".coder-plugin", "plugin.json"), { name, version: "1.0.0", ...extra }); put(join(dir, "skills", "hi", "SKILL.md"), "---\nname: hi\ndescription: hi\n---\nhi"); };
  plugin(join(mk, "plugins", "quiet"), "quiet", { defaultEnabled: false });
  plugin(join(mk, "plugins", "loud"), "loud", { defaultEnabled: false });
  plugin(join(mk, "plugins", "helper"), "helper", { defaultEnabled: false });
  plugin(join(mk, "plugins", "app"), "app", { dependencies: ["helper"] });
  put(join(mk, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [{ name: "quiet", source: "./plugins/quiet" }, { name: "loud", source: "./plugins/loud", defaultEnabled: true }, { name: "helper", source: "./plugins/helper" }, { name: "app", source: "./plugins/app" }] });
  const L = I.makeLocalPlugins({ home });
  assert.ok((await L.addMarketplace(mk)).ok);
  const settings = () => { try { return JSON.parse(readFileSync(join(home, ".coder", "settings.json"), "utf8")).enabledPlugins || {}; } catch { return {}; } };
  const q = await L.installPlugin("quiet@acme");
  assert.ok(q.ok, q.error);
  assert.equal(q.enabled, false);
  assert.equal(settings()["quiet@acme"], undefined, "no entry written: off until turned on");
  assert.ok(!P.localPlugins(home, d).plugins.some((p) => p.id === "quiet@acme"));
  assert.ok(L.setPluginEnabled("quiet@acme", true).ok);
  assert.ok(P.localPlugins(home, d).plugins.some((p) => p.id === "quiet@acme"));
  assert.ok((await L.installPlugin("loud@acme")).ok);
  assert.equal(settings()["loud@acme"], true, "the marketplace entry overrides plugin.json");
  const a = await L.installPlugin("app@acme");
  assert.ok(a.ok, a.error);
  assert.equal(settings()["helper@acme"], true, "a dependency of a plugin that starts on starts on");
  // (An update keeps the person's own switch.)
  assert.ok(L.setPluginEnabled("loud@acme", false).ok);
  const u = await L.updatePlugin("loud@acme");
  assert.ok(u.ok, u.error);
  assert.equal(settings()["loud@acme"], false);
});

// ── 3. MANIFEST RULES ──
test("3: commands: subfolders give plugin:folder:name; the manifest's paths replace commands/ with Claude Code's note; an object map with source and inline content", () => {
  const d = tmp();
  const a = join(d, "a");
  put(join(a, ".coder-plugin", "plugin.json"), { name: "pa" });
  put(join(a, "commands", "top.md"), "---\ndescription: top\n---\nt");
  put(join(a, "commands", "db", "migrate.md"), "---\ndescription: migrate\n---\nm");
  assert.deepEqual(P.readPlugin(d, "pa@m", a).skills.map((s) => s.name).sort(), ["pa:db:migrate", "pa:top"]);

  const b = join(d, "b");
  put(join(b, ".coder-plugin", "plugin.json"), { name: "pb", commands: { status: { source: "./extra/status.md", description: "Show status" }, about: { content: "Explain this plugin.", description: "Describe it" }, both: { source: "./x.md", content: "y" } } });
  put(join(b, "commands", "old.md"), "old");
  put(join(b, "extra", "status.md"), "status body");
  const pb = P.readPlugin(d, "pb@m", b);
  assert.deepEqual(pb.skills.map((s) => [s.name, s.description]).sort(), [["pb:about", "Describe it"], ["pb:status", "Show status"]]);
  assert.equal(pb.skills.find((s) => s.name === "pb:about").body, "Explain this plugin.");
  assert.ok(pb.issues.includes("Default commands/ folder is ignored because the manifest sets \"commands\""));
  assert.ok(pb.issues.some((x) => /commands\.both must set exactly one of source or content/.test(x)));

  // (A manifest path inside commands/ keeps the folder's own name and gives no note; a missing path is named.)
  const c = join(d, "c");
  put(join(c, ".coder-plugin", "plugin.json"), { name: "pc", commands: ["./commands/deploy.md", "./nope.md"] });
  put(join(c, "commands", "deploy.md"), "d"); put(join(c, "commands", "other.md"), "o");
  const pc = P.readPlugin(d, "pc@m", c);
  assert.deepEqual(pc.skills.map((s) => s.name), ["pc:deploy"]);
  assert.deepEqual(pc.issues, ["commands path not found: " + join(c, "nope.md")]);
});

test("3: agents: subfolders of agents/ give plugin:folder:name; the manifest's files replace agents/ and load without subfolders; a folder is refused", () => {
  const d = tmp();
  const a = join(d, "a");
  put(join(a, ".coder-plugin", "plugin.json"), { name: "pa" });
  put(join(a, "agents", "review", "security.md"), "---\nname: security\ndescription: s\n---\nx");
  put(join(a, "agents", "top.md"), "---\nname: top\ndescription: t\n---\nx");
  const pa = P.readPlugin(d, "pa@m", a);
  assert.deepEqual(pa.agents.map((x) => [x.file, x.sub || ""]).sort(), [["security.md", "review"], ["top.md", ""]]);

  const b = join(d, "b");
  put(join(b, ".coder-plugin", "plugin.json"), { name: "pb", agents: ["./custom/review/security.md", "./custom"] });
  put(join(b, "custom", "review", "security.md"), "---\nname: security\ndescription: s\n---\nx");
  put(join(b, "agents", "ignored.md"), "---\nname: ignored\ndescription: i\n---\nx");
  const pb = P.readPlugin(d, "pb@m", b);
  assert.deepEqual(pb.agents.map((x) => [x.file, x.sub || ""]), [["security.md", ""]]);
  assert.ok(pb.issues.includes("agents path is a directory: " + join(b, "custom") + ". Directories aren't accepted: list each agent's .md file"), pb.issues.join("|"));
  assert.ok(pb.issues.includes("Default agents/ folder is ignored because the manifest sets \"agents\""));
});

// ── 4. DEPENDENCIES AT LOAD ──
test("4: a plugin whose dependency is missing, off or out of range stays off at load, with Claude Code's messages; an optional one doesn't hold it back", () => {
  const d = tmp(), home = join(d, "home"), cache = join(home, ".coder", "plugins", "cache");
  const mk = (name, version, manifest = {}) => { const root = join(cache, name); put(join(root, ".coder-plugin", "plugin.json"), { name, version, ...manifest }); put(join(root, "skills", "s", "SKILL.md"), "---\nname: s\ndescription: s\n---\ns"); return { scope: "user", installPath: root, version }; };
  const installed = {
    "base@acme": [mk("base", "2.0.0")],
    "off@acme": [mk("off", "1.0.0")],
    "needs-missing@acme": [mk("needs-missing", "1.0.0", { dependencies: ["ghost"] })],
    "needs-off@acme": [mk("needs-off", "1.0.0", { dependencies: ["off"] })],
    "needs-new@acme": [mk("needs-new", "1.0.0", { dependencies: [{ name: "base", version: "~3.0.0" }] })],
    "needs-base@acme": [mk("needs-base", "1.0.0", { dependencies: [{ name: "base", version: "^2.0.0" }], optionalDependencies: ["ghost"] })],
    "chain@acme": [mk("chain", "1.0.0", { dependencies: ["needs-off@acme"] })],
  };
  put(join(home, ".coder", "plugins", "installed_plugins.json"), { version: 2, plugins: installed });
  const on = Object.fromEntries(Object.keys(installed).map((k) => [k, k !== "off@acme"]));
  put(join(home, ".coder", "settings.json"), { enabledPlugins: on });
  const r = P.localPlugins(home, d);
  assert.deepEqual(r.plugins.map((p) => p.id).sort(), ["base@acme", "needs-base@acme"]);
  const why = Object.fromEntries(r.failed.map((f) => [f.id, f.why]));
  assert.equal(why["needs-missing@acme"], "Dependency \"ghost@acme\" is not installed");
  assert.equal(why["needs-off@acme"], "Dependency \"off@acme\" is disabled — enable it or remove the dependency");
  assert.equal(why["needs-new@acme"], "Requires \"base@acme\" ~3.0.0, installed 2.0.0");
  assert.equal(why["chain@acme"], "Dependency \"needs-off@acme\" is disabled — enable it or remove the dependency", "a dependency that stays off counts as off");
});

// ── 5. A MOD'S hooks.json ──
test("5: a mod's hooks.json gives only its real hooks: modules is never a hook event; a hooks file without the wrapper doesn't load; inline manifest hooks are the event map", () => {
  const d = tmp();
  const a = join(d, "mod");
  put(join(a, ".coder-plugin", "plugin.json"), { name: "mod" });
  put(join(a, "hooks", "hooks.json"), { modules: ["./register.js"] });
  const pa = P.readPlugin(d, "mod@m", a);
  assert.equal(pa.hooks, null);
  assert.deepEqual(pa.issues, [], "the mod part is ignored without a note");

  const b = join(d, "both");
  put(join(b, ".coder-plugin", "plugin.json"), { name: "both", hooks: [{ PreToolUse: [{ hooks: [{ type: "command", command: "true" }] }] }, "./more.json"] });
  put(join(b, "hooks", "hooks.json"), { modules: ["./register.js"], hooks: { Stop: [{ hooks: [{ type: "command", command: "true" }] }] } });
  put(join(b, "more.json"), { PostToolUse: [{ hooks: [{ type: "command", command: "true" }] }] });
  const pb = P.readPlugin(d, "both@m", b);
  assert.deepEqual(Object.keys(pb.hooks).sort(), ["PreToolUse", "Stop"]);
  assert.deepEqual(pb.issues, ["Couldn't load hooks from " + join(b, "more.json") + ": it has no top-level \"hooks\" key"]);

  // (The issues reach the Skills page's list, as "Plugin <name>: <issue>".)
  const home = join(d, "home");
  put(join(home, ".coder", "plugins", "installed_plugins.json"), { version: 2, plugins: { "both@m": [{ scope: "user", installPath: b }] } });
  put(join(home, ".coder", "settings.json"), { enabledPlugins: { "both@m": true } });
  assert.deepEqual(P.localPlugins(home, d).pluginIssues, [{ plugin: "both", id: "both@m", text: pb.issues[0] }]);
  assert.match(readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8"), /issues\.push\("Plugin " \+ f\.plugin \+ ": " \+ f\.text\)/);
});

test("5: the account's copy of a mod plugin (Worker side) also reads only real hooks: modules is never an event", async () => {
  const z = zip({ "p-x/.claude-plugin/plugin.json": JSON.stringify({ name: "modp" }), "p-x/hooks/hooks.json": JSON.stringify({ modules: ["./register.js"], hooks: { Stop: [{ hooks: [{ type: "command", command: "true" }] }] } }), "p-x/skills/a/SKILL.md": "---\nname: a\ndescription: a\n---\na" });
  const r = await MK.pluginFromZip(z, { root: "p-x/", name: "modp" });
  assert.ok(r.ok, r.error);
  assert.deepEqual(Object.keys(r.plugin.hooks), ["Stop"]);
  const only = await MK.pluginFromZip(zip({ "p-x/.claude-plugin/plugin.json": JSON.stringify({ name: "m2" }), "p-x/hooks/hooks.json": JSON.stringify({ modules: ["./register.js"] }), "p-x/skills/a/SKILL.md": "---\nname: a\ndescription: a\n---\na" }), { root: "p-x/", name: "m2" });
  assert.equal(only.plugin.hooks, undefined);
  assert.ok(!(only.plugin.skipped || []).length, "the mod part is ignored without a note");
});
