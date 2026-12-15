// THE CONNECTOR CATALOG, ONE CARD PER COMPANY (owner, 2026-12-15: "add the 282. make sure they have their logos ... we have
// like 3 different connectors for Cloudflare. It's only supposed to be one"). src/coder-catalog.mjs holds the servers, each
// with its company and logo; the Discover tab shows a card per company with a search and group chips; Cloudflare is one
// card whose main part is the whole-API server. CAT_SHOT=<dir> saves the page's states.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as CATALOG_MODULE from "../src/coder-catalog.mjs";
const FROM_CATALOG = CATALOG_MODULE.CATALOG;
import { CATALOG, CATALOG_LATER, suggestConnectors, connectorOut, catalogEntryOf, addConnector, callTool, readConnectors } from "../src/coder-mcp.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
// The 33 taken off on 2026-12-15 (their sign-in refused to register Go Farther), with their logo files.
const REMOVED = ["Plane", "Raindrop.io", "Figma", "Gamma", "Dropbox", "Alpha Vantage", "LSEG", "PitchBook", "Airwallex", "Mercado Pago", "Square", "Gong", "Lusha", "Salesforce", "Salesloft", "ZoomInfo", "Intercom", "Buffer", "Postiz", "Semrush", "Sprout Social", "LinearB", "RudderStack", "Adalo", "BrowserStack", "CircleCI", "Emergent", "Harness", "Qase", "IFTTT", "Browserless", "Nimble", "ScrapingBee"];
const REMOVED_LOGOS = ["plane.svg", "raindrop-io.png", "figma.svg", "gamma.png", "dropbox.svg", "alpha-vantage.png", "lseg.png", "pitchbook.png", "airwallex.png", "mercado-pago.svg", "square.svg", "gong.png", "lusha.png", "salesforce.png", "salesloft.png", "zoominfo.png", "intercom.svg", "buffer.svg", "postiz.svg", "semrush.svg", "sprout-social.png", "linearb.png", "rudderstack.png", "adalo.png", "browserstack.png", "circleci.svg", "emergent.png", "harness.png", "qase.svg", "ifttt.svg", "browserless.png", "nimble.png", "scrapingbee.png"];
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("CT1 the catalog: its own module, one entry per server, a company and logo each, groups together, Cloudflare one company", () => {
  assert.equal(CATALOG, FROM_CATALOG, "coder-mcp.mjs gives the same list");
  // The owner's 282 (and Cloudflare Docs): 250 connect from the page. The 33 that refused to register Go Farther were taken
  // off (owner, 2026-12-15: "dont put those 24 on the frontend, delete them for now"); docs/future-changes.md lists them.
  assert.equal(CATALOG.length, 250);
  assert.deepEqual(Object.keys(CATALOG_MODULE), ["CATALOG"], "no waiting list in the module");
  const urls = CATALOG.map((k) => k.url);
  assert.equal(new Set(urls).size, urls.length, "no server twice");
  for (const k of CATALOG) {
    assert.ok(k.url.startsWith("https://") && k.about && k.group && k.company && k.name, k.name);
    assert.ok(!k.key, "sign-in only, no keys");
    if (k.logo) assert.ok(/^[a-z0-9-]+\.(svg|png)$/.test(k.logo) && existsSync(PUB + "logos/" + k.logo), k.logo);
  }
  const order = CATALOG.map((k) => k.group);
  assert.equal(new Set(order).size, order.filter((g, i) => g !== order[i - 1]).length, "each group in one place");
  const companies = [...new Set(CATALOG.map((k) => k.company))];
  assert.ok(companies.length >= 220);
  // Each company sits in one group, and a company with several servers has exactly one main part.
  for (const co of companies) {
    const parts = CATALOG.filter((k) => k.company === co);
    assert.equal(new Set(parts.map((k) => k.group)).size, 1, co);
    if (parts.length > 1) assert.equal(parts.filter((k) => k.main).length, 1, co + " has one main part");
    if (parts.length > 1) assert.ok(parts.every((k) => k.part), co + "'s parts are labelled");
  }
  // Cloudflare: one card; its main part is the server for the whole Cloudflare API, named "Cloudflare".
  const cf = CATALOG.filter((k) => /cloudflare\.com/.test(k.url));
  assert.ok(cf.length >= 15 && cf.every((k) => k.company === "Cloudflare"));
  const main = cf.find((k) => k.main);
  assert.deepEqual([main.name, main.url], ["Cloudflare", "https://mcp.cloudflare.com/mcp"]);
  assert.equal(CATALOG.find((k) => k.url === "https://bindings.mcp.cloudflare.com/mcp").name, "Cloudflare Bindings");
  // The other companies with several servers.
  for (const co of ["Cloudinary", "Vanta", "Amplitude", "Plaid", "Parallel", "Pipeboard"]) assert.ok(CATALOG.filter((k) => k.company === co).length > 1, co);
  // Robinhood keeps asking before trades; servers that list tools before sign-in are marked.
  assert.equal(CATALOG.find((k) => k.name === "Robinhood").askWrites, true);
  assert.equal(CATALOG.filter((k) => k.askWrites).length, 1);
  assert.ok(CATALOG.filter((k) => k.worksBeforeSignIn).length >= 10);
  for (const n of ["Neon", "Supabase", "Linear", "Notion", "Sentry", "Stripe", "Railway", "Resend", "Vanta", "Clerk", "Robinhood"]) assert.ok(CATALOG.some((k) => k.name === n), n);
  // The removed ones are nowhere: not in the list to connect, not in the old "later" list, not sent by the connectors API.
  assert.deepEqual(CATALOG_LATER.map((k) => k.name), ["Render", "Postmark", "Aikido", "Redis"]);
  for (const n of REMOVED) assert.ok(!CATALOG.some((k) => k.name === n || k.company === n) && !CATALOG_LATER.some((k) => k.name === n), n);
  for (const u of ["https://mcp.figma.com/mcp", "https://mcp.dropbox.com/mcp", "https://mcp.squareup.com/mcp"]) assert.ok(!CATALOG.some((k) => k.url === u), u);
  const routes = read("src/coder-routes.mjs");
  assert.match(routes, /connectors: \(await readConnectors\(bucket, uid\)\)\.map\(connectorOut\), catalog: CATALOG, callback:/);
  assert.doesNotMatch(routes, /CATALOG_LATER/);
});

