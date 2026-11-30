// CODER'S BROWSER, ROUND 3 (2026-11-30): gif_creator's two remaining export options from Claude in Chrome's tool list,
// showDragPaths (a drag's path drawn on its frame) and quality (1 to 30, lower is better).
// container/coder-gif.mjs (drawDrag, qualityColours, quantize), container/coder-chrome.mjs (the drag sent with the frame,
// the schema) and container/gloopy-browser.mjs (the frame keeps it).
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { deflateSync } from "node:zlib";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as G from "../container/coder-gif.mjs";
import * as CH from "../container/coder-chrome.mjs";
import { makeBrowserHub, hasBrowser } from "../container/gloopy-browser.mjs";

function png(w, h, fn) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(fn(x, y), y * (w * 3 + 1) + 1 + x * 3);
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); return Buffer.concat([l, Buffer.from(t), d, Buffer.alloc(4)]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const px = (img, x, y) => Array.from(img.rgb.subarray((y * img.width + x) * 3, (y * img.width + x) * 3 + 3));
const blank = (w, h) => ({ width: w, height: h, rgb: new Uint8Array(w * h * 3).fill(200) });

test("schema: gif_creator export options carry showDragPaths and quality (1 to 30)", () => {
  const t = CH.CHROME_TOOLS.find((x) => (x.function || x).name === "gif_creator");
  const props = (t.function || t).parameters.properties.options.properties;
  assert.equal(props.showDragPaths.type, "boolean");
  assert.deepEqual([props.quality.minimum, props.quality.maximum], [1, 30]);
});

test("qualityColours: none given keeps 256; 1 keeps 256; 30 keeps 16; clamped and monotone", () => {
  assert.equal(G.qualityColours(undefined), 256);
  assert.equal(G.qualityColours(1), 256);
  assert.equal(G.qualityColours(30), 16);
  assert.equal(G.qualityColours(99), 16);
  assert.equal(G.qualityColours(-5), 256);
  assert.equal(G.qualityColours("x"), 256);
  assert.ok(G.qualityColours(10) > G.qualityColours(20));
});

test("quantize keeps at most the colours asked for (plus the four marks)", () => {
  const img = { width: 64, height: 64, rgb: new Uint8Array(64 * 64 * 3) };
  for (let i = 0; i < 64 * 64; i++) { img.rgb[i * 3] = (i * 7) & 255; img.rgb[i * 3 + 1] = (i * 13) & 255; img.rgb[i * 3 + 2] = (i * 29) & 255; }
  const used = (q) => new Set(G.quantize(img, q).indices).size;
  assert.ok(used(16) <= 16);
  assert.ok(used(256) > used(16));
});

test("drawDrag: red along the line, a ring at the end; untouched far away", () => {
  const img = blank(100, 60);
  G.drawDrag(img, 10, 30, 90, 30);
  assert.deepEqual(px(img, 50, 30), G.MARK.red);
  assert.deepEqual(px(img, 10, 30), G.MARK.red);
  assert.deepEqual(px(img, 50, 5), [200, 200, 200]);
});

test("buildGif: a frame with a drag gets its path unless showDragPaths is false; quality makes it no bigger", () => {
  const shot = png(120, 80, (x, y) => [(x * 2) & 255, (y * 3) & 255, (x + y) & 255]);
  const frames = [{ png: shot, at: 0 }, { png: shot, at: 500, action: true, drag: { x0: 10, y0: 40, x: 110, y: 40 } }];
  const on = G.buildGif(frames, { showProgressBar: false, showActionLabels: false });
  const off = G.buildGif(frames, { showProgressBar: false, showActionLabels: false, showDragPaths: false });
  assert.notDeepEqual(on.gif, off.gif);
  const low = G.buildGif(frames, { quality: 30 });
  const full = G.buildGif(frames, {});
  assert.ok(low.gif.length <= full.gif.length, low.gif.length + " vs " + full.gif.length);
});

test("coder-chrome sends a drag's start and end with its frame (a fake hub)", async () => {
  const sent = [];
  const hub = {
    cc: async (op, x) => { sent.push([op, x]); if (op === "gifStart") return { on: true, frames: 1 }; return { ok: true, frames: 1 }; },
    act: async () => ({ page: "Page: x" }), state: { rec: new Set() },
  };
  CH.chromeState(hub).rec.add(0);
  await CH.chromeTool("computer", { args: { action: "left_click_drag", start_coordinate: [5, 6], coordinate: [70, 80] }, id: "d", deps: { chrome: hub }, emit: () => {}, reply: () => {}, auto: true }).catch(() => {});
  const f = sent.find(([op]) => op === "gifFrame");
  assert.ok(f, "a frame was asked for: " + JSON.stringify(sent.map((s) => s[0])));
  assert.deepEqual(f[1].drag, { x0: 5, y0: 6, x: 70, y: 80 });
});

const listen = async (srv) => { await new Promise((r) => srv.listen(0, "127.0.0.1", r)); return "http://127.0.0.1:" + srv.address().port; };

test("for real (where Chromium is installed): a recorded drag, exported with quality 20 and drag paths", async (t) => {
  if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine");
  const site = http.createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end('<title>Drag</title><div id="b" draggable="true" style="width:80px;height:80px;background:#36c">box</div><div id="z" style="width:200px;height:120px;border:2px dashed #999">drop</div>'); });
  const base = await listen(site);
  const root = mkdtempSync(path.join(tmpdir(), "coder-r3-root-"));
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "coder-r3-hub-")), "coder-browser");
  const hub = makeBrowserHub({ dir, allowEval: true });
  const call = async (name, args) => { const out = []; await CH.chromeTool(name, { args, id: "r", deps: { chrome: hub }, emit: () => {}, reply: (x) => out.push(x), root }); return out[0]; };
  try {
    assert.match(await call("navigate", { url: base + "/" }), /Page: Drag/);
    await call("gif_creator", { action: "start_recording" });
    await call("computer", { action: "left_click_drag", start_coordinate: [40, 40], coordinate: [120, 160] });
    await call("gif_creator", { action: "stop_recording" });
    const saved = await call("gif_creator", { action: "export", download: true, filename: "drag", options: { quality: 20, showDragPaths: true } });
    assert.match(saved, /Saved the GIF to .*drag\.gif/);
    assert.equal(readFileSync(path.join(root, "drag.gif")).toString("latin1", 0, 6), "GIF89a");
  } finally {
    site.close();
    spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]);
  }
});
