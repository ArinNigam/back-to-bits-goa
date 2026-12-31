"""New Academic Block (D side): four department buildings round a stepped stone courtyard with a stage in the middle.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/nab.py

Model frame: origin world (470, -44), +X 14.4 degrees north of east, +Y towards the DLTs. z = 0 is 72.7 m.
Outlines from OpenStreetMap (w1257355123/4/5/6); look from the owner's photographs and campus films (research/).
The ground falls one storey towards the DLTs, so the two north blocks have a lower floor facing a sunken garden, and
the two south blocks have one storey more above the court. tools/patch_nab.py shapes the terrain underneath.

  north-west  Electrical & Electronics     digital lab (lower floor), EM lab above it
  north-east  Computer Science             networking lab with the server room, DaSH lab above it
  south-west  Economics & Finance          south-east  Physics
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
G, F1, F2, F3, H = -3.15, 0.45, 4.05, 7.65, 3.6
EN, ES = F2 + H, F3 + H                    # eaves of the north and the south blocks
PLZ, GAR = -0.9, -3.3                      # plaza, sunken garden
CN, CS = 1.0, 4.0                          # mirror axes of the two halves

reset()
b = Builder('nab')
BRICK = b.mat('brick_nab', '#BC6E54')
CREAM = b.mat('plaster_band', '#E9D6AE')
WHITE = b.mat('plaster_white', '#F0EADC')
WALL = b.mat('plaster_corridor', '#EBDDBF')
TILE = b.mat('rooftile_orange', '#D4734F', two_sided=True)
WOOD = b.mat('wood_brown', '#6A4330', rough=0.6)
DOOR = b.mat('wood_door', '#A9774B', rough=0.5)
PANE = b.mat('metal_glazing', '#3A4B50', rough=0.18, metal=0.4)
GLOW = b.mat('night_window', '#7C6646', emit=2.6)
RAIL = b.mat('metal_rail', '#4A3329', rough=0.6)
FLOOR = b.mat('stone_floor_grey', '#A39C8E', rough=0.45)
PAVE = b.mat('paver_honey', '#CDB48E')
STAGE = b.mat('stone_stage', '#E4D7BC')
GRASS = b.mat('grass_strip', '#7F9E45')
LEAF = b.mat('grass_leaf', '#4A7D36', two_sided=True)
HEDGE = b.mat('grass_hedge', '#6F9A35')
BLOOM = b.mat('fabric_bloom', '#FBF6EA', two_sided=True)
PINK = b.mat('fabric_pink', '#E07C98', two_sided=True)
BARK = b.mat('wood_bark', '#8D7B68')
TUBE = b.mat('emit_tube', '#F4F6FF', emit=1.4)
IWALL = b.mat('plaster_int', '#F2EEE2')
METAL = b.mat('metal_grey', '#8B8E90', rough=0.55)
DARK = b.mat('metal_dark', '#23282B', rough=0.5)
GREENB = b.mat('fabric_board_green', '#2C5A3C')
WHITEB = b.mat('plaster_whiteboard', '#FBFBF8', rough=0.3)
SCREEN = b.mat('emit_screen', '#5FA8D8', emit=0.8)
LEDG = b.mat('emit_green', '#58F08A', emit=1.8)
LEDR = b.mat('emit_red', '#FF4A3A', emit=2.2)
BULB = b.mat('emit_bulb', '#FFD488', emit=2.6)
YEL = b.mat('plaster_yellow', '#F2C230')
BLUE = b.mat('metal_blue', '#2F6FA3', rough=0.5)
RED = b.mat('metal_red', '#B4362B', rough=0.5)
rnd = random.Random(7)


# ------------------------------------------------------------------------------------------------ helpers
def box(m, x0, y0, z0, x1, y1, z1, c=False, skip='', **k):
    b.box(m, (x0, y0, z0), (x1, y1, z1), collide=c, skip=skip, **k)


def solid(x0, y0, z0, x1, y1, z1, name='c'):
    x0, x1, y0, y1 = min(x0, x1), max(x0, x1), min(y0, y1), max(y0, y1)
    if x1 - x0 < 0.02 or y1 - y0 < 0.02 or z1 - z0 < 0.02: return
    nx, ny = math.ceil((x1 - x0) / 24), math.ceil((y1 - y0) / 24)
    for i in range(nx):
        for j in range(ny):
            xa, xb = x0 + (x1 - x0) * i / nx, x0 + (x1 - x0) * (i + 1) / nx
            ya, yb = y0 + (y1 - y0) * j / ny, y0 + (y1 - y0) * (j + 1) / ny
            b.collider_box(((xa + xb) / 2, (ya + yb) / 2, (z0 + z1) / 2), ((xb - xa) / 2, (yb - ya) / 2, (z1 - z0) / 2), name=name)


def block(x0, y0, x1, y1, z0, z1, holes=()):
    """Collider of a closed wing, without the rooms and stairs cut out of it."""
    x0, x1 = min(x0, x1), max(x0, x1)
    hs = [(min(h[0], h[2]), h[1], max(h[0], h[2]), h[3]) for h in holes]
    ys = sorted({y0, y1, *[min(max(v, y0), y1) for h in hs for v in (h[1], h[3])]})
    for ya, yb in zip(ys, ys[1:]):
        ym, cur = (ya + yb) / 2, x0
        for h in sorted(h for h in hs if h[1] < ym < h[3] and h[2] > x0 and h[0] < x1):
            solid(cur, ya, z0, max(cur, h[0]), yb, z1, 'mass'); cur = max(cur, h[2])
        solid(cur, ya, z0, x1, yb, z1, 'mass')


def slab(x0, y0, x1, y1, z, m=None, thick=0.3, under=WALL, c=True):
    x0, x1 = min(x0, x1), max(x0, x1)
    box(m or FLOOR, x0, y0, z - thick, x1, y1, z, skip='xXyYz')
    if under: b.quad(under, (x0, y0, z - thick), (x0, y1, z - thick), (x1, y1, z - thick), (x1, y0, z - thick), face=(0, 0, -1))
    if c: solid(x0, y0, z - thick, x1, y1, z, 'floor')


uid = [0]


def nid(p):
    uid[0] += 1
    return '%s%03d' % (p, uid[0])


def off(p, look, n, t=0.0):
    a = math.radians(look)
    return p[0] + math.cos(a) * n - math.sin(a) * t, p[1] + math.sin(a) * n + math.cos(a) * t


def board(text, p, z, look, w, h, **k):
    x, y = off(p, look, 0.05)
    b.marker('board', nid('b'), (x, y, z), facing(look), text=text, w=float(w), h=float(h), **k)


def frame(p, q, look):
    """Transform for a wall face p-q seen from `look`: local x runs along it from its left end, the outside is -y."""
    a = math.radians(look + 90)
    d = (math.cos(a), math.sin(a))
    s = p if (q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1] > 0 else q
    return b.at((s[0], s[1], 0), look + 90), math.hypot(q[0] - p[0], q[1] - p[1])


def shut_door(p, look, z, code=None):
    with b.at((p[0], p[1], 0), look + 90):
        W, h = 1.0, 2.15
        for s in (-1, 1): b.box(WOOD, (min(s * W / 2, s * (W / 2 + .08)), -.07, z), (max(s * W / 2, s * (W / 2 + .08)), 0, z + h + .08), skip='Yz')
        b.box(WOOD, (-W / 2, -.07, z + h), (W / 2, 0, z + h + .08), skip='YxX')
        b.quad(DOOR, (-W / 2, -.03, z), (W / 2, -.03, z), (W / 2, -.03, z + h), (-W / 2, -.03, z + h))
        b.quad(PANE, (-.12, -.036, z + 1.35), (.12, -.036, z + 1.35), (.12, -.036, z + 1.85), (-.12, -.036, z + 1.85))
    if code:
        board(code, off(p, look, 0, 1.12), z + 1.7, look, .9, .34 if '|' in code else .22)
        x, y = off(p, look, .5)
        b.marker('cdoor', nid('d'), (x, y, z), facing(look), room=code.replace('|', ' '))


# ------------------------------------------------------------------------------------------------ wall faces
def strut(x, z1, out=1.15):
    """Slanting brown strut from a pillar up to the eaves (local frame of a face)."""
    b.poly(WOOD, [(x - .07, -.12, z1 - 1.75), (x + .07, -.12, z1 - 1.75), (x + .07, -out, z1 - .12), (x - .07, -out, z1 - .12)], face=(0, -1, -.6))
    for s in (-1, 1):
        b.poly(WOOD, [(x + s * .07, -.02, z1 - 1.6), (x + s * .07, -.12, z1 - 1.75), (x + s * .07, -out, z1 - .12), (x + s * .07, -out + .16, z1 - .04)], face=(s, 0, 0))


def arch_pts(xm, hw, zs, rise, n=6):
    return [(xm - hw * math.cos(math.pi * i / n), zs + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]


def brick(p, q, look, z0, z1, open_=False, rail=True, gaps=(), solid_=True, pitch=4.2, blind=True, base=None):
    """One brick storey: shallow cream-edged arches, open (with the brown lattice railing) or filled in with a window.
    gaps: plan points where an open bay is a way through (no railing)."""
    f, L = frame(p, q, look)
    base = z0 if base is None else base
    with f:
        n = max(1, round(L / pitch))
        w = L / n
        hw = w / 2 - .42
        zs, rise, t = z0 + 2.25, .55, .36
        ga = math.radians(look + 90)
        s = p if (q[0] - p[0]) * math.cos(ga) + (q[1] - p[1]) * math.sin(ga) > 0 else q
        gs = [(g[0] - s[0]) * math.cos(ga) + (g[1] - s[1]) * math.sin(ga) for g in gaps]
        for i in range(n):
            xa, xm, xb = i * w, (i + .5) * w, (i + 1) * w
            ar = arch_pts(xm, hw, zs, rise)
            for (sd, y) in (((-1, 0), (1, t)) if open_ else ((-1, 0),)):
                face = (0, sd, 0)
                b.quad(BRICK, (xa, y, base), (xm - hw, y, base), (xm - hw, y, z1), (xa, y, z1), face=face)
                b.quad(BRICK, (xm + hw, y, base), (xb, y, base), (xb, y, z1), (xm + hw, y, z1), face=face)
                for (u0, v0), (u1, v1) in zip(ar, ar[1:]):
                    b.quad(BRICK, (u0, y, v0), (u1, y, v1), (u1, y, z1), (u0, y, z1), face=face)
                if sd < 0:
                    for (u0, v0), (u1, v1) in zip(ar, ar[1:]):
                        k = 1 + .17 / hw
                        U0, U1 = xm + (u0 - xm) * k, xm + (u1 - xm) * k
                        b.quad(CREAM, (u0, -.04, v0), (u1, -.04, v1), (U1, -.04, v1 + .17), (U0, -.04, v0 + .17), face=face)
                    for zz in (zs - .06, z0 + .95):
                        for a, c in ((xa, xm - hw), (xm + hw, xb)):
                            b.box(CREAM, (a, -.05, zz), (c, 0, zz + .15), skip='YxX')
            if open_:
                for x, sg in ((xm - hw, 1), (xm + hw, -1)):
                    b.quad(BRICK, (x, 0, base), (x, t, base), (x, t, zs), (x, 0, zs), face=(sg, 0, 0))
                for (u0, v0), (u1, v1) in zip(ar, ar[1:]):
                    b.quad(CREAM, (u0, 0, v0), (u1, 0, v1), (u1, t, v1), (u0, t, v0), face=(xm - (u0 + u1) / 2, 0, -1))
                way = any(xa < g < xb for g in gs)
                b.collider_box((xa + (xm - hw - xa) / 2, t / 2, (z0 + z1) / 2), ((xm - hw - xa) / 2, t / 2, H / 2), name='pier')
                b.collider_box(((xm + hw + xb) / 2, t / 2, (z0 + z1) / 2), ((xb - xm - hw) / 2, t / 2, H / 2), name='pier')
                if base < z0 - .05:
                    b.quad(BRICK, (xm - hw, 0, base), (xm + hw, 0, base), (xm + hw, 0, z0), (xm - hw, 0, z0), face=(0, -1, 0))
                    b.quad(CREAM, (xm - hw, 0, z0), (xm + hw, 0, z0), (xm + hw, t, z0), (xm - hw, t, z0), face=(0, 0, 1))
                if rail and not way: lattice(xm - hw, xm + hw, t / 2, z0)
            else:
                b.poly(CREAM if blind else BRICK, [(u, .0, v) for u, v in ar] + [(xm + hw, 0, base), (xm - hw, 0, base)], face=(0, -1, 0))
                if blind:
                    b.quad(BRICK, (xm - hw, -.02, base), (xm + hw, -.02, base), (xm + hw, -.02, z0 + .95), (xm - hw, -.02, z0 + .95), face=(0, -1, 0))
                    window(xm, 1.5, z0 + 1.1, z0 + 2.3)
        b.box(CREAM, (0, -.1, z1 - .22), (L, .02, z1), skip='YxX')
        if open_: b.box(CREAM, (0, 0, z1 - .22), (L, t, z1 - .2), skip='xXyY')


def window(xm, w, z0, z1):
    """Two brown-framed panes; every third window or so is lit after dark."""
    b.quad(GLOW if rnd.random() < .3 else PANE, (xm - w / 2, -.03, z0), (xm + w / 2, -.03, z0), (xm + w / 2, -.03, z1), (xm - w / 2, -.03, z1), face=(0, -1, 0))
    for a, c, za, zb in ((-w / 2 - .09, w / 2 + .09, z1, z1 + .09), (-w / 2 - .09, w / 2 + .09, z0 - .09, z0), (-w / 2 - .09, -w / 2, z0, z1), (w / 2, w / 2 + .09, z0, z1), (-.03, .03, z0, z1)):
        b.box(WOOD, (xm + a, -.08, za), (xm + c, 0, zb), skip='Y')


def lattice(xa, xb, y, z, c=True):
    """Railing of crossed bars between two uprights (goes to the detail group)."""
    LAT.append((b.stack[-1].copy(), xa, xb, y, z))
    if c: b.collider_box(((xa + xb) / 2, y, z + .55), ((xb - xa) / 2, .06, .55), name='rail')


LAT = []


def white(p, q, look, z0, z1, open_=False, pitch=4.2, gaps=(), struts=True):
    """The white top storey: brown pillars and railing when open, brown-framed windows when closed, struts to the eaves."""
    f, L = frame(p, q, look)
    with f:
        n = max(1, round(L / pitch)); w = L / n
        if not open_:
            b.quad(WHITE, (0, 0, z0), (L, 0, z0), (L, 0, z1), (0, 0, z1), face=(0, -1, 0))
        for i in range(n + 1):
            x = min(max(i * w, .16), L - .16)
            if open_:
                b.box(WOOD, (x - .16, 0, z0), (x + .16, .32, z1), skip='zZ')
                b.collider_box((x, .16, (z0 + z1) / 2), (.16, .16, H / 2), name='post')
            elif i % 2 == 0: b.box(WOOD, (x - .13, -.09, z0), (x + .13, 0, z1), skip='zZY')
            if struts: strut(x, z1)
            if i < n:
                if open_: lattice(x + .16, min((i + 1) * w, L - .16) - .16 + (0.16 if i == n - 1 else 0), .16, z0)
                else: window((i + .5) * w, 1.5, z0 + 1.0, z0 + 2.2)
        if open_: b.box(WHITE, (0, 0, z1 - .4), (L, .32, z1), skip='xXZ')


def inner(p, q, look, z, doors=(), ways=(), every=4.6, first=2.4, win=True, h=H):
    """Room wall on a verandah: doors = (plan point, code); ways = (plan point, width) openings left free."""
    f, L = frame(p, q, look)
    ga = math.radians(look + 90)
    s = p if (q[0] - p[0]) * math.cos(ga) + (q[1] - p[1]) * math.sin(ga) > 0 else q
    pos = lambda g: (g[0] - s[0]) * math.cos(ga) + (g[1] - s[1]) * math.sin(ga)
    ws = sorted((pos(g) - w / 2, pos(g) + w / 2) for g, w in ways)
    with f:
        cur = 0
        for a, c in ws:
            b.quad(WALL, (cur, 0, z), (a, 0, z), (a, 0, z + h), (cur, 0, z + h), face=(0, -1, 0))
            b.quad(WALL, (a, 0, z + 2.15), (c, 0, z + 2.15), (c, 0, z + h), (a, 0, z + h), face=(0, -1, 0))
            cur = c
        b.quad(WALL, (cur, 0, z), (L, 0, z), (L, 0, z + h), (cur, 0, z + h), face=(0, -1, 0))
        b.box(WOOD, (0, -.02, z), (L, 0, z + .12), skip='YxXz') if not ws else None
        used = [(pos(g) - .75, pos(g) + 1.75) for g, _ in doors] + [(a - .9, c + 1.4) for a, c in ws]
        x = first
        while win and x < L - 1.2:
            if all(x + 1.0 < a or x - 1.0 > c for a, c in used): window(x, 1.4, z + 1.0, z + 2.2)
            x += every / 2
    for g, code in doors: shut_door(g, look, z, code)


def flight(x0, x1, y0, z, rise=1.8, steps=12, up=1, run=.28):
    """Open-soled stair flight running along y."""
    x0, x1 = min(x0, x1), max(x0, x1)
    h = rise / steps
    for i in range(steps):
        ya, yb = y0 + up * i * run, y0 + up * (i + 1) * run
        zt = z + (i + 1) * h
        box(FLOOR, x0, ya, zt - h - .16, x1, yb, zt)
    b.collider_ramp(((x0 + x1) / 2, y0, z), ((x0 + x1) / 2, y0 + up * steps * run, z + rise), x1 - x0, .24, name='stair')


def dogleg(x0, x1, y0, yw, floors, flip=False):
    """Stairwell: up on one side from y0 northwards, a landing, back on the other side, one storey each."""
    x0, x1 = min(x0, x1), max(x0, x1)
    xm, ym = (x0 + x1) / 2, y0 + 12 * .28
    A, B = ((xm, x1), (x0, xm)) if flip else ((x0, xm), (xm, x1))
    for z in floors[:-1]:
        flight(A[0], A[1], y0, z)
        slab(x0, ym, x1, yw, z + 1.8, thick=.2)
        flight(B[0], B[1], ym, z + 1.8, up=-1)
        b.light(nid('st'), ((x0 + x1) / 2, ym + .8, z + 1.8 + 2.3), color='#F4F6FF', power=8, range=9)
    # closed below the first return flight; a parapet between the flights; a railing over the top opening
    box(WALL, B[0], y0, floors[0] - .2, B[1], ym, floors[0] + .1, c=True)
    b.quad(WALL, (B[0], y0, floors[0]), (B[1], y0, floors[0]), (B[1], y0, floors[0] + .5), (B[0], y0, floors[0] + .5), face=(0, -1, 0))
    solid(B[0], y0, floors[0], B[1], ym, floors[0] + 1.6, 'under')
    box(WALL, xm - .05, y0, floors[0], xm + .05, ym, floors[-1] + 1.0, skip='z', c=True, name='newel')
    box(WALL, A[0], y0 - .06, floors[-1], A[1], y0 + .06, floors[-1] + 1.0, c=True, name='guard')


# ------------------------------------------------------------------------------------------------ rooms
ROOMS = []


def room(name, r, z, look, door_t, label, zone_label, glass=False):
    """Shell of a room that can be entered: r = rect of the clear space; the door is in the wall facing `look` (0 / 180)."""
    x0, y0, x1, y1 = min(r[0], r[2]), r[1], max(r[0], r[2]), r[3]
    h = H - .3
    xd = x1 if look == 0 else x0                      # face of the door wall, inside
    sg = 1 if look == 0 else -1
    b.quad(FLOOR, (x0, y0, z + .005), (x1, y0, z + .005), (x1, y1, z + .005), (x0, y1, z + .005), face=(0, 0, 1))
    b.quad(IWALL, (x0, y0, z + h), (x1, y0, z + h), (x1, y1, z + h), (x0, y1, z + h), face=(0, 0, -1))
    b.quad(IWALL, (x0, y0, z), (x1, y0, z), (x1, y0, z + h), (x0, y0, z + h), face=(0, 1, 0))
    b.quad(IWALL, (x0, y1, z), (x1, y1, z), (x1, y1, z + h), (x0, y1, z + h), face=(0, -1, 0))
    xb = x0 if look == 0 else x1
    b.quad(IWALL, (xb, y0, z), (xb, y1, z), (xb, y1, z + h), (xb, y0, z + h), face=(sg, 0, 0))
    a, c = door_t - .6, door_t + .6
    for ya, yb, za, zb in ((y0, a, z, z + h), (c, y1, z, z + h), (a, c, z + 2.15, z + h)):
        b.quad(IWALL, (xd, ya, za), (xd, yb, za), (xd, yb, zb), (xd, ya, zb), face=(-sg, 0, 0))
    # jambs through the 25 cm wall
    for y, s in ((a, 1), (c, -1)):
        b.quad(WOOD, (xd, y, z), (xd + sg * .25, y, z), (xd + sg * .25, y, z + 2.15), (xd, y, z + 2.15), face=(0, s, 0))
    b.quad(WOOD, (xd, a, z + 2.15), (xd + sg * .25, a, z + 2.15), (xd + sg * .25, c, z + 2.15), (xd, c, z + 2.15), face=(0, 0, -1))
    b.quad(FLOOR, (xd, a, z + .005), (xd + sg * .25, a, z + .005), (xd + sg * .25, c, z + .005), (xd, c, z + .005), face=(0, 0, 1))
    ROOMS.append((name, (x0, y0, x1, y1), z, look, door_t, xd, sg, label, zone_label))


def shell_colliders(R):
    name, (x0, y0, x1, y1), z, look, dy, xd, sg, label, zl = R
    solid(x0, y0, z - .3, x1, y1, z, 'rfloor')
    solid(x0, y0, z + H - .3, x1, y1, z + H - .02, 'rceil')
    xa, xb = (xd, xd + .25) if sg > 0 else (xd - .25, xd)
    solid(xa, y0, z, xb, dy - .6, z + H - .3, 'dw'); solid(xa, dy + .6, z, xb, y1, z + H - .3, 'dw')
    solid(xa, dy - .6, z + 2.15, xb, dy + .6, z + H - .3, 'dw')
    solid(xa, dy - .6, z - .3, xb, dy + .6, z, 'sill')
    b.door(name, (xd + sg * .2, dy - .58), z + .01, 1.16, 2.12, 90, DOOR, auto=True, open=95)
    b.zone(name, (x0, y0, z - .3), (x1, y1, z + H - .3), cam=2.6, label=zl, indoor=1.0)
    for i, (fx, fy) in enumerate(((.5, .28), (.5, .74))):
        b.light('%s_%d' % (name, i), (x0 + (x1 - x0) * fx, y0 + (y1 - y0) * fy, z + 2.7), color='#F4F6FF', power=13, range=11, always=True)
    board(label, (xd + sg * .25, dy + 1.35), z + 1.75, look, 1.3, .42)


def tubes(x, y, z, along='y'):
    d = (.6, .05) if along == 'x' else (.05, .6)
    box(TUBE, x - d[0], y - d[1], z - .06, x + d[0], y + d[1], z - .005, skip='Z')


def bench(x, y, lx, ly, z, h=.85, m=DOOR, c=True):
    """Lab table centred at x, y."""
    box(m, x - lx / 2, y - ly / 2, z + h - .05, x + lx / 2, y + ly / 2, z + h)
    for sx in (-1, 1):
        box(METAL, x + sx * (lx / 2 - .06) - .03, y - ly / 2 + .05, z, x + sx * (lx / 2 - .06) + .03, y + ly / 2 - .05, z + h - .05, skip='zZ')
    if c: solid(x - lx / 2, y - ly / 2, z, x + lx / 2, y + ly / 2, z + h, 'table')


def stool(x, y, z):
    b.cyl(DARK, (x, y), .17, z + .56, z + .6, 8)
    for a in range(3): b.tube(METAL, (x + .08 * math.cos(a * 2.1), y + .08 * math.sin(a * 2.1), z + .56), (x + .19 * math.cos(a * 2.1), y + .19 * math.sin(a * 2.1), z), .013, 4)


def chair(x, y, z, look, m=BLUE):
    with b.at((x, y, z), look):
        b.box(m, (-.22, -.22, .42), (.22, .22, .47)); b.box(m, (-.24, -.21, .55), (-.2, .21, .95))
        for sx in (-1, 1):
            for sy in (-1, 1): b.box(METAL, (sx * .2 - .012, sy * .2 - .012, 0), (sx * .2 + .012, sy * .2 + .012, .42), skip='zZ')


def pc(x, y, z, look):
    """Monitor, keyboard; z = table top; the screen is seen from `look`."""
    with b.at((x, y, z), look + 90):
        b.box(DARK, (-.27, 0, .12), (.27, .04, .46)); b.quad(SCREEN, (-.25, -.003, .14), (.25, -.003, .14), (.25, -.003, .44), (-.25, -.003, .44), face=(0, -1, 0))
        b.box(DARK, (-.03, .01, 0), (.03, .05, .12)); b.box(DARK, (-.12, -.05, 0), (.12, .1, .015)); b.box(DARK, (-.22, -.34, 0), (.22, -.2, .02))


def rack(x, y, z, look, seed=0):
    r2 = random.Random(seed)
    with b.at((x, y, z), look + 90):
        b.box(DARK, (-.32, 0, 0), (.32, .9, 2.05), skip='z')
        for i in range(13):
            zz = .12 + i * .145
            b.box(METAL, (-.28, -.015, zz), (.28, 0, zz + .12), skip='Y')
            for k in range(4):
                if r2.random() < .75: b.box(LEDG if r2.random() < .85 else LEDR, (.06 + k * .05, -.022, zz + .045), (.085 + k * .05, -.015, zz + .07), skip='Y')
    x_, y_ = off((x, y), look, -.45)
    solid(x_ - .46, y_ - .46, z, x_ + .46, y_ + .46, z + 2.05, 'rack')


def use(name, x, y, z, look, **k):
    b.marker('use', name, (x, y, z), facing(look), **k)


def shelf(x0, y0, x1, y1, z, seed=1, h=1.9):
    """Bookshelf / component drawers against a wall."""
    r2 = random.Random(seed)
    box(WOOD, x0, y0, z, x1, y1, z + h, c=True)


# ------------------------------------------------------------------------------------------------ one half of the north
def north(sx, dep, code, rooms):
    """sx = +1: west (electrical), -1: east (computer science), mirrored about CN."""
    X = (lambda x: x) if sx > 0 else (lambda x: 2 * CN - x)
    lk = (lambda a: a) if sx > 0 else (lambda a: 180 - a)
    P = lambda x, y: (X(x), y)
    A0, A1 = (-38, -41) if sx > 0 else (-44, -47)            # where the south block's verandah and rooms begin
    holes_all = [(X(-15.8), 19.8, X(-5.5), 22.0), (X(-15.8), 22, X(-13), 28.8), (X(-13), 22, X(-5.5), 28.8)]
    lab = (X(-29), 34, X(-16.05), 48)
    lab_out = (X(-29), 34, X(-15.8), 48)
    ch = (X(-21.5), 36, X(-16.05), 41.2)
    ch_out = (X(-21.5), 36, X(-15.8), 41.2)
    for z, hs in ((G, [lab_out]), (F1, [lab_out]), (F2, [ch_out])):
        zb = -4.1 if z == G else z
        block(X(-54), 22, X(-15.8), 56.5, zb, z + H, holes_all + hs)
        block(X(A1), 19.8, X(-15.8), 22, zb, z + H)
        slab(X(-15.8), 19.8, X(-13), 56.5, z, under=None if z == G else WALL)
        slab(X(-13), 19.8, X(-5.5), 22, z, under=None if z == G else WALL)
        if z > G: slab(X(A1), 17, X(-5.5), 19.8, z)
    solid(X(A1), 16.9, -4, X(-5.5), 19.8, F1 - .3, 'plinth')           # the ground behind the garden's edge
    block(X(A1), 17, X(-5.5), 56.5, EN - .02, EN + .2)
    # floor of the stairwell and the wall at its back on the lower floor
    slab(X(-13), 22, X(-5.5), 28.8, G, under=None)
    b.quad(WALL, (X(-15.8), 19.8, G), (X(-5.5), 19.8, G), (X(-5.5), 19.8, F1 - .3), (X(-15.8), 19.8, F1 - .3), face=(0, 1, 0))
    dogleg(X(-13 + .13), X(-5.5 - .13), 22, 28.6, [G, F1, F2], flip=sx < 0)
    # walls round the stair
    zt = EN
    for z in (G, F1, F2):
        for xa, l, m in ((-13, 180, WALL), (-13.0 + .13, 0, WALL), (-5.5 - .13, 180, WALL)):
            f, L = frame(P(xa, 22), P(xa, 28.8), lk(l))
            with f: b.quad(m, (0, 0, z), (L, 0, z), (L, 0, z + H), (0, 0, z + H), face=(0, -1, 0))
        f, L = frame(P(-13, 28.62), P(-5.5, 28.62), -90)
        with f: b.quad(WALL, (0, 0, z), (L, 0, z), (L, 0, z + H), (0, 0, z + H), face=(0, -1, 0))
        b.quad(WALL, P(-13, 22) + (z,), P(-12.87, 22) + (z,), P(-12.87, 22) + (z + H,), P(-13, 22) + (z + H,), face=(0, -1, 0))
    solid(X(-13), 22, G - .3, X(-12.87), 28.8, zt, 'sw'); solid(X(-5.63), 22, -4, X(-5.5), 28.8, zt, 'sw'); solid(X(-13), 28.62, -4, X(-5.5), 28.8, zt, 'sw')
    solid(X(-5.75), 19.8, -4, X(-5.5), 22, F1, 'sw')
    # ---- faces
    out = [(P(-54, 22), P(-54, 56.5), lk(180)), (P(-54, 56.5), P(-15.8, 56.5), 90), (P(-13, 28.8), P(-5.5, 28.8), 90), (P(-5.5, 22), P(-5.5, 28.8), lk(0))]
    for p, q, l in out:
        brick(p, q, l, G, F1, base=-4.1); brick(p, q, l, F1, F2); white(p, q, l, F2, EN)
    brick(P(-5.5, 17), P(-5.5, 22), lk(0), G, F1, base=-4.1)
    # verandah on the garden: open to it on the lower floor
    for z in (G, F1):
        brick(P(-13, 28.8), P(-13, 56.5), lk(0), z, z + H, open_=True, gaps=[P(-13, y) for y in (31, 35, 43, 47, 51, 55)] if z == G else (), base=-4.1 if z == G else None)
        brick(P(-15.8, 56.5), P(-13, 56.5), 90, z, z + H, open_=True, pitch=2.8, gaps=[P(-14.4, 56.5)] if z == G else (), base=-4.1 if z == G else None)
    white(P(-13, 28.8), P(-13, 56.5), lk(0), F2, EN, open_=True); white(P(-15.8, 56.5), P(-13, 56.5), 90, F2, EN, open_=True, pitch=2.8)
    # verandah on the court
    ways = [(x, 17) for x in ((-11.6, -23.8, -35.97) if sx > 0 else (13.9, 31, 39.6))]
    brick(P(A0, 17), P(-5.5, 17), -90, F1, F2, open_=True, gaps=ways, base=-1.6)
    white(P(A0, 17), P(-5.5, 17), -90, F2, EN, open_=True)
    brick(P(-5.5, 17), P(-5.5, 22), lk(0), F1, F2, open_=True); white(P(-5.5, 17), P(-5.5, 22), lk(0), F2, EN, open_=True)
    # ---- room walls on the verandahs
    c = lambda n, t='': ('%s %d' % (code, n)) + ('|' + t if t else '')
    y1 = [(24.5, c(101)), (31.2, c(103)), (51.5, c(109))]
    inner(P(-15.8, 19.8), P(-15.8, 56.5), lk(0), G, [(P(-15.8, y), t) for y, t in y1], [(P(-15.8, 45.6), 1.2)])
    y2 = [(24.5, c(201)), (31.2, c(203, 'HOD OFFICE')), (51.5, c(209))]
    inner(P(-15.8, 19.8), P(-15.8, 56.5), lk(0), F1, [(P(-15.8, y), t) for y, t in y2], [(P(-15.8, 45.6), 1.2)])
    y3 = [(24.5, c(301)), (31.2, c(303, 'PROFESSOR')), (45, c(307, 'PROFESSOR')), (51.5, c(309, 'PROFESSOR'))]
    inner(P(-15.8, 19.8), P(-15.8, 56.5), lk(0), F2, [(P(-15.8, y), t) for y, t in y3], [(P(-15.8, 39.4), 1.2)])
    for z, k in ((F1, 2), (F2, 3)):
        inner(P(A1, 19.8), P(-15.8, 19.8), -90, z, [(P(x, 19.8), c(k * 100 + 20 + i, 'RESEARCH LAB' if i == 2 else '')) for i, x in enumerate((-37.5, -30, -23.4))])
        f, L = frame(P(-15.8, 19.8), P(-15.8, 22), lk(0))
    # ---- roofs
    b.roof(TILE, min(X(-40), X(-13)), 22, max(X(-40), X(-13)), 56.5, EN, 22, 1.3, ridge='y', soffit=CREAM, collide=False)
    b.roof(TILE, min(X(A0), X(-5.5)), 17, max(X(A0), X(-5.5)), 28.8, EN, 22, 1.3, soffit=CREAM, collide=False)
    xa, xb = min(X(-54), X(-40)), max(X(-54), X(-40))
    box(CREAM, xa - .3, 21.9, EN, xb, 56.8, EN + .9, skip='z')
    # ---- names of the department
    board(dep, P(-9.25, 28.8), F2 - .62, 90, 6.6, .62, fg='#4a2a20', bg='#efe0bd')
    board(dep, P(-22, 17), F2 - .45, -90, 8.5, .55, fg='#4a2a20', bg='#efe0bd')
    # ---- lamps
    for z in (G, F1, F2):
        for y in (25, 33, 41, 49, 55): tubes(X(-14.4), y, z + H - .32)
        for y in (33, 49): b.light(nid('v'), (X(-14.4), y, z + 2.8), color='#FFF1D8', power=9, range=10)
        if z > G:
            for x in (-36, -28, -20, -10): tubes(X(x), 18.4, z + H - .32, 'x')
            for x in (-33, -20, -9): b.light(nid('v'), (X(x), 18.4, z + 2.8), color='#FFF1D8', power=9, range=10)
        b.zone(nid('vz'), (min(X(-15.8), X(-13)), 28.8, z - .1), (max(X(-15.8), X(-13)), 56.5, z + 3.2), cam=3.6, indoor=.3)
        b.zone(nid('vz'), (min(X(A1), X(-5.5)), 17 if z > G else 19.8, z - .1), (max(X(A1), X(-5.5)), 22 if z > G else 28.6, z + 3.2), cam=3.4, indoor=.35)
    b.zone(nid('vz'), (min(X(-15.8), X(-5.5)), 22, G), (max(X(-15.8), X(-5.5)), 28.6, EN), cam=2.9, indoor=.6)
    # ---- the rooms
    for nm, z, fn, lab_, zl in rooms:
        r = ch if z == F2 else lab
        dy = 39.4 if z == F2 else 45.6
        with b.obj('INT_' + nm):
            room(nm, r, z, lk(0), dy, lab_, zl)
            fn(X, lk, z)


# ------------------------------------------------------------------------------------------------ one half of the south
def south(sx, dep, code, chamber, other):
    """sx = +1: west (economics), -1: east (physics), mirrored about CS."""
    X = (lambda x: x) if sx > 0 else (lambda x: 2 * CS - x)
    lk = (lambda a: a) if sx > 0 else (lambda a: 180 - a)
    P = lambda x, y: (X(x), y)
    well = (X(-13.25), -14, X(-8.05), -7.8)
    cr, cr_out = (X(-46.8), 0, X(-41.25), 5.4), (X(-46.8), 0, X(-41), 5.4)
    for z in (F1, F2, F3):
        zb = -1.6 if z == F1 else z
        block(X(-58), -32, X(-41), 22, zb, z + H, [cr_out] if z == F1 else [])
        block(X(-41), -32, X(-2.5), -16.8, zb, z + H)
        block(X(-16.2), -14, X(-5.1), -4, zb, z + H, [well])
        top = 15.4 if z == F3 else 19.8
        slab(X(-41), -16.8, X(-38), top, z)
        slab(X(-38), -16.8, X(-2.3), -14, z)
        slab(X(-19), -14, X(-16.2), -1.2, z); slab(X(-16.2), -4, X(-5.1), -1.2, z); slab(X(-5.1), -14, X(-2.3), -1.2, z)
    solid(X(-41), 15.4, F3, X(-38), 19.8, ES, 'end'); block(X(-41), 19.8, X(-38), 22, -1.6, EN)
    slab(X(-13.25), -14, X(-8.05), -7.8, F1)
    for r in ((-58, -32, -38, 22), (-38, -32, -2.3, -14), (-19, -14, -2.3, -1.2)): solid(X(r[0]), r[1], ES - .02, X(r[2]), r[3], ES + .2, 'roof')
    dogleg(X(-13.25 + .13), X(-8.05 - .13), -14, -7.93, [F1, F2, F3], flip=sx < 0)
    for z in (F1, F2, F3):
        for xa, l in ((-13.25 + .13, 0), (-8.05 - .13, 180)):
            f, L = frame(P(xa, -14), P(xa, -7.8), lk(l))
            with f: b.quad(WALL, (0, 0, z), (L, 0, z), (L, 0, z + H), (0, 0, z + H), face=(0, -1, 0))
        f, L = frame(P(-13.25, -7.93), P(-8.05, -7.93), -90)
        with f: b.quad(WALL, (0, 0, z), (L, 0, z), (L, 0, z + H), (0, 0, z + H), face=(0, -1, 0))
    solid(X(-13.25), -14, F1, X(-13.12), -7.8, ES, 'sw'); solid(X(-8.18), -14, F1, X(-8.05), -7.8, ES, 'sw'); solid(X(-13.25), -7.93, F1, X(-8.05), -7.8, ES, 'sw')
    # ---- outside
    for p, q, l in ((P(-58, -32), P(-58, 22), lk(180)), (P(-58, -32), P(-2.5, -32), -90), (P(-2.5, -32), P(-2.5, -16.8), lk(0))):
        brick(p, q, l, F1, F2, base=-1.6); brick(p, q, l, F2, F3); white(p, q, l, F3, ES)
    white(P(-58, 22), P(-38, 22), 90, F3, ES)
    brick(P(-58, 22), P(-54, 22), 90, F1, F2, base=-1.6, pitch=4); brick(P(-58, 22), P(-54, 22), 90, F2, F3, pitch=4)
    # ---- open arcades on the court
    wall_ = [((-38, -14), (-38, 17), 0), ((-38, -14), (-19, -14), 90), ((-19, -14), (-19, -1.2), 180), ((-19, -1.2), (-2.3, -1.2), 90), ((-2.3, -14), (-2.3, -1.2), 0)]
    ways = {0: [(-38, -7), (-38, 6), (-38, 1.5)], 1: [(-28.5, -14), (-33, -14)], 2: [(-19, -7)], 3: [(-8.56, -1.2)], 4: [(-2.3, -7)]}
    for i, (p, q, l) in enumerate(wall_):
        p, q, l = P(*p), P(*q), (lk(l) if l in (0, 180) else l)
        brick(p, q, l, F1, F2, open_=True, gaps=[P(*w) for w in ways[i]], base=-1.6)
        brick(p, q, l, F2, F3, open_=True)
        if i == 0: q = P(-38, 15.4)
        white(p, q, l, F3, ES, open_=True)
    f, L = frame(P(-41, 15.4), P(-38, 15.4), -90)
    with f: b.quad(WHITE, (0, 0, F3), (L, 0, F3), (L, 0, ES), (0, 0, ES), face=(0, -1, 0))
    white(P(-38, 15.4), P(-38, 22), lk(0), F3, ES, struts=False)
    # east end of the long verandah (under and beside the bridge)
    brick(P(-2.3, -16.8), P(-2.3, -14), lk(0), F1, F2, open_=True, pitch=2.8, base=-1.6)
    # ---- room walls
    for k, z in ((1, F1), (2, F2), (3, F3)):
        c = lambda n, t='': ('%s %d' % (code, k * 100 + n)) + ('|' + t if t else '')
        inner(P(-41, -16.8), P(-41, 15.4 if z == F3 else 19.8), lk(0), z, [(P(-41, y), t) for y, t in ((-12, c(1, 'PROFESSOR')), (-4, c(2, 'PROFESSOR')), (10.5, c(5, 'OFFICE' if k == 1 else 'PROFESSOR')))],
              [(P(-41, 3.6), 1.2)] if z == F1 else [])
        inner(P(-41, -16.8), P(-2.5, -16.8), 90, z, [(P(x, -16.8), t) for x, t in ((-36, c(8)), (-27, c(10, other[(k - 1) % len(other)])), (-18, c(12)), (-6.5, c(14, 'SEMINAR')))])
        inner(P(-16.2, -14), P(-16.2, -4), lk(180), z, [(P(-16.2, -9), c(16))]); inner(P(-5.1, -14), P(-5.1, -4), lk(0), z, [(P(-5.1, -9), c(18))])
        inner(P(-16.2, -4), P(-5.1, -4), 90, z, [(P(-10.65, -4), c(17, 'LIBRARY' if k == 2 else 'LAB'))])
        for a, q in ((-16.2, -13.25), (-8.05, -5.1)): inner(P(a, -14), P(q, -14), -90, z, win=False)
        for y in (-12, -4, 4, 12): tubes(X(-39.5), y, z + H - .32)
        for x in (-34, -26, -17.6, -10.6, -4): tubes(X(x), -15.4, z + H - .32, 'x')
        for x, y in ((-39.5, -8), (-39.5, 6), (-30, -15.4), (-10.6, -15.4), (-10.6, -2.6)): b.light(nid('v'), (X(x), y, z + 2.8), color='#FFF1D8', power=9, range=10)
        for r in ((-41, -16.8, -38, 19.8 if z < F3 else 15.4), (-38, -16.8, -2.3, -14), (-19, -14, -16.2, -1.2), (-16.2, -4, -5.1, -1.2), (-5.1, -14, -2.3, -1.2)):
            b.zone(nid('vz'), (min(X(r[0]), X(r[2])), r[1], z - .1), (max(X(r[0]), X(r[2])), r[3], z + 3.2), cam=3.6, indoor=.3)
    b.zone(nid('vz'), (min(X(-13.2), X(-8)), -14, F1), (max(X(-13.2), X(-8)), -7.9, ES), cam=2.7, indoor=.6)
    # ---- roofs
    b.roof(TILE, min(X(-58), X(-38)), -32, max(X(-58), X(-38)), 22, ES, 22, 1.3, ridge='y', soffit=CREAM, collide=False)
    b.roof(TILE, min(X(-54), X(-2.4)), -32, max(X(-54), X(-2.4)), -14, ES, 22, 1.3, soffit=CREAM, collide=False)
    b.roof(TILE, min(X(-19), X(-2.3)), -24, max(X(-19), X(-2.3)), -1.2, ES, 22, 1.3, ridge='y', soffit=CREAM, collide=False)
    board(dep, P(-10.65, -1.2), F2 - .45, 90, 7.5, .55, fg='#4a2a20', bg='#efe0bd')
    board(dep, P(-38, 1.5), F2 - .45, lk(0), 7.5, .55, fg='#4a2a20', bg='#efe0bd')
    # ---- steps up from the court, in two plinth steps
    for r in ((-38, -14, -37.6, 17), (-37.6, -14, -19, -13.6), (-19.4, -13.6, -19, -1.2), (-2.3, -14, -1.9, -1.2)):
        box(STAGE, X(r[0]), r[1], -1.3, X(r[2]), r[3], .225, c=True, skip='z', name='step')
    nm, lab_, zl, fn = chamber
    with b.obj('INT_' + nm):
        room(nm, cr, F1, lk(0), 3.6, lab_, zl); fn(X, lk, F1)


# ------------------------------------------------------------------------------------------------ furniture of the rooms
def kit(x, y, z, look):
    """Digital trainer kit: a blue case with a white breadboard, coloured jumpers and lamps."""
    with b.at((x, y, z), look + 90):
        b.box(BLUE, (-.24, -.17, 0), (.24, .17, .09), skip='z')
        b.quad(WHITEB, (-.17, -.1, .092), (.17, -.1, .092), (.17, .06, .092), (-.17, .06, .092), face=(0, 0, 1))
        for i, m in enumerate((LEDG, LEDR, LEDG, LEDR)): b.box(m, (-.16 + i * .09, .1, .09), (-.13 + i * .09, .13, .11), skip='z')
        for i in range(3): b.box(DARK, (-.12 + i * .1, -.04, .092), (-.06 + i * .1, -.01, .11), skip='z')
        for i, m in enumerate((RED, YEL, DARK, LEDG)):
            xa = -.14 + i * .07
            b.tube(m, (xa, -.08, .095), (xa + .06, -.02, .15), .005, 3); b.tube(m, (xa + .06, -.02, .15), (xa + .1, .04, .095), .005, 3)


def digital(X, lk, z):
    for j, y in enumerate((36.2, 39.0, 41.8)):
        bench(X(-23.6), y, 8.0, .8, z)
        for i in range(4):
            x = -26.6 + i * 2.0
            kit(X(x), y, z + .85, 90)
            stool(X(x + .5), y - .75, z)
    # oscilloscopes along the far wall, component drawers beside the door
    for i in range(3):
        x = -27.9 + i * 1.5
        bench(X(x), 47.55, 1.4, .7, z)
        box(METAL, X(x) - .2, 47.4, z + .85, X(x) + .2, 47.75, z + 1.15); b.quad(SCREEN, (X(x) - .16, 47.39, z + .9), (X(x) + .04, 47.39, z + .9), (X(x) + .04, 47.39, z + 1.1), (X(x) - .16, 47.39, z + 1.1), face=(0, -1, 0))
    xa, xb = sorted((X(-22.8), X(-19.2)))
    box(METAL, xa, 47.6, z, xb, 48, z + 1.8, c=True)
    for i in range(12):
        for k in range(8): box((BLUE, YEL, RED, WHITEB)[(i + k * 3) % 4], xa + .06 + i * .295, 47.56, z + .12 + k * .2, xa + .3 + i * .295, 47.6, z + .27 + k * .2, skip='Yz')
    box(GREENB, X(-22.5) - 2.2, 34.0, z + .9, X(-22.5) + 2.2, 34.05, z + 2.2, skip='yz')
    board('XOR = A.B\' + A\'.B', (X(-22.5), 34.05), z + 1.7, 90, 3.2, .5, bg='#2C5A3C', fg='#f3f3ea', border='#2C5A3C')
    board('BREADBOARD, IC 7400, WIRES|TAKE FROM DRAWER. RETURN AFTER LAB.', (X(-21), 47.6), z + 2.25, -90, 3.4, .55)
    # the kit to try, on its own table in front of the door
    bench(X(-18.2), 43.4, 1.3, .8, z)
    x, y = X(-18.2), 43.4
    box(BLUE, x - .42, y - .28, z + .85, x + .42, y + .28, z + .97)
    b.quad(WHITEB, (x - .34, y - .2, z + .972), (x + .34, y - .2, z + .972), (x + .34, y + .1, z + .972), (x - .34, y + .1, z + .972), face=(0, 0, 1))
    for i in range(3): box(DARK, x - .25 + i * .18, y - .08, z + .972, x - .13 + i * .18, y - .02, z + .995)
    for i, m in enumerate((RED, YEL, DARK, BLUE, RED)):
        b.tube(m, (x - .28 + i * .1, y - .17, z + .975), (x - .2 + i * .1, y - .1, z + 1.06), .006, 4); b.tube(m, (x - .2 + i * .1, y - .1, z + 1.06), (x - .14 + i * .1, y + .05, z + .975), .006, 4)
    b.cyl(DARK, (x + .27, y + .19), .04, z + .97, z + .99, 8)
    with b.obj('LED_xor', (x + .27, y + .19, z + .99)): b.cyl(LEDR, (0, 0), .045, 0, .07, 8, r_top=.02)
    use('xor', x, y + .6, z + 1.0, -90)
    for y in (36, 40, 44, 47): tubes(X(-22.5), y, z + H - .32, 'x')
    b.fan('dl', (X(-20), 40, z + H - .3), METAL, METAL)
    b.marker('person', 'ta_dl', (X(-24.5), 45.0, z), facing(-90), role='staff', line='Pehle Vcc aur ground check karo. IC ulta laga hai toh dhuan aayega.')
    b.marker('person', 's_dl', (X(-25.2), 40.5, z), facing(-90), line='Truth table sahi hai, LED hi nahi jal rahi. Wire dheela hoga.')
    b.marker('sound', 'dl', (X(-20), 40, z + 2.8), kind='fan', radius=8.0)


def machine(x, y, z, look, name=None):
    """Motor coupled to a generator on a concrete bed."""
    with b.at((x, y, z), look):
        b.box(WALL, (-1.15, -.42, 0), (1.15, .42, .22), skip='z')
        for xm, m in ((-.62, BLUE), (.58, METAL)):
            with b.at((xm, 0, .62), 0):
                n = 12
                ring = [(.32 * math.cos(2 * math.pi * i / n), .32 * math.sin(2 * math.pi * i / n)) for i in range(n)]
                for i in range(n):
                    (a, c), (d, e) = ring[i], ring[(i + 1) % n]
                    b.quad(m, (-.38, a, c), (.38, a, c), (.38, d, e), (-.38, d, e), face=(0, a + d, c + e))
                for s in (-1, 1): b.poly(m, [(s * .38, a, c) for a, c in ring], face=(s, 0, 0))
                b.box(m, (-.3, -.28, -.4), (.3, .28, -.25), skip='zZ'); b.box(DARK, (-.12, -.1, .3), (.12, .1, .42), skip='z')
        if not name: b.cyl(RED, (0, 0), .01, .6, .61, 4)
        if name:
            with b.obj('ROTOR_' + name, (-.02, 0, .62)):
                for k in range(4):
                    a = k * math.pi / 2
                    b.quad(YEL if k % 2 else RED, (-.09, .16 * math.cos(a), .16 * math.sin(a)), (.09, .16 * math.cos(a), .16 * math.sin(a)), (.09, .16 * math.cos(a + math.pi / 2), .16 * math.sin(a + math.pi / 2)), (-.09, .16 * math.cos(a + math.pi / 2), .16 * math.sin(a + math.pi / 2)), face=(0, math.cos(a + .78), math.sin(a + .78)))
        else: b.box(METAL, (-.24, -.06, .56), (.2, .06, .68), skip='xX')
        b.collider_box((0, 0, .5), (1.15, .42, .5), name='machine')


def em(X, lk, z):
    for i, (x, y) in enumerate(((-26.4, 36.4), (-26.4, 39.6), (-26.4, 42.8), (-21.4, 36.4), (-21.4, 39.6))): machine(X(x), y, z, 0)
    machine(X(-20.6), 43.4, z, 0, 'em')
    for y0, y1 in ((35.5, 43.9),):                                  # yellow safety lines
        for x in (-28.0, -24.7, -23.1, -19.0): box(YEL, X(x) - .04, y0, z + .006, X(x) + .04, y1, z + .012, skip='zxXyY')
    # switch panels on the back wall with meters
    for i in range(4):
        x = X(-27.4 + i * 2.3)
        box(METAL, x - .8, 47.7, z + .5, x + .8, 48, z + 2.2, c=True)
        for k in range(3):
            b.quad(WHITEB, (x - .62 + k * .45, 47.69, z + 1.6), (x - .3 + k * .45, 47.69, z + 1.6), (x - .3 + k * .45, 47.69, z + 1.95), (x - .62 + k * .45, 47.69, z + 1.95), face=(0, -1, 0))
            box((RED, YEL, BLUE)[k], x - .5 + k * .45, 47.62, z + 1.05, x - .42 + k * .45, 47.7, z + 1.25)
    # lamp bank used as the load
    bench(X(-18.0), 41.0, .8, 1.7, z)
    for i in range(2):
        for k in range(5): b.cyl(BULB, (X(-18.0) - .15 + i * .3, 40.4 + k * .3), .06, z + .87, z + 1.02, 6, r_top=.035)
    x = X(-20.6)                                                    # starter: a pedestal beside the running set
    box(DARK, x - .3, 44.9, z, x + .3, 45.2, z + 1.2, c=True); box(RED, x - .06, 44.85, z + .95, x + .06, 44.9, z + 1.15); box(LEDG, x + .12, 44.88, z + 1.0, x + .2, 44.9, z + 1.08)
    use('motor', x, 44.75, z + 1.0, 90)
    board('DANGER 440 V', (X(-22.5), 34.0), z + 2.3, 90, 1.9, .42, bg='#c8102e', fg='#ffffff', border='#ffffff')
    board('NO SANDALS. NO LOOSE CLOTHES.|ASK BEFORE SWITCHING ON.', (X(-26), 34.0), z + 1.8, 90, 2.6, .55)
    for y in (36, 40, 44, 47): tubes(X(-22.5), y, z + H - .32, 'x')
    b.marker('person', 'ta_em', (X(-22.6), 45.6, z), facing(-90), role='staff', line='Starter ko dheere chalao. Ek jhatke mein kiya toh fuse udega.')
    b.marker('person', 's_em', (X(-23.9), 38.2, z), facing(0), line='Reading le li, ab graph seedhi line banna chahiye. Banegi nahi.')
    b.marker('sound', 'em', (X(-20.6), 43.4, z + 1), kind='fan', radius=7.0)


def network(X, lk, z):
    # glass partition in front of the server room at the far end
    xp = -24.2
    for y0, y1 in ((34, 40.2), (41.6, 48)):
        for k in range(3):
            ya, yb = y0 + (y1 - y0) * k / 3, y0 + (y1 - y0) * (k + 1) / 3
            box(METAL, X(xp) - .04, ya, z, X(xp) + .04, ya + .08, z + 2.6)
        box(METAL, X(xp) - .04, y0, z, X(xp) + .04, y1, z + .3); box(METAL, X(xp) - .04, y0, z + 2.5, X(xp) + .04, y1, z + 2.6)
        solid(X(xp) - .05, y0, z, X(xp) + .05, y1, z + H - .3, 'glass')
    box(METAL, X(xp) - .04, 40.2, z + 2.2, X(xp) + .04, 41.6, z + 2.6)
    for r, x in enumerate((-25.8, -28.0)):
        for i in range(7):
            if r == 0 and i == 3: continue
            rack(X(x), 35.2 + i * 1.75, z, lk(0), r * 10 + i)
    for i in range(3): box(BLUE, X(-26.5) - 1.8, 36 + i * 4, z + 2.62, X(-26.5) + 1.8, 36.18 + i * 4, z + 2.7)
    # PC desks with a router stack
    for j, y in enumerate((36.2, 38.8, 41.4)):
        bench(X(-20.4), y, 5.0, .7, z, .75)
        for i in range(3): pc(X(-22 + i * 1.6), y + .1, z + .75, -90); chair(X(-22 + i * 1.6), y - .75, z, 90)
    bench(X(-20.4), 47.4, 3.2, .8, z)
    for i in range(3):
        box(DARK, X(-20.4) - .6, 47.2, z + .87 + i * .16, X(-20.4) + .6, 47.6, z + 1.0 + i * .16)
        for k in range(12): box(LEDG if (k * 7 + i) % 5 else BULB, X(-20.4) - .5 + k * .085, 47.185, z + .92 + i * .16, X(-20.4) - .46 + k * .085, 47.2, z + .95 + i * .16, skip='Y')
        b.tube((YEL, BLUE, RED)[i], (X(-20.4) - .3 + i * .2, 47.18, z + .95), (X(-20.4) - .9 + i * .3, 46.98, z + .87), .012, 4)
    use('ping', X(-20.4), 46.7, z + 1.0, 90)
    use('server', X(-24.9), 40.9, z + 1.2, lk(180))
    board('SERVER ROOM|AUTHORISED PERSONS ONLY', (X(xp), 44.6), z + 1.6, lk(0), 1.8, .5, bg='#1f3f63', fg='#ffffff')
    for y in (36, 40, 44, 47): tubes(X(-20), y, z + H - .32, 'x'); tubes(X(-26.5), y, z + H - .32, 'x')
    b.marker('person', 'ta_nw', (X(-18.2), 43.6, z), facing(180), role='staff', line='Server room mein AC solah pe hai. Hostel mein pankha bhi nahi chalta.')
    b.marker('person', 's_nw', (X(-22.8), 45.4, z), facing(-90), line='Socket programming submit karni hai. Localhost pe toh chal raha hai.')
    b.marker('sound', 'nw', (X(-26.8), 41, z + 1.5), kind='ac', radius=9.0)


def dash(X, lk, z):
    for j, y in enumerate((36.0, 38.8, 41.6)):
        bench(X(-23.4), y, 7.6, .75, z, .75)
        for i in range(4): pc(X(-26.2 + i * 1.9), y + .1, z + .75, -90); chair(X(-26.2 + i * 1.9), y - .75, z, 90, DARK)
    for i in range(3): rack(X(-28.0), 44.2 + i * .75, z, lk(0), 40 + i)
    box(WHITEB, X(-22) - 2.0, 47.95, z + .9, X(-22) + 2.0, 48, z + 2.2, skip='Yz')
    board('QUEUE:  47 JOBS|GPU 0: BUSY   GPU 1: BUSY', (X(-22), 47.95), z + 1.6, -90, 3.4, .9, bg='#fbfbf8', fg='#234a86', border='#fbfbf8')
    bench(X(-18.0), 46.9, 1.4, .7, z, .75); pc(X(-18.0), 47.05, z + .75, -90)
    use('job', X(-18.0), 46.3, z + 1.0, 90)
    board('DaSH LAB|DATA, SYSTEMS & HIGH PERFORMANCE COMPUTING', (X(-23), 34.0), z + 2.0, 90, 4.4, .7, bg='#16324f', fg='#ffffff')
    for y in (36, 40, 44, 47): tubes(X(-22.5), y, z + H - .32, 'x')
    b.marker('person', 'ta_ds', (X(-24.4), 45.4, z), facing(-90), line='Cache miss itne, jaise mess mein paneer dhundhna.')
    b.marker('person', 's_ds', (X(-19.0), 40.2, z), facing(180), line='Training raat ko lagayi thi. Subah dekha, disk full.')
    b.marker('sound', 'ds', (X(-27), 45, z + 1.5), kind='ac', radius=8.0)


def chamber_fn(kind, dx, y0):
    """A teacher's chamber about 5.4 m square; dx = x of the wall towards the verandah (in the west half)."""
    def fn(X, lk, z):
        x = lambda v: X(dx - v)                    # v metres into the room
        bench(x(3.6), y0 + 2.4, .85, 1.7, z, .76, WOOD)
        chair(x(4.6), y0 + 2.4, z, lk(0), DARK)
        for s in (-.5, .5): chair(x(2.5), y0 + 2.4 + s, z, lk(180), BLUE)
        pc(x(3.75), y0 + 1.95, z + .76, lk(180))
        r2 = random.Random(len(kind))
        for i in range(5): box((WHITEB, YEL, BLUE)[i % 3], x(3.5) - .15, y0 + 2.75, z + .76 + i * .035, x(3.5) + .15, y0 + 3.0, z + .79 + i * .035)
        xa, xb = sorted((x(1.6), x(5.2)))
        box(WOOD, xa, y0 + .02, z, xb, y0 + .36, z + 2.0, c=True)          # books along one wall
        for k in range(4):
            u = xa + .08
            box(IWALL, xa + .05, y0 + .355, z + .12 + k * .47, xb - .05, y0 + .365, z + .5 + k * .47, skip='yxXzZ')
            while u < xb - .15:
                w, h = .04 + r2.random() * .05, .24 + r2.random() * .1
                box((RED, BLUE, YEL, GREENB, DARK, CREAM)[r2.randrange(6)], u, y0 + .36, z + .12 + k * .47, u + w, y0 + .4, z + .12 + k * .47 + h, skip='yz'); u += w + .008
        ya = y0 + 5.2 if kind != 'EEE' else y0 + 5.2
        box(WHITEB, x(3.4) - 1.2, ya - .05, z + 1.0, x(3.4) + 1.2, ya, z + 2.1, skip='Yz')
        txt = {'EEE': "V = I R|(yeh toh yaad hai na?)", 'CSE': 'T(n) = 2T(n/2) + n', 'PHY': 'F = q (E + v x B)', 'ECO': 'P* = MC    D = S'}[kind]
        board(txt, (x(3.4), ya - .05), z + 1.6, -90, 2.0, .6, bg='#fbfbf8', fg='#234a86', border='#fbfbf8')
        tubes(x(2.8), y0 + 2.6, z + H - .32)
        b.marker('prof', kind.lower(), (x(4.6), y0 + 2.4, z), facing(lk(0)), dept=kind)
        use('doubt_' + kind.lower(), x(2.0), y0 + 2.4, z + 1.0, lk(180), dept=kind)
    return fn


