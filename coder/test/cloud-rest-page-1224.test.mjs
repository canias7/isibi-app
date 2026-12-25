// ARCHIVE, "FINISHED" NOTIFICATIONS AND SEVERAL REPOSITORIES ON THE PAGE, FOR CLOUD CHATS (2026-12-24): on the website, the phone and
// the desktop app. The real page in a real browser, talking to Coder's real Worker with the real machine service and git behind it
// (fixtures/cloud-several.mjs); stand-ins for GitHub and the model only. No AI call.
//
//   REST_SHOTS=<folder> node --test test/cloud-rest-page-1224.test.mjs    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import { handleCoder } from "../src/coder-routes.mjs";
import { several } from "./fixtures/cloud-several.mjs";
import { say, run, put, sleep } from "./fixtures/cloud-rig.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 240000 };
const PUB = new URL("../public/", import.meta.url).pathname, SHOTS = process.env.REST_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'me@x.y', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = `localStorage.setItem('gf_runs_on', '{"coder":"cloud"}'); window.__gfNewsMs = 300; window.__shown = [];
  class N { constructor(t, o) { this.title = t; this.o = o || {}; window.__shown.push(this); } close() {} } N.permission = 'granted'; N.requestPermission = async () => 'granted'; window.Notification = N;
  window.gofartherDesktop = { desk: new Proxy({ focus: () => {} }, { get: (t, k) => t[k] || (/^on[A-Z]/.test(String(k)) ? () => () => {} : async () => null) }),
    local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: { ok: true } }) } };`;
let B = null;
const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

