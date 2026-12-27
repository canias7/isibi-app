// THE PLUGINS PAGE, MATCHED TO THE REFERENCE APP (owner, 2026-12-09: "match the reference app"): Will install, the homepage and
// GitHub links, Installed grouped (filter, favourites on top, "Not used recently", Disabled folded), the Errors tab, a
// marketplace's Update updating its plugins and saying which it left, displayName, the folder's suggestions pinned in
// Discover, context cost, last updated, the stale-marketplace warning, installed plugins marked in Discover, the empty
// Discover, and the questions asked first: adding a marketplace, removing one, and uninstalling (keep the data folder or
// not). Real Chromium; no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const PL = await import("../src/coder-plugins.mjs");
const MK = await import("../src/coder-marketplace.mjs");
const PF = await import("../container/coder-pluginfiles.mjs");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const bucket = () => { const m = new Map(); return { m, async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => v, json: async () => JSON.parse(v), body: v }; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { m.delete(k); } }; };
const getJ = (b, k) => JSON.parse(b.m.get(k));

test("PP1 a marketplace entry keeps its displayName, repository, lastUpdated and the components it declares", () => {
  const r = MK.readMarketplace(JSON.stringify({ name: "acme", plugins: [
    { name: "kit", source: "./kit", displayName: "Acme Kit", repository: "https://github.com/acme/kit", lastUpdated: "2026-12-01", commands: ["./commands/ship.md", "./commands/undo.md"], agents: "./agents/reviewer.md", mcpServers: { docs: { url: "https://x" } }, lspServers: { ts: {} }, hooks: { hooks: { PostToolUse: [] } } },
    { name: "plain", source: { source: "archive", url: "https://e.com/p.zip" }, repository: "javascript:alert(1)" },
  ] }));
  const [kit, plain] = r.plugins;
  assert.equal(kit.displayName, "Acme Kit");
  assert.equal(kit.repository, "https://github.com/acme/kit");
  assert.equal(kit.lastUpdated, "2026-12-01");
  assert.deepEqual(kit.declared, { commands: ["ship", "undo"], agents: ["reviewer"], hooks: ["PostToolUse"], mcpServers: ["docs"], lspServers: ["ts"] });
  assert.equal(plain.repository, undefined, "only https:// addresses");
  assert.equal(plain.declared, undefined);
});

test("PP2 context cost and the fields the page reads: tokens, favourite, last updated", () => {
  const p = { name: "kit", description: "d", skills: [{ name: "a", description: "x".repeat(92) }], commands: [], agents: [{ file: "r.md", text: "---\nname: r\ndescription: " + "y".repeat(38) + "\n---\nbody" }], hooks: {}, connectors: [], favorite: true, updatedAt: 5, repository: "https://github.com/a/b" };
  assert.equal(PL.contextTokens(p), Math.ceil((1 + 92 + 8 + 1 + 38 + 8) / 4));
  const o = PL.pluginOut(p, true);
  assert.equal(o.tokens, PL.contextTokens(p));
  assert.equal(o.favorite, true); assert.equal(o.updatedAt, 5); assert.equal(o.repository, "https://github.com/a/b");
  assert.ok(PL.pluginOut(PL.PLUGIN_CATALOG[0]).tokens > 0, "a built-in plugin's cost shows before install");
});

