"""Library, BITS Goa: the curved two-storey front, the link with the scissor stair, the double-height reading
hall, the lounge and the rear block. Sources: research/raw/academic.md section 5, youtube_interiors.md section 4,
the photos beside them, and the OSM outline r6039406 with its roof parts (blender/footprints/library.json).

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/library.py

Frame: +X = north-east along the building, +Y = north-west (the forecourt side). The curved strip is an annulus
around C; polar helpers take a radius r and an angle t (degrees, + towards +X) measured from straight "down".
Inside surfaces use the *_in materials (vertex coloured, with baked ambient occlusion); src/plugins/library
gives those the light of the tube lamps, so the rooms stay readable at night.
"""
import sys, os, math, random, subprocess
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
from bgr import _Obj
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'public', 'models', 'library.glb')
R = random.Random(2004)
FP = load_footprint('library')

# ------------------------------------------------------------------------------------------ constants
CX, CY = -19.0, 92.7            # centre of the arcs (circle fit of the OSM outline)
RF, RG, RU, RD, RB = 60.35, 64.4, 62.3, 67.4, 79.2   # pillar line, ground wall, upper wall, door wall, back wall
TE = 26.2                       # half angle of the strip
F0, F1 = 0.45, 3.85             # floor levels
C0, C1 = 3.45, 7.6              # ceilings
ROOF = 8.35
PAD = -0.17                     # the lawn beside the front
VT = 6.9                        # half angle of the atrium void
VR0, VR1 = 69.0, 77.0
TW = 22.6                       # wings end here (last bay = open end frame)

CREAM, WALL, WHITE = '#E9D9B8', '#EFE8D6', '#F1EDE2'
BAND, PLINTH, PINK = '#7A463A', '#6B3B2F', '#CE9A88'
MAROON, WOODB, GREEN = '#7E1622', '#7A4327', '#1F4A3A'
TABLE, BLACK, DARK = '#D9C79C', '#1B1C1F', '#2B2D33'
SLABS = ['#767C70', '#6C7266', '#838878', '#7A7F72', '#626A60', '#8A8D7F', '#70786C', '#7E8475']
INLAY = '#17181A'


def lin(h):
    return hex_rgb(h)[:3]


class Lib(Builder):
    """Builder plus vertex colours: every polygon takes the current colour `b.col`."""

    def __init__(self, name):
        super().__init__(name)
        self.col = (1, 1, 1)
        self.vcol = {}
        self.named = {}

    def poly(self, m, pts, uv=None, face=None):
        n0 = len(self.cur.buckets[m][0]) if m in self.cur.buckets else 0
        super().poly(m, pts, uv, face)
        n1 = len(self.cur.buckets[m][0]) if m in self.cur.buckets else 0
        if n1 > n0:
            self.vcol.setdefault((id(self.cur), m), []).extend([self.col] * (n1 - n0))

    @contextmanager
    def c(self, h, jitter=0.0):
        old = self.col
        k = 1 + R.uniform(-jitter, jitter)
        v = lin(h) if isinstance(h, str) else h
        self.col = tuple(min(1, x * k) for x in v)
        try:
            yield
        finally:
            self.col = old

    @contextmanager
    def into(self, name):
        """Switch to a named group at the model origin (created once), keeping the baked transform."""
        if name is None:
            o = self.root
        else:
            o = self.named.get(name)
            if o is None:
                o = _Obj(name, Matrix.Identity(4), self.root, {})
                self.objs.append(o)
                self.named[name] = o
        prev, self.cur = self.cur, o
        try:
            yield
        finally:
            self.cur = prev


reset()
b = Lib('library')
# outside
X = b.mat('plaster_lib', '#FFFFFF', rough=0.9)
XS = b.mat('stone_lib', '#FFFFFF', rough=0.7)
XT = b.mat('rooftile_lib', 'tile_orange')
XP = b.mat('paver_lib', '#FFFFFF')
XG = b.mat('glass_lib', '#7F97A0', alpha=0.3, two_sided=True)
XN = b.mat('night_libwin', '#2A3238', rough=0.25, emit=0.55)
XE = b.mat('emit_libporch', 'bulb_warm', emit=1.3)
XF = b.mat('flat_lib', '#FFFFFF', rough=0.6)
# inside
P = b.mat('plaster_in', '#FFFFFF', rough=0.92)
S = b.mat('stone_in', '#FFFFFF', rough=0.3)
W = b.mat('wood_in', '#FFFFFF', rough=0.55)
F = b.mat('flat_in', '#FFFFFF', rough=0.6)
FB = b.mat('fabric_in', '#FFFFFF', rough=0.95)
E = b.mat('emit_tubes', 'tube', emit=1.7)
G = b.mat('glass_in', '#A9BDC2', alpha=0.16, two_sided=True)
GF = b.mat('glass_frost', '#DCE6E6', alpha=0.62, two_sided=True)
VC = {X, XS, XP, XF, P, S, W, F, FB}

FRONT, R247, LINK, HALL = 'INT_front', 'INT_r247', 'INT_link', 'INT_hall'


# ------------------------------------------------------------------------------------------ helpers
def pol(r, t, off=0.0):
    a = math.radians(t)
    return (CX + r * math.sin(a) + off * math.cos(a), CY - r * math.cos(a) + off * math.sin(a))


def at_pol(r, t, turn=0.0):
    """Local frame at (r, t): +Y looks at the forecourt, +X runs along the front (turned by `turn`)."""
    x, y = pol(r, t)
    return b.at((x, y, 0), t + turn)


def deg(m, r):
    return math.degrees(m / r)


def brk(a, c, step, extra=()):
    n = max(1, round(abs(c - a) / step))
    v = [a + (c - a) * i / n for i in range(n + 1)]
    for e in extra:
        if min(a, c) < e < max(a, c):
            v = [x for x in v if abs(x - e) > step * 0.22 or x in (a, c)] + [e]
    return sorted(set(round(x, 4) for x in v))


def arc(r):
    return lambda u, off=0.0: pol(r - off, u)


def rad(t):
    return lambda u, off=0.0: pol(u, t, off)


def line(a, c):
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    d = ((c[0] - a[0]) / L, (c[1] - a[1]) / L)
    return (lambda u, off=0.0: (a[0] + d[0] * u - d[1] * off, a[1] + d[1] * u + d[0] * off)), L


