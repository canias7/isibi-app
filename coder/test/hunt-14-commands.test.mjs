// A FILE READ OR MADE BY A COMMAND goes by Read files and Write files whichever program does it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { commandRows } from "../container/mate-commands.mjs";

const ROWS = {
  "markitdown report.pdf": "t_read", "markitdown a.docx -o a.md": "t_read t_write", "markitdown < a.pdf": "t_read", "docx2txt a.docx -": "t_read", "docx2txt a.docx a.txt": "t_read t_write",
  "pandoc a.md -o a.pdf": "t_read t_write", "pandoc -f docx -t plain a.docx": "t_read", "jq . a.json": "t_read", "jq -r '.items[]' a.json": "t_read", "zcat a.gz": "t_read", "paste a.txt b.txt": "t_read", "comm a.txt b.txt": "t_read", "column -t -s, a.csv": "t_read",
  "unzip -l a.zip": "t_read", "unzip -p a.zip b.txt": "t_read", "unzip a.zip": "t_write", "unzip -o a.zip -d out": "t_write", "unzip -d /tmp/list a.zip": "t_write",
  "tar -C out -xf a.tar": "t_write", "tar xzf a.tgz": "t_write", "tar -f a.tar --extract": "t_write", "tar -tf a.tar": "", "tar --exclude=x -tf a.tar": "",
  // Nothing of a file: these read what another command says.
  "date | jq .": "", "echo '{}' | jq -r .a": "", "markitdown --help": "", "pandoc --version": "", "ls | column -t": "", "jq -n '{a: 1}'": "", "date | jq --arg a b .x": "",
};
test("each program that reads or makes a file is under its row, and one that touches none is not", () => {
  for (const [c, want] of Object.entries(ROWS)) assert.equal(commandRows("bash", c).sort().join(" "), want, c);
});
