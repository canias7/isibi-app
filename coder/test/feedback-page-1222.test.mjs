// THE PAGE'S SIDE OF FEEDBACK AND ONBOARDING (2026-12-22; docs/tool-by-tool.md, section 19, findings FO…): the draft card's every
// answer, failed sends, a reload, the drafts list, a shared guide as another person sees it, and the role picker's chips, words and
// Skip. The real page in Chromium, its server calls answered by Coder's Worker's REAL handler (src/coder-routes.mjs handleCoder) on an
// in-memory stand-in for the bucket: nothing reaches the real feedback store. No AI call.
// Checks that fail today are the findings, listed in KNOWN: a change to any of them, fixed or new, fails this test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import * as ROUTES from "../src/coder-routes.mjs";
import * as L from "../src/coder-local.mjs";
import * as PL from "../src/coder-plugins.mjs";
import { ROLE_OPTIONS } from "../container/coder-plugins.mjs";

const KNOWN = new Set([
  "card: the details it would send are on it before Send", // FO5
  "card: it says what else goes with a report (account, app version, system)", // FO5
  "card: Review's edits, then Hide, then Send: what the card shows is what is sent", // FO6
  "card: a draft that is gone: the message does not say it is still saved", // FO7
  "reload: a dismissed card stays dismissed", // FO4
  "reload: a card sent from the drafts list stays sent", // FO4
]);
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.FO_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const UID = "user-feedback1222abc", ME = { id: UID, email: "ana@example.com" }, THEM = { id: "user-other1222abcdef", email: "bea@example.com" };
const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/work/calc", CHAT = "local-fo1";
const memBucket = () => {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k), json: async () => JSON.parse(m.get(k)) } : null; }, async head(k) { return m.has(k) ? { size: m.get(k).length } : null; }, async put(k, v) { m.set(k, typeof v === "string" ? v : String(v)); }, async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, size: m.get(key).length })), truncated: false }; } };
};
const authJs = (who) => "window.Auth = { isSignedIn: () => true, accessToken: async () => '" + who + "', proof: () => 'p', email: () => '" + who + "@example.com', end: () => {}, justEnded: () => false, refresh: async () => '" + who + "', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}), onChange: () => {}, init: async () => {} };";

