// WHERE A CONNECTOR'S PARTS MEET (2026-12-30): what the app says of its tools, through the Worker and the chat's computer to the screen, also from a
// computer or an app that runs older code. Everything is made up: no real service and no AI. The pages are the real ones, in Chromium.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "./phone-site.mjs";
import { connectors, rec, net, done } from "./fixtures/connectors-page.mjs";
import { openChat, T as AT } from "./fixtures/phone-chat.mjs";
import { readFileSync } from "node:fs";
import { oneSite } from "./fixtures/one-site.mjs";
import http from "node:http";
import { joined, use, sleep } from "./fixtures/joined.mjs";
import { proofFor } from "../src/coder-auth.mjs";
import * as M from "../src/coder-mcp.mjs";
import { readable } from "../src/team-chats.mjs";
import { toolTitle } from "../container/connector-input.mjs";
const P = (n, f) => test(n, { skip: !chromium && "playwright not installed", timeout: 180_000 }, f);
let br; const browser = async () => (br ||= await chromium.launch()); after(async () => { await done(); if (br) await br.close(); });
const CODE = /[a-z]_[a-z]|MCP|\bURL\b/;

test("CJ1 a tool has one name wherever a person reads it: the app's own words, or its code name as words", () => {
  for (const [t, want] of [[{ name: "create_page" }, "Create page"], [{ name: "create_page", title: "Make a page" }, "Make a page"], [{ name: "API-post-search" }, "API post search"], [{ name: "getUserById" }, "Get User By Id"], [{ name: "mail.send" }, "Mail send"], [{ name: "x", title: "create_page" }, "Create page"], [{ name: "x", title: "Files v1.2" }, "Files v1.2"], [{ name: "x", title: "Auto-fix" }, "Auto-fix"], [{ name: "x", title: "get-user" }, "Get user"], [{ name: "GitHub_issue" }, "GitHub issue"], [{ name: "" }, ""], [{ name: "搜索" }, "搜索"]]) assert.equal(toolTitle(t), want);
  const ui = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), page = new Function(ui.match(/\n  const cxTitle = [^\n]+/)[0] + "\nreturn cxTitle;")();
  for (const t of [{ name: "create_page" }, { name: "getUserById" }, { name: "x", title: "Auto-fix" }, { name: "x", title: "get-user" }, { name: "mail.send" }, { name: "API-post" }, { name: "x", title: " a_b " }, { name: "" }]) assert.equal(page(t), toolTitle(t));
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
    // (One card for both, with the app's logo: here its letter, as no logo came with it. 2026-12-30.)
    assert.match(t, /^L Linear asks Which project is it for\? Project key\* By when Decline Submit/); assert.match(u, /^L Linear asks you to open a page Agree to its terms\./);
    assert.doesNotMatch(t + u, CODE); await o.end();
  }
});

/** An app whose tool asks the person something first, and says they cancelled when it gets no answer. `forms`: what it was answered. */
async function asking() {
  const st = { forms: [] }; let then = null;
  const s = http.createServer((q, r) => {
    let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => {
      if (q.method !== "POST") return r.writeHead(405).end();
      const m = JSON.parse(b); if (m.id !== undefined && !m.method) { st.forms.push(m.result); r.writeHead(202).end(); return then && then(m.result); } if (m.id === undefined) return r.writeHead(202).end();
      if (m.method === "tools/call") {
        const line = (x) => r.write("data: " + JSON.stringify({ jsonrpc: "2.0", ...x }) + "\n\n"); r.writeHead(200, { "content-type": "text/event-stream" });
        then = (a) => { line({ id: m.id, result: { content: [{ type: "text", text: a.action === "accept" ? "Booked for " + a.content.guests : "The user cancelled." }] } }); r.end(); };
        return line({ id: "q1", method: "elicitation/create", params: { message: "How many guests?\nBetween 1 and 8", requestedSchema: { type: "object", properties: { guests: { type: "integer" } } } } });
      }
      r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: m.id, ...(m.method === "initialize" ? { result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "s", version: "1" } } } : m.method === "tools/list" ? { result: { tools: [{ name: "book_table", description: "Reserve", inputSchema: { type: "object", properties: {} } }] } } : { error: { code: -32601, message: "no" } }) }));
    });
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return Object.assign(st, { url: "http://127.0.0.1:" + s.address().port + "/mcp", close: () => { s.closeAllConnections(); s.close(); } });
}
const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms;) { const x = await f(); if (x) return x; await sleep(60); } return null; };

