// WHAT A FILE HOLDS BEFORE IT LEAVES (2026-12-27): passwords, secret keys, card numbers and bank account numbers are looked for in a file Mate is
// about to give to a site, a connected service, a page it publishes, or a request with a saved key. Found: the person is asked, whatever the
// Permissions page says, on a card that says which file, where it goes and where in it they are, never what they are. No AI looks at it,
// and nothing of it goes anywhere for this. A file for the person alone, in their own chat, is not looked at.
//
// WHAT IS READ: text of any kind (CSV, Markdown, JSON, .env, code), Word, Excel and PowerPoint files, OpenDocument, a PDF's text, and such files
// in a zip, up to the limits below. A picture is not read. A copy without them (`clean`) is made of plain text only; the file itself stays as it is.
import { createHash, randomBytes } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hiddenChar } from "./coder-secretscan.mjs";
import { PASS, KEY, CARD, BANK, CODE, COLUMN, fake, secretsAt, covered } from "./mate-secrets.mjs";
export { secretsAt, covered };
import { pdfPages } from "./coder-pdf.mjs";

/** The most text looked at in one file, the most files in a zip, and how deep a zip in a zip is opened. */
export const LEAVE_LIMITS = Object.freeze({ text: 5_000_000, files: 200, unpacked: 30_000_000, deep: 2, pages: 60 });
export const GONE_MARK = "[removed]";
// ── IN A FILE ──
/** A zip's files: [{ name, data() }], or null when it is no zip that can be read. */
function zipOf(b, left) {
  let e = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) return null;
  const out = []; let p = b.readUInt32LE(e + 16);
  for (let k = 0, n = b.readUInt16LE(e + 10); k < n; k++) {
    if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
    const flag = b.readUInt16LE(p + 8), method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), off = b.readUInt32LE(p + 42), name = b.subarray(p + 46, p + 46 + nl).toString("utf8");
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    if (!name.endsWith("/")) out.push({ name, data: () => {
      if (flag & 1 || off + 30 > b.length || left.bytes <= 0) return null;
      const from = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), raw = b.subarray(from, from + size);
      try { const d = method === 0 ? raw : method === 8 ? inflateRawSync(raw, { maxOutputLength: Math.max(1, left.bytes) }) : null; if (d) left.bytes -= d.length; return d; } catch { return null; }
    } });
  }
  return out;
}
const plainXml = (x) => x.replace(/<[^>]+>/g, "").replace(/&#x([0-9a-f]{1,6});|&#(\d{1,7});/gi, (_, h, d) => { try { return String.fromCodePoint(h ? parseInt(h, 16) : Number(d)); } catch { return " "; } }).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const colOf = (r) => { let n = 0; for (const c of String(r).toUpperCase().match(/^[A-Z]+/)?.[0] || "") n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
/** An Office file's text in parts: [{ where, text }], a line for each paragraph or row. `where(line)` says where a line is. */
function officeOf(files) {
  const get = (n) => { const f = files.find((x) => x.name === n), d = f && f.data(); return d ? d.toString("utf8") : ""; };
  if (files.some((f) => f.name === "xl/workbook.xml")) {
    const strings = [...get("xl/sharedStrings.xml").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => plainXml((m[1] || "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "")));
    const rels = Object.fromEntries([...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [(/\bId="([^"]*)"/.exec(m[0]) || [])[1], (/\bTarget="([^"]*)"/.exec(m[0]) || [])[1] || ""]));
    return [...get("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m) => {
      const name = plainXml((/\bname="([^"]*)"/.exec(m[0]) || [])[1] || "Sheet"), to = rels[(/\br:id="([^"]*)"/.exec(m[0]) || [])[1]] || "", rows = [], nums = [];
      for (const r of get(to.startsWith("/") ? to.slice(1) : "xl/" + to).matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
        const l = []; for (const c of r[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const ref = (/\br="([A-Z]+)\d+"/.exec(c[1]) || [])[1], v = (/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(c[2] || "") || [])[1]; l[ref ? Math.min(colOf(ref), 500) : l.length] = /\bt="s"/.test(c[1]) ? strings[Number(v)] || "" : /<is\b/.test(c[2] || "") ? plainXml(c[2]) : plainXml(v || ""); }
        rows.push(Array.from(l, (x) => String(x ?? "").replace(/[\t\r\n]+/g, " ")).join("\t")); nums.push(Number((/\br="(\d+)"/.exec(r[1]) || [])[1]) || rows.length);
      }
      return { text: rows.join("\n"), name: "x.tsv", pairs: true, where: (n) => "sheet “" + name.slice(0, 40) + "”, row " + (nums[n - 1] || n) };
    });
  }
  const paras = (x, end) => x.replace(new RegExp("</(?:" + end + ")>", "g"), "\n").replace(/<(?:w:tab|text:tab)\b[^>]*>/g, "\t").replace(/<(?:w:br|a:br|text:line-break)\b[^>]*>/g, " ");
  const slides = files.filter((f) => /^ppt\/(?:slides|notesSlides)\/\w+?\d+\.xml$/.test(f.name));
  if (slides.length) return slides.map((f) => { const n = (/(\d+)\.xml$/.exec(f.name) || [])[1]; return { text: plainXml(paras(String(f.data() || ""), "a:p")), where: () => (/notes/.test(f.name) ? "the notes of slide " : "slide ") + n }; });
  if (files.some((f) => f.name === "word/document.xml")) return files.filter((f) => /^word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(f.name)).map((f) => ({ text: plainXml(paras(String(f.data() || ""), "w:p")), where: (n) => (f.name === "word/document.xml" ? "paragraph " + n : "its " + (/word\/([a-z]+)/.exec(f.name) || [])[1]) }));
  if (files.some((f) => f.name === "content.xml") && files.some((f) => f.name === "mimetype")) return [{ text: plainXml(paras(get("content.xml"), "text:p|text:h|table:table-row")), where: (n) => "paragraph " + n }];
  return null;
}
/** Bytes as text, or null for what is no text. */
function textOf(b) {
  if (b.length > 1 && b[0] === 0xff && b[1] === 0xfe) return { text: b.subarray(2).toString("utf16le"), enc: "utf16le" };
  if (b.length > 1 && b[0] === 0xfe && b[1] === 0xff) return { text: Buffer.from(b.subarray(2, 2 + ((b.length - 2) & ~1))).swap16().toString("utf16le"), enc: "" };
  if (b.subarray(0, 8192).includes(0)) return null;
  const text = b.toString("utf8");
  return { text, enc: Buffer.from(text, "utf8").equals(b) ? "utf8" : "" };
}
/** (A password in the cell beside its name: "Password" | "tulip-42".) */
const beside = (text) => text.split("\n").flatMap((l, i) => { const c = l.split("\t"); return c.some((x, k) => COLUMN.test(x) && c[k + 1] && !COLUMN.test(c[k + 1]) && !fake(c[k + 1]) && c[k + 1].trim().length > 3 && c.filter((y) => y.trim()).length <= 3) ? [{ line: i + 1, what: PASS }] : []; });

/**
 * A FILE'S PASSWORDS AND KEYS: { hits: [{ what, where }], clean (a copy without them, base64; plain text only), hash }. `data`: a Buffer, or base64.
 */
export async function lookInFile({ name = "file", data }, { limits = LEAVE_LIMITS, pdf = pdfPages, onText = null } = {}) {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data || ""), "base64"), left = { bytes: limits.unpacked, files: limits.files };
  const walk = async (nm, b, deep) => {
    if (b.length > 3 && b.readUInt32LE(0) === 0x04034b50) {
      const files = zipOf(b, left); if (!files) return { hits: [] };
      const parts = officeOf(files); if (parts) return { hits: parts.flatMap((p) => { const t = p.text.slice(0, limits.text); if (onText) onText(t); const found = secretsAt(t, { name: p.name || "" }); return [...found, ...(p.pairs ? beside(t).filter((h) => !found.some((f) => f.line === h.line)) : [])].map((h) => ({ what: h.what, where: p.where(h.line) })); }) };
      if (deep >= limits.deep) return { hits: [] };
      const hits = []; for (const f of files) { if (left.files-- <= 0) break; if (/\.(?:png|jpe?g|gif|webp|heic|mp4|mov|mp3|wav|woff2?|ttf|exe|dll|so)$/i.test(f.name)) continue; const d = f.data(); if (d) hits.push(...(await walk(f.name, d, deep + 1)).hits.map((h) => ({ ...h, where: "“" + f.name.split("/").pop().slice(0, 60) + "”, " + h.where }))); }
      return { hits };
    }
    if (b.subarray(0, 1024).includes("%PDF-")) {
      const at = join(tmpdir(), "mate-look-" + randomBytes(6).toString("hex") + ".pdf");
      try { await writeFile(at, b, { mode: 0o600, flag: "wx" }); const r = await pdf({ file: at, first: 1, last: limits.pages, asked: true, free: limits.pages, max: limits.pages, timeoutMs: 30_000 }); const l = r && r.ok && !r.pages && r.total ? await pdf({ file: at, first: 1, last: Math.min(r.total, limits.pages), asked: true, free: limits.pages, max: limits.pages, timeoutMs: 30_000 }) : r; return { hits: ((l && l.pages) || []).flatMap((p) => { if (onText) onText(p.text || ""); return secretsAt(p.text || "").map((h) => ({ what: h.what, where: "page " + p.n })); }) }; }
      catch { return { hits: [] }; } finally { await rm(at, { force: true }).catch(() => {}); }
    }
    const t = textOf(b.length > limits.text ? b.subarray(0, limits.text) : b); if (!t) return { hits: [] };
    if (onText) onText(t.text);
    const found = secretsAt(t.text, { name: nm });
    if (!found.length) return { hits: [] };
    let clean = "";
    if (deep === 0 && t.enc === "utf8" && b.length <= limits.text) { let s = t.text; for (const h of [...found].reverse()) s = s.slice(0, h.at) + GONE_MARK + s.slice(h.to); if (!secretsAt(s, { name: nm }).length) clean = Buffer.from(s, "utf8").toString("base64"); }
    return { hits: found.map((h) => ({ what: h.what, where: "line " + h.line })), clean };
  };
  let r; try { r = await walk(String(name), buf, 0); } catch { r = { hits: [] }; }
  return { hits: r.hits, clean: r.clean || "", hash: createHash("sha256").update(buf).digest("hex").slice(0, 32) };
}

// ── THE CARD ──
const one = (t, n) => { const s = [...String(t == null ? "" : t)].map((c) => (hiddenChar(c) || c === "\n" || c === "\t" ? " " : c)).join("").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const KINDS = [[PASS, "a password", "passwords", "Password"], [KEY, "a secret key", "secret keys", "Secret key"], [CARD, "a card number", "card numbers", "Card number"], [BANK, "a bank account number", "bank account numbers", "Bank account number"], [CODE, "a PIN or security code", "PINs or security codes", "PIN or security code"]];
/** The card: which files, where they go, where in them the passwords are. `files`: [{ name, hits }]; `clean`: a copy without them can go. */
export function leavingCard({ files, to = "", clean = false }) {
  const all = files.flatMap((f) => f.hits), has = KINDS.filter(([k]) => all.some((h) => h.what === k)).map(([k, a, many]) => (all.filter((h) => h.what === k).length > 1 ? many : a)), what = has.length > 2 ? has.slice(0, -1).join(", ") + " and " + has.at(-1) : has.join(" and ");
  const lines = [...(to ? ["It goes to: " + one(to, 120)] : [])];
  for (const f of files.slice(0, 3)) for (const [k, , , label] of KINDS) { const at = [...new Set(f.hits.filter((h) => h.what === k).map((h) => one(h.where, 90)))]; if (at.length && lines.length < 7) lines.push((files.length > 1 ? "“" + one(f.name, 60) + "”: " : "") + label + ": " + at.slice(0, 4).join("; ") + (at.length > 4 ? " and " + (at.length - 4) + " more" : "")); }
  if (clean) lines.push("“Send without it” sends a copy with those parts taken out. Your own file stays as it is.");
  return { kind: "secrets", title: "Send “" + one(files[0].name, 60) + "”" + (files.length > 1 ? " and " + (files.length - 1) + " more" : "") + " with " + what + " in " + (files.length > 1 ? "them" : "it") + "?", lines, yes: "Send all", no: "Cancel", ...(clean ? { clean: "Send without it" } : {}) };
}
export const LEAVE_WHY = "There is something secret in this file, so Mate asks before it leaves.";

// ── A FILE INSIDE A TOOL'S INPUT OR A REQUEST ──
const FILE_KEY = /(?:^|[_\-. ])(?:files?|attachments?|documents?|base64|blob|csv|bytes|upload|file[_-]?(?:data|contents?|text|body|bytes))$|fileContent|fileData|contentBytes/i, BODY_KEY = /^(?:contents?|data|body|text|raw|html|markdown|value)$/i, BESIDE = /^(?:file_?name|name|title|mime_?type|content_?type|path|folder(?:_?id)?|parents?(?:_?ids?)?|extension)$/i;
const B64 = /^(?:data:[\w.+-]*\/?[\w.+-]*(?:;[\w=.-]+)*;base64,)?([A-Za-z0-9+/_-]{40,}={0,2})$/;
/** The files carried in an input itself: [{ name, data, put(input copy, base64) }]: written out, or as base64. */
export function filesInInput(args) {
  const out = []; let n = 0;
  const walk = (v, path, inFile) => {
    if (n++ > 2000 || path.length > 8 || !v || typeof v !== "object") return;
    const named = !Array.isArray(v) && Object.keys(v).some((k) => BESIDE.test(k)), nm = Array.isArray(v) ? "" : ["filename", "file_name", "fileName", "name", "title", "path"].map((k) => v[k]).find((x) => typeof x === "string" && x.trim()) || "";
    for (const [k, x] of Object.entries(v)) {
      const here = [...path, k], key = /^\d+$/.test(k) ? String(path.at(-1) || "") : k;
      if (x && typeof x === "object") { walk(x, here, inFile || FILE_KEY.test(key)); continue; }
      if (typeof x !== "string" || x.length < 8 || !(FILE_KEY.test(key) || (BODY_KEY.test(key) && (named || inFile))) || (x.length < 1000 && /^(?:https?:\/\/\S+|\/?[\w. -]+(?:\/[\w. -]+)+)$/.test(x))) continue;
      const squeezed = x.replace(/\s+/g, ""), b = B64.exec(squeezed), bytes = b ? Buffer.from(b[1].replace(/-/g, "+").replace(/_/g, "/"), "base64") : null, ok = bytes && (textOf(bytes) || {}).enc !== "" ;
      const head = b ? squeezed.slice(0, squeezed.length - b[1].length) : "", put = (copy, data) => { let o = copy; for (const p of here.slice(0, -1)) o = o[p]; o[here.at(-1)] = b && ok ? head + data : Buffer.from(data, "base64").toString("utf8"); return true; };
      out.push({ name: one(nm || "the file", 100), data: b && ok ? bytes : Buffer.from(x, "utf8"), put });
    }
  };
  walk(args, [], false);
  return out;
}
/** A request's body as files: a form's parts, JSON's fields, or the body itself. */
export function filesInBody(type, bytes) {
  const b = Buffer.from(bytes || []), t = String(type || ""), mark = /multipart\/[^;]+;.*boundary="?([^";]+)"?/i.exec(t);
  if (!b.length) return [];
  if (mark) {
    const out = [], cut = Buffer.from("--" + mark[1]); let at = b.indexOf(cut);
    while (at >= 0 && out.length < 50) { const next = b.indexOf(cut, at + cut.length); if (next < 0) break; const part = b.subarray(at + cut.length + 2, next - 2), h = part.indexOf("\r\n\r\n"); if (h > 0) { const head = part.subarray(0, h).toString("utf8"); out.push({ name: (/filename="([^"]*)"/i.exec(head) || /name="([^"]*)"/i.exec(head) || [])[1] || "the request", data: part.subarray(h + 4) }); } at = next; }
    return out;
  }
  if (/json/i.test(t) || b[0] === 0x7b || b[0] === 0x5b) { try { const l = filesInInput({ file: JSON.parse(b.toString("utf8")) }); return [{ name: "the request", data: b }, ...l.filter((f) => f.name !== "the file" || f.data.length > 200)]; } catch { /* as it is */ } }
  if (/x-www-form-urlencoded/i.test(t)) return [{ name: "the request", data: Buffer.from([...new URLSearchParams(b.toString("utf8"))].map(([k, v]) => k + ": " + v).join("\n")) }];
  return [{ name: "the request", data: b }];
}
/** Those of some files with something secret in them: [{ name, hits, clean, hash, … }]. */
export async function looked(files, o) { const out = []; for (const f of files) { const r = await lookInFile(f, o); if (r.hits.length) out.push({ ...f, ...r }); } return out; }

// ── THE PERSON'S OWN DETAILS IN A FILE (2026-12-28) ──
/** A file that is itself about the person, by its name. */
const ABOUT_THEM = /(?:^|[^\p{L}])(?:passport|driv(?:er|ing)['’]?s?[ _.-]?licen[cs]e|id[ _.-]?card|identity[ _.-]?card|national[ _.-]?id|ssn|social[ _.-]?security|birth[ _.-]?certificate|resume|résumé|cv|curriculum[ _.-]?vitae|cover[ _.-]?letter|pay[ _.-]?(?:slip|stub)|bank[ _.-]?statement|tax[ _.-]?return|w-?2|medical[ _.-]?records?|insurance[ _.-]?card|visa)(?![\p{L}])/iu;
const flat = (t) => String(t || "").toLowerCase().replace(/[\s,.#]+/g, " ").trim();
/** Which of the person's details a text holds, by what they keep in their Vault: ["email address", "phone number", "home address"]. */
export function detailsAt(text, contacts = []) {
  const s = String(text || ""), low = s.toLowerCase(), out = new Set(); let line = null, nums = null;
  for (const c of Array.isArray(contacts) ? contacts : []) {
    const mail = String((c && c.email) || "").trim().toLowerCase(), tel = String((c && c.phone) || "").replace(/\D/g, ""), street = flat(c && c.line1);
    if (mail.includes("@")) for (let i = low.indexOf(mail); i >= 0; i = low.indexOf(mail, i + 1)) if (!/[\w.+-]/.test(low[i - 1] || " ") && !/[\w-]/.test(low[i + mail.length] || " ")) { out.add("email address"); break; }
    if (tel.length >= 7) { nums = nums || (s.match(/\+?\(?\d[\d\s().-]{5,24}\d/g) || []).map((x) => x.replace(/\D/g, "")); if (nums.some((n) => n.length >= 7 && n.slice(-9) === tel.slice(-9))) out.add("phone number"); }
    if (street.length >= 6 && /\d/.test(street)) { line = line === null ? flat(s) : line; if ((" " + line + " ").includes(" " + street + " ")) out.add("home address"); }
  }
  return ["email address", "phone number", "home address"].filter((x) => out.has(x));
}
/** The same for a file: { has, about } (`about`: its name says it is one about the person: an ID, a CV). */
export async function ownDetails(file, contacts = [], o = {}) {
  const has = new Set(); if ((contacts || []).length) await lookInFile(file, { ...o, onText: (t) => detailsAt(t, contacts).forEach((x) => has.add(x)) });
  return { has: [...has], about: ABOUT_THEM.test(String((file && file.name) || "")) };
}
