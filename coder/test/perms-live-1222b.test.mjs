// The permissions, for real, no AI call: special and folder (see perms-live-part.mjs).
import { test } from "node:test";
import { permsLive, skip } from "./perms-live-part.mjs";

test("PL1222b: the special rows, reading outside, a folder's own settings and full rule lists", { timeout: 900_000, skip }, () => permsLive("special,folder", 134));
