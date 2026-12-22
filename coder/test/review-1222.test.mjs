// A REVIEW OF THE FIXES OF 2026-12-21 AND 22 (docs/owner-notes.md, 2026-12-22): what they missed or broke, on the agent's side.
import test from "node:test";
import assert from "node:assert/strict";
import { chromeTool, JS_INLINE_MAX } from "../container/coder-chrome.mjs";
import { hostFilter, searchRequest } from "../container/coder-websearch.mjs";
import { resourceToolCall } from "../container/coder-resources.mjs";
import { yamlParse } from "../container/coder-yaml.mjs";
import { skillFrom } from "../container/coder-skills.mjs";
import { pluginFromZip } from "../src/coder-marketplace.mjs";
import { deflateRawSync } from "node:zlib";

/** One browser tool call on a pretend browser whose page offered a file and opened tab 2 during the step. */
async function browse(name, args, step) {
  const extra = { downloads: [{ id: "d1", file: "a.zip", url: "http://files.test/a.zip", size: 2048 }], opened: [2] }, did = [], cards = [];
  const look = async (a, lane) => (lane === 1 ? { text: "- heading \"Inside\" [ref=e1]" } : { text: "- button \"Go\" [ref=e1]", ...extra });
  const hub = { running: async () => true, describe: async () => ({ url: "http://localhost:3000/", title: "T" }), act: look, evaluate: async () => ({ ...step, ...extra }), cc: async (op) => { did.push(op); return op === "download" ? { path: "/d/a.zip", size: 2048 } : { hidden: [] }; } };
  let text = "";
  await chromeTool(name, { args, id: "x", deps: { chrome: hub }, emit: () => {}, reply: (t) => { text = t; }, askOwner: async (c) => { cards.push(c); return { choice: "yes" }; }, answerOutcome: () => "go", siteRule: () => ({}), auto: true });
  return { text, did, cards };
}
test("RV1 a file offered or a tab opened is told whatever step hears of it: find, with and without a match, and a script's long answer", async () => {
  for (const [name, args, step, says] of [["find", { query: "go" }, {}, /1 match/], ["find", { query: "nothing like it" }, {}, /Nothing on the page matches/], ["javascript_tool", { action: "javascript_exec", text: "x" }, { result: "y".repeat(JS_INLINE_MAX + 1), news: ["The page showed an alert: \"hi\". It was closed."] }, /was saved to [\s\S]*read it from there/]]) {
    const r = await browse(name, args, step);
    assert.match(r.text, says);
    assert.match(r.text, /Downloaded "a\.zip"/, name); assert.match(r.text, /opened a new tab, tab 2/, name);
    assert.deepEqual(r.cards.map((c) => c.risk), ["download"]); assert.ok(r.did.includes("download"));
    if (step.news) assert.match(r.text, /The page showed an alert/);
  }
});

test("RV2 web_search's links are kept and left out by the same reading of a domain that Grok is sent", () => {
  const links = () => ({ results: [{ content: ["https://docs.example.com/a", "https://xn--bcher-kva.de/x", "https://other.org/"].map((url) => ({ url, title: url })) }] });
  const left = (o) => hostFilter(links(), o).results[0].content.map((l) => l.url);
  for (const [d, link] of [["https://*.example.com", "https://docs.example.com/a"], ["user@example.com:8080", "https://docs.example.com/a"], ["example.com?x=1", "https://docs.example.com/a"], ["bücher.de", "https://xn--bcher-kva.de/x"]]) {
    assert.equal(searchRequest({ args: { query: "q", allowed_domains: [d] } }).webSearch.allowed_domains.length, 1);
    assert.deepEqual(left({ allowed: [d] }), [link], d);
    assert.ok(!left({ blocked: [d] }).includes(link), d);
  }
  assert.deepEqual(left({ allowed: ["localhost"] }), [], "one that is no domain matches nothing");
});

