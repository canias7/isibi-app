// LAUNCH.JSON AT ITS LIMITS (bug hunt, 2026-12-26): names, ports and addresses at and past their limits; the last port in use; and the
// address of a server that moved to another port.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
const { makeDesk, checkConfig } = createRequire(import.meta.url)("../desk.js");
const good = (c) => assert.equal(checkConfig({ name: "web", runtimeExecutable: "npm", ...c }).ok, true, JSON.stringify(c).slice(0, 80));
const bad = (c, re) => assert.match(String(checkConfig({ name: "web", runtimeExecutable: "npm", ...c }).error), re, JSON.stringify(c).slice(0, 80));

test("H8-17 a configuration's fields at and past their limits", () => {
  good({ name: "n" }); good({ name: "n".repeat(60) }); bad({ name: "n".repeat(61) }, /needs a name/); bad({ name: "" }, /needs a name/); bad({ name: "a/b" }, /needs a name/);
  good({ port: 1 }); good({ port: 65535 }); for (const p of [0, 65536, -1, 3000.5, "x", 1e9]) bad({ port: p }, /port must be a number from 1 to 65535/);
  bad({ runtimeArgs: "run dev" }, /runtimeArgs must be a list/); bad({ args: [1] }, /args must be a list/); bad({ env: { A: 1 } }, /env must map/); bad({ env: [] }, /env must map/);
  bad({ url: "nope" }, /is not an address/); bad({ url: "file:///x" }, /http or https/);
  for (const c of [null, 1, "x"]) assert.match(checkConfig(c).error, /must be an object/);
});

function desk(config, inUse) {
  const seen = { spawned: 0, opened: [] };
  const spawn = (_c, _a, o) => { seen.spawned++; inUse.add(Number(o.env.PORT)); return Object.assign(new EventEmitter(), { pid: 0, kill() {} }); };
  const d = makeDesk({ folders: { isTrusted: () => true }, spawn, busy: async (p) => { if (p > 65535) throw new RangeError("Port should be >= 0 and < 65536"); return inUse.has(p); }, read: () => JSON.stringify({ configurations: [config] }), openWindow: async (u) => { seen.opened.push(u); } });
  return { d, seen };
}
test("H8-18 the last port is in use: said in words, nothing started", async () => {
  const { d, seen } = desk({ name: "web", runtimeExecutable: "x", port: 65535, autoPort: true }, new Set([65535]));
  await assert.rejects(d.previewStart({ folder: "/w", name: "web" }), /Port 65535 is in use, and no port after it is free/);
  assert.equal(seen.spawned, 0);
});
test("H8-19 a server with an address and no port in it that moved is opened where it moved to", async () => {
  const { d, seen } = desk({ name: "web", runtimeExecutable: "x", port: 80, url: "http://app.localhost", autoPort: true }, new Set([80]));
  const r = await d.previewStart({ folder: "/w", name: "web" });
  assert.equal(r.port, 81);
  assert.deepEqual(seen.opened, ["http://app.localhost:81/"]);
  const b = desk({ name: "web", runtimeExecutable: "x", port: 3000, url: "http://localhost:3000", autoPort: true }, new Set([3000]));
  await b.d.previewStart({ folder: "/w", name: "web" });
  assert.deepEqual(b.seen.opened, ["http://localhost:3001/"]);
});
