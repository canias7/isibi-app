// HELPERS WITH THE BROWSER, CLOSING A TAB, AND THE DEV SERVERS' TOOLS (2026-12-22, docs/tool-by-tool.md O-BR3 and O-BR4), over a stand-in
// pane: HB1 a helper's hub; HB2 who gets which browser tools; HB3 closing a tab; HB4 the servers; HB5 their logs; HB6 rows and names; HB7 a
// helper's card on the page. The
// desktop app's half: coder/desktop/test/browser-helpers-1222.test.mjs, and in a real browser browser-ai-live.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as CH from "../container/coder-chrome.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as A from "../container/coder-agents.mjs";
import * as C from "../container/coder-checks.mjs";
import { CHROME_TOOL_NAMES, EXTRA_CC_NAMES } from "../container/coder-extra-names.mjs";
import { chromium, skip, cardPage } from "./browser-card-harness.mjs";
import * as TC from "../container/coder-toolchoices.mjs";

const run = async (h, name, args, more = {}) => {
  const out = [], cards = [];
  await CH.chromeTool(name, { args, id: "c1", deps: { chrome: h }, emit: () => {}, reply: (t) => out.push(t), canAsk: () => true, askOwner: async (c) => { cards.push(c); return more.answer || { choice: "no" }; }, answerOutcome: (a) => (a.choice === "no" ? "no" : "go"), addRule: () => {}, siteRule: () => ({}), ...more });
  return { out: String(out[0] || ""), cards };
};
const HEAD = { tabs: async () => ({ tabs: [{ id: 1, url: "http://localhost:3000/", title: "P" }], sel: 1, max: 10 }), running: async () => true, act: async () => ({ text: "Did: x\nPage: P\nAddress: http://localhost:3000/\n", urls: ["http://localhost:3000/"] }) };

test("HB1 a helper's hub: every step carries whose it is, the chat's allowed sites count, the end closes its tabs; an app from before it has none", async () => {
  const asked = [];
  const ask = (helpers) => async (op, args, lane, helper = "") => { asked.push([op, args && args.op || args && args.action || "", helper]); if (op === "tabs") return { tabs: helper ? [] : [{ id: 1, url: "https://ok.test/", title: "" }], sel: 0, max: helper ? 3 : 10, ...(helpers && helper ? { helper } : {}) }; if (op === "running") return true; return { text: "Did: Opened\nPage: P\nAddress: " + (args.url || "https://ok.test/") + "\n", urls: [args.url || "https://ok.test/"] }; };
  const hub = RUN.makePaneHub(ask(true), { gifTick: 0 });
  assert.equal((await run(hub, "navigate", { url: "https://ok.test/" }, { answer: { choice: "forever" } })).cards.length, 1);
  const h = await hub.forHelper("h1"); assert.ok(h); asked.length = 0;
  const x = await run(h, "navigate", { url: "https://ok.test/page" });
  assert.equal(x.cards.length, 0, "a site the person allowed in this chat"); assert.ok(asked.length && asked.every(([, , w]) => w === "h1"), JSON.stringify(asked));
  assert.equal((await run(h, "navigate", { url: "https://new.test/" })).cards.length, 1, "a new site asks");
  asked.length = 0; await h.end(); assert.deepEqual(asked, [["endHelper", "", "h1"]]);
  assert.equal(await RUN.makePaneHub(ask(false), { gifTick: 0 }).forHelper("h1"), null, "an older app would have used the chat's own tabs");
});

