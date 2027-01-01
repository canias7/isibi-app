// THE ASK CARD WITH BUTTONS OF ITS OWN (2026-12-31, public/ask-card.js `own`): a possible key in what Coder would save,
// a password it would type, a copy of the folder it is done with and its plan. The same card as every other ask of Coder's: its rows, places, sizes and colours are the plain one's, on a computer, a phone and in the dark; each button sends what it always
// sent; and what is left once it is answered. In Chromium with a stand-in server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { openChat, T } from "./fixtures/phone-chat.mjs";
import { chatOf } from "./fixtures/ask-cards.mjs";

const NEED = process.env.CODER_TESTS_NEED_BROWSER, skip = chromium ? false : NEED ? false : "no browser here";
let b; before(async () => { if (chromium) b = await chromium.launch(); }); after(async () => { if (b) await b.close(); });
const SITE = (o = {}) => ({ width: 1180, height: 800, touch: false, ua: undefined, ...o }), PLACES = [["computer", SITE()], ["phone", {}], ["dark", SITE({ dark: true })], ["dark phone", { dark: true }]];
const ask = (o) => ({ type: "permission", pid: "p-own", at: T + 3000, ...o }), sent = (c) => c.st.sent.filter(([k]) => /\/answer$/.test(k)).map((x) => x[1]);
const open = (e, site = SITE(), o = {}) => { const c = chatOf("coder", "One moment.", structuredClone(e)); return openChat(b, "coder", c.events, { ...c.o, ...o, site }); };
/** What the card says, row by row, and its buttons: [what is on it, what it sends]. */
const says = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"); if (!k) return null; const t = (q) => [...k.querySelectorAll(q)].map((x) => x.innerText.trim());
  return { q: t(".gf-askc-q")[0], warn: t(".gf-askc-w")[0] || "", lines: t(".gf-askc-l:not(.gf-askc-w)"), box: t("[data-ask-in]")[0] || "", after: t(".gf-askc-left"), buttons: [...k.querySelectorAll(".gf-askc-b button")].map((x) => [x.innerText.trim(), x.dataset.permChoice, x.className]), rest: [...k.querySelectorAll("button:not([hidden])")].filter((x) => !x.closest(".gf-askc-b")).map((x) => x.innerText.trim()),
    old: document.querySelectorAll(A + ":is(.cd-permin, .cd-pl-opts, .cd-ask-wait)").length, n: document.querySelectorAll(A + ".gf-askc.is-live").length, name: k.getAttribute("aria-label") }; }, c.A);
/** How it looks: each row's kind, where it starts, the room above it, its type and its colours; a button's size too. Words differ, so no other widths. */
const looks = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"), o = k.getBoundingClientRect(), l = [...k.querySelectorAll(".gf-askc-ic, .gf-askc-q, .gf-askc-l, [data-ask-in], .gf-askc-b button")]; let end = o.top;
  const css = (e, more) => { const s = getComputedStyle(e); return [s.font, s.color, s.backgroundColor, s.borderTopWidth, s.boxShadow, s.borderRadius, s.padding, ...more].join(" | "); };
  return { card: css(k, [Math.round(o.left), Math.round(o.width)]), rows: l.map((e) => { const r = e.getBoundingClientRect(), btn = e.tagName === "BUTTON", kind = (/gf-askc-(?:ic|q|w|l|in|no|yes)\b/.exec(e.className.replace("gf-askc-l gf-askc-w", "gf-askc-w")) || [])[0], x = [kind, Math.round(r.left - o.left), Math.round(r.top - end), css(e, btn ? [Math.round(r.width), Math.round(r.height)] : [])]; if (!/-(?:ic|no)$/.test(kind)) end = r.bottom; return x; }), foot: Math.round(o.bottom - end) }; }, c.A);
