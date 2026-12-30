"""Main gate of BITS Pilani K K Birla Goa Campus: gatehouse on its paver island, bar gates, IN and OUT
lanes with boom barriers, the two lettered name walls, footpaths, hedges and the forecourt up to NH 566.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/main_gate.py

Nothing here is placed by eye. The frame comes from public/data/campus.json: the origin is the midpoint
of the two points where the one-way entry roads (OSM way/274058595 in, way/359871143 out) cross the campus
polygon, +Y is the inbound road direction, and every piece stands on the real terrain (height.bin), because
the forecourt falls about 7 % from east to west. The script also writes the placement file
src/heroes/main_gate.hero.json and blender/footprints/main_gate.json (the derived frame, for reference).

Sources: research/raw/official_ref/entrance_gate.jpg (official 360 panorama over the roundabout),
research/frames/exteriors/8-PsfTiESLw_t0016.jpg (from the air), oguwcBgWSTo_t0354.jpg (from inside),
research/raw/youtube_exteriors.md "Main Gate and security cabin", research/raw/visual_style.md.
"""
import sys, os, json, math, array
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
CJ = json.load(open(os.path.join(ROOT, 'public', 'data', 'campus.json')))
ROADS = {r['id']: r for r in CJ['roads']}
RING = CJ['campus']
PLAY = CJ['play']

# ------------------------------------------------------------------------------------ terrain
_tm = CJ['terrain']
_raw = array.array('H')
_raw.frombytes(open(os.path.join(ROOT, 'public', 'data', _tm['file']), 'rb').read())


def HW(x, z):
    """Terrain height (m above sea level) at world (x, z): same triangulation as src/world/campus.ts."""
    nx, nz = _tm['nx'], _tm['nz']
    fx = min(max((x - _tm['x0']) / _tm['cell'], 0.0), nx - 1.0001)
    fz = min(max((z - _tm['z0']) / _tm['cell'], 0.0), nz - 1.0001)
    ix, iz = int(fx), int(fz)
    ax, az = fx - ix, fz - iz
    g = lambda i, k: _tm['min'] + _raw[k * nx + i] * _tm['scale']
    h00, h01, h10, h11 = g(ix, iz), g(ix + 1, iz), g(ix, iz + 1), g(ix + 1, iz + 1)
    if ax + az <= 1:
        return h00 + ax * (h01 - h00) + az * (h10 - h00)
    return h11 + (1 - ax) * (h10 - h11) + (1 - az) * (h01 - h11)


# ------------------------------------------------------------------------------------ frame from the data
def _seg_hit(p, q, a, c):
    r = (q[0] - p[0], q[1] - p[1]); s = (c[0] - a[0], c[1] - a[1])
    den = r[0] * s[1] - r[1] * s[0]
    if abs(den) < 1e-9:
        return None
    t = ((a[0] - p[0]) * s[1] - (a[1] - p[1]) * s[0]) / den
    u = ((a[0] - p[0]) * r[1] - (a[1] - p[1]) * r[0]) / den
    if 0 <= t <= 1 and 0 <= u <= 1:
        L = math.hypot(*r)
        return (p[0] + t * r[0], p[1] + t * r[1]), (r[0] / L, r[1] / L)
    return None


def _crossing(road_id):
    pts = ROADS[road_id]['pts']
    for i in range(len(pts) - 1):
        for k in range(len(RING)):
            h = _seg_hit(pts[i], pts[i + 1], RING[k], RING[(k + 1) % len(RING)])
            if h:
                return h[0], h[1], k
    raise RuntimeError('road does not cross the campus polygon: ' + road_id)


IN_ID, OUT_ID, LOOP_ID, SLIP_ID, EXIT_ID, LINK_ID = 'w274058595', 'w359871143', 'w274058591', 'w274058592', 'w274058593', 'w308000511'
CABIN_ID = 'w1479724986'
P_IN, D_IN, K_GATE = _crossing(IN_ID)
P_OUT, D_OUT, _ = _crossing(OUT_ID)
OX, OZ = (P_IN[0] + P_OUT[0]) / 2, (P_IN[1] + P_OUT[1]) / 2
_dx, _dz = D_IN[0] - D_OUT[0], D_IN[1] - D_OUT[1]            # inbound direction (the out road runs the other way)
_l = math.hypot(_dx, _dz); _dx /= _l; _dz /= _l
THETA = math.atan2(-_dx, -_dz)                               # hero angle: model +Y = inbound
_c, _s = math.cos(THETA), math.sin(THETA)
Y0 = next(b for b in CJ['buildings'] if b['id'] == CABIN_ID)['base']


def L(w):
    """world (x, z) -> model (X, Y)"""
    x, z = w[0] - OX, w[1] - OZ
    return (x * _c - z * _s, -x * _s - z * _c)


def W(p):
    """model (X, Y) -> world (x, z)"""
    return (OX + p[0] * _c - p[1] * _s, OZ - p[0] * _s - p[1] * _c)


def T(x, y):
    """terrain height in the model frame"""
    wx, wz = W((x, y))
    return HW(wx, wz) - Y0


def Tmax(pts):
    return max(T(p[0], p[1]) for p in pts)


def Tmin(pts):
    return min(T(p[0], p[1]) for p in pts)


LOOP = [L(p) for p in ROADS[LOOP_ID]['pts']]
SLIP = [L(p) for p in ROADS[SLIP_ID]['pts']]
EXIT = [L(p) for p in ROADS[EXIT_ID]['pts']]
LINK = [L(p) for p in ROADS[LINK_ID]['pts']]
LANE_IN_X = L(P_IN)[0]      # about -5.76
LANE_OUT_X = L(P_OUT)[0]    # about +5.76
LANE_HW = ROADS[IN_ID]['width'] / 2
LOOP_HW = ROADS[LOOP_ID]['width'] / 2
WALL = {i: L(RING[i]) for i in range(K_GATE - 4, K_GATE + 6)}   # compound wall corners around the gate
GW, GE = WALL[K_GATE], WALL[K_GATE + 1]                        # wall ends at the gate (west, east)

# ------------------------------------------------------------------------------------ small geometry helpers
def sub(a, c): return (a[0] - c[0], a[1] - c[1])
def add(a, c): return (a[0] + c[0], a[1] + c[1])
def mul(a, k): return (a[0] * k, a[1] * k)
def dist(a, c): return math.hypot(a[0] - c[0], a[1] - c[1])
def lerp(a, c, t): return (a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t)
def unit(a):
    l = math.hypot(a[0], a[1]) or 1.0
    return (a[0] / l, a[1] / l)
def left(d): return (-d[1], d[0])
def ang(d): return math.degrees(math.atan2(d[1], d[0]))


def resample(pts, step, closed=False):
    """Points every `step` metres at most, keeping the original corners."""
    out = []
    n = len(pts) if closed else len(pts) - 1
    for i in range(n):
        a, c = pts[i], pts[(i + 1) % len(pts)]
        k = max(1, int(math.ceil(dist(a, c) / step)))
        for j in range(k):
            out.append(lerp(a, c, j / k))
    if not closed:
        out.append(pts[-1])
    return out


def chaikin(pts, rounds=2):
    for _ in range(rounds):
        o = [pts[0]]
        for i in range(len(pts) - 1):
            o.append(lerp(pts[i], pts[i + 1], 0.25)); o.append(lerp(pts[i], pts[i + 1], 0.75))
        o.append(pts[-1])
        pts = o
    return pts


def normals(pts, closed=False):
    """Left normals with mitre scale, one per point."""
    n = len(pts)
    out = []
    for i in range(n):
        a = pts[(i - 1) % n] if (closed or i > 0) else pts[i]
        c = pts[(i + 1) % n] if (closed or i < n - 1) else pts[i]
        d0 = unit(sub(pts[i], a)) if a != pts[i] else None
        d1 = unit(sub(c, pts[i])) if c != pts[i] else None
        if d0 is None: d0 = d1
        if d1 is None: d1 = d0
        m = unit(add(left(d0), left(d1)))
        k = 1.0 / max(0.5, m[0] * left(d0)[0] + m[1] * left(d0)[1])
        out.append(mul(m, k))
    return out


def offset(pts, d, closed=False):
    nn = normals(pts, closed)
    return [add(p, mul(n, d)) for p, n in zip(pts, nn)]


def cut(pts, s0, s1):
    """Part of a polyline between arc lengths s0 and s1."""
    out, acc = [], 0.0
    for i in range(len(pts) - 1):
        a, c = pts[i], pts[i + 1]
        l = dist(a, c)
        if acc + l >= s0 and acc <= s1 and l > 1e-9:
            t0 = max(0.0, (s0 - acc) / l); t1 = min(1.0, (s1 - acc) / l)
            if not out: out.append(lerp(a, c, t0))
            out.append(lerp(a, c, t1))
        acc += l
    return out


def length(pts):
    return sum(dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1))


def nearest_on(pts, p):
    best, bq = 1e18, pts[0]
    for i in range(len(pts) - 1):
        a, c = pts[i], pts[i + 1]
        d = sub(c, a); l2 = d[0] * d[0] + d[1] * d[1]
        t = 0.0 if l2 < 1e-12 else min(1.0, max(0.0, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2))
        q = lerp(a, c, t)
        dd = dist(p, q)
        if dd < best: best, bq = dd, q
    return best, bq


def in_ring(p, ring):
    x, y = p; ins = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]; xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            ins = not ins
        j = i
    return ins


