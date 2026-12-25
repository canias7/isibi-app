// WHAT A TEAM SHARES, CHECKED (2026-12-25): a connector (its name and address; each person signs in to it themselves, so no sign-in is
// ever shared) and a skill (its name, when to use it, and what it says).
import { cleanSkill } from "./coder-plugins.mjs";

export const SHARED_MAX = 50;
const line = (v, n) => String(v || "").replace(/[\p{Cc}\p{Cf}]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, n);
export function cleanConnector(b) {
  const name = line(b.name, 60);
  if (!name) return { error: "Give the connector a name." };
  let u; try { u = new URL(String(b.url || "").trim()); } catch { return { error: "Give the connector’s address, starting with https://." }; }
  // (Nothing secret in what everybody in the team can read.)
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || !u.hostname.includes(".") || u.href.length > 500) return { error: "Give the connector’s plain address, starting with https://. Each person signs in to it themselves." };
  return { name, url: u.href };
}
export function cleanTeamSkill(b) {
  const s = cleanSkill({ name: String(b.name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60), description: b.description, body: b.body });
  return s && String(b.description || "").trim() ? { name: s.name, description: s.description, body: s.body } : { error: "A skill needs a name, when to use it, and what it says." };
}
