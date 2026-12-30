// AN OPEN ASK STAYS OPEN (2026-12-30, seen live: a Mate's new card was there with its buttons, then said "No longer waiting" for a second or two, then was a
// card again): an ask is over only when its own answer or its end is known, never because of an answer of the server's that is older than the ask.
// The server here keeps its real order: the first look after a turn's end saves it; another look meanwhile is told "still running", the new card in it.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat } from "./fixtures/phone-chat.mjs";

const skip = chromium ? false : process.env.CODER_TESTS_NEED_BROWSER ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), ID = "gloopy-travel", DESK = { width: 1180, height: 800, touch: false, ua: undefined };
const ask = (n, tool, at) => ({ type: "approval", id: "a" + n, kind: "connector", site: "Supabase", step: "Use Supabase: " + tool, why: "", detail: "{}", url: "", at }), pend = (e) => ({ waiting: "approval", pending: { id: e.id, kind: "approval", step: e.step, at: e.at } });

/** A Mate's chat waiting on its first card; `woken`: that card's turn began by itself. Every look is `look` ms on its way, a save takes `save` more. */
async function mateChat({ look = 800, save = 700, late = 450, woken = false, site = DESK } = {}) {
  const t0 = Date.now() - 60e3, first = ask(1, "get_project", t0 + 20); let inAir = 0, over = true, taken = false, live = [], saved = [{ type: "user", text: "Make a table.", at: t0 }, ...(woken ? [{ type: "done", text: "I’ll look again soon.", at: t0 + 5 }, { type: "note", text: "Back as planned: “Look again”", at: t0 + 10 }] : []), first], meta = { turn: woken ? 2 : 1, saved: woken ? 2 : 1, status: "idle", at: t0, startAt: t0, ...pend(first) };
  const rig = { double: 0, stale: 0, looks: 0 };
  const api = async (k, body, q, st, pj) => {
    const P = (m) => ({ ...pj(), ...m });
    if (k === "GET /api/coder/projects/" + ID) { const m = meta, e = saved; await wait(60); return { project: P(m), events: e, messages: [], queue: [] }; }
    if (k === "POST /api/coder/projects/" + ID + "/approve") {
      await wait(300); saved = [...saved, { type: "user", text: "Allowed: " + first.step, at: Date.now() }]; meta = { ...meta, turn: meta.turn + 1, status: "running", at: Date.now(), startAt: Date.now(), waiting: null, pending: null }; over = false; taken = false; live = [];
      setTimeout(() => { live = [ask(2, "apply_migration", Date.now())]; over = true; }, 3800);
      // (Allow's answer comes while a look that found the new turn is on its way.)
      for (let i = 0; i < 200 && !inAir; i++) await wait(10); await wait(late); return { ok: true, went: true, project: P(meta) };
    }
    if (k !== "GET /api/coder/projects/" + ID + "/state") return undefined;
    const m = meta, since = Number(q.searchParams.get("since")) || 0; rig.looks++; if (inAir++) rig.double++; await wait(look); inAir--; const events = live.slice(since), next = live.length;
    if (m.status !== "running") return { running: false, events: [], next, project: P(m), reload: true };
    if (!over) return { running: true, events, next, project: P(m) };
    if (taken || rig.elsewhere) { rig.stale++; if (!taken) { taken = true; setTimeout(() => { saved = [...saved, ...live]; meta = { ...m, saved: m.turn, status: "idle", ...pend(live[0]) }; }, save); } return { running: true, events, next, project: P(m) }; }
    taken = true; await wait(save); saved = [...saved, ...live]; meta = { ...m, saved: m.turn, status: "idle", ...pend(live[0]) }; return { running: false, events, next, project: P(meta), queue: [] };
  };
  const c = await openChat(b, "mate", saved, { api, site, project: { turn: meta.turn, saved: meta.saved, waiting: meta.waiting, pending: meta.pending } });
  await c.p.evaluate((A) => { window.__saw = []; let was = ""; setInterval(() => { const card = document.querySelector(A + ".gf-askc.is-live .gf-askc-q"), s = (card ? "card: " + card.innerText + (document.querySelector(A + ".gf-askc.is-live .gf-askc-yes:not(:disabled)") ? "" : " (off)") : "none") + (/No longer waiting/.test(document.querySelector(A + ".cd-thread").innerText) ? ", over" : ""); if (s !== was) window.__saw.push(was = s); }, 20); }, c.A);
  return { ...c, rig, saw: () => c.p.evaluate(() => window.__saw) };
}
const ONE = "card: Read this project in Supabase?", TWO = "card: Apply this migration in Supabase?";