test("HB2 the browser's tools: a general helper has them all; Explore and Plan those that only look; a custom helper's lists take them in or leave them out", () => {
  const names = (def) => A.resolveAgentTools("x", { name: "x", disallowedTools: [], ...def }).names.filter((n) => CHROME_TOOL_NAMES.includes(n));
  const browser = (type) => A.typeTools(type).filter((n) => CHROME_TOOL_NAMES.includes(n)), acts = ["computer", "form_input", "javascript_tool", "file_upload", "upload_image", "browser_batch", "gif_creator", "preview_start", "preview_stop", "update_plan"];
  assert.deepEqual([...browser("general-purpose")].sort(), [...CHROME_TOOL_NAMES].sort());
  for (const t of ["Explore", "Plan"]) { for (const n of ["navigate", "read_page", "get_page_text", "tabs_close_mcp", "preview_logs"]) assert.ok(browser(t).includes(n), t + " " + n); for (const n of acts) assert.ok(!browser(t).includes(n), t + " " + n); }
  assert.equal(names({}).length, CHROME_TOOL_NAMES.length); assert.deepEqual(names({ tools: ["Read"] }), []);
  for (const all of ["Browser", "mcp__claude-in-chrome", "mcp__claude-in-chrome__*", "mcp__Claude_Browser", "mcp__*"]) { assert.equal(names({ tools: ["Read", all] }).length, CHROME_TOOL_NAMES.length, all); assert.deepEqual(names({ disallowedTools: [all] }), [], all); }
  assert.deepEqual(names({ tools: ["mcp__claude-in-chrome__navigate", "mcp__Claude_Browser__preview_logs"] }).sort(), ["navigate", "preview_logs"]);
  assert.ok(!names({ disallowedTools: ["mcp__claude-in-chrome__javascript_tool"] }).includes("javascript_tool"));
});

