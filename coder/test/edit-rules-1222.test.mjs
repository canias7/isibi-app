// THREE RULES OF EDIT AND WRITE, AS CLAUDE CODE HAS THEM (2.1.355, tried side by side on 2026-12-22; docs/tool-by-tool.md, sections
// 2 and 3): a line an edit empties goes with its line break; spaces at line ends are left out of new text, except in Markdown; an
// edit of a file never read shows the lines around it. The files and answers below are the ones it gave, unless a line says not.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const TOOLS = fileURLToPath(new URL("../container/coder-tools.mjs", import.meta.url));
/** A project folder, its memory folder and its record of what was read; each call a run of the real tool. */
function place(t) {
  const top = mkdtempSync(join(tmpdir(), "er-")), dir = join(top, "p"), mem = join(top, "mem"), seen = join(top, "seen");
  for (const d of [dir, mem, seen]) mkdirSync(d);
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const run = (tool, args) => String(spawnSync(process.execPath, ["--no-warnings", TOOLS, Buffer.from(JSON.stringify({ tool, args })).toString("base64")], { cwd: dir, encoding: "utf8", env: { ...process.env, CODER_SEEN_DIR: seen, CODER_MEMORY_FILE: join(mem, "MEMORY.md") } }).stdout);
  return { dir, mem, run };
}
/** The file's text after one edit of it, read first; or the refusal. */
function after(p, name, text, old_string, new_string, replace_all = false) {
  const f = join(p.dir, name);
  writeFileSync(f, text); p.run("read", { path: name });
  const said = p.run("edit", { path: name, old_string, new_string, replace_all });
  return / has been updated/.test(said) ? readFileSync(f, "utf8") : said;
}

test("ER1 an edit that empties a line takes its line break too", (t) => {
  const p = place(t), is = (...a) => after(p, ...a);
  assert.equal(is("a.txt", "one\nfive\nsix\n", "five", ""), "one\nsix\n", "a whole line");
  assert.equal(is("b.txt", "one\nfive\nsix\nseven\n", "five\nsix", ""), "one\nseven\n", "several lines");
  assert.equal(is("c.txt", "one\nfive\nsix\n", "five\n", ""), "one\nsix\n", "its break given: only that one");
  assert.equal(is("d.txt", "one\nfive\n\nsix\n", "five", ""), "one\n\nsix\n", "a blank line after it stays");
  assert.equal(is("e.txt", "aa\nbb", "bb", ""), "aa\n", "the last line, with no break of its own");
  assert.equal(is("f.txt", "one\nfive", "one", ""), "five", "the first line");
  assert.equal(is("g.txt", "x\r\ny\r\nz\r\n", "y", ""), "x\r\nz\r\n", "Windows endings: both characters");
  assert.equal(is("h.txt", "x\r\ny\nz\r\nw\n", "y", ""), "x\r\nz\r\nw\n", "both kinds of ending: the others' own");
  assert.equal(is("i.md", "one\nfive\nsix\n", "five", ""), "one\nsix\n", "Markdown too");
  assert.equal(is("j.txt", "a\n\nfive\nsix\n", "\nfive", ""), "a\nsix\n", "a blank line and the next");
  assert.equal(is("k.txt", "q\nw\nend\n", "w", "  "), "q\nend\n", "new text of only spaces is no text");
  assert.equal(is("l.txt", "k\nk\nend\nk\n", "k", "", true), "end\n", "replace_all, every line it empties");
});

test("ER2 a line that keeps other text keeps its line break, and replace_all misses no place (kept apart from Claude Code, which joins the next line on)", (t) => {
  const p = place(t), is = (...a) => after(p, ...a);
  assert.equal(is("a.txt", "one\nfive\nsix\n", "ive", ""), "one\nf\nsix\n");
  assert.equal(is("b.py", "a = 1  # note\nb = 2\n", "  # note", ""), "a = 1\nb = 2\n");
  assert.equal(is("c.txt", "  five  \nnext\n", "five", ""), "    \nnext\n", "spaces left on the line");
  assert.equal(is("d.txt", "four\nfive\nsix\n", "\nfive", ""), "four\nsix\n");
  assert.equal(is("e.txt", "k gone k\nk\nkk\nend\n", "k", "", true), " gone \nend\n");
});

