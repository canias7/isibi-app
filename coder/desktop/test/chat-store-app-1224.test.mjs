// THIS COMPUTER'S CHATS IN THE REAL APP (2026-12-24; chat-store.js, main.js local:chats, preload.js, public/coder.js): the app's own
// main.js in a real Electron with a home of its own (fixtures/one-view-electron.js, the case "chats"). A chat is made and saved
// through the page's bridge; the app is started again with Coder's server away, and the chat is in the list and opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { LIVE, SLOW, WIN, madeUp, runApp, shots, skip } from "./fixtures/real-app.mjs";
import { jobsOf, suitesOf } from "./fixtures/test-buttons.mjs";

test("CA1 a chat saved in the app is in files only this person can read, and opens after a restart with Coder's server away", { skip, timeout: 200000 * SLOW }, () => {
  const m = madeUp("chat-app"), { home, ud } = m, folder = join(m.top, "shop"); mkdirSync(folder);
  const start = (more, label) => {
    const o = runApp({ main: "one-view-electron.js", mark: "ONE-RESULT", home, ud, label, args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"], env: { GOFARTHER_ONE_VIEW: "0", DESK_APP_CASE: "chats", CHATS_FOLDER: folder, ...(LIVE ? { ONE_VIEW_SLOW: String(SLOW) } : {}), ...more } });
    assert.equal(o.error, undefined, o.error + " " + (o.at || "")); return o;
  };
  try {
    const one = start({ CHATS_FIRST: "1" }, "CA1");
    assert.deepEqual([one.empty.chats, one.made.ok, one.saved.ok], [[], true, true], JSON.stringify([one.empty, one.made, one.saved]));
    assert.ok(one.bad.every((r) => r.ok !== true), JSON.stringify(one.bad)); assert.match(one.text, /Count the ZEBRA files/);
    const root = join(home, ".coder", "projects"), dir = join(root, readdirSync(root).find((d) => readdirSync(join(root, d)).includes("local-abcd1234.chat.json")));
    if (!WIN) for (const f of [".chat.json", ".steps.jsonl", ".messages.jsonl"]) assert.equal(statSync(join(dir, "local-abcd1234" + f)).mode & 0o777, 0o600, f);
    if (!WIN) assert.equal(statSync(dir).mode & 0o777, 0o700); assert.match(readFileSync(join(dir, "local-abcd1234.messages.jsonl"), "utf8"), /ZEBRA/);
    assert.ok(!one.asked.some((a) => /local-save|\/goal/.test(a)), JSON.stringify(one.asked));
    assert.equal(one.retention.store, true); assert.deepEqual([one.retention.kept, one.after], [[], ["local-abcd1234"]], "the server saying it was deleted never deletes what is kept here");
    const two = start({ DESK_APP_SERVER: "api-off" }, "CA1-2");
    assert.match(two.text, /Count the ZEBRA files[\s\S]*There are three/); assert.equal(two.box, true); assert.deepEqual(two.after, ["local-abcd1234"]);
  } finally { m.done(); }
});
test("CA2 a chat written in the app is there with its history when the app opens again, and goes on; a chat from before says what it is, and its timed prompt is switched off, said once, never erased", { skip, timeout: 500000 * SLOW }, () => {
  const m = madeUp("chat-app"), { home, ud } = m, folder = join(home, "work", "shop"); mkdirSync(folder, { recursive: true });
  // (A folder the person chose in the system's dialog, which a test cannot click.)
  writeFileSync(join(ud, "local-folders.json"), JSON.stringify([{ path: folder, trusted: false, at: Date.now() }]));
  const start = (flow, script, more = {}, label = flow) => { const o = runApp({ main: "gloopy-app-electron.js", mark: "GLOOPY-RESULT", home, ud, label: "CA2-" + label, timeout: 200000, env: { GOFARTHER_GLOOPY_LOCAL: "0", GLOOPY_FLOW: flow, GLOOPY_SLOW: String(SLOW), GLOOPY_SCRIPT: JSON.stringify(script), ...(LIVE ? { GLOOPY_SHOTS: shots("CA2-" + label) } : {}), ...more } }); assert.equal(o.error, undefined, o.error); return o; };
  try {
    const one = start("coder", [{ text: "There are seven shelves." }]);
    assert.match(one.text, /Count the shelves[\s\S]*There are seven shelves/); for (const x of [".chat.json", ".messages.jsonl", ".steps.jsonl"]) assert.ok(one.files.includes(one.id + x), x + " in " + one.files);
    const two = start("coder-again", [{ text: "Two doors." }], { CHAT_KEPT: one.id });
    assert.match(two.text, /Count the shelves[\s\S]*There are seven shelves/); assert.match(two.after, /And the doors\?[\s\S]*Two doors/); assert.equal(two.context, true, "what was said before is in its context");
    assert.match(two.notice, /These timed prompts are off[\s\S]*Read my old orders/); assert.doesNotMatch(two.notice, /Count the shelves/);
    assert.deepEqual(two.jobs, { "local-old00001": [["Read my old orders", true, true]], [one.id]: [["Count the shelves", false, false]] });
    assert.match(two.old, /This chat is from an earlier version\.[\s\S]*Nothing in it was changed/); assert.ok(two.listed.includes(one.id) && !two.listed.includes("local-old00001"));
    // Opened a third time: the notice is not said again.
    const three = start("coder-again", [{ text: "Two doors." }], { CHAT_KEPT: one.id, CRONS_AS_THEY_ARE: "1" }, "coder-third"); assert.equal(three.notice, "");
  } finally { m.done(); }
});
test("CA3 the test buttons' suite own-dry: one job on each system, no key in it, both real-app files, its pictures kept", () => {
  for (const f of ["test-mac.yml", "test-windows.yml"]) {
    const y = readFileSync(new URL("../../../.github/workflows/" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n"), job = jobsOf(y).get("owndry") || "";
    assert.ok(suitesOf(y).includes("own-dry"), f); assert.match(job, /\n {4}if: \$\{\{ inputs\.suite == 'own-dry' \}\}\n/); assert.doesNotMatch(job, /secrets\./);
    for (const t of ["chat-store-1224", "chat-store-app-1224", "gloopy-home-1224", "gloopy-app-1224", "mate-local-1225"]) assert.ok(job.includes("test/" + t + ".test.mjs"), f + " runs " + t);
    assert.equal(job.split('OWN_DRY: "1"').length, 4); assert.match(job, /upload-artifact@v4/);
  }
});
