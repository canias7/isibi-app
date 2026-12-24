// THE DAY'S LOCAL WORK, TOGETHER (2026-12-04). Three pieces of work were made side by side and then merged: pictures and
// files in a local chat (local-attach-1204), the turn that the app follows whether or not its chat is on screen, with the
// account's own settings and /autocompact (local-run-1204), and the Bash tool on the owner's computer (bash-local-1204);
// with the day's local fixes under them (local-bugs-1204). Each has its own tests. These prove they work in ONE turn:
//
//  MG1 in the page, with the REAL local runner behind the stubbed desktop bridge and a scripted model: a message with a
//      pasted picture and an attached file carries the Settings and Memory pages' hooks and instructions too; the chat is
//      left mid-turn and opened again (twice, before and after the steps were saved) and still shows the message with its
//      picture; the turn ends off screen and is saved without a picture; /autocompact is taken and goes with the next turn;
//      the mode a scheduled task started the chat in goes with its turns; two "Always allow" clicks in one turn are both
//      saved, one after the other, while the turn still runs (the code check's fixes, auditfix-1204, merged third).
//  MG2 a helper in a local chat is told it is on the owner's computer once, runs the owner's `gh`, and a background command
//      started in the same chat has no deadline: the old 30 minutes pass and it runs on.
//  MG3 the runner in a process of its own, a turn with all of it at once, then SIGTERM: the background command is gone.
//  MG4 the seams in the source: one body for every local turn, nothing left in the "not here yet" list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, statSync, realpathSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync, fork } from "node:child_process";
import { createRequire } from "node:module";
import zlib from "node:zlib";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const PAGE = readFileSync(join(here, "..", "public", "coder.js"), "utf8");
const AGENT = readFileSync(join(here, "..", "container", "coder-agent.mjs"), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const waitFor = async (f, ms = 10000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(50); } return false; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
const groupAlive = (pid) => { try { process.kill(-pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
const count = (text, part) => String(text).split(part).length - 1;
const LOCAL_LINE = "THIS COMPUTER: this chat runs on the owner's own computer";

// A real 40×30 PNG, made without any program.
const PNG = (() => {
  const w = 40, h = 30;
  const crc = (b) => { let c, n = ~0; for (const x of b) { c = (n ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; n = (n >>> 8) ^ c; } return ~n >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0).map((_, i) => (i % 3 === 0 ? 220 : 40))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
})();

/** A person's computer in a temp folder: a home with their own settings and instructions, a project in git, a `gh` of the test's own. */
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "mg1204-")));
  const home = join(top, "home"), proj = join(top, "shop"), bin = join(top, "bin"), log = join(top, "hooks.log");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj); mkdirSync(bin);
  writeFileSync(join(home, ".coder", "CODER.md"), "FILE-INSTRUCTION: use tabs.");
  writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ hooks: { PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo file >> " + JSON.stringify(log) }] }] } }));
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho \"FAKE-GH ran: $*\"\n"); chmodSync(join(bin, "gh"), 0o755);
  writeFileSync(join(proj, "a.txt"), "one\n");
  git(proj, "init", "-q", "-b", "trunk"); git(proj, "add", "a.txt"); git(proj, "commit", "-q", "-m", "First commit of the shop");
  const ran = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : []);
  return { top, home, proj, bin, log, ran, env: { PATH: bin + path.delimiter + process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, done: () => rmSync(top, { recursive: true, force: true }) };
}
/** What the Settings and Memory pages hold for the account, as local-setup hands it to the page (src/coder-routes.mjs). */
const accountOf = (c) => ({ personal: "PAGE-INSTRUCTION: answer in French.", personalRules: { "tone.md": "PAGE-RULE: be brief." }, hooks: { hooks: { PostToolUse: [{ matcher: "*", hooks: [{ type: "command", command: "echo page >> " + JSON.stringify(c.log) }] }] } }, prefs: {} });
/** The model, scripted: only the requests that carry the chat's or a helper's tools are answered from the script. */
function scripted(steps) {
  const seen = []; let i = 0;
  const send = async (req) => {
    if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
    // (The next-message suggestion, asked after a turn since 2026-12-14, is not one of the chat's scripted steps.)
    if (/Write only the message the owner would most likely send you next/.test(JSON.stringify((req.messages || []).slice(-1)))) return say("NONE");
    const own = Array.isArray(req && req.tools) && req.tools.some((t) => (t.name || (t.function && t.function.name)) === "bash");
    if (!own) return say("ok");
    seen.push(req);
    const s = steps[Math.min(i, steps.length - 1)]; i++;
    return typeof s === "function" ? s(req) : s;
  };
  return { send, seen };
}
const systemOf = (req) => (req.messages || []).filter((m) => m && m.role === "system").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n") + String(req.system || "");
async function turn(r, body) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 1200 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await sleep(25); }
  assert.ok(st && st.result, "the turn ended");
  return st;
}

