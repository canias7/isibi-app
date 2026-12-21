// A PDF READ WITH NOTHING INSTALLED (2026-12-04; owner: "what about this?", on read needing poppler for every PDF).
// The reference app "reads short .pdf files whole" with nothing installed (its model takes a PDF as it is); Grok takes
// text and pictures only, so here the PDF is opened by pdf.js (Mozilla's, Apache-2.0, kept as plain files in
// vendor/pdfjs/ so it travels with the agent's code over the air: no node_modules, nothing fetched when it runs):
//   - each page's TEXT;
//   - for a page with little or no text (a scan, a photo), the biggest PICTURE stored on that page, made a PNG here in
//     plain JavaScript (no canvas, no ImageMagick), small enough for the read's room. A page that is only drawn
//     (lines, charts as vectors) cannot be shown this way: drawing pages needs poppler.
// The PDF is opened in a process of its own (this file run as a script, by the same Node the agent runs on: Electron's,
// as node), with none of the agent's variables, and stopped when it takes too long: a PDF is someone else's file.
import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import zlib from "node:zlib";

/** A page with fewer letters and digits than this has "little or no text" (likely a scan or a drawing). */
export const PDF_LITTLE_TEXT = 10;
/** The longest side a page's picture is tried at, in turn, until it fits its room (1400 as the poppler pages). */
export const PDF_PIC_SIDES = [1400, 1000, 700, 500, 350];
/** A stored picture over this many pixels is left alone (its plain form would not fit in memory safely). */
export const PDF_PIC_MAX_PIXELS = 80_000_000;
const HERE = fileURLToPath(new URL(".", import.meta.url));
const VENDOR = join(HERE, "vendor", "pdfjs");

// ── A PNG from plain pixels ─────────────────────────────────────────────────────────────────────────────────────────────
function crc32(b) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(b) >>> 0;
  let n = ~0;
  for (const x of b) { let c = (n ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; n = (n >>> 8) ^ c; }
  return ~n >>> 0;
}
/** A PNG of `rgb` (3 bytes a pixel, row after row). */
export function pngOfRgb(rgb, w, h) {
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t, "latin1"), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}
/** pdf.js's picture ({ kind: 1 one bit a pixel, 2 RGB, 3 RGBA; data; width; height }) as RGB, see-through parts on white; null for another kind. */
export function rgbOf(img) {
  const w = img.width, h = img.height, d = img.data, out = new Uint8Array(w * h * 3);
  if (img.kind === 2 && d.length >= w * h * 3) return d.length === w * h * 3 ? d : d.subarray(0, w * h * 3);
  if (img.kind === 3 && d.length >= w * h * 4) { for (let i = 0, o = 0; o < out.length; i += 4) { const a = d[i + 3]; out[o++] = (d[i] * a + 255 * (255 - a) + 127) / 255; out[o++] = (d[i + 1] * a + 255 * (255 - a) + 127) / 255; out[o++] = (d[i + 2] * a + 255 * (255 - a) + 127) / 255; } return out; }
  const row = (w + 7) >> 3;
  if (img.kind === 1 && d.length >= row * h) { for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = d[y * row + (x >> 3)] & (0x80 >> (x & 7)) ? 255 : 0; out[o++] = v; out[o++] = v; out[o++] = v; } return out; }
  return null;
}
/** `rgb` made at most `side` on its longest side (each new pixel the average of the ones it covers): { rgb, w, h }. */
export function shrinkRgb(rgb, w, h, side) {
  const k = Math.max(w, h) / side;
  if (k <= 1) return { rgb, w, h };
  const W = Math.max(1, Math.round(w / k)), H = Math.max(1, Math.round(h / k)), out = new Uint8Array(W * H * 3);
  for (let Y = 0; Y < H; Y++) {
    const y0 = Math.floor((Y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((Y + 1) * h) / H));
    for (let X = 0; X < W; X++) {
      const x0 = Math.floor((X * w) / W), x1 = Math.max(x0 + 1, Math.floor(((X + 1) * w) / W));
      let r = 0, g = 0, b = 0;
      for (let y = y0; y < y1; y++) for (let x = x0, i = (y * w + x0) * 3; x < x1; x++, i += 3) { r += rgb[i]; g += rgb[i + 1]; b += rgb[i + 2]; }
      const n = (y1 - y0) * (x1 - x0), o = (Y * W + X) * 3;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
  }
  return { rgb: out, w: W, h: H };
}
/** pdf.js's picture as a PNG of at most `cap` bytes (smaller sides tried in turn), or null. */
export function pngWithin(img, cap) {
  if (!img || !(img.width >= 32 && img.height >= 32) || img.width * img.height > PDF_PIC_MAX_PIXELS || !img.data) return null;
  const rgb = rgbOf(img);
  if (!rgb) return null;
  for (const side of PDF_PIC_SIDES) { const s = shrinkRgb(rgb, img.width, img.height, side); const png = pngOfRgb(s.rgb, s.w, s.h); if (png.length <= cap) return png; }
  return null;
}

// ── THE PROCESS THAT OPENS THE PDF (this file as a script) ──────────────────────────────────────────────────────────────
const lettersOf = (s) => (String(s).match(/[\p{L}\p{N}]/gu) || []).length;
async function work(q) {
  // (pdf.js says what it lacks for DRAWING pages, which is not done here, on the console: kept off this process's answer.)
  console.log = console.warn = console.info = () => {};
  const pdfjs = await import(pathToFileURL(join(VENDOR, "pdf.min.mjs")).href);
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(join(VENDOR, "pdf.worker.min.mjs")).href;
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(await readFile(q.file)), cMapUrl: join(VENDOR, "cmaps") + "/", cMapPacked: true, useWorkerFetch: false, useSystemFonts: false, disableFontFace: true, isEvalSupported: false, enableXfa: false, stopAtErrors: false, verbosity: 0 }).promise;
  } catch (e) {
    const name = String((e && e.name) || "");
    return { ok: false, why: name === "PasswordException" ? "password" : "invalid", detail: String((e && e.message) || e).replace(/\s+/g, " ").slice(0, 200) };
  }
  const total = doc.numPages;
  const first = q.first || 1, last = q.last || total;
  if (!total || (!q.asked && total > q.free) || first > total || last > total || last < first || last - first + 1 > q.max) return { ok: true, total, pages: null };
  const pages = [];
  for (let n = first; n <= last; n++) {
    const one = { n, text: "", pic: "", rotate: 0 };
    try {
      const page = await doc.getPage(n);
      one.rotate = ((Number(page.rotate) || 0) % 360 + 360) % 360;
      const tc = await page.getTextContent();
      one.text = tc.items.map((i) => (i.str || "") + (i.hasEOL ? "\n" : "")).join("").replace(/[ \t]+$/gm, "").trim();
      if (lettersOf(one.text) < PDF_LITTLE_TEXT && q.dir) {
        const ops = await page.getOperatorList();
        const ids = new Set();
        ops.fnArray.forEach((fn, k) => { if ((fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintImageXObjectRepeat) && typeof ops.argsArray[k][0] === "string") ids.add(ops.argsArray[k][0]); });
        let best = null;
        for (const id of [...ids].slice(0, 40)) {
          const store = id.startsWith("g_") ? page.commonObjs : page.objs;
          const img = await Promise.race([new Promise((ok) => { try { store.get(id, ok); } catch { ok(null); } }), new Promise((ok) => setTimeout(ok, 5000, null))]);
          if (img && img.data && img.width * img.height > (best ? best.width * best.height : 0)) best = img;
        }
        const png = best && pngWithin(best, q.cap);
        if (png) { one.pic = "page-" + n + ".png"; await writeFile(join(q.dir, one.pic), png); }
      }
      page.cleanup();
    } catch (e) { one.error = String((e && e.message) || e).replace(/\s+/g, " ").slice(0, 120); }
    pages.push(one);
  }
  return { ok: true, total, pages };
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === "pdf-pages") {
  const say = process.stdout.write.bind(process.stdout);
  let a;
  try { a = await work(JSON.parse(process.argv[3])); } catch (e) { a = { ok: false, why: "error", detail: String((e && e.message) || e).replace(/\s+/g, " ").slice(0, 200) }; }
  say(JSON.stringify(a), () => process.exit(0));
}

