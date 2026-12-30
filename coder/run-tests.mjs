// CODER'S TEST RUNNER (2026-12-13, "make deploys faster and less flaky"). `npm test` and the deploy both run the tests
// through this file, so they behave the same everywhere.
//
//   node run-tests.mjs                     every test file in test/ (what `npm test` does)
//   node run-tests.mjs --shard=2/19        the second of nineteen even parts (the deploy runs them on nineteen machines)
//   node run-tests.mjs --shard=2/4 --list  only prints that part's files
//   node run-tests.mjs test/a.test.mjs     just the files named
//   node run-tests.mjs --times=file.json   also writes how long each file took (to refresh test/slow-files.json)
//
// TWO THINGS IT ADDS to plain `node --test`:
// 1. THE PARTS. The files are dealt into N parts by how long each takes (test/slow-files.json holds the slow ones'
//    seconds; every other file counts as DEFAULT_SECONDS), the slowest first, each to the part that is lightest so far.
//    The same files always give the same parts, every file is in exactly one part, and a new test file needs no entry.
// 2. ONE MORE TRY FOR A FAILED FILE. A file that fails is run once more, alone, after the others. The run passes only
//    when every such file passes its second run; a file that fails twice fails the run. Every file that needed its second
//    run is printed by name at the end (and on GitHub as a warning and in the run's summary), so a test that only
//    sometimes passes stays in sight and gets fixed. No test is ever skipped or switched off here. When more than
//    RERUN_MAX files fail, that is a real break, not chance: nothing is run again and the run fails at once.
// 3. A TIME LIMIT FOR EACH FILE (FILE_MINUTES; the slowest files take five to six minutes on a busy machine). A test file that never
//    ends (it happens when a failed test leaves something running) used to hold the whole run until the deploy's own
//    limit. Now it is stopped, counts as failed, and gets its one more try like any other.
import { run } from "node:test";
import { spec } from "node:test/reporters";
import { readdirSync, readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SECONDS = 2;
export const RERUN_MAX = 10;
export const FILE_MINUTES = 8;

/** Every test file of the suite, sorted by name (as the shell's test/*.test.mjs gave them). */
export function allTestFiles(dir = path.join(HERE, "test")) {
  return readdirSync(dir).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => "test/" + f);
}

/** The slow files' seconds: { "name.test.mjs": seconds }. A missing or broken list only makes the parts less even. */
export function slowFiles(file = path.join(HERE, "test", "slow-files.json")) {
  try { const o = JSON.parse(readFileSync(file, "utf8")); return o && typeof o.seconds === "object" && o.seconds ? o.seconds : {}; } catch { return {}; }
}

/** The files dealt into `n` parts, even by time: [[files of part 1], …]. Each part's files are in name order. */
export function partsOf(files, n, seconds = {}) {
  const w = (f) => { const v = Number(seconds[path.basename(f)]); return v > 0 ? v : DEFAULT_SECONDS; };
  const parts = Array.from({ length: n }, () => ({ files: [], sum: 0 }));
  const order = [...new Set(files)].sort((a, b) => w(b) - w(a) || (a < b ? -1 : a > b ? 1 : 0));
  for (const f of order) {
    let k = 0;
    for (let i = 1; i < n; i++) if (parts[i].sum < parts[k].sum) k = i;
    parts[k].files.push(f); parts[k].sum += w(f);
  }
  return parts.map((p) => p.files.sort());
}

/** "2/4" → { i: 2, n: 4 }, or null when it is not a part of a whole. */
export function readShard(s) {
  const m = /^(\d+)\/(\d+)$/.exec(String(s || ""));
  if (!m) return null;
  const i = Number(m[1]), n = Number(m[2]);
  return n >= 1 && i >= 1 && i <= n ? { i, n } : null;
}