test("ER3 spaces at line ends are left out of edit's new text, except in Markdown", (t) => {
  const p = place(t), is = (...a) => after(p, ...a);
  assert.equal(is("a.txt", "q\nw\nend\n", "w", "a  \nb\t\n   \nc "), "q\na\nb\n\nc\nend\n");
  assert.equal(is("b.txt", "q\r\nw\r\n", "q", "Q  \nR  "), "Q\r\nR\r\nw\r\n", "Windows endings");
  assert.equal(is("c.txt", "q\nw\n", "q", "Q  \r\nR"), "Q\nR\nw\n", "a Windows ending in the new text");
  assert.equal(is("d.txt", "q rest  \nw  \n", "q", "Q  "), "Q   rest  \nw  \n", "text follows on the line: the spaces stay, and the file's own");
  assert.equal(is("e.txt", "x\ny\nx\n", "x", "z  ", true), "z\ny\nz\n", "replace_all");
  assert.equal(is("f.txt", "v  \nw\n", "v  ", "V  "), "V\nw\n", "old text with spaces is still matched exactly");
  assert.match(is("g.txt", "q\nw\n", "w", "w  "), /No changes to make: old_string and new_string are exactly the same\./, "nothing but spaces added");
  for (const n of ["a.md", "a.MD", "a.mdx", "a.Mdx"]) assert.equal(is(n, "q\nw\n", "q", "Q  "), "Q  \nw\n", n);
  for (const n of ["a.markdown", "a.rmd", "a.qmd", "a.mkd", "README", "a.md.txt", "a.py"]) assert.equal(is(n, "q\nw\n", "q", "Q  "), "Q\nw\n", n);
  p.run("edit", { path: "made.txt", old_string: "", new_string: "new  \ntwo  \n" });
  assert.equal(readFileSync(join(p.dir, "made.txt"), "utf8"), "new  \ntwo  \n", "no old text: as given");
  assert.equal(is("empty.txt", "", "", "fill  \ntwo  \n"), "fill  \ntwo  \n", "an empty file filled: as given");
});

test("ER3b only where they end a line of the saved file: before other text they stay, each place on its own (kept apart from Claude Code, which gives \"constrest\")", (t) => {
  const p = place(t), is = (...a) => after(p, ...a);
  assert.equal(is("a.js", "qrest\n", "q", "const "), "const rest\n");
  assert.equal(is("b.py", "if x:\nrest\n", "rest", "    rest"), "if x:\n    rest\n");
  assert.equal(is("c.py", "if x: rest\n", " rest", "  \n    rest"), "if x:\n    rest\n");
  assert.equal(is("d.py", "if x: rest\n", "if x: ", "if x:  \n    "), "if x:\n    rest\n", "spaces that indent text already there");
  assert.equal(is("e.txt", "a q b\n", "q", "  "), "a    b\n", "only spaces, in the middle of a line");
  assert.equal(is("f.txt", "w\nnext\n", "w\n", "x  "), "x  next\n", "its line break taken out: the next line's text follows");
  assert.equal(is("g.txt", "q b\na q\nq\nq", "q", "Q  ", true), "Q   b\na Q\nQ\nQ", "replace_all: each place on its own, the file's last too");
  assert.equal(is("h.txt", "qq\nq q\n", "q", "Q ", true), "Q Q\nQ  Q\n", "places side by side");
  assert.equal(is("i.txt", "a\nqq\nqqb\nc\n", "q", " ", true), "a\n  b\nc\n", "only spaces: a line of nothing else goes, one with text keeps them");
  assert.equal(is("j.txt", "qb\r\nq\r\nend\r\n", "q", "Q \nR ", true), "Q\r\nR b\r\nQ\r\nR\r\nend\r\n", "Windows endings");
  assert.equal(is("k.txt", "qb\r\nq\nend\r\n", "q", "Q ", true), "Q b\r\nQ\nend\r\n", "both kinds of ending");
  assert.equal(is("l.txt", "q  \nw\n", "q", "Q\t"), "Q  \nw\n", "before the file's own spaces at the line's end: left out, those stay");
  assert.equal(is("m.txt", "wb\nw\n", "w", "w ", true), "w b\nw\n", "one place changed is enough");
  assert.equal(is("n.md", "qb\nq\n", "q", "Q  ", true), "Q  b\nQ  \n", "Markdown: all kept");
});

