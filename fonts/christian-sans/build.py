"""Builds Christian Sans, a clean geometric monoline font. Run: python3 build.py"""
import math, os
from shapely.geometry import LineString, Point
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

S = 45  # half the stroke width
HERE = os.path.dirname(os.path.abspath(__file__))

def arc(cx, cy, rx, ry, a0, a1, n=48):
    return [(cx + rx*math.cos(math.radians(a0+(a1-a0)*i/n)), cy + ry*math.sin(math.radians(a0+(a1-a0)*i/n))) for i in range(n+1)]
def ell(cx, cy, rx, ry): return arc(cx, cy, rx, ry, 0, 360, 96)
def dot(x, y): return ("dot", x, y)

def S_shape(cx, top, bot, rx):
    ry = (top - bot) / 4
    return [arc(cx, top-ry, rx, ry, 20, 270) + arc(cx, bot+ry, rx*1.04, ry, 90, -160)]

X, C, A = 455, 655, 675
G = {
 'o': (580, [ell(290,250,205,205)]),
 'c': (540, [arc(290,250,205,205,45,315)]),
 'e': (580, [arc(290,250,205,205,0,330), [(85,250),(495,250)]]),
 'a': (580, [ell(290,250,205,205), [(495,X),(495,S)]]),
 'd': (580, [ell(290,250,205,205), [(495,A),(495,S)]]),
 'b': (580, [ell(290,250,205,205), [(85,A),(85,S)]]),
 'p': (580, [ell(290,250,205,205), [(85,X),(85,-155)]]),
 'q': (580, [ell(290,250,205,205), [(495,X),(495,-155)]]),
 'g': (580, [ell(290,250,205,205), [(495,X),(495,-60)] + arc(290,-60,205,95,0,-180)[1:]]),
 'l': (170, [[(85,A),(85,S)]]),
 'i': (170, [[(85,X),(85,S)], dot(85,610)]),
 'j': (170, [[(85,X),(85,-155)], dot(85,610)]),
 'h': (550, [[(85,A),(85,S)], arc(275,265,190,190,180,0) + [(465,S)]]),
 'n': (550, [[(85,X),(85,S)], arc(275,265,190,190,180,0) + [(465,S)]]),
 'm': (730, [[(85,X),(85,S)], arc(225,315,140,140,180,0)+[(365,S)], arc(505,315,140,140,180,0)+[(645,S)]]),
 'u': (550, [[(465,X),(465,S)], [(85,X)] + arc(275,235,190,190,180,360)]),
 'r': (380, [[(85,X),(85,S)], arc(275,265,190,190,180,75)]),
 't': (360, [[(170,620),(170,S)], [(60,X),(300,X)]]),
 'f': (380, [[(170,S)] + arc(300,540,130,130,180,45), [(60,X),(320,X)]]),
 'k': (520, [[(85,A),(85,S)], [(440,X),(85,180)], [(200,270),(460,S)]]),
 'v': (520, [[(60,X),(260,S),(460,X)]]),
 'w': (700, [[(60,X),(205,S),(350,X),(495,S),(640,X)]]),
 'x': (510, [[(75,X),(435,S)], [(435,X),(75,S)]]),
 'y': (520, [[(60,X),(260,S)], [(460,X),(160,-155)]]),
 'z': (520, [[(80,X),(430,X),(80,S),(440,S)]]),
 's': (540, S_shape(270, X, S, 160)),
 'A': (660, [[(60,S),(330,C),(600,S)], [(165,250),(495,250)]]),
 'B': (580, [[(85,C),(85,S)], [(85,C),(300,C)] + arc(300,500,155,155,90,-90) + [(85,345)], [(85,345),(320,345)] + arc(320,195,150,150,90,-90) + [(85,S)]]),
 'C': (700, [arc(370,350,290,305,45,315)]),
 'D': (700, [[(85,C),(85,S)], [(85,C),(330,C)] + arc(330,350,290,305,90,-90) + [(85,S)]]),
 'E': (570, [[(500,C),(85,C),(85,S),(500,S)], [(85,350),(440,350)]]),
 'F': (550, [[(500,C),(85,C),(85,S)], [(85,350),(440,350)]]),
 'G': (730, [arc(370,350,290,305,40,360), [(660,350),(420,350)]]),
 'H': (660, [[(85,C),(85,S)], [(575,C),(575,S)], [(85,350),(575,350)]]),
 'I': (170, [[(85,C),(85,S)]]),
 'J': (510, [[(420,C),(420,220)] + arc(250,220,170,170,0,-180)]),
 'K': (580, [[(85,C),(85,S)], [(520,C),(85,250)], [(230,385),(540,S)]]),
 'L': (520, [[(85,C),(85,S),(480,S)]]),
 'M': (760, [[(85,S),(85,C),(380,150),(675,C),(675,S)]]),
 'N': (660, [[(85,S),(85,C),(575,S),(575,C)]]),
 'O': (760, [ell(380,350,315,305)]),
 'P': (560, [[(85,C),(85,S)], [(85,C),(320,C)] + arc(320,490,165,165,90,-90) + [(85,325)]]),
 'Q': (760, [ell(380,350,315,305), [(480,190),(680,0)]]),
 'R': (580, [[(85,C),(85,S)], [(85,C),(320,C)] + arc(320,490,165,165,90,-90) + [(85,325)], [(300,325),(540,S)]]),
 'S': (640, S_shape(320, C, S, 230)),
 'T': (600, [[(40,C),(560,C)], [(300,C),(300,S)]]),
 'U': (660, [[(85,C),(85,290)] + arc(330,290,245,245,180,360) + [(575,C)]]),
 'V': (660, [[(50,C),(330,S),(610,C)]]),
 'W': (900, [[(50,C),(250,S),(450,C),(650,S),(850,C)]]),
 'X': (620, [[(75,C),(545,S)], [(545,C),(75,S)]]),
 'Y': (620, [[(60,C),(310,350),(560,C)], [(310,350),(310,S)]]),
 'Z': (630, [[(85,C),(535,C),(85,S),(545,S)]]),
 'zero': (600, [ell(300,350,240,305)]),
 'one': (380, [[(90,540),(240,C),(240,S)]]),
 'two': (580, [arc(290,470,185,185,160,-40) + [(85,S),(500,S)]]),
 'three': (560, [arc(285,500,155,155,150,-90), arc(285,195,160,160,90,-150)]),
 'four': (600, [[(430,S),(430,C),(60,200),(540,200)]]),
 'five': (580, [[(480,C),(140,C),(115,370)] + arc(290,215,190,180,145,-150)]),
 'six': (600, [ell(300,215,175,175), [(440,C),(155,290)]]),
 'seven': (560, [[(80,C),(500,C),(220,S)]]),
 'eight': (580, [ell(290,510,145,145), ell(290,200,165,165)]),
 'nine': (600, [ell(300,485,175,175), [(445,410),(160,S)]]),
 'space': (260, []),
 'period': (170, [dot(85,S)]),
 'comma': (180, [[(95,S),(65,-90)]]),
 'exclam': (170, [[(85,C),(85,240)], dot(85,S)]),
 'question': (500, [arc(250,500,155,155,150,-90) + [(250,240)], dot(250,S)]),
 'hyphen': (360, [[(60,300),(300,300)]]),
 'quotesingle': (170, [[(85,C),(85,500)]]),
 'colon': (170, [dot(85,S), dot(85,400)]),
 'slash': (400, [[(60,-100),(340,700)]]),
}
CMAP = {ord(k): k for k in G if len(k) == 1}
CMAP.update({ord(c): n for c, n in {'0':'zero','1':'one','2':'two','3':'three','4':'four','5':'five','6':'six','7':'seven','8':'eight','9':'nine',' ':'space','.':'period',',':'comma','!':'exclam','?':'question','-':'hyphen',"'":'quotesingle',':':'colon','/':'slash'}.items()})

