// THE BUILT-IN BROWSER'S FIXES OF 2026-12-22 ON THE AGENT'S SIDE (docs/tool-by-tool.md section 20): keys, clicks, addresses, frames of
// other sites, offered files, opened tabs, small pictures and rules with a port, on a pretend browser. The same through the real one:
// browser-limits-1222.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromeTool, keysOf, clickModifiers, pointOf, navTarget, shotThumb, hostPort } from "../container/coder-chrome.mjs";
import { browserSiteDecision } from "../container/coder-perms.mjs";

function browser(over = {}) {
  const did = [];
  const hub = { did, running: async () => true, describe: async () => ({ url: "http://localhost:3000/", title: "T" }), stage: async () => ({ staged: "u1" }), evaluate: async () => ({ result: "1" }),
    act: async (a, lane) => { did.push([a, lane]); return { text: "Did: x\nPage: T\nAddress: http://localhost:3000/\n\n- button \"Go\" [ref=e1]" }; }, cc: async (op, a, lane) => { did.push([op, a, lane]); return op === "hidden" ? { hidden: [] } : op === "elInfo" ? null : { text: "- button \"Go\" [ref=e1]" }; }, ...over };
  return hub;
}
async function run(hub, name, args, ctx = {}) {
  const out = { text: "", cards: [], events: [] };
  out.end = await chromeTool(name, { args, id: "x", deps: { chrome: hub }, emit: (e) => out.events.push(e), reply: (t) => { out.text = t; }, askOwner: async (c) => { out.cards.push(c); return { choice: (ctx.answer && ctx.answer(c)) || "yes" }; }, answerOutcome: (a) => (a.choice === "no" ? "no" : "go"), siteRule: () => ({}), ...ctx });
  return out;
}

test("BF1 keys and modifiers: the plus key, win, and names that don't exist are refused, nothing pressed (BR21)", async () => {
  assert.deepEqual(keysOf("ctrl+a + ctrl++ win+d"), ["Control+a", "+", "Control++", "Meta+d"]);
  assert.throws(() => keysOf("banana"), /there is no key "banana"/);
  assert.throws(() => keysOf("hyper+a"), /there is no modifier "hyper"/);
  assert.equal(clickModifiers("Ctrl+windows"), "ctrl+cmd");
  const hub = browser();
  let r = await run(hub, "computer", { action: "left_click", coordinate: [5, 5], modifiers: "banana" });
  assert.match(r.text, /no modifier "banana"/);
  r = await run(hub, "computer", { action: "key", text: "a", repeat: 101 });
  assert.match(r.text, /repeat is 1 to 100/);
  assert.equal(hub.did.length, 0);
  await run(hub, "computer", { action: "key", text: "a b", repeat: 50 });
  const presses = hub.did.filter(([a]) => a.action === "press");
  assert.equal(presses.length, 100);
  assert.deepEqual(presses.map(([a]) => !!a.quiet), [...Array(99).fill(true), false], "the page is looked at once, at the end");
});
test("BF2 a coordinate is two numbers (BR20)", async () => {
  assert.deepEqual(pointOf(["3", 4]), [3, 4]);
  for (const c of [["a", 2], [1], [NaN, 1], [null, 1], ["", 1], [1, 2, 3]]) assert.throws(() => pointOf(c), /two numbers/);
  const hub = browser();
  for (const action of ["left_click", "hover", "scroll"]) assert.match((await run(hub, "computer", { action, coordinate: ["a", 2], scroll_direction: "down" })).text, /give coordinate/);
  assert.match((await run(hub, "computer", { action: "left_click_drag", start_coordinate: ["a", 2], coordinate: [1, 2] })).text, /give start_coordinate/);
  assert.equal(hub.did.length, 0);
});
test("BF3 an address with no scheme goes to the browser as the site check read it (BR6)", async () => {
  for (const [u, to] of [["localhost:3000/a", "http://localhost:3000/a"], ["127.0.0.1:80", "http://127.0.0.1:80"], ["app.localhost:5", "http://app.localhost:5"], ["[::1]:3", "http://[::1]:3"], ["example.com:8080", "https://example.com:8080"]]) {
    assert.equal(navTarget(u), to);
    const hub = browser();
    await run(hub, "navigate", { url: u }, { allowAll: true });
    assert.equal(hub.did.find(([a]) => a.action === "open")[0].url, to);
  }
});
test("BF4 a rule with a port covers that port; one without covers all (BR27)", () => {
  assert.equal(hostPort("http://a.test/x"), "a.test:80"); assert.equal(hostPort("https://a.test/"), "a.test:443"); assert.equal(hostPort("http://a.test:81/"), "a.test:81");
  const deny = { deny: ["Browser(domain:a.test:80)"] };
  assert.equal(browserSiteDecision("a.test:80", deny).verdict, "deny");
  assert.equal(browserSiteDecision("a.test:443", deny).verdict, "");
  assert.equal(browserSiteDecision("a.test:443", { deny: ["Browser(domain:a.test)"] }).verdict, "deny");
  assert.equal(browserSiteDecision("b.a.test:443", { deny: ["Browser(domain:*.a.test)"] }).verdict, "deny");
});