test("CT2 logos: bundled with the page (no outside address), nearly every company has one, SVGs carry no scripts or links, small", () => {
  const companies = [...new Set(CATALOG.map((k) => k.company))];
  const withLogo = companies.filter((co) => CATALOG.some((k) => k.company === co && k.logo));
  // The removed connectors' logos went with them; every logo file left is used by a catalog entry or the names' set.
  const used = new Set([...CATALOG.map((k) => k.logo).filter(Boolean), ...read("public/coder.js").match(/const CX_LOGOS = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1) + ".svg")]);
  for (const f of REMOVED_LOGOS) assert.ok(!existsSync(PUB + "logos/" + f), f);
  for (const f of readdirSync(PUB + "logos")) if (f !== "LICENSE.txt") assert.ok(used.has(f), f + " is used");
  assert.ok(withLogo.length >= companies.length - 3, withLogo.length + " of " + companies.length);
  let total = 0;
  for (const f of readdirSync(PUB + "logos")) {
    const p = PUB + "logos/" + f;
    total += statSync(p).size;
    assert.ok(statSync(p).size < 60_000, f);
    if (f.endsWith(".svg")) { const t = readFileSync(p, "utf8"); assert.ok(/^<svg /.test(t) && !/<script|foreignObject|href=|\son\w+=|url\(/i.test(t), f); }
  }
  assert.ok(total < 1_500_000, "all logos " + total + " bytes");
  assert.match(read("public/logos/LICENSE.txt"), /Simple Icons/);
  assert.match(read("public/logos/LICENSE.txt"), /16\.38\.1/);
  // The page's images may come only from its own address (and data:), which is where these are.
  assert.match(read("src/coder-page.mjs"), /"img-src 'self' data:"/);
});

