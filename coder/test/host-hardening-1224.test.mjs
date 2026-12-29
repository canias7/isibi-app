// THE HOST AGAINST SOMEBODY HOSTILE (2026-12-24): anybody can have a computer and run anything in it, and anybody can find the
// tunnel's address. The rules themselves are tried in real networks when this runs as root on Linux with nft and ip.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { signAsk, checkAsk, checkAskHead, checkAnswer, TO_HOST, TO_WORKER } from "../src/gloopy-link.mjs";
import { checkConfig, DEFAULTS } from "../host/config.mjs";
import { makePool, HELD_MOST_MS } from "../host/pool.mjs";
import { memoryStore } from "../host/store.mjs";
import { makeServer, BODY_MAX, ACCOUNT_OPEN } from "../host/server.mjs";
import { readUpTo, untilWell } from "../host/run.mjs";
import { rules, limitRules, homeAddress, homeRules, putHome, setupSteps, rulesId, NFT } from "../host/net.mjs";
import { bootCalls, linkLimits, readPlain, putPlain, microvmDriver } from "../host/driver-microvm.mjs";
import { look } from "../host/check.mjs";
import { askBusy, myAddress } from "../host/main.mjs";
import { bodyUpTo } from "../src/host-cloud.mjs";

const SECRET = "test-only-secret-".repeat(3), temp = () => mkdtempSync(join(tmpdir(), "gl-hard-"));
const read = (f) => readFileSync(new URL("../host/" + f, import.meta.url), "utf8");
const listen = async (f) => { const s = http.createServer(f); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { url: "http://127.0.0.1:" + s.address().port, stop: () => { s.closeAllConnections(); s.close(); } }; };
const pool = (over = {}) => ({ peek: () => null, look: () => ({}), sweep: async () => {}, eraseAccount: async () => ({ ok: true }), async get() { throw new Error("not asked"); }, ...over });
async function door(p) { const s = makeServer({ pool: p, secret: SECRET, started: Date.now() - 1000 }); await new Promise((ok) => s.listen(0, "127.0.0.1", ok)); return { s, port: s.address().port, url: "http://127.0.0.1:" + s.address().port, stop: () => { s.closeAllConnections(); s.close(); } }; }
const askDoor = async (d, path, body = "{}", account = "ann") => { const h = await signAsk(SECRET, TO_HOST, { method: "POST", path, account, body }); const r = await fetch(d.url + path, { method: "POST", headers: h, body }); const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, state: r.headers.get("x-gl-state"), text: b.toString().slice(0, 200), own: await checkAnswer(SECRET, TO_HOST, { nonce: h["x-gl-nonce"], status: r.status, headers: r.headers, body: b }) }; };

test("a stranger's request is refused from its headers alone, before its body has come", async () => {
  const d = await door(pool());
  try {
    const got = await new Promise((ok, fail) => {
      const r = http.request({ port: d.port, method: "POST", path: "/v1/coder/box/turn", headers: { "content-length": BODY_MAX, "x-gl-account": "ann", "x-gl-at": String(Date.now()), "x-gl-nonce": "a".repeat(32), "x-gl-hash": "b".repeat(64), "x-gl-sig": "c".repeat(64) } }, (res) => { res.resume(); ok(res.statusCode); });
      r.on("error", fail); r.write("only the first words of it"); setTimeout(() => fail(new Error("it waited for the body")), 3000).unref();
    });
    assert.equal(got, 401);
  } finally { d.stop(); }
  const ask = { method: "POST", path: "/x", body: "{}" }, headers = await signAsk(SECRET, TO_HOST, { ...ask, account: "ann" });
  assert.equal((await checkAskHead(SECRET, TO_HOST, { method: "POST", path: "/x", headers })).ok, true);
  assert.equal((await checkAskHead(SECRET, TO_HOST, { method: "POST", path: "/y", headers })).ok, false); assert.equal((await checkAskHead(SECRET, TO_WORKER, { method: "POST", path: "/x", headers })).ok, false);
  assert.equal((await checkAsk(SECRET, TO_HOST, { ...ask, body: "[]", headers })).ok, false, "the body still counts");
});

