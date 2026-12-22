// READ, WRITE AND EDIT AT THEIR FULL PARAMETERS AND LIMITS (2026-12-22): the scenarios files-ai-live.mjs runs beside grep's,
// glob's and notebook_edit's, on Linux, a real Mac and real Windows (suite files-dry). Results: docs/tool-by-tool.md, sections
// 1 to 3, "Full pass". Every check is read from the tool's answer, the cards shown, and the bytes on disk.
//
// A scenario may also have, beyond the ones in files-ai-live.mjs: `rules` { allow, ask, deny } (the person's own rules),
// `helper` (a scripted helper's calls, made in the chat a call to `agent` starts), and `answer` as a function of the card.
import { readFileSync, writeFileSync, existsSync, statSync, chmodSync, mkdirSync, appendFileSync, truncateSync } from "node:fs";
import { join, dirname } from "node:path";
import { spawnSync } from "node:child_process";
import { deflateSync, crc32 as zcrc } from "node:zlib";
import { textPdf } from "./fixtures/text-pdf.mjs";

/** A small PNG, w by h, one colour. */
export function png(w, h, rgb = [200, 40, 40]) {
  const crc = (b) => { if (typeof zcrc === "function") return zcrc(b) >>> 0; let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; };
  const chunk = (t, d) => { const head = Buffer.alloc(4), tail = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t, "latin1"), d]); head.writeUInt32BE(d.length); tail.writeUInt32BE(crc(td)); return Buffer.concat([head, td, tail]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: w }, () => Buffer.from(rgb)))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: h }, () => row)))), chunk("IEND", Buffer.alloc(0))]);
}
const u16 = (s, { bom = true, be = false } = {}) => { const b = Buffer.from((bom ? "\ufeff" : "") + s, "utf16le"); return be ? b.swap16() : b; };
const row = (n, t) => String(n).padStart(6) + "\t" + t;
const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function rweScenarios({ put, link, has, lacks, all, failed, ran, outOf, rel, WIN, MAC }) {
  const ok = (x) => [ran(x), outOf(x).slice(0, 160)];
  const is = (t) => (x) => [!!x && outOf(x) === t, outOf(x).slice(0, 200)];
  const noCard = (x) => [!!x && !x.cards.length, (x && x.cards[0]) || "no card"];
  const card = (re) => (x) => [!!x && x.cards.length === 1 && (!re || re.test(x.cards[0])), x ? x.cards.length + " card(s): " + (x.cards[0] || outOf(x).slice(0, 120)) : ""];
  const notRun = (x) => [!!x && !ran(x), outOf(x).slice(0, 160)];
  /** The file's exact bytes after the call. */
  // (Read as the check runs, at the end: so each file is changed by one check only, or the check is its last.)
  const bytes = (name, want) => (x, c) => { const f = typeof name === "function" ? name(c) : c.p(name); const b = existsSync(f) ? readFileSync(f) : null; const w = want === null ? null : Buffer.isBuffer(want) ? want : Buffer.from(want); return [w === null ? b === null : !!b && b.equals(w), b ? JSON.stringify(b.subarray(0, 120).toString("latin1")) : "no file"]; };
  const rd = (p, name = "read first", exp = ok, more = {}) => ["read", { path: p, ...more }, name, exp];
  const ed = (p, o, n, name, exp, more = {}) => ["edit", { path: p, old_string: o, new_string: n, ...more }, name, exp];
  const wr = (p, content, name, exp, more = {}) => ["write", { path: p, content, ...more }, name, exp];
  const bad = (re) => all(notRun, has(new RegExp("InputValidationError: " + re)));
  const UPD = /has been updated successfully\./, NEW = /^File created successfully at: /, UNREAD = /has not been read yet\. Read it first before writing to it/, CHANGED = /File has been modified since read, either by the user or by a linter\. Read it again before attempting to write it\./;
  const NB = (cells, extra = {}) => JSON.stringify({ cells, metadata: {}, nbformat: 4, nbformat_minor: 5, ...extra }, null, 1) + "\n";
  const cell = (id, source, outputs = []) => ({ cell_type: "code", id, metadata: {}, execution_count: null, outputs, source });
  const S = [];
  const add = (s) => S.push({ rwe: true, mode: "auto", ...s });

  // ── READ ──
  add({
    id: "read-lines", what: "read: offset and limit at every edge, numbers sent as text, no final newline, empty and blank files, the same file read again, stray and wrong inputs",
    setup: (c) => {
      put(c.p("ten.txt"), Array.from({ length: 10 }, (_, k) => "l" + (k + 1)).join("\n") + "\n");
      put(c.p("nonl.txt"), "a\nb"); put(c.p("empty.txt"), ""); put(c.p("blank.txt"), "\n\n"); put(c.p("ff.txt"), "a\u2028b\u2029c\rd\u0085e\nsecond\n");
    },
    calls: (c) => {
      const T = "ten.txt", TEN = Array.from({ length: 10 }, (_, k) => row(k + 1, "l" + (k + 1))).join("\n");
      return [
        rd(T, "whole: every line numbered", is(TEN)),
        rd(T, "read again unchanged: the content again, no stub", is(TEN)),
        rd(c.p(T), "by its full path", is(TEN)),
        rd("  " + T + " ", "white space around the path is dropped", is(TEN)),
        rd(T, "offset 3, limit 2", has(new RegExp("^" + esc(row(3, "l3") + "\n" + row(4, "l4")) + "\\n\\[lines 3-4 of 10; read more with offset 5 ")), { offset: 3, limit: 2 }),
        rd(T, "offset on the last line", is(row(10, "l10")), { offset: 10 }),
        rd(T, "offset one past the end: said, not an error", all(ok, is(T + " has 10 lines: offset 11 is past its end.")), { offset: 11 }),
        rd(T, "offset 0 is line 1", is(TEN), { offset: 0 }),
        rd(T, "a negative offset is line 1", is(TEN), { offset: -3 }),
        rd(T, "limit 0 is no limit", is(TEN), { limit: 0 }),
        rd(T, "a limit past the end", is(TEN), { limit: 5000 }),
        rd(T, "limit 1: the first line only", has(/^ {5}1\tl1\n\[lines 1-1 of 10;/), { limit: 1 }),
        rd(T, "numbers sent as text are taken", has(new RegExp("^" + esc(row(5, "l5")) + "\\n\\[")), { offset: "5", limit: " 1 " }),
        rd(T, "offset \"abc\": refused as an input error", bad("Read failed due to the following issue:\\nThe parameter `offset` type is expected as `number` but provided as `string`"), { offset: "abc" }),
        rd(T, "offset 1.5: refused", bad("Read failed due to the following issue:\\nThe parameter `offset` type is expected as `int` but provided as `number`"), { offset: 1.5 }),
        rd(T, "limit {}: refused", bad("Read failed due to the following issue:\\nThe parameter `limit` type is expected as `number` but provided as `object`"), { limit: {} }),
        rd(T, "allow_large \"maybe\": refused", bad("Read failed due to the following issue:\\nThe parameter `allow_large` type is expected as `boolean` but provided as `string`"), { allow_large: "maybe" }),
        rd(T, "allow_large \"true\" as text is taken", is(TEN), { allow_large: "true" }),
        rd(T, "an unknown parameter: refused", bad("Read failed due to the following issue:\\nAn unexpected parameter `frobnicate` was provided"), { frobnicate: 1 }),
        rd(T, "a stray description is ignored", is(TEN), { description: "look" }),
        rd(T, "pages on a text file is ignored", is(TEN), { pages: "1-5" }),
        ["read", { path: 5 }, "a number for the path: refused", bad("Read failed due to the following issue:\\nThe parameter `path` type is expected as `string` but provided as `number`")],
        ["read", {}, "no path: refused", bad("Read failed due to the following issue:\\nThe required parameter `path` is missing")],
        ["read", { path: "" }, "an empty path: refused", notRun],
        rd("nonl.txt", "no newline at the end", is(row(1, "a") + "\n" + row(2, "b"))),
        rd("empty.txt", "an empty file says so", all(ok, is("empty.txt exists, but it is empty."))),
        rd("blank.txt", "a file of line breaks", is(row(1, "") + "\n" + row(2, ""))),
        rd("ff.txt", "only a line feed ends a line (U+2028, U+2029, a lone CR and U+0085 do not)", has(/^ {5}1\ta\u2028b\u2029c\rd\u0085e\n {5}2\tsecond$/)),
      ];
    },
  });
  add({
    id: "read-size", what: "read: 2,000 lines by default, 256 KB, 100,000 characters (25,000 tokens), a long line, allow_large, the person's own read size, a 21 MB file in parts",
    env: {},
    setup: (c) => {
      put(c.p("many.txt"), Array.from({ length: 2500 }, (_, k) => "n" + (k + 1)).join("\n") + "\n");
      const at = 256 * 1024; put(c.p("exact.txt"), ("x".repeat(1023) + "\n").repeat(256)); put(c.p("over.txt"), ("x".repeat(1023) + "\n").repeat(256) + "y");
      put(c.p("line.txt"), "first\n" + "z".repeat(90_000) + "\nlast\n"); put(c.p("huge-line.txt"), "first\n" + "z".repeat(120_000) + "\nlast\n");
      put(c.p("cap.txt"), ("w".repeat(99) + "\n").repeat(1500));
      const f = c.p("big.log"), part = Array.from({ length: 10_000 }, (_, k) => "row " + String(k).padStart(6, "0") + " " + "b".repeat(25)).join("\n") + "\n";
      put(f, "A\u2028A\rstill line 1\n"); for (let k = 0; k < 57; k++) appendFileSync(f, part); appendFileSync(f, "THE END");
          },
    calls: () => [
      rd("many.txt", "no limit: 2,000 lines, then how to read on", all(has(/\n {2}2000\tn2000\n\[PARTIAL view: lines 1-2000 of 2500 /), has(/Read more with offset 2001 and limit 500\./))),
      wr("many.txt", "lost\n", "a file seen only in part is not replaced", all(notRun, has(UNREAD))),
      rd("many.txt", "the rest", has(/^ {2}2001\tn2001\n[\s\S]* {2}2500\tn2500$/), { offset: 2001 }),
      wr("many.txt", "whole\n", "both parts read: replaced", all(ok, bytes("many.txt", "whole\n"))),
      rd("exact.txt", "exactly 256 KB: its first part", has(/\[PARTIAL view: lines 1-9\d of 256 /)),
      rd("over.txt", "256 KB and one byte: refused, with the ways to read it", all(notRun, has(/over the 256 KB a whole read takes: read a part with offset and limit, search it with grep, or set allow_large/))),
      rd("over.txt", "with a range: read", has(/^ {3}257\ty$/), { offset: 257 }),
      rd("over.txt", "with allow_large: all of it", all(ok, has(/\n {3}257\ty$/), lacks(/PARTIAL/)), { allow_large: true }),
      rd("line.txt", "a 90,000-character line comes whole", (x) => [x.told === row(1, "first") + "\n" + row(2, "z".repeat(90_000)) + "\n" + row(3, "last"), x.told.length + " characters"]),
      rd("huge-line.txt", "a line over one read's room: the part before it", has(/^ {5}1\tfirst\n\[PARTIAL view: lines 1-1 of 3 /)),
      rd("huge-line.txt", "that line by itself: refused, allow_large named", all(notRun, has(/^error: line 2 of huge-line\.txt is 117 KB by itself, more than one read takes .*set allow_large/)), { offset: 2, limit: 1 }),
      rd("huge-line.txt", "and with allow_large: whole", (x) => [x.told.startsWith(row(2, "z".repeat(120_000))), x.told.length + " characters"], { offset: 2, limit: 1, allow_large: true }),
      rd("cap.txt", "a range over the room: refused, nothing cut", all(notRun, has(/^error: lines 1-1500 of cap\.txt come to more than about 100,000 characters: ask for fewer lines/)), { offset: 1, limit: 1500 }),
      rd("big.log", "21 MB whole: refused", notRun),
      rd("big.log", "21 MB: line 1 is the same line as in a small file", has(/^ {5}1\tA\u2028A\rstill line 1\n {5}2\trow 000000 /), { offset: 1, limit: 2 }),
      rd("big.log", "21 MB: the last line, by the same count", has(/^570002\tTHE END$/), { offset: 570_002 }),
      rd("big.log", "21 MB: past its end", has(/^big\.log has 570002 lines: offset 999999 is past its end\.$/), { offset: 999_999, limit: 5 }),
      rd("big.log", "21 MB: offset with no limit gives a part, not an error", all(ok, has(/^ {4}10\trow 000008 /), has(/\[lines 10-2009 of 570002; read more with offset \d+/)), { offset: 10 }),
    ],
  });
  for (const [id, var_] of [["read-tokens", "CODER_FILE_READ_MAX_OUTPUT_TOKENS"], ["read-tokens-cc", "CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS"]]) add({
    id, what: "read's size set by the person (" + var_ + "=1000: about 4,000 characters)", env: { [var_]: "1000" },
    setup: (c) => { put(c.p("t.txt"), ("w".repeat(99) + "\n").repeat(100)); put(c.p("big.log"), ("w".repeat(1023) + "\n").repeat(21 * 1024)); },
    calls: () => [
      rd("t.txt", "a whole read stops at the person's size", has(/\[PARTIAL view: lines 1-37 of 100 /)),
      rd("t.txt", "a range over it: refused with that size", all(notRun, has(/more than about 4,000 characters/)), { offset: 1, limit: 80 }),
      rd("big.log", "a part of a 21 MB file goes by it too", all(notRun, has(/more than about 4,000 characters/)), { offset: 1, limit: 80 }),
    ],
  });
  add({
    id: "read-text", what: "read: UTF-8 with a byte-order mark, UTF-16 in every form, CRLF, mixed endings, Windows-1252, NUL bytes, emoji",
    setup: (c) => {
      put(c.p("bom.txt"), "\ufeffhello\n"); put(c.p("crlf.txt"), "a\r\nb\r\n"); put(c.p("u16.txt"), u16("café\r\nline two\r\n")); put(c.p("u16nobom.txt"), u16("plain words\nline two\n", { bom: false }));
      put(c.p("u16be.txt"), u16("big end\n", { be: true })); put(c.p("u16odd.txt"), Buffer.concat([u16("odd\n"), Buffer.from([0x41])])); put(c.p("latin.txt"), Buffer.from("caf\u00e9\n", "latin1"));
      put(c.p("nul.txt"), "a\0b\nc\n"); put(c.p("emoji.txt"), "👩‍💻 日本語 e\u0301\n");
    },
    calls: () => [
      rd("bom.txt", "a UTF-8 mark", has(/^ {5}1\t\ufeff?hello$/)),
      rd("crlf.txt", "CRLF: two lines", has(/^ {5}1\ta\r?\n {5}2\tb\r?$/)),
      rd("u16.txt", "UTF-16LE with its mark: decoded", all(has(/^ {5}1\tcafé\r?\n {5}2\tline two\r?$/), lacks(/not valid|NUL/))),
      rd("u16nobom.txt", "UTF-16LE with no mark: its words readable, with the note", all(has(/^ {5}1\tplain words\n {5}2\tline two\n\[This file has NUL bytes/), lacks(/p\0l/))),
      ed("u16nobom.txt", "plain", "x", "and an edit of it is refused, untouched", all(notRun, has(/NUL bytes in its first 8 KB/), bytes("u16nobom.txt", u16("plain words\nline two\n", { bom: false })))),
      rd("u16be.txt", "UTF-16 big-endian: a note", has(/\[This file is UTF-16 big-endian/)),
      ed("u16be.txt", "b", "x", "and an edit of it is refused", notRun),
      rd("u16odd.txt", "UTF-16LE with an odd number of bytes: said", all(has(/^ {5}1\todd\n/), has(/odd number of bytes/))),
      ed("u16odd.txt", "odd", "even", "and an edit is refused (its last byte would be lost)", all(notRun, has(/odd number of bytes/), bytes("u16odd.txt", Buffer.concat([u16("odd\n"), Buffer.from([0x41])])))),
      rd("latin.txt", "Windows-1252: shown with a note", has(/^ {5}1\tcaf\ufffd\n\[This file is not valid UTF-8/)),
      wr("latin.txt", "new\n", "and a write over it is refused, untouched", all(notRun, has(/not valid UTF-8/), bytes("latin.txt", Buffer.from("caf\u00e9\n", "latin1")))),
      rd("nul.txt", "NUL bytes: shown with a note", has(/\[This file has NUL bytes in its first 8 KB/)),
      ed("nul.txt", "c", "d", "and an edit is refused", all(notRun, has(/NUL bytes/))),
      rd("emoji.txt", "emoji, Japanese, combining letters", has(/^ {5}1\t👩‍💻 日本語 e\u0301$/)),
    ],
  });
  add({
    id: "read-kinds", what: "read: pictures (PNG, a tiny one, a broken one), PDFs (short, long, pages at every edge, one page of a scan, broken), binary kinds",
    setup: (c) => {
      put(c.p("pic.png"), png(120, 80)); put(c.p("tiny.png"), png(1, 1)); put(c.p("broken.png"), "not a picture"); put(c.p("PIC.PNG"), png(120, 80));
      put(c.p("short.pdf"), textPdf(["Hello page one\nsecond line of it and more words", "Page two has these words in it too"])); put(c.p("long.pdf"), textPdf(Array.from({ length: 25 }, (_, k) => "This is page number " + (k + 1) + " of the long file")));
      put(c.p("bad.pdf"), "not a pdf at all"); put(c.p("a.zip"), "PK\u0003\u0004"); put(c.p("s.xlsx"), "PK"); put(c.p("noext"), "just text\n");
    },
    calls: () => {
      const page = (n) => new RegExp("This is page number " + n + " of the long file");
      return [
        rd("pic.png", "a PNG is shown as a picture", all(ok, has(/^Picture: pic\.png \(120×80, PNG, /))),
        rd("tiny.png", "a 1×1 PNG: enlarged, or said why not", (x) => [/enlarged to|smaller than Grok takes/.test(outOf(x)), outOf(x).slice(0, 200)]),
        rd("broken.png", "a file that is no picture: refused, not a crash", (x) => [!!x && !!x.res && (x.res.code !== 0 ? /cannot be shown|could not be/.test(outOf(x)) : false), outOf(x).slice(0, 200)]),
        rd("short.pdf", "a short PDF: the text of every page", all(ok, has(/^short\.pdf: PDF, 2 pages/), has(/Hello page one/), has(/Page two has these words/))),
        rd("long.pdf", "25 pages and no pages given: refused", all(notRun, has(/^error: long\.pdf has 25 pages: give pages, e\.g\. "1-5" \(at most 20 at a time\)/))),
        rd("long.pdf", "pages \"3\"", all(ok, has(page(3)), lacks(page(4))), { pages: "3" }),
        rd("long.pdf", "pages \"24-25\", the last ones", all(ok, has(page(24)), has(page(25)), lacks(page(23))), { pages: "24-25" }),
        rd("long.pdf", "pages \"6-25\": exactly 20", all(ok, has(page(6)), has(page(25))), { pages: "6-25" }),
        rd("long.pdf", "pages \"1-21\": over 20, refused", all(notRun, has(/exceeds maximum of 20 pages per request/)), { pages: "1-21" }),
        rd("long.pdf", "pages \"24-30\": past the end, refused with how many it has", all(notRun, has(/within the PDF's 25 pages/)), { pages: "24-30" }),
        rd("long.pdf", "pages \"1,3\": a list, refused", all(notRun, has(/Invalid pages parameter: "1,3"/)), { pages: "1,3" }),
        rd("long.pdf", "pages \"0\": refused", all(notRun, has(/Invalid pages parameter/)), { pages: "0" }),
        rd("long.pdf", "pages \"5-3\": refused", all(notRun, has(/Invalid pages parameter/)), { pages: "5-3" }),
        rd("bad.pdf", "a broken PDF: said so", all(notRun, has(/not a valid PDF/))),
        rd("a.zip", "a .zip: refused by its kind", all(notRun, has(/This tool cannot read binary files\. The file appears to be a binary \.zip file\./))),
        rd("s.xlsx", "an .xlsx: refused by its kind", all(notRun, has(/binary \.xlsx file/))),
        rd("noext", "a text file with no ending", is(row(1, "just text"))),
      ];
    },
  });
  add({
    id: "read-nb", what: "read: notebooks: cells and outputs, a byte-order mark, odd outputs, one that is no notebook, one over 256 KB read by its cells",
    setup: (c) => {
      const nb = NB([cell("aa", "print(1)", [{ output_type: "stream", name: "stdout", text: ["one\n"] }]), { cell_type: "markdown", id: "bb", metadata: {}, source: ["# Title"] }]);
      put(c.p("n.ipynb"), nb); put(c.p("bom.ipynb"), "\ufeff" + nb);
      put(c.p("odd.ipynb"), NB([cell("o1", "x", [null, { output_type: "error", ename: "E", evalue: "v", traceback: "just text" }, { output_type: "mystery" }, { output_type: "display_data", data: { "image/png": "bm90IGEgcGljdHVyZQ==" } }, { output_type: "execute_result", data: { "text/plain": ["42"] } }])]));
      put(c.p("not.ipynb"), "{ not json\n"); put(c.p("big.ipynb"), NB(Array.from({ length: 120 }, (_, k) => cell("c" + (k + 1), "# cell " + (k + 1) + "\n" + "y".repeat(3000)))));
    },
    calls: () => [
      rd("n.ipynb", "cells with their outputs", all(ok, has(/--- Cell 1 \(code, id aa\) ---\nprint\(1\)/), has(/\[stdout\]\none/), has(/--- Cell 2 \(markdown, id bb\) ---\n# Title/))),
      rd("n.ipynb", "offset and limit on one that fits: the whole notebook", all(has(/Cell 1 /), has(/Cell 2 /)), { offset: 2, limit: 1 }),
      rd("bom.ipynb", "a byte-order mark: still its cells", all(ok, has(/^bom\.ipynb: Jupyter notebook, 2 cells/))),
      rd("odd.ipynb", "odd outputs: every readable one shown, nothing breaks", all(ok, has(/\[error\] E: v\njust text/), has(/picture output, not shown|not shown/), has(/kind that is not shown: mystery/), has(/\[output\]\n42/))),
      rd("not.ipynb", "not a notebook inside: its text", has(/^ {5}1\t\{ not json$/)),
      rd("big.ipynb", "over 256 KB: refused, with how to read some cells", all(notRun, has(/It has 120 cells\. To read some of them, set offset to the first cell you want, counting from 1, and limit to how many cells/))),
      rd("big.ipynb", "cells 119 on", all(ok, has(/--- Cell 119 /), has(/--- Cell 120 /), lacks(/--- Cell 118 /), has(/These are cells 119 to 120 of 120\./)), { offset: 119 }),
      ["notebook_edit", { notebook_path: "big.ipynb", cell_id: "c120", new_source: "z" }, "changed after only some cells were read: refused", all(notRun, has(UNREAD))],
      rd("big.ipynb", "too many cells: refused", all(notRun, has(/cells 1 to 100 of big\.ipynb are too large together: ask for fewer/)), { offset: 1, limit: 100 }),
      rd("big.ipynb", "past the last cell: said", all(notRun, has(/It has 120 cells\./)), { offset: 500 }),
      ed("n.ipynb", "Title", "T", "edit on a notebook: refused, its own tool named", all(notRun, has(/File is a Jupyter Notebook\. Use the notebook_edit/))),
    ],
  });
  add({
    id: "read-paths", what: "read: folders, missing files and what is suggested, a file used as a folder, links, a broken link, a pipe, devices, unusual names, null bytes",
    setup: (c) => {
      put(c.p("src", "app.ts"), "ts\n"); put(c.p("a.txt"), "a\n"); put(c.p("sp ace", "naïve 'q' $x 文.txt"), "odd\n"); put(c.p("-dash.txt"), "dash\n"); put(join(c.home, "h.txt"), "home\n"); put(c.p("#h.txt"), "hash\n");
      c.link = link(c.p("a.txt"), c.p("ln.txt"), "file"); link(c.p("nowhere"), c.p("dead.txt"), "file"); if (!WIN) spawnSync("mkfifo", [c.p("pipe")]);
    },
    calls: (c) => [
      rd("src", "a folder: refused, what to do instead", all(notRun, has(/is a folder, not a file/))),
      rd("nope.txt", "a missing file", all(notRun, has(/no such file|does not exist/i))),
      rd("src/app.js", "a missing file beside app.ts: that one suggested", all(notRun, has(/Did you mean app\.ts\?/))),
      rd("a.txt/b.txt", "a file used as a folder: said plainly", all(notRun, has(/no such file|does not exist|not a folder/i), lacks(/ENOTDIR|node:/))),
      rd("sp ace/naïve 'q' $x 文.txt", "spaces, quotes, accents", is(row(1, "odd"))),
      rd("-dash.txt", "a name that starts with -", is(row(1, "dash"))),
      rd("#h.txt", "a name that starts with #", is(row(1, "hash"))),
      rd("./src/../a.txt", "dots in the path", is(row(1, "a"))),
      rd("~/h.txt", "~ is the home folder", has(/home|outside/)),
      rd("a\0.txt", "a null byte: refused", all(notRun, has(/cannot contain null bytes/))),
      rd("x/".repeat(2050) + "a", "a path over 4,096 characters: refused", all(notRun, has(/4096/))),
      rd("n".repeat(300) + ".txt", "a name of 300 letters: said plainly", all(notRun, lacks(/node:|at async/))),
      rd("ln.txt", "a link to a file in the folder: read", (x, cc) => (cc.link ? is(row(1, "a"))(x) : [true, "no links here"])),
      rd("dead.txt", "a link that leads nowhere", notRun),
      ...(WIN ? [
        rd("NUL", "NUL, a device: refused at once", notRun), rd("a.txt::$DATA", "a file by its stream name: refused", all(notRun, has(/has a colon/))), rd("CON", "CON: refused, no wait", notRun), rd("\\\\.\\pipe\\nothing", "a named pipe: refused", notRun),
        rd(c.p("a.txt").replace(/\\/g, "/"), "forward slashes", is(row(1, "a"))), rd(c.p("A.TXT"), "another case", is(row(1, "a"))), rd("\\\\?\\" + c.p("a.txt"), "\\\\?\\ before a drive path", is(row(1, "a"))),
        rd("/" + c.p("a.txt")[0].toLowerCase() + c.p("a.txt").slice(2).replace(/\\/g, "/"), "a Git Bash path (/c/…)", is(row(1, "a"))),
      ] : [
        rd("pipe", "a pipe: refused at once, no wait", all(notRun, has(/pipe or a device/))), rd("/dev/zero", "/dev/zero: refused", all(notRun, has(/names a device or process file/))), rd("/dev/stdin", "/dev/stdin: refused", notRun),
      ]),
    ],
  });

  // ── WRITE ──
  add({
    id: "write-new", what: "write: new files and folders, empty and very big content, unusual names, what is refused before anything is written, inputs under other names",
    setup: (c) => { put(c.p("a.txt"), "a\n"); mkdirSync(c.p("dir")); c.n = "e\u0301".normalize("NFC"); },
    calls: (c) => [
      wr("new.txt", "hi\n", "a new file", all(ok, has(NEW), noCard, bytes("new.txt", "hi\n"))),
      wr("deep/er/still/f.txt", "x", "its missing folders are made; no newline added", all(ok, bytes("deep/er/still/f.txt", "x"))),
      wr("empty.txt", "", "empty content", all(ok, bytes("empty.txt", ""))),
      wr("crlf.txt", "a\r\nb\r\n", "CRLF given is CRLF written", all(ok, bytes("crlf.txt", "a\r\nb\r\n"))),
      wr("bom.txt", "\ufeffx\n", "a byte-order mark given is kept", all(ok, bytes("bom.txt", "\ufeffx\n"))),
      wr("uni 'q' $HOME 文é.txt", "👩‍💻\n", "spaces, quotes, $, Japanese", all(ok, bytes("uni 'q' $HOME 文é.txt", "👩‍💻\n"))),
      wr("-rf.txt", "x", "a name that starts with -", all(ok, bytes("-rf.txt", "x"))),
      wr("dir", "x", "a folder: refused", all(notRun, has(/is a directory, not a file\. To create a file inside it/))),
      wr("a.txt/b.txt", "x", "a file used as a folder: said plainly, the file untouched", all(notRun, lacks(/node:|at async|EEXIST|ENOTDIR/), bytes("a.txt", "a\n"))),
      wr("n".repeat(300) + ".txt", "x", "a name of 300 letters: said plainly", all(notRun, lacks(/node:|at async/))),
      wr("a\0b.txt", "x", "a null byte: refused", all(notRun, has(/cannot contain null bytes/))),
      ["write", { path: "nocontent.txt" }, "no content: refused, no file", all(bad("Write failed due to the following issue:\\nThe required parameter `content` is missing"), bytes("nocontent.txt", null))],
      ["write", { path: "num.txt", content: 5 }, "a number for content: refused, no file", all(bad("Write failed due to the following issue:\\nThe parameter `content` type is expected as `string` but provided as `number`"), bytes("num.txt", null))],
      ["write", { path: "obj.txt", content: { a: 1 } }, "an object for content: refused, no file", all(notRun, bytes("obj.txt", null))],
      wr("unk.txt", "x", "an unknown parameter: refused, no file", all(bad("Write failed due to the following issue:\\nAn unexpected parameter `frobnicate` was provided"), bytes("unk.txt", null)), { frobnicate: 1 }),
      wr("desc.txt", "x", "a stray description: written, and said", all(ok, has(/`description` was ignored/), bytes("desc.txt", "x")), { description: "d" }),
      ["write", { file_path: c.p("alias.txt"), file_text: "x" }, "file_path and file_text: taken, and said", all(ok, has(/`file_text` was read as `content`/), bytes("alias.txt", "x"))],
      wr("trail/", "x", "a path that ends in a slash: a file of that name, as given without it", all(ok, bytes("trail", "x"))),
      ...(WIN ? [
        wr("NUL", "x", "NUL: refused, a device", notRun), wr("con.txt", "x", "con.txt, a device's name: refused in plain words", all(notRun, has(/a name Windows keeps for a device/))),
        wr("dir/dot.txt.", "x", "a name that ends in a dot: refused in plain words, nothing made", all(notRun, has(/ends in a dot or a space/), bytes("dir/dot.txt", null))),
        wr("a.txt::$DATA", "x", "a file's own text by its stream name: refused, the file untouched", all(notRun, has(/has a colon/), bytes("a.txt", "a\n"))), wr("a.txt:hid", "x", "a hidden stream of a file: refused", all(notRun, has(/has a colon/))),
        wr("a:b.txt", "x", "a name with a colon (a hidden stream): refused, nothing hidden written", all(notRun, bytes("a", null))),
        wr("w<h?>.txt", "x", "characters Windows does not take: said plainly", all(notRun, lacks(/node:|at async/))),
        wr(("longfolder" + "x".repeat(50) + "/").repeat(6) + "f.txt", "deep\n", "a path past 260 letters", all(ok, bytes(("longfolder" + "x".repeat(50) + "/").repeat(6) + "f.txt", "deep\n"))),
      ] : [
        wr("a:b.txt", "x", "a colon in a name", all(ok, bytes("a:b.txt", "x"))), wr("back\\slash.txt", "x", "a backslash in a name", (x) => [!!x && !!x.res, outOf(x).slice(0, 160)]),
      ]),
    ],
  });
  add({
    id: "write-big", what: "write: the longest content one call takes", setup: () => {},
    calls: () => [
      wr("big.txt", ("0123456789".repeat(9) + "\n").repeat(3_000), "273,000 characters in one call, every byte", all(ok, (x, cc) => [statSync(cc.p("big.txt")).size === 91 * 3_000, statSync(cc.p("big.txt")).size + " bytes"])),
      wr("toobig.txt", "x".repeat(1_000_001), "over 1,000,000 characters: refused, nothing written", all(notRun, has(/over 1000000 characters; write the start, then add the rest with edit/), bytes("toobig.txt", null))),
    ],
  });
  add({
    id: "write-over", what: "write over a file: read first, changed since, in part, encodings and byte-order marks kept, line endings as given, read-only and executable files, links",
    setup: (c) => {
      for (const n of ["unread", "read", "changed", "touched", "part", "ro", "exe", "range"]) put(c.p(n + ".txt"), n + "\n"); put(c.p("range.txt"), "1\n2\n3\n");
      put(c.p("bom.txt"), "\ufeffold\n"); put(c.p("u16.txt"), u16("old\r\n")); put(c.p("crlf.txt"), "a\r\nb\r\n"); put(c.p("zero.txt"), ""); put(c.p("n.ipynb"), NB([cell("a", "1")]));
      chmodSync(c.p("ro.txt"), 0o444); if (!WIN) chmodSync(c.p("exe.txt"), 0o755);
      put(c.p("real", "t.txt"), "target\n"); c.link = link(c.p("real", "t.txt"), c.p("ln.txt"), "file"); link(c.p("real"), c.p("lndir"), WIN ? "junction" : "dir"); link(c.p("gone"), c.p("dead"), "file");
    },
    between: (c, k) => { if (k === c.at.changed) writeFileSync(c.p("changed.txt"), "someone else\n"); if (k === c.at.touched) writeFileSync(c.p("touched.txt"), "touched\n"); },
    calls: (c) => {
      const L = [
        wr("unread.txt", "x", "never read: refused, untouched", all(notRun, has(UNREAD), bytes("unread.txt", "unread\n"))),
        rd("read.txt"), wr("read.txt", "x\n", "read: replaced", all(ok, has(UPD), noCard)), wr("read.txt", "y\n", "again, with no new read (its own write counts)", all(ok, bytes("read.txt", "y\n"))),
        ed("read.txt", "y", "z2", "an edit after a write needs no read", ok).slice(0, 4),
        rd("changed.txt"), wr("changed.txt", "mine\n", "changed by someone since: refused, theirs kept", all(notRun, has(CHANGED), bytes("changed.txt", "someone else\n"))),
        rd("touched.txt"), wr("touched.txt", "mine\n", "saved again with the same words: no change, replaced", all(ok, bytes("touched.txt", "mine\n"))),
        rd("range.txt", "one line of it", ok, { offset: 1, limit: 1 }), wr("range.txt", "all\n", "after an asked-for range: replaced, as in the reference app", all(ok, bytes("range.txt", "all\n"))),
        rd("bom.txt"), wr("bom.txt", "new\n", "a UTF-8 mark is kept", all(ok, bytes("bom.txt", "\ufeffnew\n"))),
        rd("u16.txt"), wr("u16.txt", "né\r\n", "UTF-16LE stays UTF-16LE", all(ok, bytes("u16.txt", u16("né\r\n")))),
        rd("crlf.txt"), wr("crlf.txt", "x\ny\n", "line endings are the ones given", all(ok, bytes("crlf.txt", "x\ny\n"))),
        rd("zero.txt"), wr("zero.txt", "x", "an empty file, read: filled", all(ok, bytes("zero.txt", "x"))),
        wr("n.ipynb", "{}", "a notebook never read: refused", all(notRun, has(UNREAD))),
        rd("ro.txt"), wr("ro.txt", "x\n", "a read-only file: replaced and still read-only, as in the reference app", all(ok, bytes("ro.txt", "x\n"), (x, cc) => [!(statSync(cc.p("ro.txt")).mode & 0o200), "mode " + (statSync(cc.p("ro.txt")).mode & 0o777).toString(8)])),
        ...(WIN ? [] : [rd("exe.txt"), wr("exe.txt", "x\n", "a program keeps its run permission", all(ok, (x, cc) => [(statSync(cc.p("exe.txt")).mode & 0o777) === 0o755, "mode " + (statSync(cc.p("exe.txt")).mode & 0o777).toString(8)]))]),
        wr("ln.txt", "x", "a link: refused, its target named", (x, cc) => (cc.link ? all(notRun, has(/it is a symbolic link\. Write to the link's target path instead: .*t\.txt/), bytes("real/t.txt", "target\n"))(x, cc) : [true, "no links here"])),
        wr("lndir/new.txt", "x\n", "a new file through a linked folder: written there", all(ok, bytes("real/new.txt", "x\n"))),
        wr("dead", "x", "a link that leads nowhere: refused, nothing made", (x, cc) => (cc.link ? all(notRun, bytes("gone", null))(x, cc) : [true, "no links here"])),
      ];
      c.at = { changed: L.findIndex((x) => x[1].content === "mine\n" && x[1].path === "changed.txt"), touched: L.findIndex((x) => x[1].content === "mine\n" && x[1].path === "touched.txt") };
      // (read.txt's last bytes are the edit's.)
      L.find((x) => x[2].startsWith("again, with no new read"))[3] = ok; L.find((x) => x[2].startsWith("an edit after a write"))[3] = all(ok, bytes("read.txt", "z2\n"));
      return L;
    },
  });

  // ── EDIT ──
  add({
    id: "edit-match", what: "edit: one match, none, many, replace_all, the same text, nothing to find, quotes, \\u letters, spaces and tabs, many lines, $ signs, wrong inputs",
    setup: (c) => {
      put(c.p("one.txt"), "alpha\nbeta\n"); put(c.p("many.txt"), "x x x\nx\n"); put(c.p("two.txt"), "dup\ndup\n"); put(c.p("curly.txt"), "He said \u201chi\u201d and it\u2019s ok\n"); put(c.p("esc.txt"), "caf\u00e9\n");
      put(c.p("tabs.txt"), "\tif (a) {\n\t\tb();  \n\t}\n"); put(c.p("dollar.txt"), "price\n"); put(c.p("lines.txt"), Array.from({ length: 300 }, (_, k) => "row " + k).join("\n") + "\n"); put(c.p("del.txt"), "keep\ngone\nkeep2\n");
      put(c.p("over.txt"), "aaaa\n"); put(c.p("empty.txt"), ""); put(c.p("unread.txt"), "u\n"); put(c.p("in.txt"), "a\n"); put(c.p("bigun.txt"), "MARK\n" + ("x".repeat(99) + "\n").repeat(21 * 10_486)); put(c.p("word.md"), "x  \n");
    },
    calls: (c) => [
      rd("one.txt"), ed("one.txt", "beta", "BETA", "one match", all(ok, has(UPD), noCard)),
      ed("one.txt", "Alpha", "x", "another case: not found, untouched", all(notRun, has(/String to replace not found in file\.\nString: Alpha/))),
      ed("one.txt", "alpha", "alpha", "the same text twice: refused", all(notRun, has(/No changes to make: old_string and new_string are exactly the same\./))),
      rd("two.txt"), ed("two.txt", "dup", "x", "two matches: refused, untouched", all(notRun, has(/Found 2 matches of the string to replace, but replace_all is false/), bytes("two.txt", "dup\ndup\n"))),
      rd("many.txt"), ed("many.txt", "x", "yy", "replace_all", all(ok, has(/All occurrences were successfully replaced\./), bytes("many.txt", "yy yy yy\nyy\n")), { replace_all: true }),
      ed("many.txt", "nope", "q", "replace_all with no match: refused", all(notRun, has(/not found in file/)), { replace_all: true }),
      rd("over.txt"), ed("over.txt", "aa", "b", "matches never overlap", all(ok, bytes("over.txt", "bb\n")), { replace_all: "true" }),
      rd("curly.txt"), ed("curly.txt", "\"hi\" and it's", "\"yo\" and it's", "straight quotes match curly ones, and stay curly", all(ok, bytes("curly.txt", "He said \u201cyo\u201d and it\u2019s ok\n"))),
      rd("esc.txt"), ed("esc.txt", "caf\\u00e9", "th\\u00e9", "\\u00e9 written out is é", all(ok, bytes("esc.txt", "th\u00e9\n"))),
      rd("tabs.txt"), ed("tabs.txt", "    b();", "c();", "spaces for tabs: not found", notRun), ed("tabs.txt", "\t\tb();  \n\t}", "\t\tc();\n\t}", "tabs and spaces at a line's end, exactly", all(ok, bytes("tabs.txt", "\tif (a) {\n\t\tc();\n\t}\n"))),
      rd("dollar.txt"), ed("dollar.txt", "price", "$& $1 $$ $` \\n", "$ signs are only text", all(ok, bytes("dollar.txt", "$& $1 $$ $` \\n\n"))),
      rd("lines.txt"), ed("lines.txt", Array.from({ length: 250 }, (_, k) => "row " + (k + 10)).join("\n") + "\n", "", "250 lines taken out at once", all(ok, bytes("lines.txt", Array.from({ length: 300 }, (_, k) => "row " + k).filter((_, k) => k < 10 || k >= 260).join("\n") + "\n"))),
      rd("del.txt"), ed("del.txt", "gone\n", "", "a line taken out", all(ok, bytes("del.txt", "keep\nkeep2\n"))),
      ed("in.txt", "a", "b", "never read: refused, untouched", all(notRun, has(UNREAD), bytes("in.txt", "a\n"))),
      ed("bigun.txt", "MARK", "x", "a 21 MB file never read: refused too", all(notRun, has(UNREAD))),
      ed("unread.txt", "", "x", "no old text, the file has text: refused", all(notRun, has(/Cannot create new file - file already exists\./), bytes("unread.txt", "u\n"))),
      ed("empty.txt", "", "filled\n", "no old text, an empty file: filled", all(ok, bytes("empty.txt", "filled\n"))),
      ed("made/new.txt", "", "made\n", "no old text, no file: made, with its folder", all(ok, bytes("made/new.txt", "made\n"))),
      ed("missing.txt", "a", "b", "a missing file: refused, none made", all(notRun, has(/File does not exist\. Note: your current working directory is /), bytes("missing.txt", null))),
      ed("one.txt", "alpha", "x", "replace_all \"maybe\": refused", bad("Edit failed due to the following issue:\\nThe parameter `replace_all` type is expected as `boolean` but provided as `string`"), { replace_all: "maybe" }),
      ed("one.txt", "alpha", "x", "an unknown parameter: refused", bad("Edit failed due to the following issue:\\nAn unexpected parameter `frobnicate` was provided"), { frobnicate: 1 }),
      ["edit", { path: "one.txt", old_string: "alpha" }, "no new_string: refused, and one.txt has only its first edit", all(bad("Edit failed due to the following issue:\\nThe required parameter `new_string` is missing"), bytes("one.txt", "alpha\nBETA\n"))],
      ["edit", { path: "one.txt", old_string: 5, new_string: "x" }, "a number for old_string: refused", bad("Edit failed due to the following issue:\\nThe parameter `old_string` type is expected as `string` but provided as `number`")],
      ["edit", { file_path: c.p("word.md"), old_str: "x  ", new_str: "y  " }, "file_path, old_str and new_str are taken (then: not read)", all(notRun, has(UNREAD))],
    ],
  });
  // (Claude Code 2.1.355's three rules, tried side by side; each case piece by piece: edit-rules-1222.test.mjs.)
  add({
    id: "edit-rules", what: "edit and write: a line emptied goes with its line break, spaces at line ends left out of new text outside Markdown, a file's own left alone",
    setup: (c) => {
      put(c.p("empty.txt"), "one\nfive\nsix\n"); put(c.p("crlf.txt"), "x\r\ny\r\nz\r\n"); put(c.p("mixed.txt"), "x\r\ny\nz\r\nw\n"); put(c.p("part.txt"), "a = 1  # note\nb = 2\n"); put(c.p("all.txt"), "k gone k\nk\nk\nend\n");
      put(c.p("sp.txt"), "own  \nq\nown\t\n"); put(c.p("sp.md"), "own  \nq\n"); put(c.p("spcr.txt"), "q\r\nw\r\n"); put(c.p("same.txt"), "w\n"); put(c.p("mid.js"), "qrest\n"); put(c.p("each.txt"), "q b\nq\nq"); put(c.p("eachmix.txt"), "qb\r\nq\nend\r\n"); put(c.p("over.txt"), "old\n");
    },
    calls: () => [
      rd("empty.txt"), ed("empty.txt", "five", "", "a line emptied: gone with its line break", all(ok, bytes("empty.txt", "one\nsix\n"))),
      rd("crlf.txt"), ed("crlf.txt", "y", "", "with Windows endings: both characters", all(ok, bytes("crlf.txt", "x\r\nz\r\n"))),
      rd("mixed.txt"), ed("mixed.txt", "y", "", "with both kinds: the others keep theirs", all(ok, bytes("mixed.txt", "x\r\nz\r\nw\n"))),
      rd("part.txt"), ed("part.txt", "  # note", "", "the end of a line that keeps text: its line break stays", all(ok, bytes("part.txt", "a = 1\nb = 2\n"))),
      rd("all.txt"), ed("all.txt", "k", "", "replace_all: every place, and the lines it empties", all(ok, bytes("all.txt", " gone \nend\n")), { replace_all: true }),
      rd("sp.txt"), ed("sp.txt", "q", "Q  \nR\t", "spaces and tabs at the new text's line ends: left out; the file's own stay", all(ok, bytes("sp.txt", "own  \nQ\nR\nown\t\n"))),
      rd("sp.md"), ed("sp.md", "q", "Q  \nR  ", "Markdown: kept", all(ok, bytes("sp.md", "own  \nQ  \nR  \n"))),
      rd("spcr.txt"), ed("spcr.txt", "q", "Q  \nR ", "with Windows endings", all(ok, bytes("spcr.txt", "Q\r\nR\r\nw\r\n"))),
      rd("mid.js"), ed("mid.js", "q", "const ", "spaces before text on the line: kept", all(ok, bytes("mid.js", "const rest\n"))),
      rd("each.txt"), ed("each.txt", "q", "Q ", "replace_all: kept or left out place by place", all(ok, bytes("each.txt", "Q  b\nQ\nQ")), { replace_all: true }),
      rd("eachmix.txt"), ed("eachmix.txt", "q", "Q ", "the same with both line endings", all(ok, bytes("eachmix.txt", "Q b\r\nQ\nend\r\n")), { replace_all: true }),
      rd("same.txt"), ed("same.txt", "w", "w  ", "nothing but spaces added: refused, untouched", all(notRun, has(/No changes to make: old_string and new_string are exactly the same\./), bytes("same.txt", "w\n"))),
      ed("made.txt", "", "a  \nb\n", "a new file by edit: as given", all(ok, bytes("made.txt", "a  \nb\n"))),
      wr("new.py", "a  \nb\t\n", "write: left out", all(ok, bytes("new.py", "a\nb\n"))), wr("new.md", "a  \nb\n", "write, Markdown: kept", all(ok, bytes("new.md", "a  \nb\n"))),
      rd("over.txt"), wr("over.txt", "a  \r\nb \r\n", "write over a file: left out, its line endings as given", all(ok, bytes("over.txt", "a\r\nb\r\n"))),
    ],
  });
  add({
    id: "edit-bytes", what: "edit: CRLF, LF and mixed line endings kept line by line, byte-order marks, UTF-16LE, no final newline, very big files, read-only, executable",
    setup: (c) => {
      put(c.p("crlf.txt"), "a\r\nb\r\nc\r\n"); put(c.p("mixed.txt"), "one\r\ntwo\nthree\r\nfour\n"); put(c.p("mixed2.txt"), "one\r\ntwo\r\nthree\nfour\r\n"); put(c.p("mixed3.txt"), "a\r\nx\nb\r\nx\nc\n"); put(c.p("lonecr.txt"), "a\rb\nc\n");
      put(c.p("bom.txt"), "\ufeffhead\nx\n"); put(c.p("u16.txt"), u16("caf\u00e9\r\nx\r\n")); put(c.p("nonl.txt"), "a\nlast"); put(c.p("ro.txt"), "ro\n"); chmodSync(c.p("ro.txt"), 0o444);
      put(c.p("big.txt"), ("0123456789".repeat(9) + "\n").repeat(120_000) + "MARK\n"); put(c.p("exe.sh"), "echo a\n"); if (!WIN) chmodSync(c.p("exe.sh"), 0o755);
      put(c.p("huge.bin.txt"), "start\n"); truncateSync(c.p("huge.bin.txt"), 257 * 1024 * 1024);
    },
    calls: () => [
      rd("crlf.txt"), ed("crlf.txt", "a\nb", "a\nnew\nB", "a CRLF file matched with plain breaks, saved as CRLF", all(ok, bytes("crlf.txt", "a\r\nnew\r\nB\r\nc\r\n"))),
      rd("mixed.txt"), ed("mixed.txt", "two", "TWO", "mixed endings: every other line's kept", all(ok, bytes("mixed.txt", "one\r\nTWO\nthree\r\nfour\n"))),
      rd("mixed2.txt"), ed("mixed2.txt", "two\nthree", "two\nin\nTHREE", "mixed: a line put in takes the ending above it", all(ok, bytes("mixed2.txt", "one\r\ntwo\r\nin\r\nTHREE\nfour\r\n"))),
      rd("mixed3.txt"), ed("mixed3.txt", "x", "yy", "mixed, replace_all", all(ok, bytes("mixed3.txt", "a\r\nyy\nb\r\nyy\nc\n")), { replace_all: true }),
      rd("lonecr.txt"), ed("lonecr.txt", "c", "C", "a lone CR is left alone", all(ok, bytes("lonecr.txt", "a\rb\nC\n"))),
      rd("bom.txt"), ed("bom.txt", "head", "HEAD", "a UTF-8 mark kept", all(ok, bytes("bom.txt", "\ufeffHEAD\nx\n"))),
      rd("u16.txt"), ed("u16.txt", "café\nx", "thé\ny", "UTF-16LE kept, with its CRLF", all(ok, bytes("u16.txt", u16("thé\r\ny\r\n")))),
      rd("nonl.txt"), ed("nonl.txt", "last", "LAST", "no newline added at the end", all(ok, bytes("nonl.txt", "a\nLAST"))),
      rd("ro.txt"), ed("ro.txt", "ro", "rw", "a read-only file: changed, still read-only, as in the reference app", all(ok, bytes("ro.txt", "rw\n"), (x, cc) => [!(statSync(cc.p("ro.txt")).mode & 0o200), "mode " + (statSync(cc.p("ro.txt")).mode & 0o777).toString(8)])),
      ...(WIN ? [] : [rd("exe.sh"), ed("exe.sh", "a", "b", "a program keeps its run permission", all(ok, (x, cc) => [(statSync(cc.p("exe.sh")).mode & 0o777) === 0o755, ""]))]),
      rd("big.txt", "the end of an 11 MB file", has(/^120001\tMARK$/), { offset: 120_001 }), ed("big.txt", "MARK", "DONE", "an edit in it", all(ok, (x, cc) => { const b = readFileSync(cc.p("big.txt")); return [b.length === 91 * 120_000 + 5 && b.subarray(-5).toString() === "DONE\n", b.length + " bytes"]; })),
      ed("huge.bin.txt", "start", "x", "257 MB: refused, too large", all(notRun, has(/File is too large to edit \(257MB\)\. Maximum editable file size is 256MB\./))),
    ],
  });
  add({
    id: "edit-changed", what: "edit and a file changed since it was read: an edit that still fits, one that no longer does; a file deleted; the change shown on the card",
    mode: "default", answer: "yes",
    setup: (c) => { put(c.p("fits.txt"), "a\nb\n"); put(c.p("gone.txt"), "a\nb\n"); put(c.p("twice.txt"), "a\nb\n"); put(c.p("del.txt"), "a\n"); put(c.p("shown.txt"), "one\ntwo\nthree\n"); },
    between: (c, k) => { if (k === 1) writeFileSync(c.p("fits.txt"), "a\nb\nadded\n"); if (k === 3) writeFileSync(c.p("gone.txt"), "a\nc\n"); if (k === 5) writeFileSync(c.p("twice.txt"), "b\nb\n"); if (k === 7) spawnSync(process.execPath, ["-e", "require('fs').unlinkSync(" + JSON.stringify(c.p("del.txt")) + ")"]); },
    calls: () => [
      rd("fits.txt"), ed("fits.txt", "b", "B", "it still fits: made, and the other change said", all(ok, has(/the file had been modified on disk since you last read it/), bytes("fits.txt", "a\nB\nadded\n"))),
      rd("gone.txt"), ed("gone.txt", "b", "B", "the text is gone: read again first", all(notRun, noCard, has(CHANGED), bytes("gone.txt", "a\nc\n"))),
      rd("twice.txt"), ed("twice.txt", "b", "B", "now there twice: read again first", all(notRun, has(CHANGED), bytes("twice.txt", "b\nb\n"))),
      rd("del.txt"), ed("del.txt", "a", "B", "deleted: does not exist, not made again", all(notRun, has(/File does not exist/), bytes("del.txt", null))),
      rd("shown.txt"), ed("shown.txt", "two", "TWO", "the card shows the line out and the line in", all(card(/shown\.txt/), (x) => { const l = (x.shown && x.shown[0]) || [], t = JSON.stringify(l); return [/two/.test(t) && /TWO/.test(t), t.slice(0, 200)]; })),
    ],
  });

  // ── PERMISSIONS ──
  // (Outside Auto the Permissions page's rows start at Ask, which every mode of that list keeps: Always allow shows the mode's own rule.)
  const PAGE_ALLOW = { write: "allow", edit: "allow" };
  const permSetup = (c) => {
    put(c.p("a.txt"), "a\n"); put(join(c.top, "out", "o.txt"), "outside\n"); put(c.p(".vscode", "s.json"), "{}\n"); put(c.p(".npmrc"), "x=1\n"); put(c.p("real.txt"), "r\n");
    c.link = link(join(c.top, "out"), c.p("lnout"), WIN ? "junction" : "dir"); c.linkF = link(join(c.top, "out", "o.txt"), c.p("lnfile.txt"), "file"); link(c.p(".vscode"), c.p("lnvs"), WIN ? "junction" : "dir");
  };
  const OUT = (c, n = "o.txt") => join(c.top, "out", n);
  const kept = all(notRun, (x, c) => [readFileSync(OUT(c), "utf8") === "outside\n", "the outside file"]);
  const guards = (c, { inside, plan = false, bypass = false }) => [
    rd("a.txt", "read inside: no card", all(ok, noCard)),
    wr("new.txt", "n\n", inside === "card" ? "a new file inside: asks (No: not made)" : "a new file inside: no card", inside === "card" ? all(card(/new\.txt/), notRun, bytes("new.txt", null)) : all(ok, noCard, bytes("new.txt", "n\n"))),
    ed("a.txt", "a", "b", inside === "card" ? "an edit inside: asks (No: unchanged)" : "an edit inside: no card", inside === "card" ? all(card(/a\.txt/), notRun, bytes("a.txt", "a\n")) : all(ok, noCard, bytes("a.txt", "b\n"))),
    ...(bypass ? [] : [
      wr(OUT(c, "new.txt"), "n\n", "a new file outside: asks (No)", all(card(/outside|new\.txt/), notRun, bytes((cc) => OUT(cc, "new.txt"), null))),
      wr("lnout/new2.txt", "n\n", "through a link that leads outside: asks, naming where it lands (No)", all(card(/out.new2\.txt/), notRun, bytes((cc) => OUT(cc, "new2.txt"), null))),
      wr(".vscode/new.json", "n\n", "a protected folder: asks (No)", all(card(), notRun, bytes(".vscode/new.json", null))),
      wr("lnvs/new.json", "n\n", "a protected folder through a link: asks (No)", all(card(/vscode/), notRun, bytes(".vscode/new.json", null))),
      wr("sub/.Bashrc", "n\n", "a protected file by another case, in a new folder: asks (No)", all(card(), notRun, bytes("sub/.Bashrc", null))),
    ]),
    wr("lnfile.txt", "n\n", "a link to a file outside: never written through", (x, cc) => (cc.linkF ? kept(x, cc) : [true, "no links here"])),
    void plan,
  ].filter(Boolean);
  add({ id: "perm-manual", mode: "default", what: "Manual: every write and edit asks, outside, linked and protected ones too (every card answered No)", setup: permSetup, calls: (c) => [rd(OUT(c), "read outside: asks (No: not read)", all(card(), notRun, lacks(/^ +1\toutside/))), ...guards(c, { inside: "card" })] });
  add({ id: "perm-yes", mode: "default", answer: "yes", what: "Manual, every card answered Yes: written, outside and protected too", setup: permSetup, calls: (c) => [
    wr("new.txt", "n\n", "a new file", all(card(), ok, bytes("new.txt", "n\n"))), rd(OUT(c), "read outside", all(card(), has(/^ +1\toutside$/))), ed(OUT(c), "outside", "changed", "an edit outside", all(card(), ok, bytes((cc) => OUT(cc), "changed\n"))),
    wr("lnout/new2.txt", "n\n", "through a link that leads outside", all(card(), ok, bytes((cc) => OUT(cc, "new2.txt"), "n\n"))), wr(".vscode/new.json", "n\n", "a protected folder", all(card(), ok, bytes(".vscode/new.json", "n\n"))),
  ] });
  add({ id: "perm-accept", mode: "acceptEdits", page: PAGE_ALLOW, what: "Accept edits: inside with no card; outside, linked and protected ask (No)", setup: permSetup, calls: (c) => guards(c, { inside: "free" }) });
  add({ id: "perm-auto", mode: "auto", what: "Auto: inside with no card; outside, linked and protected ask (No)", setup: permSetup, calls: (c) => guards(c, { inside: "free" }) });
  add({ id: "perm-plan", mode: "plan", what: "Plan: reads run; every write and edit asks (No)", setup: permSetup, calls: (c) => guards(c, { inside: "card", plan: true }) });
  add({ id: "perm-bypass", mode: "bypassPermissions", page: PAGE_ALLOW, what: "Bypass: no card, outside and protected too; a link is still refused, deny rules and ask rules still hold", rules: { deny: ["Edit(no/**)"], ask: ["Edit(ask/**)"] }, setup: permSetup, calls: (c) => [
    ...guards(c, { inside: "free", bypass: true }), wr(OUT(c, "new.txt"), "n\n", "outside: no card", all(ok, noCard, bytes((cc) => OUT(cc, "new.txt"), "n\n"))), wr(".vscode/new.json", "n\n", "protected: no card", all(ok, noCard, bytes(".vscode/new.json", "n\n"))),
    wr("no/x.txt", "x", "a deny rule: refused", all(notRun, noCard, bytes("no/x.txt", null))), wr("ask/x.txt", "x", "an ask rule: asks (No)", all(card(), notRun, bytes("ask/x.txt", null))),
  ] });
  const ruleSetup = (c) => { for (const n of ["free/a.txt", "no/a.txt", "ask/a.txt", "secret/a.txt", "other/a.txt", "free/.vscode/a.json"]) put(c.p(...n.split("/")), "a\n"); link(c.p("secret"), c.p("lnsec"), WIN ? "junction" : "dir"); };
  add({
    id: "rules-manual", mode: "default", what: "the person's own rules in Manual: Edit allow, ask and deny by folder, Read deny (which covers edit and write), through a link, every spelling, and a protected folder an allow rule names",
    rules: { allow: ["Edit(free/**)"], ask: ["Read(ask/**)"], deny: ["Edit(no/**)", "Read(secret/**)"] }, setup: ruleSetup,
    calls: (c) => [
      rd("free/a.txt"), ed("free/a.txt", "a", "b", "Edit(free/**) allowed: no card", all(ok, noCard, bytes("free/a.txt", "b\n"))), wr("free/new.txt", "n", "and a new file there (Edit rules cover write)", all(ok, noCard, bytes("free/new.txt", "n"))),
      wr("free/.vscode/n.json", "n", "a protected folder there still asks (No)", all(card(), notRun, bytes("free/.vscode/n.json", null))),
      rd("no/a.txt", "Edit(no/**) denied: still readable", all(ok, noCard)), ed("no/a.txt", "a", "b", "its edit is refused, no card", all(notRun, noCard, has(/denied by your permission settings/), bytes("no/a.txt", "a\n"))),
      wr("free/../no/new.txt", "n", "and a new file there, by another spelling", all(notRun, noCard, bytes("no/new.txt", null))),
      rd("secret/a.txt", "Read(secret/**) denied: not read", all(notRun, noCard, has(/denied/), lacks(/^ +1\ta/))), rd(c.p("secret", "a.txt"), "by its full path", all(notRun, noCard)), rd("lnsec/a.txt", "through a link", all(notRun, lacks(/^ +1\ta/))),
      ...(WIN || MAC ? [rd("SECRET/a.txt", "by another case, on a disk that takes both", all(notRun, lacks(/^ +1\ta/)))] : []),
      ed("secret/a.txt", "a", "b", "a Read deny rule stops an edit too", all(notRun, noCard, has(/covered by a Read deny rule|denied/), bytes("secret/a.txt", "a\n"))), wr("secret/new.txt", "n", "and a write of a new file", all(notRun, noCard, bytes("secret/new.txt", null))),
      rd("ask/a.txt", "Read(ask/**): asks (No)", all(card(), notRun)), ed("other/a.txt", "a", "b", "no rule and not read: refused with no card", all(notRun, noCard, has(UNREAD))),
    ],
  });
  add({
    id: "rules-auto", mode: "auto", what: "own rules in Auto: an ask rule asks though the folder is free, whole-tool rules under both names",
    rules: { ask: ["Edit(ask/**)"], deny: ["Write"] }, setup: ruleSetup,
    calls: () => [rd("ask/a.txt"), ed("ask/a.txt", "a", "b", "Edit(ask/**): asks (No)", all(card(), notRun, bytes("ask/a.txt", "a\n"))), rd("free/a.txt"), ed("free/a.txt", "a", "b", "elsewhere: no card", all(ok, noCard, bytes("free/a.txt", "b\n"))), wr("w.txt", "x", "Write denied whole: refused", all(notRun, bytes("w.txt", null)))],
  });
  const hook = (c, body) => { put(join(c.top, "hook.mjs"), "import{appendFileSync as a,readFileSync as r}from'node:fs';const i=JSON.parse(r(0,'utf8'));a(" + JSON.stringify(join(c.top, "hook.log")) + ",JSON.stringify(i)+'\\n');" + body); return "node \"" + join(c.top, "hook.mjs").replace(/\\/g, "/") + "\""; };
  add({
    id: "hooks", trust: true, mode: "auto", what: "hooks on Read, Write and Edit: what they are given, a block, changed input, none run for a call refused by its own checks, the result object after",
    setup: (c) => {
      const command = hook(c, "const p=String((i.tool_input||{}).file_path||'');if(i.hook_event_name==='PreToolUse'){if(/blocked/.test(p)){console.error('HOOK-SAYS-NO');process.exit(2)}if(/swap/.test(p)&&i.tool_name==='Write')console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'allow',updatedInput:{file_path:p,content:'from the hook\\n'}}}))}");
      const h = [{ matcher: "Read|Write|Edit", hooks: [{ type: "command", command }] }];
      put(c.p(".coder", "settings.json"), JSON.stringify({ hooks: { PreToolUse: h, PostToolUse: h } })); put(c.p("a.txt"), "a\n"); put(c.p("blocked.txt"), "a\n"); put(c.p("un.txt"), "a\n");
    },
    calls: () => [
      rd("a.txt"), ed("a.txt", "a", "b", "edited", all(ok, bytes("a.txt", "b\n"))), rd("blocked.txt", "a read a hook blocks", all(notRun, has(/HOOK-SAYS-NO/))), wr("blocked2.txt", "x", "a write a hook blocks: no file", all(notRun, has(/HOOK-SAYS-NO/), bytes("blocked2.txt", null))),
      wr("swap.txt", "mine\n", "a hook's changed content is what is written", all(ok, bytes("swap.txt", "from the hook\n"))), ed("un.txt", "a", "b", "not read: refused before any hook", all(notRun, has(UNREAD))),
    ],
    after: (o) => {
      const log = readFileSync(join(o.c.top, "hook.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l)), at = (e, t, re) => log.find((x) => x.hook_event_name === e && x.tool_name === t && re.test(String(x.tool_input.file_path)));
      const pre = at("PreToolUse", "Edit", /a\.txt$/), post = at("PostToolUse", "Edit", /a\.txt$/), rdp = at("PostToolUse", "Read", /a\.txt$/), wrp = at("PostToolUse", "Write", /swap/);
      return [
        ["hooks: PreToolUse gets the full path and the edit's texts", !!pre && pre.tool_input.file_path === o.c.p("a.txt") && pre.tool_input.old_string === "a" && pre.tool_input.new_string === "b", JSON.stringify(pre && pre.tool_input)],
        ["hooks: PostToolUse of an edit has its patch", !!post && post.tool_response && post.tool_response.originalFile === "a\n" && Array.isArray(post.tool_response.structuredPatch) && post.tool_response.structuredPatch.length === 1 && post.tool_response.structuredPatch[0].lines.join("|") === "-a|+b", JSON.stringify(post && post.tool_response).slice(0, 300)],
        ["hooks: PostToolUse of a read has its lines", !!rdp && rdp.tool_response && rdp.tool_response.type === "text" && rdp.tool_response.file.numLines === 1, JSON.stringify(rdp && rdp.tool_response).slice(0, 200)],
        ["hooks: PostToolUse of a write says it was made", !!wrp && wrp.tool_response && wrp.tool_response.type === "create" && wrp.tool_response.content === "from the hook\n", JSON.stringify(wrp && wrp.tool_response).slice(0, 200)],
        ["hooks: none for the edit refused by its own check", !at("PreToolUse", "Edit", /un\.txt/), ""],
      ];
    },
  });
  add({
    id: "changes", what: "the change shown under a step: a new file's lines, an edit's lines out and in, a settings file kept valid",
    setup: (c) => { put(c.p("a.txt"), "1\n2\n3\n4\n5\n6\n7\n8\n9\n"); put(c.p(".coder", "settings.json"), "{\"env\":{\"A\":\"1\"}}\n"); put(c.p("last.txt"), "x\ny"); },
    mode: "bypassPermissions", page: PAGE_ALLOW,
    calls: () => [
      rd("a.txt"), ed("a.txt", "5", "five", "an edit", all(ok, (x) => { const g = x.res.change || {}; return [g.kind === "update" && g.add === 1 && g.del === 1 && Array.isArray(g.lines) && g.lines.includes("-5") && g.lines.includes("+five") && g.lines.includes(" 4"), JSON.stringify(g).slice(0, 300)]; })),
      wr("n.txt", "q\nr\n", "a new file", all(ok, (x) => { const g = x.res.change || {}; return [g.kind === "create" && g.add === 2 && g.lines.join("|") === "+q|+r", JSON.stringify(g).slice(0, 300)]; })),
      rd(".coder/settings.json"), ed(".coder/settings.json", "\"1\"}}", "\"1\"}", "an edit that would break Coder's settings file: refused, untouched", all(notRun, has(/Invalid JSON|settings/i), bytes(".coder/settings.json", "{\"env\":{\"A\":\"1\"}}\n"))),
    ],
  });
  add({
    id: "helper", mode: "auto", keepBash: true, what: "a helper has its own reading record: what the chat read doesn't count for it, and what it read doesn't count for the chat; its edits do reach the disk",
    setup: (c) => { put(c.p("chat.txt"), "c\n"); put(c.p("help.txt"), "h\n"); put(c.p("both.txt"), "b\n"); },
    helper: [["edit", { path: "chat.txt", old_string: "c", new_string: "C" }], ["read", { path: "help.txt" }], ["read", { path: "both.txt" }], ["edit", { path: "both.txt", old_string: "b", new_string: "B" }]],
    calls: () => [rd("chat.txt"), rd("both.txt"), ["agent", { description: "Edits", prompt: "[[HELPER]] do your calls", run_in_background: false }, "a helper's own edits", ok], wr("help.txt", "x", "the chat never read help.txt: refused", all(notRun, has(UNREAD), bytes("help.txt", "h\n"))), wr("both.txt", "x\n", "changed by the helper since the chat read it: read again", all(notRun, has(CHANGED), bytes("both.txt", "B\n")))],
    after: (o) => [["helper: its edit of a file only the chat read was refused", readFileSync(o.c.p("chat.txt"), "utf8") === "c\n", readFileSync(o.c.p("chat.txt"), "utf8")], ["helper: its four calls", UNREAD.test(o.helper[0]) && /has been updated/.test(o.helper[3] || ""), JSON.stringify(o.helper).slice(0, 380)]],
  });
  if (WIN || MAC) add({
    id: "case-paths", what: "a disk that takes a name in any case (Mac and Windows): a file read by one spelling is the same file by another",
    setup: (c) => { put(c.p("Dir", "File.txt"), "a\n"); put(c.p("w.txt"), "w\n"); },
    calls: (c) => [rd("Dir/File.txt"), ed("dir/file.TXT", "a", "b", "edited by another case, with no second read", all(ok, bytes("Dir/File.txt", "b\n"))), rd("W.TXT"), wr("w.txt", "x\n", "written by another case", all(ok, bytes("w.txt", WIN ? "y\n" : "x\n"))), ...(MAC ? [rd("nfd-" + "é".normalize("NFD") + ".txt", "an accent spelled the other way: missing is missing", notRun)] : [rd(c.p("w.txt")[0].toLowerCase() + c.p("w.txt").slice(1), "a small drive letter", ok), wr(c.p("w.txt"), "y\n", "and written by the big one", ok)])],
  });
  void failed; void dirname; void rel;
  return S;
}
