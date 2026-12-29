// A CONNECTOR'S SIGN-IN COMES BACK TO THE APP (2026-12-26; links.js connectorBackOf, main.js signinBack, preload.js connectorBack): only what the page
// needs of the app's own link, and nothing else that looks like it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("../links.js"), read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("CB1 the link: its known parts only; anything else is nothing", () => {
  assert.deepEqual(L.connectorBackOf("gofarther://back?connector=finish&for=mates&code=c%2B1&state=s1&iss=https%3A%2F%2Fa.example.com&evil=1"), { connector: "finish", for: "mates", code: "c+1", state: "s1", iss: "https://a.example.com" });
  assert.deepEqual(L.connectorBackOf("gofarther://back/?connector=failed&for=x"), { connector: "failed" });
  for (const u of ["", null, "gofarther://back", "gofarther://back?connector=finish", "gofarther://back?connector=finish&code=a", "gofarther://back?connector=connected&for=mates", "gofarther://back?github=finish&code=a&state=b", "gofarther://signin?connector=failed", "https://gofarther.dev/?connector=failed", "xgofarther://back?connector=failed", "gofarther://back?connector=finish&state=s&code=" + "a".repeat(9000)]) assert.equal(L.connectorBackOf(u), null, String(u));
  assert.equal(L.signinIdOf("gofarther://back?connector=failed"), L.signinIdOf("gofarther://back"), "it signs nobody in");
});
test("CB2 the app hands it to its own page only: by the page's channel, or in the address of the app's page again when a sign-in page is in the window", () => {
  const m = read("main.js"), f = m.slice(m.indexOf("function signinBack("), m.indexOf("const id = signinIdOf(raw);")), run = (url) => { const did = []; const win = { isDestroyed: () => false, webContents: { getURL: () => url, loadURL: (u) => did.push(["load", u]) } }; new Function("connectorBackOf", "win", "coderOpen", "isAppRoute", "sendPage", "HOME", f + "}; signinBack('gofarther://back?connector=finish&for=mates&code=a&state=b');")(L.connectorBackOf, win, () => did.push(["show"]), L.isAppRoute, (c, v) => did.push([c, v]), L.HOME); return did; };
  assert.deepEqual(run(L.HOME + "gloopy/plugins/connectors"), [["show"], ["connector:back", { connector: "finish", for: "mates", code: "a", state: "b" }]]);
  for (const u of ["https://github.com/login", L.HOME + "api/coder/connectors/callback?code=a"]) assert.deepEqual(run(u), [["show"], ["load", L.HOME + "?connector=finish&for=mates&code=a&state=b"]], u);
  assert.match(m, /for \(const ev of \["will-navigate", "will-redirect"\]\) w\.webContents\.on\(ev, \(e, url, _inPlace, isMain\) => \{ if \(isMain !== false && connectorBackOf\(url\)\) \{ e\.preventDefault\(\); signinBack\(url\); \} \}\);/); assert.equal(L.isSafeOutside("gofarther://back?connector=failed"), false, "never opened outside as well");
});
test("CB3 the bridge gives the page a copy, and only a function hears it", () => { const p = read("preload.js"), line = /connectorBack: (\(fn\) => \{.*\}),\n/.exec(p)[1]; let on = null; const f = new Function("ipcRenderer", "return " + line)({ on: (c, g) => { assert.equal(c, "connector:back"); on = g; } }); f("x"); assert.equal(on, null); const got = []; f((q) => got.push(q)); const sent = { connector: "failed" }; on({}, sent); on({}, null); assert.deepEqual(got, [{ connector: "failed" }, {}]); assert.notEqual(got[0], sent); });
