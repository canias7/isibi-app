// A CHAT WITH BACKGROUND WORK, ON THE REAL PAGE (2026-12-30), for bg-window-1230.test.mjs: on the website, in the phone app, and in the desktop app
// (`desk`: a chat on this computer, over the app's bridge). What runs is a stand-in machine `m` that a test changes while the page is open; what a
// cloud machine says goes through the Worker's own lists first. No network, no AI.
import { readFileSync } from "node:fs";
import { chat, wait } from "../tool-line-kit.mjs";
import { site, PHONE_UA } from "../phone-site.mjs";
import * as R from "../../src/coder-routes.mjs";
import * as HC from "../../src/coder-helperchat.mjs";

export { wait };
export const job = (id, desc, o = {}) => ({ id, desc, command: desc, at: Date.now() - 61_000, deadline: 0, ...o });
export const HID = "a0123456789abcdef", HID2 = "afedcba9876543210";
/** m: { background, finished, earlier, late, untold, running, outs: { id: { lines, file, ended } | { chat, prompt, steps, helper } }, down, hold, asked, posts }. */
export const machine = (o = {}) => ({ background: [], finished: [], earlier: [], late: [], untold: 0, running: false, outs: {}, down: false, hold: null, asked: [], posts: [], ...o });

/** What its machine answers to a path of its own: [status, body], or "offline". */
async function ask(m, method, p, q, body) {
  m.asked.push(method + " " + p + (q.get("id") ? " " + q.get("id") : ""));
  if (method === "POST") m.posts.push([p, { ...body }]);
  if (m.hold && method === "POST") await m.hold;
  if (m.on) { const r = await m.on(method, p, q, body); if (r) return r; }
  if (m.down) return "offline";
  if (p === "/bgstate") return [200, { ok: true, background: m.background, finished: m.finished, earlier: m.earlier, late: m.late, untold: m.untold, hooks: 0, running: m.running }];
  if (p === "/bgout") { const o = m.outs[q.get("id")]; return [200, o ? { ok: true, id: q.get("id"), file: "", lines: [], ...(typeof o === "function" ? o() : o) } : { ok: false, why: "that background command is not running" }]; }
  if (p === "/bgstop") {
    const j = m.background.find((x) => x.id === body.id || (x.agentId && x.agentId === body.id)); if (!j) return [200, { ok: false, why: "that background command is not running" }];
    m.background = m.background.filter((x) => x !== j); if (!j.helper) m.finished = [{ ...j, ended: "stopped", endedAt: Date.now() }, ...m.finished];
    return [200, { ok: true }];
  }
  return [200, { ok: true }];
}
const leftOn = (m) => (m.background.length ? { leftOn: R.bgListOf(m.background) } : {});
/** The cloud's /background, as Coder's Worker answers it (coder-routes.mjs), from the same machine. */
async function cloud(m, method, u, body, project) {
  const q = u.searchParams, out = q.get("output");
  if (method === "GET" && out !== null) {
    if (!HC.outputIdOk(out)) return [400, { error: "no such background command" }];
    const r = await ask(m, "GET", "/bgout", new URLSearchParams({ id: out }), null); if (r === "offline") return m.down === "net" ? "offline" : [502, { error: "Coder's machine could not be reached" }];
    const o = r[1]; if (!o.ok) return [404, { error: o.why }];
    const own = HC.helperChatOf(o.chat);
    return { ok: true, id: out, file: o.file, lines: (o.lines || []).slice(-40), ...(typeof o.more === "boolean" ? { more: o.more } : {}), ...(o.ended ? { ended: o.ended } : {}), ...(/^job/.test(out) ? {} : { ...(own ? { chat: own } : {}), helper: o.helper || "agent", prompt: o.prompt || "", steps: o.steps || [], count: (o.steps || []).length }) };
  }
  if (method === "POST") {
    const p = body.move ? "/bgmove" : body.helper !== undefined || body.workflow ? "/wfctl" : "/bgstop";
    const r = await ask(m, "POST", p, new URLSearchParams(), body);
    if (r === "offline") return m.down === "net" ? "offline" : [409, { error: "Coder's machine could not stop it" }];
    if (!r[1].ok) return [409, { error: r[1].why || "no", ...(r[1].ended ? { ended: true } : {}) }];
    if (p !== "/bgstop") return { ok: true };
  }
  const r = await ask(m, "GET", "/bgstate", new URLSearchParams(), null);
  if (r === "offline") return m.down === "net" ? "offline" : [502, { ok: false, error: "Coder's machine could not be reached", project }];
  const s = r[1];
  if (project.kind === "gloopy") return { ok: true, background: R.bgListOf(s.background), finished: R.finishedListOf(s.finished), untold: s.untold, hooks: 0, running: s.running, project: { ...project, ...leftOn(m), finished: R.finishedListOf(s.finished) } }; // (a Mate's: gloopyBackground)
  return { ok: true, background: R.bgListOf(s.background), finished: R.finishedListOf(s.finished), earlier: R.earlierListOf(s.earlier), untold: s.untold, hooks: 0, running: s.running, project: { ...project, background: R.bgListOf(s.background), finished: R.finishedListOf(s.finished), lateCards: R.lateCardsOf(s.late) } };
}

