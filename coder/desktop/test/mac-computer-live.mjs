// COMPUTER CONTROL ON A REAL MAC (2026-12-18). Run by the Mac test button (.github/workflows/test-mac.yml). The Mac twin of
// win-computer-live.mjs. Not part of `npm test`: it moves the real mouse and types on the real screen.
//
// It drives the real computer-mac.jxa through the app's own code, the way main.js does: computer-native.js's makeNative (one
// `osascript -l JavaScript computer-mac.jxa <json>` a step, run from inside Electron, as the app runs it), and the screen feed
// (computer-feed.js) fed by computer-shot.js's capture and probe on Electron's desktopCapturer. Steps, on TextEdit: the screen,
// its scale (Retina or not) and the permissions logged; open it with a new document, list its elements (the text area and the
// menu bar), click into it, type, cmd+a, read it back (cmd+c, then pbpaste), scroll after many lines, drag to select, frames
// before and after typing, close it with the save sheet's button found by its name.
// Typing is by paste (2026-12-18): the Mac's text substitutions stay ON on the runner (the workflow no longer turns them off), so
// "hello" reading back lowercase and a line with straight quotes and a double dash reading back unchanged prove the paste path
// avoids them. A clipboard of two types is put there first and must be back, both types, after each type step.
//
//   node test/mac-computer-live.mjs            (from coder/desktop, after npm ci: starts Electron on this same file)
// Out: MACCC_OUT (default ./maccc-out): frame-before.jpg, frame-after.jpg, frame-scroll.jpg, log.txt, results.json.
// Exit code 0 only when every check passed. No AI call, no network.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { spawn, execFile } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const OUT = resolve(process.env.MACCC_OUT || join(process.cwd(), "maccc-out"));

// ── Under plain Node: start Electron on this file, then print its log and pass on its result. ──
if (!process.versions.electron) {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron"); // the path of the Electron that npm ci installed
  const env = { ...process.env, MACCC_OUT: OUT };
  delete env.ELECTRON_RUN_AS_NODE;
  const c = spawn(electron, [fileURLToPath(import.meta.url)], { cwd: DESK, env, stdio: "inherit" });
  const killer = setTimeout(() => { console.log("TIMEOUT: Electron ran over 8 minutes"); try { c.kill(); } catch { /* gone */ } }, 480_000);
  c.on("exit", (code) => {
    clearTimeout(killer);
    const log = join(OUT, "log.txt");
    if (existsSync(log)) { console.log("──── log.txt ────"); console.log(readFileSync(log, "utf8")); }
    let res = null; try { res = JSON.parse(readFileSync(join(OUT, "results.json"), "utf8")); } catch { /* none */ }
    if (!res) { console.log("No results.json: Electron exited with " + code + " before finishing."); process.exit(1); }
    const failed = res.checks.filter((c) => !c.ok);
    console.log("\n" + res.checks.length + " checks, " + failed.length + " failed" + (failed.length ? ": " + failed.map((f) => f.name).join(", ") : ""));
    process.exit(failed.length ? 1 : 0);
  });
} else {
  runInElectron();
}

