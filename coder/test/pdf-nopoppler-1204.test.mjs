// A PDF READ WITH NOTHING INSTALLED (owner, 2026-12-04: "what about this?", on Coder's read needing poppler for every PDF).
// The reference app's Read (https://code.claude.com/docs/en/tools-reference): "reads short .pdf files whole. For PDFs longer
// than 10 pages, it reads in ranges with a pages parameter, such as "1-5", up to 20 pages at a time. Page-range reads render
// pages with pdftoppm from poppler-utils … Without it, a page-range read fails with `pdftoppm is not installed`."
// Coder's model takes text and pictures only, so without poppler Coder's read gives each page's TEXT (pdf.js, kept as plain
// files in container/vendor/pdfjs: it travels with the agent's code over the air), names the pages with little or no text,
// and shows the picture stored on such a page (a scan). Same rules: pages past 10 pages, at most 20 at a time.
// Every read here runs the real read tool on a PATH with nothing on it (no pdfinfo, pdftotext, pdftoppm, no ImageMagick).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import zlib from "node:zlib";
import * as T from "../container/coder-tools.mjs";
import * as P from "../container/coder-pdf.mjs";
import * as RUN from "../container/coder-local.mjs";
import { makeBundle } from "../make-agent-bundle.mjs";

const require = createRequire(import.meta.url);
const { makeAgentOta } = require("../desktop/agent-ota.js");
const CONTAINER = new URL("../container/", import.meta.url).pathname;
const tmp = (n) => mkdtempSync(join(tmpdir(), "pdf1204-" + n + "-"));
const NOBIN = tmp("nobin");