// ── MG1: THE PAGE, THE REAL RUNNER ───────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INSTALL = "11111111-2222-4333-8444-555555555555";
const BRIDGE = `(() => {
  window.Notification = class { constructor() {} close() {} static requestPermission() { return Promise.resolve('granted'); } };
  window.Notification.permission = 'granted';
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${INSTALL}', platform: 'darwin', signedIn: true }), recent: async () => [], choose: async () => null, trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }), signin: async () => ({ ok: true, computerId: '${INSTALL}' }),
    start: async (o) => window.__runner({ op: 'start', chat: o.chat }), stop: async (o) => window.__runner({ op: 'stop', chat: o.chat }),
    onWake: () => {},
    call: async (o) => window.__runner({ op: 'call', chat: o.chat, method: o.method, path: o.path, body: o.body }) } }; })();`;
const metaOf = (id, folder, more = {}) => ({ id, name: folder.split("/").pop(), repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: INSTALL, folder, mode: "default", turn: 0, at: Date.now(), status: "idle", ...more });

/** Coder's server as the page sees it (two local chats, what was saved for each), and the desktop bridge handing each call to the real runner `r`. */
async function site(browser, c, r) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", userAgent: "Mozilla/5.0 GoFartherDesktop/1.0 Chrome" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], api = [], calls = [];
  // (The Permission rules on Coder's server: each request takes a moment, so two sent together would be seen together.)
  const perms = { list: [], now: 0, most: 0 };
  // (2026-12-15: a local chat starts in Auto unless its mode was picked; this chat was put in Manual, so its commands ask.)
  const chats = { "local-shop1": { meta: metaOf("local-shop1", c.proj, { title: "Fix the cart", turn: 1, localModeSet: true }), events: [{ at: 10, type: "user", text: "Fix the cart" }, { at: 11, type: "done", text: "Fixed the cart total." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed the cart total." }] },
    "local-blog1": { meta: metaOf("local-blog1", "/Users/ana/projects/blog", { title: "Write the post", turn: 1 }), events: [{ at: 20, type: "user", text: "Write the post" }, { at: 21, type: "done", text: "Wrote it." }], messages: [{ role: "user", content: "Write the post" }, { role: "assistant", content: "Wrote it." }] } };
  await ctx.exposeBinding("__runner", async (_src, o) => {
    if (o.op === "start" || o.op === "stop") { calls.push([o.op, o.chat]); return { ok: true }; }
    calls.push(["call", o.chat, o.method, String(o.path || "").split("?")[0], o.body]);
    // (Only the shop chat has a runner here: the blog chat is only somewhere to go.)
    if (o.chat !== "local-shop1") return { status: 200, body: { status: "idle", events: [], running: false, background: [] } };
    const res = await r.call(o.method, o.path, o.body || undefined);
    return { status: res.status, body: res.body };
  });
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      const mm = /^\/api\/coder\/projects\/(local-[a-z0-9]+)(?:\/([a-z-]+))?$/.exec(u.pathname);
      const raw = req.postData() || "";
      let body = {}; try { body = JSON.parse(raw || "{}"); } catch { body = {}; }
      api.push([m, u.pathname + u.search, body, raw]);
      if (mm && chats[mm[1]]) {
        const ch = chats[mm[1]], act = mm[2] || "";
        if (!act && m === "GET") return j({ ok: true, project: ch.meta, events: ch.events, messages: ch.messages, queue: [] });
        if (act === "local-save" && m === "POST") {
          ch.events = body.replace ? body.events : ch.events.concat(body.events || []);
          if (body.partial === true) { ch.meta = { ...ch.meta, at: Date.now() }; return j({ ok: true, project: ch.meta }); }
          if (Array.isArray(body.messages)) ch.messages = body.messages;
          ch.meta = { ...ch.meta, turn: ch.meta.turn + 1, ...(body.turnAt ? { localTurnAt: body.turnAt } : {}), at: Date.now() };
          return j({ ok: true, project: ch.meta });
        }
        if (act === "local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default", account: accountOf(c), autoCompactWindow: ch.meta.autoCompactWindow || 0 });
        if (act === "autocompact" && m === "POST") { const w = /^200k$/i.test(body.value) ? 200000 : 0; ch.meta = { ...ch.meta, autoCompactWindow: w }; return j({ ok: true, window: w, project: ch.meta }); }
        return j({ error: "lives on", local: true }, 409);
      }
      if (u.pathname === "/api/coder/permissions" && m === "POST") {
        perms.now++; perms.most = Math.max(perms.most, perms.now);
        await sleep(150);
        perms.list.push([body.kind, body.add, body.chat]); perms.now--;
        return j({ ok: true, rules: { allow: perms.list.filter((x) => x[0] === "allow").map((x) => x[1]) } });
      }
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: Object.values(chats).map((x) => ({ id: x.meta.id, title: x.meta.title, repo: "", where: "local", computer: x.meta.computer, computerId: INSTALL, name: x.meta.name, at: x.meta.at })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  return { p, chats, calls, api, errors, perms };
}
const openChat = async (p, api, id, text) => { const n = () => api.filter((x) => x[0] === "GET" && x[1] === "/api/coder/projects/" + id).length, was = n(); await p.click(`.gf-item[data-chat="${id}"]`); const end = Date.now() + 2000; while (n() === was && Date.now() < end) await sleep(30); await p.waitForFunction((t) => document.body.textContent.includes(t), text); await p.waitForSelector("#cdIn"); await sleep(250); };
const turnsOf = (calls) => calls.filter((x) => x[0] === "call" && x[1] === "local-shop1" && x[3] === "/turn").map((x) => x[4]);
const savesOf = (api) => api.filter((x) => x[0] === "POST" && x[1] === "/api/coder/projects/local-shop1/local-save");
// A picture made in the page, then pasted on the box as the browser hands one over.
const pastePicture = (p) => p.evaluate(async () => {
  const cv = document.createElement("canvas"); cv.width = 640; cv.height = 400; const g = cv.getContext("2d");
  g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, 640, 400); g.fillStyle = "#1f1e1d"; g.font = "bold 28px sans-serif"; g.fillText("Your cart", 32, 56); g.fillStyle = "#c2410c"; g.fillRect(32, 300, 220, 56);
  const blob = await new Promise((ok) => cv.toBlob(ok, "image/png"));
  const dt = new DataTransfer(); dt.items.add(new File([blob], "cart.png", { type: "image/png" }));
  document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
});

test("MG1 in the page, on the real runner: one message carries a pasted picture, an attached file and the account's hooks and instructions; the chat is left mid-turn and opened again and still shows it; it ends off screen and is saved with no picture; /autocompact is taken and goes with the next turn; a scheduled task's mode goes with the turn; two Always allow clicks in one turn are both saved", skip, async () => {
  const c = computer();
  let release = null;
  const gate = new Promise((ok) => { release = ok; });
  let release2 = null;
  const gate2 = new Promise((ok) => { release2 = ok; });
  // The model: a notify (a tool, so the hooks run), then it waits until the test lets it answer; the second turn is one line.
  const s = scripted([callTool("notify", { message: "Looking at the cart." }), () => gate.then(() => say("Bonjour. Le total est faux.")), say("Deuxième réponse."),
    // (The third turn: two commands, each of which asks first in Manual; then it waits again. The fourth: one line.)
    callTool("bash", { command: "touch made-1.txt", description: "Make a file" }, "c5"), callTool("bash", { command: "mkdir made-dir", description: "Make a folder" }, "c6"), () => gate2.then(() => say("Troisième réponse.")), say("Quatrième réponse.")]);
  const roots = ["mem", "git", "bg"].map((n) => { const d = join(c.top, n); mkdirSync(d); return d; });
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: s.send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], home: c.home, login: {}, env: c.env, platform: "linux" });
  const browser = await chromium.launch();
  try {
    const { p, chats, calls, api, errors, perms } = await site(browser, c, r);
    await openChat(p, api, "local-shop1", "Fixed the cart total.");
    await pastePicture(p);
    await p.waitForSelector(".cd-pics .cd-pic img");
    await p.setInputFiles("#cdFile", { name: "cart-spec.md", mimeType: "text/markdown", buffer: Buffer.from("# Cart\nShipping is added once.\n") });
    await p.waitForSelector(".cd-attach-list .cd-file-chip:not(.is-up)");
    await p.fill("#cdIn", "The total looks wrong. Check it against the spec.");
    await p.press("#cdIn", "Enter");
    assert.ok(await waitFor(() => turnsOf(calls).length === 1), "the turn reached the runner");

    // ONE BODY, EVERYTHING IN IT: the picture and the file (the attachments work) with the account's settings (the turn work).
    const body = turnsOf(calls)[0];
    assert.equal(body.text, "The total looks wrong. Check it against the spec.");
    assert.equal(body.images.length, 1); assert.match(body.images[0].type, /^image\/(png|jpeg)$/); assert.ok(body.images[0].data.length > 500);
    assert.deepEqual(body.localFiles.map((f) => [f.name, Buffer.from(f.data, "base64").toString()]), [["cart-spec.md", "# Cart\nShipping is added once.\n"]]);
    assert.deepEqual(body.account, accountOf(c), "the Settings page's hooks and the Memory page's instructions go with it");
    assert.equal(body.mode, "default"); assert.deepEqual(body.rules, { allow: [] }); assert.equal(body.autoCompactWindow, undefined);

    // WHAT THE REAL RUNNER MADE OF IT, in what Coder read: the picture itself, where the file was saved (outside the project),
    // the page's instructions before the computer's own file, and that it is on the owner's computer, said once.
    assert.ok(await waitFor(() => s.seen.length >= 2), "Coder used its tool and is now thinking");
    const first = s.seen[0], all = JSON.stringify(first.messages);
    const user = first.messages.filter((m) => m.role === "user" && !m.appNote).pop();
    assert.equal(user.images.length, 1); assert.match(user.images[0], /^data:image\//);
    const kept = join(roots[0], "local-shop1.out", "attached");
    assert.match(all, /outside the project folder: /); assert.ok(all.includes("cart-spec.md"));
    assert.equal(readFileSync(join(kept, "cart-spec.md"), "utf8"), "# Cart\nShipping is added once.\n");
    assert.equal(git(c.proj, "status", "--porcelain").stdout, "", "the person's git sees nothing of them");
    // (Since 2026-12-16 an old Worker's cloud instructions are ignored: the computer's own file alone. nocloudmem-1216.)
    assert.ok(all.indexOf("FILE-INSTRUCTION") > 0, "the computer's own file");
    assert.ok(!all.includes("PAGE-INSTRUCTION") && !all.includes("PAGE-RULE"), "no cloud copy");
    assert.equal(count(systemOf(first), LOCAL_LINE), 1);
    assert.ok(all.includes("GIT STATUS (a snapshot taken at the start") && all.includes("Current branch: trunk"), "and the git snapshot of the Bash work");
    assert.ok(await waitFor(() => c.ran().length >= 2));
    assert.deepEqual(c.ran().sort(), ["file", "page"], "the Settings page's hook and the computer's own both ran on the tool");

    // THE CHAT WHILE IT WORKS: the message with the picture's small copy and the file's chip; the box is empty.
    await p.waitForFunction(() => document.body.textContent.includes("Looking at the cart."));
    assert.equal(await p.locator(".cd-user .cd-thumbs img").count(), 1);
    assert.match(await p.textContent(".cd-user .cd-user-files span.cd-file-chip"), /cart-spec\.md/);
    assert.equal(await p.locator(".cd-pics, .cd-attach-list").count(), 0);

    // LEFT MID-TURN AND OPENED AGAIN, before anything was saved: all of it is still there, once.
    await openChat(p, api, "local-blog1", "Wrote it.");
    assert.equal(await p.locator(".cd-user .cd-thumbs img").count(), 0);
    await openChat(p, api, "local-shop1", "Looking at the cart.");
    const shows = async (why) => {
      assert.equal(await p.evaluate(() => document.body.textContent.split("The total looks wrong. Check it against the spec.").length - 1), 1, why + ": the message, once");
      assert.equal(await p.evaluate(() => document.body.textContent.split("Looking at the cart.").length - 1), 1, why + ": its step, once");
      assert.equal(await p.locator(".cd-user .cd-thumbs img").count(), 1, why + ": the picture's small copy");
      assert.match(await p.textContent(".cd-user .cd-user-files span.cd-file-chip"), /cart-spec\.md/, why);
    };
    await shows("opened again at once");
    // AND AGAIN, after its steps were saved as they came (every 3 seconds): the saved step has no picture, the open page still does.
    assert.ok(await waitFor(() => savesOf(api).some((x) => x[2].partial === true), 8000), "the steps so far were saved");
    const part = savesOf(api).find((x) => x[2].partial === true);
    assert.equal(/data:image|thumbs/.test(part[3]), false, "no picture in the steps saved as they come");
    assert.equal(part[2].events.find((e) => e.type === "user").images, 1);
    await openChat(p, api, "local-blog1", "Wrote it.");
    await openChat(p, api, "local-shop1", "Looking at the cart.");
    await shows("opened again after the save");

    // IT ENDS WHILE ANOTHER CHAT IS ON SCREEN: saved all the same, the conversation without the picture.
    await openChat(p, api, "local-blog1", "Wrote it.");
    release();
    assert.ok(await waitFor(() => savesOf(api).some((x) => x[2].partial !== true)), "the end was saved");
    const end = savesOf(api).find((x) => x[2].partial !== true);
    for (const x of savesOf(api)) assert.equal(/data:image|"thumbs"/.test(x[3]), false, "never a picture's bytes on Coder's server");
    const savedUser = end[2].messages.find((m) => m.role === "user" && /The total looks wrong/.test(String(m.content)));
    assert.ok(savedUser, "the conversation was saved"); assert.equal(savedUser.images, undefined);
    assert.match(String(savedUser.content), /\[No longer attached: read the file again to see it\.\]$/);
    assert.ok(end[2].turnAt > 0, "and which turn it was");
    const steps = chats["local-shop1"].events.map((e) => JSON.stringify(e));
    assert.equal(new Set(steps).size, steps.length, "no step saved twice");
    assert.equal(chats["local-shop1"].events.filter((e) => e.type === "user").length, 2);
    assert.ok(chats["local-shop1"].events.some((e) => e.type === "done" && /Bonjour/.test(e.text)));
    await openChat(p, api, "local-shop1", "Bonjour. Le total est faux.");
    assert.equal(await p.evaluate(() => document.body.textContent.split("Bonjour. Le total est faux.").length - 1), 1);
    assert.equal(await p.evaluate(() => document.body.textContent.split("The total looks wrong. Check it against the spec.").length - 1), 1);

    // /autocompact IN A LOCAL CHAT: taken (not "isn't available in a local chat yet"), kept, and sent with the next turn,
    // which carries the account's settings again and no picture (the box is empty).
    await p.fill("#cdIn", "/autocompact 200k"); await p.press("#cdIn", "Enter");
    assert.ok(await waitFor(() => api.some((x) => x[0] === "POST" && x[1].endsWith("/local-shop1/autocompact"))), "/autocompact was sent to be kept");
    assert.equal(await p.evaluate(() => document.body.textContent.includes("available in a local chat yet")), false);
    await sleep(300);
    await p.fill("#cdIn", "and the shipping?"); await p.press("#cdIn", "Enter");
    assert.ok(await waitFor(() => turnsOf(calls).length === 2), "the second turn reached the runner");
    const two = turnsOf(calls)[1];
    assert.equal(two.autoCompactWindow, 200000);
    assert.deepEqual(two.account, accountOf(c)); assert.equal(two.images, undefined); assert.equal(two.localFiles, undefined);
    await p.waitForFunction(() => document.body.textContent.includes("Deuxième réponse."));
    assert.ok(await waitFor(() => savesOf(api).filter((x) => x[2].partial !== true).length === 2), "the second turn was saved");
    await sleep(300);

    // TWO COMMAND ASKS IN ONE TURN. (The command ask is the browser ask's Yes and No-and-tell since the owner's approved flow
    // video, 2026-12-12: no Always on the card, the Tools page is where a command stops asking. So a Yes saves no rule.)
    await p.fill("#cdIn", "say one and two"); await p.press("#cdIn", "Enter");
    assert.ok(await waitFor(() => turnsOf(calls).length === 3), "the third turn reached the runner");
    assert.equal(turnsOf(calls)[2].mode, "default", "Manual: its commands ask first");
    for (const n of [1, 2]) {
      await p.waitForSelector('.cd-perm.is-live [data-perm-choice="yes"]:not([disabled])', { timeout: 15000 });
      assert.equal(await p.$('.cd-perm.is-live [data-perm-choice="always"]'), null, "no Always on the command ask " + n);
      assert.match(await p.textContent('.cd-perm.is-live [data-perm-choice="no"]'), /No, and tell Coder what to do differently/);
      await p.click('.cd-perm.is-live [data-perm-choice="yes"]:not([disabled])');
      await sleep(300);
    }
    assert.ok(await waitFor(() => s.seen.length >= 6), "both commands ran and Coder is thinking");
    assert.equal(savesOf(api).filter((x) => x[2].partial !== true).length, 2, "the turn has not ended yet");
    release2();
    await p.waitForFunction(() => document.body.textContent.includes("Troisième réponse."));
    assert.ok(await waitFor(() => savesOf(api).filter((x) => x[2].partial !== true).length === 3), "the third turn was saved");
    await sleep(500);
    assert.equal(perms.list.length, 0, "a Yes saves no rule");

    // A SCHEDULED TASK'S MODE (the code check's fix, through the one body every local turn has): a chat a task started in
    // Accept edits keeps that mode on this computer, and its next turn is sent in it; the switch names it.
    await p.evaluate(() => localStorage.setItem("coder.schedMode.local-shop1", "acceptEdits"));
    await p.fill("#cdIn", "one more"); await p.press("#cdIn", "Enter");
    assert.ok(await waitFor(() => turnsOf(calls).length === 4), "the fourth turn reached the runner");
    const four = turnsOf(calls)[3];
    assert.equal(four.mode, "acceptEdits");
    assert.deepEqual(four.account, accountOf(c)); assert.equal(four.autoCompactWindow, 200000);
    await p.waitForFunction(() => document.body.textContent.includes("Quatrième réponse."));
    assert.match(await p.getAttribute("#cdPlanSw", "aria-label"), /Accept edits/);
    assert.deepEqual(errors, []);
  } finally { release(); release2(); await browser.close(); await r.close(); c.done(); }
});

