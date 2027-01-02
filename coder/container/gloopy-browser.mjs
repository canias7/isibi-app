// GLOOPY'S BROWSER (owner, 2026-11-09: "look at the docs of grok bot and dots and start doing the stuff, lets start with
// tools first"). Both give their agent a browser on its own cloud computer, which stays signed in to sites and which the
// owner can watch and take over. This is Gloopy's: Playwright's Chromium with a profile of its own (so a site's sign-in
// stays), kept running by a small local server (`serve`), because a page's numbered outline (Playwright's ariaSnapshot in
// "ai" mode: "button "Go" [ref=e5]") belongs to the page that made it.
//
// ITS OWN USER, DRIVEN ONLY BY CODER'S SERVICE (owner, 2026-11-09: "Ok do that", approvals and the private sign-in form):
// the browser runs as the machine's `gloopyweb` user, in a folder only that user can read, and its control socket is in
// that folder. The AI's commands run as `dev` (or in the admin sandbox, which does not see that folder), so they can
// neither drive the signed-in browser past the service's checks (approvals) nor read its sign-ins. The service asks it
// for one action at a time (makeBrowserHub); each answer is the page's title, its address, its outline and a screenshot.
// Two actions are the service's own and never the AI's: `describe` (what an element is, for the check before an action)
// and `fill` (the owner's sign-in, typed into the page from the private form; the AI never sees it). Whatever is in a
// password field is blanked out of every outline.
//
// PAYMENT CARDS (owner, 2026-11-09: "can we try both"): `fillCard` types the owner's card, from the private card form,
// into the page's card fields (each value only into a field for it, the card's own fields on one site). The AI never
// types into a card field; what is in one is blanked out of every outline and masked in every screenshot it gets.
//
// THE OWNER WATCHES AND TAKES OVER (owner, 2026-11-09: "Ok you can start"; Grok Bot's "Open computer, Take control",
// dots' "Take over, Return control"): `screen` is the page as it is now, for the owner's live view (never the AI's), taken
// at once even while an action runs; the owner's own clicks, typing, keys, scrolling and Back (`input`) are the
// service's, sent only while the owner has control (server.mjs).
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, chownSync, chmodSync, openSync, closeSync, readdirSync, lstatSync } from "node:fs";
import { mkdir, rm, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { cookieForSite, originForSite } from "./gloopy-check.mjs";
import { fitName } from "./coder-text.mjs";
import { trackSiteTools, siteToolsNote, toolNamed, siteCallOf, callTrouble, toolAbout, siteToolSaid, SITE_TOOL_MS, TOOL_REF } from "./gloopy-sitetools.mjs";
import { okZone } from "./gloopy-schedule.mjs";
import { PHOTOS_JS, kindWords } from "./gloopy-shop.mjs";
import { addFrame, buildGif, GIF_TICK_MS } from "./coder-gif.mjs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomUUID } from "node:crypto";

// HOVER (owner, 2026-11-12: "yes do both"): the mouse over an element, for what shows only then (a menu, a tooltip, a
// picture's caption), without clicking. Found live: with no hover step, Gloopy clicked pictures to read their hover names,
// and the check once asked the owner first, as they had said hover, not click. Like scrolling, it changes nothing on the
// site, so it isn't checked first.
export const BROWSER_ACTIONS = Object.freeze(["open", "look", "click", "hover", "type", "press", "select", "scroll", "back", "screenshot", "upload", "site_tool"]);
/**
 * "ARE YOU SURE?" (owner, 2026-11-10: "yes go ahead", fix 6): the steps that may be asked with confirm: true, which
 * answers OK when the page asks to confirm (a confirm box, or "Leave this page?"). Without it the page is answered Cancel
 * (it stays as it was), and the answer says so. A step with confirm is checked first, like a click.
 */
export const CONFIRM_ACTIONS = Object.freeze(["open", "click", "type", "press", "select", "back", "site_tool"]);
/**
 * DOWNLOADS (fix 2): saved by the browser, then put in Gloopy's work folder by Coder's service. At most DOWNLOAD_MAX
 * downloading at once (one bigger is stopped); a step waits for one it started up to DOWNLOAD_WAIT_MS.
 */
export const DOWNLOAD_MAX = 25 * 1024 * 1024, DOWNLOAD_WAIT_MS = 20_000;
/** What Mate is told of a file over it: it is a limit, so it doesn't go and get the file with a command instead (live test, 2026-12-28). */
export const TOO_BIG = "it is over the " + DOWNLOAD_MAX / 1048576 + " MB a download may be. This is a limit, not a fault. Don't get the file another way (a command, another link, in parts): tell the owner it is too big for you to download, and give them the page it is on";
/** UPLOADS (fix 3): a file from Gloopy's work folder, at most this big (as a file Gloopy sends the owner). */
export const UPLOAD_MAX = 5 * 1024 * 1024;
/** How long a file made ready to upload waits for the owner's OK on a card. */
export const STAGED_MS = 24 * 60 * 60 * 1000;
/** The most one request to the browser carries (a file to upload, as base64, in JSON). */
const BODY_MAX = 8 * 1024 * 1024;
/** The upload size a browser server takes (GLOOPY_UPLOAD_MAX from its hub; UPLOAD_MAX when unset or wrong, at most 16 MB). */
export const uploadMaxOf = (raw) => { const n = Number(raw); return Number.isInteger(n) && n > 0 && n <= 16 * 1024 * 1024 ? n : UPLOAD_MAX; };
/** SCREENSHOTS AS FILES (fix 1): PNG, or JPEG when a whole page's PNG would be bigger than this. */
export const SHOT_FILE_MAX = 8 * 1024 * 1024;
const STAGED_RE = /^u[0-9a-f]{12}$/;
/** The most one `type` step puts in a field (it goes in at once; before 2026-12-25 what was past 5,000 was left out, unsaid). */
export const TYPE_MAX = 50_000;
// ── A DATE OR A TIME IN PLAIN WRITING, FOR A BOX THAT TAKES ONLY ITS OWN FORM (2026-12-28) ──
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const FORMS = { date: "a date as 2027-03-05 (year-month-day)", month: "a month as 2027-03 (year-month)", week: "a week as 2027-W09", time: "a time as 14:30", "datetime-local": "a date and time as 2027-03-05T14:30" };
const two = (n) => String(n).padStart(2, "0");
const monthNo = (w) => { const x = String(w).toLowerCase().replace(/\.$/, ""); return x.length < 3 ? 0 : MONTHS.findIndex((m) => m.startsWith(x === "sept" ? "sep" : x)) + 1; };
/** The day a text says, by the page's language and what stands at the box: { y, m, d }, or { twice: [two days] } when it could be either, or null. */
function dayIn(text, { lang = "", hint = "" } = {}) {
  const t = String(text).trim().replace(/^(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?\.?,?\s+/i, "").replace(/\s+/g, " "), real = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return y >= 1000 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? { y, m, d } : null; };
  let k = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t); if (k) return real(+k[1], +k[2], +k[3]);
  k = /^([a-z]{3,9}\.?) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(t); if (k && monthNo(k[1])) return real(+k[3], monthNo(k[1]), +k[2]);
  k = /^(\d{1,2})(?:st|nd|rd|th)?[ -](?:of )?([a-z]{3,9}\.?),?[ -](\d{4})$/i.exec(t); if (k && monthNo(k[2])) return real(+k[3], monthNo(k[2]), +k[1]);
  k = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4})$/.exec(t); if (!k) return null;
  const a = +k[1], b = +k[3], y = +k[4], monthFirst = real(y, a, b), dayFirst = real(y, b, a), l = String(lang).toLowerCase();
  if (!monthFirst || !dayFirst || a === b) return monthFirst || dayFirst;
  if (/\bm{1,2}\s*[-/.]\s*d{1,2}\b/i.test(hint)) return monthFirst;
  if (k[2] === "." || /\bd{1,2}\s*[-/.]\s*m{1,2}\b/i.test(hint)) return dayFirst;
  // (Only the United States write the month first. "en" alone says nothing about it, and Canada writes both.)
  if (/^(?:en|es)-(?:us|pr)$/.test(l)) return monthFirst;
  return !l || /^en(?:-ca)?$|^(?:ja|ko|zh|hu)\b/.test(l) ? { twice: [monthFirst, dayFirst] } : dayFirst;
}
/** The time a text says: "14:30", or "". */
function timeIn(text) {
  const t = String(text).trim().toLowerCase().replace(/\s+/g, " "); if (t === "noon" || t === "midday") return "12:00"; if (t === "midnight") return "00:00";
  const k = /^(\d{1,2})(?:[:.](\d{2})(?::(\d{2}))?)? ?([ap])?\.?(?:m\.?)?$/.exec(t); if (!k || (!k[2] && !k[4]) || (!k[4] && /m/.test(t))) return "";
  let h = +k[1]; if (k[4]) { if (h < 1 || h > 12) return ""; h = (h % 12) + (k[4] === "p" ? 12 : 0); }
  return h > 23 || +(k[2] || 0) > 59 || +(k[3] || 0) > 59 ? "" : two(h) + ":" + (k[2] || "00") + (k[3] ? ":" + k[3] : "");
}
/** What to put in a date, time, month, week or date-and-time box for a plainly written one: { value }, or { error } saying which form it takes. */
export function boxValue(kind, text, page = {}) {
  const form = FORMS[kind], t = String(text == null ? "" : text).trim(); if (!form || !t) return { value: String(text == null ? "" : text) };
  const no = (why = "") => ({ error: (why || "“" + t.slice(0, 60) + "” is not one this box can take") + ". This box takes " + form + ". Nothing was typed." });
  const iso = (d) => d.y + "-" + two(d.m) + "-" + two(d.d), either = (d) => no("“" + t.slice(0, 60) + "” could be " + d.twice.map((x) => MONTHS[x.m - 1].replace(/^./, (c) => c.toUpperCase()) + " " + x.d + ", " + x.y).join(" or "));
  if (kind === "time") { const v = timeIn(t); return v ? { value: v } : no(); }
  if (kind === "week" && /^\d{4}-W\d{2}$/.test(t)) return { value: t };
  if (kind === "month") { const k = /^(\d{4})[-/.](\d{1,2})$/.exec(t), n = /^(\d{1,2})[-/.](\d{4})$/.exec(t), w = /^([a-z]{3,9}\.?),? (\d{4})$/i.exec(t), y = k ? k[1] : n ? n[2] : w ? w[2] : "", m = k ? +k[2] : n ? +n[1] : w ? monthNo(w[1]) : 0; if (y) return m >= 1 && m <= 12 ? { value: y + "-" + two(m) } : no(); }
  if (kind === "datetime-local") {
    const k = /^(.*?\d{4}|\d{4}[-/.]\d{1,2}[-/.]\d{1,2})(?:T|,? at |,? )(.+)$/i.exec(t) , parts = /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2})(?:T|,? at |,? )(.+)$/i.exec(t) || k; if (!parts) return no();
    const d = dayIn(parts[1], page), v = timeIn(parts[2]); return d && d.twice ? either(d) : d && v ? { value: iso(d) + "T" + v } : no();
  }
  const d = dayIn(t, page); if (!d) return no(); if (d.twice) return either(d);
  if (kind === "date") return { value: iso(d) };
  if (kind === "month") return { value: iso(d).slice(0, 7) };
  // (The week its Thursday is in.)
  const x = new Date(Date.UTC(d.y, d.m - 1, d.d)); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); return { value: x.getUTCFullYear() + "-W" + two(Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)) };
}

/** A file's name from a site or a folder, safe to save: no folders, no hidden characters, no leading dot. */
export function fileNameOf(raw, fallback = "download") {
  const s = String(raw == null ? "" : raw).replace(/[\p{Cf}\p{Cc}]/gu, "").replace(/[\/\\]/g, "_").replace(/^[\s.]+/, "").trim();
  return fitName(s) || fallback;
}
/** The most of a page's outline one answer carries (a big page's goes on past it; the screenshot shows what is in view). */
/** (What the turn passes on of one answer is a little more than this: longer ones lost their middle on the way. 2026-12-26.) */
export const OUTLINE_MAX = 10500;
export const VIEW = Object.freeze({ width: 1280, height: 800 });
/**
 * A closed list's many choices on one line (2026-12-28, live at a real shop's checkout: the states and countries filled the outline, and what was
 * in view beside them, an extra already ticked and the total, was left out). The chosen one keeps its own line; a choice with a number is left alone.
 */
export function foldOptions(text, { from = 13, room = 900 } = {}) {
  const OPT = /^( *)- option "((?:[^"\\]|\\.)*)"((?: \[(?:disabled|selected)\])*)$/, out = []; let run = [];
  const flush = () => {
    if (run.length < from) out.push(...run.map((r) => r.line));
    else {
      let said = "", n = 0; for (const r of run) { const w = (said ? ", " : "") + JSON.stringify(r.name) + (r.off ? " (disabled)" : ""); if (said.length + w.length > room) break; said += w; n++; }
      out.push(run[0].pad + "- text: [" + run.length + " choices, for select: " + said + (n < run.length ? ", and " + (run.length - n) + " more" : "") + "]", ...run.filter((r) => r.on).map((r) => r.line));
    }
    run = [];
  };
  for (const line of String(text).split("\n")) {
    const m = OPT.exec(line);
    if (!m) { flush(); out.push(line); continue; }
    if (run.length && run[0].pad !== m[1]) flush();
    run.push({ line, pad: m[1], name: m[2].replace(/\\(.)/g, "$1"), off: m[3].includes("disabled"), on: m[3].includes("selected") });
  }
  flush();
  return out.join("\n");
}
/**
 * A LONG PAGE'S OUTLINE (2026-12-26): it always began at the top, so what is past OUTLINE_MAX could be seen on the picture, but had no
 * number to click, however far Mate scrolled. `text`: the outline with each element's box (Playwright's `boxes`, a frame's own inside
 * it). Kept: what is in view, with what it is in; then what comes after it, then what is before, up to `max`. Lines left out are said.
 */
export function outlineInView(text, { max = OUTLINE_MAX, width = VIEW.width, height = VIEW.height } = {}) {
  const BOX = / \[box=(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\]/, lines = String(text).split("\n"), rows = [], up = [];
  for (const line of lines) {
    const depth = /^ */.exec(line)[0].length;
    while (up.length && up[up.length - 1].depth >= depth) up.pop();
    const parent = up[up.length - 1] || null, m = BOX.exec(line.replace(/"(?:[^"\\]|\\.)*"/g, (q) => "_".repeat(q.length)));
    const at = parent ? parent.inner : { x: 0, y: 0, x2: width, y2: height };
    // (Words, and a closed list's choices, have no box of their own: they go with what they are in.)
    let box = null;
    if (m && (Number(m[3]) || Number(m[4]))) { const x = at.x + Number(m[1]), y = at.y + Number(m[2]); box = { x, y, x2: x + Number(m[3]), y2: y + Number(m[4]) }; }
    const seen = !!box && box.y2 > Math.max(0, at.y) && box.y < Math.min(height, at.y2) && box.x2 > Math.max(0, at.x) && box.x < Math.min(width, at.x2);
    const row = { depth, parent, box, seen, i: rows.length, text: m ? line.slice(0, m.index) + line.slice(m.index + m[0].length) : line, on: false };
    row.inner = box && /^ *- iframe\b/.test(line) ? { x: box.x, y: box.y, x2: Math.min(at.x2, box.x2), y2: Math.min(at.y2, box.y2) } : at;
    rows.push(row); up.push(row);
  }
  const holds = new Set(rows.filter((r) => r.box && r.parent).map((r) => r.parent)), tall = (r) => r.box && r.box.y2 - r.box.y > height * 1.5;
  let left = max, short = false;
  const keep = (r) => { const need = []; for (let p = r; p && !p.on; p = p.parent) need.push(p); const n = need.reduce((k, x) => k + x.text.length + 1, 0); if (n > left) { short = true; return false; } left -= n; for (const x of need) x.on = true; return true; };
  // (What only holds other things says nothing by itself: it comes with the first of them that is in view.)
  const main = rows.filter((r) => (r.box ? r.seen && !holds.has(r) : r.parent && r.parent.seen && !(tall(r.parent) && holds.has(r.parent))));
  if (!main.length) return "";
  for (const r of main) if (!keep(r)) break;
  const mid = main[Math.floor(main.length / 2)].i;
  if (!short) for (let i = mid; i < rows.length; i++) if (!keep(rows[i])) break;
  // (From the middle back up; a line that no longer fits ends it, so there is one gap and not many.)
  if (left > 200) for (let i = mid; i >= 0; i--) if (!keep(rows[i])) break;
  // (One line between two that are kept is no gap: it is the words of a row whose button is in view.)
  rows.forEach((r, i) => { if (!r.on && r.parent && r.parent.on && r.text.length < 300 && i && rows[i - 1].on && rows[i + 1] && rows[i + 1].on) r.on = true; });
  const out = [];
  for (let i = 0, gap = 0; i <= rows.length; i++) {
    if (rows[i] && !rows[i].on) { gap++; continue; }
    if (gap) out.push((rows[i] ? " ".repeat(rows[i].depth) : "") + "[" + gap + (gap === 1 ? " line" : " lines") + " of the page left out here: scroll to " + (i > mid ? "see what is below" : "see what is above") + "]");
    gap = 0;
    if (rows[i]) out.push(rows[i].text);
  }
  return out.join("\n");
}
/** Coder's resize_window: the sizes its browser's window may have (2026-11-30). */
export const VIEW_MIN = Object.freeze({ width: 320, height: 240 }), VIEW_MAX = Object.freeze({ width: 2560, height: 1600 });
/** What Coder is told on a sign-in page or a captcha (2026-11-30; Claude in Chrome stops and asks the user at these). */
export const LOGIN_NOTE = "This page asks to sign in. You never type passwords: when the task needs the owner signed in here, call browser_handoff (they sign in themselves, in your browser, and hand it back), then go on.";
export const CAPTCHA_NOTE = "This page shows a CAPTCHA (a check that a person is there). You never solve those: call browser_handoff for the owner to do it themselves in your browser, then go on.";
/** How long one action may take, how long the browser may take to start, and after how long unused it closes itself. */
export const ACT_MS = 45_000, START_MS = 30_000, IDLE_MS = 30 * 60 * 1000;
/** A PAGE THAT STOPS ANSWERING (2026-12-26): how long a look at whether it does may take, and the most one step may (under ACT_MS). */
const ALIVE_MS = 4000, STEP_MS = 38_000;
export const FROZEN = "the page has stopped answering (it is busy, or stuck). Wait a moment and look again, or open its address again: that starts it afresh, without what was typed in it.";
export const CRASHED = "the page stopped working and was closed, with what was typed in it: open its address again";
const within = (p, ms, otherwise) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(() => ok(otherwise), ms); })]).finally(() => clearTimeout(t)); };
const SETTLE_MS = 800;
/** Keys the browser presses: one key, with Control, Shift, Alt or Meta held if asked ("Control+A"). */
export const KEY_RE = /^(?:(?:Control|Shift|Alt|Meta)\+){0,3}(?:[A-Za-z0-9]|Enter|Escape|Tab|Backspace|Delete|Space|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End|F[1-9]|F1[0-2])$/;
// An element's number in the outline: e12, or f2e12 once the page has changed (Playwright numbers each new outline so).
export const REF_RE = /^(?:f\d{1,5})?e\d{1,6}$/;
export const PASSWORD_REFUSED = "that is a password field: you never type passwords. When a site needs the owner to sign in, use sign_in: the owner types the password into a private form and it goes straight into the page.";
/** Copy, cut and paste, which the AI's browser never does (2026-11-09). */
export const CLIPBOARD_KEY = /^(?:(?:Shift|Alt)\+)*(?:Control|Meta)\+(?:(?:Shift|Alt)\+)*(?:c|x|v|Insert)$|^(?:(?:Control|Alt)\+)*Shift\+(?:(?:Control|Alt)\+)*(?:Insert|Delete)$/i;
export const CLIPBOARD_REFUSED = "copy and paste aren't available in your browser: read the text from the outline, and type what you need with type.";
export const CARD_REFUSED = "that is a payment card field: you never type card details. At a checkout the owner asked for, use pay: the owner gives their card on a private form and it goes straight into the page.";
/**
 * A PAGE'S PAYMENT CARD FIELDS, in any frame (2026-11-09): the number, security code and expiry, by the words payment
 * forms give them (autocomplete cc-number, cc-csc, cc-exp; names like cardnumber, cvc, cvv), and any the service filled.
 */
export const CARD_FIELDS = ['input[autocomplete~="cc-number" i]', 'input[autocomplete~="cc-csc" i]', 'input[autocomplete~="cc-exp" i]', 'input[autocomplete~="cc-exp-month" i]', 'input[autocomplete~="cc-exp-year" i]', 'input[name*="cardnumber" i]', 'input[name*="card-number" i]', 'input[name*="card_number" i]', 'input[name*="ccnumber" i]', 'input[name*="cc-number" i]', 'input[name*="cvc" i]', 'input[name*="cvv" i]', 'input[name*="securitycode" i]', 'input[name*="security_code" i]', 'input[name*="verification_value" i]', 'input[id*="cardnumber" i]', 'input[id*="card-number" i]', 'input[id*="card_number" i]', 'input[id*="cvc" i]', 'input[id*="cvv" i]', 'input[data-fieldtype^="encrypted" i]', "[data-gloopy-card]"].join(", ");
/** Said when the machine has no browser (Coder's small image, on Cloudflare's backup machines). */
export const NO_BACK = "there is no page to go back to: this is the first page in this tab";
export const NO_BROWSER = "there is no browser on this computer (it is a small backup machine): use web_search and web_fetch instead, and tell the owner the browser was not available.";
/** What a password field holds, as every outline shows it. */
export const BLANKED = "••••••";
/**
 * What the owner can do in the browser once they have taken over: their own clicks, typing, keys, scrolling and Back;
 * since the second docs check (2026-11-10: dots' Take over gives "its mouse and keyboard", Grok Bot's "take control"),
 * also an address of their own, Forward, Reload, and a file from their own device when the page asks for one.
 */
export const OWNER_INPUTS = Object.freeze(["click", "drag", "type", "key", "scroll", "back", "forward", "reload", "open", "file", "tab", "closetab", "newtab"]);
/** How long a page's request for a file waits for the owner to pick one. */
export const CHOOSER_MS = 2 * 60 * 1000;
/** The live view's frames (2026-11-10): at most one every CAST_GAP_MS; stopped CAST_IDLE_MS after the last look; a look waits at most CAST_WAIT_MS for the next. */
export const CAST_GAP_MS = 150, CAST_IDLE_MS = 15_000, CAST_WAIT_MS = 8000;
/**
 * Gloopy's helpers' own tabs (2026-11-10), by Coder's helpers' rule since 2027-01-02: at most LANES_MAX helpers in the browser at once, each with up to
 * LANE_PAGES_MAX tabs (one, and those a site opens from it), HELPER_PAGES_MAX of all of them together; one is closed LANE_IDLE_MS after its last step.
 */
export const LANES_MAX = 9, LANE_PAGES_MAX = 3, HELPER_PAGES_MAX = 9, LANE_IDLE_MS = 5 * 60 * 1000;
/** Gloopy's own tabs (2026-11-12): at most this many are listed in the live view, and opened by the owner. */
export const TABS_MAX = 12;
/** Tabs a site opens by itself: over this many in all (2026-12-29), the new one is closed again, before it takes the computer's memory. */
export const SITE_TABS_MAX = 24;
/** TEACH A TASK (Grok Bot's: "records visible computer interaction for up to ten minutes"): at most this long, and steps. */
export const TEACH_MS = 10 * 60 * 1000, TEACH_STEPS = 100;

/**
 * THE ADDRESS TO OPEN: http or https only (a bare name gets https://, a local one http://), never the machine's own
 * settings service (169.254.x.x, where clouds keep a machine's keys).
 */
