// The files people added to a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pageOf, ANA } from "./hunt-2-fake.mjs";

test("the files a page's people added are shown without who added them", async () => {
  const fx = await pageOf({ assets: {} });
  await fx.bucket.put("coder/u1/artifacts/assets/" + fx.id + ".json", JSON.stringify([{ id: "fabcdefghij", name: "a.txt", contentType: "text/plain", size: 1, at: 1, by: "u1" }]));
  const got = await fx.call(ANA, "page-cap/LINK", { cap: "assets", op: "get", args: { id: "fabcdefghij" } });
  assert.equal(got.status, 200, JSON.stringify(got.data));
  assert.equal(got.data.value.by, undefined);
  assert.equal(got.data.value.name, "a.txt");
});
