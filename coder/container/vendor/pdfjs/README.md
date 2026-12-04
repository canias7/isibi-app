# pdf.js, kept here as plain files

Coder's read tool opens PDFs with these when the computer has no poppler (`../../coder-pdf.mjs`).
They are files, not an installed package, because the agent's code reaches the desktop app over the
air as files (`coder/make-agent-bundle.mjs` leaves `node_modules` out). Nothing is fetched when it runs.

- From: the npm package `pdfjs-dist`, version 6.5.438 (Mozilla, https://github.com/mozilla/pdf.js).
- Licence: Apache-2.0, in `LICENSE`. The character maps in `cmaps/` are Adobe's, under `cmaps/LICENSE`.
- Files, unchanged from the package:
  - `pdf.min.mjs` and `pdf.worker.min.mjs` from `legacy/build/` (the build for Node);
  - `cmaps/` (needed for the text of Chinese, Japanese and Korean PDFs).
- Left out: the page drawing (it needs a canvas), the standard fonts, and the JBIG2 and JPEG 2000
  decoders (`wasm/`), so a scan stored in one of those two forms may be read as text only.

To update: `npm pack pdfjs-dist@<version>`, copy the same files over these, run
`node --test test/pdf-nopoppler-1204.test.mjs` from `coder/`.
