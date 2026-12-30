// CODER WITH THE KEYBOARD ONLY, BIG TEXT, A SCREEN READER, HIGH CONTRAST AND LESS MOTION (2026-12-22;
// docs/features/keyboard-access.md; coder-keys.js, coder-keys.css). The real page in a real browser, with real key presses and a
// made-up app and server. (PAGE_PUBLIC: another copy of coder/public, to see a test fail on the page as it was.)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium, skip, site } from "./changes-terminal-harness.mjs";
import { chatPage } from "./floatcards-1216-page.mjs";
import { misfits } from "./phone-site.mjs";

let b = null;
before(async () => { if (chromium) b = await chromium.launch(); });
after(async () => { if (b) await b.close(); });

const PAGES = ["pages", "schedule", "plugins", "connectors", "memory", "settings", "profile", "permissions"];
const go = async (p, h) => { await p.evaluate((d) => window.dispatchEvent(new CustomEvent("gf:route", { detail: d })), h); await p.waitForFunction(() => window.CoderPage.cur, null, { timeout: 15000 }); await p.waitForTimeout(500); }; // (a busy computer can take longer than half a second to draw a page)
const at = (p) => p.evaluate(() => { const e = document.activeElement; return !e || e === document.body ? "nothing" : e.id ? "#" + e.id : e.tagName.toLowerCase() + "." + String(e.className).split(" ")[0]; });
const inside = (p, sel) => p.evaluate((s) => { const x = [...document.querySelectorAll(s)].find((e) => e.getClientRects().length); return !!x && x.contains(document.activeElement); }, sel);
const press = async (p, ...keys) => { for (const k of keys) { await p.keyboard.press(k); await p.waitForTimeout(180); } };
const say = async (p, name) => { await p.fill("#cdIn", name); await p.keyboard.press("Enter"); await p.waitForTimeout(1500); };
/** A key pressed on another keyboard: the letter it types there, and its place. */
const key = (p, o) => p.evaluate((o) => { const { graph, ...i } = o, e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, modifierAltGraph: !!graph, ...i }); (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented; }, o);
const chatOn = (p) => p.evaluate(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project ? S.project.id : ""; });

test("KA1 what the keyboard opens gets the keyboard, and Esc gives it back: every page, menu and window", skip, async () => {
  const { p, ctx, open, errors } = await site(b);
  await open("local-one");
  const bad = [];
  for (const [from, box] of [["#cdSidePages", ".cd-page"], ["#cdSideSchedule", ".cd-page"], ["#cdSidePlugins", ".cd-page"], ["#cdSideMemory", ".cd-page"], ["#cdSideMore", "[role=menu]"], ["#gfGear", ".cd-set-page"],
    ["#cdModelEff", "[role=menu]"], ["#cdPlanSw", "[role=menu]"], ["#cdDirChip", "[role=menu]"], ["#cdCtxChip", "[role=dialog]"], ["#cdShare", ".cd-sure"]]) {
    await p.focus(from); await press(p, "Enter"); await p.waitForTimeout(250);
    if (!(await inside(p, box))) bad.push(from + ": opened, but the keyboard is on " + (await at(p)));
    await press(p, "Escape"); await p.waitForTimeout(150);
    if (await p.evaluate((s) => [...document.querySelectorAll(s)].some((e) => e.getClientRects().length), box)) bad.push(from + ": Esc left it open");
    if ((await at(p)) !== from) bad.push(from + ": closed, the keyboard is on " + (await at(p)));
  }
  assert.deepEqual(bad, []); assert.deepEqual(errors, []);
  await ctx.close();
});

test("KA1a Esc goes back to the chat from every page", skip, async () => {
  const { p, ctx } = await site(b), stay = [];
  for (const h of [...PAGES, "activity"]) { await go(p, h); await p.evaluate(() => document.activeElement && document.activeElement.blur()); await press(p, "Escape"); if (await p.evaluate(() => !!window.CoderPage.cur)) { stay.push(h); await p.evaluate(() => window.CoderPage.close()); } }
  assert.deepEqual(stay, []);
  await ctx.close();
});

