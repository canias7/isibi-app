// VOICE MODE FROM ANYWHERE ON THE COMPUTER (owner, 2026-12-17; docs/future-changes.md, the approved plan).
// THE VOICE VIEW IS THE APP (owner, 2026-12-19): it opens when Go Farther starts and stays up; its ✕ quits Go Farther (the voice
// key, double Shift and Esc twice are gone). A black sound wave above the Dock with the screen going
// dark from the bottom, and they talk. The voice doesn't write code: it hands work to Coder's local chats, watches them and
// reports back out loud.
//
// This file is the main process's part:
//   - The settings (userData/voice.json): the voice, speed, volume, the voice model, "Always connected".
//   - The overlay window (voice.html): transparent, frameless, on top of everything, on the screen with the mouse, clicks going
//     through it except on its controls, never taking the focus from the app in front.
//   - The bridge to the page, which holds the chats: tool calls, the short-lived voice token, and the chats' states.
//   - ONE CHAT AT A TIME (owner, 2026-12-17): the voice talks in the picked chat (or New chat). Its right-side pills are that
//     chat's own model, effort and mode, kept here per chat (`picks`), never the message box's or another chat's. The picked
//     chat's answers, approvals and failures are retold in the voice's own words; another chat is only announced when it needs the person, unless
//     the person muted it (until the bubble closes).
// The xAI key never comes to this computer: the page asks Coder's Worker for a token that works for one connection only
// (src/coder-voice-live.mjs), and that is handed to the overlay.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const L = require("./voice-logic");
const { panelOptions } = require("./float");

// (No on/off and no key since 2026-12-19: the voice view is the app.)
const DEFAULTS = Object.freeze({ voice: L.DEFAULT_VOICE, voiceModel: "grok-voice-3.0", speed: 1, volume: 80, alwaysConnected: false });
/** At most this many chats keep their own voice settings (the oldest drop). */
const PICKS_MAX = 60;
const MODES = ["manual", "plan", "auto"];
/** How long the page has to answer a tool call or a token request. */
const PAGE_MS = 20_000;
/** At most this many reports wait to be said; older ones drop. */
const REPORTS_MAX = 20;

function cleanSettings(o) {
  const s = o && typeof o === "object" ? o : {};
  return {
    voice: L.isVoice(s.voice) ? s.voice : DEFAULTS.voice,
    voiceModel: L.VOICE_MODELS.some((m) => m.id === s.voiceModel) ? s.voiceModel : DEFAULTS.voiceModel,
    speed: L.clampSpeed(s.speed == null ? 1 : s.speed),
    volume: L.clampVolume(s.volume == null ? DEFAULTS.volume : s.volume),
    alwaysConnected: s.alwaysConnected === true,
  };
}
/** One chat's own model, effort and mode, or null when it isn't one. */
function cleanPick(p) {
  if (!p || typeof p !== "object") return null;
  const model = String(p.model || "").slice(0, 80), effort = String(p.effort || "").slice(0, 20), mode = MODES.includes(p.mode) ? p.mode : "";
  return model && effort && mode ? { model, effort, mode } : null;
}
/**
 * A CHAT'S SETTINGS CHANGED BY THE VOICE (change_settings, or start_chat's mode, model and effort, 2026-12-20): `cur` its settings
 * now, `a` what the voice asked ({ model, effort, mode }: any of them), `models` the page's list. A model is matched on its id or
 * the start of its name; Auto stays out while the person turned it off. → { pick, modelName } or { error }.
 */
