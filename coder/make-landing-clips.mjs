// THE FIRST PAGE'S RECORDINGS (public/landing/): the real page doing one job in Coder and one with a Mate, at a computer's and a
// phone's size. The page, its files and Coder's agent are the real ones (test/fixtures/); only the AI's answers are written here.
// No network and no AI call.
//
//   node make-landing-clips.mjs                     all four, and share.png
//   node make-landing-clips.mjs coder mate-phone    only these
//   node make-landing-clips.mjs --version           only writes the files' version into public/landing.js
//
// Needs ffmpeg (libx264, libvpx-vp9, libwebp) and Playwright (desktop/node_modules).
// `share` is the picture shown where the page's address is shared (share.png).
// Each clip gives <name>.mp4, <name>.webm, <name>-start.webp (its first picture) and <name>.webp (how it ends).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, "public/landing"), PAGE_JS = path.join(HERE, "public/landing.js");
const NAME = "Maya", wait = (ms) => new Promise((r) => setTimeout(r, ms));
const SIZES = { wide: { width: 1280, height: 800, scale: 1.5, out: 1600 }, phone: { width: 390, height: 700, scale: 2, out: 780 } };

/** One version for all the files, from what is in them: landing.js asks for them with it, so they can be kept for a year. */
export function filesVersion(dir = OUT) {
  const h = createHash("sha256");
  for (const f of readdirSync(dir).filter((x) => /\.(mp4|webm|webp)$/.test(x)).sort()) h.update(f).update(readFileSync(path.join(dir, f)));
  return h.digest("hex").slice(0, 10);
}
function writeVersion() {
  const was = readFileSync(PAGE_JS, "utf8"), now = was.replace(/const V = '[^']*'/, "const V = '" + filesVersion() + "'");
  if (now === was && !was.includes(filesVersion())) throw new Error("landing.js has no version line");
  writeFileSync(PAGE_JS, now);
}

/** Records the page. `mark(n)` notes a moment; `save` gives the time between two marks at most so many seconds. */
async function camera(p) {
  const dir = mkdtempSync(path.join(tmpdir(), "landing-")), frames = [], marks = []; let done = false; const c = await p.context().newCDPSession(p);
  c.on("Page.screencastFrame", (f) => { if (done) return; const n = path.join(dir, String(frames.length).padStart(5, "0") + ".jpg"); writeFileSync(n, Buffer.from(f.data, "base64")); frames.push([n, f.metadata.timestamp]); c.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  await c.send("Page.startScreencast", { format: "jpeg", quality: 96, everyNthFrame: 1 });
  const mark = (most = 0) => marks.push({ at: Date.now() / 1000, most });
  const save = async (name, size) => {
    const end = Date.now() / 1000; done = true; await c.send("Page.stopScreencast");
    const first = frames[0][1], cuts = marks.map((m) => m.at).filter((t) => t > first), most = marks.map((m) => m.most);
    // Real time → the clip's time: a stretch longer than its mark allows is played faster, never cut.
    const bounds = [first, ...cuts, end], len = bounds.slice(1).map((t, i) => { const d = t - bounds[i], m = i ? most[i - 1] : 0; return m && d > m ? m : d; });
    const at = (t) => { let sum = 0; for (let i = 0; i < len.length; i++) { const a = bounds[i], b = bounds[i + 1]; if (t < b || i === len.length - 1) return sum + Math.max(0, t - a) * (len[i] / (b - a)); sum += len[i]; } return sum; };
    const list = frames.map(([n, t], i) => "file '" + n + "'\nduration " + Math.max(0.001, at(i + 1 < frames.length ? frames[i + 1][1] : end) - at(t)).toFixed(4)).join("\n") + "\nfile '" + frames.at(-1)[0] + "'\n";
    const txt = path.join(dir, "list.txt"), o = (ext) => path.join(OUT, name + ext); writeFileSync(txt, list);
    const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a]);
    const from = ["-f", "concat", "-safe", "0", "-i", txt, "-an", "-vf", "fps=30,scale=" + size.out + ":-2:flags=lanczos,format=yuv420p", "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"];
    ff(...from, "-c:v", "libx264", "-crf", "25", "-preset", "slower", "-tune", "animation", "-g", "300", "-movflags", "+faststart", o(".mp4"));
    ff(...from, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "36", "-row-mt", "1", "-threads", "2", "-deadline", "good", "-cpu-used", "2", "-g", "300", o(".webm"));
    for (const [f, ext] of [[frames[0][0], "-start.webp"], [frames.at(-1)[0], ".webp"]]) ff("-i", f, "-vf", "scale=" + size.out + ":-2:flags=lanczos", "-frames:v", "1", "-c:v", "libwebp", "-quality", "82", o(ext));
    rmSync(dir, { recursive: true, force: true });
    const kb = (e) => Math.round(statSync(o(e)).size / 1024) + " KB";
    console.log(name + ": " + len.reduce((a, b) => a + b, 0).toFixed(1) + " s, " + frames.length + " frames, mp4 " + kb(".mp4") + ", webm " + kb(".webm") + ", pictures " + kb("-start.webp") + " and " + kb(".webp"));
  };
  return { mark, save };
}
/** An answer's whole body; a live stream is cut once it has said something, and the page asks again. */
async function bodyOf(res) {
  if (!res.body || !/event-stream/.test(res.headers.get("content-type") || "")) return Buffer.from(await res.arrayBuffer());
  const rd = res.body.getReader(), out = [], from = Date.now(); let got = false;
  while (Date.now() - from < 4000) { const x = await Promise.race([rd.read(), wait(got ? 250 : 4000)]); if (!x || x.done) break; out.push(Buffer.from(x.value)); got = got || /data: /.test(out.at(-1).toString()); }
  rd.cancel().catch(() => {});
  return Buffer.concat(out);
}
/** Types as a person does, a little uneven. */
async function type(box, text) { for (const [i, ch] of [...text].entries()) { await box.pressSequentially(ch); await wait(ch === " " ? 70 : 28 + ((i * 37) % 40)); } }