test("KA1b Esc pressed the very moment a question opens on a page closes the question, not the page", skip, async () => {
  const { p, ctx } = await site(b);
  await go(p, "pages");
  await p.evaluate(() => {
    const w = document.createElement("div"); w.className = "cd-sure"; w.id = "kaQ"; w.innerHTML = '<div class="cd-sure-box" role="dialog" aria-modal="true"><button>Yes</button></div>'; document.body.append(w);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && w.isConnected) w.remove(); }, { once: true });
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  });
  await p.waitForTimeout(300);
  assert.equal(await p.locator("#kaQ").count(), 0); assert.equal(await p.evaluate(() => !!window.CoderPage.cur), true, "the page stays");
  await ctx.close();
});

test("KA2 Tab stays in a window that covers the page, and leaves a menu by closing it; the arrows move in a menu", skip, async () => {
  const { p, ctx, open } = await site(b);
  await open("local-one");
  await p.focus("#cdShare"); await press(p, "Enter");
  for (const k of ["Tab", "Shift+Tab"]) for (let i = 0; i < 9; i++) { await p.keyboard.press(k); assert.ok(await inside(p, ".cd-sure"), k + " " + i + " left the window: " + (await at(p))); }
  await press(p, "Escape");
  await p.focus("#cdPlanSw"); await press(p, "Enter");
  const first = await p.evaluate(() => document.activeElement.textContent);
  await press(p, "ArrowDown"); const second = await p.evaluate(() => document.activeElement.textContent);
  assert.notEqual(second, first);
  await press(p, "ArrowUp"); assert.equal(await p.evaluate(() => document.activeElement.textContent), first);
  await press(p, "End", "Tab");
  assert.equal(await p.evaluate(() => [...document.querySelectorAll("[role=menu]")].filter((e) => e.getClientRects().length).length), 0);
  assert.equal(await at(p), "#cdPlanSw");
  await ctx.close();
});

test("KA3 opening a chat puts the keyboard in its message box; the first Tab offers it, past the sidebar", skip, async () => {
  const { p, ctx } = await site(b);
  await p.focus('.gf-item[data-chat="local-two"]'); await press(p, "Enter"); await p.waitForTimeout(600);
  assert.equal(await chatOn(p), "local-two"); assert.equal(await at(p), "#cdIn");
  await p.evaluate(() => { document.activeElement.blur(); window.getSelection().removeAllRanges(); });
  await p.focus(".gf-skip"); assert.equal(await p.evaluate(() => document.body.firstElementChild === document.activeElement), true);
  await press(p, "Enter"); assert.equal(await at(p), "#cdIn");
  await ctx.close();
});

test("KA4 a shortcut goes by its letter, not its place: French, German, Russian and AltGr", skip, async () => {
  const { p, ctx, open } = await site(b); // (a Mac: the main key is Cmd)
  await open("local-one");
  assert.equal(await key(p, { key: "z", code: "KeyW", metaKey: true }), false); await p.waitForTimeout(250);
  assert.equal(await chatOn(p), "local-one", "French Cmd+Z undoes typing; it doesn't close the chat");
  await key(p, { key: "-", code: "Slash", metaKey: true }); await p.waitForTimeout(250);
  assert.equal(await p.locator(".cd-keys-wrap").count(), 0, "German Cmd+- makes the page smaller; it doesn't open the shortcuts");
  await key(p, { key: "/", code: "Digit7", metaKey: true, shiftKey: true }); await p.waitForTimeout(250);
  assert.equal(await p.locator(".cd-keys-wrap").count(), 1, "German Cmd+/ is Cmd+Shift+7");
  await press(p, "Escape");
  await key(p, { key: "ц", code: "KeyW", metaKey: true }); await p.waitForTimeout(400);
  assert.equal(await chatOn(p), "", "Russian: the key in W's place closes the chat");
  // (On Windows, where AltGr is Ctrl+Alt: typing { on the new-chat screen.)
  await p.evaluate(() => { const S = window.CoderView._state; if (S.local && S.local.info) S.local.info.platform = "win32"; });
  assert.equal(await key(p, { key: "{", code: "Digit7", ctrlKey: true, altKey: true, graph: true }), false, "AltGr+7 types {");
  assert.equal(await key(p, { key: "}", code: "Digit0", altKey: true, graph: true }), false, "AltGr+0 types }");
  assert.equal(await key(p, { key: "0", code: "Digit0", altKey: true }), true, "Alt+0 is the shortcut");
  await ctx.close();
});

