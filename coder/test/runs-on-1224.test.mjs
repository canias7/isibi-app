// WHERE A NEW CHAT RUNS (2026-12-24; public/runs-on.js, coder.js): the "Local / Cloud" button and its menu, a new cloud chat's
// project and branch, the website and the phone, which show cloud chats only, what they say while cloud chats are off, and Remote
// Control hidden. The real page in a real browser; Coder's server and the desktop app are stand-ins; no AI, no network.
//
//   RUNS_SHOTS=<folder> node --test test/runs-on-1224.test.mjs    also saves pictures, two pixels to the point
import { sheet, shutSheet, line } from "./fixtures/chat-sheet.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
// (The + offers a new Mate or a new group: mate-groups.js.)
const newMate = (p) => p.evaluate(() => { const b = document.querySelector('[data-new="mate"]'); if (b) b.click(); });

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/home/user/isibi-app/coder/desktop/package.json")("playwright").chromium; } catch { chromium = null; } }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.RUNS_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const bridge = ({ one, gloopy }) => `(() => { const F = [{ path: '/Users/ana/projects/shop', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = [];
  window.gofartherDesktop = { ${one ? "one: { voice: async () => ({ on: false }), onVoice: () => {}, place: async () => ({ place: 'coder' }), go: async (to) => ({ place: to }), onPlace: () => {}, onQuiet: () => {}, squares: async () => {}, setLook: async () => {} }," : ""}
    remote: { settings: async () => ({ never: false }), list: async () => [{ chat: 'local-shop1', remoteId: 'r1', name: '' }], sync: async (o) => { window.__calls.push(['sync', o]); return { ok: true, poll: 1000, commands: [] }; }, save: async () => ({}), connect: async () => ({ ok: true }), disconnect: async () => ({ ok: true }) },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
      ${gloopy ? "gloopy: async () => ({ on: true, offered: true, folder: '/Users/ana/Documents/Mate', label: '~/Documents/Mate', allowed: [] })," + (gloopy.id ? "chats: async (o) => (o.op === 'list' ? { ok: true, chats: [" + JSON.stringify(gloopy) + "] } : { ok: false, code: 'none' }),"  : "") : ""}
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => ({ path: '/Users/ana/.coder/chats/x1', trusted: true }),
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; }, stop: async () => ({ ok: true }), onWake: () => {},
      call: async (o) => { window.__calls.push([o.method, o.path.split('?')[0], o.body && o.body.text]); return { status: 200, body: o.path.startsWith('/state') ? { running: false, events: [], next: 0 } : { ok: true } }; } } }; })();`;

/** The page on `where` ("desktop", "web" or "phone"), with cloud chats on or off. */
async function open(b, { where = "web", cloud = true, github = true, one = where === "desktop", dark = false, W = 1280, H = 860, gloopyOn = null, many = false, gloopyHere = false, path: at = "/", kept = "", fail = null, chats: more = [], prefs = null, repos = ["ana/shop", "ana/blog", "ana/recipes"], stay = false } = {}) {
  const phone = where === "phone";
  const ctx = await b.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: W, height: H }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, colorScheme: dark ? "dark" : "light", userAgent: "Mozilla/5.0 " + (phone ? "GoFartherApp/0.1.0 " : where === "desktop" ? "GoFartherDesktop/1.0 " : "") + "Chrome" });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (kept) await ctx.addInitScript((k) => { if (!localStorage.getItem("gf_runs_on")) localStorage.setItem("gf_runs_on", k); }, kept);
  if (where === "desktop") await ctx.addInitScript(bridge({ one, gloopy: gloopyHere }));
  const errors = [], asked = [], chats = new Map(), state = { fail, wait: null };
  const add = (id, m, events = []) => chats.set(id, { meta: { id, title: "", base: "main", branch: "", turn: 1, at: Date.now(), status: "idle", mode: "default", ...m }, events });
  add("shop-aaaa1", { name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", branch: "coder/shop-aaaa1" }, [{ at: Date.now(), type: "user", text: "Add a gift card page" }, { at: Date.now(), type: "done", text: "Done." }]);
  add("local-shop1", { name: "shop", repo: "", title: "Fix the cart", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/projects/shop" }, [{ at: Date.now(), type: "user", text: "Fix the cart" }, { at: Date.now(), type: "done", text: "Fixed." }]);
  for (const x of more) add(x.id, x);
  const gl = { id: "gloopy-main1", agent: "gloopy", name: "Mate", title: "", turn: 0, status: "idle", mode: "auto", at: Date.now() };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), p = u.pathname.replace(/^\/api\/coder/, "");
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, p + u.search, body, m === "PUT" ? req.postData() : ""]);
      const f = state.fail && state.fail(m, p); if (f) return j(f.body, f.status);
      if (p === "/projects" && m === "GET") return j({ ok: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ ...x.meta })), ...(cloud ? { cloud: true } : { cloudPaused: true }) });
      if (p === "/settings" && prefs) return j({ prefs });
      if (p === "/projects" && m === "POST") {
        if (state.wait) await state.wait;
        const id = (body.where === "local" ? "local-new" : body.repo ? "shop-new" : "chat-new") + (chats.size + 1);
        add(id, body.where === "local" ? { name: "x", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: body.folder, turn: 0 } : { name: body.repo || "Start from scratch", repo: body.repo || "", scratch: !body.repo, base: body.base || "", branch: body.repo ? "coder/" + id : "", turn: 0, mode: body.mode });
        return j({ ok: true, project: chats.get(id).meta });
      }
      const pm = /^\/projects\/([^/]+)(?:\/(.*))?$/.exec(p);
      if (pm && pm[1] === gl.id) return pm[2] === "message" ? j({ ok: true, project: { ...gl, turn: 1, status: "running" } }) : j({ ok: true, project: gl, events: [], queue: [] });
      if (pm && !chats.has(pm[1])) return j({ error: "No such chat." }, 404);
      if (pm) {
        const x = chats.get(pm[1]);
        if (pm[2] === "files") return j({ ok: true, file: { id: "f1", name: "notes.txt", size: 5 } });
        if (pm[2] === "mode") { x.meta = { ...x.meta, mode: body.mode, modeAt: Date.now() }; return j({ ok: true, project: x.meta }); }
        if (pm[2] === "answer") return j({ ok: true });
        if (stay && (pm[2] || "").startsWith("state")) return j({ ok: true, project: x.meta, running: x.meta.status === "running", events: x.events, next: x.events.length });
        if (pm[2] === "message") { x.meta = { ...x.meta, turn: 1 }; x.events = [{ at: Date.now(), type: "user", text: body.text }, { at: Date.now(), type: "done", text: "All set." }]; return j({ ok: true, project: { ...x.meta, status: "running" } }); }
        if ((pm[2] || "").startsWith("state")) return j({ ok: true, project: x.meta, running: false, events: x.events, next: x.events.length });
        return j({ ok: true, project: x.meta, events: x.events, messages: [], queue: [], rules: { allow: [] } });
      }
      if (p === "/gloopy/chats") return j({ ok: true, chats: [gl] });
      if (p === "/github") return j({ ok: true, connected: github, login: github ? "ana" : "", install: "https://github.com/apps/x/installations/new" });
      if (p === "/github/repos") return j({ ok: true, repos: repos.map((repo) => ({ repo })) });
      if (p === "/github/branches") return j({ ok: true, base: "main", branches: ["main", "next", "fix/cart-total"] });
      if (p === "/gloopy") return gloopyOn ? j({ ok: true, gloopy: gl, ...(many ? { screen: true, chats: [gl] } : {}), cards: [], logins: [] }) : u.search ? j({ ok: true, paused: true, gloopy: null }) : j({ error: "Mate is not on yet.", paused: true }, 503);
      return j({ "/settings": { prefs: {} }, "/connectors": { connectors: [] }, "/schedules": { ok: true, triggers: [], trigger_max: 10 }, "/pages": { ok: true, pages: [], shared: [], types: [] } }[p] || {});
    }
    const file = path.join(PUB, isAppPath(u.pathname) || u.pathname === "/gloopy" ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test" + at, { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#gfShell:not([hidden])", { state: "attached" });
  const newChat = async () => { await p.waitForSelector(".gf-item[data-chat], .gf-none", { state: "attached" }); await p.evaluate(() => { document.querySelector("#cdSideNew").click(); }); await p.waitForSelector("#gfApp .cd-center"); await p.waitForTimeout(250); };
  return { ctx, p, errors, asked, chats, state, newChat, posts: () => asked.filter(([m, u]) => m === "POST" && /^\/projects(\/[^/]+\/message)?$/.test(u)) };
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, name + ".png") }); } };
const ro = (p, k = "coder") => p.evaluate((x) => { const b = document.querySelector('[data-ro="' + x + '"]'); return b ? { on: b.querySelector(".gf-ro-btn span").textContent, rows: [...b.querySelectorAll(".gf-ro-row")].map((r) => [r.querySelector("b").textContent, r.getAttribute("aria-checked"), !!r.disabled, r.querySelector("small").textContent, (r.querySelector(".gf-ro-app") || { textContent: "" }).textContent]), head: (b.querySelector(".gf-ro-h") || { textContent: "" }).textContent } : null; }, k);
/** Nothing sticks out of the window at the side. */
const inside = (p) => p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll("#gfApp .cd-center *, .gf-ro *, #gfGloopyApp .cd-picks *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).map((e) => e.className || e.tagName); });
let B = null;
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

test("RO1 the desktop app: Coder starts on Local, the menu says Runs on with a tick, Cloud is chosen and remembered, and brings its project and branch", { ...skip, timeout: 90000 }, async () => {
  for (const [one, dark] of [[true, false], [true, true], [false, false], [false, true]]) {
    const o = await open(await browser(), { where: "desktop", one, dark }), { p } = o, tag = (one ? "" : "old-") + (dark ? "dark" : "light");
    await o.newChat();
    assert.equal((await ro(p)).on, "Local");
    assert.ok(await p.$("#cdNlOpenFolder"), "a folder can be picked, as before");
    await p.click('[data-ro-btn="coder"]');
    const m = await ro(p);
    assert.equal(m.head, "Runs on");
    assert.deepEqual(m.rows, [["Cloud", "false", false, "Keeps working with your computer off", ""], ["Local", "true", false, "Works on this computer and its files", ""]]);
    assert.deepEqual(await inside(p), []);
    await shot(p, "desktop-coder-picker-" + tag);
    await p.keyboard.press("Escape"); assert.equal((await ro(p)).rows.length, 0);
    await p.click('[data-ro-btn="coder"]'); await p.click('[data-ro-pick="cloud"]');
    assert.equal((await ro(p)).on, "Cloud");
    assert.equal(await p.$("#cdNlOpenFolder"), null, "no folder for a cloud chat");
    assert.equal(await p.$("#cdNlPrivate"), null, "and no Private switch, which is for this computer");
    assert.equal(await p.$("#cdClRepo"), null, "no project menu under the box"); assert.equal(await p.$("#cdClBranch"), null);
    await p.waitForSelector('.cd-nl-mid [data-cl-repo="ana/shop"]');
    await shot(p, "desktop-coder-projects-" + tag);
    assert.deepEqual(await inside(p), []);
    await p.click('[data-cl-repo="ana/shop"]'); await p.waitForFunction(() => /main/.test((document.querySelector("#cdClBranch") || {}).textContent || ""));
    await p.click("#cdClBranch"); await p.waitForSelector('[data-cl-branch="next"]'); await p.click('[data-cl-branch="next"]');
    assert.match(await p.innerText("#cdClBranch"), /next/);
    await p.fill("#cdNlIn", "Add a gift card page");
    await shot(p, "desktop-coder-cloud-project-" + tag);
    await p.reload(); await p.waitForSelector(".gf-item[data-chat]"); await p.click("#cdSideNew"); await p.waitForSelector('[data-ro="coder"]');
    assert.equal((await ro(p)).on, "Cloud", "the last choice is kept");
    assert.deepEqual(o.errors, []);
    await o.ctx.close();
  }
});

test("RO2 a cloud chat's first message: the chat is made with its project and branch, then the message goes; its files too; from scratch needs no GitHub", { ...skip, timeout: 90000 }, async () => {
  const o = await open(await browser(), { where: "web" }), { p } = o;
  await o.newChat();
  await p.click('[data-cl-repo="ana/shop"]'); await p.waitForFunction(() => /main/.test((document.querySelector("#cdClBranch") || {}).textContent || ""));
  await p.setInputFiles("#cdFile", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await p.waitForSelector(".cd-boxatt");
  await p.fill("#cdNlIn", "Add a gift card page"); await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  const [make, msg] = o.posts();
  assert.equal(make[2].repo, "ana/shop"); assert.equal(make[2].base, "main"); assert.equal(make[2].mode, "auto"); assert.match(make[2].cid, /^[A-Za-z0-9_-]{8,64}$/); assert.equal(make[2].where, undefined);
  assert.equal(msg[2].text, "Add a gift card page"); assert.deepEqual(msg[2].files, ["f1"]);
  assert.equal(o.asked.filter(([m, u]) => m === "PUT" && /files$/.test(u))[0][3], "hello");
  assert.equal(o.posts().length, 2);
  assert.match((await p.innerText(".cd-picks #cdGhLine")).replace(/\s+/g, " ").trim(), /^ana\/shop coder\/shop-new\d+$/);
  assert.equal(await p.$(".cd-head .cd-repo-bar, .cd-head .cd-branch"), null, "not said again in the top bar");
  assert.deepEqual(o.errors, []); await o.ctx.close();

  const n = await open(await browser(), { where: "web", github: false });
  await n.newChat();
  await n.p.waitForSelector("#cdNlGhCard"); assert.match(await n.p.innerText("#cdNlPick"), /Start from scratch[\s\S]*Connect GitHub/);
  await n.p.fill("#cdNlIn", "Make a small game"); await n.p.press("#cdNlIn", "Enter");
  await n.p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  assert.equal(n.posts()[0][2].scratch, true); assert.equal(n.posts()[0][2].repo, undefined);
  assert.equal(await n.p.$$eval("#cdGhLine, .cd-pick-branch, .cd-repo-bar, .cd-branch", (x) => x.length), 0, "no repository and no branch, in the bar or under the box"); await shot(n.p, "scratch-title");
  assert.deepEqual(n.errors, []); await n.ctx.close();
});

test("RO3 a chat that could not be made: the message is back in the box with the reason, and trying again asks for the same chat", { ...skip, timeout: 60000 }, async () => {
  let bad = true;
  const o = await open(await browser(), { where: "web", fail: (m, u) => (bad && m === "POST" && u === "/projects" ? { status: 503, body: { error: "The cloud computers are all in use right now." } } : null) }), { p } = o;
  await o.newChat();
  await p.fill("#cdNlIn", "Make a small game"); await p.press("#cdNlIn", "Enter");
  await p.waitForSelector("#cdNlErr");
  assert.match(await p.innerText("#cdNlErr"), /all in use right now\. Your message is back in the box\./);
  assert.equal(await p.inputValue("#cdNlIn"), "Make a small game");
  bad = false; await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  assert.equal(o.posts()[0][2].cid, o.posts()[1][2].cid);
  // Another chat opened while the new one was being made: it stays, and the first message runs in the new chat all the same (2026-12-26; it waited in its box).
  let go; o.state.wait = new Promise((r) => { go = r; });
  await o.newChat(); await p.fill("#cdNlIn", "And another game"); await p.press("#cdNlIn", "Enter");
  await p.click('.gf-item[data-chat="shop-aaaa1"]'); await p.waitForFunction(() => /gift card/.test((document.querySelector("#cdLog") || {}).innerText || ""));
  go(); await p.waitForFunction(() => [...document.querySelectorAll(".gf-item")].some((x) => /And another game/.test(x.textContent)));
  assert.match(await p.innerText("#cdLog"), /gift card/);
  assert.equal(o.posts().filter(([, u, b2]) => /message/.test(u) && b2.text === "And another game").length, 1);
  await p.evaluate(() => [...document.querySelectorAll(".gf-item")].find((x) => /And another game/.test(x.textContent)).click());
  await p.waitForFunction(() => /And another game[\s\S]*All set\./.test((document.querySelector("#cdLog") || {}).innerText || "")); assert.equal(await p.inputValue("#cdIn"), "");
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

/** Only the cloud: a plain label, nothing to press, no menu. */
const label = async (p, at) => { const l = p.locator(at + ' [data-ro]'); assert.equal((await l.innerText()).trim(), "Cloud"); assert.equal(await l.locator("button").count(), 0); await l.click(); assert.equal(await p.locator(".gf-ro-menu").count(), 0); };
test("RO4 the website and the phone: cloud chats only, so Cloud is a plain label with no menu", { ...skip, timeout: 90000 }, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "web", dark }), { p } = o;
    await o.newChat();
    assert.deepEqual(await p.$$eval(".gf-item[data-chat]", (xs) => xs.map((x) => x.dataset.chat)), ["shop-aaaa1"], "no chat of a computer");
    await label(p, ".cd-nl-left"); await shot(p, "website-" + (dark ? "dark" : "light"));
    assert.deepEqual(o.errors, []); await o.ctx.close();

    const f = await open(await browser(), { where: "phone", dark });
    await f.newChat();
    assert.equal(await f.p.locator("#gfApp [data-ro]").count(), 0, "nothing under the box on a phone: \"Chat settings\" (2026-12-30)");
    assert.deepEqual(await inside(f.p), []);
    await shot(f.p, "phone-picker-" + (dark ? "dark" : "light"));
    await f.p.click(".cd-nl-ptitle"); await f.p.waitForSelector('[data-cl-repo="ana/shop"]'); assert.deepEqual(await inside(f.p), []);
    await f.p.click('[data-cl-repo="ana/shop"]'); await f.p.waitForSelector("#cdNlGhPicked"); await f.p.waitForTimeout(300); assert.equal(await line(f.p, "branch"), "main");
    assert.deepEqual(await inside(f.p), []);
    await shot(f.p, "phone-project-" + (dark ? "dark" : "light"));
    await sheet(f.p, "branch"); await f.p.waitForSelector('.cs [data-branch="next"]'); assert.deepEqual(await inside(f.p), []);
    assert.deepEqual(f.errors, []); await f.ctx.close();
  }
});

test("RO5 cloud chats off: the website and the phone say so before anything is typed; the desktop app shows Cloud as not on yet and stays on Local", { ...skip, timeout: 90000 }, async () => {
  for (const where of ["web", "phone"]) {
    const o = await open(await browser(), { where, cloud: false }); await o.newChat();
    const t = await o.p.innerText("#gfApp .cd-center");
    assert.match(t, /Cloud chats are not on yet/); assert.equal(await o.p.$("#gfApp textarea"), null);
    assert.equal(!!(await o.p.$("#cdOpenApp")), where === "web");
    await shot(o.p, where + "-off");
    if (where === "web") { // the app, and with no app there to answer, its download page
      const p = o.p; await p.evaluate(() => { window.__went = []; window.gfRunsOn.go = (u) => window.__went.push(u); }); await p.click("#cdOpenApp"); assert.deepEqual(await p.evaluate(() => window.__went), ["gofarther://open"]);
      await p.waitForFunction(() => window.__went.length === 2, null, { timeout: 5000 }); assert.equal(await p.evaluate(() => window.__went[1]), "/download");
      await p.evaluate(() => { window.__went = []; }); await p.click("#cdOpenApp"); await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await p.waitForTimeout(1900); assert.deepEqual(await p.evaluate(() => window.__went), ["gofarther://open"], "the app came up: the page stays");
    }
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  const o = await open(await browser(), { where: "desktop", cloud: false, kept: '{"coder":"cloud"}' }), { p } = o;
  await o.newChat();
  assert.equal((await ro(p)).on, "Local", "a choice kept from before does not lead to a place that is not there");
  await p.click('[data-ro-btn="coder"]');
  assert.deepEqual((await ro(p)).rows[0], ["Cloud", "false", true, "Not on yet", ""]);
  await shot(p, "desktop-off");
  await p.keyboard.press("Escape"); await p.fill("#cdNlIn", "Fix the cart"); await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start"));
  assert.equal(o.posts()[0][2].where, "local");
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("RO6 the desktop app's one list tells a cloud chat by a small cloud, and an open chat says where it runs", { ...skip, timeout: 60000 }, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", dark }), { p } = o;
    await p.waitForSelector('.gf-item[data-chat="local-shop1"]');
    assert.equal(await p.$$eval(".gf-where-cloud", (xs) => xs.map((x) => x.closest("[data-chat]").dataset.chat).join()), "shop-aaaa1");
    await p.click('.gf-item[data-chat="shop-aaaa1"]'); await p.waitForSelector('.cd-pick-place[data-place="cloud"]'); await shot(p, "desktop-list-" + (dark ? "dark" : "light"));
    await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector('.cd-pick-place[data-place="local"]');
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("RO7 Mate: chosen in New Mate, Cloud first, remembered apart from Coder's; only on this computer, its page offers the first one, Local, and Cloud can't be picked", { ...skip, timeout: 90000 }, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", dark, gloopyOn: true, gloopyHere: true }), { p } = o;
    await p.click('[data-place="assistant"]'); await p.waitForSelector("#glsNew"); await p.click("#glsNew"); await newMate(p); await p.waitForSelector("#glsName");
    const at = () => p.$$eval('[name="glsWhere"]', (l) => l.map((r) => [r.value, r.checked, r.disabled]));
    assert.deepEqual(await at(), [["cloud", true, false], ["local", false, false]]); assert.deepEqual(await inside(p), []);
    await p.click('.gls-seg label:has([value="local"])'); assert.equal((await at())[1][1], true);
    assert.equal(await p.evaluate(() => localStorage.getItem("gf_runs_on")), '{"gloopy":"local"}', "each product has its own");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  // Only on this computer: nobody there yet, and Cloud is not on.
  const h = await open(await browser(), { where: "desktop", gloopyOn: false, gloopyHere: true });
  await h.p.click('[data-place="assistant"]'); await h.p.waitForSelector("[data-gl-new]"); assert.match(await h.p.innerText("#gfGloopyApp"), /Create your first Mate/); await h.p.click("[data-gl-new]"); await h.p.waitForSelector("#glsName");
  assert.deepEqual(await h.p.$$eval('[name="glsWhere"]', (l) => l.map((r) => [r.value, r.checked, r.disabled])), [["cloud", false, true], ["local", true, false]]);
  assert.deepEqual(h.errors, []); await h.ctx.close();
});

test("RO8 Remote Control is parked: no switch, no command, no Settings part, no list on the phone, and nothing of a chat is sent for it", { ...skip, timeout: 60000 }, async () => {
  const o = await open(await browser(), { where: "desktop" }), { p } = o;
  await p.waitForSelector('.gf-item[data-chat="local-shop1"]'); await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("#cdIn");
  await p.waitForTimeout(1500);
  assert.equal(await p.$("#cdRcToggle, #cdRcPill"), null);
  await p.fill("#cdIn", "/r"); await p.waitForSelector(".cd-slash"); assert.doesNotMatch(await p.innerText(".cd-slash"), /\/rc|remote-control/);
  assert.deepEqual(await p.evaluate(() => window.__calls.filter((c) => c[0] === "sync" && (c[1].chats || []).length)), []);
  assert.deepEqual(o.errors, []); await o.ctx.close();
  const f = await open(await browser(), { where: "phone" }); await f.newChat();
  assert.equal(f.asked.some(([, u]) => /^\/remote\//.test(u)), false); assert.equal(await f.p.$(".gf-rc"), null);
  await f.ctx.close();
});

test("RO9 several Mates: New Mate asks where it runs. The app remembers it and lists the ones on this computer; while the app’s switch for Mates here is off, and on the website and the phone, nothing is asked", { ...skip, timeout: 90000 }, async () => {
  const to = async (p) => { await p.waitForFunction(() => window.GloopyView); await p.evaluate(() => (document.documentElement.classList.contains("gf-one") ? document.querySelector('.gf-place[data-place="assistant"]').click() : window.gfPick("gloopy"))); await p.waitForSelector("#glsNew", { state: "attached" }); await p.waitForFunction(() => document.querySelector("#gfGloopyApp .cd")); };
  const here = { id: "local-gl1", name: "Files", repo: "", title: "Files", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/Documents/Mate", gloopy: { name: "Files", job: "Keep my files tidy.", look: { shape: "round", color: "green" } } };
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", gloopyOn: true, many: true, gloopyHere: here, dark }), { p } = o;
    await to(p); await p.waitForSelector('[data-gl="local-gl1"]');
    assert.equal(await p.locator('[data-gl="local-gl1"]').count(), 1);
    await p.click("#glsNew"); await newMate(p); await p.waitForSelector(".gls-seg");
    assert.equal(await p.$eval('[name="glsWhere"]:checked', (e) => e.value), "cloud", "Mate starts on Cloud");
    await p.click('.gls-seg label:has([value="local"])'); await shot(p, "desktop-gloopy-new-" + (dark ? "dark" : "light"));
    await p.click(".gls-x"); await p.click("#glsNew"); await newMate(p); assert.equal(await p.$eval('[name="glsWhere"]:checked', (e) => e.value), "local", "the last choice is kept");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  for (const where of ["web", "phone"]) for (const dark of [false, true]) {
    const o = await open(await browser(), { where, gloopyOn: true, many: true, dark, chats: [here] }), { p } = o;
    await to(p); assert.equal(await p.locator('[data-gl="local-gl1"]').count(), 0, "a chat of a computer is not listed");
    await p.evaluate(() => document.querySelector("#glsNew").click()); await newMate(p); await p.waitForSelector(".gls-dlg");
    assert.equal(await p.locator(".gls-seg").count(), 0);
    if (where === "phone") { assert.equal(await p.locator('.gls-dlg [data-ro="gloopy"]').count(), 0); await shot(p, "phone-gloopy-new-" + (dark ? "dark" : "light")); } else {
      assert.equal(await p.locator('[name="glsWhere"]').count(), 0, "Mates are in the cloud: nothing to choose"); await shot(p, "website-gloopy-new-" + (dark ? "dark" : "light"));
    }
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

// ── THE NEW CHAT'S MIDDLE, THE BOX'S HEIGHT AND THE THREE MODES IN CLOUD (2026-12-24) ──
const MANY = ["ana/shop", "ana/blog", "ana/recipes", "ana/portfolio", "ana/notes-app", "ana/weather", "ana/invoices", "ana/landing-page", "ana/garden", "ana/api"];
const boxTop = (p) => p.evaluate(() => { const r = document.querySelector("#cdNlForm").getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; });
const toCloud = async (p, to = "cloud") => { await p.click('[data-ro-btn="coder"]'); await p.click('[data-ro-pick="' + to + '"]'); await p.waitForTimeout(120); };

test("RO10 a new cloud chat: the repositories in the middle with a search, any public one and Add repositories; one chosen shows on its tab with its branch under the box; the ✕ and Start from scratch clear it", { ...skip, timeout: 120000 }, async () => {
  for (const [where, dark, W, H] of [["desktop", false, 1280, 860], ["desktop", true, 1280, 860], ["desktop", false, 1920, 1080], ["web", false, 1280, 860], ["web", true, 1920, 1080], ["phone", false], ["phone", true]]) {
    const o = await open(await browser(), { where, dark, W, H, repos: MANY, kept: '{"coder":"cloud"}' }), { p } = o, tag = where + (W === 1920 ? "-1920" : "") + (dark ? "-dark" : "");
    await o.newChat(); await p.waitForSelector("#cdNlRepoList");
    assert.match((await p.innerText("#cdNlPick")).replace(/\s+/g, " "), /What do you want to work on\?.*GitHub repository.*Start from scratch.*Or open any public repository Open Don’t see a repository\? Add repositories on GitHub/);
    assert.equal(await p.locator("#cdNlRepoList [data-cl-repo]").count(), 10);
    assert.deepEqual(await inside(p), []);
    assert.deepEqual(await p.$$eval(".cd-nl-ptab .cd-ell", (x) => x.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)), [], "the tabs' names are whole");
    await shot(p, "new-cloud-" + tag);
    await p.fill("#cdNlRepoQ", "rec"); assert.deepEqual(await p.$$eval("[data-cl-repo]", (x) => x.map((e) => e.dataset.clRepo)), ["ana/recipes"]);
    assert.equal(await p.evaluate(() => document.activeElement.id), "cdNlRepoQ", "still typing in the search");
    await p.press("#cdNlRepoQ", "Enter"); const ph = where === "phone"; if (ph) { await p.waitForSelector("#cdNlGhPicked"); await p.waitForTimeout(300); assert.equal(await line(p, "branch"), "main"); } else await p.waitForFunction(() => /main/.test((document.querySelector("#cdClBranch") || {}).textContent || ""));
    assert.equal(await p.innerText("#cdNlGhPicked"), "ana/recipes"); assert.equal(await p.$("#cdNlRepoList"), null, "the list closes");
    if (!ph) assert.ok(await p.$(".cd-nl-row #cdClBranch"), "its branch is under the box"); assert.deepEqual(await inside(p), []);
    await shot(p, "new-cloud-chosen-" + tag);
    if (ph) { await sheet(p, "branch"); await p.click('.cs [data-branch="next"]'); await p.waitForTimeout(300); await shutSheet(p); assert.equal(await line(p, "branch"), "next"); }
    else { await p.click("#cdClBranch"); await p.click('[data-cl-branch="next"]'); assert.match(await p.innerText("#cdClBranch"), /next/); }
    // The list again, the chosen one ticked.
    await p.click("#cdNlGhTab"); await p.fill("#cdNlRepoQ", ""); assert.equal(await p.getAttribute('[data-cl-repo="ana/recipes"]', "aria-pressed"), "true");
    await p.fill("#cdNlPubIn", "not one"); await p.click("#cdNlPubOpen"); assert.match(await p.innerText("#cdNlPubErr"), /owner\/name/);
    await p.fill("#cdNlPubIn", "https://github.com/bob/tools"); await p.click("#cdNlPubOpen"); assert.equal(await p.innerText("#cdNlGhPicked"), "bob/tools");
    await p.click("#cdNlGhX"); assert.match(await p.innerText("#cdNlGhTab"), /GitHub repository/); assert.equal(await p.$("#cdClBranch"), null); await p.waitForSelector("#cdNlRepoList");
    await p.click('[data-cl-repo="ana/shop"]'); await p.click("#cdNlScratch");
    assert.equal(await p.$("#cdClBranch"), null, "from scratch has no branch"); assert.match(await p.innerText("#cdNlScratchNote"), /empty folder/); assert.deepEqual(await inside(p), []);
    await shot(p, "new-cloud-scratch-" + tag);
    await p.fill("#cdNlIn", "Make a small game"); await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
    assert.equal(o.posts()[0][2].scratch, true); assert.equal(o.posts()[0][2].repo, undefined);
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("RO11 a new chat on this computer has a folder and no GitHub, and the message box is at one height in Local and in Cloud, whatever the middle shows", { ...skip, timeout: 120000 }, async () => {
  for (const [one, dark, W, H] of [[true, false, 1280, 860], [true, true, 1280, 860], [false, false, 1280, 860], [true, false, 1920, 1080], [true, false, 780, 700], [true, false, 440, 760], [true, false, 420, 420]]) {
    const o = await open(await browser(), { where: "desktop", one, dark, W, H, repos: MANY }), { p } = o, at = W + "x" + H;
    await o.newChat(); await p.waitForFunction(() => /Connected:/.test((document.querySelector(".cd-local-conn") || {}).textContent || ""));
    assert.doesNotMatch(await p.innerText(".cd-nl-mid"), /GitHub|repositor/i); assert.equal(await p.$("#cdNlRepoList, #cdNlGhTab, #cdNlGhCard"), null);
    assert.ok(await p.$("#cdNlOpenFolder")); assert.ok(await p.$(".cd-nl-row #cdNlEnv"), "This computer stays under the box");
    assert.deepEqual(await inside(p), []);
    if (W !== 420) await shot(p, "new-local-" + (one ? "" : "old-") + W + (dark ? "-dark" : ""));
    const local = await boxTop(p);
    assert.ok(local[1] <= local[2] && local[1] > local[2] - 170, at + ": the box is at the bottom: " + local);
    await p.evaluate(() => { window.gofartherDesktop.local.choose = async () => ({ path: "/Users/ana/projects/shop", label: "~/projects/shop", name: "shop", trusted: true }); });
    await p.click("#cdNlOpenFolder"); await p.waitForSelector("#cdNlPickFolder"); assert.match(await p.innerText("#cdNlOpenFolder"), /shop/);
    assert.deepEqual(await boxTop(p), local, at + ": a folder chosen"); await shot(p, "new-local-folder-" + (one ? "" : "old-") + W + (dark ? "-dark" : ""));
    await toCloud(p); await p.waitForSelector("#cdNlRepoList", { state: "attached" });
    assert.deepEqual(await boxTop(p), local, at + ": Cloud"); assert.deepEqual(await inside(p), []);
    await p.evaluate(() => document.querySelector('[data-cl-repo="ana/shop"]').click()); await p.waitForSelector("#cdClBranch"); assert.deepEqual(await boxTop(p), local, at + ": a repository chosen");
    await p.evaluate(() => document.querySelector("#cdNlScratch").click()); assert.deepEqual(await boxTop(p), local, at + ": from scratch");
    await toCloud(p, "local"); assert.deepEqual(await boxTop(p), local, at + ": back to Local");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("RO12 an open cloud chat on a repository shows it and its branch under the box, not in the bar; the mode menu is Local's, and Auto off in Settings takes Auto away", { ...skip, timeout: 120000 }, async () => {
  for (const [where, dark] of [["desktop", false], ["desktop", true], ["web", false], ["phone", false]]) {
    const o = await open(await browser(), { where, dark }), { p } = o;
    const openIt = async () => { await p.waitForSelector('.gf-item[data-chat="shop-aaaa1"]', { state: "attached" }); await p.evaluate(() => document.querySelector('.gf-item[data-chat="shop-aaaa1"]').click()); await p.waitForSelector(where === "phone" ? "[data-cb-open]" : "#cdPlanSw", { state: "attached" }); };
    if (where === "phone") { // (the same in "Chat settings", 2026-12-30)
      await openIt(); await p.waitForTimeout(300); assert.equal(await p.locator("#gfApp .cd-picks").count(), 0); assert.deepEqual([await line(p, "repo"), await line(p, "branch"), await line(p, "mode")], ["ana/shop", "coder/shop-aaaa1", "Manual"]); assert.doesNotMatch(await p.innerText(".cd-head"), /ana\/shop|coder\/shop/);
      await sheet(p, "mode"); assert.deepEqual(await p.$$eval(".cs [data-mode]", (x) => x.map((e) => e.dataset.mode)), ["default", "plan", "auto"]); await p.click('.cs [data-mode="auto"]'); await p.waitForTimeout(300); await shutSheet(p); assert.equal(await line(p, "mode"), "Auto");
      await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await p.waitForFunction(() => /All set\./.test(document.querySelector("#cdLog").innerText)); assert.equal(o.posts().at(-1)[2].mode, "auto", "the message goes in it");
      await p.reload(); await openIt(); await p.waitForTimeout(300); assert.equal(await line(p, "mode"), "Auto", "kept with the chat"); assert.deepEqual(o.errors, []); await o.ctx.close(); continue;
    }
    await openIt();
    assert.match((await p.innerText(".cd-picks #cdGhLine")).replace(/\s+/g, " ").trim(), /^ana\/shop coder\/shop-aaaa1$/);
    assert.equal(await p.locator("#cdGhBranch > svg").count(), 1, "the fork icon"); assert.equal(await p.$(".cd-pick-branch"), null, "the branch once");
    assert.doesNotMatch(await p.innerText(".cd-head"), /ana\/shop|coder\/shop/);
    assert.equal(await p.innerText("#cdPlanSw span"), "Manual", "the chat's own mode");
    await shot(p, "open-cloud-" + where + (dark ? "-dark" : ""));
    await p.click("#cdPlanSw"); const rows = await p.$$eval('[data-mdd="cdPlanSw"]', (x) => x.map((e) => [e.dataset.sw, e.innerText.replace(/\s+/g, " ").trim()]));
    assert.deepEqual(rows.map((r) => r[0]), ["default", "plan", "auto"]); assert.match(rows[2][1], /Works on its own; the safety checker stops risky actions/);
    await shot(p, "mode-menu-" + where + (dark ? "-dark" : ""));
    await p.click('[data-mdd="cdPlanSw"][data-sw="auto"]'); await p.waitForFunction(() => /Auto/.test(document.querySelector("#cdPlanSw").textContent));
    const sent = () => o.asked.filter(([m, u]) => m === "POST" && /shop-aaaa1\/mode$/.test(u)).map((x) => x[2].mode);
    await p.keyboard.press("Control+Shift+M"); await p.waitForFunction(() => /Manual/.test(document.querySelector("#cdPlanSw").textContent));
    await p.keyboard.press("Control+Shift+M"); await p.waitForFunction(() => /Plan/.test(document.querySelector("#cdPlanSw").textContent));
    await p.keyboard.press("Control+Shift+M"); await p.waitForFunction(() => /Auto/.test(document.querySelector("#cdPlanSw").textContent));
    await p.waitForTimeout(150); assert.deepEqual(sent(), ["auto", "default", "plan", "auto"]);
    await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await p.waitForFunction(() => /All set\./.test(document.querySelector("#cdLog").innerText));
    assert.equal(o.posts().at(-1)[2].mode, "auto", "the message goes in it");
    await p.reload(); await openIt(); assert.equal(await p.innerText("#cdPlanSw span"), "Auto", "kept with the chat");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  // Auto turned off in Settings: not offered, and a chat kept in Auto is Manual.
  const o = await open(await browser(), { where: "web", prefs: { autoOff: true } }), { p } = o;
  o.chats.get("shop-aaaa1").meta.mode = "auto";
  await o.newChat(); assert.equal(await p.innerText("#cdNlPlan span"), "Manual"); await p.click("#cdNlPlan"); assert.deepEqual(await p.$$eval('[data-mdd="cdNlPlan"]', (x) => x.map((e) => e.dataset.sw)), ["default", "plan"]);
  await p.keyboard.press("Escape"); await p.click('.gf-item[data-chat="shop-aaaa1"]'); await p.waitForSelector("#cdPlanSw"); assert.equal(await p.innerText("#cdPlanSw span"), "Manual");
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("RO12b the mode changed quickly in a cloud chat: a late answer to the one before never takes the newest one away", { ...skip, timeout: 60000 }, async () => {
  const o = await open(await browser(), { where: "web" }), { p } = o, go = [];
  await p.route(/shop-aaaa1\/mode$/, async (r) => { await new Promise((ok) => go.push(ok)); await r.fallback(); });
  await p.waitForSelector('.gf-item[data-chat="shop-aaaa1"]', { state: "attached" }); await p.evaluate(() => document.querySelector('.gf-item[data-chat="shop-aaaa1"]').click()); await p.waitForSelector("#cdPlanSw");
  const mode = () => p.innerText("#cdPlanSw span"), asked = async (n) => { for (let i = 0; i < 100 && go.length < n; i++) await p.waitForTimeout(50); assert.equal(go.length, n); };
  const shows = (w) => p.waitForFunction((x) => document.querySelector("#cdPlanSw span").innerText === x, w, { timeout: 10000 }); // (the request can be on its way a moment before the button is drawn again)
  await p.keyboard.press("Control+Shift+M"); await asked(1); await shows("Plan");
  await p.keyboard.press("Control+Shift+M"); await asked(2); await shows("Auto");
  go[0](); await p.waitForTimeout(400); assert.equal(await mode(), "Auto", "the first one's answer changes nothing");
  go[1](); await p.waitForTimeout(400); assert.equal(await mode(), "Auto"); assert.equal(o.chats.get("shop-aaaa1").meta.mode, "auto");
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("RO13 a new cloud chat starts in Auto as a local one does; the menu and the key change it, and the chat is made in it; a / command picked on the website goes as the first message; ! says it runs in the cloud", { ...skip, timeout: 120000 }, async () => {
  const o = await open(await browser(), { where: "web" }), { p } = o;
  await o.newChat(); assert.equal(await p.innerText("#cdNlPlan span"), "Auto");
  await p.focus("#cdNlIn"); await p.keyboard.press("Control+Shift+M"); assert.equal(await p.innerText("#cdNlPlan span"), "Manual"); await p.keyboard.press("Control+Shift+M"); assert.equal(await p.innerText("#cdNlPlan span"), "Plan");
  assert.equal(await p.evaluate(() => document.activeElement.id), "cdNlIn", "still in the box");
  await p.click("#cdNlPlan"); assert.deepEqual(await p.$$eval('[data-mdd="cdNlPlan"]', (x) => x.map((e) => e.dataset.sw)), ["default", "plan", "auto"]); await shot(p, "new-cloud-mode-menu");
  await p.click('[data-mdd="cdNlPlan"][data-sw="plan"]');
  await p.fill("#cdNlIn", "Make a small game"); await p.press("#cdNlIn", "Enter"); await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  assert.deepEqual([o.posts()[0][2].mode, o.posts()[0][2].modePicked, o.posts()[1][2].mode], ["plan", true, "plan"]);
  await p.fill("#cdIn", "!"); assert.match(await p.innerText(".cd-bang"), /Runs a command in the cloud yourself/); await p.fill("#cdIn", "! ls"); assert.match(await p.innerText(".cd-shellhint"), /runs this command in the cloud/);
  await p.fill("#cdIn", "");
  await o.newChat(); assert.equal(await p.innerText("#cdNlPlan span"), "Auto", "Plan was for that chat alone");
  const n = o.posts().length;
  await p.locator("#cdNlIn").pressSequentially("/init"); await p.waitForSelector(".cd-nl .cd-slash"); await p.press("#cdNlIn", "Tab");
  await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  assert.deepEqual(o.posts().slice(n).map((x) => [x[1].replace(/.*\//, ""), x[2].text]), [["projects", undefined], ["message", "/init"]]);
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("RO14 a cloud chat's plan is approved into Auto or Manual, as a local one's; with Auto off, Manual only", { ...skip, timeout: 60000 }, async () => {
  for (const autoOff of [false, true]) {
    const o = await open(await browser(), { where: "web", stay: true, prefs: autoOff ? { autoOff: true } : null }), { p } = o;
    const x = o.chats.get("shop-aaaa1"); x.meta = { ...x.meta, mode: "plan", status: "running", turn: 2 };
    x.events = [{ at: Date.now(), type: "user", text: "Plan it" }, { at: Date.now(), type: "permission", tool: "plan", pid: "pabc1", id: "c1", plan: "# Gift cards\n\n1. Add the page" }];
    await p.waitForSelector('.gf-item[data-chat="shop-aaaa1"]'); await p.click('.gf-item[data-chat="shop-aaaa1"]'); await p.waitForSelector("[data-perm-choice]");
    assert.deepEqual(await p.$$eval("[data-perm-choice]", (l) => l.map((e) => [e.dataset.permChoice, e.innerText.trim()])).then((l) => l.map(([c, t]) => c + ": " + t.replace(/\s+/g, " "))).then((l) => l.map((t) => /auto: .*use Auto/.test(t) ? "auto" : /acceptEdits: .*use Manual/.test(t) ? "manual" : /no: .*keep planning/.test(t) ? "no" : t)), autoOff ? ["no", "manual"] : ["no", "auto", "manual"]);
    if (!autoOff) await shot(p, "cloud-plan-card");
    await p.click('[data-perm-choice="' + (autoOff ? "acceptEdits" : "auto") + '"]'); await p.waitForTimeout(200);
    assert.equal(o.asked.filter(([m, u]) => m === "POST" && /\/answer$/.test(u))[0][2].choice, autoOff ? "acceptEdits" : "auto");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});

test("RO15 Cloud's repositories at their limits: a list that can't be read says why, with Try again; a list GitHub cut says so; of 1,500 branches 200 show, said, and the search finds the rest; an empty repository says so", { ...skip, timeout: 60000 }, async () => {
  const o2 = { empty: false };
  let list = { status: 401, body: { error: "Your GitHub sign-in ended. Connect GitHub again." } };
  const o = await open(await browser(), { where: "web", fail: (m, u) => (u === "/github/repos" ? list : u === "/github/branches" ? (o2.empty ? { status: 200, body: { ok: true, base: "", branches: [] } } : { status: 200, body: { ok: true, base: "main", branches: ["main", "fix#12", ...Array.from({ length: 1498 }, (_, i) => "b" + String(i).padStart(4, "0"))] } }) : null) }), { p } = o;
  await o.newChat(); await p.waitForSelector("#cdNlRepoErr");
  assert.match(await p.innerText("#cdNlRepoErr"), /Your GitHub sign-in ended\. Connect GitHub again\./); assert.doesNotMatch(await p.innerText("#cdNlPick"), /No repositories yet/);
  list = { status: 200, body: { repos: [{ repo: "ana/shop" }], partial: true, ssoHidden: true } };
  await p.click("[data-nl-reporetry]"); await p.waitForSelector('[data-cl-repo="ana/shop"]');
  assert.match(await p.innerText("#cdNlPick"), /This list isn’t complete/); assert.match(await p.innerText("#cdNlPick"), /your organization asks you to sign in/);
  await p.click('[data-cl-repo="ana/shop"]'); await p.waitForFunction(() => /main/.test(document.querySelector("#cdClBranch").textContent)); await p.click("#cdClBranch");
  assert.equal(await p.locator("[data-cl-branch]").count(), 200); assert.match(await p.innerText("#cdClBrMore"), /200 of 1,500 branches shown/);
  await p.fill("#cdClQ", "fix#12"); assert.deepEqual(await p.$$eval("[data-cl-branch]", (x) => x.map((e) => e.dataset.clBranch)), ["fix#12"]); assert.equal(await p.$("#cdClBrMore"), null);
  await p.press("#cdClQ", "Enter"); assert.match(await p.innerText("#cdClBranch"), /fix#12/);
  o2.empty = true; await p.click("#cdNlGhX"); await p.click('[data-cl-repo="ana/shop"]'); await p.click("#cdClBranch"); await p.waitForFunction(() => /ana\/shop has no commits yet/.test(document.querySelector("#cdClBranchMenu").textContent));
  assert.deepEqual(o.errors, []); await o.ctx.close();
});
