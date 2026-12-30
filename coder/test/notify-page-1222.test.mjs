// NOTIFICATIONS AND KEEP AWAKE IN THE DESKTOP APP'S PAGE (2026-12-22): what a chat on this computer tells you when it finishes,
// asks or stops, with the chat on screen, covered by a page, or another one there; several at once; what a click does; every
// switch, quick clicks and a server that fails. A stand-in computer and server: no model call.
// What push.test, pushnotif-1209, batch24-fixes, sched-1215 and settings-screen-1211 already prove is not repeated here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { site, chromium, skip } from "./phone-site.mjs";
const { makeAwake } = createRequire(import.meta.url)("../desktop/awake.js");

const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/projects/shop";
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 GoFartherDesktop/9.9.9";
// The stand-in computer: `window.__turns[chat]` is what its runner answers to /state; `__say(chat, events, end)` moves it on.
const BRIDGE = `(() => {
  const F = [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop', trusted: true }];
  window.__shown = []; window.__focus = 0; window.__turns = {}; let runFn = null;
  class N { constructor(title, o) { this.title = title; this.o = o || {}; window.__shown.push(this); } close() { this.closed = true; } }
  N.permission = window.__perm || 'granted'; N.requestPermission = async () => { if (window.__permThrows) throw new Error('no answer'); return N.permission; };
  window.Notification = N;
  window.__list = () => window.__shown.map((n) => n.title + ' | ' + (n.o.body || ''));
  window.__say = (chat, events, end) => { const t = window.__turns[chat]; for (const e of events) t.ev.push({ at: Date.now(), ...e }); if (end) t.end = end; };
  window.__fire = (o) => runFn(o);
  window.gofartherDesktop = {
    desk: new Proxy({ focus: () => { window.__focus++; } }, { get: (t, k) => t[k] || (/^on[A-Z]/.test(String(k)) ? () => () => {} : async () => null) }),
    awake: { get: async () => { if (window.__awakeGet) throw new Error('x'); return window.__awake || { on: false, holding: false }; }, set: async (v) => (window.__awakeSet ? window.__awakeSet(v) : (window.__awake = { on: v, holding: v })) },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (o) => { const p = o.path.split('?')[0], ok = (body) => ({ status: 200, body });
        if (p === '/turn') { window.__turns[o.chat] = { ev: [{ type: 'user', text: o.body.text, at: Date.now() }], end: null }; return ok({ ok: true }); }
        const t = window.__turns[o.chat];
        if (p === '/state') { if (!t) return ok({ running: false, events: [], next: 0 }); if (t.end === 'gone') return ok({ notRunning: true, error: 'The runner stopped.' });
          const since = Number(new URLSearchParams(o.path.split('?')[1]).get('since')) || 0; return ok({ running: !t.end, events: t.ev.slice(since), next: t.ev.length, ...(t.end ? { result: { status: t.end, messages: [] } } : {}) }); }
        if (p === '/bgstate') return ok({ ok: true, background: [], finished: [], untold: 0, late: [], running: !!(t && !t.end) });
        return ok({ ok: true }); } },
    scheduled: { list: async () => [], create: async () => ({ ok: true }), edit: async () => ({ ok: true }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async () => ({ ok: true }),
      started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: (fn) => { runFn = fn; return () => {}; } } };
})();`;

