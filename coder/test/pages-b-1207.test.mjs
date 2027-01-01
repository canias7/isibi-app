// PAGES B, 2026-12-07 (owner-approved list, matching Claude Code's Artifact tool):
//  2 an unchanged resend after an update was turned away is refused (merge, don't resend);
//  4 "Sort by" on the Pages page: last opened, last updated, name, newest;
//  6 after a Rewind, Coder is told to read a file again before publishing it;
//  7 an update whose local file is gone puts the last published version back there (nothing published);
//  8 a NUL character in a published page is warned about;
// 11 a public page asks once per conversation before it is changed;
// 21 no page-count limit;
// 22 a label over 60 characters is shortened, not refused;
// 23 preflight.js also runs against the open copy (the live version) on an update;
// 29 a publish retried with the same idempotency key makes no second version;
// 30 a publish rate limit: nothing published, and when to try again.
// Pictures (deviceScaleFactor 2): docs/screens/pages-b-1207-sort.png, docs/screens/pages-b-1207-public-ask.png.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { artifactNow, shortLabel as workerLabel, rawList } from "../src/coder-artifacts.mjs";
import { PUBLISH_RATE, UNCHANGED_RESEND, rateLimitedText } from "../src/coder-artifact-guards.mjs";
import { REWIND_REREAD } from "../src/coder-routes.mjs";
import { screensDir } from "./shots.mjs";
const R = await import("../container/coder-resources.mjs");

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = screensDir(); // (docs/screens only with UPDATE_SCREENS=1: test/shots.mjs)

function fakeBucket() {
  const m = new Map();
  return {
    m,
    async get(k) { if (!m.has(k)) return null; const v = m.get(k); return { text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v) : v).buffer }; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : String(v)); },
    async delete(k) { m.delete(k); },
    async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}
const ENV = { CODER_TOKEN_KEY: "k".repeat(40), CODER_USERS: "ana@test.dev", APP_ORIGIN: "https://gofarther.dev" };
const PAGE = "<!doctype html><html><head><title>Plan</title></head><body>one</body></html>";
const pub = (bucket, body, chat = "c1", now = Date.now()) => artifactNow(ENV, bucket, "u1", { kind: "coder" }, body, { chat, now });