/**
 * THE PDF'S PAGES, from that process: { ok: true, total, pages: [{ n, text, pic (a PNG's name in `dir`, or ""), rotate }] }
 * (pages null when the range does not fit: more than `free` pages and none asked, past the end, more than `max`), or
 * { ok: false, why: "password" | "invalid" | "error" | "slow", detail }.
 */
export function pdfPages({ file, first = 0, last = 0, asked = false, free = 10, max = 20, dir = "", cap = 600_000, timeoutMs = 90_000, node = process.execPath } = {}) {
  return new Promise((done) => {
    const env = { ELECTRON_RUN_AS_NODE: "1" };
    for (const k of ["TMPDIR", "TEMP", "TMP", "SystemRoot", "windir"]) if (process.env[k]) env[k] = process.env[k];
    let p, slow = false;
    try { p = spawn(node, [fileURLToPath(import.meta.url), "pdf-pages", JSON.stringify({ file: resolve(String(file)), first, last, asked, free, max, dir, cap })], { stdio: ["ignore", "pipe", "pipe"], cwd: tmpdir(), env }); } catch (e) { return done({ ok: false, why: "error", detail: String((e && e.message) || e) }); }
    const out = [], err = []; let size = 0;
    const timer = setTimeout(() => { slow = true; try { p.kill("SIGKILL"); } catch { /* gone */ } }, timeoutMs);
    p.stdout.on("data", (b) => { size += b.length; if (size <= 64 * 1024 * 1024) out.push(b); });
    p.stderr.on("data", (b) => { if (err.length < 20) err.push(b); });
    p.on("error", (e) => { clearTimeout(timer); done({ ok: false, why: "error", detail: String((e && e.message) || e) }); });
    p.on("close", () => {
      clearTimeout(timer);
      if (slow) return done({ ok: false, why: "slow", detail: "" });
      try { const a = JSON.parse(Buffer.concat(out).toString("utf8")); if (a && typeof a.ok === "boolean") return done(a); } catch { /* said below */ }
      done({ ok: false, why: "error", detail: Buffer.concat(err).toString("utf8").replace(/\s+/g, " ").trim().slice(-200) });
    });
  });
}
