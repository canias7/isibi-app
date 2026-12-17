// PASSWORD AND CARD FIELDS COVERED IN THE BROWSER PANE'S PICTURES (2026-12-17, the owner approved it): every picture Coder
// takes of the pane (a screenshot, a zoom, a GIF frame) has the page's password fields, card fields, [data-gloopy-secret]
// and any card number in its text covered with grey boxes (#9ca3af), painted on the captured pixels only, as the paused
// cloud browser does (container/gloopy-browser.mjs cardMasks; it leaves password boxes alone, the pane covers them too).
// The words Coder reads blank a card field's value and card numbers as ••••••. BM1-BM5 are plain; BM6-BM7 run a real
// Electron (under xvfb-run where there is no display) on a local checkout page.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = fileURLToPath(new URL(".", import.meta.url));
const P = require("../browser-pane.js");
const GREY = [0x9c, 0xa3, 0xaf];

test("BM1 card numbers in text are found however they are spaced (13-19 digits passing the Luhn check) and blanked", () => {
  const t = "Card on file: 4242 4242 4242 4242. Amex 3782-822463-10005, plain 4111111111111111, odd 4242  4242  4242  4242.";
  assert.equal(P.redactCardText(t), "Card on file: ••••••. Amex ••••••, plain ••••••, odd ••••••.");
  assert.equal(P.BLANKED, "••••••");
  // (Not a card: a number failing the check, too short, a phone number, an order number beside a card.)
  assert.equal(P.redactCardText("Order 4242 4242 4242 4243, call 555 123 4567, id 123456789012"), "Order 4242 4242 4242 4243, call 555 123 4567, id 123456789012");
  assert.equal(P.redactCardText("Order 12 4242 4242 4242 4242"), "Order 12 ••••••");
  assert.deepEqual(P.cardSpans("x 4242424242424242 y"), [[2, 18]]);
  assert.deepEqual(P.cardSpans(""), []);
});

test("BM2 the grey boxes are painted on the picture's own pixels (BGRA): those turn #9ca3af, every other pixel is left alone", () => {
  const W = 10, H = 6, buf = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) buf.set([0, 0, 255, 255], i * 4); // red
  const n = P.paintBoxes(buf, W, H, [{ x: 2, y: 1, w: 3, h: 2 }, { x: 8.5, y: 4.2, w: 10, h: 10 }, { x: -5, y: -5, w: 1, h: 1 }]);
  assert.equal(n, 2, "a box wholly off the picture is skipped");
  const rgb = (x, y) => { const i = (y * W + x) * 4; return [buf[i + 2], buf[i + 1], buf[i]]; };
  for (const [x, y] of [[2, 1], [4, 2], [8, 4], [9, 5]]) assert.deepEqual(rgb(x, y), GREY, x + "," + y);
  for (const [x, y] of [[1, 1], [5, 1], [2, 3], [7, 4], [0, 0]]) assert.deepEqual(rgb(x, y), [255, 0, 0], x + "," + y);
});

test("BM3 boxes in the page's CSS pixels go to the picture's pixels: scaled to its size (a 2x screen too) and, for zoom, offset by the region", () => {
  const b = [{ x: 20, y: 120, w: 200, h: 30 }];
  assert.deepEqual(P.pictureBoxes(b, { x: 0, y: 0, w: 800, h: 600 }, { width: 800, height: 600 }), [{ x: 18, y: 118, w: 204, h: 34 }], "2 CSS pixels more each side");
  assert.deepEqual(P.pictureBoxes(b, { x: 0, y: 0, w: 800, h: 600 }, { width: 1600, height: 1200 }), [{ x: 36, y: 236, w: 408, h: 68 }], "a high-density picture");
  // zoom: region [10, 110, 230, 160] made 4 times larger
  assert.deepEqual(P.pictureBoxes(b, { x: 10, y: 110, w: 220, h: 50 }, { width: 880, height: 200 }), [{ x: 32, y: 32, w: 816, h: 136 }]);
  assert.deepEqual(P.pictureBoxes(b, { x: 10, y: 10, w: 220, h: 50 }, { width: 880, height: 200 }), [], "a zoom on the email field only: nothing to cover");
  assert.deepEqual(P.pictureBoxes(b, null, { width: 1, height: 1 }), []);
});