# ================================================================================================
north(1, 'ELECTRICAL & ELECTRONICS ENGINEERING', 'E', [
    ('digital_lab', G, digital, 'DIGITAL LAB', 'Digital Lab'),
    ('em_lab', F1, em, 'EM LAB|ELECTRICAL MACHINES', 'EM Lab'),
    ('chamber_eee', F2, chamber_fn('EEE', -16.05, 36), 'E 305|PROFESSOR, EEE', "Professor's chamber")])
north(-1, 'COMPUTER SCIENCE & INFORMATION SYSTEMS', 'C', [
    ('network_lab', G, network, 'NETWORKING LAB|SERVER ROOM', 'Networking Lab'),
    ('dash_lab', F1, dash, 'DaSH LAB', 'DaSH Lab'),
    ('chamber_cse', F2, chamber_fn('CSE', -16.05, 36), 'C 305|PROFESSOR, CSIS', "Professor's chamber")])
south(1, 'ECONOMICS & FINANCE', 'S', ('chamber_eco', 'S 103|PROFESSOR, ECONOMICS', "Professor's chamber", chamber_fn('ECO', -41.25, 0)), ('MATHEMATICS', 'HUMANITIES', 'MATHEMATICS'))
south(-1, 'PHYSICS', 'P', ('chamber_phy', 'P 103|PROFESSOR, PHYSICS', "Professor's chamber", chamber_fn('PHY', -41.25, 0)), ('OPTICS LAB', 'CHEMISTRY', 'MODERN PHYSICS LAB'))
for R in ROOMS: shell_colliders(R)

