// MATES' SKILLS (2026-12-26): a Mate's own skills, apart from Coder's. What one is: a name in the person's words, when to use it, its
// instructions, and files made elsewhere. The Worker sends the ones that are on (`mateSkills`), with a cloud turn or when the runner on
// the person's computer asks; a file's bytes are fetched only when its skill is loaded, checked against the size and SHA-256 the list
// gave, and kept between turns in a folder of their own, read-only: ~/.mate-skills on a Mate's cloud computer, ~/.coder/mate-skills on
// the person's own. A skill that is gone or off loses its files there. How a file of one is run on the person's own computer:
// mate-skill-run.mjs.
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const MATE_SKILL_LIMITS = Object.freeze({ name: 60, when: 250, text: 20_000, skills: 100, files: 20, fileBytes: 10 * 1024 * 1024, skillBytes: 25 * 1024 * 1024, fileName: 120 });
const L = MATE_SKILL_LIMITS;
/** Control characters, line breaks and characters nobody can see: never in a name (a joiner between two letters or two emoji is part of them). */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]|[\u{e0000}-\u{e007f}]/u;
const chars = (s) => [...s].length;
const str = (x) => (typeof x === "string" ? x : "");
/** One name whatever its case and its accents' spelling. */
export const sameName = (s) => str(s).normalize("NFKC").replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, "").trim().replace(/\s+/g, " ").toUpperCase().toLowerCase();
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
  const out = [], names = new Set(), ids = new Set();
  for (const s of Array.isArray(list) ? list : []) {
    if (out.length >= L.skills) break;
    if (!s || typeof s !== "object") continue;
    const id = str(s.id), name = str(s.name).normalize("NFC").trim(), text = str(s.text);
    if (!id || id.length > 200 || UNSEEN.test(id) || ids.has(id) || !name || chars(name) > L.name || UNSEEN.test(name) || names.has(sameName(name)) || !text.trim() || chars(text) > L.text) continue;
    const files = [], bad = [], seen = new Set(), fids = new Set(); let total = 0;
    for (const f of Array.isArray(s.files) ? s.files.slice(0, 200) : []) {
      if (!f || typeof f !== "object") continue;
      const n = str(f.name), size = Number(f.size), sha = str(f.sha256).toLowerCase(), key = sameFile(n);
      const ok = str(f.id) && f.id.length <= 200 && !fids.has(f.id) && fileNameOk(n) && !seen.has(key) && Number.isInteger(size) && size >= 0 && size <= L.fileBytes && total + size <= L.skillBytes && /^[0-9a-f]{64}$/.test(sha) && files.length < L.files;
      if (!ok) { if (bad.length < 20) bad.push(n.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e]/g, " ").trim().slice(0, 120) || "a file with no name"); continue; }
      total += size; seen.add(key); fids.add(f.id);
      files.push({ id: f.id, name: n, size, sha256: sha });
    }
    ids.add(id); names.add(sameName(name));
    out.push({ id, name, description: str(s.when).replace(/\s+/g, " ").trim().slice(0, L.when), body: text, by: str(s.by).replace(/\s+/g, " ").trim().slice(0, 100), reviewed: s.reviewed === true, files, bad, mate: true });
  }
  return out;
}

