"""Ground under the New Academic Block (blender/nab.py): the lower garden on the DLT side, the sunken plaza and the
level of the south wings. Edits public/data/height.bin and campus.json in place, always starting from the committed
state given with --from (a folder with the two untouched files), so it can be run again.

    python3 -I tools/patch_nab.py --from <folder>
"""
import array, json, math, os, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = sys.argv[sys.argv.index('--from') + 1]
OUT = os.path.join(ROOT, 'public/data')
OX, OZ, ANG, Y0 = 470.0, -44.0, 14.4, 72.7
ca, sa = math.cos(math.radians(ANG)), math.sin(math.radians(ANG))
local = lambda x, z: ((x - OX) * ca - (z - OZ) * sa, -(x - OX) * sa - (z - OZ) * ca)
world = lambda x, y: [round(OX + x * ca - y * sa, 2), round(OZ - x * sa - y * ca, 2)]
c = json.load(open(os.path.join(SRC, 'campus.json')))
t = c['terrain']
h = array.array('H'); h.frombytes(open(os.path.join(SRC, 'height.bin'), 'rb').read())
sm = lambda a, b, v: (lambda k: k * k * (3 - 2 * k))(max(0.0, min(1.0, (v - a) / (b - a))))
roads = [r for r in c['roads'] if not r['foot'] and r['kind'] != 'trunk']


def road(x, z):
    d = 1e9
    for r in roads:
        p = r['pts']
        for a, b in zip(p, p[1:]):
            L = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 or 1
            k = max(0, min(1, ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L))
            d = min(d, math.hypot(x - a[0] - k * (b[0] - a[0]), z - a[1] - k * (b[1] - a[1])) - r['width'] / 2)
    return d


def target(x, y):
    """height in the model's frame, and the distance outside the built area"""
    if y >= 12.5:
        z = -1.4 + (-3.6 + 1.4) * sm(12.5, 18.5, y)
        x0, x1, y1 = (-58, 66, 57) if y < 22 else (-54, 56, 57)
        return z, max(x0 - x, x - x1, y - y1, 0)
    inner = min(x + 38, 46 - x, y + 14)          # inside the court
    return (-0.15 - 1.25 * sm(-2.0, 1.5, inner)), max(-58 - x, x - 66, -32 - y, 0)


n = 0
for iz in range(t['nz']):
    wz = t['z0'] + iz * t['cell']
    if not -150 < wz < 60: continue
    for ix in range(t['nx']):
        wx = t['x0'] + ix * t['cell']
        if not 370 < wx < 580: continue
        x, y = local(wx, wz)
        z, d = target(x, y)
        fall = 9.0 if y < -32 else 5.0
        if d >= fall: continue
        w = 1 - sm(0.8, fall, d)
        if d > 0: w *= sm(0.6, 3.5, road(wx, wz))
        i = iz * t['nx'] + ix
        old = h[i] * t['scale'] + t['min']
        h[i] = max(0, round((old * (1 - w) + (Y0 + z) * w - t['min']) / t['scale'])); n += 1
open(os.path.join(OUT, 'height.bin'), 'wb').write(h.tobytes())
for b in c['buildings']:
    if b['id'] in ('w1257355123', 'w1257355126'): b['base'] = round(Y0 - 3.3, 2)
    if b['id'] in ('w1257355124', 'w1257355125'): b['base'] = Y0
ring = lambda x0, y0, x1, y1: [world(x0, y0), world(x1, y0), world(x1, y1), world(x0, y1)]
for i, r in (('x_nab_court', (-38, -14, 46, 17)), ('x_nab_garden', (-13, 17, 15, 57)), ('x_nab_pass', (-2.5, -36, 10.5, -14)), ('x_nab_way', (-5, 57, 3.6, 91))):
    o = ring(*r); ctr = world((r[0] + r[2]) / 2, (r[1] + r[3]) / 2)
    a = dict(next(a for a in c['areas'] if a['id'] == 'x_d_pv_w'))
    a.update(id=i, outer=o, holes=[], cx=ctr[0], cz=ctr[1], area=round((r[2] - r[0]) * (r[3] - r[1]), 1)); c['areas'].append(a)
R = dict(next(r for r in c['roads'] if r['id'] == 'x_d_lane'))
R.update(id='x_nab_n', name='NAB walk', width=3.0, pts=[world(-1.0, 94), world(-0.6, 74), world(1, 57)]); c['roads'].append(R)
R = dict(R); R.update(id='x_nab_s', pts=[world(4, -33), world(4, -46), world(2, -62)]); c['roads'].append(R)
open(os.path.join(OUT, 'campus.json'), 'w').write(json.dumps(c, separators=(',', ':'), ensure_ascii=True))
print('cells', n, 'south road end', world(2, -62), 'spine end', world(-1, 94))
