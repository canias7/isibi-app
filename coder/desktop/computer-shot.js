// COMPUTER CONTROL'S FRAMES (owner, 2026-12-17): a frame of the screen feed (computer-feed.js), shrunk to about 1372x887
// (aspect kept; the reference's 3456x2234 becomes 1372x887), as a JPEG; and the feed's probe, a tiny picture of the screen
// taken a few times a second to tell whether it changed. Go Farther's own window and the blocked apps' windows are covered in grey,
// and on request a labelled grid is drawn (every 100 pixels) to read positions by. The overlay windows are kept out of it by the
// system (content protection); the main window is covered too, as a Mac may not honour that.
"use strict";

const C = require("./computer");

/** The page code that covers and grids a frame in the hidden helper window: → a JPEG data URL. Self-contained. */
const COMPOSE_JS = `(async (src, w, h, mask, grid) => {
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d");
  g.drawImage(img, 0, 0, w, h);
  g.fillStyle = "#8a8a8a";
  for (const r of mask) g.fillRect(r.x, r.y, r.width, r.height);
  if (grid) {
    g.strokeStyle = "rgba(255,0,80,.55)"; g.lineWidth = 1; g.font = "11px sans-serif"; g.fillStyle = "rgba(255,0,80,.9)";
    for (let x = 100; x < w; x += 100) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, h); g.stroke(); g.fillText(String(x), x + 2, 11); }
    for (let y = 100; y < h; y += 100) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(w, y + .5); g.stroke(); g.fillText(String(y), 2, y - 2); }
  }
  return c.toDataURL("image/jpeg", 0.78);
})`;

/**
 * `capture({ mask, grid })` for computer-run.js. `sources(opts)`: Electron's desktopCapturer.getSources; `display()`: the
 * screen to show ({ id, bounds }); `compose(js)`: runs page code in the hidden helper window and gives its answer.
 */
function makeCapture({ sources, display, compose }) {
  return async function capture({ mask = [], grid = false } = {}) {
    const d = display();
    const size = C.shotSize(d.bounds.width, d.bounds.height);
    const list = await sources({ types: ["screen"], thumbnailSize: { width: size.width, height: size.height } });
    const src = (list || []).find((s) => String(s.display_id) === String(d.id)) || (list || [])[0];
    if (!src || !src.thumbnail || src.thumbnail.isEmpty()) throw new Error("the screen couldn't be captured (on a Mac: System Settings, Privacy & Security, Screen Recording, turn on Go Farther)");
    const got = src.thumbnail.getSize();
    const shot = { width: got.width || size.width, height: got.height || size.height };
    const rects = mask.map((r) => C.rectToShot(r, shot, d.bounds)).filter(Boolean);
    let url = "";
    if (rects.length || grid) url = await compose(COMPOSE_JS + "(" + JSON.stringify(src.thumbnail.toDataURL()) + "," + shot.width + "," + shot.height + "," + JSON.stringify(rects) + "," + (grid ? "true" : "false") + ")");
    const data = url ? String(url).replace(/^data:image\/jpeg;base64,/, "") : src.thumbnail.toJPEG(78).toString("base64");
    return { type: "jpeg", data, width: shot.width, height: shot.height, bounds: { ...d.bounds } };
  };
}

/** The feed's probe: the screen as a tiny raw picture (PROBE_W x PROBE_H), its bytes, to compare with the last. */
const PROBE_W = 64, PROBE_H = 40;
function makeProbe({ sources, display }) {
  return async function probe() {
    const d = display();
    const list = await sources({ types: ["screen"], thumbnailSize: { width: PROBE_W, height: PROBE_H } });
    const src = (list || []).find((s) => String(s.display_id) === String(d.id)) || (list || [])[0];
    if (!src || !src.thumbnail || src.thumbnail.isEmpty()) return null;
    return src.thumbnail.toBitmap();
  };
}

module.exports = { makeCapture, makeProbe, COMPOSE_JS, PROBE_W, PROBE_H };