export function pageAddress(raw) {
  let s = String(raw || "").trim();
  if (!s) throw new Error("give the address to open (url)");
  if (s.length > 4000) throw new Error("that address is too long");
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = (/^(localhost|127\.|\[::1\])/i.test(s) ? "http://" : "https://") + s;
  let u;
  try { u = new URL(s); } catch { throw new Error("that is not a web address: " + String(raw).slice(0, 200)); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("only http and https pages open in the browser");
  if (/^169\.254\./.test(u.hostname) || u.hostname === "metadata.google.internal" || u.hostname === "metadata") throw new Error("that address is the machine's own settings service, which the browser never opens");
  return u.href;
}

const needRef = (x, field = "ref") => {
  const ref = String((x && x[field]) || "").trim();
  if (!REF_RE.test(ref)) throw new Error("give " + field + ": the number of the element in the page's outline, like e12 or f2e12 (look first if you have no outline)");
  return ref;
};

/**
 * What the AI asked, checked: { action, url?, ref?, text?, submit?, key?, option?, direction?, full?, staged?, confirm? };
 * throws with what to fix. `staged`: a file Coder's service made ready to upload (the AI gives its path; the service
 * reads it from the work folder). `keep`: the service's own (a step from a card: its downloads wait for the next step).
 * site_tool: { tool, input } and `pin`, the service's own: the very tool that was checked (gloopy-sitetools.mjs).
 */
export function checkAsk(a) {
  const x = a && typeof a === "object" ? a : {};
  const action = String(x.action || "");
  if (!BROWSER_ACTIONS.includes(action)) throw new Error("action is one of: " + BROWSER_ACTIONS.join(", "));
  const out = { action };
  if (action === "open") out.url = pageAddress(x.url);
  if (["click", "hover", "type", "select", "upload"].includes(action)) out.ref = needRef(x);
  if (action === "upload") {
    const id = String(x.staged || "");
    if (!STAGED_RE.test(id)) throw new Error("give path: the file in your work folder to upload");
    out.staged = id;
    // The button that then sends it, pressed in the same step (found live, 2026-11-10: choosing the file and pressing
    // Upload were two steps, so the owner OK'd one upload twice).
    if (x.submit_ref) out.submit_ref = needRef(x, "submit_ref");
  }
  if (action === "screenshot") out.full = x.full === true;
  if (x.confirm === true && CONFIRM_ACTIONS.includes(action)) out.confirm = true;
  if (x.keep === true) out.keep = true;
  if (action === "type") { if (typeof x.text !== "string") throw new Error("give text: what to type"); if (x.text.length > TYPE_MAX) throw new Error("the text is over " + TYPE_MAX.toLocaleString("en-US") + " characters: nothing was typed. Shorten it, or upload it as a file if the page takes one"); out.text = x.text; out.submit = x.submit === true; }
  if (action === "press") {
    const key = String(x.key || "").trim();
    if (!KEY_RE.test(key)) throw new Error("give key: one key like Enter, Escape, Tab, ArrowDown or PageDown (Control+A for a shortcut)");
    // NO COPY AND PASTE (2026-11-09): what is in a card field could be copied out of it into a box anyone can read.
    if (CLIPBOARD_KEY.test(key)) throw new Error(CLIPBOARD_REFUSED);
    out.key = key;
  }
  if (action === "select") { if (typeof x.option !== "string" || !x.option) throw new Error("give option: the choice to pick, as the outline shows it"); out.option = x.option.slice(0, 500); }
  if (action === "scroll") out.direction = x.direction === "up" ? "up" : "down";
  if (action === "site_tool") { Object.assign(out, siteCallOf(x)); if (typeof x.pin === "string") out.pin = x.pin.slice(0, 60); }
  return out;
}

/**
 * THE OWNER'S OWN INPUT, checked: a click at a point of the page (its pixels, as in the screenshot), text typed where the
 * focus is, one key, a scroll, or Back. Throws with what is wrong.
 */
export function checkInput(a, view = VIEW) {
  const x = a && typeof a === "object" ? a : {};
  const kind = String(x.kind || "");
  if (!OWNER_INPUTS.includes(kind)) throw new Error("kind is one of: " + OWNER_INPUTS.join(", "));
  const inside = (a, b) => { const px = Number(a), py = Number(b); if (!Number.isFinite(px) || !Number.isFinite(py) || px < 0 || py < 0 || px >= view.width || py >= view.height) throw new Error("click inside the page"); return [Math.round(px), Math.round(py)]; };
  if (kind === "click") { const [px, py] = inside(x.x, x.y); return { kind, x: px, y: py }; }
  // (A slider, as some checks that a person is there have: 2027-01-01.)
  if (kind === "drag") { const [px, py] = inside(x.x, x.y), [x2, y2] = inside(x.x2, x.y2); return { kind, x: px, y: py, x2, y2 }; }
  if (kind === "type") { if (typeof x.text !== "string" || !x.text || x.text.length > 1000) throw new Error("type 1 to 1000 characters"); return { kind, text: x.text }; }
  if (kind === "key") { const key = String(x.key || ""); if (!KEY_RE.test(key)) throw new Error("that key cannot be pressed"); return { kind, key }; }
  if (kind === "scroll") { const dy = Math.round(Number(x.dy)); if (!Number.isFinite(dy) || !dy) throw new Error("scroll up or down"); return { kind, dy: Math.max(-3000, Math.min(3000, dy)) }; }
  if (kind === "open") return { kind, url: pageAddress(x.url) };
  // GLOOPY'S TABS (2026-11-12): one to show, one to close (each by its number), or a new one (at an address, or blank).
  if (kind === "tab" || kind === "closetab") { const id = Number(x.id); if (!Number.isInteger(id) || id < 1) throw new Error("which tab"); return { kind, id }; }
  if (kind === "newtab") return x.url ? { kind, url: pageAddress(x.url) } : { kind };
  if (kind === "file") {
    const name = fileNameOf(x.name, "");
    if (!name || typeof x.data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(x.data) || !x.data) throw new Error("choose a file");
    if (Math.floor((x.data.length * 3) / 4) > UPLOAD_MAX + 3) throw new Error("the file is over " + UPLOAD_MAX / 1048576 + " MB");
    return { kind, name, data: x.data };
  }
  return { kind };
}

/**
 * NOTHING IN A PASSWORD FIELD REACHES THE AI (found 2026-11-09: Playwright's outline shows a password field's value as
 * it shows any other's). Each value is blanked in the outline's line for that field, and anywhere else it appears.
 */
export function redactPasswords(text, values) {
  let out = String(text);
  for (const v of [...new Set((values || []).filter((x) => typeof x === "string" && x))]) out = out.split(v).join(BLANKED);
  return out;
}

/**
 * NOTHING IN A PAYMENT CARD FIELD REACHES THE AI (2026-11-09): a card number is blanked wherever it shows, however it is
 * spaced; a security code or an expiry (a few digits, which elsewhere are other things) in its field's own line.
 */
export function redactCards(text, values) {
  let out = String(text);
  const short = new Set();
  for (const v of [...new Set((values || []).filter((x) => typeof x === "string" && x.trim()))]) {
    const digits = v.replace(/\D/g, "");
    if (digits.length >= 12) {
      const spaced = digits.replace(/(\d{4})(?=\d)/g, "$1 ");
      const amex = digits.length === 15 ? digits.replace(/^(\d{4})(\d{6})(\d{5})$/, "$1 $2 $3") : "";
      for (const form of [v, v.trim(), digits, spaced, spaced.replace(/ /g, "-"), amex].filter(Boolean)) out = out.split(form).join(BLANKED);
    } else short.add(v.trim());
  }
  if (!short.size) return out;
  // In any line that holds only that ("- textbox "CVC" [ref=e5]: 123", "- text: 123" under a field with a placeholder, a
  // card picture's "- generic [ref=f1e9]: 123"); the same few digits inside other words are other things.
  return out.split("\n").map((line) => {
    const m = /^(\s*- (?:[^\n]*\]|text|[a-z]+)): "?(.*?)"?$/.exec(line);
    return m && short.has(m[2]) ? m[1] + ": " + BLANKED : line;
  }).join("\n");
}

/**
 * Playwright, from where the machine installed it (NODE_PATH; the image's global folder), told where the image keeps
 * its Chromium (/opt/pw-browsers) before it is first loaded: Playwright reads that once, and Coder's service is not
 * started with it set (live test on the test copy, 2026-11-10: Gloopy's browser was "not on this computer",
 * though Chromium was there).
 */
function loadPlaywright() {
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync("/opt/pw-browsers")) process.env.PLAYWRIGHT_BROWSERS_PATH = "/opt/pw-browsers";
  const dirs = [...String(process.env.NODE_PATH || "").split(":"), "/opt/node22/lib/node_modules"].filter(Boolean);
  for (const d of dirs) { try { return createRequire(join(d, "noop.js"))("playwright"); } catch { /* not there */ } }
  return createRequire(import.meta.url)("playwright");
}
/** Whether this machine has Playwright and its Chromium (only the full image does). */
export function hasBrowser() {
  // (CODER_NO_MACHINE_BROWSER=1: the deploy's test run has a browser for the page's own tests but is not a machine that can
  // start this one, the cloud machine's Chrome, so the tests that drive it skip there as they always did. 2026-12-04.)
  if (process.env.CODER_NO_MACHINE_BROWSER === "1") return false;
  try { const pw = loadPlaywright(); return existsSync(pw.chromium.executablePath()); } catch { return false; }
}

/**
 * An error from Playwright, in a line the AI can act on. Its call log names the element ("aria-ref=e12") whatever went
 * wrong (found 2026-11-10: a click on a covered button said "the page changed since your last look", so Gloopy would look
 * and try the same again): a number no longer on the page is one the log never found; one in front is said so.
 */
