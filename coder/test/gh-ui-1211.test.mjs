// NO GITHUB BUTTONS IN THE UI (owner, 2026-12-11): GitHub's work is done by Coder through the GitHub connector's tools.
//   GU1  The chat: no GitHub card (Push, Create PR, Pull, the pull request's row with Auto-fix, "GitHub has newer changes"),
//        no "Pull request #N" in the header, no "#N" in Recents; the Recents kind icons stay.
//   GU2  Connect and Disconnect GitHub live on the Connectors page only; its row is there when not connected (Connect) and
//        says "Used in cloud chats."; Repositories and Settings have neither.
//   GU3  Repositories in the sidebar is greyed out while GitHub isn't connected; a click opens Connectors.
//   GU4  Settings > GitHub: Code review and Auto-fix, On/Off per repository (/gh-auto/review, /gh-auto/autofix-repo).
//   (GU5, the Worker keeping it and acting on a failed check: gh-cloud-1224.test.mjs.)
//   GU6-GU8 In Chromium: the Connectors page (Connect when not connected, Disconnect when connected), the greyed
//        Repositories item, and Settings' per-repository switches.
import { test } from "node:test";
import * as ROWS from "../container/coder-toolchoices.mjs";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");

test("GU1 the chat has no GitHub buttons, pull request link or #N; the kind icons stay", () => {
  for (const gone of ["function lprGitHubHTML", "function lprPrRowHTML", "function lprGh", "function ghaAutofix", 'id="cdLprGh"', 'id="cdGhBehind"', "GitHub has newer changes",
    'data-lpr="push"', 'data-lpr="pull"', 'data-lpr="autofix"', "btn('pr', 'Create PR')", 'class="cd-pr"', "gf-prn", "localCall('POST', '/git/push'", "localCall('POST', '/git/pull'"])
    assert.equal(PAGE.includes(gone), false, gone);
  for (const gone of [".cd-lpr-gh ", ".cd-lpr-prrow", ".cd-lpr-tog", ".cd-lpr-mi", ".cd-pr {"]) assert.equal(CSS.includes(gone), false, gone);
  assert.match(PAGE, /const kindIcon = \(x\) =>/);
  assert.match(PAGE, /kindIcon\(x\) \+/);
});

test("GU2 Connect/Disconnect GitHub only on the Connectors page; its text says where it is used", () => {
  const conn = PAGE.slice(PAGE.indexOf("  async function showConnectors("), PAGE.indexOf("  async function showConnectors(") + 40000);
  assert.match(conn, /data-act="ghon" id="cxGhConnect"/);
  assert.match(conn, /data-act="ghoff">Disconnect<\/button>/);
  assert.match(conn, /Used in cloud chats\./);
  assert.doesNotMatch(PAGE, /cloud chats, which are paused\. Built in/);
  for (const gone of ['id="cdRpConnect"', 'id="cdRpDisconnect"', 'id="cdSetGhOn"', 'id="cdSetGhOff"']) assert.equal(PAGE.includes(gone), false, gone);
});

