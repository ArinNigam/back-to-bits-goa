"""LT-1 (and, as an exterior copy, LT-3): the 450-seater lecture theatre.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/lt_a.py

All four big LTs are the same hexagon in OpenStreetMap: about 36 m tip to tip and 18 to 19 m deep, with
90 degree tips (LT-1 and LT-3 only look "25 x 25" because their bounding rectangle sits at 45 degrees).
Local frame: +X runs along the long axis, -Y is the FRONT (the long side facing the little courtyard
between the pair of halls), origin half way between the two tips.

This file also holds the parts both halls share (shell, roof, porch, desks, numbers, boards); blender/lt_b.py
imports them.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

HERE = os.path.dirname(os.path.abspath(__file__))
FLOOR = 0.45            # hall and porch floor above the pad
WALL_T = 0.30
PITCH = 1.05            # depth of one tier
DOOR_X, DOOR_W, DOOR_H = 7.25, 0.9, 2.1      # centre of each double door on the front wall, leaf width, height
PORCH_X, PORCH_Y = 9.4, 2.75                 # half length and depth of the covered porch
R2 = math.sqrt(2.0)


# ------------------------------------------------------------------------------------------- plan helpers
def norm(x, y):
    l = math.hypot(x, y)
    return (x / l, y / l)


def inset(poly, d):
    """Offset a convex counter-clockwise polygon inwards by d (outwards when negative)."""
    n = len(poly)
    lines = []
    for i in range(n):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % n]
        dx, dy = norm(bx - ax, by - ay)
        lines.append((ax - dy * d, ay + dx * d, dx, dy))
    out = []
    for i in range(n):
        x1, y1, dx1, dy1 = lines[i - 1]
        x2, y2, dx2, dy2 = lines[i]
        det = dx1 * dy2 - dy1 * dx2
        t = ((x2 - x1) * dy2 - (y2 - y1) * dx2) / det
        out.append((x1 + dx1 * t, y1 + dy1 * t))
    return out


def along(pts):
    """Cumulative length of a polyline."""
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    return acc


def ribbon(b, m, f, s0, s1, z0, z1, faces='ftb', ends=True, top=None):
    """A long box that follows a polyline. f(s) gives the polyline at depth s (a list of (x, y), always the
    same number of points, left to right as seen from the dais); the box runs from depth s0 to s1 and
    from z0 to z1. faces: f front (towards the dais), b back, t top, u underside."""
    P, Q = f(s0), f(s1)
    U = along(P)
    for k in range(len(P) - 1):
        p0, p1, q0, q1 = P[k], P[k + 1], Q[k], Q[k + 1]
        dx, dy = norm(p1[0] - p0[0], p1[1] - p0[1])
        toward = (dy, -dx, 0)                 # points at the dais (s grows away from it)
        if 'f' in faces:
            b.quad(m, (*p0, z0), (*p1, z0), (*p1, z1), (*p0, z1), uv=[(U[k], z0), (U[k + 1], z0), (U[k + 1], z1), (U[k], z1)], face=toward)
        if 'b' in faces:
            b.quad(m, (*q0, z0), (*q1, z0), (*q1, z1), (*q0, z1), uv=[(U[k], z0), (U[k + 1], z0), (U[k + 1], z1), (U[k], z1)], face=(-toward[0], -toward[1], 0))
        tuv = [(U[k], s0), (U[k + 1], s0), (U[k + 1], s1), (U[k], s1)]
        if 't' in faces:
            b.quad(top or m, (*p0, z1), (*p1, z1), (*q1, z1), (*q0, z1), uv=tuv, face=(0, 0, 1))
        if 'u' in faces:
            b.quad(m, (*p0, z0), (*p1, z0), (*q1, z0), (*q0, z0), uv=tuv, face=(0, 0, -1))
    if ends:
        for p, q, other in ((P[0], Q[0], P[1]), (P[-1], Q[-1], P[-2])):
            b.quad(m, (*p, z0), (*q, z0), (*q, z1), (*p, z1), uv=[(0, z0), (s1 - s0, z0), (s1 - s0, z1), (0, z1)],
                   face=(p[0] - other[0], p[1] - other[1], 0))


def ribbon_col(b, f, s0, s1, z0, z1, name):
    """Colliders for a ribbon: one turned box per straight piece (as long as its longer side, which only
    ever reaches further into the same tier because the rows wrap around the dais)."""
    P, Q = f(s0), f(s1)
    for k in range(len(P) - 1):
        dx, dy = norm(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1])
        proj = lambda p: p[0] * dx + p[1] * dy
        t0 = min(proj(P[k]), proj(Q[k])); t1 = max(proj(P[k + 1]), proj(Q[k + 1]))
        depth = -(P[k][0] * dy) + P[k][1] * dx
        d1 = -(Q[k][0] * dy) + Q[k][1] * dx
        tm, dm = (t0 + t1) / 2, (depth + d1) / 2
        centre = (tm * dx - dm * dy, tm * dy + dm * dx, (z0 + z1) / 2)
        b.collider_box(centre, ((t1 - t0) / 2, abs(d1 - depth) / 2, (z1 - z0) / 2), rot_z=math.degrees(math.atan2(dy, dx)), name=name)


# ------------------------------------------------------------------------------------------- painted strokes
GLYPH = {
    '0': [[(.15, 0), (.45, 0), (.6, .2), (.6, .8), (.45, 1), (.15, 1), (0, .8), (0, .2), (.15, 0)]],
    '1': [[(.08, .78), (.32, 1), (.32, 0)]],
    '2': [[(0, .8), (.15, 1), (.45, 1), (.6, .8), (.58, .58), (0, 0), (.62, 0)]],
    '3': [[(0, 1), (.58, 1), (.28, .6), (.6, .42), (.6, .18), (.44, 0), (.12, 0), (0, .14)]],
    '4': [[(.45, 0), (.45, 1), (0, .3), (.64, .3)]],
    '5': [[(.56, 1), (.08, 1), (.03, .55), (.42, .6), (.6, .42), (.6, .18), (.45, 0), (.12, 0), (0, .12)]],
    '6': [[(.52, 1), (.2, .85), (0, .5), (0, .2), (.15, 0), (.45, 0), (.6, .2), (.6, .38), (.45, .55), (.15, .55), (0, .4)]],
    '7': [[(0, 1), (.6, 1), (.2, 0)]],
    '8': [[(.3, .54), (.06, .7), (.06, .86), (.2, 1), (.4, 1), (.54, .86), (.54, .7), (.3, .54), (0, .34), (0, .15), (.15, 0), (.45, 0), (.6, .15), (.6, .34), (.3, .54)]],
    '9': [[(.08, 0), (.4, .15), (.6, .5), (.6, .8), (.45, 1), (.15, 1), (0, .8), (0, .62), (.15, .45), (.45, .45), (.6, .6)]],
}


def stroke(b, m, pts, w, o, u, v, n, lift=0.0):
    """Flat painted line. pts are 2D points in the plane through o spanned by unit vectors u, v; n = the
    visible side."""
    O, Un, Vn, N = Vector(o), Vector(u), Vector(v), Vector(n)
    O = O + N * lift
    for a, c in zip(pts, pts[1:]):
        dx, dy = c[0] - a[0], c[1] - a[1]
        l = math.hypot(dx, dy)
        if l < 1e-6:
            continue
        ex, ey = dx / l * w * 0.32, dy / l * w * 0.32          # overlap a little at the joints
        px, py = -dy / l * w / 2, dx / l * w / 2
        q = [(a[0] - ex + px, a[1] - ey + py), (a[0] - ex - px, a[1] - ey - py), (c[0] + ex - px, c[1] + ey - py), (c[0] + ex + px, c[1] + ey + py)]
        b.poly(m, [tuple(O + Un * x + Vn * y) for x, y in q], face=n)


def number(b, m, text, centre, right, n, h=0.075):
    """Stencilled number centred on a vertical face. right = reading direction, n = the visible side."""
    adv = 0.84 * h
    x = -(len(text) * adv - 0.24 * h) / 2
    for ch in text:
        for line in GLYPH[ch]:
            stroke(b, m, [(x + px * h, (py - 0.5) * h) for px, py in line], 0.15 * h, centre, right, (0, 0, 1), n)
        x += adv


# ------------------------------------------------------------------------------------------- materials
def materials(b):
    """Everything both halls use. First word = what the game does with it (see docs/ENGINE.md)."""
    b.mat('plaster_cream', '#F6E7C6')
    b.mat('plaster_white', 'white')
    b.mat('plaster_band', 'brown_band')
    b.mat('rooftile_red', '#DC7A5B', two_sided=True)
    b.mat('stone_step', '#9A9388', rough=0.7)
    b.mat('stone_kota', '#A1977C', rough=0.85)         # the grey-green stone floor
    b.mat('pane_dark', '#40504E', rough=0.12)           # outside face of the glass only: open from inside
    b.mat('metal_frame', '#E8E0CC', rough=0.5)
    b.mat('metal_dark', '#2B2C30', rough=0.5)
    b.mat('wood_door', '#DCD2AE', rough=0.6)            # the cream double doors
    b.mat('leaf_green', 'hedge', rough=0.95)
    b.mat('fabric_notice', '#8A5B3A')
    b.mat('night_tube', 'tube', emit=2.0)


# ------------------------------------------------------------------------------------------- outside
def windows_on(b, a, c, specs, z_wall0, z_wall1, wall_m='plaster_cream'):
    """Outer wall from a to c with real openings. specs: dicts s, w, z0, z1 (absolute heights), arch.
    The glass is one-sided: dark from outside, and from inside you simply look out."""
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))
    op = [dict(s=o['s'], w=o['w'], z0=o['z0'] - z_wall0, z1=o['z1'] - z_wall0, kind=o.get('kind', 'window')) for o in specs]
    b.wall(wall_m, a, c, z_wall0, z_wall1, t=WALL_T, openings=op, name='wall')
    with b.at((a[0], a[1], 0), ang):
        for o in specs:
            if o.get('kind') == 'door':
                continue
            s, w, z0, z1 = o['s'], o['w'], o['z0'], o['z1']
            y = 0.02
            if o.get('arch'):
                r = w / 2; cx = s + r; zc = z1 - r
                arc = [(cx + r * math.cos(math.pi * i / 10), zc + r * math.sin(math.pi * i / 10)) for i in range(11)]
                for side in (0, 1):                         # plaster corners above the arch
                    pts = arc[:6] if side == 0 else arc[5:]
                    corner = (s + w, z1) if side == 0 else (s, z1)
                    for yy, ny in ((-WALL_T / 2, -1), (WALL_T / 2, 1)):
                        for p, q in zip(pts, pts[1:]):
                            b.poly(wall_m, [(corner[0], yy, corner[1]), (p[0], yy, p[1]), (q[0], yy, q[1])], face=(0, ny, 0))
                    for p, q in zip(pts, pts[1:]):          # and the curved underside
                        b.quad(wall_m, (p[0], -WALL_T / 2, p[1]), (q[0], -WALL_T / 2, q[1]), (q[0], WALL_T / 2, q[1]), (p[0], WALL_T / 2, p[1]),
                               face=(cx - (p[0] + q[0]) / 2, 0, zc - (p[1] + q[1]) / 2))
            f = 0.055
            b.box('metal_frame', (s, y - 0.03, z0), (s + w, y + 0.03, z0 + f))
            b.box('metal_frame', (s, y - 0.03, z0), (s + f, y + 0.03, z1))
            b.box('metal_frame', (s + w - f, y - 0.03, z0), (s + w, y + 0.03, z1))
            if not o.get('arch'):
                b.box('metal_frame', (s, y - 0.03, z1 - f), (s + w, y + 0.03, z1))
            b.box('metal_frame', (s + w / 2 - f / 2, y - 0.03, z0), (s + w / 2 + f / 2, y + 0.03, z1))
            zt = z0 + (z1 - z0) * 0.6
            b.box('metal_frame', (s, y - 0.03, zt), (s + w, y + 0.03, zt + f))
            b.quad('pane_dark', (s, y, z0), (s + w, y, z0), (s + w, y, z1), (s, y, z1), face=(0, -1, 0))
            # projecting sill
            b.box('plaster_white', (s - 0.08, -WALL_T / 2 - 0.09, z0 - 0.08), (s + w + 0.08, -WALL_T / 2 + 0.02, z0))


def band(b, m, poly_in, out, z0, z1):
    """A string course right around the building: poly_in = wall face, out = projection."""
    o = inset(poly_in, -out)
    n = len(poly_in)
    for i in range(n):
        a, c = o[i], o[(i + 1) % n]; ia, ic = poly_in[i], poly_in[(i + 1) % n]
        d = norm(c[0] - a[0], c[1] - a[1])
        L = math.hypot(c[0] - a[0], c[1] - a[1])
        b.quad(m, (*a, z0), (*c, z0), (*c, z1), (*a, z1), uv=[(0, z0), (L, z0), (L, z1), (0, z1)], face=(d[1], -d[0], 0))
        b.quad(m, (*a, z1), (*c, z1), (*ic, z1), (*ia, z1), face=(0, 0, 1))
        b.quad(m, (*a, z0), (*c, z0), (*ic, z0), (*ia, z0), face=(0, 0, -1))


def hip_roof(b, V, z, pitch=20.0, over=0.32):
    """Hipped tile roof over the hexagon V (counter-clockwise from the front left corner), sitting inside a
    white gutter like the one in the aerial photos. Returns the ridge height."""
    E = inset(V, -over)
    t = math.tan(math.radians(pitch))
    ym = 0.0
    # ridge ends: where the front plane, the back plane and a pair of diagonal planes meet
    def dist(p, i):
        (ax, ay), (bx, by) = E[i], E[(i + 1) % 6]
        dx, dy = norm(bx - ax, by - ay)
        return -(p[0] - ax) * dy + (p[1] - ay) * dx
    ym = (E[0][1] + E[3][1]) / 2
    half = (E[3][1] - E[0][1]) / 2
    lo, hi = 0.0, E[2][0]
    for _ in range(40):                       # distance to the diagonal edges equals the half depth here
        mid = (lo + hi) / 2
        if min(dist((mid, ym), 1), dist((mid, ym), 2)) > half: lo = mid
        else: hi = mid
    rx = lo
    zr = z + half * t
    sl = 1 / math.cos(math.radians(pitch))
    RR, RL = (rx, ym, zr), (-rx, ym, zr)

    def plane(i, *top):
        a, c = E[i], E[(i + 1) % 6]
        d = norm(c[0] - a[0], c[1] - a[1])
        pts = [(*a, z), (*c, z), *top]
        uv = []
        for p in pts:
            u = (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]
            w = -(p[0] - a[0]) * d[1] + (p[1] - a[1]) * d[0]
            uv.append((u, w * sl))
        b.poly('rooftile_red', pts, uv=uv, face=(d[1], -d[0], 1))
    plane(0, RR, RL); plane(3, RL, RR)
    plane(1, RR); plane(2, RR); plane(4, RL); plane(5, RL)

    # rounded ridge and hip tiles
    def cap(p, q):
        P, Q = Vector(p), Vector(q)
        d = (Q - P).normalized(); side = d.cross(Vector((0, 0, 1))).normalized(); up = side.cross(d)
        prof = [side * 0.17 - up * 0.03, side * 0.1 + up * 0.09, -side * 0.1 + up * 0.09, -side * 0.17 - up * 0.03]
        L = (Q - P).length
        for r, s in zip(prof, prof[1:]):
            b.quad('rooftile_red', P + r, Q + r, Q + s, P + s, uv=[(0, 0), (0, L), (0.2, L), (0.2, 0)], face=(r + s) + up * 0.2)
    cap(RL, RR)
    for i, r in ((0, RL), (1, RR), (2, RR), (3, RR), (4, RL), (5, RL)):
        cap((*E[i], z + 0.02), r)

    # white gutter and cornice around the eaves, and a flat lid under the tiles
    G = inset(V, -0.52); Gi = inset(V, -0.30)
    for i in range(6):
        a, c = G[i], G[(i + 1) % 6]; ia, ic = Gi[i], Gi[(i + 1) % 6]; wa, wc = V[i], V[(i + 1) % 6]
        d = norm(c[0] - a[0], c[1] - a[1]); L = math.hypot(c[0] - a[0], c[1] - a[1])
        b.quad('plaster_white', (*a, z - 0.42), (*c, z - 0.42), (*c, z + 0.16), (*a, z + 0.16), uv=[(0, 0), (L, 0), (L, .58), (0, .58)], face=(d[1], -d[0], 0))
        b.quad('plaster_white', (*a, z + 0.16), (*c, z + 0.16), (*ic, z + 0.16), (*ia, z + 0.16), face=(0, 0, 1))
        b.quad('plaster_white', (*ia, z - 0.02), (*ic, z - 0.02), (*ic, z + 0.16), (*ia, z + 0.16), face=(-d[1], d[0], 0))
        b.quad('plaster_white', (*a, z - 0.42), (*c, z - 0.42), (*wc, z - 0.42), (*wa, z - 0.42), face=(0, 0, -1))
    return zr


def shell(b, V, eave, windows, name_text='{name}'):
    """Walls, plinth, bands, corner piers, roof, porch, steps, doors: everything seen from outside.
    windows: {edge index: [specs]}; edges run 0 front, 1 front right, 2 back right, 3 back, 4 back left, 5 front left."""
    C = inset(V, WALL_T / 2)
    front_y = V[0][1]
    top = 2.62                                  # head of the glazed panel over the doors
    doors = []
    for sx in (-1, 1):
        doors.append(dict(s=sx * DOOR_X - DOOR_W - C[0][0], w=2 * DOOR_W, z0=FLOOR, z1=FLOOR + top, kind='door'))
    for i in range(6):
        spec = list(windows.get(i, []))
        if i == 0:
            spec += doors
        windows_on(b, C[i], C[(i + 1) % 6], spec, FLOOR, eave)
        # foundation, well below the pad because the ground slopes
        a, c = C[i], C[(i + 1) % 6]
        ang = math.degrees(math.atan2(c[1] - a[1], c[0] - a[0])); L = math.hypot(c[0] - a[0], c[1] - a[1])
        with b.at((*a, 0), ang):
            b.box('stone_step', (-0.1, -WALL_T / 2 - 0.05, -2.0), (L + 0.1, WALL_T / 2, FLOOR), collide=True, name='plinth')
    # corner piers close the mitres and give the walls some relief
    for i, p in enumerate(V):
        q = inset(V, 0.14)[i]
        rot = 45.0 if i in (2, 5) else (22.5 if p[0] * p[1] < 0 else -22.5)
        with b.at((*q, 0), rot):
            b.box('plaster_cream', (-0.27, -0.27, FLOOR), (0.27, 0.27, eave - 0.3), skip='zZ')
    band(b, 'plaster_band', V, 0.05, 3.98, 4.22)
    band(b, 'plaster_band', V, 0.05, eave - 0.78, eave - 0.62)
    zr = hip_roof(b, V, eave)

    # nobody drops in through the roof: a flat lid over the hexagon
    yb = V[3][1]
    b.collider_box((0, (front_y + yb) / 2, eave + 0.15), (V[1][0] + 0.3, (yb - front_y) / 2 + 0.3, 0.12), name='lid')
    for sx in (-1, 1):
        r = V[2][0] / R2 / 1.0
        b.collider_box((sx * (V[2][0] - r / R2 - 0.05), (front_y + yb) / 2, eave + 0.15), (r / 2, r / 2, 0.12), rot_z=45, name='lid')

    porch(b, V, front_y, name_text)
    # rainwater pipes and AC condensers on the far sides
    for x in (-V[3][0] + 0.55, V[3][0] - 0.55):
        b.tube('metal_frame', (x, yb + 0.09, -0.6), (x, yb + 0.09, eave - 0.4), 0.05, 8)
    for x in (-3.1, -1.9, 1.9, 3.1):
        with b.at((x, yb + 0.32, 1.25)):
            b.box('metal_frame', (-0.45, -0.17, 0), (0.45, 0.17, 0.62))
            ring = [(0.24 * math.cos(math.pi * k / 6) - 0.1, 0.175, 0.31 + 0.24 * math.sin(math.pi * k / 6)) for k in range(12)]
            b.poly('metal_dark', ring, face=(0, 1, 0))
            b.box('metal_dark', (-0.4, -0.3, -0.05), (-0.36, 0.17, 0.0)); b.box('metal_dark', (0.36, -0.3, -0.05), (0.4, 0.17, 0.0))
    return zr


def porch(b, V, fy, name_text):
    """Flat-roofed covered porch along the whole front (the terrace ring in the aerial photos), with steps."""
    y0, y1 = fy - PORCH_Y, fy
    X = PORCH_X
    b.slab('stone_step', -X, y0, X, y1, -2.0, FLOOR, top='stone_kota', name='porch')
    # steps right along the front; the lowest ones are buried where the ground is higher
    n, run, h = 8, 0.32, 0.15
    for i in range(1, n):
        b.box('stone_step', (-X, y0 - i * run, -1.6), (X, y0 - (i - 1) * run, FLOOR - i * h), skip='zY')
    b.collider_ramp((0, y0 - (n - 1) * run, FLOOR - (n - 1) * h), (0, y0, FLOOR), 2 * X, 0.3, name='steps')
    b.collider_box((0, y0 - 1.1, -1.6), (X, 1.1, 0.6), name='stepbase')
    # low walls close the two ends (nobody needs to hop a 45 cm edge there)
    for sx in (-1, 1):
        b.box('plaster_cream', (sx * X, y0 + 0.02, FLOOR), (sx * (X - 0.2), y1 - 0.02, FLOOR + 0.75), collide=True, name='cheek')
        b.box('plaster_band', (sx * (X + 0.03), y0 - 0.02, FLOOR + 0.75), (sx * (X - 0.23), y1 - 0.02, FLOOR + 0.82))
        # clipped plants behind them
        b.cyl('plaster_white', (sx * (X - 0.62), y0 + 0.62), 0.24, FLOOR, FLOOR + 0.42, 10, r_top=0.33, collide=True, name='pot')
        for k in range(3):
            b.cyl('leaf_green', (sx * (X - 0.62), y0 + 0.62), 0.32 - 0.07 * k, FLOOR + 0.42 + 0.24 * k, FLOOR + 0.70 + 0.24 * k, 8, r_top=0.20 - 0.06 * k)
    # roof slab, brown band, parapet
    zc = 3.35
    b.box('plaster_white', (-X - 0.3, y0 - 0.35, zc), (X + 0.3, y1 - 0.0, zc + 0.24), collide=True, name='porchroof')
    b.box('plaster_band', (-X - 0.34, y0 - 0.39, zc + 0.24), (X + 0.34, y0 - 0.17, zc + 0.36))
    b.box('plaster_cream', (-X - 0.3, y0 - 0.35, zc + 0.36), (X + 0.3, y0 - 0.17, zc + 0.95))
    for sx in (-1, 1):
        b.box('plaster_band', (sx * (X + 0.34), y0 - 0.17, zc + 0.24), (sx * (X + 0.12), y1, zc + 0.36))
        b.box('plaster_cream', (sx * (X + 0.3), y0 - 0.17, zc + 0.36), (sx * (X + 0.12), y1, zc + 0.95))
    b.box('stone_step', (-X - 0.12, y0 - 0.17, zc + 0.20), (X + 0.12, y1, zc + 0.26), skip='z')
    # square cream pillars with a brown band, like every pillar in the academic block
    for x in (-8.95, -5.35, -1.85, 1.85, 5.35, 8.95):
        b.column('plaster_cream', x, y0 + 0.3, FLOOR, zc, 0.38, name='pillar')
        b.box('plaster_band', (x - 0.21, y0 + 0.09, 2.62), (x + 0.21, y0 + 0.51, 2.78))
        b.box('plaster_band', (x - 0.21, y0 + 0.09, FLOOR), (x + 0.21, y0 + 0.51, FLOOR + 0.22))
    # tube lights under the slab
    for x in (-DOOR_X, 0.0, DOOR_X):
        b.box('night_tube', (x - 0.6, y1 - 1.35, zc - 0.07), (x + 0.6, y1 - 1.27, zc - 0.02))
        b.box('metal_frame', (x - 0.64, y1 - 1.39, zc - 0.03), (x + 0.64, y1 - 1.23, zc))
        b.light(f'porch{int(x)}', (x, y1 - 1.3, zc - 0.35), color='#FFF0D6', power=9.0, range=9.0)
    # stone benches and the notice board on the wall between the doors
    for x in (-3.6, 3.6):
        b.box('stone_step', (x - 1.0, y1 - 0.5, FLOOR + 0.36), (x + 1.0, y1 - 0.05, FLOOR + 0.44), collide=True, name='bench')
        for e in (-0.75, 0.75):
            b.box('plaster_cream', (x + e - 0.12, y1 - 0.45, FLOOR), (x + e + 0.12, y1 - 0.08, FLOOR + 0.36))
        b.seat(f'porch{int(x)}', (x, y1 - 0.3, FLOOR + 0.44), look=-90)
    b.box('metal_dark', (-1.35, y1 - 0.05, FLOOR + 0.95), (1.35, y1 - 0.0, FLOOR + 2.05))
    b.quad('fabric_notice', (-1.3, y1 - 0.055, FLOOR + 1.0), (1.3, y1 - 0.055, FLOOR + 1.0), (1.3, y1 - 0.055, FLOOR + 2.0), (-1.3, y1 - 0.055, FLOOR + 2.0), face=(0, -1, 0))
    for x, z, w, h, r in ((-1.0, 1.5, .3, .42, 3), (-0.62, 1.55, .3, .42, -4), (-0.2, 1.42, .42, .3, 2), (0.3, 1.6, .3, .42, -2), (0.32, 1.17, .3, .2, 5), (0.78, 1.45, .3, .42, 1), (1.08, 1.7, .2, .28, -6)):
        c, s = math.cos(math.radians(r)), math.sin(math.radians(r))
        pts = [(x + (px * c - pz * s), y1 - 0.06, FLOOR + z + (px * s + pz * c)) for px, pz in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2))]
        b.poly('plaster_white', pts, face=(0, -1, 0))
    # name board on the parapet, small plates over both doors
    b.sign('name', (0, y0 - 0.37, zc + 0.66), -90, name_text, 2.5, 0.52, bg='#1F7A5A', fg='#ffffff', border='#ffffff')
    for sx, side in ((-1, 'left'), (1, 'right')):
        b.sign(f'plate_{side}', (sx * DOOR_X, y1 - 0.02, FLOOR + 2.78), -90, name_text, 0.62, 0.2, bg='#1F7A5A', fg='#ffffff')
        # where the plugin hangs closed doors on the exterior copies (they have no doors of their own)
        b.marker('ltdoor', side, (sx * DOOR_X, fy + WALL_T / 2, FLOOR), 0.0, w=2 * DOOR_W, h=DOOR_H)
        # glazed panel and frame over each pair of doors
        x0, x1 = sx * DOOR_X - DOOR_W, sx * DOOR_X + DOOR_W
        ym = fy + WALL_T / 2
        b.box('metal_frame', (x0, ym - 0.05, FLOOR + DOOR_H), (x1, ym + 0.05, FLOOR + DOOR_H + 0.07))
        b.box('metal_frame', (x0, ym - 0.05, FLOOR + 2.55), (x1, ym + 0.05, FLOOR + 2.62))
        b.box('metal_frame', (x0 - 0.0, ym - 0.05, FLOOR), (x0 + 0.04, ym + 0.05, FLOOR + 2.62))
        b.box('metal_frame', (x1 - 0.04, ym - 0.05, FLOOR), (x1, ym + 0.05, FLOOR + 2.62))
        for k in (1, 2):
            x = x0 + (x1 - x0) * k / 3
            b.box('metal_frame', (x - 0.02, ym - 0.04, FLOOR + DOOR_H), (x + 0.02, ym + 0.04, FLOOR + 2.6))
        b.quad('pane_dark', (x0, ym, FLOOR + DOOR_H + 0.05), (x1, ym, FLOOR + DOOR_H + 0.05), (x1, ym, FLOOR + 2.58), (x0, ym, FLOOR + 2.58), face=(0, -1, 0))
        b.collider_box((sx * DOOR_X, ym, FLOOR + 2.36), (DOOR_W, 0.08, 0.26), name='transom')
    # the way in
    b.marker('entrance', 'main', (DOOR_X, y0 - 1.3, FLOOR - 0.45), facing(90), place='{id}')
    b.marker('info', 'schedule', (-DOOR_X + 1.45, y1 - 0.08, FLOOR + 1.45), facing(-90), title='{name}: aaj ki classes', text='{schedule}')
    b.sign('schedule', (-DOOR_X + 1.45, y1 - 0.03, FLOOR + 1.5), -90, '{name}|{board}', 0.62, 0.86, bg='#F6F2E6', fg='#26303A', border='#1F7A5A', size=0.9)


def doors(b, fy):
    """Two double doors: cream leaves with a small glass slit and a steel push plate."""
    ym = fy + WALL_T / 2
    for sx, side in ((-1, 'left'), (1, 'right')):
        for hx, dirn, nm in ((sx * DOOR_X - DOOR_W + 0.04, 0, 'a'), (sx * DOOR_X + DOOR_W - 0.04, 180, 'b')):
            w = DOOR_W - 0.045
            with b.obj(f'DOOR_{side}_{nm}', (hx, ym, FLOOR + 0.01), dirn, open=96.0):
                H = DOOR_H - 0.02
                x0, x1, z0, z1 = 0.42, 0.60, 1.28, 1.72           # vision slit, on the lock side
                m = 'wood_door'
                b.box(m, (0, -0.022, 0), (x0, 0.022, H)); b.box(m, (x1, -0.022, 0), (w, 0.022, H))
                b.box(m, (x0, -0.022, 0), (x1, 0.022, z0)); b.box(m, (x0, -0.022, z1), (x1, 0.022, H))
                for y in (-0.034, 0.034):
                    b.box('metal_dark', (w - 0.10, min(y, 0), 0.85), (w - 0.07, max(y, 0), 1.25))
                b.box('metal_dark', (x0 - 0.02, -0.027, z0 - 0.02), (x1 + 0.02, 0.027, z0)); b.box('metal_dark', (x0 - 0.02, -0.027, z1), (x1 + 0.02, 0.027, z1 + 0.02))


# ------------------------------------------------------------------------------------------- inside, shared
def interior_materials(b):
    b.mat('laminate_beige', '#DCCBA3', rough=0.8)      # desk fronts (the photo: pale beige laminate)
    b.mat('laminate_top', '#F0D9A6', rough=0.8)
    b.mat('edge_red', '#7C3B2B', rough=0.5)             # thin red-brown lipping on every desk
    b.mat('paint_red', '#C3262B', rough=0.7)
    b.mat('wood_bench', '#C79A62', rough=0.6)
    b.mat('tile_ceiling', '#F8F2E4', rough=0.9)
    b.mat('plaster_soffit', '#FBEBCB')
    b.mat('emit_panel', '#FFFFFF', emit=1.5)
    b.mat('emit_tube', 'tube', emit=2.0)
    b.mat('metal_vent', '#8E8F8C', rough=0.6)
    b.mat('board_green', '#235A41', rough=0.75)
    b.mat('chalk_white', '#DDE8DE', rough=0.95)
    b.mat('chalk_smear', '#A9C4B2', rough=0.95, alpha=0.07)
    b.mat('screen_white', '#EEF1F2', rough=0.8)
    b.mat('wood_dark', '#4A3630', rough=0.5)
    b.mat('fabric_curtain', '#7A4038', two_sided=True)
    b.mat('paper_white', '#F6F5EF', rough=0.9)
    b.mat('concrete_tier', '#BDB196', rough=0.8)


def desk(b, f, s, z, below, seats, start, step, num_dir=1, nums=True, seam=1.22):
    """One continuous row. f(s) = polyline; s = depth of the desk front; z = this tier's floor;
    below = floor of the tier in front (the front panel reaches down to it).
    seats = positions measured from the left end; numbers start at `start` and count by num_dir."""
    top = z + 0.74
    ribbon(b, 'laminate_beige', f, s, s + 0.035, below, top - 0.035, faces='fb')
    ribbon(b, 'laminate_top', f, s - 0.03, s + 0.34, top - 0.035, top, faces='ftbu')
    ribbon(b, 'edge_red', f, s - 0.036, s - 0.028, top - 0.035, top + 0.003, faces='ft', ends=False)
    ribbon_col(b, f, s - 0.02, s + 0.30, below, top, 'desk')
    # legs: end panels and a divider every couple of seats
    P, Q = f(s + 0.03), f(s + 0.30)
    U = along(P)
    for k in range(len(P) - 1):
        L = U[k + 1] - U[k]
        n = max(1, round(L / 2.4))
        for i in range(n + 1):
            if 0 < k and i == 0:
                continue
            t = min(max(i / n, 0.012 / L), 1 - 0.012 / L)
            p = (P[k][0] + (P[k + 1][0] - P[k][0]) * t, P[k][1] + (P[k + 1][1] - P[k][1]) * t)
            q = (Q[k][0] + (Q[k + 1][0] - Q[k][0]) * t, Q[k][1] + (Q[k + 1][1] - Q[k][1]) * t)
            d = norm(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1])
            for sg in (-1, 1):
                off = (d[0] * 0.012 * sg, d[1] * 0.012 * sg)
                b.quad('laminate_beige', (p[0] + off[0], p[1] + off[1], z), (q[0] + off[0], q[1] + off[1], z), (q[0] + off[0], q[1] + off[1], top - 0.03), (p[0] + off[0], p[1] + off[1], top - 0.03), face=(d[0] * sg, d[1] * sg, 0))
    # panel seams on the front
    F = f(s)
    U = along(F)
    for k in range(len(F) - 1):
        L = U[k + 1] - U[k]
        d = norm(F[k + 1][0] - F[k][0], F[k + 1][1] - F[k][1]); n = (d[1], -d[0], 0)
        for i in range(1, max(1, int(L / seam))):
            t = i * seam
            o = (F[k][0] + d[0] * t + n[0] * 0.002, F[k][1] + d[1] * t + n[1] * 0.002)
            b.quad('edge_red', (o[0], o[1], below), (o[0] + d[0] * 0.006, o[1] + d[1] * 0.006, below), (o[0] + d[0] * 0.006, o[1] + d[1] * 0.006, top - 0.04), (o[0], o[1], top - 0.04), face=n)
    if nums:
        for i, u in enumerate(seats):
            p, d, n = at_len(f(s), u)
            c = (p[0] + n[0] * 0.004, p[1] + n[1] * 0.004, top - 0.10)
            number(b, 'paint_red', str(start + num_dir * i), c, (d[0], d[1], 0), n, 0.085)


def bench(b, f, s, z):
    """The bench of a row, hung on the front panel of the row behind."""
    ribbon(b, 'wood_bench', f, s + 0.80, s + 1.04, z + 0.40, z + 0.44, faces='ftu')
    P, Q = f(s + 0.86), f(s + 1.02)
    U = along(P)
    for k in range(len(P) - 1):
        L = U[k + 1] - U[k]
        d = norm(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1])
        n = max(2, round(L / 1.8) + 1)
        for i in range(n):
            t = (i + 0.5) / n
            p = (P[k][0] + (P[k + 1][0] - P[k][0]) * t, P[k][1] + (P[k + 1][1] - P[k][1]) * t)
            q = (Q[k][0] + (Q[k + 1][0] - Q[k][0]) * t, Q[k][1] + (Q[k + 1][1] - Q[k][1]) * t)
            for sg in (-1, 1):
                o = (d[0] * 0.02 * sg, d[1] * 0.02 * sg)
                b.quad('wood_bench', (p[0] + o[0], p[1] + o[1], z), (q[0] + o[0], q[1] + o[1], z), (q[0] + o[0], q[1] + o[1], z + 0.40), (p[0] + o[0], p[1] + o[1], z + 0.40), face=(d[0] * sg, d[1] * sg, 0))
            b.quad('wood_bench', (p[0] - d[0] * .02, p[1] - d[1] * .02, z), (p[0] + d[0] * .02, p[1] + d[1] * .02, z), (p[0] + d[0] * .02, p[1] + d[1] * .02, z + 0.4), (p[0] - d[0] * .02, p[1] - d[1] * .02, z + 0.4), face=(d[1], -d[0], 0))


def at_len(P, u):
    """Point, direction and dais-facing normal at distance u along polyline P."""
    U = along(P)
    k = 0
    while k < len(P) - 2 and u > U[k + 1]:
        k += 1
    d = norm(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1])
    t = u - U[k]
    return (P[k][0] + d[0] * t, P[k][1] + d[1] * t), d, (d[1], -d[0], 0)


def spread(L, spacing, margin=0.32):
    """Evenly spaced seat positions along a row of length L."""
    n = max(1, int((L - 2 * margin) / spacing) + 1)
    first = (L - (n - 1) * spacing) / 2
    return [first + i * spacing for i in range(n)]


def chalkboard(b, x0, x1, z0, z1, y, tube=True):
    """Green board in a pale frame with a chalk tray, facing +Y; tube light on brackets above."""
    f = 0.05
    b.quad('board_green', (x0, y + 0.03, z0), (x1, y + 0.03, z0), (x1, y + 0.03, z1), (x0, y + 0.03, z1), face=(0, 1, 0))
    for lo, hi in (((x0 - f, y, z0 - f), (x1 + f, y + 0.05, z0)), ((x0 - f, y, z1), (x1 + f, y + 0.05, z1 + f)), ((x0 - f, y, z0), (x0, y + 0.05, z1)), ((x1, y, z0), (x1 + f, y + 0.05, z1))):
        b.box('metal_frame', lo, hi)
    b.box('metal_frame', (x0, y, z0 - f - 0.02), (x1, y + 0.12, z0 - f + 0.005))
    if tube:
        xm = (x0 + x1) / 2
        b.box('metal_frame', (xm - 0.95, y + 0.30, z1 + 0.42), (xm + 0.95, y + 0.44, z1 + 0.47))
        b.box('emit_tube', (xm - 0.9, y + 0.33, z1 + 0.37), (xm + 0.9, y + 0.41, z1 + 0.42))
        for x in (xm - 0.6, xm + 0.6):
            b.tube('metal_dark', (x, y, z1 + 0.30), (x, y + 0.36, z1 + 0.44), 0.012)


def smear(b, cx, cz, w, h, y, seed=0):
    """Where the duster went over the chalk: a few wide, faint swipes on top of each other."""
    for k in range(7):
        sw = 0.10 + 0.03 * (k % 3)
        zz = cz + (k / 6 - 0.5) * h
        x0 = cx + 0.09 * w * math.sin(seed + k * 2.3)
        half = w * (0.42 + 0.08 * math.sin(seed * 3 + k * 1.9))
        pts = [(half * (i / 4 - 1), 0.05 * h * math.sin(seed + k + i * 0.7) - 0.03 * h * (i - 4)) for i in range(9)]
        for p, q in zip(pts, pts[1:]):
            b.poly('chalk_smear', [(x0 + p[0], y + 0.0006 * k, zz + p[1] - sw / 2), (x0 + q[0], y + 0.0006 * k, zz + q[1] - sw / 2),
                                   (x0 + q[0], y + 0.0006 * k, zz + q[1] + sw / 2), (x0 + p[0], y + 0.0006 * k, zz + p[1] + sw / 2)], face=(0, 1, 0))


def chalk(b, y, lines, w=0.014, x0=0.0, z0=0.0, k=1.0):
    """Chalk drawing on a board facing +Y (viewer's right is -X). Points are (right, up) from (x0, z0)."""
    for pts in lines:
        stroke(b, 'chalk_white', [(p[0] * k, p[1] * k) for p in pts], w, (x0, y, z0), (-1, 0, 0), (0, 0, 1), (0, 1, 0))


def circle(cx, cy, r, n=14, a0=0.0, a1=360.0, ry=None):
    ry = ry or r
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def clock(b, name, p, look, text='08:07', w=0.62, h=0.24):
    """Red digital clock (the case is geometry, the digits are a lit sign)."""
    with b.at((*p,), facing(look)):          # local -Y looks out
        b.box('metal_dark', (-w / 2 - 0.03, -0.05, -h / 2 - 0.03), (w / 2 + 0.03, 0.06, h / 2 + 0.03))
    r = math.radians(look)
    b.sign(name, (p[0] + math.cos(r) * 0.056, p[1] + math.sin(r) * 0.056, p[2]), look, text, w, h, bg='#160405', fg='#FF2A22', font='mono', lit=1.6, size=1.1)


def speaker(b, p, look):
    with b.at((*p,), facing(look)):
        b.box('metal_dark', (-0.14, -0.22, -0.22), (0.14, 0.0, 0.22))
        b.box('metal_vent', (-0.11, -0.226, -0.19), (0.11, -0.22, 0.19), skip='xXYzZ')
        b.tube('metal_dark', (0, 0, 0.1), (0, 0.16, 0.16), 0.02)


def lectern(b, x, y, z, look=90.0):
    """The dark laminate lectern with the curved pale side panel, and the tall console next to it."""
    with b.at((x, y, z), look - 90.0):
        # base with a scooped side
        b.box('wood_dark', (-0.32, -0.30, 0), (0.32, 0.30, 0.95), collide=True, name='lectern')
        pts = [(-0.24, 0.0), (0.24, 0.0), (0.24, 0.93), (-0.24, 0.93)]
        for sx in (-1, 1):
            curve = [(0.25, 0.02), (0.25, 0.93)] + [(-0.22 + 0.12 * math.sin(math.pi * i / 8), 0.93 - 0.91 * i / 8) for i in range(9)]
            b.poly('laminate_beige', [(sx * 0.325, p, q) for p, q in curve], face=(sx, 0, 0))
        b.box('wood_dark', (-0.10, -0.12, 0.95), (0.10, 0.12, 1.12))
        b.quad('wood_dark', (-0.36, -0.30, 1.12), (0.36, -0.30, 1.12), (0.36, 0.34, 1.30), (-0.36, 0.34, 1.30), face=(0, 0, 1))
        b.quad('wood_dark', (-0.36, -0.30, 1.08), (0.36, -0.30, 1.08), (0.36, 0.34, 1.26), (-0.36, 0.34, 1.26), face=(0, 0, -1))
        for a, c in (((-.36, -.30), (.36, -.30)), ((.36, -.30), (.36, .34)), ((.36, .34), (-.36, .34)), ((-.36, .34), (-.36, -.30))):
            za = 1.12 if a[1] < 0 else 1.30; zc = 1.12 if c[1] < 0 else 1.30
            b.quad('wood_dark', (*a, za - 0.04), (*c, zc - 0.04), (*c, zc), (*a, za), face=(a[0] + c[0], a[1] + c[1], 0))
        # gooseneck mic
        for p, q in (((0.22, 0.2, 1.26), (0.22, 0.22, 1.42)), ((0.22, 0.22, 1.42), (0.2, 0.08, 1.52))):
            b.tube('metal_dark', p, q, 0.008, 5)
        b.obox('metal_dark', (0.2, 0.06, 1.53), (0.035, 0.07, 0.035))


def table(b, x0, y0, x1, y1, z, h=0.78):
    """The panelled beige table on the dais."""
    b.box('laminate_beige', (x0 + 0.03, y0 + 0.03, z), (x1 - 0.03, y1 - 0.03, z + h - 0.04))
    b.box('laminate_top', (x0, y0, z + h - 0.04), (x1, y1, z + h))
    b.box('edge_red', (x0 - 0.004, y0 - 0.004, z + h - 0.035), (x1 + 0.004, y1 + 0.004, z + h - 0.01), skip='zZ')
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z + h / 2), ((x1 - x0) / 2, (y1 - y0) / 2, h / 2), name='table')
    for yy, ny in ((y0 + 0.026, -1), (y1 - 0.026, 1)):       # inset frame lines
        a, c, d, e = x0 + 0.16, x1 - 0.16, z + 0.12, z + h - 0.16
        for q in (((a, d), (c, d + 0.015)), ((a, e), (c, e + 0.015)), ((a, d), (a + 0.015, e)), ((c - 0.015, d), (c, e + 0.015))):
            (p0, r0), (p1, r1) = q
            b.quad('edge_red', (p0, yy, r0), (p1, yy, r0), (p1, yy, r1), (p0, yy, r1), face=(0, ny, 0))


