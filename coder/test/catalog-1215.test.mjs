// THE CONNECTOR CATALOG, ONE CARD PER COMPANY (owner, 2026-12-15: "add the 282. make sure they have their logos ... we have
// like 3 different connectors for Cloudflare. It's only supposed to be one"). src/coder-catalog.mjs holds the servers, each
// with its company and logo; the Discover tab shows a card per company with a search and group chips; Cloudflare is one
// connector, its whole-API server (since 2026-12-16 every company is one entry: test/cfone-1216.test.mjs). CAT_SHOT=<dir>
// saves the page's states.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as CATALOG_MODULE from "../src/coder-catalog.mjs";
import { OWN } from "../src/own-connectors.mjs";
const FROM_CATALOG = CATALOG_MODULE.CATALOG;
import { CATALOG, suggestConnectors, connectorOut, catalogEntryOf, addConnector, callTool, readConnectors, cardKeyOf } from "../src/coder-mcp.mjs";

const PUB = new URL("../public/", import.meta.url).pathname;
// The 33 taken off on 2026-12-15 (their sign-in refused to register Go Farther), with their logo files.
const REMOVED = ["Plane", "Raindrop.io", "Figma", "Gamma", "Dropbox", "Alpha Vantage", "LSEG", "PitchBook", "Airwallex", "Mercado Pago", "Square", "Gong", "Lusha", "Salesforce", "Salesloft", "ZoomInfo", "Intercom", "Buffer", "Postiz", "Semrush", "Sprout Social", "LinearB", "RudderStack", "Adalo", "BrowserStack", "CircleCI", "Emergent", "Harness", "Qase", "IFTTT", "Browserless", "Nimble", "ScrapingBee"];
// The 25 taken out on 2026-12-29: the company refuses Go Farther's sign-in, or it could not be seen to work.
const REFUSED = ["Affinity", "Autodesk Help", "BioRender", "Canva", "Cortex", "Expensify", "Hygraph", "Leonardo.Ai", "Lovable", "MYOB", "New Relic", "PagerDuty", "RingCentral Team Chat", "Shopify", "Squarespace", "Storyblok", "SurveyMonkey", "Vimeo", "Xero", "Zendesk", "Namecheap", "Read AI", "Crunchbase", "Product Hunt", "WordPress.com"];
const REMOVED_LOGOS = ["affinity.png", "autodesk-help.png", "biorender.png", "canva.png", "cortex.png", "expensify.svg", "hygraph.png", "lovable.png", "myob.svg", "new-relic.svg", "pagerduty.svg", "ringcentral.png", "shopify.svg", "squarespace.svg", "storyblok.svg", "surveymonkey.svg", "vimeo.svg", "xero.svg", "zendesk.svg", "namecheap.svg", "read-ai.png", "crunchbase.svg", "product-hunt.svg", "wordpress-com.svg", "plane.svg", "raindrop-io.png", "figma.svg", "gamma.png", "dropbox.svg", "alpha-vantage.png", "lseg.png", "pitchbook.png", "airwallex.png", "mercado-pago.svg", "square.svg", "gong.png", "lusha.png", "salesforce.png", "salesloft.png", "zoominfo.png", "intercom.svg", "buffer.svg", "postiz.svg", "semrush.svg", "sprout-social.png", "linearb.png", "rudderstack.png", "adalo.png", "browserstack.png", "circleci.svg", "emergent.png", "harness.png", "qase.svg", "ifttt.svg", "browserless.png", "nimble.png", "scrapingbee.png"];
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("CT1 the catalog: its own module, one entry per server, a company and logo each, groups together, Cloudflare one company", () => {
  assert.equal(CATALOG, FROM_CATALOG, "coder-mcp.mjs gives the same list");
  // The owner's 282 (and Cloudflare Docs): 250 connect from the page. The 33 that refused to register Go Farther were taken
  // off (owner, 2026-12-15: "dont put those 24 on the frontend, delete them for now"); docs/future-changes.md lists them.
  // 2026-12-16 ("One for every app"): one entry per company, 223, plus Pipeboard's three other ad networks (owner,
  // 2026-12-16: four different ad networks, not copies): 226.
  assert.equal(CATALOG.length, 201); // (226 less the 25 of 2026-12-29)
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
  assert.ok(companies.length >= 195);
  // Each company sits in one group, and a company with several servers has exactly one main part.
  for (const co of companies) {
    const parts = CATALOG.filter((k) => k.company === co);
    assert.equal(new Set(parts.map((k) => k.group)).size, 1, co);
    // (Pipeboard alone has several entries and no parts: four separate connectors, one per ad network.)
    if (parts.length > 1 && co === "Pipeboard") { assert.ok(parts.every((k) => !k.part && !k.main && k.logo === "pipeboard.png" && /^(Meta|Google|Snapchat|TikTok) Ads \(Pipeboard\)$/.test(k.name)), co); continue; }
    if (parts.length > 1) assert.equal(parts.filter((k) => k.main).length, 1, co + " has one main part");
    if (parts.length > 1) assert.ok(parts.every((k) => k.part), co + "'s parts are labelled");
  }
  // Cloudflare: one entry, the server for the whole Cloudflare API, named "Cloudflare".
  const cf = CATALOG.filter((k) => /cloudflare\.com/.test(k.url));
  assert.deepEqual(cf.map((k) => [k.company, k.name, k.url]), [["Cloudflare", "Cloudflare", "https://mcp.cloudflare.com/mcp"]]);
  // Robinhood keeps asking before trades; servers that list tools before sign-in are marked.
  assert.equal(CATALOG.find((k) => k.name === "Robinhood").askWrites, true);
  assert.equal(CATALOG.filter((k) => k.askWrites).length, 1);
  assert.ok(CATALOG.filter((k) => k.worksBeforeSignIn).length >= 5);
  for (const n of ["Neon", "Supabase", "Linear", "Notion", "Sentry", "Stripe", "Railway", "Resend", "Vanta", "Clerk", "Robinhood"]) assert.ok(CATALOG.some((k) => k.name === n), n);
  // The removed ones are nowhere: not in the list to connect, with no "later" list beside it, not sent by the connectors API.
  for (const n of [...REMOVED, ...REFUSED, "Render", "Postmark", "Aikido", "Redis"]) assert.ok(!CATALOG.some((k) => k.name === n || k.company === n), n);
  assert.doesNotMatch(read("src/coder-mcp.mjs") + read("src/coder-catalog.mjs"), /CATALOG_LATER/);
  for (const u of ["https://mcp.figma.com/mcp", "https://mcp.dropbox.com/mcp", "https://mcp.squareup.com/mcp"]) assert.ok(!CATALOG.some((k) => k.url === u), u);
  const routes = read("src/coder-routes.mjs");
  assert.match(routes, /connectors: byName\(mine\)\.map\(\(c\) => out\(soon\.includes\(c\.id\) \? \{ \.\.\.c, logoAsk: now \} : c, now\)\), catalog: shared \? catalogHere\(shared\) : catalogFor\(env\), callback:/); // (a team's own connectors and choices are added for its people, 2026-12-25)
  assert.doesNotMatch(routes, /CATALOG_LATER/);
});

