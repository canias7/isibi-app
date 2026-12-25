// THE PAGES LIST SHOWS EACH PAGE'S ICON AND DESCRIPTION (the owner's call O-PG2 of docs/tool-by-tool.md section 14, 2026-12-21,
// option B with an approved mockup): each card's row has the page's stored icon on the left (Coder's own icon for that word,
// else the page icon, on a soft square) and its description as one line between the name and the details (left out when
// there is none); "Shared with you" cards too. The Worker's /pages list now carries both.
// Pictures (deviceScaleFactor 2, with UPDATE_SCREENS=1): docs/screens/pages-looks-1221-light.png and -dark.png.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { artifactNow, artifactPages } from "../src/coder-artifacts.mjs";
import { screensDir } from "./shots.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir();

function fakeBucket() {
  const m = new Map();
  return {
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ENV = { CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev", APP_ORIGIN: "https://gofarther.dev" };

test("OPG2 the Worker's Pages list carries each page's icon and description", async () => {
  const b = fakeBucket();
  await artifactNow(ENV, b, "u1", { kind: "coder" }, { op: "publish", html: "<!doctype html><title>Sales</title>", title: "Sales report", icon: "chart", description: "Weekly sales numbers for the team" }, { chat: "c1" });
  await artifactNow(ENV, b, "u1", { kind: "coder" }, { op: "publish", html: "<!doctype html><title>Bare</title>", title: "Bare" }, { chat: "c1" });
  const j = await (await artifactPages(new Request("https://gofarther.dev/api/coder/artifacts"), ENV, b, "u1")).json();
  const sales = j.pages.find((p) => p.title === "Sales report"), bare = j.pages.find((p) => p.title === "Bare");
  assert.equal(sales.icon, "chart");
  assert.equal(sales.description, "Weekly sales numbers for the team");
  assert.equal(bare.icon, undefined);
  assert.equal(bare.description, undefined);
});

// (More icons, 2026-12-21: the word-to-icon table, read from coder.js and run here.)
const SRC = readFileSync(PUB + "coder.js", "utf8");
const ICON_CODE = SRC.slice(SRC.indexOf("  const PAGE_ICONS = {"), SRC.indexOf("  const pageLooks = "));
const STUB = { page: "<svg>page</svg>", doc: "<svg>doc</svg>", globe: "<svg>globe</svg>", check: "<svg>check</svg>", term: "<svg>term</svg>", lock: "<svg>lock</svg>", person: "<svg>person</svg>", branch: "<svg>branch</svg>" };
const { PAGE_ICONS, pageIconKey, pageIconOf } = new Function("ICON", ICON_CODE + " return { PAGE_ICONS, pageIconKey, pageIconOf };")(STUB);
const ICONS = { ...PAGE_ICONS, page: (() => { const i = SRC.indexOf("    page: '<svg"); return SRC.slice(i + 11, SRC.indexOf("',", i)); })() };

test("OPG2 more icons: each new icon is a 16px line icon in the set's style, and common words map to it", () => {
  const need = ["chart", "list", "bug", "calendar", "table", "image", "star", "folder", "mail", "book", "game", "map"];
  for (const k of need) {
    assert.ok(PAGE_ICONS[k], k);
    assert.match(PAGE_ICONS[k], /^<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">.+<\/svg>$/, k);
  }
  const cases = { chart: "chart", graph: "chart", dashboard: "chart", analytics: "chart", todo: "list", checklist: "list", tasks: "list", list: "list", bug: "bug", issues: "bug", calendar: "calendar", schedule: "calendar", table: "table", grid: "table", spreadsheet: "table", image: "image", photo: "image", gallery: "image", star: "star", favorite: "star", folder: "folder", files: "folder", mail: "mail", email: "mail", book: "book", guide: "book", game: "game", puzzle: "game", quiz: "game", map: "map", travel: "map", recipe: "doc", code: "term", web: "globe", team: "person", " Chart ": "chart", "BUG": "bug", "puzzles": "game", "boxes": "", "bar chart": "chart", "sales-dashboard": "chart", "": "", "acme": "" };
  for (const [w, k] of Object.entries(cases)) assert.equal(pageIconKey(w), k, JSON.stringify(w));
  assert.equal(pageIconOf("graph"), PAGE_ICONS.chart);
  assert.equal(pageIconOf("recipe"), STUB.doc, "the older words keep Coder's own icons");
  assert.equal(pageIconOf("acme"), STUB.page, "an unknown word: the page icon");
  assert.equal(pageIconOf(undefined), STUB.page);
});

const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
async function app(browser, api, theme) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript((v) => { try { localStorage.setItem("gf_theme", v); } catch { /* none */ } }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { if (!/Service worker is disabled/.test(String(e))) errors.push(String(e)); });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='font:40px Georgia;padding:40px;background:#fff'>" + u.pathname.slice(6, 9) + "</body>" });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname) || {}) });
    const file = path.join(PUB, ["/", "/pages"].includes(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test/pages", { waitUntil: "domcontentloaded" });
  return { page, errors };
}

test("OPG2 browser: each card shows the page's icon and its one-line description; none when there is none (light and dark)", { skip: !chromium && "playwright not installed" }, async () => {
  const H = 3600e3, now = Date.now();
  const L = (c) => "https://gofarther.test/page/" + c.repeat(22);
  const pages = [
    { id: "paaaaaaaaaa", title: "Sales report", version: 2, at: now - 50 * H, updated: now - 2 * H, link: L("a"), pinned: true, icon: "chart", description: "Weekly sales numbers for the team" },
    { id: "pbbbbbbbbbb", title: "Launch checklist", version: 1, at: now - 30 * H, updated: now - 26 * H, link: L("b"), icon: "checklist", description: "Everything left before the app goes live, with owners and dates for each item on the list" },
    { id: "pcccccccccc", title: "Bug tracker", version: 4, at: now - 80 * H, updated: now - 72 * H, link: L("c"), icon: "bug" },
    { id: "pdddddddddd", title: "Team calendar", version: 1, at: now - 90 * H, updated: now - 80 * H, link: L("e"), icon: "calendar", description: "Who is in and out this month" },
    { id: "peeeeeeeeee", title: "Trip plan", version: 1, at: now - 100 * H, updated: now - 90 * H, link: L("f"), icon: "map" },
    { id: "pffffffffff", title: "Word puzzle", version: 1, at: now - 110 * H, updated: now - 100 * H, link: L("g"), icon: "puzzle" },
    { id: "pgggggggggg", title: "Old notes", version: 1, at: now - 120 * H, updated: now - 110 * H, link: L("h"), icon: "zzz-unknown" },
  ];
  const shared = [{ title: "Bea's notes", url: L("d"), role: "viewer", owner: "Bea", updatedAt: new Date(now - 5 * H).toISOString(), icon: "notes", description: "Notes from Monday's meeting" }];
  const api = (m, p) => (p === "/api/coder/pages" ? (m === "POST" ? { ok: true } : { ok: true, pages, types: [], shared }) : p === "/api/coder/github" ? { connected: true, login: "ana" } : p === "/api/coder/projects" ? { projects: [] } : {});
  const browser = await chromium.launch();
  try {
    for (const theme of ["light", "dark"]) {
      const { page, errors } = await app(browser, api, theme);
      await page.waitForSelector(".cd-pages-box .cd-pgc", { timeout: 15000 });
      const cards = await page.$$eval(".cd-pages-box .cd-pgc", (l) => l.map((c) => ({ name: c.querySelector(".cd-pgc-name").textContent, ic: !!c.querySelector(".cd-pgc-info > .cd-pgc-ic svg"), desc: (c.querySelector(".cd-pgc-desc") || {}).textContent || "", order: [...c.querySelector(".cd-pgc-text").children].map((x) => x.className) })));
      const by = Object.fromEntries(cards.map((c) => [c.name.replace(/^Pinned /, ""), c]));
      assert.equal(by["Sales report"].desc, "Weekly sales numbers for the team");
      assert.deepEqual(by["Sales report"].order, ["cd-pgc-name", "cd-pgc-desc", "cd-pgc-meta"], "between the name and the details");
      assert.equal(by["Bug tracker"].desc, "", "no description, no line");
      assert.deepEqual(by["Bug tracker"].order, ["cd-pgc-name", "cd-pgc-meta"]);
      assert.equal(by["Bea's notes"].desc, "Notes from Monday's meeting", "shared cards too");
      assert.ok(cards.every((c) => c.ic), "every card has its icon");
      // (A known word gets Coder's own icon; an unknown one, or none, the page icon.)
      const svgs = await page.$$eval(".cd-pages-box .cd-pgc-ic", (l) => l.map((x) => x.innerHTML));
      assert.notEqual(svgs[0], svgs[1], "chart and checklist (the list icon) differ");
      // (More icons, 2026-12-21: each card's word draws its own icon; an unknown word, the page icon.)
      const want = { pa: "chart", pb: "list", pc: "bug", pd: "calendar", pe: "map", pf: "game", pg: "page" };
      for (const [id, key] of Object.entries(want)) assert.equal(await page.$eval('.cd-pgc[data-pg="' + id + id.slice(1).repeat(9) + '"] .cd-pgc-ic', (e) => e.innerHTML.replace(/><\/(path|circle|rect)>/g, "/>")), ICONS[key], id + " → " + key);
      const box = await page.$eval('.cd-pgc[data-pg="pcccccccccc"] .cd-pgc-ic svg', (e) => { const s = getComputedStyle(e); return [e.getBoundingClientRect().width, s.stroke !== "none", e.getAttribute("stroke-width")]; });
      assert.deepEqual(box, [16, true, "2"], "same size and stroke as the rest of the set");
      const st = await page.$eval('.cd-pgc[data-pg="pbbbbbbbbbb"] .cd-pgc-desc', (e) => { const s = getComputedStyle(e); return { ws: s.whiteSpace, ov: s.textOverflow, size: s.fontSize, w: e.scrollWidth > e.clientWidth }; });
      assert.deepEqual([st.ws, st.ov, st.size], ["nowrap", "ellipsis", "13px"]);
      assert.ok(st.w, "a long description is cut with an ellipsis");
      const ic = await page.$eval(".cd-pgc-ic", (e) => { const s = getComputedStyle(e); return [s.width, s.height, s.borderRadius, s.borderStyle]; });
      assert.deepEqual(ic, ["30px", "30px", "8px", "none"]);
      if (theme === "light") assert.equal(await page.$eval(".cd-pgc-ic", (e) => getComputedStyle(e).backgroundColor), "rgb(245, 245, 245)");
      else assert.notEqual(await page.$eval(".cd-pgc-ic", (e) => getComputedStyle(e).backgroundColor), "rgb(245, 245, 245)", "dark: its own square");
      mkdirSync(SHOTS, { recursive: true });
      await page.waitForTimeout(600);
      await page.screenshot({ path: SHOTS + "pages-looks-1221-" + theme + ".png", fullPage: true });
      assert.deepEqual(errors, []);
      await page.context().close();
    }
  } finally { await browser.close(); }
});
