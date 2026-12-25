// THE HOST'S OWN UPDATE (2026-12-25, coder/host/update.mjs) and Mate's computers taking the website's signed code (guest/mate-code.mjs).
// Every program it would run is a pretend one that does to files what the real one does; the practice service is a real process.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, cpSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkConfig } from "../host/config.mjs";
import { updateAll, BUILD_MB, URL_OF_IT } from "../host/update.mjs";
import { mateCode, SWAP_IDLE_MS } from "../host/image/guest/mate-code.mjs";
import { look, keyThere, windowsFreeGb, UNITS } from "../host/check.mjs";
import { healthOf } from "../host/health.mjs";
import { codeSays } from "../container/server.mjs";

const temp = () => mkdtempSync(join(tmpdir(), "gl-up-")), file = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const OK = ["Start", "Walls", "Sleep", "Coder's: Start", "Coder's: Walls"].map((n) => "  ok   " + n + ": fine").join("\n") + "\n";
/** A host with version 1 of everything; `over` says what goes wrong with version 2. */
function rig(over = {}) {
  const dir = temp(), src = join(dir, "src"), opt = join(dir, "opt", "gloopy"), data = join(dir, "data"), sys = join(data, "system"), run = join(dir, "run");
  for (const d of [join(src, "coder", "host"), join(opt, "coder", "host"), sys, run]) mkdirSync(d, { recursive: true });
  const paths = { source: join(dir, "source"), opt, firecracker: join(dir, "firecracker"), log: join(dir, "log"), lock: join(dir, "lock"), words: join(dir, "words"), done: join(dir, "done"), own: join(dir, "own", "gofarther") };
  writeFileSync(paths.source, src + "\n"); writeFileSync(join(src, "coder", "host", "install.sh"), ""); writeFileSync(join(opt, "coder", "host", "version"), "1"); writeFileSync(join(sys, "current"), "sys1"); writeFileSync(join(sys, "vmlinux"), "kernel1"); writeFileSync(paths.firecracker, "fc1"); writeFileSync(join(run, "net-ready"), "");
  const r = { dir, sys, opt, paths, said: [], did: [], active: over.off ? "inactive" : "active", pid: 100, lent: [] };
  const version = () => readFileSync(join(opt, "coder", "host", "version"), "utf8"), sick = () => !!over.sick && version() === "2";
  const runs = async (cmd, args) => {
    r.did.push(cmd + " " + args.join(" ")); const out = (s) => ({ out: s, err: "", code: 0 });
    if (cmd === "git" && args[0] === "clone") { if (over.noNet) throw new Error("git failed: no network"); mkdirSync(join(args.at(-1), "coder", "host"), { recursive: true }); writeFileSync(join(args.at(-1), "coder", "host", "install.sh"), ""); return out(""); }
    if (cmd === "docker" && over.noDocker) throw new Error("docker failed");
    if (cmd === "stat") return out("someone\n"); if (cmd === "sha256sum") return out(Buffer.from(readFileSync(args[0])).toString("hex").padEnd(64, "0") + "  x");
    if (cmd === "runuser") { if (args.includes("status")) return out(args.includes(paths.own) ? "" : over.changed || ""); if (args.includes("rev-parse")) return out("abc\n"); if (args.includes("pull") && (over.noNet || (over.detached && !args.includes(paths.own)))) throw new Error("git failed: no network"); return out(""); }
    if (cmd === "systemctl" && args[0] === "is-active") return out(args[1] === "gloopy-update.service" ? "inactive" : r.active); if (cmd === "systemctl" && args[0] === "show") return out(String(over.falls && version() === "2" ? r.pid++ : r.pid)); if (cmd === "systemctl" && args[0] === "restart") r.pid++;
    if (args.includes("check")) return out(over.practice ?? OK); return out("");
  };
  const logged = async (cmd, args, o) => {
    const what = args[0].split("/").pop(); r.did.push(what + (args[1] ? " " + args[1] : "")); if (over.failAt === what && !args[0].includes(".back")) throw new Error(what + " failed (1)");
    if (what === "build-rootfs.sh") { assert.equal(o.env.GLOOPY_NEXT, "1"); assert.equal(o.env.GLOOPY_DATA, data); writeFileSync(join(sys, "next"), over.same ? "sys1" : "sys2"); if (!over.same) { assert.equal(readFileSync(join(sys, "vmlinux"), "utf8"), "kernel1"); if (!over.same) { writeFileSync(join(sys, "next.vmlinux"), "kernel2"); writeFileSync(join(sys, "next.vmlinux.recipe"), "r2"); } writeFileSync(paths.firecracker, "fc2"); } }
    if (what === "install.sh") { const v = args[0].includes(".back") ? readFileSync(join(args[0], "..", "version"), "utf8") : "2"; rmSync(opt + ".before", { recursive: true, force: true }); cpSync(opt, opt + ".before", { recursive: true }); writeFileSync(join(opt, "coder", "host", "version"), v); }
  };
  r.go = (from = "abc", more = {}) => updateAll({ config: checkConfig({ dataDir: data, runDir: run }), from, paths, run: runs, logged, say: (s) => r.said.push(s), uid: 0, freeGb: () => over.free ?? 300, wait: async () => {}, roomMs: over.busy ? -1 : 1000, self: join(dir, "src"), windowsGb: () => over.windows ?? null, freeMb: () => over.memory ?? 20_000,
    host: { status: async () => { if (sick()) throw new Error("it stops at once"); return over.oldHost ? { totalMemoryMb: 24576, usedMemoryMb: over.oldHost } : {}; }, health: async () => !sick(), lend: async (mb) => { r.lent.push(mb); return over.oldHost ? { error: "no such command" } : { ok: !over.busy }; } }, ...more });
  r.now = () => [version(), readFileSync(join(sys, "current"), "utf8"), readFileSync(join(sys, "vmlinux"), "utf8"), readFileSync(paths.firecracker, "utf8")].join(" ");
  return r;
}
const OLD = "1 sys1 kernel1 fc1", NEW = "2 sys2 kernel2 fc2";

