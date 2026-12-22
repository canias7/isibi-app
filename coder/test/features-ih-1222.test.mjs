// THE READERS OF THE PERSON'S OWN FILES, each value and limit (2026-12-22; docs/features/instructions-helpers.md). What the model
// ends up with is checked in features-ih-scenarios.mjs, the views in features-ih-page-1222.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, symlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import * as S from "../container/server.mjs";
import * as G from "../container/coder-agents.mjs";
import * as F from "../container/coder-ownfiles.mjs";
import * as O from "../container/coder-output-styles.mjs";
import { userInstructions } from "../container/coder-local.mjs";
import { yamlParse } from "../container/coder-yaml.mjs";

const put = (f, t) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t); };
const inDir = async (fn) => { const d = realpathSync(mkdtempSync(join(tmpdir(), "ih-"))); try { await fn(d); } finally { rmSync(d, { recursive: true, force: true }); } };
const le = (s) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(s, "utf16le")]), be = (s) => Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(s, "utf16le").swap16()]);
const agent = (fm, body = "Do.") => G.parseAgentFile("---\nname: a\ndescription: d\n" + fm + "\n---\n" + body, "a.md").def;

test("IH1 text in every way an editor saves it; what is no text is not taken for text", () => {
  for (const b of [Buffer.from("é ok"), Buffer.from("\ufeffé ok"), le("é ok"), be("é ok")]) assert.equal(F.plainTextOf(b), "é ok");
  assert.equal(F.plainTextOf(Buffer.alloc(0)), "");
  assert.equal(F.plainTextOf(Buffer.from([0x89, 0x50, 0, 1])), null);
  assert.equal(F.plainTextOf(Buffer.concat([be("ab"), Buffer.from([0])])), "ab"); // (Half a character at the end.)
});

test("IH2 a rule's paths: every way YAML writes a list; no paths, and a broken list, is a rule that always loads", () => {
  const g = (fm) => S.ruleParts("---\n" + fm + "\n---\nX").globs;
  assert.deepEqual(g("paths: src/**, lib/**"), ["src/**", "lib/**"]);
  assert.deepEqual(g('paths: ["src/*.{ts,tsx}", lib/**]'), ["src/*.{ts,tsx}", "lib/**"]);
  assert.deepEqual(g('paths: [\n  "src/*.{ts,tsx}", # code\n  "lib/#1/**",\n]'), ["src/*.{ts,tsx}", "lib/#1/**"]);
  assert.deepEqual(g("paths:\n  - a/**\n\n  # a note\n  - b/** # and one here"), ["a/**", "b/**"]);
  assert.deepEqual(g("paths: *.md"), ["*.md"], "a bare star is no YAML, and is taken as meant");
  for (const none of ["paths:", "paths: []", "title: x", "paths: [a/**"]) assert.deepEqual(g(none), [], none);
  assert.equal(g("paths:\n" + Array.from({ length: 1001 }, (_, i) => "  - p" + i).join("\n")).length, 1000);
  assert.deepEqual(S.ruleParts("no front matter"), { globs: [], body: "no front matter" });
  assert.deepEqual(yamlParse("a: ['x, y', \"z\"]"), { a: ["x, y", "z"] });
});

test("IH3 the person's own files: names with spaces and any alphabet, hidden ones never; 4 MB loads, one more is named; 1,000 rules", () => inDir((d) => {
  const R = join(d, ".coder", "rules");
  put(join(d, ".coder", "CODER.md"), "x".repeat(4 * 1024 * 1024));
  put(join(R, "мои правила.md"), "A"); put(join(R, ".hidden.md"), "B"); put(join(R, "pic.md"), Buffer.from([1, 0, 2]));
  let u = userInstructions(d);
  assert.equal(u.personal.length, 4 * 1024 * 1024); assert.deepEqual(Object.keys(u.rules), ["мои правила.md"]); assert.deepEqual(u.notText, ["pic.md"]);
  put(join(d, ".coder", "CODER.md"), "x".repeat(4 * 1024 * 1024 + 1));
  u = userInstructions(d); assert.equal(u.personal, ""); assert.deepEqual(u.tooBig, ["CODER.md"]);
  for (let i = 0; i < 1001; i++) put(join(R, "n" + i + ".md"), "r");
  assert.equal(Object.keys(userInstructions(d).rules).length, 1000);
}));

test("IH4 imports: four deep and no deeper; one outside a project waits for its trust, whatever leads there", () => inDir(async (d) => {
  const p = join(d, "p"); mkdirSync(join(p, ".git"), { recursive: true });
  put(join(p, "CODER.md"), "L0\n@1.md\n@../out.md\n@link.md\n"); for (let i = 1; i <= 5; i++) put(join(p, i + ".md"), "L" + i + "\n@" + (i + 1) + ".md\n");
  put(join(d, "out.md"), "OUTSIDE\n"); symlinkSync(join(d, "out.md"), join(p, "link.md"));
  const all = async (ok) => { const r = await S.repoInstructions(p, { outside: { ok, home: d } }); return { t: r.notes.map((n) => n.text).join("\n"), blocked: r.blocked }; };
  const no = await all(false), yes = await all(true);
  assert.match(no.t, /L4/); assert.ok(!no.t.includes("L5\n")); assert.ok(!no.t.includes("OUTSIDE")); assert.ok(no.blocked && String(no.blocked).includes("out.md"));
  assert.match(yes.t, /OUTSIDE/);
}));

