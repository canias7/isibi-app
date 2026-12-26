// The app started again while it is open (a second click, or a sign-in link coming back on Windows): the second one hands over what it was
// started with and ends. It does none of the start's work, which clears away what a running app is using.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { madeUp, runApp, skip } from "./fixtures/real-app.mjs";

test("H19 a second start of the app leaves the open app's private chat alone, passes its link on and ends", { skip, timeout: 120000 }, () => {
  const m = madeUp("twice"), tmp = join(m.top, "tmp"), chat = join(tmp, "coder-private-priv-0123456789abcdef"); mkdirSync(chat, { recursive: true }); writeFileSync(join(chat, "note.txt"), "in use");
  try {
    const o = runApp({ main: "hunt-19-twice.js", mark: "TWICE", home: m.home, ud: m.ud, env: { TMPDIR: tmp }, label: "twice" });
    assert.deepEqual(o, { got: true, code: 0, links: ["gofarther://signin?x=1"] });
    assert.ok(existsSync(join(chat, "note.txt")), "the private chat's folder: " + readdirSync(tmp));
  } finally { m.done(); }
});