/** The page on `where` ("web", "phone", "desktop") for the rig `r`. */
async function open(r, { where = "web", dark = false } = {}) {
  const phone = where === "phone" || where === "app", errors = [], asked = [], state = { down: null };
  const ctx = await (await browser()).newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: 2, serviceWorkers: "block", hasTouch: phone, isMobile: phone, colorScheme: dark ? "dark" : "light", userAgent: "Mozilla/5.0 " + (phone ? "(iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148" + (where === "app" ? " GoFartherApp/1.0" : "") : "(Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/140 Safari/537.36" + (where === "desktop" ? " GoFartherDesktop/9.9.9" : "")) });
  if (dark) await ctx.addInitScript(() => localStorage.setItem("gf_theme", "dark"));
  if (where === "app") await ctx.addInitScript(() => { delete window.PushManager; delete window.Notification; }); // (as in the phone app's web view)
  await ctx.addInitScript(where === "desktop" ? DESK : "window.__gfNewsMs = 300;");
  await ctx.route("https://gofarther.test/**", async (route) => {
    const q = route.request(), u = new URL(q.url()), m = q.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      asked.push([m, u.pathname.replace("/api/coder", "") + u.search, q.postData()]);
      // (The live stream needs a real server: without it the page looks again and again, as it does with an older one.)
      if (/\/stream$/.test(u.pathname)) return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
      const res = await handleCoder(new Request("https://gofarther.dev" + u.pathname + u.search, { method: m, headers: { Authorization: "Bearer ok", "content-type": "application/json", "x-user": "u1" }, ...(m === "GET" || m === "HEAD" ? {} : { body: q.postData() || "" }) }), r.env, {}, r.deps).catch((e) => Response.json({ error: String(e) }, { status: 500 }));
      return route.fulfill({ status: res.status, contentType: res.headers.get("content-type") || "application/json", body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
    }
    const file = path.join(PUB, isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test|data:|blob:).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => errors.push(String((e && e.stack) || e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#gfShell:not([hidden])", { state: "attached" });
  const side = async (on) => { if (phone) { await p.evaluate((d) => window.dispatchEvent(new CustomEvent("gf:side", { detail: d })), on); await p.waitForTimeout(300); } };
  const openChat = async (id) => { await p.waitForSelector('.gf-item[data-chat="' + id + '"]', { state: "attached" }); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), id); await p.waitForSelector(phone ? "#gfApp #cdPhMore" : "#cdChatMore"); };
  // (On a phone, 2026-12-25: a chat's menu, its changes and a row's menu are lines of one panel from the bottom.)
  const line = async (name) => { await p.locator(".ph-sheet button").filter({ hasText: name }).first().click(); await p.waitForTimeout(300); };
  const changes = async () => { if (!phone) return p.click("#cdChanges"); await p.click("#gfApp #cdPhMore"); await line(/(See|Hide) changes/); };
  const newChat = async () => { await p.evaluate(() => document.querySelector("#cdSideNew").click()); await p.waitForSelector("#cdNlIn"); };
  const outside = () => p.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll("#gfApp *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height && (b.right > W + 1 || b.left < -1) && !e.closest("pre, .cd-changes, [hidden]") && getComputedStyle(e).visibility !== "hidden"; }).map((e) => e.className || e.tagName).slice(0, 5); });
  const text = (s) => p.innerText(s);
  return { ctx, p, errors, asked, state, line, changes, side, openChat, newChat, outside, text, phone, tag: where + (dark ? "-dark" : "") };
}
const shot = async (o, name) => { if (SHOTS) { await o.p.waitForTimeout(350); await o.p.screenshot({ path: path.join(SHOTS, name + "-" + o.tag + ".png") }); } };
const EVERY = [["web", false], ["web", true], ["phone", false], ["desktop", false], ["desktop", true]];
const may = (r, id, repo) => put(r, "coder/u1/rules/" + (repo ? repo.replace("/", "__") : "scratch-" + id) + ".json", { allow: ["Bash", "Edit"] });
const does = (r, cmds, end = "Done.") => { let n = 0; r.answer = () => (n < cmds.length ? run(cmds[n++]) : say(end)); };
const each = (list, f) => async () => { for (const [where, dark] of list) { const r = await several(); try { await f(r, where, dark); } finally { r.stop(); } } };

test("CR1 archive from the chat's own menu and from its row; the Archived list; an archived chat is read, not written to, until Unarchive", skip, each(EVERY, async (r, where, dark) => {
  const ids = []; for (const t of ["Plan the spring sale", "Write the shop's news"]) { const id = await r.scratch(); does(r, [], "Here it is."); await r.send(id, t); await r.until(id); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), title: t }); ids.push(id); }
  const o = await open(r, { where, dark }), { p } = o;
  // From the open chat's ⋯, while it works: it stops, and a new chat opens.
  r.hold = () => true; await r.send(ids[0], "more"); await r.gate(1);
  await o.openChat(ids[0]); await p.click(o.phone ? "#gfApp #cdPhMore" : "#cdChatMore"); assert.match(await o.text(o.phone ? ".ph-sheet" : ".cd-title-menu"), /Rename[\s\S]*Archive[\s\S]*Delete/); await shot(o, "archive-1-chat-menu");
  setTimeout(() => r.open(), 300); if (o.phone) { await o.line("Archive"); await p.waitForFunction(() => window.gfPhoneUI.listOpen()); } else { await p.click(".cd-title-menu [data-archive]"); await p.waitForSelector("#cdNlIn"); }
  await p.waitForFunction(() => /Archived \(1\)/.test((document.querySelector("#cdSideArchived") || {}).textContent || ""));
  assert.ok(r.meta(ids[0]).archived); assert.notEqual(r.meta(ids[0]).status, "running", "its work is stopped");
  // From the other one's row.
  await o.side(true); const row = '.gf-item[data-chat="' + ids[1] + '"]'; if (!o.phone) await p.hover(row).catch(() => {});
  if (o.phone) { await p.evaluate((x) => document.querySelector(x + " .gf-more").click(), row); await p.waitForTimeout(300); await shot(o, "archive-2-row-menu"); await o.line("Archive"); }
  else { await p.click('.gf-more[data-more="' + ids[1] + '"]').catch(async () => p.click(row + " .gf-more")); await p.waitForSelector('[data-archive="' + ids[1] + '"]'); await shot(o, "archive-2-row-menu");
  await p.click('[data-archive="' + ids[1] + '"]'); }
  await p.waitForFunction(() => /Archived \(2\)/.test((document.querySelector("#cdSideArchived") || {}).textContent || ""));
  await p.click("#cdSideArchived"); await p.waitForSelector('.gf-item[data-chat="' + ids[1] + '"]'); await shot(o, "archive-3-list");
  // Read, not written to.
  await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"]').click(), ids[1]); await p.waitForSelector("#cdArchived"); await o.side(false);
  assert.match(await o.text("#cdArchived"), /This chat is archived\. Unarchive it to send a message\./); assert.equal(await p.$("#cdIn"), null); assert.match(await o.text("#cdLog"), /Here it is/); assert.deepEqual(await o.outside(), []); await shot(o, "archive-4-open");
  await p.click("#cdArchived [data-unarchive]"); await p.waitForSelector("#cdIn"); assert.equal(r.meta(ids[1]).archived, undefined); await shot(o, "archive-5-back");
  await p.fill("#cdIn", "Go on"); await p.press("#cdIn", "Enter"); await p.waitForFunction(() => (document.querySelector("#cdLog").innerText.match(/Here it is|Done/g) || []).length > 1);
  // The archived row's own menu.
  await o.side(true); await p.evaluate((i) => document.querySelector('.gf-item[data-chat="' + i + '"] .gf-more, .gf-more[data-more="' + i + '"]').click(), ids[0]); await p.waitForSelector(o.phone ? ".ph-sheet" : '.gf-rowmenu [data-unarchive="' + ids[0] + '"], [role=menu] [data-unarchive="' + ids[0] + '"]'); await shot(o, "archive-6-archived-row-menu");
  if (o.phone) await o.line("Unarchive"); else await p.click('[role=menuitem][data-unarchive="' + ids[0] + '"]'); await p.waitForFunction(() => !document.querySelector("#cdSideArchived")); assert.equal(r.meta(ids[0]).archived, undefined);
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR2 the desktop app: a cloud chat not on screen that finishes, or waits for a yes, is told once, with the dot in the list; a click opens it; the switch off tells nothing", skip, each([["desktop", false]], async (r, where, dark) => {
  const [a, b] = [await r.scratch(), await r.scratch()]; does(r, [], "First."); for (const [id, t] of [[a, "Fix the cart"], [b, "Sort the photos"]]) { await r.send(id, t); await r.until(id); await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), title: t }); }
  const o = await open(r, { where, dark }), { p } = o, told = () => p.evaluate(() => window.__shown.map((n) => n.title + " | " + n.o.body));
  await o.openChat(b); await p.waitForTimeout(900); assert.deepEqual(await told(), [], "nothing old is told as the app opens");
  does(r, [], "The total is right now."); r.hold = (id) => id === a; await r.send(a, "and the tax"); await r.gate(1); await p.waitForTimeout(500); r.open();
  await p.waitForFunction(() => window.__shown.length > 0); await p.waitForTimeout(1200);
  assert.deepEqual(await told(), ["Coder finished · Fix the cart | The total is right now."]);
  // Waiting for a yes: told, and the dot says so.
  let n = 0; r.answer = () => (n++ ? say("ok") : run("npm publish")); await r.send(a, "publish it");
  await p.waitForFunction(() => window.__shown.length > 1); assert.match((await told())[1], /Coder needs your approval · Fix the cart \| Run: Runs it/);
  await p.waitForFunction((i) => /Waiting for you/.test(document.querySelector('.gf-item[data-chat="' + i + '"]').outerHTML + (document.querySelector('.gf-item[data-chat="' + i + '"]').parentElement || {}).outerHTML), a); await shot(o, "notify-1-waiting-dot");
  await p.evaluate(() => window.__shown[1].onclick()); await p.waitForFunction(() => /npm publish/.test(document.querySelector("#cdLog, .cd-composewrap").ownerDocument.body.innerText)); await shot(o, "notify-2-opened");
  // "When a job finishes" off: a finish is not told.
  r.answer = () => say("ok"); await r.json("projects/" + a + "/stop", { method: "POST", body: {} }); await r.until(a); await r.json("push/settings", { method: "POST", body: { decides: false } });
  await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(b); await p.waitForTimeout(800); r.hold = (id) => id === a; await r.send(a, "once more"); await r.gate(1); await p.waitForTimeout(500); r.open(); await r.until(a); await p.waitForTimeout(1200); assert.deepEqual(await told(), []);
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR3 Settings: the two switches and this device's own, on the website, the phone and the desktop app", skip, each([...EVERY, ["app", false]], async (r, where, dark) => {
  await r.scratch(); const o = await open(r, { where, dark }), { p } = o;
  await p.evaluate(() => window.CoderView && window.CoderView.settings ? window.CoderView.settings("general") : null).catch(() => null);
  if (!(await p.$("#cdSetPush, #cdPushHere, .cd-set-push"))) await p.goto("https://gofarther.test/settings/general", { waitUntil: "domcontentloaded" });
  await p.waitForFunction(() => /finished while you weren’t looking at it/.test(document.body.innerText));
  const t = await p.evaluate(() => { const e = [...document.querySelectorAll("*")].filter((x) => /finished while you weren’t looking at it/.test(x.textContent)).at(-1); e.scrollIntoView({ block: "center" }); return document.body.innerText; });
  assert.match(t, /On for this (computer|phone)|this (computer|phone)/); // ("app" is one from before 1.1; the newer ones: phone-app-page-1225, PA8)
  assert.equal(await p.evaluate(() => [...document.querySelectorAll("#gfApp input[type=checkbox]")].filter((x) => !x.classList.contains("cd-switch")).length), 0, "sliding switches only"); if (where === "app") assert.match(t, /The phone app can’t show notifications yet\. To get them on this phone, open gofarther\.dev in its browser/); await shot(o, "notify-3-settings");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

