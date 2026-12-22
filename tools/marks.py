# Draws fonts/marks.woff2: the arrows, triangles, stars and crosses that Barlow does not have.
# Without it every phone fills them in from a different font, and some show emoji.
# Needs: pip install fonttools brotli.   Run: python3 tools/marks.py
import math, os
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

def poly(*shapes):
    pen = TTGlyphPen(None)
    for pts in shapes:
        # one winding for every outline, so overlaps add up instead of cutting holes
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))
        pts = pts if area < 0 else pts[::-1]
        pen.moveTo(pts[0])
        for p in pts[1:]: pen.lineTo(p)
        pen.closePath()
    return pen.glyph()

W, CX, CY = 700, 350, 350
def turn(pts, deg):
    a = math.radians(deg); c, s = math.cos(a), math.sin(a)
    return [(round(CX + (x - CX) * c - (y - CY) * s), round(CY + (x - CX) * s + (y - CY) * c)) for x, y in pts]
# a stem and a solid head, cut like the panel lettering
stem, head = [(60, 304), (400, 304), (400, 396), (60, 396)], [(380, 130), (650, 350), (380, 570)]
arrow = lambda deg: poly(turn(stem, deg), turn(head, deg))
tri = lambda deg: poly(turn([(140, 90), (610, 350), (140, 610)], deg))
def ring(r0, r1, n, start=90):
    return [(round(CX + (r0 if i % 2 == 0 else r1) * math.cos(math.radians(start + i * 180 / n))),
             round(CY + (r0 if i % 2 == 0 else r1) * math.sin(math.radians(start + i * 180 / n)))) for i in range(n * 2)]
star = ring(330, 140, 5)
def hollow(outer, inner):
    pen = TTGlyphPen(None)
    for pts in (outer[::-1], inner):
        pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
    return pen.glyph()
bar = [(80, 302), (620, 302), (620, 398), (80, 398)]
glyphs = {
    0x2190: arrow(180), 0x2191: arrow(90), 0x2192: arrow(0), 0x2193: arrow(270), 0x2197: arrow(45),
    0x25B2: tri(90), 0x25B6: tri(0), 0x25BC: tri(270), 0x25C0: tri(180),
    0x25CF: poly(ring(230, 230, 16)), 0x2605: poly(star), 0x2606: hollow(star, ring(230, 98, 5)),
    0x2715: poly(turn(bar, 45), turn(bar, -45)),
}
names = ['.notdef'] + [f'uni{c:04X}' for c in glyphs]
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap({c: f'uni{c:04X}' for c in glyphs})
fb.setupGlyf({'.notdef': poly(bar), **{f'uni{c:04X}': g for c, g in glyphs.items()}})
fb.setupHorizontalMetrics({n: (W, 0) for n in names})
fb.setupHorizontalHeader(ascent=1000, descent=-200)
fb.setupNameTable({'familyName': 'Flightio Marks', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=1000, sTypoDescender=-200, usWinAscent=1000, usWinDescent=200)
fb.setupPost()
fb.font.flavor = 'woff2'
fb.save(os.path.join(os.path.dirname(__file__), '../fonts/marks.woff2'))