/** The same look as `like`, a plain ask with the same rows: one line for each kind, everywhere. */
async function alike(e, like, rows) {
  for (const [at, site] of PLACES) {
    const got = []; for (const x of [like, e]) { const c = await open(x, site); got.push(await looks(c)); if (x === e) { const s = await says(c); assert.deepEqual([s.old, s.n, s.name], [0, 1, s.q], at + ": one card, no older one, named by its question"); assert.ok(await c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"); return k.scrollWidth <= k.clientWidth + 1 && k.getBoundingClientRect().right <= innerWidth; }, c.A), at + ": inside the chat"); } await c.end(); }
    const [a, m] = got; assert.equal(m.card, a.card, at + ": the card"); assert.deepEqual(m.rows.map((r) => r[0]), rows, at);
    // (Two buttons share the row; where letters come out wider, as on Windows, the longer words take a few pixels of the other's.)
    const even = (l) => l.map((r) => { const x = / (\| )(\d+) \| (\d+)$/.exec(r[3]), near = x && Math.abs(Number(x[2]) - 141) <= 6 && /-(?:no|yes)$/.test(r[0]); return near ? [r[0], r[0].endsWith("yes") && Math.abs(r[1] - 163) <= 6 ? 163 : r[1], r[2], r[3].replace(/\d+ \| (\d+)$/, "141 | $1")] : r; });
    assert.deepEqual(even(m.rows), even(a.rows), at + ": every row in its place, in its size and its colours"); assert.equal(m.foot, 14, at + ": the room under it");
  }
}
/** Pressed twice by a hand that shakes: one answer, `choice` and nothing else, and no card stays. */
async function press(e, label, choice) {
  const c = await open(e); await c.p.dblclick(c.A + ".gf-askc.is-live .gf-askc-b button:text-is('" + label + "')"); await c.p.waitForTimeout(400);
  assert.deepEqual(sent(c), [{ pid: e.pid, choice, comment: "" }], label); assert.equal(await c.p.$(c.A + ".gf-askc.is-live"), null, label + ": no card stays"); await c.end();
}
/** A key on the card, and what it sent. */
async function key(e, k) { const c = await open(e); await c.p.focus(c.A + ".gf-askc.is-live"); await c.p.keyboard.press(k); await c.p.waitForTimeout(300); const r = sent(c).map((x) => x.choice); await c.end(); return r; }

// ── A POSSIBLE KEY IN WHAT WOULD BE SAVED OR SENT ──
const HITS = [{ file: "src/payments.js", line: 14, kind: "Stripe Access Token", masked: "sk_l••••" }, { file: ".env", line: 3, kind: "GitHub PAT", masked: "ghp_••••" }];
const KEY = ask({ tool: "secret_scan", id: "b1", action: "commit", what: 'git commit -m "Add the payments config"', hits: HITS, why: "This commit adds what looks like 2 secrets. Secrets that leave this computer always ask first.", strict: true });
const COMMAND = ask({ tool: "bash", desc: "Install the package", lines: ["npm install stripe", "npm test"] });

test("AO1 a possible key: the plain ask's look, everywhere", { skip, timeout: 240e3 }, () => alike({ ...KEY }, { ...COMMAND, tool: "web_search", lines: undefined, desc: undefined, what: "Search: src/payments.js:14 · Stripe\n.env:3", why: "It would leave this computer." }, ["gf-askc-ic", "gf-askc-q", "gf-askc-l", "gf-askc-in", "gf-askc-no", "gf-askc-yes"]));

test("AO2 a possible key: what is saved, how many places, each with only the masked start of its value, and its two choices; too large to check, and both", { skip, timeout: 240e3 }, async () => {
  const say = async (o) => { const c = await open({ ...KEY, ...o }), x = await says(c), html = await c.p.innerHTML(c.A + ".gf-askc.is-live"); await c.end(); assert.deepEqual(x.rest.filter((t) => t !== "Show all"), [], "no other choice"); return { ...x, html }; };
  const BTN = [["Remove it", "no", "gf-askc-no"], ["It’s fine, continue", "yes", "gf-askc-yes"]], a = await say({});
  assert.deepEqual([a.q, a.lines, a.box, a.after, a.buttons], ["Commit this with a possible secret in it?", ["Found in 2 places. It would leave this computer."], "src/payments.js:14 · Stripe Access Token · sk_l••••\n.env:3 · GitHub PAT · ghp_••••", [], BTN]);
  const p = await say({ action: "commit and push", hits: [{ ...HITS[0], commit: "a1b2c3d4e5f6" }], more: 4, left: ["3 more new files", "2 older commits"], agent: "Save it" });
  assert.deepEqual([p.q, p.lines, p.box, p.after, p.buttons], ["Commit and push this with a possible secret in it?", ["Asked by the helper “Save it”", "Found in 5 places. It would leave this computer."], "src/payments.js:14 · Stripe Access Token · sk_l•••• · commit a1b2c3d", ["And 4 more", "It is also too large to check all of it. Not checked: 3 more new files; 2 older commits."], BTN]);
  const l = await say({ action: "push", hits: [], left: ["everything past the first 4 MB"] });
  assert.deepEqual([l.q, l.lines, l.box, l.buttons], ["Push this without a full check?", ["It is too large to check all of it for keys.", "Not checked: everything past the first 4 MB."], "", [["Don’t push", "no", "gf-askc-no"], ["Continue", "yes", "gf-askc-yes"]]]);
});

test("AO3 a possible key: each button sends its one answer; Enter goes on, Escape removes it, 1 and 2 are its choices as they were; answered, no value is left", { skip, timeout: 240e3 }, async () => {
  await press(KEY, "Remove it", "no"); await press(KEY, "It’s fine, continue", "yes");
  assert.deepEqual([await key(KEY, "Enter"), await key(KEY, "Escape"), await key(KEY, "1"), await key(KEY, "2"), await key(KEY, "3")], [["yes"], ["no"], ["yes"], ["no"], []]);
  const c = await open(KEY); c.st.ev.push({ type: "permanswer", pid: KEY.pid, choice: "no", at: T + 4000 }, { type: "text", text: "I took it out.", at: T + 5000 }); await c.p.waitForFunction((A) => /I took it out/.test(document.querySelector(A + ".cd-thread").innerText), c.A);
  assert.equal(await c.p.$(c.A + ".gf-askc"), null); assert.match(await c.p.innerText(c.A + ".cd-rejline"), /^Commit this with a possible secret in it\s*·\s*Declined$/); assert.doesNotMatch(await c.p.innerText(c.A + ".cd-thread"), /sk_l|ghp_/); await c.end();
});

// ── A PASSWORD CODER'S BROWSER WOULD TYPE ── (the card has no field: the person gave the password in the chat, and it is never on the card)
const PASS = ask({ tool: "browser_password", site: "shop.example.com", what: "Type a password on shop.example.com?", why: "Coder asks every time before it types a password." });

test("AO4 a password it would type: the plain ask's look, with its warning and without, everywhere", { skip, timeout: 240e3 }, async () => {
  const step = ask({ tool: "browser_risk", risk: "delete", site: "shop.example.com", what: 'Click "Delete account" (a permanent deletion)', why: "x" }), rows = ["gf-askc-ic", "gf-askc-q", "gf-askc-l", "gf-askc-no", "gf-askc-yes"];
  await alike(PASS, ask({ tool: "create_page_x", what: "Open the page", why: "In Coder’s own browser" }), rows);
  await alike({ ...PASS, insecure: true }, step, [...rows.slice(0, 2), "gf-askc-w", ...rows.slice(2)]);
});

test("AO5 a password: whose box it is, a page that isn't safe, Decline and Allow and no “always”, no field; each sends its one answer, and nothing stays but a line", { skip, timeout: 240e3 }, async () => {
  const say = async (o) => { const c = await open({ ...PASS, ...o }), x = await says(c); assert.equal(await c.p.$(c.A + ".gf-askc.is-live :is(input, textarea)"), null); await c.end(); assert.deepEqual([x.rest, x.box, x.buttons], [[], "", [["Decline", "no", "gf-askc-no"], ["Allow", "yes", "gf-askc-yes"]]]); return [x.q, x.warn, x.lines]; };
  assert.deepEqual(await say({}), ["Type a password on shop.example.com?", "", ["In Coder’s own browser"]]);
  assert.deepEqual(await say({ site: "login.example.net", inside: "shop.example.com", insecure: true, agent: "Sign in" }), ["Type a password on login.example.net?", "This page isn’t secure: others on the network could read the password.", ["Asked by the helper “Sign in”", "In Coder’s own browser", "The password box is part of login.example.net, inside a page of shop.example.com"]]);
  await press(PASS, "Decline", "no"); await press(PASS, "Allow", "yes");
  assert.deepEqual([await key(PASS, "Enter"), await key(PASS, "Escape"), await key(PASS, "1"), await key(PASS, "2")], [["yes"], ["no"], ["yes"], ["no"]]);
  const c = await open(PASS); c.st.ev.push({ type: "permanswer", pid: PASS.pid, choice: "no", at: T + 4000 }, { type: "text", text: "Then I leave it.", at: T + 5000 }); await c.p.waitForFunction((A) => /Then I leave it/.test(document.querySelector(A + ".cd-thread").innerText), c.A);
  assert.equal(await c.p.$(c.A + ".gf-askc"), null); assert.match(await c.p.innerText(c.A + ".cd-rejline"), /^Type a password on shop\.example\.com\s*·\s*Declined$/); await c.end();
});

// ── A COPY OF THE FOLDER WITH WORK IN IT ── (a worktree: keep it, or remove it and what is only there)
const COPY = ask({ tool: "exit_worktree", hookTool: "ExitWorktree", id: "x1", keepRemove: true, what: "Remove the worktree at /Users/ana/my-shop-fix and its branch fix", why: "It has 2 uncommitted files and 1 commit not pushed or not on the original branch, which would be lost.", path: "/Users/ana/my-shop-fix", branch: "fix", files: ["src/cart.js", "notes.txt"], commits: ["3f2a1bc Fix the cart total"], moreFiles: 0, moreCommits: 0 });

test("AO6 a copy of the folder: the plain ask's look, everywhere", { skip, timeout: 240e3 }, () => alike(COPY, ask({ tool: "connector", sure: { kind: "delete", title: "Delete this?", lines: ["In the shop"] }, hookTool: "mcp__linear__delete_issue", what: "Use Linear: delete_issue", logo: "", warn: "This can’t be undone.", input: JSON.stringify({ id: "SHOP-1", team: "Shop" }) }), ["gf-askc-ic", "gf-askc-q", "gf-askc-w", "gf-askc-l", "gf-askc-in", "gf-askc-no", "gf-askc-yes"]));

test("AO7 a copy of the folder: where it is, how much would be lost and what, by name; Keep and Remove send what they did, and Enter and Escape both keep it", { skip, timeout: 240e3 }, async () => {
  const say = async (o) => { const c = await open({ ...COPY, ...o }), x = await says(c); await c.end(); assert.deepEqual([x.q, x.rest.filter((t) => t !== "Show all"), x.buttons], ["Remove this copy of the folder?", [], [["Keep", "no", "gf-askc-no"], ["Remove", "yes", "gf-askc-yes"]]]); return [x.warn, x.lines, x.box]; };
  assert.deepEqual(await say({}), ["2 files and 1 commit would be lost.", ["~/my-shop-fix, branch fix"], "Files not committed\nsrc/cart.js\nnotes.txt\nCommits not on another branch\n3f2a1bc Fix the cart total"]);
  assert.deepEqual(await say({ why: "New work appeared in it since you were asked. It has 21 uncommitted files, which would be lost.", branch: undefined, files: ["a.txt"], moreFiles: 20, commits: [], agent: "Tidy up" }), ["21 files would be lost.", ["Asked by the helper “Tidy up”", "New work appeared in it since you were asked.", "~/my-shop-fix"], "Files not committed\na.txt\nand 20 more"]);
  assert.deepEqual(await say({ why: "It has uncommitted changes that could not be checked and commits that could not be counted, which would be lost.", files: [], commits: [] }), ["Changes that could not be checked and commits that could not be counted would be lost.", ["~/my-shop-fix, branch fix"], ""]);
  await press(COPY, "Keep", "no"); await press(COPY, "Remove", "yes");
  assert.deepEqual([await key(COPY, "Enter"), await key(COPY, "Escape"), await key(COPY, "1"), await key(COPY, "2")], [["no"], ["no"], ["no"], ["yes"]]);
});

test("AO12 a copy of the folder: Enter in the empty message box keeps it too, where a plain ask takes it for its yes", { skip, timeout: 120e3 }, async () => {
  const inBox = async (e) => { const c = await open(e); await c.p.focus(c.A + "#cdIn"); await c.p.waitForTimeout(1500); await c.p.keyboard.press("Enter"); await c.p.waitForTimeout(300); const r = sent(c).map((x) => x.choice); await c.end(); return r; };
  assert.deepEqual([await inBox(COPY), await inBox(COMMAND)], [["no"], ["yes"]]);
});

// ── A PLAN ── (all of it in the box as an answer reads, its own choices, what to change, and Edit plan)
const PLAN = ask({ tool: "plan", plan: "# Fix the discount\n1. Take it off once in `cart.js`\n2. Add a test for it\n3. Check the total on the page" });
const LONG = { ...PLAN, plan: "# Take the discount off once\n\n## Context\nIt comes off in `cartTotal()` and again in `checkout()`.\n\n## Files\n1. `src/cart.js`: once\n2. `src/checkout.js`: no more\n\n```js\nconst total = before - off;\n```\n\n- Prices stay in cents\n  - As today\n- **No other page** uses it\n\n| Page | After |\n|---|---|\n| Cart | $10 off |\n\n" + Array.from({ length: 12 }, (_, k) => "Step " + (k + 1) + " is to look at one more page of the shop.").join("\n\n") };
const CLOUD = [["No, keep planning", "no", "gf-askc-no"], ["Yes, and use Auto", "auto", "gf-askc-yes"], ["Yes, and use Manual", "acceptEdits", "gf-askc-yes"]];
const here = async (c) => { c.st.project = { ...c.st.project, where: "local" }; await c.p.waitForFunction(() => window.CoderView._state.project.where === "local"); await c.p.waitForSelector(c.A + ".gf-askc-keys"); };

test("AO8 a plan: the plain ask's gray, corners, question, box and buttons, as wide as an answer, everywhere; nothing cut, on a small phone too", { skip, timeout: 240e3 }, async () => {
  const part = (c) => c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"), o = k.getBoundingClientRect(), css = (q, l) => { const e = k.querySelector(q), s = getComputedStyle(e || k), r = e && e.getBoundingClientRect(); return [...l.map((p) => s[p]), r && Math.round(r.left - o.left), r && Math.round(r.top - o.top) * (q === ".gf-askc-q" || q === ".gf-askc-ic")].join(" | "); }, type = ["font", "color", "backgroundColor", "borderTopWidth", "borderRadius", "boxShadow"], s = getComputedStyle(k);
    return { card: [s.backgroundColor, s.borderTopWidth, s.boxShadow, s.borderRadius, s.padding, Math.round(o.left)].join(" | "), ic: css(".gf-askc-ic", type), q: css(".gf-askc-q", type), box: css("[data-ask-in]", ["color", "backgroundColor", "borderTopWidth", "borderRadius", "boxShadow"]), no: css(".gf-askc-no", type), yes: css(".gf-askc-yes", type.slice(0, 6)).replace(/ \| \d+ \| 0$/, "") }; }, c.A);
  for (const [at, site] of PLACES) {
    const got = []; for (const e of [COMMAND, PLAN]) { const c = await open(e, site); got.push(await part(c)); if (e === PLAN) { const s = await says(c); assert.deepEqual([s.old, s.n, s.name], [0, 1, s.q], at); } await c.end(); }
    assert.deepEqual(got[1], got[0], at);
  }
  for (const [e, w, wide] of [[LONG, SITE(), 636], [LONG, {}, 0], [LONG, { width: 320 }, 0], [LONG, { width: 760 }, 640], [{ ...LONG, clearSetting: true, ctxPct: 42 }, { width: 320 }, 0]]) {
    const c = await open(e, w); if (e.clearSetting) await here(c);
    const x = await c.p.evaluate((A) => { const k = document.querySelector(A + ".gf-askc.is-live"), r = document.createRange(), o = k.getBoundingClientRect(); return { w: Math.round(o.width), in: k.scrollWidth <= k.clientWidth + 1 && o.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth, cut: [...k.querySelectorAll(".gf-askc-b button")].filter((b) => { r.selectNodeContents(b); const t = r.getBoundingClientRect(), z = b.getBoundingClientRect(); return t.left < z.left + 4 || t.right > z.right - 4 || t.top < z.top || t.bottom > z.bottom; }).length, size: getComputedStyle(k.querySelector("[data-ask-in] p")).fontSize, gap: (() => { const s = document.querySelector(A + ".cl-say").getBoundingClientRect(); return Math.round(s.left - o.left); })() }; }, c.A);
    if (e === LONG && wide) { const b = await c.p.evaluate((A) => [...document.querySelectorAll(A + ".gf-askc.is-live .gf-askc-b button")].map((k) => { const r = k.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height), Math.round(r.width)]; }), c.A); assert.equal(b.length, 3); assert.ok(b.every((k) => k[0] === b[0][0] && k[1] === 38), "one row, each on one line: " + JSON.stringify(b)); assert.ok(Math.max(...b.map((k) => k[2])) < 1.2 * Math.min(...b.map((k) => k[2])), "about as wide as each other: " + JSON.stringify(b)); }
    if (wide) assert.equal(x.w, wide); assert.deepEqual([x.in, x.cut, x.size, x.gap], [true, 0, "15px", 0], JSON.stringify([w, x])); await c.end();
  }
});

