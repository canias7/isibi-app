// THE FIVE WEB FINDINGS OF 2026-12-21, FIXED (docs/tool-by-tool.md section 8): WF1 a content type in capitals is HTML too
// (Claude Code 2.1.334), WF2 an http:// address switched to HTTPS that the site refused says so (2.1.353), WF3 the silence
// error in Claude Code's whole words, WS1 a URL or a leading `*.` in web_search's domain lists sent to Grok's search as a bare
// domain (2.1.353), WS2 each domain sent once (2.1.332). The whole runner's check of each: web-limits-1221.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";

const W = await import("../container/coder-webfetch.mjs");
const S = await import("../container/coder-websearch.mjs");

const page = (type, body) => async () => ({ status: 200, statusText: "OK", headers: { "content-type": type }, body: Buffer.from(body) });

test("WF1 a page whose content type is in capitals (TEXT/HTML) is made Markdown, as text/html is", async () => {
  for (const type of ["TEXT/HTML; charset=UTF-8", "Text/Html", "text/html"]) {
    const r = await W.fetchPage({ url: "https://caps.example/x" }, { request: page(type, "<html><body><h1>Caps</h1><script>bad()</script></body></html>") });
    assert.match(r.text, /^Caps\n====/m, type);
    assert.doesNotMatch(r.text, /<h1>|bad\(\)/, type);
  }
  const plain = await W.fetchPage({ url: "https://caps.example/y" }, { request: page("TEXT/PLAIN", "<h1>kept</h1>") });
  assert.equal(plain.text, "<h1>kept</h1>");
  assert.equal(W.isHtmlType("APPLICATION/XHTML+XML"), false);
  assert.equal(W.isHtmlType("TEXT/HTML"), true);
  assert.equal(W.isMarkdownType("Text/Markdown; charset=utf-8"), true);
  assert.equal(W.isMarkdownType(undefined), false);
});

test("WF2 an http:// address switched to HTTPS whose site refuses the connection says it was switched; https asked, a redirect or another error says nothing of it", async () => {
  const refuse = (code, message) => async () => { throw Object.assign(new Error(message), { code }); };
  await assert.rejects(W.fetchPage({ url: "http://nohttps.example/page.html" }, { request: refuse("ERR_PROXY_TUNNEL", W.PROXY_REFUSED) }), (e) => {
    assert.equal(e.message, "proxy refused the connection." + W.HTTPS_SWITCHED("http://nohttps.example/page.html", "https://nohttps.example/page.html"));
    assert.match(e.message, /switched http:\/\/nohttps\.example\/page\.html to HTTPS \(https:\/\/nohttps\.example\/page\.html\)/);
    assert.equal(e.code, "ERR_PROXY_TUNNEL");
    assert.equal(e.whole, true);
    return true;
  });
  await assert.rejects(W.fetchPage({ url: "http://nohttps.example/" }, { request: refuse("ECONNREFUSED", "connect ECONNREFUSED 10.0.0.9:443") }), /: connect ECONNREFUSED 10\.0\.0\.9:443\. WebFetch switched http:\/\/nohttps\.example\/ to HTTPS/);
  await assert.rejects(W.fetchPage({ url: "http://nohttps.example/" }, { request: refuse("ERR_SSL_WRONG_VERSION_NUMBER", "wrong version number") }), /switched http/);
  // Asked as https: no word of a switch.
  await assert.rejects(W.fetchPage({ url: "https://nohttps.example/" }, { request: refuse("ECONNREFUSED", "connect ECONNREFUSED 10.0.0.9:443") }), (e) => e.message === "connect ECONNREFUSED 10.0.0.9:443");
  // Not a refusal (the silence limit): its own words only.
  await assert.rejects(W.fetchPage({ url: "http://slow.example/" }, { request: refuse("ESILENCE", W.NO_DATA(2000)) }), (e) => e.message === W.NO_DATA(2000));
  // A redirect followed on the same host, then refused: not the first request, so nothing of the switch.
  let n = 0;
  const hop = async () => { if (n++ === 0) return { status: 301, statusText: "Moved", headers: { location: "/next" }, body: null }; throw Object.assign(new Error(W.PROXY_REFUSED), { code: "ERR_PROXY_TUNNEL" }); };
  await assert.rejects(W.fetchPage({ url: "http://hop.example/" }, { request: hop }), (e) => e.message === W.PROXY_REFUSED);
  assert.equal(W.connectionRefused({ code: "ECONNRESET" }), true);
  assert.equal(W.connectionRefused({ code: "ENOTFOUND" }), false);
});

test("WF3 the silence error is Claude Code's whole sentence", async () => {
  assert.equal(W.NO_DATA(30_000), "No data for 30s. The site or this network isn't answering.");
  assert.equal(W.NO_DATA(1500), "No data for 2s. The site or this network isn't answering.");
});

test("WS1 and WS2 web_search's domain lists reach Grok's search as bare domains, each once; Coder's own filter reads them the same", () => {
  assert.deepEqual(S.searchDomains(["https://docs.python.org/3/", "*.python.org"]), ["docs.python.org", "python.org"]);
  assert.deepEqual(S.searchDomains(["docs.python.org", "docs.python.org", "DOCS.python.org.", "https://docs.python.org/x"]), ["docs.python.org"]);
  assert.deepEqual(S.searchDomains(["http://user@x.com:8080/a?b#c", "www.example.com", "*.*.foo.org", "bücher.de"]), ["x.com", "example.com", "foo.org", "xn--bcher-kva.de"]);
  assert.deepEqual(S.searchDomains(["", "  ", "localhost", "exa mple.com", 5, null]), []);
  assert.deepEqual(S.searchDomains(undefined), []);
  const req = (args) => S.searchRequest({ model: "m", args: { query: "q", mode: "standard", ...args } }).webSearch;
  assert.deepEqual(req({ allowed_domains: ["https://docs.python.org/3/", "*.python.org"] }), { allowed_domains: ["docs.python.org", "python.org"] });
  assert.deepEqual(req({ allowed_domains: ["docs.python.org", "docs.python.org"] }), { allowed_domains: ["docs.python.org"] });
  assert.deepEqual(req({ blocked_domains: ["*.nodejs.org", "https://nodejs.org/en", "nodejs.org"] }), { excluded_domains: ["nodejs.org"] });
  assert.deepEqual(req({ allowed_domains: [] }), {});
  // Six given, five once each: within Grok's five, so sent.
  assert.deepEqual(req({ allowed_domains: ["a.com", "b.com", "c.com", "d.com", "e.com", "https://a.com/"] }), { allowed_domains: ["a.com", "b.com", "c.com", "d.com", "e.com"] });
  // Six different: kept by Coder's own filter, none sent.
  assert.deepEqual(req({ allowed_domains: ["a.com", "b.com", "c.com", "d.com", "e.com", "f.com"] }), {});
  // Gloopy's chats (Grok's limit of 5) count each domain once too.
  assert.ok(S.checkInput({ query: "qq", allowed_domains: ["a.com", "a.com", "b.com", "c.com", "d.com", "e.com"] }, { searchModes: false }).args);
  assert.match(S.checkInput({ query: "qq", allowed_domains: ["a.com", "b.com", "c.com", "d.com", "e.com", "f.com"] }, { searchModes: false }).error, /at most 5/);
  // Coder's own filter: a URL or *. entry still covers the host.
  assert.equal(S.hostCovered("docs.python.org", ["https://docs.python.org/3/"]), true);
  assert.equal(S.hostCovered("www.python.org", ["*.python.org"]), true);
});
