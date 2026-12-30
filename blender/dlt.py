"""The DLTs along the D-Spine: DLT-5 to DLT-10, as three pairs from one script.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/dlt.py [-- dlt_n dlt_w dlt_e]

The aerial photo shows the six halls in PAIRS: two cream blocks under one low hipped tile roof, an open atrium with
a slot skylight and a planter between them. dlt_n = DLT-5 + 6 (north of the Spine), dlt_w = DLT-10 + 9 and
dlt_e = DLT-8 + 7 (south of it). Every block has the size of its own map outline.

Local frame: the origin lies on the axis of the Spine's roof opposite the middle of the atrium, +Y points away from
the Spine, z = 0 is the hall floor. `spine` is the height of the Spine's floor in that frame.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
from lt_a import ribbon, ribbon_col, along, at_len, stroke, GLYPH, norm

HERE = os.path.dirname(os.path.abspath(__file__))
T = 0.30                     # wall thickness
DOOR_W, DOOR_H = 0.95, 2.2   # one leaf
FRONT = 4.2                  # front eave, just inside the edge of the Spine's roof (4.35)
OVER = 2.4                   # eaves on the outer ends
SOF = 0.22                   # thickness of the roof

# block: name, x0, x1, y0, y1 (outer faces), hall kind, open
PAIRS = {
    'dlt_n': dict(spine=0.18, eave=3.25, rise=3.7, back=35.3, zb=0.0, ground=-1.42, planter=2.2,
                  blocks=[('5', -23.45, -4.25, 6.7, 33.5, 'straight', False), ('6', 4.25, 25.85, 5.25, 33.1, 'straight', True)]),
    'dlt_w': dict(spine=-0.84, eave=4.35, rise=3.6, back=34.4, zb=0.80, ground=0.62, planter=2.3,
                  blocks=[('9', -21.15, -4.35, 6.2, 33.9, 'curved', True), ('10', 4.35, 26.85, 5.25, 32.75, 'curved', False)]),
    'dlt_e': dict(spine=-1.37, eave=4.35, rise=3.6, back=35.0, zb=0.35, ground=0.18, planter=1.3,
                  blocks=[('7', -25.5, -3.2, 6.65, 34.4, 'curved', True), ('8', 3.2, 25.1, 6.55, 33.2, 'curved', False)]),
}
SLOT = (14.8, 24.2)          # the skylight, and the planter under it
P0, P1 = 15.4, 24.0

GLYPH.update({
    'D': [[(0, 0), (0, 1), (.35, 1), (.6, .75), (.6, .25), (.35, 0), (0, 0)]],
    'L': [[(0, 1), (0, 0), (.55, 0)]],
    'T': [[(0, 1), (.62, 1)], [(.31, 1), (.31, 0)]],
    ' ': [], ':': [[(.3, .25), (.3, .32)], [(.3, .68), (.3, .75)]],
})


def text(b, m, s, centre, right, n, h, w=0.16):
    """Painted lettering, part of the model: no extra draw call and sharp from any distance."""
    adv = 0.86 * h
    x = -(len(s) * adv - 0.26 * h) / 2
    for ch in s:
        for line in GLYPH[ch]:
            stroke(b, m, [(x + px * h, (py - 0.5) * h) for px, py in line], w * h, centre, right, (0, 0, 1), n)
        x += adv


def materials(b):
    b.mat('plaster_cream', '#F1E8D2')
    b.mat('plaster_white', 'white')
    b.mat('rooftile_red', '#C9694A', two_sided=True)
    b.mat('wood_brown', '#6A4033', rough=0.6)          # fascia, posts, doors, frames, handrails
    b.mat('brick_red', '#9C5140')
    b.mat('stone_kota', '#8F9384', rough=0.35)         # the polished grey-green floor
    b.mat('glass_clear', 'glass', rough=0.08, alpha=0.22)
    b.mat('leaf_green', '#4C7A34', rough=0.9, two_sided=True)
    b.mat('night_sign', '#1F7A5A', rough=0.7, emit=0.5)  # room boards: painted by day, readable at night
    b.mat('night_blind', '#F3F0E4', emit=0.9)          # roller blinds: white by day, lit while the hall is in use
    b.mat('night_lamp', '#FFF1D0', emit=1.4)           # wall lamps of the atrium: lit all night


# ------------------------------------------------------------------------------------------- the shared roof
class Roof:
    """A tile roof that rises from four level eaves to the four edges of the skylight."""

    def __init__(self, c):
        bl = c['blocks']
        self.x0, self.x1 = bl[0][1] - OVER, bl[1][2] + OVER
        self.y0, self.y1 = FRONT, c['back']
        self.sx = c['planter'] + 0.25
        self.z, self.h = c['eave'], c['rise']

    def at(self, x, y):
        f = min((y - self.y0) / (SLOT[0] - self.y0), (self.y1 - y) / (self.y1 - SLOT[1]),
                (x - self.x0) / (-self.sx - self.x0), (self.x1 - x) / (self.x1 - self.sx))
        return self.z + self.h * max(0.0, min(1.0, f))

    def hip(self, x, front=True):
        """y where the hip line passes over x (between the skylight and the end eave)."""
        xe = self.x1 if x > 0 else self.x0
        k = (abs(x) - self.sx) / (abs(xe) - self.sx)
        return SLOT[0] - k * (SLOT[0] - self.y0) if front else SLOT[1] + k * (self.y1 - SLOT[1])

    def build(self, b, c):
        z, zt = self.z, self.z + self.h
        x0, x1, y0, y1, sx = self.x0, self.x1, self.y0, self.y1, self.sx
        E = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
        S = [(-sx, SLOT[0]), (sx, SLOT[0]), (sx, SLOT[1]), (-sx, SLOT[1])]
        for i in range(4):
            a, d, e, f = E[i], E[(i + 1) % 4], S[(i + 1) % 4], S[i]
            u = norm(d[0] - a[0], d[1] - a[1])
            run = abs(-(f[0] - a[0]) * u[1] + (f[1] - a[1]) * u[0])
            sl = math.hypot(run, self.h) / run
            uv = [((p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (-(p[0] - a[0]) * u[1] + (p[1] - a[1]) * u[0]) * sl) for p in (a, d, e, f)]
            b.quad('rooftile_red', (*a, z + 0.02), (*d, z + 0.02), (*e, zt), (*f, zt), uv=uv, face=(u[1], -u[0], 2))
            # hip tiles, then the deep brown fascia with its gutter
            b.tube('rooftile_red', (*a, z + 0.03), (*f, zt + 0.01), 0.11, 5)
            o = (u[1] * 0.10, -u[0] * 0.10)
            b.quad('wood_brown', (a[0], a[1], z - SOF - 0.12), (d[0], d[1], z - SOF - 0.12), (d[0], d[1], z + 0.03), (a[0], a[1], z + 0.03), face=(u[1], -u[0], 0))
            b.quad('wood_brown', (a[0], a[1], z - 0.06), (d[0], d[1], z - 0.06), (d[0] + o[0], d[1] + o[1], z + 0.05), (a[0] + o[0], a[1] + o[1], z + 0.05), face=(u[1], -u[0], -0.4))
            b.quad('wood_brown', (a[0] + o[0], a[1] + o[1], z + 0.05), (d[0] + o[0], d[1] + o[1], z + 0.05), (d[0], d[1], z + 0.04), (a[0], a[1], z + 0.04), face=(0, 0, 1))
            # curb of the skylight, seen from outside and from below
            b.quad('wood_brown', (*f, zt - 0.05), (*e, zt - 0.05), (*e, zt + 0.42), (*f, zt + 0.42), face=(u[1], -u[0], 0))
            b.quad('wood_brown', (*f, zt - SOF - 0.1), (*e, zt - SOF - 0.1), (*e, zt + 0.42), (*f, zt + 0.42), face=(-u[1], u[0], 0))
        # flat boarded soffit outside the blocks; the atrium has its own sloping ceiling
        bl = c['blocks']
        g0, g1 = bl[0][2], bl[1][1]
        zs = z - SOF
        for (xa, xb) in ((x0, g0), (g1, x1)):
            blk = bl[0] if xa < 0 else bl[1]
            b.quad('plaster_white', (xa, y0, zs), (xb, y0, zs), (xb, blk[3] + 0.05, zs), (xa, blk[3] + 0.05, zs), face=(0, 0, -1))
            b.quad('plaster_white', (xa, blk[4] - 0.05, zs), (xb, blk[4] - 0.05, zs), (xb, y1, zs), (xa, y1, zs), face=(0, 0, -1))
            wx = blk[1] if xa < 0 else blk[2]
            xo = x0 if xa < 0 else x1
            b.quad('plaster_white', (xo, blk[3], zs), (wx, blk[3], zs), (wx, blk[4], zs), (xo, blk[4], zs), face=(0, 0, -1))
            # solid lid: keeps rain, cameras and climbers out
            b.collider_box(((xa + xb) / 2, (y0 + y1) / 2, z + 0.02), ((xb - xa) / 2, (y1 - y0) / 2, 0.24), name='lid')
        self.atrium(b, g0, g1)

    def atrium(self, b, g0, g1):
        z = lambda x, y: self.at(x, y) - SOF
        sx, y0, y1 = self.sx, self.y0, self.y1
        P = lambda x, y: (x, y, z(x, y))
        fr, bk = [self.hip(g0), self.hip(g1)], [self.hip(g0, False), self.hip(g1, False)]
        m = 'plaster_white'
        b.poly(m, [P(g0, y0), P(g1, y0), P(g1, fr[1]), P(sx, SLOT[0]), P(-sx, SLOT[0]), P(g0, fr[0])], face=(0, 0, -1))
        b.poly(m, [P(g0, y1), P(g1, y1), P(g1, bk[1]), P(sx, SLOT[1]), P(-sx, SLOT[1]), P(g0, bk[0])], face=(0, 0, -1))
        for g, s, i in ((g0, -sx, 0), (g1, sx, 1)):
            b.poly(m, [P(g, fr[i]), P(s, SLOT[0]), P(s, SLOT[1]), P(g, bk[i])], face=(0, 0, -1))
        # joints between the boards
        n = 12
        for k in range(1, n):
            x = g0 + (g1 - g0) * k / n
            ye = SLOT[0] if abs(x) < sx else self.hip(x)
            yb = SLOT[1] if abs(x) < sx else self.hip(x, False)
            for a, c in ((y0, ye), (yb, y1)):
                za, zc = z(x, a) - 0.004, z(x, c) - 0.004
                b.quad('wood_brown', (x - 0.012, a, za), (x + 0.012, a, za), (x + 0.012, c, zc), (x - 0.012, c, zc), face=(0, 0, -1))
        w = g1 - g0
        b.collider_ramp((0, y0, z(0, y0) + 0.2), (0, SLOT[0], z(0, SLOT[0]) + 0.2), w, 0.2, name='ceiling')
        b.collider_ramp((0, y1, z(0, y1) + 0.2), (0, SLOT[1], z(0, SLOT[1]) + 0.2), w, 0.2, name='ceiling')
        for g, s in ((g0, -sx), (g1, sx)):
            b.collider_box(((g + s) / 2, (SLOT[0] + SLOT[1]) / 2, z(s, 20)), (abs(g - s) / 2, (SLOT[1] - SLOT[0]) / 2, 0.1), name='ceiling')


# ------------------------------------------------------------------------------------------- the blocks
def window(b, s, w, z0, z1, blind=0.45, lit=False):
    """Grey-brown framed window inside a wall frame (x along the wall, -y = outside), with a roller blind inside."""
    f = 0.06
    for lo, hi in (((s, -0.05, z0), (s + w, 0.05, z0 + f)), ((s, -0.05, z1 - f), (s + w, 0.05, z1)),
                   ((s, -0.05, z0 + f), (s + f, 0.05, z1 - f)), ((s + w - f, -0.05, z0 + f), (s + w, 0.05, z1 - f))):
        b.box('wood_brown', lo, hi)
    b.quad('glass_clear', (s + f, 0, z0 + f), (s + w - f, 0, z0 + f), (s + w - f, 0, z1 - f), (s + f, 0, z1 - f), face=(0, -1, 0))
    if blind > 0:
        m = 'night_blind' if lit else 'plaster_white'
        zb = z1 - (z1 - z0) * blind
        for ny in (-1, 1):
            b.quad(m, (s + 0.02, 0.09, zb), (s + w - 0.02, 0.09, zb), (s + w - 0.02, 0.09, z1), (s + 0.02, 0.09, z1), face=(0, ny, 0))
        b.box('wood_brown', (s + 0.02, 0.075, zb - 0.03), (s + w - 0.02, 0.105, zb))


def block(b, c, roof, blk):
    """One hall seen from outside: walls with real openings, door, boards, blinds."""
    name, x0, x1, y0, y1, kind, is_open = blk
    inner = 1 if x1 < 0 else -1                      # side of the atrium
    zt = c['eave'] - SOF + 0.03
    zf = -3.2
    h = T / 2
    # where the hall ends and the rooms behind it (stores, air handling) begin
    yb = hall_end(blk)
    xi = x1 if inner > 0 else x0
    lit = is_open

    def side(a, d, specs, top=zt, m='plaster_cream'):
        """specs: (s, w, z0, z1, kind, blind)"""
        L = math.hypot(d[0] - a[0], d[1] - a[1])
        ang = math.degrees(math.atan2(d[1] - a[1], d[0] - a[0]))
        op = [dict(s=o[0], w=o[1], z0=o[2] - zf, z1=o[3] - zf, kind=o[4]) for o in specs]
        b.wall(m, a, d, zf, top, t=T, openings=op, name='wall')
        with b.at((a[0], a[1], 0), ang):
            for o in specs:
                if o[4] == 'window':
                    window(b, o[0], o[1], o[2], o[3], o[5], lit and o[5] < 1)
            b.box('brick_red', (-0.03, -h - 0.03, zf), (L + 0.03, -h, -0.02), skip='xXzY')     # brick plinth below the floor line

    # front wall, towards the Spine: small square windows beside the board wall
    w = x1 - x0
    fw = [(1.0, 1.05, 1.15, 2.2, 'window', 0.45), (2.7, 1.05, 1.15, 2.2, 'window', 0.45)]
    front = fw + [(w - 2.05, 1.05, 1.15, 2.2, 'window', 0.45), (w - 3.75, 1.05, 1.15, 2.2, 'window', 0.45)]
    side((x0, y0 + h), (x1, y0 + h), front)
    # back wall and outer side wall: windows of the rooms behind have their blinds down
    side((x1, y1 - h), (x0, y1 - h), [(3.0, 1.2, 1.7, 2.8, 'window', 1.0), (w - 4.2, 1.2, 1.7, 2.8, 'window', 1.0)])
    dep = y1 - y0
    outer = []
    for y in (y0 + 2.6, y0 + 5.0, yb + 2.0):
        outer.append((y, 1.2, 1.7, 2.8, 'window', 1.0 if y > yb else 0.35))
    if inner > 0:      # outer wall is x0, walked from back to front so that -y is outside
        side((x0 + h, y1), (x0 + h, y0), [(y1 - o[0] - o[1], *o[1:]) for o in outer])
    else:
        side((x1 - h, y0), (x1 - h, y1), [(o[0] - y0, *o[1:]) for o in outer])

    # the atrium wall: door near the front corner, a slatted timber panel, then windows into the hall
    d0 = y0 + 1.55
    d1 = d0 + 2 * DOOR_W
    wins = [(d1 + 1.65 + k * 1.75, 1.2, 1.0 + (0.12 if k else 0), 2.2, 'window', 0.3 if not is_open else 0.4) for k in range(2 if kind == 'curved' else 3)]
    specs = [(d0, 2 * DOOR_W, 0.0, DOOR_H + 0.4, 'door', 0)] + wins + [(yb + 2.5, 1.2, 1.7, 2.8, 'window', 1.0)]
    if inner > 0:
        a, d = (x1 - h, y0), (x1 - h, y1)
        sp = [(o[0] - y0, *o[1:]) for o in specs]
    else:
        a, d = (x0 + h, y1), (x0 + h, y0)
        sp = [(y1 - o[0] - o[1], *o[1:]) for o in specs]
    side(a, d, sp)
    # that wall goes on up to the sloping ceiling of the atrium
    ys = [y0, roof.hip(xi), roof.hip(xi, False), y1]
    top = [(xi, y, roof.at(xi, y) - SOF + 0.02) for y in ys]
    b.poly('plaster_cream', [(xi, y0, zt - 0.05), (xi, y1, zt - 0.05)] + list(reversed(top)), face=(inner, 0, 0))

    # ---- everything beside the door, in a frame with x along the wall (as you read it), -y towards the atrium
    ang = 90 if inner > 0 else -90
    with b.at((xi, d0 + DOOR_W, 0), ang):
        W = DOOR_W
        for x in (-W - 0.07, W - 0.012):       # the posts stand a finger proud of the wall's edge: no two faces in one plane
            b.box('wood_brown', (x, -0.05, 0), (x + 0.082, T + 0.02, DOOR_H + 0.4))
        b.box('wood_brown', (-W, 0.02, DOOR_H), (W, T - 0.06, DOOR_H + 0.4), collide=True, name='transom')
        b.box('night_sign', (-0.42, -0.01, DOOR_H + 0.07), (0.42, 0.02, DOOR_H + 0.33))
        text(b, 'night_lamp', f'DLT {name}', (0, -0.013, DOOR_H + 0.2), (1, 0, 0), (0, -1, 0), 0.15)
        # upright slats beside the door, on the side of the windows
        away = 1 if inner > 0 else -1
        for k in range(9):
            x = away * (W + 0.18 + k * 0.155)
            b.box('wood_brown', (x - 0.03, -0.09, 0.02), (x + 0.03, 0, DOOR_H + 0.55))
        b.box('stone_kota', (-W, 0, -0.02), (W, T, 0.004), skip='z')
        b.collider_box((0, T / 2, -0.15), (W, T / 2, 0.15), name='sill')
        b.quad('brick_red', (-W, -0.95, 0.006), (W, -0.95, 0.006), (W, -0.12, 0.006), (-W, -0.12, 0.006), face=(0, 0, 1))
        ym = T / 2
        if not is_open:
            for s in (-1, 1):
                leaf(b, s, ym)
            b.collider_box((0, ym, DOOR_H / 2), (W, 0.05, DOOR_H / 2), name='shutdoor')
        b.marker('dltdoor', name, (0, -0.35, 0), 0.0, open=is_open)
        b.marker('entrance', name, (0, -1.0, 0), 0.0, place=f'dlt{name}')
    if is_open:
        for s, nm in ((-1, 'a'), (1, 'b')):
            hx = s * (DOOR_W - 0.015)
            r = math.radians(ang)
            px, py = xi - math.sin(r) * T / 2 + math.cos(r) * hx, d0 + DOOR_W + math.cos(r) * T / 2 + math.sin(r) * hx
            with b.obj(f'DOOR_{name}_{nm}', (px, py, 0.012), ang + (0 if s < 0 else 180), open=95.0):
                b.box('wood_brown', (0, -0.024, 0), (DOOR_W - 0.02, 0.024, DOOR_H - 0.02))
                for y in (-0.028, 0.028):
                    b.box('plaster_white', (DOOR_W - 0.15, min(0, y), 0.75), (DOOR_W - 0.07, max(0, y), 1.55))

    # ---- the big room board on the front wall, next to the atrium corner: read from the Spine
    xc = xi - inner * 5.0
    zc = 2.95 if c['eave'] < 4 else 3.2
    zc = min(zc, zt - 0.3)
    b.box('night_sign', (xc - 0.85, y0 - 0.05, zc - 0.24), (xc + 0.85, y0, zc + 0.24))
    text(b, 'night_lamp', f'DLT {name}', (xc, y0 - 0.053, zc), (1, 0, 0), (0, -1, 0), 0.28)

    # ---- posts with a white V under the front eave, on battered brick feet
    n = 3
    for k in range(n):
        x = xi - inner * (0.7 + k * (w - 1.2) / (n - 1))
        vpost(b, x, y0 - 0.38, c, roof, along_x=True)
    xo = x0 if inner > 0 else x1
    for y in (y0 + 1.0, (y0 + y1) / 2, y1 - 1.0):
        vpost(b, xo - inner * 1.75, y, c, roof, along_x=False)


def leaf(b, s, ym):
    """A shut leaf of a hall nobody may enter: part of the wall model."""
    a, d = (-DOOR_W + 0.01, -0.006) if s < 0 else (0.006, DOOR_W - 0.01)
    b.box('wood_brown', (a, ym - 0.024, 0.01), (d, ym + 0.024, DOOR_H))
    x = -0.12 if s < 0 else 0.12
    b.box('plaster_white', (x - 0.04, ym - 0.03, 0.75), (x + 0.04, ym - 0.02, 1.55))


def vpost(b, x, y, c, roof, along_x):
    zg = -3.2
    zs = roof.z - SOF
    foot = 0.95 if c['spine'] > 0 else 0.55
    r0, r1 = 0.30, 0.22
    A = [(x - r0, y - r0), (x + r0, y - r0), (x + r0, y + r0), (x - r0, y + r0)]
    B = [(x - r1, y - r1), (x + r1, y - r1), (x + r1, y + r1), (x - r1, y + r1)]
    zb = c['spine'] - 0.4 if c['spine'] < 0 else -0.6
    for i in range(4):
        j = (i + 1) % 4
        d = (A[i][0] + A[j][0] - 2 * x, A[i][1] + A[j][1] - 2 * y, 0)
        b.quad('brick_red', (*A[i], zg), (*A[j], zg), (*A[j], zb), (*A[i], zb), face=d)
        b.quad('brick_red', (*A[i], zb), (*A[j], zb), (*B[j], foot), (*B[i], foot), face=d)
    b.quad('stone_kota', *[(*p, foot) for p in B], face=(0, 0, 1))
    zp = zs - 1.45
    b.box('wood_brown', (x - 0.15, y - 0.15, foot), (x + 0.15, y + 0.15, zp))
    for s in (-1, 1):
        q = (x + s * 0.85, y, zs) if along_x else (x, y + s * 0.85, zs)
        b.tube('plaster_white', (x, y, zp - 0.05), q, 0.075, 5)
    b.collider_box((x, y, (zg + foot) / 2), (r0 - 0.02, r0 - 0.02, (foot - zg) / 2), name='pier')
    b.collider_box((x, y, (foot + zs) / 2), (0.16, 0.16, (zs - foot) / 2), name='post')


# ------------------------------------------------------------------------------------------- the atrium
def atrium(b, c, roof):
    g0, g1 = c['blocks'][0][2], c['blocks'][1][1]
    ya = max(c['blocks'][0][3], c['blocks'][1][3])
    zs, zb, px = c['spine'], c['zb'], c['planter']
    back = min(c['blocks'][0][4], c['blocks'][1][4])
    y_in = 3.45
    if zs < 0:                           # up from the Spine
        n = max(2, round(-zs / 0.15))
        run = 0.30
        y1 = y_in + 0.1 + n * run
        for i in range(n):
            y = y_in + 0.1 + i * run
            z = zs + (i + 1) * (-zs / n)
            b.box('stone_kota', (g0 + 0.01, y, -3.0), (g1 - 0.01, y1 + 0.02, z), skip='zYxX' if i else 'zYxX')
            b.quad('brick_red', (g0 + 0.02, y - 0.003, z - 0.035), (g1 - 0.02, y - 0.003, z - 0.035), (g1 - 0.02, y - 0.003, z - 0.005), (g0 + 0.02, y - 0.003, z - 0.005), face=(0, -1, 0))
        # cheeks: brick walls close the flight where it stands in front of the blocks
        for g, s, blk in ((g0, 1, c['blocks'][0]), (g1, -1, c['blocks'][1])):
            b.box('brick_red', (g - s * 0.02, y_in + 0.45, -3.0), (g - s * 0.30, blk[3] + 0.02, 0.22), collide=True, name='cheek')
            b.box('stone_kota', (g + s * 0.02, y_in + 0.41, 0.22), (g - s * 0.34, blk[3] + 0.02, 0.28), collide=True, name='cheek')
        b.collider_ramp((0, y_in + 0.1, zs), (0, y1, 0), g1 - g0, 0.3, name='steps')
        # handrails: one in the middle, on the wider flight two
        for x in ((0,) if g1 - g0 < 7 else (-1.6, 1.6)):
            for y, z in ((y_in + 0.3, zs + 0.1), (y1 + 0.1, 0.0)):
                b.tube('wood_brown', (x, y, z), (x, y, z + 0.92), 0.025, 6)
            b.tube('wood_brown', (x, y_in + 0.3, zs + 1.02), (x, y1 + 0.1, 0.92), 0.03, 6)
            b.collider_ramp((x, y_in + 0.3, zs + 1.0), (x, y1 + 0.1, 0.92), 0.06, 0.9, name='handrail')
    else:                                # a short ramp down
        y1 = 5.2
        b.quad('stone_kota', (g0, y_in, zs + 0.004), (g1, y_in, zs + 0.004), (g1, y1, 0.004), (g0, y1, 0.004), face=(0, 0, 1))
        b.collider_ramp((0, y_in - 0.2, zs + 0.015), (0, y1, 0), g1 - g0, 0.3, name='ramp')
        for g, s, blk in ((g0, 1, c['blocks'][0]), (g1, -1, c['blocks'][1])):
            b.box('brick_red', (g - s * 0.02, y_in + 0.45, -3.0), (g - s * 0.30, blk[3] + 0.02, 0.42), collide=True, name='cheek')
            b.box('stone_kota', (g + s * 0.02, y_in + 0.41, 0.42), (g - s * 0.34, blk[3] + 0.02, 0.48), collide=True, name='cheek')
            b.box('stone_kota', (g0, y_in, -3), (g1, y1, -0.05), skip='zZY')
    # floor up to the planter, two ramps beside it, a landing behind it
    b.box('stone_kota', (g0, y1, -3.0), (g1, P0, 0.0), collide=True, skip='zxXY', name='floor')
    for a, d in ((g0, -px), (px, g1)):
        b.quad('stone_kota', (a, P0, 0), (d, P0, 0), (d, P1, zb), (a, P1, zb), face=(0, 0, 1))
        if zb > 0.01:
            b.collider_ramp(((a + d) / 2, P0, 0), ((a + d) / 2, P1, zb), d - a, 0.4, name='ramp')
        else:
            b.collider_box(((a + d) / 2, (P0 + P1) / 2, -0.2), ((d - a) / 2, (P1 - P0) / 2, 0.2), name='floor')
    yl = back + 0.4
    b.box('stone_kota', (g0, P1, -3.0), (g1, yl, zb), collide=True, skip='zxXy', name='landing')
    # down to the ground at the back
    drop = zb - c['ground']
    if drop > 0.1:
        n = max(1, math.ceil(drop / 0.16))
        for i in range(n):
            b.box('stone_kota', (g0 + 0.3, yl + i * 0.3, -3.0), (g1 - 0.3, yl + (i + 1) * 0.3, zb - (i + 1) * drop / (n + 0.0) + drop / n * 0.0), skip='zy')
        b.collider_ramp((0, yl + n * 0.3, c['ground'] + 0.0), (0, yl, zb), g1 - g0 - 0.6, 0.3, name='backsteps')
        if drop > 0.8:
            for x, s in ((g0 + 0.3, 1), (g1 - 0.3, -1)):
                b.box('brick_red', (x - 0.22 * (s > 0), yl, -3.0), (x + 0.22 * (s < 0), yl + n * 0.3, zb + 0.35), collide=True, name='cheek')
    # red patterned tiles let into the floor (as in the photo), a hair above it
    b.quad('brick_red', (-px, y1 + 1.0, 0.006), (px, y1 + 1.0, 0.006), (px, y1 + 3.6, 0.006), (-px, y1 + 3.6, 0.006), face=(0, 0, 1))
    # the planter under the open sky
    zt = max(zb, 0) + 0.45
    b.box('brick_red', (-px, P0, -1.0), (px, P1, zt), skip='zZ')
    b.box('stone_kota', (-px - 0.03, P0 - 0.03, zt), (px + 0.03, P0 + 0.25, zt + 0.05)); b.box('stone_kota', (-px - 0.03, P1 - 0.25, zt), (px + 0.03, P1 + 0.03, zt + 0.05))
    b.box('stone_kota', (-px - 0.03, P0 + 0.25, zt), (-px + 0.22, P1 - 0.25, zt + 0.05)); b.box('stone_kota', (px - 0.22, P0 + 0.25, zt), (px + 0.03, P1 - 0.25, zt + 0.05))
    b.collider_box((0, (P0 + P1) / 2, (zt - 1) / 2), (px, (P1 - P0) / 2, (zt + 1.1) / 2), name='planter')
    # the bamboo is as good as a wall: nobody pushes through it
    b.collider_box((0, (P0 + P1) / 2, zt + 0.9), (px - 0.5, (P1 - P0) / 2 - 0.6, 0.95), name='bamboo')
    rnd = random.Random(7)
    with b.obj('DET_green'):
        b.quad('leaf_green', (-px, P0, zt - 0.06), (px, P0, zt - 0.06), (px, P1, zt - 0.06), (-px, P1, zt - 0.06), face=(0, 0, 1))
        for _ in range(260):
            x, y = rnd.uniform(-px + 0.4, px - 0.4), rnd.uniform(P0 + 0.5, P1 - 0.5)
            tall = rnd.random() < 0.55
            L = rnd.uniform(1.5, 2.7) if tall else rnd.uniform(0.6, 1.0)
            a = rnd.uniform(0, 2 * math.pi)
            lean = rnd.uniform(0.15, 0.45) * L
            u, v = math.cos(a), math.sin(a)
            ww = 0.05 if tall else 0.09
            mx, my = x + u * lean * 0.35, y + v * lean * 0.35
            tip = (x + u * lean, y + v * lean, zt + L * 0.92)
            b.quad('leaf_green', (x - v * ww * .4, y + u * ww * .4, zt - .05), (x + v * ww * .4, y - u * ww * .4, zt - .05), (mx + v * ww, my - u * ww, zt + L * .62), (mx - v * ww, my + u * ww, zt + L * .62))
            b.tri('leaf_green', (mx - v * ww, my + u * ww, zt + L * .62), (mx + v * ww, my - u * ww, zt + L * .62), tip)
            for k in range(3 if tall else 0):      # bamboo leaves
                q = 0.45 + 0.16 * k
                aa = a + rnd.uniform(-2.2, 2.2)
                o = (x + u * lean * q * q, y + v * lean * q * q, zt + L * q)
                e = (o[0] + math.cos(aa) * 0.42, o[1] + math.sin(aa) * 0.42, o[2] + rnd.uniform(-0.12, 0.16))
                b.tri('leaf_green', (o[0] - math.sin(aa) * .05, o[1] + math.cos(aa) * .05, o[2]), (o[0] + math.sin(aa) * .05, o[1] - math.cos(aa) * .05, o[2]), e)
        # handrails along the ramps
        for g, s in ((g0, 1), (g1, -1)):
            x = g + s * 0.08
            b.tube('wood_brown', (x, P0, 0.9), (x, P1, zb + 0.9), 0.028, 6)
            for k in range(5):
                f = k / 4
                y = P0 + (P1 - P0) * f
                b.tube('wood_brown', (x, y, zb * f + 0.82), (g, y, zb * f + 0.82), 0.012, 4)
    # benches along the walls (the crowd sits here too) and a notice
    for x, look in ((g0 + 0.32, 0), (g1 - 0.32, 180)):
        b.box('stone_kota', (x - 0.24, 26.0, zb + 0.38), (x + 0.24, 28.2, zb + 0.46))
        b.box('brick_red', (x - 0.2, 26.1, zb), (x + 0.2, 28.1, zb + 0.38), skip='zZ')
        b.collider_box((x, 27.1, zb + 0.23), (0.24, 1.1, 0.23), name='bench')
        for k in (26.6, 27.6):
            b.seat(f'atrium{"l" if look == 0 else "r"}{int(k)}', (x, k, zb + 0.46), look=look)
    # lamps: small wall washers either side of the way in, and two real lights
    for g, s in ((g0, 1), (g1, -1)):
        for y in (ya + 0.45, 13.6, 25.2):
            b.box('night_lamp', (g, y - 0.06, 2.75), (g + s * 0.09, y + 0.06, 3.0))
    b.light('atrium0', (0, 8.6, 3.0), color='#FFE0AE', power=34.0, range=17.0)
    b.light('atrium1', (0, 26.0, zb + 3.0), color='#FFE0AE', power=26.0, range=16.0)
    b.zone('atrium', (g0, 6.0, -0.4), (g1, back, 5.0), cam=6.5, indoor=0.25)


# ------------------------------------------------------------------------------------------- inside
def hall_end(blk):
    """Inner face of the wall behind the last row."""
    return blk[3] + (17.0 if blk[5] == 'straight' else 19.0)


def interior_materials(b):
    b.mat('laminate_maple', '#E3CE9C', rough=0.45)
    b.mat('laminate_grey', '#A9ACB2', rough=0.6)
    b.mat('wood_chair', '#5E2A20', rough=0.4)
    b.mat('metal_dark', '#26272B', rough=0.5)
    b.mat('paint_red', '#B3302A', rough=0.7)
    b.mat('plaster_ceiling', '#F4F0E6')
    b.mat('emit_down', '#FFF8EA', emit=1.6)
    b.mat('board_green', '#1F5B45', rough=0.7)
    b.mat('screen_white', '#EEF1F2', rough=0.6)
    b.mat('wood_slat', '#5A3428', rough=0.55)
    b.mat('fabric_lime', '#93C24E')
    b.mat('fabric_slate', '#87968F')
    b.mat('emit_clock', '#FF2A22', emit=1.8)


def dim_materials(b):
    """The halls nobody may enter: same furniture, lights off."""
    for k, col in (('laminate_dim', '#6E6654'), ('wood_dimchair', '#33201B'), ('stone_dim', '#4A4D47'), ('plaster_dim', '#7D786B'), ('board_dim', '#1A3A2F')):
        b.mat(k, col, rough=0.9)


def chair(b, p, d, n, z, m='wood_chair', leg='metal_dark'):
    """Moulded one-piece chair on a post. p = centre of the seat, d = along the row, n = towards the board."""
    ang = math.degrees(math.atan2(n[1], n[0]))
    with b.at((p[0], p[1], z), ang):         # +x = towards the board
        b.box(m, (-0.18, -0.21, 0.42), (0.20, 0.21, 0.45), skip='x')
        b.quad(m, (-0.17, -0.21, 0.44), (-0.17, 0.21, 0.44), (-0.25, 0.20, 0.86), (-0.25, -0.20, 0.86), face=(1, 0, 0.2))
        b.quad(m, (-0.20, -0.21, 0.42), (-0.20, 0.21, 0.42), (-0.28, 0.20, 0.86), (-0.28, -0.20, 0.86), face=(-1, 0, -0.2))
        b.quad(m, (-0.25, -0.20, 0.86), (-0.25, 0.20, 0.86), (-0.28, 0.20, 0.86), (-0.28, -0.20, 0.86), face=(0, 0, 1))
        for s in (-1, 1):
            b.quad(m, (-0.17, s * 0.21, 0.44), (-0.20, s * 0.21, 0.42), (-0.28, s * 0.20, 0.86), (-0.25, s * 0.20, 0.86), face=(0, s, 0))
        if leg:
            b.box(leg, (-0.04, -0.03, 0), (0.02, 0.03, 0.42), skip='zZ')


def row(b, f, s, z, seats, start, step, lite, gap=1.05):
    """One row: a long maple desk on black legs with a grey front panel, chairs behind it, red numbers."""
    top, front, leg, ch = ('laminate_dim', 'laminate_dim', None, 'wood_dimchair') if lite else ('laminate_maple', 'laminate_grey', 'metal_dark', 'wood_chair')
    ribbon(b, top, f, s, s + 0.40, z + 0.69, z + 0.75, faces='ftbu')
    ribbon(b, front, f, s + 0.05, s + 0.07, z + 0.30, z + 0.69, faces='fb')
    P, Q = f(s + 0.09), f(s + 0.36)
    U = along(P)
    if not lite:
        for k in range(len(P) - 1):
            L = U[k + 1] - U[k]
            n = max(1, round(L / 1.9))
            for i in range(n + 1):
                if k and i == 0:
                    continue
                t = min(max(i / n, 0.05 / L), 1 - 0.05 / L)
                p = [P[k][q] + (P[k + 1][q] - P[k][q]) * t for q in (0, 1)]
                e = [Q[k][q] + (Q[k + 1][q] - Q[k][q]) * t for q in (0, 1)]
                m = ((p[0] + e[0]) / 2, (p[1] + e[1]) / 2)
                an = math.degrees(math.atan2(e[1] - p[1], e[0] - p[0]))
                with b.at((m[0], m[1], z), an):
                    b.box(leg, (-0.17, -0.02, 0), (0.17, 0.02, 0.04), skip='z')
                    b.box(leg, (-0.13, -0.02, 0.04), (-0.08, 0.02, 0.69), skip='zZ')
                    b.box(leg, (0.10, -0.02, 0.04), (0.14, 0.02, 0.69), skip='zZ')
    # solid: the desk, and the chairs as one low block, so nobody walks through them or gets wedged behind a desk
    if not lite:
        ribbon_col(b, f, s, s + 0.40, z, z + 0.75, 'desk')
        ribbon_col(b, f, s + 0.40, s + 1.0, z, z + 0.74, 'chairs')     # too high to step on
    F = f(s + 0.76)
    k = along(F)[-1] / along(f(s))[-1]
    for i, u in enumerate(seats):
        p, d, n = at_len(F, u * k)
        chair(b, p, d, n, z, ch, leg)
        if not lite:
            q, d2, n2 = at_len(f(s), u)
            text(b, 'paint_red', str(start + step * i), (q[0] + n2[0] * 0.003, q[1] + n2[1] * 0.003, z + 0.72), (d2[0], d2[1], 0), n2, 0.045, 0.18)


def spread(L, spacing, margin=0.30):
    n = max(1, int((L - 2 * margin) / spacing) + 1)
    a = (L - (n - 1) * spacing) / 2
    return [a + i * spacing for i in range(n)]


def downlights(b, pts, z, r=0.085):
    for x, y in pts:
        b.poly('emit_down', [(x + r * math.cos(math.pi * k / 4), y + r * math.sin(math.pi * k / 4), z - 0.006) for k in range(8)], face=(0, 0, -1))


def speaker(b, p, look):
    with b.at(p, facing(look)):
        b.box('metal_dark', (-0.13, -0.24, -0.2), (0.13, -0.04, 0.2))
        b.box('metal_dark', (-0.03, -0.04, -0.03), (0.03, 0.02, 0.03))


def clock(b, p, look, digits):
    r = math.radians(look)
    with b.at(p, facing(look)):
        b.box('metal_dark', (-0.3, -0.06, -0.12), (0.3, 0.02, 0.12))
        text(b, 'emit_clock', digits, (0, -0.063, 0), (1, 0, 0), (0, -1, 0), 0.13)


def boards(b, y, z, x0, x1, zc0=0.85, zc1=2.15):
    """Green board | white board | green board in one wood frame with a light strip over it, facing +Y."""
    f = 0.09
    w = (x1 - x0)
    a, d = x0 + w * 0.30, x0 + w * 0.62
    for m, p, q in (('board_green', x0, a), ('screen_white', a, d), ('board_green', d, x1)):
        b.quad(m, (p, y + 0.03, z + zc0), (q, y + 0.03, z + zc0), (q, y + 0.03, z + zc1), (p, y + 0.03, z + zc1), face=(0, 1, 0))
    b.box('wood_slat', (x0 - f, y, z + zc0 - f), (x1 + f, y + 0.07, z + zc0)); b.box('wood_slat', (x0 - f, y, z + zc1), (x1 + f, y + 0.07, z + zc1 + f))
    b.box('wood_slat', (x0 - f, y, z + zc0), (x0, y + 0.07, z + zc1)); b.box('wood_slat', (x1, y, z + zc0), (x1 + f, y + 0.07, z + zc1))
    b.box('emit_down', (x0 + 0.1, y + 0.04, z + zc1 - 0.05), (x1 - 0.1, y + 0.08, z + zc1 - 0.01), skip='y')
    # half-wiped writing: strokes of the chalk's own pale green come from the screen material
    rnd = random.Random(int(x1 * 10))
    for k in range(5):
        zz = z + zc1 - 0.28 - 0.17 * k
        x = x1 - 0.35                      # the reader's left is +X
        while x > d + 0.6:
            L = rnd.uniform(0.12, 0.42)
            pts = [(-x + L * i / 6, 0.035 * math.sin(i * 2.1 + k + x * 3)) for i in range(7)]
            stroke(b, 'screen_white', pts, 0.011, (0, y + 0.034, zz), (-1, 0, 0), (0, 0, 1), (0, 1, 0))
            x -= L + rnd.uniform(0.08, 0.2)
            if rnd.random() < 0.2:
                break


def teacher(b, x, y, z, flip=1):
    """Maple table on a steel frame, a mesh chair, the papers and lanyards of the last event."""
    w, d = 1.7, 0.75
    b.box('laminate_maple', (x - w / 2, y - d / 2, z + 0.71), (x + w / 2, y + d / 2, z + 0.76))
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('metal_dark', (x + sx * (w / 2 - 0.05) - 0.025, y + sy * (d / 2 - 0.05) - 0.025, z), (x + sx * (w / 2 - 0.05) + 0.025, y + sy * (d / 2 - 0.05) + 0.025, z + 0.71), skip='zZ')
    b.box('laminate_maple', (x + flip * 0.3, y - 0.3, z + 0.12), (x + flip * 0.72, y + 0.28, z + 0.70))
    b.obox('screen_white', (x - flip * 0.35, y + 0.05, z + 0.768), (0.21, 0.3, 0.014), rot_z=14)
    b.obox('metal_dark', (x + flip * 0.05, y, z + 0.78), (0.32, 0.22, 0.03), rot_z=-6)
    b.collider_box((x, y, z + 0.38), (w / 2, d / 2, 0.38), name='table')
    cy = y - 0.85
    b.box('metal_dark', (x - 0.23, cy - 0.23, z + 0.44), (x + 0.23, cy + 0.22, z + 0.51)); b.box('metal_dark', (x - 0.21, cy - 0.27, z + 0.58), (x + 0.21, cy - 0.23, z + 1.08))
    b.cyl('metal_dark', (x, cy), 0.03, z + 0.05, z + 0.44, 6, cap=False)
    for k in range(5):
        a = 2 * math.pi * k / 5
        b.tube('metal_dark', (x, cy, z + 0.09), (x + 0.28 * math.cos(a), cy + 0.28 * math.sin(a), z + 0.05), 0.018, 4)
    b.collider_cyl((x, cy, z + 0.5), 0.26, 0.5, name='chair')


def bottle(b, p, z):
    b.cyl('screen_white', p, 0.032, z, z + 0.17, 6, r_top=0.03)
    b.cyl('laminate_grey', p, 0.034, z + 0.05, z + 0.12, 6, cap=False)


class Hall:
    """Frame and markers of one hall: x across (0 = middle of the room), y away from the Spine."""

    def __init__(self, b, blk):
        self.b, self.blk = b, blk
        self.name, x0, x1, self.y0, self.y1, self.kind, self.open = blk
        self.inner = 1 if x1 < 0 else -1
        self.xm, self.hw = (x0 + x1) / 2, (x1 - x0) / 2 - T
        self.ys, self.ye = self.y0 + T, hall_end(blk)

    def backwall(self, zt, m):
        b, hw = self.b, self.hw
        b.box(m, (-hw, self.ye, -0.3), (hw, self.ye + 0.2, zt), collide=True, skip='xXzZ', name='backwall')

    def zones(self, top):
        b = self.b
        b.zone(f'hall{self.name}', (-self.hw, self.ys, -0.3), (self.hw, self.ye, top), cam=4.2, label=f'DLT-{self.name}', place=f'dlt{self.name}', indoor=0.8)


def seat_marks(b, H, banks, rows, z_of, s_of, pitch_y, want, people):
    """Where the player may sit (chairs at an aisle) and where people sit (anywhere else)."""
    used = set()
    for j, (r, k, end) in enumerate(want):
        f, seats = banks(r)[k]
        s = s_of(r)
        F = f(s + 0.74)
        kk = along(F)[-1] / along(f(s))[-1]
        i = 0 if end < 0 else len(seats) - 1
        u = seats[i]
        p, d, n = at_len(F, u * kk)
        E = F[0] if end < 0 else F[-1]
        out = math.hypot(E[0] - p[0], E[1] - p[1]) + 0.42
        used.add((r, k, i))
        b.marker('dltseat', f'{H.name}_{j}', (p[0], p[1], z_of(r) + 0.45), facing(math.degrees(math.atan2(n[1], n[0]))), hall=H.name, dx=d[0] * end, dy=d[1] * end, out=out)
        b.marker('dltout', f'{H.name}_{j}', (p[0] + d[0] * end * out, p[1] + d[1] * end * out, z_of(r)), 0.0, hall=H.name)
    rnd = random.Random(int(H.name) * 13)
    spots = []
    for r in range(rows):
        for k, (f, seats) in enumerate(banks(r)):
            for i in range(len(seats)):
                if (r, k, i) not in used:
                    spots.append((r, k, i))
    rnd.shuffle(spots)
    got = []
    for sp in spots:
        if len(got) >= people:
            break
        if any(g[0] == sp[0] and g[1] == sp[1] and abs(g[2] - sp[2]) < 2 and rnd.random() < 0.6 for g in got):
            continue
        got.append(sp)
    for j, (r, k, i) in enumerate(got):
        f, seats = banks(r)[k]
        s = s_of(r)
        F = f(s + 0.74)
        p, d, n = at_len(F, seats[i] * along(F)[-1] / along(f(s))[-1])
        b.marker('dltperson', f'{H.name}_{j}', (p[0], p[1], z_of(r) + 0.45), facing(math.degrees(math.atan2(n[1], n[0]))), hall=H.name, n=j)


def curved(b, blk):
    """The tiered hall of the video at 24:24: curved rows, green panels at the back, three black bands in the ceiling."""
    H = Hall(b, blk)
    lite = not H.open
    hw, ys, ye = H.hw, H.ys, H.ye
    R0, PIT, RISE, ROWS = 21.0, 1.08, 0.16, 9
    y1 = ys + 6.9                                    # front of the first desk on the centre line
    yc = y1 - R0
    floor, wall = ('stone_dim', 'plaster_dim') if lite else ('stone_kota', 'plaster_ceiling')
    arc = lambda x, s: (x, yc + math.sqrt((R0 + s) ** 2 - x * x))
    xa = lambda s: min(hw * 0.52 + s * 0.05, hw - 3.4)       # middle of the aisle
    AW = 0.62

    def poly(xs):
        return lambda s: [arc(x(s), s) for x in xs]
    lerp = lambda p, q, k: (lambda s: p(s) + (q(s) - p(s)) * k)
    L, Rr = (lambda s: -xa(s) + AW), (lambda s: xa(s) - AW)
    centre = poly([lerp(L, Rr, k / 6) for k in range(7)])
    e = hw - 0.12
    left = poly([lerp(lambda s: -e, lambda s: -xa(s) - AW, k / 2) for k in range(3)])
    right = poly([lerp(lambda s: xa(s) + AW, lambda s: e, k / 2) for k in range(3)])
    whole = poly([(lambda s, k=k: -hw + 2 * hw * k / 10) for k in range(11)])
    z_of = lambda r: r * RISE

    with b.at((H.xm, 0, 0)):
        # floor and tiers
        b.quad(floor, (-hw, ys, 0), (hw, ys, 0), (hw, ye, 0), (-hw, ye, 0), face=(0, 0, 1))
        b.collider_box((0, (ys + ye) / 2, -0.25), (hw, (ye - ys) / 2, 0.25), name='hallfloor')
        for r in range(1, ROWS):
            last = r == ROWS - 1
            s0 = r * PIT - 0.12
            s1 = s0 + PIT
            ribbon(b, floor, whole, s0, s1, z_of(r - 1), z_of(r), faces='ft', ends=False)
            if not lite:
                ribbon_col(b, whole, s0, s1 + 0.3, -0.3, z_of(r), 'tier')
                ribbon(b, 'metal_dark', whole, s0 - 0.004, s0 + 0.03, z_of(r) - 0.02, z_of(r) + 0.003, faces='ft', ends=False)
        # flat from the last row to the back wall
        P = whole((ROWS - 1) * PIT - 0.12 + PIT)
        zt = z_of(ROWS - 1)
        for p, q in zip(P, P[1:]):
            b.quad(floor, (*p, zt), (*q, zt), (q[0], ye, zt), (p[0], ye, zt), face=(0, 0, 1))
        yb = min(p[1] for p in P)
        b.collider_box((0, (yb + ye) / 2 + 0.2, zt / 2 - 0.15), (hw, (ye - yb) / 2 + 0.2, zt / 2 + 0.15), name='tier')

        banks = lambda r: [(f, spread(along(f(r * PIT))[-1], 0.68)) for f in (left, centre, right)]
        n = 1
        for r in range(ROWS):
            rows = banks(r)
            tot = sum(len(q) for _, q in rows)
            flip = r % 2 == 1
            cur = n + tot - 1 if flip else n
            for f, seats in rows:
                row(b, f, r * PIT, z_of(r), seats, cur, -1 if flip else 1, lite)
                cur += -len(seats) if flip else len(seats)
            n += tot
        print(f'[dlt] DLT-{H.name}: {n - 1} seats')

        # back wall with the chequer of green and grey panels
        ztop = 4.42
        H.backwall(ztop, wall)
        if not lite:
            m = round(2 * hw / 0.62)
            wd = 2 * hw / m
            for i in range(m):
                for k in range(3):
                    lime = (i * 5 + k * 3 + (i // 3)) % 7 < 5
                    z0 = zt + 0.95 + k * 0.56
                    if z0 + 0.53 > 4.05:
                        continue
                    b.box('fabric_lime' if lime else 'fabric_slate', (-hw + i * wd + 0.015, ye - 0.05, z0), (-hw + (i + 1) * wd - 0.015, ye, z0 + 0.53), skip='zxXY')

        # stage of narrow boards, clipped corners; the board wall; slatted wings beside it
        sw = min(5.4, hw - 3.6)
        ym = ys + 3.0
        dz = 0.16
        D = [(-sw, ys), (-sw, ym - 1.2), (-sw + 1.2, ym), (sw - 1.2, ym), (sw, ym - 1.2), (sw, ys)]
        wood = 'laminate_dim' if lite else 'wood_slat'
        b.poly(wood, [(*p, dz) for p in D], face=(0, 0, 1))
        for p, q in zip(D, D[1:]):
            b.quad(floor, (*p, 0), (*q, 0), (*q, dz), (*p, dz), face=(-(q[1] - p[1]) * 1.0, q[0] - p[0], 0))
        b.collider_box((0, (ys + ym - 1.2) / 2, dz / 2), (sw, (ym - 1.2 - ys) / 2, dz / 2), name='stage')
        b.collider_box((0, ym - 0.6, dz / 2), (sw - 0.8, 0.6, dz / 2), name='stage')
        if lite:
            b.quad('board_dim', (-3.4, ys + 0.03, dz + 0.85), (3.4, ys + 0.03, dz + 0.85), (3.4, ys + 0.03, dz + 2.2), (-3.4, ys + 0.03, dz + 2.2), face=(0, 1, 0))
        else:
            bx = sw - 1.25
            boards(b, ys + 0.02, dz, -bx, bx)
            for s in (-1, 1):
                for k in range(8):
                    x = s * (bx + 0.24 + k * 0.125)
                    y = ys + 0.03 + 0.07 * k
                    b.box('wood_slat', (x - 0.04, ys, dz), (x + 0.04, y + 0.05, 3.55), skip='zZy')
                b.collider_box((s * (bx + 0.7), ys + 0.25, 1.8), (0.55, 0.3, 1.75), name='slats')
            teacher(b, -0.9, ys + 1.75, dz)
            # podium with a slanted top and a gooseneck
            px = sw - 1.75
            b.box('wood_slat', (px - 0.36, ys + 1.5, dz), (px + 0.36, ys + 2.05, dz + 0.95), collide=True, name='podium')
            b.quad('wood_slat', (px - 0.42, ys + 1.42, dz + 1.05), (px + 0.42, ys + 1.42, dz + 1.05), (px + 0.42, ys + 2.12, dz + 1.28), (px - 0.42, ys + 2.12, dz + 1.28), face=(0, 0, 1))
            b.quad('wood_slat', (px - 0.42, ys + 2.12, dz + 0.95), (px + 0.42, ys + 2.12, dz + 0.95), (px + 0.42, ys + 2.12, dz + 1.28), (px - 0.42, ys + 2.12, dz + 1.28), face=(0, 1, 0))
            for s in (-1, 1):
                b.poly('wood_slat', [(px + s * .42, ys + 1.42, dz + .95), (px + s * .42, ys + 2.12, dz + .95), (px + s * .42, ys + 2.12, dz + 1.28), (px + s * .42, ys + 1.42, dz + 1.05)], face=(s, 0, 0))
            b.tube('metal_dark', (px + 0.2, ys + 2.0, dz + 1.25), (px + 0.16, ys + 1.75, dz + 1.62), 0.01, 5)

        # ceiling: four levels that step up behind black curved bands
        lev = [(None, 3.48), (-1.4, 3.69), (2.4, 3.90), (6.2, 4.11)]   # all below the top of the walls (4.16)
        N = 14
        xs = [-hw + 2 * hw * i / N for i in range(N + 1)]
        yy = lambda x, s: yc + math.sqrt((R0 + s) ** 2 - x * x) if s is not None else ys
        for i, (s, z) in enumerate(lev):
            nx = lev[i + 1][0] if i + 1 < len(lev) else None
            for a, d in zip(xs, xs[1:]):
                p, q = max(ys, yy(a, s)), max(ys, yy(d, s))
                e0, e1 = (max(ys, yy(a, nx)), max(ys, yy(d, nx))) if nx is not None else (ye, ye)
                b.quad(wall, (a, p, z), (d, q, z), (d, e1, z), (a, e0, z), face=(0, 0, -1))
                if s is not None:
                    zl = lev[i - 1][1]
                    b.quad('board_dim' if lite else 'metal_dark', (a, p, zl), (d, q, zl), (d, q, z), (a, p, z), face=(0, 1, 0))
        if not lite:
            for s, z, m in ((-3.4, 3.48, 7), (0.6, 3.69, 8), (4.4, 3.90, 8), (9.4, 4.11, 9)):
                pts = []
                for k in range(m):
                    x = -hw + 2 * hw * (k + 0.5) / m
                    y = yy(x, s)
                    if ys + 0.4 < y < ye - 0.3:
                        pts.append((x, y))
                downlights(b, pts, z)
            for s in (-1, 1):
                speaker(b, (s * hw, ys + 4.6, 2.75), 180 if s > 0 else 0)
            si = H.inner
            clock(b, (si * hw, ys + 5.5, 2.95), 180 if si > 0 else 0, '09:07')
            # projector over the front rows
            b.box('screen_white', (-0.2, y1 - 1.7, 3.1), (0.2, y1 - 1.4, 3.24)); b.tube('screen_white', (0, y1 - 1.55, 3.24), (0, y1 - 1.55, 3.7), 0.025, 6)
            for r, k, u in ((0, 1, 2), (1, 1, 9), (2, 0, 2), (3, 2, 3), (4, 1, 5), (6, 1, 11), (7, 1, 3)):
                f, seats = banks(r)[k]
                p, d, nn = at_len(f(r * PIT + 0.2), seats[min(u, len(seats) - 1)])
                bottle(b, p, z_of(r) + 0.75)
            want = [(r, k, e_) for r in range(ROWS) for k, e_ in ((0, 1), (1, -1), (1, 1), (2, -1)) if (r + k + (e_ > 0)) % 2 == 0]
            seat_marks(b, H, banks, ROWS, z_of, lambda r: r * PIT, PIT, want, 34)
            b.marker('dltprof', H.name, (1.6, ys + 1.9, dz), facing(90), hall=H.name)
            b.marker('dltboard', H.name, (0, ys, dz + 1.45), facing(90), hall=H.name)
            for j, (x, y, z) in enumerate(((0, ys + 2.5, 3.2), (-hw * .5, y1 + 3, 3.5), (hw * .5, y1 + 3, 3.5), (0, y1 + 8.5, 3.8))):
                b.light(f'hall{H.name}_{j}', (x, y, z), color='#FFF4E2', power=34.0, range=18.0)
            b.marker('sound', f'ac{H.name}', (0, y1, 3.6), kind='ac', radius=11.0)
            H.zones(4.6)


def straight(b, blk):
    """The room of the video at 24:08: long straight desks, dotted cream walls, a black cove round the raised ceiling."""
    H = Hall(b, blk)
    lite = not H.open
    hw, ys, ye = H.hw, H.ys, H.ye
    PIT, ROWS, STEP = 1.12, 9, 0.085
    y1 = ys + 4.6
    floor, wall = ('stone_dim', 'plaster_dim') if lite else ('stone_kota', 'plaster_ceiling')
    z_of = lambda r: max(0, r - 1) * STEP
    A, C = 1.15, 0.75                                # side aisles and half of the middle one
    bankL = lambda s: [(-hw + A, y1 + s), (-C, y1 + s)]
    bankR = lambda s: [(C, y1 + s), (hw - A, y1 + s)]
    whole = lambda s: [(-hw, y1 + s), (hw, y1 + s)]
    with b.at((H.xm, 0, 0)):
        b.quad(floor, (-hw, ys, 0), (hw, ys, 0), (hw, ye, 0), (-hw, ye, 0), face=(0, 0, 1))
        b.collider_box((0, (ys + ye) / 2, -0.25), (hw, (ye - ys) / 2, 0.25), name='hallfloor')
        for r in range(2, ROWS):
            s0 = r * PIT - 0.1
            s1 = s0 + PIT if r < ROWS - 1 else ye - y1
            ribbon(b, floor, whole, s0, s1, z_of(r - 1), z_of(r), faces='ft', ends=False)
            b.collider_box((0, y1 + (s0 + s1) / 2, z_of(r) / 2 - 0.15), (hw, (s1 - s0) / 2 + 0.01, z_of(r) / 2 + 0.15), name='tier')
        banks = lambda r: [(f, spread(along(f(r * PIT))[-1], 0.64)) for f in (bankL, bankR)]
        n = 1
        for r in range(ROWS):
            rows = banks(r)
            tot = sum(len(q) for _, q in rows)
            flip = r % 2 == 1
            cur = n + tot - 1 if flip else n
            for f, seats in rows:
                row(b, f, r * PIT, z_of(r), seats, cur, -1 if flip else 1, lite)
                cur += -len(seats) if flip else len(seats)
            n += tot
        print(f'[dlt] DLT-{H.name}: {n - 1} seats')
        rim, up = 2.98, 3.42
        H.backwall(up, wall)
        # ceiling: low rim, black cove, raised middle
        q = 1.7
        X, Y0, Y1 = hw - q, ys + q, ye - q
        for lo, hi in (((-hw, ys), (hw, Y0)), ((-hw, Y1), (hw, ye)), ((-hw, Y0), (-X, Y1)), ((X, Y0), (hw, Y1))):
            b.quad(wall, (lo[0], lo[1], rim), (hi[0], lo[1], rim), (hi[0], hi[1], rim), (lo[0], hi[1], rim), face=(0, 0, -1))
        b.quad(wall, (-X, Y0, up), (X, Y0, up), (X, Y1, up), (-X, Y1, up), face=(0, 0, -1))
        dark = 'board_dim' if lite else 'metal_dark'
        for a, d, nn in (((-X, Y0), (X, Y0), (0, 1, 0)), ((X, Y0), (X, Y1), (-1, 0, 0)), ((X, Y1), (-X, Y1), (0, -1, 0)), ((-X, Y1), (-X, Y0), (1, 0, 0))):
            b.quad(dark, (*a, rim + 0.1), (*d, rim + 0.1), (*d, up), (*a, up), face=nn)
            b.quad(wall, (*a, rim), (*d, rim), (*d, rim + 0.1), (*a, rim + 0.1), face=nn)
        if lite:
            b.quad('board_dim', (-3.4, ys + 0.03, 0.9), (3.4, ys + 0.03, 0.9), (3.4, ys + 0.03, 2.2), (-3.4, ys + 0.03, 2.2), face=(0, 1, 0))
            return
        pts = [(x, y) for x in (-X * .75, -X * .25, X * .25, X * .75) for y in [Y0 + (Y1 - Y0) * (k + .5) / 5 for k in range(5)]]
        downlights(b, pts, up)
        downlights(b, [(-hw + .85, ys + 1.2 + k * 2.6) for k in range(6)] + [(hw - .85, ys + 1.2 + k * 2.6) for k in range(6)], rim)
        # the little square studs that cover the back wall in rows
        for i in range(26):
            x = -hw + 0.7 + i * (2 * hw - 1.4) / 25
            for k in range(6):
                if (i + k) % 2 == 0:
                    zz = z_of(ROWS - 1) + 0.75 + k * 0.27
                    if zz < 2.85:
                        b.quad('laminate_grey', (x - .03, ye - .006, zz - .03), (x + .03, ye - .006, zz - .03), (x + .03, ye - .006, zz + .03), (x - .03, ye - .006, zz + .03), face=(0, -1, 0))
        boards(b, ys + 0.02, 0.0, -3.7, 3.7, 0.9, 2.15)
        s = H.inner
        teacher(b, -s * 1.2, ys + 2.0, 0.0, -s)
        # AV cabinet in the far corner, speakers, clock over the door side, projector, switchboard
        b.box('metal_dark', (-s * (hw - 1.3), ys + 0.1, 0), (-s * (hw - 0.5), ys + 0.65, 0.75), collide=True, name='cabinet')
        for k in (-1, 1):
            speaker(b, (k * hw, ys + 4.4, 2.35), 180 if k > 0 else 0)
        clock(b, (s * hw, ys + 5.3, 2.62), 180 if s > 0 else 0, '09:07')
        b.box('screen_white', (-0.2, y1 - 0.9, 2.62), (0.2, y1 - 0.6, 2.76)); b.tube('screen_white', (0, y1 - 0.75, 2.76), (0, y1 - 0.75, up), 0.03, 6)
        for r, k, u in ((0, 0, 8), (1, 0, 3), (1, 1, 5), (2, 1, 1), (3, 0, 6), (4, 1, 9), (5, 0, 2), (6, 1, 4)):
            f, seats = banks(r)[k]
            p, d, nn = at_len(f(r * PIT + 0.2), seats[min(u, len(seats) - 1)])
            bottle(b, p, z_of(r) + 0.75)
        want = [(r, k, e_) for r in range(ROWS) for k, e_ in ((0, -1), (0, 1), (1, -1), (1, 1)) if (r + k + (e_ > 0)) % 2 == 0]
        seat_marks(b, H, banks, ROWS, z_of, lambda r: r * PIT, PIT, want, 30)
        b.marker('dltprof', H.name, (s * 1.0, ys + 1.4, 0.0), facing(90), hall=H.name)
        b.marker('dltboard', H.name, (0, ys, 1.5), facing(90), hall=H.name)
        for j, (x, y) in enumerate(((0, ys + 2.2), (-hw * .5, y1 + 4), (hw * .5, y1 + 4), (0, y1 + 8.5))):
            b.light(f'hall{H.name}_{j}', (x, y, 2.85), color='#FFF4E2', power=30.0, range=16.0)
        b.marker('sound', f'ac{H.name}', (0, y1, 2.9), kind='ac', radius=11.0)
        H.zones(3.6)


def build(name):
    reset()
    c = PAIRS[name]
    b = Builder(name)
    materials(b)
    roof = Roof(c)
    roof.build(b, c)
    for blk in c['blocks']:
        block(b, c, roof, blk)
    atrium(b, c, roof)
    interior_materials(b)
    dim_materials(b)
    for blk in c['blocks']:
        with b.obj(f'INT_{"hall" if blk[6] else "dim"}{blk[0]}'):
            (curved if blk[5] == 'curved' else straight)(b, blk)
    b.finish()
    b.export(os.path.join(HERE, '..', 'public', 'models', f'{name}.glb'))


if __name__ == '__main__':
    want = [a for a in sys.argv[sys.argv.index('--') + 1:]] if '--' in sys.argv else list(PAIRS)
    for nm in want:
        build(nm)