test("KA5 Esc with a menu open closes the menu: Coder goes on, and an approval isn't answered", skip, async () => {
  const { p, ctx } = await chatPage(b);
  await say(p, "perm");
  await p.focus("#cdModelEff"); await press(p, "Enter", "Escape");
  assert.equal(await p.locator(".cd-perm.is-live").count(), 1);
  assert.equal(await p.evaluate(() => window.CoderView._state.running), true);
  assert.equal(await at(p), "#cdModelEff");
  await ctx.close();
});

test("KA6 a screen reader hears an approval at once, a whole answer once, and nothing when a chat is opened", skip, async () => {
  const { p, ctx } = await chatPage(b);
  await p.evaluate(() => { window.__heard = []; for (const id of ["gfSay", "gfSayNow"]) new MutationObserver(() => { const t = document.getElementById(id).shadowRoot.textContent; if (t) window.__heard.push(id + ": " + t); }).observe(document.getElementById(id).shadowRoot.firstChild, { childList: true }); });
  await say(p, "perm");
  let heard = await p.evaluate(() => window.__heard.splice(0));
  assert.equal(heard.filter((x) => /^gfSayNow: Coder needs you: .*notes\.txt/.test(x)).length, 1, heard.join(" | "));
  await p.evaluate(() => { const S = window.CoderView._state; S.events.push({ type: "text", text: "**Done.** See [the file](https://a.test/x).\n\n```js\nsecretCode()\n```", at: Date.now() }); });
  await p.focus("#cdModelEff"); await press(p, "Enter", "Escape", "Enter", "Escape"); // (redraws)
  heard = await p.evaluate(() => window.__heard.splice(0));
  assert.deepEqual(heard, ["gfSay: Coder: Done. See the file. (code)"]);
  assert.equal(await p.evaluate(() => [...document.querySelectorAll("#cdLog [aria-live], #cdLog [role=log]")].filter((e) => e.closest(".cd-ai")).length), 0);
  await ctx.close();
});

test("KA6b in the / list the message box says which command the arrows are on", skip, async () => {
  const { p, ctx } = await chatPage(b);
  await p.focus("#cdIn"); await p.keyboard.type("/re"); await p.waitForTimeout(300);
  const on = () => p.evaluate(() => { const i = document.getElementById("cdIn"), e = document.getElementById(i.getAttribute("aria-activedescendant") || "none"); return e ? [e.getAttribute("role"), e.getAttribute("aria-selected"), e.classList.contains("on"), e.textContent] : []; });
  const one = await on(); await press(p, "ArrowDown"); const two = await on();
  assert.deepEqual([one.slice(0, 3), two.slice(0, 3)], [["option", "true", true], ["option", "true", true]]); assert.notEqual(one[3], two[3]);
  await p.fill("#cdIn", ""); await p.waitForTimeout(200); assert.equal(await p.getAttribute("#cdIn", "aria-activedescendant"), null);
  await ctx.close();
});

test("KA7 in the accessibility tree: the chat's name is a heading, messages say whose they are, and everything to press has a name", skip, async () => {
  const { p, ctx, open } = await site(b);
  await open("local-one");
  const c = await ctx.newCDPSession(p);
  const tree = async () => (await c.send("Accessibility.getFullAXTree")).nodes.filter((n) => !n.ignored).map((n) => ({ role: (n.role || {}).value, name: String((n.name || {}).value || "").trim() }));
  let t = await tree();
  assert.ok(t.some((n) => n.role === "heading" && n.name === "Chat one"));
  const all = t.map((n) => n.name).join("\n");
  assert.match(all, /You said:/); assert.match(all, /Coder said:/);
  const nameless = [];
  for (const h of ["", ...PAGES]) { if (h) await go(p, h); t = await tree(); for (const n of t) if (/^(button|link|checkbox|switch|radio|textbox|searchbox|combobox|menuitem|tab|slider)$/.test(n.role) && !n.name) nameless.push((h || "chat") + ": a " + n.role); }
  assert.deepEqual(nameless, []);
  await ctx.close();
});

