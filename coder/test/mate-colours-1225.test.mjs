// EACH MATE'S FIGURE IN ITS OWN COLOUR (2026-12-25): the critters of public/gloopy.js, their colours in public/gloopy.css. A person
// tells their Mates apart at a glance; the first Mate's figure and Coder's stay black, as the logo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pub = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const css = pub("gloopy.css"), window = {};
new Function("window", "document", pub("gloopy.js"))(window, undefined);
const tint = (k) => /data-tint="([a-z]+)"/.exec(window.gloopyHTML(20, k))[1];
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("MC1 every critter has one of the eight colours, each colour is used, and the first Mate's and Coder's are black", () => {
  const all = window.gloopyCritters.map(tint);
  assert.equal(window.gloopyTints.length, 8);
  assert.deepEqual([...new Set(all)].sort(), [...window.gloopyTints].sort());
  assert.equal(tint("drip"), "black"); assert.equal(tint(undefined), "black"); assert.equal(tint("coder"), "black");
  // Every name in the lists is a real critter, and in one list only.
  const names = [...pub("gloopy.js").split("const TINTS = {")[1].split("};")[0].matchAll(/: '([^']+)'/g)].flatMap((m) => m[1].split(" "));
  assert.deepEqual([...names].sort(), [...window.gloopyCritters, "coder"].sort());
});

test("MC2 every colour is written for light and dark, and stands out 3 to 1 from the page and from a picked row", () => {
  for (const t of window.gloopyTints.filter((x) => x !== "black")) {
    const light = new RegExp('(?:^|})\\[data-tint="' + t + '"\\]\\{--gt:(#[0-9a-f]{6})\\}', "m").exec(css), dark = new RegExp('html\\[data-theme="dark"\\] \\[data-tint="' + t + '"\\]\\{--gt:(#[0-9a-f]{6})\\}').exec(css);
    assert.ok(light && dark, t);
    for (const on of ["#ffffff", "#e5e5e5"]) assert.ok(ratio(light[1], on) >= 3, t + " on " + on + " " + ratio(light[1], on).toFixed(2));
    for (const on of ["#1a1a1a", "#333333"]) assert.ok(ratio(dark[1], on) >= 3, t + " on " + on + " " + ratio(dark[1], on).toFixed(2));
  }
});

test("MC3 the figures side by side on the first page and the sign-in card are not two of one colour", () => {
  const front = [...pub("index.html").matchAll(/data-critter="([a-z]+)"/g)].map((m) => tint(m[1]));
  assert.ok(front.length >= 3); assert.equal(new Set(front).size, front.length);
  const card = /\[('robot'[^\]]+)\]/.exec(pub("app.js"))[1].match(/[a-z]+/g).map(tint);
  assert.equal(new Set(card).size, card.length);
});
