// THE TEST RUNNER AND THE FASTER DEPLOY (2026-12-13, owner: "make deploys faster and less flaky"; coder/run-tests.mjs).
//   RN1  the four parts hold every test file exactly once, the same way every time, and are even by time
//   RN2  a file that fails once and passes on its second run: the run passes, and the file is named
//   RN3  a file that fails twice fails the run; a file that crashes counts as failed; nothing is skipped
//   RN4  many failed files are a real break: nothing is run again
//   RN4b a test file that never ends is stopped at its time limit and counts as failed; it does not hold the run
//   RN5  the deploy: four parts that match the runner, a fifth job for the root-only tests, and the deploy needs all of them
//   RN6  `npm test` goes through the runner; the image check runs with its button only
//   RN7  the tests' screenshots go to a temp folder unless UPDATE_SCREENS=1; no test file writes into docs/screens by itself
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { allTestFiles, partsOf, slowFiles, readShard, DEFAULT_SECONDS, RERUN_MAX, FILE_MINUTES } from "../run-tests.mjs";
import { screensDir } from "./shots.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.join(here, "..", "run-tests.mjs");
const read = (f) => readFileSync(path.join(here, "..", f), "utf8");
const DEPLOY = read("../.github/workflows/deploy-coder.yml");

test("RN1 the parts: every test file is in exactly one part, the split is the same every time, and the parts are even by time", () => {
  const files = allTestFiles(), secs = slowFiles();
  assert.deepEqual(files, readdirSync(here).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => "test/" + f), "every *.test.mjs in test/, and nothing else");
  assert.ok(files.length > 500);
  for (const n of [1, 2, 4, 6, 16]) {
    const parts = partsOf(files, n, secs);
    assert.equal(parts.length, n);
    assert.deepEqual(parts.flat().sort(), files, n + " parts: no file dropped, none twice");
    assert.equal(new Set(parts.flat()).size, files.length);
    assert.deepEqual(partsOf(files.slice().reverse(), n, secs), parts, "the same parts whatever order the files come in");
  }
  // Even by time: the heaviest part is within 5% of the lightest.
  const w = (f) => Number(secs[path.basename(f)]) || DEFAULT_SECONDS;
  for (const n of [4, 16]) {
    const sums = partsOf(files, n, secs).map((p) => p.reduce((a, f) => a + w(f), 0));
    assert.ok(Math.max(...sums) / Math.min(...sums) < 1.05, "even: " + sums.map((x) => Math.round(x)).join(", "));
  }
  // The slow files' list names only files that are there, and it is what makes the parts even.
  const names = new Set(files.map((f) => path.basename(f)));
  assert.ok(Object.keys(secs).length >= 30);
  for (const k of Object.keys(secs)) { assert.ok(names.has(k), k + " is in slow-files.json but is not a test file"); assert.ok(secs[k] > DEFAULT_SECONDS, k); }
  // A new test file needs no entry, and a list that is missing still gives whole parts.
  const more = partsOf(files.concat("test/brand-new.test.mjs"), 4, secs);
  assert.equal(more.flat().length, files.length + 1);
  assert.deepEqual(partsOf(files, 4, {}).flat().sort(), files);
  assert.deepEqual(slowFiles(path.join(here, "no-such-file.json")), {});
  assert.deepEqual([readShard("2/4"), readShard("4/4"), readShard("0/4"), readShard("5/4"), readShard("x"), readShard("")], [{ i: 2, n: 4 }, { i: 4, n: 4 }, null, null, null, null]);
  // The command's own answer: --list for the four parts is the whole suite.
  const listed = [1, 2, 3, 4].map((i) => spawnSync(process.execPath, [RUNNER, "--shard=" + i + "/4", "--list"], { encoding: "utf8" }).stdout.trim().split("\n"));
  assert.deepEqual(listed.flat().sort(), files);
  assert.equal(spawnSync(process.execPath, [RUNNER, "--shard=5/4", "--list"], { encoding: "utf8" }).status, 2);
  assert.equal(spawnSync(process.execPath, [RUNNER, "test/no-such.test.mjs"], { encoding: "utf8" }).status, 2);
});