def outline(strokes):
    parts = []
    for st in strokes:
        if isinstance(st, tuple): parts.append(Point(st[1], st[2]).buffer(S*1.2, 16))
        else: parts.append(LineString(st).buffer(S, 16, cap_style=1, join_style=1))
    if not parts: return []
    geo = unary_union(parts).simplify(0.6)
    return list(getattr(geo, 'geoms', [geo]))

def draw(polys):
    pen = TTGlyphPen(None)
    for p in polys:
        p = orient(p, sign=-1.0)  # TrueType: outside clockwise
        for ring in [p.exterior, *p.interiors]:
            pts = [(round(x), round(y)) for x, y in list(ring.coords)[:-1]]
            pen.moveTo(pts[0]); [pen.lineTo(q) for q in pts[1:]]; pen.closePath()
    return pen.glyph()

order = ['.notdef'] + list(G)
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(CMAP)
glyphs = {'.notdef': draw(outline([[(60,0),(440,0),(440,700),(60,700),(60,0)]]))}
metrics = {'.notdef': (500, 0)}
for n, (w, st) in G.items():
    glyphs[n] = draw(outline(st)); metrics[n] = (w + 40, 0)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics({n: (w, glyphs[n].xMin if hasattr(glyphs[n], 'xMin') and glyphs[n].numberOfContours else 0) for n, (w, _) in metrics.items()})
fb.setupHorizontalHeader(ascent=900, descent=-250)
fb.setupNameTable({'familyName': 'Christian Sans', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-250, usWinAscent=900, usWinDescent=250, sxHeight=500, sCapHeight=700)
fb.setupPost()
fb.save(os.path.join(HERE, 'ChristianSans-Regular.ttf'))
print('saved', len(G), 'glyphs')
