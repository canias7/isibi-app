// WEB SEARCH ASKS, LIKE WEB FETCH AND LIKE CLAUDE CODE (the owner, 2026-12-14; Claude Code's permissions table: "Web search |
// Yes | Permanently per repository"). The Permissions page's WebSearch row starts at Ask for an account that never set it; a
// saved choice is kept. Ask: a card before each search, Allow (that once), "Always in this folder" (a WebSearch allow rule
// saved to the folder's rules, so the folder's next chats do not ask), Deny. Always allow: no card. Never: refused. Nobody
// there to answer: refused at once in the documented words. The real permission functions and Coder's real loop with a
// scripted Grok; no AI call, nothing searched. The card on the page: outsideread-page-1214.test.mjs (OP4).
import { test } from "node:test";
import assert from "node:assert/strict";
const A = await import("../container/coder-agent.mjs");
const TC = await import("../container/coder-toolchoices.mjs");
const W = await import("../container/coder-websearch.mjs");

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const FOUND = { message: { role: "assistant", content: "Node 24 is the latest." }, searches: [{ query: "node latest", sources: ["https://nodejs.org/en/blog"] }], output: [{ type: "message", content: [{ type: "output_text", text: "Node 24 is the latest." }] }], usage: { in: 5, out: 1, searches: 1 } };
/** The rules a chat gets from the Permissions page (`choices`: what the account saved), with the folder's own rules under them. */
const pageRules = (choices = {}, own = { allow: [], ask: [], deny: [] }) => TC.applyToolChoices(own, choices, { starting: true });

async function job(steps, { rules = pageRules(), mode = "default", answers = [], deps = {}, opts = {} } = {}) {
  const events = [], searches = [];
  let n = 0;
  const r = await A.runCoder({
    send: async (req) => { if (req.webSearch) { searches.push(req); return FOUND; } return steps[Math.min(n++, steps.length - 1)]; },
    exec: async () => ({ code: 0, output: "ok\n" }), emit: (e) => events.push(e),
    here: () => "/work/wsa", root: "/work/wsa", chatId: "wsa", where: (p) => (p.startsWith("/") ? p : "/work/wsa/" + p),
    ask: async () => answers.shift() || { choice: "yes" }, ...deps,
  }, { text: "which node?", mode, messages: [], model: "grok-4.7", effort: "low", rules, ...opts });
  const told = (id) => String((r.messages.find((m) => m.role === "tool" && m.tool_call_id === id) || {}).content || "");
  return { r, events, searches, told, cards: events.filter((e) => e.type === "permission") };
}
const search = (q, id) => say("", [call("web_search", { query: q }, id)]);

test("WSA1 the row starts at Ask for an account that never set it; a saved Always allow or Never is kept; its Ask adds no rule", () => {
  const row = TC.SHOWN_TOOL_ROWS.find((r) => r.id === "websearch");
  assert.equal(row.def, "ask");
  assert.equal(TC.startingChoices().websearch, "ask");
  assert.match(row.tip, /Always in this folder/);
  assert.ok(!/claude|anthropic/i.test(row.tip + " " + row.note));
  // Never touched: Ask, and Ask adds no rule (Coder's default then asks: searchDecision).
  const fresh = pageRules();
  assert.ok(![...fresh.allow, ...fresh.ask, ...fresh.deny].includes("WebSearch"));
  assert.equal(W.searchDecision({ mode: "default", rules: fresh }).verdict, "ask");
  // Saved choices are kept.
  assert.ok(pageRules({ websearch: "allow" }).allow.includes("WebSearch"));
  assert.equal(W.searchDecision({ mode: "default", rules: pageRules({ websearch: "allow" }) }).verdict, "allow");
  assert.equal(W.searchDecision({ mode: "default", rules: pageRules({ websearch: "deny" }) }).verdict, "deny");
  // The folder's saved "Always in this folder" rule does not set the row aside: Never still refuses, Ask then allows there.
  const folder = { allow: ["WebSearch"], ask: [], deny: [] };
  assert.deepEqual(pageRules({ websearch: "deny" }, folder).toolChoices.aside, []);
  assert.equal(W.searchDecision({ mode: "default", rules: pageRules({ websearch: "deny" }, folder) }).verdict, "deny");
  assert.equal(W.searchDecision({ mode: "default", rules: pageRules({}, folder) }).verdict, "allow");
  // A rule on its query still sets the row aside, as before.
  assert.deepEqual(pageRules({ websearch: "allow" }, { allow: [], ask: ["WebSearch(query:secret)"], deny: [] }).toolChoices.aside, ["websearch"]);
});

test("WSA2 Ask (the start): a card before the search; Allow searches that once, so the next search asks again", async () => {
  const t = await job([search("node latest", "w1"), search("node lts", "w2"), say("Done.")]);
  assert.deepEqual(t.cards.map((c) => [c.tool, c.what, c.rules]), [["web_search", "Coder wants to search the web for: node latest", ["WebSearch"]], ["web_search", "Coder wants to search the web for: node lts", ["WebSearch"]]]);
  assert.equal(t.searches.length, 2);
  // (Asked before the search: the first card comes before any search request.)
  assert.match(t.told("w1"), /Node 24/);
});

test("WSA3 Always in this folder: the WebSearch rule is saved for the folder, the next search does not ask, and a later chat with it does not either", async () => {
  const t = await job([search("node latest", "w1"), search("node lts", "w2"), say("Done.")], { answers: [{ choice: "always" }] });
  assert.equal(t.cards.length, 1);
  assert.deepEqual(t.events.filter((e) => e.type === "rule").map((e) => e.rule), ["WebSearch"], "sent to the page, which saves it to the folder's rules");
  assert.equal(t.searches.length, 2);
  const later = await job([search("deno", "w1"), say("Done.")], { rules: pageRules({}, { allow: ["WebSearch"], ask: [], deny: [] }), deps: { ask: async () => { throw new Error("no card expected"); } } });
  assert.equal(later.cards.length, 0); assert.equal(later.searches.length, 1);
});

test("WSA4 Deny: not searched, the turn stops; Always allow: no card; Never: refused", async () => {
  const no = await job([search("node latest", "w1"), say("never")], { answers: [{ choice: "no" }] });
  assert.equal(no.searches.length, 0);
  assert.equal(no.events.find((e) => e.type === "result" && e.id === "w1").output, "Not run: you said no.");
  const all = await job([search("node latest", "w1"), say("Done.")], { rules: pageRules({ websearch: "allow" }), deps: { ask: async () => { throw new Error("no card expected"); } } });
  assert.deepEqual([all.cards.length, all.searches.length], [0, 1]);
  const never = await job([search("node latest", "w1"), say("Done.")], { rules: pageRules({ websearch: "deny" }) });
  assert.deepEqual([never.cards.length, never.searches.length], [0, 0]);
  assert.equal(never.told("w1"), "Permission to use WebSearch has been denied.");
});

test("WSA5 Plan asks too; nobody there to answer (a scheduled turn): refused at once in the documented words, and the turn goes on", async () => {
  const plan = await job([search("node latest", "w1"), say("Done.")], { mode: "plan" });
  assert.equal(plan.cards.length, 1);
  const alone = await job([search("node latest", "w1"), say("Done.")], { deps: { ask: undefined, scheduledTurn: true } });
  assert.equal(alone.told("w1"), "Coder requested permissions to use WebSearch, but you haven't granted it yet.");
  assert.equal(alone.searches.length, 0);
  assert.equal(alone.r.status, "done");
});
