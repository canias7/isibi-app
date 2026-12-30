// WHO SAID IT, IN A CHAT WITH A MATE (2026-12-25; public/gloopys.js sides(), mate-groups.js): on a computer the Mate's own figure once for
// each answer, left of its first bubble, and the person's picture right of theirs; on a phone the same, smaller (2026-12-30), and the names once for each turn.
// The real page; the server is a stand-in. No AI call.
//   WHO_SHOTS=<folder> node --test test/mate-who-1225.test.mjs    also saves pictures
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { site, chromium, skip as noPw } from "./phone-site.mjs";
import { phoneApi, GROUPS } from "./fixtures/phone-list.mjs";

const skip = { ...noPw, timeout: 90000 }, SHOTS = process.env.WHO_SHOTS || ""; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
let B = null; const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const T = Date.now() - 60e3, EV = [
  { type: "user", at: T, text: "Find flights to Austin" }, { type: "bash", id: "s1", tool: "web_search", verb: "Searched", command: "the web", at: T + 1 }, { type: "result", id: "s1", code: 0, output: "ok", at: T + 2 },
  { type: "text", at: T + 3, text: "On it." }, { type: "text", at: T + 4, text: "You are free both days." }, { type: "done", at: T + 5, text: "Best one is $218." },
  { type: "user", at: T + 6, text: "Book it", reply: { who: "Rosa", text: "Best one is $218." } }, { type: "done", at: T + 7, text: "Booked." },
  { type: "user", at: T + 8, sched: "Morning email", text: "Read my email" }, { type: "done", at: T + 9, text: "Three emails." },
];
const G = "#gfGloopyApp ", PIC = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
async function open(o = {}, group = false) {
  const w = phoneApi({ groups: () => GROUPS(), answer: (k) => {
    if (k === "GET /projects/gloopy-rosa") return { project: { id: "gloopy-rosa", name: "Rosa", title: "Rosa", look: { shape: "cat" }, kind: "gloopy", agent: "gloopy", turn: 3, status: "idle" }, events: EV, messages: [], queue: [] };
    if (group && k.startsWith("GET /gloopy/groups/")) return { ok: true, group: { ...GROUPS()[0], queue: [], now: null, events: [{ type: "user", at: T, text: "Miami?" }, { type: "user", at: T + 1, text: "On Friday" }, { type: "said", by: "gloopy-rosa", at: T + 2, text: "A hotel near the beach" }, { type: "said", by: "gloopy-rosa", at: T + 3, text: "Two nights" }, { type: "said", by: "gloopy-travel", at: T + 4, text: "Flights too" }] } };
    return undefined;
  } });
  const x = await site(await browser(), { ready: false, width: 1280, height: 800, touch: false, scale: SHOTS ? 2 : 1, start: "/gloopy", api: w.api, ...o }), { page: p } = x;
  await p.waitForSelector("#gfGloopyApp.gls #cdForm"); const id = group ? "group-0123456789ab" : "gloopy-rosa"; await p.waitForSelector('[data-gl="' + id + '"]', { state: "attached" }); await p.evaluate((i) => window.GloopyView.show(i), id);
  await p.waitForFunction((t) => document.querySelector("#gfGloopyApp").innerText.includes(t), group ? "Flights too" : "Three emails."); await p.waitForTimeout(300);
  /** The pieces of the chat in order, short. */
  const rows = () => p.$$eval(G + (group ? ".mg-thread > *" : ".cd-thread > *"), (l) => l.map((e) => (e.matches(".gls-aav") ? "figure:" + e.querySelector("svg").dataset.shape : e.matches(".gls-nm") ? "name:" + e.textContent : e.matches(".cd-user") ? "you" + (e.querySelector(".cd-uav") ? "+picture" : "") : e.matches(".cd-ai") ? "bubble" : e.matches(".mg-row") ? (e.classList.contains("is-first") ? "first:" + e.querySelector(".mg-name").textContent + (getComputedStyle(e.querySelector(".mg-face")).display === "none" ? "" : ":" + e.querySelector(".mg-face svg").dataset.shape) : "more" + (getComputedStyle(e.querySelector(".mg-face > *")).visibility === "hidden" ? "" : "+face")) : "")).filter(Boolean));
  return { ...x, p, rows, shot: async (n) => { if (SHOTS) await p.screenshot({ path: SHOTS + "/" + n + ".png" }); }, end: async () => { assert.deepEqual(x.errors, []); await x.ctx.close(); } };
}
test("WH1 on a computer: the Mate's own figure beside each of its messages, none at the tool line; the person's picture beside each of theirs; no names; everything inside the box's width", skip, async () => {
  for (const o of [{}, { dark: true }]) {
    const { p, rows, shot, end } = await open(o); await shot("web" + (o.dark ? "-dark" : ""));
    assert.deepEqual(await rows(), ["you+picture", "figure:cat", "bubble", "figure:cat", "bubble", "figure:cat", "bubble", "you+picture", "figure:cat", "bubble", "figure:cat", "bubble"]);
    const r = await p.evaluate(() => { const b = (e) => e.getBoundingClientRect(), q = (s) => document.querySelector("#gfGloopyApp " + s); const f = b(q(".gls-aav svg")), t = b(q(".gls-aav + .cd-ai")), u = b(q(".cd-user .cd-bubble")), v = b(q(".cd-uav")), c = b(q(".cd-compose")); return { f, t, u, v, c, hid: [...document.querySelectorAll("#gfGloopyApp :is(.gls-aav, .cd-uav)")].every((e) => e.getAttribute("aria-hidden") === "true"), over: document.documentElement.scrollWidth > innerWidth }; });
    assert.ok(r.f.right < r.t.left && r.f.top >= r.t.top - 2 && r.f.bottom <= r.t.bottom + 2, "beside its message"); assert.ok(r.v.left > r.u.right && r.v.top >= r.u.top && r.v.bottom <= r.u.bottom + 2); assert.ok(r.f.left >= r.c.left - 1 && r.v.right <= r.c.right + 1, "in line with the box"); assert.ok(r.hid && !r.over);
    assert.equal(await p.innerText(G + ".cd-uav"), "A"); await end();
  }
});
test("WH2 the person's photo when there is one, at once when it is set", skip, async () => {
  const { p, end } = await open(); await p.evaluate((src) => { const P = window.gfProfile, get = P.get; P.get = () => ({ ...get(), photoUrl: src }); P.paint = (el) => { el.innerHTML = '<img class="gf-pav-img" alt="" src="' + src + '">'; }; window.dispatchEvent(new CustomEvent("gf-profile")); }, PIC);
  await p.waitForFunction(() => { const l = [...document.querySelectorAll("#gfGloopyApp .cd-uav")]; return l.length === 2 && l.every((e) => e.querySelector("img")); }); await end();
});
test("WH3 on a phone: the small pictures too; the names once for each turn, the Mate's at the left and the person's first name at the right, or You", skip, async () => {
  for (const o of [{ width: 393, height: 852, touch: true }, { width: 320, height: 568, touch: true, dark: true }]) {
    const { p, rows, shot, end } = await open(o); await shot("phone" + (o.dark ? "-small" : ""));
    assert.deepEqual(await rows(), ["name:Ana", "you+picture", "name:Rosa", "figure:cat", "bubble", "figure:cat", "bubble", "figure:cat", "bubble", "name:Ana", "you+picture", "name:Rosa", "figure:cat", "bubble", "name:Rosa", "figure:cat", "bubble"]);
    const [a, u, m, t] = await Promise.all([".gls-nm.is-you", ".cd-user .cd-bubble", ".gls-nm:not(.is-you)", ".cd-ai"].map((s) => p.locator(G + s).first().boundingBox())); assert.ok(a.y + a.height <= u.y + 1 && m.y + m.height <= t.y + 1 && Math.abs(m.x - t.x - 14) <= 1.5 && Math.abs(u.x + u.width - a.x - a.width - 14) <= 1.5, JSON.stringify([a, u, m, t])) /* (over the words, not the bubble's edge: 2026-12-30) */; assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await p.evaluate(() => { window.gfHello.first = () => ""; window.GloopyView.show("gloopy-inbox"); }); await p.waitForTimeout(400); await p.evaluate(() => window.GloopyView.show("gloopy-rosa")); await p.waitForFunction(() => document.querySelector("#gfGloopyApp .gls-nm.is-you")?.textContent === "You"); await end();
  }
});
test("WH4 a group: the face of the one who speaks beside each bubble and your picture, on a computer and on a phone; the names once", skip, async () => {
  const a = await open({}, true); await a.shot("group-web"); assert.deepEqual(await a.rows(), ["you+picture", "you+picture", "first:Rosa:cat", "more+face", "first:Travel:bunny"]);
  const [f, t] = await Promise.all([".mg-face svg", ".mg-row .cd-ai"].map((s) => a.p.locator(G + s).first().boundingBox())); assert.ok(f.x + f.width < t.x && f.y >= t.y - 4 && f.y + f.height <= t.y + t.height + 4, JSON.stringify([f, t])); await a.end();
  const b = await open({ width: 393, height: 852, touch: true }, true); await b.shot("group-phone"); assert.deepEqual(await b.rows(), ["name:Ana", "you+picture", "you+picture", "first:Rosa:cat", "more+face", "first:Travel:bunny"]); await b.end();
});
