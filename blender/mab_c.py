"""C wing of the Main Academic Building: the three-storey block between the B-Dome and the D-Spine, with the
covered street through it, the brick arches at the spine's west end, the paved way down from the forecourt,
one classroom that can be entered, and the covered walk to LT-1 and LT-2.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/mab_c.py

Model frame: origin = the south-west corner of the wing (outline vertex 64 of OpenStreetMap r5571281, world
262.16, -98.25), +X along the south front (15 degrees north of east), +Y towards the dome. z = 0 is the pad of the
main building (62.81 m), the same as in b_dome.py, whose right-hand link starts where this street ends (y = YN).

Levels: the ground falls one storey from the forecourt to the lawn on this side, so the lower floor (ZG) is at
grade towards the D-Spine and the cafeteria, and the floor above it (ZA) is level with the dome's atrium.
"""
import sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
CAMPUS = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))
_T = CAMPUS['terrain']
_H = np.fromfile(os.path.join(ROOT, 'public/data', _T['file']), dtype=np.uint16)
OX, OZ, ANG, Y0 = 262.16, -98.25, 15.0, 62.81
_ca, _sa = math.cos(math.radians(ANG)), math.sin(math.radians(ANG))


def to_world(x, y):
    return (OX + x * _ca - y * _sa, OZ - (x * _sa + y * _ca))


def gz(x, y):
    """Terrain height at a model point, in model z."""
    wx, wz = to_world(x, y)
    fx, fz = (wx - _T['x0']) / _T['cell'], (wz - _T['z0']) / _T['cell']
    ix, iz = int(fx), int(fz)
    ax, az = fx - ix, fz - iz
    i = iz * _T['nx'] + ix
    h00, h01, h10, h11 = (float(_H[k]) * _T['scale'] + _T['min'] for k in (i, i + 1, i + _T['nx'], i + _T['nx'] + 1))
    if ax + az <= 1:
        return h00 + ax * (h01 - h00) + az * (h10 - h00) - Y0
    return h11 + (1 - ax) * (h10 - h11) + (1 - az) * (h01 - h11) - Y0


# ------------------------------------------------------------------------------------------------ plan
ZG, ZA, ZU, ZE = 1.35, 5.2, 9.0, 12.5     # lower floor, main floor, upper floor, eaves
ZC = ZA - 0.3                             # ceiling of the lower floor
ZB = -0.35                                # walls go down to here
T = 0.25
SX0, SX1 = 14.2, 17.6                     # the street (clear width between the wall and the column line)
YN = 51.2                                 # north end of the street: the link to the dome starts here
HX, HY = 17.6, 12.0                       # south hall: x 0..HX, y 0..HY
YP = -0.9                                 # front of the portal bay (x 10.3..17.6)
CX0, CX1, CY0, CY1 = 17.6, 48.3, 14.2, 38.0   # courtyard
VW = 3.0                                  # width of the verandahs
ARCH2 = 5.75                              # brick arch into the hall, on the axis of the spine's stair

reset()
b = Builder('mab_c')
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
# classroom
ICREAM = b.mat('plaster_int_cream', '#F1E7CF')
IWHITE = b.mat('plaster_int_white', '#F2F0EA')
BOARD = b.mat('fabric_board_green', '#2C5A3C')
DESK = WHITE
CHAIR = b.mat('metal_chair', '#8B8E90', rough=0.6)
CURT = b.mat('fabric_curtain', '#D08A3E', two_sided=True)
GLASS = b.mat('glass_window', '#9FC4D8', alpha=0.25, two_sided=True, rough=0.05)


# ------------------------------------------------------------------------------------------------ helpers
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


def line(x0, y0, x1, y1, look, zs, h=0.15, pr=0.025):
    """Thin brown bands on a wall face."""
    L, a = math.hypot(x1 - x0, y1 - y0), look + 90
    with b.at(((x0 + x1) / 2, (y0 + y1) / 2, 0), a):
        for z in zs:
            b.box(BAND, (-L / 2, -pr, z), (L / 2, 0, z + h), skip='YxX')


BOARDS = 0


def board(text, p, z, look, w, h, **k):
    """Lettering: the plugin draws all of these in one mesh (src/plugins/mab.plugin.ts)."""
    global BOARDS
    b.marker('board', 'b%02d' % BOARDS, (p[0], p[1], z), facing(look), text=text, w=float(w), h=float(h), **k)
    BOARDS += 1


def shut_door(p, look, z, code=None, double=False, w=1.0, h=2.15):
    """A closed room door drawn on a wall, with its number beside it. The plugin answers when it is tried."""
    W = w * (1.8 if double else 1)
    with b.at((p[0], p[1], 0), look + 90):
        b.box(WHITE, (-W / 2 - 0.08, -0.07, z), (-W / 2, 0, z + h + 0.08), skip='Yz')
        b.box(WHITE, (W / 2, -0.07, z), (W / 2 + 0.08, 0, z + h + 0.08), skip='Yz')
        b.box(WHITE, (-W / 2, -0.07, z + h), (W / 2, 0, z + h + 0.08), skip='YxX')
        b.quad(WOOD, (-W / 2, -0.03, z), (W / 2, -0.03, z), (W / 2, -0.03, z + h), (-W / 2, -0.03, z + h))
        if double:
            b.box(PANE, (-0.012, -0.036, z), (0.012, -0.03, z + h), skip='YzZ')
        for s in ((-1, 1) if double else (1,)):
            x = s * (W / 4 if double else 0.0)
            b.quad(PANE, (x - 0.12, -0.036, z + 1.35), (x + 0.12, -0.036, z + 1.35), (x + 0.12, -0.036, z + 1.85), (x - 0.12, -0.036, z + 1.85))
            hx = s * 0.12 if double else W / 2 - 0.14
            b.box(PANE, (hx - 0.02, -0.09, z + 0.95), (hx + 0.02, -0.03, z + 1.15), skip='Y')
    if code:
        a = math.radians(look)
        n, t = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        o = W / 2 + 0.42
        ww = 0.52 if len(code) < 6 else 0.95
        o = W / 2 + 0.16 + ww / 2
        board(code, (p[0] + t[0] * o + n[0] * 0.02, p[1] + t[1] * o + n[1] * 0.02), z + 1.7, look, ww, 0.2 if '|' not in code else 0.4)
        b.marker('cdoor', code.split('|')[0].replace(' ', '').replace('&', '').lower() + ('_%d' % int(z)), (p[0] + n[0] * 0.5, p[1] + n[1] * 0.5, z), facing(look), room=code.replace('|', ' '))


def parapet(x0, y0, x1, y1, z, h=1.0, t=0.14, c=True):
    """Low cream wall of a verandah with a stone coping and open slots, as in the courtyard photograph."""
    L, a = math.hypot(x1 - x0, y1 - y0), math.degrees(math.atan2(y1 - y0, x1 - x0))
    with b.at((x0, y0, 0), a):
        b.box(CREAM, (0, -t / 2, z), (L, t / 2, z + 0.62), skip='z')
        b.box(CREAM, (0, -t / 2 - 0.03, z + h - 0.12), (L, t / 2 + 0.03, z + h), skip='')
        n = max(1, round(L / 1.3))
        for i in range(n + 1):
            x = min(max(L * i / n, 0.06), L - 0.06)
            b.box(CREAM, (x - 0.06, -t / 2, z + 0.62), (x + 0.06, t / 2, z + h - 0.12), skip='zZ')
        if c:
            k = max(1, math.ceil(L / 24))
            for i in range(k):
                b.collider_box((L * (i + 0.5) / k, 0, z + h / 2), (L / k / 2, t / 2, h / 2), name='parapet')


def tubes(x, y, z, along='x'):
    d = (0.6, 0.05) if along == 'x' else (0.05, 0.6)
    box(TUBE, x - d[0], y - d[1], z - 0.06, x + d[0], y + d[1], z - 0.005, skip='Z')


def brick_arch(p, look, inner, top, half=0.32, sides=(0.6, 0.6), z=ZG, spring=1.95, rise=1.15, wedge=None):
    """A red-brick arch with two white bands, 2 * inner wide, its wall going up to `top` (or along `wedge`, a function
    of the sideways position). p = middle of the opening on the floor; it is walked through along `look`."""
    N = 14
    zs = z + spring
    topf = wedge or (lambda v: top)
    ar = lambda v: zs + rise * math.sqrt(max(0.0, 1 - (v / inner) ** 2))
    with b.at((p[0], p[1], 0), look + 90):
        vs = [-inner + 2 * inner * i / N for i in range(N + 1)]
        if 0.0 not in vs:
            vs = sorted(vs + [0.0])
        for v0, v1 in zip(vs, vs[1:]):
            for s in (-1, 1):
                b.quad(BRICK, (v0, s * half, ar(v0)), (v1, s * half, ar(v1)), (v1, s * half, topf(v1)), (v0, s * half, topf(v0)), face=(0, s, 0))
            b.quad(BRICK, (v0, -half, ar(v0)), (v1, -half, ar(v1)), (v1, half, ar(v1)), (v0, half, ar(v0)), face=(0, 0, -1))
            # white ring round the opening
            for s in (-1, 1):
                f = 1 + 0.16 / inner
                b.quad(WHITE, (v0, s * (half + 0.015), ar(v0)), (v1, s * (half + 0.015), ar(v1)), (v1 * f, s * (half + 0.015), ar(v1) + 0.16), (v0 * f, s * (half + 0.015), ar(v0) + 0.16), face=(0, s, 0))
        for s, w in ((-1, sides[0]), (1, sides[1])):
            a, c = s * inner, s * (inner + w)
            lo, hi = min(a, c), max(a, c)
            zt = min(topf(a), topf(c))
            b.box(BRICK, (lo, -half, ZB), (hi, half, zt), skip='z')
            if abs(topf(a) - topf(c)) > 1e-3:
                for q in (-1, 1):
                    b.tri(BRICK, (c, q * half, zt), (a, q * half, zt), (a, q * half, topf(a)), face=(0, q, 0))
            for zz in (zs - 0.05, z + 0.85):
                b.box(WHITE, (lo - 0.02, -half - 0.02, zz), (hi + 0.02, half + 0.02, zz + 0.14), skip='')
            b.collider_box(((lo + hi) / 2, 0, (ZB + zt) / 2), ((hi - lo) / 2, half, (zt - ZB) / 2), name='arch')
        b.collider_box((0, 0, (zs + rise + topf(0)) / 2), (inner, half, max(0.05, (topf(0) - zs - rise) / 2)), name='arch_top')


