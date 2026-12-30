#!/usr/bin/env python3
"""Print / save the real footprint of a campus building in a hero model's local frame.

    .venv/bin/python tools/footprint.py <hero_id> <building name or OSM id> [--flip] [--angle DEG]
    .venv/bin/python tools/footprint.py --list            # every named building

Writes blender/footprints/<hero_id>.json:
  origin   [x, z] world position of the model origin (centre of the building's bounding rectangle)
  angle    degrees CCW from east that local +X (the long axis) points to   -> copy into <id>.hero.json
  size     [length along X, width along Y] of the bounding rectangle
  outer    outline in local metres [[x, y], ...]   (Blender X, Y; Z is up)
  holes    courtyards, same format
  base     ground level (metres above sea level) of the flattened pad the building stands on
  roads    nearby roads and paths in local coordinates (to find the front and the doors)
  neighbours  nearby buildings: name, local centre
"""
import json, math, os, sys
from shapely.geometry import Polygon, LineString, box as sbox

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
campus = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))

def find(key):
    k = key.lower().replace('-', '').replace(' ', '')
    for b in campus['buildings']:
        if b['id'] == key:
            return b
    hits = [b for b in campus['buildings'] if b.get('name') and b['name'].lower().replace('-', '').replace(' ', '') == k]
    if not hits:
        hits = [b for b in campus['buildings'] if b.get('name') and k in b['name'].lower().replace('-', '').replace(' ', '')]
    if not hits:
        raise SystemExit(f'no building matches "{key}" (try --list)')
    return max(hits, key=lambda b: b['area'])

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    if '--list' in sys.argv:
        for b in sorted(campus['buildings'], key=lambda b: (b.get('name') or 'zzz')):
            if b['inside'] and (b.get('name') or b['area'] > 300):
                print(f"{b['id']:14s} {b['kind']:10s} {b['area']:8.0f} m2  ({b['cx']:7.1f}, {b['cz']:7.1f})  {b.get('name') or ''}")
        return
    if len(args) < 2:
        raise SystemExit(__doc__)
    hero_id, key = args[0], args[1]
    b = find(key)
    # work in east/north so angles are the usual counter-clockwise ones
    outer = [(x, -z) for x, z in b['outer']]
    holes = [[(x, -z) for x, z in h] for h in b['holes']]
    poly = Polygon(outer, holes).buffer(0)
    rect = poly.minimum_rotated_rectangle
    rc = list(rect.exterior.coords)[:4]
    e0 = (rc[1][0] - rc[0][0], rc[1][1] - rc[0][1]); e1 = (rc[2][0] - rc[1][0], rc[2][1] - rc[1][1])
    l0, l1 = math.hypot(*e0), math.hypot(*e1)
    long_e = e0 if l0 >= l1 else e1
    ang = math.degrees(math.atan2(long_e[1], long_e[0])) % 180.0
    if '--angle' in sys.argv:
        ang = float(sys.argv[sys.argv.index('--angle') + 1])
    if '--flip' in sys.argv:
        ang = (ang + 180.0) % 360.0
    oe, on = rect.centroid.x, rect.centroid.y
    ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))
    def loc(p):
        dx, dn = p[0] - oe, p[1] - on
        return [round(dx * ca + dn * sa, 2), round(-dx * sa + dn * ca, 2)]
    lo = [loc(p) for p in outer]
    xs = [p[0] for p in lo]; ys = [p[1] for p in lo]
    out = {
        'id': hero_id, 'osm': b['id'], 'name': b.get('name'), 'kind': b['kind'],
        'origin': [round(oe, 2), round(-on, 2)], 'angle': round(ang, 2),
        'size': [round(max(xs) - min(xs), 2), round(max(ys) - min(ys), 2)],
        'bounds': [round(min(xs), 2), round(min(ys), 2), round(max(xs), 2), round(max(ys), 2)],
        'base': b.get('base'), 'osm_levels': b.get('osmLevels'), 'osm_height': b.get('osmHeight'),
        'outer': lo, 'holes': [[loc(p) for p in h] for h in holes],
        'roads': [], 'neighbours': [],
    }
    reach = poly.buffer(45)
    for r in campus['roads']:
        ls = LineString([(x, -z) for x, z in r['pts']])
        if not ls.intersects(reach):
            continue
        part = ls.intersection(reach)
        geoms = [part] if part.geom_type == 'LineString' else [g for g in getattr(part, 'geoms', []) if g.geom_type == 'LineString']
        for g in geoms:
            out['roads'].append({'id': r['id'], 'kind': r['kind'], 'name': r.get('name'), 'width': r['width'],
                                 'covered': r.get('covered', False), 'pts': [loc(p) for p in g.coords]})
    for o in campus['buildings']:
        if o['id'] == b['id'] or not o['inside']:
            continue
        d = math.hypot(o['cx'] - b['cx'], o['cz'] - b['cz'])
        if d < 110 and (o.get('name') or o['area'] > 150):
            out['neighbours'].append({'id': o['id'], 'name': o.get('name'), 'kind': o['kind'], 'centre': loc((o['cx'], -o['cz'])), 'area': round(o['area'])})
    os.makedirs(os.path.join(ROOT, 'blender/footprints'), exist_ok=True)
    path = os.path.join(ROOT, 'blender/footprints', f'{hero_id}.json')
    json.dump(out, open(path, 'w'), indent=1)
    print(f"{b.get('name')} ({b['id']}, {b['kind']}): {out['size'][0]} x {out['size'][1]} m, angle {out['angle']} deg, base {b.get('base')}, "
          f"{len(lo)} outline points, {len(holes)} courtyards, {len(out['roads'])} road pieces nearby")
    print('wrote', path)
    print('hero.json:', json.dumps({'id': hero_id, 'glb': f'models/{hero_id}.glb', 'x': out['origin'][0], 'z': out['origin'][1],
                                     'angle': out['angle'], 'replaces': [b['id']]}))

if __name__ == '__main__':
    main()
