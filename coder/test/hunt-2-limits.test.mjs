// The hourly limits of a page's calls hold when many calls come in the same moment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { takeAuto, AUTO_MAX } from "../src/coder-artifact-comments.mjs";
import { SAMPLE_PER_HOUR } from "../src/coder-artifact-live.mjs";
import { fakeBucket, pageOf, ANA } from "./hunt-2-fake.mjs";

test("a page's questions to Coder: never more than the hour's limit, however many are asked at once", async () => {
  const fx = await pageOf({ sample: {} });
  let asked = 0;
  fx.env.XAI_API_KEY = "test-key";
  const fetchFn = async () => { asked++; return Response.json({ output_text: "ok" }); };
  const ask = () => fx.call(ANA, "page-cap/LINK", { cap: "sample", op: "ask", args: { input: "hi" } }, { fetchFn });
  const first = await ask();
  assert.equal(first.status, 200, JSON.stringify(first.data));
  const at = "coder/u1/artifacts/sample/" + fx.id + ".json";
  await fx.bucket.put(at, JSON.stringify(Array(SAMPLE_PER_HOUR - 2).fill(Date.now())));
  asked = 0;
  const all = await Promise.all(Array.from({ length: 6 }, ask));
  assert.equal(all.filter((r) => r.status === 200).length, 2);
  assert.equal(asked, 2);
  assert.equal(fx.bucket.json(at).length, SAMPLE_PER_HOUR);
});

test("Coder's own steps on a page's comments: the same", async () => {
  const b = fakeBucket(), now = Date.now();
  for (let i = 0; i < AUTO_MAX - 1; i++) await takeAuto(b, "u1", now, "p", "Plan");
  assert.deepEqual((await Promise.all([1, 2, 3].map(() => takeAuto(b, "u1", now, "p", "Plan")))).filter(Boolean), [true]);
});