# ================================================================================================ the court
box(PAVE, -19, -1.2, PLZ - .5, 27, 17, PLZ, skip='z'); solid(-19, -1.2, PLZ - .8, 27, 17, PLZ, 'plaza')
box(PAVE, -5.5, 17, PLZ - .5, 7.5, 19, PLZ, skip='z'); solid(-5.5, 16.9, PLZ - .8, 7.5, 19, PLZ, 'plaza')
for c, s in ((CS, 1), (CS, -1)):
    X = (lambda x: x) if s > 0 else (lambda x: 2 * CS - x)
    for i, (xa, xb) in enumerate(((-22.2, -19), (-25.4, -22.2), (-38, -25.4))):
        z = PLZ + .3 * (i + 1)
        x0, x1 = sorted((X(xa), X(xb)))
        box(PAVE, x0, -1.2 if i < 2 else -14, z - .6, x1, 17, z, skip='z'); solid(x0, -1.2 if i < 2 else -14, z - .9, x1, 17, z, 'terrace')
        e = X(xb); d = -s
        box(STAGE, min(e, e + d * .35), -1.2, z, max(e, e + d * .35), 17, z + .012, skip='zxXyY')                 # light nosing
        if i < 2:
            for y0, y1 in ((0.2, 4.6), (10.6, 15)):                                                    # strips of grass
                xs = sorted((X(xb - .9), X(xb - 2.6)))
                box(GRASS, xs[0], y0, z, xs[1], y1, z + .02, skip='zxXyY')
    x0, x1 = sorted((X(-25.4), X(-19)))                              # the corner south of the terraces is level with the top
    box(PAVE, x0, -14, -.6, x1, -1.2, 0, skip='z'); solid(x0, -14, -.9, x1, -1.2, 0, 'terrace')
    for k, y in enumerate((5.6, 9.6)):                                # two square beds with grass on the top level
        x0, x1 = sorted((X(-34), X(-29)))
        box(GRASS, x0, y - 1.4, 0, x1, y + 1.4, .03, skip='zxXyY')
    b.box(HEDGE, (min(X(-33.5), X(-26.2)), 15.9, 0), (max(X(-33.5), X(-26.2)), 16.6, .75), collide=True, skip='z')
    x0, x1 = sorted((X(-20.6), X(-13.6)))
    b.box(HEDGE, (x0, 15.9, PLZ), (x1, 16.6, PLZ + .8), collide=True, skip='z')
