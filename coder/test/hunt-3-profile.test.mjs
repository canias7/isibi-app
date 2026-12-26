// Somebody's name, work and picture in a team, at their limits. The real Worker (team-fakes.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { world } from "./team-fakes.mjs";

test("a name of 40 letters, what they do in 60, a picture of 200 KB; one more is refused or the last letters are left out, and nothing breaks", async () => {
  const w = world({ plans: false, free: "ana@shop.test" });
  try {
    const ana = w.as("ana"), t = await w.team(ana), at = { team: t.id }, card = async () => (await ana.get("/team/" + t.id)).d.people[0];
    assert.equal((await ana.post("/profile", { name: "n".repeat(40), does: "d".repeat(60) }, at)).status, 200); assert.equal((await card()).name.length, 40); assert.equal((await card()).does.length, 60);
    const over = await ana.post("/profile", { name: "n".repeat(41) }, at); assert.equal(over.status, 400); assert.match(over.d.error, /40/); assert.equal((await card()).name.length, 40);
    for (const does of [null, 7, {}, "", "d".repeat(61), "d".repeat(100000)]) { assert.ok((await ana.post("/profile", { name: "Ana", does }, at)).status < 500); assert.ok(String((await card()).does || "").length <= 60); }
    const put = async (n) => { const real = w.fetch, bytes = new Uint8Array(n); bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); w.fetch = async (r) => real(new Request(r.url, { method: "POST", headers: { ...Object.fromEntries(r.headers), "content-type": "image/png" }, body: bytes })); try { return await ana.post("/profile/photo", {}, at); } finally { w.fetch = real; } };
    assert.equal((await put(200 * 1024)).status, 200); const pic = (await card()).pic; assert.ok(pic > 0); const big = await put(200 * 1024 + 1); assert.equal(big.status, 413); assert.match(big.d.error, /200 KB/); assert.equal((await card()).pic, pic, "the one before stays");
  } finally { w.end(); }
});
