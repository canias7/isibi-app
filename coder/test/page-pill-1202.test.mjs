// THE PAGE PILL (owner's pick A, 2026-12-02; Claude Code's ⧉ button): under the message box, above the model row, one pill
// "⧉ <newest page's title>" when the open chat has published a page; it opens that page as the card's Open in chat does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const src = JS.slice(JS.indexOf("function pagePillHTML()"), JS.indexOf("// EACH PAGE ITS OWN LINK (owner, 2026-11-30)"));
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const pageLinkOk = (u) => /^https:\/\/[^/\s]+\/page\/[A-Za-z0-9]{22}$/.test(String(u || ""));
const make = (S) => new Function("S", "esc", "pageLinkOk", src + "; return pagePillHTML();")(S, esc, pageLinkOk);
const L1 = "https://gofarther.dev/page/" + "a".repeat(22), L2 = "https://gofarther.dev/page/" + "b".repeat(22);

test("no pill in a chat with no pages, or with no chat open", () => {
  assert.equal(make({ project: { id: "c1" }, events: [{ type: "user", text: "hi" }, { type: "done", text: "ok" }] }), "");
  assert.equal(make({ project: null, events: [{ type: "page", id: "p1", title: "X" }] }), "");
});

test("the pill shows the newest page's title and opens its own link", () => {
  const h = make({ project: { id: "c1" }, events: [{ type: "page", id: "p1", title: "Q4 launch plan", artifact: true, pageLink: L1 }, { type: "page", id: "p2", title: "Launch budget", artifact: true, pageLink: L2 }] });
  assert.match(h, /class="cd-pagepill"/);
  assert.match(h, /⧉/);
  assert.match(h, /cd-pagepill-t">Launch budget</);
  assert.ok(h.includes('data-page-win="' + L2 + '"'));
  assert.doesNotMatch(h, /Q4 launch plan/);
  assert.equal((h.match(/class="cd-pagepill"/g) || []).length, 1, "one pill only");
});

test("it updates when a newer page is published, and asks for the link when a card has none (Gloopy's pages too)", () => {
  const S = { project: { id: "c1" }, events: [{ type: "page", id: "p1", title: "Old", artifact: true, pageLink: L1 }] };
  assert.match(make(S), /Old/);
  S.events.push({ type: "page", id: "g9", title: "Gloopy <page>" });
  const h = make(S);
  assert.ok(h.includes('data-page-winid="g9"'));
  assert.match(h, /Gloopy &lt;page&gt;/);
});

test("it sits between the box and the model row, uses the Open in chat handler, and looks like mock A", () => {
  assert.match(JS, /pagePillHTML\(\) \+\s*'<div class="cd-picks">'/);
  assert.match(JS, /const PAGE_BTN = '\[data-page-win\],\[data-page-winid\]/);
  assert.match(CSS, / \.cd-pagepill\{[^}]*border-radius:999px[^}]*background:#fff[^}]*font-weight:600/);
  assert.match(CSS, / \.cd-pagepill\{[^}]*font-family:inherit/);
});
