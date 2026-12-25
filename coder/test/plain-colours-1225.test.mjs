// ONE LOOK (2026-12-25): the whole app has the first page's plain greys and its font (plain-colours.mjs). Cream, beige, navy and
// Inter don't come back, and the colours that mean something stay.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { lookFiles, plain, plainGrey } from "../plain-colours.mjs";
import { makeDark } from "../make-dark-css.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const sum = (f) => createHash("sha256").update(readFileSync(new URL("../" + f, import.meta.url))).digest("hex");

test("PC1 no cream, beige, navy, bluish grey or Inter is left where the app's look is written", () => {
  const left = [];
  for (const f of lookFiles()) { const was = read(f).split("\n"), now = plain(read(f), f).split("\n"); was.forEach((l, i) => { if (l !== now[i]) left.push(f + ":" + (i + 1) + " " + l.trim().slice(0, 120)); }); }
  assert.deepEqual(left, [], "run node plain-colours.mjs");
  assert.equal(read("public/coder-dark.css"), makeDark(), "run node make-dark-css.mjs");
});

test("PC2 the old colours become the first page's; twice changes nothing more", () => {
  assert.equal(plain("a { background: #faf9f7; color: #0d1b2a; }"), "a { background: #fbfbfb; color: #151515; }");
  assert.equal(plain('html[data-theme="dark"] a { background: #262624; }'), 'html[data-theme="dark"] a { background: #262626; }');
  assert.equal(plain('a { font: 500 14px "Inter", sans-serif; }'), 'a { font: 500 14px "DM Sans", "DM Sans wait", sans-serif; }');
  const once = plain("a { border: 1px solid #e7e2d9; box-shadow: 0 1px 2px rgba(13, 27, 42, .1); } b { color: #8a8478; background: #f0ece4; }");
  assert.equal(plain(once), once); for (const c of once.match(/#\w{6}/g)) assert.match(c, /^#(\w\w)\1\1$/);
});

test("PC3 red, green, amber, blue and violet stay, and so do names that only look like a colour", () => {
  for (const c of [[180, 35, 24], [192, 57, 43], [31, 122, 77], [15, 118, 110], [230, 145, 40], [255, 243, 205], [37, 99, 235], [22, 128, 243], [167, 139, 250], [30, 30, 30], [255, 255, 255]]) assert.equal(plainGrey(c), null, String(c));
  assert.equal(plain("const a = $('#fed'), b = '&#160;', c = '#1234';", "x.js"), "const a = $('#fed'), b = '&#160;', c = '#1234';");
  assert.equal(plain("#fab { color: red; }"), "#fab { color: red; }");
});

test("PC4 the font is the site's own file everywhere, and nothing asks Google for Inter", () => {
  for (const f of lookFiles()) assert.doesNotMatch(read(f), /family=Inter/, f);
  assert.match(read("public/app.css"), /@font-face \{ font-family: "DM Sans"; src: url\("\/landing\/dm-sans\.woff2/);
  for (const f of ["public/app.css", "public/docs.css", "src/page-font.mjs", "desktop/offline.html", "desktop/voice.html", "desktop/term.html", "desktop/coder-bar.html", "desktop/computer-overlay.html", "mobile/www/offline.html"]) assert.match(read(f), /ascent-override: ?96\.875%; ?descent-override: ?24\.15%; ?line-gap-override: ?0%/, f + ": a line is as high as it was");
  assert.equal(sum("desktop/vendor/dm-sans.woff2"), sum("public/landing/dm-sans.woff2")); assert.equal(sum("mobile/www/dm-sans.woff2"), sum("public/landing/dm-sans.woff2"));
  for (const f of ["desktop/offline.html", "desktop/voice.html", "desktop/term.html"]) assert.match(read(f), /vendor\/dm-sans\.woff2|voice-panels\.css/, f);
});