def hull(points):
    pts = sorted(set((round(p[0], 3), round(p[1], 3)) for p in points))
    def cross(o, a, c): return (a[0] - o[0]) * (c[1] - o[1]) - (a[1] - o[1]) * (c[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]          # counter-clockwise


# ------------------------------------------------------------------------------------ model
reset()
b = Builder('main_gate')
PAL.update({'name_wall': '#F1E5BD', 'cabin': '#EFE9DA', 'kerb_white': '#E9E5DA', 'kerb_black': '#1D1C1B', 'hedge_maroon': '#6A3B33',
            'hedge_green': '#4E6A30', 'asphalt_new': '#3F3B3C', 'boom_red': '#C8261F', 'steel_galv': '#A7ADB0', 'magenta': '#B03578',
            'sign_green': '#0F5A3A', 'jar_blue': '#2E7FC4', 'khaki': '#B8A277', 'paper': '#F4F1E6', 'plastic_red': '#C8402E',
            'plastic_yellow': '#E0A21A', 'screen': '#9FD0FF'})
CREAM = b.mat('plaster_name_wall', 'name_wall')
CAB = b.mat('plaster_cabin', 'cabin')
PAVER = b.mat('paver_pink', 'paver_pink')
WHITE = b.mat('paint_white', 'kerb_white', rough=0.7)
BLACK = b.mat('paint_black', 'kerb_black', rough=0.6)
HEDGE = b.mat('grass_hedge_green', 'hedge_green', rough=1.0)
MAROON = b.mat('grass_hedge_maroon', 'hedge_maroon', rough=1.0)
ASPH = b.mat('asphalt_apron', 'asphalt_new', rough=0.95)
YELLOW = b.mat('paint_yellow', 'plastic_yellow', rough=0.6)
RED = b.mat('paint_red', 'boom_red', rough=0.55)
GLASS = b.mat('glass_cabin', 'glass', alpha=0.3, two_sided=True)
WOOD = b.mat('wood_brown', 'door_wood')
STEEL = b.mat('metal_steel', 'steel_galv', rough=0.45, metal=0.6)
LAMP = b.mat('night_lamp', 'bulb_warm', emit=2.4)
FLOWER = b.mat('flower_magenta', 'magenta', rough=0.9)
# interior only
TUBE = b.mat('emit_tube', 'tube', emit=1.6)
SCREEN = b.mat('emit_screen', 'screen', emit=0.9)
PAPER = b.mat('paper_white', 'paper', rough=0.9)
BLUE = b.mat('plastic_blue', 'jar_blue', rough=0.35)
FLOOR = b.mat('tile_floor', 'offwhite', rough=0.4)


def ribbon(m, pts, o0, o1, lift, skirt=0.25, sides='ab', closed=False, top=True, flat=False):
    """A strip lying on the terrain along `pts`, between left offsets o0 and o1 (o1 > o0), its top `lift`
    above the ground. sides: 'a' = face at o0, 'b' = face at o1. flat: one height per cross-section."""
    nn = normals(pts, closed)
    A = [add(p, mul(n, o0)) for p, n in zip(pts, nn)]
    B = [add(p, mul(n, o1)) for p, n in zip(pts, nn)]
    za = [T(*p) + lift for p in A]
    zb = [T(*p) + lift for p in B]
    if flat:
        za = zb = [max(u, v) for u, v in zip(za, zb)]
    cnt = len(pts) if closed else len(pts) - 1
    for i in range(cnt):
        j = (i + 1) % len(pts)
        if top:
            b.quad(m, (A[i][0], A[i][1], za[i]), (A[j][0], A[j][1], za[j]), (B[j][0], B[j][1], zb[j]), (B[i][0], B[i][1], zb[i]), face=(0, 0, 1))
        if 'a' in sides:
            fn = mul(nn[i], -1)
            b.quad(m, (A[i][0], A[i][1], za[i] - lift - skirt), (A[j][0], A[j][1], za[j] - lift - skirt), (A[j][0], A[j][1], za[j]), (A[i][0], A[i][1], za[i]),
                   uv=[(i * 1.0, 0), (i * 1.0 + 1, 0), (i * 1.0 + 1, lift + skirt), (i * 1.0, lift + skirt)], face=(fn[0], fn[1], 0))
        if 'b' in sides:
            fn = nn[i]
            b.quad(m, (B[i][0], B[i][1], zb[i] - lift - skirt), (B[j][0], B[j][1], zb[j] - lift - skirt), (B[j][0], B[j][1], zb[j]), (B[i][0], B[i][1], zb[i]),
                   uv=[(i * 1.0, 0), (i * 1.0 + 1, 0), (i * 1.0 + 1, lift + skirt), (i * 1.0, lift + skirt)], face=(fn[0], fn[1], 0))


def kerb(pts, o0, o1, h=0.16, closed=False, skirt=0.3):
    """Black and white painted kerb stones (visual_style.md: paint at the gate roundabout)."""
    cnt = len(pts) if closed else len(pts) - 1
    for i in range(cnt):
        seg = [pts[i], pts[(i + 1) % len(pts)]]
        ribbon(WHITE if i % 2 == 0 else BLACK, seg, o0, o1, h, skirt=skirt, sides='ab', flat=True)


def ground_col(pts, o0, o1, lift, every=2, name='path'):
    """Walkable colliders under a ribbon: one sloped box per `every` stations."""
    nn = normals(pts)
    for i in range(0, len(pts) - 1, every):
        j = min(len(pts) - 1, i + every)
        a = add(pts[i], mul(nn[i], (o0 + o1) / 2)); c = add(pts[j], mul(nn[j], (o0 + o1) / 2))
        if dist(a, c) < 0.05:
            continue
        b.collider_ramp((a[0], a[1], T(*a) + lift), (c[0], c[1], T(*c) + lift), abs(o1 - o0), 0.5, name=name)


def tbox(m, centre, size, rot=0.0, base=None, collide=False, name='b', **kw):
    """Box standing on the terrain at `centre` (x, y); size = (sx, sy, height). base: extra height above ground."""
    z0 = T(centre[0], centre[1]) + (base or 0.0)
    b.obox(m, (centre[0], centre[1], z0 + size[2] / 2), size, rot, collide=collide, name=name, **kw)
    return z0


def twall(m, a, c, h, t=0.3, bay=3.2, drop=0.6, coping=True, collide=True, name='wall'):
    """Plastered wall from a to c that steps with the ground, with a coping."""
    Lw = dist(a, c)
    k = max(1, int(round(Lw / bay)))
    rot = ang(sub(c, a))
    for i in range(k):
        p, q = lerp(a, c, i / k), lerp(a, c, (i + 1) / k)
        mid = lerp(p, q, 0.5)
        zt = max(T(*p), T(*q)) + h
        zb = min(T(*p), T(*q)) - drop
        b.obox(m, (mid[0], mid[1], (zt + zb) / 2), (Lw / k + 0.01, t, zt - zb), rot, collide=collide, name=name, skip='z')
        if coping:
            b.obox(m, (mid[0], mid[1], zt + 0.04), (Lw / k + 0.01, t + 0.1, 0.08), rot)


def pier(m, p, h, s=0.5, collide=True, name='pier'):
    """Square gate pier with a stepped cap."""
    z0 = T(*p)
    b.box(m, (p[0] - s / 2, p[1] - s / 2, z0 - 0.5), (p[0] + s / 2, p[1] + s / 2, z0 + h), collide=collide, name=name, skip='z')
    b.box(m, (p[0] - s / 2 - 0.06, p[1] - s / 2 - 0.06, z0 + h), (p[0] + s / 2 + 0.06, p[1] + s / 2 + 0.06, z0 + h + 0.1))
    b.box(m, (p[0] - s / 2 + 0.05, p[1] - s / 2 + 0.05, z0 + h + 0.1), (p[0] + s / 2 - 0.05, p[1] + s / 2 - 0.05, z0 + h + 0.2))
    return z0 + h + 0.2


def bar_gate(hinge, direction, width, z0, h=2.05, collide=True, name='gate'):
    """Black vertical-bar steel gate leaf standing open (visual_style.md section 6)."""
    with b.at((hinge[0], hinge[1], z0), direction):
        b.box(BLACK, (0, -0.03, 0.12), (width, 0.03, 0.2))
        b.box(BLACK, (0, -0.03, h - 0.08), (width, 0.03, h))
        b.box(BLACK, (0, -0.03, 1.0), (width, 0.03, 1.06))
        b.box(BLACK, (0, -0.035, 0.05), (0.07, 0.035, h + 0.05))
        b.box(BLACK, (width - 0.07, -0.035, 0.05), (width, 0.035, h + 0.05))
        n = max(3, int(width / 0.13))
        for i in range(1, n):
            x = width * i / n
            b.box(BLACK, (x - 0.011, -0.011, 0.2), (x + 0.011, 0.011, h + 0.1), skip='z')
        if collide:
            b.collider_box((width / 2, 0, h / 2), (width / 2, 0.06, h / 2), name=name)


def bowl_planter(p, r=0.62, flower=FLOWER):
    """Cream bowl with bougainvillea (the avenue planters)."""
    z = T(*p)
    b.cyl(CREAM, p, 0.3, z, z + 0.12, 10, cap=False)
    b.cyl(CREAM, p, 0.34, z + 0.12, z + 0.5, 10, cap=False, r_top=r)
    b.cyl(CREAM, p, r + 0.05, z + 0.5, z + 0.56, 10)
    b.cyl(HEDGE, p, r * 0.8, z + 0.56, z + 0.9, 8, cap=False, r_top=r * 1.1)
    b.cyl(flower, p, r * 1.15, z + 0.9, z + 1.25, 8, cap=True, r_top=r * 0.5)
    b.collider_cyl((p[0], p[1], z + 0.45), r, 0.45, name='planter')


def bollard(p, h=0.85):
    z = T(*p)
    b.cyl(STEEL, p, 0.075, z, z + h, 8, cap=True)
    b.cyl(YELLOW, p, 0.082, z + h - 0.22, z + h - 0.08, 8, cap=False)
    b.collider_cyl((p[0], p[1], z + h / 2), 0.09, h / 2, name='bollard')


def mast(p, name, h=9.0, look=0.0, arms=2):
    """Tall galvanised pole with flat lamp arms (the panorama shows these on the forecourt lawns)."""
    z = T(*p)
    b.cyl(STEEL, p, 0.16, z - 0.3, z + 0.5, 8, cap=True)
    b.cyl(STEEL, p, 0.11, z + 0.5, z + h, 8, cap=True, r_top=0.07)
    d = (math.cos(math.radians(look)), math.sin(math.radians(look)))
    for k in range(arms):
        s = 1 if k == 0 else -1
        tip = (p[0] + d[0] * 1.9 * s, p[1] + d[1] * 1.9 * s)
        b.tube(STEEL, (p[0], p[1], z + h - 0.15), (tip[0], tip[1], z + h + 0.12), 0.04, 6)
        with b.at((tip[0], tip[1], z + h + 0.1), look + (0 if s > 0 else 180)):
            b.box(STEEL, (-0.15, -0.16, 0.0), (0.6, 0.16, 0.1))
            b.box(LAMP, (-0.1, -0.13, -0.03), (0.55, 0.13, 0.0))
        b.light(f'{name}_{k}', (tip[0], tip[1], z + h - 0.2), color='#FFE9C4', power=30, range=26)
    b.collider_cyl((p[0], p[1], z + 1.5), 0.18, 1.8, name='mast')


def water_barrier(p, rot, m):
    """Water-filled plastic road barrier (visual_style.md section 5)."""
    z = T(*p)
    with b.at((p[0], p[1], z), rot):
        b.box(m, (-0.75, -0.24, 0.0), (0.75, 0.24, 0.22))
        b.poly(m, [(-0.75, -0.24, 0.22), (0.75, -0.24, 0.22), (0.75, -0.1, 0.85), (-0.75, -0.1, 0.85)], face=(0, -1, 0.3))
        b.poly(m, [(0.75, 0.24, 0.22), (-0.75, 0.24, 0.22), (-0.75, 0.1, 0.85), (0.75, 0.1, 0.85)], face=(0, 1, 0.3))
        b.quad(m, (-0.75, -0.1, 0.85), (0.75, -0.1, 0.85), (0.75, 0.1, 0.85), (-0.75, 0.1, 0.85), face=(0, 0, 1))
        b.poly(m, [(-0.75, -0.24, 0.22), (-0.75, -0.1, 0.85), (-0.75, 0.1, 0.85), (-0.75, 0.24, 0.22)], face=(-1, 0, 0))
        b.poly(m, [(0.75, -0.24, 0.22), (0.75, -0.1, 0.85), (0.75, 0.1, 0.85), (0.75, 0.24, 0.22)], face=(1, 0, 0))
        b.box(WHITE, (-0.5, -0.19, 0.42), (0.5, 0.19, 0.5))
        b.collider_box((0, 0, 0.43), (0.75, 0.24, 0.43), name='barrier')


def sign_post(p, look, name, text, w, h, z=2.0, bg='#0F5A3A', fg='#ffffff', pole=True, **style):
    """Board on a steel post; `look` = the direction readers stand in."""
    zt = T(*p)
    d = (math.cos(math.radians(look)), math.sin(math.radians(look)))
    if pole:
        b.cyl(STEEL, p, 0.035, zt, zt + z + h / 2 + 0.05, 6, cap=True)
        b.collider_cyl((p[0], p[1], zt + 1.0), 0.06, 1.0, name='signpost')
    with b.at((p[0] + d[0] * 0.045, p[1] + d[1] * 0.045, zt + z), look - 90):
        b.box(STEEL, (-w / 2 - 0.02, 0.0, -h / 2 - 0.02), (w / 2 + 0.02, 0.02, h / 2 + 0.02))
    b.sign(name, (p[0] + d[0] * 0.07, p[1] + d[1] * 0.07, zt + z), look, text, w, h, bg=bg, fg=fg, **style)


# ==================================================================================== 1. the cabin island
ISL = LANE_HW + 0.19 - abs(0)                     # half width: the lane edges, plus the kerb line of the lanes
ISL = abs(LANE_IN_X) - LANE_HW + 0.19
NOSE_Y, TAIL_Y = -5.2, 5.6
isl = []
for i in range(0, 13):                            # south nose (towards the roundabout)
    a = math.pi + math.pi * i / 12
    isl.append((ISL * math.cos(a), NOSE_Y + 3.55 * math.sin(a)))
for i in range(0, 13):                            # north end (the avenue median starts here)
    a = math.pi * i / 12
    isl.append((ISL * math.cos(a), TAIL_Y + 2.7 * math.sin(a)))
isl_s = resample(isl, 0.62, closed=True)
ZI = Tmax(isl_s) + 0.17                           # island top: level, a kerb above the highest ground under it
KW = 0.22
nn = normals(isl_s, closed=True)
inner = [add(p, mul(n, KW)) for p, n in zip(isl_s, nn)]     # ring is clockwise? make sure the offset goes inwards
if dist(inner[0], (0, 0)) > dist(isl_s[0], (0, 0)):
    inner = [add(p, mul(n, -KW)) for p, n in zip(isl_s, nn)]
for i in range(len(isl_s)):
    j = (i + 1) % len(isl_s)
    m = WHITE if i % 2 == 0 else BLACK
    o0, o1, i0, i1 = isl_s[i], isl_s[j], inner[i], inner[j]
    fn = unit(sub(lerp(o0, o1, 0.5), lerp(i0, i1, 0.5)))
    b.quad(m, (o0[0], o0[1], ZI - 0.6), (o1[0], o1[1], ZI - 0.6), (o1[0], o1[1], ZI), (o0[0], o0[1], ZI), face=(fn[0], fn[1], 0))
    b.quad(m, (o0[0], o0[1], ZI), (o1[0], o1[1], ZI), (i1[0], i1[1], ZI), (i0[0], i0[1], ZI), face=(0, 0, 1))
b.poly(PAVER, [(p[0], p[1], ZI) for p in inner], face=(0, 0, 1))
b.collider_box((0, (NOSE_Y + TAIL_Y) / 2, ZI - 0.4), (ISL, (TAIL_Y - NOSE_Y) / 2, 0.4), name='island')
for k, (yc, ry) in enumerate(((NOSE_Y, -3.55), (TAIL_Y, 2.7))):
    for f, wf in ((0.3, 0.95), (0.6, 0.8), (0.85, 0.52), (0.97, 0.24)):
        y0, y1 = yc + ry * (f - 0.3 if f > 0.3 else 0), yc + ry * f
        lo, hi = min(y0, y1), max(y0, y1)
        if hi - lo > 0.02:
            b.collider_box((0, (lo + hi) / 2, ZI - 0.4), (ISL * wf, (hi - lo) / 2, 0.4), name='island_end')

# ---- the gatehouse: chamfered room to the south, open porch to the north, flat slab with the ring on top
FL = ZI + 0.03
RW, RS, RC = 1.9, -3.5, -2.35           # room half width, south face, where the chamfer starts
WALL_H = 2.75
ROOM = [(-RW, 0.0), (-RW, RC), (-0.95, RS), (0.95, RS), (RW, RC), (RW, 0.0)]
b.slab(FLOOR, -RW, RS, RW, 0.0, ZI - 0.02, FL, collide=False)
b.slab(PAVER, -ISL + KW, 0.0, ISL - KW, 3.3, ZI - 0.02, FL, collide=False)
WIN = dict(z0=0.95, z1=2.15, kind='window')
b.wall(CAB, ROOM[0], ROOM[1], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.55, w=1.25, **WIN)], name='cabin')            # west: hatch to the IN lane
b.wall(CAB, ROOM[1], ROOM[2], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.22, w=1.05, **WIN)], name='cabin')
b.wall(CAB, ROOM[2], ROOM[3], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.2, w=1.5, **WIN)], name='cabin')
b.wall(CAB, ROOM[3], ROOM[4], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.22, w=1.05, **WIN)], name='cabin')
b.wall(CAB, ROOM[4], ROOM[5], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.55, w=1.25, **WIN)], name='cabin')            # east: hatch to the OUT lane
b.wall(CAB, ROOM[5], ROOM[0], FL, FL + WALL_H, t=0.2, openings=[dict(s=0.5, w=0.95, z0=0, z1=2.1, kind='door'), dict(s=2.0, w=1.2, **WIN)], name='cabin')
for (p, q, s, w) in ((ROOM[0], ROOM[1], 0.55, 1.25), (ROOM[1], ROOM[2], 0.22, 1.05), (ROOM[2], ROOM[3], 0.2, 1.5), (ROOM[3], ROOM[4], 0.22, 1.05),
                     (ROOM[4], ROOM[5], 0.55, 1.25), (ROOM[5], ROOM[0], 2.0, 1.2)):
    with b.at((p[0], p[1], 0), ang(sub(q, p))):
        b.window(WOOD, GLASS, (0, 0), s, w, FL + 0.95, FL + 2.15, t=0.2, mullions=1)
