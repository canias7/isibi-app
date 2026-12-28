// The trial run of the phone app (2026-12-28; trial/): its address is only in the copy, its jobs use no secret, and what it looks for is found.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { makeCopy, ADDRESS } from "../trial/copy.mjs";
import { pick } from "../trial/pick-iphone.mjs";
import { serve } from "../trial/server.mjs";
import { report, STEP_NAMES, KINDS } from "../trial/walk.mjs";
const at = (f) => new URL("../" + f, import.meta.url), read = (f) => readFileSync(at(f), "utf8"), wf = read("../../.github/workflows/build-mobile.yml");
const job = (n) => { const s = wf.slice(wf.indexOf("\n  " + n + ":\n") + 1), m = s.slice(1).search(/\n  [a-z-]+:\n/); return m < 0 ? s : s.slice(0, m + 1); };
let chromium = null; try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { /* the browser part is skipped */ }

test("TR1 only the copy opens the trial's address: the app's own files stay as they are, and a copy is never made inside the repository", () => {
  const files = ["capacitor.config.json", "android/app/src/main/AndroidManifest.xml", "ios/App/App/Info.plist"], before = files.map(read), d = mkdtempSync(path.join(tmpdir(), "trial-copy-"));
  try {
    const c = makeCopy(path.join(d, "app"), { packages: false }), copy = files.map((f) => readFileSync(path.join(c, f), "utf8")), was = JSON.parse(before[0]), now = JSON.parse(copy[0]);
    assert.equal(now.server.url, ADDRESS); assert.equal(ADDRESS, "http://localhost:8137"); assert.equal(now.server.cleartext, true);
    assert.deepEqual({ ...now, server: null }, { ...was, server: null }, "nothing else is different"); assert.match(copy[1], /usesCleartextTraffic="true"/); assert.match(copy[2], /NSAllowsLocalNetworking/);
    assert.ok(!existsSync(path.join(c, "trial"))); assert.ok(existsSync(path.join(c, "android/gradlew"))); assert.ok(existsSync(path.join(c, "www/offline.html")));
    assert.throws(() => makeCopy(path.join(d, "app")), /not empty/);
  } finally { rmSync(d, { recursive: true, force: true }); }
  assert.deepEqual(files.map(read), before); assert.equal(JSON.parse(before[0]).server.url, "https://gofarther.dev");
  for (const s of before) assert.doesNotMatch(s, /localhost|8137|usesCleartextTraffic|NSAllowsLocalNetworking|cleartext/);
  for (const p of [".", "x", "../../x", "../.."]) assert.throws(() => makeCopy(at(p).pathname), /outside the repository/);
});

