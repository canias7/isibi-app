// A CHAT OPEN ON A PHONE (2026-12-30): Coder's or a Mate's, on the real page with a stand-in server, for the tests of how a chat looks there.
import assert from "node:assert/strict";
import { site, settled, PHONE_UA } from "../phone-site.mjs";
import { phoneApi } from "./phone-list.mjs";

export const T = Date.now() - 60e3;
/** `who` is "coder" or "mate"; o: { title, running, queue, drafting, project, api, site }. `st` is what the server says next; `st.sent` what the page sent. */
export async function openChat(b, who, ev, o = {}) {
  const mate = who === "mate", id = mate ? "gloopy-travel" : "c1", st = { ev, running: !!o.running, queue: o.queue || [], drafting: o.drafting || null, sent: [], project: o.project || {} };
  const pj = () => ({ ...(mate ? { id, name: "Travel", look: { shape: "bunny" }, title: "Travel", kind: "gloopy", agent: "gloopy" } : { id, title: o.title || "My shop", repo: "ana/my-shop", branch: "main", base: "main", mode: "default" }), at: T, turn: 2, status: st.running ? "running" : "idle", ...st.project });
  const f = phoneApi({ state: { running: st.running }, chats: [{ id: "c1", title: o.title || "My shop", repo: "ana/my-shop", branch: "main", base: "main", status: "idle", turn: 2, at: T, ...(mate ? {} : st.project) }] });
  const api = async (k, body, q) => {
    if (/^(PATCH|POST|PUT|DELETE) /.test(k)) st.sent.push([k, body]);
    if (o.api) { const r = await o.api(k, body, q, st, pj); if (r !== undefined) return r; }
    if (k === "POST /api/coder/projects/" + id && body && body.title) { st.project = { ...st.project, title: body.title }; return { project: pj() }; }
    if (k === "GET /api/coder/projects/" + id) return { project: pj(), events: st.ev, messages: [], queue: st.queue };
    if (k === "GET /api/coder/projects/" + id + "/state") return { running: st.running, events: st.ev.slice(Number(q.searchParams.get("since")) || 0), next: st.ev.length, project: pj(), queue: st.queue, ...(st.drafting ? { drafting: st.drafting } : {}) };
    return f.api(k, body, q);
  };
  const s = await site(b, { ua: PHONE_UA, api, list: true, ready: false, start: mate ? "/gloopy" : "/", ...o.site }), p = s.page, A = mate ? "#gfGloopyApp " : "#gfApp ";
  await p.waitForFunction(() => window.gfPhoneUI && document.querySelector('.gf-rail [data-agent="gloopy"]'));
  if ((await p.evaluate(() => /^\/gloopy/.test(location.pathname))) !== mate) await p.evaluate((x) => document.querySelector('.gf-rail [data-agent="' + x + '"]').click(), mate ? "gloopy" : "coder");
  const row = mate ? '#gfRecents [data-gl="gloopy-travel"]' : '#gfRecents .gf-item[data-chat="c1"]'; await p.waitForSelector(row, { state: "attached" });
  await p.evaluate((q) => { if (window.gfPhoneUI.on() && !window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); document.querySelector(q).click(); }, row);
  await p.waitForSelector(A + ".cd-thread .cd-user"); await p.waitForTimeout(500); await settled(p);
  return { p, st, A, ctx: s.ctx, errors: s.errors,
    box: (q) => p.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }; }, A + q),
    css: (q, k) => p.evaluate(([x, n]) => getComputedStyle(document.querySelector(x))[n], [A + q, k]),
    end: async () => { assert.deepEqual(s.errors, []); await s.ctx.close(); } };
}