function harness(files = {}, more = {}, bucket = fakeBucket(), chatId = "") {
  const out = [], cards = [], calls = [];
  const envApi = (b) => { calls.push(b); return artifactNow(ENV, bucket, "u1", { kind: "coder" }, b, { chat: "c1" }); };
  const h = {
    emit: (e) => out.push(e), reply: () => {}, deps: { envApi, ...(chatId ? { chatId } : {}) }, github: false, scrub: (x) => x, plain: (x) => x,
    readFile: async (_d, p) => (files[p] !== undefined ? { name: p, data: Buffer.from(files[p]).toString("base64") } : { error: "no such file: " + p }),
    ownRules: {}, wholeRule: () => false, canAsk: () => true,
    askOwner: async (cd) => { cards.push(cd); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: (t) => "asked " + t,
    approved: new Set(), seen: new Map(), readsOk: new Set(), netMode: () => "trusted", writeFile: async (p, c) => { files[p] = c; return {}; }, ...more,
  };
  let n = 0;
  const call = async (args) => { const before = out.length; const e = await R.resourceToolCall({ id: "t" + ++n, name: "artifact", args }, h); return out.slice(before).find((x) => x.type === "result") || e; };
  return { call, cards, files, h, bucket, calls };
}
const idOf = (r) => (/url (p[a-z0-9]{10})/.exec(String(r.output || r.text || "")) || [])[1];

test("PB2 an update turned away, then sent again unchanged from the same chat, is refused; a merged one goes", async () => {
  const b = fakeBucket();
  const a = await pub(b, { html: PAGE, title: "Plan" }, "chat-a");
  assert.equal((await pub(b, { html: PAGE.replace("one", "two"), title: "Plan", id: a.id, force: true }, "chat-b")).ok, true);
  const mine = PAGE.replace("one", "mine");
  const first = await pub(b, { html: mine, title: "Plan", id: a.id, base: 1 }, "chat-a");
  assert.equal(first.stale, true);
  const again = await pub(b, { html: mine, title: "Plan", id: a.id, base: 2 }, "chat-a");
  assert.equal(again.error, UNCHANGED_RESEND);
  assert.match(again.error, /Nothing was published/);
  const merged = await pub(b, { html: PAGE.replace("one", "two and mine"), title: "Plan", id: a.id, base: 2 }, "chat-a");
  assert.equal(merged.ok, true);
  assert.equal(merged.version, 3);
  assert.ok(!(await rawList(b, "u1"))[0].turnedAway, "cleared once published");
  // force: true still goes (the owner said to discard).
  await pub(b, { html: PAGE.replace("one", "x"), title: "Plan", id: a.id, force: true }, "chat-b");
  const f1 = await pub(b, { html: mine, title: "Plan", id: a.id, base: 3 }, "chat-a");
  assert.equal(f1.stale, true);
  assert.equal((await pub(b, { html: mine, title: "Plan", id: a.id, force: true }, "chat-a")).ok, true);
});

test("PB4 the Pages page keeps when each page was last opened, for Sort by", async () => {
  const { artifactPages } = await import("../src/coder-artifacts.mjs");
  const b = fakeBucket();
  const a = await pub(b, { html: PAGE, title: "Plan" });
  const post = (o) => artifactPages(new Request("https://x/api/coder/pages", { method: "POST", body: JSON.stringify(o) }), ENV, b, "u1");
  assert.equal((await (await post({ opened: a.id })).json()).ok, true);
  const list = await (await artifactPages(new Request("https://x/api/coder/pages"), ENV, b, "u1")).json();
  assert.ok(list.pages[0].opened > 0);
  assert.equal((await post({ opened: "pzzzzzzzzzz" })).status, 404);
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  for (const w of ["Last opened", "Last updated", "'Name'", "'Newest'", "pagesSortBy"]) assert.ok(js.includes(w), w);
});

test("PB6 a Rewind that restores code tells Coder to read a file again before publishing it", () => {
  assert.match(REWIND_REREAD, /read the file again/);
  const src = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.equal((src.match(/\+ REWIND_REREAD \+/g) || []).length, 2);
});

test("PB7 an update whose local file is gone restores the last published version there; nothing is published", async () => {
  const t = harness({ "a.html": PAGE });
  const id = idOf(await t.call({ file_path: "a.html" }));
  delete t.files["a.html"];
  const r = await t.call({ file_path: "a.html", url: id });
  assert.equal(r.code, 1);
  assert.match(r.output, /was not there, so the last published version \(1\) of “Plan” was restored to it\. Nothing was published\./);
  assert.equal(t.files["a.html"], PAGE);
  assert.equal((await rawList(t.bucket, "u1"))[0].version, 1);
  // A new page (no url) with no file: the plain error.
  const n = await t.call({ file_path: "gone.html" });
  assert.match(n.output, /no such file/);
});

test("PB8 a NUL character in a published page is warned about", async () => {
  const r = await pub(fakeBucket(), { html: PAGE.replace("one", "o\u0000ne"), title: "Plan" });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => /NUL byte/.test(w)), JSON.stringify(r.warnings));
});

test("PB11 a public page asks once per conversation before it is changed; another conversation asks again", async () => {
  const b = fakeBucket();
  const t = harness({ "a.html": PAGE }, {}, b, "chat-pb11");
  const id = idOf(await t.call({ file_path: "a.html" }));
  assert.equal(t.cards.length, 0, "a new private page from a typed prompt: no card");
  await t.call({ file_path: "a.html", url: id, public: true });
  assert.equal(t.cards.length, 1, "making it public asks");
  await t.call({ file_path: "a.html", url: id });
  await t.call({ file_path: "a.html", url: id });
  assert.equal(t.cards.length, 1, "then not again in this conversation");
  const other = harness({ "a.html": PAGE }, {}, b, "chat-pb11-other");
  await other.call({ file_path: "a.html", url: id, force: true });
  assert.equal(other.cards.length, 1, "another conversation asks before its first change");
  assert.match(other.cards[0].what, /on its public link, so anyone with the link can open it/);
  await other.call({ file_path: "a.html", url: id });
  assert.equal(other.cards.length, 1, "once");
});

test("PB21 no page-count limit: a 101st page is published", async () => {
  const b = fakeBucket();
  const list = Array.from({ length: 100 }, (_, i) => ({ id: "p" + String(i).padStart(10, "0"), title: "P" + i, version: 1, at: 1, updated: 1 }));
  await b.put("coder/u1/artifacts/pages.json", JSON.stringify(list));
  const r = await pub(b, { html: PAGE, title: "One more" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await rawList(b, "u1")).length, 101);
  const { readPages } = await import("../src/gloopy-pages.mjs");
  assert.equal((await readPages(b, "u1", "artifacts")).length, 101);
  for (const f of ["../src/coder-artifacts.mjs", "../container/coder-resources.mjs", "../public/coder.js"]) assert.ok(!/100 (pages|artifacts)/.test(readFileSync(new URL(f, import.meta.url), "utf8")), f);
});

