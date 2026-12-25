// ONE LOOK (2026-12-25): the app has the colours and the font of the website's first page (public/landing.css): white, black and plain
// greys, and DM Sans. This turns cream, beige, navy and bluish greys that a change brings back into plain greys, where they are
// written, and Inter into DM Sans. Colours that mean something stay: red, green, amber, blue, code, the Mates' and Coder's drawings.
//
//   node plain-colours.mjs           changes the files, then makes public/coder-dark.css again; twice changes nothing more
//   node plain-colours.mjs --check   changes nothing; lists what is left and fails if there is any (test/plain-colours-1225.test.mjs)
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { makeDark } from "./make-dark-css.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ls = (dir, re) => readdirSync(path.join(HERE, dir)).filter((f) => re.test(f)).map((f) => dir + "/" + f);
/** The files the app's look is written in. Not here: other companies' logos, people's own pages (src/coder-page-types/, what Coder
 *  writes for them), a cloud computer's own desktop, and the drawings in coder-logo.js. */
export function lookFiles() {
  return [
    ...ls("public", /\.(css|js|html|webmanifest)$/).filter((f) => !/\/(coder-dark\.css|coder-logo\.js)$/.test(f)), "public/icons/coder-logo.svg",
    ...ls("src", /\.mjs$/).filter((f) => !/\/coder-artifact-caps\.mjs$/.test(f)),
    ...ls("desktop", /\.(css|js|html)$/).filter((f) => !/\/browser-pane\.js$/.test(f)),
    ...ls("mobile/www", /\.html$/), "mobile/capacitor.config.json",
  ];
}

const hex2 = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
/** The plain grey as light as this colour (0-255), or null when it is one already or a real colour. */
export function plainGrey(rgb) {
  const [r, g, b] = rgb, x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n;
  if (!d) return null;
  if (r === 13 && g === 27 && b === 42) return 21; // (the old navy: the first page's black)
  const h = 60 * (x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const real = h < 20 || h >= 330 ? d >= 12 // red
    : h < 70 ? d >= 26 || (x >= 250 && d >= 16) || (x < 130 && d >= 8 && d / x >= 0.25) // amber
    : h < 200 ? d >= 10 // green
    : h < 235 ? d > 45 || (n >= 200 && x >= 235 && d >= 20) // blue: not navy, not a bluish grey
    : d >= 10; // violet
  if (real) return null;
  const half = (x + n) / 2;
  if (half > 215) return x >= 250 && half < 251.5 ? 251 : half < 251 ? 251 - (251 - half) * 0.72 : half;
  const y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return 255 * (y <= 0.0031308 ? y * 12.92 : 1.055 * y ** (1 / 2.4) - 0.055);
}
// A dark theme's own surfaces and lines go down with its page (#1b1b1b; a card #262626; a line or what is chosen above that).
function darkGrey(rgb, prop) {
  const y = (Math.max(...rgb) + Math.min(...rgb)) / 2;
  if (y < 0x19 || y > 0x60) return null;
  if (/^--[\w-]*side$/.test(prop)) return 0x20;
  const is = hex2(rgb[0]) + hex2(rgb[1]) + hex2(rgb[2]);
  if (/^(2e2d2b|302f2c)$/.test(is)) return 0x26;
  if (is === "302f2b") return 0x20;
  if (is === "2a2926") return 0x1b; // (the Mates' page and the phone's)
  if (y < 0x20) return 0x1b;
  if (y < 0x29) return 0x26;
  if (y < 0x2c) return 0x1b;
  return y < 0x30 ? 0x2d : y - 6;
}
const TOKEN = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])|rgba?\(\s*\d+[\s,]+\d+[\s,]+\d+/gi;
function colour(t, surface) {
  const f = /^rgb/i.exec(t);
  let v, h = "";
  if (f) v = t.match(/\d+/g).slice(0, 3).map(Number);
  else { h = t.slice(1); if (h.length < 5) h = [...h].map((c) => c + c).join(""); v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); }
  let y = plainGrey(v);
  if (y === null) return t;
  if (surface) y = darkGrey(v, surface) ?? y;
  y = Math.round(y);
  return f ? t.replace(/\d+[\s,]+\d+[\s,]+\d+/, y + ", " + y + ", " + y) : "#" + hex2(y).repeat(3) + h.slice(6);
}
const SURFACE = /^(background|border|outline|column-rule|--)/;
/** One file's text with its cream, navy and Inter gone. */
export function plain(text, file = "x.css") {
  const css = /\.css$/.test(file);
  // Where the text speaks of the dark theme.
  const dark = [];
  for (const m of text.matchAll(/@media\s*\((?:--gf-dark|prefers-color-scheme\s*:\s*dark)\)\s*\{/g)) { let d = 1, i = m.index + m[0].length; while (d && i < text.length) { if (text[i] === "{") d++; else if (text[i] === "}") d--; i++; } dark.push([m.index, i]); }
  for (const m of text.matchAll(/(?:data-theme="?dark|data-theme="light"\]\)|(?:html)?\.dark\b)[^{};]*\{[^{}]*\}/g)) dark.push([m.index, m.index + m[0].length]);
  const notes = css ? [...text.matchAll(/\/\*[\s\S]*?\*\//g)].map((m) => [m.index, m.index + m[0].length]) : [];
  const within = (l, i) => l.some(([a, b]) => i >= a && i < b);
  let out = text.replace(TOKEN, (t, at) => {
    if (within(notes, at)) return t;
    const before = text.slice(Math.max(0, at - 400), at);
    if (/&$/.test(before)) return t; // (&#160; is a letter)
    if (t[0] === "#" && t.length < 6 && !(css && /:[^{}]*$/.test(before))) return t; // (#add in a script is a name)
    if (css && t[0] === "#" && !/[{;][^{}]*:[^{}]*$/.test(before) && !/^[^{}]*:[^{}]*$/.test(before)) return t;
    const prop = within(dark, at) ? (/([\w-]+)\s*:[^:;{}]*$/.exec(before) || [])[1] : "";
    const surface = prop && SURFACE.test(prop) ? prop : "";
    return colour(t, surface);
  });
  const name = css || /\.html$/.test(file) ? '"DM Sans", "DM Sans wait"' : "DM Sans, DM Sans wait";
  out = out.replace(/(font(?:-family)?\s*:[^;{}]*?)(?:"Inter"|'Inter'|\bInter\b)/g, (a, b) => b + name);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes("--check"); let left = 0;
  for (const f of lookFiles()) {
    const file = path.join(HERE, f), was = readFileSync(file, "utf8"), now = plain(was, f);
    if (now === was) continue;
    left++;
    if (!check) { writeFileSync(file, now); console.log("changed " + f); continue; }
    const a = was.split("\n"), b = now.split("\n");
    a.forEach((l, i) => { if (l !== b[i]) console.error(f + ":" + (i + 1) + ": " + l.trim().slice(0, 160)); });
  }
  if (check && left) { console.error("Cream, navy or Inter in " + left + " files: run node plain-colours.mjs"); process.exit(1); }
  if (!check) writeFileSync(path.join(HERE, "public/coder-dark.css"), makeDark());
}