function mergePick(cur, a, models, { autoOff = false } = {}) {
  const c = cur && typeof cur === "object" ? cur : {}, x = a && typeof a === "object" ? a : {};
  const list = Array.isArray(models) && models.length ? models : [];
  const m = x.model ? list.find((k) => k.id === x.model || String(k.name).toLowerCase().startsWith(String(x.model).toLowerCase())) : list.find((k) => k.id === c.model) || list[0];
  if (!m) return { error: "There is no model called " + String(x.model).slice(0, 40) + "." };
  const effs = m.efforts || [];
  // (One there isn't is said, never answered with ok and nothing changed. 2026-12-26.)
  if (x.effort && !effs.includes(x.effort)) return { error: "There is no effort called " + String(x.effort).slice(0, 40) + " for " + m.name + ". It has: " + effs.join(", ") + "." };
  if (x.mode && !MODES.includes(x.mode)) return { error: "There is no mode called " + String(x.mode).slice(0, 40) + ". It is manual, plan or auto." };
  const effort = x.effort && effs.includes(x.effort) ? x.effort : effs.includes(c.effort) ? c.effort : m.effort || c.effort;
  const mode = MODES.includes(x.mode) && !(x.mode === "auto" && autoOff) ? x.mode : MODES.includes(c.mode) ? c.mode : "manual";
  return { pick: { model: m.id, effort, mode }, modelName: m.name, ...(x.mode === "auto" && autoOff ? { note: "Auto is turned off on this computer, so the mode stays as it was." } : {}) };
}
/** Whether `a` asks for any setting (start_chat's optional mode, model and effort). */
const asksPick = (a) => !!a && typeof a === "object" && ["model", "effort", "mode"].some((k) => typeof a[k] === "string" && a[k].trim() !== "");
/**
 * THE PILLS ARE THE PICKED CHAT'S OWN (owner, 2026-12-17): each chat's model, effort and mode as the voice uses them, and
 * New chat's (what the next chat the voice starts will use). Kept on this computer (userData/voice-picks.json). Nothing here
 * is the message box's, so typing and talking never change each other's settings.
 */
function makePicks(file, fsx = fs) {
  let cur = null;
  const read = () => {
    if (cur) return cur;
    try { const j = JSON.parse(fsx.readFileSync(file, "utf8")); cur = { new: cleanPick(j.new), chats: Object.fromEntries(Object.entries(j.chats && typeof j.chats === "object" ? j.chats : {}).map(([k, v]) => [k, cleanPick(v)]).filter(([k, v]) => k && v)) }; } catch { cur = { new: null, chats: {} }; }
    return cur;
  };
  const write = () => { try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify(cur)); } catch { /* this run only */ } };
  return {
    /** The chat's own (or New chat's for ""), or null when it has none yet. */
    get(chat) { const r = read(); return chat ? (r.chats[chat] ? { ...r.chats[chat] } : null) : r.new ? { ...r.new } : null; },
    set(chat, p) {
      const c = cleanPick(p);
      if (!c) return null;
      const r = read();
      if (chat) { delete r.chats[chat]; r.chats[chat] = c; const ks = Object.keys(r.chats); for (const k of ks.slice(0, Math.max(0, ks.length - PICKS_MAX))) delete r.chats[k]; }
      else r.new = c;
      write();
      return { ...c };
    },
    /** New chat's settings become the chat it started (that chat keeps them from then on). */
    adopt(chat) { const r = read(); if (chat && r.new) { r.chats[chat] = { ...r.new }; write(); } },
  };
}
function makeSettings(file, fsx = fs) {
  let cur = null;
  const read = () => { if (cur) return cur; try { cur = cleanSettings(JSON.parse(fsx.readFileSync(file, "utf8"))); } catch { cur = cleanSettings({}); } return cur; };
  return {
    get: () => ({ ...read() }),
    set(patch) {
      const p = patch && typeof patch === "object" ? patch : {};
      // (Only the known settings.)
      const allowed = ["voice", "voiceModel", "speed", "volume", "alwaysConnected"];
      const next = cleanSettings({ ...read(), ...Object.fromEntries(Object.entries(p).filter(([k]) => allowed.includes(k))) });
      cur = next;
      try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify(next)); } catch { /* this run only */ }
      return { ...next };
    },
  };
}

/**
 * The bridge to the page: `send(op, args)` posts { id, op, args } on "voice:cmd"; the page answers with `reply(id, value)`.
 * No page (window closed, not signed in): null at once.
 */
function makePageBridge({ post, ms = PAGE_MS, unref = true }) {
  let n = 0;
  const waiting = new Map();
  return {
    ask(op, args = {}) {
      const id = "v" + (++n);
      return new Promise((ok) => {
        if (!post({ id, op: String(op), args })) return ok(null);
        const t = setTimeout(() => { waiting.delete(id); ok(null); }, ms);
        if (unref && typeof t.unref === "function") t.unref();
        waiting.set(id, (v) => { clearTimeout(t); ok(v); });
      });
    },
    reply(id, value) { const w = waiting.get(String(id || "")); if (!w) return false; waiting.delete(String(id)); w(value === undefined ? null : value); return true; },
    pending: () => waiting.size,
  };
}