def wall(PF, us, z0, z1, holes=(), th=0.23, front=None, back=None, reveal=None, zs=(), collide=True, name='w', cap=None):
    """Wall along the path PF(u, off). front (+off side) / back = (group, material, colour) or None.
    holes: (u0, u1, z0, z1, solid) - solid holes (windows) still block the way."""
    ub = sorted(set(list(us) + [round(h[0], 4) for h in holes] + [round(h[1], 4) for h in holes]))
    soft = [z0 + 0.45, z1 - 0.55] if z1 - z0 > 1.6 else []        # keeps the baked shade near floor and ceiling
    if z0 < -0.5:
        soft.append(F0 + 0.5)
    hard = [z0, z1] + list(zs) + [h[2] for h in holes] + [h[3] for h in holes]
    zb = sorted(set(hard + [z for z in soft if all(abs(z - q) > 0.2 for q in hard)]))
    zb = [z for z in zb if z0 - 1e-6 <= z <= z1 + 1e-6]

    def hit(u, z):
        for h in holes:
            if h[0] < u < h[1] and h[2] < z < h[3]:
                return h
        return None
    for side, spec in ((0.5, front), (-0.5, back)):
        if not spec:
            continue
        with b.into(spec[0]), b.c(spec[2]):
            for i in range(len(ub) - 1):
                u0, u1 = ub[i], ub[i + 1]
                if u1 - u0 < 1e-3:
                    continue
                p0, p1 = PF(u0, side * th), PF(u1, side * th)
                q = PF((u0 + u1) / 2, 0)
                m = ((p0[0] + p1[0]) / 2 - q[0], (p0[1] + p1[1]) / 2 - q[1])
                nrm = PF((u0 + u1) / 2, side)
                f = (nrm[0] - q[0], nrm[1] - q[1], 0)
                for j in range(len(zb) - 1):
                    if zb[j + 1] - zb[j] < 1e-4 or hit((u0 + u1) / 2, (zb[j] + zb[j + 1]) / 2):
                        continue
                    b.quad(spec[1], (*p0, zb[j]), (*p1, zb[j]), (*p1, zb[j + 1]), (*p0, zb[j + 1]), face=f)
    rv = reveal or front or back
    with b.into(rv[0]), b.c(rv[2]):
        for h in holes:
            a0, a1 = PF(h[0], th / 2), PF(h[0], -th / 2)
            c0, c1 = PF(h[1], th / 2), PF(h[1], -th / 2)
            d = (c0[0] - a0[0], c0[1] - a0[1], 0)
            if h[2] > z0 + 1e-3:
                b.quad(rv[1], (*a0, h[2]), (*c0, h[2]), (*c1, h[2]), (*a1, h[2]), face=(0, 0, 1))
            if h[3] < z1 - 1e-3:
                b.quad(rv[1], (*a0, h[3]), (*c0, h[3]), (*c1, h[3]), (*a1, h[3]), face=(0, 0, -1))
            b.quad(rv[1], (*a0, h[2]), (*a1, h[2]), (*a1, h[3]), (*a0, h[3]), face=d)
            b.quad(rv[1], (*c0, h[2]), (*c1, h[2]), (*c1, h[3]), (*c0, h[3]), face=(-d[0], -d[1], 0))
        if cap is not None:
            for i in range(len(us) - 1):
                b.quad(rv[1], (*PF(us[i], th / 2), z1), (*PF(us[i + 1], th / 2), z1), (*PF(us[i + 1], -th / 2), z1), (*PF(us[i], -th / 2), z1), face=(0, 0, 1))
    if collide:
        doors = [h for h in holes if not h[4]]
        cb = sorted(set(list(us) + [h[0] for h in doors] + [h[1] for h in doors]))
        for i in range(len(cb) - 1):
            u0, u1 = cb[i], cb[i + 1]
            if u1 - u0 < 1e-3:
                continue
            p0, p1 = PF(u0), PF(u1)
            L, an = math.hypot(p1[0] - p0[0], p1[1] - p0[1]), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
            spans = [(z0, z1)]
            for h in doors:
                if h[0] < (u0 + u1) / 2 < h[1]:
                    spans = [s for a, c in spans for s in ((a, min(c, h[2])), (max(a, h[3]), c)) if s[1] - s[0] > 0.02]
            for a, c in spans:
                b.collider_box(((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (a + c) / 2), (L / 2, th / 2, (c - a) / 2), rot_z=an, name=name)


def pane(PF, u0, u1, z0, z1, cols, rows, grp, colour, glass=XG, mat=X, fw=0.07, depth=0.09, fr=True, bars=None):
    """Frame, mullions and glass for a hole. `bars`: explicit list of transom heights (fractions)."""
    p0, p1 = PF(u0), PF(u1)
    L, an = math.hypot(p1[0] - p0[0], p1[1] - p0[1]), math.degrees(math.atan2(p1[1] - p0[1], p1[0] - p0[0]))
    with b.into(grp), b.at((p0[0], p0[1], 0), an), b.c(colour):
        d = depth / 2
        if fr:
            b.box(mat, (0, -d, z0), (L, d, z0 + fw), skip='xXz')
            b.box(mat, (0, -d, z1 - fw), (L, d, z1), skip='xXZ')
            b.box(mat, (0, -d, z0), (fw, d, z1), skip='xzZ')
            b.box(mat, (L - fw, -d, z0), (L, d, z1), skip='XzZ')
        for i in range(1, cols):
            x = L * i / cols
            b.box(mat, (x - fw / 2, -d, z0), (x + fw / 2, d, z1), skip='zZ')
        for i in range(1, rows):
            z = z0 + (z1 - z0) * (bars[i - 1] if bars else i / rows)
            b.box(mat, (0, -d, z - fw / 2), (L, d, z + fw / 2), skip='xX')
        if glass:
            b.quad(glass, (0, 0, z0), (L, 0, z0), (L, 0, z1), (0, 0, z1))


def grid(grp, m, PM, us, vs, z, up, fn):
    """Horizontal surface over a (u, v) grid; fn(u, v) -> colour or None (hole)."""
    with b.into(grp):
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                h = fn((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2)
                if h is None:
                    continue
                with b.c(h):
                    b.quad(m, (*PM(us[i], vs[j]), z), (*PM(us[i + 1], vs[j]), z), (*PM(us[i + 1], vs[j + 1]), z), (*PM(us[i], vs[j + 1]), z), face=(0, 0, 1 if up else -1))


def arcy(x, r=RB):
    return CY - math.sqrt(r * r - (x - CX) ** 2)


PQ = lambda u, v: pol(v, u)          # polar grid: u = angle, v = radius
XY = lambda u, v: (u, v)


def slabtone():
    return tuple(c * R.uniform(0.93, 1.05) for c in lin(R.choice(SLABS)))


def sector_boxes(r0, r1, t0, t1, z0, z1, step=3.3, name='slab'):
    """Collision for an annulus sector."""
    ts = brk(t0, t1, step)
    for i in range(len(ts) - 1):
        tm = (ts[i] + ts[i + 1]) / 2
        half = r1 * math.tan(math.radians((ts[i + 1] - ts[i]) / 2))
        x, y = pol((r0 + r1) / 2, tm)
        b.collider_box((x, y, (z0 + z1) / 2), (half, (r1 - r0) / 2, (z1 - z0) / 2), rot_z=tm, name=name)


def ring(m, r0, r1, t0, t1, z0, z1, step=3.3, faces='tbioe'):
    """Curved beam or slab: t top, b bottom, i inner (towards the forecourt), o outer, e ends."""
    ts = brk(t0, t1, step)
    for i in range(len(ts) - 1):
        a, c = ts[i], ts[i + 1]
        tm = (a + c) / 2
        n = (-math.sin(math.radians(tm)), math.cos(math.radians(tm)), 0)
        if 't' in faces: b.quad(m, (*pol(r0, a), z1), (*pol(r0, c), z1), (*pol(r1, c), z1), (*pol(r1, a), z1), face=(0, 0, 1))
        if 'b' in faces: b.quad(m, (*pol(r0, a), z0), (*pol(r0, c), z0), (*pol(r1, c), z0), (*pol(r1, a), z0), face=(0, 0, -1))
        if 'i' in faces: b.quad(m, (*pol(r0, a), z0), (*pol(r0, c), z0), (*pol(r0, c), z1), (*pol(r0, a), z1), face=n)
        if 'o' in faces: b.quad(m, (*pol(r1, a), z0), (*pol(r1, c), z0), (*pol(r1, c), z1), (*pol(r1, a), z1), face=(-n[0], -n[1], 0))
    if 'e' in faces:
        for t, s in ((t0, -1), (t1, 1)):
            a = math.radians(t)
            b.quad(m, (*pol(r0, t), z0), (*pol(r1, t), z0), (*pol(r1, t), z1), (*pol(r0, t), z1), face=(s * math.cos(a), s * math.sin(a), 0))


def decal(name, loc, look, w, h, kind, text='', **kw):
    """A flat picture or sign drawn into one shared atlas by src/plugins/library (one draw call for all)."""
    b.marker('decal', name, loc, facing(look), w=float(w), h=float(h), kind=kind, text=text, **kw)


def lamp(grp, x, y, z, w=1.2, d=0.3, rot=0.0):
    with b.into(grp), b.at((x, y, 0), rot):
        b.quad(E, (-w / 2, -d / 2, z - 0.012), (w / 2, -d / 2, z - 0.012), (w / 2, d / 2, z - 0.012), (-w / 2, d / 2, z - 0.012), face=(0, 0, -1))


# ------------------------------------------------------------------------------------------ furniture
def chair(x, y, rot, colour=BLACK, wood=False):
    """Black perforated study chair; the seat faces local +Y."""
    with b.at((x, y, 0), rot), b.c(colour, 0.12):
        m = W if wood else F
        b.box(m, (-0.21, -0.2, 0.43), (0.21, 0.21, 0.465))
        b.box(m, (-0.2, -0.235, 0.58), (0.2, -0.2, 0.86), skip='z')
        with b.c('#3A3B3E' if not wood else '#4B4B4E'):
            for sx in (-0.19, 0.19):
                b.box(F, (sx - 0.012, -0.235, 0), (sx + 0.012, -0.205, 0.62), skip='zZ')
                b.box(F, (sx - 0.012, 0.17, 0), (sx + 0.012, 0.194, 0.43), skip='zZ')


def table(x, y, z, rot, w=1.9, d=0.95, taper=0.0, chairs=(1, 1, 1, 1), collide=True, panel=True, name=None, seats=()):
    """Light-wood reading table: dark side panels, trapezoid top when taper > 0 (like the hall's tables).
    chairs: how many on the four sides (-Y pair, +Y pair, -X, +X ends)."""
    with b.at((x, y, z), rot):
        hw, hd = w / 2, d / 2
        top = [(-hw, -hd), (hw - taper, -hd), (hw, hd), (-hw + taper * 0.4, hd)] if taper else [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
        with b.c(TABLE, 0.05):
            b.poly(W, [(px, py, 0.75) for px, py in top], face=(0, 0, 1))
            for i in range(4):
                p, q = top[i], top[(i + 1) % 4]
                b.quad(W, (*p, 0.71), (*q, 0.71), (*q, 0.75), (*p, 0.75))
        with b.c(DARK, 0.1):
            b.poly(F, [(px, py, 0.71) for px, py in top], face=(0, 0, -1))
            for sx in (-hw + 0.22, hw - 0.3):
                if panel:
                    b.box(F, (sx - 0.02, -hd + 0.14, 0), (sx + 0.02, hd - 0.14, 0.71), skip='zZ')
                else:
                    for sy in (-hd + 0.08, hd - 0.08):
                        b.box(F, (sx - 0.02, sy - 0.02, 0), (sx + 0.02, sy + 0.02, 0.71), skip='zZ')
            if panel:
                b.box(F, (-hw + 0.24, -0.015, 0.25), (hw - 0.32, 0.015, 0.71), skip='xXzZ')
        k = 0
        spots = []
        n0, n1, n2, n3 = chairs
        for i in range(n0): spots.append(((-hw + w * (i + 1) / (n0 + 1)), -hd - 0.28, 0))
        for i in range(n1): spots.append(((-hw + w * (i + 1) / (n1 + 1)), hd + 0.28, 180))
        if n2: spots.append((-hw - 0.26, 0, -90))
        if n3: spots.append((hw + 0.22, 0, 90))
        for (cx, cy, cr) in spots:
            j = R.uniform(-9, 9)
            cx += R.uniform(-0.04, 0.04)
            chair(cx, cy, cr + j)
            if collide:
                b.collider_box((cx, cy, 0.43), (0.17, 0.17, 0.43), rot_z=cr + j, name='chair')
            if k in seats:
                b.seat(f'{name}_{k}', (cx, cy, 0), look=cr + 90, kind='study', h=0.46)
            k += 1
        if collide:
            b.collider_box((0, 0, 0.375), (hw - 0.03, hd - 0.03, 0.375), name='table')


def desk_things(x, y, z, n=1):
    """Loose stuff on a table: a laptop, a few books, a bottle."""
    with b.at((x, y, z + 0.752), R.uniform(0, 360)):
        k = R.random()
        if k < 0.4:
            with b.c('#8D9298'):
                b.box(F, (-0.16, -0.11, 0), (0.16, 0.11, 0.018), skip='z')
                b.quad(F, (-0.16, 0.11, 0.018), (0.16, 0.11, 0.018), (0.16, 0.18, 0.22), (-0.16, 0.18, 0.22), face=(0, -1, 0.3))
                b.quad(F, (-0.16, 0.115, 0.018), (0.16, 0.115, 0.018), (0.16, 0.185, 0.22), (-0.16, 0.185, 0.22), face=(0, 1, -0.3))
        elif k < 0.75:
            h = 0
            for i in range(R.randint(1, 4)):
                t = R.uniform(0.02, 0.045)
                with b.at((R.uniform(-.02, .02), R.uniform(-.02, .02), h), R.uniform(-14, 14)), b.c(R.choice(SPINES)):
                    b.box(F, (-0.1, -0.13, 0), (0.1, 0.13, t), skip='z')
                h += t
        else:
            with b.c(R.choice(['#2E7FA8', '#C94F2D', '#3E8A5C', '#D9D9D6'])):
                b.cyl(F, (0.1, 0), 0.036, 0, 0.23, 7)
            with b.c('#E8E6DE'):
                b.quad(F, (-0.2, -0.14, 0.004), (0.02, -0.14, 0.004), (0.02, 0.15, 0.004), (-0.2, 0.15, 0.004), face=(0, 0, 1))


SPINES = ['#8C2F2B', '#B5482F', '#C9893A', '#D9C27A', '#E4DCC6', '#EDE9DD', '#2E4E7E', '#3C6E9E', '#5B8FA8', '#1E3350', '#2F5E46', '#5E8A5A',
          '#6E4A7A', '#3A3A40', '#22252B', '#7A6A55', '#A9A39A', '#C46A7A', '#D8D3C4', '#4B2B26', '#B8B7B0', '#26586A']
# the shelves in the photos are muted: pull every spine a little towards paper
SPINES = ['#%02X%02X%02X' % tuple(round(int(h[i:i + 2], 16) * 0.8 + q * 0.2) for i, q in ((1, 176), (3, 164), (5, 142))) for h in SPINES]
IGLOO = ['#EDE9DD', '#E4DCC6', '#D8D3C4', '#F1EDE2', '#CFC6B2', '#E8E0CC', '#B9AE98', '#DCD4C2', '#9A4A3E', '#B0624A', '#7E8A8C', '#5C6A78', '#C8A878', '#6B4A40', '#A87F6A', '#8E9A88']


def books(x0, x1, z, depth, face, hmax=0.27, y=0.0, lean=True):
    """One shelf of books: a coloured spine per book plus a page-coloured top. `face` = +1 / -1 (local Y)."""
    x = x0
    seg = x0
    top = z + hmax * 0.82
    while x < x1 - 0.03:
        if R.random() < 0.045:           # a gap where something is borrowed
            x += R.uniform(0.06, 0.22)
            continue
        base = R.choice(SPINES)
        run = R.choice([1, 1, 2, 3, 5])   # sets of the same series
        hh = hmax * R.uniform(0.66, 1.0)
        for _ in range(run):
            w = R.uniform(0.035, 0.085)
            if x + w > x1:
                break
            h = hh * R.uniform(0.985, 1.0)
            yy = y + face * (depth - R.uniform(0.0, 0.018))
            with b.c(base, 0.16):
                b.quad(F, (x, yy, z), (x + w - 0.004, yy, z), (x + w - 0.004, yy, z + h), (x, yy, z + h), face=(0, face, 0))
            x += w
    with b.c('#C9BFA6'):
        b.quad(F, (x0, y, top), (x1, y, top), (x1, y + face * (depth - 0.02), top), (x0, y + face * (depth - 0.02), top), face=(0, 0, 1))


def rack(x, y, z, rot, L, double=True, frame='#D8C49A', steel='#C9C6BC', h=1.95, levels=5, fill=1.0, collide=True, end=True):
    """Book stack along local X, centred. Pale wood end panels, steel shelves."""
    dp = 0.27
    with b.at((x, y, z), rot):
        y0 = -dp if double else 0.0
        with b.c(frame, 0.04):
            for sx in (-L / 2, L / 2):
                if end:
                    b.box(W, (sx - 0.02, y0 - 0.04, 0), (sx + 0.02, dp + 0.04, h + 0.06), skip='z')
        with b.c(steel):
            for i in range(levels + 1):
                zz = 0.08 + (h - 0.08) * i / levels
                b.box(F, (-L / 2, y0, zz - 0.02), (L / 2, dp, zz), skip='xX')
            b.box(F, (-L / 2, -0.01, 0.06), (L / 2, 0.0, h), skip='xXzZ' if double else 'xXzZ')
        step = (h - 0.08) / levels
        for i in range(levels):
            zz = 0.08 + step * i
            for f in ((1, -1) if double else (1,)):
                if R.random() < fill:
                    n = max(1, round(L / 1.0))
                    for k in range(n):
                        a = -L / 2 + 0.03 + (L - 0.06) * k / n
                        books(a, a + (L - 0.06) / n - 0.02 - (R.uniform(0, 0.35) if R.random() < 0.35 else 0), zz, dp - 0.02, f, hmax=step * 0.78)
        if collide:
            b.collider_box((0, (y0 + dp) / 2, h / 2), (L / 2 + 0.02, (dp - y0) / 2 + 0.03, h / 2), name='rack')


def tub(x, y, z, rot, colour):
    """Rounded tub chair, open side local +Y."""
    with b.at((x, y, z), rot), b.c(colour):
        n = 9
        ang = [math.radians(-215 + 250 * i / n) for i in range(n + 1)]   # wraps around the back
        for i in range(n):
            a, c = ang[i], ang[i + 1]
            po = [(0.38 * math.cos(v), 0.36 * math.sin(v)) for v in (a, c)]
            pi_ = [(0.28 * math.cos(v), 0.26 * math.sin(v)) for v in (a, c)]
            m = (po[0][0] + po[1][0], po[0][1] + po[1][1], 0)
            b.quad(FB, (*po[0], 0.05), (*po[1], 0.05), (*po[1], 0.7), (*po[0], 0.7), face=m)
            b.quad(FB, (*pi_[0], 0.42), (*pi_[1], 0.42), (*pi_[1], 0.7), (*pi_[0], 0.7), face=(-m[0], -m[1], 0))
            b.quad(FB, (*po[0], 0.7), (*po[1], 0.7), (*pi_[1], 0.7), (*pi_[0], 0.7), face=(0, 0, 1))
        b.cyl(FB, (0, 0.03), 0.3, 0.05, 0.43, 12)
        b.collider_box((0, 0, 0.35), (0.33, 0.33, 0.35), name='tub')


def sofa(x, y, z, rot, L=1.75, colour='#A9713F'):
    """Tan leather sofa, facing local +Y."""
    with b.at((x, y, z), rot), b.c(colour):
        h = L / 2
        b.box(FB, (-h, -0.42, 0.1), (h, 0.4, 0.4), skip='z')
        b.box(FB, (-h, -0.42, 0.4), (h, -0.2, 0.84), skip='z')
        for s in (-1, 1):
            b.box(FB, (s * h, -0.42, 0.1), (s * (h - 0.17), 0.42, 0.62), skip='z')
        n = 2 if L > 1.2 else 1
        with b.c('#B57C48'):
            for i in range(n):
                w = (L - 0.36) / n
                a = -h + 0.18 + i * w
                b.box(FB, (a + 0.01, -0.2, 0.4), (a + w - 0.01, 0.41, 0.47), skip='z')
        with b.c('#2A1C14'):
            b.box(F, (-h + 0.05, -0.36, 0), (h - 0.05, 0.34, 0.1), skip='zZ')
        b.collider_box((0, 0, 0.3), (h, 0.4, 0.3), name='sofa')
        b.collider_box((0, -0.31, 0.45), (h, 0.11, 0.42), name='sofa')


def coffee(x, y, z, rot):
    with b.at((x, y, z), rot):
        with b.c('#2B1C15'):
            b.box(W, (-0.5, -0.3, 0.38), (0.5, 0.3, 0.42))
            b.box(W, (-0.45, -0.25, 0.12), (0.45, 0.25, 0.15))
            for sx in (-0.46, 0.46):
                for sy in (-0.26, 0.26):
                    b.box(W, (sx - 0.025, sy - 0.025, 0), (sx + 0.025, sy + 0.025, 0.38), skip='zZ')
        with b.c('#3C4346'):
            b.quad(F, (-0.42, -0.22, 0.423), (0.42, -0.22, 0.423), (0.42, 0.22, 0.423), (-0.42, 0.22, 0.423), face=(0, 0, 1))
        with b.c('#D8D2C0'):
            b.quad(F, (-0.2, -0.12, 0.428), (0.05, -0.14, 0.428), (0.07, 0.1, 0.428), (-0.18, 0.12, 0.428), face=(0, 0, 1))
        b.collider_box((0, 0, 0.22), (0.48, 0.28, 0.22), name='coffee')


def plant(x, y, z, s=1.0):
    with b.at((x, y, z), R.uniform(0, 360)):
        with b.c('#A9552F'):
            b.cyl(F, (0, 0), 0.13 * s, 0, 0.27 * s, 10, r_top=0.17 * s, collide=True, name='pot')
        for i in range(11):
            a = math.radians(i * 137.5)
            l, h = R.uniform(0.22, 0.4) * s, R.uniform(0.3, 0.62) * s
            ca, sa = math.cos(a), math.sin(a)
            wv = 0.045 * s
            with b.c(R.choice(['#3E7A33', '#4F8F3C', '#2F6230'])):
                m = (ca * l * 0.55, sa * l * 0.55, 0.26 * s + h * 0.8)
                e = (ca * l, sa * l, 0.26 * s + h * 0.55)
                o = (0, 0, 0.26 * s)
                L_, R_ = (m[0] - sa * wv, m[1] + ca * wv, m[2]), (m[0] + sa * wv, m[1] - ca * wv, m[2])
                for f in (1, -1):
                    b.tri(F, o, L_, R_, face=(0, 0, f)); b.tri(F, L_, e, R_, face=(0, 0, f))


def standfan(x, y, z, rot):
    """Standing fan (cream pedestal, wire cage)."""
    with b.at((x, y, z), rot):
        with b.c('#D9CFB6'):
            b.cyl(F, (0, 0), 0.22, 0, 0.05, 12)
            b.cyl(F, (0, 0), 0.02, 0.05, 1.15, 6, cap=False)
            b.box(F, (-0.06, -0.14, 1.12), (0.06, 0.04, 1.26))
        n = 14
        with b.c('#8F8B80'):
            for k in range(n):
                a, c = 2 * math.pi * k / n, 2 * math.pi * (k + 1) / n
                b.tube(F, (0.24 * math.cos(a), 0.08, 1.19 + 0.24 * math.sin(a)), (0.24 * math.cos(c), 0.08, 1.19 + 0.24 * math.sin(c)), 0.009, 4)
                if k % 2 == 0:
                    b.tube(F, (0.03 * math.cos(a), 0.12, 1.19 + 0.03 * math.sin(a)), (0.24 * math.cos(a), 0.08, 1.19 + 0.24 * math.sin(a)), 0.004, 3)
        with b.c('#B9B3A2'):
            for k in range(3):
                a = math.radians(k * 120 + 20)
                p = [(0.05, -0.04), (0.2, -0.075), (0.22, 0.05), (0.06, 0.04)]
                q = [(u * math.cos(a) - v * math.sin(a), 0.06, 1.19 + u * math.sin(a) + v * math.cos(a)) for u, v in p]
                b.poly(F, q, face=(0, 1, 0)); b.poly(F, q, face=(0, -1, 0))
        b.collider_cyl((0, 0, 0.7), 0.2, 0.7, name='fan')


def rail(grp, pts, z, style='open', gaps=(), h=1.0, collide=True):
    """Gallery railing along plan points. 'open': wood posts and handrail, dark green bars;
    'slat': maroon-red slats behind the posts."""
    with b.into(grp):
        for k in range(len(pts) - 1):
            a, c = pts[k], pts[k + 1]
            L = math.hypot(c[0] - a[0], c[1] - a[1])
            if L < 0.05:
                continue
            an = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))
            with b.at((a[0], a[1], z), an):
                n = max(1, round(L / 1.35))
                with b.c(WOODB, 0.05):
                    b.box(W, (-0.02, -0.04, h - 0.03), (L + 0.02, 0.04, h + 0.04), skip='')
                    for i in range(n + 1):
                        x = min(max(L * i / n, 0.03), L - 0.03)
                        b.box(W, (x - 0.032, -0.032, -0.06), (x + 0.032, 0.032, h - 0.03), skip='zZ')
                if style == 'slat':
                    for i in range(6):
                        z0 = 0.09 + i * 0.135
                        with b.c(MAROON, 0.13):
                            b.box(F, (0.03, -0.014, z0), (L - 0.03, 0.014, z0 + 0.112), skip='xX')
                else:
                    with b.c(GREEN):
                        for i in range(4):
                            z0 = 0.16 + i * 0.19
                            b.box(F, (0, -0.011, z0), (L, 0.011, z0 + 0.022), skip='xX')
                if collide:
                    b.collider_box((L / 2, 0, 0.6), (L / 2 + 0.03, 0.045, 0.66), name='rail')


def flight_rail(grp, x, y0, z0, y1, z1):
    """Stair railing: dark green posts and bars, a broad wooden panel, wooden handrail."""
    L = math.hypot(y1 - y0, z1 - z0)
    with b.into(grp):
        n = 4
        for i in range(n + 1):
            f = i / n
            y, z = y0 + (y1 - y0) * f, z0 + (z1 - z0) * f
            with b.c(GREEN):
                b.box(F, (x - 0.022, y - 0.022, z - 0.05), (x + 0.022, y + 0.022, z + 0.98), skip='zZ')
        def strip(m, col, lo, hi, w):
            with b.c(col):
                for s in (-1, 1):
                    b.quad(m, (x + s * w, y0, z0 + lo), (x + s * w, y1, z1 + lo), (x + s * w, y1, z1 + hi), (x + s * w, y0, z0 + hi), face=(s, 0, 0))
                b.quad(m, (x - w, y0, z0 + hi), (x + w, y0, z0 + hi), (x + w, y1, z1 + hi), (x - w, y1, z1 + hi), face=(0, 0, 1))
                b.quad(m, (x - w, y0, z0 + lo), (x + w, y0, z0 + lo), (x + w, y1, z1 + lo), (x - w, y1, z1 + lo), face=(0, 0, -1))
        strip(W, WOODB, 0.96, 1.03, 0.04)
        strip(W, '#9A5A30', 0.36, 0.62, 0.018)
        strip(F, GREEN, 0.77, 0.79, 0.01)
        strip(F, GREEN, 0.18, 0.2, 0.01)
    slope = math.atan2(z1 - z0, abs(y1 - y0))
    ang = 90 if y1 > y0 else -90
    rot = rz(ang) @ Matrix.Rotation(-slope, 4, 'Y')
    b.collider_box((x, (y0 + y1) / 2, (z0 + z1) / 2 + 0.62), (L / 2, 0.045, 0.62), rot=rot, name='srail')




# ================================================================================================ outside
PK = [deg(3.1 + 3.45 * k, 60.9) for k in range(7)]      # pillar angles, one side
BAY = [(PK[k] + PK[k + 1]) / 2 for k in range(6)]


def pillar(t, r=60.9):
    with at_pol(r, t):
        with b.c(CREAM, 0.02):
            for z0, z1 in ((0.42, 1.3), (1.3, 6.6), (6.6, 7.9)):
                b.box(X, (-0.5, -0.5, z0), (0.5, 0.5, z1), skip='zZ')
        with b.c('#D9C6A2'):
            b.box(X, (-0.53, -0.53, -1.0), (0.53, 0.53, 0.42), skip='z')
        with b.c(BAND):
            for z in (0.92, 3.2, 4.95, 7.25):
                b.box(X, (-0.53, -0.53, z - 0.075), (0.53, 0.53, z + 0.075))
        with b.c(PINK, 0.03):            # rough pink render between the bands on the reveals
            for z0, z1 in ((1.05, 3.07), (3.33, 4.82), (5.08, 7.12)):
                for s in (-1, 1):
                    b.quad(X, (s * 0.506, -0.37, z0), (s * 0.506, 0.37, z0), (s * 0.506, 0.37, z1), (s * 0.506, -0.37, z1), face=(s, 0, 0))
        b.collider_box((0, 0, 3.5), (0.5, 0.5, 4.5), name='pillar')


def uwin(t0, t1, tc, half):
    """Upper gallery window (four louvred rows)."""
    a = (round(tc - deg(half, RU), 4), round(tc + deg(half, RU), 4), 4.62, 6.78, True)
    pane(arc(RU), a[0], a[1], a[2], a[3], 1, 4, None, CREAM, fw=0.1)
    return a


def front():
    # plinth walk with brown skirting, floor in the same grey stone as inside
    ts = brk(-TE, TE, 1.6)
    grid(None, XS, PQ, ts, [60.2, 61.4, 62.9, RG + 0.1], F0, True, lambda t, r: slabtone())
    with b.c(PLINTH):
        ring(XS, 60.2, 60.3, -TE, TE, -1.0, F0, faces='ie', step=2.0)
    sector_boxes(60.2, RB + 0.2, -TE, TE, -0.9, F0, name='gf')
    for s in (-1, 1):
        for t in PK:
            pillar(s * t)
        # open end frame: a pier on the front corner and one at the ground wall, beam above
        for r in (60.95, 64.6):
            with at_pol(r, s * (TE - deg(0.55, r))):
                with b.c(CREAM):
                    for z0, z1 in ((-1.0, 0.42), (0.42, 1.3), (1.3, 6.6), (6.6, 7.9)):
                        b.box(X, (-0.6, -0.6, z0), (0.6, 0.6, z1), skip='zZ')
                with b.c(BAND):
                    for z in (0.92, 3.2, 4.95, 7.25):
                        b.box(X, (-0.63, -0.63, z - 0.075), (0.63, 0.63, z + 0.075))
                b.collider_box((0, 0, 3.5), (0.6, 0.6, 4.5), name='pier')
    # beam band over the pillars, coping and the thin brown lines
    with b.c(CREAM):
        ring(X, RF, 61.6, -TE, TE, 7.9, 8.95, faces='tibe', step=1.7)
        ring(X, 61.6, RU + 0.1, -TE, TE, 7.9, 8.36, faces='b', step=2.4)
        ring(X, 61.6, 61.62, -TE, TE, ROOF, 8.95, faces='o')
    with b.c(BAND):
        ring(X, RF - 0.05, 61.66, -TE, TE, 8.95, 9.03, faces='tibo', step=1.7)
        for s in (-1, 1):
            for tc in BAY + [(PK[6] + TE - 0.9) / 2 + 0.1]:
                h = deg(1.42, RF)
                ring(X, RF - 0.05, RF, s * tc - h, s * tc + h, 7.86, 7.94, faces='tib', step=3)
        ring(X, RF - 0.05, RF, -deg(2.75, RF), deg(2.75, RF), 7.86, 7.94, faces='tib', step=3)
    # inner frame of the entrance bay
    with at_pol(60.95, 0), b.c('#F0E3C6'):
        b.box(X, (-2.62, -0.3, 7.25), (2.62, 0.36, 7.9), skip='xXZ')
        for s in (-1, 1):
            b.box(X, (s * 2.36, -0.3, F0), (s * 2.62, 0.36, 7.25), skip='zZ')
    # little flood lamps on the beam
    with b.into('DET_front'):
        for s in (-1, 1):
            for t in PK[1::2]:
                with at_pol(RF - 0.12, s * t + 1.6), b.c('#D8D5CC'):
                    b.box(XF, (-0.13, -0.12, 8.35), (0.13, 0.12, 8.6))
                    with b.c('#26282B'):
                        b.quad(XF, (-0.09, 0.121, 8.39), (0.09, 0.121, 8.39), (0.09, 0.121, 8.56), (-0.09, 0.121, 8.56), face=(0, 1, 0))
    # ---- upper gallery: curved white wall with grid windows, carried on beams
    holes = [uwin(0, 0, 0 + s * deg(o, RU), 0.58) for s in (-1, 1) for o in (0.68, 1.98)]
    for s in (-1, 1):
        for t in BAY:
            holes += [uwin(0, 0, s * t - deg(0.63, RU), 0.54), uwin(0, 0, s * t + deg(0.63, RU), 0.54)]
    ut = brk(-TW, TW, 1.62)
    # inside skin: the 24x7 room west of the partition, the gallery and east wing on the other side
    wall(arc(RU), ut, 3.42, 7.9, holes, 0.22, front=(None, X, WHITE), zs=[F1, C1], name='uw')
    for t0, t1, grp in ((-TW, -7.0, R247), (-7.0, TW, FRONT)):
        hs = [h for h in holes if t0 < h[0] < t1]
        wall(arc(RU), brk(t0, t1, 1.62), F1, C1, hs, 0.22, back=(grp, P, WALL), reveal=(grp, P, WALL), collide=False)
    with b.c('#E4DDCB'):
        ring(X, RU - 0.1, RG, -TW, TW, 3.42, 3.6, faces='b', step=1.7)
        for i in range(29):
            t = -TW + 0.6 + i * (2 * TW - 1.2) / 28
            if abs(t) < 3.0:
                continue
            with at_pol((RU + RG) / 2, t):
                b.box(X, (-0.09, -1.0, 3.12), (0.09, 1.0, 3.42), skip='yYZ')
    for s in (-1, 1):      # gallery ends
        wall(rad(s * TW), [RU, RG], 3.42, 7.9, (), 0.2, front=(None, X, WHITE), back=(None, X, WHITE), name='uend')
    # ---- ground wall behind the walk
    gh = []
    for s in (-1, 1):
        for k, t in enumerate(BAY):
            if k == 0:
                continue
            for o in (-0.72, 0.72):
                h = (round(s * t + deg(o - 0.31, RG), 4), round(s * t + deg(o + 0.31, RG), 4), 1.32, 3.0, True)
                gh.append(h)
                pane(arc(RG), *h[:4], 1, 2, None, CREAM, fw=0.08)
    PO = 2.75                       # half angle of the porch
    CL0 = -6.3                      # cloak room from CL0 to -PO
    door_s = [(-25.2, -24.1, F0, 2.65, False), (24.1, 25.2, F0, 2.65, True)]
    for t0, t1 in ((-TE + 1.0, CL0), (PO, TE - 1.0)):
        hs = [h for h in gh + door_s if t0 - 1e-6 <= h[0] and h[1] <= t1 + 1e-6]      # the night door starts right at the end of the wall
        top = 3.45
        us = brk(t0, t1, 1.62, [s * TW for s in (-1, 1)])
        wall(arc(RG), us, F0, top, hs, 0.23, front=(None, X, WALL), zs=[0.62], name='gw')
        with b.c('#7F7B70'):
            for i in range(len(us) - 1):
                if not any(us[i] < (h[0] + h[1]) / 2 < us[i + 1] for h in door_s):
                    ring(X, RG - 0.135, RG - 0.115, us[i], us[i + 1], F0, 0.62, faces='ti')
        # inside skins (wing rooms only: the stair lobby and the east end have their own)
        a, c = max(t0, -TW), min(t1, 23.7)
        wall(arc(RG), brk(a, c, 1.62), F0, C0, [h for h in hs if a < h[0] and h[1] < c], 0.23, back=(FRONT, P, WALL), reveal=(FRONT, P, WALL), zs=[0.62], collide=False)
    # last bays: tall recess above the end doors
    for s in (-1, 1):
        a, c = sorted((s * TW, s * (TE - 0.9)))
        wall(arc(RG), brk(a, c, 1.7), 3.45, 7.9, (), 0.23, front=(None, X, WALL), name='gwu')
    with at_pol(RG, 24.65), b.c('#7C5136'):   # closed fire exit at the east end
        b.box(XF, (-0.6, -0.05, F0), (0.6, 0.02, 2.63), skip='zY')
        b.quad(XF, (-0.6, 0.02, F0), (0.6, 0.02, F0), (0.6, 0.02, 2.63), (-0.6, 0.02, 2.63), face=(0, 1, 0))
        with b.c('#5F3D28'):
            b.box(XF, (-0.02, 0.02, F0), (0.02, 0.035, 2.63), skip='zZ')
            for sx in (-0.33, 0.33):
                b.box(XF, (sx - 0.17, 0.02, 1.5), (sx + 0.17, 0.03, 2.35))
    # ---- porch: waffle ceiling, dark portal with the glass doors
    wall(rad(PO), [RG, RD], F0, C0, (), 0.23, front=(None, X, WALL), back=(None, X, WALL), name='porch')
    with b.c(PINK, 0.02):           # the pink textured panel with cream ribs beside the entrance
        with at_pol(RG, PO), b.at((0, 0, 0), 0):
            for i in range(3):
                y1 = -0.16 - i * 0.98
                b.box(X, (-0.15, y1 - 0.86, 0.62), (-0.11, y1, 3.0), skip='X')
    wall(rad(-PO), [RG, 65.75, RD], F0, C0, [(RG + 0.18, 65.55, F0, 2.75, False)], 0.2, front=(None, X, WALL), back=(None, X, WALL), name='porch')
    with b.c('#DDD5C1'):
        for i in range(4):
            r = RG + 0.05 + i * (RD - RG - 0.1) / 3
            ring(X, r - 0.09, r + 0.09, -PO, PO, 3.02, C0, faces='bio', step=6)
        for i in range(7):
            with at_pol((RG + RD) / 2, -PO + i * 2 * PO / 6):
                b.box(X, (-0.09, -(RD - RG) / 2, 3.02), (0.09, (RD - RG) / 2, C0), skip='yYZ')
        ring(X, RG, RD, -PO, PO, C0 - 0.02, C0, faces='b', step=6)
    grid(None, XS, PQ, brk(-PO, PO, 0.9), brk(RG + 0.1, RD, 1.0), F0, True, lambda t, r: slabtone())
    # door wall (also the back of the cloak room)
    dw, side = deg(1.0, RD), deg(2.25, RD)
    hole = (round(-side, 4), round(side, 4), F0, 3.02, False)
    wall(arc(RD), brk(-VT, VT, 1.7), F0, C0, [hole], 0.23, front=(None, X, WALL), back=(FRONT, P, WALL), reveal=(None, X, WALL), name='dwall')
    with at_pol(RD, 0):
        with b.c('#4A2B22'):        # dark wooden portal
            for s in (-1, 1):
                b.box(XF, (s * 1.0, -0.16, F0), (s * 1.2, 0.16, 2.78), skip='z')
            b.box(XF, (-1.2, -0.16, 2.58), (1.2, 0.16, 2.8))
        b.collider_box((0, 0, 2.72), (1.2, 0.12, 0.14), name='portal')
        for s in (-1, 1):
            b.collider_box((s * 1.63, 0, 1.75), (0.63, 0.1, 1.3), name='portal')
    for s in (-1, 1):
        a, c = sorted((s * deg(1.2, RD), s * side))
        pane(arc(RD), a, c, F0, 3.02, 2, 6, None, CREAM, fw=0.06)
    pane(arc(RD), -deg(1.2, RD), deg(1.2, RD), 2.8, 3.02, 4, 1, None, CREAM, fw=0.05)
    for s in (-1, 1):
        x, y = pol(RD, s * dw)
        name = 'mainL' if s < 0 else 'mainR'
        with b.obj(f'DOOR_{name}', (x, y, F0), 0.0 if s < 0 else 180.0, label='Library is closed'):
            with b.c(CREAM):
                f, w, h = 0.085, 0.985, 2.11
                b.box(XF, (0, -0.025, 0), (w, 0.025, 0.16)); b.box(XF, (0, -0.025, h - f), (w, 0.025, h))
                b.box(XF, (0, -0.025, 0.16), (f, 0.025, h - f), skip='zZ'); b.box(XF, (w - f, -0.025, 0.16), (w, 0.025, h - f), skip='zZ')
                b.box(XF, (w / 2 - 0.025, -0.02, 0.16), (w / 2 + 0.025, 0.02, h - f), skip='zZ')
                for i in range(1, 5):
                    z = 0.16 + (h - f - 0.16) * i / 5
                    b.box(XF, (f, -0.02, z - 0.02), (w - f, 0.02, z + 0.02), skip='xX')
                with b.c('#8C8F92'):
                    for sy in (-0.05, 0.05):
                        b.box(XF, (w - 0.07, sy - 0.012, 0.85), (w - 0.045, sy + 0.012, 1.25))
            b.quad(XG, (f, 0, 0.16), (w - f, 0, 0.16), (w - f, 0, h - f), (f, 0, h - f))
    x, y = pol(RG, 0)
    b.sign('library', (pol(RU, 0)[0], pol(RU, 0)[1] + 0.13, 4.03), 90, 'LIBRARY', 2.5, 0.52, bg='#1E7A5C', fg='#FFFFFF', border='#FFFFFF', size=0.95)
    b.light('porch', (*pol(66.0, 0), 2.9), power=16, range=11, always=True)
    for t in (-19.0, -12.0, 12.0, 19.0):
        b.light(f'walk{int(t)}', (*pol(62.8, t), 3.0), power=9, range=9)
    for t in (-17.4, -10.9, 10.9, 17.4):
        with at_pol(63.3, t), b.c('#E9E4D6'):
            b.box(XE, (-0.16, -0.16, 3.35), (0.16, 0.16, 3.418), skip='Z')
    with at_pol(65.9, 0):
        b.box(XE, (-0.3, -0.12, 3.36), (0.3, 0.12, 3.43), skip='Z')
    # ---- steps (four, wider at the bottom) and the paved apron and path across the lawn
    y0 = pol(60.2, 0)[1]
    n, rise = 4, (F0 - PAD) / 4
    for i in range(n - 1):
        zt = F0 - (i + 1) * rise
        w0 = 3.5 + 0.42 * (i + 1)
        yf = y0 + 0.36 * (i + 1)
        with b.c('#B08A74', 0.04):
            back = -0.12 if i == 0 else 0
            b.box(XS, (CX - w0, y0 + 0.36 * i - 0.5, -0.8), (CX + w0, yf, zt), skip='z')
    b.collider_ramp((CX, y0 + 0.36 * 3 + 0.36, PAD), (CX, y0 - 0.02, F0), 7.6, 0.4, name='steps')
    path()
    # east half: a planter hedge and a dustbin as in the photo
    with b.into('DET_front'), at_pol(61.95, -5.2):
        with b.c('#2C5B3C'):
            b.cyl(XF, (0.1, 0), 0.24, F0, F0 + 0.72, 10, r_top=0.27, collide=True, name='bin')
            b.cyl(XF, (0.1, 0), 0.29, F0 + 0.72, F0 + 0.8, 10)
    b.marker('entrance', 'main', (CX, y0 + 2.4, PAD), 0, place='library')


LAWN = json.load(open(os.path.join(HERE, 'footprints', 'library_lawn.json')))


def lawn(x, y):
    """Terrain height in front of the building (bilinear, sampled from the game)."""
    xs, ys, h = LAWN['xs'], LAWN['ys'], LAWN['h']
    i = min(max(int(x - xs[0]), 0), len(xs) - 2); j = min(max(int(y - ys[0]), 0), len(ys) - 2)
    fx, fy = x - xs[i], y - ys[j]
    return (h[j][i] * (1 - fx) + h[j][i + 1] * fx) * (1 - fy) + (h[j + 1][i] * (1 - fx) + h[j + 1][i + 1] * fx) * fy


def path():
    """Paved path from the forecourt and the wide apron before the steps: exactly the gap the lawns leave in OSM."""
    xs = [-25.5, -25.2, -24.0, -22.9, -21.9, -21.65, -20.3, -19.0, -17.7, -16.35, -16.1, -15.0, -14.0, -13.0, -12.7]
    ys = [31.5 + i for i in range(12)] + [43.1, 43.4] + [44 + i for i in range(24)]
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            a, c, d, e = xs[i], xs[i + 1], ys[j], ys[j + 1]
            onpath = -21.95 < a and c < -16.05
            if not onpath and e > 43.45:
                continue
            fa, fc = arcy(a, 60.2) + 0.02, arcy(c, 60.2) + 0.02
            if e <= min(fa, fc):
                continue
            edge = (d >= 43.35 and (a == -21.9 or c == -16.1)) or a == -25.5 or c == -12.7 or (43.05 < d < 43.3 and not onpath)
            with b.c('#B07A62' if edge else '#CDB9A2', 0.03):
                b.poly(XP, [(x, y, lawn(x, y) + 0.055) for x, y in ((a, max(d, fa)), (c, max(d, fc)), (c, e), (a, e))], face=(0, 0, 1))


def backs_and_roofs():
    # ---- back wall of the strip (r = RB) with windows on both floors; the link opens in the middle
    tl, tr = -3.72, 6.62          # link faces
    hs = []
    for t in [-24.6 + i * 2.25 for i in range(10)] + [8.3 + i * 2.25 for i in range(8)]:
        for z0, z1 in ((1.35, 3.0), (4.75, 6.75)):
            h = (round(t - 0.5, 4), round(t + 0.5, 4), z0, z1, True)
            hs.append(h)
            pane(arc(RB), *h[:4], 2, 3, None, CREAM, fw=0.07)
    for t0, t1 in ((-TE, tl), (tr, TE)):
        hh = [h for h in hs if t0 < h[0] and h[1] < t1]
        wall(arc(RB), brk(t0, t1, 2.2), -1.0, 8.7, hh, 0.24, back=(None, X, WALL), zs=[F0], name='bw', cap=True)
        with b.c(BAND):
            ring(X, RB + 0.12, RB + 0.16, t0, t1, 3.72, 3.84, faces='tbo', step=2.2)
            ring(X, RB + 0.12, RB + 0.18, t0, t1, 8.62, 8.74, faces='tbo', step=2.2)
    # inside skins: (range, floor z, ceiling z, group)
    for t0, t1, z0, z1, grp in ((-TW, tl, F0, C0, FRONT), (tr, 23.7, F0, C0, FRONT), (-TW, -7.0, F1, C1, R247), (-7.0, tl, F1, C1, FRONT), (tr, 23.7, F1, C1, FRONT)):
        hh = [h for h in hs if t0 < h[0] and h[1] < t1 and z0 < h[2] < z1]
        wall(arc(RB), brk(t0, t1, 2.2), z0, z1, hh, 0.24, front=(grp, P, WALL), reveal=(grp, P, WALL), collide=False)
    # ---- end walls. West: along t = -26.2; east: recessed between r 65.8 and 74.7 as in the outline
    for s in (-1, 1):
        t = -TE if s < 0 else 24.0
        r0 = RG if s < 0 else 65.8
        spec = (None, X, WALL)
        ew = [(66.9 + i * 2.6, 68.3 + i * 2.6, z0, z1, True) for i in range(5) for z0, z1 in ((1.35, 3.0), (4.75, 6.75))]
        for h in ew:
            pane(rad(t), *h[:4], 2, 3, None, CREAM, fw=0.07)
        wall(rad(t), brk(r0, RB, 2.4), -1.0, 8.7, ew, 0.24, front=spec if s > 0 else None, back=spec if s < 0 else None, reveal=spec, name='endw', cap=True)
        with b.c(BAND):
            for z in (3.72, 8.62):
                x0, y0 = pol(r0, t, s * 0.12); x1, y1 = pol(RB, t, s * 0.12)
                x2, y2 = pol(RB, t, s * 0.17); x3, y3 = pol(r0, t, s * 0.17)
                b.quad(X, (x3, y3, z), (x2, y2, z), (x2, y2, z + 0.12), (x3, y3, z + 0.12), face=(s, 0.2, 0))
                b.quad(X, (x0, y0, z + 0.12), (x1, y1, z + 0.12), (x2, y2, z + 0.12), (x3, y3, z + 0.12), face=(0, 0, 1))
    for r0, r1 in ((RG + 0.4, 65.9), (74.7, RB + 0.12)):      # east corner masses
        with b.c(WALL):
            ring(X, r0, r1, 23.9, TE, -1.0, 8.7, faces='tioe')
        with b.c(BAND):
            for z in (3.72, 8.62):
                ring(X, r0 - 0.04, r1 + 0.04, 23.86, TE + 0.04, z, z + 0.12, faces='tbioe')
        if r1 - r0 > 3:
            with at_pol((r0 + r1) / 2, TE):
                for z0, z1 in ((1.35, 3.0), (4.75, 6.75)):
                    with b.c('#3A444B'):
                        b.quad(XF, (0.02, -0.75, z0), (0.02, 0.75, z0), (0.02, 0.75, z1), (0.02, -0.75, z1), face=(1, 0, 0))
                    with b.c(CREAM):
                        for y in (-0.75, -0.25, 0.25, 0.75):
                            b.box(X, (0, y - 0.035, z0), (0.07, y + 0.035, z1), skip='x')
                        for z in (z0, z1):
                            b.box(X, (0, -0.8, z - 0.04), (0.09, 0.8, z + 0.04), skip='x')
        sector_boxes(r0, r1, 23.9, TE, -1.0, 8.7, name='corner')
    # ---- roof: white deck, the curved terracotta gable on it (8-10 m in OSM)
    with b.c('#DAD7CE'):
        ring(X, 61.6, RB, -TE, 24.0, ROOF - 0.05, ROOF, faces='t', step=2.6)
        ring(X, RG, RB, -TE, 24.0, 7.9, 7.95, faces='b', step=2.6)
    sector_boxes(60.4, RB, -TE, 24.0, C1, ROOF, name='roof')
    r0, r1, zr, ze = 64.3, 75.4, ROOF + 2.35, ROOF + 0.12
    rm = (r0 + r1) / 2
    ts = brk(-25.2, 23.2, 1.5)
    sl = math.hypot(zr - ze, rm - r0)
    for i in range(len(ts) - 1):
        a, c = ts[i], ts[i + 1]
        u0, u1 = math.radians(a) * rm, math.radians(c) * rm
        b.quad(XT, (*pol(r0, a), ze), (*pol(r0, c), ze), (*pol(rm, c), zr), (*pol(rm, a), zr), uv=[(u0, 0), (u1, 0), (u1, sl), (u0, sl)], face=(0, 1, 1))
        b.quad(XT, (*pol(r1, c), ze), (*pol(r1, a), ze), (*pol(rm, a), zr), (*pol(rm, c), zr), uv=[(-u1, 0), (-u0, 0), (-u0, sl), (-u1, sl)], face=(0, -1, 1))
    with b.c('#A9553A'):          # ridge tiles and eave board
        ring(X, rm - 0.14, rm + 0.14, -25.2, 23.2, zr - 0.05, zr + 0.07, faces='tio', step=1.5)
    with b.c('#8A7A6C'):
        ring(X, r0 - 0.02, r0 + 0.02, -25.2, 23.2, ROOF, ze + 0.02, faces='i', step=1.5)
        ring(X, r1 - 0.02, r1 + 0.02, -25.2, 23.2, ROOF, ze + 0.02, faces='o', step=1.5)
    for t, s in ((-25.2, -1), (23.2, 1)):
        with b.c(WHITE):
            a = math.radians(t)
            f = (s * math.cos(a), s * math.sin(a), 0)
            b.tri(X, (*pol(r0, t), ROOF), (*pol(r1, t), ROOF), (*pol(rm, t), zr), face=f)
            b.tri(X, (*pol(r0, t), ze), (*pol(r1, t), ze), (*pol(rm, t), zr), face=(-f[0], -f[1], 0))


OUTL = FP['outer']


def rear():
    """The rear block on the real outline: flat deck at 8 m, tiled gables where OSM has its roof parts."""
    i0 = min(range(len(OUTL)), key=lambda i: math.dist(OUTL[i], (-23.35, 13.51)))
    pts = [tuple(OUTL[(i0 + k) % len(OUTL)]) for k in range(len(OUTL))]
    k1 = min(range(len(pts)), key=lambda i: math.dist(pts[i], (-12.19, 12.23)))
    ring_ = pts[:k1 + 1]
    # the south wall of the reading hall is drawn straight (the outline jogs by 0.3-0.7 m there)
    ring_ = [p for p in ring_ if not (-21.0 < p[0] < 5.4 and p[1] < -31)]
    ring_ = [((-21.15, -32.95) if math.dist(p, (-21.14, -33.25)) < 0.05 else (5.5, -32.95) if math.dist(p, (5.51, -32.82)) < 0.05 else p) for p in ring_]
    if not any(math.dist(p, (-21.15, -32.95)) < 0.05 for p in ring_):
        i = min(range(len(ring_)), key=lambda i: math.dist(ring_[i], (-21.16, -35.83)))
        ring_.insert(i + 1, (-21.15, -32.95))
    # the link meets the arc wall directly: leave out the small jogs of the outline that would stand inside it
    k = min(range(len(ring_)), key=lambda i: math.dist(ring_[i], (-49.36, 1.13)))
    e = min(range(len(ring_)), key=lambda i: math.dist(ring_[i], (-9.6, 1.36)))
    ring_ = [(-24.32, 13.6), (-24.35, 1.0)] + ring_[k:e + 1] + [(-9.54, 13.95)]
    special = {}
    with b.c('#D5D2C8'):
        b.poly(X, [(p[0], p[1], ROOF - 0.012) for p in ring_], face=(0, 0, 1))
    dark = '#3A444B'
    for i in range(len(ring_) - 1):
        a, c = ring_[i], ring_[i + 1]
        PF, L = line(a, c)
        mx, my = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
        key = None
        if abs(mx + 24.3) < 0.2 and L > 9: key = 'W'                      # link, west: lattice wall
        elif abs(mx + 9.57) < 0.2 and L > 9: key = 'E'                    # link, east
        elif abs(my - 1.06) < 0.1 and L > 20: key = 'LN'                 # lounge and conference room, north
        elif abs(mx + 18.08) < 0.2 and L > 7: key = 'C'                   # corridor, east
        elif abs(mx + 42.5) < 0.2 and L > 9: key = 'L'                    # hall, west: the lattice round the portrait
        elif abs(my - 0.3) < 0.2 and L > 5 and mx < -13: key = 'N'        # link, south wall
        holes = []
        spec = (None, X, WALL)
        if key == 'W':
            for r_, z in enumerate((0.95, 2.35, 3.95, 5.15, 6.3)):
                for k in range(6):
                    y = 11.55 - 1.52 * k
                    if r_ < 2 and 2 <= k <= 4:       # the slatted portrait hangs here
                        continue
                    u = a[1] - y
                    h = (round(u - 0.5, 3), round(u + 0.5, 3), z, z + 0.95, True)
                    holes.append(h)
                    pane(PF, *h[:4], 1, 1, None, WHITE, fw=0.05, depth=0.05)
        elif key in ('E', 'C'):
            n = 4 if key == 'E' else 3
            for k in range(n):
                u = L * (k + 0.5) / n
                for z0, z1 in ((1.35, 3.0), (4.75, 6.75)):
                    if key == 'C' and z0 < 2:       # the portraits hang on this wall
                        continue
                    h = (round(u - 0.65, 3), round(u + 0.65, 3), z0, z1, True)
                    holes.append(h)
                    pane(PF, *h[:4], 2, 3, None, CREAM, fw=0.07)
        elif key == 'LN':
            for x in LWIN:
                u = a[0] - x
                h = (round(u - 0.42, 3), round(u + 0.42, 3), 1.2, 3.0, True)
                holes.append(h)
                pane(PF, *h[:4], 1, 2, None, CREAM, fw=0.08)
        elif key == 'L':
            for (y, hw, z0, z1, n_, m_) in LATTICE:
                u = a[1] - y
                h = (round(u - hw, 3), round(u + hw, 3), z0, z1, True)
                holes.append(h)
                pane(PF, *h[:4], n_, m_, None, WHITE if z0 < 4 else CREAM, fw=0.045 if z0 < 4 else 0.07, depth=0.05 if z0 < 4 else 0.09)
        wall(PF, brk(0, L, 4.0), -1.2, 8.75, holes, 0.25, back=spec, reveal=spec, name='rw', cap=True)
        if key:
            special[key] = (PF, L, holes)
        with b.c(BAND):
            for z in (3.72, 8.66):
                p, q = PF(0, -0.17), PF(L, -0.17)
                p2, q2 = PF(0, -0.12), PF(L, -0.12)
                n_ = PF(0, -1)
                f = (n_[0] - a[0], n_[1] - a[1], 0)
                b.quad(X, (*p, z), (*q, z), (*q, z + 0.12), (*p, z + 0.12), face=f)
                b.quad(X, (*p2, z + 0.12), (*q2, z + 0.12), (*q, z + 0.12), (*p, z + 0.12), face=(0, 0, 1))
        with b.c('#9A9488'):
            p, q = PF(0, -0.15), PF(L, -0.15)
            n_ = PF(0, -1)
            b.quad(X, (*p, -1.2), (*q, -1.2), (*q, F0), (*p, F0), face=(n_[0] - a[0], n_[1] - a[1], 0))
        if key in (None, 'LN') and L > 3.0:          # plain windows (rooms nobody can enter)
            n = max(1, int(L / 3.1))
            for k in range(n):
                u = L * (k + 0.5) / n
                door = abs(my + 0.36) < 0.1 and 30 < mx < 36
                for fl, (z0, z1) in enumerate(((1.35, 2.95), (4.75, 6.6))):
                    if door and fl == 0 or key == 'LN' and fl == 0 and a[0] - u < -30.0 and a[0] - u > -44.0:
                        continue
                    p = PF(u, -0.13)
                    d = PF(u + 1, -0.13)
                    with b.at((p[0], p[1], 0), math.degrees(math.atan2(d[1] - p[1], d[0] - p[0]))):
                        b.quad(XN, (-0.8, 0, z0), (0.8, 0, z0), (0.8, 0, z1), (-0.8, 0, z1), face=(0, -1, 0))
                        with b.c(CREAM):
                            b.box(X, (-0.9, -0.07, z0 - 0.1), (0.9, 0, z0), skip='Y')
                            b.box(X, (-0.9, -0.05, z1), (0.9, 0, z1 + 0.08), skip='Y')
                            for x in (-0.86, -0.27, 0.27, 0.86):
                                b.box(X, (x - 0.035, -0.04, z0), (x + 0.035, 0, z1), skip='YzZ')
    # computer centre entrance (covered path from the D-Spine junction ends here)
    with b.at((34.0, -0.36, 0)):
        with b.c('#7C5136'):
            b.box(XF, (-0.95, 0.1, F0), (0.95, 0.2, 2.75), skip='zy')
        with b.c(CREAM):
            for x in (-0.95, 0, 0.95):
                b.box(XF, (x - 0.05, 0.2, F0), (x + 0.05, 0.24, 2.75), skip='zy')
        with b.c('#B08A74'):
            for i in range(4):
                b.box(XS, (-1.5, 0, -1.0), (1.5, 1.5 - i * 0.33, -0.42 + i * 0.29), skip='zy')
        b.collider_ramp((0, 1.75, -0.66), (0, 0.45, F0), 3.0, 0.4, name='ccstep')
    b.sign('cc', (34.0, -0.36 + 0.2, 3.2), 90, 'COMPUTER CENTRE', 2.6, 0.42, bg='#1F634A', fg='#FFFFFF', border='#FFFFFF')
    # tiled gables (OSM building parts)
    for (x0, y0, x1, y1) in ((-48.8, -35.4, -21.4, -25.4), (-48.9, -10.2, -21.4, 0.6), (41.2, -33.1, 52.7, -24.9),
                             (5.7, -38.3, 30.2, -24.5), (41.2, -19.5, 47.5, -15.2), (41.2, -9.8, 52.7, -1.6), (5.6, -23.3, 39.5, -11.5),
                             (5.6, -10.3, 30.0, 3.7), (32.3, -34.3, 38.4, -25.6), (31.8, -9.5, 38.4, -1.6), (-21.7, 1.4, -12.4, 11.5)):
        dx, dy = x1 - x0, y1 - y0
        with b.c(WHITE):
            b.roof(XT, x0 + 0.3, y0 + 0.3, x1 - 0.3, y1 - 0.3, ROOF + 0.1, pitch=22, overhang=0.3, kind='gable', ridge='x' if dx >= dy else 'y', gable=X, soffit=X, collide=False)
    # solid volumes nobody enters
    for (x0, y0, x1, y1) in ((-49.3, -12.3, -43.1, 1.0), (-49.4, -35.6, -42.7, -22.6), (-42.7, -35.6, -21.3, -33.0), (-17.9, -32.8, 5.4, -17.15), (-17.9, -11.2, 5.4, -8.4), (-9.2, -17.15, 5.4, -11.2), (5.3, -32.8, 40.6, -0.6), (5.4, -0.6, 30.2, 4.0), (5.6, -38.5, 30.6, -32.8),
                             (40.6, -33.6, 53.0, -24.5), (40.6, -19.8, 48.0, -14.3), (40.6, -10.4, 53.0, -0.8), (32.1, -34.9, 40.7, -32.8)):
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, 3.9), ((x1 - x0) / 2, (y1 - y0) / 2, 4.6), name='mass')
    b.collider_box((-13.55, -14.17, (C0 + 8.5) / 2), (4.35, 2.98, (8.5 - C0) / 2), name='mass')     # above the washrooms
    return special