/** A person's page over the Worker: { page, sent(), posts, errors, fail }. `fail`: what the next feedback send gets instead. */
async function open(browser, bucket, { who = "ana", path = "/", bridge = "", chat = true } = {}) {
  const env = { CODER_ON: "on", CODER_USERS: "ana@example.com,bea@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.test" };
  const authUser = async (r) => ({ ana: ME, bea: THEM }[String(r.headers.get("authorization") || "").replace(/^Bearer /, "")] || null);
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 860 }, serviceWorkers: "block", ...(bridge ? { userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" } : {}) });
  if (bridge) await ctx.addInitScript(bridge);
  const page = await ctx.newPage(), o = { page, ctx, errors: [], posts: [], fail: null, sent: () => [...bucket.m.keys()].filter((k) => k.startsWith("coder-feedback/")).map((k) => JSON.parse(bucket.m.get(k))) };
  page.on("pageerror", (e) => o.errors.push(String(e)));
  await page.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  await page.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: authJs(who) });
    if (u.pathname.startsWith("/api/")) {
      // (Only whether GitHub is connected is made up: this test has no GitHub App, and the page waits for it.)
      if (/\/api\/coder\/github(\/repos)?$/.test(u.pathname)) return route.fulfill({ contentType: "application/json", body: '{"connected":true,"login":"ana","repos":[]}' });
      if (/\/feedback\//.test(u.pathname) && q.method() === "POST") o.posts.push([u.pathname.replace("/api/coder", ""), JSON.parse(q.postData() || "{}")]);
      if (o.fail && /\/send$/.test(u.pathname)) { const f = o.fail; if (f === "offline") return route.abort(); return route.fulfill({ status: f, contentType: "application/json", body: '{"error":"storage is not available"}' }); }
      const r = await ROUTES.handleCoder(new Request(u.href, { method: q.method(), headers: { authorization: "Bearer " + who, "content-type": "application/json", "user-agent": "TestBrowser/1.0" }, ...(["GET", "HEAD"].includes(q.method()) ? {} : { body: q.postData() || "{}" }) }), env, { waitUntil: () => {} }, { authUser, container: () => null, dropMachine: async () => {}, cloudPaused: true, fetchFn: async () => new Response("{}", { status: 404 }) });
      return route.fulfill({ status: r.status, contentType: r.headers.get("content-type") || "application/json", body: Buffer.from(await r.arrayBuffer()) });
    }
    const ext = (/\.\w+$/.exec(u.pathname) || [""])[0], file = join(PUB, ext ? u.pathname : "index.html");
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[ext || ".html"] || "application/octet-stream", body: readFileSync(file) });
  });
  o.openChat = async (sel) => { await page.goto("https://gofarther.test" + path, { waitUntil: "domcontentloaded" }); if (!chat) return; await page.waitForSelector('.gf-item[data-chat="' + CHAT + '"]', { timeout: 15000 }); await page.click('.gf-item[data-chat="' + CHAT + '"]'); if (sel) await page.waitForSelector(sel, { timeout: 10000 }); };
  o.shot = async (name, sel) => { if (SHOTS) await page.locator(sel).first().screenshot({ path: join(SHOTS, name + ".png") }); };
  o.slash = async (t) => { await page.fill("#cdIn", t); await page.keyboard.press("Enter"); };
  return o;
}
/** A saved local chat with `n` drafts of its own, queued the way a chat queues them. */
async function chatWith(n, bucket = memBucket()) {
  const ids = [];
  await bucket.put("coder/" + UID + "/" + CHAT + "/meta.json", JSON.stringify({ ...L.localChatMeta(CHAT, { folder: FOLDER, computer: "vm", computerId: CID }), title: "Calc", turn: 1 }));
  const events = [{ type: "user", text: "Grep was slow", at: Date.now() }];
  for (let k = 1; k <= n; k++) { const d = { title: "Grep is slow " + k, area: "grep", details: "DETAIL-WORDS " + k + ": 40,000 files took 61 s." }; const q = await PL.queueFeedback(bucket, UID, d, ""); ids.push(q.id); events.push({ type: "feedback", draftId: q.id, queued: k, ...d, at: Date.now() }); }
  await bucket.put("coder/" + UID + "/" + CHAT + "/events.json", JSON.stringify(events));
  return { bucket, ids };
}
const bridgeFor = (events) => `(() => { let ev = [], n = 0, result = null, last = null, pid = ''; window.__answers = [];
  const push = (x) => ev.push(Object.assign({ at: Date.now() + (n++) }, x)); const wait = ${JSON.stringify(events)}; const ok = async () => ({ ok: true }), off = () => () => {};
  const next = () => { const q = wait.shift(); if (q) { pid = q.pid; push(q); } else { pid = ''; push({ type: 'done', text: 'Done.' }); result = { status: 'done', messages: [] }; } };
  window.gofartherDesktop = { desk: new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : String(k).startsWith('on') ? off : k === 'apps' ? async () => [] : k === 'previewList' ? async () => ({ found: false, errors: [], configurations: [] }) : ok) }),
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }], choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      call: async (q) => { const path = q.path.split('?')[0];
        if (path === '/turn') { last = q.body; ev = []; result = null; push({ type: 'user', text: q.body.text }); next(); return { status: 200, body: { ok: true } }; }
        if (path === '/answer') { window.__answers.push(q.body); push({ type: 'permanswer', pid: q.body.pid, choice: q.body.choice, ...(q.body.answers ? { picks: q.body.answers } : {}) }); next(); return { status: 200, body: { ok: true } }; }
        if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0; return { status: 200, body: { running: !!last && !result, started: 1, events: ev.slice(since), next: ev.length, ...(result ? { result, answered: true } : {}), ...(pid ? { asking: pid } : {}) } }; }
        return { status: 200, body: { ok: true } }; } } }; })();`;

