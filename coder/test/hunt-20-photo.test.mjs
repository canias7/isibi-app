// A PHOTO MATE ASKED FOR, UNDER THE PAGE'S REAL HEADERS (2026-12-26): what the page may load is decided by them, so the photo is read as
// the site serves the page; and its limits.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { site, chromium, skip as noPw, ORIGIN } from "./phone-site.mjs";
import { shell, IOS_UA } from "./fixtures/phone-shell.mjs";
import { phonePlugin, phoneServer, ask } from "./fixtures/phone-tools.mjs";
import { phoneApi } from "./fixtures/phone-list.mjs";
import { withPageHeaders } from "../src/coder-page.mjs";
import { cleanAnswer } from "../container/gloopy-phonetools.mjs";

const skip = { ...noPw, timeout: 90000 };
let B = null;
const browser = async () => (B = B || await chromium.launch({ args: ["--no-sandbox"] }));
test.after(async () => { if (B) await B.close(); });
const CSP = withPageHeaders(new Response("")).headers.get("content-security-policy");

async function card() {
  const v = phoneServer({ asks: [ask(2, "photo.ask", { why: "the label" }, "get a photo")] }), g = phoneApi({ state: { running: false } });
  const s = await site(await browser(), { ua: IOS_UA, start: "/docs", ready: false, init: shell() + phonePlugin({}), api: async (k, b, u) => v.api(k, b) || g.api(k, b, u) }), p = s.page;
  await s.ctx.route(ORIGIN + "/gloopy", (r) => r.fulfill({ contentType: "text/html", headers: { "content-security-policy": CSP }, body: readFileSync(new URL("../public/index.html", import.meta.url)) }));
  await p.goto(ORIGIN + "/gloopy"); await p.waitForSelector(".gf-pt");
  const pick = async (file) => { const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click('.gf-pt [data-k="yes"]')]); await fc.setFiles(file); };
  return { ...s, p, v, pick };
}
/** A picture of this size, as a phone's camera would give it. `noise`: hard to make small. */
const shot = async (p, w, h, noise = false) => Buffer.from((await p.evaluate(([W, H, N]) => {
  const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"); x.fillStyle = "#357"; x.fillRect(0, 0, W, H);
  if (N) { const d = x.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 65536) crypto.getRandomValues(d.data.subarray(i, Math.min(i + 65536, d.data.length))); for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255; x.putImageData(d, 0, 0); }
  return c.toDataURL("image/jpeg", .9);
}, [w, h, noise])).split(",")[1], "base64");

test("H20-4 a picked photo reaches Mate; one that is no picture is said so and another can be picked", skip, async () => {
  const a = await card(); await a.pick({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a picture") });
  await a.p.waitForFunction(() => /could not be read/.test(document.querySelector(".gf-pt p").textContent)); assert.equal(a.v.of("answer").length, 0);
  await a.pick({ name: "IMG_1.jpg", mimeType: "image/jpeg", buffer: await shot(a.p, 4032, 3024) });
  await a.p.waitForSelector(".gf-pt", { state: "detached", timeout: 15000 }); const photo = a.v.of("answer")[0].result.photo;
  assert.equal(cleanAnswer("photo.ask", { photo }).bad, undefined); assert.deepEqual(await a.p.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); return [i.naturalWidth, i.naturalHeight]; }, photo), [2000, 1500]);
  assert.deepEqual(a.errors, []); await a.ctx.close();
});
test("H20-5 the hardest photo to make small still goes under the server's size", skip, async () => {
  const a = await card(); await a.pick({ name: "n.jpg", mimeType: "image/jpeg", buffer: await shot(a.p, 3000, 3000, true) });
  await a.p.waitForSelector(".gf-pt", { state: "detached", timeout: 30000 }); const photo = a.v.of("answer")[0].result.photo; assert.ok(photo.length < 3_900_000, String(photo.length)); assert.equal(cleanAnswer("photo.ask", { photo }).bad, undefined); await a.ctx.close();
});
