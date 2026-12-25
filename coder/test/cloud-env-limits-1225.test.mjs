// CLOUD ENVIRONMENTS AT THEIR LIMITS (2026-12-25): every setting at its limit, one below and one above, wrong kinds of value, and two
// changes at the same moment, through the Worker's real routes. No AI, no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rig } from "./fixtures/cloud-rig.mjs";
import { markUsed } from "../src/coder-environments.mjs";
import { parseEnv, toEnv } from "../container/coder-secrets.mjs";

const as = (r, user = "u1") => (p, method = "GET", body) => r.json(p, { user, method, body });
const key = (host, value = "k-" + host) => ({ name: host, hosts: [host], headers: [{ name: "Authorization", prefix: "Bearer", value }] });

test("names: 1 to 64 characters, any language, no two alike; what is wrong is said and changes nothing", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    for (const name of ["a", "n".repeat(63), "m".repeat(64), "  spaces around  ", "Ünï çødé", "متجر", "日本語の環境", "🚀 launch"]) {
      const x = await me("environments", "POST", { name }); assert.equal(x.status, 200, name + " " + x.error); assert.equal(x.environment.name, name.trim());
      assert.equal((await me("environments/" + x.environment.id)).status, 200, "its address works: " + x.environment.id);
    }
    const before = (await me("environments")).environments.length;
    for (const name of ["", "   ", "n".repeat(65), "a<b", "a>b", "two\nlines", "tab\there", undefined, null, "M".repeat(64), "SPACES AROUND"]) {
      const x = await me("environments", "POST", { name }); assert.ok(x.status === 400 || x.status === 409, JSON.stringify(name)); assert.ok(x.error.length > 10);
    }
    for (const body of [null, [], "text", 7]) assert.equal((await me("environments", "POST", body)).status, 400);
    assert.equal((await me("environments")).environments.length, before, "nothing was made");
  } finally { r.stop(); }
});

test("30 environments, not 31, also when many are made at once; archiving one makes room, and it comes back only while there is room", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    for (let i = 0; i < 26; i++) assert.equal((await me("environments", "POST", { name: "E" + i })).status, 200);
    const last = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => me("environments", "POST", { name: "Last " + i })));
    assert.deepEqual(last.map((x) => x.status).sort(), [200, 200, 200, 409, 409, 409], "three were free");
    const list = (await me("environments")).environments; assert.equal(list.length, 30);
    for (const x of last.filter((y) => y.status === 200)) assert.ok(list.some((e) => e.id === x.environment.id), "each one said to be made is there");
    assert.match(last.find((x) => x.status === 409).error, /30 environments/);
    const gone = list[5].id; assert.equal((await me("environments/" + gone, "POST", { archive: true })).environments.length, 29);
    assert.equal((await me("environments", "POST", { name: "In its place" })).status, 200);
    const back = await me("environments/" + gone, "POST", { archive: false }); assert.equal(back.status, 409); assert.match(back.error, /Archive one first/);
    assert.equal((await me("environments")).environments.length, 30);
  } finally { r.stop(); }
});