# the reading hall: modelled in its own frame, then turned a quarter so that it lies to the RIGHT of the passage
# (owner's photos, 1 Jan 2027): hall (x, y) -> building (y - 10.1, -x - 29.05). Its "south" wall with the portrait
# faces west, its "west" aisle is the north one with the lounge and the conference room behind it.
HALL_AT, HALL_ROT = (-10.1, -29.05, 0), -90
HMID = -17.25                       # middle of the nave = middle of the recess in the real outline
LATTICE = [(HMID + 1.08 * k, 0.36, z, z + 0.62, 1, 1) for k in range(-4, 5) for z in (0.85, 1.75, 2.62) if abs(k) > 1 or z > 2.6] + \
          [(HMID + 1.72 * k, 0.72, 4.7, 6.6, 3, 4) for k in range(-2, 3)]
LWIN = (-41.3, -39.9, -33.3, -31.9)  # lounge windows on the north wall


# ================================================================================================ inside: the strip
VOID = [(VR0, -5.6), (VR0, 5.6), (70.6, VT), (75.4, VT), (VR1, 5.7), (VR1, -5.7), (75.4, -VT), (70.6, -VT)]
PART = -7.0        # partition of the 24x7 room


def edge_pts(a, c):
    """Plan points along one side of the atrium void (arcs are split)."""
    if a[0] == c[0]:
        return [pol(a[0], t) for t in brk(a[1], c[1], 2.9)][::1 if a[1] < c[1] else -1]
    return [pol(*a), pol(*c)]


def strip_inside():
    inl_r = [(69.0, 69.28), (77.0, 77.28)]
    inl_t = [(7.15, 7.38), (-7.38, -7.15), (15.2, 15.42), (-15.42, -15.2)]
    er = [v for p in inl_r for v in p]
    et = [v for p in inl_t for v in p]

    def floor(t, r):
        if any(a < r < c for a, c in inl_r) or any(a < t < c for a, c in inl_t):
            return INLAY
        return slabtone()
    # ground floor (behind the door wall / ground wall)
    us = brk(-TW, 23.8, 0.72, et + [-6.3, 2.75])
    vs = brk(RG + 0.1, RB, 0.8, er + [RD])
    grid(FRONT, S, PQ, us, vs, F0, True, lambda t, r: None if (r < RD and -2.75 < t < 2.75) else floor(t, r))
    # ground floor ceiling = underside of the gallery
    def inv(t, r):
        return VR0 < r < VR1 and abs(t) < VT
    cu, cv = brk(-TW, 23.8, 1.9, [-VT, VT]), brk(RG, RB, 1.7, [VR0, VR1])
    grid(FRONT, P, PQ, cu, cv, C0, False, lambda t, r: None if inv(t, r) or (r < RD and abs(t) < 2.7) else WHITE)
    # first floor
    fu, fv = brk(-7.0, 23.8, 0.78, [-VT, VT, 7.15, 7.38, 15.2, 15.42]), brk(RU + 0.1, RB, 0.85, [VR0, VR1, 68.4, 68.62, 77.6, 77.82])
    il = [(68.4, 68.62), (77.6, 77.82)]
    f1 = lambda t, r: None if inv(t, r) else INLAY if any(a < r < c for a, c in il) or 7.15 < t < 7.38 or 15.2 < t < 15.42 else slabtone()
    grid(FRONT, S, PQ, fu, fv, F1, True, f1)
    grid(R247, S, PQ, brk(-TW, PART, 0.78), brk(RU + 0.1, RB, 0.85, [70.4, 70.62]), F1, True, lambda t, r: INLAY if 70.4 < r < 70.62 else slabtone())
    grid(FRONT, P, PQ, brk(PART, 23.8, 2.1), brk(RU, RB, 1.9), C1, False, lambda t, r: WHITE)
    grid(R247, P, PQ, brk(-TW, PART, 2.1), brk(RU, RB, 1.9), C1, False, lambda t, r: WHITE)
    # chamfered corners of the void
    global CORNERS
    CORNERS = []
    for r in (VR0, VR1):
        for s in (-1, 1):
            tri = [pol(r, s * VT), pol(r, s * (5.6 if r == VR0 else 5.7)), pol(70.6 if r == VR0 else 75.4, s * VT)]
            with b.into(FRONT):
                with b.c(slabtone()):
                    b.tri(S, *[(*p, F1) for p in tri], face=(0, 0, 1))
                with b.c(WHITE):
                    b.tri(P, *[(*p, C0) for p in tri], face=(0, 0, -1))
            CORNERS.append([tuple(b.stack[-1] @ Vector((*p, 0)))[:2] for p in tri])
    # slab colliders of the first floor
    for r0, r1, t0, t1 in ((RU, VR0, -TW, 23.9), (VR1, RB, -TW, 23.9), (VR0, VR1, -TW, -VT), (VR0, VR1, VT, 23.9)):
        sector_boxes(r0, r1, t0, t1, C0, F1, name='f1')
    # fascia of the void with the brown air-conditioning grille, and the railings
    n = len(VOID)
    for k in range(n):
        pts = edge_pts(VOID[k], VOID[(k + 1) % n])
        slat = k in (5, 6, 7)
        rail(FRONT, pts, F1, 'slat' if slat else 'open')
        cx, cy = pol(73, 0)
        for i in range(len(pts) - 1):
            p, q = pts[i], pts[i + 1]
            m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
            f = (cx - m[0], cy - m[1], 0)
            with b.into(FRONT):
                with b.c('#F0EBDF'):
                    b.quad(P, (*p, 3.2), (*q, 3.2), (*q, F1), (*p, F1), face=f)
                    b.quad(P, (*p, F1), (*q, F1), (*q, F1 + .02), (*p, F1 + .02), face=f)
                with b.c('#6E5647'):
                    b.quad(F, (*p, 3.06), (*q, 3.06), (*q, 3.2), (*p, 3.2), face=f)
                with b.c('#D8D2C4'):
                    b.quad(P, (*p, 3.06), (*q, 3.06), (*q, C0), (*p, C0), face=(-f[0], -f[1], 0))
            L = math.dist(p, q)
            b.collider_box((*m, 3.3), (L / 2, 0.04, 0.24), rot_z=math.degrees(math.atan2(q[1] - p[1], q[0] - p[0])), name='fascia')
    # columns: the red-orange mosaic one and the white round ones
    def col(r, t, z0, z1, rr=0.24, grp=FRONT, colour=WHITE):
        with b.into(grp), b.c(colour):
            b.cyl(P, pol(r, t), rr, z0, z1, 14, cap=False, collide=True, name='col')
    mosaic(*pol(75.9, 6.25), F0, C1)
    col(75.9, -6.25, F0, C1)
    for t in (-19.6, -13.4, 13.4, 19.6):
        for r in (69.6, 76.2):
            col(r, t, F0, C0)
            col(r, t, F1, C1, grp=R247 if t < PART else FRONT)
    for t in (-VT - 0.5, VT + 0.5):
        col(69.3, t, F0, C0); col(69.3, t, F1, C1, 0.2)
    # east end wall of both floors, west end wall of the ground floor
    wall(rad(23.75), brk(RG, RB, 2.4), F0, C0, (), 0.2, back=(FRONT, P, WALL), name='eend')
    wall(rad(23.75), brk(RU, RB, 2.4), F1, C1, (), 0.2, back=(FRONT, P, WALL), name='eend')
    wall(rad(-TW), brk(RG, RB, 2.4), F0, C0, (), 0.2, front=(FRONT, P, WALL), back=(R247, P, WALL), name='wend')
    # east window wall skin of the first floor end is solid. Back wall of the foyer: solid except the way to the stair
    op = (round(-3.62, 4), 3.42, F0, 3.2, False)
    op1 = (-3.62, 6.5, F1, 7.2, False)
    wall(arc(RB), brk(-3.72, 6.62, 1.7), F0, C1, [op, op1], 0.24, front=(FRONT, P, WALL), back=(LINK, P, WALL), reveal=(LINK, P, WHITE), zs=[C0, F1], name='foyer')
    # side cheeks of the entrance recess
    for s in (-1, 1):
        wall(rad(s * 6.75), [RG, RD], F0, C0, (), 0.2, front=(FRONT, P, WALL), back=(FRONT, P, WALL), name='cheek')
    lights_front()
    furnish_ground()
    furnish_first()
    room247()
    cloak()


