// WITHOUT A PLAN, EVERY CONTROL OF EVERY SCREEN (2026-12-31; public/plan-lock.js, src/plan-lock.mjs): the main screens of Coder and of the Mates, at a
// computer's and at a phone's width, with everything on them pressed for real, and what a press opens walked too. What does something opens the
// card and sends nothing; what moves around moves, with no card; and what a free press sends (taking away) is what the server lets through.
// A control nobody thought of fails here only when it is free and shouldn't be: what the page doesn't know is locked. No network.
//
//   WALK_SAYS=1 node --test test/plan-lock-walk.test.mjs    also prints each control and what it did
import { test } from "node:test";
import assert from "node:assert/strict";
import { filled, end, chromium, HOME, WHO, sleep } from "./fixtures/no-plan-world.mjs";
import { freeWithoutPlan } from "../src/plan-lock.mjs";

const skip = { skip: !chromium && "playwright not installed", timeout: 900000 }, SAY = !!process.env.WALK_SAYS;
let J = null, B = null;
const DONE = new Set(); // (free controls pressed in an earlier walk: what they open is walked at both widths, what is inside it is pressed once)
test.after(async () => { if (B) await B.close(); if (J) await J.end(); });

const CODER = ["/plugins", "/", "/plugins/connectors", "/plugins/skills", "/schedule", "/pages", "/memory", "/permissions"];
const MATES = ["/gloopy", "/gloopy/plugins/connectors", "/gloopy/plugins/skills", "/gloopy/schedule", "/gloopy/vault", "/gloopy/storage", "/gloopy/permissions", "/gloopy/settings"];