b.door('cabin', (RW - 0.5, 0.0), FL, 0.95, 2.1, 180, WOOD, label='Security cabin')
# brown skirting band and the red extinguisher by the wall, as in the panorama
for p, q in zip(ROOM, ROOM[1:]):
    with b.at((p[0], p[1], 0), ang(sub(q, p))):
        b.box(WOOD, (0, -0.115, FL), (dist(p, q), -0.1, FL + 0.16))
b.cyl(RED, (-RW - 0.16, RC + 0.5), 0.075, FL + 0.25, FL + 0.75, 8)
b.cyl(BLACK, (-RW - 0.16, RC + 0.5), 0.03, FL + 0.75, FL + 0.84, 6)
# slab on four square pillars
SX, SY0, SY1 = 3.3, -4.35, 3.45
SZ = FL + WALL_H
for px in (-SX + 0.3, SX - 0.3):
    for py in (SY0 + 0.3, SY1 - 0.3):
        b.column(CAB, px, py, ZI, SZ, size=0.36, name='pillar')
CH = 0.9                                 # chamfered corners of the slab
SLAB = [(-SX + CH, SY0), (SX - CH, SY0), (SX, SY0 + CH), (SX, SY1 - CH), (SX - CH, SY1), (-SX + CH, SY1), (-SX, SY1 - CH), (-SX, SY0 + CH)]
b.poly(CAB, [(p[0], p[1], SZ) for p in SLAB], face=(0, 0, -1))
b.poly(CAB, [(p[0], p[1], SZ + 0.22) for p in SLAB], face=(0, 0, 1))
for i in range(len(SLAB)):
    p, q = SLAB[i], SLAB[(i + 1) % len(SLAB)]
    fn = left(unit(sub(p, q)))
    b.quad(CAB, (p[0], p[1], SZ), (q[0], q[1], SZ), (q[0], q[1], SZ + 0.22), (p[0], p[1], SZ + 0.22), face=(fn[0], fn[1], 0))