test("CJ4 an app that asks something where its question can't be shown (an older cloud computer, an older page): the Mate is told what it asked and that the person never saw it; it is not taken for their no; where it can be shown: mate-asks-1230", { timeout: 120_000 }, async () => {
  for (const old of ["computer", "page"]) { const a = await asking(), J = await joined({}); J.beat(); try {
    const p = J.person("ana@x.test"), w = J.w, proof = await proofFor(w.env, "sid-" + p.name), key = "coder/" + p.id + "/gloopy-main/meta.json";
    const go = async (path, method = "GET", body) => { const r = await fetch("https://gofarther.test/api/coder/" + path, { method, headers: { Authorization: "Bearer " + p.token, "content-type": "application/json", "x-coder-proof": proof }, body: body && JSON.stringify(body) }); return { ...(await r.json().catch(() => ({}))), status: r.status }; };
    await go("gloopy"); const c = (await M.addConnector(w.env, w.bucket, p.id, { name: "Tables", url: a.url, side: "mates" })).connector, meta = () => w.bucket.json(key); let told = "";
    J.ai.answer = (q) => { if (/The user cancelled/.test(q.all)) { told = q.all; return "It needs the number of guests. How many?"; } return !/function_call_output/.test(q.all) ? use("tool_search", { query: "select:mcp__tables__book_table" }) : use("mcp__tables__book_table", {}); };
    await M.setPerms(w.bucket, p.id, c.id, { group: "all", perm: "ask", side: "mates" }); await go("projects/gloopy-main/message", "POST", { text: "Book a table" });
    const m = await until(async () => { await go("projects/gloopy-main/state?since=0"); return meta().pending && meta(); }); assert.equal(m.pending.step, "Use Tables: Book table"); assert.equal(m.pending.connector.own, true);
    // (An older computer never says that it can ask; an older page doesn't say what the next turn runs with.)
    if (old === "computer") { delete m.pending.connector.own; await w.bucket.put(key, JSON.stringify(m)); }
    await go("projects/gloopy-main/approve", "POST", { id: m.pending.id, decision: "once", ...(old === "page" ? {} : { go: { model: "", effort: "" } }) }); if (old === "page") await go("projects/gloopy-main/message", "POST", { text: "Allowed: Use Tables: Book table" });
    assert.ok(await until(() => told), old); const n = told.lastIndexOf("The user cancelled"), t = told.slice(n); assert.equal(w.bucket.json("coder/" + p.id + "/gloopy-main/card-call.json") || null, null);
    assert.match(t, /How many guests\? Between 1 and 8/, old); assert.match(t, /the app asked the owner a question/); assert.match(t, /the owner did not see it and did not say no/); assert.deepEqual(a.forms, [{ action: "cancel" }]);
  } finally { await J.end(); a.close(); } }
});

P("CJ5 the app on a card and at a step is called by its own name with its own logo: one that came with a plugin, one of several accounts, one with a colon in its name; one added by its address never looks like the company it is named after", async () => {
  const b = await browser(), conn = (id, name, x = {}) => ({ id, name, status: "ok", on: true, tools: [], ...x });
  const list = [conn("c1", "Airtable", { logo: "airtable.svg", accounts: [] }), conn("c2", "plugin:db-tools:query", { fromPlugin: "db-tools" }), conn("c3", "Stripe", { custom: true })];
  const labels = M.toolsFor([{ id: "c2", name: "plugin:db-tools:query", tools: [{ name: "run_sql" }] }, { id: "c4", name: "Jira: Work", tools: [{ name: "find" }] }]).tools.map((t) => [t.label, t.connector]); assert.deepEqual(labels, [["query: Run sql", "plugin:db-tools:query"], ["Jira Work: Find", "Jira: Work"]]);
  const step = (id, command) => [{ type: "bash", id, tool: "connector", verb: "Used", command, at: AT }, { type: "result", id, code: 0, output: "ok", at: AT }];
  for (const who of ["coder", "mate"]) {
    const card = who === "coder" ? { type: "permission", pid: "p1", tool: "connector", id: "k9", what: "Use Airtable · ana@work.dev: Create record", why: "", at: AT } : { type: "approval", id: "ap1", kind: "connector", step: "Use Airtable · ana@work.dev: Create record", site: "Airtable · ana@work.dev", detail: "{}", request: true, at: AT };
    const o = await openChat(b, who, [{ type: "user", text: "Do it", at: AT }, ...step("k1", "Airtable · ana@work.dev: List records"), ...step("k2", "Stripe: List charges"), card], { running: who === "coder", project: who === "mate" ? { pending: { id: "ap1", kind: "connector", step: card.step, site: card.site }, waiting: "approval" } : {}, api: async (k) => (k.startsWith("GET /api/coder/connectors") ? { connectors: list, catalog: [] } : undefined) });
    const c = o.p.locator(o.A + ".gf-askc"); await c.waitFor(); assert.match(await c.innerText(), /Airtable\?\n[\s\S]*With ana@work\.dev/, who);
    await o.p.waitForFunction((q) => document.querySelector(q + '.gf-askc img[src="/logos/airtable.svg"]'), o.A, { timeout: 8000 });
    await o.p.evaluate((q) => { const x = [...document.querySelectorAll(q + "[data-tl], " + q + ".tl-h, " + q + ".tl-line")][0]; if (x) x.click(); }, o.A);
    await o.p.waitForFunction(() => document.querySelector('.tl-i img[src="/logos/airtable.svg"]'), null, { timeout: 8000 }); assert.equal(await o.p.locator('.tl-i img[src="/logos/stripe.svg"]').count(), 0, who);
    await o.end();
  }
});

