// THE HOST'S SET-UP AND ITS REAL DRIVER (coder/host): more or fewer computers than before, `install`, and closing one well.
// Pretend programs and temporary folders: no rule, disk or service of this machine is touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig } from "../host/config.mjs";
import * as main from "../host/main.mjs";
import { bootCheck } from "../host/check.mjs";
import { microvmDriver } from "../host/driver-microvm.mjs";

const temp = (t) => { const d = mkdtempSync(join(tmpdir(), "gl-h18s-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };

test("gloopy-host install: runs the installer of the noted folder, then gives new computers their links; says so when it is not installed", (t) => {
  const dir = temp(t), source = join(dir, "source"), runDir = join(dir, "run"), config = checkConfig({ runDir, dataDir: dir }), ran = [], spawn = (c, a) => { ran.push(a.join(" ")); return { status: 0 }; };
  assert.throws(() => main.installAgain({ config, source, opt: "/o", spawn }), /not installed/); assert.deepEqual(ran, []);
  writeFileSync(source, "/src\n"); assert.equal(main.installAgain({ config, source, opt: "/o", spawn }), 0); assert.deepEqual(ran, ["/src/coder/host/install.sh"], "no rules were loaded yet: the first start does it");
  mkdirSync(runDir); writeFileSync(join(runDir, "net-ready"), "x"); ran.length = 0; assert.equal(main.installAgain({ config, source, opt: "/o", spawn }), 0);
  assert.deepEqual(ran, ["/src/coder/host/install.sh", "/o/coder/host/main.mjs net", "/o/coder/host/main.mjs home"]);
  ran.length = 0; assert.equal(main.installAgain({ config, source, opt: "/o", spawn: (c, a) => { ran.push(a.join(" ")); return { status: 3 }; } }), 3); assert.equal(ran.length, 1);
});
test("fewer computers than before: those that have a disk keep their link, and the practice computer takes nobody's place", async (t) => {
  const dataDir = temp(t), config = checkConfig({ dataDir, maxComputers: 2, machines: { coder: false } }); assert.equal(main.slotsHere(config), 3);
  for (const n of [1, 2, 3, 4, 5, 11]) mkdirSync(join(dataDir, "vm", String(n)), { recursive: true }); mkdirSync(join(dataDir, "vm", "old")); assert.equal(main.slotsHere(config), 11);
  assert.match(readFileSync(new URL("../host/install.sh", import.meta.url), "utf8"), /for n in \$\(\{ seq 1 "\$slots"; ls \/var\/lib\/gloopy\/vm; \} \|/);
  const did = [], driver = { image: () => "s", holders: () => [{ slot: 3, name: "gl-ann" }, { slot: 4, name: "gl-selfcheck" }], async create(m) { did.push("create " + m.slot); throw new Error("enough"); }, async kill(m) { did.push("kill " + m.slot); }, async remove() {} };
  await bootCheck({ config, driver }); assert.deepEqual(did, ["create 4", "kill 4"]);
});
test("closing one well: it is not cut off while it still writes its files down", async (t) => {
  const dataDir = temp(t), runDir = temp(t); mkdirSync(join(dataDir, "vm", "1"), { recursive: true }); let looks = 0, stoppedAt = -1;
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const d = microvmDriver(checkConfig({ dataDir, runDir }), { run: async (c, a) => { if (a[0] === "is-active") return { code: ++looks > 60 ? 3 : 0 }; if (a[0] === "stop") stoppedAt = looks; return { code: 0 }; }, fetchFn: async () => new Response("{}") });
  let over = false; const p = d.close({ name: "gl-1", slot: 1, key: "k" }).then(() => { over = true; });
  for (let i = 0; i < 2000 && !over; i++) { t.mock.timers.tick(250); await new Promise((ok) => setImmediate(ok)); } await p; assert.ok(stoppedAt > 60, "stopped after " + stoppedAt + " looks: it takes 15 seconds");
});