const FRAMED = { text: "Did: x\nPage: T\nAddress: http://localhost:3000/\n\n- heading \"H\" [level=1] [ref=e1]\n- iframe \"Pay\" [frame f1 of pay.test]\n- iframe \"Own\":\n  - button \"Mine\" [ref=f2e1]", frames: [{ id: "f1", host: "pay.test", url: "http://pay.test/x", text: "- textbox \"Coupon\" [ref=f1e1]\n- iframe \"Deep\" [frame f3 of bank.test]" }, { id: "f3", host: "bank.test", url: "http://bank.test/", text: "- text: Balance" }] };
test("BF5 a frame of another site is given only when its site is open to Coder; its refs work only then (BR10)", async () => {
  const hub = browser({ act: async (a, lane) => { hub.did.push([a, lane]); return FRAMED; } });
  let r = await run(hub, "read_page", {});
  assert.match(r.text, /frame f1 of pay\.test\]: \(a frame of pay\.test is not shown: that site is not allowed yet \(request_access asks the owner\)\)/);
  assert.doesNotMatch(r.text, /Coupon|Balance/);
  assert.equal(r.cards.length, 0, "no card for a frame");
  assert.match((await run(hub, "computer", { action: "left_click", ref: "f1e1" })).text, /there is no element f1e1/);
  assert.doesNotMatch((await run(hub, "computer", { action: "left_click", ref: "f2e1" })).text, /there is no element/, "a frame of the page's own site");
  const siteRule = (h) => (/^bank/.test(h) ? { verdict: "deny", rule: "Browser(domain:bank.test)" } : {});
  r = await run(hub, "read_page", {}, { auto: true, siteRule });
  assert.match(r.text, /pay\.test\]:\n  - textbox "Coupon" \[ref=f1e1\]\n  - iframe "Deep" \[frame f3 of bank\.test\]: \(a frame of bank\.test is not shown: the owner's rule Browser\(domain:bank\.test\) blocks/);
  assert.doesNotMatch(r.text, /Balance/);
  assert.doesNotMatch((await run(hub, "computer", { action: "left_click", ref: "f1e1" }, { auto: true, siteRule })).text, /there is no element/);
  r = await run(hub, "find", { query: "coupon" }, { auto: true, siteRule });
  assert.match(r.text, /f1e1: textbox "Coupon"/);
  assert.equal(hub.did.filter(([a]) => a && a.action === "look").at(-1)[0].full, true, "find reads the whole page (BR11)");
});

test("BF6 a file a page offers: a card in every mode, saved after Yes; No drops it; a denied site's is dropped with no card; the click's own card is enough for its file (BR9)", async () => {
  const offer = (n = 1) => ({ text: "- button \"Go\" [ref=e1]", downloads: Array.from({ length: n }, (_, i) => ({ id: "d" + i, file: "a.zip", url: "http://files.test/a.zip", size: 2048 })) });
  const make = (n, el = null) => { const hub = browser({ act: async () => offer(n), cc: async (op, a) => { hub.did.push([op, a]); return op === "download" ? { path: "/home/me/Downloads/a.zip", size: 2048 } : op === "elInfo" ? el : { hidden: [] }; } }); return hub; };
  const steps = (hub) => hub.did.filter(([op]) => /^download/.test(op)).map(([op, a]) => op + ":" + a.id);
  let hub = make(2), r = await run(hub, "computer", { action: "left_click", ref: "e1" }, { auto: true });
  assert.deepEqual(r.cards.map((c) => [c.tool, c.risk, c.what]), Array(2).fill(["browser_risk", "download", "Download \"a.zip\" from files.test (2 KB)"]));
  assert.match(r.text, /Downloaded "a\.zip" from files\.test to \/home\/me\/Downloads\/a\.zip \(2,048 bytes\)/);
  assert.deepEqual(steps(hub), ["download:d0", "download:d1"]);
  hub = make(2); r = await run(hub, "computer", { action: "left_click", ref: "e1" }, { answer: () => "no" });
  assert.equal(r.cards.length, 1); assert.deepEqual(steps(hub), ["downloadNo:d0", "downloadNo:d1"]); assert.match(r.text, /said no/);
  hub = make(1); r = await run(hub, "computer", { action: "left_click", ref: "e1" }, { auto: true, siteRule: (h) => (/^files/.test(h) ? { verdict: "deny", rule: "R" } : {}) });
  assert.equal(r.cards.length, 0); assert.deepEqual(steps(hub), ["downloadNo:d0"]); assert.match(r.text, /not downloaded: the owner's rule R blocks files\.test/);
  hub = make(1, { tag: "a", name: "Download the archive" }); r = await run(hub, "computer", { action: "left_click", ref: "e1" }, { auto: true });
  assert.equal(r.cards.length, 1); assert.match(r.cards[0].what, /^Click /); assert.deepEqual(steps(hub), ["download:d0"]);
});

test("BF7 a tab a page opened is told; its page only when its site is open to Coder (BR8)", async () => {
  const hub = browser({ act: async (a, lane) => (lane === 1 ? { text: "- heading \"Inside\" [ref=e1]" } : { text: "- button \"Go\" [ref=e1]", opened: [2] }), describe: async (_r, lane) => ({ url: lane === 1 ? "http://new.test/" : "http://localhost:3000/", title: "" }) });
  let r = await run(hub, "computer", { action: "left_click", ref: "e1" });
  assert.match(r.text, /opened a new tab, tab 2 \(new\.test\)/); assert.match(r.text, /not given: that site is not allowed yet/); assert.doesNotMatch(r.text, /Inside/); assert.equal(r.cards.length, 0);
  r = await run(hub, "computer", { action: "left_click", ref: "e1" }, { auto: true });
  assert.match(r.text, /Inside/);
});

test("BF8 the chat's small picture is the desktop app's own when it sends one (BR31); the page's row for a refused site (BR33)", () => {
  assert.deepEqual(shotThumb(null, "aGVsbG8="), ["data:image/jpeg;base64,aGVsbG8="]);
  assert.equal(shotThumb(null, "\"><script>"), null);
  const chrome = readFileSync(new URL("../container/coder-chrome.mjs", import.meta.url), "utf8"), safety = readFileSync(new URL("../container/coder-browser-safety.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(chrome + safety, /on the Tools page/);
});
