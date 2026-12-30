// THE PHONE'S PAGE, SMOOTHER (2026-12-29): a step arriving in a long chat touches only what is new, nothing hidden keeps moving, and the message box
// is measured only when it changed. What was slow was measured in a phone's size with a slowed-down processor; these hold its causes away.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium, skip, site, PHONE_UA } from "./phone-site.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
let b = null; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A long chat with a Mate or in Coder that is being worked in, at a phone's width: `st.extra` gets new steps, `st.queue` what waits. */
async function chat(t, who, { turns = 12, running = true, dark = false, width = 390, height = 844, answer = null, start = "" } = {}) {
  const mate = who === "mate", id = mate ? "gloopy-rosa" : "c2", st = { extra: [], queue: [], running, answer }, ev = []; let at = Date.now() - 9e6;
  for (let k = 1; k <= turns; k++) {
    ev.push({ type: "user", text: "Question " + k + ": please look at the cart total again.", at: at += 1000 }, { type: "bash", id: "s" + k, tool: mate ? "browser" : "bash", verb: "Open", command: "npm test " + k, at: at += 1000 }, { type: "result", id: "s" + k, code: 0, output: "ok\n".repeat(20), at: at += 1000 });
    ev.push({ type: mate ? "text" : "done", text: "## Part " + k + "\n\nHere is **what I found**. " + "The total was rounded twice. ".repeat(6) + "\n\n- one `code`\n- two", at: at += 1000 });
  }
  const project = () => ({ ...(mate ? { id, name: "Rosa", look: { shape: "cat" }, title: "Rosa", kind: "gloopy", agent: "gloopy" } : { id, title: "Add dark mode", repo: "ana/my-shop", branch: "dark-mode", base: "main", mode: "default" }), at: Date.now() - 6e5, turn: turns, status: st.running ? "running" : "idle", ...(st.project || {}) });
  const f = phoneApi({});
  const api = async (key, body, u) => {
    if (st.answer) { const a = await st.answer(key, body, st, project); if (a !== undefined) return a; }
    if (key === "GET /api/coder/projects/" + id) return { project: project(), events: [...ev, ...st.extra], messages: [], queue: st.queue };
    if (key === "GET /api/coder/projects/" + id + "/state") { const all = [...ev, ...st.extra]; return { running: st.running, events: all.slice(Number(u.searchParams.get("since")) || 0), next: all.length, project: project(), queue: st.queue, ...(st.drafting ? { drafting: st.drafting } : {}) }; }
    return f.api(key, body, u);
  };
  const s = await site(b, { ua: width < 761 ? PHONE_UA : "", touch: width < 761, api, list: true, ready: false, dark, width, height, start: start || (mate ? "/gloopy" : "/") }), p = s.page; t.after(() => s.ctx.close());
  if (width < 761) {
    await p.waitForFunction(() => window.gfPhoneUI && document.querySelector('.gf-rail [data-agent="gloopy"]'));
    if ((await p.evaluate(() => /^\/gloopy/.test(location.pathname))) !== mate) await p.evaluate((x) => document.querySelector('.gf-rail [data-agent="' + x + '"]').click(), mate ? "gloopy" : "coder");
    await p.waitForFunction((q) => { const l = document.querySelector(q); if (!l) return false; if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); return true; }, mate ? "#gfRecents [data-gl]" : '#gfRecents .gf-item[data-chat="c2"]');
  }
  const row = mate ? '#gfRecents [data-gl="gloopy-rosa"]' : '#gfRecents .gf-item[data-chat="c2"]', A = mate ? "#gfGloopyApp " : "#gfApp ";
  await p.waitForSelector(row, { state: "attached" }); await p.evaluate((q) => document.querySelector(q).click(), row);
  await p.waitForFunction((q) => (document.querySelector(q) || { innerText: "" }).innerText.includes("Part 12"), A + ".cd-thread"); await wait(1200);
  return { p, s, st, A, id };
}