/** The skill a name means: as written, in any case; a "/" before it and quotes around it are the caller's. null for none. */
export function findSkill(skills, name) {
  const all = Array.isArray(skills) ? skills : [], as = (x) => sameName(str(x).replace(/^\s*["“”']|["“”']\s*$/g, ""));
  return all.find((s) => sameName(s.name) === sameName(name)) || all.find((s) => sameName(s.name) === as(name)) || all.find((s) => sameName(s.name) === sameName(as(name).replace(/^\//, ""))) || null;
}

// ── THE FILES ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SAFE_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/, WIN_NAME = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
/** The folder a skill's files are in: its id when that is a plain name on every disk, else one made from it. */
export const skillFolder = (id) => (SAFE_ID.test(str(id)) && !WIN_NAME.test(id) ? id : "s-" + createHash("sha256").update(str(id)).digest("hex").slice(0, 32));
/** The name a file has on the disk: its own, unless a disk can't hold it (over 200 bytes, a sign Windows doesn't take): then file-N with its ending. */
export function diskName(name, i, platform = process.platform) {
  const n = str(name).normalize("NFC");
  if (Buffer.byteLength(n) <= 200 && !(platform === "win32" && (/[<>:"|?*]|[. ]$/.test(n) || WIN_NAME.test(n)))) return n;
  const ext = (/\.[A-Za-z0-9]{1,10}$/.exec(n.trim()) || [""])[0];
  return "file-" + (i + 1) + ext;
}
const isWin = process.platform === "win32";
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
    const taken = new Set(), want = files.map((f, i) => { let n = diskName(f.name, i, platform); if (taken.has(sameFile(n))) n = "file-" + (i + 1) + "-" + n.slice(-40); taken.add(sameFile(n)); return { ...f, disk: n, path: join(dir, n) }; });
    const missing = want.filter((f) => !fileIs(f.path, f.size, f.sha256));
    const old = readdirSync(dir).filter((n) => !want.some((f) => f.disk.normalize("NFC") === n.normalize("NFC")));
    if (missing.length || old.length) mode(dir, 0o755);
    for (const n of old) try { removeTree(join(dir, n)); } catch { /* left */ }
    const one = async (f) => {
      let bytes;
      try { bytes = await fetchOne(skill.id, f.id, f.size); } catch (e) { failed.push({ name: f.name, why: String((e && e.message) || e).slice(0, 200) }); return; }
      if (!Buffer.isBuffer(bytes)) bytes = Buffer.from(bytes || []);
      if (bytes.length !== f.size || createHash("sha256").update(bytes).digest("hex") !== f.sha256) { failed.push({ name: f.name, why: "what arrived is not the file that was saved with the skill" }); return; }
      const tmp = join(root, "." + randomBytes(8).toString("hex") + ".tmp");
      try {
        writeFileSync(tmp, bytes, { mode: 0o600, flag: "wx" });
        const st = lstat(f.path); if (st) { if (st.isDirectory()) removeTree(f.path); else { mode(f.path, 0o600); unlinkSync(f.path); } }
        try { renameSync(tmp, f.path); } catch (e) { if (!/^(?:EACCES|EPERM)$/.test(String(e && e.code))) throw e; mode(dir, 0o755); renameSync(tmp, f.path); } // (another chat's load of it had just closed the folder)
        mode(f.path, 0o444);
      } catch (e) { try { unlinkSync(tmp); } catch { /* none */ } failed.push({ name: f.name, why: noRead(e) }); }
    };
    const line = [...missing];
    await Promise.all([1, 2, 3, 4].map(async () => { while (line.length) await one(line.shift()); }));
    // (A file that failed is not left as it was before: the skill says what this version of it is.)
    for (const f of want) { if (failed.some((x) => x.name === f.name)) { try { if (lstat(f.path)) { mode(f.path, 0o600); unlinkSync(f.path); } } catch { /* left */ } } else got.push({ name: f.name, path: f.path, size: f.size, sha256: f.sha256 }); }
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
const bytesOf = async (r, size) => {
  if (!r || !r.ok) throw new Error(r && r.status === 404 ? "it is not there any more" : "Go Farther's server did not send it" + (r ? " (" + r.status + ")" : ""));
  const told = Number(r.headers && r.headers.get("content-length"));
  if (told > size) { try { if (r.body && r.body.cancel) await r.body.cancel(); } catch { /* closed */ } throw new Error("what arrived is not the file that was saved with the skill"); }
  return Buffer.from(await r.arrayBuffer());
};
const post = async (fetchFn, url, via, body, ms) => { try { return await fetchFn(url, { method: "POST", headers: { ...via.headers, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) }); } catch { throw new Error("Go Farther's server could not be reached"); } };
/** One file's bytes, on a Mate's cloud computer: the way a plugin's zip comes (coder-pluginfiles.mjs zipFetcher), with the job's pass. */
export function cloudSkillFetcher(via, fetchFn = fetch) {
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/environment");
  return async (skill, file, size) => bytesOf(await post(fetchFn, url, via, { action: "mate_skill_file", mateSkillFile: { skill, file } }, 120_000), size);
}
/**
 * THE ACCOUNT'S MATE SKILLS FOR THE RUNNER ON THE PERSON'S COMPUTER, with its sign-in: `get()` the list, or the last one it got when the
 * Worker can't be reached (null before any, and `fresh` false); `file` one file's bytes; `used(id)` one use told. An older Worker, which
 * has no such list, gives none. `down`: there is no list yet, as the Worker could not be reached or had trouble at the last look.
 */
export function accountMateSkills(via, fetchFn = fetch, { timeoutMs = 5000 } = {}) {
  if (!via || !via.url) return null;
  const url = String(via.url).replace(/\/api\/coder\/model$/, "/api/coder/mcp");
  let last = null, fresh = false, trouble = false;
  return {
    async get() {
      fresh = false; let bad = false;
      try {
        const r = await post(fetchFn, url, via, { mateSkills: true }, timeoutMs); bad = r.status >= 500;
        const j = r.ok ? await r.json().catch(() => null) : null;
        if (j && Array.isArray(j.mateSkills)) { last = j.mateSkills; fresh = true; }
      } catch { bad = true; /* the last one */ }
      trouble = bad;
      return last;
    },
    get kept() { return last; },
    get down() { return !last && trouble; },
    /** Whether the last look got an answer: only then is a skill that is not in it known to be gone. */
    get fresh() { return fresh; },
    file: async (skill, file, size) => bytesOf(await post(fetchFn, url, via, { mateSkillFile: { skill, file } }, 120_000), size),
    async used(id) { try { const r = await post(fetchFn, url, via, { mateSkillUsed: id }, timeoutMs); return !!r.ok; } catch { return false; } },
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
