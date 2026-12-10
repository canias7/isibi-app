/** THE DESKTOP APP'S DOWNLOADS (owner, 2026-12-01): gofarther.dev/download/mac and /download/windows, the short addresses.
 * Since 2026-12-10 they go to gofarther.dev's own latest-redirects (src/coder-desktop-dl.mjs), which serve the installers
 * from our storage, so GitHub never shows in the link. */
export const DOWNLOADS = Object.freeze({
  "/download/mac": "/api/desktop/darwin/universal/dmg/latest/redirect",
  "/download/windows": "/api/desktop/win32/x64/setup/latest/redirect",
});
