// HELPER CHAT LINES (live test 2026-12-07): a helper's card Allowed once draws nothing, and used to leave an empty
// "From helper <name>" line behind, repeated; a page published from a type said "Started “title”" instead of "Published".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const qs = readFileSync(new URL("../container/coder-page-quickstart.mjs", import.meta.url), "utf8");

const src = /function permFrom\(e, h\) \{[\s\S]*?\n  \}/.exec(page)[0];
const permFrom = new Function("GLOOPY", "esc", src + "\nreturn permFrom;")(false, (x) => String(x));

test("HL1 a helper's card that draws nothing gets no empty From helper line", () => {
  assert.equal(permFrom({ agent: "Publish fruit data page" }, ""), "");
});

test("HL2 a helper's card that draws still names the helper", () => {
  const h = permFrom({ agent: "Publish fruit data page" }, '<div class="cd-perm">x</div>');
  assert.equal(h, '<div class="cd-perm"><div class="cd-perm-from">From helper Publish fruit data page</div>x</div>');
});

test("HL3 a page's first publish says Published, a later one Updated", () => {
  assert.match(qs, /\(r\.version > 1 \? "Updated “" : "Published “"\)/);
  assert.doesNotMatch(qs, /"Started “"/);
});
