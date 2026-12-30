#!/usr/bin/env python3
"""Roofs and looks for the generic (map-derived) buildings.

For every building in public/data/campus.json this decides a family (walls, roof type, colours, storeys)
from the research palette (research/raw/visual_style.md) and builds the roof as triangles:

  hip    tiled hipped roof. The level lines of a hipped roof are the mitred inward offsets of the outline, so the
         roof is built as bands between successive offsets: exact planes, courtyards and odd shapes included.
         Wide blocks are capped with a flat deck (as on the real buildings).
  skirt  a sloped tile band around the edge with a flat concrete roof behind it.
  flat   concrete roof behind a parapet.

Output: public/data/roofs.bin  (float32 triangle soup, y relative to the top of the wall)
        public/data/roofs.json (per building: style, triangle ranges per surface group, water tank positions)

Run:  .venv/bin/python tools/build_roofs.py
"""
import json, math, os, random
import numpy as np
from shapely import constrained_delaunay_triangles
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely.validation import make_valid

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
campus = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))

STEP = 1.0  # metres between roof level lines
G_TILE, G_FLAT, G_SOFFIT, G_WALL = 0, 1, 2, 3

# ---------------------------------------------------------------- palette (base colours, before lighting)
C = dict(
    cream='#F1DCB2', cream_ac='#EAD3AC', cream_sac='#E9D8BE', white='#F3EEDD', guest='#F1DAB6',
    brick='#7A4A40', band='#8C6B58', maroon='#6A4A44',
    tile='#C56A4B', tile_c='#C47058', tile_d='#B95E44', tile_nab='#B36E4E', tile_old='#75625C', tile_dark='#62443E',
    tile_pink='#CC958C', rcc='#B5AFA3', rcc_dark='#9C968B',
    sheet_blue='#7E95AA', sheet_grey='#A9ABA9', sheet_rust='#8E6C58', glass='#CFE3D2',
)


def near(b, x, z, r):
    return math.hypot(b['cx'] - x, b['cz'] - z) < r