# steps from the plaza to the four verandahs
for x, y, d in ((-11.6, 17 - 9 * .28, 90), (13.9, 17 - 9 * .28, 90), (-8.56, -1.2 + 9 * .28, -90), (16.56, -1.2 + 9 * .28, -90)): b.stairs(STAGE, (x, y, PLZ), d, 3.0, 1.35, 9)
for x, z, w in ((-23.8, -.3, 2.9), (31, -.3, 1.6), (-35.97, 0, 3), (39.6, 0, 3)):
    k = 5 if z < 0 else 3
    b.stairs(STAGE, (x, 17 - k * .3, z), 90, w, F1 - z, k, run=.3)
# grand stair from the garden
b.stairs(STAGE, (1, 19 + 16 * .3, GAR), -90, 12.6, 2.4, 16, run=.3)
for x in (-2.2, 4.2): b.rail(RAIL, [(x, 23.8, GAR), (x, 19, PLZ)], height=.95, post_every=1.6)
# way out to the south between the blocks
for i in range(3): box(STAGE, -2.3, -1.2 - i * .35 - .35, PLZ - .5, 10.3, -1.2 - i * .35, PLZ + .3 * (i + 1), skip='z')
b.collider_ramp((4, -1.0, PLZ), (4, -2.25, 0), 12.6, .3, name='pass')
box(PAVE, -2.5, -34, -.6, 10.5, -2.25, 0, skip='z'); solid(-2.5, -34, -.9, 10.5, -2.25, 0, 'pass')
# bridge between the two south blocks
slab(-2.3, -16.8, 10.3, -14, F2, thick=.4, under=CREAM)
for y in (-16.8, -14):
    box(CREAM, -2.3, y - .1, F2 - .42, 10.3, y + .1, F2 + .06, skip='xX')
    with b.at((-2.3, y, 0), 0):
        for i in range(4): lattice(i * 3.15 + .1, (i + 1) * 3.15 - .1, 0, F2 + .06)
        for i in range(5): box(WOOD, i * 3.15 - .1, -.1, F2, i * 3.15 + .1, .1, F2 + 3.0, skip='zZ')
