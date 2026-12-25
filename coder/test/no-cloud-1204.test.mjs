// THE LAST CLOUD PARTS OFF THE PAGE (2026-12-04, owner: "we dont [need] anything from the cloud"). Coder runs only in local
// chats now (the desktop app); these page parts only made sense for a cloud chat on Coder's machine, so they are gone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");
const js = read("coder.js"), css = read("coder.css"), dark = read("coder-dark.css");

test("NC1 the chat bar: no Push, Create PR, Create draft PR, Auto-fix switch, Read-only badge or patch download", () => {
  for (const gone of ['id="cdPush"', 'id="cdMakePr"', 'id="cdMakeDraft"', 'id="cdAutofix"', 'class="cd-ro"', 'id="cdPatch"',
    "function pushBranch", "function downloadPatch", "PR_ASK", "not pushed to GitHub yet"]) assert.equal(js.includes(gone), false, gone);
  // (Cloud chats are back, 2026-12-24, and Download patch with them: only for a cloud chat whose repository you can only read. as-a-person-1224 AP13.)
  assert.equal(js.split("Download patch").length, 2); assert.match(js, /function patchHTML\(p\) \{\s*if \(GLOOPY \|\| !p\.readOnly \|\| p\.where === 'local'\) return '';/);
  // (The pull request link in the header is gone too: owner, 2026-12-11. See changes stays.)
  assert.equal(js.includes('class="cd-pr"'), false);
  assert.match(js, /id="cdChanges"/);
});

test("NC2 New chat outside the desktop app: no cloud repository picker or 'open any public repository' form", () => {
  for (const gone of ["New chat: pick a repository", 'id="cdOpenForm"', 'id="cdOpenRepo"', "function addProject", "function repoName", "on('.cd-repo', 'click'"]) assert.equal(js.includes(gone), false, gone);
  assert.match(js, /Cloud chats are not on yet/);
});

test("NC3 /autofix-pr is gone from the / list and its handler; the other not-yet-local commands still say so", () => {
  assert.equal(js.includes("'/autofix-pr'"), false);
  assert.equal(js.includes("function autofixCmd"), false);
  const re = eval(/const LOCAL_CLOUD_CMDS = (\/.*\/i);/.exec(js)[1]);
  assert.equal(re.test("/autofix-pr"), false);
  assert.equal(re.test("/autocompact"), false, "/autocompact works in a local chat (2026-12-04)");
  assert.equal(re.test("/scheduled"), false, "/scheduled opens the Schedule page (the tasks on this computer)");
});

test("NC4 the shell hints say 'on this computer' or 'in the cloud', never Coder's machine", () => {
  assert.equal(js.includes("Runs a command on Coder’s machine"), false);
  assert.equal(js.includes("runs this command on Coder\\'s machine"), false);
  // (Where it runs, since cloud chats are back, 2026-12-24: this computer, or the cloud in a cloud chat.)
  assert.match(js, /const bangWhere = [^\n]*\? 'in the cloud' : 'on this computer'/);
  assert.match(js, /Shell mode: runs this command ' \+ bangWhere\(\)/);
  assert.match(js, /Runs a command ' \+ bangWhere\(\) \+ ' yourself/);
});

test("NC5 the scheduled task form has no Cloud environment picker, and Runs with names no environment", () => {
  assert.equal(js.includes('id="cdScfEnv"'), false);
  assert.equal(js.includes("Cloud environment"), false);
  assert.doesNotMatch(js, /envName\(x\.environment_id\)|const envChoices/);
});

test("NC6 their styles are gone too", () => {
  // (The Repositories page's own styles, scoped under .cd-repos-page, came back 2026-12-10.)
  for (const sheet of [css, dark].map((x) => x.split("\n").filter((l) => !l.includes(".cd-repos-page")).join("\n"))) assert.doesNotMatch(sheet, /\.cd-(ro|autofix|patch|open|open-row|open-note|repos|repo)([^a-zA-Z0-9_-]|$)/m);
});

test("NC7 no product names added to the page", () => {
  for (const f of ["coder.js", "coder.css", "coder-dark.css"]) assert.doesNotMatch(read(f).split("\n").filter((l) => /2026-12-04/.test(l)).join("\n"), /Claude|Anthropic/);
});