b.collider_box((0, (SY0 + SY1) / 2, SZ + 0.11), (SX - 0.25, (SY1 - SY0) / 2, 0.11), name='slab')
# the ring: a circular parapet standing on the slab, open in the middle (the shape you recognise from the air)
RCY, RR, RT, RH = -0.45, 2.85, 0.2, 0.95
NSEG = 28
for i in range(NSEG):
    a0, a1 = 2 * math.pi * i / NSEG, 2 * math.pi * (i + 1) / NSEG
    o0 = (RR * math.cos(a0), RCY + RR * math.sin(a0)); o1 = (RR * math.cos(a1), RCY + RR * math.sin(a1))
    i0 = ((RR - RT) * math.cos(a0), RCY + (RR - RT) * math.sin(a0)); i1 = ((RR - RT) * math.cos(a1), RCY + (RR - RT) * math.sin(a1))
    z0, z1 = SZ + 0.22, SZ + 0.22 + RH
    u0, u1 = RR * a0, RR * a1
    b.quad(CAB, (o0[0], o0[1], z0), (o1[0], o1[1], z0), (o1[0], o1[1], z1), (o0[0], o0[1], z1), uv=[(u0, 0), (u1, 0), (u1, RH), (u0, RH)], face=(math.cos(a0), math.sin(a0), 0))
    b.quad(CAB, (i1[0], i1[1], z0), (i0[0], i0[1], z0), (i0[0], i0[1], z1), (i1[0], i1[1], z1), uv=[(u1, 0), (u0, 0), (u0, RH), (u1, RH)], face=(-math.cos(a0), -math.sin(a0), 0))
    b.quad(CAB, (o0[0], o0[1], z1), (o1[0], o1[1], z1), (i1[0], i1[1], z1), (i0[0], i0[1], z1), face=(0, 0, 1))
for i in range(8):
    a = 2 * math.pi * (i + 0.5) / 8
    c = ((RR - RT / 2) * math.cos(a), RCY + (RR - RT / 2) * math.sin(a))
    b.collider_box((c[0], c[1], SZ + 0.22 + RH / 2), (RT / 2 + 0.03, RR * math.tan(math.pi / 8), RH / 2), rot_z=math.degrees(a), name='ring')
# the board on the ring: plain lettering on a pale board with coloured strips at both ends (no crest)
BZ = SZ + 0.22 + RH / 2 + 0.02
b.box(WHITE, (-1.95, RCY - RR - 0.07, BZ - 0.42), (1.95, RCY - RR + 0.3, BZ + 0.42))
for sx in (-1, 1):
    b.box(YELLOW, (sx * 1.95 - 0.02 * sx - (0.12 if sx > 0 else 0), RCY - RR - 0.08, BZ - 0.42), (sx * 1.95 - 0.02 * sx + (0.12 if sx < 0 else 0), RCY - RR - 0.06, BZ + 0.42))
    b.box(RED, (sx * 1.8 - (0.1 if sx > 0 else 0), RCY - RR - 0.08, BZ - 0.42), (sx * 1.8 + (0.1 if sx < 0 else 0), RCY - RR - 0.06, BZ + 0.42))
    b.box(BLUE, (sx * 1.66 - (0.1 if sx > 0 else 0), RCY - RR - 0.08, BZ - 0.42), (sx * 1.66 + (0.1 if sx < 0 else 0), RCY - RR - 0.06, BZ + 0.42))
b.sign('cabin_board', (0, RCY - RR - 0.085, BZ), -90, 'BITS Pilani|K K Birla Goa Campus', 3.0, 0.78, bg='#E9E5DA', fg='#1B2A5C', weight=700)
# two floodlights on the roof
for sx in (-1, 1):
    fp = (sx * 2.2, RCY - 1.2)
    b.cyl(STEEL, fp, 0.03, SZ + 0.22 + RH, SZ + 0.22 + RH + 0.55, 6)
    with b.at((fp[0], fp[1] - 0.08, SZ + 0.22 + RH + 0.55), 0):
        b.box(BLACK, (-0.16, -0.08, -0.1), (0.16, 0.08, 0.1))
        b.box(LAMP, (-0.13, -0.09, -0.08), (0.13, -0.08, 0.08))
    b.light(f'flood_{"w" if sx < 0 else "e"}', (fp[0] * 1.4, RCY - 4.6, SZ - 0.2), color='#FFF2D6', power=24, range=20)
b.light('porch', (0, 1.8, SZ - 0.3), color='#FFE2B0', power=13, range=11)
b.box(LAMP, (-0.5, 1.75, SZ - 0.07), (0.5, 1.87, SZ - 0.02))

# ---- porch: the visitor desk and the guards' plastic chairs (oguwcBgWSTo t=354 shows them under the canopy)
def chair(p, look, m=RED):
    with b.at((p[0], p[1], FL), look):
        b.box(m, (-0.22, -0.22, 0.4), (0.22, 0.22, 0.44))
        b.box(m, (-0.24, -0.22, 0.44), (-0.2, 0.22, 0.85))
        for lx in (-0.2, 0.2):
            for ly in (-0.2, 0.2):
                b.box(m, (lx - 0.02, ly - 0.02, 0.0), (lx + 0.02, ly + 0.02, 0.4), skip='zZ')
    b.seat(f'chair_{len(b.empties)}', (p[0], p[1], FL + 0.44), look)


def table(lo, hi, h=0.76, m=WOOD):
    b.box(m, (lo[0], lo[1], FL + h - 0.04), (hi[0], hi[1], FL + h))
    for lx in (lo[0] + 0.05, hi[0] - 0.05):
        for ly in (lo[1] + 0.05, hi[1] - 0.05):
            b.box(STEEL, (lx - 0.02, ly - 0.02, FL), (lx + 0.02, ly + 0.02, FL + h - 0.04), skip='zZ')
    b.collider_box(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, FL + h / 2), ((hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2, h / 2), name='table')


table((-2.5, 0.75), (-1.3, 1.4))
b.box(PAPER, (-2.2, 0.9, FL + 0.76), (-1.75, 1.22, FL + 0.79))
b.box(BLUE, (-1.62, 1.0, FL + 0.76), (-1.5, 1.04, FL + 0.9))
b.marker('info', 'visitor_register', (-1.97, 1.06, FL + 0.82), title='Visitor Register: Main Gate',
         text='Date | Name | Coming from | To meet | Vehicle no. | In | Out | Sign\n'
              '12/11 | Suresh N. (parent) | Pune | Ward, AH-4 | MH12 •• 4471 | 10:05 | 17:40 | S.N.\n'
              '12/11 | Courier, Blue Arrow | Vasco | Hostel office CH-3 | two-wheeler | 11:20 | 11:35 | ok\n'
              '12/11 | Dr. A. Kamat (guest lecture) | Panaji | Dept. of Physics | GA07 •• 2210 | 13:50 | | \n'
              'Visitors: photo ID dikhana zaroori hai. Gate par gaadi mat rokna.')
chair((2.35, 0.95), 0)
chair((2.35, 2.05), 0)
chair((-1.9, 2.15), -90, m=BLUE)
b.npc('guard_canopy', (2.35, 0.95, FL + 0.44), look=0, role='guard', pose='sit',
      line='ID card dikhao beta. Raat ko 10:30 ke baad entry register mein likhni padegi.')
b.npc('guard_gate', (-3.05, -5.6, ZI), look=180, role='guard', pose='stand',
      line='Gaadi dheere. Boom uthne do, phir aage badho.')
b.marker('sound', 'guards', (1.5, 1.6, FL + 1.2), kind='chatter', radius=7.0)

