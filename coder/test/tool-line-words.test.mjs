// THE TOOL LINE'S WORDS (2026-12-30, public/tool-line.js): what a step is called while it runs and once done, the counts, and what is shown of what was
// given and of what came back.
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const box = { window: {}, document: {}, MutationObserver: class { observe() {} } }; vm.runInNewContext(read("public/tool-line.js"), box);
const T = box.window.ToolWords, plain = (x) => JSON.parse(JSON.stringify(x));
const say = (name, app) => { const t = T.toolWords(name, app), b = t.base || ["use", t.title]; return [T.words(b, "ing"), T.ended(b, false), T.ended(b, true)]; };

test("TW1 the counts: each kind that was used, its own failures beside it, one and many", () => {
  const n = (kind, k, bad = 0, app = "") => Array.from({ length: k }, (_, i) => ({ kind, app, bad: i < bad }));
  assert.equal(T.summary([...n("cmd", 3, 1), ...n("tool", 6)]), "Ran 3 commands (1 failed), used 6 tools");
  assert.equal(T.summary(n("cmd", 1)), "Ran 1 command"); assert.equal(T.summary(n("tool", 1, 1)), "Used 1 tool (1 failed)");
  assert.equal(T.summary([...n("cmd", 2), ...n("tool", 2), ...n("help", 2)]), "Ran 2 commands, used 2 tools, ran 2 helpers");
  assert.equal(T.summary([...n("app", 2, 0, "Notion"), ...n("app", 1, 1, "Calendly"), ...n("tool", 1)]), "Used Notion and Calendly (1 failed), used 1 tool");
  assert.equal(T.summary(["Notion", "Calendly", "Slack", "Linear"].flatMap((a) => n("app", 1, 0, a))), "Used Notion, Calendly and 2 more"); assert.equal(T.summary(n("help", 1)), "Ran 1 helper"); assert.equal(T.summary([]), "");
});

test("TW2 an app's tool in plain words, from its name or its title", () => {
  const is = { search_threads: ["Searching your threads", "Searched your threads"], "Search email threads": ["Searching email threads", "Searched email threads"], create_draft: ["Creating a draft", "Created a draft"], listEvents: ["Looking at events", "Looked at events"], get_url: ["Looking at a URL", "Looked at a URL"], find_meeting: ["Looking for a meeting", "Looked for a meeting"], send_message: ["Sending a message", "Sent a message"], execute_sql: ["Running SQL", "Ran SQL"], reply_to_comment: ["Replying to a comment", "Replied to a comment"], whoami: ["Using Whoami", "Used Whoami"], copy_file: ["Copying a file", "Copied a file"], apply_migration: ["Applying a migration", "Applied a migration"], search_web: ["Searching the web", "Searched the web"], submit_form: ["Submitting a form", "Submitted a form"] };
  for (const [k, v] of Object.entries(is)) assert.deepEqual(say(k, "Acme").slice(0, 2), v, k);
  assert.equal(say("mcp__notion__search_pages", "Notion")[1], "Searched your pages"); assert.equal(say("notion-search", "Notion")[1], "Searched Notion"); assert.equal(say("API-post-search", "Notion")[1], "Searched Notion"); assert.equal(say("google_calendar_create_event", "Google Calendar")[1], "Created an event");
  for (const k of [...Object.keys(is), "mcp__a__b_c", "mcp__x"]) assert.doesNotMatch(say(k, "Acme").join(" "), /mcp__|_/);
});

test("TW3 one that failed does not say it did what it did not; a search or a look did look", () => {
  assert.equal(say("create_draft", "Mail")[2], "Tried to create a draft"); assert.equal(say("find_meeting", "Calendly")[2], "Looked for a meeting");
  assert.deepEqual(Object.values(T.GITHUB).map((b) => T.ended(b, false)), ["Pushed a branch", "Pulled from GitHub", "Changed Auto-fix", "Reviewed a pull request", "Checked the security"]); assert.equal(T.ended(T.GITHUB["Pull from GitHub"], true), "Tried to pull from GitHub"); assert.equal(T.words(T.GITHUB["Push branch"], "ing"), "Pushing a branch");
  assert.equal(T.ended(T.TOOLS.write, true), "Tried to create a file"); assert.equal(T.ended(T.TOOLS.edit, true), "Tried to edit a file"); assert.equal(T.ended(T.TOOLS.read, true), "Read a file"); assert.equal(T.ended(["run", "a command"], true), "Ran a command");
  assert.deepEqual([T.words(T.TOOLS.web_fetch, "ing"), T.words(T.TOOLS.web_search, "ing"), T.words(T.TOOLS.write, "ing"), T.words(T.TOOLS.edit, "ing"), T.words(T.TOOLS.read, "ing"), T.words(T.TOOLS.grep, "ing")], ["Opening a web page", "Searching the web", "Creating a file", "Editing a file", "Reading a file", "Searching files"]);
});