test("AO9 a plan: its headings, lists, code and table, Show all, its choices, a helper's, none written, and one too long to show", { skip, timeout: 240e3 }, async () => {
  const say = async (o, f) => { const c = await open({ ...PLAN, ...o }), x = await says(c); if (f) await f(c); await c.end(); return x; }, NOTE = "Tell Coder what to change";
  const a = await say({}); assert.deepEqual([a.q, a.lines, a.rest, a.buttons], ["Go ahead with this plan?", [], ["Edit plan"], CLOUD]); assert.match(a.box, /^Fix the discount\s+Take it off once in cart\.js\s+Add a test for it\s+Check the total on the page$/);
  const l = await say(LONG, async (c) => {
    const box = c.A + ".gf-askc.is-live [data-ask-in]"; assert.deepEqual(await c.p.$eval(box, (b) => [[...b.querySelectorAll("h4")].map((h) => h.innerText), b.querySelectorAll("ol > li").length, b.querySelector("pre").innerText, b.querySelectorAll("ul ul li").length, b.querySelector("b, strong").innerText, b.querySelectorAll("table td").length, b.classList.contains("is-cut")]), [["Take the discount off once", "Context", "Files"], 2, "const total = before - off;", 1, "No other page", 2, true]);
    assert.ok(await c.p.$eval(c.A + ".gf-askc.is-live .gf-askc-b", (e) => e.getBoundingClientRect().bottom <= innerHeight), "its buttons are in view with a long plan too");
    await c.p.click(c.A + ".gf-askc-all"); assert.deepEqual(await c.p.$eval(box, (b) => { b.scrollTop = 1e6; const r = b.getBoundingClientRect(), z = b.lastElementChild.getBoundingClientRect(); return [b.classList.contains("is-cut"), z.bottom <= r.bottom, z.innerText || b.lastElementChild.innerText]; }), [false, true, "Step 12 is to look at one more page of the shop."], "all of it can be read");
  }); assert.deepEqual(l.rest, ["Show all", "Edit plan"]);
  const field = async (c) => assert.deepEqual(await c.p.$$eval(c.A + ".gf-askc.is-live textarea", (t) => t.map((x) => [x.placeholder, x.getAttribute("aria-label"), x.maxLength])), [[NOTE, NOTE, 2000]]);
  const h = await say({ agent: "Look at the cart" }, field); assert.deepEqual([h.lines, h.buttons], [["Asked by the helper “Look at the cart”"], [["No", "no", "gf-askc-no"], ["Yes, and switch to Auto for this session", "auto", "gf-askc-yes"]]]);
  const n = await say({ plan: "" }, field); assert.deepEqual([n.q, n.lines, n.box, n.rest, n.buttons], ["Stop planning and start?", ["Coder wrote no plan."], "", [], CLOUD]);
  const w = await say({ plan: "", withheld: "x" }, field); assert.deepEqual([w.q, w.lines, w.box, w.rest, w.buttons], ["This plan is too long to show", ["So it can’t be approved here. Ask for a shorter one."], "", [], CLOUD.slice(0, 1)]);
});

