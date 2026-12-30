"""B-Dome: the domed entrance block of the main academic building, its porch, steps, ramps and forecourt,
the round atrium with its galleries, the Institute Cafeteria one level below, and the auditorium shell.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/b_dome.py

Model frame: +Y points north-east (into the building), -Y south-west (the forecourt and flag lawn),
+X south-east (C wing), -X north-west (A wing). z = 0 is the pad of the main building (62.81 m).
The origin sits on the building's axis, AX metres left of the mapped dome centre (OpenStreetMap draws the
dome, the front and the forecourt on three slightly different axes; the model is symmetric about one).
"""
import sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
pi, cos, sin, sqrt, atan2, radians, degrees = math.pi, math.cos, math.sin, math.sqrt, math.atan2, math.radians, math.degrees

# ------------------------------------------------------------------------------------------------ site
FP = load_footprint('b_dome')
CAMPUS = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))
ANG = FP['angle']
AX = -1.0
_ca, _sa = cos(radians(ANG)), sin(radians(ANG))
OX = FP['origin'][0] + AX * _ca
OZ = FP['origin'][1] - AX * _sa
Y0 = next(b for b in CAMPUS['buildings'] if b['id'] == 'r5571281')['base']   # 62.81
_T = CAMPUS['terrain']
_H = np.fromfile(os.path.join(ROOT, 'public/data', _T['file']), dtype=np.uint16)


def to_world(lx, ly):
    return (OX + lx * _ca - ly * _sa, OZ - (lx * _sa + ly * _ca))


def to_model(x, z):
    dx, dn = x - OX, -(z - OZ)
    return (dx * _ca + dn * _sa, -dx * _sa + dn * _ca)


def _h_world(x, z):
    fx = min(max((x - _T['x0']) / _T['cell'], 0), _T['nx'] - 1.0001)
    fz = min(max((z - _T['z0']) / _T['cell'], 0), _T['nz'] - 1.0001)
    ix, iz = int(fx), int(fz)
    ax, az = fx - ix, fz - iz
    i = iz * _T['nx'] + ix
    h00, h01, h10, h11 = (_H[k] * _T['scale'] + _T['min'] for k in (i, i + 1, i + _T['nx'], i + _T['nx'] + 1))
    if ax + az <= 1:
        return h00 + ax * (h01 - h00) + az * (h10 - h00)
    return h11 + (1 - ax) * (h10 - h11) + (1 - az) * (h01 - h11)


def gz(lx, ly):
    """Terrain height at a model point, in model z."""
    return float(_h_world(*to_world(lx, ly)) - Y0)


def gz_max(x0, y0, x1, y1, step=1.0):
    m = -99.0
    x = x0
    while x <= x1 + 1e-6:
        y = y0
        while y <= y1 + 1e-6:
            m = max(m, gz(x, y)); y += step
        x += step
    return m


# ------------------------------------------------------------------------------------------------ levels
ZL = 0.60      # lower level: Institute Cafeteria
ZA = 5.20      # atrium and porch
Z1 = 9.20      # first-floor gallery
Z2 = 13.20     # second-floor gallery
ZR = 17.20     # roof of the central block
ZF = ZA + 8.4  # roof of the two-storey front block = top of the porch beam
RC = 9.0       # ring of the eight atrium columns
RV = 8.3       # edge of the gallery void
RD = 9.45      # inside of the drum
RDO = 9.85     # outside of the drum (the mapped 19.7 m circle)
HX, HB = 14.5, 10.0          # central block: half width, back face
FY, FX = -20.0, 18.6         # front block: facade line, half width
PY = -12.85                  # glass entrance wall / front of the atrium
COLS_X = (-18.0, -12.0, -5.7, 5.7, 12.0, 18.0)
COL_Y, COL_W = -29.4, 1.2
RP, CYS = 56.5, 17.0         # porch edge: arc of radius RP about (0, CYS)
NSTEP, RISER, TREAD = 22, 0.15, 0.42   # the lowest ones end up under the forecourt, which rises to meet them
FOOT_Y = -50.5               # row of planters and fountains at the foot of the steps
LAWN_X0, LAWN_X1, LAWN_Y = -31.1, 28.5, -77.0   # straight edge of the flag lawn (mapped)
XS = 22.0                    # half width of the steps

reset()
b = Builder('b_dome')

# ------------------------------------------------------------------------------------------------ materials
PINK = b.mat('plaster_pink', '#DEC6BA')
MAUVE = b.mat('stone_mauve', '#7B5B5E', rough=0.5)
DOME = b.mat('plaster_dome', '#DDBE9C')
GLASS = b.mat('glass_dark', '#42605A', alpha=0.32, two_sided=True, rough=0.05)
PANE = b.mat('metal_glazing', '#33524B', rough=0.18, metal=0.5)
WHITE = b.mat('metal_white', '#F1EEE6', rough=0.5)
TILE = b.mat('rooftile_orange', '#DA7A58', two_sided=True)
CONC = b.mat('concrete_roof', '#B9B4A8')
STEP = b.mat('stone_pink', '#CDB7A9', rough=0.55)
PAVER = b.mat('paver_grey', '#B4A497')
BAND = b.mat('paver_band', '#A97F6B')
GRASS = b.mat('grass_lawn', '#82A145')
WATER = b.mat('glass_water', '#5F86A8', alpha=0.32, rough=0.03)
FLAG = b.mat('fabric_flag', '#F4F2EC', two_sided=True)
BAN_Y = b.mat('fabric_banner_yellow', '#E9B928', two_sided=True)
BAN_B = b.mat('fabric_banner_blue', '#3F9BD6', two_sided=True)
BAN_R = b.mat('fabric_banner_red', '#D5202A', two_sided=True)
# interior
GRAN = b.mat('stone_granite_red', '#8E5341', rough=0.22)
GRAND = b.mat('stone_granite_dark', '#5F3A33', rough=0.25)
MAROON = b.mat('plaster_maroon', '#5D3A34', rough=0.6)
PANEL = b.mat('plaster_panel_red', '#8A2434', rough=0.7)
ICREAM = b.mat('plaster_int_cream', '#EFE4CB')
IWHITE = b.mat('plaster_int_white', '#F4F1E9')
STEEL = b.mat('metal_steel', '#B4BAC0', rough=0.3, metal=0.85)
GOLD = b.mat('metal_gold', '#C9A13B', rough=0.42, metal=0.75)
DOMEIN = b.mat('concrete_dome_in', '#B9B3A6')
LAV = b.mat('plaster_lavender', '#CDBDE6')
GFLOOR = b.mat('stone_floor_grey', '#8E8F89', rough=0.3)
CHECK = b.mat('checker_foyer', '#9A9C96', rough=0.35)
BLACK = b.mat('metal_black', '#1E1E20', rough=0.5)
YEL = b.mat('metal_table_yellow', '#EBC02C', rough=0.45, metal=0.0)
ORG = b.mat('metal_table_orange', '#E8762B', rough=0.45, metal=0.0)
RED = b.mat('metal_counter_red', '#D5202A', rough=0.45, metal=0.0)
WOOD = b.mat('wood_door', '#A9774B', rough=0.5)
TUBE = b.mat('emit_tube', '#F4F6FF', emit=2.2)
SCREEN = b.mat('emit_screen', '#7FB6E8', emit=1.3)
PLANT = b.mat('grass_plant', '#3F7A32')
BOARD = b.mat('fabric_board_green', '#2C5A3C')


