// CODER'S CHAT PAGE, PICTURES AND PASTING (2026-12-26).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium, openChat, say, sleep, withChat } from "./chat-harness.mjs";

const opt = { skip: chromium ? false : "no browser here", timeout: 120000 };
/** A picture drawn in the page and added with the file box -> its address and one pixel of what will be sent. */
const add = (p, o) => p.evaluate(async (o) => {
  for (const b of document.querySelectorAll("[data-unpic]")) b.click();
  const c = document.createElement("canvas"); c.width = o.w; c.height = o.h; const g = c.getContext("2d");
  if (o.noise) { const d = g.createImageData(o.w, o.h); for (let i = 0; i < d.data.length; i++) d.data[i] = Math.random() * 256; for (let i = 3; i < 4 * o.w * 20; i += 4) d.data[i] = 0; g.putImageData(d, 0, 0); } else if (!o.clear) { g.fillStyle = "#c00"; g.fillRect(0, 0, o.w, o.h); }
  const b = await new Promise((r) => c.toBlob(r, o.type)), dt = new DataTransfer(); dt.items.add(new File([b], "a", { type: o.type }));
  const f = document.querySelector("#cdFile"); f.files = dt.files; f.dispatchEvent(new Event("change", { bubbles: true }));
  for (let i = 0; i < 100 && !document.querySelector(".cd-pic img"); i++) await new Promise((r) => setTimeout(r, 100));
  const im = document.querySelector(".cd-pic img"); await im.decode(); const d = document.createElement("canvas"); d.width = im.naturalWidth; d.height = im.naturalHeight; const x = d.getContext("2d"); x.drawImage(im, 0, 0);
  return { type: im.src.slice(5, im.src.indexOf(";")), size: im.src.length, w: im.naturalWidth, h: im.naturalHeight, px: [...x.getImageData(0, 0, 1, 1).data] };
}, o);

test("H13-20 a picture with a clear background stays clear, or is white when it must be made smaller: never black; a very thin one still goes", opt, async () => {
  await withChat(() => say("ok"), async ({ p, errors }) => {
    await openChat(p, "shop", "Fixed");
    let r = await add(p, { w: 20, h: 20, type: "image/webp", clear: true }); assert.equal(r.type, "image/png"); assert.equal(r.px[3], 0, "still clear");
    r = await add(p, { w: 20, h: 20, type: "image/webp" }); assert.equal(r.type, "image/jpeg", "a plain one as before");
    r = await add(p, { w: 1500, h: 1500, type: "image/png", noise: true }); assert.equal(r.type, "image/jpeg"); assert.ok(r.px.slice(0, 3).every((v) => v > 200), "white, not black: " + r.px); assert.ok(r.size < 2_000_000, String(r.size));
    r = await add(p, { w: 9000, h: 1, type: "image/png" }); assert.deepEqual([r.w, r.h], [1600, 1]);
    assert.deepEqual(errors, []);
  });
});

test("H13-21 cells copied from a spreadsheet go in as text, not as the picture that comes with them; a copied picture still goes in as a picture", opt, async () => {
  await withChat(() => say("ok"), async ({ p, errors }) => {
    await openChat(p, "shop", "Fixed");
    const paste = (o) => p.evaluate(async (o) => {
      const c = document.createElement("canvas"); c.width = c.height = 8; const b = await new Promise((r) => c.toBlob(r)), dt = new DataTransfer();
      if (o.text) dt.setData("text/plain", o.text); if (o.html) dt.setData("text/html", o.html); dt.items.add(new File([b], "image.png", { type: "image/png" }));
      const i = document.querySelector("#cdIn"); i.focus(); return i.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    }, o);
    assert.equal(await paste({ text: "a\tb\nc\td", html: "<table><tr><td>a</td></tr></table>" }), true, "the browser puts the words in"); await sleep(300); assert.equal(await p.locator(".cd-pic img").count(), 0);
    assert.equal(await paste({ html: '<img src="https://x.example/a.png">' }), false); await p.locator(".cd-pic img").waitFor();
    assert.deepEqual(errors, []);
  });
});

test("H13-22 a file dropped anywhere on the chat goes in the box once, and never opens in place of the page; dragged words are left alone", opt, async () => {
  await withChat(() => say("ok"), async ({ p, errors }) => {
    await openChat(p, "shop", "Fixed");
    const drop = (sel, words) => p.evaluate(([sel, words]) => { const dt = new DataTransfer(); if (words) dt.setData("text/plain", "x"); else dt.items.add(new File(["x"], "a.txt", { type: "text/plain" })); return ["dragover", "drop"].map((k) => document.querySelector(sel).dispatchEvent(new DragEvent(k, { dataTransfer: dt, bubbles: true, cancelable: true }))); }, [sel, words]);
    for (const [sel, n] of [["#cdTitleBar", 1], ["#cdSideNew", 2], ["#cdIn", 3]]) { assert.deepEqual(await drop(sel), [false, false], sel); await p.waitForFunction((n) => document.querySelectorAll(".cd-file-chip").length === n, n); }
    assert.deepEqual(await drop("#cdTitleBar", true), [true, true]);
    await p.click("#cdSideNew"); await p.locator("#cdNlIn").waitFor(); assert.deepEqual(await drop("#cdSideNew"), [false, false]); await sleep(400); assert.equal(await p.locator(".cd-file-chip").count(), 1); assert.deepEqual(errors, []);
  });
});