/** The runner over small made-up test files, as its own program (not as a child of this test file's runner). */
function tryRunner(files, more = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "rn1213-"));
  const mark = path.join(dir, "mark");
  const BODY = {
    ok: 'import test from "node:test"; test("fine", () => {});',
    flaky: 'import test from "node:test"; import fs from "node:fs"; test("FL1 passes only the second time", () => { if (!fs.existsSync(process.env.RN_MARK)) { fs.writeFileSync(process.env.RN_MARK, "1"); throw new Error("first time"); } });',
    bad: 'import test from "node:test"; test("BD1 always fails", () => { throw new Error("always"); });',
    crash: 'import test from "node:test"; test("fine before the crash", () => {}); setTimeout(() => { throw new Error("boom"); }, 20);',
    hang: 'import test from "node:test"; test("fine, then the file never ends", () => {}); setInterval(() => {}, 1000);',
    skipped: 'import test from "node:test"; test("left out on purpose", { skip: "not here" }, () => {}); test("to do", { todo: true }, () => { throw new Error("not yet"); });',
  };
  const names = files.map((f, k) => { const n = path.join(dir, f + k + ".test.mjs"); writeFileSync(n, BODY[f.replace(/\d+$/, "")] + "\n"); return n; });
  const drive = path.join(dir, "drive.mjs");
  writeFileSync(drive, 'import { runTests } from ' + JSON.stringify(RUNNER) + ';\nconst r = await runTests(JSON.parse(process.argv[2]), JSON.parse(process.argv[3] || "{}"));\nconsole.log("\\nRESULT " + JSON.stringify(r));\nprocess.exit(r.code);\n');
  const env = { ...process.env, RN_MARK: mark, GITHUB_ACTIONS: more.github ? "true" : "", GITHUB_STEP_SUMMARY: more.github ? path.join(dir, "summary.md") : "" };
  delete env.NODE_TEST_CONTEXT;
  try {
    const r = spawnSync(process.execPath, [drive, JSON.stringify(names), JSON.stringify(more.options || {})], { encoding: "utf8", env, timeout: 120000 });
    const out = r.stdout + r.stderr, m = /\nRESULT (.*)\n/.exec(out);
    const base = (list) => list.map((f) => path.basename(f).replace(/\d+\.test\.mjs$/, ""));
    const res = m ? JSON.parse(m[1]) : null;
    return { status: r.status, out, again: res ? base(res.again) : null, twice: res ? base(res.twice) : null, summary: more.github && existsSync(env.GITHUB_STEP_SUMMARY) ? readFileSync(env.GITHUB_STEP_SUMMARY, "utf8") : "" };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("RN2 a file that fails and then passes on its second run: the run passes, and the file and its test are named so it gets fixed", () => {
  const r = tryRunner(["ok", "flaky", "skipped"], { github: true });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual([r.again, r.twice], [["flaky"], []]);
  assert.match(r.out, /SECOND RUN: 1 file failed and is run once more/);
  assert.match(r.out, /PASSED ONLY ON THE SECOND RUN[^\n]*\n[^\n]*flaky1\.test\.mjs\n\s+- FL1 passes only the second time/);
  assert.match(r.out, /TESTS PASSED, with 1 file needing a second run\./);
  // On GitHub: a warning on the run's page and a line in the run's summary.
  assert.match(r.out, /::warning title=Passed only on its second run::[^\n]*flaky1\.test\.mjs: FL1 passes only the second time/);
  assert.match(r.summary, /\*\*Passed only on the second run\*\*[^\n]*\n- `[^`\n]*flaky1\.test\.mjs`/);
  // Only the failed file is run again: the passing file's test shows once.
  assert.equal(r.out.split("✔ fine ").length - 1, 1);
  // A skipped test and a "to do" test are not failures, and are never run again.
  assert.doesNotMatch(r.out.slice(r.out.indexOf("SECOND RUN")), /skipped\d/);
  // All green: no second run at all.
  const g = tryRunner(["ok", "ok"]);
  assert.equal(g.status, 0);
  assert.match(g.out, /ALL TESTS PASSED: 2 files, first time/);
  assert.doesNotMatch(g.out, /SECOND RUN/);
});

test("RN3 a file that fails twice fails the run, whatever else passed on its second run; a file that crashes counts as failed", () => {
  const r = tryRunner(["ok", "bad", "flaky"], { github: true });
  assert.equal(r.status, 1, r.out);
  assert.deepEqual([r.again, r.twice], [["flaky"], ["bad"]]);
  assert.match(r.out, /FAILED TWICE:\n[^\n]*bad1\.test\.mjs\n\s+- BD1 always fails/);
  assert.match(r.out, /PASSED ONLY ON THE SECOND RUN/);
  assert.match(r.out, /TESTS FAILED\./);
  assert.match(r.out, /::error title=Failed twice::[^\n]*bad1\.test\.mjs/);
  const c = tryRunner(["crash", "ok"]);
  assert.equal(c.status, 1, c.out);
  assert.deepEqual(c.twice, ["crash"]);
  // The runner has no way to leave a test out: no skip, no "only", no pattern of names.
  const src = read("run-tests.mjs").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.doesNotMatch(src, /testNamePatterns|testSkipPatterns|only:|--test-only|--test-skip-pattern|--test-name-pattern/);
});

test("RN4 more failed files than the limit is a real break: nothing is run again and the run fails", () => {
  const many = Array.from({ length: RERUN_MAX + 1 }, () => "bad");
  const r = tryRunner(many.concat("ok"));
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.out, /SECOND RUN/);
  assert.match(r.out, new RegExp("TESTS FAILED in " + (RERUN_MAX + 1) + " files \\(more than " + RERUN_MAX + ": a real break, so nothing is run again\\)"));
  assert.equal(r.twice.length, RERUN_MAX + 1);
});

test("RN4b a test file that never ends is stopped at its time limit, counts as failed and is tried once more; the run ends", () => {
  const t0 = Date.now();
  const r = tryRunner(["hang", "ok"], { options: { fileMs: 1500 } });
  assert.equal(r.status, 1, r.out);
  assert.deepEqual(r.twice, ["hang"]);
  assert.match(r.out, /test timed out after 1500ms/);
  assert.match(r.out, /SECOND RUN: 1 file failed/);
  assert.ok(Date.now() - t0 < 60000, "it ended by itself");
  assert.ok(FILE_MINUTES >= 3 && FILE_MINUTES * 2 < 20, "two tries of a stuck file fit inside the deploy's 20-minute test step");
  assert.match(read("run-tests.mjs"), /timeout: fileMs/);
});

test("RN5 the deploy: live only from main and the secrets are checked first; sixteen test parts that are the runner's sixteen; the root-only tests beside them; the deploy job needs all of them", () => {
  const job = (name) => { const m = new RegExp("\\n  " + name + ":\\n([\\s\\S]*?)(?=\\n  [a-z-]+:\\n|$)").exec(DEPLOY.slice(DEPLOY.indexOf("\njobs:\n"))); return m ? m[1] : ""; };
  const jobs = [...DEPLOY.slice(DEPLOY.indexOf("\njobs:\n")).matchAll(/\n  ([a-z-]+):\n/g)].map((m) => m[1]);
  assert.deepEqual(jobs, ["allowed", "tests", "root-tests", "deploy"]);
  // The gate: before any test machine starts.
  assert.match(job("allowed"), /- name: "gofarther\.dev only from main"\n\s+if: env\.TARGET == 'live' && github\.ref != 'refs\/heads\/main'[\s\S]*?exit 1\n/);
  assert.match(job("allowed"), /- name: Check the secrets are there\n/);
  assert.doesNotMatch(job("allowed"), /needs:/);
  for (const j of ["tests", "root-tests"]) assert.match(job(j), /\n    needs: allowed\n/, j);
  // The parts: the list of parts and the command's "of N" are the same sixteen, and every part runs to its end.
  const t = job("tests");
  const parts = /\n        part: \[([\d, ]+)\]\n/.exec(t)[1].split(",").map((x) => Number(x.trim()));
  assert.deepEqual(parts, Array.from({ length: 16 }, (_, i) => i + 1));
  assert.ok(parts.length + 1 <= 20, "GitHub runs 20 jobs at once here: with more, some would wait");
  assert.match(t, /\n      fail-fast: false\n/);
  assert.match(t, /\n        run: CODER_TESTS_NEED_BROWSER=1 CODER_NO_MACHINE_BROWSER=1 CODER_ENABLE_PROMPT_SUGGESTION=false node run-tests\.mjs --shard=\$\{\{ matrix\.part \}\}\/16\n/);
  assert.doesNotMatch(DEPLOY, /node --test test\/\*\.test\.mjs/, "no step runs the whole suite on one machine");
  assert.equal(/continue-on-error/.test(t.slice(t.indexOf("- name: Run Coder's tests"))), false, "a failed part fails the deploy");
  // Chromium is still kept between deploys, in every part.
  assert.match(t, /uses: actions\/cache@v4\n\s+with:\n\s+path: ~\/\.cache\/ms-playwright\n\s+key: playwright-chromium-\d+\.\d+\.\d+-\$\{\{ runner\.os \}\}/);
  // The root-only tests: their own job.
  assert.match(job("root-tests"), /CODER_TESTS_NEED_ROOT=1 node --test test\/root-safety\.test\.mjs test\/room\.test\.mjs test\/sandbox\.test\.mjs test\/cloud-code-updates-1224\.test\.mjs\n/);
  // The deploy itself: only after all of them, and every deploying step is in it and nowhere else.
  const d = job("deploy");
  assert.match(d, /\n    needs: \[tests, root-tests\]\n/);
  assert.doesNotMatch(d, /\n    if:/, "nothing lets it run after a failed test job");
  for (const j of ["allowed", "tests", "root-tests"]) assert.doesNotMatch(job(j), /wrangler|CLOUDFLARE_API_TOKEN \}\}\n\s+run: npx|make-agent-bundle/, j + " deploys nothing");
  for (const s of ["node make-agent-bundle.mjs", "name: Make the token key", "r2 bucket create \"$BUCKET\"", "npx --yes wrangler@4.107.0 deploy\n", "node test-copy.mjs \"$COPY\"", "curl -fsS \"$SITE/health\""]) assert.ok(d.includes(s), s);
  // The target's values are the workflow's, so every job sees the same ones.
  const top = DEPLOY.slice(0, DEPLOY.indexOf("\njobs:\n"));
  for (const k of ["TARGET", "COPY", "BUCKET", "SITE"]) assert.match(top, new RegExp("\\nenv:\\n[\\s\\S]*\\n  " + k + ": \\$\\{\\{ "), k);
  assert.match(top, /\non:\n  workflow_dispatch:\n/);
  assert.doesNotMatch(top, /\n  (push|pull_request|schedule):/, "a push still starts nothing");
});

test("RN6 `npm test` goes through the runner; the cloud machine's image check runs with its button only, and nothing of it was deleted", () => {
  assert.equal(JSON.parse(read("package.json")).scripts.test, "node run-tests.mjs");
  const C = read("../.github/workflows/check-coder-image.yml");
  const on = C.slice(C.indexOf("\non:\n"), C.indexOf("\npermissions:")).split("\n").filter((l) => l.trim() && !/^\s*#/.test(l));
  assert.deepEqual(on, ["on:", "  workflow_dispatch:"]);
  for (const s of ["docker build -t coder:core coder/container", "docker build --build-arg CODER_IMAGE=full -t coder:full coder/container", "machine-tools.sh", "sandbox-check.mjs", "test/root-safety.test.mjs"]) assert.ok(C.includes(s), s);
  for (const f of ["container/Dockerfile", "test/machine-tools.sh", "test/sandbox-check.mjs", "test/room-check.mjs"]) assert.ok(existsSync(path.join(here, "..", f)), f);
});

test("RN7 the tests' screenshots go to a temp folder; only UPDATE_SCREENS=1 writes them into docs/screens, and no test file writes there by itself", () => {
  const kept = path.resolve(here, "..", "..", "docs", "screens") + path.sep;
  const tmp = screensDir({});
  assert.ok(tmp.endsWith(path.sep) && existsSync(tmp));
  assert.ok(!tmp.startsWith(kept) && path.resolve(tmp).startsWith(path.resolve(tmpdir())), tmp);
  assert.equal(screensDir({}), tmp, "one folder for the whole test file");
  assert.equal(screensDir({ UPDATE_SCREENS: "0" }), tmp);
  assert.equal(path.resolve(screensDir({ UPDATE_SCREENS: "1" })) + path.sep, kept);
  // The eleven files that wrote there on every run now ask the helper.
  for (const f of ["background-1201d", "helpers-chat-1130", "live-fixes-1130c", "own-market-1209", "pages-b-1207", "pages-grid-1130", "pages-round3-1130", "plugins-page-1209", "skills-reach-1206", "wfcard-1209", "workflow-1201"]) {
    const src = read("test/" + f + ".test.mjs");
    assert.match(src, /import \{ screensDir \} from "\.\/shots\.mjs";/, f);
    assert.match(src, /screensDir\(\)/, f);
    const code = src.split("\n").filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/ .*$/, "")).join("\n");
    assert.doesNotMatch(code, /docs\/screens\/|"docs", "screens"/, f + " names docs/screens only in its notes");
  }
});