def projector(b, x, y, z, ceil):
    b.tube('metal_frame', (x, y, z + 0.1), (x, y, ceil), 0.025, 8)
    b.box('screen_white', (x - 0.2, y - 0.16, z - 0.08), (x + 0.2, y + 0.16, z + 0.08))
    ring = [(x + 0.08 + 0.05 * math.cos(math.pi * i / 5), y - 0.162, z + 0.05 * math.sin(math.pi * i / 5)) for i in range(10)]
    b.poly('metal_dark', ring, face=(0, -1, 0))
    b.tube('metal_dark', (x + 0.16, y + 0.1, z + 0.08), (x + 0.03, y, z + 0.4), 0.006, 4)


def ceiling(b, poly, z, drop=0.38, rim=1.15, step=2.4, keep=None, within=None):
    """Tiled false ceiling with square light panels and AC vents, and a lower plain rim around the walls.
    within(x, y): own inside test, needed when the plan is not convex."""
    inner = inset(poly, rim)
    b.poly('tile_ceiling', [(*p, z) for p in inner], uv=[(p[0] * 0.5, p[1] * 0.5) for p in inner], face=(0, 0, -1))
    n = len(poly)
    for i in range(n):
        a, c, ia, ic = poly[i], poly[(i + 1) % n], inner[i], inner[(i + 1) % n]
        d = norm(c[0] - a[0], c[1] - a[1])
        b.quad('plaster_soffit', (*a, z - drop), (*c, z - drop), (*ic, z - drop), (*ia, z - drop), face=(0, 0, -1))
        b.quad('plaster_soffit', (*ia, z - drop), (*ic, z - drop), (*ic, z - 0.06), (*ia, z - 0.06), face=(-d[1], d[0], 0))
        b.quad('metal_dark', (*ia, z - 0.06), (*ic, z - 0.06), (*ic, z), (*ia, z), face=(-d[1], d[0], 0))      # shadow gap

    def inside(x, y, m):
        if within:
            return within(x, y)
        q = inset(inner, m)
        for i in range(n):
            (ax, ay), (bx, by) = q[i], q[(i + 1) % n]
            if (bx - ax) * (y - ay) - (by - ay) * (x - ax) < 0:
                return False
        return True
    lights = []
    ys = [p[1] for p in inner]; xs = [p[0] for p in inner]
    j = 0
    y = max(ys) - 0.9
    while y > min(ys):
        i = 0
        x = 0.0
        while x < max(xs):
            for sx in ((1,) if x == 0 else (-1, 1)):
                if inside(sx * x, y, 0.35) and (keep is None or keep(sx * x, y)):
                    X = sx * x
                    if (i + j) % 2 == 0:
                        b.quad('emit_panel', (X - 0.29, y - 0.29, z - 0.03), (X + 0.29, y - 0.29, z - 0.03), (X + 0.29, y + 0.29, z - 0.03), (X - 0.29, y + 0.29, z - 0.03), face=(0, 0, -1))
                        lights.append((X, y))
                    else:
                        for r, m in ((0.29, 'metal_vent'), (0.23, 'metal_dark'), (0.17, 'metal_vent'), (0.11, 'metal_dark'), (0.055, 'metal_vent')):
                            zz = z - 0.03 - (0.29 - r) * 0.12
                            b.quad(m, (X - r, y - r, zz), (X + r, y - r, zz), (X + r, y + r, zz), (X - r, y + r, zz), face=(0, 0, -1))
            x += step / 2 * 1.35
            i += 1
        y -= step / 2 * 1.35
        j += 1
    return lights