export function plainError(e, ask) {
  const m = String((e && e.message) || e);
  const first = m.split("\n")[0];
  const gone = /No node found|resolved to 0 elements|strict mode violation|no element for that number/i.test(m) || (/Timeout \d+ms exceeded/.test(first) && /waiting for locator\('aria-ref=/.test(m) && !/locator resolved to/.test(m));
  if (gone && ask.ref) return "the page changed since your last look: there is no " + ask.ref + " on it now. Look again (action look) and use a number from the new outline.";
  if (/intercepts pointer events/.test(m)) return "something on the page is in front of that element, so it could not be clicked: close what covers it (a pop-up, a cookie banner, a menu), scroll, or look again.";
  if (/(?:Page|Target) crashed/i.test(first)) return CRASHED + ".";
  if (/Timeout \d+ms exceeded/.test(first) && ask.ref) {
    if (/element is not enabled/.test(m)) return "that is switched off on the page (disabled) for now: most often something else has to be filled in or chosen first.";
    if (/element is not editable/.test(m)) return "that field is read-only: nothing can be typed in it. If it opens a calendar or a list, click it and choose there.";
  }
  if (/Malformed value/.test(first)) return "that field takes only its own form of writing: a date as 2026-12-31, a time as 14:30, a month as 2026-12, a date and time as 2026-12-31T14:30, a colour as #1a2b3c. Nothing was typed.";
  if (/Cannot type text into input\[type=number\]/.test(first)) return "that field takes only a number, in digits. Nothing was typed.";
  if (/Input of type "(?:checkbox|radio)" cannot be filled/.test(first)) return "that is a box to tick, not one to type in: use click.";
  if (/Element is not an <input>|cannot be filled/.test(first)) return "that is not a field to type in. Give the field's own number from the outline.";
  if (/Timeout \d+ms exceeded/.test(first)) return (ask.action === "open" || ask.action === "back" ? "the page took too long to load" : "the element did not respond in time (it may be hidden or covered: look again, scroll, or close what covers it)") + ".";
  if (/net::ERR_NAME_NOT_RESOLVED/.test(m)) return "no site has that address (the name could not be found).";
  if (/net::ERR_ABORTED/.test(m)) return "the site gave no page for that address, so the browser is still on the page before.";
  if (/net::ERR_/.test(m)) return "the page could not be loaded (" + (/(net::ERR_[A-Z_]+)/.exec(m) || [])[1] + ").";
  return first.replace(/^(?:locator|page|frame|elementHandle|keyboard|mouse)\.\w+: (?:Error: )?/, "").slice(0, 700);
}

/**
 * THE NAME THE BROWSER GIVES SITES (the owner, 2026-11-10: "Call it Chrome"): ordinary Chrome's for the version it is,
 * never "HeadlessChrome" (WhatsApp Web turned Gloopy's browser away for that word), in its user agent and in its client
 * hints (the brands a page reads, and the sec-ch-ua header), the brands as Chromium itself lists them for that version
 * (user_agent_utils.cc). Its automation flag (navigator.webdriver) is left as it is: the name changes; it doesn't hide
 * that it is automated. Null when the version can't be read (then the browser keeps its own name).
 */
export function chromeName(version, arch = process.arch) {
  const m = /(\d+)\.(\d+)\.(\d+)\.(\d+)/.exec(String(version || ""));
  if (!m) return null;
  const major = Number(m[1]), full = m.slice(1, 5).join(".");
  const chars = [" ", "(", ":", "-", ".", "/", ")", ";", "=", "?", "_"], versions = ["8", "99", "24"];
  const grease = { brand: "Not" + chars[major % 11] + "A" + chars[(major + 1) % 11] + "Brand", version: versions[major % 3] };
  const chromium = { brand: "Chromium", version: String(major) };
  const brands = major % 2 ? [chromium, grease] : [grease, chromium];
  return {
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" + major + ".0.0.0 Safari/537.36",
    secChUa: brands.map((b) => '"' + b.brand + '";v="' + b.version + '"').join(", "),
    metadata: { brands, fullVersionList: brands.map((b) => ({ brand: b.brand, version: b === chromium ? full : b.version + ".0.0.0" })), fullVersion: full, platform: "Linux", platformVersion: "", architecture: arch === "arm64" ? "arm" : "x86", model: "", mobile: false, bitness: "64", wow64: false },
  };
}

/**
 * NOTHING TYPED INTO A PAGE STAYS ON THE DISK (2026-12-29): a browser with a window writes its open tabs down, with what is typed in
 * their fields, to open them again after a crash. Never used here (each start opens its own page), so what is there is taken away
 * and a plain file stands where the folder would be made: the browser goes on without it.
 */
export async function noTabRecord(profile) {
  const own = join(profile, "Default");
  await mkdir(own, { recursive: true, mode: 0o700 });
  await rm(join(own, "Sessions"), { recursive: true, force: true });
  await writeFile(join(own, "Sessions"), "", { mode: 0o400 });
}

/** THE BROWSER ITSELF, kept running (node gloopy-browser.mjs serve <dir>): answers POST /act on <dir>/ctl.sock. */
export async function serve(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const { chromium } = loadPlaywright();
  // THE OWNER'S TIME ZONE (owner, 2026-11-10: "yes go ahead", fix 7): pages see the owner's own clock (a booking site's
  // times, "today"), as the owner's device says it (GLOOPY_TZ, from Coder's service); the machine's (UTC) otherwise.
  const zone = okZone(process.env.GLOOPY_TZ || "") ? process.env.GLOOPY_TZ : "";
  // DOWNLOADS (fix 2) land in a folder of the browser's own, then go to Gloopy's work folder through Coder's service.
  const dlDir = join(dir, "downloads"), upDir = join(dir, "uploads");
  await rm(dlDir, { recursive: true, force: true }).catch(() => {});
  await mkdir(dlDir, { recursive: true, mode: 0o700 });
  // Its name: ordinary Chrome's (see chromeName), for every page from its first request (new tabs too).
  const name = (() => { try { return chromeName(spawnSync(chromium.executablePath(), ["--version"], { timeout: 10_000 }).stdout); } catch { return null; } })();
  // THROUGH THE OWNER'S OWN COMPUTER (the owner, 2026-11-11: "Yes do that"; Grok Bot's "Route traffic through this
  // computer"): while it is on, Coder's service starts the browser with its own proxy (GLOOPY_PROXY: { server }, on
  // 127.0.0.1), which sends each new connection through the owner's desktop app while it is linked (gloopy-route.mjs).
  const proxy = routeProxyOf(process.env.GLOOPY_PROXY);
  // CODER'S OWN BROWSER (2026-11-23, Claude in Chrome's tools in Coder's chats; coder-chrome.mjs): the same server, run in a
  // folder of its own by a second hub, with Claude in Chrome's upload size (GLOOPY_UPLOAD_MAX) and its javascript_tool
  // (GLOOPY_EVAL). Gloopy's hub sets neither, so Gloopy's browser is as it was.
  const upMax = uploadMaxOf(process.env.GLOOPY_UPLOAD_MAX), bodyMax = Math.max(BODY_MAX, Math.ceil((upMax * 4) / 3) + 65536), evalOn = process.env.GLOOPY_EVAL === "1";
  // ON GLOOPY'S SCREEN (2026-12-24, gloopy-screen.mjs): on a machine with one, it is an ordinary window there; the page keeps the
  // same size, and everything here goes on driving it by its page, never by the window.
  const headed = process.env.GLOOPY_HEADED === "1";
  await noTabRecord(join(dir, "profile"));
  const ctx = await chromium.launchPersistentContext(join(dir, "profile"), { headless: !headed, args: [...(headed ? ["--window-position=150,10", "--no-first-run", "--disable-gpu"] : []), ...(evalOn ? [] : ["--enable-features=WebMCP"])], viewport: VIEW, acceptDownloads: true, downloadsPath: dlDir, ...(zone ? { timezoneId: zone } : {}), ...(proxy ? { proxy } : {}), ...(name ? { userAgent: name.userAgent, extraHTTPHeaders: { "sec-ch-ua": name.secChUa } } : {}) });
  // A new tab's first page runs before its brands can be set (see watch): there, and only while they still say
  // "HeadlessChrome", the page reads Chrome's own list too.
  if (name) await ctx.addInitScript(([brands, full]) => {
    try {
      const d = navigator.userAgentData;
      if (!d || !d.brands.some((b) => /Headless/.test(b.brand))) return;
      const p = Object.getPrototypeOf(d), copy = (l) => l.map((b) => ({ brand: b.brand, version: b.version }));
      const high = p.getHighEntropyValues, json = p.toJSON;
      Object.defineProperty(p, "brands", { get: () => copy(brands), configurable: true });
      p.getHighEntropyValues = function (hints) { return high.call(this, hints).then((v) => ({ ...v, brands: copy(brands), ...(v.fullVersionList ? { fullVersionList: copy(full) } : {}) })); };
      p.toJSON = function () { return { ...json.call(this), brands: copy(brands) }; };
    } catch { /* not a page that has them */ }
  }, [name.metadata.brands, name.metadata.fullVersionList]).catch(() => {});
  // HARDWARE SECURITY KEYS (see keyRequestOf): what a page asks Coder's service, and the page's own side.
  await ctx.exposeBinding("__gfKey", ({ page: p, frame }, msg) => keyAsked(p, frame, msg)).catch(() => {});
  await ctx.addInitScript(keyPage).catch(() => {});
  // ITS SIGN-INS, BACK ON A NEW COMPUTER (the audit, 2026-11-10): the copy Coder's Worker kept (cookies, and each site's
  // local storage), left here by Coder's service before the browser first started on this disk, then gone.
  await restoreState(ctx, join(dir, RESTORE_FILE)).catch(() => {});
  let page = ctx.pages()[0] || (await ctx.newPage());
  // A PAGE'S OWN QUESTIONS (fix 6): a message (alert) is closed with OK; "Are you sure?" (confirm) and "Leave this page?"
  // (beforeunload) are answered OK only for a step asked with confirm: true (`armed`, checked first) or the owner's own
  // input while they have control (`ownerHand`: their own click), else Cancel; a question that wants typed text (prompt)
  // is always cancelled. Each is said in the step's answer.
  // (`held`: all the while they have control of the whole screen, where their clicks don't come through here.)
  let ownerHand = false, held = false;
  // GLOOPY'S HELPERS' OWN TABS (the owner, 2026-11-10: "all of it"; several browsers at once): a lane is a tab with its own
  // page and step-by-step state (the page's questions, a step armed to answer OK, a file being given, a page asking for a
  // file, its downloads, its queue). Lane 0 is Gloopy's own page, the one the owner watches and takes over; a helper's
  // lane is opened at its first step and closed when the helpers are done (or LANE_IDLE_MS after its last step). All the
  // lanes are tabs of this one browser, so the owner's sign-ins are theirs too.
  // DOWNLOADS (fix 2), per lane: the ones going, the ones done (waiting to be handed over) and what to say about the others.
  // `key`: a page of the lane waiting for the owner's security key (see keyAsked); `keyNote`: a helper's page asked for one.
  const laneState = () => ({ crashed: false, notes: [], dialogs: [], armed: false, uploading: false, fileAsked: false, dl: { going: new Map(), ready: [], notes: [] }, busy: Promise.resolve(), last: Date.now(), key: null, keyNote: "", mine: false, chooser: null, gif: null, told: new Map(), later: "" });
  const L0 = Object.assign(laneState(), { id: 0 });
  Object.defineProperty(L0, "page", { get: () => page, set: (p) => { page = p; } });
  const lanes = new Map();
  const laneOf = (p) => (p === page ? L0 : [...lanes.values()].find((L) => L.page === p || (L.pages && L.pages.has(p))) || null);
  const titleOf = (p) => within(p.title().catch(() => ""), 2000, "");
  // GLOOPY'S TABS (owner, 2026-11-12: "yes build all four"; Grok Bot's live view is the whole computer, a real browser with
  // its tabs): every open tab that is not a helper's, each with its own number; Gloopy's is `page`. Listed in the live
  // view when there is more than one (a site's new tab, or one the owner opened).
  const tabIds = new WeakMap();
  let tabSeq = 0;
  const tabId = (p) => { if (!tabIds.has(p)) tabIds.set(p, ++tabSeq); return tabIds.get(p); };
  const mainTabs = () => ctx.pages().filter((p) => !p.isClosed() && ![...lanes.values()].some((L) => L.page === p || (L.pages && L.pages.has(p))));
  // (The tab a tab was opened from: where Mate goes back to when it closes. 2026-12-26: it went to the newest one.)
  const cameFrom = new WeakMap();
  const newestTab = (but) => { const from = cameFrom.get(but); return from && mainTabs().includes(from) ? from : lastTab(but); };
  const lastTab = (but) => mainTabs().filter((p) => p !== but).sort((a, b) => tabId(b) - tabId(a))[0] || null;
  const tabsNow = async () => {
    const list = mainTabs();
    if (list.length < 2) return null;
    return Promise.all(list.slice(0, TABS_MAX).map(async (p) => ({ id: tabId(p), title: (await titleOf(p)).slice(0, 120), url: p.url().slice(0, 500), ...(p === page ? { on: true } : {}) })));
  };
  // CODER'S TABS FOR THE OWNER'S LIVE VIEW (2027-01-01; Coder's own browser only): each of its tabs, and a page a site opened from it, in one
  // list. `lane` is the tab's place (Coder's tab n is lane n - 1), `id` the page's own number, `on` the page that tab is on.
  let usedLane = 0; // (the tab of Coder's its last step was in: the live view follows it)
  const pagesOf = (L) => (L === L0 ? mainTabs() : [...L.pages].filter((p) => !p.isClosed()));
  const pagesNow = async () => (await Promise.all([L0, ...[...lanes.values()].filter((L) => L.page).sort((a, b) => a.id - b.id)].map((L) => Promise.all(pagesOf(L).slice(0, TABS_MAX).map(async (p) => ({ lane: L.id, id: tabId(p), title: (await titleOf(p)).slice(0, 120), url: p.url().slice(0, 500), ...(p === L.page ? { on: true } : {}) })))))).flat();
  // (A helper's tabs, LANE_PAGES_MAX and HELPER_PAGES_MAX: the oldest one it isn't on makes room. Never Coder's own tabs. 2027-01-02.)
  const laneSpare = (L) => [...L.pages].filter((p) => !p.isClosed() && p !== L.page), lanePages = () => [...lanes.values()].reduce((n, L) => n + [...L.pages].filter((p) => !p.isClosed()).length, 0);
  const laneRoom = (L = null) => {
    if (evalOn) return;
    const shut = (p, of) => { of.pages.delete(p); p.close().catch(() => {}); };
    if (L) for (let s = laneSpare(L); s.length >= LANE_PAGES_MAX; s = laneSpare(L)) shut(s[0], L);
    while (lanePages() > HELPER_PAGES_MAX - (L ? 0 : 1)) { const of = [...lanes.values()].filter((x) => laneSpare(x).length).sort((a, b) => b.pages.size - a.pages.size)[0]; if (!of) return; shut(laneSpare(of)[0], of); }
  };
  // A HELPER'S NEW TAB STAYS BEHIND THE MATE'S ON ITS SCREEN (2027-01-02): a new tab comes to the front there, over the page the Mate is on or
  // the person is typing in after taking over. Made behind it; a tab a site opens itself is put behind again.
  const behind = headed && !evalOn, idOfTab = async (p) => { const c = await ctx.newCDPSession(p); try { return (await c.send("Target.getTargetInfo")).targetInfo.targetId; } finally { c.detach().catch(() => {}); } };
  const lanePage = async () => {
    if (!behind) return ctx.newPage();
    try {
      const c = await ctx.newCDPSession(page); let id = ""; try { id = (await c.send("Target.createTarget", { url: "about:blank", background: true })).targetId; } finally { c.detach().catch(() => {}); }
      for (const end = Date.now() + 5000; Date.now() < end; await new Promise((ok) => setTimeout(ok, 30))) for (const p of ctx.pages()) if (!p.isClosed() && p.url() === "about:blank" && !laneOf(p) && (await within(idOfTab(p).catch(() => ""), 2000, "")) === id) return p;
    } catch { /* made in front, then */ }
    const p = await ctx.newPage(); front(); return p;
  };
  const front = () => { if (behind && !page.isClosed()) page.bringToFront().catch(() => {}); };
  const laneOpen = (k) => {
    laneRoom();
    const L = Object.assign(laneState(), { id: k, page: null, pages: new Set() });
    L.ready = lanePage().then((p) => { watch(p); L.page = p; L.pages.add(p); });
    L.ready.catch(() => {});
    lanes.set(k, L);
    return L;
  };
  const laneDrop = async (k) => { const L = lanes.get(k); lanes.delete(k); if (!L) return; gifEnd(L, true); await L.ready.catch(() => {}); for (const p of L.pages) await p.close().catch(() => {}); };
  const lanesClose = async () => { const n = lanes.size; for (const k of [...lanes.keys()]) await laneDrop(k); return { ok: true, closed: n }; };
  // A PAGE ASKS FOR THE OWNER'S SECURITY KEY (see keyPage): held for them (Gloopy's own page only; a newer ask takes the
  // place of an older one), answered with what their key signed or a refusal, or refused after KEY_WAIT_MS.
  const keyAsked = (p, frame, msg) => {
    const L = laneOf(p);
    if (!L) return { error: "NotAllowedError" };
    if (msg && msg.cancel === true) { if (L.key && L.key.frame === frame && L.key.doc === msg.doc) { L.key.done({ error: "AbortError" }); L.key = null; } return { ok: true }; }
    let origin = "", host = "";
    try { const u = new URL(frame.url()); origin = u.origin; host = u.hostname; } catch { /* no address */ }
    if (!keyOrigin(origin)) return { error: "NotAllowedError", message: "Only a secure site's page can ask for a security key." };
    if (L !== L0) { L.keyNote = siteOf(origin); return { error: "NotAllowedError", message: "A helper's tab can't use the owner's security key." }; }
    let request;
    try { request = keyRequestOf(msg && msg.request, host); } catch (e) { return { error: "SecurityError", message: String((e && e.message) || e) }; }
    if (L.key) L.key.done({ error: "NotAllowedError" });
    return new Promise((answer) => {
      const k = { page: p, frame, doc: String((msg && msg.doc) || ""), origin, site: siteOf(origin), request, at: Date.now() };
      k.done = (r) => { clearTimeout(k.timer); answer(r); };
      k.timer = setTimeout(() => { if (L.key === k) L.key = null; answer({ error: "NotAllowedError", message: "No one answered in time." }); }, KEY_WAIT_MS);
      k.timer.unref?.();
      L.key = k;
      wakeSoon();
    });
  };
  // THE OWNER'S ANSWER (the service's own): what their key signed (checked to be for this very request), or skip.
  const keyAnswer = async (x) => {
    const k = L0.key;
    if (!k) throw new Error("no page is waiting for a security key now");
    if (x.site && x.site !== k.site) throw new Error("the page waiting for a security key is on " + k.site + " now");
    // Still the same page (the one that asked has not gone on to another).
    if ((await k.frame.evaluate(() => window.__gfKeyDoc).catch(() => "")) !== k.doc) { L0.key = null; k.done({ error: "AbortError" }); throw new Error("the page that asked for the security key has gone on"); }
    if (x.skip === true) {
      L0.key = null;
      k.done({ error: "NotAllowedError", message: "The owner chose not to use their security key." });
      await settle(L0);
      return { skipped: true, title: await titleOf(page), url: page.url() };
    }
    const c = keyAnswerOf(x.credential, k);
    L0.key = null;
    k.done({ credential: c });
    await settle(L0);
    lastAct = { at: Date.now(), did: "Signed in to " + k.site + " with the owner's security key" };
    wakeSoon();
    return { ok: true, title: await titleOf(page), url: page.url() };
  };
  const keyNow = () => (L0.key ? { key: { site: L0.key.site, origin: L0.key.origin, request: L0.key.request } } : {});
  // The helpers' tabs, for the owner's live view: which there are, and where each is.
  const lanesNow = () => Promise.all([...lanes.values()].filter((L) => L.page && !L.page.isClosed()).map(async (L) => ({ id: L.id, url: L.page.url(), title: await titleOf(L.page) })));
  const dl = L0.dl;
  const sizeNow = () => {
    let n = 0;
    try { for (const f of readdirSync(dlDir)) { try { n += lstatSync(join(dlDir, f)).size; } catch { /* gone */ } } } catch { /* no folder */ }
    return n - [L0, ...lanes.values()].reduce((sum, L) => sum + L.dl.ready.reduce((k, r) => k + r.size, 0), 0);
  };
  const lastFile = new WeakMap(); // page → when it last gave a file
  const onDownload = (d) => {
    // (A link that opens a new tab only for a file: the tab stays blank, and Mate was left on it. It closes, and the page it came
    // from is Mate's again. 2026-12-26. Most often the file is told of on the page with the link, before the tab: see "popup".)
    const tab = d.page(), from = cameFrom.get(tab), dl = (laneOf(tab) || (from && laneOf(from)) || L0).dl;
    lastFile.set(tab, Date.now());
    if (from && !from.isClosed() && /^(?:about:blank)?$/.test(tab.url())) tab.close().catch(() => {});
    const name = fileNameOf(d.suggestedFilename());
    const job = (async () => {
      let over = false;
      const timer = setInterval(() => { if (!over && sizeNow() > DOWNLOAD_MAX) { over = true; d.cancel().catch(() => {}); } }, 250);
      try {
        const failure = await d.failure();
        if (over) { dl.notes.push(quote(name) + " was stopped: " + (dl.going.size > 1 ? "downloads are at most " + DOWNLOAD_MAX / 1048576 + " MB at once: download the files one at a time" : TOO_BIG)); return; }
        if (failure) { dl.notes.push(quote(name) + " did not download (" + String(failure).slice(0, 100) + ")"); return; }
        const path = await d.path();
        const size = (await stat(path)).size;
        if (size > DOWNLOAD_MAX) { dl.notes.push(quote(name) + " was not kept: " + TOO_BIG); await d.delete().catch(() => {}); return; }
        dl.ready.push({ name, size, path, d });
      } catch { dl.notes.push(quote(name) + " did not download"); } finally { clearInterval(timer); dl.going.delete(job); }
    })();
    dl.going.set(job, name);
  };
  // CODER'S BROWSER ONLY (GLOOPY_EVAL; Claude in Chrome's read_console_messages and read_network_requests, 2026-11-30): each
  // tab's console messages and network requests, the newest LOG_MAX of each, from Playwright's page events. And its window
  // size (resize_window): every tab, and each new one, at `viewNow` (Gloopy's stays VIEW).
  const LOG_MAX = 500;
  let viewNow = { ...VIEW };
  const logs = new WeakMap();
  const logOf = (p) => { let l = logs.get(p); if (!l) { l = { console: [], net: [] }; logs.set(p, l); } return l; };
  const logPush = (arr, x) => { arr.push(x); if (arr.length > LOG_MAX) arr.splice(0, arr.length - LOG_MAX); };
  const logWatch = (p) => {
    const l = logOf(p), reqs = new WeakMap();
    p.on("console", (m) => { let loc = {}; try { loc = m.location() || {}; } catch { loc = {}; } logPush(l.console, { type: m.type(), text: String(m.text()).slice(0, 2000), url: String(loc.url || "").slice(0, 300), line: Number(loc.lineNumber) || 0, at: Date.now() }); });
    p.on("pageerror", (e) => logPush(l.console, { type: "error", exception: true, text: ("Uncaught " + String((e && (e.stack || e.message)) || e)).slice(0, 2000), url: "", line: 0, at: Date.now() }));
    p.on("request", (r) => { const x = { method: r.method(), url: r.url().slice(0, 2000), type: r.resourceType(), status: null, at: Date.now() }; reqs.set(r, x); logPush(l.net, x); });
    p.on("response", (res) => { const x = reqs.get(res.request()); if (x) { x.status = res.status(); x.ms = Date.now() - x.at; } });
    p.on("requestfailed", (r) => { const x = reqs.get(r); if (x) { let f = null; try { f = r.failure(); } catch { f = null; } x.failed = String((f && f.errorText) || "failed").slice(0, 200); x.ms = Date.now() - x.at; } });
    if (viewNow.width !== VIEW.width || viewNow.height !== VIEW.height) p.setViewportSize(viewNow).catch(() => {});
  };
  // THE PAGE'S OWN TOOLS FOR AI AGENTS (2026-12-27; gloopy-sitetools.mjs): each tab's, from its first page. Never in Coder's browser.
  const siteTools = new WeakMap();
  const siteToolsOf = (p) => {
    if (!siteTools.has(p)) siteTools.set(p, ctx.newCDPSession(p).then(async (s) => {
      const heard = ["Page.frameNavigated", "WebMCP.toolsAdded", "WebMCP.toolsRemoved", "WebMCP.toolResponded"];
      const t = trackSiteTools({ send: (m, x) => s.send(m, x), on: (fn) => { for (const m of heard) s.on(m, (x) => fn(m, x)); } });
      if (await t.ready) return t;
      s.detach().catch(() => {});
      return null;
    }).catch(() => null));
    return within(siteTools.get(p), 2000, null);
  };
  const hostNow = (p) => { try { return new URL(p.url()).host; } catch { return ""; } };
  const watched = new WeakSet();
  const watch = (p) => {
    if (watched.has(p)) return;
    watched.add(p);
    if (evalOn) logWatch(p); else siteToolsOf(p);
    // Its brands, as a page reads them, said as ordinary Chrome's too (the user agent and the header are the context's).
    if (name) ctx.newCDPSession(p).then((s) => s.send("Emulation.setUserAgentOverride", { userAgent: name.userAgent, userAgentMetadata: name.metadata })).catch(() => {});
    p.on("dialog", (d) => {
      const type = d.type(), message = String(d.message()).replace(/\s+/g, " ").trim().slice(0, 300);
      const L = laneOf(p) || L0;
      const yes = type === "alert" || (["confirm", "beforeunload"].includes(type) && (L.armed || L.mine || (L === L0 && ownerHand)));
      L.dialogs.push({ type, message, yes });
      (yes ? d.accept() : d.dismiss()).catch(() => {});
    });
    p.on("download", onDownload);
    // A PAGE THAT CRASHED (2026-12-26; too much for its computer): nothing in that tab ever answers again, so it closes, and the next step says so.
    p.on("crash", () => { const L = laneOf(p); if (L && L.page === p) { L.crashed = true; renew(L).catch(() => {}); } });
    // A page waiting for the owner's security key that closed: nothing waits any more.
    p.on("close", () => {
      const L = laneOf(p);
      if (L && L.key && L.key.page === p) { L.key.done({ error: "AbortError" }); L.key = null; }
      // GLOOPY'S TAB CLOSED (a site's own tab that closed itself, or the owner's): it goes on in its newest other tab, or a
      // new blank one (found 2026-11-12: the view stayed on a closed tab's last picture).
      if (p === page) { const next = newestTab(p); if (next) page = next; else ctx.newPage().then((np) => { if (page === p || page.isClosed()) page = np; }).catch(() => {}); }
      // (A helper's too: a window that closed itself left the helper on it, and every step after failed. 2026-12-26.)
      else if (L && L !== L0 && L.page === p) {
        const open = [...L.pages].filter((x) => !x.isClosed()), from = cameFrom.get(p), next = open.includes(from) ? from : open.pop();
        if (next) L.page = next; else L.ready = lanePage().then((np) => { watch(np); L.page = np; L.pages.add(np); }).catch(() => {});
      }
    });
    // A PAGE ASKING FOR A FILE is always caught here (found 2026-11-10: one left to Chromium opens a box no one can see in
    // a headless browser, and blocks the next): the owner's own click gets a file prompt in their live view; Gloopy's
    // upload step gives its file; any other is said in the step's answer.
    p.on("filechooser", (fc) => { const L = laneOf(p) || L0; if (ownerHand && L === L0) chooser = { fc, at: Date.now(), multiple: fc.isMultiple() }; else if (L.mine) L.chooser = { fc, at: Date.now(), multiple: fc.isMultiple() }; else if (!L.uploading) L.fileAsked = true; });
    // A link that opens a new tab: that tab is its lane's page from then on (Gloopy's own, or a helper's).
    p.on("popup", (np) => { if (ctx.pages().length > SITE_TABS_MAX) { np.close().catch(() => {}); return; } cameFrom.set(np, p); if (!np.url() && Date.now() - (lastFile.get(p) || 0) < 1500) setTimeout(() => { if (!np.isClosed() && !np.url()) np.close().catch(() => {}); }, 200); watch(np); if (np.isClosed()) return; const L = laneOf(p); if (L) { L.page = np; if (L.pages) { L.pages.add(np); laneRoom(L); front(); } } });
    // WHETHER THE PAGE CAME FROM A PLAIN ADDRESS (a GET), for the owner's Reload: a page a form sent (an order's "thank
    // you") is never reloaded by sending the form again (found in the live test, 2026-11-10: Playwright's reload sends it
    // again without asking, where a browser asks "Confirm Form Resubmission"). Restored from history, it isn't known.
    p.on("request", (r) => { try { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) navAsked.set(p, { url: r.url(), get: r.method() === "GET" }); } catch { /* a request of no frame */ } });
    p.on("framenavigated", (f) => { if (f !== p.mainFrame()) return; const n = navAsked.get(p); plainPage.set(p, !!(n && n.get && n.url.split("#")[0] === f.url().split("#")[0])); navAsked.delete(p); });
  };
  const navAsked = new WeakMap(), plainPage = new WeakMap();
  // A PAGE THAT STOPS ANSWERING (2026-12-26): a script that never ends held up its step, and with it every step after, to other sites
  // too, for as long as the browser ran. Now a step ends in its time and says so, and opening an address leaves the stuck page.
  const answers = (p, ms = ALIVE_MS) => (p.isClosed() ? Promise.resolve(false) : within(p.evaluate("1").then(() => true, () => true), ms, false));
  const renew = async (L) => { const old = L.page, np = await (L === L0 ? ctx.newPage() : lanePage()); watch(np); L.page = np; if (L.pages) L.pages.add(np); await within(old.close().catch(() => {}), 2000); };
  const NO_END = Symbol("no end");
  const PAGELESS = ["stage", "state", "signOut", "collect", "closeLanes", "hand", "keyAnswer"], OWN_TABS = ["tab", "closetab", "newtab"];
  // THE OWNER'S STOP REACHES THE BROWSER TOO (2026-12-26): a page that was still loading had held up everything asked after it, so the chat
  // said "working" for as long as the page took. The step is named by its asker (`step`): its page stops loading, and one that only looks or
  // goes somewhere ends at once. One that presses or types ends by itself, so nothing of it is still to come once the browser goes on.
  const halted = new Set(), halts = new Map(), HALTED = "stopped by the owner";
  const halt = (step) => { if (halted.size > 200) halted.clear(); halted.add(step); const h = halts.get(step); if (h) h(); };
  const timed = async (L, x, fn) => {
    const step = typeof x.step === "string" ? x.step : "";
    if (step && halted.has(step)) throw new Error(HALTED);
    const own = x.action === "input" ? String(x.kind || "") : "", away = x.action === "open" || own === "open" || own === "reload" || (x.action === "cc" && x.op === "closeAll");
    if (PAGELESS.includes(x.action) || (x.action === "cc" && ["console", "network"].includes(x.op)) || OWN_TABS.includes(own)) { const r = await within(fn(), STEP_MS, NO_END); if (r === NO_END) throw new Error("that did not finish in time"); return r; }
    if (L.crashed) { L.crashed = false; if (!away) throw new Error(CRASHED); }
    if (!(await answers(L.page))) {
      if (!away) throw new Error(FROZEN);
      if (own === "reload") x = Object.assign(x, { kind: "open", url: L.page.url() });
      await renew(L);
    }
    let r, over = false, stop = null; const mine = L.run = { off: false };
    const ended = new Promise((_, no) => { stop = () => { mine.off = true; const p = L.page; if (x.action === "site_tool") siteToolsOf(p).then((t) => t && t.stop()); ctx.newCDPSession(p).then((s) => s.send("Page.stopLoading").finally(() => s.detach().catch(() => {}))).catch(() => {}); if (["open", "back", "look", "screenshot", "scroll", "hover"].includes(x.action)) no(new Error(HALTED)); }; });
    ended.catch(() => {}); if (step) halts.set(step, stop);
    // (Looked at while the step runs too: a page that has not answered for 10 seconds ends it, not the whole of its time.)
    const stuck = (async () => { for (;;) { await within(new Promise(() => {}), 2500); if (over) return NO_END; const p = L.page; if (!(await answers(p, 10_000)) && !over && p === L.page && !p.isClosed()) return NO_END; } })();
    try { r = await within(Promise.race(away ? [fn(), ended] : [fn(), stuck, ended]), STEP_MS, NO_END); } catch (e) { if (L.crashed) { L.crashed = false; throw new Error(CRASHED); } if (/Timeout \d+ms exceeded/.test(String((e && e.message) || e)) && !(await answers(L.page, 1500))) throw new Error(FROZEN); throw e; } finally { over = true; halts.delete(step); }
    if (r !== NO_END) return r;
    throw new Error((await answers(L.page, 1500)) ? "that step did not finish in time. The page still answers: look at it before you do the step again." : FROZEN);
  };
  ctx.pages().forEach(watch);
  // Every new tab is watched; one a link opened belongs to the lane it was opened from (see watch).
  ctx.on("page", (p) => watch(p));
  const settle = async (L = L0) => {
    if (L.slow) L.slow = false; // (waited for already)
    else await L.page.waitForLoadState("domcontentloaded", { timeout: 8000 }).catch(() => {});
    await L.page.waitForLoadState("networkidle", { timeout: 2500 }).catch(() => {});
    await L.page.waitForTimeout(SETTLE_MS);
  };
  // What is in the page's password fields and payment card fields now, in every frame (to blank it out of what is
  // reported), and the card numbers this browser typed (blanked wherever they show, for as long as it runs).
  const typedCards = new Set();
  // The codes the owner typed on the sign-in card (the audit, 2026-11-10): blanked as a card's few digits are, wherever a
  // field shows one again (a page that asks again with the code still in its box is a new page, not marked).
  const typedCodes = new Set();
  // PASSWORDS THIS SERVICE TYPED (the owner's, and ones made for a new account, 2026-11-12): blanked wherever they show,
  // even once a page's "show password" turns the field into plain text (at least 6 characters: shorter is ordinary text).
  const typedPasswords = new Set();
  const secrets = async (L = L0) => {
    const passwords = [...typedPasswords], cards = [...typedCards, ...typedCodes];
    let cardFields = 0;
    for (const f of L.page.frames()) {
      try {
        const v = await f.evaluate((sel) => ({ p: [...document.querySelectorAll("input[type=password]")].map((i) => i.value).filter(Boolean), c: [...document.querySelectorAll(sel)].map((i) => i.value).filter(Boolean), n: document.querySelectorAll(sel).length }), CARD_FIELDS);
        passwords.push(...v.p); cards.push(...v.c); cardFields += v.n;
      } catch { /* a frame that went away */ }
    }
    return { passwords, cards, typed: [...typedPasswords], cardFields };
  };
  // MASKED IN EACH SCREENSHOT THE AI GETS (the owner's live view shows the page as it is): the card fields of every frame,
  // and any text that shows what is in them (a card picture beside the fields; a number however it is spaced). And a
  // PASSWORD THIS SERVICE TYPED (found live, 2026-11-12: after the page's Show button, Gloopy read the owner's password
  // off its screenshot, though its outline had it blanked): the field it went into, and any text that repeats it.
  const cardMasks = (values, L = L0, typed = []) => {
    const nums = [], shorts = new Set();
    for (const v of new Set(values)) { const d = v.replace(/\D/g, ""); if (d.length >= 12) nums.push(new RegExp(d.split("").join("[\\s-]?"))); else if (v.trim()) shorts.add(v.trim()); }
    const out = [];
    for (const f of L.page.frames()) {
      if (f.isDetached()) continue;
      out.push(f.locator(CARD_FIELDS), f.locator("[data-gloopy-secret]"));
      for (const re of nums) out.push(f.getByText(re));
      for (const t of shorts) out.push(f.getByText(t, { exact: true }));
      for (const t of typed) out.push(f.getByText(t));
    }
    return out;
  };
  // What the page asked during a step, in words (the site's own words quoted: data, never instructions).
  const asked = (L = L0) => L.dialogs.splice(0).map((g) => {
    const m = g.message ? " " + quote(g.message, 200) : "";
    if (g.type === "alert") return "The page showed a message" + m + ", closed with OK.";
    if (g.type === "prompt") return "The page asked for text" + m + "; it was cancelled (you can't answer those: tell the owner if it matters).";
    if (g.type === "beforeunload") return g.yes ? "The page asked whether to leave it (changes may not be saved); it was left." : "The page asked whether to leave it (changes may not be saved); it stayed. To leave anyway, do the step again with confirm: true.";
    return g.yes ? "The page asked" + m + " and it was answered OK." : "The page asked" + m + " and it was answered Cancel, so that most likely did nothing. If the owner wants it done, do the same step again with confirm: true (it is checked first).";
  });
  const report = async (did, { picture = null, whole = false } = {}, L = L0) => {
    const page = L.page;
    const title = await titleOf(page);
    let outline = await page.locator("body").ariaSnapshot({ mode: "ai", timeout: 10000 }).catch((e) => "(the page's outline could not be read: " + plainError(e, {}) + ")");
    if (outline.length > 4000) outline = foldOptions(outline);
    if (outline.length > OUTLINE_MAX) { const boxed = await page.locator("body").ariaSnapshot({ mode: "ai", boxes: true, timeout: 10000 }).catch(() => ""), near = boxed ? outlineInView(foldOptions(boxed), { width: viewNow.width, height: viewNow.height }) : ""; if (near) outline = near; }
    if (!outline.trim()) outline = "(no words or controls on this page; the screenshot shows what there is)";
    const hide = await secrets(L);
    outline = redactCards(redactPasswords(outline, hide.passwords), hide.cards);
    let cut = "";
    if (outline.length > OUTLINE_MAX + 2000) { outline = outline.slice(0, OUTLINE_MAX); cut = "\n[the outline goes on past " + OUTLINE_MAX.toLocaleString("en-US") + " characters; the screenshot shows what is in view]"; }
    const shot = await page.screenshot({ type: "jpeg", quality: 55, timeout: 10000, mask: cardMasks(hide.cards, L, hide.typed), maskColor: "#9ca3af" }).catch(() => null);
    const questions = asked(L), said = [...L.notes.splice(0), ...questions.slice(0, 8), ...(questions.length > 8 ? ["The page asked or said " + (questions.length - 8) + " more things, answered the same way."] : [])].map((x) => "\n" + x).join("") + (L.fileAsked ? "\nThe page asked for a file: to give it one from your work folder, use upload (path, and ref: its file field or upload button)." : "")
      + (L.key ? "\nThe page asks for a security key, to sign in to " + L.key.site + ". It waits for the owner: their key is plugged into their own computer." : "")
      + (L.keyNote ? "\nThe page asked for a security key (" + L.keyNote + "): a helper can't use the owner's key. Say so in your answer, and Mate will do it." : "");
    L.fileAsked = false; L.keyNote = "";
    const offers = evalOn || L !== L0 ? null : await siteToolsOf(page), tools = offers ? siteToolsNote(offers.list(), hostNow(page), L.told, whole) : "";
    const gate = evalOn ? await gateOf(page) : "";
    // ITS OTHER TABS (live test, 2026-11-12: asked what was open, Gloopy saw only its own tab and said "one tab"): the
    // others the owner or a site opened, each by its title and address (open an address to go there).
    const others = L === L0 ? mainTabs().filter((p) => p !== page).slice(0, 8) : [];
    const tabsLine = others.length ? "\nYour other tabs (the owner can switch to one in the live view; open its address to go there yourself): " + (await Promise.all(others.map(async (p) => JSON.stringify((await titleOf(p)) || "(no title)") + " " + p.url().slice(0, 300)))).join("; ") : "";
    // Blanked in all of it, what was done too (a step's words name an element, never what is typed in it, but never trust that alone).
    const bare = redactCards(redactPasswords("Did: " + did + "\nPage: " + (title || "(no title)") + "\nAddress: " + page.url() + tabsLine + said + tools + (gate ? "\n" + gate : "") + "\n\n" + outline + cut, hide.passwords), hide.cards);
    // WHAT A BLANK MEANS (found live, 2026-11-12: with the password blanked and covered after the page's Show button,
    // Gloopy told the owner the box showed a password from earlier in the chat).
    const blanks = bare.includes(BLANKED) ? bare + "\n(" + BLANKED + " stands for a password, a code or a card number: it is hidden from you, even when the page shows it, and a grey box covers it in your screenshot. Never guess it; if the owner asks what it says, tell them it is hidden from you.)" : bare;
    // WHAT A GREY BOX IS (found live, 2026-11-12: at a checkout, Gloopy took the grey boxes over the card fields for
    // something in the way, "the card area is still covered", and gave up instead of asking for the card).
    const text = hide.cardFields ? blanks + "\n(The grey boxes in your screenshot are this page's card fields, hidden from you on purpose: nothing is in the way. To fill them, use pay: the owner types the card on its form, and it goes straight into them.)" : blanks;
    // SCREENSHOTS AS FILES (fix 1): the page as a PNG (in view, or the whole page), masked as the AI's own screenshot is.
    let file = null;
    if (picture) {
      const take = (o) => page.screenshot({ fullPage: !!picture.full, timeout: 20000, mask: cardMasks(hide.cards, L, hide.typed), maskColor: "#9ca3af", ...o });
      let buf = await take({ type: "png" }), type = "png";
      if (buf.length > SHOT_FILE_MAX) { buf = await take({ type: "jpeg", quality: 80 }); type = "jpeg"; }
      if (buf.length > SHOT_FILE_MAX) throw new Error("the whole page is too long for one screenshot: take one of what is in view (without full), scrolling between them");
      file = { type, data: buf.toString("base64") };
    }
    return { text, shot: shot ? shot.toString("base64") : "", ...(file ? { picture: file } : {}), ...(L === L0 && L.key ? { keyRequest: { site: L.key.site, origin: L.key.origin, request: L.key.request } } : {}) };
  };
  // DOWNLOADS HANDED OVER (fix 2): each one done, as base64 (then gone from here), and what to say about the others. A
  // step from a card (`keep`) hands over none: they wait for the next step (Coder's service asks at the next turn's start).
  const handOver = async (keep = false, L = L0) => {
    const dl = L.dl;
    const notes = dl.notes.splice(0);
    for (const name of dl.going.values()) notes.push(quote(name) + " is still downloading: it goes in your work folder when it is done (at your next step)");
    const downloads = [];
    if (keep) for (const r of dl.ready) notes.push(quote(r.name) + " was downloaded: it goes in your work folder at your next step");
    else {
      for (const r of dl.ready.splice(0)) {
        try { downloads.push({ name: r.name, size: r.size, data: (await readFile(r.path)).toString("base64") }); } catch { notes.push(quote(r.name) + " was downloaded but could not be read"); }
        await r.d.delete().catch(() => {});
      }
    }
    return { ...(downloads.length ? { downloads } : {}), ...(notes.length ? { downloadNotes: notes } : {}) };
  };
  // A FILE MADE READY TO UPLOAD (fix 3), by Coder's service: read by it from Gloopy's work folder (as `dev`, never
  // through a link), kept here (only this user's) for STAGED_MS, while a card waits and while the page may send it.
  const stage = async (x) => {
    const name = fileNameOf(x.name, "");
    if (!name || name !== String(x.name || "")) throw new Error("give the file's name");
    if (typeof x.data !== "string" || !/^[A-Za-z0-9+/]*=*$/.test(x.data)) throw new Error("give the file's data");
    const buf = Buffer.from(x.data, "base64");
    if (!buf.length) throw new Error("the file is empty");
    if (buf.length > upMax) throw new Error("the file is over " + upMax / 1048576 + " MB");
    await mkdir(upDir, { recursive: true, mode: 0o700 });
    await tidyUploads();
    const id = "u" + randomBytes(6).toString("hex");
    await mkdir(join(upDir, id), { mode: 0o700 });
    await writeFile(join(upDir, id, name), buf, { mode: 0o600, flag: "wx" });
    return { staged: id, name, size: buf.length };
  };
  const tidyUploads = async () => {
    for (const old of await readdir(upDir).catch(() => [])) {
      const st = await stat(join(upDir, old)).catch(() => null);
      if (!st || Date.now() - st.mtimeMs > STAGED_MS) await rm(join(upDir, old), { recursive: true, force: true }).catch(() => {});
    }
  };
  tidyUploads().catch(() => {});
  const stagedFile = async (id) => {
    const names = STAGED_RE.test(id) ? await readdir(join(upDir, id)).catch(() => []) : [];
    if (names.length !== 1) throw new Error("that file is no longer ready to upload (it waited over a day): upload it again (give its path)");
    return { path: join(upDir, id, names[0]), name: names[0] };
  };
  const target = (ref, L = L0) => L.page.locator("aria-ref=" + ref);
  // WHAT A FORM HOLDS NOW (the second docs check, 2026-11-10: dots' review "checks who will receive it and what the
  // message contains"; Grok Bot's card shows an action's inputs): the filled-in fields of the form the element is in (or
  // its dialog, or the nearest group of fields around it), for the check and the owner's card. Never a password or a
  // payment card field, nor one the service filled (a code); each value at most 300 characters, 15 fields in all. What is written in a
  // big box (a review, a comment, a message) comes whole, with its lines, up to 5,000: the card shows what will be posted. (2026-12-28.)
  const FORM_JS = (start, cardSel) => {
    const isField = (n) => (n instanceof HTMLInputElement && !/^(hidden|submit|button|reset|image|password)$/i.test(n.type)) || n instanceof HTMLTextAreaElement || n instanceof HTMLSelectElement || (n instanceof HTMLElement && n.isContentEditable && !(n.parentElement && n.parentElement.isContentEditable));
    const all = (box) => [...box.querySelectorAll("input, textarea, select, [contenteditable]")];
    const c = start instanceof HTMLLabelElement && start.control ? start.control : start;
    if (!c || !(c instanceof Element)) return [];
    let box = c.form || c.closest("form") || c.closest("[role=dialog], [aria-modal=true], dialog");
    for (let n = c.parentElement, i = 0; !box && n && n !== document.body && i < 8; n = n.parentElement, i++) { const f = all(n); if (f.some(isField) && f.length <= 40) box = n; }
    if (!box) return [];
    const out = [];
    let total = 0, bigs = 0;
    for (const f of all(box).filter(isField)) {
      if (out.length >= 15 || total > 1500) break;
      if (f.matches(cardSel) || f.closest("[data-gloopy-card]")) continue;
      const r = f.getBoundingClientRect();
      if (!r.width && !r.height && !(f instanceof HTMLInputElement && f.type === "file") && !(f instanceof HTMLSelectElement)) continue;
      // (`was`: what the page came with, where the person's page now holds something else: a card says "from … to …" by it. 2026-12-28.)
      // (`blank`: it was empty until Mate typed in it: a page that fills a field in by itself says so in no other way. 2026-12-28.)
      let value = "", was, blank = false;
      if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) { if (!f.checked && !(f.type === "checkbox" && f.defaultChecked)) continue; if (f.type === "checkbox" && f.checked !== f.defaultChecked) was = f.defaultChecked ? "On" : "Off"; value = f.checked ? "chosen" : ""; }
      else if (f instanceof HTMLInputElement && f.type === "file") value = [...(f.files || [])].map((x) => x.name).join(", ");
      else if (f instanceof HTMLSelectElement) { value = [...f.selectedOptions].map((o) => o.text).join(", "); const d = [...f.options].filter((o) => o.defaultSelected); if (d.length && !d.every((o) => o.selected)) was = d.map((o) => o.text).join(", "); }
      else if (!(f instanceof HTMLInputElement) && !(f instanceof HTMLTextAreaElement)) value = f.innerText;
      else { value = f.value; if (f.defaultValue && f.defaultValue !== f.value) was = f.defaultValue; else if (!f.defaultValue && f.value && f[Symbol.for("mate.was")] === "") blank = true; }
      const big = f instanceof HTMLTextAreaElement || !(f instanceof HTMLInputElement || f instanceof HTMLSelectElement), most = big && bigs < 10000 ? 5000 : 300;
      value = big ? String(value || "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim() : String(value || "").replace(/\s+/g, " ").trim();
      if (!value && was === undefined) continue;
      // A LABEL AROUND ITS FIELD (live test, 2026-11-13: a country list's label read "Country Australia Austria Belgium …",
      // all of its choices): the label's own words, never its field's.
      const own = (l) => { const k = l.cloneNode(true); k.querySelectorAll("select, input, textarea, button, datalist, [contenteditable]").forEach((n) => n.remove()); return k.textContent; };
      const labels = f.labels ? [...f.labels].map(own).join(" ").replace(/\s+/g, " ").trim() : "";
      const label = String(f.getAttribute("aria-label") || labels || f.getAttribute("placeholder") || f.getAttribute("name") || f.id || f.getAttribute("type") || "field").replace(/\s+/g, " ").trim().slice(0, 60);
      const v = value.slice(0, most) + (value.length > most ? "…" : "");
      const kind = f instanceof HTMLTextAreaElement ? "textarea" : f instanceof HTMLSelectElement ? "select" : f instanceof HTMLInputElement ? f.type : "editable";
      out.push({ label, value: v, kind, ...(was === undefined ? {} : { was: String(was).replace(/\s+/g, " ").trim().slice(0, 120) }), ...(blank ? { blank } : {}) });
      total += label.length + Math.min(v.length, 300); if (big) bigs += v.length;
    }
    return out;
  };
  const formOf = async (ref, L = L0) => {
    let raw = [];
    try { raw = await (ref ? target(ref, L) : L.page.locator(":focus").first()).evaluate(FORM_JS, CARD_FIELDS, { timeout: ref ? 5000 : 1000 }); } catch { raw = []; }
    if (!Array.isArray(raw) || !raw.length) return [];
    const hide = await secrets(L);
    return raw.map((f) => ({ label: redactCards(redactPasswords(String(f.label || ""), hide.passwords), hide.cards), value: redactCards(redactPasswords(String(f.value || ""), hide.passwords), hide.cards), ...(f.kind ? { kind: String(f.kind).slice(0, 20) } : {}), ...(typeof f.was === "string" ? { was: redactCards(redactPasswords(f.was, hide.passwords), hide.cards) } : {}), ...(f.blank === true ? { blank: true } : {}) }));
  };
  // GLOOPY'S LAST STEP, FOR THE OWNER'S LIVE VIEW (the second docs check: Grok Bot's preview shows "clicks, typing,
  // navigation"): what it did, and where on the page (the element's box, in the screenshot's pixels), for a while.
  let lastAct = null;
  // A PAGE ASKING THE OWNER FOR A FILE (their own click on a file field while they have control): kept for CHOOSER_MS.
  let chooser = null;
  // WHAT THE OWNER MARKED ON THE PAGE (dots' annotations: "Select the part of the page you want to discuss, add a comment,
  // and send it to your dot"): the words and controls inside a box of the page (the screenshot's pixels), never what is
  // in a password or card field. { url, title, text, items: [{ what, name }] }
  const area = async (x) => {
    const r = { x: Math.max(0, Math.round(Number(x.x) || 0)), y: Math.max(0, Math.round(Number(x.y) || 0)), w: Math.round(Number(x.w) || 0), h: Math.round(Number(x.h) || 0) };
    if (r.w < 4 || r.h < 4 || r.x >= VIEW.width || r.y >= VIEW.height) throw new Error("mark a part of the page");
    r.w = Math.min(r.w, VIEW.width - r.x); r.h = Math.min(r.h, VIEW.height - r.y);
    const got = await page.evaluate(([r, cardSel]) => {
      const items = [], texts = [];
      const hit = (b) => b.right > r.x && b.left < r.x + r.w && b.bottom > r.y && b.top < r.y + r.h;
      const centred = (b) => { const cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2; return b.width > 0 && b.height > 0 && cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h; };
      // Its links, buttons, fields, pictures and headings: those whose middle is in the box and shows there (found all, not
      // sampled: a small link between the points tried was missed).
      const seen = (n, b) => { const top = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return !!top && (top === n || n.contains(top) || top.contains(n)); };
      for (const n of document.querySelectorAll("a[href], button, [role=button], input:not([type=hidden]), textarea, select, img, h1, h2, h3, h4, h5, h6")) {
        if (items.length >= 20) break;
        const b = n.getBoundingClientRect();
        if (!centred(b) || !seen(n, b)) continue;
        const tag = n.tagName.toLowerCase();
        const what = tag === "a" ? "link" : tag === "button" || n.getAttribute("role") === "button" ? "button" : /^(input|textarea|select)$/.test(tag) ? "field" : tag === "img" ? "picture" : "heading";
        const secret = (n instanceof HTMLInputElement && n.type === "password") || (n.matches && n.matches(cardSel));
        const name = String(n.getAttribute("aria-label") || (n.labels && n.labels[0] && ((l) => { const k = l.cloneNode(true); k.querySelectorAll("select, input, textarea, button, datalist, [contenteditable]").forEach((x) => x.remove()); return k.textContent.trim(); })(n.labels[0])) || n.getAttribute("alt") || n.innerText || n.getAttribute("placeholder") || n.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 100);
        if (name) items.push({ what, name: secret ? name + " (its value is not shown)" : name });
      }
      // ITS WORDS: each piece of text whose line shows in the box, and is seen there (not under a pop-up). Never the whole
      // of an element that only reaches into it (live test, 2026-11-10: a paragraph flowing around a marked info box, its
      // box running under it, came whole).
      const range = document.createRange(), tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let len = 0;
      for (let t = tw.nextNode(), i = 0; t && i < 40000 && len < 1600; t = tw.nextNode(), i++) {
        const pe = t.parentElement, words = String(t.nodeValue || "").replace(/\s+/g, " ").trim();
        if (!words || !pe || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TEXTAREA)$/.test(pe.tagName) || !hit(pe.getBoundingClientRect())) continue;
        range.selectNodeContents(t);
        const line = [...range.getClientRects()].find(centred);
        if (!line) continue;
        const top = document.elementFromPoint((line.left + line.right) / 2, (line.top + line.bottom) / 2);
        if (!top || !(top === pe || pe.contains(top) || top.contains(pe))) continue;
        texts.push(words); len += words.length + 1;
      }
      // Pieces joined as they read ("Tomatoes, mozzarella", not "Tomatoes , mozzarella").
      return { text: texts.join(" ").replace(/ ([,.;:!?%)\]])/g, "$1").replace(/([(\[]) /g, "$1").slice(0, 1500), items };
    }, [r, CARD_FIELDS]);
    const hide = await secrets();
    const clean = (t) => redactCards(redactPasswords(String(t || ""), hide.passwords), hide.cards);
    return { url: page.url(), title: await titleOf(page), box: r, text: clean(got.text), items: got.items.map((it) => ({ what: it.what, name: clean(it.name) })) };
  };
  // TEACH A TASK (Grok Bot's "Teach a task": "demonstrate a browser workflow once and let the Bot turn it into a draft
  // skill"): while it is on, the owner's own steps are written down as they go (the element clicked, the field typed
  // into, the page), never a password or card details typed; at most TEACH_STEPS steps and TEACH_MS.
  let teach = null;
  const focusInfo = () => page.evaluate((cardSel) => { const n = document.activeElement; if (!n || n === document.body) return null; const labels = n.labels ? [...n.labels].map((l) => l.innerText).join(" ") : ""; return { name: String(n.getAttribute("aria-label") || labels || n.getAttribute("placeholder") || n.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 80), secret: (n instanceof HTMLInputElement && n.type === "password") || !!(n.matches && n.matches(cardSel)) || !!n.closest("[data-gloopy-card]") }; }, CARD_FIELDS).catch(() => null);
  const pointInfo = (x, y) => page.evaluate(([x, y]) => { let n = document.elementFromPoint(x, y); for (let i = 0; n && i < 4 && !/^(a|button|input|textarea|select|label|summary)$/i.test(n.tagName) && n.getAttribute("role") !== "button" && n.getAttribute("role") !== "link"; i++) n = n.parentElement; if (!n) return null; const tag = n.tagName.toLowerCase(); const labels = n.labels ? [...n.labels].map((l) => l.innerText).join(" ") : ""; return { name: String(n.getAttribute("aria-label") || labels || n.innerText || n.getAttribute("alt") || n.getAttribute("placeholder") || n.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 80), what: tag === "a" || n.getAttribute("role") === "link" ? "link" : tag === "button" || n.getAttribute("role") === "button" ? "button" : /^(input|textarea|select)$/.test(tag) ? "field" : "" }; }, [x, y]).catch(() => null);
  const teachWrite = async (i) => {
    if (!teach) return;
    if (teach.steps.length >= TEACH_STEPS || Date.now() - teach.at > TEACH_MS) { teach.full = true; return; }
    const prev = teach.steps[teach.steps.length - 1];
    let line = "";
    if (i.kind === "click") { const el = await pointInfo(i.x, i.y); line = "Clicked " + (el && el.name ? (el.what ? "the " + el.what + " " : "") + quote(el.name) : "at " + i.x + "," + i.y + " on the page"); }
    else if (i.kind === "type") {
      const f = await focusInfo();
      if (f && f.secret) { if (!(prev && prev.secret && prev.field === f.name)) teach.steps.push({ line: "Typed a password or card details" + (f.name ? " into " + quote(f.name) : "") + " (not kept)", secret: true, field: f.name, url: page.url() }); return; }
      const field = f ? f.name : "";
      if (prev && prev.typed !== undefined && prev.field === field && prev.url === page.url()) { prev.typed += i.text; prev.line = "Typed " + quote(prev.typed, 200) + (field ? " into " + quote(field) : ""); return; }
      teach.steps.push({ line: "Typed " + quote(i.text, 200) + (field ? " into " + quote(field) : ""), typed: i.text, field, url: page.url() });
      return;
    }
    else if (i.kind === "key") line = "Pressed " + i.key;
    else if (i.kind === "scroll") { const dir = i.dy > 0 ? "down" : "up"; if (prev && prev.scroll === dir) return; teach.steps.push({ line: "Scrolled " + dir, scroll: dir, url: page.url() }); return; }
    else if (i.kind === "back") line = "Went back";
    else if (i.kind === "forward") line = "Went forward";
    else if (i.kind === "reload") line = "Reloaded the page";
    else if (i.kind === "open") line = "Went to " + i.url;
    else if (i.kind === "file") line = "Gave the page a file (" + quote(i.name) + ")";
    else if (i.kind === "tab") { const p = mainTabs().find((q) => tabId(q) === i.id); line = "Switched to the tab " + quote(p ? await titleOf(p) || p.url() : "#" + i.id); }
    else if (i.kind === "closetab") line = "Closed a tab";
    else if (i.kind === "newtab") line = "Opened a new tab" + (i.url ? " at " + i.url : "");
    if (line) teach.steps.push({ line, url: page.url() });
  };
  const teachOnOff = async (x) => {
    if (x.on === true) { teach = { at: Date.now(), steps: [], start: { url: page.url(), title: await titleOf(page) } }; return { teaching: true }; }
    const t = teach;
    teach = null;
    if (!t) return { teaching: false, steps: [] };
    const hide = await secrets();
    const clean = (s) => redactCards(redactPasswords(s, hide.passwords), hide.cards);
    // The steps, with the page each one was on when it changed.
    const lines = [];
    let at = "";
    for (const st of t.steps) { if (st.url && st.url !== at) { at = st.url; lines.push("On " + at + ":"); } lines.push(clean(st.line)); }
    return { teaching: false, start: t.start, steps: lines.slice(0, TEACH_STEPS + 40), full: !!t.full };
  };
  // An element as a person would say it ("Go", "Search"), and what it is: for the words of what was done, and the check.
  // NEVER WHAT WAS TYPED IN A FIELD (found 2026-11-09: a password field's name was its value, so "Clicked" on it after a
  // sign-in said the password): a field is named by its label, placeholder or name. A label stands for its field (typing
  // into a label types into its field). `card`: which part of a payment card a field is for (number, cvc, exp, month,
  // year, name), or "".
  // A number no longer on the page fails at once (not after the 8 seconds a wait would take).
  const about = async (ref, L = L0) => { if (!(await target(ref, L).count().catch(() => 0))) throw new Error("no element for that number: " + ref); return aboutOf(ref, L); };
  // THE SITE OF AN ELEMENT, FROM THE BROWSER ITSELF (2026-11-12): its frame's address as the browser knows it, never what
  // the page says (a page's script can replace its own window.origin, and so make a box look like another site's). A
  // frame with no address of its own (about:blank, srcdoc) is its parent's, as browsers count it.
  const frameUrlOf = async (ref, L = L0) => {
    const h = await target(ref, L).elementHandle({ timeout: 8000 });
    try { let f = await h.ownerFrame(); while (f && /^about:/.test(f.url()) && f.parentFrame()) f = f.parentFrame(); return f ? f.url() : ""; }
    finally { await h.dispose().catch(() => {}); }
  };
  const aboutOf = async (ref, L = L0) => {
    const el = await aboutPage(ref, L);
    const at = await frameUrlOf(ref, L).catch(() => "");
    let origin = "";
    try { origin = new URL(at).origin; } catch { origin = ""; }
    // A secure page: https, or this computer's own address (as browsers count one).
    return { ...el, origin, secure: secureUrl(at) };
  };
  // (For the plain look when the check does not answer: the form's password boxes by their labels, and what its part of the page is called.)
  const AROUND_JS = (n) => {
    const c = n instanceof HTMLLabelElement && n.control ? n.control : n, dialog = "[role=dialog], [aria-modal=true], dialog";
    const f = c.form || c.closest("form, " + dialog), box = c.closest(dialog) || f, one = (x) => String(x || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const passwords = f ? [...f.querySelectorAll("input[type=password]")].slice(0, 5).map((p) => one(p.getAttribute("aria-label") || (p.labels && p.labels[0] && p.labels[0].textContent) || p.getAttribute("placeholder") || p.getAttribute("name") || p.id)) : [];
    const heading = box ? one(box.getAttribute("aria-label") || (box.querySelector("h1, h2, h3, legend, [role=heading]") || {}).textContent) : "";
    // (A button in a row or a box of its own, "Cancel order" beside order 4417: what that row says. 2026-12-28.)
    const row = c.closest("li, tr, article, section, [class*=order i], [class*=booking i], [class*=reservation i]"), near = row && row !== document.body && row.textContent.length < 3000 ? one(row.innerText) : "", nearHeading = near ? one((row.querySelector("h2, h3, h4, [role=heading]") || {}).textContent) || one((row.querySelector("img[alt]:not([alt=''])") || { getAttribute: () => "" }).getAttribute("alt")) || one(([...row.querySelectorAll("a[href]")].find((x) => x !== c && /[\p{L}]{3}/u.test(x.textContent)) || {}).textContent) : "";
    return { ...(passwords.length ? { passwords } : {}), ...(heading ? { heading } : {}), ...(near ? { near } : {}), ...(nearHeading ? { nearHeading } : {}) };
  };
  const aroundOf = async (ref, L = L0) => { try { return await (ref ? target(ref, L) : L.page.locator(":focus").first()).evaluate(AROUND_JS, null, { timeout: 1000 }); } catch { return {}; } };
  const ABOUT_JS = (n) => {
    const c = n instanceof HTMLLabelElement && n.control ? n.control : n;
    const field = (c instanceof HTMLInputElement && !/^(submit|button|reset|image)$/i.test(c.type)) || c instanceof HTMLTextAreaElement || c instanceof HTMLSelectElement;
    // (A label's own words, never the choices of the list inside it: "Chose “Portugal” in “Country”", not in "Country France Portugal …".)
    const own = (l) => { if (!l.querySelector("select, input, textarea, button")) return l.innerText; const k = l.cloneNode(true); k.querySelectorAll("select, input, textarea, button, datalist, script, style").forEach((x) => x.remove()); return k.textContent; };
    const labels = c.labels ? [...c.labels].map(own).join(" ") : "";
    // A checkbox or a choice with no label of its own: the words beside it ("<input type=checkbox> checkbox 1": the live
    // test, 2026-11-10, said "Clicked f10e11").
    const beside = () => { const w = (s) => (!s ? "" : s.nodeType === 3 ? s.textContent : s.nodeType === 1 && !/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(s.tagName) ? s.textContent : ""); return String(w(c.nextSibling) || w(c.previousSibling) || "").replace(/\s+/g, " ").trim().slice(0, 80); };
    // (A calendar's arrow or a cross with no words: its class says what it is, so no card asks about "e8". 2026-12-28.)
    const classWords = (el) => (String(el.getAttribute("class") || "").split(/\s+/).filter((x) => /^(?!css-|sc-)[a-z]{2,}(?:[-_]+[a-z]+)+$|^(?:close|next|prev|previous|menu|search)$/i.test(x)).pop() || "").replace(/[-_]+/g, " ").slice(0, 60);
    const name = n !== c ? own(n) : field ? c.getAttribute("aria-label") || c.getAttribute("title") || labels || c.getAttribute("placeholder") || (/^(checkbox|radio)$/i.test(c.type) ? beside() : "") || c.getAttribute("name") || ""
      : n.getAttribute("aria-label") || n.getAttribute("title") || n.innerText || n.value || n.getAttribute("placeholder") || n.getAttribute("name") || n.getAttribute("alt") || classWords(n);
    const ac = String(c.getAttribute("autocomplete") || "").toLowerCase().split(/\s+/);
    const attrs = [c.getAttribute("name"), c.id, c.getAttribute("data-fieldtype"), c.getAttribute("data-elements-stable-field-name")].join(" ").toLowerCase();
    const words = [c.getAttribute("aria-label"), c.getAttribute("placeholder"), labels].join(" ").toLowerCase();
    const all = attrs + " " + words;
    // (A list or box that is only called "Month" or "Year", in the form that has the card number: the card's own expiry, on many shops. 2026-12-28.)
    const byCard = (re) => !!c.form && !/birth|\bdob\b|born|issue|start|from/.test(all) && (re.test(words) || re.test(attrs)) && !!c.form.querySelector('input[autocomplete~="cc-number" i], input[name*="cardnumber" i], input[name*="card-number" i], input[name*="card_number" i], input[name*="ccnumber" i], input[id*="cardnumber" i], input[id*="card-number" i], input[id*="card_number" i]');
    const card = !field ? ""
      : ac.includes("cc-csc") || /cvc|cvv|\bcsc\b|securitycode|security_code|security-code|verification_value|encryptedsecuritycode/.test(attrs) || /\bcvc\b|\bcvv\b|\bcsc\b|card.?security|card.?verification/.test(words) ? "cvc"
      : ac.includes("cc-exp-month") || /exp\w*.?month|month.?exp/.test(all) || byCard(/(?:^|[\s_-])(?:month|mm)(?:$|[\s_-])/) && !/yy|year/.test(all) ? "month"
      : ac.includes("cc-exp-year") || /exp\w*.?year|year.?exp/.test(all) || byCard(/(?:^|[\s_-])(?:year|yy|yyyy)(?:$|[\s_-])/) && !/mm|month/.test(all) ? "year"
      : ac.includes("cc-exp") || /exp-?date|expiry|expiration|encryptedexpiry/.test(attrs) || /expir|mm\s*\/\s*yy/.test(words) ? "exp"
      : ac.includes("cc-name") || /cardholder|card.?holder|name.?on.?card|nameoncard/.test(all) ? "name"
      : ac.includes("cc-number") || /cardnumber|card.?number|ccnumber|cc-number|creditcard|encryptedcardnumber/.test(attrs) || /card number|credit or debit card|\b\d{4} \d{4} \d{4} \d{4}\b/.test(words) ? "number"
      : "";
    return {
      name: String(name).replace(/\s+/g, " ").trim().slice(0, 120),
      tag: c.tagName.toLowerCase(), type: String(c.getAttribute("type") || "").toLowerCase(), role: String(c.getAttribute("role") || ""),
      ...(c instanceof HTMLInputElement && c.type === "checkbox" ? { on: c.checked } : /^(?:switch|checkbox)$/.test(c.getAttribute("role") || "") && /^(?:true|false)$/.test(c.getAttribute("aria-checked") || "") ? { on: c.getAttribute("aria-checked") === "true" } : {}),
      password: c instanceof HTMLInputElement && c.type === "password", card, ...(c instanceof HTMLInputElement && c.maxLength > 0 ? { most: c.maxLength } : {}),
      form: !!(c.form || (c.closest && c.closest("form"))), formAction: String((c.form && c.form.action) || ""), href: String(n.href || ""),
    };
  };
  const aboutPage = (ref, L = L0) => target(ref, L).evaluate(ABOUT_JS, null, { timeout: 8000 });
  // (A password or a card is no more pressed in key by key than typed: what has the focus, in whichever frame. 2026-12-25.)
  const noSecretKeys = async (page) => {
    for (const f of page.frames()) {
      const el = await f.locator(":focus").first().evaluate(ABOUT_JS, null, { timeout: 500 }).catch(() => null);
      if (el && el.password) throw new Error(PASSWORD_REFUSED);
      if (el && ["number", "cvc", "exp"].includes(el.card)) throw new Error(CARD_REFUSED);
    }
  };
  const siteOf = (origin) => { try { const u = new URL(origin); return /^https?:$/.test(u.protocol) ? u.host : ""; } catch { return ""; } };
  const secureUrl = (u) => { try { const x = new URL(u); return x.protocol === "https:" || (x.protocol === "http:" && /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(x.hostname)); } catch { return false; } };
  const quote = (t, max = 60) => "“" + String(t).replace(/\s+/g, " ").trim().slice(0, max) + (String(t).length > max ? "…" : "") + "”";
  // One of the AI's steps, done on the page.
  const step = async (ask, el, file, L = L0) => {
    const page = L.page, target_ = (ref) => target(ref, L);
    if (ask.action === "open") {
      const t0 = Date.now(), run_ = L.run || {}, go = () => page.goto(ask.url, { waitUntil: "commit", timeout: 30000 });
      // (After a page that did not load, the browser's own error page may still be on its way in, and stopped this one. 2026-12-26.)
      const res = await go().catch(async (e) => { if (/is interrupted by another navigation to/.test(String((e && e.message) || e))) { await page.waitForTimeout(400); if (!run_.off) return go(); } throw e; });
      // (A part that never comes no longer hides the page that did: what is there is shown, and said to be still loading.)
      if (!(await page.waitForLoadState("domcontentloaded", { timeout: Math.max(1000, 20_000 - (Date.now() - t0)) }).then(() => true, () => false))) { L.slow = true; L.notes.push("The page is still loading: this is what has come so far."); }
      if (res && res.status() >= 400) L.notes.push("The site answered with an error: " + res.status() + (res.statusText() ? " " + String(res.statusText()).slice(0, 60) : "") + ".");
    }
    else if (ask.action === "click") await target_(ask.ref).click({ timeout: 8000 });
    // The mouse stays there, so the page's answer (its outline and picture) shows what the hover brought up.
    else if (ask.action === "hover") await target_(ask.ref).hover({ timeout: 8000 });
    else if (ask.action === "type") {
      if (el.password) throw new Error(PASSWORD_REFUSED);
      if (["number", "cvc", "exp"].includes(el.card)) throw new Error(CARD_REFUSED);
      if (FORMS[el.type] && ask.text.trim()) {
        const at = await target_(ask.ref).evaluate((n) => { const c = n instanceof HTMLLabelElement && n.control ? n.control : n, l = c.closest("[lang]"), by = String(c.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean).map((x) => (document.getElementById(x) || {}).textContent || ""); return { lang: (l && l.getAttribute("lang")) || "", hint: [...(c.labels || [])].map((x) => x.textContent).concat(by, c.getAttribute("placeholder") || "", c.getAttribute("aria-label") || "", c.getAttribute("title") || "").join(" ").slice(0, 500) }; }, null, { timeout: 2000 }).catch(() => ({}));
        const v = boxValue(el.type, ask.text, at); if (v.error) throw new Error(v.error);
        if (v.value !== ask.text) { L.notes.push("Typed as " + v.value + ": the form this box takes."); ask = { ...ask, text: v.value }; }
      }
      await target_(ask.ref).evaluate((n) => { const c = n instanceof HTMLLabelElement && n.control ? n.control : n, k = Symbol.for("mate.was"); if ("value" in c && !(k in c)) Object.defineProperty(c, k, { value: String(c.value) }); }, null, { timeout: 2000 }).catch(() => {});
      await target_(ask.ref).fill(ask.text, { timeout: 8000 });
      const got = await target_(ask.ref).evaluate((n) => { const c = n instanceof HTMLLabelElement && n.control ? n.control : n; return "value" in c ? String(c.value) : null; }, null, { timeout: 2000 }).catch(() => null);
      if (got !== null && got.length < ask.text.length && ask.text.startsWith(got)) L.notes.push(got ? "The field took only the first " + got.length.toLocaleString("en-US") + " of the " + ask.text.length.toLocaleString("en-US") + " characters: that is the most it holds." : "The field kept nothing of what was typed.");
      if (ask.submit) await target_(ask.ref).press("Enter", { timeout: 8000 });
    } else if (ask.action === "press") { if (/^(?:Shift\+)?(?:[A-Za-z0-9]|Space|Backspace|Delete)$/.test(ask.key)) await noSecretKeys(page); await page.keyboard.press(ask.key); }
    else if (ask.action === "select") {
      // (The choice by its words, however they are written, or by its value; one that isn't there is said at once, with what is. 2026-12-26:
      // it took 16 seconds, and then said the list might be hidden.)
      const c = await target_(ask.ref).evaluate((n, want) => {
        const s = n instanceof HTMLLabelElement && n.control ? n.control : n;
        if (!(s instanceof HTMLSelectElement)) return { not: true };
        const one = (x) => String(x || "").replace(/\s+/g, " ").trim(), o = [...s.options], w = one(want), off = (x) => x.disabled || (x.parentElement instanceof HTMLOptGroupElement && x.parentElement.disabled);
        const tests = [(x) => one(x.label) === w || one(x.text) === w, (x) => x.value === want, (x) => one(x.text).toLowerCase() === w.toLowerCase()];
        let hit = null; for (const t of tests) { const m = o.filter(t); hit = m.find((x) => !off(x)) || m[0] || null; if (hit) break; }
        return { at: hit ? hit.index : -1, off: !!hit && off(hit), many: s.multiple, on: [...s.selectedOptions].map((x) => x.index), there: o.filter((x) => !off(x)).slice(0, 25).map((x) => one(x.text).slice(0, 40)), more: Math.max(0, o.filter((x) => !off(x)).length - 25) };
      }, ask.option, { timeout: 8000 });
      if (c.not) throw new Error("that is not a list of the page's own kind: click it to open it, then click the choice");
      if (c.at < 0 || c.off) throw new Error((c.off ? "that choice is switched off on the page now" : "there is no such choice in that list") + ". It has: " + c.there.map((x) => quote(x)).join(", ") + (c.more ? " and " + c.more + " more" : ""));
      // (A list that takes several: added to the ones chosen, where it used to take their place.)
      await target_(ask.ref).selectOption((c.many ? [...new Set([...c.on, c.at])] : [c.at]).map((index) => ({ index })), { timeout: 8000 });
      if (c.many) { const now = await target_(ask.ref).evaluate((n) => [...(n instanceof HTMLLabelElement && n.control ? n.control : n).selectedOptions].map((x) => x.text), null, { timeout: 2000 }).catch(() => []); if (now.length) L.notes.push("This list takes several. Chosen now: " + now.slice(0, 25).map((x) => quote(x)).join(", ") + ". To have only one, click that one."); }
    }
    else if (ask.action === "scroll") {
      // (The wheel turns where the mouse is. Over a bar that doesn't scroll nothing moved, on every site whose page scrolls inside itself:
      // then in the middle of the page. And when nothing moved at all, it says so. 2026-12-26.)
      const at = async () => (await Promise.all(page.frames().slice(0, 30).map((f) => within(f.evaluate(() => { let n = Math.round(scrollY); for (const e of document.querySelectorAll("*")) if (e.scrollTop) n += Math.round(e.scrollTop); return n; }).catch(() => 0), 1500, 0)))).join();
      const dy = ask.direction === "up" ? -700 : 700, was = await at(), turn = async () => { await page.mouse.wheel(0, dy); for (let i = 0; i < 6; i++) { await page.waitForTimeout(80); if ((await at()) !== was) return true; } return false; };
      if (!(await turn())) { await page.mouse.move(viewNow.width / 2, viewNow.height / 2); if (!(await turn())) L.notes.push("Nothing scrolled: this is " + (ask.direction === "up" ? "the top" : "the end") + " of the page, or the page doesn't scroll."); }
    }
    else if (ask.action === "back") {
      const was = page.url(), from = cameFrom.get(page);
      if (!(await page.goBack({ waitUntil: "domcontentloaded", timeout: 20000 })) && page.url() === was) {
        // (The first page of a tab a link opened: back is the page with that link. 2026-12-26.)
        if (!from || from.isClosed() || (laneOf(from) || L0) !== L) throw new Error(NO_BACK);
        L.page = from; await page.close().catch(() => {}); L.notes.push("That page was in a tab of its own, which is closed now: this is the page it was opened from.");
      }
    }
    else if (ask.action === "upload") {
      // A page's file field takes the file at once; a button that opens a file chooser is clicked, and the chooser given it.
      L.uploading = true;
      try {
        if (el && el.tag === "input" && el.type === "file") await target_(ask.ref).setInputFiles(file.path, { timeout: 8000 });
        else {
          const asked = page.waitForEvent("filechooser", { timeout: 8000 });
          asked.catch(() => {});
          await target_(ask.ref).click({ timeout: 8000 });
          const fc = await asked.catch(() => null);
          if (!fc) throw new Error("that did not open a file chooser: give the page's file field or its upload button (look again)");
          await fc.setFiles(file.path);
        }
      } finally { L.uploading = false; }
      if (ask.submit_ref) await target_(ask.submit_ref).click({ timeout: 8000 });
      // Kept (STAGED_MS): the page reads the file only when it sends it (found 2026-11-10: gone at once, the form failed).
    }
    else if (ask.action === "site_tool") {
      const offers = L === L0 ? await siteToolsOf(page) : null, t = toolNamed(offers ? offers.list() : [], L.told, ask.tool, ask.pin || "");
      const hide = await secrets(L), bad = callTrouble(t, ask.input, { hidden: BLANKED, known: [...hide.passwords, ...hide.cards] }), host = hostNow(page);
      if (bad) throw new Error(bad);
      const r = siteToolSaid(await offers.call(t.pin, ask.input, SITE_TOOL_MS), ask.tool, host);
      L.notes.push(r.note);
      // (Done from the owner's card, whose answer Mate never sees: told with its next look.)
      if (ask.keep) L.later = "The step the owner allowed: " + r.did + ". " + r.note;
      return r.did;
    }
  };
  const run = async (ask, L = L0) => {
    const t0 = Date.now();
    const el = ask.ref ? await about(ask.ref, L) : null;
    // An element of no name is said by its kind, never by its number ("Clicked the checkbox", not "Clicked f10e11").
    const kind = (e) => (e.tag === "a" ? "the link" : e.tag === "button" || e.role === "button" || /^(submit|button|reset|image)$/.test(e.type) ? "the button" : e.type === "checkbox" ? "the checkbox" : e.type === "radio" ? "the choice" : e.tag === "select" ? "the list" : /^(input|textarea)$/.test(e.tag) ? "the field" : e.tag === "img" ? "the picture" : "");
    const it = el && el.name ? quote(el.name) : (el && (kind(el) || kindWords(el))) || "a part of the page";
    const file = ask.action === "upload" ? await stagedFile(ask.staged) : null;
    let did = { open: "Opened " + ask.url, look: "Looked at the page", click: "Clicked " + it, hover: "Hovered over " + it, type: "Typed " + quote(ask.text || "") + " into " + it, press: "Pressed " + ask.key, select: "Chose " + quote(ask.option || "") + " in " + it, scroll: "Scrolled " + ask.direction, back: "Went back", screenshot: "Took a screenshot of " + (ask.full ? "the whole page" : "what is in view"), upload: "Uploaded " + quote(file ? file.name : "") + " with " + it }[ask.action];
    if (ask.action === "upload" && ask.submit_ref) { const b = await about(ask.submit_ref, L); did += " and clicked " + (b && b.name ? quote(b.name) : "the button"); }
    L.dialogs = []; L.notes = [];
    if (L.later && !ask.keep) { L.notes.push(L.later); L.later = ""; }
    L.fileAsked = false;
    // Where the step acts, for the owner's live view (before it acts: a click may take the element away).
    const box = ask.ref && L === L0 ? await target(ask.ref, L).boundingBox({ timeout: 2000 }).catch(() => null) : null;
    // Armed through the step and the wait after it (a page may ask a moment after the click).
    L.armed = ask.confirm === true;
    // (A WINDOW THAT CLOSES ITSELF DURING THE STEP, 2026-12-26: a press that did its work was said to have failed, when the window was gone a
    // moment too soon. The step goes on from the page behind it.)
    const own = L.page, GONE = /has been closed|Target closed/, gone = async (e) => { if (!GONE.test(String((e && e.message) || e)) || L.crashed) return false; for (let i = 0; i < 20 && (L.page === own || L.page.isClosed()); i++) await new Promise((ok) => setTimeout(ok, 100)); return L.page !== own && !L.page.isClosed(); };
    try {
      try { did = (await step(ask, el, file, L)) || did; } catch (e) {
        // A file's own address (a PDF, an attachment): the browser downloads it instead of showing a page (found
        // 2026-11-10: the step failed with "Download is starting", though the file came).
        if (ask.action === "open" && /Download is starting/.test(String((e && e.message) || e))) did = "Opened " + ask.url + ": it is a file, so the browser downloaded it (the page is as it was)";
        // "Leave this page?" answered Cancel stops the page from going: that is the step's answer, not an error.
        else if (L.dialogs.some((g) => g.type === "beforeunload" && !g.yes)) did = "Stayed on the page (it asked whether to leave it)";
        else if (!(["click", "press", "type", "select"].includes(ask.action) && (await gone(e)))) throw e;
      }
      await settle(L).catch(async (e) => { if (!(await gone(e))) throw e; await settle(L); });
    } finally { L.armed = false; }
    if (L === L0 && ask.action !== "look" && ask.action !== "screenshot") {
      lastAct = { at: Date.now(), did, ...(box ? { box: { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } } : {}) };
      // The live view hears of the step at once, though the page may not have changed (a stream, live test 2026-11-10).
      wakeSoon();
    }
    // A download the step started: waited for a while (the step's answer comes within its time all the same).
    if (L.dl.going.size) await Promise.race([Promise.allSettled([...L.dl.going.keys()]), new Promise((ok) => setTimeout(ok, Math.max(0, Math.min(DOWNLOAD_WAIT_MS, 28_000 - (Date.now() - t0)))))]);
    const said = () => report(did, { picture: ask.action === "screenshot" ? { full: ask.full } : null, whole: ask.action === "open" || ask.action === "look" }, L), out = await said().catch(async (e) => { if (!(await gone(e))) throw e; return said(); });
    return { ...out, ...(await handOver(ask.keep === true, L)) };
  };
  // CODER'S javascript_tool (only with GLOOPY_EVAL, Coder's own browser): the code run in the page, its value as text.
  const evaluate = async (x, L = L0) => {
    if (!evalOn) throw new Error("javascript is not available in this browser");
    const code = String(x.code || "");
    if (!code.trim()) throw new Error("give the code to run");
    const result = await Promise.race([
      L.page.evaluate(async (c) => { const v = await (0, eval)(c); if (v === undefined) return "undefined"; if (typeof v === "string") return v; try { const j = JSON.stringify(v); return j === undefined ? String(v) : j; } catch { return String(v); } }, code.slice(0, 100_000)),
      new Promise((_, no) => setTimeout(() => no(new Error("the code ran for over 30 seconds")), 30_000)),
    ]);
    return { result: String(result), url: L.page.url(), title: await titleOf(L.page) };
  };
  // THE SERVICE'S OWN: what an element is (none: the one with the focus), and where the page is.
  // A SIGN-IN PAGE OR A CAPTCHA (Coder's browser, 2026-11-30; Claude in Chrome stops at these and asks the user): a password
  // field with sign-in words, or a known captcha's frame or box. The note tells Coder to ask the owner to take over.
  const gateOf = async (p) => {
    const g = await p.evaluate(() => {
      const text = String((document.body && document.body.innerText) || "").slice(0, 20000);
      const pw = [...document.querySelectorAll("input[type=password]")].some((i) => i.offsetParent !== null || i.getClientRects().length);
      const login = pw && (/\b(sign\s?in|log\s?in|login|password|sign\s?on)\b/i.test(text + " " + document.title) || /log-?in|sign-?in|auth|account/i.test(location.href));
      const re = /recaptcha|hcaptcha|challenges\.cloudflare\.com|turnstile|arkoselabs|funcaptcha|geetest|captcha/i;
      const captcha = [...document.querySelectorAll("iframe")].some((f) => re.test(String(f.src || "") + " " + String(f.title || ""))) || !!document.querySelector(".g-recaptcha, .h-captcha, .cf-turnstile, #cf-challenge-running, [data-sitekey], #captcha, .captcha") || /verify you are (a )?human|are you a robot|i'm not a robot/i.test(text);
      return { login, captcha };
    }).catch(() => ({ login: false, captcha: false }));
    if (g.captcha) return CAPTCHA_NOTE;
    if (g.login) return LOGIN_NOTE;
    return "";
  };
  // CODER'S CLAUDE-IN-CHROME STEPS (GLOOPY_EVAL only, 2026-11-30): { action: "cc", op, ... } in a tab (lane).
  const MOD = { ctrl: "Control", control: "Control", shift: "Shift", alt: "Alt", option: "Alt", cmd: "Meta", meta: "Meta", command: "Meta", super: "Meta", win: "Meta", windows: "Meta" };
  const modsOf = (raw) => [...new Set(String(raw || "").split(/[+\s]+/).filter(Boolean).map((m) => MOD[m.toLowerCase()]).filter(Boolean))];
  const pt = (v, what) => {
    if (!Array.isArray(v) || v.length !== 2 || !v.every((n) => Number.isFinite(Number(n)))) throw new Error("give " + what + ": [x, y] in the screenshot's pixels");
    const x = Math.round(Number(v[0])), y = Math.round(Number(v[1]));
    if (x < 0 || y < 0 || x >= viewNow.width || y >= viewNow.height) throw new Error(what + " [" + x + ", " + y + "] is outside the page (" + viewNow.width + "×" + viewNow.height + ")");
    return { x, y };
  };
  const pageText = async (L) => {
    const r = await L.page.evaluate(() => {
      const main = document.querySelector("main, article, [role=main]") || document.body;
      return { text: String((main && main.innerText) || "").replace(/\n{3,}/g, "\n\n").trim(), whole: main === document.body };
    }).catch(() => ({ text: "", whole: true }));
    const hide = await secrets(L);
    return { text: redactCards(redactPasswords(r.text, hide.passwords), hide.cards), whole: r.whole, title: await titleOf(L.page), url: L.page.url() };
  };
  const ccAct = async (L, did, fn) => {
    L.dialogs = []; L.fileAsked = false;
    L.armed = false;
    await fn(L.page);
    await settle(L);
    return report(did, {}, L);
  };
  const ccLog = (list, x, keep) => {
    const limit = Math.max(1, Math.min(LOG_MAX, Number(x.limit) || 100));
    const all = list.filter(keep);
    const out = all.slice(-limit);
    if (x.clear === true) list.splice(0);
    return { items: out, total: all.length };
  };
  const ccPattern = (raw) => { if (!raw) return null; try { return new RegExp(String(raw).slice(0, 500), "i"); } catch { throw new Error("that pattern is not a valid regular expression"); } };
  // CODER'S GIF RECORDING (Claude in Chrome's gif_creator, 2026-11-30): per tab, PNG frames kept here (coder-gif.mjs caps
  // them), one after each of Coder's steps (gifFrame) and one a GIF_TICK_MS while the page changes; made into a GIF on export.
  const gifShot = async (L) => { const hide = await secrets(L); return L.page.screenshot({ type: "png", timeout: 10000, mask: cardMasks(hide.cards, L, hide.typed), maskColor: "#9ca3af" }); };
  const gifTake = async (L, meta = {}) => {
    const g = L.gif;
    if (!g || !g.on || g.taking) return false;
    g.taking = true;
    try { const png = await gifShot(L).catch(() => null); return png && g === L.gif && g.on ? addFrame(g, { png, at: Date.now(), ...meta }) : false; } finally { g.taking = false; }
  };
  function gifEnd(L, forget = false) { const g = L && L.gif; if (g) { clearInterval(g.timer); g.on = false; } if (forget && L) L.gif = null; }
  const gifWait = async (L) => { for (let i = 0; i < 40 && L.gif && L.gif.taking; i++) await new Promise((ok) => setTimeout(ok, 50)); };
  const gifSays = (L) => { const g = L.gif; return { recording: !!(g && g.on), frames: g ? g.frames.length : 0, dropped: g ? g.dropped : 0 }; };
  const gif = async (op, x, L) => {
    if (op === "gifStart") {
      if (L.gif && L.gif.on) return { ...gifSays(L), already: true };
      gifEnd(L, true);
      const g = L.gif = { on: true, frames: [], bytes: 0, dropped: 0, taking: false, timer: null };
      await gifTake(L, { action: true, label: "Recording started" });
      g.timer = setInterval(() => { gifTake(L).catch(() => {}); }, GIF_TICK_MS);
      if (g.timer.unref) g.timer.unref();
      return gifSays(L);
    }
    if (op === "gifPoint") { const b = await target(needRef(x), L).boundingBox({ timeout: 1500 }).catch(() => null); const el = await about(needRef(x), L).catch(() => null); return { ...(b ? { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) } : {}), ...(el && el.name ? { name: String(el.name).slice(0, 60) } : {}) }; }
    if (op === "gifFrame") {
      if (!L.gif || !L.gif.on) return gifSays(L);
      await gifWait(L);
      const c = x.click && Number.isFinite(Number(x.click.x)) && Number.isFinite(Number(x.click.y)) ? { x: Number(x.click.x), y: Number(x.click.y) } : null;
      const dg = x.drag && ["x0", "y0", "x", "y"].every((k) => Number.isFinite(Number(x.drag[k]))) ? { x0: Number(x.drag.x0), y0: Number(x.drag.y0), x: Number(x.drag.x), y: Number(x.drag.y) } : null;
      await gifTake(L, { action: true, label: String(x.label || "").slice(0, 200), ...(c ? { click: c } : {}), ...(dg ? { drag: dg } : {}) });
      return gifSays(L);
    }
    if (op === "gifStop") {
      if (L.gif && L.gif.on) { await gifWait(L); await gifTake(L, { action: true, label: "Recording stopped" }); }
      gifEnd(L);
      return gifSays(L);
    }
    if (op === "gifClear") { const n = L.gif ? L.gif.frames.length : 0; gifEnd(L, true); return { cleared: n }; }
    if (op === "gifStatus") return gifSays(L);
    if (op === "gifExport") {
      const g = L.gif;
      if (!g || !g.frames.length) throw new Error("there is no recording in this tab: start_recording first, then use the browser");
      await gifWait(L);
      const o = x.options && typeof x.options === "object" ? x.options : {};
      const r = buildGif(g.frames, { showClickIndicators: o.showClickIndicators, showActionLabels: o.showActionLabels, showProgressBar: o.showProgressBar, maxWidth: x.maxWidth, maxHeight: x.maxHeight, maxBytes: x.maxBytes });
      return { data: r.gif.toString("base64"), bytes: r.gif.length, frames: r.frames, width: r.width, height: r.height, dropped: g.dropped + r.dropped, recording: g.on };
    }
    return null;
  };
  const cc = async (x, L = L0) => {
    const op = String(x.op || "");
    // (The page's words are for Mate's browser too: a checkout's total is read from them. It was refused there, and so was every order. 2026-12-25.)
    if (!evalOn && !["words", "photos"].includes(op)) throw new Error("that is not available in this browser");
    const p = L.page;
    if (op.startsWith("gif")) { const r = await gif(op, x, L); if (r) return r; }
    if (op === "console") {
      const re = ccPattern(x.pattern);
      return ccLog(logOf(p).console, x, (m) => (!x.onlyErrors || m.type === "error" || m.exception) && (!re || re.test(m.text)));
    }
    if (op === "network") {
      const re = ccPattern(x.urlPattern);
      return ccLog(logOf(p).net, x, (r) => !re || re.test(r.url));
    }
    if (op === "text") return pageText(L);
    // (THE WHOLE PAGE'S WORDS, its frames' too, for a checkout's total: gloopy-buying.mjs. No outline, so the numbers Mate has stay good.)
    if (op === "words") {
      const parts = await Promise.all(L.page.frames().slice(0, 30).map((f) => f.evaluate(() => String((document.body && document.body.innerText) || "").slice(0, 60000)).catch(() => ""))), hide = await secrets(L);
      return { words: redactCards(redactPasswords(parts.join("\n\n").slice(0, 200_000), hide.passwords), hide.cards) };
    }
    // (The page's own pictures of what it shows, for the order's card and the results: gloopy-shop.mjs photoFor.)
    if (op === "photos") return { photos: await L.page.evaluate(PHOTOS_JS).catch(() => "") };
    // (Coder's browser safety, coder-browser-safety.mjs, 2026-11-30: what an element is, for the high-risk check, and the
    // page's hidden text, for the prompt-injection check.)
    if (op === "elInfo") {
      const info = (n) => { if (!n || n === document.body || n === document.documentElement) return null; const b = n.closest("button, a, input, select, textarea, [role=button], [role=link], label") || n; const lab = b.id ? document.querySelector("label[for=\"" + CSS.escape(b.id) + "\"]") : null; return { name: String(b.getAttribute("aria-label") || b.innerText || b.value || b.getAttribute("title") || b.getAttribute("alt") || "").replace(/\s+/g, " ").trim().slice(0, 160), label: lab ? lab.innerText.trim().slice(0, 120) : "", tag: b.tagName.toLowerCase(), type: String(b.getAttribute("type") || "").toLowerCase(), autocomplete: String(b.getAttribute("autocomplete") || "").toLowerCase(), inputName: String(b.getAttribute("name") || ""), id: String(b.id || ""), placeholder: String(b.getAttribute("placeholder") || ""), href: String(b.href || ""), download: b.hasAttribute("download"), password: b instanceof HTMLInputElement && b.type === "password", form: !!(b.form || b.closest("form")) }; };
      if (x.ref) return await target(needRef(x), L).evaluate(info, undefined, { timeout: 8000 }).catch(() => null);
      const where = Array.isArray(x.coordinate) ? (() => { const at = pt(x.coordinate, "coordinate"); return "document.elementFromPoint(" + Number(at.x) + ", " + Number(at.y) + ")"; })() : "document.activeElement";
      return await p.evaluate("(" + info.toString() + ")(" + where + ")").catch(() => null);
    }
    if (op === "hidden") {
      return { hidden: await p.evaluate(() => {
        const out = [];
        const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ""); if (!m) return null; const v = m[1].split(",").map((x) => parseFloat(x)); return v.length > 3 && v[3] === 0 ? null : v.slice(0, 3); };
        const bgOf = (n) => { for (let e = n; e && e.nodeType === 1; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c) return c; } return [255, 255, 255]; };
        for (const n of document.querySelectorAll("body *")) {
          if (out.length >= 20) break;
          if (["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "SVG", "PATH"].includes(n.tagName.toUpperCase())) continue;
          const own = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(" ").replace(/\s+/g, " ").trim();
          if (own.length < 12) continue;
          const st = getComputedStyle(n), r = n.getBoundingClientRect();
          const fg = rgb(st.color), bg = bgOf(n);
          const same = fg && bg && Math.abs(fg[0] - bg[0]) + Math.abs(fg[1] - bg[1]) + Math.abs(fg[2] - bg[2]) < 30;
          const hid = st.display === "none" || st.visibility === "hidden" || parseFloat(st.opacity) === 0 || parseFloat(st.fontSize) < 2 || r.width < 2 || r.height < 2 || r.right < -100 || r.bottom < -100 || n.closest("[aria-hidden=true], [hidden]") || same || /clip: rect\(0/.test(n.getAttribute("style") || "");
          if (hid) out.push(own.slice(0, 400));
        }
        return out;
      }).catch(() => []) };
    }
    if (op === "mouse") {
      const button = x.button === "right" ? "right" : "left", clickCount = Math.max(1, Math.min(3, Number(x.clicks) || 1)), modifiers = modsOf(x.modifiers);
      const name = (clickCount === 3 ? "Triple-clicked" : clickCount === 2 ? "Double-clicked" : button === "right" ? "Right-clicked" : "Clicked") + (modifiers.length ? " with " + modifiers.join("+") : "");
      if (x.ref) { const ref = needRef(x); const el = await about(ref, L); return ccAct(L, name + " " + (el.name ? quote(el.name) : ref), () => target(ref, L).click({ button, clickCount, modifiers, timeout: 8000 })); }
      const at = pt(x.coordinate, "coordinate");
      return ccAct(L, name + " at [" + at.x + ", " + at.y + "]", async (pg) => {
        for (const m of modifiers) await pg.keyboard.down(m);
        try { await pg.mouse.click(at.x, at.y, { button, clickCount }); } finally { for (const m of modifiers.reverse()) await pg.keyboard.up(m); }
      });
    }
    if (op === "typeHere") {
      const t = String(x.text ?? "");
      if (!t) throw new Error("give text: what to type");
      const f = await p.evaluate((sel) => { const n = document.activeElement; return { password: !!(n && n instanceof HTMLInputElement && n.type === "password"), card: !!(n && n.matches && n.matches(sel)) }; }, CARD_FIELDS).catch(() => ({ password: false, card: false }));
      if (f.password) throw new Error(PASSWORD_REFUSED);
      if (f.card) throw new Error(CARD_REFUSED);
      return ccAct(L, "Typed " + quote(t) + " where the focus is", (pg) => pg.keyboard.type(t.slice(0, 5000)));
    }
    if (op === "move") { const at = pt(x.coordinate, "coordinate"); return ccAct(L, "Hovered at [" + at.x + ", " + at.y + "]", (pg) => pg.mouse.move(at.x, at.y)); }
    if (op === "drag") {
      const a = pt(x.start_coordinate, "start_coordinate"), b = pt(x.coordinate, "coordinate");
      return ccAct(L, "Dragged from [" + a.x + ", " + a.y + "] to [" + b.x + ", " + b.y + "]", async (pg) => { await pg.mouse.move(a.x, a.y); await pg.mouse.down(); await pg.mouse.move(b.x, b.y, { steps: 12 }); await pg.mouse.up(); });
    }
    if (op === "scroll") {
      const dir = ["up", "down", "left", "right"].includes(x.direction) ? x.direction : "down";
      const n = Math.max(1, Math.min(30, Math.round(Number(x.amount) || 3)));
      const at = x.coordinate ? pt(x.coordinate, "coordinate") : { x: Math.floor(viewNow.width / 2), y: Math.floor(viewNow.height / 2) };
      const d = 100 * n;
      return ccAct(L, "Scrolled " + dir + " " + n + (n === 1 ? " tick" : " ticks") + " at [" + at.x + ", " + at.y + "]", async (pg) => { await pg.mouse.move(at.x, at.y); await pg.mouse.wheel(dir === "left" ? -d : dir === "right" ? d : 0, dir === "up" ? -d : dir === "down" ? d : 0); });
    }
    if (op === "scrollTo") { const ref = needRef(x); const el = await about(ref, L); return ccAct(L, "Scrolled to " + (el.name ? quote(el.name) : ref), () => target(ref, L).scrollIntoViewIfNeeded({ timeout: 8000 })); }
    if (op === "forward") return ccAct(L, "Went forward", (pg) => pg.goForward({ waitUntil: "domcontentloaded", timeout: 20000 }));
    if (op === "zoom") {
      const r = x.region;
      if (!Array.isArray(r) || r.length !== 4 || !r.every((n) => Number.isFinite(Number(n)))) throw new Error("give region: [x0, y0, x1, y1] in the screenshot's pixels");
      const [x0, y0, x1, y1] = r.map((n) => Math.round(Number(n)));
      const cx = Math.max(0, Math.min(x0, x1)), cy = Math.max(0, Math.min(y0, y1)), cw = Math.min(viewNow.width, Math.max(x0, x1)) - cx, ch = Math.min(viewNow.height, Math.max(y0, y1)) - cy;
      if (cw < 1 || ch < 1) throw new Error("that region is empty or outside the page");
      const hide = await secrets(L);
      const buf = await p.screenshot({ type: "png", clip: { x: cx, y: cy, width: cw, height: ch }, timeout: 10000, mask: cardMasks(hide.cards, L, hide.typed), maskColor: "#9ca3af" });
      return { picture: { type: "png", data: buf.toString("base64") }, region: [cx, cy, cx + cw, cy + ch] };
    }
    if (op === "resize") {
      const w = Math.round(Number(x.width)), h = Math.round(Number(x.height));
      if (!(w >= VIEW_MIN.width && w <= VIEW_MAX.width && h >= VIEW_MIN.height && h <= VIEW_MAX.height)) throw new Error("width is " + VIEW_MIN.width + " to " + VIEW_MAX.width + " and height " + VIEW_MIN.height + " to " + VIEW_MAX.height);
      viewNow = { width: w, height: h };
      for (const q of ctx.pages()) await q.setViewportSize(viewNow).catch(() => {});
      return { ok: true, width: w, height: h };
    }
    if (op === "upload") return run(checkAsk({ action: "upload", ref: x.ref, staged: x.staged }), L);
    if (op === "drop") {
      const id = String(x.staged || "");
      if (!STAGED_RE.test(id)) throw new Error("give the file to drop");
      const f = await stagedFile(id);
      const data = (await readFile(f.path)).toString("base64");
      const at = x.ref ? null : pt(x.coordinate, "coordinate");
      const handle = x.ref ? await target(needRef(x), L).elementHandle({ timeout: 8000 }) : await p.evaluateHandle(({ x: px, y: py }) => document.elementFromPoint(px, py), at);
      return ccAct(L, "Dropped " + quote(f.name) + " on " + (x.ref ? x.ref : "[" + at.x + ", " + at.y + "]"), () => p.evaluate(({ el, name, data, type }) => {
        if (!el) throw new Error("nothing is there to drop on");
        const bin = atob(data), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const dt = new DataTransfer();
        dt.items.add(new File([u], name, { type }));
        for (const t of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(t, { bubbles: true, cancelable: true, dataTransfer: dt }));
      }, { el: handle, name: f.name, data, type: /\.png$/i.test(f.name) ? "image/png" : /\.jpe?g$/i.test(f.name) ? "image/jpeg" : "application/octet-stream" }));
    }
    if (op === "closeAll") {
      gifEnd(L0, true);
      const n = lanes.size;
      await lanesClose();
      for (const q of mainTabs()) if (q !== page) await q.close().catch(() => {});
      await page.goto("about:blank").catch(() => {});
      logs.delete(page);
      viewNow = { ...VIEW };
      for (const q of ctx.pages()) await q.setViewportSize(viewNow).catch(() => {});
      return { ok: true, closed: n };
    }
    throw new Error("no such step: " + op);
  };
  const describe = async (x, L = L0) => {
    const page = L.page;
    // (One of the page's own tools, as it was last shown.)
    if (String(x.ref || "").startsWith(TOOL_REF)) { const offers = L === L0 ? await siteToolsOf(page) : null, t = toolNamed(offers ? offers.list() : [], L.told, String(x.ref).slice(TOOL_REF.length)); return toolAbout({ url: page.url(), title: await titleOf(page), host: hostNow(page) }, t); }
    const ref = x.ref ? needRef(x) : "";
    const el = ref ? await about(ref, L) : await page.evaluate(() => { const n = document.activeElement; return n && n !== document.body ? { name: String(n.getAttribute("aria-label") || n.innerText || n.getAttribute("name") || "").replace(/\s+/g, " ").trim().slice(0, 120), tag: n.tagName.toLowerCase(), type: String(n.getAttribute("type") || "").toLowerCase(), role: String(n.getAttribute("role") || ""), password: n instanceof HTMLInputElement && n.type === "password", form: !!(n.form || n.closest("form")), formAction: String((n.form && n.form.action) || ""), href: String(n.href || "") } : null; });
    let host = "";
    try { host = new URL(page.url()).host; } catch { host = ""; }
    // host: the page's; frameHost: the site of the element itself ("" for none: a frame with no web address of its own).
    const fields = el && (el.form || ref) ? await formOf(ref, L) : [];
    return { element: el && { ...el, ...(await aroundOf(ref, L)) }, url: page.url(), host, frameHost: el && ref ? siteOf(el.origin) : host, title: await titleOf(page), ...(fields.length ? { fields } : {}) };
  };
  // THE SIGN-IN FORM FOUND AGAIN (found live, 2026-11-12: a saved login that didn't work made the site load its form
  // again, so the card the owner was then shown had nowhere to type: "the password field moved"; it asked them again and
  // again): on the site's own frames, its one password field showing (never a guess between two), the username field
  // before it in its form, and the form's button. Marked, for this service's own locators.
  const signinAgain = async (site) => {
    if (!site) return null;
    const found = [];
    for (const f of page.frames()) {
      if (f.isDetached()) continue;
      let at = "";
      try { at = siteOf(new URL(f.url()).origin); } catch { at = ""; }
      if (at !== site) continue;
      const n = await f.evaluate(() => {
        for (const el of document.querySelectorAll("[data-gloopy-signin]")) el.removeAttribute("data-gloopy-signin");
        const shown = (el) => !!(el.offsetParent || el.getClientRects().length) && getComputedStyle(el).visibility !== "hidden";
        const pw = [...document.querySelectorAll("input[type=password]")].filter(shown);
        if (pw.length !== 1) return pw.length;
        const p = pw[0], box = p.form || p.closest("form");
        const ins = [...(box || document).querySelectorAll("input")].filter(shown);
        const u = ins.slice(0, ins.indexOf(p)).filter((i) => /^(text|email|tel|)$/i.test(i.getAttribute("type") || "")).pop();
        const b = box ? [...box.querySelectorAll("button, input[type=submit], input[type=image]")].filter(shown).find((el) => el.tagName === "INPUT" || !/^(button|reset)$/i.test(el.getAttribute("type") || "")) : null;
        p.setAttribute("data-gloopy-signin", "password");
        if (u) u.setAttribute("data-gloopy-signin", "username");
        if (b) b.setAttribute("data-gloopy-signin", "submit");
        return 1;
      }).catch(() => 0);
      if (n) found.push({ f, n });
    }
    if (found.length !== 1 || found[0].n !== 1) return null;
    const f = found[0].f, mark = (k) => f.locator('[data-gloopy-signin="' + k + '"]');
    return { url: f.url(), pass: mark("password"), user: (await mark("username").count()) ? mark("username") : null, submit: (await mark("submit").count()) ? mark("submit") : null };
  };
  // THE OWNER'S SIGN-IN, from the private form: typed into the page here, then sent; never reported back.
  const fill = async (x) => {
    const passRef = needRef(x, "passRef"), userRef = x.userRef ? needRef(x, "userRef") : "", submitRef = x.submitRef ? needRef(x, "submitRef") : "";
    if (typeof x.password !== "string" || !x.password) throw new Error("no password was given");
    // The page loaded its form again since it was asked about: that form, found again on the same site.
    const again = (await target(passRef).count().catch(() => 0)) ? null : await signinAgain(String(x.site || ""));
    // A SAVED LOGIN ONLY ON A SECURE PAGE (2026-11-12, side by side with Grok Bot: its Vault "only fills logins on secure
    // https pages"; Gloopy's would have typed one into the same site's plain http page, where it can be read on the way).
    if (x.secureOnly === true && !(again ? secureUrl(again.url) : (await about(passRef)).secure === true)) throw new Error("a saved login is typed only on a secure (https) page, and this one isn't, so nothing was typed");
    if (!again) {
      const pw = await about(passRef);
      if (!pw.password) throw new Error("the field asked for is not a password field");
      // ONLY ON THE SITE THE LOGIN IS FOR (2026-11-09; as a browser's password manager): the password field itself must be
      // on that site, not in a box from another site framed in the page; the username field too.
      const on = siteOf(pw.origin);
      if (!x.site || on !== String(x.site)) throw new Error("the password field is not on " + (x.site || "the site") + " (it is on " + (on || "no site") + "), so nothing was typed");
      if (userRef && (await about(userRef)).origin !== pw.origin) throw new Error("the username field is not on the same site as the password field, so nothing was typed");
    }
    const P = again ? again.pass : target(passRef);
    const U = again ? again.user : userRef ? target(userRef) : null;
    const B = again ? again.submit : submitRef ? target(submitRef) : null;
    // A username box left empty on the card leaves the page's as it is (found live, 2026-11-12: Gloopy had typed it).
    if (U && x.username) await U.fill(String(x.username), { timeout: 8000 });
    if (x.password.length >= 6) typedPasswords.add(x.password);
    await P.fill(x.password, { timeout: 8000 });
    await P.evaluate((n) => n.setAttribute("data-gloopy-secret", "password")).catch(() => {});
    if (B) await B.click({ timeout: 8000 }); else await P.press("Enter", { timeout: 8000 });
    await settle();
    // Still showing a password field (the site's form again, or the same one): the sign-in most likely did not go through.
    let still = false;
    for (const f of page.frames()) { try { if (await f.evaluate(() => [...document.querySelectorAll("input[type=password]")].some((i) => i.offsetParent !== null))) still = true; } catch { /* a frame that went away */ } }
    return { ok: true, url: page.url(), title: await titleOf(page), still, ...(again ? { again: true } : {}) };
  };
  // A PASSWORD MADE FOR A NEW ACCOUNT (owner, 2026-11-12: "do all 5"; Grok Bot's Vault makes it): typed by this service
  // into the page's new-password field, and its confirm field when it has one; nothing is sent (Gloopy presses the form's
  // button itself, which is checked like any sign-up). Only into password fields of the site it is for; blanked from every
  // outline, as every password is.
  const fillNew = async (x) => {
    const passRef = needRef(x, "passRef"), confirmRef = x.confirmRef ? needRef(x, "confirmRef") : "";
    if (typeof x.password !== "string" || x.password.length < 12) throw new Error("no password was given");
    const pw = await about(passRef);
    if (!pw.password) throw new Error("the field asked for is not a password field");
    const on = siteOf(pw.origin);
    if (!x.site || on !== String(x.site)) throw new Error("the password field is not on " + (x.site || "the site") + " (it is on " + (on || "no site") + "), so nothing was typed");
    if (confirmRef) {
      const c = await about(confirmRef);
      if (!c.password) throw new Error("the confirm field is not a password field, so nothing was typed");
      if (c.origin !== pw.origin) throw new Error("the confirm field is not on the same site as the password field, so nothing was typed");
    }
    // (Changing a password: the one they have now too, from their Vault, only on a secure page.)
    const currentRef = x.currentRef ? needRef(x, "currentRef") : "";
    if (currentRef) {
      const c = await about(currentRef);
      if (!c.password || c.origin !== pw.origin || currentRef === passRef || !x.current) throw new Error("the field for the current password is not a password field of the same form, so nothing was typed");
      if (c.secure !== true) throw new Error("a saved login is typed only on a secure (https) page, and this one isn't, so nothing was typed");
      typedPasswords.add(x.current);
      await target(currentRef).fill(x.current, { timeout: 8000 });
    }
    typedPasswords.add(x.password);
    await target(passRef).fill(x.password, { timeout: 8000 });
    if (confirmRef) await target(confirmRef).fill(x.password, { timeout: 8000 });
    for (const r of [passRef, confirmRef, currentRef].filter(Boolean)) await target(r).evaluate((n) => n.setAttribute("data-gloopy-secret", "password")).catch(() => {});
    await settle();
    return { ok: true, url: page.url(), title: await titleOf(page) };
  };
  // A CODE THE SITE SENT THE OWNER, from the private sign-in card (the audit, 2026-11-10; dots' sign-in card has a code
  // box): typed into the page's code field here, then sent; never reported back. Only into a field on that site (`site`);
  // the field (and a code split into one box per character, every box) is marked, so it stays masked and blanked.
  const fillCode = async (x) => {
    const codeRef = needRef(x, "codeRef"), submitRef = x.submitRef ? needRef(x, "submitRef") : "";
    const code = String(x.code || "").replace(/\s+/g, "");
    if (!/^[A-Za-z0-9-]{3,16}$/.test(code)) throw new Error("no code was given");
    const el = await about(codeRef);
    if (!["input", "textarea"].includes(el.tag) || /^(checkbox|radio|file|hidden|submit|button|reset|image|range|color)$/.test(el.type) || el.card) throw new Error("the field asked for is not one for a code, so nothing was typed");
    const on = siteOf(el.origin);
    if (!x.site || on !== String(x.site)) throw new Error("the code field is not on " + (x.site || "the site") + " (it is on " + (on || "no site") + "), so nothing was typed");
    typedCodes.add(code);
    const boxes = await target(codeRef).evaluate((n) => {
      const split = Number(n.maxLength) === 1;
      const all = split ? [...((n.form || n.parentElement || document).querySelectorAll("input"))].filter((i) => Number(i.maxLength) === 1) : [n];
      for (const i of all) i.setAttribute("data-gloopy-card", "code");
      return split ? all.length : 1;
    }).catch(() => 1);
    if (boxes > 1) { await target(codeRef).click({ timeout: 8000 }); await page.keyboard.type(code, { delay: 40 }); }
    else await target(codeRef).fill(code, { timeout: 8000 });
    if (submitRef) await target(submitRef).click({ timeout: 8000 }); else await page.keyboard.press("Enter");
    await settle();
    return { ok: true, url: page.url(), title: await titleOf(page) };
  };
  // THE OWNER'S CARD, from the private card form (2026-11-09): typed into the page's card fields here; never reported
  // back. Only on the page the owner was asked about (`site`); each value only into a field for it (the number into a
  // card number field, ...), and the card's number, expiry and security code into fields of one site (a payment form's
  // frames are its payment service's). The fields are marked, so they stay masked and blanked.
  const CARD_PARTS = { number: "card number", exp: "expiry date", month: "expiry month", year: "expiry year", cvc: "security code", name: "name on card", postal: "postal code" };
  const fillCard = async (x) => {
    const c = x.card && typeof x.card === "object" ? x.card : {};
    const digits = String(c.number || "").replace(/\D/g, "");
    if (digits.length < 12 || digits.length > 19) throw new Error("no card number was given");
    let top = "";
    try { top = new URL(page.url()).host; } catch { top = ""; }
    if (!x.site || top !== String(x.site)) throw new Error("the browser is not on " + (x.site || "the site") + " any more (it is on " + (top || "no site") + "), so nothing was typed");
    const refs = {}, els = {};
    for (const k of Object.keys(CARD_PARTS)) if (x[k + "Ref"]) refs[k] = needRef(x, k + "Ref");
    if (!refs.number) throw new Error("give the card number field");
    for (const [k, ref] of Object.entries(refs)) els[k] = await about(ref);
    for (const [k, el] of Object.entries(els)) {
      const own = ["number", "exp", "month", "year", "cvc"].includes(k);
      if (own ? el.card !== k : el.password || ["number", "cvc", "exp"].includes(el.card) || !["input", "textarea"].includes(el.tag)) throw new Error("the field given for the " + CARD_PARTS[k] + " (" + refs[k] + ") is not one, so nothing was typed");
      if (own && el.origin !== els.number.origin) throw new Error("the " + CARD_PARTS[k] + " field is not on the same site as the card number field, so nothing was typed");
    }
    if (!siteOf(els.number.origin)) throw new Error("the card number field has no web address of its own, so nothing was typed");
    typedCards.add(digits);
    const mark = (ref) => target(ref).evaluate((n) => (n instanceof HTMLLabelElement && n.control ? n.control : n).setAttribute("data-gloopy-card", "1")).catch(() => {});
    // Typed at once; a field that formats as it is typed (a payment service's own) and kept nothing of it, key by key.
    const put = async (ref, value, check = "", own = true) => {
      if (own) await mark(ref);
      const loc = target(ref);
      await loc.fill(value, { timeout: 8000 });
      if (!check) return;
      const got = await loc.evaluate((n, want) => String((n instanceof HTMLLabelElement && n.control ? n.control : n).value || "").replace(/\D/g, "").endsWith(want), check);
      if (!got) { await loc.fill("", { timeout: 8000 }).catch(() => {}); await loc.pressSequentially(check, { delay: 25, timeout: 20000 }); }
    };
    const choose = async (ref, options) => {
      await mark(ref);
      for (const o of options) { try { await target(ref).selectOption(o, { timeout: 3000 }); return; } catch { /* written another way */ } }
      throw new Error("the " + CARD_PARTS[Object.keys(refs).find((k) => refs[k] === ref)] + " could not be chosen");
    };
    const month = Math.max(1, Math.min(12, Number(c.month) || 0)), year = Number(c.year) || 0;
    const mm = String(month).padStart(2, "0"), yy = String(year).slice(-2);
    await put(refs.number, digits, digits.slice(-4));
    if (refs.exp) await put(refs.exp, mm + "/" + yy, mm + yy);
    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    if (refs.month) { if (els.month.tag === "select") await choose(refs.month, [mm, String(month), MONTHS[month - 1], MONTHS[month - 1].slice(0, 3), mm + " - " + MONTHS[month - 1]]); else await put(refs.month, mm, mm); }
    if (refs.year) { if (els.year.tag === "select") await choose(refs.year, [String(year), yy]); else await put(refs.year, String(year), yy); }
    if (refs.cvc) { const cvc = String(c.cvc || "").replace(/\D/g, ""); if (cvc) await put(refs.cvc, cvc, cvc); }
    if (refs.name && c.name) await put(refs.name, String(c.name).slice(0, 100), "", false);
    if (refs.postal && c.postal) await put(refs.postal, String(c.postal).slice(0, 12), "", false);
    await settle();
    // (A name or a postal code that the card doesn't have: that box is still empty, and Mate hears so. 2026-12-28.)
    const empty = ["name", "postal"].filter((k) => refs[k] && !c[k]);
    return { ok: true, url: page.url(), title: await titleOf(page), filled: Object.keys(refs).filter((k) => !empty.includes(k)), ...(empty.length ? { empty } : {}) };
  };
  // THE LIVE VIEW'S FRAMES (the owner, 2026-11-10: "all of it"; both apps stream the screen): while someone watches,
  // Chromium sends a frame each time the page changes (its screencast), at most one every CAST_GAP_MS (the next comes
  // only once the last is acknowledged); it stops CAST_IDLE_MS after the last look. `newest` is the newest picture the
  // view could be given: a frame, or a screenshot taken when the page sent none.
  const cast = { s: null, page: null, last: 0, timer: null, starting: null, waiters: [] };
  let newest = { hash: "", shot: "", from: "", page: null };
  const wake = () => { for (const w of cast.waiters.splice(0)) w(); };
  // Waiting looks are woken at most once every CAST_GAP_MS (Chromium may send frames faster than they are acknowledged).
  let wokeAt = 0, wakeTimer = null;
  const wakeSoon = () => {
    const due = wokeAt + CAST_GAP_MS - Date.now();
    if (due <= 0) { wokeAt = Date.now(); wake(); }
    else if (!wakeTimer) wakeTimer = setTimeout(() => { wakeTimer = null; wokeAt = Date.now(); wake(); }, due);
  };
  const castStop = async () => {
    const s = cast.s;
    cast.s = null; cast.page = null;
    if (cast.timer) { clearInterval(cast.timer); cast.timer = null; }
    if (newest.from === "cast") newest = { hash: "", shot: "", from: "", page: null };
    wake();
    if (s) { await s.send("Page.stopScreencast").catch(() => {}); await s.detach().catch(() => {}); }
  };
  const castOn = async () => {
    cast.last = Date.now();
    if (cast.s && cast.page === page) return;
    if (!cast.starting) cast.starting = (async () => {
      await castStop();
      const p = page, s = await ctx.newCDPSession(p);
      cast.s = s; cast.page = p;
      s.on("Page.screencastFrame", ({ data, sessionId }) => {
        if (cast.s !== s) return;
        newest = { hash: createHash("sha1").update(data).digest("hex").slice(0, 16), shot: data, from: "cast", page: p };
        wakeSoon();
        setTimeout(() => { if (cast.s === s) s.send("Page.screencastFrameAck", { sessionId }).catch(() => {}); }, CAST_GAP_MS);
      });
      await s.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: viewNow.width, maxHeight: viewNow.height });
      cast.timer = setInterval(() => { if (Date.now() - cast.last > CAST_IDLE_MS || cast.page !== page) castStop(); }, 2000);
    })().finally(() => { cast.starting = null; });
    await cast.starting;
  };
  // THE OWNER'S LIVE VIEW: the page as it is now (a JPEG), with its address and title; nothing new when it has not changed
  // since the one they have (`since`). Asked with `wait` (ms), a look that already has the newest picture waits for the
  // next frame (at most CAST_WAIT_MS): near-video while the page moves, one answer every few seconds while it doesn't.
  // A moment when no picture can be taken (a page being loaded) gives none.
  const screen = async (x) => {
    // A HELPER'S TAB (2026-11-10), for the owner to watch (it is never theirs to use): its page, as it is now.
    const others = await lanesNow();
    const lane = x && Number.isInteger(x.lane) && x.lane > 0 ? x.lane : 0;
    if (lane) {
      const L = lanes.get(lane);
      if (!L || !L.page || L.page.isClosed()) return { off: true, lane, lanes: others, ...(evalOn ? { used: usedLane, pages: await pagesNow() } : {}) };
      // (A tab of Coder's that is being looked at is not closed for being idle.)
      L.last = Date.now();
      if (L.chooser && Date.now() - L.chooser.at > CHOOSER_MS) L.chooser = null;
      const where = { url: L.page.url(), title: await titleOf(L.page), lane, lanes: others, ...(evalOn ? { used: usedLane, pages: await pagesNow(), ...(L.chooser ? { chooser: { multiple: L.chooser.multiple } } : {}) } : {}) };
      const shot = await L.page.screenshot({ type: "jpeg", quality: 60, timeout: 5000 }).catch(() => null);
      if (!shot) return { ...where, same: true };
      const hash = createHash("sha1").update(shot).digest("hex").slice(0, 16);
      return x.since === hash ? { ...where, same: true, hash } : { ...where, hash, shot: shot.toString("base64"), w: viewNow.width, h: viewNow.height };
    }
    const wait = Math.max(0, Math.min(CAST_WAIT_MS, Number(x && x.wait) || 0));
    if (wait) {
      try { await castOn(); } catch { /* a screenshot, as before */ }
      if (x.since && x.since === newest.hash && newest.page === page) await new Promise((ok) => { const t = setTimeout(ok, wait); cast.waiters.push(() => { clearTimeout(t); ok(); }); });
    }
    const last = lastAct && Date.now() - lastAct.at < 20_000 ? { did: lastAct.did, ...(lastAct.box ? { box: lastAct.box } : {}), ago: Date.now() - lastAct.at } : null;
    if (chooser && Date.now() - chooser.at > CHOOSER_MS) chooser = null;
    const tabs = await tabsNow();
    const where = { url: page.url(), title: await titleOf(page), ...(tabs ? { tabs } : {}), ...(last ? { last } : {}), ...(chooser ? { chooser: { multiple: chooser.multiple } } : {}), ...keyNow(), ...(teach ? { teaching: { steps: teach.steps.length, full: !!teach.full } } : {}), ...(others.length ? { lanes: others } : {}), ...(evalOn ? { used: usedLane, pages: await pagesNow() } : {}) };
    if (x && x.bare === true) return where; // (the whole screen's view has its own picture)
    if (wait && newest.from === "cast" && newest.page === page && newest.hash) return x.since === newest.hash ? { ...where, same: true, hash: newest.hash } : { ...where, hash: newest.hash, shot: newest.shot, w: viewNow.width, h: viewNow.height };
    const shot = await page.screenshot({ type: "jpeg", quality: 60, timeout: 5000 }).catch(() => null);
    if (!shot) return { ...where, same: true };
    const hash = createHash("sha1").update(shot).digest("hex").slice(0, 16);
    if (wait) newest = { hash, shot: shot.toString("base64"), from: "shot", page };
    return x && x.since === hash ? { ...where, same: true, hash } : { ...where, hash, shot: shot.toString("base64"), w: viewNow.width, h: viewNow.height };
  };
  // THE OWNER HAS THE WHOLE SCREEN (2026-12-24): from here until they give it back, a page's questions and file requests are
  // theirs to answer. Given back, Gloopy's page is the tab they left in front (`title`: the browser window's).
  const hand = async (x) => {
    held = ownerHand = x.on === true;
    if (held || !x.title) return { ok: true };
    const inFront = async (p) => { const t = await titleOf(p); return !!t && x.title.startsWith(t); };
    if (!(await inFront(page))) for (const p of mainTabs()) if (await inFront(p)) { page = p; break; }
    return { ok: true };
  };
  // THE OWNER'S OWN CLICKS, TYPING, KEYS, SCROLLING AND BACK, while they have control; then the page as it is. A page's
  // "Are you sure?" after their own click is answered OK (their click is their own decision; the live view cannot show
  // the box), and said with the page (`said`).
  // (`L`: in one of Coder's tabs, 2027-01-01; a Mate's helpers' tabs are only looked at.)
  const input = async (x, L = L0) => {
    const i = checkInput(x, viewNow);
    L.dialogs = [];
    if (L === L0) ownerHand = true; else L.mine = true;
    // A file field the owner clicks asks them for a file (the page shows no box of its own here: see watch).
    if (L === L0) await teachWrite(i);
    try {
      if (i.kind === "click") await L.page.mouse.click(i.x, i.y);
      else if (i.kind === "drag") { const m = L.page.mouse; await m.move(i.x, i.y); await m.down(); try { await m.move(i.x2, i.y2, { steps: 12 }); } finally { await m.up(); } }
      else if (i.kind === "type") await L.page.keyboard.type(i.text);
      else if (i.kind === "key") await L.page.keyboard.press(i.key);
      else if (i.kind === "scroll") await L.page.mouse.wheel(0, i.dy);
      else if (i.kind === "back") await L.page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
      else if (i.kind === "forward") await L.page.goForward({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
      // A page not known to come from a plain address is opened again at its address: a form is never sent twice.
      else if (i.kind === "reload") await (plainPage.get(L.page) ? L.page.reload({ waitUntil: "domcontentloaded", timeout: 20000 }) : L.page.goto(L.page.url(), { waitUntil: "domcontentloaded", timeout: 20000 })).catch(() => {});
      else if (i.kind === "open") await L.page.goto(i.url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => { if (!/Download is starting/.test(String((e && e.message) || e))) throw e; });
      else if (i.kind === "tab") { const p = pagesOf(L).find((q) => tabId(q) === i.id); if (!p) throw new Error("that tab is closed"); L.page = p; await p.bringToFront().catch(() => {}); }
      else if (i.kind === "closetab") {
        const p = pagesOf(L).find((q) => tabId(q) === i.id);
        if (!p) throw new Error("that tab is closed");
        if (pagesOf(L).length < 2) throw new Error("the last tab stays open");
        if (p === L.page) L.page = L === L0 ? newestTab(p) : pagesOf(L).filter((q) => q !== p).pop();
        await p.close().catch(() => {});
        await L.page.bringToFront().catch(() => {});
      }
      else if (i.kind === "newtab") {
        if (pagesOf(L).length >= TABS_MAX) throw new Error("at most " + TABS_MAX + " tabs: close one first");
        const p = await ctx.newPage();
        L.page = p; if (L !== L0) { watch(p); L.pages.add(p); }
        if (i.url) await p.goto(i.url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
      }
      else if (i.kind === "file") {
        const asked = L === L0 ? chooser : L.chooser;
        if (L === L0) chooser = null; else L.chooser = null;
        if (!asked || Date.now() - asked.at > CHOOSER_MS) throw new Error("the page is not asking for a file now: click its file field or upload button first");
        await asked.fc.setFiles({ name: i.name, mimeType: "application/octet-stream", buffer: Buffer.from(i.data, "base64") });
      }
      await L.page.waitForLoadState("domcontentloaded", { timeout: 5000 }).catch(() => {});
      await L.page.waitForTimeout(350);
    } finally { if (L === L0) ownerHand = held; else L.mine = false; }
    const said = L.dialogs.splice(0).map((g) => (g.type === "prompt" ? "The page asked for text and it was cancelled" : g.type === "beforeunload" ? "The page asked whether to leave it, and it was left" : g.type === "alert" ? "The page showed a message" : "The page asked to confirm, and it was answered OK") + (g.message ? ": " + quote(g.message, 200) : "") + ".").join(" ");
    return { ...(await screen(L === L0 ? {} : { lane: L.id })), ...(said ? { said } : {}) };
  };
  let last = Date.now(), busy = Promise.resolve();
  const sock = join(dir, "ctl.sock");
  await rm(sock, { force: true });
  // SIGN-INS THAT LAST ONLY WHILE A BROWSER RUNS (2026-12-24, found with a real computer put to sleep and woken: the shop had
  // signed Gloopy out): the profile doesn't keep a site's session cookies, so they are left for the next start, in this
  // folder only the browser's user can read.
  const keepSession = async () => { try { const own = (await ctx.cookies()).filter((c) => c.expires === -1).slice(0, STATE_COOKIES_MAX); if (own.length) await writeFile(join(dir, RESTORE_FILE), JSON.stringify({ cookies: own }), { mode: 0o600 }); } catch { /* the profile's own stay */ } };
  const server = http.createServer((req, res) => {
    last = Date.now();
    // The request, whole (a file to upload is several MB), or refused when bigger than BODY_MAX.
    const parts = [];
    let size = 0;
    req.on("data", (c) => { size += c.length; if (size <= bodyMax) parts.push(c); });
    req.on("end", () => {
      const body = size > bodyMax ? "" : Buffer.concat(parts).toString("utf8");
      if (size > bodyMax) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "that was too big for the browser" })); return; }
      // THE OWNER'S TIME ZONE CHANGED (fix 7): the browser stops (after what it is doing), for Coder's service to start it
      // again with the new one. Its sign-ins stay (they are on disk).
      if (req.url === "/quit") {
        busy = busy.then(async () => {
          clearInterval(idle);
          await keepSession();
          await ctx.close().catch(() => {});
          server.close();
          await rm(sock, { force: true }).catch(() => {});
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }), () => process.exit(0));
        });
        return;
      }
      // The owner's live view is answered at once, even while an action runs.
      if (req.url === "/screen") {
        let x = {};
        try { x = JSON.parse(body || "{}"); } catch { x = {}; }
        screen(x).then((out) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(out)); }, (e) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ error: plainError(e, {}) })); });
        return;
      }
      // A HELPER'S STEP (2026-11-10): in its own tab (lane), one at a time there, side by side with the other tabs'.
      let xl = 0;
      try { const x0 = JSON.parse(body || "{}"); xl = x0 && Number.isInteger(x0.lane) && x0.lane > 0 && x0.lane <= LANES_MAX ? x0.lane : 0; } catch { xl = 0; }
      if (req.url === "/halt") { let x = {}; try { x = JSON.parse(body || "{}"); } catch { x = {}; } if (typeof x.step === "string" && x.step) halt(x.step); res.writeHead(200, { "content-type": "application/json" }); res.end("{\"ok\":true}"); return; }
      if (xl && req.url !== "/ping") {
        // (The owner's own hand in a tab of Coder's that closed meanwhile: said, never a new tab.)
        const own = (() => { try { return JSON.parse(body).action === "input"; } catch { return false; } })();
        if (own && !(evalOn && lanes.has(xl))) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ error: "that tab is closed" })); return; }
        // (A helper that ended: its own tabs closed, and only its. At once, whatever its page is doing. 2027-01-02.)
        if ((() => { try { return JSON.parse(body).action === "drop"; } catch { return false; } })()) { laneDrop(xl).then(() => { res.writeHead(200, { "content-type": "application/json" }); res.end("{\"ok\":true}"); }); return; }
        const L = lanes.get(xl) || laneOpen(xl);
        L.busy = L.busy.then(async () => {
          let out, ask = null;
          try {
            await L.ready;
            const x = JSON.parse(body || "{}");
            if (!["describe", "input"].includes(x.action)) usedLane = xl;
            out = await timed(L, x, async () => {
              if (x.action === "describe") return describe(x, L);
              if (x.action === "evaluate") return evaluate(x, L);
              if (x.action === "cc") return cc(x, L);
              if (x.action === "input") return input(x, L);
              ask = checkAsk(x); if (ask.action === "upload") throw new Error("a helper's tab can't upload files: say in your answer what should go where, and Mate will do it"); return run(ask, L);
            });
          } catch (e) { out = { error: e && [PASSWORD_REFUSED, CARD_REFUSED].includes(e.message) ? e.message : plainError(e, ask || {}) }; }
          L.last = last = Date.now();
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify(out));
        });
        return;
      }
      // (Whether it runs, at once too: asked during a long step, no answer in 2 seconds read as "not running", and a second was started. 2026-12-26.)
      if (req.url === "/ping") { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ ok: true, zone, route: proxy ? proxy.server : "", url: page.url() })); return; }
      // One action at a time, in the order asked.
      busy = busy.then(async () => {
        let out, ask = null;
        try {
          const x = JSON.parse(body || "{}");
          if (!["describe", "input"].includes(x.action)) usedLane = 0;
          out = await timed(L0, x, async () => {
            if (x.action === "describe") return describe(x);
            if (x.action === "evaluate") return evaluate(x);
            if (x.action === "fill") return fill(x);
            if (x.action === "fillCard") return fillCard(x);
            if (x.action === "fillCode") return fillCode(x);
            if (x.action === "fillNew") return fillNew(x);
            if (x.action === "state") return stateOf(ctx);
            if (x.action === "signOut") return signOutOf(ctx, page, x);
            if (x.action === "input") return input(x);
            if (x.action === "stage") return stage(x);
            if (x.action === "area") return area(x);
            if (x.action === "teach") return teachOnOff(x);
            if (x.action === "keyAnswer") return keyAnswer(x);
            if (x.action === "hand") return hand(x);
            if (x.action === "collect") return handOver(false);
            if (x.action === "closeLanes") return lanesClose();
            if (x.action === "cc") return cc(x);
            ask = checkAsk(x); return run(ask);
          });
        } catch (e) { out = { error: e && [PASSWORD_REFUSED, CARD_REFUSED].includes(e.message) ? e.message : plainError(e, ask || {}) }; }
        last = Date.now();
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(out));
      });
    });
  });
  const shutdown = async () => {
    clearInterval(idle); server.close();
    await keepSession();
    await ctx.close().catch(() => {}); await rm(sock, { force: true }).catch(() => {}); process.exit(0);
  };
  const idle = setInterval(() => {
    keepSession(); // (each minute too, for a computer that stops at once)
    if (Date.now() - last > IDLE_MS) return shutdown();
    // A helper's tab with nothing to do for a while is closed (its helper is long done).
    // (Coder's own tabs stay as long as its browser does: one may wait for the owner, a step handed to them. 2027-01-01.)
    if (!evalOn) for (const [k, L] of lanes) if (Date.now() - L.last > LANE_IDLE_MS) laneDrop(k);
  }, 60_000);
  process.on("SIGTERM", shutdown);
  await new Promise((ok) => server.listen(sock, ok));
}

