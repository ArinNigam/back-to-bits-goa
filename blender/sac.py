"""Student Activity Centre (SAC), BITS Pilani K K Birla Goa Campus.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/sac.py

Local frame: +X = 8.55 degrees north of east, +Y = north-ish (towards the courts and the cricket ground).
Footprint: OSM w360813949; roof shapes measured on the January 2026 satellite picture and the official
panorama. Ground floor +0.45 m, first floor +4.65 m, second floor +8.85 m.

Which room is on which floor is the owner's memory of the building (an alumnus), and it beats the older notes:

  GROUND   squash court behind the door at the back of the stair hall (north-east block), carrom room and
           prayer room in the east hall, badminton in the west hall, dance hall and fest store on the north side
  FIRST    snooker / pool room directly above the squash court, gymnasium in the east hall, roof top view
  SECOND   table tennis at the top of the east hall, reached by the second pair of stair flights

  west hall   badminton, ridge east-west                    x -44 .. -5     y -19 .. 8.5
  spine       foyer (two floors high), stair tower behind   x  -5 .. 4.5    y -14 .. 24.9   (tower: y 11 .. 24.9)
  east hall   carrom + prayer / gym / table tennis          x 4.5 .. 22     y -14 .. 14
  north-east  passage, squash below snooker, roof top       x 4.5 .. 29.6   y 3.5 .. 24.9   (squash: x 4.5 .. 17.1, y 16.7 .. 24.9)
  north       fest store, music room (the old squash block: a guess), dance hall    x -44 .. -5     y 8.5 .. 28
  terrace     red paving looking at the cricket ground, outside the north-east corner
"""
import sys, os, math, random, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bgr import *

reset()
b = Builder('sac')
R = random.Random(7)
GF, FF = 0.45, 4.65
ST = 4.2                              # one storey
SF = FF + ST                          # second floor
TERR = json.load(open(os.path.join(HERE, 'footprints', 'sac_terrain.json')))


def ground(x, y):
    """terrain height relative to the pad (bilinear on the 1 m samples taken from the game)"""
    fx, fy = x - TERR['x0'], y - TERR['y0']
    h = TERR['h']
    i, j = max(0, min(len(h[0]) - 2, int(fx))), max(0, min(len(h) - 2, int(fy)))
    u, v = fx - i, fy - j
    return (h[j][i] * (1 - u) + h[j][i + 1] * u) * (1 - v) + (h[j + 1][i] * (1 - u) + h[j + 1][i + 1] * u) * v


# ------------------------------------------------------------------------------------------ materials
CR = b.mat('plaster_cream', '#F0E1C8')
TRIM = b.mat('plaster_trim', '#8A6A62')
ROOFW = b.mat('corrugated_roof', '#F1EDE2')
TILED = b.mat('rooftile_dark', 'tile_dark')
TILER = b.mat('rooftile_red', '#B9473C')
PAV = b.mat('paver_fore', '#AE8F84')
PAVR = b.mat('paver_terrace', '#B5654F')
STEP = b.mat('stone_step', '#C9B796', rough=0.7)
REDST = b.mat('stone_red', 'stone_red', rough=0.6)
CON = b.mat('concrete_plain', 'concrete')
WH = b.mat('metal_white', '#F1F0EA', rough=0.5)
BAR = b.mat('metal_grille', '#D9D8D0', rough=0.5)
GL = b.mat('glass_win', '#54707C', alpha=0.32, two_sided=True)
DK = b.mat('metal_dark', '#26272A', rough=0.5)
# interiors
ST1 = b.mat('stone_foyer', '#75705E', rough=0.35)
ST2 = b.mat('stone_foyer_dark', '#5C594B', rough=0.35)
ST3 = b.mat('stone_foyer_light', '#8A8673', rough=0.35)
STR = b.mat('stone_stripe', '#A8622F', rough=0.4)
SKIRT = b.mat('stone_skirt', '#5F5D55', rough=0.5)
LED = b.mat('emit_led', '#F6F8FF', emit=1.5)
BLK = b.mat('metal_black', '#1D1E20', rough=0.45)
SEATW = b.mat('plastic_white', '#EDEBE3', rough=0.55)
DOOR = b.mat('wood_door_cream', '#EDE4CE', rough=0.6)
PAPER = b.mat('paper_white', '#F5F3EC', rough=0.9)
CARD = b.mat('fabric_card', '#B08A5B', rough=0.95)
CEIL = b.mat('concrete_ceiling', '#DAD6CA')
PEACH = b.mat('plaster_peach', '#F0C7AE')
STL = b.mat('metal_steel', '#AEB4B8', rough=.35)
PAINT = {k: b.mat('paint_' + k, c, rough=0.75) for k, c in dict(
    red='#C22A2E', blue='#2468B4', yellow='#F0C02E', green='#2F9A52', orange='#E2702A', pink='#D9709A', brown='#7A4A2E').items()}


# ------------------------------------------------------------------------------------------ walls
def cells(L, z0, z1, ops):
    """Split the rectangle (0..L, z0..z1) minus the openings into solid cells (s0, s1, za, zb)."""
    ss = sorted({0.0, L, *[min(L, max(0.0, o['s'])) for o in ops], *[min(L, max(0.0, o['s'] + o['w'])) for o in ops]})
    raw = []
    for s0, s1 in zip(ss, ss[1:]):
        if s1 - s0 < 1e-5:
            continue
        hit = sorted((max(z0, o['z0']), min(z1, o['z1'])) for o in ops if o['s'] < s1 - 1e-5 and o['s'] + o['w'] > s0 + 1e-5)
        z = z0
        spans = []
        for a, c in hit:
            if a > z + 1e-5:
                spans.append((z, a))
            z = max(z, c)
        if z < z1 - 1e-5:
            spans.append((z, z1))
        raw.append([s0, s1, spans])
    out = []
    for r in raw:                                  # merge neighbours with identical spans
        if out and out[-1][2] == r[2] and abs(out[-1][1] - r[0]) < 1e-6:
            out[-1][1] = r[1]
        else:
            out.append(r)
    return [(s0, s1, za, zb) for s0, s1, spans in out for za, zb in spans]


def W(m, a, c, z0, z1, ops=(), t=0.25, collide=True, frame=None, glass=None, name='w', cap=True, ends=True):
    """Wall from a to c. Openings use ABSOLUTE heights: dict(s, w, z0, z1, kind='window'|'gap', nx, nz, bars)."""
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))
    ops = list(ops)
    h = t / 2
    with b.at((a[0], a[1], 0), ang):
        for s0, s1, za, zb in cells(L, z0, z1, ops):
            b.quad(m, (s0, -h, za), (s1, -h, za), (s1, -h, zb), (s0, -h, zb), face=(0, -1, 0))
            b.quad(m, (s0, h, za), (s1, h, za), (s1, h, zb), (s0, h, zb), face=(0, 1, 0))
        if cap:
            b.quad(m, (0, -h, z1), (L, -h, z1), (L, h, z1), (0, h, z1), face=(0, 0, 1))
        if ends:
            b.quad(m, (0, -h, z0), (0, h, z0), (0, h, z1), (0, -h, z1), face=(-1, 0, 0))
            b.quad(m, (L, -h, z0), (L, h, z0), (L, h, z1), (L, -h, z1), face=(1, 0, 0))
        for o in ops:
            s0, s1, za, zb = o['s'], o['s'] + o['w'], o['z0'], o['z1']
            b.quad(m, (s0, -h, za), (s0, h, za), (s0, h, zb), (s0, -h, zb), face=(1, 0, 0))
            b.quad(m, (s1, -h, za), (s1, h, za), (s1, h, zb), (s1, -h, zb), face=(-1, 0, 0))
            b.quad(m, (s0, -h, zb), (s1, -h, zb), (s1, h, zb), (s0, h, zb), face=(0, 0, -1))
            if o.get('kind', 'window') == 'window':
                b.quad(m, (s0, -h, za), (s1, -h, za), (s1, h, za), (s0, h, za), face=(0, 0, 1))
                glaze(o, frame or WH, glass or GL)
        if collide:                                 # windows stay solid, gaps and doors do not
            for s0, s1, za, zb in cells(L, z0, z1, [o for o in ops if o.get('kind', 'window') != 'window']):
                b.collider_box(((s0 + s1) / 2, 0, (za + zb) / 2), ((s1 - s0) / 2, h, (zb - za) / 2), name=name)


def glaze(o, frame, glass, y=0.0):
    s0, s1, za, zb = o['s'], o['s'] + o['w'], o['z0'], o['z1']
    f = 0.055
    for lo, hi in (((s0, za), (s1, za + f)), ((s0, zb - f), (s1, zb)), ((s0, za), (s0 + f, zb)), ((s1 - f, za), (s1, zb))):
        b.box(frame, (lo[0], y - 0.035, lo[1]), (hi[0], y + 0.035, hi[1]))
    nx, nz = o.get('nx', 2), o.get('nz', 2)
    for i in range(1, nx):
        x = s0 + (s1 - s0) * i / nx
        b.box(frame, (x - 0.022, y - 0.03, za), (x + 0.022, y + 0.03, zb), skip='zZ')
    for i in range(1, nz):
        z = za + (zb - za) * i / nz
        b.box(frame, (s0, y - 0.028, z - 0.022), (s1, y + 0.028, z + 0.022), skip='xX')
    if glass:
        b.quad(glass, (s0, y, za), (s1, y, za), (s1, y, zb), (s0, y, zb))
    if o.get('bars'):
        n = max(2, int((zb - za) / 0.16))
        for i in range(1, n):
            z = za + (zb - za) * i / n
            b.tube(BAR, (s0, y - 0.09, z), (s1, y - 0.09, z), 0.009, 4)


def L_(m, a, c, z0, z1, ops=(), off=0.137, name=None):
    """Painted lining of the wall a->c on its LEFT side (interiors get their own colour this way)."""
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))
    with b.at((a[0], a[1], 0), ang):
        for s0, s1, za, zb in cells(L, z0, z1, list(ops)):
            b.quad(m, (s0, off, za), (s1, off, za), (s1, off, zb), (s0, off, zb), face=(0, 1, 0))


def flip(ops, L):
    """the same openings for a wall walked in the opposite direction"""
    return [dict(o, s=L - o['s'] - o['w']) for o in ops]


def skirt(m, a, c, z0, h=0.14, gaps=(), off=0.15):
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))
    with b.at((a[0], a[1], 0), ang):
        for s0, s1, za, zb in cells(L, z0, z0 + h, [dict(s=s, w=w, z0=z0, z1=z0 + h) for s, w in gaps]):
            b.quad(m, (s0, off, za), (s1, off, za), (s1, off, zb), (s0, off, zb), face=(0, 1, 0))
            b.quad(m, (s0, off - 0.02, zb), (s1, off - 0.02, zb), (s1, off, zb), (s0, off, zb), face=(0, 0, 1))


def flat(m, x0, y0, x1, y1, z, up=1, uvk=1.0):
    b.quad(m, (x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z), face=(0, 0, up),
           uv=[(x0 * uvk, y0 * uvk), (x1 * uvk, y0 * uvk), (x1 * uvk, y1 * uvk), (x0 * uvk, y1 * uvk)])


def slope(m, under, x0, x1, ya, za, yb, zb, th=0.14, trim=None, collide=True, name='roof'):
    """One roof plane between y=ya (height za) and y=yb (height zb), x0..x1: top sheet, underside, edges."""
    ln = math.hypot(yb - ya, zb - za)
    # corrugations and tile courses run down the slope: u along the eave, v up the slope
    b.quad(m, (x0, ya, za), (x1, ya, za), (x1, yb, zb), (x0, yb, zb), uv=[(x0, 0), (x1, 0), (x1, ln), (x0, ln)], face=(0, 0, 1))
    b.quad(under, (x0, ya, za - th), (x1, ya, za - th), (x1, yb, zb - th), (x0, yb, zb - th), uv=[(x0, 0), (x1, 0), (x1, ln), (x0, ln)], face=(0, 0, -1))
    tm = trim or under
    sg = 1 if ya > yb else -1
    b.quad(tm, (x0, ya, za - th), (x1, ya, za - th), (x1, ya, za), (x0, ya, za), face=(0, sg, 0))
    for x, fx in ((x0, -1), (x1, 1)):
        b.quad(tm, (x, ya, za - th), (x, yb, zb - th), (x, yb, zb), (x, ya, za), face=(fx, 0, 0))
    if collide:
        b.collider_ramp(((x0 + x1) / 2, ya, za), ((x0 + x1) / 2, yb, zb), x1 - x0, th, name=name)


# ------------------------------------------------------------------------------------------ small parts
def ring(m, c, r, axis='y', n=12, th=0.012, r2=None):
    """thin hoop (fan cage, wheel, plate edge) in the plane normal to `axis`"""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        u, v = r * math.cos(a), (r2 or r) * math.sin(a)
        pts.append((c[0] + u, c[1], c[2] + v) if axis == 'y' else (c[0], c[1] + u, c[2] + v) if axis == 'x' else (c[0] + u, c[1] + v, c[2]))
    for i in range(n):
        b.tube(m, pts[i], pts[(i + 1) % n], th, 3)


def disc(m, c, r, axis, th, n=12, cap_m=None):
    """solid wheel / plate with its axis along x or y"""
    p = lambda a, d: (c[0] + d, c[1] + r * math.cos(a), c[2] + r * math.sin(a)) if axis == 'x' else (c[0] + r * math.cos(a), c[1] + d, c[2] + r * math.sin(a))
    A = [2 * math.pi * i / n for i in range(n)]
    f = (1, 0, 0) if axis == 'x' else (0, 1, 0)
    b.poly(cap_m or m, [p(a, th / 2) for a in A], face=f)
    b.poly(cap_m or m, [p(a, -th / 2) for a in A], face=tuple(-v for v in f))
    for i in range(n):
        a0, a1 = A[i], A[(i + 1) % n]
        am = (a0 + a1) / 2 if i < n - 1 else (a0 + 2 * math.pi) / 2
        nrm = (0, math.cos(am), math.sin(am)) if axis == 'x' else (math.cos(am), 0, math.sin(am))
        b.quad(m, p(a0, -th / 2), p(a1, -th / 2), p(a1, th / 2), p(a0, th / 2), face=nrm)


SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc'}


def digit(ch, w, h, m):
    """block digit in the x-z plane, facing -Y, lower left corner at the origin"""
    t = w * 0.26
    q = lambda x0, z0, x1, z1: b.quad(m, (x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1), face=(0, -1, 0))
    H = h / 2
    if ch == '1':
        q(w * .38, 0, w * .38 + t, h); q(w * .16, h - t * 1.5, w * .38, h - t * .5); q(w * .1, 0, w * .9, t * .8)
        return
    for s in SEG[ch]:
        if s == 'a': q(0, h - t, w, h)
        if s == 'd': q(0, 0, w, t)
        if s == 'g': q(0, H - t / 2, w, H + t / 2)
        if s == 'b': q(w - t, H, w, h)
        if s == 'c': q(w - t, 0, w, H)
        if s == 'e': q(0, 0, t, H)
        if s == 'f': q(0, H, t, h)


def picto(kind, m):
    """sport pictogram in a 1 x 1 box (x -0.5..0.5, z -0.5..0.5) facing -Y: circles and limbs only"""
    def dot(x, z, r, n=10):
        b.poly(m, [(x + r * math.cos(2 * math.pi * i / n), 0, z + r * math.sin(2 * math.pi * i / n)) for i in range(n)], face=(0, -1, 0))

    def limb(*pts, t=0.085):
        for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
            d = math.hypot(x1 - x0, z1 - z0) or 1
            ux, uz = (x1 - x0) / d * t / 2, (z1 - z0) / d * t / 2
            b.quad(m, (x0 - ux + uz, 0, z0 - uz - ux), (x1 + ux + uz, 0, z1 + uz - ux), (x1 + ux - uz, 0, z1 + uz + ux), (x0 - ux - uz, 0, z0 - uz + ux), face=(0, -1, 0))
    if kind == 'lift':
        dot(0, .1, .085); limb((0, .0), (0, -.18)); limb((0, -.16), (-.14, -.42)); limb((0, -.16), (.14, -.42))
        limb((-.26, .28), (-.14, -.02), (.14, -.02), (.26, .28), t=.07); limb((-.42, .3), (.42, .3), t=.045)
        limb((-.38, .18), (-.38, .42), t=.08); limb((.38, .18), (.38, .42), t=.08)
    elif kind == 'racket':
        dot(-.1, .28, .085); limb((-.08, .16), (-.04, -.1)); limb((-.04, -.08), (-.26, -.42)); limb((-.04, -.08), (.16, -.42))
        limb((-.08, .12), (.14, .16), (.24, .3), t=.07); limb((-.08, .12), (-.26, -.04), t=.07); dot(.33, .39, .1)
    elif kind == 'bat':
        dot(-.2, .24, .085); limb((-.18, .12), (-.1, -.12)); limb((-.1, -.1), (-.24, -.42)); limb((-.1, -.1), (.06, -.42))
        limb((-.17, .08), (.06, .02), t=.07); dot(.13, .06, .085); limb((.0, -.2), (.44, -.2), t=.05); limb((.38, -.2), (.38, -.42), t=.05); dot(.34, .1, .04, 8)
    elif kind == 'run':
        dot(.12, .32, .085); limb((.08, .2), (-.02, -.06)); limb((-.02, -.05), (.18, -.2), (.1, -.42)); limb((-.02, -.05), (-.16, -.22), (-.38, -.24))
        limb((.07, .16), (.26, .04), (.36, .14), t=.07); limb((.07, .16), (-.14, .14), (-.22, -.0), t=.07)
    elif kind == 'pool':
        for i, (x, z) in enumerate(((0, .2), (-.13, -.02), (.13, -.02), (-.26, -.24), (0, -.24), (.26, -.24))):
            dot(x, z, .115)
    elif kind == 'dance':
        dot(0, .32, .085); limb((0, .2), (0, -.06)); limb((0, -.05), (.24, -.12), (.16, -.42)); limb((0, -.05), (-.06, -.42))
        limb((0, .16), (.2, .26), (.32, .44), t=.07); limb((0, .16), (-.22, .1), (-.34, .26), t=.07)
    elif kind == 'squash':
        dot(.02, .26, .085); limb((0, .14), (-.06, -.1)); limb((-.06, -.08), (-.32, -.4)); limb((-.06, -.08), (.12, -.24), (.16, -.42))
        limb((0, .1), (-.2, .02), (-.3, .12), t=.07); dot(-.38, .2, .1); dot(.36, .02, .05, 8)


def chair(x, y, rot, z):
    """white moulded plastic chair with arms, 44 triangles"""
    m = SEATW
    with b.at((x, y, z), rot):
        b.box(m, (-.22, -.22, .41), (.22, .2, .44), skip='')
        for sx in (-1, 1):
            b.quad(m, (sx * .24, -.24, 0), (sx * .19, -.2, 0), (sx * .19, -.2, .62), (sx * .24, -.24, .62), face=(0, -1, 0))
            b.quad(m, (sx * .24, .24, 0), (sx * .19, .2, 0), (sx * .19, .2, .44), (sx * .24, .24, .44), face=(0, 1, 0))
            b.quad(m, (sx * .24, -.24, 0), (sx * .24, -.18, 0), (sx * .24, -.18, .62), (sx * .24, -.24, .62), face=(sx, 0, 0))
            b.quad(m, (sx * .24, .24, 0), (sx * .24, .16, 0), (sx * .24, .16, .62), (sx * .24, .24, .62), face=(sx, 0, 0))
            b.quad(m, (sx * .2, -.24, .62), (sx * .26, -.24, .62), (sx * .26, .24, .64), (sx * .2, .24, .64), face=(0, 0, 1))
        for f in (-1, 1):                          # back faces +y side of the sitter; three slats
            for i in range(3):
                x0 = -.21 + i * .145
                b.quad(m, (x0, .2 + f * .008, .44), (x0 + .13, .2 + f * .008, .44), (x0 + .13, .27 + f * .008, .84), (x0, .27 + f * .008, .84), face=(0, f, 0))
            b.quad(m, (-.21, .262 + f * .01, .8), (.21, .262 + f * .01, .8), (.21, .28 + f * .01, .88), (-.21, .28 + f * .01, .88), face=(0, f, 0))


def table(m_top, m_leg, x, y, rot, sx, sy, h, z, collide=True, th=0.04):
    with b.at((x, y, z), rot):
        b.box(m_top, (-sx / 2, -sy / 2, h - th), (sx / 2, sy / 2, h))
        for ax in (-1, 1):
            for ay in (-1, 1):
                px, py = ax * (sx / 2 - .05), ay * (sy / 2 - .05)
                b.box(m_leg, (px - .02, py - .02, 0), (px + .02, py + .02, h - th), skip='zZ')
        b.box(m_leg, (-sx / 2 + .04, -sy / 2 + .03, h - th - .06), (sx / 2 - .04, sy / 2 - .03, h - th), skip='Z')
        if collide:
            b.collider_box((0, 0, h / 2), (sx / 2, sy / 2, h / 2), name='table')


def wallfan(x, y, z, look):
    """black wall fan, cage and blades, looking towards `look` degrees"""
    with b.at((x, y, z), facing(look)):
        b.tube(BLK, (0, 0, -.22), (0, -.16, -.1), .02, 4)
        b.box(BLK, (-.05, -.24, -.06), (.05, -.08, .05))
        for r in (.13, .24):
            ring(BLK, (0, -.3, 0), r, 'y', 12, .006)
        for i in range(8):
            a = math.pi * i / 4
            b.tube(BLK, (0, -.31, 0), (.24 * math.cos(a), -.29, .24 * math.sin(a)), .005, 3)
        for i in range(3):
            a = 2 * math.pi * i / 3 + .4
            ca, sa = math.cos(a), math.sin(a)
            for f in (-1, 1):
                b.quad(DK, (-.05 * sa, -.25, .05 * ca), (.05 * sa, -.25, -.05 * ca), (.2 * ca + .06 * sa, -.27, .2 * sa - .06 * ca), (.2 * ca - .06 * sa, -.23, .2 * sa + .06 * ca), face=(0, f, 0))


def led(x, y, z, sx=.6, sy=.6):
    b.box(LED, (x - sx / 2, y - sy / 2, z - .03), (x + sx / 2, y + sy / 2, z), skip='Z')


def waffle(m, x0, y0, x1, y1, z, d=.25, pitch=.95, rib=.14, slab=True):
    """coffered concrete ceiling: slab underside at z, ribs hanging d below"""
    if slab:
        flat(m, x0, y0, x1, y1, z, up=-1)
    nx, ny = max(1, round((x1 - x0) / pitch)), max(1, round((y1 - y0) / pitch))
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        b.box(m, (max(x0, x - rib / 2), y0, z - d), (min(x1, x + rib / 2), y1, z), skip='yYZ')
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        b.box(m, (x0, max(y0, y - rib / 2), z - d + .004), (x1, min(y1, y + rib / 2), z), skip='xXZ')


def slabs(x0, y0, x1, y1, z, size=1.2, holes=()):
    """mixed grey polished stone slabs"""
    nx, ny = max(1, round((x1 - x0) / size)), max(1, round((y1 - y0) / size))
    for j in range(ny):
        i = 0
        while i < nx:
            n = R.choice((1, 1, 2, 2, 3)); n = min(n, nx - i)
            m = R.choice((ST1, ST1, ST1, ST2, ST3))
            xa, xb = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + n) / nx
            flat(m, xa, y0 + (y1 - y0) * j / ny, xb, y0 + (y1 - y0) * (j + 1) / ny, z)
            i += n


def stripe(x0, y0, x1, y1, z, w=.16):
    if abs(x1 - x0) > abs(y1 - y0):
        flat(STR, x0, y0 - w / 2, x1, y0 + w / 2, z + .005)
    else:
        flat(STR, x0 - w / 2, y0, x0 + w / 2, y1, z + .005)


ROOM = dict(bg='#1D7FC4', fg='#FFE23A', font='serif')


def double_door(name, a, along, z0, w, h, m, glass=None, inward=False, **kw):
    """two leaves meeting in the middle of the opening that starts at `a` and runs `w` m towards `along`.
    inward: both leaves always open to the right of `along` (into the room), never onto a narrow gallery."""
    d = math.radians(along)
    e = (a[0] + math.cos(d) * w, a[1] + math.sin(d) * w)
    ka, kb = (dict(kw, swing=-1), dict(kw, swing=1)) if inward else (kw, kw)
    b.door(name + '_a', a, z0, w / 2 - .01, h, along, m, glass=glass, **ka)
    b.door(name + '_b', e, z0, w / 2 - .01, h, along + 180, m, glass=glass, **kb)