def mosaic(x, y, z0, z1):
    """Broken-tile mosaic pillar: red, orange, yellow and black chips (vertex coloured)."""
    pal = ['#B8321F', '#D2502A', '#E0702E', '#A62A1C', '#E9A53A', '#C43E22', '#7C1F17', '#E8C24E', '#D95F2C', '#2A1D1A', '#B53A26']
    n, dz = 26, 0.115
    rows = int((z1 - z0) / dz)
    with b.into(FRONT):
        for j in range(rows):
            for i in range(n):
                a0, a1 = 2 * math.pi * (i + (j % 2) * 0.5) / n, 2 * math.pi * (i + 1 + (j % 2) * 0.5) / n
                r = 0.33
                za, zc = z0 + j * dz, z0 + (j + 1) * dz
                p, q = (x + r * math.cos(a0), y + r * math.sin(a0)), (x + r * math.cos(a1), y + r * math.sin(a1))
                f = (math.cos((a0 + a1) / 2), math.sin((a0 + a1) / 2), 0)
                m0 = R.uniform(0.15, 0.85)
                with b.c(R.choice(pal), 0.2):
                    b.tri(F, (*p, za), (*q, za), (p[0] + (q[0] - p[0]) * m0, p[1] + (q[1] - p[1]) * m0, zc), face=f)
                with b.c(R.choice(pal), 0.2):
                    k = (p[0] + (q[0] - p[0]) * m0, p[1] + (q[1] - p[1]) * m0, zc)
                    b.tri(F, (*p, za), k, (*p, zc), face=f)
                with b.c(R.choice(pal), 0.2):
                    b.tri(F, (*q, za), (*q, zc), k, face=f)
        with b.c('#5A1F18'):
            b.cyl(F, (x, y), 0.322, z0, z1, 14, cap=False)
    b.collider_cyl((x, y, (z0 + z1) / 2), 0.33, (z1 - z0) / 2, name='mosaic')
    with b.into(FRONT):
        plant(x - 0.42, y + 0.42, z0, 1.15)


def lights_front():
    for t in range(-21, 23, 3):
        for r in (66.6, 73.0):
            if abs(t) < 7.4:
                continue
            x, y = pol(r, t)
            lamp(FRONT, x, y, C0, 1.15, 0.28, t)
            lamp(R247 if t < PART else FRONT, *pol(r - 0.6, t), C1, 1.15, 0.5, t)
    for t in (-5, -2, 1, 4):
        lamp(FRONT, *pol(65.6, t + 0.5), C1, 1.15, 0.5, t)
        lamp(FRONT, *pol(73, t + 0.5), C1, 1.3, 0.6, t)
        lamp(FRONT, *pol(68.2, t + 0.5), C0, 0.3, 0.3, t)
        lamp(FRONT, *pol(78.2, t + 0.5), C0, 0.3, 0.3, t)
    with b.into(FRONT):
        for nme, r, t, z, pw in (('foyer', 73, 0, 5.6, 30), ('wingW', 71.5, -13, 3.0, 20), ('wingE', 71.5, 13, 3.0, 20), ('gal', 66, 3, 6.9, 18), ('east1', 71, 14, 6.9, 22)):
            b.light(nme, (*pol(r, t), z), color='#F2F4FF', power=pw, range=15, always=True)
    with b.into(R247):
        b.light('r247a', (*pol(71, -11), 6.9), color='#F2F4FF', power=22, range=15, always=True)
        b.light('r247b', (*pol(71, -18), 6.9), color='#F2F4FF', power=22, range=15, always=True)


def furnish_ground():
    with b.into(FRONT):
        # ---- issue counter: dark curved front, pale top band, round plain emblem; left of the doors from inside
        cx, cy = pol(70.4, -6.1)
        with b.at((cx, cy, F0), -6.1):
            pts = [(1.05, 1.95), (1.35, 1.2), (1.42, 0.2), (1.25, -0.75), (0.75, -1.45), (-0.05, -1.8), (-2.3, -1.85)]     # outer face, seen from the foyer
            for i in range(len(pts) - 1):
                p, q = pts[i], pts[i + 1]
                d = (q[0] - p[0], q[1] - p[1]); L = math.hypot(*d)
                nx, ny = -d[1] / L, d[0] / L
                if nx * 1 + ny * (-0.3) < 0 and i < 4 or (i >= 4 and ny > 0):
                    nx, ny = -nx, -ny
                pi_, qi = (p[0] - nx * 0.42, p[1] - ny * 0.42), (q[0] - nx * 0.42, q[1] - ny * 0.42)
                with b.c('#24262C'):
                    b.quad(F, (*p, 0), (*q, 0), (*q, 0.72), (*p, 0.72), face=(nx, ny, 0))
                    b.quad(F, (*pi_, 0), (*qi, 0), (*qi, 1.0), (*pi_, 1.0), face=(-nx, -ny, 0))
                with b.c(TABLE):
                    b.quad(W, (*p, 0.72), (*q, 0.72), (*q, 1.05), (*p, 1.05), face=(nx, ny, 0))
                    b.quad(W, (*p, 1.05), (*q, 1.05), (*qi, 1.05), (*pi_, 1.05), face=(0, 0, 1))
                m = ((p[0] + q[0] + pi_[0] + qi[0]) / 4, (p[1] + q[1] + pi_[1] + qi[1]) / 4, 0.52)
                b.collider_box(m, (L / 2 + 0.05, 0.21, 0.52), rot_z=math.degrees(math.atan2(d[1], d[0])), name='counter')
            decal('emblem', (1.425, 0.35, 0.37), 4, 0.58, 0.58, 'emblem')
            decal('counter', (1.4, -0.32, 0.9), -10, 1.0, 0.2, 'sign', 'ISSUE  /  RETURN', fg='#4A3A28', bg='#D9C79C')
            with b.c('#15171A'):
                for (x, y, r) in ((0.62, 0.7, 80), (0.45, -0.7, 50)):
                    with b.at((x, y, 1.05), r):
                        b.box(F, (-0.24, -0.02, 0.1), (0.24, 0.02, 0.42)); b.box(F, (-0.1, -0.08, 0), (0.1, 0.08, 0.015)); b.box(F, (-0.02, -0.02, 0), (0.02, 0.02, 0.1))
            for (x, y) in ((0.95, 1.3), (0.6, -1.35)):
                h = 0
                for i in range(5):
                    with b.at((x, y, 1.05 + h), R.uniform(-10, 10)), b.c(R.choice(SPINES)):
                        b.box(F, (-0.11, -0.15, 0), (0.11, 0.15, 0.04), skip='z')
                    h += 0.04
            b.npc('librarian', (0.1, 0.35, 0), look=0, role='librarian', pose='counter', line='Shh! Library hai, canteen nahi.')
            chair(-0.55, -0.6, -60)
            b.npc('librarian2', (-0.55, -0.6, 0), look=-10, role='staff', pose='sit', line='ID card dikhao, phir book milegi.')
            rack(-1.9, 1.75, 0, 0, 1.9, double=False, collide=True)
            b.marker('info', 'rules', (1.55, 1.75, 1.3), 0, title='Library ke niyam',
                     text='Mon-Fri 9 am - 12 midnight | Sat 9 am - 8 pm | Sun aur holidays 10 am - 8 pm | Exam time (ek hafta pehle se) 9 am - 2 am | First floor reading hall: 24 x 7 | Bag cloak room mein rakho | Khana aur phone mana hai | Books staff wapas shelf mein rakhega | Late fine: Rs 5 per din per book')
        # rules board on the wall beside the doors
        with at_pol(RD + 0.13, -3.0):
            decal('rules', (0, -0.03, F0 + 1.65), -90 - 3.0 + 3.0, 1.0, 1.25, 'rules')
            with b.c('#5A3A28'):
                b.box(W, (-0.55, -0.025, F0 + 0.98), (0.55, 0.0, F0 + 2.32), skip='Y')
        with at_pol(RD + 0.13, -4.3), b.c('#D5D3CB'):
            b.box(F, (-0.2, -0.1, F0 + 1.3), (0.2, 0, F0 + 1.75), skip='Y')
        # dark wooden stand by the doors, desk of the guard, painting, standing fan
        with at_pol(69.5, 1.05), b.c('#4F2F24'):
            b.box(W, (-0.05, -0.55, F0), (0.05, 0.55, F0 + 1.12), skip='z')
            b.box(W, (-0.22, -0.55, F0 + 1.12), (0.12, 0.55, F0 + 1.17))
            b.collider_box((0, 0, F0 + 0.56), (0.1, 0.55, 0.56), name='stand')
        with at_pol(69.6, 3.9):
            with b.c(TABLE):
                b.box(W, (-0.36, -0.85, F0 + 0.71), (0.36, 0.85, F0 + 0.75))
            with b.c('#B8BABD'):
                for y in (-0.6, 0.6):
                    b.box(F, (-0.04, y - 0.03, F0), (0.04, y + 0.03, F0 + 0.71), skip='zZ'); b.box(F, (-0.32, y - 0.03, F0), (0.32, y + 0.03, F0 + 0.03), skip='z')
            with b.c('#17191C'):
                b.box(F, (-0.16, -0.5, F0 + 0.84), (-0.12, 0.02, F0 + 1.17)); b.box(F, (-0.22, -0.32, F0 + 0.75), (-0.06, -0.16, F0 + 0.765)); b.box(F, (-0.15, -0.26, F0 + 0.75), (-0.12, -0.22, F0 + 0.86))
            b.collider_box((0, 0, F0 + 0.37), (0.36, 0.85, 0.37), name='desk')
            chair(0.72, -0.05, 90)
            b.npc('guard', (0.72, -0.05, F0), look=180, role='guard', pose='sit', line='Bag bahar cloak room mein. Bottle bhi.')
        with at_pol(RD + 0.13, 4.75):
            decal('ocean', (0, -0.03, F0 + 1.45), -90, 2.6, 2.35, 'ocean')
            standfan(-0.1 + 1.75, -0.75, F0, 160)
        with at_pol(RD + 0.3, -3.65), b.c('#A9ABAC'):     # steel stool rack left of the doors
            for z in (0.18, 0.62):
                b.box(F, (-0.35, -0.16, F0 + z), (0.35, 0.16, F0 + z + 0.03))
            for sx in (-0.33, 0.33):
                for sy in (-0.14, 0.14):
                    b.box(F, (sx - 0.015, sy - 0.015, F0), (sx + 0.015, sy + 0.015, F0 + 0.64), skip='zZ')
        # ---- round wooden book display in the middle of the foyer
        display(*pol(75.6, -1.6), F0)
        # ---- section signs on the fascia, clock between them (as in the panorama)
        with at_pol(75.0, 0):
            pass
        px, py = pol(73.0, VT)
        lk = VT + 180
        x0, y0 = pol(73.0, VT - 0.06)
        decal('sec1', (x0, y0, 3.62), lk, 0.85, 0.42, 'section', 'MECHANICAL ENGG|ELECTRICAL ENGG|ELECTRONIC ENGG')
        decal('sec2', (x0, y0, 5.55), lk, 0.85, 0.5, 'section', 'MANAGEMENT|CHEMICAL ENGG|LITERATURE|FICTION')
        decal('clock', (x0, y0, 4.9), lk, 0.44, 0.44, 'clock')
        with b.at((x0, y0, 0), VT):
            with b.c(WOODB):         # the hanging bracket that carries clock and upper sign
                b.box(W, (-0.0, -0.035, 4.45), (0.05, 0.035, 5.85))
        hx, hy = pol(RB - 0.14, -0.1)
        decal('sec3', (hx, hy, 3.2 + 0.2), 90, 1.1, 0.4, 'section', 'COMPUTER SCIENCE   PHYSICS|READING HALL   LOUNGE')
        # hanging signs in the stacks
        for i, (t, txt) in enumerate(((-11.0, 'MATHEMATICS|PHYSICS|CHEMISTRY'), (-17.6, 'COMPUTER SCIENCE|CIVIL ENGG|BIOLOGY'))):
            x, y = pol(70.9, t)
            decal(f'hang{i}', (x, y, 2.98), 90 + t, 1.0, 0.4, 'section', txt, double=1)
            with b.c('#8E8E8A'):
                for s in (-0.4, 0.4):
                    q = pol(70.9, t, s)
                    b.tube(F, (*q, 3.17), (*q, C0), 0.006, 4)
        # ---- art and posters on the back wall
        ax, ay = pol(RB - 0.14, 4.95)
        decal('jaali', (ax, ay, F0 + 1.5), 90 + 4.95, 1.25, 1.75, 'inkart')
        qx, qy = pol(RB - 0.14, -4.9)
        decal('posters', (qx, qy, F0 + 1.35), 90 - 4.9, 1.9, 1.4, 'posters')
        decal('exit', (*pol(RD + 0.15, 0), 3.2), -90, 0.62, 0.17, 'sign', 'EXIT', fg='#FFFFFF', bg='#1E7A5C')
    # ---- west wing: book stacks behind the counter, tables along the windows
    with b.into(FRONT):
        for i in range(8):
            t = -9.6 - i * 1.5
            x, y = pol(73.9 if i > 0 else 74.5, t)
            rack(x, y, F0, t + 90, 4.4 if i > 0 else 3.2)
        for i, t in enumerate((-10.2, -13.0, -16.0, -19.0)):
            x, y = pol(66.55, t)
            table(x, y, F0, t + 90, 2.3, 1.05, 0.0, (2, 2, 0, 0), seats=(1,), name=f'gw{i}')
            desk_things(x, y, F0); desk_things(*pol(67.0, t), F0)
        # ---- east wing: green and orange shelves around the tub chairs, tables, more stacks
        for (r, t, L, turn, cl) in ((72.2, 14.9, 3.4, 90, '#7FB33A'), (74.4, 13.1, 2.6, 0, '#C9632C')):
            x, y = pol(r, t)
            rack(x, y, F0, t + turn, L, double=True, frame='#D9C49A' if turn == 0 else cl, steel=cl, levels=5, fill=0.92, h=1.7)
        for (r, t, turn, colr) in ((70.6, 10.6, 60, '#7DB52B'), (72.6, 9.9, 120, '#7DB52B'), (71.2, 12.9, -80, '#D8511F'), (73.0, 12.0, -120, '#8E2F22')):
            x, y = pol(r, t)
            tub(x, y, F0, t + turn - 90, colr)
        for i, t in enumerate((9.4, 12.2, 15.4, 18.4, 21.2)):
            x, y = pol(66.55, t)
            table(x, y, F0, t + 90, 2.3, 1.05, 0, (2, 2, 0, 0), seats=(0,), name=f'ge{i}')
            desk_things(x, y, F0)
        window_desks()
        for i in range(4):
            t = 17.0 + i * 1.6
            x, y = pol(73.7, t)
            rack(x, y, F0, t + 90, 4.6)
        b.npc('searcher', (*pol(74.0, -12.0), F0), look=-12 + 180, role='student', pose='stand', line='GATE wali book kisne chhupa di yaar...')
        b.npc('laptop1', (*pol(67.1, -12.2), F0), look=-12.2 + 180, role='student', pose='sit', line='Lib mein aake bhi reels... bas paanch minute.')
        b.marker('sound', 'pages1', (*pol(67, -14), 1.3), 0, kind='pages', radius=7)
        b.marker('sound', 'ac1', (*pol(72, 0), 3.2), 0, kind='ac', radius=16)
        b.marker('sound', 'pages2', (*pol(67, 15), 1.3), 0, kind='pages', radius=7)
        with at_pol(71.8, 0):
            b.zone('foyer', (-9.2, -7.5, F0 - 0.1), (9.2, 4.3, C1), cam=3.6, label='Library', place='library', quiet=True)
        for s, nm in ((-1, 'west'), (1, 'east')):
            for j, tm in enumerate((11.2, 19.2)):
                with at_pol(71.8, s * tm):
                    b.zone(f'{nm}{j}', (-5.4, -7.6, F0 - 0.1), (5.4, 7.6, C0), cam=3.3, place='library', quiet=True)


def display(x, y, z):
    """Tiered round display: barrel in striped walnut, two steel tiers of new arrivals."""
    n = 20
    with b.at((x, y, z)):
        for j in range(7):
            z0, z1 = 0.05 + j * 0.1, 0.05 + (j + 1) * 0.1
            r = lambda q: 0.46 + 0.17 * math.sin(math.pi * 0.62 * (q - 0.05) / 0.7)
            with b.c(['#8A5A3C', '#6E4228', '#A06A45'][j % 3], 0.05):
                for i in range(n):
                    a, c = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
                    b.quad(W, (r(z0) * math.cos(a), r(z0) * math.sin(a), z0), (r(z0) * math.cos(c), r(z0) * math.sin(c), z0),
                           (r(z1) * math.cos(c), r(z1) * math.sin(c), z1), (r(z1) * math.cos(a), r(z1) * math.sin(a), z1), face=(math.cos((a + c) / 2), math.sin((a + c) / 2), 0))
        with b.c('#3A2A22'):
            b.cyl(F, (0, 0), 0.6, 0.73, 0.76, n)
        with b.c('#C2C4C6'):
            b.cyl(F, (0, 0), 0.045, 0.76, 1.95, 10, cap=False)
        for (zt, r, m) in ((1.18, 0.42, 7), (1.62, 0.33, 6)):
            with b.c('#7A4A30'):
                b.cyl(W, (0, 0), r + 0.03, zt, zt + 0.035, n)
        for (zt, r, m, s) in ((0.77, 0.4, 9, 0.3), (1.22, 0.27, 7, 0.27), (1.66, 0.17, 5, 0.24)):
            for i in range(m):
                a = 2 * math.pi * i / m
                with b.at((0, 0, zt), math.degrees(a)), b.c(R.choice(['#1F8A80', '#D4402A', '#E8C23A', '#2C5FA0', '#F0EEE6', '#C9481F', '#5A2D7A', '#222428']), 0.05):
                    # local +X outwards; the book leans back on the pole
                    w = s * 0.36
                    p = [(r + 0.08, -w, 0), (r + 0.08, w, 0), (r - 0.06, w, s), (r - 0.06, -w, s)]
                    b.poly(F, p, face=(1, 0, 0.4)); b.poly(F, p, face=(-1, 0, -0.4))
                    with b.c('#F2EFE6'):
                        q = [(r + 0.083 - 0.14 * k, yy, s * k + 0.002) for k, yy in ((0.62, -w * 0.8), (0.62, w * 0.8), (0.8, w * 0.8), (0.8, -w * 0.8))]
                        b.poly(F, q, face=(1, 0, 0.4))
        b.collider_cyl((0, 0, 0.9), 0.58, 0.9, name='display')


def window_desks():
    """Tables and chairs along the back windows, the stacks in the middle (owner, 1 Jan 2027). Everybody brought a laptop
    and its charger, so there is a socket by every table and the seats beside it go first."""
    people = {(-8.85, 0): ('m', 'Socket wali seat mil gayi. Aaj yahin se nahi uthna.'), (-13.35, 1): ('f', 'Yaar, charger hai kya? Laptop do percent pe hai.'),
              (-17.85, 0): ('m', 'Extension board leke aaya hoon. Paanch log isi pe hain.'), (12.8, 1): ('f', 'Charger mat nikaalna, mera code chal raha hai.'),
              (17.3, 0): ('m', 'Laptop, charger, bottle. Lib ka poora saamaan ready hai.')}
    for i, t in enumerate((-20.1, -17.85, -15.6, -13.35, -11.1, -8.85, 10.55, 12.8, 15.05, 17.3, 19.55)):
        x, y = pol(78.6, t)
        taken = [k for k in (0, 1) if (t, k) in people]
        table(x, y, F0, t, 1.9, 0.85, 0, (0, 2, 0, 0), seats=tuple(k for k in (0, 1) if k not in taken)[:1], name=f'win{i}')
        with at_pol(78.6, t):                       # local -Y = the window wall, 0.47 m away
            wy = -0.47
            with b.c('#F4F4F0'):
                b.box(F, (-0.13, wy, F0 + 0.8), (0.13, wy + 0.016, F0 + 0.9), skip='y')
            with b.c('#26282C'):
                for sx in (-0.07, 0.03):
                    b.box(F, (sx - 0.02, wy + 0.016, F0 + 0.83), (sx + 0.02, wy + 0.019, F0 + 0.87), skip='y')
            with b.c('#C4281C'):
                b.box(F, (0.085, wy + 0.016, F0 + 0.84), (0.105, wy + 0.02, F0 + 0.865), skip='y')
            z = F0 + 0.752
            for k, lx in ((0, -0.42), (1, 0.42)):
                if k not in taken and (i + k) % 3 == 0:
                    continue
                with b.at((lx, 0.08, z), 180 + (-6 if k else 6)):
                    with b.c('#8D9298' if (i + k) % 2 else '#2B2D31'):
                        b.box(F, (-0.17, -0.12, 0), (0.17, 0.12, 0.018), skip='z')
                        b.quad(F, (-0.17, 0.12, 0.018), (0.17, 0.12, 0.018), (0.17, 0.19, 0.24), (-0.17, 0.19, 0.24), face=(0, 1, -0.3))
                        b.quad(F, (-0.17, 0.118, 0.018), (0.17, 0.118, 0.018), (0.17, 0.188, 0.24), (-0.17, 0.188, 0.24), face=(0, -1, 0.3))
                    with b.c('#DCE8F4'):
                        b.quad(F, (-0.155, 0.12, 0.03), (0.155, 0.12, 0.03), (0.155, 0.183, 0.228), (-0.155, 0.183, 0.228), face=(0, -1, 0.3))
                s = 1 if lx > 0 else -1
                px = -0.07 if k == 0 else 0.03
                with b.c('#17181A'):                # plug, charger brick, wire
                    b.box(F, (px - 0.02, wy + 0.019, F0 + 0.832), (px + 0.02, wy + 0.06, F0 + 0.868), skip='y')
                    b.box(F, (s * 0.14 - 0.05, -0.27, z), (s * 0.14 + 0.05, -0.21, z + 0.03), skip='z')
                    b.tube(F, (px, wy + 0.055, F0 + 0.85), (s * 0.14, -0.27, z + 0.012), 0.005, 4)
                    b.tube(F, (s * 0.19, -0.24, z + 0.008), (lx - s * 0.16, 0.02, z + 0.008), 0.005, 4)
            for k in taken:
                sex, line_ = people[(t, k)]
                b.npc(f'win{i}', ((-0.317, 0.317)[k], 0.705, F0), look=-90, role='student', pose='sit', sex=sex, line=line_)
    b.npc('nosocket', (*pol(77.0, -14.6), F0), look=180 - 14.6, role='student', pose='stand', sex='m', line='Saare socket bhar gaye. Ab kahan baithein?')


def furnish_first():
    with b.into(FRONT):
        # light wooden chairs along the front gallery rail, study tables behind the big windows
        for i in range(7):
            t = -4.8 + i * 1.6
            x, y = pol(68.1, t)
            with b.at((0, 0, F1)):
                chair(x, y, t + 180, '#C28A4E', wood=True)
            b.collider_box((x, y, F1 + 0.43), (0.18, 0.18, 0.43), rot_z=t, name='chair')
        for i, t in enumerate((-4.4, -1.4, 1.6, 4.6)):
            x, y = pol(64.4, t)
            table(x, y, F1, t + 90, 2.2, 1.0, 0, (2, 2, 0, 0), seats=(0, 3), name=f'fg{i}')
            desk_things(x, y, F1)
        k = 0
        for t in (9.6, 12.4, 15.6, 18.4):
            for r in (65.0, 73.0, 76.9):
                x, y = pol(r, t)
                table(x, y, F1, t + 90, 2.1, 1.0, 0, (2, 2, 0, 0), seats=(1,) if r < 70 or t < 13 else (), name=f'fe{k}')
                if R.random() < 0.7:
                    desk_things(x, y, F1)
                k += 1
        for i in range(2):
            x, y = pol(66.6 + i * 9.0, 21.9)
            rack(x, y, F1, 21.9 + 90, 5.4)
        x, y = pol(71.4, 23.35)
        rack(x, y, F1, 23.35 + 90, 13.0, double=False)
        b.npc('laptop2', (*pol(65.0, 10.0), F1), look=90, role='student', pose='stand', line='Yahan se lawn dekho, padhai ho jayegi.')
        b.marker('sound', 'pages3', (*pol(66, 12), F1 + 1), 0, kind='pages', radius=8)
        with at_pol(66, 0):
            b.zone('gallery', (-8.0, -3.0, F1 - 0.2), (8.0, 4.2, C1), cam=3.4, label='First floor gallery', place='library', quiet=True)
        for j, tm in enumerate((11.4, 19.4)):
            with at_pol(71, tm):
                b.zone(f'first{j}', (-5.4, -8.2, F1 - 0.2), (5.4, 8.7, C1), cam=3.4, place='library', quiet=True)