// ── CODER: a website for a coffee shop, from an empty folder. Its three steps really happen: the page is written, a command checks
// its menu, and it is published at its own private address, which is then opened. ──
const CUP = '<svg viewBox="0 0 240 190" aria-hidden="true"><path d="M92 46c-9-13 9-19 0-32M122 46c-9-13 9-19 0-32M152 46c-9-13 9-19 0-32" fill="none" stroke="#b08d6e" stroke-width="5" stroke-linecap="round"/><path d="M182 78h18a24 24 0 0 1 0 50h-22" fill="none" stroke="#8a4b2a" stroke-width="13"/><path d="M58 62h128v42a58 58 0 0 1-58 58h-12a58 58 0 0 1-58-58z" fill="#8a4b2a"/><ellipse cx="122" cy="62" rx="64" ry="12" fill="#3a2417"/><path d="M36 172h172" stroke="#c9b79c" stroke-width="10" stroke-linecap="round"/></svg>';
const SITE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Morning Coffee</title>
<style>
body { margin: 0; background: #efe8da; color: #3a2417; font: 17px/1.5 Georgia, serif; }
header { display: flex; justify-content: space-between; padding: 18px 32px; border-bottom: 1px solid #d8ccb6; }
main { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; align-items: center; padding: 28px 32px 18px; }
h1 { font-size: clamp(36px, 6vw, 56px); line-height: 1.02; font-weight: 400; margin: 0 0 12px; }
ul { list-style: none; margin: 0; padding: 0 32px 28px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 28px; }
li { display: flex; justify-content: space-between; border-top: 1px solid #d8ccb6; padding: 10px 0; }
svg { width: 100%; max-width: 230px; justify-self: center; }
@media (max-width: 480px) { main { grid-template-columns: 1fr; padding: 24px 22px 8px; } header { padding: 16px 22px; } ul { grid-template-columns: 1fr; padding: 0 22px 22px; } svg { max-width: 130px; justify-self: start; } }
</style>
</head>
<body>
<header><b>Morning Coffee</b><span>Open from 7</span></header>
<main><div><h1>A good day starts here.</h1><p>Fresh coffee and warm croissants, every morning.</p></div>${CUP}</main>
<ul>
<li>Latte <b>$4.50</b></li>
<li>Flat white <b>$4.00</b></li>
<li>Croissant <b>$3.20</b></li>
</ul>
</body>
</html>
`;
const CODER = {
  ask: "Build a website for my coffee shop",
  steps: [
    ["write", { path: "coffee.html", content: SITE }],
    ["bash", { command: "test $(grep -c '<li>' coffee.html) = $(grep -c '<li>.*[$][0-9]' coffee.html) && echo 'Every item has a price'", description: "Check that everything on the menu has a price" }],
    ["artifact", { file_path: "coffee.html", icon: "coffee" }],
  ],
  done: "Your coffee shop has a website. It has a welcome, your opening time and a menu, and I checked that everything on the menu has a price.\n\nWant to add your address next?",
};
/** Storage in memory, as the Worker's. */
function bucket() {
  const m = new Map(); let n = 0;
  const head = (k, x) => ({ key: k, size: x.v.length, etag: x.e, httpEtag: '"' + x.e + '"', httpMetadata: x.h || {}, customMetadata: x.c || {}, uploaded: new Date(), writeHttpMetadata(h) { if (x.h && x.h.contentType) h.set("content-type", x.h.contentType); } });
  return { m, read: (k) => (m.has(k) ? JSON.parse(new TextDecoder().decode(m.get(k).v)) : null),
    async get(k) { const x = m.get(k); return x ? { ...head(k, x), text: async () => new TextDecoder().decode(x.v), json: async () => JSON.parse(new TextDecoder().decode(x.v)), arrayBuffer: async () => x.v.slice().buffer, get body() { return new Blob([x.v]).stream(); } } : null; },
    async head(k) { const x = m.get(k); return x ? head(k, x) : null; },
    async put(k, v, o = {}) {
      const at = m.get(k), c = o.onlyIf || {}, h = c instanceof Headers ? c : null, is = h ? h.get("if-match") : c.etagMatches && '"' + c.etagMatches + '"', none = h ? h.get("if-none-match") : c.etagDoesNotMatch;
      if ((is && (!at || '"' + at.e + '"' !== is)) || (none === "*" && at)) return null;
      const x = { v: new Uint8Array(await new Response(v).arrayBuffer()), e: "e" + ++n, h: o.httpMetadata, c: o.customMetadata }; m.set(k, x); return head(k, x);
    },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((k) => head(k, m.get(k))), truncated: false, delimitedPrefixes: [] }; } };
}
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const ASSETS = { async fetch(q) { const at = new URL(q.url).pathname, f = path.join(HERE, "public", at === "/" ? "index.html" : at); try { return new Response(readFileSync(f), { headers: { "content-type": MIME[path.extname(f)] || "application/octet-stream" } }); } catch { return new Response("", { status: 404 }); } } };
async function coder(name, phone) {
  const { chromium } = await import("./test/fixtures/cloud-page.mjs"), { rig, say } = await import("./test/fixtures/cloud-rig.mjs"), WORKER = (await import("./worker.js")).default, { proofFor } = await import("./src/coder-auth.mjs");
  const size = phone ? SIZES.phone : SIZES.wide, email = NAME.toLowerCase() + "@example.com", uid = "11111111-1111-4111-8111-111111111111", home = "https://gofarther.dev", b64 = (x) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const R = await rig({ users: { u1: email }, app: { modelVia: true } }), b = await chromium.launch(), net = globalThis.fetch, errors = []; let i = 0;
  try {
    R.bucket = bucket(); Object.assign(R.env, { CODER_BUCKET: R.bucket, ASSETS, SUPABASE_URL: "https://auth.test.invalid", SUPABASE_ANON_KEY: "anon", CODER_CLOUD_USERS: email, GITHUB_APP_CLIENT_ID: "example", GITHUB_APP_CLIENT_SECRET: "example", GITHUB_APP_SLUG: "example", APP_ORIGIN: home, CODER_PUBLIC_URL: home });
    R.deps.authUser = async () => ({ id: uid, email });
    const proof = await proofFor(R.env, "s-" + uid), token = b64({ alg: "none" }) + "." + b64({ sub: uid, session_id: "s-" + uid, exp: Math.floor(Date.now() / 1000) + 86400 }) + ".x", ctxOf = { waitUntil: (x) => { Promise.resolve(x).catch(() => {}); }, passThroughOnException() {} };
    // The Worker's own page and server; the sign-in service is made up; nothing else is reached but this computer.
    globalThis.fetch = async (u, o = {}) => {
      const at = String(u && u.url ? u.url : u);
      if (at.startsWith("https://auth.test.invalid/")) return Response.json({ id: uid, email });
      if (at.startsWith(home + "/")) return WORKER.fetch(new Request(u, o), R.env, ctxOf);
      if (at.startsWith("http://127.0.0.1:")) return net(u, o);
      throw new Error("no network here: " + at);
    };
    R.answer = async (q) => {
      if (!(q.tools || []).length) return say('{"decision":"allow","kind":"none","why":""}');
      await wait(i ? 900 : 1100);
      const s = CODER.steps[i++]; if (!s) return say(CODER.done);
      return say("", [{ id: "step" + i, type: "function", function: { name: s[0], arguments: JSON.stringify(s[1]) } }]);
    };
    const ctx = await b.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: size.scale, serviceWorkers: "block", ...(phone ? { isMobile: true, hasTouch: true } : {}) });
    const auth = "window.Auth={isSignedIn:()=>true,accessToken:async()=>" + JSON.stringify(token) + ",proof:()=>" + JSON.stringify(proof) + ",email:()=>" + JSON.stringify(email) + ",name:()=>" + JSON.stringify(NAME) + ",userId:()=>" + JSON.stringify(uid) + ",justEnded:()=>false,ready:Promise.resolve(),refresh:async()=>null,end(){},signOut:async()=>{}};";
    await ctx.route("**/*", async (route) => {
      const q = route.request(), u = new URL(q.url());
      if (u.origin !== home) return /^(data|blob):/.test(q.url()) ? route.continue() : route.abort();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: auth });
      const h = await q.allHeaders().catch(() => null); if (!h) return; for (const k of Object.keys(h)) if (k.startsWith(":")) delete h[k]; delete h["content-length"];
      const own = u.pathname.startsWith("/api/coder/"), ask = new Request(q.url(), { method: q.method(), headers: h, ...(["GET", "HEAD"].includes(q.method()) ? {} : { body: q.postDataBuffer() || "" }) });
      const a = own ? await (await import("./src/coder-routes.mjs")).handleCoder(ask, R.env, ctxOf, R.deps) : await WORKER.fetch(ask, R.env, ctxOf);
      return route.fulfill({ status: a.status, headers: Object.fromEntries([...a.headers].filter(([k]) => k !== "content-encoding")), body: await bodyOf(a) }).catch(() => {});
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on("pageerror", (e) => { if (!/serviceWorker/.test(String(e))) errors.push(String(e)); }); // (the recorder's own block on service workers, met in the opened page)
    await p.goto(home + "/", { waitUntil: "domcontentloaded" });
    if (phone && await p.locator("#phAdd").isVisible().catch(() => false)) { await p.click("#phAdd"); await p.waitForFunction(() => !document.body.classList.contains("gf-side-open")); await wait(500); } // (A phone opens on the list.)
    await p.locator("#cdNlScratch").click(); if (!phone) await p.mouse.move(700, 250);
    const box = p.locator("#cdNlIn:visible, #cdIn:visible").first(); await box.focus(); await wait(1500);
    const cam = await camera(p); await wait(700); cam.mark(2);
    await type(box, CODER.ask); await wait(400); await box.press("Enter"); cam.mark(6.5);
    await p.waitForFunction(() => document.body.innerText.includes("add your address next"), null, { timeout: 90000 }); await p.waitForFunction(() => !document.querySelector(".cd-stop"), null, { timeout: 30000 }); cam.mark(2.6);
    const open = "[data-page-win], [data-page-winid]", win = p.locator(".cd-pwin");
    await win.or(p.locator(open)).first().waitFor(); await wait(1500);
    if (!(await win.count())) await p.locator(open).first().click(); // (On a computer the page opens by itself when it is done.)
    cam.mark(2.2);
    await p.frameLocator(".cd-pwin iframe").frameLocator("iframe").locator("h1").waitFor(); cam.mark(); await wait(900);
    const big = p.locator(".cd-pwin [data-pwin-size]"); if (!phone && await big.count()) { await big.click(); await p.mouse.move(640, 790); }
    await wait(3800); await cam.save(name, size);
    if (errors.length) throw new Error("the page said: " + errors.join("; "));
  } catch (e) { const p = b.contexts()[0] && b.contexts()[0].pages()[0]; if (p) await p.screenshot({ path: path.join(tmpdir(), name + "-failed.png") }).catch(() => {}); throw e; } finally { globalThis.fetch = net; await b.close(); R.stop(); }
}

// ── A MATE: reads the inbox, says what matters, writes a draft, and does it again every morning. ──
const MATE = {
  asks: ["What needs me in my inbox today?", "Yes please. And do this every morning at 8"],
  says: [
    ["18 new emails, and **3 need you**:\n\n- **Nora** asks if Thursday at 2 still works\n- **The landlord** needs the signed lease by Friday\n- **Leo** sent the photos you wanted to pick from", "Shall I draft a yes to Nora?"],
    ["It's in your drafts:\n\n> Hi Nora, Thursday at 2 works well. See you then!", "And I'll look again every morning at 8 ☕"],
  ],
};
async function mate(name, phone) {
  const { chromium } = await import("./test/fixtures/cloud-page.mjs"), { oneSite } = await import("./test/fixtures/one-site.mjs"), { gloopys } = await import("./test/fixtures/gloopys-site.mjs");
  const size = phone ? SIZES.phone : SIZES.wide, b = await chromium.launch(), INBOX = "gloopy-chat-inbox0000001";
  try {
    const g = gloopys(), x = await oneSite(b, { dark: false, gloopy: {}, width: size.width, height: size.height, scale: size.scale, tz: process.env.TZ, ...(phone ? { on: false, touch: true } : {}) }), { p } = x;
    g.chats = g.chats.filter((c) => /main|inbox|travel|research|money/.test(c.id));
    const SAID = { travel: "You're all set for Thursday", research: "Your report is ready", money: "42 receipts, added up" };
    for (const c of g.chats) { c.pending = null; for (const [k, v] of Object.entries(SAID)) if (c.id.includes(k)) c.last = v; }
    const c = g.chats.find((z) => z.id === INBOX), ev = (g.events[INBOX] = []); c.last = "Ready when you are"; let turn = 0, base = 0;
    const run = async (n) => { await wait(1900); for (const text of MATE.says[n]) ev.push({ type: "text", text }); c.status = "idle"; c.last = n ? "Every morning at 8" : "3 emails need you today"; c.at = Date.now(); };
    g.answer = (m, at, q) => {
      if (m !== "POST" || !new RegExp("/" + INBOX + "/messages?$").test(at)) return null;
      ev.push({ type: "user", at: Date.now(), text: q.text }); base = ev.length; c.status = "running"; c.turn = turn + 1; run(turn++);
      return { status: 200, body: { ok: true, project: { ...c }, next: 0 } };
    };
    await g.route(p);
    await p.route(new RegExp("projects/" + INBOX + "/(events|state|stream)"), (r) => { const u = new URL(r.request().url()), n = Number(u.searchParams.get("after") || u.searchParams.get("from") || u.searchParams.get("since") || 0); r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, events: ev.slice(base + n), next: ev.length - base, running: c.status === "running", project: c }) }).catch(() => {}); });
    await p.evaluate((n) => { const A = window.Auth; A.name = () => n; A.email = () => n.toLowerCase() + "@example.com"; window.dispatchEvent(new CustomEvent("gf-profile")); }, NAME);
    await p.evaluate(() => window.GloopyView.attention());
    if (phone) { await p.waitForFunction(() => !document.querySelector('.gf-tab[data-agent="gloopy"]').hidden); await p.evaluate(() => document.querySelector('.gf-tab[data-agent="gloopy"]').click()); } else await p.click('.gf-place[data-place="assistant"]');
    await p.waitForSelector("#gfGloopyApp.gls #cdForm");
    await p.evaluate((id) => document.querySelector('[data-chat="' + id + '"], [data-id="' + id + '"], [data-gl="' + id + '"]').click(), INBOX);
    await p.waitForFunction(() => /Message Inbox/.test(((document.querySelector("#gfGloopyApp #cdIn") || {}).placeholder) || ""));
    if (!phone) await p.mouse.move(760, 330);
    const box = p.locator("#gfGloopyApp #cdIn"); await box.focus(); await wait(1500);
    const cam = await camera(p); await wait(600); cam.mark(2);
    await type(box, MATE.asks[0]); await wait(350); await box.press("Enter"); cam.mark(2.6);
    await p.waitForFunction(() => /draft a yes to Nora/.test(document.querySelector("#gfGloopyApp").innerText)); cam.mark(2.8);
    await wait(2800); cam.mark(2.4); await type(box, MATE.asks[1]); await wait(350); await box.press("Enter"); cam.mark(2.6);
    await p.waitForFunction(() => /every morning at 8 ☕/.test(document.querySelector("#gfGloopyApp").innerText)); cam.mark();
    await wait(3600); await cam.save(name, size);
    if (x.errors.length) throw new Error("the page said: " + x.errors.join("; "));
  } finally { await b.close(); }
}

/** The picture shown where the first page's address is shared: its own headline, at 1200 by 630. */
async function share() {
  const { chromium } = await import("./test/fixtures/cloud-page.mjs"), b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
    await p.route("**/*", async (r) => { const u = new URL(r.request().url()); if (u.host !== "gofarther.test" || u.pathname.startsWith("/api/")) return r.abort(); const a = await ASSETS.fetch({ url: r.request().url() }); return r.fulfill({ status: a.status, contentType: a.headers.get("content-type"), body: Buffer.from(await a.arrayBuffer()) }); });
    await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await p.addStyleTag({ content: ".lp-nav,.lp-side,.lp-two,.lp-small,.lp-see{visibility:hidden!important}.lp-nav,.lp-side{display:none!important}.lp-top{justify-content:center!important}.lp-hero{padding-top:56px!important}#gfLanding .lp-hero h1{font-size:112px!important}.lp-hero p{font-size:26px!important;max-width:760px!important}" });
    await p.evaluate(() => document.fonts.ready); await wait(300);
    await p.screenshot({ path: path.join(OUT, "share.png") }); console.log("share: " + Math.round(statSync(path.join(OUT, "share.png")).size / 1024) + " KB");
  } finally { await b.close(); }
}
const CLIPS = { coder: (n) => coder(n, false), "coder-phone": (n) => coder(n, true), mate: (n) => mate(n, false), "mate-phone": (n) => mate(n, true), share };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // The times of day in the list read as a morning, whenever this is run: a time zone where it is ten now.
  const off = (new Date().getUTCHours() - 10 + 24) % 24; process.env.TZ = off > 12 ? "Etc/GMT-" + (24 - off) : "Etc/GMT+" + off;
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  if (!process.argv.includes("--version")) for (const n of only.length ? only : Object.keys(CLIPS)) { if (!CLIPS[n]) throw new Error("no clip is called " + n); await CLIPS[n](n); }
  writeVersion();
  process.exit(0);
}
