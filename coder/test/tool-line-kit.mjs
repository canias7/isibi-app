// A chat in Coder or with a Mate with the given events, for the tool line's tests (tool-line-*.test.mjs) and for a look at it.
import { site, PHONE_UA } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const step = (id, tool, verb, command, output, more = {}, res = {}) => [{ type: "bash", id, ...(tool ? { tool, verb } : {}), command, ...more }, ...(output === null ? [] : [{ type: "result", id, code: 0, output, ...res }])];
export const app = (id, tool, input, output, res) => step(id, "connector", "Used", tool, output, { input: JSON.stringify(input) }, res);
/** `st.events` may be added to while it is open: the page asks for what is new. */
export async function chat(b, { mate = false, events = [], running = false, dark = false, width = 390, height = 844, prefs = null, ask = "Please have a look.", scale = 1, more = null } = {}) {
  const id = mate ? "gloopy-rosa" : "c2", st = { running, events: [{ type: "user", text: ask }, ...events] }; let n = 0;
  const all = () => st.events.map((e) => { if (!e.at) e.at = Date.now() - 6e4 + n++ * 10; return e; });
  const project = () => ({ ...(mate ? { id, name: "Rosa", look: { shape: "cat" }, title: "Rosa", kind: "gloopy", agent: "gloopy" } : { id, title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", mode: "default" }), at: Date.now() - 6e5, turn: 1, status: st.running ? "running" : "idle" });
  const f = phoneApi({});
  const api = async (key, body, u) => {
    if (key === "GET /api/coder/projects/" + id) return { project: project(), events: all(), messages: [], queue: [] };
    if (key === "GET /api/coder/projects/" + id + "/state") { const l = all(); return { running: st.running, events: l.slice(Number(u.searchParams.get("since")) || 0), next: l.length, project: project(), queue: [], ...(st.drafting ? { drafting: st.drafting } : {}) }; }
    if (more) { const r = more(key, body, u); if (r) return r; }
    if (prefs && key === "GET /api/coder/settings") return { prefs };
    return f.api(key, body, u);
  };
  const s = await site(b, { ua: width < 761 ? PHONE_UA : "", touch: width < 761, api, list: true, ready: false, dark, width, height, scale, start: mate ? "/gloopy" : "/" }), p = s.page;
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