def style_for(b, rnd):
    """-> dict(wall, trim, plinth, tile, flat, levels, lh, facade, lit, roof, pitch, cap, over, skirt, tanks)"""
    kind, name, area = b['kind'], (b.get('name') or ''), b['area']
    s = dict(wall=C['cream'], trim=None, plinth=None, tile=C['tile'], flat=C['rcc'], levels=2, lh=3.25, facade='house',
             lit=0.3, roof='hip', pitch=0.5, cap=2.6, over=0.6, skirt=2.2, tanks=0, lower=None, court=0.0)
    if kind == 'hostel':
        s.update(levels=3, lh=3.2, facade='hostel', lit=0.62, trim=C['maroon'], tanks=3)
        if name.startswith('DH'):
            # OSM draws these as plain rectangles; the photos show courtyards, so one is inferred (wings about 11 m deep)
            s.update(wall=C['white'], tile=C['tile_d'], lower=C['brick'], cap=3.0, over=0.9, trim=None, court=11.0, tanks=0)
        elif name == 'CH-7':
            s.update(wall=C['white'], tile=C['tile_nab'], lower=C['brick'], cap=3.0, over=0.9, trim=None)
        elif name.startswith('CH'):
            s.update(tile=C['tile_c'], cap=2.4)
        else:
            s.update(tile=C['tile'], cap=2.4)
    elif kind == 'mess':
        s.update(levels=2, lh=4.0, facade='hall', lit=0.5, pitch=0.42, cap=3.2, tile=C['tile_old'] if name.startswith('A') else C['tile_c'])
    elif kind in ('lecture',):
        s.update(wall=C['white'], levels=2, lh=4.6, facade='hall', lit=0.12, cap=4.2, over=0.9, tile=C['tile_d'], lower=C['brick'] if name.startswith('DLT') else None)
        if not name.startswith('DLT'):
            s.update(wall=C['cream_ac'], tile=C['tile'], trim=C['band'])
    elif kind in ('academic', 'library', 'dome'):
        s.update(wall=C['cream_ac'], trim=C['band'], levels=3, lh=3.7, facade='academic', lit=0.1, cap=2.8, tile=C['tile'])
        if name == 'NAB' or (b['cx'] > 360 and b['cz'] > -110):
            s.update(wall=C['white'], lower=C['brick'], trim=None, levels=2, lh=4.0, tile=C['tile_nab'], cap=3.2, over=0.95)
        elif b['cx'] > 360:  # labs and blocks along the D spine
            s.update(wall=C['white'], lower=C['brick'], trim=None, levels=2, lh=4.0, tile=C['tile_d'], cap=3.6, over=0.9)
        if kind == 'dome':
            s.update(roof='flat', levels=2, lh=4.5)
    elif kind == 'sports':
        s.update(wall=C['cream_sac'], levels=2, lh=5.0, facade='hall', lit=0.25, tile=C['tile_old'], cap=3.4, pitch=0.4)
    elif kind == 'guest':
        s.update(wall=C['guest'], levels=2, lh=3.3, facade='house', lit=0.35, tile=C['tile'], cap=2.4)
    elif kind == 'food':
        s.update(wall=C['cream'], levels=1, lh=3.6, facade='house', lit=0.7, tile=C['tile_c'], cap=2.0)
    elif kind == 'greenhouse':
        s.update(wall=C['glass'], levels=1, lh=3.2, facade='plain', lit=0, roof='hip', pitch=0.35, cap=1.6, over=0.1, tile='#D7E8DC')
    elif kind == 'outside':
        big = area > 900
        s.update(levels=(1 + int(rnd.random() * 2)) if big else (1 + int(rnd.random() * 3)), lh=5.5 if big else 3.1,
                 wall=rnd.choice(['#DAD2C0', '#CFD3D6', '#E4D6BC', '#D7C7B2', '#C9CDC4', '#E7DCCA', '#E9D9B5', '#D9C2A8']),
                 facade='shed' if big else 'house', lit=0.35, over=0.35)
        r = rnd.random()
        if big:
            s.update(roof='hip', pitch=0.18, cap=2.2, tile=rnd.choice([C['sheet_blue'], C['sheet_grey'], C['sheet_grey'], C['sheet_rust']]), lit=0.05)
        elif s['levels'] >= 3 or r < 0.3:
            s.update(roof='flat', flat=rnd.choice([C['rcc'], C['rcc_dark']]))
        else:
            s.update(roof='hip', pitch=0.48, cap=2.0, tile=rnd.choice([C['tile'], C['tile_c'], C['tile_dark'], C['tile_old'], C['tile_d']]))
    else:  # generic buildings inside the campus
        s.update(levels=1 if area < 60 else 3 if area > 420 else 2, facade='house', lit=0.4)
        if near(b, -215, -95, 135):  # SAC, shops, medical centre: old dark Mangalore tile
            s.update(wall=C['cream_sac'], tile=C['tile_old'], levels=1 if area < 900 else 2, lh=3.8, cap=2.6, pitch=0.42)
        elif b['cx'] < -230 or b['cz'] > 250:  # staff housing in the west and south
            s.update(wall=C['cream'], tile=C['tile'], levels=4 if area > 520 else 2, cap=2.2)
        elif b['cx'] > 360:  # D side service blocks
            s.update(wall=C['white'], lower=C['brick'], tile=C['tile_d'], levels=2, lh=3.6, over=0.8)
        elif area < 40:
            s.update(roof='flat', levels=1, lh=3.0, lit=0.2)
    if b.get('osmLevels'):
        s['levels'] = int(b['osmLevels'])
    elif b.get('osmHeight'):
        s['levels'] = max(1, round(float(b['osmHeight']) / s['lh']))
    return s


# ---------------------------------------------------------------- geometry helpers
def polys(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g] if g.area > 0.03 else []
    if hasattr(g, 'geoms'):
        out = []
        for p in g.geoms:
            out.extend(polys(p))
        return out
    return []


def inset(g, d):
    return g.buffer(-d, join_style='mitre', mitre_limit=3.0)


def coordset(g):
    s = set()
    for p in polys(g):
        for ring in [p.exterior, *p.interiors]:
            for x, z in ring.coords:
                s.add((round(x, 4), round(z, 4)))
    return s


