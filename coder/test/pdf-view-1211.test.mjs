// A PDF'S REAL PAGES IN THE ATTACHMENT PREVIEW (owner, 2026-12-11).
//   PV1 pdf.js (public/vendor/pdfjs) is served by Coder's Worker from public/ as JavaScript, with the page's safety headers
//       unchanged (scripts and workers only from its own address; no frame or object allowed).
//   PV2 The page loads pdf.js only when a PDF preview opens, and draws pages on a canvas.
//   PV3 In Chromium: a 2-page PDF chip in the box opens a canvas, "Page 1 of 2"; › and → turn to page 2, ‹ and ← back;
//       a sent message's PDF chip does the same.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath, servePage, withPageHeaders } from "../src/coder-page.mjs";
// The browser test runs under the page's real rules, so a blocked script or worker would show.
const REAL_CSP = withPageHeaders(new Response("")).headers.get("content-security-policy");

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.PDF_VIEW_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", SHOP = "/Users/ana/projects/shop";
const FILES = ["README.md", "package.json", "src/cart.js", "src/cart.test.js", "src/checkout/pay.js", "docs/cart design.md"];
const givePicture = (p, how) => p.evaluate(async (how) => { const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d"); g.fillStyle = "#ffa500"; g.fillRect(0, 0, 640, 400); g.fillStyle = "red"; g.beginPath(); g.arc(320, 200, 120, 0, 7); g.fill(); const blob = await new Promise((ok) => c.toBlob(ok, "image/png")); const dt = new DataTransfer(); dt.items.add(new File([blob], "pic.png", { type: "image/png" })); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, how);
// `__oldRunner`: a runner from before 2026-12-04 answers /state?files=1 as a plain state (no list).
const BRIDGE = `(() => { window.__calls = []; window.__turns = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }), start: async (o) => { window.__calls.push(['start', o.chat]); return { ok: true }; }, stop: async () => ({ ok: true, stopped: true }),
    call: async (o) => { window.__calls.push([o.method, o.path]);
      if (o.path === '/turn') { if (window.__failTurn) return { status: 500, body: { error: 'the disk is full' } }; window.__turns.push(o.body);
        ev = [{ at: Date.now(), type: 'user', text: o.body.shown || o.body.text, ...(o.body.images ? { images: o.body.images.length } : {}), ...(o.body.localFiles ? { files: o.body.localFiles.map((f) => ({ id: '', name: f.name, size: f.size })) } : {}) }];
        return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state') && /[?&]files=1/.test(o.path)) return window.__oldRunner ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true, files: ${JSON.stringify(FILES)} } };
      if (o.path.startsWith('/state')) { ev.push({ at: Date.now(), type: 'done', text: 'The cart total is off by the shipping line; the spec says it is added once.' });
        return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'x (Note from Coder’s app: saved …)', images: ['data:image/png;base64,AAAA'] }, { role: 'assistant', content: 'ok' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 1, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      api.push([m, u.pathname + u.search, req.postData() || ""]);
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, turn: 2 } });
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "Not available in a local chat yet.", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [{ at: Date.now() - 60000, type: "user", text: "Fix the cart" }, { at: Date.now() - 50000, type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", headers: { "content-security-policy": REAL_CSP }, body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector('.gf-item[data-chat="local-shop1"]', { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn");
  await p.waitForFunction(() => document.body.textContent.includes("Fixed the cart total."));
  return { ctx, p, errors, api };
}


// A small 2-page PDF, made here (one line of Helvetica on each page).
function twoPagePdf() {
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>"];
  const page = (c) => "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 7 0 R >> >> /Contents " + c + " 0 R >>";
  const body = (t) => { const s = "BT /F1 24 Tf 40 300 Td (" + t + ") Tj ET"; return "<< /Length " + s.length + " >>\nstream\n" + s + "\nendstream"; };
  objs.push(page(4), body("First page"), page(6), body("Second page"), "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let out = "%PDF-1.4\n"; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
  const x = out.length;
  out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + at.map((n) => String(n).padStart(10, "0") + " 00000 n \n").join("");
  out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + x + "\n%%EOF\n";
  return Buffer.from(out, "latin1");
}

test("PV1 pdf.js is served from public/ as JavaScript with the page's safety headers, which stay as they were", async () => {
  const files = ["/vendor/pdfjs/pdf.min.mjs", "/vendor/pdfjs/pdf.worker.min.mjs"];
  for (const f of files) assert.ok(existsSync(PUB + f.slice(1)), f);
  assert.match(readFileSync(PUB + "vendor/pdfjs/VERSION.txt", "utf8"), /pdfjs-dist 4\.10\.38/);
  assert.ok(existsSync(PUB + "vendor/pdfjs/LICENSE.txt"));
  const env = { ASSETS: { fetch: async (req) => { const p = new URL(req.url).pathname; const f = path.join(PUB, p);
    // (Cloudflare's own type for .mjs may differ; the Worker says JavaScript either way.)
    return f.startsWith(PUB) && existsSync(f) && statSync(f).isFile() ? new Response(readFileSync(f), { headers: { "content-type": "application/octet-stream" } }) : new Response("nope", { status: 404 }); } } };
  for (const f of files) {
    const r = await servePage(new Request("https://gofarther.dev" + f), env);
    assert.equal(r.status, 200, f);
    assert.equal(r.headers.get("content-type"), "text/javascript; charset=utf-8", f);
    assert.equal((await r.arrayBuffer()).byteLength, statSync(PUB + f.slice(1)).size, f + ", as it is");
    const csp = r.headers.get("content-security-policy");
    assert.match(csp, /default-src 'self'/, "workers from its own address (no worker-src, so default-src)");
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /object-src 'none'/);
    assert.doesNotMatch(csp, /frame-src|worker-src|unsafe-eval/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  }
});

test("PV2 the page loads pdf.js only when a PDF preview opens and draws on a canvas", () => {
  assert.match(PAGE, /const PDFJS = '\/vendor\/pdfjs\/pdf\.min\.mjs', PDFJS_WORKER = '\/vendor\/pdfjs\/pdf\.worker\.min\.mjs';/);
  assert.match(PAGE, /pdfjsLoad = import\(PDFJS\)/);
  assert.match(PAGE, /isEvalSupported: false/);
  assert.doesNotMatch(PAGE.replace(/function loadPdfjs[\s\S]*?\n  }\n/, ""), /import\(PDFJS\)/);
  assert.doesNotMatch(readFileSync(PUB + "index.html", "utf8"), /pdfjs/, "not loaded with the page");
});

const pageNo = (p) => p.textContent("#cdPeek .cd-peek-pg");
const drawn = (p, n) => p.waitForFunction((n) => { const c = document.querySelector("#cdPeek canvas.cd-peek-canvas"); return c && c.dataset.drawn === String(n); }, n, { timeout: 15000 });
async function turnPages(p) {
  await drawn(p, 1);
  assert.equal(await pageNo(p), "Page 1 of 2");
  assert.ok(await p.$eval("#cdPeek .cd-peek-prev", (b) => b.disabled));
  const ink = () => p.$eval("#cdPeek canvas", (c) => { const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let k = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 128) k++; return k; });
  assert.ok((await ink()) > 50, "the page's words are drawn");
  const w = await p.$eval("#cdPeek canvas", (c) => [c.getBoundingClientRect().width, c.closest(".cd-peek-pdf").clientWidth]);
  assert.ok(w[0] > w[1] - 40 && w[0] <= w[1], "fitted to the width: " + w);
  // (EVERY PAGE AT ONE SCALE, NO SIDEWAYS SCROLL, 2026-12-12: page 1 ran wider than the panel, page 2 came out smaller.)
  const fit = () => p.$eval("#cdPeek canvas", (c) => { const w = c.closest(".cd-peek-pdf"), cs = getComputedStyle(w); return { cw: Math.round(c.getBoundingClientRect().width), inner: w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), sideways: w.scrollWidth > w.clientWidth }; });
  const f1 = await fit();
  assert.equal(f1.sideways, false, "no horizontal scroll on page 1");
  assert.ok(Math.abs(f1.cw - f1.inner) <= 1, "page 1 fills the inner width: " + JSON.stringify(f1));
  await p.click("#cdPeek .cd-peek-next");
  await drawn(p, 2);
  assert.equal(await pageNo(p), "Page 2 of 2");
  const f2 = await fit();
  assert.equal(f2.cw, f1.cw, "page 2 at the same scale as page 1");
  assert.equal(f2.sideways, false);
  assert.ok(await p.$eval("#cdPeek .cd-peek-next", (b) => b.disabled));
  await p.keyboard.press("ArrowLeft");
  await drawn(p, 1);
  assert.equal(await pageNo(p), "Page 1 of 2");
  await p.keyboard.press("ArrowRight");
  await drawn(p, 2);
  await p.click("#cdPeek .cd-peek-prev");
  await drawn(p, 1);
}

test("PV3 browser: a PDF chip in the box and on a sent message shows the real pages; arrows turn them", skip, async () => {
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  try {
    const { p, errors } = await site(browser);
    const loaded = [], csp = [];
    p.on("console", (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
    p.on("request", (r) => { if (/pdfjs/.test(r.url())) loaded.push(new URL(r.url()).pathname); });
    // (A classic scrollbar, as the desktop app on Windows and Linux has: the one that pushed page 1 wider than the panel.)
    await p.addStyleTag({ content: "#cdPeek .cd-peek-pdf::-webkit-scrollbar{width:15px}#cdPeek .cd-peek-pdf::-webkit-scrollbar-thumb{background:#ccc}" });
    await p.setInputFiles("#cdFile", { name: "tour.pdf", mimeType: "application/pdf", buffer: twoPagePdf() });
    await p.waitForSelector("#cdForm .cd-file-chip:not(.is-up)");
    assert.match(await p.textContent("#cdForm .cd-file-chip"), /tour\.pdf\s*2 pages/);
    assert.deepEqual(loaded, [], "not loaded before a preview opens");
    await p.click("#cdForm .cd-file-chip .cd-file-n");
    await turnPages(p);
    assert.ok(loaded.includes("/vendor/pdfjs/pdf.min.mjs") && loaded.includes("/vendor/pdfjs/pdf.worker.min.mjs"), loaded.join());
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "pdf-preview.png") });
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector("#cdPeek"));
    await p.fill("#cdIn", "Read this");
    await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-user-att .cd-file-chip");
    // (The message shows at once since 2026-12-12, while the chat redraws for the turn: click its chip once the turn is done.)
    // (And once its last save has come back: the chat is drawn again then, which closes a preview. 2026-12-13.)
    const lastSave = p.waitForResponse((r) => /\/local-save$/.test(r.url()) && !JSON.parse(r.request().postData() || "{}").partial, { timeout: 15000 });
    await p.waitForFunction(() => document.body.textContent.includes("added once."));
    await lastSave; await new Promise((r) => setTimeout(r, 300));
    await p.click(".cd-user-att .cd-file-chip");
    await turnPages(p);
    assert.deepEqual(errors, []);
    assert.deepEqual(csp, [], "nothing blocked by the page's rules");
  } finally { await browser.close(); }
});