test("AO10 a plan: each choice sends what it did, with what is written; Enter picks nothing, Escape keeps planning, the numbers are its choices as they were", { skip, timeout: 240e3 }, async () => {
  for (const [label, choice] of CLOUD) await press(PLAN, label, choice);
  assert.deepEqual([await key(PLAN, "Enter"), await key(PLAN, "Escape"), await key(PLAN, "1"), await key(PLAN, "2"), await key(PLAN, "3"), await key(PLAN, "4")], [[], ["no"], ["auto"], ["acceptEdits"], ["no"], []]);
  for (const [label, choice] of CLOUD) {
    const c = await open(PLAN), f = c.A + "[data-perm-note]"; await c.p.click(f); await c.p.keyboard.type("Keep the 2 old tests"); await c.p.keyboard.press("Enter"); assert.deepEqual([sent(c), await c.p.inputValue(f)], [[], "Keep the 2 old tests"], "a number and Enter typed there answer nothing");
    c.st.ev.push({ type: "note", text: "Still here", at: T + 3500 }); await c.p.waitForTimeout(1300); assert.deepEqual([await c.p.inputValue(f), await c.p.$eval(f, (t) => [document.activeElement === t, t.selectionStart])], ["Keep the 2 old tests", [true, 20]], "it stays, with the cursor, while the chat is drawn again");
    await c.p.click(c.A + ".gf-askc.is-live button:text-is('" + label + "')"); await c.p.waitForTimeout(300); assert.deepEqual(sent(c), [{ pid: PLAN.pid, choice, comment: "Keep the 2 old tests" }]); await c.end();
  }
  const c = await open({ ...PLAN, clearSetting: true, ctxPct: 42 }); await here(c); const x = await says(c);
  assert.deepEqual(x.buttons.map((b) => b.slice(0, 2)), [["No, keep planning", "no"], ["Yes, clear context (planning used 42%) and use Auto", "clearAuto"], ["Yes, and use Auto", "auto"], ["Yes, clear context (planning used 42%) and use Manual", "clearManual"], ["Yes, and use Manual", "acceptEdits"]]);
  assert.deepEqual(x.lines, ["Ctrl+Shift+M approves it with Auto, Esc keeps planning, Ctrl+G opens it in your editor"]); await c.end();
});