test("PB22 a label over 60 characters is shortened, not refused", async () => {
  const long = "Draft for the legal team with all of the changes from the review on Friday";
  assert.ok(long.length > 60);
  for (const f of [R.shortLabel, workerLabel]) { const s = f(long); assert.ok(s.length <= 60, s); assert.ok(s.endsWith("…")); assert.ok(long.startsWith(s.slice(0, -1))); }
  assert.equal(R.shortLabel("Short"), "Short");
  assert.equal(R.artifactInputProblem({ file_path: "a.html", label: long }), "");
  const t = harness({ "a.html": PAGE });
  const r = await t.call({ file_path: "a.html", label: long });
  assert.equal(r.code, 0, r.output);
  const v = (await rawList(t.bucket, "u1"))[0].versions[0];
  assert.ok(v.label.length <= 60 && v.label.endsWith("…"), v.label);
});

test("PB23 on an update, the kept preflight.js runs against the open copy (the live version) too", async () => {
  const t = harness({ "a.html": PAGE, "preflight.js": "export default function (p) { if (p.open && /LOCKED/.test(p.html)) return { ok: false, message: 'the open copy is locked' }; return true; }" });
  const id = idOf(await t.call({ file_path: "a.html", files: { "preflight.js": "preflight.js" } }));
  assert.ok(id);
  // The live copy is not locked: an update goes.
  t.files["a.html"] = PAGE.replace("one", "LOCKED");
  const ok = await t.call({ file_path: "a.html", url: id });
  assert.equal(ok.code, 0, ok.output);
  // Now the open copy says LOCKED: the next update is refused, though the new page passes on its own.
  t.files["a.html"] = PAGE.replace("one", "three");
  const no = await t.call({ file_path: "a.html", url: id });
  assert.equal(no.code, 1);
  assert.match(no.output, /preflight\.js, run against the open copy of the page \(version 2\), stopped the publish: the open copy is locked\. Nothing was published\./);
});

test("PB29 a publish sent twice with the same key makes one version; the agent sends a key", async () => {
  const b = fakeBucket();
  const one = await pub(b, { html: PAGE, title: "Plan", idem: "pub-abcdef123456" });
  const two = await pub(b, { html: PAGE, title: "Plan", idem: "pub-abcdef123456" });
  assert.equal(two.id, one.id);
  assert.equal(two.replayed, true);
  assert.equal((await rawList(b, "u1")).length, 1);
  assert.equal((await rawList(b, "u1"))[0].version, 1);
  // And a dropped connection is tried once more, with the same key.
  const keys = [];
  let drops = 1;
  const t = harness({ "a.html": PAGE });
  const real = t.h.deps.envApi;
  t.h.deps.envApi = async (body) => { if (body.op === "publish") { keys.push(body.idem); if (drops-- > 0) { await real(body); throw new Error("connection reset"); } } return real(body); };
  const r = await t.call({ file_path: "a.html" });
  assert.equal(r.code, 0, r.output);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
  assert.equal((await rawList(t.bucket, "u1")).length, 1, "no duplicate");
});

test("PB30 the publish rate limit: nothing published, and when to try again", async () => {
  const b = fakeBucket();
  const now = 1_800_000_000_000;
  for (let i = 0; i < PUBLISH_RATE.max; i++) assert.equal((await pub(b, { html: PAGE, title: "P" + i }, "c1", now + i)).ok, true);
  const r = await pub(b, { html: PAGE, title: "Too many" }, "c1", now + 30_000);
  assert.equal(r.rateLimited, true);
  assert.equal(r.error, rateLimitedText(30));
  assert.match(r.error, /Nothing was published\. Try again in 30 seconds\./);
  assert.equal((await rawList(b, "u1")).length, PUBLISH_RATE.max);
  assert.equal((await pub(b, { html: PAGE, title: "Later" }, "c1", now + 61_000)).ok, true, "a minute later it goes");
  assert.equal(rateLimitedText(1), "error: publishing is rate limited: too many publishes in the last minute. Nothing was published. Try again in 1 second.");
});

