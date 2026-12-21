// A REAL SMALL PDF FOR THE TESTS (2026-12-21, web_fetch's PDF text): each page is its lines of text (Helvetica), or null for a
// page that is only a drawing (no text layer, as a scan has none). A proper file: objects, xref table and trailer.
export function textPdf(pages) {
  const objs = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [" + pages.map((_, i) => 4 + i * 2 + " 0 R").join(" ") + "] /Count " + pages.length + " >>";
  objs[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((t, i) => {
    const page = 4 + i * 2;
    const content = t ? t.split("\n").map((line, k) => "BT /F1 18 Tf 72 " + (720 - 24 * k) + " Td (" + line.replace(/[\\()]/g, "\\$&") + ") Tj ET").join("\n") : "0.2 0.4 0.8 rg 100 400 300 200 re f";
    objs[page] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents " + (page + 1) + " 0 R >>";
    objs[page + 1] = "<< /Length " + Buffer.byteLength(content, "latin1") + " >>\nstream\n" + content + "\nendstream";
  });
  let out = "%PDF-1.4\n";
  const offs = [];
  for (let n = 1; n < objs.length; n++) { offs[n] = Buffer.byteLength(out, "latin1"); out += n + " 0 obj\n" + objs[n] + "\nendobj\n"; }
  const xref = Buffer.byteLength(out, "latin1");
  out += "xref\n0 " + objs.length + "\n0000000000 65535 f \n" + offs.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += "trailer\n<< /Size " + objs.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(out, "latin1");
}
