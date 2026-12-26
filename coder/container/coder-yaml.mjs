// FRONTMATTER YAML (the block subset skill and agent files use), with no imports, so the tools script can load it
// (coder-skills.mjs). coder-fmhooks.mjs uses it for frontmatter hooks. 2026-11-27.
// (EVERY STEP HERE READS A LINE ONCE, 2026-12-26: a long line, or many of them, takes as long as it is long. No pattern that can go back
// over what it read, and nothing read again for each line that is added to a value.)
/** Levels inside each other at most, in lines and in [ ]: a file with more doesn't parse. Real ones have a few. */
const LINES_DEEP = 100, FLOW_DEEP = 32;
const TOO_DEEP = Symbol("too deep");
const LINE_END = /[\n\r\u2028\u2029]/;
/** Where the "quoted" text that starts at `t`'s first letter closes, or -1. */
function quoteEnd(t) {
  for (let i = 1; i < t.length; i++) { if (t[i] === '"') return i; if (t[i] === "\\" && (++i >= t.length || LINE_END.test(t[i]))) return -1; }
  return -1;
}
/**
 * Told a value piece by piece, says after each whether its quote, [ or { is closed by now (one with none of them is). A value that never
 * closes is YAML that doesn't parse (PS21, 2026-12-22: `name: [x` became the name "[x").
 */
function closing(first) {
  if (first === "[" || first === "{") { const end = first === "[" ? "]" : "}"; let done = false; return (piece) => (done = done || piece.includes(end)); }
  if (first === "'") { let done = false, start = 1; return (piece) => { done = done || piece.indexOf("'", start) >= 0; start = 0; return done; }; }
  if (first !== '"') return () => true;
  let done = false, never = false, slash = false, start = 1;
  return (piece) => {
    for (let i = start; i < piece.length && !done && !never; i++) { const c = piece[i]; if (slash) { slash = false; never = LINE_END.test(c); } else if (c === "\\") slash = true; else if (c === '"') done = true; }
    start = 0; return done;
  };
}
/**
 * Told a [ ] list or a { } map piece by piece, says after each how it stands, the lists and maps inside it and what is in quotes counted: 1 still open,
 * 0 closed with nothing after it, -1 neither (something after its end, or a bracket that closes another kind).
 */