function runInElectron() {
  const { app, screen, desktopCapturer, systemPreferences } = require("electron");
  const { makeNative } = require("../computer-native.js");
  const { makeCapture, makeProbe } = require("../computer-shot.js");
  const F = require("../computer-feed.js");
  const C = require("../computer.js");

  mkdirSync(OUT, { recursive: true });
  const LOG = join(OUT, "log.txt");
  writeFileSync(LOG, "");
  const checks = [];
  const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); appendFileSync(LOG, s + "\n"); try { process.stdout.write(s + "\n"); } catch { /* no console */ } };
  const check = (name, ok, detail = "") => { checks.push({ name, ok: !!ok, detail }); log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : "")); return !!ok; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const save = () => writeFileSync(join(OUT, "results.json"), JSON.stringify({ checks }, null, 2));
  const sh = (file, args, input) => new Promise((ok) => {
    const c = execFile(file, args, { timeout: 20_000 }, (err, stdout, stderr) => ok({ code: err ? (err.code ?? 1) : 0, out: String(stdout || ""), err: String(stderr || "").slice(0, 600) }));
    if (input !== undefined) { c.stdin.end(input); }
  });

  // The checker (not the app's code): the clipboard, reset with pbcopy and read with pbpaste. TextEdit's text comes back by
  // cmd+c (sent through the helper like any key), so what was typed, what cmd+a selected and what the drag selected can be read.
  const clipReset = () => sh("/usr/bin/pbcopy", [], "(nothing copied)");
  const clipRead = async () => (await sh("/usr/bin/pbpaste", [])).out;
  async function copied(native) { await native.key(["cmd"], "c"); await sleep(400); return (await clipRead()).replace(/\r\n?/g, "\n").replace(/\n$/, ""); }
  // (The person's clipboard before a type step: text and a second, private type; both must be back after it.)
  const SEED = "the person's clipboard 42", SEED_TYPE = "com.gofarther.test";
  const clipSeed = () => sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", 'ObjC.import("Cocoa"); var pb = $.NSPasteboard.generalPasteboard; pb.clearContents; pb.setStringForType($(' + JSON.stringify(SEED) + '), $.NSPasteboardTypeString); pb.setStringForType($("kept-type"), $(' + JSON.stringify(SEED_TYPE) + ')); "ok"']);
  async function clipBoth() {
    const r = await sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", 'ObjC.import("Cocoa"); var pb = $.NSPasteboard.generalPasteboard; JSON.stringify({ text: ObjC.unwrap(pb.stringForType($.NSPasteboardTypeString)) || null, custom: ObjC.unwrap(pb.stringForType($(' + JSON.stringify(SEED_TYPE) + '))) || null, types: ObjC.deepUnwrap(pb.types) || [] })']);
    try { return JSON.parse(r.out.trim().split("\n").pop()); } catch { return { error: (r.err || r.out).trim() }; }
  }
  const CODE_LINE = 'say "hi" -- don\'t change';

  /** What osascript itself is allowed, run from inside Electron the same way computer-native.js runs computer-mac.jxa. */
  async function osascriptPerms() {
    const js = 'ObjC.import("Cocoa"); ObjC.import("ApplicationServices"); ObjC.import("CoreGraphics"); var o = { ax: $.AXIsProcessTrusted() }; try { ObjC.bindFunction("CGPreflightScreenCaptureAccess", ["bool", []]); o.screen = $.CGPreflightScreenCaptureAccess(); } catch (e) { o.screen = "n/a: " + e; } JSON.stringify(o)';
    const r = await sh("/usr/bin/osascript", ["-l", "JavaScript", "-e", js]);
    try { return JSON.parse(r.out.trim().split("\n").pop()); } catch { return { error: (r.err || r.out).trim() }; }
  }

  const isTextEdit = (o) => /textedit/i.test(String((o && (o.name || o.bundle)) || ""));

  app.disableHardwareAcceleration();
  app.on("window-all-closed", () => { /* there are none; keep running */ });
  app.whenReady().then(async () => {
    let native = null, opened = false;
    const timer = setTimeout(() => { check("finished within 7 minutes", false); save(); app.exit(1); }, 420_000);
    try {
      // ── The Mac, the screen, its scale (Retina or not) ──
      const os = await sh("/usr/bin/sw_vers", []);
      log("macOS", os.out.replace(/\s+/g, " ").trim(), "| arch", process.arch, "| Electron", process.versions.electron);
      const d = screen.getPrimaryDisplay();
      const physW = Math.round(d.bounds.width * d.scaleFactor), physH = Math.round(d.bounds.height * d.scaleFactor);
      log("display", { id: d.id, bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor, retina: d.scaleFactor > 1, pixels: physW + "x" + physH, all: screen.getAllDisplays().length });
      log("SCREEN: " + d.bounds.width + "x" + d.bounds.height + " points, backing scale factor " + d.scaleFactor + (d.scaleFactor > 1 ? " (Retina)" : " (not Retina)") + ", " + physW + "x" + physH + " pixels");
      const want = C.shotSize(d.bounds.width, d.bounds.height);
      log("frame size the app aims for on this screen (computer.js shotSize):", want, "cap:", C.SHOT_MAX_W + "x" + C.SHOT_MAX_H);

      // ── Permissions, as Electron sees them and as osascript (spawned by Electron, like the app's steps) sees them ──
      let axE = null, scrE = null;
      try { axE = systemPreferences.isTrustedAccessibilityClient(false); } catch (e) { axE = "error " + e.message; }
      try { scrE = systemPreferences.getMediaAccessStatus("screen"); } catch (e) { scrE = "error " + e.message; }
      const osa = await osascriptPerms();
      const subs = await sh("/usr/bin/defaults", ["read", "-g", "NSAutomaticCapitalizationEnabled"]);
      log("automatic capitalization (the Mac's own text substitution; left ON: typing is by paste, which it doesn't touch):", subs.out.trim() || subs.err.trim());
      for (const k of ["NSAutomaticQuoteSubstitutionEnabled", "NSAutomaticDashSubstitutionEnabled", "NSAutomaticSpellingCorrectionEnabled"]) log(k + ":", ((await sh("/usr/bin/defaults", ["read", "-g", k])).out.trim() || "(not set: the Mac's default)"));
      for (const k of ["SmartQuotes", "SmartDashes", "CorrectSpellingAutomatically"]) log("TextEdit " + k + ":", ((await sh("/usr/bin/defaults", ["read", "com.apple.TextEdit", k])).out.trim() || "(not set: TextEdit's default)"));
      log("PERMISSIONS: Electron accessibility trusted:", axE, "| Electron screen recording:", scrE, "| osascript (from Electron):", osa);
      check("Accessibility is granted to osascript run from the app (computer-mac.jxa needs it)", osa && osa.ax === true, JSON.stringify(osa));
      check("Screen Recording is granted to Electron (the frames need it)", scrE === "granted", String(scrE));

      // ── The app's own wiring (main.js comp()) ──
      native = makeNative({ platform: process.platform, dir: DESK, toPhys: (p) => (typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(p) : p), fromPhysRect: (r) => (typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, r) : r) });
      check("the helper is supported on this system", native.supported === true, process.platform);
      const capture = makeCapture({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id, bounds: x.bounds }; }, compose: () => Promise.reject(new Error("no masks in this test")) });
      const probe = makeProbe({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id }; } });
      const probes = [];
      const feed = F.makeFeed({ probe: async () => { const p = await probe(); if (p) probes.push(p); return p; }, frame: ({ grid }) => capture({ mask: [], grid }) });
      const jpg = (name, f) => { writeFileSync(join(OUT, name), Buffer.from(f.data, "base64")); log("saved", name, f.width + "x" + f.height); };
      const statLast = () => {
        if (probes.length < 2) return {};
        const a = probes[probes.length - 2], b = probes[probes.length - 1];
        let max = 0, n8 = 0, n24 = 0, n48 = 0;
        for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i] - b[i]); if (v > max) max = v; if (v >= 8) n8++; if (v >= 24) n24++; if (v >= 48) n48++; }
        return { mean: +F.probeDiff(a, b).toFixed(3), max, bytesOver8: n8, bytesOver24: n24, bytesOver48: n48, bytes: a.length };
      };

      const front0 = await native.frontApp().catch((e) => ({ error: e.message }));
      log("front app at start", front0);
      check("the Mac helper answers (frontApp)", front0 && !front0.error, JSON.stringify(front0));
      const before0 = await feed.view("test", { force: true }).catch((e) => ({ error: e.message }));
      check("a frame can be captured from the screen", before0 && before0.frame, before0 && before0.error);

      // ── open_app TextEdit, with a new document ──
      const openR = await native.openApp("TextEdit").then(() => true, (e) => e.message);
      check("open_app TextEdit", openR === true, String(openR));
      opened = true;
      let te = null;
      for (let i = 0; i < 40 && !te; i++) {
        await sleep(250);
        if (i === 16) { log("no TextEdit window yet: cmd+n for a new document"); await native.key(["cmd"], "n").catch((e) => log("cmd+n:", e.message)); }
        const ws = await native.windows().catch((e) => { if (i === 0) log("windows():", e.message); return []; });
        te = ws.find((w) => /textedit/i.test(String(w.name || "")) && w.width > 100 && w.height > 100);
      }
      if (!check("TextEdit's window appears in the windows list", !!te, JSON.stringify(te))) throw new Error("TextEdit never showed a window");
      log("TextEdit window (points)", te);
      const inside = (r) => r.x >= d.bounds.x - 50 && r.y >= d.bounds.y - 50 && r.x + r.width <= d.bounds.x + d.bounds.width + 50 && r.y + r.height <= d.bounds.y + d.bounds.height + 50;
      check("TextEdit's window is on the screen (points)", inside(te), JSON.stringify(te) + " in " + JSON.stringify(d.bounds));

      // ── Click into it so it is in front, then list its elements ──
      const cx = Math.round(te.x + te.width / 2), cy = Math.round(te.y + te.height / 2);
      await native.click(cx, cy);
      await sleep(600);
      const front2 = await native.frontApp().catch((e) => ({ error: e.message }));
      check("after a click on it, TextEdit is the app in front", isTextEdit(front2), JSON.stringify(front2));
      const at = await native.appAt(cx, cy).catch((e) => ({ error: e.message }));
      check("appAt the click point is TextEdit", isTextEdit(at), JSON.stringify(at));

      const els = await native.elements().catch((e) => ({ error: e.message, elements: [] }));
      if (els.error) log("elements() failed:", els.error);
      log("elements: app", els.app, "count", (els.elements || []).length);
      for (const e of (els.elements || []).slice(0, 80)) log("  ", e.role, JSON.stringify(e.name), e.x, e.y, e.width, e.height);
      const area = (els.elements || []).filter((e) => e.role === "text area").sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const menus = (els.elements || []).filter((e) => e.role === "menu");
      check("the text area is in the list", !!area, JSON.stringify(area));
      check("the menu bar is in the list (File, Edit, Format…)", menus.length >= 3 && menus.some((m) => /^file$/i.test(m.name)) && menus.some((m) => /^edit$/i.test(m.name)), menus.map((m) => m.name).join(", "));
      const within = (e) => e && e.x >= te.x - 2 && e.y >= te.y - 2 && e.x + e.width <= te.x + te.width + 2 && e.y + e.height <= te.y + te.height + 2;
      check("the text area's coordinates sit inside TextEdit's window", within(area) && area.width > 100 && area.height > 50, JSON.stringify(area) + " in " + JSON.stringify(te));
      check("the menu bar items sit at the top of the screen, above the window", menus.length > 0 && menus.every((m) => m.y >= d.bounds.y - 1 && m.y + m.height <= d.bounds.y + 40 && m.x >= d.bounds.x - 1 && m.x < d.bounds.x + d.bounds.width) && menus.every((m) => m.y < te.y + 1), JSON.stringify(menus.slice(0, 3)));

      // ── Click into the text area, frame before, type, frame after ──
      const ex = area ? Math.round(area.x + 40) : cx, ey = area ? Math.round(area.y + 20) : cy;
      await native.click(ex, ey);
      await sleep(400);
      const b2 = await feed.view("test", { force: true }).catch((e) => ({ error: e.message }));
      if (b2.frame) {
        jpg("frame-before.jpg", b2.frame);
        check("frame size matches shotSize for this screen (about 1372x887 at most)", b2.frame.width === want.width && b2.frame.height === want.height && b2.frame.width <= C.SHOT_MAX_W && b2.frame.height <= C.SHOT_MAX_H, b2.frame.width + "x" + b2.frame.height + " vs " + want.width + "x" + want.height + " (screen " + d.bounds.width + "x" + d.bounds.height + " points, scale " + d.scaleFactor + ")");
        if (d.bounds.width < C.SHOT_MAX_W) log("NOTE: this screen is " + d.bounds.width + "x" + d.bounds.height + " points, smaller than 1372x887, so the frame is not shrunk (the app never enlarges).");
      } else check("a frame before typing", false, b2.error);
      const seqBefore = feed.seq();
      await feed.tick(); // a quiet look: the caret blinking must not count as a change
      log("probe difference with nothing typed (caret only):", statLast(), "threshold", F.CHANGE_MIN);
      for (let i = 0; i < 4; i++) { await sleep(270); await feed.tick(); log("  caret look " + (i + 1) + ":", statLast()); }
      const quiet = feed.seq() === seqBefore;

      await clipSeed();
      const typed = await native.type("hello from Coder").then((v) => v, (e) => ({ error: e.message }));
      log("type answered", typed);
      check("type ran", typed && !typed.error, JSON.stringify(typed));
      check("type pasted (not key by key)", typed && typed.method === "paste", JSON.stringify(typed));
      check("the field was read back after typing and holds the text (AXValue)", typed && typeof typed.field === "string" && typed.field.includes("hello from Coder"), JSON.stringify(typed && typed.field));
      const kept = await clipBoth();
      log("the clipboard after typing", kept);
      check("the person's clipboard is back after typing: its text", kept.text === SEED, JSON.stringify(kept));
      check("the person's clipboard is back after typing: its second type too", kept.custom === "kept-type", JSON.stringify(kept));
      await sleep(600);
      const af = await feed.view("test").catch((e) => ({ error: e.message }));
      log("probe difference after typing:", statLast(), "threshold", F.CHANGE_MIN, "seq", seqBefore, "→", feed.seq());
      check("a quiet screen is not a change", quiet, "seq " + seqBefore + " → " + feed.seq());
      check("the feed detects the change after typing (a new frame, not 'same')", af && !af.same && af.frame, af && af.same ? "feed said same: " + JSON.stringify(statLast()) : af && af.error ? af.error : "seq " + (af && af.seq));
      const after = af && af.frame ? af.frame : (await feed.view("test", { force: true }).catch(() => ({}))).frame;
      if (after) jpg("frame-after.jpg", after);

      // ── A line like code, with straight quotes and a double dash (smart quotes and dashes would change them if typed) ──
      await clipSeed();
      const typed2 = await native.type("\n" + CODE_LINE).then((v) => v, (e) => ({ error: e.message }));
      log("type (code line) answered", typed2);
      check("the code line was pasted", typed2 && typed2.method === "paste", JSON.stringify(typed2));
      const kept2 = await clipBoth();
      check("the person's clipboard is back after the second type step", kept2.text === SEED && kept2.custom === "kept-type", JSON.stringify(kept2));
      await sleep(300);
      const af2 = await feed.view("test", { force: true }).catch(() => ({}));
      if (af2 && af2.frame) jpg("frame-after-code.jpg", af2.frame);

      // ── cmd+a, then read it back: cmd+c and pbpaste ──
      await clipReset();
      const ka = await native.key(["cmd"], "a").then(() => true, (e) => e.message);
      check("key cmd+a ran", ka === true, String(ka));
      await sleep(300);
      const all = await copied(native);
      log("cmd+a, cmd+c: the clipboard holds", JSON.stringify(all));
      check("typing reached TextEdit: the text reads back 'hello from Coder', lowercase h (auto-capitalization is on)", all.includes("hello from Coder"), JSON.stringify(all));
      check("the code line reads back unchanged (straight quotes, a double dash, an apostrophe)", all.includes(CODE_LINE), JSON.stringify(all));
      check("cmd+a selected the whole text (exactly what was typed)", all === "hello from Coder\n" + CODE_LINE, JSON.stringify(all));

      // ── Scroll: enough lines to scroll, back to the top, then the wheel; the feed must see it move ──
      await native.key([], "right"); // the selection collapses at the end
      await native.type("\n" + Array.from({ length: 80 }, (_, i) => "line " + (i + 1)).join("\n"));
      await sleep(500);
      await native.key(["cmd"], "up");
      await sleep(500);
      await feed.view("test", { force: true });
      const sTop = feed.seq();
      const sc = await native.scroll(ex + 100, ey + 100, 0, 10).then(() => true, (e) => e.message);
      await sleep(600);
      const sv = await feed.view("test").catch((e) => ({ error: e.message, same: true }));
      log("probe difference after scrolling:", statLast());
      check("scroll ran", sc === true, String(sc));
      check("the feed sees the scroll (the view moved)", !sv.same, "seq " + sTop + " → " + feed.seq() + (sv.error ? " " + sv.error : ""));
      if (sv.frame) jpg("frame-scroll.jpg", sv.frame);

      // ── Drag: back to the top, drag across the first line to select part of it ──
      await native.key(["cmd"], "up");
      await sleep(400);
      const ed2 = ((await native.elements().catch(() => ({ elements: [] }))).elements || []).filter((e) => e.role === "text area").sort((a, b) => b.width * b.height - a.width * a.height)[0] || area || { x: te.x + 10, y: te.y + 40 };
      const lx = Math.round(ed2.x + 3), ly = Math.round(ed2.y + 9);
      await clipReset();
      const dr = await native.drag(lx, ly, lx + 60, ly).then(() => true, (e) => e.message);
      await sleep(300);
      const part = await copied(native);
      log("drag from", { x: lx, y: ly }, "to", { x: lx + 60, y: ly }, "— cmd+c: the clipboard holds", JSON.stringify(part));
      check("drag ran", dr === true, String(dr));
      check("the drag selected part of the first line", part.length >= 3 && part.length < "hello from Coder".length && "hello from Coder".startsWith(part), JSON.stringify(part));

      // ── clear: select all and delete, then paste ──
      await clipSeed();
      const typed3 = await native.type("cleared and replaced", { clear: true }).then((v) => v, (e) => ({ error: e.message }));
      log("type with clear answered", { method: typed3.method, error: typed3.error, field: typeof typed3.field === "string" ? typed3.field.slice(0, 80) : typed3.field });
      const kept3 = await clipBoth();
      check("the person's clipboard is back after the type step with clear", kept3.text === SEED && kept3.custom === "kept-type", JSON.stringify(kept3));
      // (The checker's own reset first, as for the other read-backs: a copy right after a clipboard change can come back empty.)
      await clipReset();
      await native.key(["cmd"], "a");
      await sleep(300);
      let cleared = await copied(native);
      if (!cleared || cleared === "(nothing copied)") { log("read-back came back", JSON.stringify(cleared), "- copying again"); await sleep(500); cleared = await copied(native); }
      check("type with clear replaced the whole text", cleared === "cleared and replaced", JSON.stringify(cleared.slice(0, 200)));
      check("type with clear: the field read back is exactly the new text", typed3.field === "cleared and replaced", JSON.stringify(typeof typed3.field === "string" ? typed3.field.slice(0, 200) : typed3.field));

      // ── Close: cmd+w, then the save sheet's "Don't Save" (or "Delete", its name for a new document), found by name ──
      await native.key(["cmd"], "w");
      let sheetBtn = null, buttons = [];
      for (let i = 0; i < 8 && !sheetBtn; i++) {
        await sleep(400);
        const dlg = await native.elements().catch(() => ({ elements: [] }));
        buttons = (dlg.elements || []).filter((e) => e.role === "button").map((e) => e.name);
        sheetBtn = (dlg.elements || []).find((e) => e.role === "button" && /^(don.?t save|delete)$/i.test(String(e.name).trim()));
      }
      log("after cmd+w: buttons", buttons, "→", sheetBtn ? sheetBtn.name : "none found");
      check("the save sheet's button is found by its name (Don't Save / Delete)", !!sheetBtn, JSON.stringify(buttons));
      if (sheetBtn) await native.click(Math.round(sheetBtn.x + sheetBtn.width / 2), Math.round(sheetBtn.y + sheetBtn.height / 2));
      let closed = false;
      for (let i = 0; i < 20 && !closed; i++) { await sleep(250); const ws = await native.windows().catch(() => []); closed = !ws.some((w) => /textedit/i.test(String(w.name || "")) && w.width > 100 && w.height > 100); }
      check("TextEdit's document closed without saving", closed, sheetBtn ? "clicked " + sheetBtn.name : "no sheet button");
      await native.key(["cmd"], "q").catch(() => {});
      await sleep(800);
      const still = await sh("/usr/bin/pgrep", ["-x", "TextEdit"]);
      check("TextEdit quit", still.code !== 0, still.out.trim());
      if (still.code !== 0) opened = false;
    } catch (e) {
      check("ran to the end", false, String((e && e.stack) || e));
    } finally {
      clearTimeout(timer);
      if (opened) { await sh("/usr/bin/pkill", ["-x", "TextEdit"]); log("killed TextEdit"); }
      try { if (native) native.stop(); } catch { /* gone */ }
      save();
      app.exit(checks.every((c) => c.ok) ? 0 : 1);
    }
  });
}
