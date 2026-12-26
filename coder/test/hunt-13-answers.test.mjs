// AN ANSWER'S LINKS, BOLD WORDS AND LISTS (2026-12-26): addresses in quotes, in < > or with ( ) in them, `code` in a link's words, bold with
// italics inside, and a list after a code block. The page's own functions, run on their own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const part = (a, b) => { const i = PAGE.indexOf(a); assert.ok(i >= 0, a); return PAGE.slice(i, PAGE.indexOf(b, i + 1) + b.length); };
const md = new Function(part("\n  const esc = (s) =>", "\n") + part("  function noColor(", "\n  }\n") + part("  function inline(", "\n  }\n") + part("  const SEP_ROW", "\n  function blocks(").replace(/\n  function blocks\($/, "\n") + part("  function blocks(", "\n  }\n") + part("  function prose(", "\n  }\n") + "return prose;")();
const hrefs = (t) => [...md(t).matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&").replace(/&#39;/g, "'"));
const words = (t) => md(t).replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

test("H13-1 a bare address opens the page it names, whatever stands around it, and no word is lost", () => {
  for (const [t, u] of [
    ['See "https://x.com/a" now', "https://x.com/a"], ["<https://x.com/a>", "https://x.com/a"], ["'https://x.com/a'.", "https://x.com/a"],
    ["(https://en.wikipedia.org/wiki/Foo_(bar))", "https://en.wikipedia.org/wiki/Foo_(bar)"], ["https://x.com/a?b=1&c=2.", "https://x.com/a?b=1&c=2"],
    ["https://en.wikipedia.org/wiki/Moore's_law,", "https://en.wikipedia.org/wiki/Moore's_law"], ["看 https://x.com/a。好", "https://x.com/a"],
    ['"http://localhost:3000/a"', "http://localhost:3000/a"], ["http://localhost:3000.", "http://localhost:3000"], ["(http://localhost:3000/)", "http://localhost:3000/"],
  ]) { assert.deepEqual(hrefs(t), [u], t); assert.equal(words(t), t); }
  assert.deepEqual(hrefs("https://. http://localhost:3000x http://localhost.evil.com"), []);
});

test("H13-2 a named link keeps an address with ( ) in it, its title is not shown, and its words can be `code` or bold", () => {
  assert.equal(md("[Foo](https://e.org/Foo_(bar)) end").replace(/ target="_blank" rel="noopener"/, ""), '<p><a href="https://e.org/Foo_(bar)">Foo</a> end</p>');
  assert.deepEqual([hrefs('[a](https://x.com "The title")'), words('[a](https://x.com "The title")')], [["https://x.com"], "a"]);
  assert.match(md("[`a.js`](https://x.com)"), />\<code>a\.js<\/code><\/a>/);
  assert.match(md("[**now**](https://x.com)"), /><b>now<\/b><\/a>/);
  assert.equal(md("`[x](https://y.com)`"), "<p><code>[x](https://y.com)</code></p>");
});

test("H13-3 bold words can have italic ones inside", () => {
  assert.equal(md("**bold *it* b** and **a *b***"), "<p><b>bold <i>it</i> b</b> and <b>a <i>b</i></b></p>");
  assert.equal(md("**a** x **b**, 2**3"), "<p><b>a</b> x <b>b</b>, 2**3</p>");
});

test("H13-4 a list that begins with a step in is one level, also after a code block inside a list", () => {
  assert.equal(md("1. do\n   ```\n   x\n   ```\n   - one\n   - two\n2. next"), '<ol><li>do</li></ol><pre class="cd-pre">x</pre><ul><li>one</li><li>two</li></ul><ol start="2"><li>next</li></ol>');
  assert.equal(md("  - a\n  - b\n    - c"), "<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>");
  assert.equal(md("    - a\n- b\n  - c"), "<ul><li>a</li><li>b<ul><li>c</li></ul></li></ul>");
});

test("H13-5 very long odd text is drawn quickly", () => {
  const t = Date.now();
  for (const x of ["https://x.com/" + ")".repeat(60000), "https://x.com/" + ".".repeat(60000), "https://x.com/" + "(a)".repeat(20000), "[a](https://x.com/" + "(a)".repeat(20000), "**a *b ".repeat(20000), "** ".repeat(30000), "\n ".repeat(50000), "**a" + "*b".repeat(30000)]) md(x);
  assert.ok(Date.now() - t < 3000, "took " + (Date.now() - t) + " ms");
});
