// EVERY TOOL'S PARAMETERS, AND WHAT A TEST CALL SHOWS OF THEM (2026-12-22). A tool's input definition is turned into a list of
// "facets", one line each, and a recorded tool call into the facets it shows:
//   name               the parameter was given                  name=value      this enum value (or true / false) was given
//   name (missing)     a required one was left out              name (wrong type)   a value of a type the definition refuses
//   name (minimum) / (under minimum) / (maximum) / (over maximum)   a number at its limit, and past it
//   name (fewest) / (too few) / (most) / (too many)             the same for a list's or a text's length
//   (unknown key)      a parameter the tool doesn't have
// Nested ones are written questions[].header, metadata.source. Used by test/tool-coverage.mjs (which records the suites' real
// calls) and test/tool-coverage-1222.test.mjs (the free check).
import { readdirSync } from "node:fs";

/** Every tool's input definitions, by the tool's name: [parameters, …] (a tool can have more than one form). Gloopy's are left
 * out (paused), and the generated files. */
export async function toolDefs() {
  const dir = new URL("../container/", import.meta.url), defs = new Map();
  const isDef = (v) => v && typeof v === "object" && v.type === "function" && v.function && typeof v.function.name === "string";
  const walk = (v, depth = 0) => {
    if (!v || depth > 2) return;
    if (isDef(v)) {
      const n = v.function.name, p = v.function.parameters || {};
      if (!defs.has(n)) defs.set(n, []);
      if (!defs.get(n).some((x) => JSON.stringify(x) === JSON.stringify(p))) defs.get(n).push(p);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
  };
  // (coder-lspd.mjs and coder-room-forward.mjs are programs that start when loaded.)
  for (const f of readdirSync(dir).filter((x) => /^coder-.*\.mjs$/.test(x) && !["coder-toolsizes.mjs", "coder-lspd.mjs", "coder-room-forward.mjs"].includes(x)).sort()) {
    for (const v of Object.values(await import(new URL(f, dir)))) walk(v);
  }
  return defs;
}

const typesOf = (s) => (s.type === undefined ? null : Array.isArray(s.type) ? s.type : [s.type]);
const isType = (v, t) => (t === "integer" ? Number.isInteger(v) : t === "number" ? typeof v === "number" : t === "array" ? Array.isArray(v) : t === "object" ? !!v && typeof v === "object" && !Array.isArray(v) : t === "null" ? v === null : typeof v === t);
/** A long text is recorded cut, its length after the "…" (record-calls.mjs). */
const lengthOf = (v) => (typeof v === "string" ? Number((/^[^]{300}…(\d+)$/.exec(v) || [])[1]) || v.length : v.length);
const LIMITS = [["minimum", "maximum", (v) => (typeof v === "number" ? v : null), "minimum", "under minimum", "maximum", "over maximum"],
  ["minItems", "maxItems", (v) => (Array.isArray(v) ? v.length : null), "fewest", "too few", "most", "too many"],
  ["minLength", "maxLength", (v) => (typeof v === "string" ? lengthOf(v) : null), "fewest", "too few", "most", "too many"]];

/** The facets one definition asks for. */
export function facetsOf(schema) {
  const out = new Set(["(unknown key)"]);
  const walk = (s, at) => {
    for (const [k, p] of Object.entries(s.properties || {})) {
      const n = at ? at + "." + k : k;
      out.add(n);
      if ((s.required || []).includes(k)) out.add(n + " (missing)");
      if (typesOf(p)) out.add(n + " (wrong type)");
      for (const v of p.enum || (p.type === "boolean" ? [true, false] : [])) out.add(n + "=" + v);
      if (p.enum) out.add(n + "=(another value)");
      for (const [lo, hi, , a, b, c, d] of LIMITS) {
        if (p[lo] !== undefined) { out.add(n + " (" + a + ")"); if (p[lo] > 0 || lo === "minimum") out.add(n + " (" + b + ")"); }
        if (p[hi] !== undefined) { out.add(n + " (" + c + ")"); out.add(n + " (" + d + ")"); }
      }
      walk(p, n);
      if (p.items) {
        if (typesOf(p.items)) out.add(n + "[] (wrong type)");
        for (const v of p.items.enum || []) out.add(n + "[]=" + v);
        walk(p.items, n + "[]");
      }
    }
  };
  walk(schema, "");
  if (!Object.keys(schema.properties || {}).length) out.add("(called)");
  return out;
}

/** The facets a call with these arguments shows. */
export function facetsShown(schema, args) {
  const out = new Set(["(called)"]);
  const walk = (s, given, at) => {
    if (!given || typeof given !== "object" || Array.isArray(given)) return;
    const props = s.properties || {};
    if (!at) for (const k of Object.keys(given)) if (!Object.hasOwn(props, k)) out.add("(unknown key)");
    for (const [k, p] of Object.entries(props)) {
      const n = at ? at + "." + k : k;
      if (!Object.hasOwn(given, k)) { if ((s.required || []).includes(k)) out.add(n + " (missing)"); continue; }
      const v = given[k];
      out.add(n);
      const right = !typesOf(p) || typesOf(p).some((t) => isType(v, t));
      if (!right) { out.add(n + " (wrong type)"); continue; }
      if (p.enum || p.type === "boolean") out.add(n + "=" + (p.enum && !p.enum.includes(v) ? "(another value)" : v));
      for (const [lo, hi, size, a, b, c, d] of LIMITS) {
        const x = size(v);
        if (x === null) continue;
        if (p[lo] !== undefined) { if (x === p[lo]) out.add(n + " (" + a + ")"); if (x < p[lo]) out.add(n + " (" + b + ")"); }
        if (p[hi] !== undefined) { if (x === p[hi]) out.add(n + " (" + c + ")"); if (x > p[hi]) out.add(n + " (" + d + ")"); }
      }
      walk(p, v, n);
      if (p.items && Array.isArray(v)) for (const it of v) {
        if (typesOf(p.items) && !typesOf(p.items).some((t) => isType(it, t))) out.add(n + "[] (wrong type)");
        else if (p.items.enum) out.add(n + "[]=" + it);
        walk(p.items, it, n + "[]");
      }
    }
  };
  walk(schema, args, "");
  return out;
}

// ── Wrong calls, made from a definition ──
const VALUES = [["a text", "zz-not-valid"], ["a number", 7], ["a decimal", 1.5], ["true", true], ["a list", ["x"]], ["an object", { x: 1 }], ["null", null]];
const clone = (v) => JSON.parse(JSON.stringify(v));
/** A right value for one parameter, for the ones the good call leaves out. */
function rightValue(p) {
  if (p.enum) return p.enum[0];
  const t = (typesOf(p) || ["object"])[0];
  return t === "string" ? "x".repeat(Math.max(1, p.minLength || 1)) : t === "integer" || t === "number" ? Math.max(1, p.minimum || 0) : t === "boolean" ? false
    : t === "array" ? Array.from({ length: p.minItems || 1 }, () => (p.items ? rightValue(p.items) : "x")) : Object.fromEntries((p.required || []).map((k) => [k, rightValue(p.properties[k])]));
}
/**
 * EVERY WRONG CALL of a tool, each `good` with one thing wrong: [{ what, name, args }], `what` in words ("timeout: a text"),
 * `name` the parameter's own name, which the refusal should say. Of a tool with more than one form, the parameters of all.
 */
export function wrongCalls(schemas, good, goodFor = []) {
  const out = [], seen = new Set();
  const push = (what, name, args, optionalNull = false) => { if (!seen.has(what)) { seen.add(what); out.push({ what, name, args, ...(optionalNull ? { optionalNull } : {}) }); } };
  // (`put(v)` gives the whole call with `v` in place of the object at this level.)
  const walk = (s, at, here0, put) => {
    for (const [k, p] of Object.entries(s.properties || {})) {
      const n = at ? at + "." + k : k, other = at ? null : goodFor.find((g) => g.at.test(k));
      const base = clone(other ? other.good : here0), set = (v) => put({ ...clone(base), [k]: v });
      if ((s.required || []).includes(k)) { const o = clone(base); delete o[k]; push(n + ": left out", k, put(o)); }
      const types = typesOf(p);
      if (types) for (const [word, v] of VALUES) if (!types.some((t) => isType(v, t))) push(n + ": " + word, k, set(v), v === null && !(s.required || []).includes(k));
      if (p.enum) push(n + ": a value not in its list", k, set("zz-not-valid"));
      if (p.minimum !== undefined) push(n + ": under its minimum", k, set(p.minimum - 1));
      if (p.maximum !== undefined) push(n + ": over its maximum", k, set(p.maximum + 1));
      const right = base[k] !== undefined ? base[k] : rightValue(p);
      if (p.minItems > 0) push(n + ": too few", k, set((Array.isArray(right) ? right : []).slice(0, p.minItems - 1)));
      if (p.maxItems !== undefined) push(n + ": too many", k, set(Array.from({ length: p.maxItems + 1 }, (_, i) => { const x = clone((Array.isArray(right) && right[0]) ?? "x"); if (typeof x === "string") return x + i; return x; })));
      if (p.minLength > 0) push(n + ": too short", k, set("x".repeat(p.minLength - 1)));
      if (p.maxLength !== undefined) push(n + ": too long", k, set("x".repeat(p.maxLength + 1)));
      if (p.properties) walk(p, n, right && typeof right === "object" ? right : {}, set);
      if (p.items && Array.isArray(right)) {
        const it = typesOf(p.items), one = right[0];
        if (it) for (const [word, v] of VALUES) if (!it.some((t) => isType(v, t))) push(n + "[]: " + word, k, set([v, ...right.slice(1)]));
        if (p.items.properties) walk(p.items, n + "[]", one, (v) => set([v, ...right.slice(1)]));
      }
    }
  };
  for (const s of schemas) walk(s, "", good, (v) => v);
  push("a parameter it doesn't have", "zz_unknown", { ...good, zz_unknown: 1 });
  return out;
}
