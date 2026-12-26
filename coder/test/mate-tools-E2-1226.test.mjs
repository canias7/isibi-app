// The other rows of mate-tools-E-1226, in the cloud: in a file of their own, so each is short.
import { test } from "node:test";
import { ONE, rows } from "./fixtures/mate-rows.mjs";

test("ME3 in the cloud, every row at Always allow, Ask and Never: done with no card; a card that says what, whose No does nothing and whose Yes does it, once; not done and said so (files, pages, pictures, other Mates)", () => rows(Object.keys(ONE).filter((k) => !k.startsWith("t_ph")).slice(15)));