test("GU3 the Repositories item is gone (owner, 2026-12-11); greyed nav items keep their look", () => {
  assert.equal(PAGE.includes('id="cdSideRepos"'), false);
  assert.match(CSS, /\.gf-nav\.is-off[^{]*\{ opacity: \.5; \}/);
});

test("GU4 Settings > GitHub: Code review and Auto-fix per repository", () => {
  assert.match(PAGE, /data-' \+ kind \+ '-repo="/);
  assert.match(PAGE, /set\('review', el\.getAttribute\('data-rv-repo'\)/);
  assert.match(PAGE, /set\('autofix-repo', el\.getAttribute\('data-af-repo'\)/);
});

// ── In Chromium ──
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.GHUI_SHOT || "";
const shot = async (p, name) => { if (!SHOT) return; mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, "gh-ui-" + name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
async function site(browser, st) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block" });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github/start") { st.started++; return j({ ok: true, url: "https://gofarther.test/?github=connected" }); }
      if (m === "POST" && u.pathname === "/api/coder/github/disconnect") { st.connected = false; return j({ ok: true }); }
      if (u.pathname === "/api/coder/github") return j(st.connected ? { ok: true, connected: true, login: "ana" } : { ok: true, connected: false });
      if (u.pathname === "/api/coder/github/repos") return j({ repos: [{ repo: "ana/shop" }, { repo: "ana/blog" }] });
      if (u.pathname === "/api/coder/connectors") return j({ connectors: [], catalog: [], later: [] });
      if (u.pathname === "/api/coder/tool-choices") return j({ github: ROWS.SHOWN_GITHUB_ROWS || ROWS.GITHUB_ROWS, choices: {} });
      if (u.pathname === "/api/coder/gh-auto" && m === "GET") return j({ ok: true, chats: {}, review: st.review, autofix: st.autofix, events: [], on: false, waiting: [] });
      if (m === "POST" && u.pathname === "/api/coder/gh-auto/autofix-repo") { const b = JSON.parse(req.postData()); if (b.on) st.autofix[b.repo] = { on: true }; else delete st.autofix[b.repo]; st.posts.push(["autofix-repo", b]); return j({ ok: true, autofix: st.autofix }); }
      if (m === "POST" && u.pathname === "/api/coder/gh-auto/review") { const b = JSON.parse(req.postData()); if (b.on) st.review[b.repo] = { on: true }; else delete st.review[b.repo]; st.posts.push(["review", b]); return j({ ok: true, review: st.review }); }
      if (u.pathname === "/api/coder/projects") return j({ projects: [], cloud: true });
      if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
      return j({});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, errors };
}
const withBrowser = async (fn) => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };
const fresh = (o) => ({ connected: false, started: 0, review: {}, autofix: {}, posts: [], ...o });

test("GU6 browser: not connected, Connectors has GitHub's Connect, which starts the sign-in", skip, () => withBrowser(async (browser) => {
  const st = fresh();
  const { p, errors } = await site(browser, st);
  await p.goto("https://gofarther.test/plugins/connectors", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cxGhRow #cxGhConnect", { timeout: 10000 });
  assert.match(await p.textContent("#cxGhRow"), /Used in cloud chats\./);
  await shot(p, "connectors-not-connected");
  await Promise.all([p.waitForURL(/github=connected|\/$/, { timeout: 10000 }), p.click("#cxGhConnect")]);
  assert.equal(st.started, 1);
  assert.deepEqual(errors, []);
}));

test("GU7 browser: connected, Connectors shows GitHub Connected; its page has its tools and Disconnect, which asks and disconnects", skip, () => withBrowser(async (browser) => {
  const st = fresh({ connected: true });
  const { p, errors } = await site(browser, st);
  await p.goto("https://gofarther.test/plugins/connectors", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cxGhRow .cx-conn", { timeout: 15000 });
  await p.click("#cxGhRow");
  await p.waitForSelector('.cx-ghpanel [data-act="ghoff"]');
  const text = await p.textContent(".cx-ghpanel");
  assert.match(text, /Used in cloud chats that work on a repository\./);
  assert.match(text, /Push branch/);
  await shot(p, "connectors-github");
  await p.click('.cx-ghpanel [data-act="ghoff"]');
  await p.click(".cd-sure .cd-sure-yes");
  for (let i = 0; i < 100 && st.connected; i++) await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(st.connected, false);
  assert.deepEqual(errors, []);
}));

// (Since 2026-12-13 on Plugins > Connectors > GitHub: GitHub left Settings, and its old route opens Connectors.)
test("GU8 browser: Connectors > GitHub has per-repository Code review and Auto-fix; each saves on its own", skip, () => withBrowser(async (browser) => {
  const st = fresh({ connected: true, review: { "ana/shop": { on: true } } });
  const { p, errors } = await site(browser, st);
  await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "github" })));
  await p.click("#cxGhRow", { timeout: 10000 });
  await p.waitForSelector('[data-gh-repo-row="ana/shop"]', { timeout: 10000 });
  assert.equal(await p.$("#cdSetGhOn"), null); assert.equal(await p.$("#cdSetGhOff"), null);
  assert.equal(await p.$eval('[data-rv-repo="ana/shop"]', (s) => [s.getAttribute("role"), s.checked].join()), "switch,true");
  assert.equal(await p.$eval('[data-af-repo="ana/shop"]', (s) => s.checked), false);
  await p.click('[data-af-repo="ana/shop"]');
  await p.waitForFunction(() => document.querySelector('[data-af-repo="ana/shop"]') && document.querySelector('[data-af-repo="ana/shop"]').checked);
  assert.deepEqual(st.posts[0], ["autofix-repo", { repo: "ana/shop", on: true }]);
  await p.waitForSelector('#cdSetRvPick option[value="ana/blog"]', { state: "attached", timeout: 10000 });
  await p.selectOption("#cdSetRvPick", "ana/blog");
  await p.waitForSelector('[data-gh-repo-row="ana/blog"]');
  assert.equal(await p.$eval('[data-rv-repo="ana/blog"]', (s) => s.checked), false);
  await shot(p, "settings-github");
  if (SHOT) { await p.setViewportSize({ width: 1280, height: 1500 }); await p.locator("#cdSetRvBox").scrollIntoViewIfNeeded(); await shot(p, "github-whole"); }
  assert.deepEqual(errors, []);
}));

test("GU9 the new-chat picker: no separate Connect GitHub; without GitHub a Connect GitHub card starts the sign-in (2026-12-13)", () => {
  assert.equal(PAGE.includes('id="cdNlGhConnect"'), false);
  assert.equal(PAGE.includes("data-nl-ghc"), false);
  assert.match(PAGE, /class="cd-nl-ghcard" id="cdNlGhCard" data-nl-ghoff>/);
  assert.match(PAGE, /class="cd-nl-ghcard-btn" id="cdNlGhOff" data-nl-ghoff>Connect GitHub</);
  // (The + Repository menu's greyed item went with + Repository, 2026-12-11.)
  assert.match(PAGE, /on\('\[data-nl-ghoff\]', 'click', \(e\) => \{ e\.stopPropagation\(\); S\.nlMenu = ''; connectGithub\(\); \}\);/);
  assert.match(CSS, /#gfApp \.cd-nl-ghcard \{/);
  assert.match(PAGE, /id="cdNlOpenFolder"/);
});

test("GU10 the Connect GitHub card reads plainly (2026-12-13)", () => {
  assert.equal(PAGE.split("<b>Connect your GitHub account</b><span>Then pick any of your repositories to work on.</span>").length - 1, 1);
  assert.equal(PAGE.includes("Connect GitHub to pick a repository"), false, "the old greyed row is gone");
});
