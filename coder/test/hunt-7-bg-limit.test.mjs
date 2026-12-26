// A background command's time limit over the most a cloud chat allows is cut to it, and Coder is told so.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { timeoutCutNote } = await import("../container/coder-agent.mjs");
const { bashTimeouts, bgLimitMs } = await import("../container/server.mjs");

test("the note says the limit the machine really applies: at it none, one over a note, raised by the environment", () => {
  const t = bashTimeouts();
  assert.equal(timeoutCutNote({ timeout: 7_200_000 }, t, { background: true }), "");
  assert.match(timeoutCutNote({ timeout: 7_200_001 }, t, { background: true }), /over the maximum of 7200000 ms \(120 minutes\), so it was cut to 7200000\./);
  assert.equal(bgLimitMs(7_200_001, t), 7_200_000);
  assert.equal(timeoutCutNote({ timeout: 10_000_000 }, bashTimeouts({ BASH_MAX_TIMEOUT_MS: "10800000" }), { background: true }), "");
  assert.equal(timeoutCutNote({ timeout: 600_000 }, t), "");
  assert.match(timeoutCutNote({ timeout: 600_001 }, t), /600000 ms \(10 minutes\)/);
  for (const v of [undefined, null, 0, -1, "x"]) assert.equal(timeoutCutNote({ timeout: v }, t, { background: true }), "");
});

test("a cloud chat's background command gets the note; on the person's own computer there is no limit, and the guide says both", () => {
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.ok(src.includes("(!bg || (inBg && !isLocal))) { const cut = timeoutCutNote(c.args, timeouts, { background: inBg })"));
  assert.match(readFileSync(new URL("../public/docs.html", import.meta.url), "utf8"), /in a cloud chat \(Settings can raise that\)\. On your computer it runs until it ends or is stopped\./);
});
