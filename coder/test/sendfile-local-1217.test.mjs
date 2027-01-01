// SEND_USER_FILE IN A LOCAL CHAT (2026-12-17; the owner: "can we turn it on and customize it for local?", the design approved).
// It was off in a local chat from 2026-12-04: it uploaded to Coder's server with a cloud job's pass and always failed. Claude
// Code's tools reference says SendUserFile "Requires the desktop app, Remote Control, or a cloud session", so its desktop app
// has it. Now, in a local chat:
//   SF1  the tool is offered (loaded by tool_search, as before), with the local words added to its description;
//   SF2  the runner (the real local runner, test/local-bugs-harness.mjs, scripted model) sends a picture and a PDF, uploads
//        nothing, tells the desktop app the paths, and refuses a missing file and a folder, saying why;
//   SF3  a path outside the chat's folder goes through read's check: Manual asks, and a no refuses it;
//   SF4  the page draws a picture inline under "Sent 2 files ›" with the caption above it, and the PDF as a file line with
//        Open and Show in Finder (Show in Explorer on Windows); the buttons reach the desktop app for that path;
//   SF5  the picture opens full size over the page; Escape and a click outside close it;
//   SF6  a reopened chat shows the files again from its record; a file deleted since shows "File no longer there";
//   SF7  on the phone or in a browser (no desktop bridge): the names only, no buttons, "Open it on your computer";
//   SF8  the desktop app's list refuses a path this chat did not send (the desktop's own test: desktop/test/sent-files-1217).
// SF_SHOT=<dir> saves the screenshots (docs/screens/sendfile-1217-*.png).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { LOCAL_OFF_TOOLS, localToolOff, localTool, CODER_TOOLS, SEND_USER_FILE_DESCRIPTION, SEND_USER_FILE_LOCAL_NOTE } from "../container/coder-agent.mjs";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONTAINER = path.join(HERE, "..", "container");
const HARNESS = path.join(HERE, "local-bugs-harness.mjs");
const src = (f) => readFileSync(path.join(HERE, "..", f), "utf8");
const made = [];
const tmp = (name) => { const d = mkdtempSync(path.join(tmpdir(), "sf-" + name + "-")); made.push(d); return realpathSync(d); };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

function turn(spec, { timeout = 110_000 } = {}) {
  const dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: CONTAINER, home: tmp("home"), ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(process.execPath, [HARNESS, file], { env: { ...process.env, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => { p.kill("SIGKILL"); }, timeout);
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", () => {
      clearTimeout(t);
      let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; }
      if (!j) return no(new Error("the harness printed no result: " + err.slice(-600) + out.slice(-300)));
      if (j.error) return no(new Error("the harness failed: " + j.error));
      j.reply = (i) => String((j.replies[i] || {}).output);
      ok(j);
    });
  });
}
const project = () => {
  const d = tmp("proj");
  writeFileSync(path.join(d, "chart.png"), Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
  writeFileSync(path.join(d, "report.pdf"), "%PDF-1.4\n1 0 obj << /Type /Pages /Count 3 >>\n2 0 obj << /Type /Page >>\n3 0 obj << /Type /Page >>\n4 0 obj << /Type /Page >>\n");
  mkdirSync(path.join(d, "build"));
  return d;
};

// ── SF1 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF1 send_user_file is a local chat's tool again: not in LOCAL_OFF_TOOLS, its inputs and description kept, the local words added", () => {
  assert.equal(LOCAL_OFF_TOOLS.includes("send_user_file"), false);
  assert.equal(localToolOff("send_user_file", {}), false);
  const def = CODER_TOOLS.find((t) => t.function.name === "send_user_file");
  assert.deepEqual(Object.keys(def.function.parameters.properties), ["files", "caption", "status", "display"]);
  const loc = localTool(def).function;
  assert.equal(loc.name, "send_user_file");
  assert.deepEqual(loc.parameters, def.function.parameters);
  assert.ok(loc.description.startsWith(SEND_USER_FILE_DESCRIPTION.replace(" Each file is at most 5 MB.", "")));
  assert.ok(loc.description.endsWith(SEND_USER_FILE_LOCAL_NOTE));
  assert.match(loc.description, /nothing is uploaded/);
  assert.doesNotMatch(loc.description, /5 MB/);
  // (The app's own words: nothing about the reference app in what Grok or the owner is shown.)
  assert.doesNotMatch(SEND_USER_FILE_LOCAL_NOTE, /Claude|Anthropic/);
  // (The old comment's claim is gone; the reference app's own words are quoted instead.)
  const agent = src("container/coder-agent.mjs");
  assert.doesNotMatch(agent, /Claude Code has SendUserFile only in cloud sessions and Remote Control/);
  assert.match(agent, /"Requires the desktop app, Remote Control, or a cloud session"/);
});

