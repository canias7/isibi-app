// COMPUTER CONTROL ON A REAL WINDOWS MACHINE (2026-12-17). Run by the Windows test button (.github/workflows/test-windows.yml,
// job "computer"). Not part of `npm test`: it moves the real mouse and types on the real screen.
//
// It drives the real computer-win.ps1 through the app's own code, the way main.js does: computer-native.js's makeNative
// (one PowerShell kept running, a line of JSON in and out per step, Electron's screen converting points and pixels), and the
// screen feed (computer-feed.js) fed by computer-shot.js's capture and probe on Electron's desktopCapturer. Steps, on Notepad:
// open it, list its elements, click into it, type, ctrl+a, scroll, drag, frames before and after typing, read the text back
// (UI Automation, in a separate PowerShell that is only the checker), close it. The DPI and scale factor are logged.
// Typing is by paste (2026-12-18): a clipboard with text and a second, private format is put there first and must be back
// after each type step; a line with straight quotes and a double dash must read back unchanged; type with clear replaces all.
//
//   node test/win-computer-live.mjs            (from coder/desktop, after npm ci: starts Electron on this same file)
// Out: WINCC_OUT (default ./wincc-out): frame-before.jpg, frame-after.jpg, frame-scroll.jpg, log.txt, results.json.
// Exit code 0 only when every check passed. No AI call, no network.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { spawn, execFile } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const OUT = resolve(process.env.WINCC_OUT || join(process.cwd(), "wincc-out"));

