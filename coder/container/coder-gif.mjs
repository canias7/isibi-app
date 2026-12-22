/**
 * GIF RECORDING FOR CODER'S BROWSER (Claude in Chrome's gif_creator, the owner, 2026-11-30: "record a demo GIF").
 * Pure JavaScript, nothing downloaded: PNG screenshots are read with node:zlib, made smaller, marked (where a click went,
 * the step's words, a progress bar), turned into 256 colours each and written as one looping GIF.
 * gloopy-browser.mjs keeps the frames (per tab) and calls buildGif on export; coder-chrome.mjs is the tool.
 */
import { inflateSync } from "node:zlib";

/** At most this many frames in a recording; frames closer together than GIF_GAP_MS are not taken (10 a second at most). */
export const GIF_FRAMES_MAX = 50, GIF_GAP_MS = 100;
/** While recording, a frame every GIF_TICK_MS too (an unchanged page adds none). */
export const GIF_TICK_MS = 1000;
/** The GIF's largest size, and its most bytes (frames are dropped, then it is made smaller, until it fits). */
export const GIF_MAX_W = 800, GIF_MAX_H = 600, GIF_BYTES_MAX = 10 * 1024 * 1024;
/** The screenshots kept while recording, in bytes at most (older in-between frames are dropped past it). */
export const GIF_STORE_MAX = 48 * 1024 * 1024;
/** How long each frame shows: at least, at most, and the last one. */
export const GIF_DELAY_MIN = 100, GIF_DELAY_MAX = 2000, GIF_DELAY_LAST = 2000;

// ── PNG (as Chromium writes its screenshots: 8 bits, RGB or RGBA, not interlaced) ──────────────────────────────────────
export function decodePng(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  if (b.length < 33 || b.readUInt32BE(0) !== 0x89504e47) throw new Error("that is not a PNG");
  let p = 8, width = 0, height = 0, depth = 0, type = 0, inter = 0;
  const idat = [];
  while (p + 8 <= b.length) {
    const len = b.readUInt32BE(p), kind = b.toString("latin1", p + 4, p + 8);
    const data = b.subarray(p + 8, p + 8 + len);
    if (kind === "IHDR") { width = data.readUInt32BE(0); height = data.readUInt32BE(4); depth = data[8]; type = data[9]; inter = data[12]; }
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    p += 12 + len;
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : type === 0 ? 1 : type === 4 ? 2 : 0;
  if (depth !== 8 || !ch || inter) throw new Error("that PNG is a kind this can't read");
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * ch, rgb = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, up = prev[i], c = i >= ch ? prev[i - ch] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += up; else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) { const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      cur[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 3, s = x * ch;
      if (ch >= 3) { rgb[o] = cur[s]; rgb[o + 1] = cur[s + 1]; rgb[o + 2] = cur[s + 2]; } else rgb[o] = rgb[o + 1] = rgb[o + 2] = cur[s];
    }
    [prev, cur] = [cur, prev];
  }
  return { width, height, rgb };
}

/** A picture made w × h (each new pixel the average of the old ones it covers). */
export function scaleRgb(img, w, h) {
  if (img.width === w && img.height === h) return img;
  const out = new Uint8Array(w * h * 3), sx = img.width / w, sy = img.height / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(img.height, Math.floor((y + 1) * sy)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(img.width, Math.floor((x + 1) * sx)));
      let r = 0, g = 0, bl = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const o = (yy * img.width + xx) * 3; r += img.rgb[o]; g += img.rgb[o + 1]; bl += img.rgb[o + 2]; n++; }
      const o = (y * w + x) * 3;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = bl / n;
    }
  }
  return { width: w, height: h, rgb: out };
}