test("two changes at the same moment are both kept: two made, one renamed while a message is sent, two keys, a key and the settings", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    const two = await Promise.all([me("environments", "POST", { name: "One" }), me("environments", "POST", { name: "Two" })]);
    assert.deepEqual((await me("environments")).environments.map((e) => e.name).sort(), ["Default", "One", "Two"]);
    const same = await Promise.all([me("environments", "POST", { name: "Same" }), me("environments", "POST", { name: "same" })]);
    assert.deepEqual(same.map((x) => x.status).sort(), [200, 409], "one name, one environment");
    const id = two[0].environment.id;
    await Promise.all([markUsed(r.bucket, "u1", "default", "ana/shop"), me("environments/" + id, "POST", { name: "Renamed" }), markUsed(r.bucket, "u1", id, "ana/other")]);
    const list = (await me("environments")).environments;
    assert.equal(list.find((e) => e.id === id).name, "Renamed"); assert.deepEqual(list.find((e) => e.id === id).repos, ["ana/other"]); assert.deepEqual(list[0].repos, ["ana/shop"]);
    // Its settings.
    const all = await Promise.all([me("environments/" + id + "/secret", "POST", key("a.example.com")), me("environments/" + id + "/secret", "POST", key("b.example.com")), me("environments/" + id, "POST", { varsText: "COLOR=blue" }), me("environments/" + id, "POST", { script: "echo hi" })]);
    assert.deepEqual(all.map((x) => x.status), [200, 200, 200, 200]);
    const e = (await me("environments/" + id)).environment;
    assert.deepEqual(e.secrets.map((s) => s.host).sort(), ["a.example.com", "b.example.com"]); assert.equal(e.varsText, "COLOR=blue"); assert.equal(e.script, "echo hi");
    // From the card in a chat, at the same moment as the page.
    const chat = (await me("projects", "POST", { scratch: true, envId: id })).project.id;
    await Promise.all([me("projects/" + chat + "/secret", "POST", { host: "c.example.com", value: "card-key-1" }), me("environments/" + id + "/secret", "POST", key("d.example.com"))]);
    assert.equal((await me("environments/" + id)).environment.secrets.length, 4);
  } finally { r.stop(); }
});

test("variables: 50 of them, names to 64, values to 4000, 100,000 characters in all; one more of each is refused and named", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    const save = (varsText) => me("environments/default", "POST", { varsText }), now = async () => (await me("environments/default")).environment.varsText;
    const fifty = Array.from({ length: 50 }, (_, i) => "V" + i + "=" + i).join("\n");
    assert.equal((await save(fifty)).status, 200); assert.equal((await now()).split("\n").length, 50);
    assert.match((await save(fifty + "\nV50=x")).error, /at most 50/); assert.equal((await now()).split("\n").length, 50, "what was saved stays");
    for (const n of [3999, 4000]) { assert.equal((await save("LONG=" + "x".repeat(n))).status, 200, n + " characters"); assert.equal((await now()).length, n + 5, "whole"); }
    const over = await save("LONG=" + "x".repeat(4001)); assert.equal(over.status, 400); assert.match(over.error, /LONG is too long \(at most 4000/);
    assert.equal((await save("N".repeat(64) + "=1")).status, 200); assert.match((await save("N".repeat(65) + "=1")).error, /name is too long/);
    const pad = (n) => "A=1\n#" + "c".repeat(n - 5); assert.equal((await save(pad(100_000))).status, 200); assert.equal((await save(pad(100_001))).status, 413);
    assert.equal((await save("")).environment.varsText, ""); assert.equal((await save(null)).environment.varsText, "");
    assert.match((await save("GOOD=1\nnot a variable\nB=2")).error, /not a variable/); assert.match((await save("9LIVES=1")).error, /9LIVES/);
    // What is typed comes back as it was: quotes of both kinds, a hash, spaces, several lines, other languages.
    const hard = { Q: "it's \"both\"", HASH: "a # b", SP: "  two  ", LINES: "one\ntwo", U: "متجر 🚀", BS: "C:\\new\\table", E: "" };
    const saved = await save(toEnv(hard)); assert.equal(saved.status, 200, saved.error); assert.deepEqual(parseEnv(await now()), hard);
    assert.deepEqual(saved.environment.varsDropped, []); assert.deepEqual((await save("PATH=/x\nOK=1")).environment.varsDropped, ["PATH"]);
  } finally { r.stop(); }
});