# ------------------------------------------------------------------------------------------------ helpers
def arc(r, a0, a1, n, cx=0.0, cy=0.0):
    """n + 1 points on a circle from a0 to a1 (degrees)."""
    return [(cx + r * cos(radians(a0 + (a1 - a0) * i / n)), cy + r * sin(radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def ring(m, r0, r1, z0, z1, a0=0.0, a1=360.0, n=48, faces='tbio', top=None, bot=None, inner=None, outer=None, cx=0.0, cy=0.0):
    """Annular sector r0..r1 (r0 = 0 for a disc), z0..z1. faces: t top, b bottom, i inner, o outer, e ends."""
    pi_, po_ = arc(r0, a0, a1, n, cx, cy), arc(r1, a0, a1, n, cx, cy)
    for k in range(n):
        u0 = radians(a0 + (a1 - a0) * k / n) * r1
        u1 = radians(a0 + (a1 - a0) * (k + 1) / n) * r1
        if 't' in faces:
            pts = [(*pi_[k], z1), (*po_[k], z1), (*po_[k + 1], z1), (*pi_[k + 1], z1)] if r0 > 1e-6 else [(cx, cy, z1), (*po_[k], z1), (*po_[k + 1], z1)]
            b.poly(top or m, pts, face=(0, 0, 1))
        if 'b' in faces:
            pts = [(*pi_[k], z0), (*po_[k], z0), (*po_[k + 1], z0), (*pi_[k + 1], z0)] if r0 > 1e-6 else [(cx, cy, z0), (*po_[k], z0), (*po_[k + 1], z0)]
            b.poly(bot or m, pts, face=(0, 0, -1))
        mid = radians(a0 + (a1 - a0) * (k + 0.5) / n)
        nrm = (cos(mid), sin(mid), 0)
        if 'o' in faces:
            b.quad(outer or m, (*po_[k], z0), (*po_[k + 1], z0), (*po_[k + 1], z1), (*po_[k], z1), uv=[(u0, z0), (u1, z0), (u1, z1), (u0, z1)], face=nrm)
        if 'i' in faces and r0 > 1e-6:
            b.quad(inner or m, (*pi_[k], z0), (*pi_[k + 1], z0), (*pi_[k + 1], z1), (*pi_[k], z1), uv=[(u0, z0), (u1, z0), (u1, z1), (u0, z1)], face=(-nrm[0], -nrm[1], 0))
    if 'e' in faces:
        for k, s in ((0, -1), (n, 1)):
            a = radians(a0 if k == 0 else a1)
            b.quad(m, (*pi_[k], z0), (*po_[k], z0), (*po_[k], z1), (*pi_[k], z1), face=(-sin(a) * s, cos(a) * s, 0))


def ring_collider(r0, r1, z0, z1, a0=0.0, a1=360.0, n=24, name='ring', cx=0.0, cy=0.0):
    """Boxes approximating an annular sector (slightly generous outwards)."""
    step = (a1 - a0) / n
    for k in range(n):
        a = a0 + step * (k + 0.5)
        half_t = r1 * math.tan(radians(step / 2)) + 0.02
        rm = (r0 + r1) / 2
        b.collider_box((cx + rm * cos(radians(a)), cy + rm * sin(radians(a)), (z0 + z1) / 2), ((r1 - r0) / 2, half_t, (z1 - z0) / 2), rot_z=a, name=name)


def _ray_rect(a, x0, y0, x1, y1):
    dx, dy = cos(a), sin(a)
    tx = (x1 / dx) if dx > 1e-9 else (x0 / dx) if dx < -1e-9 else 1e9
    ty = (y1 / dy) if dy > 1e-9 else (y0 / dy) if dy < -1e-9 else 1e9
    t = min(tx, ty)
    return (dx * t, dy * t)


def rect_minus_circle(m, x0, y0, x1, y1, r, z, up=True, n=72):
    """Flat face covering the rectangle (around the origin) outside a circle of radius r."""
    angs = [2 * pi * i / n for i in range(n)]
    angs += [atan2(cy, cx) % (2 * pi) for cx in (x0, x1) for cy in (y0, y1)]
    angs = sorted(set(round(a, 6) for a in angs))
    for i in range(len(angs)):
        a0, a1 = angs[i], angs[(i + 1) % len(angs)]
        if a1 < a0:
            a1 += 2 * pi
        p0, p1 = (r * cos(a0), r * sin(a0), z), (r * cos(a1), r * sin(a1), z)
        q0, q1 = _ray_rect(a0, x0, y0, x1, y1), _ray_rect(a1, x0, y0, x1, y1)
        b.poly(m, [p0, (q0[0], q0[1], z), (q1[0], q1[1], z), p1], face=(0, 0, 1 if up else -1))


def cap(m, r, z0, rise, nseg=48, nring=8, inside=False, r_stop=0.0):
    """Spherical cap of base radius r springing at z0. inside=True faces down (a ceiling)."""
    R = (r * r + rise * rise) / (2 * rise)
    zc = z0 + rise - R
    ph0 = math.asin(min(1.0, r / R))
    ph1 = math.asin(min(1.0, r_stop / R)) if r_stop > 0 else 0.0
    for j in range(nring):
        pa = ph0 + (ph1 - ph0) * j / nring
        pb = ph0 + (ph1 - ph0) * (j + 1) / nring
        ra, za, rb, zb = R * sin(pa), zc + R * cos(pa), R * sin(pb), zc + R * cos(pb)
        for k in range(nseg):
            t0, t1 = 2 * pi * k / nseg, 2 * pi * (k + 1) / nseg
            tm = (t0 + t1) / 2
            f = (cos(tm), sin(tm), 2.0) if not inside else (-cos(tm), -sin(tm), -2.0)
            pts = [(ra * cos(t0), ra * sin(t0), za), (ra * cos(t1), ra * sin(t1), za), (rb * cos(t1), rb * sin(t1), zb), (rb * cos(t0), rb * sin(t0), zb)]
            if rb < 1e-5:
                pts = pts[:3]
            uv = [(ra * t0, R * pa), (ra * t1, R * pa), (rb * t1, R * pb), (rb * t0, R * pb)][:len(pts)]
            b.poly(m, pts, uv=uv, face=f)
    return R, zc


def cap_z(r_at, r, z0, rise):
    R = (r * r + rise * rise) / (2 * rise)
    return z0 + rise - R + sqrt(max(0.0, R * R - r_at * r_at))


def face_window(p, normal, w, z0, z1, mull=1, trans=0, frame=None, pane=None, proud=0.05):
    """A window drawn on a wall face: dark glazing with a white frame. p = (x, y) on the face,
    normal = the direction the wall faces (degrees)."""
    frame, pane = frame or WHITE, pane or PANE
    f = 0.07
    with b.at((p[0], p[1], 0), normal + 90):
        b.box(pane, (-w / 2, -0.025, z0), (w / 2, 0.0, z1), skip='Y')
        b.box(frame, (-w / 2 - f, -proud, z0 - f), (w / 2 + f, 0.0, z0), skip='Y')
        b.box(frame, (-w / 2 - f, -proud, z1), (w / 2 + f, 0.0, z1 + f), skip='Y')
        b.box(frame, (-w / 2 - f, -proud, z0), (-w / 2, 0.0, z1), skip='Y')
        b.box(frame, (w / 2, -proud, z0), (w / 2 + f, 0.0, z1), skip='Y')
        for i in range(1, mull + 1):
            x = -w / 2 + w * i / (mull + 1)
            b.box(frame, (x - 0.03, -proud, z0), (x + 0.03, 0.0, z1), skip='Y')
        for i in range(1, trans + 1):
            z = z0 + (z1 - z0) * i / (trans + 1)
            b.box(frame, (-w / 2, -proud, z - 0.03), (w / 2, 0.0, z + 0.03), skip='Y')


def glass_grid(a, c, z0, z1, nx, nz, frame=None, glass=None, t=0.09, collide=True, name='glass'):
    """A white-framed glass wall from plan point a to plan point c: nx by nz panes."""
    frame, glass = frame or WHITE, glass or GLASS
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = degrees(atan2(c[1] - a[1], c[0] - a[0]))
    with b.at((a[0], a[1], 0), ang):
        for i in range(nx + 1):
            x = L * i / nx
            b.box(frame, (max(0, x - t / 2), -t / 2, z0), (min(L, x + t / 2), t / 2, z1))
        for j in range(nz + 1):
            z = z0 + (z1 - z0) * j / nz
            b.box(frame, (0, -t / 2, max(z0, z - t / 2)), (L, t / 2, min(z1, z + t / 2)), skip='xX')
        b.quad(glass, (0, 0, z0), (L, 0, z0), (L, 0, z1), (0, 0, z1))
        if collide:
            b.collider_box((L / 2, 0, (z0 + z1) / 2), (L / 2, 0.06, (z1 - z0) / 2), name=name)


def bands(x, y, w, z_levels, proud=0.025, h=0.13):
    """Mauve band pairs around a square column."""
    hw = w / 2 + proud
    for z in z_levels:
        for dz in (0.0, 0.3):
            b.box(MAUVE, (x - hw, y - hw, z + dz), (x + hw, y + hw, z + dz + h), skip='zZ')


def band_line(a, c, z, h=0.16, proud=0.02, t=0.3, m=None):
    """A thin horizontal band on both faces of a wall a..c of thickness t."""
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ang = degrees(atan2(c[1] - a[1], c[0] - a[0]))
    with b.at((a[0], a[1], 0), ang):
        b.box(m or MAUVE, (-proud, -t / 2 - proud, z), (L + proud, t / 2 + proud, z + h), skip='zZ')


def plant(x, y, z, s=1.0):
    b.cyl(GRAND, (x, y), 0.2 * s, z, z + 0.36 * s, 8, r_top=0.26 * s)
    b.cyl(PLANT, (x, y), 0.3 * s, z + 0.36 * s, z + 0.95 * s, 7, r_top=0.42 * s, cap=False)
    b.cyl(PLANT, (x, y), 0.42 * s, z + 0.95 * s, z + 1.45 * s, 7, r_top=0.05 * s, cap=False)


def roof_plane(m, e0, e1, t1, t0, face=(0, 0, 1)):
    """A tiled slope: eave edge e0 -> e1, top edge t0 -> t1 (so the quad is e0, e1, t1, t0). Tile rows run level."""
    E0, E1, T1, T0 = Vector(e0), Vector(e1), Vector(t1), Vector(t0)
    ax = (E1 - E0)
    L = ax.length
    ax.normalize()
    def uv(p):
        d = p - E0
        u = d.dot(ax)
        v = (d - ax * u).length
        return (u, v)
    pts = [E0, E1, T1, T0]
    if (T1 - T0).length < 1e-6:
        pts = [E0, E1, T1]
    b.poly(m, [tuple(p) for p in pts], uv=[uv(p) for p in pts], face=face)


# =================================================================================================
#  EXTERIOR
# =================================================================================================
def porch_edge_y(x, extra=0.0):
    """y of the porch's curved front edge (extra = metres further out)."""
    return CYS - sqrt((RP + extra) ** 2 - x * x)


def build_forecourt():
    """Paver forecourt draped on the terrain between the two wing gardens, with reddish bands."""
    def poly_side(area_id, lo_x):
        a = next(a for a in CAMPUS['areas'] if a['id'] == area_id)
        pts = [to_model(*p) for p in a['outer']]
        return pts
    left = poly_side('w374545703', True)
    right = poly_side('w374545702', False)

    def edge_x(pts, y, right_side):
        # innermost crossing of the garden outline at this y
        xs = []
        for i in range(len(pts)):
            (xa, ya), (xb, yb) = pts[i], pts[(i + 1) % len(pts)]
            if (ya - y) * (yb - y) <= 0 and abs(yb - ya) > 1e-6:
                xs.append(xa + (xb - xa) * (y - ya) / (yb - ya))
        if not xs:
            return None
        return min(xs) if right_side else max(xs)

    Y_FRONT, Y_BACK = LAWN_Y, -33.2

    def limits(y):
        xl, xr = edge_x(left, y, False), edge_x(right, y, True)
        xl = -66.0 if xl is None else max(xl, -68.0)
        xr = 64.0 if xr is None else min(xr, 66.0)
        return xl + 0.2, xr - 0.2

    bw = 0.7
    xb = [-60, -48, -36, -24, -12, 0, 12, 24, 36, 48, 60]
    yb = [-76.6, -66.0, -55.5]
    def lines(lo, hi, marks, step):
        vals = {lo, hi}
        for m_ in marks:
            vals.add(m_ - bw / 2); vals.add(m_ + bw / 2)
        vals = sorted(v for v in vals if lo - 1e-6 <= v <= hi + 1e-6)
        out = []
        for i in range(len(vals) - 1):
            a, c = vals[i], vals[i + 1]
            n = max(1, math.ceil((c - a) / step))
            out += [a + (c - a) * k / n for k in range(n)]
        out.append(vals[-1])
        return out
    xs = lines(-68.0, 66.0, xb, 1.5)
    ys = lines(Y_FRONT, Y_BACK, yb, 1.5)
    col_v, col_f = [], []
    def is_band(a, c, marks):
        mid = (a + c) / 2
        return any(abs(mid - m_) < bw / 2 for m_ in marks)
    lift = 0.09
    for j in range(len(ys) - 1):
        y0, y1 = ys[j], ys[j + 1]
        l0, r0 = limits(y0)
        l1, r1 = limits(y1)
        for i in range(len(xs) - 1):
            xa, xc = xs[i], xs[i + 1]
            # nothing is needed under the porch platform itself
            if max(abs(xa), abs(xc)) < XS and min(y0, y1) > max(porch_edge_y(xa), porch_edge_y(xc)) + 0.6:
                continue
            p = [(min(max(xa, l0), r0), y0), (min(max(xc, l0), r0), y0), (min(max(xc, l1), r1), y1), (min(max(xa, l1), r1), y1)]
            if abs(p[1][0] - p[0][0]) < 0.02 and abs(p[2][0] - p[3][0]) < 0.02:
                continue
            band = is_band(xa, xc, xb) or is_band(y0, y1, yb)
            v3 = [(x, y, gz(x, y) + lift) for (x, y) in p]
            b.poly(BAND if band else PAVER, v3, uv=[(x, y) for (x, y) in p], face=(0, 0, 1))
            base = len(col_v)
            col_v.extend(v3)
            col_f.append((base, base + 1, base + 2, base + 3))
    return col_v, col_f


def build_steps_and_porch():
    """Curved front steps, the porch platform, the six columns and the open beam grid they carry."""
    # ---- porch platform (stone) from the curved edge back to the facade, and on into the portal
    n = 22
    xs = [-XS + 2 * XS * i / n for i in range(n + 1)]
    zb = 0.3
    for i in range(n):
        xa, xc = xs[i], xs[i + 1]
        ya, yc = porch_edge_y(xa), porch_edge_y(xc)
        b.poly(STEP, [(xa, ya, ZA), (xc, yc, ZA), (xc, FY, ZA), (xa, FY, ZA)], face=(0, 0, 1))
    b.box(STEP, (-5.3, FY, ZA - 0.3), (-2.4, PY, ZA), skip='zxXyY')           # portal floor, around the vestibule
    b.box(STEP, (2.4, FY, ZA - 0.3), (5.3, PY, ZA), skip='zxXyY')
    b.box(STEP, (-2.4, FY, ZA - 0.3), (2.4, -16.4, ZA), skip='zxXyY')
    # reddish bands on the porch floor (raised a hair, with their own edges, so nothing is coplanar)
    for x in (-12.0, 0.0, 12.0):
        b.box(BAND, (x - 0.3, porch_edge_y(x) + 0.4, ZA), (x + 0.3, FY - 0.2, ZA + 0.02), skip='z')
    b.box(BAND, (-XS + 0.6, -27.3, ZA), (XS - 0.6, -26.7, ZA + 0.02), skip='z')
    b.collider_box((0, (FY - 35.0) / 2, ZA - 1.0), (XS, (FY + 35.0) / 2, 1.0), name='porch')
    b.collider_box((0, (FY + PY) / 2, ZA - 0.5), (5.3, (PY - FY) / 2 + 0.1, 0.5), name='portal_floor')
    # side faces of the podium (mauve stone)
    for s in (-1, 1):
        b.quad(MAUVE, (s * XS, porch_edge_y(XS), 0.0), (s * XS, FY, 0.0), (s * XS, FY, ZA), (s * XS, porch_edge_y(XS), ZA), face=(s, 0, 0))
        b.collider_box((s * (XS - 0.15), (FY + porch_edge_y(XS)) / 2, ZA / 2), (0.15, (FY - porch_edge_y(XS)) / 2, ZA / 2), name='podium_side')
    # the back corner on the C side, between the front block and the ramp's end wall (the A side's is `porch_back` in mab_a.py)
    b.box(MAUVE, (FX - 0.3, FY, -0.6), (XS, FY + 0.25, ZA - 0.002), collide=True, top=STEP, skip='z', name='porch_back')
    # and the parapet on the platform's back edge, both sides: the same wall as at its ends, or one steps off and falls 5 m
    for s in (-1, 1):
        b.box(MAUVE, (s * FX, FY, ZA - 0.002), (s * XS, FY + 0.25, ZA + 0.9), collide=True, top=STEP, skip='z', name='porch_parapet')

    # ---- steps: concentric arcs falling away from the porch edge
    for k in range(1, NSTEP + 1):
        z = ZA - k * RISER
        for i in range(n):
            xa, xc = xs[i], xs[i + 1]
            y0a, y0c = porch_edge_y(xa, (k - 1) * TREAD), porch_edge_y(xc, (k - 1) * TREAD)
            y1a, y1c = porch_edge_y(xa, k * TREAD), porch_edge_y(xc, k * TREAD)
            b.poly(STEP, [(xa, y1a, z), (xc, y1c, z), (xc, y0c, z), (xa, y0a, z)], uv=[(xa, y1a), (xc, y1c), (xc, y0c), (xa, y0a)], face=(0, 0, 1))
            b.poly(STEP, [(xa, y0a, z), (xc, y0c, z), (xc, y0c, z + RISER), (xa, y0a, z + RISER)], uv=[(xa, 0), (xc, 0), (xc, RISER), (xa, RISER)], face=(0, -1, 0))
    for i in range(8):   # walkable ramp colliders, one per slice of the arc
        xa, xc = -XS + 2 * XS * i / 8, -XS + 2 * XS * (i + 1) / 8
        xm = (xa + xc) / 2
        a = degrees(atan2(porch_edge_y(xc) - porch_edge_y(xa), xc - xa))
        d = (sin(radians(a)), -cos(radians(a)))       # straight down the steps
        edge = (xm, porch_edge_y(xm))
        wide = (xc - xa) / cos(radians(a)) + 0.3
        run = NSTEP * TREAD
        top = (edge[0], edge[1], ZA - RISER / 2)       # the slope splits the difference between tread and riser
        bot = (edge[0] + d[0] * run, edge[1] + d[1] * run, ZA - NSTEP * RISER - RISER / 2)
        b.collider_ramp(bot, top, wide, 0.5, name='steps')
        # the curved lip of the porch behind this slice of steps
        b.collider_box((edge[0] - d[0] * 2.5, edge[1] - d[1] * 2.5, ZA - 0.5), (wide / 2, 2.5, 0.5), rot_z=a, name='porch_lip')

    # ---- cheek walls at both ends of the steps (mauve stone, stepping down)
    for s in (-1, 1):
        x0, x1 = s * XS, s * (XS + 1.1)
        xa, xc = min(x0, x1), max(x0, x1)
        for k in range(3):
            ya = porch_edge_y(XS, k * NSTEP * TREAD / 3)
            yc = porch_edge_y(XS, (k + 1) * NSTEP * TREAD / 3)
            ztop = ZA + 0.55 - k * NSTEP * RISER / 3
            b.box(MAUVE, (xa, yc, 0.0), (xc, ya, ztop), collide=True, top=STEP, name='cheek')
        b.box(MAUVE, (xa, porch_edge_y(XS), 0.0), (xc, -32.9, ZA + 0.9), collide=True, top=STEP, name='cheek_top')

    # ---- columns and the beam grid (open to the sky between the beams)
    for x in COLS_X:
        b.column(PINK, x, COL_Y, ZA, ZA + 7.0, COL_W, name='porch_col')
        b.box(PINK, (x - 0.72, COL_Y - 0.72, ZA), (x + 0.72, COL_Y + 0.72, ZA + 0.22))       # base
        bands(x, COL_Y, COL_W, (ZA + 1.25, ZA + 2.95, ZA + 4.65, ZA + 6.2))
        b.box(PINK, (x - 0.45, COL_Y + 0.6, ZA + 7.1), (x + 0.45, FY, ZA + 8.2))               # cross beam
    b.box(PINK, (-19.3, COL_Y - 0.75, ZA + 7.0), (19.3, COL_Y + 0.75, ZF - 0.28))               # front beam
    b.box(PINK, (-19.55, COL_Y - 1.0, ZF - 0.28), (19.55, COL_Y + 1.0, ZF))                    # its cornice
    b.box(MAUVE, (-19.32, COL_Y - 0.77, ZA + 7.42), (19.32, COL_Y + 0.77, ZA + 7.56), skip='zZ')
    for s in (-1, 1):   # end beams returning to the facade
        b.box(PINK, (s * 18.0 - 0.6, COL_Y + 0.75, ZA + 7.0), (s * 18.0 + 0.6, FY, ZF - 0.28))
        b.box(PINK, (s * 18.0 - 0.85, COL_Y + 1.0, ZF - 0.28), (s * 18.0 + 0.85, FY, ZF))
    b.collider_box((0, COL_Y, ZA + 7.7), (19.5, 1.0, 0.7), name='beam')


def build_ramps():
    """A ramp from each end of the porch, sweeping out and forward to the forecourt between mauve walls."""
    path = [(XS, -31.2), (27.5, -31.6), (33.0, -34.3), (38.2, -38.3), (42.2, -43.2), (44.0, -48.5)]
    W = 3.0
    out = {}
    for s in (-1, 1):
        pts = [(s * x, y) for x, y in path]
        # heights: level with the porch at the top, the forecourt at the bottom, never below the terrain
        seg = [math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1)]
        total = sum(seg)
        z_end = gz(*pts[-1]) + 0.09
        zs, acc = [], 0.0
        for i, p in enumerate(pts):
            z = ZA + (z_end - ZA) * (acc / total)
            zs.append(max(z, gz(*p) + 0.12) if 0 < i < len(pts) - 1 else z)
            if i < len(seg):
                acc += seg[i]
        zs[0] = ZA
        # offset the centre line to both sides (mitred)
        def offs(d):
            res = []
            for i, p in enumerate(pts):
                a = pts[max(0, i - 1)]; c = pts[min(len(pts) - 1, i + 1)]
                tx, ty = c[0] - a[0], c[1] - a[1]
                L = math.hypot(tx, ty)
                res.append((p[0] - ty / L * d, p[1] + tx / L * d))
            return res
        lft, rgt = offs(W / 2), offs(-W / 2)
        for i in range(len(pts) - 1):
            b.poly(STEP, [(*rgt[i], zs[i]), (*rgt[i + 1], zs[i + 1]), (*lft[i + 1], zs[i + 1]), (*lft[i], zs[i])],
                   uv=[rgt[i], rgt[i + 1], lft[i + 1], lft[i]], face=(0, 0, 1))
            b.collider_ramp((*pts[i], zs[i]), (*pts[i + 1], zs[i + 1]), W + 0.4, 0.5, name='ramp')
        # walls on both sides: parapet 0.9 m above the ramp, down into the ground
        for side, line in ((1, offs(W / 2 + 0.2)), (-1, offs(-W / 2 - 0.2))):
            for i in range(len(pts) - 1):
                a, c = line[i], line[i + 1]
                L = math.hypot(c[0] - a[0], c[1] - a[1])
                ang = degrees(atan2(c[1] - a[1], c[0] - a[0]))
                za, zc = zs[i] + 0.9, zs[i + 1] + 0.9
                zb = min(gz(*a), gz(*c)) - 0.6
                t = 0.4
                with b.at((a[0], a[1], 0), ang):
                    e = 0.12   # overlap so the mitres close
                    b.quad(MAUVE, (-e, -t / 2, zb), (L + e, -t / 2, zb), (L + e, -t / 2, zc), (-e, -t / 2, za), face=(0, -1, 0))
                    b.quad(MAUVE, (-e, t / 2, zb), (L + e, t / 2, zb), (L + e, t / 2, zc), (-e, t / 2, za), face=(0, 1, 0))
                    b.quad(STEP, (-e, -t / 2 - 0.04, za), (L + e, -t / 2 - 0.04, zc), (L + e, t / 2 + 0.04, zc), (-e, t / 2 + 0.04, za), face=(0, 0, 1))
                    if i == len(pts) - 2:
                        b.quad(MAUVE, (L + e, -t / 2, zb), (L + e, t / 2, zb), (L + e, t / 2, zc), (L + e, -t / 2, zc), face=(1, 0, 0))
                    b.collider_box((L / 2, 0, (zb + max(za, zc)) / 2), (L / 2 + e, t / 2, (max(za, zc) - zb) / 2), name='ramp_wall')
        # the embankment under the ramp is closed by the walls; fill the gap at the porch end
        b.box(MAUVE, (min(s * XS, s * (XS + 1.1)), -32.9, 0.0), (max(s * XS, s * (XS + 1.1)), -32.7, ZA + 0.9), top=STEP)
        b.box(MAUVE, (min(s * XS, s * (XS + 1.1)), -29.7, 0.0), (max(s * XS, s * (XS + 1.1)), FY, ZA + 0.9), collide=True, top=STEP, name='porch_end')
        out[s] = (pts, zs)
    return out


def build_front_block():
    """The two-storey block behind the porch: facade with windows, the deep central portal, the vestibule."""
    t = 0.3
    # facade either side of the portal, sides and returns
    for s in (-1, 1):
        xa, xc = (5.3, FX) if s > 0 else (-FX, -5.3)
        b.box(PINK, (xa, FY, 0.0), (xc, FY + t, ZF), collide=True, name='facade')
        b.box(PINK, (s * FX - (t if s > 0 else 0), FY, 0.0), (s * FX + (0 if s > 0 else t), -3.0, ZF), collide=True, name='front_side')
        b.box(PINK, (min(s * HX, s * FX), -3.0 - t, 0.0), (max(s * HX, s * FX), -3.0, ZF), collide=True, name='front_return')
        b.box(PINK, (s * 5.3 - (0 if s > 0 else t), FY, ZA), (s * 5.3 + (t if s > 0 else 0), PY, ZA + 7.6), collide=True, name='portal_side')
        # roof and parapet
        b.box(CONC, (xa, FY, ZF - 0.25), (xc, PY, ZF), skip='')
        b.box(CONC, (min(s * HX, s * FX), PY, ZF - 0.25), (max(s * HX, s * FX), -3.0, ZF))
        b.collider_box(((xa + xc) / 2, (FY + PY) / 2, ZF - 0.12), ((xc - xa) / 2, (PY - FY) / 2, 0.13), name='front_roof')
        b.box(PINK, (xa, FY - 0.12, ZF - 0.5), (xc, FY + t, ZF + 0.5))                         # cornice / parapet
        b.box(PINK, (s * FX - 0.42 * (1 if s > 0 else 0), FY, ZF - 0.5), (s * FX + 0.42 * (0 if s > 0 else 1), -3.0, ZF + 0.5))
        b.box(MAUVE, (xa, FY - 0.14, ZF - 0.72), (xc, FY, ZF - 0.58), skip='Y')
        # small tiled roof where the wing link meets the block
        with b.at((0, 0, 0)):
            b.roof(TILE, min(s * (HX + 0.2), s * (FX - 0.45)), -12.2, max(s * (HX + 0.2), s * (FX - 0.45)), -3.3, ZF + 0.1, pitch=30, overhang=0.25, kind='hip', ridge='y', soffit=PINK, collide=False)
        # ground storey: three small windows; first floor: a projecting bay with four two-light windows
        for x in (7.4, 10.4, 15.6):
            face_window((s * x, FY), -90, 0.62, ZA + 1.5, ZA + 3.0, mull=0, trans=1)
        bx0, bx1 = (6.4, 15.6) if s > 0 else (-15.6, -6.4)
        b.box(PINK, (bx0, FY - 1.1, ZA + 3.75), (bx1, FY, ZA + 7.0))
        b.box(MAUVE, (bx0 - 0.02, FY - 1.12, ZA + 4.25), (bx1 + 0.02, FY, ZA + 4.39), skip='zZY')
        for k in range(4):
            x = bx0 + (bx1 - bx0) * (k + 0.5) / 4
            face_window((x, FY - 1.1), -90, 1.25, ZA + 4.7, ZA + 6.35, mull=1, trans=1)
        for z in (ZA + 3.5,):
            band_line((xa, FY + t / 2), (xc, FY + t / 2), z, t=t)
        # side face of the front block (seen from the wing side)
        for z0 in (ZA + 1.2, ZA + 4.9):
            for y in (-16.5, -11.5, -6.5):
                face_window((s * FX, y), 0 if s > 0 else 180, 1.1, z0, z0 + 1.6, mull=1, trans=1)
        band_line((s * FX - s * t / 2, FY), (s * FX - s * t / 2, -3.0), ZA + 3.5, t=t)
        band_line((s * FX - s * t / 2, FY), (s * FX - s * t / 2, -3.0), ZA - 0.3, t=t, h=0.3)

    # portal: white frame, ceiling, and the roof over it
    b.box(WHITE, (-5.75, FY - 0.25, ZA), (-5.3, FY + 0.35, ZA + 7.6))
    b.box(WHITE, (5.3, FY - 0.25, ZA), (5.75, FY + 0.35, ZA + 7.6))
    b.box(WHITE, (-5.75, FY - 0.25, ZA + 7.6), (5.75, FY + 0.35, ZF - 0.5))
    b.box(PINK, (-5.75, FY - 0.12, ZF - 0.5), (5.75, FY + t, ZF + 0.5))
    b.box(WHITE, (-5.3, FY + 0.35, ZA + 7.6), (5.3, PY, ZA + 7.85), skip='Z')
    b.box(CONC, (-5.3, FY + t, ZF - 0.25), (5.3, PY, ZF))
    b.collider_box((0, (FY + PY) / 2, ZF - 0.12), (5.3, (PY - FY) / 2, 0.13), name='portal_roof')

    # the two-storey glass wall with the vestibule pushed through it
    VW, VY, VH = 2.4, -16.4, 3.4
    for s in (-1, 1):
        a, c = ((VW, PY), (5.3, PY)) if s > 0 else ((-5.3, PY), (-VW, PY))
        glass_grid(a, c, ZA, ZA + 7.6, 3, 8, name='entrance_glass')
    glass_grid((-VW, PY), (VW, PY), ZA + VH, ZA + 7.6, 5, 4, name='entrance_glass')
    for s in (-1, 1):   # vestibule walls (dark stone) and roof
        b.box(MAUVE, (min(s * VW, s * (VW + 0.25)), VY, ZA), (max(s * VW, s * (VW + 0.25)), PY, ZA + VH), collide=True, name='vest_wall')
    b.box(MAUVE, (-VW - 0.25, VY - 0.15, ZA + VH), (VW + 0.25, PY, ZA + VH + 0.3))
    b.collider_box((0, (VY + PY) / 2, ZA + VH + 0.15), (VW + 0.25, (PY - VY) / 2, 0.15), name='vest_roof')
    # vestibule front: sidelights, transom, the double door
    for s in (-1, 1):
        a, c = ((1.02, VY), (VW, VY)) if s > 0 else ((-VW, VY), (-1.02, VY))
        glass_grid(a, c, ZA, ZA + 2.45, 2, 3, name='vest_glass')
    glass_grid((-VW, VY), (VW, VY), ZA + 2.45, ZA + VH, 6, 1, name='vest_glass')
    b.door('entrance_l', (-1.0, VY), ZA, 0.99, 2.4, 0, WHITE, glass=GLASS, open=92)
    b.door('entrance_r', (1.0, VY), ZA, 0.99, 2.4, 180, WHITE, glass=GLASS, open=92)


def drum_parts():
    """The drum wall as (start angle, end angle, solid?) pieces: clerestory lights in threes,
    two groups between each pair of ribs."""
    win, gap = 3.9, 0.75         # degrees: one light, one mullion
    grp = 3 * win + 2 * gap
    out = []
    for sct in range(8):
        base = 22.5 + sct * 45.0
        cur = base
        for off in (11.25, 33.75):
            g0 = base + off - grp / 2
            for i in range(3):
                w0 = g0 + i * (win + gap)
                out.append((cur, w0, True))
                out.append((w0, w0 + win, False))
                cur = w0 + win
        out.append((cur, base + 45.0, True))
    return out


def build_central_block():
    """The three-storey block that carries the dome: walls, attic window band, roof, drum, dome."""
    t = 0.3
    # ---- side walls (full height) with their windows
    for s in (-1, 1):
        x = s * (HX - t / 2)
        up = [dict(s=LINK_Y0 - PY, w=LINK_Y1 - LINK_Y0, z0=ZA, z1=ZA + LINK_H, kind='gap')]      # way through to the wing
        if s > 0:
            b.wall(PINK, (x, PY), (x, HB), 0.0, ZR, t=t, name='central_side', openings=up)
        else:       # A side: below it the front of the Pragati shop, which is part of blender/mab_a.py
            zm = ZA - 0.3
            b.wall(PINK, (x, PY), (x, HB), 0.0, zm, t=t, name='central_side', openings=[dict(s=SHOP_Y0 - PY, w=SHOP_Y1 - SHOP_Y0, z0=ZL, z1=ZL + SHOP_H, kind='gap')])
            b.wall(PINK, (x, PY), (x, HB), zm, ZR, t=t, name='central_side', openings=[dict(up[0], z0=ZA - zm, z1=ZA + LINK_H - zm)])
        for z0 in (ZA + 1.3, Z1 + 1.2):
            for y in (-0.2, 6.2):
                if not (z0 < Z1 and y > 5):      # the links to the wings open here
                    face_window((s * HX, y), 0 if s > 0 else 180, 1.2, z0, z0 + 1.7, mull=1, trans=1)
        for y in (-9.6, -6.2, -2.8, 0.6, 4.0, 7.4):
            face_window((s * HX, y), 0 if s > 0 else 180, 1.25, Z2 + 1.1, Z2 + 2.65, mull=0, trans=0)
        b.box(PINK, (s * HX - (0 if s > 0 else 0.3), PY - 0.15, Z2 + 2.85), (s * HX + (0.3 if s > 0 else 0), HB, ZR + 0.55))     # deep cornice
        band_line((x, PY), (x, HB), ZA + 3.5, t=t)
        band_line((x, PY), (x, HB), Z2 + 0.45, t=t)
        band_line((x, -3.0), (x, HB), ZA - 0.3, t=t, h=0.3)
    # ---- front wall: partition below the front-block roof, attic above
    yf = PY
    b.wall(PINK, (-HX, yf), (HX, yf), ZA, ZR, t=t, name='central_front',
           openings=[dict(s=HX - 5.3, w=10.6, z0=0, z1=7.6, kind='gap')])
    for k in range(14):
        x = -HX + 1.2 + (2 * HX - 2.4) * (k + 0.5) / 14
        face_window((x, yf - t / 2), -90, 1.25, Z2 + 1.1, Z2 + 2.65, mull=0, trans=0)
    b.box(PINK, (-HX - 0.3, yf - t / 2 - 0.3, Z2 + 2.85), (HX + 0.3, yf + t / 2, ZR + 0.55))                # deep cornice
    band_line((-HX, yf), (HX, yf), Z2 + 0.45, t=t)
    # ---- back wall: openings to the stair halls on every floor, glass either side of the lift
    for (z0, z1) in ((0.0, ZA), (ZA, Z1), (Z1, Z2), (Z2, ZR)):
        if z0 < ZA:
            b.wall(PINK, (-HX, HB), (HX, HB), z0, z1, t=t, name='central_back')
            continue
        ops = [dict(s=HX - 11.0, w=4.8, z0=0, z1=3.0, kind='gap'), dict(s=HX + 6.2, w=4.8, z0=0, z1=3.0, kind='gap'),
               dict(s=HX - 4.9, w=9.8, z0=0, z1=3.5, kind='gap')]
        b.wall(PINK, (-HX, HB), (HX, HB), z0, z1, t=t, openings=ops, name='central_back')
    # ---- roof slab with the round opening under the drum, parapet
    rect_minus_circle(CONC, -HX, PY, HX, HB, RD + 0.2, ZR, up=True)
    b.box(CONC, (-11.8, HB, ZR - 0.2), (11.8, 21.3, ZR), skip='zy')
    b.collider_box((0, -11.3, ZR - 0.15), (HX, 1.75, 0.15), name='roof')
    b.collider_box((0, (HB + 21.3) / 2, ZR - 0.15), (11.8, (21.3 - HB) / 2, 0.15), name='roof')
    for s in (-1, 1):
        b.collider_box((s * 12.0, 0, ZR - 0.15), (2.5, 9.6, 0.15), name='roof')
    ring_collider(RD - 0.2, 13.6, ZR - 0.3, ZR, n=16, name='roof_ring')

    # ---- drum: clerestory windows in threes, two groups between each pair of ribs
    zs0, zs1, zt = ZR + 0.55, ZR + 1.9, ZR + 2.4
    ring(PINK, RD, RDO, ZR - 0.3, zs0, n=64, faces='to')
    ring(PINK, RD, RDO, zs1, zt, n=64, faces='bo')
    for (a0, a1, solid) in drum_parts():
        if solid:
            ring(PINK, RD, RDO, zs0, zs1, a0, a1, max(1, round((a1 - a0) / 4)), faces='oe')
        else:   # glass on the middle of the wall
            p = arc((RD + RDO) / 2, a0, a1, 1)
            b.quad(GLASS, (*p[0], zs0), (*p[1], zs0), (*p[1], zs1), (*p[0], zs1))
    ring_collider(RD, RDO, ZR - 0.3, zt, n=24, name='drum')
    ring(MAUVE, RDO, RDO + 0.03, zs0 - 0.22, zs0 - 0.08, n=64, faces='o')
    # eave ring and dome
    ring(PINK, RD - 0.1, RDO + 0.85, zt, zt + 0.28, n=64, faces='tbo')
    ring(PINK, RDO + 0.45, RDO + 0.55, zt + 0.28, zt + 0.4, n=64, faces='to')
    cap(DOME, RDO + 0.5, zt + 0.28, 3.2, nseg=64, nring=9)
    b.cyl(DOME, (0, 0), 0.35, zt + 3.4, zt + 3.75, 10, r_top=0.12)
    for (r, zc) in ((10.3, zt + 0.5), (8.6, zt + 1.45), (6.4, zt + 2.3), (3.6, zt + 3.0)):
        b.collider_cyl((0, 0, zc - 0.5), r, 0.5, name='dome')
    return zs0, zs1, zt


def build_rear_block():
    """Stair halls either side of the lift, with the stair down to the cafeteria between them."""
    t = 0.3
    YB = 21.15     # back wall of this block = front wall of the foyer / cafeteria block
    XO = 11.8      # outer face
    for s in (-1, 1):
        x = s * (XO - t / 2)
        b.wall(PINK, (x, HB), (x, YB + t / 2), 0.0, ZR, t=t, name='rear_side')
        for z0 in (ZA + 2.9, Z1 + 2.9):
            face_window((s * XO, 18.3), 0 if s > 0 else 180, 1.6, z0, z0 + 2.2, mull=1, trans=2)
        face_window((s * XO, 13.0), 0 if s > 0 else 180, 1.1, ZL + 1.2, ZL + 2.6, mull=1, trans=1)
        band_line((x, HB), (x, YB), ZA + 3.5, t=t)
        band_line((x, HB), (x, YB), Z2 + 0.45, t=t)
        band_line((x, HB), (x, YB), ZA - 0.3, t=t, h=0.3)
        b.box(PINK, (s * XO - (0 if s > 0 else 0.3), HB, Z2 + 2.85), (s * XO + (0.3 if s > 0 else 0), YB + t / 2 + 0.3, ZR + 0.55))
        # roof parapet returns
        b.box(PINK, (min(s * XO, s * HX), HB - t / 2, ZR), (max(s * XO, s * HX), HB + t / 2, ZR + 0.55))
    # back wall: solid behind the stair halls, glazed high up over the well
    for s in (-1, 1):
        xa, xc = (4.8, XO) if s > 0 else (-XO, -4.8)
        b.wall(PINK, (xa, YB), (xc, YB), 0.0, ZR, t=t, name='rear_back')
        face_window(((xa + xc) / 2, YB + t / 2), 90, 2.2, Z2 + 0.2, Z2 + 2.6, mull=2, trans=2)
    b.wall(PINK, (-4.8, YB), (4.8, YB), ZA + 3.6, ZR, t=t, name='rear_back_mid',
           openings=[dict(s=0.9, w=7.8, z0=Z1 + 3.6 - (ZA + 3.6), z1=ZR - 1.0 - (ZA + 3.6), kind='window')])
    with b.at((-3.9, YB, 0), 0):
        b.window(WHITE, GLASS, (0, 0), 0.0, 7.8, Z1 + 3.6, ZR - 1.0, mullions=5)
    b.box(PINK, (-XO - 0.3, YB + t / 2, Z2 + 2.85), (XO + 0.3, YB + t / 2 + 0.3, ZR + 0.55))
    band_line((-XO, YB), (XO, YB), Z2 + 0.45, t=t)
    return YB


def build_foyer_block(YB):
    """One storey of auditorium foyer over the cafeteria, under a tiled gable."""
    t = 0.3
    XO, YE = 14.3, 34.8
    ZC = ZA + 3.9          # eaves
    for s in (-1, 1):
        x = s * (XO - t / 2)
        # lower storey: cafeteria wall with its side exit
        d0 = 24.0 - YB
        b.wall(PINK, (x, YB - t / 2), (x, YE), 0.0, ZA, t=t, name='ic_side',
               openings=[dict(s=d0 + t / 2, w=1.3, z0=ZL, z1=ZL + 2.25, kind='door')])
        b.wall(PINK, (x, YB - t / 2), (x, YE), ZA, ZC, t=t, name='foyer_side')
        for y in (27.6, 30.8):
            face_window((s * XO, y), 0 if s > 0 else 180, 1.5, ZL + 1.5, ZL + 3.0, mull=1, trans=1)
        for y in (24.6, 28.0, 31.4):
            face_window((s * XO, y), 0 if s > 0 else 180, 1.5, ZA + 1.0, ZA + 2.8, mull=1, trans=1)
        band_line((x, YB), (x, YE), ZA + 3.5, t=t)
        band_line((x, YB), (x, YE), ZA - 0.3, t=t, h=0.3)
        # the bit of front wall that shows beside the stair halls
        b.wall(PINK, (min(s * 11.8, s * XO), YB), (max(s * 11.8, s * XO), YB), 0.0, ZC, t=t, name='foyer_front')
        # side exit: opens into the covered links (C side: build_c_link, A side: blender/mab_a.py)
        b.door('ic_exit_r' if s > 0 else 'ic_exit_l', (x, 24.0 + (0.0 if s > 0 else 1.3)), ZL, 1.28, 2.2, 90 if s > 0 else -90, WOOD, open=95)
    b.roof(TILE, -XO, YB + 0.2, XO, YE, ZC, pitch=22, overhang=0.6, kind='gable', gable=PINK, soffit=PINK, name='foyer_roof')
    return XO, YE, ZC


def hex_pts():
    return [(-13.9, 34.8), (13.9, 34.8), (27.5, 48.2), (14.0, 61.0), (-14.0, 61.0), (-27.5, 48.2)]


def build_auditorium():
    """Shell of the auditorium: six walls, a low tiled roof over the hexagon, side wings and the stage block."""
    t = 0.35
    H = hex_pts()
    ZE = 14.6
    cx, cy = 0.0, 47.9
    for i in range(6):
        a, c = H[i], H[(i + 1) % 6]
        z0 = ZA if i == 0 else 0.0
        b.wall(PINK, a, c, z0, ZE, t=t, name='audi_wall')
        if i != 0:
            band_line(a, c, ZA - 0.3, t=t, h=0.3)
            band_line(a, c, ZA + 3.5, t=t)
            band_line(a, c, ZE - 1.2, t=t)
            L = math.hypot(c[0] - a[0], c[1] - a[1])
            nrm = degrees(atan2(c[1] - a[1], c[0] - a[0])) - 90
            for k in range(3):
                f = (k + 0.5) / 3
                p = (a[0] + (c[0] - a[0]) * f + cos(radians(nrm)) * t / 2, a[1] + (c[1] - a[1]) * f + sin(radians(nrm)) * t / 2)
                if i in (1, 5) and k < 2:
                    continue    # hidden behind the side wings
                face_window(p, nrm, 1.5, Z1 + 0.6, Z1 + 3.4, mull=1, trans=2)
        else:
            band_line(a, c, ZE - 1.2, t=t)
    # roof: eave hexagon -> small top hexagon
    def scaled(k, lift=0.0):
        return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in H]
    eave = scaled(1.045)
    top = scaled(0.26)
    ZT = ZE + 4.6
    for i in range(6):
        j = (i + 1) % 6
        roof_plane(TILE, (*eave[i], ZE), (*eave[j], ZE), (*top[j], ZT), (*top[i], ZT))
        b.quad(PINK, (*eave[i], ZE - 0.22), (*eave[j], ZE - 0.22), (*eave[j], ZE + 0.02), (*eave[i], ZE + 0.02), face=(eave[i][0] + eave[j][0] - 2 * cx, eave[i][1] + eave[j][1] - 2 * cy, 0))
    b.poly(TILE, [(*p, ZT) for p in top], face=(0, 0, 1))
    b.poly(PINK, [(*p, ZE - 0.02) for p in eave], face=(0, 0, -1))
    b.collider_box((cx, cy, ZE + 0.1), (14.0, 13.0, 0.15), name='audi_roof')
    for s in (-1, 1):
        b.collider_box((s * 17.5, cy, ZE + 0.1), (8.0, 6.5, 0.15), name='audi_roof')
    b.collider_box((cx, cy, ZE + 2.4), (9.0, 7.0, 2.3), name='audi_roof_top')
    # side wings against the two front diagonals
    for s in (-1, 1):
        with b.at((s * 23.4, 38.7, 0), 44.6 if s > 0 else -44.6):    # local -Y faces away from the hall
            b.box(PINK, (-8.2, -4.0, 0.0), (8.2, 4.2, 11.6), collide=True, name='audi_wing')
            b.roof(TILE, -8.2, -4.0, 8.2, 4.0, 11.6, pitch=24, overhang=0.5, kind='gable', gable=PINK, soffit=PINK, collide=False)
            for z0 in (ZL + 1.2, ZA + 1.0, Z1 + 0.2):
                for x in (-5.6, -1.9, 1.9, 5.6):
                    face_window((x, -4.0), -90, 1.3, z0, z0 + 1.6, mull=1, trans=1)
            b.box(MAUVE, (-8.22, -4.02, ZA - 0.3), (8.22, 4.0, ZA), skip='zZY')
            b.box(MAUVE, (-8.22, -4.02, ZA + 3.5), (8.22, 4.0, ZA + 3.66), skip='zZY')
    # stage block behind
    b.box(PINK, (-20.0, 61.0, 0.0), (20.0, 69.5, ZE), collide=True, top=CONC, name='stage_block')
    b.box(PINK, (-20.2, 60.9, ZE), (20.2, 69.7, ZE + 0.5), top=CONC)
    b.box(MAUVE, (-20.02, 61.0, ZA - 0.3), (20.02, 69.52, ZA), skip='zZy')
    b.box(MAUVE, (-20.02, 61.0, ZA + 3.5), (20.02, 69.52, ZA + 3.66), skip='zZy')
    for x in (-15, -9, -3, 3, 9, 15):
        face_window((x, 69.5), 90, 1.3, Z1 + 0.6, Z1 + 2.4, mull=1, trans=1)
    b.box(PANE, (-1.3, 69.5, 0.25), (1.3, 69.56, 2.75), skip='y')         # stage door (shut)
    return ZE


# ---- the link to the C wing (blender/mab_c.py): its street, x 14.2..17.6 in that model's frame, is carried on to the
# atrium on the main floor and, below, past the side of the central block to the side door of the cafeteria
MABC = (262.16, -98.25, 15.0)      # placement of mab_c: world x, z, angle
LINK_Y0, LINK_Y1, LINK_H = 5.3, 8.1, 2.65
SHOP_Y0, SHOP_Y1, SHOP_H = 5.0, 9.7, 3.0       # front of Pragati in the lower part of the left wall (same numbers in blender/mab_a.py)


def from_mabc(x, y):
    a = radians(MABC[2])
    return to_model(MABC[0] + x * cos(a) - y * sin(a), MABC[1] - (x * sin(a) + y * cos(a)))


def build_c_link():
    p0, p1 = from_mabc(15.9, 51.2), from_mabc(15.9, 52.2)
    u = (p1[0] - p0[0], p1[1] - p0[1])          # along the link, towards the dome
    v = (-u[1], u[0])                           # to its left (forecourt side)
    ang = degrees(atan2(u[1], u[0]))
    H, T, ZS = 1.7, 0.3, 1.35                   # half width, wall, lower floor of the wing
    ZC, ZT = ZA - 0.3, 9.0                      # ceiling below, top of the roof above
    P = lambda t, w: (p0[0] + u[0] * t + v[0] * w, p0[1] + u[1] * t + v[1] * w)
    at_x = lambda x, w: (p0[0] + v[0] * w - x) / -u[0]      # distance along the link where side w reaches dome x
    X0, X1, Y1 = 14.5, 18.1, 26.2               # the lower passage beside the central block
    RL = 6.3                                    # length of the ramp from the wing's floor to the cafeteria's
    tl, tr = at_x(X0, H), at_x(X0, -H)
    ql, qr = at_x(X1, H), at_x(X1, -H)
    zg = max(gz_max(X0 - 2.7, 3.0, X1 + 0.3, Y1), max(gz(*P(t, w)) for t in range(0, 20) for w in (-1.7, 0, 1.7)))
    print('[b_dome] C link: ground at most %.2f, floor %.2f; upper corridor %.1f / %.1f m' % (zg, ZL, tl, tr))
    win = lambda s, z0, w=2.2, h=1.7: dict(s=s, w=w, z0=z0 - ZB, z1=z0 + h - ZB, kind='window')
    ZB = -0.4
    with b.at((*p0, 0), ang):
        # ---- walls
        for side, L, n in ((1, tl + 0.08, 4), (-1, tr + 0.08, 5)):
            yc = side * (H + T / 2)
            Ll = L if side > 0 else qr + 0.1
            for (z0, z1, ln, sill) in ((ZB, ZC, Ll, ZS + 0.8), (ZC, ZT + 0.9, L, ZA + 0.95)):
                nn = max(1, round(ln / 4.4))
                ops = [dict(s=ln * (k + 0.5) / nn - 1.1, w=2.2, z0=sill - z0, z1=sill + 1.75 - z0, kind='window') for k in range(nn)]
                if side > 0 or z0 > 0:
                    ops = [o for o in ops if o['s'] + 2.4 < ln]
                b.wall(PINK, (0, yc), (ln, yc), z0, z1, t=T, openings=ops, name='clink')
                with b.at((0, yc, 0), 0):
                    for o in ops:
                        b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], z0 + o['z0'], z0 + o['z1'], mullions=2)
                yo = side * (H + T)
                if z0 > 0:
                    b.box(MAUVE, (0, min(yo, yo + side * 0.02), ZA - 0.3), (L, max(yo, yo + side * 0.02), ZA), skip='zZxX')
                    b.box(MAUVE, (0, min(yo, yo + side * 0.02), ZT - 0.3), (L, max(yo, yo + side * 0.02), ZT - 0.14), skip='zZxX')
        # ---- floors: colliders run on under the dome's own floor, so there is no seam to fall into
        b.collider_ramp((0, 0, ZS), (RL, 0, ZL), 2 * H + 0.3, 0.5, name='clink_ramp')
        b.collider_box(((RL + tl) / 2, 0, ZL - 0.25), ((tl - RL) / 2 + 0.2, H + 0.1, 0.25), name='clink_floor')
        b.collider_box((tr / 2, 0, ZA - 0.15), (tr / 2 + 0.1, H + 0.1, 0.15), name='clink_up')
        b.collider_box((tr / 2 - 0.05, 0, ZT - 0.15), (tr / 2, H + T, 0.15), name='clink_roof')
        b.quad(GFLOOR, (0, -H, ZS), (RL, -H, ZL), (RL, H, ZL), (0, H, ZS), face=(0, 0, 1))
        # skylights
        for t in (4.5, 9.5, 14.5):
            b.box(WHITE, (t - 1.05, -0.65, ZT), (t + 1.05, 0.65, ZT + 0.22), skip='z')
            b.box(PANE, (t - 0.95, -0.55, ZT + 0.22), (t + 0.95, 0.55, ZT + 0.3), skip='z')
        for t in (3.0, 8.0, 13.0, 18.0):
            b.box(TUBE, (t - 0.6, -0.05, ZC - 0.06), (t + 0.6, 0.05, ZC - 0.005), skip='Z')
            b.box(TUBE, (t - 0.6, -0.05, ZT - 0.36), (t + 0.6, 0.05, ZT - 0.305), skip='Z')
        for i, t in enumerate((5.0, 14.0)):
            b.light('clink_%d' % i, (t, 0, ZC - 0.5), color='#F4F6FF', power=11, range=11)
            b.light('clink_up_%d' % i, (t, 0, ZT - 0.9), color='#F4F6FF', power=9, range=11)
        b.zone('clink', (0, -H, ZL - 0.3), (ql + 0.5, H, ZC), cam=3.2, indoor=0.7)
        b.zone('clink_up', (0, -H, ZA - 0.2), (tl + 0.6, H, ZT - 0.3), cam=3.2, indoor=0.7)

    def flat(m, pts, z, up=True):
        b.poly(m, [(*q, z) for q in pts], face=(0, 0, 1 if up else -1))
    up = [P(0, H), P(tl, H), P(tr, -H), P(0, -H)]
    flat(GFLOOR, up, ZA)
    flat(ICREAM, up, ZT - 0.3, False)
    flat(CONC, [P(0, H + T), P(at_x(X0, H + T), H + T), P(at_x(X0, -H - T), -H - T), P(0, -H - T)], ZT)
    b.box(GFLOOR, (X0 - 0.31, LINK_Y0, ZA - 0.02), (X0 + 0.01, LINK_Y1, ZA + 0.004), skip='zyY')        # threshold in the atrium wall
    low = [P(RL, H), P(ql, H), P(qr, -H), P(RL, -H)]
    flat(GFLOOR, low, ZL)
    flat(ICREAM, [P(0, H), P(ql, H), P(qr, -H), P(0, -H)], ZC, False)
    # ---- passage beside the central block, x 14.5..18.1
    yl, yr = P(ql, H)[1], P(qr, -H)[1]
    ye = P(tl, H)[1]
    lane = [(X1, yl), (X1, Y1), (X0 - 0.2, Y1), (X0 - 0.2, 21.0), (X0, 21.0), (X0, ye)]
    flat(GFLOOR, lane[:3] + [(X0 - 0.2, ye + 0.12)], ZL)
    flat(ICREAM, lane[:3] + [(X0 - 0.2, ye + 0.12)], ZC, False)
    b.collider_box(((X0 + X1) / 2, (3.0 + Y1 + 0.2) / 2, ZL - 0.25), ((X1 - X0) / 2 + 0.3, (Y1 + 0.2 - 3.0) / 2, 0.25), name='clink_floor')
    ry = P(at_x(X1 + 0.6, -H - T / 2), -H - T / 2)[1]
    ry2 = P(at_x(X0 - 0.2, -H - T / 2), -H - T / 2)[1]
    flat(CONC, [(X1 + 0.6, ry), (X1 + 0.6, Y1 + 0.5), (X0 - 0.2, Y1 + 0.5), (X0 - 0.2, ry2)], ZA)
    b.box(CONC, (11.8, HB, ZA - 0.3), (X0 - 0.2, 21.0, ZA), skip='xXyYz')
    b.box(MAUVE, (X1 + 0.6, ry, ZC), (X1 + 0.62, Y1 + 0.5, ZA + 0.02), skip='x')
    b.box(MAUVE, (X0 - 0.2, Y1 + 0.5, ZC), (X1 + 0.62, Y1 + 0.52, ZA + 0.02), skip='y')
    b.quad(CONC, (X1 + 0.25, ry, ZC), (X1 + 0.6, ry, ZC), (X1 + 0.6, Y1 + 0.5, ZC), (X1 + 0.25, Y1 + 0.5, ZC), face=(0, 0, -1))
    b.collider_box((15.2, (7.0 + Y1 + 0.5) / 2, ZA - 0.15), (3.5, (Y1 + 0.5 - 7.0) / 2, 0.15), name='clink_roof')
    xo = X1 + 0.125
    ops = [dict(s=y - yr + 0.2, w=2.2, z0=ZL + 0.9 - ZB, z1=ZL + 2.7 - ZB, kind='window') for y in (9.2, 13.2, 17.2, 20.6)]
    b.wall(PINK, (xo, yr - 0.2), (xo, Y1 + 0.25), ZB, ZC, t=0.25, openings=ops + [dict(s=23.8 - yr + 0.2, w=1.7, z0=ZL - ZB, z1=ZL + 2.6 - ZB, kind='gap')], name='clink')
    with b.at((xo, yr - 0.2, 0), 90):
        for o in ops:
            b.window(WHITE, GLASS, (0, 0), o['s'], o['w'], ZB + o['z0'], ZB + o['z1'], mullions=2)
    b.wall(PINK, (X0 - 0.2, Y1 + 0.125), (X1 + 0.25, Y1 + 0.125), ZB, ZC, t=0.25, name='clink')
    b.box(GFLOOR, (X1 - 0.01, 23.8, ZL - 0.02), (X1 + 0.26, 25.5, ZL + 0.004), skip='zyY')
    b.wall(ICREAM, (X0 - 0.12, HB), (X0 - 0.12, 21.3), ZB, ZC, t=0.24, name='clink_front')
    b.stairs(STEP, (X1 + 0.25 + 1.2, 24.65, ZL - 0.6), 180, 1.9, 0.6, 4, run=0.3, name='ic_exit_steps')
    # ---- fronts along the passage: student welfare office, stationery and printing window (shut)
    def front(y0, y1, z0, z1, m=PANE):
        b.box(m, (X0, y0, z0), (X0 + 0.04, y1, z1), skip='x')
        for (ya, yb, za, zb) in ((y0 - 0.07, y0, z0, z1 + 0.07), (y1, y1 + 0.07, z0, z1 + 0.07), (y0, y1, z1, z1 + 0.07)):
            b.box(WHITE, (X0, ya, za), (X0 + 0.07, yb, zb), skip='x')
    front(11.0, 12.0, ZL, ZL + 2.15, WOOD)
    front(12.9, 15.0, ZL + 0.95, ZL + 2.3)
    front(16.6, 19.4, ZL + 0.95, ZL + 2.4)
    b.box(STEEL, (X0, 16.5, ZL + 0.88), (X0 + 0.32, 19.5, ZL + 0.94), collide=True, name='counter')
    board = lambda n, y, z, text, w, h, x=X0 + 0.05, look=0: b.marker('board', n, (x, y, z), facing(look), text=text, w=w, h=h, bg='#1F7A4D', fg='#ffffff', border='#ffffff')
    board('l0', 13.0, ZL + 2.72, 'STUDENT WELFARE DIVISION', 3.6, 0.32)
    board('l1', 18.0, ZL + 2.82, 'STATIONERY  \u00b7  PRINTOUTS', 3.0, 0.32)
    board('l2', 24.65, ZL + 2.62, 'CAFETERIA (IC)|\u2191 B-DOME ATRIUM', 1.9, 0.5, x=14.32)
    board('l5', 6.3, ZL + 2.5, 'CAFETERIA (IC)  \u2192|B-DOME ATRIUM  \u2192', 2.2, 0.55)
    board('l3', LINK_Y0 + 1.4, ZA + LINK_H + 0.25, 'C WING  \u2192  D-SPINE  \u00b7  LIBRARY  \u00b7  LT-1  LT-2', 3.0, 0.24, x=14.16, look=180)
    board('l4', 24.65, ZL + 2.82, 'CAFETERIA (IC)  \u00b7  B-DOME', 2.2, 0.26, x=X1 + 0.28)
    b.marker('cdoor', 'swd', (X0 + 0.5, 11.5, ZL), facing(0), room='STUDENT WELFARE DIVISION')
    b.marker('cdoor', 'print', (X0 + 0.6, 18.0, ZL), facing(0), room='STATIONERY')
    for y in (9.5, 14.5, 19.5, 24.2):
        b.box(TUBE, (16.25, y - 0.6, ZC - 0.06), (16.35, y + 0.6, ZC - 0.005), skip='Z')
    b.light('clane_a', (16.3, 12.0, ZC - 0.5), color='#F4F6FF', power=11, range=11)
    b.light('clane_b', (16.3, 20.5, ZC - 0.5), color='#F4F6FF', power=11, range=11)
    b.zone('clane', (X0, yl, ZL - 0.3), (X1, Y1, ZC), cam=3.2, indoor=0.7)


