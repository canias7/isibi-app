// MATES' SKILLS (2026-12-26): a Mate's own skills, apart from Coder's. What one is: a name in the person's words, when to use it, its
// instructions, and files made elsewhere. The Worker sends the ones that are on (`mateSkills`), with a cloud turn or when the runner on
// the person's computer asks; a file's bytes are fetched only when its skill is loaded, checked against the size and SHA-256 the list
// gave, and kept between turns in a folder of their own, read-only: ~/.mate-skills on a Mate's cloud computer, ~/.coder/mate-skills on
// the person's own. A skill that is gone or off loses its files there. How a file of one is run on the person's own computer:
// mate-skill-run.mjs.
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MATE_SKILL_LIMITS = Object.freeze({ name: 60, when: 250, text: 20_000, skills: 100, team: 50, files: 20, fileBytes: 10 * 1024 * 1024, skillBytes: 25 * 1024 * 1024, fileName: 120 });
const L = MATE_SKILL_LIMITS;
/** Control characters, line breaks and characters nobody can see: never in a name (a joiner between two letters or two emoji is part of them). */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/u;
/** The flags of England, Scotland and Wales are written with some of those, and are seen: one in a name is one picture (src/mate-skill-read.mjs FLAGS, the same). */
const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
const PLAIN_FLAG = "\u{1f3f4}", unseen = (name) => UNSEEN.test(name.replace(FLAGS, PLAIN_FLAG));
const chars = (s) => [...s].length;
/** The first `n` characters of it, none of them cut in two (an emoji is two of a string's units). */
const firstOf = (s, n) => (s.length <= n ? s : [...s].slice(0, n).join(""));
/** A skill the team's admin shared (src/mate-skills.mjs): beside the person's own, so it isn't one of their hundred. */
const isTeams = (id) => id.startsWith("team-");
const str = (x) => (typeof x === "string" ? x : "");
/** One name whatever its case and its accents' spelling. */
export const sameName = (s) => str(s).normalize("NFKC").replace(FLAGS, (f) => PLAIN_FLAG + String.fromCodePoint(f.codePointAt(6) - 0xe0000) + PLAIN_FLAG).replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").trim().replace(/\s+/g, " ").toUpperCase().toLowerCase();
/** The same for a file's name, as a disk that doesn't tell capitals apart has it. */
export const sameFile = (s) => str(s).normalize("NFC").trim().toUpperCase().toLowerCase();
/** Whether a file's name is one a skill may have: no part of a path, nothing hidden, up to 120 characters. */
export const fileNameOk = (n) => typeof n === "string" && !!n.trim() && chars(n) <= L.fileName && !/[\\/]/.test(n) && n !== "." && n !== ".." && !UNSEEN.test(n);

/**
 * The skills as the Worker sent them, each looked at again here: → [{ id, name, description, body, by, reviewed, files, bad, mate: true }].
 * One with no id, name or instructions, or over a limit, is left out; a file that can't be one is kept in `bad`, by name, so it can be
 * said. Not a list (an older Worker): none.
 */
export function cleanMateSkills(list) {
  const out = [], names = new Set(), ids = new Set(), count = { own: 0, team: 0 };
  for (const s of Array.isArray(list) ? list : []) {
    if (!s || typeof s !== "object") continue;
    const whose = isTeams(str(s.id)) ? "team" : "own"; if (count[whose] >= (whose === "team" ? L.team : L.skills)) continue;
    const id = str(s.id), name = str(s.name).normalize("NFC").trim(), text = str(s.text);
    if (!id || id.length > 200 || UNSEEN.test(id) || ids.has(id) || !name || chars(name) > L.name || unseen(name) || names.has(sameName(name)) || !text.trim() || chars(text) > L.text) continue;
    const files = [], bad = [], seen = new Set(), fids = new Set(); let total = 0;
    for (const f of Array.isArray(s.files) ? s.files.slice(0, 200) : []) {
      if (!f || typeof f !== "object") continue;
      const n = str(f.name), size = Number(f.size), sha = str(f.sha256).toLowerCase(), key = sameFile(n);
      const ok = str(f.id) && f.id.length <= 200 && !fids.has(f.id) && fileNameOk(n) && !seen.has(key) && Number.isInteger(size) && size >= 0 && size <= L.fileBytes && total + size <= L.skillBytes && /^[0-9a-f]{64}$/.test(sha) && files.length < L.files;
      if (!ok) { if (bad.length < 20) bad.push(n.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e]/g, " ").trim().slice(0, 120) || "a file with no name"); continue; }
      total += size; seen.add(key); fids.add(f.id);
      files.push({ id: f.id, name: n, size, sha256: sha });
    }
    ids.add(id); names.add(sameName(name)); count[whose]++;
    out.push({ id, name, description: firstOf(str(s.when).replace(/\s+/g, " ").trim(), L.when), body: text, by: str(s.by).replace(/\s+/g, " ").trim().slice(0, 100), reviewed: s.reviewed === true, files, bad, mate: true });
  }
  return out;
}