// ── MG2: A HELPER, THE OWNER'S gh, AND A BACKGROUND COMMAND, in one local chat ───────────────────────────────────────────────
test("MG2 in one local chat: a helper is told it is on the owner's computer once and runs the owner's gh; a background command started there has no deadline, and the old 30 minutes pass without stopping it", async () => {
  const c = computer();
  // Round 1 the chat starts a helper; rounds 2 and 3 are the helper's (its gh, its answer); then the chat starts a server in
  // the background and answers.
  const s = scripted([
    callTool("agent", { description: "open the pr", prompt: "Open the pull request.", subagent_type: "general-purpose", run_in_background: false }, "c1"),
    callTool("bash", { command: "gh pr create --title x --body y", description: "Open the pull request" }, "c2"),
    say("Opened."),
    callTool("bash", { command: "sleep 300", run_in_background: true, timeout: 2000 }, "c3"),
    say("All started."),
  ]);
  const r = await RUN.makeLocalRunner({ folder: c.proj, send: s.send, home: c.home, login: {}, env: c.env, platform: "linux" });
  try {
    const st = await turn(r, { project: "local-mg2", text: "open the pr and start the server", account: accountOf(c), images: [{ type: "image/png", data: PNG.toString("base64") }] });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(-600));
    assert.ok(s.seen.length >= 5);
    const chat = systemOf(s.seen[0]), helper = systemOf(s.seen[1]);
    assert.notEqual(helper, chat, "the second round is the helper's");
    // (Told by both pieces of work, the fixes' `localOf` and the Bash work's `localChat`: said once, in the computer's words.)
    assert.equal(count(chat, LOCAL_LINE), 1);
    assert.equal(count(helper, LOCAL_LINE), 1, "the helper is told once, not twice");
    assert.equal(count(helper, "<env>\nWorking directory: "), 1);
    assert.equal(helper.includes("a copy is kept on this machine"), false, "and none of the cloud machine's words");
    // Its gh is the owner's own: run, not refused with words about tools it does not have.
    const reply = JSON.stringify(s.seen[2].messages);
    assert.match(reply, /FAKE-GH ran: pr create --title x --body y/);
    assert.equal(/Not run: changes to GitHub go through Coder's GitHub tools/.test(reply), false);
    // The page's hook ran for the helper's command and the chat's.
    assert.ok(c.ran().filter((x) => x === "page").length >= 2, c.ran().join(","));
    // The background command: no deadline. The cloud's 30 minutes, and its 2 hours at most, pass.
    const job = [...S.JOBS.values()].find((j) => j.project === "local-mg2" && !j.end);
    assert.ok(job, "the command is kept on the list");
    assert.equal(job.deadline, Infinity);
    for (const mins of [31, 121, 60 * 24 * 30]) { S.checkJobs(Date.now() + mins * 60 * 1000); assert.equal(job.end, null, mins + " minutes on"); assert.equal(job.stopping, ""); }
    assert.ok(groupAlive(job.pid));
    assert.equal(st.result.background[0].deadline ?? null, null, "and the page is given none");
    assert.ok(r.endCommands() >= 1);
    assert.ok(await waitFor(() => !groupAlive(job.pid)), "ended with the runner");
  } finally { r.endCommands(); await r.close(); c.done(); }
});

