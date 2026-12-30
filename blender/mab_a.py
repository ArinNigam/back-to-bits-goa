"""A wing of the Main Academic Building: the courtyard block between Ice n Spice and the B-Dome, with the Placement
Unit at its west end, the covered lower passage to the Pragati stationery shop, the way on to the cafeteria and the
workshop and lab blocks behind.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/mab_a.py

Model frame: origin = the south-west corner of the wing (outline vertex 41 of OpenStreetMap r5571281, world
171.46, -193.37), +X along the south front towards the dome (15 degrees south of east), +Y into the block.
z = 0 is the pad of the main building (62.81 m), the same as in b_dome.py and mab_c.py.

The A wing is the C wing mirrored in the dome's axis, so everything below is WRITTEN IN THE C WING'S PLAN COORDINATES
(u = depth into the block, v = along the front towards the dome) and mirrored on the way out: model X = v, Y = u.
Texts are not mirrored, but arrows on boards have to be thought out in the real, mirrored building.

Levels: the ground is flat here, so the lower floor (ZG) is at grade everywhere and level with the cafeteria.
"""
import sys, os, math, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
from bgr import _Obj
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
CAMPUS = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))
_T = CAMPUS['terrain']
_H = np.fromfile(os.path.join(ROOT, 'public/data', _T['file']), dtype=np.uint16)
OX, OZ, ANG, Y0 = 171.46, -193.37, -15.0, 62.81
_ca, _sa = math.cos(math.radians(ANG)), math.sin(math.radians(ANG))


def to_world(u, v):
    return (OX + v * _ca - u * _sa, OZ - (v * _sa + u * _ca))


def from_world(wx, wz):
    dx, dn = wx - OX, -(wz - OZ)
    return (-dx * _sa + dn * _ca, dx * _ca + dn * _sa)      # (u, v)


def gz(u, v):
    """Terrain height at a plan point, in model z."""
    wx, wz = to_world(u, v)
    fx, fz = (wx - _T['x0']) / _T['cell'], (wz - _T['z0']) / _T['cell']
    ix, iz = int(fx), int(fz)
    ax, az = fx - ix, fz - iz
    i = iz * _T['nx'] + ix
    h00, h01, h10, h11 = (float(_H[k]) * _T['scale'] + _T['min'] for k in (i, i + 1, i + _T['nx'], i + _T['nx'] + 1))
    if ax + az <= 1:
        return h00 + ax * (h01 - h00) + az * (h10 - h00) - Y0
    return h11 + (1 - ax) * (h10 - h11) + (1 - az) * (h01 - h11) - Y0


SWAP = Matrix(((0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 1)))
FLIP_X, FLIP_Y = Matrix.Diagonal((-1, 1, 1, 1)), Matrix.Diagonal((1, -1, 1, 1))


class Mirrored(Builder):
    """A Builder whose plan coordinates are mirrored on the way out. Geometry is handled by Builder.poly; collider
    boxes, markers and moving nodes get one of their own axes flipped as well, so that their rotation stays a real
    one (a box does not care, a marker keeps looking along its -Y, a door leaf keeps running along its +X)."""

    def __init__(self, name):
        super().__init__(name)
        self.stack = [SWAP]

    def _empty(self, name, matrix, props=None, display='PLAIN_AXES'):
        M = self.stack[-1] @ matrix
        if M.determinant() < 0:
            M = M @ FLIP_X
        self.empties.append((name, M, self.cur, props or {}, display))

    @contextmanager
    def obj(self, name, loc=(0, 0, 0), rot_z=0.0, **props):
        m = self.stack[-1] @ Matrix.Translation(Vector(loc)) @ rz(rot_z)
        if name.startswith(('INT_', 'DET_')):
            node, inner = Matrix.Identity(4), m
        elif m.determinant() < 0:
            node, inner = m @ FLIP_Y, FLIP_Y
        else:
            node, inner = m, Matrix.Identity(4)
        o = _Obj(name, node, self.cur, props)
        self.objs.append(o)
        prev, prev_stack = self.cur, self.stack
        self.cur, self.stack = o, [inner]
        try:
            yield o
        finally:
            self.cur, self.stack = prev, prev_stack


# ------------------------------------------------------------------------------------------------ plan
ZG, ZA, ZU, ZE = 0.6, 5.2, 9.0, 12.5      # lower floor, main floor, upper floor, eaves
ZC = ZA - 0.3                             # ceiling of the lower floor
ZB = -0.6                                 # walls go down to here
T = 0.25
SX0, SX1 = 14.2, 17.6                     # the passage (clear width between the wall and the column line)
YN = 49.5                                 # its end: the link to the dome starts here
HY = 12.0                                 # west pavilion (Placement Unit): v 0..HY
CX0, CX1, CY0, CY1 = 17.6, 48.3, 14.2, 36.9   # courtyard
VN = CY1 + 3.0                            # far edge of the dome-side verandah
NX = 21.9                                 # stair block u 17.6..NX

reset()
b = Mirrored('mab_a')
CREAM = b.mat('plaster_wing', '#E6D3C2')
BAND = b.mat('stone_band', '#7B5B5E')
BRICK = b.mat('brick_arch', '#A4574A')
TILE = b.mat('rooftile_orange', '#DA7A58', two_sided=True)
CONC = b.mat('concrete_roof', '#BDB6A9')
FLOOR = b.mat('stone_floor_grey', '#8E8F89', rough=0.35)
PANE = b.mat('metal_glazing', '#33524B', rough=0.18, metal=0.5)
WHITE = b.mat('metal_white', '#F1EEE6', rough=0.5)
GREEN = b.mat('metal_green', '#1F4A3A', rough=0.5)
WOOD = b.mat('wood_door', '#A9774B', rough=0.5)
PAVER = b.mat('paver_path', '#B9A395')
LAWN = b.mat('grass_lawn', '#7F9E45')
LEAF = b.mat('grass_leaf', '#4C7F34', two_sided=True)
TUBE = b.mat('emit_tube', '#F4F6FF', emit=1.6)
ICREAM = b.mat('plaster_int_cream', '#F1E7CF')
GLASS = b.mat('glass_window', '#9FC4D8', alpha=0.25, two_sided=True, rough=0.05)
# inside the Placement Unit and Pragati
IWHITE = WHITE
STEEL = b.mat('metal_chair', '#8B8E90', rough=0.6)
YEL = b.mat('fabric_yellow', '#F2C62B')
BLUE = b.mat('fabric_blue', '#27509E')
RED = b.mat('fabric_red', '#B4372F')

GR = dict(bg='#1F7A4D', fg='#ffffff', border='#ffffff')


# ------------------------------------------------------------------------------------------------ helpers (as mab_c.py)
def box(m, x0, y0, z0, x1, y1, z1, c=False, skip='', **k):
    b.box(m, (x0, y0, z0), (x1, y1, z1), collide=c, skip=skip, **k)


def solid(x0, y0, z0, x1, y1, z1, name='c'):
    """Collider only, in pieces no longer than about 24 m."""
    nx, ny = max(1, math.ceil(abs(x1 - x0) / 24)), max(1, math.ceil(abs(y1 - y0) / 24))
    for i in range(nx):
        for j in range(ny):
            xa, xb = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            ya, yb = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            b.collider_box(((xa + xb) / 2, (ya + yb) / 2, (z0 + z1) / 2), ((xb - xa) / 2, (yb - ya) / 2, (z1 - z0) / 2), name=name)


def mass(m, x0, y0, z0, x1, y1, z1, skip='zZ', name='mass'):
    box(m, x0, y0, z0, x1, y1, z1, skip=skip)
    solid(x0, y0, z0, x1, y1, z1, name)


def W(s, w, z0=0.0, z1=2.1, kind='door'):
    return dict(s=s, w=w, z0=z0, z1=z1, kind=kind)


def win(p, look, w, z0, z1, mull=1, trans=1, arch=0.0, pane=None):
    """A window drawn on a wall face at plan point p, the wall facing `look` degrees. arch = rise of a round head."""
    f, pr = 0.07, 0.06
    with b.at((p[0], p[1], 0), look + 90):
        if arch:
            n = 8
            pts = [(-w / 2, -0.03, z0), (w / 2, -0.03, z0)] + [(w / 2 * math.cos(math.pi * i / n), -0.03, z1 + arch * math.sin(math.pi * i / n)) for i in range(n + 1)]
            b.poly(pane or PANE, pts, face=(0, -1, 0))
            for i in range(n):
                a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
                q = [((w / 2 + e) * math.cos(a), -pr, z1 + (arch + e) * math.sin(a)) for a, e in ((a0, 0), (a1, 0), (a1, f), (a0, f))]
                b.poly(WHITE, q, face=(0, -1, 0))
        else:
            b.quad(pane or PANE, (-w / 2, -0.03, z0), (w / 2, -0.03, z0), (w / 2, -0.03, z1), (-w / 2, -0.03, z1))
            b.box(WHITE, (-w / 2 - f, -pr, z1), (w / 2 + f, 0, z1 + f), skip='Y')
        b.box(WHITE, (-w / 2 - f, -pr - 0.03, z0 - f), (w / 2 + f, 0, z0), skip='Y')
        for s in (-1, 1):
            b.box(WHITE, (min(s * w / 2, s * (w / 2 + f)), -pr, z0), (max(s * w / 2, s * (w / 2 + f)), 0, z1), skip='YzZ')
        for i in range(1, mull + 1):
            x = -w / 2 + w * i / (mull + 1)
            b.box(WHITE, (x - 0.025, -pr, z0), (x + 0.025, 0, z1 + arch * 0.9), skip='YzZ')
        for i in range(1, trans + 1):
            z = z0 + (z1 - z0) * i / (trans + 1)
            b.box(WHITE, (-w / 2, -pr, z - 0.025), (w / 2, 0, z + 0.025), skip='YxX')
        if arch:
            b.box(WHITE, (-w / 2, -pr, z1 - 0.03), (w / 2, 0, z1 + 0.03), skip='YxX')


def line(x0, y0, x1, y1, look, zs, h=0.15, pr=0.025, m=None):
    """Thin brown bands on a wall face."""
    L, a = math.hypot(x1 - x0, y1 - y0), look + 90
    with b.at(((x0 + x1) / 2, (y0 + y1) / 2, 0), a):
        for z in zs:
            b.box(m or BAND, (-L / 2, -pr, z), (L / 2, 0, z + h), skip='YxX')


BOARDS = 0


def board(text, p, z, look, w, h, **k):
    """Lettering: the plugin draws all of these in one mesh (src/plugins/mab/boards.ts)."""
    global BOARDS
    b.marker('board', 'b%02d' % BOARDS, (p[0], p[1], z), facing(look), text=text, w=float(w), h=float(h), **k)
    BOARDS += 1


def shut_door(p, look, z, code=None, double=False, w=1.0, h=2.15, label=True, wide=None):
    """A closed room door drawn on a wall, with its number beside it. The plugin answers when it is tried."""
    WW = w * (1.8 if double else 1)
    with b.at((p[0], p[1], 0), look + 90):
        b.box(WHITE, (-WW / 2 - 0.08, -0.07, z), (-WW / 2, 0, z + h + 0.08), skip='Yz')
        b.box(WHITE, (WW / 2, -0.07, z), (WW / 2 + 0.08, 0, z + h + 0.08), skip='Yz')
        b.box(WHITE, (-WW / 2, -0.07, z + h), (WW / 2, 0, z + h + 0.08), skip='YxX')
        b.quad(WOOD, (-WW / 2, -0.03, z), (WW / 2, -0.03, z), (WW / 2, -0.03, z + h), (-WW / 2, -0.03, z + h))
        if double:
            b.box(PANE, (-0.012, -0.036, z), (0.012, -0.03, z + h), skip='YzZ')
        for s in ((-1, 1) if double else (1,)):
            x = s * (WW / 4 if double else 0.0)
            b.quad(PANE, (x - 0.12, -0.036, z + 1.35), (x + 0.12, -0.036, z + 1.35), (x + 0.12, -0.036, z + 1.85), (x - 0.12, -0.036, z + 1.85))
            hx = s * 0.12 if double else WW / 2 - 0.14
            b.box(PANE, (hx - 0.02, -0.09, z + 0.95), (hx + 0.02, -0.03, z + 1.15), skip='Y')
    if code:
        a = math.radians(look)
        n, t = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        ww = 0.52 if len(code) < 6 else 0.95
        o = WW / 2 + 0.16 + ww / 2
        if label:
            board(code, (p[0] + t[0] * o + n[0] * 0.02, p[1] + t[1] * o + n[1] * 0.02), z + 1.7, look, ww, 0.2 if '|' not in code else 0.4)
        global CDOORS
        CDOORS += 1
        b.marker('cdoor', 'a%02d' % CDOORS, (p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, z), facing(look), room=code.replace('|', ' '))


CDOORS = 0


def tubes(x, y, z, along='x'):
    d = (0.6, 0.05) if along == 'x' else (0.05, 0.6)
    box(TUBE, x - d[0], y - d[1], z - 0.06, x + d[0], y + d[1], z - 0.005, skip='Z')