test("SF1 through the real local runner: tool_search loads send_user_file in a local chat and it runs", async () => {
  const folder = project();
  const r = await turn({ folder, calls: [{ name: "tool_search", args: { query: "select:send_user_file" } }, { name: "send_user_file", args: { files: ["chart.png"], status: "normal" } }] });
  assert.match(r.reply(0), /send_user_file/);
  assert.ok(r.rounds[1].tools.includes("send_user_file"), r.rounds[1].tools.join(","));
  assert.match(r.reply(1), /^sent: “chart\.png”/);
});

// ── SF2 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF2 the runner sends a picture and a PDF from the computer (nothing uploaded), tells the desktop app the paths, and refuses a missing file and a folder", async () => {
  const folder = project();
  const r = await turn({ folder, worker: true, calls: [{ name: "send_user_file", args: { files: ["chart.png", "report.pdf", "missing.png", "build"], caption: "before vs after", status: "normal" } }] });
  const out = r.reply(0);
  assert.match(out, /^sent: “chart\.png” \(1 KB\), “report\.pdf” \(1 KB\) — shown to the owner in the chat from their own computer \(nothing was uploaded\)\./);
  assert.match(out, /error: not sent: missing\.png: there is no file at missing\.png; build: build is a folder, not a file/);
  const ev = r.events.find((e) => e.type === "sent_files");
  assert.deepEqual(ev.files.map((f) => [f.name, f.path]), [["chart.png", path.join(folder, "chart.png")], ["report.pdf", path.join(folder, "report.pdf")]]);
  assert.equal(ev.files[1].pages, 3);
  assert.equal(ev.caption, "before vs after");
  const step = r.events.find((e) => e.type === "bash" && e.id === ev.id);
  assert.equal(step.tool, "send_file");
  const res = r.events.find((e) => e.type === "result" && e.id === ev.id);
  assert.equal(res.code, 0);
  assert.equal(res.sentCount, 2);
  assert.equal(res.label, "Sent chart.png, report.pdf");
  // The desktop app is told the two paths, for this chat only.
  assert.deepEqual(r.sent, [{ chat: "local-bugs1", paths: [path.join(folder, "chart.png"), path.join(folder, "report.pdf")] }]);
  // Nothing went to Coder's server: no file was kept in the person's storage.
  assert.equal(r.bucket.filter((k) => /\/files\//.test(k)).length, 0, r.bucket.join(" "));
  assert.equal(r.hits.filter((h) => /files/.test(h)).length, 0, r.hits.join(" "));
});

test("SF2 only missing files: nothing is sent, the step fails, and the desktop app is told nothing", async () => {
  const folder = project();
  const r = await turn({ folder, calls: [{ name: "send_user_file", args: { files: ["nope.pdf"], status: "normal" } }] });
  assert.equal(r.reply(0), "error: not sent: nope.pdf: there is no file at nope.pdf");
  assert.equal(r.events.some((e) => e.type === "sent_files"), false);
  assert.equal(r.events.find((e) => e.type === "result").code, 1);
  assert.equal(r.sent, undefined);
});

