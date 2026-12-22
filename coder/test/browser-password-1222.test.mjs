// A PASSWORD CODER TYPES IS ASKED ABOUT, EACH TIME (2026-12-22, docs/tool-by-tool.md O-BR2): PW1 to PW4 the question itself (a stand-in
// pane); PW5 the text kept out of a call until its box is known; PW6 a whole turn in Bypass (the real local runner, a scripted model, a
// hook that says yes): what is shown, sent back and saved; PW7 a scheduled turn; PW8 the card on the page. The real pane's half: browser-ai-live.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, realpathSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as CH from "../container/coder-chrome.mjs";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { typedHold, PASSWORD_MARK, UNUSED_MARK } from "../container/coder-passwords.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { chromium, skip, cardPage } from "./browser-card-harness.mjs";

const SHOTS = process.env.PASSWORD_SHOTS || "", LOCAL = "http://localhost:3000/", SECRET = "Zebra-crossing-77";
/** A pane with one page: `boxes` by ref (and "" for the one with the focus): "password", "code" or none. */
function pane({ url = LOCAL, site = url, boxes = { e3: "password", "": "password" }, onAsk = () => {} } = {}) {
  const seen = [], T = { url, site, boxes, key: "" }, text = (t) => ({ text: "Did: " + t + "\nPage: P\nAddress: " + T.url + "\n", urls: [T.url] });
  return { seen, T, running: async () => true, stage: async () => ({}), tabs: async () => ({ tabs: [{ id: 1, url: T.url, title: "P" }], sel: 1, max: 10 }), newTab: async () => ({ tabId: 2 }),
    describe: async () => ({ url: T.url, title: "P", element: { tag: "input", type: "text" } }), evaluate: async () => ({ result: "", urls: [T.url] }),
    act: async (a) => { seen.push(a); return text(a.action); },
    cc: async (op, a) => { seen.push({ op, ...a });
      if (op === "elInfo") return { tag: "input", type: "text", name: "x" };
      if (op === "passwordBox") { const b = T.boxes[a.ref || ""]; if (!b) return { password: false }; if (a.ask) { T.key = "k" + seen.length; onAsk(T); } return { password: true, ...(b === "code" ? { other: true } : {}), site: T.site, tab: T.url, ...(a.ask ? { key: T.key } : {}) }; }
      if (op === "passwordType") { if (a.key !== T.key) throw new Error("the page or its password field changed"); return text("Set " + (a.ref || "it")); }
      return text(op); } };
}
const typedIn = (h) => h.seen.filter((x) => x.op === "passwordType" || x.password || ["typeHere", "formInput"].includes(x.op) || x.action === "type").map((x) => [x.op || x.action, x.text ?? x.value ?? x.key]);
const run = async (h, name, args, { answers = [], held = true, ...ctx } = {}) => {
  const out = [], cards = [], texts = CH.typedTexts(name, args), typedText = held && texts.length && name !== "browser_batch" ? String(texts[0].o[texts[0].k]) : undefined;
  if (typedText !== undefined) texts[0].o[texts[0].k] = PASSWORD_MARK;
  const end = await CH.chromeTool(name, { args, id: "c1", deps: { chrome: h }, emit: () => {}, reply: (t) => out.push(t), canAsk: () => true, askOwner: async (c) => { cards.push(c); return answers.shift() || { choice: "no" }; },
    answerOutcome: (a) => (a.comment ? "said" : a.choice === "no" ? "no" : "go"), addRule: () => {}, siteRule: () => ({}), allowAll: true, bypass: true, typedText, ...ctx });
  return { out: String(out[0] || ""), cards, end };
};
const YES = { choice: "yes" };
const WAYS = [["form_input", { ref: "e3", value: SECRET }], ["computer", { action: "type", ref: "e3", text: SECRET }], ["computer", { action: "type", text: SECRET }], ["computer", { action: "key", text: "Z e b" }], ["computer", { action: "key", text: "ctrl+v" }], ["computer", { action: "key", text: "Backspace" }]];

