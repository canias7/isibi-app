// THE WINDOW'S PAGE: ITS ZOOM, AND WHICH CHAT IT GOES TO WITH THE VOICE. The rules with no screen, so the tests run them.
"use strict";

/**
 * THE PAGE'S ZOOM: full size (1), and the person's own steps (Ctrl/Cmd +, Ctrl/Cmd −, back with Ctrl/Cmd 0): 0.1 each, never under
 * 0.5 nor over 2, kept with the window's place (`zoomOffset`).
 */
const ZOOM_MIN = 0.5, ZOOM_MAX = 2, ZOOM_STEP = 0.1;
const r2 = (v) => Math.round(v * 100) / 100;
const clampZoom = (z) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
/** A saved offset made sane (a number of steps, at most ±1.5). */
function zoomOffsetOf(v) { const n = Number(v); return Number.isFinite(n) ? r2(Math.max(-1.5, Math.min(1.5, n))) : 0; }
/** The page's zoom: full size plus the person's offset. */
const pageZoom = (offset) => r2(clampZoom(1 + zoomOffsetOf(offset)));
/** The zoom an app from before 2026-12-23 gave its small window by its width (window-state.js carriedState): half size at 420 and
 *  narrower, rising to full size at 1100, and full size when it filled the screen. */
function oldZoom(width, maximized) {
  const w = Number(width);
  if (maximized || w >= 1100) return 1;
  return w > 420 ? r2(ZOOM_MIN + (1 - ZOOM_MIN) * (w - 420) / (1100 - 420)) : ZOOM_MIN;
}
/**
 * The zoom key in a keyboard event (Electron's `input`, from before-input-event): "in", "out", "reset" or "". The Mac's Cmd,
 * Ctrl elsewhere; + is also = (the same key without Shift) and the number pad's.
 */
function zoomKey(input, mac) {
  const i = input || {};
  if (i.type !== "keyDown" || i.alt || !(mac ? i.meta && !i.control : i.control && !i.meta)) return "";
  const k = String(i.key || ""), c = String(i.code || "");
  if (k === "+" || k === "=" || c === "NumpadAdd") return "in";
  if (k === "-" || k === "_" || c === "NumpadSubtract") return "out";
  if ((k === "0" || c === "Digit0" || c === "Numpad0") && !i.shift) return "reset";
  return "";
}
/** The offset after the person's zoom `action` ("in", "out", "reset"): one step, stopping where the zoom stops (so a step back from
 *  the edge always changes it). */
function zoomAfter(offset, action) {
  const off = zoomOffsetOf(offset);
  if (action === "reset") return 0;
  if (action !== "in" && action !== "out") return off;
  return zoomOffsetOf(clampZoom(r2(pageZoom(off) + (action === "in" ? ZOOM_STEP : -ZOOM_STEP))) - 1);
}

/**
 * THE PAGE FOLLOWS THE VOICE'S CHAT (2026-12-20): when the voice starts a chat or talks in another, the page goes to that chat, so
 * the person can watch it live. `live()`: the page is up (the window stays as it is, never brought up). `show(chat)` → a promise
 * of the page's answer ({ ok }). While the page isn't up nothing opens: the chat is kept, and shown when it is up again (`ready()`,
 * on the page's next news). A kept chat is tried at most FOLLOW_TRIES times.
 */
// (`at`: when the person asked. The page says no, `moved`, when they opened another chat themself since: a kept chat, shown late,
//  took them out of the one they had just opened. 2026-12-22.)
const FOLLOW_TRIES = 20;
function makeChatFollow({ live = () => false, show = async () => null } = {}) {
  let pending = "", tries = 0, busy = false, asked = 0;
  const go = (chat) => {
    busy = true;
    return Promise.resolve().then(() => show(chat, asked)).catch(() => null).then((r) => {
      busy = false;
      if (r && r.ok) { if (pending === chat) { pending = ""; tries = 0; } return true; }
      if (!pending) { pending = chat; tries = 0; }
      return false;
    });
  };
  return {
    /** The voice's chat changed to `chat`: shown now when the page is up, else kept. → a promise of whether it showed. */
    follow(chat, at = Date.now()) {
      const id = String(chat || "");
      if (!id) return Promise.resolve(false);
      pending = id; tries = 0; asked = at;
      if (!live()) return Promise.resolve(false);
      return go(id);
    },
    /** The page has news (it is up): a kept chat is shown now. */
    ready() {
      if (!pending || busy || !live()) return Promise.resolve(false);
      if (++tries > FOLLOW_TRIES) { pending = ""; tries = 0; return Promise.resolve(false); }
      return go(pending);
    },
    pending: () => pending,
  };
}

module.exports = { ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, zoomOffsetOf, pageZoom, oldZoom, zoomKey, zoomAfter, FOLLOW_TRIES, makeChatFollow };
