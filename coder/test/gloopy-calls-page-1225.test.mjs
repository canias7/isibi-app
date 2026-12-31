// MATE'S CALLS AND MEETINGS ON THE PAGE (2026-12-25; public/gloopy-calls.js): their bubbles in a real browser against made-up answers, and
// what a Mate on this computer asks for. CALLS_SHOTS=<folder>: pictures at double size.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { oneSite } from "./fixtures/one-site.mjs";
import { gloopys, MAIN } from "./fixtures/gloopys-site.mjs";
import { openFirst } from "./fixtures/mate-first.mjs";
import { FIRST_ROWS, TOOL_PERMISSIONS, cleanPermissions } from "../container/gloopy-permissions.mjs";
import { LINE_OPEN, LINE_CHAIN_MAX, lineShown } from "../container/gloopy-lines.mjs";
const here = dirname(fileURLToPath(import.meta.url)), require = createRequire(import.meta.url), SHOTS = process.env.CALLS_SHOTS || "";
const pw = (() => { for (const p of [join(here, ".."), "/opt/node22/lib/node_modules", "/opt/node-tools/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const skip = pw ? false : "no browser here", SRC = readFileSync(join(here, "..", "public", "gloopy-calls.js"), "utf8");
let browser = null;
test.after(async () => { if (browser) await browser.close(); });
const C = (n) => "c" + String(n).padStart(12, "0"), M = (n) => "m" + String(n).padStart(12, "0"), T0 = Date.now();
const TALK = [{ who: "mate", text: "Hello. I'm an AI assistant calling for Sam, and I take notes of this call." }, { who: "them", text: "Luigi's, good evening." }, { who: "mate", text: "Sam has a table for 2 tonight at 7. Could it move to 8?" }, { who: "them", text: "Eight is full. I could do 8:30." }];
const V = {
  ring: { id: C(1), kind: "call", title: "Luigi's Restaurant", state: "calling", said: "Calling", number: "+1 415 555 0132", at: T0, lines: [] },
  on: { id: C(1), kind: "call", title: "Luigi's Restaurant", state: "on", said: "On the call", number: "+1 415 555 0132", at: T0, startedAt: T0 - 42_000, lines: TALK },
  done: { id: C(1), kind: "call", title: "Luigi's Restaurant", state: "done", said: "Ended", number: "+1 415 555 0132", at: T0, startedAt: T0 - 9e4, endedAt: T0, seconds: 78, cost: 0.14, why: "The table is moved to 8:30 tonight, under Sam.", lines: [...TALK, { who: "keys", text: "1" }] },
  busy: { id: C(2), kind: "call", title: "City Dental", state: "failed", said: "Did not work", number: "+1 415 555 0170", at: T0, why: "The line was busy.", lines: [] },
  taken: { id: C(3), kind: "call", title: "Phone company", state: "taken", said: "You're on it", number: "+1 415 555 0190", at: T0, startedAt: T0 - 3e5, lines: TALK.slice(0, 2) },
  planned: { id: M(1), kind: "meeting", title: "Weekly plan", service: "Google Meet", state: "planned", said: "Will join", at: T0, joinAt: T0 + 36e5, lines: [] },
  wait: { id: M(2), kind: "meeting", title: "Design review", service: "Zoom", state: "waiting", said: "Waiting to be let in", at: T0, lines: [] },
  notes: { id: M(3), kind: "meeting", title: "Budget", service: "Microsoft Teams", state: "on", said: "Taking notes", at: T0, startedAt: T0 - 1_260_000, lines: [{ who: "Ana", text: "We ship on Friday if the tests pass." }, { who: "Ben", text: "I'll write the note to customers." }] },
  end: { id: M(4), kind: "meeting", title: "Standup", service: "Google Meet", state: "ending", said: "Finishing the notes", at: T0, lines: [{ who: "Ana", text: "Bye all." }] },
  over: { id: M(5), kind: "meeting", title: "Weekly plan", service: "Google Meet", state: "done", said: "Ended", at: T0, endedAt: T0, seconds: 1860, cost: 0.34, lines: [{ who: "Ana", text: "We ship on Friday." }, { who: "Ben", text: "I write the note." }] },
};
const ev = (v) => ({ type: "line", at: T0 - 5e5, line: v.id, kind: v.kind, title: v.title });
async function open(events, { width = 1280, height = 900, dark = false, ...o } = {}) {
  browser = browser || await require(pw).chromium.launch();
  const g = gloopys({}), h = { views: {}, posts: [], mine: "+1 415 555 0111", down: false, answer: null }; g.events[MAIN] = events;
  const { p, ctx, errors } = await oneSite(browser, { dark, gloopy: {}, scale: 2, width, height, ...o }); p.setDefaultTimeout(20_000); await g.route(p);
  const json = (r, status, b) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) }).catch(() => {});
  await p.route(/\/api\/coder\/gloopy\/lines/, async (r) => {
    const q = r.request(), u = new URL(q.url()); if (h.down) return r.abort().catch(() => {});
    if (q.method() === "GET") { h.asked = u.searchParams; return json(r, 200, { ok: true, lines: Object.fromEntries((u.searchParams.get("ids") || "").split(",").filter((id) => h.views[id]).map((id) => [id, h.views[id]])), mine: h.mine }); }
    h.posts.push([u.pathname.split("/").pop(), q.postDataJSON()]); if (h.answer) return h.answer((s, b) => json(r, s, b)); return json(r, 200, { ok: true });
  });
  const go = async () => {
    await p.evaluate(() => window.GloopyView.attention());
    if (o.on === false) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
    await openFirst(p, MAIN);
    if (events.length) await p.evaluate(() => window.gfPhoneUI && window.gfPhoneUI.listOpen() && window.dispatchEvent(new CustomEvent("gf:side", { detail: false }))); // (a phone opens on the list)
    if (events.length) await p.waitForSelector("#gfGloopyApp .gls-line, #gfGloopyApp .cd-ai");
  };
  const shot = async (n) => { if (SHOTS) { await p.evaluate(() => document.fonts && document.fonts.ready); await p.waitForTimeout(400); await p.screenshot({ path: join(SHOTS, n + "-" + (width < 600 ? "phone" : "desktop") + "-" + (dark ? "dark" : "light") + ".png") }); } };
  return { p, ctx, g, h, errors, go, shot, text: (id) => p.$eval('[data-line="' + id + '"]', (e) => e.innerText) };
}
const show = (h, ...l) => { for (const v of l) h.views[v.id] = v; };

for (const dark of [false, true]) for (const phone of [false, true]) test("CP1 a call from ringing to its answer, " + (phone ? "phone" : "desktop") + ", " + (dark ? "dark" : "light"), { skip }, async () => {
  const x = await open([{ type: "user", at: T0 - 6e5, text: "Call the restaurant and move my table to 8" }, ev(V.ring), { type: "text", at: T0 - 4e5, text: "I'm calling them now." }], { dark, ...(phone ? { width: 390, height: 844, on: false } : {}) }), { p, h } = x, id = V.ring.id, text = () => x.text(id);
  try {
    show(h, V.ring); await x.go(); await p.waitForFunction(() => /Ringing/.test(document.querySelector(".gls-line").innerText)); assert.match(await text(), /Luigi's Restaurant[^]*\+1 415 555 0132[^]*Calling/); assert.deepEqual(await p.$$eval(".gls-line button", (l) => l.map((b) => b.textContent)), ["Hang up"]); await x.shot("call-1-ringing");
    show(h, V.on); await p.waitForFunction(() => /Eight is full/.test(document.querySelector(".gls-line").innerText)); assert.match(await text(), /On the call\s+\d+:\d\d/); assert.match(await text(), /Mate Hello\. I'm an AI assistant[^]*Luigi's Restaurant Luigi's, good evening/);
    const st = await p.$eval(".gls-line", (b) => { const s = getComputedStyle(b), w = b.querySelector(".gls-line-words"); return { bg: s.backgroundColor, bw: s.borderTopWidth, right: b.getBoundingClientRect().right, low: w.scrollTop + w.clientHeight >= w.scrollHeight - 2 }; }); assert.ok(st.bg !== "rgb(255, 255, 255)" && st.bw === "0px" && st.low); assert.ok(st.right <= (phone ? 390 : 1280)); await x.shot("call-2-live");
    // (The clock goes on between two looks.)
    const c0 = await p.textContent("[data-line-from]"); await p.waitForFunction((c) => document.querySelector("[data-line-from]").textContent !== c, c0);
    // TAKE OVER: their own number is there; what is typed stays while words come in.
    await p.click('[data-line-do="ask"]'); assert.equal(await p.inputValue(".gls-line-take input"), "+1 415 555 0111"); await p.fill(".gls-line-take input", "+1 415 555 01"); show(h, { ...V.on, lines: [...TALK, { who: "mate", text: "Let me check that." }] }); await p.waitForFunction(() => /Let me check/.test(document.querySelector(".gls-line").innerText));
    assert.equal(await p.inputValue(".gls-line-take input"), "+1 415 555 01"); assert.equal(await p.evaluate(() => document.activeElement.name), "number"); await p.keyboard.type("99"); assert.equal(await p.inputValue(".gls-line-take input"), "+1 415 555 0199"); await x.shot("call-3-take-over");
    h.answer = (say) => say(409, { error: "Give your own phone number." }); await p.keyboard.press("Enter"); await p.waitForSelector(".gls-line-err"); assert.match(await text(), /Give your own phone number/); await p.click('[data-line-do="back"]'); assert.equal(await p.$(".gls-line-err"), null);
    // HANG UP, twice at once: asked once.
    h.posts.length = 0; let free = null; h.answer = (say) => new Promise((ok) => { free = () => { say(200, { ok: true, line: { ...V.on, ending: true } }); ok(); }; });
    await p.evaluate(() => { const b = document.querySelector('[data-line-do="end"]'); b.click(); b.click(); document.querySelector('[data-line-do="end"]').click(); }); await p.waitForFunction(() => /Hanging up…/.test(document.querySelector('.gls-line [data-line-do="end"]').textContent)); await p.waitForTimeout(300); assert.deepEqual(h.posts, [[id, { chat: MAIN, do: "end" }]]); show(h, { ...V.on, ending: true }); free(); await p.waitForFunction(() => !document.querySelector(".gls-line button"));
    show(h, V.done); await p.waitForSelector(".gls-line details"); assert.match(await text(), /Ended\s+1 min 18 sec[^]*moved to 8:30[^]*Text of the call[^]*Cost: about \$0\.14/); await p.click(".gls-line summary"); assert.match(await text(), /Pressed 1/); await x.shot("call-4-ended"); assert.equal(await p.$(".gls-line button"), null);
    assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});
// (2026-12-31: a call or a meeting counts in the month's use, so with memberships on its card names no price, on the site and in the phone apps.)
for (const phone of [false, true]) test("CP1b with memberships on, a call and a meeting that are over name no price, " + (phone ? "phone" : "desktop"), { skip }, async () => {
  const x = await open([{ type: "user", at: T0 - 6e5, text: "Call the restaurant" }, ev(V.done), ev(V.over)], phone ? { width: 390, height: 844, on: false } : {}), { p, h } = x;
  try { await p.evaluate(() => { window.gfPlan = { ...(window.gfPlan || {}), on: () => true }; }); show(h, V.done, V.over); await x.go(); await p.waitForFunction(() => document.querySelectorAll(".gls-line details").length === 2); for (const v of [V.done, V.over]) { const t = await x.text(v.id); assert.match(t, /Text of the (?:call|meeting)/); assert.doesNotMatch(t, /\$|Cost/); } assert.deepEqual(x.errors, []); } finally { await x.ctx.close(); }
});
for (const dark of [false, true]) for (const phone of [false, true]) test("CP2 every other state: meetings, a busy line, taken over, and their lines above the answer, " + (phone ? "phone" : "desktop") + ", " + (dark ? "dark" : "light"), { skip }, async () => {
  const l = [V.planned, V.wait, V.notes, V.end, V.over, V.busy, V.taken], x = await open([{ type: "user", at: T0 - 9e5, text: "Join my meetings today and take notes" }, ...l.slice(0, 4).map(ev), { type: "note", at: T0 - 3e5, text: lineShown({ kind: "meeting", title: "Weekly plan", state: "done" }) }, ev(V.over), { type: "done", at: T0 - 2e5, text: "**Summary** The release goes out on Friday.\n\n**To-dos** Ben writes the note to customers." }, ev(V.busy), ev(V.taken), ev({ id: C(9), kind: "call", title: "Old call" })], { dark, ...(phone ? { width: 390, height: 844, on: false } : {}) }), { p } = x;
  try {
    show(x.h, ...l); await x.go(); await p.waitForFunction(() => document.querySelectorAll(".gls-line .gls-coder-st").length === 8 && !/Loading/.test(document.querySelector("#gfGloopyApp").innerText));
    assert.match(await x.text(M(1)), /Meeting · Google Meet[^]*Will join [^]*\d[^]*Cancel/); assert.match(await x.text(M(2)), /Waiting to be let in[^]*has to let it in[^]*Leave/); assert.match(await x.text(M(3)), /Taking notes\s+2\d:\d\d[^]*Ana We ship[^]*Leave/); assert.match(await x.text(M(4)), /Finishing the notes[^]*still coming in/); assert.ok(!/Leave|Cancel/.test(await x.text(M(4)))); assert.match(await x.text(M(5)), /31 min[^]*Text of the meeting[^]*\$0\.34/);
    assert.match(await x.text(C(2)), /Did not work[^]*The line was busy/); assert.ok(!/Cost/.test(await x.text(C(2)))); assert.match(await x.text(C(3)), /You're on it[^]*Hang up/); assert.ok(!/Take over/.test(await x.text(C(3)))); assert.match(await x.text(C(9)), /no longer kept/);
    assert.ok((await p.$$eval(".gls-time", (a) => a.map((y) => y.textContent))).includes("Meeting “Weekly plan” ended")); assert.ok(await p.evaluate((w) => [...document.querySelectorAll("#gfGloopyApp .gls-line *")].every((e) => e.getBoundingClientRect().right <= w), phone ? 390 : 1280));
    for (const [n, y] of [["a", 0], ["b", phone ? 700 : 620], ["c", 1e6]]) { await p.$eval("#gfGloopyApp .cd-log", (e, v) => { e.scrollTop = v; }, y); await x.shot("meetings-" + n); }
    assert.deepEqual(x.errors, []);
  } finally { await x.ctx.close(); }
});
test("CP3 loading, no connection and back, and a title or words that are markup", { skip }, async () => {
  const bad = { ...V.on, title: "<img src=x onerror=window.__x=1>", lines: [{ who: "them", text: "<img src=x onerror=window.__x=1><b>hi</b>" }] }, x = await open([ev(bad)]), { p, h } = x;
  try {
    h.down = true; await x.go(); await p.waitForFunction(() => /Can’t be reached just now\. Trying again/.test(document.querySelector(".gls-line").innerText)); await x.shot("call-no-connection"); h.down = false; show(h, bad); await p.waitForFunction(() => /On the call/.test(document.querySelector(".gls-line").innerText), null, { timeout: 15_000 });
    assert.match(await x.text(bad.id), /<img src=x[^]*<b>hi<\/b>/); assert.equal(await p.evaluate(() => window.__x), undefined); assert.equal(await p.$(".gls-line img"), null);
    h.down = true; await p.waitForFunction(() => /Trying again/.test(document.querySelector(".gls-line").innerText), null, { timeout: 15_000 }); assert.match(await x.text(bad.id), /Hang up/); await p.click('[data-line-do="end"]'); await p.waitForSelector(".gls-line-err"); assert.match(await x.text(bad.id), /Check your connection/);
  } finally { await x.ctx.close(); }
});
for (const dark of [false, true]) for (const phone of [false, true]) test("CP4 the Permissions page says what isn't set up yet, " + (phone ? "phone" : "desktop") + ", " + (dark ? "dark" : "light"), { skip }, async () => {
  const x = await open([], { dark, ...(phone ? { width: 390, height: 844, on: false } : {}) }), { p, g } = x, off = { t_call: "Phone calls aren't set up yet.", t_meet: "Joining meetings isn't set up yet." };
  try {
    g.answer = (m, path) => (path.endsWith("/permissions") ? { status: 200, body: { ok: true, permissions: cleanPermissions({}), list: FIRST_ROWS.map((r) => ({ ...r, ...(off[r.key] ? { off: off[r.key] } : {}) })), tools: TOOL_PERMISSIONS.filter((t) => !t.first), plugins: [], modes: ["ask", "allow", "deny"] } } : null);
    await x.go(); if (phone) { await p.click("#gfGloopyApp #cdMenu"); await p.click("#gfSideBtn"); await p.click('.ph-pop [data-go="permissions"]'); } else await p.click("#glsPerm"); await p.waitForSelector(".gls-page .gls-notyet"); assert.deepEqual(await p.$$eval(".gls-page li:has(.gls-notyet)", (l) => l.map((e) => [e.querySelector("b").textContent, e.querySelector(".gls-notyet").textContent, e.querySelector("input:checked").value])), [["Make phone calls", off.t_call, "allow"], ["Join meetings", off.t_meet, "allow"]]);
    await p.$eval(".gls-page li:has(.gls-notyet)", (e) => e.scrollIntoView({ block: "center" })); await x.shot("permissions-not-set-up");
  } finally { await x.ctx.close(); }
});

/** The part for this computer, with the server made up: `h.views[id]`, `h.posts`, `h.turns`. */
function local({ store = new Map(), room = Infinity } = {}) {
  const win = {}, h = { views: {}, posts: [], turns: [], busy: new Set(), free: true, down: false, n: 0, store }, G = "local-mate1";
  const localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { if (v.length > room) throw new Error("full"); store.set(k, v); } };
  vm.runInNewContext(SRC, { window: win, document: { addEventListener() {} }, localStorage, setTimeout: () => 1, clearTimeout() {}, encodeURIComponent, JSON, Date, Math, Object, Array, Set, Map, Promise, String, Number, console });
  h.S = { projects: [{ id: G, gloopy: { name: "Money" } }] };
  h.L = win.makeMateLines({ S: h.S, busy: (id) => h.busy.has(id), free: () => h.free, told() {}, turn: async (id, o) => { if (h.refuse) return false; h.turns.push([id, o]); return true; },
    call: async (path, o) => { if (h.down) throw new Error("no"); if (!o) { const ids = new URL("http://x" + path).searchParams.get("ids").split(","); return { status: 200, data: { lines: Object.fromEntries(ids.filter((i) => h.views[i]).map((i) => [i, h.views[i]])) } }; } const b = JSON.parse(o.body); h.posts.push([path, b]); if (b.do === "forget") delete h.views[path.split("/").pop()]; if (b.ask && b.ask.op === "start") { const id = C(++h.n); h.views[id] = { ...V.ring, id }; return { status: 200, data: { ok: true, id, kind: "call", title: "x", state: "calling" } }; } return { status: 200, data: { ok: true } }; } });
  h.G = G; h.start = () => h.L.ask(G, { kind: "call", op: "start" }); return h;
}
test("CP5 on this computer: told once, its text kept here and forgotten there; not while Mate is busy, not lost with no connection or a refused turn", async () => {
  const h = local(), { id } = await h.start(); await h.L._tick(); assert.equal(h.turns.length, 0); h.views[id] = { ...V.done, id };
  h.down = true; await h.L._tick(); assert.equal(h.turns.length, 0); h.down = false; h.busy.add(h.G); await h.L._tick(); assert.equal(h.turns.length, 0); assert.equal(h.views[id], undefined, "forgotten there once kept here"); assert.match((await h.L.views(h.G, [id])).lines[id].why, /8:30/);
  h.busy.clear(); h.refuse = true; await h.L._tick(); assert.equal(h.turns.length, 0); h.refuse = false; await h.L._tick(); await h.L._tick(); assert.equal(h.turns.length, 1);
  const [mate, o] = h.turns[0]; assert.equal(mate, h.G); assert.equal(o.shown, lineShown({ ...V.done })); assert.equal(o.nobody, true); assert.equal(o.byLine.lines.length, 5); assert.equal(h.posts.filter(([, b]) => b.do === "forget").length, 1);
  // (Closed and opened again meanwhile: the same.)
  const h2 = local({ store: h.store }); await h2.L._tick(); assert.equal(h2.turns.length, 0); assert.ok((await h2.L.views(h.G, [id])).lines[id]);
  await h.L.drop(h.G); assert.ok(h.posts.some(([, b]) => b.drop === true)); assert.equal(JSON.parse(h.store.get("coder.mate-lines.v1")).items.length, 0);
});
test("CP6 on this computer: the count with nobody there, only its own Mates, and a computer with no room keeps the text on the server", async () => {
  const h = local(); for (let i = 0; i < LINE_CHAIN_MAX; i++) assert.ok((await h.start()).ok); assert.match((await h.start()).error, /since the owner last wrote/); h.L.person(h.G); assert.ok((await h.start()).ok); assert.match((await h.L.ask("chat-1", { op: "start" })).error, /only a Mate/);
  h.down = true; h.L.person(h.G); assert.match((await h.start()).error, /could not be reached/);
  const s = local({ room: 500 }), { id } = await s.start(); s.views[id] = { ...V.done, id }; await s.L._tick(); assert.ok(s.views[id], "not forgotten when it could not be kept"); assert.equal(s.turns.length, 1);
  assert.ok(SRC.includes("CHAIN_MAX = " + LINE_CHAIN_MAX)); assert.deepEqual(JSON.parse(/const OPEN = (\[[^\]]*\])/.exec(SRC)[1].replace(/'/g, '"')), [...LINE_OPEN]);
});