def build_site_furniture(ramps):
    """Planters, fountains, the flagpole and the clipped hedge along the flag lawn."""
    def planter(x, y, r=2.6):
        z = gz(x, y) + 0.09
        zmin = min(gz(x + dx, y + dy) for dx in (-r, 0, r) for dy in (-r, 0, r))
        for k in range(4):   # squat legs
            a = radians(45 + 90 * k)
            b.box(STEP, (x + cos(a) * r * 0.62 - 0.32, y + sin(a) * r * 0.62 - 0.32, zmin), (x + cos(a) * r * 0.62 + 0.32, y + sin(a) * r * 0.62 + 0.32, z + 0.42))
        ring(STEP, 0.0, r, z + 0.38, z + 0.78, n=20, faces='bo', cx=x, cy=y)
        ring(STEP, r - 0.28, r, z + 0.78, z + 0.86, n=20, faces='tio', cx=x, cy=y)
        ring(GRASS, 0.0, r - 0.28, z + 0.7, z + 0.83, n=20, faces='t', cx=x, cy=y)
        b.collider_cyl((x, y, (zmin + z + 0.86) / 2), r, (z + 0.86 - zmin) / 2, name='planter')

    yf = FOOT_Y
    for x in (-30.0, -10.5, 10.5, 30.0):
        planter(x, yf + (0.0 if abs(x) < 20 else 1.0))

    def fountain(x, y, w=3.4):
        z = gz(x, y) + 0.09
        zmin = min(gz(x + dx, y + dy) for dx in (-w / 2, w / 2) for dy in (-w / 2, w / 2)) - 0.1
        zt = max(gz(x + dx, y + dy) for dx in (-w / 2, w / 2) for dy in (-w / 2, w / 2)) + 0.55
        h = w / 2
        for (x0, y0, x1, y1) in ((x - h, y - h, x + h, y - h + 0.35), (x - h, y + h - 0.35, x + h, y + h), (x - h, y - h + 0.35, x - h + 0.35, y + h - 0.35), (x + h - 0.35, y - h + 0.35, x + h, y + h - 0.35)):
            b.box(MAUVE, (x0, y0, zmin), (x1, y1, zt), top=STEP)
        b.box(STEP, (x - h + 0.35, y - h + 0.35, zmin), (x + h - 0.35, y + h - 0.35, zt - 0.4), skip='zxXyY')
        b.quad(WATER, (x - h + 0.35, y - h + 0.35, zt - 0.18), (x + h - 0.35, y - h + 0.35, zt - 0.18), (x + h - 0.35, y + h - 0.35, zt - 0.18), (x - h + 0.35, y + h - 0.35, zt - 0.18), face=(0, 0, 1))
        b.box(STEP, (x - 0.3, y - 0.3, zt - 0.4), (x + 0.3, y + 0.3, zt + 0.25))
        b.collider_box((x, y, (zmin + zt) / 2), (h, h, (zt - zmin) / 2), name='fountain')

    for x in (-20.3, 20.3):
        fountain(x, yf - 0.4)

    # flag lawn edge: a stone kerb along the lawn's straight side, broken by the paved bay around the pole
    YK = LAWN_Y
    PX, PYY = (LAWN_X0 + LAWN_X1) / 2, YK - 1.3
    x = LAWN_X0
    while x < LAWN_X1 - 1e-6:
        x0, x1 = x, min(x + 3.0, LAWN_X1)
        x += 3.0
        if x1 > PX - 2.5 and x0 < PX + 2.5:      # the bay
            if x0 < PX - 2.5:
                x1 = PX - 2.5
            elif x1 > PX + 2.5:
                x0 = PX + 2.5
            else:
                continue
        zs_ = [gz(xx, yy) for xx in (x0, x1) for yy in (YK, YK - 0.3)]
        b.box(STEP, (x0, YK - 0.3, min(zs_) - 0.25), (x1, YK, max(zs_) + 0.22))
        b.collider_box(((x0 + x1) / 2, YK - 0.15, max(zs_)), ((x1 - x0) / 2, 0.15, 0.22), name='kerb')
    # paved bay and pole
    zb = max(gz(PX + dx, PYY + dy) for dx in (-2.5, 0, 2.5) for dy in (-2.5, 0, 1.3))
    ring(BAND, 0.0, 2.5, zb - 0.9, zb + 0.12, n=18, faces='to', cx=PX, cy=PYY)
    ring(STEP, 2.5, 2.75, zb - 0.9, zb + 0.24, n=18, faces='tio', a0=180, a1=360, cx=PX, cy=PYY)
    ring(STEP, 0.0, 0.75, zb + 0.12, zb + 0.5, n=12, faces='to', cx=PX, cy=PYY)
    ring(STEP, 0.0, 0.45, zb + 0.5, zb + 0.8, n=12, faces='to', cx=PX, cy=PYY)
    b.cyl(WHITE, (PX, PYY), 0.085, zb + 0.8, zb + 15.0, 8, r_top=0.05)
    b.cyl(WHITE, (PX, PYY), 0.11, zb + 15.0, zb + 15.18, 8, r_top=0.02)
    b.collider_cyl((PX, PYY, zb + 0.4), 0.75, 0.45, name='pole_base')
    b.collider_cyl((PX, PYY, zb + 4.0), 0.12, 3.5, name='pole')
    return (PX, PYY, zb)


