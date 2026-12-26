// @ A FILE WHOSE NAME HAS A SPACE, OTHER LETTERS OR NO ENDING: what the page's list writes is what the agent reads.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mentionedPaths, MENTIONS_MAX } from "../container/coder-agent.mjs";
import { fileMentions } from "../src/coder-routes.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const atPath = new Function("return " + /const atPath = (\(p\) => .*);\n/.exec(PAGE)[1])();

test("every file the @ list offers is read once picked", () => {
  const files = ["README.md", "docs/cart design.md", "Makefile", "LICENSE", "src/bin/run", "app/(auth)/page.tsx", "pages/[...slug].tsx", "報告/売上 2026.xlsx", "レポート.md", "ünï.txt", ".env", ".github/CODEOWNERS", "a's file.txt", "x (1).txt", "notes (old)", "C++/a&b.h", "100%.txt", "a.b.c", "weird #1.md", "😀.png", "ends.", "src/lib(1)", "e,f.txt"];
  for (const f of files) {
    assert.deepEqual(mentionedPaths("Look at @" + atPath(f) + " please"), [f], f + " as " + atPath(f));
    assert.deepEqual(mentionedPaths("@" + atPath(f)), [f], f);
  }
  // (A plain path stays as it was, with no quotes.)
  for (const f of ["README.md", "app/(auth)/page.tsx", "src/bin/run", "src/lib/"]) assert.equal(atPath(f), f);
});

test("what is no file's path is left alone: helpers, chats, emails, .., a bare word; at most 100", () => {
  assert.deepEqual(mentionedPaths('@"reviewer (agent)" @"Fix the cart (chat)" ana@test.dev @"../secret.txt" @someone @"" @"a\nb"'), []);
  assert.deepEqual(mentionedPaths("(and @lib/), then @src/a.js."), ["lib/", "src/a.js"]);
  assert.equal(mentionedPaths(Array.from({ length: MENTIONS_MAX + 1 }, (_, i) => '@"f ' + i + '"').join(" ")).length, MENTIONS_MAX);
  assert.equal(fileMentions('See @"docs/cart design.md"'), "\n\n(The owner pointed at these files: docs/cart design.md.)");
  assert.equal(fileMentions("nothing"), "");
});