// ── Under plain Node: start Electron on this file, then print its log and pass on its result. ──
if (!process.versions.electron) {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron"); // the path of the Electron that npm ci installed
  const env = { ...process.env, WINCC_OUT: OUT };
  delete env.ELECTRON_RUN_AS_NODE;
  const c = spawn(electron, [fileURLToPath(import.meta.url)], { cwd: DESK, env, stdio: "inherit", windowsHide: false });
  const killer = setTimeout(() => { console.log("TIMEOUT: Electron ran over 6 minutes"); try { c.kill(); } catch { /* gone */ } }, 360_000);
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
  const { app, screen, desktopCapturer } = require("electron");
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

  // The checker (not the app's code): the clipboard, read and reset in its own PowerShell. Notepad's text comes back by ctrl+c
  // (sent through the helper like any key), so what was typed, what ctrl+a selected and what the drag selected can be read.
  const clipReset = () => runPs("Set-Clipboard -Value '(nothing copied)'; '{}'");
  const clipRead = () => runPs("$t = Get-Clipboard -Raw; @{ text = [string]$t } | ConvertTo-Json -Compress");
  // (The person's clipboard before a type step: text and a second, private format; both must be back after it.)
  const SEED = "the person's clipboard 42", SEED_FMT = "GoFartherTest";
  const clipSeed = () => runPs("Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.DataObject; $d.SetText(" + psq(SEED) + "); $d.SetData('" + SEED_FMT + "', 'kept-format'); [System.Windows.Forms.Clipboard]::SetDataObject($d, $true, 5, 60); '{}'");
  const clipBoth = () => runPs("Add-Type -AssemblyName System.Windows.Forms; $d = [System.Windows.Forms.Clipboard]::GetDataObject(); $c = $d.GetData('" + SEED_FMT + "'); if ($c -is [System.IO.Stream]) { $c = (New-Object System.IO.StreamReader($c, [System.Text.Encoding]::Unicode)).ReadToEnd() }; @{ text = [string]$d.GetData('UnicodeText'); custom = [string]$c; formats = @($d.GetFormats()) } | ConvertTo-Json -Compress");
  const CODE_LINE = 'say "hi" -- don\'t change';
  async function copied(native) { await native.key(["ctrl"], "c"); await sleep(400); const r = await clipRead(); return r && typeof r.text === "string" ? r.text.replace(/\r\n/g, "\n").replace(/\n$/, "") : "(" + JSON.stringify(r) + ")"; }

  /** Why the elements list is empty: what UI Automation sees under Notepad's window, raw, with the client-side providers. */
  function uiaDiag(pid) {
    const ps = `
$ErrorActionPreference='Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
try { [System.Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly([System.Reflection.AssemblyName]'UIAutomationClientsideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35') } catch { }
$o=@{}
try { $asm=[System.Reflection.Assembly]::Load('UIAutomationClientsideProviders, Version=4.0.0.0, Culture=neutral, PublicKeyToken=31bf3856ad364e35'); $o.csp=$asm.Location } catch { $o.csp='not loadable: ' + $_.Exception.Message }
$A=[System.Windows.Automation.AutomationElement]
$w=$A::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children,(New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, ${Number(pid) | 0})))
$o.window= if ($w) { $w.Current.ControlType.ProgrammaticName + ' ' + $w.Current.ClassName + ' ' + $w.Current.Name } else { 'none' }
$tree=New-Object System.Collections.ArrayList
function Walk($e,$d) { if ($d -gt 3 -or $tree.Count -gt 60) { return }; $c=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetFirstChild($e); while ($c) { try { [void]$tree.Add(('  '*$d) + $c.Current.ControlType.ProgrammaticName + ' [' + $c.Current.ClassName + '] ' + $c.Current.Name) } catch { [void]$tree.Add('err ' + $_.Exception.Message) }; Walk $c ($d+1); $c=[System.Windows.Automation.TreeWalker]::RawViewWalker.GetNextSibling($c) } }
if ($w) { try { Walk $w 0 } catch { [void]$tree.Add('walk failed: ' + $_.Exception.Message) } }
$o.tree=$tree.ToArray()
try { $o.all=$w.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition).Count } catch { $o.all='err ' + $_.Exception.Message }
$o | ConvertTo-Json -Compress -Depth 4`;
    return runPs(ps);
  }
  function psq(t) { return "'" + String(t).replace(/'/g, "''") + "'"; }
  function runPs(ps) {
    const exe = join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    const enc = Buffer.from(ps, "utf16le").toString("base64");
    return new Promise((ok) => execFile(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", enc], { timeout: 30_000, windowsHide: true }, (err, stdout, stderr) => {
      const line = String(stdout || "").trim().split(/\r?\n/).pop();
      try { ok(JSON.parse(line)); } catch { ok({ error: String((err && err.message) || stderr || stdout || "no answer").slice(0, 600) }); }
    }));
  }

  app.disableHardwareAcceleration();
  app.on("window-all-closed", () => { /* there are none; keep running */ });
  app.whenReady().then(async () => {
    let native = null, notepadPid = 0;
    const timer = setTimeout(() => { check("finished within 5 minutes", false); save(); app.exit(1); }, 300_000);
    try {
      // ── The screen, its DPI and scale, the way main.js sees it ──
      const d = screen.getPrimaryDisplay();
      const physW = Math.round(d.bounds.width * d.scaleFactor), physH = Math.round(d.bounds.height * d.scaleFactor);
      log("display", { id: d.id, bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor, dpi: Math.round(96 * d.scaleFactor), physical: physW + "x" + physH, all: screen.getAllDisplays().length });
      const want = C.shotSize(d.bounds.width, d.bounds.height);
      log("frame size the app aims for on this screen (computer.js shotSize):", want, "cap:", C.SHOT_MAX_W + "x" + C.SHOT_MAX_H);
      const dip = { x: Math.round(d.bounds.x + d.bounds.width / 2), y: Math.round(d.bounds.y + d.bounds.height / 2) };
      const phys = typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(dip) : dip;
      log("scaling: screen point", dip, "→ physical pixel", phys, "(identity at 100%)");
      check("DPI scaling converts points to pixels by the scale factor", Math.abs(phys.x - dip.x * d.scaleFactor) <= 2 && Math.abs(phys.y - dip.y * d.scaleFactor) <= 2, "scale " + d.scaleFactor);

      // ── The app's own wiring (main.js comp()) ──
      native = makeNative({ platform: process.platform, dir: DESK, toPhys: (p) => (typeof screen.dipToScreenPoint === "function" ? screen.dipToScreenPoint(p) : p), fromPhysRect: (r) => (typeof screen.screenToDipRect === "function" ? screen.screenToDipRect(null, r) : r) });
      check("the helper is supported on this system", native.supported === true, process.platform);
      const capture = makeCapture({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id, bounds: x.bounds }; }, compose: () => Promise.reject(new Error("no masks in this test")) });
      const probe = makeProbe({ sources: (o) => desktopCapturer.getSources(o), display: () => { const x = screen.getPrimaryDisplay(); return { id: x.id }; } });
      const probes = [];
      const feed = F.makeFeed({ probe: async () => { const p = await probe(); if (p) probes.push(p); return p; }, frame: ({ grid }) => capture({ mask: [], grid }) });
      const jpg = (name, f) => { writeFileSync(join(OUT, name), Buffer.from(f.data, "base64")); log("saved", name, f.width + "x" + f.height); };
      const diffLast = () => (probes.length >= 2 ? F.probeDiff(probes[probes.length - 2], probes[probes.length - 1]) : NaN);
      /** How the last two probes differ, in detail: the mean, the largest byte difference, and how many bytes moved a lot. */
      const statLast = () => {
        if (probes.length < 2) return {};
        const a = probes[probes.length - 2], b = probes[probes.length - 1];
        let max = 0, n8 = 0, n24 = 0, n48 = 0;
        for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i] - b[i]); if (v > max) max = v; if (v >= 8) n8++; if (v >= 24) n24++; if (v >= 48) n48++; }
        return { mean: +F.probeDiff(a, b).toFixed(3), max, bytesOver8: n8, bytesOver24: n24, bytesOver48: n48, bytes: a.length };
      };

      // ── Is there a desktop at all? ──
      const front0 = await native.frontApp().catch((e) => ({ error: e.message }));
      log("front app at start", front0);
      check("the PowerShell helper answers (frontApp)", front0 && !front0.error, JSON.stringify(front0));
      const before = await feed.view("test", { force: true }).catch((e) => ({ error: e.message }));
      if (!check("a frame can be captured from the screen", before && before.frame, before && before.error)) throw new Error("no screen capture: the runner has no interactive desktop the app can see");

      // ── open_app ──
      const openR = await native.openApp("notepad").then(() => true, (e) => e.message);
      check("open_app notepad", openR === true, String(openR));
      let np = null;
      for (let i = 0; i < 40 && !np; i++) {
        await sleep(250);
        const ws = await native.windows().catch(() => []);
        np = ws.find((w) => /notepad/i.test(String(w.process || "")) && w.width > 50);
      }
      if (!check("Notepad's window appears in the windows list", !!np, JSON.stringify(np))) throw new Error("Notepad never showed a window");
      notepadPid = np.pid;
      log("notepad window (points)", np);
      const inside = (r) => r.x >= d.bounds.x - 50 && r.y >= d.bounds.y - 50 && r.x + r.width <= d.bounds.x + d.bounds.width + 50 && r.y + r.height <= d.bounds.y + d.bounds.height + 50;
      check("Notepad's window is on the screen (points)", inside(np), JSON.stringify(np));
      const front1 = await native.frontApp().catch((e) => ({ error: e.message }));
      log("front app after open_app", front1, "(Windows may keep the focus elsewhere when the opener is a hidden process)");

      // ── Click into it so it is in front, then list its elements ──
      const cx = Math.round(np.x + np.width / 2), cy = Math.round(np.y + np.height / 2);
      await native.click(cx, cy);
      await sleep(500);
      const front2 = await native.frontApp().catch((e) => ({ error: e.message }));
      check("after a click on it, Notepad is the app in front", /notepad/i.test(String(front2.process || front2.name || "")), JSON.stringify(front2));
      const at = await native.appAt(cx, cy).catch((e) => ({ error: e.message }));
      check("appAt the click point is Notepad", /notepad/i.test(String(at.process || at.name || "")), JSON.stringify(at));

      const els = await native.elements().catch((e) => ({ error: e.message, elements: [] }));
      log("elements: app", els.app, "count", (els.elements || []).length);
      for (const e of (els.elements || []).slice(0, 60)) log("  ", e.role, JSON.stringify(e.name), e.x, e.y, e.width, e.height);
      if (!(els.elements || []).length) log("UI Automation's view of Notepad (diagnosis):", await uiaDiag(notepadPid));
      const edit = (els.elements || []).filter((e) => e.role === "text field" || e.role === "document").sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const menus = (els.elements || []).filter((e) => e.role === "menu item");
      check("the edit area is in the list", !!edit, JSON.stringify(edit));
      check("the menu is in the list (menu items such as File, Edit)", menus.length >= 2 && menus.some((m) => /file/i.test(m.name)), menus.map((m) => m.name).join(", "));
      const within = (e) => e && e.x >= np.x - 2 && e.y >= np.y - 2 && e.x + e.width <= np.x + np.width + 2 && e.y + e.height <= np.y + np.height + 2;
      check("the edit area's coordinates sit inside Notepad's window", within(edit) && edit.width > 100 && edit.height > 50, JSON.stringify(edit) + " in " + JSON.stringify(np));
      check("the menu items sit inside Notepad's window, above the edit area", menus.length > 0 && menus.every(within) && (!edit || menus.some((m) => m.y < edit.y)), JSON.stringify(menus.slice(0, 3)));

      // ── Click into the edit area, frame before, type, frame after ──
      const ex = edit ? Math.round(edit.x + 40) : cx, ey = edit ? Math.round(edit.y + 20) : cy;
      await native.click(ex, ey);
      await sleep(400);
      const b2 = await feed.view("test", { force: true });
      jpg("frame-before.jpg", b2.frame);
      check("frame size matches the app's target for this screen (about 1372x887 at most)", b2.frame.width === want.width && b2.frame.height === want.height && b2.frame.width <= C.SHOT_MAX_W && b2.frame.height <= C.SHOT_MAX_H, b2.frame.width + "x" + b2.frame.height + " vs " + want.width + "x" + want.height);
      if (d.bounds.width < C.SHOT_MAX_W) log("NOTE: this screen is " + d.bounds.width + "x" + d.bounds.height + " points, smaller than 1372x887, so the frame is not shrunk (the app never enlarges).");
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
      check("the field was read back after typing and holds the text (UI Automation)", typed && typeof typed.field === "string" && typed.field.includes("hello from Coder"), JSON.stringify(typed && typed.field));
      const kept = await clipBoth();
      log("the clipboard after typing", kept);
      check("the person's clipboard is back after typing: its text", kept.text === SEED, JSON.stringify(kept));
      check("the person's clipboard is back after typing: its second format too", Array.isArray(kept.formats) && kept.formats.includes(SEED_FMT) && /kept-format/.test(String(kept.custom)), JSON.stringify(kept));
      await sleep(300);
      const af = await feed.view("test");
      log("probe difference after typing:", statLast(), "threshold", F.CHANGE_MIN, "seq", seqBefore, "→", feed.seq());
      check("a quiet screen is not a change", quiet, "seq " + seqBefore + " → " + feed.seq());
      check("the feed detects the change after typing (a new frame, not 'same')", !af.same && af.frame, af.same ? "feed said same: " + JSON.stringify(statLast()) : "seq " + af.seq);
      const after = af.frame || (await feed.view("test", { force: true })).frame;
      jpg("frame-after.jpg", after);

      // ── A line like code, with straight quotes and a double dash ──
      await clipSeed();
      const typed2 = await native.type("\n" + CODE_LINE).then((v) => v, (e) => ({ error: e.message }));
      log("type (code line) answered", typed2);
      check("the code line was pasted", typed2 && typed2.method === "paste", JSON.stringify(typed2));
      const kept2 = await clipBoth();
      check("the person's clipboard is back after the second type step", kept2.text === SEED && Array.isArray(kept2.formats) && kept2.formats.includes(SEED_FMT), JSON.stringify(kept2));
      await sleep(300);
      const af2 = await feed.view("test", { force: true }).catch(() => ({}));
      if (af2 && af2.frame) jpg("frame-after-code.jpg", af2.frame);

      // ── A key combo, ctrl+a, then read it back: ctrl+c and the clipboard ──
      await clipReset();
      await native.key(["ctrl"], "a");
      await sleep(300);
      const all = await copied(native);
      log("ctrl+a, ctrl+c: the clipboard holds", JSON.stringify(all));
      check("typing reached Notepad: the text reads back 'hello from Coder'", all.includes("hello from Coder"), JSON.stringify(all));
      check("the code line reads back unchanged (straight quotes, a double dash, an apostrophe)", all.includes(CODE_LINE), JSON.stringify(all));
      check("ctrl+a selected the whole text (exactly what was typed)", all === "hello from Coder\n" + CODE_LINE, JSON.stringify(all));

      // ── Scroll: enough lines to scroll, back to the top, then the wheel; the feed must see it move ──
      await native.key([], "end");
      await native.type("\n" + Array.from({ length: 80 }, (_, i) => "line " + (i + 1)).join("\n"));
      await native.key(["ctrl"], "home");
      await sleep(400);
      await feed.view("test", { force: true });
      const sTop = feed.seq();
      const sc = await native.scroll(ex + 100, ey + 100, 0, 10).then(() => true, (e) => e.message);
      await sleep(500);
      const sv = await feed.view("test");
      log("probe difference after scrolling:", statLast());
      check("scroll ran", sc === true, String(sc));
      check("the feed sees the scroll (the view moved)", !sv.same, "seq " + sTop + " → " + feed.seq());
      if (sv.frame) jpg("frame-scroll.jpg", sv.frame);

      // ── Drag: back to the top, drag across the first line to select part of it ──
      await native.key(["ctrl"], "home");
      await sleep(300);
      const ed2 = (await native.elements().catch(() => ({ elements: [] }))).elements.filter((e) => e.role === "text field" || e.role === "document").sort((a, b) => b.width * b.height - a.width * a.height)[0] || edit || { x: np.x + 10, y: np.y + 60 };
      const lx = Math.round(ed2.x + 6), ly = Math.round(ed2.y + 10);
      await clipReset();
      const dr = await native.drag(lx, ly, lx + 90, ly).then(() => true, (e) => e.message);
      await sleep(300);
      const part = await copied(native);
      log("drag, ctrl+c: the clipboard holds", JSON.stringify(part));
      check("drag ran", dr === true, String(dr));
      check("the drag selected part of the first line", part.length >= 3 && part.length < "hello from Coder".length && "hello from Coder".startsWith(part), JSON.stringify(part));

      // ── clear: select all and delete, then paste ──
      await clipSeed();
      const typed3 = await native.type("cleared and replaced", { clear: true }).then((v) => v, (e) => ({ error: e.message }));
      log("type with clear answered", { method: typed3.method, error: typed3.error, field: typeof typed3.field === "string" ? typed3.field.slice(0, 80) : typed3.field });
      const kept3 = await clipBoth();
      check("the person's clipboard is back after the type step with clear", kept3.text === SEED && Array.isArray(kept3.formats) && kept3.formats.includes(SEED_FMT), JSON.stringify(kept3));
      // (The checker's own reset first, as for the other read-backs: a copy right after a clipboard change can come back empty.)
      await clipReset();
      await native.key(["ctrl"], "a");
      await sleep(300);
      let cleared = await copied(native);
      if (!cleared || cleared === "(nothing copied)") { log("read-back came back", JSON.stringify(cleared), "- copying again"); await sleep(500); cleared = await copied(native); }
      check("type with clear replaced the whole text", cleared === "cleared and replaced", JSON.stringify(cleared.slice(0, 200)));
      check("type with clear: the field read back is exactly the new text", typeof typed3.field === "string" && typed3.field.replace(/\r\n?/g, "\n").replace(/\n$/, "") === "cleared and replaced", JSON.stringify(typeof typed3.field === "string" ? typed3.field.slice(0, 200) : typed3.field));

      // ── Close Notepad: alt+f4, then "Don't save" ──
      await native.key(["alt"], "f4");
      await sleep(800);
      const dlg = await native.elements().catch(() => ({ elements: [] }));
      const dont = (dlg.elements || []).find((e) => e.role === "button" && /don.?t save/i.test(e.name));
      log("after alt+f4: front", dlg.app, "buttons", (dlg.elements || []).filter((e) => e.role === "button").map((e) => e.name));
      if (dont) await native.click(Math.round(dont.x + dont.width / 2), Math.round(dont.y + dont.height / 2));
      else await native.key([], "n");
      let gone = false;
      for (let i = 0; i < 20 && !gone; i++) { await sleep(250); const ws = await native.windows().catch(() => []); gone = !ws.some((w) => w.pid === notepadPid); }
      check("Notepad closed (alt+f4, Don't save)", gone, dont ? "clicked Don't save" : "pressed n");
      if (gone) notepadPid = 0;
    } catch (e) {
      check("ran to the end", false, String((e && e.stack) || e));
    } finally {
      clearTimeout(timer);
      if (notepadPid) { try { process.kill(notepadPid); log("killed Notepad", notepadPid); } catch { /* gone */ } }
      try { if (native) native.stop(); } catch { /* gone */ }
      save();
      app.exit(checks.every((c) => c.ok) ? 0 : 1);
    }
  });
}
