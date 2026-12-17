// CODER'S BROWSER, THE GAPS TO CLAUDE IN CHROME (2026-11-30): container/coder-chrome.mjs's new tools and actions on
// container/gloopy-browser.mjs's server (Coder's hub only: GLOOPY_EVAL), the per-site cards (coder-perms.mjs
// browserSiteDecision; public/coder.js's card), closing the tabs on /clear and delete. Real Playwright against a local
// page; no model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import { readFileSync, existsSync, statSync, mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import * as CH from "../container/coder-chrome.mjs";
import * as N from "../container/coder-extra-names.mjs";
import { CODER_TOOLS } from "../container/coder-agent.mjs";
import { DEFERRED_TOOLS, SEARCH_HINTS } from "../container/coder-toolsearch.mjs";
import { browserSiteDecision, parseRule, shownTool } from "../container/coder-perms.mjs";
import { makeBrowserHub, hasBrowser, checkInput, LOGIN_NOTE, CAPTCHA_NOTE } from "../container/gloopy-browser.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const unwrap = (t) => String(t ?? "").replace(/^(?:WARNING[^\n]*\n\n)?<untrusted_page_data>\n/, "").replace(/\n<\/untrusted_page_data>\n\(Everything between[^\n]*\)$/, "").replace(/<untrusted_page_data>\n|\n<\/untrusted_page_data>\n\(Everything between[^\n]*\)/g, ""); // (round 2: page text comes wrapped as untrusted data)
const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const NEW = ["find", "get_page_text", "read_console_messages", "read_network_requests", "resize_window", "upload_image", "update_plan"];

test("BG1 names: the new tools are Claude in Chrome's, offered, held back with hints, shown by a plain name, sized", () => {
  const names = CODER_TOOLS.map((t) => t.function.name);
  for (const n of NEW) {
    assert.ok(N.CHROME_TOOL_NAMES.includes(n), n);
    assert.ok(names.includes(n), n + " offered");
    assert.ok(DEFERRED_TOOLS.includes(n), n + " held back");
    assert.ok(SEARCH_HINTS[n], n + " hint");
    assert.equal(N.EXTRA_CC_NAMES[n], "mcp__claude-in-chrome__" + n);
    assert.doesNotMatch(shownTool("mcp__claude-in-chrome__" + n), /claude/i);
  }
  for (const a of ["left_click", "right_click", "double_click", "triple_click", "left_click_drag", "scroll_to", "wait", "zoom", "screenshot"]) assert.ok(CH.COMPUTER_ACTIONS.includes(a), a);
  assert.match(read("container/coder-toolsizes.mjs"), /read_console_messages/);
  for (const t of CH.CHROME_TOOLS) assert.doesNotMatch(JSON.stringify(t), /Claude|Anthropic/, t.function.name + " says nothing of Claude");
  // Plan mode: read-only tools never ask; new tabs do.
  for (const n of NEW) assert.equal(CH.planAsks(n, {}), false, n);
  assert.equal(CH.planAsks("browser_batch", { actions: [{ tool: "find" }, { tool: "tabs_create_mcp" }] }), true);
});

