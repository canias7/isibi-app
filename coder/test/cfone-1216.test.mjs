// ONE CONNECTOR PER APP (owner, 2026-12-16: "One pls", then "One for every app, no need to have a bunch of them, check
// that"). The catalog keeps one entry per company: Cloudflare is its whole-API server only, and the extra parts and regions of
// Cloudinary, Plaid, Vanta, Pipeboard, Amplitude and Parallel went too. Discover shows no parts lists, the chat's Suggested
// connectors offers one per app, and a part someone added before keeps its company's logo. Pipeboard is the exception (owner,
// 2026-12-16): its four ad networks are four different connectors, each its own card with Pipeboard's logo (OA5, OA6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { CATALOG, suggestConnectors, connectorOut, logoOf, cardKeyOf } from "../src/coder-mcp.mjs";
import { PLUGIN_CATALOG } from "../src/coder-plugins.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("OA1 the catalog: one entry per company, no parts, Cloudflare only its whole-API server", () => {
  // No company twice, except Pipeboard's four different ad networks (owner, 2026-12-16), which are allowed explicitly.
  const cos = CATALOG.map((k) => k.company);
  const twice = cos.filter((c, i) => cos.indexOf(c) !== i);
  assert.deepEqual([...new Set(twice)], ["Pipeboard"], "no company twice but Pipeboard: " + twice.join(", "));
  assert.equal(cos.filter((c) => c === "Pipeboard").length, 4);
  assert.equal(CATALOG.length, 201);
  assert.ok(CATALOG.every((k) => !("part" in k) && !("main" in k)), "no part labels left");
  const cf = CATALOG.filter((k) => k.company === "Cloudflare" || /cloudflare\.com/.test(k.url));
  assert.deepEqual(cf.map((k) => [k.name, k.url, k.logo]), [["Cloudflare", "https://mcp.cloudflare.com/mcp", "cloudflare.svg"]]);
  assert.match(cf[0].about, /^Your whole Cloudflare account/);
  // The kept one of each company that had several.
  const kept = { Cloudinary: "https://asset-management.mcp.cloudinary.com/mcp", Plaid: "https://mcp.plaid.com/mcp", Vanta: "https://mcp.vanta.com/mcp", Amplitude: "https://mcp.amplitude.com/mcp", Parallel: "https://search-mcp.parallel.ai/mcp" };
  assert.deepEqual(CATALOG.filter((k) => k.company === "Pipeboard").map((k) => k.url), ["https://mcp.pipeboard.co/meta-ads-mcp", "https://google-ads.mcp.pipeboard.co/", "https://snap-ads.mcp.pipeboard.co/", "https://tiktok-ads.mcp.pipeboard.co/"]);
  for (const [co, url] of Object.entries(kept)) assert.deepEqual(CATALOG.filter((k) => k.company === co).map((k) => k.url), [url], co);
  for (const u of ["https://docs.mcp.cloudflare.com/mcp", "https://observability.mcp.cloudflare.com/mcp", "https://mcp.eu.vanta.com/mcp", "https://mcp.eu.amplitude.com/mcp", "https://video.mcp.cloudinary.com/mcp"]) assert.ok(!CATALOG.some((k) => k.url === u), u);
  // A built-in plugin names only catalog connectors (monitoring: Sentry and Cloudflare, no longer "Cloudflare Logs").
  for (const p of PLUGIN_CATALOG) for (const n of p.connectors || []) assert.ok(CATALOG.some((k) => k.name === n), p.name + ": " + n);
});

test("OA2 suggested connectors: one per app; 'cloudflare docs' offers just Cloudflare", () => {
  assert.deepEqual(suggestConnectors("cloudflare docs", []).catalog.map((k) => k.name), ["Cloudflare"]);
  assert.deepEqual(suggestConnectors("cloudflare", []).catalog.map((k) => k.name), ["Cloudflare"]);
  for (const q of ["cloudinary video", "vanta", "amplitude eu", "plaid dashboard", "parallel task"]) {
    const got = suggestConnectors(q, []).catalog;
    assert.equal(new Set(got.map((k) => CATALOG.find((x) => x.url === k.url).company)).size, got.length, q);
  }
  assert.equal(suggestConnectors("vanta", []).catalog.filter((k) => /vanta/i.test(k.name)).length, 1);
});