# ==========================================================================================
#  EXTERIOR SHELL (root object: always drawn)
# ==========================================================================================
EAVE1, RIDGE1 = 9.1, 12.75            # west hall
YR = -5.25                            # its ridge line
EAVE2, RIDGE2 = 8.55 + ST, 11.25 + ST # east hall (three floors), ridge at x = 13.25
XR = 13.25
FLAT = 8.6                            # roof slab of the foyer
TOW = 11.9                            # roof slab of the stair tower behind it
XS = 17.1                             # east wall of the squash court and of the snooker room above it
SNT = FF + 3.55                       # top of the snooker room's roof slab


def up(ops, dz=ST):
    """the same openings one storey (or dz) higher"""
    return [dict(o, z0=o['z0'] + dz, z1=o['z1'] + dz) for o in ops]


# ---- floor slabs (colliders at the finished floor level, the visible floors are per room)
for nm, x0, y0, x1, y1, z0 in (('hall', -44, -19, -5, 8.5, -.5), ('spine', -5, -25, 4.5, 24.9, -1.2), ('gym', 4.5, -14, 22, 14, -.5),
                               ('ne', 4.5, 14, 29.6, 24.9, -1.3), ('ne2', 22, 3.5, 29.6, 14, -.9), ('north', -44, 8.5, -5, 16, -.6),
                               ('dance', -22.6, 16, -5.7, 28, -1.4), ('nw', -44.6, 16, -30, 26, -1.2)):
    b.box(CON, (x0, y0, z0), (x1, y1, GF - .02), skip='z')
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + GF) / 2), ((x1 - x0) / 2, (y1 - y0) / 2, (GF - z0) / 2), name='floor_' + nm)

# ---- openings shared by the shell and the coloured linings inside
BW = 39 / 4                           # width of one badminton bay
op_h1s = []
for i in range(4):
    op_h1s += [dict(s=i * BW + 3.2, w=3.1, z0=7.5, z1=8.35, nx=4, nz=1), dict(s=i * BW + 4.9, w=2.3, z0=3.7, z1=4.8, nx=3, nz=2)]
door_bad = dict(s=22.5, w=1.9, z0=GF, z1=2.85, kind='gap')              # x = -5, y 3.5 .. 5.4
op_h1e = [door_bad]
door_store = dict(s=15.2, w=1.8, z0=GF, z1=2.75, kind='gap')            # y = 8.5, x -28.8 .. -27
op_h1n = [door_store]

W(CR, (-44, -19), (-5, -19), -.4, EAVE1, op_h1s, name='h1')
W(CR, (-44, -19), (-44, 8.5), -.4, EAVE1, [], name='h1')
W(CR, (-5, -19), (-5, 8.5), -.4, EAVE1, op_h1e, name='h1')
W(CR, (-44, 8.5), (-5, 8.5), -.4, EAVE1, op_h1n, name='h1')
for x, f in ((-44, -1), (-5, 1)):     # gable triangles with a raised parapet line, as in the panorama
    for dx, ff in ((.125 * f, f), (-.125 * f, -f)):
        b.poly(CR, [(x + dx, -19, EAVE1), (x + dx, 8.5, EAVE1), (x + dx, YR, RIDGE1 + .1)], face=(ff, 0, 0))
    for ya, yb in ((-19.7, YR), (9.2, YR)):
        za = RIDGE1 - abs(ya - YR) * (RIDGE1 - EAVE1) / 13.75
        b.poly(TRIM, [(x - .2, ya, za + .2), (x + .2, ya, za + .2), (x + .2, yb, RIDGE1 + .2), (x - .2, yb, RIDGE1 + .2)], face=(0, 0, 1))
        for dx, ff in ((-.2, -1), (.2, 1)):
            b.poly(TRIM, [(x + dx, ya, za - .12), (x + dx, yb, RIDGE1 - .12), (x + dx, yb, RIDGE1 + .2), (x + dx, ya, za + .2)], face=(ff, 0, 0))
        b.poly(TRIM, [(x - .2, ya, za - .12), (x + .2, ya, za - .12), (x + .2, ya, za + .2), (x - .2, ya, za + .2)], face=(0, -1 if ya < YR else 1, 0))
k1 = (RIDGE1 - EAVE1) / 13.75
slope(ROOFW, ROOFW, -44, -5, -19.8, EAVE1 - .8 * k1, YR, RIDGE1, trim=TRIM)
slope(ROOFW, ROOFW, -44, -5, 9.3, EAVE1 - .8 * k1, YR, RIDGE1, trim=TRIM)
# sun shades between buttress fins along the south wall (five pale blocks on the satellite picture)
for i in range(5):
    x = -43.6 + i * 8.05
    b.box(CR, (x, -21.3, -.3), (x + .35, -19.1, 3.3), collide=True, name='fin')
    b.box(CR, (x + 3.35, -21.3, -.3), (x + 3.7, -19.1, 3.3), collide=True, name='fin')
    b.box(CR, (x - .15, -21.5, 3.3), (x + 3.85, -19.1, 3.5), collide=True, name='fin')
b.box(TRIM, (-44.1, -19.22, 6.6), (-5, -19.1, 6.85))

# ---- east hall: carrom and prayer rooms on the ground, the gym above them, table tennis on top.
# The gym and the table tennis hall are modelled one storey lower (as they were first built) and lifted by ST,
# so their own opening lists below are in that lower frame; the shell uses up(...) of them.
gymE = [dict(s=1.6 + i * 3.7, w=1.7, z0=1.35, z1=3.3, nx=2, nz=3) for i in range(4)]     # x = 22, y -14 .. 14
ttE = [dict(s=3.2 + i * 5.2, w=1.6, z0=5.55, z1=7.3, nx=2, nz=3) for i in range(5)]
gymS = [dict(s=1.6 + i * 3.3, w=1.0, z0=1.5, z1=3.5, nx=1, nz=3) for i in range(5)]       # y = -14, x 4.5 .. 22
ttN = [dict(s=3.4, w=1.7, z0=5.6, z1=7.2, nx=2, nz=3), dict(s=12.4, w=1.7, z0=5.6, z1=7.2, nx=2, nz=3)]
door_gym = dict(s=19.6, w=2.8, z0=GF, z1=2.85, kind='gap')               # x = 4.5 walked from y = -14: y 5.6 .. 8.4 (first floor)
door_tt = dict(s=25.5, w=1.8, z0=FF, z1=6.95, kind='gap')                # y 11.5 .. 13.3 (second floor, off the stair tower)
ttW = [dict(s=3.0, w=1.8, z0=5.75, z1=7.1, nx=3, nz=2), dict(s=8.2, w=1.8, z0=5.75, z1=7.1, nx=3, nz=2), dict(s=21.6, w=1.8, z0=5.75, z1=7.1, nx=3, nz=2)]
door_car = dict(s=20.0, w=1.9, z0=GF, z1=2.85, kind='gap')               # carrom room: y 6.0 .. 7.9
door_pray = dict(s=6.1, w=1.4, z0=GF, z1=2.6, kind='gap')                # prayer room: y -7.9 .. -6.5
door_pass = dict(s=28.3, w=2.2, z0=GF, z1=2.95, kind='gap')              # y 14.3 .. 16.5
door_roof = dict(s=29.2, w=1.2, z0=FF, z1=6.85, kind='gap')              # y 15.2 .. 16.4
door_sq = dict(s=32.6, w=1.7, z0=GF, z1=2.75, kind='gap')                # squash court: y 18.6 .. 20.3
door_snk = dict(s=32.6, w=1.7, z0=FF, z1=FF + 2.3, kind='gap')           # snooker room, directly above it
W(CR, (22, -14), (22, 14), -.4, EAVE2, gymE + up(gymE) + up(ttE), name='h2')
W(CR, (4.5, -14), (22, -14), -.4, EAVE2, gymS + up(gymS), name='h2')
W(CR, (4.5, 14), (22, 14), GF, EAVE2, up(ttN), name='h2')
W(CR, (4.5, -14), (4.5, 24.9), -.4, TOW, [door_car, door_pray, door_pass, door_sq, door_roof, door_snk] + up([door_gym]) + up([door_tt]) + up(ttW), name='h2')
W(CR, (4.5, -14), (4.5, 14), TOW, EAVE2, name='h2')
b.collider_box((XR, 0, FF - .14), (8.75, 14, .14), name='gymfloor')         # the gym's floor = the ceiling of the ground rooms
BLIND = b.mat('fabric_blind', '#D8CCB2')                                    # the closed rooms of the ground floor keep their blinds down
for o in gymE:
    b.quad(BLIND, (21.8, -14 + o['s'] - .1, o['z0'] - .1), (21.8, -14 + o['s'] + o['w'] + .1, o['z0'] - .1), (21.8, -14 + o['s'] + o['w'] + .1, o['z1'] + .1), (21.8, -14 + o['s'] - .1, o['z1'] + .1), face=(1, 0, 0))
for o in gymS:
    b.quad(BLIND, (4.5 + o['s'] - .1, -13.8, o['z0'] - .1), (4.5 + o['s'] + o['w'] + .1, -13.8, o['z0'] - .1), (4.5 + o['s'] + o['w'] + .1, -13.8, o['z1'] + .1), (4.5 + o['s'] - .1, -13.8, o['z1'] + .1), face=(0, -1, 0))
for y, f in ((-14, -1), (14, 1)):
    for dy, ff in ((.125 * f, f), (-.125 * f, -f)):
        b.poly(CR, [(4.5, y + dy, EAVE2), (22, y + dy, EAVE2), (XR, y + dy, RIDGE2 + .05)], face=(0, ff, 0))
    for xa in (3.95, 22.55):
        za = RIDGE2 - abs(xa - XR) * (RIDGE2 - EAVE2) / 8.75
        b.poly(TRIM, [(xa, y - .2, za + .2), (xa, y + .2, za + .2), (XR, y + .2, RIDGE2 + .2), (XR, y - .2, RIDGE2 + .2)], face=(0, 0, 1))
        for dy, ff in ((-.2, -1), (.2, 1)):
            b.poly(TRIM, [(xa, y + dy, za - .12), (XR, y + dy, RIDGE2 - .12), (XR, y + dy, RIDGE2 + .2), (xa, y + dy, za + .2)], face=(0, ff, 0))
        b.poly(TRIM, [(xa, y - .2, za - .12), (xa, y + .2, za - .12), (xa, y + .2, za + .2), (xa, y - .2, za + .2)], face=(-1 if xa < XR else 1, 0, 0))
with b.at((XR, 0, 0), 90):            # ridge runs along y: build the slopes in a turned frame
    k2 = (RIDGE2 - EAVE2) / 8.75
    slope(ROOFW, ROOFW, -14, 14, 9.35, EAVE2 - .6 * k2, 0, RIDGE2, trim=TRIM)
    slope(ROOFW, ROOFW, -14, 14, -9.35, EAVE2 - .6 * k2, 0, RIDGE2, trim=TRIM)
b.box(TRIM, (22.12, -14.1, 4.4), (22.24, 3.4, 4.62)); b.box(TRIM, (4.6, -14.24, 4.4), (22.2, -14.12, 4.62))
b.box(TRIM, (22.12, -14.1, SF - .25), (22.24, 14.1, SF - .03)); b.box(TRIM, (4.6, -14.24, SF - .25), (22.2, -14.12, SF - .03))

# ---- spine: south glass front, flat roof, glazed upper floor at the back
op_front = [dict(s=2.5, w=4.6, z0=GF, z1=2.8, kind='gap'), dict(s=1.2, w=7.1, z0=5.1, z1=6.7, nx=6, nz=2)]
W(CR, (-5, -14), (4.5, -14), -.4, FLAT, op_front, name='sp')
door_lob = dict(s=.8, w=1.8, z0=GF, z1=2.75, kind='gap')                 # x = -5 walked from y = 8.5: y 9.3 .. 11.1 (lobby of the dance hall)
door_conf = dict(s=2.9, w=1.7, z0=FF, z1=6.9, kind='gap')                # y 11.4 .. 13.1
W(CR, (-5, 8.5), (-5, 24.9), -.4, FLAT, [door_lob, door_conf], name='sp')
W(CR, (-5, 22.5), (4.5, 22.5), GF, FF - .25, [dict(s=1.2, w=6.2, z0=GF, z1=3.4, kind='gap')], name='sp')
W(CR, (-5, 24.9), (4.5, 24.9), FF - .3, TOW, [dict(s=.5, w=8.5, z0=5.5, z1=7.7, nx=7, nz=3, bars=True), dict(s=.5, w=8.5, z0=SF + .95, z1=SF + 2.45, nx=7, nz=2)], name='sp')
# the stair tower rises one more floor than the foyer: its own south and west walls above the foyer roof
W(CR, (-5, 11), (-5, 24.9), FLAT, TOW, name='sp')
W(CR, (-5, 11), (4.5, 11), FLAT - .03, TOW, [dict(s=2.4, w=4.7, z0=SF + 1.0, z1=SF + 2.3, nx=5, nz=2)], name='sp')
b.box(CR, (-5.1, -14.1, FLAT), (4.6, 11.0, FLAT + .2), collide=True, name='roof')
b.box(CR, (-5.1, 10.9, TOW), (4.6, 25.0, TOW + .2), collide=True, name='roof')
b.box(CR, (-12.1, 8.4, FLAT), (-5.1, 16.1, FLAT + .2), collide=True, name='roof')
for p, q in (((-5, 8.6), (-5, 10.9)), ((-5.1, -14), (4.6, -14))):
    W(CR, p, q, FLAT + .2, FLAT + .75, t=.2, collide=False)
for p, q in (((-5, 10.9), (-5, 25)), ((4.5, 14.1), (4.5, 25)), ((-5.1, 24.9), (4.6, 24.9)), ((-5.1, 11), (4.6, 11))):
    W(CR, p, q, TOW + .2, TOW + .5, t=.2, collide=False)
b.box(TRIM, (-5.2, 25.0, TOW + .3), (4.7, 25.12, TOW + .55))

# ---- north-east flat block: its roof is the "Roof Top View" terrace
RT = FF
# west part: the squash court on the ground (no windows: its side wall) and the snooker room above it
op_snk_n = [dict(s=3.0, w=2.2, z0=FF + 1.15, z1=FF + 2.55, nx=3, nz=2), dict(s=7.6, w=2.2, z0=FF + 1.15, z1=FF + 2.55, nx=3, nz=2)]     # x 7.5 .. 9.7, 12.1 .. 14.3
op_snk_e = [dict(s=2.6, w=3.0, z0=FF + 1.15, z1=FF + 2.55, nx=4, nz=2)]                                                              # y 19.3 .. 22.3
op_snk_s = [dict(s=4.7, w=2.4, z0=FF + 1.15, z1=FF + 2.55, nx=3, nz=2)]                                                              # x 9.2 .. 11.6
op_n = [dict(s=1.5, w=3.0, z0=3.35, z1=3.75, nx=4, nz=1), dict(s=5.0, w=1.2, z0=2.3, z1=3.2, nx=2, nz=1), dict(s=9.0, w=1.6, z0=2.0, z1=3.2, nx=2, nz=2)]
W(CR, (4.5, 24.9), (XS, 24.9), -1.3, SNT, op_snk_n, name='ne')
W(CR, (XS, 24.9), (29.6, 24.9), -1.3, RT + 1.0, op_n, name='ne')
W(CR, (XS, 16.7), (XS, 24.9), RT - .02, SNT, op_snk_e, name='ne')
W(CR, (4.5, 16.7), (XS, 16.7), RT - .02, SNT, op_snk_s, name='ne')
b.box(CR, (4.4, 16.58, SNT - .25), (XS + .13, 25.03, SNT), collide=True, name='roof')
for p, q in (((4.6, 24.9), (XS + .1, 24.9)), ((XS, 16.6), (XS, 25)), ((4.6, 16.7), (XS + .1, 16.7))):
    W(CR, p, q, SNT, SNT + .4, t=.2, collide=False)
door_ter = dict(s=11.0, w=1.8, z0=GF, z1=2.75, kind='gap')               # x = 29.6 walked from y = 3.5: y 14.5 .. 16.3
W(CR, (29.6, 3.5), (29.6, 24.9), -1.3, RT + 1.0, [door_ter, dict(s=3, w=1.2, z0=2.4, z1=3.2, nx=2, nz=1), dict(s=7, w=1.2, z0=2.4, z1=3.2, nx=2, nz=1)], name='ne')
W(CR, (22, 3.5), (29.6, 3.5), -.8, RT + 1.0, [dict(s=3, w=1.4, z0=2.2, z1=3.2, nx=2, nz=1)], name='ne')
b.box(CR, (4.6, 14.1, FF - .25), (29.5, 24.8, FF - .02), collide=False, skip='xXyY')
b.box(CR, (22.1, 3.6, FF - .25), (29.5, 14.1, FF - .02), collide=False, skip='xXyY')
flat(CON, 4.6, 14.1, 29.5, 16.58, RT); flat(CON, XS + .12, 16.58, 29.5, 24.8, RT); flat(CON, 22.1, 3.6, 29.5, 14.1, RT)
b.collider_box((17.05, 19.45, RT - .125), (12.55, 5.45, .125), name='rooftop')
b.collider_box((25.8, 8.8, RT - .125), (3.8, 5.3, .125), name='rooftop')
b.box(TRIM, (4.4, 24.98, RT + .9), (29.75, 25.1, RT + 1.05)); b.box(TRIM, (29.68, 3.4, RT + .9), (29.8, 25.0, RT + 1.05))
with b.obj('DET_rails'):              # the white pipe rail that runs along the roof edges in the panorama
    b.rail(WH, [(XS, 24.9, RT + 1.0), (29.6, 24.9, RT + 1.0), (29.6, 3.5, RT + 1.0), (22.2, 3.5, RT + 1.0)], .35, 1.8, bars=0, collide=False)
    b.rail(WH, [(-44, 16.0, 5.0), (-30.2, 16.0, 5.0)], .5, 1.8, bars=1, collide=False)

# ---- north side: low block, the tall middle block (music room; it was modelled as the squash court) and the two sloping pavilions
W(CR, (-44, 8.5), (-44, 16), -.4, 5.0, name='n'); W(CR, (-44, 16), (-36, 16), GF, 5.0, name='n')
b.box(CR, (-44, 8.6, 4.5), (-36, 16, 4.7), collide=True, name='roof')
W(CR, (-36, 8.5), (-36, 15.9), GF, 7.35, name='n')
W(CR, (-36, 15.9), (-12, 15.9), -.4, 6.95, [dict(s=2.0, w=2.6, z0=5.7, z1=6.3, nx=5, nz=1), dict(s=8.2, w=2.6, z0=5.7, z1=6.3, nx=5, nz=1), dict(s=6.0, w=1.6, z0=1.4, z1=2.6, nx=2, nz=2, bars=True)], name='n')
kM = (8.55 - 6.95) / 7.4
slope(ROOFW, ROOFW, -36.5, -11.8, 16.9, 6.95 - 1.0 * kM, 8.6, 8.5, trim=TRIM)
W(CR, (-12, 8.5), (-12, 15.9), FF - .3, FLAT, name='n')
for x, f in ((-36, -1), (-12, 1)):
    for dx, ff in ((.125 * f, f), (-.125 * f, -f)):
        b.poly(CR, [(x + dx, 8.5, 6.9), (x + dx, 15.9, 6.9), (x + dx, 8.5, 8.4)], face=(ff, 0, 0))
door_dance = dict(s=1.6, w=1.7, z0=GF, z1=2.75, kind='gap')              # y = 16 walked from x = -12: x -10.4 .. -8.7
W(CR, (-12, 16), (-5, 16), GF, FLAT, [door_dance, dict(s=2, w=3, z0=5.7, z1=7.2, nx=4, nz=2)], name='n')
DZ0, DZ1 = 6.45, 3.15                 # dance pavilion roof: height at y = 15.9 and at y = 28.4
kD = (DZ0 - DZ1) / 12.5
zD = lambda y: DZ0 - (y - 15.9) * kD
op_dn = [dict(s=1.2, w=3.9, z0=1.15, z1=2.75, nx=4, nz=2), dict(s=6.3, w=3.9, z0=1.15, z1=2.75, nx=4, nz=2), dict(s=11.4, w=3.9, z0=1.15, z1=2.75, nx=4, nz=2)]
W(CR, (-22.6, 23.5), (-5.8, 23.5), GF, zD(23.5) - .15, op_dn, name='d')
for x, f in ((-22.6, -1), (-5.8, 1)):
    for dx, ff in ((.125, 1), (-.125, -1)):
        b.poly(CR, [(x + dx, 16, -.6), (x + dx, 23.6, -.6), (x + dx, 23.6, zD(23.6) - .14), (x + dx, 16, zD(16) - .14)], face=(ff, 0, 0))
    b.collider_box((x, 19.8, 3), (.125, 3.8, 2.6), name='d')
slope(ROOFW, ROOFW, -23.3, -5.1, 28.5, zD(28.5), 15.95, DZ0, trim=TRIM)
for x in (-21.9, -14.2, -6.5):
    b.cyl(CR, (x, 27.5), .24, -.9, zD(27.5) - .14, 12, collide=True, name='roundcol')
flat(REDST, -22.6, 23.6, -5.7, 28, GF)
for i in range(3):                    # the veranda steps all along its edge
    b.box(STEP, (-22.6, 28 + i * .32, -1.5), (-5.7, 28.32 + i * .32, GF - .3 - i * .3), skip='z')
b.collider_ramp((-14.15, 29.1, -.75), (-14.15, 27.98, GF), 16.9, .25, name='verandasteps')
NZ = lambda y: 6.0 - (y - 16) * .29   # north-west pavilion (taekwondo side): closed, seen from outside only
W(CR, (-44.6, 23.4), (-30, 23.4), GF, NZ(23.4) - .15, [dict(s=1.4, w=2.4, z0=1.2, z1=2.6, nx=3, nz=2, bars=True), dict(s=6.1, w=2.4, z0=1.2, z1=2.6, nx=3, nz=2, bars=True), dict(s=10.8, w=2.4, z0=1.2, z1=2.6, nx=3, nz=2, bars=True)], name='p')
for x, f in ((-44.6, -1), (-30, 1)):
    for dx, ff in ((.125, 1), (-.125, -1)):
        b.poly(CR, [(x + dx, 16, -.7), (x + dx, 23.5, -.7), (x + dx, 23.5, NZ(23.5) - .14), (x + dx, 16, NZ(16) - .14)], face=(ff, 0, 0))
    b.collider_box((x, 19.75, 3), (.125, 3.75, 2.6), name='p')
slope(ROOFW, ROOFW, -45.2, -29.4, 26.6, NZ(26.6), 16, 6.0, trim=TRIM)
for x in (-44.2, -37.3, -30.4):
    b.cyl(CR, (x, 25.6), .22, -.9, NZ(25.6) - .14, 12, collide=True, name='roundcol')
flat(REDST, -44.6, 23.5, -30, 26, GF)
b.collider_ramp((-37.3, 27.3, -.75), (-37.3, 25.98, GF), 14.6, .25, name='nwsteps')
for i in range(3):
    b.box(STEP, (-44.6, 26 + i * .34, -1.5), (-30, 26.34 + i * .34, GF - .3 - i * .3), skip='z')
b.box(CR, (-30, 20.5, -.9), (-22.6, 20.75, 1.1), collide=True, name='planter')       # low wall that closes the little court
b.box(b.mat('grass_planter', '#5E8A35'), (-29.8, 16.1, -.3), (-22.8, 20.5, .35), skip='z')
b.collider_box((-26.3, 18.3, 0), (3.6, 2.2, .35), name='planter')

# ---- south porch: the cream frame, the strip of old dark tile and the red sheet behind it
PX0, PX1, PY = -7.4, 5.0, -28.4
FT = 4.25                             # top of the frame
b.box(CR, (PX0, PY, -.2), (-5.5, PY + 1.9, FT), collide=True, name='pier')
b.box(CR, (3.2, PY, -.2), (PX1, PY + 1.9, FT), collide=True, name='pier')
b.box(CR, (-5.5, PY, 3.05), (3.2, PY + 1.9, FT), collide=True, name='lintel', skip='xX')
for x0, x1 in ((PX0, PX0 + .3), (PX1 - .3, PX1)):   # side walls with one big opening each
    s = 1 if x0 < 0 else -1
    W(CR, ((x0 + x1) / 2, PY + 1.9), ((x0 + x1) / 2, -19.4), -.2, FT, [dict(s=1.6, w=3.4, z0=1.2 if s > 0 else 1.2, z1=3.0, kind='gap')], t=.3, name='porch')
