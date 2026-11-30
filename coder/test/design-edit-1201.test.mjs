// DESIGN PAGES: EDIT AND EXPORT (2026-12-01). Claude Code's design canvas: "Select an element on an artboard and change it,
// and your edits save automatically. You can export each artboard as PNG or PDF." Coder's Design type: the owner and editors
// select an element and change it in a panel; each change saves the page's data file (the artifact capability's
// publishData, pinned to the version it was built on); viewers only review; PNG and PDF of each artboard, made in the page.
//
// Screenshots (deviceScaleFactor 2) go to docs/screens/design-edit-1201-*.png when DESIGN_EDIT_SCREENS=1.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import * as T from "../src/coder-page-types/index.mjs";
import { artifactNow } from "../src/coder-artifacts.mjs";
import { rememberPerson, setPerson } from "../src/coder-artifact-share.mjs";
import { pageLiveRoute } from "../src/coder-artifact-live.mjs";
import { BRIDGE_SCRIPT } from "../src/coder-artifact-caps.mjs";

let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { try { chromium = createRequire("/opt/node-tools/")("playwright").chromium; } catch { chromium = null; } }
const SHOTS = process.env.DESIGN_EDIT_SCREENS === "1";
const shotDir = new URL("../../docs/screens/", import.meta.url).pathname;
const KEY = "k".repeat(40);
function fakeBucket() {
  const m = new Map();
  return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; } };
}
const ANA = { id: "u1", email: "ana@test.dev" }, BO = { id: "u2", email: "bo@test.dev" }, CY = { id: "u3", email: "cy@test.dev" };
async function fixture(type = "design") {
  const bucket = fakeBucket();
  const env = { CODER_ON: "on", CODER_BUCKET: bucket, CODER_TOKEN_KEY: KEY, CODER_USERS: "ana@test.dev,bo@test.dev,cy@test.dev", APP_ORIGIN: "https://gofarther.dev" };
  for (const u of [ANA, BO, CY]) { await rememberPerson(bucket, u); await bucket.put("coder/" + u.id + "/profile.json", JSON.stringify({ email: u.email })); }
  const r = type ? await artifactNow(env, bucket, "u1", {}, { op: "publish", type, title: "Sign-in screens" }, { chat: "chat-one" }) : await artifactNow(env, bucket, "u1", {}, { html: "<!doctype html><title>x</title>", title: "Plain", capabilities: { artifact: {} } }, { chat: "chat-one" });
  assert.ok(r.ok, JSON.stringify(r));
  await setPerson(env, bucket, "u1", r.id, "bo", "editor");
  await setPerson(env, bucket, "u1", r.id, "cy", "viewer");
  return { bucket, env, id: r.id, link: String(r.pageLink).split("/page/")[1], r };
}
async function save(fx, user, data, base) {
  const url = new URL("https://gofarther.dev/api/coder/page-cap/" + fx.link);
  const req = new Request(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ cap: "artifact", op: "publishData", args: { data, base } }) });
  const r = await pageLiveRoute(req, fx.env, fx.bucket, ["page-cap", fx.link], url, { who: async () => user });
  return { status: r.status, data: await r.json() };
}

test("DE1 a Design page gets user, artifact and downloads; its instructions say edits save to the data file; no product names", async () => {
  const d = T.PAGE_TYPES.design;
  assert.deepEqual(d.capabilities, { user: {}, artifact: {}, downloads: {} });
  assert.match(d.instructions, /select an element on an artboard and change it, and their edits save to this data file automatically/);
  assert.match(d.instructions, /exports as PNG or PDF/);
  const fx = await fixture();
  assert.deepEqual(fx.r.capabilities, { user: {}, artifact: {}, downloads: {} });
  const html = d.render(d.normalize(d.sample).data, {});
  assert.ok(!/claude|anthropic/i.test(html.replace(/window\.claude/g, "")), "no product names in the page");
  for (const id of ["png", "pdf", "panel", "f-text", "f-fill", "f-x"]) assert.match(html, new RegExp('id="' + id + '"'));
});

