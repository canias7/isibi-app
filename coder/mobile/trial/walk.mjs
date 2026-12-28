// THE WALK THROUGH THE PHONE APP (2026-12-28): the same steps on an iPhone, on an Android phone and, before a run, in a browser of a phone's
// size. Every step ends with a picture and a list of what does not sit right (layout.js). A step that fails is noted with its picture, the
// page is loaded again, and the walk goes on; what failed is said at the end. A `phone` (phones.mjs) gives the touches, letters and pictures.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CODE, WHO } from "./server.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), q = JSON.stringify;
const G = "#gfGloopyApp", C = "#gfApp";
export const KINDS = { sideways: "The page scrolls sideways", outside: "Sticks out of the screen", cut: "Text cut off", bar: "Under the status bar or the home bar", overlap: "Controls on each other", small: "Smaller than 44 by 44", pale: "Letters too pale (under 4.5 to 1)", dots: "Text shortened with dots" };

/** What a step can do. */
function hands(phone, x) {
  const js = (s, ms) => x.remote.ask(s, ms), h = { js, phone, sleep, wrong: [] };
  h.until = async (s, what = s, ms = 15000) => { const end = Date.now() + ms; let e = null; do { try { if (await js(s, 8000)) return; e = null; } catch (y) { e = y; } await sleep(150); } while (Date.now() < end); throw new Error("never: " + what + (e ? " (" + e.message.slice(0, 160) + ")" : "")); };
  // (The first one that shows. `text`: with these words; `ex`: exactly.)
  const pick = (sel, text) => "[...document.querySelectorAll(" + q(sel) + ")].filter((e) => e.checkVisibility({ checkVisibilityCSS: true }) && e.getClientRects().length && !e.closest('[inert]')" + (text ? " && (e.getAttribute('aria-label') || e.innerText || '').replace(/\\s+/g, ' ').trim().includes(" + q(text) + ")" : "") + ")[0]";
  h.see = (sel, text, ms) => h.until("!!" + pick(sel, text), sel + (text ? " with “" + text + "”" : "") + " shows", ms);
  h.gone = (sel) => h.until("!" + pick(sel), sel + " is gone");
  /** The page has stood still: nothing moves and no answer is on its way. */
  h.still = async (sel, text) => { let was = ""; for (let i = 0; i < 20; i++) { const at = await js("(() => { const e = " + (sel ? pick(sel, text) : "document.body") + "; if (!e) return ''; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, scrollY, innerHeight].map(Math.round).join() })()"); if (at && at === was) return; was = at; await sleep(120); } };
  /** Pressed as a finger does: in sight first, and nothing else over it. */
  h.tap = async (sel, text, ms) => {
    await h.see(sel, text, ms); await js("(() => { const e = " + pick(sel, text) + ", r = e.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 90) e.scrollIntoView({ block: r.height > innerHeight / 2 ? 'nearest' : 'center' }); })()"); await h.still(sel, text);
    const at = await js("(() => { const e = " + pick(sel, text) + ", r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, t = document.elementFromPoint(x, y); return { x, y, free: !!t && (e === t || e.contains(t) || t.contains(e) || !!(t.closest('label') && t.closest('label').contains(e))), by: t ? t.tagName + '.' + (t.id || t.getAttribute('class') || '') : 'nothing' }; })()");
    if (!at.free) throw new Error(sel + " can't be pressed: " + at.by + " is over it"); await phone.tap(at.x, at.y); await sleep(250);
  };
  // (Not in sight or covered: the step has failed, but the walk goes on from where it is.)
  h.clear = async (sel) => { const w = await js("window.__trialClear(" + q(sel) + ")"); if (w) h.wrong.push(w); };
  h.type = async (sel, text) => { await h.tap(sel); await h.until("document.activeElement && document.activeElement.matches(" + q(sel) + ")", sel + " has the cursor"); await phone.keysUp(); await phone.type(text); await h.until("(() => { const e = document.querySelector(" + q(sel) + "); return e.value.trim().length >= " + (text.length - 1) + "; })()", "the words are in " + sel); };
  h.at = () => js("(() => { const c = document.body.classList, P = window.CoderPage; return c.contains('ph-you') ? 'you' : P && P.cur ? 'page' : c.contains('gf-side-open') ? 'list' : 'chat'; })()");
  h.place = () => js("/^\\/gloopy(\\/|$)/.test(location.pathname) ? 'gloopy' : 'coder'");
  /** To a place's list, by its tab: the first press goes to the place, the next to its list. */
  h.list = async (a) => { await phone.keysDown(); for (let i = 0; i < 4; i++) { if ((await h.at()) === "list" && (await h.place()) === a) return; await h.tap('.gf-tab[data-agent="' + a + '"]'); await sleep(500); } throw new Error("the list of " + a + " does not open"); };
  h.go = async (a, page, seen) => { await h.list(a); await h.tap("#gfSideBtn"); await h.see(".ph-pop"); await h.tap('.ph-pop [data-go="' + page + '"]'); await h.see(seen); };
  h.settings = async () => { await phone.keysDown(); await h.tap("#gfTabYou"); if ((await h.at()) !== "you") { await sleep(500); if ((await h.at()) !== "you") await h.tap("#gfTabYou"); } await h.see("#phYou .ph-gear"); };
  h.load = async (to, set = "") => { const n = x.remote.loads(); await js("(() => { " + set + "; setTimeout(() => location.assign(" + q(to) + "), 250); return 1; })()"); const end = Date.now() + 30000; while (x.remote.loads() === n) { if (Date.now() > end) throw new Error("the page did not load again"); await sleep(100); } await sleep(400); };
  return h;
}