class Mesh:
    def __init__(self):
        self.g = [[], [], [], []]

    def tri(self, group, a, b, c, up=True):
        # a, b, c are (x, y, z); wind so the normal has the wanted vertical sense
        ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
        ny = uz * vx - ux * vz
        if (ny < 0) == up:
            b, c = c, b
        self.g[group].append((*a, *b, *c))

    def quad_raw(self, group, a, b, c, d):
        self.g[group].append((*a, *b, *c))
        self.g[group].append((*a, *c, *d))

    def region(self, group, region, hfun, up=True):
        for p in polys(region):
            try:
                t = constrained_delaunay_triangles(p)
            except Exception:
                continue
            for tr in t.geoms:
                cs = list(tr.exterior.coords)[:3]
                if Polygon(cs).area < 1e-4:
                    continue
                self.tri(group, *[(x, hfun(x, z), z) for x, z in cs], up=up)

    def band(self, group, outer, inner, h_out, h_in):
        inn = coordset(inner)
        region = outer.difference(inner)
        self.region(group, region, lambda x, z: h_in if (round(x, 4), round(z, 4)) in inn else h_out)

    def wall_ring(self, group, g, y0, y1, inward=True):
        """Vertical faces along every ring of g between y0 and y1, facing the inside of g (or the outside)."""
        for p in polys(g):
            p = orient(p, 1.0)
            for ring in [p.exterior, *p.interiors]:
                cs = list(ring.coords)
                for i in range(len(cs) - 1):
                    (ax, az), (bx, bz) = cs[i], cs[i + 1]
                    if math.hypot(bx - ax, bz - az) < 0.02:
                        continue
                    a0, b0, b1, a1 = (ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az)
                    if inward:
                        self.quad_raw(group, a0, b0, b1, a1)
                    else:
                        self.quad_raw(group, b0, a0, a1, b1)


def build_hip(m, poly, pitch, cap_rise, over, soffit=True):
    cap_d = cap_rise / pitch
    h = lambda d: min(d, cap_d) * pitch
    eave = poly.buffer(over, join_style='mitre', mitre_limit=3.0) if over > 0 else poly
    if over > 0:
        m.band(G_TILE, eave, poly, -over * pitch, 0.0)
        if soffit:
            m.region(G_SOFFIT, eave.difference(poly), lambda x, z: -over * pitch - 0.02, up=False)

    def rec(c, d0, depth=0):
        if d0 >= cap_d - 1e-6 or depth > 40:
            m.region(G_FLAT, c, lambda x, z: h(d0) + 0.02)
            return
        step = min(STEP, cap_d - d0)
        inner = inset(c, step)
        parts = polys(inner)
        if not parts:
            lo, hi = 0.0, step
            for _ in range(8):
                mid = (lo + hi) / 2
                if polys(inset(c, mid)):
                    lo = mid
                else:
                    hi = mid
            ridge = inset(c, lo * 0.96) if lo > 0.06 else None
            if ridge is not None and polys(ridge):
                m.band(G_TILE, c, ridge, h(d0), h(d0 + lo * 0.96))
                m.region(G_TILE, ridge, lambda x, z: h(d0 + lo * 0.96))
            else:
                m.region(G_TILE, c, lambda x, z: h(d0))
            return
        m.band(G_TILE, c, inner, h(d0), h(d0 + step))
        for part in parts:
            rec(part, d0 + step, depth + 1)

    for part in polys(poly):
        rec(part, 0.0)


def build_skirt(m, poly, pitch, over, width):
    inner = inset(poly, width)
    if not polys(inner) or sum(p.area for p in polys(inner)) < 0.25 * poly.area:
        return False
    eave = poly.buffer(over, join_style='mitre', mitre_limit=3.0)
    top = width * pitch
    m.band(G_TILE, eave, inner, -over * pitch, top)
    m.region(G_SOFFIT, eave.difference(poly), lambda x, z: -over * pitch - 0.02, up=False)
    m.wall_ring(G_WALL, inner, 0.12, top, inward=True)
    m.region(G_FLAT, inner, lambda x, z: 0.12)
    return True


def build_flat(m, poly, parapet=0.9, thick=0.24):
    inner = inset(poly, thick)
    if not polys(inner):
        m.region(G_FLAT, poly, lambda x, z: 0.05)
        return 0.0
    m.region(G_WALL, poly.difference(inner), lambda x, z: parapet)
    m.wall_ring(G_WALL, inner, 0.1, parapet, inward=True)
    m.region(G_FLAT, inner, lambda x, z: 0.1)
    return parapet


