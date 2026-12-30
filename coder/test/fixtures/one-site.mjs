// The page in the desktop app (one-view.js), for its tests and its pictures: the real files of public/, a made-up
// account, made-up chats and a stand-in for the app's bridge. No network and no model. `on: false` is an app from before the places.
// `update`: what the app says of an update (true: ready); `news`: its What's new, { version, versions, pending, asked }.
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { isAppPath } from "../../src/coder-page.mjs";
// (PAGE_PUBLIC: another copy of coder/public, to see a test fail on the page as it was.)
const PUB = process.env.PAGE_PUBLIC || fileURLToPath(new URL("../../public/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const CID = "0123456789abcdef0123456789abcdef";
const AUTH = "window.Auth = { inApp: true, ready: Promise.resolve(), isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'sam@example.com', userId: () => 'u1', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {} };";
const VOICES = createRequire(import.meta.url)("../../desktop/voice-logic.js").VOICES.map((v) => ({ id: v.toLowerCase(), name: v }));
export const bridge = (o) => `(() => {
  const F = [{ path: '/Users/sam/my-shop', label: '~/my-shop', name: 'my-shop', trusted: true }];
  window.__one = { calls: [], place: null, at: null, live: null, set: { alwaysConnected: false, voice: 'ara', speed: 1.5, volume: 80, voiceModel: 'm1'${o.on ? ", voices: " + JSON.stringify(VOICES) + ", speeds: [0.7, 1.5], voiceModels: [{ id: 'm1', name: 'Grok Voice' }]" : ""} } };
  const W = window.__one, no = async () => ({});
  window.gofartherDesktop = {
    platform: '${o.platform}',
    local: { info: async () => ({ computer: 'Studio', home: '/Users/sam', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F, choose: async () => null, trust: async () => true, forget: async () => true, clone: no, branches: no, worktree: no,
      inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), activity: async () => ({ items: [], days: 30 }),
      call: async (o) => (o.path.startsWith('/state') ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true } }) },
    voice: { settings: async () => ({ ...W.set }), save: async (v) => { W.calls.push(['save', v]); Object.assign(W.set, v); return { ...W.set }; }, show: no, reply: no, event: async () => true, onCmd: (f) => { W.cmd = f; }, look: async () => ({}), onLook: () => {} },
    ${o.on ? `one: { voice: async (op, on) => { W.calls.push(['voice', op, on]); return { on: op !== 'stop' }; }, onVoice: (f) => { W.live = f; }, place: async () => ({ place: '${o.place || "coder"}' }), go: async (to) => { W.calls.push(['go', to]); return { place: to }; }, onPlace: (f) => { W.place = f; }, onQuiet: (f) => { W.quiet = f; }, squares: async (v) => { W.at = v; }, setLook: async (v) => { W.calls.push(['look', v]); },
      twoFactor: async () => ({ on: false }), twoFactorEnroll: async () => ({ factorId: 'f1', qr: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><rect width="4" height="4" fill="black"/></svg>', secret: 'JBSWY3DPEHPK3PXP' }), twoFactorEnable: async (f, c) => { W.calls.push(['tf', f, c]); return { ok: true, on: true }; }, twoFactorDisable: async () => ({ ok: true, on: false }),
      deleteAccount: async (c) => { W.calls.push(['del', c]); return { error: 'Not now.' }; }, wipe: async (c) => { W.calls.push(['wipe', c]); return { ok: true }; }${o.news ? `, news: { get: async () => { const n = ${JSON.stringify(o.news)}; return { version: n.version, asked: n.asked === true, pending: n.pending }; }, all: async () => ({ version: ${JSON.stringify(o.news.version)}, versions: ${JSON.stringify(o.news.versions)} }), opened: async () => { W.calls.push(['newsOpened']); }, shown: async () => { W.calls.push(['newsShown']); }, onAsk: (f) => { W.ask = f; } }` : ""} },
    update: { status: async () => (${JSON.stringify(o.update === true ? { state: "ready", version: "9.9.9" } : o.update || null)}), install: async () => { W.calls.push(['update']); }, onStatus: (f) => { W.update = f; } },` : ""}
  };
})();`;
const now = Date.now();
export const CHATS = [
  { id: "c2", title: "Update the packages", repo: "sam/my-shop", at: now - 6e4, status: "idle" },
  { id: "c1", title: "Fix login page", repo: "sam/my-shop", at: now, status: "running" },
  { id: "local-w", title: "Weekly report page", repo: "", where: "local", kind: "folder", folder: "/Users/sam/report", computer: "Studio", computerId: CID, at: now - 36e5, status: "idle" },
  { id: "c3", title: "Cart total is wrong", repo: "sam/my-shop", at: now - 72e5, status: "idle" },
  { id: "local-d", title: "Dark mode for the shop", repo: "", where: "local", kind: "folder", folder: "/Users/sam/my-shop", computer: "Studio", computerId: CID, at: now - 8e7, status: "idle" },
  { id: "c4", title: "Faster home page", repo: "sam/my-shop", at: now - 9e7, status: "idle" },
];
export const EVENTS = [
  { type: "user", text: "The login page jumps when the error shows. Can you fix it?" },
  { type: "text", text: "Fixed. The error had no space kept for it, so the form moved down each time it appeared. It now has its own line under the password box.\n\n```diff\n- .error { display: none; }\n+ .error { min-height: 20px; visibility: hidden; }\n```\n\nAll 24 tests pass. Want me to do the same on the sign-up page?" },
  { type: "done", text: "Done." },
];
export async function oneSite(browser, { on = true, dark = true, width = 1440, height = 900, scale = 1, open = "", place = "", update = false, news = null, platform = "darwin", gloopy = null, tz = undefined, web = !on && width <= 760, ua = "", touch = false, init = "", who = "" } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, serviceWorkers: "block", timezoneId: tz, ...(ua ? { userAgent: ua } : {}), ...(touch ? { hasTouch: true, isMobile: true } : {}), colorScheme: dark ? "dark" : "light" });
  await ctx.addInitScript((d) => { try { if (d && !localStorage.getItem("gf_theme")) localStorage.setItem("gf_theme", "dark"); } catch { /* none */ } }, dark);
  // (`web`: the website or the phone app, with no desktop app around it; a phone's width without the app is one.)
  if (!web) await ctx.addInitScript(bridge({ on, place, update, news, platform }));
  // (An account's first opening is on Mates, 2026-12-25; these start where they were last, in Coder.)
  await ctx.addInitScript(() => { try { if (!localStorage.getItem("gf_last_place")) localStorage.setItem("gf_last_place", "coder"); } catch { /* none */ } });
  if (init) await ctx.addInitScript(init);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH + (who ? "window.Auth.userId = () => " + JSON.stringify(who) + ";" : "") });
    if (u.pathname.startsWith("/api/")) {
      // (`gloopy`: what Gloopy's own addresses answer, by path after /api/coder; without it Gloopy is paused, as it is today.)
      const gl = gloopy && Object.entries(gloopy).find(([k]) => u.pathname === "/api/coder" + k);
      if (gl) return j(typeof gl[1] === "function" ? gl[1](m, u) : gl[1]);
      if (!gloopy && u.pathname === "/api/coder/gloopy") return u.searchParams.get("brief") === "1" ? j({ ok: true, paused: true, gloopy: null }) : j({ error: "Mate is not on yet.", paused: true }, 503);
      const one = /^\/api\/coder\/projects\/([^/]+)$/.exec(u.pathname), c = one && CHATS.find((x) => x.id === one[1]);
      if (c && m === "GET") return j({ project: { ...c, branch: "coder/fix", mode: "default" }, events: EVENTS, messages: [], queue: [], running: false });
      return j({ "/api/coder/github": { connected: true, login: "sam" }, "/api/coder/github/repos": { repos: [{ repo: "sam/my-shop" }, { repo: "sam/recipes" }] }, "/api/coder/projects": { projects: CHATS }, "/api/coder/settings": { prefs: {} }, "/api/coder/connectors": { connectors: [] }, "/api/coder/push": { key: "", decides: true, actions: true, devices: 0 } }[u.pathname] || {});
    }
    const f = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!f.startsWith(PUB) || !existsSync(f) || statSync(f).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(f)] || "application/octet-stream", body: readFileSync(f) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (r) => r.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  if (place !== "assistant") await p.waitForSelector(".gf-item[data-chat='c1']", { state: "attached", timeout: 20000 }); // (there, the side is the Mates')
  if (open === "new") { await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm"); }
  else if (open) { await p.$eval(".gf-item[data-chat='" + open + "']", (e) => e.click()); await p.waitForSelector("#cdForm"); }
  await p.waitForTimeout(300);
  return { ctx, p, errors };
}
