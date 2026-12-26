// THE SETTINGS AT THE TOP OF A SKILL, AN AGENT OR A RULE, READ IN ONE PASS (2026-12-26; container/coder-yaml.mjs): long lines and many levels are
// answered quickly for everything that reads them, and ordinary files give what they gave. No network, no AI call.
import { test } from "node:test";
import assert from "node:assert/strict";
import { yamlParse, frontmatterOf, frontmatterHooks } from "../container/coder-yaml.mjs";
import { skillFrom } from "../container/coder-skills.mjs";
import { parseAgentFile } from "../container/coder-agents.mjs";
import { ruleParts } from "../container/server.mjs";
import { menuEntryOf } from "../src/coder-repo-skills.mjs";
import { skillFromText } from "../src/mate-skill-read.mjs";

const N = 400_000, many = (u, n = N) => u.repeat(Math.floor(n / u.length)), lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("\n");
const LONG = {
  "spaces in a value": "description: x" + many(" ") + "y", "spaces in a key": "a" + many(" ") + "b", "spaces after a quoted key": '"a"' + many(" ") + "b", notes: "description: x" + many(" #"),
  "a quote over many lines": 'description: "x' + many('\n  \\"'), "a single quote over many lines": "description: 'x" + many("\n  y"), "a list over many lines": "a: [x" + many("\n  y,"), "quotes in a list": "a: [x" + many("'a") + "]", "two quotes again and again": "'" + many("''"),
  "many blocks": lines(N / 8, () => "a: |\n  b"), "many blocks on dashes": many("\n", N / 4) + many("- a: |\n"),
  "many blocks on dashes, with words": many("- a: |\n    b\n\n"), "a list of lists over many lines": "a: [x" + many(",\n  [1, 2]") + "\n]", "lists left open again and again": many("a: [[b]\n]x: 1\n"),
  "a map with many keys": "a: {x: 1" + many(", y: [2]") + "}", "many maps on dashes": many("- {a: 1}\n"), "a map of maps, keys as they are, over many lines": "a: {x: 1" + many(",\n  y: {z: 2}") + "\n}", "many notes after |": many("a: | # n\n  b\n"), "many lines that start with {": many("- {a}: b\n"),
  "many blocks with no key": many("- |\n  b\n"), "a block of # lines": "a: |\n  b" + many("\n  # c") + many("\n# d"), "a map of maps over many lines": 'a: {"x": 1' + many(',\n  "y": {"z": 2}') + "\n}",
};
test("a long line, or very many, is read in a moment, by each reader", { timeout: 60_000 }, async (t) => {
  for (const [name, x] of Object.entries(LONG)) await t.test(name, () => {
    const file = "---\nname: x\n" + x + "\n---\nhi";
    for (const read of [frontmatterOf, frontmatterHooks, (f) => skillFrom(f, "x", "/d"), (f) => parseAgentFile(f, "x.md"), ruleParts, (f) => menuEntryOf(f, { name: "x" }), (f) => skillFromText(f, true)]) { const at = performance.now(); read(file); assert.ok(performance.now() - at < 2500, read.name + " took " + Math.round(performance.now() - at) + " ms"); }
  });
});
test("many levels: up to a hundred in lines and 32 in a list; more doesn't parse, and never fails in another way", () => {
  const nest = (k) => lines(k, (i) => " ".repeat(i) + "a:"), dash = (k) => lines(k, (i) => " ".repeat(2 * i) + "- a:"), list = (k, v = "x") => "a: " + "[".repeat(k) + v + "]".repeat(k);
  assert.ok(yamlParse(nest(100))); assert.equal(yamlParse(nest(101)), undefined); assert.ok(yamlParse(dash(50))); assert.equal(yamlParse(dash(51)), undefined);
  for (const v of ["x", "1"]) { assert.ok(yamlParse(list(32, v)), v); assert.equal(yamlParse(list(33, v)), undefined, v); }
  for (const x of [nest(3000), dash(1500), list(200_000), list(200_000, "1"), "a: " + "[".repeat(200_000)]) { assert.equal(yamlParse(x), undefined); assert.equal(frontmatterOf("---\n" + x + "\n---\n"), null); }
  assert.match(parseAgentFile("---\nname: a\ndescription: b\n" + nest(3000) + "\n---\nhi").skip, /doesn't parse/); const issues = []; skillFrom("---\n" + nest(3000) + "\n---\nhi", "x", "/d", { issues }); assert.equal(issues[0].kind, "broken");
  // (Side by side is not inside: a long file of small lists is as it was.)
  assert.equal(yamlParse(lines(500, (i) => "k" + i + ":\n  - [a, [b]]\n  - c: d")).k499[1].c, "d"); assert.equal(yamlParse("a: [" + many("[x], ", 5000) + "]").a.length, 1000);
});
test("ordinary files, and odd ones, give what they gave", () => {
  for (const [x, want] of [
    ["name: x\ndescription: Does: this # a note\nn: 3\non: true\nnone: ~", { name: "x", description: "Does: this", n: 3, on: true, none: null }], ["a: b # n", { a: "b" }], ["a: b#c", { a: "b#c" }], ["a: x #1 #2", { a: "x" }], ["a : b\n'k': v\n\"q\\\"r\" : 1", { a: "b", k: "v", 'q"r': 1 }], ["'it''s': y", { "it's": "y" }], ["'a'' : x", undefined], ["a:b: c", undefined], ["-x: y", { "-x": "y" }],
    ["a: \"one\n  two\\\" three\"\nb: c", { a: 'one two" three', b: "c" }], ["a: 'one\n  it''s'", { a: "one it's" }], ["a: \"open\n  b", undefined], ["a: [x, 'y, z',\n  \"w\", # note\n  [1, 2]]\nb: 1", { a: ["x", "y, z", "w", [1, 2]], b: 1 }], ["a: {\"x\": 1}", { a: { x: 1 } }], ["a: [x", undefined], ["a: one\n  two\n  three", { a: "one two three" }],
    ["a: |\n  one\n\n    two\nb: >-\n  x\n  y", { a: "one\n\n  two", b: "x y" }], ["hooks:\n  Stop:\n    - matcher: x\n      hooks:\n        - type: command\n          command: |\n            a\n            b", { hooks: { Stop: [{ matcher: "x", hooks: [{ type: "command", command: "a\nb" }] }] } }], ["a:\n- b\n- c: d\n  e: f", { a: ["b", { c: "d", e: "f" }] }], ["\ta: b", undefined], ["", null], ["# only", null], ["a: [it's, b]", { a: ["it's", "b"] }], ["a: b\u2028c", undefined], ["a: b\u00a0# n", { a: "b" }],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
});
test("a block of text opened on a dash's own line is read", () => {
  for (const [x, want] of [
    ["- command: |\n    one\n      two\n\n    three\n  timeout: 5\n- command: >-\n    x\n    y\n- z", [{ command: "one\n  two\n\nthree", timeout: 5 }, { command: "x y" }, "z"]],
    ["\n# a note\na:\n- b: |\n    c\n- d: |-\n    e\nf: g", { a: [{ b: "c" }, { d: "e" }], f: "g" }], ["- a: |\n  b: 1", [{ a: "", b: 1 }]], ["- a: |", [{ a: "" }]], ["- a: |\n  words", undefined],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  assert.deepEqual(frontmatterHooks("---\nname: x\nhooks:\n  Stop:\n    - hooks:\n        - command: |\n            a\n            b\n          type: command\n---\nhi"), { Stop: [{ hooks: [{ command: "a\nb", type: "command" }] }] });
});
test("a list over several lines that holds another one ends at its own ]", () => {
  for (const [x, want] of [
    ["a: [x,\n  [1, 2]\n]\nb: 1", { a: ["x", [1, 2]], b: 1 }], ["a: [x,\n  [1, 2], # a note ]\n  y]", { a: ["x", [1, 2], "y"] }], ["a: [[[1],\n  2],\n  3\n]", { a: [[[1], 2], 3] }], ["a:\n  - [x,\n     [1]\n  ]\n  - z", { a: [["x", [1]], "z"] }], ["- [x, [y]\n]", [["x", ["y"]]]],
    ["a: [{\"b\": [1]},\n  2]", { a: [{ b: [1] }, 2] }], ["a: [\"x]\",\n  'it''s ]',\n  b]", { a: ["x]", "it's ]", "b"] }],
    // (As before: one that never ends, or has something after its end; and one line alone is read as it was.)
    ["a: [[1],\n  [2]", undefined], ["a: [x, [1]\n  ] y", undefined], ["a: [x, {y]\n}", undefined], ["a: [[b]\nc: 1", { a: ["[b"], c: 1 }], ["a: [b] c]", { a: ["b] c"] }],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  assert.equal(yamlParse("a: " + "[".repeat(33) + "x\n" + "]".repeat(33)), undefined); assert.ok(yamlParse("a: " + "[".repeat(32) + "x\n" + "]".repeat(32)));
});
test("in a block of text a line that starts with # is text; one further out is a note", () => {
  for (const [x, want] of [
    ["a: |\n  #!/bin/sh\n  # say it\n  echo hi # there\nb: 1", { a: "#!/bin/sh\n# say it\necho hi # there", b: 1 }], ["- a: |\n    #!x\n    y\n  # a note\n  b: 1", [{ a: "#!x\ny", b: 1 }]], ["a: |\n  # only\nb: 1", { a: "# only", b: 1 }], ["a: |\n  # c\n    y", { a: "# c\n  y" }],
    ["a: |\n  x\n  # end\n\n# out\nb: 1", { a: "x\n# end", b: 1 }], ["a: |\n  x\n# c\n  # d\nb: 1", { a: "x", b: 1 }], ["a: |\n   x\n # half\nb: 1", { a: "x", b: 1 }], ["a: >\n  x\n  # y\n  z", { a: "x # y z" }], ["# a\na: b\n  # c\nd: e # f", { a: "b", d: "e" }],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  assert.equal(frontmatterHooks("---\nhooks:\n  Stop:\n    - hooks:\n        - type: command\n          command: |\n            #!/usr/bin/env python3\n            print(1)\n---\nhi").Stop[0].hooks[0].command, "#!/usr/bin/env python3\nprint(1)");
});
test("a block of text that is a list's item, with no key", () => {
  for (const [x, want] of [["a:\n  - |\n    one\n    b: two\n  - >-\n    x\n    y\n  - z\nc: 1", { a: ["one\nb: two", "x y", "z"], c: 1 }], ["- |\n  #!s\n  q\n- |\n- x", ["#!s\nq", "", "x"]], ["- | x", ["| x"]], ["- a|b", ["a|b"]]]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
});
test("a map in { } over several lines may hold others, and lists", () => {
  for (const [x, want] of [
    ['a: {"x": {"q": 1},\n  "y": [1, {"z": 2}]\n}\nb: 1', { a: { x: { q: 1 }, y: [1, { z: 2 }] }, b: 1 }], ['a: {"x": "}", # }\n  "y": 1}', { a: { x: "}", y: 1 } }],
    ['a: {"x": {"y": 1},\n  "z": 2', undefined], ['a: {"x": {"y": 1}\n  } z', undefined], ['a: {"x": {"y": 1}\nb: 1', { a: '{"x": {"y": 1}', b: 1 }], ["a: {b: {c: 1}, d: 2}", { a: { b: { c: 1 }, d: 2 } }],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
});
test("a map or a list on a dash's own line, or on the line after its key, is one", () => {
  for (const [x, want] of [
    ['- {"a": 1}', [{ a: 1 }]], ['- [{"a": 1}]', [[{ a: 1 }]]], ['a:\n  - {"a": 1} # n\n  - {b: 2,\n     "c": 3}\n  - z', { a: [{ a: 1 }, { b: 2, c: 3 }, "z"] }], ['a:\n  {"Stop": []}\nb: 1', { a: { Stop: [] }, b: 1 }], ["a:\n  [x,\n   y]\nb: 1", { a: ["x", "y"], b: 1 }], ["{name: x, description: y}", { name: "x", description: "y" }],
    // (A key that begins with a bracket is still a key, and one that never ends doesn't parse.)
    ["- [x]: y", [{ "[x]": "y" }]], ["- {a}: b", [{ "{a}": "b" }]], ["- {{name}}: x", [{ "{{name}}": "x" }]], ["- {a: 1", undefined], ["- [a", undefined],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  const hook = { Stop: [{ hooks: [{ type: "command", command: "echo {a}, b" }] }] };
  for (const x of ['hooks:\n  Stop:\n    - {"hooks": [{"type": "command", "command": "echo {a}, b"}]}', 'hooks:\n  Stop:\n    - hooks:\n        - {type: command, command: "echo {a}, b"}', 'hooks: {Stop: [{hooks: [{type: command, command: "echo {a}, b"}]}]}']) assert.deepEqual(frontmatterHooks("---\nname: x\n" + x + "\n---\nhi"), hook, x);
});
test("a map in { } with keys as people write them; what is no key: value is text", () => {
  for (const [x, want] of [
    ["a: {b: 1}", { a: { b: 1 } }], ["a: {b: \"x, y\", 'e f': [1, {g: h}], i: {}, j: , \"k\":true} # n", { a: { b: "x, y", "e f": [1, { g: "h" }], i: {}, j: null, k: true } }], ["a: {b: http://x/y, }", { a: { b: "http://x/y" } }], ['a: {b: "}"}', { a: { b: "}" } }], ["a: [{b: \"x]\"}, ['],', c]]", { a: [{ b: "x]" }, ["],", "c"]] }], ["a: {\n  b: 1\n}\nc: 2", { a: { b: 1 }, c: 2 }],
    ...["{file}", "{{name}}", "{file}, {b: 1}", "{b:1}", "{{x}: 1}", "{a, b: 1}", "{b: {c: 1}"].map((t) => ["a: " + t, { a: t }]),
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  const own = yamlParse("a: {__proto__: {x: 1}}\n__proto__:\n  y: 1"); assert.equal(own.y, undefined); assert.equal(own.a.x, undefined); assert.ok(Object.hasOwn(own, "__proto__") && Object.hasOwn(own.a, "__proto__"));
  const deep = (k) => "a: " + "{b: ".repeat(k) + "x" + "}".repeat(k); assert.ok(yamlParse(deep(32))); assert.equal(yamlParse(deep(33)), undefined);
});
test("a block of text opened with a note, or with how far in it is", () => {
  for (const [x, want] of [
    ["a: | # note\n  one\n  two\nb: >-   # n # m\n  x\n  y", { a: "one\ntwo", b: "x y" }], ["- | # n\n  t\n- a: |- # n\n    t\n  b: 1", ["t", { a: "t", b: 1 }]], ["a: |2\n    one\n   two\nb: 1", { a: "  one\n two", b: 1 }], ["a: |-2 # n\n    x\nb: |2+\n   y", { a: "  x", b: " y" }],
    ["a: | x", { a: "| x" }], ["a: |#x", { a: "|#x" }], ["a: |0", { a: "|0" }], ["a: |22", { a: "|22" }],
  ]) assert.deepEqual(yamlParse(x), want, JSON.stringify(x));
  assert.equal(skillFromText("---\nname: Trip\ndescription: | # when\n  When I travel,\n  or plan to\nmetadata: {author: me, v: 1}\n---\nGo.").when, "When I travel, or plan to");
});
