// A page's database takes any name its page gives a collection or a document, but never one that reaches past its own file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dbChange } from "../src/gloopy-pages.mjs";
import { fakeBucket } from "./hunt-2-fake.mjs";

test("a collection or document named __proto__ is refused and changes nothing outside the page's database", async () => {
  const b = fakeBucket();
  try {
    const set = await dbChange(b, "u1", "abcdef", { op: "set", collection: "__proto__", doc: "hunt2x", data: { n: 1 } });
    assert.equal({}.hunt2x, undefined, "no object got a new field");
    assert.match(String(set.error), /^collection:/);
  } finally { delete Object.prototype.hunt2x; }
  Object.defineProperty(Object.prototype, "hunt2y", { value: 1, configurable: true, writable: true, enumerable: false });
  try {
    for (const change of [{ op: "delete", collection: "__proto__", doc: "hunt2y" }, { op: "batch", writes: [{ op: "delete", collection: "__proto__", doc: "hunt2y" }] }]) {
      const r = await dbChange(b, "u1", "abcdef", change);
      assert.equal({}.hunt2y, 1, change.op + " took nothing away");
      assert.match(String(r.error), /collection:/);
    }
  } finally { delete Object.prototype.hunt2y; }
  assert.match(String((await dbChange(b, "u1", "abcdef", { op: "set", collection: "rows", doc: "__proto__", data: { n: 1 } })).error), /^doc:/);
});

test("other odd names are ordinary names", async () => {
  const b = fakeBucket();
  for (const name of ["constructor", "toString", "hasOwnProperty", "a.b-c_1"]) {
    assert.equal((await dbChange(b, "u1", "abcdef", { op: "set", collection: name, doc: name, data: { n: 1 } })).ok, true, name);
    assert.deepEqual((await dbChange(b, "u1", "abcdef", { op: "get", collection: name, doc: name })).doc, { n: 1 }, name);
    assert.equal((await dbChange(b, "u1", "abcdef", { op: "list", collection: name })).docs.length, 1, name);
    assert.equal((await dbChange(b, "u1", "abcdef", { op: "delete", collection: name, doc: name })).ok, true, name);
  }
});