def floor_slab(x0, y0, x1, y1, z, m=None, name='floor', thick=0.3, under=None):
    box(m or FLOOR, x0, y0, z - thick, x1, y1, z, skip='xXyYz')
    if under:
        b.quad(under, (x0, y0, z - thick), (x0, y1, z - thick), (x1, y1, z - thick), (x1, y0, z - thick), face=(0, 0, -1))
    solid(x0, y0, z - thick, x1, y1, z, name)


# ================================================================================================
#  FLOORS
# ================================================================================================
def ground_slab(x0, y0, x1, y1):
    floor_slab(x0, y0, x1, y1, ZG, thick=0.9, name='ground')


ground_slab(0, 0, 10.3, HY)                         # hall
ground_slab(10.3, YP, HX, HY)
ground_slab(SX0, HY, SX1, YN)                       # street
ground_slab(17.6, 11.2, 51.3, 14.2)                 # south verandah
ground_slab(48.3, 14.2, 51.3, 41.0)                 # east verandah
ground_slab(17.6, 38.0, 48.3, 41.0)                 # north verandah
ground_slab(17.6, 41.0, 21.9, YN)                   # north stair
ground_slab(17.6, 17.6, 28.1, 30.1)                 # courtyard pavilion
ground_slab(51.3, 38.0, 63.8, 41.0)                 # way out to the lecture theatres
# outer faces of the plinth where it can be seen
box(BRICK, CX0, 14.2, 0.0, CX1, 14.23, ZG - 0.02, skip='yxXz')
box(BRICK, CX0, 37.97, 0.0, CX1, 38.0, ZG - 0.02, skip='YxXz')
box(BRICK, 48.27, 14.2, 0.0, 48.3, 38.0, ZG - 0.02, skip='XyYz')

# courtyard lawn: level, two steps of a hand below the verandahs
ZL = ZG - 0.1
box(LAWN, CX0, CY0, ZL - 0.3, CX1, CY1, ZL, skip='zxXyY')
solid(CX0, CY0, ZL - 0.8, CX1, CY1, ZL, 'lawn')

