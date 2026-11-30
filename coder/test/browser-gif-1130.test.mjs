// GIF RECORDING IN CODER'S BROWSER (owner, 2026-11-30: Claude in Chrome's gif_creator, "record a demo GIF"):
// container/coder-gif.mjs (the pure-JS PNG reader and GIF writer, and the caps), gloopy-browser.mjs (frames per tab),
// container/coder-chrome.mjs (the tool) and public/coder.js (the GIF shown in the step).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { deflateSync } from "node:zlib";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as G from "../container/coder-gif.mjs";
import * as CH from "../container/coder-chrome.mjs";
import * as N from "../container/coder-extra-names.mjs";
import { CODER_TOOLS } from "../container/coder-agent.mjs";
import { DEFERRED_TOOLS, SEARCH_HINTS } from "../container/coder-toolsearch.mjs";
import { CC_TOOL } from "../container/coder-hooks.mjs";
import { TOOL_SIZES } from "../container/coder-toolsizes.mjs";
import { makeBrowserHub, hasBrowser } from "../container/gloopy-browser.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");

/** A small PNG (RGB, filter 0) of w × h, each pixel fn(x, y) → [r, g, b]. */
function png(w, h, fn) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(fn(x, y), y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t), d, Buffer.alloc(4)]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** A GIF's frames, walked block by block (and each frame's LZW data decoded to its pixel count). */
function gifInfo(b) {
  assert.equal(b.toString("latin1", 0, 6), "GIF89a");
  const width = b.readUInt16LE(6), height = b.readUInt16LE(8);
  let p = 13 + (b[10] & 0x80 ? 3 << ((b[10] & 7) + 1) : 0), frames = 0, loop = false;
  const pixels = [];
  const subs = () => { const parts = []; while (b[p]) { parts.push(b.subarray(p + 1, p + 1 + b[p])); p += b[p] + 1; } p++; return Buffer.concat(parts); };
  while (p < b.length) {
    const k = b[p++];
    if (k === 0x3b) return { width, height, frames, loop, pixels, end: true };
    if (k === 0x21) { const label = b[p++]; const d = subs(); if (label === 0xff && d.toString("latin1", 0, 11) === "NETSCAPE2.0") loop = true; continue; }
    assert.equal(k, 0x2c, "a frame or an extension at " + (p - 1));
    const w = b.readUInt16LE(p + 4), h = b.readUInt16LE(p + 6), fl = b[p + 8];
    p += 9 + (fl & 0x80 ? 3 << ((fl & 7) + 1) : 0);
    const min = b[p++];
    pixels.push(lzwCount(subs(), min));
    assert.equal(pixels[pixels.length - 1], w * h, "frame " + frames + " decodes to its size");
    frames++;
  }
  return { width, height, frames, loop, pixels, end: false };
}
/** A plain GIF LZW decoder: how many pixels the data holds. */
function lzwCount(data, min) {
  const clear = 1 << min, eoi = clear + 1;
  let size = min + 1, next = eoi + 1, bitPos = 0, prev = null, n = 0;
  let dict = [];
  const reset = () => { dict = []; for (let i = 0; i < clear; i++) dict[i] = [i]; dict[clear] = []; dict[eoi] = []; size = min + 1; next = eoi + 1; prev = null; };
  reset();
  for (;;) {
    let code = 0;
    for (let i = 0; i < size; i++) { const byte = data[(bitPos + i) >> 3]; if (byte === undefined) return n; code |= ((byte >> ((bitPos + i) & 7)) & 1) << i; }
    bitPos += size;
    if (code === clear) { reset(); continue; }
    if (code === eoi) return n;
    let entry;
    if (code < next && dict[code]) entry = dict[code];
    else if (code === next && prev) entry = [...prev, prev[0]];
    else throw new Error("bad LZW code " + code + " (next " + next + ")");
    n += entry.length;
    if (prev && next < 4096) { dict[next++] = [...prev, entry[0]]; if (next === 1 << size && size < 12) size++; }
    prev = entry;
  }
}

test("names: gif_creator is a browser tool, held back, with a hint, Claude Code's name, its size and the Dockerfile copy", () => {
  assert.ok(N.CHROME_TOOL_NAMES.includes("gif_creator"));
  assert.ok(CODER_TOOLS.some((t) => t.function.name === "gif_creator"));
  assert.ok(DEFERRED_TOOLS.includes("gif_creator"));
  assert.match(SEARCH_HINTS.gif_creator, /GIF/);
  assert.equal(CC_TOOL.gif_creator, "mcp__claude-in-chrome__gif_creator");
  assert.ok(TOOL_SIZES["mcp__claude-in-chrome__gif_creator"].instructions > 100, "node make-tool-sizes.mjs was run");
  const def = CH.CHROME_TOOLS.find((t) => t.function.name === "gif_creator").function;
  assert.deepEqual(def.parameters.properties.action.enum, ["start_recording", "stop_recording", "export", "clear"]);
  assert.match(read("container/Dockerfile"), / coder-gif\.mjs /);
  assert.doesNotMatch(def.description, /Claude|Anthropic/);
});

