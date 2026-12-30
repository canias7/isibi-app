// A chat in Coder or with a Mate with the given events, for the tool line's tests (tool-line-*.test.mjs) and for a look at it.
import { site, PHONE_UA } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { IOS_UA, ANDROID_UA, shell } from "./fixtures/phone-shell.mjs";
// THE APPS (2026-12-30): `app: "ios" | "android"`, the page inside the phone app; `app: "mac" | "windows"`, inside the desktop app: Coder's chat is then one
// that runs on the computer, its steps read through the app's bridge.
const CID = "0123456789abcdef0123456789abcdef", DESK = { mac: ["Mac", "darwin", "/Users/ana/shop", "Macintosh; Intel Mac OS X 10_15_7"], windows: ["Windows", "win32", "C:\\Users\\ana\\shop", "Windows NT 10.0; Win64; x64"] };
const bridge = ([name, platform, folder]) => `window.gofartherDesktop = { local: { info: async () => ({ computer: ${JSON.stringify(name)}, computerId: "${CID}", platform: "${platform}", signedIn: true }), recent: async () => [{ path: ${JSON.stringify(folder)}, label: ${JSON.stringify(folder)}, name: "shop", trusted: true }],
  choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: "" }), signin: async () => ({ ok: true, computerId: "${CID}" }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => {}, call: (q) => window.__local(q) } };`;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const step = (id, tool, verb, command, output, more = {}, res = {}) => [{ type: "bash", id, ...(tool ? { tool, verb } : {}), command, ...more }, ...(output === null ? [] : [{ type: "result", id, code: 0, output, ...res }])];
export const app = (id, tool, input, output, res) => step(id, "connector", "Used", tool, output, { input: JSON.stringify(input) }, res);
/** `st.events` may be added to while it is open: the page asks for what is new. */
export async function chat(b, { mate = false, events = [], running = false, dark = false, width = 390, height = 844, prefs = null, ask = "Please have a look.", scale = 1, more = null, app: inApp = "", mine = () => ({}), looks = () => ({}) } = {}) {
  const desk = DESK[inApp], own = !!desk && !mate, id = mate ? "gloopy-rosa" : "c2", st = { running, events: [{ type: "user", text: ask }, ...events] }; let n = 0;
  const all = () => st.events.map((e) => { if (!e.at) e.at = Date.now() - 6e4 + n++ * 10; return e; });
  const project = () => ({ ...(mate ? { id, name: "Rosa", look: { shape: "cat" }, title: "Rosa", kind: "gloopy", agent: "gloopy" } : { id, title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", mode: "default", ...(own ? { repo: "", branch: "", base: "", where: "local", computer: desk[0], computerId: CID, folder: desk[2] } : {}) }), at: Date.now() - 6e5, turn: 1, status: st.running ? "running" : "idle", ...mine() });
  const f = phoneApi({});
  const api = async (key, body, u) => {
    if (key === "GET /api/coder/projects/" + id) return { project: project(), events: all(), messages: [], queue: [] };
    if (key === "GET /api/coder/projects/" + id + "/state") { const l = all(); return { running: st.running, events: l.slice(Number(u.searchParams.get("since")) || 0), next: l.length, project: project(), queue: [], ...(st.drafting ? { drafting: st.drafting } : {}), ...looks() }; }
    if (more) { const r = more(key, body, u); if (r) return r; }
    if (prefs && key === "GET /api/coder/settings") return { prefs };
    if (own && key === "GET /api/coder/projects/" + id + "/local-setup") return { ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" };
    const r = await f.api(key, body, u); if (own && key === "GET /api/coder/projects" && r && r.projects) return { ...r, projects: r.projects.map((c) => (c.id === id ? { ...c, ...project(), at: c.at } : c)) };
    return r;
  };
  // (What the app's runner answers of a chat on this computer.)
  const local = async (q) => { const at = String(q.path).split("?")[0], l = all(); if (more) { const r = more(q.method + " local" + at, q.body, null); if (r) return { status: 200, body: r }; }
    return { status: 200, body: at === "/state" ? { running: st.running, started: 1, events: l.slice(Number((/since=(\d+)/.exec(q.path) || [])[1]) || 0), next: l.length } : at === "/bgstate" ? { ok: true, background: [], finished: [], untold: 0, late: [], running: st.running } : at === "/git/changes" ? { ok: true, repo: false } : { ok: true } }; };
  const nb = own ? { newContext: async (o) => { const c = await b.newContext(o); await c.exposeFunction("__local", local); return c; } } : b;
  const s = await site(nb, { ua: inApp === "ios" ? IOS_UA : inApp === "android" ? ANDROID_UA : desk ? "Mozilla/5.0 (" + desk[3] + ") AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 GoFartherDesktop/1.0" : width < 761 ? PHONE_UA : "", init: desk ? bridge(desk) : inApp ? shell() : "", touch: width < 761, api, list: true, ready: false, dark, width, height, scale, start: mate ? "/gloopy" : "/" }), p = s.page;
  if (width < 761) {
    await p.waitForFunction(() => window.gfPhoneUI && document.querySelector('.gf-rail [data-agent="gloopy"]'));
    if ((await p.evaluate(() => /^\/gloopy/.test(location.pathname))) !== mate) await p.evaluate((x) => document.querySelector('.gf-rail [data-agent="' + x + '"]').click(), mate ? "gloopy" : "coder");
    await p.waitForFunction((q) => { const l = document.querySelector(q); if (!l) return false; if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); return true; }, mate ? "#gfRecents [data-gl]" : '#gfRecents .gf-item[data-chat="c2"]');
  }
  else if (!mate) { await p.waitForSelector('.gf-tab[data-agent="coder"]'); if (await p.evaluate(() => /^\/gloopy/.test(location.pathname))) await p.click('.gf-tab[data-agent="coder"]'); }
  const row = mate ? '#gfRecents [data-gl="gloopy-rosa"]' : '#gfRecents .gf-item[data-chat="c2"]', A = mate ? "#gfGloopyApp " : "#gfApp ";
  await p.waitForSelector(row, { state: "attached" }); await p.evaluate((q) => document.querySelector(q).click(), row);
  await p.waitForFunction(([q, t]) => (document.querySelector(q) || { innerText: "" }).innerText.includes(t), [A + ".cd-thread", ask]); await wait(700);
  const words = async (q) => (await p.locator(q).allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  return { p, s, st, A, words, end: () => s.ctx.close() };
}
