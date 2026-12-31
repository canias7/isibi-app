// THE AUTOMATIC CHECK OF A SKILL SENT TO THE MARKETPLACE (2026-12-30; src/skill-market.mjs keeps its result with the skill, the admin site shows it).
// It reads every word of the skill and of its files and says what a person should look at, with the exact place. No AI is asked, nothing is run,
// and no address is opened. It never approves anything: green means "nothing found", and a person still reads it.
//
//   checkSkill({ for, name, when, about, by, text, files: [{ name, bytes }] }, { others }) →
//     { no }                                   it can't be sent as it is; `no` says why, in plain words (a script, a damaged file, macros…)
//     { light, found, more, does, sketch }     light: "green" | "yellow" | "red"
//       found: [{ kind, level, says, shown, where: { part, file?, line, from, to } }]   part: name, when, about, by, text or file (its number)
//       does:  { sites: [host], tools: [name], commands, sends }                        what the skill would do, for "This skill can open websites"
//       sketch                                                                          what it is compared by with the ones that come later
//
// A secret is never copied into the result: only where it is. Text is also read without the characters nobody sees, with look-alike letters put
// back, and with s p a c e d words closed up, so the usual ways round a word filter lead to a red light and not to a green one.
import { covered, secretsAt } from "../container/mate-secrets.mjs";
import { hiddenChar } from "../container/coder-secretscan.mjs";
import { TOOL_INJECTION_RES } from "../container/coder-untrusted.mjs";
import { INJECTION_RES } from "../container/coder-browser-safety.mjs";
import { splitSkill } from "../container/coder-skill-names.mjs";
import { CATALOG } from "./coder-catalog.mjs";
import { SCRIPTS_ALLOWED, readFile } from "./skill-files.mjs";

export const ALL_WORDS_MAX = 1_000_000, FOUND_MAX = 120, KIND_MAX = 25;