// ── In the browser ────────────────────────────────────────────────────────────────────────────────────────────────────────
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
async function app(browser, api, where = "/pages") {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [], posts = [];
  page.on("pageerror", (e) => { if (!/Service worker is disabled/.test(String(e))) errors.push(String(e)); });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (u.pathname.startsWith("/page/")) return route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='font:40px Georgia;padding:40px'>" + u.pathname.slice(6, 9) + "</body>" });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const body = m === "POST" ? JSON.parse(route.request().postData() || "{}") : null; if (body) posts.push({ path: u.pathname, body }); return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u.pathname, body) || {}) }); }
    const file = path.join(PUB, ["/", "/pages"].includes(u.pathname) || u.pathname.startsWith("/c/") ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto("https://gofarther.test" + where, { waitUntil: "domcontentloaded" });
  return { page, errors, posts, ctx };
}

test("PB4 browser: Sort by orders the cards (last opened, last updated, name, newest)", { skip: !chromium && "playwright not installed" }, async () => {
  const H = 3600e3, now = Date.now();
  const L = (c) => "https://gofarther.test/page/" + c.repeat(22);
  const pages = [
    { id: "paaaaaaaaaa", title: "Budget", version: 2, at: now - 50 * H, updated: now - 2 * H, opened: now - 30 * H, link: L("a") },
    { id: "pbbbbbbbbbb", title: "Roadmap", version: 1, at: now - 5 * H, updated: now - 5 * H, opened: now - 1 * H, link: L("b") },
    { id: "pcccccccccc", title: "Atlas notes", version: 4, at: now - 20 * H, updated: now - 10 * H, link: L("c") },
  ];
  const api = (m, p) => (p === "/api/coder/pages" ? (m === "POST" ? { ok: true } : { ok: true, pages, types: [], shared: [] }) : p === "/api/coder/github" ? { connected: true, login: "ana" } : p === "/api/coder/projects" ? { projects: [] } : {});
  const browser = await chromium.launch();
  try {
    const { page, errors, posts } = await app(browser, api);
    await page.waitForSelector(".cd-pages-box .cd-pgc", { timeout: 15000 });
    const names = () => page.$$eval(".cd-pages-box .cd-pgc-name", (l) => l.map((b) => b.textContent));
    assert.equal(await page.$eval("#cdPgSort", (s) => s.value), "updated");
    assert.deepEqual(await page.$$eval("#cdPgSort option", (l) => l.map((o) => o.textContent)), ["Last opened", "Last updated", "Name", "Newest"]);
    assert.deepEqual(await names(), ["Budget", "Roadmap", "Atlas notes"]);
    await page.selectOption("#cdPgSort", "opened");
    assert.deepEqual(await names(), ["Roadmap", "Budget", "Atlas notes"]);
    await page.selectOption("#cdPgSort", "name");
    assert.deepEqual(await names(), ["Atlas notes", "Budget", "Roadmap"]);
    await page.selectOption("#cdPgSort", "newest");
    assert.deepEqual(await names(), ["Roadmap", "Atlas notes", "Budget"]);
    await page.selectOption("#cdPgSort", "opened");
    mkdirSync(SHOTS, { recursive: true });
    await page.waitForTimeout(500);
    await page.screenshot({ path: SHOTS + "pages-b-1207-sort.png" });
    // Opening a card notes it (last opened).
    await page.click('.cd-pgc[data-pg="pcccccccccc"] .cd-pgc-name');
    await page.waitForFunction(() => true);
    await page.waitForTimeout(300);
    assert.ok(posts.some((x) => x.body.opened === "pcccccccccc"), JSON.stringify(posts));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("PB11 browser: the public page's question card, drawn by the real page", { skip: !chromium && "playwright not installed" }, async () => {
  // The card's words come from the agent itself.
  const t = harness({ "plan.html": PAGE }, {}, fakeBucket(), "chat-pb11-shot");
  const first = harness({ "plan.html": PAGE }, {}, t.bucket, "chat-pb11-first");
  const id = idOf(await first.call({ file_path: "plan.html", public: true }));
  await t.call({ file_path: "plan.html", url: id, force: true });
  const cd = t.cards[0];
  assert.match(cd.what, /on its public link/);
  const at = Date.now();
  const card = { type: "permission", pid: "pp1", tool: "artifact", what: cd.what, why: cd.why, told: cd.told || "", at, ...(cd.rules ? { rules: cd.rules } : {}) };
  const project = () => ({ id: "c1", title: "Public plan", repo: "isibi/app", base: "main", branch: "work", status: "running", mode: "default", turn: 1, at });
  const api = (m, p) => p === "/api/coder/projects/c1/state" ? { running: true, events: [], next: 1, project: { ...project(), now: Date.now() } }
    : ({ "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/projects": { projects: [project()] }, "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Update the plan page.", at }, card], queue: [] }, "GET /api/coder/settings": { prefs: {} } })[m + " " + p] || {};
  const browser = await chromium.launch();
  try {
    const { page, errors } = await app(browser, api, "/");
    const el = page.locator('.cd-pl[data-perm="pp1"]');
    await el.waitFor({ timeout: 15000 });
    const text = await el.innerText();
    assert.match(text, /Change this public page\?/); assert.match(text, /Anyone with the link will see the change/);
    assert.ok(!/Always/.test(text), "no don't-ask-again on a public page");
    assert.ok(!/Claude|Anthropic/.test(text));
    mkdirSync(SHOTS, { recursive: true });
    await el.screenshot({ path: SHOTS + "pages-b-1207-public-ask.png" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