test("OA3 a part added before keeps its company's logo; an unknown address has none and nothing breaks", () => {
  const old = connectorOut({ id: "x", name: "Cloudflare Docs", url: "https://docs.mcp.cloudflare.com/mcp", tools: [] });
  assert.equal(old.logo, "cloudflare.svg");
  assert.equal(old.custom, true, "no longer a catalog entry");
  assert.equal(old.name, "Cloudflare Docs");
  assert.equal(logoOf("https://mcp.eu.vanta.com/mcp"), "vanta.png");
  assert.equal(logoOf("https://mcp.example.com/mcp"), "");
  assert.equal(logoOf("not a url"), "");
  assert.equal(connectorOut({ id: "y", name: "Mine", url: "https://mcp.example.com/mcp", tools: [] }).logo, undefined);
  assert.match(read("public/docs.html"), /Each company is one connector/);
  assert.match(read("public/docs.html"), /The one exception is Pipeboard, which has a connector for each of its four ad networks: Meta Ads, Google Ads, Snapchat Ads and TikTok Ads\./);
  assert.doesNotMatch(read("public/docs.html"), /A company with several servers/);
});

test("OA4 page in Chromium: Discover shows one Cloudflare card, no parts on any card, Connect adds it at once", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const ORIGIN = "https://gofarther.test", at = Date.now(), CF = ".mcx [data-cx='connect'][aria-label='Connect Cloudflare']";
    const posts = [];
    let conns = [];
    const api = (m, p, body) => {
      if (m === "POST") posts.push([p, body]);
      if (m === "POST" && p === "/api/coder/connectors") { const b = JSON.parse(body); const c = connectorOut({ id: "c" + posts.length, name: b.name, url: b.url, status: "ok", tools: [] }); conns = [...conns, c]; return { ok: true, connector: c }; }
      const project = { id: "c1", title: "Shop", repo: "", status: "done", where: "local", turn: 1, at };
      return { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { project, events: [], queue: [] },
        "GET /api/coder/connectors": { ok: true, connectors: conns, catalog: CATALOG, allOff: false }, "GET /api/coder/settings": { prefs: {} } }[m + " " + p] || {};
    };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname, route.request().postData())) });
      const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdSideNew", { timeout: 15000 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
    await page.waitForSelector(".mcx [data-cx-tab='discover']");
    await page.click(".mcx [data-cx-tab='discover']");
    await page.waitForSelector(CF);
    // One row per company, none with a parts count or a parts box.
    assert.equal(await page.locator(".mcx-row:not(.mcx-head)").count(), 201);
    assert.equal(await page.locator(".mcx-row:not(.mcx-head):has-text('Cloudflare')").count(), 1, "one Cloudflare card");
    assert.equal(await page.locator(".cx-nparts, [data-card], [data-act='card'], .cx-partbox").count(), 0, "no parts anywhere");
    assert.ok(!/\d+ parts/.test(await page.locator(".mcx").innerText()));
    // Search "cloudflare": the one card.
    await page.fill(".mcx .cx-search input", "cloudflare");
    await page.waitForFunction(() => document.querySelectorAll(".mcx-row:not(.mcx-head)").length < 5);
    assert.equal(await page.locator(".mcx-row:not(.mcx-head)").count(), 1);
    // Connect: added straight away, no list of switches.
    await page.click(CF);
    await page.waitForFunction(() => /Cloudflare is connected/.test(document.querySelector(".mcx").textContent));
    assert.deepEqual(posts.filter((x) => x[0] === "/api/coder/connectors").map((x) => JSON.parse(x[1])), [{ name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp" }]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("OA5 Pipeboard: four separate connectors, one per ad network, each its own card key, named for its network", () => {
  const pb = CATALOG.filter((k) => k.company === "Pipeboard");
  assert.deepEqual(pb.map((k) => k.name), ["Meta Ads (Pipeboard)", "Google Ads (Pipeboard)", "Snapchat Ads (Pipeboard)", "TikTok Ads (Pipeboard)"]);
  assert.ok(pb.every((k) => k.logo === "pipeboard.png" && !("part" in k) && !("main" in k) && k.group === "Marketing"));
  assert.deepEqual(pb.map((k) => cardKeyOf(k)), pb.map((k) => k.name), "each its own card");
  assert.equal(cardKeyOf(CATALOG.find((k) => k.name === "Cloudflare")), "Cloudflare");
  // Every other company is still one card under its company's name.
  const keys = CATALOG.map((k) => cardKeyOf(k));
  assert.equal(new Set(keys).size, CATALOG.length);
  for (const k of CATALOG) if (k.company !== "Pipeboard") assert.equal(cardKeyOf(k), k.company, k.name);
  // A part-labelled company would still group as one card.
  const parts = [{ company: "X", name: "X A", part: "A", main: true }, { company: "X", name: "X B", part: "B" }];
  assert.deepEqual(parts.map((k) => cardKeyOf(k, parts)), ["X", "X"]);
  // Suggestions: each network can be offered; "tiktok ads" offers TikTok's, "pipeboard" offers the four.
  assert.equal(suggestConnectors("tiktok ads", []).catalog[0].name, "TikTok Ads (Pipeboard)");
  assert.deepEqual(suggestConnectors("pipeboard", []).catalog.map((k) => k.name).sort(), pb.map((k) => k.name).sort());
  for (const k of pb) assert.equal(logoOf(k.url), "pipeboard.png");
});

test("OA6 page in Chromium: Discover shows Pipeboard's four ad networks as four cards with its logo, Connect adds one at once", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const ORIGIN = "https://gofarther.test", at = Date.now(), G = ".mcx [data-cx='connect'][aria-label='Connect Google Ads (Pipeboard)']";
    const posts = [];
    let conns = [];
    const api = (m, p, body) => {
      if (m === "POST") posts.push([p, body]);
      if (m === "POST" && p === "/api/coder/connectors") { const b = JSON.parse(body); const c = connectorOut({ id: "c" + posts.length, name: b.name, url: b.url, status: "ok", tools: [] }); conns = [...conns, c]; return { ok: true, connector: c }; }
      const project = { id: "c1", title: "Shop", repo: "", status: "done", where: "local", turn: 1, at };
      return { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { project, events: [], queue: [] },
        "GET /api/coder/connectors": { ok: true, connectors: conns, catalog: CATALOG, allOff: false }, "GET /api/coder/settings": { prefs: {} } }[m + " " + p] || {};
    };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname, route.request().postData())) });
      const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#cdSideNew", { timeout: 15000 });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
    await page.waitForSelector(".mcx [data-cx-tab='discover']");
    await page.click(".mcx [data-cx-tab='discover']");
    await page.waitForSelector(G);
    await page.fill(".mcx .cx-search input", "pipeboard");
    await page.waitForFunction(() => document.querySelectorAll(".mcx-row:not(.mcx-head)").length === 4);
    const names = await page.locator(".mcx-row:not(.mcx-head) .mcx-n > span:last-child").evaluateAll((l) => l.map((e) => e.firstChild.textContent));
    assert.deepEqual(names.map((t) => t.trim()), ["Google Ads (Pipeboard)", "Meta Ads (Pipeboard)", "Snapchat Ads (Pipeboard)", "TikTok Ads (Pipeboard)"], "from A to Z");
    const srcs = await page.locator(".mcx-row:not(.mcx-head) img").evaluateAll((xs) => xs.map((i) => i.getAttribute("src")));
    assert.deepEqual(srcs, Array(4).fill("/logos/pipeboard.png"));
    assert.equal(await page.locator(".cx-nparts, [data-card], [data-act='card'], .cx-partbox").count(), 0, "no parts lists");
    await page.click(G);
    await page.waitForFunction(() => /Google Ads \(Pipeboard\) is connected/.test(document.querySelector(".mcx").textContent));
    assert.deepEqual(posts.filter((x) => x[0] === "/api/coder/connectors").map((x) => JSON.parse(x[1])), [{ name: "Google Ads (Pipeboard)", url: "https://google-ads.mcp.pipeboard.co/" }]);
    // The four stay on Discover: the added one says so, the other three can be added.
    await page.click(".mcx [data-cx-tab='discover']");
    await page.fill(".mcx .cx-search input", "pipeboard");
    await page.waitForFunction(() => document.querySelectorAll(".mcx-row:not(.mcx-head)").length === 4 && document.querySelectorAll(".mcx [data-cx='connect']").length === 3);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
