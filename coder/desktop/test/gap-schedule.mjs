// THE SCHEDULE PAGE, PRIVATE CHATS AFTER A CRASH, KEEPING CHATS AND THE UNIT TESTS, IN THE REAL DESKTOP APP (2026-12-22;
// docs/features/schedule-memory-private.md): parts "schedule", "crash" and "units" of gap-app-live.mjs. Real clock, no AI call.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync, rmSync, statSync, utimesSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const list = (p) => p.run("return await window.gofartherDesktop.scheduled.list();");
const taskOf = async (p, name) => (await list(p)).find((t) => t.name === name);
const runsOf = (t) => (t && (t.history || t.runs)) || [];

export async function schedule({ p, proj, gone, ud, check, log, sleep, until, SCRIPT, asked, openApp, killApp }) {
  SCRIPT.push({ mark: "Say SCREEN-RAN", steps: [], end: "SCREEN-RAN" }, { mark: "Say NO-FOLDER", steps: [], end: "NO-FOLDER" }, { mark: "Say LONG-RUN", steps: [["bash", { command: "sleep 90", description: "Wait" }]], end: "LONG-RUN" });
  await p.run("const L = window.gofartherDesktop.local; for (const f of " + JSON.stringify([proj, gone]) + ") { const x = (await L.recent()).find((y) => y.path === f); if (!x) throw new Error('not on the list: ' + f); if (!x.trusted) await L.trust(f); }");
  const at = new Date(Math.ceil((Date.now() + 45_000) / 60000) * 60000), cron = at.getMinutes() + " " + at.getHours() + " * * *";
  const make = (name, prompt, folder, schedule) => p.run("const r = await window.gofartherDesktop.scheduled.create(" + JSON.stringify({ name, prompt, folder, schedule, mode: "auto" }) + "); return r;");
  for (const [n, t, f, s] of [["screen-task", "Say SCREEN-RAN", proj, { kind: "custom", cron }], ["gone-task", "Say NO-FOLDER", gone, { kind: "custom", cron }], ["long-task", "Say LONG-RUN", proj, { kind: "manual" }]]) { const r = await make(n, t, f, s); check("made " + n, r && !r.error, JSON.stringify(r).slice(0, 200)); }
  // The folder of one is deleted before its time.
  rmSync(gone, { recursive: true, force: true, maxRetries: 5 });
  const ran = await until(() => asked.find((a) => a.users.some((u) => u.includes("Say SCREEN-RAN"))), 420000, 1000);
  check("the task ran at its time, not before", ran && ran.at >= at.getTime() - 1000, ran ? Math.round((ran.at - at.getTime()) / 1000) + " s after" : "not in 7 minutes");
  const bad = await until(async () => { const h = runsOf(await taskOf(p, "gone-task")); return h[0] && h[0].status === "failed" ? h : null; }, 420000, 1000);
  check("the one whose folder was deleted: one failed run with its reason, no chat and no model call", bad && bad.length === 1 && !bad[0].chat && /folder/i.test(bad[0].why || "") && !asked.some((a) => a.users.some((u) => u.includes("Say NO-FOLDER"))), JSON.stringify(bad || runsOf(await taskOf(p, "gone-task"))).slice(0, 300));
  const ok = await until(async () => { const t = await taskOf(p, "screen-task"); return t && !t.running && runsOf(t)[0] && runsOf(t)[0].chat ? t : null; }, 60000);
  check("the good one: in its history once, with its chat, and still on", ok && runsOf(ok).length === 1 && ok.enabled, JSON.stringify(ok).slice(0, 300));
  // The app is killed in the middle of a run.
  const r = await p.run("return await window.gofartherDesktop.scheduled.runNow('long-task');"); check("Run now starts it", r && !r.error, JSON.stringify(r).slice(0, 160));
  check("it is at work", await until(() => asked.find((a) => a.users.some((u) => u.includes("Say LONG-RUN"))), 60000));
  await sleep(3000); const raw = readFileSync(join(ud, "scheduled-tasks.json"), "utf8");
  await killApp(); let whole = true; try { JSON.parse(readFileSync(join(ud, "scheduled-tasks.json"), "utf8")); } catch { whole = false; }
  check("killed mid-run: the list on disk is whole", whole && raw.includes("long-task"));
  p = (await openApp()).p;
  const cut = await until(async () => { const t = await taskOf(p, "long-task"); return t && runsOf(t)[0] && runsOf(t)[0].status === "failed" ? t : null; }, 30000);
  check("opened again: that run is failed, and says the app was closed; the task is not stuck", cut && !cut.running && /closed before this run finished/.test(runsOf(cut)[0].why || ""), JSON.stringify(cut || (await taskOf(p, "long-task"))).slice(0, 300));
  check("all three are still there", (await list(p)).filter((t) => ["screen-task", "gone-task", "long-task"].includes(t.name)).length === 3);
  await p.click('#cdSideSchedule');
  await sleep(1500); await p.shot("schedule-page");
  for (const n of ["screen-task", "gone-task", "long-task"]) await p.run("return await window.gofartherDesktop.scheduled.remove(" + JSON.stringify(n) + ");");
  check("deleted: none left", !(await list(p)).some((t) => /^(screen|gone|long)-task$/.test(t.name)));
  return p;
}

