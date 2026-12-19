// THE VOICE KEY (owner, 2026-12-17): the key that opens and closes voice mode from anywhere on the computer.
//   - "doubleShift" (the default): a clean double tap of Shift: Shift pressed and released twice within TAP_GAP_MS, with no
//     other key in between and neither press held long. Typing capitals or ALL CAPS never fires it (another key comes
//     between). It needs a low-level key hook (uiohook-napi); on a Mac that needs the Accessibility permission. If the hook
//     can't start, or the permission isn't given, the fallback key is used and the person is told once.
//   - "combo": Option+Space (Mac) / Ctrl+Space (Windows), through Electron's globalShortcut.
//   - "custom": a shortcut the person recorded (an Electron accelerator such as "Alt+Shift+V").
//   ("Hold a key to talk" is listed as later.)
// NOTHING ABOUT KEYS IS KEPT OR SENT: the hook's events are looked at here and dropped; only "the tap happened" leaves this file.
// With the hook running, Esc closes the bubble too (the hook only watches: Esc still reaches the app in front).
"use strict";

/** Two taps' releases at most this far apart. */
const TAP_GAP_MS = 350;
/** A press held longer than this is not a tap. */
const TAP_HOLD_MS = 300;
const SHIFT_CODES = new Set([42, 54]); // uiohook: Shift, ShiftRight
const ESC_CODE = 1;
const ESC_TWICE_MS = 800; // (the second Esc within this long; computer control's own Esc twice uses the same gap)
const KEY_CHOICES = ["doubleShift", "combo", "custom"];
const comboFor = (platform = process.platform) => (platform === "darwin" ? "Alt+Space" : "Control+Space");
const comboLabel = (platform = process.platform) => (platform === "darwin" ? "Option+Space" : "Ctrl+Space");

/**
 * The double-Shift detector. `down(code, now)` and `up(code, now)` for every key; `up` returns true when the second clean
 * tap ends. Holding Shift repeats its key-down: those repeats are ignored.
 */
function makeDoubleTap({ gapMs = TAP_GAP_MS, holdMs = TAP_HOLD_MS } = {}) {
  let shiftDown = null, dirty = false, lastTapUp = 0;
  return {
    down(code, now) {
      if (SHIFT_CODES.has(code)) {
        if (shiftDown !== null) return false; // (a repeat while held)
        shiftDown = now; dirty = false;
        if (lastTapUp && now - lastTapUp > gapMs) lastTapUp = 0;
        return false;
      }
      // (Any other key: Shift+letter, typing; the taps start again.)
      dirty = true; lastTapUp = 0;
      return false;
    },
    up(code, now) {
      if (!SHIFT_CODES.has(code)) return false;
      const was = shiftDown; shiftDown = null;
      if (was === null || dirty || now - was > holdMs) { lastTapUp = 0; dirty = false; return false; }
      if (lastTapUp && now - lastTapUp <= gapMs) { lastTapUp = 0; return true; }
      lastTapUp = now;
      return false;
    },
  };
}