W(CR, (-7.4, -19.4), (-5, -19.4), -.2, FT, t=.3, name='porch'); W(CR, (4.5, -19.4), (5, -19.4), -.2, FT, t=.3, name='porch', collide=True)
flat(CR, PX0 + .1, PY + 1.8, PX1 - .1, -19.3, 3.75, up=-1)                              # flat ceiling
b.collider_box((-1.2, -24, FT + .1), (6.2, 4.6, .15), name='porchroof')
kP = .33
TX0, TX1 = -5.2, 4.0
z_t = lambda y: FT + .18 + (y - (PY + .35)) * kP
b.box(CR, (PX0, PY + 1.8, FT - .3), (PX1, -19.3, FT - .02), skip='z')
slope(TILED, TRIM, TX0, TX1, PY + .35, z_t(PY + .35), -21.6, z_t(-21.6), th=.09, collide=False)
for i in range(18):                   # rafter ends under the first tile course
    x = TX0 + .25 + i * (TX1 - TX0 - .5) / 17
    b.box(CR, (x - .06, PY + .3, FT - .03), (x + .06, PY + .75, FT + .15), skip='z')
for x in (TX0, TX1):                  # sloping barge walls at both ends of the tiles
    for dx, ff in ((-.16, -1), (.16, 1)):
        b.poly(CR, [(x + dx, PY + .15, FT - .05), (x + dx, -19.4, FT - .05), (x + dx, -19.4, z_t(-20.4) + .1), (x + dx, -21.6, z_t(-21.6) + .22), (x + dx, PY + .15, FT + .32)], face=(ff, 0, 0))
    b.poly(TRIM, [(x - .2, PY + .1, FT + .34), (x + .2, PY + .1, FT + .34), (x + .2, -21.6, z_t(-21.6) + .26), (x - .2, -21.6, z_t(-21.6) + .26)], face=(0, 0, 1))
    b.poly(TRIM, [(x - .2, PY + .1, FT + .1), (x + .2, PY + .1, FT + .1), (x + .2, PY + .1, FT + .34), (x - .2, PY + .1, FT + .34)], face=(0, -1, 0))
W(CR, (-5, -21.4), (4.0, -21.4), FT - .1, z_t(-21.6) + .1, t=.2, collide=False)
# red sheet over the vestibule, climbing to the glazed front of the spine
slope(TILER, CR, -4.95, 4.45, -20.9, 6.1, -14.1, 8.0, th=.1, trim=TRIM, name='redroof')
W(CR, (-5, -21.4), (-5, -14), -.2, 6.0, [dict(s=4.2, w=2.0, z0=1.3, z1=2.9, nx=3, nz=2)], name='vest')
W(CR, (4.5, -21.4), (4.5, -14), -.2, 6.0, [dict(s=4.0, w=2.2, z0=1.3, z1=2.9, nx=3, nz=2)], name='vest')
for x, ff in ((-5, -1), (4.5, 1)):
    for dx, f3 in ((-.12, -1), (.12, 1)):
        b.poly(CR, [(x + dx, -20.9, 5.9), (x + dx, -14, 5.9), (x + dx, -14, 7.95), (x + dx, -20.9, 6.05)], face=(f3, 0, 0))
flat(CR, -4.9, -19.4, 4.4, -14.1, 3.75, up=-1)
b.collider_box((-.25, -17.4, 3.85), (4.7, 3.6, .1), name='vestceil')
# raised floor, two long steps and the little ramp on the left
SY = -25.0
b.box(STEP, (-4.0, SY - .72, -.2), (PX1 - .3, SY - .36, .15), skip='zY'); b.box(STEP, (-4.0, SY - .36, -.2), (PX1 - .3, SY, .30), skip='zY')
b.box(STEP, (PX0 + .3, SY, -.2), (PX1 - .3, SY + .4, GF), skip='zY')
b.collider_ramp((.35, SY - 1.0, .0), (.35, SY + .02, GF), 8.7, .2, name='frontsteps')
b.collider_box((-1.2, -22.2, .1), (5.95, 2.82, .35), name='porchfloor')
b.poly(CON, [(-6.9, SY - 2.6, .03), (-4.0, SY - 2.6, .03), (-4.0, SY, GF), (-6.9, SY, GF)], face=(0, 0, 1))
b.poly(CON, [(-4.0, SY - 2.6, -.1), (-4.0, SY, -.1), (-4.0, SY, GF), (-4.0, SY - 2.6, .03)], face=(1, 0, 0))
b.collider_ramp((-5.45, SY - 2.6, .02), (-5.45, SY + .02, GF), 2.9, .2, name='frontramp')
slabs(PX0 + .3, SY + .4, PX1 - .3, -19.4, GF, 1.2); slabs(-4.9, -19.4, 4.4, -14.0, GF, 1.2)
stripe(-6.9, -20.2, 4.5, -20.2, GF); stripe(-4.4, -19.4, -4.4, -14.1, GF); stripe(3.9, -19.4, 3.9, -14.1, GF)

# forecourt of red-brown pavers, draped on the real terrain down to the road
YS = [-38.2 + i * 1.4 for i in range(8)] + [-27.0]
for j in range(len(YS) - 1):
    y0, y1 = YS[j], YS[j + 1]
    for i in range(10):
        lerp = lambda y, k: (-9.4 + .15 * (y + 38) * 1.0) + k * (15.0) / 10
        P = [(lerp(y0, i), y0), (lerp(y0, i + 1), y0), (lerp(y1, i + 1), y1), (lerp(y1, i), y1)]
        b.poly(PAV, [(x, y, ground(x, y) + .035) for x, y in P], face=(0, 0, 1))
flat(PAV, -7.2, -27.2, PX1 - .2, SY - .3, .03)
for x0 in (-9.5, 5.6):                # kerb stones on both sides
    for j in range(len(YS) - 2):
        y0, y1 = YS[j], YS[j + 1]
        sx = lambda y: x0 + .15 * (y + 38)
        a, c = (sx(y0), y0), (sx(y1), y1)
        za, zc = ground(*a), ground(*c)
        for dx, f in ((-.09, -1), (.09, 1)):
            b.poly(CON, [(a[0] + dx, a[1], za - .1), (c[0] + dx, c[1], zc - .1), (c[0] + dx, c[1], zc + .14), (a[0] + dx, a[1], za + .14)], face=(f, 0, 0))
        b.poly(CON, [(a[0] - .09, a[1], za + .14), (a[0] + .09, a[1], za + .14), (c[0] + .09, c[1], zc + .14), (c[0] - .09, c[1], zc + .14)], face=(0, 0, 1))

# ---- back entrance: red steps and the ramp beside them (panorama)
b.stairs(REDST, (-1.35, 27.62, -.81), -90, 6.7, 1.26, 9, run=.3, name='backsteps')
b.box(CR, (-4.95, 24.9, -1.2), (-4.7, 27.7, .2), collide=True, name='cheek'); b.box(CR, (2.0, 24.9, -1.2), (2.25, 31.4, .15), skip='z')
b.collider_box((2.12, 28.1, -.5), (.12, 3.25, .65), name='cheek')
zr = ground(3.4, 31.6) + .02
b.poly(CON, [(2.25, 24.9, GF), (4.5, 24.9, GF), (4.5, 31.6, zr), (2.25, 31.6, zr)], face=(0, 0, 1))
b.poly(CR, [(4.5, 24.9, -1.3), (4.5, 31.6, -1.3), (4.5, 31.6, zr + .3), (4.5, 24.9, GF + .5)], face=(-1, 0, 0))
b.poly(CR, [(4.72, 24.9, -1.3), (4.72, 31.6, -1.3), (4.72, 31.6, zr + .3), (4.72, 24.9, GF + .5)], face=(1, 0, 0))
b.poly(CR, [(4.5, 24.9, GF + .5), (4.72, 24.9, GF + .5), (4.72, 31.6, zr + .3), (4.5, 31.6, zr + .3)], face=(0, 0, 1))
b.collider_ramp((3.37, 31.6, zr), (3.37, 24.88, GF), 2.25, .25, name='backramp')
b.collider_box((4.61, 28.2, .1), (.11, 3.3, .75), name='cheek')
slabs(-4.9, 22.6, 4.4, 24.9, GF, 1.2)

# ---- the terrace: red paving that looks over the cricket ground (a favourite place to sit)
TZ = .15
TA, TB, TC, TD, TE_ = (29.7, 13.3), (41.2, 13.1), (45.0, 16.9), (33.2, 28.6), (29.7, 25.0)
b.poly(PAVR, [(x, y, TZ) for x, y in (TA, TB, TC, TD, TE_)], face=(0, 0, 1))
poly_t = [TA, TB, TC, TD, TE_]
for p, q in zip(poly_t, poly_t[1:]):
    b.quad(CON, (p[0], p[1], -1.6), (q[0], q[1], -1.6), (q[0], q[1], TZ), (p[0], p[1], TZ), face=((q[1] - p[1]), -(q[0] - p[0]), 0))
with b.obj('COL_mesh_terrace', (36, 20, -6)):        # triangle-mesh floor; the parent node becomes a harmless box deep underground
    q = [(x - 36, y - 20, TZ + 6) for x, y in poly_t]
    b.poly(CON, q, face=(0, 0, 1))
    for p0, p1 in zip(q, q[1:]):
        b.quad(CON, (p0[0], p0[1], 4.4), (p1[0], p1[1], 4.4), p1, p0, face=((p1[1] - p0[1]), -(p1[0] - p0[0]), 0))
ea = math.degrees(math.atan2(TD[1] - TC[1], TD[0] - TC[0])); el = math.hypot(TD[0] - TC[0], TD[1] - TC[1])
with b.at((TC[0], TC[1], 0), ea):     # local x runs along the edge, +y points back to the building
    for s0, s1 in ((0, 6.9), (9.7, el)):
        b.box(CR, (s0, .0, -1.3), (s1, .42, TZ + .42), skip='z', collide=True, name='sitwall', top=STEP)
    for i in range(5):                # broad steps down to the outfield between the two sitting walls
        b.box(STEP, (6.9, -.34 * (i + 1), -1.7), (9.7, -.34 * i, TZ - .19 * (i + 1) + .0), skip='z')
    b.collider_ramp((8.3, -1.75, TZ - 1.0), (8.3, .02, TZ), 2.8, .25, name='terracesteps')
    for i, s in enumerate((1.4, 3.2, 5.0, 11.4, 13.2, 15.0)):
        b.seat(f'terrace{i}', (s, .2, TZ + .42), look=-90, label='Sit on the terrace', place='sac')
b.box(CR, (29.8, 13.1, -1.2), (41.2, 13.4, TZ + .42), skip='z', collide=True, name='sitwall', top=STEP)
b.box(STEP, (29.73, 14.4, TZ), (30.1, 16.4, .30), skip='z'); b.collider_ramp((30.5, 15.4, TZ), (29.6, 15.4, GF), 2.0, .2, name='terracedoor')
with b.obj('DET_out'):
    BLUE = b.mat('corrugated_blue', '#4F86B8'); REDS = b.mat('corrugated_red', '#B0503F')
    # light sheds at the back corner, one blue sheet and one red (seen at the left end of the panorama)
    for x0, y0, m in ((30.3, 18.2, BLUE), (30.3, 21.6, REDS)):
        slope(m, m, x0, x0 + 3.6, y0 + 3.0, 2.55, y0 - .1, 2.85, th=.03, collide=False)
        for x, y in ((x0 + .15, y0 + .1), (x0 + 3.4, y0 + .1), (x0 + .15, y0 + 2.8), (x0 + 3.4, y0 + 2.8)):
            b.tube(WH, (x, y, TZ), (x, y, 2.85 - .3 * (y - y0 + .1) / 3.1 - .02), .035, 6)
            b.collider_cyl((x, y, 1.4), .05, 1.25, name='post')
        b.box(CON, (x0 + .5, y0 + 1.2, TZ + .38), (x0 + 3.1, y0 + 1.65, TZ + .46)); b.box(CON, (x0 + .7, y0 + 1.25, TZ), (x0 + .95, y0 + 1.6, TZ + .38)); b.box(CON, (x0 + 2.65, y0 + 1.25, TZ), (x0 + 2.9, y0 + 1.6, TZ + .38))
        b.collider_box((x0 + 1.8, y0 + 1.42, TZ + .23), (1.3, .23, .23), name='bench')
        b.seat(f'shed{int(y0)}', (x0 + 1.8, y0 + 1.42, TZ + .46), look=0, label='Sit')
    # main board: pale, blue icons (the board seen in the 2026 footage)
    b.box(PAPER, (-3.05, PY - .1, 3.22), (.95, PY - .02, 4.14))
    BLU = b.mat('paint_board', '#1F5FA8')
    for (x0, z0, x1, z1) in ((-3.05, 3.22, .95, 3.26), (-3.05, 4.10, .95, 4.14), (-3.05, 3.22, -3.01, 4.14), (.91, 3.22, .95, 4.14)):
        b.box(BLU, (x0, PY - .115, z0), (x1, PY - .1, z1))
    for i, k in enumerate(('lift', 'racket', 'pool', 'bat', 'run', 'squash', 'dance')):
        cx = -1.05 + (i - 3) * .51
        b.quad(BLU, (cx - .2, PY - .112, 3.3), (cx + .2, PY - .112, 3.3), (cx + .2, PY - .112, 3.7), (cx - .2, PY - .112, 3.7), face=(0, -1, 0))
        with b.at((cx, PY - .118, 3.5)):
            m4 = Matrix.Scale(.38, 4); b.stack[-1] = b.stack[-1] @ m4
            picto(k, PAPER)
    # traffic cones, green bins, a notice stand, AC units, rain pipes
    CONE = PAINT['orange']
    for x, y in ((-6.6, -29.6), (-4.4, -30.1), (3.6, -30.0), (5.4, -29.5)):
        g = ground(x, y) + .035
        b.box(BLK, (x - .19, y - .19, g), (x + .19, y + .19, g + .04)); b.cyl(CONE, (x, y), .14, g + .04, g + .34, 8, r_top=.085, cap=False)
        b.cyl(PAPER, (x, y), .088, g + .34, g + .47, 8, r_top=.062, cap=False); b.cyl(CONE, (x, y), .062, g + .47, g + .68, 8, r_top=.022)
        b.collider_cyl((x, y, g + .3), .15, .3, name='cone')
    GRN = b.mat('paint_bin', '#1F6B45')
    for x, y in ((-7.9, -27.9), (-8.6, -27.8)):
        g = ground(x, y)
        b.cyl(GRN, (x, y), .24, g, g + .82, 8, r_top=.3); b.cyl(GRN, (x, y), .32, g + .82, g + .9, 8, r_top=.26); b.collider_cyl((x, y, g + .45), .32, .45, name='bin')
    for x, y, z, ax in ((-36.5, 23.62, 2.9, 0), (-32.0, 23.62, 2.9, 0), (22.3, -8.0, 3.6, 1), (22.3, -4.3, 3.6, 1), (13.0, -14.3, 3.75, 0)):
        with b.at((x, y, z), -90 if ax else (0 if y < 0 else 180)):
            b.box(WH, (-.42, -.32, -.3), (.42, -.02, .3)); b.quad(BLK, (-.34, -.326, -.24), (.14, -.326, -.24), (.14, -.326, .24), (-.34, -.326, .24), face=(0, -1, 0))
    for x, y, z in ((-43.7, -19.25, 9.0), (-24.4, -19.25, 9.0), (-5.6, -19.25, 9.0), (21.6, -14.25, EAVE2 - .15), (4.9, 25.15, SNT - .1), (15.0, 25.15, 4.4), (29.2, 25.15, 4.4)):
        b.tube(WH, (x, y, ground(x, y)), (x, y, z), .055, 6)
    # cycles parked outside on the grass edge
    def cycle(x, y, rot, m, lean=.12):
        g = ground(x, y) + .03
        with b.at((x, y, g), rot):
            for wx in (-.52, .52):
                ring(BLK, (wx, 0, .33), .33, 'y', 12, .018)
                for i in range(3):
                    a = math.pi * i / 3
                    b.tube(DK, (wx - .31 * math.cos(a), 0, .33 - .31 * math.sin(a)), (wx + .31 * math.cos(a), 0, .33 + .31 * math.sin(a)), .004, 3)
            for p, q in (((-.52, 0, .33), (-.12, 0, .3)), ((-.12, 0, .3), (-.24, 0, .82)), ((-.52, 0, .33), (-.22, 0, .74)), ((-.22, 0, .74), (.36, 0, .8)), ((-.12, 0, .3), (.38, 0, .7)), ((.52, 0, .33), (.36, 0, .88))):
                b.tube(m, p, q, .018, 5)
            b.tube(BLK, (.36, -.27, .95), (.36, .27, .95), .014, 5); b.tube(DK, (.36, 0, .85), (.36, 0, .95), .014, 5)
            b.box(BLK, (-.36, -.07, .84), (-.12, .07, .9)); b.tube(DK, (-.12, -.15, .3), (-.12, .15, .3), .012, 4); b.tube(DK, (-.5, .12, .0), (-.45, 0, .36), .012, 4)
            b.collider_box((0, 0, .5), (.8, .1, .5), name='cycle')
    for i, (y, m) in enumerate(((-24.0, PAINT['red']), (-23.35, BLK), (-22.6, PAINT['blue']), (-21.9, PAINT['green']), (-21.2, BLK))):
        cycle(6.6, y, 6 + i * 3, m)
    b.marker('cycle', 'sac1', (6.7, -26.2, ground(6.7, -26.2)), 0)