// ── MG3: THE RUNNER IN ITS OWN PROCESS, THEN SIGTERM ─────────────────────────────────────────────────────────────────────
test("MG3 the runner as the app starts it: a turn with a picture, a file and the account's hooks starts a background command; the app ends the runner (SIGTERM) and the command is gone", async () => {
  const c = computer();
  const pidFile = join(c.top, "bg.pid");
  const child = fork(join(here, "fixtures", "bash-local-runner.mjs"), [], { cwd: c.proj, detached: true, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, PATH: c.env.PATH, CODER_LOCAL_RUNNER: "" } });
  let log = ""; child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  const next = (type) => new Promise((ok, no) => { const on = (m) => { if (m && m.type === type) { child.off("message", on); ok(m); } }; child.on("message", on); child.once("exit", () => no(new Error("the runner ended: " + log.slice(-600)))); });
  const pidIn = () => { try { return Number(readFileSync(pidFile, "utf8").trim()) || 0; } catch { return 0; } };
  try {
    const ready = next("ready");
    child.send({ type: "init", folder: c.proj, home: c.home, steps: [callTool("bash", { command: "echo $$ > " + JSON.stringify(pidFile) + "; exec sleep 300", run_in_background: true, timeout: 1000 }), say("Started.")] });
    await ready;
    const done = next("done");
    child.send({ type: "turn", body: { project: "local-mg3", text: "start it", account: accountOf(c), images: [{ type: "image/png", data: PNG.toString("base64") }], localFiles: [{ name: "notes.txt", size: 11, data: Buffer.from("hello notes").toString("base64") }] } });
    const d = await done;
    assert.equal(d.state.result.status, "done", JSON.stringify(d.state.events).slice(-500));
    // All of it reached Coder in the one turn.
    const sent = String(d.sent[0]);
    assert.ok(!sent.includes("PAGE-INSTRUCTION") && sent.includes("notes.txt") && sent.includes("data:image/png;base64,"));
    assert.equal(count(sent, LOCAL_LINE), 1);
    assert.ok(c.ran().includes("page"), "the Settings page's hook ran on the command");
    assert.equal(d.state.result.background[0].deadline ?? null, null, "no deadline, though a 1 second `timeout` was asked");
    assert.ok(await waitFor(() => pidIn() > 1), "the command wrote its pid");
    const pid = pidIn();
    await sleep(1500);
    assert.ok(alive(pid), "it runs on after the answer, and after the time it was given");
    process.kill(child.pid, "SIGTERM");
    assert.ok(await waitFor(() => !alive(pid)), "the background command is gone");
    assert.ok(await waitFor(() => !alive(child.pid)), "and so is the runner");
  } finally { try { process.kill(-child.pid, "SIGKILL"); } catch { /* gone */ } const p = pidIn(); if (p > 1) { try { process.kill(p, "SIGKILL"); } catch { /* gone */ } } c.done(); }
});