/** Where Coder's service leaves the copy of the browser's sign-ins for a new disk (read once, then gone). */
export const RESTORE_FILE = "restore.json";
/** The most of a copy of the sign-ins: cookies, and each site's local storage in all. */
export const STATE_COOKIES_MAX = 3000, STATE_STORAGE_MAX = 1024 * 1024;

/** What is kept of the browser's sign-ins: { cookies, origins: [{ origin, localStorage: [{ name, value }] }] }, within the limits. */
export async function stateOf(ctx) {
  const st = await ctx.storageState();
  const origins = [];
  let size = 0;
  for (const o of Array.isArray(st.origins) ? st.origins : []) {
    const n = JSON.stringify(o).length;
    if (size + n > STATE_STORAGE_MAX) continue;
    size += n; origins.push(o);
  }
  return { cookies: (Array.isArray(st.cookies) ? st.cookies : []).slice(0, STATE_COOKIES_MAX), origins };
}

/** The copy of the sign-ins put back (cookies at once; each site's local storage when a page of it opens, never over what is there), and the file gone. */
export async function restoreState(ctx, file) {
  let st;
  try { st = JSON.parse(await readFile(file, "utf8")); } finally { await rm(file, { force: true }).catch(() => {}); }
  if (!st || typeof st !== "object") return { cookies: 0 };
  const cookies = (Array.isArray(st.cookies) ? st.cookies : []).filter((c) => c && typeof c.name === "string" && typeof c.domain === "string").slice(0, STATE_COOKIES_MAX);
  if (cookies.length) await ctx.addCookies(cookies);
  const origins = (Array.isArray(st.origins) ? st.origins : []).filter((o) => o && typeof o.origin === "string" && Array.isArray(o.localStorage));
  if (origins.length) await ctx.addInitScript((list) => { const o = list.find((x) => x.origin === location.origin); if (!o) return; try { for (const { name, value } of o.localStorage) if (localStorage.getItem(name) === null) localStorage.setItem(name, value); } catch { /* storage not allowed here */ } }, origins);
  return { cookies: cookies.length };
}

