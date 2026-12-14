// PICTURES, FILES AND THE @ LIST IN A LOCAL CHAT (owner, 2026-12-04). A chat on the person's computer:
//   1. sends its pasted, dropped and attached pictures with the message (the page sent text only);
//   2. takes attached files: handed to the chat's runner through the desktop app, never Coder's storage, and saved on the
//      computer OUTSIDE the project folder, so the person's git never sees them (the reference app saves pasted and attached
//      images "where [it] can open them as files without a permission prompt", in a folder of the session's, not the project);
//   3. lists the folder's files in the @ pop-up, from the runner, leaving out what .gitignore names (the reference app's `@`
//      file picker "leaves out files that match `.gitignore` patterns");
//   4. reads pictures with what the computer has (ImageMagick, or a Mac's own sips), and says how to install what is missing
//      (ImageMagick; poppler for PDFs, in the reference app's words: "install it with `brew install poppler`").
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync, statSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as T from "../container/coder-tools.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const { PATHS } = require("../desktop/local.js");
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const tmp = (n) => mkdtempSync(join(tmpdir(), "la1204-" + n + "-"));
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const git = (cwd, ...a) => execFileSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd, encoding: "utf8" });
// A real 40×30 PNG (red), made without any program: the smallest thing the runner's picture checks take.
const PNG = (() => {
  const zlib = require("node:zlib"), w = 40, h = 30;
  const crc = (b) => { let c, n = ~0; for (const x of b) { c = (n ^ x) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; n = (n >>> 8) ^ c; } return ~n >>> 0; };
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0).map((_, i) => (i % 3 === 0 ? 220 : 40))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
})();

