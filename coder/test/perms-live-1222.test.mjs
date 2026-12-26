// The permissions, for real, no AI call: rows and git in Manual (see perms-live-part.mjs).
import { test } from "node:test";
import { permsLive, skip } from "./perms-live-part.mjs";

test("PL1222: every command row and the git rows, at every value, in Manual", { timeout: 900_000, skip }, () => permsLive("rows:default,git:default", 92));
