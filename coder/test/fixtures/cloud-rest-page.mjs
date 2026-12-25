// ARCHIVE, "FINISHED" NOTIFICATIONS AND SEVERAL REPOSITORIES ON THE PAGE, FOR CLOUD CHATS (2026-12-24): on the website, the phone and
// the desktop app. The real page in a real browser, talking to Coder's real Worker with the real machine service and git behind it
// (fixtures/cloud-several.mjs); stand-ins for GitHub and the model only. No AI call.
//
// The page and its helpers, for cloud-rest-page-1224.test.mjs and cloud-autofix-page-1224.test.mjs (one file until 2026-12-25: on a busy
// machine it ran past the test runner's limit).
//   REST_SHOTS=<folder> node --test test/<one of them>    also saves pictures, two pixels to the point
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../../src/coder-page.mjs";
import { handleCoder } from "../../src/coder-routes.mjs";
import { several } from "./cloud-several.mjs";
import { say, run, put, sleep } from "./cloud-rig.mjs";

let chromium = null;
for (const from of [import.meta.url, "/home/user/isibi-app/coder/desktop/package.json"]) if (!chromium) try { chromium = createRequire(from)("playwright").chromium; } catch { chromium = null; }
export const skip = { skip: !chromium && "playwright not installed", timeout: 240000 };
const PUB = new URL("../../public/", import.meta.url).pathname, SHOTS = process.env.REST_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'me@x.y', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => {}, onChange: () => {} };";
const DESK = `localStorage.setItem('gf_runs_on', '{"coder":"cloud"}'); window.__gfNewsMs = 300; window.__shown = [];
  class N { constructor(t, o) { this.title = t; this.o = o || {}; window.__shown.push(this); } close() {} } N.permission = 'granted'; N.requestPermission = async () => 'granted'; window.Notification = N;
  window.gofartherDesktop = { desk: new Proxy({ focus: () => {} }, { get: (t, k) => t[k] || (/^on[A-Z]/.test(String(k)) ? () => () => {} : async () => null) }),
    local: { info: async () => ({ computer: 'Studio', computerId: '0123456789abcdef0123456789abcdef', platform: 'darwin', signedIn: true }), recent: async () => [], envs: async () => [], trust: async () => true, choose: async () => null, start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: async () => ({ status: 200, body: { ok: true } }) } };`;
let B = null;
export const browser = async () => (B = B || await chromium.launch({ executablePath: existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : undefined, args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });

/** The page on `where` ("web", "phone", "desktop") for the rig `r`. */
export async function open(r, { where = "web", dark = false } = {}) {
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
export const shot = async (o, name) => { if (SHOTS) { await o.p.waitForTimeout(350); await o.p.screenshot({ path: path.join(SHOTS, name + "-" + o.tag + ".png") }); } };
export const EVERY = [["web", false], ["web", true], ["phone", false], ["desktop", false], ["desktop", true]];
export const may = (r, id, repo) => put(r, "coder/u1/rules/" + (repo ? repo.replace("/", "__") : "scratch-" + id) + ".json", { allow: ["Bash", "Edit"] });
export const does = (r, cmds, end = "Done.") => { let n = 0; r.answer = () => (n < cmds.length ? run(cmds[n++]) : say(end)); };
export const each = (list, f) => async () => { for (const [where, dark] of list) { const r = await several(); try { await f(r, where, dark); } finally { r.stop(); } } };
