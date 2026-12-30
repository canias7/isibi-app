// WHERE A CONNECTOR'S PARTS MEET (2026-12-30): what the app says of its tools, through the Worker and the chat's computer to the screen, also from a
// computer or an app that runs older code. Everything is made up: no real service and no AI. The pages are the real ones, in Chromium.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { connectors, rec, net, done } from "./fixtures/connectors-page.mjs";
import { openChat, T as AT } from "./fixtures/phone-chat.mjs";
import * as M from "../src/coder-mcp.mjs";
import { toolTitle } from "../container/connector-input.mjs";
const P = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
let br; const browser = async () => (br ||= await chromium.launch()); after(async () => { await done(); if (br) await br.close(); });
const CODE = /[a-z]_[a-z]|MCP|\bURL\b/;

test("CJ1 a tool has one name wherever a person reads it: the app's own words, or its code name as words", () => {
  for (const [t, want] of [[{ name: "create_page" }, "Create page"], [{ name: "create_page", title: "Make a page" }, "Make a page"], [{ name: "API-post-search" }, "API post search"], [{ name: "getUserById" }, "Get User By Id"], [{ name: "mail.send" }, "Mail send"], [{ name: "x", title: "create_page" }, "Create page"], [{ name: "x", title: "Files v1.2" }, "Files v1.2"], [{ name: "GitHub_issue" }, "GitHub issue"], [{ name: "" }, ""], [{ name: "搜索" }, "搜索"]]) assert.equal(toolTitle(t), want);
  const list = [{ id: "c1", name: "Linear", tools: [{ name: "create_issue", inputSchema: {} }, { name: "list", title: "List them" }] }], { tools, map } = M.toolsFor(list, [], [], { side: "mates" });
  assert.deepEqual(tools.map((t) => [t.name, t.label, t.tool]), [["mcp__linear__create_issue", "Linear: Create issue", "create_issue"], ["mcp__linear__list", "Linear: List them", "list"]]);
  assert.equal(map.mcp__linear__create_issue.tool, "create_issue"); // (the app is still asked by its own name)
});

P("CJ2 the page says a tool as the server does, and what changed in an app by those names, on both sides and on a phone", async () => {
  const sch = { type: "object", properties: {} }, tools = [{ name: "create_page", description: "Makes one", inputSchema: sch }, { name: "search", title: "Search", inputSchema: sch }], ch = { added: ["create_page"], changed: ["search"], removed: ["drop_all_rows"] };
  for (const [at, phone] of [["/gloopy/plugins/connectors", false], ["/plugins/connectors", false], ["/gloopy/plugins/connectors", true]]) {
    const x = await connectors({ have: [rec("cnotion0001", "Notion", { changes: ch, tools })], w: net({ tools }), at, phone, ...(at[1] === "p" ? { gh: "on" } : {}) }), { p } = x;
    await p.click('.mcx-row:has-text("Notion") button'); await p.waitForSelector(".mcx-m .cx-warnbox");
    const t = (await p.innerText(".mcx-m")).replace(/\s+/g, " "); assert.match(t, /New: Create page Changed: Search Removed: Drop all rows/); assert.doesNotMatch(t, CODE);
    assert.deepEqual(x.errors, []); await x.end();
  }
});

P("CJ3 an app's question and its form, in plain words in Coder's chat and a Mate's: who asks, what for, each field by a name; also from a computer that sends the tool's code name", async () => {
  const b = await browser(), form = { type: "elicit", pid: "pform1", at: AT, connector: "Linear", tool: "Linear: create_issue", mode: "form", message: "Which project is it for?", requestedSchema: { type: "object", properties: { project_key: { type: "string" }, when: { type: "string", title: "By when" } }, required: ["project_key"] }, order: ["project_key", "when"] };
  const page = { type: "elicit", pid: "ppage1", at: AT, connector: "Linear", tool: "Linear: Create issue", mode: "url", message: "Agree to its terms.", url: "https://linear.example/terms" };
  for (const who of ["coder", "mate"]) {
    const o = await openChat(b, who, [{ type: "user", text: "File it", at: AT }, form, page], { running: true }), card = (n) => o.p.locator(o.A + ".cd-elicit").nth(n);
    await card(1).waitFor(); const t = (await card(0).innerText()).replace(/\s+/g, " "), u = (await card(1).innerText()).replace(/\s+/g, " ");
    assert.match(t, /^“Linear” asks you something While using Linear: Create issue Which project is it for\? Project key\* By when Decline Submit/); assert.match(u, /^“Linear” asks you to open a page While using Linear: Create issue Agree to its terms\./);
    assert.doesNotMatch(t + u, CODE); await o.end();
  }
});
