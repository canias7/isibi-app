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
// (Since 2026-12-16 the page edits the files too, owner: "SURE LET IT EDIT TOO": memedit-1216.test.mjs. What stays out: a
// picker, a counter, "New memory", the Worker's copies.)
test("MP1 the page's source: a local folder's memory too; no counters, picker, hint or repository CODER.md line", () => {
  for (const w of ["Instructions / Rules", "Auto memory", "Folder", "No memories yet", "cd-mem-read", "homeAt('CODER.md')", "homeAt('rules/' + n)", "On this computer"]) assert.ok(fn.includes(w), w);
  for (const bad of [/<input(?! class="cd-mem-search"| type="checkbox" class="cd-switch" role="switch"| class="cd-mem-name")/, /<select/, /cdMemPick/, /Not saved(?!: )/, /New memory/, /Choose files/, /\/ 40,000|characters'\)/, /memory\/tree|memory\/repofile/, /View on GitHub|cdMemRepoFile|This repository/, /in a chat|ask Coder|Ask Coder/]) assert.doesNotMatch(fn, bad, String(bad));
  // (Posts: a repository's list, Automatic memory's switch, and Edit on a cloud file, 2026-12-24. Nothing else.)
  assert.deepEqual((fn.match(/.*method: 'POST'.*/g) || []).map((l) => /op: 'list'/.test(l) ? "list" : /autoMemoryEnabled/.test(l) ? "switch" : /op: 'write'.*was: e\.was/.test(l) ? "edit repository" : /item: o.*was: e\.was/.test(l) ? "edit" : l), ["list", "switch", "edit repository", "edit"]);
  assert.doesNotMatch(fn, /Claude|Anthropic/);
  assert.match(css, /\.cd-mem-read \{ white-space: pre-wrap;/, "line breaks kept");
});

test("MP2 the Worker: a save must name its file (Edit, 2026-12-24), memory counts per repository; the tree and repofile routes are gone", async () => {
  const b = { m: new Map(), get: async (k) => (b.m.has(k) ? { text: async () => b.m.get(k) } : null), put: async (k, v) => { b.m.set(k, String(v)); }, delete: async (k) => { b.m.delete(k); } };
  b.m.set("coder/u1/memory/ana__shop.files.json", JSON.stringify({ "user_one.md": "t" }));
  const r = await mem.memoryRoute(new Request("https://x.test/api/coder/memory?counts=ana/shop,ana/blog"), b, "u1", new URL("https://x.test/api/coder/memory?counts=ana/shop,ana/blog"));
  assert.deepEqual((await r.json()).counts, { "ana/shop": 1, "ana/blog": 0 });
  const p = await mem.memoryRoute(new Request("https://x.test/api/coder/memory", { method: "POST", body: "{}" }), b, "u1", new URL("https://x.test/api/coder/memory"));
  assert.equal(p.status, 400); assert.equal(b.m.size, 1, "nothing written");
  assert.equal(mem.memoryTreeRoute, undefined); assert.equal(mem.repoFileRoute, undefined);
  assert.doesNotMatch(routes, /parts\[1\] === "tree"|parts\[1\] === "repofile"|memoryTreeRoute|repoFileRoute/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || "";

test("MP3 in the browser: the chat's saved cards; the Memory page (no desktop app) says the files are on the computer, shows no cloud copy, no boxes or buttons", { skip: !chromium && "playwright not installed" }, async () => {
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
  const posts = [], asked = [];
  const api = (m, u, body) => {
    const p = u.pathname, q = u.searchParams;
    asked.push(p);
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
    // (Since 2026-12-16 the page shows only files on this computer, through the desktop app: in a plain browser it says so,
    // and the account's old cloud copy (this fake Worker's /memory) is never asked for or shown. nocloudmem-1216.test.mjs
    // has the page in the desktop app.)
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory .cd-mem-list");
    const side = await pg.textContent(".cd-mem-side");
    for (const w of ["Instructions / Rules", "Auto memory", "Your instructions and rules are files on your computer. Open the desktop app to see them."]) assert.ok(side.includes(w), w + " in " + side);
    assert.ok(!/Answer in short plain English|Commit style|Repository|New rule/.test(side), "no cloud copy, no repository selector, no + New");
    const none = async () => { assert.equal(await pg.$$eval(".cd-memory textarea, .cd-memory select, .cd-memory input:not(#cdMemQ):not(#cdMemAuto)", (x) => x.length), 0); assert.deepEqual(await pg.$$eval(".cd-memory button:not([data-tab]):not([data-mem]):not([data-folder]):not(#cdMemRepo)", (x) => x.map((b) => b.textContent)), []); };
    await none();
    await shot("1-instructions-browser");
    await pg.click('[data-tab="auto"]');
    assert.match(await pg.textContent(".cd-mem-list"), /Open the desktop app to see it\./);
    assert.equal(await pg.$("#cdMemRepo"), null, "no repository menu");
    assert.equal(await pg.$('[data-repo]'), null);
    await none();
    await shot("2-auto-memory-browser");
    assert.deepEqual(asked.filter((x) => x.startsWith("/api/coder/memory")), [], "the Worker's /memory is not asked");
    assert.deepEqual(posts, [], "the page sends no changes");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