/** One pass over `files`: the test output goes to `out`; resolves with what failed and how long each file took. */
function pass(files, { concurrency, out, fileMs }) {
  return new Promise((done) => {
    const failed = new Map(), took = new Map();
    let ok = true, tests = 0;
    const rel = (f) => (f ? path.relative(HERE, f).split(path.sep).join("/") : "");
    const stream = run({ files: files.map((f) => path.resolve(HERE, f)), concurrency, cwd: HERE, timeout: fileMs });
    stream.on("test:fail", (d) => {
      if (d.todo !== undefined || d.skip !== undefined) return;
      const f = rel(d.file) || "(no file)";
      if (!failed.has(f)) failed.set(f, []);
      // (A file's own line, when it fails as a whole, carries the file's name: only the tests' names are kept.)
      if (d.name && rel(path.resolve(HERE, d.name)) !== f && d.name !== d.file) failed.get(f).push(d.name);
    });
    stream.on("test:pass", (d) => { if (d.nesting === 0 && d.details && d.details.type !== "suite") tests++; });
    stream.on("test:summary", (d) => { if (!d.file && d.success === false) ok = false; });
    // (How long a file took: its tests' own times, added up.)
    for (const ev of ["test:pass", "test:fail"]) {
      stream.on(ev, (d) => {
        const f = rel(d.file); if (!f || d.nesting !== 0 || !d.details) return;
        took.set(f, (took.get(f) || 0) + (Number(d.details.duration_ms) || 0));
      });
    }
    const shown = stream.compose(spec);
    shown.on("data", (c) => out.write(c));
    shown.on("end", () => done({ failed, took, ok, tests }));
  });
}

/** Runs the files, then the failed ones once more. Resolves with { code, again, twice }. */
export async function runTests(files, { out = process.stdout, concurrency = true, rerunMax = RERUN_MAX, times = "", fileMs = FILE_MINUTES * 60000 } = {}) {
  const say = (s) => out.write(s + "\n");
  const t0 = Date.now();
  const one = await pass(files, { concurrency, out, fileMs });
  const first = [...one.failed.keys()];
  if (times) { try { writeFileSync(times, JSON.stringify(Object.fromEntries([...one.took].sort((a, b) => b[1] - a[1]).map(([f, ms]) => [path.basename(f), Math.round(ms / 100) / 10])), null, 1) + "\n"); } catch { /* extra */ } }
  // (Every file of 5 s or more, so test/slow-files.json can be refreshed from the deploy's own logs.)
  const slowest = [...one.took].sort((a, b) => b[1] - a[1]).filter(([, ms], i) => i < 10 || ms >= 5000);
  if (slowest.length > 1) { say("\nThe slowest files:"); for (const [f, ms] of slowest) say("  " + (ms / 1000).toFixed(1).padStart(6) + " s  " + f); }
  if (!first.length) {
    if (!one.ok) { say("\nTESTS FAILED, and no test file was named as the one that failed. Nothing was run again."); return { code: 1, again: [], twice: [] }; }
    say("\nALL TESTS PASSED: " + files.length + " files, first time, in " + Math.round((Date.now() - t0) / 1000) + " s.");
    return { code: 0, again: [], twice: [] };
  }
  if (first.includes("(no file)") || first.length > rerunMax) {
    say("\nTESTS FAILED in " + first.length + " files" + (first.length > rerunMax ? " (more than " + rerunMax + ": a real break, so nothing is run again)" : "") + ":");
    for (const f of first) say("  " + f + nameList(one.failed.get(f)));
    return { code: 1, again: [], twice: first };
  }
  say("\n" + "=".repeat(100));
  say("SECOND RUN: " + first.length + " file" + (first.length === 1 ? "" : "s") + " failed and " + (first.length === 1 ? "is" : "are") + " run once more, one at a time:");
  for (const f of first) say("  " + f + nameList(one.failed.get(f)));
  say("=".repeat(100) + "\n");
  const two = await pass(first, { concurrency: 1, out, fileMs });
  const twice = first.filter((f) => two.failed.has(f)), healed = first.filter((f) => !two.failed.has(f));
  // (A second run that failed without naming a file is a failure of all of them.)
  if (!two.ok && !twice.length) { twice.push(...first); healed.length = 0; }
  say("\n" + "=".repeat(100));
  if (healed.length) {
    say("PASSED ONLY ON THE SECOND RUN (these tests pass sometimes and fail sometimes; they need fixing):");
    for (const f of healed) say("  " + f + nameList(one.failed.get(f)));
  }
  if (twice.length) {
    say("FAILED TWICE:");
    for (const f of twice) say("  " + f + nameList(two.failed.get(f) && two.failed.get(f).length ? two.failed.get(f) : one.failed.get(f)));
  }
  say(twice.length ? "TESTS FAILED." : "TESTS PASSED, with " + healed.length + " file" + (healed.length === 1 ? "" : "s") + " needing a second run.");
  say("=".repeat(100));
  github(healed, twice, one.failed);
  return { code: twice.length ? 1 : 0, again: healed, twice };
}