# ---- build the exterior -------------------------------------------------------------------------
fore_v, fore_f = build_forecourt()
build_steps_and_porch()
ramps = build_ramps()
build_front_block()
zs0, zs1, zt = build_central_block()
YB = build_rear_block()
XO_F, YE_F, ZC_F = build_foyer_block(YB)
ZE_A = build_auditorium()
build_c_link()
pole = build_site_furniture(ramps)

# the flag is its own node so the plugin can wave it
with b.obj('FLAG_cloth', (pole[0], pole[1], pole[2] + 14.7)):
    nx_, nz_ = 10, 5
    fw, fh = 2.7, 1.7
    for i in range(nx_):
        for j in range(nz_):
            x0, x1 = 0.06 + fw * i / nx_, 0.06 + fw * (i + 1) / nx_
            z0, z1 = -fh * (j + 1) / nz_, -fh * j / nz_
            b.quad(FLAG, (x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1))

# fest banners on the porch columns (shown by the plugin while a fest is on)
with b.obj('DET_banners'):
    for i, x in enumerate(COLS_X):
        m = (BAN_Y, BAN_B, BAN_R)[i % 3]
        b.quad(m, (x - 0.5, COL_Y - COL_W / 2 - 0.06, ZA + 0.7), (x + 0.5, COL_Y - COL_W / 2 - 0.06, ZA + 0.7), (x + 0.5, COL_Y - COL_W / 2 - 0.06, ZA + 6.9), (x - 0.5, COL_Y - COL_W / 2 - 0.06, ZA + 6.9))