# ================================================================================================
#  WALLS AND MASSES
# ================================================================================================
# ---- south pavilion: open hall below, closed rooms above, gable towards the forecourt
W = lambda s, w, z0=0.0, z1=2.1, kind='door': dict(s=s, w=w, z0=z0, z1=z1, kind=kind)
box(BRICK, -0.04, -0.04, ZB, 0.0, HY, ZG + 0.05, skip='zX')                                     # brick base, west front
b.wall(CREAM, (T / 2, 0), (T / 2, HY), ZB, ZC, t=T, name='sp_w',
       openings=[W(1.6, 1.3, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window'), W(4.7, 2.6, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window'), W(9.1, 1.3, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window')])
for y, w in ((2.25, 1.3), (6.0, 2.6), (9.75, 1.3)):
    with b.at((T / 2, 0, 0), 90):
        b.window(WHITE, GLASS, (0, 0), y - w / 2, w, ZG + 0.95, ZG + 2.75, mullions=1 if w < 2 else 3)
b.wall(CREAM, (0, T / 2), (10.3, T / 2), ZB, ZC, t=T, name='sp_s',
       openings=[W(0.9, 1.6, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window'), W(ARCH2 - 2.35, 4.7, 0, ZC - ZB, 'gap'), W(8.6, 1.2, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window')])
with b.at((0, T / 2, 0), 0):
    b.window(WHITE, GLASS, (0, 0), 0.9, 1.6, ZG + 0.95, ZG + 2.75, mullions=1)
    b.window(WHITE, GLASS, (0, 0), 8.6, 1.2, ZG + 0.95, ZG + 2.75, mullions=1)
b.wall(CREAM, (0, HY - T / 2), (SX0, HY - T / 2), ZB, ZC, t=T, name='sp_n')
mass(CREAM, 0, 0, ZC, 10.3, HY, ZE, skip='zZ', name='sp_up')
b.quad(ICREAM, (T, T, ZC), (T, HY - T, ZC), (10.3, HY - T, ZC), (10.3, T, ZC), face=(0, 0, -1))
for look, xa, ya, xb, yb in ((180, 0, 0, 0, HY), (-90, 0, 0, 10.3, 0)):
    line(xa, ya, xb, yb, look, (ZA - 0.05, ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
for y, w, a in ((2.3, 0.7, 0), (6.0, 2.3, 1), (9.7, 0.7, 0)):       # west front: slit, big, slit; round head on top
    win((0, y), 180, w, ZA + 1.0, ZA + 2.75, mull=3 if a else 0, trans=2)
    win((0, y), 180, w, ZU + 0.75, ZU + 2.1 if a else ZU + 2.5, mull=3 if a else 0, trans=1, arch=0.8 if a else 0)
for x in (2.2, 5.15, 8.1):
    win((x, 0), -90, 1.5, ZA + 1.0, ZA + 2.75, mull=1)
    win((x, 0), -90, 1.5, ZU + 0.75, ZU + 2.1, mull=1)

# ---- portal bay (x 10.3..17.6): glazed hall with the stair, one flat roof with a skylight
b.wall(CREAM, (10.3, YP + T / 2), (HX, YP + T / 2), ZB, ZC, t=T, name='pt_s',
       openings=[W(0.9, 2.3, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window'), W(4.1, 2.3, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window')])
b.wall(CREAM, (10.3, YP + T / 2), (HX, YP + T / 2), ZC, ZU + 0.9, t=T, name='pt_s2',
       openings=[W(0.9, 5.5, 1.1, 3.4, 'window')])
with b.at((10.3, YP + T / 2, 0), 0):
    b.window(WHITE, GLASS, (0, 0), 0.9, 2.3, ZG + 0.95, ZG + 2.75, mullions=2)
    b.window(WHITE, GLASS, (0, 0), 4.1, 2.3, ZG + 0.95, ZG + 2.75, mullions=2)
    b.window(WHITE, GLASS, (0, 0), 0.9, 5.5, ZC + 1.1, ZC + 3.4, mullions=5)
mass(CREAM, 10.3, YP + T, ZB, 10.3 + T, T, ZU, skip='z', name='pt_w')
b.wall(CREAM, (HX - T / 2, YP), (HX - T / 2, 11.2), ZB, ZU + 0.9, t=T, name='pt_e')
line(10.3, YP, HX, YP, -90, (ZA - 0.05, ZU + 0.05))
floor_slab(10.3, YP, HX, HY, ZU, m=CONC, under=ICREAM, name='pt_roof')
box(CREAM, 10.3, YP, ZU, HX, YP + 0.2, ZU + 0.9, skip='z')
box(GLASS, 11.0, 4.0, ZU + 0.05, 14.0, 8.6, ZU + 0.5, skip='z')
box(WHITE, 10.9, 3.9, ZU, 14.1, 8.7, ZU + 0.12, skip='z')

# ---- west range: rooms between the street and the forecourt side, six bays of deep balconies above
YR0, YR1 = HY, 40.2
XR = 3.3
RC1 = 26.0                                # the classroom takes y 12..26
mass(CREAM, 4.6, YR0, ZC, SX0, YR1, ZE, skip='zZyY', name='wr_up')
mass(CREAM, XR, RC1, ZB, SX0, YR1, ZC, skip='zZyY', name='wr_low')
box(BRICK, XR - 0.04, YR0, ZB, XR, YR1, ZG + 0.05, skip='zXyY')
bay = (YR1 - YR0 - 2.4) / 6
for z in (ZA, ZU):
    box(CREAM, XR, YR0, z - 0.45, 4.6, YR1, z, skip='XyY')
box(CREAM, XR, YR0, ZE - 0.6, 4.6, YR1, ZE, skip='XyY')
for k in range(7):
    y = YR0 + 1.2 + bay * k
    box(CREAM, XR - 0.25, y - 0.45, ZB, XR + 0.35, y + 0.45, ZE, skip='z')
    box(CREAM, XR + 0.35, y - 0.12, ZA, 4.6, y + 0.12, ZE, skip='zZX')
    for z in (ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.5):
        box(BAND, XR - 0.275, y - 0.475, z, XR + 0.36, y + 0.475, z + 0.12, skip='XzZ')
for k in range(6):
    y = YR0 + 1.2 + bay * (k + 0.5)
    for z in (ZA, ZU):
        win((4.6, y), 180, 2.7, z + 0.7, z + 2.7, mull=3, trans=1)
        for i in range(4):
            box(GREEN, XR + 0.05, y - bay / 2 + 0.45, z + 0.3 + i * 0.22, XR + 0.09, y + bay / 2 - 0.45, z + 0.34 + i * 0.22, skip='yY')
    if YR0 + 1.2 + bay * k > RC1:
        win((XR, y), 180, 2.4, ZG + 0.95, ZG + 2.75, mull=2)
solid(XR, YR0, ZB, XR + 0.25, RC1, ZG + 0.95, 'wr_sill')

# ---- north pavilion
XP = 1.1
mass(CREAM, XP, YR1, ZB, SX0, YN, ZE, skip='zZ', name='np')
box(BRICK, XP - 0.04, YR1 - 0.04, ZB, XP, YN, ZG + 0.05, skip='zX')
line(XP, YR1, XP, YN, 180, (ZA - 0.05, ZA + 1.0, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
line(XP, YN, 13.3, YN, 90, (ZA - 0.05, ZA + 2.75, ZU + 0.75, ZU + 2.1, ZE - 0.35))
ym = (YR1 + YN) / 2
for dy, w, a in ((-3.6, 0.7, 0), (0, 2.3, 1), (3.6, 0.7, 0)):
    win((XP, ym + dy), 180, w, ZG + 0.95, ZG + 2.4, mull=3 if a else 0, trans=1)
    win((XP, ym + dy), 180, w, ZA + 1.0, ZA + 2.75, mull=3 if a else 0, trans=2)
    win((XP, ym + dy), 180, w, ZU + 0.75, ZU + 2.1 if a else ZU + 2.5, mull=3 if a else 0, trans=1, arch=0.8 if a else 0)
for x in (3.4, 6.6, 9.8):
    for z in (ZG, ZA, ZU):
        win((x, YN), 90, 1.5, z + 0.95, z + 2.6, mull=1)

# ---- north stair block (x 17.6..21.9) and north range
NX = 21.9
b.wall(CREAM, (SX1 + 0.1, 42.6), (SX1 + 0.1, YN), ZB, ZU + 0.9, t=0.2, name='ns_w')
b.wall(CREAM, (SX1, YN - T / 2), (NX, YN - T / 2), ZB, ZU + 0.9, t=T, name='ns_n')
with b.at((0, YN, 0), 0):
    pass
for z in (ZG + 1.6, ZA + 1.0):
    win((19.75, YN), 90, 2.2, z, z + 1.7, mull=2)
floor_slab(SX1, 41.0, NX, YN, ZU, m=CONC, under=ICREAM, name='ns_roof')
box(CREAM, SX1, YN - 0.2, ZU, NX, YN, ZU + 0.9, skip='z')
box(GLASS, 18.2, 43.4, ZU + 0.05, 21.3, 49.4, ZU + 0.5, skip='z')
box(WHITE, 18.1, 43.3, ZU, 21.4, 49.5, ZU + 0.12, skip='z')
mass(CREAM, NX, 41.0, ZB, 50.0, 51.4, ZE, skip='zZ', name='nr')
line(NX, 51.4, 50.0, 51.4, 90, (ZA - 0.05, ZU - 0.05, ZE - 0.35))
for k in range(8):
    x = NX + (50.0 - NX) * (k + 0.5) / 8
    for z in (ZG, ZA, ZU):
        win((x, 51.4), 90, 1.9, z + 0.95, z + 2.65, mull=2)
    win((x, 41.0), -90, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)

# ---- east range with the north-east block; a passage under it leads out to LT-1 and LT-2
EX0, EX1 = 51.3, 61.5
mass(CREAM, EX0, 14.2, ZB, EX1, 38.0, ZC, skip='zZy', name='er_low')
mass(CREAM, EX0, 41.0, ZB, 63.8, 51.0, ZC, skip='zZ', name='ne_low')
mass(CREAM, EX0, 14.2, ZC, EX1, 51.0, ZE, skip='zZy', name='er_up')
b.quad(ICREAM, (EX0, 38, ZC), (EX0, 41, ZC), (63.8, 41, ZC), (63.8, 38, ZC), face=(0, 0, -1))
floor_slab(EX1, 38.0, 63.8, 51.0, ZA, m=CONC, name='ne_ledge')
box(CREAM, EX1, 37.9, ZC, 63.9, 51.1, ZA + 0.5, skip='zZx')
b.column(CREAM, 63.5, 38.25, ZB, ZC, 0.5, name='ne_col')
line(EX1, 14.2, EX1, 51.0, 0, (ZA + 0.55, ZU - 0.05, ZE - 0.35))
for k in range(9):
    y = 14.2 + (51.0 - 14.2) * (k + 0.5) / 9
    for z in (ZA, ZU):
        win((EX1, y), 0, 1.9, z + 0.95, z + 2.65, mull=2)
    if y < 37:
        win((EX1, y), 0, 1.9, ZG + 0.95, ZG + 2.65, mull=2)
        win((EX0, y), 180, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)
for x in (54.2, 58.6):
    for z in (ZG, ZA, ZU):
        win((x, 51.0), 90, 1.7, z + 0.95, z + 2.65, mull=2)

# ---- south range: the labs, with its long side to the D-Spine
mass(CREAM, 22.3, -0.4, ZB, 60.2, 11.2, ZE, skip='zZ', name='sr')
mass(CREAM, HX, 1.5, ZB, 22.3, 11.2, ZE, skip='zZX', name='sr_w')
mass(CREAM, 51.3, 11.2, ZB, 60.2, 14.2, ZE, skip='zZy', name='sr_e')
box(BRICK, 22.3, -0.44, ZB, 60.24, -0.4, ZG + 0.05, skip='zY')
line(22.3, -0.4, 60.2, -0.4, -90, (ZA - 0.05, ZA + 2.8, ZU - 0.05, ZU + 2.7, ZE - 0.35))
line(60.2, -0.4, 60.2, 14.2, 0, (ZA - 0.05, ZU - 0.05, ZE - 0.35))
for k in range(10):
    x = 22.3 + (60.2 - 22.3) * (k + 0.5) / 10
    for z in (ZG, ZA, ZU):
        win((x, -0.4), -90, 1.9, z + 0.95, z + 2.65, mull=2)
    if x < 51:
        win((x, 11.2), 90, 1.9, ZU + 1.1, ZU + 2.5, mull=2, trans=0)
for k in range(11):
    x = 22.3 + (60.2 - 22.3) * k / 10
    box(CREAM, x - 0.28, -0.72, ZB, x + 0.28, -0.4, ZE - 0.4, skip='zY')
for y in (3.0, 7.0, 11.0):
    for z in (ZG, ZA, ZU):
        win((60.2, y), 0, 1.7, z + 0.95, z + 2.65, mull=2)
for z in (ZG, ZA, ZU):
    win((19.95, 1.5), -90, 2.2, z + 0.95, z + 2.65, mull=2)

# ---- the closed room fronts along the street above the verandah roof
for y in (15.5, 20.5, 25.5, 30.5, 35.5):
    win((SX0, y), 0, 2.2, ZU + 1.1, ZU + 2.5, mull=2, trans=0)

# ================================================================================================
#  VERANDAHS: columns, main floor, its roof, eaves with green struts
# ================================================================================================
runs = [  # (first column point, last column point, bays, direction the verandah looks to)
    ((SX1, 14.2), (SX1, 38.0), 6, 0),
    ((SX1, 14.2), (48.3, 14.2), 8, 90),
    ((48.3, 14.2), (48.3, 38.0), 6, 180),
    ((SX1, 38.0), (48.3, 38.0), 8, -90),
]
CS = 0.5
seen = set()
for (x0, y0), (x1, y1), n, look in runs:
    ca, sa = math.cos(math.radians(look)), math.sin(math.radians(look))
    for i in range(n + 1):
        x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n
        key = (round(x, 1), round(y, 1))
        corner = i in (0, n)
        if key not in seen:
            seen.add(key)
            b.column(CREAM, x, y, ZL - 0.2, ZU - 0.3, CS, name='vcol')
            box(FLOOR, x - 0.29, y - 0.29, ZL - 0.2, x + 0.29, y + 0.29, ZG + 0.14, skip='z')
        if not corner:          # a V of dark green struts under the eave
            z0, z1 = ZU - 1.55, ZU - 0.42
            px, py = x + ca * CS / 2, y + sa * CS / 2
            for s in (-1, 1):
                b.tube(GREEN, (px, py, z0), (px + ca * 1.1 - sa * s * 0.85, py + sa * 1.1 + ca * s * 0.85, z1), 0.05, 4)
    # beam under the main floor, parapet, eave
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
vfloor(48.3, 14.2, 51.3, 41.0)
vfloor(17.6, 38.0, 48.3, 41.0)
# street: the bit of its east side between the hall and the south verandah is open, its north end meets the link
box(CREAM, SX0, YN - 0.2, ZU, SX1, YN, ZU + 0.9, skip='z')
box(CREAM, SX0 - 0.0, YN - 0.02, ZC, SX1, YN, ZA - 0.001, skip='zZxXy')

# ---- main floor of the hall, with the stairwell left open
WX0, WX1, WY0, WY1 = 10.55, 14.05, 3.4, 8.3
for r in ((10.3, YP, HX, WY0), (WX1, WY0, HX, HY), (10.3, WY1, WX1, HY)):
    floor_slab(*r, ZA, under=ICREAM, name='main')
box(CREAM, 10.3, WY0, ZC, WX0, WY1, ZA, skip='zx')
box(CREAM, WX0, WY1 - 0.02, ZC, WX1, WY1, ZA, skip='zZY')
box(CREAM, WX1, WY0, ZC, WX1 + 0.02, WY1, ZA, skip='zZX')
# ---- north stair landing on the main floor
floor_slab(SX1, 41.0, NX, 42.6, ZA, under=ICREAM, name='main')
box(CREAM, SX1 + 0.2, 42.58, ZC, NX, 42.6, ZA, skip='zZy')


def dogleg(xa, xb, y0, flip, name, wall_end):
    """Two flights of twelve steps between the lower and the main floor. xa..xb = clear width, y0 = foot and head."""
    run, n, h = 0.28, 12, (ZA - ZG) / 2
    w = (xb - xa - 0.1) / 2
    x_up, x_ret = (xb - w / 2, xa + w / 2) if flip else (xa + w / 2, xb - w / 2)
    y1 = y0 + run * n
    b.stairs(FLOOR, (x_up, y0, ZG), 90, w, h, n, run=run, name=name + '_a')
    box(FLOOR, xa, y1, ZG + h - 0.25, xb, wall_end, ZG + h, skip='')
    solid(xa, y1, ZG + h - 0.25, xb, wall_end, ZG + h, name + '_landing')
    b.stairs(FLOOR, (x_ret, y1, ZG + h), -90, w, h, n, run=run, closed=False, name=name + '_b')
    # soffit and closed store under the return flight and the landing
    b.quad(ICREAM, (x_ret - w / 2, y0, ZA - 0.3), (x_ret + w / 2, y0, ZA - 0.3), (x_ret + w / 2, y1, ZG + h - 0.3), (x_ret - w / 2, y1, ZG + h - 0.3), face=(0, 0, -1))
    ys = y0 + 1.5
    mass(ICREAM, x_ret - w / 2, ys, ZG, x_ret + w / 2, wall_end, ZG + h - 0.25, name=name + '_store')
    mass(ICREAM, x_up - w / 2, y1, ZG, x_up + w / 2, wall_end, ZG + h - 0.25, name=name + '_store')
    m = (xa + xb) / 2
    b.rail(GREEN, [(m + (0.03 if flip else -0.03), y0, ZG), (m + (0.03 if flip else -0.03), y1, ZG + h)], 0.95, post_every=1.1, name=name + '_rail')
    b.rail(GREEN, [(m + (-0.03 if flip else 0.03), y1, ZG + h), (m + (-0.03 if flip else 0.03), y0, ZA)], 0.95, post_every=1.1, name=name + '_rail')
    return x_up, w


xu, wu = dogleg(WX0, WX1, WY0, True, 'stair_s', WY1)
# guards round the well on the main floor
b.rail(GREEN, [(xu - wu / 2, WY0, ZA), (WX1 + 0.05, WY0, ZA)], 1.05, bars=4, name='well')
b.rail(GREEN, [(WX1 + 0.05, WY0, ZA), (WX1 + 0.05, WY1, ZA)], 1.05, bars=4, name='well')
b.rail(GREEN, [(WX1 + 0.05, WY1 + 0.05, ZA), (WX0, WY1 + 0.05, ZA)], 1.05, bars=4, name='well')
# open side of the return flight and of the half landing, towards the hall
yh, zh = WY0 + 0.28 * 12, ZG + (ZA - ZG) / 2
b.rail(GREEN, [(WX0 + 0.05, yh, zh), (WX0 + 0.05, WY0, ZA)], 0.95, post_every=1.1, name='stair_s_rail')
b.rail(GREEN, [(WX0 + 0.05, WY1 - 0.05, zh), (WX0 + 0.05, yh, zh)], 0.95, post_every=1.1, name='stair_s_rail')
b.rail(GREEN, [(WX0 + 0.05, WY1 - 0.05, zh), (WX1 - 0.05, WY1 - 0.05, zh)], 0.95, post_every=1.1, name='stair_s_rail')

xu, wu = dogleg(SX1 + 0.3, 21.8, 42.6, True, 'stair_n', 47.8)
b.rail(GREEN, [(xu - wu / 2, 42.6, ZA), (NX, 42.6, ZA)], 1.05, bars=4, name='well')
box(CREAM, SX1 + 0.2, 47.8, ZG, NX, 48.0, ZU, skip='zZxX')
solid(SX1 + 0.2, 47.8, ZG, NX, 48.0, ZU, 'ns_back')

# ---- lower-floor columns in the hall, benches, notice boards
for (x, y) in ((2.7, 3.9), (2.7, 8.1), (10.05, 1.9), (10.05, 9.9)):
    b.column(CREAM, x, y, ZG, ZC, 0.5, name='hcol')
    box(BRICK, x - 0.29, y - 0.29, ZG, x + 0.29, y + 0.29, ZG + 1.05, skip='z')
    box(FLOOR, x - 0.32, y - 0.32, ZG + 1.05, x + 0.32, y + 0.32, ZG + 1.1)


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
        b.seat('c%d' % SEATN, (x + math.cos(a) * t, y + math.sin(a) * t, z + 0.45), look=look)
        SEATN += 1


for y, n in ((2.25, 1), (6.0, 2), (9.75, 1)):
    bench(0.62, y, 1.4 * n, 90); bench_seats(0.62, y, 1.4 * n, 90, 0, n=2 * n)


def noticeboard(p, look, w, name, title, text, lines=()):
    with b.at((p[0], p[1], 0), look + 90):
        b.box(BOARD, (-w / 2, -0.05, ZG + 1.05), (w / 2, 0, ZG + 2.2), skip='Y')
        b.box(WOOD, (-w / 2 - 0.05, -0.07, ZG + 1.0), (w / 2 + 0.05, 0, ZG + 1.05), skip='Y')
        b.box(WOOD, (-w / 2 - 0.05, -0.07, ZG + 2.2), (w / 2 + 0.05, 0, ZG + 2.25), skip='Y')
        n = int(w / 0.42)
        for i in range(n):
            x = -w / 2 + w * (i + 0.5) / n
            zz = ZG + 1.18 + 0.37 * ((i * 7) % 5) / 5
            b.quad((IWHITE, CURT, IWHITE)[i % 3], (x - 0.15, -0.056, zz), (x + 0.13, -0.056, zz), (x + 0.13, -0.056, zz + 0.42), (x - 0.15, -0.056, zz + 0.42))
    a = math.radians(look)
    b.marker('info', name, (p[0] + math.cos(a) * 0.6, p[1] + math.sin(a) * 0.6, ZG + 1.5), facing(look), title=title, text=' | '.join([text, *lines]))


noticeboard((4.6, HY - T), -90, 3.4, 'wing', 'C Wing notice board', 'Tut section change ki list lag gayi hai. Apna naam khud dhoondo.',
            ['C301: MATH F111 tutorial, 9:00', 'C305: PHY F111 tutorial, 10:00', 'Labs: lab coat ke bina entry nahi, bahane bhi nahi.', 'LOST: ek scientific calculator, C302 ki last bench. Sentimental value hai (aur end sem bhi).'])
noticeboard((SX0, 34.6), 0, 2.6, 'street', 'Notice', 'B-Dome seedha aage, IC uske neeche. D-Spine peeche brick arch se.',
            ['Cycle andar chalana mana hai, haath mein lekar jao.', 'Exam week: corridor mein chup rehna. Please. Sach mein.'])

# ================================================================================================
#  ROOFS
# ================================================================================================
b.roof(TILE, 0, 0, 10.3, HY, ZE, pitch=26, overhang=0.35, kind='gable', gable=CREAM, soffit=CREAM, name='r_sp')
b.roof(TILE, XP, YR1, SX0, YN, ZE, pitch=26, overhang=0.35, kind='gable', gable=CREAM, soffit=CREAM, name='r_np')
b.roof(TILE, XR, YR0 + 0.36, SX0, YR1 - 0.36, ZE, pitch=24, overhang=0.5, kind='gable', ridge='y', gable=CREAM, soffit=CREAM, name='r_wr')
b.roof(TILE, NX, 41.0, 50.0, 51.4, ZE, pitch=24, overhang=0.5, kind='gable', gable=CREAM, soffit=CREAM, name='r_nr')
b.roof(TILE, EX0, 14.8, EX1, 51.0, ZE, pitch=24, overhang=0.5, kind='gable', ridge='y', gable=CREAM, soffit=CREAM, name='r_er')
b.roof(TILE, HX, -0.4, 60.2, 14.2 - 3.0, ZE, pitch=24, overhang=0.5, kind='gable', gable=CREAM, soffit=CREAM, name='r_sr')
b.roof(TILE, 51.3, 9.0, 60.2, 14.2, ZE - 0.02, pitch=20, overhang=0.3, kind='gable', gable=CREAM, soffit=CREAM, collide=False, name='r_se')


def coping(x, y0, y1, pitch, over=0.35):
    """Cream coping along the slopes of a gable that faces west, a hand above the tiles (as on the real pavilions)."""
    ym, t = (y0 + y1) / 2, math.tan(math.radians(pitch))
    h = (ym - y0 + over) * t
    for s in (-1, 1):
        ye = ym + s * (ym - y0 + over)
        for (xa, f) in ((x - over - 0.06, -1), (x - over + 0.3, 1)):
            b.quad(CREAM, (xa, ye, ZE - 0.2), (xa, ye, ZE + 0.18), (xa, ym, ZE + h + 0.18), (xa, ym, ZE + h - 0.25), face=(f, 0, 0))
        b.quad(CREAM, (x - over - 0.06, ye, ZE + 0.18), (x - over + 0.3, ye, ZE + 0.18), (x - over + 0.3, ym, ZE + h + 0.18), (x - over - 0.06, ym, ZE + h + 0.18), face=(0, s, 1))


coping(0, 0, HY, 26)
coping(XP, YR1, YN, 26)

# ---- courtyard pavilion: open study corner below, a closed room with a tiled hip roof above
PX0, PX1, PY0, PY1 = 17.6, 28.1, 17.6, 30.1
for x in (21.1, 24.5, 27.85):
    for y in (17.85, 21.9, 25.8, 29.85):
        b.column(CREAM, x, y, ZG, ZC, 0.42, name='pcol')
        box(FLOOR, x - 0.25, y - 0.25, ZG, x + 0.25, y + 0.25, ZG + 0.14, skip='z')
floor_slab(PX0 + 0.2, PY0, PX1, PY1, ZA, m=CONC, under=ICREAM, name='pv')
box(CREAM, PX0 + 0.2, PY0 - 0.06, ZC - 0.25, PX1 + 0.06, PY1 + 0.06, ZA + 0.02, skip='xzZ')
box(BRICK, PX0, PY0 - 0.03, 0.4, PX1 + 0.03, PY1 + 0.03, ZG - 0.02, skip='xzZ')
mass(CREAM, 19.6, PY0 + 0.2, ZA, PX1 - 0.2, PY1 - 0.2, ZU - 0.5, name='pv_up')
b.roof(TILE, 19.6, PY0 + 0.2, PX1 - 0.2, PY1 - 0.2, ZU - 0.5, pitch=22, overhang=0.7, kind='hip', ridge='y', soffit=CREAM, name='r_pv')
for y in (20.0, 23.85, 27.7):
    win((PX1 - 0.2, y), 0, 1.9, ZA + 0.95, ZA + 2.5, mull=2)
    win((19.6, y), 180, 1.9, ZA + 0.95, ZA + 2.5, mull=2)
for x in (21.7, 25.7):
    win((x, PY0 + 0.2), -90, 1.7, ZA + 0.95, ZA + 2.5, mull=2)
    win((x, PY1 - 0.2), 90, 1.7, ZA + 0.95, ZA + 2.5, mull=2)
for (x, y) in ((22.8, 20.0), (22.8, 23.85), (22.8, 27.7), (26.2, 20.0), (26.2, 27.7)):    # study tables with benches
    box(FLOOR, x - 0.4, y - 0.9, ZG + 0.72, x + 0.4, y + 0.9, ZG + 0.76)
    box(BRICK, x - 0.12, y - 0.55, ZG, x + 0.12, y + 0.55, ZG + 0.72, skip='zZ')
    b.collider_box((x, y, ZG + 0.38), (0.4, 0.9, 0.38), name='ptable')
    for s in (-1, 1):
        bench(x + s * 0.85, y, 1.7, 90); bench_seats(x + s * 0.85, y, 1.7, 90, 180 if s > 0 else 0)
box(PANE, 27.3, 24.9, ZG, 27.62, 25.5, ZG + 1.25); solid(27.3, 24.9, ZG, 27.62, 25.5, ZG + 1.25, 'cooler')
box(WHITE, 27.27, 24.87, ZG + 1.25, 27.65, 25.53, ZG + 1.3)

# ---- frangipani in a square planter
FX, FY = 38.2, 26.0
for r in ((-1.5, -1.5, 1.5, -1.25), (-1.5, 1.25, 1.5, 1.5), (-1.5, -1.25, -1.25, 1.25), (1.25, -1.25, 1.5, 1.25)):
    box(CREAM, FX + r[0], FY + r[1], ZL - 0.1, FX + r[2], FY + r[3], ZL + 0.32, c=True, skip='z', name='planter')
box(WOOD, FX - 1.25, FY - 1.25, ZL, FX + 1.25, FY + 1.25, ZL + 0.2, skip='zxXyY')
solid(FX - 1.25, FY - 1.25, ZL - 0.1, FX + 1.25, FY + 1.25, ZL + 0.2, 'soil')
b.collider_cyl((FX, FY, ZL + 1.1), 0.16, 1.1, name='trunk')
import random
rnd = random.Random(4)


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
for (x, y, w) in ((33.0, 15.6, 2.0), (33.0, 36.6, 2.0)):      # two stone seats on the lawn's edge
    bench(x, y, w, 0, ZL); bench_seats(x, y, w, 0, 90 if y < 20 else -90, ZL)

# ================================================================================================
#  THE WAY IN: spine stair -> brick arch, porch towards the forecourt, paved ramp
# ================================================================================================
# the landing where the spine's stair arrives (its last treads run into it)
PVY = -3.45
floor_slab(1.2, PVY, 10.3, 0.0, ZG, thick=1.6, name='landing')
box(BRICK, 1.2, PVY, ZB, 10.33, 0.0, ZG - 0.02, skip='zZxY')
# short piece of roof between the spine's roof and the arch, same section as the walkway (eave 3.3, pitch 0.55)
RZ = ZG + 3.05 + 2.1 * 0.55
sec = lambda v: RZ - 0.55 * abs(v)
ex = lambda y: ARCH2 + (-2.7 - y) * -0.064 * 0        # the stair's axis is within a hand of this line
for s in (-1, 1):
    b.quad(TILE, (ARCH2 + s * 3.3, -2.75, sec(3.3) + 0.12), (ARCH2 + s * 3.3, -0.02, sec(3.3) + 0.12), (ARCH2, -0.02, sec(0) + 0.12), (ARCH2, -2.75, sec(0) + 0.12),
           uv=[(0, 0), (2.7, 0), (2.7, 3.77), (0, 3.77)], face=(s, 0, 1.6))
    b.quad(CREAM, (ARCH2 + s * 3.3, -2.75, sec(3.3)), (ARCH2 + s * 3.3, -0.02, sec(3.3)), (ARCH2, -0.02, sec(0)), (ARCH2, -2.75, sec(0)), face=(-s, 0, -1.6))
    b.box(CREAM, (ARCH2 + min(s * 3.3, s * 3.34), -2.75, sec(3.3) - 0.04), (ARCH2 + max(s * 3.3, s * 3.34), -0.02, sec(3.3) + 0.13))
    b.collider_box((ARCH2 + s * 1.65, -1.39, sec(1.65) + 0.06), (1.88, 1.36, 0.07), rot=Matrix.Rotation(s * math.atan(0.55), 4, 'Y'), name='link_roof')
brick_arch((ARCH2, -0.12), -90, 1.72, ZC, sides=(0.63, 0.63), half=0.34, spring=1.95, rise=1.15, wedge=lambda v: min(ZC, sec(v) - 0.01))
for s in (-1, 1):           # plaster between the brick and the slope of the roof
    for (yy, f) in ((-0.03, -1), (T, 1)):
        b.poly(CREAM, [(ARCH2 + s * 1.18, yy, ZC), (ARCH2 + s * 2.36, yy, sec(2.36) - 0.05), (ARCH2 + s * 2.36, yy, ZC)], face=(0, f, 0))
box(CREAM, ARCH2 - 2.35, 0.0, ZC - 0.02, ARCH2 + 2.35, T, ZC, skip='xXyYZ')

# porch: gable towards the forecourt on tapered brick piers, the first arch behind it
PY, PH = -1.9, 2.55
PXA, PXB = -4.6, 2.6
PRZ = ZG + 4.7
psec = lambda v: PRZ - 0.55 * abs(v)
for s in (-1, 1):
    ye = PY + s * PH
    b.quad(TILE, (PXA - 0.5, ye, psec(PH) + 0.12), (PXB + 0.3, ye, psec(PH) + 0.12), (PXB + 0.3, PY, PRZ + 0.12), (PXA - 0.5, PY, PRZ + 0.12), uv=[(0, 0), (8, 0), (8, 2.9), (0, 2.9)], face=(0, s, 1.6))
    b.quad(CREAM, (PXA - 0.5, ye, psec(PH)), (PXB + 0.3, ye, psec(PH)), (PXB + 0.3, PY, PRZ), (PXA - 0.5, PY, PRZ), face=(0, -s, -1.6))
    b.box(CREAM, (PXA - 0.5, min(ye, ye + s * 0.04), psec(PH) - 0.04), (PXB + 0.3, max(ye, ye + s * 0.04), psec(PH) + 0.13))
    b.quad(CREAM, (PXA - 0.5, ye, psec(PH) - 0.12), (PXA - 0.5, ye, psec(PH) + 0.14), (PXA - 0.5, PY, PRZ + 0.14), (PXA - 0.5, PY, PRZ - 0.14), face=(-1, 0, 0))
    b.collider_box(((PXA + PXB) / 2 - 0.1, PY + s * PH / 2, psec(PH / 2) + 0.06), ((PXB - PXA) / 2 + 0.4, PH / 2 * 1.14, 0.07), rot=Matrix.Rotation(-s * math.atan(0.55), 4, 'X'), name='porch_roof')
brick_arch((1.55, PY), 180, 1.42, 0, sides=(0.62, 0.42), half=0.32, spring=1.9, rise=1.1, wedge=lambda v: psec(v) - 0.01)


def pier(x, y, z, top):
    """Tapered brick foot with a cream post, as along the spine."""
    lo = min(gz(x + dx, y + dy) for dx in (-0.4, 0.4) for dy in (-0.4, 0.4)) - 0.3
    r0, r1 = 0.42, 0.29
    for (a, c) in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
        b.quad(BRICK, (x + a[0] * r0, y + a[1] * r0, lo), (x + c[0] * r0, y + c[1] * r0, lo), (x + c[0] * r1, y + c[1] * r1, z + 1.25), (x + a[0] * r1, y + a[1] * r1, z + 1.25), face=(a[0] + c[0], a[1] + c[1], 0))
    box(FLOOR, x - 0.32, y - 0.32, z + 1.25, x + 0.32, y + 0.32, z + 1.31)
    box(CREAM, x - 0.17, y - 0.17, z + 1.31, x + 0.17, y + 0.17, top, skip='zZ')
    solid(x - 0.4, y - 0.4, lo, x + 0.4, y + 0.4, z + 1.3, 'pier')
    solid(x - 0.18, y - 0.18, z + 1.3, x + 0.18, y + 0.18, top, 'post')


# ---- the ramp: a smooth line from the forecourt's edge to the arch, never below the ground
ctrl = [(-31.5, -10.2), (-27.0, -8.2), (-22.0, -6.0), (-16.5, -4.0), (-11.0, -2.6), (-5.5, -1.95), (-1.0, PY), (1.9, PY)]


def spline(P, n=8):
    out = []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t ** 3) for a in (0, 1)))
    return out + [P[-1]]


PATH = spline(ctrl)
acc = [0.0]
for p, q in zip(PATH, PATH[1:]):
    acc.append(acc[-1] + math.hypot(q[0] - p[0], q[1] - p[1]))
hw = [1.55 + 0.9 * max(0.0, 1 - s / 7.0) ** 1.5 for s in acc]          # opens out towards the forecourt
dirs = []
for i in range(len(PATH)):
    p, q = PATH[max(0, i - 1)], PATH[min(len(PATH) - 1, i + 1)]
    L = math.hypot(q[0] - p[0], q[1] - p[1]); dirs.append(((q[0] - p[0]) / L, (q[1] - p[1]) / L))
off = lambda i, v: (PATH[i][0] - dirs[i][1] * v, PATH[i][1] + dirs[i][0] * v)
need = [max(gz(*off(i, hw[i] * k / 6)) for k in range(-6, 7)) + 0.07 for i in range(len(PATH))]
need[-1] = ZG
# the gentlest line that stays above the ground, is no steeper than SL anywhere and meets the arch at floor level
for SL in [0.18 + 0.005 * k for k in range(40)]:
    hz = [max(ZG, max(need[j] - SL * abs(acc[i] - acc[j]) for j in range(len(PATH)))) for i in range(len(PATH))]
    if hz[-1] <= ZG + 0.001:
        break
for _ in range(4):
    hz = [max(need[i], (hz[max(0, i - 1)] + hz[i] * 2 + hz[min(len(hz) - 1, i + 1)]) / 4) for i in range(len(hz))]
hz[-1] = ZG + 0.004
print('[mab_c] ramp profile', SL, ' '.join('%.1f:%.2f(%.2f)' % (acc[i], hz[i], need[i]) for i in range(0, len(PATH), 3)))
grade = max(abs(hz[i + 1] - hz[i]) / max(1e-6, acc[i + 1] - acc[i]) for i in range(len(PATH) - 1))
print('[mab_c] ramp: length %.1f, from %.2f to %.2f, steepest %.3f' % (acc[-1], hz[0], hz[-1], grade))
RV, RF = [], []


def tri_quad(m, pts, uv=None):
    b.poly(m, [pts[0], pts[1], pts[2]], uv=[uv[0], uv[1], uv[2]] if uv else None, face=(0, 0, 1))
    b.poly(m, [pts[0], pts[2], pts[3]], uv=[uv[0], uv[2], uv[3]] if uv else None, face=(0, 0, 1))
    k = len(RV)
    RV.extend(pts); RF.extend([(k, k + 1, k + 2), (k, k + 2, k + 3)])


for i in range(len(PATH) - 1):
    j = i + 1
    for va, vb, m in ((-1, -0.86, BAND), (-0.86, 0.86, PAVER), (0.86, 1, BAND)):
        q = [(*off(i, hw[i] * va), hz[i]), (*off(j, hw[j] * va), hz[j]), (*off(j, hw[j] * vb), hz[j]), (*off(i, hw[i] * vb), hz[i])]
        tri_quad(m, q, [(acc[i], hw[i] * va), (acc[j], hw[j] * va), (acc[j], hw[j] * vb), (acc[i], hw[i] * vb)])
    for s in (-1, 1):       # grass bank down to the ground, one in one and a half
        def foot(n):
            z = hz[n]
            for k in range(1, 30):
                v = hw[n] + k * 0.2
                zz = hz[n] - max(0.0, k * 0.2 - 0.1) / 1.5
                p = off(n, s * v)
                if zz <= gz(*p) + 0.0 or (p[1] > -0.06 and p[0] > -0.4):
                    break
            return (*p, min(zz, gz(*p)) - 0.12 if not (p[1] > -0.06 and p[0] > -0.4) else zz)
        fa, fb = foot(i), foot(j)
        if s > 0 and off(j, hw[j])[0] > 0.1:
            continue
        ta, tb = (*off(i, s * hw[i]), hz[i]), (*off(j, s * hw[j]), hz[j])
        tri_quad(LAWN, [ta, tb, fb, fa])
for (x, y) in ((PXA, PY - 2.05), (PXA, PY + 2.05), (-1.5, PY - 2.05)):
    i = min(range(len(PATH)), key=lambda k: math.hypot(PATH[k][0] - x, PATH[k][1] - y))
    pier(x, y, hz[i], psec(2.05))

# ---- covered walk from the wing to the two lecture theatres: concrete slab on square cream posts
def covered(pts, zs, w=1.5):
    for (p, q, za, zc) in zip(pts, pts[1:], zs, zs[1:]):
        L, a = math.hypot(q[0] - p[0], q[1] - p[1]), math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))
        with b.at((p[0], p[1], 0), a):
            e = 0.62
            b.quad(FLOOR, (-e, -w, za), (L + e, -w, zc), (L + e, w, zc), (-e, w, za), face=(0, 0, 1))
            for s in (-1, 1):
                b.quad(BRICK, (-e, s * w, za - 1.4), (L + e, s * w, zc - 1.4), (L + e, s * w, zc), (-e, s * w, za), face=(0, s, 0))
            b.quad(BRICK, (L + e, -w, zc - 1.4), (L + e, w, zc - 1.4), (L + e, w, zc), (L + e, -w, zc), face=(1, 0, 0))
            b.collider_ramp((-e, 0, za), (L + e, 0, zc), 2 * w, 0.6, name='ltwalk')
            zt = max(za, zc) + 3.0
            b.box(CREAM, (-e, -w - 0.35, zt), (L + e, w + 0.35, zt + 0.32), top=CONC)
            b.collider_box((L / 2, 0, zt + 0.16), (L / 2 + e, w + 0.35, 0.16), name='ltroof')
            n = max(1, round(L / 4.0))
            for i in range(n + 1):
                x = min(max(L * i / n, 0.9), L - 0.4)
                for s in (-1, 1):
                    b.column(CREAM, x, s * (w - 0.05), min(za, zc) - 1.2, zt, 0.34, name='ltpost')


LJ = (66.6, 39.5)
covered([(63.8 + 0.62, 39.5), LJ], [ZG, 1.2])
covered([LJ, (76.6, 28.7)], [1.2, 0.98])
covered([LJ, (75.4, 49.6), (80.0, 53.6)], [1.2, 1.02, 0.98])

# ================================================================================================
#  DOORS AND BOARDS
# ================================================================================================
for (y, c, c2) in ((29.5, 'C302', 'C402'), (37.6, 'C303', 'C403'), (45.5, 'C304', 'C404')):
    shut_door((SX0, y), 0, ZG, c)
    shut_door((SX0, y), 0, ZA, c2)
shut_door((SX0, 18.5), 0, ZA, 'C401')
for (x, c, c2) in ((26.0, 'C305', 'FACULTY|CHAMBERS'), (35.0, 'C306', 'SEMINAR|ROOM'), (44.0, 'C307', 'TUTORIAL|ROOM')):
    shut_door((x, 41.0), -90, ZG, c); shut_door((x, 41.0), -90, ZA, c2)
    for dx in (3.0, 5.2):
        for z in (ZG, ZA):
            win((x + dx, 41.0), -90, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
for (y, c, c2) in ((20.0, 'C308', 'STAFF|ROOM'), (32.0, 'TUT ROOM', 'PROJECT|LAB')):
    shut_door((EX0, y), 180, ZG, c, double=(c == 'C308')); shut_door((EX0, y), 180, ZA, c2)
    for dy in (-3.2, 3.2):
        for z in (ZG, ZA):
            win((EX0, y + dy), 180, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
for (x, c, c2) in ((25.0, 'PHYSICS|LAB', 'INSTRU|LAB'), (36.0, 'CHEMISTRY|LAB', 'EEE LAB'), (46.5, 'BIOLOGY|LAB', 'STORE')):
    shut_door((x, 11.2), 90, ZG, c, double=True); shut_door((x, 11.2), 90, ZA, c2, double=True)
    for dx in (-4.0, 3.6):
        for z in (ZG, ZA):
            win((x + dx, 11.2), 90, 1.6, z + 1.0, z + 2.3, mull=1, trans=0)
for y in (32.6, 48.6):
    win((SX0, y), 0, 1.6, ZG + 1.0, ZG + 2.3, mull=1, trans=0)
for y in (15.0, 22.0, 26.0, 33.0, 41.6, 48.9):
    win((SX0, y), 0, 1.6, ZA + 1.0, ZA + 2.3, mull=1, trans=0)
shut_door((10.3, 1.6), 0, ZA, 'C405')

GR = dict(bg='#1F7A4D', fg='#ffffff', border='#ffffff')
half1, half2 = 0.32, 0.34
board('MAIN BUILDING  C WING', (1.55 - half1 - 0.02, PY), ZG + 3.42, 180, 2.3, 0.3, **GR)
board('D-SPINE  LIBRARY', (1.55 + half1 + 0.02, PY + 0.55), ZG + 3.28, 0, 0.9, 0.18, **GR)
board('C WING', (ARCH2, -0.12 - half2 - 0.02), ZG + 3.28, -90, 1.0, 0.24, **GR)
board('D-SPINE  \u00b7  LIBRARY', (ARCH2, T + 0.02 + 0.1), ZG + 3.3, 90, 1.9, 0.24, **GR)
board('\u2191 B-DOME|\u2191 CAFETERIA (IC)|\u2191 LT-1  LT-2|\u2190 C301 - C308|\u2192 LABS', (10.05 - 0.28, 1.9), ZG + 1.95, 180, 0.9, 0.95, **GR) if False else None
board('B-DOME  IC \u2192|C301 - C308 \u2192|LABS \u2192|LT-1  LT-2 \u2192', (ARCH2 - 0.0, HY - T - 0.02 - 0.0), ZG + 2.78, -90, 1.7, 0.72, **GR) if False else None
# hanging boards across the street: read from the south (towards the dome) and from the north (towards the spine)
def hang(x, y, z, look, text, w, h, back=None):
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


hang(ARCH2 + 1.0, 2.7, ZC - 0.62, -90, 'B-DOME \u2192|C WING  LABS  LT-1  LT-2 \u2192', 2.5, 0.5)
hang(15.9, HY + 0.6, ZC - 0.6, -90, '\u2191 B-DOME  \u00b7  CAFETERIA|LABS  \u00b7  LT-1  LT-2 \u2192', 2.6, 0.5, 'D-SPINE  \u2192|LIBRARY  \u2192')
hang(15.9, 37.2, ZC - 0.6, -90, '\u2191 B-DOME  \u00b7  CAFETERIA|LT-1  LT-2 \u2192', 2.6, 0.5, '\u2191 D-SPINE  \u00b7  LIBRARY|\u2190 LT-1  LT-2')
hang(15.9, 50.6, ZC - 0.6, -90, '\u2191 CAFETERIA  \u00b7  B-DOME', 2.6, 0.3, 'C WING|D-SPINE  \u2191')
hang(15.9, HY + 0.6, ZU - 0.95, -90, '\u2191 B-DOME', 2.0, 0.3, '\u2193 D-SPINE  \u00b7  LIBRARY')
hang(15.9, 50.6, ZU - 0.95, -90, '\u2191 B-DOME ATRIUM', 2.4, 0.3, 'C WING  C401 - C404')
hang(49.8, 39.5, ZC - 0.6, 180, '\u2191 LT-1  LT-2', 1.8, 0.3)
hang(62.6, 39.5, ZC - 0.6, 0, 'C WING  \u00b7  B-DOME', 2.2, 0.3)
hang(SX1 + 2.0, 42.75, ZC - 0.32, -90, '\u2191 C401 - C404  \u00b7  B-DOME', 2.2, 0.22)

# lights along the street and the verandahs (every tube is drawn; every second one also lights up)
k = 0
for y in (14.5, 19.5, 24.5, 29.5, 34.5, 39.5, 44.5, 49.0):
    for z in (ZC, ZU - 0.3):
        tubes(15.9, y, z, 'y')
    if k % 2 == 0:
        b.light('st%d' % k, (15.9, y, ZC - 0.5), color='#F4F6FF', power=11, range=11)
        b.light('su%d' % k, (15.9, y, ZU - 0.8), color='#F4F6FF', power=9, range=11)
    k += 1
for (x, y) in ((22, 12.7), (30, 12.7), (38, 12.7), (46, 12.7), (22, 39.5), (30, 39.5), (38, 39.5), (46, 39.5), (57, 39.5)):
    tubes(x, y, ZC)
    if x < 50:
        tubes(x, y, ZU - 0.3)
for y in (18, 26, 34):
    tubes(49.8, y, ZC, 'y'); tubes(49.8, y, ZU - 0.3, 'y')
for (x, y) in ((30, 12.7), (46, 12.7), (30, 39.5), (46, 39.5), (57, 39.5), (49.8, 26)):
    b.light('v%d_%d' % (int(x), int(y)), (x, y, ZC - 0.5), color='#F4F6FF', power=10, range=11)
for (x, y) in ((2.8, 3.0), (2.8, 9.0), (7.6, 3.0), (7.6, 9.0), (15.9, 2.0), (15.9, 8.0)):
    tubes(x, y, ZC)
b.light('hall_a', (4.0, 5.5, ZC - 0.6), color='#FFF1D8', power=15, range=13)
b.light('hall_b', (15.4, 4.0, ZC - 0.6), color='#FFF1D8', power=12, range=11)
b.light('hall_up', (15.4, 5.0, ZU - 0.8), color='#FFF1D8', power=10, range=11)
b.light('porch', (-1.4, PY, ZG + 3.2), color='#FFD9A0', power=14, range=11)
b.light('arch', (ARCH2, -1.6, ZG + 3.4), color='#FFD9A0', power=12, range=10)
b.light('pav', (23.0, 23.8, ZC - 0.5), color='#FFF1D8', power=13, range=12)
for y in (20.0, 27.7):
    tubes(22.8, y, ZC); tubes(26.2, y, ZC)
tubes(19.7, 41.8, ZC); tubes(19.7, 45.0, ZU - 0.3)

# ================================================================================================
#  CLASSROOM C301 (x 3.3..14.2, y 12..26)
# ================================================================================================
CRX0, CRX1, CRY0, CRY1 = XR + T, SX0 - T, HY, RC1
DY0, DY1 = 13.0, 24.0          # its two doors on the street
door_ops = [W(DY0 - HY, 1.05, ZG - ZB, ZG - ZB + 2.15, 'gap'), W(3.6, 2.2, ZG - ZB + 1.1, ZG - ZB + 2.3, 'window'), W(7.2, 2.2, ZG - ZB + 1.1, ZG - ZB + 2.3, 'window'), W(DY1 - HY, 1.05, ZG - ZB, ZG - ZB + 2.15, 'gap')]
b.wall(CREAM, (SX0 - T / 2, HY), (SX0 - T / 2, RC1), ZB, ZC, t=T, openings=door_ops, name='cr_e')
wops = []
for k in range(4):
    y = YR0 + 1.2 + bay * (k + 0.5)
    if y + 1.3 < RC1:
        wops.append(W(y - 1.2 - HY, 2.4, ZG + 0.95 - ZB, ZG + 2.75 - ZB, 'window'))
b.wall(CREAM, (XR + T / 2, HY), (XR + T / 2, RC1), ZB, ZC, t=T, openings=wops, name='cr_w')
for s, (hy, al) in enumerate(((DY0 + 0.02, 90), (DY1 + 1.03, -90))):
    b.door('c301_%s' % 'ab'[s], (SX0 - T / 2, hy), ZG, 1.01, 2.1, al, WOOD, open=95)
board('C301', (SX0 + 0.02, DY0 - 0.42), ZG + 1.7, 0, 0.52, 0.2)
board('C301', (SX0 + 0.02, DY1 + 1.5), ZG + 1.7, 0, 0.52, 0.2)
floor_slab(XR, HY, SX0, RC1, ZG, thick=0.9, name='cr_floor')
b.wall(CREAM, (XR, RC1 - 0.05), (SX0, RC1 - 0.05), ZB, ZC, t=0.1, name='cr_n')
b.quad(ICREAM, (XR + T, HY, ZC), (XR + T, RC1, ZC), (SX0 - T, RC1, ZC), (SX0 - T, HY, ZC), face=(0, 0, -1))
EXT = b.ntri
with b.obj('INT_class'):
    e = 0.012
    H = ZC - 0.22
    # linings, tiled ceiling, dark skirting
    b.quad(ICREAM, (CRX0, CRY0 + e, ZG), (CRX1, CRY0 + e, ZG), (CRX1, CRY0 + e, H), (CRX0, CRY0 + e, H), face=(0, 1, 0))
    b.quad(ICREAM, (CRX0, CRY1 - 0.1 - e, ZG), (CRX1, CRY1 - 0.1 - e, ZG), (CRX1, CRY1 - 0.1 - e, H), (CRX0, CRY1 - 0.1 - e, H), face=(0, -1, 0))
    b.quad(IWHITE, (CRX0, CRY0, H), (CRX1, CRY0, H), (CRX1, CRY1, H), (CRX0, CRY1, H), face=(0, 0, -1))
    for i in range(1, 9):
        x = CRX0 + (CRX1 - CRX0) * i / 9
        box(CHAIR, x - 0.012, CRY0, H - 0.008, x + 0.012, CRY1, H, skip='ZyY')
    for i in range(1, 12):
        y = CRY0 + (CRY1 - CRY0) * i / 12
        box(CHAIR, CRX0, y - 0.012, H - 0.008, CRX1, y + 0.012, H, skip='ZxX')
    for x in (6.2, 11.2):
        for y in (15.2, 18.8, 22.4):
            box(TUBE, x - 0.58, y - 0.28, H - 0.02, x + 0.58, y + 0.28, H - 0.009, skip='Z')
    for o in wops:
        with b.at((XR + T / 2, HY, 0), 90):
            b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], ZG + 0.95, ZG + 2.75, mullions=2)
        for (ya, yb) in ((o['s'] - 0.25, o['s'] + 0.3), (o['s'] + o['w'] - 0.3, o['s'] + o['w'] + 0.25)):    # orange curtains, pleated
            n = 5
            for i in range(n):
                y0_, y1_ = HY + ya + (yb - ya) * i / n, HY + ya + (yb - ya) * (i + 1) / n
                x0_, x1_ = CRX0 + (0.05 if i % 2 else 0.12), CRX0 + (0.12 if i % 2 else 0.05)
                b.quad(CURT, (x0_, y0_, ZG + 0.75), (x1_, y1_, ZG + 0.75), (x1_, y1_, ZG + 2.95), (x0_, y0_, ZG + 2.95), face=(1, 0, 0))
        b.tube(CHAIR, (CRX0 + 0.09, HY + o['s'] - 0.35, ZG + 2.97), (CRX0 + 0.09, HY + o['s'] + o['w'] + 0.35, ZG + 2.97), 0.015, 5)
    for o in door_ops:
        if o['kind'] == 'window':
            with b.at((SX0 - T / 2, HY, 0), 90):
                b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], ZB + o['z0'], ZB + o['z1'], mullions=2)
    # front (north wall): dais, green board, screen, table, lectern
    YF = CRY1 - 0.1
    box(FLOOR, 4.6, YF - 1.9, ZG, 12.6, YF, ZG + 0.18, c=True, skip='z', name='dais')
    box(BOARD, 5.0, YF - 0.06, ZG + 1.05, 8.7, YF - e, ZG + 2.45, skip='Y')
    for (x0, x1, z0, z1) in ((4.95, 8.75, ZG + 1.0, ZG + 1.05), (4.95, 8.75, ZG + 2.45, ZG + 2.5)):
        box(WOOD, x0, YF - 0.09, z0, x1, YF - e, z1, skip='Y')
    box(IWHITE, 9.1, YF - 0.12, ZG + 1.05, 11.7, YF - 0.1, ZG + 2.75)
    box(CHAIR, 9.0, YF - 0.17, ZG + 2.75, 11.8, YF - 0.05, ZG + 2.87)
    zt = ZG + 0.18
    box(DESK, 6.6, YF - 1.55, zt + 0.72, 8.4, YF - 0.95, zt + 0.77)
    for x in (6.75, 8.25):
        box(CHAIR, x - 0.03, YF - 1.3, zt, x + 0.03, YF - 1.2, zt + 0.72, skip='zZ')
    b.collider_box((7.5, YF - 1.25, zt + 0.38), (0.9, 0.3, 0.38), name='teacher')
    box(WOOD, 11.7, YF - 1.4, zt, 12.2, YF - 0.95, zt + 1.1, c=True, skip='z', name='lectern')
    box(PANE, 3.3 + T + 0.2, YF - 0.9, ZG, 3.3 + T + 0.7, YF - 0.3, ZG + 0.9)
    # clock beside the board, plain red digits come from the plugin's board mesh
    board('10:10', (12.6, YF - 0.03), ZG + 2.55, -90, 0.5, 0.18, bg='#1A1A1C', fg='#FF4A3A')
    # projector and fans
    b.cyl(IWHITE, (8.75, 21.0), 0.02, H - 0.5, H, 6, cap=False)
    box(IWHITE, 8.55, 20.85, H - 0.65, 8.95, 21.15, H - 0.5)
    for i, (x, y) in enumerate(((6.2, 17.0), (11.2, 17.0), (6.2, 20.6), (11.2, 20.6))):
        b.fan('c%d' % i, (x, y, H), CHAIR, CHAIR, radius=0.62, drop=0.4, speed=8.0)
    # seven rows of white tables, three blocks, grey chairs behind them (everybody looks north)
    k = 0
    for r in range(6):
        y = 13.6 + r * 1.42
        for xa, xb, n in ((4.35, 6.75, 4), (7.65, 10.05, 4), (10.95, 13.15, 3)):
            if r == 0 and xa > 10:
                continue        # clear way in from the back door
            box(DESK, xa, y + 0.42, ZG + 0.72, xb, y + 0.86, ZG + 0.76)
            for x in (xa + 0.15, xb - 0.15):
                box(CHAIR, x - 0.02, y + 0.6, ZG, x + 0.02, y + 0.68, ZG + 0.72, skip='zZ')
            b.collider_box(((xa + xb) / 2, y + 0.64, ZG + 0.38), ((xb - xa) / 2, 0.2, 0.38), name='desk')
            for i in range(n):
                x = xa + (xb - xa) * (i + 0.5) / n
                box(CHAIR, x - 0.2, y - 0.2, ZG + 0.42, x + 0.2, y + 0.18, ZG + 0.46)
                b.quad(CHAIR, (x - 0.19, y - 0.2, ZG + 0.56), (x + 0.19, y - 0.2, ZG + 0.56), (x + 0.19, y - 0.25, ZG + 0.86), (x - 0.19, y - 0.25, ZG + 0.86), face=(0, -1, 0))
                b.quad(CHAIR, (x - 0.19, y - 0.19, ZG + 0.56), (x + 0.19, y - 0.19, ZG + 0.56), (x + 0.19, y - 0.24, ZG + 0.86), (x - 0.19, y - 0.24, ZG + 0.86), face=(0, 1, 0))
                for (lx, ly) in ((-0.17, -0.18), (0.17, -0.18), (-0.17, 0.14), (0.17, 0.14)):
                    b.tube(CHAIR, (x + lx, y + ly, ZG), (x + lx, y + ly - (0.03 if ly < 0 else 0), ZG + (0.6 if ly < 0 else 0.42)), 0.011, 3)
                b.marker('cseat', 'cl%d' % k, (x, y - 0.02, ZG + 0.46), facing(90))
                k += 1
            b.collider_box(((xa + xb) / 2, y - 0.02, ZG + 0.23), ((xb - xa) / 2 - 0.05, 0.2, 0.23), name='chairs')
    print('[mab_c] classroom seats', k)
    b.light('cl_a', (7.0, 16.0, H - 0.5), color='#F4F6FF', power=16, range=13, always=True)
    b.light('cl_b', (9.5, 21.5, H - 0.5), color='#F4F6FF', power=16, range=13, always=True)

