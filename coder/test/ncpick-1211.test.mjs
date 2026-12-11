// THE NEW-CHAT PICKER AND THE PLAN / AUTO DROPDOWN (owner, 2026-12-11). Source checks on public/coder.js and coder.css.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("NCP1 picker: a GitHub repository tab and a small folder box that opens the folder picker", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /cd-nl-ptab is-cur[^']*'\s*\+\s*ICON\.gh\s*\+\s*'<span>GitHub repository/);
  assert.match(h, /id="cdNlOpenFolder"[^>]*aria-label="Open a folder on this computer"/);
  assert.match(h, /cd-nl-pplus/);
  assert.doesNotMatch(h, /Select folder to work in/);
  assert.match(JS, /on\('#cdNlOpenFolder', 'click', \(\) => \{.*chooseFolder\(\)/);
});

test("NCP2 picker: one card with Search repositories and thin rows; not connected stays greyed", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /cd-nl-pcard/);
  assert.match(h, /placeholder="Search, or type owner\/name/);
  assert.match(h, /data-clone=/);
  assert.match(h, /Connect GitHub to pick a repository/);
  assert.match(CSS, /\.cd-nl-prow \{[^}]*height: 36px/);
  assert.match(CSS, /\.cd-nl-pcard \{[^}]*width: 520px[^}]*border: 1px solid[^}]*border-radius: 14px/);
  assert.match(CSS, /\.cd-nl-pfold \{[^}]*width: 96px/);
  assert.match(CSS, /\.cd-nl-pfold svg \{[^}]*width: 34px/);
});

test("NCP3 mode: a dropdown with only Plan and Auto, no Manual", () => {
  const h = fn("localSwitchHTML");
  assert.match(h, /aria-haspopup="menu"/);
  assert.match(JS, /\['plan', 'Plan', 'Looks and plans first, changes nothing until you say go'\]/);
  assert.match(JS, /\['default', 'Auto', 'Works on its own, following your Tools page'\]/);
  assert.match(JS, /const LOCAL_SWITCH = \[\['default', 'Auto'\], \['plan', 'Plan'\]\];/);
  assert.match(CSS, /\.cd-mdd \{[^}]*bottom: calc\(100% \+ 6px\)/);
  assert.doesNotMatch(JS, /LOCAL_PLAN_TIP = 'Manual/);
});

test("NCP4 Auto is sent as the Tools-page mode; old Manual / Auto chats open as Auto; the key toggles Plan and Auto", () => {
  assert.match(fn("localChatMode"), /if \(m === 'auto'\) m = 'default';/);
  assert.match(fn("nextLocalMode"), /cur === 'plan' \? 'default' : 'plan'/);
  assert.match(JS, /await setChatMode\(plan \? 'plan' : 'default'\);/);
  assert.match(JS, /localSwitchHTML\('cdNlPlan', plan \? 'plan' : 'default', 'Manual', LOCAL_PLAN_TIP\)/);
});

test("NCP5 one model and effort button opens a Model / Effort menu; no old selects", () => {
  const h = fn("modelEffortHTML");
  assert.match(h, /id="cdModelEff"/);
  assert.match(h, /esc\(m\.name\) \+ ' · ' \+ esc\(EFFORT_NAME\[eff\]/);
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

test("NCP6 repository search: owner/name or a GitHub address not listed offers Open, with Enter", () => {
  const h = fn("nlPickHTML");
  assert.match(h, /placeholder="Search, or type owner\/name to open any public repository"/);
  assert.match(h, /None of your repositories match\./);
  assert.match(h, /id="cdNlOpenPublic" data-clone="/);
  assert.match(h, /Open <b>' \+ esc\(nlTypedRepo\(\)\) \+ '<\/b>/);
  assert.match(h, /public repository · Enter/);
  assert.match(fn("nlTypedRepo"), /rpName\(S\.nlRepoQ\)/);
  assert.match(JS, /on\('#cdNlRepoQ', 'keydown'[^\n]*nlBranchStep\(r\)/);
  assert.match(JS, /querySelectorAll\('\[data-clone\]'\)[^\n]*nlBranchStep/);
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
