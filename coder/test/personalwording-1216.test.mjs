// A LOCAL CHAT'S PERSONAL INSTRUCTIONS SAY WHERE THEY ARE (2026-12-16): since nocloudmem-1216 a local chat's personal
// instructions and rules come from ~/.coder/CODER.md and ~/.coder/rules/ on the person's computer, not their account, but the
// context still told the AI they were "kept on their account, not in this repository". Now a local chat's say the file on
// this computer; a paused cloud chat's keep the cloud wording.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { personalInstructions, contextText, topNotes, personalWhere, PERSONAL_NAME } from "../container/server.mjs";

const SRV = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const OLD = "kept on their account";

test("a local chat's personal instructions and rules are named as files on this computer", async () => {
  const p = await personalInstructions("", "Use tabs.", { "api.md": "Log errors.", "ui.md": "---\npaths:\n  - \"src/**\"\n---\n\nSmall buttons." }, { home: "/home/me", local: true });
  const text = contextText(p.notes, null, "");
  assert.ok(text.includes("THE OWNER'S PERSONAL INSTRUCTIONS, for all their projects (in ~/.coder/CODER.md on this computer, not in this project)"), text);
  assert.ok(text.includes("THE OWNER'S PERSONAL RULE (Personal rule api.md), for all their projects (in ~/.coder/rules/api.md on this computer, not in this project)"), text);
  assert.ok(!text.includes(OLD), "the old account wording is gone for a local chat");
  assert.ok(!/their account/.test(text));
  assert.deepEqual(p.later.map((x) => [x.local, x.file]), [[true, "ui.md"]]);
  for (const w of ["Claude", "Anthropic", "grok-"]) assert.ok(!text.includes(w), w);
});

test("the wording survives the instructions being read again after a summary (topNotes)", async () => {
  const p = await personalInstructions("", "Use tabs.", { "api.md": "Log errors." }, { home: "/home/me", local: true });
  const again = await topNotes("/nonexistent", p.notes);
  const text = contextText(again, null, "");
  assert.ok(text.includes("~/.coder/CODER.md on this computer") && text.includes("~/.coder/rules/api.md on this computer"));
  assert.ok(!text.includes(OLD));
});

test("a paused cloud chat keeps its account wording", async () => {
  const p = await personalInstructions("", "Use tabs.", { "api.md": "Log errors." });
  const text = contextText(p.notes, null, "");
  assert.ok(text.includes("THE OWNER'S PERSONAL INSTRUCTIONS, for all their repositories (kept on their account, not in this repository)"));
  assert.ok(text.includes("THE OWNER'S PERSONAL RULE (Personal rule api.md), for all their repositories (kept on their account, not in this repository)"));
  assert.ok(!text.includes("on this computer"));
  assert.equal(personalWhere({ name: PERSONAL_NAME, personal: true }), "for all their repositories (kept on their account, not in this repository)");
});

test("the runner marks a local chat's personal instructions as local", () => {
  assert.ok(SRV.includes('home: LOCAL ? LOCAL.home : "", local: !!LOCAL })'));
});
