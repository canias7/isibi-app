// THE PLUGINS PAGE, MATCHED TO THE REFERENCE APP (owner, 2026-12-09: "match the reference app"): Will install, the homepage and
// GitHub links, Installed grouped (filter, favourites on top, "Not used recently", Disabled folded), the Errors tab, a
// marketplace's Update updating its plugins and saying which it left, displayName, the folder's suggestions pinned in
// Discover, context cost, last updated, the stale-marketplace warning, installed plugins marked in Discover, the empty
// Discover, and the questions asked first: adding a marketplace, removing one, and uninstalling (keep the data folder or
// not). Real Chromium; no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { screensDir } from "./shots.mjs";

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
  const ui = read("public/coder-plugins.js");
  const panel = ui.slice(ui.indexOf("THE PLUGINS PAGE's PIECES"), ui.indexOf("THE SKILLS PAGE"));
  assert.ok(panel.length > 1000);
  assert.doesNotMatch(panel, /Claude|Anthropic|\.claude\b/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)
const DAY = 24 * 60 * 60 * 1000;

async function openPanel(browser, { dark = false, state }) {
  const ORIGIN = "https://gofarther.test", PUB = new URL("../public/", import.meta.url).pathname;
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at: Date.now() };
  const calls = [];
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: dark ? "dark" : "light" });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      let body = {};
      if (u.pathname.startsWith("/api/coder/plugins") && m !== "GET") { calls.push([m, u.pathname + u.search, route.request().postData() || ""]); body = state.answer(m, u.pathname + u.search); }
      else if (u.pathname === "/api/coder/plugins") body = { ok: true, trustWarning: MK.TRUST_WARNING, installed: state.installed, catalog: state.catalog, marketplaces: state.markets };
      else if (u.pathname === "/api/coder/github") body = { connected: true, login: "ana" };
      else if (u.pathname === "/api/coder/projects") body = { projects: [proj] };
      else if (u.pathname === "/api/coder/projects/a" && m === "GET") body = { project: proj, events: [], queue: [] };
      else if (/\/state$/.test(u.pathname)) body = { running: false, events: [], next: 0, project: proj };
      else if (u.pathname === "/api/coder/settings") body = { prefs: {} };
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#cdIn", { timeout: 15000 });
  return { page, errors, calls, ctx };
}