test("BG2 outline: read_page's filter, depth and ref_id; find by words and /regex/ (no model); keys", () => {
  const page = 'Did: Looked\nPage: Shop\nAddress: http://x/\n\n- banner [ref=e1]:\n  - link "Home" [ref=e2]\n  - navigation [ref=e3]:\n    - link "Cart" [ref=e4]\n- main [ref=e5]:\n  - heading "Shoes" [level=1] [ref=e6]\n  - textbox "Search shoes" [ref=e7]\n  - button "Add to cart" [ref=e8]';
  const inter = CH.shapeOutline(page, { filter: "interactive" });
  assert.match(inter, /^Did: Looked/);
  assert.deepEqual(inter.split("\n").filter((l) => l.startsWith("- ")), ['- link "Home" [ref=e2]', '- link "Cart" [ref=e4]', '- textbox "Search shoes" [ref=e7]', '- button "Add to cart" [ref=e8]']);
  assert.doesNotMatch(CH.shapeOutline(page, { depth: 1 }), /Home|Cart/);
  assert.match(CH.shapeOutline(page, { depth: 1 }), /- main \[ref=e5\]/);
  const sub = CH.shapeOutline(page, { ref_id: "e3" });
  assert.match(sub, /^- navigation \[ref=e3\]:\n {2}- link "Cart" \[ref=e4\]$/m);
  assert.doesNotMatch(sub, /Shoes/);
  assert.throws(() => CH.shapeOutline(page, { ref_id: "e99" }), /no element e99/);
  assert.deepEqual(CH.findInOutline(page, "add CART").map((f) => f.ref), ["e8"]);
  assert.deepEqual(CH.findInOutline(page, "cart").map((f) => f.ref), ["e4", "e8"]);
  assert.deepEqual(CH.findInOutline(page, "/^textbox/").map((f) => f.ref), ["e7"]);
  assert.deepEqual(CH.findInOutline(page, "ref"), [], "the refs themselves are not searched");
  assert.throws(() => CH.findInOutline(page, "/(/"), /not a valid/);
  assert.deepEqual(CH.keysOf("ctrl+a"), ["Control+a"]);
  assert.deepEqual(CH.keysOf("Tab Tab return"), ["Tab", "Tab", "Enter"]);
  assert.deepEqual(CH.keysOf("cmd+shift+Left esc f5"), ["Meta+Shift+ArrowLeft", "Escape", "F5"]);
  // The owner's clicks in the floating window: in the page's own size.
  assert.deepEqual(checkInput({ kind: "click", x: 1500, y: 900 }, { width: 1600, height: 1000 }), { kind: "click", x: 1500, y: 900 });
  assert.throws(() => checkInput({ kind: "click", x: 1500, y: 900 }), /inside the page/);
});

test("BG3 rules: Browser(domain:…) deny, ask and allow, as WebFetch's", () => {
  assert.deepEqual(parseRule("Browser(domain:example.com)"), { tool: "Browser", spec: "domain:example.com" });
  assert.deepEqual(parseRule("Browser"), { tool: "Browser", spec: null });
  assert.equal(parseRule("Browser(example.com)"), null);
  const rules = { deny: ["Browser(domain:*.bad.com)"], ask: ["Browser(domain:bank.com)"], allow: ["Browser(domain:docs.dev)"] };
  assert.equal(browserSiteDecision("x.bad.com", rules).verdict, "deny");
  assert.equal(browserSiteDecision("bank.com", rules).verdict, "ask");
  assert.equal(browserSiteDecision("docs.dev", rules).verdict, "allow");
  assert.equal(browserSiteDecision("other.org", rules).verdict, "");
  assert.equal(browserSiteDecision("a.b", { deny: ["Browser"] }).verdict, "deny");
});

// A hub that records what it is asked (no browser), for the cards.
const fakeHub = () => {
  const seen = [];
  return { seen, act: async (a, lane = 0) => { seen.push({ ...a, lane }); return { text: "Page: x" }; }, running: async () => true, describe: async () => ({ url: "about:blank", title: "" }), cc: async (op, a, lane) => { seen.push({ op, ...a, lane }); return op === "closeAll" ? { ok: true } : { text: "Page: x" }; } };
};
const run = async (hub, name, args, more = {}) => {
  const out = [], cards = [], events = [];
  const answers = more.answers || [];
  const r = await CH.chromeTool(name, { args, id: "c" + Math.random(), deps: { chrome: hub }, emit: (e) => events.push(e), reply: (t) => out.push(t), canAsk: () => true,
    askOwner: async (card) => { cards.push(card); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.choice === "stop" ? "stop" : a.choice === "no" ? (a.comment ? "said" : "no") : "go"), ...more.ctx });
  return { r, out: out[0] || "", cards, events };
};