test("the set-up script to 64 KB, counted in bytes; websites to 100 of each kind; every network choice", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    const save = (b) => me("environments/default", "POST", b);
    assert.equal((await save({ script: "x".repeat(65536) })).status, 200); assert.equal((await save({ script: "x".repeat(65537) })).status, 413);
    assert.equal((await save({ script: "é".repeat(32768) })).status, 200); assert.match((await save({ script: "é".repeat(32769) })).error, /64 KB/);
    assert.equal((await me("environments/default")).environment.script.length, 32768);
    const hosts = (n) => Array.from({ length: n }, (_, i) => "h" + i + ".example.com");
    for (const k of ["hosts", "denied"]) { assert.equal((await save({ network: { mode: "limited", [k]: hosts(100) } })).environment.network[k].length, 100); assert.match((await save({ network: { mode: "limited", [k]: hosts(101) } })).error, /at most 100/); }
    assert.equal((await save({ network: { mode: "limited", hosts: [...hosts(100), ...hosts(100)] } })).environment.network.hosts.length, 100, "the same website twice is one");
    for (const [mode, is] of [["none", "none"], ["trusted", "trusted"], ["full", "full"], ["limited", "custom"], ["custom", "custom"]]) assert.equal((await save({ network: { mode, hosts: ["a.example.com"] } })).environment.network.mode, is);
    for (const mode of ["", "all", null, 3, "FULL"]) assert.match((await save({ network: { mode } })).error, /None, Limited or Full/);
    for (const network of [null, "full", 5]) assert.equal((await save({ network })).status, 400);
    for (const h of ["not a site", "http://", "a..b", "*", "*.com.", "10.0.0.1:99999", "exa mple.com", "-", "<script>"]) assert.equal((await save({ network: { mode: "limited", hosts: [h] } })).status, 400, h);
    assert.deepEqual((await save({ network: { mode: "limited", hosts: ["HTTPS://Shop.Example.com/", null, "", "  a.example.com "] } })).environment.network.hosts, ["shop.example.com", "a.example.com"]);
  } finally { r.stop(); }
});

test("saved keys: 20 to an environment, one to a website, up to 4000 characters, and never shown", { timeout: 60000 }, async () => {
  const r = await rig(), me = as(r);
  try {
    const add = (b) => me("environments/default/secret", "POST", b);
    for (let i = 0; i < 18; i++) assert.equal((await add(key("k" + i + ".example.com"))).status, 200);
    const last = await Promise.all([18, 19, 20, 21].map((i) => add(key("k" + i + ".example.com"))));
    assert.deepEqual(last.map((x) => x.status).sort(), [200, 200, 400, 400]); assert.match(last.find((x) => x.status === 400).error, /at most 20/);
    assert.equal((await add(key("K0.example.com"))).status, 409);
    const chat = (await me("projects", "POST", { scratch: true })).project.id, card = await me("projects/" + chat + "/secret", "POST", { host: "z.example.com", value: "abc" });
    assert.equal(card.status, 400); assert.match(card.error, /at most 20 saved keys/);
    const gone = (await me("environments/default")).environment.secrets[0].id; assert.equal((await me("environments/default/secret?id=" + gone, "DELETE")).secrets.length, 19);
    assert.equal((await me("environments/default/secret?id=" + gone, "DELETE")).secrets.length, 19, "the same one taken away twice");
    assert.equal((await add(key("long.example.com", "k".repeat(4001)))).status, 400); assert.equal((await add(key("long.example.com", "k".repeat(4000)))).status, 200);
    await me("environments/default/secret?id=" + (await me("environments/default")).environment.secrets.at(-1).id, "DELETE");
    for (const b of [{}, null, { hosts: [] }, { hosts: ["a.dev"] }, { hosts: ["a.dev"], headers: [] }, { hosts: ["a.dev"], headers: [{ name: "Authorization", value: "two words" }] }, { hosts: ["a.dev"], headers: [{ name: "Host", value: "x" }] }, { ...key("a.dev"), paths: ["no-slash"] }, { hosts: ["a.dev"], kind: "aws", config: {} }]) { const x = await add(b); assert.equal(x.status, 400, JSON.stringify(b)); assert.ok(x.error); }
    assert.ok(!JSON.stringify(await me("environments/default")).includes("k-k1.example.com"));
  } finally { r.stop(); }
});