# ================================================================================================
#  MARKERS
# ================================================================================================
b.zone('hall', (0, YP, ZG - 0.3), (HX, HY, ZC), cam=3.8, indoor=0.6, label='C Wing')
b.zone('hall_up', (10.3, YP, ZA - 0.2), (HX, HY, ZU - 0.3), cam=3.4, indoor=0.6)
b.zone('street', (SX0, HY, ZG - 0.3), (SX1 + 0.3, YN, ZC), cam=3.6, indoor=0.35)
b.zone('street_up', (SX0, HY, ZA - 0.2), (SX1 + 0.3, YN, ZU - 0.3), cam=3.6, indoor=0.35)
b.zone('stair_n', (SX1 + 0.2, 41.0, ZG - 0.3), (NX, 48.0, ZU - 0.3), cam=2.8, indoor=0.6)
for n, r in (('s', (17.9, 11.2, 51.3, 14.2)), ('e', (48.3, 14.2, 51.3, 38.0)), ('n', (17.9, 38.0, 51.3, 41.0))):
    b.zone('ver_' + n, (r[0], r[1], ZG - 0.3), (r[2], r[3], ZC), cam=3.8, indoor=0.3)
    b.zone('veu_' + n, (r[0], r[1], ZA - 0.2), (r[2], r[3], ZU - 0.3), cam=3.8, indoor=0.3)
