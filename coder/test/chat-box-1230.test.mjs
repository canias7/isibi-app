// CODER'S CHAT BOX ON PHONES AND "CHAT SETTINGS" (2026-12-30; public/chat-box.js, chat-box.css): one line as a Mate's, two rows while you write,
// and one sheet for the model, effort, repository, branch, mode and context. The real page; the server is a stand-in. No AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip as noPw } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";

const skip = { ...noPw, timeout: 90000 }; let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const HI = [{ type: "user", text: "Hi", at: T }, { type: "done", text: "Hello", at: T + 9 }], LONG = Array.from({ length: 14 }, (_, k) => [{ type: "user", text: "Question " + k, at: T + k * 20 }, { type: "done", text: "The total was rounded twice. ".repeat(6), at: T + k * 20 + 9 }]).flat();
const CTX = (used) => ({ model: "grok-4.7", window: 256000, used, free: 20000, buffer: 40000, autoPct: 84, parts: [{ name: "System tools", tokens: 12000 }, { name: "Messages", tokens: used - 12000 }], systemTools: [{ name: "bash", tokens: 900 }] });
const REPOS = ["ana/my-shop", "ana/blog", "ana/tools"].map((repo) => ({ repo })), BR = { base: "main", branches: ["main", "next"] };
const open = async (ev = HI, o = {}) => { const c = await openChat(await browser(), "coder", ev, { ...o, api: (k, body, q, st, pj) => { const r = o.api && o.api(k, body, q, st, pj); if (r !== undefined) return r; if (/^POST .*\/mode$/.test(k)) { st.project = { ...st.project, mode: body.mode }; return { project: pj() }; } if (k === "GET /api/coder/github/repos") return { repos: REPOS }; if (k.startsWith("GET /api/coder/github/branches")) return BR; } });
  c.p.setDefaultTimeout(8000);
  const rows = () => c.p.evaluate(() => [...document.querySelectorAll(".cs-in > .cs-g:first-child > .cs-o")].map((e) => [e.querySelector(".cs-n").firstChild.data, (e.querySelector(".cs-v") || {}).textContent, e.tagName === "BUTTON"])), title = () => c.p.textContent(".cs h2");
  return { ...c, rows, title, wide: () => c.p.evaluate(() => document.querySelector("#gfApp .cd-compose").classList.contains("is-wide")), sheet: async (to) => { await c.p.tap("#cdIn"); await c.p.tap("[data-cb-open]"); await c.p.waitForSelector(".cs"); if (to) await c.p.tap('.cs [data-to="' + to + '"]'); }, sent: (re) => c.st.sent.filter(([k]) => re.test(k)).map(([, b]) => b),
    see: () => c.p.evaluate(() => [...document.querySelectorAll("#gfApp .cd-compose > button")].filter((b) => b.offsetWidth).sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map((b) => ["cd-attach", "cb-open", "cd-mic", "cd-vmode", "cd-stop", "cd-send"].find((k) => b.classList.contains(k)))) }; };
const at = (c) => c.p.evaluate(() => { const l = document.querySelector("#gfApp .cd-log"); return Math.round(l.scrollHeight - l.scrollTop - l.clientHeight); });

