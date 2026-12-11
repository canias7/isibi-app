// THE DESKTOP APP OPENS ON THE SIGN-IN BOX ONLY (owner, 2026-12-11): public/app.js and app.css.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/app.css", import.meta.url), "utf8");

test("DS1: the desktop app is detected by its browser name or window.gofartherDesktop, and marks the page", () => {
  assert.match(js, /const inDesktop = \/GoFartherDesktop\\\/\/\.test\(navigator\.userAgent\) \|\| !!window\.gofartherDesktop;/);
  assert.match(js, /if \(inDesktop\) document\.documentElement\.classList\.add\('gf-desktop'\)/);
});

test("DS2: signed out in the desktop app (also after signing out), the gate opens straight on the sign-in card", () => {
  const gate = js.slice(js.indexOf("function showGate()"), js.indexOf("function openSignin()"));
  assert.match(gate, /if \(inDesktop\) \{ step = 1; openSignin\(\); return; \}/);
  assert.match(js, /location\.href = '\/';/); // sign-out reloads into showGate
});

test("DS3: in the desktop app the top bar, downloads and ask box are hidden; the card shows", () => {
  assert.match(css, /\.gf-desktop \.gf-top, \.gf-desktop \.gf-dlrow, \.gf-desktop \.gf-ask \{ display: none !important; \}/);
  assert.match(css, /\.gf-desktop \.gf-gate \.gf-card \{ display: flex; \}/);
});

test("DS4: a normal browser keeps the landing page (rules only under .gf-desktop)", () => {
  assert.match(css, /\.gf-gate:not\(\.signing\) \.gf-card \{ display: none; \}/);
  for (const line of css.split("\n").filter((l) => l.includes("gf-desktop"))) assert.ok(line.trim().startsWith(".gf-desktop") || line.startsWith("/*"), line);
});

test("DS5: the desktop gate rule never overrides hidden (signed in, the gate stays hidden)", () => {
  assert.match(css, /\.gf-desktop \.gf-gate:not\(\[hidden\]\) \{/);
  assert.doesNotMatch(css, /\.gf-desktop \.gf-gate \{/);
});