for (const place of EVERY) test("CR4 (" + place[0] + (place[1] ? ", dark" : "") + ") several repositories: picked on the new chat's screen with a branch each, shown under the box, their changes and pull requests one by one, one added and one taken out", skip, each([place], async (r, where, dark) => {
  await r.scratch(); const o = await open(r, { where, dark }), { p } = o, pick = async (n) => { await p.waitForSelector('[data-cl-repo="' + n + '"]'); await p.click('[data-cl-repo="' + n + '"]'); };
  for (const n of ["ana/shop"]) await may(r, "", n);
  await o.newChat(); await pick("ana/shop"); await p.waitForSelector("#cdClAdd"); assert.deepEqual(await o.outside(), []); await shot(o, "repos-1-one-picked");
  await p.click("#cdClAdd"); await p.waitForSelector("#cdNlRepoList"); assert.equal(await p.getAttribute('[data-cl-repo="ana/shop"]', "aria-pressed"), "true"); await shot(o, "repos-2-add"); await pick("ana/web");
  await p.click("#cdClAdd"); await pick("ana/api"); await p.waitForFunction(() => /trunk/.test((document.querySelector('[data-cl-mbranch="1"]') || {}).textContent || ""));
  await p.click('[data-cl-mbranch="0"]'); await p.waitForSelector('.cd-cl-mmenu [data-cl-branch="next"]'); assert.deepEqual(await o.outside(), []); await shot(o, "repos-3-branch"); await p.click('[data-cl-branch="next"]');
  assert.match(await o.text('[data-cl-mbranch="0"]'), /next/); assert.match(await o.text("#cdClBranch"), /main/, "the first one's stays"); await shot(o, "repos-4-three-picked");
  let id = ""; r.answer = (q, c) => { id = c; const k = r.seen.filter((x) => x.chat === c).length; return [run("echo '// tax' >> a.txt"), run("echo 'Prices with tax' >> ../" + c + "-x1/README.md"), say("Added the tax line to the shop and the website.")][Math.min(k, 3) - 1]; };
  await p.fill("#cdNlIn", "Show prices with tax"); await p.press("#cdNlIn", "Enter"); await p.waitForFunction(() => /Added the tax line/.test(document.querySelector("#gfApp").innerText)); await p.waitForFunction(() => document.querySelectorAll(".cd-cpr").length === 2);
  assert.deepEqual(r.meta(id).repos, [{ repo: "ana/web", base: "next" }, { repo: "ana/api", base: "trunk" }]);
  const line = (await o.text("#cdChatRepos")).replace(/\s+/g, " "); assert.match(line, new RegExp("ana/shop")); assert.match(line, /ana\/web/); assert.match(line, /ana\/api/); assert.deepEqual(await o.outside(), []); await shot(o, "repos-5-chat");
  // See changes, one repository at a time.
  await o.changes(); await p.waitForSelector('.cd-file[data-path="a.txt"]'); await p.selectOption("#cdChRepo", "ana/web"); await p.waitForSelector('.cd-file[data-path="README.md"]'); assert.match(await p.innerText("#cdCompare"), /next \(base\)/); assert.ok(await p.evaluate(() => { const e = document.querySelector(".cd-compare"); return e.scrollWidth <= e.clientWidth; }), "the bar's choices fit"); await p.click(".cd-file summary"); await shot(o, "repos-6-changes"); await o.changes();
  // A pull request in one, then in the first.
  await p.click('[data-cpr-make="ana/web"]'); await p.waitForFunction(() => /Pull request #20/.test((document.querySelector('[data-cpr="ana/web"]') || {}).innerText || "")); await p.click("#cdCprMake"); await p.waitForFunction(() => /Pull request #21/.test(document.querySelector("#cdCpr").innerText));
  assert.deepEqual(r.g.made.map((x) => [x.repo, x.base]), [["ana/web", "next"], ["ana/shop", "main"]]); await p.waitForFunction(() => document.querySelectorAll(".cd-cpr-ok").length === 2); await shot(o, "repos-7-pull-requests");
  // One taken out, another added from a branch.
  await p.click('[data-repo-out="ana/api"]'); await p.waitForFunction(() => !document.querySelector('[data-chat-repo="ana/api"]')); assert.match(await o.text("#cdLog"), /Took ana\/api out of this chat/);
  await p.click("#cdRepoAdd"); await p.waitForSelector('[data-repo-in="ana/api"]'); assert.equal(await p.$('[data-repo-in="ana/web"]'), null, "not one that is in it"); assert.deepEqual(await o.outside(), []); await shot(o, "repos-8-add-menu");
  await p.fill("#cdRepoQ", "github.com/bob/tools"); await p.waitForSelector('[data-repo-in="bob/tools"]'); await p.fill("#cdRepoQ", "api"); await p.click('[data-repo-br="ana/api"]'); await p.waitForSelector('[data-repo-from="next"]'); await shot(o, "repos-9-add-branch"); await p.click('[data-repo-from="next"]');
  await p.waitForSelector('[data-chat-repo="ana/api"]'); assert.equal(r.meta(id).repos[1].base, "next"); await shot(o, "repos-10-added");
  // While Coder works, they stay as they are.
  r.hold = () => true; await p.fill("#cdIn", "And the footer"); await p.press("#cdIn", "Enter"); await r.gate(1); await p.waitForSelector("#cdRepoAdd:disabled"); assert.ok(await p.$('[data-repo-out="ana/web"]:disabled')); r.open();
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

test("CR5 what the server refuses is said where it was asked, and nothing changes", skip, each([["web", false]], async (r, where) => {
  const id = (await r.json("projects", { method: "POST", body: { repo: "ana/shop" } })).project.id; does(r, []); await r.send(id, "hi"); await r.until(id);
  const o = await open(r, { where }), { p } = o; await o.openChat(id); await p.click("#cdRepoAdd"); await p.fill("#cdRepoQ", "eve/none"); await p.click('[data-repo-in="eve/none"]'); await p.waitForSelector(".cd-repo-err");
  assert.match(await o.text(".cd-repo-err"), /GitHub shows you no repository named eve\/none/); assert.equal(r.meta(id).repos, undefined); await shot(o, "repos-11-refused");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));

for (const place of EVERY) test("CR6 (" + place[0] + (place[1] ? ", dark" : "") + ") Auto-fix: a sliding switch on each pull request's own line, none on a read-only one; each fixed, tired and stopped by itself; one asked for in the chat brings its repository", skip, each([place], async (r, where, dark) => {
  const g = r.g, id = (await r.json("projects", { method: "POST", body: { repo: "ana/shop", repos: [{ repo: "ana/web" }, { repo: "bob/tools" }] } })).project.id, sw = '[data-cpr-fix="ana/web"]';
  await put(r, "coder/u1/rules/ana__shop.json", { allow: ["Bash", "Edit", "mcp__github__auto_fix"] });
  does(r, ["echo '// tax' >> a.txt", "echo tax > ../" + id + "-x1/tax.txt"], "Added the tax line to the shop and the website."); await r.send(id, "Show prices with tax"); await r.until(id);
  for (const repo of ["ana/shop", "ana/web"]) await r.json("projects/" + id + "/pr", { method: "POST", body: { repo } });
  const o = await open(r, { where, dark }), { p } = o; await o.openChat(id); await p.waitForSelector(sw);
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-cpr .cd-switch[role=switch]")].map((x) => [x.getAttribute("aria-label"), x.checked])), [["Auto-fix in ana/shop", false], ["Auto-fix in ana/web", false]]); await shot(o, "autofix-1-off");
  await p.click(sw); await p.waitForFunction((s) => { const x = document.querySelector(s); return x.checked && !x.disabled; }, sw); assert.equal(await p.isChecked("#cdCprFix"), false); assert.deepEqual([r.meta(id).fixes["ana/web"].on, r.meta(id).autofix], [true, undefined]); await shot(o, "autofix-2-one-on");
  // Its check fails: fixed in this chat, on its own.
  does(r, ["echo fixed > ../" + id + "-x1/fix.txt"], "The build failed because tax.txt had no total. I added it and pushed the fix."); await g.fails("ana/web", 21, "build"); await r.tick(); await r.settle();
  await p.waitForFunction(() => /I added it and pushed the fix/.test(document.querySelector("#cdLog").innerText)); assert.match(await o.text("#cdLog"), /Auto-fix #21 in ana\/web: The check "build" failed/); assert.deepEqual(await o.outside(), []); await shot(o, "autofix-3-fixed");
  // Three in a row: said on its line only.
  await put(r, "coder/u1/" + id + "/meta.json", { ...r.meta(id), fixes: { "ana/web": { on: true, tries: 3 } } }); await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(id); await p.waitForSelector(".cd-cpr-note"); assert.deepEqual(await p.$$eval(".cd-cpr-note", (x) => x.map((y) => y.textContent)), ["Auto-fix stopped after 3 tries in ana/web. Send a message here and it can try again."]); await shot(o, "autofix-4-three-tries");
  // An existing pull request's address pasted in the chat: its repository joins, on that branch; then one is told to stop.
  g.pull("ana/api", 41, "next"); const use = (args) => say("", [{ id: "f" + Math.random().toString(36).slice(2), type: "function", function: { name: "auto_fix", arguments: JSON.stringify(args) } }]); let left = [use({ pr: "https://github.com/ana/api/pull/41" })]; r.answer = () => left.shift() || say("I’m watching ana/api #41 now, and I’ll fix what fails there.");
  if (r.meta(id).repos.length > 2) { await p.click('[data-repo-out="bob/tools"]'); await p.waitForFunction(() => !document.querySelector('[data-chat-repo="bob/tools"]')); }
  await p.fill("#cdIn", "https://github.com/ana/api/pull/41 auto-fix it"); await p.press("#cdIn", "Enter"); await p.waitForSelector('[data-cpr-fix="ana/api"]'); assert.equal(await p.isChecked('[data-cpr-fix="ana/api"]'), true); assert.match(await o.text('[data-chat-repo="ana/api"]'), /next/); assert.deepEqual(await o.outside(), []); await shot(o, "autofix-5-asked-in-chat");
  left = [use({ pr: "21", on: false })]; await p.fill("#cdIn", "Stop watching the website’s pull request"); await p.press("#cdIn", "Enter"); await p.waitForFunction((s) => document.querySelector(s) && !document.querySelector(s).checked, sw); assert.equal(await p.isChecked('[data-cpr-fix="ana/api"]'), true);
  // Merged: its line has no switch any more, the others keep theirs.
  await g.closes("ana/api", 41); await p.reload({ waitUntil: "domcontentloaded" }); await o.openChat(id); await p.waitForFunction(() => /Merged/.test((document.querySelector('[data-cpr="ana/api"]') || {}).innerText || "")); assert.equal(await p.$('[data-cpr-fix="ana/api"]'), null); assert.ok(await p.$(sw)); await shot(o, "autofix-6-merged");
  assert.deepEqual(o.errors, []); await o.ctx.close();
}));