test("a computer's answer without an end is cut off, signed as an error, and one account's requests don't use up the door", async () => {
  const chunk = Buffer.alloc(1 << 20); let sent = 0;
  const box = await listen((q, res) => { if (q.url === "/hang") return; const go = () => { while (!res.destroyed && res.write(chunk)) sent++; }; res.on("drain", go); res.on("error", () => {}); go(); });
  const p = pool({ async get() { return { ok: true, url: box.url, key: "k", end() {} }; } }), d = await door(p);
  try {
    const a = await askDoor(d, "/v1/coder/box/big");
    assert.deepEqual([a.status, a.own], [502, true]); assert.match(a.text, /too long/); assert.ok(sent < 200, "it stopped reading: " + sent + " MB");
    const open = Array.from({ length: ACCOUNT_OPEN }, () => askDoor(d, "/v1/coder/box/hang").catch(() => null));
    await new Promise((ok) => setTimeout(ok, 500));
    const more = await askDoor(d, "/v1/coder/box/hang"); assert.deepEqual([more.status, more.state, more.own], [503, "waiting", true]);
    assert.equal((await askDoor(d, "/v1/erase", "{}", "bob")).status, 200, "another account goes on");
    box.stop(); await Promise.all(open);
  } finally { box.stop(); d.stop(); }
});

test("what answers inside a computer can't send this program somewhere else, nor fill its memory", async () => {
  let reached = 0;
  const home = await listen((q, res) => { reached++; res.end('{"ok":true}'); });
  const evil = await listen((q, res) => { if (q.url === "/long/busy") { const go = () => { while (!res.destroyed && res.write(Buffer.alloc(65536, 32))) { /* on and on */ } }; res.on("drain", go); res.on("error", () => {}); return go(); } res.writeHead(307, { location: home.url + "/reboot" }); res.end(); });
  try {
    assert.equal(await askBusy({ url: evil.url, key: "k" }), null); assert.equal(await askBusy({ url: evil.url + "/long", key: "k" }), null);
    await assert.rejects(untilWell(evil.url, { ms: 300 }));
    const dir = temp(); mkdirSync(join(dir, "vm", "1"), { recursive: true });
    const d = microvmDriver(checkConfig({ dataDir: dir, runDir: dir }), { run: async () => ({ code: 3, out: "" }), fetchFn: (u, o) => fetch(evil.url, o) });
    await d.close({ slot: 1, name: "x", key: "k" }); await assert.rejects(d.probe({ slot: 1, key: "k" }, []));
    assert.equal(reached, 0);
  } finally { home.stop(); evil.stop(); }
  assert.equal(await readUpTo((async function* () { yield Buffer.alloc(5); yield Buffer.alloc(6); })(), 10), null); assert.equal((await readUpTo(null, 10)).length, 0);
});

test("a link or a pipe put in a computer's folder is not followed, nor waited on; written files take its place", () => {
  const dir = temp(), theirs = join(dir, "another-disk"); writeFileSync(theirs, "precious");
  symlinkSync(theirs, join(dir, "settings.img")); spawnSync("mkfifo", [join(dir, "snap.json")]);
  assert.throws(() => readPlain(join(dir, "settings.img"))); assert.throws(() => readPlain(join(dir, "snap.json")), /plain file/);
  putPlain(join(dir, "settings.img"), "new"); putPlain(join(dir, "snap.json"), "{}");
  assert.equal(readFileSync(theirs, "utf8"), "precious"); assert.equal(readPlain(join(dir, "settings.img")), "new"); assert.equal(readPlain(join(dir, "snap.json")), "{}");
  assert.equal(readdirSync(dir).length, 3, "nothing left beside them");
});
test("the disk of a computer is never another file through a link", async () => {
  const dir = temp(), at = join(dir, "vm", "1"); mkdirSync(at, { recursive: true }); const theirs = join(dir, "theirs"); writeFileSync(theirs, "x"); symlinkSync(theirs, join(at, "disk.ext4"));
  const d = microvmDriver(checkConfig({ dataDir: dir, runDir: dir }), { run: async () => ({ code: 0, out: "" }) });
  await assert.rejects(d.create({ name: "gl-1", slot: 1, diskGb: 5 })); assert.equal(readFileSync(theirs, "utf8"), "x");
});