box(CREAM, -2.8, -17.4, F2 + 3.0, 10.8, -13.4, F2 + 3.2)
b.zone('bridge', (-2.3, -16.8, F2 - .1), (10.3, -14, F2 + 3), cam=3.6, indoor=.3)

# ---- the stage in the middle
SX, SY = 4.0, 8.0
box(STAGE, SX - 8.0, SY - 5.4, PLZ, SX + 8.0, SY + 5.4, PLZ + .17, c=True, skip='z', name='stage')
box(STAGE, SX - 7.2, SY - 4.6, PLZ + .17, SX + 7.2, SY + 4.6, PLZ + .36, c=True, skip='z', name='stage')
ST = PLZ + .36
for i in range(-3, 4): box(BRICK, SX + i * 2 - .03, SY - 4.6, ST, SX + i * 2 + .03, SY + 4.6, ST + .006, skip='zxXyY')
for r in ((-7.2, -4.6, 7.2, -4.45), (-7.2, 4.45, 7.2, 4.6), (-7.2, -4.45, -7.05, 4.45), (7.05, -4.45, 7.2, 4.45)): box(BRICK, SX + r[0], SY + r[1], ST, SX + r[2], SY + r[3], ST + .008, skip='zxXyY')


# ---- sunken garden
solid(-13, 20, GAR - .8, 15, 57, GAR, 'garden')
box(GRASS, -13, 23.8, GAR - .3, 15, 57, GAR, skip='zxXy')
for r in ((-1.5, 23.8, 3.5, 57), (-13, 28.8, -11.4, 57), (13.4, 28.8, 15, 57), (-11.4, 41.5, -1.5, 43.5), (3.5, 41.5, 13.4, 43.5), (-13, 23.8, -1.5, 27), (3.5, 23.8, 15, 27)):
    box(PAVE, r[0], r[1], GAR, r[2], r[3], GAR + .02, skip='zxXyY')
