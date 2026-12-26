/**
 * CODER'S PAGE TYPES (2026-11-30, group C of the Pages work; Claude Code's Artifact tool: "published Artifact types
 * (ready-made pages, such as slide decks, documents or designs, that take Claude's content as data)", its `quickstart`
 * action ("what is being made — 'document', 'slides', 'design', 'other'"), `type_url` ("To start from a type, Claude
 * publishes with its type_url, a title and no files"), `list` with scope "types", and the `type` filter ("The listing then
 * shows the Artifacts made from that type"). Coder's own types, by Coder's own ids (coder:type/slides …):
 *
 * - Each type is a fixed viewer page and the page's own data: a JSON file Coder writes (instructions below), kept beside the
 *   page (coder/<uid>/artifacts/data/<id>.json); the viewer is built again from it on every publish, so a typed page is
 *   changed by publishing its data, never its HTML ("changes only its own files, because the type's page and files stay
 *   fixed").
 * - Docs, Sheets and the Whiteboard keep what people change in the page's own database (the db capability), and Docs and
 *   Sheets save files (downloads): the type declares them, so the page gets them without Coder naming them.
 * - A Design System page can be attached to a Slides or Design page (`designSystem`: its id): its tokens are put in the
 *   page when it is published.
 */
import { cutsIn } from "./base.mjs";
import { slides } from "./slides.mjs";
import { docs } from "./docs.mjs";
import { sheets } from "./sheets.mjs";
import { dashboard } from "./dashboard.mjs";
import { whiteboard } from "./whiteboard.mjs";
import { design } from "./design.mjs";
import { designSystem } from "./design-system.mjs";
import { data } from "./data.mjs";
import { motion } from "./motion.mjs";

export const TYPE_PREFIX = "coder:type/";
export const PAGE_TYPES = Object.freeze({ slides, docs, sheets, dashboard, whiteboard, design, "design-system": designSystem, data, motion });
export const TYPE_IDS = Object.freeze(Object.keys(PAGE_TYPES));
export const typeUrl = (id) => TYPE_PREFIX + id;
/** A type's id from a type_url (coder:type/slides), its bare id (slides) or its name (Design System), or "". */
export function typeIdOf(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase();
  const bare = s.startsWith(TYPE_PREFIX) ? s.slice(TYPE_PREFIX.length) : s;
  if (PAGE_TYPES[bare]) return bare;
  const byName = TYPE_IDS.find((k) => PAGE_TYPES[k].name.toLowerCase() === bare || k.replace(/-/g, " ") === bare);
  return byName || "";
}
/** One type as the listings show it. */
export const typeRow = (id) => ({ type_url: typeUrl(id), id, name: PAGE_TYPES[id].name, description: PAGE_TYPES[id].description, ...(PAGE_TYPES[id].designSystems ? { takes_design_system: true } : {}) });
export const typeRows = () => TYPE_IDS.map(typeRow);

/** Claude Code's quickstart intents, and which type each starts from. */
export const INTENTS = Object.freeze(["document", "slides", "design", "other"]);
export const INTENT_TYPE = Object.freeze({ document: "docs", slides: "slides", design: "design", other: "" });
/** The guidance skills Coder loads before writing a page (container/coder-page-skills.mjs). */
export const PAGE_SKILLS = Object.freeze(["page-design", "page-diagramming", "page-capabilities"]);

/** How to start and fill a page of this type, after the type's own instructions. */
export function howToFill(id) {
  const t = PAGE_TYPES[id];
  return [
    "How to start it: call the artifact tool with action publish, type_url \"" + typeUrl(id) + "\" and a title. With no file_path it starts with the type's sample content; with file_path (a .json data file as described above) it starts with yours." + (t.designSystems ? " Add design_system: a Design System page's url to use its colors, type and corners." : ""),
    "How to change it: write the data file again and publish it with url (the page's url) and file_path (the .json). Publish data, not HTML: the type's viewer page stays fixed and is built again from the data.",
    ...(t.capabilities.db ? ["What people change on the page is kept in its database; read it there with the page_data tool before changing the data, so their edits are not lost."] : []),
  ].join("\n");
}

/** The design systems the owner has (their Design System pages), newest first, as quickstart lists them. */
export function designSystemsIn(list) {
  return list.filter((p) => p && p.type === "design-system").sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0)).map((p, i) => ({ url: p.id, title: p.title, ...(i === 0 ? { default: true } : {}) }));
}

