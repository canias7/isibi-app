"""Copies an open-licensed (SIL OFL) font under a new family name.
Usage: python3 rename.py SRC.ttf OUT.ttf "Family" "Style" """
import sys
from fontTools.ttLib import TTFont
src, out, fam, sty = sys.argv[1:5]
f = TTFont(src)
n = f['name']
ps = (fam + '-' + sty).replace(' ', '')
for rec in list(n.names):
    if rec.nameID in (16, 17, 21, 22, 25): n.removeNames(nameID=rec.nameID)
for nid, val in {1: fam, 2: sty, 3: ps + ';1.0', 4: f'{fam} {sty}', 6: ps}.items():
    n.setName(val, nid, 3, 1, 0x409); n.setName(val, nid, 1, 0, 0)
f.save(out)