for x in (-1.9, 3.9):
    for y0, y1 in ((28.2, 40.8), (44.2, 56)): b.box(HEDGE, (x - .3, y0, GAR), (x + .3, y1, GAR + .6), collide=True, skip='z')
b.collider_ramp((1, 60.6, GAR - .35), (1, 56.9, GAR), 13, .3, name='way')
b.quad(PAVE, (-1.5, 57, GAR + .02), (3.5, 57, GAR + .02), (3.5, 60.6, GAR - .35), (-1.5, 60.6, GAR - .35), face=(0, 0, 1))


# ---- frangipani in planters: rosettes of long leaves with flowers
def frangipani(x, y, z, L=1.15, bloom=BLOOM, planter=True):
    if planter:
        for r in ((-1.1, -1.1, 1.1, -.9), (-1.1, .9, 1.1, 1.1), (-1.1, -.9, -.9, .9), (.9, -.9, 1.1, .9)): box(BRICK, x + r[0], y + r[1], z - .3, x + r[2], y + r[3], z + .42, skip='z')
        box(HEDGE, x - .9, y - .9, z, x + .9, y + .9, z + .4, skip='zxXyY'); solid(x - 1.1, y - 1.1, z - .3, x + 1.1, y + 1.1, z + .42, 'planter')

    def limb(p, d, L, r, depth):
        q = tuple(p[i] + d[i] * L for i in range(3))
        b.tube(BARK, p, q, r, 5 if depth > 1 else 4)
        if depth == 0:
            for k in range(8):
                a, up, l = k * .8 + rnd.random() * .3, .2 + .5 * rnd.random(), .62 + .25 * rnd.random()
                dx, dy = math.cos(a), math.sin(a)
                m = (q[0] + dx * l * .55, q[1] + dy * l * .55, q[2] + up * l * .6)
                b.poly(LEAF, [q, (m[0] - dy * .15, m[1] + dx * .15, m[2]), (q[0] + dx * l, q[1] + dy * l, q[2] + up * l * .5), (m[0] + dy * .15, m[1] - dx * .15, m[2])], face=(0, 0, 1))
            for k in range(3):
                a = rnd.random() * 6.3; c = (q[0] + math.cos(a) * .16, q[1] + math.sin(a) * .16, q[2] + .3 + .1 * rnd.random())
                b.poly(bloom, [(c[0] + .11 * math.cos(a + j * 1.257), c[1] + .11 * math.sin(a + j * 1.257), c[2] + .03 * (j % 2)) for j in range(5)], face=(0, 0, 1))
            return
        for k in range(3):
            a = k * 2.1 + rnd.random() * 1.2 + depth; s = .66 + .15 * rnd.random()
            limb(q, Vector((d[0] * .5 + math.cos(a) * s, d[1] * .5 + math.sin(a) * s, .6 + .2 * rnd.random())).normalized(), L * (.72 + .12 * rnd.random()), r * .68, depth - 1)
    limb((x, y, z + (.35 if planter else -.05)), (.04, .02, 1), L, .11, 3)