test("DE2 the page saves its data (publishData): editors and the owner, pinned to a version; viewers refused; a stale pin is a conflict; the viewer is rebuilt", async () => {
  const fx = await fixture();
  const data = JSON.parse(JSON.stringify(T.PAGE_TYPES.design.sample));
  data.artboards[0].layers[0].text = "Hello again";
  assert.equal((await save(fx, CY, data, 1)).data.code, "not_writer", "a viewer can't");
  assert.equal((await save(fx, null, data, 1)).status, 404, "signed out: not there");
  assert.equal((await save(fx, BO, data)).data.code, "bad_base", "a pin is needed");
  assert.equal((await save(fx, BO, [1], 1)).data.code, "bad_data");
  const ok = await save(fx, BO, data, 1);
  assert.deepEqual([ok.status, ok.data.value], [200, { version: 2 }]);
  const read = await artifactNow(fx.env, fx.bucket, "u1", {}, { op: "read", id: fx.id }, { chat: "chat-one" });
  assert.equal(read.data.artboards[0].layers[0].text, "Hello again");
  assert.match(read.html, /Hello again/);
  assert.equal(read.version, 2);
  // (Built on version 1 while 2 is live: refused, nothing written.)
  data.artboards[0].layers[0].text = "Late";
  const late = await save(fx, ANA, data, 1);
  assert.deepEqual([late.status, late.data.code, late.data.value], [409, "conflict", { version: 2 }]);
  assert.deepEqual((await save(fx, ANA, data, 2)).data.value, { version: 3 });
  // (Bad data is refused by the type, as a publish from the chat would be.)
  assert.equal((await save(fx, ANA, { artboards: [] }, 3)).data.code, "publish");
  // (A plain page saves HTML, not data.)
  const plain = await fixture(null);
  assert.equal((await save(plain, ANA, data, 1)).data.code, "bad_op");
});

test("DE3 the bridge has publishData; the wrapper keeps a Design page open after a save (no reload) and keeps its version", () => {
  assert.match(BRIDGE_SCRIPT, /publishData:function\(d,b\)\{return call\('artifact','publishData',\{data:d,base:b\}\)\}/);
  const pv = readFileSync(new URL("../public/page-view.js", import.meta.url), "utf8");
  assert.match(pv, /if \(cap === 'artifact' && op === 'publishData'\) info\.version = r\.data\.value\.version;/);
});

// ── IN CHROMIUM ──
function stubs(canEdit, failWith) {
  return "<script>window.__dl=[];window.__saves=[];var V=4;window.claude={download:function(n,d,t){window.__dl.push({name:n,type:t,data:d});return Promise.resolve({offered:true})}," +
    "use:function(n){if(n==='user')return Promise.resolve({canEdit:function(){return Promise.resolve(" + (canEdit ? "true" : "false") + ")}});" +
    "if(n==='artifact')return Promise.resolve({version:function(){return Promise.resolve({version:V})},publishData:function(d,b){window.__saves.push({data:d,base:b});" +
    (failWith ? "return Promise.reject(Object.assign(new Error('x'),{code:'" + failWith + "'}))" : "V++;return Promise.resolve({version:V})") + "}});return Promise.resolve(null)}};</script>";
}
async function open(browser, { canEdit = true, failWith = "", w = 1280, h = 800 } = {}) {
  const d = T.PAGE_TYPES.design;
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => (r.request().url().startsWith("http") ? r.abort() : r.continue()));
  await page.setContent(d.render(d.normalize(d.sample).data, {}).replace("<head>", "<head>" + stubs(canEdit, failWith)), { waitUntil: "load" });
  await page.waitForTimeout(200);
  return { page, errors };
}
const shot = async (page, name) => { if (!SHOTS) return; mkdirSync(shotDir, { recursive: true }); await page.screenshot({ path: shotDir + "design-edit-1201-" + name + ".png" }); };

test("DE4 in Chromium: the owner selects an element, changes its text, size and color; it saves automatically with the version pin, token names kept", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser);
    assert.match(await page.textContent("#status"), /Select an element to change it/);
    assert.equal(await page.isHidden("#panel"), true);
    await page.click(".ab .k-text >> nth=0");
    assert.equal(await page.isVisible("#panel"), true);
    assert.equal(await page.textContent("#p-kind"), "Text on Sign in, phone");
    assert.equal(await page.inputValue("#f-text"), "Welcome back");
    assert.equal(await page.inputValue("#f-size"), "34");
    assert.equal(await page.isHidden("#l-fill"), true, "a text has no fill");
    await page.fill("#f-text", "Hello, Sam");
    await page.fill("#f-color", "accent");
    await page.fill("#f-size", "30");
    assert.equal(await page.textContent(".ab .k-text >> nth=0"), "Hello, Sam");
    await page.waitForFunction(() => window.__saves.length >= 1 && document.getElementById("status").textContent === "Saved");
    const saves = await page.evaluate(() => window.__saves);
    assert.equal(saves.length, 1, "changes close together save once");
    assert.equal(saves[0].base, 4, "pinned to the page's version");
    const l = saves[0].data.artboards[0].layers[0];
    assert.deepEqual([l.text, l.color, l.size], ["Hello, Sam", "accent", 30]);
    assert.equal(saves[0].data.artboards[0].background, "bg");
    assert.ok(!T.PAGE_TYPES.design.normalize(saves[0].data).error, "what it saves is a valid data file");
    await shot(page, "edit");
    // A button: fill by token, then a bad color is not taken.
    await page.click(".ab .k-button");
    assert.equal(await page.inputValue("#f-fill"), "", "the sample's button takes the default fill");
    await page.fill("#f-fill", "#1f8a4c");
    await page.fill("#f-fill", "red;}x");
    assert.equal(await page.getAttribute("#f-fill", "aria-invalid"), "true");
    await page.waitForFunction(() => window.__saves.length >= 2 && document.getElementById("status").textContent === "Saved");
    const last = await page.evaluate(() => window.__saves[window.__saves.length - 1]);
    assert.equal(last.base, 5, "the next save is pinned to the version the last one made");
    assert.equal(last.data.artboards[0].layers[4].fill, "#1f8a4c");
    // Escape deselects; typing in the panel doesn't zoom.
    await page.keyboard.press("Escape");
    assert.equal(await page.isHidden("#panel"), true);
    assert.deepEqual(errors, []);
    await page.close();
    // A phone-width view: the panel sits at the bottom.
    const ph = await open(browser, { w: 390, h: 760 });
    await ph.page.selectOption("#jump", "0");
    await ph.page.click(".ab .k-button >> nth=0");
    assert.equal(await ph.page.isVisible("#panel"), true);
    await shot(ph.page, "phone");
    await ph.page.close();
  } finally { await browser.close(); }
});