function rig(free = 500) {
  const r = { t: 1_800_000_000_000, free, used: {}, busy: {}, log: [], on: new Set(), store: memoryStore() };
  const off = (how) => async (m) => { r.log.push(how + " " + m.account); r.on.delete(m.name); };
  const driver = { refuse: () => "", image: () => "s", async create() {}, async start(m) { r.on.add(m.name); return { url: "http://127.0.0.1:1" }; }, sleep: off("sleep"), close: off("close"), kill: off("kill"), async alive(m) { return r.on.has(m.name); }, usedGb: (m) => r.used[m.account] || 0 };
  r.pool = makePool({ config: checkConfig({}), driver, store: r.store, freeDiskGb: async () => r.free, askBusy: async ({ key }) => r.busy[Object.values(r.store.data.machines).find((m) => m.key === key).account] || { working: 0 }, now: () => r.t });
  r.use = async (a) => { const x = await r.pool.get(a, { waitMs: 100 }); if (x.ok) x.end(); return x; };
  return r;
}
test("a computer that says for ever that it is busy is put to sleep after the longest anything may take; one the website asks stays", async () => {
  const r = rig(); await r.use("liar"); await r.use("ann");
  for (const a of ["liar", "ann"]) r.busy[a] = { working: 1, workingMs: 1 };
  for (let i = 0; i < 30; i++) { r.t += 60 * 60_000; await r.use("ann"); await r.pool.sweep(); if (r.t - 1_800_000_000_000 < HELD_MOST_MS) assert.deepEqual(r.log, []); }
  assert.deepEqual(r.log, ["sleep liar"]); assert.equal((await r.use("liar")).ok, true, "it wakes again when it is asked for");
});
test("the disk nearly full: the computer that filled it is closed and waits for room; the others go on and wake", async () => {
  const r = rig(); r.used.bad = 1; await r.use("bad"); await r.use("ann"); r.busy.bad = { working: 1, workingMs: 1 };
  r.free = 19; r.used.bad = 1.5; await r.pool.sweep(); assert.deepEqual(r.log, [], "nobody took much");
  r.used.bad = 45; r.used.ann = 1.2; await r.pool.sweep(); assert.deepEqual(r.log, ["close bad"]);
  assert.equal((await r.use("bad")).why, "disk"); assert.equal((await r.use("ann")).ok, true);
  r.free = 60; assert.equal((await r.use("bad")).ok, true);
});

test("each computer's part of the line: sizes, off with 0, and wrong ones refused", () => {
  const l = linkLimits(checkConfig({ uploadMbps: 8 }));
  assert.equal(l.tx_rate_limiter.bandwidth.size, 1_000_000); assert.equal(l.tx_rate_limiter.bandwidth.refill_time, 1000); assert.ok(l.tx_rate_limiter.ops.size > 0); assert.equal(l.rx_rate_limiter.bandwidth.size, DEFAULTS.downloadMbps * 125_000);
  assert.deepEqual(linkLimits({}), {}); assert.throws(() => checkConfig({ uploadMbps: -1 }), /uploadMbps/);
  const eth = bootCalls({ slot: 1, cpus: 1, memoryMb: 512 }, { kernel: "k", system: "s", dir: "/d", limits: checkConfig({}) }).find((x) => x[1].startsWith("/network"))[2];
  assert.ok(eth.tx_rate_limiter && eth.rx_rate_limiter);
});

test("the home's own address: only a public one is taken, and it is put in the rules alone", async () => {
  assert.equal(homeAddress("fl=1\nip=9.8.7.6\nts=1\n"), "9.8.7.6");
  for (const x of ["ip=192.168.1.4", "ip=100.64.3.2", "ip=2a00::1", "ip=9.8.7.6 }; flush ruleset", "ip=999.1.1.1", ""]) assert.equal(homeAddress(x), "", x);
  assert.equal(homeRules("9.8.7.6"), "flush set inet gloopy home\nadd element inet gloopy home { 9.8.7.6 }\n");
  const s = await listen((q, res) => res.end(q.url === "/cdn-cgi/trace" ? "ip=9.8.7.6\n" : "no")); try { assert.equal(homeAddress(await myAddress(s.url)), "9.8.7.6"); } finally { s.stop(); }
});
test("the limits are a table of their own, after the walls, and a machine that can't load them still gets the walls", () => {
  const steps = setupSteps({ slots: 1, driver: "microvm", runDir: "/run/gloopy", limits: limitRules({}) });
  assert.equal(steps[0][2], rules()); assert.equal(steps[1][3].soft, true); assert.ok(steps.filter((x) => x !== steps[1]).every((x) => !x[3])); assert.ok(steps[1][1][1].includes(rulesId(limitRules({}))));
  assert.ok(!/ct count|limit rate/.test(limitRules({ openConnections: 0, newConnections: 0 })));
  for (const p of ["22", "80", "443", "465", "587", "3306", "5432", "6379", "27017"]) assert.ok(!limitRules().match(/dport \{([^}]*)\}/g).join().split(/[ ,{}]+/).includes(p), p + " stays open");
});