test("AS1 a Mate’s next card comes once and stays, on a computer, on a phone and in a chat that woke by itself, though an older answer lands after it; the chat is looked at by one look at a time", { skip, timeout: 120e3 }, async () => {
  for (const [what, o] of [["computer", {}], ["phone", { site: {} }], ["woken by itself", { woken: true }], ["a faster line", { late: 100 }]]) {
    const c = await mateChat(o); await c.p.click(c.A + ".gf-askc.is-live .gf-askc-yes");
    await wait(700); await c.p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))); // (Back at the page while the answer is on its way: the chat is looked at.)
    await c.p.waitForFunction((t) => window.__saw.includes(t), TWO, { timeout: 15000 }); await wait(3500);
    const l = (await c.saw()).filter((x) => !/\(off\)/.test(x)); assert.deepEqual(l, [ONE, "none", TWO], what); assert.ok(c.rig.double <= 1, what + ": two looks at once only as the new round takes over, not " + c.rig.double); await c.end();
  }
});

test("AS2 a card whose turn is being saved somewhere else is not shown as over first: it comes when it can be answered", { skip, timeout: 60e3 }, async () => {
  const c = await mateChat({ look: 300, save: 1200 }); c.rig.elsewhere = true; await c.p.click(c.A + ".gf-askc.is-live .gf-askc-yes");
  await c.p.waitForFunction((t) => window.__saw.includes(t), TWO, { timeout: 15000 }); await wait(1500); assert.ok(c.rig.stale > 0, "a look was told it still runs, the card in it");
  assert.deepEqual((await c.saw()).filter((x) => !/\(off\)/.test(x)), [ONE, "none", TWO]); await c.end();
});

test("AS3 Coder: an answer about the turn before, landing while an ask is open, changes nothing on the page; the ask’s own answer still ends it", { skip, timeout: 60e3 }, async () => {
  const T = Date.now() - 30e3, e = { type: "permission", pid: "p1", tool: "bash", lines: ["npm test"], at: T + 2 }, ev = [{ type: "user", text: "Go.", at: T }, { type: "text", text: "All right.", at: T + 1 }, e];
  for (const site of [DESK, {}]) {
    let old = 0, looks = 0; const c = await openChat(b, "coder", ev, { running: true, site, project: { where: undefined, folder: "/work/shop", turn: 2, saved: 1 }, api: async (k, body, q, st, pj) => { if (!/^GET .*\/(?:state|stream)$/.test(k)) return undefined; if (/stream/.test(k)) return [404, { error: "none" }]; looks++; if (old > 0) { old--; return { running: false, events: [], next: 3, project: { ...pj(), status: "idle", turn: 1, saved: 1 }, reload: true }; } return undefined; } });
    await c.p.waitForSelector(c.A + ".gf-askc.is-live"); await c.p.evaluate((A) => { window.__gone = 0; setInterval(() => { if (!document.querySelector(A + ".gf-askc.is-live")) window.__gone++; }, 15); }, c.A);
    const had = looks; old = 2; for (let i = 0; i < 80 && old > 0; i++) await wait(100); await wait(400); assert.equal(old, 0, "both older answers were given"); assert.ok(looks > had); assert.equal(await c.p.evaluate(() => window.__gone), 0, "the card never went");
    c.st.ev = [...c.st.ev, { type: "permanswer", pid: "p1", choice: "yes", at: Date.now() }]; await c.p.waitForFunction((A) => !document.querySelector(A + ".gf-askc.is-live"), c.A, { timeout: 8000 }); await c.end();
  }
});

test("AS4 the first Mate’s chat cleared on another device: its count of turns starts again, and the page open here shows the cleared chat, then what comes next", { skip, timeout: 60e3 }, async () => {
  const T = Date.now() - 60e3; let meta = { turn: 5, saved: 5, status: "idle", at: T }, ev = [{ type: "user", text: "An old wish.", at: T - 9 }, { type: "done", text: "An old answer.", at: T }];
  const c = await openChat(b, "mate", ev, { site: DESK, project: meta, api: async (k, body, q, st, pj) => (k === "GET /api/coder/projects/" + ID ? { project: { ...pj(), ...meta }, events: ev, messages: [], queue: [] } : undefined) });
  const look = () => c.p.evaluate(() => document.dispatchEvent(new Event("visibilitychange"))), thread = c.A + ".cd-thread"; assert.match(await c.p.innerText(thread), /An old answer/);
  meta = { turn: 0, saved: 0, status: "idle", at: Date.now() }; ev = []; await look(); await c.p.waitForFunction((q) => !/An old/.test((document.querySelector(q) || {}).innerText || ""), thread, { timeout: 6000 });
  meta = { turn: 1, saved: 1, status: "idle", at: Date.now() }; ev = [{ type: "user", text: "A new wish.", at: Date.now() }, { type: "done", text: "A new answer.", at: Date.now() }]; await wait(300); await look(); await c.p.waitForFunction((q) => /A new answer/.test((document.querySelector(q) || {}).innerText || ""), thread, { timeout: 6000 }); await c.end();
});