def notebook(b, p, d, n, z, k):
    """Things people leave on a desk: an open notebook, a bottle, a phone."""
    ang = math.degrees(math.atan2(d[1], d[0]))
    with b.at((p[0] - n[0] * 0.17, p[1] - n[1] * 0.17, z), ang + (k * 37 % 22) - 11):
        if k % 5 == 4:
            b.cyl('board_green' if k % 2 else 'metal_vent', (0, 0), 0.034, 0, 0.21, 8)
        elif k % 3 == 2:
            b.box('metal_dark', (-0.04, -0.075, 0), (0.04, 0.075, 0.01))
        else:
            b.box('paper_white', (-0.15, -0.105, 0), (0.15, 0.105, 0.012))
            b.quad('metal_dark', (-0.002, -0.105, 0.0125), (0.002, -0.105, 0.0125), (0.002, 0.105, 0.0125), (-0.002, 0.105, 0.0125), face=(0, 0, 1))


def finish(b, name):
    b.finish()
    b.export(os.path.join(HERE, '..', 'public', 'models', f'{name}.glb'))


# =========================================================================================== LT-1 / LT-3
V_A = [(-8.6, -9.3), (8.6, -9.3), (17.85, -0.05), (8.9, 8.9), (-8.9, 8.9), (-17.85, -0.05)]
EAVE_A = 6.95
TIERS_A, RISE_A = 11, 0.30
Z0_A = FLOOR + 0.15                     # floor of the first tier
Y0 = -3.3                               # front of the first desk on the centre line
H0, L0 = 3.6, 1.6                       # half width of the straight part, length of the bent part (first row)
TA = math.tan(math.radians(11.25))
C22, S22 = math.cos(math.radians(22.5)), math.sin(math.radians(22.5))
GAP = 0.66                              # half of the aisle between the middle block and the wings
WALL_P = (17.8 / R2) - WALL_T - 0.02    # inner face of the front diagonal walls, measured along a wing row


