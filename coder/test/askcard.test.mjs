// Coder's approval card as design 16 (the owner, 2026-11-24): one quiet indented line, the tool's icon (GitHub's mark for
// GitHub's tools), a short label with a grey line under it, pills "Allow ↵", "Always for <scope>", "Deny esc". Real clicks and
// keys: Allow, Always (Cmd/Ctrl+Enter), Esc, a reply typed in the box (deny and tell Coder), the diff toggle, the answered line.
// ASKCARD_SHOTS=<folder> also saves screenshots, light and dark.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PUB = new URL("../public/", import.meta.url).pathname;
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const SHOTS = process.env.ASKCARD_SHOTS || "";

const at = Date.now();
const BASH = { type: "permission", pid: "pbash", tool: "bash", lines: ["npm install express"], desc: "Install express", why: "Coder wants to run a command that changes the project.", rules: ["Bash(npm install *)"], at };
const PR = { type: "permission", pid: "ppr", tool: "pull_request", what: "Open a pull request: Fix login redirect loop", why: "Coder wants to use pull_request.", at };
const EDIT = { type: "permission", pid: "pedit", tool: "edit", path: "src/auth/login.js", change: { kind: "update", lines: ["@@ -12,3 +12,4 @@", " const next = params.get('next');", "-if (next) redirect(next);", "+if (next && next.startsWith('/')) redirect(next);", "+else redirect('/home');"] }, why: "Do you want to make this edit to src/auth/login.js?", rules: ["Edit(src/**)"], at };

async function openPage(browser, cards, { dark = false, scale = 0 } = {}) {
  const ORIGIN = "https://gofarther.test";
  const st = { answers: [], out: [] };
  const project = () => ({ id: "c1", title: "Login fix", repo: "isibi/app", base: "main", branch: "fix/login-redirect", status: "running", mode: "default", turn: 1, at });
  const api = (method, p, body) => {
    if (method === "POST" && /\/answer$/.test(p)) { const a = JSON.parse(body || "{}"); st.answers.push(a); st.out.push({ type: "permanswer", pid: a.pid, choice: a.choice, ...(a.comment ? { comment: a.comment } : {}), at: Date.now() }); return [200, { ok: true }]; }
    if (p === "/api/coder/projects/c1/state") { const ev = st.out.splice(0); return [200, { running: true, events: ev, next: 1, project: { ...project(), now: Date.now() } }]; }
    if (p === "/api/coder/projects/c1/env") return [200, { envId: "e1", name: "Work", isDefault: false, script: "", vars: [], secrets: [], network: { mode: "trusted", hosts: [], defaults: true }, repos: ["isibi/app"] }];
    return [200, {
      "GET /api/coder/github": { connected: true, login: "ana" },
      "GET /api/coder/projects": { projects: [project()] },
      "GET /api/coder/projects/c1": { project: project(), events: [{ type: "user", text: "Fix the login redirect and open a pull request.", at }, ...cards], queue: [] },
      "GET /api/coder/settings": { prefs: {} },
    }[method + " " + p] || {}];
  };
  const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 820 }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", deviceScaleFactor: scale || (SHOTS ? 2 : 1) });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.route(ORIGIN + "/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) { const [status, j] = api(route.request().method(), u.pathname, route.request().postData()); return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(j) }); }
    const file = path.join(PUB, u.pathname === "/" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  await page.goto(ORIGIN + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".cd-pl.is-live, .cd-ask.is-live", { timeout: 15000 });
  return { page, st, errors, ctx };
}
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const line = (page, pid) => page.locator('.cd-pl[data-perm="' + pid + '"]');
// Answered: the quiet line, or no card at all after Allow once (as in Claude Code, 2026-12-04).
const answered = (page, pid) => page.waitForFunction((pid) => { const c = document.querySelector('.cd-pl[data-perm="' + pid + '"]'); return !c || !!c.querySelector('.is-done .cd-pl-ans, .cd-pl-ans') && c.classList.contains('is-done'); }, pid, { timeout: 15000 });

