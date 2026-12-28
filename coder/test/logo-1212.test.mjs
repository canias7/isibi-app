// CODER'S NEW LOGO, </_ (the owner approved it, 2026-12-12: idea 21, the code symbol "</_" in a bold monospace, white on a
// near-black #1e1e1e rounded square). Drawn as shapes in public/coder-logo.js and public/icons/coder-logo.svg; the page's
// icons and the desktop and phone apps' icons are made from it.
//   LG1  The sidebar's top-left logo and the sign-in card show the </_ tile, not "GF".
//   LG2  The chat's title bar draws Coder's logo (coderFig(26) -> coderLogoHTML), which is the </_ tile.
//   LG3  The SVG source and the drawing in coder-logo.js are the same shapes.
//   LG4  The icons are there at their sizes (page, desktop, phone), and the offline pages and Docs show the tile.
//   LG5  In the Dark theme the tile keeps its colour, with a faint light edge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const here = new URL("..", import.meta.url).pathname;
const read = (f) => readFileSync(here + f, "utf8");
const pngSize = (f) => { const b = readFileSync(here + f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const SHAPES = ['<rect class="cl-tile" width="100" height="100" rx="22" fill="#1e1e1e"/>', '<path d="M35.5 36L22 50L35.5 64"', '<path d="M53 31H61.5L47.5 69H39Z" fill="#fbfbfb"/>', '<path d="M63 61.5H81V69H63Z" fill="#fbfbfb"/>'];

test("LG1 the sidebar's top-left logo shows the </_ tile, not GF; the sign-in card has no logo (2026-12-25: the Mates are on it)", () => {
  const html = read("public/index.html");
  const spans = html.match(/<span class="gf-logo" aria-hidden="true">[\s\S]*?<\/span>/g);
  assert.equal(spans.length, 2, "the top bar and the sidebar");
  assert.doesNotMatch(html.slice(html.indexOf('id="gfSignin"') < 0 ? html.indexOf('id="gfMates"') : html.indexOf('id="gfSignin"'), html.indexOf('class="gf-colbrand"')), /gf-logo/);
  for (const s of spans) { for (const x of SHAPES) assert.ok(s.includes(x.replace(/ fill="#fbfbfb"\/>$/, "")), x); assert.doesNotMatch(s, /GF|<text/); }
  assert.match(html, /<div class="gf-colbrand"><span class="gf-logo" aria-hidden="true"><svg/); assert.match(read("public/app.css"), /^\.gf-colbrand \{ display: none; \}/m);
  assert.doesNotMatch(read("public/app.css"), /\.gf-logo \{[^}]*background/);
});

test("LG2 the title bar draws the </_ tile through coderLogoHTML, the tab Coder's own figure", () => {
  const ui = read("public/coder.js"), app = read("public/app.js");
  assert.match(ui, /'<span class="cd-cl-av" aria-hidden="true">' \+ coderFig\(26\) \+ '<\/span>'/);
  assert.match(app, /\$\('gfTabCoder'\)\.innerHTML = window\.gloopyHTML\(25, 'coder'\)/);
  const window = { matchMedia: () => ({ matches: false }) };
  vm.runInNewContext(read("public/coder-logo.js"), { window, document: { addEventListener() {}, querySelectorAll: () => [] }, performance: { now: () => 0 }, setTimeout, clearTimeout });
  const svg = window.coderLogoHTML(26);
  assert.match(svg, /^<svg class="cl-logo cl-mark" viewBox="0 0 100 100" width="26" height="26"/);
  for (const x of SHAPES) assert.ok(svg.includes(x), x);
});

test("LG3 public/icons/coder-logo.svg holds the same shapes", () => {
  const svg = read("public/icons/coder-logo.svg");
  assert.match(svg, /<rect width="100" height="100" rx="22" fill="#1e1e1e"\/>/);
  for (const x of SHAPES.slice(1)) assert.ok(svg.includes(x), x);
});

test("LG4 the icons at their sizes with the arrow, on the offline pages too; Docs shows Coder's tile", async () => {
  for (const [f, n] of [["public/icons/favicon-32.png", 32], ["public/icons/apple-touch-icon.png", 180], ["public/icons/icon-192.png", 192], ["public/icons/icon-512.png", 512], ["public/icons/icon-maskable-512.png", 512], ["desktop/build/icon.png", 1024], ["mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png", 1024], ["mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png", 192], ["mobile/android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png", 432]]) assert.deepEqual(pngSize(f), [n, n], f);
  assert.match(read("mobile/android/app/src/main/res/values/ic_launcher_background.xml"), /#111111/);
  assert.ok(read("public/docs.html").includes(SHAPES[0]));
  // (Go Farther's arrow is the apps' own mark since 2026-12-27; Coder's stays Coder's. make-app-icons.mjs)
  const { FILES, arrow } = await import("../make-app-icons.mjs");
  for (const f of ["desktop/offline.html", "mobile/www/offline.html"]) { const h = read(f); assert.ok(h.includes(arrow()), f); assert.ok(!h.includes(SHAPES[1]), f); }
  assert.ok(read("public/index.html").includes('<symbol id="lpAr" viewBox="0 0 24 24"><path d="M2 22 22 2M9 2h13v13"') && arrow().includes('d="M2 22 22 2M9 2h13v13"'), "the front page's arrow");
  for (const x of FILES) { const b = readFileSync(new URL("../" + x.f, import.meta.url)); assert.deepEqual([b.readUInt32BE(16), b.readUInt32BE(20)], [x.w, x.h || x.w], x.f); if (!x.clear) assert.equal(b[25], 2, x.f + ": no see-through parts"); }
});

test("LG5 Dark theme: the tile keeps its colour, with a faint light edge", () => {
  assert.match(read("public/coder-logo.css"), /@media \(--gf-dark\) \{ \.cl-tile \{ stroke: rgba\(255,255,255,\.16\); stroke-width: 2; \} \}/);
  assert.match(read("public/coder-dark.css"), /\.cl-tile \{ stroke: rgba\(255,255,255,\.16\); stroke-width: 2; \}/);
  assert.doesNotMatch(read("public/coder-dark.css"), /\.gf-logo \{/);
});