test("BM4 a picture with secrets on it is painted through nativeImage; none on it: the same picture; can't be painted: never sent", async () => {
  const W = 40, H = 30;
  const made = [];
  const ni = { createFromBuffer: () => ({ getSize: () => ({ width: W, height: H }), toBitmap: () => Buffer.alloc(W * H * 4, 255) }), createFromBitmap: (buf, s) => { made.push({ buf, s }); return { isEmpty: () => false, buf }; } };
  const img = { toPNG: () => Buffer.from("png") };
  assert.equal(P.maskPicture(img, [], { x: 0, y: 0, w: 20, h: 15 }, ni), img, "no boxes: the picture as it was");
  const out = P.maskPicture(img, [{ x: 5, y: 5, w: 2, h: 2 }], { x: 0, y: 0, w: 20, h: 15 }, ni);
  assert.deepEqual(made[0].s, { width: W, height: H });
  const px = (x, y) => { const i = (y * W + x) * 4; return [out.buf[i + 2], out.buf[i + 1], out.buf[i]]; };
  assert.deepEqual(px(10, 10), GREY, "scaled 2x: (5,5) CSS is (10,10)");
  assert.deepEqual(px(30, 25), [255, 255, 255]);
  assert.throws(() => P.maskPicture(img, [{ x: 5, y: 5, w: 2, h: 2 }], { x: 0, y: 0, w: 20, h: 15 }, null), /cover/);
  // Through the pane: the page has a card field, and this test has no nativeImage to paint with, so no screenshot is sent
  // and no GIF frame; a page with none gets its screenshot as before (BG6 in browser-pane-1217).
  let boxes = [{ x: 1, y: 1, w: 10, h: 10 }];
  class View {
    constructor() { const wc = this.webContents = { url: "", on() {}, setWindowOpenHandler() {}, session: { webRequest: { onCompleted() {}, onErrorOccurred() {} } }, getURL: () => wc.url, getTitle: () => "T", isLoading: () => false, loadURL: async (u) => { wc.url = u; }, invalidate() {},
      executeJavaScript: async (js) => (js === P.MASK_JS ? { w: 600, h: 400, boxes } : "- heading \"Hi\" [ref=e1]"), capturePage: async () => ({ isEmpty: () => false, getSize: () => ({ width: 600, height: 400 }), toJPEG: () => Buffer.from("raw"), toPNG: () => Buffer.from("raw"), resize: () => null }), navigationHistory: { canGoBack: () => false, canGoForward: () => false } }; }
    setBounds(b) { this.bounds = b; } getBounds() { return this.bounds; } setVisible() {}
  }
  const pane = P.makePane({ View, win: () => ({ getContentSize: () => [1200, 800], contentView: { addChildView() {} } }), desk: { configFor: () => null }, send() {}, wait: async () => {} });
  const r = await pane.forAgent({ folder: "/a", op: "act", args: { action: "open", url: "https://example.com" } });
  assert.equal(r.shot, "", "never the uncovered picture");
  assert.match(r.text, /No screenshot this time/);
  assert.equal((await pane.forAgent({ folder: "/a", op: "cc", args: { op: "gifShot" } })).png, "");
  await assert.rejects(pane.forAgent({ folder: "/a", op: "cc", args: { op: "zoom", region: [0, 0, 50, 50] } }), /could not cover the page's password and card fields/);
  boxes = [];
  assert.equal((await pane.forAgent({ folder: "/a", op: "act", args: { action: "screenshot" } })).shot, Buffer.from("raw").toString("base64"), "nothing to cover: the picture as before");
});

test("BM5 what is covered: password fields, the cloud browser's card fields (the same list) and [data-gloopy-secret]; the pane never draws on the page", async () => {
  const g = await import("../../container/gloopy-browser.mjs").catch(() => null);
  if (g) assert.equal(P.CARD_FIELDS, g.CARD_FIELDS, "the same card fields as the cloud browser");
  else assert.match(readFileSync(new URL("../../container/gloopy-browser.mjs", import.meta.url), "utf8"), new RegExp("export const CARD_FIELDS = " + JSON.stringify(P.CARD_FIELDS.split(", ").slice(0, 3).join("', '")).slice(1, -1).replace(/[[\]()*^.|?+]/g, "\\$&")));
  assert.equal(P.MASK_FIELDS, "input[type=password i], " + P.CARD_FIELDS + ", [data-gloopy-secret]");
  assert.match(P.MASK_JS, /iframe, frame/, "same-origin frames too");
  // (No overlay and no style change in the page: the mask script only reads.)
  assert.doesNotMatch(P.MASK_JS, /appendChild|\.style\b|insertAdjacent|innerHTML\s*=/);
  const src = readFileSync(new URL("../browser-pane.js", import.meta.url), "utf8");
  assert.equal((src.match(/capturePage\(/g) || []).length, 2, "every capture goes through secretCapture");
  assert.match(src, /const masked = \(img, c\) =>/);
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
function run(extra = []) {
  const ud = mkdtempSync(join(tmpdir(), "pane-ud-"));
  const args = ["--no-sandbox", ...extra, "--user-data-dir=" + ud, join(here, "fixtures", "pane-mask-electron.js")];
  const r = process.platform === "linux" && !process.env.DISPLAY
    ? spawnSync("xvfb-run", ["-a", "-s", "-screen 0 1280x900x24", electron, ...args], { encoding: "utf8", timeout: 80000 })
    : spawnSync(electron, args, { encoding: "utf8", timeout: 80000 });
  const line = String(r.stdout || "").split("\n").find((l) => l.startsWith("PANE-RESULT "));
  assert.ok(line, "the run said what it saw: " + String(r.stderr || "").slice(-1500));
  const o = JSON.parse(line.slice("PANE-RESULT ".length));
  assert.equal(o.error, undefined, o.error);
  return o;
}
const near = (c, want, d = 14) => c && c.every((v, i) => Math.abs(v - want[i]) <= d);
function check(o) {
  // 1. the boxes found: the password, card number, expiry, security code, the card number in the text (whole and split),
  // the secret box and the frame's password; never the email field, the hidden card field or the red block
  const covers = (r) => o.mask.boxes.some((b) => b.x <= r.x + 1 && b.y <= r.y + 1 && b.x + b.w >= r.x + r.w - 1 && b.y + b.h >= r.y + r.h - 1);
  const touches = (r) => o.mask.boxes.some((b) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y);
  for (const id of ["pw", "cc", "exp", "cvc", "secret", "split"]) assert.ok(covers(o.rects[id]), id + ": " + JSON.stringify(o.mask.boxes));
  assert.ok(o.mask.boxes.some((b) => b.x > o.rects.plain.x + 100 && b.y >= o.rects.plain.y && b.y < o.rects.plain.y + 30), "the number in the text, by its own box");
  assert.ok(o.mask.boxes.some((b) => b.x >= 310 && b.x <= 312 && b.y >= 210 && b.y <= 212 && b.w === 100), "the frame's password, offset by the frame");
  assert.ok(!touches(o.rects.email), "not the email field");
  assert.ok(!touches(o.rects.red));
  assert.equal(o.mask.w, 800);
  // 2. the screenshot: grey over the secrets, the rest as it is
  for (const k of ["pw", "cc", "exp", "cvc", "secret", "iframePw"]) assert.ok(near(o.shot[k], GREY), k + ": " + JSON.stringify(o.shot[k]));
  assert.ok(near(o.textPixel, GREY), "the card number in the text: " + JSON.stringify(o.textPixel));
  assert.ok(near(o.shot.email, [255, 255, 255]), "email: " + JSON.stringify(o.shot.email));
  assert.ok(near(o.shot.red, [255, 0, 0], 30), "red: " + JSON.stringify(o.shot.red));
  assert.ok(near(o.shot.blank, [255, 255, 255]));
  // 3. the person's own view is not changed
  assert.equal(o.elsAfter, o.elsBefore, "nothing added to the page");
  assert.ok(near(o.raw.cc, [255, 255, 255]), "the pane itself still shows the card field: " + JSON.stringify(o.raw.cc));
  // 4. zoom
  assert.ok(near(o.zoomCard.mid, GREY), "zoom on the card field: " + JSON.stringify(o.zoomCard));
  assert.ok(near(o.zoomEmail, [255, 255, 255]), "zoom on the email field: " + JSON.stringify(o.zoomEmail));
  // 5. a GIF frame
  for (const k of ["pw", "cc", "cvc", "iframePw"]) assert.ok(near(o.gif[k], GREY), "gif " + k);
  assert.ok(near(o.gif.email, [255, 255, 255]));
  // 6. the words: card values and numbers blanked, the email shown, the password never
  assert.match(o.outline, /- textbox "Card number" \[ref=e\d+\]: ••••••/);
  assert.match(o.outline, /- textbox "Expiry" \[ref=e\d+\]: ••••••/);
  assert.match(o.outline, /- textbox "Security code" \[ref=e\d+\]: ••••••/);
  assert.match(o.outline, /- textbox "Email" \[ref=e\d+\]: ada@example\.com/);
  assert.match(o.outline, /Card on file: ••••••/);
  assert.doesNotMatch(o.outline, /4242|4111|hunter22|12\/30|: 123\b/);
  assert.match(o.text, /Card on file: ••••••/);
  assert.doesNotMatch(o.text, /4242|4111/);
  assert.equal(o.info.name, "Card number");
}

test("BM6 in Electron: the screenshot, zoom and GIF frames cover the password and card fields, the text's card numbers and a frame's password, never the email field; the pane's own view is unchanged; the words are blanked", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  check(run());
});

test("BM7 in Electron on a high-density screen (scale 2): the boxes land on the same fields", { skip: !runnable && "no Electron to run (or no display)", timeout: 90000 }, () => {
  check(run(["--force-device-scale-factor=2"]));
});