b.sign('board', (-1.05, PY - .118, 3.92), -90, 'STUDENT ACTIVITY CENTRE', 3.7, .3, bg='#F5F3EC', fg='#1F5FA8', font='serif', lit=.35)
b.marker('entrance', 'main', (-1.2, -30.2, ground(-1.2, -30.2)), 0, place='sac')
b.marker('entrance', 'gym', (-2.36, 12.3, GF), 0, place='gym')    # the foot of the stairs: the gym is on the first floor
b.zone('porch', (PX0, PY, -.2), (PX1, -14, 3.9), cam=6, label='', indoor=False)
b.light('porch', (-1.2, -22.5, 3.3), power=16, range=13); b.light('back', (0, 24.2, 3.6), power=12, range=11); b.light('terrace', (33, 21, 2.4), power=12, range=12)
b.box(LED, (-1.8, -22.7, 3.68), (-.6, -22.5, 3.75), skip='Z')
# ==========================================================================================
#  FOYER, STAIR HALL, GALLERY, PASSAGE
# ==========================================================================================
with b.obj('INT_foyer'):
    slabs(-4.88, -13.88, 4.38, 22.4, GF, 1.2)
    for x in (-3.9, 3.5):
        stripe(x, -13.8, x, 11.2, GF)
    for y in (-12.9, -4.5, 3.9, 11.6):
        stripe(-4.88, y, 4.38, y, GF)
    stripe(1.2, 11.6, 1.2, 22.4, GF)
    for a, c, gaps in (((4.375, -14), (4.375, 24.9), [(6.1, 1.4), (20.0, 1.9), (28.3, 2.2), (32.6, 1.7)]), ((-4.875, 8.5), (-4.875, -14), [(3.1, 1.9)]), ((-4.875, 22.5), (-4.875, 8.5), [(11.4, 1.8)]), ((4.4, -13.875), (-4.9, -13.875), [(2.2, 4.6)])):
        skirt(SKIRT, a, c, GF, .16, gaps, off=.012)
    # glass front: side light, two leaves, side light, in white aluminium
    for s0, s1 in ((-2.5, -1.25), (1.0, 2.1)):
        glaze(dict(s=s0, w=s1 - s0, z0=GF, z1=2.8, nx=1, nz=2), WH, GL, y=-14)
        b.collider_box(((s0 + s1) / 2, -14, 1.6), ((s1 - s0) / 2, .05, 1.2), name='sidelight')
    b.box(WH, (-1.25, -14.04, 2.68), (1.0, -13.96, 2.8)); b.collider_box((-.12, -14, 2.8), (1.2, .06, .1), name='doorhead')
    double_door('main', (-1.25, -14), 0, GF + .01, 2.25, 2.2, WH, glass=GL, auto=False, open=100)
    # first floor slabs: gallery along the gym wall, bridge, landing, the back landing in front of the snooker room
    G1 = 2.3
    for x0, y0, x1, y1 in ((G1, -13.88, 4.38, 11), (-4.88, 11, 4.38, 13.5), (-1.5, 13.5, 4.38, 18.8), (-4.88, 18.8, 4.38, 24.78)):
        b.box(CR, (x0, y0, FF - .28), (x1, y1, FF - .02), skip='Z', collide=False)
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, FF - .14), ((x1 - x0) / 2, (y1 - y0) / 2, .14), name='slab')
        slabs(x0, y0, x1, y1, FF, 1.2)
    waffle(CEIL, -4.88, 11.0, 4.38, 13.5, FF - .28, .22, .85, slab=False)
    waffle(CEIL, -1.5, 13.5, 4.38, 22.4, FF - .28, .22, .85, slab=False)
    waffle(CEIL, -4.88, 18.8, -1.5, 22.4, FF - .28, .22, .85, slab=False)
    # second floor slabs in the stair tower: bridge to the table tennis door and the landing beside the stairwell;
    # the part behind the wall at y = 18.8 is closed (its slab is only the ceiling of the landing below)
    for x0, y0, x1, y1, walk in ((-4.88, 11.12, 4.38, 13.5, True), (-1.5, 13.5, 4.38, 18.72, True), (-4.88, 18.72, 4.38, 24.78, False)):
        b.box(CR, (x0, y0, SF - .28), (x1, y1, SF - .02), skip='Z', collide=False)
        if walk:
            b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, SF - .14), ((x1 - x0) / 2, (y1 - y0) / 2, .14), name='slab2')
            slabs(x0, y0, x1, y1, SF, 1.2)
    # parapets with a pipe rail on top
    for p, q in (((G1, -13.88), (G1, 11)), ((-4.88, 11), (G1, 11))):
        W(CR, p, q, FF - .45, FF + .78, t=.16, name='parapet')
        b.rail(STL, [(p[0], p[1], FF + .78), (q[0], q[1], FF + .78)], .26, 1.6, bars=0, collide=False)
        b.collider_box(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, FF + .95), (max(.05, abs(q[0] - p[0]) / 2), max(.05, abs(q[1] - p[1]) / 2), .22), name='rail')
    # ---- the staircase: up along the east flight, half landing, back along the west flight; the same again to the second floor
    SX0, SXm, SX1, SYa = -4.88, -3.2, -1.55, 13.6
    MID = (GF + FF) / 2
    MID2 = (FF + SF) / 2
    b.stairs(ST1, (-2.36, SYa, GF), 90, 1.62, MID - GF, 13, run=.28, name='flightA')
    b.box(ST1, (SX0, SYa + 3.64, MID - .2), (SX1, 18.8, MID), collide=True, name='landing')
    b.box(CR, (SX0, SYa, GF), (SXm - .03, 18.7, MID - .2), skip='z', collide=True, name='understair')
    b.box(CR, (SXm - .03, SYa + 3.7, GF), (SX1, 18.7, MID - .2), skip='z', collide=True, name='understair')
    b.stairs(ST1, (-4.05, SYa + 3.64, MID), -90, 1.62, FF - MID, 13, run=.28, name='flightB')
    b.box(CR, (SXm - .06, SYa, GF), (SXm + .02, SYa + 3.64, MID + .1), skip='z', collide=True, name='spine')
    b.rail(STL, [(SX1 + .02, SYa, GF), (SX1 + .02, SYa + 3.64, MID), (SX1 + .02, 18.72, MID)], .95, 1.2)
    b.rail(STL, [(SXm, SYa + 3.6, MID), (SXm, SYa, FF)], .95, 1.2)
    for z in (FF, SF):                          # the sill between the bridge and the top step of the flight that arrives
        b.box(ST1, (SX0, 13.5, z - .28), (-1.5, SYa, z), collide=True, name='sill')

    def flight(x, y0, z0, way, name):
        """an upper flight: 13 steps on a waist slab, open underneath; way = +1 climbs towards +y"""
        h = ST / 2 / 13
        for i in range(13):
            ya, yb = y0 + way * i * .28, y0 + way * (i + 1) * .28
            b.box(ST1, (x - .81, min(ya, yb), z0 + i * h - .16), (x + .81, max(ya, yb), z0 + (i + 1) * h))
        b.collider_ramp((x, y0, z0), (x, y0 + way * 3.64, z0 + ST / 2), 1.62, .24, name=name)

    flight(-2.36, SYa, FF, 1, 'flightC')
    b.box(ST1, (SX0, SYa + 3.64, MID2 - .2), (SX1, 18.8, MID2), collide=True, name='landing2')
    flight(-4.05, SYa + 3.64, MID2, -1, 'flightD')
    b.rail(STL, [(SX1 + .02, SYa, FF), (SX1 + .02, SYa + 3.64, MID2), (SX1 + .02, 18.72, MID2)], .95, 1.2)
    b.rail(STL, [(SXm, SYa, FF), (SXm, SYa + 3.6, MID2)], .95, 1.2)
    b.rail(STL, [(SXm, SYa + 3.6, MID2), (SXm, SYa, SF)], .95, 1.2)
    # the stairwell is fenced on every floor; its back wall runs from the ground to the roof of the tower
    b.rail(STL, [(SX1 + .1, SYa, FF), (SX1 + .1, 18.7, FF)], 1.0, 1.4)
    b.rail(STL, [(SXm, SYa, SF), (SX1 + .1, SYa, SF), (SX1 + .1, 18.7, SF)], 1.0, 1.4)
    W(CR, (-5, 18.8), (SX1 + .1, 18.8), GF, TOW, t=.16, name='core')
    W(CR, (SX1 + .1, 18.8), (4.5, 18.8), SF - .28, TOW, t=.16, name='core')
    L_(PEACH, (SX1 + .1, 18.8), (-5, 18.8), MID, TOW, off=.09)                     # the peach back wall of the stairwell
    L_(PEACH, (4.5, 18.8), (SX1 + .1, 18.8), SF, TOW, off=.09)
    L_(PEACH, (-5, 24.9), (-5, 18.9), FF, SF - .28, off=.137)                      # and of the landing in front of the snooker room
    # pier beside the stairs that carries the direction board; the same board hangs on the landing of each upper floor
    b.box(CR, (-1.45, 13.0, GF), (-1.0, 13.5, FF - .28), collide=True, name='pier')
    # the board is a slab on the face of the pier: its lettering sits on the slab's front (y = 12.95), not behind it
    b.marker('board', 'ground', (-1.22, 12.945, 2.0), facing(-90), kind='directory', w=.95, h=1.95)
    b.box(PAPER, (-1.72, 12.95, 1.0), (-.72, 12.985, 3.0))
    for nm, z in (('first', FF), ('second', SF)):
        b.box(PAPER, (4.33, 13.95, z + .4), (4.37, 14.95, z + 2.4))
        b.marker('board', nm, (4.325, 14.45, z + 1.4), facing(180), kind='directory', w=.95, h=1.95)
    # ---- furniture along the walls
    table(b.mat('wood_guard', '#8C6A45'), BLK, 3.05, -12.55, 0, 1.5, .7, .76, GF)
    for i, (dx, rot) in enumerate(((-.35, 6), (.3, -8))):
        with b.at((3.05 + dx, -12.55, GF + .76), rot):
            b.box(PAINT['blue'] if i else PAINT['red'], (-.17, -.12, 0), (.17, .12, .025)); b.box(PAPER, (-.16, -.11, .025), (.16, .11, .035))
    b.tube(PAINT['blue'], (3.2, -12.75, GF + .8), (3.36, -12.68, GF + .8), .006, 4)
    chair(3.05, -11.75, 0, GF)
    b.npc('guard', (3.05, -11.65, GF), look=-90, role='guard', pose='sit', line='Register mein entry karo bhai. Naam, ID, time.')
    b.marker('info', 'register', (3.05, -12.55, GF + .85), 0, title='Entry register', text='Name | ID number | Going to | In | Out|Write the court number for badminton.|Rackets and balls are issued against your ID card.')
    b.box(PAPER, (-3.6, -13.86, 1.75), (-3.2, -13.72, 2.2)); b.box(PAINT['red'], (-3.45, -13.72, 1.95), (-3.35, -13.712, 2.12)); b.box(PAINT['red'], (-3.485, -13.72, 1.99), (-3.315, -13.711, 2.08))
    b.box(BLK, (-.75, -13.86, 3.35), (.75, -13.76, 4.2)); b.quad(b.mat('emit_tv', '#7FB6D9', emit=.9), (-.7, -13.755, 3.4), (.7, -13.755, 3.4), (.7, -13.755, 4.15), (-.7, -13.755, 4.15), face=(0, 1, 0))
    b.box(PAINT['red'], (1.4, -13.86, 3.1), (1.95, -13.8, 3.3))
    b.marker('sound', 'tv', (0, -13.6, 3.6), 0, kind='tv', radius=9)
    b.marker('info', 'hours', (-4.2, -13.8, 1.7), 0, title='SAC Timings', text='Mon to Fri: 6 to 9 am, 4 to 9 pm|Saturday: 6 to 9 am, 4:30 to 9:30 pm|Sunday / holidays: 9:30 am to 1 pm, 4 to 8 pm')
    b.marker('board', 'hours', (-4.25, -13.86, 1.95), facing(90), kind='hours', w=.8, h=1.0)
    # the west wall: fans, the mural and a row of chairs (the carrom and chess tables stand in the carrom room)
    for i, y in enumerate((-10.9, -10.2, -8.2, -7.5, -1.2, -.5)):
        chair(-4.42, y, 90 + R.uniform(-5, 5), GF)
        if i % 2 == 0:
            b.seat(f'lobby{i // 2}', (-4.42, y, GF + .44), look=0, label='Sit')
    for y in (-11.6, -6.0, -.4):
        wallfan(-4.87, y, 3.3, 0)
    b.marker('sound', 'fans', (-4.4, -5.5, 3), 0, kind='fan', radius=9)
    # blue mural with a yellow sun: abstract, painted by the plugin on one small canvas
    b.box(BLK, (-4.875, -5.35, 1.55), (-4.84, -3.05, 3.15)); b.marker('board', 'mural', (-4.835, -4.2, 2.35), facing(0), kind='mural', w=2.2, h=1.5)
    # notice boards inside, a dustbin
    for y0 in (-12.4, -2.6):
        b.box(DK, (4.33, y0, 1.35), (4.375, y0 + 1.8, 2.45)); b.box(b.mat('fabric_green', '#2F6B4A'), (4.32, y0 + .05, 1.4), (4.335, y0 + 1.75, 2.4))
        for k in range(6):
            u, v = y0 + .15 + (k % 3) * .54, 1.48 + (k // 3) * .46
            b.quad(PAPER if k % 4 else PAINT['yellow'], (4.316, u, v), (4.316, u + .3, v), (4.316, u + .3, v + .38), (4.316, u, v + .38), face=(-1, 0, 0))
    b.marker('info', 'notices', (4.2, -1.7, 1.9), 0, title='Notice board', text='SLAM: entries for the hostel teams are open.|Bring your own shuttle. Non-marking shoes only.|Table tennis: one game, then the next in line.')
    b.cyl(GRN, (4.05, -9.5), .2, GF, GF + .6, 8, r_top=.25); b.collider_cyl((4.05, -9.5, .75), .25, .3, name='bin')
    # ---- signs and doors of the rooms around
    double_door('bad', (-5, 3.5), 90, GF + .01, 1.9, 2.36, DOOR)
    b.sign('bad', (-4.86, 4.45, 3.12), 0, 'Badminton Gallery', 1.5, .36, **ROOM)
    b.sign('nofood', (-4.86, 5.95, 1.95), 0, 'PLEASE|NO FOOD|OR DRINK|ALLOWED', .42, .5, bg='#F5F3EC', fg='#26272A', border='#26272A')
    double_door('lobby', (-5, 9.3), 90, GF + .01, 1.8, 2.26, DOOR)
    b.sign('dancehall', (-4.86, 10.2, 2.98), 0, 'Dance Hall', 1.2, .34, **ROOM)
    with b.at((-5, 11.4, 0), 90):
        b.box(DOOR, (0, -.09, FF), (1.7, -.05, 6.9)); b.box(DK, (.84, -.095, FF), (.86, -.045, 6.9))
    b.collider_box((-5, 12.25, 5.8), (.06, .9, 1.15), name='conf')
    b.sign('conf', (-4.86, 12.25, 7.12), 0, 'Conference Hall', 1.3, .34, **ROOM)
    # the store room door at the back of the hall and the grille gates of the back entrance
    b.box(DOOR, (-4.7, 22.33, GF), (-3.95, 22.38, 2.7)); b.sign('store', (-4.35, 22.32, 2.92), -90, 'Store Room', .75, .26, **ROOM)
    for x0, x1 in ((-3.8, -1.75), (.35, 2.4)):          # fixed parts of the white grille
        with b.at((0, 22.5, 0)):
            for z in [GF + .02 + i * .21 for i in range(15)]:
                b.tube(BAR, (x0, 0, z), (x1, 0, z), .011, 4)
            for i in range(5):
                x = x0 + (x1 - x0) * i / 4
                b.box(BAR, (x - .02, -.02, GF), (x + .02, .02, 3.4), skip='zZ')
        b.collider_box(((x0 + x1) / 2, 22.5, 1.9), ((x1 - x0) / 2, .06, 1.5), name='grille')
    b.box(BAR, (-1.75, 22.47, 2.75), (.35, 22.53, 2.82)); b.box(BAR, (-1.75, 22.47, 3.36), (.35, 22.53, 3.4))
    for i in range(8):
        x = -1.75 + 2.1 * i / 7
        b.tube(BAR, (x, 22.5, 2.8), (x, 22.5, 3.4), .011, 4)
    b.collider_box((-.7, 22.5, 3.1), (1.05, .06, .3), name='grille')
    for nm, x, al in (('back_a', -1.75, 0), ('back_b', .35, 180)):
        with b.obj(f'DOOR_{nm}', (x, 22.5, GF + .01), al, auto=False, open=105):
            for i in range(11):
                b.tube(BAR, (0, 0, .05 + i * .21), (1.03, 0, .05 + i * .21), .011, 4)
            for i in range(4):
                b.box(BAR, (i * .33, -.02, 0), (i * .33 + .04, .02, 2.28), skip='')
    # ---- the passage to the terrace: toilets, dressing rooms, drinking water
    slabs(4.62, 14.12, 29.48, 16.6, GF, 1.2); stripe(4.6, 16.3, 29.48, 16.3, GF)
    W(CR, (4.62, 16.7), (29.48, 16.7), GF, FF - .25, [], t=.2, name='pass')
    skirt(SKIRT, (29.48, 16.6), (4.62, 16.6), GF, .16, off=.012); skirt(SKIRT, (4.62, 14.125), (29.48, 14.125), GF, .16, off=.012)
    for x, txt, w in ((19.4, 'Toilets', .9), (21.4, 'Toilets', .9), (24.4, 'Dressing Rooms', 1.3), (27.0, 'Dressing Rooms', 1.3)):
        b.box(DOOR, (x - .45, 16.55, GF), (x + .45, 16.6, 2.6)); b.box(DK, (x + .3, 16.53, 1.45), (x + .36, 16.55, 1.65)); b.box(CR, (x - .53, 16.54, 2.6), (x + .53, 16.6, 2.68))
    b.sign('toilets', (20.4, 16.585, 2.2), -90, '\u2190  Toilets  \u2192', 1.0, .3, **ROOM); b.sign('dress', (25.7, 16.585, 2.2), -90, '\u2190  Dressing Rooms  \u2192', 1.6, .3, **ROOM)
    b.box(STL, (10.2, 14.13, GF), (11.3, 14.62, 1.75), collide=True, name='cooler')
    for x in (10.45, 10.75, 11.05):
        b.tube(BLK, (x, 14.62, 1.4), (x, 14.72, 1.36), .014, 5)
    b.box(BLK, (10.25, 14.62, 1.05), (11.25, 14.8, 1.09)); b.sign('water', (10.75, 14.14, 2.25), 90, 'Drinking Water', 1.1, .3, **ROOM)
    b.marker('sound', 'tap', (10.75, 14.7, 1.3), 0, kind='tap', radius=4)
    b.marker('info', 'water', (10.75, 14.7, 1.3), 0, title='Drinking Water', text='Cold water. Fill your bottle and keep the line moving.')
    double_door('terrace', (29.6, 14.5), 90, GF + .01, 1.8, 2.26, WH, glass=GL, auto=False)
    for x in (8, 14, 20, 26):
        b.box(LED, (x - .6, 15.3, FF - .3), (x + .6, 15.42, FF - .26), skip='Z')
    # door to the roof top view
    b.door('roof', (4.5, 15.2), FF + .01, 1.18, 2.16, 90, DOOR); b.sign('roof', (4.36, 15.8, 7.08), 180, 'Roof Top View', 1.2, .32, **ROOM)

    def rack(x, y, z, rot, w, n=5):
        with b.at((x, y, z), rot):
            for sx in (0, w / 2, w):
                for sy in (-.15, .15):
                    b.box(BLK, (sx - .015, sy - .015, 0), (sx + .015, sy + .015, .12 + n * .38 - .27), skip='zZ')
            for i in range(n):
                z = .12 + i * .38
                for k in range(5):
                    b.box(BLK, (0, -.15 + k * .07, z), (w, -.13 + k * .07, z + .012), skip='xX')
            b.collider_box((w / 2, 0, .9 * n / 5), (w / 2, .17, .9 * n / 5), name='rack')

    SHOE = [b.mat('paint_slip_navy', '#2B3550'), BLK, PAINT['brown'], PAINT['pink'], b.mat('paint_slip_grey', '#7C8086'), PAINT['blue'], b.mat('paint_slip_cream', '#D8CDA4')]

    def slipper(x, y, rot, z, m, kind):
        """one left/right slipper: sole outline plus a strap"""
        with b.at((x, y, z), rot):
            out = [(-.045, -.13), (.04, -.13), (.05, 0), (.052, .09), (.02, .14), (-.03, .135), (-.052, .06), (-.04, -.02)]
            b.poly(m, [(px, py, .028) for px, py in out], face=(0, 0, 1))
            for i in range(8):
                p, q = out[i], out[(i + 1) % 8]
                b.quad(m, (p[0], p[1], 0), (q[0], q[1], 0), (q[0], q[1], .028), (p[0], p[1], .028), face=(p[0] + q[0], p[1] + q[1] - .005, 0))
            if kind == 0:                    # slide: one broad strap
                b.quad(m, (-.056, -.0, .03), (-.04, 0, .075), (-.04, .09, .07), (-.056, .09, .03), face=(-1, 0, .3)); b.quad(m, (.056, 0, .03), (.04, 0, .075), (.04, .09, .07), (.056, .09, .03), face=(1, 0, .3))
                b.quad(m, (-.04, 0, .075), (.04, 0, .075), (.04, .09, .07), (-.04, .09, .07), face=(0, 0, 1))
            elif kind == 1:                  # flip-flop: a V of two thongs
                for sx in (-1, 1):
                    b.quad(DK, (sx * .05, -.02, .03), (sx * .047, .01, .03), (0, .1, .05), (0, .075, .05), face=(0, 0, 1))
            else:                            # clog or shoe: closed toe
                b.box(m, (-.048, .0, .028), (.048, .13, .08), skip='z'); b.box(m, (-.046, -.125, .028), (.046, -.095, .085), skip='z')

    def pair(x, y, rot, z, m, kd):
        ca, sa = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        for s in (-1, 1):
            j = R.uniform(-.03, .05)
            slipper(x + s * .065 * ca - j * sa, y + s * .065 * sa + j * ca, rot + R.uniform(-14, 14), z, m, kd)

    # ---- GROUND, east wall: the carrom room and the prayer room
    double_door('carrom', (4.5, 6.0), 90, GF + .01, 1.9, 2.36, DOOR)
    b.sign('carrom', (4.36, 6.95, 3.12), 180, 'Carrom Room', 1.2, .36, **ROOM)
    # prayer room: an open doorway with a curtain drawn half aside, a shoe rack and everybody's footwear outside
    CURT = b.mat('fabric_curtain', '#6F8A7E', rough=.95)
    b.tube(STL, (4.5, -7.95, 2.5), (4.5, -6.45, 2.5), .014, 6)
    for y0, y1 in ((-7.88, -7.42), (-6.98, -6.52)):
        n = 6
        for k in range(n):
            ya, yb = y0 + (y1 - y0) * k / n, y0 + (y1 - y0) * (k + 1) / n
            xa, xb = 4.5 + (.035 if k % 2 else -.035), 4.5 + (-.035 if k % 2 else .035)
            for f in (-1, 1):
                b.quad(CURT, (xa, ya, GF + .04), (xb, yb, GF + .04), (xb, yb, 2.5), (xa, ya, 2.5), face=(f, 0, 0))
    b.sign('prayer', (4.36, -7.2, 2.86), 180, 'Prayer Room', 1.2, .34, **ROOM)
    b.sign('prayershoes', (4.36, -8.45, 1.95), 180, 'PLEASE|LEAVE YOUR|FOOTWEAR|OUTSIDE', .56, .62, bg='#F5F3EC', fg='#26272A', border='#26272A')
    b.sign('silence', (4.36, -9.12, 1.95), 180, 'SILENCE|PLEASE', .42, .3, bg='#F5F3EC', fg='#26272A', border='#26272A')
    rack(4.15, -5.95, GF, 90, 1.3, 3)
    for i in range(7):
        pair(4.15 + R.uniform(-.03, .03), -5.75 + (i % 4) * .3, 90 + R.uniform(-6, 6), GF + .135 + (i // 4) * .38, R.choice(SHOE), R.choice((0, 1, 2)))
    for x, y in ((3.6, -6.15), (3.75, -8.15), (3.45, -7.75), (3.85, -6.5)):
        pair(x, y, R.uniform(-110, -70), GF + .003, R.choice(SHOE), R.choice((0, 0, 1)))
    # ---- GROUND, back of the stair hall: the squash court
    double_door('squash', (4.5, 18.6), 90, GF + .01, 1.7, 2.26, WH, glass=GL)
    b.sign('squash', (4.36, 19.45, 2.98), 180, 'Squash Court', 1.2, .34, **ROOM)
    b.sign('nonmark', (4.36, 20.85, 1.95), 180, 'ONLY NON|MARKING|SHOES|ALLOWED IN|THE SQUASH|COURT', .46, .62, bg='#F5F3EC', fg='#26272A')
    b.sign('footwear', (4.36, 21.5, 1.95), 180, 'PLEASE|LEAVE YOUR|FOOTWEAR|OUTSIDE', .56, .62, bg='#F5F3EC', fg='#26272A', border='#26272A')
    for k, yy in enumerate((20.7, 21.15, 21.6)):      # shoes left outside the squash door
        b.box(BLK, (4.02, yy, GF), (4.3, yy + .1, GF + .08)); b.box(BLK, (4.04, yy + .14, GF), (4.32, yy + .24, GF + .08))
    # ---- FIRST FLOOR: the snooker room straight above the squash court, and the gym off the gallery
    double_door('snooker', (4.5, 18.6), 90, FF + .01, 1.7, 2.26, DOOR)
    b.sign('snooker', (4.36, 19.45, FF + 2.53), 180, 'Snooker Room', 1.2, .34, **ROOM)
    b.sign('nofood2', (4.36, 20.85, FF + 1.5), 180, 'PLEASE|NO FOOD|OR DRINK|ALLOWED', .42, .5, bg='#F5F3EC', fg='#26272A', border='#26272A')
    chair(-4.3, 23.9, 100, FF); chair(-4.3, 22.9, 85, FF); b.seat('landing', (-4.3, 23.9, FF + .44), look=0, label='Sit')
    # the gym door: glass, black shoe racks and everybody's slippers along the gallery
    double_door('gym', (4.5, 5.6), 90, FF + .01, 2.0, 2.36, WH, glass=GL, inward=True)
    with b.at((4.5, 7.62, ST), 90):
        glaze(dict(s=0, w=.78, z0=GF, z1=2.85, nx=1, nz=2), WH, GL)
    b.collider_box((4.5, 8.01, 1.6 + ST), (.05, .39, 1.2), name='sidelight')
    b.sign('gym', (4.36, 7.0, FF + 2.67), 180, 'Gymnasium', 1.2, .36, **ROOM)
    rack(4.15, 9.0, FF, 90, 1.3); rack(4.15, 11.35, FF, 90, 1.8)
    taken = []
    for k in range(46):
        for _ in range(40):
            if R.random() < .78:
                x, y = R.uniform(2.55, 4.2), R.uniform(3.9, 10.9)
                if 6.1 < y < 7.3 and R.random() < .8:         # people do keep a thin path to the door
                    continue
                if x < 3.15 and R.random() < .75:             # and a strip to walk along the parapet
                    continue
                if x > 3.75 and 8.8 < y < 10.5: continue
            else:
                x, y = R.uniform(2.4, 3.8), R.uniform(11.15, 13.3)
                if y < 12.6 and x < 3.2 and R.random() < .7: continue
            if all((x - a) ** 2 + (y - c) ** 2 > .085 for a, c in taken):
                taken.append((x, y)); break
        else:
            continue
        pair(x, y, R.uniform(-60, -120) + (180 if R.random() < .15 else 0), FF + .003, R.choice(SHOE), R.choice((0, 0, 1, 1, 2)))
    for i in range(16):                      # and some on the racks
        z = FF + .135 + R.randrange(5) * .38
        if i < 8:
            slipper(4.15, 9.1 + i * .15, 90 + R.uniform(-6, 6), z, R.choice(SHOE), R.choice((0, 1, 2)))
        else:
            slipper(4.15, 11.5 + (i - 8) * .2, 90 + R.uniform(-6, 6), z, R.choice(SHOE), R.choice((0, 1, 2)))
    b.tube(BLK, (3.95, 5.05, FF), (3.95, 5.05, FF + 1.3), .018, 5); b.cyl(BLK, (3.95, 5.05), .15, FF, FF + .03, 8)
    b.sign('gymrule', (3.9, 5.05, FF + 1.5), 180, 'SHOES OUTSIDE|CLEAN SHOES|ONLY INSIDE', .4, .34, bg='#F5F3EC', fg='#8A1F1F', double=True)
    b.marker('info', 'gymdoor', (4.1, 5.2, FF + 1.25), 0, title='Gym', text='Slippers outside, clean shoes inside.|Carry a towel.|Put the weights back on the rack. Rush hour is 6 to 8 pm.')
    # ---- SECOND FLOOR: table tennis (its door leaves belong to the hall)
    b.sign('tt', (4.36, 12.4, SF + 2.53), 180, 'Table Tennis', 1.2, .36, **ROOM)
    b.sign('nofood3', (4.36, 13.62, SF + 1.5), 180, 'PLEASE|NO FOOD|OR DRINK|ALLOWED', .42, .5, bg='#F5F3EC', fg='#26272A', border='#26272A')
    # ---- ceiling lights and zones
    for y in (-11, -7, -3, 1, 5, 9):
        led(-1.4, y, FLAT - .01, .7, .7)
    for x, y in ((3.4, -10), (3.4, -4), (3.4, 2), (3.4, 8), (1.5, 15.5), (1.5, 20.5), (-3, 20.8), (0, 12.2), (-3.4, 12.2)):
        led(x, y, FF - .29, .55, .55)
    for x, y in ((3.3, -6), (3.3, 3)):
        led(x, y, FLAT - .01)
    for x, y in ((1.5, 15.5), (0, 12.2), (1.5, 21.5), (-2.5, 21.5)):
        led(x, y, SF - .29, .55, .55)
    for x, y in ((1.5, 15.5), (0, 12.3), (-3.2, 16.2)):
        led(x, y, TOW - .01)
    b.zone('foyer', (-5, -14, GF - .1), (4.5, 11, FLAT), cam=5.5, label='SAC lobby', place='sac')
    b.zone('stairhall', (-5, 11, GF - .1), (4.5, 24.9, TOW), cam=3.6, label='')
    b.zone('gallery', (G1, -14, FF - .05), (4.5, 11, FLAT), cam=3.4, label='')
    b.zone('passage', (4.5, 14, GF - .1), (29.6, 16.7, FF - .2), cam=3.4, label='')
    for i, (x, y, z) in enumerate(((-1, -10, 5), (-1, -2, 5), (1.5, 7, 3.6), (1.5, 16, 3.8), (3.2, 0, 7.2), (14, 15.4, 3.8), (24, 15.4, 3.8), (1.5, 21, FF + 2.9), (1.5, 15, SF + 2.5))):
        b.light(f'foyer{i}', (x, y, z), color='#FFF3E0', power=16, range=13)
    b.npc('slippers', (1.6, 12.3, FF), look=0, role='student', pose='stand', line='Meri chappal kahan gayi? Yahin toh rakhi thi.')
    b.marker('sound', 'foyer', (-1, -6, 2), 0, kind='chatter', radius=12)

# juice machine and notice boards stand outside the glass doors, under the porch
with b.obj('DET_porch'):
    OR = b.mat('paint_juice', '#E8641E')
    b.box(OR, (-4.55, -15.05, GF), (-3.35, -14.2, 2.5), collide=True, name='juice')
    b.box(BLK, (-4.4, -15.06, 1.35), (-3.95, -15.045, 2.15)); b.box(LED, (-4.36, -15.075, 1.39), (-3.99, -15.06, 2.11), skip='Y'); b.box(PAPER, (-3.85, -15.07, 1.2), (-3.45, -15.05, 2.1))
    for k in range(3):
        for j in range(3):
            b.cyl(PAINT['yellow'], (-4.29 + k * .115, -15.05), .001, 1.4, 1.41, 3)
            disc(PAINT['orange'], (-4.29 + k * .115, -15.085, 1.5 + j * .13), .05, 'y', .02, 8)
    b.box(BLK, (-4.12, -15.07, .75), (-3.78, -15.045, 1.0))
    b.box(PAPER, (-4.55, -15.02, 2.5), (-3.35, -14.96, 2.86))
    for x, y0, ff in ((-4.86, -20.3, 1), (4.36, -20.3, -1)):       # the two notice boards, one on each side
        b.box(DK, (x - .03, y0, 1.35), (x + .03, y0 + 1.9, 2.6)); b.box(b.mat('fabric_green', '#2F6B4A'), (x - .04, y0 + .06, 1.41), (x + .04, y0 + 1.84, 2.54))
        for k in range(8):
            u, v = y0 + .15 + (k % 4) * .43, 1.5 + (k // 4) * .52
            b.quad((PAPER, PAPER, PAINT['yellow'], PAPER, PAINT['pink'])[k % 5], (x + ff * .046, u, v), (x + ff * .046, u + .3, v), (x + ff * .046, u + .3, v + .42), (x + ff * .046, u, v + .42), face=(ff, 0, 0))
    b.box(DK, (2.55, -14.17, 1.3), (4.2, -14.12, 2.5)); b.box(b.mat('fabric_green', '#2F6B4A'), (2.6, -14.18, 1.35), (4.15, -14.165, 2.45))
    for k in range(6):
        u, v = 2.7 + (k % 3) * .48, 1.42 + (k // 3) * .5
        b.quad(PAPER if k % 3 else PAINT['yellow'], (u, -14.185, v), (u + .3, -14.185, v), (u + .3, -14.185, v + .4), (u, -14.185, v + .4), face=(0, -1, 0))
    for y in (-23.8, -17.0):                 # stone sitting ledges inside the porch
        x0 = -7.05 if y < -20 else 3.4
        b.box(STEP, (x0, y - 1.4, GF), (x0 + .5 if y < -20 else 4.36, y + 1.4, GF + .42), collide=True, name='ledge')
        b.seat(f'porch{int(-y)}', (x0 + .25 if y < -20 else 3.9, y, GF + .42), look=0 if y < -20 else 180, label='Sit')
b.sign('juice', (-3.95, -15.03, 2.68), -90, 'FRESH JUICE', 1.1, .3, bg='#F5F3EC', fg='#1F8A3C', lit=.8)
b.marker('info', 'juice', (-3.95, -15.2, 1.6), 0, title='FRESH JUICE', text='Fresh orange juice machine.|Oranges in, a glass out. It takes a minute.')
b.marker('info', 'porchnotice', (-4.7, -19.3, 2.0), 0, title='SAC notice board', text='SAC Timings|Mon to Fri: 6 to 9 am, 4 to 9 pm|Saturday: 6 to 9 am, 4:30 to 9:30 pm|Sunday / holidays: 9:30 am to 1 pm, 4 to 8 pm')
b.npc('porch', (1.9, -22.9, GF), look=200, role='student', pose='stand', line='Court khaali hai kya? Hum chaar log hain.')
# ==========================================================================================
#  BADMINTON HALL
# ==========================================================================================
def truss(m, p, q, zb, zt, ends=0.0, n=8, r=.045, collide=False):
    """steel roof truss between plan points p and q: bottom chord at zb, rafters rising to zt in the middle"""
    P = lambda k: (p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k)
    top = lambda k: zb + ends + (zt - zb - ends) * (1 - abs(2 * k - 1))
    b.tube(m, (*P(0), zb), (*P(1), zb), r, 4)
    for a, c in ((0, .5), (.5, 1)):
        b.tube(m, (*P(a), top(a)), (*P(c), top(c)), r, 4)
    for i in range(1, n):
        k = i / n
        b.tube(m, (*P(k), zb), (*P(k), top(k)), r * .6, 4)
        k2 = (i + 1) / n if k < .5 else (i - 1) / n
        b.tube(m, (*P(k), zb), (*P(k2), top(k2)), r * .6, 4)


with b.obj('INT_badminton'):
    GRW = b.mat('plaster_bottle', '#3F9468'); GRD = b.mat('plaster_bottle_dark', '#2C7150'); WOODF = b.mat('wood_court', '#D2B07C', rough=.45)
    WALK = b.mat('stone_walk', '#D9D0BC', rough=.4); EDGE = b.mat('wood_edge', '#5A2B22', rough=.5); LINE = b.mat('paint_line', '#F7F6F0', rough=.6)
    TRG = b.mat('metal_truss_green', '#33453F', rough=.55); NET = b.mat('glass_net', '#4A1F28', alpha=.32, two_sided=True)
    GDOOR = b.mat('wood_door_green', '#2F6E4C', rough=.6)
    X0, X1, Y0, Y1 = -43.87, -5.13, -18.87, 8.37
    LW = 38.75
    L_(GRW, (-44, -19), (-5, -19), GF, EAVE1, op_h1s)
    L_(GRD, (-44, 8.5), (-44, -19), GF, EAVE1); L_(GRD, (-5, -19), (-5, 8.5), GF, EAVE1, op_h1e)
    L_(GRW, (-5, 8.5), (-44, 8.5), GF, EAVE1, flip(op_h1n, 39))
    for x, f in ((-43.86, 1), (-5.14, -1)):
        b.poly(GRD, [(x, -19, EAVE1), (x, 8.5, EAVE1), (x, YR, RIDGE1 - .05)], face=(f, 0, 0))
    for i in range(1, 4):                       # pilasters between the four bays, both long walls
        x = -44 + i * BW
        b.box(GRD, (x - .22, -18.87, GF), (x + .22, -18.55, EAVE1), collide=True, name='pil', skip='zZ')
        b.box(GRD, (x - .22, 8.12, GF), (x + .22, 8.37, EAVE1), skip='zZ')
    b.box(GRD, (X0, -18.87, EAVE1 - .5), (X1, -18.6, EAVE1 - .15)); b.box(GRD, (X0, 8.1, EAVE1 - .5), (X1, 8.37, EAVE1 - .15))
    YW = 1.5                                    # wooden floor up to here, then the cream walkway
    flat(WOODF, X0, Y0, X1, YW - .18, GF, uvk=1.8); flat(EDGE, X0, YW - .18, X1, YW, GF); flat(WALK, X0, YW, X1, Y1, GF)
    b.box(EDGE, (X0, Y0, GF), (X1, Y0 + .02, GF + .12)); b.box(EDGE, (X0, Y1 - .02, GF), (-28.8, Y1, GF + .12))
    CY = -8.65
    zc = GF + .006
    def ln(x0, y0, x1, y1):
        flat(LINE, x0, y0, x1, y1, zc)
    for i in range(4):
        cx = -44 + BW * (i + .5)
        t = .045                                # 40 mm lines on a real court, drawn a hair wider to survive distance
        for sx in (-3.05, -2.59, 2.59 - t, 3.05 - t):
            ln(cx + sx, CY - 6.7, cx + sx + t, CY + 6.7)
        for sy in (-6.7, 6.7 - t, -5.94, 5.94 - t, -1.98 - t, 1.98):
            ln(cx - 3.05, CY + sy, cx + 3.05, CY + sy + t)
        ln(cx - t / 2, CY - 6.7, cx + t / 2, CY - 1.98); ln(cx - t / 2, CY + 1.98, cx + t / 2, CY + 6.7)
        for sx in (-3.05, 3.05):                # white posts on weighted feet
            b.cyl(WH, (cx + sx, CY), .035, GF, GF + 1.55, 8); b.box(WH, (cx + sx - .16, CY - .28, GF), (cx + sx + .16, CY + .28, GF + .1))
        # the net sags to 1.524 in the middle: two quads, tape on top
        for s in (-1, 1):
            b.quad(NET, (cx, CY, GF + .76), (cx + s * 3.05, CY, GF + .79), (cx + s * 3.05, CY, GF + 1.52), (cx, CY, GF + 1.494))
            for f in (-1, 1):
                b.quad(PAPER, (cx, CY + f * .006, GF + 1.46), (cx + s * 3.05, CY + f * .006, GF + 1.486), (cx + s * 3.05, CY + f * .006, GF + 1.55), (cx, CY + f * .006, GF + 1.524), face=(0, f, 0))
        for k in range(1, 24):                  # vertical cords, so the net reads as a net up close
            x = cx - 3.05 + k * 6.1 / 24
            b.box(EDGE, (x - .003, CY - .002, GF + .78), (x + .003, CY + .002, GF + 1.47), skip='zZxX')
        for k in range(1, 5):
            z = GF + .78 + k * .14
            b.box(EDGE, (cx - 3.05, CY - .002, z - .003), (cx + 3.05, CY + .002, z + .003), skip='zZxX')
        b.collider_box((cx, CY, GF + .8), (3.1, .03, .8), name='net')
        # COURT card on the wall
        px = -44 + i * BW + 1.35
        b.quad(PAPER, (px, -18.855, 1.75), (px + .72, -18.855, 1.75), (px + .72, -18.855, 2.8), (px, -18.855, 2.8), face=(0, 1, 0))
        with b.at((px + .53, -18.845, 1.88), 180):
            digit(str(4 - i), .34, .52, BLK)
        b.box(BLK, (px + .1, -18.85, 2.52), (px + .62, -18.845, 2.68))
        if i < 3:                               # tall white umpire chairs between the courts
            ux, uy = cx + BW / 2, CY
            for sx in (-1, 1):
                for sy in (-1, 1):
                    b.tube(WH, (ux + sx * .42, uy + sy * .4, GF), (ux + sx * .24, uy + sy * .22, GF + 1.5), .024, 5)
            for k in range(1, 5):
                f = k / 5
                b.tube(WH, (ux - .42 + .18 * f, uy - .4 + .18 * f, GF + 1.5 * f), (ux - .42 + .18 * f, uy + .4 - .18 * f, GF + 1.5 * f), .016, 4)
                b.tube(WH, (ux + .42 - .18 * f, uy - .4 + .18 * f, GF + 1.5 * f), (ux + .42 - .18 * f, uy + .4 - .18 * f, GF + 1.5 * f), .016, 4)
            b.box(WH, (ux - .27, uy - .25, GF + 1.5), (ux + .27, uy + .25, GF + 1.55)); b.box(WH, (ux - .27, uy - .27, GF + 1.6), (ux + .27, uy - .23, GF + 2.1))
            b.box(WH, (ux - .3, uy - .25, GF + 1.76), (ux - .26, uy + .28, GF + 1.8)); b.box(WH, (ux + .26, uy - .25, GF + 1.76), (ux + .3, uy + .28, GF + 1.8))
            b.collider_box((ux, uy, GF + .9), (.4, .4, .9), name='umpire')
    # roof steel
    for i in range(9):
        x = -44 + 39 * i / 8 if 0 < i < 8 else (-43.7 if i == 0 else -5.3)
        truss(TRG, (x, -18.8), (x, 8.3), EAVE1 - .25, RIDGE1 - .38, 0, 10, .06)
    for k in range(5):
        for s in (-1, 1):
            y = YR + s * (1.0 + k * 2.95); z = RIDGE1 - .27 - abs(y - YR) * k1
            b.box(TRG, (X0, y - .04, z - .08), (X1, y + .04, z), skip='xXZ')
    for i in range(8):
        for y in (-15, -8.6, -2.2):
            x = -41.6 + i * 4.87
            led(x, y, EAVE1 - .18, .55, .3); b.tube(BLK, (x, y, EAVE1 - .18), (x, y, EAVE1 + .4), .012, 3)
    # viewing steps at the back of the walkway ("Badminton Gallery" on the direction board)
    for x0, x1 in ((-43.6, -30.6), (-25.2, -7.2)):
        b.box(WALK, (x0, 7.35, GF), (x1, Y1, GF + .4), collide=True, name='tier', skip='zY'); b.box(WALK, (x0, 7.85, GF + .4), (x1, Y1, GF + .8), collide=True, name='tier', skip='zY')
        for f in (7.35, 7.85):
            b.box(EDGE, (x0, f - .012, GF + (.36 if f < 7.5 else .76)), (x1, f, GF + (.4 if f < 7.5 else .8)), skip='Y')
    for i in range(7):
        x = -41.5 + i * 1.7 if i < 4 else -23.5 + (i - 4) * 5.2
        b.seat(f'gal{i}', (x, 7.6, GF + .4), look=-90, label='Watch the match')
    for x in (-43.85,):                         # closed green doors on the far wall
        for y in (-14.5, 4.0):
            for f in (0,):
                b.box(GDOOR, (x, y, GF), (x + .05, y + 1.8, 2.75)); b.box(DK, (x + .05, y + .89, GF), (x + .056, y + .91, 2.75)); b.box(WH, (x + .05, y + .7, 1.45), (x + .08, y + .74, 1.75))
    b.box(GDOOR, (-29.05, 8.33, GF), (-28.82, 8.38, 2.85)); b.box(GDOOR, (-26.98, 8.33, GF), (-26.75, 8.38, 2.85)); b.box(GDOOR, (-29.05, 8.33, 2.77), (-26.75, 8.38, 2.95))
    # kit bags, bottles, a bin
    for i, (x, y, m) in enumerate(((-37.8, 7.05, PAINT['blue']), (-34.2, 7.0, BLK), (-20.5, 7.05, PAINT['red']), (-12.6, 7.0, BLK), (-34.0, -8.0, PAINT['orange']))):
        with b.at((x, y, GF), R.uniform(-20, 20)):
            b.box(m, (-.36, -.13, 0), (.36, .13, .24)); b.tube(DK, (-.2, 0, .24), (.2, 0, .3), .012, 4)
    b.cyl(GRN, (-6.0, 2.5), .2, GF, GF + .6, 8, r_top=.25)
    b.zone('badminton', (-44, -19, GF - .1), (-5, 8.5, EAVE1 + .5), cam=7, label='Badminton courts')
    for i, x in enumerate((-39, -29.3, -19.6, -9.9)):
        for j, y in enumerate((-12.5, -4)):
            b.light(f'bad{i}{j}', (x, y, 7.6), color='#F4F7FF', power=46, range=21)
    # two courts with a rally on, two free ones
    CX = [-44 + BW * (i + .5) for i in range(4)]
    for i, c in ((1, 'a'), (3, 'b')):
        b.npc(f'bad{c}1', (CX[i] - .6, CY - 4.2, GF), look=90, role='student', pose='play', sport='badminton', court=c, line='Smash mat maar yaar, warm-up chal raha hai.')
        b.npc(f'bad{c}2', (CX[i] + .7, CY + 4.0, GF), look=-90, role='student', pose='play', sport='badminton', court=c, line='Out tha! Line ke bahar tha!')
        b.marker('sound', f'shuttle{c}', (CX[i], CY, 2.5), 0, kind='shuttle', radius=20); b.marker('sound', f'squeak{c}', (CX[i], CY + 3, .6), 0, kind='squeak', radius=16)
    b.npc('badspec1', (-22.0, 7.6, GF + .4), look=-90, role='student', pose='sit', line='Winner stays. Next hum hain.')
    b.npc('badspec2', (-20.9, 7.6, GF + .4), look=-90, role='student', pose='sit', line='Racket ki gutting toot gayi, sunday ko karwani hai.')
    b.npc('badwait', (-13.2, 3.2, GF), look=-100, role='student', pose='stand', line='15 point ka game, jaldi khatam karo!')
    b.marker('play', 'shuttle1', (CX[0], CY + 3.6, GF), facing(-90), kind='shuttle', court=4)
    b.marker('play', 'shuttle2', (CX[2], CY + 3.6, GF), facing(-90), kind='shuttle', court=2)
    for i, (x, y) in enumerate(((-37.2, -3.0), (-41.0, -13.8), (-18.0, -12.5), (-33.8, 3.0), (-16.6, 2.6))):
        b.marker('prop', f'shuttle{i}', (x, y, GF + .06), 0, kind='shuttle')
    b.marker('prop', 'basket1', (-31.5, 5.6, GF + .15), 0, kind='basketball')

# ==========================================================================================
#  FEST STORE (beside badminton)
# ==========================================================================================
with b.obj('INT_store'):
    flat(ST1, -35.87, 8.62, -23, 15.77, GF); flat(CR, -35.87, 8.62, -23, 15.77, 4.25, up=-1)
    b.collider_box((-29.4, 12.2, 4.35), (6.5, 3.6, .1), name='ceil')
    W(CR, (-23, 8.6), (-23, 15.8), GF, 4.3, t=.2, name='store')
    double_door('store', (-28.8, 8.5), 0, GF + .01, 1.8, 2.26, GDOOR)
    def carton(x, y, z, sx, sy, sz, rot, m=CARD, collide=False):
        with b.at((x, y, z), rot):
            b.box(m, (-sx / 2, -sy / 2, 0), (sx / 2, sy / 2, sz)); b.box(PAPER if m == CARD else BLK, (-.03, -sy / 2 - .003, sz * .55), (.03, sy / 2 + .003, sz + .003), skip='z')
            if collide: b.collider_box((0, 0, sz / 2), (sx / 2, sy / 2, sz / 2), name='carton')
    random_state = R.getstate(); R.seed(21)
    for k in range(26):                         # the big heap at the west end
        x = R.uniform(-35.2, -31.6); y = R.uniform(9.2, 15.2); lvl = R.choice((0, 0, .45, .85)) if x < -33 else R.choice((0, 0, .4))
        carton(x, y, GF + lvl, R.uniform(.5, 1.1), R.uniform(.4, .8), R.uniform(.3, .6), R.uniform(0, 90))
    b.collider_box((-33.6, 12.2, GF + .6), (2.2, 3.4, .6), name='heap')
    for k in range(9):                          # loose flattened sheets leaning and lying about
        x, y = R.uniform(-31.2, -29.8), R.uniform(12.2, 15.3)
        with b.at((x, y, GF + .02 + k * .012), R.uniform(0, 180)):
            b.box((CARD, PAPER, DK)[k % 3], (-.7, -.45, 0), (.7, .45, .01))
    cols = [PAINT[c] for c in ('red', 'blue', 'yellow', 'green', 'pink', 'orange')]
    for k, (x, y, z, s) in enumerate(((-24.0, 14.9, 0, 1.1), (-24.0, 13.6, 0, 1.0), (-24.1, 14.7, 1.1, .8), (-25.3, 15.1, 0, .9), (-24.0, 12.4, 0, .8), (-24.0, 10.4, 0, .95))):
        with b.at((x, y, GF + z), R.uniform(-9, 9)):   # painted boxes: colour fields, stripes, handprints
            h = s / 2
            b.box(cols[k % 6], (-h, -h, 0), (h, h, s), collide=True, name='pbox')
            for f, ang in enumerate((0, 90, -90)):
                with b.at((0, 0, 0), ang):
                    c1, c2 = cols[(k + f + 1) % 6], cols[(k + f + 3) % 6]
                    b.quad(c1, (-h, -h - .004, 0), (h, -h - .004, 0), (h, -h - .004, s * .34), (-h, -h - .004, s * .5), face=(0, -1, 0))
                    b.poly(c2, [(-h * .7 + .28 * s * math.cos(a * .7), -h - .007, s * .7 + .16 * s * math.sin(a * .7)) for a in range(9)], face=(0, -1, 0))
                    with b.at((h * .35, -h - .009, s * .52)):     # hand print: palm and five fingers
                        hs = .17 * s
                        b.quad(PAPER, (-hs * .5, 0, 0), (hs * .5, 0, 0), (hs * .55, 0, hs), (-hs * .55, 0, hs), face=(0, -1, 0))
                        for q in range(4):
                            fx = -hs * .45 + q * hs * .3
                            b.quad(PAPER, (fx - hs * .1, 0, hs * 1.05), (fx + hs * .1, 0, hs * 1.05), (fx + hs * .1 + (q - 1.5) * hs * .12, 0, hs * (1.75 + (q in (1, 2)) * .2)), (fx - hs * .1 + (q - 1.5) * hs * .12, 0, hs * (1.75 + (q in (1, 2)) * .2)), face=(0, -1, 0))
                        b.quad(PAPER, (hs * .55, 0, hs * .2), (hs * 1.0, 0, hs * .75), (hs * .85, 0, hs * .9), (hs * .5, 0, hs * .5), face=(0, -1, 0))
    # tall black SPREE board, paint tins, a table of bottles, and the hourglass
    b.box(BLK, (-27.0, 15.2, GF), (-26.1, 15.4, 2.75), collide=True, name='spree')
    b.sign('spree', (-26.55, 15.19, 1.65), -90, 'S|P|R|E|E', .7, 2.0, bg='#17171A', fg='#F7F3EA', font='hand')
    b.sign('waves', (-25.3, 14.64, 1.0), -90, 'WAVES|QUARK|SPREE', .5, .4, bg='#C22A2E', fg='#ffffff', font='hand')
    table(CARD, BLK, -29.4, 15.1, 0, 1.6, .7, .74, GF)
    for k in range(14):
        b.cyl(cols[k % 6], (-30.05 + (k % 7) * .2, 14.95 + (k // 7) * .25), .045, GF + .74, GF + .9 + (k % 3) * .04, 6)
    for k in range(7):
        b.cyl(cols[(k * 2) % 6], (-27.9 + (k % 4) * .22, 14.9 + (k // 4) * .28), .09, GF, GF + .2, 8)
    hx, hy = -28.3, 13.2
    b.cyl(BLK, (hx, hy), .42, GF, GF + .08, 10); b.cyl(BLK, (hx, hy), .42, GF + 1.72, GF + 1.8, 10)
    b.cyl(PAINT['yellow'], (hx, hy), .34, GF + .08, GF + .9, 10, r_top=.04, cap=False); b.cyl(b.mat('paint_glass', '#CFE3E8'), (hx, hy), .04, GF + .9, GF + 1.72, 10, r_top=.34, cap=False)
    for k in range(3):
        a = 2 * math.pi * k / 3
        b.tube(BLK, (hx + .38 * math.cos(a), hy + .38 * math.sin(a), GF), (hx + .38 * math.cos(a), hy + .38 * math.sin(a), GF + 1.75), .022, 5)
    b.collider_cyl((hx, hy, GF + .9), .42, .9, name='hourglass')
    led(-27.5, 11.5, 4.24, 1.0, .3)
    b.zone('store', (-35.9, 8.6, GF - .1), (-23, 15.8, 4.3), cam=3.0, label='Fest store'); b.light('store', (-27.5, 11.5, 3.7), color='#FFF3DC', power=16, range=11)
    b.marker('info', 'store', (-26.5, 14.6, 1.5), 0, title='Fest store', text='Waves, Quark, Spree: the props of all three fests sleep here.|Do not knock the hourglass over. It still runs.')
    R.setstate(random_state)

# ==========================================================================================
#  LOBBY OF THE DANCE HALL (the middle block on the north side). The first model had the squash court here;
#  the owner places the squash court at the back of the stair hall, so the old court is closed off as the
#  music room (the bulletin lists one in the SAC; that it is this room is a guess).
# ==========================================================================================
with b.obj('INT_annexe'):
    slabs(-12.1, 8.62, -5.12, 15.88, GF, 1.2); stripe(-11.9, 9.0, -5.1, 9.0, GF)
    flat(CR, -12.1, 8.62, -5.12, 15.88, 4.3, up=-1); b.collider_box((-8.6, 12.2, 4.4), (3.5, 3.7, .1), name='ceil')
    W(CR, (-12.2, 8.6), (-12.2, 15.9), GF, 4.3, t=.2, name='music')
    skirt(SKIRT, (-12.1, 15.88), (-12.1, 8.62), GF, off=.012)
    b.door('music', (-12.09, 11.7), GF + .01, .95, 2.2, 90, DOOR, auto=False, locked='The music room is locked.', label='Locked')
    b.box(DK, (-12.08, 12.45, 1.4), (-12.05, 12.52, 1.6)); b.sign('music', (-12.085, 12.18, 2.92), 0, 'Music Room', 1.1, .32, **ROOM)
    # three-seat steel bench, wall fans
    with b.at((-8.2, 15.35, GF), 0):
        for i in range(3):
            x = -.85 + i * .6
            b.box(STL, (x, -.42, .42), (x + .52, .02, .45)); b.quad(STL, (x, .04, .47), (x + .52, .04, .47), (x + .52, .16, .88), (x, .16, .88), face=(0, -1, 0)); b.quad(STL, (x, .06, .47), (x + .52, .06, .47), (x + .52, .18, .88), (x, .18, .88), face=(0, 1, 0))
        for i in range(4):
            x = -.88 + i * .6
            b.tube(STL, (x, -.4, .62), (x, .06, .62), .016, 5); b.tube(STL, (x, -.4, .42), (x, -.4, .62), .016, 5)
        b.box(BLK, (-.85, -.22, .36), (.92, -.14, .42))
        for x in (-.6, .66):
            b.tube(STL, (x, -.18, .36), (x, -.45, .02), .02, 5); b.tube(STL, (x, -.18, .36), (x, .12, .02), .02, 5)
        b.collider_box((0, -.1, .4), (.95, .3, .4), name='bench')
        for i in range(3):
            b.seat(f'annexe{i}', (-.59 + i * .6, -.2, .45), look=-90, label='Sit')
    wallfan(-9.4, 15.8, 3.3, -90); wallfan(-6.6, 15.8, 3.3, -90)
    double_door('dance', (-10.4, 16), 0, GF + .01, 1.7, 2.26, DOOR)
    b.sign('dance', (-9.55, 15.86, 2.98), -90, 'DANCE HALL', 1.3, .34, bg='#1F7A4A', fg='#ffffff')
    led(-8.6, 12.2, 4.29, 1.2, .25)
    b.zone('annexe', (-12.2, 8.6, GF - .1), (-5, 15.9, 4.3), cam=3.4, label='Dance hall lobby')
    b.light('annexe', (-8.6, 12.2, 3.6), color='#F4F7FF', power=10, range=9)

# ==========================================================================================
#  SQUASH: ground floor, behind the door at the back of the stair hall (the owner's word). A short waiting
#  strip, the glass back wall and the court. The snooker room lies on top of it, so the court is lower than a
#  full-height one (3.9 m clear): the out line is drawn at 3.6 m.
# ==========================================================================================
with b.obj('INT_squash'):
    WHITE = b.mat('plaster_squash', '#EFEDE4'); RED = PAINT['red']
    RX0, RX1, RY0, RY1 = 4.62, XS - .1, 16.82, 24.78
    CXB, CXF, CYa, CYb, CH = 7.0, 16.75, 17.6, 24.0, FF - .27        # glass, front wall, side walls, ceiling
    OUTL = GF + 3.6
    slabs(RX0, RY0, CXB, RY1, GF, 1.2); stripe(6.4, RY0, 6.4, RY1, GF)
    W(CR, (XS, 16.7), (XS, 24.9), GF, FF - .25, t=.2, name='sq')
    skirt(SKIRT, (RX0, RY0 - .01), (CXB, RY0 - .01), GF, off=.012); skirt(SKIRT, (CXB, RY1 + .01), (RX0, RY1 + .01), GF, off=.012)
    flat(b.mat('wood_squash', '#D9BD8C', rough=.45), CXB, CYa, CXF, CYb, GF)
    b.box(WHITE, (CXF, CYa - .3, GF), (CXF + .25, CYb + .3, CH), collide=True, name='sq', skip='z'); b.box(WHITE, (CXB - .1, CYa - .25, GF), (CXF, CYa, CH), collide=True, name='sq', skip='z')
    b.box(WHITE, (CXB - .1, CYb, GF), (CXF, CYb + .25, CH), collide=True, name='sq', skip='z'); flat(WHITE, CXB, CYa, CXF, CYb, CH - .004, up=-1)
    b.box(CR, (CXB - .12, CYa - .3, 2.75), (CXB + .06, CYb + .3, CH), collide=True, name='sqhead')
    b.box(BLK, (CXF - .03, CYa, GF), (CXF, CYb, GF + .43)); b.box(RED, (CXF - .035, CYa, GF + .43), (CXF, CYb, GF + .48))
    b.box(RED, (CXF - .012, CYa, GF + 1.78), (CXF, CYb, GF + 1.83)); b.box(RED, (CXF - .012, CYa, OUTL), (CXF, CYb, OUTL + .05))
    for y, f in ((CYa, 1), (CYb, -1)):          # out line slopes down from the front wall to the glass
        b.quad(RED, (CXF, y + f * .012, OUTL), (CXB, y + f * .012, GF + 2.13), (CXB, y + f * .012, GF + 2.18), (CXF, y + f * .012, OUTL + .05), face=(0, f, 0))
    sx = CXF - 5.44
    cm = (CYa + CYb) / 2
    flat(RED, sx - .05, CYa, sx, CYb, GF + .006); flat(RED, CXB, cm - .025, sx, cm + .025, GF + .006)
    for y in (CYa, CYb - 1.6):
        flat(RED, sx - 1.65, y, sx - 1.6, y + 1.6, GF + .007); yy = y + 1.6 if y == CYa else y
        flat(RED, sx - 1.65, yy - .025, sx, yy + .025, GF + .007)
    # glass back wall in panels with clamps, one door (in line with the room door)
    for y0, y1 in ((CYa, 19.4), (20.3, 22.1), (22.12, CYb)):
        b.quad(GL, (CXB, y0, GF), (CXB, y1, GF), (CXB, y1, 2.75), (CXB, y0, 2.75)); b.collider_box((CXB, (y0 + y1) / 2, 1.6), (.03, (y1 - y0) / 2, 1.2), name='glass')
        for y in (y0 + .05, y1 - .05):
            for z in (GF + .06, 1.55, 2.68):
                b.box(WH, (CXB - .035, y - .05, z - .05), (CXB + .035, y + .05, z + .05))
    b.box(GL, (CXB - .01, 19.4, 2.55), (CXB + .01, 20.3, 2.75))
    with b.obj('DOOR_squashcourt', (CXB, 19.4, GF + .01), 90):
        b.quad(GL, (.01, 0, .02), (.88, 0, .02), (.88, 0, 2.08), (.01, 0, 2.08)); b.box(WH, (.0, -.03, .1), (.08, .03, .2)); b.box(WH, (.0, -.03, 1.85), (.08, .03, 1.95)); b.box(BLK, (.76, -.05, .95), (.8, .05, 1.2))
    # three-seat steel bench at the end of the waiting strip, a wall fan, framed etiquette
    with b.at((5.75, 24.38, GF), 0):
        for i in range(3):
            x = -.85 + i * .6
            b.box(STL, (x, -.42, .42), (x + .52, .02, .45)); b.quad(STL, (x, .04, .47), (x + .52, .04, .47), (x + .52, .16, .88), (x, .16, .88), face=(0, -1, 0)); b.quad(STL, (x, .06, .47), (x + .52, .06, .47), (x + .52, .18, .88), (x, .18, .88), face=(0, 1, 0))
        for i in range(4):
            x = -.88 + i * .6
            b.tube(STL, (x, -.4, .62), (x, .06, .62), .016, 5); b.tube(STL, (x, -.4, .42), (x, -.4, .62), .016, 5)
        b.box(BLK, (-.85, -.22, .36), (.92, -.14, .42))
        for x in (-.6, .66):
            b.tube(STL, (x, -.18, .36), (x, -.45, .02), .02, 5); b.tube(STL, (x, -.18, .36), (x, .12, .02), .02, 5)
        b.collider_box((0, -.1, .4), (.95, .3, .4), name='bench')
        for i in range(3):
            b.seat(f'squash{i}', (-.59 + i * .6, -.2, .45), look=-90, label='Sit')
    wallfan(5.75, 24.72, 3.3, -90)
    b.box(BLK, (5.3, 16.83, 1.4), (6.2, 16.87, 2.7)); b.marker('board', 'etiquette', (5.75, 16.875, 2.05), facing(90), kind='etiquette', w=.8, h=1.2)
    led(5.75, 20.8, FF - .255, .25, 1.2); led(9.5, 20.8, CH - .01, .9, .9); led(12, 20.8, CH - .01, .9, .9); led(14.5, 20.8, CH - .01, .9, .9)
    b.zone('squash', (4.6, 16.8, GF - .1), (XS, 24.8, CH), cam=3.4, label='Squash court')
    b.light('squash1', (12, 20.8, 3.9), color='#F4F7FF', power=30, range=14); b.light('squash2', (5.75, 20.8, 3.6), color='#F4F7FF', power=10, range=9)
    b.npc('squash1', (10.1, 19.5, GF), look=0, role='student', pose='play', sport='squash', court='s', wall=CXF - 10.1, line='Non-marking shoes pehen ke aana.')
    b.npc('squash2', (11.4, 22.3, GF), look=0, role='student', pose='play', sport='squash', court='s', wall=CXF - 11.4, line='Let! Phir se.')
    b.marker('sound', 'squash', (13, 20.8, 2), 0, kind='squash', radius=12)

# ==========================================================================================
#  DANCE HALL
# ==========================================================================================
with b.obj('INT_dance'):
    CHK = b.mat('checker_dance', '#C9CEC2', rough=.4); PALE = b.mat('plaster_dance', '#E9E2D2')
    flat(CHK, -22.47, 16.12, -5.93, 23.38, GF, uvk=.5)
    L_(PALE, (-5.8, 23.5), (-22.6, 23.5), GF, zD(23.5) - .2, flip(op_dn, 16.8))
    L_(PALE, (-22.6, 16), (-5.8, 16), GF, zD(16) - .2, [dict(s=12.2, w=1.7, z0=GF, z1=2.75)])
    for x, f in ((-22.46, 1), (-5.94, -1)):
        b.poly(PALE, [(x, 16.1, GF), (x, 23.4, GF), (x, 23.4, zD(23.4) - .15), (x, 16.1, zD(16.1) - .15)], face=(f, 0, 0))
    # full-length mirror wall: a pale panel behind, the live mirror is added by the plugin (quality permitting)
    MIR = b.mat('mirror_pale', '#B9C6CC', rough=.12, metal=.0)
    b.box(BLK, (-22.0, 16.14, .62), (-11.0, 16.17, 3.02)); b.quad(MIR, (-21.95, 16.18, .67), (-11.05, 16.18, .67), (-11.05, 16.18, 2.97), (-21.95, 16.18, 2.97), face=(0, 1, 0))
    for i in range(1, 6):
        b.box(BLK, (-22 + i * 11 / 6 - .012, 16.181, .67), (-22 + i * 11 / 6 + .012, 16.2, 2.97))
    b.marker('mirror', 'dance', (-16.5, 16.186, 1.82), facing(90), w=10.9, h=2.3)
    b.tube(b.mat('wood_barre', '#A9774B'), (-22.3, 23.1, 1.45), (-7.0, 23.1, 1.45), .025, 6)
    for x in (-22, -17, -12, -7.3):
        b.tube(BLK, (x, 23.36, 1.4), (x, 23.1, 1.45), .015, 4)
    for x in (-20.2, -17.0, -13.8, -10.6, -7.4):    # light half-trusses under the sloping sheet
        b.tube(DK, (x, 16.1, 4.15), (x, 23.4, 4.15), .035, 4); b.tube(DK, (x, 16.1, zD(16.1) - .2), (x, 23.4, zD(23.4) - .2), .035, 4)
        for k in range(1, 7):
            y = 16.1 + k * 7.3 / 7
            b.tube(DK, (x, y, 4.15), (x, y, zD(y) - .2), .02, 4); b.tube(DK, (x, y, 4.15), (x, y - 7.3 / 7, zD(y - 7.3 / 7) - .2), .02, 4)
        led(x, 19.6, 4.12, .25, 1.1)
    b.box(BLK, (-6.5, 22.4, GF), (-6.0, 22.9, 1.35), collide=True, name='speaker'); disc(DK, (-6.52, 22.65, .85), .17, 'x', .03, 10); disc(DK, (-6.52, 22.65, 1.18), .08, 'x', .03, 8)
    b.marker('sound', 'dance', (-6.3, 22.6, 1.2), 0, kind='music', radius=11)
    chair(-6.6, 21.4, 90, GF); chair(-6.6, 20.6, 84, GF)
    b.zone('dance', (-22.6, 16, GF - .1), (-5.8, 23.5, 6.2), cam=4.2, label='Dance hall'); b.light('dance1', (-17.5, 19.8, 3.7), color='#FFF6E8', power=16, range=11); b.light('dance2', (-10, 19.8, 3.7), color='#FFF6E8', power=16, range=11)
    for i, (x, y) in enumerate(((-18.6, 19.0), (-16.5, 20.4), (-14.4, 19.0))):
        b.npc(f'dance{i}', (x, y, GF), look=-90, role='student', pose='dance', line=('5, 6, 7, 8!', 'Spree ka practice hai, shaam tak rukenge.', 'Mirror mein dekh, haath upar nahi gaya.')[i])

# ==========================================================================================
#  SNOOKER ROOM: first floor, directly above the squash court. One full-size snooker table under six lamps
#  and the two pool tables (the tour video shows both kinds in the one room, by a big window).
# ==========================================================================================
def cue_ball(m, x, y, z, r=.027):
    """a round enough ball: four stacked rings"""
    ring = [(z + r + r * math.sin(t), r * math.cos(t)) for t in (-1.35, -.65, 0, .65, 1.35)]
    for i, ((za, ra), (zb, rb)) in enumerate(zip(ring, ring[1:])):
        b.cyl(m, (x, y), ra, za, zb, 10, r_top=rb, cap=i == 3)


def cue_table(x, y, rot, L, w, z, cloth, legs=4):
    """snooker / pool table with cushions, pockets and turned legs; L along local x"""
    WD = b.mat('wood_cue', '#3A2418', rough=.4)
    with b.at((x, y, z), rot):
        b.box(cloth, (-L / 2, -w / 2, .78), (L / 2, w / 2, .82), skip='z')
        r = .09
        for a in ((-L / 2 - r, -w / 2 - r, L / 2 + r, -w / 2), (-L / 2 - r, w / 2, L / 2 + r, w / 2 + r), (-L / 2 - r, -w / 2, -L / 2, w / 2), (L / 2, -w / 2, L / 2 + r, w / 2)):
            b.box(WD, (a[0], a[1], .66), (a[2], a[3], .87))
        for f in (-1, 1):
            b.box(cloth, (-L / 2 + .06, f * (w / 2 - .04) - .02, .82), (L / 2 - .06, f * (w / 2 - .04) + .02, .855)); b.box(cloth, (f * (L / 2 - .04) - .02, -w / 2 + .06, .82), (f * (L / 2 - .04) + .02, w / 2 - .06, .855))
            for px in (-L / 2 + .01, 0, L / 2 - .01):
                b.cyl(BLK, (px, f * (w / 2 - .005)), .055, .8, .874, 8)
        b.box(WD, (-L / 2 + .02, -w / 2 + .02, .55), (L / 2 - .02, w / 2 - .02, .78), skip='Z')
        for i in range(legs // 2):
            px = -L / 2 + .2 + i * (L - .4) / (legs // 2 - 1)
            for f in (-1, 1):
                b.cyl(WD, (px, f * (w / 2 - .18)), .075, 0, .3, 8, r_top=.05); b.cyl(WD, (px, f * (w / 2 - .18)), .05, .3, .55, 8, r_top=.095)
        b.collider_box((0, 0, .43), (L / 2 + r, w / 2 + r, .44), name='cuetable')


with b.obj('INT_snooker'):
    CLOTH = b.mat('fabric_cloth', '#37B24A', rough=.95); CL2 = b.mat('fabric_pool', '#3FCB4E', rough=.95)
    RX0, RX1, RY0, RY1 = 4.62, XS - .1, 16.82, 24.78
    SC = SNT - .25                              # ceiling
    slabs(RX0, RY0, RX1, RY1, FF + .004, 1.2)
    L_(PEACH, (XS, 16.7), (XS, 24.9), FF, SC, op_snk_e)
    L_(PEACH, (4.5, 24.9), (4.5, 16.7), FF, SC, flip([dict(s=1.9, w=1.7, z0=FF, z1=FF + 2.3)], 8.2))
    skirt(SKIRT, (RX0, RY0 - .01), (RX1, RY0 - .01), FF, off=.012); skirt(SKIRT, (RX1, RY1 + .01), (RX0, RY1 + .01), FF, off=.012)
    SNX, SNY = 8.6, 21.3
    cue_table(SNX, SNY, 0, 3.57, 1.78, FF, CLOTH, 6)
    for i in range(6):                          # the row of black shades over the snooker table
        x = SNX - 1.6 + i * .64
        b.tube(BLK, (x, SNY, FF + 1.9), (x, SNY, SC), .008, 3); b.cyl(DK, (x, SNY), .15, FF + 1.73, FF + 1.87, 10, r_top=.04, cap=False); b.cyl(LED, (x, SNY), .05, FF + 1.71, FF + 1.77, 6)
    BALL = [PAINT['red'], PAINT['yellow'], PAINT['green'], PAINT['brown'], PAINT['blue'], PAINT['pink'], BLK, PAPER]
    for i in range(12):
        bx, by = SNX + R.uniform(-1.6, 1.6), SNY + R.uniform(-.75, .75)
        cue_ball(BALL[0] if i < 6 else BALL[i - 5], bx, by, FF + .822)
    SHADE, SHIN = b.mat('metal_shade', '#1E8E4A'), b.mat('metal_shade_in', '#E8F3E4')
    PX = 14.0
    for py in (19.0, 22.9):                     # the two pool tables under green shades
        cue_table(PX, py, 0, 2.34, 1.17, FF, CL2, 4)
        for x in (PX - .6, PX + .6):
            b.tube(BLK, (x, py, FF + 2.1), (x, py, SC), .008, 3); b.cyl(SHADE, (x, py), .24, FF + 1.85, FF + 2.1, 12, r_top=.05, cap=False); b.cyl(SHIN, (x, py), .05, FF + 1.847, FF + 1.87, 8); b.cyl(LED, (x, py), .06, FF + 1.82, FF + 1.88, 6)
        for k in range(9):
            bx, by = PX + R.uniform(-1.0, 1.0), py + R.uniform(-.5, .5)
            cue_ball(BALL[k % 7] if k else PAPER, bx, by, FF + .822)
    for i in range(6):                          # cues in a rack on the south wall
        b.tube(b.mat('wood_barre', '#A9774B'), (7.0 + i * .12, 16.86, FF + .05), (7.0 + i * .12, 16.99, FF + 1.5), .012, 5)
    b.box(DK, (6.9, 16.83, FF + 1.05), (7.7, 16.9, FF + 1.1))
    b.box(PAPER, (XS - .165, 17.4, FF + 1.15), (XS - .14, 17.8, FF + 1.65)); b.box(PAPER, (XS - .165, 18.0, FF + 1.15), (XS - .14, 18.4, FF + 1.65))
    chair(6.0, 24.25, 8, FF); chair(11.4, 24.25, -6, FF); chair(16.4, 23.9, -40, FF)
    b.seat('snooker0', (6.0, 24.25, FF + .44), look=-90, label='Sit'); b.seat('snooker1', (11.4, 24.25, FF + .44), look=-90, label='Sit')
    for x, y in ((5.3, 17.5), (16.3, 17.6)):    # black bar stools
        b.cyl(BLK, (x, y), .17, FF + .72, FF + .76, 10)
        for k in range(4):
            a = math.pi / 4 + k * math.pi / 2
            b.tube(BLK, (x + .12 * math.cos(a), y + .12 * math.sin(a), FF + .72), (x + .19 * math.cos(a), y + .19 * math.sin(a), FF), .014, 4)
        b.collider_cyl((x, y, FF + .4), .18, .4, name='stool')
    for x, y in ((6.6, 18.4), (11.5, 18.4), (6.6, 23.6), (11.5, 23.6), (15.8, 21.0)):
        b.box(LED, (x - .6, y - .05, SC - .04), (x + .6, y + .05, SC - .005), skip='Z')
    b.zone('snooker', (4.6, 16.8, FF - .1), (XS, 24.8, SC), cam=3.4, label='Snooker room')
    b.light('snooker', (SNX, SNY, FF + 1.65), color='#FFF6E0', power=14, range=9); b.light('pool1', (PX, 19.0, FF + 1.75), color='#FFF1D0', power=11, range=8); b.light('pool2', (PX, 22.9, FF + 1.75), color='#FFF1D0', power=11, range=8)
    b.npc('snooker', (SNX + .3, 19.75, FF), look=90, role='student', pose='stand', line='Poori SAC mein snooker ki ek hi table hai, isliye line lambi hai.')
    b.npc('pool1', (12.1, 19.0, FF), look=0, role='student', pose='stand', line='8-ball last mein. Foul pe do shot.')
    b.npc('pool2', (15.9, 22.9, FF), look=180, role='student', pose='stand', line='Peeche se mat bolo yaar, shot chal raha hai.')
    b.marker('sound', 'snooker', (SNX, SNY, FF + .9), 0, kind='pool', radius=8); b.marker('sound', 'pool', (PX, 21, FF + .9), 0, kind='pool', radius=8)
    b.marker('info', 'snooker', (5.2, 21.6, FF + 1.5), 0, title='Snooker and pool', text='One snooker table and two pool tables.|Write your name on the sheet and wait for your turn.|No food or drink near the cloth.')

# ---- the roof terrace itself (first floor level, beside the snooker room)
with b.obj('INT_rooftop'):
    for x, y, r in ((19.6, 23.6, 0), (25, 23.6, 0), (28.5, 17, 90), (28.5, 9.5, 90)):
        with b.at((x, y, RT), r):
            b.box(CON, (-.95, -.2, .4), (.95, .2, .47)); b.box(CON, (-.8, -.17, 0), (-.6, .17, .4), skip='zZ'); b.box(CON, (.6, -.17, 0), (.8, .17, .4), skip='zZ'); b.collider_box((0, 0, .235), (.95, .2, .235), name='bench')
    for i, (x, y, l) in enumerate(((19.6, 23.6, 90), (25, 23.6, 90), (28.5, 17, 0), (28.5, 9.5, 0))):
        b.seat(f'roof{i}', (x, y, RT + .47), look=l, label='Watch the ground')
    TANK = b.mat('paint_tank', '#232326')
    for x, y in ((23.6, 5.3), (25.9, 5.1)):
        b.cyl(TANK, (x, y), .8, RT + .25, RT + 1.6, 14); b.cyl(TANK, (x, y), .78, RT + 1.6, RT + 1.85, 14, r_top=.25); b.box(CON, (x - .7, y - .7, RT), (x + .7, y + .7, RT + .25)); b.collider_cyl((x, y, RT + .95), .85, .95, name='tank')
    b.npc('roof1', (20.1, 23.5, RT + .47), look=90, role='student', pose='sit', line='Yahan se poora cricket ground dikhta hai. Best seat on campus.')
    b.marker('info', 'roof', (22.5, 24.4, RT + 1.3), 0, title='Roof Top View', text='The cricket ground below, the football ground beyond it.|The best breeze on campus in the evening.')
    b.light('roof', (21, 20, RT + 2.4), power=8, range=12)

# ==========================================================================================
#  TABLE TENNIS HALL (second floor: the top of the east hall, entered from the stair tower)
# ==========================================================================================
TTY = [-10.9, -5.75, -.6, 4.55, 9.7]            # the five tables, long side across the hall
TTX = 13.25
E2, R2 = EAVE2 - ST, RIDGE2 - ST           # eave and ridge in the hall's own (lower) frame
with b.obj('INT_tt'):
    with b.at((0, 0, ST)):              # built one storey lower, lifted here
        CRIM = b.mat('plaster_crimson', '#A92A48'); PALE2 = b.mat('plaster_pale', '#E6DDCF')
        MUST = b.mat('checker_mustard', '#D2BC7C', rough=.4); DRED = b.mat('checker_darkred', '#6E2F33', rough=.45)
        BLUET = b.mat('paint_ttblue', '#2F6FD0', rough=.4); TRB = b.mat('metal_truss_blue', '#2B4055', rough=.55); TRED = b.mat('paint_ttred', '#B8242E', rough=.5)
        b.collider_box((XR, 0, FF - .14), (8.75, 14, .14), name='ttfloor')
        bw = 1.15
        flat(MUST, 4.62 + bw, -13.88 + bw, 21.88 - bw, 13.88 - bw, FF, uvk=2)
        flat(DRED, 4.62, -13.88, 21.88, -13.88 + bw, FF); flat(DRED, 4.62, 13.88 - bw, 21.88, 13.88, FF); flat(DRED, 4.62, -13.88 + bw, 4.62 + bw, 13.88 - bw, FF); flat(DRED, 21.88 - bw, -13.88 + bw, 21.88, 13.88 - bw, FF)
        def keep(ops): return [o for o in ops if o['z0'] >= FF - .01]
        L_(CRIM, (22, -14), (22, 14), FF, E2, keep(ttE)); L_(CRIM, (4.5, 14), (4.5, -14), FF, E2, flip([o for o in keep([door_tt] + ttW)], 28))
        L_(PALE2, (4.5, -14), (22, -14), FF, E2); L_(PALE2, (22, 14), (4.5, 14), FF, E2, flip(ttN, 17.5))
        for y, f in ((-13.86, 1), (13.86, -1)):
            b.poly(PALE2, [(4.6, y, E2), (21.9, y, E2), (XR, y, R2 - .1)], face=(0, f, 0))
        CRD = b.mat('plaster_crimson_dark', '#8F2440')
        for x, f in ((4.64, 1), (21.86, -1)):       # the ledge beam and the pilasters of the red walls
            b.box(CRD, (min(x, x + f * .22), -13.86, 7.75), (max(x, x + f * .22), 13.86, 8.15))
            for y in (-13.7, -8.35, -3.0, 5.4, 10.6):
                b.box(CRIM, (min(x, x + f * .16), y - .3, FF), (max(x, x + f * .16), y + .3, 7.75), skip='zZ')
        skirt(b.mat('stone_ttskirt', '#8A8F92'), (22, -13.9), (22, 13.9), FF); skirt(b.mat('stone_ttskirt', '#8A8F92'), (4.5, 13.9), (4.5, -13.9), FF, gaps=[(.55, 1.9)])
        skirt(b.mat('stone_ttskirt', '#8A8F92'), (4.6, -14), (21.9, -14), FF); skirt(b.mat('stone_ttskirt', '#8A8F92'), (21.9, 14), (4.6, 14), FF)
        for i in range(8):                          # dark blue trusses with twin chords and purlins
            y = -13.6 + i * 27.2 / 7
            for dy in (-.09, .09):
                truss(TRB, (4.7, y + dy), (21.8, y + dy), 8.3, R2 - .34, .02, 8, .042)
            if i < 7:                               # braces from ridge to ridge, the busy lattice in the photos
                y2 = y + 27.2 / 7
                for s in (-1, 1):
                    b.tube(TRB, (XR, y, R2 - .4), (XR + s * 4.3, y2, 9.62), .03, 4); b.tube(TRB, (XR + s * 4.3, y, 9.62), (XR, y2, R2 - .4), .03, 4)
                b.tube(TRB, (XR, y, 8.3), (XR, y2, 8.3), .035, 4)
        for k in range(4):
            for s in (-1, 1):
                x = XR + s * (.8 + k * 2.5); z = R2 - .2 - abs(x - XR) * k2
                b.box(TRB, (x - .035, -13.85, z - .08), (x + .035, 13.85, z), skip='yYZ')
        for i, y in enumerate(TTY):                 # a pair of round lamps over every table
            for s in (-1, 1):
                b.tube(BLK, (XR + s * 2.3, y, 8.2), (XR + s * 2.3, y, 8.45), .015, 4); b.cyl(LED, (XR + s * 2.3, y), .17, 8.08, 8.2, 10); b.cyl(BLK, (XR + s * 2.3, y), .19, 8.19, 8.24, 10)

        def tt_table(n, x, y):
            """2.74 x 1.525 m, 0.76 m high, long side along x; blue top, white lines, red apron, black legs on red feet"""
            z = FF
            b.box(BLUET, (x - 1.37, y - .7625, z + .735), (x + 1.37, y + .7625, z + .76), skip='')
            zt = z + .7615
            for a in ((-1.37, -.7625, 1.37, -.7425), (-1.37, .7425, 1.37, .7625), (-1.37, -.7425, -1.35, .7425), (1.35, -.7425, 1.37, .7425), (-1.35, -.004, 1.35, .004)):
                flat(LINE, x + a[0], y + a[1], x + a[2], y + a[3], zt)
            for f in (-1, 1):
                b.box(TRED, (x - 1.35, y + f * .735 - .012, z + .675), (x + 1.35, y + f * .735 + .012, z + .735)); b.box(TRED, (x + f * 1.34 - .012, y - .73, z + .675), (x + f * 1.34 + .012, y + .73, z + .735))
            for sx in (-1, 1):
                for sy in (-1, 1):
                    b.box(TRED, (x + sx * 1.12 - .022, y + sy * .62 - .022, z + .1), (x + sx * 1.12 + .022, y + sy * .62 + .022, z + .7), skip='zZ')
                    b.box(BLK, (x + sx * .3 - .022, y + sy * .52 - .022, z + .16), (x + sx * .3 + .022, y + sy * .52 + .022, z + .7), skip='zZ')
                    b.cyl(BLK, (x + sx * 1.12, y + sy * .62), .03, z, z + .1, 6); disc(BLK, (x + sx * .3, y + sy * .52, z + .055), .055, 'y', .03, 8)
                    b.tube(BLK, (x + sx * 1.12, y + sy * .62, z + .35), (x + sx * .3, y + sy * .52, z + .62), .012, 4)
                b.box(TRED, (x + sx * .3 - .03, y - .56, z + .1), (x + sx * .3 + .03, y + .56, z + .16)); b.tube(BLK, (x + sx * 1.12, y - .62, z + .4), (x + sx * 1.12, y + .62, z + .4), .014, 4)
            for f in (-1, 1):                       # net 15.25 cm high with its two clamps
                b.box(DK, (x - .015, y + f * .8 - .02, z + .7), (x + .015, y + f * .8 + .02, z + .915))
            b.quad(NET, (x, y - .8, z + .762), (x, y + .8, z + .762), (x, y + .8, z + .9), (x, y - .8, z + .9))
            for k in range(1, 33):
                yy = y - .8 + k * 1.6 / 33
                b.box(DK, (x - .0015, yy - .0015, z + .762), (x + .0015, yy + .0015, z + .9), skip='zZyY')
            for k in range(1, 4):
                b.box(DK, (x - .0015, y - .8, z + .762 + k * .034), (x + .0015, y + .8, z + .765 + k * .034), skip='zZyY')
            b.box(PAPER, (x - .003, y - .8, z + .897), (x + .003, y + .8, z + .9125))
            # number cards hang from both long sides, under the net
            for f in (-1, 1):
                with b.at((x, y + f * .752, z + .36), 0 if f < 0 else 180):
                    b.quad(PAPER, (-.14, 0, 0), (.14, 0, 0), (.14, 0, .36), (-.14, 0, .36), face=(0, -1, 0))
                    with b.at((-.08, -.004, .06)):
                        digit(str(n), .16, .24, BLK)
            b.collider_box((x, y, z + .38), (1.37, .7625, .38), name=f'tt{n}'); b.collider_box((x, y, z + .836), (.01, .8, .0765), name=f'ttnet{n}')

        for i, y in enumerate(TTY):
            tt_table(i + 1, TTX, y)
        for i in range(9):                          # white plastic chairs along both end walls
            if i != 4:
                chair(6.6 + i * 1.65, -13.25, 180 + R.uniform(-7, 7), FF)
            if i % 2 == 0:
                chair(6.6 + i * 1.65, 13.2, R.uniform(-7, 7), FF)
        for i in (1, 3, 6):
            b.seat(f'tts{i}', (6.6 + i * 1.65, -13.25, FF + .44), look=90, label='Sit')
        double_door('tt', (4.5, 11.5), 90, FF + .01, 1.8, 2.26, DOOR, inward=True)
        b.zone('tt', (4.5, -14, FF - .1), (22, 14, E2 + .5), cam=6, label='Table tennis hall')
        for i, y in enumerate((-9, 0, 9)):
            for x in (9, 17.5):
                b.light(f'tt{i}{int(x)}', (x, y, 7.6), color='#FFF4E2', power=30, range=16)
        for i, c in ((0, 'a'), (1, 'b')):
            b.npc(f'tt{c}1', (TTX - 2.15, TTY[i], FF), look=0, role='student', pose='play', sport='tt', court=c, line=('Spin hai isme, dhyaan se.', 'Table 2 pe challenge kar, jeet gaya toh table tera.')[i])
            b.npc(f'tt{c}2', (TTX + 2.15, TTY[i], FF), look=180, role='student', pose='play', sport='tt', court=c, line=('Net touch! Phir se serve.', 'Bas yeh game, phir tu aa ja.')[i])
            b.marker('sound', f'pingpong{c}', (TTX, TTY[i], FF + .9), 0, kind='tt', radius=16)
        b.npc('ttspec', (6.6 + 1.65 * 2, -13.25, FF), look=90, role='student', pose='sit', line='11 pe khatam. Deuce hua toh do point aur.')
        for i in (2, 3, 4):
            b.marker('play', f'tt{i + 1}', (TTX - 2.0, TTY[i], FF), facing(0), kind='tt', table=i + 1, cx=0)
        for i, (x, y) in enumerate(((9.1, 7.2), (18.4, -8.2), (16.9, 1.9), (7.4, -3.4))):
            b.marker('prop', f'ttball{i}', (x, y, FF + .05), 0, kind='ttball')
        b.box(BLK, (20.9, 12.4, FF), (21.7, 13.3, FF + .75), collide=True, name='battable')
        BATR, BATB = PAINT['red'], BLK
        for i in range(4):
            with b.at((21.05 + (i % 2) * .4, 12.65 + (i // 2) * .4, FF + .75), R.uniform(0, 360)):
                b.poly(BATR if i % 2 else DK, [(.078 * math.cos(math.pi * k / 5), .08 * math.sin(math.pi * k / 5), .014) for k in range(10)], face=(0, 0, 1)); b.box(CARD, (-.013, -.18, 0), (.013, -.07, .022), skip='z')

# ==========================================================================================
#  GYM (first floor of the east hall, entered from the gallery)
# ==========================================================================================
TREADS = []
with b.obj('INT_gym'):
    with b.at((0, 0, ST)):              # built one storey lower, lifted here
        YWOOD = b.mat('wood_gym', '#E3D983', rough=.5); RUB = b.mat('rubber_mat', '#2B2C2F', rough=.95); ORG = b.mat('plaster_orange', '#E06A2C')
        TAN = b.mat('plaster_tan', '#D9B98B'); LBL = b.mat('plaster_ltblue', '#A9C2D3'); GCR = b.mat('plaster_gym', '#EBD9B4')
        MW = b.mat('metal_machine', '#ECEBE6', rough=.45); GR = b.mat('metal_grey', '#8E9499', rough=.45); PAD = b.mat('paint_pad', '#1C1D20', rough=.6); MIR = b.mat('mirror_pale', '#B9C6CC', rough=.12)
        HC = FF - .27                               # underside of the slab above
        xa, xb, ya, yb = 4.63, 21.87, -13.87, 13.87
        flat(YWOOD, xa, ya, xb, yb, GF, uvk=1.8); waffle(CEIL, xa, ya, xb, yb, HC, .24, 1.0); b.collider_box((XR, 0, HC + .12), (8.7, 13.9, .12), name='ceil')
        L_(ORG, (4.5, -14), (22, -14), GF, HC, gymS)
        L_(GCR, (22, -14), (22, 14), GF, HC, gymE); L_(TAN, (22, 14), (4.5, 14), GF, HC); L_(GCR, (4.5, 14), (4.5, -14), GF, HC, flip([door_gym], 28))
        for x, y, s in ((13.25, -4.6, .5), (13.25, 4.6, .5)):
            b.column(LBL, x, y, GF, HC, s, name='gymcol')
        for x in (4.75, 10.3, 16.2, 21.75):         # light blue columns and beam over the orange wall
            b.box(LBL, (max(xa, x - .28), ya, GF), (min(xb, x + .28), ya + .16, HC), skip='zZ')
        b.box(LBL, (xa, ya, HC - .55), (xb, ya + .18, HC - .1)); b.box(LBL, (xb - .18, ya, HC - .5), (xb, yb, HC - .1)); b.box(LBL, (xa, -4.8, HC - .42), (xb, -4.4, HC)); b.box(LBL, (xa, 4.4, HC - .42), (xb, 4.8, HC))
        # false-ceiling duct: a round metal pipe along the hall
        disc_y = [(-13.6, 13.6)]
        b.cyl(GR, (0, 0), .001, 0, .002, 3)
        for k in range(10):
            a0, a1 = 2 * math.pi * k / 10, 2 * math.pi * (k + 1) / 10
            p = lambda a, y: (8.4 + .24 * math.cos(a), y, 3.55 + .24 * math.sin(a))
            b.quad(GR, p(a0, -13.7), p(a1, -13.7), p(a1, 13.7), p(a0, 13.7), face=(math.cos((a0 + a1) / 2), 0, math.sin((a0 + a1) / 2)))
        for y in (-9, -3, 3, 9):
            ring(GR, (8.4, y, 3.55), .26, 'y', 10, .015); b.box(DK, (8.2, y + 1.4, 3.285), (8.6, y + 1.9, 3.31))
        # black rubber zone with the yellow gap people walk through
        for x0, y0, x1, y1 in ((5.1, -13.5, 11.6, -8.9), (12.4, -13.5, 17.2, -8.9), (5.1, -8.1, 11.6, 1.9), (12.4, -8.1, 17.2, .3), (18.2, -13.2, 21.8, 4.4)):
            b.box(RUB, (x0, y0, GF), (x1, y1, GF + .012), skip='z')
        for i in range(5):
            for j in range(2):
                led((6.2, 11.0, 15.5, 19.5, 13.2)[i], (-9.8, 8.6)[j] + (i % 2) * 2.2, HC - .2, .6, .6)
        led(10.8, 0, HC - .2); led(18.6, -1, HC - .2)
        for i, (x, y) in enumerate(((10.8, -6.6), (15.8, -6.6), (10.8, 6.8), (16.6, 6.8))):
            b.fan(f'gym{i}', (x, y, HC - .02), WH, WH, .62, .42, 8.0)
        for x in (7.4, 19.0):                       # split ACs on the orange wall
            b.box(WH, (x - .45, ya + .02, 3.25), (x + .45, ya + .24, 3.55)); b.box(DK, (x - .4, ya + .235, 3.27), (x + .4, ya + .245, 3.3))
        # mirrors on the tan wall (the live mirror is added by the plugin)
        MXS = ((5.6, 7.4), (8.0, 9.8), (10.4, 12.2), (14.4, 16.2), (16.8, 18.6), (19.2, 21.0))
        for x0, x1 in MXS:
            b.box(DK, (x0 - .04, 13.83, 1.0), (x1 + .04, 13.86, 2.95)); b.quad(MIR, (x0, 13.825, 1.04), (x1, 13.825, 1.04), (x1, 13.825, 2.91), (x0, 13.825, 2.91), face=(0, -1, 0))
        b.marker('mirror', 'gym', (13.3, 13.82, 1.975), facing(-90), w=15.4, h=1.87, panels=';'.join(f'{x0 - 13.3:.2f},{x1 - 13.3:.2f}' for x0, x1 in MXS))
        # posters: abstract lifters on coloured paper
        for y, m, k in ((-4.6, PAINT['yellow'], 'lift'), (5.6, PAINT['blue'], 'lift'), (8.2, PAINT['red'], 'run')):
            b.quad(m, (21.845, y - .42, 1.5), (21.845, y + .42, 1.5), (21.845, y + .42, 2.75), (21.845, y - .42, 2.75), face=(-1, 0, 0))
            with b.at((21.84, y, 2.1), 90 + 180):
                picto(k, BLK)
        b.box(WH, (21.8, 6.4, 1.6), (21.85, 7.6, 2.6)); b.quad(PAINT['blue'], (21.795, 6.46, 1.66), (21.795, 7.0, 1.66), (21.795, 7.0, 2.54), (21.795, 6.46, 2.54), face=(-1, 0, 0))

        # ------------------------------------------------ machines (all baked into the hall's meshes)
        def treadmill(x, y, rot):
            with b.at((x, y, GF), rot):             # the runner faces +x
                b.box(PAD, (-1.0, -.42, .02), (.95, .42, .16)); b.box(RUB, (-.92, -.27, .16), (.55, .27, .172), skip='z')
                for f in (-1, 1):
                    b.box(GR, (-.95, f * .35 - .06, .16), (.6, f * .35 + .06, .185))
                    b.box(PAD, (.5, f * .4 - .035, .16), (.66, f * .4 + .035, 1.18)); b.tube(PAD, (.6, f * .4, 1.12), (-.05, f * .4, .95), .026, 6); b.tube(PAD, (.55, f * .4, .5), (-.05, f * .4, .95), .02, 5)
                b.poly(PAD, [(.55, -.45, 1.12), (.55, .45, 1.12), (.78, .45, 1.5), (.78, -.45, 1.5)], face=(-1, 0, .5)); b.poly(PAD, [(.6, -.45, 1.1), (.6, .45, 1.1), (.84, .45, 1.48), (.84, -.45, 1.48)], face=(1, 0, -.5))
                b.poly(PAD, [(.78, -.45, 1.5), (.78, .45, 1.5), (.84, .45, 1.48), (.84, -.45, 1.48)], face=(0, 0, 1))
                b.quad(LED, (.60, -.16, 1.215), (.60, .16, 1.215), (.70, .16, 1.38), (.70, -.16, 1.38), face=(-1, 0, .5))
                for f in (-1, 1):
                    b.poly(PAD, [(.55, f * .45, .16), (.95, f * .45, .16), (.95, f * .45, .34), (.72, f * .45, .5), (.62, f * .45, 1.1), (.52, f * .45, 1.1)], face=(0, f, 0))
                b.box(PAD, (.55, -.42, .16), (.95, .42, .32)); b.box(PAINT['red'], (.545, -.04, 1.16), (.6, .04, 1.2))
                b.collider_box((0, 0, .08), (.98, .42, .09), name='tread'); b.collider_box((.72, 0, .75), (.2, .45, .75), name='tread')
                for f in (-1, 1):
                    b.collider_box((.25, f * .41, .6), (.32, .035, .5), name='treadrail')
        def elliptical(x, y, rot):
            with b.at((x, y, GF), rot):
                b.box(PAD, (-.85, -.22, .02), (.85, .22, .1)); disc(GR, (.5, 0, .48), .4, 'y', .22, 14); disc(PAD, (.5, 0, .48), .3, 'y', .25, 14)
                b.tube(PAD, (.62, 0, .8), (.5, 0, 1.5), .05, 6); b.box(PAD, (.42, -.2, 1.45), (.56, .2, 1.72)); b.quad(LED, (.415, -.12, 1.5), (.415, .12, 1.5), (.415, .12, 1.66), (.415, -.12, 1.66), face=(-1, 0, 0))
                for f, d in ((-1, .18), (1, -.12)):
                    b.tube(GR, (.5 + d, f * .2, .45), (-.75, f * .2, .3 + d * .4), .03, 6); b.box(PAD, (-.72 + d, f * .28 - .09, .36), (-.3 + d, f * .28 + .09, .4))
                    b.tube(PAD, (.52, f * .28, .7), (.3 + d, f * .3, 1.62), .026, 6); b.tube(GR, (.52, f * .28, .7), (.1 + d, f * .24, .36), .024, 6)
                b.collider_box((0, 0, .85), (.88, .33, .85), name='ellip')
        def bike(x, y, rot, spin=True):
            with b.at((x, y, GF), rot):
                b.box(PAD, (-.6, -.28, 0), (-.5, .28, .07)); b.box(PAD, (.45, -.28, 0), (.55, .28, .07))
                if spin:
                    disc(PAINT['red'], (.42, 0, .32), .24, 'y', .05, 14); disc(GR, (.42, 0, .32), .07, 'y', .09, 8)
                    for p, q in (((-.55, 0, .06), (.05, 0, .42)), ((.05, 0, .42), (.5, 0, .06)), ((.05, 0, .42), (.34, 0, .85)), ((-.05, 0, .36), (-.28, 0, .85))):
                        b.tube(PAD, p, q, .035, 6)
                    b.tube(GR, (.34, 0, .85), (.38, 0, 1.1), .024, 6); b.tube(GR, (-.28, 0, .85), (-.33, 0, 1.0), .022, 6)
                else:
                    b.box(GR, (-.1, -.12, .1), (.5, .12, .62)); b.box(PAD, (.0, -.13, .16), (.4, .13, .5)); b.tube(PAD, (.42, 0, .6), (.46, 0, 1.15), .045, 6); b.tube(PAD, (-.1, 0, .3), (-.33, 0, 1.0), .04, 6); b.box(PAD, (-.5, -.05, .05), (.5, .05, .12))
                    b.box(PAD, (.4, -.12, 1.12), (.5, .12, 1.32)); b.quad(LED, (.395, -.08, 1.17), (.395, .08, 1.17), (.395, .08, 1.28), (.395, -.08, 1.28), face=(-1, 0, 0))
                b.box(PAD, (-.46, -.1, 1.0), (-.2, .1, 1.07)); b.tube(PAD, (.36, -.23, 1.12), (.36, .23, 1.12), .02, 5)
                for f in (-1, 1):
                    b.tube(PAD, (.36, f * .21, 1.12), (.6, f * .17, 1.2), .02, 5); b.box(PAD, (.02 - f * .08, f * .17 - .05, .3 - f * .13), (.14 - f * .08, f * .17 + .05, .33 - f * .13))
                b.collider_box((0, 0, .6), (.6, .26, .6), name='bike')
        COLP = [PAINT[c] for c in ('red', 'yellow', 'green', 'blue')] + [PAD, PAD]
        def plate(x, y, z, r, m, axis='y', th=.045):
            disc(m, (x, y, z), r, axis, th, 12); disc(GR, (x, y, z), r * .28, axis, th + .012, 8)
        def bar(x, y, z, L, plates, axis='y'):
            e = (0, L / 2) if axis == 'y' else (L / 2, 0)
            b.tube(GR, (x - e[0], y - e[1], z), (x + e[0], y + e[1], z), .015, 6)
            for s in (-1, 1):
                for k, (r, m) in enumerate(plates):
                    o = L / 2 - .12 - k * .055
                    plate(x + s * o if axis == 'x' else x, y + s * o if axis == 'y' else y, z, r, m, axis)
        def bench(x, y, rot, incl=0, frame=MW):
            with b.at((x, y, GF), rot):             # head towards +x
                for px in (-.5, .42):
                    b.box(frame, (px - .03, -.03, .05), (px + .03, .03, .4), skip='zZ'); b.box(frame, (px - .03, -.27, 0), (px + .03, .27, .06))
                b.box(frame, (-.5, -.03, .36), (.42, .03, .42))
                b.box(PAD, (-.65, -.15, .42), (-.1 if incl else .62, .15, .5))
                if incl:
                    ca, sa = math.cos(math.radians(incl)), math.sin(math.radians(incl)); l = .78
                    P = lambda u, w: (-.06 + u * ca - w * sa, .46 + u * sa + w * ca)
                    for f in (-1, 1):
                        b.poly(PAD, [(P(0, 0)[0], f * .15, P(0, 0)[1]), (P(l, 0)[0], f * .15, P(l, 0)[1]), (P(l, .08)[0], f * .15, P(l, .08)[1]), (P(0, .08)[0], f * .15, P(0, .08)[1])], face=(0, f, 0))
                    for w, nr in ((0, 1), (.08, -1)):
                        p, q = P(0, w), P(l, w)
                        b.quad(PAD, (p[0], -.15, p[1]), (q[0], -.15, q[1]), (q[0], .15, q[1]), (p[0], .15, p[1]), face=(sa * nr, 0, -ca * nr))
                    p, q = P(l, 0), P(l, .08); b.quad(PAD, (p[0], -.15, p[1]), (q[0], -.15, q[1]), (q[0], .15, q[1]), (p[0], .15, p[1]), face=(ca, 0, sa))
                    b.tube(frame, (.42, 0, .2), (P(.55, 0)[0], 0, P(.55, 0)[1]), .02, 5)
                b.collider_box((0, 0, .27), (.66, .17, .27), name='bench')
        def press(x, y, rot, plates):
            """bench press: flat bench plus uprights holding a loaded bar"""
            bench(x, y, rot)
            with b.at((x, y, GF), rot):
                for f in (-1, 1):
                    b.box(MW, (.6, f * .5 - .035, 0), (.67, f * .5 + .035, 1.18)); b.box(MW, (.25, f * .5 - .035, 0), (.95, f * .5 + .035, .06)); b.box(MW, (.54, f * .5 - .03, .98), (.6, f * .5 + .03, 1.03))
                b.box(MW, (.6, -.5, .25), (.67, .5, .31)); bar(.565, 0, 1.05, 2.1, plates)
                b.collider_box((.62, 0, .65), (.12, 1.0, .65), name='press')
        def smith(x, y, rot):
            with b.at((x, y, GF), rot):             # opening towards -y
                for sx in (-1, 1):
                    for sy in (-.45, .5):
                        b.box(MW, (sx * .95 - .035, sy - .035, 0), (sx * .95 + .035, sy + .035, 2.2))
                    b.box(MW, (sx * .95 - .035, -.55, 0), (sx * .95 + .035, .6, .07)); b.box(MW, (sx * .95 - .03, -.45, 2.13), (sx * .95 + .03, .5, 2.2)); b.tube(GR, (sx * .86, 0, .07), (sx * .86, 0, 2.15), .018, 6)
                    for k in range(3):
                        plate(sx * 1.06, .5, .45 + k * .42, .2 - k * .03, COLP[(k + (sx > 0)) % 6], 'x')
                    b.box(PAD, (sx * .86 - .04, -.1, 1.12), (sx * .86 + .04, .1, 1.24))
                b.box(MW, (-.95, .47, 2.13), (.95, .53, 2.2)); b.box(MW, (-.95, -.48, 2.13), (.95, -.42, 2.2)); b.box(MW, (-.95, .47, 0), (.95, .53, .07))
                bar(0, -.02, 1.18, 2.3, ((.22, PAD), (.17, PAINT['red'])), 'x')
                b.collider_box((0, .02, 1.1), (1.12, .55, 1.1), name='smith')
        def stack(x0, y0, x1, y1, z0, z1, n=12):
            for k in range(n):
                z = z0 + (z1 - z0) * k / n
                b.box(PAD, (x0, y0, z), (x1, y1, z + (z1 - z0) / n * .82), skip='z')
        def latpull(x, y, rot):
            with b.at((x, y, GF), rot):             # sitter faces +y
                for sx in (-.3, .3):
                    b.box(MW, (sx - .035, .55, 0), (sx + .035, .62, 2.25))
                b.box(MW, (-.3, .5, 2.2), (.3, .66, 2.27)); b.box(MW, (-.04, -.45, 2.2), (.04, .6, 2.27)); b.box(MW, (-.04, -.65, 0), (.04, .6, .07)); b.box(MW, (-.38, .5, 0), (.38, .7, .07))
                stack(-.2, .5, .2, .66, .1, .95); b.tube(GR, (0, .58, .95), (0, .58, 2.2), .008, 3); b.tube(DK, (0, -.4, 2.2), (0, -.4, 1.95), .008, 3); b.tube(GR, (-.55, -.4, 1.95), (.55, -.4, 1.95), .016, 5)
                for f in (-1, 1): b.tube(GR, (f * .55, -.4, 1.95), (f * .68, -.4, 1.85), .016, 5)
                b.box(PAD, (-.2, -.6, .46), (.2, -.2, .54)); b.box(MW, (-.03, -.43, 0), (.03, -.37, .46)); b.box(MW, (-.03, -.05, 0), (.03, .01, .68)); b.tube(PAD, (-.28, -.08, .68), (.28, -.08, .68), .065, 8)
                b.collider_box((0, 0, .8), (.4, .68, 1.15 - .35), name='lat')
        def legpress(x, y, rot):
            with b.at((x, y, GF), rot):             # 45 degree sled rising towards +x
                for f in (-1, 1):
                    b.tube(MW, (-.3, f * .38, .25), (1.25, f * .38, 1.55), .035, 6); b.box(MW, (-1.0, f * .38 - .035, 0), (1.35, f * .38 + .035, .07)); b.box(MW, (1.2, f * .38 - .035, 0), (1.27, f * .38 + .035, 1.55))
                    for k in range(3): plate(.72, f * (.52 + k * .055), 1.12, .22 - k * .03, COLP[k * 2 % 6], 'y')
                b.tube(GR, (.72, -.68, 1.12), (.72, .68, 1.12), .02, 6)
                b.poly(GR, [(.42, -.34, 1.18), (.42, .34, 1.18), (.82, .34, .7), (.82, -.34, .7)], face=(-1, 0, -.8)); b.poly(PAD, [(.46, -.34, 1.21), (.46, .34, 1.21), (.86, .34, .73), (.86, -.34, .73)], face=(1, 0, .8))
                b.box(PAD, (-.7, -.24, .28), (-.15, .24, .38)); b.poly(PAD, [(-.7, -.24, .38), (-.7, .24, .38), (-1.2, .24, .98), (-1.2, -.24, .98)], face=(1, 0, .8)); b.poly(PAD, [(-.78, -.24, .32), (-.78, .24, .32), (-1.28, .24, .92), (-1.28, -.24, .92)], face=(-1, 0, -.8))
                b.collider_box((.05, 0, .55), (1.3, .5, .55), name='legpress'); b.collider_box((.75, 0, 1.1), (.55, .72, .5), name='legpress')
        def hacksquat(x, y, rot):
            with b.at((x, y, GF), rot):
                for f in (-1, 1):
                    b.tube(MW, (-.75, f * .36, .12), (.75, f * .36, 1.75), .035, 6); b.box(MW, (-1.0, f * .36 - .035, 0), (.85, f * .36 + .035, .07)); b.box(MW, (.7, f * .36 - .035, 0), (.77, f * .36 + .035, 1.75)); plate(.12, f * .52, 1.0, .22, COLP[1], 'y'); b.box(PAD, (.18, f * .18 - .07, 1.42), (.34, f * .18 + .07, 1.54))
                b.poly(PAD, [(-.2, -.22, .78), (-.2, .22, .78), (.38, .22, 1.42), (.38, -.22, 1.42)], face=(-1, 0, 1)); b.poly(GR, [(-1.0, -.36, .1), (-1.0, .36, .1), (-.72, .36, .42), (-.72, -.36, .42)], face=(1, 0, 1)); b.poly(GR, [(-1.0, -.36, .09), (-1.0, .36, .09), (-.72, .36, .41), (-.72, -.36, .41)], face=(-1, 0, -1))
                b.collider_box((-.05, 0, .85), (.9, .55, .85), name='hack')
        def dumbbell(x, y, z, s, rot=0):
            with b.at((x, y, z), rot):              # handle along x; hexagonal heads
                b.tube(GR, (-.07, 0, 0), (.07, 0, 0), .014, 5)
                for f in (-1, 1): disc(PAD, (f * (.07 + s * .5), 0, 0), s, 'x', s * .95, 6)
        def dbrack(x, y, rot, L=3.4):
            with b.at((x, y, GF), rot):             # front is -y
                for px in (-L / 2, 0, L / 2):
                    b.box(MW, (px - .03, -.3, 0), (px + .03, .3, .06)); b.box(MW, (px - .03, .14, .06), (px + .03, .2, 1.12))
                for k, (z, y0) in enumerate(((.32, -.18), (.68, -.06), (1.04, .06))):
                    for o in (0, .17): b.box(MW, (-L / 2, y0 + o - .02, z - .02), (L / 2, y0 + o + .02, z + .02))
                    n = 7 + k * 2
                    for i in range(n):
                        s = .088 - k * .018
                        dumbbell(-L / 2 + .22 + i * (L - .44) / (n - 1), y0 + .085, z + .02 + s, s, 90)
                b.collider_box((0, 0, .6), (L / 2, .33, .6), name='dbrack')
        # layout: cardio on the east side facing the windows, rubber zone west and south, white machines north
        for i in range(6):
            y = -12.35 + i * 1.62; TREADS.append((20.3, y)); treadmill(20.3, y, 0)
        elliptical(20.4, -2.55, 0); elliptical(20.4, -1.35, 0); bike(20.7, -.1, 0, False); bike(20.7, 1.0, 0, False)
        for y in (-3.6, -2.4, -1.2, .0): bike(18.5 - .3, y, 0, True)
        dbrack(5.2, -10.6, 90); dbrack(5.2, -6.4, 90)
        for i, (x, y, inc) in enumerate(((8.0, -12.1, 0), (8.0, -10.2, 38), (8.0, -7.2, 0), (8.0, -5.2, 55), (8.0, -3.2, 38))): bench(x, y, 180 if i % 2 else 0, inc, GR if i % 2 else MW)
        press(14.3, -12.0, 0, ((.22, PAINT['red']), (.2, PAINT['yellow']), (.15, PAD))); press(14.3, -9.6 + .0, 0, ((.22, PAINT['blue']), (.15, PAINT['green']))); press(10.6, -1.0, 90, ((.22, PAINT['green']), (.18, PAD)))
        legpress(14.9, -6.4, 180); hacksquat(15.0, -2.2, 180)
        smith(7.3, 12.4, 0); smith(10.4, 12.4, 0); latpull(15.2, 12.2, 0); latpull(17.2, 12.2, 0)
        for i, (x, y, r, inc) in enumerate(((9.0, 9.4, 90, 30), (12.0, 9.6, 80, 0), (15.0, 8.6, 95, 45), (18.0, 9.0, 88, 0), (16.6, 6.0, 0, 25))): bench(x, y, r, inc, MW)
        for (x, y) in ((20.9, 12.8), (5.4, 12.6)):  # plate trees
            b.box(MW, (x - .04, y - .04, 0 + GF), (x + .04, y + .04, 1.7)); b.box(MW, (x - .3, y - .3, GF), (x + .3, y + .3, GF + .06))
            for k in range(3):
                for s in (-1, 1): plate(x + s * .11, y, GF + .38 + k * .45, .21 - k * .03, COLP[(k * 2 + (s > 0)) % 6], 'x', .09)
            b.collider_box((x, y, GF + .8), (.3, .3, .8), name='platetree')
        for i in range(7):
            dumbbell(R.uniform(6.6, 10.6), R.uniform(-12.8, -2.0), GF + .075, .06, R.uniform(0, 180))
        b.cyl(PAINT['blue'], (19.6, 6.6), .33, GF + .0, GF + .5, 12, r_top=.2)          # a blue gym ball, roughly
        # bottle table just inside the door
        table(WH, BLK, 5.35, 9.35, 90, 1.5, .5, .74, GF)
        for k in range(17):
            bx, by = 5.2 + (k % 2) * .2 + R.uniform(-.03, .03), 8.72 + (k // 2) * .155
            m = (PAINT['blue'], BLK, PAINT['pink'], PAPER, GR, PAINT['orange'])[k % 6]
            b.cyl(m, (bx, by), .036, GF + .74, GF + .94, 6); b.cyl(BLK, (bx, by), .02, GF + .94, GF + .98, 5)
        b.zone('gym', (4.5, -14, GF - .1), (22, 14, FF - .3), cam=4.6, label='Gym', place='gym')
        for i, (x, y) in enumerate(((8.5, -9), (8.5, 0), (8.5, 9), (17.5, -9), (17.5, 0), (17.5, 9))):
            b.light(f'gym{i}', (x, y, 3.6), color='#FFF8EA', power=17, range=13)
        for i, k in enumerate((1, 4)):
            b.npc(f'run{i}', (TREADS[k][0] - .3, TREADS[k][1], GF + .175), look=0, role='student', pose='run', line=('Bas do kilometer aur. Kal se roz.', 'Mess ka paneer jalana hai bhai.')[i])
        for i, k in enumerate((0, 2, 3, 5)):
            b.marker('play', f'tread{i}', (TREADS[k][0] - .3, TREADS[k][1], GF + .175), facing(0), kind='treadmill')
        b.npc('gymspot', (15.9, -8.4, GF), look=200, role='student', pose='stand', line='Ek aur rep! Main spot pe hoon, tension mat le.')
        b.npc('gymdb', (6.6, -8.6, GF), look=180, role='student', pose='stand', line='15 kilo wala kaun le gaya? Wapas rack pe rakho yaar.')
        b.npc('gymtrainer', (11.4, 3.6, GF), look=210, role='trainer', pose='stand', line='Form pehle, weight baad mein.')
        b.marker('sound', 'treadmill', (20.3, -8.3, 1), 0, kind='treadmill', radius=11); b.marker('sound', 'gymmusic', (13, 0, 3.4), 0, kind='music', radius=14); b.marker('sound', 'ac', (13, -13.5, 3.3), 0, kind='ac', radius=9); b.marker('sound', 'gymfan', (13.6, 3, 3.6), 0, kind='fan', radius=10)
        for i, (x, y) in enumerate(((9.9, -11.2), (7.0, -4.2), (12.0, 7.6))):
            b.marker('prop', f'db{i}', (x, y, GF + .1), 0, kind='dumbbell')
        b.marker('prop', 'basket', (19.6, 8.4, GF + .15), 0, kind='basketball')

# ==========================================================================================
#  CARROM ROOM and PRAYER ROOM (ground floor of the east hall, under the gym). The owner: "carrom room is
#  on ground floor, along with prayer room". The rest of this floor is closed rooms behind blinds.
# ==========================================================================================
with b.obj('INT_games'):
    HG = FF - .27                               # underside of the gym floor
    BOARD = b.mat('wood_carrom', '#D9BE8A')
    # ---- carrom room: x 4.6 .. 13.2, y 2.6 .. 13.9
    cx0, cx1, cy0, cy1 = 4.63, 13.2, 2.6, 13.87
    slabs(cx0, cy0, cx1, cy1, GF, 1.2); stripe(cx0, 6.95, cx1, 6.95, GF)
    flat(CEIL, cx0, cy0, cx1, cy1, HG, up=-1)
    for y in (5.4, 8.2, 11.0):
        b.box(CEIL, (cx0, y - .15, HG - .32), (cx1, y + .15, HG), skip='Z')
    W(CR, (4.5, 2.5), (13.4, 2.5), GF, HG, t=.2, name='car'); W(CR, (13.3, 2.5), (13.3, 14), GF, HG, t=.2, name='car')
    L_(PEACH, (13.3, 2.6), (13.3, 13.9), GF, HG, off=.112)
    skirt(SKIRT, (cx0, cy0 - .01), (cx1, cy0 - .01), GF, off=.012); skirt(SKIRT, (cx1, cy1 + .01), (cx0, cy1 + .01), GF, off=.012); skirt(SKIRT, (cx1 - .02, cy0), (cx1 - .02, cy1), GF, off=.012)
    skirt(SKIRT, (4.625, 14), (4.625, 2.5), GF, .16, [(6.1, 1.9)], off=.012)

    def game_table(i, tx, y, chess):
        table(BLK, BLK, tx, y, 90, 1.0, .95, .74, GF)
        if chess:                               # set up for a game
            for u in range(8):
                for v in range(8):
                    flat(PAPER if (u + v) % 2 else BLK, tx - .2 + u * .05, y - .2 + v * .05, tx - .15 + u * .05, y - .15 + v * .05, GF + .746)
            for u in range(8):
                for v, mm in ((0, PAPER), (1, PAPER), (6, DK), (7, DK)):
                    b.cyl(mm, (tx - .175 + u * .05, y - .175 + v * .05), .016, GF + .745, GF + (.79 if v in (1, 6) else .82), 5, r_top=.007, cap=False)
        else:                                   # carrom board: pale ply, dark frame, the coins in the middle
            b.box(BOARD, (tx - .38, y - .38, GF + .74), (tx + .38, y + .38, GF + .765))
            for s in (-1, 1):
                b.box(DK, (tx - .42, y + s * .4 - .03, GF + .74), (tx + .42, y + s * .4 + .03, GF + .80)); b.box(DK, (tx + s * .4 - .03, y - .4, GF + .74), (tx + s * .4 + .03, y + .4, GF + .80))
            for k in range(9):
                a = 2 * math.pi * k / 8; r = .055 if k < 8 else 0
                b.cyl(PAPER if k % 2 else DK, (tx + r * math.cos(a), y + r * math.sin(a)), .016, GF + .765, GF + .775, 6)
        chair(tx, y - .85, 180 + R.uniform(-8, 8), GF); chair(tx, y + .85, R.uniform(-8, 8), GF)
        b.seat(f'game{i}a', (tx, y - .85, GF + .44), look=90, label='Sit'); b.seat(f'game{i}b', (tx, y + .85, GF + .44), look=-90, label='Sit')

    GT = ((7.3, 4.2, 0), (7.3, 9.9, 0), (7.3, 12.4, 1), (11.0, 4.2, 0), (11.0, 7.0, 1), (11.0, 9.8, 0), (11.0, 12.4, 0))    # five carrom boards, two chess
    for i, (tx, y, chess) in enumerate(GT):
        game_table(i, tx, y, chess)
    b.npc('carrom1', (7.3, 4.2 - .85, GF), look=90, role='student', pose='sit', line='Queen cover kar pehle, phir baat karna.')
    b.npc('carrom2', (7.3, 4.2 + .85, GF), look=-90, role='student', pose='sit', line='Bas ek board aur. Phir mess.')
    b.npc('chess1', (11.0, 7.0 + .85, GF), look=-90, role='student', pose='sit', line='Check. Ab socho.')
    b.npc('carromwait', (5.6, 10.6, GF), look=20, role='student', pose='stand', line='Striker kiske paas hai? Powder bhi khatam.')
    b.marker('info', 'carrom', (5.0, 8.6, GF + 1.5), 0, title='Board games', text='5 carrom boards and 10 chess boards.|Count the coins and put them back in the box.|Winner stays, loser gives up the seat.')
    b.box(DK, (4.65, 9.0, GF), (5.0, 10.0, GF + 1.1), collide=True, name='cupboard'); b.box(BOARD, (4.66, 9.05, GF + 1.1), (4.98, 9.95, GF + 1.16))
    for y in (4.5, 11.5):
        wallfan(13.19, y, 3.3, 180)
    b.marker('sound', 'carromfans', (11, 8, 3), 0, kind='fan', radius=8); b.marker('sound', 'carrom', (9, 8, 1.2), 0, kind='chatter', radius=8)
    for x, y in ((7.3, 4.6), (11.0, 4.6), (7.3, 9.6), (11.0, 9.6), (9.1, 12.4)):
        led(x, y, HG - .005, .6, .6)
    b.zone('carrom', (4.6, 2.5, GF - .1), (13.3, 14, HG), cam=3.6, label='Carrom room')
    b.light('carrom1', (9, 5.2, 3.5), color='#FFF3E0', power=15, range=11); b.light('carrom2', (9, 11, 3.5), color='#FFF3E0', power=15, range=11)

    # ---- prayer room: x 4.6 .. 10.6, y -11 .. -3.6. Plain and quiet: a carpet, mats, a low bench, a shelf.
    px0, px1, py0, py1 = 4.63, 10.6, -11.0, -3.6
    PC = 3.3                                    # false ceiling
    QW = b.mat('plaster_quiet', '#F3EEE2'); CARPET = b.mat('fabric_carpet', '#8C9A86', rough=.98); WOODP = b.mat('wood_prayer', '#B98D5A', rough=.6)
    W(CR, (4.5, py0 - .1), (px1 + .2, py0 - .1), GF, HG, t=.2, name='pray'); W(CR, (4.5, py1 + .1), (px1 + .2, py1 + .1), GF, HG, t=.2, name='pray')
    W(CR, (px1 + .1, py0 - .1), (px1 + .1, py1 + .1), GF, HG, t=.2, name='pray')
    flat(QW, px0, py0, px1, py1, PC, up=-1)
    flat(ST3, px0, py0, px1, py1, GF); flat(CARPET, px0 + .5, py0 + .35, px1 - .35, py1 - .35, GF + .006)
    MATS = [b.mat('fabric_mat_' + k, c, rough=.98) for k, c in (('rust', '#A5644B'), ('blue', '#5F7890'), ('ochre', '#BF9A5C'), ('green', '#5E8068'))]
    for i in range(4):                          # two rows of plain mats
        for j in range(2):
            mx, my = 6.0 + j * 2.2, -9.9 + i * 1.55
            b.box(MATS[(i + j * 2) % 4], (mx, my, GF + .006), (mx + 1.75, my + .68, GF + .018), skip='z')
    b.box(WOODP, (px1 - .42, -8.6, GF), (px1 - .02, -6.0, GF + .9), collide=True, name='shelf')      # shelf of folded and rolled mats
    for k in range(3):
        b.box(DK, (px1 - .425, -8.6, GF + .28 + k * .3), (px1 - .415, -6.0, GF + .3 + k * .3))
    for k in range(7):
        m = MATS[k % 4]; y = -8.45 + k * .35
        if k % 3 == 2:
            b.box(m, (px1 - .4, y, GF + .9), (px1 - .06, y + .28, GF + .98))
        else:
            with b.at((px1 - .22, y + .13, GF + .9 + .085), 0):
                disc(m, (0, 0, 0), .085, 'x', .34, 8)
    b.box(WOODP, (5.4, py0 + .04, GF), (8.2, py0 + .42, GF + .4), collide=True, name='lowbench')
    for i, x in enumerate((6.1, 7.5)):
        b.seat(f'prayer{i}', (x, py0 + .24, GF + .4), look=90, label='Sit quietly')
    disc(PAPER, (7.6, py1 - .03, 2.5), .17, 'y', .03, 12); disc(DK, (7.6, py1 - .05, 2.5), .012, 'y', .02, 6)      # a wall clock
    b.box(DK, (7.595, py1 - .052, 2.5), (7.605, py1 - .046, 2.63)); b.box(DK, (7.6, py1 - .052, 2.495), (7.69, py1 - .046, 2.505))
    b.sign('quiet', (px0 + .01, -9.3, 1.9), 0, 'PLEASE KEEP|SILENCE|PHONES ON SILENT', .6, .4, bg='#F5F3EC', fg='#26272A', border='#26272A')
    b.fan('prayer', (7.6, -7.3, PC), WH, WH, .6, .4, 3.0)
    led(6.4, -5.4, PC - .005, .5, .5); led(8.8, -9.2, PC - .005, .5, .5)
    b.zone('prayer', (4.6, py0 - .1, GF - .1), (px1 + .1, py1 + .1, PC), cam=3.0, label='Prayer room')
    b.light('prayer', (7.6, -7.3, 2.8), color='#FFEBC8', power=9, range=8)
    b.marker('info', 'prayer', (5.0, -5.0, 1.6), 0, title='Prayer room', text='A quiet room, open to everyone.|Leave your footwear outside.|Keep silence. Roll your mat and put it back on the shelf.')

# ==========================================================================================
#  Merge: every opaque material of one texture family becomes one mesh with vertex colours, so a hall
#  costs a handful of draw calls however many paints it uses.
# ==========================================================================================
FAMILY = ('stone', 'plaster', 'wood', 'concrete', 'corrugated', 'fabric', 'checker', 'paver', 'rooftile', 'grass')
vc = {}


def family(name):
    k = name.split('_')[0]
    if k in ('glass', 'emit', 'mirror', 'night'):
        return None
    if k == 'concrete':                         # nearly the same mottled texture as plaster
        return 'plaster'
    return k if k in FAMILY else 'solid'


FIN = {'stone': .42, 'wood': .55, 'checker': .4, 'solid': .55}
for o in b.objs:
    if o.name.startswith('COL_'):
        continue
    new = {}
    for m, (vs, fs, us) in o.buckets.items():
        f = family(m)
        if f is None or not fs:
            new[m] = (vs, fs, us); continue
        t = f + '_vc'
        if t not in b.mats:
            b.mat(t, '#ffffff', rough=FIN.get(f, .85))
        V, F, U = new.setdefault(t, ([], [], []))
        base = len(V)
        V.extend(vs); F.extend(tuple(i + base for i in q) for q in fs); U.extend(us)
        rgba = tuple(b.mats[m].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value)
        vc.setdefault((o.name, t), []).extend([rgba] * len(vs))
    o.buckets = new

b.finish()
for ob in bpy.data.objects:
    if ob.type != 'MESH':
        continue
    base, _, mname = ob.name.partition('__')
    cols = vc.get((base, mname.split('.')[0]))
    if not cols:
        continue
    at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', [c for q in cols for c in q])
    ob.data.color_attributes.active_color = at
OUT = os.environ.get('SAC_OUT') or os.path.join(HERE, '..', 'public', 'models', 'sac.glb')
os.makedirs(os.path.dirname(OUT), exist_ok=True)
TMP = os.path.join(HERE, '..', 'tmp', 'sac_build.glb')      # written beside, then swapped in one step: the running game never sees half a file
os.makedirs(os.path.dirname(TMP), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=TMP, export_format='GLB', export_yup=True, export_apply=False, export_extras=True, export_cameras=False, export_lights=False,
                          export_animations=False, export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE')
os.replace(TMP, OUT)
# ---- report per group
tot = {}
for o in b.objs:
    n = sum(len(q) - 2 for _, fs, _ in o.buckets.values() for q in fs); g = o
    while g.parent and g.parent.name != 'ROOT': g = g.parent
    t, d = tot.get(g.name if not g.name.startswith('DOOR') else 'DOORS', (0, 0)); tot[g.name if not g.name.startswith('DOOR') else 'DOORS'] = (t + n, d + sum(1 for _, fs, _ in o.buckets.values() if fs))
for k, (t, d) in sorted(tot.items(), key=lambda q: -q[1][0]):
    print(f'[sac] {k:18s} {t:7d} tris {d:3d} meshes')
print(f'[sac] total {b.ntri} tris, {b.ncol} colliders, {len(b.empties) - b.ncol} markers, {os.path.getsize(OUT) / 1e6:.2f} MB')
