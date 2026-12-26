// The permissions, for real, no AI call: typed ask rules (see perms-live-part.mjs).
import { test } from "node:test";
import { permsLive, skip } from "./perms-live-part.mjs";

test("PL1222e: typed ask rules against the same thing written in other ways", { timeout: 900_000, skip }, () => permsLive("typed:ask", 75));
