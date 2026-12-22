// APP UPDATES WITH THE REAL UPDATER LIBRARY (2026-12-22; docs/features/settings-accounts-updates.md): part "updates" of gap-app-live.mjs.
// A stand-in download server on this computer; nothing is published, and nothing is installed.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
export async function updates({ EXE, top, check, until }) {
  const body = Buffer.alloc(3_000_000, 7), sum = createHash("sha512").update(body).digest("base64"), wrong = createHash("sha512").update("other").digest("base64");
  const srv = createServer((q, s) => {
    const [, name, file] = new URL(q.url, "http://x").pathname.split("/");
    if (/^latest.*\.yml$/.test(file)) { const v = name === "none" ? "0.1.0" : "0.1.9", h = name === "bad" ? wrong : sum; return s.end("version: " + v + "\nfiles:\n  - url: app.exe\n    sha512: " + h + "\n    size: " + body.length + "\npath: app.exe\nsha512: " + h + "\nreleaseDate: '2026-12-22T00:00:00.000Z'\n"); }
    if (name === "missing" || file !== "app.exe") { s.writeHead(404); return s.end("no"); }
    s.writeHead(200, { "content-length": body.length });
    if (name === "cut") { s.write(body.subarray(0, 1_000_000)); return setTimeout(() => s.destroy(), 200); }
    s.end(body);
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const dir = join(top, "updates"); mkdirSync(dir, { recursive: true });
  const env = { ...process.env, GAPUPD_URL: "http://127.0.0.1:" + srv.address().port + "/", GAPUPD_DIR: dir }; for (const k of Object.keys(env)) if (/proxy$/i.test(k) || k === "ELECTRON_RUN_AS_NODE") delete env[k];
  let said = ""; const a = spawn(EXE, [fileURLToPath(new URL("./gap-updates-app.cjs", import.meta.url)), "--no-sandbox"], { env, stdio: ["ignore", "pipe", "pipe"] }); let over = false;
  a.on("exit", () => { over = true; }); for (const s of [a.stdout, a.stderr]) s.on("data", (d) => { said = (said + d).slice(-3000); });
  await until(() => over, 120000); if (!over) a.kill(); srv.closeAllConnections(); srv.close();
  const f = join(dir, "out.json"), out = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [], of = (n) => out.find((x) => x.name === n) || { seen: [], files: [] };
  const crash = out.find((x) => x.crash); if (crash || !out.length) check("the updater ran", false, crash ? crash.crash : said);
  const no = (n, why, what) => { const x = of(n); check(what, x.seen[0] === "available" && x.seen[1] === "available" && why.test(x.seen[2]) && x.installs === 0 && !x.files.length, JSON.stringify(x)); };
  no("bad", /didn’t pass its check/, "a file with the wrong checksum is refused, thrown away and said, and can be tried again");
  no("missing", /didn’t finish/, "a file that isn't there: said, and can be tried again");
  no("cut", /No connection|didn’t finish|didn’t pass/, "a download cut in the middle: said, and nothing half made is left");
  const g = of("good"); check("a good one is downloaded, and only then installed", g.seen[1] === "ready" && g.installs === 1 && g.files.length === 1, JSON.stringify(g));
  check("the same version: up to date", of("none").seen[0] === "none" && of("none").failed === false, JSON.stringify(of("none")));
  check("no server: it couldn't check, not up to date", of("offline").seen[0] === "none" && of("offline").failed === true, JSON.stringify(of("offline")));
}
