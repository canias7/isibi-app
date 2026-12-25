// 2026-12-11: the top bar's Terminal and Browser buttons show which pane is open (one at a time), the pane's x clears it,
// and Watch on a browser step opens the Browser pane docked on the right with the step's URL. No model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const js = read("public/coder.js"), css = read("public/coder.css"), dark = read("public/coder-dark.css");

test("the selected class follows the open pane on the right button", () => {
  assert.match(js, /cd-term-btn' \+ \(D\.term && D\.term\.open \? ' is-sel' : ''\) \+ '" data-desk="term"/);
  assert.match(js, /cd-br-btn' \+ \(D\.br && D\.br\.open \? ' is-sel' : ''\) \+ '" data-desk="browser"/);
  assert.match(css, /\.cd-term-btn\.is-sel \{[^}]*background: #e9e9e9[^}]*border-radius: 7px|\.cd-term-btn\.is-sel \{[^}]*border-radius: 7px[^}]*background: #e9e9e9/);
  assert.match(dark, /\.cd-term-btn\.is-sel \{/);
});

test("only one pane is open: opening one closes the other", () => {
  const term = js.slice(js.indexOf("function deskTerm(open)"), js.indexOf("function deskTerm(open)") + 1200);
  assert.match(term, /if \(T\.open && S\.desk\.br\) S\.desk\.br\.open = false;/);
  const br = js.slice(js.indexOf("function deskBrowser(open)"), js.indexOf("function deskBrowser(open)") + 1100); // (wider since the tabs line, 2026-12-17)
  assert.match(br, /if \(B\.open && S\.desk\.term\) \{ S\.desk\.term\.open = false;/);
});

test("the x closes the pane, which clears the selected state", () => {
  assert.match(js, /#cdBrwClose'\)\.onclick = \(\) => deskBrowser\(false\)/);
  assert.match(js, /if \(!T\.tabs\.length\) return deskTerm\(false\)/);
  // With the pane closed, the class expression above yields no is-sel.
  const sel = (open) => "cd-term-btn" + (open ? " is-sel" : "");
  assert.equal(sel(false), "cd-term-btn");
});

test("Watch opens the Browser pane, docked on the right, with the step's URL", () => {
  assert.match(js, /data-bw-watch="1" data-bw-url="' \+ esc\(watchUrl\(e, what\)\)/);
  const h = js.slice(js.indexOf("on('[data-bw-watch]'"), js.indexOf("on('[data-bw-watch]'") + 400);
  assert.match(h, /dataset\.bwUrl/); assert.match(h, /deskBrowser\(true\)/); assert.match(h, /url: \(S\.desk\.br && S\.desk\.br\.url\) \|\| u/);
  const src = js.match(/function watchUrl\(e, what\) \{[^\n]*\}/)[0];
  const watchUrl = new Function(src + "; return watchUrl;")();
  assert.equal(watchUrl({}, "https://example.com"), "https://example.com");
  assert.equal(watchUrl({ url: "https://a.test/x" }, "Open"), "https://a.test/x");
  assert.equal(watchUrl({}, "nothing"), "");
  assert.match(js, /bOpen = !!\(D\.br && D\.br\.open\), b = bOpen;/);
  assert.match(js, /bp\.classList\.toggle\('is-dock', bOpen\)/);
  assert.match(js, /Math\.min\(r\.width \* 0\.367, 640\)/);
});