export async function crash({ p, home, ud, proj, check, log, sleep, until, st, newChat, idle, SCRIPT, task, filesWith, store, answerCards, openApp, killApp }) {
  const W = "PRIVMARK" + Date.now().toString(36).toUpperCase();
  const temps = () => { const out = []; for (const d of [tmpdir(), "/tmp/coder-scratch"]) try { for (const n of readdirSync(d)) if (/priv-[a-z0-9]{16}/.test(n)) out.push(join(d, n)); } catch { /* none */ } return out; };
  const where = () => [...filesWith(home, W), ...filesWith(ud, W)];
  const wide = Buffer.from(W, "utf16le").toString("latin1");
  const go = async (n) => {
    const id = await newChat(p, W + " " + task("SETUP-CRASH" + n, [["bash", { command: "node -e \"for (let i = 0; i < 9000; i++) console.log('" + W + " line ' + i)\"", description: "Long output" }], ["todo_write", { todos: [{ content: W + " a step", status: "in_progress", activeForm: W }] }]]), { priv: true });
    await answerCards(p, "yes", 60000); await idle(p); return id;
  };
  const id = await go(1);
  check("the chat is private, its command ran and it answered", /^priv-/.test(id) && (await st(p, "return JSON.stringify(S.events);")).includes(W + " line 1"), id);
  const live = temps().filter((d) => d.includes(id)); log("  (its temporary folders while open: " + (live.join(" ") || "none") + ")");
  // (Half a message typed, plan mode turned on by hand: what the page keeps per chat.)
  await p.click("#cdIn"); await p.send("Input.insertText", { text: W + " half typed" }); await sleep(1500);
  check("while it is open its words are in no file of the app or the home folder", !where().length, where().join(" "));
  const keys = await p.run("return Object.keys(localStorage).concat(Object.keys(sessionStorage)).filter((k) => /priv-[a-z0-9]{16}/.test(k) || /priv-[a-z0-9]{16}|" + W + "/.test(localStorage.getItem(k) || sessionStorage.getItem(k) || ''));");
  check("nor in what the page keeps in the browser", !keys.length, keys.join(" "));
  await killApp(); await sleep(2000);
  check("the app killed: no file has its words or its name", !where().length && !filesWith(ud, id).length && !filesWith(home, id).length && !filesWith(ud, W, wide).length, [...where(), ...filesWith(ud, id), ...filesWith(home, id)].join(" "));
  p = (await openApp()).p;
  const swept = await until(() => !temps().some((d) => d.includes(id)) || null, 20000);
  check("opened again: its temporary folders are gone", swept, temps().join(" "));
  check("it is not in the list, and nothing of it is on Coder's server", !(await st(p, "return (S.projects || []).some((x) => x.id === '" + id + "');")) && ![...store].some(([k, x]) => k.includes(id) || Buffer.from(x.v).includes(W)));
  // Deleted from the page, then the app is closed in the ordinary way by the harness.
  const two = await go(2);
  await p.run("document.querySelector('[data-rowmenu=\"" + two + "\"]').click();"); await sleep(400);
  await p.run("document.querySelector('[data-delete=\"" + two + "\"]').click();"); await p.click(".cd-sure-yes");
  check("closed by hand: its temporary folders go at once", await until(() => !temps().some((d) => d.includes(two)) || null, 20000), temps().join(" "));
  check("and its words are in no file", !where().length && !filesWith(ud, two).length, [...where(), ...filesWith(ud, two)].join(" "));
  // KEEPING CHATS, with the real app's own files: a chat deleted on the account long ago goes at the next list; memory stays.
  const root = join(home, ".coder", "projects"), dir = join(root, readdirSync(root).find((n) => statSync(join(root, n)).isDirectory()) || "-x"); mkdirSync(join(dir, "memory"), { recursive: true });
  const old = join(dir, "local-longgone1.plan.json"), young = join(dir, "local-younggone1.plan.json"), mem = join(dir, "memory", "old-note.md");
  for (const f of [old, young, mem]) writeFileSync(f, "{}");
  const t = Date.now() / 1000 - 40 * 86400; utimesSync(old, t, t); utimesSync(mem, t, t);
  const again = async () => { await p.run("location.reload();").catch(() => {}); await sleep(3000); await until(() => p.run("return !!document.querySelector('#cdSideNew') && !!(window.CoderView && window.CoderView._state.projects);"), 30000); await sleep(3000); };
  await again(); check("the first time, before the person has answered the notice: nothing is deleted", existsSync(old) && existsSync(young) && existsSync(mem));
  const saved = await p.run("const a = window.Auth, t = await a.accessToken(); return (await fetch('/api/coder/settings', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'x-coder-proof': a.proof(), 'content-type': 'application/json' }, body: JSON.stringify({ prefs: { keepChatsAsked: true } }) })).status;");
  check("the notice answered", saved === 200, saved); await again();
  check("a chat gone from the account and quiet for 40 days loses its files at the next list; a new one and the memory stay", (await until(() => !existsSync(old) || null, 30000)) && existsSync(young) && existsSync(mem), [old, young, mem].map(existsSync).join(" "));
  await sleep(3000); await until(() => st(p, "return !!document.querySelector('#cdSideNew');"), 30000);
  return p;
}

/** The files these screens are kept by, under node's own tests on this system. */
export function units({ check, log }) {
  const at = (f) => fileURLToPath(new URL(f, import.meta.url));
  for (const f of ["./schedule-1222.test.mjs", "./chat-retention-1219.test.mjs", "./private-1219.test.mjs", "./session-crons-1221.test.mjs", "../../test/keep-chats-1222.test.mjs", "../../test/memory-limits-1222.test.mjs"]) {
    const r = spawnSync(process.execPath, ["--test", "--test-concurrency=1", at(f)], { encoding: "utf8", timeout: 240000 }), n = (k) => Number((new RegExp("^(?:#|ℹ) " + k + " (\\d+)", "m").exec(r.stdout || "") || [])[1]);
    check(f.split("/").pop() + ": " + n("pass") + " passed, " + n("skipped") + " skipped", r.status === 0 && n("fail") === 0 && n("pass") > 0, r.status === 0 ? "" : String(r.stdout).split("\n").filter((l) => /^\s*(not ok|✖|error:|\s*[+-] )/.test(l)).slice(0, 12).join(" | "));
    if (r.status !== 0) log(String(r.stdout).slice(-3000));
  }
}