/** Whether a recorded shortcut is one Electron's globalShortcut can take: modifiers then one key, at least one modifier. */
function validAccelerator(s) {
  const parts = String(s || "").split("+").map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 4) return false;
  const MODS = new Set(["Command", "Cmd", "Control", "Ctrl", "CommandOrControl", "CmdOrCtrl", "Alt", "Option", "AltGr", "Shift", "Super", "Meta"]);
  const key = parts[parts.length - 1];
  if (!parts.slice(0, -1).every((p) => MODS.has(p))) return false;
  if (MODS.has(key)) return false;
  return /^([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Tab|Backspace|Delete|Insert|Return|Enter|Up|Down|Left|Right|Home|End|PageUp|PageDown|Escape|Esc|Plus|[`\-=[\];',./\\])$/.test(key);
}

/**
 * Starts and stops the key. `loadHook()` returns uiohook-napi's { uIOhook } or throws; `globalShortcut` is Electron's;
 * `trusted()` says whether the Mac's Accessibility permission is given (always true elsewhere).
 * `onToggle()` when the key fires; `onEscape()` for Esc (hook only); `onFallback(why)` once when Double Shift can't be used.
 */
function makeVoiceKey({ loadHook, globalShortcut, platform = process.platform, trusted = () => true, onToggle, onEscape = () => {}, onFallback = () => {}, now = () => Date.now() }) {
  let hook = null, hookOn = false, shortcut = "", using = "", escWanted = false;
  const tap = makeDoubleTap();
  // (ESC TWICE, as the guide says; live test 2026-12-18: one Esc anywhere, in vim or a dialog, closed the voice.)
  let lastEsc = -Infinity;
  function onDown(e) {
    if (e && e.keycode === ESC_CODE && escWanted) {
      const t = now();
      if (t - lastEsc <= ESC_TWICE_MS) { lastEsc = -Infinity; try { onEscape(); } catch { /* the bubble */ } } else lastEsc = t;
    }
    tap.down(e && e.keycode, now());
  }
  function onUp(e) { if (tap.up(e && e.keycode, now()) && using === "doubleShift") { try { onToggle(); } catch { /* the bubble */ } } }
  function stopHook() { if (hook && hookOn) { try { hook.removeListener("keydown", onDown); hook.removeListener("keyup", onUp); hook.stop(); } catch { /* gone */ } } hookOn = false; }
  function startHook() {
    if (platform === "darwin" && !trusted()) return "The Mac's Accessibility permission isn't on for Go Farther.";
    try {
      if (!hook) hook = loadHook().uIOhook;
      hook.on("keydown", onDown); hook.on("keyup", onUp); hook.start(); hookOn = true;
      return "";
    } catch (e) { hookOn = false; return "The key watcher could not start (" + String((e && e.message) || e).slice(0, 120) + ")."; }
  }
  function unregister() { if (shortcut) { try { globalShortcut.unregister(shortcut); } catch { /* gone */ } } shortcut = ""; }
  function register(acc) {
    try { if (globalShortcut.register(acc, () => { try { onToggle(); } catch { /* the bubble */ } })) { shortcut = acc; return true; } } catch { /* taken */ }
    return false;
  }
  return {
    /** Use `choice` ("doubleShift" | "combo" | "custom", with `custom` its accelerator). → { using, why } */
    apply({ enabled = true, choice = "doubleShift", custom = "" } = {}) {
      stopHook(); unregister(); using = "";
      if (!enabled) return { using: "", why: "" };
      if (choice === "doubleShift") {
        const why = startHook();
        using = "doubleShift";
        if (!why) return { using, why: "" };
        using = "";
        if (register(comboFor(platform))) using = "combo";
        try { onFallback(why); } catch { /* told once by the caller */ }
        return { using, why };
      }
      if (choice === "custom" && validAccelerator(custom)) {
        if (register(custom)) { using = "custom"; startEscOnly(); return { using, why: "" }; }
        return { using: "", why: "That shortcut is taken by another app." };
      }
      if (register(comboFor(platform))) { using = "combo"; startEscOnly(); return { using, why: "" }; }
      return { using: "", why: comboLabel(platform) + " is taken by another app." };
    },
    /** While the bubble is up, Esc closes it (watched through the hook when it runs). */
    escape(on) { escWanted = !!on; },
    using: () => using,
    hookRunning: () => hookOn,
    stop() { stopHook(); unregister(); using = ""; },
  };
  // (With a shortcut, the hook still watches Esc when it can start quietly; on a Mac without the permission it doesn't.)
  function startEscOnly() { if (platform === "darwin" && !trusted()) return; startHook(); }
}

module.exports = { makeDoubleTap, makeVoiceKey, validAccelerator, TAP_GAP_MS, TAP_HOLD_MS, KEY_CHOICES, comboFor, comboLabel, SHIFT_CODES, ESC_CODE, ESC_TWICE_MS };
