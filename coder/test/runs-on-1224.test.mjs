// WHERE A NEW CHAT RUNS (2026-12-24; public/runs-on.js, coder.js): the "Local / Cloud" button and its menu, a new cloud chat's
// project and branch, the website and the phone, which show cloud chats only, what they say while cloud chats are off, and Remote
// Control hidden. The real page in a real browser; Coder's server and the desktop app are stand-ins; no AI, no network.
//
//   RUNS_SHOTS=<folder> node --test test/runs-on-1224.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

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
      ${gloopy ? "gloopy: async () => ({ on: true, folder: '/Users/ana/Documents/Gloopy', label: '~/Documents/Gloopy', allowed: [] })," : ""}
      choose: async () => null, trust: async () => true, forget: async () => true, scratch: async () => ({ path: '/Users/ana/.coder/chats/x1', trusted: true }),
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }),
      start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; }, stop: async () => ({ ok: true }), onWake: () => {},
      call: async (o) => { window.__calls.push([o.method, o.path.split('?')[0], o.body && o.body.text]); return { status: 200, body: o.path.startsWith('/state') ? { running: false, events: [], next: 0 } : { ok: true } }; } } }; })();`;

/** The page on `where` ("desktop", "web" or "phone"), with cloud chats on or off. */
async function open(b, { where = "web", cloud = true, github = true, one = where === "desktop", dark = false, W = 1280, H = 860, gloopyOn = null, many = false, gloopyHere = false, path: at = "/", kept = "", fail = null, chats: more = [] } = {}) {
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
  const gl = { id: "gloopy-main1", agent: "gloopy", name: "Gloopy", title: "", turn: 0, status: "idle", mode: "auto", at: Date.now() };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), p = u.pathname.replace(/^\/api\/coder/, "");
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      let body = null; try { body = JSON.parse(req.postData() || "null"); } catch { body = null; }
      asked.push([m, p + u.search, body, m === "PUT" ? req.postData() : ""]);
      const f = state.fail && state.fail(m, p); if (f) return j(f.body, f.status);
      if (p === "/projects" && m === "GET") return j({ ok: true, projects: [...chats.values()].filter((x) => x.meta.turn > 0).map((x) => ({ ...x.meta })), ...(cloud ? { cloud: true } : { cloudPaused: true }) });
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
        if (pm[2] === "message") { x.meta = { ...x.meta, turn: 1 }; x.events = [{ at: Date.now(), type: "user", text: body.text }, { at: Date.now(), type: "done", text: "All set." }]; return j({ ok: true, project: { ...x.meta, status: "running" } }); }
        if ((pm[2] || "").startsWith("state")) return j({ ok: true, project: x.meta, running: false, events: x.events, next: x.events.length });
        return j({ ok: true, project: x.meta, events: x.events, messages: [], queue: [], rules: { allow: [] } });
      }
      if (p === "/gloopy/chats") return j({ ok: true, chats: [gl] });
      if (p === "/github") return j({ ok: true, connected: github, login: github ? "ana" : "", install: "https://github.com/apps/x/installations/new" });
      if (p === "/github/repos") return j({ ok: true, repos: ["ana/shop", "ana/blog", "ana/recipes"].map((repo) => ({ repo })) });
      if (p === "/github/branches") return j({ ok: true, base: "main", branches: ["main", "next", "fix/cart-total"] });
      if (p === "/gloopy") return gloopyOn ? j({ ok: true, gloopy: gl, ...(many ? { screen: true, chats: [gl] } : {}), cards: [], logins: [] }) : u.search ? j({ ok: true, paused: true, gloopy: null }) : j({ error: "Gloopy is not on yet.", paused: true }, 503);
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
    assert.deepEqual(m.rows, [["Local", "true", false, "On this computer", ""], ["Cloud", "false", false, "Works with the app closed", ""]]);
    assert.deepEqual(await inside(p), []);
    await shot(p, "desktop-coder-picker-" + tag);
    await p.keyboard.press("Escape"); assert.equal((await ro(p)).rows.length, 0);
    await p.click('[data-ro-btn="coder"]'); await p.click('[data-ro-pick="cloud"]');
    assert.equal((await ro(p)).on, "Cloud");
    assert.equal(await p.$("#cdNlOpenFolder"), null, "no folder for a cloud chat");
    assert.equal(await p.$("#cdNlPrivate"), null, "and no Private switch, which is for this computer");
    assert.match(await p.innerText("#cdClRepo"), /Start from scratch/); assert.equal(await p.$("#cdClBranch"), null);
    await p.click("#cdClRepo"); await p.waitForSelector('[data-cl-repo="ana/shop"]');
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
  await p.click("#cdClRepo"); await p.click('[data-cl-repo="ana/shop"]'); await p.waitForFunction(() => /main/.test((document.querySelector("#cdClBranch") || {}).textContent || ""));
  await p.setInputFiles("#cdFile", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await p.waitForSelector(".cd-boxatt");
  await p.fill("#cdNlIn", "Add a gift card page"); await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  const [make, msg] = o.posts();
  assert.equal(make[2].repo, "ana/shop"); assert.equal(make[2].base, "main"); assert.equal(make[2].mode, "default"); assert.match(make[2].cid, /^[A-Za-z0-9_-]{8,64}$/); assert.equal(make[2].where, undefined);
  assert.equal(msg[2].text, "Add a gift card page"); assert.deepEqual(msg[2].files, ["f1"]);
  assert.equal(o.asked.filter(([m, u]) => m === "PUT" && /files$/.test(u))[0][3], "hello");
  assert.equal(o.posts().length, 2);
  assert.deepEqual(o.errors, []); await o.ctx.close();

  const n = await open(await browser(), { where: "web", github: false });
  await n.newChat();
  await n.p.click("#cdClRepo"); await n.p.waitForSelector("#cdClGh"); assert.match(await n.p.innerText("#cdClRepoMenu"), /Start from scratch[\s\S]*Connect GitHub/); await n.p.keyboard.press("Escape"); await n.p.click(".cd-nl-ptitle");
  await n.p.fill("#cdNlIn", "Make a small game"); await n.p.press("#cdNlIn", "Enter");
  await n.p.waitForFunction(() => /All set\./.test(document.querySelector("#gfApp").innerText), null, { timeout: 20000 });
  assert.equal(n.posts()[0][2].scratch, true); assert.equal(n.posts()[0][2].repo, undefined);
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
  // Another chat opened while the new one was being made: it stays, and the message waits in the new chat's box.
  let go; o.state.wait = new Promise((r) => { go = r; });
  await o.newChat(); await p.fill("#cdNlIn", "And another game"); await p.press("#cdNlIn", "Enter");
  await p.click('.gf-item[data-chat="shop-aaaa1"]'); await p.waitForFunction(() => /gift card/.test((document.querySelector("#cdLog") || {}).innerText || ""));
  go(); await p.waitForFunction(() => [...document.querySelectorAll(".gf-item")].some((x) => /And another game/.test(x.textContent)));
  assert.match(await p.innerText("#cdLog"), /gift card/);
  assert.equal(o.posts().filter(([, u, b2]) => /message/.test(u) && b2.text === "And another game").length, 0);
  await p.evaluate(() => [...document.querySelectorAll(".gf-item")].find((x) => /And another game/.test(x.textContent)).click());
  await p.waitForFunction(() => (document.querySelector("#cdIn") || {}).value === "And another game");
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("RO4 the website and the phone: cloud chats only; Local offers the desktop app on the website and is not there on the phone", { ...skip, timeout: 90000 }, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "web", dark }), { p } = o;
    await o.newChat();
    assert.deepEqual(await p.$$eval(".gf-item[data-chat]", (xs) => xs.map((x) => x.dataset.chat)), ["shop-aaaa1"], "no chat of a computer");
    await p.click('[data-ro-btn="coder"]');
    assert.deepEqual((await ro(p)).rows, [["Local", null, false, "On your computer", "Open desktop app"], ["Cloud", "true", false, "Works with the app closed", ""]]);
    await shot(p, "website-" + (dark ? "dark" : "light"));
    // The app, and with no app there to answer, its download page.
    await p.evaluate(() => { window.__went = []; window.gfRunsOn.go = (u) => window.__went.push(u); });
    await p.click("[data-ro-app]"); assert.deepEqual(await p.evaluate(() => window.__went), ["gofarther://open"]);
    await p.waitForFunction(() => window.__went.length === 2, null, { timeout: 5000 }); assert.equal(await p.evaluate(() => window.__went[1]), "/download");
    await p.click('[data-ro-btn="coder"]'); await p.evaluate(() => { window.__went = []; }); await p.click("[data-ro-app]"); await p.evaluate(() => window.dispatchEvent(new Event("blur"))); await p.waitForTimeout(1900);
    assert.deepEqual(await p.evaluate(() => window.__went), ["gofarther://open"], "the app came up: the page stays");
    assert.deepEqual(o.errors, []); await o.ctx.close();

    const f = await open(await browser(), { where: "phone", dark });
    await f.newChat();
    await f.p.click('[data-ro-btn="coder"]');
    assert.deepEqual((await ro(f.p)).rows.map((r) => [r[0], r[1]]), [["Cloud", "true"]]);
    assert.deepEqual(await inside(f.p), []);
    await shot(f.p, "phone-picker-" + (dark ? "dark" : "light"));
    await f.p.click(".cd-nl-ptitle"); await f.p.click("#cdClRepo"); await f.p.waitForSelector('[data-cl-repo="ana/shop"]'); assert.deepEqual(await inside(f.p), []);
    await f.p.click('[data-cl-repo="ana/shop"]'); await f.p.waitForFunction(() => /main/.test((document.querySelector("#cdClBranch") || {}).textContent || ""));
    assert.deepEqual(await inside(f.p), []);
    await shot(f.p, "phone-project-" + (dark ? "dark" : "light"));
    await f.p.click("#cdClBranch"); await f.p.waitForSelector('[data-cl-branch="next"]'); assert.deepEqual(await inside(f.p), []);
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
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  const o = await open(await browser(), { where: "desktop", cloud: false, kept: '{"coder":"cloud"}' }), { p } = o;
  await o.newChat();
  assert.equal((await ro(p)).on, "Local", "a choice kept from before does not lead to a place that is not there");
  await p.click('[data-ro-btn="coder"]');
  assert.deepEqual((await ro(p)).rows[1], ["Cloud", "false", true, "Not on yet", ""]);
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

test("RO7 Gloopy: chosen where a new Gloopy is made and not under later messages; Cloud first; on this computer its chat opens there", { ...skip, timeout: 90000 }, async () => {
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", dark, gloopyOn: true, gloopyHere: true }), { p } = o;
    await p.click('[data-place="assistant"]'); await p.waitForSelector('#gfGloopyApp [data-ro="gloopy"]');
    assert.equal((await ro(p, "gloopy")).on, "Cloud");
    await p.click('[data-ro-btn="gloopy"]');
    assert.deepEqual((await ro(p, "gloopy")).rows.map((r) => r.slice(0, 3)), [["Local", "false", false], ["Cloud", "true", false]]);
    assert.deepEqual(await inside(p), []);
    await shot(p, "desktop-gloopy-picker-" + (dark ? "dark" : "light"));
    await p.click('[data-ro-pick="local"]'); assert.equal((await ro(p, "gloopy")).on, "Local");
    assert.equal(await p.evaluate(() => localStorage.getItem("gf_runs_on")), '{"gloopy":"local"}', "each product has its own");
    await p.fill("#gfGloopyApp #cdIn", "Plan my week"); await p.press("#gfGloopyApp #cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn"), null, { timeout: 15000 });
    assert.deepEqual(await p.evaluate(() => [window.__calls.find((c) => c[0] === "start")[2], window.__calls.find((c) => c[1] === "/turn")[2]]), ["/Users/ana/Documents/Gloopy", "Plan my week"]);
    assert.equal(o.asked.some(([m, u]) => m === "POST" && /gloopy-main1\/message/.test(u)), false, "nothing went to the cloud one");
    assert.equal(await p.evaluate(() => document.documentElement.dataset.place), "coder", "its chat shows");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  // Only on this computer: its page opens on Local, and Cloud is not on yet.
  const h = await open(await browser(), { where: "desktop", gloopyOn: false, gloopyHere: true });
  await h.p.click('[data-place="assistant"]'); await h.p.waitForSelector('#gfGloopyApp [data-ro="gloopy"]');
  assert.equal((await ro(h.p, "gloopy")).on, "Local"); await h.p.click('[data-ro-btn="gloopy"]'); assert.deepEqual((await ro(h.p, "gloopy")).rows[1].slice(2, 4), [true, "Not on yet"]);
  assert.deepEqual(h.errors, []); await h.ctx.close();
  // On the website it is a cloud chat, and once a message has gone the button leaves.
  const w = await open(await browser(), { where: "web", gloopyOn: true, path: "/gloopy" });
  await w.p.waitForSelector('#gfGloopyApp [data-ro="gloopy"]'); await w.p.click('[data-ro-btn="gloopy"]'); assert.equal((await ro(w.p, "gloopy")).rows[0][4], "Open desktop app"); await w.p.keyboard.press("Escape");
  await shot(w.p, "website-gloopy");
  await w.p.fill("#gfGloopyApp #cdIn", "Hello"); await w.p.press("#gfGloopyApp #cdIn", "Enter"); await w.p.waitForFunction(() => !document.querySelector('#gfGloopyApp [data-ro="gloopy"]'));
  assert.deepEqual(w.errors, []); await w.ctx.close();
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

test("RO9 several Gloopys: New Gloopy asks where it runs. The app remembers it and lists the ones on this computer; the website offers the app; the phone asks nothing", { ...skip, timeout: 90000 }, async () => {
  const to = async (p) => { await p.waitForFunction(() => window.GloopyView); await p.evaluate(() => (document.documentElement.classList.contains("gf-one") ? document.querySelector('.gf-place[data-place="assistant"]').click() : window.gfPick("gloopy"))); await p.waitForSelector("#glsNew", { state: "attached" }); await p.waitForFunction(() => document.querySelector("#gfGloopyApp .cd")); };
  const here = { id: "local-gl1", name: "Files", repo: "", title: "Files", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: "/Users/ana/Documents/Gloopy", gloopy: { name: "Files", job: "Keep my files tidy.", look: { shape: "round", color: "green" } } };
  for (const dark of [false, true]) {
    const o = await open(await browser(), { where: "desktop", gloopyOn: true, many: true, gloopyHere: true, chats: [here], dark }), { p } = o;
    await to(p); await p.waitForSelector('[data-gl="local-gl1"]');
    assert.equal(await p.locator('[data-gl="local-gl1"]').count(), 1);
    await p.click("#glsNew"); await p.waitForSelector(".gls-seg");
    assert.equal(await p.$eval('[name="glsWhere"]:checked', (e) => e.value), "cloud", "Gloopy starts on Cloud");
    await p.click('.gls-seg label:has([value="local"])'); await shot(p, "desktop-gloopy-new-" + (dark ? "dark" : "light"));
    await p.click(".gls-x"); await p.click("#glsNew"); assert.equal(await p.$eval('[name="glsWhere"]:checked', (e) => e.value), "local", "the last choice is kept");
    await p.fill("#glsName", "Taxes"); await p.click('.gls-dlg [type="submit"]');
    await p.waitForFunction(() => !document.querySelector(".gls-dlg"));
    const made = o.posts().find(([, u]) => u === "/projects"); assert.equal(made[2].where, "local"); assert.equal(made[2].gloopy.name, "Taxes"); assert.equal(made[2].folder, "/Users/ana/Documents/Gloopy");
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
  for (const where of ["web", "phone"]) for (const dark of [false, true]) {
    const o = await open(await browser(), { where, gloopyOn: true, many: true, dark, chats: [here] }), { p } = o;
    await to(p); assert.equal(await p.locator('[data-gl="local-gl1"]').count(), 0, "a chat of a computer is not listed");
    await p.evaluate(() => document.querySelector("#glsNew").click()); await p.waitForSelector(".gls-dlg");
    assert.equal(await p.locator(".gls-seg").count(), 0);
    if (where === "phone") { assert.equal(await p.locator('.gls-dlg [data-ro="gloopy"]').count(), 0); await shot(p, "phone-gloopy-new-" + (dark ? "dark" : "light")); } else {
      await p.click('.gls-dlg [data-ro-btn="gloopy"]'); const rows = await p.$$eval(".gls-dlg .gf-ro-row", (l) => l.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
      assert.match(rows[0], /^Local .*Open desktop app$/); assert.match(rows[1], /^Cloud .*✓$/);
      const m = await p.locator(".gls-dlg .gf-ro-menu").boundingBox(); assert.ok(m.x >= 0 && m.x + m.width <= 1280 && m.y >= 0 && m.y + m.height <= 860);
      await shot(p, "website-gloopy-new-" + (dark ? "dark" : "light"));
      await p.evaluate(() => { window.gfRunsOn.go = (u) => { (window.__went = window.__went || []).push(u); }; }); await p.click(".gls-dlg [data-ro-app]"); assert.deepEqual(await p.evaluate(() => window.__went), ["gofarther://open"]);
    }
    assert.deepEqual(o.errors, []); await o.ctx.close();
  }
});