# ---- inside the cabin
with b.obj('INT_cabin'):
    b.slab(CAB, -RW, RS, RW, 0.0, SZ - 0.05, SZ - 0.01, collide=False)
    # desk under the front window with the out-register, a monitor and the walkie-talkie charger
    b.box(WOOD, (-1.25, RS + 0.14, FL + 0.72), (1.25, RS + 0.78, FL + 0.76))
    b.box(WOOD, (-1.25, RS + 0.14, FL), (-1.2, RS + 0.78, FL + 0.72)); b.box(WOOD, (1.2, RS + 0.14, FL), (1.25, RS + 0.78, FL + 0.72))
    b.box(WOOD, (0.55, RS + 0.16, FL + 0.3), (1.2, RS + 0.76, FL + 0.72))
    b.collider_box((0, RS + 0.46, FL + 0.38), (1.25, 0.32, 0.38), name='desk')
    b.box(PAPER, (-0.42, RS + 0.3, FL + 0.76), (0.12, RS + 0.68, FL + 0.8))             # the out-register, open
    b.box(BLACK, (-0.16, RS + 0.3, FL + 0.8), (-0.14, RS + 0.68, FL + 0.805))
    b.box(BLUE, (0.2, RS + 0.42, FL + 0.76), (0.34, RS + 0.46, FL + 0.9))                # pen stand
    b.box(BLACK, (-1.1, RS + 0.25, FL + 0.76), (-0.62, RS + 0.33, FL + 1.12))            # CCTV monitor
    b.box(SCREEN, (-1.07, RS + 0.33, FL + 0.82), (-0.65, RS + 0.335, FL + 1.09))
    b.box(BLACK, (0.7, RS + 0.3, FL + 0.76), (1.0, RS + 0.5, FL + 0.82))                 # charger with two handsets
    b.box(BLACK, (0.74, RS + 0.34, FL + 0.82), (0.8, RS + 0.4, FL + 1.0)); b.box(BLACK, (0.88, RS + 0.34, FL + 0.82), (0.94, RS + 0.4, FL + 1.0))
    b.marker('info', 'out_register', (-0.15, RS + 0.5, FL + 0.84), title='Out Register: Main Gate',
             text='Sr | Name | Hostel / Room | Out-time | In-time | Purpose | Sign\n'
                  '41 | Rohan M. | AH-2 / 217 | 16:10 | 21:55 | Vasco, market | R.M.\n'
                  '42 | Sneha P. | CH-4 / 108 | 16:25 | 20:40 | Panaji, dinner with parents | S.P.\n'
                  '43 | Kabir S. | DH-1 / 312 | 17:05 | 22:28 | Bogmalo | K.S.\n'
                  '44 | Aditi R. | CH-1 / 221 | 17:30 | | Airport drop, friend | A.R.\n'
                  '45 | Tanmay G. | AH-7 / 146 | 18:02 | | Margao station | T.G.\n'
                  'In-time 10:30 pm. Late entry: warden ko report.')
    # the guard's chair and a second stool
    with b.at((0.0, RS + 1.35, FL), 0):
        b.box(BLACK, (-0.24, -0.24, 0.42), (0.24, 0.24, 0.48)); b.box(BLACK, (-0.24, 0.2, 0.48), (0.24, 0.26, 1.0))
        b.cyl(STEEL, (0, 0), 0.03, 0.08, 0.42, 6); b.cyl(BLACK, (0, 0), 0.26, 0.0, 0.08, 8)
    b.seat('cabin_chair', (0.0, RS + 1.35, FL + 0.48), -90)
    b.npc('guard_cabin', (0.0, RS + 1.35, FL + 0.48), look=-90, role='guard', pose='sit',
          line='Out-pass hai? Register mein naam, room number aur time likh do.')
    b.cyl(BLUE, (-1.5, -0.45), 0.14, FL + 0.55, FL + 1.0, 10); b.cyl(WHITE, (-1.5, -0.45), 0.17, FL, FL + 0.55, 8)   # water jar on its stand
    b.collider_cyl((-1.5, -0.45, FL + 0.5), 0.18, 0.5, name='jar')
    b.box(WOOD, (-RW + 0.1, -1.9, FL + 1.25), (-RW + 0.13, -1.1, FL + 1.85))             # key board on the west pier
    for i in range(10):
        b.box(STEEL, (-RW + 0.13, -1.82 + 0.075 * i, FL + 1.5 + 0.12 * (i % 2)), (-RW + 0.14, -1.79 + 0.075 * i, FL + 1.6 + 0.12 * (i % 2)))
    b.cyl(WHITE, (0, 0), 0.01, 0, 0.01, 4)
    with b.at((RW - 0.105, -1.5, FL + 2.3), 90):                                          # wall clock
        b.cyl(WHITE, (0, 0), 0.17, 0.0, 0.03, 12)
    b.box(TUBE, (-0.6, -1.3, SZ - 0.1), (0.6, -1.22, SZ - 0.06))
    b.fan('cabin', (0, -1.9, SZ - 0.05), WHITE, WHITE, radius=0.55, drop=0.3, speed=11.0)
    b.light('cabin', (0, -1.6, SZ - 0.5), color='#F2F6FF', power=9, range=7, always=True)
    b.zone('cabin', (-RW + 0.1, RS + 0.1, FL - 0.05), (RW - 0.1, -0.1, SZ), cam=0, label='Main Gate: Security Cabin', place='main_gate')
    b.marker('sound', 'cabin_fan', (0, -1.9, FL + 2.2), kind='fan', radius=4.0)
    b.sign('intime', (RW - 0.105, -0.75, FL + 1.75), 180, 'CAMPUS IN-TIME|10:30 PM', 0.62, 0.3, bg='#FFFFFF', fg='#B01C1C', border='#B01C1C')

# ==================================================================================== 2. gates, lanes and booms
POST_H = 2.65
IPX = ISL - 0.27                                   # island-side gate posts stand on the island kerb
OPX = abs(LANE_IN_X) + LANE_HW + 0.31              # outer posts just outside the lane edge
for sx in (-1, 1):
    b.box(CREAM, (sx * IPX - 0.25, -0.25, ZI - 0.3), (sx * IPX + 0.25, 0.25, ZI + POST_H - 0.25), collide=True, name='gatepost')
    b.box(CREAM, (sx * IPX - 0.31, -0.31, ZI + POST_H - 0.25), (sx * IPX + 0.31, 0.31, ZI + POST_H - 0.15))
    b.box(CREAM, (sx * IPX - 0.2, -0.2, ZI + POST_H - 0.15), (sx * IPX + 0.2, 0.2, ZI + POST_H - 0.05))
    pier(CREAM, (sx * OPX, 0.0), POST_H, name='gatepost')
    zl = T(sx * (abs(LANE_IN_X)), 1.2)
    bar_gate((sx * (IPX + 0.3), 0.26), 90, 2.0, zl, name='gate')              # leaves swung open into the campus
    bar_gate((sx * (OPX - 0.3), 0.26), 90, 2.0, zl, name='gate')
# wall-end piers and the wicket gates beside them (the panorama shows a small bar gate at each wall end)
for sx, gw in ((-1, GW), (1, GE)):
    pier(CREAM, gw, POST_H, name='gatepost')
    inner_x = sx * (OPX + 0.25)
    wide = abs(gw[0] - inner_x) - 0.25
    twall(CREAM, (inner_x, 0.0), (inner_x + sx * 0.001, 0.0), 0.0) if False else None
    bar_gate((gw[0] - sx * 0.27, gw[1] + 0.25), 90, min(1.25, wide), T(gw[0], gw[1] + 0.8), h=1.9, name='wicket')

# boom barriers: kinematic nodes moved by the traffic plugin (pivot on the island, arm across the lane)
BOOM_Y = {'in': -4.6, 'out': 4.6}
ARM = abs(LANE_IN_X) + LANE_HW + 0.12 - (ISL - 0.42)
for key, sx, rot in (('in', -1, 180), ('out', 1, 0)):
    px, py = sx * (ISL - 0.42), BOOM_Y[key]
    b.box(YELLOW, (px - 0.2, py - 0.2, ZI), (px + 0.2, py + 0.2, ZI + 1.05), collide=True, name='boom_box')
    b.box(BLACK, (px - 0.21, py - 0.21, ZI + 0.3), (px + 0.21, py + 0.21, ZI + 0.42))
    b.box(BLACK, (px - 0.22, py - 0.22, ZI + 1.05), (px + 0.22, py + 0.22, ZI + 1.1))
    lane_z = T(sx * abs(LANE_IN_X), py)
    pivot_z = lane_z + 1.02
    with b.obj(f'BOOM_{key}', (px, py, pivot_z), rot, lane=key, length=float(ARM), rest=float(pivot_z - ZI)):
        n = int(math.ceil(ARM / 0.5))
        for i in range(n):
            x0, x1 = 0.12 + (ARM - 0.12) * i / n, 0.12 + (ARM - 0.12) * (i + 1) / n
            b.box(RED if i % 2 == 0 else WHITE, (x0, -0.035, -0.05), (x1, 0.035, 0.05), skip='xX' if 0 < i < n - 1 else ('x' if i == n - 1 else 'X'))
        b.box(RED, (-0.55, -0.05, -0.07), (0.12, 0.05, 0.07))
        b.box(WHITE, (-0.75, -0.09, -0.13), (-0.5, 0.09, 0.13))
        b.cyl(RED, (ARM - 1.3, 0), 0.16, -0.38, -0.36, 10)
        b.tube(RED, (ARM - 1.3, 0, -0.05), (ARM - 1.3, 0, -0.36), 0.012, 4)
    # the fork the arm rests in, on the footpath side
    rx = sx * (abs(LANE_IN_X) + LANE_HW + 0.3)
    zr = T(rx, py)
    b.cyl(BLACK, (rx, py), 0.04, zr, pivot_z - 0.08, 6)
    b.box(BLACK, (rx - 0.05, py - 0.09, pivot_z - 0.09), (rx + 0.05, py + 0.09, pivot_z - 0.06))
    b.collider_cyl((rx, py, (zr + pivot_z) / 2), 0.06, (pivot_z - zr) / 2, name='boom_rest')
    # stop line and the plugin's stop marker (a vehicle waits here until the arm is up)
    sy = py - 1.6 if key == 'in' else py + 1.6
    lx = LANE_IN_X if key == 'in' else LANE_OUT_X
    ribbon(WHITE, [(lx - LANE_HW + 0.25, sy), (lx, sy), (lx + LANE_HW - 0.25, sy)], -0.15, 0.15, 0.022, sides='', skirt=0)
    b.marker('stop', key, (lx, sy, T(lx, sy)), facing(90 if key == 'in' else -90), boom=f'BOOM_{key}')