b.zone('lt_way', (51.3, 38.0, ZG - 0.3), (63.8, 41.0, ZC), cam=3.4, indoor=0.6)
b.zone('pavilion', (17.9, 17.6, ZG - 0.3), (28.1, 30.1, ZC), cam=3.8, indoor=0.3)
b.zone('porch', (PXA, PY - 2.0, ZG - 0.4), (2.0, 0.0, ZG + 3.6), cam=4.2, indoor=0.2)
b.zone('landing', (2.0, -2.6, ZG - 0.4), (9.3, 0.0, ZG + 3.6), cam=4.2, indoor=0.2)
b.zone('c301', (CRX0, CRY0, ZG - 0.3), (CRX1, CRY1, ZC), cam=2.7, label='C301')

i0 = min(range(len(PATH)), key=lambda k: abs(PATH[k][0] + 6.6))
b.marker('entrance', 'main', (PATH[i0][0], PATH[i0][1], hz[i0] + 0.05), facing(0), place='main_building')
# nobody plants a tree or parks a lamp on the way in
n = 0
for i in range(0, len(PATH), 3):
    for v in (-1.0, 0.0, 1.0):
        p = off(i, hw[i] * v * 1.25)
        b.spawn('clear%d' % n, (*p, hz[i])); n += 1