EXTERIOR_TRIS = b.ntri

# =================================================================================================
#  INTERIOR (everything below lives in INT_main)
# =================================================================================================
def circ_rail(r, z, a0=0.0, a1=360.0, n=64, height=1.05, bars=3, post_every=4, m=None, name='gallery_rail'):
    m = m or STEEL
    p = arc(r, a0, a1, n)
    for k in range(n):
        A, C = p[k], p[k + 1]
        b.tube(m, (*A, z + height), (*C, z + height), 0.03, 5)
        for i in range(1, bars + 1):
            zz = z + height * i / (bars + 1)
            b.tube(m, (*A, zz), (*C, zz), 0.014, 4)
        if k % post_every == 0:
            b.tube(m, (*A, z), (*A, z + height), 0.022, 5)
    step = (a1 - a0) / (n // 2)
    for k in range(n // 2):
        a = a0 + step * (k + 0.5)
        b.collider_box((r * cos(radians(a)), r * sin(radians(a)), z + height / 2 + 0.05), (0.05, r * math.tan(radians(step / 2)) + 0.03, height / 2 + 0.05), rot_z=a, name=name)


def build_atrium():
    t = 0.3
    x0, x1, y0, y1 = -HX + t, HX - t, PY + t / 2, HB - t / 2
    # ---- floor: red granite with a darker ring under the columns and a dark border
    ring(GRAN, 0.0, RC - 0.5, ZA - 0.05, ZA, n=72, faces='t')
    ring(GRAND, RC - 0.5, RC + 0.25, ZA - 0.05, ZA, n=72, faces='t')
    bw = 0.5
    rect_minus_circle(GRAN, x0 + bw, y0 + bw, x1 - bw, y1 - bw, RC + 0.25, ZA)
    for (a, c) in (((x0, y0), (x1, y0 + bw)), ((x0, y1 - bw), (x1, y1)), ((x0, y0 + bw), (x0 + bw, y1 - bw)), ((x1 - bw, y0 + bw), (x1, y1 - bw))):
        b.quad(GRAND, (a[0], a[1], ZA), (c[0], a[1], ZA), (c[0], c[1], ZA), (a[0], c[1], ZA), face=(0, 0, 1))
    b.quad(GRAN, (-2.4, -16.4, ZA), (2.4, -16.4, ZA), (2.4, y0, ZA), (-2.4, y0, ZA), face=(0, 0, 1))      # vestibule floor
    b.collider_box((0, (y0 + y1) / 2, ZA - 0.5), (HX, (y1 - y0) / 2 + 0.3, 0.5), name='atrium_floor')

    # ---- columns: eight round maroon shafts through all three storeys
    for k in range(8):
        a = radians(22.5 + 45 * k)
        cx_, cy_ = RC * cos(a), RC * sin(a)
        b.cyl(MAROON, (cx_, cy_), 0.42, ZA, ZR - 0.3, 14, collide=True, cap=False, name='atrium_col')
        b.cyl(GRAND, (cx_, cy_), 0.5, ZA, ZA + 0.18, 14, cap=True)

    # ---- galleries
    for zf in (Z1, Z2):
        rect_minus_circle(GRAN, x0, y0, x1, y1, RV, zf, up=True)
        rect_minus_circle(IWHITE, x0, y0, x1, y1, RV, zf - 0.35, up=False)
        ring(IWHITE, RV, RV + 0.2, zf - 0.95, zf + 0.14, n=72, faces='tbi')
        b.collider_box((0, (y0 - 8.4) / 2 - 0.1, zf - 0.18), (HX, (-8.4 - y0) / 2 + 0.25, 0.18), name='gallery')
        b.collider_box((0, (y1 + 8.4) / 2, zf - 0.18), (HX, (y1 - 8.4) / 2 + 0.3, 0.18), name='gallery')
        for s in (-1, 1):
            b.collider_box((s * (HX + 8.4) / 2, 0, zf - 0.18), ((HX - 8.4) / 2, 8.5, 0.18), name='gallery')
        ring_collider(RV - 0.05, 12.2, zf - 0.36, zf, n=32, name='gallery_ring')
        circ_rail(RV + 0.12, zf + 0.14)
        # downlights under the gallery
        for k in range(16):
            a = radians(11.25 + 22.5 * k)
            r = 10.6
            b.box(TUBE, (r * cos(a) - 0.11, r * sin(a) - 0.11, zf - 0.37), (r * cos(a) + 0.11, r * sin(a) + 0.11, zf - 0.352), skip='Z')
    # ---- wall linings (cream), a storey at a time so the openings match the structure
    e = 0.012
    for s in (-1, 1):
        xs_ = s * (x1 - e)
        for (ya, yb, za) in ((y0, LINK_Y0, ZA), (LINK_Y0, LINK_Y1, ZA + LINK_H), (LINK_Y1, y1, ZA)):
            b.quad(ICREAM, (xs_, ya, za), (xs_, yb, za), (xs_, yb, ZR - 0.3), (xs_, ya, ZR - 0.3), face=(-s, 0, 0))
    # front wall: cream either side of the glass, all of it above
    for s in (-1, 1):
        xa, xc = (5.3, x1) if s > 0 else (x0, -5.3)
        b.quad(ICREAM, (xa, y0 + e, ZA), (xc, y0 + e, ZA), (xc, y0 + e, ZA + 7.6), (xa, y0 + e, ZA + 7.6), face=(0, 1, 0))
    b.quad(ICREAM, (x0, y0 + e, ZA + 7.6), (x1, y0 + e, ZA + 7.6), (x1, y0 + e, ZR - 0.3), (x0, y0 + e, ZR - 0.3), face=(0, 1, 0))
    for k in range(14):   # the green slot windows of the top storey, seen from inside
        x = -HX + 1.2 + (2 * HX - 2.4) * (k + 0.5) / 14
        b.box(PANE, (x - 0.62, y0 + e, Z2 + 1.1), (x + 0.62, y0 + e + 0.02, Z2 + 2.65), skip='y')
    # back wall lining: solid strips between the openings
    for (zf, zc) in ((ZA, Z1), (Z1, Z2), (Z2, ZR)):
        top = zc - (0.35 if zc < ZR else 0.3)
        for (xa, xc, zo) in ((x0, -11.0, 0), (-11.0, -6.2, 3.0), (-6.2, -4.9, 0), (-4.9, 4.9, 3.5), (4.9, 6.2, 0), (6.2, 11.0, 3.0), (11.0, x1, 0)):
            if zf + zo < top:
                b.quad(ICREAM, (xa, y1 - e, zf + zo), (xc, y1 - e, zf + zo), (xc, y1 - e, top), (xa, y1 - e, top), face=(0, -1, 0))
    # ceiling of the top gallery
    rect_minus_circle(IWHITE, x0, y0, x1, y1, RD, ZR - 0.3, up=False)

    # ---- two gold discs on maroon-red panels, facing each other across the hall
    for s in (-1, 1):
        xw = s * (x1 - 0.02)
        b.box(PANEL, (min(xw, xw - s * 0.06), -2.9, ZA + 0.25), (max(xw, xw - s * 0.06), 2.9, ZA + 4.05))
        b.box(IWHITE, (min(xw, xw - s * 1.0), -3.2, ZA + 4.1), (max(xw, xw - s * 1.0), 3.2, ZA + 4.28))
        with b.at((xw - s * 0.06, 0.0, ZA + 2.15), 0 if s < 0 else 180):
            # a disc lying against the wall: build it around local X
            n = 40
            for (r0, r1, d0, d1) in ((0.0, 1.62, 0.0, 0.09), (1.36, 1.5, 0.09, 0.13), (0.0, 0.92, 0.09, 0.12), (0.34, 0.5, 0.12, 0.15)):
                for k in range(n):
                    a0_, a1_ = 2 * pi * k / n, 2 * pi * (k + 1) / n
                    pa = (d1, r1 * cos(a0_), r1 * sin(a0_)); pb = (d1, r1 * cos(a1_), r1 * sin(a1_))
                    if r0 < 1e-6:
                        b.poly(GOLD, [(d1, 0, 0), pa, pb], face=(1, 0, 0))
                    else:
                        b.poly(GOLD, [(d1, r0 * cos(a0_), r0 * sin(a0_)), pa, pb, (d1, r0 * cos(a1_), r0 * sin(a1_))], face=(1, 0, 0))
                    b.poly(GOLD, [(d0, r1 * cos(a0_), r1 * sin(a0_)), (d0, r1 * cos(a1_), r1 * sin(a1_)), pb, pa], face=(0, cos((a0_ + a1_) / 2), sin((a0_ + a1_) / 2)))
        for y in (-3.6, 3.6):
            plant(xw - s * 0.55, y, ZA)
        plant(xw - s * 0.9, -1.9, ZA, 0.8)
        plant(xw - s * 0.9, 1.9, ZA, 0.8)
    # ---- shut doors and their plates on the upper floors
    for zf in (Z1, Z2):
        for s in (-1, 1):
            xw = s * (x1 - 0.02)
            for y in (-7.4, 6.4):
                b.box(WOOD, (min(xw, xw - s * 0.05), y - 0.55, zf), (max(xw, xw - s * 0.05), y + 0.55, zf + 2.2))
                b.box(IWHITE, (min(xw, xw - s * 0.07), y - 0.62, zf), (max(xw, xw - s * 0.07), y - 0.55, zf + 2.27))
                b.box(IWHITE, (min(xw, xw - s * 0.07), y + 0.55, zf), (max(xw, xw - s * 0.07), y + 0.62, zf + 2.27))
                b.box(IWHITE, (min(xw, xw - s * 0.07), y - 0.62, zf + 2.2), (max(xw, xw - s * 0.07), y + 0.62, zf + 2.27))
    # ---- notice boards on the front wall, either side of the glass
    for s in (-1, 1):
        xc_ = s * 9.6
        b.box(BOARD, (xc_ - 1.5, y0 + e, ZA + 1.05), (xc_ + 1.5, y0 + e + 0.05, ZA + 2.45))
        b.box(WOOD, (xc_ - 1.56, y0 + e, ZA + 0.99), (xc_ + 1.56, y0 + e + 0.07, ZA + 1.05))
        b.box(WOOD, (xc_ - 1.56, y0 + e, ZA + 2.45), (xc_ + 1.56, y0 + e + 0.07, ZA + 2.51))
        papers = [(-1.2, 1.55, 0.5, 0.7, IWHITE), (-0.55, 1.35, 0.45, 0.62, YEL), (0.05, 1.6, 0.6, 0.42, IWHITE), (0.05, 1.12, 0.42, 0.4, ORG), (0.78, 1.3, 0.55, 0.78, IWHITE), (-1.15, 1.12, 0.4, 0.34, IWHITE)]
        for (px, pz, pw, ph, pm) in papers:
            b.box(pm, (xc_ + px, y0 + e + 0.05, ZA + pz), (xc_ + px + pw, y0 + e + 0.058, ZA + pz + ph), skip='y')
    # ---- wall TV
    b.box(BLACK, (x0 + 0.02, -6.9, ZA + 2.2), (x0 + 0.1, -5.4, ZA + 3.1))
    b.box(SCREEN, (x0 + 0.1, -6.84, ZA + 2.26), (x0 + 0.105, -5.46, ZA + 3.04), skip='x')
    # ---- plants by the columns nearest the door and the lift
    for (px, py) in ((-4.4, -9.6), (4.4, -9.6), (-5.7, 8.9), (5.7, 8.9), (-12.9, -11.6), (12.9, -11.6)):
        plant(px, py, ZA)

    # ---- under the dome: maroon ring beam, cream clerestory wall, grey dome, eight ribs, octagonal boss
    ring(MAROON, RV - 0.1, RD, ZR - 0.75, ZR - 0.3, n=72, faces='bi')
    ring(MAROON, RD - 0.02, RD, ZR - 0.3, ZR + 0.18, n=72, faces='i')
    R_in, rise_in = RD, 3.0
    cap(DOMEIN, R_in, zt, rise_in, nseg=64, nring=9, inside=True)
    zs0_, zs1_ = ZR + 0.55, ZR + 1.9
    ring(ICREAM, RD, RD + 0.01, ZR + 0.18, zs0_, n=72, faces='i')
    ring(ICREAM, RD, RD + 0.01, zs1_, zt, n=72, faces='i')
    for (a0, a1, solid) in drum_parts():
        if solid:
            ring(ICREAM, RD, (RD + RDO) / 2, zs0_, zs1_, a0, a1, max(1, round((a1 - a0) / 4)), faces='ie')
    for k in range(8):
        a = 22.5 + 45 * k
        with b.at((0, 0, 0), a):
            # pilaster up the drum, then the rib across the dome
            b.box(MAROON, (RD - 0.22, -0.2, ZR + 0.18), (RD, 0.2, zt + 0.05), skip='X')
            nseg = 10
            for i in range(nseg):
                r_a, r_b = R_in - (R_in - 0.6) * i / nseg, R_in - (R_in - 0.6) * (i + 1) / nseg
                z_a, z_b = cap_z(r_a, R_in, zt, rise_in), cap_z(r_b, R_in, zt, rise_in)
                d = 0.26
                b.poly(MAROON, [(r_a, -0.2, z_a - d), (r_b, -0.2, z_b - d), (r_b, 0.2, z_b - d), (r_a, 0.2, z_a - d)], face=(0, 0, -1))
                b.poly(MAROON, [(r_a, -0.2, z_a - d), (r_b, -0.2, z_b - d), (r_b, -0.2, z_b + 0.02), (r_a, -0.2, z_a + 0.02)], face=(0, -1, 0))
                b.poly(MAROON, [(r_a, 0.2, z_a - d), (r_b, 0.2, z_b - d), (r_b, 0.2, z_b + 0.02), (r_a, 0.2, z_a + 0.02)], face=(0, 1, 0))
    zb_ = cap_z(0.0, R_in, zt, rise_in)
    b.cyl(MAROON, (0, 0), 0.95, zb_ - 0.42, zb_ + 0.02, 8)

    # ---- lift core in dark stone, steel doors on every floor
    b.box(GRAND, (-1.5, HB - 0.2, ZA), (1.5, 12.6, ZR - 0.3), collide=True, name='lift_core')
    for zf in (Z1, Z2):
        b.box(STEEL, (-0.6, HB - 0.23, zf), (0.6, HB - 0.2, zf + 2.15), skip='Y')
        b.box(BLACK, (-0.012, HB - 0.235, zf), (0.012, HB - 0.2, zf + 2.15), skip='Y')
    b.door('lift', (-0.6, HB - 0.24), ZA, 1.2, 2.15, 0, STEEL, thick=0.04, locked='Lift band hai. Seedhiyan lo, sehat ke liye achha hai.', label='Call the lift', auto=False)
    # ---- glass walls either side of the lift (each with a doorway through to the back landing)
    for zf, ztop in ((ZA, ZA + 3.5), (Z1, Z1 + 3.5), (Z2, Z2 + 3.5)):
        for s in (-1, 1):
            if zf == ZA:
                a, c = ((1.5, HB), (2.3, HB)) if s > 0 else ((-2.3, HB), (-1.5, HB))
                glass_grid(a, c, zf, ztop, 1, 4, name='lift_glass')
                a, c = ((4.0, HB), (4.9, HB)) if s > 0 else ((-4.9, HB), (-4.0, HB))
                glass_grid(a, c, zf, ztop, 1, 4, name='lift_glass')
                a, c = ((2.3, HB), (4.0, HB)) if s > 0 else ((-4.0, HB), (-2.3, HB))
                glass_grid(a, c, zf + 2.6, ztop, 2, 1, name='lift_glass')
            else:
                a, c = ((1.5, HB), (4.9, HB)) if s > 0 else ((-4.9, HB), (-1.5, HB))
                glass_grid(a, c, zf, ztop, 4, 4, name='lift_glass')


def build_stairs(YB):
    """Dog-leg stairs in both halls, from the atrium to the first and second galleries, and the cafeteria stair."""
    t = 0.3
    y_in = HB + t / 2            # inner face of the central block's back wall
    y_back = YB - t / 2
    XI, XOo = 5.0, 11.5
    Y0s, RUN, NST = 11.7, 0.30, 12
    Y1s = Y0s + RUN * NST        # 15.3
    for s in (-1, 1):
        # partition between a stair hall and the central well
        b.wall(ICREAM, (s * 4.9, y_in), (s * 4.9, y_back), ZL, ZR - 0.3, t=0.2, name='rear_partition')
        # floor of the hall at atrium level
        xa, xc = (XI, XOo) if s > 0 else (-XOo, -XI)
        b.box(GRAN, (xa, y_in - t, ZA - 0.3), (xc, y_back, ZA), skip='z')
        b.collider_box(((xa + xc) / 2, (y_in + y_back) / 2, ZA - 0.5), ((xc - xa) / 2, (y_back - y_in) / 2 + 0.3, 0.5), name='hall_floor')
        for li, L in enumerate((ZA, Z1)):
            xA, xB = s * 9.85, s * 6.55          # centre lines of the up flight and the return flight
            b.stairs(GFLOOR, (xA, Y0s, L), 90, 3.1, 2.0, NST, run=RUN, name='stair_a')
            # half landing against the back wall
            b.box(GFLOOR, (xa, Y1s, L + 1.75), (xc, y_back, L + 2.0), top=GFLOOR)
            b.collider_box(((xa + xc) / 2, (Y1s + y_back) / 2, L + 1.87), ((xc - xa) / 2, (y_back - Y1s) / 2, 0.13), name='half_landing')
            b.box(ICREAM, (min(s * XI, s * 8.2), Y1s, L), (max(s * XI, s * 8.2), Y1s + 0.15, L + 1.75), collide=True, name='under_landing')
            b.stairs(GFLOOR, (xB, Y1s, L + 2.0), -90, 3.1, 2.0, NST, run=RUN, name='stair_b')
            # landing at the next floor, joining the gallery through the opening in the back wall
            b.box(GRAN, (xa, y_in - t, L + 4.0 - 0.3), (xc, Y0s, L + 4.0), top=GRAN)
            b.collider_box(((xa + xc) / 2, (y_in - t + Y0s) / 2, L + 4.0 - 0.15), ((xc - xa) / 2, (Y0s - y_in + t) / 2, 0.15), name='floor_landing')
            # handrails between the flights (one for each flight, a hand apart)
            xr = s * 8.2
            b.rail(STEEL, [(xr + s * 0.1, Y0s, L), (xr + s * 0.1, Y1s, L + 2.0)], 1.0, post_every=1.2, name='stair_rail')
            b.rail(STEEL, [(xr - s * 0.1, Y1s, L + 2.0), (xr - s * 0.1, Y0s, L + 4.0)], 1.0, post_every=1.2, name='stair_rail')
        # guard at the top floor over the open flight below
        b.rail(STEEL, [(s * 8.1, Y0s, Z2), (s * XOo, Y0s, Z2)], 1.05, post_every=1.1, bars=3, name='top_guard')
        b.rail(STEEL, [(s * 8.1, Y0s, Z2), (s * 8.1, Y0s + 0.01, Z2)], 1.05, bars=0, collide=False)

    # ---- the well behind the lift: landing, side walks to the foyer, stair down to the cafeteria
    SW = 1.6
    YS0, YS1 = 13.9, 20.5
    for s in (-1, 1):
        xa, xc = (1.5, 4.8) if s > 0 else (-4.8, -1.5)
        b.box(GRAN, (xa, y_in - t, ZA - 0.3), (xc, 12.6, ZA))
        xa, xc = (SW, 4.8) if s > 0 else (-4.8, -SW)
        b.box(GRAN, (xa, YS0, ZA - 0.3), (xc, y_back + t, ZA))
        b.collider_box(((xa + xc) / 2, (y_in + y_back) / 2, ZA - 0.15), ((xc - xa) / 2, (y_back - y_in) / 2 + 0.3, 0.15), name='well_walk')
        # solid under the side walks, so the stair runs in a slot
        b.box(ICREAM, (min(s * SW, s * (SW + 0.2)), YS0, ZL), (max(s * SW, s * (SW + 0.2)), y_back, ZA - 0.3), collide=True, name='slot_wall')
        # glass balustrade along the stair void at atrium level
        a, c = ((s * SW, YS0), (s * SW, y_back))
        glass_grid(a, c, ZA, ZA + 1.1, 6, 1, t=0.06, name='well_glass')
    b.box(GRAN, (-4.8, 12.6, ZA - 0.3), (4.8, YS0, ZA))
    b.collider_box((0, (12.6 + YS0) / 2, ZA - 0.15), (4.8, (YS0 - 12.6) / 2, 0.15), name='well_landing')
    nst = 28
    b.stairs(GFLOOR, (0, YS1, ZL), -90, 2 * SW, ZA - ZL, nst, run=(YS1 - YS0) / nst, name='ic_stair')
    for s in (-1, 1):
        b.rail(STEEL, [(s * (SW - 0.12), YS1, ZL), (s * (SW - 0.12), YS0, ZA)], 0.95, post_every=1.0, collide=False)
    # bottom landing and the wall with the cafeteria doors
    b.box(GFLOOR, (-SW, YS1, ZL - 0.3), (SW, y_back + t, ZL), skip='z')
    b.collider_box((0, (YS1 + y_back + t) / 2, ZL - 0.25), (SW + 0.2, (y_back + t - YS1) / 2 + 0.2, 0.25), name='ic_landing')
    # wall across the well at the foyer line: doors below, glazing above
    yw = YB
    b.box(ICREAM, (-SW - 0.2, yw - t / 2, ZL + 2.45), (SW + 0.2, yw + t / 2, ZA), collide=True, name='ic_door_head')
    for s in (-1, 1):
        b.box(ICREAM, (min(s * 1.05, s * 4.8), yw - t / 2, ZL), (max(s * 1.05, s * 4.8), yw + t / 2, ZL + 2.45), collide=True, name='ic_door_jamb')
        b.box(ICREAM, (min(s * (SW + 0.2), s * 4.8), yw - t / 2, ZL + 2.45), (max(s * (SW + 0.2), s * 4.8), yw + t / 2, ZA - 0.3), collide=True, name='ic_door_jamb')
    b.door('ic_l', (-1.04, yw), ZL, 1.03, 2.4, 0, WHITE, glass=GLASS, open=95)
    b.door('ic_r', (1.04, yw), ZL, 1.03, 2.4, 180, WHITE, glass=GLASS, open=95)
    # at atrium level: glazed screen over the stair, open doorways from the side walks into the foyer
    glass_grid((-SW, yw), (SW, yw), ZA, ZA + 3.6, 4, 3, name='foyer_screen')
    for s in (-1, 1):
        xa, xc = (SW, 4.8) if s > 0 else (-4.8, -SW)
        b.box(ICREAM, (xa, yw - t / 2, ZA + 2.6), (xc, yw + t / 2, ZA + 3.6), collide=True, name='foyer_door_head')
        b.box(ICREAM, (min(s * 4.3, s * 4.8), yw - t / 2, ZA), (max(s * 4.3, s * 4.8), yw + t / 2, ZA + 2.6), collide=True, name='foyer_door_jamb')
    # ceiling lights of the well and the halls
    for (x, y) in ((0, 17.5), (-8.2, 13.5), (8.2, 13.5), (-8.2, 18.5), (8.2, 18.5)):
        b.box(TUBE, (x - 0.6, y - 0.07, ZR - 0.36), (x + 0.6, y + 0.07, ZR - 0.31), skip='Z')
    b.quad(IWHITE, (-11.5, y_in, ZR - 0.3), (11.5, y_in, ZR - 0.3), (11.5, y_back, ZR - 0.3), (-11.5, y_back, ZR - 0.3), face=(0, 0, -1))


def chair(x, y, z, look):
    with b.at((x, y, z), look):
        b.box(BLACK, (-0.21, -0.21, 0.42), (0.21, 0.21, 0.46))
        b.box(BLACK, (-0.25, -0.2, 0.46), (-0.21, 0.2, 0.88))
        for (lx, ly) in ((-0.19, -0.19), (0.19, -0.19), (-0.19, 0.19), (0.19, 0.19)):
            b.box(BLACK, (lx - 0.015, ly - 0.015, 0.0), (lx + 0.015, ly + 0.015, 0.42), skip='zZ')
        b.collider_box((0, 0, 0.24), (0.22, 0.22, 0.24), name='chair')


SEATS = []


def table(x, y, z, kind, rot=0.0, chairs=4):
    if kind == 'round':
        b.cyl(YEL, (x, y), 0.5, z + 0.72, z + 0.76, 16)
        b.cyl(BLACK, (x, y), 0.04, z, z + 0.72, 6, cap=False)
        b.cyl(BLACK, (x, y), 0.26, z, z + 0.03, 8)
        b.collider_cyl((x, y, z + 0.38), 0.46, 0.38, name='table')
        d = 0.78
    else:
        with b.at((x, y, z), rot):
            b.box(ORG, (-0.45, -0.45, 0.72), (0.45, 0.45, 0.76))
            for (lx, ly) in ((-0.38, -0.38), (0.38, -0.38), (-0.38, 0.38), (0.38, 0.38)):
                b.box(BLACK, (lx - 0.02, ly - 0.02, 0.0), (lx + 0.02, ly + 0.02, 0.72), skip='zZ')
            b.collider_box((0, 0, 0.38), (0.43, 0.43, 0.38), name='table')
        d = 0.74
    for k in range(chairs):
        a = rot + 90 * k
        cx_, cy_ = x + d * cos(radians(a)), y + d * sin(radians(a))
        chair(cx_, cy_, z, a)
        SEATS.append((cx_, cy_, z, a + 180))


def build_cafeteria(YB):
    """The Institute Cafeteria: lower level, under the foyer and the front of the auditorium."""
    t = 0.3
    x0, x1, y0, y1 = -14.0, 14.0, YB + t / 2, 39.85
    H = ZA - 0.3 - ZL      # clear height under the foyer slab
    b.box(GFLOOR, (x0, y0, ZL - 0.3), (x1, y1, ZL), skip='zxXyY')
    b.collider_box((0, (y0 + y1) / 2, ZL - 0.4), (14.2, (y1 - y0) / 2 + 0.3, 0.4), name='ic_floor')
    # walls: lavender linings, back wall, the two short sides under the auditorium
    e = 0.012
    for s in (-1, 1):
        xs_ = s * (x1 - e)
        b.quad(LAV, (xs_, y0, ZL), (xs_, 24.0, ZL), (xs_, 24.0, ZL + H), (xs_, y0, ZL + H), face=(-s, 0, 0))
        b.quad(LAV, (xs_, 25.3, ZL), (xs_, y1, ZL), (xs_, y1, ZL + H), (xs_, 25.3, ZL + H), face=(-s, 0, 0))
        b.quad(LAV, (xs_, 24.0, ZL + 2.25), (xs_, 25.3, ZL + 2.25), (xs_, 25.3, ZL + H), (xs_, 24.0, ZL + H), face=(-s, 0, 0))
        b.box(LAV, (min(s * 14.0, s * 14.3), 34.8, ZL), (max(s * 14.0, s * 14.3), y1 + 0.3, ZA - 0.3), collide=True, name='ic_side_back')
        # front wall lining either side of the stair doors
        xa, xc = (1.8, x1) if s > 0 else (x0, -1.8)
        b.quad(LAV, (xa, y0 + e, ZL), (xc, y0 + e, ZL), (xc, y0 + e, ZL + H), (xa, y0 + e, ZL + H), face=(0, 1, 0))
        # windows (bright slots) on the side walls
        for y in (27.6, 30.8):
            b.box(PANE, (min(xs_, xs_ - s * 0.02), y - 0.75, ZL + 1.5), (max(xs_, xs_ - s * 0.02), y + 0.75, ZL + 3.0))
    b.quad(LAV, (-1.8, y0 + e, ZL + 2.45), (1.8, y0 + e, ZL + 2.45), (1.8, y0 + e, ZL + H), (-1.8, y0 + e, ZL + H), face=(0, 1, 0))
    b.box(LAV, (x0 - 0.3, y1, ZL), (x1 + 0.3, y1 + 0.3, ZA - 0.3), collide=True, name='ic_back')
    # front wall of this block below the foyer (structure, between the stair halls' back wall and the sides)
    # ---- ceiling: white beams with sloped soffits between them
    beams = [y0 + (y1 - y0) * k / 4 for k in range(5)]
    for k, yb in enumerate(beams):
        ya, yc = max(y0, yb - 0.18), min(y1, yb + 0.18)
        b.box(IWHITE, (x0, ya, ZL + H - 0.75), (x1, yc, ZL + H), skip='Z')
    for k in range(4):
        ya, yc = beams[k] + 0.18, beams[k + 1] - 0.18
        ym = (ya + yc) / 2
        zlow, zhigh = ZL + H - 0.62, ZL + H - 0.04
        b.quad(IWHITE, (x0, ya, zlow), (x1, ya, zlow), (x1, ym, zhigh), (x0, ym, zhigh), face=(0, 1, -1))
        b.quad(IWHITE, (x0, ym, zhigh), (x1, ym, zhigh), (x1, yc, zlow), (x0, yc, zlow), face=(0, -1, -1))
        for x in (-9.3, 0.0, 9.3):
            b.box(TUBE, (x - 0.7, ym - 0.05, zhigh - 0.1), (x + 0.7, ym + 0.05, zhigh - 0.05))
    for x in (-4.7, 4.7):   # cross beams and pillars
        b.box(IWHITE, (x - 0.18, y0, ZL + H - 0.62), (x + 0.18, y1, ZL + H - 0.3), skip='Z')
    pillars = [(-4.7, beams[1]), (4.7, beams[1]), (-4.7, beams[2]), (4.7, beams[2]), (-4.7, beams[3])]
    for i, (px, py) in enumerate(pillars):
        m = RED if i in (0, 3) else IWHITE
        b.column(m, px, py, ZL, ZL + H - 0.62, 0.5, name='ic_pillar')
    # ---- long counter along the back wall on the right: red front, white top, dark slatted bulkhead over it
    cx0, cx1, cyf = 1.2, 13.4, 35.4
    b.box(RED, (cx0, cyf, ZL), (cx1, cyf + 0.75, ZL + 0.98), collide=True, top=IWHITE, name='counter')
    b.box(BLACK, (cx0 - 0.02, cyf - 0.02, ZL), (cx1, cyf, ZL + 0.12), skip='Y')
    b.box(RED, (cx0, cyf + 0.75, ZL), (cx0 + 0.7, y1, ZL + 0.98), collide=True, top=IWHITE, name='counter')
    b.box(BLACK, (cx0 - 0.1, cyf - 0.15, ZL + 2.5), (cx1, cyf + 0.35, ZL + 3.35))
    for k in range(40):
        x = cx0 + (cx1 - cx0) * (k + 0.5) / 40
        b.box(GFLOOR, (x - 0.035, cyf - 0.17, ZL + 2.52), (x + 0.035, cyf - 0.15, ZL + 3.33), skip='Y')
    b.box(TUBE, (cx0, cyf - 0.1, ZL + 2.46), (cx1, cyf - 0.04, ZL + 2.5))
    # back counter kit: shelves, a fridge, steel table
    b.box(STEEL, (3.0, y1 - 0.7, ZL), (8.5, y1 - 0.05, ZL + 0.9), top=STEEL)
    b.box(STEEL, (9.2, y1 - 0.75, ZL), (10.2, y1 - 0.05, ZL + 1.95))
    b.box(SCREEN, (9.26, y1 - 0.76, ZL + 0.5), (10.14, y1 - 0.75, ZL + 1.85), skip='Y')
    b.box(STEEL, (10.5, y1 - 0.75, ZL), (11.5, y1 - 0.05, ZL + 1.95))
    b.box(SCREEN, (10.56, y1 - 0.76, ZL + 0.5), (11.44, y1 - 0.75, ZL + 1.85), skip='Y')
    b.box(STEEL, (3.2, cyf + 0.1, ZL + 0.98), (3.7, cyf + 0.6, ZL + 1.3))           # tea urn
    b.box(STEEL, (6.0, cyf + 0.12, ZL + 0.98), (7.4, cyf + 0.62, ZL + 1.06))        # tray rail
    # ---- bakery counter on the left: glass case, white top, black front
    bx0, bx1, byf = -13.2, -5.4, 36.2
    b.box(BLACK, (bx0, byf, ZL), (bx1, byf + 0.75, ZL + 0.92), collide=True, top=IWHITE, name='bakery')
    b.box(WHITE, (bx0 + 0.3, byf + 0.05, ZL + 0.92), (bx0 + 4.6, byf + 0.65, ZL + 0.96))
    b.box(GLASS, (bx0 + 0.3, byf + 0.05, ZL + 0.96), (bx0 + 4.6, byf + 0.65, ZL + 1.5), skip='z')
    for (kx, km) in ((0.6, ORG), (1.3, YEL), (2.0, WOOD), (2.7, ORG), (3.4, WOOD), (4.0, YEL)):
        b.box(km, (bx0 + kx, byf + 0.2, ZL + 0.96), (bx0 + kx + 0.4, byf + 0.5, ZL + 1.08))
    b.box(WHITE, (bx0 + 0.3, byf + 0.05, ZL + 1.22), (bx0 + 4.6, byf + 0.65, ZL + 1.24))
    b.box(IWHITE, (bx0, byf - 0.1, ZL + 2.5), (bx1, byf + 0.3, ZL + 3.3))
    b.box(TUBE, (bx0, byf - 0.06, ZL + 2.46), (bx1, byf, ZL + 2.5))
    b.box(STEEL, (bx0 + 0.2, y1 - 0.7, ZL), (bx1 - 0.6, y1 - 0.05, ZL + 0.9))
    b.box(STEEL, (bx1 - 0.5, y1 - 0.75, ZL), (bx1 + 0.4, y1 - 0.05, ZL + 1.95))
    # ---- coffee kiosk near the right wall: black frame, glass case, pendant lamp
    kx0, kx1, ky0, ky1 = 9.6, 13.2, 27.2, 30.4
    b.box(BLACK, (kx0, ky0, ZL), (kx0 + 0.6, ky1, ZL + 1.0), collide=True, top=IWHITE, name='kiosk')
    b.box(BLACK, (kx0, ky0, ZL), (kx1, ky0 + 0.6, ZL + 1.0), collide=True, top=IWHITE, name='kiosk')
    b.box(BLACK, (kx0, ky1 - 0.6, ZL), (kx1, ky1, ZL + 1.0), collide=True, top=IWHITE, name='kiosk')
    for (px, py) in ((kx0, ky0), (kx0, ky1 - 0.08), (kx1 - 0.08, ky0), (kx1 - 0.08, ky1 - 0.08)):
        b.box(BLACK, (px, py, ZL + 1.0), (px + 0.08, py + 0.08, ZL + 2.55))
    b.box(BLACK, (kx0 - 0.05, ky0 - 0.05, ZL + 2.55), (kx1, ky1 + 0.05, ZL + 3.15))
    b.box(GLASS, (kx0 + 0.05, ky0 + 0.8, ZL + 1.0), (kx0 + 0.55, ky1 - 0.8, ZL + 1.45), skip='z')
    for k in range(5):   # five menu cards on the glass case
        y = ky0 + 0.9 + k * 0.3
        b.box(BLACK, (kx0 - 0.012, y, ZL + 1.06), (kx0 + 0.05, y + 0.22, ZL + 1.38), skip='X')
    b.cyl(BLACK, (kx0 + 0.3, (ky0 + ky1) / 2), 0.01, ZL + 2.1, ZL + 2.55, 4, cap=False)
    b.cyl(ORG, (kx0 + 0.3, (ky0 + ky1) / 2), 0.22, ZL + 1.92, ZL + 2.12, 10, r_top=0.06)
    b.box(STEEL, (kx1 - 0.7, ky0 + 0.9, ZL), (kx1 - 0.1, ky1 - 0.9, ZL + 0.9))
    b.box(STEEL, (kx1 - 0.62, ky0 + 1.2, ZL + 0.9), (kx1 - 0.2, ky0 + 1.7, ZL + 1.35))      # coffee machine
    # ---- tables: yellow rounds near the stairs and on the left, orange squares in the middle
    # nothing at (-11.6, 23.6): that is the way in from the A side's passage (ic_exit_l)
    for (x, y) in ((-8.4, 23.6), (-5.2, 23.6), (-11.6, 27.0), (-8.4, 27.0), (5.0, 23.6), (8.0, 23.6)):
        table(x, y, ZL, 'round')
    for (x, y, r) in ((-11.6, 30.4, 0), (-8.4, 30.4, 0), (-11.6, 33.4, 0), (-8.4, 33.4, 0), (-1.6, 28.4, 0), (1.6, 28.4, 0), (-1.6, 32.0, 0), (1.6, 32.0, 0), (6.4, 32.0, 0)):
        table(x, y, ZL, 'square', r)
    # ---- notice board at the foot of the stairs, bins, a water cooler
    b.box(BOARD, (-1.45, YB - 1.35, ZL + 1.1), (-1.4, YB - 0.25, ZL + 2.0))
    for (py, pz, ph, pm) in ((0.0, 0.1, 0.3, IWHITE), (0.36, 0.08, 0.38, YEL), (0.36, 0.52, 0.3, IWHITE), (0.74, 0.12, 0.42, ORG)):
        b.box(pm, (-1.4, YB - 1.3 + py, ZL + 1.1 + pz), (-1.392, YB - 1.3 + py + 0.3, ZL + 1.1 + pz + ph), skip='x')
    b.cyl(SCREEN, (-13.2, 22.3), 0.3, ZL, ZL + 0.75, 10)                                # blue drum bin
    b.box(STEEL, (12.9, 21.6, ZL), (13.6, 22.3, ZL + 1.3), collide=True, name='cooler')
    for (x, y) in ((-9.3, 25.3), (0.0, 30.2), (9.3, 25.3)):
        b.fan('ic_%d_%d' % (int(x + 20), int(y)), (x, y, ZL + H - 0.3), IWHITE, IWHITE, radius=0.7, drop=0.55, speed=7.0)
    return (x0, x1, y0, y1, H)


def build_foyer(YB, YE):
    """Auditorium foyer over the cafeteria: chequered stone, cream walls, framed pictures, shut hall doors."""
    t = 0.3
    x0, x1, y0, y1 = -14.0, 14.0, YB + t / 2, YE - 0.18
    b.box(CHECK, (x0, y0, ZA - 0.3), (x1, y1, ZA), skip='zxXyY')
    b.collider_box((0, (y0 + y1) / 2, ZA - 0.15), (14.2, (y1 - y0) / 2 + 0.2, 0.15), name='foyer_floor')
    e = 0.012
    H = 3.7
    for s in (-1, 1):
        xs_ = s * (x1 - e)
        b.quad(ICREAM, (xs_, y0, ZA), (xs_, y1, ZA), (xs_, y1, ZA + H), (xs_, y0, ZA + H), face=(-s, 0, 0))
        for y in (24.6, 28.0, 31.4):
            b.box(PANE, (min(xs_, xs_ - s * 0.02), y - 0.75, ZA + 1.0), (max(xs_, xs_ - s * 0.02), y + 0.75, ZA + 2.8))
            b.box(WHITE, (min(xs_, xs_ - s * 0.03), y - 0.03, ZA + 1.0), (max(xs_, xs_ - s * 0.03), y + 0.03, ZA + 2.8))
        xa, xc = (4.8, x1) if s > 0 else (x0, -4.8)
        b.quad(ICREAM, (xa, y0 + e, ZA), (xc, y0 + e, ZA), (xc, y0 + e, ZA + H), (xa, y0 + e, ZA + H), face=(0, 1, 0))
        # grey skirting
        b.box(GFLOOR, (min(xs_, xs_ - s * 0.02), y0, ZA), (max(xs_, xs_ - s * 0.02), y1, ZA + 0.14))
    b.quad(ICREAM, (x0, y1 - e, ZA), (x1, y1 - e, ZA), (x1, y1 - e, ZA + H), (x0, y1 - e, ZA + H), face=(0, -1, 0))
    b.quad(IWHITE, (x0, y0, ZA + H), (x1, y0, ZA + H), (x1, y1, ZA + H), (x0, y1, ZA + H), face=(0, 0, -1))
    b.collider_box((0, (y0 + y1) / 2, ZA + H + 0.1), (14.2, (y1 - y0) / 2, 0.1), name='foyer_ceiling')
    b.box(GFLOOR, (x0, y1 - 0.03, ZA), (x1, y1, ZA + 0.14))
    for x in (-9.5, -4.0, 4.0, 9.5):
        for y in (25.0, 31.0):
            b.box(TUBE, (x - 0.6, y - 0.06, ZA + H - 0.05), (x + 0.6, y + 0.06, ZA + H - 0.005), skip='Z')
    # framed pictures on the hall wall (plain colour fields, no photographs)
    tones = (SCREEN, PLANT, ORG, YEL, GRAND, STEEL)
    k = 0
    for xc_ in (-11.2, -1.6, 1.6, 11.2):
        for (dx, dz) in ((-0.55, 1.2), (0.05, 1.2), (-0.55, 1.75), (0.05, 1.75), (-0.55, 2.3), (0.05, 2.3)):
            b.box(WOOD, (xc_ + dx, y1 - 0.03, ZA + dz), (xc_ + dx + 0.5, y1 - e, ZA + dz + 0.42))
            b.box(tones[k % len(tones)], (xc_ + dx + 0.05, y1 - 0.036, ZA + dz + 0.05), (xc_ + dx + 0.45, y1 - 0.03, ZA + dz + 0.37), skip='Y')
            k += 1
    # the hall doors: varnished double doors, locked
    for s in (-1, 1):
        xc_ = s * 6.5
        b.box(IWHITE, (xc_ - 1.12, y1 - 0.05, ZA), (xc_ - 1.02, y1, ZA + 2.42))
        b.box(IWHITE, (xc_ + 1.02, y1 - 0.05, ZA), (xc_ + 1.12, y1, ZA + 2.42))
        b.box(IWHITE, (xc_ - 1.12, y1 - 0.05, ZA + 2.32), (xc_ + 1.12, y1, ZA + 2.42))
        with b.obj('DOOR_audi_%s' % ('r' if s > 0 else 'l'), (xc_ - 1.0, y1 - 0.06, ZA), 0,
                   locked='Audi band hai. Fest ke time aana.', label='Auditorium', auto=False):
            b.box(WOOD, (0, -0.025, 0), (0.99, 0.025, 2.3))
            b.box(WOOD, (1.01, -0.025, 0), (2.0, 0.025, 2.3))
            for (hx0, hx1) in ((0.84, 0.92), (1.08, 1.16)):     # pull handles, in the same timber
                b.box(WOOD, (hx0, -0.07, 0.9), (hx1, -0.025, 1.4), skip='Y')
    plant(-13.2, 22.2, ZA)
    plant(13.2, 22.2, ZA)
    plant(0.0, YB + 0.75, ZA, 1.1)


def info_card(name, loc, rot, title, text, lines=(), **kw):
    """A readable notice: the plugin shows `title` and the ' | ' separated lines of `text` as a card."""
    b.marker('info', name, loc, rot, title=title, text=' | '.join([text, *lines]), **kw)


with b.obj('INT_main'):
    build_atrium()
    build_stairs(YB)
    IC = build_cafeteria(YB)
    build_foyer(YB, YE_F)

    # ---------------------------------------------------------------------------------- markers (inside)
    # zones
    b.zone('atrium', (-HX, PY - 3.6, ZA - 0.2), (HX, HB, ZR + 5.5), cam=4.2, label='B-Dome', place='b_dome')
    b.zone('gallery', (-HX, PY, Z1 - 0.25), (HX, HB, ZR - 0.3), cam=3.2, label='B-Dome gallery', place='b_dome')
    b.zone('stairs', (-11.6, HB, ZL - 0.2), (11.6, YB, ZR), cam=2.8, place='b_dome')
    b.zone('ic', (-14.2, YB, ZL - 0.2), (14.2, 40.1, ZA - 0.35), cam=3.4, label='Institute Cafeteria (IC)', place='ic')
    b.zone('audi_foyer', (-14.2, YB, ZA - 0.1), (14.2, YE_F, ZA + 3.8), cam=3.0, label='Auditorium foyer', place='auditorium')
    # lights
    b.light('dome', (0, 0, Z2 + 1.5), color='#FFF1D8', power=34, range=30, always=True)
    b.light('hall_front', (0, -8.5, ZA + 3.1), power=14, range=14, always=True)
    b.light('hall_left', (-11.0, 0, ZA + 3.1), power=12, range=13, always=True)
    b.light('hall_right', (11.0, 0, ZA + 3.1), power=12, range=13, always=True)
    b.light('gallery_back', (0, 8.6, Z1 + 3.1), power=12, range=14, always=True)
    b.light('stair_l', (-8.2, 15.5, Z1 + 2.5), power=12, range=13, always=True)
    b.light('stair_r', (8.2, 15.5, Z1 + 2.5), power=12, range=13, always=True)
    b.light('well', (0, 17.4, ZA + 2.4), power=12, range=12, always=True)
    b.light('ic_front', (-6.0, 26.0, ZL + 3.4), color='#F4F6FF', power=18, range=16, always=True)
    b.light('ic_mid', (4.0, 30.0, ZL + 3.4), color='#F4F6FF', power=18, range=16, always=True)
    b.light('ic_counter', (7.0, 36.5, ZL + 2.6), color='#FFE9C8', power=14, range=11, always=True)
    b.light('ic_bakery', (-9.0, 36.8, ZL + 2.6), color='#FFE9C8', power=12, range=10, always=True)
    b.light('foyer_l', (-7.0, 28.0, ZA + 3.3), color='#F4F6FF', power=14, range=14, always=True)
    b.light('foyer_r', (7.0, 28.0, ZA + 3.3), color='#F4F6FF', power=14, range=14, always=True)

    # the blue lettering on the first-floor gallery front, opposite the door (no crest)
    words = (('BITS', 1.35), ('PILANI', 2.0), ('K K', 1.05), ('BIRLA', 1.7), ('GOA', 1.1), ('CAMPUS', 2.05))
    gapw = 0.32
    total = sum(w for _, w in words) + gapw * (len(words) - 1)
    rl = RV - 0.09
    acc = -total / 2
    for i, (txt, w) in enumerate(words):
        mid = acc + w / 2
        a = 90.0 - degrees(mid / rl)      # reads left to right for someone who has just come in
        b.sign('gallery_%d' % i, (rl * cos(radians(a)), rl * sin(radians(a)), Z1 - 0.42), a + 180, txt, w, 0.5, bg='none', fg='#1B3E9C', weight=800)
        acc += w + gapw
    b.sign('b_wing', (0, HB - 0.26, ZA + 2.55), -90, 'B-WING', 1.3, 0.34, bg='#1F7A4D', fg='#ffffff', border='#ffffff')
    b.sign('dir_left', (-5.55, HB - 0.19, ZA + 1.95), -90, '\u2190 LT-3  LT-4|\u2190 A WING|\u2191 AUDITORIUM|\u2193 IC  CAFETERIA', 1.15, 1.25, bg='#1F7A4D', fg='#ffffff', border='#ffffff')
    b.sign('dir_right', (5.55, HB - 0.19, ZA + 1.95), -90, 'LT-1  LT-2 \u2192|C WING \u2192|LIBRARY \u2192|\u2193 IC  CAFETERIA', 1.15, 1.25, bg='#1F7A4D', fg='#ffffff', border='#ffffff')
    b.sign('notice_head_l', (-9.6, PY + 0.24, ZA + 2.66), 90, 'NOTICE BOARD', 1.6, 0.24, bg='#2C5A3C', fg='#F2EFE2')
    b.sign('notice_head_r', (9.6, PY + 0.24, ZA + 2.66), 90, 'CLUBS & DEPARTMENTS', 2.2, 0.24, bg='#2C5A3C', fg='#F2EFE2')
    b.sign('plate_office', (-HX + 0.34, -7.4, Z1 + 2.42), 0, 'OFFICE', 0.6, 0.16, bg='#1F7A4D', fg='#ffffff')
    b.sign('plate_conf', (HX - 0.34, -7.4, Z1 + 2.42), 180, 'CONFERENCE ROOM', 0.9, 0.16, bg='#1F7A4D', fg='#ffffff')
    b.sign('cafeteria', (0, YB - 0.17, ZL + 2.72), -90, 'CAFETERIA', 0.9, 0.2, bg='#20242A', fg='#ffffff')
    b.sign('audi_l', (-6.5, YE_F - 0.25, ZA + 2.72), -90, 'AUDITORIUM', 1.5, 0.24, bg='#5F3A33', fg='#F2EFE2')
    b.sign('audi_r', (6.5, YE_F - 0.25, ZA + 2.72), -90, 'AUDITORIUM', 1.5, 0.24, bg='#5F3A33', fg='#F2EFE2')
    # cafeteria lettering (plain text only)
    b.sign('ic_indian', (4.2, 35.2, ZL + 2.93), -90, 'INDIAN', 1.2, 0.3, bg='#1E4FA3', fg='#ffffff')
    b.sign('ic_south', (9.6, 35.2, ZL + 2.93), -90, 'SOUTH INDIAN', 1.9, 0.3, bg='#1E4FA3', fg='#ffffff')
    b.sign('ic_self_1', (-4.7, YB + 0.15 + (39.85 - YB - 0.15) * 1 / 4 - 0.262, ZL + 2.25), -90, 'SELF|SERVICE', 0.46, 0.34, bg='#D5202A', fg='#ffffff')
    b.sign('ic_self_2', (4.7 - 0.262, YB + 0.15 + (39.85 - YB - 0.15) * 2 / 4, ZL + 2.25), 180, 'SELF|SERVICE', 0.46, 0.34, bg='#D5202A', fg='#ffffff')
    b.sign('ic_bakery', (-9.3, 36.08, ZL + 3.0), -90, 'SHETTY SONS', 4.2, 0.5, bg='#F4F1E9', fg='#E8762B', weight=800)
    b.sign('ic_bakery_sub', (-9.3, 36.08, ZL + 2.62), -90, 'BAKERY  \u00b7  SNACKS  \u00b7  JUICE', 3.0, 0.16, bg='#F4F1E9', fg='#5F3A33')
    b.sign('ic_coffee', (9.53, 28.8, ZL + 2.85), 180, 'NESCAFE', 2.4, 0.44, bg='#1E1E20', fg='#ffffff', lit=0.9, weight=800)

    # readable notices and menus
    info_card('notice_main', (-9.6, PY + 0.75, ZA + 1.6), facing(90), title='Notice Board',
             text='Compre schedule aa gaya hai. LT-1 aur LT-2 ki seating list AUGSD ke bahar lagi hai.',
             lines=['QUIZ: MATH F211 Quiz 2, Thursday 5:30 pm, LT-2. Open book nahi hai.',
                    'QUIZ: CS F213 surprise quiz "kabhi bhi" (prof ke shabd).',
                    'LOST: ID card, AH-2 mess ke paas gira. Mile toh AH-2 warden office mein jama karein.',
                    'FOUND: Ek neeli chhatri, LT-3 ki last row. B-Dome guard se le lein.',
                    'Library: exam week mein raat 2 baje tak khuli.'])
    info_card('notice_clubs', (9.6, PY + 0.75, ZA + 1.6), facing(90), title='Clubs & Departments',
             text='Recruitments chal rahe hain. Fachchas welcome, ghot log bhi.',
             lines=['Dramatics club auditions: Friday 9 pm, B-Dome steps.',
                    'Photography club walk: Sunday 6 am, flag lawns se shuru.',
                    'Quiz club: har Wednesday 9:30 pm, LT-3.',
                    'Coding club recruitment test: Saturday 3 pm, CC lab.',
                    'Inter-hostel football trials: Monday 5 pm, football ground.'])
    info_card('notice_ic', (-0.9, YB - 0.8, ZL + 1.5), facing(0), title='IC notice',
             text='Kripya apni plate counter par wapas rakhein. Udhaar band hai.',
             lines=['Maggi sirf shaam 4 baje ke baad.', 'Night canteen: mess mein, IC raat ko band.'])
    info_card('menu_ic', (6.0, 34.6, ZL + 1.2), facing(-90), title='IC: aaj ka menu', kind='menu',
             text='Self service. Token counter se lo, khana window se uthao.',
             lines=['SOUTH INDIAN: Masala dosa 50, Plain dosa 40, Idli (2) 30, Medu vada (2) 35, Uttapam 45',
                    'INDIAN: Veg thali 70, Chole bhature 60, Paneer roll 55, Aloo paratha 35, Pav bhaji 55',
                    'CHINESE: Veg fried rice 60, Hakka noodles 60, Momos (6) 50',
                    'SNACKS: Maggi 30, Cheese Maggi 40, Veg puff 20, Sandwich 40, Samosa 15',
                    'DRINKS: Chai 12, Coffee 20, Cold coffee 40, Fresh lime soda 30, Fresh juice 40'])
    info_card('menu_coffee', (9.2, 28.8, ZL + 1.2), facing(180), title='Coffee kiosk', kind='menu',
             text='Class ke beech ka sahara.',
             lines=['Coffee 20', 'Cold coffee 40', 'Iced tea 30', 'Hot chocolate 35', 'Veg puff 20', 'Chocolate cake slice 35'])

    # people
    b.npc('guard', (3.6, PY + 1.6, ZA), look=-110, role='guard', pose='stand', line='ID card dikhao... arre jao jao, pehchaan liya.')
    for i, (x, y, lk) in enumerate(((-1.6, 1.2, 20), (0.2, 2.4, -120), (1.5, 0.6, 160), (-0.4, -0.4, 80))):
        b.npc('dome_group_%d' % i, (x, y, ZA), look=lk, role='student', pose='stand', group='dome',
              line=('Compre ke baad Bogmalo chalein?', 'Monginis band hone se pehle chal.', 'Attendance kisi ne lagayi meri?', 'Lite le yaar.')[i])
    b.npc('gallery_1', (-5.6, 6.0, Z1), look=-40, role='student', pose='stand', line='Upar se B-Dome alag hi lagta hai.')
    b.npc('gallery_2', (6.8, -5.4, Z1), look=140, role='student', pose='stand', line='Yahan se sab dikhta hai, prof bhi.')
    b.npc('ic_staff_1', (5.0, 36.75, ZL), look=-90, role='shopkeeper', pose='counter', line='Token lo pehle. Dosa mein paanch minute.')
    b.npc('ic_staff_2', (10.0, 36.75, ZL), look=-90, role='shopkeeper', pose='counter', line='South Indian idhar, Indian udhar.')
    b.npc('ic_staff_3', (-10.0, 37.55, ZL), look=-90, role='shopkeeper', pose='counter', line='Puff garam hai, abhi aaya.')
    b.npc('ic_coffee', (11.4, 28.8, ZL), look=180, role='shopkeeper', pose='counter', line='Ek cold coffee? Do minute.')
    for i, (cx_, cy_, cz_, lk) in enumerate(SEATS):
        b.seat('ic_%d' % i, (cx_, cy_, cz_ + 0.46), look=lk)
    for i, k in enumerate((1, 6, 10, 17, 22, 29, 34, 41, 46, 53)):
        if k < len(SEATS):
            cx_, cy_, cz_, lk = SEATS[k]
            b.npc('ic_sit_%d' % i, (cx_, cy_, cz_ + 0.46), look=lk, role='student', pose='sit',
                  line=('Maggi ke bina ghot nahi hota.', 'Ek aur chai?', 'Quiz kal hai, aaj chill.', 'Tut miss ho gaya.', 'Yeh table hamari hai roz ki.')[i % 5])
    # sounds
    b.marker('sound', 'atrium_chatter', (0, 0, ZA + 2.0), kind='chatter', radius=18.0)
    b.marker('sound', 'atrium_tv', (-13.8, -6.1, ZA + 2.6), kind='tv', radius=6.0)
    b.marker('sound', 'ic_kitchen', (7.0, 37.6, ZL + 1.2), kind='kitchen', radius=12.0)
    b.marker('sound', 'ic_chatter', (-6.0, 28.0, ZL + 1.2), kind='chatter', radius=14.0)
    b.marker('sound', 'ic_fan', (0.0, 30.2, ZL + 3.4), kind='fan', radius=9.0)
    # loose things
    b.marker('prop', 'ic_bottle_1', (-8.4, 23.6, ZL + 0.8), kind='bottle')
    b.marker('prop', 'ic_bottle_2', (1.6, 28.4, ZL + 0.8), kind='bottle')
    b.marker('prop', 'ic_chair', (3.4, 25.6, ZL + 0.1), kind='chair')
    b.marker('prop', 'ic_box', (12.6, 38.6, ZL + 0.1), kind='box')

# ------------------------------------------------------------------------------------- markers (outside)
foot_y = FOOT_Y + 1.5
b.marker('entrance', 'main', (0, foot_y, gz(0, foot_y) + 0.1), facing(90), place='b_dome')
b.marker('entrance', 'ic', (20.6, 24.65, gz(20.6, 24.65) + 0.1), facing(180), place='ic')      # outside the covered link
b.spawn('porch', (0, -24.0, ZA + 0.05), look=90)
b.zone('porch', (-5.3, FY, ZA - 0.2), (5.3, PY - 3.5, ZA + 7.6), cam=5.0, indoor=0.25)
b.light('porch_l', (-8.8, -24.5, ZA + 5.5), power=16, range=16)
b.light('porch_r', (8.8, -24.5, ZA + 5.5), power=16, range=16)
b.light('portal', (0, -18.0, ZA + 5.0), power=14, range=12)
b.light('ic_exit', (19.0, 24.65, ZL + 2.9), power=8, range=8)
# evening crowd on the steps, seats along them
k = 0
for row, (stp, xs_) in enumerate(((3, (-15.5, -14.6, -9.0, 6.5, 7.4, 13.8)), (6, (-12.0, -4.2, -3.3, 10.6, 16.5)), (9, (-17.0, -7.5, 3.0, 3.9, 12.4)))):
    for x in xs_:
        y = porch_edge_y(x, (stp - 0.45) * TREAD)
        z = ZA - stp * RISER
        b.seat('steps_%d' % k, (x, y, z), look=-90)
        if k % 2 == 0:
            b.npc('steps_%d' % k, (x, y, z), look=-90 + (k % 3 - 1) * 18, role='student', pose='sit', when='evening',
                  line=('Sunset dekh, phir mess.', 'Aaj B-Dome pe hi baithte hain.', 'Fest ka stage yahin lagta hai.', 'Yaar ghar ki yaad aa rahi hai.')[k % 4])
        k += 1
b.marker('prop', 'forecourt_cone_1', (-34.0, -60.0, gz(-34.0, -60.0) + 0.15), kind='cone')
b.marker('prop', 'forecourt_cone_2', (34.0, -60.0, gz(34.0, -60.0) + 0.15), kind='cone')
b.marker('stage', 'fest', (0, -33.0, ZA), facing(-90), w=14.0, d=6.0)

# ------------------------------------------------------------------------------------- output
b.finish()

# triangle-mesh collider for the draped forecourt (the pavers sit a hand above the terrain)
me = bpy.data.meshes.new('COL_mesh_forecourt')
me.from_pydata(fore_v, [], fore_f)
me.update()
ob = bpy.data.objects.new('COL_mesh_forecourt', me)
bpy.context.scene.collection.objects.link(ob)

# record what the model occupies, for the placement file and the plugin
site = {
    'origin_world': [round(OX, 3), round(OZ, 3)], 'angle': ANG, 'y': Y0, 'axis_offset': AX,
    'levels': {'cafeteria': ZL, 'atrium': ZA, 'gallery1': Z1, 'gallery2': Z2, 'roof': ZR},
    'entrance_main_world': [round(v, 2) for v in to_world(0, foot_y)],
}
json.dump(site, open(os.path.join(HERE, 'footprints', 'b_dome_site.json'), 'w'), indent=1)

print('[b_dome] exterior tris %d, interior tris %d' % (EXTERIOR_TRIS, b.ntri - EXTERIOR_TRIS))
b.export(os.path.join(ROOT, 'public', 'models', 'b_dome.glb'))
if '--preview' in sys.argv:
    out = os.path.join(ROOT, 'screenshots', 'wip')
    preview(os.path.join(out, 'bdome_blender_front.png'), cam=(0, -110, 26), look=(0, -8, 8))
    preview(os.path.join(out, 'bdome_blender_top.png'), cam=(0, -5, 170), look=(0, -4.9, 0), ortho=170)
    preview(os.path.join(out, 'bdome_blender_back.png'), cam=(60, 110, 50), look=(0, 30, 6))
