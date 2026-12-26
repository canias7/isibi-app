// THE THREE PLACES' ICONS OVER ANY SCREEN (2026-12-22): the squares in Screen control read clearly whatever window is behind
// them (seen on real Windows: over a console's text the star and Coder's icon almost disappeared). The real voice.html, over
// white, black and busy text, with the system light and dark; the real pixels are measured.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
const require = createRequire(import.meta.url), here = dirname(fileURLToPath(import.meta.url));
const pw = (() => { for (const p of [join(here, "..", ".."), "/opt/node22/lib/node_modules"]) { try { return require.resolve("playwright", { paths: [p] }); } catch { /* next */ } } return ""; })();
const TEXT = Array.from({ length: 60 }, (_, i) => '{"level":"INFO","ts":179796596' + i + ',"logger":"hosted-agent","msg":"Listening for jobs"} '.repeat(4)).join("\n");
const BACKS = { white: "background:#fff", black: "background:#000", "white text on black": "background:#0c0c0c;color:#fff", "black text on white": "background:#fff;color:#000" };

test("VP1 the squares over white, black and busy text, light and dark: the icon is clear and what is behind doesn't show through; the chosen one stays white; same size and place", { skip: !pw && "playwright not installed", timeout: 120000 }, async () => {
  const { chromium } = require(pw), b = await chromium.launch(), bad = [];
  try {
    for (const colorScheme of ["light", "dark"]) for (const [name, css] of Object.entries(BACKS)) {
      const ctx = await b.newContext({ viewport: { width: 500, height: 300 }, colorScheme }), p = await ctx.newPage();
      await p.goto(pathToFileURL(join(here, "..", "voice.html")).href);
      await p.evaluate(([style, text]) => {
        const back = document.createElement("pre"); back.style.cssText = "position:fixed;inset:0;margin:0;z-index:-1;font:700 13px/13px monospace;" + style; back.textContent = /color:#(fff|000)$/.test(style) && /;/.test(style) ? text : "";
        document.body.append(back); document.body.classList.add("on");
        const el = document.getElementById("places"); el.hidden = false; el.style.cssText = "left:16px;top:60px;transition:none;--plc-w:60px"; el.innerHTML = window.VoicePlaces.html("screen");
      }, [css, TEXT]);
      await p.waitForTimeout(500); // (the side's shade fades in)
      const png = (await p.screenshot()).toString("base64");
      const got = await p.evaluate(async (src) => {
        const im = new Image(); im.src = "data:image/png;base64," + src; await im.decode();
        const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0);
        const lum = (r, G, B) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(G) + 0.0722 * f(B); };
        return [...document.querySelectorAll(".plc")].map((x) => {
          const r = x.getBoundingClientRect(), d = g.getImageData(Math.round(r.left), Math.round(r.top), 60, 44).data, edge = [], all = [];
          for (let y = 3; y < 41; y++) for (let i = 3; i < 57; i++) { if ((y < 14 || y > 29) && (i < 16 || i > 43)) continue; const o = (y * 60 + i) * 4, l = lum(d[o], d[o + 1], d[o + 2]); all.push(l); if (y < 8 || y > 35 || i < 15 || i > 45) edge.push(l); }
          const on = x.hasAttribute("aria-current"), ink = on ? Math.min(...all) : Math.max(...all), worst = on ? Math.min(...edge) : Math.max(...edge);
          return { at: [r.left, r.top, r.width, r.height], on, contrast: (Math.max(ink, worst) + 0.05) / (Math.min(ink, worst) + 0.05), spread: (Math.max(...edge) + 0.05) / (Math.min(...edge) + 0.05) };
        });
      }, png);
      assert.deepEqual(got.map((x) => x.at), [[16, 60, 60, 44], [76, 60, 60, 44], [136, 60, 60, 44]]);
      assert.deepEqual(got.map((x) => x.on), [false, true, false]);
      got.forEach((x, i) => { if (x.contrast < 7 || x.spread > 1.5) bad.push([colorScheme, name, i, x.contrast.toFixed(1), x.spread.toFixed(2)].join(" ")); });
      await ctx.close();
    }
  } finally { await b.close(); }
  assert.deepEqual(bad, []);
});
