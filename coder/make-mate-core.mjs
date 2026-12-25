// The page's copy of container/mate-core.mjs (what Mates share), at public/mate-core.js: `node make-mate-core.mjs` from coder/ after
// changing it. A test says when the two differ (test/mate-groups-1225.test.mjs).
import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const at = (f) => fileURLToPath(new URL(f, import.meta.url));
copyFileSync(at("container/mate-core.mjs"), at("public/mate-core.js"));