// ── SF3 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF3 a file outside the chat's folder in Manual: read's card asks, and the owner's no refuses it (the file inside is still sent)", async () => {
  const folder = project();
  const away = tmp("away");
  writeFileSync(path.join(away, "secret.txt"), "x");
  const r = await turn({ folder, mode: "default", answerChoice: "no", calls: [{ name: "send_user_file", args: { files: [path.join(away, "secret.txt"), "report.pdf"], status: "normal" } }] });
  const card = r.events.find((e) => e.type === "permission");
  assert.ok(card, JSON.stringify(r.events.map((e) => e.type)));
  assert.equal(card.tool, "read");
  assert.match(card.why, /Coder wants to read .*secret\.txt, which is outside the working folders\./);
  assert.match(r.reply(0), /error: not sent: .*secret\.txt: the owner said no to sending a file from outside this chat's folders/);
  assert.match(r.reply(0), /^sent: “report\.pdf”/);
  assert.deepEqual(r.sent, [{ chat: "local-bugs1", paths: [path.join(folder, "report.pdf")] }]);
});

test("SF3 the same file with the owner's yes is sent; in Auto it is sent with no card (read's rule for Auto)", async () => {
  const folder = project();
  const away = tmp("away");
  writeFileSync(path.join(away, "notes.txt"), "x");
  const yes = await turn({ folder, mode: "default", calls: [{ name: "send_user_file", args: { files: [path.join(away, "notes.txt")], status: "normal" } }] });
  assert.ok(yes.events.some((e) => e.type === "permission"));
  assert.match(yes.reply(0), /^sent: “notes\.txt”/);
  const auto = await turn({ folder, mode: "auto", calls: [{ name: "send_user_file", args: { files: [path.join(away, "notes.txt")], status: "normal" } }] });
  assert.equal(auto.events.some((e) => e.type === "permission"), false);
  assert.match(auto.reply(0), /^sent: “notes\.txt”/);
});

test("SF3 a Read deny rule refuses the file before anything is looked at", async () => {
  const folder = project();
  const r = await turn({ folder, rules: { allow: [], deny: ["Read(./report.pdf)"] }, calls: [{ name: "send_user_file", args: { files: ["report.pdf"], status: "normal" } }] });
  assert.match(r.reply(0), /^error: not sent: report\.pdf: File is in a directory that is denied by your permission settings\.$/);
  assert.equal(r.sent, undefined);
});