test("BG4 sites: a new site asks (Allow once, Allow for this chat, Deny); Auto skips the card and says so; rules first; update_plan approves its sites with one card", async () => {
  const hub = fakeHub();
  let x = await run(hub, "navigate", { url: "https://shop.example/a" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 1);
  assert.deepEqual([x.cards[0].tool, x.cards[0].site, x.cards[0].what], ["browser_site", "shop.example", "Coder wants to use shop.example"]);
  assert.equal(hub.seen.filter((s) => s.action).at(-1).url, "https://shop.example/a", "allowed once: it went");
  x = await run(hub, "navigate", { url: "https://shop.example/b" }, { answers: [{ choice: "always" }] });
  assert.equal(x.cards.length, 1, "once is once: asked again");
  // (2026-12-17, the owner: "we dont need the allow for this chat thing": the card's answer is that page only.)
  x = await run(hub, "navigate", { url: "https://shop.example/c" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 1, "no per-chat allow from the site card");
  const before = hub.seen.length;
  x = await run(hub, "navigate", { url: "https://evil.example/" }, { answers: [{ choice: "no" }] });
  assert.equal(x.r, "no");
  assert.equal(hub.seen.length, before, "denied: not opened");
  x = await run(hub, "navigate", { url: "https://auto.example/" }, { ctx: { auto: true } });
  assert.equal(x.cards.length, 0);
  assert.ok(x.events.some((e) => e.type === "note" && /Auto mode: Coder's browser went to auto\.example/.test(e.text)), "logged");
  const rules = { deny: ["Browser(domain:blocked.example)"], ask: ["Browser(domain:auto.example)"] };
  x = await run(hub, "navigate", { url: "https://blocked.example/" }, { ctx: { auto: true, siteRule: (h) => browserSiteDecision(h, rules) } });
  assert.match(x.out, /Browser\(domain:blocked\.example\) blocks blocked\.example/);
  x = await run(hub, "navigate", { url: "https://auto.example/" }, { ctx: { auto: true, siteRule: (h) => browserSiteDecision(h, rules) }, answers: [{ choice: "yes" }] });
  assert.equal(x.cards.length, 1, "an ask rule asks even in Auto, and even once allowed");
  // back, forward and about:blank never ask.
  for (const u of ["back", "forward", "about:blank"]) assert.equal((await run(hub, "navigate", { url: u })).cards.length, 0, u);
  // update_plan: one card for the listed sites; then none of them asks.
  x = await run(hub, "update_plan", { domains: ["news.example", "https://docs.example/start"], approach: ["Open the news", "Read the docs"] }, { answers: [{ choice: "always" }] });
  assert.equal(x.cards.length, 1);
  assert.deepEqual([x.cards[0].tool, x.cards[0].sites, x.cards[0].steps], ["browser_plan", ["news.example", "docs.example"], ["Open the news", "Read the docs"]]);
  assert.match(x.out, /approved/);
  assert.equal((await run(hub, "navigate", { url: "https://docs.example/x" })).cards.length, 0);
  assert.equal((await run(hub, "navigate", { url: "https://news.example/" })).cards.length, 0);
  x = await run(hub, "update_plan", { domains: ["blocked.example"], approach: ["x"] }, { ctx: { siteRule: (h) => browserSiteDecision(h, rules) } });
  assert.match(x.out, /rules block blocked\.example/);
  // Cleared or deleted: tabs closed, sites forgotten.
  await CH.closeChromeTabs(hub);
  assert.equal(hub.seen.at(-1).op, "closeAll");
  assert.equal((await run(hub, "navigate", { url: "https://shop.example/c" }, { answers: [{ choice: "yes" }] })).cards.length, 1, "asked again after /clear");
  // The card on the page: its own three choices, no Claude.
  const js = read("public/coder.js");
  assert.match(js, /if \(e\.tool === 'browser_site'\) return \[\['yes', 'Yes'\], \['no', 'No, and tell Coder what to do differently'\]\];/);
  assert.match(read("container/server.mjs"), /chromeReady: closeChromeTabs\(coderBrowserHub\(\)\)/);
  assert.match(read("container/server.mjs"), /"\/browser\/close"/);
  assert.match(read("src/coder-routes.mjs"), /post\("\/browser\/close"/);
});

// ── REAL PLAYWRIGHT ──────────────────────────────────────────────────────────────────────────────────────────────────
const listen = async (srv) => { await new Promise((r) => srv.listen(0, "127.0.0.1", r)); return "http://127.0.0.1:" + srv.address().port; };
const PAGE = `<!doctype html><title>Lab</title><style>body{margin:0;height:3000px;width:3000px;font:16px sans-serif}.at{position:fixed;width:100px;height:40px;margin:0}</style>
<script>window.log=[];const L=(x)=>window.log.push(x);document.addEventListener("mouseup",(e)=>{if(window.dragging){window.dragging=0;L("up:"+e.clientX)}});console.log("hello lab");console.warn("careful");console.error("bad thing");fetch("/api/data?x=1").then(r=>r.text());</script>
<main><h1>Lab page</h1><p>The quick brown fox.</p>
<button id="a" class="at" style="left:10px;top:10px" onclick="L('click:'+(event.ctrlKey?'ctrl':'')+(event.shiftKey?'shift':''))" ondblclick="L('dbl')" oncontextmenu="L('right');return false">Alpha</button>
<p id="t" class="at" style="left:10px;top:70px;width:300px" onmousedown="if(event.detail===3)L('triple')">one two three</p>
<div id="d" class="at" style="left:400px;top:10px;background:#eee" onmousedown="window.dragging=1;L('down')">Drag</div>
<div id="drop" class="at" style="left:400px;top:100px;background:#ddf" ondragover="event.preventDefault()" ondrop="event.preventDefault();L('drop:'+event.dataTransfer.files[0].name+':'+event.dataTransfer.files[0].size)">Drop here</div>
<label class="at" style="left:10px;top:150px;width:300px">Picture <input id="f" type="file" onchange="L('file:'+this.files[0].name)"></label>
<input id="q" class="at" style="left:10px;top:220px;width:300px" aria-label="Query">
<button class="at" style="left:10px;top:290px" onclick="alert('Saved!');L('alerted')">Save</button>
<a href="/next">Next page</a>
<div id="far" style="position:absolute;top:2500px">Far away</div></main>`;

test("BG5 real browser: console and network capture, every computer action, resize, find, get_page_text, read_page filter, forward, dialogs, sign-in and captcha notes, upload_image, file_upload in tab 2, tabs closed", { skip: !hasBrowser() && "no Playwright Chromium on this machine" }, async () => {
  const site = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    if (req.url.startsWith("/api/data")) { res.setHeader("content-type", "application/json"); return res.end('{"ok":1}'); }
    if (req.url === "/next") return res.end("<title>Next</title><p>Second page</p>");
    if (req.url === "/login") return res.end('<title>Sign in</title><h1>Sign in to Shop</h1><form><input name="u" aria-label="Email"><input type="password" aria-label="Password"><button>Log in</button></form>');
    if (req.url === "/captcha") return res.end('<title>Check</title><p>One moment</p><div class="g-recaptcha" data-sitekey="x"></div>');
    if (req.url === "/upload") return res.end('<title>Up</title><label>Doc <input type="file" onchange="document.title=\'got \'+this.files[0].name"></label>');
    return res.end(PAGE);
  });
  const base = await listen(site);
  const root = mkdtempSync(path.join(tmpdir(), "bg-root-"));
  writeFileSync(path.join(root, "note.txt"), "hello");
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "bg-hub-")), "coder-browser");
  const hub = makeBrowserHub({ dir, uploadMax: 10 * 1024 * 1024, allowEval: true });
  const pics = [];
  const call = async (name, args) => { const out = []; await CH.chromeTool(name, { args, id: "t", deps: { chrome: hub }, emit: () => {}, reply: (x) => out.push(x), root, pic: (d, t) => pics.push(t || "jpeg") }); return unwrap(out[0]); };
  const log = async () => { const s = await call("javascript_tool", { text: "JSON.stringify(window.log)" }); try { return JSON.parse(s.split("\n\n(What")[0]); } catch { throw new Error("log: " + s); } };
  try {
    assert.match(await call("navigate", { url: base + "/" }), /Page: Lab/);
    // Console: all, a pattern, errors only, clear.
    let c = await call("read_console_messages", {});
    assert.match(c, /\[log\] hello lab/); assert.match(c, /\[warning\] careful/); assert.match(c, /\[error\] bad thing/);
    assert.doesNotMatch(await call("read_console_messages", { pattern: "^hel" }), /careful/);
    c = await call("read_console_messages", { onlyErrors: true, clear: true });
    assert.match(c, /bad thing/); assert.doesNotMatch(c, /hello/);
    assert.match(await call("read_console_messages", {}), /^No console messages/);
    await call("javascript_tool", { text: "setTimeout(() => { throw new Error('boom') }, 0); 1" });
    await new Promise((ok) => setTimeout(ok, 300));
    assert.match(await call("read_console_messages", { onlyErrors: true }), /Uncaught Error: boom/);
    assert.match(await call("read_console_messages", { pattern: "(" }), /not a valid regular expression/);
    // Network.
    const net = await call("read_network_requests", { urlPattern: "api/data" });
    assert.match(net, /^GET 200 http:\/\/127\.0\.0\.1:\d+\/api\/data\?x=1 \(fetch, \d+ ms\)/);
    assert.match(await call("read_network_requests", {}), /GET 200 http:\/\/127\.0\.0\.1:\d+\/ \(document/);
    // Mouse and keys, by point.
    await call("computer", { action: "left_click", coordinate: [50, 30] });
    await call("computer", { action: "left_click", coordinate: [50, 30], modifiers: "ctrl+shift" });
    await call("computer", { action: "right_click", coordinate: [50, 30] });
    await call("computer", { action: "double_click", coordinate: [50, 30] });
    await call("computer", { action: "triple_click", coordinate: [60, 90] });
    await call("computer", { action: "left_click_drag", start_coordinate: [420, 30], coordinate: [700, 30] });
    const L1 = await log();
    for (const w of ["click:", "click:ctrlshift", "right", "dbl", "triple", "down", "up:700"]) assert.ok(L1.includes(w), w + " in " + JSON.stringify(L1));
    // Type where the focus is, and keys.
    await call("computer", { action: "left_click", coordinate: [100, 240] });
    await call("computer", { action: "type", text: "shoes" });
    await call("computer", { action: "key", text: "ctrl+a Backspace" });
    await call("computer", { action: "type", text: "boots" });
    assert.match(await call("javascript_tool", { text: "document.getElementById('q').value" }), /^boots/);
    // Scroll: down and right at a point; scroll_to by ref; wait.
    await call("computer", { action: "scroll", scroll_direction: "down", scroll_amount: 5, coordinate: [640, 400] });
    await call("computer", { action: "scroll", scroll_direction: "right", scroll_amount: 2 });
    assert.match(await call("javascript_tool", { text: "scrollY + ',' + scrollX" }), /^500,200/);
    const found = await call("find", { query: "far away" });
    const farRef = (/^(e\d+): /m.exec(found) || [])[1];
    assert.ok(farRef, found);
    await call("computer", { action: "scroll_to", ref: farRef });
    assert.ok(Number((await call("javascript_tool", { text: "String(scrollY)" })).split("\n")[0]) > 1500);
    assert.match(await call("computer", { action: "wait", duration: 0.2 }), /^Waited 0\.2 seconds/);
    assert.match(await call("computer", { action: "wait", duration: 31 }), /0 to 30 seconds/);
    await call("javascript_tool", { text: "scrollTo(0, 0); 1" });
    // Screenshot and zoom get ids; upload_image puts one in a file field and drops one on a target.
    const shot = await call("computer", { action: "screenshot" });
    const sid = (/image id: (ss_\d+)/.exec(shot) || [])[1];
    assert.ok(sid, shot);
    const zoom = await call("computer", { action: "zoom", region: [0, 0, 200, 100] });
    const zid = (/image id: (ss_\d+)/.exec(zoom) || [])[1];
    assert.ok(zid && zid !== sid, zoom);
    assert.ok(pics.includes("png"), "the zoom is shown to Coder");
    const look = await call("read_page", { filter: "interactive" });
    const fileRef = (/"Picture"[^\n]*\[ref=(e\d+)\]/.exec(look) || [])[1];
    assert.ok(fileRef, look);
    assert.doesNotMatch(look, /heading "Lab page"/, "interactive only");
    assert.match(await call("upload_image", { imageId: sid, ref: fileRef, filename: "lab.png" }), /Uploaded the image as lab\.png/);
    assert.match(await call("upload_image", { imageId: zid, coordinate: [450, 120] }), /Uploaded the image as screenshot\.png/);
    assert.match(await call("upload_image", { imageId: "ss_999", coordinate: [450, 120] }), /there is no image/);
    const L2 = await log();
    assert.ok(L2.includes("file:lab.png"), JSON.stringify(L2));
    assert.ok(L2.some((x) => /^drop:screenshot\.png:\d+$/.test(x)), JSON.stringify(L2));
    // get_page_text: the main part's text.
    const text = await call("get_page_text", {});
    assert.match(text, /Lab page/); assert.match(text, /quick brown fox/);
    // find with a regex; nothing.
    assert.match(await call("find", { query: "/^button \"Alpha\"/" }), /1 match:\ne\d+: button "Alpha"/);
    assert.match(await call("find", { query: "zebra" }), /^Nothing on the page matches/);
    // A dialog: answered and said in the result.
    const saved = await call("find", { query: "button save" });
    const saveRef = (/^(e\d+): /m.exec(saved) || [])[1];
    assert.match(await call("computer", { action: "left_click", ref: saveRef }), /The page showed a message “Saved!”, closed with OK\./);
    assert.ok((await log()).includes("alerted"));
    // Resize: the page's size and the owner's view follow.
    assert.match(await call("resize_window", { width: 800, height: 600 }), /800×600/);
    assert.match(await call("javascript_tool", { text: "innerWidth + 'x' + innerHeight" }), /^800x600/);
    const scr = await hub.screen({});
    assert.deepEqual([scr.w, scr.h], [800, 600]);
    assert.match(await call("computer", { action: "left_click", coordinate: [900, 30] }), /outside the page \(800×600\)/);
    assert.match(await call("resize_window", { width: 100, height: 600 }), /width is 320 to 2560/);
    await call("resize_window", { width: 1280, height: 800 });
    // Back and forward.
    await call("navigate", { url: base + "/next" });
    assert.match(await call("navigate", { url: "back" }), /Page: Lab/);
    assert.match(await call("navigate", { url: "forward" }), /Page: Next/);
    // Sign-in page and captcha: the note to ask the owner to take over.
    assert.ok((await call("navigate", { url: base + "/login" })).includes(LOGIN_NOTE));
    assert.ok((await call("navigate", { url: base + "/captcha" })).includes(CAPTCHA_NOTE));
    assert.ok(!(await call("navigate", { url: base + "/next" })).includes(LOGIN_NOTE));
    // file_upload into a second tab.
    assert.match(await call("tabs_create_mcp", {}), /"tabId":2/);
    await call("navigate", { url: base + "/upload", tabId: 2 });
    const up = await call("read_page", { tabId: 2 });
    const docRef = (/"Doc"[^\n]*\[ref=(e\d+)\]/.exec(up) || [])[1];
    assert.ok(docRef, up);
    assert.match(await call("file_upload", { paths: ["note.txt"], ref: docRef, tabId: 2 }), /Uploaded note\.txt/);
    assert.match(await call("javascript_tool", { text: "document.title", tabId: 2 }), /^got note\.txt/);
    // Each tab keeps its own logs.
    assert.doesNotMatch(await call("read_network_requests", { tabId: 2 }), /api\/data/);
    // Cleared: the tabs close; the first is left blank.
    assert.deepEqual(await CH.closeChromeTabs(hub), { closed: true });
    const tabs = JSON.parse(await call("tabs_context_mcp", {}));
    assert.deepEqual(tabs.tabs.map((t) => [t.tabId, t.url]), [[1, "about:blank"]]);
  } finally {
    site.close();
    spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]);
  }
});