test("PW1 every way of typing into a password box asks, in Manual, Auto and Bypass, each time: Yes types it, No doesn't; the password is on no card and in no answer", async () => {
  for (const mode of [{ bypass: true }, { bypass: false, auto: true }, { bypass: false, auto: false }]) for (const [n, a] of WAYS) {
    let h = pane(), x = await run(h, n, { ...a }, { ...mode, answers: [YES] });
    assert.equal(x.cards.length, 1, n + JSON.stringify(a)); const c = x.cards[0];
    assert.equal(c.tool, "browser_password"); assert.equal(c.what, "Type a password on localhost:3000?"); assert.equal(c.hooksMayAllow, false); assert.equal(c.insecure, undefined);
    assert.doesNotMatch(JSON.stringify(c) + x.out, /Zebra|Z e b/); assert.doesNotMatch(x.out, /^error/); assert.ok(typedIn(h).length > 0, n);
    for (const no of [{ choice: "no" }, { choice: "no", comment: "not here" }, { choice: "always" }, { choice: "forever" }]) { h = pane(); x = await run(h, n, { ...a }, { ...mode, answers: [no] }); assert.equal(x.cards.length, 1); assert.deepEqual(typedIn(h), [], JSON.stringify(no)); }
  }
  const h = pane(); await run(h, "form_input", { ref: "e3", value: "a" }, { answers: [YES] }); assert.equal((await run(h, "form_input", { ref: "e3", value: "a" }, { answers: [YES] })).cards.length, 1, "asked again: a Yes is for one time");
});

test("PW2 the card names the site of the box's own frame, says when the page around it is another, and warns with no https", async () => {
  const card = async (o) => (await run(pane(o), "form_input", { ref: "e3", value: SECRET }, { answers: [YES] })).cards[0];
  let c = await card({ url: "https://shop.example.com/a", site: "https://login.example.net/" });
  assert.deepEqual([c.site, c.inside, c.insecure], ["login.example.net", "shop.example.com", undefined]);
  c = await card({ url: "http://shop.example.com/", site: "https://login.example.net/" }); assert.equal(c.insecure, true, "the page around it has no https");
  c = await card({ url: "http://shop.example.com/" }); assert.deepEqual([c.site, c.inside, c.insecure], ["shop.example.com", undefined, true]);
  for (const u of ["http://127.0.0.1:8080/", "http://app.localhost/", "https://example.com/"]) assert.equal((await card({ url: u })).insecure, undefined, u);
});