// ── MARKS ON A FRAME ─────────────────────────────────────────────────────────────────────────────────────────────────
export const MARK = Object.freeze({ red: [239, 68, 68], white: [255, 255, 255], dark: [17, 24, 39], blue: [59, 130, 246] });
const put = (img, x, y, c) => { if (x < 0 || y < 0 || x >= img.width || y >= img.height) return; const o = (y * img.width + x) * 3; img.rgb[o] = c[0]; img.rgb[o + 1] = c[1]; img.rgb[o + 2] = c[2]; };
const box = (img, x0, y0, w, h, c) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(img, x, y, c); };
/** Where a click went: a red ring with a white edge and a red dot. */
export function drawClick(img, cx, cy, r = 11) {
  cx = Math.round(cx); cy = Math.round(cy);
  for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) {
    const d = Math.sqrt(x * x + y * y);
    if (d <= 3) put(img, cx + x, cy + y, MARK.red);
    else if (d >= r - 1.5 && d <= r + 1.5) put(img, cx + x, cy + y, MARK.red);
    else if (d > r + 1.5 && d <= r + 2.5) put(img, cx + x, cy + y, MARK.white);
  }
}
// A 5×8 font (printable ASCII), each glyph five columns, bit 0 at the top.
const FONT = "000000000000005f00000007000700147f147f14242a7f2a12231308646236495620500008070300001c2241000041221c002a1c7f1c2a08083e08080080703000080808080800006060002010080402" +
  "3e5149453e00427f400072494949462141494d331814127f1027454545393c4a49493141211109073649494936464949291e000014000000403400000008142241141414141400412214080201590906" +
  "3e415d594e7c1211127c7f494949363e414141227f4141413e7f494949417f090909013e414151737f0808087f00417f41002040413f017f081422417f404040407f021c027f7f0408107f3e4141413e" +
  "7f090909063e4151215e7f09192946264949493203017f01033f4040403f1f2040201f3f4038403f631408146303047804036159494d43007f4141410204081020004141417f04020102044040404040" +
  "000307080020545478407f284444383844444428384444287f385454541800087e090218a4a49c787f0804047800447d40002040403d007f1028440000417f40007c047804787c080404783844444438" +
  "fc1824241818242418fc7c08040408485454542404043f44243c4040207c1c2040201c3c4030403c44281028444c9090907c4464544c440008364100000077000000413608000201020402";
const GLYPHS = FONT;
/** The step's words on a dark band along the bottom (2× the font; what does not fit is cut with "…"). */
export function drawLabel(img, text, scale = 2) {
  const cw = 6 * scale, band = 8 * scale + 8, max = Math.max(0, Math.floor((img.width - 12) / cw));
  let t = String(text || "").replace(/[^\x20-\x7e]/g, "?").replace(/\s+/g, " ").trim();
  if (!t || !max) return;
  if (t.length > max) t = t.slice(0, Math.max(0, max - 3)) + "...";
  const y0 = img.height - band;
  box(img, 0, y0, img.width, band, MARK.dark);
  for (let i = 0; i < t.length; i++) {
    const g = t.charCodeAt(i) - 32;
    for (let col = 0; col < 5; col++) {
      const bits = parseInt(GLYPHS.substr((g * 5 + col) * 2, 2), 16) || 0;
      for (let row = 0; row < 8; row++) if (bits & (1 << row)) box(img, 6 + i * cw + col * scale, y0 + 4 + row * scale, scale, scale, MARK.white);
    }
  }
}
/** A drag's path (Claude in Chrome's gif_creator showDragPaths): a red line from where it started, a ring where it ended. */
export function drawDrag(img, x0, y0, x1, y1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(img, x + dx, y + dy, MARK.red);
  }
  box(img, Math.round(x0) - 3, Math.round(y0) - 3, 7, 7, MARK.white); box(img, Math.round(x0) - 2, Math.round(y0) - 2, 5, 5, MARK.red);
  drawClick(img, x1, y1, 8);
}
/** quality (Claude in Chrome's gif_creator: 1 to 30, lower is better) -> how many colours each frame keeps; none given: all 256. */
export function qualityColours(q) {
  if (q === undefined || q === null || q === "") return 256;
  const n = Number(q);
  if (!Number.isFinite(n)) return 256;
  const v = Math.max(1, Math.min(30, Math.round(n)));
  return Math.max(16, 256 - Math.round(((v - 1) * 240) / 29));
}
/** How far through the recording this frame is: a blue bar along the top. */
export function drawProgress(img, frac) { box(img, 0, 0, Math.max(1, Math.round(img.width * Math.max(0, Math.min(1, frac)))), 4, MARK.blue); }

