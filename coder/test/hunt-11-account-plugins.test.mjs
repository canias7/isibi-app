// The account's plugins, installed by the site from a marketplace on GitHub (played here): what an entry adds, and what is said
// when a plugin holds more than Coder takes.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as MK from "../src/coder-marketplace.mjs";
import * as PL from "../src/coder-plugins.mjs";
import { addConnector, KEY_MAX, readConnectors } from "../src/coder-mcp.mjs";
import { zip } from "./hunt-11-kit.mjs";

const bucket = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k), arrayBuffer: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } }; };
const skill = (n, body = "Text of " + n) => "---\nname: " + n + "\ndescription: does " + n + "\n---\n" + body;
/** acme/tools on GitHub: its marketplace.json's plugins and the repository's files. `set(plugins, files)` changes them. */
function hub() {
  let plugins = [], files = {};
  return {
    set(p, f) { plugins = p; files = f; },
    fetchFn: async (u) => (String(u).endsWith("marketplace.json") ? (String(u).includes(".claude-plugin") ? new Response(JSON.stringify({ name: "shop", owner: { name: "x" }, plugins })) : new Response("", { status: 404 })) : new Response(zip(Object.fromEntries(Object.entries({ "readme.md": "x", ...files }).map(([k, v]) => ["tools-1/" + k, typeof v === "string" ? v : JSON.stringify(v)]))))),
  };
}

test("an entry's own parts reach the account's plugin: skills cut out of one repository, a manifest in the entry, and the conflict", async () => {
  const h = hub(), b = bucket(), opt = { fetchFn: h.fetchFn };
  h.set([
    { name: "docs", source: "./", strict: false, skills: ["./skills/pdf", "./skills/word"] },
    { name: "bare", source: "./p/bare", commands: { hello: { content: "Say hello", description: "d" } }, mcpServers: { db: { type: "http", url: "https://db.example/mcp" } }, dependencies: ["plus"] },
    { name: "plus", source: "./p/plus", commands: ["./extra/go.md"], agents: ["./bots/h.md"], hooks: { Stop: [{ hooks: [{ type: "command", command: "entry" }] }] } },
    { name: "clash", source: "./p/plus", strict: false, skills: ["./x"] },
  ], {
    ...Object.fromEntries(["pdf", "word", "draw"].map((n) => ["skills/" + n + "/SKILL.md", skill(n)])), "p/bare/readme.md": "x",
    "p/plus/.claude-plugin/plugin.json": { name: "plus", version: "1.0.0", hooks: { Stop: [{ hooks: [{ type: "command", command: "own" }] }], PreToolUse: [{ hooks: [{ type: "command", command: "own" }] }] } },
    "p/plus/commands/main.md": "Main", "p/plus/extra/go.md": "Go", "p/plus/bots/h.md": "---\nname: h\ndescription: d\n---\nHelp",
  });
  assert.equal((await PL.addMarketplace(b, "u1", "acme/tools", opt)).error, undefined);
  const put = (n) => PL.installFromMarketplace(b, "u1", n, "shop", opt);
  assert.equal((await put("docs")).error, undefined);
  const r = await put("bare");
  assert.equal(r.error, undefined);
  assert.deepEqual(r.dependencies, ["plus@shop"]);
  assert.match((await put("clash")).error, /conflicting manifests/);
  const l = await PL.readPlugins(b, "u1"), of = (n) => l.find((p) => p.name === n);
  assert.deepEqual(of("docs").skills.map((s) => s.name), ["pdf", "word"]);
  assert.deepEqual(of("bare").commands.map((c) => [c.name, c.body]), [["hello", "Say hello"]]);
  assert.deepEqual((await readConnectors(b, "u1")).map((c) => c.url), ["https://db.example/mcp"]);
  assert.deepEqual(of("plus").commands.map((c) => c.name).sort(), ["go", "main"]);
  assert.deepEqual(of("plus").agents.map((a) => a.file), ["h.md"]);
  assert.deepEqual([of("plus").hooks.Stop, of("plus").hooks.PreToolUse].map((g) => g[0].hooks[0].command), ["entry", "own"]);
  // What this computer needs to read the same files the same way.
  assert.deepEqual((await PL.ownerPluginParts(b, "u1")).files.find((f) => f.id === "docs@shop").entry, { skills: ["./skills/pdf", "./skills/word"], strict: false, atRoot: true });
});