def room247():
    """The reading hall that never closes: first floor, west wing, with its own stair at the west end."""
    grp = R247
    # partition to the gallery: maroon slats below, glass above, white frames; a glass door near the front
    dr = (65.0, 66.05)
    us = brk(RU + 0.1, RB - 0.1, 1.4, [dr[0], dr[1]])
    us = [u for u in us if not (dr[0] < u < dr[1])]
    for i in range(len(us) - 1):
        a, c = us[i], us[i + 1]
        isdoor = abs(a - dr[0]) < 1e-3
        x0, y0 = pol(a, PART); x1, y1 = pol(c, PART)
        an = math.degrees(math.atan2(y1 - y0, x1 - x0))
        with b.into(grp), b.at((x0, y0, F1), an):
            L = c - a
            with b.c('#EDE9DF'):
                b.box(F, (-0.035, -0.035, 0), (0.035, 0.035, C1 - F1), skip='zZ')
                b.box(F, (0, -0.03, 2.55), (L, 0.03, 2.62), skip='xX')
                b.quad(P, (0, -0.02, 2.62), (L, -0.02, 2.62), (L, -0.02, C1 - F1), (0, -0.02, C1 - F1), face=(0, -1, 0))
                b.quad(P, (0, 0.02, 2.62), (L, 0.02, 2.62), (L, 0.02, C1 - F1), (0, 0.02, C1 - F1), face=(0, 1, 0))
            if not isdoor:
                for j in range(6):
                    z0 = 0.08 + j * 0.15
                    with b.c(MAROON, 0.13):
                        b.box(F, (0.035, -0.016, z0), (L - 0.035, 0.016, z0 + 0.125), skip='xX')
                with b.c('#EDE9DF'):
                    b.box(F, (0, -0.03, 0.98), (L, 0.03, 1.05), skip='xX')
                b.quad(G, (0.03, 0, 1.05), (L - 0.03, 0, 1.05), (L - 0.03, 0, 2.55), (0.03, 0, 2.55))
                b.collider_box((L / 2, 0, 1.85), (L / 2, 0.04, 1.85), name='part')
            else:
                b.collider_box((L / 2, 0, 3.15), (L / 2, 0.04, 0.55), name='part')
    x, y = pol(dr[0] + 0.03, PART)
    a = math.degrees(math.atan2(pol(70, PART)[1] - pol(66, PART)[1], pol(70, PART)[0] - pol(66, PART)[0]))
    gdoor('r247', x, y, F1, dr[1] - dr[0] - 0.06, a)
    decal('d247', (*pol(66.9, PART, 0.06), F1 + 1.95), PART, 1.1, 0.42, 'sign', '24 x 7 READING HALL', fg='#FFFFFF', bg='#1E7A5C')
    decal('d247b', (*pol(75, -TW, -0.12), F1 + 2.45), -TW + 180, 1.2, 0.42, 'sign', '24 x 7 READING HALL', fg='#FFFFFF', bg='#1E7A5C')
    # wall between the room and the stair lobby
    hole = (74.6, 75.7, F1, F1 + 2.2, False)
    wall(rad(-TW), brk(RU, RB, 2.4), F1, C1, [hole], 0.2, front=(grp, P, WALL), back=(grp, P, WALL), name='lob')
    x, y = pol(74.63, -TW)
    gdoor('r247w', x, y, F1, 1.04, a + (-TW - PART))
    with b.into(grp):
        k = 0
        for t in (-9.6, -12.4, -15.4, -18.2):
            for r in (65.0, 68.4, 73.6):
                if t < -17 and r > 70:
                    continue
                x, y = pol(r, t)
                table(x, y, F1, t + 90, 2.1, 1.1, 0, (2, 2, 0, 0), panel=False, seats=(0, 3) if r < 70 else (2,), name=f'n{k}')
                desk_things(x, y, F1); desk_things(*pol(r + 0.5, t), F1)
                k += 1
        # wall of shelves at the back and the west end (as in the low reading room of the video)
        for i in range(5):
            t = -8.7 - i * 2.35
            x, y = pol(RB - 0.5, t)
            rack(x, y, F1, t, 3.0, double=False)
        x, y = pol(68.4, -TW + 0.32)
        rack(x, y, F1, -TW + 0.3 - 90, 9.0, double=False)
        b.npc('sleeper', (*pol(65.6, -10.55), F1), look=180 - 10, role='student', pose='sleep', line='Zzz... bas do minute... kal compre hai...', prop='book')
        b.npc('night1', (*pol(68.0, -14.6), F1), look=170 - 14, role='student', pose='sit', line='Raat ke teen baje yeh hall hi ghar hai.')
        b.marker('sound', 'fan247', (*pol(70, -14), F1 + 2.4), 0, kind='ac', radius=12)
        b.marker('sound', 'pages247', (*pol(68, -15), F1 + 1), 0, kind='pages', radius=8)
        for j, tm in enumerate((-10.9, -18.6)):
            with at_pol(70.8, tm):
                b.zone(f'r247{j}', (-4.95, -8.4, F1 - 0.2), (4.95, 8.5, C1), cam=3.4, label='24x7 reading hall' if j == 0 else '24x7 reading hall ', place='library', quiet=True)
    # ---- stair lobby at the west end
    tb = -TE + 0.1
    with b.into(grp):
        sw = 1.7
        top_r = 66.4 + 20 * 0.28          # 72.0
        r0 = 66.4
        ts = deg(0.97, 69)                # stair centre line offset from the end wall
        tc = -TE + deg(0.12 + sw / 2, 69.2)
        # floors
        grid(grp, S, PQ, brk(-TE + 0.1, -TW, 0.85), brk(RG + 0.1, RB, 0.95), F0, True, lambda t, r: slabtone())
        ti = -TE + deg(0.15 + sw, 69)
        grid(grp, S, PQ, brk(-TE + 0.1, -TW, 0.85, [ti]), brk(RG, RB, 0.95, [r0 - 0.3, top_r]), F1, True, lambda t, r: None if t < ti and r0 - 0.3 < r < top_r else slabtone())
        grid(grp, P, PQ, brk(-TE + 0.1, -TW, 1.2, [ti]), brk(RG, RB, 1.4, [r0 - 0.3, top_r]), C0, False, lambda t, r: None if t < ti and r0 - 0.3 < r < top_r else WHITE)
        grid(grp, P, PQ, brk(-TE + 0.1, -TW, 1.4), brk(RG, RB, 2.0), C1, False, lambda t, r: WHITE)
        with b.c('#8E9186'):
            x, y = pol(r0, tc)
            b.stairs(S, (x, y, F0), tc - 90, sw, F1 - F0, 20, 0.28, name='st247')
        for (ra, rb_, t0, t1) in ((RG, r0 - 0.3, -TE, -TW), (top_r, RB, -TE, -TW), (r0 - 0.3, top_r, ti, -TW)):
            sector_boxes(ra, rb_, t0, t1, C0, F1, name='lobf')
        # white faces of the stair opening
        with b.c(WHITE):
            p, q = pol(r0 - 0.3, ti), pol(top_r, ti)
            b.quad(P, (*p, C0), (*q, C0), (*q, F1), (*p, F1), face=(-1, 0, 0))
        rail(grp, [pol(r0 - 0.3, -TE + 0.2), pol(r0 - 0.3, ti), pol(top_r, ti)], F1)
        for z0, z1 in ((F0, C0), (F1, C1)):
            hh = [(66.9 + i * 2.6, 68.3 + i * 2.6, a_, c_, True) for i in range(5) for a_, c_ in ((1.35, 3.0), (4.75, 6.75)) if z0 < a_ < z1]
            wall(rad(-TE), brk(RG, RB, 2.4), z0, z1, hh, 0.24, front=(grp, P, WALL), reveal=(grp, P, WALL), collide=False)
            wall(arc(RB), brk(-TE, -TW, 1.8), z0, z1, [(-25.1, -24.1, a_, c_, True) for a_, c_ in ((1.35, 3.0), (4.75, 6.75)) if z0 < a_ < z1], 0.24, front=(grp, P, WALL), reveal=(grp, P, WALL), collide=False)
            hd = [(-25.2, -24.1, F0, 2.65, False)] if z0 < 1 else []
            wall(arc(RG), brk(-TE, -TW, 1.8), z0, z1, hd, 0.23, back=(grp, P, WALL), collide=False)
        lamp(grp, *pol(70.5, -23.6), C0, 1.1, 0.28, 60); lamp(grp, *pol(74, -24.2), C1, 1.1, 0.4, -24)
        b.light('lobby', (*pol(74.6, -24.2), 6.6), color='#F2F4FF', power=14, range=10, always=True)
        with at_pol(75.0, -24.4):
            b.zone('lobby', (-2.2, -4.4, F1 - 0.2), (2.2, 3.5, C1), cam=2.8, label='24x7 hall ki seedhi', place='library')
        with at_pol(71.0, -24.4):
            b.zone('lobby0', (-2.2, -8.0, F0 - 0.1), (2.2, 6.4, C0), cam=2.6, place='library')
    x, y = pol(RG, -25.2)
    with b.obj('DOOR_night', (x, y, F0), -24.65, label='24x7 hall'):
        w = 2 * 0.0096 * RG
        with b.c('#7C5136'):
            b.box(XF, (0.02, -0.025, 0), (w - 0.02, 0.025, 2.18))
        with b.c('#D8D5CC'):
            for sy in (-0.045, 0.045):
                b.box(XF, (w - 0.12, sy - 0.012, 0.9), (w - 0.09, sy + 0.012, 1.2))
    b.sign('n247', (*pol(RG - 0.14, -24.65), 2.95), 90 - 24.65, '24 x 7|READING HALL', 1.05, 0.42, bg='#1E7A5C', fg='#FFFFFF', border='#FFFFFF')


def gdoor(name, x, y, z, w, along, **kw):
    with b.obj(f'DOOR_{name}', (x, y, z), along, **kw):
        h, f = 2.12, 0.07
        with b.c('#EDE9DF'):
            b.box(F, (0, -0.022, 0), (w, 0.022, 0.12)); b.box(F, (0, -0.022, h - f), (w, 0.022, h))
            b.box(F, (0, -0.022, 0.12), (f, 0.022, h - f), skip='zZ'); b.box(F, (w - f, -0.022, 0.12), (w, 0.022, h - f), skip='zZ')
            b.box(F, (f, -0.02, 1.0), (w - f, 0.02, 1.06), skip='xX')
        b.quad(G, (f, 0, 0.12), (w - f, 0, 0.12), (w - f, 0, h - f), (f, 0, h - f))


def cloak():
    """Bag counter outside the doors: pigeonhole rack, bags on hooks and on the floor, the glass room with a rail."""
    t0, t1 = -6.3, -2.75
    with b.into(FRONT):
        # glazed front of the little room
        for i in range(3):
            a, c = t0 + (t1 - t0) * i / 3, t0 + (t1 - t0) * (i + 1) / 3
            pane(arc(RG), a, c, F0, 2.7, 1, 1, FRONT, CREAM, glass=XG, mat=F, fw=0.09)
        wall(arc(RG), [t0, (t0 + t1) / 2, t1], F0, C0, [(t0, t1, F0, 2.7, True)], 0.2, front=(None, X, WALL), back=(FRONT, P, WALL), name='cloak')
        wall(rad(t0), [RG, RD], F0, C0, (), 0.2, front=(FRONT, P, WALL), back=(FRONT, P, WALL), name='cloak')
        lamp(FRONT, *pol(66, -4.6), C0, 1.1, 0.3, -4.6)
        cols = ['#1F2126', '#26282E', '#2B4A86', '#1E2024', '#C8285E', '#5B6B78', '#2C6E9E', '#7A2B26', '#33363C', '#3C5A3C', '#111215', '#8A8F96']

        def bag(x, y, z, rot, s=1.0):
            with b.at((x, y, z), rot), b.c(R.choice(cols), 0.1):
                b.box(F, (-0.16 * s, -0.1 * s, 0), (0.16 * s, 0.1 * s, 0.36 * s))
                b.box(F, (-0.13 * s, -0.09 * s, 0.36 * s), (0.13 * s, 0.09 * s, 0.44 * s), skip='z')
                b.box(F, (-0.12 * s, -0.15 * s, 0.05 * s), (0.12 * s, -0.1 * s, 0.24 * s), skip='Y')
        with at_pol(65.9, -4.6):
            for y, z in ((-1.05, 1.62), (-0.2, 1.62)):
                with b.c('#B9BCBF'):
                    b.tube(F, (-1.75, y, F0 + z + 0.5), (1.45, y, F0 + z + 0.5), 0.016, 6)
                for i in range(9):
                    if R.random() < 0.85:
                        bag(-1.6 + i * 0.36, y, F0 + z - 0.02 - R.uniform(0, 0.1), 90 + R.uniform(-15, 15), 1.05)
            for x in (-1.75, 1.45):
                for y in (-1.05, -0.2):
                    with b.c('#B9BCBF'):
                        b.box(F, (x - 0.02, y - 0.02, F0), (x + 0.02, y + 0.02, F0 + 2.14), skip='z')
            with b.c('#D8C49A'):
                b.box(W, (-1.75, -1.3, F0 + 0.42), (1.45, -0.7, F0 + 0.46))
            for i in range(6):
                bag(-1.5 + i * 0.52, -1.0, F0 + 0.46, R.uniform(-20, 20), 1.0)
            b.collider_box((-0.15, -1.0, F0 + 1.0), (1.65, 0.3, 1.0), name='bags')
        # pigeonhole rack on the porch side
        x, y = pol(66.55, -PO_)
        with b.at((x, y, F0), -PO_):
            with b.c('#D8B98A', 0.03):
                for j in range(6):
                    b.box(W, (0.1, -0.68, 0.08 + j * 0.37), (0.5, 0.68, 0.11 + j * 0.37))
                for k in range(5):
                    yy = -0.68 + k * 0.34
                    b.box(W, (0.1, yy - 0.012, 0), (0.5, yy + 0.012, 1.95), skip='z')
                b.box(W, (0.1, -0.68, 0), (0.115, 0.68, 1.95), skip='zZ')
            for j in range(5):
                for k in range(4):
                    if R.random() < 0.72:
                        bag(0.31, -0.51 + k * 0.34, 0.115 + j * 0.37, 90 + R.uniform(-8, 8), 0.72)
            for i in range(5):
                bag(0.72 + R.uniform(-0.06, 0.1), -0.55 + i * 0.27, 0, R.uniform(40, 120), 0.95)
            b.collider_box((0.42, 0, 1.0), (0.42, 0.7, 1.0), name='pigeon')
        decal('cloak', (*pol(RG - 0.12, -4.52), 2.98), 90 - 4.52, 1.5, 0.36, 'sign', 'CLOAK ROOM', fg='#FFFFFF', bg='#1E7A5C')
        decal('nobag', (*pol(66.55, -PO_, 0.13), 2.72), 0 - PO_, 1.15, 0.36, 'sign', 'BAGS, FOOD, BOTTLES|NOT ALLOWED INSIDE', fg='#1E1E20', bg='#F1EDE2')
    b.npc('bagman', (*pol(65.4, -2.0), F0), look=90, role='student', pose='stand', line='Bag yahin rakh do, andar allowed nahi hai.')


PO_ = 2.75


# ================================================================================================ the link
LX0, LX1, LY0 = -24.22, -9.72, 1.18
SX0, SX1, UX0, UX1 = -18.6, -16.4, -16.25, -14.05         # lower flights / upper flights
YA, YL1, YL0, YB = 12.9, 9.26, 6.5, 2.86                   # foot of A, landing, foot of B
ZL = F0 + 13 * 0.17
YU1, YU2 = 11.22, 4.54


def link(sp):
    g = LINK
    yt = lambda x: arcy(x, RB + 0.1)
    inl = lambda x, y: (-18.95 < x < -18.72) or (2.2 < y < 2.42 and x > -23.9)
    # floors: the top edge follows the arc of the foyer wall
    xs = brk(LX0, LX1, 0.82, [-18.95, -18.72])
    ys = brk(LY0, 13.1, 0.82, [2.2, 2.42])
    grid(g, S, XY, xs, ys, F0, True, lambda x, y: INLAY if inl(x, y) else slabtone())
    for i in range(len(xs) - 1):
        a, c = xs[i], xs[i + 1]
        with b.into(g), b.c(INLAY if inl((a + c) / 2, 9) else slabtone()):
            b.quad(S, (a, 13.1, F0), (c, 13.1, F0), (c, yt(c) + 0.15, F0), (a, yt(a) + 0.15, F0), face=(0, 0, 1))
    def f1(x, y):
        return not (YU2 < y < YU1 and x < UX1 + 0.05)
    xs1, ys1 = brk(LX0, LX1, 0.82, [UX1 + 0.05]), brk(LY0, 13.1, 0.82, [YU2, YU1])
    grid(g, S, XY, xs1, ys1, F1, True, lambda x, y: slabtone() if f1(x, y) else None)
    grid(g, P, XY, brk(LX0, LX1, 1.6, [UX1 + 0.05]), brk(LY0, 13.1, 1.5, [YU2, YU1]), C0, False, lambda x, y: WHITE if f1(x, y) else None)
    for i in range(len(xs1) - 1):
        a, c = xs1[i], xs1[i + 1]
        with b.into(g):
            with b.c(slabtone()):
                b.quad(S, (a, 13.1, F1), (c, 13.1, F1), (c, yt(c) + 0.15, F1), (a, yt(a) + 0.15, F1), face=(0, 0, 1))
            with b.c(WHITE):
                b.quad(P, (a, 13.1, C0), (c, 13.1, C0), (c, yt(c) + 0.1, C0), (a, yt(a) + 0.1, C0), face=(0, 0, -1))
    grid(g, P, XY, brk(LX0, LX1, 1.8), brk(LY0, 14.0, 1.8), C1, False, lambda x, y: WHITE)
    b.collider_box(((LX0 + LX1) / 2, 7.4, F0 / 2 - 0.3), ((LX1 - LX0) / 2, 6.6, F0 / 2 + 0.3), name='lgf')
    for (x0, y0, x1, y1) in ((LX0, YU1, LX1, 14.0), (LX0, LY0, LX1, YU2), (UX1 + 0.05, YU2, LX1, YU1)):
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (C0 + F1) / 2), ((x1 - x0) / 2, (y1 - y0) / 2, (F1 - C0) / 2), name='lf1')
    b.collider_box(((LX0 + LX1) / 2, 7.4, 8.0), ((LX1 - LX0) / 2, 6.6, 0.4), name='lroof')
    # white slab edges around the opening
    with b.into(g), b.c('#F0EBDF'):
        b.quad(P, (LX0, YU1, C0), (UX1 + .05, YU1, C0), (UX1 + .05, YU1, F1), (LX0, YU1, F1), face=(0, -1, 0))
        b.quad(P, (LX0, YU2, C0), (UX1 + .05, YU2, C0), (UX1 + .05, YU2, F1), (LX0, YU2, F1), face=(0, 1, 0))
        b.quad(P, (UX1 + .05, YU2, C0), (UX1 + .05, YU1, C0), (UX1 + .05, YU1, F1), (UX1 + .05, YU2, F1), face=(-1, 0, 0))
    # walls: inner skins with the same openings as the outside
    for key, col in (('W', WHITE), ('E', WALL)):
        PF, L, holes = sp[key]
        for z0, z1 in (((F0, C1),) if key == 'W' else ((F0, C0), (F1, C1))):
            hh = [h for h in holes if z0 < h[2] < z1]
            hh = [(h[0], h[1], h[2], min(h[3], z1), True) for h in hh]
            wall(PF, brk(0, L, 2.4), z0, z1, hh, 0.25, front=(g, P, col), reveal=(g, P, col), collide=False)
    # south wall: opening to the corridor on both floors, maroon wall with the Vox Pop board behind the stair
    PF, L = line((-24.3, 1.18), (-9.6, 1.18))
    op = [(0.75, 5.95, F0, 3.1, False), (0.75, 5.95, F1, 7.0, False)]
    wall(PF, brk(0, L, 2.4, [5.95]), F0, C0, op[:1], 0.24, front=(g, P, WALL), back=(g, P, WALL), reveal=(g, P, WHITE), name='ls')
    wall(PF, brk(0, L, 2.4), F1, C1, op[1:], 0.24, front=(g, P, WALL), back=(g, P, WALL), reveal=(g, P, WHITE), name='ls')
    with b.into(g), b.c('#8C1B2C'):
        b.quad(F, (-18.3, LY0 + 0.13, F0), (-13.0, LY0 + 0.13, F0), (-13.0, LY0 + 0.13, C0), (-18.3, LY0 + 0.13, C0), face=(0, 1, 0))
    decal('voxpop', (-16.9, LY0 + 0.16, F0 + 1.55), 90, 2.2, 1.25, 'voxpop')
    b.marker('info', 'voxpop', (-16.9, LY0 + 0.6, F0 + 1.3), 0, title='Vox Pop', text='Aaj ka sawaal: compre se pehle aakhri raat, plan kya hai? | "Ek chapter aur, phir CNC" | "Slides hi final hai" | "Library AC > hostel fan" | "PYQ bhej do koi" | "So jaao yaar"')
    # ---- the scissor stair
    with b.into(g):
        w = SX1 - SX0
        xm = (SX0 + SX1) / 2
        def flight(xc, y0, z0, d, n, name, soffit=True):
            wd = w
            with b.c('#6E7268', 0.04):
                pass
            run, rise = 0.28, 0.17
            for i in range(n):
                a, c = y0 + d * run * i, y0 + d * run * (i + 1)
                z = z0 + rise * i
                f = (0, -d, 0)
                with b.c('#EFEBE0'):
                    b.quad(P, (xc - wd / 2, a, z), (xc + wd / 2, a, z), (xc + wd / 2, a, z + rise - 0.035), (xc - wd / 2, a, z + rise - 0.035), face=f)
                    # stepped white underside and cheeks
                    zu = z - 0.13
                    b.quad(P, (xc - wd / 2, a, zu), (xc + wd / 2, a, zu), (xc + wd / 2, c, zu), (xc - wd / 2, c, zu), face=(0, 0, -1))
                    b.quad(P, (xc - wd / 2, c, zu), (xc + wd / 2, c, zu), (xc + wd / 2, c, zu + rise), (xc - wd / 2, c, zu + rise), face=(0, d, 0))
                    for s in (-1, 1):
                        x = xc + s * wd / 2
                        b.quad(P, (x, a, max(zu, F0)), (x, c, max(zu, F0)), (x, c, z + rise - 0.035), (x, a, z + rise - 0.035), face=(s, 0, 0))
                with b.c('#6E7268', 0.05):
                    lo = (xc - wd / 2 - 0.02, min(a - d * 0.03, c), z + rise - 0.035)
                    hi = (xc + wd / 2 + 0.02, max(a - d * 0.03, c), z + rise)
                    b.box(S, lo, hi)
            b.collider_ramp((xc, y0, z0), (xc, y0 + d * run * n, z0 + rise * n), wd, 0.22, name=name)
        flight(xm, YA, F0, -1, 13, 'A')
        flight(xm, YB, F0, 1, 13, 'B')
        xu = (UX0 + UX1) / 2
        flight(xu, YL1, ZL, 1, 7, 'U1')
        flight(xu, YL0, ZL, -1, 7, 'U2')
        with b.c('#EFEBE0'):
            b.box(P, (SX0, YL0, ZL - 0.2), (UX1, YL1, ZL - 0.03))
        with b.c('#6E7268'):
            b.box(S, (SX0 - 0.02, YL0 - 0.02, ZL - 0.03), (UX1 + 0.02, YL1 + 0.02, ZL))
        b.collider_box(((SX0 + UX1) / 2, (YL0 + YL1) / 2, ZL - 0.1), ((UX1 - SX0) / 2, (YL1 - YL0) / 2, 0.1), name='landing')
        # fill between flights and wedge under the lowest steps so nobody gets stuck there
        b.collider_box((xm, YA - 0.62, F0 + 0.18), (w / 2, 0.6, 0.18), name='wedge')
        b.collider_box((xm, YB + 0.62, F0 + 0.18), (w / 2, 0.6, 0.18), name='wedge')
    for x in (SX0 + 0.04, SX1 - 0.04):
        flight_rail(g, x, YA, F0, YL1, ZL)
        flight_rail(g, x, YB, F0, YL0, ZL)
    for x in (UX0 + 0.04, UX1 - 0.04):
        flight_rail(g, x, YL1, ZL, YU1, F1)
        flight_rail(g, x, YL0, ZL, YU2, F1)
    # landing rails: towards the passage and the far side
    for x, s in ((SX0 + 0.04, 0), (UX1 - 0.04, 1)):
        rail(g, [(x, YL0), (x, YL1)], ZL, 'open')
        with b.into(g), b.c('#9A5A30'):
            b.box(W, (x - 0.016, YL0 + 0.25, ZL + 0.42), (x + 0.016, YL1 - 0.25, ZL + 0.68))
    # gallery rails around the openings (open where the upper flights arrive)
    rail(g, [(LX0 + 0.1, YU1), (UX0 - 0.02, YU1)], F1); rail(g, [(LX0 + 0.1, YU2), (UX0 - 0.02, YU2)], F1)
    rail(g, [(UX1 + 0.09, YU2), (UX1 + 0.09, YU1)], F1)
    # ---- the book igloo
    igloo(-17.42, (YL0 + YL1) / 2, F0)
    # ---- slatted portrait on the lattice wall, book carousel, wooden sculpture
    py = 11.55 - 1.52 * 3
    decal('portrait', (LX0 + 0.14, py, F0 + 1.45), 0, 3.9, 2.4, 'slats')
    with b.into(g):
        with b.c('#4A2B22'):
            for (y0, z0, y1, z1) in ((py - 2.02, 0.2, py + 2.02, 0.27), (py - 2.02, 2.63, py + 2.02, 2.7), (py - 2.02, 0.2, py - 1.94, 2.7), (py + 1.94, 0.2, py + 2.02, 2.7)):
                b.box(W, (LX0 + 0.05, y0, F0 + z0), (LX0 + 0.17, y1, F0 + z1), skip='x')
        carousel(-22.6, 3.35, F0, 0)
        sculpture(-23.35, 11.7, F0)
        # low shelves and a table on the far side of the stair
        rack(-10.15, 7.2, F0, 90, 4.6, double=False)
        rack(-12.1, 3.0, F0, 0, 2.8, double=True)
        table(-11.9, 9.9, F0, 0, 2.0, 0.95, 0, (2, 2, 0, 0), seats=(0,), name='lk')
        desk_things(-11.9, 9.9, F0)
        table(-11.7, 9.4, F1, 90, 2.1, 0.95, 0, (2, 2, 0, 0), seats=(0,), name='lf')
        rack(-10.15, 5.0, F1, 90, 4.0, double=False)
        for (x, y) in ((-21.4, 12.6), (-21.4, 2.6), (-12, 12.3), (-12, 7), (-12, 3)):
            lamp(g, x, y, C0, 0.3, 0.3)
        for (x, y) in ((-21.4, 12.6), (-21.4, 7.6), (-21.4, 3), (-16.3, 9.6), (-16.3, 5.4), (-11.9, 11), (-11.9, 5)):
            lamp(g, x, y, C1, 1.2, 0.4, 90)
        b.light('stair', (-20.9, 7.9, 6.4), color='#F2F4FF', power=26, range=15, always=True)
        b.seat('igloo', (-17.62, (YL0 + YL1) / 2, F0), look=180, kind='igloo', h=0.44)
        b.marker('info', 'igloo', (-19.6, (YL0 + YL1) / 2 + 0.6, F0 + 1.0), 0, title='Book igloo', text='Purani kitabon ka gumbad, seedhi ke neeche. Laal stool pe baitho, photo toh banti hai.')
        b.npc('photo', (-21.6, 8.6, F0), look=-10, role='student', pose='stand', line='Baith na andar, ek photo le leta hoon.')
        b.zone('link', (LX0 - 0.3, LY0 - 0.1, F0 - 0.1), (LX1 + 0.2, 13.45, C1), cam=3.4, label='Book igloo', place='library', quiet=True)
        b.marker('sound', 'linkac', (-20, 7, 3), 0, kind='ac', radius=12)
    corridor(sp)


