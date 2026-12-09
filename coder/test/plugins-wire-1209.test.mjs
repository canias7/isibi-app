// THE PLUGINS PAGE ON THIS COMPUTER (2026-12-09): in the desktop app, the Plugins page's Installed, Discover, Marketplaces and
// Errors tabs, its questions (trust, remove marketplace, keep data), favourites and switches use the desktop bridge
// (container/local-plugin-install.mjs), not the Worker; the account's plugins still come from the Worker. /plugin install and
// /plugin validate run there. A chat's use of a plugin's skills, commands, helpers and connectors is recorded as its lastUsed,
// so "Not used recently" works, and the open folder's suggested plugins are pinned in Discover. Real Chromium; no paid call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";

const I = await import("../container/local-plugin-install.mjs");
const LP = await import("../container/local-plugins.mjs");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const put = (f, j) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, typeof j === "string" ? j : JSON.stringify(j)); };
const DAY = 24 * 60 * 60 * 1000;

test("W1 on this computer: install lists what a plugin holds; favourite, lastUsed, keep data and the folder's suggestions", async () => {
  const d = mkdtempSync(join(tmpdir(), "pw-")), home = join(d, "home");
  try {
    const mk = join(d, "mk");
    put(join(mk, ".coder-plugin", "marketplace.json"), { name: "acme", plugins: [{ name: "kit", source: "./kit", description: "Kit." }] });
    put(join(mk, "kit", ".coder-plugin", "plugin.json"), { name: "kit", displayName: "Acme Kit", description: "Ship things." });
    put(join(mk, "kit", "skills", "ship", "SKILL.md"), "---\nname: ship\ndescription: s\n---\nbody");
    put(join(mk, "kit", "commands", "undo.md"), "undo");
    const L = I.makeLocalPlugins({ home });
    assert.equal((await L.addMarketplace(mk)).ok, true);
    assert.equal((await L.installPlugin("kit@acme")).ok, true);
    let p = L.listInstalled()[0];
    assert.equal(p.name, "kit"); assert.equal(p.marketplace, "acme"); assert.equal(p.displayName, "Acme Kit");
    assert.deepEqual(p.skills, ["ship"]); assert.deepEqual(p.commands, ["undo"]); assert.equal(p.favorite, false); assert.equal(p.lastUsed, undefined);
    assert.deepEqual(L.setFavorite("kit@acme", true), { ok: true, favorite: true });
    assert.match(L.setFavorite("nope@acme", true).error, /not installed/);
    assert.equal(I.notePluginUsed(home, ["kit@acme", "notes@synced", "bad id"], 1234), true);
    p = L.listInstalled()[0];
    assert.equal(p.favorite, true); assert.equal(p.lastUsed, 1234);
    assert.deepEqual(L.lastUsed(), { "kit@acme": 1234, "notes@synced": 1234 });
    // Keep data: the data folder stays; otherwise it goes.
    const data = join(home, ".coder", "plugins", "data", "kit-acme");
    mkdirSync(data, { recursive: true });
    assert.deepEqual(L.removePlugin("kit@acme", { keepData: true }), { ok: true, keptData: true });
    assert.ok(existsSync(data));
    assert.equal(L.listInstalled().length, 0);
    assert.equal(L.lastUsed()["kit@acme"], undefined, "its lastUsed goes with it");
    await L.installPlugin("kit@acme");
    L.removePlugin("kit@acme");
    assert.ok(!existsSync(data));
    // The folder's suggested plugins.
    const proj = join(d, "proj");
    put(join(proj, ".coder", "settings.json"), { enabledPlugins: { "kit@acme": true, "off@acme": false } });
    put(join(proj, ".coder", "settings.local.json"), { enabledPlugins: { "lint@acme": true } });
    assert.deepEqual((await L.projectMarketplaces(proj)).suggested, ["kit@acme", "lint@acme"]);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("W2 a chat's tool calls name the plugins they use: skills, commands, helpers and connectors", () => {
  assert.deepEqual(LP.pluginRefsOfCall({ name: "skill", args: { skill: "/kit:ship" } }), { names: ["kit"], tools: [] });
  assert.deepEqual(LP.pluginRefsOfCall({ name: "agent", args: { subagent_type: "Kit:reviewer" } }), { names: ["kit"], tools: [] });
  assert.deepEqual(LP.pluginRefsOfCall({ name: "mcp__plugin_my-kit_docs__search", args: {} }), { names: [], tools: ["mcp__plugin_my-kit_docs__search"] });
  assert.deepEqual(LP.pluginRefsOfCall({ name: "skill", args: { skill: "review" } }), { names: [], tools: [] });
  const loaded = [{ id: "kit@acme", plugin: "kit" }, { id: "my-kit@acme", plugin: "my-kit" }, { id: "notes@synced", plugin: "notes" }, { id: "lint@acme", plugin: "lint" }];
  assert.deepEqual(LP.pluginIdsUsed([{ names: ["kit", "notes"], tools: [] }, { names: [], tools: ["mcp__plugin_my-kit_docs__search"] }], loaded).sort(), ["kit@acme", "my-kit@acme", "notes@synced"]);
  const got = [];
  LP.setPluginUseNoter((r) => got.push(r));
  LP.notePluginCalls([{ name: "bash", args: {} }]);
  assert.equal(got.length, 0, "nothing for a call that uses no plugin");
  LP.notePluginCalls([{ name: "skill", args: { skill: "kit:ship" } }, { name: "bash", args: {} }]);
  assert.deepEqual(got, [[{ names: ["kit"], tools: [] }]]);
  LP.setPluginUseNoter(() => { throw new Error("x"); });
  LP.notePluginCalls([{ name: "skill", args: { skill: "kit:ship" } }]);
  LP.setPluginUseNoter(null);
  // Wired in: the agent loop hands each answer's calls over, and the runner writes lastUsed.
  assert.match(read("container/coder-agent.mjs"), /notePluginCalls\(calls\);/);
  assert.match(read("container/coder-local.mjs"), /setPluginUseNoter\(\(refs\) => notePluginUsed\(realHome, pluginIdsUsed\(refs, \[\.\.\.plugins\.plugins, \.\.\.synced\.plugins\]\)\)\)/);
  assert.match(read("desktop/preload.js"), /pluginFavorite: \(id, on\)/);
  assert.match(read("desktop/main.js"), /local:pluginFavorite/);
  assert.match(read("desktop/main.js"), /keepData: !!o\.keepData/);
});

test("W3 no reference app's name in the page's new text", () => {
  const src = read("public/coder-plugins.js").replace(/anthropics\/claude-plugins-official/g, "").replace(/.*~\/\.claude\/skills on their computer.*\n/, "");
  assert.doesNotMatch(src, /Claude|Anthropic|\.claude\b/);
  const cmd = read("public/coder.js").match(/\/\/ \(\/plugin \(\/plugins\)[\s\S]{0,900}?return true;\n    \}/)[0];
  assert.doesNotMatch(cmd, /Claude|Anthropic|\.claude\b/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = new URL("../../docs/screens/", import.meta.url).pathname;

async function openPage(browser, state) {
  const ORIGIN = "https://gofarther.test", PUB = new URL("../public/", import.meta.url).pathname;
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at: Date.now() };
  const worker = [];
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // THE DESKTOP BRIDGE, STUBBED: only the plugin functions answer; each call is kept in window.__br.
  await page.exposeFunction("__bridge", (name, args) => state.bridge(name, args));
  await page.addInitScript(() => {
    window.__br = [];
    const fns = ["plugins", "pluginMarketAdd", "pluginMarketRefresh", "pluginMarketRemove", "pluginProjectMarkets", "pluginInstall", "pluginUpdate", "pluginRemove", "pluginEnable", "pluginFavorite", "pluginPrune", "pluginValidate"];
    const local = {};
    for (const f of fns) local[f] = async (...a) => { window.__br.push([f, ...a]); return window.__bridge(f, a); };
    window.gofartherDesktop = { local };
  });
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      let body = {};
      if (u.pathname.startsWith("/api/coder/plugins") && m !== "GET") worker.push([m, u.pathname]);
      else if (u.pathname === "/api/coder/plugins") body = { ok: true, trustWarning: "Make sure you trust a plugin before installing it.", installed: state.account, catalog: [], marketplaces: [{ name: "cloud-only", plugins: [] }] };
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
  return { page, errors, worker, ctx };
}

function computer() {
  const now = Date.now();
  const s = {
    installed: [
      { id: "deploy@acme", name: "deploy", marketplace: "acme", displayName: "Acme Deploy", description: "Ship and roll back the app.", skills: ["ship"], commands: ["rollback"], agents: [], version: "2.1.0", enabled: true, favorite: false, lastUsed: now - 2 * DAY },
      { id: "lint@acme", name: "lint", marketplace: "acme", description: "Lint fixes.", skills: ["fix"], commands: [], agents: [], version: "0.3.0", enabled: true, favorite: false, lastUsed: now - 60 * DAY },
      { id: "old@look-alike-plugins", name: "old", marketplace: "look-alike-plugins", description: "From a stopped marketplace.", skills: [], commands: [], agents: [], version: "1", enabled: true, stopped: true },
    ],
    markets: [{ name: "acme", label: "acme/tools", source: { source: "github", repo: "acme/tools" }, lastUpdated: new Date(now - 5 * DAY).toISOString(), plugins: [{ name: "deploy", description: "Ship.", version: "2.1.0" }, { name: "lint", description: "Lint fixes.", version: "0.3.0" }, { name: "kit", description: "Commands and an agent for shipping.", version: "1.2.0" }, { name: "docs", description: "Docs helper.", version: "1.0.0" }] }],
    account: [{ id: "notes", name: "notes", description: "Release notes from merged work.", skills: ["notes"], commands: [], agents: [], hooks: [], connectors: [], enabled: true, lastUsed: now - 90 * DAY }],
    bridge(name, a) {
      if (name === "plugins") return { marketplaces: s.markets, installed: s.installed, lastUsed: { "notes@synced": now - 1 * DAY } };
      if (name === "pluginProjectMarkets") return { added: [], errors: [], suggested: ["docs@acme"] };
      if (name === "pluginInstall") { s.installed.push({ id: a[0], name: a[0].split("@")[0], marketplace: "acme", description: "", skills: [], commands: [], agents: [], version: "1.2.0", enabled: true }); return { ok: true, id: a[0], version: "1.2.0", autoInstalled: ["base@acme"], warnings: [] }; }
      if (name === "pluginFavorite") { const p = s.installed.find((x) => x.id === a[0]); p.favorite = a[1]; return { ok: true, favorite: a[1] }; }
      if (name === "pluginEnable") { s.installed.find((x) => x.id === a[0]).enabled = a[1]; return { ok: true }; }
      if (name === "pluginRemove") { s.installed = s.installed.filter((x) => x.id !== a[0]); return { ok: true, keptData: !!(a[1] && a[1].keepData) }; }
      if (name === "pluginMarketRefresh") return { ok: true, name: a[0], plugins: [] };
      if (name === "pluginUpdate") return a[0] === "lint@acme" ? { error: "Plugin \"lint\" was removed from acme; remove it here too" } : { ok: true, id: a[0], version: "2.2.0", from: "2.1.0" };
      if (name === "pluginMarketRemove") { s.markets = []; s.installed = s.installed.filter((x) => x.marketplace !== a[0]); return { ok: true }; }
      if (name === "pluginMarketAdd") return { ok: true, name: "tools", plugins: ["a", "b"] };
      if (name === "pluginValidate") return { kind: "marketplace", errors: [{ path: "plugins[1].source", message: "An entry path must start with ./" }], warnings: [{ path: "metadata.description", message: "No description" }] };
      return null;
    },
  };
  return s;
}

test("W4 page in the desktop app: every tab and question uses this computer; /plugin install and /plugin validate", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const state = computer();
    const { page, errors, worker, ctx } = await openPage(browser, state);
    const br = () => page.evaluate(() => window.__br.map((x) => x[0] + "(" + x.slice(1).map((y) => JSON.stringify(y)).join(",") + ")"));
    // /plugin opens the page; a local chat's folder would pass in its suggestions: here, given directly.
    await page.evaluate(() => window.CoderPluginsUI.pluginsPanel({ folder: "/home/ana/app" }));
    await page.waitForSelector('[data-pp-row="deploy@acme"]');
    assert.ok((await br()).includes('pluginProjectMarkets("/home/ana/app")'));
    // INSTALLED: this computer's plugins and the account's; lint (60 days) is "Not used recently"; notes was used here a day ago as notes@synced.
    assert.deepEqual(await page.$$eval(".cpx-panel .cpx-grp", (g) => g.map((x) => x.textContent.replace(/\s+/g, " ").trim())), ["Installed 3", "Not used recently 1"]);
    assert.deepEqual(await page.$$eval('[data-pp-grp="old"] + ul .cpx-prow', (r) => r.map((x) => x.dataset.ppRow)), ["lint@acme"]);
    assert.match(await page.textContent('[data-pp-row="deploy@acme"]'), /Acme Deploy[\s\S]*deploy@acme: 2 skills[\s\S]*Version 2\.1\.0/);
    assert.equal(await page.$('[data-pp-row="deploy@acme"] [data-pp-here]'), null, "no account-sync switch on this computer's own plugin");
    await page.locator(".cpx-panel").screenshot({ path: join(SHOTS, "plugins-wire-1209-installed.png") });
    // Favourite and the on switch go to the bridge.
    await page.click('[data-pp-row="deploy@acme"] [data-pp="fav"]');
    await page.waitForSelector('[data-pp-grp="fav"]');
    await page.click('[data-pp-row="deploy@acme"] .cx-switch');
    await page.waitForFunction(() => /is off/.test((document.querySelector(".cpx-note") || {}).textContent || ""));
    // Uninstall asks about the data folder; Keep data keeps it.
    await page.click('[data-pp-row="lint@acme"] [data-pp="remove"]');
    await page.click('[data-pp="ask-keep"]');
    await page.waitForFunction(() => /lint@acme is removed\. Its data folder is kept\./.test(((document.querySelector(".cpx-note") || {}).textContent || "")));
    let calls = await br();
    for (const c of ['pluginFavorite("deploy@acme",true)', 'pluginEnable("deploy@acme",false)', 'pluginRemove("lint@acme",{"keepData":true})']) assert.ok(calls.includes(c), c);
    // ERRORS: the plugin of a stopped marketplace.
    await page.click('[data-pp-tab="errors"]');
    assert.match(await page.textContent(".cpx-errs"), /old@look-alike-plugins[\s\S]*Not loaded: its marketplace look-alike-plugins is stopped/);
    // DISCOVER: the folder's suggestion pinned on top; Install asks for trust, then installs here.
    await page.click('[data-pp-tab="catalog"]');
    const rows = await page.$$eval(".cpx-panel .cpx-prow", (r) => r.map((x) => x.dataset.ppRow));
    assert.equal(rows[0], "docs@acme");
    assert.match(await page.textContent('[data-pp-row="docs@acme"]'), /Suggested for this directory/);
    await page.click('[data-pp-row="kit@acme"] [data-pp="mk-install"]');
    await page.click('[data-pp="trust-yes"]');
    await page.waitForFunction(() => /kit@acme is installed on this computer[\s\S]*Also installed for it: base@acme/.test(((document.querySelector(".cpx-note") || {}).textContent || "")));
    // MARKETPLACES: this computer's only (not the Worker's); no auto-update switch; Update refreshes and updates its plugins.
    await page.click('[data-pp-tab="markets"]');
    assert.deepEqual(await page.$$eval("[data-pp-mkbox]", (b) => b.map((x) => x.dataset.ppMkbox)), ["acme"]);
    assert.equal(await page.$("[data-pp-auto]"), null);
    await page.click('[data-pp="mk-refresh"][data-pp-name="acme"]');
    await page.waitForFunction(() => /Updated the marketplace acme\. Updated deploy@acme/.test(((document.querySelector(".cpx-note") || {}).textContent || "")));
    // Add asks first, then adds here.
    await page.fill('[data-pp-mkform] input', 'acme/more-tools');
    await page.click('[data-pp-mkform] button[type="submit"]');
    await page.click('[data-pp="ask-yes"]');
    await page.waitForFunction(() => /Added the marketplace tools \(2 plugins\)/.test(((document.querySelector(".cpx-note") || {}).textContent || "")));
    // Remove lists what it uninstalls.
    await page.click('[data-pp="mk-remove"][data-pp-name="acme"]');
    assert.match(await page.textContent('[data-pp-ask="mk-remove"]'), /deploy@acme/);
    await page.click('[data-pp="ask-yes"]');
    await page.waitForFunction(() => /Removed the marketplace acme and uninstalled/.test(((document.querySelector(".cpx-note") || {}).textContent || "")));
    calls = await br();
    for (const c of ['pluginInstall("kit@acme")', 'pluginMarketRefresh("acme")', 'pluginUpdate("deploy@acme")', 'pluginMarketAdd("acme/more-tools")', 'pluginMarketRemove("acme")']) assert.ok(calls.includes(c), c);
    assert.deepEqual(worker, [], "nothing changed through the Worker");
    await page.click('.cpx-panel [data-pp="done"], .cpx-panel .cd-sure-x, .cpx-panel [aria-label="Close"]').catch(() => page.keyboard.press("Escape"));
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => document.querySelectorAll(".cpx-panel").forEach((x) => (x.closest(".cd-sure-back, .cd-modal, .cd-sure") || x).remove()));
    // /plugin validate <folder>, typed in the message box.
    state.markets = [{ name: "acme", label: "acme/tools", source: {}, plugins: [{ name: "kit", description: "Kit.", version: "1" }] }];
    await page.fill("#cdIn", "/plugin validate /home/ana/mk");
    await page.press("#cdIn", "Enter");
    await page.waitForSelector("[data-pp-val]");
    assert.match(await page.textContent("[data-pp-val]"), /Validate \/home\/ana\/mk[\s\S]*1 error[\s\S]*plugins\[1\]\.source An entry path must start with \.\/[\s\S]*1 warning/);
    assert.ok((await br()).includes('pluginValidate("/home/ana/mk")'));
    await page.locator(".cpx-panel").last().screenshot({ path: join(SHOTS, "plugins-wire-1209-validate.png") });
    await page.evaluate(() => document.querySelectorAll(".cpx-panel").forEach((x) => (x.closest(".cd-sure-back, .cd-modal, .cd-sure") || x).remove()));
    // /plugin install kit@acme: straight to the trust question.
    await page.fill("#cdIn", "/plugin install kit@acme");
    await page.press("#cdIn", "Enter");
    await page.waitForSelector('.cpx-panel [data-pp="trust-yes"]');
    assert.match(await page.textContent(".cpx-trust"), /kit@acme/);
    await page.evaluate(() => document.querySelectorAll(".cpx-panel").forEach((x) => (x.closest(".cd-sure-back, .cd-modal, .cd-sure") || x).remove()));
    // /plugin install with a git address asks to add it as a marketplace.
    await page.fill("#cdIn", "/plugin install https://git.example.com/team/plugins.git");
    await page.press("#cdIn", "Enter");
    await page.waitForSelector('.cpx-panel [data-pp-ask="mk-add"]');
    assert.match(await page.textContent('[data-pp-ask="mk-add"]'), /https:\/\/git\.example\.com\/team\/plugins\.git[\s\S]*Trust marketplace and continue/);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