// ── MG4: THE SEAMS ────────────────────────────────────────────────────────────────────────────────────────────────────────
test("MG4 the seams in the source: every local turn's body is made by ltBody, what is saved never carries a picture, a message sent for you takes nothing from the box, and no command is left in the \"not in a local chat yet\" list", () => {
  // One place makes the body: a message, a wake, and a turn in a chat that is not on screen.
  assert.equal(count(PAGE, "'/turn', ltBody(") + count(PAGE, "const body = ltBody("), 3);
  assert.equal(/localCall\('POST', '\/turn', \{/.test(PAGE), false, "no body made by hand");
  // (A review's level may come first, /code-review's findings card, 2026-12-09.)
  assert.match(PAGE, /const body = ltBody\(p, st, \{ (?:\.\.\.secFoundIn\([^\n]*?\), )?(?:\.\.\.\(turn && turn\.secScan === true \? \{ secScan: true \} : \{\}\), )?(?:\.\.\.\(turn && turn\.review [^\n]*?\), )?text: bang \? '' : turn \? turn\.text : text,[^\n]*images: pics\.map\([^\n]*localFiles: att\.map\(/);
  // (1400, not 900, since 2026-12-15: ltBody also adds a scheduled run's task approvals, sched-1215.)
  assert.match(PAGE, /function ltBody\(p, st, more\) \{[\s\S]{0,1400}account: st\.account[\s\S]{0,200}autoCompactWindow: win[\s\S]{0,200}\.\.\.more \};/);
  // What is saved: as the steps come and at the end, both through the two "kept" helpers.
  // (2026-12-13: steps sent before with no answer seen go again marked `again`, so they are never stored twice.)
  assert.match(PAGE, /JSON\.stringify\(\{ partial: true, events: localEvsKept\(part\), title: firstTitle\(run\.text\), \.\.\.\(again \? \{ again: true \} : \{\}\) \}\)/);
  assert.match(PAGE, /events: localEvsKept\(evs\), \.\.\.\(msgs \|\| on \? \{ messages: localMsgsKept\(msgs \|\| base\) \} : \{\}\)/);
  // The picture's small copy is put on the turn's own record, and back on a step shown from the server.
  assert.match(PAGE, /S\.localThumbs\.id === run\.id\) \{ const u = fresh\.find\(/);
  assert.match(PAGE, /const show = \(run\) => \{ S\.events = S\.events\.filter\([^\n]*?\); const k = have\(\); thumbsBack\(run\);/);
  // Sent for you (a loop's round, comments that waited, a queued message, a scheduled one): `auto`, so nothing from the box.
  assert.match(PAGE, /const own = !\(opts && \(opts\.slash \|\| typeof opts\.compact === 'string' \|\| opts\.auto\)\);/);
  assert.match(PAGE, /localSend\(text, \{ auto: true, nobody: true, shown: shown\.slice\(0, 300\) \}\)/, "a scheduled task's run (local-cron-1207)");
  assert.match(PAGE, /setTimeout\(\(\) => localSend\(w, \{ auto: true \}\), 0\)/);
  // (2026-12-13: a message that waited goes out through localQueueGo, on screen or not: reliab-1213.)
  assert.match(PAGE, /if \(!it\.cmd\) return localSend\(got\.text, \{ auto: true, typed: true, items: got\.items, nobody: got\.items\.every\(\(q\) => q\.nobody === true\) \}\);/); // (localQueueSend, 2026-12-22)
  // The code check's fixes live inside the turn the app follows: rules saved as their steps come, for the turn's own chat;
  // a runner that died says so (not when Stop was pressed); a chat that is not on screen is sent in its task's mode.
  assert.match(PAGE, /for \(const e of fresh\) if \(e && e\.type === 'rule' && typeof e\.rule === 'string'\) saveRuleOf\(run\.id, e\.rule\);/); // (saveRuleOf, 2026-12-15: sched-1215)
  assert.match(PAGE, /if \(st && st\.notRunning\) \{ if \(run\.stopping\) return; const ev = \{ at: Date\.now\(\), type: 'error', text: localGoneText\(st\.error\) \};/);
  // (2026-12-15: a scheduled task's chat goes in the task's mode, any other closed chat in its own or the folder's.)
  assert.match(PAGE, /mode: on \? chatMode\(\) : chatPlanKept\(p\) \? 'plan' : schedModeOf\(p\) \|\| taskChatMode\(p\) \|\| closedLocalMode\(p\),/);
  // (Since 2026-12-19 the stop says the app made it, for the turn's Interrupt hooks: STOP_SYSTEM.)
  assert.match(PAGE, /return on && ltOn\(chat\) \? localStop\(true, STOP_SYSTEM\) : ltStopAway\(chat\);/);
  for (const gone of ["function localPoll(", "function localEnd(", "S.localStopping", "S.localNext", "S.localTimer"]) assert.equal(PAGE.includes(gone), false, gone + " is not brought back");
  // The list of commands that are not ready in a local chat matches nothing now.
  const re = eval(/const LOCAL_CLOUD_CMDS = (\/.*\/i);/.exec(PAGE)[1]);
  for (const cmd of ["/autocompact", "/autocompact 200k", "/effort high", "/scheduled", "/loop 5m x", "/batch x", "/mcp", "/"]) assert.equal(re.test(cmd), false, cmd);
  // The agent: local from the chat's own `local` or handed down to a helper; the cloud-words fix only where neither is there.
  assert.match(AGENT, /if \(isLocal && !gloopyHere\) system = localSystem\(system, deps && deps\.localGh \? \{ \.\.\.\(local && typeof local === "object" \? local : \{\}\), githubWorkspace: true \} : local, model\);\n  else if \(deps && deps\.localChat === true && !github\) system = localHelperText\(system\);/);
  assert.match(AGENT, /const onLocal = isLocal \|\| /);
  assert.match(AGENT, /if \(isLocal && !subagent && maxRounds === CODER_MAX_ROUNDS\) maxRounds = Infinity;/);
});
