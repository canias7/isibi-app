// THE APPS' ICONS ON A REAL MAC (2026-12-21). Run by the Mac test button (.github/workflows/test-mac.yml, suite "icons"). Not
// part of `npm test`. The owner's app (0.1.84) crashed and restarted again and again when Screen control's App access was put
// on Full: the "Full: any app, but never these" box asks the main process for the icons of the never-these apps, all at once
// (voice-panels.js wantIcons → voice:computerIcon → computer-apps.js), and 0.1.84 made each with Electron's app.getFileIcon.
//
// Each part runs in its own Electron process, so a crash is seen (its exit signal) and the log says which call was last:
//   old-par   the 0.1.84 way: app.getFileIcon for every never-these app found on this Mac, all at once (as the box asks)
//   old-par2  the same, each path asked twice at once (the box and the + list together), three rounds
//   old-seq   the same, one at a time, each path logged before its call
//   old-sys   app.getFileIcon on every app of this Mac (the + list), 40 at once
//   new       the fix: computer-apps.js makeAppList's icon() on a Mac (child processes only) for the never-these apps and every
//             app of this Mac, all at once; the process must live and every app found here must get a PNG icon
// The old parts are evidence (their crash is reported, not failed); only "new" decides the result.
//   node test/app-icons-live.mjs     (from coder/desktop, after npm ci)
// Out: APPICONS_OUT (default ./appicons-out): log-<part>.txt, results.json, icons/<app>.png (the new way's pictures).
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const DESK = resolve(HERE, "..");
const OUT = resolve(process.env.APPICONS_OUT || join(process.cwd(), "appicons-out"));
const PARTS = ["old-seq", "old-par", "old-par2", "old-sys", "new"];

if (!process.versions.electron) {
  mkdirSync(OUT, { recursive: true });
  const electron = require("electron");
  const results = [];
  for (const part of PARTS) {
    const env = { ...process.env, APPICONS_OUT: OUT, APPICONS_PART: part };
    delete env.ELECTRON_RUN_AS_NODE;
    const t0 = Date.now();
    const r = await new Promise((ok) => {
      const c = spawn(electron, [fileURLToPath(import.meta.url)], { cwd: DESK, env, stdio: "inherit" });
      const killer = setTimeout(() => { try { c.kill("SIGKILL"); } catch { /* gone */ } }, 240_000);
      c.on("exit", (code, signal) => { clearTimeout(killer); ok({ code, signal }); });
    });
    const log = join(OUT, "log-" + part + ".txt");
    const text = existsSync(log) ? readFileSync(log, "utf8") : "";
    const done = /^DONE /m.test(text);
    const lastAsk = (text.match(/^ASK .*$/gm) || []).slice(-1)[0] || "";
    const answered = (text.match(/^GOT /gm) || []).length, asked = (text.match(/^ASK /gm) || []).length;
    const crashed = !done || r.signal != null || (r.code !== 0 && r.code !== 1);
    results.push({ part, code: r.code, signal: r.signal, crashed, asked, answered, lastAsk, ms: Date.now() - t0, summary: (text.match(/^DONE (.*)$/m) || [])[1] || "" });
    console.log("──── " + part + ": " + (crashed ? "CRASHED (exit " + r.code + ", signal " + r.signal + ")" : "lived (exit " + r.code + ")") + ", " + answered + "/" + asked + " answered" + (crashed && lastAsk ? ", last asked: " + lastAsk : ""));
    console.log(text.split("\n").slice(-60).join("\n"));
  }
  writeFileSync(join(OUT, "results.json"), JSON.stringify(results, null, 2));
  console.log("\nRESULTS");
  for (const r of results) console.log("RESULT " + r.part + " " + (r.crashed ? "CRASHED signal=" + r.signal + " code=" + r.code + " last=" + r.lastAsk : "LIVED code=" + r.code) + " " + r.answered + "/" + r.asked + " " + r.summary);
  const nw = results.find((r) => r.part === "new");
  process.exit(nw && !nw.crashed && nw.code === 0 ? 0 : 1);
} else {
  runInElectron();
}