for (x, y) in ((3.0, -3.2), (6.0, -1.5), (9.0, -3.2), (68, 38), (70, 35.6), (72.5, 33), (75, 30.4), (69, 42), (71.5, 45), (74, 48), (77.5, 51.5), (65, 39.5)):
    b.spawn('clear%d' % n, (x, y, ZG)); n += 1

NPC = [  # x, y, z, look, extras
    (3.2, 5.6, ZG, 20, dict(line='Notice board pe naam dhoond raha tha. Mila nahi, phir bhi chill.', sex='m')),
    (4.1, 6.2, ZG, 200, dict(line='Yeh arch se seedha D-Spine. Udhar se library.')),
    (16.9, 23.0, ZG, 180, dict(line='C301 khula hai, baaki rooms ki chaabi security ke paas.')),
    (16.8, 24.0, ZG, 230, dict(line='B-Dome? Seedha jao, IC ke bagal se upar.')),
    (16.9, 34.4, ZG, 180, dict(line='Tut kahan hai aaj, C305 ya C306?')),
    (30.0, 12.3, ZG, 90, dict(line='Lab record submit karna hai, aur likha kuch nahi.')),
    (31.0, 12.8, ZG, 180, dict(line='Physics lab mein aaj phir reading galat aayi.')),
    (49.2, 22.0, ZG, 180, dict(line='Is courtyard ki shaanti, exam se pehle ki.')),
    (36.0, 39.2, ZG, -90, dict(line='Frangipani ke neeche photo sabki hai.')),
    (15.2, 33.0, ZA, 0, dict(line='Yahan se pura courtyard dikhta hai.')),
    (30.2, 13.5, ZA, 90, dict(line='Prof aa gaye kya? Main yahin hoon.')),
]
for i, (x, y, z, lk, ex_) in enumerate(NPC):
    b.marker('person', 'c%d' % i, (x, y, z), facing(lk), **ex_)
