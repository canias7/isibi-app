// GREP'S AND GLOB'S PATHS ON WINDOWS: ripgrep writes ".\a.js" there, and each is named from the folder asked for.
import { test } from "node:test";
import assert from "node:assert/strict";
import { askedPath } from "../container/coder-search.mjs";

test("a path ripgrep writes from the folder searched is named as asked for, with Windows' separator too", () => {
  const win = { lexical: "C:\\proj\\src", relativeOutput: true }, mac = { lexical: "/proj/src", relativeOutput: true };
  assert.equal(askedPath(".\\deep\\a.js", win, "\\"), "C:\\proj\\src\\deep\\a.js");
  assert.equal(askedPath("./a.js", win, "\\"), "C:\\proj\\src\\a.js");
  assert.equal(askedPath(".\\a.js\u00003:text", win, "\\"), "C:\\proj\\src\\a.js\u00003:text");
  assert.equal(askedPath(".\\a.js", { ...win, lexical: "C:\\" }, "\\"), "C:\\a.js");
  // (On a Mac or Linux a backslash is a letter of the name.)
  assert.equal(askedPath("./.\\a.js", mac, "/"), "/proj/src/.\\a.js");
  assert.equal(askedPath("./deep/a.js", mac, "/"), "/proj/src/deep/a.js");
});
