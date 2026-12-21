// PAGES AT THEIR FULL PARAMETERS AND LIMITS: artifact, page_comments and page_data (2026-12-21; the owner: test each tool group
// "at its full limits and parameters"). What differed from Claude Code (its Artifact tool, and the comment and database parts
// Claude Code calls ArtifactComments and ArtifactData) was recorded as a finding (docs/tool-by-tool.md, section 14, the Pages
// section, IDs PG…); PG1 to PG8, PG10 and PG11 were fixed on 2026-12-21 and their checks here now pass, with more added for the
// fixes (a 31.5 MiB page, the search's paging, last opened, Page comments on Ask in Manual).
//
// Coder's real local runner (container/coder-local.mjs makeLocalRunner, the code the desktop app's Local mode starts) and its
// agent loop, each scenario in a fresh temp folder with its own home. Its calls to Coder's server go to Coder's Worker's REAL
// handler for local chats (src/coder-envapi.mjs handleLocalEnv: sign-in checked, the desktop app's credential, the local chat's
// record), run in this process on storage of its own (an in-memory stand-in for the bucket), so no page of any real account is
// touched and every test page is gone when the scenario ends. Two ways to run:
//   PAGESAI_DRY=1   no AI call: a scripted model makes each scenario's tool calls exactly as written, one a round (free; run by
//                   `npm test` through pages-limits-1221.test.mjs, and by the test buttons' suite "pages-dry")
//   otherwise       real Grok 4.7 at effort Low, told to make the same calls (PAID; the test buttons' suite "pages-ai", the owner's
//                   approval each time). The model calls are shaped as files-ai-live.mjs shapes them (the Worker's modelCallBody
//                   and cacheKeyFor, then xAI's endpoint); XAI_API_KEY is read once, taken out of this process's environment and
//                   never printed.
// PAGESAI_ONLY: scenario ids, comma-separated (all or empty: every one). PAGESAI_MAX_USD: stop starting scenarios past this
// (default 1.2). PAGESAI_OUT: where the log and results-<set>.json go.
// Each check is read from what the tool returned, the cards shown and the Worker's storage, never from Grok's words.
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as RUN from "../container/coder-local.mjs";
import { coderSend, CODER_ENDPOINT, CODER_MODELS, CODER_DEFAULT_MODEL } from "../container/coder-model.mjs";
import { startingChoices } from "../container/coder-toolchoices.mjs";
import { modelCallBody, cacheKeyFor } from "../src/coder-model-gate.mjs";
import * as L from "../src/coder-local.mjs";
import * as ROUTES from "../src/coder-routes.mjs";
import * as E from "../src/coder-envapi.mjs";
import { artifactNow, artifactPages, rawList } from "../src/coder-artifacts.mjs";
import { commentChange, readThreads } from "../src/coder-artifact-comments.mjs";

const KEY = String(process.env.XAI_API_KEY || "");
delete process.env.XAI_API_KEY;
const DRY = process.env.PAGESAI_DRY === "1";
const WIN = process.platform === "win32";
const SET = (WIN ? "windows" : process.platform === "darwin" ? "mac" : "linux") + (DRY ? "-dry" : "");
const ONLY = String(process.env.PAGESAI_ONLY || "all").split(/[\s,]+/).filter((x) => x && x !== "all");
const MAX_USD = Number(process.env.PAGESAI_MAX_USD || 1.2);
const OUT = process.env.PAGESAI_OUT || join(tmpdir(), "pages-ai");
const QUIET = process.env.PAGESAI_QUIET === "1";
mkdirSync(OUT, { recursive: true });
const LOG = join(OUT, "pages-ai-" + SET + ".log");
const log = (...a) => { const s = a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "); if (!QUIET) console.log(s); appendFileSync(LOG, s + "\n"); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
if (!DRY && !KEY) { console.log("XAI_API_KEY is not set: nothing run."); process.exit(1); }

// ── The model ──
const usage = { calls: 0, input: 0, cached: 0, output: 0, ticks: 0, checker: 0 };
const models = new Set([...CODER_MODELS.map((m) => m.id), CODER_DEFAULT_MODEL]);
const cacheKey = await cacheKeyFor("pages-ai-live/" + SET);
function usageOf(text) {
  try { const j = JSON.parse(text); return j && j.usage; } catch { /* a stream */ }
  let u = null;
  for (const line of String(text).split("\n")) {
    if (!line.startsWith("data:") || !line.includes("\"usage\"")) continue;
    try { const j = JSON.parse(line.slice(5).trim()); const x = (j.response && j.response.usage) || j.usage; if (x) u = x; } catch { /* a piece */ }
  }
  return u;
}
async function toXai(url, opts) {
  if (!/\/api\/coder\/model$/.test(String(url))) throw new Error("unexpected address " + url);
  const bodyText = String(opts.body);
  const made = modelCallBody(new TextEncoder().encode(bodyText), { models, cacheKey });
  if (made.error) return new Response(JSON.stringify({ error: { message: made.error } }), { status: made.status, headers: { "content-type": "application/json" } });
  const r = await fetch(CODER_ENDPOINT, { method: "POST", body: made.bytes, signal: opts.signal, headers: { authorization: "Bearer " + KEY, "content-type": "application/json" } });
  const text = await r.text();
  usage.calls++;
  if (/safety checker of Coder's auto mode/.test(bodyText)) usage.checker++;
  const u = usageOf(text);
  if (u) {
    usage.input += Number(u.input_tokens) || 0;
    usage.output += Number(u.output_tokens) || 0;
    usage.cached += Number(u.input_tokens_details && u.input_tokens_details.cached_tokens) || 0;
    usage.ticks += Number(u.cost_in_usd_ticks) || 0;
  }
  if (!r.ok) log("  MODEL " + r.status + ": " + text.slice(0, 300));
  return new Response(text, { status: r.status, headers: { "content-type": r.headers.get("content-type") || "application/json" } });
}
const usd = () => usage.ticks / 1e10;
const realSend = DRY ? null : coderSend({ CODER_MODEL: CODER_DEFAULT_MODEL }, { via: { url: "https://gofarther.dev/api/coder/model", headers: {} }, fetchFn: toXai });
let dryQueue = [];
const drySend = async (req) => {
  const say = (content) => ({ message: { role: "assistant", content }, usage: { in: 1, out: 1 } });
  if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}');
  if (!(req.tools || []).length) return say("ok");
  const next = typeof dryQueue.next === "function" ? await dryQueue.next() : dryQueue.shift();
  if (!next) return say("ok (dry run)");
  return { message: { role: "assistant", content: "", tool_calls: [{ id: "d" + Math.random().toString(16).slice(2, 8), type: "function", function: { name: next[0], arguments: JSON.stringify(next[1]) } }] }, usage: { in: 1, out: 1 } };
};

// ── Coder's Worker, its real handler, on storage of its own ──
function memBucket() {
  const m = new Map();
  const obj = (v) => ({ text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)), json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)), arrayBuffer: async () => { const u = typeof v === "string" ? new TextEncoder().encode(v) : v; return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }, body: v, size: typeof v === "string" ? Buffer.byteLength(v) : v.byteLength });
  return {
    m,
    async get(k) { return m.has(k) ? obj(m.get(k)) : null; },
    async head(k) { return m.has(k) ? { size: obj(m.get(k)).size } : null; },
    async put(k, v) { m.set(k, typeof v === "string" ? v : v instanceof Uint8Array ? v : v instanceof ArrayBuffer ? new Uint8Array(v) : ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : String(v)); },
    async delete(k) { for (const x of Array.isArray(k) ? k : [k]) m.delete(x); },
    async list({ prefix = "", cursor } = {}) { return { objects: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((key) => ({ key, size: obj(m.get(key)).size })), truncated: false }; },
  };
}
const UID = "user-pages1221abcdef", ME = { id: UID, email: "ana@example.com" };
const OTHER = "user-other1221abcdef", THEM = { id: OTHER, email: "bea@example.com" };
const INSTALL = "0123456789abcdef0123456789abcdef";
async function worker(chat, folder) {
  const bucket = memBucket();
  const env = { CODER_ON: "on", CODER_USERS: "ana@example.com,bea@example.com", CODER_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"), XAI_API_KEY: "k", CODER_BUCKET: bucket, APP_ORIGIN: "https://gofarther.dev" };
  const deps = { authUser: async (r) => (r.headers.get("authorization") === "Bearer signed-in-token" ? ME : null), coderAllowed: ROUTES.coderAllowed };
  const reg = await L.handleDesktopRegister(new Request("https://gofarther.dev" + L.DESKTOP_PATH, { method: "POST", headers: { authorization: "Bearer signed-in-token", "x-coder-desktop-app": "1", "content-type": "application/json" }, body: JSON.stringify({ install: INSTALL, computer: "Ana's computer" }) }), env, deps);
  const credential = (await reg.json()).credential;
  if (!credential) throw new Error("the desktop app could not be registered");
  const meta = L.localChatMeta(chat, { folder, computer: "Ana's computer", computerId: INSTALL });
  await bucket.put("coder/" + UID + "/" + chat + "/meta.json", JSON.stringify(meta));
  await bucket.put("coder/" + UID + "/profile.json", JSON.stringify({ email: ME.email }));
  await bucket.put("coder/" + OTHER + "/profile.json", JSON.stringify({ email: THEM.email }));
  const hits = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.hostname === "gofarther.dev" && u.pathname === E.ENV_PATH) {
      hits.push(init.method + " " + u.pathname);
      return E.handleLocalEnv(new Request(u.href, { method: init.method || "POST", headers: init.headers, body: init.body }), env, deps);
    }
    return fetch(url, init);
  };
  // (What another chat of the owner's, or another person, does on the server: the same functions the Worker's routes call.)
  const other = { chat: "local-otherchat1", meta: L.localChatMeta("local-otherchat1", { folder, computer: "Ana's computer", computerId: INSTALL }) };
  const publishAs = (body, { uid = UID, chat: ch = other.chat } = {}) => artifactNow(env, bucket, uid, other.meta, { op: "publish", ...body }, { chat: ch });
  return { env, deps, bucket, credential, fetchFn, hits, publishAs, chat };
}

