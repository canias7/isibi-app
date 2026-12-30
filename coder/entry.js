// WHAT CLOUDFLARE RUNS (wrangler.jsonc, "main"): the app's Worker as it is in worker.js, and one more way in that has no internet address, the
// admin site's door (src/admin-door.mjs, 2026-12-29). Apart from worker.js because "cloudflare:workers" exists only at Cloudflare: the tests
// import worker.js.
//
// WHO CAN REACH `AdminDoor`: a request from the internet always goes to the default export below, whatever its address or headers. A named
// entrypoint is reached only by a Worker of the same Cloudflare account whose own settings bind it ("services", "entrypoint": "AdminDoor").
// Every method of this class can be called over that line, so it has those of the list and nothing else: no helper, no `fetch`.
import { WorkerEntrypoint } from "cloudflare:workers";
import { METHODS } from "./src/admin-door.mjs";

export { default, PlanAccount, Team, TeamRoom } from "./worker.js";

const HOW = (ctx) => ({ later: (p) => ctx.waitUntil(p) });
export class AdminDoor extends WorkerEntrypoint {
  overview(a) { return METHODS.overview(this.env, a); }
  people(a) { return METHODS.people(this.env, a); }
  person(a) { return METHODS.person(this.env, a); }
  block(a) { return METHODS.block(this.env, a, HOW(this.ctx)); }
  unblock(a) { return METHODS.unblock(this.env, a); }
  reports(a) { return METHODS.reports(this.env, a); }
  report(a) { return METHODS.report(this.env, a); }
  reportDone(a) { return METHODS.reportDone(this.env, a); }
  skills(a) { return METHODS.skills(this.env, a); }
  skill(a) { return METHODS.skill(this.env, a); }
  skillFile(a) { return METHODS.skillFile(this.env, a); }
  skillApprove(a) { return METHODS.skillApprove(this.env, a, HOW(this.ctx)); }
  skillChanges(a) { return METHODS.skillChanges(this.env, a, HOW(this.ctx)); }
  skillRefuse(a) { return METHODS.skillRefuse(this.env, a, HOW(this.ctx)); }
  skillDown(a) { return METHODS.skillDown(this.env, a, HOW(this.ctx)); }
  skillCategory(a) { return METHODS.skillCategory(this.env, a); }
  skillFeature(a) { return METHODS.skillFeature(this.env, a); }
  skillNote(a) { return METHODS.skillNote(this.env, a); }
  skillCheck(a) { return METHODS.skillCheck(this.env, a); }
  senderBlock(a) { return METHODS.senderBlock(this.env, a); }
  senderUnblock(a) { return METHODS.senderUnblock(this.env, a); }
  skillsStop(a) { return METHODS.skillsStop(this.env, a); }
  skillsOpen(a) { return METHODS.skillsOpen(this.env, a); }
  history(a) { return METHODS.history(this.env, a); }
  note(a) { return METHODS.note(this.env, a); }
}
