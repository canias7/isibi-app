// THE CHAT'S OTHER FEATURES (2026-12-22, the feature tests; docs/features/chat.md): how an answer is drawn, adding a picture, naming a
// chat, one "Stopped." a turn, a side question's Esc, /cost and /stats. End to end where it can be (chat-harness.mjs). No model is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chromium, say, sleep, waitFor, gate, withChat, openChat, send, running, idle, seesText, chatText } from "./chat-harness.mjs";

const skip = chromium ? { timeout: 120000 } : { skip: "no browser here", timeout: 120000 };
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const part = (a, b) => { const i = PAGE.indexOf(a); assert.ok(i >= 0, a); return PAGE.slice(i, PAGE.indexOf(b, i + 1) + b.length); };
const prose = new Function(part("  const esc = ", "\n") + part("  function noColor(", "\n  }\n") + part("  function inline(", "\n  }\n") + part("  const SEP_ROW", "\n  function blocks(").replace(/\n  function blocks\($/, "\n") + part("  function blocks(", "\n  }\n") + part("  function prose(", "\n  }\n") + "return prose;");
const md = (t) => prose()(t);
const row = (id) => `.gf-item[data-chat="${id}"]`;
const names = (p) => p.evaluate(() => [...document.querySelectorAll(".gf-item[data-chat] .gf-item-t")].map((x) => x.textContent));

test("CF1 a code block is one block whatever its first line says, however it is fenced, and not ended yet", () => {
  const pre = (c) => '<pre class="cd-pre">' + c + "</pre>";
  assert.equal(md("```c++\nint a;\n```\nend"), pre("int a;") + "<p>end</p>");
  assert.equal(md('```ts title="a.ts"\nlet a;\n```'), pre("let a;"));
  assert.equal(md("~~~\nx\n~~~"), pre("x"));
  assert.equal(md("````md\n```js\n1\n```\n````\nz"), pre("```js\n1\n```") + "<p>z</p>");
  assert.equal(md("1. a\n\n   ```sh\n   ls\n     x\n   ```"), "<ol><li>a</li></ol>" + pre("ls\n  x"));
  assert.equal(md("```js\nlet a"), pre("let a"));
  assert.equal(md("Here: ```js\nx\n```"), "<p>Here:</p>" + pre("x"));
  assert.equal(md("one ```inline``` two"), "<p>one <code>inline</code> two</p>");
  assert.equal(md("``a`b``"), "<p><code>a`b</code></p>");
});

test("CF2 headings, lists inside lists, quotes, lines across, to-do boxes, italics and struck words show as such", () => {
  assert.equal(md("## T\ntext\n###### U"), "<h4>T</h4><p>text</p><h4>U</h4>");
  assert.equal(md("- a\n  - b\n    - c\n  - d\n- e"), "<ul><li>a<ul><li>b<ul><li>c</li></ul></li><li>d</li></ul></li><li>e</li></ul>");
  assert.equal(md("1. a\n   - s\n2. b"), "<ol><li>a<ul><li>s</li></ul></li><li>b</li></ol>");
  assert.equal(md("> q **b**\n> - x\nafter"), "<blockquote><p>q <b>b</b></p><ul><li>x</li></ul></blockquote><p>after</p>");
  assert.equal(md("a\n---\nb"), "<p>a</p><hr><p>b</p>");
  assert.equal(md("- [ ] a\n- [x] b"), "<ul><li>☐ a</li><li>☑ b</li></ul>");
  assert.equal(md("*it* and _un_, ~~no~~"), "<p><i>it</i> and <i>un</i>, <s>no</s></p>");
  assert.equal(md("2*3*4 *.js and *.ts, a_b_c, __init__"), "<p>2*3*4 *.js and *.ts, a_b_c, __init__</p>", "sums, file patterns and names keep their marks");
});

test("CF3 this computer's own pages are links; other http addresses and scripts are not; strange text neither breaks nor slows it", () => {
  assert.match(md("Open http://localhost:3000."), /<a href="http:\/\/localhost:3000" target="_blank" rel="noopener">http:\/\/localhost:3000<\/a>\./);
  assert.match(md("[app](http://127.0.0.1:80/x?y=1)"), /<a href="http:\/\/127\.0\.0\.1:80\/x\?y=1"/);
  assert.doesNotMatch(md("http://evil.com http://localhost.evil.com [x](http://evil.com) [y](javascript:alert(1))"), /<a /);
  assert.doesNotMatch(md("> <img src=x onerror=alert(1)>\n- a\n  - <script>x</script>\n\n~~<b>~~ *<i>*"), /<img|<script|<b>|<i><i>/);
  const t = Date.now();
  for (const x of ["- a\n  - b\n".repeat(20000), "*".repeat(50000), "`".repeat(50000), "_a ".repeat(30000), "~~a".repeat(30000), "* ".repeat(50000) + "x", ("> ".repeat(30) + "q\n").repeat(500)]) md(x);
  assert.ok(Date.now() - t < 5000, "took " + (Date.now() - t) + " ms");
});

test("CF4 a picture still being read when another chat is opened goes to the chat it was added in", skip, async () => {
  await withChat(async () => say("ok"), async ({ p, errors }) => {
    await openChat(p, "shop", "Fixed the cart total.");
    await p.evaluate(() => { const F = window.FileReader; window.FileReader = class extends F { readAsDataURL(b) { setTimeout(() => super.readAsDataURL(b), 1200); } }; });
    await p.evaluate(async () => {
      const c = document.createElement("canvas"); c.width = c.height = 20; c.getContext("2d").fillRect(0, 0, 20, 20);
      const blob = await new Promise((ok) => c.toBlob(ok, "image/png")), dt = new DataTransfer(); dt.items.add(new File([blob], "a.png", { type: "image/png" }));
      document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    const pics = () => p.evaluate(() => document.querySelectorAll("#cdLog ~ * img[src^='data:'], form img[src^='data:']").length);
    await openChat(p, "blog", "Wrote it."); await sleep(2500);
    assert.equal(await pics(), 0, "not in the chat opened meanwhile");
    await openChat(p, "shop", "Fixed the cart total."); await sleep(300);
    assert.equal(await pics(), 1, "in its own");
    assert.deepEqual(errors, []);
  });
});

test("CF5 a name of 80 characters keeps its last emoji whole, and a name saved slowly never lands on another chat", skip, async () => {
  await withChat(async () => say("ok"), async ({ p, state, asked, SHOP, BLOG, errors }) => {
    await openChat(p, "shop", "Fixed the cart total.");
    await send(p, "/rename " + "N".repeat(79) + "😀tail"); await seesText(p, "Session renamed to:");
    const sent = asked.filter(([m, u, b]) => m === "POST" && u.endsWith("/" + SHOP) && b && b.title).at(-1)[2].title;
    assert.equal(sent, "N".repeat(79) + "😀");
    const g = gate(); state.onApi = async (m, u) => { if (m === "POST" && u.pathname.endsWith("/" + SHOP)) await g.wait; return null; };
    await send(p, "/rename Cart work"); await sleep(300);
    await openChat(p, "blog", "Wrote it."); g.open(); await sleep(800);
    assert.deepEqual((await names(p)).sort(), ["Cart work", "Write the post"]);
    assert.equal(await p.evaluate(() => document.querySelector("#gfApp").innerText.includes("Session renamed")), false);
    assert.deepEqual(errors, []);
  });
});

test("CF6 one \"Stopped.\" a turn, also when the last look at the turn comes back late", skip, async () => {
  const g = gate();
  await withChat(async () => { await g.wait; return say("late"); }, async ({ p, D, errors }) => {
    await openChat(p, "shop", "Fixed the cart total."); await send(p, "Start"); await running(p); await waitFor(() => D.seen.length > 0);
    // (The look that is on its way when Stop is pressed is answered with what the runner says after the stop.)
    await p.evaluate(() => { const l = window.gofartherDesktop.local, was = l.call; let held = false; l.call = async (o) => {
      if (o.method === "GET" && /^\/state/.test(o.path) && !held && !window.__stopped) { held = true; for (let i = 0; i < 100 && !window.__stopped; i++) await new Promise((ok) => setTimeout(ok, 20)); await new Promise((ok) => setTimeout(ok, 150)); return was(o); }
      const r = was(o); if (/^\/stop/.test(o.path)) r.then(() => { window.__stopped = true; }); return r; }; });
    await sleep(700); await p.press("#cdIn", "Escape"); await idle(p); await sleep(1200);
    assert.equal((await chatText(p)).split("Stopped.").length - 1, 1, await chatText(p));
    assert.deepEqual(errors, []);
  });
  g.open();
});

test("CF7 Esc closes an open side question first, from the message box too, and Coder goes on; the next Esc stops", skip, async () => {
  const g = gate();
  await withChat(async () => { await g.wait; return say("done now"); }, async ({ p, D, errors }) => {
    await openChat(p, "shop", "Fixed the cart total."); await send(p, "Start"); await running(p); await waitFor(() => D.seen.length > 0);
    await send(p, "/btw why?"); await seesText(p, "Aside: 42.");
    await p.focus("#cdIn"); await p.keyboard.press("Escape"); await sleep(500);
    assert.equal(await p.locator("[data-btw-box]").count(), 0, "the side question is closed");
    assert.ok(await p.locator("#cdStop, .cd-stop").count(), "Coder goes on");
    await p.keyboard.press("Escape"); await seesText(p, "Stopped."); await idle(p);
    assert.deepEqual(errors, []);
  });
  g.open();
});

test("CF8 /cost and /stats are /usage's other names, and never go to the model", skip, async () => {
  await withChat(async () => say("ok"), async ({ p, D, errors }) => {
    await openChat(p, "shop", "Fixed the cart total.");
    for (const c of ["/usage", "/cost", "/stats"]) { const n = async () => (await chatText(p)).split("No loops have run").length; await send(p, c); await seesText(p, "No loops have run"); assert.ok(await n() > 1, c); await send(p, "/copy 0"); await seesText(p, "Usage: /copy"); }
    assert.equal(D.seen.length, 0);
    await p.fill("#cdIn", "/cost"); await sleep(300);
    assert.match(await p.evaluate(() => [...document.querySelectorAll("[data-slash]")].map((x) => x.textContent).join("|")), /\/usage/);
    assert.deepEqual(errors, []);
  });
});