// ── REAL SMALL PDFs, made here: a page is its text (lines), null (only a drawing), or { image: [w, h] } (only a stored
// picture, as a scan is). With `password`, encrypted the standard way (RC4, 40 bits): "" opens for anyone.
const PAD = Buffer.from("28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A", "hex");
const rc4 = (key, data) => { const s = Array.from({ length: 256 }, (_, i) => i); let j = 0; for (let i = 0; i < 256; i++) { j = (j + s[i] + key[i % key.length]) & 255; [s[i], s[j]] = [s[j], s[i]]; } const out = Buffer.alloc(data.length); let a = 0; j = 0; for (let k = 0; k < data.length; k++) { a = (a + 1) & 255; j = (j + s[a]) & 255; [s[a], s[j]] = [s[j], s[a]]; out[k] = data[k] ^ s[(s[a] + s[j]) & 255]; } return out; };
const md5 = (...b) => createHash("md5").update(Buffer.concat(b)).digest();
function makePdf(pages, { password = null } = {}) {
  const objs = [], L = (s) => Buffer.from(s, "latin1");
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [" + pages.map((_, i) => 4 + i * 3 + " 0 R").join(" ") + "] /Count " + pages.length + " >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((t, i) => {
    const page = 4 + i * 3; let content, res = "/Font << /F1 3 0 R >>";
    objs[page + 2] = "null";
    if (t && t.image) {
      const [w, h] = t.image, raw = Buffer.alloc(w * h * 3);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 3; raw[o] = (x * 255 / w) | 0; raw[o + 1] = (y * 255 / h) | 0; raw[o + 2] = t.noise ? (x * 7919 + y * 104729 + x * y) & 255 : 120; }
      objs[page + 2] = { dict: "/Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode", data: zlib.deflateSync(raw) };
      content = "q 612 0 0 792 0 0 cm /Im1 Do Q"; res += " /XObject << /Im1 " + (page + 2) + " 0 R >>";
    } else content = t ? t.split("\n").map((line, k) => "BT /F1 18 Tf 72 " + (720 - 24 * k) + " Td (" + line + ") Tj ET").join("\n") : "0.2 0.4 0.8 rg 100 400 300 200 re f";
    objs[page] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << " + res + " >> /Contents " + (page + 1) + " 0 R >>";
    objs[page + 1] = { dict: "", data: L(content) };
  });
  const id = Buffer.from("0123456789abcdef0123456789abcdef", "hex");
  let key = null, enc = 0;
  if (password != null) {
    const pw = Buffer.concat([L(password), PAD]).subarray(0, 32), perms = Buffer.alloc(4); perms.writeInt32LE(-4);
    const O = rc4(md5(pw).subarray(0, 5), pw);
    key = md5(pw, O, perms, id).subarray(0, 5);
    enc = objs.length;
    objs[enc] = "<< /Filter /Standard /V 1 /R 2 /O <" + O.toString("hex") + "> /U <" + rc4(key, PAD).toString("hex") + "> /P -4 >>";
  }
  const parts = [L("%PDF-1.4\n")]; let len = parts[0].length; const offs = [];
  const put = (b) => { parts.push(b); len += b.length; };
  for (let n = 1; n < objs.length; n++) {
    offs[n] = len; const o = objs[n];
    if (typeof o === "string") { put(L(n + " 0 obj\n" + o + "\nendobj\n")); continue; }
    const data = key ? rc4(md5(key, Buffer.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, 0, 0])).subarray(0, 10), o.data) : o.data;
    put(L(n + " 0 obj\n<< " + o.dict + " /Length " + data.length + " >>\nstream\n")); put(data); put(L("\nendstream\nendobj\n"));
  }
  const xref = len;
  put(L("xref\n0 " + objs.length + "\n0000000000 65535 f \n" + offs.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")));
  put(L("trailer\n<< /Size " + objs.length + " /Root 1 0 R" + (enc ? " /Encrypt " + enc + " 0 R" : "") + " /ID [<" + id.toString("hex") + "> <" + id.toString("hex") + ">] >>\nstartxref\n" + xref + "\n%%EOF\n"));
  return Buffer.concat(parts);
}

/** The real read tool, as Coder's runner starts it, on a PATH with nothing on it: { code, text, pictures, thumbs }. */
function read(dir, args, { tools = join(CONTAINER, "coder-tools.mjs"), env = {} } = {}) {
  const r = spawnSync(process.execPath, ["--no-warnings", tools, Buffer.from(JSON.stringify({ tool: "read", args })).toString("base64")], { cwd: dir, env: { ...process.env, PATH: NOBIN, CODER_ROOT: dir, ...env }, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const out = String(r.stdout || "") + (r.status === 0 ? "" : String(r.stderr || ""));
  if (!out.startsWith(T.PICS_MARK)) return { code: r.status, text: out, pictures: [] };
  const j = JSON.parse(out.slice(T.PICS_MARK.length));
  return { code: r.status, text: j.text, pictures: j.pictures, thumbs: j.thumbs };
}
const HINT = T.installHint("poppler");
const HEAD = (name, n, pages = "") => name + ": PDF, " + n + " page" + (n === 1 ? "" : "s") + pages + "; read as text: this computer has no poppler to draw the pages as pictures (" + HINT + " to see every page)";

test("PN1 a PDF reads with nothing installed: each page's text; a page that is only a stored picture (a scan) is shown as that picture; a page that is only drawn is named, with how to get poppler", () => {
  const d = tmp("doc");
  try {
    writeFileSync(join(d, "doc.pdf"), makePdf(["Hello from page one\nand its second line", null, { image: [200, 260] }, "The fourth page has words too"]));
    const r = read(d, { path: "doc.pdf" });
    assert.equal(r.code, 0, r.text);
    assert.equal(r.text, HEAD("doc.pdf", 4) + ". Little or no text, so likely scanned or drawn: pages 2, 3. The picture named below is shown to you after these results, in order\n\n" +
      "--- Page 1 ---\nHello from page one\nand its second line\n\n--- Page 2 (no text; not shown as a picture) ---\n\n--- Page 3 (picture 1: the picture stored on this page; no text) ---\n\n--- Page 4 ---\nThe fourth page has words too");
    assert.equal(r.pictures.length, 1); assert.equal(r.pictures[0].type, "image/png");
    const png = Buffer.from(r.pictures[0].data, "base64");
    assert.deepEqual(T.picSize(png), { w: 200, h: 260 });
    // The picture's own pixels: the corner the test drew (red rises to the right, green downwards, blue 120).
    const px = pixels(png);
    assert.deepEqual([...px.subarray(0, 3)], [0, 0, 120]); assert.deepEqual([...px.subarray((259 * 200 + 199) * 3, (259 * 200 + 199) * 3 + 3)], [253, 254, 120]);
    assert.equal(/Claude|Anthropic/i.test(r.text), false);
    // Only text: no pictures, nothing said about scans.
    writeFileSync(join(d, "words.pdf"), makePdf(["Just some words on a page"]));
    assert.deepEqual(read(d, { path: "words.pdf" }), { code: 0, text: HEAD("words.pdf", 1) + "\n\n--- Page 1 ---\nJust some words on a page", pictures: [] });
  } finally { rmSync(d, { recursive: true, force: true }); }
});
/** A PNG's RGB pixels (8 bits, no filter on any row: what coder-pdf.mjs writes). */
function pixels(png) {
  const { w, h } = T.picSize(png); let idat = Buffer.alloc(0);
  for (let i = 8; i < png.length; ) { const len = png.readUInt32BE(i), type = png.toString("latin1", i + 4, i + 8); if (type === "IDAT") idat = Buffer.concat([idat, png.subarray(i + 8, i + 8 + len)]); i += 12 + len; }
  const raw = zlib.inflateSync(idat), out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) { assert.equal(raw[y * (w * 3 + 1)], 0); raw.copy(out, y * w * 3, y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1)); }
  return out;
}

test("PN2 the same rules as with poppler (the reference app's): past 10 pages `pages` is needed, at most 20 at a time, one page or one range, within the PDF", () => {
  const d = tmp("long");
  try {
    writeFileSync(join(d, "ten.pdf"), makePdf(Array.from({ length: 10 }, (_, i) => "Ten pages, this is page " + (i + 1))));
    const ten = read(d, { path: "ten.pdf" });
    assert.equal(ten.code, 0, ten.text); assert.equal((ten.text.match(/^--- Page \d+ ---$/gm) || []).length, 10, "ten pages read whole");
    writeFileSync(join(d, "long.pdf"), makePdf(Array.from({ length: 25 }, (_, i) => "Long page number " + (i + 1))));
    assert.equal(read(d, { path: "long.pdf" }).text, 'error: long.pdf has 25 pages: give pages, e.g. "1-5" (at most 20 at a time)');
    assert.equal(read(d, { path: "long.pdf", pages: "24-25" }).text, HEAD("long.pdf", 25, ", pages 24-25") + "\n\n--- Page 24 ---\nLong page number 24\n\n--- Page 25 ---\nLong page number 25");
    assert.equal(read(d, { path: "long.pdf", pages: "3" }).text, HEAD("long.pdf", 25, ", pages 3-3") + "\n\n--- Page 3 ---\nLong page number 3");
    const twenty = read(d, { path: "long.pdf", pages: "1-20" });
    assert.equal((twenty.text.match(/^--- Page \d+ ---$/gm) || []).length, 20); assert.match(twenty.text, /--- Page 20 ---\nLong page number 20$/);
    assert.equal(read(d, { path: "long.pdf", pages: "2-22" }).text, 'error: Page range "2-22" exceeds maximum of 20 pages per request. Please use a smaller range.');
    assert.equal(read(d, { path: "long.pdf", pages: "26" }).text, 'error: pages must be one page or a range like "1-5", within the PDF\'s 25 pages');
    assert.equal(read(d, { path: "long.pdf", pages: "20-30" }).text, 'error: pages must be one page or a range like "1-5", within the PDF\'s 25 pages');
    for (const bad of ["0", "5-3", "one", "1-2-3"]) assert.match(read(d, { path: "long.pdf", pages: bad }).text, /^error: Invalid pages parameter: /, bad);
    // The size limit is the read's own, as before.
    assert.equal(T.READ_MAX_BYTES, 20 * 1024 * 1024); assert.equal(T.PDF_PAGES_MAX, 20); assert.equal(T.PDF_PAGES_FREE, 10);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("PN3 a PDF that cannot be read says why: one locked with a password, one that is not a PDF, an empty file; one encrypted with no password to open it reads", () => {
  const d = tmp("bad");
  try {
    writeFileSync(join(d, "locked.pdf"), makePdf(["Secret words that stay secret"], { password: "pw" }));
    assert.equal(read(d, { path: "locked.pdf" }).text, "error: locked.pdf is password protected; it cannot be read without its password");
    writeFileSync(join(d, "open.pdf"), makePdf(["Encrypted, yet open to read"], { password: "" }));
    assert.equal(read(d, { path: "open.pdf" }).text, HEAD("open.pdf", 1) + "\n\n--- Page 1 ---\nEncrypted, yet open to read");
    writeFileSync(join(d, "fake.pdf"), "not a pdf");
    assert.match(read(d, { path: "fake.pdf" }).text, /^error: fake\.pdf is not a valid PDF; it could not be opened \(.+\)$/);
    writeFileSync(join(d, "cut.pdf"), makePdf(["Cut short"]).subarray(0, 60));
    assert.match(read(d, { path: "cut.pdf" }).text, /^error: cut\.pdf is not a valid PDF; it could not be opened/);
    writeFileSync(join(d, "empty.pdf"), "");
    assert.match(read(d, { path: "empty.pdf" }).text, /^error: empty\.pdf (is not a valid PDF|could not be read)/);
    assert.match(read(d, { path: "none.pdf" }).text, /^error: /);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("PN4 a big scan is made smaller in plain JavaScript until it fits the read's room, and many scanned pages share that room; the picture kinds pdf.js gives become RGB", () => {
  const d = tmp("scan");
  try {
    // 2000×2600 of noise: far over one picture's room as it is.
    writeFileSync(join(d, "scan.pdf"), makePdf([{ image: [2000, 2600], noise: true }]));
    const r = read(d, { path: "scan.pdf" });
    assert.equal(r.code, 0, r.text.slice(0, 300));
    assert.match(r.text, /--- Page 1 \(picture 1: the picture stored on this page; no text\) ---$/);
    const s = T.picSize(Buffer.from(r.pictures[0].data, "base64"));
    assert.ok(P.PDF_PIC_SIDES.includes(s.h) && s.h < 2600 && Math.abs(s.w / s.h - 2000 / 2600) < 0.01, JSON.stringify(s));
    assert.ok(r.pictures[0].data.length <= T.PIC_ONE_MAX);
    // Six scanned pages in one read: every one shown, all within the read's room.
    writeFileSync(join(d, "six.pdf"), makePdf(Array.from({ length: 6 }, () => ({ image: [600, 800], noise: true }))));
    const six = read(d, { path: "six.pdf" });
    assert.equal(six.pictures.length, 6); assert.ok(six.pictures.reduce((n, p) => n + p.data.length, 0) <= T.PICS_BUDGET);
    assert.match(six.text, /Little or no text, so likely scanned or drawn: pages 1, 2, 3, 4, 5, 6\. The pictures named below are shown to you after these results, in order/);
  } finally { rmSync(d, { recursive: true, force: true }); }
  // The kinds: 1 bit a pixel (1 is white), RGB, RGBA (see-through on white).
  assert.deepEqual([...P.rgbOf({ kind: 1, width: 9, height: 1, data: new Uint8Array([0b10000000, 0b10000000]) }).subarray(0, 6)], [255, 255, 255, 0, 0, 0]);
  assert.deepEqual([...P.rgbOf({ kind: 1, width: 9, height: 1, data: new Uint8Array([0b10000000, 0b10000000]) }).subarray(24, 27)], [255, 255, 255]);
  assert.deepEqual([...P.rgbOf({ kind: 3, width: 2, height: 1, data: new Uint8Array([10, 20, 30, 255, 10, 20, 30, 0]) })], [10, 20, 30, 255, 255, 255]);
  assert.equal(P.rgbOf({ kind: 9, width: 1, height: 1, data: new Uint8Array(3) }), null);
  const half = P.shrinkRgb(new Uint8Array([0, 0, 0, 100, 100, 100, 200, 200, 200, 100, 100, 100]), 2, 2, 1);
  assert.deepEqual([half.w, half.h, ...half.rgb], [1, 1, 100, 100, 100]);
  assert.equal(P.pngWithin({ kind: 2, width: 8, height: 8, data: new Uint8Array(192) }, 1e6), null, "one too small to be a page's picture is left");
  assert.equal(P.pngWithin({ kind: 2, width: 64, height: 64, data: new Uint8Array(64 * 64 * 3) }, 10), null, "one that fits at no size is left");
});

test("PN5 the PDF reader travels with the agent's code over the air: in the bundle with its licence, far under the limit, and it reads a PDF from where the app unpacks it, a folder with a space in its name", async () => {
  const { gz, manifest } = makeBundle(CONTAINER, "pdf1204");
  const files = JSON.parse(zlib.gunzipSync(gz).toString("utf8")).files;
  for (const f of ["coder-pdf.mjs", "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs", "vendor/pdfjs/LICENSE", "vendor/pdfjs/README.md", "vendor/pdfjs/cmaps/LICENSE", "vendor/pdfjs/cmaps/UniJIS-UTF16-H.bcmap"]) assert.equal(typeof files[f], "string", f);
  assert.match(Buffer.from(files["vendor/pdfjs/LICENSE"], "base64").toString("utf8"), /Apache License\s+Version 2\.0/);
  assert.equal(Object.keys(files).some((f) => f.includes("node_modules")), false);
  assert.ok(manifest.size < 6 * 1024 * 1024, "the bundle is " + manifest.size + " bytes; the app takes up to 30 MB");
  // The app's own download and unpacking, into "Go Farther/agent".
  const home = tmp("home"), dir = join(home, "Go Farther", "agent");
  try {
    const fetchFn = async (url) => ({ ok: true, status: 200, arrayBuffer: async () => (url.includes("manifest.json") ? Buffer.from(JSON.stringify(manifest)) : gz) });
    const o = makeAgentOta({ publicKey: "", dir, bundled: join(home, "packed.mjs"), server: "https://x.dev", fetchFn });
    assert.deepEqual(await o.check(), { updated: true, version: "pdf1204" });
    const tools = join(dir, "pdf1204", "coder-tools.mjs");
    assert.ok(tools.includes(" ") && existsSync(tools));
    const proj = join(home, "My Project"); mkdirSync(proj);
    writeFileSync(join(proj, "my doc.pdf"), makePdf(["Read from a folder with a space", { image: [120, 90] }]));
    // The unpacked read tool itself, from that folder, on a PATH with nothing on it. (Called as a function. Its path goes in
    // a variable, not as the first argument: since the same day's fix the tools see when they are the started script, also
    // from a path with a space (isMain), and would then run as a command and stop.)
    const code = "import { pathToFileURL } from 'node:url'; const M = await import(pathToFileURL(process.env.PN5_TOOLS).href); const r = await M.toolRead({ path: 'my doc.pdf' }); process.stdout.write(r, () => process.exit(0));";
    const run = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", code], { cwd: proj, env: { ...process.env, PATH: NOBIN, CODER_ROOT: proj, PN5_TOOLS: tools }, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    assert.equal(run.status, 0, run.stderr);
    assert.ok(run.stdout.startsWith(T.PICS_MARK), run.stdout.slice(0, 300) + run.stderr.slice(0, 300));
    const r = JSON.parse(run.stdout.slice(T.PICS_MARK.length));
    assert.match(r.text, /^my doc\.pdf: PDF, 2 pages; read as text: .*\n\n--- Page 1 ---\nRead from a folder with a space\n\n--- Page 2 \(picture 1: the picture stored on this page; no text\) ---$/s);
    assert.deepEqual(T.picSize(Buffer.from(r.pictures[0].data, "base64")), { w: 120, h: 90 });
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("PN6 the PDF is opened in a process of its own that gets none of the agent's variables, and is stopped when it takes too long", async () => {
  const d = tmp("own");
  try {
    writeFileSync(join(d, "a.pdf"), makePdf(["Opened in its own process"]));
    const got = await P.pdfPages({ file: join(d, "a.pdf") });
    assert.deepEqual(got, { ok: true, total: 1, pages: [{ n: 1, text: "Opened in its own process", pic: "", rotate: 0 }] });
    // A stand-in for node that prints what it was given: only how to run, and where temporary files go.
    const fake = join(d, "fake-node.mjs");
    writeFileSync(fake, "#!" + process.execPath + "\nprocess.stdout.write(JSON.stringify({ ok: true, total: 0, pages: null, env: Object.keys(process.env).sort(), cwd: process.cwd() }));\n", { mode: 0o755 });
    process.env.XAI_API_KEY = "test-not-a-key"; process.env.CODER_CONTROL_KEY = "test-not-a-key";
    let seen;
    try { seen = await P.pdfPages({ file: join(d, "a.pdf"), node: fake }); } finally { delete process.env.XAI_API_KEY; delete process.env.CODER_CONTROL_KEY; }
    assert.equal(seen.env.includes("XAI_API_KEY") || seen.env.includes("CODER_CONTROL_KEY") || seen.env.includes("HOME"), false, seen.env.join(" "));
    assert.ok(seen.env.includes("ELECTRON_RUN_AS_NODE"), "Electron's own Node is told to run as node");
    assert.notEqual(seen.cwd, d);
    const slow = join(d, "slow-node.mjs");
    writeFileSync(slow, "#!" + process.execPath + "\nsetTimeout(() => {}, 60000);\n", { mode: 0o755 });
    assert.deepEqual(await P.pdfPages({ file: join(d, "a.pdf"), node: slow, timeoutMs: 300 }), { ok: false, why: "slow", detail: "" });
    assert.equal((await P.pdfPages({ file: join(d, "a.pdf"), node: join(d, "no-such-node") })).ok, false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("PN7 on a Mac without poppler, page 1 is also tried with the system's own sips (it draws a PDF's first page only); a stand-in sips here, NOT a real Mac", async () => {
  const d = tmp("mac");
  try {
    writeFileSync(join(d, "a.pdf"), makePdf(["A page a Mac can draw"]));
    const drawn = P.pngOfRgb(new Uint8Array(100 * 80 * 3).fill(200), 100, 80), ran = [];
    const run = async (cmd, args) => {
      ran.push([cmd, ...args]);
      if (cmd !== "/usr/bin/sips") return { code: -2, out: Buffer.alloc(0), err: "" };
      const src = args[args.indexOf("--out") - 1];
      if (src.endsWith(".pdf")) assert.ok(readFileSync(src).equals(readFileSync(join(d, "a.pdf"))), "sips is given the PDF itself");
      writeFileSync(args[args.indexOf("--out") + 1], drawn);
      return { code: 0, out: Buffer.alloc(0), err: "" };
    };
    const p = await T.pdfFirstPageMac(join(d, "a.pdf"), T.PIC_ONE_MAX, { run, platform: "darwin" });
    assert.equal(p.type, "image/png"); assert.deepEqual([p.w, p.h], [100, 80]);
    const first = ran.find((r) => r[0] === "/usr/bin/sips");
    assert.deepEqual(first.slice(1, 6), ["-s", "format", "png", "-Z", "1400"]); assert.match(first[6], /in\.pdf$/);
    // Not a Mac: never tried. A Mac whose sips fails, or gives something that is no picture: nothing, and the read goes on.
    assert.equal(await T.pdfFirstPageMac(join(d, "a.pdf"), T.PIC_ONE_MAX, { run, platform: "linux" }), null);
    assert.equal(await T.pdfFirstPageMac(join(d, "a.pdf"), T.PIC_ONE_MAX, { run: async () => ({ code: 1, out: Buffer.alloc(0), err: "no" }), platform: "darwin" }), null);
    assert.equal(await T.pdfFirstPageMac(join(d, "a.pdf"), T.PIC_ONE_MAX, { run: async (c, a) => { writeFileSync(a[a.indexOf("--out") + 1], "junk"); return { code: 0, out: Buffer.alloc(0), err: "" }; }, platform: "darwin" }), null);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("PN8 with poppler on the computer nothing changed: its pages are drawn as before, and Coder's own reader is not used", { skip: spawnSync("sh", ["-c", "command -v pdfinfo && command -v pdftotext && command -v pdftoppm && command -v convert"], { stdio: "ignore" }).status !== 0 && "poppler or ImageMagick is not installed here" }, () => {
  const d = tmp("pop");
  try {
    writeFileSync(join(d, "doc.pdf"), makePdf(["With poppler, as before"]));
    const r = read(d, { path: "doc.pdf" }, { env: { PATH: process.env.PATH } });
    assert.equal(r.text, "doc.pdf: PDF, 1 page; each page is also shown to you as a picture after these results, in order\n\n--- Page 1 (picture 1) ---\nWith poppler, as before");
    assert.equal(r.pictures.length, 1);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ── A PDF ATTACHED IN A LOCAL CHAT (saved outside the project folder: local-attach-1204) reads the same way ──────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
test("PN9 a PDF attached in a local chat is read the same way, by the path Coder is told, on a computer without poppler; its scanned page reaches the model as a picture", async () => {
  const d = tmp("proj"), roots = [tmp("mem"), tmp("git"), tmp("bg")];
  execFileSync("git", ["init", "-q"], { cwd: d });
  const seen = []; let n = 0;
  const send = async (req) => {
    const t = JSON.stringify(req);
    if (/safety checker of Coder's auto mode/.test(t)) return say('{"decision":"allow"}');
    seen.push(req); n++;
    if (n === 1) { const m = /outside the project folder: ([^,]*?plan\.pdf) \(/.exec(t); return callTool("read", { path: m ? JSON.parse('"' + m[1] + '"') : "nope" }); }
    return say("The plan says: ship it.");
  };
  // (A PATH without poppler, with the system's own tools: the runner's git and shell are still found.)
  const bin = tmp("bin");
  for (const tool of ["git", "sh", "bash", "env", "node"]) { const w = spawnSync("sh", ["-c", "command -v " + tool], { encoding: "utf8" }).stdout.trim(); if (w) writeFileSync(join(bin, tool), "#!/bin/sh\nexec " + JSON.stringify(w) + ' "$@"\n', { mode: 0o755 }); }
  const before = process.env.PATH; process.env.PATH = bin;
  const r = await RUN.makeLocalRunner({ folder: d, send, memRoot: roots[0], gitRoot: roots[1], bgRoot: roots[2], env: { ...process.env, PATH: bin, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  try {
    const pdf = makePdf(["The plan: ship it on Friday", { image: [160, 120] }]);
    const t = await r.call("POST", "/turn", { project: "local-pn9", messages: [], mode: "default", rules: { allow: [] }, text: "read my plan", localFiles: [{ name: "plan.pdf", size: pdf.length, data: pdf.toString("base64") }] });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    let st = null; const evs = [];
    for (let i = 0; i < 800 && !(st && st.result); i++) { st = (await r.call("GET", "/state?project=local-pn9&since=" + evs.length)).body; evs.push(...(st.events || [])); await new Promise((ok) => setTimeout(ok, 25)); }
    const res = evs.find((e) => e.type === "result");
    assert.ok(res, JSON.stringify(evs.map((e) => e.type)));
    assert.equal(res.code, 0, res.output);
    assert.match(res.output, /plan\.pdf: PDF, 2 pages; read as text: this computer has no poppler/); assert.match(res.output, /--- Page 1 ---\nThe plan: ship it on Friday/);
    assert.equal(evs.some((e) => e.type === "perm" || e.type === "ask"), false, "no permission card");
    // The second request to the model carries the scanned page as a picture.
    assert.ok(JSON.stringify(seen[1].messages).includes("data:image/png;base64,"), "page 2's picture reached the model");
    assert.deepEqual(readdirSync(d).sort(), [".git"], "nothing written in the project");
  } finally { process.env.PATH = before; await r.close(); for (const x of [d, bin, ...roots]) rmSync(x, { recursive: true, force: true }); }
});

test("PN10 the old refusal is gone, and what Coder says names no other product", () => {
  const src = readFileSync(join(CONTAINER, "coder-tools.mjs"), "utf8") + readFileSync(join(CONTAINER, "coder-pdf.mjs"), "utf8");
  assert.equal(src.includes("this computer has no PDF reader"), false);
  for (const m of src.matchAll(/fail\(([^\n]*)/g)) if (/pdf|PDF/.test(m[1])) assert.equal(/Claude|Anthropic/.test(m[1]), false, m[1].slice(0, 80));
  rmSync(NOBIN, { recursive: true, force: true });
});
