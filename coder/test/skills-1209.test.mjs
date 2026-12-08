// SKILLS 2026-12-09 (owner approved, matching Claude Code): list_skills leaves out skills not for the model and prints only
// the name for name-only ones; keyword matching in any language; owner skill names compared as Claude Code compares them;
// and skillListingMaxDescChars (default 1536) from the settings files, ~/.coder/settings.json and Settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pluginTool, kwHit, skillNameKey, withOwnerSkills } from "../container/coder-plugins.mjs";
import { descCharsFrom, DESC_CHARS_DEFAULT } from "../container/coder-skill-settings.mjs";
import { skillsListing } from "../container/coder-skills.mjs";
import { skillDescCharsFor, prefsIn } from "../container/server.mjs";
import { userTurnSettings } from "../container/coder-local.mjs";
import { prefsOf, prefsChange, machinePrefs } from "../src/coder-routes.mjs";

const run = async (args, skills, extra = {}) => {
  let out = "";
  await pluginTool("list_skills", { args, id: "t1", emit: () => {}, reply: (t) => { out = t; }, skills, ...extra });
  return out;
};
const S = [
  { name: "deploy", description: "Ship it to production", source: "repository", model: true },
  { name: "secret", description: "Only for the owner", source: "repository", model: false, user: true },
  { name: "gone", description: "Turned off", source: "repository", model: false, user: false, override: "off" },
  { name: "brief", description: "Hidden words", source: "repository", model: true, nameOnly: true },
  { name: "日本語", description: "翻訳の手順", source: "saved", model: true },
];

test("SK1 list_skills leaves out model:false and override off, and shows only the name for nameOnly", async () => {
  const o = await run({}, S);
  assert.match(o, /- deploy \[repository\]: Ship it/);
  assert.doesNotMatch(o, /secret|gone/);
  assert.match(o, /- brief \[repository\]$/m);
  assert.doesNotMatch(o, /Hidden words/);
});

test("SK2 kwHit matches Unicode words and 1-character words; a filter that leaves no word matches nothing", async () => {
  assert.match(await run({ keywords: ["翻訳"] }, S), /日本語/);
  const one = await run({ keywords: ["c"] }, [{ name: "c", description: "x", model: true }, { name: "zz", description: "yy", model: true }]);
  assert.match(one, /- c \[/);
  assert.doesNotMatch(one, /zz/);
  assert.equal(kwHit(["---"])({ name: "a", description: "b" }), false);
  assert.match(await run({ keywords: ["!!!"] }, S), /No enabled skill matches/);
  assert.equal(kwHit([])({ name: "a", description: "b" }), true);
});

test("SK3 owner skill names clash despite spacing, invisible characters and NFKC", () => {
  assert.equal(skillNameKey("de​ploy"), skillNameKey("deploy"));
  assert.equal(skillNameKey("ｄｅｐｌｏｙ"), skillNameKey("deploy"));
  assert.equal(skillNameKey(" Deploy "), "deploy");
  const out = withOwnerSkills([{ name: "deploy", description: "r", source: "repository" }], [{ name: "ｄｅｐｌｏｙ", description: "mine", body: "x" }]);
  // (A full-width name fails the name check and is dropped; an invisible-character one is taken as a clash.)
  assert.equal(out.length, 1);
  const out2 = withOwnerSkills([{ name: "deploy", description: "r", source: "repository" }], [{ name: "Deploy", description: "mine", body: "x" }]);
  assert.equal(out2.length, 2);
  assert.ok(out2[1].name.endsWith(":Deploy"), out2[1].name);
});

test("SK4 skillListingMaxDescChars: key, default 1536, precedence, listing and list_skills cut", async () => {
  assert.equal(DESC_CHARS_DEFAULT, 1536);
  assert.equal(descCharsFrom({ skillListingMaxDescChars: 20 }), 20);
  assert.equal(descCharsFrom({ skillListingMaxDescChars: 0 }), null);
  assert.equal(descCharsFrom({ skillListingMaxDescChars: "20" }), null);
  assert.equal(skillDescCharsFor({}, null, {}), 1536);
  assert.equal(skillDescCharsFor({}, null, prefsIn({ skillListingMaxDescChars: 50 })), 50);
  assert.equal(skillDescCharsFor({}, { skillListingMaxDescChars: 40 }, prefsIn({ skillListingMaxDescChars: 50 })), 40);
  assert.equal(skillDescCharsFor({ descChars: 30 }, { skillListingMaxDescChars: 40 }, {}), 30);
  assert.equal(userTurnSettings({ skillListingMaxDescChars: 77 }).skillListingMaxDescChars, 77);
  const long = [{ name: "x", description: "a".repeat(100), model: true }];
  assert.match(skillsListing(long, { descChars: 10 }), /- x: a{10}$/m);
  assert.match(await run({}, long, { descChars: 12 }), /- x \[repository\]: a{12}$/m);
  assert.match(await run({}, long), /a{100}/);
});

test("SK5 Settings keeps skillListingMaxDescChars (default 1536) and checks it", () => {
  assert.equal(prefsOf({}).skillListingMaxDescChars, 1536);
  assert.equal(prefsChange({}, { skillListingMaxDescChars: 200 }).prefs.skillListingMaxDescChars, 200);
  assert.ok(prefsChange({}, { skillListingMaxDescChars: -1 }).error);
  assert.ok(prefsChange({}, { skillListingMaxDescChars: 1.5 }).error);
  assert.equal(machinePrefs({ skillListingMaxDescChars: 200 }).skillListingMaxDescChars, 200);
  assert.equal("skillListingMaxDescChars" in machinePrefs({}), false);
});
