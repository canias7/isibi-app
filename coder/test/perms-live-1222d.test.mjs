// The permissions, for real, no AI call: rows and git in Auto (see perms-live-part.mjs).
import { test } from "node:test";
import { permsLive, skip } from "./perms-live-part.mjs";

test("PL1222d: every command row and the git rows, at every value, in Auto", { timeout: 900_000, skip }, () => permsLive("rows:auto,git:auto", 90));