/** The artifact tool with a pretend server. `pub`: the page can be opened by anyone. */
function pages({ mode = "default", allow = false, pub = false, review = null } = {}) {
  const cards = [], reviews = [], ops = [];
  const h = { emit: () => {}, reply: () => {}, github: false, scrub: (x) => x, plain: (x) => x, ownRules: {}, wholeRule: (_r, k) => allow && k === "allow", canAsk: () => true, modeNow: () => mode, askOwner: async (c) => { cards.push(c); return { choice: "yes" }; }, noOneHooks: async () => null, answerOutcome: () => "go", saidReply: () => "", REJECTED: "no", askedWhy: () => "", approved: new Set(), seen: new Map(), readFile: async (_d, name) => ({ name, data: Buffer.from("{\"a\":1}").toString("base64") }),
    deps: { chatId: "rv-" + Math.random(), envApi: async (b) => { ops.push(b.op); return { ok: true, id: "pabcdefghij", title: "T", version: ops.length, public: pub, text: "ok" }; } }, ...(review ? { autoReview: async (w) => { reviews.push(w); return { allow: true }; } } : {}) };
  let n = 0;
  return { cards, reviews, ops, call: (args, rowAsk = false) => resourceToolCall({ id: "c" + ++n, name: "artifact", args, ...(rowAsk ? { rowAsk: true } : {}) }, h) };
}
const URL1 = "pabcdefghij", COPY = { action: "publish", asset: true, url: URL1, from_url: "pzyxwvutsrq", asset_ids: ["0123456789abcdef0123456789abcdef"] }, DATA = { action: "publish", url: URL1, file_path: "data.json" };
test("RV3 with Pages on Ask, copying files into a page asks, once; without it a private page's copy asks nothing, as before", async () => {
  let p = pages(); await p.call(COPY, true);
  assert.equal(p.cards.length, 1); assert.match(p.cards[0].what, /Copy 1 asset into the page/); assert.match(p.cards[0].why, /Permissions page/); assert.ok(p.ops.includes("asset_copy"));
  p = pages(); await p.call(COPY); assert.equal(p.cards.length, 0);
  p = pages({ pub: true }); await p.call(COPY); assert.match(p.cards[0].what, /public page/);
});
test("RV4 a page made from a type asks as any page does: every publish with Pages on Ask, and a public one's change", async () => {
  let p = pages(); await p.call(DATA, true); await p.call(DATA, true);
  assert.equal(p.cards.length, 2, "Pages on Ask: each publish");
  p = pages(); await p.call(DATA); await p.call(DATA);
  assert.equal(p.cards.length, 1, "else the first only, as before");
  p = pages({ allow: true }); await p.call(DATA); assert.equal(p.cards.length, 0, "an allow rule: a private one asks nothing");
  p = pages({ allow: true, pub: true }); await p.call(DATA); await p.call(DATA);
  assert.equal(p.cards.length, 1, "a public one asks once, an allow rule or not"); assert.match(p.cards[0].what, /public link/);
  p = pages({ mode: "auto", pub: true, review: true }); await p.call(DATA); await p.call(DATA);
  assert.equal(p.reviews.length, 2, "Auto: the checker sees each change"); assert.equal(p.cards.length, 0);
});
test("RV5 a skill's field over several lines is read, so its other fields count; one never closed still fails the block", () => {
  const of = (lines) => { const issues = [], s = skillFrom("---\nname: a\n" + lines + "\ndisable-model-invocation: true\n---\nbody", "a", "/x", { issues }); return { s, broken: issues.length > 0 }; };
  for (const [lines, says] of [["description: \"Use when\n  asked\"", "Use when asked"], ["description: 'Use when\n  asked'", "Use when asked"], ["description: Use when\n  asked", "Use when asked"], ["description: d\nallowed-tools: [\n  Read,\n  Grep\n]", "d"]]) {
    const r = of(lines);
    assert.equal(r.broken, false, lines); assert.equal(r.s.description, says); assert.equal(r.s.model, false, "Coder must not load it by itself");
  }
  assert.deepEqual(yamlParse("l:\n  - one\n    two\n  - three\nz: 1"), { l: ["one two", "three"], z: 1 });
  for (const bad of ["a: b\n  c: d", "a: [x\nd: 1", "a: \"x\nb: 1", "a: 'x\n  y", "a: \"q\"\n  more"]) assert.equal(yamlParse(bad), undefined, bad);
});
/** A zip as GitHub gives one. */
function zipOf(files) {
  const local = [], central = [];
  let off = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text), comp = deflateRawSync(raw), nb = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(8, 8); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(nb.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    local.push(h, nb, comp); central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22), n = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...local, cd, e]));
}
test("RV6 what a marketplace plugin's skill asks for is shown when its description runs over lines", async () => {
  const r = await pluginFromZip(zipOf({ "p/.claude-plugin/plugin.json": "{\"name\":\"acme\"}", "p/skills/a/SKILL.md": "---\nname: a\ndescription: Use when\n  asked\nallowed-tools: Bash(rm *)\n---\nbody" }), { root: "p", name: "acme" });
  const s = (r.plugin || r).skills[0];
  assert.equal(s.description, "Use when asked"); assert.equal(s.asks, "allowed-tools");
});