// ── COLOURS (the 252 most used, at 5 bits a channel, and the marks' four) ────────────────────────────────────────────────
export function quantize(img, colours = 256) {
  const keep = Math.max(16, Math.min(256, Math.round(Number(colours) || 256))) - 4;
  const n = img.width * img.height, rgb = img.rgb, hist = new Uint32Array(32768);
  for (let i = 0; i < n; i++) hist[((rgb[i * 3] >> 3) << 10) | ((rgb[i * 3 + 1] >> 3) << 5) | (rgb[i * 3 + 2] >> 3)]++;
  const used = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) used.push(k);
  used.sort((a, b) => hist[b] - hist[a]);
  const pal = [MARK.red, MARK.white, MARK.dark, MARK.blue].map((c) => c.slice());
  for (const k of used.slice(0, keep)) pal.push([((k >> 10) & 31) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4]);
  while (pal.length < 256) pal.push([0, 0, 0]);
  const map = new Int16Array(32768).fill(-1), idx = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let m = map[k];
    if (m < 0) {
      let best = 0, bd = Infinity;
      const kr = ((k >> 10) & 31) * 8 + 4, kg = ((k >> 5) & 31) * 8 + 4, kb = (k & 31) * 8 + 4;
      for (let j = 0; j < 256; j++) { const p = pal[j], d = (p[0] - kr) ** 2 + (p[1] - kg) ** 2 + (p[2] - kb) ** 2; if (d < bd) { bd = d; best = j; if (!d) break; } }
      m = map[k] = best;
    }
    idx[i] = m;
  }
  const palette = new Uint8Array(768);
  pal.forEach((c, j) => { palette[j * 3] = c[0]; palette[j * 3 + 1] = c[1]; palette[j * 3 + 2] = c[2]; });
  return { palette, indices: idx };
}

// ── LZW AND THE GIF FILE ─────────────────────────────────────────────────────────────────────────────────────────────
export function lzw(indices, min = 8) {
  const clear = 1 << min, eoi = clear + 1, out = [];
  let size = min + 1, next = eoi + 1, cur = 0, bits = 0;
  const write = (code) => { cur |= code << bits; bits += size; while (bits >= 8) { out.push(cur & 255); cur >>>= 8; bits -= 8; } };
  const stamp = new Int32Array(4096 * 256), code = new Int16Array(4096 * 256);
  let gen = 1;
  write(clear);
  if (!indices.length) { write(eoi); if (bits) out.push(cur & 255); return Uint8Array.from(out); }
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i], key = (prefix << 8) | k;
    if (stamp[key] === gen) { prefix = code[key]; continue; }
    write(prefix);
    if (next < 4096) {
      if (next >= 1 << size && size < 12) size++;
      stamp[key] = gen; code[key] = next++;
    } else { write(clear); size = min + 1; next = eoi + 1; gen++; }
    prefix = k;
  }
  write(prefix);
  if (next >= 1 << size && size < 12) size++;
  write(eoi);
  if (bits) out.push(cur & 255);
  return Uint8Array.from(out);
}