def igloo(cx, cy, z):
    """Dome of stacked books with an arched opening towards -X (the passage), on a brown disc."""
    with b.into(LINK):
        with b.c('#744228'):
            b.cyl(F, (cx - 0.2, cy), 1.62, z, z + 0.035, 28)
        H, r_in, t = 1.9, 1.2, 0.22
        course = 0.047
        n = int(H / course)
        for j in range(n):
            zc = j * course
            f = zc / H
            r = r_in * math.sqrt(max(0.0, 1 - f ** 2.35))
            if r < 0.1:
                break
            half = 180.0 if False else None
            # front plane at x = cx - 0.62: keep only books behind it
            m = max(5, int(2 * math.pi * (r + t / 2) / 0.2))
            off = R.uniform(0, 360)
            for i in range(m):
                a = off + 360 * i / m
                ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
                if ca * r < -0.5:
                    continue
                w, d, h = R.uniform(0.17, 0.235), t * R.uniform(0.8, 1.12), course * R.uniform(0.86, 0.99)
                rr = r + R.uniform(-0.012, 0.02)
                with b.at((cx + ca * rr, cy + sa * rr, z + 0.035 + zc), a + R.uniform(-5, 5)):
                    with b.c(R.choice(IGLOO), 0.15):
                        b.quad(F, (0, -w / 2, 0), (0, w / 2, 0), (0, w / 2, h), (0, -w / 2, h), face=(-1, 0, 0))
                        if f > 0.35:
                            b.quad(F, (0, -w / 2, 0), (0, w / 2, 0), (d, w / 2, 0), (d, -w / 2, 0), face=(0, 0, -1))
                    with b.c('#E9E2D0', 0.08):       # page edges outside and on the ends
                        b.quad(F, (d, -w / 2, 0), (d, w / 2, 0), (d, w / 2, h), (d, -w / 2, h), face=(1, 0, 0))
                        for s in (-1, 1):
                            if ca * r < -0.2 or f > 0.8:
                                b.quad(F, (0, s * w / 2, 0), (d, s * w / 2, 0), (d, s * w / 2, h), (0, s * w / 2, h), face=(0, s, 0))
                    with b.c(R.choice(SPINES), 0.15):
                        if f > 0.2:
                            b.quad(F, (0, -w / 2, h), (0, w / 2, h), (d, w / 2, h), (d, -w / 2, h), face=(0, 0, 1))
        with b.c('#B9BCBF'):          # steel hoops
            def hoop(fn, k=14):
                pts = [fn(i / k) for i in range(k + 1)]
                for p, q in zip(pts, pts[1:]):
                    b.tube(F, p, q, 0.012, 5)
            prof = lambda f: 0.98 * r_in * math.sqrt(max(0, 1 - f ** 2.35))
            for a in (100, 145, 180 + 35, 260, 0, 50, -50):
                ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
                if ca * r_in < -0.5:
                    ca, sa = -0.5 / r_in, math.copysign(math.sqrt(1 - (0.5 / r_in) ** 2), sa)
                hoop(lambda u: (cx + ca * prof(math.sin(u * math.pi / 2)), cy + sa * prof(math.sin(u * math.pi / 2)), z + 0.04 + (H - 0.05) * math.sin(u * math.pi / 2)))
        with b.c('#D2401F'):
            b.cyl(F, (cx + 0.12, cy), 0.2, z + 0.035, z + 0.44, 14, r_top=0.17)
    for a in (-90, -55, -20, 20, 55, 90):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        b.collider_box((cx + ca * 1.32, cy + sa * 1.32, z + 0.9), (0.11, 0.4, 0.9), rot_z=a, name='igloo')


def carousel(x, y, z, rot):
    """Orange wire book stand with slanted glass-like shelves."""
    with b.at((x, y, z), rot):
        with b.c('#D8481F'):
            for s in (-1.0, 0, 1.0):
                b.tube(F, (s, -0.28, 0.05), (s, -0.28, 1.85), 0.02, 5); b.tube(F, (s, 0.28, 0.05), (s, 0.28, 1.85), 0.02, 5)
            for zz in (0.1, 1.85):
                for yy in (-0.28, 0.28):
                    b.box(F, (-1.05, yy - 0.025, zz - 0.03), (1.05, yy + 0.025, zz + 0.03))
                for s in (-1.05, 1.05):
                    b.box(F, (s - 0.025, -0.28, zz - 0.03), (s + 0.025, 0.28, zz + 0.03))
        for i in range(5):
            zz = 0.22 + i * 0.32
            with b.c('#C9CCCE'):
                b.box(F, (-1.0, -0.26, zz - 0.015), (1.0, 0.26, zz))
            for f in (-1, 1):
                k = -0.92
                while k < 0.86:
                    w = R.uniform(0.13, 0.18)
                    h = R.uniform(0.2, 0.26)
                    with b.c(R.choice(SPINES + ['#D4402A', '#1F8A80', '#E8C23A', '#F1EDE2']), 0.1):
                        b.quad(F, (k, f * 0.24, zz), (k + w, f * 0.24, zz), (k + w, f * 0.15, zz + h), (k, f * 0.15, zz + h), face=(0, f, 0.4))
                        b.quad(F, (k, f * 0.235, zz), (k + w, f * 0.235, zz), (k + w, f * 0.145, zz + h), (k, f * 0.145, zz + h), face=(0, -f, -0.4))
                    k += w + 0.02
        b.collider_box((0, 0, 0.95), (1.05, 0.3, 0.95), name='carousel')
        decal('newarr', (0, 0.315, 1.98), 90 + rot, 1.3, 0.2, 'sign', 'NEW ARRIVALS', fg='#FFFFFF', bg='#1E7A5C', double=1)


def sculpture(x, y, z):
    """Carved seated reader in ochre wood on a black plinth (simplified)."""
    with b.at((x, y, z), 200):
        with b.c('#1C1D20'):
            b.box(F, (-0.75, -0.35, 0), (0.75, 0.35, 0.22), skip='z')
        with b.c('#B07A32', 0.05):
            def blob(px, py, pz, rx, ry, rz_, n=9, m=6):
                for i in range(m):
                    for k in range(n):
                        def v(i_, k_):
                            a, c = math.pi * i_ / m, 2 * math.pi * k_ / n
                            return (px + rx * math.sin(a) * math.cos(c), py + ry * math.sin(a) * math.sin(c), pz + rz_ * math.cos(a))
                        pts = [v(i, k), v(i + 1, k), v(i + 1, k + 1), v(i, k + 1)]
                        if i == 0: pts = pts[:3]
                        elif i == m - 1: pts = [pts[0], pts[1], pts[3]]
                        c_ = [sum(q[j] for q in pts) / len(pts) for j in range(3)]
                        b.poly(W, pts, face=(c_[0] - px, c_[1] - py, c_[2] - pz))
            blob(-0.3, 0, 0.62, 0.21, 0.2, 0.36)          # torso
            blob(-0.22, 0, 1.08, 0.125, 0.12, 0.155)      # head
            for s in (-1, 1):
                blob(0.02, s * 0.14, 0.36, 0.38, 0.1, 0.11)
                blob(0.42, s * 0.16, 0.31, 0.3, 0.075, 0.08)
                blob(-0.14, s * 0.22, 0.66, 0.2, 0.065, 0.08)
            b.box(W, (0.0, -0.16, 0.62), (0.05, 0.16, 0.84))
        b.collider_box((0, 0, 0.6), (0.75, 0.35, 0.6), name='sculpt')
    decal('sculpt', (x + 0.02, y - 0.36, z + 0.11), -90 + 20, 0.4, 0.1, 'sign', 'READER', fg='#E8E2D2', bg='#1C1D20')


def corridor(sp):
    """Passage from the link to the reading hall, both floors."""
    g = LINK
    x0, x1, y0, y1 = -23.6, -18.24, -8.0, 1.1
    il = lambda x, y: -23.1 < x < -22.9 or -18.95 < x < -18.72
    xs, ys = brk(x0, x1, 0.85, [-23.1, -22.9, -18.95, -18.72]), brk(y0, y1 + 0.1, 0.85)
    for z in (F0, F1):
        grid(g, S, XY, xs, ys, z, True, lambda x, y: INLAY if il(x, y) else slabtone())
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z - 0.2), ((x1 - x0) / 2, (y1 - y0) / 2 + 0.2, 0.2), name='cor')
    grid(g, P, XY, brk(x0, x1, 1.8), brk(y0, y1 + 0.1, 1.9), C0, False, lambda x, y: WHITE)
    grid(g, P, XY, brk(x0, x1, 1.8), brk(y0, y1 + 0.1, 1.9), C1, False, lambda x, y: WHITE)
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, 8.0), ((x1 - x0) / 2, (y1 - y0) / 2, 0.4), name='cor')
    PF, L, holes = sp['C']
    door, panes = (7.0, 8.05, F0, F0 + 2.3, False), [(0.9, 4.2, F0 + 0.95, F0 + 2.4, True), (4.35, 5.9, F0 + 0.95, F0 + 2.4, True)]
    P2, L2 = line((x0, y1), (x0, y0))
    for z0, z1 in ((F0, C0), (F1, C1)):
        hh = [h for h in holes if z0 < h[2] < z1]
        wall(PF, brk(0, L, 2.6), z0, z1, hh, 0.25, front=(g, P, WALL), reveal=(g, P, WALL), collide=False)
        low = z0 == F0
        wall(P2, brk(0, L2, 2.4), z0, z1, panes + [door] if low else (), 0.16, front=(g, P, '#EFE6CF' if low else WALL), back=(g, P, WALL) if low else None,
             reveal=(g, P, WHITE), name='corw')
    for (u0, u1, z0, z1, _) in panes:          # frosted panes in black frames, clear at the top
        pane(P2, u0, u1, z0, z1, 2 if u1 - u0 > 2 else 1, 1, g, '#1B1C1F', glass=None, mat=F, fw=0.05)
        (ax, ay), (cx, cy) = P2(u0), P2(u1)
        with b.into(g):
            b.quad(GF, (ax, ay, z0), (cx, cy, z0), (cx, cy, z0 + 1.1), (ax, ay, z0 + 1.1))
            b.quad(G, (ax, ay, z0 + 1.1), (cx, cy, z0 + 1.1), (cx, cy, z1), (ax, ay, z1))
    with b.into(g), b.c('#EFE6CF'):            # two piers towards the hall, as in the photo
        for y in (-5.55, -7.75):
            b.box(P, (x0 + 0.06, y - 0.2, F0), (x0 + 0.34, y + 0.2, C0), skip='zZx')
            b.collider_box((x0 + 0.2, y, 2.0), (0.14, 0.2, 1.5), name='corp')
    with b.into(g):
        for y in (-6, -3.2, -0.4):
            lamp(g, -20.9, y, C0, 0.3, 0.3); lamp(g, -20.9, y, C1, 1.1, 0.3, 90)
        # wall of framed portraits with a glowing wooden plaque (frames only, no real people)
        xw = -18.22
        for i in range(8):
            y = 0.1 - i * 0.66
            for j in range(2):
                z = F0 + 1.35 + j * 0.66
                with b.c('#3A2A1E'):
                    b.box(W, (xw - 0.045, y - 0.22, z - 0.28), (xw, y + 0.22, z + 0.28), skip='X')
                with b.c(R.choice(['#D9D2BE', '#CFD6D8', '#DDD3BE'])):
                    b.quad(F, (xw - 0.048, y - 0.17, z - 0.22), (xw - 0.048, y + 0.17, z - 0.22), (xw - 0.048, y + 0.17, z + 0.22), (xw - 0.048, y - 0.17, z + 0.22), face=(-1, 0, 0))
                xf = xw - 0.051
                with b.c(R.choice(['#2F3A52', '#3B4450', '#4B4440', '#5A4A3C'])):      # jacket
                    b.poly(F, [(xf, y - 0.14, z - 0.2), (xf, y + 0.14, z - 0.2), (xf, y + 0.1, z - 0.05), (xf, y - 0.1, z - 0.05)], face=(-1, 0, 0))
                with b.c(R.choice(['#A9775A', '#B98767', '#8E6248'])):                 # a plain face: nobody in particular
                    b.poly(F, [(xf, y + 0.062 * math.cos(q * math.pi / 5), z + 0.045 + 0.082 * math.sin(q * math.pi / 5)) for q in range(10)], face=(-1, 0, 0))
                with b.c(R.choice(['#2A2622', '#8B8883', '#D8D5CE'])):                 # hair
                    b.poly(F, [(xf - 0.002, y + 0.068 * math.cos(q * math.pi / 6), z + 0.075 + 0.062 * math.sin(q * math.pi / 6)) for q in range(7)], face=(-1, 0, 0))
        decal('plaque', (xw - 0.03, -6.2, F0 + 1.7), 180, 1.2, 0.5, 'sign', 'LEADERSHIP', fg='#FFE9B8', bg='#6B4326')
        rack(xw - 0.22, -7.15, F0, 90, 1.4, double=False, h=1.45, levels=4)
        decal('confsign', (x0 + 0.1, y1 - 7.52, F0 + 2.5), 0, 1.15, 0.24, 'sign', 'CONFERENCE ROOM', fg='#FFFFFF', bg='#1E7A5C')
        table(-22.6, -3.0, F1, 90, 1.9, 0.9, 0, (1, 1, 0, 0), seats=(1,), name='co')
        b.light('corr', (-20.9, -3.2, 3.0), color='#F2F4FF', power=16, range=11, always=True)
        b.zone('corridor', (x0, y0 + 0.1, F0 - 0.1), (x1, y1 - 0.1, C1), cam=2.9, place='library', quiet=True)
    with b.into(g), b.c(WHITE):                # corner posts: the walls of three separate parts meet here
        for z0, z1 in ((F0, C0), (F1, C1)):
            b.box(P, (-18.262, -8.4, z0), (-17.98, -7.5, z1), skip='zZ')
        b.box(P, (-24.5, 0.86, F0), (-23.612, 1.12, C0), skip='zZ')
        for z in (C0, C1):                     # the ceiling runs on over the top of the portrait wall
            b.quad(P, (x1 - 0.02, y0 - 0.15, z - 0.004), (x1 + 0.3, y0 - 0.15, z - 0.004), (x1 + 0.3, y1 + 0.1, z - 0.004), (x1 - 0.02, y1 + 0.1, z - 0.004), face=(0, 0, -1))
            b.quad(P, (x0, y0 - 0.14, z - 0.004), (x1, y0 - 0.14, z - 0.004), (x1, y0 + 0.02, z - 0.004), (x0, y0 + 0.02, z - 0.004), face=(0, 0, -1))
    with b.into(g), b.c(INLAY):                # threshold strip between the passage and the hall
        for z in (F0, F1):
            b.quad(S, (x0, y0 - 0.14, z + 0.004), (x1 + 0.1, y0 - 0.14, z + 0.004), (x1 + 0.1, y0 + 0.04, z + 0.004), (x0, y0 + 0.04, z + 0.004), face=(0, 0, 1))
    close_gaps(sp)
    conference(sp)


def close_gaps(sp):
    """Where separately modelled parts meet: no daylight between them (tools/library_leaks.py looks for it)."""
    PF, L, _ = sp['C']
    (xa, ya), (xb, yb) = PF(0.0, 0.125), PF(L, 0.125)
    top = max(ya, yb)                          # the real outline starts the portrait wall a metre short of the stair hall
    print('[library] portrait wall', (xa, ya), (xb, yb))
    xw = xa if ya > yb else xb
    with b.into(LINK):
        for z0, z1 in ((F0, C0), (F1, C1)):
            with b.c(WALL):
                b.box(P, (xw, top - 0.05, z0), (xw + 0.28, 1.2, z1 + 0.02), skip='z')
            b.collider_box((xw + 0.14, (top + 1.15) / 2, (z0 + z1) / 2), (0.14, (1.25 - top) / 2, (z1 - z0) / 2), name='corw')
            with b.c(INLAY):                   # the floor runs under the wall
                b.box(S, (-18.3, -8.1, z0 - 0.06), (-17.95, 1.2, z0 - 0.001), skip='z')
        with b.c(INLAY):
            b.box(S, (LX1 - 0.1, LY0, F0 - 0.06), (LX1 + 0.3, 13.9, F0 - 0.001), skip='z')
    with b.into(HALL):
        with b.c(INLAY):
            b.box(S, (-43.1, 0.8, F0 - 0.06), (-23.6, 1.15, F0 - 0.001), skip='z')
            b.box(S, (-43.1, -8.25, F0 - 0.06), (-23.5, -7.9, F0 - 0.001), skip='z')       # doorways of the lounge and
            b.box(S, (-23.8, -8.1, F0 - 0.06), (-23.5, 1.1, F0 - 0.001), skip='z')         # the conference room
        with b.c(WHITE):
            b.box(P, (-30.5, 0.8, C0 + 0.001), (-23.6, 1.15, C0 + 0.06), skip='Z')
        with b.c('#EFE6CF'):                   # far corner of the reading lounge
            b.box(P, (-43.0, -8.2, F0), (-42.2, -7.97, 3.5), skip='z')
            b.box(P, (-43.1, 0.85, F0), (-42.86, 1.1, 3.5), skip='z')
    b.collider_box((-42.6, -8.08, 2.0), (0.4, 0.11, 1.55), name='lounw')


def conference(sp):
    """The small conference room opposite the portraits: table, chairs, TV, a big whiteboard."""
    g = LINK
    x0, x1, y0, y1 = -30.3, -23.68, -8.0, 0.9
    grid(g, S, XY, brk(x0, x1, 0.85), brk(y0, y1, 0.85), F0, True, lambda x, y: slabtone())
    grid(g, P, XY, brk(x0, x1, 1.8), brk(y0, y1, 1.9), C0, False, lambda x, y: WHITE)
    for z, h in ((F0 - 0.2, 0.2), (C0 + 0.15, 0.15)):
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z), ((x1 - x0) / 2 + 0.1, (y1 - y0) / 2, h), name='conf')
    PF, L, _ = sp['LN']
    wall(PF, brk(0.0, 6.0, 2.4), F0, C0, (), 0.25, front=(g, P, WALL), collide=False)
    Q, Lq = line((-30.4, 0.95), (-30.4, -8.0))
    wall(Q, brk(0, Lq, 2.4), F0, C0, (), 0.2, front=(g, P, '#E3DCCB'), back=(HALL, P, '#EFE6CF'), name='confw')
    cx, cy = -27.0, -3.3
    with b.into(g):
        with b.c('#6B4028'):                    # the long table
            b.box(W, (cx - 0.72, cy - 2.3, F0 + 0.7), (cx + 0.72, cy + 2.3, F0 + 0.76))
        with b.c('#4A2B1C'):
            for y in (cy - 1.6, cy + 1.6):
                b.box(W, (cx - 0.45, y - 0.06, F0), (cx + 0.45, y + 0.06, F0 + 0.7), skip='zZ')
            b.box(W, (cx - 0.04, cy - 1.6, F0 + 0.3), (cx + 0.04, cy + 1.6, F0 + 0.62), skip='yY')
        b.collider_box((cx, cy, F0 + 0.38), (0.72, 2.3, 0.38), name='conftable')
        k = 0
        for i in range(4):
            y = cy - 1.65 + 1.1 * i
            for s in (-1, 1):
                x = cx + s * 1.0
                with b.at((0, 0, F0)):
                    chair(x, y, 90 * s)
                b.collider_box((x, y, F0 + 0.43), (0.18, 0.18, 0.43), name='chair')
                if (i + (s > 0)) % 2 == 0:
                    b.seat(f'conf{k}', (x, y, F0), look=180 if s > 0 else 0, kind='study', h=0.46)
                    k += 1
        with b.at((0, 0, F0)):
            chair(cx, cy - 2.65, 0)
        b.collider_box((cx, cy - 2.65, F0 + 0.43), (0.18, 0.18, 0.43), name='chair')
        desk_things(cx - 0.35, cy - 1.1, F0); desk_things(cx + 0.3, cy + 0.9, F0)
        # TV on the far wall
        with b.c('#101114'):
            b.box(F, (cx - 0.98, 0.78, F0 + 1.18), (cx + 0.98, 0.85, F0 + 2.3), skip='Y')
        # big whiteboard on the long wall, seen through the door
        with b.c('#B9BCBE'):
            b.box(F, (x0 + 0.0, cy - 1.9, F0 + 0.82), (x0 + 0.04, cy + 1.9, F0 + 2.28), skip='x')
            b.box(F, (x0 + 0.0, cy - 0.7, F0 + 0.78), (x0 + 0.12, cy + 0.7, F0 + 0.82))
        for y in (-5.8, -3.3, -0.8):
            lamp(g, cx, y, C0, 1.2, 0.3)
        plant(-29.8, 0.35, F0, 0.9)
        b.light('conf', (cx, cy, 3.0), color='#F2F4FF', power=18, range=9, always=True)
        b.zone('conf', (x0, y0 + 0.1, F0 - 0.1), (x1, y1, C0), cam=2.9, label='Conference room', place='library', quiet=True)
    decal('conftv', (cx, 0.77, F0 + 1.74), -90, 1.86, 1.02, 'sign', 'LIBRARY|ORIENTATION', fg='#FFFFFF', bg='#1C4E8A')
    decal('confboard', (x0 + 0.05, cy, F0 + 1.55), 0, 3.7, 1.38, 'sign', 'AGENDA|1. AC aur thanda?|2. Aur chairs|3. Chai break', fg='#20408A', bg='#FAFBFA')


# ================================================================================================ reading hall
HX0, HX1, HY0, HY1 = -20.95, 3.65, -32.275, -8.1
VX0, VX1, VY0, VY1 = -16.85, -6.75, -28.3, -13.5
CH = 0.3
HV = [(VX0 + CH, VY1), (VX0, VY1 - CH), (VX0, VY0 + CH), (VX0 + CH, VY0), (VX1 - CH, VY0), (VX1, VY0 + CH), (VX1, VY1 - CH), (VX1 - CH, VY1)]
XM = (VX0 + VX1) / 2
EAVE, PITCH = 8.15, math.tan(math.radians(26))
RIDGE = EAVE + (XM - VX0) * PITCH