/**
 * SIGNED OUT OF ONE SITE (the audit, 2026-11-10): its cookies (and its parent's it shares), one by one, and its pages'
 * own storage (local storage, databases, caches), only for the exact page addresses the browser has. Never a cookie by
 * Chromium's "clear this origin" (found 2026-11-10: given an address it could not place, like "https://www.127.0.0.1",
 * it cleared every site's cookies and storage).
 */
export async function signOutOf(ctx, page, x) {
  const site = String((x && x.site) || "").toLowerCase().trim();
  if (!/^[a-z0-9.-]+\.[a-z0-9-]+(:\d+)?$/.test(site)) throw new Error("give a site, like shop.example");
  const gone = (await ctx.cookies()).filter((c) => cookieForSite(c.domain, site));
  for (const c of gone) await ctx.clearCookies({ name: c.name, domain: c.domain, path: c.path });
  const st = await ctx.storageState().catch(() => ({ origins: [] }));
  const origins = [...new Set((st.origins || []).map((o) => String(o.origin || "")).filter((o) => /^https?:\/\/[^/\s]+$/.test(o) && originForSite(o, site)))];
  let cdp = null;
  try { cdp = origins.length ? await ctx.newCDPSession(page) : null; for (const origin of origins) await cdp.send("Storage.clearDataForOrigin", { origin, storageTypes: "local_storage,indexeddb,cache_storage,service_workers,file_systems,websql" }).catch(() => {}); } catch { /* not Chromium's own protocol */ } finally { if (cdp) await cdp.detach().catch(() => {}); }
  return { ok: true, site, cookies: gone.length, storage: origins.length };
}