test("TR2 the button: with a trial chosen only the trial's jobs run; without it the others are as before and never touch it", () => {
  assert.match(wf, /trial:\n\s+description: "[^"]+"\n\s+type: choice\n\s+options: \["no", "both", "iphone", "android"\]\n\s+default: "no"/);
  for (const [n, rest] of [["android", "!inputs.status"], ["iphone", "!inputs.testflight && !inputs.status"], ["testflight", "inputs.testflight && !inputs.status"], ["apple-status", "inputs.status"]]) {
    assert.ok(job(n).includes("if: ${{ (inputs.trial || 'no') == 'no' && " + rest + " }}"), n); assert.doesNotMatch(job(n), /trial\/|localhost/, n + " makes the real app");
  }
  for (const n of ["android", "iphone"]) {
    const j = job("trial-" + n); assert.ok(j.includes("if: ${{ inputs.trial == 'both' || inputs.trial == '" + n + "' }}"));
    assert.doesNotMatch(j, /secrets\.|testflight|appstoreconnect/i); assert.match(j, /permissions:\n\s+contents: read\n/); assert.match(j, /if: always\(\)/); assert.match(j, /retention-days: 5/); assert.match(j, new RegExp("trial/" + n + "\\.sh"));
    assert.doesNotMatch(read("trial/" + n + ".sh"), /secrets|\$\{?(APPLE|ANDROID_KEYSTORE|GOOGLE)_/);
  }
  const sh = read("trial/iphone.sh"); assert.match(sh, /WDA=appium-webdriveragent@\d+\.\d+\.\d+\n/, "one exact version"); assert.match(sh, /WDA_SUM="sha512-[\w+/]{86}=="/); assert.ok(sh.indexOf('= "$WDA_SUM" ]') < sh.indexOf("tar -xzf"), "checked before it is opened");
});

test("TR3 the iPhone is a plain one on the newest iOS this Xcode builds for", () => {
  const types = [{ name: "iPhone 17 Pro", identifier: "p" }, { name: "iPhone 17", identifier: "i17" }, { name: "iPad Air", identifier: "a" }], rt = (v, o = {}) => ({ identifier: "ios" + v, name: "iOS " + v, version: v, platform: "iOS", isAvailable: true, supportedDeviceTypes: types, ...o });
  const l = { runtimes: [rt("18.6"), rt("26.2"), rt("27.0"), rt("26.10"), rt("26.4", { isAvailable: false }), { ...rt("26.2"), identifier: "tv", name: "tvOS 26.2", platform: "tvOS" }] };
  assert.deepEqual(pick(l, "26.2"), { runtime: "ios26.2", type: "i17", name: "iPhone 17, iOS 26.2" }); assert.equal(pick(l, "26.10").runtime, "ios26.10"); assert.equal(pick(l, "17.0").runtime, "ios27.0", "none old enough: the newest"); assert.throws(() => pick({ runtimes: [] }, "26.2"), /no iOS simulator/);
});

test("TR4 the page is served to this machine only, with the Worker's own rules, a made-up account and no real address behind it", async () => {
  const x = await serve({ port: 0 });
  try {
    assert.ok(x.addresses.every((a) => ["127.0.0.1", "::1"].includes(a)), String(x.addresses)); const r = await fetch(x.url + "/"), html = await r.text();
    assert.equal(r.status, 200); assert.match(r.headers.get("content-security-policy"), /script-src 'self'/); assert.match(html, /__trial\/page\.js/); assert.match(html, /id="gfShell"/);
    assert.equal((await fetch(x.url + "/coder.js")).status, 200); assert.equal((await fetch(x.url + "/../server.mjs")).status, 404); assert.equal((await fetch(x.url + "/%2e%2e/worker.js")).status, 404);
  } finally { x.stop(); }
});

test("TR5 the report names what failed first and each problem once with where it is", () => {
  const s = report({ phone: "iphone", steps: [{ look: "light", name: "a", error: "no | way", picture: "a.png", problems: [{ kind: "small", what: "button \"X\"", more: "20 by 20" }] }, { look: "dark", name: "b", error: "", problems: [{ kind: "small", what: "button \"X\"", more: "20 by 20" }] }], failed: [{ look: "light", name: "a", error: "no | way", picture: "a.png", problems: [] }] });
  assert.match(s, /2 steps, 1 failed/); assert.match(s, /\*\*light, a\*\*: no \| way \(`a\.png`\)/); assert.equal(s.split('button "X"').length, 2); assert.match(s, /light a, dark b/); assert.ok(s.indexOf("## Failed") < s.indexOf(KINDS.small));
  assert.equal(new Set(STEP_NAMES).size, STEP_NAMES.length); for (const n of ["sign-in", "mate-chat-keyboard", "mate-order-card", "coder-permission-card", "mates-connectors", "profile", "back-from-chat", "sideways-chat", "large-text"]) assert.ok(STEP_NAMES.includes(n), n);
});

test("TR6 what does not sit right is found, each kind, and a tidy page has none", { skip: !chromium && "playwright not installed" }, async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 390, height: 844 } }), look = async (html) => { await p.setContent("<!doctype html><meta name=viewport content='width=device-width'><style>*{margin:0;box-sizing:border-box;font:16px sans-serif}button{border:0;background:#111;color:#fff}</style>" + html); await p.addScriptTag({ path: at("trial/layout.js").pathname }); return (await p.evaluate(() => window.__trialLayout({ top: 47, bottom: 34 }))).map((x) => x.kind + " " + x.what); };
  const box = (s, t = "Press", tag = "button") => "<" + tag + " style='position:absolute;" + s + "'>" + t + "</" + tag + ">";
  try {
    assert.deepEqual(await look(box("left:20px;top:100px;width:120px;height:44px") + box("left:20px;top:200px", "Words", "p")), []);
    for (const [kind, html] of [["small", box("left:20px;top:100px;width:30px;height:30px", "+")], ["bar", box("left:20px;top:10px", "Words", "p")], ["bar", box("left:20px;top:815px", "Words", "p")], ["outside", box("left:340px;top:100px;width:120px;height:44px")], ["sideways", "<div style='width:500px;height:20px'></div>"],
      ["cut", box("left:20px;top:100px;width:60px;overflow:hidden;white-space:nowrap", "Many more words than fit", "p")], ["dots", box("left:20px;top:100px;width:60px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis", "Many more words than fit", "p")],
      ["overlap", box("left:20px;top:100px;width:120px;height:60px", "One") + box("left:120px;top:140px;width:120px;height:60px", "Two")], ["pale", box("left:20px;top:100px;color:#999", "Words", "p")]]) assert.ok((await look(html)).some((x) => x.startsWith(kind + " ")), kind);
    assert.ok(!(await look("<div style='position:fixed;left:0;right:0;top:0;height:90px;background:#fff;z-index:2'></div><div style='height:800px;overflow:auto'><p style='padding-top:20px'>Words under the bar</p><p style='height:2000px'></p></div>")).some((x) => x.startsWith("bar")), "words scrolled under a painted bar are not seen there");
  } finally { await b.close(); }
});
