// LAUNCH.JSON'S TEXT (bug hunt, 2026-12-26): a comma before a bracket inside a string stays.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { parseJsonc } = createRequire(import.meta.url)("../desk.js");

test("H8-10 launch.json: a comma before a bracket inside a string stays as written", () => {
  assert.deepEqual(parseJsonc('{ "args": ["{\\"a\\":1,}", "[1, ]",], /* c */ }'), { args: ['{"a":1,}', "[1, ]"] });
  assert.deepEqual(parseJsonc('{ "a": [1, // one\n ], }'), { a: [1] });
});
