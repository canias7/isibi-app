// What a command prints is never lost, cut in the middle of a letter, or mixed with Coder's own folder line.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const SV = await import("../container/server.mjs");
const { noCwdMarks } = await import("../container/coder-agent.mjs");
const tmp = (t) => { const d = mkdtempSync(join(tmpdir(), "h7-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

test("a busy command moved to the background keeps every line it printed", { timeout: 60000 }, async (t) => {
  const d = tmp(t);
  for (let k = 0; k < 3; k++) {
    const r = await SV.execIn(d, "node -e 'const t=Date.now();let i=0;const w=()=>{for(let k=0;k<200;k++)process.stdout.write((i++)+\"\\n\");if(Date.now()-t<1700)setImmediate(w)};w()'", 1, { bgDir: join(d, "new" + k), spillDir: null, outMax: 1e9 });
    assert.equal(r.background, true);
    for (let n = 0; n < 200 && !/\[finished, exit code 0\]/.test(readFileSync(r.log, "latin1").slice(-60)); n++) await sleep(50);
    const lines = readFileSync(r.log, "utf8").split("\n").filter((x) => /^\d+$/.test(x)).map(Number);
    assert.ok(lines.length > 1000);
    assert.equal(lines.findIndex((x, i) => x !== i), -1, "no line missing, run " + k);
  }
});

test("Coder's folder line is taken out wherever it stands, also at the very end", () => {
  const m = "\u001eCODER-CWD-0123456789abcdef:b64:L3RtcA==";
  assert.equal(noCwdMarks("hi\n" + m + "\n"), "hi");
  assert.equal(noCwdMarks("hi\n" + m), "hi");
  assert.equal(noCwdMarks(m + "\nhi"), "hi");
  assert.equal(noCwdMarks("say CODER-CWD-0123456789abcdef:x"), "say CODER-CWD-0123456789abcdef:x");
});

test("a monitor's letters are whole when a read ends in the middle of one, and an emoji at the cut is not halved", (t) => {
  const log = join(tmp(t), "m.log"), j = { monitor: true, log };
  const b = Buffer.from("caf\u00e9 \u{1F600}\n");
  writeFileSync(log, b.subarray(0, 4)); SV.readMonitor(j);
  appendFileSync(log, b.subarray(4, 8)); SV.readMonitor(j);
  appendFileSync(log, b.subarray(8)); SV.readMonitor(j);
  assert.deepEqual(j.pending, ["caf\u00e9 \u{1F600}"]);
  appendFileSync(log, "x".repeat(499) + "\u{1F600}\n"); SV.readMonitor(j);
  assert.equal(j.pending[1], "x".repeat(499) + "...(truncated)");
});

test("a monitor that ended is read to its end: a long last burst, and a last line cut inside a letter", (t) => {
  const log = join(tmp(t), "m.log"), j = { monitor: true, log, end: { code: 0 } };
  writeFileSync(log, ("a".repeat(99) + "\n").repeat(6000) + "THE END\n");
  SV.readMonitor(j);
  assert.equal(j.readAt, 6000 * 100 + 8, "nothing left unread");
  const j2 = { monitor: true, log, end: { code: 0 } };
  writeFileSync(log, Buffer.concat([Buffer.from("last "), Buffer.from("\u20ac").subarray(0, 2)])); SV.readMonitor(j2);
  assert.match(j2.pending[0], /^last /);
});