test("IH5 a helper's fields: each value kept, each unknown one passed by, nothing cut", () => {
  assert.equal(agent('tools: "*"').tools, null); assert.equal(agent("tools: Read, *").tools, null); assert.deepEqual(agent("tools: []").tools, []); assert.equal(agent("tools:").tools, null);
  assert.equal(agent("maxTurns: 80").maxTurns, 80); for (const n of ["0", "-1", "x", "1.5"]) assert.ok(!(agent("maxTurns: " + n).maxTurns > 1), n);
  assert.equal(agent("permissionMode: yolo").permissionMode, ""); assert.equal(agent("memory: cloud").memory, ""); assert.equal(agent("isolation: vm").isolation, ""); assert.equal(agent("color: beige").color, "");
  assert.equal(agent("", "y".repeat(50_000)).prompt.length, 50_000);
  assert.match(G.resolveAgentTools("a", agent("tools: []")).error, /tools list is empty/);
  assert.match(G.resolveAgentTools("a", agent("tools: Read\ndisallowedTools: Read")).error, /take away every tool/);
  assert.ok(!G.resolveAgentTools("a", agent("tools: Read\ndisallowedTools: Read\nmemory: user")).error, "a memory brings its own");
});

test("IH6 which of two wins a name, and how many are read: nearest folder, added ones, then the person's; links followed; 1 MB each", () => inDir((d) => {
  const H = join(d, "home"), P = join(d, "home", "p"), A = join(d, "added"), t = (n, x) => "---\nname: " + n + "\ndescription: " + x + "\n---\nB";
  mkdirSync(join(P, ".git"), { recursive: true });
  put(join(P, "sub", ".coder", "agents", "x.md"), t("x", "sub")); put(join(P, ".coder", "agents", "x.md"), t("x", "top")); put(join(A, ".coder", "agents", "x.md"), t("x", "added")); put(join(H, ".coder", "agents", "x.md"), t("x", "home"));
  put(join(A, ".coder", "agents", "y.md"), t("y", "added")); put(join(H, ".coder", "agents", "y.md"), t("y", "home"));
  put(join(H, ".coder", "agents", "big.md"), "z".repeat(F.AGENT_FILE_MAX + 1)); symlinkSync(join(P, ".coder", "agents"), join(P, ".coder", "agents", "loop"));
  const read = (cwd) => G.customAgentsFrom(F.readAgentFiles({ cwd, home: H, added: [A] }));
  const at = (cwd, n) => read(cwd).defs.find((x) => x.name === n);
  assert.equal(at(join(P, "sub"), "x").description, "sub"); assert.equal(at(P, "x").description, "top"); assert.equal(at(P, "y").description, "added");
  assert.equal(at(P, "x").ownTrust, undefined); assert.equal(at(P, "y").ownTrust, true);
  assert.match(read(P).skipped.join(), /big\.md: it is over 1 MB/);
  for (let i = 0; i < 60; i++) put(join(P, ".coder", "agents", "m" + i + ".md"), t("m" + i, "many"));
  assert.ok(at(P, "m59"), "more than 50");
}));

test("IH7 what the model is told of the helpers, and who is not told; a helper that never asks; a safe folder for its memory", () => {
  const n = G.ownHelpersNote([agent("tools: Read"), { ...agent(""), name: "pl:x", plugin: "pl" }]);
  assert.match(n, /- a: d \(Tools: Read\)/); assert.ok(!n.includes("pl:x")); assert.equal(G.ownHelpersNote([]), "");
  for (const m of ["default", "plan"]) assert.equal(G.noAskOf(m, agent("permissionMode: dontAsk")), true, m);
  for (const m of ["auto", "acceptEdits", "bypassPermissions"]) assert.equal(G.noAskOf(m, agent("permissionMode: dontAsk")), false, m);
  assert.equal(G.noAskOf("default", { ...agent("permissionMode: dontAsk"), plugin: "p" }), false);
  const dir = (name) => G.agentMemoryDir({ name, memory: "user" }, { home: "/h" });
  assert.notEqual(dir("审查"), dir("ревью")); for (const bad of ["..", ".", "...", "../../x", "a/b"]) assert.match(dir(bad), /^\/h\/\.coder\/agent-memory\/(?!\.+$)[^/]+$/, bad);
});

test("IH8 output styles: UTF-16, over 64 KB and past the 100th are in the list", () => inDir((d) => {
  put(join(d, ".coder", "output-styles", "u.md"), le("---\nname: U16\n---\nX")); put(join(d, ".coder", "output-styles", "big.md"), "w ".repeat(50_000));
  for (let i = 0; i < 120; i++) put(join(d, ".coder", "output-styles", "s" + String(i).padStart(3, "0") + ".md"), "S");
  const l = O.readOutputStyles({ home: d }).map((x) => x.name);
  for (const n of ["U16", "big", "s119"]) assert.ok(l.includes(n), n);
}));