def kink(s):
    """The two bends of the right half at depth s: where the straight part ends and where the wing starts."""
    h = H0 + TA * s
    a = (h, Y0 + s)
    L = L0 + 2 * TA * s
    return a, (a[0] + L * C22, a[1] - L * S22)


def middle(cut=GAP):
    def f(s):
        a, c = kink(s)
        e = (c[0] - cut * C22, c[1] + cut * S22)
        return [(-e[0], e[1]), (-a[0], a[1]), a, e]
    return f


def wing(side, cut=GAP, end=None):
    end = WALL_P if end is None else end

    def f(s):
        _, c = kink(s)
        p, q = (c[0] - c[1]) / R2 + cut, (c[0] + c[1]) / R2
        A = ((p + q) / R2, (q - p) / R2); B = ((end + q) / R2, (q - end) / R2)
        return [A, B] if side > 0 else [(-B[0], B[1]), (-A[0], A[1])]
    return f


def aisle(side):
    def f(s):
        _, c = kink(s)
        a = (c[0] - GAP * C22, c[1] + GAP * S22); e = (c[0] + GAP / R2, c[1] - GAP / R2)
        P = [a, c, e]
        return P if side > 0 else [(-x, y) for x, y in reversed(P)]
    return f


def whole(s):
    """One full tier edge from side wall to side wall."""
    a, c = kink(s)
    q = (c[0] + c[1]) / R2
    B = ((WALL_P + q) / R2, (q - WALL_P) / R2)
    return [(-B[0], B[1]), (-c[0], c[1]), (-a[0], a[1]), a, c, B]


