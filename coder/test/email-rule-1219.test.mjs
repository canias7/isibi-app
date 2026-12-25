// THE EMAIL RULE, IN ALL THREE PLACES (2026-12-19, found live on the test copy: the desktop card said "We sent a 6-digit
// code to a@b..com" and the Worker took it). One rule (coder/src/coder-email.mjs): the same function, letter for letter,
// in the Worker, the desktop card (coder/desktop/voice-signin.js) and the website (coder/public/auth.js); one table of
// good and bad addresses run through each. The Worker refuses a bad one with a 400 before Supabase is asked.
//   ER-1 the three copies are the same text
//   ER-2 the table through the rule itself, the desktop's and the website's copies
//   ER-3 the Worker: a bad address → 400 "Enter a valid email.", Supabase never called; a good one → Supabase asked once,
//        with the address trimmed and lower-cased
//   ER-4 the website: Auth.sendCode refuses a bad address before anything is sent; the card's submit says "Enter a valid email."
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { cleanEmail } from "../src/coder-email.mjs";
import { handleSignin } from "../src/coder-signin.mjs";

const require = createRequire(import.meta.url);
const HERE = (p) => new URL("../" + p, import.meta.url);
const SI = require("../desktop/voice-signin.js");

// [typed, what is sent]
export const GOOD = [
  ["me@example.com", "me@example.com"],
  ["  Chris+Tag@Example.COM  ", "chris+tag@example.com"],
  ["first.last@sub.example.co.uk", "first.last@sub.example.co.uk"],
  ["ñame@dominio.es", "ñame@dominio.es"],
  ["o'neil@x.ie", "o'neil@x.ie"],
  ["a!#$%&*+/=?^_`{|}~-z@b.com", "a!#$%&*+/=?^_`{|}~-z@b.com"],
  ["a@my-host.example.org", "a@my-host.example.org"],
  ["user@123.example.com", "user@123.example.com"],
  ["x@b.photography", "x@b.photography"],
  ["\tme@example.com\n", "me@example.com"],
  ["x".repeat(64) + "@b.com", "x".repeat(64) + "@b.com"],
];
export const BAD = [
  "", "   ", "plain", "a@b", "a@b.c", "@b.com", "a@", "a@@b.com", "a@b@c.com",
  "a@b..com", ".a@b.com", "a.@b.com", "a..b@c.com", "a@.b.com", "a@b.com.",
  "a@-b.com", "a@b-.com", "a@b.-c.com", "a@b_c.com",
  "a@b.c0m", "a@b.123", "a@b.c-m", "a@b." + "x".repeat(25),
  '"a"@b.com', "a b@c.com", "a@b c.com", "a(b)@c.com", "a,b@c.com", "a;b@c.com", "a<b>@c.com", "a[b]@c.com", "a\\b@c.com",
  "a\u0001@b.com", "a@b.com\u0000", "a\u007f@b.com", "a\u200b@b.com",
  "x".repeat(65) + "@b.com", "a@" + ("b".repeat(63) + ".").repeat(4) + "com", "a@" + "b".repeat(64) + ".com",
];

test("ER-1 one rule: the Worker's, the desktop card's and the website's cleanEmail are the same text", () => {
  const body = (src) => { const i = src.indexOf("// EMAIL-RULE-START"), j = src.indexOf("// EMAIL-RULE-END"); assert.ok(i >= 0 && j > i); return src.slice(i, j).split("\n").map((l) => l.trim()).join("\n"); };
  const worker = body(readFileSync(HERE("src/coder-email.mjs"), "utf8"));
  assert.equal(body(readFileSync(HERE("desktop/voice-signin.js"), "utf8")), worker, "the desktop card");
  assert.equal(body(readFileSync(HERE("public/auth.js"), "utf8")), worker, "the website");
  assert.doesNotMatch(readFileSync(HERE("src/coder-signin.mjs"), "utf8"), /\[\^\\s@\]/, "the old loose rule is gone");
});

function runAuth() {
  const sent = [];
  const fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body || "{}") }); return new Response(JSON.stringify({ ok: true, step: "code", type: "email", ticket: "t" }), { status: 200 }); };
  const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  const window = { addEventListener() {} };
  vm.runInContext(readFileSync(HERE("public/auth.js"), "utf8"), vm.createContext({ window, localStorage: mem(), sessionStorage: mem(), navigator: {}, location: { reload() {} }, fetch }));
  return { Auth: window.Auth, sent };
}

test("ER-2 the table: good addresses kept (trimmed, lower case), bad ones refused, in all three copies", () => {
  const { Auth } = runAuth();
  for (const [name, f] of [["worker", cleanEmail], ["desktop", SI.cleanEmail], ["website", Auth.cleanEmail]]) {
    for (const [typed, want] of GOOD) assert.equal(f(typed), want, name + ": " + JSON.stringify(typed));
    for (const typed of BAD) assert.equal(f(typed), "", name + ": " + JSON.stringify(typed));
    assert.equal(f(null), ""); assert.equal(f(undefined), ""); assert.equal(f(42), "");
    assert.equal(f("a".repeat(64) + "@" + ("b".repeat(60) + ".").repeat(3) + "c".repeat(6)).length, 254, name + ": 254 characters, the most");
    assert.equal(f("a".repeat(64) + "@" + ("b".repeat(61) + ".").repeat(3) + "c".repeat(4)), "", name + ": 255 characters");
  }
});

