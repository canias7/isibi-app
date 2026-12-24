// THE NEW-CHAT PICKER AND THE PLAN / AUTO DROPDOWN (owner, 2026-12-11). Source checks on public/coder.js and coder.css.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("NCP1 picker: a GitHub repository tab and a small folder box that opens the folder picker", () => {
  const h = fn("nlPickHTML");
  // (The tab reads "owner/repo · branch" once picked, 2026-12-12; "GitHub repository" before.)
  assert.match(h, /cd-nl-ptab is-cur[^\n]*ICON\.gh \+ \(sum \|\| '<span>GitHub repository<\/span>'\)/);
  assert.match(h, /id="cdNlOpenFolder"[^>]*aria-label="Open a folder on this computer"/);
  assert.match(h, /cd-nl-pplus/);
  assert.doesNotMatch(h, /Select folder to work in/);
  assert.match(JS, /on\('#cdNlOpenFolder', 'click', \(\) => \{.*chooseFolder\(\)/);
});

test("NCP2 picker: one card with Search repositories and thin rows; not connected shows the Connect GitHub card", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /cd-nl-pcard/);
  assert.match(h, /placeholder="Search your repositories"/);
  assert.match(h, /data-clone=/);
  assert.match(h, /Connect your GitHub account/);
  assert.match(CSS, /\.cd-nl-prow \{[^}]*height: 36px/);
  assert.match(CSS, /\.cd-nl-pcard \{[^}]*width: 520px[^}]*border: 1px solid[^}]*border-radius: 14px/);
  assert.match(CSS, /\.cd-nl-pfold \{[^}]*width: 96px/);
  assert.match(CSS, /\.cd-nl-pfold svg \{[^}]*width: 34px/);
});

