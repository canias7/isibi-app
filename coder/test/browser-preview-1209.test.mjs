// 2026-12-09: preview_start and request_access in Coder's browser (the reference app's built-in browser), local addresses
// never asked about, and a refused Write shown as failed. No model calls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as CH from "../container/coder-chrome.mjs";
import * as N from "../container/coder-extra-names.mjs";
import { CODER_TOOLS } from "../container/coder-agent.mjs";
import { DEFERRED_TOOLS, SEARCH_HINTS } from "../container/coder-toolsearch.mjs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const fakeHub = (preview = {}) => {
  const seen = [];
  return {
    seen,
    act: async (a, lane = 0) => { seen.push({ ...a, lane }); return { text: "Page: x" }; },
    running: async () => true,
    describe: async () => ({ url: "about:blank", title: "" }),
    cc: async (op, a, lane) => {
      seen.push({ op, ...a, lane });
      if (op === "previewStart") { if (preview.error) throw new Error(preview.error); return { name: a.name || "web", url: "http://localhost:3000", port: 3000, already: !!preview.already, moved: !!preview.moved, text: "Did: Opened\nPage: App" }; }
      return { text: "Page: x" };
    },
  };
};
const run = async (hub, name, args, more = {}) => {
  const out = [], cards = [], events = [];
  const answers = more.answers || [];
  const r = await CH.chromeTool(name, { args, id: "c" + Math.random(), deps: { chrome: hub }, emit: (e) => events.push(e), reply: (t) => out.push(t), canAsk: () => true,
    askOwner: async (card) => { cards.push(card); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.choice === "stop" ? "stop" : a.choice === "no" ? (a.comment ? "said" : "no") : "go"), ...more.ctx });
  return { r, out: out[0] || "", cards, events };
};

test("BP1 names: preview_start and request_access are offered, held back until tool_search, hinted, and say nothing of Claude", () => {
  const names = CODER_TOOLS.map((t) => t.function.name);
  for (const n of ["preview_start", "request_access"]) {
    assert.ok(N.CHROME_TOOL_NAMES.includes(n), n);
    assert.ok(names.includes(n), n + " offered");
    assert.ok(DEFERRED_TOOLS.includes(n), n + " deferred");
    assert.ok(SEARCH_HINTS[n], n + " hint");
    assert.equal(N.EXTRA_CC_NAMES[n], "mcp__Claude_Browser__" + n);
    const t = CH.CHROME_TOOLS.find((x) => x.function.name === n);
    assert.doesNotMatch(JSON.stringify(t), /Claude|Anthropic|\.claude\b/);
  }
  const ra = CH.CHROME_TOOLS.find((x) => x.function.name === "request_access").function.parameters;
  assert.deepEqual(ra.required, ["url"]);
  assert.deepEqual(ra.properties.scope.enum, ["once", "site"]);
  assert.match(read("container/coder-toolsizes.mjs"), /mcp__Claude_Browser__preview_start/);
});

test("BP2 preview_start: starts the launch config's server and opens it; one already running is just opened; url opens a tab", async () => {
  let hub = fakeHub();
  let x = await run(hub, "preview_start", { name: "web" });
  assert.equal(x.cards.length, 0);
  assert.deepEqual(hub.seen.find((s) => s.op === "previewStart"), { op: "previewStart", name: "web", lane: 0 });
  assert.match(x.out, /^Started web \(\.coder\/launch\.json\); it answers at http:\/\/localhost:3000 and is open in the browser\./);
  assert.match(x.out, /"url":"http:\/\/localhost:3000"/);
  hub = fakeHub({ already: true });
  x = await run(hub, "preview_start", {});
  assert.match(x.out, /^web is already running at http:\/\/localhost:3000; opened it in the browser\./);
  hub = fakeHub({ error: "this folder has no .coder/launch.json: create one" });
  x = await run(hub, "preview_start", {});
  assert.match(x.out, /^error: this folder has no \.coder\/launch\.json/);
  // url: the site check applies (a new site asks), a local address never asks.
  hub = fakeHub();
  x = await run(hub, "preview_start", { url: "http://localhost:5173/" });
  assert.equal(x.cards.length, 0);
  assert.equal(hub.seen.filter((s) => s.action).at(-1).url, "http://localhost:5173/");
  assert.match(x.out, /"tabId":1/);
  x = await run(hub, "preview_start", { url: "https://docs.example/" }, { answers: [{ choice: "no" }] });
  assert.equal(x.cards[0].tool, "browser_site");
  assert.equal(x.r, "no");
});