test("PL1 no style rule makes the whole chat's look worked out again when something is added to it", () => {
  const html = read("index.html"), sheets = [...html.matchAll(/<link rel="stylesheet" href="\/([\w-]+\.css)/g)].map((m) => m[1]);
  assert.ok(sheets.includes("coder.css") && sheets.includes("gloopys.css"));
  for (const f of new Set([...sheets, "coder-dark.css"])) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!css.includes("body:has(#gfApp)"), f + ": body:has(#gfApp) before a button or a word");
  }
  assert.ok(!/id="gf0"|\.id = 'gf0'/.test(html + read("coder.js") + read("app.js")), "nothing is called gf0");
});

for (const who of ["mate", "coder"]) test("PL2 a step arriving in a long chat changes nothing in the messages before it (" + who + ")", skip, async (t) => {
  const { p, st, A } = await chat(t, who);
  await p.evaluate((q) => {
    const th = document.querySelector(q + ".cd-thread"); window.__olds = [...th.children].slice(0, 30); window.__seen = []; window.__line = 0;
    new MutationObserver((l) => { for (const m of l) { if (window.__olds.some((o) => o.contains(m.target))) window.__seen.push(m.type + " " + (m.attributeName || "") + " " + (m.target.className || m.target.nodeName)); } }).observe(th, { subtree: true, childList: true, attributes: true, characterData: true });
    new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.className === "cd-bgline") window.__line++; }).observe(document.querySelector(q), { subtree: true, childList: true });
  }, A);
  st.extra.push({ type: "bash", id: "zz", tool: who === "mate" ? "browser" : "bash", verb: "Open", command: "the new one", at: Date.now() }, { type: "result", id: "zz", code: 0, output: "ok", at: Date.now() }, { type: "text", text: "A new answer came.", at: Date.now() });
  await p.waitForFunction((q) => document.querySelector(q + ".cd-thread").innerText.includes("A new answer came."), A); await wait(300);
  const r = await p.evaluate(() => ({ seen: window.__seen.filter((x) => !/cd-meta-t/.test(x)), still: window.__olds.every((o) => o.isConnected), line: window.__line }));
  assert.deepEqual(r.seen, []); assert.equal(r.still, true); if (who === "mate") assert.equal(r.line, 0, "the line of running tasks is not put in and taken out again");
});

test("PL3 what is hidden stands still, what is in sight still moves", skip, async (t) => {
  const { p } = await chat(t, "mate");
  const moving = () => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && /^gg-/.test(a.animationName)).map((a) => (a.effect.target.closest(".gf-sidewrap") ? "list" : a.effect.target.closest("[inert]") ? "covered" : "sight")));
  const inChat = await moving(); assert.ok(inChat.includes("sight"), "the Mate on top still moves"); assert.ok(!inChat.includes("list") && !inChat.includes("covered"), String(inChat));
  await p.evaluate(() => window.gfPhoneUI.toList()); await wait(700); assert.ok((await moving()).includes("list"), "in the list they move again");
});

test("PL4 the message box still grows and shrinks with its words, also while Coder works", skip, async (t) => {
  const { p, st, A } = await chat(t, "coder"); await p.focus(A + "#cdIn"); await wait(150); const h = () => p.$eval(A + "#cdIn", (e) => e.offsetHeight), one = await h(); // (written in, it is two rows: 2026-12-30)
  await p.fill(A + "#cdIn", "many words in the box ".repeat(12)); const tall = await h(); assert.ok(tall > one + 40, one + " to " + tall);
  st.extra.push({ type: "text", text: "Step while typing.", at: Date.now() }); await p.waitForFunction((q) => document.querySelector(q + ".cd-thread").innerText.includes("Step while typing."), A); await wait(200);
  assert.equal(await h(), tall, "a redraw keeps its height"); await p.fill(A + "#cdIn", ""); await wait(100); assert.equal(await h(), one);
});

/* ── Messages that wait ── */
const post = (st, hold) => async (key, body, _st, project) => {
  if (/^POST .*\/message$/.test(key)) { st.asked = (st.asked || 0) + 1; if (hold) await hold.at; if (st.no) return st.no; st.queue = [...st.queue, { qid: "q" + st.asked + "a", text: body.text, at: Date.now() }]; return { ok: true, queued: true, queue: st.queue, project: project() }; }
  if (/^POST .*\/queue$/.test(key)) { const q = st.queue.find((x) => x.qid === body.remove); st.queue = st.queue.filter((x) => x !== q); return { ok: true, queue: st.queue, text: q ? q.text : "" }; }
};
const say = async (p, A, text) => { await p.fill(A + "#cdIn", text); await p.tap(A + ".cd-queue-send"); };
const lines = (p, A) => p.$$eval(A + ".cd-queued .cd-bubble", (l) => l.map((e) => e.textContent));

