// A QR CODE FOR REMOTE CONTROL (2026-12-10): the status panel shows one that opens the chat in the phone app. The QR is only a
// shortcut, not a key: the phone must be signed in to the same account. Byte mode, error correction L, versions 1 to 10,
// the best of the eight masks. No outside code: `window.CoderQR.matrix(text)` and `window.CoderQR.svg(text)`.
(function () {
  'use strict';
  // [total codewords, EC codewords per block, [blocks, data codewords per block]...] for level L, versions 1..10.
  const L = [null, [26, 7, [[1, 19]]], [44, 10, [[1, 34]]], [70, 15, [[1, 55]]], [100, 20, [[1, 80]]], [134, 26, [[1, 108]]],
    [172, 18, [[2, 68]]], [196, 20, [[2, 78]]], [242, 24, [[2, 97]]], [292, 30, [[2, 116]]], [346, 18, [[2, 68], [2, 69]]]];
  const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = new Array(512), LOG = new Array(256);
  (function () { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
  const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
  function ecOf(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); } g = ng; }
    const r = data.concat(new Array(n).fill(0));
    for (let i = 0; i < data.length; i++) { const c = r[i]; if (c) for (let j = 1; j < g.length; j++) r[i + j] ^= mul(g[j], c); }
    return r.slice(data.length);
  }
  const utf8 = (s) => Array.from(unescape(encodeURIComponent(String(s))), (c) => c.charCodeAt(0));
  function codewords(bytes) {
    let v = 1;
    for (; v <= 10; v++) { const dataCap = L[v][0] - L[v][1] * L[v][2].reduce((n, b) => n + b[0], 0); if (4 + (v < 10 ? 8 : 16) + 8 * bytes.length <= dataCap * 8) break; }
    if (v > 10) throw new Error('too long for a QR code');
    const [total, ecn, groups] = L[v];
    const blocks = []; groups.forEach(([n, d]) => { for (let i = 0; i < n; i++) blocks.push(d); });
    const cap = total - ecn * blocks.length;
    const bits = [];
    const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, cap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let k = 0; data.length < cap; k++) data.push(k % 2 ? 0x11 : 0xec);
    const dBlocks = [], eBlocks = []; let at = 0;
    for (const n of blocks) { const d = data.slice(at, at + n); at += n; dBlocks.push(d); eBlocks.push(ecOf(d, ecn)); }
    const out = [];
    for (let i = 0; i < Math.max(...blocks); i++) for (const d of dBlocks) if (i < d.length) out.push(d[i]);
    for (let i = 0; i < ecn; i++) for (const e of eBlocks) out.push(e[i]);
    return { v, out };
  }
  const bch = (val, poly, len) => { let x = val << len; const top = Math.floor(Math.log2(poly)); while (x && Math.floor(Math.log2(x)) >= top) x ^= poly << (Math.floor(Math.log2(x)) - top); return (val << len) | x; };
  const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  function build(v, words, mask) {
    const n = 17 + 4 * v;
    const m = Array.from({ length: n }, () => new Array(n).fill(null));
    const fixed = (r, c, on) => { m[r][c] = on ? 1 : 0; };
    const finder = (r0, c0) => { for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) { const rr = r0 + r, cc = c0 + c; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue; const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)); fixed(rr, cc, on); } };
    finder(0, 0); finder(0, n - 7); finder(n - 7, 0);
    for (let i = 8; i < n - 8; i++) { fixed(6, i, i % 2 === 0); fixed(i, 6, i % 2 === 0); }
    const al = ALIGN[v];
    for (const r of al) for (const c of al) { const k = al.length - 1; if ((r === al[0] && c === al[0]) || (r === al[0] && c === al[k]) || (r === al[k] && c === al[0])) continue; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) fixed(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1); }
    // Format (level L = 01) and, from version 7, version bits.
    const fmt = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412;
    const fb = (i) => (fmt >> i) & 1;
    for (let i = 0; i <= 5; i++) fixed(i, 8, fb(i));
    fixed(7, 8, fb(6)); fixed(8, 8, fb(7)); fixed(8, 7, fb(8));
    for (let i = 9; i < 15; i++) fixed(8, 14 - i, fb(i));
    for (let i = 0; i < 8; i++) fixed(8, n - 1 - i, fb(i));
    for (let i = 8; i < 15; i++) fixed(n - 15 + i, 8, fb(i));
    fixed(n - 8, 8, 1);
    if (v >= 7) { const vb = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = (vb >> i) & 1; fixed(Math.floor(i / 3), n - 11 + (i % 3), b); fixed(n - 11 + (i % 3), Math.floor(i / 3), b); } }
    const bits = []; words.forEach((w) => { for (let i = 7; i >= 0; i--) bits.push((w >> i) & 1); });
    let k = 0, up = true;
    for (let c = n - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let i = 0; i < n; i++) {
        const r = up ? n - 1 - i : i;
        for (const cc of [c, c - 1]) { if (m[r][cc] !== null) continue; let b = k < bits.length ? bits[k] : 0; k++; if (MASKS[mask](r, cc)) b ^= 1; m[r][cc] = b; }
      }
      up = !up;
    }
    return m;
  }
  function penalty(m) {
    const n = m.length; let p = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { let run = 1; for (let j = 1; j < n; j++) { const a = pass ? m[j][i] : m[i][j], b = pass ? m[j - 1][i] : m[i][j - 1]; if (a === b) { run++; if (j === n - 1 && run >= 5) p += run - 2; } else { if (run >= 5) p += run - 2; run = 1; } } }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const s = m[i][j] + m[i + 1][j] + m[i][j + 1] + m[i + 1][j + 1]; if (s === 0 || s === 4) p += 3; }
    let dark = 0; m.forEach((row) => row.forEach((x) => { dark += x; }));
    p += Math.floor(Math.abs(dark * 100 / (n * n) - 50) / 5) * 10;
    return p;
  }
  function matrix(text) {
    const { v, out } = codewords(utf8(text));
    let best = null, bestP = Infinity;
    for (let mask = 0; mask < 8; mask++) { const m = build(v, out, mask); const p = penalty(m); if (p < bestP) { bestP = p; best = m; } }
    return best;
  }
  function svg(text, px) {
    const m = matrix(text), n = m.length, q = 4, size = n + 2 * q;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + ' ' + size + '" width="' + (px || 200) + '" height="' + (px || 200) + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + size + '" height="' + size + '" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  const api = { matrix, svg };
  if (typeof window !== 'undefined') window.CoderQR = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
