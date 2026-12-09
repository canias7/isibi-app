// CODER'S OWN PLUGIN MARKETPLACE (owner, 2026-12-09): served by the Worker at /plugins/marketplace.json on every copy
// (gofarther.dev, test., jessica.), so the Plugins page's default marketplace is ours, added by that URL. The list is
// static data kept beside this file (gofarther-marketplace.json); each plugin keeps its maker's own source.
import data from "./gofarther-marketplace.json" with { type: "json" };

export const MARKETPLACE_PATH = "/plugins/marketplace.json";
export const MARKETPLACE_NAME = "gofarther";
export const MARKETPLACE = data;

export function serveMarketplace(request) {
  const body = request && request.method === "HEAD" ? null : JSON.stringify(data);
  return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" } });
}