test("FO1222 the page: the draft card, failed sends, a reload, the drafts list, a shared guide, the role picker (real Worker, in Chromium)", { skip: !chromium && "playwright not installed", timeout: 300_000 }, async () => {
  const browser = await chromium.launch(), out = [];
  const check = (name, pass, detail = "") => out.push([name, !!pass, String(detail)]);
  const head = (p) => p.locator(".cd-fbcard-h span").first().innerText();
  try {
    // ── The card: Review, Send (twice), Dismiss, the switch-off question ──
    {
      const { bucket, ids } = await chatWith(1), a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat(".cd-fbcard-keys");
      const words = await a.page.locator(".cd-fbcard").innerText();
      await a.shot("feedback-1222-card", ".cd-fbcard");
      check("card: title and area, not sent yet, Review, Send, Dismiss", /Not sent yet/.test(words) && /Grep is slow 1/.test(words) && /Review[\s\S]*Send[\s\S]*Dismiss/.test(words), words);
      check("card: the details it would send are on it before Send", /DETAIL-WORDS/.test(words), words.replace(/\n/g, " · "));
      check("card: it says what else goes with a report (account, app version, system)", /account|version|system/i.test(words));
      await a.page.click("[data-fb-send]"); await a.page.waitForTimeout(200);
      check("card: Send once sends nothing, it asks for a second press", a.sent().length === 0 && /Press again to send/.test(await a.page.locator("[data-fb-send]").innerText()));
      await a.page.click("[data-fb-send]"); await a.page.waitForFunction(() => /✓ Sent/.test(document.querySelector(".cd-fbcard-h span").textContent));
      check("card: Send twice sends it, without the conversation, and shows the receipt", a.sent().length === 1 && a.sent()[0].transcript === undefined && (await head(a.page)).includes(a.sent()[0].receipt) && !(await PL.readFeedback(bucket, UID)).some((d) => d.id === ids[0]), await head(a.page));
      check("no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
    {
      const { bucket } = await chatWith(1), a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat(".cd-fbcard-keys");
      await a.page.click("[data-fb-review]"); await a.page.waitForSelector(".cd-fbcard-form");
      check("card: Review shows the title, area and details, the conversation off", /DETAIL-WORDS/.test(await a.page.inputValue('[data-fb-f$=":details"]')) && !(await a.page.isChecked("[data-fb-tr]")));
      await a.shot("feedback-1222-review", ".cd-fbcard");
      await a.page.fill('[data-fb-f$=":title"]', "Edited title"); await a.page.click("[data-fb-review]"); await a.page.waitForSelector(".cd-fbcard-t");
      const shown = await a.page.locator(".cd-fbcard-t").innerText();
      await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]"); await a.page.waitForFunction(() => /✓ Sent/.test(document.querySelector(".cd-fbcard-h span").textContent));
      check("card: Review's edits, then Hide, then Send: what the card shows is what is sent", shown.startsWith(a.sent()[0].title), "shown \"" + shown + "\", sent \"" + a.sent()[0].title + "\""); await a.ctx.close();
    }
    {
      const { bucket, ids } = await chatWith(1), a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat(".cd-fbcard-keys");
      await a.page.fill("#cdIn", "x"); await a.page.keyboard.press("0"); await a.page.waitForTimeout(150);
      check("keys: 1, 2 and 0 do nothing while the box has text", /Not sent yet/.test(await head(a.page)) && (await a.page.inputValue("#cdIn")) === "x0"); await a.page.fill("#cdIn", "");
      await a.page.keyboard.press("1"); await a.page.waitForSelector(".cd-fbcard-form"); await a.page.locator(".cd-fbcard-h").click(); await a.page.focus("#cdIn"); await a.page.keyboard.press("1"); await a.page.waitForSelector(".cd-fbcard-form", { state: "detached" }); await a.page.focus("#cdIn"); await a.page.keyboard.press("0"); await a.page.waitForSelector(".cd-fbcard-ask");
      check("keys: 1 opens and hides Review, 0 dismisses; the draft stays queued; it asks about turning drafts off", /Dismissed · still queued/.test(await head(a.page)) && (await PL.readFeedback(bucket, UID)).length === 1 && /Turn off drafted feedback\?/.test(await a.page.locator(".cd-fbcard-ask").innerText()));
      await a.page.click("[data-fb-off]"); await a.page.waitForSelector(".cd-fbcard-ask", { state: "detached" });
      check("Turn off: the switch is off on the server", await PL.feedbackOff(bucket, UID));
      await a.openChat(".cd-fbcard"); check("reload: a dismissed card stays dismissed", /Dismissed/.test(await head(a.page)), await head(a.page)); await a.shot("feedback-1222-after-reload", ".cd-fbcard");
      await a.slash("/feedback"); await a.page.waitForSelector(".cd-fbq-list"); await a.shot("feedback-1222-list", ".cd-fbq");
      check("/feedback: the dismissed draft is listed, and it says drafting is off", (await a.page.locator(".cd-fbq-list li").count()) === 1 && (await a.page.locator(".cd-fbq-off").count()) === 1);
      await a.page.click("[data-fbq-send]"); await a.page.waitForSelector(".cd-fbq-none"); check("/feedback: Send there sends at one press, without the conversation", a.sent().length === 1 && a.sent()[0].transcript === undefined);
      await a.openChat(".cd-fbcard"); check("reload: a card sent from the drafts list stays sent", /✓ Sent/.test(await head(a.page)), await head(a.page) + ", with Send on it: " + ((await a.page.locator("[data-fb-send]").count()) === 1)); void ids; await a.ctx.close();
    }
    // ── Failed sends ──
    {
      const { bucket, ids } = await chatWith(1), a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat(".cd-fbcard-keys");
      const press = async () => { await a.page.click("[data-fb-send]"); await a.page.click("[data-fb-send]"); await a.page.waitForTimeout(400); return a.page.locator(".cd-fbcard-err").innerText(); };
      a.fail = 500; const t1 = await press(); check("failed send, the server refused: says why, the draft kept, Send still there", /was not sent.*storage is not available.*still saved/.test(t1) && (await a.page.locator("[data-fb-send]").count()) === 1 && (await PL.readFeedback(bucket, UID)).length === 1, t1);
      a.fail = "offline"; const t2 = await press(); check("failed send, no connection: says so", /couldn’t be reached.*still saved/.test(t2), t2);
      a.fail = null; await PL.removeFeedback(bucket, UID, ids[0]); const t3 = await press(); await a.shot("feedback-1222-gone", ".cd-fbcard"); check("card: a draft that is gone: the message does not say it is still saved", !/still saved/.test(t3), t3); await a.ctx.close();
    }
    // ── A report of the person's own: a key typed into it never leaves the page; a chat with no conversation says so ──
    {
      const { bucket } = await chatWith(0), KEY = "ghp_" + "Z9".repeat(18); await bucket.put("coder/" + UID + "/" + CHAT + "/events.json", "[]");
      const a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat("#cdIn"); await a.slash("/bug It broke with " + KEY); await a.page.waitForSelector('[data-fb-f="w:details"]');
      await a.page.fill('[data-fb-f="w:details"]', "I ran it with " + KEY + " and it failed."); await a.page.locator('[data-fb-tr="w"]').check({ force: true }); await a.shot("feedback-1222-report", ".cd-fbq");
      await a.page.click("[data-fbw-send]"); await a.page.waitForFunction(() => /Your report was sent/.test(document.body.innerText)); const said = (await a.page.locator(".cd-localnote").allInnerTexts()).pop() || "", body = JSON.stringify(a.posts);
      check("report: a key typed into it is hidden before it leaves the page", a.posts.length === 1 && !body.includes(KEY) && /with \[hidden\] and it failed/.test(body), body);
      check("report: it says a key was hidden", /A key in what you wrote was hidden/.test(said), said);
      check("report: a conversation asked for that is empty: it says none went", /No conversation went with it/.test(said) && a.sent()[0].transcript === undefined, said);
      await a.shot("feedback-1222-report-sent", ".cd-localnote"); check("report: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
    // ── The guide's card in the chat: its project, Stop sharing, and the same after a reload ──
    {
      const { bucket } = await chatWith(0), g = await PL.shareGuide({ CODER_PUBLIC_URL: "https://gofarther.test" }, bucket, UID, { name: "ONBOARDING.md", text: "# Hi" }, { folder: FOLDER, computerId: CID });
      await bucket.put("coder/" + UID + "/" + CHAT + "/events.json", JSON.stringify([{ type: "user", text: "/team-onboarding", at: Date.now() }, { type: "guide_shared", id: "g1", url: g.url, name: "ONBOARDING.md", project: g.project, keysHidden: true, at: Date.now() }, { type: "done", text: "Shared.", at: Date.now() }]));
      const a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat('[data-cpx="guide-stop"]'); const t = await a.page.locator(".cpx-card").innerText(); await a.shot("onboarding-1222-card", ".cpx-card");
      check("guide card: the file, its project, the link, that a key was hidden, Stop sharing", /ONBOARDING\.md · calc/.test(t) && t.includes(g.url) && /key in the guide was hidden/.test(t) && /Stop sharing/.test(t), t.replace(/\n/g, " · "));
      await a.page.click('[data-cpx="guide-stop"]'); await a.page.waitForSelector(".cd-sure-yes"); await a.page.click(".cd-sure-no"); check("guide card: Cancel keeps it shared", bucket.m.has("coder-shared/" + g.id + ".json"));
      await a.page.click('[data-cpx="guide-stop"]'); await a.page.click(".cd-sure-yes"); await a.page.waitForFunction(() => /no longer shared/.test(document.body.innerText)); check("guide card: Stop sharing takes it down and the card says so", !bucket.m.has("coder-shared/" + g.id + ".json")); await a.shot("onboarding-1222-card-stopped", ".cpx-card");
      await a.openChat(".cpx-card"); await a.page.waitForFunction(() => /no longer shared/.test(document.body.innerText)); check("guide card: after a reload it still says it is no longer shared", (await a.page.locator('[data-cpx="guide-stop"]').count()) === 0); check("guide card: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
    // ── A shared guide, as another person sees it ──
    {
      const bucket = memBucket(), g = await PL.shareGuide({ CODER_PUBLIC_URL: "https://gofarther.test" }, bucket, UID, { name: "ONBOARDING.md", text: "# Welcome\n\nRun `npm test`.\n\n<img src=x onerror=\"window.__pwned=1\"><script>window.__pwned=1</script>\n\n[bad](javascript:window.__pwned=1)\n" }, { folder: FOLDER, computerId: CID });
      const a = await open(browser, bucket, { who: "bea", path: g.url.replace("https://gofarther.test", ""), chat: false }); await a.openChat(); await a.page.waitForSelector(".cd-shared-log .cd-ai");
      const t = await a.page.locator(".cd-shared").innerText(); await a.shot("onboarding-1222-shared", ".cd-shared");
      check("guide: another signed-in person sees its text, read only, with who shared it", /Welcome[\s\S]*npm test/.test(t) && /Read only/.test(t) && /Shared by/.test(t) && (await a.page.locator("#cdIn").count()) === 0, t.slice(0, 200));
      check("guide: HTML, scripts and script links in it do nothing", (await a.page.evaluate(() => window.__pwned)) === undefined && (await a.page.locator('.cd-shared-log a[href^="javascript"], .cd-shared-log img[onerror]').count()) === 0);
      check("guide: the page names its project (the folder's name, not its path); no Stop sharing for someone else", /Project: calc/.test(t) && !t.includes(FOLDER) && (await a.page.locator('[data-cpx="guide-stop"]').count()) === 0, t.slice(0, 200)); await a.ctx.close();
      const o = await open(browser, bucket, { path: g.url.replace("https://gofarther.test", ""), chat: false }); await o.openChat(); await o.page.waitForSelector('.cd-shared [data-cpx="guide-stop"]'); await o.shot("onboarding-1222-shared-mine", ".cd-shared-head");
      await o.page.click('[data-cpx="guide-stop"]'); await o.page.click(".cd-sure-yes"); await o.page.waitForFunction(() => /You stopped sharing this guide/.test(document.body.innerText)); check("guide: its owner can stop sharing it on its page", !bucket.m.has("coder-shared/" + g.id + ".json")); await o.ctx.close();
    }
    // ── The role picker ──
    {
      const q = (pid) => ({ type: "question", pid, kind: "role_picker", questions: [{ question: "What kind of work do you do?", header: "Your role", options: ROLE_OPTIONS.map((r) => ({ label: r.label, description: r.description, plugin: r.plugin, ...(r.connectors.length ? { connectors: r.connectors } : {}) })), multiSelect: false }] });
      const { bucket } = await chatWith(0), a = await open(browser, bucket, { bridge: bridgeFor([q("p1a"), q("p2b"), q("p3c")]) }); await a.openChat("#cdIn"); await a.slash("Set me up");
      await a.page.waitForSelector('[data-cpx-card="p1a"] .cpx-chip:not([disabled])'); const t = await a.page.locator('[data-cpx-card="p1a"]').innerText(); await a.shot("onboarding-1222-roles", '[data-cpx-card="p1a"]');
      check("role: the question, four chips, a box for another role, Pick and Skip", /What kind of work/.test(t) && (await a.page.locator('[data-cpx-card="p1a"] .cpx-chip').count()) === 4 && (await a.page.locator('[data-cpx-other="p1a"]').count()) === 1 && /Skip/.test(t), t.replace(/\n/g, " · "));
      check("role: the card names the plugin a role installs", /Frontend: the frontend plugin\s*\n/.test(t) && /Backend: the database plugin, and adds Neon and Supabase to Connectors/.test(t) && /DevOps: the monitoring plugin, and adds Sentry and Cloudflare to Connectors/.test(t), t.replace(/\n/g, " · "));
      await a.page.click('[data-cpx-card="p1a"] .cpx-chip >> nth=1'); await a.page.waitForSelector('[data-cpx-card="p2b"] .cpx-chip:not([disabled])');
      check("role: a chip sends that role and the card says what was picked", JSON.stringify((await a.page.evaluate(() => window.__answers))[0].answers) === '[{"options":[1],"other":""}]' && /You picked: Backend/.test(await a.page.locator('[data-cpx-card="p1a"]').innerText()));
      await a.page.click('[data-cpx-card="p2b"] [data-cpx="role-other"]'); await a.page.waitForTimeout(150); const n = (await a.page.evaluate(() => window.__answers)).length;
      await a.page.fill('[data-cpx-other="p2b"]', "  Data scientist "); await a.page.press('[data-cpx-other="p2b"]', "Enter"); await a.page.waitForSelector('[data-cpx-card="p3c"] .cpx-chip:not([disabled])');
      check("role: Pick with an empty box does nothing; a typed role goes with Enter, trimmed", n === 1 && (await a.page.evaluate(() => window.__answers))[1].answers[0].other === "Data scientist");
      await a.page.click('[data-cpx-card="p3c"] [data-cpx="role-skip"]'); await a.page.waitForFunction(() => /Closed without a pick/.test(document.body.innerText));
      check("role: Skip closes it", (await a.page.evaluate(() => window.__answers))[2].choice === "skip"); check("role: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
  } finally { await browser.close(); }
  if (process.env.FO_PRINT) for (const [n, p, d] of out) console.log((p ? "PASS " : "FAIL ") + n + (p ? "" : " — " + d.replace(/\s+/g, " ").slice(0, 300)));
  assert.deepEqual(out.filter(([n, p]) => !p && !KNOWN.has(n)).map(([n, , d]) => n + " — " + d.slice(0, 300)), [], "new failures");
  assert.deepEqual(out.filter(([n, p]) => p && KNOWN.has(n)).map(([n]) => n), [], "a finding now passes: take it off KNOWN and the docs' list");
  assert.ok(out.length >= 36, "only " + out.length + " checks ran");
});
