// THE APPS' ICONS NEVER CRASH THE APP (2026-12-21). The owner's Mac (0.1.84) crashed and restarted again and again on opening
// Screen control's App access → Full, whose "never these" box asks for the icons of the never-these apps all at once. 0.1.84
// made each with Electron's app.getFileIcon. Now a Mac makes them in child processes only (plutil, sips, osascript), a few at a
// time; Windows keeps getFileIcon, one at a time. The real Mac run is test/app-icons-live.mjs (the Mac test button, "icons").
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const A = require("../computer-apps.js");
const C = require("../computer.js");
const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function fakeFs(dirs) {
  return { readdirSync(d) { if (!dirs[d]) throw new Error("ENOENT"); return dirs[d].map((n) => ({ name: n.replace(/\/$/, ""), isDirectory: () => n.endsWith("/") })); } };
}
const tick = () => new Promise((ok) => setTimeout(ok, 5));

test("IC1 a Mac never calls getFileIcon: every never-these app asked at once, at most ICON_JOBS made at a time, each made once", async () => {
  const names = C.DEFAULT_BLOCKED;
  const fsx = fakeFs({ "/Applications": names.map((n) => n + ".app/"), "/System/Applications/Utilities": [] });
  let on = 0, most = 0, made = 0;
  const macIcon = async (p) => { on++; most = Math.max(most, on); made++; await tick(); on--; if (/Broken|PayPal/.test(p)) throw new Error("no"); if (/Venmo/.test(p)) return "javascript:x"; return "data:image/png;base64,QUJD"; };
  const getFileIcon = () => { throw new Error("getFileIcon on a Mac"); };
  const L = A.makeAppList({ platform: "darwin", roots: ["/Applications"], fsx, getFileIcon, macIcon });
  // (The box asks for all of them at once, and the + list asks again for the same ones.)
  const got = await Promise.all([...names, ...names].map((n) => L.icon(n)));
  assert.ok(most <= A.ICON_JOBS && most >= 1, "at most " + A.ICON_JOBS + " at once, was " + most);
  assert.equal(made, names.length, "each app made once, even asked twice at once");
  assert.equal(got[names.indexOf("1Password")], "data:image/png;base64,QUJD");
  assert.equal(got[names.indexOf("PayPal")], "", "a failure is no icon");
  assert.equal(got[names.indexOf("Venmo")], "", "not an image is no icon");
  await Promise.all(names.map((n) => L.icon(n)));
  assert.equal(made, names.length, "kept");
});

test("IC2 Windows keeps Electron's file icon, one at a time", async () => {
  const fsx = fakeFs({ "C:\\S": ["A.lnk", "B.lnk", "C.lnk", "D.lnk"] });
  let on = 0, most = 0;
  const getFileIcon = async () => { on++; most = Math.max(most, on); await tick(); on--; return { isEmpty: () => false, toDataURL: () => "data:image/png;base64,QQ" }; };
  const L = A.makeAppList({ platform: "win32", roots: ["C:\\S"], fsx, getFileIcon, macIcon: () => { throw new Error("not on Windows"); } });
  const got = await Promise.all(["A", "B", "C", "D"].map((n) => L.icon(n)));
  assert.deepEqual(got, Array(4).fill("data:image/png;base64,QQ"));
  assert.equal(most, 1);
});

// (IC3, IC4: a Mac's own paths, so they run where paths are written with /; the Windows build machine has \.)
test("IC3 the .icns an app names: CFBundleIconFile with or without .icns, else AppIcon.icns, else none", { skip: process.platform === "win32" && "Mac paths" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "ic3-"));
  const app = join(dir, "X.app"), res = join(app, "Contents", "Resources");
  mkdirSync(res, { recursive: true });
  writeFileSync(join(res, "Mine.icns"), "x"); writeFileSync(join(res, "AppIcon.icns"), "x");
  const plist = (v) => '<?xml version="1.0"?><plist><dict><key>CFBundleIconFile</key>\n\t<string>' + v + "</string></dict></plist>";
  assert.equal(A.macIconFile(app, plist("Mine")), join(res, "Mine.icns"));
  assert.equal(A.macIconFile(app, plist("Mine.icns")), join(res, "Mine.icns"));
  assert.equal(A.macIconFile(app, plist("Gone")), join(res, "AppIcon.icns"), "named but missing: AppIcon.icns");
  assert.equal(A.macIconFile(app, ""), join(res, "AppIcon.icns"), "no plist: AppIcon.icns");
  assert.equal(A.macIconFile(app, plist("../../../../etc/passwd")), join(res, "AppIcon.icns"), "only a file of Resources");
  const bare = join(dir, "Y.app"); mkdirSync(join(bare, "Contents", "Resources"), { recursive: true });
  assert.equal(A.macIconFile(bare, plist("Mine")), "");
});

