// A skill the person starts by name, whose name has a hyphen, an underscore or a space: Mate could not load it at all.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gloopySkillText } from "../container/gloopy-agent.mjs";

test("a skill used only when it is named loads whatever signs its name has", () => {
  for (const name of ["weekly-report", "weekly_report", "weekly report", "c++ (tips)", "notes.v2", "team:weekly-report", "informe-añual"]) {
    const list = [{ name, body: "Do the steps.", asked: true }], said = name.split(":").pop();
    assert.match(gloopySkillText(list, name, "", "please run /" + said + " now").text || "", /Do the steps\./, name);
    assert.match(gloopySkillText(list, name, "", "please tidy my inbox").error || "", /only when the owner names it/, name);
  }
});

test("a name is matched as it is written, not as a pattern", () => {
  assert.ok(gloopySkillText([{ name: "a.b", body: "x", asked: true }], "a.b", "", "run axb").error);
});