test("BP3 local addresses never ask: localhost, *.localhost, 127.0.0.1, [::1]", async () => {
  const hub = fakeHub();
  for (const u of ["http://localhost:3000/", "http://app.localhost:8080/", "http://127.0.0.1:4000/", "http://[::1]:3000/"]) assert.equal((await run(hub, "navigate", { url: u })).cards.length, 0, u);
  assert.equal(CH.isLocalHost("example.com"), false);
  assert.equal(CH.isLocalHost("localhost.evil.com"), false);
});

test("BP4 request_access: the card asks Allow or Deny; Allow is remembered (rule saved), once is once, deny moves on, Auto skips", async () => {
  let hub = fakeHub();
  const rules = [];
  let x = await run(hub, "request_access", { url: "https://news.example/a" }, { answers: [{ choice: "forever" }], ctx: { addRule: (r) => rules.push(r) } });
  assert.equal(x.cards.length, 1);
  assert.deepEqual([x.cards[0].tool, x.cards[0].site, x.cards[0].what, x.cards[0].scope, x.cards[0].keep], ["browser_access", "news.example", "Allow the browser to use news.example?", "site", true]);
  assert.deepEqual(rules, ["Browser(domain:news.example)"]);
  assert.match(x.out, /remembered/);
  assert.equal((await run(hub, "navigate", { url: "https://news.example/b" })).cards.length, 0, "never asks again");
  assert.match((await run(hub, "request_access", { url: "news.example" })).out, /already allowed/);
  // once
  hub = fakeHub();
  x = await run(hub, "request_access", { url: "https://one.example/", scope: "once" }, { answers: [{ choice: "yes" }] });
  assert.equal(x.cards[0].scope, "once");
  assert.equal((await run(hub, "navigate", { url: "https://one.example/" })).cards.length, 0, "the next opening goes");
  assert.equal((await run(hub, "navigate", { url: "https://one.example/" }, { answers: [{ choice: "no" }] })).cards.length, 1, "then it asks again");
  // deny
  x = await run(hub, "request_access", { url: "https://no.example/" }, { answers: [{ choice: "no" }] });
  assert.equal(x.r, "no");
  // Auto mode, local, rules
  x = await run(hub, "request_access", { url: "https://auto.example/" }, { ctx: { auto: true } });
  assert.equal(x.cards.length, 0);
  assert.match(x.out, /Auto mode/);
  assert.match((await run(hub, "request_access", { url: "http://localhost:3000" })).out, /needs no approval/);
  x = await run(hub, "request_access", { url: "https://bad.example/" }, { ctx: { siteRule: () => ({ verdict: "deny", rule: "Browser(domain:bad.example)" }) } });
  assert.match(x.out, /blocks bad\.example/);
  assert.match((await run(hub, "request_access", { url: "" })).out, /give url/);
});

test("BP5 page: the access card's words and choices; the desktop pane answers previewStart", () => {
  const js = read("public/coder.js");
  assert.match(read("public/ask-card.js"), /if \(e\.tool === 'browser_access'\) return w\('Use ' \+ \(e\.site \|\| 'this site'\) \+ ' in the browser\?'/); // (Allow and Decline alone since 2026-12-30)
  assert.match(js, /verb: 'Allow the browser to use', obj: \(e\.site \|\| ''\) \+ '\?'/);
  assert.match(js, /const BROWSER_CARDS = \['gloopy', 'browser_site', 'browser_access',/);
  const pane = read("desktop/browser-pane.js");
  assert.match(pane, /if \(op === "previewStart"\) \{/);
  assert.match(pane, /desk\.previewStart\(\{ folder, name: c\.name, open: false, by \}\)/);
});

test("BP6 a refused or failed Write or Edit shows its present verb (Write), never Wrote beside the error", () => {
  const js = read("public/coder.js");
  assert.match(js, /const fileFailed = state === 'bad' && \/\^\(write\|edit\|notebook_edit\)\$\/\.test\(String\(e\.tool \|\| ''\)\);/);
  assert.match(js, /: notYet \|\| fileFailed \? presentVerb\(e\.verb\) : e\.verb\)/);
});
