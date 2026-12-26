// A SETTINGS FILE THAT IS NOT VALID JSON is said in the chat, once: its rules and hooks do nothing until it is fixed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { chat, say } from "./hunt-9-kit.mjs";
const { brokenSettings } = await import("../container/server.mjs");
const said = (st) => st.events.filter((e) => e.type === "note" && /^Settings not used/.test(e.text)).map((e) => e.text);

test("H9-F1 a broken ~/.coder/settings.json is said once, and again never while it is the same", { timeout: 90000 }, async () => {
  const o = await chat({ files: { "~/.coder/settings.json": '{"permissions": {"deny": ["Bash(rm *)"]', ".coder/settings.json": "{}" }, model: async () => say("fin") });
  try {
    const first = said(await o.turn("hi"));
    assert.equal(first.length, 1);
    assert.match(first[0], /rules and hooks included, until the file is fixed: ~\/\.coder\/settings\.json \(not valid JSON: /);
    assert.deepEqual(said(await o.turn("again")), []);
  } finally { await o.end(); }
});
test("H9-F2 which files count: missing, empty and good ones don't; wrong JSON, a list and one too big do; never its contents", () => {
  const d = mkdtempSync(join(tmpdir(), "hunt9-")), put = (f, t) => writeFileSync(join(d, ".coder", f), t);
  try {
    assert.deepEqual(brokenSettings(d, ""), []);
    mkdirSync(join(d, ".coder"));
    put("settings.json", ""); put("settings.local.json", '{"env":{}}');
    assert.deepEqual(brokenSettings(d, ""), []);
    put("settings.json", "[1]"); put("settings.local.json", '{"env":{"K":"sekret" "b":1}}');
    const r = brokenSettings(d, "");
    assert.equal(r.length, 2);
    assert.match(r[0], /^\.coder\/settings\.json \(not an object of settings\)$/);
    assert.ok(!/sekret/.test(r[1]), r[1]);
    put("settings.json", " ".repeat(1_000_001));
    assert.match(brokenSettings(d, "")[0], /over 1,000,000 bytes/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
