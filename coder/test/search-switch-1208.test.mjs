// Glob and Grep, AUTOMATIC since 2026-12-15 (the owner, with the Permissions page; Claude Code offers them on Windows and
// leaves them out on Mac and Linux, where a terminal command searches): there when the chat is on Windows, or when Bash is
// Never (Any other command on Never on the Permissions page, or a deny rule on Bash), so Coder can still search. No switch
// and no rows. From 2026-12-08 to 2026-12-15 this was the Tools page's Glob and Grep switch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SHOWN_TOOL_ROWS, cleanToolChoices, changeToolChoice, applyToolChoices, startingChoices, searchToolsOn, SEARCH_SWITCH } from "../container/coder-toolchoices.mjs";

test("SS1 no Glob or Grep rows and no switch: an old saved switch is dropped, a change to it is refused", () => {
  const ids = SHOWN_TOOL_ROWS.map((r) => r.id);
  assert.ok(!ids.includes("glob") && !ids.includes("grep"));
  assert.equal(SEARCH_SWITCH, "search");
  assert.ok(!("search" in cleanToolChoices({ search: "on", write: "ask" })));
  assert.match(changeToolChoice({}, "search", "on").error, /no switch/);
});

test("SS2 searchToolsOn: Windows, or Bash on Never", () => {
  assert.equal(searchToolsOn("win32"), true);
  assert.equal(searchToolsOn("darwin"), false);
  assert.equal(searchToolsOn("linux"), false);
  assert.equal(searchToolsOn("linux", true), true);
});

const names = async ({ rules, platform = "linux" }) => {
  const A = await import("../container/coder-agent.mjs");
  const ROOT = "/work/shop", seen = [];
  await A.runCoder({ send: async (req) => { seen.push(req); return { message: { role: "assistant", content: "done" }, usage: { in: 1, out: 1 } }; }, exec: async () => ({ code: 0, output: "" }), emit: () => {}, here: () => ROOT, root: ROOT, where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p) }, { text: "hi", mode: "acceptEdits", rules, local: { folder: ROOT, home: "/home/me", platform, os: platform, shell: "bash" } });
  return seen[0].tools.map((t) => t.function.name);
};
const R = (extra = {}, page = null) => applyToolChoices({ allow: [], ask: [], deny: [], ...extra }, page);

test("SS3 a chat: none on Mac/Linux, both on Windows; an old switch turned on does nothing", async () => {
  const has = (n) => n.includes("grep") && n.includes("glob");
  const none = (n) => !n.includes("grep") && !n.includes("glob");
  assert.ok(none(await names({ rules: R({}, startingChoices()) })), "Linux");
  assert.ok(none(await names({ rules: R({}, startingChoices()), platform: "darwin" })), "Mac");
  assert.ok(has(await names({ rules: R({}, startingChoices()), platform: "win32" })), "Windows");
  assert.ok(none(await names({ rules: R({}, { ...startingChoices(), search: "on" }) })), "the old switch is gone");
});

test("SS4 Bash on Never brings them back: Any other command on Never, or a deny rule on Bash; an allow rule naming them does not", async () => {
  const A = await import("../container/coder-agent.mjs");
  assert.equal(A.searchAllowed, undefined, "the allow-rule way is gone");
  const allowed = await names({ rules: R({ allow: ["Glob", "Grep"] }, startingChoices()) });
  assert.ok(!allowed.includes("glob") && !allowed.includes("grep"), allowed.join(","));
  const denied = await names({ rules: R({ deny: ["Bash"] }, startingChoices()) });
  assert.ok(denied.includes("glob") && denied.includes("grep"));
  const other = await names({ rules: R({}, { ...startingChoices(), "cmd:bash:other": "deny" }) });
  assert.ok(other.includes("glob") && other.includes("grep"), other.join(","));
});
