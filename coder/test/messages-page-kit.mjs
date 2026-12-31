// The world for the page tests of a team's Messages: the real page, sign-in script, Worker and room (Mates scripted: no AI call), its open line
// carried by hand (a page here has no network), the phone app's and the desktop app's bridges, and what a test holds back or loses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync, crc32 } from "node:zlib";
import { open, skip } from "./team-page-kit.mjs";
import { talk } from "./messages-fakes.mjs";

export const HOME = "https://gofarther.test", ROSA = "gloopy-chat-aaaaaaaaaaa1", PIP = "gloopy-chat-aaaaaaaaaaa2";
/** A picture of one colour with a lighter hill. */
export function png(w, h, a = [168, 200, 224], b = [214, 188, 140]) {
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = y > h * 0.55 + Math.sin(x / w * 7) * h * 0.12 ? b : a; rows.set(c, y * (w * 3 + 1) + 1 + x * 3); }
  const part = (t, d) => { const o = Buffer.alloc(d.length + 12); o.writeUInt32BE(d.length); o.write(t, 4, "latin1"); d.copy(o, 8); o.writeUInt32BE(crc32(o.subarray(4, d.length + 8)) >>> 0, d.length + 8); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}
/** Ana, with the Mate Rosa; Leo and Mia; a group of the three ("Orders"), and a chat of Leo and Ana. */
export async function shop(o = {}) {
  const w = talk({ mail: true, ...o, more: { APP_ORIGIN: HOME, ...(o.more || {}) } }), who = {}, at = {};
  for (const [k, name] of [["ana", "Ana"], ["leo", "Leo"], ["mia", "Mia"]]) { who[k] = w.as(k); await who[k].post("/profile", { name }); }
  const t = await w.team(who.ana); at.ana = t; for (const k of ["leo", "mia"]) at[k] = await w.join(t, who.ana, who[k]);
  await w.ai.mate(t.place, ROSA, "Rosa"); const m = Object.fromEntries(Object.keys(who).map((k) => [k, w.at(who[k], t)]));
  const g = await m.ana.group("Orders", who.leo, who.mia), dm = await m.leo.dm(who.ana); await m.leo.say(dm, "Hello Ana"); await m.leo.say(g, "First one");
  return { w, t, at, who, m, g, dm, ...who };
}
/** The page's WebSocket, to the room of this little world. `net.down`: no line, and none can be made; `net.dead`: the lines there are carry nothing more, and nobody says so. */
const wire = (s, net) => async (ctx) => {
  const socks = new Map(); let n = 0;
  await ctx.exposeBinding("__line", async ({ page }, what, id, x) => {
    if (what === "open") {
      net.asked++; if (net.down) return null; const [, team, ticket] = x, r = await s.w.fetch(new Request("https://coder.test/api/coder/messages/" + team + "/live", { headers: { upgrade: "websocket", "sec-websocket-protocol": "gf-messages, " + ticket } }));
      if (r.status !== 101) return null; const ws = r.webSocket, k = ++n, room = s.w.room({ id: team }); socks.set(k, { ws, room }); net.lines.add(ws);
      ws.onmessage = (d) => { if (net.dead === true || (net.dead && net.dead.has(ws))) return; page.evaluate(([i, y]) => window.__lines[i] && window.__lines[i].in(y), [k, d]).catch(() => {}); };
      const gone = ws.gone; ws.gone = (y) => { gone(y); net.lines.delete(ws); page.evaluate(([i, c]) => window.__lines[i] && window.__lines[i].end(c), [k, ws.code || 1006]).catch(() => {}); }; ws.drop = () => { ws.open = false; room.it.webSocketClose(ws, 1006); ws.gone(ws); }; return k;
    }
    const l = socks.get(id); if (!l || !l.ws.open) return null; if (net.dead && net.dead.has(l.ws)) { if (what === "close") l.ws.drop(); return null; }
    if (what === "send") { if (x === "ping") return void page.evaluate((i) => window.__lines[i].in("pong"), id).catch(() => {}); net.sent.push(JSON.parse(x)); await l.room.it.webSocketMessage(l.ws, x); } else l.ws.drop(); return null;
  });
  await ctx.addInitScript(() => {
    window.__lines = {}; window.WebSocket = class { constructor(u, p) { this.readyState = 0; window.__line("open", 0, [u, /messages\/([^/]+)\/live/.exec(u)[1], p[1]]).then((k) => { if (!k) { this.readyState = 3; this.onclose && this.onclose({ code: 1006 }); return; } this.k = k; window.__lines[k] = { in: (d) => this.onmessage && this.onmessage({ data: d }), end: (c) => { this.readyState = 3; this.onclose && this.onclose({ code: c }); } }; this.readyState = 1; this.onopen && this.onopen(); }); } send(d) { window.__line("send", this.k, d); } close() { this.readyState = 3; if (this.k) window.__line("close", this.k); } };
    // (What a test holds back or loses, by a piece of its address: `__slow`, `__lose` (the server has it, the page never hears).)
    const f = window.fetch; window.__slow = {}; window.__lose = {}; window.fetch = async (...a) => { const u = String((a[0] && a[0].url) || a[0]), r = await f(...a); for (const k of Object.keys(window.__slow)) if (u.includes(k)) await window.__slow[k]; for (const k of Object.keys(window.__lose)) if (u.includes(k) && window.__lose[k]-- > 0) throw new TypeError("lost"); return r; };
  });
};
/** The desktop app's bridge: what Messages uses of it. Its window is in front till `__front(false)`; its notifications are kept in `__told`, each with its `onclick`. */
const desktop = (c) => c.addInitScript(() => {
  let front = true; window.__told = []; window.__fronts = 0;
  document.hasFocus = () => front; window.__front = (on) => { front = on; dispatchEvent(new Event(on ? "focus" : "blur")); };
  window.Notification = class { constructor(title, o) { this.title = title; Object.assign(this, o || {}); window.__told.push(this); } close() { this.shut = true; } static requestPermission() { return Promise.resolve("granted"); } }; window.Notification.permission = "granted";
  window.gofartherDesktop = { platform: "win32", desk: new Proxy({ focus: () => { window.__fronts++; window.__front(true); } }, { get: (t, k) => t[k] || (/^on/.test(String(k)) ? () => () => {} : async () => null) }) };
});
/** This computer's chats in the desktop app (`o.before`): `run` is the app's own store of them (desktop/chat-store.js), `pc` this computer's id. */
export const keeps = (run, pc) => async (c) => { await c.exposeBinding("__chats", (_s, o) => run(o)); await c.addInitScript((id) => { const nil = async () => null, L = { info: async () => ({ computer: "Desk", computerId: id, platform: "win32", signedIn: true }), signin: async () => ({ ok: true, computerId: id }), chats: (o) => window.__chats(JSON.parse(JSON.stringify(o))), retention: async () => ({ ok: true }), running: async () => [] }; Object.defineProperty(window.gofartherDesktop, "local", { value: new Proxy(L, { get: (t, k) => t[k] || (/^on/.test(String(k)) ? () => () => {} : nil) }) }); }, pc); };
/** The phone app's bridge (Capacitor): `__calls` is what was asked of the phone. */
const phoneApp = (platform) => (c) => c.addInitScript((os) => {
  window.__calls = []; const on = {}; window.__say = (k, x) => (on[k] || []).forEach((f) => f(x));
  const P = (name, fns) => new Proxy({ addListener: (e, f) => { (on[name + "." + e] = on[name + "." + e] || []).push(f); } }, { get: (t, k) => t[k] || (fns.includes(k) ? async (a) => { window.__calls.push([name + "." + k, a]); return k === "writeFile" ? { uri: "file:///" + a.path } : {}; } : undefined) });
  window.Capacitor = { getPlatform: () => os, isNativePlatform: () => true, Plugins: { App: P("App", ["getLaunchUrl", "minimizeApp"]), Browser: P("Browser", ["open", "close"]), Filesystem: P("Filesystem", ["writeFile", "rmdir"]), Share: P("Share", ["share"]), SystemBars: P("SystemBars", ["setStyle"]), GoFarther: P("GoFarther", ["save", "info"]), PushNotifications: P("PushNotifications", ["checkPermissions", "register", "requestPermissions", "unregister", "createChannel"]) } };
}, platform);
/**
 * A test: `make()` the world, `f(s)` with `s.page(person, o)`. o: { at (an address), where: "web" | "phone" | "small", app: "desktop" | "ios" | "android", before }.
 * No error on any page is ever fine.
 */