function fixture() {
  const now = Date.now();
  const base = { installed: true, category: "", hooks: [], agents: [], commands: [], connectors: [] };
  return {
    installed: [
      { ...base, id: "deploy@acme", name: "deploy", displayName: "Acme Deploy", marketplace: "acme", version: "2.1.0", enabled: true, description: "Ship and roll back the app.", contents: "", skills: ["ship"], commands: ["rollback"], tokens: 85, updatedAt: now - 3 * DAY, homepage: "https://acme.dev/deploy", repository: "https://github.com/acme/deploy", localServers: ["deploy-api"] },
      { ...base, id: "notes@acme", name: "notes", marketplace: "acme", version: "1.0.0", enabled: true, favorite: true, description: "Release notes from merged work.", contents: "", skills: ["notes"], tokens: 40, at: now - 20 * DAY },
      { ...base, id: "lint@acme", name: "lint", marketplace: "acme", version: "0.3.0", enabled: true, description: "Lint fixes.", contents: "", skills: ["fix"], tokens: 22, lastUsed: now - 60 * DAY, hooksLeftOut: "lint@other" },
      { ...base, id: "code-review", name: "code-review", enabled: false, description: "A careful review of the chat's changes.", category: "Quality", contents: "", skills: ["review-changes"], tokens: 31 },
    ],
    catalog: [{ name: "frontend", description: "Build and check web pages.", category: "Web", contents: "1 skill", skills: ["build-page"], commands: [], agents: [], hooks: [], connectors: [], installed: false, tokens: 30 },
      { name: "code-review", description: "A careful review.", category: "Quality", contents: "1 skill", skills: ["review-changes"], commands: ["pre-push"], agents: ["code-reviewer"], hooks: [], connectors: [], installed: true, tokens: 60 }],
    markets: [{ name: "acme", owner: "Acme", tier: "third-party", autoUpdate: false, lastUpdated: now - 10 * DAY, refreshError: "The marketplace file could not be downloaded (HTTP 503).", refreshFailedAt: now, source: { kind: "github", repo: "acme/tools", ref: "" }, plugins: [
      { name: "deploy", displayName: "Acme Deploy", description: "Ship and roll back the app.", installed: true, inMarket: true, repo: "acme/tools" },
      { name: "kit", displayName: "Acme Kit", description: "Commands and an agent for shipping.", version: "1.2.0", lastUpdated: "2026-12-01", homepage: "https://acme.dev/kit", inMarket: true, repo: "acme/tools", declared: { commands: ["ship", "undo"], agents: ["reviewer"], lspServers: ["ts"] }, installed: false },
      { name: "inside", description: "A plugin in the marketplace's own folder.", inMarket: true, repo: "acme/tools", installed: false },
      { name: "remote", description: "A plugin downloaded from elsewhere.", inMarket: false, installed: false },
    ] }],
    answer(m, p) {
      if (p === "/api/coder/plugins/marketplaces/acme/refresh") return { ok: true, updated: ["deploy@acme"], same: ["notes@acme"], left: [{ id: "lint@acme", reason: "lint is no longer listed in acme." }] };
      if (m === "DELETE" && p.startsWith("/api/coder/plugins/marketplaces/")) return { ok: true, removed: ["deploy@acme", "notes@acme", "lint@acme"] };
      if (m === "DELETE") return { ok: true, keptData: /data=keep/.test(p) };
      if (p.endsWith("/favorite")) return { ok: true, favorite: true };
      if (p === "/api/coder/plugins/marketplaces") return { ok: true, marketplace: { name: "gofarther", plugins: [{}, {}] } };
      return { ok: true };
    },
  };
}