/** The steps: [name, what is done, options]. `keys`: what was typed is left up for the picture. */
const STEPS = [
  ["sign-in", async (h) => { await h.see("#gfMail"); await h.clear("#gfGo"); }],
  ["sign-in-keyboard", async (h) => { await h.type("#gfMail", WHO); await h.clear("#gfMail"); }],
  ["sign-in-code", async (h) => { await h.tap("#gfGo"); await h.see("#gfCode"); await h.clear("#gfCode"); }],
  ["first-screen", async (h) => { await h.type("#gfCode", CODE); await h.see(G + " #cdIn, " + C + " #cdNlIn, .gls-start", "", 25000); await h.phone.keysDown(); await h.sleep(800); }],
  ["mates-list", async (h) => { await h.list("gloopy"); await h.see('[data-gl="gloopy-main"]'); }],
  ["mates-new-menu", async (h) => { await h.list("gloopy"); await h.tap("#phAdd"); await h.see('[data-new="mate"]'); }],
  ["mates-new-mate", async (h) => { await h.tap('[data-new="mate"]'); await h.see("#glsName"); }],
  ["mates-new-mate-keyboard", async (h) => { await h.type("#glsName", "Garden"); await h.clear("#glsName"); }],
  ["mates-pages-menu", async (h) => { await h.fresh("/gloopy"); await h.list("gloopy"); await h.tap("#gfSideBtn"); await h.see('.ph-pop [data-go="schedule"]'); }],
  ["mate-chat", async (h) => { await h.fresh("/gloopy"); await h.list("gloopy"); await h.tap('[data-gl="gloopy-main"]'); await h.see(G + " #cdIn"); await h.until("document.querySelector('" + G + "').innerText.includes('arrives Friday')", "the chat's words show"); }],
  ["mate-chat-keyboard", async (h) => { await h.type(G + " #cdIn", "What is on my calendar tomorrow?"); await h.clear(G + " #cdIn"); await h.clear(G + " .cd-main-send"); }],
  ["mate-chat-answer", async (h) => { await h.tap(G + " .cd-main-send"); await h.until("document.querySelector('" + G + "').innerText.includes('Want me to set a reminder')", "the answer comes"); await h.phone.keysDown(); }],
  ["mate-plus-menu", async (h) => { await h.tap(G + " #cdAttach"); await h.see(".pm-sheet, .pm, [role=menu], [role=dialog]"); await h.sleep(300); }],
  ["mate-order-card", async (h) => { await h.fresh("/gloopy"); await h.list("gloopy"); await h.tap('[data-gl="gloopy-main"]'); await h.type(G + " #cdIn", "Buy me the same coffee as last time"); await h.tap(G + " .cd-main-send"); await h.phone.keysDown(); await h.see(G + " .cd-order .cd-card-yes"); await h.sleep(500); await h.clear(G + " .cd-order .cd-card-no"); }],
  ["mate-order-cancelled", async (h) => { await h.tap(G + " .cd-order .cd-card-no"); await h.until("document.querySelector('" + G + "').innerText.includes('nothing was ordered')", "it was cancelled"); }],
  ["mate-info", async (h) => { await h.tap(G + " .ph-who"); await h.sleep(700); }],
  ["mates-schedule", async (h) => { await h.fresh("/gloopy"); await h.go("gloopy", "schedule", G + " .cd-page"); await h.sleep(600); }],
  ["mates-skills", async (h) => { await h.go("gloopy", "skills", G + " .mks-row"); }],
  ["mates-connectors", async (h) => { await h.tap(G + " [role=tab], " + G + " .mks-tabs button, " + G + " button", "Connectors"); await h.see(G + " .mcx"); await h.sleep(500); }],
  ["mates-permissions", async (h) => { await h.go("gloopy", "permissions", ".gls-perm"); }],
  ["mates-permissions-choice", async (h) => { await h.tap('[data-card="money"] .mcx-sb'); await h.see('[data-card="money"] .mcx-menu'); }],
  ["mates-vault", async (h) => { await h.go("gloopy", "vault", G + " .mm-vault .mks-row"); await h.sleep(400); }],
  ["mates-storage", async (h) => { await h.go("gloopy", "storage", G + " .mks-row"); await h.sleep(600); }],
  ["coder-new-chat", async (h) => { await h.fresh("/"); await h.list("coder"); await h.tap("#phAdd"); await h.see(C + " #cdNlIn"); await h.sleep(400); }],
  ["coder-new-chat-keyboard", async (h) => { await h.type(C + " #cdNlIn", "Make the menu button bigger"); await h.clear(C + " #cdNlIn"); }],
  ["coder-list", async (h) => { await h.fresh("/"); await h.list("coder"); await h.see('.gf-item[data-chat="c1"]'); }],
  ["coder-row-menu", async (h) => { await h.phone.hold(await h.js("(() => { const r = document.querySelector('.gf-item[data-chat=c2]').getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; })()")); await h.see(".ph-sheet, .gf-rowmenu, [role=menu]"); await h.sleep(300); }],
  ["coder-chat", async (h) => { await h.fresh("/"); await h.list("coder"); await h.tap('.gf-item[data-chat="c1"]'); await h.until("document.querySelector('" + C + "').innerText.includes('no longer moves')", "the chat shows"); await h.sleep(400); }],
  ["coder-chat-top", async (h) => { await h.phone.swipe([200, 250], [200, 650]); await h.sleep(900); }],
  ["coder-plus-menu", async (h) => { await h.tap(C + " #cdAttach, " + C + " [data-plus-menu], " + C + " .cd-attach"); await h.sleep(600); }],
  ["coder-chat-keyboard", async (h) => { await h.fresh("/"); await h.list("coder"); await h.tap('.gf-item[data-chat="c1"]'); await h.type(C + " #cdIn", "Run a new build"); await h.clear(C + " #cdIn"); await h.clear(C + " .cd-main-send"); }],
  ["coder-permission-card", async (h) => { await h.tap(C + " .cd-main-send"); await h.phone.keysDown(); await h.see('.cd-perm [data-perm-choice="yes"]'); await h.sleep(500); await h.clear('.cd-perm [data-perm-choice="yes"]'); await h.clear('.cd-perm [data-perm-choice="no"]'); }],
  ["coder-permission-given", async (h) => { await h.tap('.cd-perm [data-perm-choice="yes"]'); await h.until("document.querySelector('" + C + "').innerText.includes('The new files are in')", "the job goes on"); }],
  ["coder-pages", async (h) => { await h.go("coder", "pages", ".cd-page"); await h.sleep(500); }],
  ["coder-schedule", async (h) => { await h.go("coder", "schedule", ".cd-page"); await h.sleep(500); }],
  ["coder-skills", async (h) => { await h.go("coder", "skills", ".cd-page"); await h.sleep(700); }],
  ["coder-connectors", async (h) => { await h.tap(C + " [role=tab], " + C + " button", "Connectors"); await h.see(C + " .mcx"); await h.sleep(500); }],
  ["coder-memory", async (h) => { await h.go("coder", "memory", ".cd-page"); await h.sleep(500); }],
  ["coder-permissions", async (h) => { await h.go("coder", "permissions", ".cd-page"); await h.sleep(700); }],
  ["profile", async (h) => { await h.settings(); }],
  ["profile-edit", async (h) => { await h.tap("#phYou .ph-edit"); await h.see(".cd-set-page"); await h.sleep(400); }],
  ["settings", async (h) => { await h.fresh("/"); await h.settings(); await h.tap("#phYou .ph-gear"); await h.see(".cd-set-page .ac-row"); }],
  ["settings-general", async (h) => { await h.tap(".cd-set-page .ac-row", "General"); await h.see('.cd-set-page[data-page="general"]'); await h.sleep(400); }],
  ["settings-general-end", async (h) => { await h.js("(() => { const l = [...document.querySelectorAll('.cd-set-page *')].filter((e) => e.getClientRects().length).pop(); l.scrollIntoView({ block: 'end' }); })()"); await h.sleep(300); }],
  ["settings-mates", async (h) => { await h.tap('.ac-row[data-ac="mate-settings"]'); await h.see(".cd-gset"); await h.sleep(400); }],
  ["back-from-chat", async (h) => { await h.fresh("/gloopy"); await h.list("gloopy"); await h.tap('[data-gl="gloopy-main"]'); await h.until("!window.gfPhoneUI.listOpen()", "the chat opens"); await h.sleep(500); await h.phone.back(); await h.until("window.gfPhoneUI.listOpen()", "the phone's own Back leads to the list"); }],
  ["back-from-page", async (h) => { await h.go("gloopy", "schedule", G + " .cd-page"); await h.phone.back(); await h.until("window.gfPhoneUI.listOpen()", "the phone's own Back leads to the list"); }],
  ["back-from-menu", async (h) => { await h.tap("#gfSideBtn"); await h.see(".ph-pop"); if (h.phone.kind === "ios") await h.phone.tap(300, 640); else await h.phone.back(); await h.gone(".ph-pop"); if ((await h.at()) !== "list") throw new Error("it closed more than the menu"); }],
  ["sideways-list", async (h) => { await h.phone.turn(true); await h.sleep(1200); await h.list0(); }],
  ["sideways-chat", async (h) => { await h.js("(window.GloopyView.show('gloopy-main'), 1)"); await h.see(G + " #cdIn"); await h.sleep(500); await h.clear(G + " #cdIn"); }],
  ["upright-again", async (h) => { await h.phone.turn(false); await h.sleep(1200); await h.until("innerWidth < innerHeight", "upright"); await h.until("document.documentElement.classList.contains('ph')", "the phone's layout is back"); }],
  ["large-text", async (h) => { if (!h.phone.bigText) return "skip"; await h.phone.bigText(true); await h.sleep(2500); await h.fresh("/gloopy"); await h.list("gloopy"); }],
  ["large-text-chat", async (h) => { if (!h.phone.bigText) return "skip"; await h.tap('[data-gl="gloopy-main"]'); await h.see(G + " #cdIn"); await h.sleep(500); await h.clear(G + " #cdIn"); }],
];
export const STEP_NAMES = STEPS.map((s) => s[0]);