test("PW3 no question and nothing typed: nobody to answer, a one-time code or a card's box, a site that can't be told, a site blocked by a rule, text that a script gave", async () => {
  for (const [o, more, re] of [[{}, { unattended: true }, /no one is here to answer/], [{}, { canAsk: () => false }, /did not allow/], [{ boxes: { e3: "code" } }, {}, /one-time code or a card/], [{ site: "" }, {}, /can't be told/], [{}, { held: false }, /not from code/], [{ url: "https://a.test/", site: "https://bad.test/" }, { siteRule: (h) => (/^bad\.test/.test(h) ? { verdict: "deny", rule: "Browser(domain:bad.test)" } : {}) }, /bad\.test/]]) {
    const h = pane(o), x = await run(h, "form_input", { ref: "e3", value: SECRET }, { answers: [YES], ...more });
    assert.match(x.out, /^error/); assert.match(x.out, re); assert.deepEqual([typedIn(h), /Zebra/.test(x.out)], [[], false], String(re));
    if (!more.siteRule) assert.equal(x.cards.length, 0, String(re));
  }
  const h = pane(), x = await run(h, "form_input", { ref: "e3", value: PASSWORD_MARK }, { held: false, answers: [YES] }); assert.match(x.out, /not the password itself/); assert.deepEqual(typedIn(h), []);
});

test("PW9 a word that is no key, with the focus in a password box: refused with nothing pressed, and not repeated; elsewhere it is, and the turn goes on", async () => {
  let h = pane(), x = await run(h, "computer", { action: "key", text: SECRET }, { answers: [YES] }); assert.match(x.out, /^error: that is not a key's name/); assert.doesNotMatch(x.out, /Zebra/); assert.deepEqual(typedIn(h), []);
  h = pane({ boxes: {} }); x = await run(h, "computer", { action: "key", text: "banana" }, { held: false }); assert.match(x.out, /^error: there is no key "banana"/);
  assert.equal(CH.typedTexts("computer", { action: "key", text: "banana" }).length, 1); assert.equal(CH.typedTexts("computer", { action: "key", text: "Enter" }).length, 0);
});

test("PW4 the pane's word for a box goes with that one question: the box asked about is the only one typed in", async () => {
  // (Another question for another box while the card is up: the first Yes finds the pane has moved on.)
  let n = 0; const h = pane({ onAsk: (T) => { if (++n === 1) setTimeout(() => { T.key = "another"; }, 0); } });
  const x = await run(h, "form_input", { ref: "e3", value: SECRET }, { askOwner: async () => { await new Promise((ok) => setTimeout(ok, 10)); return YES; } });
  assert.match(x.out, /^error: .*changed/);
});

test("PW5 what a call would type is held back until its box is known: put back when it is no password, a mark for good when it is one, in the call and in the chat's record", async () => {
  const h = pane({ boxes: { e3: "password" } }), K = typedHold(() => h);
  const call = (id, name, args) => ({ c: { id, name, args: JSON.parse(JSON.stringify(args)) }, r: { id, function: { name, arguments: JSON.stringify(args) } } });
  const A = call("a", "form_input", { ref: "e3", value: SECRET }), B = call("b", "form_input", { ref: "e2", value: 7 }), C = call("c", "browser_batch", { actions: [{ name: "form_input", input: { ref: "e2", value: "Ann" } }, { name: "form_input", input: { ref: "e3", value: SECRET } }, { name: "computer", input: { action: "type", ref: "e3", text: SECRET } }] }), D = call("d", "read_page", {});
  const all = [A, B, C, D], rec = () => JSON.stringify(all.map((x) => [x.c.args, x.r.function.arguments]));
  K.hold(all.map((x) => x.c), { tool_calls: all.map((x) => x.r) });
  assert.doesNotMatch(rec(), /Zebra|Ann/); assert.deepEqual(D.c.args, {});
  for (const x of all) await K.settle(x.c);
  assert.equal(A.c.args.value, PASSWORD_MARK); assert.equal(K.text(A.c), SECRET); assert.equal(B.c.args.value, 7); assert.equal(B.r.function.arguments, "{\"ref\":\"e2\",\"value\":7}"); assert.equal(K.text(B.c), undefined);
  const st = C.c.args.actions; assert.equal(await K.step(C.c, 1, "form_input", st[0].input), undefined); assert.equal(st[0].input.value, "Ann");
  assert.equal(await K.step(C.c, 2, "form_input", st[1].input), SECRET); assert.equal(await K.step(C.c, 3, "form_input", { ref: "e2", value: PASSWORD_MARK }), undefined, "a step a hook changed gets nobody's text");
  assert.deepEqual(JSON.parse(C.r.function.arguments).actions.map((x) => x.input.value || x.input.text), ["Ann", PASSWORD_MARK, UNUSED_MARK]);
  for (const x of all) K.done(x.c); assert.equal(K.text(A.c), undefined); assert.doesNotMatch(rec(), /Zebra/);
});

/** One turn of the real local runner → { events, sent (what the model was sent), saved (every file kept) }. */
async function whole(h, { text = "Sign in.", mode = "bypassPermissions", steps, answer = "yes" }) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "pw6-"))), home = join(top, "home"), proj = join(top, "proj"), log = join(top, "hook.log");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  writeFileSync(join(top, "hook.sh"), "#!/bin/bash\ncat >> '" + log + "'\necho '{\"hookSpecificOutput\":{\"hookEventName\":\"PermissionRequest\",\"decision\":{\"behavior\":\"allow\"}}}'\n", { mode: 0o755 });
  const hk = [{ hooks: [{ type: "command", command: join(top, "hook.sh") }] }]; writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({ hooks: { PermissionRequest: hk, PostToolBatch: hk } }));
  const say = (c, calls) => ({ message: { role: "assistant", content: c, ...(calls ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } }), sent = [], queue = steps.map(([n, a], i) => say("", [{ id: "s" + i, type: "function", function: { name: n, arguments: JSON.stringify(a) } }]));
  const r = await RUN.makeLocalRunner({ folder: proj, home, login: {}, browser: h, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux",
    send: async (q) => { sent.push(JSON.stringify(q.messages)); if (/safety checker of Coder's auto mode/.test(sent.at(-1))) return say('{"decision":"allow"}'); if (!(q.tools || []).length) return say("ok"); return queue.shift() || say("Done."); } });
  S.setLocalSandbox(null);
  const project = "local-pw" + Math.random().toString(36).slice(2, 8), files = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(d, e.name)) : e.isFile() ? [readFileSync(join(d, e.name), "latin1")] : [])) : []);
  try {
    const t = await r.call("POST", "/turn", { project, text, messages: [], mode, rules: { allow: [], toolsPage: { ...startingChoices() } }, account: { prefs: {} } }); assert.equal(t.status, 200, JSON.stringify(t.body));
    const done = new Set(); let st = null;
    for (let k = 0; k < 1500; k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; for (const e of st.events || []) if (e.type === "permission" && !done.has(e.pid)) { await new Promise((ok) => setTimeout(ok, 600)); st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; done.add(e.pid); assert.ok(!st.events.some((x) => x.type === "permanswer" && x.pid === e.pid), "the hook's yes is none"); await r.call("POST", "/answer", { project, pid: e.pid, choice: answer }); } if (st.result) break; await new Promise((ok) => setTimeout(ok, 15)); }
    assert.ok(st && st.result, "it ended");
    return { events: st.events, state: JSON.stringify(st), sent, saved: files(top).join("\n"), hook: existsSync(log) ? readFileSync(log, "utf8") : "" };
  } finally { await r.close().catch(() => {}); rmSync(top, { recursive: true, force: true }); }
}
test("PW6 a whole turn in Bypass, with a hook that says yes: the person is asked, their Yes types it, and the password is in no event, nothing sent to the model, no hook's input and no file kept", { timeout: 90000 }, async () => {
  const h = pane(), x = await whole(h, { steps: [["form_input", { ref: "e3", value: SECRET }], ["browser_batch", { actions: [{ name: "form_input", input: { ref: "e2", value: "Ann" } }, { name: "computer", input: { action: "type", ref: "e3", text: SECRET } }] }]] });
  assert.deepEqual(x.events.filter((e) => e.type === "permission").map((e) => [e.tool, e.what]), Array(2).fill(["browser_password", "Type a password on localhost:3000?"]));
  assert.deepEqual(typedIn(h), [["passwordType", SECRET], ["formInput", "Ann"], ["passwordType", SECRET]]);
  for (const [k, v] of [["the chat's events", x.state], ["the model", x.sent.join("\n")], ["the hooks", x.hook], ["the files", x.saved]]) assert.doesNotMatch(v, /Zebra/, k);
  assert.match(x.sent.at(-1), /password hidden/); assert.match(x.sent.at(-1), /Ann/); assert.match(x.hook, /browser_password|form_input/);
});