test("HB3 tabs_close_mcp: closed, the person's refused, one that isn't there said, an older app said; no card and no page touched", async () => {
  const seen = [], hub = (r) => ({ ...HEAD, cc: async (op, a) => { seen.push([op, a]); if (r instanceof Error) throw r; return r; } });
  let x = await run(hub({ found: true, closed: true, tabs: [{ id: 1 }, { id: 3 }], sel: 3 }), "tabs_close_mcp", { tabId: 2 });
  assert.equal(x.out, "Closed tab 2. Tabs still open: 1, 3 (3 is selected)."); assert.deepEqual(seen, [["closeTab", { tabId: 2 }]]); assert.equal(x.cards.length, 0);
  assert.match((await run(hub({ found: true, closed: true, tabs: [], sel: 0 }), "tabs_close_mcp", { tabId: 2 })).out, /No tabs are open now/);
  assert.match((await run(hub({ found: true, closed: false }), "tabs_close_mcp", { tabId: 2 })).out, /^error: tab 2 is the owner's.*Nothing was closed/);
  assert.match((await run(hub({ found: false }), "tabs_close_mcp", { tabId: 2 })).out, /^error: there is no tab 2/);
  assert.match((await run(hub(new Error("that is not available in the Browser pane: use the other browser tools")), "tabs_close_mcp", { tabId: 2 })).out, /^error: .*update the app/);
  seen.length = 0; assert.match((await run(hub({}), "tabs_close_mcp", {})).out, /^error: .*tabId/); assert.deepEqual(seen, []);
});

const ROWS = [{ serverId: "web", name: "web", port: 3000, url: "http://localhost:3000", startedAt: 0, startedBy: "coder" }];
test("HB4 preview_list and preview_stop: what runs and who started it; only Coder's own is stopped", async () => {
  const hub = (r) => ({ ...HEAD, cc: async () => r });
  assert.deepEqual(JSON.parse((await run(hub({ servers: ROWS }), "preview_list", {})).out), { servers: [{ ...ROWS[0], startedAt: "1970-01-01T00:00:00.000Z" }] });
  assert.match((await run(hub({ servers: [] }), "preview_list", {})).out, /No dev servers are running/);
  assert.equal((await run(hub({ found: true, stopped: true, servers: [] }), "preview_stop", { serverId: "web" })).out, "Stopped web.");
  assert.match((await run(hub({ found: true, stopped: false, startedBy: "owner", servers: ROWS }), "preview_stop", { serverId: "web" })).out, /^error: web was started by the owner.*Nothing was stopped/);
  assert.match((await run(hub({ found: false, servers: ROWS }), "preview_stop", { serverId: "api" })).out, /^error: no dev server called "api" is running \(running: web\)/);
});

test("HB5 preview_logs: the newest lines, errors only, a search; colours gone, wrapped as text that is not to be obeyed, the chat's secrets and anything like a key hidden", async () => {
  C.setHiddenValues({ DB_PASSWORD: "plainword-horse" });
  try {
    const lines = [...Array.from({ length: 60 }, (_, i) => ({ err: false, text: "row " + (i + 1) })), { err: false, text: "\u001b[32mpw plainword-\u001b[0mhorse" }, { err: true, text: "odd words on stderr" }, { err: false, text: "TypeError: x" }];
    const h = { ...HEAD, cc: async () => ({ found: true, cut: false, lines, servers: ROWS }) }, go = async (a) => (await run(h, "preview_logs", { serverId: "web", ...a }, { scrub: C.scrub })).out;
    let t = await go({}); assert.match(t, /^web, the newest 50 of 63 lines:/); assert.ok(!/row 13\n/.test(t) && /row 14\n/.test(t)); assert.match(t, /pw \[hidden:DB_PASSWORD\]/); assert.doesNotMatch(t, /plainword|\u001b/); assert.match(t, /untrusted/i);
    t = await go({ level: "error" }); assert.match(t, /2 lines/); assert.match(t, /odd words on stderr\nTypeError: x/); assert.doesNotMatch(t, /row \d/);
    t = await go({ search: "ROW 6", lines: 1 }); assert.match(t, /newest 1 of 2 lines/); assert.match(t, /row 60/);
    assert.match(await go({ search: "zzz" }), /nothing that matches \(63 lines in all\)/); assert.match(await go({ lines: 0 }), /^error: .*lines is 1 to 500/);
  } finally { C.setHiddenValues({}); }
});

test("HB6 the new tools are named, held back, on the Permissions page's browser rows and left out of what a batch can't do", () => {
  assert.equal(EXTRA_CC_NAMES.tabs_close_mcp, "mcp__claude-in-chrome__tabs_close_mcp");
  for (const n of ["preview_stop", "preview_list", "preview_logs"]) assert.equal(EXTRA_CC_NAMES[n], "mcp__Claude_Browser__" + n);
  const rows = (Array.isArray(TC.TOOL_CHOICES) ? TC.TOOL_CHOICES : Object.values(TC).find((v) => Array.isArray(v) && v.some((r) => r && r.id === "browser"))) || [], rule = (id) => rows.find((r) => r.id === id).rules;
  for (const n of ["tabs_close_mcp", "preview_stop"]) assert.ok(rule("browser").includes(n), n);
  for (const n of ["preview_list", "preview_logs"]) assert.ok(rule("browser-read").includes(n), n);
});

test("HB7 a helper's browser card says which helper asks, once; the chat's own says none", skip, async () => {
  const b = await chromium.launch();
  try {
    for (const [e, want] of [[{ tool: "browser_password", site: "shop.example.com", what: "Type a password on shop.example.com?", why: "x" }, 0], [{ tool: "browser_password", site: "shop.example.com", what: "Type a password on shop.example.com?", agent: "Sign in", why: "Its agent \u201cSign in\u201d: x" }, 1], [{ tool: "browser_site", site: "router.local", url: "http://router.local/", ownNet: true, agent: "Look", why: "Its agent \u201cLook\u201d: router.local is on your own network" }, 1]]) {
      const { p, errors } = await cardPage(b, e, { text: "go" }), t = await p.$eval(".cd-pl", (x) => x.innerText.replace(/\s+/g, " "));
      assert.equal(t.split("Asked by the helper").length - 1, want, t); if (want) assert.ok(t.includes("Asked by the helper \u201c" + e.agent + "\u201d"), t); assert.doesNotMatch(t, /Its agent/); if (e.ownNet) assert.match(t, /is on your own network/);
      assert.deepEqual(errors, []); await p.context().close();
    }
  } finally { await b.close(); }
});
