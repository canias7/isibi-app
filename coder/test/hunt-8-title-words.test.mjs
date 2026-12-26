// A SEARCH LINK'S TITLE (bug hunt, 2026-12-26): its entities read once, hex ones too.
import { test } from "node:test";
import assert from "node:assert/strict";
const W = await import("../container/coder-websearch.mjs");

test("H8-4 a title's entities: hex and named ones read, each once", () => {
  const t = (x) => W.titleOf("<title>" + x + "</title>");
  assert.equal(t("What&#x27;s new &#X2014; Docs"), "What's new — Docs");
  assert.equal(t("Using &amp;lt;div&amp;gt;"), "Using &lt;div&gt;");
  assert.equal(t("A &ndash; B &mdash; C &rsquo;d &hellip; &copy; &unknown;"), "A – B — C ’d … © &unknown;");
  assert.equal(t("a &#0; b &#xFFFFFFFF; c"), "a b c");
});