def brick_arch(p, look, inner, top, half=0.32, sides=(0.6, 0.6), z=ZG, spring=1.95, rise=1.15):
    """A red-brick arch with two white bands, 2 * inner wide, its wall going up to `top`. p = middle of the opening on
    the floor; it is walked through along `look`."""
    N = 14
    zs = z + spring
    ar = lambda v: zs + rise * math.sqrt(max(0.0, 1 - (v / inner) ** 2))
    with b.at((p[0], p[1], 0), look + 90):
        vs = [-inner + 2 * inner * i / N for i in range(N + 1)]
        for v0, v1 in zip(vs, vs[1:]):
            for s in (-1, 1):
                b.quad(BRICK, (v0, s * half, ar(v0)), (v1, s * half, ar(v1)), (v1, s * half, top), (v0, s * half, top), face=(0, s, 0))
            b.quad(BRICK, (v0, -half, ar(v0)), (v1, -half, ar(v1)), (v1, half, ar(v1)), (v0, half, ar(v0)), face=(0, 0, -1))
            for s in (-1, 1):       # white ring round the opening
                f = 1 + 0.16 / inner
                b.quad(WHITE, (v0, s * (half + 0.015), ar(v0)), (v1, s * (half + 0.015), ar(v1)), (v1 * f, s * (half + 0.015), ar(v1) + 0.16), (v0 * f, s * (half + 0.015), ar(v0) + 0.16), face=(0, s, 0))
        for s, w in ((-1, sides[0]), (1, sides[1])):
            a, c = s * inner, s * (inner + w)
            lo, hi = min(a, c), max(a, c)
            b.box(BRICK, (lo, -half, ZB), (hi, half, top), skip='z')
            for zz in (zs - 0.05, z + 0.85):
                b.box(WHITE, (lo - 0.02, -half - 0.02, zz), (hi + 0.02, half + 0.02, zz + 0.14), skip='')
            b.collider_box(((lo + hi) / 2, 0, (ZB + top) / 2), ((hi - lo) / 2, half, (top - ZB) / 2), name='arch')
        b.collider_box((0, 0, (zs + rise + top) / 2), (inner, half, max(0.05, (top - zs - rise) / 2)), name='arch_top')


def floor_slab(x0, y0, x1, y1, z, m=None, name='floor', thick=0.3, under=None):
    box(m or FLOOR, x0, y0, z - thick, x1, y1, z, skip='xXyYz')
    if under:
        b.quad(under, (x0, y0, z - thick), (x0, y1, z - thick), (x1, y1, z - thick), (x1, y0, z - thick), face=(0, 0, -1))
    solid(x0, y0, z - thick, x1, y1, z, name)


def bench(x, y, w, along, z=ZG):
    """Stone seat on two brick feet; w metres long."""
    with b.at((x, y, 0), along):
        b.box(FLOOR, (-w / 2, -0.21, z + 0.38), (w / 2, 0.21, z + 0.45))
        for s in (-1, 1):
            b.box(BRICK, (s * (w / 2 - 0.3) - 0.12, -0.17, z), (s * (w / 2 - 0.3) + 0.12, 0.17, z + 0.38), skip='zZ')
        b.collider_box((0, 0, z + 0.225), (w / 2, 0.21, 0.225), name='bench')


SEATN = 0


def bench_seats(x, y, w, along, look, z=ZG, n=2):
    global SEATN
    for i in range(n):
        t = (i + 0.5) / n * w - w / 2
        a = math.radians(along)
        b.seat('a%d' % SEATN, (x + math.cos(a) * t, y + math.sin(a) * t, z + 0.45), look=look)
        SEATN += 1


def noticeboard(p, look, w, name, title, text, lines=(), z=ZG):
    with b.at((p[0], p[1], 0), look + 90):
        b.box(GREEN, (-w / 2, -0.05, z + 1.05), (w / 2, 0, z + 2.2), skip='Y')
        b.box(WOOD, (-w / 2 - 0.05, -0.07, z + 1.0), (w / 2 + 0.05, 0, z + 1.05), skip='Y')
        b.box(WOOD, (-w / 2 - 0.05, -0.07, z + 2.2), (w / 2 + 0.05, 0, z + 2.25), skip='Y')
        n = int(w / 0.42)
        for i in range(n):
            x = -w / 2 + w * (i + 0.5) / n
            zz = z + 1.18 + 0.37 * ((i * 7) % 5) / 5
            b.quad((WHITE, ICREAM, WHITE)[i % 3], (x - 0.15, -0.056, zz), (x + 0.13, -0.056, zz), (x + 0.13, -0.056, zz + 0.42), (x - 0.15, -0.056, zz + 0.42))
    a = math.radians(look)
    b.marker('info', 'a_' + name, (p[0] + math.cos(a) * 0.6, p[1] + math.sin(a) * 0.6, z + 1.5), facing(look), title=title, text=' | '.join([text, *lines]))


def hang(x, y, z, look, text, w, h, back=None):
    """A board hung from the ceiling, read by people walking against `look`; `back` = the other side."""
    a = math.radians(look)
    nx, ny = math.cos(a) * 0.035, math.sin(a) * 0.035
    if abs(nx) < abs(ny):
        box(GREEN, x - w / 2 - 0.03, y - 0.03, z - h / 2 - 0.03, x + w / 2 + 0.03, y + 0.03, z + h / 2 + 0.03)
        pts = ((x - w / 2 + 0.1, y), (x + w / 2 - 0.1, y))
    else:
        box(GREEN, x - 0.03, y - w / 2 - 0.03, z - h / 2 - 0.03, x + 0.03, y + w / 2 + 0.03, z + h / 2 + 0.03)
        pts = ((x, y - w / 2 + 0.1), (x, y + w / 2 - 0.1))
    zt = ZC if z < ZC else ZU - 0.3
    for p in pts:
        b.tube(GREEN, (*p, z + h / 2), (*p, zt), 0.015, 4)
    board(text, (x + nx, y + ny), z, look, w, h, **GR)
    if back:
        board(back, (x - nx, y - ny), z, look + 180, w, h, **GR)


def coping(x, y0, y1, pitch, over=0.35):
    """Cream coping along the slopes of a gable that faces the forecourt, a hand above the tiles."""
    ym, t = (y0 + y1) / 2, math.tan(math.radians(pitch))
    h = (ym - y0 + over) * t
    for s in (-1, 1):
        ye = ym + s * (ym - y0 + over)
        for (xa, f) in ((x - over - 0.06, -1), (x - over + 0.3, 1)):
            b.quad(CREAM, (xa, ye, ZE - 0.2), (xa, ye, ZE + 0.18), (xa, ym, ZE + h + 0.18), (xa, ym, ZE + h - 0.25), face=(f, 0, 0))
        b.quad(CREAM, (x - over - 0.06, ye, ZE + 0.18), (x - over + 0.3, ye, ZE + 0.18), (x - over + 0.3, ym, ZE + h + 0.18), (x - over - 0.06, ym, ZE + h + 0.18), face=(0, s, 1))


# ================================================================================================
#  FLOORS
# ================================================================================================
def ground_slab(x0, y0, x1, y1):
    floor_slab(x0, y0, x1, y1, ZG, thick=0.95, name='ground')


PF = -2.7                                           # front edge of the platform before the Placement Unit
ground_slab(0, PF, 18.2, 0)                         # platform under the canopy
ground_slab(0, 0, SX0, HY)                          # Placement Unit
ground_slab(SX0, 0, SX1, YN)                        # passage
ground_slab(17.6, 11.2, 51.3, 14.2)                 # west verandah
ground_slab(48.3, 14.2, 51.3, VN)                   # far verandah
ground_slab(17.6, CY1, 48.3, VN)                    # dome-side verandah
ground_slab(17.6, VN, NX, YN)                       # stair
ground_slab(17.6, 17.6, 28.1, 29.4)                 # courtyard pavilion
ground_slab(51.3, CY1, 63.8, VN)                    # way out to the lecture theatres
box(BRICK, 0, PF - 0.03, ZB, 18.2, PF, ZG - 0.004, skip='Yz')
box(BRICK, -0.03, PF, ZB, 0, 0, ZG - 0.004, skip='Xz')
box(BRICK, 18.2, PF, ZB, 18.23, 0, ZG - 0.004, skip='xz')

ZL = ZG - 0.12                                      # courtyard lawn, a hand below the verandahs
box(LAWN, CX0, CY0, ZL - 0.3, CX1, CY1, ZL, skip='zxXyY')
solid(CX0, CY0, ZL - 0.8, CX1, CY1, ZL, 'lawn')
box(BRICK, CX0, 14.2, ZL - 0.1, CX1, 14.23, ZG - 0.004, skip='yxXz')
box(BRICK, CX0, CY1 - 0.03, ZL - 0.1, CX1, CY1, ZG - 0.004, skip='YxXz')
box(BRICK, 48.27, 14.2, ZL - 0.1, 48.3, CY1, ZG - 0.004, skip='XyYz')

# ================================================================================================
#  WEST PAVILION: the Placement Unit below, closed rooms above
# ================================================================================================
DU = 4.95                                           # middle of its entrance, seen from the lawn
b.wall(CREAM, (0, T / 2), (SX0, T / 2), ZB, ZC, t=T, name='pu_w',
       openings=[W(1.0, 1.2, ZG + 1.05 - ZB, ZG + 2.55 - ZB, 'window'), W(DU - 1.06, 2.12, ZG - ZB, ZG + 2.3 - ZB, 'gap'),
                 W(7.5, 2.5, ZG + 0.95 - ZB, ZG + 2.6 - ZB, 'window'), W(11.0, 1.8, ZG + 0.95 - ZB, ZG + 2.6 - ZB, 'window')])
for s, w, z0, z1, m in ((1.0, 1.2, 1.05, 2.55, 1), (7.5, 2.5, 0.95, 2.6, 3), (11.0, 1.8, 0.95, 2.6, 2)):
    b.window(WHITE, GLASS, (0, T / 2), s, w, ZG + z0, ZG + z1, mullions=m)
for s in (-1, 1):                                   # frame of the entrance
    box(WHITE, DU + s * 1.06 - 0.06, -0.05, ZG, DU + s * 1.06 + 0.06, T + 0.02, ZG + 2.36, skip='z')
box(WHITE, DU - 1.12, -0.05, ZG + 2.3, DU + 1.12, T + 0.02, ZG + 2.42)
b.wall(CREAM, (T / 2, 0), (T / 2, HY), ZB, ZC, t=T, name='pu_s',
       openings=[W(1.8, 2.2, ZG + 0.95 - ZB, ZG + 2.6 - ZB, 'window'), W(7.6, 2.6, ZG + 0.95 - ZB, ZG + 2.6 - ZB, 'window')])
with b.at((T / 2, 0, 0), 90):
    b.window(WHITE, GLASS, (0, 0), 1.8, 2.2, ZG + 0.95, ZG + 2.6, mullions=2)
    b.window(WHITE, GLASS, (0, 0), 7.6, 2.6, ZG + 0.95, ZG + 2.6, mullions=2)
DV = 8.0                                            # its other door, on the passage
b.wall(CREAM, (SX0 - T / 2, 0), (SX0 - T / 2, HY), ZB, ZC, t=T, name='pu_e',
       openings=[W(1.6, 2.4, ZG + 1.0 - ZB, ZG + 2.4 - ZB, 'window'), W(DV - 0.55, 1.1, ZG - ZB, ZG + 2.2 - ZB, 'gap')])
with b.at((SX0 - T / 2, 0, 0), 90):
    b.window(WHITE, GLASS, (0, 0), 1.6, 2.4, ZG + 1.0, ZG + 2.4, mullions=2)
b.wall(CREAM, (0, HY - T / 2), (SX0, HY - T / 2), ZB, ZC, t=T, name='pu_n')
mass(CREAM, 0, 0, ZC, SX0, HY, ZE, name='pu_up')
b.quad(ICREAM, (0, 0, ZC - 0.02), (0, HY, ZC - 0.02), (SX0, HY, ZC - 0.02), (SX0, 0, ZC - 0.02), face=(0, 0, -1))
box(BRICK, -0.04, 0, ZB, 0, HY, ZG + 0.05, skip='zX')
# west front above the canopy: red laterite brick with cream bands and white window boxes, cream top floor
ZK = 4.0                                            # top of the canopy
box(BRICK, 0.35, -0.06, ZK, 13.85, 0.0, 8.9, skip='Yz')
for z in (5.3, 7.75):
    box(WHITE, 0.33, -0.1, z, 13.87, -0.05, z + 0.24, skip='Y')
for u in (2.0, DU + 0.55, 9.0, 12.4):
    w = 1.75
    box(WHITE, u - w / 2 - 0.22, -0.34, 5.42, u - w / 2, 0, 7.9, skip='Y')
    box(WHITE, u + w / 2, -0.34, 5.42, u + w / 2 + 0.22, 0, 7.9, skip='Y')
    box(WHITE, u - w / 2, -0.34, 7.68, u + w / 2, 0, 7.9, skip='YxX')
    box(WHITE, u - w / 2, -0.34, 5.42, u + w / 2, 0, 5.62, skip='YxX')
    b.quad(PANE, (u - w / 2, -0.12, 5.62), (u + w / 2, -0.12, 5.62), (u + w / 2, -0.12, 7.68), (u - w / 2, -0.12, 7.68))
    for k in (1, 2):
        box(WHITE, u - w / 2 + w * k / 3 - 0.03, -0.17, 5.62, u - w / 2 + w * k / 3 + 0.03, -0.12, 7.68, skip='YzZ')
    box(WHITE, u - w / 2, -0.17, 6.95, u + w / 2, -0.12, 7.01, skip='YxX')
    win((u, 0), -90, 1.5, ZU + 0.95, ZU + 2.4, mull=1)
line(0, 0, SX0, 0, -90, (ZE - 0.35,))
for u in (10.75, 3.45):                             # air-conditioner boxes
    box(WHITE, u - 0.42, -0.45, 8.1, u + 0.42, -0.06, 8.65, skip='')
    box(PANE, u - 0.3, -0.46, 8.17, u + 0.1, -0.45, 8.58, skip='Y')
# the canopy: a thin cream slab on square posts
box(CREAM, 0.1, PF - 0.15, ZK - 0.34, 13.35, 0, ZK, skip='Y', top=CONC)
box(CREAM, 0.0, PF - 0.25, ZK - 0.1, 13.45, 0, ZK + 0.02, skip='Y', top=CONC)
solid(0.0, PF - 0.25, ZK - 0.34, 13.45, 0, ZK, 'canopy')
for u in (0.55, 2.95, 7.05, 10.2, 13.1):
    b.column(CREAM, u, PF + 0.35, ZG - 0.4, ZK - 0.3, 0.44, name='pu_post')
