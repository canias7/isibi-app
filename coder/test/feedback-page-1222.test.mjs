// THE PAGE'S SIDE OF FEEDBACK AND ONBOARDING (2026-12-22; docs/tool-by-tool.md, section 19, findings FO…): the report form, failed
// sends, a chat from before that holds draft cards, a shared guide as another person sees it, and the role
// picker's old cards. The real page in Chromium, its server calls answered by Coder's Worker's REAL handler (src/coder-routes.mjs handleCoder) on an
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

const KNOWN = new Set([]);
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
async function open(browser, bucket, { who = "ana", path = "/", bridge = "", chat = true, slow = 0 } = {}) {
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
      if (slow && u.pathname.includes(CHAT)) await new Promise((r) => setTimeout(r, slow)); // (a chat that is slow to open)
      if (/\/feedback\//.test(u.pathname) && q.method() === "POST") o.posts.push([u.pathname.replace("/api/coder", ""), JSON.parse(q.postData() || "{}")]);
      if (o.fail && /\/feedback\/write$/.test(u.pathname)) { const f = o.fail; if (f === "offline") return route.abort(); return route.fulfill({ status: f, contentType: "application/json", body: '{"error":"storage is not available"}' }); }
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
/** A saved local chat; `n`: how many draft cards an earlier version left in it, with their drafts, a dismissed state and the switch off. */
async function chatWith(n, bucket = memBucket()) {
  const ids = [];
  await bucket.put("coder/" + UID + "/" + CHAT + "/meta.json", JSON.stringify({ ...L.localChatMeta(CHAT, { folder: FOLDER, computer: "vm", computerId: CID }), title: "Calc", turn: 1 }));
  const events = [{ type: "user", text: "Grep was slow", at: Date.now() }];
  for (let k = 1; k <= n; k++) { const id = "fb000000000" + k, d = { title: "Grep is slow " + k, area: "grep", details: "DETAIL-WORDS " + k }; ids.push(id); events.push({ type: "feedback", draftId: id, queued: k, ...d, at: Date.now() }); }
  if (n) {
    events.push({ type: "feedback_count", queued: n, at: Date.now() }, { type: "done", text: "I drafted it.", at: Date.now() });
    await bucket.put("coder/" + UID + "/feedback-drafts.json", JSON.stringify(ids.map((id) => ({ id, title: "OLD-DRAFT", details: "x", chat: "", at: Date.now() }))));
    await bucket.put("coder/" + UID + "/feedback-settings.json", '{"off":true}'); await bucket.put("coder/" + UID + "/" + CHAT + "/feedback-cards.json", '{"' + ids[0] + '":{"dismissed":true}}');
  }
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

test("FO1222 the page: the report form, failed sends, old draft cards, a shared guide, old role cards (real Worker, in Chromium)", { skip: !chromium && "playwright not installed", timeout: 300_000 }, async () => {
  const browser = await chromium.launch(), out = [];
  const check = (name, pass, detail = "") => out.push([name, !!pass, String(detail)]);
  try {
    // ── A chat from before, with draft cards in it: it opens, without them ──
    {
      const { bucket } = await chatWith(2), a = await open(browser, bucket, { bridge: bridgeFor([]) }), was = JSON.stringify([...bucket.m].filter(([k]) => /feedback-/.test(k))); await a.openChat(".cd-ai");
      const words = await a.page.locator("#gfApp").innerText(); await a.shot("feedback-1222-old-chat", "#gfApp");
      check("old chat: its messages show, and no draft card, count or list", /Grep was slow/.test(words) && /I drafted it\./.test(words) && !/DETAIL-WORDS|Grep is slow \d|[Dd]raft (saved|queued)|drafts? (waiting|queued)/.test(words) && (await a.page.locator('[class*="cd-fbcard"]').count()) === 0, words.replace(/\n/g, " · "));
      await a.page.focus("#cdIn"); for (const k of ["1", "2", "2", "0"]) await a.page.keyboard.press(k); await a.page.waitForTimeout(200);
      check("old chat: 1, 2 and 0 are typed, they act on nothing", (await a.page.inputValue("#cdIn")) === "1220" && a.posts.length === 0, await a.page.inputValue("#cdIn")); await a.page.fill("#cdIn", "");
      // ── /feedback alone: the empty form, its two buttons on one line ──
      await a.slash("/feedback"); await a.page.waitForSelector('[data-fb-f="w:title"]'); const form = await a.page.locator(".cd-fbq").innerText();
      check("/feedback alone: the empty form, no drafts", (await a.page.inputValue('[data-fb-f="w:title"]')) === "" && (await a.page.inputValue('[data-fb-f="w:details"]')) === "" && !/draft/i.test(form), form.replace(/\n/g, " · "));
      const box = async (q) => { const b = await a.page.locator(q).boundingBox(); return [Math.round(b.y * 10) / 10, Math.round(b.height * 10) / 10].join(" + "); }, two = [await box("[data-fbw-cancel]"), await box("[data-fbw-send]")];
      check("form: Cancel and Send are level and as tall as each other", two[0] === two[1], two.join(" / "));
      check("old chat: nothing an earlier version stored was changed", JSON.stringify([...bucket.m].filter(([k]) => /feedback-/.test(k))) === was);
      check("old chat: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
    // ── Failed sends of a report: why, and the form keeps what was written ──
    {
      const { bucket } = await chatWith(0), a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat("#cdIn"); await a.slash("/bug Grep is slow"); await a.page.waitForSelector('[data-fb-f="w:details"]');
      await a.page.fill('[data-fb-f="w:details"]', "It took a minute.");
      const press = async () => { await a.page.click("[data-fbw-send]"); await a.page.waitForTimeout(400); return a.page.locator(".cd-fbq .gf-askc-err").innerText(); }, kept = async () => (await a.page.inputValue('[data-fb-f="w:title"]')) === "Grep is slow" && (await a.page.inputValue('[data-fb-f="w:details"]')) === "It took a minute.";
      a.fail = 500; const t1 = await press(); check("failed send, the server refused: says why, what was written kept", /was not sent.*storage is not available/.test(t1) && !/draft/i.test(t1) && await kept(), t1);
      a.fail = "offline"; const t2 = await press(); check("failed send, no connection: says so", /couldn’t be reached/.test(t2) && await kept(), t2);
      a.fail = null; await a.page.click("[data-fbw-send]"); await a.page.waitForFunction(() => /Your report was sent/.test(document.body.innerText)); check("then Send sends it", a.sent().length === 1 && a.sent()[0].title === "Grep is slow" && a.sent()[0].transcript === undefined); await a.ctx.close();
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
    // ── The form opened while the chat still loads: the conversation's switch joins when the chat is there, and what was typed stays ──
    {
      const { bucket } = await chatWith(0), a = await open(browser, bucket, { bridge: bridgeFor([]), slow: 2500 });
      await a.openChat("#cdIn"); await a.slash("/bug Slow start"); await a.page.waitForSelector('[data-fb-f="w:details"]');
      check("slow chat: the form opens before the chat is there", await a.page.locator('[data-fb-tr="w"]').count() === 0);
      await a.page.fill('[data-fb-f="w:details"]', "Typed early"); await a.page.waitForSelector('[data-fb-tr="w"]', { state: "attached", timeout: 15000 });
      check("slow chat: the switch joins, once, and the words stay", await a.page.locator('[data-fb-tr="w"]').count() === 1 && await a.page.inputValue('[data-fb-f="w:details"]') === "Typed early");
      await a.page.locator('[data-fb-tr="w"]').check({ force: true }); check("slow chat: the switch works", await a.page.locator(".cd-fbq [data-fb-scope]").isEnabled()); await a.ctx.close();
    }
    // ── The guide's card in the chat: its project, Stop sharing, and the same after a reload ──
    {
      const { bucket } = await chatWith(0), g = await PL.shareGuide({ CODER_PUBLIC_URL: "https://gofarther.test" }, bucket, UID, { name: "ONBOARDING.md", text: "# Hi" }, { folder: FOLDER, computerId: CID });
      await bucket.put("coder/" + UID + "/" + CHAT + "/events.json", JSON.stringify([{ type: "user", text: "/team-onboarding", at: Date.now() }, { type: "guide_shared", id: "g1", url: g.url, name: "ONBOARDING.md", project: g.project, keysHidden: true, at: Date.now() }, { type: "done", text: "Shared.", at: Date.now() }]));
      const a = await open(browser, bucket, { bridge: bridgeFor([]) }); await a.openChat('[data-cpx="guide-stop"]'); const t = await a.page.locator(".cpx-guide").innerText(); await a.shot("onboarding-1222-card", ".cpx-guide");
      check("guide card: the file, its project, the link, that a key was hidden, Stop sharing", /ONBOARDING\.md · calc/.test(t) && t.includes(g.url) && /key in the guide was hidden/.test(t) && /Stop sharing/.test(t), t.replace(/\n/g, " · "));
      await a.page.click('[data-cpx="guide-stop"]'); await a.page.waitForSelector(".cd-sure-yes"); await a.page.click(".cd-sure-no"); check("guide card: Cancel keeps it shared", bucket.m.has("coder-shared/" + g.id + ".json"));
      await a.page.click('[data-cpx="guide-stop"]'); await a.page.click(".cd-sure-yes"); await a.page.waitForFunction(() => /no longer shared/.test(document.body.innerText)); check("guide card: Stop sharing takes it down and the card says so", !bucket.m.has("coder-shared/" + g.id + ".json")); await a.shot("onboarding-1222-card-stopped", ".cpx-guide");
      await a.openChat(".cpx-guide"); await a.page.waitForFunction(() => /no longer shared/.test(document.body.innerText)); check("guide card: after a reload it still says it is no longer shared", (await a.page.locator('[data-cpx="guide-stop"]').count()) === 0); check("guide card: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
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
    // ── The role picker is gone (2026-12-22): old cards, and an installed app whose agent still shows one ──
    {
      const q = (pid) => ({ type: "question", pid, kind: "role_picker", at: Date.now(), questions: [{ question: "What kind of work do you do?", header: "Your role", options: ["Frontend", "Backend", "Full-stack", "DevOps"].map((label) => ({ label, description: label, plugin: "x" })), multiSelect: false }] });
      const { bucket } = await chatWith(0), KEY = "coder/" + UID + "/" + CHAT + "/events.json", ans = (pid, o) => ({ type: "permanswer", pid, at: Date.now(), ...o }), say = (type, text) => ({ type, text, at: Date.now() });
      await bucket.put(KEY, JSON.stringify([say("user", "Set me up"), q("r1a"), ans("r1a", { choice: "answers", picks: [{ options: [1], other: "" }] }), q("r2b"), ans("r2b", { choice: "answers", picks: [{ options: [], other: "Data <b>scientist" }] }), q("r3c"), ans("r3c", { choice: "skip" }), say("done", "All set."), say("user", "And again"), q("r4d")]));
      const a = await open(browser, bucket, { bridge: bridgeFor([q("p1a")]) }); await a.openChat(".cd-ai"); const t = await a.page.locator("#gfApp").innerText(); await a.shot("onboarding-1222-roles-gone", "#gfApp");
      check("old role cards: what was picked in plain words, nothing for a skipped or unanswered one, no card", (t.match(/You picked: /g) || []).length === 2 && /You picked: Backend/.test(t) && /You picked: Data <b>scientist/.test(t) && !/What kind of work|Closed without a pick|Needs your input|Waiting for you/.test(t) && (await a.page.locator('[data-cpx="role"], .cpx-chip').count()) === 0, t.replace(/\n/g, " · "));
      await a.slash("Go on"); await a.page.waitForFunction(() => /Done\./.test(document.querySelector("#gfApp").innerText)); const got = await a.page.evaluate(() => window.__answers), t2 = await a.page.locator("#gfApp").innerText();
      check("one left unanswered doesn't block the chat; an older agent's picker is skipped at once, with no card, and its turn ends", JSON.stringify(got.map((x) => [x.pid, x.choice])) === '[["p1a","skip"]]' && !/What kind of work|Needs your input/.test(t2), JSON.stringify(got));
      check("old role cards: no page errors", a.errors.length === 0, a.errors.join("; ")); await a.ctx.close();
    }
  } finally { await browser.close(); }
  if (process.env.FO_PRINT) for (const [n, p, d] of out) console.log((p ? "PASS " : "FAIL ") + n + (p ? "" : " — " + d.replace(/\s+/g, " ").slice(0, 300)));
  assert.deepEqual(out.filter(([n, p]) => !p && !KNOWN.has(n)).map(([n, , d]) => n + " — " + d.slice(0, 300)), [], "new failures");
  assert.deepEqual(out.filter(([n, p]) => p && KNOWN.has(n)).map(([n]) => n), [], "a finding now passes: take it off KNOWN and the docs' list");
  assert.ok(out.length >= 24, "only " + out.length + " checks ran");
});