test("BG6 Gloopy's hub is as it was: no console, network or other new steps", { skip: !hasBrowser() && "no Playwright Chromium on this machine" }, async () => {
  const dir = path.join(mkdtempSync(path.join(tmpdir(), "bg-ghub-")), "browser");
  const ghub = makeBrowserHub({ dir });
  try {
    await assert.rejects(ghub.cc("console", {}), /not available in this browser/);
    await assert.rejects(ghub.cc("resize", { width: 800, height: 600 }), /not available in this browser/);
    assert.match(await ghub.act({ action: "look" }).then((r) => r.text), /Did: Looked/);
  } finally { spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]); }
});

// ── THE CARD ON THE PAGE (Playwright, stubbed API) ─────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.BROWSER_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

test("BG7 page: the site ask and the browser plan ask come one window at a time (2026-12-12): the plan shows once the site is answered, both answered", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const events = [{ type: "user", text: "Check the shop" },
      { type: "permission", pid: "pa1site", tool: "browser_site", id: "b1", site: "shop.example", url: "https://shop.example/cart", what: "Coder wants to use shop.example", why: "Coder's browser would open shop.example for the first time in this chat." },
      { type: "permission", pid: "pa2plan", tool: "browser_plan", id: "b2", sites: ["news.example", "docs.example"], steps: ["Open the news", "Read the docs"], what: "Coder's browser plan: news.example, docs.example" }];
    const project = { id: "c1", title: "Check the shop", repo: "ana/shop", branch: "coder/c1", base: "main", at: Date.now(), status: "running" };
    const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
    const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: "block", deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const answers = [], errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.route("https://gofarther.test/**", async (route) => {
      const u = new URL(route.request().url()), m = route.request().method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      if (/\/answer$/.test(u.pathname) && m === "POST") { answers.push(JSON.parse(route.request().postData() || "{}")); return route.fulfill({ contentType: "application/json", body: '{"ok":true}' }); }
      if (u.pathname === "/api/coder/projects") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ projects: [project] }) });
      if (u.pathname === "/api/coder/github") return route.fulfill({ contentType: "application/json", body: '{"connected":true,"login":"ana"}' });
      if (u.pathname === "/api/coder/projects/c1") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ project, queue: [], events }) });
      // (The chat is still running, waiting on its asks: its state poll says so, so the windows never vanish under a slow run.)
      if (u.pathname === "/api/coder/projects/c1/state") return route.fulfill({ contentType: "application/json", body: JSON.stringify({ running: true, project, events: events.slice(Number(u.searchParams.get("since")) || 0), next: events.length }) });
      if (u.pathname.startsWith("/api/")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(u.pathname.includes("/events") ? { events, project } : {}) });
      const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
      if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
      return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
    });
    await page.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
    await page.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#gfRecents [data-chat='c1']", { timeout: 15000 });
    // (A running chat opens by itself as the last chat, its window over the page; otherwise open it from the sidebar.)
    if (!(await page.waitForSelector(".cd-permin", { timeout: 4000 }).catch(() => null))) await page.click("#gfRecents [data-chat='c1']");
    await page.waitForSelector(".cd-permin [data-perm='pa1site'] [data-perm-choice]", { timeout: 15000 });
    const site = page.locator("[data-perm='pa1site']");
    assert.deepEqual((await site.locator("[data-perm-choice]").allTextContents()).map((t) => t.replace(/↵|esc/g, "").trim()), ["Yes", "No, and tell Coder what to do differently"]);
    assert.match(await site.textContent(), /Browser\s*shop\.example/);
    assert.equal(await page.locator(".cd-permin").count(), 1, "one window at a time");
    assert.equal(await page.locator("[data-perm='pa2plan']").count(), 0, "the plan waits behind the site ask");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "browser-gaps-1130-site-card.png") });
    await site.locator("[data-perm-choice='yes']").click();
    for (let i = 0; i < 300 && !answers.some((a) => a.pid === "pa1site"); i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(answers.some((a) => a.pid === "pa1site" && a.choice === "yes"), JSON.stringify(answers));
    // The next ask shows once this one is answered.
    await page.waitForSelector(".cd-permin [data-perm='pa2plan'] [data-perm-choice]", { timeout: 15000 });
    const plan = page.locator("[data-perm='pa2plan']");
    // (No repaint loop while the window is up, 2026-12-12: across two polls the window and the sidebar's row stay the same nodes.)
    assert.deepEqual(await page.evaluate(() => new Promise((ok) => { const m = document.querySelector(".cd-permin"), r = document.querySelector("#gfRecents [data-chat='c1']"); setTimeout(() => ok([m.isConnected, r.isConnected]), 3500); })), [true, true]);
    assert.deepEqual((await plan.locator("[data-perm-choice]").allTextContents()).map((t) => t.replace(/↵|esc/g, "").trim()), ["Approve plan", "Deny"]);
    assert.match(await plan.textContent(), /news\.example, docs\.example/);
    assert.match(await plan.textContent(), /1\. Open the news/);
    assert.equal(await page.locator("[data-perm='pa1site']").count(), 0, "the answered ask left nothing");
    for (const t of [await plan.textContent()]) assert.doesNotMatch(t, /Claude|Anthropic/);
    await plan.locator("[data-perm-choice]").first().click();
    for (let i = 0; i < 300 && !answers.some((a) => a.pid === "pa2plan"); i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.ok(answers.some((a) => a.pid === "pa2plan" && a.choice !== "no"), JSON.stringify(answers));
    await page.waitForFunction(() => !document.querySelector(".cd-permin"), null, { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
