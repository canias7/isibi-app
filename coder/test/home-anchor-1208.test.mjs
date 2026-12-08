// A `/path` file rule in ~/.coder/settings.json anchors at ~/.coder/, as Claude Code's user settings (owner, 2026-12-08).
import { test } from "node:test";
import assert from "node:assert/strict";
import { withUserRules, homeAnchored } from "../container/coder-local.mjs";
import { fileRuleHit } from "../container/coder-filerules.mjs";

const ctx = { root: "/w", cwd: "/w", home: "/h" };

test("home file /path rule anchors at ~/.coder, not the project", () => {
  const r = withUserRules({}, { permissions: { deny: ["Edit(/secrets/**)"] } });
  assert.deepEqual(r.deny, ["Edit(~/.coder/secrets/**)"]);
  assert.ok(fileRuleHit(r.deny, "Edit", "/h/.coder/secrets/a", "deny", ctx));
  assert.equal(fileRuleHit(r.deny, "Edit", "/w/secrets/a", "deny", ctx), "");
});

test("// , ~/ , relative and non-file rules are kept", () => {
  for (const x of ["Read(//etc/x)", "Read(~/a/**)", "Read(./.env)", "Read(*.env)", "Bash(/usr/bin/x)", "Edit"]) assert.equal(homeAnchored(x), x);
  const r = withUserRules({}, { permissions: { deny: ["Read(//w/secrets/**)"] } });
  assert.ok(fileRuleHit(r.deny, "Read", "/w/secrets/a", "deny", ctx));
});

test("page (session) rules and project rules still anchor at the project", () => {
  const r = withUserRules({ deny: ["Edit(/secrets/**)"] }, {});
  assert.ok(fileRuleHit(r.deny, "Edit", "/w/secrets/a", "deny", ctx));
  assert.equal(fileRuleHit(r.deny, "Edit", "/h/.coder/secrets/a", "deny", ctx), "");
});

test("allow and ask lists are anchored too", () => {
  const r = withUserRules({}, { permissions: { allow: ["Read(/notes/**)"], ask: ["Edit(/x)"] } });
  assert.deepEqual(r.allow, ["Read(~/.coder/notes/**)"]);
  assert.deepEqual(r.ask, ["Edit(~/.coder/x)"]);
});