test("CB1 one line as a Mate's; tapped, two rows with the settings; empty and left, one line again; nothing under it", skip, async () => {
  const m = await openChat(await browser(), "mate", HI), mb = await m.box(".cd-compose"); await m.end();
  const c = await open(); let k = await c.box("#cdForm"); assert.deepEqual([k.x, k.y, k.w, k.h], [mb.x, mb.y, mb.w, mb.h]); assert.deepEqual(await c.see(), ["cd-attach", "cd-mic", "cd-vmode"]); assert.equal(await c.p.getAttribute("#cdIn", "placeholder"), "Ask Coder");
  assert.equal(await c.p.locator("#gfApp :is(.cd-picks, #cdModelEff, .cd-ctxw)").count(), 0);
  await c.p.tap("#cdIn"); await c.p.waitForTimeout(300); k = await c.box("#cdForm"); assert.ok(k.h > 80 && k.bottom === mb.bottom, JSON.stringify(k)); assert.deepEqual(await c.see(), ["cd-attach", "cb-open", "cd-mic", "cd-send"]);
  assert.equal(await c.css(".cd-send", "backgroundColor"), "rgb(240, 240, 240)", "nothing to send yet"); const x = await c.box("#cdIn"), b = await c.box(".cb-open"); assert.ok(x.bottom <= b.y); assert.deepEqual([b.w, b.h], [34, 34]);
  await c.p.keyboard.type("Fix it"); await c.p.waitForTimeout(250); assert.equal(await c.css(".cd-send", "backgroundColor"), "rgb(21, 21, 21)"); await c.p.evaluate(() => document.activeElement.blur()); await c.p.waitForTimeout(300); assert.equal(await c.wide(), true, "it holds words");
  await c.p.fill("#cdIn", ""); await c.p.evaluate(() => document.activeElement.blur()); await c.p.waitForTimeout(400); assert.equal(await c.wide(), false); assert.equal((await c.box("#cdForm")).h, mb.h); await c.end();
});
test("CB2 it grows without losing a tap or the chat's place", skip, async () => {
  const c = await open(LONG); assert.equal(await at(c), 0); await c.p.tap("#cdIn"); await c.p.waitForTimeout(400); assert.equal(await at(c), 0, "the last words stay in view");
  // (+ and the settings leave the keyboard up; a tap elsewhere lands where it was aimed, and then the box closes.)
  await c.p.tap("#gfApp .cb-open"); await c.p.waitForSelector(".cs"); await c.p.tap(".cs .cs-back"); await c.p.waitForFunction(() => !document.querySelector(".cs")); assert.equal(await c.wide(), true); assert.equal(await c.p.evaluate(() => document.activeElement.id), "cdIn");
  const q = await c.p.evaluate(() => { const b = [...document.querySelectorAll("#gfApp .cd-meta-a button")].pop(), r = b.getBoundingClientRect(); window.hit = 0; b.addEventListener("click", () => { window.hit++; }, true); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await c.p.touchscreen.tap(q[0], q[1]); await c.p.waitForTimeout(500); assert.equal(await c.p.evaluate(() => window.hit), 1);
  await c.p.evaluate(() => document.activeElement.blur()); await c.p.waitForTimeout(400); assert.equal(await c.wide(), false); assert.equal(await at(c), 0);
  // (On its empty part too: that is a tap on its words.)
  await c.p.tap("#cdIn"); await c.p.waitForTimeout(300); const f = await c.box("#cdForm"); await c.p.touchscreen.tap(f.x + f.w / 2, f.bottom - 20); await c.p.waitForTimeout(300); assert.equal(await c.p.evaluate(() => document.activeElement.id), "cdIn"); assert.equal(await c.wide(), true); await c.end();
});
test("CB3 while Coder works: stop in both shapes, send once there are words", skip, async () => {
  const c = await open([HI[0]], { running: true }); assert.deepEqual(await c.see(), ["cd-attach", "cd-mic", "cd-stop"]); assert.equal(await c.p.getAttribute("#cdIn", "placeholder"), "Ask Coder");
  await c.p.tap("#cdIn"); await c.p.waitForTimeout(300); assert.deepEqual(await c.see(), ["cd-attach", "cb-open", "cd-mic", "cd-stop"]); await c.p.keyboard.type("And a footer"); assert.deepEqual(await c.see(), ["cd-attach", "cb-open", "cd-mic", "cd-send"]); await c.end();
});
test("CB4 one plain list; the model, the effort and the mode are chosen in it and kept", skip, async () => {
  const c = await open(HI, { project: { context: CTX(30700) } }); await c.sheet(); assert.equal(await c.title(), "Chat settings");
  assert.deepEqual(await c.rows(), [["Model", "Grok 4.7", true], ["Effort", "Low", true], ["Repo", "ana/my-shop", true], ["Branch", "main", false], ["Mode", "Manual", true], ["How full it is", "12%", true]]);
  await c.p.tap('.cs [data-to="model"]'); assert.equal(await c.title(), "Model"); assert.equal(await c.p.getAttribute('.cs [data-model="grok-4.7"]', "aria-checked"), "true"); await c.p.tap(".cs-back");
  await c.p.tap('.cs [data-to="effort"]'); assert.deepEqual(await c.p.evaluate(() => [...document.querySelectorAll(".cs [data-effort] .cs-n")].map((e) => [e.firstChild.data, e.querySelector("small").textContent])), [["Low", "Fastest"], ["Medium", "Balanced"], ["High", "Thinks longer"], ["Extra high", "Thinks longest"]]);
  await c.p.tap('.cs [data-effort="high"]'); assert.equal((await c.rows())[1][1], "High"); assert.deepEqual(c.sent(/POST .*\/settings$/).map((b) => b.effort), ["high"]);
  await c.p.tap('.cs [data-to="mode"]'); await c.p.tap('.cs [data-mode="plan"]'); assert.equal((await c.rows())[4][1], "Plan"); assert.deepEqual(c.sent(/POST .*\/mode$/).map((b) => b.mode), ["plan"]); await c.end();
});
test("CB5 the chat's repositories: one more, from another branch, one out; what went wrong is seen on the button and in the row", skip, async () => {
  let bad = false; const c = await open(HI, { api: (k, body, q, st, pj) => { if (!/\/repos$/.test(k) || k.startsWith("GET")) return; if (bad) return { status: 400, body: { error: "The repository could not be copied." } }; if (k.startsWith("DELETE")) st.project = { ...st.project, repos: [] }; else st.project = { ...st.project, repos: [{ repo: body.repo, base: body.base || "main", branch: "coder/x" }] }; return { project: pj() }; } });
  await c.sheet("repo"); assert.equal(await c.p.textContent(".cs-h"), "In this chat"); await c.p.tap('.cs [data-to="add"]'); await c.p.waitForSelector('.cs [data-in="ana/blog"]'); assert.equal(await c.p.locator('.cs [data-in="ana/my-shop"]').count(), 0, "it is in the chat");
  await c.p.fill(".cs [data-q]", "too"); assert.equal(await c.p.locator(".cs [data-in]").count(), 1); await c.p.fill(".cs [data-q]", "https://github.com/other/thing"); assert.equal(await c.p.locator('.cs [data-in="other/thing"]').count(), 1); await c.p.fill(".cs [data-q]", "");
  await c.p.tap('.cs [data-of="ana/blog"]'); await c.p.waitForSelector('.cs [data-from="next"]'); await c.p.tap('.cs [data-from="next"]'); await c.p.waitForSelector('.cs [data-out="ana/blog"]'); assert.deepEqual(c.sent(/POST .*\/repos$/), [{ repo: "ana/blog", base: "next" }]); assert.match(await c.p.textContent(".cs-in"), /ana\/blogcoder\/x, from next/);
  await c.p.tap('.cs [data-out="ana/blog"]'); await c.p.waitForFunction(() => !document.querySelector(".cs [data-out]"));
  bad = true; await c.p.tap('.cs [data-to="add"]'); await c.p.tap('.cs [data-in="ana/tools"]'); await c.p.waitForSelector('.cs-say[role="alert"]'); await c.p.tap(".cs-back"); assert.match(await c.p.textContent('.cs [data-to="repo"] .is-bad'), /could not/); await c.p.tap(".cs-back"); await c.p.waitForSelector("#gfApp .cb-open .cb-dot"); assert.match(await c.p.getAttribute("#gfApp .cb-open", "aria-label"), /^Chat settings: .*could not/);
  await c.ctx.close();
  const r = await open([HI[0]], { running: true }); await r.sheet("repo"); assert.equal(await r.p.isDisabled('.cs [data-to="add"]'), true); assert.match(await r.p.textContent('.cs [data-to="add"]'), /Once Coder is done with this message/); await r.end();
});
test("CB6 how full the chat is, “Make room now” and what fills it; nearly full is amber, with a dot on the button", skip, async () => {
  const c = await open(HI, { project: { context: CTX(220000) } }); assert.equal(await c.p.locator("#gfApp .cb-open .cb-dot").count(), 1); await c.sheet(); assert.equal(await c.p.evaluate(() => getComputedStyle(document.querySelector(".cs .is-warn")).color), "rgb(138, 90, 8)");
  await c.p.tap('.cs [data-to="context"]'); assert.match(await c.p.textContent(".cs-ctx"), /^86% usedCoder summarises the chat at 84%, keeping your files and decisions\./); assert.equal(await c.p.locator(".cs-bd > ul").count(), 0);
  await c.p.tap(".cs [data-parts]"); assert.match(await c.p.textContent(".cs-bd > ul"), /Messages/); await c.p.tap(".cs [data-ctx-part]"); assert.match(await c.p.textContent(".cs-bd > ul"), /bash/);
  await c.p.tap(".cs [data-compact]"); await c.p.waitForFunction(() => !document.querySelector(".cs")); await c.p.waitForTimeout(300); assert.ok(c.st.sent.some(([, b]) => b && /^\/compact/.test(b.text || b.message || "")), JSON.stringify(c.st.sent)); await c.ctx.close();
  const n = await open(); await n.sheet("context"); assert.match(await n.p.textContent(".cs-ctx"), /^0% usedThe breakdown shows after Coder's first answer\./); assert.equal(await n.p.locator(".cs [data-compact], .cs [data-parts]").count(), 0); await n.end();
});
test("CB7 a dialog: the keyboard's way in, a step back with Escape and the phone's back, and back in the box at the end", skip, async () => {
  const c = await open(); await c.sheet("effort"); assert.equal(await c.p.getAttribute(".cs", "role"), "dialog"); assert.equal(await c.p.getAttribute(".cs", "aria-label"), "Effort"); assert.equal(await c.p.evaluate(() => !!document.activeElement.closest(".cs")), true);
  await c.p.keyboard.press("Escape"); assert.equal(await c.title(), "Chat settings"); assert.equal(await c.p.evaluate(() => document.activeElement.dataset.to), "effort", "the row it came from");
  await c.p.tap('.cs [data-to="mode"]'); await c.p.evaluate(() => history.back()); await c.p.waitForFunction(() => document.querySelector(".cs h2").textContent === "Chat settings"); await c.p.waitForTimeout(200); await c.p.evaluate(() => history.back()); await c.p.waitForFunction(() => !document.querySelector(".cs")); assert.equal(await c.p.evaluate(() => !window.gfPhoneUI.listOpen() && document.activeElement.id), "cdIn"); await c.end();
});
test("CB8 a new chat: the same box and sheet; the repository and its branch are chosen there", skip, async () => {
  const c = await open(); await c.p.evaluate(() => window.gfPhoneUI.toList()); await c.p.waitForTimeout(500); await c.p.tap("#phAdd"); await c.p.waitForSelector("#cdNlIn"); await c.p.waitForTimeout(400); assert.equal(await c.p.locator("#gfApp .cd-nl-row").count(), 0); assert.equal((await c.box("#cdNlForm")).h, 50);
  await c.p.tap("#cdNlIn"); await c.p.keyboard.type("Make a page"); await c.p.tap("[data-cb-open]"); await c.p.waitForSelector(".cs"); assert.deepEqual((await c.rows()).map((r) => r[0]), ["Model", "Effort", "Repo", "Mode", "Environment"]);
  await c.p.tap('.cs [data-to="repo"]'); await c.p.waitForSelector('.cs [data-repo="ana/blog"]'); await c.p.tap('.cs [data-repo="ana/blog"]'); await c.p.waitForFunction(() => /ana\/blog/.test(document.querySelector('.cs [data-to="repo"]').textContent) && /main/.test(document.querySelector('.cs [data-to="branch"]').textContent));
  await c.p.tap('.cs [data-to="branch"]'); await c.p.tap('.cs [data-branch="next"]'); await c.p.tap('.cs [data-to="mode"]'); await c.p.tap('.cs [data-mode="plan"]'); assert.deepEqual((await c.rows()).slice(2, 5).map((r) => r[1]), ["ana/blog", "next", "Plan"]); await c.p.tap(".cs-back"); await c.p.waitForTimeout(300);
  assert.equal(await c.p.inputValue("#cdNlIn"), "Make a page"); await c.p.tap("#cdNlForm .cd-send"); await c.p.waitForTimeout(800); const n = c.st.sent.find(([k]) => k === "POST /api/coder/projects"); assert.ok(n, JSON.stringify(c.st.sent)); assert.deepEqual([n[1].repo, n[1].branch || n[1].base], ["ana/blog", "next"]); await c.ctx.close();
});
test("CB9 a computer keeps its box and the row under it", skip, async () => {
  const c = await open(HI, { site: { width: 1280, height: 800, touch: false, ua: undefined }, project: { context: CTX(30700) } }); assert.equal(await c.p.locator("#gfApp .cb-open").count(), 0); for (const q of ["#cdModelEff", "#cdPlanSw", ".cd-ctxw", "#cdRepoAdd"]) assert.ok((await c.box(".cd-picks " + q)).w > 10, q); assert.equal(await c.wide(), false); await c.p.click("#cdIn"); assert.equal(await c.wide(), false); await c.end();
});
test("CB10 the narrowest phone and long names: nothing past the side; less motion, none", skip, async () => {
  const c = await open(HI, { site: { width: 320, height: 568, dark: true, reducedMotion: "reduce" }, project: { repo: "ana/a-very-long-name-of-a-repository-that-goes-on", branch: "coder/a-long-branch-name-that-goes-on-and-on", context: CTX(30700) } }); await c.sheet();
  assert.deepEqual(await c.p.evaluate(() => { const s = document.querySelector(".cs"); return [s.scrollWidth - s.clientWidth, [...document.querySelectorAll(".cs *, #gfApp .cd-compose > *")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && (r.left < 0 || r.right > 320); }).length]; }), [0, 0]); await c.end();
});
