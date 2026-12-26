// CODER'S LOGO WAVES WHILE CODER WORKS (the owner picked "Wave", 2026-12-12): the </_ tile's three pieces (<, /, _) are
// groups of their own and bob up 10 units and back, one after another, only while Coder works on a turn in this chat.
//   LW1  The tile drawn by coder-logo.js and those in index.html have the pieces as clw-lt, clw-sl, clw-u groups.
//   LW2  coder-logo.css: the wave (1.4s, delays .15s and .3s, up 10 at 30%), only under gf-cl-wave, none with reduced motion.
//   LW3  busy(true) adds gf-cl-wave to <html>; busy(false) lets the wave under way finish, then removes it.
//   LW4  With reduced motion it never waves; the icon files stay still (no animation in them).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const here = new URL("..", import.meta.url).pathname;
const read = (f) => readFileSync(here + f, "utf8");
const GROUPS = /<g class="clw-lt"><path d="M35\.5 36L22 50L35\.5 64"[^>]*\/><\/g><g class="clw-sl"><path d="M53 31H61\.5L47\.5 69H39Z"[^>]*\/><\/g><g class="clw-u"><path d="M63 61\.5H81V69H63Z"[^>]*\/><\/g>/;

function load({ reduce = false } = {}) {
  const cls = new Set(), timers = [];
  let now = 0;
  const window = { matchMedia: () => ({ matches: reduce }) };
  const ctx = {
    window, performance: { now: () => now },
    document: { addEventListener() {}, querySelectorAll: () => [], documentElement: { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) } } },
    setTimeout: (f, ms) => { timers.push({ f, at: now + ms }); return timers.length; },
    clearTimeout: (i) => { if (timers[i - 1]) timers[i - 1].f = null; },
  };
  vm.runInNewContext(read("public/coder-logo.js"), ctx);
  const tick = (ms) => { now += ms; for (const t of timers) if (t.f && t.at <= now) { const f = t.f; t.f = null; f(); } };
  return { window, cls, tick, timers };
}

test("LW1 the tile's three pieces are separate groups, in coder-logo.js and index.html", () => {
  const { window } = load();
  assert.match(window.coderLogoHTML(26), GROUPS);
  const spans = read("public/index.html").match(/<span class="gf-logo" aria-hidden="true">[\s\S]*?<\/span>/g);
  assert.equal(spans.length, 2); // (the sign-in card has the Mates over it, no logo)
  for (const s of spans) assert.match(s, GROUPS);
});

test("LW2 the wave in coder-logo.css, only while gf-cl-wave is on, none with reduced motion", () => {
  const css = read("public/coder-logo.css");
  assert.match(css, /\.gf-cl-wave \.clw-lt, \.gf-cl-wave \.clw-sl, \.gf-cl-wave \.clw-u \{ transform-box: fill-box; transform-origin: center; animation: clw-wave 1\.4s ease-in-out infinite; \}/);
  assert.match(css, /\.gf-cl-wave \.clw-sl \{ animation-delay: \.15s; \}/);
  assert.match(css, /\.gf-cl-wave \.clw-u \{ animation-delay: \.3s; \}/);
  assert.match(css, /@keyframes clw-wave \{ 0%, 60%, 100% \{ transform: none; \} 30% \{ transform: translateY\(-10px\); \} \}/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.gf-cl-wave [^}]*animation: none !important; \} \}/);
  assert.doesNotMatch(css, /^\.clw-(lt|sl|u)[^{]*\{[^}]*animation/m, "never waves without gf-cl-wave");
});

test("LW3 it waves while Coder works and finishes the wave under way when the turn ends", () => {
  const { window, cls, tick } = load();
  window.coderLogo.busy(true);
  assert.ok(cls.has("gf-cl-wave"));
  tick(1400 + 500); // half way into the second wave
  window.coderLogo.busy(false);
  assert.ok(cls.has("gf-cl-wave"), "the wave under way goes on");
  tick(600);
  assert.ok(cls.has("gf-cl-wave"));
  tick(40); // 1140 ms into the wave: all three pieces at rest
  assert.ok(!cls.has("gf-cl-wave"));
  window.coderLogo.busy(true); tick(200); window.coderLogo.busy(false); window.coderLogo.busy(true);
  tick(5000);
  assert.ok(cls.has("gf-cl-wave"), "working again before the wave ended: it goes on");
  assert.match(read("public/coder.js"), /window\.coderLogo\.busy\(S\.phase === 'chat' && S\.running\)/);
});

test("LW4 never with reduced motion; the icon files stay still", () => {
  const { window, cls } = load({ reduce: true });
  window.coderLogo.busy(true);
  assert.ok(!cls.has("gf-cl-wave"));
  const svg = read("public/icons/coder-logo.svg");
  assert.doesNotMatch(svg, /animation|clw-|<style/);
});