const nets = () => process.platform === "linux" && process.getuid() === 0 && spawnSync("ip", ["netns", "add", "gltest-try"]).status === 0 && (spawnSync("ip", ["netns", "del", "gltest-try"]), spawnSync("unshare", ["-n", ...NFT.flat()], { input: rules() + limitRules() }).status === 0);
test("the rules, for real: out to the internet; not the home, private addresses, mail, file sharing, nor more connections than allowed", { skip: !nets() && "needs root, ip and nft" }, () => {
  const id = "gt" + process.pid, dir = temp(); writeFileSync(join(dir, "walls"), rules()); writeFileSync(join(dir, "limits"), limitRules({ openConnections: 30, newConnections: 50 })); writeFileSync(join(dir, "home"), homeRules("9.8.7.6"));
  writeFileSync(join(dir, "try.cjs"), 'const n=require("net");const one=(x)=>new Promise((ok)=>{const [h,p]=x.split(":"),s=n.connect(p,h);s.setTimeout(700,()=>{s.destroy();ok(0)});s.on("connect",()=>{s.destroy();ok(1)});s.on("error",()=>ok(0))});(async()=>{const r=await Promise.all(process.argv.slice(2).map(one));await new Promise((ok)=>setTimeout(ok,300));let o=0;for(let i=0;i<45;i++)n.connect(80,"8.8.4.4").on("connect",()=>o++).on("error",()=>{});setTimeout(()=>{console.log(JSON.stringify([r,o]));process.exit()},800)})()');
  writeFileSync(join(dir, "serve.cjs"), 'for(const p of [80,445,25])require("net").createServer((s)=>s.on("error",()=>{})).listen(p,"0.0.0.0")');
  const r = spawnSync("bash", ["-euc", `
    H=${id}h; G=${id}g; N=${id}n; P=""; trap 'kill $P 2>/dev/null; for x in $H $G $N; do ip netns del $x 2>/dev/null; done' EXIT
    for x in $H $G $N; do ip netns add $x; ip -n $x link set lo up; done
    ip link add gl-t1 netns $H type veth peer name eth0 netns $G; ip link add up0 netns $H type veth peer name eth0 netns $N
    ip -n $H addr add 10.201.1.1/30 dev gl-t1; ip -n $H link set gl-t1 up; ip -n $H addr add 100.99.0.1/24 dev up0; ip -n $H link set up0 up; ip netns exec $H sysctl -qw net.ipv4.ip_forward=1; ip -n $H route add default via 100.99.0.2
    ip -n $G addr add 10.201.1.2/30 dev eth0; ip -n $G link set eth0 up; ip -n $G route add default via 10.201.1.1
    ip -n $N addr add 100.99.0.2/24 dev eth0; ip -n $N link set eth0 up; for a in 8.8.4.4 9.8.7.6 192.168.1.1; do ip -n $N addr add $a/32 dev lo; done
    ip netns exec $H nft -f "$1/walls"; ip netns exec $H nft -f "$1/limits"; ip netns exec $H nft -f "$1/home"; ip netns exec $H nft -f "$1/home"
    ip netns exec $N node "$1/serve.cjs" & P=$!; sleep 1
    ip netns exec $G node "$1/try.cjs" 8.8.4.4:80 9.8.7.6:80 192.168.1.1:80 8.8.4.4:445 8.8.4.4:25 10.201.1.1:80`, "sh", dir], { encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 0, r.stderr); const [to, open] = JSON.parse(r.stdout); assert.deepEqual(to, [1, 0, 0, 0, 0, 0]); assert.ok(open > 0 && open <= 30, "open at once: " + open);
});

test("the rules gone from this machine while the host runs come back with the home's address, for real; there already, only the address is put in", { skip: !nets() && "needs root, ip and nft" }, async () => {
  const ns = "gr" + process.pid, asked = [], nft = ["ip", ["netns", "exec", ns, "sh", "-c", "cat | nft -f -"]];
  const run = async (c, a, o) => { asked.push(o.input.length); const r = spawnSync(c, a, { input: o.input, encoding: "utf8" }); if (r.status) throw new Error(r.stderr); };
  const now = () => spawnSync("ip", ["netns", "exec", ns, "nft", "list", "ruleset"], { encoding: "utf8" }).stdout;
  spawnSync("ip", ["netns", "add", ns]);
  try {
    assert.equal(await putHome("9.8.7.6", { run, nft }), true); assert.match(now(), /set home[^}]*\{ 9\.8\.7\.6 \}/); assert.match(now(), /tcp dport 25 counter/); assert.match(now(), /table inet gloopy_limits/);
    asked.length = 0; assert.equal(await putHome("9.8.7.7", { run, nft }), false); assert.equal(asked.length, 1); assert.match(now(), /\{ 9\.8\.7\.7 \}/); assert.doesNotMatch(now(), /9\.8\.7\.6/);
  } finally { spawnSync("ip", ["netns", "del", ns]); }
});