P("CJ6 a connector connected from a suggestion in the desktop app: the card says to finish in the browser, and back in the app it says how the connector stands, given up or signed in", async () => {
  const b = await browser(), st = { in: false, had: false }; let asked = 0;
  const one = () => ({ connectors: st.had ? [{ id: "c1", name: "Airtable", url: "https://mcp.airtable.com/mcp", logo: "airtable.svg", on: true, status: st.in ? "ok" : "auth", tools: [] }] : [] });
  const events = [{ type: "user", text: "Look in my base", at: AT }, { type: "connectors_suggest", query: "", at: AT, fit: [{ name: "Airtable", url: "https://mcp.airtable.com/mcp", logo: "airtable.svg" }] }, { type: "done", text: "Connect it first.", at: AT }];
  const out = () => { st.had = true; return { signIn: "https://auth.example.com/authorize?state=s1" }; }, list = () => { asked++; return one(); };
  const o = await oneSite(b, { open: "c2", init: "window.gofartherDesktop.connectorBack = (fn) => { window.__back = fn; };", gloopy: { "/gloopy": { ok: true, paused: true, gloopy: null }, "/projects/c2": { project: { id: "c2", title: "Update the packages", repo: "sam/my-shop", branch: "coder/fix", mode: "default", at: AT, status: "idle" }, events, messages: [], queue: [], running: false },
    "/projects/c2/connectors": list, "/connectors": (m) => (m === "POST" ? out() : one()), "/connectors/c1": out, "/connectors/finish": () => { st.in = true; return { ok: true, id: "c1", name: "Airtable", for: "coder" }; } } });
  await o.ctx.route("https://auth.example.com/**", (r) => r.fulfill({ status: 204, body: "" }));
  const card = o.p.locator("#gfApp .cd-sg"), press = () => card.locator('button:text-is("Connect")').first().click(), note = () => card.locator(".cd-sg-note");
  // (It says "Connecting Airtable…" until the server has answered: waited for, as a slower machine shows it for a moment.)
  const sent = () => card.locator(".cd-sg-note", { hasText: /^Finish signing in in your browser, then come back here\.$/ }).waitFor();
  await press(); await sent();
  // Given up in the browser: back here, it can be pressed again.
  const n = asked; await o.p.evaluate(() => window.dispatchEvent(new Event("focus"))); await note().waitFor({ state: "detached" }); for (let i = 0; i < 100 && asked <= n; i++) await new Promise((r) => setTimeout(r, 50)); assert.ok(asked > n); assert.equal(await card.locator('button:text-is("Connect")').count(), 1);
  await press(); await sent(); await o.p.evaluate(() => window.__back({ connector: "finish", code: "k", state: "s1", iss: "" }));
  await o.p.waitForFunction(() => /Airtable is connected\./.test(document.body.innerText)); await o.p.waitForFunction(() => /\bOn\b/.test(document.querySelector("#gfApp .cd-sg-on")?.textContent || "") && !document.querySelector("#gfApp .cd-sg-note"));
  assert.deepEqual(o.errors, []); await o.ctx.close();
});

