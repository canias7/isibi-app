// CLOUD ENVIRONMENTS ON THE PAGE (2026-12-24; public/cloud-env.js): the button beside Cloud, its menu, the form with network,
// variables, setup script and saved keys, the environment a new chat gets, and Edit environment in a cloud chat's ⋯ menu; on
// the website, the desktop app and the phone, light and dark. The real page and the real routes (src/coder-envroutes.mjs) with a
// bucket in memory; the rest of Coder's server is a stand-in.
//
//   ENV_SHOTS=<folder> node --test test/cloud-env-page-1224.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { environmentRoutes } from "../src/coder-envroutes.mjs";
import { bucketOf, rig } from "./fixtures/cloud-rig.mjs";
import { pmPick } from "./pm-open-all.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 90000 };
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.ENV_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = `window.gofartherDesktop = { local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: {} }) } }; localStorage.setItem('gf_runs_on', '{"coder":"cloud"}');`;
let B = null;
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

async function open({ where = "web", dark = false, cloud = true, tools = null } = {}) {
  const phone = where === "phone", bucket = bucketOf(), env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, posts = [], errors = [], state = { fail: null };
  const chat = { id: "shop-aaaa1", name: "ana/shop", repo: "ana/shop", title: "Add a gift card page", base: "main", branch: "coder/shop-aaaa1", turn: 1, at: Date.now(), status: "idle", mode: "default" };
  await bucket.put("coder/u1/" + chat.id + "/meta.json", JSON.stringify(chat));
  const ctx = await (await browser()).newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, userAgent: "Mozilla/5.0 " + (phone ? "(iPhone) GoFartherApp/1.0" : "(Macintosh)") });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (where === "desktop") await ctx.addInitScript(DESK);
  await ctx.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method(), p = u.pathname.replace(/^\/api\/coder/, "");
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      const body = JSON.parse(q.postData() || "null"); if (m !== "GET") posts.push([m, p + u.search, body]);
      if (p.startsWith("/environments")) {
        if (state.fail) return j(state.fail.body, state.fail.status);
        const r = await environmentRoutes({ request: new Request(u, { method: m, ...(m === "POST" ? { body: q.postData() } : {}) }), url: u, env, bucket, uid: "u1", parts: p.split("/").filter(Boolean), container: () => ({ fetch: async () => Response.json({ ok: true }) }) });
        return j(await r.json(), r.status);
      }
      if (p === "/tool-choices" && tools) return j(await tools(m, body));
      if (p === "/projects" && m === "GET") return j({ ok: true, projects: [chat], ...(cloud ? { cloud: true } : { cloudPaused: true }) });
      if (p === "/projects") return j({ ok: true, project: { ...chat, id: "chat-new1", name: "Start from scratch", repo: "", scratch: true, title: "", turn: 0, envId: body.envId } });
      if (/^\/projects\//.test(p)) return j({ ok: true, project: p.includes("chat-new1") ? { ...chat, id: "chat-new1", repo: "", scratch: true, title: "Go" } : chat, events: [], messages: [], queue: [], running: false, next: 0, rules: { allow: [] } });
      return j({ "/github": { ok: true, connected: true, login: "ana" }, "/github/repos": { ok: true, repos: [{ repo: "ana/shop" }] }, "/github/branches": { ok: true, base: "main", branches: ["main"] }, "/settings": { prefs: {} }, "/connectors": { connectors: [] }, "/schedules": { ok: true, triggers: [] }, "/pages": { ok: true, pages: [], shared: [], types: [] } }[p] || {});
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector(".gf-item[data-chat]", { state: "attached" });
  const newChat = async () => { await p.evaluate(() => document.querySelector("#cdSideNew").click()); await p.waitForSelector("#gfApp .cd-center"); await p.waitForTimeout(250); };
  return { ctx, p, posts, errors, state, newChat, env, bucket };
}
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(350); await p.screenshot({ path: path.join(SHOTS, name + ".png") }); } };
const words = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].map((x) => x.textContent.trim()), sel);
const fits = (p, sel) => p.evaluate((s) => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll(s + ", " + s + " *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).map((e) => e.className || e.tagName); }, sel);

for (const [where, dark] of [["web", false], ["web", true], ["desktop", false], ["phone", false], ["phone", true]]) test("the button beside Cloud, its menu, a new environment with every setting, a key, and the chat that gets it: " + where + (dark ? ", dark" : ""), skip, async () => {
  const o = await open({ where, dark }), { p } = o, tag = where + (dark ? "-dark" : "");
  try {
    // (On a phone it is a row of "Chat settings", 2026-12-30.)
    const ph = where === "phone", menu = async () => { if (!ph) { await p.click("[data-ce-btn]"); return p.waitForSelector("[data-ce-pick]"); } await p.click("#cdNlIn"); await p.click("[data-cb-open]"); await p.click('.cs [data-to="env"]'); await p.waitForSelector(".cs [data-env]"); await p.waitForTimeout(300); }, NAMES = ph ? ".cs [data-env] .cs-n" : ".ce-menu b";
    const now = async (n) => { if (!ph) return assert.deepEqual(await words(p, "[data-ce-btn] .ce-nm"), [n]); await p.click("#cdNlIn"); await p.click("[data-cb-open]"); await p.waitForFunction((n) => (document.querySelector('.cs [data-to="env"] .cs-v') || {}).textContent === n, n); await p.click(".cs-back"); await p.waitForFunction(() => !document.querySelector(".cs")); };
    await o.newChat(); await p.waitForSelector(ph ? "[data-cb-open]" : "[data-ce-btn]", { state: "attached" }); await now("Default");
    if (!ph) assert.ok(await p.evaluate(() => document.querySelector('[data-ro="coder"]').nextElementSibling.matches("[data-ce]")), "right beside the Cloud button");
    await menu();
    assert.deepEqual(await words(p, NAMES), ["Default"]); await p.click(ph ? '.cs [data-envedit=""]' : '[data-ce-edit=""]');
    await p.waitForSelector("#ceName"); assert.equal(await p.textContent("#ceT"), "New environment");
    assert.equal(await p.getAttribute('[data-net="limited"]', "aria-checked"), "true"); assert.ok(await p.isChecked("#cePkgs"), "package managers are allowed to begin with");
    assert.equal(await p.$$eval('.ce-veil input[type="checkbox"]:not([role="switch"])', (x) => x.length), 0, "sliding switches, no tick boxes");
    await p.click('[data-f="save"]'); assert.match(await p.textContent("#ceErr"), /name/i);
    await p.fill("#ceName", "Shop tools"); await p.fill("#ceHosts", "https://api.example.com/\n*.example.org"); await p.fill("#ceVars", "SHOP=blue\nnot a variable"); await p.fill("#ceScript", "apt-get install -y ffmpeg");
    await p.click('[data-f="save"]'); await p.waitForFunction(() => !document.querySelector("#ceErr").hidden && /not: not a variable/.test(document.querySelector("#ceErr").textContent));
    assert.equal(await p.inputValue("#ceScript"), "apt-get install -y ffmpeg", "nothing typed is lost");
    await p.fill("#ceVars", "SHOP=blue\nPATH=/x"); await shot(p, "new-" + tag); assert.deepEqual(await fits(p, ".ce-veil"), []);
    await p.click('[data-f="save"]'); await p.waitForSelector(".ce-veil", { state: "detached" });
    await now("Shop tools"); // (a new one is the one picked)
    await menu(); assert.deepEqual(await words(p, NAMES), ["Default", "Shop tools"]);
    await shot(p, "menu-" + tag); assert.deepEqual(await fits(p, ph ? ".cs" : ".ce-menu"), []);
    // (The tick of the one that is picked stands beside its pencil, never on it. 2027-01-01.)
    if (!ph) assert.ok(await p.evaluate(() => { const r = document.querySelector('.ce-menu [aria-checked="true"]'), t = r.querySelector(".gf-ro-ck").getBoundingClientRect(), e = r.parentNode.querySelector(".ce-pen").getBoundingClientRect(); return t.width > 8 && t.right <= e.left; }));
    await p.click(ph ? '.cs [data-envedit^="shop-tools"]' : ".ce-row:nth-child(2) .ce-pen"); await p.waitForSelector("#ceName");
    assert.equal(await p.inputValue("#ceHosts"), "api.example.com\n*.example.org"); assert.match(await p.textContent(".ce-veil"), /Not used, because the computer sets it itself: PATH/); assert.match(await p.textContent("#ceWhen"), /about a minute[^]*next message[^]*only in new chats/);
    await p.click('[data-f="keyadd"]'); await p.fill("#ceKHost", "https://api.shop.dev/v1"); await p.click('[data-f="keysave"]'); assert.match(await p.textContent("#ceKErr"), /Paste the key/);
    await p.fill("#ceKVal", "shop-secret-value-1"); await p.fill("#ceKName", "Shop"); await shot(p, "key-" + tag); await p.click('[data-f="keysave"]'); await p.waitForSelector(".ce-key");
    assert.deepEqual(await words(p, ".ce-key b"), ["Shop"]); assert.ok(!(await p.content()).includes("shop-secret-value-1"), "never shown again");
    await p.click('[data-f="keyadd"]'); await p.fill("#ceKHost", "api.shop.dev"); await p.fill("#ceKVal", "other"); await p.click('[data-f="keysave"]'); await p.waitForFunction(() => /already has a key/.test(document.querySelector("#ceKErr").textContent)); await p.click('[data-f="keyno"]');
    await p.evaluate(() => document.querySelector("#ceKeys").scrollIntoView({ block: "center" })); await shot(p, "keys-" + tag);
    await p.click("[data-del]"); await p.click("[data-delyes]"); await p.waitForSelector(".ce-key", { state: "detached" });
    await p.click('[data-net="none"]'); assert.ok(await p.isHidden("#ceLim")); await p.click('[data-f="save"]'); await p.waitForSelector(".ce-veil", { state: "detached" });
    const id = o.posts.find(([m, u]) => m === "POST" && /^\/environments\/shop-tools-/.test(u))[1].split("/")[2];
    assert.equal(o.posts.filter(([m, u]) => u === "/environments/" + id).at(-1)[2].network.mode, "none");
    // The chat gets it.
    await p.fill("#cdNlIn", "Make a page"); await p.click("#cdNlForm .cd-send"); await p.waitForFunction(() => true); for (let i = 0; i < 50 && !o.posts.some(([, u]) => u === "/projects"); i++) await p.waitForTimeout(50);
    assert.equal(o.posts.find(([, u]) => u === "/projects")[2].envId, id);
    assert.deepEqual(o.errors, []);
  } finally { await o.ctx.close(); }
});
test("Edit environment in a cloud chat's menu; Default keeps its name; archiving asks once; what goes wrong is said plainly", skip, async () => {
  const o = await open(), { p } = o;
  try {
    await p.hover(".gf-item[data-chat]"); await p.click("[data-rowmenu]"); await shot(p, "chatmenu-web"); await p.click("[data-ce-chat]"); await p.waitForSelector("#ceName");
    assert.equal(await p.inputValue("#ceName"), "Default"); assert.ok(await p.isDisabled("#ceName")); assert.equal(await p.$('[data-f="arch"]'), null);
    await p.keyboard.press("Escape"); assert.equal(await p.$(".ce-veil"), null);
    await o.newChat(); await p.click("[data-ce-btn]"); await p.click('[data-ce-edit=""]'); await p.fill("#ceName", "default"); await p.click('[data-f="save"]'); await p.waitForFunction(() => /already named/.test(document.querySelector("#ceErr").textContent));
    await p.fill("#ceName", "Old"); await p.click('[data-f="save"]'); await p.waitForSelector(".ce-veil", { state: "detached" });
    await p.click("[data-ce-btn]"); await p.waitForSelector(".ce-row:nth-child(2)"); await p.click(".ce-row:nth-child(2) .ce-pen"); await p.waitForSelector("#ceName"); await p.click('[data-f="arch"]'); assert.match(await p.textContent("#ceFoot"), /Its chats keep working/); await p.click('[data-f="archyes"]'); await p.waitForSelector(".ce-veil", { state: "detached" });
    assert.deepEqual(await words(p, "[data-ce-btn] .ce-nm"), ["Default"], "the picked one was put away");
    o.state.fail = { status: 500, body: {} }; await p.reload(); await p.waitForSelector(".gf-item[data-chat]", { state: "attached" }); await o.newChat(); await p.click("[data-ce-btn]"); await p.waitForSelector("[data-ce-retry]");
    o.state.fail = null; await p.click("[data-ce-retry]"); await p.waitForSelector("[data-ce-pick]");
    assert.deepEqual(o.errors, []);
  } finally { await o.ctx.close(); }
});
test("an account without cloud chats has no such button or menu entry, and a chat on the computer has its own", skip, async () => {
  const o = await open({ cloud: false }); try { await o.p.hover(".gf-item[data-chat]"); await o.p.click("[data-rowmenu]"); assert.equal(await o.p.$("[data-ce-chat]"), null); assert.equal(await o.p.$("[data-ce-btn]"), null); } finally { await o.ctx.close(); }
  const d = await open({ where: "desktop" }); try { await d.newChat(); await d.p.click('[data-ro-btn="coder"]'); await d.p.click('[data-ro-pick="local"]'); await d.p.waitForSelector("#cdNlEnv"); assert.equal(await d.p.$("[data-ce-btn]"), null); assert.match(await d.p.textContent("#cdNlEnv"), /This computer/); } finally { await d.ctx.close(); }
});
test("Settings, Permissions: a quiet Local or Cloud beside what only one of them has, GitHub's tools with their choices; without cloud chats, no signs", { ...skip, timeout: 120000 }, async () => {
  const r = await rig();
  try {
    for (const [user, where, dark] of [["u1", "web", false], ["u1", "phone", true], ["u3", "web", false]]) {
      const o = await open({ where, dark, cloud: user === "u1", tools: (m, body) => r.json("tool-choices", { method: m, user, ...(body ? { body } : {}) }) }), { p } = o;
      try {
        await o.newChat();
        await p.evaluate(() => { for (const l of ["manual", "auto"]) localStorage.setItem("gf_pm_open_" + l, JSON.stringify(["g:Helpers", "g:Other", "g:Running and stopping", "g:Scheduling", "github", "folders", "sbx", "bash:everyday", "ps:everyday", "ps:risky"])); });
        await p.goto("https://gofarther.test/permissions"); await p.waitForSelector(".cd-pm .cd-tl-row", { state: "attached", timeout: 15000 }); await p.waitForTimeout(400);
        const signs = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll(".cd-pm .cd-tl-row")].map((x) => [x.dataset.tool || x.dataset.pmRow || "", (x.querySelector(".cd-pm-on") || { textContent: "" }).textContent])));
        if (user === "u3") { assert.ok(Object.values(signs).every((x) => !x)); assert.equal(await p.$("#cdPm-github"), null); continue; }
        for (const [id, on] of Object.entries({ "cmd:powershell:git-commit": "Local", readchat: "Local", opensplitview: "Local", repl: "Local", netReads: "Local", sbxInside: "Local", undo: "Cloud", "github:push_branch": "Cloud", read: "", "folder:outsideRead": "", "cmd:bash:git-push": "", listagents: "" })) assert.equal(signs[id], on, id);
        await pmPick(p, '[data-tool="github:push_branch"]', where === "web" ? "deny" : "allow"); await p.waitForFunction((w) => document.querySelector(".cd-tl-saved").textContent === "Saved: Push branch, " + w, where === "web" ? "Never" : "Always allow");
        const tag = where + (dark ? "-dark" : "");
        for (const [name, sel] of [["helpers", '[data-tool="readchat"]'], ["ps", '[data-tool="cmd:powershell:git-commit"]'], ["github", "#cdPm-github"]]) { await p.evaluate((x) => document.querySelector(x).scrollIntoView({ block: "center" }), sel); await shot(p, "perms-" + name + "-" + tag); }
        assert.deepEqual(await fits(p, ".cd-pm-on"), []); assert.deepEqual(o.errors, []);
      } finally { await o.ctx.close(); }
    }
  } finally { r.stop(); }
});