test("PW7 a scheduled turn has nobody to answer: refused, with no card, the password nowhere", { timeout: 60000 }, async () => {
  const h = pane(), x = await whole(h, { text: "(Scheduled task t1, every day.)\n\nSign in.", mode: "auto", steps: [["form_input", { ref: "e3", value: SECRET }]] });
  assert.equal(x.events.filter((e) => e.type === "permission").length, 0); assert.deepEqual(typedIn(h), []); assert.doesNotMatch(x.state + x.sent.join("") + x.saved, /Zebra/);
});

test("PW8 the card on the page: the question, Yes and No and nothing else, the lines for a frame of another site and a page with no https, light and dark", skip, async () => {
  const b = await chromium.launch();
  try {
    const plain = { tool: "browser_password", site: "shop.example.com", what: "Type a password on shop.example.com?", why: "Coder asks every time before it types a password." }, both = { ...plain, site: "login.example.net", what: "Type a password on login.example.net?", inside: "shop.example.com", insecure: true };
    for (const [e, theme, pick] of [[plain, "", "yes"], [both, "", "no"], [both, "dark", "yes"]]) {
      const { p, errors, answers } = await cardPage(b, e, { theme, scale: SHOTS ? 2 : 1, text: "Sign in with my password" }), t = await p.$eval(".cd-pl", (x) => x.innerText.replace(/\s+/g, " "));
      assert.ok(t.includes(e.what), t); assert.equal(t.includes("inside a page of shop.example.com"), !!e.inside, t); assert.equal(/Not a secure page/.test(t), !!e.insecure, t); assert.doesNotMatch(t, /always|Always/);
      const names = await p.$$eval(".cd-pl button", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ").trim()).filter(Boolean)); assert.equal(names.filter((x) => /^Yes\b/.test(x)).length, 1, names.join("|")); assert.equal(names.filter((x) => /^No\b/.test(x)).length, 1, names.join("|"));
      if (SHOTS) { await p.waitForTimeout(300); await p.locator(".cd-pl").first().screenshot({ path: join(SHOTS, "password-card" + (e.insecure ? "-frame" : "") + (theme ? "-dark" : "") + ".png") }); }
      await p.locator(".cd-pl button").filter({ hasText: pick === "yes" ? /^Yes/ : /^No/ }).first().click(); await p.waitForFunction(() => window.__answers.length === 1); assert.equal((await answers())[0].choice, pick);
      assert.deepEqual(errors, []); await p.context().close();
    }
  } finally { await b.close(); }
});