test("PP3 a marketplace that can't be refreshed is marked stale; its Update updates its plugins and lists the ones it left", async () => {
  const b = bucket(), uid = "u1";
  let fail = false;
  const mkJson = { name: "acme", plugins: [{ name: "kit", source: { source: "archive", url: "https://example.com/kit.zip" } }] };
  const fetchFn = async (url) => {
    if (fail) throw new Error("network down");
    if (String(url).endsWith("m.json")) return new Response(JSON.stringify(mkJson), { status: 200 });
    return new Response("nope", { status: 404 });
  };
  assert.ok((await PL.addMarketplace(b, uid, "https://example.com/m.json", { fetchFn })).ok);
  await b.put("coder/u1/plugins.json", JSON.stringify([{ name: "kit", marketplace: "acme", version: "1", skills: [], commands: [], agents: [], hooks: {}, connectors: [] }, { name: "gone", marketplace: "acme", version: "1", skills: [], commands: [], agents: [], hooks: {}, connectors: [] }]));
  const r = await PL.refreshMarketplaceAndPlugins(b, uid, "acme", { fetchFn });
  assert.equal(r.ok, true);
  assert.deepEqual(r.left.map((x) => x.id).sort(), ["gone@acme", "kit@acme"]);
  assert.match(r.left.find((x) => x.id === "gone@acme").reason, /no longer listed/);
  fail = true;
  const bad = await PL.refreshMarketplace(b, uid, "acme", { fetchFn, now: 77 });
  assert.ok(bad.error);
  const mk = getJ(b, "coder/u1/marketplaces.json")[0];
  assert.ok(mk.refreshError && mk.refreshFailedAt === 77, "the last list is kept and marked");
  assert.equal(mk.plugins.length, 1);
  // (The page's list carries it.)
  const res = await PL.handlePluginRoutes(new Request("https://x/api/coder/plugins"), b, uid, ["plugins"], { fetchFn });
  const got = await res.json();
  assert.ok(got.marketplaces[0].refreshError);
  assert.equal(got.marketplaces[0].plugins[0].inMarket, false);
  fail = false;
  assert.ok((await PL.refreshMarketplace(b, uid, "acme", { fetchFn })).ok);
  assert.equal(getJ(b, "coder/u1/marketplaces.json")[0].refreshError, undefined, "a good refresh clears it");
});

test("PP4 uninstall: keep the data folder (n) or delete it; the machine keeps a kept folder; favourites", async () => {
  const b = bucket(), uid = "u2";
  const rec = (name) => ({ name, marketplace: "acme", version: "1", skills: [], commands: [], agents: [], hooks: {}, connectors: [] });
  await b.put("coder/u2/plugins.json", JSON.stringify([rec("kit"), rec("other")]));
  const fav = await PL.handlePluginRoutes(new Request("https://x/api/coder/plugins/kit%40acme/favorite", { method: "POST", body: JSON.stringify({ on: true }) }), b, uid, ["plugins", "kit%40acme", "favorite"]);
  assert.deepEqual(await fav.json(), { ok: true, favorite: true });
  assert.equal(getJ(b, "coder/u2/plugins.json")[0].favorite, true);
  const del = await PL.handlePluginRoutes(new Request("https://x/api/coder/plugins/kit%40acme?data=keep", { method: "DELETE" }), b, uid, ["plugins", "kit%40acme"]);
  assert.deepEqual(await del.json(), { ok: true, keptData: true });
  assert.deepEqual(await PL.readKeptData(b, uid), ["kit-acme"]);
  assert.deepEqual((await PL.ownerPluginParts(b, uid)).keepData, ["kit-acme"]);
  await PL.removePlugin(b, uid, "other@acme");
  assert.deepEqual(await PL.readKeptData(b, uid), ["kit-acme"], "deleting another's data leaves the kept one");
  // (The machine: a kept folder survives the clean-up of uninstalled plugins' data folders; the others go.)
  const home = mkdtempSync(path.join(tmpdir(), "pp4-"));
  try {
    mkdirSync(path.join(home, "data", "kit-acme"), { recursive: true });
    mkdirSync(path.join(home, "data", "other-acme"), { recursive: true });
    await PF.ensurePluginFiles([], async () => Buffer.alloc(0), { home, keep: ["kit-acme", "../evil"] });
    assert.ok(existsSync(path.join(home, "data", "kit-acme")));
    assert.ok(!existsSync(path.join(home, "data", "other-acme")));
  } finally { rmSync(home, { recursive: true, force: true }); }
  // (Reinstalling and uninstalling again without keeping: off the list.)
  await b.put("coder/u2/plugins.json", JSON.stringify([rec("kit")]));
  await PL.removePlugin(b, uid, "kit@acme");
  assert.deepEqual(await PL.readKeptData(b, uid), []);
  // (The list reaches both machines.)
  assert.match(read("src/coder-routes.mjs"), /pluginKeepData: x\.keepData/);
  assert.match(read("container/server.mjs"), /keep: body\.pluginKeepData/);
  assert.match(read("container/coder-local.mjs"), /keep: \[\.\.\.\(\(parts && parts\.keepData\) \|\| \[\]\), \.\.\.pre\.dataFolders/);
});

test("PP5 the page's words: no product names, .coder not .claude", () => {
  const panel = read("public/from-github.js");
  assert.doesNotMatch(panel, /Claude|Anthropic|\.claude\b/);
});

// (PP6, the old panel: from-github-page-1227.test.mjs since 2026-12-27.)