test("KA8 the keyboard's place is always marked: every button on every screen, in both looks", skip, async () => {
  for (const theme of ["light", "dark"]) {
    const { p, ctx, open } = await site(b, { theme });
    await open("local-one"); await p.keyboard.press("Tab");
    const bare = new Set();
    for (const h of ["", ...PAGES]) {
      if (h) await go(p, h);
      const q = await p.evaluate(() => { const out = []; for (const e of document.querySelectorAll("button, a[href], summary, [role=button], input[type=checkbox], input[type=radio]")) { if (e.disabled || e.tabIndex < 0 || !e.checkVisibility()) continue; e.focus({ focusVisible: true }); if (document.activeElement !== e) continue; const s = getComputedStyle(e, e.matches(".cl-pill .cd-title-bar") ? "::after" : null), n = e.nextElementSibling && getComputedStyle(e.nextElementSibling); /* (a chat's name: the line goes round the whole pill, 2026-12-30) */ if (!(s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1.5) && !(n && n.outlineStyle !== "none" && parseFloat(n.outlineWidth) >= 1.5)) out.push(e.id || String(e.className) || e.tagName); } return out; });
      q.forEach((x) => bare.add(x));
    }
    assert.deepEqual([...bare], [], theme);
    await ctx.close();
  }
});

/** Words whose colour is too close to what is behind them (4.5 to 1; 3 to 1 for big ones and for signs like ⋯): plain grounds only. */
const faint = (p) => p.evaluate(() => {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] === undefined ? 1 : m[3] }; };
  const lum = (c) => [c.r, c.g, c.b].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const over = (a, z) => ({ r: a.r * a.a + z.r * (1 - a.a), g: a.g * a.a + z.g * (1 - a.a), b: a.b * a.a + z.b * (1 - a.a), a: 1 });
  const out = new Set(), w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const e = n.parentElement; if (!n.data.trim() || !e || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || e.closest("svg, .xterm, .gf-sr, [aria-hidden=true], :disabled, [aria-disabled=true]")) continue;
    const r = e.getBoundingClientRect(); if (r.width < 3 || r.height < 3) continue;
    const s = getComputedStyle(e), stack = []; let ok = true, dim = 1; // (half see-through words count as they look; under .7 it is a mark for off, or on its way in)
    for (let q = e; q; q = q.parentElement) { const g = getComputedStyle(q); dim *= Number(g.opacity); if (g.backgroundImage !== "none") { ok = false; break; } const c = rgb(g.backgroundColor); if (c.a) stack.push(c); if (c.a === 1) break; }
    if (!ok || dim < .7 || s.webkitTextFillColor !== s.color) continue;
    let back = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) back = over(c, back);
    const x = lum(over({ ...rgb(s.color), a: rgb(s.color).a * dim }, back)), y = lum(back), k = (Math.max(x, y) + .05) / (Math.min(x, y) + .05), size = parseFloat(s.fontSize), sign = !/[\p{L}\p{N}]/u.test(n.data);
    if (k < (sign || size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5) - .02) out.add((e.id || String(e.className) || e.tagName) + " " + k.toFixed(2) + " " + n.data.trim().slice(0, 24));
  }
  return [...out];
});
test("KA9 every word can be read: the chat, its cards and every page, light and dark", skip, async () => {
  for (const theme of ["light", "dark"]) {
    const { p, ctx, open } = await site(b, { theme }), bad = [];
    for (const x of await faint(p)) bad.push("new chat: " + x);
    await open("local-one"); for (const x of await faint(p)) bad.push("chat: " + x);
    for (const h of PAGES) { await go(p, h); for (const x of await faint(p)) bad.push(h + ": " + x); }
    await ctx.close();
    for (const s of ["perm", "plan", "ask", "files", "workflow", "cards"]) { const c = await chatPage(b, { dark: theme === "dark" }); await say(c.p, s); for (const x of await faint(c.p)) bad.push("card " + s + ": " + x); await c.ctx.close(); }
    assert.deepEqual(bad, [], theme);
  }
});

