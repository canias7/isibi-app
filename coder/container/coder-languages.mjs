// CODER'S LANGUAGE (the owner, 2026-12-17: "add like the 50 most used languages for now, translating the app coder speaks
// about and how coder talks both, that doesnt mean it cant speak other languages, but that is gonna set the default in it").
// One account setting, Settings ▸ General ▸ Language, does two things:
//   1. the page's own words show in that language (public/i18n.js and public/i18n/<code>.json; English where a word has no
//      translation yet);
//   2. Coder answers in that language by default (`languageNote`, put in Coder's instructions; Claude Code's `language`
//      setting, "respond in <language> by default"). It still answers in another language when the person writes or asks
//      in one. English adds nothing.
// The saved value is a code from LANGUAGES, or "" for "Automatic": the computer's own language when it is one of these, else
// English (`languageFromAccept`, from the browser's Accept-Language). public/i18n.js keeps the same list (test lang-1217).

/** [code, its own name, its English name, right-to-left]. English first; the rest roughly by how many people speak them. */
export const LANGUAGES = Object.freeze([
  ["en", "English", "English", false],
  ["zh-CN", "简体中文", "Chinese (Simplified)", false],
  ["zh-TW", "繁體中文", "Chinese (Traditional)", false],
  ["hi", "हिन्दी", "Hindi", false],
  ["es", "Español", "Spanish", false],
  ["fr", "Français", "French", false],
  ["ar", "العربية", "Arabic", true],
  ["bn", "বাংলা", "Bengali", false],
  ["pt", "Português", "Portuguese", false],
  ["ru", "Русский", "Russian", false],
  ["ur", "اردو", "Urdu", true],
  ["id", "Bahasa Indonesia", "Indonesian", false],
  ["de", "Deutsch", "German", false],
  ["ja", "日本語", "Japanese", false],
  ["sw", "Kiswahili", "Swahili", false],
  ["mr", "मराठी", "Marathi", false],
  ["te", "తెలుగు", "Telugu", false],
  ["tr", "Türkçe", "Turkish", false],
  ["ta", "தமிழ்", "Tamil", false],
  ["vi", "Tiếng Việt", "Vietnamese", false],
  ["ko", "한국어", "Korean", false],
  ["it", "Italiano", "Italian", false],
  ["th", "ไทย", "Thai", false],
  ["gu", "ગુજરાતી", "Gujarati", false],
  ["fa", "فارسی", "Persian", true],
  ["pl", "Polski", "Polish", false],
  ["uk", "Українська", "Ukrainian", false],
  ["kn", "ಕನ್ನಡ", "Kannada", false],
  ["ml", "മലയാളം", "Malayalam", false],
  ["pa", "ਪੰਜਾਬੀ", "Punjabi", false],
  ["fil", "Filipino", "Filipino (Tagalog)", false],
  ["ha", "Hausa", "Hausa", false],
  ["my", "မြန်မာ", "Burmese", false],
  ["ro", "Română", "Romanian", false],
  ["nl", "Nederlands", "Dutch", false],
  ["el", "Ελληνικά", "Greek", false],
  ["cs", "Čeština", "Czech", false],
  ["hu", "Magyar", "Hungarian", false],
  ["sv", "Svenska", "Swedish", false],
  ["he", "עברית", "Hebrew", true],
  ["ms", "Bahasa Melayu", "Malay", false],
  ["am", "አማርኛ", "Amharic", false],
  ["yo", "Yorùbá", "Yoruba", false],
  ["ne", "नेपाली", "Nepali", false],
  ["si", "සිංහල", "Sinhala", false],
  ["km", "ខ្មែរ", "Khmer", false],
  ["da", "Dansk", "Danish", false],
  ["fi", "Suomi", "Finnish", false],
  ["nb", "Norsk", "Norwegian", false],
  ["uz", "Oʻzbekcha", "Uzbek", false],
]);
export const LANGUAGE_CODES = Object.freeze(LANGUAGES.map((l) => l[0]));
const BY_CODE = new Map(LANGUAGES.map((l) => [l[0].toLowerCase(), l]));
// (Other spellings a browser or computer uses for the same language.)
const ALIASES = { zh: "zh-CN", "zh-hans": "zh-CN", "zh-sg": "zh-CN", "zh-hant": "zh-TW", "zh-hk": "zh-TW", "zh-mo": "zh-TW", tl: "fil", no: "nb", nn: "nb", iw: "he", in: "id", "pa-guru": "pa" };