test("a plugin with more skills, or longer ones, than Coder takes says what was left out", async () => {
  const at = async (files) => (await MK.pluginFromZip(zip({ ".claude-plugin/plugin.json": JSON.stringify({ name: "big" }), ...files }), { root: "", name: "big" })).plugin;
  // (Mixed letters: a file that packs too small is refused as a zip bomb.)
  const words = (n) => Array.from({ length: n }, (_, i) => String.fromCharCode(97 + ((i * i * 7 + (i >> 3) * 13) % 26))).join("");
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => ["skills/s" + i + "/SKILL.md", skill("s" + i)]));
  let p = await at(many(50));
  assert.deepEqual([p.skills.length, p.skipped], [50, undefined]);
  p = await at(many(51));
  assert.deepEqual([p.skills.length, p.skipped], [50, ["skills: the first 50 of 51"]]);
  p = await at({ "skills/s/SKILL.md": skill("s", words(20_000)) });
  assert.equal(p.skipped, undefined);
  p = await at({ "skills/s/SKILL.md": skill("s", words(20_001)) });
  assert.deepEqual([p.skills[0].body.length, p.skipped], [20_000, ["skill s: only its first 20,000 of 20,001 characters"]]);
  p = await at(Object.fromEntries(Array.from({ length: 31 }, (_, i) => ["agents/a" + i + ".md", "---\nname: a\n---\nx"])));
  assert.deepEqual([p.agents.length, p.skipped], [30, ["agents: the first 30 of 31"]]);
  p = await at({ ".mcp.json": JSON.stringify(Object.fromEntries(Array.from({ length: 21 }, (_, i) => ["s" + i, { command: "x" }]))) });
  assert.deepEqual([Object.keys(p.mcpServers).length, p.skipped], [20, ["connectors: the first 20 of 21"]]);
});

test("an update another plugin's version range doesn't allow is not made", async () => {
  const h = hub(), b = bucket(), opt = { fetchFn: h.fetchFn };
  const at = (v) => h.set([{ name: "app", source: "./app" }, { name: "base", source: "./base" }], { "app/.claude-plugin/plugin.json": { name: "app", version: "1.0.0", dependencies: [{ name: "base", version: "^1.0" }] }, "base/.claude-plugin/plugin.json": { name: "base", version: v } });
  at("1.0.0");
  await PL.addMarketplace(b, "u1", "acme/tools", opt);
  assert.equal((await PL.installFromMarketplace(b, "u1", "app", "shop", opt)).error, undefined);
  at("2.0.0");
  assert.match((await PL.updatePlugin(b, "u1", "base@shop", opt)).error, /app@shop needs base@shop \^1\.0, and the newest version is 2\.0\.0/);
  at("1.1.0");
  assert.equal((await PL.updatePlugin(b, "u1", "base@shop", opt)).version, "1.1.0");
});

test("a connector's key at the most it can have is kept whole; one longer, or with a line break, is refused", async () => {
  const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://coder.example" }, b = bucket(), seen = [];
  const fetchFn = async (u, i) => { seen.push(new Headers((i || {}).headers).get("authorization")); return new Response("", { status: 401 }); };
  const add = (key) => addConnector(env, b, "u1", { name: "k", url: "https://k" + key.length + ".example/mcp", key, fetchFn }).then(() => "", (e) => e.message);
  await add("k".repeat(KEY_MAX));
  assert.ok(seen.includes("Bearer " + "k".repeat(KEY_MAX)));
  assert.match(await add("k".repeat(KEY_MAX + 1)), /4,001 characters; a key can have at most 4,000/);
  assert.match(await add("ab\ncd"), /line break/);
});
