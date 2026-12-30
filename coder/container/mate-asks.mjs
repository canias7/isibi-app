// WHAT A CONNECTOR'S SERVICE ASKS THE PERSON IN THE MIDDLE OF A MATE'S STEP (2026-12-30; MCP elicitation, coder-elicit.mjs). It had a card in
// Coder's chats only: a Mate's was cancelled before anyone saw it, so whatever a service double-checks itself could never be done by a Mate. Its
// card is the same, in the Mate's chat; the card for the step itself and the limits come before it as ever, whatever the service asks too.
// Here: what is never asked for in a chat, how long a card waits, and what the Mate is told of an answer that was not a yes.
import { fieldKind } from "./coder-elicit.mjs";

/** The longest a question waits: a call has 30 minutes in all (src/coder-mcp.mjs CALL_TOTAL_MS), and its answer has to get there. */
export const ASK_WAIT_MS = 29 * 60_000;
/** What a Mate's turn keeps after it, to say what came of it. */
export const ASK_ROOM_MS = 60_000;
/** Until when a question asked now waits. `began`: when its call began; `end`: when the turn's time is up (Infinity where it has none). */
export const askUntil = (began, end) => Math.min(began + ASK_WAIT_MS, end - ASK_ROOM_MS);

// ── WHAT IS NEVER TYPED IN A MATE'S CHAT: a password, a code, a key, a card's or a bank account's details. A form that asks for one is not shown
// (a page of the service's own is the way for those, and a link to one is). By what its box says: its name, its title and its description.
const SECRETS = new RegExp([
  String.raw`\bpass ?(?:word|code|phrase|wd)\b|\bpwd\b|\bpin(?: ?(?:code|number))?\b|\b(?:cvv|cvc|csc)2?\b|\bsecurity (?:code|number)\b`,
  String.raw`\b(?:one[- ]?time|verification|authenticat(?:ion|or)|auth|login|log ?in|sign[- ]?in|sms|2fa|mfa|two[- ]factor|recovery|backup) ?(?:pass)?(?:code|key|phrase)s?\b|\b(?:otp|totp)\b`,
  String.raw`\bapi ?(?:key|secret|token)\b|\b(?:secret|private|access|service|signing|encryption|licen[cs]e) ?key\b|\b(?:access|auth|bearer|refresh|bot|session|personal|api|secret|service)(?: ?access)? ?token\b|\bclient ?secret\b|\bsecret\b|\btoken\b|\bcredentials?\b|\bseed phrase\b|\bmnemonic\b`,
  String.raw`\b(?:credit|debit|payment|bank)? ?card ?(?:number|no|details?|expir\w*)\b|\b(?:credit|debit) ?card\b|\biban\b|\b(?:bank )?account ?number\b|\brouting ?number\b|\bsort ?code\b|\bsocial security\b|\bssn\b`,
  String.raw`contrase(?:ñ|n)a|\bclave\b|c[oó]digo de (?:verificaci[oó]n|seguridad|acceso)|n[uú]mero de (?:la )?tarjeta|mot de passe|code (?:de v[eé]rification|secret|de s[eé]curit[eé])|num[eé]ro de (?:la )?carte|passwor[td]|kennwort|kartennummer|sicherheitscode|best[aä]tigungscode|\bsenha\b|palavra[- ]passe|c[oó]digo de (?:verifica[cç][aã]o|seguran[cç]a)|n[uú]mero do cart[aã]o|parola d'accesso|codice di (?:verifica|sicurezza)|numero (?:di|della) carta|wachtwoord|l[oö]senord|has[lł]o|[sş]ifre`,
  String.raw`парол|код подтверждения|номер карты|密码|密碼|验证码|驗證碼|パスワード|暗証番号|認証コード|비밀번호|인증번호|كلمة (?:المرور|السر)|סיסמ`,
].join("|"), "iu");
// (About one, not one: "Password length", "Token name", "Secret's expiry".)
const ABOUT = /\b(?:pass ?(?:word|code|phrase)|secret|token|key|card|credentials?|pin)(?:'s|’s)? (?:length|name|label|titles?|policy|polic(?:y|ies)|rules?|hint|type|kind|format|lifetime|expiry|expiration|ttl|limit|count|usage|scopes?|colou?r|brand|manager|provider|reset|id|identifier)\b|\b(?:number|max(?:imum)?|min(?:imum)?|amount|count) (?:of )?tokens?\b|\b(?:no|without(?: a)?|not a|never (?:a|your)) (?:pass ?word|secret|token|key)s?\b/giu;
const words = (s) => String(s || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
const asksFor = (s) => SECRETS.test(words(s).replace(ABOUT, " "));
// (The message's own ask, for a box that only says "Value" or "Answer": "Enter your password to go on".)
const TOLD = new RegExp(String.raw`\b(?:enter|type|give|provide|paste|fill in|supply|send|confirm (?:with|using))\b([^.!?\n]{0,80})`, "giu");
/** Whether a form asks for something that is never typed in a Mate's chat. A tick box or a choice holds no secret. */
export function asksSecret(q) {
  if (!q || q.mode === "url") return false;
  const props = Object.entries((q.requestedSchema && q.requestedSchema.properties) || {}).filter(([, s]) => ["string", "number", "integer"].includes(fieldKind(s)) && !["date", "date-time"].includes(s.format));
  if (props.some(([n, s]) => asksFor(n) || asksFor(s.title) || asksFor(s.description))) return true;
  return props.length > 0 && [...String(q.message || "").matchAll(TOLD)].some((m) => asksFor(m[1]));
}

/** The same question, asked again. */
export const askedKey = (q) => [q.server || "", q.mode === "url" ? "url" : "form", String(q.message || "").replace(/\s+/g, " ").trim(), q.mode === "url" ? String(q.url || "") : ""].join("\n").slice(0, 4000);

const quoted = (m) => String(m || "").replace(/\s+/g, " ").trim().slice(0, 300).replace(/[“”]/g, "'");
const HOW = {
  decline: ["asked the owner on a card in this chat", "They pressed Decline: that is their no. If its answer says it was not done, say so, and don't make this call again or do it another way until they ask you to."],
  none: ["asked the owner on a card in this chat", "No answer came while the card could wait, so it was cancelled: they did not say no, and they did not confirm it. Look at its answer, never say it is done if it was not, and don't make this call again in this turn: tell them it waited for their answer, and that they can ask you again."],
  gone: ["asked the owner on a card in this chat", "The app stopped waiting before they answered, so its card closed: they did not say no, and they did not confirm it. Never say it is done if it was not, and don't make this call again in this turn: tell them, and that they can ask you again."],
  secret: ["wanted the owner to type a password, a code, a key or card details", "Those are never typed in this chat, so it was not shown to them and was cancelled: they did not say no. Don't ask them for it here and don't make this call again in this turn: tell them to do this step in the app itself."],
  again: ["asked the owner the same thing again", "They were not shown it a second time, and it was cancelled. Don't make this call again in this turn."],
};
/** What a Mate is told, beside the call's own answer, of a question that did not end in a yes. `how`: decline, none, gone, secret or again. */
export const askedNote = (app, how, message) => { const [did, then] = HOW[how] || HOW.none, m = quoted(message); return "(Note from Mate's app: while it ran, " + (app || "the app") + " " + did + (m ? ", in its own words: “" + m + "”" : "") + ". " + then + ")"; };
/** The same call made again in that turn: what it is told in its place. */
export const askedAgain = (how) => "not done: " + ({ decline: "the owner declined what the app asked them about this", none: "the app asked the owner about this and no answer came in time", gone: "the app asked the owner about this and stopped waiting before they answered", secret: "the app wants the owner to type a password, a code, a key or card details for this, which is never done in this chat" }[how] || "the app asked the owner about this already") + ", and this turn doesn't ask twice. Tell them what was not done, and stop or go on without it.";
/** And what the chat shows for it. */
export const askedShown = (how) => "Not run: " + ({ decline: "you declined what the app asked.", secret: "the app wants something that is never typed in this chat." }[how] || "the app’s question got no answer.");
