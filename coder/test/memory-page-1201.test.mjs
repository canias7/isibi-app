// THE MEMORY PAGE, VIEW ONLY (owner, 2026-12-02; first built 2026-12-01 from the approved mockups): two tabs (Instructions /
// Rules, only the user's own; Auto memory, with a repository menu), a search, the list, and the open item on the right as
// plain read-only text. No boxes, no buttons to save, edit or delete, no "+ New", no file picker, no repository CODER.md
// line and no hint about the chat: all adding, changing and deleting happens through Coder in a chat.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import * as mem from "../src/coder-memory.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const fn = page.slice(page.indexOf("  // /memory, THE MEMORY PAGE"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));

// (2026-12-04, Coder is local only: a FOLDER's memory on this computer got one Edit button. 2026-12-05, the owner: gone again,
// the whole page is view only (test/leftovers-1205).
// The instructions, the rules, a folder's memories and a repository's saved memories: all view only.)
test("MP1 the page's source: view only, a local folder's memory too, no Edit, no inputs, counters, picker, hint or repository CODER.md line", () => {
  for (const w of ["Instructions / Rules", "Auto memory", "Repository", "No memories yet", "cd-mem-read", "Saved in <code>CODER.md</code>", "Saved in <code>rules.json</code>"]) assert.ok(fn.includes(w), w);
  for (const bad of [/<textarea/, /<input(?! class="cd-mem-search")/, /<select/, /cdMemSave|cdMemCancel|cdMemDel|cdMemNew|cdMemPick|cdMemEdit/, /Not saved(?!: )/, /New rule|New memory/, /Choose files/, /\/ 40,000|characters'\)/, /memory\/tree|memory\/repofile/, /View on GitHub|cdMemRepoFile|This repository/, /method: 'POST'/, /in a chat|ask Coder|Ask Coder/]) assert.doesNotMatch(fn, bad, String(bad));
  assert.doesNotMatch(fn, /Claude|Anthropic/);
  assert.match(css, /\.cd-mem-read \{ white-space: pre-wrap;/, "line breaks kept");
});

test("MP2 the Worker: GET only, memory counts per repository; the tree and repofile routes are gone", async () => {
  const b = { m: new Map(), get: async (k) => (b.m.has(k) ? { text: async () => b.m.get(k) } : null), put: async (k, v) => { b.m.set(k, String(v)); }, delete: async (k) => { b.m.delete(k); } };
  b.m.set("coder/u1/memory/ana__shop.files.json", JSON.stringify({ "user_one.md": "t" }));
  const r = await mem.memoryRoute(new Request("https://x.test/api/coder/memory?counts=ana/shop,ana/blog"), b, "u1", new URL("https://x.test/api/coder/memory?counts=ana/shop,ana/blog"));
  assert.deepEqual((await r.json()).counts, { "ana/shop": 1, "ana/blog": 0 });
  const p = await mem.memoryRoute(new Request("https://x.test/api/coder/memory", { method: "POST", body: "{}" }), b, "u1", new URL("https://x.test/api/coder/memory"));
  assert.equal(p.status, 405);
  assert.equal(mem.memoryTreeRoute, undefined); assert.equal(mem.repoFileRoute, undefined);
  assert.doesNotMatch(routes, /parts\[1\] === "tree"|parts\[1\] === "repofile"|memoryTreeRoute|repoFileRoute/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || "";

test("MP3 in the browser: tabs, a rule and the instructions open read-only, the Auto memory menu; no boxes or buttons", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "canias7/isibi-app", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  const personal = "Answer in short plain English.\nNever use jargon.";
  const rules = { "commit-style.md": "Short commit messages, start with a verb.", "api-errors.md": "---\npaths:\n  - \"src/api/**\"\n---\n\nEvery API error returns JSON with a message.\nNever leak a stack trace.", "tests.md": "---\npaths:\n  - \"test/**\"\n---\n\nEvery change ships with tests." };
  const stamp = (d) => new Date(Date.now() - d).toISOString();
  const edited = { "rule:api-errors.md": stamp(3 * 3600e3), personal: stamp(2 * 864e5) };
  const mems = {
    "canias7/isibi-app": { "feedback_commit_messages.md": "---\nname: Commit message length\ndescription: Always keep commit messages under 50 characters\ntype: feedback\nmodified: " + stamp(7200e3) + "\n---\n\nThe owner always wants short commit messages.\nUnder 50 characters.", "project_package_manager.md": "---\nname: Package manager\ndescription: Use pnpm, never npm.\ntype: project\nmodified: " + stamp(5 * 864e5) + "\n---\n\npnpm only." },
    "canias7/blog": {},
  };
  const posts = [];
  const api = (m, u, body) => {
    const p = u.pathname, q = u.searchParams;
    if (m !== "GET" && p.startsWith("/api/coder/memory")) { posts.push(p); return {}; }
    if (p === "/api/coder/memory") {
      if (q.get("counts")) return { ok: true, personal, personalRules: rules, edited, counts: Object.fromEntries(q.get("counts").split(",").map((r) => [r, Object.keys(mems[r] || {}).length])) };
      return { ok: true, personal, personalRules: rules, edited, memory: "", memoryFiles: mems[q.get("repo")] || {} };
    }
    if (p.startsWith("/api/coder/memory/")) { posts.push(p); return {}; }
    return ({
      "GET /api/coder/github": { connected: true, login: "canias7" },
      "GET /api/coder/github/repos": { repos: [{ repo: "canias7/isibi-app" }, { repo: "canias7/blog" }] },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Make a personal rule: API errors return JSON, for src/api", at }, { type: "note", text: "\u2713 Saved personal rule \u00b7 api-errors \u00b7 Applies to src/api/**", saved: { ok: true, verb: "Saved", what: "personal rule", name: "api-errors", applies: ["src/api/**"] }, at }, { type: "note", text: "\u2713 Deleted memory \u00b7 Package manager", saved: { ok: true, verb: "Deleted", what: "memory", name: "Package manager" }, at }, { type: "text", text: "Done. I saved it as a personal rule for src/api/**.", at }], queue: [] },
    }[m + " " + p] || {});
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 }, deviceScaleFactor: SHOTS ? 2 : 1, serviceWorkers: "block" });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on("pageerror", (e) => errors.push(String(e)));
    await pg.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(api(m, u, route.request().postData() || "")) });
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await pg.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await pg.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
    const shot = async (n) => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + ".png") }); };
    await pg.waitForFunction(() => /Done\. I saved it/.test(document.body.textContent), null, { timeout: 15000 });
    // The chat's cards.
    const cards = await pg.$$eval(".cd-savecard", (els) => els.map((e) => e.textContent));
    assert.deepEqual(cards, ["\u2713 Saved personal rule \u00b7 api-errors \u00b7 Applies to src/api/**", "\u2713 Deleted memory \u00b7 Package manager"]);
    await shot("4-chat-cards");
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory .cd-mem-item");
    const side = await pg.textContent(".cd-mem-side");
    for (const w of ["Instructions / Rules", "Auto memory", "Personal instructions", "Always", "Commit style", "Api errors", "src/api/**", "Tests", "test/**"]) assert.ok(side.includes(w), w + " in " + side);
    assert.ok(!/CLAUDE\.md|CODER\.md|Repository|New rule/.test(side), "no repository files, selector or + New on this tab");
    await pg.click('[data-mem="rule:api-errors.md"]');
    assert.equal(await pg.textContent(".cd-mem-head h2"), "Api errors");
    assert.equal(await pg.textContent(".cd-mem-info"), "Rule \u00b7 Applies to src/api/** \u00b7 Edited 3h ago \u00b7 Saved in rules.json as api-errors.md");
    assert.equal(await pg.$eval("#cdMemText", (e) => e.innerText), "Every API error returns JSON with a message.\nNever leak a stack trace.");
    const none = async () => { assert.equal(await pg.$$eval(".cd-memory textarea, .cd-memory select, .cd-memory input:not(#cdMemQ)", (x) => x.length), 0); assert.deepEqual(await pg.$$eval(".cd-memory button:not([data-tab]):not([data-mem]):not([data-repo]):not(#cdMemRepo)", (x) => x.map((b) => b.textContent)), []); assert.doesNotMatch(await pg.textContent(".cd-memory"), /Not saved|\bSave\b|Cancel|Delete|\bEdit\b|New rule|New memory|Choose files|40,000|ask Coder|in a chat|View on GitHub/); };
    await none();
    await shot("1-rule-open");
    await pg.click('[data-mem="personal"]');
    assert.equal(await pg.textContent(".cd-mem-info"), "Instructions \u00b7 Used in every chat, every project \u00b7 Edited 2d ago \u00b7 Saved in CODER.md");
    assert.equal(await pg.$eval("#cdMemText", (e) => e.innerText), personal);
    await none();
    await shot("2-instructions-open");
    await pg.click('[data-tab="auto"]');
    assert.match(await pg.textContent("#cdMemRepo"), /canias7\/isibi-app/);
    assert.equal(await pg.$("#cdMemRepoFile"), null, "no repository instructions line");
    await pg.click('[data-mem="mem:feedback_commit_messages.md"]');
    assert.match(await pg.textContent(".cd-mem-info"), /^Feedback \u00b7 Edited 2h ago \u00b7 Saved in feedback_commit_messages\.md$/);
    assert.equal(await pg.$eval("#cdMemText", (e) => e.innerText), "The owner always wants short commit messages.\nUnder 50 characters.");
    await pg.click("#cdMemRepo");
    await pg.waitForFunction(() => /No memories yet/.test(document.querySelector(".cd-mem-menu").textContent));
    assert.match(await pg.textContent(".cd-mem-menu"), /canias7\/isibi-app\s*2 memories/);
    await none();
    await shot("3-auto-memory-selector");
    await pg.click('[data-repo="canias7/blog"]');
    await pg.waitForFunction(() => /No memories yet in canias7\/blog/.test(document.querySelector(".cd-mem-list").textContent));
    assert.deepEqual(posts, [], "the page sends no changes");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