/** Downloads in a browser's answer: the finished ones ({ name, size, data }) and what became of the others (words). */
function handed(r) {
  const downloads = (Array.isArray(r && r.downloads) ? r.downloads : []).filter((f) => f && typeof f.data === "string").map((f) => ({ name: fileNameOf(f.name), size: Number(f.size) || 0, data: f.data }));
  const notes = (Array.isArray(r && r.downloadNotes) ? r.downloadNotes : []).filter((x) => typeof x === "string").map((x) => x.slice(0, 400)).slice(0, 10);
  return { ...(downloads.length ? { downloads } : {}), ...(notes.length ? { downloadNotes: notes } : {}) };
}

/** One request to the running browser, or { down: true } when none answers. */
function ask(sock, path, body, timeoutMs) {
  return new Promise((done) => {
    const req = http.request({ socketPath: sock, path, method: "POST", headers: { "content-type": "application/json" } }, (res) => {
      // Whole, then read (a download is several MB, and a character may be cut between two parts).
      const parts = [];
      res.on("data", (c) => { parts.push(c); });
      res.on("end", () => { try { done(JSON.parse(Buffer.concat(parts).toString("utf8"))); } catch { done({ error: "the browser gave no answer" }); } });
    });
    req.setTimeout(timeoutMs, () => { req.destroy(); done({ error: "the browser took too long to answer" }); });
    req.on("error", () => done({ down: true }));
    req.end(JSON.stringify(body || {}));
  });
}