for x, y, z, k in ((-29, -8.5, 0, BLOOM), (-24, -9, 0, BLOOM), (-35, 13, 0, PINK), (-28.4, 12.8, 0, BLOOM), (-31.5, 2, 0, BLOOM), (37, -8.5, 0, BLOOM), (32, -9, 0, PINK), (43, 13, 0, BLOOM), (36.4, 12.8, 0, BLOOM), (39.5, 2, 0, BLOOM),
                   (-15.5, 2.2, PLZ, BLOOM), (23.5, 2.2, PLZ, BLOOM)): frangipani(x, y, z, bloom=k)
for x, y, k in ((-6.5, 33, PINK), (-7, 38.5, BLOOM), (-6, 48, BLOOM), (-7, 53.5, PINK), (8.5, 32.5, BLOOM), (9, 38, PINK), (8, 48.5, BLOOM), (9, 54, BLOOM)):
    frangipani(x, y, GAR, 1.25, k, planter=False); b.collider_cyl((x, y, GAR + .9), .15, .9, name='trunk')

# ---- low bollard lamps
for i, (x, y, z) in enumerate(((-17, 14.6, PLZ), (-6, 14.6, PLZ), (14, 14.6, PLZ), (25, 14.6, PLZ), (-6, 1.0, PLZ), (14, 1.0, PLZ), (-27, 0, 0), (35, 0, 0), (-2.6, 27.6, GAR), (4.6, 27.6, GAR), (-2.6, 42.5, GAR), (4.6, 42.5, GAR), (-2.6, 56.5, GAR), (4.6, 56.5, GAR), (-1.7, -20, 0), (9.7, -20, 0))):
    b.cyl(DARK, (x, y), .07, z, z + .7, 6, cap=False); b.cyl(BULB, (x, y), .09, z + .7, z + .86, 6); b.cyl(DARK, (x, y), .12, z + .86, z + .9, 6)
    b.light('bol%d' % i, (x, y, z + 1.3), color='#FFD9A0', power=9, range=9)