test("ER4 and out of write's content, except in Markdown", (t) => {
  const p = place(t), w = (path, content) => { p.run("write", { path, content }); return readFileSync(join(p.dir, path), "utf8"); };
  assert.equal(w("a.txt", "A  \nB\t\nlast  "), "A\nB\nlast");
  assert.equal(w("b.py", "s = \"\"\"A  \nB  \n\"\"\"  \n"), "s = \"\"\"A\nB\n\"\"\"\n");
  assert.equal(w("c.md", "A  \nB  \n"), "A  \nB  \n");
  assert.equal(w("d.txt", "A  \r\nB\r\n"), "A\r\nB\r\n", "the line endings given stay");
  assert.equal(w("e.txt", "a  \rb\n"), "a  \rb\n", "a lone CR is no line end here");
  assert.equal(w("f.txt", "\ufeff\nx\n"), "\ufeff\nx\n", "a byte-order mark is not a space");
  const big = " ".repeat(30_000) + "x" + " ".repeat(30_000), t0 = Date.now();
  assert.equal(w("g.txt", big), big.trimEnd()); assert.ok(Date.now() - t0 < 20_000);
});

const HEAD = "\n\nYou may not have seen this part of the file. Its first lines and the lines around your edit:\n";
test("ER5 an edit of a file never read, where one is allowed (a memory file), shows the file's first lines and those around it", (t) => {
  const p = place(t);
  const L = (n, more = {}) => { const a = Array.from({ length: n }, (_, k) => "r" + (k + 1)); for (const [k, v] of Object.entries(more)) a[k - 1] = v; return a.join("\n") + "\n"; };
  const rows = (...l) => l.map((x) => (typeof x === "number" ? x + "\tr" + x : x)).join("\n");
  let n = 0;
  const shows = (text, old_string, new_string, want, all = false, start = "") => {
    const f = join(p.mem, "m" + ++n + ".md");
    writeFileSync(f, text);
    const said = p.run("edit", { path: f, old_string, new_string, replace_all: all }).replace(/\n$/, ""), k = said.indexOf("\n\nYou may");
    assert.match(said, all ? /has been updated\. All occurrences were successfully replaced\.(\n|$)/ : /has been updated successfully\.(\n|$)/);
    assert.equal(k < 0 ? "" : said.slice(k), want === "" ? "" : HEAD + want, start || old_string);
  };
  shows(L(200, { 100: "zz" }), "zz", "ZZ", rows(1, 2, 3, "...", 97, 98, 99, "[your edit]", 101, 102, 103));
  shows(L(200, { 50: "mid zz end" }), "zz", "ZZ", rows(1, 2, 3, "...", 47, 48, 49, "50\tmid ZZ end", 51, 52, 53));
  shows(L(12, { 5: "five" }), "five", "FIVE", rows(1, 2, 3, 4, "[your edit]", 6, 7, 8));
  shows(L(30, { 8: "zz" }), "zz", "ZZ", rows(1, 2, 3, "...", 5, 6, 7, "[your edit]", 9, 10, 11));
  shows(L(200, { 100: "zz" }), "zz", "n1\nn2 x\nn3", rows(1, 2, 3, "...", 97, 98, 99, "[your edit]", "103\tr101", "104\tr102", "105\tr103"));
  shows(L(200, { 100: "zz" }), "zz", "", rows(1, 2, 3, "...", 97, 98, 99, "100\tr101", "101\tr102", "102\tr103"));
  shows(L(200, { 20: "zz", 22: "zz" }), "zz", "ZZ", rows(1, 2, 3, "...", 17, 18, 19, "[your edit]", 21, "[your edit]", 23, 24, 25), true);
  shows(L(201, { 201: "zz" }), "zz", "ZZ", rows(1, 2, 3, "...", 198, 199, 200));
  shows("q\nw\n", "q", "Q", "[your edit]\n2\tw");
  shows("one\n", "one", "two", "", false, "nothing else in it: nothing shown");
  shows("aa\nbb", "bb", "", "1\taa");
  shows(L(30, { 10: "mid zz end" }), "zz", "A\nB\nC", rows(1, 2, 3, "...", 7, 8, 9, "10\tmid A", "[your edit]", "12\tC end", "13\tr11", "14\tr12", "15\tr13"));
  shows(L(30, { 10: "mid zz end" }), "zz end", "A\nB", rows(1, 2, 3, "...", 7, 8, 9, "10\tmid A", "[your edit]", "12\tr11", "13\tr12", "14\tr13"));
  shows(L(30, { 10: "zz" }), "zz\nr11", "ZZ\nr11", rows(1, 2, 3, "...", 7, 8, 9, "[your edit]", 11, 12, 13));
  shows(L(30, { 10: "    zz" }), "    zz\n", "    AA\n    BB\n", rows(1, 2, 3, "...", 7, 8, 9, "[your edit]", "12\tr11", "13\tr12", "14\tr13"));
  shows(L(200, { 1: "V".repeat(3000), 49: "W".repeat(5000), 50: "zz" }), "zz", "ZZ", rows("1\t" + "V".repeat(200) + "… [+2800 chars]", 2, 3, "...", 47, 48, "49\t" + "W".repeat(200) + "… [+4800 chars]", "[your edit]", 51, 52, 53));
  const tens = Object.fromEntries(Array.from({ length: 20 }, (_, k) => [(k + 1) * 10, "zz"]));
  shows(L(200, tens), "zz", "ZZ", rows(1, 2, 3, ...[1, 2, 3, 4].flatMap((d) => ["...", d * 10 - 3, d * 10 - 2, d * 10 - 1, "[your edit]", d * 10 + 1, d * 10 + 2, d * 10 + 3]), "...", 47, 48, 49, "..."), true);
  // (A memory file's own `modified` line, put in above the edit: the numbers are the saved file's.)
  const f = join(p.mem, "stamp.md");
  writeFileSync(f, "---\nname: x\n---\na\nb\nc\nd\ne\nzz\nf\n");
  assert.match(p.run("edit", { path: f, old_string: "zz", new_string: "ZZ" }), /around your edit:\n1\t---\n2\tname: x\n3\tmodified: [^\n]+\n\.\.\.\n7\tc\n8\td\n9\te\n\[your edit\]\n11\tf\s*$/);
});

test("ER6 it changes nothing about reading first: any other file never read is refused, and one that was read shows no lines", (t) => {
  const p = place(t);
  writeFileSync(join(p.dir, "a.txt"), "one\ntwo\n");
  assert.match(p.run("edit", { path: "a.txt", old_string: "two", new_string: "2" }), /has not been read yet/);
  assert.equal(readFileSync(join(p.dir, "a.txt"), "utf8"), "one\ntwo\n");
  const m = join(p.mem, "MEMORY.md");
  for (const range of [{}, { offset: 1, limit: 1 }]) {
    writeFileSync(m, "one\ntwo\nthree\n" + JSON.stringify(range) + "\n"); p.run("read", { path: m, ...range });
    assert.doesNotMatch(p.run("edit", { path: m, old_string: "two", new_string: "2" }), /You may not have seen/);
  }
});