/**
 * The chats as the voice knows them, and what it says unasked (owner, 2026-12-17: ONE CHAT AT A TIME). The page sends each
 * chat's state on change ({ chat, title, status: "working"|"waiting"|"idle"|"failed", card?, why?, open? }).
 *   - The picked chat (`setTarget`): its approvals and plans ("needs"), its answer when a turn ends ("answer") and its
 *     failure ("failed") are retold in the voice's own words.
 *   - Any other chat: only "needs you" ("alert"), said once, and never for a chat the person muted (`mute`, until the bubble
 *     closes: `unmuteAll`). Finished and failed in other chats stay quiet.
 *   - `board()`: every chat for the status board (voice-board.js), with whether its ending was told yet (`unseen`).
 *   - `take()`: the waiting news, emptied. `alerts()`: the other chats waiting for the person now (not muted).
 */
// (ANOTHER CHANGE TO THE SAME FILE, live test 2026-12-20: in Manual mode a scoreboard took several separate edits of game.html,
//  each card said "Change the file game.html", and the voice said "It's looping on that same approval". Each chat keeps the file
//  cards of its current turn (`files`: what → their cards' ids, cleared when the turn ends), so a later card says which change it
//  is: `again` { file, n }, voice-logic.js againWords.)
const FILE_TOOLS = new Set(["write", "edit", "multiedit", "notebookedit", "notebook_edit"]);
/** The file a card changes, when it is a file change of Coder's own (not a helper's): its `what`. "" otherwise. */
const cardFile = (card) => (card && card.kind !== "plan" && !card.agent && FILE_TOOLS.has(String(card.tool || "").toLowerCase()) ? String(card.what || "").trim().slice(0, 300) : "");
/** The turn's file cards with this card counted: { files, again } (again only from the second change to one file). */
function countFile(files, card) {
  const f = cardFile(card), out = { ...(files || {}) };
  if (!f || !card.pid) return { files: out, again: null };
  const ids = (out[f] || []).slice();
  if (!ids.includes(card.pid)) ids.push(card.pid);
  out[f] = ids.slice(-50);
  const n = ids.indexOf(card.pid) + 1;
  return { files: out, again: n >= 2 ? { file: f.split(/[\\/]/).pop(), n } : null };
}
function makeReports({ now = () => Date.now() } = {}) {
  const chats = new Map();
  const muted = new Set();
  let q = [], target = "";
  return {
    setTarget(chat) {
      target = String(chat || ""); q = q.filter((l) => l.kind === "alert" ? l.chat !== target : l.chat === target);
      // (Switched to a chat that waits for the person: its approval or plan is asked out loud now, as if it had just come. 2026-12-18.)
      const r = target ? chats.get(target) : null;
      if (r && r.status === "waiting" && !q.some((l) => l.kind === "needs")) {
        const name = r.title || "A chat", card = r.card || null;
        const again = countFile(r.files, card).again;
        q.push({ chat: target, kind: "needs", title: name, text: name + " needs you" + (card && card.kind === "plan" ? ": its plan is ready" : card && card.what ? ": " + String(card.what).slice(0, 160) : ""), card, ...(again ? { again } : {}) });
      }
    },
    target: () => target,
    mute(chat) { const id = String(chat || ""); if (!id) return false; muted.add(id); q = q.filter((l) => !(l.kind === "alert" && l.chat === id)); return true; },
    muted: (chat) => muted.has(String(chat || "")),
    unmuteAll() { muted.clear(); },
    note({ chat, title = "", status = "", card = null, why = "", open = false } = {}) {
      const id = String(chat || "");
      if (!id || !["working", "waiting", "idle", "failed"].includes(status)) return null;
      const before = chats.get(id) || null, was = before ? before.status : "";
      const t = now();
      const row = { chat: id, title: String(title || (before && before.title) || "").slice(0, 120), status, card: card || null, open: !!open, since: was === status && before ? before.since : t, endedAt: status === "idle" || status === "failed" ? (was === status && before ? before.endedAt : t) : 0, unseen: before ? before.unseen : false };
      if (status === "working" || status === "waiting") row.unseen = false;
      // (The turn's file cards: kept while it runs or waits, cleared when it ends.)
      const counted = status === "waiting" ? countFile(before && before.files, card) : { files: status === "working" && before ? before.files || {} : {}, again: null };
      row.files = counted.files;
      chats.set(id, row);
      // (A card answered elsewhere, or a new card in the same chat: the waiting line goes or changes.)
      if (status !== "waiting") q = q.filter((l) => !(l.chat === id && (l.kind === "alert" || l.kind === "needs")));
      const newCard = status === "waiting" && was === "waiting" && before && before.card && card && before.card.pid !== card.pid;
      if (status === was && !newCard) return null;
      const name = row.title || "A chat";
      let line = null;
      if (id === target) {
        if (status === "waiting") line = { chat: id, kind: "needs", title: name, text: name + " needs you" + (card && card.kind === "plan" ? ": its plan is ready" : card && card.what ? ": " + String(card.what).slice(0, 160) : ""), card: card || null, ...(counted.again ? { again: counted.again } : {}) };
        else if (status === "failed" && was) line = { chat: id, kind: "failed", title: name, why: String(why || "").slice(0, 400), text: name + " failed" + (why ? ": " + String(why).slice(0, 160) : "") };
        else if (status === "idle" && (was === "working" || was === "waiting")) line = { chat: id, kind: "answer", title: name, text: name + " finished" };
      } else if (status === "waiting" && !muted.has(id)) line = { chat: id, kind: "alert", title: name, text: name + " needs you" };
      if ((status === "failed" || status === "idle") && was && was !== status) row.unseen = id !== target;
      if (line) { q = q.filter((l) => !(l.chat === id && l.kind === line.kind)); q.push(line); if (q.length > REPORTS_MAX) q = q.slice(-REPORTS_MAX); }
      return line;
    },
    /** The chat's ending was told (said, or read by the voice). */
    seen(chat) { const r = chats.get(String(chat || "")); if (r) r.unseen = false; },
    board: () => [...chats.values()].map(({ files, ...r }) => ({ ...r })),
    /** The other chats that need the person now, not muted, newest first. */
    alerts: () => [...chats.values()].filter((r) => r.status === "waiting" && r.chat !== target && !muted.has(r.chat)).sort((a, b) => b.since - a.since).map((r) => ({ chat: r.chat, title: r.title || "A chat" })),
    take() { const out = q; q = []; for (const l of out) if (l.kind !== "needs" && l.kind !== "alert") this.seen(l.chat); return out; },
    size: () => q.length,
  };
}

