// CODER'S OWN PLUGIN MARKETPLACE (owner, 2026-12-09): no code addresses the old default marketplace; the Worker serves
// ours at /plugins/marketplace.json and the Plugins page adds it from the page's own origin.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serveMarketplace, MARKETPLACE_PATH, MARKETPLACE_NAME, MARKETPLACE } from "../src/gofarther-marketplace.mjs";
import { parseSource } from "../src/coder-marketplace.mjs";
import * as I from "../container/local-plugin-install.mjs";
import * as MK from "../src/coder-marketplace.mjs";
import { createRequire } from "node:module";
import { screensDir } from "./shots.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OLD = ["anthropics", "claude-plugins-official"].join("/");

function codeFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "test" || e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...codeFiles(p));
    else if (/\.(m?js|css|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

test("OM1 no page, Worker, runner or desktop code names the old default marketplace's address", () => {
  const hits = codeFiles(ROOT).filter((f) => fs.readFileSync(f, "utf8").includes(OLD));
  assert.deepEqual(hits.map((f) => path.relative(ROOT, f)), []);
});

test("OM2 our marketplace: named gofarther, owned by Go Farther, a real plugin list", () => {
  assert.equal(MARKETPLACE.name, MARKETPLACE_NAME);
  assert.equal(MARKETPLACE.owner.name, "Go Farther");
  assert.ok(Array.isArray(MARKETPLACE.plugins) && MARKETPLACE.plugins.length > 0);
  // (No relative sources: a marketplace added by URL can't use one.)
  assert.ok(MARKETPLACE.plugins.every((p) => p.name && typeof p.source === "object"));
  assert.equal(I.marketplaceNameError(MARKETPLACE_NAME, { source: "url", url: "https://gofarther.dev" + MARKETPLACE_PATH }), null);
});

/** Taken out on 2026-12-27: the licence doesn't allow it or none was found, it only makes sense in another app, Coder can't
 *  run it, or it was in the list twice. One may come back only after its licence has been read again. */
const TAKEN_OUT = ("agent-sdk-dev azure-sql-developer browser-use champion-kit circleback claude-code-setup claude-md-management claude-security clay "
  + "cwc-makers dash0 discord fakechat figma imessage langfuse-observability learn-with-coursera legalzoom logrocket mcp-tunnels mergify pigment "
  + "plugin-dev prisma project-artifact rc receipts remember semgrep sentry-cli servicenow-sdk session-report snowflake-cortex-code sonarqube "
  + "sonatype-guide telegram theme-examples unity vanguard-advisor-tools xcode zocks-advisor zyte-web-data").split(" ");

test("OM2b every plugin has our own short line and its maker's name; none names another assistant or claims a partnership", () => {
  const ps = MARKETPLACE.plugins, names = ps.map((p) => p.name);
  assert.equal(new Set(names).size, names.length, "a plugin is in the list twice");
  assert.equal(TAKEN_OUT.length, 42);
  assert.deepEqual(names.filter((n) => TAKEN_OUT.includes(n)), []);
  for (const p of ps) {
    assert.ok(p.description && p.description.length <= 110, p.name + ": a short line");
    assert.ok(p.author && p.author.name, p.name + ": its maker's name");
    const shown = [p.displayName || p.name, p.description].join(" ");
    assert.doesNotMatch(shown, /claude|cowork/i, p.name);
    assert.doesNotMatch(shown, /partner|official|certified|endorsed|in collaboration/i, p.name);
    assert.match(String(p.source.sha), /^[0-9a-f]{40}$/, p.name + ": locked to one exact version");
    assert.notEqual(p.source.source, "command", p.name + ": Coder can't add one that starts with a command");
  }
});

test("OM3 the Worker serves it as JSON at /plugins/marketplace.json", async () => {
  const r = serveMarketplace(new Request("https://test.gofarther.dev" + MARKETPLACE_PATH));
  assert.match(r.headers.get("content-type"), /application\/json/);
  const j = await r.json();
  assert.equal(j.name, "gofarther");
  const w = fs.readFileSync(path.join(ROOT, "worker.js"), "utf8");
  assert.match(w, /url\.pathname === MARKETPLACE_PATH/);
});

test("OM4 the address is one Coder adds by URL, on the Worker and on a computer", () => {
  assert.deepEqual(parseSource("https://gofarther.dev/plugins/marketplace.json"), { kind: "url", url: "https://gofarther.dev/plugins/marketplace.json" });
  assert.equal(I.parseMarketplaceSource("https://jessica.gofarther.dev/plugins/marketplace.json").source, "url");
});

test("OM5 the Plugins page adds ours from its own origin, and keeps others' marketplaces", () => {
  const ui = fs.readFileSync(path.join(ROOT, "public/coder-plugins.js"), "utf8");
  assert.match(ui, /location\.origin[^\n]*'\/plugins\/marketplace\.json'/);
  assert.match(ui, /Add the Go Farther marketplace/);
  assert.doesNotMatch(ui, /claude-plugins-official/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("OM6 page: the Marketplaces tab lists ours, added from this copy's own address (screenshot)", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", PUB = path.join(ROOT, "public");
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {}, init: async () => {} };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const proj = { id: "a", title: "Chat a", repo: "ana/a", base: "main", branch: "coder/a", status: "idle", mode: "default", turn: 1, at: Date.now() };
  const ours = MARKETPLACE.plugins.slice(0, 6).map((p) => ({ name: p.name, description: p.description, inMarket: false, installed: false }));
  const markets = [{ name: "gofarther", owner: "Go Farther", tier: "third-party", autoUpdate: false, lastUpdated: Date.now(), source: { kind: "url", url: ORIGIN + MARKETPLACE_PATH }, plugins: ours }];
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) {
        let body = {};
        if (u.pathname === "/api/coder/plugins" && m === "GET") body = { ok: true, trustWarning: MK.TRUST_WARNING, installed: [], catalog: [], marketplaces: markets };
        else if (u.pathname === "/api/coder/github") body = { connected: true, login: "ana" };
        else if (u.pathname === "/api/coder/projects") body = { projects: [proj] };
        else if (u.pathname === "/api/coder/projects/a" && m === "GET") body = { project: proj, events: [], queue: [] };
        else if (/\/state$/.test(u.pathname)) body = { running: false, events: [], next: 0, project: proj };
        else if (u.pathname === "/api/coder/settings") body = { prefs: {} };
        return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
      }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdIn", { timeout: 15000 });
    await page.evaluate(() => window.CoderPluginsUI.pluginsPanel({ tab: "markets" }));
    await page.waitForFunction(() => /gofarther/.test(((document.querySelector(".cpx-panel") || {}).textContent || "")));
    const text = await page.textContent(".cpx-panel");
    assert.match(text, /\/plugins\/marketplace\.json/);
    // (The page's own words; the plugins' descriptions are their makers' data.)
    assert.doesNotMatch(ours.reduce((t, p) => t.split(p.description).join(""), text), /Claude|Anthropic/);
    await page.screenshot({ path: path.join(screensDir(), "own-market-1209.png") });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