function flowEnd() {
  const open = []; let q = "", was = "", ended = false, wrong = false;
  return (piece) => {
    for (let i = 0; i < piece.length && !wrong; i++) {
      const c = piece[i];
      if (ended) wrong = !!c.trim();
      else if (q) { if (c === "\\" && q === '"') i++; else if (c === q) { if (q === "'" && piece[i + 1] === "'") i++; else q = ""; } }
      else if ((c === '"' || c === "'") && (!was || /[\s,[{:]/.test(was))) q = c;
      else if (c === "[" || c === "{") open.push(c);
      else if (c === "]" || c === "}") { wrong = open.pop() !== (c === "]" ? "[" : "{"); ended = !open.length; }
      was = c;
    }
    return wrong ? -1 : ended ? 0 : 1;
  };
}
/** A line that is `key: value` or `key:`: [the key as written, its value or undefined], else null. */
function keyLine(t) {
  let at;
  if (t[0] === '"') { at = quoteEnd(t) + 1; if (!at) return null; }
  // (Two ' in a row are one inside it; the one that closes it has none beside it.)
  else if (t[0] === "'") { for (at = 1; ; at += 2) { at = t.indexOf("'", at); if (at < 0) return null; if (t[at + 1] !== "'") break; } at++; }
  else { if (!t || /[\s:#]/.test(t[0]) || (t[0] === "-" && (t.length < 2 || /[\s:]/.test(t[1])))) return null; at = t.indexOf(":"); if (at < 0) return null; }
  const quoted = t[0] === '"' || t[0] === "'", colon = quoted ? at + t.slice(at).search(/\S/) : at;
  if (t[colon] !== ":" || (quoted && colon < at)) return null;
  const key = quoted ? t.slice(0, at) : t.slice(0, at).trimEnd(), rest = t.slice(colon + 1);
  if (!rest.trim()) return [key, undefined];
  if (!/^\s/.test(rest)) return null;
  const value = rest.trimStart(); return LINE_END.test(value) ? null : [key, value];
}
/** A plain value without its `# note`: from the first # that has a space before it. */
function plainPart(v) {
  let from = 0; for (let i = v.length - 1; i >= 0; i--) if (LINE_END.test(v[i])) { from = i + 1; break; }
  for (let i = v.indexOf("#", from); i >= 0; i = v.indexOf("#", i + 1)) if (i && /\s/.test(v[i - 1])) return v.slice(0, i).trimEnd();
  return v;
}
/** A line without its `# note` (one after a space, outside quotes), and a [ ] list's parts, cut at the commas outside quotes, brackets and braces. */
function noNote(t) {
  let q = "";
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === "\\" && q === '"') i++; else if (c === q) q = ""; } else if ((c === '"' || c === "'") && (!i || /[\s,[{:]/.test(t[i - 1]))) q = c; else if (c === "#" && (!i || /\s/.test(t[i - 1]))) return t.slice(0, i).trim(); }
  return t;
}
function flowParts(t) {
  const out = []; let q = "", deep = 0, cur = "", begun = false, was = "";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === "\\" && q === '"') { cur += c + (t[++i] || ""); continue; } if (c === q) q = ""; }
    // (What is in quotes also counts after a key and in an inner list or map.)
    else if ((c === '"' || c === "'") && (!begun || /[[{:,]/.test(was))) q = c;
    else if (c === "[" || c === "{") { if (++deep > FLOW_DEEP) throw TOO_DEEP; } else if (c === "]" || c === "}") deep--;
    else if (c === "," && deep <= 0) { out.push(cur); cur = ""; begun = false; was = ""; continue; }
    cur += c; if (c.trim()) { begun = true; was = c; }
  }
  return [...out, cur].map((x) => x.trim()).filter(Boolean);
}
/** Sets a key as the map's own, whatever it is called. */
const put = (o, k, v) => { if (k === "__proto__") Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true }); else o[k] = v; };
/** A { } map with keys as people write them, `{b: 1, "c": [2]}`; undefined when a part of it is no `key: value` ("{file}" is text). */
function flowMap(t, deep) {
  const out = {}, parts = flowParts(t); if (!parts.length) return out;
  for (const p of parts) {
    if (/^[[{]/.test(p)) return undefined;
    // (After a key in quotes the value may follow the colon at once.)
    const q = p[0] === '"' ? quoteEnd(p) : -1, m = q > 0 && /^\s*:\S/.test(p.slice(q + 1)) ? [p.slice(0, q + 1), p.slice(p.indexOf(":", q) + 1)] : keyLine(p); if (!m) return undefined;
    put(out, keyOf(m[0]), m[1] === undefined ? null : scalar(m[1], deep + 1));
  }
  return out;
}
/** A YAML scalar as frontmatter writes one: quoted strings, true/false, null, numbers, [a, b] and JSON-style {…}; else the text. */
function scalar(raw, deep = 0) {
  let v = String(raw).trim();
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch { const e = v.lastIndexOf('"'); return e > 0 ? v.slice(1, e) : v.slice(1); } }
  if (v.startsWith("'")) { const e = v.lastIndexOf("'"); return (e > 0 ? v.slice(1, e) : v.slice(1)).replace(/''/g, "'"); }
  v = /^[[{]/.test(v) ? noNote(v) : plainPart(v);
  if (v.startsWith("[") || v.startsWith("{")) {
    if (deep >= FLOW_DEEP) throw TOO_DEEP;
    let got; try { got = JSON.parse(v); } catch { /* YAML flow style */ }
    if (got !== undefined) return levels(got, deep);
    if (v.startsWith("[") && v.endsWith("]")) return flowParts(v.slice(1, -1)).map((x) => scalar(x, deep + 1));
    // (One whose brackets don't pair is text, as before.)
    if (v.startsWith("{") && v.endsWith("}") && flowEnd()(v) === 0) { const m = flowMap(v.slice(1, -1), deep); if (m) return m; }
  }
  if (/^(true|True|TRUE)$/.test(v)) return true;
  if (/^(false|False|FALSE)$/.test(v)) return false;
  if (/^(null|Null|NULL|~)$/.test(v) || v === "") return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}
/** The value, when it isn't too many levels deep. */
function levels(v, deep) {
  if (v && typeof v === "object") { if (deep >= FLOW_DEEP) throw TOO_DEEP; for (const x of Object.values(v)) levels(x, deep + 1); }
  return v;
}
/** What opens a block of text: | or >, how its end is kept, how far in its lines are when the first one can't tell, and a `# note`. */
const BLOCK = /^[|>](?:[+-]?|[+-]?[1-9]|[1-9][+-])(?:\s+#.*)?$/;
const farIn = (rest) => Number((/^[|>][+-]?([1-9])/.exec(rest) || [])[1]) || 0;
const isDash = (t) => t === "-" || t.startsWith("- ");
const keyOf = (k) => (k.startsWith('"') || k.startsWith("'") ? scalar(k) : k.trim());

/**
 * THE YAML OF A FRONTMATTER (the block subset frontmatter uses: mappings, sequences, `- key: value` items, scalars, | and >
 * blocks): the value, or undefined when it doesn't parse.
 */
export function yamlParse(text) {
  try { return parse(text); } catch (e) { if (e === TOO_DEEP) return undefined; throw e; }
}
function parse(text) {
  const lines = [];
  for (const raw of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
    if (!raw.trim()) { lines.push({ blank: true, raw }); continue; }
    // (`note`: how far in its # is. In a block of text it is the text's own line; elsewhere a note.)
    if (/^\s*#/.test(raw)) { lines.push({ blank: true, raw, note: raw.search(/[^ ]/) }); continue; }
    if (/^\t/.test(raw)) return undefined;
    const indent = raw.length - raw.trimStart().length;
    lines.push({ indent, text: raw.trim(), raw, at: lines.length });
  }
  const L = lines.filter((l) => !l.blank);
  const rawAll = lines;
  if (!L.length) return null;
  let bad = false, deep = 0;
  const blockText = (from, indent, rest) => {
    const fold = rest[0] === ">", said = farIn(rest);
    // (The lines of a | or > block: those indented past the key, kept from the raw text.)
    const rows = [], out = []; let first = Infinity, cut = said ? indent + said : -1, over = false;
    for (let j = L[from - 1].at + 1; j < rawAll.length; j++) {
      const r = rawAll[j];
      if (!r.blank) { if (r.indent <= indent) break; if (first === Infinity) first = r.indent; }
      rows.push(r);
    }
    for (const r of rows) {
      if (!r.blank) { if (cut < 0) cut = r.indent; out.push(r.raw.slice(cut)); continue; }
      // (A line that starts with # is text when it is as far in as the text is; one further out is a note, and so are those after it.)
      const text = r.note > indent && !over && (cut < 0 ? r.note <= first : r.note >= cut);
      if (text && cut < 0) cut = r.note;
      if (r.note <= indent || (cut >= 0 && r.note < cut)) over = true;
      out.push(text ? r.raw.slice(cut) : "");
    }
    while (out.length && out[out.length - 1] === "") out.pop();
    let used = 0;
    for (let k = from; k < L.length && L[k].indent > indent; k++) used++;
    return { value: fold ? out.join(" ").replace(/ {2,}/g, " ") : out.join("\n"), next: from + used };
  };
  // (A VALUE OVER SEVERAL LINES, plain, quoted or in [ ] or { }, is ordinary YAML: the lines indented past its key belong to it, a
  // space between them. It failed the whole block, so none of a skill's fields were set, and what a plugin's skill asks for was not
  // shown before it is added. 2026-12-22.)
  const scalarAt = (rest, i, indent) => {
    let v = rest, n = i + 1;
    // (A `# note` at the end of a list's line is that line's, not the rest of the list's.)
    if (/^["'[{]/.test(rest)) {
      const flow = /^[[{]/.test(rest), closed = closing(rest[0]), standing = flow ? flowEnd() : () => 0; if (flow) v = noNote(rest);
      let done = closed(v), left = standing(v); while (!done && n < L.length && (L[n].indent > indent || (flow && /^[\]}]/.test(L[n].text)))) { const piece = " " + (flow ? noNote(L[n++].text) : L[n++].text); v += piece; done = closed(piece); left = standing(piece); }
      // (The ] or } was an inner one's, or in quotes: the lines after it belong to it too, up to its own end. With no such lines it is as it was.)
      const from = n; while (done && left > 0 && n < L.length && (L[n].indent > indent || (/^[\]}]/.test(L[n].text) && !keyLine(L[n].text)))) { const piece = " " + noNote(L[n++].text); v += piece; left = standing(piece); }
      if (n > from && left) bad = true;
      if (!done) bad = true;
    } else while (n < L.length && L[n].indent > indent && !keyLine(L[n].text)) v += " " + L[n++].text;
    return [scalar(v), n];
  };
  /** Whether what starts with [ or { is a list or a map (whole, or going on in the next lines), not a key that begins so. */
  const isFlow = (t) => /^[[{]/.test(t) && flowEnd()(noNote(t)) >= 0;
  const parseAt = (i, indent) => (isDash(L[i].text) ? seq(i, indent) : isFlow(L[i].text) ? scalarAt(L[i].text, i, indent - 1) : map(i, indent));
  const valueAfter = (rest, i, indent) => {
    if (rest === undefined || rest === "") {
      if (i + 1 < L.length && L[i + 1].indent > indent) return parseAt(i + 1, L[i + 1].indent);
      if (i + 1 < L.length && L[i + 1].indent === indent && isDash(L[i + 1].text)) return seq(i + 1, indent);
      return [null, i + 1];
    }
    if (BLOCK.test(rest)) { const b = blockText(i + 1, indent, rest); return [b.value, b.next]; }
    return scalarAt(rest, i, indent);
  };
  function map(i, indent) {
    const obj = {}; if (++deep > LINES_DEEP) throw TOO_DEEP;
    while (i < L.length && L[i].indent === indent && !isDash(L[i].text)) {
      const m = keyLine(L[i].text);
      if (!m) { bad = true; return [obj, L.length]; }
      const [v, n] = valueAfter(m[1], i, indent);
      put(obj, keyOf(m[0]), v);
      i = n;
    }
    if (i < L.length && L[i].indent > indent) bad = true;
    deep--; return [obj, i];
  }
  function seq(i, indent) {
    const arr = []; if (++deep > LINES_DEEP) throw TOO_DEEP;
    while (i < L.length && L[i].indent === indent && isDash(L[i].text)) {
      const rest = L[i].text === "-" ? "" : L[i].text.slice(2).trim();
      if (!rest) { const [v, n] = valueAfter("", i, indent); arr.push(v); i = n; continue; }
      if (BLOCK.test(rest)) { const b = blockText(i + 1, indent, rest); arr.push(b.value); i = b.next; continue; }
      if (!isFlow(rest) && keyLine(rest) && !/^["']/.test(rest.trim()) || /^["'][^"']*["']\s*:/.test(rest)) {
        // (`- key: value` opens a mapping whose keys line up after the dash.)
        const col = indent + (L[i].text.length - rest.length);
        L[i] = { indent: col, text: rest, raw: L[i].raw, at: L[i].at };
        const [v, n] = map(i, col);
        arr.push(v); i = n; continue;
      }
      const [v, n] = scalarAt(rest, i, indent);
      arr.push(v); i = n;
    }
    deep--; return [arr, i];
  }
  const [v, n] = parseAt(0, L[0].indent);
  if (bad || n < L.length) return undefined;
  return v;
}

/** A file's frontmatter, parsed (an object), or null (none, or it doesn't parse). */
export function frontmatterOf(text) {
  const s = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!s.startsWith("---\n")) return null;
  const end = s.indexOf("\n---", 3);
  if (end < 0) return null;
  const v = yamlParse(s.slice(4, end));
  return v && typeof v === "object" && !Array.isArray(v) ? v : null;
}

/** The `hooks:` of a frontmatter, as Claude Code's settings shape ({ PreToolUse: [ … ] }), or null. */
export function frontmatterHooks(text) {
  const fm = frontmatterOf(text);
  const h = fm && fm.hooks;
  return h && typeof h === "object" && !Array.isArray(h) && Object.keys(h).length ? h : null;
}