test("NCP3 mode: a dropdown with Manual, Plan and Auto (Manual back, the owner 2026-12-15)", () => {
  const h = fn("localSwitchHTML");
  assert.match(h, /aria-haspopup="menu"/);
  assert.match(JS, /\['plan', 'Plan', 'Looks and plans first, changes nothing until you say go'\]/);
  // (Manual is back, the owner 2026-12-15: the menu offers Manual, Plan and Auto.)
  assert.match(JS, /\['default', 'Manual', 'Asks before each action your Permissions page sets to Ask'\]/);
  assert.match(JS, /\['auto', 'Auto', 'Works on its own; the safety checker stops risky/);
  assert.match(CSS, /\.cd-mdd \{[^}]*bottom: calc\(100% \+ 6px\)/);
  assert.match(JS, /LOCAL_PLAN_TIP = 'Manual: Coder asks before each action/);
});

test("NCP4 Manual, Plan and Auto (the owner 2026-12-15): an old Accept edits chat opens as Manual; the key goes Manual, Plan, Auto; the new-chat screen sends its picked mode", () => {
  assert.match(fn("localChatMode"), /if \(m === 'acceptEdits'\) m = 'default';/);
  assert.match(fn("nextLocalMode"), /cur === 'default' \? 'plan' : cur === 'plan' && !S\.autoOff \? 'auto' : 'default'/);
  assert.match(JS, /await setChatMode\(plan \? 'plan' : nlMode\);/);
  assert.match(JS, /localSwitchHTML\('cdNlPlan', nlm, 'Manual', cloud \? CLOUD_PLAN_TIP : LOCAL_PLAN_TIP\)/);
});

test("NCP5 one model and effort button opens a Model / Effort menu; no old selects", () => {
  const h = fn("modelEffortHTML");
  assert.match(h, /id="cdModelEff"/);
  // (Its words, "Grok 4.7 · Low", from the page's one label function since live fix 1215: the Background window uses it too.)
  assert.match(h, /esc\(modelEffortLabel\(m\.id, eff\)\)/);
  assert.match(JS, /const modelEffortLabel = \(id, effort\) => modelNameOf\(id\) \+ \(effort \? ' · ' \+ \(EFFORT_NAME\[effort\]/);
  assert.match(h, /cd-mdd-h">Model/);
  assert.match(h, /cd-mdd-sep/);
  assert.match(h, /cd-mdd-h">Effort/);
  assert.match(h, /filter\(\(e\) => e !== 'max'\)/);
  assert.match(JS, /EFFORT_HINT = \{ low: 'fastest', medium: 'balanced', high: 'thinks longer', xhigh: 'thinks longest' \}/);
  assert.doesNotMatch(JS, /<select id="cdModel"|<select id="cdEffort"/);
  assert.match(JS, /on\('\[data-me-effort\]', 'click'[^\n]*S\.pick = \{ \.\.\.S\.pick, effort:[^\n]*savePick\(\)/);
  assert.match(JS, /modelEffortHTML\(m\) \+\s*\n\s*localSwitchHTML\('cdNlPlan'/);
  assert.match(CSS, /\.cd-mdd-me \{ width: 220px; \}/);
  assert.match(JS, /e\.key === 'Escape' && \(S\.ctxOpen \|\| S\.mddOpen\)/);
});

test("NCP6 public repository: its own band under the list with an input and Open; the search only filters your own", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /placeholder="Search your repositories"/);
  assert.match(h, /class="cd-nl-ppub" id="cdNlPubForm"><label for="cdNlPubIn">Or open any public repository/);
  assert.match(h, /placeholder="owner\/name or GitHub link"/);
  assert.match(h, />Open<\/button>/);
  assert.doesNotMatch(JS, /None of your repositories match|nlTypedRepo/);
  assert.match(JS, /on\('#cdNlPubForm', 'submit'[^\n]*rpName\(S\.nlPubQ\)[^\n]*Write it as owner\/name, or paste its GitHub link\.[^\n]*nlBranchStep\(r\)/);
  assert.match(fn("nlRepoList"), /includes\(q\)/);
  assert.match(CSS, /\.cd-nl-ppub \{[^}]*background: #faf9f7; border-top: 1px solid/);
  assert.match(CSS, /\.cd-nl-plist \{[^}]*max-height: clamp\(/);
});

test("NCP7 footer: Don't see a repository? and Add repositories on GitHub, only with an install link", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /S\.github && S\.github\.install \? '<div class="cd-nl-pfoot"><span>Don’t see a repository\?<\/span><a href="' \+ esc\(S\.github\.install\) \+ '" target="_blank"/);
  assert.match(h, /Add repositories on GitHub ↗/);
});

test("NCP8 the Repositories page and its sidebar item are gone; rpName stays", async () => {
  assert.doesNotMatch(JS, /function showRepos|cdSideRepos|repositories: '\/repositories'/);
  assert.match(JS, /function rpName\(v\)/);
  const { APP_PATHS } = await import("../src/coder-page.mjs");
  assert.ok(!APP_PATHS.includes("/repositories"));
});

test("NCP9 no push access says so plainly, for a push and a pull request", async () => {
  const G = await import("../container/local-git.mjs");
  assert.equal(G.noPushText("a/b"), "You can't push to a/b. It isn't your repository.");
  assert.ok(G.noPushAccess("remote: Permission to a/b.git denied to someone."));
  assert.ok(!G.noPushAccess("could not read Username"));
  const run = async (cmd, args) => {
    const a = args.join(" ");
    if (a === "remote get-url origin") return { code: 0, out: "https://github.com/a/b.git", err: "" };
    if (a.startsWith("push")) return { code: 128, out: "", err: "remote: Permission to a/b.git denied to x.\nfatal: unable to access: The requested URL returned error: 403" };
    if (a.startsWith("rev-parse --abbrev-ref HEAD") || a === "branch --show-current") return { code: 0, out: "coder/x\n", err: "" };
    if (a.includes("is-inside-work-tree")) return { code: 0, out: "true\n", err: "" };
    if (a.startsWith("symbolic-ref")) return { code: 0, out: "origin/main\n", err: "" };
    return { code: 0, out: "", err: "" };
  };
  const r = await G.localPushNow(run, { chat: "x", auth: async () => ({ token: "t" }) });
  assert.equal(r.ok, false);
  assert.match(r.why, /You can't push to a\/b\. It isn't your repository\./);
  const GH = await import("../src/coder-github.mjs");
  const f = async (url, o) => ({ ok: false, status: o && o.method === "POST" ? 403 : 200, json: async () => (o && o.method === "POST" ? { message: "Resource not accessible by integration" } : []), headers: new Headers() });
  const p = await GH.openPullRequest("t", "a/b", { head: "coder/x", base: "main", title: "t", body: "" }, f);
  assert.equal(p.why, "You can't push to a/b. It isn't your repository.");
});

// ── In the browser: the card never reaches the message box, at 960x600 and 1280x800 (owner, 2026-12-11) ──
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOT = process.env.NCPICK_SHOT || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const DESK = "window.__clones = []; window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '0123456789abcdef0123456789abcdef', platform: 'linux', signedIn: true }), recent: async () => [], clone: async (r) => { window.__clones.push(r); return { path: '/home/ana/.coder/repos/' + r.replace('/', '__') }; }, choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), call: async () => ({ status: 200, body: { ok: true } }) } };";
const REPOS = Array.from({ length: 12 }, (_, i) => ({ repo: "ana/repo-" + i }));
async function newChat(browser, w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(DESK);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github") return j({ ok: true, connected: true, login: "ana" });
      if (u.pathname === "/api/coder/github/repos") return j({ repos: REPOS, install: "https://github.com/apps/x/installations/new" });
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
  await p.waitForSelector("#cdNlRepoList .cd-nl-prow", { timeout: 15000 });
  return { p, errors };
}
for (const [w, h] of [[960, 600], [1280, 800]]) {
  test("NCP10 browser " + w + "x" + h + ": the card's bottom stays above the message box; the list scrolls", skip, async () => {
    const browser = await chromium.launch();
    try {
      const { p, errors } = await newChat(browser, w, h);
      const r = await p.evaluate(() => { const c = document.querySelector(".cd-nl-pcard").getBoundingClientRect(), f = document.querySelector("#cdNlForm").getBoundingClientRect(), l = document.querySelector("#cdNlRepoList"); return { card: c.bottom, box: f.top, scrolls: l.scrollHeight > l.clientHeight, foot: !!document.querySelector(".cd-nl-pfoot"), pub: !!document.querySelector("#cdNlPubIn") }; });
      assert.ok(r.card <= r.box, "card bottom " + r.card + " above box top " + r.box);
      assert.ok(r.scrolls && r.foot && r.pub);
      if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, "ncpick-" + w + "x" + h + ".png") }); }
      // A name that can't be read says so; a good one goes to the branch step.
      await p.fill("#cdNlPubIn", "not a repo"); await p.press("#cdNlPubIn", "Enter");
      await p.waitForSelector("#cdNlPubErr");
      await p.fill("#cdNlPubIn", "https://github.com/octo/hello"); await p.click("#cdNlPubOpen");
      await p.waitForFunction(() => /octo\/hello/.test(((document.querySelector("#cdNlBr") || document.querySelector("#cdNlGhPicked")) || {}).textContent || "") || (window.__clones || []).includes("octo/hello"), null, { timeout: 10000 });
      if (SHOT) { await p.click("#cdNlBrBack").catch(() => {}); await p.click("#cdPlanSw").catch(() => {}); }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}

test("NCP11 an open GitHub chat: repository and branch under the box as plain text, no folder chip, none in the top bar", () => {
  const h = fn("ghLineHTML");
  assert.match(h, /id="cdGhLine">' \+ ICON\.gh \+ ellSpan\(repo\)/);
  assert.match(h, /prIcon\(repo, br\)/);
  assert.doesNotMatch(h, /cd-pick|<button|▾/);
  assert.match(JS, /S\.project && !GLOOPY && !localGhRepo\(S\.project\) \? dirChipHTML\(\)/);
  assert.match(JS, /\(p\.where === 'local' \|\| !p\.repo \? ''\n\s*: '<span class="cd-repo-bar"/);
  assert.match(JS, /var chatBranchNow = \(p\) => \(p && S\.lpr && S\.lpr\.id === p\.id && S\.lpr\.changes && S\.lpr\.changes\.branch\)/);
  assert.doesNotMatch(CSS, /\.cd-ghline-br \{[^}]*(border|background)/);
});

test("NCP12 pull request status icons in GitHub's colors; the sidebar shows them for GitHub chats only", () => {
  for (const c of ["#1a7f37", "#8250df", "#cf222e", "#8c959f"]) assert.ok(JS.includes(c), c);
  for (const k of ["none", "draft", "open", "merged", "closed"]) assert.match(JS, new RegExp("\\b" + k + ": '<svg class=\"cd-pr-ic is-" + k + "\""));
  assert.match(JS, /if \(!k \|\| k\.kind !== 'github'\) return '';/);
  assert.match(fn("prOf"), /Date\.now\(\) - c\.at > 60000/);
  assert.match(fn("prOf"), /call\('\/github\/pulls\?repo='/);
});

test("NCP13 the Worker's pull request statuses: newest per branch, merged, closed, draft, open; other forks left out", async () => {
  const { prStatuses } = await import("../src/coder-github.mjs");
  const data = [
    { number: 9, state: "open", draft: true, head: { ref: "coder/a", repo: { full_name: "ana/shop" } } },
    { number: 8, state: "closed", merged_at: "2026-12-01", head: { ref: "coder/b", repo: { full_name: "ana/shop" } } },
    { number: 7, state: "closed", merged_at: null, head: { ref: "coder/c", repo: { full_name: "ana/shop" } } },
    { number: 6, state: "open", head: { ref: "main2", repo: { full_name: "ana/shop" } } },
    { number: 5, state: "open", head: { ref: "coder/a", repo: { full_name: "ana/shop" } } },
    { number: 4, state: "open", head: { ref: "x", repo: { full_name: "bob/shop" } } },
  ];
  const f = async (url) => { assert.match(String(url), /\/repos\/ana\/shop\/pulls\?state=all/); return new Response(JSON.stringify(data), { status: 200 }); };
  assert.deepEqual(await prStatuses("t", "ana/shop", f), [
    { branch: "coder/a", number: 9, state: "draft" }, { branch: "coder/b", number: 8, state: "merged" },
    { branch: "coder/c", number: 7, state: "closed" }, { branch: "main2", number: 6, state: "open" }]);
  const R = readFileSync(new URL("../src/coder-routes.mjs", import.meta.url), "utf8");
  assert.match(R, /what === "pulls" && request\.method === "GET"/);
});
