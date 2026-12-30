// SMALL REAL FILES FOR THE MARKETPLACE'S CHECK (2026-12-30): pictures, Office files and PDFs built by hand, honest ones and ones with something in them.
import { deflateSync } from "node:zlib";
import { zip } from "./mate-skill-kit.mjs";
import { crc32 } from "../../src/mate-skill-read.mjs";

export const enc = (s) => new TextEncoder().encode(s);
const chunk = (type, data) => { const d = Buffer.from(data), h = Buffer.alloc(8); h.writeUInt32BE(d.length, 0); h.write(type, 4, "latin1"); const e = Buffer.alloc(4); e.writeUInt32BE(crc32(Buffer.concat([h.subarray(4), d])) >>> 0, 0); return Buffer.concat([h, d, e]); };
/** A red square, with `words` in it for whoever reads the file, and `tail` behind it. */
export function png({ words = "", tail = "", w = 8, h = 8 } = {}) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 200)]);
  return new Uint8Array(Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", ihdr), ...(words ? [chunk("tEXt", "Comment\0" + words)] : []), chunk("IDAT", deflateSync(Buffer.concat(Array(h).fill(row)))), chunk("IEND", ""), Buffer.from(tail)]));
}
export const gif = (words = "", tail = "") => new Uint8Array(Buffer.concat([Buffer.from("GIF89a\x01\0\x01\0\x80\0\0\0\0\0\xff\xff\xff", "latin1"), ...(words ? [Buffer.from([0x21, 0xfe, words.length]), Buffer.from(words), Buffer.from([0])] : []), Buffer.from("\x2c\0\0\0\0\x01\0\x01\0\0\x02\x02\x44\x01\0\x3b", "latin1"), Buffer.from(tail)]));

const TYPES = (kind) => '<?xml version="1.0"?><Types xmlns="x"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/a.xml" ContentType="application/vnd.openxmlformats-officedocument.' + kind + '.main+xml"/></Types>';
const more = (o) => Object.entries(o || {}).map(([name, body]) => ({ name, body }));
/** An Excel file: sheets { name: [[cells]] }, `hidden` the names of hidden ones, `parts` anything else in it. */
export function xlsx(sheets, { hidden = [], parts } = {}) {
  const n = Object.keys(sheets), col = (i) => String.fromCharCode(65 + i), x = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return zip([{ name: "[Content_Types].xml", body: TYPES("spreadsheetml") }, { name: "xl/workbook.xml", body: '<workbook xmlns:r="r"><sheets>' + n.map((s, i) => '<sheet name="' + s + '" sheetId="' + (i + 1) + '"' + (hidden.includes(s) ? ' state="hidden"' : "") + ' r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>" }, { name: "xl/_rels/workbook.xml.rels", body: "<Relationships>" + n.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://x/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + "</Relationships>" },
    ...n.map((s, i) => ({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", body: "<worksheet><sheetData>" + sheets[s].map((r, k) => '<row r="' + (k + 1) + '">' + r.map((c, j) => '<c r="' + col(j) + (k + 1) + '" t="inlineStr"><is><t>' + x(c) + "</t></is></c>").join("") + "</row>").join("") + "</sheetData></worksheet>" })), ...more(parts)]);
}
export const docx = (paragraphs, { parts, raw = "" } = {}) => zip([{ name: "[Content_Types].xml", body: TYPES("wordprocessingml") }, { name: "word/document.xml", body: '<w:document xmlns:w="w"><w:body>' + paragraphs.map((p) => "<w:p><w:r><w:t>" + p + "</w:t></w:r></w:p>").join("") + raw + "</w:body></w:document>" }, ...more(parts)]);
/** A PDF of one page. `extra`: more objects, "10 0 obj …"; `root`: more in its first object; `text`: what is drawn; `mode`: 3 for words nobody sees. */
export function pdf(text, { extra = "", root = "", mode = 0, page = "" } = {}) {
  const c = "BT /F1 12 Tf " + mode + " Tr 72 700 Td (" + text.replace(/[\\()]/g, "\\$&") + ") Tj ET";
  return new Uint8Array(Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R " + root + " >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R " + page + " >>\nendobj\n4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n5 0 obj\n<< /Length " + c.length + " >>\nstream\n" + c + "\nendstream\nendobj\n" + extra + "\ntrailer\n<< /Root 1 0 R /Size 9 >>\nstartxref\n0\n%%EOF\n", "latin1"));
}
