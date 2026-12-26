// Bug hunt, area 10: this computer's environments at every limit the form has: at the most it is kept whole, one over is said and changes nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { makeEnvs, varsProblem, parseVars, cleanNetwork } = require("../envs.js"), { makeFolders } = require("../folders.js");

const box = (f) => { const home = realpathSync.native(mkdtempSync(join(tmpdir(), "h10e-"))); try { const folders = makeFolders({ file: join(home, "f.json"), home: join(home, "me") }); const dirs = Array.from({ length: 21 }, (_, i) => { const p = join(home, "p" + i); mkdirSync(p); folders.add(p); folders.trust(p); return p; }); f(makeEnvs({ file: join(home, "e.json"), folders }), dirs); } finally { rmSync(home, { recursive: true, force: true }); } };

test("environments on this computer: 50 of them, 20 folders each, a name, a folder that is trusted", () => box((envs, dirs) => {
  assert.throws(() => envs.save({ name: " ", folders: [dirs[0]] }), /name/); assert.throws(() => envs.save({ name: "a", folders: [] }), /folder/); assert.throws(() => envs.save({ name: "a", folders: ["/nowhere"] }), /trusted/);
  assert.throws(() => envs.save({ name: "a", folders: dirs }), /20 folders at most/);
  const a = envs.save({ name: "a", folders: dirs.slice(0, 20) }); assert.ok(a);
  for (let i = 1; i < 50; i++) envs.save({ name: "e" + i, folders: [dirs[0]] });
  assert.throws(() => envs.save({ name: "one more", folders: [dirs[0]] }), /too many environments/);
}));

test("its variables: 500 lines, 64,000 characters, a value of 32,000; one over names what is wrong and never the value", () => {
  const lines = (n) => Array.from({ length: n }, (_, i) => "K" + i + "=v").join("\n");
  assert.equal(varsProblem(lines(500)), ""); assert.equal(Object.keys(parseVars(lines(500)).vars).length, 500); assert.equal(varsProblem(lines(500) + "\n\n"), ""); assert.match(varsProblem(lines(501)), /500 lines at most/);
  assert.equal(varsProblem("K=" + "s".repeat(32_000)), ""); assert.equal(parseVars("K=" + "s".repeat(32_000)).vars.K.length, 32_000);
  const v = varsProblem("K=" + "s".repeat(32_001)); assert.match(v, /Line 1 .*32,000/); assert.doesNotMatch(v, /sss/);
  const big = "A=" + "s".repeat(31_997) + "\nB=" + "s".repeat(31_998); assert.equal(big.length, 64_000); assert.equal(varsProblem(big), ""); assert.match(varsProblem(big + "s"), /64,000/);
  for (const bad of ["novalue", "1A=x", "A-B=x", "=x", "export A=1", "N".repeat(201) + "=x"]) assert.match(varsProblem(bad), /^Line 1 /); assert.equal(varsProblem("N".repeat(200) + "=x\n# note\n\nE="), "");
});

test("its network: 200 sites, one over is said; no site, an address or a path is said", () => {
  const sites = (n) => Array.from({ length: n }, (_, i) => "s" + i + ".example.com");
  assert.equal(cleanNetwork({ mode: "limited", sites: sites(200) }).sites.length, 200); assert.throws(() => cleanNetwork({ mode: "limited", sites: sites(201) }), /more than 200 sites/);
  for (const [s, why] of [["", /at least one/], ["https://a.com", /leave out https/], ["a.com/x", /leave out the path/], ["a b", /not a site/], ["*.com", /not a site/], ["a".repeat(64) + ".com", /not a site/]]) assert.throws(() => cleanNetwork({ mode: "limited", sites: s }), why, s);
  assert.deepEqual(cleanNetwork({ mode: "none", sites: sites(3) }), { mode: "none", sites: [] }); assert.deepEqual(cleanNetwork(undefined), { mode: "full", sites: [] });
});
