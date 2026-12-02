// THE MEMORY PAGE REBUILT (owner-approved mockups, 2026-12-01): two tabs (Instructions / Rules, only the user's own; Auto
// memory, with a repository menu), the open item's text in an editable box with "Not saved", Save and Cancel, the same
// limits on the page and the Worker, a rule's "Applies to" as chips or picked from a repository's files (the tree route),
// saved as the `paths:` front matter the machine already reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { memoryRoute, memoryTreeRoute, repoFileRoute, rulePathsOf, treePaths, PERSONAL_MAX, NAME_MAX, APPLIES_MAX, DESC_MAX, RULES_MAX, TREE_MAX } from "../src/coder-memory.mjs";
import { ruleParts } from "../container/server.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const routes = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
const fn = page.slice(page.indexOf("  // /memory, THE MEMORY PAGE"), page.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON"));
function fakeBucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); }, delete: async (k) => { m.delete(k); } };
}
const req = (method, body) => new Request("https://x.test/api/coder/memory", { method, ...(body ? { body: JSON.stringify(body), headers: { "content-type": "application/json" } } : {}) });
const url = new URL("https://x.test/api/coder/memory");

test("MP1 Worker limits: 40,000 characters for instructions, rules and memories; names 60; Applies to 500; description 200; 50 rules", async () => {
  assert.equal(PERSONAL_MAX, 40000); assert.equal(NAME_MAX, 60); assert.equal(APPLIES_MAX, 500); assert.equal(DESC_MAX, 200); assert.equal(RULES_MAX, 50);
  const b = fakeBucket();
  let r = await memoryRoute(req("POST", { personal: "x".repeat(40000) }), b, "u1", url); assert.equal(r.status, 200);
  r = await memoryRoute(req("POST", { personal: "x".repeat(40001) }), b, "u1", url); assert.equal(r.status, 400); assert.match((await r.json()).error, /40,000 characters/);
  r = await memoryRoute(req("POST", { rule: "a".repeat(61) + ".md", text: "x" }), b, "u1", url); assert.equal(r.status, 400); assert.match((await r.json()).error, /60 characters/);
  r = await memoryRoute(req("POST", { rule: "big.md", text: "x".repeat(40001) }), b, "u1", url); assert.equal(r.status, 400);
  const many = Array.from({ length: 60 }, (_, i) => "  - \"src/folder" + i + "/**\"").join("\n");
  r = await memoryRoute(req("POST", { rule: "wide.md", text: "---\npaths:\n" + many + "\n---\n\nx" }), b, "u1", url); assert.equal(r.status, 400); assert.match((await r.json()).error, /Applies to/);
  for (let i = 0; i < 50; i++) await memoryRoute(req("POST", { rule: "r" + i + ".md", text: "x" }), b, "u1", url);
  r = await memoryRoute(req("POST", { rule: "one-more.md", text: "x" }), b, "u1", url); assert.equal(r.status, 400); assert.match((await r.json()).error, /up to 50 personal rules/);
  r = await memoryRoute(req("POST", { rule: "r0.md", text: "changed" }), b, "u1", url); assert.equal(r.status, 200, "a rule already there can still change");
  const mem = (f) => memoryRoute(req("POST", { repo: "ana/shop", memory: { name: "N", description: "", type: "feedback", text: "t", ...f } }), b, "u1", url);
  assert.equal((await mem({ name: "n".repeat(61) })).status, 400);
  assert.equal((await mem({ description: "d".repeat(201) })).status, 400);
  assert.equal((await mem({ text: "t".repeat(40001) })).status, 400);
  assert.equal((await mem({})).status, 200);
});

test("MP2 Worker: memory counts per repository for the Auto memory menu", async () => {
  const b = fakeBucket();
  await memoryRoute(req("POST", { repo: "ana/shop", memory: { name: "One", description: "", type: "user", text: "t" } }), b, "u1", url);
  const r = await memoryRoute(req("GET"), b, "u1", new URL("https://x.test/api/coder/memory?counts=ana/shop,ana/blog"));
  assert.deepEqual((await r.json()).counts, { "ana/shop": 1, "ana/blog": 0 });
});

