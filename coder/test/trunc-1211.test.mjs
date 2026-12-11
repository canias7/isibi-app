// NAMES CUT WITH "…" (owner, 2026-12-11): a name of 10 characters or fewer is never cut; a longer one shows at least 10
// characters before the "…". Source checks on coder.js, then the real coder.css in Chromium (Playwright) at 1280px and narrow.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }

test("TR1 the repo / branch line, the new-chat chip and the folder chip use ellSpan", () => {
  assert.match(JS, /var ellSpan = \(name, extra\) =>[^\n]*<= 10 \? 'cd-ell-short' : 'cd-ell-10'/);
  assert.match(JS, /ICON\.gh \+ ellSpan\(repo\)[^\n]*prIcon\(repo, br\) \+ ellSpan\(br\)/);
  assert.match(JS, /FOLDER_IC \+ ellSpan\(name, n \? ' \+' \+ n : ''\)/);
  assert.match(JS, /ellSpan\(L\.pickRepo\) \+ \(L\.pickBranch \? '<span class="cd-nl-dot">·<\/span>' \+ ellSpan\(L\.pickBranch\)/);
  assert.match(CSS, /\.cd-ell-10[^{]*\{[^}]*min-width: 11ch/);
  assert.match(CSS, /\.cd-ell-short[^{]*\{[^}]*flex: none/);
});

const ell = (t) => '<span class="cd-ell ' + (t.length <= 10 ? "cd-ell-short" : "cd-ell-10") + '">' + t + "</span>";
const REPO = "canias7/a-really-long-repository-name-for-testing";
const page = (w) => `<!doctype html><html><head><style>${CSS}</style></head><body style="margin:0">
<div id="gfApp"><div style="display:flex;align-items:center;width:${w}px;box-sizing:border-box;padding:0 16px;gap:8px">
<span class="cd-ghline" id="L1"><svg width="14" height="14"></svg>${ell(REPO)}<span class="cd-ghline-br"><span class="cd-prst"><svg width="13" height="13"></svg></span>${ell("main")}</span></span>
<button style="flex:none;width:${Math.round(w * 0.45)}px">mode / model</button></div>
<div style="display:flex;width:${w}px;padding:0 16px"><div class="cd-nl-wrap"><button class="cd-nl-chip" id="L2"><svg width="14" height="14"></svg>${ell(REPO)}<span class="cd-nl-dot">·</span>${ell("main")}</button></div></div>
<div style="display:flex;width:${Math.min(w, 200)}px"><div class="cd-dir-wrap"><button class="cd-dir-chip" id="L3"><svg width="14" height="14"></svg>${ell("my-very-long-project-folder")}</button></div></div>
</div></body></html>`;

// How many characters show before the "…": the widest prefix whose width fits the span's visible width.
const SHOWN = `(sel) => [...document.querySelectorAll(sel + ' .cd-ell')].map((s) => {
  const vw = document.documentElement.clientWidth, right = s.getBoundingClientRect().right;
  if (right > vw + 0.5) return { t, cut: true, shown: -1, off: true };
  const t = s.textContent, r = document.createRange(), node = s.firstChild, w = s.clientWidth;
  if (s.scrollWidth <= w + 0.5) return { t, cut: false, shown: t.length };
  const dots = (() => { const c = document.createElement('span'); c.textContent = '…'; c.style.font = getComputedStyle(s).font; document.body.appendChild(c); const x = c.getBoundingClientRect().width; c.remove(); return x; })();
  let n = 0; for (let i = 1; i <= t.length; i++) { r.setStart(node, 0); r.setEnd(node, i); if (r.getBoundingClientRect().width + dots <= w + 0.5) n = i; else break; }
  return { t, cut: true, shown: n };
})`;

for (const w of [1280, 360]) {
  test(`TR2 in the browser at ${w}px: "main" is whole, long names keep at least 10 characters`, { skip: !chromium && "no playwright" }, async () => {
    const b = await chromium.launch();
    try {
      const p = await b.newPage({ viewport: { width: w, height: 300 } });
      await p.setContent(page(w));
      for (const sel of ["#L1", "#L2", "#L3"]) {
        const spans = await p.evaluate(`(${SHOWN})(${JSON.stringify(sel)})`);
        for (const s of spans) {
          if (s.t.length <= 10) assert.equal(s.cut, false, `${sel} ${s.t} cut at ${w}px`);
          else assert.ok(s.shown >= 10, `${sel} ${s.t} shows only ${s.shown} at ${w}px`);
        }
      }
      if (process.env.TRUNC_SHOTS) { mkdirSync(process.env.TRUNC_SHOTS, { recursive: true }); await p.screenshot({ path: `${process.env.TRUNC_SHOTS}/trunc-${w}.png` }); }
    } finally { await b.close(); }
  });
}