function fakeBucket() {
  const m = new Map(); let n = 0;
  return {
    async get(k) { const o = m.get(k); return o ? { etag: o.etag, httpEtag: '"' + o.etag + '"', text: async () => o.v } : null; },
    async put(k, v, opts = {}) { const cur = m.get(k), oi = opts.onlyIf; if (oi instanceof Headers) { const mt = oi.get("if-match"); if (mt !== null && (!cur || mt !== '"' + cur.etag + '"')) return null; if (oi.get("if-none-match") === "*" && cur) return null; } const etag = "e" + ++n; m.set(k, { v: String(v), etag }); return { key: k, etag }; },
    async delete(k) { m.delete(k); },
    async list({ prefix = "" } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }; },
  };
}

test("ER-3 the Worker: a bad address → 400 'Enter a valid email.' and Supabase is never called; a good one is sent once, cleaned", async () => {
  const calls = [];
  const fetchFn = async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return new Response("{}", { status: 200 }); };
  const users = GOOD.map(([, e]) => e).join(",");
  const env = { SUPABASE_URL: "https://sb.test", SUPABASE_ANON_KEY: "anon", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), CODER_ON: "on", CODER_USERS: users, CODER_BUCKET: fakeBucket() };
  const post = (action, body) => handleSignin(new Request("https://gofarther.dev/api/auth/" + action, { method: "POST", body: JSON.stringify(body) }), env, { fetchFn });
  for (const typed of [...BAD, null, 7, ["a@b.com"]]) {
    for (const action of ["signin", "signup"]) {
      const r = await post(action, { email: typed });
      assert.deepEqual([r.status, await r.json()], [400, { error: "Enter a valid email." }], action + " " + JSON.stringify(typed));
    }
    const v = await post("verify", { email: typed, code: "123456", type: "email", ticket: "x" });
    assert.equal(v.status, 400, "verify " + JSON.stringify(typed));
  }
  assert.deepEqual(calls, [], "Supabase was never asked");
  for (const [typed, want] of GOOD) {
    const r = await post("signin", { email: typed });
    assert.equal(r.status, 200, JSON.stringify(typed));
    assert.deepEqual(calls.at(-1), { url: "https://sb.test/auth/v1/otp", body: { email: want, create_user: true } });
  }
  assert.equal(calls.length, GOOD.length);
});

test("ER-4 the website: Auth.sendCode refuses a bad address before anything is sent; the sign-in card says 'Enter a valid email.'", async () => {
  const { Auth, sent } = runAuth();
  for (const typed of BAD.filter(Boolean)) await assert.rejects(Auth.sendCode(typed), (e) => e.message === "Enter a valid email." && e.status === 400, JSON.stringify(typed));
  assert.deepEqual(sent, []);
  await Auth.sendCode("  Me+X@Example.com ");
  assert.deepEqual(sent, [{ url: "/api/auth/signin", body: { email: "me+x@example.com", company: true } }]);
  // The card (app.js), with a tiny stand-in page: "a@b..com" → the message, nothing sent.
  const el = () => { const classes = new Set(); const on = {}; return { hidden: false, textContent: "", value: "", innerHTML: "", disabled: false, dataset: {}, on, style: {}, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, v) => ((v === undefined ? !classes.has(c) : v) ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) }, addEventListener(t, f) { (on[t] = on[t] || []).push(f); }, focus() {}, setAttribute() {}, removeAttribute() {} }; };
  const els = new Proxy({}, { get: (o, id) => (o[id] = o[id] || el()) });
  const docOn = {};
  const document = { getElementById: (id) => els[id], querySelectorAll: () => [], querySelector: () => null, addEventListener: (t, f) => { (docOn[t] = docOn[t] || []).push(f); }, documentElement: el(), body: el() };
  const mem = { getItem: () => null, setItem() {}, removeItem() {} };
  vm.runInContext(readFileSync(HERE("public/app.js"), "utf8"), vm.createContext({ window: { Auth }, document, navigator: { userAgent: "test" }, location: { pathname: "/", href: "https://gofarther.dev/", hash: "" }, history: {}, sessionStorage: mem, localStorage: mem, setTimeout: (f) => f(), addEventListener() {} }));
  for (const f of docOn.DOMContentLoaded || []) f();
  els.gfMail.value = "a@b..com";
  await els.gfForm.on.submit[0]({ preventDefault() {} });
  assert.equal(els.gfMsg.textContent, "Enter a valid email.");
  assert.equal(sent.length, 1, "nothing more was sent");
});