test("IC4 macIconURL: plutil, then sips into a temp folder (removed after); the system draws it (osascript) when there is no .icns; anything wrong is no icon", { skip: process.platform === "win32" && "Mac paths" }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "ic4-"));
  const app = join(dir, "Keychain Access.app"), res = join(app, "Contents", "Resources");
  mkdirSync(res, { recursive: true }); writeFileSync(join(res, "AppIcon.icns"), "icns");
  const tmp = mkdtempSync(join(tmpdir(), "ic4tmp-"));
  const calls = [];
  const runner = ({ sips = PNG, jxa = false, plist = "<key>CFBundleIconFile</key><string>AppIcon</string>", fail = "" } = {}) => (file, args, opts, cb) => {
    calls.push([file, args, opts.timeout]);
    setImmediate(() => {
      if (fail && file.endsWith(fail)) return cb(new Error("killed"), Buffer.alloc(0));
      if (file === "/usr/bin/plutil") return cb(null, Buffer.from(plist));
      if (file === "/usr/bin/sips") { const from = args[5]; if (sips || (jxa && /\.tiff$/.test(from))) writeFileSync(args[args.indexOf("--out") + 1], sips || PNG); return cb(null, Buffer.alloc(0)); }
      if (file === "/usr/bin/osascript") { if (jxa) writeFileSync(args[args.length - 1], "TIFF"); return cb(null, Buffer.from("ok")); }
      cb(new Error("unknown"));
    });
  };
  const url = await A.macIconURL(app, { run: runner(), tmp });
  assert.equal(url, "data:image/png;base64," + PNG.toString("base64"));
  assert.deepEqual(calls.map((c) => c[0]), ["/usr/bin/plutil", "/usr/bin/sips"]);
  assert.deepEqual(calls[0][1], ["-convert", "xml1", "-o", "-", join(app, "Contents", "Info.plist")]);
  assert.deepEqual(calls[1][1].slice(0, 5), ["-s", "format", "png", "--resampleHeightWidthMax", "64"]);
  assert.equal(calls[1][1][5], join(res, "AppIcon.icns"));
  assert.ok(calls.every((c) => c[2] === A.ICON_MS), "every step has a time limit");
  assert.deepEqual(readdirSync(tmp), [], "the temp folder is removed");
  // No .icns made (an Assets.car-only icon, as Calendar's): the system draws it in an osascript child, sips makes it 64 pixels.
  calls.length = 0;
  assert.equal(await A.macIconURL(app, { run: runner({ sips: null, jxa: true }), tmp }), "data:image/png;base64," + PNG.toString("base64"));
  assert.deepEqual(calls.map((c) => c[0]), ["/usr/bin/plutil", "/usr/bin/sips", "/usr/bin/osascript", "/usr/bin/sips"]);
  assert.deepEqual(calls[2][1].slice(0, 3), ["-l", "JavaScript", "-e"]);
  assert.equal(calls[2][1][3], A.MAC_ICON_JXA);
  assert.deepEqual(calls[2][1].slice(4, 5), [app]);
  assert.match(calls[2][1][5], /icon\.tiff$/);
  assert.match(calls[3][1][5], /icon\.tiff$/);
  // That draws nothing either: no icon, and no third program (Quick Look's qlmanage never finished on GitHub's Mac).
  calls.length = 0;
  assert.equal(await A.macIconURL(app, { run: runner({ sips: null }), tmp }), "");
  assert.deepEqual(calls.map((c) => c[0]), ["/usr/bin/plutil", "/usr/bin/sips", "/usr/bin/osascript"]);
  // A child is killed, or what comes back isn't a PNG: no icon, nothing left behind.
  assert.equal(await A.macIconURL(app, { run: runner({ sips: Buffer.from("<svg>") }), tmp }), "");
  assert.equal(await A.macIconURL(app, { run: runner({ fail: "sips" }), tmp }), "");
  assert.equal(await A.macIconURL(app, { run: runner({ fail: "osascript", sips: null, jxa: true }), tmp }), "");
  assert.equal(await A.macIconURL(app, { run: () => { throw new Error("spawn failed"); }, tmp }), "");
  assert.deepEqual(readdirSync(tmp), []);
  // Not an app: nothing is run.
  calls.length = 0;
  assert.equal(await A.macIconURL("/etc/passwd", { run: runner(), tmp }), "");
  assert.equal(await A.macIconURL("relative/X.app", { run: runner(), tmp }), "");
  assert.equal(calls.length, 0);
});

test("IC5 the queue: never more than n at once, every job answered, a failing job doesn't stop the rest", async () => {
  const q = A.makeQueue(2);
  let on = 0, most = 0;
  const r = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => q(async () => { on++; most = Math.max(most, on); await tick(); on--; if (i === 3) throw new Error("x"); return i; })));
  assert.equal(most, 2);
  assert.deepEqual(r.map((x) => x.status), ["fulfilled", "fulfilled", "rejected", "fulfilled", "fulfilled"]);
});

test("IC6 the source: a Mac's icons never go through getFileIcon; main.js hands getFileIcon in for Windows only", () => {
  const src = read("computer-apps.js"), main = read("main.js");
  assert.match(src, /const makeIcon = platform === "darwin"\n\s+\? async \(p\) => String\(\(await \(typeof macIcon === "function" \? macIcon : macIconURL\)\(p\)\) \|\| ""\)/);
  assert.equal((src.match(/getFileIcon\(p, \{ size: "large" \}\)/g) || []).length, 1, "one getFileIcon call, on the Windows branch");
  assert.match(main, /makeAppList\(\{ getFileIcon: \(p, o\) => app\.getFileIcon\(p, o\)/);
  assert.match(read("../../.github/workflows/test-mac.yml"), /\n          node test\/app-icons-live\.mjs\n/);
});

test("IC7 on a real Mac (skipped elsewhere): system apps' icons are PNGs, one with an .icns and one with only Assets.car", { skip: process.platform !== "darwin" }, async () => {
  for (const p of ["/System/Applications/Calculator.app", "/System/Applications/Calendar.app"]) assert.match(await A.macIconURL(p), /^data:image\/png;base64,iVBORw0KGgo/, p);
});