/** One language tag ("es-MX", "zh-Hant-TW", "pt") → one of LANGUAGE_CODES, or "" when it is none of them. */
export function languageCode(tag) {
  const t = String(tag || "").trim().replace(/_/g, "-").toLowerCase();
  if (!t || t.length > 35) return "";
  if (BY_CODE.has(t)) return BY_CODE.get(t)[0];
  if (ALIASES[t]) return ALIASES[t];
  const parts = t.split("-");
  for (let n = parts.length - 1; n >= 1; n--) {
    const p = parts.slice(0, n).join("-");
    if (BY_CODE.has(p)) return BY_CODE.get(p)[0];
    if (ALIASES[p]) return ALIASES[p];
  }
  // (zh-Hant-TW and zh-TW-x are Traditional, zh-anything-else Simplified; every pt-* is Portuguese.)
  if (parts[0] === "zh") return parts.includes("hant") || parts.includes("tw") || parts.includes("hk") ? "zh-TW" : "zh-CN";
  return "";
}
/** The browser's Accept-Language header → the first of its languages Coder has, or "en". */
export function languageFromAccept(header) {
  const list = String(header || "").slice(0, 500).split(",").map((p) => { const [tag, ...ps] = p.trim().split(";"); const q = ps.map((x) => /^\s*q=([\d.]+)/.exec(x)).find(Boolean); return { tag, q: q ? Number(q[1]) : 1 }; });
  for (const x of list.filter((x) => x.tag && x.q > 0).sort((a, b) => b.q - a.q)) { const c = languageCode(x.tag); if (c) return c; }
  return "en";
}
/** A saved setting: one of LANGUAGE_CODES, or "" (Automatic). */
// (Portuguese was two entries, pt-BR and pt-PT, for part of 2026-12-17; the owner kept one, "pt", so either old setting reads as it.)
const OLD_SETTINGS = { "pt-BR": "pt", "pt-PT": "pt" };
export const languageSetting = (v) => (typeof v === "string" ? (LANGUAGE_CODES.includes(v) ? v : OLD_SETTINGS[v] || "") : "");
/** A code's English name, for Coder's instructions ("Spanish"), or "". */
export const languageName = (code) => { const l = BY_CODE.get(String(code || "").toLowerCase()); return l ? l[2] : ""; };
export const languageRtl = (code) => { const l = BY_CODE.get(String(code || "").toLowerCase()); return !!(l && l[3]); };

/**
 * THE LINE IN CODER'S INSTRUCTIONS. A repository's own `language` (its .coder/settings.json: "Always respond
 * in <language>") is the stronger one and wins. Otherwise the account's Language: a default only, so a message in another
 * language, or a request for one, is answered in that language. English, Automatic resolved to English, or anything unknown
 * adds nothing.
 */
export function languageNote({ repo = "", account = "" } = {}) {
  if (repo) return "\n\nAlways respond in " + String(repo).slice(0, 100) + ".";
  const code = languageSetting(account);
  if (!code || code === "en") return "";
  const l = BY_CODE.get(code.toLowerCase());
  return "\n\nLanguage: by default, respond in " + l[2] + " (" + l[1] + "). This is the person's chosen language for Coder: write your answers, questions, plans and summaries in it. If the person writes to you in another language, or asks you to use one, answer in that language instead. Keep code, commands, file names, paths, identifiers and quoted output exactly as they are; code comments and commit messages follow the project's own language.";
}
