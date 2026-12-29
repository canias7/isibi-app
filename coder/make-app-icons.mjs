// THE APP'S ICONS (2026-12-27): Go Farther's arrow, the one after its name on the front page, white on near black, for the phone and
// desktop apps, the browser's tab and the stores. (Coder's </_ is Coder's own mark: public/icons/coder-logo.svg.) Draws every size of
// it from the shapes below. From coder/: node make-app-icons.mjs
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";

export const TILE = "#111111", INK = "#ffffff";
/** The arrow, `size` of 100 across its tile, in the middle. The same path as #lpAr in public/index.html, a little bolder for small sizes. */
export const arrow = (size = 46, ink = INK) => `<svg x="${50 - size / 2}" y="${50 - size / 2}" width="${size}" height="${size}" viewBox="0 0 24 24" overflow="visible"><path d="M2 22 22 2M9 2h13v13" fill="none" stroke="${ink}" stroke-width="2.6"/></svg>`;
export const mark = ({ r = 22, size = 46, tile = TILE } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${tile ? `<rect width="100" height="100" rx="${r}" fill="${tile}"/>` : ""}${arrow(size)}</svg>`;

const RES = "mobile/android/app/src/main/res/", IOS = "mobile/ios/App/App/Assets.xcassets/";
const DENSE = [["mdpi", 1], ["hdpi", 1.5], ["xhdpi", 2], ["xxhdpi", 3], ["xxxhdpi", 4]];
/** Every file: its size, and what is in it. `clear`: with see-through parts. */
export const FILES = [
  { f: "public/icons/favicon-32.png", w: 32, svg: mark({ size: 58 }), clear: true },
  { f: "public/icons/favicon-96.png", w: 96, svg: mark({ size: 54 }), clear: true },
  { f: "public/icons/apple-touch-icon.png", w: 180, svg: mark({ r: 0 }) },
  { f: "public/icons/icon-192.png", w: 192, svg: mark(), clear: true },
  { f: "public/icons/icon-512.png", w: 512, svg: mark(), clear: true },
  { f: "public/icons/icon-maskable-512.png", w: 512, svg: mark({ r: 0, size: 38 }) },
  { f: "desktop/build/icon.png", w: 1024, svg: mark(), pad: 100, clear: true },
  { f: "mobile/store/icon-512.png", w: 512, svg: mark({ r: 0 }) },
  { f: IOS + "AppIcon.appiconset/AppIcon-512@2x.png", w: 1024, svg: mark({ r: 0 }) },
  ...["", "-1", "-2"].map((n) => ({ f: IOS + "Splash.imageset/splash-2732x2732" + n + ".png", w: 2732, h: 2732, on: "#fbfbfb", at: 436, svg: mark() })),
  ...DENSE.flatMap(([d, k]) => [
    { f: RES + "mipmap-" + d + "/ic_launcher.png", w: 48 * k, svg: mark({ r: 0 }) },
    { f: RES + "mipmap-" + d + "/ic_launcher_round.png", w: 48 * k, svg: mark({ r: 50, size: 42 }), clear: true },
    { f: RES + "mipmap-" + d + "/ic_launcher_foreground.png", w: 108 * k, svg: mark({ size: 31, tile: "" }), clear: true },
  ]),
  ...[["mdpi", 320, 480], ["hdpi", 480, 800], ["xhdpi", 720, 1280], ["xxhdpi", 960, 1600], ["xxxhdpi", 1280, 1920]].flatMap(([d, a, b]) => [
    { f: RES + "drawable-port-" + d + "/splash.png", w: a, h: b, on: "#fbfbfb", at: Math.round(a * 0.16), svg: mark() },
    { f: RES + "drawable-land-" + d + "/splash.png", w: b, h: a, on: "#fbfbfb", at: Math.round(a * 0.16), svg: mark() },
  ]),
  { f: RES + "drawable/splash.png", w: 480, h: 320, on: "#fbfbfb", at: 51, svg: mark() },
];

if (import.meta.url === "file://" + process.argv[1]) {
  const pw = [process.env.PLAYWRIGHT_DIR, "/opt/node22/lib/node_modules"].filter(Boolean).map((d) => { try { return createRequire(d + "/")("playwright"); } catch { return null; } }).find(Boolean);
  const b = await pw.chromium.launch(), p = await b.newPage(), here = (f) => new URL(f, import.meta.url);
  for (const x of FILES) {
    const w = x.w, h = x.h || w, s = x.at || w - 2 * (x.pad || 0);
    await p.setViewportSize({ width: w, height: h });
    await p.setContent(`<style>html,body{margin:0;background:${x.on || (x.clear ? "transparent" : TILE)}}div{position:fixed;left:${(w - s) / 2}px;top:${(h - s) / 2}px;width:${s}px;height:${s}px}div>svg{display:block;width:100%;height:100%}</style><div>${x.svg}</div>`);
    // (Without see-through parts the file is plain RGB: Apple refuses an app icon that has them.)
    writeFileSync(here(x.f), await p.screenshot({ omitBackground: !!x.clear }));
  }
  // /favicon.ico, asked for by browsers and search engines on a page that names no icon: 16, 32 and 48 in one file.
  const ico = [];
  for (const w of [16, 32, 48]) {
    await p.setViewportSize({ width: w, height: w });
    await p.setContent(`<style>html,body{margin:0;background:transparent}body>svg{display:block;width:${w}px;height:${w}px}</style>${mark({ size: 58 })}`);
    ico.push({ w, png: await p.screenshot({ omitBackground: true }) });
  }
  const head = Buffer.alloc(6 + 16 * ico.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(ico.length, 4);
  ico.reduce((at, { w, png }, i) => { const o = 6 + 16 * i; head[o] = head[o + 1] = w; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); return at + png.length; }, head.length);
  writeFileSync(here("public/favicon.ico"), Buffer.concat([head, ...ico.map((x) => x.png)]));
  // The Galaxy Store's wide picture: the arrow beside the name.
  await p.setViewportSize({ width: 1200, height: 675 });
  const font = readFileSync(here("public/landing/dm-sans.woff2")).toString("base64");
  await p.setContent(`<style>@font-face{font-family:D;font-weight:100 1000;src:url(data:font/woff2;base64,${font})}body{margin:0;height:675px;background:${TILE};display:flex;align-items:center;justify-content:center;gap:56px;color:#fff;font-family:D,Inter,sans-serif}i{display:block;width:150px;height:150px}b{display:block;font-size:92px;font-weight:650;letter-spacing:-.045em;line-height:1.1}span{font-size:34px;color:#c9c9c9}</style><i>${mark({ size: 88, tile: "" })}</i><div><b>Go Farther</b><span>AI that does your tasks and codes</span></div>`);
  await p.evaluate(() => document.fonts.ready); writeFileSync(here("mobile/store/hero-1200x675.png"), await p.screenshot());
  await b.close(); console.log(FILES.length + 2 + " pictures drawn");
}