test("AC1 design 16: the line, its pills and the always scope; a click on Allow answers yes and the card goes", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of SHOTS ? [false, true] : [false]) {
      const { page, st, errors, ctx } = await openPage(browser, [BASH], { dark });
      const l = line(page, "pbash");
      assert.match(await l.locator(".cd-pl-t").innerText(), /^Run npm install express$/);
      assert.match(await l.locator(".cd-pl-d").innerText(), /Install express/);
      assert.deepEqual(await l.locator(".cd-pl-btn").evaluateAll((bs) => bs.map((b) => [b.dataset.permChoice, b.querySelector("span").textContent, b.querySelector("kbd") ? b.querySelector("kbd").textContent : ""])), [["yes", "Allow", "↵"], ["always", "Always for npm install *", ""], ["no", "Deny", "esc"]]);
      assert.equal(await l.locator('[data-perm-choice="always"]').innerText(), "Always for npm install *");
      // (While Coder works, the box queues a message and the card stays: queue-card-1202.test.mjs. No "reply to deny" hint.)
      assert.equal(await page.locator(".cd-permhint").count(), 0);
      assert.equal(await page.locator(".cd-pl .cd-perm-q, .cd-pl .cd-perm-note").count(), 0, "no old question line or note box");
      await shot(page, "bash-" + (dark ? "dark" : "light"));
      await l.locator('[data-perm-choice="yes"]').click();
      await answered(page, "pbash");
      assert.deepEqual(st.answers.map((a) => a.choice), ["yes"]);
      await page.waitForFunction(() => !document.querySelector('.cd-pl[data-perm="pbash"]')); // allowed once: the card goes, as in Claude Code
      assert.equal(await page.locator(".cd-permhint").count(), 0);
      await shot(page, "answered-" + (dark ? "dark" : "light"));
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

test("AC2 keys: Enter allows, Cmd/Ctrl+Enter always (its scope in the answered line), Esc denies; several cards wait at once", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, st, errors } = await openPage(browser, [BASH, PR, EDIT]);
    assert.equal(await page.locator(".cd-pl.is-live").count(), 3);
    await line(page, "pbash").focus(); await page.keyboard.press("Control+Enter");
    await answered(page, "pbash");
    assert.match(await page.locator('.cd-pl[data-perm="pbash"] .cd-pl-ans').innerText(), /^Always allowed for npm install \*$/);
    await line(page, "ppr").focus(); await page.keyboard.press("Escape");
    await answered(page, "ppr");
    assert.equal(await page.locator('.cd-pl[data-perm="ppr"] .cd-pl-ans').innerText(), "Denied");
    await line(page, "pedit").focus(); await page.keyboard.press("Enter");
    await answered(page, "pedit");
    assert.deepEqual(st.answers.map((a) => [a.pid, a.choice]), [["pbash", "always"], ["ppr", "no"], ["pedit", "yes"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AC3 the GitHub line has GitHub's mark; a reply typed in the box while Coder works leaves it waiting", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of SHOTS ? [false, true] : [false]) {
      const { page, st, errors, ctx } = await openPage(browser, [PR], { dark });
      const l = line(page, "ppr");
      assert.equal(await l.locator(".cd-pl-t").innerText(), "Create pull request Fix login redirect loop");
      assert.equal(await l.locator(".cd-pl-ic.is-gh svg path").count(), 1);
      assert.equal(await l.locator('[data-perm-choice="always"]').count(), 0, "no rule from the server: no Always");
      await shot(page, "github-pr-" + (dark ? "dark" : "light"));
      if (dark) { await ctx.close(); continue; }
      // (A reply typed in the box while Coder works no longer answers the card: queue-card-1202.test.mjs.)
      await page.click("#cdIn");
      await page.keyboard.type("Make it a draft first");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(400);
      assert.deepEqual(st.answers, []);
      assert.equal(await page.locator('.cd-pl.is-live[data-perm="ppr"]').count(), 1);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

test("AC4 a file edit: Show changes opens the diff under the line and Hide changes closes it; it stays answerable", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const dark of SHOTS ? [false, true] : [false]) {
      const { page, st, errors, ctx } = await openPage(browser, [EDIT], { dark });
      const l = line(page, "pedit");
      // (The file ask, 2026-12-11: the file's name, its counts and Show changes on one line; a plain question under it.)
      assert.match(await l.locator(".cd-pl-t").innerText(), /^Edit login\.js\s*·\s*\+2 −1 lines\s*Show changes$/);
      assert.equal(await l.locator(".cd-pl-q").innerText(), "Change this file in this chat's folder?");
      assert.equal(await l.locator(".cd-perm-pre").count(), 0);
      await l.locator("[data-perm-open]").click();
      await page.waitForSelector('.cd-pl[data-perm="pedit"] .cd-perm-pre');
      assert.equal(await l.locator(".cd-dl-add").count(), 2);
      assert.equal(await l.locator("[data-perm-open]").innerText(), "Hide changes");
      await shot(page, "edit-diff-" + (dark ? "dark" : "light"));
      await l.locator("[data-perm-open]").click();
      await page.waitForFunction(() => !document.querySelector('.cd-pl[data-perm="pedit"] .cd-perm-pre'));
      await l.locator('[data-perm-choice="always"]').click();
      await answered(page, "pedit");
      assert.deepEqual(st.answers.map((a) => a.choice), ["always"]);
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// Esc on Coder's question card skips it, like its Skip (owner, 2026-12-07; as Claude Code does): from a choice, from the Other box
// and from the Notes box, as Esc denies anywhere on an approval card. Grok is then told the owner did not answer.
const ASKQ = { type: "question", pid: "pq", questions: [{ header: "Layout", text: "Which layout?", previews: true, options: [{ label: "Grid", description: "Cards", preview: "[ ][ ]" }, { label: "List", description: "Rows", preview: "----" }] }], at };
test("AC5 Esc on a question card skips it, from a choice, the Other box or the Notes box", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    for (const where of [".cd-ask-row input[value='0']", ".cd-ask-in", ".cd-ask-note"]) {
      const { page, st, errors, ctx } = await openPage(browser, [ASKQ]);
      const stops = [];
      page.on("request", (r) => { if (/\/stop$/.test(new URL(r.url()).pathname)) stops.push(r.url()); });
      await page.locator(".cd-ask.is-live .cd-ask-row input[value='0']").check();
      await page.locator(".cd-ask.is-live " + where).focus();
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector(".cd-ask.is-live"), null, { timeout: 15000 });
      assert.deepEqual(st.answers.map((a) => [a.pid, a.choice]), [["pq", "skip"]], where);
      assert.deepEqual(stops, [], "Esc on the card does not stop the reply");
      assert.deepEqual(errors, []);
      await ctx.close();
    }
  } finally { await browser.close(); }
});

// THE BOX IS LOCKED WHILE A QUESTION CARD WAITS (owner, 2026-12-07; as Claude Code): it cannot answer the card; "Type my own
// answer" closes the card and unlocks the box, whose next message is the reply; Esc skips and unlocks; Stop still works.
const CHATLOCK_SHOT = process.env.CHATLOCK_SHOT || "";
test("AC6 a waiting question card locks the box; Type my own answer unlocks it; Esc skips; no Stop", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    // Locked: disabled, with the placeholder, the Reply arrow greyed out; Enter sends nothing.
    let { page, st, errors, ctx } = await openPage(browser, [ASKQ]);
    const box = page.locator("#cdIn");
    assert.equal(await box.isDisabled(), true);
    assert.equal(await box.getAttribute("placeholder"), "Answer the question above, or press Esc to skip");
    assert.equal(await page.locator(".cd-ask.is-live [data-ask-own]").innerText(), "Type my own answer");
    // (No Stop while a question waits, as FA11: the Reply arrow shows, greyed out.)
    assert.equal(await page.$("#cdStop"), null);
    assert.equal(await page.locator("#cdForm .cd-send").isDisabled(), true);
    if (CHATLOCK_SHOT) { await page.mouse.move(0, 0); await page.screenshot({ path: CHATLOCK_SHOT }); }
    assert.deepEqual(errors, []);
    await ctx.close();
    // Type my own answer: the card closes, the box unlocks with focus, and the message goes out as the reply.
    ({ page, st, errors, ctx } = await openPage(browser, [ASKQ]));
    const sent = [];
    page.on("request", (r) => { const u = new URL(r.url()).pathname; if (r.method() === "POST" && /\/(message|messages|queue|send)$/.test(u)) sent.push(u); });
    await page.click(".cd-ask.is-live [data-ask-own]");
    await page.waitForFunction(() => !document.querySelector(".cd-ask.is-live") && !document.getElementById("cdIn").disabled && document.activeElement && document.activeElement.id === "cdIn", null, { timeout: 15000 });
    assert.equal(await page.locator(".cd-ask.is-typing").count(), 1);
    assert.deepEqual(st.answers, [], "the card's step still waits for the typed reply");
    await page.keyboard.type("Neither, use a table.");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => true); for (let t = 0; t < 50 && !sent.length; t++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(sent, ["/api/coder/projects/c1/message"], "the typed reply goes out (the Worker passes it to the waiting card as its reply)");
    assert.deepEqual(errors, []);
    await ctx.close();
    // Esc from the page (not on the card) skips, and the box unlocks.
    ({ page, st, errors, ctx } = await openPage(browser, [ASKQ]));
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".cd-ask.is-live") && !document.getElementById("cdIn").disabled, null, { timeout: 15000 });
    assert.deepEqual(st.answers.map((a) => [a.pid, a.choice]), [["pq", "skip"]]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

test("2026-12-07 auto-continue: nothing picked sends no answer (a skip, with the owner-may-be-away note); partial picks still go back; nothing is invented", async () => {
  const { readFileSync } = await import("node:fs");
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
  const tick = ui.slice(ui.indexOf("  function askTick() {"), ui.indexOf("  // (Each tab's copy of this code"));
  assert.match(tick, /askAnswer\(t\.pid, picks\.some\(\(p\) => p\.options\.length \|\| p\.other \|\| p\.notes\) \? 'answers' : 'skip', t\.ms\)/);
  const askPicks = new Function(ui.slice(ui.indexOf("  const askPicks = "), ui.indexOf("\n", ui.indexOf("  const askPicks = "))) + "\nreturn askPicks;")();
  const qs = [{ options: [{ label: "A" }, { label: "B" }] }, { options: [{ label: "C" }, { label: "D" }] }];
  const fresh = { qs, answers: qs.map(() => ({ picked: [], other: "", notes: "" })) };
  assert.ok(!askPicks(fresh).some((p) => p.options.length || p.other), "a fresh card has no picks, so the timeout skips");
  fresh.answers[1].picked = ["1"];
  assert.deepEqual(askPicks(fresh), [{ options: [], other: "" }, { options: [1], other: "" }], "only the picked question carries a pick");
  const { afkNote } = await import("../container/coder-askuser.mjs");
  assert.match(afkNote(60000), /may be away from their keyboard/);
});

// NUMBER KEYS ON A QUESTION CARD (owner, 2026-12-07, as Claude Code): 1-4 pick (multi-select toggles), the next digit is
// Other and focuses its box, full-width digits too; digits typed in the Other and Notes boxes type normally.
const ASKN = { type: "question", pid: "pn", questions: [
  { header: "Layout", text: "Which layout?", options: [{ label: "Grid" }, { label: "List" }, { label: "Table" }] },
  { header: "Extras", text: "Which extras?", multi: true, options: [{ label: "Search" }, { label: "Sort" }] },
], at };
test("AC7 number keys pick on a live question card: single, multi toggle, full-width, Other, and digits in Other type", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, ctx } = await openPage(browser, [ASKN]);
    const picked = (q) => page.locator('.cd-ask.is-live .cd-ask-one[data-q="' + q + '"] input:checked').evaluateAll((xs) => xs.map((x) => x.value));
    // (Playwright has no full-width keys: a keydown with that key, as an IME gives, on whatever has focus.)
    const wide = (k) => page.evaluate((k) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true })), k);
    // Focus outside the card (the box is locked): the first unanswered question.
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press("2");
    assert.deepEqual(await picked(0), ["1"]);
    await wide("３"); // full-width; focus is now in question 0
    assert.deepEqual(await picked(0), ["2"]);
    // Multi-select: focus in question 1, digits toggle.
    await page.locator('.cd-ask-one[data-q="1"] input[value="0"]').focus();
    await page.keyboard.press("1");
    await wide("２");
    assert.deepEqual(await picked(1), ["0", "1"]);
    await page.keyboard.press("1");
    assert.deepEqual(await picked(1), ["1"]);
    // The digit after the options is Other: chosen, its box focused; digits typed there type.
    await page.keyboard.press("3");
    assert.deepEqual(await picked(1), ["1", "__other"]);
    assert.equal(await page.evaluate(() => document.activeElement.className), "cd-ask-in");
    await page.keyboard.type("12");
    assert.equal(await page.locator('.cd-ask-one[data-q="1"] .cd-ask-in').inputValue(), "12");
    assert.deepEqual(await picked(1), ["1", "__other"]);
    // The Notes box types too; a digit past Other does nothing.
    await page.locator('.cd-ask-one[data-q="0"] .cd-ask-note').focus();
    await page.keyboard.type("4");
    assert.equal(await page.locator('.cd-ask-one[data-q="0"] .cd-ask-note').inputValue(), "4");
    assert.deepEqual(await picked(0), ["2"]);
    await page.locator('.cd-ask-one[data-q="0"] input[value="0"]').focus();
    await page.keyboard.press("9");
    assert.deepEqual(await picked(0), ["2"]);
    assert.deepEqual(errors, []);
    await ctx.close();
  } finally { await browser.close(); }
});

