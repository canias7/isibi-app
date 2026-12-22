"use strict";
// THE MAIN WINDOW'S SIZE AND PLACE AFTER A RESTART (2026-12-11, live in the desktop app: after a restart the window came up
// 640x520 and the sidebar was hidden). A saved size smaller than the window's least, or a place on no screen, is not used:
// the window opens at the default size, centred. The least width keeps the sidebar showing beside the chat.
const DEFAULT_W = 1280, DEFAULT_H = 800, MIN_W = 960, MIN_H = 600;

/** `st`: the saved { x, y, width, height, maximized }; `areas`: each screen's work area { x, y, width, height }. */
function windowBounds(st, areas) {
  const s = st && typeof st === "object" ? st : {};
  const list = Array.isArray(areas) && areas.length ? areas : [];
  const num = (v) => Number.isFinite(v) ? Math.round(v) : NaN;
  let width = num(s.width), height = num(s.height), x = num(s.x), y = num(s.y);
  if (!(width >= MIN_W) || !(height >= MIN_H)) { width = DEFAULT_W; height = DEFAULT_H; x = NaN; y = NaN; }
  // On a screen: the window's top-left part (100 x 50) must be inside one screen's work area, else it is centred.
  const on = Number.isFinite(x) && Number.isFinite(y) && list.find((a) => x + 100 > a.x && x < a.x + a.width && y >= a.y - 10 && y + 50 < a.y + a.height);
  const area = on || list[0];
  // (The least size is never more than the screen has: a small screen with large scaling has under 600 points of height, and the
  //  window's bottom, with the message box, was past its edge and couldn't be pulled in. 2026-12-22.)
  const minWidth = area ? Math.min(MIN_W, area.width) : MIN_W, minHeight = area ? Math.min(MIN_H, area.height) : MIN_H;
  if (area) { width = Math.min(width, area.width); height = Math.min(height, area.height); }
  const out = { width, height, minWidth, minHeight };
  if (on) { out.x = x; out.y = y; }
  return out;
}

module.exports = { windowBounds, DEFAULT_W, DEFAULT_H, MIN_W, MIN_H };
