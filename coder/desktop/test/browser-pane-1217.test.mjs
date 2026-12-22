// THE BROWSER PANE'S MISSING STEPS (2026-12-17, from the live full test of Coder's browser tools in the desktop app):
// form_input on a checkbox typed "true" into the Name field; left_click_drag, zoom, file_upload, upload_image and gif_creator
// said "not available in the Browser pane"; a navigate to a page of the running preview server said "Started …" each time.
// BG1-BG2 use a pretend view; BG3 runs a real Electron (under xvfb-run where there is no display) on a local test page.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = fileURLToPath(new URL(".", import.meta.url));
const { makePane } = require("../browser-pane.js");

function fake(desk) {
  class View {
    constructor() { const wc = this.webContents = { url: "", title: "", on() {}, setWindowOpenHandler() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } },
      getURL: () => wc.url, getTitle: () => wc.title, isLoading: () => false, loadURL: async (u) => { wc.url = u; wc.title = "T"; },
      executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => null, navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds(b) { this.bounds = b; } setVisible() {} getBounds() { return this.bounds; }
  }
  const w = { getContentSize: () => [1200, 800], contentView: { addChildView() {} } };
  const upDir = mkdtempSync(join(tmpdir(), "bg-up-"));
  return { pane: makePane({ View, win: () => w, desk, send() {}, wait: async () => {}, upDir }), upDir };
}

test("BG1 a page of the running preview server is opened, not started again, and said so", async () => {
  const calls = [];
  let running = false;
  const desk = { configFor: () => ({ name: "testsite" }), previewStart: async (o) => { calls.push(o); const r = { ok: true, url: "http://localhost:8765", port: 8765, ...(running ? { already: true } : {}) }; running = true; return r; } };
  const { pane } = fake(desk);
  let r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "http://localhost:8765/" } });
  assert.match(r.text, /^Did: Started testsite \(\.coder\/launch\.json\) and opened http:\/\/localhost:8765\/$/m);
  r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "http://localhost:8765/page2.html" } });
  assert.match(r.text, /^Did: Opened http:\/\/localhost:8765\/page2\.html$/m, "already running: Opened");
  assert.doesNotMatch(r.text, /Started/);
  // (desk.previewStart itself never starts a running server again, and says `already`.)
  const src = readFileSync(new URL("../desk.js", import.meta.url), "utf8");
  assert.match(src, /if \(servers\.has\(k\)\) \{ const s = servers\.get\(k\); return open \? \{ \.\.\.\(await show\(s\.url, folder\)\), port: s\.port, already: true \} : \{ ok: true, url: s\.url, port: s\.port, already: true \}; \}/);
  // (Running on another port than the address asked: opened there, and said so.)
  const { pane: p2 } = fake({ configFor: () => ({ name: "testsite" }), previewStart: async () => ({ ok: true, url: "http://localhost:8766", port: 8766, already: true }) });
  r = await p2.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "http://localhost:8765/x" } });
  assert.match(r.text, /^Did: Opened http:\/\/localhost:8766\/x \(testsite is running on port 8766\)$/m);
});

