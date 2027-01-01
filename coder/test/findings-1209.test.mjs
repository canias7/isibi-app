// /code-review's findings card as Claude Code's (2026-12-09): severity in report_findings, the level the review ran at from the
// turn (not the model's), --max-findings <n|all|default> (capped at 32, remembered by the page), compact rows (short_summary,
// verdict, file link), and the card's Walk through in changes, Fix this one and Apply fixes. A real-browser card check.
// FINDINGS_SHOT=<file.png> saves a screenshot of the card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { checkReportFindings, cleanFinding, findingsText, REPORT_FINDINGS_PARAMS, REPORT_FINDINGS_DESCRIPTION, SEVERITIES } from "../container/coder-worktree.mjs";
import { slashTurn, reviewArgs, REPORT_WITH_FINDINGS } from "../src/coder-routes.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("F1 severity: in the schema and kept by the check; a wrong one is refused", () => {
  assert.deepEqual(SEVERITIES, ["important", "nit", "pre_existing"]);
  assert.deepEqual(REPORT_FINDINGS_PARAMS.properties.findings.items.properties.severity.enum, SEVERITIES);
  assert.match(REPORT_FINDINGS_DESCRIPTION, /severity \(important, nit or pre_existing/);
  const f = cleanFinding({ file: "a.js", line: 3, summary: "s", failure_scenario: "x", severity: "nit" });
  assert.equal(f.severity, "nit");
  assert.match(String(cleanFinding({ file: "a.js", summary: "s", failure_scenario: "x", severity: "minor" })), /severity must be/);
  const v = checkReportFindings({ findings: [{ file: "a.js", summary: "s", failure_scenario: "x", severity: "important" }] });
  assert.match(findingsText(v.args.findings), /\(important\)/);
});

test("F2 /code-review asks for severity and a report again with outcomes after fixes", () => {
  assert.match(REPORT_WITH_FINDINGS, /severity \(important, nit or pre_existing\)/);
  assert.match(REPORT_WITH_FINDINGS, /call report_findings again with every finding and its outcome/);
});

test("F3 the level typed and --max-findings, from the route", () => {
  assert.deepEqual(reviewArgs("medium --max-findings 5 src"), { level: "medium", max: "5", rest: "medium  src" });
  assert.equal(reviewArgs("--max-findings 99").max, "32");
  assert.equal(reviewArgs("--max-findings all").max, "all");
  assert.equal(reviewArgs("--max-findings default").max, "default");
  assert.equal(reviewArgs("src/").level, "");
  const t = slashTurn("/code-review low --max-findings 3", { local: true });
  assert.equal(t.level, "low"); assert.equal(t.review, true); assert.match(t.text, /Report at most 3 findings/);
  assert.doesNotMatch(t.text, /--max-findings/);
  assert.match(slashTurn("/review --max-findings all", { local: true }).text, /Report every finding that survives, up to 32/);
  assert.equal(slashTurn("/security-review", { local: true }).review, undefined);
});

test("F4 the card's level is the turn's, never the model's; the runner is told it", () => {
  const agent = read("../container/coder-agent.mjs");
  assert.match(agent, /reviewLevel = "", reviewMd = "", outputStyle = null(?:, [\w]+ = [^,}\n]+)* \} = \{\}\) \{/); // (later options may follow, 2026-12-19)
  assert.match(agent, /const ranAt = FINDING_LEVELS\.includes\(String\(reviewLevel \|\| ""\)\)/);
  assert.doesNotMatch(agent, /\.\.\.\(v\.args\.level \? \{ level: v\.args\.level \} : \{\}\) \}\);/);
  assert.match(read("../container/server.mjs"), /reviewLevel: !gloopy && typeof body\.reviewLevel === "string"/);
  const js = read("../public/coder.js");
  assert.match(js, /turn && turn\.review \? \{ reviewLevel: turn\.level \|\| S\.pick\.effort/);
  assert.match(js, /const MAXF_KEY = 'coder\.reviewMaxFindings'/);
});