test("MP3 the tree route: paths only, capped at 5,000, only for a repository GitHub shows the user", async () => {
  assert.equal(TREE_MAX, 5000);
  const big = Array.from({ length: 6000 }, (_, i) => ({ path: "f" + i, type: "blob", sha: "s", url: "u" }));
  assert.equal(treePaths(big).length, 5000);
  assert.deepEqual(treePaths([{ path: "src", type: "tree", sha: "x" }, { path: "src/a.js", type: "blob", size: 3 }, { path: "m", type: "commit" }]), [{ path: "src", dir: true }, { path: "src/a.js", dir: false }]);
  const calls = [];
  const gh = async (p) => { calls.push(p); if (p === "/repos/ana/shop") return { ok: true, data: { default_branch: "trunk" } }; if (p.startsWith("/repos/ana/shop/git/trees/trunk?recursive=1")) return { ok: true, data: { tree: [{ path: "src", type: "tree" }] } }; return { ok: false, status: 404 }; };
  let r = await memoryTreeRoute(gh, "ana/shop");
  assert.deepEqual(await r.json(), { ok: true, repo: "ana/shop", paths: [{ path: "src", dir: true }], cut: false });
  r = await memoryTreeRoute(gh, "eve/secret"); assert.equal(r.status, 404);
  r = await memoryTreeRoute(gh, "../x/y"); assert.equal(r.status, 400);
  assert.match(routes, /parts\[0\] === "memory" && parts\[1\] === "tree"[\s\S]{0,300}userToken\(env, bucket, uid[\s\S]{0,300}memoryTreeRoute\(\(p\) => ghRead\(t\.token, p/);
});

test("MP4 the paths front matter the page writes is the one the machine reads", () => {
  const m = /const memRuleText = \(pats, text\) => ([^\n]+);/.exec(page);
  const memRuleText = eval("(pats, text) => " + m[1]);
  const t = memRuleText(["src/api/**", "README.md"], "Validate input.");
  assert.equal(t, "---\npaths:\n  - \"src/api/**\"\n  - \"README.md\"\n---\n\nValidate input.");
  assert.deepEqual(rulePathsOf(t), ["src/api/**", "README.md"]);
  assert.deepEqual(ruleParts(t).globs, ["src/api/**", "README.md"]);
  assert.equal(memRuleText([], "Always."), "Always.");
});

test("MP5 the page's source: two tabs, only personal items, no repository files, limits, no on/off switch", () => {
  for (const w of ["Instructions / Rules", "Auto memory", "Yours. Used in every repository. Instructions are saved in <code>CODER.md</code>, rules in <code>rules.json</code>.", "● Not saved", "Choose files for this rule", "Use these", "Every file (always)", "(the folder and everything in it)", "Leave empty for every file. Or pick folders and files, and Coder follows this rule only while working on them.", "Limit reached. Typing stops here; make it shorter or split it into another rule.", "No memories yet"]) assert.ok(fn.includes(w), w);
  assert.match(fn, /const MEM_LIM = \{ text: 40000, name: 60, applies: 500, desc: 200 \};/);
  assert.match(fn, /addEventListener\('paste'/);
  assert.doesNotMatch(fn, /memfile|autoMemoryEnabled|cdMemAuto|CLAUDE\.md|Where/, "no repository files and no on/off switch");
  assert.doesNotMatch(fn, /Claude|Anthropic/);
  assert.match(css, /\.cd-mem-box\.full, \.cd-mem-field\.full \{ border-color: #dc2626; \}/);
});

test("MP7 the repository's instructions file for the Auto memory tab: CODER.md, else AGENTS.md, else none; never CLAUDE.md", async () => {
  const mk = (has) => async (p) => {
    if (p === "/repos/ana/shop") return { ok: true, data: { default_branch: "trunk" } };
    const f = /\/contents\/([^?]+)\?ref=trunk$/.exec(p);
    return f && has.includes(f[1]) ? { ok: true, data: { type: "file" } } : { ok: false, status: 404 };
  };
  const file = async (has) => (await (await repoFileRoute(mk(has), "ana/shop")).json()).file;
  assert.equal(await file(["CODER.md", "AGENTS.md"]), "CODER.md");
  assert.equal(await file(["AGENTS.md", "CLAUDE.md"]), "AGENTS.md");
  assert.equal(await file(["CLAUDE.md"]), "");
  assert.equal((await repoFileRoute(mk([]), "eve/secret")).status, 404);
  assert.match(routes, /parts\[0\] === "memory" && parts\[1\] === "repofile"[\s\S]{0,300}userToken\(env, bucket, uid[\s\S]{0,300}repoFileRoute\(/);
});

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.MEM_SHOTS || "";

test("MP6 in the browser: tabs, editable box with Not saved and Save, a new rule with chips and the picker, the limit, the Auto memory menu", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test", at = Date.now();
  const project = { id: "c1", title: "Shop", repo: "canias7/isibi-app", base: "main", branch: "coder/c1", status: "idle", mode: "auto", turn: 1, at };
  let personal = "Answer in short plain English. Never use jargon.";
  const rules = { "commit-style.md": "Short commit messages, start with a verb.", "tests.md": "---\npaths:\n  - \"test/**\"\n---\n\nEvery change ships with tests.\nRun them before you push.", "ui-changes.md": "---\npaths:\n  - \"public/**\"\n---\n\nShow a screenshot for every UI change." };
  const stamp = (d) => new Date(Date.now() - d).toISOString();
  const mems = {
    "canias7/isibi-app": { "feedback_commit_messages.md": "---\nname: Commit message length\ndescription: Always keep commit messages under 50 characters\ntype: feedback\nmodified: " + stamp(7200e3) + "\n---\n\nThe owner always wants short commit messages.", "project_screens.md": "---\nname: Screenshots\ndescription: Show a screenshot for every UI change.\ntype: project\nmodified: " + stamp(5 * 864e5) + "\n---\n\nx" },
    "canias7/blog": {},
  };
  const posts = [];
  const api = (m, u, body) => {
    const p = u.pathname, q = u.searchParams;
    if (m === "POST" && p === "/api/coder/memory") {
      const b = JSON.parse(body); posts.push(b);
      if ("personal" in b) { personal = b.personal; return { ok: true, personal }; }
      if ("rule" in b) { if (b.text) rules[b.rule] = b.text; else delete rules[b.rule]; return { ok: true, personalRules: rules }; }
      return { ok: true };
    }
    if (p === "/api/coder/memory/repofile") return { ok: true, repo: q.get("repo"), branch: "main", file: q.get("repo") === "canias7/isibi-app" ? "CODER.md" : "" };
    if (p === "/api/coder/memory/tree") return { ok: true, repo: q.get("repo"), paths: [{ path: "README.md", dir: false }, { path: "public", dir: true }, { path: "src", dir: true }, { path: "src/api", dir: true }, { path: "src/api/orders.js", dir: false }, { path: "src/api/users.js", dir: false }, { path: "src/pages", dir: true }, { path: "test", dir: true }], cut: false };
    if (p === "/api/coder/memory") {
      if (q.get("counts")) return { ok: true, personal, personalRules: rules, counts: Object.fromEntries(q.get("counts").split(",").map((r) => [r, Object.keys(mems[r] || {}).length])) };
      return { ok: true, personal, personalRules: rules, memory: "", memoryFiles: mems[q.get("repo")] || {} };
    }
    return ({
      "GET /api/coder/github": { connected: true, login: "canias7" },
      "GET /api/coder/github/repos": { repos: [{ repo: "canias7/isibi-app" }, { repo: "canias7/blog" }] },
      "GET /api/coder/projects": { projects: [project] },
      "GET /api/coder/projects/c1": { project, events: [{ type: "user", text: "Hi", at }, { type: "text", text: "Hello.", at }], queue: [] },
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
    await pg.waitForFunction(() => /Hello\./.test(document.body.textContent), null, { timeout: 15000 });
    await pg.fill("#cdIn", "/memory");
    await pg.press("#cdIn", "Enter");
    await pg.waitForSelector(".cd-memory .cd-mem-item");
    const side = await pg.textContent(".cd-mem-side");
    for (const w of ["Instructions / Rules", "Auto memory", "Personal instructions", "Always", "Commit style", "Tests", "test/**", "Ui changes", "public/**", "＋ New rule"]) assert.ok(side.includes(w), w + " in " + side);
    assert.ok(!/CLAUDE\.md|Repository/.test(side), "no repository files or selector on this tab");
    // Open a rule: its text is right there in a box, no Edit button.
    await pg.click('[data-mem="rule:tests.md"]');
    assert.match(await pg.textContent(".cd-mem-info"), /Rule · Applies to test\/\*\* · Saved in rules\.json as tests\.md/);
    assert.equal(await pg.inputValue("#cdMemText"), "Every change ships with tests.\nRun them before you push.");
    assert.match(await pg.textContent("#cdMemCount"), /^56 \/ 40,000 characters$/);
    assert.equal(await pg.$("#cdMemSave"), null);
    await shot("1-rule-open");
    await pg.click("#cdMemText"); await pg.press("#cdMemText", "End"); await pg.keyboard.type("\nNever skip a failing test.");
    assert.match(await pg.textContent("#cdMemState"), /● Not saved/);
    await pg.waitForSelector("#cdMemSave");
    await shot("2-typing-not-saved");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\. New messages use it\./.test(document.querySelector(".cd-memory").textContent));
    assert.match(rules["tests.md"], /^---\npaths:\n  - "test\/\*\*"\n---\n\nEvery change[\s\S]*Never skip a failing test\.$/);
    assert.match(await pg.textContent("#cdMemState"), /Saved/);
    // A new rule: name, chips typed by hand and picked from the repository's files.
    await pg.click("#cdMemNew");
    assert.match(await pg.getAttribute("#cdMemChipIn", "placeholder"), /Every file \(always\)/);
    await pg.fill("#cdMemName", "API checks");
    await pg.fill("#cdMemChipIn", "lib/*.mjs"); await pg.press("#cdMemChipIn", "Enter");
    await pg.fill("#cdMemText", "Validate every input before it reaches the database.");
    await pg.click("#cdMemPick");
    await pg.waitForSelector('[data-dir="src"]');
    await pg.click('[data-dir="src"]');
    await pg.check('[data-pick="src/api/**"]');
    assert.match(await pg.textContent(".cd-mem-picked"), /src\/api\/\*\* \(the folder and everything in it\)/);
    assert.match(await pg.inputValue("#cdMemTreeRepo"), /canias7\/isibi-app/);
    await shot("4-picker-open");
    await pg.click("#cdMemPickYes");
    await shot("3-new-rule");
    await pg.click("#cdMemSave");
    await pg.waitForFunction(() => /Saved\./.test(document.querySelector(".cd-memory").textContent));
    assert.equal(rules["api-checks.md"], "---\npaths:\n  - \"lib/*.mjs\"\n  - \"src/api/**\"\n---\n\nValidate every input before it reaches the database.");
    // The limit: the box stops at 40,000 and turns red.
    await pg.click('[data-mem="personal"]');
    assert.match(await pg.textContent(".cd-mem-info"), /Instructions · Used in every chat, every repository · Saved in CODER\.md/);
    assert.equal(await pg.getAttribute("#cdMemText", "maxlength"), "40000");
    await pg.$eval("#cdMemText", (el) => { el.focus(); el.select(); });
    await pg.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "y".repeat(45000)); document.querySelector("#cdMemText").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
    assert.equal((await pg.inputValue("#cdMemText")).length, 40000);
    assert.match(await pg.textContent("#cdMemFull"), /Limit reached\. Typing stops here/);
    assert.ok(await pg.$eval("#cdMemBox", (el) => el.classList.contains("full")));
    await pg.$eval("#cdMemText", (el) => { el.scrollTop = el.scrollHeight; });
    await shot("5-limit-reached");
    await pg.click("#cdMemCancel");
    assert.equal(await pg.inputValue("#cdMemText"), personal);
    // Auto memory: the repository menu, starting on the chat's repository.
    await pg.click('[data-tab="auto"]');
    assert.match(await pg.textContent("#cdMemRepo"), /canias7\/isibi-app/);
    await pg.waitForFunction(() => /View on GitHub/.test(document.querySelector("#cdMemRepoFile").textContent));
    assert.equal(await pg.textContent("#cdMemRepoFile"), "This repository\u2019s instructions: CODER.md · View on GitHub · To change it, ask Coder in a chat.");
    assert.equal(await pg.getAttribute("#cdMemRepoFile a", "href"), "https://github.com/canias7/isibi-app/blob/main/CODER.md");
    assert.ok((await pg.textContent(".cd-mem-list")).includes("Commit message length"));
    await pg.click('[data-mem="mem:feedback_commit_messages.md"]');
    assert.match(await pg.textContent(".cd-mem-info"), /Feedback · Edited 2h ago · Saved in feedback_commit_messages\.md/);
    assert.deepEqual(await pg.$$eval("#cdMemType option", (o) => o.map((x) => x.textContent)), ["Feedback", "About you", "Project", "Reference"]);
    await shot("6-auto-memory");
    await pg.click("#cdMemRepo");
    await pg.waitForFunction(() => /No memories yet/.test(document.querySelector(".cd-mem-menu").textContent));
    assert.match(await pg.textContent(".cd-mem-menu"), /canias7\/isibi-app\s*2 memories/);
    await shot("7-auto-memory-selector-open");
    await pg.click('[data-repo="canias7/blog"]');
    await pg.waitForFunction(() => /No memories yet in canias7\/blog/.test(document.querySelector(".cd-mem-list").textContent));
    await pg.waitForFunction(() => /has no CODER\.md\. To add one, ask Coder in a chat\./.test(document.querySelector("#cdMemRepoFile").textContent));
    assert.equal(await pg.$("#cdMemAuto"), null, "no on/off switch");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