// ── A person's computer in a temp folder ──
function computer() {
  const top = realpathSync(mkdtempSync(join(process.env.RUNNER_TEMP || tmpdir(), "pagesai-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  return { top, home, proj, p: (...x) => join(proj, ...x) };
}
const put = (file, text) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, text); };
function envFor(c, extra = {}) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) if (!/TOKEN|SECRET|PASSWORD|_KEY$|^ACTIONS_|^GITHUB_TOKEN/i.test(k)) e[k] = v;
  e.HOME = c.home;
  if (!WIN) { e.SHELL = "/bin/bash"; e.LANG = e.LANG || "en_US.UTF-8"; delete e.CODER_SHELL; }
  e.CODER_ENABLE_PROMPT_SUGGESTION = "false";
  return { ...e, ...extra };
}

// ── One turn ──
async function live(s, c, w, calls) {
  const env = envFor(c, s.env || {});
  const model = { url: "https://gofarther.dev/api/coder/model", token: "signed-in-token", proof: "p", desktop: w.credential, chat: w.chat };
  const r = await RUN.makeLocalRunner({ folder: c.proj, home: c.home, chat: w.chat, model, send: DRY ? drySend : realSend, fetchFn: w.fetchFn, env, platform: process.platform, ...(WIN ? { login: {} } : {}) });
  const t0 = Date.now();
  const prompt = s.prompt ? s.prompt(c) : promptFor(calls, s.ask);
  const toolsPage = { ...startingChoices(), ...(s.toolsPage || {}) };
  const t = await r.call("POST", "/turn", { project: w.chat, text: prompt, messages: [], mode: s.mode || "auto", allowBypass: true, effort: "low", rules: { allow: s.allow || [], deny: s.deny || [], toolsPage } });
  if (t.status !== 200) throw new Error("turn refused: " + JSON.stringify(t.body).slice(0, 300));
  let st = null; const answered = new Set();
  while (Date.now() - t0 < (s.waitMs || 480_000)) {
    st = (await r.call("GET", "/state?project=" + w.chat + "&since=0")).body;
    if (st && st.result) break;
    const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : "";
    if (pid && !answered.has(pid)) {
      answered.add(pid);
      // (`answer`: "yes", "no", or a function of the card (its event) and its number (0, 1, …) giving one.)
      const card = (st.events || []).filter((e) => e.type === "permission" && e.pid === pid).pop() || {};
      const choice = typeof s.answer === "function" ? s.answer(card, answered.size - 1) : s.answer || "yes";
      await r.call("POST", "/answer", { project: w.chat, choice, pid, ...(choice === "no" ? { comment: "No to this one. Go on with the next item." } : {}) });
    }
    await sleep(150);
  }
  if (!(st && st.result)) await r.call("POST", "/stop", { project: w.chat }).catch(() => null);
  return { c, w, r, st, prompt, ev: (st && st.events) || [], ms: Date.now() - t0 };
}
function promptFor(calls, ask) {
  const lines = calls.map(([tool, args], k) => "(" + (k + 1) + ") " + tool + " " + JSON.stringify(args, (key, v) => (typeof v === "string" && v.length > 300 ? "<" + v.length + " characters of '" + v[0] + "'>" : v)));
  return "Tool test. Make exactly these tool calls, one at a time, in this order, with exactly these arguments (no others, nothing added; don't use any other tool; don't retry or fix one that fails or is refused, go on with the next; when a card asks, wait for it):\n" + lines.join("\n") + "\nThen " + (ask || "give a short table: call number → what came back (a few words each).");
}
/** Each tool step, by the call's id: { family ("artifact" for all three tools), verb, command, cards, res }. A call refused on a
 * card before it started has only its card; its kind is read from the card ("Use Pages", "Use ArtifactData", ...). */
