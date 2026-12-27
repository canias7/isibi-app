// THE PLUGINS PAGE IN CHROMIUM over Coder's real server code for plugins, marketplaces and skills, a stand-in GitHub, and a stand-in
// for the chat's runner: used by features-plugins-page-1222.test.mjs and skill-new-page-1222.test.mjs. No network, no AI call.
// FP_SHOT=<dir> saves pictures; FP_PUB: another copy of the page.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { handleCoderSkills } from "../src/coder-skills-page.mjs";
import { handlePluginRoutes, readSuggestCards } from "../src/coder-plugins.mjs";
import { skillEventList } from "../container/coder-skills.mjs";
import { github } from "./features-plugins-scenarios.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed", timeout: 200_000 };
const PUB = process.env.FP_PUB || new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}), resend: async () => ({}), sendReset: async () => ({}), handleUrl: () => {}, needsProof: () => false, proveCode: async () => ({}), onChange: () => {}, init: async () => {} };";
const CID = "0123456789abcdef0123456789abcdef", ID = "local-hk1", ENV = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") };
const memBucket = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? { text: async () => { const v = m.get(k); return typeof v === "string" ? v : Buffer.from(v).toString(); } } : null), put: async (k, v) => { m.set(k, typeof v === "string" ? v : new Uint8Array(v)); }, delete: async (k) => { m.delete(k); } }; };

async function open(browser, { dark = false, W = 1300, H = 900, skills = [], newLook = false, events = [], scale = 1 } = {}) {
  const g = github(), bucket = memBucket(), s = { g, bucket, fail: "", calls: [], skills };
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", colorScheme: dark ? "dark" : "light", deviceScaleFactor: scale });
  if (dark) await ctx.addInitScript(() => { try { localStorage.setItem("gf_theme", "dark"); } catch (e) { /* none */ } });
  await ctx.exposeFunction("__skills", () => (s.fail ? null : { status: 200, body: { ok: true, skills: skillEventList(s.skills, "/w/calc"), issues: s.issues || [] } }));
  await ctx.addInitScript(`window.gofartherDesktop = { ${newLook ? "one: { voice: async () => ({ on: false }), onVoice: () => {}, place: async () => ({ place: 'coder' }), go: async (to) => ({ place: to }), onPlace: () => {}, squares: async () => {}, setLook: async () => {} }, " : ""}local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '/w/calc', label: 'calc', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { (window.__asked ||= []).push(q.path); if (/skills=1/.test(q.path)) return window.__skills(); if (/^.state/.test(q.path)) return { status: 200, body: { running: false, events: [], next: 0 } }; return { status: 200, body: { ok: true } }; } } };`);
  const P = { id: ID, name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: "/w/calc", mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method(), parts = u.pathname.split("/").slice(3);
    const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (["plugins", "owner-skills", "coder-skills", "suggest-cards"].includes(parts[0])) {
      if (m !== "GET") s.calls.push(m + " " + parts.join("/"));
      if (s.fail === "offline") return route.abort();
      if (s.fail) return j({ error: "Coder's storage is having trouble. Try again in a minute." }, 503);
      if (s.slow) await new Promise((r) => setTimeout(r, s.slow));
      const q = new Request(u.href, { method: m, ...(m === "GET" || m === "DELETE" ? {} : { body: req.postData() || "{}" }) }), r = await handleCoderSkills(q, bucket, { id: "u1", email: "ana@test.dev" }, parts) || await handlePluginRoutes(q, bucket, "u1", parts, { fetchFn: g.fetchFn, env: ENV });
      return route.fulfill({ status: r.status, contentType: "application/json", body: await r.text() });
    }
    if (u.pathname.startsWith("/api/")) {
      const at = u.pathname.slice("/api/coder".length);
      if (at === "/projects/" + ID) return j({ project: P, events: [{ type: "user", text: "Calc" }, { type: "done", text: "Looked." }, ...events], messages: [], queue: [], suggestCards: await readSuggestCards(bucket, "u1", ID) });
      if (at === "/projects") return j({ projects: [{ id: ID, title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now(), folder: "/w/calc" }] });
      if (at === "/github") return j({ connected: false });
      if (at === "/connectors") return j({ connectors: [], catalog: [], later: [] });
      if (at === "/settings") return j({ prefs: {} });
      return j({ ok: true, project: P, toolsPage: {}, rules: { allow: [] }, mode: "default" });
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="' + ID + '"]', { state: "attached", timeout: 20_000 });
  await p.evaluate((id) => document.querySelector('.gf-item[data-chat="' + id + '"]').click(), ID);
  await p.waitForTimeout(400);
  const skillsPage = async () => { await p.evaluate(() => { history.pushState(null, "", "/plugins/skills"); dispatchEvent(new PopStateEvent("popstate")); }); await p.waitForSelector('.cd-page :is([data-row], .mks-none button)', { timeout: 20_000 }); };
  const again = async () => { await p.click('[data-mks-top="connectors"]'); await p.click('[data-mks-top="skills"]'); await p.waitForSelector(".cd-page [data-row]"); };
  const panel = async (o = {}) => { await p.evaluate((x) => { window.CoderPluginsUI.pluginsPanel(x); }, o); await p.waitForSelector(".cpx-panel [data-pp-tab]"); };
  return { s, p, g, ctx, bucket, errors, skillsPage, again, panel, done: () => ctx.close() };
}
const text = async (p, sel) => ((await p.textContent(sel).catch(() => "")) || "").replace(/\s+/g, " ").trim();
const said = (p, re) => p.waitForFunction((r) => new RegExp(r).test((document.querySelector(".cpx-panel .cpx-note") || {}).textContent || ""), re.source, { timeout: 15_000 }).catch(async () => assert.fail("waited for " + re + ", the page says: " + await text(p, ".cpx-panel .cpx-note") + " " + await text(p, ".cpx-panel .cpx-err")));
const shot = async (p, n) => { if (process.env.FP_SHOT) await p.screenshot({ path: join(process.env.FP_SHOT, n + ".png") }); };
export { chromium, skip, PUB, ID, ENV, memBucket, open, text, said, shot };