test("BG2 files made ready for an upload: only this app's folder, a clean name, 10 MB at most; the pane's steps no longer say not available", async () => {
  const { pane, upDir } = fake({ configFor: () => null });
  const s = await pane.forAgent({ folder: "/a", op: "stage", args: { name: "../../etc/x.txt", data: Buffer.from("hi").toString("base64") } });
  assert.match(s.staged, /^u[0-9a-f]{12}$/);
  assert.equal(s.name, "x.txt");
  assert.deepEqual(readdirSync(join(upDir, s.staged)), ["x.txt"]);
  await assert.rejects(pane.forAgent({ folder: "/a", op: "stage", args: { name: "big.bin", data: Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64") } }), /over 10 MB/);
  await assert.rejects(pane.forAgent({ folder: "/a", op: "stage", args: { name: "", data: "aGk=" } }), /give the file's name/);
  const src = readFileSync(new URL("../browser-pane.js", import.meta.url), "utf8");
  for (const op of ["formInput", "drag", "zoom", "upload", "drop", "gifShot", "gifPoint"]) assert.match(src, new RegExp('op === "' + op + '"'), op);
  assert.match(src, /if \(kind === "upload"\) return upload\(/);
  assert.doesNotMatch(src, /async stage\(\) \{ throw new Error\(NOT_HERE\); \}/);
});

// ── A REAL ELECTRON ─────────────────────────────────────────────────────────────────────────────────────────────────────
const electron = (() => {
  for (const d of [join(here, ".."), join(here, "..", "..", "..", "..", "..", "..", "coder", "desktop")]) {
    try { const p = require(require.resolve("electron", { paths: [d] })); if (typeof p === "string" && existsSync(p)) return p; } catch { /* not here */ }
  }
  return "";
})();
const hasXvfb = process.platform === "linux" && !process.env.DISPLAY ? spawnSync("sh", ["-c", "command -v xvfb-run"]).status === 0 : true;
const runnable = electron && hasXvfb && process.platform !== "win32";

test("BG3 in Electron: form_input ticks, chooses and sets with input and change events; a drag does HTML drag and drop and a plain mouse drag; zoom; files into a file field and dropped on the page; GIF frames", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "pane-gaps-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  // 1. form_input
  assert.match(o.outline, /- checkbox "I agree" \[ref=e2\]/, "a field by its label");
  assert.equal(o.agree, "Did: Ticked e2");
  assert.equal(o.radio, "Did: Chose e4");
  assert.equal(o.select, 'Did: Chose "Green" in e5');
  assert.equal(o.name, 'Did: Set e1 to "Ada"');
  assert.equal(o.untick, "Did: Unticked e2"); assert.equal(o.retick, "Did: Ticked e2");
  assert.equal(o.badDay.error, 'that date field did not take "next week" (it holds "2026-12-17"): give a value in its own format', "left as it was");
  assert.match(o.pw.error, /password field/);
  assert.deepEqual({ ...o.form, ev: undefined }, { name: "Ada", agree: true, r2: true, color: "g", qty: "7", day: "2026-12-17", ev: undefined }, "the Name field holds Ada, not true");
  for (const id of ["agree", "r2", "color", "name", "qty", "day"]) { assert.ok(o.form.ev.change[id] >= 1, "change on " + id); assert.ok(o.form.ev.input[id] >= 1, "input on " + id); }
  // 2. left_click_drag
  assert.deepEqual(o.drag.dropped, "moved", "HTML drag and drop: the drop got the drag's data");
  assert.equal(o.drag.dst, "got moved");
  assert.deepEqual(o.drag.down, [40, 340]); assert.deepEqual(o.drag.up, [200, 380]);
  assert.ok(o.drag.moves >= 5, "moves in between: " + o.drag.moves);
  // 3. zoom
  assert.equal(o.zoom.type, "png");
  assert.deepEqual(o.zoom.region, [500, 200, 540, 240]);
  assert.ok(o.zoom.w >= 160 && o.zoom.h >= 160, "made larger: " + o.zoom.w + "x" + o.zoom.h);
  assert.ok(o.zoom.rgb.every((c, i) => Math.abs(c - [204, 0, 204][i]) <= 8), JSON.stringify(o.zoom.rgb));
  assert.match(o.zoomBad.error, /empty or outside the page/);
  // 4. file_upload
  assert.equal(o.upload, "Did: Uploaded a.txt, b.png into e9");
  assert.deepEqual(o.files.names, ["a.txt:5", "b.png:4"]);
  assert.equal(o.files.change, 1); assert.equal(o.files.input, 1);
  assert.match(o.uploadWrong.error, /is not a file field/);
  // 5. upload_image dropped on the page
  assert.equal(o.drop, "Did: Dropped shot.png on [360, 360]");
  assert.deepEqual(o.zone, { file: "shot.png:7", trusted: true });
  // 6. GIF frames in the screenshot's pixels
  assert.deepEqual(o.gifShot, { width: 800, height: 600 });
  assert.ok(Number.isFinite(o.gifPoint.x) && Number.isFinite(o.gifPoint.y));
  assert.match(o.notHere.error, /not available in the Browser pane/);
});

test("BG4 in Electron, end to end: Coder's browser tools (form_input, left_click_drag, zoom, file_upload, upload_image, gif_creator) through the pane hub, on a local page with no card", { skip: !runnable && "no Electron to run (or no display)", timeout: 120000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", "--user-data-dir=" + ud, join(here, "fixtures", "pane-tools-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 110000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 110000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  for (const k of ["form", "formName", "drag", "shot", "zoom", "upload", "image", "gifStart", "gifStop", "gifExport"]) { assert.equal(o[k].code, 0, k + ": " + o[k].said); assert.doesNotMatch(o[k].said, /not available in the Browser pane/, k); }
  assert.match(o.form.said, /Did: Ticked e2/);
  assert.match(o.drag.said, /Did: Dragged from \[60, 230\] to \[360, 245\]/);
  assert.match(o.zoom.said, /^Zoomed in on \[300, 200, 420, 290\] \(image id: ss_\d+; upload_image takes it\)\.$/);
  assert.match(o.upload.said, /^Uploaded notes\.txt\./);
  assert.match(o.image.said, /Dropped zoom\.png on \[360, 360\]/);
  assert.match(o.gifExport.said, /^Saved the GIF to .*demo\.gif \(\d+ frames, 800×600, /);
  assert.equal(o.gifFile.head, "GIF89a");
  assert.deepEqual(o.page, { agree: true, name: "Ada", ev: { dropped: "moved", file: "notes.txt:10", zone: "zoom.png:image/png" } });
  assert.deepEqual(o.cards, [], "the project's own local page asks nothing");
});

test("BG5 in Electron on a high-density screen (scale 2): screenshots are in the page's own pixels, so drags and zooms land where Coder read them", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", "--force-device-scale-factor=2", "--user-data-dir=" + ud, join(here, "fixtures", "pane-gaps-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  assert.deepEqual(o.gifShot, { width: 800, height: 600 }, "the pane's size, not twice it");
  assert.equal(o.drag.dropped, "moved");
  assert.deepEqual(o.drag.down, [40, 340]);
  assert.ok(o.zoom.rgb.every((c, i) => Math.abs(c - [204, 0, 204][i]) <= 8));
});

// THE MAC (2026-12-17, build 0.1.59's BP4 on the Mac runner: "a picture with the pane never opened", null). On a Mac a
// resize of the capture can give an empty picture; a screenshot is never lost to the resize: the full-size one is used.
test("BG6 a screenshot that can't be resized to the pane's size is sent at full size, never dropped (resize empty or failing)", async () => {
  const added = [];
  class View {
    constructor() { const wc = this.webContents = { url: "", on() {}, setWindowOpenHandler() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } },
      getURL: () => wc.url, getTitle: () => "T", isLoading: () => false, loadURL: async (u) => { wc.url = u; }, invalidate() {},
      executeJavaScript: async () => "- heading \"Hi\" [ref=e1]", capturePage: async () => wc.img, navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; added.push(this); }
    setBounds(b) { this.bounds = b; } getBounds() { return this.bounds; } setVisible() {}
  }
  const w = { getContentSize: () => [1200, 800], contentView: { addChildView() {} } };
  const pane = makePane({ View, win: () => w, desk: { configFor: () => null }, send() {}, wait: async () => {} });
  await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com" } });
  const wc = added[0].webContents, bw = added[0].bounds.width;
  const pic = (resize) => ({ isEmpty: () => false, getSize: () => ({ width: bw * 2, height: 800 }), toJPEG: () => Buffer.from("full"), toPNG: () => Buffer.from("full"), resize });
  const shot = async () => (await pane.forAgent({ folder: "/a", op: "act", args: { action: "screenshot" } })).shot;
  wc.img = pic(() => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }), toJPEG: () => Buffer.alloc(0) }));
  assert.equal(await shot(), Buffer.from("full").toString("base64"), "an empty resize: the full-size picture");
  wc.img = pic(() => { throw new Error("no 1x picture"); });
  assert.equal(await shot(), Buffer.from("full").toString("base64"), "a failing resize: the full-size picture");
  let asked = null;
  wc.img = pic((o) => { asked = o; return { isEmpty: () => false, getSize: () => ({ width: o.width, height: o.height }), toJPEG: () => Buffer.from("small") }; });
  assert.equal(await shot(), Buffer.from("small").toString("base64"), "a good resize: the pane's size");
  assert.deepEqual(asked, { width: bw, height: 400, quality: "good" });
  const g = await pane.forAgent({ folder: "/a", op: "cc", args: { op: "gifShot" } }).catch((e) => ({ err: e.message }));
  assert.ok(g && (g.png !== undefined || g.err), JSON.stringify(g));
});