/** Walks. `looks`: light, dark. `only`: a few steps (each opens what it needs itself). Gives { steps: [{ look, name, error, problems, picture }] }. */
export async function walk(phone, x, { out, looks = ["light", "dark"], only = null, log = console.log } = {}) {
  mkdirSync(out, { recursive: true }); const steps = [], h = hands(phone, x);
  const signedIn = (on, dark, coder) => "localStorage.clear(); sessionStorage.clear(); " + (on ? "localStorage.setItem('trial_in', '1'); " : "") + (coder ? "localStorage.setItem('gf_last_place', 'coder'); " : "") + "localStorage.setItem('gf_theme', '" + (dark ? "dark" : "light") + "')";
  h.list0 = async () => {}; // (on its side the phone is as wide as a small computer: no list to open)
  await h.until("document.readyState === 'complete'", "the app opened the page", 90000); await phone.ready(h);
  for (const look of looks) {
    const dark = look === "dark"; await phone.dark(dark); x.fresh(); await h.load("/", signedIn(false, dark)); let n = 0, broken = !!only; // (a few steps alone start signed in, too)
    // (Back at the start of a place, signed in, with nothing left open.)
    h.fresh = async (to) => { await phone.keysDown().catch(() => {}); x.fresh(); await h.load(to, signedIn(true, dark, to === "/")); await h.until("!!document.querySelector('.gf-tab[data-agent]') && !document.getElementById('gfShell').hidden && !!(window.gfPhoneUI) && !!document.querySelector('" + (to === "/" ? "#gfApp" : "#gfGloopyApp") + " textarea')", "the page is ready", 30000); await h.sleep(500); };
    for (const [name, go] of STEPS) {
      n++; if (only && !only.includes(name)) continue;
      const r = { look, name, error: "", problems: [], picture: phone.name + "-" + look + "-" + String(n).padStart(2, "0") + "-" + name + ".png" }, from = x.errors.length; h.wrong = [];
      try {
        if (broken && !/^(sign-in|first-screen)/.test(name)) { broken = false; await phone.turn(false).catch(() => {}); await h.fresh(/^coder/.test(name) ? "/" : "/gloopy"); }
        if ((await go(h)) === "skip") continue; await h.still();
        r.problems = await h.js("window.__trialLayout()"); if (r.problems.some((p) => p.kind === "sideways")) throw new Error("the page scrolls sideways");
        if (x.errors.length > from) throw new Error("the page had an error: " + x.errors.slice(from).join(" / "));
      } catch (e) { r.error = String(e.message || e).slice(0, 500); broken = true; }
      if (!r.error && h.wrong.length) r.error = h.wrong.join("; ");
      await phone.shot(path.join(out, r.picture)).catch((e) => { r.error = r.error || "no picture: " + e.message; r.picture = ""; });
      steps.push(r); log((r.error ? "FAILED " : "ok     ") + look + " " + name + (r.error ? ": " + r.error : "") + (r.problems.length ? "  (" + r.problems.length + " to look at)" : ""));
    }
    if (phone.bigText) await phone.bigText(false).catch(() => {});
  }
  const res = { phone: phone.name, about: phone.about || "", steps, failed: steps.filter((s) => s.error) };
  writeFileSync(path.join(out, phone.name + "-steps.json"), JSON.stringify(res, null, 1)); writeFileSync(path.join(out, phone.name + "-report.md"), report(res)); return res;
}

