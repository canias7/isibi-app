// SMALL WORD, POWERPOINT AND EXCEL FILES FOR THE TESTS (2026-12-31), made part by part, so each test says what is in them. Used by ms365-files-1231.test.mjs.
import { deflateRawSync } from "node:zlib";
import { crc32, zipList, unzip } from "../../src/mate-skill-read.mjs";
/** A zip of { name: text or bytes }, each packed as Office does. */
export function zipOf(parts) {
  const out = [], head = []; let at = 0; const put = (b) => { out.push(b); at += b.length; };
  for (const [name, v] of Object.entries(parts)) {
    const raw = typeof v === "string" ? Buffer.from(v) : Buffer.from(v), data = deflateRawSync(raw), n = Buffer.from(name), h = Buffer.alloc(30), c = Buffer.alloc(46), from = at;
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc32(raw), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); h.copy(c, 8, 6, 28); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(from, 42); put(h); put(n); put(data); head.push(c, n);
  }
  const dir = at; for (const b of head) put(b); const e = Buffer.alloc(22), k = Object.keys(parts).length; e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(k, 8); e.writeUInt16LE(k, 10); e.writeUInt32LE(at - dir, 12); e.writeUInt32LE(dir, 16); put(e); return new Uint8Array(Buffer.concat(out));
}
/** What is in one again: { name: text }. */
export async function partsOf(b) { const o = {}; for (const e of zipList(b)) o[e.name] = Buffer.from(await unzip(b, e)).toString("latin1"); return o; }
const rel = (list) => "<Relationships>" + list.map(([id, type, to]) => "<Relationship Id=\"" + id + "\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/" + type + "\" Target=\"" + to + "\"/>").join("") + "</Relationships>";
export const sheetXml = (rows, more = "", dim = "A1:D9") => "<?xml version=\"1.0\"?>\n<worksheet xmlns=\"x\"><dimension ref=\"" + dim + "\"/><sheetData>" + rows + "</sheetData>" + more + "</worksheet>";
/** A workbook of these sheets: { name: { xml, rels?, state? } }; `more`: other parts. */
export function xlsx(sheets, more = {}) {
  const names = Object.keys(sheets), o = { "[Content_Types].xml": "<Types><Override PartName=\"/xl/calcChain.xml\" ContentType=\"calc\"/><Default Extension=\"xml\" ContentType=\"x\"/></Types>", "_rels/.rels": rel([["r1", "officeDocument", "xl/workbook.xml"]]), "xl/workbook.xml": "<workbook><workbookPr/><sheets>" + names.map((n, i) => "<sheet name=\"" + n + "\" sheetId=\"" + (i + 1) + "\"" + (sheets[n].state ? " state=\"" + sheets[n].state + "\"" : "") + " r:id=\"s" + i + "\"/>").join("") + "</sheets><definedNames><definedName name=\"x\">1</definedName></definedNames></workbook>",
    "xl/_rels/workbook.xml.rels": rel([...names.map((n, i) => ["s" + i, sheets[n].chart ? "chartsheet" : "worksheet", "worksheets/sheet" + (i + 1) + ".xml"]), ["q1", "styles", "styles.xml"], ["q2", "sharedStrings", "sharedStrings.xml"], ["q3", "calcChain", "calcChain.xml"]]),
    "xl/styles.xml": "<styleSheet><numFmts><numFmt numFmtId=\"164\" formatCode=\"dd/mm/yyyy\"/><numFmt numFmtId=\"165\" formatCode=\"&quot;day&quot; 0.00\"/></numFmts><cellStyleXfs><xf numFmtId=\"14\"/></cellStyleXfs><cellXfs><xf numFmtId=\"0\"/><xf numFmtId=\"164\"/><xf numFmtId=\"165\"/><xf numFmtId=\"22\"/></cellXfs></styleSheet>",
    "xl/sharedStrings.xml": "<sst><si><t>Name</t></si><si><r><t>Ri</t></r><r><t>ch &amp; co</t></r><rPh><t>no</t></rPh></si></sst>", "xl/calcChain.xml": "<calcChain/>", "xl/charts/chart1.xml": Uint8Array.from([0, 1, 2, 250, 251]) };
  names.forEach((n, i) => { o["xl/worksheets/sheet" + (i + 1) + ".xml"] = sheets[n].xml; if (sheets[n].rels) o["xl/worksheets/_rels/sheet" + (i + 1) + ".xml.rels"] = rel(sheets[n].rels); }); return zipOf({ ...o, ...more });
}
export const table = (ref, o = {}) => "<table id=\"1\" name=\"Stock\" displayName=\"Stock\" ref=\"" + ref + "\"" + (o.totals ? " totalsRowCount=\"1\"" : "") + "><autoFilter ref=\"" + ref + "\"/><tableColumns><tableColumn id=\"1\" name=\"Name\">" + (o.sums ? "<calculatedColumnFormula>A1</calculatedColumnFormula>" : "") + "</tableColumn></tableColumns></table>";
export const docx = (body) => zipOf({ "[Content_Types].xml": "<Types/>", "_rels/.rels": rel([["r1", "officeDocument", "/word/document.xml"]]), "word/document.xml": "<w:document><w:body>" + body + "</w:body></w:document>" });
/** Slides: [[words], notes?, hidden?], …; their files are numbered the other way round, as after moving slides. */
export function pptx(slides) {
  const n = slides.length, o = { "ppt/presentation.xml": "<p:presentation><p:sldIdLst>" + slides.map((_, i) => "<p:sldId id=\"" + (256 + i) + "\" r:id=\"r" + i + "\"/>").join("") + "</p:sldIdLst></p:presentation>", "ppt/_rels/presentation.xml.rels": rel(slides.map((_, i) => ["r" + i, "slide", "slides/slide" + (n - i) + ".xml"])) };
  slides.forEach(([words, notes, hidden], i) => { const k = n - i; o["ppt/slides/slide" + k + ".xml"] = "<p:sld" + (hidden ? " show=\"0\"" : "") + ">" + words.map((w) => "<a:p><a:r><a:t>" + w + "</a:t></a:r></a:p>").join("") + "</p:sld>"; if (notes) { o["ppt/slides/_rels/slide" + k + ".xml.rels"] = rel([["n", "notesSlide", "../notesSlides/notesSlide" + k + ".xml"]]); o["ppt/notesSlides/notesSlide" + k + ".xml"] = "<p:notes><p:sp><p:ph type=\"body\"/><a:p><a:r><a:t>" + notes + "</a:t></a:r></a:p></p:sp><p:sp><p:ph type=\"sldNum\"/><a:p><a:fld><a:t>7</a:t></a:fld></a:p></p:sp></p:notes>"; } }); return zipOf(o);
}