/** THE CHAT'S SMALL COPY OF A SCREENSHOT (a JPEG data URL, at most 320 pixels on a side), or "" (no ImageMagick). */
export function thumbOf(b64) {
  if (!b64) return "";
  const r = spawnSync("convert", ["jpeg:-", "-thumbnail", "320x320>", "-strip", "-quality", "70", "jpeg:-"], { input: Buffer.from(b64, "base64"), timeout: 10000, maxBuffer: 1 << 20 });
  const u = r.status === 0 && r.stdout && r.stdout.length ? "data:image/jpeg;base64," + r.stdout.toString("base64") : "";
  return u.length <= 60_000 ? u : "";
}

/**
 * A CERTIFICATE REFUSED WHILE THE BROWSER GOES THROUGH THE OWNER'S COMPUTER (found in the live test, 2026-11-11: the
 * test computer's own network checks secure connections with its own certificate, as some office networks and security
 * programs do, and Gloopy's browser rightly refuses it; ordinary Chrome sent the same way is refused the same): said
 * so, with what to do, to Gloopy and to the owner in the live view. `routed`: the connection went through the link.
 */
export const ROUTE_CERT_NOTE = " Mate's browser goes through the owner's computer right now. If every secure site says this, that computer's network is checking secure connections with its own certificate (some office networks and security programs do), and Mate's browser won't accept that. Turning off \"Through your own computer\" in Settings → Computer sends it straight out again.";
export const routeCertNote = (msg, routed) => (routed && /net::ERR_CERT_/.test(String(msg)) ? String(msg) + ROUTE_CERT_NOTE : String(msg));