test("what the services may touch: not Windows' disks or programs, the inside's words don't fill the journal, and a computer can't make computers", async () => {
  const vm = read("systemd/gloopy-vm@.service"), host = read("systemd/gloopy-host.service"), sh = read("install.sh");
  assert.match(vm, /InaccessiblePaths=-\/mnt -\/run\/WSL/); assert.match(host, /InaccessiblePaths=-\/run\/WSL/); assert.match(vm, /LogRateLimitBurst=\d+/); assert.match(host, /MemoryMax=/);
  // The home's address is looked up by name: on WSL the file that says where to ask is under /mnt, which is otherwise hidden.
  const home = readFileSync(new URL("../host/systemd/gloopy-home.service", import.meta.url), "utf8");
  assert.match(home, /^TemporaryFileSystem=\/mnt$/m); assert.match(home, /^BindReadOnlyPaths=-\/mnt\/wsl\/resolv\.conf$/m); assert.doesNotMatch(home, /^InaccessiblePaths=.*\/mnt/m);
  const weight = (u) => Number(/CPUWeight=(\d+)/.exec(u)[1]); assert.ok(weight(vm) < 100 && weight(host) > 100);
  assert.match(sh, /kvm_intel nested=0.*kvm_amd nested=0/); assert.match(sh, /gloopy-home\.service.*gloopy-home\.timer/);
  const dir = temp(), config = checkConfig({ dataDir: dir, runDir: dir }), go = async (nested) => Object.fromEntries((await look({ config, driver: { ready: async () => {}, image: () => "x" }, env: {}, uid: 0, secretsText: () => "", freeGb: () => 500, kvmNested: () => nested, run: async (c, a) => ({ out: c === "nft" ? "set home {\n elements = { 9.8.7.6 }\n}" : "" }), fetchFn: async () => new Response("") })).map((x) => [x.name, x]));
  let by = await go("Y\n"); assert.equal(by["No virtualization inside a computer"].ok, false); assert.equal(by["Limits on connections"].ok, false); assert.equal(by["The home's own address"].ok, true); assert.ok(!by["The home's own address"].say.includes("9.8.7.6"));
  writeFileSync(join(dir, "net-limits"), rulesId(limitRules(config))); by = await go("N\n"); assert.equal(by["No virtualization inside a computer"].ok, true); assert.equal(by["Limits on connections"].ok, true);
});

test("the website reads no more of a stranger's tick than a tick can have", async () => {
  let pulled = 0;
  const endless = new ReadableStream({ pull(c) { pulled++; c.enqueue(new Uint8Array(1000)); } });
  assert.equal(await bodyUpTo(new Request("https://x/", { method: "POST", body: endless, duplex: "half" }), 5000), null); assert.ok(pulled < 20);
  assert.equal(await bodyUpTo(new Request("https://x/", { method: "POST", body: "abc", headers: { "content-length": "999999" } }), 5000), null);
  assert.equal(new TextDecoder().decode(await bodyUpTo(new Request("https://x/", { method: "POST", body: "abc" }), 5000)), "abc");
});