test("AO11 a plan edited on its card: it opens as text, stays while the chat is drawn again, and goes with a yes, not with a no; answered, the card is gone and a no leaves its line", { skip, timeout: 240e3 }, async () => {
  for (const [label, choice] of CLOUD) {
    const c = await open(PLAN), t = c.A + "[data-plan-text]"; await c.p.click(c.A + "[data-plan-edit]");
    assert.deepEqual(await c.p.$eval(t, (x) => [x.value, document.activeElement === x, x.selectionStart, x.getAttribute("aria-label"), !!document.querySelector("[data-plan-edit], [data-ask-in]")]), [PLAN.plan, true, 0, "Edit the plan", false]);
    await c.p.keyboard.press("End"); await c.p.keyboard.type(" 1st"); c.st.ev.push({ type: "note", text: "Still here", at: T + 3500 }); await c.p.waitForTimeout(1300);
    const now = PLAN.plan.replace("discount\n", "discount 1st\n"); assert.deepEqual(await c.p.$eval(t, (x) => [x.value, document.activeElement === x, x.selectionStart]), [now, true, 22]); assert.deepEqual(sent(c), []);
    await c.p.click(c.A + ".gf-askc.is-live button:text-is('" + label + "')"); await c.p.waitForTimeout(300); assert.deepEqual(sent(c), [{ pid: PLAN.pid, choice, comment: "", ...(choice === "no" ? {} : { plan: now }) }]);
    c.st.ev.push({ type: "permanswer", pid: PLAN.pid, choice, at: T + 4000 }, { type: "text", text: "All right.", at: T + 5000 }); await c.p.waitForFunction((A) => /All right/.test(document.querySelector(A + ".cd-thread").innerText), c.A);
    assert.deepEqual([await c.p.$(c.A + ".gf-askc"), await c.p.$(c.A + ".cd-perm")], [null, null]); assert.deepEqual(await c.p.$$eval(c.A + ".cd-rejline", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ").trim())), choice === "no" ? ["Plan · Rejected"] : []); await c.end();
  }
});
