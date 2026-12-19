// THE WORDS THE VOICE SHOULD HEAR RIGHT (owner, 2026-12-19: live tests heard "chat" as "cat", "cherries" as "carries" and
// "Go Farther" as "Godfather"). xAI's speech recognition takes up to 100 keyterms (audio.input.transcription.keyterms, each up
// to 50 characters: voice-logic.js KEYTERMS_MAX, KEYTERM_LEN). They are sent on each connection and on each chat switch.
//   - A short base list, always first: the app's own names and common coding words.
//   - Learned terms, per person, kept only on this computer (the app's userData, voice-terms.json), each with a count and the
//     time it was last used: the chats' titles, folder and repository names, file names in the open chat's folder (its top level
//     and its recently changed files, not the whole tree), the apps on computer control's Limited list and the apps it used,
//     words that come back in the person's own words (names, CamelCase, identifiers, in at least 2 of their messages), and
//     corrections ("no, I said X", "not Y, X"), which count extra.
//   - The best are picked by a score (how often + how recently), the base list first, deduped without regard to case.
// Nothing here goes on the network.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MAX = 100, LEN = 50;
/** Always sent, first (kept short: names and the coding words the voice hears most). */
const BASE_TERMS = Object.freeze(["Go Farther", "Coder", "chat", "voice", "Screen control", "commit", "branch", "repo", "repository", "pull request", "deploy", "npm", "API", "TypeScript", "JavaScript", "React", "Python", "terminal", "localhost", "GitHub", "README", "JSON"]);
const DAY = 24 * 60 * 60 * 1000;
const STORE_MAX = 400, CAND_MAX = 400, MSG_TERM_AT = 2, FIX_BOOST = 3, FILES_MAX = 30;

const clean = (x) => String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, LEN).trim();
const keyOf = (t) => t.toLowerCase();

/** A term's score: how often (a log, so a title seen daily doesn't swamp the rest) + how recent (halves each week) + a correction's boost. */
function score(e, now) {
  const age = Math.max(0, now - Number(e.at || 0)) / DAY;
  return Math.log2(1 + Number(e.n || 0)) + 3 * Math.pow(0.5, age / 7) + Number(e.boost || 0);
}

// (Common words that start sentences or are capitalised without being names, left out of the learned words.)
const COMMON = new Set("i i'm i'll i've i'd a an the and or but so if then than that this these those it its it's is are was were be been am do does did done can could will would should shall may might must have has had not no yes ok okay please thanks thank you your yours we our us they them their he she him her his hers me my mine what which who whom whose when where why how all any some every each both few more most other such only own same too very just also now here there about after again against before below between into through during under until while with without from for of on off out over to up down in at by as hey hi hello well right sure yeah yep nope let lets let's make go get put add open close show tell send start stop run fix use try want need like look see say said say know think mean one two three first last next new old good bad sorry wait actually maybe really today tomorrow yesterday monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december".split(" "));

/**
 * The notable words of one message: CamelCase, identifiers (snake_case, a dot or digit inside, kebab-case), short all-caps
 * names, and capitalised words that don't start a sentence and aren't common words. Each counted once per message.
 */
