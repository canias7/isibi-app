/** THE DESKTOP APP'S DOWNLOADS (owner, 2026-12-01): gofarther.dev/download/mac and /download/windows send people to the
 * newest public installers, which the desktop build publishes when "publish" is ticked. */
const DOWNLOAD_BASE = "https://github.com/canias7/isibi-app/releases/latest/download/";
export const DOWNLOADS = Object.freeze({
  "/download/mac": DOWNLOAD_BASE + "GoFarther-mac.dmg",
  "/download/windows": DOWNLOAD_BASE + "GoFarther-windows.exe",
});