for (const who of ["mate", "coder"]) test("PL5 sent while it works: in the chat at once, once, grey, with a ✕ as big as a finger (" + who + ")", skip, async (t) => {
  const hold = {}; hold.at = new Promise((r) => { hold.go = r; }); const { p, st, A } = await chat(t, who); st.answer = post(st, hold);
  await say(p, A, "Look at the footer too"); await wait(250);
  assert.deepEqual(await lines(p, A), ["Look at the footer too"], "shown before the server has answered"); assert.equal(await p.inputValue(A + "#cdIn"), ""); assert.equal(await p.locator(A + ".cd-queued-x >> visible=true").count(), 1, "its ✕ from the start (2026-12-30: it takes it back at once, queue-page-1230)");
  await p.fill(A + "#cdIn", "typed meanwhile"); hold.go(); await p.waitForSelector(A + ".cd-queued:not(.is-going)"); await wait(1800);
  assert.deepEqual(await lines(p, A), ["Look at the footer too"], "never twice"); assert.equal(await p.inputValue(A + "#cdIn"), "typed meanwhile");
  const r = await p.evaluate((q) => { const x = document.querySelector(q + ".cd-queued-x").getBoundingClientRect(), b = getComputedStyle(document.querySelector(q + ".cd-queued .cd-bubble")), sent = getComputedStyle(document.querySelector(q + ".cd-user:not(.cd-queued) .cd-bubble")), cx = x.left + x.width / 2, cy = x.top + x.height / 2; return { hit: [[-19, 0], [15, 0], [0, -20], [0, 20]].map(([a, c]) => document.elementFromPoint(cx + a, cy + c).classList.contains("cd-queued-x")), dash: b.borderTopStyle, same: b.backgroundColor === sent.backgroundColor && b.color === sent.color }; }, A);
  assert.deepEqual(r, { hit: [true, true, true, true], dash: "dashed", same: false });
  await p.fill(A + "#cdIn", ""); await p.tap(A + ".cd-queued-x"); await p.waitForFunction((q) => !document.querySelector(q + ".cd-queued"), A); assert.equal(await p.inputValue(A + "#cdIn"), "Look at the footer too");
});

test("PL6 one that was not taken is back in the box, before what was typed since, and says why; also when another chat was opened", skip, async (t) => {
  const hold = {}; hold.at = new Promise((r) => { hold.go = r; }); const { p, st, A } = await chat(t, "coder"); st.answer = post(st, hold); st.no = [409, { error: "Twenty messages are waiting already." }];
  await say(p, A, "one more"); await wait(200); await p.fill(A + "#cdIn", "and this"); hold.go(); await p.waitForFunction((q) => !document.querySelector(q + ".cd-queued"), A); await wait(200);
  assert.equal(await p.inputValue(A + "#cdIn"), "one more\nand this"); assert.match(await p.locator(A).first().innerText(), /Twenty messages are waiting already/);
  hold.at = new Promise((r) => { hold.go = r; }); await p.fill(A + "#cdIn", "for the first chat"); await p.tap(A + ".cd-queue-send"); await wait(200);
  const other = await p.evaluate(() => { window.gfPhoneUI.toList(); const o = [...document.querySelectorAll('#gfRecents .gf-item[data-chat]')].find((e) => e.dataset.chat !== "c2"); if (o) o.click(); return !!o; }); assert.ok(other); await wait(600); hold.go(); await wait(500);
  assert.ok(!(await p.inputValue(A + "#cdIn")).includes("for the first chat")); await p.evaluate(() => { window.gfPhoneUI.toList(); document.querySelector('#gfRecents .gf-item[data-chat="c2"]').click(); });
  await p.waitForFunction((q) => (document.querySelector(q + "#cdIn") || {}).value === "for the first chat", A); assert.match(await p.locator(A).first().innerText(), /Twenty messages are waiting already/);
});

