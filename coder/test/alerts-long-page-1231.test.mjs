// A VERY LONG PAGE (2026-12-31; src/gloopy-watches.mjs readPage): only its first part is read. Where it was cut depended on how the page came in, so
// the same page looked changed at every look. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPage, PAGE_BYTES } from "../src/gloopy-watches.mjs";
import { pageDiff, calm } from "../container/gloopy-watch.mjs";

const URL1 = "https://shop.example.com/all";
/** The page's bytes, coming in pieces of these sizes, one after the other. */
const inPieces = (text, sizes) => async () => { const b = new TextEncoder().encode(text); let at = 0, i = 0; return new Response(new ReadableStream({ pull(c) { if (at >= b.length) return c.close(); const n = sizes[i++ % sizes.length]; c.enqueue(b.slice(at, at + n)); at += n; } }), { headers: { "content-type": "text/html; charset=utf-8" } }); };
const rows = (n) => "<html><body>" + Array.from({ length: n }, (_, i) => "<div class='row" + "x".repeat(900) + "'>Thing number " + i + " é, €" + (i % 90) + "</div>").join("") + "</body></html>";

test("LP1 the same very long page is the same however it comes in; a change in what is read is seen; a short page is read to its end", async () => {
  const long = rows(3000); assert.ok(long.length > PAGE_BYTES * 1.2);
  const [a, b, c] = await Promise.all([[65536], [17_001, 60_000, 333], [1_000_003]].map((s) => readPage(URL1, inPieces(long, s)))); assert.ok(a.lines.length > 1900, String(a.lines.length));
  assert.deepEqual(b.lines, a.lines); assert.deepEqual(c.lines, a.lines); assert.deepEqual(pageDiff(a.lines, b.lines, "", calm), { added: [], gone: [] }); assert.match(a.lines.at(-1), /^Thing number \d+ é, €\d+$/);
  const d = await readPage(URL1, inPieces(long.replace("Thing number 7 ", "Thing number seven "), [50_001])); assert.deepEqual(pageDiff(a.lines, d.lines).added, ["Thing number seven é, €7"]);
  const short = await readPage(URL1, inPieces(rows(20), [777])); assert.equal(short.lines.length, 20); assert.equal(short.lines.at(-1), "Thing number 19 é, €19");
});