def tier_z(i):
    return Z0_A + RISE_A * i


def build_a():
    b = Builder('lt_a')
    materials(b)
    trip = lambda s: [dict(s=s + k * 0.85, w=0.6, z0=4.75, z1=6.0) for k in range(3)]
    back = [dict(s=x + 8.83, w=1.15, z0=4.45, z1=5.95) for x in (-7.75, -5.45, 4.3, 6.6)]
    shell(b, V_A, EAVE_A, {1: trip(7.1) + trip(10.0), 2: trip(1.6) + trip(7.6), 3: back, 4: trip(2.6) + trip(8.6), 5: trip(0.55) + trip(3.45)})
    doors(b, V_A[0][1])
    I = inset(V_A, WALL_T)
    interior_materials(b)

    with b.obj('INT_hall'):
        # ---- floor and dais: grey-green stone
        b.poly('stone_kota', [(*p, FLOOR) for p in I], face=(0, 0, 1))
        b.collider_box((0, -0.2, FLOOR - 0.25), (8.8, 9.2, 0.25), name='floor')
        for sx in (-1, 1):
            b.collider_box((sx * 8.75, -0.05, FLOOR - 0.25), (6.35, 6.35, 0.25), rot_z=45, name='floor')
        by = -8.35                                             # face of the board wall
        dz = FLOOR + 0.26
        D = [(-5.3, by), (-5.3, -7.1), (-3.7, -5.5), (3.7, -5.5), (5.3, -7.1), (5.3, by)]
        b.poly('stone_kota', [(*p, dz) for p in D], face=(0, 0, 1))
        for p, q in zip(D, D[1:]):
            d = norm(q[0] - p[0], q[1] - p[1])
            b.quad('stone_kota', (*p, FLOOR), (*q, FLOOR), (*q, dz), (*p, dz), face=(-d[1], d[0], 0))
            b.quad('stone_step', (p[0] - d[1] * .006, p[1] + d[0] * .006, dz - 0.03), (q[0] - d[1] * .006, q[1] + d[0] * .006, dz - 0.03), (q[0] - d[1] * .006, q[1] + d[0] * .006, dz + .004), (p[0] - d[1] * .006, p[1] + d[0] * .006, dz + .004), face=(-d[1], d[0], 0))
        zc, zh = (dz + 0.0) / 2, dz / 2
        b.collider_box((0, (by - 5.5) / 2, zc), (3.7, (-5.5 - by) / 2, zh), name='dais')
        b.collider_box((0, (by - 7.1) / 2, zc), (5.3, (-7.1 - by) / 2, zh), name='dais')
        for sx in (-1, 1):
            b.collider_box((sx * (4.5 - 0.6), -6.3 - 0.6, zc), (2.263 / 2, 0.85, zh), rot_z=-45 * sx, name='dais')

        # ---- board wall, brought forward between the doors with angled returns
        W = [(-6.1, I[0][1]), (-5.3, by), (5.3, by), (6.1, I[0][1])]
        for p, q in zip(W, W[1:]):
            d = norm(q[0] - p[0], q[1] - p[1]); L = math.hypot(q[0] - p[0], q[1] - p[1])
            b.quad('plaster_cream', (*p, FLOOR), (*q, FLOOR), (*q, 5.4), (*p, 5.4), uv=[(0, 0), (L, 0), (L, 5), (0, 5)], face=(-d[1], d[0], 0))
            b.quad('stone_kota', (p[0] - d[1] * .012, p[1] + d[0] * .012, FLOOR), (q[0] - d[1] * .012, q[1] + d[0] * .012, FLOOR), (q[0] - d[1] * .012, q[1] + d[0] * .012, dz + 0.12), (p[0] - d[1] * .012, p[1] + d[0] * .012, dz + 0.12), face=(-d[1], d[0], 0))
        b.collider_box((0, (I[0][1] + by) / 2, 2.9), (5.3, (by - I[0][1]) / 2, 2.6), name='boardwall')
        for sx in (-1, 1):
            b.collider_box((sx * 5.45, -8.78, 2.9), (0.55, 0.22, 2.6), rot_z=-sx * 39.8, name='boardwall')

        # ---- tiers
        base = lambda s: whole(s)[1:5]
        ribbon(b, 'laminate_top', base, -0.75, 0.0, FLOOR, Z0_A, faces='ft', ends=True)      # the pale ledge under row 1
        ribbon(b, 'stone_step', base, -0.76, -0.70, FLOOR, FLOOR + 0.05, faces='f', ends=False)
        ribbon_col(b, base, -0.75, 0.3, 0.0, Z0_A, 'tier')
        for i in range(TIERS_A):
            s0, s1, z = i * PITCH, (i + 1) * PITCH, tier_z(i)
            ribbon(b, 'laminate_top', whole, s0, s1, FLOOR if i == 0 else tier_z(i - 1), z, faces='ft', ends=False, top='concrete_tier')
            ribbon_col(b, whole, s0, s1 + 0.25 if i < TIERS_A - 1 else s1, 0.0, z, 'tier')
        # back of the last tier, out to the walls
        zt = tier_z(TIERS_A - 1)
        sb = TIERS_A * PITCH
        T = whole(sb)
        yw = I[3][1]
        b.poly('concrete_tier', [(*T[2], zt), (*T[3], zt), (T[3][0], yw, zt), (T[2][0], yw, zt)], face=(0, 0, 1))
        for sx in (-1, 1):
            b.poly('concrete_tier', [(sx * T[3][0], T[3][1], zt), (sx * T[4][0], T[4][1], zt), (sx * I[3][0], yw, zt), (sx * T[3][0], yw, zt)], face=(0, 0, 1))
        s10 = (TIERS_A - 1) * PITCH
        ycap = Y0 + s10 + 0.2
        b.collider_box((0, (ycap + I[3][1]) / 2, zt / 2), (I[3][0], (I[3][1] - ycap) / 2, zt / 2), name='tier')
        for side in (-1, 1):
            # wing direction frame: q outwards, p along the row
            _, k = kink(s10)
            q0, q1 = (k[0] + k[1]) / R2 + 0.2, (I[3][0] + I[3][1]) / R2
            p0, p1 = (I[3][0] - I[3][1]) / R2, WALL_P
            pm, qm = (p0 + p1) / 2, (q0 + q1) / 2
            b.collider_box((side * (pm + qm) / R2, (qm - pm) / R2, zt / 2), ((p1 - p0) / 2, max(0.05, (q1 - q0) / 2), zt / 2), rot_z=-45 * side, name='tier')

        # ---- half steps in the two aisles, and one smooth ramp over each for the feet
        for side in (-1, 1):
            f = aisle(side)
            for i in range(TIERS_A - 1):
                z = tier_z(i)
                ribbon(b, 'laminate_top', f, i * PITCH + PITCH / 2, (i + 1) * PITCH, z, z + RISE_A / 2, faces='ft')
                ribbon(b, 'edge_red', f, i * PITCH + PITCH / 2 - 0.004, i * PITCH + PITCH / 2 + 0.03, z + RISE_A / 2 - 0.02, z + RISE_A / 2 + 0.004, faces='ft', ends=False)
                ribbon(b, 'edge_red', f, (i + 1) * PITCH - 0.004, (i + 1) * PITCH + 0.03, z + RISE_A - 0.02, z + RISE_A + 0.004, faces='ft', ends=False)
            lo, hi = kink(0.0)[1], kink(s10)[1]
            b.collider_ramp((side * lo[0], lo[1], Z0_A), (side * hi[0], hi[1], zt), 2 * GAP - 0.1, 0.2, name='aisle')

        # ---- desks, benches, numbers (they snake: left to right, then right to left)
        spacing = 0.63
        n = 1
        k = 0
        for i in range(TIERS_A):
            s, z = i * PITCH, tier_z(i)
            below = Z0_A if i == 0 else tier_z(i - 1)
            blocks = [middle()] if i == 0 else [wing(-1), middle(), wing(1)]
            rows = [(f, spread(along(f(s))[-1], spacing)) for f in blocks]
            total = sum(len(r) for _, r in rows)
            flip = i % 2 == 1
            cur = n + total - 1 if flip else n
            for f, seats in rows:
                desk(b, f, s, z, below, seats, cur, spacing, -1 if flip else 1)
                cur += -len(seats) if flip else len(seats)
                bench(b, f, s, z)
                top = z + 0.74
                for u in seats:
                    k += 1
                    if (k * 7919) % 23 < 4:
                        p, d, nn = at_len(f(s), u)
                        notebook(b, p, d, nn, top, k)
            n += total
        print('[lt_a] seats:', n - 1)
        # backrest behind the last bench
        for f in (wing(-1), middle(), wing(1)):
            ribbon(b, 'laminate_beige', f, s10 + 1.04, s10 + 1.08, zt, zt + 0.95, faces='ftb')
            ribbon_col(b, f, s10 + 1.02, s10 + 1.10, zt, zt + 0.95, 'backrest')

        # ---- wall linings: pale panels behind the last rows, skirting, piers
        for i in (2, 3, 4):
            a, c = I[i], I[(i + 1) % 6]
            L = math.hypot(c[0] - a[0], c[1] - a[1])
            with b.at((*a, 0), math.degrees(math.atan2(c[1] - a[1], c[0] - a[0]))):
                z0 = zt
                b.box('laminate_beige', (0.0, 0.0, FLOOR), (L, 0.03, 4.36), skip='xXyz')
                b.box('edge_red', (0.0, 0.0, 4.36), (L, 0.045, 4.40), skip='xXyz')
                m = max(2, round(L / 1.25))
                for j in range(1, m):
                    b.quad('edge_red', (L * j / m, 0.032, z0), (L * j / m + 0.008, 0.032, z0), (L * j / m + 0.008, 0.032, 4.36), (L * j / m, 0.032, 4.36), face=(0, 1, 0))
        for side in (-1, 1):                                    # piers on the side walls, as in the photo
            for q in (3.1, 6.3, 9.4):
                x, y = (WALL_P + 0.1 + q) / R2, (q - WALL_P - 0.1) / R2
                b.obox('plaster_cream', (side * x, y, (FLOOR + 6.2) / 2), (0.24, 0.42, 6.2 - FLOOR), rot_z=45 * side)
        # curtains tied back beside the back windows
        for x0 in (-7.75, -5.45, 4.3, 6.6):
            for x in (x0 - 0.16, x0 + 1.31):
                for j in range(4):
                    xa, xb = x - 0.14 + j * 0.07, x - 0.14 + (j + 1) * 0.07
                    ya, yb = I[3][1] - 0.05 - (j % 2) * 0.05, I[3][1] - 0.05 - ((j + 1) % 2) * 0.05
                    b.quad('fabric_curtain', (xa, ya, 4.40), (xb, yb, 4.40), (xb, yb, 6.02), (xa, ya, 6.02), face=(0, -1, 0))

        # ---- ceiling: lit tiles over the seats, a plain sloping canopy over the dais
        zceil = 6.62
        lights = ceiling(b, I, zceil, keep=lambda x, y: y > -4.1)
        yf, ye = I[0][1], -4.6
        xe = I[2][0] + (ye - I[2][1])                             # where y = ye meets the side walls
        A, Bq, Cq, Dq = (I[0][0], yf, 4.72), (I[1][0], yf, 4.72), (xe, ye, 5.55), (-xe, ye, 5.55)
        b.quad('plaster_soffit', A, Bq, Cq, Dq, face=(0, 0, -1))
        b.quad('plaster_soffit', (-xe, ye, 5.55), (xe, ye, 5.55), (xe, ye, zceil), (-xe, ye, zceil), face=(0, 1, 0))
        slope = lambda y: 4.72 + (y - yf) / (ye - yf) * (5.55 - 4.72)
        for x, y in ((-6.6, -6.4), (-3.2, -6.0), (3.2, -6.0), (6.6, -6.4), (-9.4, -5.4), (9.4, -5.4)):
            z = slope(y) - 0.012
            b.poly('emit_panel', [(x + 0.09 * math.cos(math.pi * j / 5), y + 0.09 * math.sin(math.pi * j / 5), z) for j in range(10)], face=(0, 0, -1))
        for x in (-7.4, 7.4):
            for r, m in ((0.32, 'metal_vent'), (0.25, 'metal_dark'), (0.18, 'metal_vent'), (0.1, 'metal_dark')):
                z = [slope(y) - 0.01 - (0.32 - r) * 0.05 for y in (-5.0 - r, -5.0 + r)]
                b.quad(m, (x - r, -5 - r, z[0]), (x + r, -5 - r, z[0]), (x + r, -5 + r, z[1]), (x - r, -5 + r, z[1]), face=(0, 0, -1))

        # ---- boards, tubes, screen
        bz0, bz1 = dz + 0.95, dz + 2.35
        chalkboard(b, 1.85, 4.95, bz0, bz1, by)                 # viewer's left (the hall looks towards -Y)
        chalkboard(b, -4.95, -1.85, bz0, bz1, by)
        b.box('metal_frame', (-1.62, by, dz + 3.28), (1.62, by + 0.13, dz + 3.42))
        b.quad('screen_white', (-1.5, by + 0.07, dz + 1.05), (1.5, by + 0.07, dz + 1.05), (1.5, by + 0.07, dz + 3.3), (-1.5, by + 0.07, dz + 3.3), face=(0, 1, 0))
        b.box('metal_dark', (-1.5, by + 0.055, dz + 1.03), (1.5, by + 0.085, dz + 1.06))
        b.sign('slide', (0, by + 0.075, dz + 2.17), 90, 'CS F372: Operating Systems|Shortest Remaining Time|- preemptive version of SJF|- must estimate processing time', 2.9, 2.05, bg='#BFE3F0', fg='#10294A', lit=0.3, size=0.85)
        yb = by + 0.034
        b.sign('left1', (3.75, yb, bz0 + 1.13), 90, "y'' + p y' + q y = 0", 1.7, 0.27, bg='none', fg='#E6EFE6', font='hand', weight=400)
        b.sign('left2', (3.95, yb, bz0 + 0.84), 90, 'let  y = e^(mx)', 1.3, 0.24, bg='none', fg='#DCE8DE', font='hand', weight=400)
        b.sign('left3', (3.65, yb, bz0 + 0.55), 90, 'm² + pm + q = 0', 1.5, 0.25, bg='none', fg='#8FB09B', font='hand', weight=400)
        b.sign('left4', (3.55, yb, bz0 + 0.24), 90, 'y = c₁e^(m₁x) + c₂e^(m₂x)', 1.9, 0.23, bg='none', fg='#5C8A71', font='hand', weight=400)
        smear(b, 3.35, bz0 + 0.42, 1.9, 0.62, yb + 0.002, 1.3)
        smear(b, 2.35, bz0 + 1.0, 0.7, 0.5, yb + 0.002, 4.0)
        chalk(b, yb, [[(0, 0), (0, .5)], [(-.06, .06), (.72, .06)], [(.02, .44), (.12, .3), (.25, .2), (.42, .13), (.68, .09)], [(.02, .1), (.14, .3), (.28, .4), (.42, .33), (.55, .2), (.68, .13)]], x0=2.75, z0=bz0 + 0.68)
        b.sign('quiz', (-3.4, yb, bz0 + 0.92), 90, 'Quiz 2 on Friday', 2.3, 0.44, bg='none', fg='#F2F6EE', font='hand', weight=700)
        b.sign('quiz2', (-3.4, yb, bz0 + 0.40), 90, 'Portion: jo aaj tak hua,|sab kuch. NO make-up!', 1.9, 0.44, bg='none', fg='#CFE0D2', font='hand', weight=400)
        chalk(b, yb, [[(0, 0), (.6, .02), (1.2, -.01), (1.95, .02)], [(.1, -.05), (1.0, -.03), (1.8, -.05)]], w=0.02, x0=-2.45, z0=bz0 + 0.74)
        # chalk and a duster on the tray
        for x in (3.2, 3.32, 4.1, -2.6):
            b.obox('chalk_white', (x, by + 0.08, bz0 - 0.032), (0.07, 0.012, 0.012), rot_z=(x * 40) % 30)
        b.obox('wood_bench', (2.5, by + 0.075, bz0 - 0.02), (0.15, 0.055, 0.03))
        b.obox('metal_dark', (2.5, by + 0.075, bz0 - 0.038), (0.15, 0.055, 0.012))

        # ---- dais furniture (on the audience's right, as in the photo)
        table(b, -3.75, -6.55, -2.35, -5.85, dz)
        lectern(b, -4.35, -7.0, dz)
        b.box('laminate_beige', (-5.2, -8.0, dz), (-4.75, -7.1, dz + 1.05), collide=True, name='console')
        b.box('laminate_top', (-5.23, -8.03, dz + 1.05), (-4.72, -7.07, dz + 1.09))
        b.obox('metal_dark', (-4.97, -7.5, dz + 1.10), (0.24, 0.34, 0.02))
        b.obox('metal_dark', (-5.09, -7.5, dz + 1.21), (0.015, 0.34, 0.22))
        b.obox('paper_white', (-3.3, -6.2, dz + 0.785), (0.21, 0.3, 0.012), rot_z=12)
        b.obox('chalk_white', (-2.8, -6.1, dz + 0.80), (0.10, 0.07, 0.04), rot_z=20)

        # ---- clocks, speakers, switchboards, AV rack on the side walls
        for side, nm in ((1, 'l'), (-1, 'r')):
            q = 1.35
            x, y = side * (WALL_P + q) / R2, (q - WALL_P) / R2
            look = 135 if side > 0 else 45
            clock(b, f'clock_{nm}', (x, y, 3.55), look)
            speaker(b, (side * (WALL_P + q + 0.75) / R2, (q + 0.75 - WALL_P) / R2, 3.35), look)
        b.box('plaster_white', (5.45, I[0][1] + 0.01, 1.7), (5.46, I[0][1] + 0.02, 1.9))
        with b.at((9.35, -8.0, FLOOR), 45):
            b.box('metal_dark', (-0.3, 0, 0), (0.3, 0.4, 0.62), collide=True, name='rack')
            b.box('metal_vent', (-0.26, 0.4, 0.06), (0.26, 0.405, 0.24)); b.box('metal_vent', (-0.26, 0.4, 0.32), (0.26, 0.405, 0.52))
        with b.at((1.5, by, dz + 0.55)):
            b.box('plaster_white', (2.5, 0, 0), (2.8, 0.02, 0.14))
        projector(b, 0.0, -5.2, 4.7, slope(-5.2))

        # ---- the hostel banner (a 2008 photo shows one in an LT after an inter-hostel win)
        q, p = 4.7, WALL_P - 0.03
        b.sign('banner', (-(p + q) / R2, (q - p) / R2, 3.95), 45, 'INTER-HOSTEL|THE TROPHY IS STILL OURS', 2.5, 0.72, bg='#F0BE2E', fg='#8A1C1C', double=True, border='#8A1C1C')

        # ---- markers
        for side, nm in ((1, 'l'), (-1, 'r')):
            with b.at((side * 8.85, 0, 0), 45):
                b.zone(f'side_{nm}', (-6.15, -6.15, 0.2), (6.15, 6.15, EAVE_A), cam=5, place='{id}', indoor=0.85)
        b.zone('hall', (-8.5, -9.0, 0.2), (8.5, 8.6, EAVE_A), cam=5, label='{name}', place='{id}', indoor=0.85)
        for j, (x, y, z, p) in enumerate(((0, -5.4, 4.3, 26), (-6.5, -4.0, 4.6, 20), (6.5, -4.0, 4.6, 20), (0, 0.5, 5.7, 30), (-8, 0.5, 5.6, 26), (8, 0.5, 5.6, 26), (0, 5.6, 6.0, 22), (-7.5, 5.0, 6.0, 20), (7.5, 5.0, 6.0, 20))):
            b.light(f'hall{j}', (x, y, z), color='#FFF6E8', power=p * 2.5, range=22.0)

        def sit(method, name, row, block, u, **extra):
            f = {'m': middle(), 'l': wing(-1), 'r': wing(1)}[block]
            P = f(row * PITCH)
            L = along(P)[-1]
            p, d, nn = at_len(f(row * PITCH + 0.90), u * L)
            z = tier_z(row) + 0.44
            getattr(b, method)(name, (p[0], p[1], z), math.degrees(math.atan2(nn[1], nn[0])), **extra)
        for j, (row, block, u) in enumerate(((0, 'm', .5), (2, 'm', .30), (2, 'r', .5), (4, 'm', .72), (5, 'l', .5), (7, 'm', .5), (9, 'm', .25), (10, 'm', .62), (10, 'r', .4))):
            sit('seat', f'lec{j}', row, block, u, kind='lecture', board_x=0.0)
        b.npc('professor', (1.2, -6.6, dz), look=90, role='professor', pose='stand', hours='8-17', line='Any doubts? No? Good, quiz mein dekhte hain.')
        people = [(0, 'm', .28, 'Front row mein baithna is a personality trait.'), (0, 'm', .66, 'Sir, slides upload kar denge?'), (1, 'r', .45, 'Proxy laga dena yaar, main nikal raha hoon.'),
                  (2, 'm', .52, 'Yeh formula quiz mein aayega kya?'), (3, 'l', .5, 'Kal raat Counter-Strike, aaj 8 baje ki class.'), (4, 'm', .4, 'Main bas attendance ke liye aaya hoon.'),
                  (6, 'm', .8, 'Class ke baad IC chalein? Maggi.'), (8, 'r', .6, 'Peeche se kuch dikh bhi raha hai?')]
        for j, (row, block, u, line) in enumerate(people):
            sit('npc', f'student{j}', row, block, u, role='student', pose='sit', hours='8-17', line=line)
        sit('npc', 'sleeper', 10, 'm', .36, role='student', pose='sit', asleep=True, hours='8-17', line='Zzz... paanch minute aur...')
        for nm, p, kind, r in (('ac_l', (-7.4, -5.0, 5.2), 'ac', 9), ('ac_r', (7.4, -5.0, 5.2), 'ac', 9), ('fan', (0, 1.0, 6.4), 'fan', 12), ('chalk', (3.4, by + 0.1, bz0 + 0.7), 'chalk', 10), ('murmur', (0, 2.6, 2.6), 'chatter', 14)):
            b.marker('sound', nm, p, kind=kind, radius=float(r), hours='8-17' if kind in ('chalk', 'chatter') else '7-21')
        b.marker('prop', 'chalk', (-2.75, -6.35, dz + 0.80), kind='chalk')
        b.marker('prop', 'duster', (-3.55, -6.05, dz + 0.80), kind='duster')
        b.marker('prop', 'bottle', (-4.9, -7.85, dz + 1.12), kind='bottle')
        b.marker('lecture', 'board', (0, by, dz + 1.9), facing(90))
    return b


if __name__ == '__main__':
    reset()
    b = build_a()
    finish(b, 'lt_a')