def hall(sp):
    g = HALL
    ix, iy, im = (VX0 - 0.5, VX1 + 0.45), (VY0 - 0.5, VY1 + 0.3), XM - 0.1
    il = lambda x, y: any(a < x < a + 0.23 for a in ix) or any(a < y < a + 0.23 for a in iy) or (im < x < im + 0.23 and VY0 < y < VY1)
    exx = [v for a in (*ix, im) for v in (a, a + 0.23)]
    exy = [v for a in iy for v in (a, a + 0.23)]
    grid(g, S, XY, brk(HX0, HX1, 0.86, exx), brk(HY0, HY1, 0.86, exy), F0, True, lambda x, y: INLAY if il(x, y) else slabtone())
    b.collider_box(((HX0 + HX1) / 2, (HY0 + HY1) / 2, 0.1), ((HX1 - HX0) / 2 + 0.2, (HY1 - HY0) / 2 + 0.2, 0.35), name='hgf')
    inside = lambda x, y: VX0 < x < VX1 and VY0 < y < VY1
    gx, gy = brk(HX0, HX1, 0.95, [VX0, VX1]), brk(HY0, HY1, 0.95, [VY0, VY1])
    grid(g, S, XY, gx, gy, F1, True, lambda x, y: None if inside(x, y) else slabtone())
    cx_, cy_ = brk(HX0, HX1, 1.9, [VX0, VX1]), brk(HY0, HY1, 1.9, [VY0, VY1])
    grid(g, P, XY, cx_, cy_, C0, False, lambda x, y: None if inside(x, y) else WHITE)
    grid(g, P, XY, cx_, cy_, C1, False, lambda x, y: None if VX0 < x < VX1 else WHITE)
    for (x0, y0, x1, y1) in ((HX0, HY0, HX1, VY0), (HX0, VY1, HX1, HY1), (HX0, VY0, VX0, VY1), (VX1, VY0, HX1, VY1)):
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (C0 + F1) / 2), ((x1 - x0) / 2, (y1 - y0) / 2, (F1 - C0) / 2), name='mezz')
    for x0, x1 in ((HX0, VX0), (VX1, HX1)):
        b.collider_box(((x0 + x1) / 2, (HY0 + HY1) / 2, 7.95), ((x1 - x0) / 2, (HY1 - HY0) / 2, 0.35), name='hroof')
    for s in (-1, 1):        # sloped nave ceiling (keeps the camera inside)
        x = XM + s * (XM - VX0)
        b.collider_ramp((x, (HY0 + HY1) / 2, EAVE + 0.25), (XM, (HY0 + HY1) / 2, RIDGE + 0.25), HY1 - HY0, 0.2, name='nave')
    # chamfer corners of the mezzanine
    cs = [[(VX0, VY1), HV[0], HV[1]], [(VX0, VY0), HV[2], HV[3]], [(VX1, VY0), HV[4], HV[5]], [(VX1, VY1), HV[6], HV[7]]]
    for tri in cs:
        with b.into(g):
            with b.c(slabtone()):
                b.tri(S, *[(*p, F1) for p in tri], face=(0, 0, 1))
            with b.c(WHITE):
                b.tri(P, *[(*p, C0) for p in tri], face=(0, 0, -1))
        CORNERS.append([tuple(b.stack[-1] @ Vector((*p, 0)))[:2] for p in tri])
    # fascia, brown grille line, maroon slatted balustrade, glazing above it (open on the north side)
    for k in range(8):
        p, q = HV[k], HV[(k + 1) % 8]
        L = math.dist(p, q)
        m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
        f = (XM - m[0], (VY0 + VY1) / 2 - m[1], 0)
        an = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
        north = L < 1                # the little corners stand behind the piers
        with b.into(g):
            us = brk(0, L, 2.4)
            for i in range(len(us) - 1):
                a = [p[j] + (q[j] - p[j]) * us[i] / L for j in range(2)]
                c = [p[j] + (q[j] - p[j]) * us[i + 1] / L for j in range(2)]
                with b.c('#F0EBDF'):
                    b.quad(P, (*a, 3.2), (*c, 3.2), (*c, F1 + 0.02), (*a, F1 + 0.02), face=f)
                with b.c('#6E5647'):
                    b.quad(F, (*a, 3.06), (*c, 3.06), (*c, 3.2), (*a, 3.2), face=f)
                with b.c('#D8D2C4'):
                    b.quad(P, (*a, 3.06), (*c, 3.06), (*c, C0), (*a, C0), face=(-f[0], -f[1], 0))
        b.collider_box((*m, 3.3), (L / 2, 0.05, 0.24), rot_z=an, name='fascia')
        rail(g, [p, q], F1, 'slat')
        if not north:
            with b.into(g), b.at((*p, F1), an):
                n = max(2, round(L / 1.6))
                with b.c('#EDE9DF'):
                    b.box(F, (0, 0.05, 1.08), (L, 0.11, 1.15), skip='xX')
                    b.box(F, (0, 0.05, 3.15), (L, 0.11, 3.25), skip='xX')
                    for i in range(n + 1):
                        x = min(max(L * i / n, 0.03), L - 0.03)
                        b.box(F, (x - 0.03, 0.05, 1.1), (x + 0.03, 0.11, 3.2), skip='zZ')
                b.quad(G, (0, 0.08, 1.15), (L, 0.08, 1.15), (L, 0.08, 3.15), (0, 0.08, 3.15))
                with b.c('#F0EBDF'):
                    b.quad(P, (0, 0.05, 3.25), (L, 0.05, 3.25), (L, 0.05, C1 - F1), (0, 0.05, C1 - F1), face=(0, -1, 0))
                    b.quad(P, (0, 0.11, 3.25), (L, 0.11, 3.25), (L, 0.11, C1 - F1), (0, 0.11, C1 - F1), face=(0, 1, 0))
            b.collider_box((*m, F1 + 2.4), (L / 2, 0.05, 1.35), rot_z=an, name='glaz')
    # nave: side strips and sloped white ceiling with ribs, big square piers
    with b.into(g):
        ys = brk(HY0, HY1, 3.1)
        for i in range(len(ys) - 1):
            a, c = ys[i], ys[i + 1]
            for s in (-1, 1):
                x = XM + s * (XM - VX0)
                with b.c('#F3F0E8'):
                    b.quad(P, (x, a, C1), (x, c, C1), (x, c, EAVE), (x, a, EAVE), face=(-s, 0, 0))
                    xm = (x + XM) / 2
                    zm = (EAVE + RIDGE) / 2
                    b.quad(P, (x, a, EAVE), (x, c, EAVE), (xm, c, zm), (xm, a, zm), face=(-s, 0, -2))
                    b.quad(P, (xm, a, zm), (xm, c, zm), (XM, c, RIDGE), (XM, a, RIDGE), face=(-s, 0, -2))
        with b.c('#D9D2C2'):
            for y in ys[1:-1]:
                for s in (-1, 1):
                    x = XM + s * (XM - VX0)
                    for dy in (-0.07, 0.07):
                        b.quad(P, (x, y + dy, EAVE - 0.16), (XM, y + dy, RIDGE - 0.16), (XM, y + dy, RIDGE), (x, y + dy, EAVE), face=(0, dy, 0))
                    b.quad(P, (x, y - 0.07, EAVE - 0.16), (x, y + 0.07, EAVE - 0.16), (XM, y + 0.07, RIDGE - 0.16), (XM, y - 0.07, RIDGE - 0.16), face=(0, 0, -1))
        for x in (VX0 - 0.42, VX1 + 0.42):
            for y, w in ((VY1 + 0.1, 0.72), (VY0 - 0.1, 0.72)):
                with b.c('#F0EBDF'):
                    b.box(P, (x - w / 2, y - w / 2, F0), (x + w / 2, y + w / 2, C1 if w < 0.8 else EAVE), skip='zZ')
                with b.c('#7F7B70'):
                    b.box(P, (x - w / 2 - 0.01, y - w / 2 - 0.01, F0), (x + w / 2 + 0.01, y + w / 2 + 0.01, F0 + 0.12), skip='z')
                b.collider_box((x, y, 4.0), (w / 2, w / 2, 3.7), name='pier')
    # gable ends with the lattice windows, inside and out; the tiled roof over the nave
    for y, s in ((HY0, 1), (HY1, -1)):
        gable(y, s)
    ex = XM - VX0 + 0.85
    ze = RIDGE + 0.3 - ex * PITCH
    y0, y1 = HY0 - 0.75, HY1 + 0.6
    sl = math.hypot(ex, ex * PITCH)
    for s in (-1, 1):
        x = XM + s * ex
        b.quad(XT, (x, y0, ze), (x, y1, ze), (XM, y1, RIDGE + 0.3), (XM, y0, RIDGE + 0.3), uv=[(y0, 0), (y1, 0), (y1, sl), (y0, sl)], face=(s, 0, 2))
        with b.c(WHITE):
            b.quad(X, (x, y0, ze - 0.12), (x, y1, ze - 0.12), (XM, y1, RIDGE + 0.18), (XM, y0, RIDGE + 0.18), face=(0, 0, -1))
            b.quad(X, (x, y0, ze - 0.12), (x, y1, ze - 0.12), (x, y1, ze), (x, y0, ze), face=(s, 0, 0))
            for y, d in ((y0, -1), (y1, 1)):
                b.quad(X, (x, y, ze - 0.12), (XM, y, RIDGE + 0.18), (XM, y, RIDGE + 0.3), (x, y, ze), face=(0, d, 0))
            x2 = XM + s * (XM - VX0 + 0.12)
            b.quad(X, (x2, HY0, ROOF - 0.1), (x2, HY1, ROOF - 0.1), (x2, HY1, RIDGE + 0.2 - (XM - VX0) * PITCH), (x2, HY0, RIDGE + 0.2 - (XM - VX0) * PITCH), face=(s, 0, 0))
    with b.c('#A9553A'):
        b.box(X, (XM - 0.14, y0, RIDGE + 0.26), (XM + 0.14, y1, RIDGE + 0.38))
    # walls
    P4, L4 = line((HX0, HY0), (HX1, HY0))          # the lattice wall with the portrait; same openings as outside
    xh = lambda y: -29.05 - y
    lat = [(round(xh(y) - hw - HX0, 3), round(xh(y) + hw - HX0, 3), z0, z1, True) for (y, hw, z0, z1, _, _) in LATTICE]
    P1, L1 = line((HX1, HY0), (HX1, HY1))
    P2, L2 = line((HX1, HY1), (HX0, HY1))
    P3, L3 = line((HX0, HY1), (HX0, HY0))
    for z0, z1, fl in ((F0, C0, 0), (F1, C1, 1)):
        wall(P4, brk(0, L4, 2.6), z0, z1, [(h[0], h[1], h[2], min(h[3], z1), True) for h in lat if z0 < h[2] < z1], 0.2, front=(g, P, WALL), reveal=(g, P, WALL), name='hw')
        wall(P1, brk(0, L1, 2.6), z0, z1, (), 0.2, front=(g, P, WALL), name='hw')
        wall(P2, brk(0, L2, 2.6), z0, z1, [(HX1 - WB, HX1 - WA, F0, C0, False)] if fl == 0 else (), 0.2, front=(g, P, WALL), reveal=(g, P, WALL), name='hw')
        # the passage comes in over its full width; further on the wall is the lounge's glass partition
        op = [(0.03, 5.36, z0, 3.1 if fl == 0 else 7.0, False)]
        if fl == 0:
            op.append((12.2, 24.1, F0, F0 + 2.6, False))
        wall(P3, brk(0, L3, 2.6), z0, z1, op, 0.2, front=(g, P, WALL), back=(g, P, WALL), reveal=(g, P, WHITE), name='hw')
    washrooms()
    furnish_hall()


def gable(y, s):
    """Gable wall with the lattice window. s = +1: inside faces +Y."""
    zt = lambda x: RIDGE - abs(x - XM) * PITCH
    hw, zb = 3.5, 8.35
    out = y - s * 0.2 if s > 0 else y - s * 0.2
    for grp, yy, m, f, col in ((HALL, y, P, s, '#F3F0E8'), (None, out, X, -s, WHITE)):
        with b.into(grp), b.c(col):
            low = C1 if grp else ROOF - 0.1
            low = min(low, zb - 0.02)
            for sd in (-1, 1):
                x0, x1 = XM + sd * (XM - VX0), XM + sd * hw
                b.poly(m, [(x0, yy, low), (x1, yy, low), (x1, yy, zt(x1) + (0.2 if not grp else 0)), (x0, yy, zt(x0) + (0.2 if not grp else 0))], face=(0, f, 0))
                xa = XM + sd * hw
                b.poly(m, [(xa, yy, zt(xa) - 0.15), (XM, yy, RIDGE - 0.15), (XM, yy, RIDGE + (0.2 if not grp else 0)), (xa, yy, zt(xa) + (0.2 if not grp else 0))], face=(0, f, 0))
            b.poly(m, [(XM - hw, yy, low), (XM + hw, yy, low), (XM + hw, yy, zb), (XM - hw, yy, zb)], face=(0, f, 0))
    ym = y - s * 0.1
    with b.into(HALL):
        with b.c('#F3F0E8'):
            for i in range(9):
                x = XM - hw + 2 * hw * i / 8
                b.box(F, (x - 0.045, ym - 0.05, zb), (x + 0.045, ym + 0.05, zt(x) - 0.15), skip='zZ')
            for z in (zb, zb + 0.52, zb + 1.04, zb + 1.56, zb + 2.08):
                h = min(hw, (RIDGE - 0.15 - z) / PITCH)
                if h > 0.3:
                    b.box(F, (XM - h, ym - 0.05, z - 0.04), (XM + h, ym + 0.05, z + 0.04), skip='xX')
            b.quad(P, (XM - hw, ym - 0.1, zb), (XM + hw, ym - 0.1, zb), (XM + hw, ym + 0.1, zb), (XM - hw, ym + 0.1, zb), face=(0, 0, 1))
        b.poly(E_SKY, [(XM - hw, ym, zb), (XM + hw, ym, zb), (XM + hw, ym, zt(XM + hw) - 0.15), (XM, ym, RIDGE - 0.15), (XM - hw, ym, zt(XM - hw) - 0.15)], face=(0, s, 0))
    b.poly(XG, [(XM - hw, ym - s * 0.06, zb), (XM + hw, ym - s * 0.06, zb), (XM + hw, ym - s * 0.06, zt(XM + hw) - 0.15), (XM, ym - s * 0.06, RIDGE - 0.15), (XM - hw, ym - s * 0.06, zt(XM - hw) - 0.15)], face=(0, -s, 0))
    b.collider_box((XM, y - s * 0.1, 9.4), (XM - VX0, 0.1, 1.9), name='gable')


E_SKY = b.mat('flat_insky', '#E9F2F8', rough=1.0)      # frosted panes: the plugin lights them with the daylight


WA, WB = -14.35, -12.05          # the recess in the wall across the passage, between the book display and the cream door


def washrooms():
    """Owner's photo and words (1 Jan 2027): a recessed compartment with a double door, one leaf open; a short passage
    with the water cooler at its end; on the left two small washrooms, one for boys and one for girls."""
    g = HALL
    YD, YE, XW, YM = -7.1, -0.8, -17.55, -3.9          # door, end wall, far wall of the washrooms, wall between them
    cream = '#EFE6CF'
    wl = lambda a, c, holes=(), th=0.12, back=None: wall(line(a, c)[0], brk(0, line(a, c)[1], 1.6), F0, C0, holes, th, front=(g, P, cream), back=back, reveal=(g, P, WHITE), name='wash')
    for (x0, x1, y0, y1) in ((WA - 0.06, WB, HY1, YE), (XW, WA - 0.06, -7.0, YM)):
        grid(g, S, XY, brk(x0, x1, 0.8), brk(y0, y1, 0.8), F0, True, lambda x, y: slabtone())
        grid(g, P, XY, brk(x0, x1, 1.6), brk(y0, y1, 1.6), C0, False, lambda x, y: WHITE)
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, F0 - 0.2), ((x1 - x0) / 2 + 0.1, (y1 - y0) / 2 + 0.1, 0.2), name='washf')
    wl((WA - 0.06, YE), (WA - 0.06, -8.0), [(4.1, 5.1, F0, F0 + 2.12, False)], back=(g, P, WHITE))
    wl((WB + 0.06, -8.0), (WB + 0.06, YE))
    wl((WB, YE + 0.06), (WA, YE + 0.06))
    wl((WB, YD), (WA, YD), [(0.15, 2.15, F0, F0 + 2.15, False)], back=(g, P, cream))
    wl((XW - 0.06, YM), (XW - 0.06, -7.0))
    wl((WA - 0.12, YM + 0.06), (XW, YM + 0.06))
    wl((XW, -7.06), (WA - 0.12, -7.06))
    leafc, frame, steel = '#F2EBDA', '#D9CFB8', '#8E9498'
    with b.into(g):
        # dark skirting of the passage and the recess
        with b.c('#6F726B'):
            for (y0, y1) in ((-8.0, YD - 0.06), (YD + 0.06, -5.95), (-4.85, YE)):
                b.box(F, (WA, y0, F0), (WA + 0.015, y1, F0 + 0.12), skip='xz')
            for (y0, y1) in ((-8.0, YD - 0.06), (YD + 0.06, YE)):
                b.box(F, (WB - 0.015, y0, F0), (WB, y1, F0 + 0.12), skip='Xz')
            b.box(F, (WA, YE - 0.015, F0), (WB, YE, F0 + 0.12), skip='Yz')
        # double door: frame, the right leaf shut (with its little window), the left one swung into the passage
        with b.c(frame):
            for x in (WA + 0.15, WB - 0.21):
                b.box(F, (x, YD - 0.09, F0), (x + 0.06, YD + 0.09, F0 + 2.15), skip='z')
            b.box(F, (WA + 0.15, YD - 0.09, F0 + 2.09), (WB - 0.15, YD + 0.09, F0 + 2.15))
        xm = (WA + WB) / 2
        with b.c(leafc):
            b.box(F, (xm + 0.005, YD - 0.025, F0 + 0.01), (WB - 0.21, YD + 0.025, F0 + 2.09), skip='z')
            b.box(F, (WA + 0.16, YD + 0.09, F0 + 0.01), (WA + 0.21, YD + 1.0, F0 + 2.09), skip='z')
        with b.c('#3C4A46'):
            b.box(F, (xm + 0.38, YD - 0.03, F0 + 1.3), (xm + 0.54, YD + 0.03, F0 + 1.72))
        with b.c('#5B5B5B'):
            b.box(F, (xm + 0.05, YD - 0.07, F0 + 1.0), (xm + 0.09, YD - 0.025, F0 + 1.12))
            b.box(F, (WA + 0.21, YD + 0.9, F0 + 1.0), (WA + 0.26, YD + 0.94, F0 + 1.12))
        b.collider_box(((xm + WB - 0.21) / 2, YD, F0 + 1.05), ((WB - 0.21 - xm) / 2, 0.03, 1.05), name='washleaf')
        # the girls' door, shut, with a louvre; the boys' one stands open inside its room
        gy = -2.2
        with b.c(frame):
            b.box(F, (WA, gy - 0.53, F0), (WA + 0.04, gy + 0.53, F0 + 2.16), skip='xz')
        with b.c(leafc):
            b.box(F, (WA + 0.04, gy - 0.45, F0 + 0.01), (WA + 0.06, gy + 0.45, F0 + 2.08), skip='xz')
            b.box(F, (WA - 1.02, -5.9 - 0.045, F0 + 0.01), (WA - 0.13, -5.9, F0 + 2.08), skip='z')
        with b.c('#5B5B5B'):
            b.box(F, (WA + 0.06, gy - 0.4, F0 + 1.0), (WA + 0.11, gy - 0.3, F0 + 1.04))
        with b.c('#D5CCB4'):
            for i in range(5):
                b.box(F, (WA + 0.06, gy - 0.28, F0 + 0.25 + i * 0.07), (WA + 0.072, gy + 0.28, F0 + 0.29 + i * 0.07), skip='x')
        # boys: white tiles, two toilets at the back, two urinals, a counter with two basins and a mirror
        TH = F0 + 2.1
        shade = lambda: R.choice(['#EEF2F1', '#E8EDEC', '#F3F5F4'])
        xs, ys, zs = brk(XW, WA - 0.12, 0.45), brk(-7.0, YM, 0.45), brk(F0, TH, 0.35)
        for k in range(len(zs) - 1):
            z0, z1 = zs[k], zs[k + 1]
            for i in range(len(xs) - 1):
                for y, f in ((-7.0 + 0.006, 1), (YM - 0.006, -1)):
                    with b.c(shade()):
                        b.quad(F, (xs[i], y, z0), (xs[i + 1], y, z0), (xs[i + 1], y, z1), (xs[i], y, z1), face=(0, f, 0))
        xf, mid = XW + 1.35, (-7.0 + YM) / 2
        with b.c('#E4E9E8'):
            b.box(F, (xf - 0.05, -7.0, F0), (xf, YM, TH), skip='zyY')
            b.box(F, (XW, -7.0, TH - 0.02), (xf, YM, TH), skip='xzyY')
        for (yc, c) in ((mid - 0.78, '#3F8C5A'), (mid + 0.78, '#C4281C')):
            with b.c('#D8CDB0'):
                b.box(F, (xf, yc - 0.38, F0 + 0.1), (xf + 0.022, yc + 0.38, F0 + 1.95), skip='x')
            with b.c(c):
                b.box(F, (xf + 0.022, yc + 0.24, F0 + 1.02), (xf + 0.034, yc + 0.32, F0 + 1.1), skip='x')
        b.collider_box(((XW + xf) / 2, mid, F0 + 1.05), ((xf - XW) / 2, (YM + 7.0) / 2, 1.05), name='stalls')
        bx0, bx1 = -16.05, -14.6
        with b.c('#26272A'):
            b.box(F, (bx0, YM - 0.5, F0 + 0.8), (bx1, YM, F0 + 0.85), skip='Y')
        with b.c('#DCE2E1'):
            for x in (bx0, bx1 - 0.05):
                b.box(F, (x, YM - 0.46, F0), (x + 0.05, YM, F0 + 0.8), skip='zZY')
        for x in (-15.68, -14.98):
            with b.c('#F4F4F0'):
                b.cyl(F, (x, YM - 0.27), 0.19, F0 + 0.85, F0 + 0.865, 12)
            with b.c('#AEB9BE'):
                b.cyl(F, (x, YM - 0.27), 0.14, F0 + 0.865, F0 + 0.868, 12)
            with b.c(steel):
                b.box(F, (x - 0.015, YM - 0.08, F0 + 0.85), (x + 0.015, YM - 0.05, F0 + 1.0), skip='z')
                b.box(F, (x - 0.015, YM - 0.2, F0 + 0.98), (x + 0.015, YM - 0.05, F0 + 1.0))
        with b.c('#3A3A3E'):
            b.box(F, (bx0 + 0.05, YM - 0.03, F0 + 1.1), (bx1 - 0.05, YM - 0.006, F0 + 1.9), skip='Y')
        with b.c('#B9CBD2'):
            b.quad(F, (bx0 + 0.09, YM - 0.032, F0 + 1.14), (bx1 - 0.09, YM - 0.032, F0 + 1.14), (bx1 - 0.09, YM - 0.032, F0 + 1.86), (bx0 + 0.09, YM - 0.032, F0 + 1.86), face=(0, -1, 0))
        b.collider_box(((bx0 + bx1) / 2, YM - 0.25, F0 + 0.43), ((bx1 - bx0) / 2, 0.25, 0.43), name='basin')
        for x in (-15.85, -15.25 - 0.1):                          # behind the open door leaf there is no room for more
            with b.c('#F2F2EE'):
                b.box(F, (x - 0.16, -7.0, F0 + 0.55), (x + 0.16, -6.7, F0 + 1.15), skip='y')
            with b.c('#CDD4D5'):
                b.quad(F, (x - 0.11, -6.697, F0 + 0.62), (x + 0.11, -6.697, F0 + 0.62), (x + 0.11, -6.697, F0 + 1.08), (x - 0.11, -6.697, F0 + 1.08), face=(0, 1, 0))
            b.collider_box((x, -6.85, F0 + 0.6), (0.16, 0.15, 0.6), name='urinal')
        # the steel water cooler at the end of the passage, two taps, a drip tray, blue top
        cy = YE - 0.02
        with b.c('#5F656A'):
            b.box(F, (xm - 0.4, cy - 0.5, F0), (xm + 0.4, cy, F0 + 0.1), skip='zY')
        with b.c('#C3C9CC'):
            b.box(F, (xm - 0.45, cy - 0.55, F0 + 0.1), (xm + 0.45, cy, F0 + 1.3), skip='Y')
        with b.c('#2F6FB7'):
            b.box(F, (xm - 0.45, cy - 0.552, F0 + 1.3), (xm + 0.45, cy, F0 + 1.42), skip='zY')
        with b.c(steel):
            b.box(F, (xm - 0.4, cy - 0.75, F0 + 0.68), (xm + 0.4, cy - 0.55, F0 + 0.73), skip='Y')
        for x, c in ((xm - 0.2, '#2F6FB7'), (xm + 0.2, '#C4281C')):
            with b.c('#6E7478'):
                b.box(F, (x - 0.018, cy - 0.65, F0 + 1.0), (x + 0.018, cy - 0.55, F0 + 1.035), skip='Y')
            with b.c(c):
                b.box(F, (x - 0.025, cy - 0.66, F0 + 0.94), (x + 0.025, cy - 0.62, F0 + 1.0))
        b.collider_box((xm, cy - 0.32, F0 + 0.71), (0.45, 0.34, 0.71), name='cooler')
        for y in (-5.6, -2.6):
            lamp(g, xm, y, C0, 0.9, 0.3, 90)
        lamp(g, xm, -7.6, C0, 0.3, 0.3)
        lamp(g, -15.4, mid, C0, 0.9, 0.3)
        b.light('washp', (xm, -3.6, 2.9), color='#F2F4FF', power=12, range=7, always=True)
        b.light('washb', (-15.5, mid, 2.9), color='#EEF3FF', power=9, range=5, always=True)
        b.zone('wash', (WA, -7.9, F0 - 0.1), (WB, YE, C0), cam=2.4, label='Washrooms aur water cooler', place='library', quiet=True)
        b.zone('boys', (XW, -7.0, F0 - 0.1), (WA - 0.1, YM, C0), cam=1.9, label='Boys washroom', place='library', quiet=True)
        b.marker('library', 'cooler', (xm, cy - 0.75, F0 + 1.0))
        b.marker('library', 'basin', (-15.3, YM - 0.5, F0 + 1.0))
        b.marker('library', 'girls', (WA + 0.1, gy, F0 + 1.1))
        b.marker('sound', 'cooler', (xm, cy - 0.3, F0 + 0.6), 0, kind='fridge', radius=4.5)
    green = dict(fg='#FFFFFF', bg='#1E5A46')
    decal('washsign', (xm, YD - 0.075, F0 + 2.36), -90, 0.95, 0.2, 'sign', 'WASHROOMS', **green)
    decal('boys', (WA + 0.02, -5.4, F0 + 2.34), 0, 0.62, 0.2, 'sign', 'BOYS', fg='#FFFFFF', bg='#1C4E8A')
    decal('girls', (WA + 0.02, gy, F0 + 2.34), 0, 0.62, 0.2, 'sign', 'GIRLS', fg='#FFFFFF', bg='#A32F5B')
    decal('water', (xm, YE - 0.02, F0 + 1.85), -90, 0.95, 0.2, 'sign', 'DRINKING WATER', fg='#FFFFFF', bg='#1C4E8A')


