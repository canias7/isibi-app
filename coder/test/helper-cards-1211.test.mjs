import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const fnSrc = (name) => { const a = src.indexOf("  function " + name + "("); return src.slice(a, src.indexOf("\n  }\n", a) + 4); };
const { bashSearch, groupWords } = new Function(fnSrc("bashSearch") + fnSrc("groupWords") + "return { bashSearch, groupWords };")();

test("HC1: a terminal search is named as a search", () => {
  assert.deepEqual(bashSearch('grep -rn "TODO" src'), { kind: "search", what: "TODO" });
  assert.deepEqual(bashSearch("rg -n 'fetch\\(' --type js | head -20"), { kind: "search", what: "fetch\\(" });
  assert.deepEqual(bashSearch('find . -name "*.mjs" 2>/dev/null'), { kind: "search", what: "*.mjs" });
  // (A terminal ls is a command since 2026-12-12's live test: "Ran 1 command", not "Listed 1 directory".)
  assert.equal(bashSearch("ls -la coder"), null);
  assert.equal(bashSearch("npm test"), null);
  assert.equal(bashSearch("grep x a && rm -rf b"), null);
  assert.equal(bashSearch("grep x a > out.txt"), null);
  assert.equal(bashSearch("grep x a | xargs rm"), null);
});
test("HC2: a group of searches says so", () => {
  assert.equal(groupWords([{ tool: "bash_search" }, { tool: "bash_search" }, { tool: "" }]).line, "Searched for 2 patterns, ran 1 command");
  assert.equal(groupWords([{ tool: "bash_list" }]).line, "Listed 1 directory");
});
test("HC3: one folded search names its pattern and how many it found", () => {
  assert.match(src, /\(bs\.kind === 'list' \? 'Listed ' : 'Searched for '\) \+ bs\.what/);
  assert.match(src, /'found ' \+ outN/);
  assert.match(src, /if \(!e\.tool && e\.monitor !== true && typeof bashSearch === 'function' && bashSearch\(e\.command\)\) return 'bash_' \+ bashSearch\(e\.command\)\.kind;/);
});
test("HC4: the page card's preview has an icon under it and shows only once drawn", () => {
  assert.match(src, /<span class="cd-pagecard-ph">' \+ ICON\.page \+ '<\/span><iframe src="' \+ esc\(own\) \+ '" data-pthumb/);
  assert.match(src, /function pageThumbLoaded\(f\)/);
  assert.match(css, /\.cd-pagecard-thumb iframe \{[^}]*opacity: 0;/);
  assert.match(css, /\.cd-pagecard-thumb iframe\.is-shown \{ opacity: 1; \}/);
});
test("HC5: the scheduled task form's folder row fits", () => {
  assert.match(src, /<div class="cd-sc-frow cd-sc-ffolder"><span class="cd-sc-flab">Folder<\/span>/);
  assert.match(css, /#gfApp \.cd-sc-form \{ overflow-x: hidden; \}/);
  assert.match(css, /\.cd-sc-ffolder > \.cd-sc-pick \{ flex: 1 1 auto; min-width: 0; width: 0;/);
});