const nameList = (names) => (names && names.length ? "\n" + [...new Set(names)].slice(0, 12).map((n) => "      - " + n).join("\n") : "");

/** On GitHub: a warning on the run's page for each file that needed its second run, and a line in the run's summary. */
function github(healed, twice, names) {
  if (!process.env.GITHUB_ACTIONS) return;
  const clean = (s) => String(s).replace(/[\r\n]+/g, " ").replace(/%/g, "%25");
  for (const f of healed) console.log("::warning title=Passed only on its second run::" + clean(f + ": " + [...new Set(names.get(f) || [])].slice(0, 6).join("; ")));
  for (const f of twice) console.log("::error title=Failed twice::" + clean(f));
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file || !(healed.length || twice.length)) return;
  const lines = [];
  if (healed.length) lines.push("**Passed only on the second run** (need fixing):", ...healed.map((f) => "- `" + f + "`"), "");
  if (twice.length) lines.push("**Failed twice:**", ...twice.map((f) => "- `" + f + "`"), "");
  try { appendFileSync(file, lines.join("\n") + "\n"); } catch { /* the summary is extra */ }
}

async function main(argv) {
  let shard = null, list = false, times = "";
  const named = [];
  for (const a of argv) {
    if (a.startsWith("--shard=")) { shard = readShard(a.slice(8)); if (!shard) { console.error("--shard wants a part of a whole, like 2/4."); return 2; } }
    else if (a === "--list") list = true;
    else if (a.startsWith("--times=")) times = path.resolve(a.slice(8));
    else if (a.startsWith("--")) { console.error("Unknown option: " + a); return 2; }
    else named.push(a.split(path.sep).join("/"));
  }
  for (const f of named) if (!existsSync(path.resolve(HERE, f))) { console.error("No such test file: " + f); return 2; }
  let files = named.length ? named : allTestFiles();
  if (shard) files = partsOf(files, shard.n, slowFiles())[shard.i - 1];
  if (list) { for (const f of files) console.log(f); return 0; }
  if (!files.length) { console.error("No test files to run."); return 2; }
  // (As `npm test` always ran them: Coder's follow-up suggestions are off in the tests unless a test turns them on.)
  if (process.env.CODER_ENABLE_PROMPT_SUGGESTION === undefined) process.env.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  if (shard) console.log("Part " + shard.i + " of " + shard.n + ": " + files.length + " test files.\n");
  const r = await runTests(files, { times });
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // (Ended only once all it printed is out: into a pipe, an exit at once now and then lost the last lines, so --list left files
  // out and a run could lose its last words. RN1, 2026-12-22.)
  const end = (code) => process.stdout.write("", () => process.exit(code));
  main(process.argv.slice(2)).then(end, (e) => { console.error(e); end(1); });
}