def tank_spots(poly, n, rnd, margin):
    area = inset(poly, margin)
    ps = polys(area)
    if not ps:
        return []
    from shapely.geometry import Point
    big = max(ps, key=lambda p: p.area)
    x0, z0, x1, z1 = big.bounds
    out = []
    for _ in range(400):
        if len(out) >= n:
            break
        x, z = rnd.uniform(x0, x1), rnd.uniform(z0, z1)
        if big.contains(Point(x, z)) and all(math.hypot(x - a, z - b) > 4 for a, b in out):
            out.append((round(x, 2), round(z, 2)))
    return out


# ---------------------------------------------------------------- run
tris = []
index = {}
n_tri = 0
stats = dict(hip=0, skirt=0, flat=0, failed=0)
for b in campus['buildings']:
    rnd = random.Random(b['id'])
    s = style_for(b, rnd)
    try:
        poly = Polygon(b['outer'], b['holes'])
        if not poly.is_valid:
            poly = make_valid(poly)
            ps = polys(poly)
            poly = max(ps, key=lambda p: p.area) if ps else None
        if poly is None or poly.area < 1:
            raise ValueError('degenerate outline')
        poly = orient(poly, 1.0)
        extra_holes = []
        if s['court'] > 0 and not poly.interiors:
            yard = inset(poly, s['court'])
            yards = [y for y in polys(yard) if y.area > 60]
            if yards:
                for y in yards:
                    y = y.simplify(0.3)
                    extra_holes.append([[round(x, 2), round(z, 2)] for x, z in list(y.exterior.coords)[:-1]])
                    poly = poly.difference(y)
                poly = orient(max(polys(poly), key=lambda p: p.area), 1.0)
        m = Mesh()
        wall_extra = 0.0
        inside = b['inside']
        roof = s['roof']
        if roof == 'skirt' and not build_skirt(m, poly, s['pitch'], s['over'], s['skirt']):
            roof = 'hip'
        if roof == 'hip':
            build_hip(m, poly, s['pitch'], s['cap'], s['over'], soffit=inside)
        elif roof == 'flat':
            wall_extra = build_flat(m, poly) if inside else 0.0
            if not inside:
                m.region(G_FLAT, poly, lambda x, z: 0.05)
        stats[roof] += 1
        tanks = tank_spots(poly, s['tanks'], rnd, 3.2) if (inside and s['tanks'] and roof != 'hip') else []
        if inside and s['tanks'] and roof == 'hip':
            # tanks sit on the flat deck of a capped hip roof, if there is one
            deck = inset(poly, s['cap'] / s['pitch'] + 1.0)
            tanks = tank_spots(deck, s['tanks'], rnd, 0.0) if polys(deck) else []
    except Exception as e:  # never lose a building: fall back to a flat lid
        stats['failed'] += 1
        print('  roof failed for', b['id'], b.get('name'), repr(e)[:80])
        m = Mesh()
        m.region(G_FLAT, Polygon(b['outer']).buffer(0), lambda x, z: 0.05)
        wall_extra, tanks, extra_holes = 0.0, [], []
    counts = [len(g) for g in m.g]
    for g in m.g:
        tris.extend(g)
    top_rise = 0.0
    for g in m.g:
        for t in g:
            top_rise = max(top_rise, t[1], t[4], t[7])
    index[b['id']] = dict(
        t0=n_tri, n=counts, wall=s['wall'], trim=s['trim'], lower=s['lower'], tile=s['tile'], flat=s['flat'], levels=s['levels'],
        lh=s['lh'], facade=s['facade'], lit=s['lit'], extra=round(wall_extra, 2), rise=round(top_rise, 2),
        tanks=tanks, holes=extra_holes, deck=round(s['cap'] + 0.02, 2) if (tanks and s['roof'] == 'hip') else 0.12,
    )
    n_tri += sum(counts)

arr = np.asarray(tris, dtype=np.float32)
arr.tofile(os.path.join(ROOT, 'public/data/roofs.bin'))
json.dump(dict(tris=n_tri, groups=['tile', 'flat', 'soffit', 'wall'], buildings=index),
          open(os.path.join(ROOT, 'public/data/roofs.json'), 'w'), separators=(',', ':'))
print(f'{len(index)} buildings, {n_tri} roof triangles, {arr.nbytes / 1e6:.2f} MB', stats)