test("CT2 logos: bundled with the page (no outside address), nearly every company has one, SVGs carry no scripts or links, small", () => {
  const companies = [...new Set(CATALOG.map((k) => k.company))];
  const withLogo = companies.filter((co) => CATALOG.some((k) => k.company === co && k.logo));
  // The removed connectors' logos went with them; every logo file left is used by a catalog entry or the names' set.
  const used = new Set([...CATALOG.map((k) => k.logo).filter(Boolean), ...OWN.map((k) => k.logo), // (OWN: our own ones, which show only with their keys)
    ...read("public/coder.js").match(/const CX_LOGOS = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1) + ".svg")]);
  for (const f of REMOVED_LOGOS) assert.ok(!existsSync(PUB + "logos/" + f), f);
  for (const f of readdirSync(PUB + "logos")) if (f !== "LICENSE.txt") assert.ok(used.has(f), f + " is used");
  assert.ok(withLogo.length >= companies.length - 3, withLogo.length + " of " + companies.length);
  let total = 0;
  for (const f of readdirSync(PUB + "logos")) {
    const p = PUB + "logos/" + f;
    total += statSync(p).size;
    assert.ok(statSync(p).size < 60_000, f);
    // (url(#…) is a colour of the picture itself, as Microsoft's have; any other address is refused. 2027-01-01.)
    if (f.endsWith(".svg")) { const t = readFileSync(p, "utf8"); assert.ok(/^<svg /.test(t) && !/<script|foreignObject|href=|\son\w+=|url\((?!#[\w-]+\))/i.test(t), f); }
  }
  assert.ok(total < 1_500_000, "all logos " + total + " bytes");
  assert.match(read("public/logos/LICENSE.txt"), /Simple Icons/);
  assert.match(read("public/logos/LICENSE.txt"), /16\.38\.1/);
  // The page's images may come only from its own address (and data:), which is where these are.
  assert.match(read("src/coder-page.mjs"), /"img-src 'self' data:"/);
});

test("CT3 suggested connectors: one per company, its logo; an added connector's logo by its address", () => {
  assert.deepEqual(suggestConnectors("cloudflare", []).catalog.map((k) => k.name), ["Cloudflare"]);
  assert.deepEqual(suggestConnectors("cloudflare logs", []).catalog.map((k) => k.name)[0], "Cloudflare");
  assert.deepEqual(suggestConnectors("jira tickets", []).catalog.map((k) => k.name), ["Jira and Confluence"]);
  assert.equal(suggestConnectors("atlassian", []).catalog[0].name, "Jira and Confluence");
  assert.equal(suggestConnectors("notion pages", []).catalog[0].logo, "notion.svg");
  // (An added Cloudflare part leaves the others to suggest.)
  const owned = [{ id: "c1", name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp" }];
  assert.deepEqual(suggestConnectors("cloudflare", owned).owned, ["c1"]);
  // An added connector shows its company's logo when its address is a catalog one, written either way, or on the same site
  // (a Cloudflare part added before 2026-12-16).
  assert.equal(connectorOut({ id: "x", name: "My CF", url: "https://MCP.cloudflare.com/mcp/", tools: [] }).logo, "cloudflare.svg");
  assert.equal(connectorOut({ id: "x", name: "My CF", url: "https://MCP.cloudflare.com/mcp/", tools: [] }).custom, false);
  assert.equal(connectorOut({ id: "x", name: "My CF", url: "https://bindings.mcp.cloudflare.com/mcp", tools: [] }).logo, "cloudflare.svg");
  assert.equal(connectorOut({ id: "y", name: "Mine", url: "https://mcp.example.com/mcp", tools: [] }).logo, undefined);
  assert.equal(catalogEntryOf("https://mcp.linear.app/mcp").company, "Linear");
  assert.match(read("src/coder-routes.mjs"), /connectors: byName\(list\)\.map\(\(c\) => \(\{ id: c\.id, name: c\.name, \.\.\.badgeOf\(uid, c\),/);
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
  // A plain check of a connector that is fine does not open a sign-in.
  assert.equal((await addConnector(env, bucket, "u1", { id: a.connector.id, nonce: "n2", fetchFn })).signIn, undefined);
  const r = await callTool(env, bucket, "u1", a.connector.id, "whoami", {}, { fetchFn });
  assert.equal(r.isError, true);
  assert.match(r.text, /needs the owner to sign in/);
  assert.equal((await readConnectors(bucket, "u1"))[0].status, "auth");
  // Sign in (the page's Reconnect / Sign in, the same address again): the list still answers without a token, so the sign-in opens.
  const b = await addConnector(env, bucket, "u1", { id: a.connector.id, nonce: "n1", fetchFn });
  assert.match(b.signIn, /^https:\/\/auth\.example\.com\/authorize\?.*client_id=client-9/);
  // Left there and pressed again: it opens again, as nobody has signed in. (Until 2027-01-01 it was called connected then, and the next use asked again.)
  const c = await addConnector(env, bucket, "u1", { id: a.connector.id, nonce: "n3", fetchFn });
  assert.match(c.signIn, /^https:\/\/auth\.example\.com\/authorize\?/); assert.equal(c.connector.status, "auth");
});

test("CT5 the page's code: Discover by company, logos on every row, no Coming later", () => {
  const js = read("public/coder.js"), css = read("public/coder.css");
  for (const f of ["mate-connectors.js", "coder-connectors.js"]) assert.doesNotMatch(read("public/" + f), /Coming later/);
  assert.match(css, /@media \(--gf-dark\) \{ \.cx-badge\.cx-logo \{ background: #efefef;/, "dark: a logo keeps a light tile");
  assert.match(read("public/docs.html"), /Each company is one connector: Cloudflare, for example, is its whole account through one server\./);
  // No "Coming later" section (owner, 2026-12-15): the page neither reads a later list nor draws one.
  assert.doesNotMatch(js, /Coming later|cx-soon/);
  assert.doesNotMatch(css, /cx-soon/);
  assert.doesNotMatch(read("public/docs.html"), /Coming later/i);
});

test("CT6 page in Chromium: Discover's one list from A to Z, search, Cloudflare connected, a phone", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  const SHOT = process.env.CAT_SHOT || "";
  try {
    const ORIGIN = "https://gofarther.test", at = Date.now(), CF = ".mcx [data-cx='connect'][aria-label='Connect Cloudflare']";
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
      // (A phone's width opens on the list of chats, with + for a new one, 2026-12-25.)
      await page.waitForSelector(W <= 760 ? "#cdMenu" : "#cdSideNew", { timeout: 15000 });
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "connectors" })));
      await page.waitForSelector(".mcx [data-cx-tab='discover']");
      await page.click(".mcx [data-cx-tab='discover']");
      await page.waitForSelector(".mcx .cx-search input");
      return { ctx, page, errors, outside };
    };
    const { ctx, page, errors, outside } = await open(1280, 900);
    const shot = async (n, p = page) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, n) }); };
    // One row per card (a company, or each of Pipeboard's four ad networks), the one already added (Neon) saying so; every logo
    // row's image loads.
    const companies = new Set(CATALOG.map((k) => cardKeyOf(k)));
    assert.equal(await page.locator(".mcx-row:not(.mcx-head)").count(), companies.size);
    assert.equal(await page.locator(".cx-group-h:has-text('Coming later')").count(), 0, "no Coming later section");
    assert.equal(await page.locator(".mcx-row:has-text('Neon') [data-act='connect']").count(), 0, "added: gone from Discover");
    assert.equal(await page.locator(CF).count(), 1, "Cloudflare is one card");
    assert.equal(await page.locator(".cx-nparts, [data-card]").count(), 0, "no card has parts");
    assert.equal(await page.locator(".mcx-row:has(" + CF.slice(5) + ") img").getAttribute("src"), "/logos/cloudflare.svg");
    await page.waitForFunction(() => [...document.querySelectorAll(".mcx-row img")].slice(0, 30).every((i) => i.complete && i.naturalWidth > 0));
    await shot("01-discover-top.png");
    // Search: name, group or what it does.
    await page.fill(".mcx .cx-search input", "error");
    await page.waitForFunction(() => document.querySelectorAll(".mcx-row:not(.mcx-head)").length < 30);
    const found = await page.locator(".mcx-row:not(.mcx-head) .mcx-n > span:last-child").evaluateAll((l) => l.map((e) => e.firstChild.textContent));
    assert.ok(found.some((t) => /^Sentry/.test(t)), found.join(","));
    assert.ok(await page.evaluate(() => document.activeElement.matches(".mcx .cx-search input")), "the search box keeps the cursor");
    await shot("02-search-error.png");
    await page.fill(".mcx .cx-search input", "");
    // One list, from A to Z, with no groups (2026-12-27).
    const all = await page.locator(".mcx-row:not(.mcx-head) .mcx-n > span:last-child").evaluateAll((l) => l.map((e) => e.firstChild.textContent));
    assert.deepEqual(all, [...all].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })));
    assert.equal(await page.locator(".mcx .cx-chip, .mcx .cx-group-h").count(), 0); assert.ok(!all.includes("Square"), "a removed one is not shown"); assert.ok(all.includes("Stripe"));
    // The Cloudflare card: Connect adds Cloudflare at once, no parts to pick.
    await page.click(CF);
    await page.waitForFunction(() => /Cloudflare is connected/.test(document.querySelector(".mcx").textContent));
    assert.equal(await page.locator(".cx-partbox").count(), 0);
    const added = posts.filter((x) => x[0] === "/api/coder/connectors").map((x) => JSON.parse(x[1]));
    assert.deepEqual(added, [{ name: "Cloudflare", url: "https://mcp.cloudflare.com/mcp" }]);
    // Yours: it, with the Cloudflare logo.
    assert.equal(await page.locator(".mcx-row[data-row] img[src='/logos/cloudflare.svg']").count(), 1);
    await shot("05-yours-after.png");
    assert.deepEqual(errors, []);
    assert.deepEqual(outside, [], "no logo fetched from anywhere else");
    await ctx.close();
    // A phone: the page does not scroll sideways.
    const ph = await open(390, 844);
    assert.ok(await ph.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), "no sideways page scroll");
    await shot("06-phone.png", ph.page);
    assert.deepEqual(ph.errors, []);
    await ph.ctx.close();
  } finally { await browser.close(); }
});