test("F5 the stray code-mode note is gone from the parallel tools' comment", () => {
  assert.doesNotMatch(read("../container/coder-parallel.mjs"), /code mode/);
});

// ── The card in a real browser ─────────────────────────────────────────────────────────────────────────────────────
const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const at = Date.now();
const FINDINGS = { type: "findings", level: "medium", at, text: "", findings: [
  { file: "src/auth/login.js", line: 14, severity: "important", verdict: "CONFIRMED", category: "correctness", short_summary: "Open redirect through ?next=", summary: "The next parameter is followed without checking it stays on this site; use only paths that start with a single slash.", failure_scenario: "A link with ?next=https://evil.example sends a signed-in person to another site." },
  { file: "src/auth/session.js", line: 52, severity: "pre_existing", verdict: "PLAUSIBLE", category: "security", summary: "The session cookie is set without SameSite; add SameSite=Lax.", failure_scenario: "A form on another site posts to /logout with the person's cookie." },
  { file: "src/auth/login.test.js", severity: "nit", category: "test-coverage", short_summary: "No test for a missing next", summary: "Nothing tests a login without next; add one.", failure_scenario: "A later change that breaks the default redirect goes unnoticed.", outcome: "fixed" },
] };

test("F6 the card in the browser: level, severity, verdict, compact rows that open, file link, buttons", { skip: !chromium && "playwright not installed" }, async () => {
  const ORIGIN = "https://gofarther.test";
  const project = () => ({ id: "c1", title: "Login fix", where: "local", folder: "/work/app", cwd: "/work/app", status: "idle", mode: "default", turn: 1, at });
  const api = (method, p) => [200, {
    "GET /api/coder/github": { connected: true, login: "ana" },
    "GET /api/coder/projects": { projects: [project()] },
    "GET /api/coder/projects/c1": { ok: true, project: project(), events: [{ type: "user", text: "/code-review medium", at }, FINDINGS, { type: "answer", text: "Found 3 findings.", at }], messages: [] },
    "GET /api/coder/settings": { prefs: {} },
  }[method + " " + p] || {}];
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1000, height: 900 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route(ORIGIN + "/**", async (route) => {
      const u = new URL(route.request().url());
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
      const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto(ORIGIN + "/#/coder/c1", { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.CoderView && window.CoderView._state.projects); await page.evaluate(() => window.CoderView.split.open("c1")); // (a browser does not list a local chat: 2026-12-24)
    const card = page.locator(".cd-findings");
    await card.waitFor({ timeout: 15000 });
    assert.match(await card.locator(".cd-findings-h").innerText(), /Code review · 3 problems[\s\S]*A normal look/);
    const rows = card.locator(".cd-finding");
    assert.equal(await rows.count(), 3);
    const tops = await rows.locator("summary").allInnerTexts();
    assert.match(tops[0], /Important[\s\S]*Open redirect through \?next=[\s\S]*Confirmed[\s\S]*Works wrong/);
    assert.match(tops[1], /Was there before[\s\S]*The session cookie is set without SameSite[\s\S]*Likely/);
    assert.match(tops[2], /Small thing[\s\S]*No test for a missing next[\s\S]*fixed/i);
    // (Compact until opened: the full summary and the file link show on expand.)
    assert.equal(await rows.nth(0).locator(".cd-finding-file").isVisible(), false);
    await rows.nth(0).locator("summary").click();
    assert.equal(await rows.nth(0).locator(".cd-finding-file").innerText(), "src/auth/login.js:14");
    assert.match(await rows.nth(0).innerText(), /use only paths that start with a single slash/);
    assert.equal(await rows.nth(0).locator("[data-finding-fix]").innerText(), "Fix this one");
    await rows.nth(2).locator("summary").click();
    assert.equal(await rows.nth(2).locator("[data-finding-fix]").count(), 0, "a fixed finding has no Fix this one");
    assert.deepEqual(await card.locator(".cd-findings-a button").allInnerTexts(), ["Walk through in changes", "Apply fixes"]);
    if (process.env.FINDINGS_SHOT) await card.screenshot({ path: process.env.FINDINGS_SHOT });
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});