/** QUICKSTART: which type to start from, its instructions, and (slides, design) the design systems. Read-only: no files. */
export function quickstartAnswer(intent, list, { designSystems = true } = {}) {
  if (!INTENTS.includes(intent)) return { error: "error: intent must be one of " + INTENTS.map((x) => "'" + x + "'").join(", ") };
  const id = INTENT_TYPE[intent];
  const out = { intent };
  if (id) {
    const t = PAGE_TYPES[id];
    out.start_from = typeRow(id);
    out.instructions = t.instructions + "\n\n" + howToFill(id);
    if (t.designSystems && designSystems) {
      const ds = designSystemsIn(list);
      out.design_systems = ds;
      out.design_systems_note = ds.length ? "Pass design_system: one of these urls to use it (the default is the newest). Leave it out for the plain look." : "The owner has no design system yet. To make one, start a page from " + typeUrl("design-system") + "; or leave design_system out for the plain look.";
    }
  } else {
    out.start_from = null;
    out.types = TYPE_IDS.filter((k) => !Object.values(INTENT_TYPE).includes(k)).map((k) => ({ ...typeRow(k), instructions: PAGE_TYPES[k].instructions + "\n\n" + howToFill(k) }));
    out.instructions = "If one of these types fits (a dashboard of numbers from data, a sheet people fill in, a whiteboard of boxes and arrows, a design system, a table of records to look through, an animation), start from it as its instructions say. Otherwise write the page yourself as one .html file and publish it with file_path.";
  }
  out.skills = "Before writing any page, load the page-design skill with your skill tool (its page rules: title, scripts, colors in light and dark, phone width). Load page-diagramming when the page draws a diagram, and page-capabilities when the page must remember things, share them between viewers or save files.";
  return { ok: true, text: JSON.stringify(out, null, 2), answer: out };
}

/** Where a typed page's data is kept. */
export const typeDataKey = (uid, id) => ["coder", uid, "artifacts", "data", id + ".json"].join("/");
async function readJson(bucket, key) { const o = await bucket.get(key); if (!o) return null; try { return JSON.parse(await o.text()); } catch { return null; } }

/**
 * A PUBLISH OF A TYPED PAGE, worked out before it is kept: → null (a plain page), { error }, or { type, data, html, title,
 * capabilities, designSystem }. `body`: the publish (type: a type_url or id for a new page; data: the data file's JSON;
 * designSystem: a Design System page's id, "" to take it off); `found`: the page being updated (or null); `list`: the
 * owner's pages.
 */
export async function typedPublish(bucket, uid, body, found, list) {
  const asked = body.type !== undefined && body.type !== null && body.type !== "";
  const id = asked ? typeIdOf(body.type) : found && found.type ? found.type : "";
  if (asked && !id) return { error: "error: " + String(body.type).slice(0, 60) + " is not one of Coder's page types (" + TYPE_IDS.map(typeUrl).join(", ") + ")" };
  if (!id) {
    if (body.data !== undefined) return { error: "error: a data file is published to a page made from a type; " + (found ? "the page “" + found.title + "” is a plain page: publish an .html file to it" : "pass type_url to start one") };
    if (body.designSystem !== undefined) return { error: "error: design_system is for a Slides or Design page" };
    return null;
  }
  if (found && found.type && found.type !== id) return { error: "error: the page “" + found.title + "” is made from the " + PAGE_TYPES[found.type].name + " type, not " + PAGE_TYPES[id].name + "; a page keeps its type" };
  if (found && !found.type) return { error: "error: the page “" + found.title + "” is a plain page: leave type_url out to update it, or publish without url to start a new " + PAGE_TYPES[id].name + " page" };
  if (found && body.data === undefined && typeof body.html === "string" && body.html) return { error: "error: the page “" + found.title + "” is made from the " + PAGE_TYPES[id].name + " type: its viewer stays fixed. Publish its data file (.json) to it instead of HTML." };
  const t = PAGE_TYPES[id];
  const raw = body.data !== undefined ? body.data : found ? await readJson(bucket, typeDataKey(uid, found.id)) : t.sample;
  const { out: n, cut } = cutsIn(raw === null || raw === undefined ? t.sample : raw, (d) => t.normalize(d));
  if (n.error) return { error: "error: " + n.error + ". Nothing was published." };
  let dsId = body.designSystem !== undefined ? String(body.designSystem || "").trim() : found ? String(found.designSystem || "") : "";
  let ds = null;
  if (dsId) {
    if (!t.designSystems) return { error: "error: a " + t.name + " page takes no design system (Slides and Design pages do)" };
    const row = list.find((p) => p && p.id === dsId);
    if (!row || row.type !== "design-system") {
      if (body.designSystem === undefined) dsId = ""; // (the attached one was deleted: the plain look)
      else return { error: "error: design_system " + dsId.slice(0, 20) + " is not one of the owner's Design System pages (quickstart lists them)" };
    } else {
      const dn = designSystem.normalize(await readJson(bucket, typeDataKey(uid, dsId)));
      if (!dn.error) ds = dn.data;
    }
  }
  const title = String(body.title || n.data.title || n.data.name || t.name).replace(/\s+/g, " ").trim().slice(0, 80);
  return { type: id, data: n.data, html: t.render(n.data, { ds, title }), title, capabilities: { ...t.capabilities }, designSystem: ds ? dsId : "", ...(cut ? { cut } : {}) };
}
/** Keeps a typed page's data beside it. */
export async function keepTypedData(bucket, uid, id, typed) {
  await bucket.put(typeDataKey(uid, id), JSON.stringify(typed.data), { httpMetadata: { contentType: "application/json" } });
}
export async function readTypedData(bucket, uid, id) { return readJson(bucket, typeDataKey(uid, id)); }
export async function dropTypedData(bucket, uid, id) { if (typeof bucket.delete === "function") await bucket.delete(typeDataKey(uid, id)); }