test("one line: newest code, built, tried by a practice computer, in place, the host started again and looked at", async () => {
  const r = rig(); assert.equal(await r.go("", { nextHalf: (was) => r.go(was) }), true, r.said.join("\n")); assert.equal(r.now(), NEW); assert.equal(readFileSync(join(r.sys, "before"), "utf8"), "sys1"); assert.ok(!existsSync(join(r.sys, "next")));
  assert.ok(r.did.includes("runuser -u someone -- git -C " + join(r.dir, "src") + " pull --ff-only"), "as the folder's owner, not as root"); assert.deepEqual(r.lent, [BUILD_MB, 0, 3072, 0], "the memory for building and for the practice computer asked for, and given back"); assert.ok(r.did.some((x) => x.includes("--kernel " + join(r.sys, "next.vmlinux"))), "tried with the new kernel too"); assert.equal(readFileSync(join(r.sys, "vmlinux.recipe"), "utf8"), "r2"); assert.ok(!existsSync(join(r.sys, "next.vmlinux")));
  const at = (s) => r.did.findIndex((x) => x.includes(s)); assert.ok(at("check --boot --system sys2") < at("install.sh") && at("install.sh") < at("restart gloopy-host")); assert.ok(!r.did.some((x) => /gloopy-vm/.test(x)), "no computer is stopped"); assert.match(r.said.at(-1), /^\nDone: everything is up to date\. Each computer takes the new system by itself once it is idle; no job was stopped\./); assert.ok(!existsSync(r.paths.lock));
});
test("nothing is changed when the code can't be fetched, was changed by hand, can't be built, does not start, or there is no room", async () => {
  for (const [over, why] of [[{ noNet: true }, /could not be fetched/], [{ failAt: "build.sh" }, /could not be built/], [{ failAt: "build-rootfs.sh" }, /could not be built/], [{ practice: OK.replace("ok   Walls", "NO   Walls") }, /does not start well here \(Walls: fine\)/], [{ practice: "" }, /said nothing/], [{ free: 10 }, /only 10 GB free/], [{ windows: 12 }, /Windows' own disk has only 12 GB free/], [{ noDocker: true }, /Docker is not running.*sudo systemctl start docker/], [{ busy: true, memory: 900 }, /no memory for building/], [{ busy: true, oldHost: 24576 }, /no memory for building/], [{ busy: true }, /computers are busy/]]) {
    const r = rig(over); assert.equal(await r.go("", { nextHalf: (was) => r.go(was) }), false); assert.equal(r.now(), OLD, String(why)); assert.match(r.said.join("\n"), why); assert.match(r.said.join("\n"), /Nothing was changed/); assert.ok(!r.did.some((x) => /restart gloopy-host|^install/.test(x)));
  }
});
test("the new one does not run, stops again, or can't be put in place: everything is as it was, and it says so", async () => {
  for (const over of [{ sick: true }, { falls: true }, { failAt: "install.sh" }, { failAt: "main.mjs" }]) {
    const r = rig(over); assert.equal(await r.go(), false);
    if (over.failAt === "main.mjs") { assert.match(r.said.at(-1), /THE HOST DOES NOT RUN \(main\.mjs failed/); assert.equal(r.now(), OLD); continue; } // (the old program's rules don't load either)
    assert.equal(r.now(), OLD, JSON.stringify(over)); assert.match(r.said.join("\n"), /Putting everything back/); assert.match(r.said.at(-1), /as it was before, and nothing was lost/);
  }
});
test("nothing new in the system: no practice computer; a host that is off stays off; one update at a time; not without sudo", async () => {
  const r = rig({ same: true }); assert.equal(await r.go(), true); assert.deepEqual(r.lent, [BUILD_MB, 0]); assert.equal(r.now(), "2 sys1 kernel1 fc1");
  const o = rig({ off: true }); assert.equal(await o.go(), true); assert.ok(!o.did.some((x) => /restart gloopy-host/.test(x))); assert.match(o.said.at(-1), /was left so/);
  const l = rig(); writeFileSync(l.paths.lock, String(process.ppid)); assert.equal(await l.go(""), false); assert.match(l.said[0], /running already/); writeFileSync(l.paths.lock, "999999999"); assert.equal(await l.go("", { nextHalf: () => true }), true, "one a power cut left does not count");
  const u = rig(); assert.equal(await u.go("", { uid: 1000 }), false); assert.match(u.said[0], /sudo/);
});

test("files changed by hand, or a folder that can't be brought up to date: it stays as it is, and the update takes a copy of its own", async () => {
  for (const over of [{ changed: " M coder/host/net.mjs\n M coder/host/install.sh" }, { detached: true }]) {
    const r = rig(over); let used = ""; assert.equal(await r.go("", { nextHalf: (was, src) => { used = src; return r.go(was); } }), true, r.said.join("\n")); assert.equal(used, r.paths.own); assert.equal(r.now(), NEW);
    assert.ok(r.did.includes("git clone --quiet --depth 1 --branch main " + URL_OF_IT + " " + r.paths.own + ".new")); assert.ok(!r.did.some((x) => /git -C \S+src (reset|checkout|stash|clean)/.test(x)));
    if (over.changed) assert.match(r.said.join("\n"), /changed by hand: coder\/host\/net\.mjs, coder\/host\/install\.sh\.\n +They stay as they are/); else assert.ok(r.did.some((x) => x.includes("pull")));
  }
  const none = rig(); rmSync(none.opt, { recursive: true }); assert.equal(await none.go("", { nextHalf: () => assert.fail("nothing to update") }), false); assert.match(none.said[0], /not installed/);
});
test("a host from before this, which can't lend memory: its own numbers count; the installer that stops early leaves the program and never brings an older one back", async () => {
  const r = rig({ oldHost: 16384 }); assert.equal(await r.go(), true, r.said.join("\n")); assert.equal(r.now(), NEW);
  const o = rig({ failAt: "install.sh" }); mkdirSync(join(o.opt + ".before", "coder", "host"), { recursive: true }); writeFileSync(join(o.opt + ".before", "coder", "host", "version"), "0"); assert.equal(await o.go(), false); assert.equal(o.now(), OLD);
});
test("the window is closed in the middle: the long half is a unit of its own; typed again, it is only watched; cut short, it says so", async () => {
  const r = rig(), start = []; let on = 0; const paths = r.paths;
  const run = async (cmd, args) => { const out = (s) => ({ out: s, err: "", code: 0 }); if (cmd === "systemd-run") { start.push(args); on = 3; return out(""); }
    if (cmd === "systemctl" && args[1] === "gloopy-update.service") { if (on > 0) { on--; writeFileSync(paths.words, "2 of 5\n3 of 5\n4 o".slice(0, on === 2 ? 7 : 99)); if (!on) { writeFileSync(paths.words, "2 of 5\n3 of 5\n4 of 5\nDone\n"); if (!r.cut) writeFileSync(paths.done, r.code ?? "0"); } } return out(on ? "active" : "inactive"); }
    if (cmd === "stat") return out("someone"); return out(args.includes("rev-parse") ? "abc" : ""); };
  assert.equal(await r.go("", { run }), true); assert.ok(start[0].includes("--unit=gloopy-update") && start[0].includes("--collect")); assert.deepEqual(start[0].slice(-3), [join(r.dir, "src", "coder", "host", "update.mjs"), "--from", "abc"]);
  assert.match(r.said.join("\n"), /goes on by itself, also when this window is closed/); assert.equal(r.said.join("\n").match(/^3 of 5$/gm).length, 1, "each line once"); assert.equal(r.said.at(-1).split("\n").at(-1), "Done"); assert.ok(!existsSync(paths.lock));
  on = 2; assert.equal(await r.go("", { run }), true); assert.equal(start.length, 1, "not started twice"); assert.match(r.said.join("\n"), /running already\. This is how far/);
  r.cut = true; assert.equal(await r.go("", { run }), false); assert.match(r.said.at(-1), /cut short.*type the same line again/); r.cut = false; r.code = "1"; assert.equal(await r.go("", { run }), false);
});
test("installing: the settings are read before anything is replaced; not from an older folder than the updates'; the next kernel beside the one in use", () => {
  const sh = file("../host/install.sh"), root = file("../host/image/build-rootfs.sh"); assert.ok(sh.indexOf('/opt/gloopy.new/coder/host/config.mjs') < sh.indexOf("mv /opt/gloopy /opt/gloopy.before") && sh.indexOf('[ -n "$logs" ]') < sh.indexOf("mv /opt/gloopy /opt/gloopy.before")); assert.equal(sh.match(/loadConfig\(\)/g).length, 1);
  assert.match(sh, /kept up to date from \$from, not from here/); assert.match(root, /kernel="\$to\/next\.vmlinux"/); assert.ok(root.indexOf('sync "$work/system.ext4"') < root.indexOf('mv "$work/system.ext4"') && root.indexOf('sync "$work/system.ext4"') > 0);
  assert.equal(windowsFreeGb(checkConfig({ windowsDisk: "/tmp" }), "Linux version 6.6 microsoft-standard-WSL2") > 0, true); assert.equal(windowsFreeGb(checkConfig({ windowsDisk: "/tmp" }), "Linux version 6.8 generic"), null); assert.equal(windowsFreeGb(checkConfig({ windowsDisk: "" }), "microsoft"), null);
  const h = (windowsGb) => healthOf({ config: checkConfig({}), status: {}, freeGb: 900, windowsGb }); assert.match(h(12).text, /NOT RIGHT[\s\S]*Windows' own disk has only 12 GB free/); assert.match(h(200).text, /900 GB free; Windows' own disk: 200 GB/);
});

// ── WHAT INSTALL AND THE UNITS SAY ──
test("installing keeps the program before, notes the project's folder and keeps logs small; every unit comes back by itself", () => {
  const sh = file("../host/install.sh"); assert.match(sh, /mv \/opt\/gloopy \/opt\/gloopy\.before/); assert.match(sh, /> \/etc\/gloopy\/source/); assert.match(sh, /SystemMaxUse=%sM/); assert.match(sh, /gloopy-tidy\.timer gloopy-host\.service >\/dev\/null/);
  const host = file("../host/systemd/gloopy-host.service"), net = file("../host/systemd/gloopy-net.service"), vm = file("../host/systemd/gloopy-vm@.service"); assert.match(host, /^Wants=gloopy-net\.service$/m); assert.match(host, /^StartLimitIntervalSec=0$/m); assert.match(host, /^Restart=always$/m); assert.match(net, /^Restart=on-failure$/m); assert.match(vm, /^Requires=gloopy-net\.service$/m);
  for (const u of UNITS) assert.ok(existsSync(new URL("../host/systemd/" + u, import.meta.url)), u);
  for (const f of ["../host/install.sh", "../host/image/build-rootfs.sh", "../host/image/guest/init"]) assert.equal(spawnSync("bash", ["-n", fileURLToPath(new URL(f, import.meta.url))]).status, 0, f);
  assert.match(file("../host/image/guest/init"), /e2fsck -p \/dev\/vdb \|\| \[ \$\? -lt 4 \] \|\| e2fsck -fy/); assert.match(file("../host/image/build-rootfs.sh"), /GLOOPY_NEXT:-\}" = 1 \]; then name next/);
});
test("the check says whether it starts by itself, whether the tunnel runs, and whether the signing key is there", async () => {
  const said = async (enabled, tunnel) => look({ config: checkConfig({ dataDir: temp() }), driver: { ready: async () => {} }, env: {}, run: async (c, a) => ({ out: a[0] === "is-enabled" ? enabled : a[0] === "is-active" ? tunnel : "", err: "", code: 0 }), fetchFn: async () => { throw new Error("off"); } });
  const one = (l, n) => l.find((x) => x.name === n), good = await said("enabled", "active"), bad = await said("disabled", "failed"); assert.equal(one(good, "Starts by itself").ok, true); assert.equal(one(good, "The tunnel").ok, true); assert.equal(one(bad, "Starts by itself").ok, false); assert.match(one(bad, "The tunnel").say, /systemctl restart cloudflared/);
  const f = join(temp(), "k.js"); writeFileSync(f, 'const AGENT_PUBLIC_KEY = "";\n'); assert.equal(keyThere(f), false); writeFileSync(f, 'const AGENT_PUBLIC_KEY = "abc";\n'); assert.equal(keyThere(f), true); assert.equal(keyThere(join(temp(), "none")), false);
});

// ── MATE'S COMPUTERS AND SIGNED CODE ──
const SERVICE = 'import http from "node:http"; const k = process.env.CODER_CONTROL_KEY; http.createServer((q, s) => { s.statusCode = q.headers["x-coder-key"] === k ? 200 : 403; s.end(\'{"busy":false}\'); }).listen(Number(process.env.CODER_PORT), "127.0.0.1");';
function mate(over = {}) {
  const dir = temp(), v = (n, text) => { mkdirSync(join(dir, n)); writeFileSync(join(dir, n, "server.mjs"), text); return { version: n, dir: join(dir, n), server: join(dir, n, "server.mjs") }; };
  const c = { image: "img", version: "img", failed: () => {}, bad: [], held: [], onTry(f) { c.try = f; }, tick: async () => {}, status: () => ({ version: c.version, image: "img" }), pick: (not) => (c.use && !(not && not.has(c.use.version)) ? c.use : null), hold: (x) => { c.held.push(x); return () => c.held.splice(c.held.indexOf(x), 1); } }; c.failed = (x) => c.bad.push(x);
  const own = v("img", SERVICE), box = { busy: false, idleMs: SWAP_IDLE_MS + 1 };
  const m = mateCode({ code: c, key: "K", env: { PATH: process.env.PATH, MATE_OWN: own.server }, says: join(dir, "says.json"), tryPort: 20000 + Math.floor(Math.random() * 20000), tryMs: 6000, fetchFn: (u, o) => (u.startsWith("http://127.0.0.1:8080") ? Promise.resolve(Response.json(box)) : fetch(u, o)), ...over });
  return { m, c, v, box, dir };
}
test("Mate's newer code is tried by a practice service of its own; code that does not start is said so, and one that can't be judged is not", async () => {
  const { c, v, m } = mate(); assert.ok(m); assert.equal(await c.try(v("good", SERVICE)), true); assert.equal(await c.try(v("bad", "process.exit(1)")), false);
  const d = mate(); writeFileSync(join(d.dir, "img", "server.mjs"), "process.exit(1)"); await assert.rejects(d.c.try(d.v("bad", "process.exit(1)")), /could start nothing/);
});
test("Mate moves to newer code only when nothing runs, nothing is unsaved and nobody asked for a while; what it runs is shown", async () => {
  const { m, c, v, box, dir } = mate(); assert.equal(m.next(), null); assert.equal(await m.look(), false, "nothing newer"); c.use = v("v2", SERVICE); c.version = "v2";
  for (const x of [{ busy: true }, { unsaved: 1 }, { background: 1 }, { untold: 1 }, { idleMs: 1000 }]) { const was = { ...box }; Object.assign(box, x); assert.equal(await m.look(), false, JSON.stringify(x)); for (const k of Object.keys(box)) delete box[k]; Object.assign(box, was); }
  assert.equal(await m.look(), true); assert.equal(m.next().version, "v2"); assert.deepEqual(c.held, ["v2"]); assert.equal(await m.look(), false, "it runs it already"); assert.deepEqual(codeSays(join(dir, "says.json")).code, { version: "v2", image: "img", running: { v2: 1 } }); assert.deepEqual(codeSays(join(dir, "none")), {});
});
test("new code that ends right after its start, twice: the one before it is used again and it is never tried again here", async () => {
  const { m, c, v } = mate(); c.use = v("v2", SERVICE); c.version = "v2"; m.next(); m.ended(100); assert.equal(m.next().version, "v2"); m.ended(100); assert.equal(m.next(), null, "the image's own"); assert.ok(c.bad.includes("v2")); assert.equal(await m.look(), false);
  const g = mate(); g.c.use = g.v("v2", SERVICE); g.m.next(); g.m.ended(100); g.m.next(); g.m.ended(60_000); g.m.next(); g.m.ended(100); assert.equal(g.m.next().version, "v2", "only one right after the other counts");
});
