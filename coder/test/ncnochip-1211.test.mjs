// NO CHIP UNDER THE BOX ON THE NEW-CHAT PAGE (owner, 2026-12-11): while a repo or folder is being picked, the pick shows only
// in the picker above (its row ticked); the repo + branch line (ghLine) or folder chip under the box comes once the chat is made.
// (Since 2026-12-12 a FOLDER picked here does show under the box, #cdNlPickFolder, owner's live test; a repository still doesn't: livefix2-1212 LF5.)
//   NCN1 source: the new-chat page draws no #cdNlFolder chip; "This computer", the model menu and the mode menu stay.
//   (Until 2026-12-24.) NCN2 in Chromium: pick ana/shop, Start on main: no repo / branch chip under the box, the row is ticked; send: the chat shows the ghLine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

test("NCN1 the new-chat page has no repo / branch / folder chip under the box; the other controls stay", () => {
  const h = fn("newLocalHTML");
  assert.doesNotMatch(JS, /id="cdNlFolder"/);
  assert.doesNotMatch(h, /cd-nl-dot|L\.pickBranch/);
  assert.match(h, /id="cdNlEnv"/);
  assert.match(h, /'This computer'/);
  assert.match(h, /modelEffortHTML\(m\)/);
  assert.match(h, /localSwitchHTML\('cdNlPlan'/);
});

// (NCN2, the same in a browser with a repository picked on this computer, left with that picker on 2026-12-24.)