test("DE5 in Chromium: a viewer only reviews; a newer version saved elsewhere stops editing and says so", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const v = await open(browser, { canEdit: false });
    await v.page.click(".ab .k-text >> nth=0");
    assert.equal(await v.page.isHidden("#panel"), true);
    assert.equal(await v.page.evaluate(() => window.__design.editable()), false);
    assert.equal(await v.page.textContent("#status"), "");
    await shot(v.page, "viewer");
    await v.page.close();
    const c = await open(browser, { failWith: "conflict" });
    await c.page.click(".ab .k-text >> nth=0");
    await c.page.fill("#f-text", "Mine");
    await c.page.waitForFunction(() => /newer version was saved elsewhere/.test(document.getElementById("status").textContent));
    assert.equal(await c.page.evaluate(() => window.__design.editable()), false);
    assert.equal(await c.page.isHidden("#panel"), true);
    assert.deepEqual(c.errors, []);
    await c.page.close();
  } finally { await browser.close(); }
});

test("DE6 in Chromium: each artboard exports as PNG and as PDF, made in the page and handed over with downloads", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { page, errors } = await open(browser);
    await page.selectOption("#jump", "1");
    await page.click("#png");
    await page.waitForFunction(() => window.__dl.length === 1);
    const png = await page.evaluate(async () => { const f = window.__dl[0]; const b = new Uint8Array(await f.data.arrayBuffer()); const img = new Image(); img.src = URL.createObjectURL(f.data); await img.decode(); return { name: f.name, type: f.type, sig: [...b.slice(0, 4)], w: img.naturalWidth, h: img.naturalHeight }; });
    assert.deepEqual([png.name, png.type, png.sig], ["Signed-in-phone.png", "image/png", [137, 80, 78, 71]]);
    assert.deepEqual([png.w, png.h], [780, 1688], "the artboard at 2x");
    // The artboard of the selected element is the one exported.
    await page.click(".ab .k-input >> nth=0");
    await page.click("#pdf");
    await page.waitForFunction(() => window.__dl.length === 2);
    const pdf = await page.evaluate(async () => { const f = window.__dl[1]; const b = new Uint8Array(await f.data.arrayBuffer()); let s = ""; for (const x of b) s += String.fromCharCode(x); return { name: f.name, type: f.type, s }; });
    assert.deepEqual([pdf.name, pdf.type], ["Sign-in-phone.pdf", "application/pdf"]);
    assert.ok(pdf.s.startsWith("%PDF-1.4"));
    assert.match(pdf.s, /\/MediaBox\[0 0 390 844\]/);
    assert.match(pdf.s, /\/Width 780\/Height 1688\/ColorSpace\/DeviceRGB\/BitsPerComponent 8\/Filter\/DCTDecode/);
    assert.match(pdf.s, /%%EOF\n$/);
    // The cross-reference table points at each object.
    const xref = Number(/startxref\n(\d+)/.exec(pdf.s)[1]);
    assert.equal(pdf.s.slice(xref, xref + 4), "xref");
    const offs = pdf.s.slice(xref).split("\n").slice(3, 8).map((l) => Number(l.slice(0, 10)));
    offs.forEach((o, i) => assert.equal(pdf.s.slice(o, o + String(i + 1).length + 6), (i + 1) + " 0 obj"));
    // The PNG shows the design: the button's accent color is in it.
    const hasAccent = await page.evaluate(() => { const c = window.__design.paint(0, 1); const g = c.getContext("2d"); const p = g.getImageData(24 + 20, 388 + 10, 1, 1).data; return [p[0], p[1], p[2]]; });
    assert.deepEqual(hasAccent, [47, 111, 223]);
    await shot(page, "export");
    assert.deepEqual(errors, []);
    await page.close();
  } finally { await browser.close(); }
});