/** The page as the desktop app shows it. `push`: what the server says about notifications ("offline" for none). */
async function desk(browser, { push, init = "", api, start = "/" } = {}) {
  const made = [], info = { ok: true, key: "", decides: true, actions: true, devices: 0 };
  const rec = (id) => ({ id, name: "shop", repo: "", title: "Run " + id, base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
  const s = await site(browser, { width: 1200, height: 800, touch: false, ua: UA, init: init + BRIDGE, start, api: async (key, body, u) => {
    const own = api ? await api(key, body, u) : undefined; if (own !== undefined) return own;
    if (key === "POST /api/coder/projects") { const id = "local-n" + (made.length + 1); made.push(id); return { ok: true, project: rec(id) }; }
    if (key === "GET /api/coder/projects") return { projects: made.map(rec) };
    const m = /\/projects\/(local-n\d+)(\/[\w-]+)?$/.exec(u.pathname);
    if (m && m[2] === "/local-setup") return { ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" };
    if (m && m[2] === "/local-save") return { ok: true, project: rec(m[1]) };
    if (m) return { project: rec(m[1]), events: [], messages: [], queue: [] };
    if (key === "GET /api/coder/push") return push ? push(info) : { ...info };
    if (key === "POST /api/coder/push/settings") { Object.assign(info, body); return { ok: true, ...info }; }
    return undefined;
  } });
  const p = s.page;
  s.info = info;
  /** A chat that runs in the background (a scheduled task's), and the runner's turn it holds. */
  s.run = async (name) => { const n = made.length; await p.evaluate((o) => window.__fire(o), { id: "r" + n, name, prompt: "Go on", folder: FOLDER, mode: "acceptEdits", model: "", via: "schedule" }); const id = "local-n" + (n + 1); await p.waitForFunction((c) => !!window.__turns[c], id, { timeout: 15000 }); return id; };
  s.say = (id, ev, end) => p.evaluate(([a, b, c]) => window.__say(a, b, c), [id, ev, end || null]);
  s.list = () => p.evaluate(() => window.__list());
  s.until = (n) => p.waitForFunction((k) => window.__shown.length >= k, n, { timeout: 15000 });
  s.quiet = async () => { await p.waitForTimeout(1500); return s.list(); };
  return s;
}
const inBrowser = (fn) => async () => { const b = await chromium.launch(); try { await fn(b); } finally { await b.close(); } };

test("NT1 a chat not on screen: an approval, a question and the finish are told once each, with its name", skip, inBrowser(async (b) => {
  const s = await desk(b), id = await s.run("nightly");
  await s.say(id, [{ type: "permission", pid: "p1", tool: "bash", lines: ["npm test"] }]); await s.until(1);
  await s.say(id, [{ type: "permanswer", pid: "p1", choice: "allow" }, { type: "question", pid: "q1", text: "Which one?", questions: [{}, {}, {}] }]); await s.until(2);
  await s.say(id, [{ type: "permanswer", pid: "q1", choice: "a" }, { type: "done", text: "Done." }], "done"); await s.until(3);
  const got = await s.quiet();
  assert.equal(got.length, 3, got.join("\n"));
  assert.match(got[0], /^Coder needs your approval · .+ \| Run npm test$/);
  assert.match(got[1], /^Coder needs your answer · .+ \| Which one\? \(and 2 more\)$/);
  assert.match(got[2], /^Coder finished · Run local-n1 \| Open the chat to see what it did\.$/);
  assert.deepEqual(s.errors, []);
}));

test("NT1b an app's own question in a chat not on screen is told too, with the app's name (the job waited and nothing was said)", skip, inBrowser(async (b) => {
  const s = await desk(b), id = await s.run("nightly");
  await s.say(id, [{ type: "elicit", pid: "e1", connector: "Linear", tool: "Linear: Create issue", mode: "form", message: "Which project?", requestedSchema: { type: "object", properties: { key: { type: "string" } } } }]); await s.until(1);
  await s.say(id, [{ type: "permanswer", pid: "e1", choice: "accept" }, { type: "elicit", pid: "e2", connector: "Linear", tool: "Linear: Create issue", mode: "url", message: "Agree.", url: "https://linear.example/x" }]); await s.until(2);
  const got = await s.quiet(); assert.match(got[0], /^Coder needs your input · .+ \| Linear asks you something\. Answer it to continue\.$/); assert.match(got[1], /^Coder needs your input · .+ \| Linear asks you to open a page\. Answer it to continue\.$/);
  assert.equal(got.length, 2); assert.deepEqual(s.errors, []);
}));
test("NT1c what an approval's notification says is what its card asks, in plain words", skip, inBrowser(async (b) => {
  const s = await desk(b), id = await s.run("nightly"), asks = [
    [{ tool: "connector", what: "Use Linear: create_issue", input: '{"title":"Cart total"}' }, /^Create this issue in Linear\?$/], [{ tool: "browser_access", site: "shop.example.com", url: "https://shop.example.com/", scope: "site" }, /^Use shop\.example\.com in the browser\?$/],
    [{ tool: "web_fetch", url: "https://docs.example.com/a?b=1" }, /^Open docs\.example\.com\?$/], [{ tool: "edit", path: FOLDER + "/cart.js", change: { kind: "update", add: 1, del: 0, rows: [] } }, /^Edit cart\.js\?$/], [{ tool: "bash", lines: ["cd app", "npm test"] }, /^Run cd app …$/], [{ tool: "plan", plan: "1. Look" }, /^Approve it, or say what to change\.$/]];
  for (let i = 0; i < asks.length; i++) { await s.say(id, [...(i ? [{ type: "permanswer", pid: "p" + (i - 1), choice: "yes" }] : []), { type: "permission", pid: "p" + i, ...asks[i][0] }]); await s.until(i + 1); }
  const got = await s.list(); asks.forEach(([, want], i) => assert.match(got[i].split(" | ")[1], want)); assert.deepEqual(s.errors, []);
}));

test("NT2 three chats at once: each finish is told, each with its own mark, and a click opens that chat", skip, inBrowser(async (b) => {
  const s = await desk(b), ids = [];
  for (const n of ["one", "two", "three"]) ids.push(await s.run(n));
  await Promise.all(ids.map((id) => s.say(id, [{ type: "done", text: "Done." }], "done")));
  await s.until(3);
  assert.equal((await s.quiet()).length, 3);
  assert.deepEqual((await s.page.evaluate(() => window.__shown.map((n) => n.o.tag))).sort(), ids);
  await s.page.evaluate(() => window.__shown.find((n) => n.o.tag === "local-n2").onclick());
  await s.page.waitForSelector('#gfRecents .gf-item.on[data-chat="local-n2"]');
  assert.equal(await s.page.evaluate(() => window.__focus), 1, "the app's window is brought to the front");
  assert.deepEqual(s.errors, []);
}));

test("NT3 the chat is open but Settings covers it: its notification's click shows the chat (it did nothing)", skip, inBrowser(async (b) => {
  const s = await desk(b), id = await s.run("nightly");
  await s.page.click('#gfRecents .gf-item[data-chat="' + id + '"]');
  await s.page.waitForSelector("#cdLog");
  await s.page.click("#gfGear"); await s.page.waitForSelector(".cd-set-page");
  await s.say(id, [{ type: "permission", pid: "p1", tool: "bash", lines: ["npm test"] }]); await s.until(1);
  await s.page.evaluate(() => window.__shown[0].onclick());
  await s.page.waitForSelector(".cd-set-page", { state: "detached", timeout: 5000 });
  await s.page.waitForSelector("#cdLog");
  // (On screen now: its finish is not told.)
  await s.page.waitForTimeout(600);
  await s.say(id, [{ type: "permanswer", pid: "p1", choice: "allow" }, { type: "done", text: "Done." }], "done");
  assert.equal((await s.quiet()).length, 1);
  assert.deepEqual(s.errors, []);
}));

test("NT4 a chat that broke off is told as stopped, with why: a runner that died (told nothing), an error, the time limit", skip, inBrowser(async (b) => {
  const s = await desk(b);
  const a = await s.run("a"); await s.say(a, [], "gone"); await s.until(1);
  const c = await s.run("c"); await s.say(c, [{ type: "error", text: "Coder stopped because of an unexpected error: disk full" }], "error"); await s.until(2);
  const d = await s.run("d"); await s.say(d, [], "time"); await s.until(3);
  const got = await s.quiet();
  assert.equal(got.length, 3, got.join("\n"));
  for (const g of got) assert.match(g, /^Coder stopped · /);
  assert.match(got[1], /\| Coder stopped because of an unexpected error: disk full$/);
  assert.match(got[2], /\| It ended before the work was done\. Open the chat to see why\.$/);
  assert.deepEqual(s.errors, []);
}));

test("NT5 the server could not say at first which notifications are off: it is asked again, and a switched-off one stays quiet", skip, inBrowser(async (b) => {
  let asks = 0;
  const s = await desk(b, { init: "window.__gfPushAgain = 300;", push: (info) => (++asks < 3 ? "offline" : { ...info, decides: false }) });
  const end = Date.now() + 12000;
  while (asks < 3 && Date.now() < end) await s.page.waitForTimeout(200);
  assert.ok(asks >= 3, "asked again after a failure: " + asks);
  await s.page.waitForTimeout(300);
  const id = await s.run("quiet"); await s.say(id, [{ type: "done", text: "Done." }], "done");
  assert.deepEqual(await s.quiet(), []);
}));

test("NT6 Settings: quick clicks end on the last one, a failed save goes back, the app's own switch turns all off and on", skip, inBrowser(async (b) => {
  const saves = []; let fail = false;
  const s = await desk(b, { start: "/settings/notifications", api: async (key, body) => { if (key !== "POST /api/coder/push/settings") return undefined; saves.push(body); const bad = fail === true || (fail === "first" && saves.length === 1); await new Promise((r) => setTimeout(r, bad ? 300 : 500)); return bad ? [500, { error: "The server is busy." }] : { ok: true, ...body }; } });
  const p = s.page, sw = "#cdPushDecides", on = () => p.isChecked(sw);
  await p.waitForSelector(sw);
  const twice = () => p.evaluate((q) => { const el = document.querySelector(q); el.click(); el.click(); }, sw);
  await twice(); await p.waitForTimeout(1500);
  assert.deepEqual(saves.map((x) => x.decides), [false, true]); assert.equal(await on(), true, "off then on again: on");
  // The first save fails, the second goes through: what shows is what was saved.
  saves.length = 0; fail = "first"; await twice(); await p.waitForTimeout(1500);
  assert.deepEqual(saves.map((x) => x.decides), [false, true]); assert.equal(await on(), true, "the saved one shows");
  saves.length = 0; fail = true; await p.click(sw); await p.waitForFunction(() => /busy/.test((document.querySelector("#cdNotifyNote") || {}).textContent || ""));
  assert.equal(await on(), true, "a save that failed goes back");
  // Off in this app: nothing is shown; on again: shown.
  fail = false; await p.click("#cdNotifyDev"); await p.waitForFunction(() => /Off in this app/.test(document.querySelector("#cdNotifyNote").textContent));
  assert.equal(await p.locator("#cdPushTest").count(), 0);
  const a = await s.run("a"); await s.say(a, [{ type: "done", text: "Done." }], "done"); assert.deepEqual(await s.quiet(), []);
  await p.click("#cdNotifyDev"); await p.waitForSelector("#cdPushTest"); await p.click("#cdPushTest"); await s.until(1);
  assert.deepEqual(await s.list(), ["Coder | Notifications are on in this app."]);
  // A click on the test's own notification opens nothing.
  await p.evaluate(() => window.__shown[0].onclick()); assert.equal(await p.locator(".cd-set-page").count(), 1);
  // The system gives no answer to "may I show them?": said, and the switch is off again.
  await p.click("#cdNotifyDev"); await p.waitForFunction(() => /Off in this app/.test(document.querySelector("#cdNotifyNote").textContent));
  await p.evaluate(() => { window.__permThrows = true; }); await p.click("#cdNotifyDev");
  await p.waitForFunction(() => /not allowed/.test(document.querySelector("#cdNotifyNote").textContent), null, { timeout: 4000 });
  assert.equal(await p.isChecked("#cdNotifyDev"), false);
  assert.deepEqual(s.errors, []);
}));

test("NT7 Keep computer awake: a computer that would not take it, a choice that was not kept and one that could not be read are said", skip, inBrowser(async (b) => {
  const s = await desk(b, { start: "/settings/coder", init: "window.__awakeSet = async (v) => ({ on: v, holding: false, saved: true });" }), p = s.page;
  await p.click("#cdSetAwake"); await p.waitForSelector(".cd-set-err", { timeout: 4000 });
  assert.match(await p.textContent(".cd-set-err"), /can still go to sleep/);
  await p.evaluate(() => { window.__awakeSet = async (v) => ({ on: v, holding: v, saved: false }); });
  await p.click("#cdSetAwake"); await p.waitForFunction(() => /not saved/i.test((document.querySelector(".cd-set-err") || {}).textContent || ""));
  await p.evaluate(() => { window.__awakeSet = async (v) => ({ on: v, holding: v, saved: true }); });
  await p.click("#cdSetAwake"); await p.waitForSelector(".cd-set-err", { state: "detached" });
  assert.equal(await p.isChecked("#cdSetAwake"), true);
  await p.evaluate(() => { window.__awakeSet = async () => { throw new Error("gone"); }; });
  await p.click("#cdSetAwake"); await p.waitForSelector(".cd-set-err"); assert.equal(await p.isChecked("#cdSetAwake"), true, "a change that failed goes back");
  const r = await desk(b, { start: "/settings/coder", init: "window.__awakeGet = 1;" });
  await r.page.waitForSelector(".cd-set-err", { timeout: 4000 });
  assert.deepEqual([...s.errors, ...r.errors], []);
}));

test("NT8 keep awake on the computer: odd files read as off, on twice holds once, a write or a hold that fails is reported", () => {
  const d = mkdtempSync(path.join(tmpdir(), "awake-")), file = path.join(d, "deep", "keep-awake.json");
  let next = 0; const held = new Set(), blocker = { start: () => { held.add(++next); return next; }, stop: (i) => held.delete(i), isStarted: (i) => held.has(i) };
  const a = makeAwake({ file, blocker });
  assert.deepEqual(a.set(true), { on: true, holding: true }); a.set(true); a.set(true); assert.equal(held.size, 1);
  assert.equal(JSON.parse(readFileSync(file, "utf8")).on, true);
  for (const odd of ["yes", 1, {}, null, undefined]) { assert.equal(a.set(odd).on, false); } assert.equal(held.size, 0);
  for (const t of ["", "{", "[]", "null", '{"on":"true"}', '{"on":1}']) { writeFileSync(file, t); assert.equal(makeAwake({ file, blocker }).get().on, false, t); }
  // The system ended the hold by itself: turning it on again takes a new one.
  a.set(true); held.clear(); assert.equal(a.get().holding, false); assert.equal(a.set(true).holding, true);
  const dir = path.join(d, "is-a-folder"); mkdirSync(dir);
  assert.equal(makeAwake({ file: dir, blocker }).set(true).saved, false, "a file that can't be written is said");
  assert.equal(makeAwake({ file, blocker: { start() { throw new Error("no"); }, stop() {} } }).set(true).holding, false);
});
