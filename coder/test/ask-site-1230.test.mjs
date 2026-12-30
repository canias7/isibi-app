// ALLOW ON A WEBSITE'S CARD IS FOR THAT SITE IN THAT CHAT (2026-12-30, container/coder-chatsites.mjs; the browser's: coder-chrome.mjs siteGate): Coder's
// web_fetch and its browser. Exactly the host the card names; nothing saved; another chat asks; Never wins and a rule switched to Ask asks again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, realpathSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import * as CH from "../container/coder-chrome.mjs";
import { chatSite } from "../container/coder-chatsites.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } }), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const get = (url, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name: "web_fetch", arguments: JSON.stringify({ url, prompt: "read" }) } }] }, usage: { in: 1, out: 1 } });

test("AS1 the host: with its port, http and https alike, not a parent, a sibling or a longer name; and only while the same thing asks", () => {
  const kept = new Map(), ask = { verdict: "ask" }, at = (u, d = ask, o) => chatSite(kept, u, d, o).ok; chatSite(kept, "https://Shop.example.com/a", ask).keep();
  assert.deepEqual(["http://shop.example.com/b?x=1", "https://shop.example.com:443/", "https://example.com/", "https://www.shop.example.com/", "https://pay.example.com/", "https://shop.example.com.evil.test/", "https://shop.example.com:8443/", "https://shop.example.com@evil.test/"].map((u) => at(u)), [true, true, false, false, false, false, false, false]);
  const rule = (r) => ({ verdict: "ask", byRule: true, rule: r });
  assert.equal(at("https://shop.example.com/", rule("WebFetch")), false, "the row was switched to Ask after it"); assert.equal(chatSite(kept, "https://shop.example.com/", { verdict: "deny", rule: "WebFetch" }).ok, false);
  const p = chatSite(kept, "https://a.example/", rule("WebFetch(prompt:*)")); assert.equal(p.may, false); p.keep(); assert.equal(kept.has("a.example"), false, "a rule on what is asked is not about the site");
  assert.equal(at("https://shop.example.com/", { verdict: "allow" }, { auto: true }), false); assert.equal(at("https://shop.example.com/"), true, "Auto and back: still allowed"); at("https://shop.example.com/", { verdict: "allow" }); assert.equal(at("https://shop.example.com/"), false, "allowed by a rule, then back on Ask: it asks");
  assert.equal(chatSite(kept, "nonsense", ask), null); assert.equal(chatSite(null, "https://a.example/", ask), null);
});

