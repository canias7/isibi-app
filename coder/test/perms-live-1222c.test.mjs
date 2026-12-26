// The permissions, for real, no AI call: typed deny rules (see perms-live-part.mjs).
import { test } from "node:test";
import { permsLive, skip } from "./perms-live-part.mjs";

test("PL1222c: typed deny rules against the same thing written in other ways", { timeout: 900_000, skip }, () => permsLive("typed:deny", 75));