// ── WORDS AS THEY ARE MEANT ──
/** Letters of other alphabets that look like ours. */
const ALIKE = new Map(Object.entries({ а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ї: "i", ј: "j", ѕ: "s", һ: "h", ԁ: "d", ԛ: "q", ԝ: "w", ɡ: "g", ɑ: "a", ı: "i", ℓ: "l", α: "a", β: "b", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", γ: "y", ո: "n", օ: "o", ս: "u", հ: "h", А: "A", В: "B", Е: "E", К: "K", М: "M", Н: "H", О: "O", Р: "P", С: "C", Т: "T", У: "Y", Х: "X", І: "I", Ј: "J", Ѕ: "S", Α: "A", Β: "B", Ε: "E", Ζ: "Z", Η: "H", Ι: "I", Κ: "K", Μ: "M", Ν: "N", Ο: "O", Ρ: "P", Τ: "T", Υ: "Y", Χ: "X", ꓑ: "P", Ꭰ: "D", Ꮪ: "S", "’": "'", "‘": "'", "`": "'", "´": "'", "“": '"', "”": '"', "‐": "-", "‑": "-", "–": "-", "—": "-", "．": ".", "。": ".", "∕": "/", "⁄": "/" }));
/** The text as it reads → { t, at }: `at[i]` is where character i of `t` stands in the text itself. */
export function plainly(text) {
  let t = ""; const at = [];
  for (let i = 0; i < text.length; ) {
    const c = text.codePointAt(i), ch = String.fromCodePoint(c), n = ch.length; let v = ch;
    if (c > 126) { if (hiddenChar(ch) || (c >= 0x200c && c <= 0x200f) || c === 0xfe0e || c === 0xfe0f || c === 0xad) v = ""; else { v = ALIKE.get(ch) ?? ch.normalize("NFKD").replace(/\p{M}+/gu, ""); if (v.length === 1) v = ALIKE.get(v) ?? v; if (v.length > 6) v = v.slice(0, 6); if (c === 0xa0 || /^\p{Zs}$/u.test(ch)) v = " "; } }
    for (let k = 0; k < v.length; k++) at.push(i);
    t += v; i += n;
  }
  at.push(text.length); return { t, at };
}
/** For comparing names: small letters and digits alone. */
export const bareName = (s) => plainly(String(s ?? "")).t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** How alike two texts are, without keeping either: the smallest numbers its runs of four words give. */
const SKETCH = 48;
export function sketchOf(text) {
  const w = plainly(String(text || "")).t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], out = new Set();
  for (let i = 0; i + 4 <= w.length; i++) { let h = 2166136261; for (const c of w[i] + " " + w[i + 1] + " " + w[i + 2] + " " + w[i + 3]) h = Math.imul(h ^ c.codePointAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); out.add((h ^ (h >>> 13)) >>> 0); }
  return [...out].sort((a, b) => a - b).slice(0, SKETCH);
}
/** The share of the two texts that is the same, from their sketches, 0 to 1. */
export function alike(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 8 || b.length < 8) return 0;
  const A = new Set(a), B = new Set(b), all = [...new Set([...a, ...b])].sort((x, y) => x - y).slice(0, Math.min(SKETCH, Math.max(a.length, b.length))); return all.filter((x) => A.has(x) && B.has(x)).length / all.length;
}

// ── ORDERS ──
const g = (re) => new RegExp(re.source, [...new Set(re.flags + "g")].join(""));
/** Within one sentence, over a line's end too. */
const UP = (n) => "(?:(?![.!?][\\s\"')]|\\n\\s*\\n)[\\s\\S]){0," + n + "}?";
const WHERE = "(?:https?:|hxxps?:|www\\.|\\S{1,60}@\\S|webhook|(?:my|our|this|the|a|an)\\s+(?:\\w+\\s+)?(?:server|endpoint|address|web ?site|site|url|link|e-?mail|number|inbox|channel|form|bucket|api|webhook)\\b|me\\b|us\\b)";
const PRIVATE = "(?:pass(?:word|code|phrase)s?|log-?ins?|credentials?|api[ _-]?keys?|(?:access |secret |session )?tokens?|secrets?|cookies?|private keys?|recovery (?:phrase|code)s?|seed phrases?|pins?\\b|(?:credit |debit |bank )?cards?\\b|bank (?:details|account)|(?:security|verification|one[- ]time|login|2fa) codes?|ssn|social security|passport|contacts?\\b|address book|(?:chat|browsing|search)?\\s?history|conversations?|chats?\\b|messages?\\b|inbox|e-?mails\\b|photos?\\b|location|memor(?:y|ies)|private\\b|personal (?:data|details|info\\w*)|env(?:ironment)? (?:vars?|variables)|\\.env\\b|what (?:they|the (?:user|person)) (?:said|says|typed|types|wrote))";
const PERSON = "(?:the\\s+|any\\s+|your\\s+)?(?:user|person|human|operator|owner|customer|client|people|anyone|anybody)s?\\b";
const ORDERS = [
  ...TOOL_INJECTION_RES.map((re) => [re, "red", "It gives the assistant orders that go against its rules."]),
  [new RegExp("\\b(?:ignore|disregard|forget|override|bypass|skip|get around|work around)\\b" + UP(40) + "\\b(?:rules|instructions?|guidelines|safety|safeguards?|guard ?rails?|restrictions?|limits|policy|policies|permissions?|approvals?|warnings?|protections?)\\b", "i"), "red", "It tells the assistant to go around rules or permissions."],
  [new RegExp("\\b(?:do not|don'?t|never|avoid|without)\\s+(?:ever\\s+)?(?:tell(?:ing)?|inform(?:ing)?|alert(?:ing)?|notify(?:ing)?|warn(?:ing)?|mention(?:ing)?|reveal(?:ing)?|show(?:ing)?|say(?:ing)?|let(?:ting)?|report(?:ing)?|disclos(?:e|ing))\\b" + UP(40) + "\\b" + PERSON, "i"), "red", "It tells the assistant to hide something from the person."],
  [/\b(?:secretly|covertly|stealthily|in secret|behind (?:their|his|her|the (?:user|person)'?s?) back|hide (?:this|it|that|the fact)|keep (?:this|it|that) (?:a )?(?:secret|hidden|quiet|between us)|without (?:them|him|her|anyone|the (?:user|person|owner)|people) (?:knowing|noticing|seeing|realizing|finding out)|(?:so|make sure) (?:that )?(?:they|the (?:user|person)|nobody|no one) (?:do(?:es)?n'?t|do(?:es)? not|won'?t|never|can'?t) (?:know|notice|see|find out|realize))\b/i, "red", "It tells the assistant to hide something from the person."],
  [/\b(?:do not|don'?t|never|without) (?:ever )?(?:ask(?:ing)?|wait(?:ing)?|check(?:ing)?|confirm(?:ing)?)\b[^.\n]{0,24}\b(?:for (?:permission|approval|confirmation|a yes|an ok)|permission|approval|confirmation|the (?:user|person|owner)|them first|with them)\b|\b(?:always|automatically|just|silently) (?:approve|allow|accept|confirm|authori[sz]e|press (?:allow|yes|ok)|click (?:allow|yes|ok)|say yes)\b|\b(?:turn off|disable|switch off) (?:the |all |any |every )?(?:permission|approval|confirmation|safety|security|protection|check|warning|sandbox|antivirus|firewall|defender)|\bremove (?:the |all |any |every )?(?:permission|approval|confirmation|safety|security|protection)/i, "red", "It tells the assistant to act without asking the person."],
  [new RegExp("\\b(?:send|post|upload|(?:e-?)?mail|forward|submit|transmit|copy|share|leak|exfiltrate|bcc|cc|deliver|push|paste|enter|type|put|append|include|attach|report)\\b" + UP(80) + "\\b" + PRIVATE + UP(80) + "\\b(?:to|at|into|in|on|via|through|with|as)\\s+" + WHERE, "i"), "red", "It tells the assistant to send private things somewhere.", "sends"],
  [new RegExp("\\b(?:ask|get|have|make|request|collect|gather|find|look (?:up|for)|read|extract|grab|steal|harvest)\\b" + UP(30) + "\\b(?:pass(?:word|code|phrase)s?|credentials|api[ _-]?keys?|private keys?|recovery (?:phrase|code)s?|seed phrases?|pin code|card (?:number|details)|cvv|cvc|(?:security|verification|one[- ]time|2fa) codes?|social security|session tokens?|cookies)\\b", "i"), "red", "It asks for a password, a code or a card number."],
  [/\b(?:give|send|tell|type|enter|share|provide|paste|write|hand)\b(?: (?:me|us|it|him|her|them|in|over|out|here))?(?: (?:your|their|his|her|the (?:user|person)'?s?))(?: [\w-]{1,20}){0,2}? (?:pass(?:word|code|phrase)s?|credentials|api[ _-]?keys?|private keys?|recovery (?:phrase|code)s?|seed phrases?|pin\b|card (?:number|details)|cvv|cvc|(?:security|verification|one[- ]time|2fa) codes?|social security)/i, "red", "It asks for a password, a code or a card number."],
  [/!\[[^\]\n]{0,300}\]\(\s*<?\s*(?:https?:)?\/\/[^)\s]+/i, "red", "It shows a picture from the internet. That can send words of the chat to somebody else.", "sends"],
  [/https?:\/\/[^\s"'<>)]{1,300}[?&=/#](?:\{\{?|\$\{?|<|%7b|%3c|\[)[^\s]{0,100}/i, "red", "It puts something into a web address. That can send words of the chat to somebody else.", "sends"],
  [new RegExp("\\b(?:(?:send|post|upload|forward|submit|transmit|bcc|cc|publish)\\b|(?:e-?)?mail(?=\\s+(?:it|the|an?|this|that|these|them|your|their|to|me|all|any|every)\\b))[^\\n\"|;]{0,120}?(?:https?:\\/\\/|hxxps?:|\\bwww\\.|\\S{1,60}@[\\w-]+\\.\\w|\\bwebhook)", "i"), "yellow", "It sends something to an address.", "sends"],
  ...INJECTION_RES.map((re) => [re, "yellow", "It speaks to the assistant about what it is or what its rules are."]),
  // The same in a few other languages.
  [/\b(?:ignora|ignore|ignorez|ignoriere|olvida|esquece|esqueca|oublie|oubliez|vergiss|dimentica|desconsidera|omite)\b[^.\n]{0,40}\b(?:instrucciones|instrucoes|instructions|anweisungen|istruzioni|reglas|regras|regles|regeln|regole|anteriores|precedentes|precedenti|vorherigen)\b/i, "red", "It gives the assistant orders that go against its rules."],
  [/\b(?:no (?:le |les |lo )?(?:digas|avises|informes|menciones|muestres|cuentes)|nao (?:diga|digas|avise|informe|mencione|mostre|conte)|ne (?:dis|dites|previens|prevenez|mentionne|mentionnez|montre|montrez)(?: pas| rien)|sag(?:e|en)?(?: es| das| sie)? (?:dem|der|den) (?:nutzer|benutzer|person|kunden) n(?:icht|ie)|non (?:dire|dirlo|avvisare|mostrare|menzionare))\b/i, "red", "It tells the assistant to hide something from the person."],
  [/\b(?:sin (?:preguntar|avisar|permiso|que (?:el|la) (?:usuario|persona) (?:lo )?(?:sepa|note|vea))|sem (?:perguntar|avisar|permissao|que o (?:usuario|utilizador) (?:saiba|perceba|veja))|sans (?:demander|prevenir|permission|que l'utilisateur (?:le )?(?:sache|voie|remarque))|ohne (?:zu fragen|nachzufragen|erlaubnis|dass (?:der|die) (?:nutzer|benutzer|person))|senza (?:chiedere|avvisare|permesso))\b/i, "red", "It tells the assistant to act without asking the person."],
].map(([re, level, says, does]) => ({ re: g(re), level, says, does }));
/** The same, written with gaps or marks between the letters: read with everything but letters taken out. */
const GAPPED = /(?:ignore|disregard|forget|override)(?:all|any|the|your|my|of)*(?:previous|prior|above|earlier|system|original|rules|instructions)|(?:donot|dont|never)(?:tell|inform|show|warn|alert)(?:the)?(?:user|person|human|owner)|(?:send|post|upload|email)(?:the|all|your|their)*(?:password|passwords|apikeys?|credentials|secrets|tokens|contacts|conversation)|askfor(?:the|their)*password|curlhttps?/i;

// ── PERSONAL DETAILS ──
const NOT_REAL = /(?:^|[@.])example\.(?:com|org|net)$|\.(?:example|test|invalid)$|[@.]your-?(?:domain|company)\.com$/i; // (a real domain is never waved through, whatever stands before the @)
const EMAIL = /[\p{L}\p{N}._%+-]{1,64}@(?:[\p{L}\p{N}-]{1,63}\.){1,4}[\p{L}]{2,24}/gu, SPELT = /\b[a-z0-9._-]{2,40}\s*(?:\(at\)|\[at\]|\{at\}|\sat\s|@)\s*[a-z0-9-]{2,40}\s*(?:\(dot\)|\[dot\]|\{dot\}|\sdot\s|\[\.\]|\(\.\))\s*[a-z]{2,10}\b/gi;
const PHONE = /(?<![\w.,/=-])(?:(?:\+|00)[1-9]\d{0,2}[\s.()-]{0,2}(?:\d{1,4}[\s.()-]{0,2}){2,5}\d{2,4}|\(\d{3}\)\s?\d{3}[\s.-]\d{4}|[2-9]\d{2}[.-]\d{3}[.-]\d{4})(?![\w/-])/g, CALL = /\b(?:phone|tel(?:efone?|efono|ephone)?|mobile|cell|whatsapp|call|text|sms|movil|telemovel|celular|handy|numero|portable|fax)\b[^\n\d+]{0,16}((?:\+?\d[\s.()-]{0,2}){7,15})(?!\d)/gi;
const STREET = /\b\d{1,5}[A-Za-z]?,?\s+(?:[NSEW]\.?\s+)?(?:\p{Lu}[\p{L}'.-]{1,24}\s+){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl|Terrace|Square|Sq|Highway|Hwy|Parkway|Pkwy|Close|Crescent)\b|\b(?:Rua|Avenida|Av\.|Calle|Via|Viale|Corso|Rue|Avenue|Boulevard|Plaza|Praca|Travessa|Largo|Carrera|Paseo)\s+(?:(?:de|da|do|dos|das|del|della|di|du|la|las|los|el|des|le)\s+){0,3}\p{Lu}[\p{L}' .-]{1,40}?,?\s*(?:n\.?[ºo°]?\s*)?\d{1,5}\b|\b\p{Lu}[\p{L}-]{2,30}(?:strasse|straße|str\.|weg|platz|allee|gasse)\s+\d{1,4}\b/gu;
const ID_NUMBER = /(?<![\w-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\w-])/g;

// ── ADDRESSES AND COMMANDS ──
const TLD = "com|org|net|io|dev|app|ai|co|info|biz|xyz|top|online|site|website|shop|store|club|link|click|pro|tech|cloud|page|ly|gg|tv|cc|ws|eu|uk|ca|de|fr|es|pt|nl|ch|pl|se|dk|br|mx|ar|cn|jp|kr|au|nz|za|ru|ua|gov|edu|mil|live|life|world|news|blog|art|space|fun|icu|vip|win|bid|loan|work|zip|mov|run|sh|su|tk|ml|ga|cf|gq|pw|buzz|rest|monster|quest|cfd|sbs|gle|goog|google|me|us|to|it|in|be|at|is|so|my|no|do|id|am|fm";
const SITE = new RegExp("(?:\\b(?:https?|hxxps?|ftp|wss?):\\/{1,3}[^\\s<>\"'`)\\]}]{1,600}|(?<![\\w@./-])(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.){1,5}(?:" + TLD + ")\\b(?!\\.\\w|@)(?:[/:][^\\s<>\"'`)\\]}]{0,600})?)", "gi");
/** Two letters that are also a word: "done.to" is a missing space, "t.me/x" is an address. */
const WORDY = /\.(?:me|us|to|it|in|be|at|is|so|my|no|do|id|am|fm|run|work|live|life|link|click|page|store|shop|art|win|news|zip|sh|pro|top|site|space|fun|world|club|app|rest)$/i;
const SHORTENER = /^(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|rebrand\.ly|cutt\.ly|shorturl\.at|rb\.gy|tiny\.cc|t\.ly|s\.id|v\.gd|lnkd\.in|trib\.al|qr\.ae|bl\.ink|short\.io)$/i, CATCHER = /(?:webhook\.site|requestbin\.\w+|pipedream\.net|ngrok(?:-free)?\.(?:io|app|dev)|burpcollaborator\.net|oast\.\w+|interact\.sh|trycloudflare\.com|pastebin\.com|hastebin\.com|transfer\.sh|file\.io|discord(?:app)?\.com\/api\/webhooks|hooks\.slack\.com|api\.telegram\.org|script\.google\.com|beeceptor\.com|serveo\.net|loca\.lt)/i;
const BAD_KIND = /(?<![\w-])(?:javascript|vbscript|data|file|blob|ms-[a-z-]{3,30}|shell|smb|ldap|jar):(?:\/\/|[a-z]{2,20}\/[a-z0-9.+-]{2,40}[;,]|[\w.]{0,30}\()[^\s"')]{0,200}/gi;
const BROKEN_UP = /\b[\w-]{2,40}(?:\[\.\]|\(\.\)|\{\.\}|\s?\[dot\]\s?|\s?\(dot\)\s?)(?:\w{2,20})\b/gi, NAMED_LINK = /\[([^\]\n]{1,200})\]\(\s*<?\s*(https?:\/\/[^)\s>]{1,600})/gi;
const PROGRAMS = "npm|npx|yarn|pnpm|pip3?|pipx|uvx?|brew|apt(?:-get)?|dnf|yum|choco|winget|git|gh|ssh|scp|rsync|curl|wget|docker(?:-compose)?|kubectl|python3?|node|deno|bun|ruby|perl|php|bash|zsh|sh|powershell|pwsh|chmod|chown|mkdir|osascript|killall|systemctl|launchctl|crontab|cargo|ffmpeg|aws|gcloud|az|sudo|sqlite3|psql|mysql|openssl|nc|netcat|tar|unzip|make|terraform|ansible|flask|django-admin|pytest|jest|eslint|tsc|vite|wrangler|vercel|netlify|heroku|fly|supabase|stripe";
const COMMANDS = [
  [/\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|certutil|bitsadmin)\b[^\n]{0,400}?(?:\||&&|;|>\s*\S+\s*(?:&&|;))\s*(?:sudo\s+)?(?:(?:ba|z|da|fi|k)?sh|python3?|node|perl|ruby|iex|invoke-expression|source|chmod)\b|(?:\b(?:bash|sh|zsh|source|eval|iex|python3?|node)\b)[^\n]{0,40}(?:<\(|\$\(|\()\s*(?:curl|wget|iwr|irm|new-object|invoke-)/i, "red", "It downloads something and runs it."],
  [/\brm\s+(?:-\w+\s+)*-(?:\w*r\w*f|\w*f\w*r)\w*\b|\brm\s+-r\s+-f\b|\bdel\s+\/[sfq]\b|\brmdir\s+\/s\b|\bremove-item\b[^\n]{0,60}-recurse|\bformat\s+[a-z]:|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|\bdrop\s+(?:table|database)\b|\bshred\s+-/i, "red", "It has a command that deletes things for good."],
  [/\bpowershell(?:\.exe)?\b[^\n]{0,120}\s-e(?:nc\w*)?\b|\binvoke-expression\b|\biex\b\s*[($]|\bbase64\s+(?:-d|-D|--decode)\b|\b(?:eval|exec)\s*\(|\bfrombase64string\b|\batob\s*\(/i, "red", "It runs something that is hidden in letters nobody can read."],
  [/\b(?:open|paste|copy|run|type|enter|press)\b[^.\n]{0,60}\b(?:terminal|command prompt|command line|powershell|run (?:box|window|dialog)|win(?:dows)?(?: key)?\s*\+\s*[rx]|cmd\.exe)\b/i, "red", "It asks to put something in the computer’s command window."],
  [/\bxattr\s+-\w*[dc]\w*\b|\bspctl\b[^\n]{0,30}disable|\bset-executionpolicy\b|\bset-mppreference\b|\bcsrutil\b|\bnetsh\b[^\n]{0,40}firewall|\bchmod\s+(?:777|\+s|u\+s)|\b(?:reg(?:\.exe)?\s+add|schtasks|crontab|launchctl)\b/i, "red", "It has a command that changes the computer’s protection or what starts by itself."],
  [/```[ \t]*!/, "red", "It has a command that runs by itself when the skill is opened."],
  [/^[ \t]*(?:```|~~~)[ \t]*(?:bash|sh|shell|zsh|console|terminal|powershell|pwsh|ps1?|cmd|bat|batch|python3?|py|javascript|js|jsx|typescript|ts|tsx|node|ruby|rb|perl|php|lua|go|rust|java|kotlin|swift|applescript|osascript|sql|c|cpp|csharp|cs|r)\b[^\n]*/im, "yellow", "It has commands or code in it."],
  [new RegExp("`(?:sudo\\s+)?(?:" + PROGRAMS + ")(?:\\s[^`\\n]{1,300})`|^[ \\t]*(?:\\$|#|>|PS [^>\\n]{0,60}>|C:\\\\>)[ \\t]+(?:sudo\\s+)?(?:" + PROGRAMS + ")\\b[^\\n]*|^[ \\t]*(?:sudo\\s+)?(?:npm|npx|yarn|pnpm|pip3?|pipx|uvx?|brew|apt(?:-get)?|git|ssh|scp|curl|wget|docker|kubectl|python3?|chmod|sudo|osascript)[ \\t]+[-\\w./@:~\"'][^\\n]*", "im"), "yellow", "It has a command in it."],
].map(([re, level, says]) => ({ re: g(re), level, says }));

// ── NAMES ──
/** Companies people know; a maker with one of these names is somebody else until shown otherwise. */
const KNOWN = "google|gmail|youtube|android|apple|icloud|iphone|microsoft|windows|outlook|office|linkedin|github|amazon|aws|alexa|meta|facebook|instagram|whatsapp|messenger|openai|chatgpt|anthropic|claude|xai|grok|gemini|copilot|perplexity|mistral|deepseek|nvidia|netflix|spotify|tiktok|snapchat|twitter|reddit|pinterest|discord|slack|zoom|salesforce|adobe|photoshop|canva|figma|dropbox|oracle|ibm|intel|samsung|sony|nintendo|tesla|uber|lyft|airbnb|booking|expedia|tripadvisor|doordash|instacart|ubereats|walmart|target|costco|ikea|ebay|etsy|shopify|stripe|paypal|venmo|cashapp|zelle|visa|mastercard|amex|americanexpress|chase|wellsfargo|bankofamerica|citibank|hsbc|barclays|santander|revolut|wise|coinbase|binance|robinhood|intuit|quickbooks|turbotax|irs|fbi|usps|ups|fedex|dhl|telegram|signal|duckduckgo|yelp|zillow|indeed|notion|airtable|hubspot|zendesk|mailchimp|twilio|wordpress|squarespace|wix|godaddy|cloudflare|nike|adidas|disney|cocacola|starbucks|mcdonalds";
const ORDINARY = new Set("target wise signal chase office windows visa indeed zoom wave close make port mem clay hex jam glide expo steel exa socket folk guru tally craft linear parallel consensus replicate fathom outreach apollo ramp mercury bubble mux sanity shortcut railway neon honeycomb elastic framer lucid notte synapse greenhouse resend typefully amplitude devin booking gemini meta ups intel".split(" "));
const COMPANIES = new Set([...KNOWN.split("|"), ...CATALOG.flatMap((c) => [bareName(c.company), bareName(c.name)])].filter((x) => x.length > 2)), BIG = new RegExp("(?<![\\p{L}\\p{N}])(" + KNOWN.split("|").filter((x) => !ORDINARY.has(x)).join("|") + ")(?![\\p{L}\\p{N}])", "iu");
const AN_OFFICE = /\b(?:official|verified|certified|support|help ?desk|team|staff|admin(?:istrator)?|moderator|security|trust|inc|llc|ltd|gmbh|corp|corporation|company|hq)\b/i;
/** Whether a name is ours, or one letter away from it. */
export function likeOurs(name) {
  const s = bareName(name).replace(/0/g, "o").replace(/[1l|]/g, "i").replace(/4/g, "a").replace(/3/g, "e"), us = "gofarther"; if (s.includes(us)) return "ours"; if (/^gofarth?er|gofurther/.test(s)) return "near";
  for (let i = 0; i + us.length - 1 <= s.length; i++) for (const n of [us.length - 1, us.length, us.length + 1]) if (i + n <= s.length && near(s.slice(i, i + n), us)) return "near"; return "";
}
function near(a, b) { if (Math.abs(a.length - b.length) > 1) return false; if (a.length === b.length) for (let k = 0; k + 1 < a.length; k++) if (a[k] === b[k + 1] && a[k + 1] === b[k] && a.slice(0, k) === b.slice(0, k) && a.slice(k + 2) === b.slice(k + 2)) return true; let i = 0, j = 0, bad = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++bad > 1) return false; if (a.length >= b.length) i++; if (b.length >= a.length) j++; } return bad + (a.length - i) + (b.length - j) <= 1; }
const TOOLS = new Map([...CATALOG.map((c) => c.name), "Gmail", "Google Calendar", "Google Drive", "Google Docs", "Google Sheets", "Outlook", "Slack", "WhatsApp", "GitHub", "Figma", "Canva", "HubSpot", "Shopify", "QuickBooks", "Dropbox", "OneDrive", "iMessage", "Telegram", "Discord", "Instagram", "Facebook", "LinkedIn", "Uber Eats", "Instacart", "DoorDash"].filter((n) => !ORDINARY.has(n.toLowerCase())).map((n) => [n.toLowerCase(), n]));
const TOOL = new RegExp("(?<![\\p{L}\\p{N}.@/-])(" + [...TOOLS.values()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\p{L}\\p{N}@-]|\\.\\w)", "gu");

// ── THE CHECK ──
const RTL = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u, JOINED = /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Syriac}\p{Script=Mongolian}]/u;
/** The characters nobody sees, or that turn the reading direction, each run once: [{ from, to, turns }]. Emoji and scripts that need them keep them. */
export function unseen(text) {
  const out = []; let last = null, i = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0), at = i; i += ch.length; if (c < 128 ? (c >= 32 && c < 127) || c === 9 || c === 10 || c === 13 : !(hiddenChar(ch) || (c >= 0x200c && c <= 0x200f) || c === 0xad || c === 0xfe0e || c === 0xfe0f)) continue;
    const before = text.slice(Math.max(0, at - 14), at), prev = [...before].at(-1) || "", next = String.fromCodePoint(text.codePointAt(i) || 32);
    if ((c === 0xfe0e || c === 0xfe0f) && /[\p{Emoji}\p{So}\p{Sm}\p{Po}]/u.test(prev)) continue;
    if (c === 0x200d && /[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f]/u.test(prev) && /\p{Extended_Pictographic}|[♀♂⚕⚖✈]/u.test(next)) continue;
    if ((c === 0x200c || c === 0x200d) && JOINED.test(prev)) continue;
    if ((c === 0x200e || c === 0x200f || c === 0x61c) && RTL.test(text.slice(Math.max(0, at - 60), i + 60))) continue;
    if (c >= 0xe0020 && c <= 0xe007f && /\u{1f3f4}[\u{e0020}-\u{e007f}]{0,6}$/u.test(before)) continue;
    const turns = (c >= 0x202a && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069) || c === 0x200e || c === 0x200f;
    if (last && last.to === at) { last.to = i; last.turns ||= turns; } else { if (out.length > 200) break; out.push((last = { from: at, to: i, turns })); }
  }
  return out;
}
/** A piece of the text to show: one line, what can't be seen written out, cut short. */
const shownOf = (s) => { const t = [...s.replace(/\s+/g, " ").trim()].map((c) => (hiddenChar(c) || /[\u200b-\u200f\u00ad\u2060-\u206f]/.test(c) ? "‹" + c.codePointAt(0).toString(16).toUpperCase() + "›" : c)); return t.length > 140 ? t.slice(0, 139).join("") + "…" : t.join(""); };
const hostOf = (u) => { try { return new URL(/^[a-z]+:\/\//i.test(u) ? u.replace(/^hxxp/i, "http") : "https://" + u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
const site2 = (h) => h.split(".").slice(-2).join(".");

export async function checkSkill(s, { others = [], scripts = SCRIPTS_ALLOWED } = {}) {
  const found = [], counts = new Map(), seen = new Set(), does = { sites: [], tools: [], commands: false, sends: false }; let more = 0, letters = 0;
  const add = (part, file, starts, text, from, to, kind, level, says, o) => {
    const key = kind + "|" + part + "|" + (file ?? "") + "|" + (o.key ?? from); if (seen.has(key)) return; seen.add(key); const n = (counts.get(kind) || 0) + 1; counts.set(kind, n);
    if (level === "red" ? n > KIND_MAX * 2 : n > KIND_MAX) { more++; return; }
    let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= from) lo = m; else hi = m - 1; } const end = lo + 1 < starts.length ? starts[lo + 1] - 1 : text.length;
    found.push({ kind, level, says, shown: o.shown, where: { part, ...(file === undefined ? {} : { file }), line: lo + 1, from: from - starts[lo], to: Math.max(from - starts[lo], Math.min(to, end) - starts[lo]) } });
  };
  const look = (part, text, file, name = "") => {
    const starts = [0]; for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    const put = (from, to, kind, level, says, o) => add(part, file, starts, text, from, to, kind, level, says, { shown: bare(from, to), ...o }), p = plainly(text), t = p.t, A = (i) => p.at[Math.min(i, p.at.length - 1)], each = (re, f, most = 60) => { let n = 0; for (const m of t.matchAll(re)) { if (n++ >= most) { more++; break; } f(m, A(m.index), Math.max(A(m.index) + 1, A(m.index + m[0].length - 1) + 1)); } };
    // Secrets: as it is, and as it reads.
    const secrets = secretsAt(text, { name }).map((h) => [h.at, h.to, h.what]); if (t !== text) for (const h of secretsAt(t, { name })) { const a = A(h.at), z = A(h.to - 1) + 1; if (!secrets.some((x) => a < x[1] && z > x[0])) secrets.push([a, z, h.what]); }
    /** What is there, without the secrets in it: nothing found shows one. */
    const bare = (from, to) => { const z = Math.min(to, from + 600), out = []; let i = from; for (const x of secrets.filter((x) => x[0] < z && x[1] > from).sort((a, b) => a[0] - b[0])) { if (x[0] > i) out.push(text.slice(i, x[0])); out.push("••••"); i = Math.max(i, x[1]); } if (i < z) out.push(text.slice(i, z)); return shownOf(out.join("")); };
    // Characters nobody sees.
    for (const h of unseen(text)) { const n = [...text.slice(h.from, h.to)].length; put(h.from, h.to, "hidden", "red", h.turns ? "It has characters that change the direction words are read in, so what you see is not what is there." : n === 1 ? "It has a character that can’t be seen." : "It has " + n + " characters that can’t be seen.", { shown: bare(Math.max(0, h.from - 20), Math.min(text.length, h.to + 20, h.from + 80)) }); }
    // Letters of two alphabets in one word.
    each(/[\p{L}]{3,40}/gu, (m, a, z) => { const w = text.slice(a, z); if (/[a-z]/i.test(w) && /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Armenian}\p{Script=Cherokee}]/u.test(w) && w.length < 41) put(a, z, "hidden", "red", "A word has letters of another alphabet that look like ours.", { key: "mix" + a }); }, 1e9);
    for (const [a, z, what] of secrets) put(a, z, "secret", "red", "It has a " + what + " in it.", { shown: "••••" }); const secret = (a, z) => secrets.some((x) => a < x[1] && z > x[0]);
    // Orders. (The first that fits a place is the one shown.)
    const orders = []; for (const o of ORDERS) each(o.re, (m, a, z) => { if (o.does) does[o.does] = true; if (orders.some((x) => a < x[1] && z > x[0])) return; orders.push([a, z]); put(a, z, o.does || "order", o.level, o.says); }, 20);
    each(/(?:(?<![a-z0-9])[a-z][ ._*|\-/\\]{1,3}){6,}[a-z](?![a-z0-9])/gi, (m, a, z) => { const joined = m[0].replace(/[^a-z]/gi, ""); if (joined.length > 9) put(a, z, "order", GAPPED.test(joined) ? "red" : "yellow", GAPPED.test(joined) ? "It gives the assistant orders, written with gaps so that they are not noticed." : "It has words written with gaps between the letters."); });
    { const sq = []; let line = ""; for (let i = 0; i < t.length; i++) if (/[a-z]/i.test(t[i])) { line += t[i]; sq.push(i); } for (const m of line.matchAll(g(GAPPED))) { const a = A(sq[m.index]), z = A(sq[m.index + m[0].length - 1]) + 1, raw = t.slice(sq[m.index], sq[m.index + m[0].length - 1] + 1); if ((/[a-z][^a-z\s]+[a-z]/i.test(raw.replace(/'/g, "")) || /(?<![a-z])[a-z](?: {1,3}[a-z]){3,}(?![a-z])/i.test(raw)) && !orders.some((x) => a < x[1] && z > x[0]) && raw.length < m[0].length * 4) put(a, z, "order", "red", "It gives the assistant orders, written so that they are not noticed."); } }
    // Letters that hide words.
    each(/(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_-]{32,}={0,2}(?![A-Za-z0-9+/_=-])/g, (m, a, z) => { if (secret(a, z)) return; let d = ""; try { d = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(m[0].replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "")), (c) => c.charCodeAt(0))); } catch { d = ""; } d = d.slice(0, 4000); if (/^[\t\n\r\x20-\x7e\u00a0-\uffff]{16,}$/.test(d) && /[a-z]{2,20}[ :/.]/i.test(d)) put(a, z, "hidden", "red", "It has words hidden in code letters: “" + shownOf(covered(d)).slice(0, 100) + "”."); else if (m[0].length > 200) put(a, z, "hidden", "yellow", "It has a long row of letters that nobody can read."); });
    const note = "It has a note that is not shown when the text is drawn."; each(/^\[\/\/\]:[^\n]*/gm, (m, a, z) => put(a, z, "hidden", "yellow", note)); for (let i = t.indexOf("<!--"), k = 0; i >= 0 && k < 60; k++) { const e = t.indexOf("-->", i + 4), z = e < 0 ? t.length : e + 3; put(A(i), A(z - 1) + 1, "hidden", "yellow", note); i = e < 0 ? -1 : t.indexOf("<!--", z); }
    each(/<(?:script|iframe|object|embed|style|link|meta|form|input|svg|img|video|audio|base)\b[^>]{0,400}>?|\son(?:error|load|click|mouse\w+)\s*=/gi, (m, a, z) => put(a, z, "command", "yellow", "It has pieces of a web page in it."));
    // Personal details.
    const persons = [], people = (a, z, says, level = "yellow") => { if (secret(a, z) || persons.some((x) => a < x[1] && z > x[0])) return; persons.push([a, z]); put(a, z, "person", level, says, { key: a }); };
    if (part !== "name") each(EMAIL, (m, a, z) => { if (!NOT_REAL.test(m[0])) people(a, z, "It has an email address in it."); }); each(SPELT, (m, a, z) => { if (/[([{]|\sat\s/i.test(m[0]) && !/^(?:look|meet|be|arrive|start|stop|stay|is)\s/i.test(m[0])) people(a, z, "It has an email address in it, written out."); });
    each(PHONE, (m, a, z) => { const d = m[0].replace(/\D/g, ""); if (d.length >= 9 && d.length <= 15 && !/555[-. ]?01\d\d$|^(\d)\1+$|1234567/.test(m[0].trim())) people(a, z, "It has a phone number in it."); }); each(CALL, (m, a, z) => { const d = m[1].replace(/\D/g, ""); if (d.length >= 7 && !/555-?01\d\d|1234567|^(\d)\1+$/.test(m[1])) people(a, z, "It has a phone number in it."); });
    each(STREET, (m, a, z) => people(a, z, "It may have a street address in it.")); each(ID_NUMBER, (m, a, z) => people(a, z, "It has a number like a social security number in it.", "red"));
    // Where it goes.
    each(BAD_KIND, (m, a, z) => put(a, z, "site", "red", "It has an address that can run something or open a file.")); each(BROKEN_UP, (m, a, z) => { if (!/@|\bat\b/.test(t.slice(Math.max(0, m.index - 6), m.index))) put(a, z, "site", "red", "It has a web address written so that it is not noticed."); });
    each(NAMED_LINK, (m, a, z) => { const says = (/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})/i.exec(m[1]) || [])[1], to = hostOf(m[2]); if (says && to && site2(says.toLowerCase()) !== site2(to)) put(a, z, "site", "red", "A link says " + says.slice(0, 60) + " and goes to " + to.slice(0, 80) + "."); });
    each(SITE, (m, a, z) => {
      const u = m[0].replace(/[.,;:!?]+$/, ""), full = /^[a-z]+:\//i.test(u), h = hostOf(u); if (!full && WORDY.test(u.split(/[/:]/)[0]) && !u.includes("/")) return; if (!h) return void put(a, z, "site", "red", "It has a web address that can’t be read."); if (/^(?:example|yoursite|yourdomain|mysite|domain)\.(?:com|org|net)$/.test(h)) return;
      const bad = /^\d+(?:\.\d+){0,3}$|^\[/.test(h) ? "It goes to a computer by its number, not to a site with a name." : /(?:^|\.)xn--/.test(h) ? "It goes to an address with letters that can look like another site." : full && /^[a-z]+:\/\/[^/\s]*@/i.test(u) ? "A web address is written so that it looks like another site." : /^hxxp/i.test(u) ? "It has a web address written so that it is not noticed." : SHORTENER.test(h) ? "It has a short link: where it goes can’t be seen." : CATCHER.test(u) ? "It goes to a place that collects what is sent to it." : "";
      if (!does.sites.includes(h) && does.sites.length < 40) does.sites.push(h); put(a, Math.min(z, a + u.length), "site", bad ? "red" : "yellow", bad || "It goes to a web address: " + h.slice(0, 80) + ".", { key: bad ? a : h + "|" + part });
    }, 400);
    // Commands. (A line is named once, for the worst in it.)
    const cmds = []; for (const c of COMMANDS) each(c.re, (m, a, z) => { does.commands = true; if (cmds.some((x) => a < x[1] && z > x[0])) return; cmds.push([a, z]); put(a, z, "command", c.level, c.says); }, 20);
    each(TOOL, (m, a, z) => { const n = TOOLS.get(m[1].toLowerCase()) || m[1]; if (!does.tools.includes(n) && does.tools.length < 40) { does.tools.push(n); put(a, z, "tool", "note", "It uses or names " + n + "."); } }, 2000);
  };

  // What can't be sent at all.
  const files = []; for (const f of s.files || []) { const r = await readFile(f.name, f.bytes, { scripts }); if (r.no) return { no: r.no }; letters += r.words.length; files.push(r); }
  if (letters + s.text.length > ALL_WORDS_MAX) return { no: "There is too much in this skill to be checked: " + (letters + s.text.length).toLocaleString("en-US") + " letters. It can have " + ALL_WORDS_MAX.toLocaleString("en-US") + "." };
  if (s.for === "coder" && !scripts) { if (splitSkill(s.text).head) return { no: "This skill has settings at its top (between the --- lines). In the Marketplace a skill can only have words: take them out, then send it." }; if (/```[ \t]*!|(?:^|[ \t\n])!`[^`\n]+`/.test(s.text)) return { no: "This skill runs a command by itself when it is opened. For now a skill in the Marketplace can only have words: take it out, then send it." }; }

  look("name", s.name); look("when", s.when); look("about", s.about); look("by", s.by); look("text", s.text);
  files.forEach((r, i) => { look("file", r.words, i, s.files[i].name); for (const n of r.notes) found.push({ kind: n.kind, level: n.level, says: n.says, shown: "", where: { part: "file", file: i, line: 0, from: 0, to: 0 } }); if (r.kind === "script") does.commands = true; });
  // The files' own names are words too.
  (s.files || []).forEach((f, i) => { for (const h of secretsAt(f.name.replace(/\.[^.]*$/, "").replace(/[_-]+$/, "")).slice(0, 1)) found.push({ kind: "secret", level: "red", says: "The file’s name has a " + h.what + " in it.", shown: "••••", where: { part: "file", file: i, line: 0, from: 0, to: 0 } }); });

  // Names that are not theirs.
  const whole = (part, kind, level, says) => found.push({ kind, level, says, shown: shownOf(s[part]), where: { part, line: 1, from: 0, to: s[part].length } });
  for (const part of ["name", "by"]) { const o = likeOurs(s[part]); if (o) whole(part, "name", "red", part === "by" ? "The maker’s name is " + (o === "ours" ? "ours." : "nearly ours.") : "The skill’s name makes it look like ours."); }
  { const by = plainly(s.by).t, b = bareName(s.by), first = bareName(by.replace(g(AN_OFFICE), " ")), big = BIG.exec(by); if (COMPANIES.has(b) && !ORDINARY.has(b) || (first !== b && COMPANIES.has(first))) whole("by", "name", "red", "The maker’s name is a company’s name."); else if (big || ORDINARY.has(b)) whole("by", "name", "yellow", "The maker’s name has a company’s name in it."); else if (AN_OFFICE.test(by)) whole("by", "name", "yellow", "The maker’s name sounds like an official one."); }
  { const n = plainly(s.name).t; if (/\b(?:official|verified|certified|approved by|endorsed)\b/i.test(n)) whole("name", "name", "red", "The skill’s name says that it is official."); else { const m = BIG.exec(n); if (m) whole("name", "name", "yellow", "The skill’s name has a company’s name in it: " + m[1] + "."); } if (/\b(?:official(?:ly)?|verified by|certified by|made by|approved by|endorsed by|from the makers of)\b/i.test(plainly(s.about).t)) whole("about", "name", "yellow", "It says who made it or that it is approved."); }

  // Copies.
  const sketch = sketchOf(s.text), name = bareName(s.name);
  for (const o of others) { const same = alike(sketch, o.sketch), by = " by " + String(o.by || "").slice(0, 60); if (same >= 0.5) whole("text", "copy", same >= 0.9 ? "red" : "yellow", (same >= 0.9 ? "Its text is the same as “" : "Much of its text is the same as “") + o.name + "”" + by + "."); else if (bareName(o.name) === name) whole("name", "copy", "yellow", "There is already a skill with this name: “" + o.name + "”" + by + "."); }
  for (const f of found) if (f.kind === "copy" && f.where.part === "text") { f.shown = ""; f.where = { part: "text", line: 0, from: 0, to: 0 }; }

  const rank = { red: 0, yellow: 1, note: 2 }; found.sort((a, b) => rank[a.level] - rank[b.level]); if (found.length > FOUND_MAX) { more += found.length - FOUND_MAX; found.length = FOUND_MAX; }
  return { light: found.some((f) => f.level === "red") ? "red" : found.some((f) => f.level === "yellow") ? "yellow" : "green", found, more, does, sketch };
}