// 2026-12-07 THE ANSWER COUNTER (as the reference app's cards "count answers"): "N of M answered" on a live card of 2+
// questions, left in the button row; a pick or Other with words counts, notes alone do not; none on a one-question card.
const ASK3 = { type: "question", pid: "p3", questions: [
  { header: "Layout", text: "Which layout?", options: [{ label: "Grid", description: "Cards in rows" }, { label: "List", description: "One per line" }] },
  { header: "Extras", text: "Which extras?", multi: true, options: [{ label: "Search" }, { label: "Sort" }] },
  { header: "Theme", text: "Which theme?", options: [{ label: "Light" }, { label: "Dark" }] },
], at };
test("2026-12-07 counter: N of M answered follows picks and Other text, not notes; none on a one-question card", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors, ctx } = await openPage(browser, [ASK3], { scale: process.env.ASK_COUNTER_SHOT ? 2 : 0 });
    const count = () => page.locator(".cd-ask.is-live .cd-ask-btns .cd-ask-count").innerText();
    assert.equal(await count(), "0 of 3 answered");
    await page.locator('.cd-ask-one[data-q="0"] input[value="0"]').check();
    assert.equal(await count(), "1 of 3 answered");
    if (process.env.ASK_COUNTER_SHOT) { await page.setViewportSize({ width: 1100, height: 1900 }); await page.locator(".cd-ask.is-live .cd-ask-btns").scrollIntoViewIfNeeded(); await page.locator(".cd-ask.is-live").screenshot({ path: process.env.ASK_COUNTER_SHOT }); }
    await page.locator('.cd-ask-one[data-q="1"] .cd-ask-note').fill("only notes");
    assert.equal(await count(), "1 of 3 answered");
    await page.locator('.cd-ask-one[data-q="2"] input[value="__other"]').check();
    assert.equal(await count(), "1 of 3 answered");
    await page.locator('.cd-ask-one[data-q="2"] .cd-ask-in').fill("Sepia");
    assert.equal(await count(), "2 of 3 answered");
    await page.locator('.cd-ask-one[data-q="1"] input[value="1"]').check();
    assert.equal(await count(), "3 of 3 answered");
    await page.locator('.cd-ask-one[data-q="1"] input[value="1"]').uncheck();
    assert.equal(await count(), "2 of 3 answered");
    await page.locator('.cd-ask-one[data-q="2"] .cd-ask-in').fill("  ");
    assert.equal(await count(), "1 of 3 answered");
    assert.deepEqual(errors, []);
    await ctx.close();
    const one = await openPage(browser, [ASKQ]);
    assert.equal(await one.page.locator(".cd-ask.is-live .cd-ask-count").count(), 0);
    await one.ctx.close();
  } finally { await browser.close(); }
});