/** frames: [{ width, height, rgb, delayMs }] all of one size → the GIF (looping) as a Buffer. */
export function encodeGif(frames) {
  if (!frames.length) throw new Error("there are no frames");
  const { width, height } = frames[0];
  const parts = [Buffer.from("GIF89a", "latin1")];
  const lsd = Buffer.alloc(7); lsd.writeUInt16LE(width, 0); lsd.writeUInt16LE(height, 2); lsd[4] = 0; parts.push(lsd);
  parts.push(Buffer.from([0x21, 0xff, 0x0b, ...Buffer.from("NETSCAPE2.0", "latin1"), 0x03, 0x01, 0x00, 0x00, 0x00]));
  for (const f of frames) {
    const { palette, indices } = quantize(f, f.colours);
    const d = Math.round(Math.max(GIF_DELAY_MIN, Math.min(65535 * 10, Number(f.delayMs) || GIF_DELAY_MIN)) / 10);
    parts.push(Buffer.from([0x21, 0xf9, 0x04, 0x04, d & 255, d >> 8, 0x00, 0x00]));
    const id = Buffer.alloc(10); id[0] = 0x2c; id.writeUInt16LE(f.width, 5); id.writeUInt16LE(f.height, 7); id[9] = 0x87; parts.push(id);
    parts.push(Buffer.from(palette));
    const data = lzw(indices, 8), blocks = [8];
    for (let p = 0; p < data.length; p += 255) { const n = Math.min(255, data.length - p); blocks.push(n); for (let i = 0; i < n; i++) blocks.push(data[p + i]); }
    blocks.push(0);
    parts.push(Buffer.from(blocks));
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

// ── THE RECORDING ────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * A frame taken while recording ({ png, at, label?, click?: { x, y }, action? }) added to `rec` ({ frames, bytes, dropped }),
 * keeping Claude in Chrome's kind of caps: an unchanged page between steps adds nothing, a frame is at least GIF_GAP_MS after
 * the last, and past GIF_FRAMES_MAX frames or GIF_STORE_MAX bytes the oldest in-between frame (one no step took) goes, or, with
 * none left, the second frame. Returns whether it was kept.
 */
export function addFrame(rec, f) {
  const last = rec.frames[rec.frames.length - 1];
  if (last && !f.action && last.png.equals(f.png)) return false;
  if (last && f.at - last.at < GIF_GAP_MS) { if (!f.action) return false; rec.bytes -= last.png.length; rec.frames.pop(); rec.dropped++; }
  rec.frames.push(f);
  rec.bytes += f.png.length;
  while (rec.frames.length > 2 && (rec.frames.length > GIF_FRAMES_MAX || rec.bytes > GIF_STORE_MAX)) {
    let k = rec.frames.findIndex((x, i) => i > 0 && i < rec.frames.length - 1 && !x.action);
    if (k < 0) k = 1;
    rec.bytes -= rec.frames[k].png.length;
    rec.frames.splice(k, 1);
    rec.dropped++;
  }
  return true;
}

/**
 * The GIF of a recording's frames. opts: { showClickIndicators, showDragPaths, showActionLabels, showProgressBar (all on
 * unless false), quality (1 to 30, lower is better: fewer colours, a smaller file),
 * maxWidth, maxHeight, maxBytes }. → { gif, frames, width, height, dropped } (dropped: frames left out to fit maxBytes).
 */
export function buildGif(frames, opts = {}) {
  if (!Array.isArray(frames) || !frames.length) throw new Error("there are no frames: start_recording, then use the browser");
  const maxW = Math.max(16, Math.min(GIF_MAX_W, Number(opts.maxWidth) || GIF_MAX_W)), maxH = Math.max(16, Math.min(GIF_MAX_H, Number(opts.maxHeight) || GIF_MAX_H));
  const maxBytes = Math.max(1024, Math.min(GIF_BYTES_MAX, Number(opts.maxBytes) || GIF_BYTES_MAX));
  const first = decodePng(frames[0].png);
  let scale = Math.min(1, maxW / first.width, maxH / first.height), list = frames.slice(), dropped = 0;
  for (let tries = 0; tries < 8; tries++) {
    const w = Math.max(16, Math.round(first.width * scale)), h = Math.max(16, Math.round(first.height * scale));
    const out = list.map((f, i) => {
      const src = i === 0 && frames[0] === f ? first : decodePng(f.png);
      const img = scaleRgb(src, w, h);
      if (img === src) img.rgb = Uint8Array.from(src.rgb);
      const k = w / src.width;
      if (opts.showClickIndicators !== false && f.click && Number.isFinite(f.click.x) && Number.isFinite(f.click.y)) drawClick(img, f.click.x * k, f.click.y * (h / src.height));
      if (opts.showDragPaths !== false && f.drag && [f.drag.x0, f.drag.y0, f.drag.x, f.drag.y].every(Number.isFinite)) drawDrag(img, f.drag.x0 * k, f.drag.y0 * (h / src.height), f.drag.x * k, f.drag.y * (h / src.height));
      if (opts.showActionLabels !== false && f.label) drawLabel(img, f.label, w >= 480 ? 2 : 1);
      if (opts.showProgressBar !== false && list.length > 1) drawProgress(img, (i + 1) / list.length);
      const nx = list[i + 1];
      img.colours = qualityColours(opts.quality);
      img.delayMs = nx ? Math.max(GIF_DELAY_MIN, Math.min(GIF_DELAY_MAX, nx.at - f.at)) : GIF_DELAY_LAST;
      return img;
    });
    const gif = encodeGif(out);
    if (gif.length <= maxBytes) return { gif, frames: out.length, width: w, height: h, dropped };
    if (list.length > 4) { const keep = list.filter((f, i) => i === 0 || i === list.length - 1 || i % 2 === 0 || f.action); const fewer = keep.length < list.length ? keep : list.filter((f, i) => i % 2 === 0 || i === list.length - 1); dropped += list.length - fewer.length; list = fewer; }
    else scale *= 0.7;
  }
  throw new Error("the GIF would be over " + Math.round(maxBytes / 1024 / 1024) + " MB even made smaller: clear and record a shorter one");
}

/**
 * A RECORDING KEPT BY THE AGENT, FOR A BROWSER THAT ONLY TAKES PICTURES (2026-12-17, the desktop app's Browser pane: the live
 * test's gif_creator said "not available in the Browser pane"). The same steps as Coder's cloud browser keeps per tab
 * (gloopy-browser.mjs gif): gifStart takes a first frame and one a GIF_TICK_MS while the page changes, gifFrame one after
 * each of Coder's steps (with where a click or drag went and the step's words), gifStop a last one, gifExport the GIF.
 * `shot(lane)` → a PNG of the page (a Buffer, or base64), in the same pixels as the screenshots Coder clicks in.
 * Returns `op(op, x, lane)`: the answer, or null for an op that is not a recording's.
 */
export function gifRecorder(shot, { tick = GIF_TICK_MS, now = () => Date.now() } = {}) {
  const lanes = new Map();
  const take = async (lane, meta = {}) => {
    const g = lanes.get(lane);
    if (!g || !g.on || g.taking) return false;
    g.taking = true;
    try {
      let png = await Promise.resolve(shot(lane)).catch(() => null);
      if (typeof png === "string") png = png ? Buffer.from(png, "base64") : null;
      return Buffer.isBuffer(png) && png.length && lanes.get(lane) === g && g.on ? addFrame(g, { png, at: now(), ...meta }) : false;
    } finally { g.taking = false; }
  };
  const end = (lane, forget = false) => { const g = lanes.get(lane); if (g) { clearInterval(g.timer); g.on = false; } if (forget) lanes.delete(lane); };
  const idle = async (lane) => { for (let i = 0; i < 100 && lanes.get(lane) && lanes.get(lane).taking; i++) await new Promise((ok) => setTimeout(ok, 50)); };
  const says = (lane) => { const g = lanes.get(lane); return { recording: !!(g && g.on), frames: g ? g.frames.length : 0, dropped: g ? g.dropped : 0 }; };
  return async function op(name, x = {}, lane = 0) {
    if (name === "gifStart") {
      const was = lanes.get(lane);
      if (was && was.on) return { ...says(lane), already: true };
      end(lane, true);
      const g = { on: true, frames: [], bytes: 0, dropped: 0, taking: false, timer: null };
      lanes.set(lane, g);
      await take(lane, { action: true, label: "Recording started" });
      if (tick > 0) { g.timer = setInterval(() => { take(lane).catch(() => {}); }, tick); if (g.timer.unref) g.timer.unref(); }
      return says(lane);
    }
    if (name === "gifFrame") {
      const g = lanes.get(lane);
      if (!g || !g.on) return says(lane);
      await idle(lane);
      const c = x.click && Number.isFinite(Number(x.click.x)) && Number.isFinite(Number(x.click.y)) ? { x: Number(x.click.x), y: Number(x.click.y) } : null;
      const d = x.drag && ["x0", "y0", "x", "y"].every((k) => Number.isFinite(Number(x.drag[k]))) ? { x0: Number(x.drag.x0), y0: Number(x.drag.y0), x: Number(x.drag.x), y: Number(x.drag.y) } : null;
      await take(lane, { action: true, label: String(x.label || "").slice(0, 200), ...(c ? { click: c } : {}), ...(d ? { drag: d } : {}) });
      return says(lane);
    }
    if (name === "gifStop") {
      const g = lanes.get(lane);
      if (g && g.on) { await idle(lane); await take(lane, { action: true, label: "Recording stopped" }); }
      end(lane);
      return says(lane);
    }
    if (name === "gifClear") { const g = lanes.get(lane); const n = g ? g.frames.length : 0; end(lane, true); return { cleared: n }; }
    if (name === "gifStatus") return says(lane);
    if (name === "gifExport") {
      const g = lanes.get(lane);
      if (!g || !g.frames.length) throw new Error("there is no recording in this tab: start_recording first, then use the browser");
      await idle(lane);
      const o = x.options && typeof x.options === "object" ? x.options : {};
      const r = buildGif(g.frames, { showClickIndicators: o.showClickIndicators, showDragPaths: o.showDragPaths, showActionLabels: o.showActionLabels, showProgressBar: o.showProgressBar, quality: o.quality });
      return { still: g.frames[0].png.toString("base64"), data: r.gif.toString("base64"), bytes: r.gif.length, frames: r.frames, width: r.width, height: r.height, dropped: g.dropped + r.dropped, recording: g.on };
    }
    if (name === "gifEndAll") { for (const l of [...lanes.keys()]) end(l, true); return { ok: true }; }
    return null;
  };
}