export const run = (name, make, f, o = {}) => (o.only ? test.only : test)(name, { ...skip, ...(o.timeout ? { timeout: o.timeout } : {}) }, async () => {
  const s = await make(), pages = [];
  s.page = async (who, q = {}) => {
    const net = { lines: new Set(), down: false, dead: null, asked: 0, sent: [] }, phone = ["ios", "android"].includes(q.app);
    const x = await open(s.w, who, { team: s.at[Object.keys(s.who).find((k) => s.who[k] === who)], at: "/messages", ...(phone ? { where: "phone" } : {}), ...q, before: async (c) => {
      await wire(s, net)(c); if (q.app === "desktop") await desktop(c); if (phone) { await phoneApp(q.app)(c); await c.addInitScript((a) => Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (" + (a === "ios" ? "iPhone; CPU iPhone OS 18_0 like Mac OS X" : "Linux; Android 15; Pixel 9") + ") AppleWebKit/605 Mobile GoFartherApp/1.2" }), q.app); }
      if (q.before) await q.before(c);
    } });
    x.net = net; x.$ = (y) => x.p.locator(y); pages.push(x); return x;
  };
  try { await f(s); for (const x of pages) assert.deepEqual(x.errors, []); } finally { for (const x of pages) await x.ctx.close().catch(() => {}); s.w.end(); }
});
export const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("never: " + what); };
export const say = async (p, t) => { await p.fill("#msIn", t); await p.press("#msIn", "Enter"); };
export const log = async (p) => (await p.innerText(".ms-log")).replace(/\s+/g, " ").trim();
export const link = (s, c) => "/messages?team=" + s.t.id + "&c=" + c;
export const row = (p, name) => p.locator("#gfMsgSide .ms-row", { has: p.locator("b", { hasText: new RegExp("^" + name + "$") }) }).first();
export const rows = (p) => p.$$eval("#gfMsgSide .ms-row .ms-rt b", (l) => l.map((x) => x.textContent));
/** What a call named by a piece of its address answers waits, and goes. */
export const hold = (p, k) => p.evaluate((x) => { window.__slow[x] = new Promise((ok) => { window.__go = ok; }); }, k), go = (p, k) => p.evaluate((x) => { delete window.__slow[x]; window.__go(); }, k);
/** The person's count of unread messages in a chat, as the server has it. */
export const unread = async (m, c) => (await m.start()).chats.find((q) => q.id === c).unread;