test("AS2 a web page on the real runner: asked once for a site, in the next message too; another host, another chat, Never and a rule on Ask later are each their own; nothing is saved", async () => {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "as1230-"))), home = join(top, "home"), dir = join(top, "shop"); for (const d of [join(home, ".coder"), dir]) mkdirSync(d, { recursive: true });
  let steps = []; const send = async (req) => (!(req.tools || []).length ? say("ok") : steps.shift() || say("Done.")), r = await RUN.makeLocalRunner({ folder: dir, home, send, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" }); S.setLocalSandbox(null);
  const turn = async (project, urls, { answer = "yes", rules = {}, cleared } = {}) => {
    steps = urls.map((u, i) => get(u, "w" + i)); const t = await r.call("POST", "/turn", { project, text: "go", messages: [], cleared, mode: "default", rules: { toolsPage: startingChoices(), ...rules } }); assert.equal(t.status, 200, JSON.stringify(t.body));
    const cards = []; let st = null; for (let k = 0; k < 2000 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; for (const e of (st && st.events) || []) if (e.type === "permission" && !cards.some((x) => x.pid === e.pid)) { cards.push(e); await r.call("POST", "/answer", { project, pid: e.pid, choice: answer }); } await sleep(15); }
    assert.ok(st && st.result); assert.equal(st.events.filter((e) => e.type === "rule").length, 0, "no rule"); assert.deepEqual((st.result.rulesAdded || []), []); return cards;
  };
  const A = "https://shop.invalid/a", B = "https://shop.invalid/b", C = "https://pay.shop.invalid/";
  try {
    const one = await turn("local-as1", [A, B, C]); assert.deepEqual(one.map((e) => [e.url, e.forChat]), [[A, true], [C, true]], "the site once, another host for itself");
    assert.deepEqual((await turn("local-as1", [B, "http://shop.invalid/c"])).length, 0, "the chat's next message");
    assert.equal((await turn("local-as1", [A], { cleared: true })).length, 1, "after /clear"); assert.equal((await turn("local-as2", [A])).length, 1, "a new chat asks"); assert.equal((await turn("local-as3", [A, B], { answer: "no" })).length, 1); assert.equal((await turn("local-as3", [B])).length, 1, "a no keeps nothing");
    assert.equal((await turn("local-as1", [A], { rules: { deny: ["WebFetch(domain:shop.invalid)"] } })).length, 0, "Never: refused, no card"); assert.equal((await turn("local-as1", [A], { rules: { ask: ["WebFetch(domain:shop.invalid)"] } })).length, 1, "a rule that asks, made later");
    assert.doesNotMatch(readdirSync(join(home, ".coder"), { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /settings|rules|permissions/.test(f.name)).map((f) => readFileSync(join(f.parentPath || f.path, f.name), "utf8")).join("\n"), /shop\.invalid/, "nothing in a settings file");
  } finally { await r.close(); rmSync(top, { recursive: true, force: true }); }
});

test("AS3 the browser: a site once for the chat and its helpers; another host asks; a bank asks each time; Never wins, a rule switched to Ask asks", async () => {
  let now = "", rule = {}; const mk = (more = {}) => ({ act: async (a) => { if (a && a.url) now = a.url; return { text: "Did it\nPage: P\nAddress: " + now, url: now }; }, describe: async () => ({ url: now }), allowed: async () => [], tabs: async () => [], ...more });
  const hub = mk(), helper = mk({ siteOf: hub }), added = [];
  const go = async (url, h = hub, ctx = {}) => { const cards = []; await CH.chromeTool("navigate", { args: { url }, id: "c1", deps: { chrome: h }, emit: () => {}, reply: () => {}, canAsk: () => true, askOwner: async (c) => { cards.push(c); return { choice: "yes" }; }, answerOutcome: () => "go", siteRule: () => rule, addRule: (x) => added.push(x), ...ctx }); return cards; };
  const one = await go("https://shop.example.com/a"); assert.deepEqual(one.map((c) => [c.tool, c.site, c.forChat]), [["browser_site", "shop.example.com", true]]);
  assert.equal((await go("http://shop.example.com/b")).length, 0); assert.equal((await go("https://shop.example.com/c", helper)).length, 0, "its helper"); assert.equal((await go("https://example.com/")).length, 1, "its parent"); assert.equal((await go("https://pay.example.com/")).length, 1, "a sibling");
  rule = { verdict: "ask", rule: "Browser(domain:shop.example.com)" }; assert.equal((await go("https://shop.example.com/d")).length, 1, "switched to Ask"); assert.equal((await go("https://shop.example.com/e")).length, 0, "and allowed again under it");
  rule = { verdict: "deny", rule: "Browser(domain:shop.example.com)" }; assert.equal((await go("https://shop.example.com/f")).length, 0, "Never: no card, refused"); assert.notEqual(now, "https://shop.example.com/f"); rule = {};
  const bank = [await go("https://www.paypal.com/a"), await go("https://www.paypal.com/b")]; assert.deepEqual(bank.map((c) => [c.length, c[0].forChat]), [[1, undefined], [1, undefined]]); assert.deepEqual(added, [], "nothing is saved as a rule");
});

test("AS4 the card says it, only when it is so; a Mate's never does", async () => {
  const js = readFileSync(new URL("../public/ask-card.js", import.meta.url), "utf8"), w = {}; new Function("window", "document", js)(w, {}); const X = { see: String, esc: String, hidden: () => false, rel: String, home: String };
  const l = (e) => w.gfAskCard.coder(e, X); const a = l({ tool: "web_fetch", url: "https://stripe.com/docs?a=1", forChat: true }), b = l({ tool: "browser_site", site: "stripe.com", url: "https://stripe.com/x", forChat: true });
  for (const c of [a, b]) { assert.equal(c.q, "Open stripe.com?"); assert.ok(c.l.includes("Allow is for this site in this chat.")); assert.match(c.box.html, /^https:\/\/stripe\.com\//); }
  assert.doesNotMatch(JSON.stringify([l({ tool: "web_fetch", url: "https://stripe.com/" }), l({ tool: "browser_risk", risk: "post", what: "Post it", forChat: true })]), /in this chat/);
});