# speed breakers painted yellow and black, one before each boom
for key, lx, sy in (('in', LANE_IN_X, -7.3), ('out', LANE_OUT_X, 8.4)):
    n = 9
    for i in range(n):
        x0 = lx - LANE_HW + 0.12 + (2 * LANE_HW - 0.24) * i / n
        x1 = lx - LANE_HW + 0.12 + (2 * LANE_HW - 0.24) * (i + 1) / n
        m = YELLOW if i % 2 == 0 else BLACK
        prof = [(-0.55, 0.0), (-0.3, 0.055), (0.0, 0.075), (0.3, 0.055), (0.55, 0.0)]
        for (u0, h0), (u1, h1) in zip(prof, prof[1:]):
            b.quad(m, (x0, sy + u0, T(x0, sy + u0) + h0 + 0.012), (x1, sy + u0, T(x1, sy + u0) + h0 + 0.012),
                   (x1, sy + u1, T(x1, sy + u1) + h1 + 0.012), (x0, sy + u1, T(x0, sy + u1) + h1 + 0.012), face=(0, 0, 1))
    b.collider_ramp((lx - LANE_HW, sy, T(lx - LANE_HW, sy) + 0.06), (lx + LANE_HW, sy, T(lx + LANE_HW, sy) + 0.06), 0.7, 0.3, name='breaker')
    b.marker('breaker', key, (lx, sy, T(lx, sy)))

# IN / OUT boards on the outer posts and the speed limit inside (the "30" ring is from keJeFrR0PAk t=84)
b.sign('lane_in', (-OPX, -0.262, T(-OPX, 0) + 2.05), -90, 'IN', 0.42, 0.3, bg='#0F5A3A', fg='#ffffff')
b.sign('lane_out', (OPX, 0.262, T(OPX, 0) + 2.05), 90, 'OUT', 0.46, 0.3, bg='#0F5A3A', fg='#ffffff')
sign_post((-OPX - 0.75, 9.5), -90, 'limit', '30', 0.5, 0.5, z=2.1, bg='#ffffff', fg='#111111', border='#C8201A', size=0.9)

# ==================================================================================== 3. footpaths beside the lanes and round to the name walls
def loop_left(i0, i1):
    return offset(LOOP, LOOP_HW)[i0:i1 + 1]


# west: north-going, footpath on the left. Loop points 0..5 are the west arc, then the IN lane's west edge.
west_line = loop_left(0, 4) + [(LANE_IN_X - LANE_HW, -9.4), (LANE_IN_X - LANE_HW, -6.0), (LANE_IN_X - LANE_HW, 17.0)]
# east: south-going, footpath on the left again. The OUT lane's east edge, then loop points 11..17 (east arc).
east_line = [(LANE_OUT_X + LANE_HW, 17.0), (LANE_OUT_X + LANE_HW, -6.0), (LANE_OUT_X + LANE_HW, -9.4)] + loop_left(12, 17)
PATH_W = 2.25
paths = {}
for key, line in (('w', west_line), ('e', east_line)):
    line = resample(chaikin(line, 2), 0.62)
    paths[key] = line
    kerb(line, -0.03, 0.2, h=0.17)
    ribbon(PAVER, line, 0.2, PATH_W, 0.15, sides='b', skirt=0.35)
    ribbon(ASPH, line, -0.75, -0.03, 0.03, sides='', skirt=0)            # gutter strip, hides the soft edge of the painted road
    ground_col(line, -0.03, PATH_W, 0.15, every=4, name='footpath')
    # bollards between footpath and lane on the approach to the wicket
    for y in (-2.2, -4.4, -6.6, -8.8):
        d, q = nearest_on(line, ((LANE_IN_X - LANE_HW) if key == 'w' else (LANE_OUT_X + LANE_HW), y))
        sxn = -1 if key == 'w' else 1
        bollard((q[0] + sxn * 0.42, q[1]))

# ==================================================================================== 4. name walls, wing walls and the planted beds under them
ROUND_C = (sum(p[0] for p in LOOP) / len(LOOP), sum(p[1] for p in LOOP) / len(LOOP))
LINE1, LINE2 = 'BIRLA INSTITUTE OF TECHNOLOGY AND SCIENCE , PILANI', 'K.K. BIRLA GOA CAMPUS'


def front_of(a, c):
    """unit normal of wall a-c that faces the roundabout"""
    n = left(unit(sub(c, a)))
    m = lerp(a, c, 0.5)
    return n if (ROUND_C[0] - m[0]) * n[0] + (ROUND_C[1] - m[1]) * n[1] > 0 else mul(n, -1)


def faced_wall(a, c, h, name, panel=None):
    """Cream wall standing just in front of the compound wall a-c (which stays as it is behind it)."""
    n = front_of(a, c)
    off = 0.17 + 0.16
    a2, c2 = add(a, mul(n, off)), add(c, mul(n, off))
    twall(CREAM, a2, c2, h, t=0.3, bay=3.3, name=name)
    Lw = dist(a2, c2)
    k = max(1, int(round(Lw / 3.3)))
    PANEL_L = 11.4
    for i in range(k + 1):
        # no piers behind the lettered panel: they are square to the map, not to the wall, so their corners
        # came through its face and cut notches in the letters
        if panel and abs(i / k - 0.5) * Lw < PANEL_L / 2 - 0.2:
            continue
        pier(CREAM, lerp(a2, c2, i / k), h + 0.28, s=0.46, name=name)
    if panel:
        # the taller lettered panel in the middle of the wall
        pl = PANEL_L
        d = unit(sub(c2, a2))
        mid = lerp(a2, c2, 0.5)
        p0, p1 = add(mid, mul(d, -pl / 2)), add(mid, mul(d, pl / 2))
        pp0, pp1 = add(p0, mul(n, 0.07)), add(p1, mul(n, 0.07))
        seg = resample([pp0, pp1], 1.0)
        zt = Tmax(seg) + h + 0.75
        zb = Tmin(seg) - 0.6
        rot = ang(d)
        b.obox(CREAM, (mid[0] + n[0] * 0.07, mid[1] + n[1] * 0.07, (zt + zb) / 2), (pl, 0.38, zt - zb), rot, collide=True, name=name, skip='z')
        b.obox(CREAM, (mid[0] + n[0] * 0.07, mid[1] + n[1] * 0.07, zt + 0.05), (pl + 0.16, 0.5, 0.1), rot)
        for e in (pp0, pp1):
            pier(CREAM, e, zt - T(*e) + 0.12, s=0.6, name=name)
        look = ang(n)
        face = add(mid, mul(n, 0.07 + 0.19 + 0.012))
        # Two lines of tall condensed black capitals, as on the real wall (owner's photos, 30 Dec 2026):
        # line 1 runs most of the length of the panel, line 2 sits centred under it. One board per line, so a line
        # can never come out in the wrong order; `px` keeps the long one sharp. Board height sets the letter height
        # (capitals = 0.56 of it: 0.35 m here). Line 1 measures 28.8 em in bold Helvetica or Arial, so at narrow 0.66
        # it is 9.2 m long and has 6 % to spare inside its board: the game never has to shrink one line and not the other.
        bh = 0.62
        z1, z2 = zt - 0.80, zt - 1.50
        for key, line, z in ((f'{panel}_1', LINE1, z1), (f'{panel}_2', LINE2, z2)):
            bw = min(pl - 0.5, len(line) * 0.235)
            # clear: the game keeps lamp posts and benches out of the strip in front of the long line
            b.sign(key, (face[0], face[1], z), look, line, bw, bh, bg='none', fg='#1A1A1A', weight=700, narrow=0.66,
                   px=2048 if bw > 6 else 1024, **({'clear': 5.0} if bw > 6 else {}))
    return n


W0, W1, W2, W3 = WALL[K_GATE], WALL[K_GATE - 1], WALL[K_GATE - 2], WALL[K_GATE - 3]      # west: gate end, corner, far corner, temple side
E0, E1, E2, E3 = WALL[K_GATE + 1], WALL[K_GATE + 2], WALL[K_GATE + 3], WALL[K_GATE + 4]  # east: gate end, corner, far corner, exit-road side
WALL_H0 = 2.5
faced_wall(W0, W1, WALL_H0, 'wing_w')
faced_wall(W1, W2, WALL_H0, 'name_w', panel='name_w')
faced_wall(W2, lerp(W2, W3, 9.9 / dist(W2, W3)), WALL_H0, 'wing_w2')
faced_wall(E0, E1, WALL_H0, 'wing_e')
faced_wall(E1, E2, WALL_H0, 'name_e', panel='name_e')
faced_wall(E2, lerp(E2, E3, 9.9 / dist(E2, E3)), WALL_H0, 'wing_e2')