/**
 * THE TALK, KEPT ON THIS COMPUTER (the Transcript, owner 2026-12-17): the last VoiceLogic.TRANSCRIPT_MAX lines in
 * userData/voice-transcript.json, so it is there after the bubble closes and the next connection's summary has it.
 * Never sent anywhere but in that summary to the voice model.
 */
function makeTranscriptStore(file, fsx = fs) {
  let cur = null;
  const read = () => { if (cur) return cur; try { cur = L.cleanHistory(JSON.parse(fsx.readFileSync(file, "utf8")).history); } catch { cur = []; } return cur; };
  return {
    get: () => read().slice(),
    save(history) {
      cur = L.cleanHistory(history);
      try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify({ history: cur })); } catch { /* this run only */ }
      return cur.length;
    },
    clear() { return this.save([]); },
  };
}

/** PAST TALKS (owner, 2026-12-17): each finished talk's short summary (voice-board.js pastSummary), the last 30, on this computer. */
function makePastTalks(file, fsx = fs) {
  let cur = null;
  const read = () => { if (cur) return cur; try { const j = JSON.parse(fsx.readFileSync(file, "utf8")); cur = Array.isArray(j.talks) ? j.talks.filter((x) => x && typeof x.text === "string").slice(-30) : []; } catch { cur = []; } return cur; };
  return {
    get: () => read().slice(),
    add(t) {
      if (!t || typeof t.text !== "string" || !t.text) return false;
      cur = [...read(), { at: Number(t.at) || Date.now(), text: t.text.slice(0, 600) }].slice(-30);
      try { fsx.mkdirSync(path.dirname(file), { recursive: true }); fsx.writeFileSync(file, JSON.stringify({ talks: cur })); } catch { /* this run only */ }
      return true;
    },
  };
}

/** Where the overlay goes: the whole screen the mouse is on (its bounds, Dock and taskbar included). */
function overlayBounds(screen) {
  const pt = screen.getCursorScreenPoint();
  const d = screen.getDisplayNearestPoint(pt);
  return { ...d.bounds };
}

/** The overlay window's options. */
function overlayOptions(bounds, preload, platform = process.platform) {
  return {
    ...bounds,
    // (A panel on a Mac, 2026-12-21, float.js: over full-screen apps without hiding Go Farther's Dock icon.)
    ...panelOptions(platform),
    show: false, frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: true, title: "Go Farther voice",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload, partition: "persist:gofarther-voice", spellcheck: false },
  };
}

module.exports = { DEFAULTS, cleanSettings, makeSettings, cleanPick, mergePick, asksPick, makePicks, PICKS_MAX, makeTranscriptStore, makePastTalks, makePageBridge, makeReports, countFile, cardFile, overlayBounds, overlayOptions, PAGE_MS, REPORTS_MAX };
