// MESSAGES SENT AND QUEUED WHILE CODER WORKS, IN THE REAL DESKTOP APP, AS AN IMPATIENT PERSON DOES IT (docs/features/chat.md,
// "In the real app, watched on the screen", 2026-12-22): parts "q-…" of tools-app-live.mjs, which gives them its app, page and
// server. Free: dry runs only. Every frame the window draws is looked at from inside the page (watch): where each message is, its
// label, the box, Stop, the scroll; and after each round what the page shows, what is saved and what the model was sent are compared.
//   "q-all" every part; "seed=<n>" the delays of an earlier run (printed at its start); "times=<n>" how often the timed ones repeat.
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const PARTS = ["q-moments", "q-cards", "q-end", "q-stop", "q-twice", "q-many", "q-commands", "q-back", "q-new", "q-switch", "q-two", "q-files", "q-scroll", "q-reload", "q-kill", "q-net", "q-wake", "q-private", "q-pictures"];

export default async function queueParts(T) {
  const { check, log, sleep, until, proj, MODEL, asked, saved, newChat, idle, st, setMode, textOf, NET, OUT, ONLY, OPTS } = T;
  const p = () => T.p(), run = (code) => p().run(code);
  const all = ONLY.includes("q-all"), part = (id, what, fn) => (all && !ONLY.includes(id) ? (ONLY.push(id), T.part(id, what, fn)) : T.part(id, what, fn));
  const SEED = Number(OPTS.seed) || Math.floor(Math.random() * 1e9), TIMES = Number(OPTS.times) || 6;
  let r0 = SEED >>> 0; const rnd = () => { r0 = (r0 + 0x6d2b79f5) >>> 0; let t = r0; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const between = (a, b) => Math.round(a + rnd() * (b - a));
  log("queue: seed=" + SEED + " times=" + TIMES);
  mkdirSync(join(proj, ".coder"), { recursive: true });

  // ── The model: a list of steps for the chat's next calls, then an answer that names the messages it answers ──
  const J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  const MARK = /ZQ\d+x\d+/g, scenes = new Map();
  const usage = { input_tokens: 10, output_tokens: 1, input_tokens_details: { cached_tokens: 0 } };
  const msg = (t) => ({ type: "message", role: "assistant", id: "m" + Math.random(), content: [{ type: "output_text", text: t }] });
  const call = (name, args) => ({ type: "function_call", id: "f" + Math.random().toString(16).slice(2, 10), call_id: "c" + Math.random().toString(16).slice(2, 10), name, arguments: JSON.stringify(args) });
  /** What the conversation has asked since the last answer: every mark of a message not yet named by an "ACK". */
  const unanswered = (items) => { const done = new Set(items.filter((x) => x.role === "assistant" && /ACK/.test(textOf(x.content))).flatMap((x) => textOf(x.content).match(MARK) || [])); return [...new Set(items.filter((x) => x.role === "user").flatMap((x) => textOf(x.content).match(MARK) || []))].filter((m) => !done.has(m)); };
  const words = (t, ms) => { const w = t.split(/(?<= )/), enc = new TextEncoder(), sse = (e) => enc.encode("data: " + JSON.stringify(e) + "\n\n"); let gone = false;
    return new Response(new ReadableStream({ async start(c) { try { for (const x of w) { if (gone) return; c.enqueue(sse({ type: "response.output_text.delta", output_index: 0, delta: x })); await sleep(ms / w.length); } c.enqueue(sse({ type: "response.completed", response: { id: "r", status: "completed", output: [msg(t)], usage } })); c.close(); } catch { /* stopped */ } }, cancel() { gone = true; } }), { status: 200, headers: { "content-type": "text/event-stream" } }); };
  const calls = []; // (every call of a chat: { at, tag, items })
  MODEL.hook = async (req, { chat, text }) => {
    const items = Array.isArray(req.input) ? req.input : [], users = items.filter((x) => x && x.role === "user").map((x) => textOf(x.content));
    if (users.some((u) => /HELPER-Q/.test(u)) && !users.some((u) => /TAG-\w+/.test(u))) { if (!chat) return null; const n = items.filter((x) => x.type === "function_call_output").length; return n ? J({ id: "r", status: "completed", output: [msg("HELPER-DONE")], usage }) : (await sleep(200), J({ id: "r", status: "completed", output: [call("bash", { command: "sleep 2", description: "Helper waits" })], usage })); }
    const tag = (/TAG-\w+/.exec(users.join("\n")) || [])[0], sc = tag && scenes.get(tag);
    if (!sc) return null;
    if (!chat) { if (/safety checker/.test(text)) return null; sc.bare = (sc.bare || 0) + 1; await sleep(sc.sumMs || 0); return J({ id: "r", status: "completed", output: [msg("<summary>The talk so far. " + tag + "</summary>")], usage }); }
    if (/Your task is to create a detailed summary/.test(users.at(-1))) { await sleep(sc.sumMs || 0); return J({ id: "r", status: "completed", output: [msg("<summary>The talk so far. " + tag + "</summary>")], usage }); }
    // (The app's own questions after a turn, a commit's title and the suggested next message, are not the turn's.)
    if (/^\(Note from Coder's app, not the owner: do not answer/.test(users.at(-1))) return J({ id: "r", status: "completed", output: [msg("Save the work")], usage });
    calls.push({ at: Date.now(), tag, items });
    const s = sc.steps.length ? sc.steps.shift() : {};
    if (s.wait) await sleep(s.wait);
    if (s.gate) await s.gate;
    if (s.fail) return J({ error: { message: "out of order" } }, s.fail);
    if (s.call) return J({ id: "r", status: "completed", output: [call(s.call[0], typeof s.call[1] === "function" ? s.call[1](items) : s.call[1])], usage });
    const t = s.say || (s.words ? "word ".repeat(s.words) : "") + "ACK " + unanswered(items).join(" ") + " end.";
    return words(t, s.ms || 0);
  };
  const gate = () => { let open; const g = new Promise((ok) => { open = ok; }); g.open = open; return g; };

  // ── The window, watched frame by frame ──
  const watch = () => run(`
    if (window.__rec) return;
    const R = window.__rec = { log: [], last: '', on: true, t0: performance.now() };
    const shown = (e) => !!e && e.getClientRects().length > 0;
    const marks = (t) => String(t || '').match(/ZQ\\d+x\\d+/g) || [];
    const look = () => {
      const log = document.querySelector('#cdLog'), box = document.querySelector('#cdIn') || document.querySelector('#cdNlIn'), S = window.CoderView._state;
      const items = log ? [...log.querySelectorAll('.cd-user')].map((u) => { const l = u.querySelector('.cd-queued-label'), b = u.querySelector('.cd-bubble'); return { q: u.classList.contains('cd-queued') ? l.firstChild.textContent.trim() : '', m: marks(b && b.textContent), y: Math.round(u.offsetTop) }; }).filter((x) => x.m.length) : [];
      const live = log ? [...log.querySelectorAll('.cd-draft, .cd-wait, .cd-working, .cd-stepline')].filter(shown).length : 0;
      return { chat: S.project ? S.project.id : '', items, box: marks(box && box.value), boxt: box ? box.value : null, stop: shown(document.querySelector('#cdStop')) || shown(document.querySelector('.cd-queue-send')), run: !!S.running, err: [...document.querySelectorAll('.cd-errbar, .cd-error, .cd-errline, .cd-err')].map((x) => x.textContent.trim()).filter(Boolean).join(' | '), top: log ? Math.round(log.scrollTop) : 0, end: log ? Math.round(log.scrollHeight - log.scrollTop - log.clientHeight) : 0 };
    };
    const tick = () => { if (!R.on) return; try { const f = look(), k = JSON.stringify(f); if (k !== R.last) { R.last = k; R.log.push({ t: Math.round(performance.now() - R.t0), ...f }); } } catch (e) { R.err = String(e); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  `);
  const frames = () => run("const R = window.__rec; if (!R) return []; const l = R.log; R.log = l.slice(-1); return l;");
  const brief = (f) => f.t + "ms " + (f.run ? "R" : "-") + (f.stop ? "S" : "-") + " [" + f.items.map((x) => (x.q ? x.q + ":" : "") + x.m.join("+")).join(" ") + "] box=" + f.box.join("+") + (f.err ? " ERR " + f.err.slice(0, 80) : "");
  /** What was wrong in the frames, in words. `sent`: the marks, in the order they were typed. */
  function faults(fr, sent, { chat = "", taken = [], label = true, order = true } = {}) {
    const bad = new Map(), say = (k, f) => { if (!bad.has(k)) bad.set(k, { n: 0, f: brief(f), from: f.t, to: f.t }); const b = bad.get(k); b.n++; b.to = f.t; };
    const born = new Set(); let was = null;
    fr.forEach((f, i) => {
      if (chat && f.chat !== chat) { was = null; return; }
      const inLog = f.items.flatMap((x) => x.m), next = fr[i + 1], ms = next ? next.t - f.t : 0;
      for (const m of sent) {
        const n = inLog.filter((x) => x === m).length + f.box.filter((x) => x === m).length;
        if (n) born.add(m);
        if (born.has(m) && n === 0) { say("missing " + m, f); const b = bad.get("missing " + m); b.ms = (b.ms || 0) + ms; }
        if (n > 1) { say("twice " + m, f); const b = bad.get("twice " + m); b.ms = (b.ms || 0) + ms; }
      }
      if (order) { const seq = inLog.filter((m) => sent.includes(m) && !taken.includes(m)), want = sent.filter((m) => seq.includes(m)); if (new Set(seq).size === seq.length && seq.join() !== want.join()) say("order " + seq.join(" "), f); }
      // (Once read or sent, never queued again; "Not sent yet" only when nothing will send it.)
      for (const x of f.items) for (const m of x.m) { if (!sent.includes(m)) continue; if (label && x.q === "Not sent yet") { say("not-sent-yet " + m, f); const b = bad.get("not-sent-yet " + m); b.ms = (b.ms || 0) + ms; } if (was && x.q && was.items.some((y) => !y.q && y.m.includes(m))) say("queued again " + m, f); }
      was = f;
    });
    return [...bad].map(([k, b]) => k + (b.ms !== undefined ? " for " + b.ms + " ms" : "") + " @" + b.f);
  }
  // ── The person ──
  const focus = () => run("const e = document.querySelector('#cdIn'); if (e && document.activeElement !== e) e.focus(); return !!e;");
  const enter = () => p().key("Enter", "Enter", 13);
  const typeIn = async (t) => { await focus(); await p().send("Input.insertText", { text: t }); };
  const send = async (t) => { await typeIn(t); await enter(); };
  const boxNow = () => run("return (document.querySelector('#cdIn') || {}).value || '';");
  const tagOf = (n) => "TAG-" + n + Math.random().toString(36).slice(2, 6);
  let markN = 0;
  /** Nothing runs, nothing waits, for a moment. */
  const quiet = async (ms = 30000) => { const end = Date.now() + ms; let ok = 0; while (Date.now() < end) { const q = await st(p(), "return !!S.project && !S.running && !(S.localQ || []).some((q) => q.id === S.project.id) && !document.querySelector('#cdLog .cd-queued');").catch(() => false); ok = q ? ok + 1 : 0; if (ok >= 6) return true; await sleep(150); } return false; };
  /** After a round: the page, what is saved, and what the model was sent, each message once and in order, and answered under itself. */
  async function settled(name, tag, chat, sent, o = {}) {
    const bad = [];
    if (!(await quiet(o.ms || 30000))) bad.push("not over: " + JSON.stringify(await st(p(), "return { run: S.running, q: (S.localQ || []).map((q) => q.text.slice(0, 40)), err: S.error };")));
    const fr = await frames(); bad.push(...faults(fr, sent, { chat, ...o }));
    const pg = await run("const L = document.querySelector('#cdLog'); const u = [...L.querySelectorAll('.cd-user .cd-bubble')].map((x) => x.textContent); return { u, all: L.innerText, stop: !!document.querySelector('#cdStop'), box: (document.querySelector('#cdIn') || {}).value };");
    const taken = o.taken || [], out = sent.filter((m) => !taken.includes(m));
    const inPage = pg.u.join("\n").match(MARK) || [];
    for (const m of out) { const n = inPage.filter((x) => x === m).length; if (n !== 1) bad.push("page has " + m + " " + n + " times"); }
    const k = inPage.filter((m) => out.includes(m)); if (o.order !== false && k.join() !== out.join()) bad.push("page order " + k.join(" "));
    for (const m of o.noAnswer ? [] : out) { const a = pg.all.search(new RegExp("ACK [^.]*" + m + "[ .]")), b = pg.all.indexOf(m); if (a < 0) bad.push("no answer to " + m); else if (a < b) bad.push("answer over " + m); }
    if (pg.stop) bad.push("Stop still shown");
    if (o.box !== undefined && pg.box !== o.box) bad.push("box is " + JSON.stringify(String(pg.box).slice(0, 80)) + " not " + JSON.stringify(o.box));
    if (o.noSaved !== true) {
      const get = async () => { const s = await run("const r = await fetch('/api/coder/projects/' + " + JSON.stringify(chat) + ", { headers: { Authorization: 'Bearer ' + await window.Auth.accessToken(), 'x-coder-proof': window.Auth.proof() } }); return { status: r.status, data: await r.json() };"); return (((s.data || {}).events || []).filter((e) => e && e.type === "user").map((e) => e.text).join("\n").match(MARK) || []).filter((m) => out.includes(m)); };
      const ok = await until(async () => { const x = await get(); return x.join() === out.join() || (o.order === false && [...x].sort().join() === [...out].sort().join()) ? x : null; }, 6000, 200);
      if (!ok) bad.push("saved: " + (await get()).join(" "));
    }
    const mine = calls.filter((c) => c.tag === tag), last = mine.at(-1);
    const told = last ? last.items.filter((x) => x.role === "user").flatMap((x) => textOf(x.content).match(MARK) || []) : [];
    for (const m of o.noModel ? [] : out) { const n = told.filter((x) => x === m).length; if (n !== 1) bad.push("model has " + m + " " + n + " times"); }
    if (bad.length && !o.quietLog) {
      log("      its last calls: " + mine.slice(-4).map((x) => new Date(x.at).toISOString().slice(17, 23) + " " + JSON.stringify(x.items.filter((y) => y.role || y.type === "function_call").slice(-6).map((y) => (y.role || "calls") + ": " + (textOf(y.content) || y.arguments || "").slice(0, 120)))).join("\n        "));
      log("      the page: " + JSON.stringify(pg.all.slice(pg.all.indexOf(sent[0])).slice(0, 900)));
    }
    for (const m of taken) if (mine.some((c) => c.items.some((x) => x.role === "user" && textOf(x.content).includes(m)))) bad.push("model got " + m + " that was taken back");
    if (bad.length && !o.quietLog) { log("    " + name + ": " + bad.join("\n      ")); if (process.env.TOOLSAPP_FRAMES === "1") log(fr.map((f) => "      " + brief(f)).join("\n")); }
    return bad;
  }
  /** One count for many rounds, the faults by kind. */
  const tally = (what, list) => { const bad = list.filter((x) => x.length), kinds = {}; for (const b of bad) for (const x of b) { const k = x.replace(MARK, "·").replace(/ @.*$/s, "").replace(/\d+ ms/, "n ms").slice(0, 80); kinds[k] = (kinds[k] || 0) + 1; } check(what + " (" + list.length + " rounds)", bad.length === 0, bad.length ? bad.length + " bad: " + Object.entries(kinds).map(([k, n]) => k + " ×" + n).join("; ") : ""); };
  const marksOf = (n) => { markN++; return Array.from({ length: n }, (_, k) => "ZQ" + markN + "x" + (k + 1)); };
  /** A chat of its own, one answer in it. */
  async function chatFor(name, { priv = false, mode = "" } = {}) {
    const tag = tagOf(name); scenes.set(tag, { steps: [] });
    const id = await newChat(p(), tag + " hello", { priv }); await idle(p()); if (mode) await setMode(p(), mode); await watch(); await frames();
    return { tag, id, sc: scenes.get(tag) };
  }
  const rounds = async (n, fn) => { const out = []; for (let i = 0; i < n; i++) { try { out.push(await fn(i)); } catch (e) { out.push(["threw " + ((e && e.message) || e)]); log("    " + ((e && e.stack) || e)); } } return out; };
  const allowAll = () => writeFileSync(join(proj, ".coder", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(sleep *)", "Bash(echo *)", "Write", "Edit"] } }));
  allowAll();
  const api = { T, p, run, check, log, sleep, until, rnd, between, scenes, calls, gate, watch, frames, faults, brief, focus, enter, typeIn, send, boxNow, quiet, settled, tally, marksOf, chatFor, rounds, TIMES, asked, st, saved, proj, NET, OUT, idle, setMode, newChat, part, MARK, textOf, unanswered };

  // ── 1. Every moment of a turn ──
  const MOMENTS = {
    "as the turn starts": () => ({ steps: [{ wait: 300 }], span: [0, 250] }),
    "while words stream": () => ({ steps: [{ ms: 1400, words: 60 }], span: [300, 1300] }),
    "during a command": () => ({ steps: [{ call: ["bash", { command: "sleep 1.5", description: "Wait" }] }], span: [600, 1500] }),
    "during a long edit": () => ({ steps: [{ wait: 900, call: ["write", { file_path: join(proj, "big.txt"), content: "line\n".repeat(20000) + Math.random() }] }], span: [100, 1300] }),
    "during a helper": () => ({ steps: [{ call: ["agent", { description: "waits", prompt: "HELPER-Q wait", subagent_type: "general-purpose", run_in_background: false }] }], span: [500, 2500] }),
    "between two steps": () => ({ steps: [0, 1, 2, 3].map(() => ({ call: ["bash", { command: "echo hi", description: "Say hi" }] })), span: [200, 1500] }),
    "while the chat is summarised": () => ({ first: "/compact", sumMs: 1200, steps: [], span: [200, 1200] }),
  };
  await part("q-moments", "one and five messages, at every moment of a turn", async () => {
    const c = await chatFor("moments");
    for (const [name, make] of Object.entries(MOMENTS)) for (const n of [1, 5]) tally(n + " message" + (n > 1 ? "s" : "") + " " + name, await rounds(Math.max(1, Math.round(TIMES / 2)), async () => {
      const m = make(), k = marksOf(n + 1), first = m.first ? m.first : k[0] + " start"; c.sc.steps = m.steps; c.sc.sumMs = m.sumMs || 0;
      await frames(); await send(first); await sleep(between(...m.span));
      for (const x of k.slice(1)) { await send(x + " more"); if (rnd() < 0.5) await sleep(between(0, 120)); }
      return settled(name + " ×" + n, c.tag, c.id, m.first ? k.slice(1) : k, { noModel: false });
    }));
    await p().shot("q-moments");
  });

  await part("q-end", "a message in the last fraction of a second of a turn, and just after it", async () => {
    const c = await chatFor("end");
    for (const n of [1, 2]) tally(n + " around the turn's end", await rounds(TIMES * 3, async () => {
      const k = marksOf(n + 1); c.sc.steps = [{ ms: 300, words: 8 }]; await frames(); await send(k[0] + " start");
      const nth = calls.length; await until(() => calls.length > nth || calls.some((x) => x.items.some((y) => textOf(y.content).includes(k[0]))), 8000, 5);
      await sleep(between(200, 1300));
      for (const x of k.slice(1)) await send(x + " more");
      return settled("end", c.tag, c.id, k);
    }));
  });
  await (await import("./tools-app-queue2.mjs")).default(api);
  MODEL.hook = null;
}
