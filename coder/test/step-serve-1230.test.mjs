// THE TOOL LINE'S RECORDS, KEPT AND SERVED (2026-12-30): the real Worker and the real machine service, for Coder and for a Mate in
// the cloud (the website and the phone apps read these; the desktop app's cloud chats too). The model is a list of answers.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as coder from "./fixtures/cloud-rig.mjs";
import * as mate from "./fixtures/mate-rig.mjs";
import { GLOOPY_ID } from "../src/coder-routes.mjs";
import { handleLive, LIVE_PATH } from "../src/coder-live.mjs";
import { wrongSteps } from "./fixtures/step-kit.mjs";

const { say, sleep } = coder;
const bash = (command, id) => say("", [{ id, type: "function", function: { name: "bash", arguments: JSON.stringify({ command, description: "Runs it" }) } }]);
const SIDES = [["Coder", coder], ["Mate", mate]];
const start = async (who, r) => { if (who === "Coder") return r.scratch(); await r.go("gloopy"); return GLOOPY_ID; };
const bare = (evs) => evs.filter((e) => ["user", "bash", "result", "text", "done"].includes(e.type));

for (const [who, side] of SIDES) test(who + ": a chat followed from the middle, and by a second device, gives each step once and in order; what is saved at the end is the same, word for word", async () => {
  const r = await side.rig();
  try {
    const id = await start(who, r); let n = 0;
    r.answer = () => [bash("echo one", "s1"), bash("cat no-such-file", "s2"), bash("echo three", "s3"), say("All done.")][Math.min(n++, 3)];
    let k = 0; r.hold = () => ++k > 2; // (held before its third step)
    assert.equal((await r.send(id, "go")).status, 200);
    await r.gate(1);
    const look = (since) => r.json("projects/" + id + "/state?since=" + since);
    const first = await look(0), again = await look(0), tail = await look(first.next - 2);
    assert.equal(first.running, true);
    assert.deepEqual(first.events, again.events, "a second device sees the same");
    assert.deepEqual(tail.events, first.events.slice(-2), "from the middle: only what is new");
    assert.equal((await look(first.next)).events.length, 0);
    r.open();
    const got = [...first.events]; let since = first.next, s;
    for (let i = 0; i < 300; i++) { s = await look(since); if (s.reload && !s.running) break; got.push(...(s.events || [])); since = s.next; if (!s.running) break; await sleep(20); }
    await r.until(id); await r.settle();
    const kept = r.events(id);
    assert.deepEqual(wrongSteps(kept), []);
    assert.deepEqual(kept.filter((e) => e.type === "result").map((e) => [e.id, e.code]), [["s1", 0], ["s2", 1], ["s3", 0]]);
    assert.deepEqual(bare(kept), bare(got), "what was followed is what is kept");
    const load = await r.json("projects/" + id);
    assert.deepEqual(bare(load.events), bare(kept), "and what a reload gives");
  } finally { r.stop(); }
});
for (const [who, side] of SIDES) test(who + ": nobody else is given a chat's steps, running or kept", async () => {
  const r = await side.rig();
  try {
    const id = await start(who, r); let n = 0;
    r.answer = () => [bash("echo only-mine", "s1"), say("Done.")][Math.min(n++, 1)];
    let k = 0; r.hold = () => ++k > 1;
    await r.send(id, "go"); await r.gate(1);
    const other = async () => { for (const p of ["projects/" + id + "/state?since=0", "projects/" + id]) { const x = await r.json(p, { user: "u2" }); assert.ok(!JSON.stringify(x).includes("only-mine"), JSON.stringify(x).slice(0, 300)); } };
    await other(); r.open(); await r.until(id); await other();
    assert.ok(JSON.stringify(r.events(id)).includes("only-mine"));
  } finally { r.stop(); }
});
for (const [who, side] of SIDES) test(who + ": a save that broke off after the steps were kept is made again without a step twice", async () => {
  const r = await side.rig();
  try {
    const id = await start(who, r); let n = 0;
    r.answer = () => [bash("echo one", "s1"), say("Done.")][Math.min(n++, 1)];
    const at = (f) => "coder/u1/" + id + "/" + f, put = r.bucket.put; let broke = 0;
    r.bucket.put = async function (k, v, o) { if (!broke && k === at("meta.json") && r.bucket.m.has(at("events.json")) && /"s1"/.test(r.bucket.m.get(at("events.json")).text)) { broke++; throw new Error("the store did not answer"); } return put.call(this, k, v, o); };
    await r.send(id, "go");
    for (let i = 0; i < 200 && !broke; i++) { await r.state(id).catch(() => null); await sleep(20); }
    assert.equal(broke, 1);
    // (The machine hands its end out again once the first asker had it for long enough: its clock alone goes on.)
    const real = Date.now; Date.now = () => real() + (/container\/server\.mjs/.test(String(new Error().stack).split("\n")[2]) ? 20 * 60_000 : 0);
    try { await r.until(id); } finally { Date.now = real; }
    assert.notEqual(r.meta(id).status, "running");
    const kept = r.events(id);
    assert.deepEqual(wrongSteps(kept), []);
    assert.equal(kept.filter((e) => e.type === "user").length, 1);
  } finally { r.stop(); }
});
for (const whole of [false, true]) test("Mate: its computer " + (whole ? "sleeps or stops" : "starts its service again") + " in the middle of a step: the step is kept, once, with an honest end", async () => {
  let r, go; // (The machine sends its steps as it works, as in life.)
  r = await mate.rig({ service: { liveFetch: async (u, o) => (new URL(String(u)).pathname === LIVE_PATH ? handleLive(new Request(String(u), o), { ...r.env }, { fetchFn: r.deps.fetchFn }) : new Response("{}", { status: 404 })) } });
  r.env.CODER_PUBLIC_URL = "https://gofarther.dev";
  try {
    const id = await start("Mate", r); let n = 0;
    r.answer = () => [bash("echo one", "s1"), bash("sleep 4", "s2"), say("Done.")][Math.min(n++, 2)];
    await r.send(id, "go");
    for (let i = 0; i < 300; i++) { const s = await r.state(id); if ((s.events || []).some((e) => e.id === "s2")) { go = true; break; } await sleep(20); }
    await sleep(1500); // (what it sent as it went has arrived)
    assert.ok(go, "it works on its second step");
    await r.crash({ whole }); await r.until(id); await r.settle();
    const kept = r.events(id);
    assert.deepEqual(wrongSteps(kept), []);
    const last = kept.find((e) => e.type === "result" && e.id === "s2");
    assert.ok(last, JSON.stringify(kept)); assert.notEqual(last.code, 0); assert.match(last.output, /Cut off before it finished/);
    assert.equal(kept.find((e) => e.type === "result" && e.id === "s1").output, "one");
    assert.ok(kept.some((e) => e.type === "error" || e.type === "interrupted"), "and the chat says so");
  } finally { r.stop(); }
});