test("PL7 a long waiting message taken back leaves no empty screen behind it", skip, async (t) => {
  const { p, st, A } = await chat(t, "coder"); st.answer = post(st);
  await say(p, A, "a short one"); await p.waitForSelector(A + ".cd-queued:not(.is-going)"); await say(p, A, "a long one that goes on and on. ".repeat(20)); await p.waitForFunction((q) => document.querySelectorAll(q + ".cd-queued:not(.is-going)").length === 2, A);
  await p.locator(A + ".cd-queued-x").last().tap(); await p.waitForFunction((q) => document.querySelectorAll(q + ".cd-queued").length === 1, A); await wait(400);
  const gap = await p.evaluate((q) => document.querySelector(q + ".cd-composewrap").getBoundingClientRect().top - document.querySelector(q + ".cd-queued").getBoundingClientRect().bottom, A); assert.ok(gap < 60, "the last message is right over the box: " + Math.round(gap));
});

/* ── What was cut, squeezed or too small to press ── */
/** The trial's own page (mobile/trial), signed in, at a place. */
async function trial(t, path, { dark = false, height = 800 } = {}) {
  const { serve } = await import("../mobile/trial/server.mjs"), srv = await serve({ port: 0 }), ctx = await b.newContext({ viewport: { width: 360, height }, hasTouch: true, isMobile: true, colorScheme: dark ? "dark" : "light" }); t.after(async () => { await ctx.close(); srv.stop(); });
  await ctx.addInitScript(() => localStorage.setItem("trial_in", "1")); const p = await ctx.newPage(); await p.goto("http://127.0.0.1:" + srv.port + path); await p.waitForFunction(() => window.gfPhoneUI && document.documentElement.classList.contains("ph")); await wait(1500); return p;
}
/** The bigger presses that would cover the page, because what they stand on is not placed itself. */
const loose = (p) => p.evaluate(() => [...document.querySelectorAll("button, summary")].filter((e) => { const a = getComputedStyle(e, "::after"); return e.getClientRects().length && a.content === '""' && a.position === "absolute" && getComputedStyle(e).position === "static"; }).map((e) => e.id || e.className));

for (const who of ["mate", "coder"]) test("PL8 the small things round a chat take a finger, and none covers its neighbour (" + who + ")", skip, async (t) => {
  const { p, A } = await chat(t, who, { width: 360, height: 800, running: false }); if (who === "coder") await p.tap(A + "#cdIn"); await wait(300); assert.deepEqual(await loose(p), []);
  const r = await p.evaluate((q) => [...document.querySelectorAll(q + ":is(#cdIn, #cdAttach, #cdMic, #cdVoiceMode, #cdStop, [data-cb-open], .cd-send)")].filter((e) => e.getClientRects().length).map((e) => { const b = e.getBoundingClientRect(), at = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return [e.id, at && (at === e || e.contains(at))]; }), A);
  assert.ok(r.length >= 4); assert.deepEqual(r.filter((x) => !x[1]), []);
  if (who === "coder") assert.equal(await p.evaluate(() => { const e = document.querySelector("[data-cb-open]"), b = e.getBoundingClientRect(), x = b.left + b.width / 2; return [b.top - 4, b.bottom + 4].every((y) => e.contains(document.elementFromPoint(x, y))); }), true, "Chat settings, where the row under the box was (2026-12-30)");
});

test("PL9 Coder's question: its answers are as tall as a finger and none is cut", skip, async (t) => {
  const { p, st, A } = await chat(t, "coder", { width: 360, height: 800 });
  st.extra.push({ type: "permission", pid: "p1", tool: "bash", command: "rm -rf dist && npm run build", why: "Remove the old build", at: Date.now() }); await p.waitForSelector(A + ".gf-askc [data-perm-choice]");
  const r = await p.$$eval(A + ".gf-askc [data-perm-choice]", (l) => l.map((e) => { const r = document.createRange(), more = parseFloat(getComputedStyle(e, "::after").top) || 0; r.selectNodeContents(e); return [Math.round(e.offsetHeight - 2 * more) >= 44, r.getBoundingClientRect().width <= e.clientWidth]; })) /* (what a finger can press: a little more than what is drawn) */; assert.ok(r.length >= 2); assert.ok(r.flat().every(Boolean), JSON.stringify(r));
});