box(CREAM, 0.1, -0.03, 3.05, 13.35, 0, 3.12, skip='Yz')
box(WHITE, DU - 1.95, -0.2, ZK + 0.25, DU + 1.95, -0.1, ZK + 1.35)
board('PLACEMENT UNIT', (DU, -0.215), ZK + 0.8, -90, 3.8, 1.02, bg='#FBFBF8', fg='#22307F', border='#FBFBF8')
# switch cabinets to the right of the door, as in the photograph
for u0, u1, z0, z1 in ((1.0 + 1.35, 1.0 + 1.85, 1.35, 2.55), (1.0 + 1.9, 1.0 + 2.25, 1.6, 2.3)):
    box(WHITE, u0, -0.24, ZG + z0 - 0.35, u1, 0, ZG + z1 - 0.35, skip='Y')
    b.tube(PANE, ((u0 + u1) / 2, -0.1, ZG), ((u0 + u1) / 2, -0.1, ZG + z0 - 0.35), 0.03, 5)
bench(8.75, -0.55, 2.2, 0); bench_seats(8.75, -0.55, 2.2, 0, -90, n=2)
# south front, towards the forecourt
line(0, 0, 0, HY, 180, (ZA - 0.05, ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
for v, w, a in ((2.3, 0.7, 0), (6.0, 2.3, 1), (9.7, 0.7, 0)):
    win((0, v), 180, w, ZA + 1.0, ZA + 2.75, mull=3 if a else 0, trans=2)
    win((0, v), 180, w, ZU + 0.75, ZU + 2.1 if a else ZU + 2.5, mull=3 if a else 0, trans=1, arch=0.8 if a else 0)

# ---- the passage's west end: brick arch in a two-storey bay beside the Placement Unit
brick_arch(((SX0 + SX1) / 2, 0.12), -90, 1.3, ZC, half=0.34, sides=(0.4, 0.4), spring=2.0, rise=1.1)
mass(CREAM, SX0, 0, ZC, SX1 + 0.0, HY, ZU, name='pb_up')
solid(SX0, HY - 0.2, ZC, SX1, HY + 0.2, ZA, 'pb_seam')
b.quad(ICREAM, (SX0, 0.4, ZC - 0.01), (SX0, HY, ZC - 0.01), (SX1, HY, ZC - 0.01), (SX1, 0.4, ZC - 0.01), face=(0, 0, -1))
box(CONC, SX0, 0, ZU - 0.02, SX1, HY, ZU, skip='zxXyY')
box(CREAM, SX0, 0, ZU, SX1, 0.2, ZU + 0.9, skip='z')
line(SX0, 0, SX1, 0, -90, (ZA - 0.05, ZU + 0.05))
win(((SX0 + SX1) / 2, 0), -90, 2.0, ZA + 0.9, ZA + 2.7, mull=2)

# ================================================================================================
#  FRONT RANGE (rooms between the passage and the forecourt) AND THE PAVILION AT ITS DOME END
# ================================================================================================
YR0, YR1 = HY, 38.6
XR = 3.0
mass(CREAM, 4.3, YR0, ZC, SX0, YR1, ZE, skip='zZyY', name='wr_up')
mass(CREAM, XR, YR0, ZB, SX0, YR1, ZC, skip='zZyY', name='wr_low')
box(BRICK, XR - 0.04, YR0, ZB, XR, YR1, ZG + 0.05, skip='zXyY')
bay = (YR1 - YR0 - 2.4) / 6
for z in (ZA, ZU):
    box(CREAM, XR, YR0, z - 0.45, 4.3, YR1, z, skip='XyY')
box(CREAM, XR, YR0, ZE - 0.6, 4.3, YR1, ZE, skip='XyY')
for k in range(7):
    y = YR0 + 1.2 + bay * k
    box(CREAM, XR - 0.25, y - 0.45, ZB, XR + 0.35, y + 0.45, ZE, skip='z')
    solid(XR - 0.25, y - 0.45, ZB, XR + 0.1, y + 0.45, ZC, 'wr_pier')
    box(CREAM, XR + 0.35, y - 0.12, ZA, 4.3, y + 0.12, ZE, skip='zZX')
    for z in (ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.5):
        box(BAND, XR - 0.275, y - 0.475, z, XR + 0.36, y + 0.475, z + 0.12, skip='XzZ')
for k in range(6):
    y = YR0 + 1.2 + bay * (k + 0.5)
    for z in (ZA, ZU):
        win((4.3, y), 180, 2.7, z + 0.7, z + 2.7, mull=3, trans=1)
        for i in range(4):
            box(GREEN, XR + 0.05, y - bay / 2 + 0.45, z + 0.3 + i * 0.22, XR + 0.09, y + bay / 2 - 0.45, z + 0.34 + i * 0.22, skip='yY')
    win((XR, y), 180, 2.4, ZG + 1.15, ZG + 3.0, mull=2)

XP = -0.6
mass(CREAM, XP, YR1, ZB, SX0, YN, ZE, name='np')
box(BRICK, XP - 0.04, YR1 - 0.04, ZB, XP, YN, ZG + 0.05, skip='zX')
line(XP, YR1, XP, YN, 180, (ZA - 0.05, ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
line(XP, YN, 13.3, YN, 90, (ZA - 0.05, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
ym = (YR1 + YN) / 2
for dy, w, a in ((-3.6, 0.7, 0), (0, 2.3, 1), (3.6, 0.7, 0)):
    win((XP, ym + dy), 180, w, ZG + 1.3, ZG + 2.9, mull=3 if a else 0, trans=1)
    win((XP, ym + dy), 180, w, ZA + 1.0, ZA + 2.75, mull=3 if a else 0, trans=2)
    win((XP, ym + dy), 180, w, ZU + 0.75, ZU + 2.1 if a else ZU + 2.5, mull=3 if a else 0, trans=1, arch=0.8 if a else 0)
for x in (3.4, 6.6, 9.8):
    for z in (ZA, ZU):
        win((x, YN), 90, 1.5, z + 0.95, z + 2.6, mull=1)

# ---- stair block and dome-side range
b.wall(CREAM, (SX1 + 0.1, VN + 1.6), (SX1 + 0.1, YN), ZB, ZU + 0.9, t=0.2, name='ns_w')
b.wall(CREAM, (SX1, YN - T / 2), (NX, YN - T / 2), ZB, ZU + 0.9, t=T, name='ns_n')
for z in (ZG + 1.6, ZA + 1.0):
    win((19.75, YN), 90, 2.2, z, z + 1.7, mull=2)
floor_slab(SX1, VN, NX, YN, ZU, m=CONC, under=ICREAM, name='ns_roof')
box(CREAM, SX1, YN - 0.2, ZU, NX, YN, ZU + 0.9, skip='z')
YE_ = 50.0
mass(CREAM, NX, VN, ZB, 50.0, YE_, ZE, name='nr')
line(NX, YE_, 50.0, YE_, 90, (ZA - 0.05, ZU - 0.05, ZE - 0.35))
for k in range(8):
    x = NX + (50.0 - NX) * (k + 0.5) / 8
    for z in (ZG, ZA, ZU):
        win((x, YE_), 90, 1.9, z + 1.05, z + 2.75, mull=2)
    win((x, VN), -90, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)

# ---- far range with the corner block; a passage under it leads out to LT-3 and LT-4
EX0, EX1 = 51.3, 61.5
mass(CREAM, EX0, 14.2, ZB, EX1, CY1, ZC, skip='zZy', name='er_low')
mass(CREAM, EX0, VN, ZB, 63.8, 52.0, ZC, name='ne_low')
mass(CREAM, EX0, 14.2, ZC, EX1, 52.0, ZE, skip='zZy', name='er_up')
mass(CREAM, 50.0, VN, ZB, EX0, 52.0, ZE, skip='zZX', name='ne_in')
b.quad(ICREAM, (EX0, CY1, ZC), (EX0, VN, ZC), (63.8, VN, ZC), (63.8, CY1, ZC), face=(0, 0, -1))
floor_slab(EX1, CY1, 63.8, 52.0, ZA, m=CONC, name='ne_ledge')
box(CREAM, EX1, CY1 - 0.1, ZC, 63.9, 52.1, ZA + 0.5, skip='zZx')
b.column(CREAM, 63.5, CY1 + 0.25, ZB, ZC, 0.5, name='ne_col')
line(EX1, 14.2, EX1, 52.0, 0, (ZA + 0.55, ZU - 0.05, ZE - 0.35))
for k in range(9):
    y = 14.2 + (52.0 - 14.2) * (k + 0.5) / 9
    for z in (ZA, ZU):
        win((EX1, y), 0, 1.9, z + 0.95, z + 2.65, mull=2)
    if y < 36:
        win((EX1, y), 0, 1.9, ZG + 1.05, ZG + 2.75, mull=2)
        win((EX0, y), 180, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)
for x in (54.2, 58.6):
    for z in (ZG, ZA, ZU):
        win((x, 52.0), 90, 1.7, z + 1.05, z + 2.75, mull=2)

# ---- west range: Chemical Engineering, its long side to the lawn
VW0 = -2.2
mass(CREAM, 22.3, VW0, ZB, 62.2, 11.2, ZE, name='sr')
mass(CREAM, SX1, 0.0, ZB, 22.3, 11.2, ZE, skip='zZX', name='sr_w')
box(CONC, SX1, 0.0, ZE - 0.02, 22.3, 11.2, ZE, skip='zxXyY')
for r_ in ((SX1, 0.0, 22.3, 0.2), (SX1, 11.0, 22.3, 11.2), (SX1, 0.2, SX1 + 0.2, 11.0)):
    box(CREAM, r_[0], r_[1], ZE, r_[2], r_[3], ZE + 0.8, skip='z')
mass(CREAM, 51.3, 11.2, ZB, 62.2, 14.2, ZE, skip='zZy', name='sr_e')
box(BRICK, 22.3, VW0 - 0.04, ZB, 62.24, VW0, ZG + 0.05, skip='zY')
line(22.3, VW0, 62.2, VW0, -90, (ZA - 0.05, ZA + 2.8, ZU - 0.05, ZU + 2.7, ZE - 0.35))
line(62.2, VW0, 62.2, 14.2, 0, (ZA - 0.05, ZU - 0.05, ZE - 0.35))
for k in range(10):
    x = 22.3 + (62.2 - 22.3) * (k + 0.5) / 10
    for z in (ZG, ZA, ZU):
        win((x, VW0), -90, 1.9, z + 1.05, z + 2.75, mull=2)
    if x < 51:
        win((x, 11.2), 90, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)
for k in range(11):
    x = 22.3 + (62.2 - 22.3) * k / 10
    box(CREAM, x - 0.28, VW0 - 0.32, ZB, x + 0.28, VW0, ZE - 0.4, skip='zY')
    solid(x - 0.28, VW0 - 0.32, ZB, x + 0.28, VW0, ZA, 'sr_pier')
for y in (3.0, 7.0, 11.0):
    for z in (ZG, ZA, ZU):
        win((62.2, y), 0, 1.7, z + 1.05, z + 2.75, mull=2)
for z in (ZG, ZA, ZU):
    win((19.95, 0.0), -90, 2.2, z + 1.05, z + 2.75, mull=2)
for y in (15.5, 20.5, 25.5, 30.5, 35.5):
    win((SX0, y), 0, 2.2, ZU + 1.1, ZU + 2.5, mull=2, trans=0)

# ================================================================================================
#  VERANDAHS: columns, main floor, its roof, eaves with green struts
# ================================================================================================
runs = [  # (first column point, last column point, bays, direction the verandah looks to)
    ((SX1, 14.2), (SX1, CY1), 6, 0),
    ((SX1, 14.2), (48.3, 14.2), 8, 90),
    ((48.3, 14.2), (48.3, CY1), 6, 180),
    ((SX1, CY1), (48.3, CY1), 8, -90),
]
CS = 0.5
seen = set()
for (x0, y0), (x1, y1), n, look in runs:
    ca, sa = math.cos(math.radians(look)), math.sin(math.radians(look))
    for i in range(n + 1):
        x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
        key = (round(x, 1), round(y, 1))
        if key not in seen:
            seen.add(key)
            b.column(CREAM, x, y, ZL - 0.2, ZU - 0.3, CS, name='vcol')
            box(FLOOR, x - 0.29, y - 0.29, ZL - 0.2, x + 0.29, y + 0.29, ZG + 0.14, skip='z')
        if i not in (0, n):          # a V of dark green struts under the eave
            z0, z1 = ZU - 1.55, ZU - 0.42
            px, py = x + ca * CS / 2, y + sa * CS / 2
            for s in (-1, 1):
                b.tube(GREEN, (px, py, z0), (px + ca * 1.1 - sa * s * 0.85, py + sa * 1.1 + ca * s * 0.85, z1), 0.05, 4)
    L = math.hypot(x1 - x0, y1 - y0)
    along = math.degrees(math.atan2(y1 - y0, x1 - x0))
    side = 1 if abs(((look - along + 540) % 360) - 180 - 90) < 1 else -1
    with b.at((x0, y0, 0), along):
        b.box(CREAM, (0, -0.2, ZC - 0.3), (L, 0.2, ZA), skip='xXZ')
        b.box(BAND, (0, min(side * 0.2, side * 0.225), ZA - 0.2), (L, max(side * 0.2, side * 0.225), ZA - 0.05), skip='xXzZ')
        b.box(CREAM, (0, -0.2, ZU - 0.6), (L, 0.2, ZU + 0.95), skip='xXz')
        e, zt, zb = 1.55, ZU + 0.2, ZU - 0.42
        q0, q1 = side * 0.2, side * (0.2 + e)
        cut = e + 0.2
        b.quad(TILE, (cut, q1, zb), (L - cut, q1, zb), (L - 0.2, q0, zt), (0.2, q0, zt), uv=[(cut, 0), (L - cut, 0), (L - 0.2, 1.7), (0.2, 1.7)], face=(0, side, 1.5))
        b.box(GREEN, (cut, min(q1, q1 - side * 0.05), zb - 0.12), (L - cut, max(q1, q1 - side * 0.05), zb), skip='xX')
        for i in range(n):
            pa, pb = L * i / n + CS / 2, L * (i + 1) / n - CS / 2
            b.box(CREAM, (pa, -0.07, ZA), (pb, 0.07, ZA + 0.62), skip='zxX')
            b.box(CREAM, (pa, -0.1, ZA + 0.88), (pb, 0.1, ZA + 1.0), skip='xX')
            for k in range(1, 3):
                xx = pa + (pb - pa) * k / 3
                b.box(CREAM, (xx - 0.07, -0.07, ZA + 0.62), (xx + 0.07, 0.07, ZA + 0.88), skip='zZ')
            b.collider_box(((pa + pb) / 2, 0, ZA + 0.55), ((pb - pa) / 2, 0.07, 0.55), name='parapet')


def vfloor(x0, y0, x1, y1):
    """Main floor of a verandah and the flat roof over it."""
    floor_slab(x0, y0, x1, y1, ZA, under=ICREAM, name='main')
    floor_slab(x0, y0, x1, y1, ZU, m=CONC, under=ICREAM, name='vroof')


vfloor(SX0, HY, SX1, YN)
vfloor(17.6, 11.2, 51.3, 14.2)
vfloor(48.3, 14.2, 51.3, VN)
vfloor(17.6, CY1, 48.3, VN)
box(CREAM, SX0, YN - 0.2, ZU, SX1, YN, ZU + 0.9, skip='z')
floor_slab(SX1, VN, NX, VN + 1.6, ZA, under=ICREAM, name='main')          # landing of the stair
box(CREAM, SX1 + 0.2, VN + 1.58, ZC, NX, VN + 1.6, ZA, skip='zZy')


def dogleg(xa, xb, y0, name, wall_end, n=14):
    """Two flights between the lower and the main floor. xa..xb = clear width, y0 = foot and head."""
    run, h = 0.28, (ZA - ZG) / 2
    w = (xb - xa - 0.1) / 2
    x_up, x_ret = xb - w / 2, xa + w / 2
    y1 = y0 + run * n
    b.stairs(FLOOR, (x_up, y0, ZG), 90, w, h, n, run=run, name=name + '_a')
    box(FLOOR, xa, y1, ZG + h - 0.25, xb, wall_end, ZG + h, skip='')
    solid(xa, y1, ZG + h - 0.25, xb, wall_end, ZG + h, name + '_landing')
    b.stairs(FLOOR, (x_ret, y1, ZG + h), -90, w, h, n, run=run, closed=False, name=name + '_b')
    b.quad(ICREAM, (x_ret - w / 2, y0, ZA - 0.3), (x_ret + w / 2, y0, ZA - 0.3), (x_ret + w / 2, y1, ZG + h - 0.3), (x_ret - w / 2, y1, ZG + h - 0.3), face=(0, 0, -1))
    ys = y0 + 1.5
    mass(ICREAM, x_ret - w / 2, ys, ZG, x_ret + w / 2, wall_end, ZG + h - 0.25, name=name + '_store')
    mass(ICREAM, x_up - w / 2, y1, ZG, x_up + w / 2, wall_end, ZG + h - 0.25, name=name + '_store')
    m = (xa + xb) / 2
    b.rail(GREEN, [(m + 0.03, y0, ZG), (m + 0.03, y1, ZG + h)], 0.95, post_every=1.1, name=name + '_rail')
    b.rail(GREEN, [(m - 0.03, y1, ZG + h), (m - 0.03, y0, ZA)], 0.95, post_every=1.1, name=name + '_rail')
    return x_up, w


xu, wu = dogleg(SX1 + 0.3, 21.8, VN + 1.6, 'stair_a', 46.8)
b.rail(GREEN, [(xu - wu / 2, VN + 1.6, ZA), (NX, VN + 1.6, ZA)], 1.05, bars=4, name='well')
box(CREAM, SX1 + 0.2, 46.8, ZG, NX, 47.0, ZU, skip='zZxX')
solid(SX1 + 0.2, 46.8, ZG, NX, 47.0, ZU, 'ns_back')

# ================================================================================================
#  ROOFS
# ================================================================================================
b.roof(TILE, 0, 0, SX0, HY, ZE, pitch=26, overhang=0.35, kind='gable', gable=CREAM, soffit=CREAM, name='r_pu')
b.roof(TILE, XP, YR1, SX0, YN, ZE, pitch=26, overhang=0.35, kind='gable', gable=CREAM, soffit=CREAM, name='r_np')
b.roof(TILE, XR, YR0 + 0.36, SX0, YR1 - 0.36, ZE, pitch=24, overhang=0.5, kind='gable', ridge='y', gable=CREAM, soffit=CREAM, name='r_wr')
b.roof(TILE, NX, VN, 50.0, YE_, ZE, pitch=24, overhang=0.5, kind='gable', gable=CREAM, soffit=CREAM, name='r_nr')
b.roof(TILE, EX0, 14.8, EX1, 52.0, ZE, pitch=24, overhang=0.5, kind='gable', ridge='y', gable=CREAM, soffit=CREAM, name='r_er')
b.roof(TILE, 22.3, VW0, 62.2, 11.2, ZE, pitch=24, overhang=0.5, kind='gable', gable=CREAM, soffit=CREAM, name='r_sr')
b.roof(TILE, 51.3, 9.0, 62.2, 14.2, ZE - 0.02, pitch=20, overhang=0.3, kind='gable', gable=CREAM, soffit=CREAM, collide=False, name='r_se')
coping(0, 0, HY, 26)
coping(XP, YR1, YN, 26)

# ---- courtyard pavilion: open study corner below, a closed room with a tiled hip roof above
PX0, PX1, PY0, PY1 = 17.6, 28.1, 17.6, 29.4
for x in (21.1, 24.5, 27.85):
    for y in (17.85, 21.65, 25.35, 29.15):
        b.column(CREAM, x, y, ZG, ZC, 0.42, name='pcol')
        box(FLOOR, x - 0.25, y - 0.25, ZG, x + 0.25, y + 0.25, ZG + 0.14, skip='z')
floor_slab(PX0 + 0.2, PY0, PX1, PY1, ZA, m=CONC, under=ICREAM, name='pv')
box(CREAM, PX0 + 0.2, PY0 - 0.06, ZC - 0.25, PX1 + 0.06, PY1 + 0.06, ZA + 0.02, skip='xzZ')
box(BRICK, PX0, PY0 - 0.03, ZL - 0.1, PX1 + 0.03, PY1 + 0.03, ZG - 0.004, skip='xzZ')
mass(CREAM, 19.6, PY0 + 0.2, ZA, PX1 - 0.2, PY1 - 0.2, ZU - 0.5, name='pv_up')
b.roof(TILE, 19.6, PY0 + 0.2, PX1 - 0.2, PY1 - 0.2, ZU - 0.5, pitch=22, overhang=0.7, kind='hip', ridge='y', soffit=CREAM, name='r_pv')
for y in (20.0, 23.5, 27.0):
    win((PX1 - 0.2, y), 0, 1.9, ZA + 0.95, ZA + 2.5, mull=2)
    win((19.6, y), 180, 1.9, ZA + 0.95, ZA + 2.5, mull=2)
for x in (21.7, 25.7):
    win((x, PY0 + 0.2), -90, 1.7, ZA + 0.95, ZA + 2.5, mull=2)
    win((x, PY1 - 0.2), 90, 1.7, ZA + 0.95, ZA + 2.5, mull=2)
for (x, y) in ((22.8, 19.8), (22.8, 23.5), (22.8, 27.2), (26.2, 19.8), (26.2, 27.2)):    # study tables with benches
    box(FLOOR, x - 0.4, y - 0.9, ZG + 0.72, x + 0.4, y + 0.9, ZG + 0.76)
    box(BRICK, x - 0.12, y - 0.55, ZG, x + 0.12, y + 0.55, ZG + 0.72, skip='zZ')
    b.collider_box((x, y, ZG + 0.38), (0.4, 0.9, 0.38), name='ptable')
    for s in (-1, 1):
        bench(x + s * 0.85, y, 1.7, 90); bench_seats(x + s * 0.85, y, 1.7, 90, 180 if s > 0 else 0)

# ---- a tree in a square planter
FX, FY = 38.2, 25.5
for r in ((-1.5, -1.5, 1.5, -1.25), (-1.5, 1.25, 1.5, 1.5), (-1.5, -1.25, -1.25, 1.25), (1.25, -1.25, 1.5, 1.25)):
    box(CREAM, FX + r[0], FY + r[1], ZL - 0.1, FX + r[2], FY + r[3], ZL + 0.32, c=True, skip='z', name='planter')
box(WOOD, FX - 1.25, FY - 1.25, ZL, FX + 1.25, FY + 1.25, ZL + 0.2, skip='zxXyY')
solid(FX - 1.25, FY - 1.25, ZL - 0.1, FX + 1.25, FY + 1.25, ZL + 0.2, 'soil')
b.collider_cyl((FX, FY, ZL + 1.1), 0.16, 1.1, name='trunk')
rnd = random.Random(11)


def limb(p, d, L, r, depth):
    q = (p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L)
    b.tube(CONC, p, q, r, 6)
    if depth == 0:
        for k in range(11):     # a rosette of long leaves
            a = k * 0.698 + rnd.random() * 0.3
            up = 0.25 + 0.5 * rnd.random()
            l = 0.8 + 0.3 * rnd.random()
            dx, dy = math.cos(a), math.sin(a)
            e = (q[0] + dx * l, q[1] + dy * l, q[2] + up * l * 0.6)
            m = (q[0] + dx * l * 0.55, q[1] + dy * l * 0.55, q[2] + up * l * 0.62)
            wv = 0.17
            b.poly(LEAF, [q, (m[0] - dy * wv, m[1] + dx * wv, m[2]), e, (m[0] + dy * wv, m[1] - dx * wv, m[2])], face=(0, 0, 1))
        return
    for k in range(3):
        a = k * 2.1 + rnd.random() * 1.2 + depth
        s = 0.62 + 0.15 * rnd.random()
        v = Vector((d[0] * 0.5 + math.cos(a) * s, d[1] * 0.5 + math.sin(a) * s, 0.62 + 0.2 * rnd.random())).normalized()
        limb(q, v, L * (0.72 + 0.12 * rnd.random()), r * 0.68, depth - 1)


limb((FX, FY, ZL + 0.15), (0.04, 0.02, 1.0), 1.25, 0.13, 3)
for (x, y) in ((33.0, 15.6), (33.0, 35.5)):
    bench(x, y, 2.0, 0, ZL); bench_seats(x, y, 2.0, 0, 90 if y < 20 else -90, ZL)

# ================================================================================================
#  THE WAY IN from Ice n Spice: paving from the end of the covered walkway, a roofed way to the arch
# ================================================================================================
RV, RF = [], []
WE = from_world(165.39, -204.38)                     # last point of the walkway w362800558
WEZ = 0.165                                          # its floor there


def tri_quad(m, pts, uv=None):
    for t in ((0, 1, 2), (0, 2, 3)):
        b.poly(m, [pts[i] for i in t], uv=[uv[i] for i in t] if uv else None, face=(0, 0, 1))
    k = len(RV)
    RV.extend((p[1], p[0], p[2]) for p in pts); RF.extend([(k, k + 2, k + 1), (k, k + 3, k + 2)])


AU0, AU1, AV0 = -0.4, 18.4, -9.3
NU, NV = 12, 8


def apron_z(u, v):
    t = min(1.0, max(0.0, (v - AV0 - 0.5) / (PF - 0.15 - AV0 - 0.5)))
    return max(gz(u, v) + 0.07, WEZ - 0.01 + (ZG - 0.02 - WEZ) * t)


au = [AU0 + (AU1 - AU0) * i / NU for i in range(NU + 1)]
av = [AV0 + (PF - AV0) * j / NV for j in range(NV + 1)]
for i in range(NU):
    for j in range(NV):
        edge = i in (0, NU - 1) or j == 0
        q = [(u, v, apron_z(u, v)) for u, v in ((au[i], av[j]), (au[i + 1], av[j]), (au[i + 1], av[j + 1]), (au[i], av[j + 1]))]
        tri_quad(PAVER, q, [(p[0], p[1]) for p in q])
for j in range(NV):
    for u, s in ((AU0, -1), (AU1, 1)):
        a, c = (u, av[j]), (u, av[j + 1])
        b.quad(BAND, (*a, apron_z(*a) - 0.7), (*c, apron_z(*c) - 0.7), (*c, apron_z(*c)), (*a, apron_z(*a)), face=(s, 0, 0))
for i in range(NU):
    a, c = (au[i], AV0), (au[i + 1], AV0)
    b.quad(BAND, (*a, apron_z(*a) - 0.7), (*c, apron_z(*c) - 0.7), (*c, apron_z(*c)), (*a, apron_z(*a)), face=(0, -1, 0))


def roofed(p, q, ze, first=0.0, last=0.0, ends=(0.6, 0.6), half=2.15, pitch=0.44, post=1.75):
    """Tiled gable on cream posts with brick feet, the section of the campus walkways."""
    L, a = math.hypot(q[0] - p[0], q[1] - p[1]), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
    zr = ze + half * pitch
    x0, x1 = -ends[0], L + ends[1]
    with b.at((p[0], p[1], 0), a):
        for s in (-1, 1):
            b.quad(TILE, (x0, s * half, ze + 0.1), (x1, s * half, ze + 0.1), (x1, 0, zr + 0.1), (x0, 0, zr + 0.1), uv=[(x0, 0), (x1, 0), (x1, half * 1.1), (x0, half * 1.1)], face=(0, s, 2))
            b.quad(CREAM, (x0, s * half, ze), (x1, s * half, ze), (x1, 0, zr), (x0, 0, zr), face=(0, -s, -2))
            b.box(CREAM, (x0, min(s * half, s * (half + 0.04)), ze - 0.05), (x1, max(s * half, s * (half + 0.04)), ze + 0.12))
            for xe, f in ((x0, -1), (x1, 1)):
                b.quad(CREAM, (xe, s * half, ze - 0.1), (xe, s * half, ze + 0.13), (xe, 0, zr + 0.13), (xe, 0, zr - 0.12), face=(f, 0, 0))
            b.collider_box(((x0 + x1) / 2, s * half / 2, ze + half * pitch / 2 + 0.05), ((x1 - x0) / 2, half / 2 * 1.09, 0.06), rot=Matrix.Rotation(-s * math.atan(pitch), 4, 'X'), name='way_roof')
            n = max(1, round((L - first - last) / 3.2))
            for i in range(n + 1):
                x = first + (L - first - last) * i / n
                w = b.stack[-1] @ Vector((x, s * post, 0))      # model x, y = v, u
                zf = apron_z(w.y, w.x) if w.x < PF else ZG
                zt = ze + (half - post) * pitch
                b.box(BRICK, (x - 0.24, s * post - 0.24, zf - 0.5), (x + 0.24, s * post + 0.24, zf + 0.55), skip='z')
                b.box(CREAM, (x - 0.13, s * post - 0.13, zf + 0.55), (x + 0.13, s * post + 0.13, zt), skip='zZ')
                b.collider_box((x, s * post, (zf - 0.5 + zt) / 2), (0.2, 0.2, (zt - zf + 0.5) / 2), name='way_post')


UM = (SX0 + SX1) / 2
roofed((WE[0] + 0.2, WE[1] + 0.5), (UM, -6.9), 3.0, first=1.7, last=2.4, ends=(0.3, 1.9))
roofed((UM, -6.4), (UM, -0.1), 3.02, first=0.35, last=1.1, ends=(2.2, -0.12))

# ================================================================================================
#  THE PASSAGE: beams, dado, pipes, lights, doors, boards
# ================================================================================================
for v in (4.0, 8.0, 12.0, 25.6, 39.9, 44.7):
    box(CREAM, SX0, v - 0.15, ZC - 0.38, SX1 + 0.1, v + 0.15, ZC, skip='Zx')
line(SX0, 0.5, SX0, DV - 0.6, 0, (ZG + 1.0,), h=0.07); line(SX0, DV + 0.6, SX0, YN, 0, (ZG + 1.0,), h=0.07)
line(SX0, 0.5, SX0, DV - 0.6, 0, (ZG,), h=0.12); line(SX0, DV + 0.6, SX0, YN, 0, (ZG,), h=0.12)
line(SX1, 0.5, SX1, 11.2, 180, (ZG, ZG + 1.0), h=0.08)
b.tube(BRICK, (SX0 + 0.22, 0.5, ZC - 0.55), (SX0 + 0.22, YN, ZC - 0.55), 0.06, 6)       # fire main
b.tube(PANE, (SX0 + 0.1, 0.5, ZC - 0.75), (SX0 + 0.1, YN, ZC - 0.75), 0.03, 4)
for v in (10.4, 30.0):                               # hose boxes, fire points
    box(BRICK, SX0, v - 0.3, ZG + 0.9, SX0 + 0.2, v + 0.3, ZG + 1.65, skip='x')
for (u, v) in ((SX1 - 0.35, 10.3), (SX1 - 0.35, 1.5)):       # bins
    b.cyl(GREEN, (u, v), 0.21, ZG, ZG + 0.75, 10, collide=True, r_top=0.25, name='bin')
for (v, c, c2) in ((16.5, 'A501', 'A601'), (22.5, 'A502', 'A602'), (28.0, 'A503', 'A603'), (33.6, 'A504', 'A604'), (41.5, 'A505', 'A605'), (46.8, 'CHAMBERS', 'STORE')):
    shut_door((SX0, v), 0, ZG, c)
    shut_door((SX0, v), 0, ZA, c2)
    for z in (ZG, ZA):
        win((SX0, v + 2.35), 0, 1.5, z + 1.2, z + 2.4, mull=1, trans=0)
        box(WHITE, SX0, v + 1.9, z + 2.75, SX0 + 0.24, v + 2.8, z + 3.05, skip='x')            # split unit
for (x, c, c2) in ((25.5, 'A506', 'HUMANITIES|OFFICE'), (34.5, 'A507', 'FACULTY|CHAMBERS'), (43.0, 'A508', 'SEMINAR|ROOM')):
    shut_door((x, VN), -90, ZG, c); shut_door((x, VN), -90, ZA, c2)
    for z in (ZG, ZA):
        win((x + 3.0, VN), -90, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
for (y, c, c2) in ((20.0, 'HUMANITIES &|SOCIAL SC.', 'STAFF|ROOM'), (31.0, 'LANGUAGE|LAB', 'PROJECT|LAB')):
    shut_door((EX0, y), 180, ZG, c, double=True); shut_door((EX0, y), 180, ZA, c2)
    for dy in (-3.2, 3.2):
        for z in (ZG, ZA):
            win((EX0, y + dy), 180, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
for (x, c, c2) in ((25.0, 'CHEMICAL|ENGG. LAB', 'THERMO|LAB'), (36.0, 'REACTION|ENGG. LAB', 'PROCESS|CONTROL LAB'), (46.0, 'UNIT OPS|LAB', 'STORE')):
    shut_door((x, 11.2), 90, ZG, c, double=True); shut_door((x, 11.2), 90, ZA, c2, double=True)
    for dx in (-4.0, 3.6):
        for z in (ZG, ZA):
            win((x + dx, 11.2), 90, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
shut_door((SX1, 5.2), 180, ZG, 'STORE')
board('DEPARTMENT OF CHEMICAL ENGINEERING', (30.5, 11.23), ZG + 3.0, 90, 4.6, 0.34, **GR)
board('DEPARTMENT OF HUMANITIES & SOCIAL SCIENCES', (EX0 - 0.03, 25.5), ZG + 3.0, 180, 5.0, 0.34, **GR)
board('DEPARTMENT OF CHEMICAL ENGINEERING', (42.0, VW0 - 0.36), ZA - 0.55, -90, 7.0, 0.5, **GR)
shut_door((UM, HY), 90, ZA, 'NOTICE|ROOM')

# boards. Walking from the Placement Unit to the dome: courtyard on the left, rooms on the right
board('A WING  \u00b7  PRAGATI  \u00b7  CAFETERIA  \u00b7  B-DOME', (UM, -0.245), ZG + 3.45, -90, 3.2, 0.28, **GR)
hang(UM, 2.6, ZC - 0.75, -90, '\u2191 PRAGATI  \u00b7  CAFETERIA (IC)|\u2191 B-DOME  \u00b7  A WING', 2.7, 0.52, '\u2191 ICE N SPICE')
hang(UM, 11.4, ZC - 0.75, -90, '\u2191 PRAGATI  \u00b7  CAFETERIA|\u2190 CHEMICAL ENGG.  \u00b7  LT-3  LT-4', 2.7, 0.52, '\u2190 PLACEMENT UNIT|\u2191 ICE N SPICE')
hang(UM, 37.6, ZC - 0.75, -90, '\u2191 PRAGATI  \u00b7  CAFETERIA|\u2190 HUMANITIES  \u00b7  LT-3  LT-4', 2.7, 0.52, '\u2191 PLACEMENT UNIT|\u2191 ICE N SPICE')
hang(UM, 48.9, ZC - 0.75, -90, '\u2191 PRAGATI  \u00b7  STUDENT WELFARE|\u2191 CAFETERIA (IC)  \u00b7  B-DOME', 2.7, 0.52, 'A WING  \u00b7  A501 - A508|\u2191 PLACEMENT UNIT')
hang(UM, 48.9, ZU - 0.95, -90, '\u2191 B-DOME ATRIUM', 2.4, 0.3, 'A WING  A601 - A605')
hang(SX1 + 2.0, VN + 0.15, ZC - 0.55, -90, '\u2191 A601 - A605  \u00b7  B-DOME ATRIUM', 2.6, 0.24)
hang(49.8, 38.4, ZC - 0.6, 180, '\u2191 LT-3  LT-4', 1.8, 0.3)
hang(62.6, 38.4, ZC - 0.6, 0, 'A WING  \u00b7  PLACEMENT UNIT  \u00b7  PRAGATI', 2.6, 0.26)
board('PLACEMENT UNIT', (SX0 + 0.02, DV), ZG + 2.62, 0, 2.2, 0.42, bg='#F1E7CF', fg='#22307F', border='#F1E7CF')
noticeboard((SX0, 13.4), 0, 1.9, 'a_wing', 'A Wing notice board', 'Pragati seedha aage, IC wahan se left. Raasta bhool gaye toh maggi ki khushboo follow karo.',
            ['Placement talk Thursday 6 pm, B-Dome atrium. Formals mein aana, chappal nahi.', 'A503 ka projector phir se kharab. Marker laana.', 'LOST: ek lab coat, naam likha hai "Not Mine".'])
noticeboard((SX0, 38.0), 0, 1.7, 'a_street', 'Notice', 'Chem lab mein goggles compulsory. Swag ke liye nahi, aankhon ke liye.',
            ['Cycle passage mein chalana mana hai, haath mein lekar jao.', 'Thesis binding: Pragati, do din pehle batana. Raat ko nahi hoti.'])

k = 0
for v in (1.8, 6.0, 10.0, 14.5, 19.5, 23.5, 28.5, 33.0, 37.5, 42.5, 47.0):
    tubes(UM, v, ZC, 'y')
    if v > HY:
        tubes(UM, v, ZU - 0.3, 'y')
    if k % 2 == 0:
        b.light('st%d' % k, (UM, v, ZC - 0.6), color='#F4F6FF', power=11, range=11)
        if v > HY:
            b.light('su%d' % k, (UM, v, ZU - 0.8), color='#F4F6FF', power=9, range=11)
    k += 1
for (x, y) in ((22, 12.7), (30, 12.7), (38, 12.7), (46, 12.7), (22, 38.4), (30, 38.4), (38, 38.4), (46, 38.4), (57, 38.4)):
    tubes(x, y, ZC)
    if x < 50:
        tubes(x, y, ZU - 0.3)
for y in (18, 26, 34):
    tubes(49.8, y, ZC, 'y'); tubes(49.8, y, ZU - 0.3, 'y')
for (x, y) in ((30, 12.7), (46, 12.7), (30, 38.4), (46, 38.4), (57, 38.4), (49.8, 26)):
    b.light('v%d_%d' % (int(x), int(y)), (x, y, ZC - 0.5), color='#F4F6FF', power=10, range=11)
b.light('pav', (23.0, 23.5, ZC - 0.5), color='#FFF1D8', power=13, range=12)
for y in (19.8, 27.2):
    tubes(22.8, y, ZC); tubes(26.2, y, ZC)
tubes(19.7, 40.7, ZC); tubes(19.7, 44.0, ZU - 0.3)
b.light('pu_front', (DU, -1.6, 3.2), color='#FFE9C8', power=13, range=10)
b.light('way', (UM, -3.6, 3.0), color='#FFD9A0', power=11, range=10)
box(TUBE, DU - 0.7, -1.5, ZK - 0.4, DU + 0.7, -1.3, ZK - 0.341, skip='Z')

# ================================================================================================
#  THE LINK TO THE DOME: written in the dome's own frame (mirrored), where the A side is the +x side
# ================================================================================================
DOME = from_world(244.215, -176.749)
DANG = -59.0                                         # the dome's -x axis (angle -46) seen from this frame
_dc, _ds = math.cos(math.radians(DANG)), math.sin(math.radians(DANG))


def to_dome(u, v):
    du, dv = u - DOME[0], v - DOME[1]
    return (du * _dc + dv * _ds, -du * _ds + dv * _dc)


HX, HB = 14.5, 10.0                                  # the dome block: half width, back face (blender/b_dome.py)
LINK_Y0, LINK_Y1, LINK_H = 5.3, 8.1, 2.65            # opening in the atrium's wall
SY0, SY1, SH = 5.0, 9.7, 3.0                         # opening for Pragati's front, below it
SHX, SHY0, SHY1 = 8.4, 2.9, 9.85                     # the shop: back wall, side walls
p0, p1 = to_dome(UM, YN), to_dome(UM, YN + 1)
lu = (p1[0] - p0[0], p1[1] - p0[1])                  # along the link, towards the dome
lv = (-lu[1], lu[0])                                 # to its forecourt side
lang = math.degrees(math.atan2(lu[1], lu[0]))
H, TW = 1.7, 0.3
ZT = ZU
X0, X1, Y1 = HX, 18.1, 26.2                          # the lower lane beside the dome block


def P(t, w):
    return (p0[0] + lu[0] * t + lv[0] * w, p0[1] + lu[1] * t + lv[1] * w)


def at_x(x, w):
    return (p0[0] + lv[0] * w - x) / -lu[0]          # distance along the link where side w reaches dome x


tl, tr, ql, qr = at_x(X0, H), at_x(X0, -H), at_x(X1, H), at_x(X1, -H)
print('[mab_a] link: start in the dome frame %.2f, %.2f; reaches the wall at y %.2f .. %.2f, length %.1f / %.1f' % (*p0, P(tl, H)[1], P(tr, -H)[1], tl, tr))


def flat(m, pts, z, up=True):
    b.poly(m, [(*q, z) for q in pts], face=(0, 0, 1 if up else -1))


with b.at((DOME[0], DOME[1], 0), DANG):
    with b.at((*p0, 0), lang):
        for side, L in ((1, tl + 0.08), (-1, tr + 0.08)):
            yc = side * (H + TW / 2)
            Ll = L if side > 0 else qr + 0.1
            for (z0, z1, ln, sill) in ((ZB, ZC, Ll, ZG + 1.05), (ZC, ZT + 0.9, L, ZA + 0.95)):
                nn = max(1, round(ln / 4.4))
                ops = [dict(s=ln * (k + 0.5) / nn - 1.1, w=2.2, z0=sill - z0, z1=sill + 1.75 - z0, kind='window') for k in range(nn)]
                ops = [o for o in ops if o['s'] + 2.4 < ln]
                b.wall(CREAM, (0, yc), (ln, yc), z0, z1, t=TW, openings=ops, name='alink')
                with b.at((0, yc, 0), 0):
                    for o in ops:
                        b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], z0 + o['z0'], z0 + o['z1'], mullions=2)
                yo = side * (H + TW)
                if z0 > 0:
                    for (za, zb_) in ((ZA - 0.3, ZA), (ZT - 0.3, ZT - 0.14)):
                        b.box(BAND, (0, min(yo, yo + side * 0.02), za), (L, max(yo, yo + side * 0.02), zb_), skip='zZxX')
        b.collider_box((ql / 2, 0, ZG - 0.25), (ql / 2 + 1.2, H + 0.1, 0.25), name='alink_floor')
        b.collider_box((tr / 2, 0, ZA - 0.15), (tr / 2 + 0.1, H + 0.1, 0.15), name='alink_up')
        b.collider_box((tr / 2 - 0.05, 0, ZT - 0.15), (tr / 2, H + TW, 0.15), name='alink_roof')
        for t in (4.5, 10.5):
            b.box(WHITE, (t - 1.05, -0.65, ZT), (t + 1.05, 0.65, ZT + 0.22), skip='z')
            b.box(PANE, (t - 0.95, -0.55, ZT + 0.22), (t + 0.95, 0.55, ZT + 0.3), skip='z')
        for t in (3.0, 8.0, 13.0):
            b.box(TUBE, (t - 0.6, -0.05, ZC - 0.06), (t + 0.6, 0.05, ZC - 0.005), skip='Z')
            b.box(TUBE, (t - 0.6, -0.05, ZT - 0.36), (t + 0.6, 0.05, ZT - 0.305), skip='Z')
        for i, t in enumerate((4.0, 11.0)):
            b.light('alink_%d' % i, (t, 0, ZC - 0.6), color='#F4F6FF', power=11, range=11)
            b.light('alink_up_%d' % i, (t, 0, ZT - 0.9), color='#F4F6FF', power=9, range=11)
        for s in (-1, 1):
            b.box(BAND, (0.05, min(s * H, s * (H - 0.025)), ZG + 1.0), (ql if s > 0 else qr, max(s * H, s * (H - 0.025)), ZG + 1.07), skip='xX')
        b.zone('a_link', (0, -H, ZG - 0.3), (ql + 0.5, H, ZC), cam=3.2, indoor=0.7)
        b.zone('a_link_up', (0, -H, ZA - 0.2), (tl + 0.6, H, ZT - 0.3), cam=3.2, indoor=0.7)
    up = [P(0, H), P(tl, H), P(tr, -H), P(0, -H)]
    flat(FLOOR, up, ZA)
    flat(ICREAM, up, ZT - 0.3, False)
    flat(CONC, [P(0, H + TW), P(at_x(X0, H + TW), H + TW), P(at_x(X0, -H - TW), -H - TW), P(0, -H - TW)], ZT)
    b.box(FLOOR, (X0 - 0.31, LINK_Y0, ZA - 0.02), (X0 + 0.01, LINK_Y1, ZA + 0.004), skip='zyY')        # threshold in the atrium wall
    flat(FLOOR, [P(0, H), P(ql, H), P(qr, -H), P(0, -H)], ZG)
    flat(ICREAM, [P(0, H), P(ql, H), P(qr, -H), P(0, -H)], ZC, False)
    # ---- the lane beside the dome block, x 14.5..18.1
    yl, yr = P(ql, H)[1], P(qr, -H)[1]
    ye = P(tl, H)[1]
    lane = [(X1, yl), (X1, Y1), (X0 - 0.2, Y1), (X0 - 0.2, ye + 0.12)]
    flat(FLOOR, lane, ZG)
    flat(ICREAM, lane, ZC, False)
    b.collider_box(((X0 + X1) / 2, (2.0 + Y1 + 0.2) / 2, ZG - 0.25), ((X1 - X0) / 2 + 0.3, (Y1 + 0.2 - 2.0) / 2, 0.25), name='alane_floor')
    ry = P(at_x(X1 + 0.6, -H - TW / 2), -H - TW / 2)[1]
    ry2 = P(at_x(X0 - 0.2, -H - TW / 2), -H - TW / 2)[1]
    flat(CONC, [(X1 + 0.6, ry), (X1 + 0.6, Y1 + 0.5), (X0 - 0.2, Y1 + 0.5), (X0 - 0.2, ry2)], ZA)
    b.box(CONC, (11.8, HB, ZA - 0.3), (X0 - 0.2, 21.0, ZA), skip='xXyYz')
    b.box(BAND, (X1 + 0.6, ry, ZC), (X1 + 0.62, Y1 + 0.5, ZA + 0.02), skip='x')
    b.box(BAND, (X0 - 0.2, Y1 + 0.5, ZC), (X1 + 0.62, Y1 + 0.52, ZA + 0.02), skip='y')
    b.quad(CONC, (X1 + 0.25, ry, ZC), (X1 + 0.6, ry, ZC), (X1 + 0.6, Y1 + 0.5, ZC), (X1 + 0.25, Y1 + 0.5, ZC), face=(0, 0, -1))
    b.collider_box((15.2, (7.0 + Y1 + 0.5) / 2, ZA - 0.15), (3.5, (Y1 + 0.5 - 7.0) / 2, 0.15), name='alane_roof')
    xo = X1 + 0.125
    ops = [dict(s=y - yr + 0.2, w=2.2, z0=ZG + 0.9 - ZB, z1=ZG + 2.7 - ZB, kind='window') for y in (8.2, 12.2, 16.2, 20.2)]
    b.wall(CREAM, (xo, yr - 0.2), (xo, Y1 + 0.25), ZB, ZC, t=0.25, openings=ops + [dict(s=23.8 - yr + 0.2, w=1.7, z0=ZG - ZB, z1=ZG + 2.6 - ZB, kind='gap')], name='alane')
    with b.at((xo, yr - 0.2, 0), 90):
        for o in ops:
            b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], ZB + o['z0'], ZB + o['z1'], mullions=2)
    b.wall(CREAM, (X0 - 0.2, Y1 + 0.125), (X1 + 0.25, Y1 + 0.125), ZB, ZC, t=0.25, name='alane')
    b.box(FLOOR, (X1 - 0.01, 23.8, ZG - 0.02), (X1 + 0.26, 25.5, ZG + 0.004), skip='zyY')
    b.wall(ICREAM, (X0 - 0.12, HB), (X0 - 0.12, 21.3), ZB, ZC, t=0.24, name='alane_front')
    b.stairs(FLOOR, (X1 + 0.25 + 1.2, 24.65, ZG - 0.6), 180, 1.9, 0.6, 4, run=0.3, name='alane_steps')
    b.box(CREAM, (X1 + 0.25, 23.4, ZG + 2.75), (X1 + 1.7, 25.9, ZG + 2.9), top=CONC)
    for y in (9.5, 14.5, 19.5, 24.2):
        b.box(TUBE, (16.25, y - 0.6, ZC - 0.06), (16.35, y + 0.6, ZC - 0.005), skip='Z')
    b.light('alane_a', (16.3, 7.5, ZC - 0.6), color='#F4F6FF', power=12, range=11)
    b.light('alane_b', (16.3, 14.5, ZC - 0.6), color='#F4F6FF', power=11, range=11)
    b.light('alane_c', (16.3, 22.5, ZC - 0.6), color='#F4F6FF', power=11, range=11)
    b.zone('a_lane', (X0, yl, ZG - 0.3), (X1, Y1, ZC), cam=3.2, indoor=0.7)
    # ---- Student Welfare Division, just below the B-Dome
    shut_door((X0, 13.2), 0, ZG, 'STUDENT WELFARE DIVISION', double=True, w=0.95, h=2.2, label=False)
    board('STUDENT WELFARE DIVISION', (X0 + 0.03, 13.2), ZG + 2.72, 0, 3.6, 0.36, **GR)
    noticeboard((X0, 16.2), 0, 2.2, 'swd', 'Student Welfare Division', 'Medical leave, insurance aur ID card ke form yahin milte hain. Timing 9 se 5.',
                ['Counselling: naam likhna zaroori nahi, aana zaroori hai.', 'Mess rebate ka form ghar jaane se PEHLE bharna hai.'])
    win((X0, 11.2), 0, 1.4, ZG + 1.0, ZG + 2.3, mull=1, trans=0)
    shut_door((X0, 19.2), 0, ZG, 'SWD STORE')
    # ---- boards of the turn, thought out for the real building: coming down the link, Pragati is ahead, the lane goes left
    board('CAFETERIA (IC)|\u2191 B-DOME ATRIUM', (X0 - 0.18, 24.65), ZG + 2.62, 0, 1.9, 0.5, **GR)
    board('\u2190 PRAGATI  \u00b7  PLACEMENT UNIT|\u2190 A WING  \u00b7  ICE N SPICE', (X1 - 0.02, 22.2), ZG + 3.3, 180, 3.0, 0.52, **GR)
    board('A WING  \u00b7  LT-3  LT-4|PLACEMENT UNIT', (HX - 0.34, (LINK_Y0 + LINK_Y1) / 2), ZA + LINK_H + 0.33, 180, 2.7, 0.44, **GR)
    board('PRAGATI  \u00b7  CAFETERIA (IC)  \u00b7  B-DOME', (X1 + 0.28, 24.65), ZG + 3.15, 0, 3.0, 0.26, **GR)
    # hung across the lane just past the corner
    for (y, look, text) in ((10.9, -90, '\u2191 CAFETERIA (IC)  \u00b7  B-DOME|\u2191 STUDENT WELFARE DIVISION'), (10.83 + 0.14, 90, '\u2191 PRAGATI|\u2192 A WING  \u00b7  PLACEMENT UNIT')):
        board(text, (16.3, y), ZC - 0.8, look, 2.9, 0.52, **GR)
    b.box(GREEN, (14.82, 10.905, ZC - 1.09), (17.78, 10.965, ZC - 0.51))
    for x in (15.0, 17.6):
        b.tube(GREEN, (x, 10.935, ZC - 0.51), (x, 10.935, ZC), 0.015, 4)

    # ================================================================================================
    #  PRAGATI: under the atrium, straight ahead at the end of the passage
    # ================================================================================================
    SC = ZG + SH                                     # its ceiling
    b.box(FLOOR, (SHX, SHY0, ZG - 0.3), (HX + 0.01, SHY1, ZG), skip='zxXyY')
    b.collider_box(((SHX + HX) / 2, (SHY0 + SHY1) / 2, ZG - 0.3), ((HX - SHX) / 2 + 0.2, (SHY1 - SHY0) / 2 + 0.2, 0.3), name='shop_floor')
    e = 0.02
    XW = HX - 0.3                                    # inside of the dome block's side wall
    b.quad(ICREAM, (SHX, SHY0, ZG), (SHX, SHY1, ZG), (SHX, SHY1, SC), (SHX, SHY0, SC), face=(1, 0, 0))
    b.quad(ICREAM, (SHX, SHY0, ZG), (XW, SHY0, ZG), (XW, SHY0, SC), (SHX, SHY0, SC), face=(0, 1, 0))
    b.quad(ICREAM, (SHX, SHY1 - e, ZG), (XW, SHY1 - e, ZG), (XW, SHY1 - e, SC), (SHX, SHY1 - e, SC), face=(0, -1, 0))
    for (ya, yb) in ((SHY0, SY0), (SY1, SHY1)):
        b.quad(ICREAM, (XW - e, ya, ZG), (XW - e, yb, ZG), (XW - e, yb, SC), (XW - e, ya, SC), face=(-1, 0, 0))
    b.quad(ICREAM, (SHX, SHY0, SC), (HX, SHY0, SC), (HX, SHY1, SC), (SHX, SHY1, SC), face=(0, 0, -1))
    b.collider_box((SHX - 0.15, (SHY0 + SHY1) / 2, ZG + SH / 2), (0.15, (SHY1 - SHY0) / 2 + 0.3, SH / 2), name='shop_back')
    b.collider_box(((SHX + XW) / 2, SHY0 - 0.15, ZG + SH / 2), ((XW - SHX) / 2, 0.15, SH / 2), name='shop_side')
    # glass front in the wall's opening: window, door, sliding window with its sill
    PD0, PD1 = 6.2, 7.3
    for (ya, yb, za) in ((SY0, PD0 - 0.06, ZG + 0.35), (PD1 + 0.06, SY1, ZG + 0.9)):
        b.box(WHITE, (HX - 0.27, ya, ZG), (HX - 0.05, yb, za), skip='z')
        with b.at((HX - 0.15, 0, 0), 90):
            b.window(WHITE, GLASS, (0, 0), ya, yb - ya, za, ZG + 2.35, mullions=1 if yb - ya < 1.5 else 2)
        b.collider_box((HX - 0.15, (ya + yb) / 2, ZG + 1.2), (0.06, (yb - ya) / 2, 1.2), name='shop_front')
    for y in (PD0 - 0.03, PD1 + 0.03):
        b.box(WHITE, (HX - 0.22, y - 0.03, ZG), (HX - 0.08, y + 0.03, ZG + 2.35), collide=True, skip='z', name='shop_jamb')
    b.box(WHITE, (HX - 0.27, SY0, ZG + 2.35), (HX + 0.06, SY1, SC), collide=True, name='shop_head')
    b.box(FLOOR, (HX - 0.05, PD1 + 0.1, ZG + 0.86), (HX + 0.22, SY1, ZG + 0.92), collide=True, name='shop_sill')
    board('PRAGATI', (HX + 0.075, (SY0 + SY1) / 2), ZG + 2.76, 0, 2.6, 0.48, bg='#F2C62B', fg='#A3161C', border='#F2C62B')
    board('STATIONERY|XEROX', (HX + 0.075, SY0 + 0.5), ZG + 2.68, 0, 0.9, 0.44, bg='#F2C62B', fg='#22307F', border='#F2C62B')
    board('PRINTOUTS|BINDING', (HX + 0.075, SY1 - 0.5), ZG + 2.68, 0, 0.9, 0.44, bg='#F2C62B', fg='#22307F', border='#F2C62B')
    board('\u2190 CAFETERIA (IC)  \u00b7  B-DOME|\u2190 STUDENT WELFARE DIVISION', (HX + 0.03, (SY0 + SY1) / 2), ZG + 3.55, 0, 3.4, 0.54, **GR)
    b.door('pragati', (HX - 0.15, PD0), ZG, PD1 - PD0, 2.3, 90, WHITE, glass=GLASS, open=95)
    POSTER = 'XEROX|PRINTOUTS|COLOUR PRINTS|LAMINATION|SPIRAL BINDING|SCANNING|THESIS BINDING|STATIONERY ITEMS'
    board(POSTER, (12.7, SHY1 - 0.035), ZG + 1.75, -90, 1.15, 1.6, bg='#F2C62B', fg='#7A1016', border='#A3161C')
    board('XEROX  \u00b7  PRINTOUTS|LAMINATION|SPIRAL BINDING', (HX - 0.1, 9.15), ZG + 1.35, 0, 0.85, 0.6, bg='#F2C62B', fg='#7A1016', border='#A3161C')
    board('UDHAAR BAND HAI', (10.86 + 0.67, 4.4), ZG + 0.62, 0, 1.1, 0.2, bg='#FBFBF8', fg='#A3161C')
    b.marker('keeper', 'pragati', (10.25, 5.9, ZG), facing(0))
    b.marker('counter', 'pragati', (12.05, 5.9, ZG), facing(180))
    b.marker('counter', 'pragati_door', (HX + 0.4, (PD0 + PD1) / 2, ZG), facing(180))
    b.zone('a_pragati', (SHX, SHY0, ZG - 0.3), (XW + 0.1, SHY1, SC), cam=2.6, label='Pragati Stationery')
    b.light('pragati_a', (12.6, 6.6, SC - 0.4), color='#F4F6FF', power=15, range=10, always=True)
    b.light('pragati_b', (9.8, 5.4, SC - 0.4), color='#F4F6FF', power=10, range=8, always=True)

EXT = b.ntri
print('[mab_a] wing and link', EXT)
# two groups: the plugin shows each only when the player is near it
with b.obj('INT_pragati'):
    # ---------------------------------------------------------------- Pragati
    with b.at((DOME[0], DOME[1], 0), DANG):
        cx0, cx1, cy0, cy1 = 10.9, 11.5, SHY0, 8.1
        b.box(WOOD, (cx0, cy0, ZG), (cx1, cy1, ZG + 0.98), collide=True, skip='zZy', name='shop_counter')
        b.box(FLOOR, (cx0 - 0.04, cy0, ZG + 0.98), (cx1 + 0.08, cy1 + 0.04, ZG + 1.03), skip='y')
        b.box(WOOD, (cx0 + 0.1, cy1, ZG + 0.1), (cx0 + 0.16, SHY1, ZG + 0.95), collide=True, name='shop_gate')
        for i in range(9):                           # packets and files behind the counter's glass
            y = cy0 + 0.25 + i * 0.54
            b.box((RED, BLUE, YEL, IWHITE)[i % 4], (cx1, y, ZG + 0.15), (cx1 + 0.012, y + 0.44, ZG + 0.42 + 0.1 * (i % 3)), skip='xz')
        r = random.Random(5)
        for zs in (0.35, 0.8, 1.25, 1.7, 2.15):      # the wall of notebooks
            b.box(WOOD, (SHX + 0.01, SHY0 + 0.1, ZG + zs - 0.03), (SHX + 0.36, 8.3, ZG + zs), skip='x')
            y = SHY0 + 0.15
            while y < 8.0:
                w = 0.14 + 0.2 * r.random()
                h = 0.2 + 0.16 * r.random()
                b.box(r.choice((BLUE, RED, YEL, IWHITE, IWHITE, STEEL, WOOD)), (SHX + 0.02, y, ZG + zs), (SHX + 0.24 + 0.08 * r.random(), y + w, ZG + zs + h), skip='xz')
                y += w + (0.015 if r.random() < 0.8 else 0.12)
        for y in (SHY0 + 0.08, 5.6, 8.28):
            b.box(WOOD, (SHX + 0.01, y, ZG), (SHX + 0.36, y + 0.04, ZG + 2.5), skip='xz')
        b.collider_box((SHX + 0.18, 5.6, ZG + 1.25), (0.18, 2.75, 1.25), name='shop_shelf')
        for zs in (0.5, 0.95, 1.4, 1.85):            # files and chart paper on the customers' side
            b.box(WOOD, (11.75, SHY0 + 0.01, ZG + zs - 0.03), (13.9, SHY0 + 0.32, ZG + zs), skip='y')
            x = 11.8
            while x < 13.7:
                w = 0.1 + 0.16 * r.random()
                b.box(r.choice((BLUE, RED, YEL, IWHITE, WOOD, STEEL)), (x, SHY0 + 0.02, ZG + zs), (x + w, SHY0 + 0.26, ZG + zs + 0.22 + 0.13 * r.random()), skip='yz')
                x += w + 0.02
        b.collider_box((12.82, SHY0 + 0.16, ZG + 1.05), (1.08, 0.16, 1.05), name='shop_shelf')
        # pen stands and a bell on the counter
        for y in (3.6, 4.0, 7.3, 7.7):
            b.cyl(STEEL, (11.25, y), 0.06, ZG + 1.03, ZG + 1.14, 8)
            for j in range(6):
                a = j * 1.05
                b.tube((BLUE, RED, STEEL)[j % 3], (11.25 + 0.03 * math.cos(a), y + 0.03 * math.sin(a), ZG + 1.06), (11.25 + 0.06 * math.cos(a), y + 0.06 * math.sin(a), ZG + 1.24), 0.006, 3)
        # photocopier (and a printer beside it) behind the counter's end
        b.box(IWHITE, (9.0, 8.65, ZG + 0.06), (9.95, 9.4, ZG + 0.95), collide=True, name='copier')
        b.box(STEEL, (8.98, 8.62, ZG + 0.95), (9.97, 9.42, ZG + 1.08))
        b.box(PANE, (9.05, 8.72, ZG + 1.08), (9.7, 9.32, ZG + 1.1))
        b.box(PANE, (9.95, 8.72, ZG + 0.62), (9.97, 9.33, ZG + 0.8))
        b.box(IWHITE, (9.93, 8.8, ZG + 0.66), (10.25, 9.25, ZG + 0.69))
        for zz in (0.2, 0.4):
            b.box(STEEL, (9.95, 8.7, ZG + zz), (9.965, 9.35, ZG + zz + 0.16))
        b.box(BLUE, (9.8, 8.66, ZG + 1.08), (9.95, 8.95, ZG + 1.16))
        b.box(PANE, (10.95, 6.9, ZG + 1.03), (11.4, 7.15, ZG + 1.05)); b.box(PANE, (10.98, 7.13, ZG + 1.05), (11.38, 7.15, ZG + 1.33))
        b.box(IWHITE, (13.2, 9.3, ZG), (14.0, 9.8, ZG + 0.75), collide=True, name='paper'); b.box(BLUE, (13.25, 9.35, ZG + 0.75), (13.6, 9.75, ZG + 0.95)); b.box(IWHITE, (13.62, 9.35, ZG + 0.75), (13.95, 9.75, ZG + 1.05))
        for (x, y) in ((12.8, 6.4), (9.8, 6.4)):
            b.box(TUBE, (x - 0.06, y - 0.65, SC - 0.05), (x + 0.06, y + 0.65, SC - 0.005), skip='Z')
        b.fan('pragati', (12.4, 7.9, SC), STEEL, STEEL, radius=0.5, drop=0.35, speed=8.0)
with b.obj('INT_placement'):
    # ---------------------------------------------------------------- Placement Unit lobby (u 0.25..13.95, v 0.25..11.75)
    e = 0.015
    a0, a1, c0, c1 = T, SX0 - T, T, HY - T
    HC = 4.1
    b.quad(IWHITE, (a0, c0, HC), (a1, c0, HC), (a1, c1, HC), (a0, c1, HC), face=(0, 0, -1))
    b.quad(ICREAM, (a0, c1 - e, ZG), (a1, c1 - e, ZG), (a1, c1 - e, HC), (a0, c1 - e, HC), face=(0, -1, 0))
    for i in range(1, 9):
        x = a0 + (a1 - a0) * i / 9
        box(STEEL, x - 0.012, c0, HC - 0.008, x + 0.012, c1, HC, skip='ZyY')
    for i in range(1, 8):
        y = c0 + (c1 - c0) * i / 8
        box(STEEL, a0, y - 0.012, HC - 0.008, a1, y + 0.012, HC, skip='ZxX')
    for (x, y) in ((3.0, 3.2), (3.0, 7.4), (7.4, 3.2), (7.4, 7.4), (11.6, 3.2), (11.6, 7.4)):
        box(TUBE, x - 0.58, y - 0.28, HC - 0.02, x + 0.58, y + 0.28, HC - 0.009, skip='Z')
    # shut rooms at the back
    for (x, t_) in ((2.4, 'INTERVIEW|ROOM 1'), (5.9, 'INTERVIEW|ROOM 2'), (11.6, 'PLACEMENT|OFFICE')):
        shut_door((x, c1 - e), -90, ZG, t_)
    # reception
    box(WOOD, 7.2, 8.2, ZG, 9.9, 8.8, ZG + 1.05, c=True, skip='zZ', name='reception'); box(IWHITE, 7.1, 8.12, ZG + 1.05, 10.0, 8.9, ZG + 1.1)
    box(BLUE, 7.2, 8.18, ZG + 0.35, 9.9, 8.2, ZG + 0.8, skip='Y')
    box(PANE, 9.2, 8.5, ZG + 1.1, 9.65, 8.53, ZG + 1.45)
    # waiting chairs (steel, in rows) and low tables
    n = 0
    for (x, y, w, lk) in ((1.0, 6.2, 5, 0), (3.6, 5.2, 4, 90), (3.6, 4.4, 4, -90), (11.4, 2.6, 4, 90)):
        al = lk + 90
        with b.at((x, y, 0), al):
            L_ = w * 0.58
            for i in range(w):
                q = -L_ / 2 + 0.58 * (i + 0.5)
                b.box(STEEL, (q - 0.26, -0.24, ZG + 0.41), (q + 0.26, 0.2, ZG + 0.45))
                b.box(STEEL, (q - 0.26, 0.2, ZG + 0.47), (q + 0.26, 0.24, ZG + 0.88))
            b.box(STEEL, (-L_ / 2, -0.03, ZG + 0.3), (L_ / 2, 0.03, ZG + 0.36))
            for q in (-L_ / 2 + 0.2, L_ / 2 - 0.2):
                b.box(STEEL, (q - 0.03, -0.22, ZG), (q + 0.03, 0.22, ZG + 0.3), skip='z')
            b.collider_box((0, 0.05, ZG + 0.3), (L_ / 2, 0.24, 0.3), name='chairs')
            for i in range(w):
                q = -L_ / 2 + 0.58 * (i + 0.5)
                b.seat('p%d' % n, (q, -0.04, ZG + 0.45), look=-90); n += 1
    box(WOOD, 10.6, 4.0, ZG + 0.36, 12.2, 4.7, ZG + 0.42); b.collider_box((11.4, 4.35, ZG + 0.21), (0.8, 0.35, 0.21), name='table')
    for (x, y) in ((10.7, 4.1), (12.1, 4.1), (10.7, 4.6), (12.1, 4.6)):
        box(STEEL, x - 0.02, y - 0.02, ZG, x + 0.02, y + 0.02, ZG + 0.36, skip='zZ')
    for i, m in enumerate((BLUE, IWHITE, YEL)):
        box(m, 10.8 + i * 0.4, 4.15, ZG + 0.42, 11.1 + i * 0.4, 4.5, ZG + 0.44 + 0.01 * i, skip='z')
    # screen and calendar
    box(PANE, a0, 5.2, ZG + 1.5, a0 + 0.06, 6.7, ZG + 2.35, skip='x')
    board('PLACEMENT SEASON|Pre-placement talk: Thu 6 pm|Resume: ek page. Sirf ek.', (a0 + 0.075, 5.95), ZG + 1.925, 0, 1.36, 0.72, bg='#16305E', fg='#F2F0EA', border='#16305E')
    board('AAJ KE INTERVIEWS|10:00  Room 1|11:30  Room 2|Phone silent, dil bhi', (a1 - 0.02, 4.95), ZG + 1.75, 180, 1.3, 0.85, bg='#FBFBF8', fg='#22307F')
    board('PLACEMENT UNIT', (8.55, c1 - 0.04), ZG + 2.5, -90, 2.8, 0.46, bg='#F1E7CF', fg='#22307F', border='#F1E7CF')
    b.light('pu_a', (4.0, 4.6, HC - 0.4), color='#F4F6FF', power=17, range=13, always=True)
    b.light('pu_b', (10.4, 6.0, HC - 0.4), color='#F4F6FF', power=17, range=13, always=True)
print('[mab_a] rooms', b.ntri - EXT)
b.door('pu_l', (DU - 1.0, T / 2), ZG, 0.99, 2.28, 0, WHITE, glass=GLASS, open=95)
b.door('pu_r', (DU + 1.0, T / 2), ZG, 0.99, 2.28, 180, WHITE, glass=GLASS, open=95)
b.door('pu_in', (SX0 - T / 2, DV - 0.54), ZG, 1.08, 2.18, 90, WOOD, open=95)
b.marker('keeper', 'placement', (8.4, 9.5, ZG), facing(-90))

# ================================================================================================
#  CLOSING THE BLOCK: no slit beside the dome, nothing to crawl under
# ================================================================================================
box(CREAM, 0.1, YN - 0.1, ZB, 0.4, 51.75, ZU, skip='z', top=BAND)            # between the pavilion's corner and the dome block's side
solid(0.1, YN - 0.1, ZB, 0.4, 51.75, ZU, 'infill')
line(0.1, YN, 0.1, 51.3, 180, (ZA - 0.05,))
with b.at((DOME[0], DOME[1], 0), DANG):
    b.box(BAND, (18.3, -20.02, ZB), (22.0, -19.75, ZA - 0.002), collide=True, skip='zZ', name='porch_back')      # back corner of the porch platform

# ================================================================================================
#  COVERED WALK to LT-3 and LT-4
# ================================================================================================
def covered(pts, zs, w=1.5):
    for (p, q, za, zc) in zip(pts, pts[1:], zs, zs[1:]):
        L, a = math.hypot(q[0] - p[0], q[1] - p[1]), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
        with b.at((p[0], p[1], 0), a):
            e = 0.62
            b.quad(FLOOR, (-e, -w, za), (L + e, -w, zc), (L + e, w, zc), (-e, w, za), face=(0, 0, 1))
            for s in (-1, 1):
                b.quad(BRICK, (-e, s * w, za - 1.6), (L + e, s * w, zc - 1.0), (L + e, s * w, zc), (-e, s * w, za), face=(0, s, 0))
            b.quad(BRICK, (L + e, -w, zc - 1.0), (L + e, w, zc - 1.0), (L + e, w, zc), (L + e, -w, zc), face=(1, 0, 0))
            b.collider_ramp((-e, 0, za), (L + e, 0, zc), 2 * w, 0.6, name='ltwalk')
            zt = max(za, zc) + 3.0
            b.box(CREAM, (-e, -w - 0.35, zt), (L + e, w + 0.35, zt + 0.32), top=CONC)
            b.collider_box((L / 2, 0, zt + 0.16), (L / 2 + e, w + 0.35, 0.16), name='ltroof')
            n = max(1, round(L / 4.0))
            for i in range(n + 1):
                x = min(max(L * i / n, 0.9), L - 0.4)
                for s in (-1, 1):
                    b.column(CREAM, x, s * (w - 0.05), min(za, zc) - 1.2, zt, 0.34, name='ltpost')


LT3, LT4 = from_world(237.65, -256.73), from_world(226.55, -270.79)
LJ = (67.4, 38.4)
E3 = (LT3[0] - 2.6, LT3[1] - 1.6)
E4 = (LT4[0] - 3.2, LT4[1] + 0.4)
z3, z4 = gz(*E3) + 0.06, gz(*E4) + 0.06
print('[mab_a] LT-3 %.1f %.1f  LT-4 %.1f %.1f, ground %.2f %.2f' % (*LT3, *LT4, z3, z4))
covered([(63.8 + 0.62, 38.4), LJ], [ZG, 0.5])
covered([LJ, E3], [0.5, z3])
covered([LJ, E4], [0.5, z4])

# ================================================================================================
#  WORKSHOPS AND LABS to the north-west: plain shells with shut doors
# ================================================================================================
def pane(p, look, w, z0, z1):
    with b.at((p[0], p[1], 0), look + 90):
        b.quad(WHITE, (-w / 2 - 0.09, -0.02, z0 - 0.09), (w / 2 + 0.09, -0.02, z0 - 0.09), (w / 2 + 0.09, -0.02, z1 + 0.09), (-w / 2 - 0.09, -0.02, z1 + 0.09))
        for s in (-1, 1):
            b.quad(PANE, (min(0.03 * s, s * w / 2), -0.04, z0), (max(0.03 * s, s * w / 2), -0.04, z0), (max(0.03 * s, s * w / 2), -0.04, z1), (min(0.03 * s, s * w / 2), -0.04, z1))


def shell(X0_, Y0_, X1_, Y1_, h=7.2, roof='gable', pitch=20, rows=2, blind='', zb=-2.0, step=4.6):
    """A plain block given in model coordinates (x along the front, y into the site). blind: faces w e s n without windows."""
    u0, v0, u1, v1 = Y0_, X0_, Y1_, X1_
    mass(CREAM, u0, v0, zb, u1, v1, h, name='shell')
    box(BRICK, u0 - 0.03, v0 - 0.03, zb, u1 + 0.03, v1 + 0.03, 0.55, skip='zZ')
    for (k, look, a, c) in (('w', -90, (u0, v0), (u1, v0)), ('e', 90, (u0, v1), (u1, v1)), ('s', 180, (u0, v0), (u0, v1)), ('n', 0, (u1, v0), (u1, v1))):
        line(*a, *c, look, [h - 0.4] + ([3.9] if rows > 1 else []))
        if k in blind:
            continue
        L_ = math.hypot(c[0] - a[0], c[1] - a[1])
        n = max(1, int(L_ / step))
        for i in range(n):
            t = (i + 0.5) / n
            p = (a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t)
            for r_ in range(rows):
                z = 1.6 + r_ * 3.5 if rows > 1 else 3.2
                pane(p, look, 1.9, z, z + (1.6 if rows > 1 else 2.0))
    if roof == 'flat':
        box(CONC, u0, v0, h - 0.02, u1, v1, h, skip='zxXyY')
        for (x0, y0, x1, y1) in ((u0, v0, u1, v0 + 0.2), (u0, v1 - 0.2, u1, v1), (u0, v0, u0 + 0.2, v1), (u1 - 0.2, v0, u1, v1)):
            box(CREAM, x0, y0, h, x1, y1, h + 0.6, skip='z')
    else:
        b.roof(TILE, u0, v0, u1, v1, h, pitch=pitch, overhang=0.45, kind='gable', ridge='x' if u1 - u0 >= v1 - v0 else 'y', gable=CREAM, soffit=CREAM, name='r_shell')


shell(-79, 55, -50.5, 107, h=6.4, rows=1, pitch=16)                     # central workshop
shell(-91, 67, -79, 93.8, h=4.6, rows=1, pitch=14, blind='e')
shell(-50.4, 51.4, -34.5, 62.0, h=7.2, blind='n')
shell(-29.0, 47.5, -8.0, 60.0, h=7.6, roof='flat')
shell(-50.0, 62.2, -2.3, 67.5, h=4.2, rows=1, roof='flat', blind='ns')
shell(-49.4, 70.0, -26.4, 99.0, h=7.2)
shell(-23.2, 67.5, -17.5, 104.0, h=5.0, rows=1, pitch=18, blind='s')
shell(-40.6, 104.5, -15.0, 133.0, h=7.4)
shell(-13.3, 67.0, 1.5, 111.0, h=7.2)
shell(-10.3, 111.8, 22.5, 143.0, h=7.6)
shell(22.9, 112.6, 45.0, 132.0, h=7.2, blind='w')
for (p, look, z, code, x_) in (((100.0, -50.5), 90, 0.05, 'CENTRAL WORKSHOP', 5.2), ((90.0, -49.4), -90, 0.05, 'MECHANICAL|ENGG. LABS', 3.0), ((80.0, -13.3), -90, 0.05, 'CHEMICAL|ENGG. LABS', 3.0), ((118.0, -40.6), -90, 0.05, 'ELECTRICAL|ENGG. LABS', 3.0), ((112.6, 34.0), 180, -0.35, 'PROJECT|LABS', 2.4)):
    shut_door(p, look, z, code, double=True, w=1.2, h=2.5, label=False)
    a = math.radians(look)
    board(code.replace('|', ' '), (p[0] + math.cos(a) * 0.05, p[1] + math.sin(a) * 0.05), z + 3.05, look, x_, 0.42, **GR)

# ================================================================================================
#  MARKERS
# ================================================================================================
b.zone('a_pu', (T, T, ZG - 0.3), (SX0 - T, HY - T, ZC), cam=3.2, label='Placement Unit')
b.zone('a_pu_front', (0, PF - 0.2, ZG - 0.4), (13.4, 0, ZK - 0.4), cam=4.4, indoor=0.15)
b.zone('a_way', (SX0 - 0.4, -8.6, 0.0), (SX1 + 0.4, 0, 3.4), cam=4.4, indoor=0.15)
b.zone('a_gate', (SX0, 0, ZG - 0.3), (SX1, HY, ZC), cam=3.4, indoor=0.6)
b.zone('a_street', (SX0, HY, ZG - 0.3), (SX1 + 0.3, YN, ZC), cam=3.6, indoor=0.35)
b.zone('a_street_up', (SX0, HY, ZA - 0.2), (SX1 + 0.3, YN, ZU - 0.3), cam=3.6, indoor=0.35)
b.zone('a_stair', (SX1 + 0.2, VN, ZG - 0.3), (NX, 47.0, ZU - 0.3), cam=2.8, indoor=0.6)
for n, r in (('w', (17.9, 11.2, 51.3, 14.2)), ('n', (48.3, 14.2, 51.3, CY1)), ('e', (17.9, CY1, 51.3, VN))):
    b.zone('a_ver_' + n, (r[0], r[1], ZG - 0.3), (r[2], r[3], ZC), cam=3.8, indoor=0.3)
    b.zone('a_veu_' + n, (r[0], r[1], ZA - 0.2), (r[2], r[3], ZU - 0.3), cam=3.8, indoor=0.3)
b.zone('a_lt_way', (51.3, CY1, ZG - 0.3), (63.8, VN, ZC), cam=3.4, indoor=0.6)
b.zone('a_pavilion', (17.9, 17.6, ZG - 0.3), (28.1, 29.4, ZC), cam=3.8, indoor=0.3)

b.marker('entrance', 'main', (DU, -4.2, apron_z(DU, -4.2) + 0.05), facing(90), place='main_building')
b.marker('entrance', 'passage', (UM, -4.2, apron_z(UM, -4.2) + 0.05), facing(90))
n = 0
for u in (0.5, 3.5, 6.5, 9.5, 12.5, 15.5, 18.0):         # nobody plants a tree or parks a lamp on the way in
    for v in (-9.0, -6.5, -4.0):
        b.spawn('aclear%d' % n, (u, v, apron_z(u, v))); n += 1
for q in ((66, 38.4), (68.6, 39.8), (71.5, 42.6), (74.5, 45.6), (70.5, 37.4), (74.5, 36.4), (78.5, 35.2), (82.5, 34.2), (85.5, 33.6)):
    b.spawn('aclear%d' % n, (*q, 0.4)); n += 1

NPC = [  # u, v, z, look, extras
    (16.9, 20.5, ZG, 180, dict(line='Pragati se spiral binding karwa li, report ab tak likhi nahi.')),
    (16.8, 21.5, ZG, 230, dict(line='IC? Seedha jao, Pragati pe left.')),
    (17.0, 33.0, ZG, 180, dict(line='Placement Unit ke bahar sabke joote itne chamak kyun rahe hain?')),
    (15.2, 7.0, ZG, 70, dict(line='Interview andar hai. Main bahar practice kar raha hoon.', sex='m')),
    (30.0, 12.3, ZG, 90, dict(line='Chem lab ka coat hostel mein reh gaya. Phir se.')),
    (49.2, 22.0, ZG, 180, dict(line='HSS elective le lo. Attendance chill hai, readings nahi.')),
    (15.2, 31.0, ZA, 0, dict(line='Upar se seedha atrium. Neeche se seedha chai.')),
]
for i, (x, y, z, lk, ex_) in enumerate(NPC):
    b.marker('person', 'a%d' % i, (x, y, z), facing(lk), **ex_)
with b.at((DOME[0], DOME[1], 0), DANG):
    b.marker('person', 'a_shop', (12.5, 8.6, ZG), facing(200), line='Bees page, double side. Prof ko single side chahiye tha.', shop='pragati')
    b.marker('person', 'a_lane', (17.4, 15.4, ZG), facing(180), line='Yeh B-Dome ke theek neeche hai. Upar chai mat girana.')
    b.marker('sound', 'pragati', (10.0, 7.5, ZG + 1.2), kind='fan', radius=7.0)
b.marker('sound', 'a_street', (UM, 24.0, ZG + 1.5), kind='chatter', radius=11.0)

b.finish()
me = bpy.data.meshes.new('COL_mesh_apron')
me.from_pydata(RV, [], RF); me.update()
ob = bpy.data.objects.new('COL_mesh_apron', me)
bpy.context.scene.collection.objects.link(ob)
b.export(os.path.join(ROOT, 'public', 'models', 'mab_a.glb'))
if '--preview' in sys.argv:
    out = os.path.join(ROOT, 'screenshots', 'wip')
    preview(os.path.join(out, 'maba_front.png'), cam=(-50, -10, 26), look=(16, 14, 4))
    preview(os.path.join(out, 'maba_top.png'), cam=(0, 60, 260), look=(0, 60.1, 0), ortho=210)
    preview(os.path.join(out, 'maba_south.png'), cam=(20, -60, 36), look=(26, 14, 4))
    preview(os.path.join(out, 'maba_link.png'), cam=(110, 60, 45), look=(58, 22, 3))