function notableWords(text) {
  const out = new Map();
  const s = String(text || "");
  const re = /[\p{L}\p{N}][\p{L}\p{N}_.\-']*[\p{L}\p{N}]|[\p{L}]/gu;
  let m, prevEnd = 0;
  while ((m = re.exec(s))) {
    const w = m[0].replace(/^[.\-']+|[.\-']+$/g, "");
    const before = s.slice(prevEnd, m.index);
    const sentenceStart = prevEnd === 0 || /[.!?]\s*$/.test(before) || /\n/.test(before);
    prevEnd = m.index + m[0].length;
    if (w.length < 2 || w.length > LEN || /^\d+$/.test(w)) continue;
    const k = w.toLowerCase();
    if (COMMON.has(k)) continue;
    const camel = /[a-z][A-Z]/.test(w);
    const ident = /[_]/.test(w) || /[a-z]\.[a-z]/i.test(w) || /[a-z]-[a-z]/i.test(w) && /[A-Z_.]|\d/.test(w) || /[a-z]\d|\d[a-z]/i.test(w);
    const caps = /^[A-Z]{2,8}$/.test(w);
    const proper = /^[A-Z][a-z]/.test(w) && !sentenceStart;
    if (camel || ident || caps || proper) if (!out.has(k)) out.set(k, w);
  }
  return [...out.values()];
}

/**
 * CORRECTIONS in what the person said: "no, I said X", "I said X, not Y", "not Y, X", "I meant X", "it's X not Y". → [X] (up to
 * four words each, cleaned of trailing punctuation).
 */
function corrections(text) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  const out = [];
  const W = "([\\p{L}\\p{N}][\\p{L}\\p{N}'_.\\-]*(?: [\\p{L}\\p{N}][\\p{L}\\p{N}'_.\\-]*){0,3}?)";
  const pats = [
    new RegExp("\\b(?:no|nope)[,.]? (?:I said|I meant|I mean|it's|it is|I say) [\"“']?" + W + "[\"”']?(?=[,.!?;]|$| not\\b)", "giu"),
    new RegExp("\\bI said [\"“']?" + W + "[\"”']?,? not\\b", "giu"),
    new RegExp("\\bnot [\"“']?[\\p{L}\\p{N}'_.\\-]+(?: [\\p{L}\\p{N}'_.\\-]+){0,2}?[\"”']?, (?:but |I said |I meant )?[\"“']?" + W + "[\"”']?(?=[,.!?;]|$)", "giu"),
    new RegExp("\\bI meant [\"“']?" + W + "[\"”']?(?=[,.!?;]|$| not\\b)", "giu"),
  ];
  for (const re of pats) { let m; while ((m = re.exec(s))) { const x = clean(m[1].replace(/[.,!?;:'"]+$/, "").replace(/^(?:the|a|an) /i, "")); if (x && !COMMON.has(x.toLowerCase())) out.push(x); } }
  const seen = new Set();
  return out.filter((x) => { const k = keyOf(x); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** File names worth hearing in a project folder: its top level, and its most recently changed files one level down. */
function folderFiles(dir, { fsx = fs, max = FILES_MAX } = {}) {
  if (!dir) return [];
  const skip = (n) => n.startsWith(".") || n === "node_modules" || n === "dist" || n === "build" || n === "vendor" || n === "__pycache__";
  let top = [];
  try { top = fsx.readdirSync(dir, { withFileTypes: true }).filter((d) => !skip(d.name)); } catch { return []; }
  const names = top.map((d) => d.name).sort().slice(0, Math.ceil(max / 2));
  const recent = [];
  for (const d of top.filter((x) => x.isDirectory()).slice(0, 20)) {
    let xs = [];
    try { xs = fsx.readdirSync(path.join(dir, d.name), { withFileTypes: true }); } catch { continue; }
    for (const f of xs.slice(0, 100)) {
      if (!f.isFile() || skip(f.name)) continue;
      try { recent.push({ name: f.name, at: fsx.statSync(path.join(dir, d.name, f.name)).mtimeMs }); } catch { /* gone */ }
    }
  }
  for (const d of top.filter((x) => x.isFile())) { try { recent.push({ name: d.name, at: fsx.statSync(path.join(dir, d.name)).mtimeMs }); } catch { /* gone */ } }
  recent.sort((a, b) => b.at - a.at);
  const out = [], seen = new Set();
  for (const n of [...names, ...recent.map((x) => x.name)]) { const k = n.toLowerCase(); if (seen.has(k) || n.length > LEN) continue; seen.add(k); out.push(n); if (out.length >= max) break; }
  return out;
}

/**
 * The learned terms, kept in `file`: { terms: { key: { t, n, at, boost, src } }, cand: { key: { t, msgs, at } }, scannedAt }.
 * `seen(list, src)` counts a term at most once a day (titles and folders are seen at every connection); `message(text, at)`
 * learns from one of the person's messages; `pick()` → up to 100 terms, the base list first.
 */
function makeTermStore(file, { now = () => Date.now(), fsx = fs } = {}) {
  let data = null;
  const load = () => {
    if (data) return data;
    try { const d = JSON.parse(fsx.readFileSync(file, "utf8")); data = { terms: d && typeof d.terms === "object" && d.terms ? d.terms : {}, cand: d && typeof d.cand === "object" && d.cand ? d.cand : {}, scannedAt: Number(d && d.scannedAt) || 0 }; }
    catch { data = { terms: {}, cand: {}, scannedAt: 0 }; }
    return data;
  };
  const trim = (o, n, f) => { const ks = Object.keys(o); if (ks.length <= n) return; ks.sort((a, b) => f(o[b]) - f(o[a])).slice(n).forEach((k) => delete o[k]); };
  const save = () => {
    const d = load(), t = now();
    trim(d.terms, STORE_MAX, (e) => score(e, t));
    trim(d.cand, CAND_MAX, (e) => Number(e.at || 0));
    try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify(d)); } catch { /* kept in memory */ }
  };
  function bump(t, src, { boost = 0, daily = false } = {}) {
    const x = clean(t);
    if (!x || x.length < 2) return false;
    const d = load(), k = keyOf(x), at = now();
    const e = d.terms[k] || (d.terms[k] = { t: x, n: 0, at: 0, src });
    if (daily && e.n > 0 && at - Number(e.at || 0) < DAY) { return false; }
    e.n = Number(e.n || 0) + 1; e.at = at; if (!e.t) e.t = x; if (src) e.src = src;
    if (boost) e.boost = Math.min(9, Number(e.boost || 0) + boost);
    return true;
  }
  return {
    /** Terms the app knows of now (titles, folders, files, apps): each counted at most once a day. */
    seen(list, src = "") { let ch = false; for (const t of Array.isArray(list) ? list : []) ch = bump(t, src, { daily: true }) || ch; if (ch) save(); },
    /** One of the person's messages: corrections at once (boosted), other notable words once they are in MSG_TERM_AT messages. */
    message(text, at = now()) {
      const d = load();
      for (const x of corrections(text)) bump(x, "fix", { boost: FIX_BOOST });
      for (const w of notableWords(text)) {
        const k = keyOf(w);
        if (d.terms[k]) { bump(w, d.terms[k].src || "said"); continue; }
        const c = d.cand[k] || (d.cand[k] = { t: w, msgs: 0, at: 0 });
        c.msgs++; c.at = Number(at) || now(); c.t = w;
        if (c.msgs >= MSG_TERM_AT) { delete d.cand[k]; const e = d.terms[k] = { t: w, n: c.msgs - 1, at: 0, src: "said" }; bump(e.t, "said"); }
      }
      save();
    },
    /** The person's lines in the voice's transcript not read yet (each `at` after the last one read). */
    scan(history) {
      const d = load(); let last = d.scannedAt;
      for (const h of Array.isArray(history) ? history : []) {
        const at = Number(h && h.at) || 0;
        if (!h || h.who !== "person" || at <= d.scannedAt) continue;
        this.message(h.text, at); if (at > last) last = at;
      }
      if (last !== d.scannedAt) { d.scannedAt = last; save(); }
    },
    /** Up to `max` terms: the base list, then the learned ones by score; ≤ 50 characters each; no repeats, whatever the case. */
    pick(extra = [], max = MAX) { return pickTerms(load().terms, { extra, now: now(), max }); },
    all() { return JSON.parse(JSON.stringify(load())); },
  };
}

/** The base list, then `extra` (what must be in now), then the learned terms by score; capped and deduped. */
function pickTerms(terms, { extra = [], now = Date.now(), max = MAX } = {}) {
  const learned = Object.values(terms || {}).filter((e) => e && e.t).sort((a, b) => score(b, now) - score(a, now)).map((e) => e.t);
  const out = [], seen = new Set();
  for (const x of [...BASE_TERMS, ...(Array.isArray(extra) ? extra : []), ...learned]) {
    const t = clean(x); const k = keyOf(t);
    if (!t || seen.has(k)) continue;
    seen.add(k); out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

module.exports = { MAX, LEN, BASE_TERMS, FIX_BOOST, MSG_TERM_AT, FILES_MAX, score, notableWords, corrections, folderFiles, makeTermStore, pickTerms };
