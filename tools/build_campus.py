#!/usr/bin/env python3
"""OSM + elevation + manual overrides  ->  public/data/campus.json, height.bin, far.bin

Run:  .venv/bin/python tools/build_campus.py

Local frame: origin at (LAT0, LON0). Game coordinates are x = metres east, z = metres SOUTH
(so north is -z, as in Three.js), y = metres above sea level.
Internally this script works in (x east, n north) and flips the sign when writing.
"""
import json, math, os, sys, time, urllib.request
import numpy as np
from PIL import Image
import shapely
from shapely.geometry import Polygon, LineString, Point, MultiPolygon
from shapely.ops import unary_union, linemerge, polygonize

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OSM = os.path.join(ROOT, 'research/osm/raw_overpass.json')
DEM_DIR = os.path.join(ROOT, 'research/dem')
OUT = os.path.join(ROOT, 'public/data')
OVERRIDES = os.path.join(ROOT, 'tools/overrides.json')

LAT0, LON0 = 15.3911, 73.8780
R = 6378137.0
KX = math.cos(math.radians(LAT0)) * math.pi / 180 * R
KY = math.pi / 180 * R
CAMPUS_WAY = 124552890

# near terrain rectangle (x east, n north), metres
TX0, TX1 = -1020.0, 1020.0
TN0, TN1 = -800.0, 720.0
CELL = 3.0
# far terrain
FAR_HALF = 13000.0
FAR_CELL = 65.0


def P(p):
    return ((p['lon'] - LON0) * KX, (p['lat'] - LAT0) * KY)


def r2(v):
    return round(float(v), 2)


def ring_out(coords):
    """(x, n) ring -> [[x, z]] in game coords, open ring (no repeated last point)."""
    pts = [[r2(x), r2(-n)] for x, n in coords]
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    return pts