def furnish_hall():
    g = HALL
    k = 0
    with b.into(g):
        # the big angled tables of the nave
        rows = [(-17.4, 90), (-14.4, 78), (-9.2, 102), (-6.2, 90)]
        for (x, a) in rows:
            for j in range(4):
                y = -15.75 - j * 3.35
                tp = 0.45 if abs(a - 90) > 1 else 0.0
                table(x + R.uniform(-0.1, 0.1), y, F0, a if j % 2 == 0 else a + 180, 2.35, 1.1, tp, (2, 2, 0, 0), seats=(0, 3) if j % 2 == 0 else (1,), name=f'h{k}')
                desk_things(x, y + 0.4, F0)
                if R.random() < 0.6:
                    desk_things(x, y - 0.5, F0)
                k += 1
        for y in (-16.4, -22.6):            # low double reading stands with sloped dark tops in the middle aisle
            with b.at((XM, y, F0)):
                with b.c(TABLE):
                    b.box(W, (-0.42, -0.95, 0), (0.42, -0.9, 1.12), skip='z'); b.box(W, (-0.42, 0.9, 0), (0.42, 0.95, 1.12), skip='z')
                with b.c(DARK):
                    for s in (-1, 1):
                        b.quad(F, (s * 0.4, -0.9, 0.86), (s * 0.4, 0.9, 0.86), (0, 0.9, 1.12), (0, -0.9, 1.12), face=(s, 0, 2))
                        b.quad(F, (s * 0.4, -0.9, 0), (s * 0.4, 0.9, 0), (s * 0.4, 0.9, 0.86), (s * 0.4, -0.9, 0.86), face=(s, 0, 0))
                b.collider_box((0, 0, 0.56), (0.42, 0.95, 0.56), name='stand')
        # stacks: east aisle in rows, a line under the south windows
        for i in range(8):
            rack(1.75, -29.6 + i * 2.0, F0, 0, 3.4)
            if i < 7:
                rack(-2.55, -28.6 + i * 2.0, F0, 0, 3.4)
        for x in (-2.0, 1.2):
            rack(x, HY0 + 0.24, F0, 0, 2.0, double=False)
        # the wall across the passage: a book display, two cream doors, a notice board
        rack(-16.2, HY1 - 0.24, F0, 180, 2.4, double=False, h=1.5, levels=4)
        for x in (-10.9,):
            with b.c('#D9CFB8'):
                b.box(F, (x - 0.55, HY1 - 0.15, F0), (x + 0.55, HY1 - 0.1, F0 + 2.2), skip='Yz')
            with b.c('#F2EBDA'):
                b.box(F, (x - 0.47, HY1 - 0.17, F0 + 0.02), (x + 0.47, HY1 - 0.15, F0 + 2.12), skip='Yz')
            with b.c('#5B5B5B'):
                b.box(F, (x + 0.34, HY1 - 0.23, F0 + 1.0), (x + 0.42, HY1 - 0.17, F0 + 1.04))
        # north aisle: tables, round table, sofas under the corridor side
        for (x, y) in ((-17.0, -30.2), (-6.6, -30.2)):
            table(x, y, F0, 0, 2.2, 1.0, 0, (2, 2, 0, 0), seats=(0,), name=f'hs{int(-x)}')
            desk_things(x, y, F0)
        tub(-20.2, -25.2, F0, -90, '#23262B'); tub(-20.2, -27.0, F0, -90, '#8E4A2A')
        for (x, y, r) in ((-14.6, -30.9, -30), (-9.0, -30.9, 30), (-4.9, -14.3, 140)):
            standfan(x, y, F0, r)
        plant(-20.4, -31.7, F0); plant(3.1, -8.7, F0)
        # mezzanine: study tables and shelves
        for (x, y, a) in ((-18.9, -16.0, 90), (-18.9, -20.4, 90), (-18.9, -24.8, 90), (1.7, -16.0, 90), (1.7, -20.4, 90), (1.7, -24.8, 90),
                          (-13.4, -30.3, 0), (-8.1, -30.3, 0), (-2.8, -30.3, 0), (-13.4, -10.3, 0), (-7.4, -10.3, 0)):
            table(x, y, F1, a, 2.1, 1.0, 0, (2, 2, 0, 0), seats=(1,), name=f'm{k}')
            if R.random() < 0.7:
                desk_things(x, y, F1)
            k += 1
        for i in range(6):
            rack(-2.9, -27.0 + i * 2.5, F1, 0, 3.4)
        rack(HX1 - 0.18, -20.4, F1, 90, 12.0, double=False)
        rack(-1.2, HY1 - 0.18, F1, 180, 6.0, double=False)
        for i in range(5):                   # tube lights
            y = -29.5 + i * 4.6
            for x in (-18.9, -4.6, -0.4):
                lamp(g, x, y, C0, 1.2, 0.3, 90); lamp(g, x, y, C1, 1.2, 0.3, 90)
        for x in (-13, -8.1, -3.2):
            for y in (-30.3, -10.5):
                lamp(g, x, y, C0, 1.2, 0.3)
        with b.c('#D5D0C4'):                 # light rails under the ridge
            for x in (XM - 2.6, XM + 2.6):
                b.tube(F, (x, HY0 + 1, 8.6), (x, HY1 - 1, 8.6), 0.02, 5)
        for x in (XM - 2.6, XM + 2.6):
            for i in range(5):
                y = -29.5 + i * 4.6
                lamp(g, x, y, 8.6, 0.24, 1.2)
        for nme, x, y, z, pw in (('h1', -11.8, -17, 6.8, 34), ('h2', -11.8, -25, 6.8, 34), ('hstack', -0.4, -21, 3.0, 18), ('hm', -14, -10.6, 3.1, 18)):
            b.light(nme, (x, y, z), color='#F2F4FF', power=pw, range=17, always=True)
        for nme, x, y in (('hp1', -11, -18), ('hp2', -3, -24)):
            b.marker('sound', nme, (x, y, 1.3), 0, kind='pages', radius=9)
        b.marker('sound', 'hfan', (-15.3, -12.2, 1.6), 0, kind='fan', radius=7)
        b.marker('sound', 'hac', (-8, -20, 5), 0, kind='ac', radius=18)
        b.npc('hsleeper', (-15.1, -18.95, F0), look=0, role='student', pose='sleep', line='Zzz... slide 47... zzz', prop='book')
        b.npc('hlaptop', (-10.0, -22.55, F0), look=0, role='student', pose='sit', line='Code chal gaya. Mat poochho kaise.')
        b.npc('hshelf', (1.75, -24.6, F0), look=90, role='student', pose='stand', line='Sedra Smith ki aakhri copy... mil gayi!')
        b.npc('hwalk', (-19.6, -15.0, F0), look=-90, role='student', pose='walk', line='Psst, chai? Food King. Paanch minute.')
        b.zone('hall', (HX0, HY0, F0 - 0.1), (HX1, HY1, 11.0), cam=3.8, label='Reading hall', place='library', quiet=True)
    decal('hallpic', (XM, HY0 + 0.16, F0 + 1.45), 90, 3.3, 2.0, 'bigface')
    with b.into(g), b.c('#17181A'):
        b.box(F, (XM - 1.72, HY0 + 0.1, F0 + 0.4), (XM + 1.72, HY0 + 0.15, F0 + 2.5), skip='y')
    decal('hclock', (VX0 + 0.07, -20.9, 3.55), 0, 0.42, 0.42, 'clock')
    decal('silence', (HX0 + 0.13, -17.0, F0 + 1.9), 0, 0.9, 0.55, 'sign', 'SILENCE|PLEASE', fg='#FFFFFF', bg='#1E7A5C')
    decal('hboard', (-8.6, HY1 - 0.12, F0 + 1.65), -90, 1.5, 0.95, 'sign', 'NEW|ARRIVALS', fg='#FFFFFF', bg='#8C1B2C')
    decal('hsec1', (-4.6, -19.6, 2.92), 180, 1.3, 0.4, 'section', 'MECHANICAL ENGG|ELECTRICAL ENGG|ELECTRONIC ENGG', double=1)
    decal('hsec2', (-4.6, -25.6, 2.92), 180, 1.3, 0.45, 'section', 'MANAGEMENT|CHEMICAL ENGG|LITERATURE|FICTION', double=1)
    decal('lounge', (HX0 + 0.13, -22.25, F0 + 2.78), 0, 1.3, 0.3, 'sign', 'READING LOUNGE', fg='#FFFFFF', bg='#1E7A5C')


# ================================================================================================ lounge
def lounge(sp):
    g = HALL
    x0, x1, y0, y1 = -42.9, -30.5, -7.98, 0.9
    zb, zt = 3.75, 4.4
    # carpet: woven rectangles in brown and beige
    pal = ['#B49A6C', '#8E7048', '#C4AB7C', '#6E5334', '#A58A5E', '#7E6340', '#BBA274']
    n, m = 21, 16
    dx, dy = (x1 - x0) / n, (y1 - y0) / m
    with b.into(g):
        for i in range(n):
            for j in range(m):
                c0 = pal[(i * 2 + j * 3 + (i // 2) * (j // 3)) % len(pal)]
                X0, Y0 = x0 + i * dx, y0 + j * dy
                vert = (i + j) % 2
                for k in range(3):            # three fading stripes per tile
                    with b.c(tuple(q * (0.86 + 0.13 * k) for q in lin(c0))):
                        if vert:
                            b.quad(FB, (X0 + dx * k / 3, Y0, F0), (X0 + dx * (k + 1) / 3, Y0, F0), (X0 + dx * (k + 1) / 3, Y0 + dy, F0), (X0 + dx * k / 3, Y0 + dy, F0), face=(0, 0, 1))
                        else:
                            b.quad(FB, (X0, Y0 + dy * k / 3, F0), (X0 + dx, Y0 + dy * k / 3, F0), (X0 + dx, Y0 + dy * (k + 1) / 3, F0), (X0, Y0 + dy * (k + 1) / 3, F0), face=(0, 0, 1))
        # waffle ceiling: tapered coffers, some of them skylights
        ax0, ax1, ay0, ay1 = x0 + 1.3, x1 - 0.3, y0 + 1.35, y1 - 0.5
        nx, ny = 9, 6
        cx, cy = (ax1 - ax0) / nx, (ay1 - ay0) / ny
        for i in range(nx):
            for j in range(ny):
                a0, a1, c0, c1 = ax0 + i * cx, ax0 + (i + 1) * cx, ay0 + j * cy, ay0 + (j + 1) * cy
                o = [(a0, c0), (a1, c0), (a1, c1), (a0, c1)]
                t = [(a0 + 0.08, c0 + 0.08), (a1 - 0.08, c0 + 0.08), (a1 - 0.08, c1 - 0.08), (a0 + 0.08, c1 - 0.08)]
                u = [(a0 + 0.3, c0 + 0.28), (a1 - 0.3, c0 + 0.28), (a1 - 0.3, c1 - 0.28), (a0 + 0.3, c1 - 0.28)]
                sky = (i % 3 == 1 and j % 3 == 1)
                mid = ((a0 + a1) / 2, (c0 + c1) / 2)
                for k in range(4):
                    k2 = (k + 1) % 4
                    e = ((o[k][0] + o[k2][0]) / 2, (o[k][1] + o[k2][1]) / 2)
                    with b.c('#EDE7DA'):
                        b.quad(P, (*o[k], zb), (*o[k2], zb), (*t[k2], zb), (*t[k], zb), face=(0, 0, -1))
                    with b.c('#DDD5C6'):
                        b.quad(P, (*t[k], zb), (*t[k2], zb), (*u[k2], zt), (*u[k], zt), face=(mid[0] - e[0], mid[1] - e[1], -0.4))
                if sky:
                    b.poly(E, [(*p, zt) for p in u], face=(0, 0, -1))
                else:
                    with b.c('#CFC7B6'):
                        b.poly(P, [(*p, zt) for p in u], face=(0, 0, -1))
        # lowered margin with the brown grille line
        with b.c(WHITE):
            for (a, c, d, e) in ((x0, y0, ax0, y1), (ax1, y0, x1, y1), (ax0, y0, ax1, ay0), (ax0, ay1, ax1, y1)):
                b.quad(P, (a, c, 3.05), (d, c, 3.05), (d, e, 3.05), (a, e, 3.05), face=(0, 0, -1))
            for (p, q, f) in (((ax0, ay0), (ax0, ay1), (1, 0, 0)), ((ax1, ay0), (ax1, ay1), (-1, 0, 0)), ((ax0, ay0), (ax1, ay0), (0, 1, 0)), ((ax0, ay1), (ax1, ay1), (0, -1, 0))):
                b.quad(P, (*p, 3.2), (*q, 3.2), (*q, zb), (*p, zb), face=f)
                with b.c('#6E5647'):
                    b.quad(F, (*p, 3.05), (*q, 3.05), (*q, 3.2), (*p, 3.2), face=f)
    for z, h in ((0.1, 0.35), (4.6, 0.2)):
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z), ((x1 - x0) / 2, (y1 - y0) / 2 + 0.1, h), name='lounge')
    PF, L, holes = sp['LN']
    wall(PF, brk(6.0, -24.35 - x0, 2.6), F0, 3.1, holes, 0.25, front=(g, P, '#EFE6CF'), reveal=(g, P, WALL), collide=False)
    Q, Lq = line((x0, y1), (x0, y0))
    wall(Q, brk(0, Lq, 2.6), F0, 3.5, (), 0.2, front=(g, P, '#EFE6CF'), name='lounw')
    # stone-clad niches in dark frames on the west wall
    def niche(x, y, w, rot, nm):
        with b.into(g), b.at((x, y, F0), rot):      # local +Y looks into the room
            with b.c('#3E261C'):
                for (a, c, d, e) in ((-w / 2 - 0.1, 0.1, -w / 2, 2.45), (w / 2, 0.1, w / 2 + 0.1, 2.45), (-w / 2 - 0.1, 2.35, w / 2 + 0.1, 2.45), (-w / 2 - 0.1, 0.05, w / 2 + 0.1, 0.18)):
                    b.box(W, (a, 0, c), (d, 0.13, e), skip='y')
            z = 0.18
            while z < 2.33:
                h = min(R.uniform(0.07, 0.13), 2.35 - z)
                x_ = -w / 2
                while x_ < w / 2 - 0.01:
                    l = min(R.uniform(0.16, 0.42), w / 2 - x_)
                    dd = R.uniform(0.02, 0.075)
                    with b.c(R.choice(['#9C7E62', '#B49678', '#86694F', '#A98B6D', '#C2A98C', '#7A614B']), 0.08):
                        b.box(P, (x_, 0, z), (x_ + l - 0.008, dd, z + h - 0.008), skip='yxX' if dd < 0.03 else 'y')
                    x_ += l
                z += h
            for i in range(3):
                with b.c('#22242A'):
                    b.box(F, (-0.75 + i * 0.55, 0.07, 1.25 + 0.14 * (i % 2)), (-0.38 + i * 0.55, 0.095, 1.55 + 0.14 * (i % 2)), skip='y')
                # small framed landscapes: sky, a hill line, a field
                fx, fz = -0.72 + i * 0.55, 1.28 + 0.14 * (i % 2)
                sky, hill, field = (('#C9D3D6', '#6F7F78', '#A79C72'), ('#E3CFA6', '#8A5B44', '#5E6B4A'), ('#9DB4C4', '#4C6272', '#7D8C6A'))[i]
                for col, lo_, hi_ in ((sky, 0.11, 0.24), (field, 0.0, 0.07)):
                    with b.c(col, 0):
                        b.quad(F, (fx, 0.097, fz + lo_), (fx + 0.31, 0.097, fz + lo_), (fx + 0.31, 0.097, fz + hi_), (fx, 0.097, fz + hi_), face=(0, 1, 0))
                with b.c(hill, 0):
                    b.quad(F, (fx, 0.097, fz + 0.07), (fx + 0.31, 0.097, fz + 0.07), (fx + 0.31, 0.097, fz + 0.11), (fx, 0.097, fz + 0.11), face=(0, 1, 0))
                    b.poly(F, [(fx + 0.04, 0.0985, fz + 0.11), (fx + 0.27, 0.0985, fz + 0.11), (fx + 0.13 + 0.05 * i, 0.0985, fz + 0.185)], face=(0, 1, 0))
    niche(x0 + 0.1, -5.5, 2.9, -90, 'a'); niche(x0 + 0.1, -1.7, 2.9, -90, 'b')
    decal('jungle', (-36.6, y1 - 0.06, F0 + 1.45), -90, 3.9, 2.1, 'jungle')
    with b.into(g), b.c('#3E261C'):
        for (a, c, d, e) in ((-38.67, 0.3, -38.55, 2.6), (-34.65, 0.3, -34.53, 2.6), (-38.67, 0.3, -34.53, 0.4), (-38.67, 2.5, -34.53, 2.6)):
            b.box(W, (a, y1 - 0.12, F0 + c), (d, y1 + 0.02, F0 + e), skip='Y')
    # glass partition to the reading hall
    def partition(p, q, gapu=None):
        Q, Lq = line(p, q)
        us = brk(0, Lq, 1.35)
        an = math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
        with b.into(g), b.at((*p, F0), an):
            for i in range(len(us) - 1):
                a, c = us[i], us[i + 1]
                if gapu and gapu[0] < (a + c) / 2 < gapu[1]:
                    with b.c('#EFEADC'):
                        b.box(P, (a, -0.03, 2.3), (c, 0.03, 2.6), skip='xX')
                    b.collider_box(((a + c) / 2, 0, 2.6), ((c - a) / 2, 0.04, 0.3), name='gp')
                    continue
                with b.c('#EFEADC'):
                    b.box(P, (a, -0.03, 0), (c, 0.03, 0.95), skip='xXz')
                    b.box(P, (a, -0.03, 1.95), (c, 0.03, 2.6), skip='xX')
                with b.c('#F6F3EA'):
                    for x in (a, c):
                        b.box(F, (x - 0.035, -0.045, 0), (x + 0.035, 0.045, 2.6), skip='zZ')
                    b.box(F, (a, -0.045, 0.93), (c, 0.045, 0.99), skip='xX'); b.box(F, (a, -0.045, 1.93), (c, 0.045, 1.99), skip='xX')
                b.quad(G, (a, 0, 0.99), (c, 0, 0.99), (c, 0, 1.93), (a, 0, 1.93))
                b.collider_box(((a + c) / 2, 0, 1.3), ((c - a) / 2, 0.05, 1.3), name='gp')
    partition((-42.3, -8.1), (-30.4, -8.1), gapu=(9.3, 10.6))
    with b.into(g):
        # seating
        sofa(-41.0, y0 + 0.75, F0, 0, 1.75)
        sofa(-38.0, y0 + 0.75, F0, 0, 0.95); sofa(-36.3, y0 + 0.75, F0, 0, 1.75)
        coffee(-36.4, y0 + 1.95, F0, 0)
        sofa(-42.05, -3.4, F0, -90, 1.75); sofa(-42.05, -1.4, F0, -90, 0.95)
        coffee(-40.75, -3.2, F0, 90)
        sofa(-31.35, -3.9, F0, 90, 1.75)
        sofa(-38.3, y1 - 0.7, F0, 180, 1.75); sofa(-34.9, y1 - 0.7, F0, 180, 0.95)
        coffee(-38.2, y1 - 1.9, F0, 0)
        for (x, y, r, c) in ((-34.5, -3.5, 60, '#6FB12C'), (-36.1, -2.1, 190, '#25282D'), (-33.8, -1.9, 130, '#DD4A1C'), (-38.5, -4.6, 20, '#DD4A1C'), (-31.3, -0.2, 130, '#7A241C')):
            tub(x, y, F0, r, c)
        with b.at((-35.1, -2.75, F0)):
            with b.c('#4A4C50'):
                b.cyl(F, (0, 0), 0.05, 0, 0.62, 8, cap=False)
            with b.c('#2A2D31'):
                b.cyl(F, (0, 0), 0.42, 0.62, 0.65, 18)
                b.cyl(F, (0, 0), 0.24, 0, 0.03, 14)
            b.collider_cyl((0, 0, 0.32), 0.38, 0.32, name='rt')
        plant(-42.4, y0 + 0.5, F0, 1.2); plant(-32.6, y1 - 0.5, F0, 1.2)
        for i, (x, y) in enumerate(((-39.6, -1.6), (-39.6, -5.4), (-33.9, -1.6), (-33.9, -5.4))):
            b.fan(f'lounge{i}', (x, y, zt - 0.02), F_BL, F_BL, radius=0.62, drop=0.95, speed=6.5)
        for (x, y) in ((-42.3, 0.0), (-42.3, -5.6), (-37, -7.35), (-32.4, -7.35)):
            lamp(g, x, y, 3.05, 0.3, 0.3)
        b.light('lounge', (-36.7, -3.4, 3.4), color='#FFF0D8', power=26, range=13, always=True)
        b.marker('sound', 'loungefan', (-36.7, -3.4, 3.2), 0, kind='fan', radius=9)
        b.npc('lounge1', (-36.65, y0 + 0.78, F0), look=90, role='student', pose='sit', line='Yeh sofa free tha? Aaj din accha hai.')
        b.npc('lounge2', (-42.0, -3.7, F0), look=0, role='student', pose='sit', line='Akhbaar padh raha hoon. Matlab memes.')
        for nm, x, y, lk in (('s1', -35.9, y0 + 0.8, 90), ('s2', -31.3, -3.5, 180), ('s3', -38.7, y1 - 0.75, -90)):
            b.seat(f'lounge_{nm}', (x, y, F0), look=lk, kind='sofa', h=0.46)
        b.zone('lounge', (x0, y0, F0 - 0.1), (x1, y1, 4.4), cam=3.2, label='Reading lounge', place='library', quiet=True)


def carrel(x, y, z):
    """Internet cubicle: pale desk, orange screens, a monitor."""
    with b.at((x, y, z)):
        with b.c(TABLE):
            b.box(W, (-0.6, -0.32, 0.71), (0.6, 0.32, 0.75))
        with b.c(DARK):
            for s in (-0.57, 0.57):
                b.box(F, (s - 0.02, -0.3, 0), (s + 0.02, 0.3, 0.71), skip='zZ')
        with b.c('#D65A22'):
            b.box(F, (-0.62, 0.32, 0.45), (0.62, 0.36, 1.2))
            for s in (-0.62, 0.6):
                b.box(F, (s - 0.01, -0.2, 0.75), (s + 0.02, 0.32, 1.2), skip='z')
        with b.c('#141518'):
            b.box(F, (-0.24, 0.1, 0.85), (0.24, 0.14, 1.15)); b.box(F, (-0.1, 0.05, 0.75), (0.1, 0.2, 0.765)); b.box(F, (-0.02, 0.12, 0.76), (0.02, 0.15, 0.86))
            b.box(F, (-0.2, -0.17, 0.75), (0.2, -0.04, 0.768), skip='z')
        with b.c('#5E86A8'):
            b.quad(F, (-0.22, 0.098, 0.87), (0.22, 0.098, 0.87), (0.22, 0.098, 1.13), (-0.22, 0.098, 1.13), face=(0, -1, 0))
        chair(0, -0.55, 0)
        b.collider_box((0, 0.02, 0.6), (0.62, 0.34, 0.6), name='carrel')
        b.collider_box((0, -0.55, 0.43), (0.18, 0.18, 0.43), name='chair')


F_BL = b.mat('metal_fanlib', '#E6E1D4', rough=0.5)


# ================================================================================================ output
AO_RAYS, AO_DIST = 12, 1.9


def bake_ao():
    """Vertex ambient occlusion: darkens the vertex colours in corners, under tables, between shelves."""
    verts, faces = [], []
    jobs = []
    for o in b.objs:
        if o.name.startswith(('DOOR_', 'ANIM_')):
            continue
        for m, (v, f, _) in o.buckets.items():
            if m in (XG, G, GF, E, XE, XP, E_SKY):
                continue
            base = len(verts)
            verts.extend(v)
            faces.extend(tuple(base + i for i in q) for q in f)
            if m in VC:
                jobs.append((o, m, v, f))
    tree = BVHTree.FromPolygons(verts, faces)
    dirs = []
    for i in range(AO_RAYS):                 # cosine-weighted spiral
        u = (i + 0.5) / AO_RAYS
        r, a = math.sqrt(u), i * 2.39996
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - u)))
    cache = {}
    for o, m, v, f in jobs:
        cols = b.vcol[(id(o), m)]
        assert len(cols) == len(v), (o.name, m, len(cols), len(v))
        for q in f:
            P_ = [Vector(v[i]) for i in q]
            n = (P_[1] - P_[0]).cross(P_[2] - P_[0])
            if n.length < 1e-10:
                n = (P_[2] - P_[0]).cross(P_[-1] - P_[0])
            if n.length < 1e-10:
                continue
            n.normalize()
            c = sum(P_, Vector()) / len(P_)
            small = max((p - c).length for p in P_) < 0.16
            up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
            tx = n.cross(up).normalized(); ty = n.cross(tx)
            def ao(p):
                k = (round(p.x * 20), round(p.y * 20), round(p.z * 20), round(n.x * 3), round(n.y * 3), round(n.z * 3))
                r = cache.get(k)
                if r is None:
                    s = 0.0
                    for dx, dy, dz in dirs:
                        hit = tree.ray_cast(p, tx * dx + ty * dy + n * dz, AO_DIST)
                        if hit[0] is not None:
                            s += 1 - hit[3] / AO_DIST
                    r = cache[k] = 1 - 0.62 * s / AO_RAYS
                return r
            if small:                      # books, slats, chips: one sample per face
                a = ao(c + n * 0.02)
                for i in q:
                    cols[i] = tuple(x * a for x in cols[i])
            else:
                for i, p in zip(q, P_):
                    d = c - p
                    a = ao(p + d * min(0.35, 0.05 / max(d.length, 1e-3)) + n * 0.02)
                    cols[i] = tuple(x * a for x in cols[i])
    print('[ao] samples', len(cache))


def write():
    b.finish()
    for o in b.objs:
        base = 'ROOT' if o is b.root else o.name
        for m in o.buckets:
            if m not in VC:
                continue
            me = bpy.data.objects[f'{base}__{m}'].data
            cols = b.vcol[(id(o), m)]
            assert len(me.vertices) == len(cols)
            at = me.color_attributes.new(name='Color', type='BYTE_COLOR', domain='POINT')
            at.data.foreach_set('color', [x for c in cols for x in (*c, 1.0)])
            me.color_attributes.active_color = at
    for i, tri in enumerate(CORNERS):          # chamfer corners of the galleries: exact collision prisms
        me = bpy.data.meshes.new(f'COL_mesh_corner{i}')
        v = [(*p, F1) for p in tri] + [(*p, C0) for p in tri]
        me.from_pydata(v, [], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)])
        me.update()
        bpy.context.scene.collection.objects.link(bpy.data.objects.new(f'COL_mesh_corner{i}', me))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False, export_extras=True, export_cameras=False,
                              export_lights=False, export_animations=False, export_texcoords=True, export_normals=True, export_vertex_color='ACTIVE')
    root = os.path.dirname(HERE)
    print(subprocess.run(['node', os.path.join(root, 'src/plugins/library/pack.mjs'), OUT], cwd=root, check=True, capture_output=True, text=True).stdout.strip())
    print(f'[library] {b.ntri} tris, {b.ncol} colliders, {os.path.getsize(OUT) / 1e6:.2f} MB')
    per = {}
    for o in b.objs:
        for m, (v, f, _) in o.buckets.items():
            per.setdefault(o.name, []).append((m, sum(len(q) - 2 for q in f)))
    for k, v in per.items():
        print('   ', k, len(v), 'meshes', sum(n for _, n in v), 'tris', v)


import time
T0 = time.time()
front()
backs_and_roofs()
SP = rear()
strip_inside()
link(SP)
with b.at(HALL_AT, HALL_ROT):
    hall(SP)
lounge(SP)
print('[library] geometry', round(time.time() - T0, 1), 's')
bake_ao()
print('[library] ao', round(time.time() - T0, 1), 's')
write()