test("Plan mode: gif_creator asks first, on its own card; a No records nothing", async () => {
  assert.equal(CH.planAsks("gif_creator", { action: "start_recording" }), true);
  const cards = [], out = [];
  let acted = false;
  const hub = { act: async () => { acted = true; return { text: "" }; }, cc: async () => { acted = true; return {}; }, running: async () => true };
  const o = await CH.chromeTool("gif_creator", { args: { action: "start_recording" }, id: "g", deps: { chrome: hub }, emit: () => {}, reply: (t) => out.push(t), plan: true, canAsk: () => true, askOwner: async (c) => { cards.push(c); return { choice: "no" }; }, answerOutcome: () => "no" });
  assert.equal(o, "no");
  assert.equal(cards[0].what, "Record Coder's browser as a GIF");
  assert.equal(acted, false);
});

test("the step line is a plain name: Browser: gif_creator (start recording)", async () => {
  const ev = [];
  const hub = { act: async () => ({ text: "" }), cc: async (op) => (op === "gifStart" ? { recording: true, frames: 1 } : {}), running: async () => true };
  await CH.chromeTool("gif_creator", { args: { action: "start_recording" }, id: "g", deps: { chrome: hub }, emit: (e) => ev.push(e), reply: () => {} });
  assert.equal(ev[0].command, "Browser: gif_creator (start recording)");
  assert.equal(ev[0].verb, "Use");
  assert.equal(ev[1].code, 0);
});

test("labels: what each step did, in a few words", () => {
  assert.equal(CH.gifLabel("navigate", { url: "https://example.com/a" }), "Opened example.com");
  assert.equal(CH.gifLabel("computer", { action: "left_click", ref: "e5" }), "Click e5");
  assert.equal(CH.gifLabel("computer", { action: "type", text: "hello" }), 'Typed "hello"');
  assert.equal(CH.gifLabel("computer", { action: "key", text: "Enter" }), "Pressed Enter");
  assert.equal(CH.gifLabel("form_input", { ref: "e2", value: "x" }), 'Set e2 to "x"');
});

test("the writer: PNGs in, a looping GIF out that decodes to every frame, with the marks drawn", () => {
  const fr = [0, 1, 2].map((i) => ({ png: png(300, 200, (x, y) => [(x * (i + 1)) & 255, (y + i * 40) & 255, (x ^ y) & 255]), at: i * 400, label: "Step " + i, click: { x: 150, y: 100 }, action: true }));
  const r = G.buildGif(fr, {});
  const info = gifInfo(r.gif);
  assert.equal(info.frames, 3); assert.ok(info.loop); assert.ok(info.end);
  assert.equal(info.width, 300); assert.equal(info.height, 200);
  // A big one is made at most GIF_MAX_W × GIF_MAX_H.
  const big = G.buildGif([{ png: png(1600, 1000, (x, y) => [x & 255, y & 255, 0]), at: 0 }], {});
  assert.ok(big.width <= G.GIF_MAX_W && big.height <= G.GIF_MAX_H, big.width + "x" + big.height);
  assert.equal(gifInfo(big.gif).frames, 1);
  // The click mark and the label are drawn (red where the click went; the dark band along the bottom).
  const img = G.scaleRgb(G.decodePng(fr[0].png), 300, 200);
  G.drawClick(img, 150, 100); G.drawLabel(img, "Hi", 2);
  const at = (x, y) => Array.from(img.rgb.slice((y * 300 + x) * 3, (y * 300 + x) * 3 + 3));
  assert.deepEqual(at(150, 100), G.MARK.red);
  assert.deepEqual(at(299, 199), G.MARK.dark);
  assert.throws(() => G.buildGif([], {}), /no frames/);
  assert.throws(() => G.decodePng(Buffer.from("nope, not a png at all, not at all!!")), /not a PNG/);
});

test("caps: at most 50 frames (in-between ones go first), 10 a second, unchanged pages skipped, and the byte limit drops frames", () => {
  const rec = { frames: [], bytes: 0, dropped: 0 };
  const pic = (i) => png(8, 8, () => [i & 255, (i * 7) & 255, 0]);
  assert.equal(G.addFrame(rec, { png: pic(0), at: 0, action: true }), true);
  assert.equal(G.addFrame(rec, { png: pic(0), at: 1000 }), false, "unchanged page: no frame");
  assert.equal(G.addFrame(rec, { png: pic(1), at: 50 }), false, "too soon after the last");
  for (let i = 1; i <= 70; i++) G.addFrame(rec, { png: pic(i), at: i * 1000, action: i % 10 === 0 });
  assert.equal(rec.frames.length, G.GIF_FRAMES_MAX);
  assert.ok(rec.dropped >= 20);
  assert.ok(rec.frames[0].action && rec.frames[0].at === 0, "the first frame stays");
  assert.equal(rec.frames[rec.frames.length - 1].at, 70000, "the newest stays");
  for (let i = 10; i <= 70; i += 10) assert.ok(rec.frames.some((f) => f.at === i * 1000), "a step's frame stays: " + i);
  // Over the byte limit: frames are dropped (then it is made smaller) until it fits.
  const noisy = (s) => png(320, 200, (x, y) => [((x * 31 + y * 17 + s * 13) * 2654435761) >>> 24, ((x * 7 + y * 29 + s) * 2246822519) >>> 24, ((x + y * 3 + s * 5) * 3266489917) >>> 24]);
  const many = Array.from({ length: 12 }, (_, i) => ({ png: noisy(i), at: i * 300 }));
  const full = G.buildGif(many, {});
  const capped = G.buildGif(many, { maxBytes: Math.floor(full.gif.length / 3) });
  assert.ok(capped.gif.length <= Math.floor(full.gif.length / 3));
  assert.ok(capped.frames < 12 && capped.dropped > 0, capped.frames + " frames");
  assert.equal(gifInfo(capped.gif).frames, capped.frames);
});