test("PP6 page: Installed grouped, Discover with Will install and links, Errors, and the questions asked first (light and dark)", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of [false, true]) {
      const state = fixture();
      const { page, errors, calls, ctx } = await openPanel(browser, { dark, state });
      const tag = dark ? "dark" : "light";
      await page.evaluate(() => window.CoderPluginsUI.pluginsPanel({ suggested: ["kit@acme"] }));
      await page.waitForSelector('[data-pp-row="deploy@acme"]');
      // INSTALLED: the favourite on top, then the rest, "Not used recently", and Disabled folded at the bottom.
      const order = await page.$$eval(".cpx-panel .cpx-prow", (r) => r.map((x) => x.dataset.ppRow));
      assert.deepEqual(order, ["notes@acme", "deploy@acme", "lint@acme"], "the switched-off plugin is folded away");
      assert.deepEqual(await page.$$eval(".cpx-panel .cpx-grp", (g) => g.map((x) => x.textContent.replace(/\s+/g, " ").trim())), ["Favourites 1", "Installed 1", "Not used recently 1", "▸ Disabled 1"]);
      const deploy = await page.textContent('[data-pp-row="deploy@acme"]');
      assert.match(deploy, /^.*Acme Deploy/, "displayName shown");
      assert.match(deploy, /Version 2\.1\.0 · Last updated/);
      assert.match(deploy, /About 85 tokens of context in every chat/);
      assert.equal(await page.getAttribute('[data-pp-row="deploy@acme"] [data-pp-link="home"]', "href"), "https://acme.dev/deploy");
      assert.equal(await page.getAttribute('[data-pp-row="deploy@acme"] [data-pp-link="github"]', "href"), "https://github.com/acme/deploy");
      assert.equal(await page.textContent('[data-pp-row="deploy@acme"] [data-pp-link="home"]'), "Open homepage");
      assert.equal(await page.textContent('[data-pp-row="deploy@acme"] [data-pp-link="github"]'), "View on GitHub");
      await page.click('[data-pp="fold"]');
      await page.waitForSelector('[data-pp-row="code-review"]');
      if (!dark) await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-installed-" + tag + ".png") });
      // Filter by name or description.
      await page.fill(".cpx-panel .cpx-q", "release");
      assert.deepEqual(await page.$$eval(".cpx-panel .cpx-prow", (r) => r.map((x) => x.dataset.ppRow)), ["notes@acme"]);
      await page.fill(".cpx-panel .cpx-q", "");
      // A favourite is set by its star.
      await page.click('[data-pp="fav"][data-pp-name="deploy@acme"]');
      await page.waitForFunction(() => /deploy@acme is pinned on top/.test(((document.querySelector(".cpx-panel") || {}).textContent || "")));
      // DISCOVER: the suggestion pinned on top, installed ones marked, Will install in its three forms, the stale warning.
      await page.click('[data-pp-tab="catalog"]');
      await page.waitForSelector('[data-pp-row="kit@acme"]');
      const disc = await page.$$eval(".cpx-panel .cpx-prow", (r) => r.map((x) => x.dataset.ppRow));
      assert.deepEqual(disc, ["kit@acme", "frontend", "code-review", "deploy@acme", "inside@acme", "remote@acme"]);
      assert.match(await page.textContent('[data-pp-row="kit@acme"]'), /Acme Kit[\s\S]*Suggested for this directory[\s\S]*last updated Dec 1, 2026[\s\S]*Will install: 2 commands: ship, undo · 1 agent: reviewer · 1 LSP server: ts/);
      assert.match(await page.textContent('[data-pp-row="inside@acme"]'), /Will install: Components will be discovered at installation/);
      assert.match(await page.textContent('[data-pp-row="remote@acme"]'), /Will install: Component summary not available for remote plugin/);
      assert.match(await page.textContent('[data-pp-row="frontend"]'), /Will install: 1 skill: build-page[\s\S]*About 30 tokens/);
      assert.equal(await page.textContent('[data-pp-row="code-review"] .cpx-on'), "Installed");
      assert.equal(await page.textContent('[data-pp-row="deploy@acme"] .cpx-on'), "Installed");
      assert.equal(await page.getAttribute('[data-pp-row="kit@acme"] [data-pp-link="github"]', "href"), "https://github.com/acme/tools");
      assert.match(await page.textContent(".cpx-panel .cpx-stale"), /Couldn’t refresh acme: The marketplace file could not be downloaded \(HTTP 503\)\. Showing its last saved list, from/);
      await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-discover-" + tag + ".png") });
      // The install view shows the same Will install.
      await page.click('[data-pp="mk-install"][data-pp-name="kit"]');
      await page.waitForSelector(".cpx-trust .cpx-will");
      assert.match(await page.textContent(".cpx-trust .cpx-will"), /2 commands: ship, undo/);
      await page.click('[data-pp="trust-no"]');
      // ERRORS: each problem with a line on what to do.
      await page.click('[data-pp-tab="errors"]');
      await page.waitForSelector(".cpx-errs");
      const errs = await page.textContent(".cpx-errs");
      // (A connector that runs on the computer works in a chat, which runs there: no error since 2026-12-22.)
      assert.doesNotMatch(errs, /deploy-api/);
      assert.match(errs, /lint@acme[\s\S]*Its hooks were not run: lint@other has the same name[\s\S]*Turn lint@other off/);
      assert.match(errs, /acme[\s\S]*could not be refreshed[\s\S]*Check its address/);
      assert.equal(await page.textContent('[data-pp-tab="errors"]'), "Errors 2");
      if (!dark) await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-errors-" + tag + ".png") });
      // MARKETPLACES: Update updates its plugins and says which it left.
      await page.click('[data-pp-tab="markets"]');
      await page.click('[data-pp="mk-refresh"][data-pp-name="acme"]');
      await page.waitForFunction(() => /Left for you: lint@acme \(lint is no longer listed in acme\.\)/.test(((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || "")));
      assert.match(await page.textContent(".cpx-panel .cpx-note"), /Updated the marketplace acme\. Updated deploy@acme\. Already up to date: notes@acme\./);
      // Adding asks first.
      await page.fill(".cpx-mkadd .cpx-in", "acme/more");
      await page.click(".cpx-mkadd button");
      await page.waitForSelector('[data-pp-ask="mk-add"]');
      assert.match(await page.textContent('[data-pp-ask="mk-add"]'), /Plugins can run code on your computer, with access to your files and shell/);
      assert.equal(await page.textContent('[data-pp-ask="mk-add"] [data-pp="ask-yes"]'), "Trust marketplace and continue");
      await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-add-" + tag + ".png") });
      assert.ok(!calls.some((c) => c[1] === "/api/coder/plugins/marketplaces"), "nothing added before the answer");
      await page.click('[data-pp="ask-no"]');
      // Removing a marketplace asks first and lists what it uninstalls.
      await page.click('[data-pp="mk-remove"][data-pp-name="acme"]');
      await page.waitForSelector('[data-pp-ask="mk-remove"]');
      const rm = await page.textContent('[data-pp-ask="mk-remove"]');
      assert.match(rm, /This uninstalls 3 plugins installed from it:[\s\S]*deploy@acme[\s\S]*notes@acme[\s\S]*lint@acme[\s\S]*Their data, options and secrets are deleted too\./);
      if (!dark) await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-remove-market-" + tag + ".png") });
      await page.click('[data-pp="ask-yes"]');
      await page.waitForFunction(() => /Removed the marketplace acme and uninstalled/.test(((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || "")));
      // Uninstalling a marketplace plugin asks about its data folder; Keep data keeps it.
      await page.click('[data-pp-tab="installed"]');
      await page.click('[data-pp="remove"][data-pp-name="deploy@acme"]');
      await page.waitForSelector('[data-pp-ask="uninstall"]');
      assert.match(await page.textContent('[data-pp-ask="uninstall"]'), /Also delete its data folder\?/);
      if (!dark) await page.locator(".cpx-panel").screenshot({ path: path.join(SHOTS, "plugins-page-1209-uninstall-" + tag + ".png") });
      await page.click('[data-pp="ask-keep"]');
      await page.waitForFunction(() => /deploy@acme is removed\. Its data folder is kept\./.test(((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || "")));
      assert.ok(calls.some((c) => c[0] === "DELETE" && c[1] === "/api/coder/plugins/deploy%40acme?data=keep"));
      await page.click('[data-pp="remove"][data-pp-name="notes@acme"]');
      await page.click('[data-pp="ask-yes"]');
      await page.waitForFunction(() => /notes@acme is removed\. Its data folder is deleted\./.test(((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || "")));
      assert.ok(calls.some((c) => c[0] === "DELETE" && c[1] === "/api/coder/plugins/notes%40acme"));
      // EMPTY DISCOVER: "No plugins yet" and our own marketplace offered (asked first, as any add).
      state.catalog = []; state.markets = [];
      await page.click(".cd-page-back").catch(() => {});
      await page.evaluate(() => { document.querySelectorAll(".cpx-modal").forEach((x) => x.remove()); return window.CoderPluginsUI.pluginsPanel(); });
      await page.click('[data-pp-tab="catalog"]');
      await page.waitForSelector('[data-pp="add-official"]');
      assert.match(await page.textContent(".cpx-panel .cpx-empty-box"), /No plugins yet\.[\s\S]*Add the Go Farther marketplace/);
      await page.click('[data-pp="add-official"]');
      await page.click('[data-pp="ask-yes"]');
      await page.waitForFunction(() => /Added the marketplace/.test(((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || "")));
      assert.deepEqual(JSON.parse(calls.find((c) => c[1] === "/api/coder/plugins/marketplaces")[2]), { source: "https://gofarther.test/plugins/marketplace.json" });
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});