/** The run in words: what failed first, then what does not sit right, the same thing once with the steps it is in. */
export function report(res) {
  const l = ["# " + res.phone + (res.about ? ", " + res.about : ""), "", res.steps.length + " steps, " + res.failed.length + " failed.", ""], cell = (s) => String(s).replace(/[|\n]/g, " ");
  if (res.failed.length) l.push("## Failed", "", ...res.failed.map((s) => "- **" + s.look + ", " + s.name + "**: " + s.error + (s.picture ? " (`" + s.picture + "`)" : "")), "");
  for (const [k, title] of Object.entries(KINDS)) {
    const by = new Map(); for (const s of res.steps) for (const p of s.problems) if (p.kind === k) { const key = p.what.replace(/\d+/g, "0"), y = by.get(key) || { ...p, in: [] }; y.in.push(s.look + " " + s.name); by.set(key, y); }
    if (!by.size) continue; l.push("## " + title + " (" + by.size + ")", "", "| What | How | Where |", "|---|---|---|", ...[...by.values()].sort((a, b) => b.in.length - a.in.length).slice(0, 80).map((y) => "| " + cell(y.what) + " | " + cell(y.more) + " | " + y.in.slice(0, 3).join(", ") + (y.in.length > 3 ? " and " + (y.in.length - 3) + " more" : "") + " |"), "");
  }
  return l.join("\n") + "\n";
}