# ----------------------------------------------------------------------------- elevation
def tile_xy(lat, lon, z):
    n = 2 ** z
    return ((lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def fetch_tile(z, x, y):
    fn = os.path.join(DEM_DIR, f'terr_{z}_{x}_{y}.png')
    if not os.path.exists(fn):
        url = f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
        req = urllib.request.Request(url, headers={'User-Agent': 'campus-map-research/1.0'})
        data = urllib.request.urlopen(req, timeout=60).read()
        with open(fn, 'wb') as f:
            f.write(data)
        time.sleep(0.3)
    im = np.array(Image.open(fn).convert('RGB')).astype(np.float64)
    return im[:, :, 0] * 256 + im[:, :, 1] + im[:, :, 2] / 256 - 32768


class Dem:
    """Mosaic of Terrarium tiles at one zoom, sampled bilinearly in local metres."""

    def __init__(self, z, x_min, x_max, n_min, n_max):
        self.z = z
        lat_a, lon_a = LAT0 + n_max / KY, LON0 + x_min / KX
        lat_b, lon_b = LAT0 + n_min / KY, LON0 + x_max / KX
        fx0, fy0 = tile_xy(lat_a, lon_a, z)
        fx1, fy1 = tile_xy(lat_b, lon_b, z)
        self.tx0, self.ty0 = int(fx0), int(fy0)
        tx1, ty1 = int(fx1), int(fy1)
        w, h = tx1 - self.tx0 + 1, ty1 - self.ty0 + 1
        self.img = np.zeros((h * 256, w * 256))
        for i in range(w):
            for j in range(h):
                self.img[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = fetch_tile(z, self.tx0 + i, self.ty0 + j)
        # bad pixels (nodata) show up as huge negatives
        self.img = np.clip(self.img, -30.0, 2000.0)

    def sample(self, x, n):
        """x, n: arrays of local metres. Returns elevation."""
        lon = LON0 + np.asarray(x) / KX
        lat = LAT0 + np.asarray(n) / KY
        nn = 2 ** self.z
        fx = (lon + 180) / 360 * nn
        fy = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * nn
        px = (fx - self.tx0) * 256 - 0.5
        py = (fy - self.ty0) * 256 - 0.5
        H, W = self.img.shape
        px = np.clip(px, 0, W - 1.001)
        py = np.clip(py, 0, H - 1.001)
        x0 = np.floor(px).astype(int)
        y0 = np.floor(py).astype(int)
        ax, ay = px - x0, py - y0
        im = self.img
        return (im[y0, x0] * (1 - ax) * (1 - ay) + im[y0, x0 + 1] * ax * (1 - ay)
                + im[y0 + 1, x0] * (1 - ax) * ay + im[y0 + 1, x0 + 1] * ax * ay)


def gauss_blur(a, sigma_cells):
    if sigma_cells <= 0:
        return a
    rad = int(math.ceil(sigma_cells * 3))
    k = np.exp(-0.5 * (np.arange(-rad, rad + 1) / sigma_cells) ** 2)
    k /= k.sum()
    pad = np.pad(a, ((rad, rad), (0, 0)), mode='edge')
    a = np.apply_along_axis(lambda m: np.convolve(m, k, mode='valid'), 0, pad)
    pad = np.pad(a, ((0, 0), (rad, rad)), mode='edge')
    a = np.apply_along_axis(lambda m: np.convolve(m, k, mode='valid'), 1, pad)
    return a


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------------------- OSM helpers
def stitch_rings(ways):
    """ways: list of coordinate lists. Returns list of closed rings (coordinate lists)."""
    lines = [LineString(w) for w in ways if len(w) >= 2]
    if not lines:
        return []
    rings = []
    closed = [l for l in lines if l.is_ring]
    openl = [l for l in lines if not l.is_ring]
    for l in closed:
        rings.append(list(l.coords))
    if openl:
        merged = linemerge(openl)
        geoms = [merged] if merged.geom_type == 'LineString' else list(merged.geoms)
        for g in geoms:
            c = list(g.coords)
            if len(c) >= 4 and (c[0] == c[-1] or Point(c[0]).distance(Point(c[-1])) < 0.5):
                if c[0] != c[-1]:
                    c.append(c[0])
                rings.append(c)
    return rings


def fix_poly(poly):
    if not poly.is_valid:
        poly = poly.buffer(0)
    if poly.geom_type == 'MultiPolygon':
        poly = max(poly.geoms, key=lambda g: g.area)
    return poly


def classify_building(name, tags, inside):
    n = (name or '').lower()
    b = tags.get('building', '')
    if not inside:
        return 'outside'
    import re
    if re.match(r'^(ah|ch|dh)[- ]?\d', n) or b == 'dormitory':
        return 'hostel'
    if 'mess' in n:
        return 'mess'
    if re.match(r'^d?lt[- ]?\d', n):
        return 'lecture'
    if 'library' in n:
        return 'library'
    if 'dome' in n:
        return 'dome'
    if 'sac' in n or 'activity' in n:
        return 'sports'
    if 'guest' in n:
        return 'guest'
    if 'domino' in n:
        return 'food'
    if any(k in n for k in ('nab', 'lab', 'augsd', 'admission', 'workshop', 'observatory', 'animal', 'campus')):
        return 'academic'
    if b == 'greenhouse':
        return 'greenhouse'
    return 'generic'


ROAD_WIDTH = {'trunk': 8.5, 'trunk_link': 6.0, 'primary': 8.0, 'secondary': 7.0, 'tertiary': 6.5,
              'unclassified': 5.5, 'residential': 5.0, 'living_street': 4.5, 'service': 4.2, 'track': 3.0,
              'pedestrian': 4.0, 'footway': 2.0, 'path': 1.6, 'steps': 2.2, 'cycleway': 2.0, 'proposed': 0}
VEHICLE = {'trunk', 'trunk_link', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential',
           'living_street', 'service', 'track'}
FOOT = {'pedestrian', 'footway', 'path', 'steps', 'cycleway'}


def main():
    os.makedirs(OUT, exist_ok=True)
    over = json.load(open(OVERRIDES)) if os.path.exists(OVERRIDES) else {}
    d = json.load(open(OSM))
    els = d['elements']
    by_id = {(e['type'], e['id']): e for e in els}

    campus_el = by_id[('way', CAMPUS_WAY)]
    campus = Polygon([P(p) for p in campus_el['geometry']])
    for add in over.get('campus_add', []):
        campus = fix_poly(campus.union(Polygon([(x, -z) for x, z in add])))
    campus_soft = campus.buffer(45)

    # ---- playable polygon: campus plus manual additions/removals (gate forecourt etc.)
    play = campus
    for add in over.get('play_add', []):
        play = play.union(Polygon([(x, -z) for x, z in add]))
    for sub in over.get('play_remove', []):
        play = play.difference(Polygon([(x, -z) for x, z in sub]))
    play = fix_poly(play)

    drop = set(over.get('drop', []))
    patch = over.get('patch', {})
    _play_base = play

    # ---- buildings
    buildings = []
    for e in els:
        t = e.get('tags') or {}
        eid = f"{e['type'][0]}{e['id']}"
        if eid in drop:
            continue
        is_b = 'building' in t
        # a few named outlines are untagged as buildings (e.g. the main academic outline)
        if not is_b and not (eid in over.get('force_building', [])):
            continue
        outer, inner = [], []
        if e['type'] == 'way' and 'geometry' in e:
            c = [P(p) for p in e['geometry']]
            if len(c) >= 4:
                outer = [c]
        elif e['type'] == 'relation':
            ow = [[P(p) for p in m['geometry']] for m in e.get('members', []) if m.get('geometry') and m.get('role') in ('outer', '')]
            iw = [[P(p) for p in m['geometry']] for m in e.get('members', []) if m.get('geometry') and m.get('role') == 'inner']
            outer = stitch_rings(ow)
            inner = stitch_rings(iw)
        if not outer:
            continue
        for oi, oc in enumerate(outer):
            try:
                holes = [h for h in inner if Polygon(oc).buffer(0).contains(Polygon(h).buffer(0).representative_point())]
                poly = fix_poly(Polygon(oc, holes))
            except Exception as ex:
                print('  skip bad polygon', eid, ex)
                continue
            if poly.is_empty or poly.area < 4:
                continue
            cen = poly.representative_point()
            inside = campus_soft.contains(poly.centroid) or campus.intersects(poly)
            name = t.get('name')
            levels = None
            try:
                levels = int(float(t.get('building:levels'))) if t.get('building:levels') else None
            except ValueError:
                pass
            height = None
            try:
                height = float(t.get('height')) if t.get('height') else None
            except ValueError:
                pass
            b = {
                'id': eid if len(outer) == 1 else f'{eid}_{oi}',
                'name': name,
                'kind': classify_building(name, t, inside),
                'inside': bool(inside),
                'osmLevels': levels,
                'osmHeight': height,
                'btype': t.get('building'),
                'amenity': t.get('amenity'),
                '_poly': poly,
            }
            b.update(patch.get(b['id'], {}))
            buildings.append(b)

    # extra hand-authored footprints (from research when OSM lacks a building)
    for ex in over.get('extra_buildings', []):
        poly = Polygon([(x, -z) for x, z in ex['outer']])
        b = dict(ex)
        b.pop('outer', None)
        b.update({'inside': True, '_poly': fix_poly(poly), 'osmLevels': None, 'osmHeight': None, 'btype': 'manual', 'amenity': None})
        buildings.append(b)

    # drop exact duplicates (same footprint mapped twice, e.g. B-Dome way + relation handled by overrides)
    print(f'buildings: {len(buildings)} total, {sum(1 for b in buildings if b["inside"])} inside campus')

    # ---- roads and paths (with node ids for a navigation graph)
    roads = []
    for e in els:
        t = e.get('tags') or {}
        if e['type'] != 'way' or 'highway' not in t or 'geometry' not in e:
            continue
        eid = f"w{e['id']}"
        if eid in drop:
            continue
        h = t['highway']
        if h in ('proposed', 'construction', 'crossing'):
            continue
        pts = [P(p) for p in e['geometry']]
        ls = LineString(pts)
        inside = campus_soft.intersects(ls)
        width = ROAD_WIDTH.get(h, 3.5)
        if t.get('width'):
            try:
                width = float(t['width'])
            except ValueError:
                pass
        if h == 'trunk' and t.get('lanes'):
            width = max(width, 3.6 * float(t['lanes']) + 1.2)
        r = {
            'id': eid, 'kind': h, 'name': t.get('name'), 'ref': t.get('ref'), 'width': width,
            'oneway': t.get('oneway') == 'yes', 'surface': t.get('surface'), 'access': t.get('access'),
            'covered': t.get('covered') == 'yes' or t.get('tunnel') == 'building_passage',
            'bridge': t.get('bridge') == 'yes', 'layer': t.get('layer'),
            'foot': h in FOOT, 'inside': bool(inside), 'nodes': e.get('nodes', []), '_ls': ls,
        }
        r.update(patch.get(eid, {}))
        roads.append(r)
    for ex in over.get('extra_roads', []):
        ls = LineString([(x, -z) for x, z in ex['pts']])
        r = {'id': ex['id'], 'kind': ex.get('kind', 'footway'), 'name': ex.get('name'), 'ref': None,
             'width': ex.get('width', 2.0), 'oneway': False, 'surface': ex.get('surface'), 'access': None,
             'covered': ex.get('covered', False), 'bridge': False, 'layer': None,
             'foot': ex.get('kind', 'footway') in FOOT, 'inside': True, 'nodes': [], '_ls': ls}
        roads.append(r)
    print(f'roads: {len(roads)} ({sum(1 for r in roads if r["inside"])} touch campus)')

    # ---- gate forecourt: the player may walk out of the main gate up to the highway edge, no further
    fc = over.get('forecourt')
    if fc:
        cx, cz = fc['center']
        center = Point(cx, -cz)
        circle = center.buffer(fc['radius'], 48)
        ids = set(fc['road_ids'])
        zone = unary_union([r['_ls'].buffer(r['width'] / 2 + fc.get('buffer', 8.0), 12) for r in roads if r['id'] in ids])
        zone = zone.intersection(circle)
        hw = unary_union([r['_ls'].buffer(r['width'] / 2 + fc.get('shoulder', 0.6), 12) for r in roads if r['ref'] == fc['highway_ref']])
        zone = zone.difference(hw)
        pieces = [zone] if zone.geom_type == 'Polygon' else list(zone.geoms)
        gate_pt = Point(fc['gate'][0], -fc['gate'][1])
        keep = [pc for pc in pieces if pc.distance(gate_pt) < 3.0]
        if keep:
            play = fix_poly(unary_union([_play_base] + keep).buffer(0.01))
            print(f'forecourt: added {sum(k.area for k in keep):.0f} m2 outside the gate')
        else:
            print('forecourt: WARNING no piece touches the gate point')

    # ---- areas
    areas = []

    def area_kind(t):
        if t.get('leisure') == 'pitch':
            return 'pitch'
        if t.get('leisure') in ('garden', 'park', 'playground'):
            return 'garden'
        if t.get('leisure') == 'sports_centre':
            return 'sports_centre'
        if t.get('leisure') == 'swimming_pool':
            return 'pool'
        if t.get('natural') in ('wood', 'grassland', 'scrub', 'water', 'wetland', 'sand', 'beach', 'bare_rock', 'heath'):
            return t['natural']
        if t.get('landuse') in ('forest',):
            return 'wood'
        if t.get('landuse') in ('grass', 'meadow', 'village_green', 'recreation_ground'):
            return 'grass'
        if t.get('landuse') in ('residential', 'industrial', 'commercial', 'religious', 'construction', 'farmland', 'quarry', 'retail', 'brownfield', 'military', 'railway'):
            return t['landuse']
        if t.get('amenity') == 'parking':
            return 'parking'
        if t.get('man_made') == 'wastewater_plant':
            return 'wastewater'
        if t.get('power') == 'plant' or t.get('plant:source') == 'solar' or (t.get('name') or '').lower().startswith('solar'):
            return 'solar'
        return None

    for e in els:
        t = e.get('tags') or {}
        if 'building' in t:
            continue
        k = area_kind(t)
        if not k:
            continue
        eid = f"{e['type'][0]}{e['id']}"
        if eid in drop:
            continue
        polys = []
        if e['type'] == 'way' and 'geometry' in e:
            c = [P(p) for p in e['geometry']]
            if len(c) >= 4 and c[0] == c[-1]:
                polys.append(Polygon(c))
        elif e['type'] == 'relation':
            ow = [[P(p) for p in m['geometry']] for m in e.get('members', []) if m.get('geometry') and m.get('role') in ('outer', '')]
            iw = [[P(p) for p in m['geometry']] for m in e.get('members', []) if m.get('geometry') and m.get('role') == 'inner']
            for oc in stitch_rings(ow):
                try:
                    holes = [h for h in stitch_rings(iw) if Polygon(oc).buffer(0).contains(Polygon(h).buffer(0).representative_point())]
                    polys.append(Polygon(oc, holes))
                except Exception:
                    pass
        for pi, poly in enumerate(polys):
            poly = fix_poly(poly)
            if poly.is_empty or poly.area < 6:
                continue
            a = {'id': eid if len(polys) == 1 else f'{eid}_{pi}', 'kind': k, 'name': t.get('name'), 'sport': t.get('sport'),
                 'surface': t.get('surface'), 'inside': bool(campus_soft.contains(poly.representative_point())), '_poly': poly}
            a.update(patch.get(a['id'], {}))
            areas.append(a)
    for ex in over.get('extra_areas', []):
        poly = fix_poly(Polygon([(x, -z) for x, z in ex['outer']]))
        a = dict(ex)
        a.pop('outer', None)
        a.update({'inside': True, '_poly': poly})
        a.setdefault('sport', None)
        a.setdefault('surface', None)
        a.setdefault('name', None)
        areas.append(a)
    print(f'areas: {len(areas)}')

    # ---- points
    pois, trees, gates = [], [], []
    for e in els:
        t = e.get('tags') or {}
        if e['type'] != 'node' or not t:
            continue
        x, n = P(e)
        eid = f"n{e['id']}"
        if eid in drop:
            continue
        if t.get('natural') == 'tree':
            trees.append({'x': r2(x), 'z': r2(-n), 'inside': bool(campus_soft.contains(Point(x, n)))})
        elif t.get('barrier') in ('gate', 'lift_gate', 'bollard', 'entrance') or t.get('entrance'):
            gates.append({'id': eid, 'x': r2(x), 'z': r2(-n), 'kind': t.get('barrier') or 'entrance', 'access': t.get('access')})
        elif t.get('name') and not t.get('place'):
            kind = t.get('amenity') or t.get('shop') or t.get('leisure') or t.get('office') or t.get('tourism') or t.get('man_made') or 'poi'
            pois.append({'id': eid, 'name': t['name'], 'kind': kind, 'sport': t.get('sport'), 'x': r2(x), 'z': r2(-n),
                         'inside': bool(campus_soft.contains(Point(x, n)))})
        elif t.get('amenity') in ('fountain', 'bench', 'drinking_water', 'atm', 'bicycle_parking', 'parking_entrance', 'waste_basket') or t.get('man_made') in ('flagpole', 'water_tower', 'mast') or t.get('highway') in ('street_lamp',):
            kind = t.get('amenity') or t.get('man_made') or t.get('highway')
            pois.append({'id': eid, 'name': None, 'kind': kind, 'sport': None, 'x': r2(x), 'z': r2(-n),
                         'inside': bool(campus_soft.contains(Point(x, n)))})
    for ex in over.get('extra_pois', []):
        pois.append({'inside': True, 'sport': None, **ex})

    barriers = []
    for e in els:
        t = e.get('tags') or {}
        if e['type'] == 'way' and t.get('barrier') and 'geometry' in e and 'building' not in t:
            eid = f"w{e['id']}"
            if eid in drop:
                continue
            pts = [P(p) for p in e['geometry']]
            barriers.append({'id': eid, 'kind': t['barrier'], 'height': t.get('height'), 'pts': ring_out(pts) if pts[0] != pts[-1] else ring_out(pts) + [ring_out(pts)[0]],
                             'inside': bool(campus_soft.intersects(LineString(pts)))})

    # ------------------------------------------------------------------ terrain
    print('terrain: sampling elevation...')
    dem = Dem(14, TX0 - 200, TX1 + 200, TN0 - 200, TN1 + 200)
    nx = int(round((TX1 - TX0) / CELL)) + 1
    nz = int(round((TN1 - TN0) / CELL)) + 1
    gx = TX0 + np.arange(nx) * CELL
    gn = TN1 - np.arange(nz) * CELL          # row 0 = north edge (z most negative)
    GX, GN = np.meshgrid(gx, gn)
    raw = dem.sample(GX, GN)
    raw = np.maximum(raw, 0.0)
    sm = gauss_blur(raw, 42.0 / CELL)
    base_terrain = sm.copy()

    def cells_window(bounds, margin):
        x0, n0, x1, n1 = bounds
        i0 = max(0, int(math.floor((x0 - margin - TX0) / CELL)))
        i1 = min(nx - 1, int(math.ceil((x1 + margin - TX0) / CELL)))
        j0 = max(0, int(math.floor((TN1 - (n1 + margin)) / CELL)))
        j1 = min(nz - 1, int(math.ceil((TN1 - (n0 - margin)) / CELL)))
        return i0, i1, j0, j1

    def sample_grid(grid, x, n):
        fx = np.clip((np.asarray(x) - TX0) / CELL, 0, nx - 1.001)
        fz = np.clip((TN1 - np.asarray(n)) / CELL, 0, nz - 1.001)
        i = np.floor(fx).astype(int)
        j = np.floor(fz).astype(int)
        ax, az = fx - i, fz - j
        return (grid[j, i] * (1 - ax) * (1 - az) + grid[j, i + 1] * ax * (1 - az)
                + grid[j + 1, i] * (1 - ax) * az + grid[j + 1, i + 1] * ax * az)

    # pads: buildings and pitches
    sumw = np.zeros_like(sm)
    sumwh = np.zeros_like(sm)
    maxw = np.zeros_like(sm)
    core = np.zeros_like(sm)   # 1 inside building footprints
    pad_items = []
    for b in buildings:
        poly = Polygon(b['_poly'].exterior)
        if not poly.intersects(Polygon([(TX0, TN0), (TX1, TN0), (TX1, TN1), (TX0, TN1)])):
            b['base'] = None
            continue
        pad_items.append((b, poly, 5.0 if b['inside'] else 3.0, 20.0 if b['inside'] else 12.0, True))
    for a in areas:
        if a['kind'] == 'pitch' and a['inside']:
            pad_items.append((a, Polygon(a['_poly'].exterior), 2.5, 18.0, False))
    # group overrides: buildings that must share one floor level (e.g. a hostel cluster on a terrace)
    groups = over.get('level_groups', [])
    group_of = {}
    for gi, g in enumerate(groups):
        for bid in g:
            group_of[bid] = gi
    group_vals = {}
    for item, poly, d1, d2, is_b in pad_items:
        i0, i1, j0, j1 = cells_window(poly.bounds, 0)
        xs, ns = GX[j0:j1 + 1, i0:i1 + 1], GN[j0:j1 + 1, i0:i1 + 1]
        pts = shapely.points(xs.ravel(), ns.ravel())
        m = shapely.contains(poly, pts).reshape(xs.shape)
        if m.sum() >= 1:
            h = float(sm[j0:j1 + 1, i0:i1 + 1][m].mean())
        else:
            c = poly.centroid
            h = float(sample_grid(sm, c.x, c.y))
        item['_h'] = h
        if item.get('id') in group_of:
            group_vals.setdefault(group_of[item['id']], []).append((h, poly.area))
    for gi, vals in group_vals.items():
        tot = sum(a for _, a in vals)
        gh = sum(h * a for h, a in vals) / tot
        for item, poly, d1, d2, is_b in pad_items:
            if group_of.get(item.get('id')) == gi:
                item['_h'] = gh
    for item, poly, d1, d2, is_b in pad_items:
        if 'base' in item and isinstance(item.get('base'), (int, float)) and item.get('_base_fixed'):
            item['_h'] = item['base']
        i0, i1, j0, j1 = cells_window(poly.bounds, d2 + CELL)
        xs, ns = GX[j0:j1 + 1, i0:i1 + 1], GN[j0:j1 + 1, i0:i1 + 1]
        pts = shapely.points(xs.ravel(), ns.ravel())
        dist = shapely.distance(poly, pts).reshape(xs.shape)
        w = 1.0 - smoothstep(d1, d2, dist)
        sumw[j0:j1 + 1, i0:i1 + 1] += w
        sumwh[j0:j1 + 1, i0:i1 + 1] += w * item['_h']
        maxw[j0:j1 + 1, i0:i1 + 1] = np.maximum(maxw[j0:j1 + 1, i0:i1 + 1], w)
        if is_b:
            core[j0:j1 + 1, i0:i1 + 1] = np.maximum(core[j0:j1 + 1, i0:i1 + 1], (dist < 1.5).astype(float))
        item['base'] = r2(item['_h'])
    padded = np.where(sumw > 1e-6, sm * (1 - maxw) + (sumwh / np.maximum(sumw, 1e-6)) * maxw, sm)

    # road benches
    rsumw = np.zeros_like(sm)
    rsumwh = np.zeros_like(sm)
    rmaxw = np.zeros_like(sm)
    for r in roads:
        ls = r['_ls']
        if ls.length < 2:
            continue
        if not ls.intersects(Polygon([(TX0, TN0), (TX1, TN0), (TX1, TN1), (TX0, TN1)])):
            continue
        half = r['width'] / 2
        fall = 5.0 if not r['foot'] else 3.0
        s = np.arange(0, ls.length + 1.5, 1.5)
        s[-1] = min(s[-1], ls.length)
        cpts = [ls.interpolate(float(v)) for v in s]
        ch = sample_grid(padded, np.array([p.x for p in cpts]), np.array([p.y for p in cpts]))
        win = 9 if not r['foot'] else 5
        if len(ch) > win:
            k = np.ones(win) / win
            chp = np.pad(ch, (win // 2, win // 2), mode='edge')
            ch = np.convolve(chp, k, mode='valid')
        r['_s'], r['_h'] = s, ch
        i0, i1, j0, j1 = cells_window(ls.bounds, half + fall + CELL)
        xs, ns = GX[j0:j1 + 1, i0:i1 + 1], GN[j0:j1 + 1, i0:i1 + 1]
        pts = shapely.points(xs.ravel(), ns.ravel())
        dist = shapely.distance(ls, pts).reshape(xs.shape)
        near = dist < half + fall
        if not near.any():
            continue
        loc = shapely.line_locate_point(ls, pts).reshape(xs.shape)
        hh = np.interp(loc, s, ch)
        w = (1.0 - smoothstep(half + 0.6, half + fall, dist))
        rsumw[j0:j1 + 1, i0:i1 + 1] += w
        rsumwh[j0:j1 + 1, i0:i1 + 1] += w * hh
        rmaxw[j0:j1 + 1, i0:i1 + 1] = np.maximum(rmaxw[j0:j1 + 1, i0:i1 + 1], w)
    rw = rmaxw * (1 - core)
    terrain = np.where(rsumw > 1e-6, padded * (1 - rw) + (rsumwh / np.maximum(rsumw, 1e-6)) * rw, padded)
    # soften creases a little, but keep building floors exactly flat
    soft = gauss_blur(terrain, 0.8)
    terrain = np.where(core > 0.5, terrain, soft)

    hmin = float(terrain.min())
    hmax = float(terrain.max())
    q = np.round((terrain - hmin) / 0.01).astype(np.uint16)
    q.tofile(os.path.join(OUT, 'height.bin'))
    print(f'terrain: {nx} x {nz} cells of {CELL} m, elevation {hmin:.1f}..{hmax:.1f} m')

    # far terrain
    print('far terrain...')
    fdem = Dem(12, -FAR_HALF - 200, FAR_HALF + 200, -FAR_HALF - 200, FAR_HALF + 200)
    fnx = int(round(2 * FAR_HALF / FAR_CELL)) + 1
    fgx = -FAR_HALF + np.arange(fnx) * FAR_CELL
    fgn = FAR_HALF - np.arange(fnx) * FAR_CELL
    FX, FN = np.meshgrid(fgx, fgn)
    far = fdem.sample(FX, FN)
    far = gauss_blur(far, 1.0)
    fmin, fmax = float(far.min()), float(far.max())
    fq = np.round((far - fmin) / 0.05).astype(np.uint16)
    fq.tofile(os.path.join(OUT, 'far.bin'))
    print(f'far: {fnx} x {fnx} cells of {FAR_CELL} m, elevation {fmin:.1f}..{fmax:.1f} m')

    # debug hillshade
    try:
        gy, gxx = np.gradient(terrain, CELL)
        shade = np.clip(0.5 + (-gxx * 0.7 + gy * 0.7) * 4.0, 0, 1)
        norm = (terrain - hmin) / max(1e-6, hmax - hmin)
        img = np.stack([shade * (0.55 + 0.45 * norm), shade * (0.75 - 0.2 * norm), shade * (0.45 - 0.2 * norm)], -1)
        Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(ROOT, 'research/dem/terrain_preview.png'))
    except Exception as ex:
        print('preview failed', ex)

    # ------------------------------------------------------------------ write
    def poly_out(poly):
        ext = list(poly.exterior.coords)
        # normalise: outer ring counter-clockwise in (x, north) == clockwise in (x, z)
        if Polygon(ext).exterior.is_ccw is False:
            ext = ext[::-1]
        holes = []
        for h in poly.interiors:
            hc = list(h.coords)
            if Polygon(hc).exterior.is_ccw:
                hc = hc[::-1]
            holes.append(ring_out(hc))
        return ring_out(ext), holes

    out_b = []
    for b in buildings:
        outer, holes = poly_out(b['_poly'])
        c = b['_poly'].centroid
        o = {k: v for k, v in b.items() if not k.startswith('_')}
        o.update({'outer': outer, 'holes': holes, 'cx': r2(c.x), 'cz': r2(-c.y), 'area': round(b['_poly'].area, 1)})
        out_b.append(o)
    out_r = []
    for r in roads:
        o = {k: v for k, v in r.items() if not k.startswith('_')}
        pts = list(r['_ls'].coords)
        o['pts'] = [[r2(x), r2(-n)] for x, n in pts]
        out_r.append(o)
    out_a = []
    for a in areas:
        outer, holes = poly_out(a['_poly'])
        c = a['_poly'].centroid
        o = {k: v for k, v in a.items() if not k.startswith('_')}
        o.update({'outer': outer, 'holes': holes, 'cx': r2(c.x), 'cz': r2(-c.y), 'area': round(a['_poly'].area, 1)})
        out_a.append(o)

    play_outer, play_holes = poly_out(play)
    campus_outer, _ = poly_out(campus)
    data = {
        'meta': {
            'lat0': LAT0, 'lon0': LON0, 'osmBase': d.get('osm3s', {}).get('timestamp_osm_base'),
            'attribution': '© OpenStreetMap contributors (ODbL). Elevation: Mapzen/AWS Terrain Tiles (SRTM).',
            'generated': time.strftime('%Y-%m-%dT%H:%M:%S'),
        },
        'campus': campus_outer,
        'play': play_outer,
        'playHoles': play_holes,
        'buildings': out_b,
        'roads': out_r,
        'areas': out_a,
        'pois': pois,
        'trees': trees,
        'gates': gates,
        'barriers': barriers,
        'terrain': {'file': 'height.bin', 'x0': TX0, 'z0': -TN1, 'cell': CELL, 'nx': nx, 'nz': nz, 'min': r2(hmin), 'scale': 0.01},
        'far': {'file': 'far.bin', 'x0': -FAR_HALF, 'z0': -FAR_HALF, 'cell': FAR_CELL, 'nx': fnx, 'nz': fnx, 'min': r2(fmin), 'scale': 0.05},
        'extra': over.get('extra', {}),
    }
    with open(os.path.join(OUT, 'campus.json'), 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    sz = os.path.getsize(os.path.join(OUT, 'campus.json'))
    print(f'wrote campus.json ({sz/1024:.0f} KB), height.bin ({q.nbytes/1024:.0f} KB), far.bin ({fq.nbytes/1024:.0f} KB)')

    # summary of named buildings and their floor levels
    print('--- named campus buildings: base elevation, footprint area')
    for b in sorted([b for b in buildings if b['inside'] and b.get('name')], key=lambda b: b['name']):
        print(f"  {b['name'][:34]:34s} {b['kind']:9s} base={b.get('base')} area={b['_poly'].area:7.0f} holes={len(b['_poly'].interiors)} id={b['id']}")


if __name__ == '__main__':
    main()