// In the page: every control that can be pressed now, with a name for its kind (rows of one list are one kind).
const LIST = () => {
  const S = 'button,a[href],input,select,textarea,summary,[role=button],[role^=menuitem],[role=option],[role=switch],[role=tab],[role=checkbox],[role=radio],[role=combobox],[contenteditable=true]', l = [...document.querySelectorAll(S)];
  for (const e of document.querySelectorAll("body *")) if (!e.matches(S) && !e.closest(S) && getComputedStyle(e).cursor === "pointer" && getComputedStyle(e.parentElement).cursor !== "pointer") l.push(e);
  window.walk = l.filter((e) => {
    const r = e.getBoundingClientRect(); if (r.width <= 2 || r.height <= 2 || e.disabled || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    e.scrollIntoView({ block: "center", behavior: "instant" }); const q = e.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!t && (e.contains(t) || t.contains(e) || (!!t.closest("label") && t.closest("label").control === e));
  });
  const ROW = /^data-(url|id|row|tip-id|gfp-row|gl|chat|more|rowmenu|n|k|rate-k|copy-ev|rewind-to|v|i|grow-w|pg\w*|mem|g|place|cur|repo|rename|pin|archive|delete|ce-chat|edit|del)$/, on = (e, n) => /^(true|page)$/.test(e.getAttribute(n) || "");
  return window.walk.map((e) => {
    const at = [...e.attributes].filter((a) => /^data-|^role$|^aria-label$/.test(a.name) && !/^data-(tip|gf-letter|grow-w|cur)$/.test(a.name)), row = at.some((a) => ROW.test(a.name) && a.value), w = (e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 40).replace(/^(\w+: ).+$/, "$1"), name = e.getAttribute("aria-label") || w;
    return { id: e.tagName.toLowerCase() + (e.id ? "#" + e.id.replace(/\d{4,}.*/, "*") : "") + " " + at.map((a) => a.name + (ROW.test(a.name) || !a.value ? "" : "=" + (a.name !== "aria-label" ? a.value.slice(0, 34) : row ? (e.matches("[role=switch]") ? "" : a.value.split(" ")[0]) : a.value.slice(0, 34).replace(/^([\w ]+: ).+$/, "$1")))).join(" ") + (row && !/^[A-Z][a-z]+$/.test(w) ? "" : ' "' + w + '"'),
      free: window.gfPlanLock.free(e), area: !!e.closest(".cd-set-page, .ac-page, #acCard, .ac-sheet, .pl-page") && !e.closest(".cd-gset"), field: e.matches("textarea, select, input:not([type=checkbox], [type=radio])"), sure: /^(delete|yes)\b/i.test(name) && !!e.closest("[role=dialog], [role=alertdialog]"),
      out: /^sign out/i.test(name) || e.matches("a[href][target], a[href^='http']"), now: ["aria-selected", "aria-pressed", "aria-checked", "aria-current"].some((n) => on(e, n)) || !!e.closest(".is-on, .on") || /^(copied|try again)$/i.test(w) };
  });
};
// (A switch that turned counts as something seen: its state is no part of the page's text.)
const LOOK = () => { let h = 0; const s = location.href + document.body.innerHTML + [...document.querySelectorAll("*")].map((e) => (e.scrollTop ? 1 : 0) + (e.checked ? 2 : 0)).join(""); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s.length + ":" + h; };

async function walk(screens, phone) {
  const x = await J.open(B, { as: WHO, at: screens[0], ...(phone ? { phone: true, size: [393, 852] } : { size: [1440, 900] }), before: (ctx) => ctx.addInitScript(() => {
    if (top !== window) return; try { sessionStorage.clear(); } catch { /* none */ } // (the page opens where it was left: here each time at its start)
    window.went = []; window.open = (u) => { window.went.push(String(u)); return null; }; try { navigator.mediaDevices.getUserMedia = async () => { window.went.push("microphone"); throw new Error("no"); }; } catch { /* no microphone here */ }
  }) }), { p } = x, sent = [], bad = [], seen = new Set(), count = { lock: 0, free: 0 };
  // (Nothing is changed, so every screen stays full: what would be sent is looked at, and answered with a failure.)
  await p.route(/\/api\/coder\//, async (r) => {
    const q = r.request(), u = new URL(q.url()), m = q.method(), starts = /github\/start/.test(u.pathname); if (m === "GET" && !starts) return r.fallback();
    let body = null; try { body = JSON.parse(q.postData() || "null"); } catch { /* a file */ }
    sent.push({ ok: !starts && (await freeWithoutPlan(m, u.pathname.replace("/api/coder/", "").split("/").filter(Boolean), async () => body)), what: m + " " + u.pathname + " " + (q.postData() || "").slice(0, 100) }); await r.fulfill({ status: 503, contentType: "application/json", body: '{"error":"held"}' });
  });
  const say = (n, ...a) => { if (SAY) console.log("  ".repeat(n) + a.join(" ")); }, wrong = (path, e, why) => { bad.push([...path, e.id].join(" > ") + ": " + why); say(path.length, "!!", e.id, why); };
  const go = async (at) => { await p.goto("about:blank"); await p.goto(HOME + at, { waitUntil: "domcontentloaded" }); await p.waitForFunction(() => window.gfPlan && window.gfPlan.locked() && document.querySelector(".cd, .cd-page")); await sleep(400); };
  const still = async () => { let was = ""; for (let i = 0; i < 12; i++) { const n = await p.evaluate(LOOK); if (n === was) return n; was = n; await sleep(110); } return was; };
  const find = async (id) => { for (let i = 0; i < 25; i++) { const n = (await p.evaluate(LIST)).findIndex((e) => e.id === id); if (n >= 0) return n; await sleep(150); } return -1; };
  const press = async (n) => {
    await p.evaluate((i) => window.walk[i].scrollIntoView({ block: "center", behavior: "instant" }), n); await sleep(40);
    const at = await p.evaluate((i) => { const r = window.walk[i].getBoundingClientRect(); return window.walk[i].isConnected ? [r.left + r.width / 2, r.top + r.height / 2] : null; }, n); if (!at) return false;
    if (phone) await p.touchscreen.tap(...at); else await p.mouse.click(...at); return true;
  };
  // (A list that is drawn again just then: found again.)
  const hit = async (id) => { for (let i = 0; i < 5; i++) { const n = await find(id); if (n < 0) return false; if (await press(n)) return true; } return false; };
  const back = async (at, path) => { await go(at); await still(); for (const id of path) { if (!(await hit(id))) return false; await sleep(250); await still(); } return true; };
  const card = () => p.locator(".gf-lock").count();

  async function here(at, path) {
    const todo = (await p.evaluate(LIST)).filter((e) => !seen.has(e.id) && seen.add(e.id)), step = [at, ...path], n = path.length;
    for (const e of todo.filter((y) => !y.free)) {
      let i = (await p.evaluate(LIST)).findIndex((y) => y.id === e.id); if (i < 0) { await back(at, path); i = await find(e.id); } if (i < 0) { say(n, "gone", e.id); continue; }
      const from = sent.length, url = p.url(); let up = false; for (let k = 0; k < 2 && !up; k++) { if (k) i = await find(e.id); if (i < 0) break; await press(i); up = await p.waitForSelector(".gf-lock", { timeout: 1500 }).then(() => true, () => false); } count.lock++;
      const went = await p.evaluate(() => window.went.splice(0)); say(n, "LOCK", e.id);
      if (!up) wrong(step, e, "no card"); if (sent.length > from && !sent.slice(from).every((q) => /\/page-cap\//.test(q.what))) wrong(step, e, "sent " + sent.slice(from).map((q) => q.what)); if (went.length || p.url() !== url) wrong(step, e, "went to " + (went[0] || p.url()));
      if (up) { await p.keyboard.press("Escape"); if (await card()) wrong(step, e, "the card stays"); } else await back(at, path);
    }
    let clean = true;
    for (const e of todo.filter((y) => y.free && !y.area && !y.field && !y.out)) {
      if ((e.sure && n >= 2) || (n && DONE.has(e.id))) continue; DONE.add(e.id); if (!clean && !(await back(at, path))) { wrong(step, e, "no way back here"); say(n, "at", p.url(), JSON.stringify((await p.evaluate(LIST)).map((y) => y.id)).slice(0, 1500)); return; } clean = true;
      const i = await find(e.id); if (i < 0) { say(n, "gone", e.id); continue; }
      const from = sent.length, was = await still(), url = new URL(p.url()).pathname; await hit(e.id); await sleep(300); const now = await still(), to = new URL(p.url()).pathname, news = sent.slice(from); count.free++;
      say(n, "free", e.id, to !== url ? "-> " + to : now === was ? "(the same)" : "", news.map((q) => q.what).join(" | "));
      if (await card()) wrong(step, e, "the card, for moving around"); for (const q of news) if (!q.ok) wrong(step, e, "the server refuses " + q.what);
      if (now === was && to === url && !news.length && !e.now) { say(n, "  nothing seen"); still0.push(step.concat(e.id).join(" > ")); }
      if (now !== was || to !== url) { clean = false; if (n < 2 && (to === url || !ALL.includes(to))) await here(at, [...path, e.id]); }
    }
  }
  const still0 = [], ALL = [...CODER, ...MATES];
  for (const at of screens) { say(0, "\n##### " + at); await go(at); await still(); await here(at, []); }
  const errors = [...x.errors, ...x.console].filter((e) => !/sandboxed|Access is denied for this document/.test(e)); await x.ctx.close();
  assert.deepEqual(bad, []); assert.deepEqual(sent.filter((q) => !q.ok).map((q) => q.what), [], "nothing is sent by itself either"); assert.deepEqual(errors, []);
  return { ...count, still: still0 };
}
for (const [side, screens] of [["Coder", CODER], ["the Mates", MATES]]) for (const phone of [false, true]) test(side + ", at a " + (phone ? "phone" : "computer") + "'s width", skip, async () => {
  if (!J) { J = await filled(); await end(J); B = await J.browser(); }
  const n = await walk(screens, phone); if (SAY) console.log(JSON.stringify(n, null, 1)); assert.ok(n.lock > 25 && n.free > 30, JSON.stringify(n)); assert.deepEqual(n.still, [], "each of these is free, and did nothing that can be seen");
});
