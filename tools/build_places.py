#!/usr/bin/env python3
"""Build public/data/places.json (the in-game list of named places).

Sources, later ones win:
  1. named buildings, POIs and pitches inside the campus from public/data/campus.json
  2. tools/places_curated.json  (hand-checked names, captions, radii, extra places, removals)

Run:  .venv/bin/python tools/build_places.py
"""
import json, re, os, math
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
campus = json.load(open(os.path.join(ROOT, 'public/data/campus.json')))

def slug(name):
    s = re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')
    s = re.sub(r'^(a|c|d)h_?(\d+)$', r'\1h\2', s)
    return s

CAT = {'hostel': 'hostel', 'mess': 'mess', 'lecture': 'academic', 'library': 'academic', 'dome': 'academic',
       'academic': 'academic', 'sports': 'sports', 'guest': 'landmark', 'food': 'food'}
places = {}
def put(pid, **kw):
    kw = {k: v for k, v in kw.items() if v is not None}
    places.setdefault(pid, {'id': pid}).update(kw)

for b in campus['buildings']:
    if not b['inside'] or not b.get('name'):
        continue
    pid = slug(b['name'])
    r = max(8.0, min(60.0, math.sqrt(b['area']) * 0.62))
    put(pid, name=b['name'], category=CAT.get(b['kind'], 'landmark'), x=round(b['cx'], 1), z=round(b['cz'], 1),
        radius=round(r, 1), osm=b['id'], confidence=0.9)
for a in campus['areas']:
    if not a['inside'] or not (a.get('name') or (a['kind'] == 'pitch' and a.get('sport'))):
        continue
    name = a.get('name') or (a['sport'].replace('_', ' ').title() + ' court')
    pid = slug(name)
    if pid in places:
        pid = pid + '_' + a['id'][-3:]
    put(pid, name=name, category='sports' if a['kind'] == 'pitch' else 'nature', x=round(a['cx'], 1), z=round(a['cz'], 1),
        radius=round(max(8.0, min(70.0, math.sqrt(a['area']) * 0.5)), 1), confidence=0.85)
for p in campus['pois']:
    if not p['inside'] or not p.get('name'):
        continue
    pid = slug(p['name'])
    if pid in places:
        continue
    cat = 'food' if p['kind'] in ('restaurant', 'cafe', 'fast_food', 'food_court', 'ice_cream') else \
          'shop' if p['kind'] in ('supermarket', 'convenience', 'hairdresser', 'laundry', 'stationery', 'bank', 'atm') else 'landmark'
    put(pid, name=p['name'], category=cat, x=round(p['x'], 1), z=round(p['z'], 1), radius=9.0, confidence=0.8)

cur_path = os.path.join(ROOT, 'tools/places_curated.json')
if os.path.exists(cur_path):
    cur = json.load(open(cur_path))
    for pid in cur.get('remove', []):
        places.pop(pid, None)
    for old, new in cur.get('rename', {}).items():
        if old in places:
            e = places.pop(old); e['id'] = new; places[new] = {**e, **places.get(new, {})}
    for e in cur.get('places', []):
        put(e['id'], **{k: v for k, v in e.items() if k != 'id'})

out = sorted(places.values(), key=lambda e: e['id'])
bad = [e['id'] for e in out if 'x' not in e or 'name' not in e]
if bad:
    raise SystemExit(f'places without a position or a name: {bad}')
json.dump({'places': out}, open(os.path.join(ROOT, 'public/data/places.json'), 'w'), ensure_ascii=False, indent=1)
print(f'{len(out)} places written')
for e in out:
    print(f"  {e['id']:28s} {e['category']:9s} {e['x']:8.1f} {e['z']:8.1f}  {e['name']}")