test("KA10 at 200 and 400 percent (640 and 320 wide), nothing is off the side", skip, async () => {
  for (const [width, height] of [[640, 450], [320, 560]]) {
    const { p, ctx } = await site(b, { size: { width, height } }), bad = [];
    for (const h of ["", ...PAGES]) { if (h) await go(p, h); const m = await misfits(p); if (m.wide || m.out.length) bad.push((h || "new chat") + ": " + JSON.stringify({ wide: m.wide, out: m.out })); }
    await ctx.close();
    for (const s of ["perm", "plan", "ask", "files", "workflow", "cards"]) { const c = await chatPage(b, { W: width, H: height }); await say(c.p, s); const m = await misfits(c.p); if (m.wide || m.out.length) bad.push("card " + s + ": " + JSON.stringify({ wide: m.wide, out: m.out })); await c.ctx.close(); }
    assert.deepEqual(bad, [], width + " wide");
  }
});

test("KA11 high contrast: a switch that is on looks different from one that is off, and so does the chosen row", skip, async () => {
  const { p, ctx } = await site(b);
  await p.emulateMedia({ forcedColors: "active" });
  await go(p, "settings");
  const look = await p.evaluate(() => { const box = document.createElement("div"); box.innerHTML = '<input type="checkbox" class="cd-switch" role="switch"><input type="checkbox" class="cd-switch" role="switch" checked>'; document.body.append(box); const [a, z] = box.children; const c = (e) => getComputedStyle(e).backgroundColor, k = (e) => getComputedStyle(e, "::after").backgroundColor; const r = { off: c(a), on: c(z), offKnob: k(a), onKnob: k(z) }; box.remove(); const row = document.querySelector(".cd-set-item.on"), other = document.querySelector(".cd-set-item:not(.on)"); return { ...r, row: c(row), other: c(other) }; });
  assert.notEqual(look.off, look.on); assert.notEqual(look.on, look.onKnob); assert.notEqual(look.off, look.offKnob); assert.notEqual(look.row, look.other);
  await ctx.close();
});

test("KA12 less motion: nothing keeps moving while Coder works", skip, async () => {
  const { p, ctx } = await chatPage(b);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await say(p, "workflow"); await p.waitForTimeout(400);
  const moving = await p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => (a.effect.target && a.effect.target.className) || ""));
  assert.deepEqual(moving, []);
  await ctx.close();
});

test("KA13 the terminal lets go: Ctrl+` hides it and gives the keyboard back, and brings it back with the keyboard in it", skip, async () => {
  const { p, ctx, open } = await site(b);
  await open("local-one");
  await p.focus("#cdTermBtn"); await press(p, "Enter"); await p.waitForTimeout(600);
  assert.ok(await inside(p, "#cdTerm"));
  await press(p, "Control+`"); await p.waitForTimeout(200); assert.notEqual(await at(p), "nothing"); assert.equal(await inside(p, "#cdTerm"), false);
  await press(p, "Control+`"); await p.waitForTimeout(400); assert.ok(await inside(p, "#cdTerm"), await at(p));
  await ctx.close();
});

test("KA14 a very short window keeps a part of the chat and scrolls to the rest; Arabic reads right to left", skip, async () => {
  const { p, ctx } = await chatPage(b, { W: 320, H: 256 });
  await say(p, "files");
  const r = await p.evaluate(() => { const c = document.querySelector("#gfApp .cd"); c.scrollTop = 1e6; const w = document.querySelector(".cd-composewrap").getBoundingClientRect(); return { log: document.getElementById("cdLog").clientHeight, bottom: w.bottom, high: innerHeight }; });
  assert.ok(r.log >= 120, "the chat is " + r.log + " high"); assert.ok(r.bottom <= r.high + 1, JSON.stringify(r));
  await p.setViewportSize({ width: 900, height: 700 });
  const x = await p.evaluate(() => { const d = document.createElement("div"); d.className = "cd-ai"; d.innerHTML = "<p>\u0645\u0631\u062d\u0628\u0627 README.md</p><p>Hello</p>"; document.querySelector("#cdLog .cd-thread").append(d); return [...d.children].map((e) => { const g = document.createRange(); g.selectNodeContents(e); const a = g.getBoundingClientRect(), z = e.getBoundingClientRect(); return a.left - z.left > z.right - a.right ? "right" : "left"; }); });
  assert.deepEqual(x, ["right", "left"]);
  await ctx.close();
});