function runInElectron() {
  const { app } = require("electron");
  const A = require("../computer-apps.js");
  const C = require("../computer.js");
  const part = process.env.APPICONS_PART;
  const LOG = join(OUT, "log-" + part + ".txt");
  writeFileSync(LOG, "");
  const log = (s) => appendFileSync(LOG, s + "\n");
  app.on("window-all-closed", () => {});
  const all = A.readApps({ platform: "darwin" });
  const findApp = (name) => all.find((a) => a.name.toLowerCase() === name.toLowerCase()) || all.find((a) => C.appMatches(name, [a.name])) || null;
  const never = C.DEFAULT_BLOCKED.map((n) => ({ n, a: findApp(n) }));
  log("apps on this Mac: " + all.length);
  log("never-these found here: " + never.filter((x) => x.a).map((x) => x.n + " → " + x.a.path).join(" | "));
  const oldOne = async (p, tag) => {
    log("ASK " + tag + " " + p);
    try { const img = await app.getFileIcon(p, { size: "large" }); log("GOT " + tag + " " + p + " " + (img && !img.isEmpty() ? img.getSize().width + "px" : "empty")); } catch (e) { log("GOT " + tag + " " + p + " error " + (e && e.message)); }
  };
  app.whenReady().then(async () => {
    const t0 = Date.now();
    const paths = never.filter((x) => x.a).map((x) => x.a.path);
    if (part === "old-seq") { for (const p of paths) await oldOne(p, "seq"); log("DONE " + paths.length + " one at a time"); }
    else if (part === "old-par") { await Promise.all(paths.map((p) => oldOne(p, "par"))); log("DONE " + paths.length + " at once"); }
    else if (part === "old-par2") { for (let round = 0; round < 3; round++) await Promise.all([...paths, ...paths].map((p) => oldOne(p, "par2#" + round))); log("DONE " + paths.length + "x2, three rounds"); }
    else if (part === "old-sys") { for (let i = 0; i < all.length; i += 40) await Promise.all(all.slice(i, i + 40).map((a) => oldOne(a.path, "sys"))); log("DONE " + all.length + " apps, 40 at once"); }
    else if (part === "new") {
      mkdirSync(join(OUT, "icons"), { recursive: true });
      const L = A.makeAppList({ platform: "darwin", getFileIcon: () => { throw new Error("getFileIcon must not be called on a Mac"); } });
      const names = [...C.DEFAULT_BLOCKED, ...all.map((a) => a.name)];
      let made = 0, none = 0, bad = 0;
      const tFirst = Date.now();
      // (All at once, as the box and the + list ask; the same app twice at once too.)
      const got = await Promise.all([...names, ...C.DEFAULT_BLOCKED].map(async (n) => { log("ASK new " + n); const u = await L.icon(n); log("GOT new " + n + " " + (u ? u.length + " chars" : "none")); return [n, u]; }));
      const firstMs = Date.now() - tFirst;
      for (const [n, u] of got) {
        if (u && !/^data:image\/png;base64,/.test(u)) bad++;
        else if (u) { made++; try { writeFileSync(join(OUT, "icons", n.replace(/[^\w .-]/g, "_") + ".png"), Buffer.from(u.split(",")[1], "base64")); } catch { /* kept in memory only */ } }
        else none++;
      }
      // (Asked again: kept, no new child process.)
      const t2 = Date.now(); for (const n of names) await L.icon(n); const againMs = Date.now() - t2;
      const foundNever = never.filter((x) => x.a).map((x) => x.n);
      const neverMissing = foundNever.filter((n) => !got.find(([m, u]) => m === n && u));
      log("never-these found here without an icon: " + (neverMissing.join(", ") || "none"));
      const appsMissing = all.map((a) => a.name).filter((n) => !got.find(([m, u]) => m === n && u));
      log("apps of this Mac without an icon: " + (appsMissing.join(", ") || "none"));
      log("DONE made=" + made + " none=" + none + " bad=" + bad + " firstMs=" + firstMs + " againMs=" + againMs + " neverFound=" + foundNever.length + " neverWithoutIcon=" + neverMissing.length + " appsWithoutIcon=" + appsMissing.length + "/" + all.length);
      app.exit(bad === 0 && made > 0 && neverMissing.length === 0 && appsMissing.length === 0 && againMs < 2000 ? 0 : 1);
      return;
    }
    log("took " + (Date.now() - t0) + "ms");
    app.exit(0);
  });
}