/** The skill a name means: as written, in any case; a "/" before it and quotes around it are the caller's; a flag whose unseen letters were lost, when only one skill can be meant. null for none. */
export function findSkill(skills, name) {
  const all = Array.isArray(skills) ? skills : [], as = (x) => sameName(str(x).replace(/^\s*["“”']|["“”']\s*$/g, ""));
  const bare = (x) => sameName(str(x).replace(/[\u{e0000}-\u{e007f}]/gu, "")), near = () => { const l = all.filter((s) => bare(s.name) === bare(as(name).replace(/^\//, ""))); return l.length === 1 ? l[0] : null; };
  return all.find((s) => sameName(s.name) === sameName(name)) || all.find((s) => sameName(s.name) === as(name)) || all.find((s) => sameName(s.name) === sameName(as(name).replace(/^\//, ""))) || near();
}

// ── THE FILES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/, WIN_NAME = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
/**
 * The folder a skill's files are in: its id when that is a plain name on every disk, else one made from it. (Ids begin with "sk-", as secret
 * keys do, so a card and a step that named a skill's file said [hidden] in the middle of its path: "skill-" there. 2026-12-31.)
 */
export const skillFolder = (id) => (SAFE_ID.test(str(id)) && !WIN_NAME.test(id) ? id.replace(/^sk-/, "skill-") : "s-" + createHash("sha256").update(str(id)).digest("hex").slice(0, 32));
/** The name a file has on the disk: its own, unless a disk can't hold it (over 200 bytes, a sign Windows doesn't take): then file-N with its ending. */
export function diskName(name, i, platform = process.platform) {
  const n = str(name).normalize("NFC");
  if (Buffer.byteLength(n) <= 200 && !(platform === "win32" && (/[<>:"|?*]|[. ]$/.test(n) || WIN_NAME.test(n)))) return n;
  const ext = (/\.[A-Za-z0-9]{1,10}$/.exec(n.trim()) || [""])[0];
  return "file-" + (i + 1) + ext;
}
const isWin = process.platform === "win32";
const NOT_IT = "what arrived is not the file that was saved with the skill";
const lstat = (p) => { try { return lstatSync(p); } catch { return null; } };
const mode = (p, m) => { try { chmodSync(p, m); } catch { /* a disk with no modes */ } };
const noRead = (e) => { const c = String((e && e.code) || ""); return c === "ENOSPC" || c === "EDQUOT" ? "the disk is full" : c === "EACCES" || c === "EPERM" || c === "EROFS" ? "this computer did not let it be saved" : "it could not be saved" + (c ? " (" + c + ")" : ""); };
/** Whether the file at `p` is a plain one with exactly these bytes. */
export function fileIs(p, size, sha) {
  let fd = -1;
  try {
    fd = openSync(p, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
    const st = fstatSync(fd);
    return st.isFile() && st.nlink === 1 && st.size === size && createHash("sha256").update(readFileSync(fd)).digest("hex") === sha;
  } catch { return false; } finally { if (fd >= 0) try { closeSync(fd); } catch { /* closed */ } }
}
function removeTree(dir) {
  const st = lstat(dir); if (!st) return;
  if (!st.isDirectory()) { unlinkSync(dir); return; }
  mode(dir, 0o700);
  if (isWin) for (const n of readdirSync(dir)) mode(join(dir, n), 0o600);
  rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
}

/**
 * THE SKILLS' FILES ON THIS COMPUTER. `root`: their folder; `fetchFile(skillId, fileId, size)` → the bytes (throws a sentence);
 *   load(skill) → { dir, files: [{ name, path, size, sha256 }], failed: [{ name, why }] }: what is missing or changed is fetched, the rest kept;
 *   clean(skills): the folders of every other skill go;   entries(): what is there now, for the check of ordinary commands.
 */
export function makeSkillFiles({ root, fetchFile = null, platform = process.platform }) {
  const busy = new Map();
  /** The root, a real folder of ours and nobody else's to write in: a link or a file in its place goes. */
  const ready = () => {
    const st = lstat(root), uid = typeof process.getuid === "function" ? process.getuid() : null;
    if (st && (!st.isDirectory() || (uid !== null && st.uid !== uid))) { if (st.isDirectory()) renameSync(root, root + ".old-" + randomBytes(4).toString("hex")); else unlinkSync(root); }
    mkdirSync(root, { recursive: true, mode: 0o755 });
    mode(root, 0o755);
  };
  const loadNow = async (skill, fetchOne) => {
    const dir = join(root, skillFolder(skill.id)), files = skill.files || [], failed = [], got = [];
    if (!files.length) { try { removeTree(dir); } catch { /* left */ } return { dir: "", files: [], failed }; }
    try {
      ready();
      const st = lstat(dir); if (st && !st.isDirectory()) unlinkSync(dir);
      mkdirSync(dir, { recursive: true, mode: 0o755 });
    } catch (e) { return { dir: "", files: [], failed: files.map((f) => ({ name: f.name, why: noRead(e) })) }; }
    const taken = new Set(), want = files.map((f, i) => { let n = diskName(f.name, i, platform); for (let k = 1; taken.has(sameFile(n)); k++) n = "file-" + (i + 1) + "-" + k + (/\.[A-Za-z0-9]{1,10}$/.exec(n) || [""])[0]; taken.add(sameFile(n)); return { ...f, disk: n, path: join(dir, n) }; });
    const good = (f) => fileIs(f.path, f.size, f.sha256), missing = want.filter((f) => !good(f));
    try {
      const old = readdirSync(dir).filter((n) => !want.some((f) => f.disk.normalize("NFC") === n.normalize("NFC")));
      for (const n of old) { mode(dir, 0o755); try { removeTree(join(dir, n)); } catch { /* left */ } }
    } catch { /* another chat's look took the folder away: made again below */ }
    /**
     * A file put in its place, whole at once. ANOTHER CHAT MAY BE LOADING THE SAME SKILL, in another process (each chat on this computer has
     * its own): it closes the folder when it is done, or has this very file there first. Then: opened again, and once more.
     */
    const put = async (f, tmp) => {
      for (let k = 0; ; k++) {
        if (good(f)) { unlinkSync(tmp); return; }
        try {
          mode(dir, 0o755);
          const st = lstat(f.path); if (st && st.isDirectory()) removeTree(f.path); else if (st && isWin) { mode(f.path, 0o600); unlinkSync(f.path); }
          renameSync(tmp, f.path); if (isWin) mode(f.path, 0o444);
          return;
        } catch (e) {
          if (k >= 40 || !/^(?:EACCES|EPERM|EBUSY|ENOENT|ENOTEMPTY|EEXIST)$/.test(String(e && e.code)) || !lstat(tmp)) throw e;
          if (e.code === "ENOENT") mkdirSync(dir, { recursive: true, mode: 0o755 });
          await new Promise((ok) => setTimeout(ok, 5 + Math.random() * 20));
        }
      }
    };
    let slow = "";
    const one = async (f) => {
      let bytes;
      if (slow) { failed.push({ name: f.name, why: slow }); return; }
      try { bytes = await fetchOne(skill.id, f.id, f.size); } catch (e) { const why = String((e && e.message) || e).slice(0, 200); if (e && e.slow) slow = why; failed.push({ name: f.name, why }); return; }
      if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes || []);
      if (bytes.length !== f.size || createHash("sha256").update(bytes).digest("hex") !== f.sha256) { failed.push({ name: f.name, why: NOT_IT }); return; }
      const tmp = join(root, "." + randomBytes(8).toString("hex") + ".tmp");
      try { writeFileSync(tmp, bytes, { mode: 0o600, flag: "wx" }); if (!isWin) mode(tmp, 0o444); await put(f, tmp); }
      catch (e) { try { unlinkSync(tmp); } catch { /* none */ } failed.push({ name: f.name, why: noRead(e) }); }
    };
    const line = [...missing];
    await Promise.all([1, 2, 3, 4].map(async () => { while (line.length) await one(line.shift()); }));
    // (A file that failed is not left as it was before: the skill says what this version of it is. One another chat has put there since is good.)
    for (const f of want) {
      const at = failed.findIndex((x) => x.name === f.name);
      if (at >= 0 && !good(f)) { try { if (lstat(f.path)) { mode(dir, 0o755); removeTree(f.path); } } catch { /* left */ } continue; }
      if (at >= 0) failed.splice(at, 1);
      got.push({ name: f.name, path: f.path, size: f.size, sha256: f.sha256 });
    }
    mode(dir, 0o555);
    return { dir, files: got, failed };
  };
  return {
    root,
    /** (One load of a skill at a time: two chats' turns may ask for the same one. `fetchOne`: this turn's own way to fetch, else the store's.) */
    load(skill, fetchOne = fetchFile) {
      const k = skill.id, p = (busy.get(k) || Promise.resolve()).catch(() => null).then(() => loadNow(skill, fetchOne));
      busy.set(k, p); p.finally(() => { if (busy.get(k) === p) busy.delete(k); }).catch(() => null);
      return p;
    },
    clean(skills, now = Date.now()) {
      const keep = new Set((Array.isArray(skills) ? skills : []).filter((s) => (s.files || []).length).map((s) => skillFolder(s.id))), gone = [];
      const st = lstat(root); if (!st || !st.isDirectory()) return gone;
      let names; try { names = readdirSync(root); } catch { return gone; }
      for (const n of names) {
        if (keep.has(n) || n === NOTE_FILE) continue;
        // (Another turn's half-written file is left for a while.)
        if (n.startsWith(".")) { const s2 = lstat(join(root, n)); if (s2 && now - s2.mtimeMs < 600_000) continue; }
        try { removeTree(join(root, n)); gone.push(n); } catch { /* the next turn tries again */ }
      }
      return gone;
    },
    /** Every file there now: { path, size }. */
    entries() {
      const out = [];
      let dirs; try { dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()); } catch { return out; }
      for (const d of dirs) { let ns; try { ns = readdirSync(join(root, d.name)); } catch { continue; } for (const n of ns) { const p = join(root, d.name, n), s2 = lstat(p); if (s2 && s2.isFile()) out.push({ path: p, size: s2.size }); } }
      return out;
    },
  };
}
/** What stands in a script's place for an ordinary command (mate-skill-run.mjs): its words say what to use. */
export const NOTE_FILE = ".note";

// ── ASKING THE WORKER ──────────────────────────────────────────────────────────────────────────────────────────────────────
const NO_ANSWER = "Go Farther's server could not be reached", BROKE = "it stopped arriving partway";
/** (`slow`: it took all its time, so the skill's other files are not each waited for as long.) */
const gone = (m, slow) => Object.assign(new Error(m), slow ? { slow: true } : {});
/**
 * One question to the Worker, and its whole answer as bytes: `ms` for it to begin, then no limit but `idle` with nothing arriving (a big
 * file on a slow line comes in its own time) and `most` in all. `max`: more than that is not read. → { ok, status, bytes }
 */
async function ask(fetchFn, url, via, body, { ms, idle = 30_000, most = 900_000, max = Infinity }) {
  const stop = new AbortController(), end = Date.now() + most; let late = false, r = null;
  const wait = (p, n, else_) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { late = true; stop.abort(); no(gone(else_, true)); }, Math.max(1, Math.min(n, end - Date.now()))); })]).finally(() => clearTimeout(t)); };
  try { r = await wait(fetchFn(url, { method: "POST", headers: { ...via.headers, "content-type": "application/json" }, body: JSON.stringify(body), signal: stop.signal }), ms, NO_ANSWER); }
  catch { throw gone(NO_ANSWER, late); }
  if (!r) throw gone(NO_ANSWER);
  const over = Number(r.headers && r.headers.get("content-length")) > max, reader = r.body && typeof r.body.getReader === "function" ? r.body.getReader() : null, parts = []; let n = 0;
  if (!r.ok || over || !reader) { if (reader) reader.cancel().catch(() => null); if (r.ok && over) throw gone(NOT_IT); return { ok: r.ok, status: r.status, bytes: Buffer.alloc(0) }; }
  try {
    for (;;) {
      const x = await wait(reader.read(), idle, BROKE); if (x.done) break;
      n += x.value.length; if (n > max) { reader.cancel().catch(() => null); throw gone(NOT_IT); }
      parts.push(Buffer.from(x.value));
    }
  } catch (e) { throw e && e.message === NOT_IT ? e : gone(BROKE, late); }
  return { ok: true, status: r.status, bytes: Buffer.concat(parts, n) };
}
const FILE_WAIT = { ms: 60_000 };
const fileOf = async (r) => { if (!r.ok) throw new Error(r.status === 404 ? "it is not there any more" : "Go Farther's server did not send it (" + r.status + ")"); return r.bytes; };
/** One file's bytes, on a Mate's cloud computer: the way a plugin's zip comes (coder-pluginfiles.mjs zipFetcher), with the job's pass. `what`: how it is asked for. */
export function cloudSkillFetcher(via, fetchFn = fetch, wait = FILE_WAIT, what = "mateSkillFile") {
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/environment");
  return async (skill, file, size) => fileOf(await ask(fetchFn, url, via, { action: what === "mateSkillFile" ? "mate_skill_file" : "skill_file", [what]: { skill, file } }, { ...wait, max: size }));
}
/** The same for one of the person's own skills in a chat on their computer (src/coder-local.mjs), with the app's sign-in. */
export function localSkillFetcher(via, fetchFn = fetch, wait = FILE_WAIT) {
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/mcp");
  return async (skill, file, size) => fileOf(await ask(fetchFn, url, via, { coderSkillFile: { skill, file } }, { ...wait, max: size }));
}
/**
 * THE ACCOUNT'S MATE SKILLS FOR THE RUNNER ON THE PERSON'S COMPUTER, with its sign-in: `look()` → { list, fresh }: the list, or the last one
 * it got when the Worker can't be reached (null before any). `fresh`: this look got the newest answer; only then is a skill that is not in it
 * known to be gone. `file` one file's bytes; `used(id)` one use told, or kept until the Worker answers again when it surely was not counted.
 * An older Worker, which has no such list, gives none. `down`: there is no list yet, and the last look got no answer, or trouble.
 */
export function accountMateSkills(via, fetchFn = fetch, { timeoutMs = 5000, wait = FILE_WAIT } = {}) {
  if (!via || !via.url) return null;
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/mcp"), owed = [];
  let last = null, asked = 0, newest = 0, none = false;
  const tell = async (id) => {
    let r = null;
    try { r = await ask(fetchFn, url, via, { mateSkillUsed: id }, { ms: timeoutMs, idle: timeoutMs }); }
    // (No answer in time: it may have been counted, and a use is never counted twice.)
    catch (e) { if (!(e && e.slow) && owed.length < 200) owed.push(id); return false; }
    if (!r.ok && (r.status >= 500 || r.status === 401 || r.status === 429) && owed.length < 200) owed.push(id);
    return r.ok;
  };
  const look = async () => {
    const n = ++asked; let older = false;
    try {
      const r = await ask(fetchFn, url, via, { mateSkills: true }, { ms: timeoutMs, idle: timeoutMs, most: 30_000 }), j = r.ok ? JSON.parse(r.bytes.toString("utf8")) : null;
      older = r.status < 500 && !(j && Array.isArray(j.mateSkills));
      // (An answer that comes after a newer one is the older list.)
      if (j && Array.isArray(j.mateSkills) && n > newest) {
        newest = n; last = j.mateSkills;
        if (owed.length) (async () => { for (const id of owed.splice(0)) await tell(id); })().catch(() => null);
        return { list: last, fresh: true };
      }
    } catch { /* the last one */ }
    none = older; return { list: last, fresh: false };
  };
  return {
    look,
    get kept() { return last; },
    get down() { return !last && !none; },
    file: async (skill, file, size) => fileOf(await ask(fetchFn, url, via, { mateSkillFile: { skill, file } }, { ...wait, max: size })),
    used: tell,
  };
}

// ── WHAT THE MATE IS TOLD ──────────────────────────────────────────────────────────────────────────────────────────────────
const sizeWords = (n) => (n < 1024 ? n + (n === 1 ? " byte" : " bytes") : n < 1048576 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB");
/** The part of a loaded skill's answer about its files. `here`: on the person's own computer. "" for a skill with none. */
export function skillFilesText(got, { here = false, bad = [] } = {}) {
  const out = [], q = (s) => JSON.stringify(s), py = got.files.find((f) => /\.py$/i.test(f.name));
  if (got.files.length) {
    out.push("ITS FILES, on this computer (they can't be changed there):\n" + got.files.map((f) => "- " + f.name + " (" + sizeWords(f.size) + "): " + f.path).join("\n"));
    out.push(here ? "To run one of them, use run_skill_script with this skill's name and the file's name: an ordinary command that runs one is refused. Open one with read; to fill in a document or a template, copy it to your folder first (cp on its own) and change the copy."
      : "Run a script with an ordinary command by its full path" + (py ? " (for example python3 " + q(py.path) + ")" : "") + ". To fill in a document or a template, copy it to your work folder first and change the copy.");
  }
  const no = [...got.failed.map((f) => "- " + f.name + ": " + f.why), ...bad.map((n) => "- " + n + ": it can't be used as it was saved")];
  if (no.length) out.push("THESE OF ITS FILES ARE NOT HERE:\n" + no.join("\n") + "\nTell the owner which one is missing if the job needs it. Never make up what is in it. Loading the skill again tries again.");
  return out.length ? "\n\n" + out.join("\n\n") : "";
}
/** How a loaded skill's instructions begin (gloopy-agent.mjs gloopySkillText), and its name read back from there. */
export const SKILL_HEAD = ["The skill “", "”, for this job. Follow it with your own tools."];
/** How much of them goes on past a summary: three at their longest. */
export const AGAIN_MOST = 70_000;
/**
 * THE SKILLS A MATE HAD LOADED, AFTER A SUMMARY took their words out of its conversation: as notes for right after it, the newest last. `part`: the
 * messages summarized; `rest`: those that stay, where one may be loaded already; `isOn(name)`: whether the Mate still has it. Only what the
 * skill tool answered counts, never the same words from a page or a file.
 */
export function skillsAgain(part, { rest = [], isOn = () => true, most = AGAIN_MOST } = {}) {
  const loadedIn = (messages) => {
    const calls = new Set(), out = new Map();
    for (const m of Array.isArray(messages) ? messages : []) {
      if (!m) continue;
      for (const c of (m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls) || []) if (c && c.function && c.function.name === "skill") calls.add(c.id);
      let name = "", text = "";
      if (m.appNote === true && typeof m.skillLoad === "string") { name = m.skillLoad; text = str(m.content).slice(str(m.content).indexOf("\n") + 1); }
      else if (m.role === "tool" && calls.has(m.tool_call_id) && str(m.content).startsWith(SKILL_HEAD[0])) { const at = m.content.indexOf(SKILL_HEAD[1]); if (at > 0) { name = m.content.slice(SKILL_HEAD[0].length, at); text = m.content; } }
      if (name && text) { out.delete(sameName(name)); out.set(sameName(name), { name, text }); }
    }
    return out;
  };
  const there = loadedIn(rest), out = []; let left = most;
  for (const [k, s] of [...loadedIn(part)].reverse()) {
    if (there.has(k) || !isOn(s.name)) continue;
    const whole = s.text.length <= left; if (whole) left -= s.text.length;
    out.unshift({ role: "user", appNote: true, ...(whole ? { skillLoad: s.name } : {}), content: "(Note from the app, not the owner: you loaded the skill “" + s.name + "” earlier in this conversation, before the summary. " + (whole ? "This is what it said. Go on following it if that job is not done; don't start the job again.)\n" + s.text : "Load it again if that job is not done.)") });
  }
  return out;
}