test("TW4 what an app was given: a label for each value; settings, ids and codes only under Show all", () => {
  assert.deepEqual(plain(T.values({ query: "launch notes", page_size: 10, filter: { property: "object", value: "page" }, cursor: "abc" })), { rows: [["Looking for", "launch notes"]], hid: true });
  assert.deepEqual(plain(T.values({ meetingName: "Launch call", day: "Tomorrow" })), { rows: [["Meeting name", "Launch call"], ["Day", "Tomorrow"]], hid: false });
  assert.deepEqual(plain(T.values({ page: "0123456789abcdef0123456789abcdef", to: ["ana@example.com", "leo@example.com"], notify: true })), { rows: [["To", "ana@example.com, leo@example.com"]], hid: true });
  assert.equal(T.values(Object.fromEntries(Array.from({ length: 40 }, (_, i) => ["name " + i, "v" + i]))).rows.length, 14);
});

test("TW5 what came back: a list by its titles, an object by its values, words as they are; read also when the end was cut off", () => {
  const pages = JSON.stringify({ object: "list", pages: [{ id: "0123456789abcdef0123456789abcdef", title: "Launch plan" }, { title: "Launch notes" }], has_more: false });
  assert.deepEqual(plain(T.answer(pages, "pages", true)), { head: "Found 2 pages", text: "Launch plan\nLaunch notes", hid: true });
  assert.deepEqual(plain(T.answer('{"results":[{"name":"Tea"}]}', "products", true)), { head: "Found 1 product", text: "Tea", hid: true }); assert.equal(T.answer('{"results":[]}', "pages", true).text, "Nothing found");
  assert.equal(T.answer('{"items":[{"name":"Tea"},{"name":"Cof', "products", false).text, "Tea"); assert.equal(T.answer("Sent.", "", false).text, "Sent."); assert.equal(T.answer('{"error":{"message":"No such page"}}', "", false).text, "No such page");
  assert.deepEqual(plain(T.answer('{"title":"Launch","notes":"We open on Monday.","id":"abcdefabcdef12345678"}', "", false)).rows, [["Title", "Launch"], ["Notes", "We open on Monday."]]);
  assert.equal(T.answer("[1, 2", "", false).text, "1"); assert.equal(T.json("not json"), undefined);
});

test("TW6 a sign-in that ended is known by its words; a helper's answer has no marks of its formatting nor what is only for the AI", () => {
  for (const t of ["HTTP 401", "Unauthorized", "invalid_token", "Your token has expired", "Please sign in again"]) assert.match(t, T.SIGNED_OUT, t);
  for (const t of ["The page was not found", "Design in progress", "4010 rows"]) assert.doesNotMatch(t, T.SIGNED_OUT, t);
  assert.equal(T.soft("## Prices\n**Corner Coffee** has `beans`.\n\nagentId: a1 · completed in 3 s\n<usage>9</usage>"), "Prices\nCorner Coffee has beans."); assert.equal(T.numbered("     1→Shopping\n     2→Milk"), "1 Shopping\n2 Milk"); assert.equal(T.bareUrl("https://www.example.org/hours/"), "example.org/hours");
});

test("TW7 the page has its script and its look, a Mate's helpers send their tasks along, and nothing of the old line is left", () => {
  const html = read("public/index.html"), js = read("public/coder.js"), css = read("public/coder.css"), tl = read("public/tool-line.js"), agent = read("container/coder-agent.mjs");
  assert.ok(html.indexOf("/tool-line.js") < html.indexOf('"/coder.js"') && html.includes('href="/tool-line.css"')); assert.doesNotMatch(js + css, /cd-sf-(?:sum|livetog|livebox|rh|dl|wfv)\b|stepFoldHTML|stepLiveHTML/);
  assert.match(agent, /tasks: list\.map\(\(t\) => \(\{ name: scrub\(t\.name\), task: scrub\(visibleChars\(t\.task\)\)/, "with what is secret taken out"); assert.doesNotMatch(tl, /Claude|Anthropic|mcp__[a-z]/);
});