# beds: clipped maroon hedge along the footpath, taller green hedge up to the wall (0QMVS7AQ6ho t=12)
def bed(key, wall_pts, y_max):
    line = paths[key]
    back = offset(line, PATH_W)
    nfront = front_of(wall_pts[0], wall_pts[1])
    front = [add(p, mul(front_of(wall_pts[min(i, len(wall_pts) - 2)], wall_pts[min(i, len(wall_pts) - 2) + 1]), 0.33 + 0.16)) for i, p in enumerate(wall_pts)]
    st = [p for p in back if p[1] < y_max]
    rows = []
    for p in st:
        d, q = nearest_on(front, p)
        if d < 0.5:
            rows.append(None); continue
        rows.append((p, q, d))
    for i in range(len(rows) - 1):
        if rows[i] is None or rows[i + 1] is None:
            continue
        (p0, q0, d0), (p1, q1, d1) = rows[i], rows[i + 1]
        fm = min(0.75, d0 * 0.45), min(0.75, d1 * 0.45)
        m0, m1 = lerp(p0, q0, fm[0] / d0), lerp(p1, q1, fm[1] / d1)
        hm, hg = 0.55, 0.95
        zp0, zp1, zm0, zm1, zq0, zq1 = T(*p0), T(*p1), T(*m0), T(*m1), T(*q0), T(*q1)
        fn = unit(sub(p0, q0))
        # maroon row: front face, top
        b.quad(MAROON, (p0[0], p0[1], zp0 + 0.1), (p1[0], p1[1], zp1 + 0.1), (p1[0], p1[1], zp1 + hm), (p0[0], p0[1], zp0 + hm), face=(fn[0], fn[1], 0))
        b.quad(MAROON, (p0[0], p0[1], zp0 + hm), (p1[0], p1[1], zp1 + hm), (m1[0], m1[1], zm1 + hm), (m0[0], m0[1], zm0 + hm), face=(0, 0, 1))
        # green row: step up, top
        b.quad(HEDGE, (m0[0], m0[1], zm0 + hm), (m1[0], m1[1], zm1 + hm), (m1[0], m1[1], zm1 + hg), (m0[0], m0[1], zm0 + hg), face=(fn[0], fn[1], 0))
        b.quad(HEDGE, (m0[0], m0[1], zm0 + hg), (m1[0], m1[1], zm1 + hg), (q1[0], q1[1], zq1 + hg), (q0[0], q0[1], zq0 + hg), face=(0, 0, 1))
        if i % 4 == 0:
            j = min(len(rows) - 1, i + 4)
            if rows[j] is not None:
                (p4, q4, d4) = rows[j]
                c0, c1 = lerp(p0, q0, 0.5), lerp(p4, q4, 0.5)
                wdt = (d0 + d4) / 2
                if dist(c0, c1) > 0.1:
                    b.collider_ramp((c0[0], c0[1], T(*c0) + hg), (c1[0], c1[1], T(*c1) + hg), wdt, 1.3, name='hedge')
    # close the two ends
    for r in (rows[0], rows[-1]):
        if r:
            p, q, d = r
            b.quad(HEDGE, (p[0], p[1], T(*p)), (q[0], q[1], T(*q)), (q[0], q[1], T(*q) + 0.95), (p[0], p[1], T(*p) + 0.55), face=None)


bed('w', [W0, W1, W2], -1.6)
bed('e', [E0, E1, E2], -1.6)

# ==================================================================================== 5. the roundabout garden
# The middle of the island is outside the play area (campus.json playHoles): a clipped hedge ring with the
# lamp mast in it gives that edge a visible reason.
HOLE = [L(p) for p in max(CJ['playHoles'], key=len)]
hc = (sum(p[0] for p in HOLE) / len(HOLE), sum(p[1] for p in HOLE) / len(HOLE))
isl_area = next(a for a in CJ['areas'] if a['id'] == 'w1479724983')
ic = L((isl_area['cx'], isl_area['cz']))
pts = [add(p, mul(unit(sub(p, hc)), 1.25)) for p in HOLE]
pts += [(ic[0] + 4.9 * math.cos(2 * math.pi * i / 16), ic[1] + 4.9 * math.sin(2 * math.pi * i / 16)) for i in range(16)]
garden = resample(hull(pts), 1.4, closed=True)        # counter-clockwise: left = inside
ribbon(HEDGE, garden, -0.4, 0.4, 1.1, skirt=0.2, sides='ab', closed=True)
for i in range(0, len(garden), 2):
    a, c = garden[i], garden[(i + 2) % len(garden)]
    mid = lerp(a, c, 0.5)
    b.collider_box((mid[0], mid[1], T(*mid) + 0.8), (dist(a, c) / 2 + 0.1, 0.42, 1.0), rot_z=ang(sub(c, a)), name='garden')
mast((hc[0], hc[1]), 'mast_island', h=9.5, look=ang(sub(ROUND_C, (0, 0))) + 90)
for i in range(6):
    a = 2 * math.pi * (i + 0.5) / 6
    q = (hc[0] + 2.0 * math.cos(a), hc[1] + 3.6 * math.sin(a))
    z = T(*q)
    b.cyl(HEDGE, q, 0.75, z, z + 0.55, 8, cap=False, r_top=0.6)
    b.cyl(FLOWER if i % 2 == 0 else YELLOW, q, 0.6, z + 0.55, z + 0.8, 8, r_top=0.25)

# ==================================================================================== 6. the forecourt edge
# Where the play polygon ends on open lawn there is a clipped hedge, so the invisible wall has a visible reason.
# Where it crosses a road mouth there is a painted line across the road and water-filled barriers at the sides.
fc_idx = [i for i in range(len(PLAY)) if nearest_on([L(p) for p in RING] + [L(RING[0])], L(PLAY[i]))[0] > 0.6
          and dist(L(PLAY[i]), (0, -35)) < 110]
runs, cur = [], []
for i in range(len(PLAY)):
    if i in fc_idx and (not cur or i == cur[-1] + 1):
        cur.append(i)
    elif cur:
        runs.append(cur); cur = [i] if i in fc_idx else []
if cur:
    runs.append(cur)
