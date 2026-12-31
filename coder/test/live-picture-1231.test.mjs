// The live picture of a Mate's browser on a card is written into the page as the other live pictures are: as text. 2026-12-31.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
test("the card's live picture is written as text, as the window's and the small one's are", () => {
  const at = ui.indexOf("  function hoScreen("), end = ui.indexOf("\n  }\n", at);
  assert.ok(at > 0 && end > at);
  const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const show = (shot) => new Function("S", "esc", "me", "meH", "meSay", ui.slice(at, end + 4) + "\nreturn hoScreen();")({ webOK: true, web: { shot } }, esc, () => "Mate", () => "Mate", (x) => x);
  assert.equal(show("data:image/jpeg;base64,AA+/="), '<div class="cd-ho-screen"><img id="cdHoImg" src="data:image/jpeg;base64,AA+/=" alt="Mate’s browser, live"></div>');
  assert.equal(show('data:image/jpeg;base64,A"B<i>').match(/src="([^"]*)"/)[1], "data:image/jpeg;base64,A&quot;B&lt;i&gt;");
  // Every place that puts a live picture into the page's HTML does the same.
  for (const m of ui.matchAll(/<img id="cd(?:Ho|Web)Img" src="' \+ ([^+]+) \+/g)) assert.match(m[1].trim(), /^esc\((?:w|S\.web)\.shot\)$/);
});