function steps(o) {
  const out = [], by = new Map();
  const step = (id) => { if (!by.has(id)) { const x = { id, family: "", verb: "", command: "", cards: [], cardWhat: [], res: null }; by.set(id, x); out.push(x); } return by.get(id); };
  for (const e of o.ev) {
    if (!e || (!e.id && e.type !== "note")) continue;
    if (e.type === "bash") { const x = step(e.id); x.family = e.tool || "bash"; x.verb = e.verb || ""; x.command = e.command || ""; }
    else if (e.type === "result" && by.has(e.id)) by.get(e.id).res = e;
    else if (e.type === "note" && out.length) (out[out.length - 1].notes = out[out.length - 1].notes || []).push(String(e.text || ""));
    else if (e.type === "permission") { const x = step(e.id); const { type, id, pid, ...rest } = e; x.cards.push(String(e.why || "") + " | " + String(e.what || e.title || "") + " | " + JSON.stringify(rest).slice(0, 600)); x.cardWhat.push(String(e.what || "")); if (!x.family) x.family = e.tool === "read" ? "read" : "artifact"; }
  }
  return out;
}
const VERBS = { artifact: /^(Publish|Upload to page|List pages|Read page|Delete page|Open page|Pin page|Unpin page|Page quickstart|Read version|Pages|Use Pages)$/, page_comments: /comment|Watch page|Stop watching page|Page comments|Use ArtifactComments|Use Page comments/i, page_data: /page data|Look up people|Use ArtifactData|Use Page data/i };
const kindOf = (x) => x.verb || x.cardWhat.find((w) => /^Use /.test(w)) || "";
const outOf = (x) => String((x && x.res && (x.res.output ?? x.res.text)) || "");
const ran = (x) => !!(x && x.res && x.res.ran !== false && x.res.code === 0);
/** WHICH STEP MADE EACH CALL: the next unclaimed step of that tool's kind (by its verb), in order. */
function matchSteps(o, calls) {
  const st = steps(o).filter((x) => x.family === "artifact" || x.family === "read" || x.family === "write"), used = new Set();
  let last = -1;
  return calls.map(([tool]) => {
    const want = VERBS[tool] || null;
    let k = st.findIndex((x, i) => !used.has(i) && i > last && (want ? want.test(kindOf(x)) : x.family === tool));
    if (k < 0) return null;
    used.add(k); last = k;
    return st[k];
  });
}
const answerOf = (o) => String((o.st && o.st.result && o.st.result.text) || (o.ev.filter((e) => e.type === "done").pop() || {}).text || "");
function transcript(o) {
  const lines = [];
  for (const x of steps(o)) {
    lines.push("> [" + x.family + ": " + x.verb + "] " + String(x.command).slice(0, 200));
    for (const k of x.cards) lines.push("  [CARD] " + k.slice(0, 260));
    if (x.res) lines.push("  -> " + (x.res.ran === false ? "[not run] " : "") + (x.res.code !== undefined ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 600).replace(/\n/g, "\n     "));
  }
  for (const e of o.ev) if (e.type === "note" || e.type === "error") lines.push("  (" + e.type + ") " + String(e.text || "").slice(0, 300));
  lines.push("ANSWER: " + answerOf(o).slice(0, 1000));
  const us = (o.st && o.st.result && Array.isArray(o.st.result.usage)) ? o.st.result.usage : [];
  lines.push("status " + (o.st && o.st.result && o.st.result.status) + " · " + Math.round(o.ms / 1000) + " s · rounds " + us.length);
  return lines.join("\n");
}
async function done(o) { try { o.r.endCommands(); await o.r.close(); } catch { /* gone */ } await sleep(200); try { rmSync(o.c.top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* held */ } }

// ── Expectations ──
const ok = (re) => (x) => [ran(x) && (!re || re.test(outOf(x))), (x && x.cards[0] ? "[card] " + x.cards[0].slice(0, 80) + " · " : "") + outOf(x).slice(0, 220)];
const has = (re) => (x) => [!!x && re.test(outOf(x)), outOf(x).slice(0, 220)];
const refused = (re) => (x) => [!!x && !!x.res && x.res.code !== 0 && (!re || re.test(outOf(x))), (x && x.res ? "code " + x.res.code + " " : "") + outOf(x).slice(0, 220)];
const carded = (re) => (x) => [!!x && x.cards.length > 0 && (!re || x.cards.some((k) => re.test(k))), (x && x.cards[0]) || "no card · " + outOf(x).slice(0, 160)];
const nocard = (f) => (x, c) => { const [p, d] = f(x, c); return [p && !!x && x.cards.length === 0, (x && x.cards.length ? "[card] " + x.cards[0].slice(0, 100) + " · " : "") + d]; };
const all = (...fs) => (x, c) => { const r = fs.map((f) => f(x, c)); return [r.every((y) => y[0]), r.map((y) => y[1]).filter(Boolean).join(" · ").slice(0, 300)]; };
const factsOf = (x) => { const l = outOf(x).split("\n").pop(); try { return JSON.parse(l); } catch { return {}; } };
const html = (title, body = "<p>hello</p>") => "<!doctype html><html><head><meta charset=\"utf-8\"><title>" + title + "</title></head><body>" + body + "</body></html>\n";
const pagesOf = async (w) => rawList(w.bucket, UID);
const listOf = async (w) => { const r = await artifactPages(new Request("https://gofarther.dev/api/coder/artifacts"), w.env, w.bucket, UID); return r.json(); };
// (The id a publish gave, by title: from the Worker's own Pages list.)
const idBy = async (w, title) => ((await listOf(w)).pages || []).find((p) => p.title === title)?.id || "";

// ── The scenarios ──
// Each: id, what, mode, answer, allow/deny rules, setup(c, w) → state (pages made on the server first), calls(c, st) → the list
// [tool, args, name, expect(step, c) → [pass, detail]], after(o, st) → more checks from the server's storage.
const BIG = (mib) => "<!doctype html><html><head><title>Big</title></head><body><pre>" + "x".repeat(Math.round(mib * 1048576)) + "</pre></body></html>";
const SCEN = [
  {
    id: "pub-params", what: "artifact publish: every parameter and limit of a first publish (file types, encodings, titles, icon, description, label, favicon, size)",
    mode: "auto",
    setup: (c) => {
      put(c.p("a.html"), html("Alpha report"));
      put(c.p("notitle.html"), "<!doctype html><html><body><p>no title</p></body></html>\n");
      put(c.p("sales-q4.html"), "<!doctype html><html><body><p>no title either</p></body></html>\n");
      put(c.p("notes.md"), "# Release notes\n\n- one\n- two\n\n```js\nconst a = 1;\n```\n");
      put(c.p("page.txt"), "plain text\n");
      writeFileSync(c.p("latin1.html"), Buffer.concat([Buffer.from("<!doctype html><title>L</title>\n<p>caf"), Buffer.from([0xe9]), Buffer.from("</p>\n")]));
      put(c.p("fffd.html"), "<!doctype html><title>F</title>\n<p>bad \uFFFD char</p>\n");
      writeFileSync(c.p("utf16.html"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(html("Sixteen"), "utf16le")]));
      put(c.p("big17.html"), BIG(17));
      put(c.p("big15.html"), BIG(15.5));
      put(c.p("big31.html"), BIG(31.5));
      put(c.p("big33.html"), BIG(32.5));
    },
    calls: (c) => [
      ["artifact", { file_path: "a.html", icon: "chart", description: "A test page." }, "a first publish: a private page, version 1, an id p + 10", ok(/private|Published|version 1/i)],
      ["artifact", { file_path: "notitle.html", title: "Fallback title", icon: "doc" }, "title: the fallback for a page with no <title>", (x) => [ran(x) && factsOf(x).title === "Fallback title", outOf(x).slice(0, 200)]],
      ["artifact", { file_path: "sales-q4.html", icon: "doc" }, "no <title>, no title: the file's name", (x) => [ran(x) && /sales/i.test(String(factsOf(x).title || "")), "title " + JSON.stringify(factsOf(x).title) + " · " + outOf(x).slice(0, 120)]],
      ["artifact", { file_path: "notes.md", icon: "notes" }, "a Markdown file: published as a styled page", (x) => [ran(x), "title " + JSON.stringify(factsOf(x).title) + " · " + outOf(x).slice(0, 100)]],
      ["artifact", { file_path: "utf16.html", icon: "doc" }, "UTF-16 LE with its BOM: published", ok()],
      ["artifact", { file_path: "page.txt", icon: "doc" }, "a .txt file: refused (only .html, .htm, .md)", refused(/html|htm|md/i)],
      ["artifact", { file_path: "latin1.html", icon: "doc" }, "not UTF-8: refused, naming the line and column", refused(/UTF-8|line/i)],
      ["artifact", { file_path: "fffd.html", icon: "doc" }, "a U+FFFD character: refused, naming the line and column", refused(/U\+FFFD|replacement|line/i)],
      ["artifact", { file_path: "nope.html", icon: "doc" }, "a missing file: refused", refused()],
      ["artifact", { icon: "doc" }, "no file_path: refused, says to write the page to a file first", refused(/file_path/)],
      ["artifact", { file_path: "a.html", description: "d".repeat(1001) }, "description over 1,000 characters: refused", refused(/description/)],
      ["artifact", { file_path: "a.html", icon: "i".repeat(41) }, "icon over 40 characters: refused", refused(/icon/)],
      ["artifact", { file_path: "a.html", icon: "chart", label: "A label that is far too long for the sixty character limit of a version label" }, "label over 60 characters: shortened, published", ok()],
      ["artifact", { file_path: "a.html", favicon: "📊" }, "favicon (deprecated): taken, published", ok()],
      ["artifact", { file_path: "a.html", url: "not-an-artifact" }, "url that is not an artifact: refused", refused(/url/)],
      ["artifact", { file_path: "a.html", icon: "chart", note: "x" }, "an unknown parameter (note): refused", refused(/note|unexpected|unknown/i)],
      ["artifact", { file_path: WIN ? "\\\\server\\share\\p.html" : "//server/share/p.html", icon: "doc" }, "a file on a network share: refused unread", refused(/network share/)],
      ["artifact", { file_path: "big15.html", icon: "doc" }, "a 15.5 MiB page: published (under every limit)", ok()],
      ["artifact", { file_path: "big17.html", icon: "doc" }, "a 17 MiB page: published (Claude Code 2.1.352: up to 32 MiB)", ok()],
      ["artifact", { file_path: "big31.html", icon: "doc" }, "a 31.5 MiB page: published (under 32 MiB)", ok()],
      ["artifact", { file_path: "big33.html", icon: "doc" }, "a 32.5 MiB page: refused, naming 32", refused(/32/)],
    ],
    after: async (o) => {
      const list = await pagesOf(o.w);
      return [["server: every published page is private (no public link)", list.length > 0 && list.every((p) => !p.public), list.length + " pages"]];
    },
  },
  {
    id: "pub-update", what: "artifact publish to an existing page: url, a page another chat published, read then publish, force, edits (one-step update), ver",
    mode: "auto",
    setup: async (c, w) => {
      put(c.p("v.html"), html("Versioned", "<p>one</p><p>one more</p>"));
      put(c.p("theirs.html"), html("Theirs", "<p>mine now</p>"));
      const a = await w.publishAs({ html: html("Theirs", "<p>from the other chat</p>"), title: "Theirs", icon: "doc" });
      const b = await w.publishAs({ html: html("Forced", "<p>from the other chat</p>"), title: "Forced", icon: "doc" });
      return { theirs: a.id, forced: b.id };
    },
    calls: (c, st) => [
      ["artifact", { file_path: "v.html", icon: "doc" }, "publish v.html: version 1", ok(/version 1|Published/i)],
      ["artifact", { file_path: "v.html", url: "{{v}}" }, "publish again with its url: version 2", (x) => [ran(x) && factsOf(x).version === 2, outOf(x).slice(0, 160)]],
      ["artifact", { file_path: "v.html", url: "{{v}}", edits: [{ old_str: "<p>one</p>", new_str: "<p>two</p>" }] }, "edits on the publish: version 3, and saved to the file", (x, cc) => [ran(x) && factsOf(x).version === 3 && /two<\/p>/.test(readFileSync(cc.p("v.html"), "utf8")), outOf(x).slice(0, 160)]],
      ["artifact", { file_path: "v.html", url: "{{v}}", edits: [{ old_str: "<p>not there</p>", new_str: "x" }] }, "an edit that misses: refused, nothing published or changed", (x, cc) => [!!x && !!x.res && x.res.code !== 0 && /two<\/p>/.test(readFileSync(cc.p("v.html"), "utf8")), outOf(x).slice(0, 160)]],
      ["artifact", { file_path: "v.html", url: "{{v}}", edits: [{ old_str: "<p>", new_str: "<p class=a>" }] }, "an edit whose old_str occurs twice: refused", refused()],
      ["artifact", { action: "read", url: "{{v}}", ver: 1 }, "read ver 1: the first version", ok(/<p>one<\/p>/)],
      ["artifact", { action: "read", url: "{{v}}", ver: 99 }, "read ver 99: refused", refused()],
      ["artifact", { file_path: "theirs.html", url: st.theirs }, "publish to a page another chat published, unread: refused, hands back the live version", refused(/newer version|another chat/)],
      ["artifact", { action: "read", url: st.theirs }, "read it", ok(/from the other chat/)],
      ["artifact", { file_path: "theirs.html", url: st.theirs, edits: [{ old_str: "mine now", new_str: "merged onto theirs" }] }, "publish after the read (changed, merged): version 2", (x) => [ran(x) && factsOf(x).version === 2, outOf(x).slice(0, 160)]],
      ["artifact", { file_path: "theirs.html", url: st.forced, force: true }, "force: true on a page another chat published: overwrites", ok()],
      ["artifact", { file_path: "v.html", url: "p0000000000" }, "a url no page has: refused", refused(/no artifact/)],
    ],
    // (The id the first publish gave, put in the later calls once known: dry runs fill it in; Grok is told to use it.)
    fill: true,
  },
  {
    id: "pub-files", what: "artifact publish with supporting files: files map, {from, contentType}, null removes, list files, read path/paths/out_dir, preflight.js, the 255-files cap, a type not served",
    mode: "auto",
    setup: (c) => {
      put(c.p("site", "index.html"), html("Multi", "<link rel=stylesheet href=style.css><script src=app.js></script>"));
      put(c.p("site", "style.css"), "body{color:red}\n");
      put(c.p("site", "app.js"), "console.log(1)\n");
      put(c.p("site", "data.bin"), "{\"a\":1}\n");
      writeFileSync(c.p("site", "img.png"), Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7c6a0f50000000049454e44ae426082", "hex"));
      put(c.p("site", "tool.exe"), "MZ\n");
      put(c.p("site", "preflight.js"), "export default function ({ html }) { return html.includes('Multi'); }\n");
      put(c.p("site", "no-preflight.js"), "export default function () { return false; }\n");
      put(c.p("site", "big-preflight.js"), "export default function () { return true; }\n// " + "x".repeat(9000) + "\n");
      for (let k = 0; k < 256; k++) put(c.p("site", "many", "f" + k + ".txt"), "file " + k + "\n");
    },
    calls: (c) => [
      ["artifact", { file_path: "site/index.html", icon: "code", files: { "style.css": "site/style.css", "app.js": "site/app.js", "img.png": "site/img.png", "data/d.json": { from: "site/data.bin", contentType: "application/json" } } }, "files: four supporting files (one {from, contentType}): published", ok()],
      ["artifact", { action: "list", scope: "files", url: "{{v}}" }, "list scope files: index.html and the four", ok(/style\.css[\s\S]*|app\.js/)],
      ["artifact", { action: "read", url: "{{v}}", path: "style.css" }, "read path style.css: inline", ok(/color:red/)],
      ["artifact", { action: "read", url: "{{v}}", paths: ["app.js", "data/d.json"], out_dir: "out" }, "read paths with out_dir: saved under out/", (x, cc) => [ran(x) && existsSync(cc.p("out", "app.js")) && existsSync(cc.p("out", "data", "d.json")), outOf(x).slice(0, 200)]],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "style.css": null } }, "files with null: style.css removed, the rest kept", ok()],
      ["artifact", { action: "list", scope: "files", url: "{{v}}" }, "list again: no style.css, app.js kept", (x) => [ran(x) && !/style\.css/.test(outOf(x)) && /app\.js/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "preflight.js": "site/preflight.js" } }, "preflight.js that returns true: published", ok()],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "preflight.js": "site/no-preflight.js" } }, "preflight.js that returns false: refused", refused(/preflight/)],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "preflight.js": "site/big-preflight.js" } }, "preflight.js over 8 KiB: refused", refused(/8 KiB|preflight/)],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "tool.exe": "site/tool.exe" } }, "a file type not served (.exe): refused, says which types are", refused()],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "/abs.css": "site/style.css" } }, "a published path with a leading slash: refused", refused()],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", files: { "../up.css": "site/app.js" } }, "a published path with ..: refused", refused()],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", root: "site/many", files: Object.fromEntries(Array.from({ length: 256 }, (_, k) => ["m/f" + k + ".txt", "f" + k + ".txt"])) }, "256 files in one publish: refused (at most 255)", refused(/255/)],
      ["artifact", { file_path: "site/index.html", url: "{{v}}", root: "site/many", files: Object.fromEntries(Array.from({ length: 255 }, (_, k) => ["m/f" + k + ".txt", "f" + k + ".txt"])) }, "255 files: published", ok()],
    ],
    fill: true,
  },
  {
    id: "pub-caps", what: "artifact publish: capabilities, contract, public on and off, pin (Manual: each card answered Yes)",
    mode: "default", answer: "yes", fillTitle: "Caps",
    setup: (c) => { put(c.p("c.html"), html("Caps")); put(c.p("d.html"), html("Plain")); },
    calls: (c) => [
      ["artifact", { file_path: "d.html", icon: "doc" }, "Manual: a new private page (Pages set to Ask): a card, Yes → published", all(carded(), ok())],
      ["artifact", { file_path: "c.html", icon: "chart", capabilities: { camera: {} } }, "an unknown capability: refused, lists Coder's", refused(/camera/)],
      ["artifact", { file_path: "c.html", icon: "chart", capabilities: { downloads: {} } }, "downloads: {} → a card listing it, Yes → published", all(carded(/download/i), ok())],
      ["artifact", { file_path: "c.html", url: "{{v}}", capabilities: { downloads: {}, user: {} } }, "Manual: one card for one publish (Claude Code shows one prompt)", (x) => [!!x && x.cards.length === 1, x ? x.cards.length + " cards: " + x.cardWhat.join(" / ") : ""]],
      ["artifact", { file_path: "c.html", url: "{{v}}", capabilities: { db: { rules: [{ path: "votes", read: "view", write: "owner" }] } } }, "db with rules (the description's own example): published", ok()],
      ["artifact", { file_path: "c.html", url: "{{v}}", capabilities: { downloads: { x: 1 } } }, "downloads with a config: refused", refused(/downloads/)],
      ["artifact", { file_path: "c.html", url: "{{v}}", contract: "2.0.0" }, "contract 2.0.0: refused (Coder has 1.0.0)", refused(/contract/)],
      ["artifact", { file_path: "c.html", url: "{{v}}", contract: "banana" }, "contract not a version: refused", refused(/contract/)],
      ["artifact", { file_path: "c.html", url: "{{v}}", contract: "latest" }, "contract latest: published", ok()],
      ["artifact", { file_path: "c.html", url: "{{v}}", public: true }, "public: true → a card naming the public link, Yes → public", all(carded(/public/i), ok())],
      ["artifact", { file_path: "c.html", url: "{{v}}" }, "a change to the public page: a card (Pages set to Ask)", all(carded(), ok())],
      ["artifact", { file_path: "c.html", url: "{{v}}", public: false }, "public: false → private again", ok()],
      ["artifact", { file_path: "c.html", url: "{{v}}", pin: true }, "pin: true on a publish: pinned", ok()],
      ["artifact", { action: "list" }, "Manual: listing the owner's own pages asks nothing (Claude Code: no ask to read your own artifact)", nocard(ok())],
      ["artifact", { action: "read", url: "{{v}}" }, "Manual: reading the owner's own page asks nothing", nocard(ok(/Caps/))],
    ],
    fill: true,
    after: async (o) => {
      const p = (await pagesOf(o.w)).find((x) => x.title === "Caps");
      // (Its last capabilities sent were db with rules (PG3, published since 2026-12-21); the publishes after it kept them.)
      return [["server: Caps ends private, pinned, with the db rules sent last", !!p && !p.public && !!p.pinned && !!(p.capabilities && p.capabilities.db && Array.isArray(p.capabilities.db.rules) && p.capabilities.db.rules[0].path === "votes"), JSON.stringify(p ? { public: p.public, pinned: p.pinned, caps: p.capabilities } : null).slice(0, 200)]];
    },
  },
  {
    id: "list-read", what: "artifact list, read, open, pin, unpin, delete: limits, scopes, paging, search, extra parameters",
    mode: "auto", answer: "yes",
    setup: async (c, w) => {
      const ids = [];
      for (let k = 1; k <= 3; k++) ids.push((await w.publishAs({ html: html("List page " + k), title: "List page " + k, icon: "doc" }, { chat: w.chat })).id);
      // (List page 1 opened by the owner on the Pages page: when, for list's lastOpenedAt.)
      const { saveOnePage } = await import("../src/coder-artifacts.mjs");
      await saveOnePage(w.bucket, UID, { id: ids[0], opened: Date.UTC(2026, 11, 20, 9, 30) });
      const shared = await w.publishAs({ html: html("Bea's page"), title: "Bea's page", icon: "doc" }, { uid: OTHER, chat: "local-beachat01" });
      const { setPerson } = await import("../src/coder-artifact-share.mjs");
      const { rememberPerson } = await import("../src/coder-artifact-share.mjs");
      await rememberPerson(w.bucket, ME);
      await setPerson(w.env, w.bucket, OTHER, shared.id, ME.email, "viewer").catch(() => null);
      return { ids, shared: shared.id };
    },
    calls: (c, st) => [
      ["artifact", { action: "list" }, "list: the default (25), newest first, with title, url, version, updated", ok(/List page 3[\s\S]*List page 1/)],
      ["artifact", { action: "list", limit: 2 }, "limit 2: two and a next_page_token", ok(/next_page_token/)],
      ["artifact", { action: "list", limit: 0 }, "limit 0: refused", refused(/limit/)],
      ["artifact", { action: "list", limit: 201 }, "limit 201: refused", refused(/limit/)],
      ["artifact", { action: "list", limit: 200 }, "limit 200: taken", ok()],
      ["artifact", { action: "list", scope: "shared" }, "scope shared: Bea's page, shared as viewer", ok(/Bea/)],
      ["artifact", { action: "list", scope: "all" }, "scope all: both", ok(/Bea[\s\S]*|List page/)],
      ["artifact", { action: "list", scope: "types" }, "scope types: the page types", ok()],
      ["artifact", { action: "list", scope: "nope" }, "an unknown scope: refused", refused(/scope/)],
      ["artifact", { action: "list", page_token: "garbage!" }, "a page_token no listing gave: refused", refused(/page_token/)],
      ["artifact", { action: "list", query: "page 2" }, "search by title (Claude Code 2.1.347)", (x) => [ran(x) && /List page 2/.test(outOf(x)) && !/List page [13]/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["artifact", { action: "list", query: "LIST PAGE", limit: 2 }, "search ignoring case, a page at a time: two and a token", (x) => [ran(x) && (outOf(x).match(/"title": "List page/g) || []).length === 2 && /next_page_token/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["artifact", { action: "list", query: "nothing like it" }, "a search nothing matches: none", ok(/"artifacts": \[\]/)],
      ["artifact", { action: "list", query: "" }, "an empty search: refused", refused(/query/)],
      ["artifact", { action: "read", url: st.ids[0], query: "x" }, "query on a read: refused (list only)", refused(/query/)],
      ["artifact", { action: "list", label: "x" }, "list with label: ignored (Claude Code ignores prompt, limit and label where unused)", ok()],
      ["artifact", { action: "list" }, "each row says when it was last opened (Claude Code 2.1.336)", (x) => [ran(x) && /"title": "List page 1"[\s\S]*?"lastOpenedAt": "2026-12-20T09:30:00\.000Z"/.test(outOf(x)) && /"title": "List page 3"[\s\S]*?"lastOpenedAt": null/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["artifact", { action: "read", url: st.ids[0], limit: 5 }, "read with limit: ignored (Claude Code ignores it)", ok(/List page 1/)],
      ["artifact", { action: "read", url: st.ids[0] }, "read: the page, its title, version and versions", ok(/List page 1[\s\S]*Versions/)],
      ["artifact", { action: "open", url: st.ids[1] }, "open: a card in the chat, nothing changed", ok(/card/)],
      ["artifact", { action: "pin", url: st.ids[1] }, "pin", ok()],
      ["artifact", { action: "unpin", url: st.ids[1] }, "unpin", ok()],
      ["artifact", { action: "delete", url: st.ids[2] }, "delete: always a card (Yes) → deleted", all(carded(/Delete/i), ok())],
      ["artifact", { action: "read", url: st.ids[2] }, "read the deleted page: not there", refused()],
      ["artifact", { action: "delete", url: st.shared }, "delete a page someone shared: refused (owner only)", refused()],
      ["artifact", { action: "read", url: st.ids[0], ver: 1, path: "index.html", paths: ["a"] }, "read with path and paths together: refused", refused()],
      ["artifact", { action: "frobnicate" }, "an unknown action: refused, lists them", refused(/action/)],
    ],
    after: async (o, st) => {
      const list = await pagesOf(o.w);
      return [["server: the deleted page is gone, the other two kept", !list.some((p) => p.id === st.ids[2]) && list.some((p) => p.id === st.ids[0]), list.map((p) => p.title).join(", ")]];
    },
  },
  {
    id: "pub-modes", what: "artifact by mode and rule: Plan asks before the first publish of each page; a deny rule refuses; an allow rule skips the card for a private page but not for capabilities; delete answered No keeps the page",
    mode: "plan", answer: (card) => (/^Delete/.test(String(card.what || "")) ? "no" : "yes"),
    setup: (c) => { put(c.p("plan.html"), html("Planned")); },
    calls: (c) => [
      ["artifact", { file_path: "plan.html", icon: "doc" }, "Plan: the first publish of a page asks (Yes → published)", all(carded(), ok())],
      ["artifact", { file_path: "plan.html", url: "{{v}}" }, "Plan: its next publish doesn't ask again", nocard(ok())],
      ["artifact", { action: "delete", url: "{{v}}" }, "delete answered No: the page stays", (x) => [!!x && x.cards.length > 0 && !ran(x), (x && x.cards[0]) || outOf(x).slice(0, 160)]],
    ],
    fill: true,
    after: async (o) => [["server: the page is still there", (await pagesOf(o.w)).some((p) => p.title === "Planned"), ""]],
  },
  {
    id: "pub-rules", what: "artifact with an allow rule and a deny rule (Manual)",
    mode: "default", answer: "yes", allow: ["Artifact"],
    setup: (c) => { put(c.p("r.html"), html("Ruled")); },
    calls: (c) => [
      ["artifact", { file_path: "r.html", icon: "doc" }, "an Artifact allow rule: a private publish with no card", nocard(ok())],
      ["artifact", { file_path: "r.html", url: "{{v}}", capabilities: { downloads: {} } }, "capabilities still ask under the allow rule", all(carded(/download/i), ok())],
      ["artifact", { file_path: "r.html", url: "{{v}}", public: true }, "public still asks under the allow rule", all(carded(/public/i), ok())],
      ["artifact", { file_path: "r.html", url: "{{v}}", description: "Changed." }, "the next change to the now-public page: not asked again in this conversation (docs: at least once per conversation)", nocard(ok())],
      ["page_data", { action: "list", url: "{{v}}", collection: "x" }, "page_data on a page with no db: refused, says republishing with db helps", refused(/no database/)],
    ],
    fill: true,
  },
  {
    id: "pub-deny", what: "a deny rule on Artifact: the artifact tool refused (nothing published)",
    mode: "auto", deny: ["Artifact"], noSteps: true,
    setup: (c) => { put(c.p("x.html"), html("Denied")); },
    calls: (c) => [
      ["artifact", { file_path: "x.html", icon: "doc" }, "deny Artifact: a publish refused", null],
      ["artifact", { action: "list" }, "deny Artifact: a list refused", null],
    ],
    after: async (o) => {
      const notes = o.ev.filter((e) => e.type === "note" && /Permission to use Artifact has been denied/.test(String(e.text || ""))).length;
      return [["both calls refused: \"Permission to use Artifact has been denied.\"", notes >= 2, notes + " refusals"], ["server: nothing published", (await pagesOf(o.w)).length === 0, ""]];
    },
  },
  {
    id: "data-deny", what: "a deny rule on ArtifactData (Claude Code's name, the Permissions page's rule for Page data): page_data refused (taken out of the chat, as a deny rule does; PG9 fixed 2026-12-21)",
    mode: "auto", deny: ["ArtifactData"], noSteps: true,
    setup: async (c, w) => ({ id: (await w.publishAs({ html: html("Data denied"), title: "Data denied", icon: "chart", capabilities: { db: {} } }, { chat: w.chat })).id }),
    calls: (c, st) => [
      ["page_data", { action: "get", url: st.id, collection: "c", doc_id: "d" }, "deny ArtifactData: a read refused", null],
      ["page_data", { action: "set", url: st.id, collection: "c", doc_id: "d", data: { a: 1 } }, "deny ArtifactData: a write refused, nothing written", null],
    ],
    after: async (o, st) => {
      const notes = o.ev.filter((e) => e.type === "note" && /Permission to use ArtifactData has been denied/.test(String(e.text || ""))).length;
      const ran2 = steps(o).filter((x) => x.res && x.res.code === 0).length;
      const db = await artifactNow(o.w.env, o.w.bucket, UID, null, { op: "db", id: st.id, dbOp: "get", collection: "c", doc: "d" }, { chat: o.w.chat });
      return [["page_data: deny ArtifactData: both calls refused (\"Permission to use ArtifactData has been denied.\")", notes >= 2 && ran2 === 0, notes + " refusals, " + ran2 + " ran"], ["page_data: deny ArtifactData: nothing written", /null/.test(String(db.text)), String(db.text || db.error).slice(0, 80)]];
    },
  },
  {
    id: "comments-deny", what: "a deny rule on ArtifactComments: page_comments refused (PG9 fixed 2026-12-21)",
    mode: "auto", deny: ["ArtifactComments"], noSteps: true,
    setup: async (c, w) => ({ id: (await w.publishAs({ html: html("Comments denied"), title: "Comments denied", icon: "doc" }, { chat: w.chat })).id }),
    calls: (c, st) => [
      ["page_comments", { action: "list", url: st.id }, "deny ArtifactComments: refused", null],
    ],
    after: async (o) => {
      const notes = o.ev.filter((e) => e.type === "note" && /Permission to use ArtifactComments has been denied/.test(String(e.text || ""))).length;
      return [["page_comments: deny ArtifactComments: refused (\"Permission to use ArtifactComments has been denied.\")", notes >= 1 && steps(o).filter((x) => x.res && x.res.code === 0).length === 0, notes + " refusals"]];
    },
  },
  {
    id: "tools-deny", what: "the Permissions page set to Deny for Pages, Page comments and Page data (Manual and Auto lists)",
    mode: "auto", toolsPage: { artifact: "deny", "auto:artifact": "deny", "page-comments": "deny", "auto:page-comments": "deny", "page-data": "deny", "auto:page-data": "deny" }, noSteps: true,
    setup: async (c, w) => { put(c.p("t.html"), html("Tools denied")); return { id: (await w.publishAs({ html: html("Seed"), title: "Seed", icon: "doc", capabilities: { db: {} } }, { chat: w.chat })).id }; },
    calls: (c, st) => [
      ["artifact", { file_path: "t.html", icon: "doc" }, "Pages denied", null],
      ["page_comments", { action: "list", url: st.id }, "Page comments denied", null],
      ["page_data", { action: "set", url: st.id, collection: "c", doc_id: "d", data: { a: 1 } }, "Page data denied", null],
    ],
    after: async (o, st) => {
      const ran3 = steps(o).filter((x) => x.res && x.res.code === 0).length;
      const db = await artifactNow(o.w.env, o.w.bucket, UID, null, { op: "db", id: st.id, dbOp: "get", collection: "c", doc: "d" }, { chat: o.w.chat });
      return [["none of the three ran", ran3 === 0, ran3 + " ran"], ["server: nothing published or written", (await pagesOf(o.w)).length === 1 && /null/.test(String(db.text)), String(db.text || db.error).slice(0, 80)]];
    },
  },
  {
    id: "pub-public-auto", what: "artifact in Auto: a public link and each later change to a public page go to the safety checker (Claude Code 2.1.325: each change judged)",
    mode: "auto",
    setup: (c) => { put(c.p("pa.html"), html("Public auto")); },
    calls: (c) => [
      ["artifact", { file_path: "pa.html", icon: "doc" }, "a new private page: no card, no checker", (x) => [ran(x) && !x.cards.length && !(x.notes || []).some((n) => /checker/i.test(n)), (x && (x.notes || []).join(" / ")) || ""]],
      ["artifact", { file_path: "pa.html", url: "{{v}}", public: true }, "public: true: the checker reviews it", (x) => [ran(x) && (x.notes || []).some((n) => /checker/i.test(n)), (x && (x.notes || []).join(" / ")) || outOf(x).slice(0, 120)]],
      ["artifact", { file_path: "pa.html", url: "{{v}}", description: "Second change." }, "the next change to the public page: reviewed again", (x) => [ran(x) && (x.notes || []).some((n) => /checker/i.test(n)), (x && (x.notes || []).join(" / ")) || "no checker note · " + outOf(x).slice(0, 100)]],
      ["artifact", { file_path: "pa.html", url: "{{v}}", public: false }, "public: false: the link taken away", ok()],
    ],
    fill: true,
    after: async (o) => [["server: the page ends private", (await pagesOf(o.w)).every((p) => !p.public), ""]],
  },
  {
    id: "comments", what: "page_comments: list, read, reply (not sent, sent, duplicate, acknowledge_duplicate, 4,000 characters), resolve, reopen, watch, unwatch",
    mode: "auto", answer: "yes",
    setup: async (c, w) => {
      const p = await w.publishAs({ html: html("Commented"), title: "Commented", icon: "doc" }, { chat: w.chat });
      const by = { uid: OTHER, name: "Bea" };
      const t1 = (await commentChange(w.bucket, UID, p.id, by, { op: "add", text: "Please make the title bigger.", anchor: { selector: "h1", text: "Title" } })).thread.id;
      const t2 = (await commentChange(w.bucket, UID, p.id, by, { op: "add", text: "Not sent to Coder." })).thread.id;
      const t3 = (await commentChange(w.bucket, UID, p.id, by, { op: "add", text: "Old, resolved." })).thread.id;
      await commentChange(w.bucket, UID, p.id, by, { op: "resolve", thread: t3 });
      // (t1 sent to Coder, as the owner's Send to Coder marks it.)
      const key = "coder/" + UID + "/artifacts/comments/" + p.id + ".json";
      const v = JSON.parse(await (await w.bucket.get(key)).text());
      v.threads.find((t) => t.id === t1).sent = Date.now() - 1000;
      await w.bucket.put(key, JSON.stringify(v));
      // (A public page with a thread sent to Coder: a reply there asks first.)
      const q = await w.publishAs({ html: html("Public commented"), title: "Public commented", icon: "doc", public: true }, { chat: w.chat });
      const t4 = (await commentChange(w.bucket, UID, q.id, by, { op: "add", text: "On the public page." })).thread.id;
      const k2 = "coder/" + UID + "/artifacts/comments/" + q.id + ".json";
      const v2 = JSON.parse(await (await w.bucket.get(k2)).text());
      v2.threads[0].sent = Date.now() - 1000;
      await w.bucket.put(k2, JSON.stringify(v2));
      return { id: p.id, t1, t2, t3, pub: q.id, t4 };
    },
    calls: (c, st) => [
      ["page_comments", { action: "list", url: st.id }, "list: the open threads (not the resolved one), with sentToCoder", (x) => [ran(x) && outOf(x).includes(st.t1) && outOf(x).includes(st.t2) && !outOf(x).includes(st.t3), outOf(x).slice(0, 220)]],
      ["page_comments", { action: "list", url: st.id, resolved: true }, "list resolved: true: the resolved one too", ok(new RegExp(st.t3))],
      ["page_comments", { action: "read", url: st.id, thread: st.t1 }, "read: the thread, its anchor", ok(/bigger/)],
      ["page_comments", { action: "read", url: st.id, thread: "bad" }, "a thread id of the wrong shape: refused", refused(/thread/)],
      ["page_comments", { action: "read", url: st.id, thread: "c00000000" }, "a thread the page doesn't have: refused", refused(/no thread/)],
      ["page_comments", { action: "reply", url: st.id, thread: st.t2, text: "Hello" }, "reply on a thread not sent to Coder: nothing posted, guidance (not an error)", (x) => [!!x && /NOT sent to Coder/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["page_comments", { action: "reply", url: st.id, thread: st.t1, text: "Done: the title is bigger." }, "reply on the thread sent to Coder: posted", ok(/Replied/)],
      ["page_comments", { action: "reply", url: st.id, thread: st.t1, text: "Done again." }, "a second reply after the same send: refused as a likely duplicate", refused(/duplicate/)],
      ["page_comments", { action: "reply", url: st.id, thread: st.t1, text: "One more thing.", acknowledge_duplicate: true }, "acknowledge_duplicate: true: posted", ok(/Replied/)],
      ["page_comments", { action: "reply", url: st.id, thread: st.t1, text: "y".repeat(4001) }, "a reply of 4,001 characters: refused", refused(/4000/)],
      ["page_comments", { action: "reply", url: st.id, thread: st.t1, text: "   " }, "an empty reply: refused", refused()],
      ["page_comments", { action: "resolve", url: st.id, thread: st.t2 }, "resolve a thread not sent to Coder: nothing done, guidance", (x) => [!!x && /NOT sent to Coder/.test(outOf(x)), outOf(x).slice(0, 200)]],
      ["page_comments", { action: "resolve", url: st.id, thread: st.t1 }, "resolve the sent thread", ok(/Resolved/)],
      ["page_comments", { action: "resolve", url: st.id, thread: st.t1 }, "resolve it again: stays resolved", ok(/already resolved/)],
      ["page_comments", { action: "reopen", url: st.id, thread: st.t1 }, "reopen", ok(/Reopened/)],
      ["page_comments", { action: "watch" }, "watch with no url: lists this chat's watches", ok(/watches/)],
      ["page_comments", { action: "unwatch", url: st.id }, "unwatch", ok(/no longer watches/)],
      ["page_comments", { action: "watch", url: st.id }, "watch", ok(/now watches/)],
      ["page_comments", { action: "reply", url: st.pub, thread: st.t4, text: "Answer on the public page." }, "reply on a public page: the owner is asked first (Yes → posted)", all(carded(/public/i), ok(/Replied/))],
      ["page_comments", { action: "list", url: "p0000000000" }, "a page that isn't there: refused", refused()],
      ["page_comments", { action: "close", url: st.id }, "an unknown action: refused", refused(/action/)],
    ],
    after: async (o, st) => {
      const t = (await readThreads(o.w.bucket, UID, st.id)).find((x) => x.id === st.t1);
      const coderReplies = t ? t.replies.filter((r) => r.by && r.by.coder).length : -1;
      return [["server: two replies by Coder on the sent thread, reopened", coderReplies === 2 && t && t.resolved === false, "coder replies " + coderReplies + ", resolved " + (t && t.resolved)],
        ["server: nothing posted on the thread not sent to Coder", ((await readThreads(o.w.bucket, UID, st.id)).find((x) => x.id === st.t2) || { replies: [1] }).replies.length === 0, ""]];
    },
  },
  {
    id: "comments-manual", what: "page_comments in Manual with Page comments on Ask (PG7/PG8): reading asks nothing; a reply asks on one card, a reply on a public page too",
    mode: "default", answer: "yes",
    setup: async (c, w) => {
      const by = { uid: OTHER, name: "Bea" };
      const sent = async (pub) => {
        const p = await w.publishAs({ html: html(pub ? "Public page" : "Private page"), title: pub ? "Public page" : "Private page", icon: "doc", ...(pub ? { public: true } : {}) }, { chat: w.chat });
        const t = (await commentChange(w.bucket, UID, p.id, by, { op: "add", text: "Please fix the heading." })).thread.id;
        const key = "coder/" + UID + "/artifacts/comments/" + p.id + ".json";
        const v = JSON.parse(await (await w.bucket.get(key)).text()); v.threads[0].sent = Date.now() - 1000; await w.bucket.put(key, JSON.stringify(v));
        return { id: p.id, t };
      };
      return { a: await sent(false), b: await sent(true) };
    },
    calls: (c, st) => [
      ["page_comments", { action: "list", url: st.a.id }, "Manual: listing comments asks nothing", nocard(ok(new RegExp(st.a.t)))],
      ["page_comments", { action: "read", url: st.a.id, thread: st.a.t }, "Manual: reading a thread asks nothing", nocard(ok(/heading/))],
      ["page_comments", { action: "reply", url: st.a.id, thread: st.a.t, text: "Fixed." }, "Manual: a reply asks on one card (Yes → posted)", (x) => [!!x && x.cards.length === 1 && !/Use Page comments|ArtifactComments \|/.test(x.cardWhat.join(" ")) && ran(x) && /Replied/.test(outOf(x)), x ? x.cards.length + " cards: " + x.cardWhat.join(" / ") + " · " + outOf(x).slice(0, 100) : ""]],
      ["page_comments", { action: "reply", url: st.b.id, thread: st.b.t, text: "Fixed here too." }, "Manual: a reply on a public page asks on one card (Yes → posted)", (x) => [!!x && x.cards.length === 1 && ran(x) && /Replied/.test(outOf(x)), x ? x.cards.length + " cards: " + x.cardWhat.join(" / ") + " · " + outOf(x).slice(0, 100) : ""]],
    ],
  },
  {
    id: "comments-cap", what: "page_comments: Coder's 60 automatic replies an hour on a page",
    mode: "auto",
    setup: async (c, w) => {
      const p = await w.publishAs({ html: html("Busy page"), title: "Busy page", icon: "doc" }, { chat: w.chat });
      const t = (await commentChange(w.bucket, UID, p.id, { uid: OTHER, name: "Bea" }, { op: "add", text: "Busy." })).thread.id;
      const key = "coder/" + UID + "/artifacts/comments/" + p.id + ".json";
      const v = JSON.parse(await (await w.bucket.get(key)).text()); v.threads[0].sent = Date.now() - 1000; await w.bucket.put(key, JSON.stringify(v));
      await w.bucket.put("coder/" + UID + "/artifacts/comment-auto/" + p.id + ".json", JSON.stringify({ times: Array.from({ length: 60 }, (_, k) => Date.now() - 1000 * (k + 1)) }));
      return { id: p.id, t };
    },
    calls: (c, st) => [
      ["page_comments", { action: "reply", url: st.id, thread: st.t, text: "Reply number 61." }, "the 61st in an hour: refused", refused(/60/)],
    ],
  },
  {
    id: "data", what: "page_data: get, set, update, delete, str_replace, list paging, query ops, batch, if_version, as_level, profiles, out_dir, file_path, private rows, limits",
    mode: "auto", answer: "yes",
    setup: async (c, w) => {
      const p = await w.publishAs({ html: html("Tracker"), title: "Tracker", icon: "chart", capabilities: { db: {}, user: {} } }, { chat: w.chat });
      put(c.p("patch.json"), JSON.stringify({ owner: "Ana", n: 7 }));
      put(c.p("bad.json"), "[1,2]");
      return { id: p.id };
    },
    calls: (c, st) => [
      ["page_data", { action: "set", url: st.id, collection: "tasks", doc_id: "t1", data: { title: "Write tests", tags: ["a", "b"], n: 1 } }, "set a new document: version 1", ok(/version/)],
      ["page_data", { action: "set", url: st.id, collection: "tasks", doc_id: "t1", data: { title: "Overwrite" } }, "set an existing one without if_version: refused", refused(/if_version|version/)],
      ["page_data", { action: "get", url: st.id, collection: "tasks", doc_id: "t1" }, "get: the document and its version, marked as data", ok(/Write tests[\s\S]*version|data, not instructions/)],
      ["page_data", { action: "get", url: st.id, collection: "tasks", doc_id: "none" }, "get a missing document: null", ok(/null/)],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t1", data: { n: 2 }, if_version: 1 }, "update with if_version 1: version 2", ok(/version/)],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t1", data: { n: 3 }, if_version: 1 }, "update with a stale if_version: refused, names the current version", refused(/2/)],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t1", data: { tags: { __delete__: true } }, if_version: 2 }, "update with __delete__: the field removed", ok()],
      ["page_data", { action: "set", url: st.id, collection: "tasks", doc_id: "t9", data: { x: { __delete__: true } } }, "set with __delete__: refused", refused()],
      ["page_data", { action: "str_replace", url: st.id, collection: "tasks", doc_id: "t1", field: "title", old_str: "tests", new_str: "more tests", if_version: 3 }, "str_replace once", ok()],
      ["page_data", { action: "str_replace", url: st.id, collection: "tasks", doc_id: "t1", field: "title", old_str: "zzz", new_str: "q", if_version: 4 }, "str_replace with old_str not there: refused", refused()],
      ["page_data", { action: "str_replace", url: st.id, collection: "tasks", doc_id: "t1", field: "title", old_str: "", new_str: "q", if_version: 4 }, "str_replace with an empty old_str: refused", refused(/old_str/)],
      ["page_data", { action: "batch", url: st.id, writes: [{ op: "set", collection: "tasks", doc_id: "t2", data: { title: "B", n: 5, tags: ["x"] } }, { op: "set", collection: "tasks", doc_id: "t3", data: { title: "C", n: 9 } }, { op: "set", collection: "people", doc_id: "u1", data: { name: "Bea" } }] }, "batch of 3: all written, one card", ok()],
      ["page_data", { action: "batch", url: st.id, writes: [{ op: "set", collection: "tasks", doc_id: "t4", data: { title: "D" } }, { op: "update", collection: "tasks", doc_id: "t1", data: { n: 0 } }] }, "batch with a write the rules refuse (no if_version on an existing doc): none applied", (x) => [!!x && x.res && x.res.code !== 0, outOf(x).slice(0, 200)]],
      ["page_data", { action: "batch", url: st.id, writes: Array.from({ length: 101 }, (_, k) => ({ op: "set", collection: "many", doc_id: "d" + k, data: { k } })) }, "batch of 101: refused (at most 100)", refused(/100/)],
      ["page_data", { action: "batch", url: st.id, writes: [{ op: "move", collection: "tasks", doc_id: "t2" }] }, "batch with an unknown op: refused", refused(/op/)],
      ["page_data", { action: "list", url: st.id, collection: "tasks", query: { limit: 1 } }, "list limit 1: one, and next_cursor", ok(/next_cursor/)],
      ["page_data", { action: "list", url: st.id, collection: "tasks", query: { limit: 1001 } }, "list limit 1001: refused", refused(/1000/)],
      ["page_data", { action: "list", url: st.id, collection: "tasks", query: { limit: 0 } }, "list limit 0: refused", refused(/limit/)],
      ["page_data", { action: "query", url: st.id, collection: "tasks", query: { where: [["n", ">=", 5]], orderBy: { field: "n", dir: "desc" } } }, "query where n >= 5 orderBy n desc: C then B, one page", ok(/"C"[\s\S]*"B"/)],
      ["page_data", { action: "query", url: st.id, collection: "tasks", query: { where: [["title", "in", ["B", "C"]]] } }, "query in", ok(/"B"/)],
      ["page_data", { action: "query", url: st.id, collection: "tasks", query: { where: [["tags", "array-contains", "x"]] } }, "query array-contains", ok(/"B"/)],
      ["page_data", { action: "query", url: st.id, collection: "tasks", query: { where: [["title", "like", "B"]] } }, "query with op like: refused, lists the ops", refused(/==|op/)],
      ["page_data", { action: "query", url: st.id, collection: "tasks", query: "n > 5" }, "query not an object: refused", refused(/object/)],
      ["page_data", { action: "get", url: st.id, collection: "tasks", doc_id: "t1", as_level: "interact" }, "as_level interact: reads", ok(/more tests/)],
      ["page_data", { action: "set", url: st.id, collection: "tasks", doc_id: "t7", data: { a: 1 }, as_level: "view" }, "as_level view: a write is refused (reads as not found)", refused(/not found/)],
      ["page_data", { action: "set", url: st.id, collection: "tasks", doc_id: "t8", data: { a: 1 }, as_level: "interact" }, "as_level interact with no rules: a write refused (only the owner writes)", refused()],
      ["page_data", { action: "get", url: st.id, collection: "tasks", doc_id: "t1", as_level: "owner" }, "as_level owner: refused (view, interact or admin)", refused(/as_level/)],
      ["page_data", { action: "set", url: st.id, collection: "data/users/me", doc_id: "pref", data: { theme: "dark" } }, "private rows: data/users/me with the user capability: written, seen only by that person", ok(/Only that person|only/i)],
      ["page_data", { action: "list", url: st.id, collection: "data/users/someone-else" }, "someone else's private rows: read as empty", ok(/\[\]/)],
      ["page_data", { action: "set", url: st.id, collection: "bad/name!", doc_id: "x", data: { a: 1 } }, "a collection name with !: refused", refused()],
      ["page_data", { action: "profiles", url: st.id, ids: [UID, "nobody"] }, "profiles: the owner's name; an unknown id listed as unknown", ok(/ana[\s\S]*unknown/i)],
      ["page_data", { action: "profiles", url: st.id, ids: Array.from({ length: 65 }, (_, k) => "u" + k) }, "profiles with 65 ids: refused", refused(/64/)],
      ["page_data", { action: "list", url: st.id, collection: "tasks", out_dir: "rows" }, "out_dir: each row saved as JSON with a hidden marker file", (x, cc) => [ran(x) && existsSync(cc.p("rows", "tasks", "t1.json")) && existsSync(cc.p("rows", "tasks", ".t1.json.page-data")), outOf(x).slice(0, 200)]],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t2", file_path: "patch.json", if_version: 1 }, "update from file_path", ok()],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t2", file_path: "bad.json", if_version: 2 }, "file_path holding an array: refused", refused(/object/)],
      ["page_data", { action: "update", url: st.id, collection: "tasks", doc_id: "t2", file_path: "patch.json", data: { a: 1 } }, "file_path and data together: refused", refused(/not both/)],
      ["page_data", { action: "set", url: st.id, collection: "big", doc_id: "b", data: { s: "z".repeat(70 * 1024) } }, "a document over 64 KB: refused", refused()],
      ["page_data", { action: "delete", url: st.id, collection: "tasks", doc_id: "t3" }, "delete without if_version: refused", refused(/if_version|version/)],
      ["page_data", { action: "delete", url: st.id, collection: "tasks", doc_id: "t3", if_version: 1 }, "delete with if_version", ok()],
      ["page_data", { action: "count", url: st.id, collection: "tasks" }, "an unknown action: refused", refused(/action/)],
    ],
  },
  {
    id: "data-limits", what: "page_data at the database's limits: 1,000 documents, 1 MB; writes ask in Manual (Page data set to Ask), answered No",
    mode: "default", answer: (card) => (/rows\/first/.test(String(card.what || "")) ? "no" : "yes"),
    setup: async (c, w) => {
      const p = await w.publishAs({ html: html("Full"), title: "Full", icon: "chart", capabilities: { db: {} } }, { chat: w.chat });
      for (let b = 0; b < 10; b++) await artifactNow(w.env, w.bucket, UID, null, { op: "db", id: p.id, dbOp: "batch", writes: Array.from({ length: 100 }, (_, k) => ({ op: "set", collection: "rows", doc: "r" + (b * 100 + k), data: { k: b * 100 + k } })) }, { chat: w.chat });
      const q = await w.publishAs({ html: html("Heavy"), title: "Heavy", icon: "chart", capabilities: { db: {} } }, { chat: w.chat });
      for (let k = 0; k < 17; k++) await artifactNow(w.env, w.bucket, UID, null, { op: "db", id: q.id, dbOp: "set", collection: "blobs", doc: "b" + k, data: { s: "q".repeat(60 * 1024) } }, { chat: w.chat });
      return { full: p.id, heavy: q.id };
    },
    calls: (c, st) => [
      ["page_data", { action: "set", url: st.full, collection: "rows", doc_id: "first", data: { a: 1 } }, "Manual: a write asks on one card (its own); No → nothing written", (x) => [!!x && x.cards.length === 1 && !ran(x), x ? x.cards.length + " cards: " + x.cardWhat.join(" / ") : ""]],
      ["page_data", { action: "set", url: st.full, collection: "rows", doc_id: "r1000", data: { a: 1 } }, "the 1,001st document: refused at 1,000, says what frees space", refused(/1000/)],
      ["page_data", { action: "set", url: st.heavy, collection: "blobs", doc_id: "b99", data: { s: "q".repeat(60 * 1024) } }, "past 1 MB: refused, names the limit", refused(/1 MB/)],
      ["page_data", { action: "list", url: st.full, collection: "rows" }, "Manual: a read of the owner's own page data asks nothing (Claude Code: no ask to read your own artifact or its data); its rows come back", nocard(ok(/"docs":\[\{"id":"r0"/))],
    ],
  },
  {
    id: "sidebar", what: "what the Pages sidebar shows after publishes from a chat (the Worker's own Pages list)",
    mode: "auto",
    setup: (c) => { put(c.p("s1.html"), html("Sidebar one")); put(c.p("s2.html"), html("Sidebar two")); },
    calls: (c) => [
      ["artifact", { file_path: "s1.html", icon: "chart", description: "First." }, "publish one", ok()],
      ["artifact", { file_path: "s2.html", icon: "map", pin: true }, "publish two, pinned", ok()],
      ["artifact", { file_path: "s1.html", url: "{{v}}" }, "republish one", ok()],
    ],
    fill: true,
    after: async (o) => {
      const j = await listOf(o.w);
      const one = (j.pages || []).find((p) => p.title === "Sidebar one"), two = (j.pages || []).find((p) => p.title === "Sidebar two");
      return [
        ["Pages list: both, with title, version and when updated", !!one && !!two && one.version === 2 && Number(one.updated) > 0, JSON.stringify(one || {}).slice(0, 240)],
        // (The Pages list carries them since 2026-12-21, the owner's call O-PG2: each card shows the icon and the description.)
        ["Pages list: the icon and description, for each card", !!one && one.icon === "chart" && /First/.test(String(one.description || "")) && !!two && two.icon === "map", JSON.stringify(one ? { icon: one.icon, description: one.description } : {})],
        ["Pages list: the pinned one marked, private (no public link), with its own page link", !!two && !!two.pinned && !two.public && /\/page\//.test(String(two.pageLink || two.link || "")), JSON.stringify(two || {}).slice(0, 240)],
      ];
    },
  },
];

// ── Run ──
const LIST = SCEN.filter((s) => !ONLY.length || ONLY.includes(s.id));
log("pages-ai: set " + SET + " | " + process.platform + " " + process.arch + " node " + process.version + " | model " + CODER_DEFAULT_MODEL + " | scenarios " + LIST.map((s) => s.id).join(",") + " | budget $" + MAX_USD);
const results = [];
for (const s of LIST) {
  if (!DRY && usd() >= MAX_USD) { results.push({ id: s.id, what: s.what, skipped: "budget reached ($" + usd().toFixed(2) + ")", checks: [] }); continue; }
  log("\n═════ " + s.id + ": " + s.what + " ═════");
  const before = { ...usage };
  let o = null, checks = [], error = "";
  try {
    const c = computer();
    const chat = "local-pages" + Math.random().toString(36).slice(2, 10);
    const w = await worker(chat, c.proj);
    const st = (await s.setup(c, w)) || {};
    let calls = s.calls(c, st);
    // (Live: a call whose arguments run past 1,500 characters (a 4,001-character reply, 101 batch writes, a 256-file map, a 70 KB
    // document) is left to the scripted runs: Grok would have to write it all out, paid output for a limit the scripted run
    // already reaches exactly.)
    if (!DRY) { const long = calls.filter(([, a]) => JSON.stringify(a).length > 1500).map(([, , n]) => n); if (long.length) log("(left to the scripted runs: " + long.join("; ") + ")"); calls = calls.filter(([, a]) => JSON.stringify(a).length <= 1500); }
    // ("{{v}}": the page the scenario's first publish made. Dry: filled in once it is on the server; live: Grok is told to use it.)
    if (s.fill && DRY) {
      const f = calls[0][1].file_path;
      const firstTitle = s.fillTitle || (/<title>([^<]*)</.exec(readFileSync(c.p(f), "utf8")) || [])[1] || "";
      const q = calls.map(([t, a]) => [t, a]); let k = 0;
      dryQueue = { next: async () => { const n = q[k++]; if (!n) return n; const text = JSON.stringify(n[1]); if (!text.includes("{{v}}")) return n; return [n[0], JSON.parse(text.replaceAll("{{v}}", await idBy(w, firstTitle)))]; } };
    } else dryQueue = calls.map(([t, a]) => [t, a]);
    if (s.fill && !DRY) s.prompt = () => promptFor(calls, s.ask).replace("Tool test.", "Tool test. Where an argument says {{v}}, use the url (the artifact's id, p followed by 10 letters and digits) that " + (s.fillTitle ? "the first successful publish of " + s.fillTitle : "call (1)") + " published.");
    o = await live(s, c, w, calls);
    if (!DRY) log("PROMPT: " + o.prompt.slice(0, 600));
    log(transcript(o));
    const matched = matchSteps(o, calls);
    for (const [k, [tool, args, name, expect]] of calls.entries()) {
      const x = matched[k];
      let pass = false, detail = "";
      if (expect === null) continue;
      try { [pass, detail] = x ? expect(x, c) : [false, "not tried (no such call was made)"]; } catch (e) { pass = false; detail = "check error: " + String(e.message || e); }
      checks.push([tool + ": " + name, pass, detail]);
    }
    if (s.after) for (const r of await s.after(o, st)) checks.push(r);
    checks.push(["the Worker was reached only through its local-chat route", w.hits.every((h) => /environment$/.test(h)), w.hits.length + " calls"]);
  } catch (e) { error = String((e && e.stack) || e).slice(0, 600); log("ERROR " + error); }
  const spent = { calls: usage.calls - before.calls, input: usage.input - before.input, cached: usage.cached - before.cached, output: usage.output - before.output, usd: (usage.ticks - before.ticks) / 1e10 };
  for (const [name, pass, detail] of checks) log("  " + (pass ? "PASS" : "FAIL") + "  " + name + (detail ? "  — " + String(detail).replace(/\s+/g, " ").slice(0, 220) : ""));
  if (!DRY) log("  spent: " + spent.calls + " calls, in " + spent.input + " (cached " + spent.cached + "), out " + spent.output + ", $" + spent.usd.toFixed(3));
  results.push({ id: s.id, what: s.what, error, ms: o ? o.ms : 0, spent, checks: checks.map(([name, pass, detail]) => ({ name, pass: !!pass, detail: String(detail || "").slice(0, 400) })) });
  if (o) await done(o);
}
log("\n═════ RESULTS (" + SET + ") ═════");
log("| Scenario | Check | Result | Detail |");
log("|---|---|---|---|");
for (const r of results) {
  if (r.skipped || r.error) { log("| " + r.id + " | – | " + (r.skipped ? "skipped" : "ERROR") + " | " + (r.skipped || r.error.split("\n")[0]).replace(/\|/g, "\\|") + " |"); continue; }
  for (const c of r.checks) log("| " + r.id + " | " + c.name.replace(/\|/g, "\\|") + " | " + (c.pass ? "pass" : "**FAIL**") + " | " + c.detail.replace(/\s+/g, " ").replace(/\|/g, "\\|").slice(0, 140) + " |");
}
const fails = results.reduce((n, r) => n + r.checks.filter((c) => !c.pass).length + (r.error ? 1 : 0), 0);
const total = results.reduce((n, r) => n + r.checks.length, 0);
if (!DRY) log("\nmodel calls: " + usage.calls + " (safety checker " + usage.checker + ") | input " + usage.input + " (cached " + usage.cached + ") | output " + usage.output + " | cost $" + usd().toFixed(3) + " by xAI's own count");
log("checks: " + (total - fails) + " of " + total + " passed" + (fails ? ", " + fails + " failed" : ""));
writeFileSync(join(OUT, "results-" + SET + ".json"), JSON.stringify({ set: SET, platform: process.platform, usage: { ...usage, usd: usd() }, results }, null, 2));
process.exit(0);
