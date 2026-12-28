// EVERY TOOL MATE HAS AGAINST EVERY CHOICE ON THE PERMISSIONS PAGE (2026-12-26), in the cloud (test/fixtures/mate-rows.mjs); the rest of the
// rows are in mate-tools-E2-1226, the ways round a row in mate-tools-E3-1226, and this computer in mate-tools-E4-1226.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOL_PERMISSIONS, PERMISSIONS, KIND_OF_TOOL, askedFor, toolPermission } from "../container/gloopy-permissions.mjs";
import { GLOOPY_TOOLS, NEW_GLOOPY_TOOL, SCREEN_TOOL, WEBHOOK_TOOL, GLOOPY_SKILL_TOOL, hereTools } from "../container/gloopy-agent.mjs";
import { PHONE_TOOLS } from "../container/gloopy-phonetools.mjs";
import { LINE_TOOL_NAMES } from "../container/gloopy-lines.mjs";
import { mediaTools } from "../container/gloopy-media.mjs";
import { WATCH_TOOL } from "../container/gloopy-watch.mjs";
import { SOCIAL_NAMES } from "../container/mate-social.mjs";
import { pageRowName } from "../container/mate-page.mjs";
import { coderTool } from "../container/gloopy-coder.mjs";
import { FIND_TOOL } from "../container/gloopy-buying.mjs";
import { ONE, ELSEWHERE, rows } from "./fixtures/mate-rows.mjs";

test("ME1 every tool a Mate can have has a row, every row's tool is one it can have, and every card says what for", () => {
  const all = [...GLOOPY_TOOLS, ...hereTools({ browser: true }), NEW_GLOOPY_TOOL, SCREEN_TOOL, WEBHOOK_TOOL, GLOOPY_SKILL_TOOL, FIND_TOOL, WATCH_TOOL, coderTool(), ...Object.values(PHONE_TOOLS), ...mediaTools({}).tools], names = new Set([...all.map((t) => t.function.name), ...LINE_TOOL_NAMES, ...SOCIAL_NAMES, "powershell"]);
  for (const n of names) assert.ok(KIND_OF_TOOL[n] || toolPermission(pageRowName(n)), n + " has no row");
  for (const t of TOOL_PERMISSIONS) for (const n of t.tools) assert.ok(names.has(n), t.key + " is for " + n + ", which no Mate has");
  for (const n of Object.keys(KIND_OF_TOOL)) assert.ok(names.has(n), n);
  assert.deepEqual([...PERMISSIONS, ...TOOL_PERMISSIONS].map((p) => p.key).filter((k) => !ONE[k] && !ELSEWHERE.includes(k)), [], "a new row needs a line here");
  for (const [n, a] of [["files", { action: "send", path: 5 }], ["helpers", { tasks: "x" }], ["ask_user", { questions: [null, { question: "Which?" }] }], ["watch", null], ["vault", { what: ["x"] }]]) assert.equal(typeof askedFor(n, a), "string");
});

test("ME2 in the cloud, every row at Always allow, Ask and Never: done with no card; a card that says what, whose No does nothing and whose Yes does it, once; not done and said so", () => rows(Object.keys(ONE).filter((k) => !k.startsWith("t_ph")).slice(0, 15)));