test("CJ7 twenty connectors of a hundred tools each: the catalog is gone through once for each connector, not once for each tool", () => {
  const list = Array.from({ length: 20 }, (_, i) => ({ id: "cmany" + i, name: "App " + i, url: "https://many" + i + ".example.com/mcp", auth: "none", status: "ok", tools: Array.from({ length: 100 }, (_, k) => ({ name: "do_" + k, description: "Does it.", inputSchema: { type: "object", properties: {} } })) }));
  const Real = globalThis.URL; let n = 0; globalThis.URL = class extends Real { constructor(...a) { super(...a); n++; } };
  try { assert.equal(M.toolsFor(list).tools.length, 2000); } finally { globalThis.URL = Real; }
  assert.ok(n < 60000, n + " addresses read");
});

test("CJ8 a chat a team's admin reads: an app's question is no step of its own, and nothing it asked or was told is there", () => {
  const got = readable([{ type: "user", text: "Add it" }, { type: "bash", tool: "connector", verb: "Used", command: "Linear: Create issue" }, { type: "elicit", pid: "p1a", connector: "Linear", tool: "Linear: Create issue", mode: "form", message: "Which team?" }, { type: "permanswer", pid: "p1a", choice: "yes" }, { type: "done", text: "Added." }]);
  assert.deepEqual(got, [{ type: "user", text: "Add it" }, { type: "step", text: "Used Linear: Create issue" }, { type: "text", text: "Added." }]);
});

P("CJ10 an app's question that came with no logo of its own (older code on a cloud computer sends none) gets the app's logo once the person's own list is read, and keeps the words typed in it", async () => {
  // (Live, 2026-12-30: Coder's card said "S" for Supabase, as a waiting card is kept as it is through every redraw.)
  const b = await browser(), form = { type: "elicit", pid: "plogo1", at: AT, connector: "Supabase", tool: "Supabase: Apply migration", mode: "form", message: "Which table?", requestedSchema: { type: "object", properties: { table: { type: "string" } } }, order: ["table"], required: ["table"], expires: Date.now() + 9e5 };
  for (const who of ["coder", "mate"]) {
    const o = await openChat(b, who, [{ type: "user", text: "Clean up", at: AT }, form], { running: true, api: async (k) => { if (!k.startsWith("GET /api/coder/connectors")) return undefined; await new Promise((ok) => setTimeout(ok, 1500)); return { connectors: [{ id: "c1", name: "Supabase", status: "ok", on: true, tools: [], logo: "supabase.svg" }], catalog: [] }; } });
    const card = o.p.locator(o.A + ".cd-elicit.is-live"); await card.locator("input.cd-el-in").fill("old_rows");
    await o.p.waitForFunction((q) => document.querySelector(q + '.cd-elicit.is-live .gf-askc-ic img[src="/logos/supabase.svg"]'), o.A, { timeout: 8000 });
    assert.equal(await card.locator("input.cd-el-in").inputValue(), "old_rows", who); await o.end();
  }
});
P("CJ9 one press on an app's question sends one answer, also after the chat was redrawn under it, in Coder's chat and a Mate's; the Yes or No picked in its form stays picked meanwhile", async () => {
  const b = await browser(), form = { type: "elicit", pid: "pform1", at: AT, connector: "Linear", tool: "Linear: create_issue", mode: "form", message: "Which project is it for?", requestedSchema: { type: "object", properties: { project: { type: "string" }, urgent: { type: "boolean", default: true } } }, order: ["project", "urgent"] };
  for (const who of ["coder", "mate"]) {
    const o = await openChat(b, who, [{ type: "user", text: "File it", at: AT }, form], { running: true }), sent = []; o.p.on("request", (r) => { if (/\/answer$/.test(r.url())) sent.push(r.postDataJSON()); });
    await o.p.locator(o.A + ".cd-elicit input.cd-el-in").fill("DOCS"); assert.equal(await o.p.locator(o.A + '.cd-elicit input[value="true"]').isChecked(), true, "the app's own pick shows"); await o.p.locator(o.A + '.cd-elicit input[value="false"]').check(); for (let i = 0; i < 3; i++) { o.st.ev.push({ type: "text", text: "Looking " + i, at: AT }); await o.p.waitForFunction((t) => document.body.innerText.includes(t), "Looking " + i); }
    await o.p.locator(o.A + "[data-el-accept]").click(); await o.p.waitForTimeout(600); assert.deepEqual(sent, [{ pid: "pform1", choice: "accept", content: { project: "DOCS", urgent: false } }], who); await o.end();
  }
});