test("the page shows an exported GIF in the step (a data:image/gif up to 400,000 characters), still only pictures", () => {
  const js = read("public/coder.js");
  assert.match(js, /u\.length <= 400000 && \/\^data:image\\\/gif;base64,/);
  assert.match(js, /The GIF Coder’s browser recorded/);
});

const listen = async (srv) => { await new Promise((r) => srv.listen(0, "127.0.0.1", r)); return "http://127.0.0.1:" + srv.address().port; };

test("for real (where Chromium is installed): start, three steps, stop, export → a GIF in the working folder with several frames; clear", async (t) => {
  if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine");
  const site = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end('<title>Demo</title><style>body{font:20px sans-serif;margin:40px}</style><h1 id="h">Count: 0</h1><button onclick="let h=document.getElementById(\'h\');h.textContent=\'Count: \'+(Number(h.textContent.split(\': \')[1])+1);document.body.style.background=[\'#fee\',\'#efe\',\'#eef\'][Number(h.textContent.split(\': \')[1])%3]">Add one</button><p><label>Name <input id="n"></label></p>');
  });
  const base = await listen(site);
  const root = mkdtempSync(path.join(tmpdir(), "coder-gif-root-"));
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "coder-gif-hub-")), "coder-browser");
  const hub = makeBrowserHub({ dir, allowEval: true });
  const evs = [];
  const call = async (name, args) => { const out = []; await CH.chromeTool(name, { args, id: "t" + evs.length, deps: { chrome: hub }, emit: (e) => evs.push(e), reply: (x) => out.push(x), root }); return out[0]; };
  try {
    assert.match(await call("navigate", { url: base + "/" }), /Page: Demo/);
    assert.match(await call("gif_creator", { action: "start_recording" }), /Recording tab 1/);
    const look = await call("find", { query: "Add one" });
    const btn = /(e\d+): button "Add one"/.exec(look)[1];
    const field = /(e\d+): textbox "Name"/.exec(await call("find", { query: "Name" }))[1];
    await call("computer", { action: "left_click", ref: btn });
    await call("computer", { action: "left_click", coordinate: [80, 120] });
    await call("computer", { action: "type", ref: field, text: "Ada" });
    assert.match(await call("computer", { action: "left_click", ref: btn }), /Count: 2|Add one/);
    const stopped = await call("gif_creator", { action: "stop_recording" });
    const n = Number(/(\d+) frames/.exec(stopped)[1]);
    assert.ok(n >= 5, stopped);
    assert.match(await call("gif_creator", { action: "export" }), /needs download: true/);
    const saved = await call("gif_creator", { action: "export", download: true, filename: "demo" });
    assert.match(saved, /Saved the GIF to .*demo\.gif/);
    const file = path.join(root, "demo.gif");
    assert.ok(existsSync(file));
    const info = gifInfo(readFileSync(file));
    assert.ok(info.frames > 1 && info.frames <= G.GIF_FRAMES_MAX, info.frames + " frames");
    assert.ok(info.width <= G.GIF_MAX_W && info.height <= G.GIF_MAX_H);
    assert.ok(readFileSync(file).length <= G.GIF_BYTES_MAX);
    const shown = evs.filter((e) => e.type === "result" && Array.isArray(e.thumbs)).pop();
    assert.ok(shown && /^data:image\/(gif|jpeg);base64,/.test(shown.thumbs[0]), "the GIF is shown in the chat");
    assert.match(await call("gif_creator", { action: "export", download: true, filename: "../out.gif" }), /Saved the GIF to .*out\.gif/, "a folder in the name is dropped");
    assert.ok(existsSync(path.join(root, "out.gif")));
    // After stop, steps add no frames; clear forgets the recording.
    await call("computer", { action: "left_click", ref: btn });
    assert.match(await call("gif_creator", { action: "clear" }), new RegExp("Cleared the recording of tab 1 \\(" + n + " frames\\)"));
    assert.match(await call("gif_creator", { action: "export", download: true }), /no recording in this tab/);
    assert.match(await call("gif_creator", { action: "clear" }), /no recording/);
  } finally {
    site.close();
    spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]);
  }
});