test("PL10 New chat: the list of repositories is whole over the box", skip, async (t) => {
  const p = await trial(t, "/"); await p.evaluate(() => { if (!window.gfPhoneUI.listOpen()) window.gfPhoneUI.toList(); }); await wait(700); await p.tap('.gf-tab[data-agent="coder"]'); await wait(700); await p.tap("#phAdd"); await p.waitForSelector("#gfApp .cd-nl-ppub-row", { state: "attached" }); await wait(500);
  const r = await p.evaluate(() => { const q = (s) => document.querySelector("#gfApp " + s).getBoundingClientRect(); return { row: q(".cd-nl-ppub-row").bottom, box: q(".cd-nl-form").top }; }); assert.ok(r.row <= r.box, JSON.stringify(r)); assert.deepEqual(await loose(p), []);
});

test("PL11 Plugins: the three names stand between the arrow and the edge; a connector's kind and state are under its name", skip, async (t) => {
  const p = await trial(t, "/plugins/connectors"); await p.waitForSelector(".mks-top.is-3"); await p.evaluate(() => [...document.querySelectorAll(".mks-top.is-3 button")].find((e) => e.textContent === "Connectors").click()); await p.waitForSelector(".mcx-row[data-row]"); await wait(300);
  const r = await p.evaluate(() => { const q = (s) => document.querySelector(s).getBoundingClientRect(), top = q(".mks-top.is-3"), back = q(".cd-page-back"), row = document.querySelector(".mcx-row[data-row]"), n = row.querySelector(".mcx-n").getBoundingClientRect(), ty = row.querySelector(".mcx-ty").getBoundingClientRect(), st = row.querySelector(".mcx-st").getBoundingClientRect(); return { left: Math.round(top.left - back.right), right: Math.round(innerWidth - top.right), under: ty.top >= n.top + n.height / 2 && ty.top < st.bottom && st.left >= ty.right, wide: document.documentElement.scrollWidth }; });
  assert.ok(Math.abs(r.left - r.right) <= 2 && r.right >= 12, JSON.stringify(r)); assert.equal(r.under, true); assert.equal(r.wide, 360); assert.deepEqual(await loose(p), []);
});

test("PL12 a skill that is off can be read, and Memory's open file is not titled bigger than the page", skip, async (t) => {
  const lum = "(c)=>{const v=c.match(/[\\d.]+/g).slice(0,3).map((x)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];}";
  for (const dark of [false, true]) { const p = await trial(t, "/gloopy/plugins/skills", { dark }); await p.waitForSelector(".mks-row.is-off");
    const r = await p.evaluate((f) => { const L = eval(f), n = document.querySelector(".mks-row.is-off > .mks-n > :not(.mks-ic)"), a = L(getComputedStyle(n).color), g = L(getComputedStyle(document.body).backgroundColor); return { op: getComputedStyle(n).opacity, c: (Math.max(a, g) + .05) / (Math.min(a, g) + .05) }; }, lum); assert.equal(r.op, "1"); assert.ok(r.c >= 4.5, (dark ? "dark " : "light ") + r.c); }
  const p = await trial(t, "/memory"); await p.waitForSelector(".cd-mem-head h2"); const s = await p.evaluate(() => [".cd-mem-h1", ".cd-mem-head h2"].map((q) => parseFloat(getComputedStyle(document.querySelector("#gfApp " + q)).fontSize))); assert.ok(s[1] <= s[0], String(s));
});

test("PL13 a computer gets none of it", () => {
  const css = read("phone-view.css"), part = css.slice(css.indexOf("SMALL FLAWS FROM"), css.indexOf("/* A low window")).replace(/^[^\n]*\n/, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media \([^)]*\) \{([\s\S]*?\})\s*\}/g, "$1");
  for (const m of part.matchAll(/([^{}]+)\{/g)) assert.match(m[1].trim(), /^(:where\()?html\.ph\b/, m[1]);
});
