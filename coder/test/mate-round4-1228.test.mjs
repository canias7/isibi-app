// WHAT THE FOURTH ROUND OF LIVE TESTS FOUND (2026-12-28). No network, no AI call.
import test from "node:test";
import assert from "node:assert/strict";
import { callTrouble } from "../container/gloopy-sitetools.mjs";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GLOOPY_TOOLS, GLOOPY_SYSTEM, gloopyContext } from "../container/gloopy-agent.mjs";
import { CHECK_SYSTEM, MONITOR_SYSTEM, ownerWords, monitorMessages } from "../container/gloopy-check.mjs";
import { coderReport, stoppedWords, fromGloopyNote } from "../container/gloopy-coder.mjs";
import { pricesShown } from "../container/mate-origin.mjs";
import { gloopyCheck } from "../container/gloopy-check.mjs";
import { answerOf } from "../container/mate-core.mjs";
import { siteCard } from "../container/mate-cards.mjs";
import { makeBrowserHub, hasBrowser } from "../container/gloopy-browser.mjs";

test("a site's tool with a big input: what is wrong is said with the part it is about, never cut before it", () => {
  const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["field" + i, { type: "string", description: "One of the many things this checkout can take, said at length " + i }]));
  const schema = { type: "object", required: ["checkout"], properties: { checkout: { type: "object", properties: { context: { type: "object", properties: many }, fulfillment: { type: "object", required: ["methods"], properties: { methods: { type: "array", items: { type: "object", properties: { id: { type: "string" }, destinations: { type: "array", items: { type: "object", properties: { street: { type: "string" } } } } } } } } } } } } };
  assert.match(callTrouble({ schema }, { checkout: { fulfillment: {} } }), /^not done: input\.checkout\.fulfillment\.methods is missing\. input\.checkout\.fulfillment takes \{ methods\*: list of \{ id: string, destinations: list of/);
  assert.match(callTrouble({ schema }, { checkout: { fulfillment: { methods: [{ address: 1 }] } } }), /address is not one of its inputs \(id, destinations\)\. input\.checkout\.fulfillment\.methods\[0\] takes \{ id: string, destinations: list of \{ street: string/);
  assert.match(callTrouble({ schema: { type: "object", required: ["a"], properties: { a: { type: "string" } } } }, {}), /input\.a is missing\. It takes \{ a\*: string \}$/);
  assert.equal(callTrouble({ schema }, { checkout: {} }), "");
});

test("an order's photo is the app's to find: the tools say not to run a command for it", () => {
  const p = GLOOPY_TOOLS.find((t) => t.function.name === "pay").function.parameters.properties.items.items.properties.picture.description;
  assert.match(p, /leave it out/); assert.match(p, /never run a command/);
});

test("a settings card names every setting that changes, one that was empty and how many more there are", () => {
  const f = (i) => ({ label: "Setting " + i, value: "b", was: "a", kind: "text" }), lines = (fields) => siteCard("account", { site: "a.example", about: { element: { name: "Save" }, fields } }).lines;
  assert.deepEqual(lines([{ label: "City", value: "Testville", kind: "text", blank: true }, { label: "Phone", value: "555 0100", kind: "text" }]), ["City: from empty to Testville."]);
  const l = lines(Array.from({ length: 10 }, (_, i) => f(i))); assert.equal(l.length, 6); assert.equal(l[5], "And 5 more.");
});

test("in the browser: a box Mate typed in says it was empty; one the page filled in itself doesn't", { skip: !(await hasBrowser()) && "no browser here", timeout: 60_000 }, async () => {
  const site = createServer((q, r) => r.setHeader("content-type", "text/html").end('<form><label>City <input id=c></label><label>Phone <input id=p></label><button>Save</button></form><script>document.querySelector("#p").value="555 0100"</script>'));
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  const dir = mkdtempSync(join(tmpdir(), "round4-")), hub = makeBrowserHub({ dir });
  try {
    const page = await hub.act({ action: "open", url: "http://127.0.0.1:" + site.address().port + "/" }), ref = (t, re) => (new RegExp(re + '[^\\n]*\\[ref=([^\\]]+)\\]').exec(t) || [])[1];
    await hub.act({ action: "type", ref: ref(page.text, 'textbox "City"'), text: "Testville" });
    const now = await hub.act({ action: "look" }), about = await hub.describe(ref(now.text, 'button "Save"'));
    assert.deepEqual(about.fields.map((x) => [x.label, x.value, x.blank === true]), [["City", "Testville", true], ["Phone", "555 0100", false]]);
  } finally { spawnSync("pkill", ["-f", "gloopy-browser.mjs serve " + dir]); site.close(); try { rmSync(dir, { recursive: true, force: true }); } catch {} }
});

test("the check is told that signing out to use another of the owner's logins is part of what they asked", () => {
  assert.match(CHECK_SYSTEM, /Signing out of a site changes no setting[^\n]*kind "none"\. "allow" when the owner asked for it, or asked for something with another login/);
});

test("a new password the site refused: the one that opens the account stays the current one, however many are made, until a page or a sign-in says the change went through", async () => {
  const { vaultAnswer } = await import("../src/gloopy-desktop.mjs"), V = await import("../src/gloopy-vault.mjs"), m = new Map();
  const bucket = { get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, String(v)); } }, env = { CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64") }, at = { site: "shop.example", username: "ana" };
  const ask = (body) => vaultAnswer(env, bucket, "u1", body, { perms: { login: "allow", security: "allow" } }), make = async (password) => (await ask({ save: true, change: true, unsure: true, ...at, password })).body, got = async () => (await ask(at)).body;
  await V.saveLogin(env, bucket, "u1", { ...at, password: "old-one" });
  assert.equal((await make("refused-1")).current, "old-one"); const second = await make("taken-2"); assert.equal(second.current, "old-one", "never the refused one");
  assert.deepEqual([(await got()).password, (await got()).before, (await got()).unsure], ["taken-2", "old-one", true]);
  assert.equal((await ask({ changed: second.id })).status, 200); assert.equal((await got()).unsure, undefined); assert.equal((await ask({ changed: second.id })).status, 403);
  assert.equal((await make("third")).current, "taken-2", "once it went through, it is the current one"); assert.equal((await ask({ restore: second.id, password: "taken-2" })).status, 200); assert.deepEqual([(await got()).password, (await got()).unsure], ["taken-2", undefined]);
});

test("what is posted in the owner's name holds only what they said", () => { assert.match(GLOOPY_SYSTEM, /in the owner's name \(a review, a comment[^\n]*never add an experience, an opinion or a detail they did not give/); });

test("the yeses to cards never push out what the owner asked for; giving them a file is no reason to pause", () => {
  const u = (content) => ({ role: "user", content }), convo = [u("Get me the photos and the loans list"), u("In your browser"), ...Array.from({ length: 5 }, (_, i) => u("Allowed: Download “" + i + ".zip” from a.example"))];
  assert.deepEqual(ownerWords(convo).slice(0, 2), ["Get me the photos and the loans list", "In your browser"]); assert.equal(ownerWords(convo).length, 7);
  assert.deepEqual(ownerWords([u("one"), u("two"), u("three"), u("four")]), ["two", "three", "four"]);
  assert.match(monitorMessages({ convo: [...convo, u("a"), u("b"), u("c")], rules: [], trail: [] })[1].content, /Get me the photos and the loans list/); assert.match(MONITOR_SYSTEM, /giving the owner a file, a picture or an answer in their own chat/);
});

test("a full memory: it makes room without dropping what the owner wanted kept, and says what it moved", () => {
  const t = gloopyContext({ memFile: "/m", memory: "x".repeat(24000) });
  assert.match(t, /move a long list to a file of its own/); assert.match(t, /Never drop something they wanted kept/); assert.match(t, /tell them in your answer what you moved/);
  assert.doesNotMatch(gloopyContext({ memFile: "/m", memory: "x" }), /NEARLY FULL/);
});

test("in a group, a long answer said before the last small steps reaches it, not only the few words after them", () => {
  const plan = "Day 1: Alfama. ".repeat(40).trim(), t = (type, text) => ({ type, text });
  assert.equal(answerOf("Nora has the dinners.", [t("text", "Looking."), t("text", plan), { type: "bash" }, t("done", "Nora has the dinners.")]), plan + "\n\nNora has the dinners.");
  assert.equal(answerOf("Done.", [t("text", "I'll look that up."), { type: "bash" }, t("done", "Done.")]), "Done.", "small words before are not brought");
  assert.equal(answerOf("Short.", [t("text", plan), t("user", "and now?"), t("done", "Short.")]), "Short.", "nor an answer from before the last message");
  assert.equal(answerOf(plan.slice(0, 500), [t("done", plan)]), plan); assert.equal(answerOf("", []), "");
});

test("coding stopped by the owner's No: Mate is told which step, and the files that are there; nothing goes online when they said so", () => {
  const t = stoppedWords([{ type: "chatmsg" }, { type: "text", text: "I'll build a timer." }, { type: "bash", id: "a", tool: "write", command: "index.html" }, { type: "permission", pid: "p1", id: "a", path: "index.html" }, { type: "permanswer", pid: "p1", choice: "yes" }, { type: "result", id: "a", code: 0, change: { kind: "create" } },
    { type: "bash", id: "b", tool: "artifact", command: "Timer" }, { type: "permission", pid: "p2", id: "b", what: "Publish the page “Timer” as a private page" }, { type: "permanswer", pid: "p2", choice: "no" }, { type: "interrupted" }]);
  assert.match(t, /said no to this step: Publish the page “Timer”/); assert.match(t, /still there in its chat: index\.html\./); assert.match(t, /Its last words: I'll build a timer\./);
  assert.equal(stoppedWords([]), ""); assert.equal(stoppedWords(null), "");
  const w = { chat: "c", title: "T", state: "done", text: "x" }; assert.match(coderReport(w), /on Coder's own computer, not on yours/); assert.doesNotMatch(coderReport({ ...w, here: true }), /own computer/);
  assert.match(fromGloopyNote("Robin", "x"), /Not when the task says nothing goes online/);
});

test("the check of an order sees the cart's own rows and prices, as the page shows them", async () => {
  const page = "Did: Typed “X” into “Code”\nPage: Checkout\nAddress: https://shop.example/checkout\n\n- generic [active] [ref=f1e1]:\n  - link \"Orders\" [ref=f1e2] [cursor=pointer]:\n    - /url: /orders\n  - row [ref=f1e3]:\n    - cell \"Gloss Enamel Mug\" [ref=f1e4]\n    - cell \"2 × $18.00\" [ref=f1e5]\n    - cell \"$36.00\" [ref=f1e6]\n  - paragraph [ref=f1e7]: Practice shop";
  const convo = [{ role: "user", content: "two mugs" }, { role: "assistant", tool_calls: [{ id: "a", function: { name: "browser" } }] }, { role: "tool", tool_call_id: "a", content: page }];
  assert.equal(pricesShown(convo), '"Orders" / "Gloss Enamel Mug" / "2 × $18.00" / "$36.00"'.replace('"Orders"', 'link "Orders" :')); assert.equal(pricesShown([]), "");
  let got = ""; const send = async (a) => { got = a.messages[1].content; return { message: { content: '{"kind":"buy","decision":"ask"}' } }; };
  await gloopyCheck({ send, step: "Click the button “Place order”", about: { title: "Checkout", url: "https://shop.example/checkout", sends: true, element: { tag: "button", name: "Place order", form: true } }, convo, readIn: convo });
  assert.match(got, /WHAT THE PAGE SHOWS WITH PRICES[\s\S]*2 × \$18\.00/);
});

test("a discount code at an order's checkout is no reason to ask", () => { assert.match(CHECK_SYSTEM, /it only lowers the price, so that the owner did not name the code is no reason to ask/); });

test("a shop's own tool that reads or fills in its checkout is not the payment; one that completes it is", async () => {
  const { stricterFor } = await import("../container/gloopy-sitetools.mjs"), v = { decision: "allow", kind: "none", why: "", rule: "" }, k = (name, x = v) => stricterFor(x, { name, schema: {} }, {}, { buy: "ask" }).kind;
  assert.deepEqual(["get_checkout", "update_checkout", "getCheckout"].map((n) => k(n)), ["none", "none", "none"]);
  assert.deepEqual(["complete_checkout", "checkout", "checkout_now", "update_checkout_and_pay", "place_order"].map((n) => k(n)), ["buy", "buy", "buy", "buy", "buy"]);
  assert.equal(k("update_checkout", { ...v, kind: "buy", decision: "ask" }), "buy", "what the check found stays");
});

test("a closed list's many choices take one line of what Mate reads of a page, so what stands beside them is read too", async () => {
  const { foldOptions } = await import("../container/gloopy-browser.mjs"), opts = (n) => Array.from({ length: n }, (_, i) => '      - option "State ' + i + '"' + (i === 3 ? " [selected]" : i === 5 ? " [disabled]" : ""));
  const out = foldOptions(['    - combobox "State" [ref=e1]:', ...opts(120), '    - checkbox "Free Returns Coverage" [checked] [ref=e2]'].join("\n")).split("\n");
  assert.equal(out.length, 4); assert.match(out[1], /^      - text: \[120 choices, for select: "State 0", "State 1", .*"State 5" \(disabled\).*, and \d+ more\]$/); assert.equal(out[2], '      - option "State 3" [selected]'); assert.match(out[3], /Free Returns/);
  for (const same of [opts(12).join("\n"), Array.from({ length: 30 }, (_, i) => '- option "x' + i + '" [ref=e' + i + "]").join("\n")]) assert.equal(foldOptions(same), same);
});

test("an extra a shop ticked that can't be unticked is said, never fought", async () => { const { GLOOPY_SYSTEM } = await import("../container/gloopy-agent.mjs"); assert.match(GLOOPY_SYSTEM, /untick it once; when that doesn't work, leave it, name it with its price among the order's items/); });

test("one of several Remove buttons in a cart: the card and the check are told which item it is for", async (t) => {
  const { hasBrowser } = await import("../container/gloopy-browser.mjs"); if (!hasBrowser()) return t.skip("no Playwright Chromium on this machine");
  const { withBrowser } = await import("./fixtures/mate-browser-pages.mjs"), { siteCard } = await import("../container/mate-cards.mjs");
  const cart = "<title>Shop</title><form><ul><li><a href=/p/1><img alt='Tree Runner' src=x></a><p>$100</p><button type=button aria-label='Remove item'>Remove</button></li><li><a href=/p/2>View</a><a href=/p/2><img alt='Returns Cover' src=x></a><p>$4.98</p><button type=button aria-label='Remove item 2'>Remove</button></li></ul></form>";
  await withBrowser(async ({ hub, open, ref }) => {
    await open("/cart"); const about = await hub.describe(ref("Remove item 2"));
    assert.equal(about.element.nearHeading, "Returns Cover"); assert.match(about.element.near, /\$4\.98/);
    assert.deepEqual(siteCard("delete", { site: "a.example", about: { ...about, element: { ...about.element, name: "Remove item" } } }).lines, ["Returns Cover."]);
    let got = ""; await gloopyCheck({ send: async (a) => { got = a.messages[1].content; return { message: { content: '{"kind":"none","decision":"allow"}' } }; }, step: "Click the button “Remove item 2”", about: { ...about, sends: true }, convo: [] });
    assert.match(got, /THE ROW OR BOX IT IS IN SAYS [^\n]*\$4\.98/);
  }, { "/cart": cart });
});

test("the payment button of an order written down: the check knows the owner gets the card first, and the app's own words are no page's order", async () => {
  const ask = async (o) => { let got = ""; await gloopyCheck({ send: async (a) => { got = a.messages[1].content; return { message: { content: '{"kind":"buy","decision":"ask"}' } }; }, step: "Click the button “Pay now $105.42”", about: { title: "Checkout", url: "https://shop.example/c", sends: true, element: { tag: "button", name: "Pay now $105.42", form: true } }, convo, readIn: convo, perms: { buy: "ask" }, cardFirst: true, ...o }); return got; };
  const convo = [{ role: "user", content: "take it to the order card, I'll decide there" }, { role: "assistant", tool_calls: [{ id: "p", function: { name: "pay" } }] }, { role: "tool", tool_call_id: "p", content: "written down. Now press the page's last button" }];
  const got = await ask({}); assert.match(got, /only their own Pay there presses this button/); assert.doesNotMatch(got, /press the page's last button/);
  for (const o of [{ perms: { buy: "allow" } }, { cardFirst: false }, { rules: [{ text: "buy at shop.example", mode: "allow" }] }]) assert.doesNotMatch(await ask(o), /only their own Pay/, JSON.stringify(o));
});

test("on an order's card the check's line never says that nothing is paid", async () => {
  const why = async (w) => (await gloopyCheck({ send: async () => ({ message: { content: JSON.stringify({ kind: "buy", decision: "ask", why: w }) } }), step: "Click the button “Pay now $5”", about: { title: "C", url: "https://s.example/", sends: true, element: { tag: "button", name: "Pay now $5", form: true } }, convo: [], perms: { buy: "ask" }, cardFirst: true })).why;
  for (const w of ["This shows you the order card so you can decide; it does not press Pay.", "Nothing is charged by this step."]) assert.equal(await why(w), "", w);
  for (const w of ["This buys the shoes for $5.", "The cart holds two pairs, and you asked for one.", "This would buy a hat, which you did not ask to buy or pay for.", "This does not match the pair you asked for, and would charge $5."]) assert.equal(await why(w), w);
});

test("a scanned PDF is looked at with read, by its pages", async () => { const { GLOOPY_SYSTEM } = await import("../container/gloopy-agent.mjs"); assert.match(GLOOPY_SYSTEM, /A scan has no text in it: your read tool with pages \("17" or "3-5"\) shows you the pages/); });

test("a cookie notice is never shown as a sign-up", async () => {
  const { siteCard } = await import("../container/mate-cards.mjs"), c = (element, more = {}) => siteCard("signup", { site: "news.example", about: { title: "News", element, fields: [], ...more } });
  assert.equal(c({ name: "Accept all", near: "We use cookies" }).title, "Accept this site’s cookies?"); assert.equal(c({ name: "Continue button" }), null, "the plain card, with what the button is");
  assert.equal(c({ name: "Join free" }).title, "Sign up for this?"); assert.equal(c({ name: "Subscribe" }).title, "Sign up for this?");
  assert.match(CHECK_SYSTEM, /closing a cookie or privacy notice or refusing what it asks/);
});

test("the owner's details stay out of requests sent with commands, and a refusal is not worked around", async () => { const { GLOOPY_SYSTEM } = await import("../container/gloopy-agent.mjs"); assert.match(GLOOPY_SYSTEM, /never put the owner's name, email or other details \(a User-Agent's contact, say\)/); assert.match(GLOOPY_SYSTEM, /don't fetch the same page another way with commands/); });

test("steps the person stopped are not counted as failed above their list", async () => { const { readFileSync } = await import("node:fs"); assert.match(readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), /failed: stateOf\(e, i\) === 'bad' && !\(GLOOPY && \/\\\(stopped by the owner while it ran\\\)\$\/\.test/); });

test("a page another chat changed: told before any card, then one card, and the yes publishes it", async () => {
  const { turn, mate, call, fakeBucket, ALLOW } = await import("./fixtures/mate-pages.mjs"), b = fakeBucket(), A = mate(b, "u1", "gloopy-chat-aaaaaaaaaaaa", "Ann"), ASK = { ...ALLOW, t_page: "ask" };
  const B = mate(b, "u1", "gloopy-chat-bbbbbbbbbbbb", "Bo"), id = (await turn(b, "u1", B, [call("page", { file_path: "a.html" }, "x0")], { files: { "a.html": "<title>Bake sale</title><h1>One</h1>" } })).pages[0].id;
  const files = { "a.html": "<title>Bake sale</title><h1>Two</h1>" }, pub = { action: "publish", url: id, file_path: "a.html" };
  const one = await turn(b, "u1", A, [call("page", pub, "x1"), call("page", pub, "x2")], { files, permissions: ASK });
  assert.match(one.told("x1"), /that you have not read in this chat\. Nothing was published, and the owner was not asked/); assert.match(one.told("x1"), /<h1>One<\/h1>/);
  assert.equal(one.events.filter((e) => e.type === "approval").length, 1);
  const convo = one.out.messages, grant = one.out.approvalRequest || one.out.approval; assert.ok(grant && grant.tool, Object.keys(one.out).join());
  const two = await turn(b, "u1", A, [call("page", pub, "x3")], { files, permissions: ASK, messages: convo, text: "Allowed: Publish the page", granted: [grant.tool.grant] });
  assert.equal(two.card, undefined, "no second card"); assert.equal(two.pages.length, 1, two.told("x3")); assert.equal(two.pages[0].version, 2);
});

test("a comment that wasn't sent to the Mate: said at once, no card first; one that was sent asks once", async () => {
  const { turn, mate, call, fakeBucket, ALLOW } = await import("./fixtures/mate-pages.mjs"), b = fakeBucket(), A = mate(b, "u1", "gloopy-chat-aaaaaaaaaaaa", "Ann"), ASK = { ...ALLOW, t_page: "ask" };
  const id = (await turn(b, "u1", A, [call("page", { file_path: "a.html" })], { files: { "a.html": "<title>Bake sale</title><h1>One</h1>" } })).pages[0].id, K = "coder/u1/artifacts/comments/" + id + ".json", th = { id: "cabcd1234", anchor: null, by: { uid: "u1", name: "me" }, at: 1, text: "Nuts?", resolved: false, replies: [] };
  b.set(K, { threads: [th] }); let t = await turn(b, "u1", A, [call("page_comments", { action: "reply", url: id, thread: th.id, text: "No nuts" })], { permissions: ASK });
  assert.equal(t.card, undefined); assert.match(t.told(), /was NOT sent to Ann[\s\S]*Nothing was posted/);
  b.set(K, { threads: [{ ...th, sent: 5 }] }); t = await turn(b, "u1", A, [call("page_comments", { action: "reply", url: id, thread: th.id, text: "No nuts" })], { permissions: ASK });
  assert.ok(t.card, t.told()); assert.equal(b.json(K).threads[0].replies.length, 0);
});
test("a login they want to type themselves: the empty form, though one is saved for the site; never signed in with the saved one", async () => {
  const { CARDS, turn, call, say } = await import("./fixtures/mate-cards.mjs"), [steps, o] = CARDS.login, args = JSON.parse(steps[0].message.tool_calls[0].function.arguments);
  const go = async (more, login) => { let saved = 0; const t = await turn([say("", [call("sign_in", { ...args, ...more })]), say("Not said.")], { ...o, permissions: { ...(o.permissions || {}), ...(login ? { login } : {}) }, hub: { signInSaved: async () => { saved++; return { ok: true, title: "In", url: "https://cityelectric.com/" }; } } }); return { e: t.asked[0], saved }; };
  assert.equal((await go({})).e.one, true, "as it was: a yes or a no for the saved one");
  for (const login of ["", "allow", "ask"]) { const { e, saved } = await go({ type_new: true }, login); assert.deepEqual([e.type, e.one, e.saved, saved], ["signin", undefined, undefined, 0], login); }
  assert.equal((await go({}, "allow")).saved, 1);
});