/** Coder's chat (or a Mate's) in the cloud, at `width`: a phone's under 761. */
export async function cloudChat(b, m, o = {}) {
  const id = o.mate ? "gloopy-rosa" : "c2", pj = { id, title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", mode: "default", status: "idle", turn: 1, at: Date.now() - 6e5 };
  if (o.mate) for (const k of Object.keys(pj)) if (!["id", "status", "turn", "at"].includes(k)) delete pj[k];
  if (o.mate) Object.assign(pj, { name: "Rosa", look: { shape: "cat" }, title: "Rosa", kind: "gloopy", agent: "gloopy" });
  const x = await chat(b, { width: 1180, height: 820, ...(o.mate ? { mine: () => leftOn(m), looks: () => ({ background: R.bgListOf(m.background) }) } : {}), ...o, more: (key, body, u) => {
    if (o.more) { const r = o.more(key, body, u); if (r) return r; }
    if (/\/background$/.test(u.pathname) && u.pathname.includes("/" + id + "/")) return cloud(m, key.split(" ")[0], u, body, { ...pj, status: m.running ? "running" : "idle" });
    return null;
  } });
  if (o.scheme) await x.p.emulateMedia({ colorScheme: o.scheme });
  return tools(x.p, m, x);
}
/** The desktop app: a chat on this computer. `platform`: darwin or win32; `events`, `chats`: { id: machine }. */
export async function deskChat(b, chats, { dark = false, width = 1180, height = 820, scale = 1, platform = "darwin", events = {}, open = Object.keys(chats)[0], mate = false } = {}) {
  const CID = "0123456789abcdef0123456789abcdef", folder = platform === "win32" ? "C:\\Users\\ana\\shop" : "/Users/ana/shop", T = Date.now() - 6e5, bridged = { n: 0 };
  const proj = (id) => ({ id, title: "Chat " + id, repo: "", base: "", branch: "", where: "local", computer: "Mac", computerId: CID, folder, status: "idle", mode: "auto", turn: 1, at: T });
  const evs = (id) => [{ type: "user", text: "Hello from " + id, at: T }, ...((typeof events[id] === "function" ? events[id]() : events[id]) || [{ type: "text", text: "Words of " + id, at: T + 1 }, { type: "done", at: T + 2 }])];
  const init = `(() => { if (window.top !== window) return; const on = (n) => async (a) => { const r = await window.__bridge(n, a === undefined ? null : a); return r.v; };
    const l = { info: async () => ({ computer: "Mac", computerId: ${JSON.stringify(CID)}, platform: ${JSON.stringify(platform)}, home: ${JSON.stringify(folder.replace(/.shop$/, ""))}, signedIn: true, envNet: true }), signin: async () => ({ ok: true, computerId: ${JSON.stringify(CID)} }), stop: async () => ({ ok: true }), forget: async () => true, memory: async () => ({ ok: true, files: {} }), inspect: async () => ({ problem: "", grants: { allow: [], dirs: [], mode: "", hooks: [], files: [], bad: [] } }), settings: async () => ({}), setSettings: async (o) => o, archived: async () => ({}), envs: async () => [], start: async (a) => ({ ok: true, folder: a.folder }), trust: async () => true };
    for (const n of ["recent", "call"]) l[n] = on(n); window.gofartherDesktop = { local: l, platform: ${JSON.stringify(platform)} }; })();`;
  const api = (key) => {
    const one = /^GET \/api\/coder\/projects\/([\w-]+)$/.exec(key);
    if (one && chats[one[1]]) return { project: proj(one[1]), events: evs(one[1]), messages: [], queue: [] };
    if (key === "GET /api/coder/projects") return { projects: Object.keys(chats).map(proj) };
    return undefined;
  };
  const ctxReady = async (page) => page.context().exposeFunction("__bridge", async (n, a) => {
    if (n === "recent") return { v: [{ path: folder, name: "shop", trusted: true }] };
    bridged.n++; const m = chats[a.chat], [p, qs] = a.path.split("?"), q = new URLSearchParams(qs || "");
    if (!m) return { v: { status: 503, body: { error: "Coder stopped on this computer.", notRunning: true } } };
    if (/^\/(?:bg|wf)/.test(p)) { const r = await ask(m, a.method, p, q, a.body || {}); return { v: r === "offline" ? { status: 503, body: { error: "Coder stopped on this computer.", notRunning: true } } : { status: r[0], body: r[1] } }; }
    if (p === "/state") { const l = m.turn || []; return { v: { status: 200, body: { running: m.running, events: l.slice(Number(q.get("since")) || 0), next: l.length, background: m.background } } }; }
    return { v: { status: 200, body: { ok: true } } };
  });
  void mate;
  const s = await site({ newContext: async (c) => { const x = await b.newContext(c), page = { context: () => x }; await ctxReady(page); return x; } }, { width, height, scale, dark, touch: false, init, api, list: true });
  await s.ctx.route(/^https:\/\/gofarther\.test\/pane/, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: readFileSync(new URL("../../public/index.html", import.meta.url)) })); // (split view's second pane)
  const p = s.page, go = async (id) => { await p.evaluate((x) => window.CoderView.split.open(x), id); await p.waitForFunction((x) => { const l = document.querySelector("#gfApp .cd-thread"); return !!l && l.innerText.includes("Hello from " + x); }, id, { timeout: 15_000 }); };
  if (open) { await go(open); await wait(300); }
  return { ...tools(p, chats[open], { p, s, A: "#gfApp ", end: () => s.ctx.close() }), go, bridged };
}
const tools = (p, m, x) => {
  const A = x.A;
  return { ...x, m, link: () => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.textContent.trim() : null; }, A + ".cd-bglink"),
    until: async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await wait(80); } },
    openBg: async (kind = "") => { await p.click(A + ".cd-bglink"); await p.waitForSelector(A + ".cd-bgw-win"); if (kind) await p.click(A + '[data-bg-kind="' + kind + '"]'); },
    show: async (v) => { await p.click(A + "[data-bg-showmenu]"); await p.click(A + "[data-bg-show=" + v + "]"); },
    cards: () => p.locator(A + ".cd-bgw-list > .cd-bgp-card").evaluateAll((l) => l.map((c) => c.innerText.replace(/\s+/g, " ").trim())),
    end: async () => { const bad = x.s.errors; await x.end(); if (bad.length) throw new Error("the page threw: " + bad.join("; ")); } };
};
export { PHONE_UA };