// ── THE PAGE ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), onChange: () => {} };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const PIC = FOLDER + "/out/chart.png", PDF = FOLDER + "/out/report.pdf", GONE = FOLDER + "/out/old.png";
const SHOT = process.env.SF_SHOT || "";
// (The desktop bridge: the page's usual local calls, and sentFiles as the app answers it. `sent`: false leaves it out, as on
// the phone or in a browser. `win`: Windows.)
const bridge = ({ sent = true, win = false } = {}) => `(() => { window.__sentCalls = [];
  ${win ? "Object.defineProperty(navigator, 'platform', { get: () => 'Win32' });" : "Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });"}
  const pic = () => { const c = document.createElement('canvas'); c.width = 480; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 480, 300); g.fillStyle = '#1f1e1d'; g.font = '20px sans-serif'; g.fillText('Load time (ms)', 24, 40); const bars = [['before', 220, '#c9c4bb'], ['after', 90, '#0f766e']]; bars.forEach(([n, v, col], k) => { g.fillStyle = col; g.fillRect(60 + k * 200, 260 - v, 120, v); g.fillStyle = '#4b5563'; g.font = '16px sans-serif'; g.fillText(n + ' ' + v, 80 + k * 200, 285); }); return c.toDataURL('image/png'); };
  const SENT = ${JSON.stringify([PIC, PDF, GONE])}, THERE = ${JSON.stringify([PIC, PDF])};
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    ${sent ? `sentFiles: {
      check: async (o) => { window.__sentCalls.push(['check', o.chat, o.paths]); const out = {}; for (const p of o.paths) if (SENT.includes(p)) out[p] = THERE.includes(p); return { ok: true, paths: out }; },
      read: async (o) => { window.__sentCalls.push(['read', o.chat, o.path]); if (!SENT.includes(o.path)) return { ok: false, error: 'not a file this chat sent' }; if (!THERE.includes(o.path)) return { ok: false, gone: true }; return { ok: true, type: 'image/png', url: pic() }; },
      open: async (o) => { window.__sentCalls.push(['open', o.chat, o.path]); return SENT.includes(o.path) ? { ok: true } : { ok: false, error: 'not a file this chat sent' }; },
      show: async (o) => { window.__sentCalls.push(['show', o.chat, o.path]); return SENT.includes(o.path) ? { ok: true } : { ok: false, error: 'not a file this chat sent' }; },
    },` : ""}
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: '${win ? "win32" : "darwin"}', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0];
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-sf1", name: "calc", repo: "", title: "Speed check", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "auto", turn: 1, at: Date.now(), status: "idle" };
// THE CHAT'S RECORD, as the page saved it after the turn (src/coder-local.mjs local-save) and reads it back when reopened.
const T0 = Date.now() - 5 * 60_000;
const RECORD = [
  { type: "user", text: "Check the speed fix and send me the chart and the report", at: T0 + 1000 },
  { type: "bash", id: "c1", tool: "bash", verb: "Run", command: "npm run bench", at: T0 + 2000 },
  { type: "result", id: "c1", code: 0, output: "before 220ms, after 90ms", at: T0 + 3000 },
  { type: "bash", id: "c2", tool: "send_file", verb: "Send", command: "out/chart.png, out/report.pdf", at: T0 + 4000 },
  { type: "sent_files", id: "c2", files: [{ path: PIC, name: "chart.png", size: 48213 }, { path: PDF, name: "report.pdf", size: 352100, pages: 12 }], caption: "Load time before and after the fix", at: T0 + 5000 },
  { type: "result", id: "c2", code: 0, output: "sent", sentCount: 2, label: "Sent chart.png, report.pdf", at: T0 + 6000 },
  { type: "bash", id: "c3", tool: "send_file", verb: "Send", command: "out/old.png", at: T0 + 7000 },
  { type: "sent_files", id: "c3", files: [{ path: GONE, name: "old.png", size: 1200 }], at: T0 + 8000 },
  { type: "result", id: "c3", code: 0, output: "sent", sentCount: 1, label: "Sent old.png", at: T0 + 9000 },
  { type: "done", text: "The page loads in 90 ms now, down from 220 ms.", at: T0 + 10000 },
];

async function site(browser, { sent = true, win = false, W = 1280, H = 900, events = RECORD } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge({ sent, win }));
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/" + LOCALP.id;
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "auto", account: { personal: "", personalRules: {}, hooks: null, prefs: {} } });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: LOCALP.id, title: LOCALP.title, repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events, messages: [{ role: "user", content: "x" }, { role: "assistant", content: "y" }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="' + LOCALP.id + '"]');
  await p.waitForSelector(".cd-sentf", { timeout: 15000 });
  return { p, errors };
}
const txt = async (l) => (await l.innerText()).replace(/\s+/g, " ").trim();

test("SF4+SF6 page: a reopened chat draws the picture inline under \"Sent 2 files\" with the caption above, the PDF as a file line with Open and Show in Finder; a file deleted since says \"File no longer there\"", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector(".cd-sentf-img img");
    // The tool line counts the two calls, the files below it.
    const line = await txt(p.locator(".tl-done").first());
    assert.match(line, /^Ran 1 command, used 2 tools$/);
    const block = p.locator(".cd-sentf").first();
    assert.equal(await txt(block.locator(".cd-sentf-cap")), "Load time before and after the fix");
    // The picture: about 240px wide, its aspect kept, under the caption; its line under it.
    const box = await block.locator(".cd-sentf-img img").boundingBox();
    assert.ok(Math.abs(box.width - 240) <= 2, "width " + box.width);
    assert.ok(Math.abs(box.height - 150) <= 2, "height " + box.height);
    assert.equal(await txt(block.locator(".cd-sentf-pic small")), "chart.png · tap to see it full size");
    // Floating: no white card around it.
    const bg = await block.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.ok(bg === "rgba(0, 0, 0, 0)" || bg === "transparent", bg);
    // The PDF's line: its type, name, pages and size, Open and Show in Finder.
    const row = block.locator(".cd-sentf-row");
    assert.equal(await row.count(), 1);
    assert.equal(await txt(row.locator(".cd-sentf-badge")), "PDF");
    assert.equal(await txt(row.locator(".cd-sentf-t")), "report.pdf 12 pages · 344 KB");
    assert.deepEqual(await row.locator(".cd-sentf-btn").allInnerTexts(), ["Open", "Show in Finder"]);
    // (The screenshots before any button is pressed.)
    if (SHOT) {
      await p.locator(".cd-thread").screenshot({ path: join(SHOT, "sendfile-1217-picture.png") });
      await p.locator(".cd-sentf").first().screenshot({ path: join(SHOT, "sendfile-1217-files.png") });
    }
    // The buttons ask the desktop app for that file of this chat.
    await row.locator("[data-sent-open]").click();
    await row.locator("[data-sent-show]").click();
    const calls = await p.evaluate(() => window.__sentCalls);
    assert.deepEqual(calls.filter((c) => c[0] === "open" || c[0] === "show"), [["open", LOCALP_ID(), PDF], ["show", LOCALP_ID(), PDF]]);
    assert.ok(calls.some((c) => c[0] === "check" && c[1] === LOCALP_ID()));
    // The file deleted since: its name and "File no longer there", no picture, no buttons.
    const gone = p.locator(".cd-sentf").nth(1);
    assert.equal(await gone.locator("img").count(), 0);
    assert.equal(await gone.locator("button").count(), 0);
    assert.equal(await txt(gone), "PNG old.png File no longer there");
    // (No "Open it on your computer" here: this is the computer.)
    assert.equal(await p.locator(".cd-sentf-away").count(), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
const LOCALP_ID = () => LOCALP.id;

test("SF4 page on Windows: the button says Show in Explorer", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { win: true });
    await p.waitForSelector(".cd-sentf-row .cd-sentf-btn");
    assert.deepEqual(await p.locator(".cd-sentf-row").first().locator(".cd-sentf-btn").allInnerTexts(), ["Open", "Show in Explorer"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF5 page: a tap opens the picture full size over the page; Escape closes it, and so does a click outside it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForSelector(".cd-sentf-img img");
    await p.click(".cd-sentf-img");
    await p.waitForSelector("#phPhoto img"); await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || !a.effect.target || !a.effect.target.closest("#phPhoto")));
    const img = await p.locator("#phPhoto img").boundingBox();
    assert.ok(img.width > 400, "full size: " + img.width);
    assert.match(await p.textContent("#phPhoto .phv-n"), /^chart\.png/); assert.equal(await p.locator('#phPhoto [aria-label="Download"]').count(), 1);
    if (SHOT) await p.screenshot({ path: join(SHOT, "sendfile-1217-lightbox.png") });
    await p.keyboard.press("Escape");
    await p.waitForSelector("#phPhoto", { state: "detached" });
    await p.click(".cd-sentf-img");
    await p.waitForSelector("#phPhoto img"); await p.waitForTimeout(500);
    // (A click on the picture itself keeps it open; outside it, closes.)
    await p.click("#phPhoto img");
    assert.equal(await p.locator("#phPhoto").count(), 1);
    await p.mouse.click(20, 450);
    await p.waitForSelector("#phPhoto", { state: "detached" });
    await p.click(".cd-sentf-img");
    await p.click('#phPhoto [aria-label="Close"]');
    await p.waitForSelector("#phPhoto", { state: "detached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SF7 page with no desktop bridge for files (the phone, a browser): the names only, no buttons, and \"Open it on your computer\"", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { sent: false });
    const block = p.locator(".cd-sentf").first();
    assert.equal(await block.locator("img").count(), 0);
    assert.equal(await block.locator("button").count(), 0);
    assert.deepEqual((await block.locator(".cd-sentf-t").allInnerTexts()).map((x) => x.trim()), ["chart.png", "report.pdf"]);
    assert.equal(await txt(block.locator(".cd-sentf-away")), "Open it on your computer");
    if (SHOT) await p.locator(".cd-sentf").first().screenshot({ path: join(SHOT, "sendfile-1217-phone.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── SF8 ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF8 the desktop app's list (desktop/sent-files.js): a path the chat did not send is refused for read, open and show; another chat's too", () => {
  const { makeSentFiles } = require("../desktop/sent-files.js");
  const dir = tmp("sent");
  const pic = path.join(dir, "a.png"), other = path.join(dir, "b.png");
  writeFileSync(pic, Buffer.from("89504e470d0a1a0a", "hex")); writeFileSync(other, Buffer.from("89504e470d0a1a0a", "hex"));
  const opened = [];
  const s = makeSentFiles({ file: path.join(dir, "sent.json"), openPath: async (f) => { opened.push(f); return ""; }, showItem: (f) => opened.push("show:" + f) });
  assert.equal(s.add("local-abc", [pic]), true);
  assert.equal(s.read({ chat: "local-abc", path: pic }).ok, true);
  assert.deepEqual(s.read({ chat: "local-abc", path: other }), { ok: false, error: "not a file this chat sent" });
  assert.deepEqual(s.read({ chat: "local-xyz", path: pic }), { ok: false, error: "not a file this chat sent" });
  assert.deepEqual(s.show({ chat: "local-abc", path: other }), { ok: false, error: "not a file this chat sent" });
  assert.deepEqual(opened, []);
  // (The page sees only that the chat's own path is there; one it did not send is left out of the answer.)
  assert.deepEqual(s.check({ chat: "local-abc", paths: [pic, other] }), { ok: true, paths: { [pic]: true } });
});

// ── the wiring ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test("SF wiring: the runner tells the desktop app over IPC, the app keeps it per chat, and the bridge has the four calls", () => {
  assert.match(src("container/coder-local.mjs"), /sent: \(chat, paths\) => \{ process\.send\(\{ type: "sent"/);
  assert.match(src("container/server.mjs"), /sentFiles: async \(paths\) => FILE_SENT\(project, paths\)/);
  assert.match(src("desktop/local.js"), /m\.type === "sent" && typeof onSent === "function"(?: && !priv)?\) \{ try \{ onSent\(\{ chat,/);
  assert.match(src("desktop/main.js"), /onSent: \(o\) => sentFiles\(\)\.add\(o\.chat, o\.paths\)/);
  for (const ch of ["sent:read", "sent:open", "sent:show", "sent:check"]) {
    assert.match(src("desktop/main.js"), new RegExp('ipcMain\\.handle\\("' + ch + '", allowed\\('));
    assert.ok(src("desktop/preload.js").includes('ipcRenderer.invoke("' + ch + '"'), ch);
  }
  assert.ok(JSON.parse(src("desktop/package.json")).build.files.includes("sent-files.js"));
});

test("without a plan what a chat shows still opens: a picture that was sent, a picture, a file and pasted words of one's own", skip, async () => {
  const browser = await chromium.launch();
  try {
    const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", long = Array.from({ length: 40 }, (_, i) => "line " + i).join("\n");
    const { p, errors } = await site(browser, { events: [{ ...RECORD[0], text: RECORD[0].text + "\n\n" + long, pastes: [long.length], images: 1, thumbs: [dot], files: [{ name: "list.zip", size: 900 }] }, ...RECORD.slice(1)] });
    await p.waitForSelector(".cd-sentf-img img"); await p.evaluate(() => { window.gfPlan.locked = () => true; });
    assert.equal(await p.evaluate(() => window.gfPlanLock.on()), true);
    for (const [press, shown] of [[".cd-sentf-img", "#phPhoto img"], ["[data-upeek-pic]", "#phPhoto img"], ["[data-upeek-file]", "#cdPeek .cd-peek-none"], ["[data-upeek-paste]", "#cdPeek .cd-peek-text"]]) {
      await p.locator(press).first().click(); await p.waitForTimeout(250); assert.equal(await p.locator(".gf-lock").count(), 0, press + ": the card about plans came instead");
      await p.waitForSelector(shown); await p.keyboard.press("Escape"); await p.waitForSelector(shown, { state: "detached" });
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
