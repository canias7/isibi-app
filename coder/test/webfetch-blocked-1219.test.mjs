// The blocked-site check for web fetch (the owner, 2026-12-19; Claude Code's "WebFetch domain safety check"): the browser's
// blocked list applied before each fetch and on every redirect; the person's own WebFetch(domain:…) allow rule lets a site
// through, as Browser(domain:…) does for the browser; private addresses are still refused.
import { test } from "node:test";
import assert from "node:assert/strict";
const WF = await import("../container/coder-webfetch.mjs");
const T = await import("../container/coder-tools.mjs");
const A = await import("../container/coder-agent.mjs");
const P = await import("../container/coder-perms.mjs");

const page = async () => ({ status: 200, statusText: "OK", headers: { "content-type": "text/plain" }, body: Buffer.from("hello") });
const never = async () => { throw new Error("must not fetch"); };

test("WB1 a blocked host is refused, a subdomain too; normal sites pass", async () => {
  assert.equal(WF.blockedFetchHost("pornhub.com"), "adult");
  assert.equal(WF.blockedFetchHost("www.PornHub.com."), "adult");
  assert.equal(WF.blockedFetchHost("cdn.thepiratebay.org"), "piracy");
  assert.equal(WF.blockedFetchHost("example.com"), "");
  assert.equal(WF.blockedFetchHost("chase.com"), "", "financial sites are the browser's ask, not blocked for a fetch");
  await assert.rejects(WF.fetchPage({ url: "https://pornhub.com/x" }, { request: never }), (e) => e.code === "EBLOCKED" && e.message === WF.BLOCKED_SITE("pornhub.com"));
  await assert.rejects(WF.fetchPage({ url: "https://www.sub.xvideos.com/" }, { request: never }), /is on the blocked-site list, so it was not fetched\. The person can allow it with a WebFetch\(domain:www\.sub\.xvideos\.com\) rule\./);
  const ok = await WF.fetchPage({ url: "https://example.com/" }, { request: page });
  assert.equal(ok.text, "hello");
});

test("WB2 a redirect to a blocked host is refused: another host's, and one followed on the same site's subdomain", async () => {
  const hops = [];
  const request = async (u) => { hops.push(u); return { status: 302, statusText: "Found", headers: { location: "https://thepiratebay.org/search" } }; };
  await assert.rejects(WF.fetchPage({ url: "https://short.example/abc" }, { request }), (e) => e.code === "EBLOCKED" && /thepiratebay\.org is on the blocked-site list/.test(e.message));
  assert.deepEqual(hops, ["https://short.example/abc"], "the blocked host is never fetched");
  // (Every hop is checked, the followed ones included.)
  const hops2 = [];
  const r2 = async (u) => { hops2.push(u); return u === "https://www.1337x.to/" ? { status: 301, headers: { location: "https://1337x.to/top" } } : page(); };
  await assert.rejects(WF.fetchPage({ url: "https://www.1337x.to/" }, { request: r2, allowDomains: ["domain:www.1337x.to"] }), /1337x\.to is on the blocked-site list/);
  assert.deepEqual(hops2, ["https://www.1337x.to/"]);
});

test("WB3 the person's own WebFetch(domain:…) allow rule lets a blocked site through; a whole-tool rule does not", async () => {
  assert.deepEqual(P.fetchAllowDomains({ allow: ["WebFetch(domain:pornhub.com)", "WebFetch", "WebFetch(domain:*.nyaa.si)", "Browser(domain:xnxx.com)", "Bash(ls)"] }), ["domain:pornhub.com", "domain:*.nyaa.si"]);
  assert.equal(WF.blockedFetchHost("pornhub.com", ["domain:pornhub.com"]), "");
  assert.equal(WF.blockedFetchHost("x.nyaa.si", ["domain:*.nyaa.si"]), "");
  assert.equal(WF.blockedFetchHost("xnxx.com", ["domain:pornhub.com"]), "adult");
  const ok = await WF.fetchPage({ url: "https://pornhub.com/" }, { request: page, allowDomains: ["domain:pornhub.com"] });
  assert.equal(ok.text, "hello");
  // (Through the tools script: the loop puts the rules in as allow_domains.)
  const t = await T.toolWebFetch({ url: "https://pornhub.com/", allow_domains: ["domain:pornhub.com"] }, page);
  assert.equal(t.text, "hello");
  await assert.rejects(T.toolWebFetch({ url: "https://pornhub.com/" }, never), /blocked-site list/);
});

test("WB4 Coder's loop refuses a blocked site before the network, and passes the allow rules on to the tools script", async () => {
  const calls = [];
  const deps = { send: async () => ({ message: { role: "assistant", content: "ok" }, usage: { in: 1, out: 1 } }), exec: async (x) => { calls.push(x); return { code: 0, output: T.printedAnswer({ text: "hi", facts: { kind: "page", bytes: 2, code: 200, codeText: "OK", contentType: "text/plain", cacheBytes: 2, binary: false } }) }; } };
  const r = await A.webFetchRun(deps, { args: { url: "https://m.pornhub.com/v", prompt: "?" }, chat: "wb4" });
  assert.equal(r.code, 1);
  assert.equal(r.out, "error: m.pornhub.com is on the blocked-site list, so it was not fetched. The person can allow it with a WebFetch(domain:m.pornhub.com) rule.");
  assert.equal(calls.length, 0);
  const s = await A.webFetchRun(deps, { args: { url: "https://m.pornhub.com/v", prompt: "?" }, chat: "wb4b", allowDomains: ["domain:*.pornhub.com"] });
  assert.equal(s.code, 0);
  assert.equal(calls.length, 1);
  const sent = JSON.parse(Buffer.from(calls[0].command.split(" ").pop(), "base64").toString());
  assert.deepEqual(sent.args.allow_domains, ["domain:*.pornhub.com"]);
});

test("WB5 private addresses are still refused; a web search's link titles skip blocked sites", async () => {
  await assert.rejects(T.toolWebFetch({ url: "http://127.0.0.1:8080/" }, never), /private network/);
  await assert.rejects(T.toolWebFetch({ url: "https://10.0.0.5/" }, never), /private network/);
  const asked = [];
  const got = JSON.parse(await T.toolPageTitles({ urls: ["https://pornhub.com/", "https://a.org/"] }, { get: (u, _h, onRes) => {
    asked.push(u.href);
    const ev = {};
    const res = { statusCode: 200, headers: { "content-type": "text/html" }, on: (k, f) => { ev[k] = f; } };
    setImmediate(() => { onRes(res); ev.data(Buffer.from("<title>A</title>")); });
    return { destroy() {}, end() {} };
  } }));
  assert.deepEqual(asked, ["https://a.org/"]);
  assert.equal(got["https://a.org/"], "A");
  assert.ok(!got["https://pornhub.com/"]);
});
