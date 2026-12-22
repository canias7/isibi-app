// HELPERS WITH THE BROWSER (2026-12-22, docs/tool-by-tool.md O-BR3), over a stand-in pane: HB1 a helper's hub; HB2 who gets which browser
// tools; HB7 a helper's card on the page. The desktop app's half: coder/desktop/test/browser-helpers-1222.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as CH from "../container/coder-chrome.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as A from "../container/coder-agents.mjs";
import { CHROME_TOOL_NAMES } from "../container/coder-extra-names.mjs";
import { chromium, skip, cardPage } from "./browser-card-harness.mjs";

const run = async (h, name, args, more = {}) => {
  const out = [], cards = [];
  await CH.chromeTool(name, { args, id: "c1", deps: { chrome: h }, emit: () => {}, reply: (t) => out.push(t), canAsk: () => true, askOwner: async (c) => { cards.push(c); return more.answer || { choice: "no" }; }, answerOutcome: (a) => (a.choice === "no" ? "no" : "go"), addRule: () => {}, siteRule: () => ({}), ...more });
  return { out: String(out[0] || ""), cards };
};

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
  const browser = (type) => A.typeTools(type).filter((n) => CHROME_TOOL_NAMES.includes(n)), acts = ["computer", "form_input", "javascript_tool", "file_upload", "upload_image", "browser_batch", "gif_creator", "preview_start", "update_plan"];
  assert.deepEqual([...browser("general-purpose")].sort(), [...CHROME_TOOL_NAMES].sort());
  for (const t of ["Explore", "Plan"]) { for (const n of ["navigate", "read_page", "get_page_text"]) assert.ok(browser(t).includes(n), t + " " + n); for (const n of acts) assert.ok(!browser(t).includes(n), t + " " + n); }
  assert.equal(names({}).length, CHROME_TOOL_NAMES.length); assert.deepEqual(names({ tools: ["Read"] }), []);
  for (const all of ["Browser", "mcp__claude-in-chrome", "mcp__claude-in-chrome__*", "mcp__Claude_Browser", "mcp__*"]) { assert.equal(names({ tools: ["Read", all] }).length, CHROME_TOOL_NAMES.length, all); assert.deepEqual(names({ disallowedTools: [all] }), [], all); }
  assert.deepEqual(names({ tools: ["mcp__claude-in-chrome__navigate", "mcp__Claude_Browser__preview_start"] }).sort(), ["navigate", "preview_start"]);
  assert.ok(!names({ disallowedTools: ["mcp__claude-in-chrome__javascript_tool"] }).includes("javascript_tool"));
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
