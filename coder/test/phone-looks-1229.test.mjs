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
  const { p, st, A } = await chat(t, "coder"); const h = () => p.$eval(A + "#cdIn", (e) => e.offsetHeight), one = await h();
  await p.fill(A + "#cdIn", "many words in the box ".repeat(12)); const tall = await h(); assert.ok(tall > one + 40, one + " to " + tall);
  st.extra.push({ type: "text", text: "Step while typing.", at: Date.now() }); await p.waitForFunction((q) => document.querySelector(q + ".cd-thread").innerText.includes("Step while typing."), A); await wait(200);
  assert.equal(await h(), tall, "a redraw keeps its height"); await p.fill(A + "#cdIn", ""); await wait(100); assert.equal(await h(), one);
});