/**
 * HARDWARE SECURITY KEYS (the owner, 2026-11-11: "Finish the browser"; Grok Bot's "Use hardware security keys": the
 * Bot's browser can use a key plugged into the owner's computer, each use approved first). A page in Gloopy's browser
 * that asks to sign in with a security key (navigator.credentials.get, with a public key) is held here; Gloopy's step
 * says so and the owner is asked on a card (or in their live view, while they have control); on their Mac or Windows
 * computer the Go Farther app has their key sign that very request, for that very site, and the answer goes to the page
 * as the browser's own would. A helper's tab can't ask. A page only ever asks for its own site (its frame's address,
 * never what it says), and only an answer to that request, from a key it asked for, is taken.
 */
export const KEY_WAIT_MS = 10 * 60_000;
const KEY_TRANSPORTS = ["usb", "nfc", "ble", "hybrid", "internal", "smart-card"];
const b64uOk = (v, max) => typeof v === "string" && v.length <= max && /^[A-Za-z0-9_-]*$/.test(v);
/** Whether a page at this address may ask for a security key: a secure site with a name (or localhost, for tests). */
export function keyOrigin(origin) {
  const o = String(origin || "");
  // (A name, never an address: a security key is never for an IP address.)
  return /^https:\/\/([a-z0-9-]+\.)+[a-z][a-z0-9-]*(:\d{1,5})?$/i.test(o) || /^http:\/\/localhost(:\d{1,5})?$/.test(o);
}
/** A page's request, kept to what a security key sign-in has (else throws); `host` is the asking frame's own. */
export function keyRequestOf(raw, host) {
  const r = raw && typeof raw === "object" ? raw : {};
  if (!b64uOk(r.challenge, 1024) || r.challenge.length < 16) throw new Error("the page gave no proper challenge");
  const h = String(host || "").toLowerCase();
  const rpId = typeof r.rpId === "string" && r.rpId ? r.rpId.toLowerCase() : "";
  if (rpId && !(rpId === h || (h.endsWith("." + rpId) && rpId.includes(".")))) throw new Error("the page asked for another site's key");
  const allow = Array.isArray(r.allowCredentials) ? r.allowCredentials : [];
  if (allow.length > 64) throw new Error("the page asked for too many keys");
  const allowCredentials = allow.map((c) => {
    if (!c || !c.id || !b64uOk(c.id, 1400)) throw new Error("a key the page asked for has no proper id");
    return { type: "public-key", id: c.id, transports: (Array.isArray(c.transports) ? c.transports : []).map(String).filter((t) => KEY_TRANSPORTS.includes(t)) };
  });
  const userVerification = ["required", "preferred", "discouraged"].includes(r.userVerification) ? r.userVerification : "preferred";
  const timeout = Math.max(0, Math.min(KEY_WAIT_MS, Math.round(Number(r.timeout) || 0)));
  const appid = typeof r.appid === "string" && /^https:\/\//.test(r.appid) && r.appid.length <= 300 ? r.appid : "";
  return { challenge: r.challenge, rpId: rpId || h, timeout, userVerification, allowCredentials, ...(appid ? { appid } : {}) };
}
/** What the owner's key signed, kept to what an answer has, and only one for request `k` (its challenge, its site, a key it asked for); else throws. */
export function keyAnswerOf(raw, k) {
  const c = raw && typeof raw === "object" ? raw : {}, r = c.response && typeof c.response === "object" ? c.response : {};
  if (!c.id || !b64uOk(c.id, 1400) || !b64uOk(c.rawId || c.id, 1400)) throw new Error("the answer has no proper key id");
  if (!r.clientDataJSON || !r.authenticatorData || !r.signature || !b64uOk(r.clientDataJSON, 8000) || !b64uOk(r.authenticatorData, 8000) || !b64uOk(r.signature, 2000) || !b64uOk(r.userHandle || "", 1000)) throw new Error("the answer is not a security key's");
  let cd;
  try { cd = JSON.parse(Buffer.from(r.clientDataJSON, "base64url").toString("utf8")); } catch { throw new Error("the answer is not a security key's"); }
  if (!cd || cd.type !== "webauthn.get" || cd.challenge !== k.request.challenge || cd.origin !== k.origin) throw new Error("the answer is not for the request this page made");
  if (k.request.allowCredentials.length && !k.request.allowCredentials.some((a) => a.id === c.id)) throw new Error("the answer is from a key the page didn't ask for");
  const ext = c.clientExtensionResults && typeof c.clientExtensionResults.appid === "boolean" ? { appid: c.clientExtensionResults.appid } : {};
  return { id: c.id, rawId: c.rawId || c.id, response: { clientDataJSON: r.clientDataJSON, authenticatorData: r.authenticatorData, signature: r.signature, userHandle: r.userHandle || "" }, authenticatorAttachment: c.authenticatorAttachment === "platform" ? "platform" : "cross-platform", clientExtensionResults: ext };
}
/**
 * THE PAGE'S SIDE (an init script, so self-contained): a secure page's navigator.credentials.get for a public key asks
 * Coder's service through __gfKey (with this document's own mark), and gets back what the owner's key signed, made into
 * a PublicKeyCredential as the browser's own; or a refusal, as the browser's own. Passkey autofill (conditional) and
 * everything else stay the browser's.
 */
export function keyPage() {
  try {
    const cc = navigator.credentials;
    if (!cc || !window.isSecureContext || typeof window.PublicKeyCredential !== "function") return;
    const orig = cc.get.bind(cc);
    const doc = Math.random().toString(36).slice(2);
    Object.defineProperty(window, "__gfKeyDoc", { value: doc });
    const bytes = (b) => (b instanceof ArrayBuffer ? new Uint8Array(b) : ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : null);
    const b64u = (b) => { const a = bytes(b); if (!a) return ""; let t = ""; for (let i = 0; i < a.length; i++) t += String.fromCharCode(a[i]); return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
    const unb64u = (v) => { const t = atob(String(v || "").replace(/-/g, "+").replace(/_/g, "/")); const a = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) a[i] = t.charCodeAt(i); return a.buffer; };
    const fail = (name, message) => new DOMException(message || "The operation either timed out or was not allowed.", name || "NotAllowedError");
    const made = (c) => {
      const r = Object.create(AuthenticatorAssertionResponse.prototype);
      Object.defineProperties(r, { clientDataJSON: { value: unb64u(c.response.clientDataJSON), enumerable: true }, authenticatorData: { value: unb64u(c.response.authenticatorData), enumerable: true }, signature: { value: unb64u(c.response.signature), enumerable: true }, userHandle: { value: c.response.userHandle ? unb64u(c.response.userHandle) : null, enumerable: true } });
      const ext = c.clientExtensionResults || {};
      const p = Object.create(PublicKeyCredential.prototype);
      Object.defineProperties(p, { id: { value: c.id, enumerable: true }, rawId: { value: unb64u(c.rawId), enumerable: true }, type: { value: "public-key", enumerable: true }, response: { value: r, enumerable: true }, authenticatorAttachment: { value: c.authenticatorAttachment || "cross-platform", enumerable: true },
        getClientExtensionResults: { value: () => ({ ...ext }) }, toJSON: { value: () => ({ id: c.id, rawId: c.rawId, type: "public-key", response: { ...c.response }, authenticatorAttachment: c.authenticatorAttachment || "cross-platform", clientExtensionResults: { ...ext } }) } });
      return p;
    };
    const get = function get(options) {
      const pk = options && options.publicKey;
      if (!pk || options.mediation === "conditional" || typeof window.__gfKey !== "function") return orig(options);
      const signal = options.signal;
      if (signal && signal.aborted) return Promise.reject(fail("AbortError", "The operation was aborted."));
      const request = { challenge: b64u(pk.challenge), rpId: typeof pk.rpId === "string" ? pk.rpId : "", timeout: Number(pk.timeout) || 0, userVerification: String(pk.userVerification || ""),
        allowCredentials: Array.isArray(pk.allowCredentials) ? pk.allowCredentials.slice(0, 65).map((c) => ({ type: "public-key", id: b64u(c && c.id), transports: c && Array.isArray(c.transports) ? c.transports.map(String) : [] })) : [],
        ...(pk.extensions && typeof pk.extensions.appid === "string" ? { appid: pk.extensions.appid } : {}) };
      return new Promise((resolve, reject) => {
        if (signal) signal.addEventListener("abort", () => { window.__gfKey({ cancel: true, doc }).catch(() => {}); reject(fail("AbortError", "The operation was aborted.")); }, { once: true });
        window.__gfKey({ request, doc }).then((r) => { try { if (r && r.credential) resolve(made(r.credential)); else reject(fail(r && r.error, r && r.message)); } catch { reject(fail()); } }, () => reject(fail()));
      });
    };
    Object.defineProperty(get, "toString", { value: () => "function get() { [native code] }" });
    Object.defineProperty(cc, "get", { value: get, configurable: true, writable: true });
  } catch { /* a page without them */ }
}

/** The proxy the browser is started with (2026-11-11): only Coder's own, on this machine ({ server: "http://127.0.0.1:port" }); null for none. */
export function routeProxyOf(raw) {
  let p = null;
  try { p = JSON.parse(String(raw || "null")); } catch { p = null; }
  return p && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(String(p.server || "")) ? { server: String(p.server) } : null;
}

/** The browser's own environment: nothing of the service's (no keys), only what Chromium and Playwright need. */
export function browserEnv(dir, env = process.env) {
  return {
    HOME: dir, LANG: "C.UTF-8", PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    NODE_PATH: env.NODE_PATH || "/opt/node22/lib/node_modules",
    ...(env.PLAYWRIGHT_BROWSERS_PATH || existsSync("/opt/pw-browsers") ? { PLAYWRIGHT_BROWSERS_PATH: env.PLAYWRIGHT_BROWSERS_PATH || "/opt/pw-browsers" } : {}),
  };
}

/**
 * GLOOPY'S BROWSER, AS CODER'S SERVICE DRIVES IT: started the first time (as `uid`/`gid` when given: the machine's
 * `gloopyweb`), in `dir` (made here, only that user's). `act`: one of the AI's actions; `describe` and `fill`: the
 * service's own. Each answers what the browser said, or throws with what went wrong.
 */
export function makeBrowserHub({ dir, uid = null, gid = null, timeoutMs = ACT_MS, startMs = START_MS, env = process.env, zone = "", routed = () => false, uploadMax = 0, allowEval = false } = {}) {
  let screen = null;
  const sock = join(dir, "ctl.sock");
  // The owner's time zone the browser is started with (fix 7).
  let want = okZone(zone) ? zone : "";
  // The proxy it is started with while its traffic goes through the owner's computer (2026-11-11), or null.
  let wantRoute = null;
  // THE PAGE THAT WAS OPEN when the browser was stopped for a new time zone or route, opened again at its next start
  // (found in the live test, 2026-11-11: routing turned off left Gloopy's next step on a blank page).
  let reopen = "";
  const start = async () => {
    if (!hasBrowser()) throw new Error(NO_BROWSER);
    // (Its screen first, on a machine with one: gloopy-screen.mjs.)
    const shown = screen ? (await screen.ensure(), screen.env) : {};
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (uid !== null) chownSync(dir, uid, gid ?? uid);
    chmodSync(dir, 0o700);
    const log = openSync(join(dir, "browser.log"), "a", 0o600);
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve", dir], { detached: true, stdio: ["ignore", log, log], env: { ...browserEnv(dir, env), ...shown, ...(want ? { GLOOPY_TZ: want } : {}), ...(wantRoute ? { GLOOPY_PROXY: JSON.stringify(wantRoute) } : {}), ...(uploadMax > 0 ? { GLOOPY_UPLOAD_MAX: String(uploadMax) } : {}), ...(allowEval === true ? { GLOOPY_EVAL: "1" } : {}) }, ...(uid !== null ? { uid, gid: gid ?? uid } : {}) });
    child.unref();
    closeSync(log);
    const until = Date.now() + startMs;
    while (Date.now() < until) {
      await new Promise((ok) => setTimeout(ok, 300));
      const p = await ask(sock, "/ping", {}, 2000);
      if (p && p.ok) { if (reopen) { const u = reopen; reopen = ""; await ask(sock, "/act", { action: "open", url: u }, timeoutMs); } return; }
    }
    throw new Error("the browser could not be started (" + join(dir, "browser.log") + " says why)");
  };
  const call = async (body) => {
    let r = await ask(sock, "/act", body, timeoutMs);
    if (r && r.down) { await start(); r = await ask(sock, "/act", body, timeoutMs); }
    if (!r || r.down) throw new Error("the browser stopped answering");
    if (r.error) throw new Error(routeCertNote(r.error, routed()));
    return r;
  };
  return {
    // One of the AI's steps: the page in words and a screenshot; with a screenshot step, the picture as a file
    // (`picture`: { type, data }); downloads it finished (`downloads`: [{ name, size, data }]) and what became of others.
    // `signal`: the owner's Stop, which ends the step in the browser too.
    act: async (args, lane = 0, { signal = null } = {}) => {
      const step = signal ? randomUUID() : ""; if (signal) signal.addEventListener("abort", () => { ask(sock, "/halt", { step }, 2000).catch(() => {}); }, { once: true });
      const r = await call({ ...checkAsk(args), ...(Number.isInteger(lane) && lane > 0 ? { lane } : {}), ...(step ? { step } : {}) });
      const shot = typeof r.shot === "string" ? r.shot : "";
      return { text: String(r.text || ""), shot, thumb: thumbOf(shot), ...handed(r), ...(r.picture && typeof r.picture.data === "string" ? { picture: { type: r.picture.type === "jpeg" ? "jpeg" : "png", data: r.picture.data } } : {}), ...(r.keyRequest && typeof r.keyRequest === "object" ? { keyRequest: r.keyRequest } : {}) };
    },
    // A FILE TO UPLOAD (fix 3), made ready: { name, data } (base64, from the work folder) → { staged, name, size }.
    stage: ({ name, data }) => call({ action: "stage", name, data }),
    // Downloads finished since the last step (a step from a card, or the owner's own while they had control).
    collect: async () => handed(await call({ action: "collect" })),
    // GLOOPY'S HELPERS' OWN TABS (2026-11-10): closed when the helpers are done.
    closeLanes: () => call({ action: "closeLanes" }),
    /** One helper's own, when it ends (2027-01-02). */
    closeLane: (lane) => (Number.isInteger(lane) && lane > 0 && lane <= LANES_MAX ? ask(sock, "/act", { action: "drop", lane }, 10_000).catch(() => null) : Promise.resolve(null)),
    // THE OWNER'S TIME ZONE (fix 7): kept for the next start; a browser running with another one is stopped (it starts
    // again at the next step, with its sign-ins). Never while the owner has control (Coder's service asks only then).
    setZone: async (z) => {
      if (!okZone(z)) return { zone: want };
      want = z;
      const p = await ask(sock, "/ping", {}, 2000);
      if (!p || !p.ok || String(p.zone || "") === want) return { zone: want };
      if (/^https?:\/\//.test(String(p.url || ""))) reopen = String(p.url);
      await ask(sock, "/quit", {}, 20_000);
      for (let i = 0; i < 50 && (await ask(sock, "/ping", {}, 1000)).ok; i++) await new Promise((ok) => setTimeout(ok, 200));
      return { zone: want, restarted: true };
    },
    // THROUGH THE OWNER'S OWN COMPUTER (2026-11-11): the proxy for the next start ({ server } on 127.0.0.1, or null for
    // none); a browser running with another one is stopped, as for the time zone (it starts again at the next step,
    // signed in). New connections only, as Grok Bot's: what is open keeps its way until it closes.
    setRoute: async (r) => {
      wantRoute = routeProxyOf(r ? JSON.stringify(r) : "");
      const p = await ask(sock, "/ping", {}, 2000);
      if (!p || !p.ok || String(p.route || "") === (wantRoute ? wantRoute.server : "")) return { route: !!wantRoute };
      if (/^https?:\/\//.test(String(p.url || ""))) reopen = String(p.url);
      await ask(sock, "/quit", {}, 20_000);
      for (let i = 0; i < 50 && (await ask(sock, "/ping", {}, 1000)).ok; i++) await new Promise((ok) => setTimeout(ok, 200));
      return { route: !!wantRoute, restarted: true };
    },
    // CODER'S javascript_tool (a hub made with allowEval): { result, url, title }.
    evaluate: (code, lane = 0) => call({ action: "evaluate", code: String(code || ""), ...(Number.isInteger(lane) && lane > 0 ? { lane } : {}) }),
    // CODER'S CLAUDE-IN-CHROME STEPS (a hub made with allowEval): one op in a tab; a page step comes back as act's does.
    cc: async (op, args = {}, lane = 0) => {
      const r = await call({ ...(args && typeof args === "object" ? args : {}), action: "cc", op: String(op || ""), ...(Number.isInteger(lane) && lane > 0 ? { lane } : {}) });
      if (typeof r.text === "string") { const shot = typeof r.shot === "string" ? r.shot : ""; return { ...r, text: r.text, shot, thumb: thumbOf(shot), ...handed(r) }; }
      return r;
    },
    describe: (ref, lane = 0) => call({ action: "describe", ...(ref ? { ref } : {}), ...(Number.isInteger(lane) && lane > 0 ? { lane } : {}) }),
    fill: ({ site = "", userRef = "", passRef, submitRef = "", username = "", password, secureOnly = false }) => call({ action: "fill", site, userRef, passRef, submitRef, username, password, secureOnly: secureOnly === true }),
    // THE OWNER'S CARD (2026-11-09): { site, numberRef, expRef?, monthRef?, yearRef?, cvcRef?, nameRef?, postalRef?, card }.
    fillCard: ({ site = "", card, numberRef, expRef = "", monthRef = "", yearRef = "", cvcRef = "", nameRef = "", postalRef = "" }) => call({ action: "fillCard", site, card, numberRef, expRef, monthRef, yearRef, cvcRef, nameRef, postalRef }),
    // A code from the private sign-in card (the audit, 2026-11-10), typed into the page's code field.
    fillCode: ({ site = "", codeRef, submitRef = "", code }) => call({ action: "fillCode", site, codeRef, submitRef, code }),
    // A password made for a new account (2026-11-12), typed into its field (and its confirm field), nothing sent.
    fillNew: ({ site = "", passRef, confirmRef = "", password, currentRef = "", current = "" }) => call({ action: "fillNew", site, passRef, confirmRef, password, ...(currentRef ? { currentRef, current } : {}) }),
    // ITS SIGN-INS (the audit, 2026-11-10): what to keep a copy of (cookies, each site's local storage), and one site's
    // taken away (the owner signs Gloopy out of it).
    state: () => call({ action: "state" }),
    signOut: ({ site = "" }) => call({ action: "signOut", site }),
    setScreen(s) { screen = s; return this; },
    // CLOSED WELL (2026-12-24), before its computer goes to sleep or is updated: what it must keep is written down.
    quit: async () => { if (!(await ask(sock, "/ping", {}, 1000)).ok) return; await ask(sock, "/quit", {}, 5000); for (let i = 0; i < 25 && (await ask(sock, "/ping", {}, 500)).ok; i++) await new Promise((ok) => setTimeout(ok, 200)); },
    // Only when it is running already (no browser is started to be told nothing).
    running: async () => !!(await ask(sock, "/ping", {}, 2000)).ok,
    // THE OWNER'S LIVE VIEW: { shot, hash, url, title } (or { same: true } when unchanged since `since`); { off: true } when
    // the browser is not running (it is not started for a look).
    screen: async ({ since = "", wait = 0, lane = 0 } = {}) => { const w = Math.max(0, Math.min(CAST_WAIT_MS, Number(wait) || 0)); const r = await ask(sock, "/screen", { since: String(since || "").slice(0, 40), ...(w ? { wait: w } : {}), ...(Number.isInteger(lane) && lane > 0 && lane <= LANES_MAX ? { lane } : {}) }, 10_000 + w); if (r && r.down) return { off: true }; if (r && r.error) throw new Error(r.error); return r; },
    // THE OWNER TAKES OVER: the browser started if it is not running, then the page as it is.
    wake: async () => { const p = await ask(sock, "/ping", {}, 2000); if (!p || !p.ok) await start(); const r = await ask(sock, "/screen", {}, 10_000); if (r && (r.down || r.error)) throw new Error(r.error || "the browser stopped answering"); return r; },
    // While the owner has the whole screen (gloopy-screen.mjs), and which tab they left in front when they give it back; and
    // what the view says about the page, without its picture. Neither starts a browser.
    hand: async (on, title = "") => { if ((await ask(sock, "/ping", {}, 2000)).ok) await call({ action: "hand", on: on === true, title: String(title).slice(0, 500) }); },
    where: async () => { const r = await ask(sock, "/screen", { bare: true }, 5000); return r && !r.down && !r.error ? r : {}; },
    // The owner's own click, typing, key, scroll or Back; then the page as it is.
    // (`lane`: in one of Coder's own tabs, 2027-01-01.)
    input: (x, lane = 0) => call({ action: "input", ...checkInput(x), ...(Number.isInteger(lane) && lane > 0 && lane <= LANES_MAX ? { lane } : {}) }),
    // What is inside a box the owner marked on the page (dots' annotations): { x, y, w, h } in the screenshot's pixels.
    area: ({ x, y, w, h }) => call({ action: "area", x, y, w, h }),
    // Teach a task (Grok Bot's): on, then off (the owner's steps written down).
    teach: (on) => call({ action: "teach", on: on === true }),
    // HARDWARE SECURITY KEYS (2026-11-11): the owner's answer to the page waiting for their key (`credential`, what their
    // key signed on their computer, or `skip`), for the site it asked on.
    keyAnswer: ({ site = "", credential = null, skip = false } = {}) => call({ action: "keyAnswer", site: String(site), ...(skip === true ? { skip: true } : { credential }) }),
  };
}

if (process.argv[1] && import.meta.url === "file://" + process.argv[1] && process.argv[2] === "serve") {
  serve(process.argv[3]).catch((e) => { console.error("gloopy browser: " + String((e && e.message) || e)); process.exit(1); });
}