test("CT3 suggested connectors: one per company, the part a query names, its logo; an added connector's logo by its address", () => {
  assert.deepEqual(suggestConnectors("cloudflare", []).catalog.map((k) => k.name), ["Cloudflare"]);
  assert.deepEqual(suggestConnectors("cloudflare logs", []).catalog.map((k) => k.name)[0], "Cloudflare Logs");
  assert.deepEqual(suggestConnectors("jira tickets", []).catalog.map((k) => k.name), ["Jira and Confluence"]);
  assert.equal(suggestConnectors("atlassian", []).catalog[0].name, "Jira and Confluence");
  assert.equal(suggestConnectors("notion pages", []).catalog[0].logo, "notion.svg");
  // (An added Cloudflare part leaves the others to suggest.)
  const owned = [{ id: "c1", name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp" }];
  assert.deepEqual(suggestConnectors("cloudflare", owned).owned, ["c1"]);
  // An added connector shows its company's logo when its address is a catalog one, written either way.
  assert.equal(connectorOut({ id: "x", name: "My CF", url: "https://BINDINGS.mcp.cloudflare.com/mcp/", tools: [] }).logo, "cloudflare.svg");
  assert.equal(connectorOut({ id: "x", name: "My CF", url: "https://BINDINGS.mcp.cloudflare.com/mcp/", tools: [] }).custom, false);
  assert.equal(connectorOut({ id: "y", name: "Mine", url: "https://mcp.example.com/mcp", tools: [] }).logo, undefined);
  assert.equal(catalogEntryOf("https://mcp.linear.app/mcp").company, "Linear");
  assert.match(read("src/coder-routes.mjs"), /connectors: list\.map\(\(c\) => \(\{ id: c\.id, name: c\.name, \.\.\.\(\(catalogEntryOf\(c\.url\) \|\| \{\}\)\.logo/);
});

const env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_PUBLIC_URL: "https://jessica.gofarther.dev" };
function memBucket() { const m = new Map(); return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } }; }

test("CT4 a server that lists its tools before sign-in: it connects at once, a tool's 401 marks it Needs sign-in, and its Sign in then opens the sign-in", async () => {
  const j = (v, status = 200, h = {}) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json", ...h } });
  const fetchFn = async (url, init = {}) => {
    const u = String(url), h = init.headers || {};
    if (u === "https://open.example.com/.well-known/oauth-protected-resource/mcp") return j({ resource: "https://open.example.com/mcp", authorization_servers: ["https://auth.example.com"] });
    if (u === "https://auth.example.com/.well-known/oauth-authorization-server") return j({ issuer: "https://auth.example.com", authorization_endpoint: "https://auth.example.com/authorize", token_endpoint: "https://auth.example.com/token", registration_endpoint: "https://auth.example.com/register" });
    if (u === "https://auth.example.com/register") return j({ client_id: "client-9" }, 201);
    if (u === "https://open.example.com/mcp") {
      const msg = JSON.parse(init.body);
      if (!("id" in msg)) return new Response(null, { status: 202 });
      if (msg.method === "tools/call" && h.authorization !== "Bearer good") return new Response("no", { status: 401, headers: { "www-authenticate": 'Bearer resource_metadata="https://open.example.com/.well-known/oauth-protected-resource/mcp"' } });
      const result = msg.method === "initialize" ? { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "open", version: "1" } } : msg.method === "tools/list" ? { tools: [{ name: "whoami", inputSchema: { type: "object" } }] } : {};
      return j({ jsonrpc: "2.0", id: msg.id, result }, 200, { "mcp-session-id": "s1" });
    }
    return new Response("not found", { status: 404 });
  };
  const bucket = memBucket();
  const a = await addConnector(env, bucket, "u1", { name: "Open", url: "https://open.example.com/mcp", fetchFn });
  assert.equal(a.signIn, undefined, "no sign-in asked for");
  assert.equal(a.connector.status, "ok");
  assert.deepEqual(a.connector.tools.map((t) => t.name), ["whoami"]);
  const r = await callTool(env, bucket, "u1", a.connector.id, "whoami", {}, { fetchFn });
  assert.equal(r.isError, true);
  assert.match(r.text, /needs the owner to sign in/);
  assert.equal((await readConnectors(bucket, "u1"))[0].status, "auth");
  // Sign in (the page's Reconnect / Sign in, the same address again): the list still answers without a token, so the sign-in opens.
  const b = await addConnector(env, bucket, "u1", { id: a.connector.id, nonce: "n1", fetchFn });
  assert.match(b.signIn, /^https:\/\/auth\.example\.com\/authorize\?.*client_id=client-9/);
  // A plain check of a connector that is fine does not open one.
  const c = await addConnector(env, bucket, "u1", { id: a.connector.id, nonce: "n2", fetchFn });
  assert.equal(c.signIn, undefined);
});

test("CT5 the page's code: Discover by company, search, group chips, a card's parts to tick, logos on every row", () => {
  const js = read("public/coder.js"), css = read("public/coder.css");
  assert.match(js, /const dCards = \(\) => \{/);
  assert.match(js, /hay: \(c\.co \+ ' ' \+ c\.group \+ ' ' \+ c\.parts\.map\(\(k\) => k\.name \+ ' ' \+ \(k\.part \|\| ''\) \+ ' ' \+ k\.about\)\.join\(' '\)\)\.toLowerCase\(\)/);
  assert.match(js, /const dTicks = \(c\) => \{ if \(!st\.ticks\[c\.co\]\) st\.ticks\[c\.co\] = new Set\(\[c\.main\.url\]\);/, "the main part ticked by default");
  assert.match(js, /JSON\.stringify\(\{ name: k\.name, url: k\.url, later: true \}\)/, "the other parts wait for their sign-in");
  for (const call of ["cxBadge(c.name, c.logo)", "cxBadge(k.name, k.logo)", "cxBadge(c.co, c.logo)"]) assert.ok(js.includes(call), call);
  assert.match(css, /\.cx-chips \{ display: flex; gap: 6px; overflow-x: auto;/);
  assert.match(css, /@media \(--gf-dark\) \{ \.cx-badge\.cx-logo \{ background: #ecebe8;/, "dark: a logo keeps a light tile");
  assert.match(read("public/docs.html"), /A company with several servers, like Cloudflare, is one card/);
  // No "Coming later" section (owner, 2026-12-15): the page neither reads a later list nor draws one.
  assert.doesNotMatch(js, /Coming later|cx-soon|r\.data\.later/);
  assert.doesNotMatch(css, /cx-soon/);
  assert.doesNotMatch(read("public/docs.html"), /Coming later/i);
});

test("CT6 page in Chromium: Discover's cards, search, a group, the Cloudflare card opened and connected, a phone", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  const SHOT = process.env.CAT_SHOT || "";
  try {
    const ORIGIN = "https://gofarther.test", at = Date.now();
    const posts = [];
    let conns = [connectorOut({ id: "cn", name: "Neon", url: "https://mcp.neon.tech/mcp", status: "ok", tools: [] })];
    const api = (m, p, body) => {
      if (m === "POST") posts.push([p, body]);
      if (m === "POST" && p === "/api/coder/connectors") { const b = JSON.parse(body); const c = connectorOut({ id: "c" + posts.length, name: b.name, url: b.url, status: b.later ? "auth" : "ok", tools: [] }); conns = [...conns, c]; return { ok: true, connector: c }; }
      const project = { id: "c1", title: "Shop", repo: "", status: "done", where: "local", turn: 1, at };
      return { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: [project] }, "GET /api/coder/projects/c1": { project, events: [], queue: [] },
        "GET /api/coder/connectors": { ok: true, connectors: conns, catalog: CATALOG, allOff: false }, "GET /api/coder/settings": { prefs: {} } }[m + " " + p] || {};
    };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
    const open = async (W, H) => {
      const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: "block", colorScheme: "light" });
      const page = await ctx.newPage();
      const errors = [], outside = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.route(ORIGIN + "/**", async (route) => {
        const u = new URL(route.request().url());
        if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
        if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(route.request().method(), u.pathname, route.request().postData())) });
        const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
        if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
        return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
      });
      await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => { if (route.request().resourceType() === "image") outside.push(route.request().url()); return route.abort(); });
      await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
      await page.waitForSelector("#cdSideNew", { timeout: 15000 });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
      await page.waitForSelector(".cx [data-tab='discover']");
      await page.click(".cx [data-tab='discover']");
      await page.waitForSelector(".cx [data-card='Cloudflare']");
      return { ctx, page, errors, outside };
    };
    const { ctx, page, errors, outside } = await open(1280, 900);
    const shot = async (n, p = page) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n) }); };
    const companies = new Set(CATALOG.map((k) => k.company));
    // One row per company, less the one already added (Neon); every logo row's image loads.
    assert.equal(await page.locator(".cx-table .cx-row:not(.cx-head)").count(), companies.size - 1);
    assert.equal(await page.locator(".cx-group-h:has-text('Coming later')").count(), 0, "no Coming later section");
    assert.equal(await page.locator(".cx-row:has-text('Neon') [data-act='connect']").count(), 0, "added: gone from Discover");
    assert.equal(await page.locator(".cx [data-card='Cloudflare']").count(), 1, "Cloudflare is one card");
    assert.match(await page.locator(".cx [data-card='Cloudflare'] .cx-nparts").innerText(), /^1[56] parts$/);
    assert.equal(await page.locator(".cx [data-card='Cloudflare'] img").getAttribute("src"), "/logos/cloudflare.svg");
    await page.waitForFunction(() => [...document.querySelectorAll(".cx-table .cx-row img")].slice(0, 30).every((i) => i.complete && i.naturalWidth > 0));
    assert.equal(await page.locator(".cx-chip.on").innerText(), "All " + (companies.size - 1));
    await shot("01-discover-top.png");
    // Search: name, group or what it does.
    await page.fill("#cxQ", "error");
    await page.waitForFunction(() => document.querySelectorAll(".cx-table .cx-row:not(.cx-head)").length < 30);
    const found = await page.locator(".cx-table .cx-row:not(.cx-head) .cx-name > span > span:first-child").allInnerTexts();
    assert.ok(found.some((t) => /^Sentry/.test(t)), found.join(","));
    assert.ok(await page.evaluate(() => document.activeElement.id === "cxQ"), "the search box keeps the cursor");
    await shot("02-search-error.png");
    await page.fill("#cxQ", "");
    // A group: only its cards, its count on the chip.
    await page.click(".cx-chip[data-grp='Payments']");
    const heads = await page.locator(".cx-group-h").allInnerTexts();
    assert.deepEqual(heads.map((h) => h.replace(/\s+\d+$/, "").toLowerCase()), ["payments"], "only the group's own cards");
    assert.ok(!(await page.locator(".cx-table").innerText()).includes("Square"), "a removed one is not shown");
    assert.ok((await page.locator(".cx-table .cx-row:not(.cx-head) .cx-name").allInnerTexts()).some((t) => /^Stripe/.test(t)));
    assert.ok(await page.evaluate(() => { const c = document.querySelector(".cx-chip.on"), r = document.querySelector(".cx-chips").getBoundingClientRect(), b = c.getBoundingClientRect(); return c.dataset.grp === "Payments" && b.left >= r.left && b.right <= r.right; }), "the picked chip is in view");
    await shot("03-group-payments.png");
    await page.click(".cx-chip[data-grp='']");
    // The Cloudflare card: Connect opens its parts, the whole-API one ticked; tick Logs too; Connect 2 adds Logs for later, then Cloudflare.
    await page.click(".cx [data-act='card'][data-co='Cloudflare']");
    await page.waitForSelector(".cx-partbox");
    const ticked = await page.$$eval(".cx-partbox input:checked", (xs) => xs.map((x) => x.getAttribute("data-part")));
    assert.deepEqual(ticked, ["https://mcp.cloudflare.com/mcp"]);
    assert.match(await page.locator(".cx-partbox [data-act='parts']").innerText(), /^Connect$/);
    await page.check(".cx-partbox input[data-part='https://observability.mcp.cloudflare.com/mcp']");
    assert.equal(await page.locator(".cx-partbox [data-act='parts']").innerText(), "Connect 2");
    await page.evaluate(() => document.querySelector(".cx-card-open").scrollIntoView({ block: "start" }));
    await shot("04-cloudflare-open.png");
    await page.click(".cx-partbox [data-act='parts']");
    await page.waitForFunction(() => /Cloudflare is connected/.test(document.querySelector(".cx").textContent));
    const added = posts.filter((x) => x[0] === "/api/coder/connectors").map((x) => JSON.parse(x[1]));
    assert.deepEqual(added, [{ name: "Cloudflare Logs", url: "https://observability.mcp.cloudflare.com/mcp", later: true }, { name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp" }]);
    // Yours: both, with the Cloudflare logo.
    assert.equal(await page.locator(".cx-row[data-row] img[src='/logos/cloudflare.svg']").count(), 2);
    await shot("05-yours-after.png");
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, [], "no logo fetched from anywhere else");
    await ctx.close();
    // A phone: the chips scroll sideways, the page does not.
    const ph = await open(390, 844);
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways page scroll");
    assert.ok(await ph.page.evaluate(() => { const c = document.querySelector(".cx-chips"); return c.scrollWidth > c.clientWidth; }));
    await shot("06-phone.png", ph.page);
    await ph.page.click(".cx [data-act='card'][data-co='Cloudflare']");
    await ph.page.evaluate(() => document.querySelector(".cx-card-open").scrollIntoView({ block: "start" }));
    await shot("07-phone-cloudflare.png", ph.page);
    assert.deepEqual(ph.errors, []);
    await ph.ctx.close();
  } finally { await browser.close(); }
});