async function runner(folder, send) {
  const roots = [tmp("mem"), tmp("git"), tmp("bg")];
  const r = await RUN.makeLocalRunner({ folder, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  const turn = async (chat, body) => {
    const t = await r.call("POST", "/turn", { project: chat, messages: [], mode: "default", rules: { allow: [] }, ...body });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const evs = [];
    for (let i = 0; i < 600 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=" + chat + "&since=" + evs.length)).body; evs.push(...(st.events || [])); await new Promise((ok) => setTimeout(ok, 25)); }
    return { evs, result: st.result };
  };
  return { r, roots, turn, close: async () => { await r.close(); for (const x of roots) rmSync(x, { recursive: true, force: true }); } };
}

// ── 3. THE @ LIST ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LA1 the @ list: a git folder's files from the runner, tracked and new, never an ignored one or a deleted one; asked as /state?files=1 (what installed apps pass on) or /files", async () => {
  const d = tmp("proj");
  const x = await runner(d, async () => say("ok"));
  try {
    git(d, "init", "-q");
    mkdirSync(join(d, "src")); mkdirSync(join(d, "node_modules", "dep"), { recursive: true }); mkdirSync(join(d, "secret"));
    writeFileSync(join(d, ".gitignore"), "node_modules/\nsecret/\n*.log\n");
    writeFileSync(join(d, "src", "app.js"), "1"); writeFileSync(join(d, "src", "my file.md"), "1"); writeFileSync(join(d, "README.md"), "1"); writeFileSync(join(d, "gone.txt"), "1");
    writeFileSync(join(d, "node_modules", "dep", "index.js"), "1"); writeFileSync(join(d, "secret", "key.txt"), "1"); writeFileSync(join(d, "debug.log"), "1");
    git(d, "add", "-A"); git(d, "commit", "-q", "-m", "one");
    writeFileSync(join(d, "new.txt"), "1"); rmSync(join(d, "gone.txt"));
    const want = [".gitignore", "README.md", "new.txt", "src/app.js", "src/my file.md"];
    const a = await x.r.call("GET", "/state?files=1&project=local-la1");
    assert.equal(a.status, 200); assert.deepEqual([...a.body.files].sort(), want);
    const b = await x.r.call("GET", "/files");
    assert.deepEqual([...b.body.files].sort(), want);
    // (A plain /state is still the chat's state, not the list.)
    assert.equal((await x.r.call("GET", "/state?project=local-la1&since=0")).body.files, undefined);
    assert.ok(RUN.LOCAL_PATHS.has("/files") && PATHS.has("/files"), "the next desktop build passes /files on too");
    assert.ok(PATHS.has("/state"), "and every build passes /state on");
  } finally { await x.close(); rmSync(d, { recursive: true, force: true }); }
});

test("LA2 the @ list outside git: the folder walked, .git and node_modules left out, capped", () => {
  const d = tmp("plain");
  try {
    mkdirSync(join(d, "a", "b"), { recursive: true }); mkdirSync(join(d, "node_modules")); mkdirSync(join(d, ".git"));
    writeFileSync(join(d, "a", "b", "deep.txt"), "1"); writeFileSync(join(d, "top.txt"), "1"); writeFileSync(join(d, "node_modules", "x.js"), "1"); writeFileSync(join(d, ".git", "HEAD"), "1");
    // (git says "not a repository": its answer is not used.)
    const noGit = () => ({ status: 128, stdout: "" });
    assert.deepEqual(RUN.localFileList(d, { run: noGit }), { files: ["a/b/deep.txt", "top.txt"] });
    for (let i = 0; i < 6; i++) writeFileSync(join(d, "f" + i), "1");
    const cut = RUN.localFileList(d, { run: noGit, max: 3 });
    assert.equal(cut.files.length, 3); assert.equal(cut.cut, true);
    // (No git program at all: the same walk.)
    assert.deepEqual(RUN.localFileList(d, { run: () => { throw new Error("ENOENT"); }, max: 2 }).files.length, 2);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ── 1 + 2. PICTURES AND FILES WITH A MESSAGE ────────────────────────────────────────────────────────────────────────────────
test("LA3 a local turn with a picture and a file: Coder sees the picture, reads the file with no card, both saved on the computer outside the project, and the person's git sees nothing", async () => {
  const d = tmp("proj");
  git(d, "init", "-q"); writeFileSync(join(d, "a.txt"), "hi"); git(d, "add", "-A"); git(d, "commit", "-q", "-m", "one");
  const seen = []; let n = 0;
  const send = async (req) => {
    const t = JSON.stringify(req);
    if (/safety checker of Coder's auto mode/.test(t)) return say('{"decision":"allow"}');
    seen.push(req); n++;
    if (n === 1) { const m = /outside the project folder: ([^,]*?notes\.txt) \(1 KB\)/.exec(t); return callTool("read", { path: m ? JSON.parse('"' + m[1] + '"') : "nope" }); }
    return say("It says hello notes.");
  };
  const x = await runner(d, send);
  try {
    const { evs, result } = await x.turn("local-la3", { text: "look at these", images: [{ type: "image/png", data: PNG.toString("base64") }], localFiles: [{ name: "notes.txt", size: 11, data: Buffer.from("hello notes").toString("base64") }] });
    const where = join(x.roots[0], "local-la3.out", "attached");
    // The chat shows the owner's own words, how many pictures, and the file's chip (no id: nothing is kept on Coder's server).
    const user = evs.find((e) => e.type === "user");
    assert.equal(user.text, "look at these"); assert.equal(user.images, 1); assert.deepEqual(user.files, [{ id: "", name: "notes.txt", size: 11 }]);
    // Coder got the picture itself, and was told where both are saved.
    const first = seen[0].messages.filter((m) => m.role === "user" && !m.appNote).pop();
    assert.equal(first.images.length, 1); assert.match(first.images[0], /^data:image\/png;base64,/);
    assert.match(first.content, /^look at these\n\n\(Note from Coder's app: the owner's picture is also saved as a file on this computer, outside the project folder: .*picture-\d{8}-\d{6}-1\.png\. Read it again with the read tool/);
    assert.match(first.content, /the owner attached a file, saved on this computer, outside the project folder: .*notes\.txt \(1 KB\)\. Read it with the read tool when you need to, or copy it where the work needs it\.\)$/);
    assert.equal(/never saved to the branch|\.coder-files|\.coder-pictures/.test(first.content), false, "no cloud wording, no folder in the project");
    // It read the file by that path, in Manual mode, with no permission card.
    assert.equal(evs.some((e) => e.type === "perm" || e.type === "ask"), false, JSON.stringify(evs.map((e) => e.type)));
    const res = evs.find((e) => e.type === "result");
    assert.equal(res.code, 0); assert.match(res.output, /hello notes/);
    assert.ok(evs.some((e) => e.type === "done" && /hello notes/.test(e.text)));
    // On disk: in the chat's own folder, outside the project. The project and its git are untouched.
    assert.deepEqual(readdirSync(where).map((f) => f.replace(/\d{8}-\d{6}/, "T")).sort(), ["notes.txt", "picture-T-1.png"]);
    assert.equal(readFileSync(join(where, "notes.txt"), "utf8"), "hello notes");
    assert.ok(readFileSync(join(where, readdirSync(where).find((f) => f.startsWith("picture-")))).equals(PNG));
    assert.deepEqual(readdirSync(d).sort(), [".git", "a.txt"]);
    assert.equal(git(d, "status", "--porcelain"), "");
    assert.equal(path.relative(d, where).startsWith(".."), true);
    // The conversation it gives back keeps the picture for the next turn.
    assert.ok(result.messages.some((m) => Array.isArray(m.images) && m.images.length === 1));
    // A second file of the same name is kept beside the first, never over it.
    n = 1;
    await x.turn("local-la3", { text: "and this", messages: result.messages, localFiles: [{ name: "notes.txt", size: 3, data: Buffer.from("two").toString("base64") }] });
    assert.equal(readFileSync(join(where, "notes.txt"), "utf8"), "hello notes"); assert.equal(readFileSync(join(where, "notes (2).txt"), "utf8"), "two");
  } finally { await x.close(); rmSync(d, { recursive: true, force: true }); }
});

test("LA4 what is kept, and what Coder is told: names made safe, one too big or broken said, the first 20, the newest 50 pictures, nothing attached leaves the message as it is", () => {
  const dir = join(tmp("keep"), "attached");
  try {
    assert.equal(RUN.attachName("../../etc/passwd"), "passwd"); assert.equal(RUN.attachName("C:\\Users\\ana\\plan.docx"), "plan.docx");
    assert.equal(RUN.attachName(".env"), "env"); assert.equal(RUN.attachName("a\u0000b:c.txt"), "a_b_c.txt"); assert.equal(RUN.attachName(""), "file"); assert.equal(RUN.attachName("CON.txt"), "_CON.txt");
    const b = (t) => Buffer.from(t).toString("base64");
    const k = RUN.keepAttached(dir, { files: [{ name: "../up.txt", data: b("x") }, { name: "bad.bin", data: "not base64 !!" }, { name: "none.bin" }, ...Array.from({ length: 21 }, (_, i) => ({ name: "f" + i + ".txt", data: b("y") }))] });
    assert.equal(k.put.length, 18); assert.equal(k.left, 4); assert.deepEqual(k.missed, ["bad.bin (it did not arrive)", "none.bin (it did not arrive)"]);
    assert.ok(existsSync(join(dir, "up.txt")) && !existsSync(join(dir, "..", "up.txt")));
    const said = RUN.attachedNote(k);
    assert.match(said, /^\n\n\(Note from Coder's app: the owner attached 18 files, saved on this computer, outside the project folder: /);
    assert.match(said, /These files the owner attached could not be saved: bad\.bin \(it did not arrive\), none\.bin \(it did not arrive\); tell the owner\. 4 more files were attached to this message and left out: a message takes the first 20\.\)$/);
    // One over the size a message carries is said, not saved.
    const big = RUN.keepAttached(dir, { files: [{ name: "huge.zip", data: Buffer.alloc(RUN.ATTACH_FILE_MAX + 1).toString("base64") }] });
    assert.deepEqual(big.missed, ["huge.zip (it is over 25 MB)"]); assert.equal(existsSync(join(dir, "huge.zip")), false);
    // Pictures: PNG, JPEG, WebP and GIF, the first 4; the newest 50 stay.
    const pics = RUN.keepAttached(dir, { images: [{ type: "image/png", data: PNG.toString("base64") }, { type: "image/svg+xml", data: b("<svg/>") }, { type: "image/jpeg", data: b("j") }], now: Date.UTC(2026, 11, 4, 10, 0, 0) });
    assert.deepEqual(pics.pics.map((f) => path.basename(f)), ["picture-20261204-100000-1.png", "picture-20261204-100000-2.jpg"]);
    for (let i = 0; i < 30; i++) RUN.keepAttached(dir, { images: [{ type: "image/png", data: b("p") }, { type: "image/png", data: b("p") }], now: Date.UTC(2026, 11, 5, 10, 0, i) });
    const kept = readdirSync(dir).filter((f) => f.startsWith("picture-"));
    assert.equal(kept.length, RUN.ATTACH_PICS_KEEP); assert.equal(kept.includes("picture-20261204-100000-1.png"), false, "the oldest went");
    assert.equal(RUN.attachedNote(RUN.keepAttached(dir, {})), "");
    assert.match(RUN.attachedNote({ pics: ["/a/1.png", "/a/2.png"] }), /the owner's pictures are also saved as files on this computer, outside the project folder: \/a\/1\.png, \/a\/2\.png\. Read them again with the read tool when you need to, or copy them where the work needs them\.\)$/);
  } finally { rmSync(path.dirname(dir), { recursive: true, force: true }); }
});

// ── 4. PICTURES AND PDFS WITHOUT EXTRA PROGRAMS ─────────────────────────────────────────────────────────────────────────────
test("LA5 a picture read with what the computer has: ImageMagick first; without it a Mac's own sips; without either, a small one as it is and a clear line with how to install", async () => {
  const ran = [];
  // No ImageMagick anywhere; sips "works" by copying its input to its --out file (the test has no Mac).
  const noIM = async (cmd, args) => { ran.push([cmd, ...args]); if (cmd === "/usr/bin/sips") { copyFileSync(args[args.length - 3], args[args.length - 1]); return { code: 0, out: Buffer.alloc(0), err: "" }; } return { code: -2, out: Buffer.alloc(0), err: "" }; };
  const mac = await T.asPicture(PNG, "png", T.PICS_BUDGET, { run: noIM, platform: "darwin" });
  assert.equal(mac.type, "image/png"); assert.equal(mac.w, 40); assert.equal(mac.why, undefined);
  assert.deepEqual(ran.map((r) => r[0]), ["convert", "magick", "/usr/bin/sips"], "ImageMagick by both its names, then sips");
  const sipsArgs = ran[2].slice(1);
  assert.deepEqual(sipsArgs.slice(0, 3), ["-s", "format", "png"]); assert.equal(sipsArgs.includes("-Z"), false, "a picture already small enough is not resized (sips would enlarge it)");
  assert.equal(sipsArgs[sipsArgs.length - 2], "--out");
  // A GIF on a Mac without ImageMagick is turned into a PNG by sips (it did not show at all).
  ran.length = 0;
  const gif = Buffer.concat([Buffer.from("GIF89a"), Buffer.from([0x40, 0x1f, 0x20, 0x03]), Buffer.alloc(30)]); // 8000×800
  const g = await T.asPicture(gif, "gif", T.PICS_BUDGET, { run: noIM, platform: "darwin" });
  assert.equal(g.why, undefined);
  const gs = ran.find((r) => r[0] === "/usr/bin/sips");
  assert.deepEqual(gs.slice(gs.indexOf("-Z"), gs.indexOf("-Z") + 2), ["-Z", String(T.PIC_SIDES ? T.PIC_SIDES[0] : gs[gs.indexOf("-Z") + 1])], "a big one is made smaller");
  assert.match(gs[gs.length - 3], /in\.gif$/);
  // The small copy for the chat too.
  ran.length = 0;
  assert.match(await T.thumbOf(PNG, "png", { run: noIM, platform: "darwin" }), /^data:image\/jpeg;base64,/);
  assert.ok(ran.some((r) => r[0] === "/usr/bin/sips" && r.includes("jpeg") && r.includes("70")));
  // Windows: `convert` there is a disk tool, so only `magick` is tried; nothing else on board.
  ran.length = 0;
  const win = await T.asPicture(PNG, "png", T.PICS_BUDGET, { run: noIM, platform: "win32" });
  assert.equal(win.type, "image/png", "a small PNG still shows as it is");
  assert.deepEqual([...new Set(ran.map((r) => r[0]))], ["magick"]);
  // Too big to show as it is, and nothing to make it smaller: said, with how to install, on "this computer".
  const none = async () => ({ code: -2, out: Buffer.alloc(0), err: "" });
  assert.equal((await T.asPicture(PNG, "png", 10, { run: none, platform: "linux" })).why, "it is too big to show as it is, and this computer has no ImageMagick to make it smaller (install it with `apt-get install imagemagick`)");
  assert.equal((await T.asPicture(gif, "gif", T.PICS_BUDGET, { run: none, platform: "win32" })).why, "this computer has no ImageMagick to turn a GIF into a PNG (install it with `winget install ImageMagick.ImageMagick`)");
  assert.equal(T.installHint("imagemagick", "darwin"), "install it with `brew install imagemagick`");
  assert.equal(T.installHint("poppler", "darwin"), "install it with `brew install poppler`");
  assert.equal(T.installHint("poppler", "linux"), "install it with `apt-get install poppler-utils`");
  assert.match(T.installHint("poppler", "win32"), /pdftoppm` on your PATH/);
  // With ImageMagick, nothing changed: its answer is used and sips is never asked.
  ran.length = 0;
  const im = async (cmd, args) => { ran.push([cmd, ...args]); return { code: 0, out: PNG, err: "" }; };
  assert.equal((await T.asPicture(PNG, "png", T.PICS_BUDGET, { run: im, platform: "darwin" })).type, "image/png");
  assert.deepEqual(ran.map((r) => r[0]), ["convert"]);
  for (const old of ["this machine has no ImageMagick", "too big to show without ImageMagick", "this machine has no PDF reader"]) assert.equal(readFileSync(new URL("../container/coder-tools.mjs", import.meta.url), "utf8").includes(old), false, old);
});

test("LA6 a PDF on a computer without poppler: read as text all the same (pdf-nopoppler-1204), and the read says how to install poppler to see its pages", () => {
  const d = tmp("pdf"), bin = tmp("bin");
  try {
    const body = "BT /F1 18 Tf 72 720 Td (Read with nothing installed) Tj ET";
    const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>", "<< /Length " + body.length + " >>\nstream\n" + body + "\nendstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
    let pdf = "%PDF-1.4\n"; const offs = objs.map((o, i) => { const at = pdf.length; pdf += i + 1 + " 0 obj\n" + o + "\nendobj\n"; return at; });
    const xref = pdf.length;
    pdf += "xref\n0 6\n0000000000 65535 f \n" + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
    writeFileSync(join(d, "doc.pdf"), pdf, "latin1");
    // The real read tool, as Coder's runner starts it, on a PATH that has no pdfinfo.
    const req = Buffer.from(JSON.stringify({ tool: "read", args: { path: "doc.pdf" } })).toString("base64");
    const r = spawnSync(process.execPath, ["--no-warnings", new URL("../container/coder-tools.mjs", import.meta.url).pathname, req], { cwd: d, env: { ...process.env, PATH: bin, CODER_ROOT: d }, encoding: "utf8" });
    const out = r.stdout + r.stderr;
    assert.match(out, /^doc\.pdf: PDF, 1 page; read as text: this computer has no poppler to draw the pages as pictures \(install (it with `(brew install poppler|apt-get install poppler-utils)`|a poppler build that puts `pdftoppm` on your PATH) to see every page\)\n\n--- Page 1 ---\nRead with nothing installed$/);
  } finally { rmSync(d, { recursive: true, force: true }); rmSync(bin, { recursive: true, force: true }); }
});

// ── IN CHROMIUM, the desktop bridge stubbed ─────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LOCAL_ATTACH_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", SHOP = "/Users/ana/projects/shop";
const FILES = ["README.md", "package.json", "src/cart.js", "src/cart.test.js", "src/checkout/pay.js", "docs/cart design.md"];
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
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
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
// A screenshot-like picture made in the page, then pasted (or dropped) on the box as the browser hands one over.
const givePicture = (p, how, name = "cart.png") => p.evaluate(async ([how, name]) => {
  const c = document.createElement("canvas"); c.width = 640; c.height = 400; const g = c.getContext("2d");
  g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, 640, 400); g.fillStyle = "#1f1e1d"; g.font = "bold 28px sans-serif"; g.fillText("Your cart", 32, 56);
  g.fillStyle = "#fff"; g.fillRect(32, 84, 576, 64); g.fillRect(32, 160, 576, 64); g.fillStyle = "#c2410c"; g.fillRect(32, 300, 220, 56);
  g.fillStyle = "#1f1e1d"; g.font = "20px sans-serif"; g.fillText("Blue mug × 2", 52, 124); g.fillText("Shipping", 52, 200); g.fillText("Total  $41.00", 400, 270); g.fillStyle = "#fff"; g.fillText("Check out", 92, 335);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
  const dt = new DataTransfer(); dt.items.add(new File([blob], name, { type: "image/png" }));
  const box = document.querySelector("#cdIn");
  if (how === "paste") box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  else box.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [how, name]);

test("LA7 in the page: a pasted picture and an attached file go with a local message, through the desktop app; thumbnails and the file's chip show; nothing of them reaches Coder's server", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await givePicture(p, "paste");
    await p.waitForSelector(".cd-pics .cd-pic img");
    await p.setInputFiles("#cdFile", { name: "cart-spec.md", mimeType: "text/markdown", buffer: Buffer.from("# Cart\nShipping is added once.\n") });
    await p.waitForSelector(".cd-attach-list .cd-file-chip:not(.is-up)");
    assert.match(await p.textContent(".cd-attach-list"), /cart-spec\.md/);
    assert.equal(api.some((x) => x[0] === "PUT"), false, "the file is not uploaded to Coder's storage");
    await p.fill("#cdIn", "The total looks wrong. Check it against the spec.");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("added once."));
    // What the runner was handed.
    const turn = (await p.evaluate(() => window.__turns))[0];
    assert.equal(turn.text, "The total looks wrong. Check it against the spec.");
    assert.equal(turn.images.length, 1); assert.match(turn.images[0].type, /^image\/(png|jpeg)$/); assert.ok(turn.images[0].data.length > 500);
    assert.deepEqual(turn.localFiles.map((f) => [f.name, f.size, Buffer.from(f.data, "base64").toString()]), [["cart-spec.md", 31, "# Cart\nShipping is added once.\n"]]);
    // The chat: the small copy over the message, the file's chip (not a download button: nothing is kept on the server).
    assert.equal(await p.locator(".cd-user .cd-thumbs img").count(), 1);
    assert.match(await p.getAttribute(".cd-user .cd-thumbs img", "src"), /^data:image\//);
    assert.match(await p.textContent(".cd-user .cd-user-files span.cd-file-chip"), /cart-spec\.md/);
    assert.equal(await p.locator(".cd-user .cd-user-files [data-file-get]").count(), 0);
    // The box is empty again.
    assert.equal(await p.locator(".cd-pics, .cd-attach-list").count(), 0);
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "attach1.png") });
    // Saved on Coder's server: the steps and the conversation, never a picture's bytes.
    await p.waitForFunction(() => true); await new Promise((r) => setTimeout(r, 400));
    // (2026-12-13: the message is saved at once with the turn's first steps; the conversation with the turn's last save.)
    const saved = api.filter((x) => x[1].endsWith("/local-save")).map((x) => x[2]);
    assert.equal(saved.filter((x) => !JSON.parse(x).partial).length, 1);
    assert.equal(saved.some((x) => /data:image/.test(x)), false, "no picture in what is saved");
    const sv = { events: saved.flatMap((x) => JSON.parse(x).events || []), messages: JSON.parse(saved.find((x) => !JSON.parse(x).partial)).messages };
    assert.equal(sv.events.filter((e) => e.type === "user").length, 1, "the message is saved once");
    assert.deepEqual(sv.events.find((e) => e.type === "user").files, [{ id: "", name: "cart-spec.md", size: 31 }]);
    assert.equal(sv.events.find((e) => e.type === "user").images, 1);
    assert.match(sv.messages[0].content, /\[No longer attached: read the file again to see it\.\]$/); assert.equal(sv.messages[0].images, undefined);
    assert.equal(api.some((x) => /\/files/.test(x[1])), false, "no file request to Coder's server");
    // A dropped picture alone is a message too ("(see the picture)"), and a picture while Coder works waits.
    await givePicture(p, "drop", "again.png");
    await p.waitForSelector(".cd-pics .cd-pic img");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__turns.length === 2);
    const two = (await p.evaluate(() => window.__turns))[1];
    assert.equal(two.text, "(see the picture)"); assert.equal(two.images.length, 1); assert.equal(two.localFiles, undefined);
    // A turn that could not start gives the picture back to the box.
    await p.waitForFunction(() => !document.querySelector(".cd-stop:not([hidden])") || true); await new Promise((r) => setTimeout(r, 900));
    await p.evaluate(() => { window.__failTurn = true; });
    await givePicture(p, "paste", "third.png");
    await p.waitForSelector(".cd-pics .cd-pic img");
    await p.fill("#cdIn", "and this one"); await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("the disk is full"));
    assert.equal(await p.locator(".cd-pics .cd-pic img").count(), 1, "back in the box");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LA8 in the page: @ lists the folder's files from the runner, never from Coder's server; picking one writes it in; an app whose runner is older shows no list and no error", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, api } = await site(browser);
    await p.click("#cdIn"); await p.keyboard.type("Why does @cart");
    await p.waitForSelector(".cd-mention .cd-mention-i[data-file]");
    const shown = await p.$$eval(".cd-mention .cd-mention-i[data-file]", (els) => els.map((e) => e.dataset.file));
    assert.deepEqual(shown.slice(0, 3), ["src/cart.js", "src/cart.test.js", "docs/cart design.md"]);
    assert.ok((await p.evaluate(() => window.__calls)).some((c) => c[0] === "GET" && /^\/state\?files=1&project=local-shop1$/.test(c[1])), "asked of the runner, by a path every installed app passes on");
    assert.equal(api.some((x) => /\/projects\/local-shop1\/files/.test(x[1])), false, "not asked of Coder's server");
    if (SHOTS) await p.screenshot({ path: path.join(SHOTS, "attach2.png") });
    await p.keyboard.press("Enter");
    assert.match(await p.inputValue("#cdIn"), /^Why does @src\/cart\.js /);
    assert.deepEqual(errors, []);
    await p.close();
    // An older runner (the app has not fetched the new agent code yet): no list, nothing breaks.
    const old = await site(browser);
    await old.p.evaluate(() => { window.__oldRunner = true; });
    await old.p.click("#cdIn"); await old.p.keyboard.type("see @cart");
    await new Promise((r) => setTimeout(r, 700));
    assert.equal(await old.p.locator(".cd-mention .cd-mention-i[data-file]").count(), 0);
    assert.equal(await old.p.locator(".cd-error, .cd-err").count(), 0);
    assert.deepEqual(old.errors, []);
  } finally { await browser.close(); }
});

test("LA9 the page's words: no \"Not available in a local chat yet\" for a file, and nothing of the reference app's name", () => {
  assert.match(PAGE, /A LOCAL CHAT'S @ LIST is its folder's files, from its runner/);
  assert.match(PAGE, /the file never goes to Coder's storage/);
  const mine = PAGE.split("\n").filter((l) => /2026-12-04/.test(l) && /(LOCAL CHAT|local chat|DROPPED)/.test(l)).join("\n");
  assert.equal(/claude|anthropic/i.test(mine), false);
});
