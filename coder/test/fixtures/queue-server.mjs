// A SMALL SERVER FOR WHAT WAITS IN A CHAT (2026-12-30), for the tests of what a person sees while Coder or a Mate works: it knows a message by
// its own id (`mid`), as the real one does. It goes into openChat (phone-chat.mjs) as `api`. No AI, no network.
import { openChat, T } from "./phone-chat.mjs";

export const DESK = { width: 1280, height: 820, touch: false, ua: "" };
export const PLACES = [["coder", "website", DESK], ["mate", "website", DESK], ["coder", "phone", {}], ["mate", "phone", {}]];
export const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const EV = () => [{ type: "user", text: "Make the page blue", at: T }, { type: "text", text: "On it.", at: T + 1 }];
/** Waits until `f` is true, or fails saying what was waited for and `now`, what there was. */
export async function until(f, what, now = async () => "", most = 20000) { for (const end = Date.now() + most; Date.now() < end; await sleep(40)) if (await f()) return; throw new Error("waited in vain: " + what + " " + JSON.stringify(await now())); }

/** `got`: the messages that arrived, once each; `asks`: every try. `cut`: nothing arrives. `lose`: it arrives, its answer doesn't. `refuse`: a
 *  refusal `[status, words]`. `delay`: ms before a message is there, `late` before its answer leaves. `stuck`: a
 *  promise: what is sent meanwhile never arrives. `old`: ms the chat's own looks are behind. */
export function queueServer(o = {}) {
  const s = { got: [], asks: [], stops: 0, now: 0, takes: [], cut: false, lose: false, refuse: null, delay: o.delay ?? 300, late: 0, old: 0, st: null, seq: 0 };
  s.api = async (k, body, q, st, pj) => {
    s.st = st;
    const m = /^(POST|GET) \/api\/coder\/projects\/[^/]+(?:\/(message|queue|stop|state|screen))?$/.exec(k), at = m && m[1] + (m[2] ? " " + m[2] : "");
    if (o.chats && k === "GET /api/coder/projects") return { projects: [pj(), { id: "c2", title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", status: "idle", turn: 1, at: T - 1 }], cloud: true };
    if (/\/projects\/c2(\/state)?$/.test(k)) { const p = { id: "c2", title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", status: "idle", turn: 1, at: T - 1 }, events = [{ type: "user", text: "Add dark mode", at: T - 1 }]; return { ok: true, project: p, events, running: false, next: 1, messages: [], queue: [] }; }
    if (!at || k.split("/")[4] !== pj().id) return; // (another chat's, or another Mate's: not this one's)
    if (s.cut) return "offline";
    if (at === "GET" || at === "GET state") {
      const list = [...st.queue], ev = [...st.ev], run = st.running; await sleep(s.old);
      return at === "GET" ? { project: { ...pj(), status: run ? "running" : "idle" }, events: ev, messages: [], queue: list } : { running: run, events: ev.slice(Number(q.searchParams.get("since")) || 0), next: ev.length, project: { ...pj(), status: run ? "running" : "idle" }, queue: list };
    }
    if (at === "POST message") {
      s.asks.push(body); if (s.stuck) { await s.stuck; return "offline"; } await sleep(s.delay);
      if (s.cut) return "offline";
      if (s.refuse) return [s.refuse[0], { error: s.refuse[1] }];
      const again = s.got.find((x) => x.mid === body.mid); let r;
      if (again) r = { ok: true, queued: true, again: true, qid: again.qid, queue: st.queue, project: pj() };
      else if (st.running || (body.waits && st.project && (st.project.waiting || st.project.parked))) { const e = { qid: "q" + ++s.seq, text: body.text, at: Date.now(), mid: body.mid }; s.got.push({ ...body, qid: e.qid }); st.queue = [...st.queue, e]; r = { ok: true, queued: true, qid: e.qid, queue: st.queue, project: pj() }; }
      else { s.got.push(body); st.running = true; st.project = { ...st.project, mid: body.mid, turn: (Number(pj().turn) || 0) + 1 }; st.ev = [...st.ev, { type: "user", text: body.text, at: Date.now() }]; r = { ok: true, project: pj() }; }
      await sleep(s.late);
      return s.lose || s.cut ? "offline" : r;
    }
    if (at === "POST stop") { s.stops++; s.end(); return { ok: true }; }
    // (A Mate's computer: taken over only while nothing runs, as the real one.)
    if (at === "POST screen" && body.take === true && st.running) return [409, { error: "Mate is working in its browser. Stop it first, then take over." }];
    if (at === "POST screen" || at === "GET screen") { if (body && typeof body.take === "boolean") s.taken = body.take; return { ok: true, view: "screen", hash: "a1", w: 1280, h: 800, control: !!s.taken, working: !!st.running }; }
    if (at === "POST queue") {
      if (body.now) { s.now++; s.read(); return { ok: true, queue: st.queue }; }
      await sleep(s.delay); const e = st.queue.find((x) => x.qid === body.remove); s.takes.push(body.remove); st.queue = st.queue.filter((x) => x !== e);
      return e ? { ok: true, text: e.text, queue: st.queue } : [409, { error: "It was read already, so it stays in the conversation.", queue: st.queue }];
    }
  };
  /** The job reads what waits, at its next step. */
  s.read = () => { const st = s.st; st.ev = [...st.ev, ...st.queue.map((q) => ({ type: "user", text: q.text, at: Date.now(), qid: q.qid }))]; st.queue = []; };
  /** The job ends; what waits starts the next one. */
  s.end = () => { const st = s.st; st.ev = [...st.ev, { type: "done", at: Date.now() }]; if (st.queue.length) s.read(); else st.running = false; };
  s.texts = () => s.got.map((x) => x.text);
  return s;
}

/** A chat open with that server. `c.look()`: what waits, what was said, what is in the box, what is said under it. */
export async function queueChat(b, who, site, o = {}) {
  const s = queueServer(o), c = await openChat(b, who, o.ev || EV(), { running: o.running !== false, queue: o.queue || [], api: s.api, project: o.project, site: { who: "u1", ...site } });
  c.s = s; c.phone = !site.width; c.row = who === "mate" ? '#gfRecents [data-gl="gloopy-travel"]' : '#gfRecents .gf-item[data-chat="c1"]';
  c.other = who === "mate" ? '#gfRecents [data-gl="gloopy-rosa"]' : '#gfRecents .gf-item[data-chat="c2"]';
  c.look = () => c.p.evaluate((a) => { const t = (q) => [...document.querySelectorAll(a + q)].filter((e) => e.checkVisibility()).map((e) => e.textContent.trim()); const i = document.querySelector(a + "#cdIn"); return { waits: t(".cd-queued .cd-bubble"), said: t(".cd-user:not(.cd-queued) .cd-bubble").slice(1), box: i ? i.value : null, why: t(".cd-errbar").join(" ") }; }, c.A);
  c.say = async (t) => { await c.p.focus(c.A + "#cdIn"); await c.p.keyboard.type(t); await c.p.keyboard.press("Enter"); };
  c.until = (f, what) => until(async () => f(await c.look()), what, c.look);
  c.go = (q) => c.p.evaluate((x) => { if (window.gfPhoneUI && window.gfPhoneUI.on() && !window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); document.querySelector(x).click(); }, q);
  c.press = async (q) => { const r = await c.p.evaluate((x) => { const e = [...document.querySelectorAll(x)].find((e) => e.checkVisibility()), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, c.A + q); return () => (c.phone ? c.p.touchscreen.tap(...r) : c.p.mouse.click(...r)); };
  return c;
}