test("HH14 Firecracker comes from its project's release, checked by its checksums before it is put in place, and the one before is kept", async () => {
  const { spawnSync } = await import("node:child_process"), { mkdtempSync, writeFileSync, readFileSync, chmodSync, existsSync } = await import("node:fs"), { join } = await import("node:path"), { tmpdir } = await import("node:os");
  const file = new URL("../host/image/firecracker.sh", import.meta.url).pathname, sh = readFileSync(file, "utf8");
  assert.match(sh, /^version=1\.(19|[2-9]\d)\.\d+ /m); assert.equal((sh.match(/=[0-9a-f]{64}$/gm) || []).length, 2);
  assert.match(readFileSync(new URL("../host/image/build-rootfs.sh", import.meta.url), "utf8"), /\/firecracker\.sh"/);
  // (A curl that brings something else: nothing changes. No internet needed.)
  const d = mkdtempSync(join(tmpdir(), "fc-")), at = join(d, "firecracker");
  writeFileSync(at, "#!/bin/sh\necho old\n"); chmodSync(at, 0o755); writeFileSync(join(d, "curl"), "#!/bin/sh\nfor a; do last=$a; done; echo other > \"$last\"\n"); chmodSync(join(d, "curl"), 0o755);
  const go = (...a) => spawnSync("bash", [file, ...a], { env: { ...process.env, PATH: d + ":" + process.env.PATH, FIRECRACKER_AT: at }, encoding: "utf8" });
  const r = go(); assert.equal(r.status, 1); assert.match(r.stderr, /not the file expected/); assert.match(readFileSync(at, "utf8"), /old/); assert.equal(existsSync(at + ".before"), false);
  assert.equal(go("--back").status, 1, "nothing to go back to");
  writeFileSync(at + ".before", "#!/bin/sh\necho earlier\n"); chmodSync(at + ".before", 0o755);
  const b = go("--back"); assert.equal(b.status, 0); assert.equal(b.stdout.trim(), "earlier");
});

test("going to sleep has room to write the memory down, and the check says NO when a sleep was not kept", async () => {
  const line = read("install.sh").split("\n").find((l) => l.includes("MemoryMax=%sM")).split(" > ")[0];
  const made = spawnSync("bash", ["-c", "memory=16768; cpus=4; " + line], { encoding: "utf8" }).stdout, mb = (k) => Number(new RegExp(k + "=(\\d+)M").exec(made)[1]);
  assert.ok(mb("MemoryHigh") >= 16384 + 1024 && mb("MemoryMax") >= mb("MemoryHigh") + 2048, made);
  const { bootCheck } = await import("../host/check.mjs"), { createServer } = await import("node:http");
  const srv = createServer((q, s) => { s.statusCode = q.headers["x-coder-key"] ? 200 : 403; s.end("{}"); }); await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const dir = temp(), config = checkConfig({ dataDir: dir, runDir: dir, machines: { coder: false } }), url = "http://127.0.0.1:" + srv.address().port;
  try {
    for (const [how, want] of [["as it was", true], ["from its disk", false]]) {
      let n = 0; const driver = { create: async () => {}, start: async () => ({ url, how: n++ ? how : "" }), image: () => "x", probe: async (m, to) => to.map((_, i) => i === to.length - 1), sleep: async () => {}, alive: async () => false, kill: async () => {}, remove: async () => {} };
      const out = await bootCheck({ config, driver }); assert.equal(out.find((x) => x.name === "Wake").ok, want); assert.ok(out.filter((x) => x.name !== "Wake").every((x) => x.ok), JSON.stringify(out));
    }
  } finally { srv.close(); }
});

test("the next computer in a place answers its first request: no connection is kept from the one before it, which is dead", async () => {
  // (The second practice computer of an update, 2026-12-29: up within the few seconds a connection is kept, and its first request failed.)
  const { createServer: tcp, connect } = await import("node:net");
  const box = (r) => http.createServer((q, s) => { q.resume(); q.on("end", () => s.end(JSON.stringify([r]))); }), one = box("one"), two = box("two");
  for (const s of [one, two]) await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  let up = one; // (one address; what a computer that is gone had open is refused at its next word)
  const place = tcp((c) => { const mine = up, u = connect(mine.address().port, "127.0.0.1"); c.on("data", (d) => (up === mine ? u.write(d) : c.resetAndDestroy())); u.on("data", (d) => c.write(d)); u.on("end", () => c.end()); for (const x of [c, u]) x.on("error", () => {}); c.on("close", () => u.destroy()); });
  await new Promise((ok) => place.listen(0, "127.0.0.1", ok));
  const dir = mkdtempSync(join(tmpdir(), "gl-next-")), at = "http://127.0.0.1:" + place.address().port;
  const d = microvmDriver(checkConfig({ dataDir: dir, runDir: dir }), { run: async () => ({ code: 0, out: "" }), fetchFn: (u, o) => fetch(at + new URL(u).pathname, o) });
  try {
    assert.deepEqual(await d.probe({ slot: 1, key: "k" }, []), ["one"]); await new Promise((ok) => setTimeout(ok, 50));
    up = two; assert.deepEqual(await d.probe({ slot: 1, key: "k" }, []), ["two"]);
  } finally { place.close(); for (const s of [one, two]) { s.closeAllConnections(); s.close(); } rmSync(dir, { recursive: true, force: true }); }
});