b.marker('sound', 'hall', (5.0, 6.0, ZG + 1.5), kind='chatter', radius=12.0)
b.marker('sound', 'pav', (23.0, 24.0, ZG + 1.5), kind='chatter', radius=10.0)
b.marker('sound', 'class', (8.0, 18.0, ZG + 2.5), kind='fan', radius=8.0)

b.finish()
me = bpy.data.meshes.new('COL_mesh_ramp')
me.from_pydata(RV, [], RF); me.update()
ob = bpy.data.objects.new('COL_mesh_ramp', me)
bpy.context.scene.collection.objects.link(ob)
print('[mab_c] exterior tris %d, classroom tris %d' % (EXT, b.ntri - EXT))
b.export(os.path.join(ROOT, 'public', 'models', 'mab_c.glb'))
if '--preview' in sys.argv:
    out = os.path.join(ROOT, 'screenshots', 'wip')
    preview(os.path.join(out, 'mabc_front.png'), cam=(-55, 10, 34), look=(20, 24, 5))
    preview(os.path.join(out, 'mabc_top.png'), cam=(24, 18, 160), look=(24, 18.1, 0), ortho=105)
    preview(os.path.join(out, 'mabc_south.png'), cam=(0, -42, 26), look=(14, 5, 4))
    preview(os.path.join(out, 'mabc_court.png'), cam=(46, 16, 11), look=(24, 30, 4))