# the forecourt part of the ring wraps around index 0: join the pieces in ring order
fc = []
for r in sorted(runs, key=lambda r: (r[0] < len(PLAY) // 2, r[0])):
    fc += r
edge = []
for i in fc:
    p = L(PLAY[i])
    if not edge or dist(edge[-1], p) > 0.25:
        edge.append(p)
PLAY_L = [L(p) for p in PLAY]
ROADS_FC = [(LOOP, LOOP_HW), (SLIP, LOOP_HW), (EXIT, LOOP_HW), (LINK, LOOP_HW)]
TRUNK = [[L(p) for p in r['pts']] for r in CJ['roads'] if r['kind'] == 'trunk' and r['ref'] == 'NH566' or r['kind'] == 'trunk']
TRUNK = [[p for p in t if abs(p[0]) < 400 and abs(p[1]) < 400] for t in TRUNK]
TRUNK = [t for t in TRUNK if len(t) >= 2]
HWY_HW = 4.25


def edge_kind(p):
    for t in TRUNK:
        if nearest_on(t, p)[0] < HWY_HW + 1.3:
            for line, hw in ROADS_FC:
                if nearest_on(line, p)[0] < hw + 0.4:
                    return 'mouth'
            return 'highway'
    for line, hw in ROADS_FC:
        if nearest_on(line, p)[0] < hw + 0.9:
            return 'mouth'
    return 'lawn'


dense = resample(edge, 1.1)
kinds = [edge_kind(p) for p in dense]
hedge_runs, cur = [], []
for p, k in zip(dense, kinds):
    if k == 'lawn':
        cur.append(p)
    else:
        if len(cur) > 3: hedge_runs.append(cur)
        cur = []
if len(cur) > 3:
    hedge_runs.append(cur)
for run in hedge_runs:
    # which side is outside?
    n0 = normals(run)[len(run) // 2]
    probe = add(run[len(run) // 2], mul(n0, 0.6))
    sgn = -1 if in_ring(probe, PLAY_L) else 1
    ribbon(HEDGE, run, 0.05 * sgn if sgn > 0 else -0.85, 0.85 if sgn > 0 else -0.05, 0.9, skirt=0.2, sides='ab')
mouth_runs, cur = [], []
for p, k in zip(dense, kinds):
    if k == 'mouth':
        cur.append(p)
    else:
        if len(cur) > 2: mouth_runs.append(cur)
        cur = []
if len(cur) > 2:
    mouth_runs.append(cur)
MOUTHS = []
for run in mouth_runs:
    n0 = normals(run)[len(run) // 2]
    probe = add(run[len(run) // 2], mul(n0, 0.6))
    sgn = 1 if in_ring(probe, PLAY_L) else -1        # paint just inside the edge
    ribbon(WHITE, run, 0.25 * sgn if sgn > 0 else -0.55, 0.55 if sgn > 0 else -0.25, 0.024, sides='', skirt=0)
    for e, m in ((run[0], YELLOW), (run[-1], RED)):
        d = unit(sub(run[-1], run[0]))
        water_barrier(add(e, mul(mul(n0, sgn), 0.9)), ang(d), m)
    MOUTHS.append(lerp(run[0], run[-1], 0.5))

# ==================================================================================== 7. auto and taxi stand, delivery point, waiting student
sd = unit(sub(SLIP[-1], SLIP[-2])); sn = left(sd)                # the arrival road, towards the roundabout; left = north side
S0 = SLIP[-2]
def slip_pt(s, off): return add(add(S0, mul(sd, s)), mul(sn, off))
bay = resample([slip_pt(22.0, 0), slip_pt(44.0, 0)], 1.2)
ribbon(ASPH, bay, LOOP_HW - 0.2, LOOP_HW + 3.0, 0.035, sides='', skirt=0)
ribbon(WHITE, resample([slip_pt(22.0, 0), slip_pt(44.0, 0)], 1.2), LOOP_HW + 0.02, LOOP_HW + 0.14, 0.045, sides='', skirt=0)
for i, (s, kind) in enumerate(((25.0, 'auto'), (30.4, 'auto'), (37.4, 'taxi'))):
    p = slip_pt(s, LOOP_HW + 1.55)
    b.marker('park', f'{kind}{i + 1}', (p[0], p[1], T(*p)), facing(ang(sd)), kind=kind)
sp_ = slip_pt(42.6, LOOP_HW + 3.6)
sign_post(sp_, ang(mul(sn, -1)), 'stand', 'AUTO|TAXI', 0.8, 0.6, z=2.2, bg='#E0A21A', fg='#111111')
# a concrete bench for the drivers
bp = slip_pt(28.0, LOOP_HW + 4.6)
with b.at((bp[0], bp[1], T(*bp)), ang(sd)):
    b.box(CREAM, (-0.9, -0.22, 0.38), (0.9, 0.22, 0.46)); b.box(CREAM, (-0.8, -0.18, 0.0), (-0.62, 0.18, 0.38)); b.box(CREAM, (0.62, -0.18, 0.0), (0.8, 0.18, 0.38))
    b.collider_box((0, 0, 0.23), (0.9, 0.22, 0.23), name='bench')
b.seat('drivers_bench_a', (bp[0] - sd[0] * 0.45, bp[1] - sd[1] * 0.45, T(*bp) + 0.46), ang(mul(sn, -1)))
b.seat('drivers_bench_b', (bp[0] + sd[0] * 0.45, bp[1] + sd[1] * 0.45, T(*bp) + 0.46), ang(mul(sn, -1)))
ad = slip_pt(33.6, LOOP_HW + 3.9)
b.npc('auto_driver', (ad[0], ad[1], T(*ad)), look=ang(mul(sn, -1)), role='auto_driver', pose='stand',
      line='Vasco? Airport? Meter se nahi, fix rate hai. Chalo baitho.')
st = slip_pt(40.6, LOOP_HW + 4.4)
b.npc('student_cab', (st[0], st[1], T(*st)), look=ang(mul(sn, -1)), role='student', pose='stand',
      line='Cab ka split bata, phir decide karte hain. Flight saat baje ki hai.')
with b.at((st[0] + sd[0] * 0.55, st[1] + sd[1] * 0.55, T(st[0] + sd[0] * 0.55, st[1] + sd[1] * 0.55)), ang(sd)):
    b.box(BLUE, (-0.16, -0.23, 0.06), (0.16, 0.23, 0.72)); b.box(BLACK, (-0.03, -0.1, 0.72), (0.03, 0.1, 0.98), skip='z')
    b.cyl(BLACK, (-0.12, -0.2), 0.04, 0.0, 0.06, 6); b.cyl(BLACK, (0.12, 0.2), 0.04, 0.0, 0.06, 6)
    b.collider_box((0, 0, 0.36), (0.17, 0.24, 0.36), name='suitcase')
mast(slip_pt(47.5, LOOP_HW + 5.2), 'mast_stand', h=8.5, look=ang(sd) + 90, arms=1)

# delivery hand-over: a steel rack and a table against the east wing wall, beside the wicket
ne = front_of(E0, E1)
de = unit(sub(E1, E0))
dp = add(lerp(E0, E1, 0.58), mul(ne, 0.95))
zr = T(*dp)
with b.at((dp[0], dp[1], zr), ang(de)):
    for x in (-0.85, 0.85):
        for y in (-0.22, 0.22):
            b.box(STEEL, (x - 0.02, y - 0.02, 0.0), (x + 0.02, y + 0.02, 1.55), skip='z')
    for z in (0.3, 0.75, 1.2, 1.55):
        b.box(STEEL, (-0.87, -0.24, z - 0.02), (0.87, 0.24, z))
    for (x, z, s, m) in ((-0.55, 0.3, 0.3, WOOD), (-0.1, 0.3, 0.24, PAPER), (0.45, 0.3, 0.34, WOOD), (-0.4, 0.75, 0.26, PAPER), (0.2, 0.75, 0.3, WOOD), (0.6, 0.75, 0.2, RED), (-0.15, 1.2, 0.28, WOOD)):
        b.box(m, (x - s / 2, -0.18, z), (x + s / 2, 0.18, z + s * 0.8))
    b.collider_box((0, 0, 0.78), (0.88, 0.25, 0.78), name='rack')
    b.box(WOOD, (1.2, -0.3, 0.7), (2.2, 0.3, 0.74))
    for x in (1.26, 2.14):
        for y in (-0.24, 0.24):
            b.box(STEEL, (x - 0.02, y - 0.02, 0.0), (x + 0.02, y + 0.02, 0.7), skip='z')
    b.box(PAPER, (1.5, -0.14, 0.74), (1.86, 0.12, 0.77))
    b.collider_box((1.7, 0, 0.37), (0.5, 0.3, 0.37), name='table')
sg = add(lerp(E0, E1, 0.58), mul(ne, 0.33 + 0.16 + 0.012))
b.sign('delivery', (sg[0], sg[1], zr + 2.05), ang(ne), 'DELIVERY|PICK-UP POINT', 1.5, 0.5, bg='#0F5A3A', fg='#ffffff')
b.marker('info', 'delivery', (dp[0], dp[1], zr + 1.3), title='Delivery pick-up',
         text='Order ke saath naam aur hostel likha hona chahiye.\nRider gate ke andar nahi aayega: khud aakar le jao.\nRaat 10:30 ke baad delivery gate par hi milegi.')
rp = add(dp, mul(ne, 1.5))
b.npc('delivery_rider', (rp[0] + de[0] * 1.2, rp[1] + de[1] * 1.2, T(rp[0] + de[0] * 1.2, rp[1] + de[1] * 1.2) + 0.15), look=ang(mul(ne, -1)),
      role='delivery', pose='stand', line='AH-2 ka order? Naam batao bhai, chaar parcel pade hain.')
# where the delivery scooter pulls up on the roundabout (left edge of the east arc), for the traffic plugin
dl = offset(LOOP, LOOP_HW - 0.7)[13]
b.marker('stop', 'delivery', (dl[0], dl[1], T(*dl)), facing(ang(sub(LOOP[14], LOOP[13]))))

# third mast on the departure side, planters and two barriers inside the gate
xp = lerp(EXIT[0], EXIT[1], 0.3)
mast(add(xp, mul(left(unit(sub(EXIT[1], EXIT[0]))), 5.2)), 'mast_exit', h=8.5, look=ang(sub(EXIT[1], EXIT[0])) + 90, arms=1)
for p in ((-1.25, TAIL_Y + 1.2), (1.25, TAIL_Y + 1.2)):
    z = ZI
    b.cyl(CREAM, p, 0.3, z, z + 0.12, 10, cap=False); b.cyl(CREAM, p, 0.34, z + 0.12, z + 0.5, 10, cap=False, r_top=0.6)
    b.cyl(CREAM, p, 0.65, z + 0.5, z + 0.56, 10); b.cyl(HEDGE, p, 0.5, z + 0.56, z + 0.9, 8, cap=False, r_top=0.68)
    b.cyl(FLOWER, p, 0.7, z + 0.9, z + 1.25, 8, r_top=0.3)
    b.collider_cyl((p[0], p[1], z + 0.45), 0.62, 0.45, name='planter')
for p in ((0.0, NOSE_Y - 3.0), (-1.5, NOSE_Y - 2.3), (1.5, NOSE_Y - 2.3)):
    z = ZI
    b.cyl(STEEL, p, 0.075, z, z + 0.85, 8); b.cyl(YELLOW, p, 0.082, z + 0.63, z + 0.77, 8, cap=False)
    b.collider_cyl((p[0], p[1], z + 0.42), 0.09, 0.43, name='bollard')
for key in ('w', 'e'):
    q = paths[key][2] if key == 'w' else paths[key][-3]
    n = normals(paths[key])[2 if key == 'w' else -3]
    bowl_planter(add(q, mul(n, PATH_W - 0.7)))

# ==================================================================================== 8. markers
ex = (LANE_OUT_X + LANE_HW + 1.15, 4.2)
b.marker('entrance', 'main', (ex[0], ex[1], T(*ex) + 0.15), facing(-90), place='main_gate')
b.spawn('main_gate', (ex[0], ex[1] + 2.0, T(ex[0], ex[1] + 2.0) + 0.2), look=90)

b.finish()
OUT = os.path.join(ROOT, 'public', 'models', 'main_gate.glb')
b.export(OUT)

# ------------------------------------------------------------------------------------ placement and frame files
spec = {
    'id': 'main_gate', 'glb': 'models/main_gate.glb',
    'x': round(OX, 3), 'z': round(OZ, 3), 'angle': round(math.degrees(THETA), 3), 'y': round(Y0, 3),
    'replaces': [CABIN_ID], 'interiorDistance': 14, 'detailDistance': 220, 'priority': 20,
}
with open(os.path.join(ROOT, 'src', 'heroes', 'main_gate.hero.json'), 'w') as f:
    json.dump(spec, f, indent=2); f.write('\n')
frame = {
    'id': 'main_gate', 'derived_from': {'in_road': IN_ID, 'out_road': OUT_ID, 'campus_ring_edge': K_GATE, 'cabin': CABIN_ID},
    'origin': [round(OX, 3), round(OZ, 3)], 'angle': round(math.degrees(THETA), 3), 'base': Y0,
    'in_crossing': [round(v, 3) for v in P_IN], 'out_crossing': [round(v, 3) for v in P_OUT],
    'lane_x': [round(LANE_IN_X, 3), round(LANE_OUT_X, 3)], 'lane_half_width': LANE_HW, 'island_half_width': round(ISL, 3),
    'island_top': round(ZI, 3), 'wall_ends': [[round(v, 2) for v in GW], [round(v, 2) for v in GE]],
    'roundabout': [[round(v, 2) for v in p] for p in LOOP], 'forecourt_edge': [[round(v, 2) for v in p] for p in edge],
    'road_mouths': [[round(v, 2) for v in p] for p in MOUTHS], 'garden_ring': [[round(v, 2) for v in p] for p in garden],
}
with open(os.path.join(HERE, 'footprints', 'main_gate.json'), 'w') as f:
    json.dump(frame, f, indent=1); f.write('\n')
print('[main_gate] origin', spec['x'], spec['z'], 'angle', spec['angle'], 'y', spec['y'], 'island top', round(ZI, 3),
      'hedge runs', [len(r) for r in hedge_runs], 'mouths', len(MOUTHS))
if '--preview' in sys.argv:
    preview(os.path.join(ROOT, 'tmp', 'gate', 'preview_a.png'), cam=(18, -42, 22), look=(0, -6, 1.5), res=(1500, 900))
    preview(os.path.join(ROOT, 'tmp', 'gate', 'preview_b.png'), cam=(-9, 16, 6), look=(0, -2, 1.6), res=(1500, 900))
