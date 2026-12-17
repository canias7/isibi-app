// VOICE MODE FROM ANYWHERE ON THE COMPUTER (owner, 2026-12-17; docs/future-changes.md, the approved plan).
// The person presses the voice key anywhere (voice-key.js); a black sound wave comes up above the Dock with the screen going
// dark from the bottom, and they talk. The voice doesn't write code: it hands work to Coder's local chats, watches them and
// reports back out loud. The bubble stays up until the person closes it (the key again, or Esc).
//
// This file is the main process's part:
//   - The settings (userData/voice.json): on/off, the key, the voice, speed, volume, the voice model, "Always connected".
//   - The overlay window (voice.html): transparent, frameless, on top of everything, on the screen with the mouse, clicks going
//     through it except on its controls, never taking the focus from the app in front.
//   - The bridge to the page, which holds the chats: tool calls, the short-lived voice token, the right side's settings
//     (model, effort, mode: the message box's own), and the chats' news ("finished", "failed", "needs you") for reports.
// The xAI key never comes to this computer: the page asks Coder's Worker for a token that works for one connection only
// (src/coder-voice-live.mjs), and that is handed to the overlay.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const L = require("./voice-logic");
const { KEY_CHOICES, validAccelerator } = require("./voice-key");

const DEFAULTS = Object.freeze({ enabled: true, key: "doubleShift", custom: "", voice: L.DEFAULT_VOICE, voiceModel: "grok-voice-latest", speed: 1, volume: 80, alwaysConnected: false, toldFallback: false });
/** How long the page has to answer a tool call or a token request. */
const PAGE_MS = 20_000;
/** At most this many reports wait to be said; older ones drop. */
const REPORTS_MAX = 20;

function cleanSettings(o) {
  const s = o && typeof o === "object" ? o : {};
  return {
    enabled: s.enabled !== false,
    key: KEY_CHOICES.includes(s.key) ? s.key : DEFAULTS.key,
    custom: validAccelerator(s.custom) ? String(s.custom) : "",
    voice: L.isVoice(s.voice) ? s.voice : DEFAULTS.voice,
    voiceModel: L.VOICE_MODELS.some((m) => m.id === s.voiceModel) ? s.voiceModel : DEFAULTS.voiceModel,
    speed: L.clampSpeed(s.speed == null ? 1 : s.speed),
    volume: L.clampVolume(s.volume == null ? DEFAULTS.volume : s.volume),
    alwaysConnected: s.alwaysConnected === true,
    toldFallback: s.toldFallback === true,
  };
}
function makeSettings(file, fsx = fs) {
  let cur = null;
  const read = () => { if (cur) return cur; try { cur = cleanSettings(JSON.parse(fsx.readFileSync(file, "utf8"))); } catch { cur = cleanSettings({}); } return cur; };
  return {
    get: () => ({ ...read() }),
    set(patch) {
      const p = patch && typeof patch === "object" ? patch : {};
      // (Only the known settings; a shortcut that isn't one is refused, not saved.)
      if ("custom" in p && p.custom && !validAccelerator(p.custom)) return { error: "That shortcut can't be used. Use one or more of Ctrl, Alt, Shift, Command with one key." };
      const allowed = ["enabled", "key", "custom", "voice", "voiceModel", "speed", "volume", "alwaysConnected", "toldFallback"];
      const next = cleanSettings({ ...read(), ...Object.fromEntries(Object.entries(p).filter(([k]) => allowed.includes(k))) });
      if (next.key === "custom" && !next.custom) next.key = "doubleShift";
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
 * The chats as the voice knows them, and their news for it to say (owner, 2026-12-17). The page sends each chat's state on
 * change ({ chat, title, status: "working"|"waiting"|"idle"|"failed", card?, why?, open? }).
 *   - Said unasked: "needs you" for any chat; "finished" and "failed" for the chats the voice started or worked with
 *     (`track`), never progress.
 *   - `board()`: every chat for the status board (voice-board.js), with whether its ending was told yet (`unseen`).
 *   - `take()`: the waiting news, emptied.
 */
function makeReports({ now = () => Date.now() } = {}) {
  const chats = new Map();
  const tracked = new Set();
  let q = [];
  return {
    track(chat) { if (chat) tracked.add(String(chat)); },
    tracked: (chat) => tracked.has(String(chat || "")),
    note({ chat, title = "", status = "", card = null, why = "", open = false } = {}) {
      const id = String(chat || "");
      if (!id || !["working", "waiting", "idle", "failed"].includes(status)) return null;
      const before = chats.get(id) || null, was = before ? before.status : "";
      const t = now();
      const row = { chat: id, title: String(title || (before && before.title) || "").slice(0, 120), status, card: card || null, open: !!open, since: was === status && before ? before.since : t, endedAt: status === "idle" || status === "failed" ? (was === status && before ? before.endedAt : t) : 0, unseen: before ? before.unseen : false };
      if (status === "working" || status === "waiting") row.unseen = false;
      chats.set(id, row);
      if (status === was) return null;
      const name = row.title || "A chat";
      let line = null;
      if (status === "waiting") line = { chat: id, kind: "needs", text: name + " needs you" + (card && card.kind === "plan" ? ": its plan is ready" : card && card.what ? ": " + String(card.what).slice(0, 160) : ""), card: card || null };
      else if (status === "failed" && was) { row.unseen = true; if (tracked.has(id)) line = { chat: id, kind: "failed", text: name + " failed" + (why ? ": " + String(why).slice(0, 160) : "") }; }
      else if (status === "idle" && (was === "working" || was === "waiting")) { row.unseen = true; if (tracked.has(id)) line = { chat: id, kind: "finished", text: name + " finished" }; }
      if (line) { q.push(line); if (q.length > REPORTS_MAX) q = q.slice(-REPORTS_MAX); }
      return line;
    },
    /** The chat's ending was told (said, or read by the voice). */
    seen(chat) { const r = chats.get(String(chat || "")); if (r) r.unseen = false; },
    board: () => [...chats.values()].map((r) => ({ ...r })),
    take() { const out = q; q = []; for (const l of out) if (l.kind !== "needs") this.seen(l.chat); return out; },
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
function overlayOptions(bounds, preload) {
  return {
    ...bounds,
    show: false, frame: false, transparent: true, backgroundColor: "#00000000", hasShadow: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: true, title: "Go Farther voice",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload, partition: "persist:gofarther-voice", spellcheck: false },
  };
}

module.exports = { DEFAULTS, cleanSettings, makeSettings, makeTranscriptStore, makePastTalks, makePageBridge, makeReports, overlayBounds, overlayOptions, PAGE_MS, REPORTS_MAX };
