// ONE APP, THREE PLACES (2026-12-22): the app's layout, ON since 2026-12-23, behind ONE SWITCH. On, Go Farther opens as a normal
// window (Coder), with three tabs at the top of its sidebar: Mates, Screen control and Coder. Screen control is the voice
// view (voice.html); the other two are the window, whose page (gofarther.dev, coder/public/one-view.js) draws the icons and the
// Assistant's side. Off, the layout before it: the voice view is the app, and Coder is a small window in it.
//
// THE SWITCH is read here and nowhere else, once, at the start:
//   - the environment variable GOFARTHER_ONE_VIEW: "1" on, "0" off (it wins), or
//   - the file one-view.json in the app's data folder (userData): {"on": false} turns it off.
// No Electron in this file, so the tests run it.
"use strict";

const fs = require("node:fs");

/** What the page's preload is told with (webPreferences.additionalArguments), so the page knows before it draws anything. */
const PAGE_ARG = "--gf-one-view";

/** Whether the new layout is on: yes, unless it was turned off. A file that is missing, unreadable or says anything else changes nothing. */
function isOn({ env = {}, file = "" } = {}, fsx = fs) {
  const v = String(env.GOFARTHER_ONE_VIEW || "").trim();
  if (v === "1") return true;
  if (v === "0") return false;
  try { return JSON.parse(fsx.readFileSync(file, "utf8")).on !== false; } catch { return true; }
}

/** The places, left to right. "screen" is the voice view; the others are the window. */
const PLACES = ["assistant", "screen", "coder"];
const FIRST = "coder";
const isPlace = (p) => PLACES.includes(p);

/** The tabs at the page's own size (coder/public/one-view.css): their height, the gap, and the width of one. */
const HIGH = 44, GAP = 6, WIDE = (276 - 84 - 2 * GAP) / 3;

/**
 * WHERE THE ICONS GO IN THE VOICE VIEW: the same place on the screen as in the window, so they don't jump when switching.
 * `content`: the window's inside on the screen; `rect`: the first of them in the page, { x, y, w } in the page's points; `zoom`: the page's;
 * `display`: the voice view's screen. → { x, y, k, w } in the voice view's points, k the scale, w one tab's width before it. Moved only as far as it must be
 * when the window is partly off the screen or so low or far right that they would sit on the voice view's own controls: its
 * little menu at the left edge, the wave's row at the bottom, the ✕ at the top right.
 */
function squaresAt({ content = null, rect = null, zoom = 1, display }) {
  const k = Math.max(0.5, Math.min(2, Number(zoom) || 1));
  const r = rect || { x: 16, y: 16 }, one = r.w > 0 ? Math.max(30, Math.min(120, r.w)) : WIDE;
  const w = (one * PLACES.length + GAP * (PLACES.length - 1)) * k, h = HIGH * k;
  const W = display.width, H = display.height;
  const c = content || { x: display.x + (W - 1280) / 2, y: display.y + (H - 800) / 2 };
  let x = c.x - display.x + r.x * k, y = c.y - display.y + r.y * k;
  x = Math.max(8, Math.min(W - w - 8, x)); y = Math.max(8, Math.min(H - 260 - h, y));
  // (The little menu, 24 to 84 across, about 320 high in the middle, and its panels beside it.)
  if (x < 340) y = Math.min(y, Math.max(8, H / 2 - 190 - h));
  if (y < 62 && x + w > W - 62) x = W - 62 - w;
  return { x: Math.round(x), y: Math.round(y), k, w: Math.round(one * 10) / 10 };
}

module.exports = { PAGE_ARG, isOn, PLACES, FIRST, isPlace, HIGH, GAP, WIDE, squaresAt };
