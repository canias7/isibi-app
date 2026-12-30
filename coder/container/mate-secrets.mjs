// PASSWORDS, KEYS, CARD AND BANK NUMBERS IN A TEXT: where each one is. Used for a file before it leaves a Mate (mate-leaving.mjs, which reads the file)
// and, on the server, for a skill sent to the Marketplace (src/skill-check.mjs). No Node module here: Coder's Worker loads it too.
import { SECRET_RULES } from "./coder-secretscan.mjs";
import { cardIn, ibanIn, CODES, postal } from "./mate-core.mjs";

export const PASS = "password", KEY = "secret key", CARD = "card number", BANK = "bank account number", CODE = "security code";

// ── IN A TEXT ──
const NAMES = String.raw`pass(?:word|wd|code|phrase)|pwd?|contrase(?:ñ|n)a|clave de acceso|senha|mot de passe|passwort|kennwort|wachtwoord|parola d['’]ordine|пароль|密码|パスワード`;
const SAID = new RegExp(String.raw`(?:^|[^\p{L}\p{N}])["']?((?:[\p{L}\p{N}]+[ _.-]){0,3}?(?:${NAMES}))["']?\s*(?:[:=：]|\bis\b)\s*(.+)$`, "iu");
/** A line that is only "pw hunter2". */
const SHORT = /^\s*(?:[-*•]\s*)?(?:pw|pwd|pass|password)\s+(\S{4,60})\s*$/i;
const KEYED = /(?:^|[^\p{L}\p{N}])["']?([\p{L}\p{N}_ .-]{0,40}(?:secret|token|api[ _-]?key|private[ _-]?key|access[ _-]?key|client[ _-]?secret|auth[ _-]?key))["']?\s*(?:[:=：]|\bis\b)\s*["']?([A-Za-z0-9_+/=.~-]{16,})["']?/iu;
const LOGIN_URL = /\b[a-z][a-z0-9+.-]{1,20}:\/\/([^\s:@/"'<>]{1,100}):([^\s@/"'<>]{3,200})@([^\s/"'<>:]+)/gi;
export const COLUMN = new RegExp(String.raw`^\s*["']?(?:[\p{L}\p{N}]+[ _.-]){0,3}?(?:${NAMES}|pin|cvv|cvc|secret|api[ _-]?key|token)["']?\s*$`, "iu");
/** Words that stand where a password would be: an example, a blank, a type, a place to look. (One that begins with a small word and has a digit in
 * it, "My-Dog-2019", is a password: it had been taken for an example, and the file left without a card. 2026-12-28.) */
const STAND_IN = /^(?:[*•x.\-_#?…]+|<.*>|\[.*\]|\{.*\}|\$.*|%.*%|(?:your|enter|type|see|ask|required|optional|please|insert|choose|forgot|reset|change)\b.*|(?:my|the|a|an|some|new|old|in|same|not|no|on|from)\b(?!\S*\d).*|.*\b(?:example|placeholder|changeme|change[_ -]me|dummy|sample|redacted|removed|hidden|goes[_ -]here)\b.*|password\d{0,3}|pass|passwd|secret|token|string|text|str|bool(?:ean)?|number|int|varchar.*|char.*|null|nil|none|undefined|true|false|yes|no|n\/?a|tbd|todo|test|foo|bar|admin|abc|required|optional|empty|unknown|1password|bitwarden|lastpass)$/i;
/** A value that is code: a name, a call, an environment variable; the field is only named there. */
const IS_CODE = /^(?:(?:process|import|os|env|req|request|this|self|props|state|config|settings|form|input|event|e|data|user|body|params|args|options|opts|ctx|document|window|await|new|typeof|let|const|var|return|z|yup|joi|Schema|String|Column|models?|types?|secrets|vars)\b[.([ ]|[\w$.]+\(|[\w$]+(?:\.[\w$]+)+[;,)]*$|["'`]\s*["'`]|["'`]?\$?\{\{?|\(|\[|=>|function\b|\w+\s*(?:&&|\|\||\?))/;
export const fake = (v) => { const s = String(v || "").trim(); return !s || STAND_IN.test(s) || /^(.)\1*$/.test(s) || /example/i.test(s); };
/** What stands for the password after "password:": [value, its place in the rest of the line], or null when it is none. */
function valueOf(rest, codeFile) {
  const q = /^\s*(["'`])((?:\\.|(?!\1).){1,200})\1/.exec(rest);
  if (q) { const v = q[2]; return fake(v) || v.length < 3 || /\s.*\s/.test(v) ? null : [v, rest.indexOf(q[1]) + 1]; }
  if (IS_CODE.test(rest.trim())) return null;
  const m = /^\s*([^\s"'`,;|<>]{3,200})(.*)$/.exec(rest); if (!m) return null;
  const v = m[1].replace(/[.)\]}]+$/, (x) => (/[!@#$%^&*\d]/.test(m[1].slice(0, -x.length)) || !m[2].trim() ? "" : x)) || m[1], after = m[2].trim();
  if (fake(v) || v.length < 4 || (codeFile && /^[A-Za-z_$][\w$]*[;,]?$/.test(v) && !/\d/.test(v))) return null;
  // (Words after it: it reads as a sentence, "password: ask Maria", unless the word looks like a password.)
  const strong = /\d/.test(v) && /\p{L}/u.test(v) || /[!@#$%^&*+=~?]/.test(v) || /^\d{4,}$/.test(v);
  if (after && !/^[,;|/()\-–—<]/.test(after) && !strong) return null;
  return [v, rest.indexOf(v)];
}
const CODE_NAME = /\.(?:m?[jt]sx?|cjs|py|rb|go|java|kt|swift|c|cc|cpp|h|hpp|cs|php|rs|vue|svelte|sql|html?|css|scala|dart|lua|r|graphql|proto)$/i;
const RULES = SECRET_RULES.map((r) => ({ ...r, re: new RegExp(r.re.source, r.re.flags.replace("g", "") + "g") }));
/**
 * EACH ONE IN A TEXT: [{ line (from 1), what, at, to (its place in the text, for the copy without it) }]. `name`: the file's, for whether it is code
 * and whether its first line names columns.
 */
export function secretsAt(text, { name = "" } = {}) {
  const s = String(text ?? ""), out = [], code = CODE_NAME.test(name), lines = s.split("\n"); let at = 0;
  const add = (line, what, from, to) => { if (to > from && !out.some((h) => from < h.to && to > h.at)) out.push({ line, what, at: from, to }); };
  const sep = /\.tsv$/i.test(name) ? "\t" : (() => { const f = lines[0] || ""; return ["\t", ";", ","].map((c) => [c, f.split(c).length]).sort((a, b) => b[1] - a[1])[0]; })();
  const by = Array.isArray(sep) ? (sep[1] > 1 ? sep[0] : "") : sep, heads = by && !code ? cells(lines[0] || "", by).map((c) => COLUMN.test(c.text)) : [], table = heads.some(Boolean) && lines.length > 1;
  let key = null;
  lines.forEach((l, i) => {
    const n = i + 1, from = at; at += l.length + 1;
    if (key) { if (/-----END[ A-Z0-9_-]*PRIVATE KEY/.test(l) || i - key.i > 200) { if (from + l.length - key.at > 200) add(key.i + 1, KEY, key.at, from + l.length); key = null; } return; }
    const begin = /-----BEGIN[ A-Z0-9_-]{0,60}PRIVATE KEY(?: BLOCK)?-----/.exec(l);
    if (begin) { if (/-----END[ A-Z0-9_-]*PRIVATE KEY/.test(l)) { if (l.length > 200) add(n, KEY, from + begin.index, from + l.length); } else key = { i, at: from + begin.index }; return; }
    if (l.length > 200_000) l = l.slice(0, 200_000);
    if (l.length > 15) for (const r of RULES) { if (r.pre && !r.pre.test(l)) continue; r.re.lastIndex = 0; for (let m; (m = r.re.exec(l)); ) { const v = m[1] || m[0], k = m.index + m[0].indexOf(v); if (!fake(v)) add(n, KEY, from + k, from + k + v.length); if (!m[0].length) r.re.lastIndex++; } }
    for (const m of l.matchAll(LOGIN_URL)) if (!fake(m[2]) && m[1] !== m[2] && !/^(?:localhost|127\.|db$|postgres$|example\.)|example\./i.test(m[3])) { const k = m.index + m[0].indexOf(":" + m[2] + "@") + 1; add(n, PASS, from + k, from + k + m[2].length); }
    if (/\d/.test(l)) { for (const c of cardIn(l)) add(n, CARD, from + c.at, from + c.to); for (const c of ibanIn(l)) add(n, BANK, from + c.at, from + c.to); }
    if (table && i > 0) { cells(l, by).forEach((c, k) => { if (heads[k] && c.text.trim().length > 2 && !fake(c.text)) add(n, PASS, from + c.at, from + c.to); }); }
    const k = KEYED.exec(l); if (k && !/public|publishable|next_?page|page[ _-]?token|csrf|cursor/i.test(k[1]) && /\d/.test(k[2]) && /[A-Za-z]/.test(k[2]) && !fake(k[2]) && !/^[\w]+(?:\.[a-z_]\w*)+$/i.test(k[2])) { const p = l.indexOf(k[2], k.index); add(n, KEY, from + p, from + p + k[2].length); }
    const m = SAID.exec(l); if (m && !(table && i === 0) && !(/pwd$/i.test(m[1]) && /^["']?(?:~?\/|[a-z]:\\)/i.test(m[2]))) { const v = valueOf(m[2], code); if (v) { const p = l.length - m[2].length + v[1]; add(n, PASS, from + p, from + p + v[0].length); } }
    const w = SHORT.exec(l); if (w && !code && /\d|[!@#$%^&*+=]/.test(w[1]) && !fake(w[1])) { const p = l.lastIndexOf(w[1]); add(n, PASS, from + p, from + p + w[1].length); }
    const c = CODES.exec(l); if (c && !code && !postal(c)) { const p = l.indexOf(c[1], c.index); add(n, CODE, from + p, from + p + c[1].length); }
  });
  return out.sort((a, b) => a.at - b.at);
}
/** A text to show, with each one covered. */
export const covered = (text, o) => { let s = String(text ?? ""); for (const h of secretsAt(s, o).reverse()) s = s.slice(0, h.at) + "••••" + s.slice(h.to); return s; };
/** The cells of a line of a table, each with its place (quotes left out). */
function cells(l, by) {
  const out = []; let i = 0;
  while (i <= l.length) {
    if (l[i] === '"') { let j = i + 1; while (j < l.length && !(l[j] === '"' && l[j + 1] !== '"')) j += l[j] === '"' ? 2 : 1; out.push({ text: l.slice(i + 1, j), at: i + 1, to: j }); i = l.indexOf(by, j); if (i < 0) break; i++; }
    else { let j = l.indexOf(by, i); if (j < 0) j = l.length; const t = l.slice(i, j).replace(/\r$/, ""); out.push({ text: t, at: i, to: i + t.length }); i = j + 1; }
  }
  return out;
}