# ---- stone seats
for i, (x, y, z, lx, ly) in enumerate(((-4.5, -.2, PLZ, 2, .45), (12.5, -.2, PLZ, 2, .45), (-17.8, 8, PLZ, .45, 2.4), (25.8, 8, PLZ, .45, 2.4))):
    box(STAGE, x - lx / 2, y - ly / 2, z, x + lx / 2, y + ly / 2, z + .45, c=True, skip='z')
    for k in (-.55, .55): b.seat('c%d%d' % (i, k > 0), (x + (k if lx > 1 else 0), y + (k if ly > 1 else 0), z + .45), 90 if i < 2 else (0 if i == 2 else 180))

# ---- prom night: a group of its own, shown by the plugin in the evening
with b.obj('PROM'):
    pts = [(SX - 7.6, SY - 5), (SX + 7.6, SY - 5), (SX + 7.6, SY + 5), (SX - 7.6, SY + 5)]
    for x, y in pts: b.cyl(DARK, (x, y), .045, PLZ, PLZ + 4.2, 6); b.cyl(DARK, (x, y), .3, PLZ, PLZ + .06, 8)

    def string(p, q, sag=.7, n=14):
        prev = None
        for i in range(n + 1):
            t = i / n
            c = (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, PLZ + 4.15 - sag * 4 * t * (1 - t))
            if prev: b.tube(DARK, prev, c, .008, 3)
            if 0 < i < n: b.cyl(BULB, (c[0], c[1]), .05, c[2] - .12, c[2] - .01, 5, r_top=.03)
            prev = c
    for i in range(4): string(pts[i], pts[(i + 1) % 4])
    string(pts[0], pts[2], 1.0, 18); string(pts[1], pts[3], 1.0, 18)
    string((SX, SY - 5), (SX, SY + 5), .5, 10)
    # flower arch with the board, a DJ table and speakers on the south edge
    for s in (-1, 1): b.tube(WHITE, (SX + s * 1.5, SY - 4.2, ST), (SX + s * 1.5, SY - 4.2, ST + 2.2), .05, 6)
    prev = None
    for i in range(13):
        a = math.pi * i / 12; c = (SX - 1.5 * math.cos(a), SY - 4.2, ST + 2.2 + .9 * math.sin(a))
        if prev: b.tube(WHITE, prev, c, .05, 6)
        prev = c
        for k in range(9):
            u, dx, dz = rnd.random() * 6.3, rnd.uniform(-.2, .2), rnd.uniform(-.2, .2)
            for sd in (-1, 1): b.poly((PINK, BLOOM, RED, LEAF)[(i + k) % 4], [(c[0] + dx + .07 * math.cos(u + j * 1.257), c[1] + sd * (.06 + .02 * (k % 4)), c[2] + dz + .07 * math.sin(u + j * 1.257)) for j in range(5)], face=(0, sd, 0))
    for s in (-1, 1): box(DARK, SX + s * 5.6 - .35, SY - 4.4, ST, SX + s * 5.6 + .35, SY - 3.8, ST + 1.5); b.quad(METAL, (SX + s * 5.6 - .25, SY - 3.79, ST + .2), (SX + s * 5.6 + .25, SY - 3.79, ST + .2), (SX + s * 5.6 + .25, SY - 3.79, ST + 1.3), (SX + s * 5.6 - .25, SY - 3.79, ST + 1.3), face=(0, 1, 0))
    box(WHITEB, SX + 2.5, SY - 4.3, ST, SX + 4.5, SY - 3.6, ST + .95); box(DARK, SX + 2.8, SY - 4.2, ST + .95, SX + 4.2, SY - 3.75, ST + 1.05); box(LEDG, SX + 3.0, SY - 3.99, ST + 1.05, SX + 3.1, SY - 3.9, ST + 1.07); box(LEDR, SX + 3.8, SY - 3.99, ST + 1.05, SX + 3.9, SY - 3.9, ST + 1.07)
for i, (dx, dy) in enumerate(((-4, 0), (4, 0), (0, 2.5), (0, -2.5))): b.light('prom%d' % i, (SX + dx, SY + dy, ST + 3.0), color=('#FFC070', '#FF9FC0', '#FFD9A0', '#C9A0FF')[i], power=42, range=19, lead=11.0)
b.marker('sound', 'prom', (SX + 5.6, SY - 4.1, ST + 1.0), kind='music', radius=46.0, hours='19-24')
b.marker('sound', 'court', (SX, SY + 3, ST + 1.5), kind='chatter', radius=26.0, hours='9-24')
for i in range(6):
    a = i * math.pi / 3 + .3
    b.marker('dance', str(i), (SX + 3.9 * math.cos(a) * 1.25, SY + 2.2 * math.sin(a) + .3, ST), facing(math.degrees(a)))
b.marker('dancer', 'player', (SX, SY + .4, ST), facing(90))
b.marker('uncle', 'a', (SX - 10.2, SY + 2.5, PLZ), facing(0)); b.marker('uncle', 'b', (SX - 10.2, SY + .8, PLZ), facing(0))
b.marker('dj', 'a', (SX + 3.5, SY - 4.75, ST - .19), facing(90))
use('prom', SX - 8.9, SY - 4.6, PLZ + 1.1, 180)
box(WOOD, SX - 8.95, SY - 5.35, PLZ, SX - 8.85, SY - 5.25, PLZ + 1.9); box(WOOD, SX - 8.95, SY - 3.95, PLZ, SX - 8.85, SY - 3.85, PLZ + 1.9)
box(WHITEB, SX - 8.94, SY - 5.3, PLZ + .9, SX - 8.86, SY - 3.9, PLZ + 1.85); solid(SX - 8.97, SY - 5.35, PLZ, SX - 8.83, SY - 3.85, PLZ + 1.9, 'poster')
board('PROM NIGHT|CENTRE STAGE, 8 PM', (SX - 8.94, SY - 4.6), PLZ + 1.4, 180, 1.3, .8, bg='#5a1f4a', fg='#ffe3b0', border='#ffe3b0')
board('PROM NIGHT|CENTRE STAGE, 8 PM', (SX - 8.86, SY - 4.6), PLZ + 1.4, 0, 1.3, .8, bg='#5a1f4a', fg='#ffe3b0', border='#ffe3b0')

# ---- direction boards at the garden end and at the top of the grand stair
for x, z, y, lk_, t in ((-3.4, GAR, 57.4, 90, 'NEW ACADEMIC BLOCK|<  EEE: DIGITAL LAB, EM LAB (1st FLOOR)|CSIS: NETWORKING LAB, DaSH LAB (1st FLOOR)  >'), (-6.3, PLZ, 15.6, -90, 'STAIRS DOWN TO THE GARDEN, DLT|<  CSIS      EEE  >')):
    for s in (-1, 1): b.cyl(DARK, (x + s * 1.3, y), .035, z - .4, z + 1.9, 6)
    box(DARK, x - 1.4, y - .03, z + 1.05, x + 1.4, y + .03, z + 1.95); solid(x - 1.4, y - .05, z, x + 1.4, y + .05, z + 1.95, 'sign')
    board(t, (x, y + (.03 if lk_ > 0 else -.03)), z + 1.5, lk_, 2.7, .82, bg='#1f4a3a', fg='#ffffff', border='#ffffff')
b.marker('entrance', 'main', (1, 55, GAR + .05), facing(-90), place='nab')
b.zone('court', (-38, -14, -1.2), (46, 17, 12), cam=5.2, place='nab')
b.zone('garden', (-13, 24, GAR - .3), (15, 57, 6), cam=5.0, place='nab')

# ---- people about
for i, (x, y, z, l, t) in enumerate(((-34.5, -4.5, 0, 0, 'Yahan baith ke syllabus dekha. Syllabus ne mujhe dekha.'), (-33.5, -4.2, 0, 200, 'Prof chamber mein hain. Tu pehle jaa.'), (-8, 15.3, PLZ, -90, 'EM Lab upar hai, Digital Lab neeche. Ulta mat chale jaana.'),
                                     (12, 1.4, PLZ, 120, 'Raat ko isi stage pe prom hai. Partner dhundh raha hoon.'), (13, 1.9, PLZ, 220, 'Prom ke liye pucha tha. Usne bola, assignment hai.'), (31, 6, 0, 180, 'CS wale andar hain. Dhoop unke liye theory hai.'),
                                     (-8.5, 45, GAR, 0, 'DLT se bas do minute. Phir bhi late.'), (6, 30, GAR, 200, 'Frangipani ka phool gira, main bhi baith gaya.'), (-39.5, -9, F1, 0, 'Sir ne bola five minutes. Aadha ghanta ho gaya.'), (47.5, 9, F1, 180, 'Physics ka doubt hai. Poora chapter hi doubt hai.'),
                                     (-14.4, 50, F1, 0, 'EM Lab ka viva hai. Motor se zyada main ghoom raha hoon.'), (16.4, 36, G, 180, 'Server down hai. Kya karein, baahar baithe hain.'))):
    b.marker('person', 'n%d' % i, (x, y, z), facing(l), line=t)

with b.obj('DET_rails'):
    for M, xa, xb, y, z in LAT:
        b.stack.append(M)
        b.box(RAIL, (xa, y - .03, z + 1.0), (xb, y + .03, z + 1.07)); b.box(RAIL, (xa, y - .02, z + .1), (xb, y + .02, z + .14)); b.box(RAIL, (xa, y - .02, z + .78), (xb, y + .02, z + .82))
        n = max(1, round((xb - xa) / .9)); w = (xb - xa) / n
        for i in range(n):
            u = xa + i * w
            for p, q in (((u, z + .14), (u + w, z + .78)), ((u + w, z + .14), (u, z + .78))):
                d = .018
                for s in (-1, 1): b.quad(RAIL, (p[0], y + s * .012, p[1] - d), (q[0], y + s * .012, q[1] - d), (q[0], y + s * .012, q[1] + d), (p[0], y + s * .012, p[1] + d), face=(0, s, 0))
            b.box(RAIL, (u + w - .02, y - .02, z), (u + w + .02, y + .02, z + 1.0), skip='zZ')
        b.stack.pop()

for o in b.objs: print('  %-20s %6d tris %2d calls' % (o.name, sum(len(f) - 2 for v in o.buckets.values() for f in v[1]), len(o.buckets)))
b.finish()
b.export(os.path.join(ROOT, 'public', 'models', 'nab.glb'))
if '--preview' in sys.argv:
    out = os.path.join(ROOT, 'screenshots', 'wip')
    preview(os.path.join(out, 'nab_top.png'), cam=(4, 12, 200), look=(4, 12.1, 0), ortho=130)
    preview(os.path.join(out, 'nab_photo.png'), cam=(60, -6, 14), look=(-20, 10, 1))
    preview(os.path.join(out, 'nab_north.png'), cam=(10, 100, 40), look=(2, 10, 0))
