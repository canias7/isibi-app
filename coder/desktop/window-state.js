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

/**
 * THE NEW LAYOUT'S FIRST WINDOW, FROM THE ONE BEFORE IT (2026-12-22): `st` is what the new layout saved itself (it has `zoomOffset`),
 * `was` what Coder's own small window saved. Without the first, the window opens where Coder's was: that size when it is big enough
 * for this layout, else the usual size around the same middle, on the same screen; filling the screen when it did. The zoom: the
 * small window's page was drawn smaller by itself (`auto`, its zoom without the person's steps), so steps made to read it are only
 * kept as far as they went past the full size; made smaller, or in a window at the full size, they are kept as they were.
 */
function carriedState(st, was, areas, auto = () => 1) {
  if (st && Number.isFinite(st.zoomOffset)) return st;
  const n = (v) => Number.isFinite(v), w = was && typeof was === "object" ? was : {};
  if (![w.x, w.y, w.width, w.height].every(n)) return st || {};
  const off = n(w.zoomOffset) ? w.zoomOffset : 0, base = auto(w.width, w.maximized === true);
  const out = { x: w.x, y: w.y, width: w.width, height: w.height, maximized: w.maximized === true, zoomOffset: off > 0 ? Math.round(Math.max(0, base + off - 1) * 100) / 100 : off };
  if (w.width >= MIN_W && w.height >= MIN_H) return out;
  const cx = w.x + w.width / 2, cy = w.y + w.height / 2, a = (Array.isArray(areas) ? areas : []).find((r) => cx >= r.x && cx < r.x + r.width && cy >= r.y && cy < r.y + r.height);
  if (!a) return { ...out, width: 0, height: 0 }; // (on no screen now: the usual place)
  const width = Math.min(DEFAULT_W, a.width), height = Math.min(DEFAULT_H, a.height), put = (c, size, from, len) => Math.round(Math.max(from, Math.min(from + len - size, c - size / 2)));
  // (A screen smaller than the least size: windowBounds' own rule for it.)
  if (width < MIN_W || height < MIN_H) return { ...out, width: 0, height: 0 };
  return { ...out, x: put(cx, width, a.x, a.width), y: put(cy, height, a.y, a.height), width, height };
}

module.exports = { windowBounds, carriedState, DEFAULT_W, DEFAULT_H, MIN_W, MIN_H };
