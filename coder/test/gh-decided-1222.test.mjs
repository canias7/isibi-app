// THREE DECIDED CHANGES FOR GITHUB PROJECTS (2026-12-22; docs/tool-by-tool.md section 18: O1, O2, O6). Auto-fix answers the review
// comments of the owner and of anyone who can push; a pull request asked for in the chat is a normal one, and a draft when nobody is
// there; reply_review's row is off the Permissions page. Whose comments count is tried in gh-cloud-1224.test.mjs since 2026-12-24.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FIXES_PER_HOUR } from "../src/coder-ghcloud.mjs";
import { openPullRequest } from "../src/coder-github.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const REPO = "ana/shop";
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });

test("TF6 the words: the page, the Permissions page and the guide say teammates count and use the owner's Grok", () => {
  assert.equal(FIXES_PER_HOUR, 6);
  assert.match(read("public/coder.js"), /by you or by teammates who can push to the repository, are fixed on the pull request’s branch\. Teammates’ comments use your Grok too: at most 6 fixes an hour/);
  assert.match(read("container/coder-toolchoices.mjs"), /Teammates' comments start work on your account too\. At most 6 an hour/);
  assert.match(read("public/docs.html"), /It answers review comments by you, and by teammates who can push to the project\./);
});

test("DP1 a plan with no drafts: a normal one is opened instead and it is told; any other refusal opens nothing", async () => {
  const sent = [], gh = (message) => async (url, init = {}) => {
    if ((init.method || "GET") === "GET") return json([]);
    const b = JSON.parse(init.body); sent.push(b);
    return b.draft && message ? json({ message }, 422) : json({ number: 3, html_url: "u3" }, 201);
  };
  const want = { head: "coder/x", base: "main", title: "T", body: "B", draft: true };
  assert.deepEqual(await openPullRequest("t", REPO, want, gh("Draft pull requests are not supported in this repository.")), { url: "u3", number: 3, noDraft: true });
  assert.deepEqual(sent.map((b) => b.draft === true), [true, false]);
  sent.length = 0;
  assert.match((await openPullRequest("t", REPO, want, gh("No commits between main and coder/x"))).why, /No commits/); assert.equal(sent.length, 1);
  assert.deepEqual(await openPullRequest("t", REPO, want, gh("")), { url: "u3", number: 3 });
});

test("DP2 who is there: every turn the page starts by itself says so; what the person typed never does; the words", () => {
  const page = read("public/coder.js");
  for (const x of [/text: run\.prompt, command: true, nobody: true/, /timer: true, nobody: true \}/, /localSend\(o\.text, \{ auto: true, nobody: true/, /typed: true, items: got\.items, nobody: got\.items\.every\(\(q\) => q\.nobody === true\)/]) assert.match(page, x);
  assert.match(read("container/server.mjs"), /autoTurn: body\.auto === true \|\| body\.wake === true/);
  const agent = read("container/coder-agent.mjs");
  assert.match(agent, /a normal one, or a draft with draft true \(only when the owner asks for a draft/); assert.doesNotMatch(agent, /open a DRAFT pull request|open or update a draft pull request/);
  assert.match(read("public/docs.html"), /A pull request you ask for is a normal one, ready for review/);
});
