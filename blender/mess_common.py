"""Shared parts of the three mess halls (mess_a.py, mess_c.py, mess_d.py).

What the parts are based on (see research/raw):
  * official_ref/student_mess_interior.jpg      D-Mess hall, 360 degrees: yellow columns, brick piers, steel tables
  * frames/interiors/d_mess_*                   counters with ribbed tray rails, bakery case, basins, menu board on wheels
  * frames/interiors/a_mess_*, c_*              flat-ceilinged serving passage beside a trussed hall, easel board, drum bin
  * official_ref/drone_day_clean.jpg, refs/hostels/aerial_a_side_2009ish.jpg   the A and C roofs, dormers and verandah

Plan convention: the front (lawn / arrival side) looks along -Y, the kitchen is at +Y. Customers walk along
the counters from +X to -X. A model whose real front is the other way is built inside b.at((0, 0, 0), 180).

Many small colours share few materials: 'plaster_v|#hex' puts the colour in the vertices, so a whole kitchen
costs a handful of draw calls.

Markers for src/plugins/mess.plugin.ts besides the usual ones:
  MK_seatrow_*  one row of tables: L (length), step (chair spacing), off (seat distance from the table's axis)
  MK_well_*     an empty food tray: slot, w, d          (the plugin fills it with today's dish, or a lid)
  MK_station_*  where the customer stands for a slot: slot, order
  MK_panel_*    a printed or written surface: kind, w, h (drawn from one shared picture per mess)
  MK_mess_*     single spots: plates, return, desk, queue
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

F = 0.45                    # floor level above the pad

# ------------------------------------------------------------------ colours
WHITE_IN, CREAM_OUT, COPING = '#F1EEE4', '#EAE4D6', '#F4F1EA'
KOTA_A, KOTA_D = '#83826F', '#6F6C5E'
STEEL_D = '#8D9296'
GRANITE = '#1D1D20'
BLUE_CRATE = '#1F55B4'
MAROON = '#7A3F38'


def PL(c): return 'plaster_v|' + c      # painted masonry
def ME(c): return 'metal_v|' + c        # painted steel
def PN(c): return 'plain_v|' + c        # plastic, food, paper, wood trim
def TI(c): return 'tile_v|' + c         # glazed tiles
def ST(c): return 'stone_v|' + c        # stone floors
def RT(c): return 'rooftile_v|' + c     # roof tiles


class MB(Builder):
    """Builder with vertex-coloured materials: material names may be 'name|#hex'."""

    def __init__(self, name, chairs):
        super().__init__(name)
        self.paint = {}
        for n, rough in (('plaster_v', 0.9), ('metal_v', 0.5), ('tile_v', 0.4), ('stone_v', 0.36), ('rooftile_v', 0.85)):
            self._vmat(n, rough)
        self._vmat('plain_v', 0.55, two_sided=True)
        self.mat('metal_steel', '#92989B', rough=0.3, metal=0.8)
        self.mat('glass_pane', 'glass', alpha=0.2, two_sided=True)
        self.mat('emit_tube', 'tube', emit=2.2)
        self.mat('emit_warm', '#FFE3AE', emit=1.0)
        self.mat('metal_mirror', '#C3D2D6', rough=0.08, metal=0.6)
        self.mat('fan_white', '#DEDCD2', rough=0.6)
        self.mat('metal_door', '#6E4A3A', rough=0.5)
        self.mat('night_tube', 'tube', emit=1.6)
        for i, c in enumerate(chairs):
            self.mat(f'chair_{i}', c, rough=0.45, two_sided=True)
        self.rng = random.Random(7)
        self.seats = 0
        self.tables = 0
        self.nnpc = 0

    def _vmat(self, name, rough, two_sided=False):
        self.mat(name, '#FFFFFF', rough=rough, two_sided=two_sided)
        nt = self.mats[name].node_tree
        node = nt.nodes.new('ShaderNodeVertexColor')
        node.layer_name = 'Col'
        nt.links.new(node.outputs['Color'], nt.nodes.get('Principled BSDF').inputs['Base Color'])

    def _bucket(self, m):
        if '|' in m:
            m, col = m.split('|')
            bk = super()._bucket(m)
            marks = self.paint.setdefault((id(self.cur), m), [])
            rgba = hex_rgb(col)
            if not marks or marks[-1][1] != rgba:
                marks.append((len(bk[0]), rgba))
            return bk
        return super()._bucket(m)

    def finish(self):
        super().finish()
        for o in self.objs:
            base = 'ROOT' if o is self.root else o.name
            for mname in o.buckets:
                marks = self.paint.get((id(o), mname))
                ob = bpy.data.objects.get(f'{base}__{mname}')
                if not marks or ob is None:
                    continue
                me, n = ob.data, len(ob.data.vertices)
                if n != len(o.buckets[mname][0]):
                    raise RuntimeError(f'{base}__{mname}: vertices were merged, colours would shift')
                flat = []
                for k, (start, rgba) in enumerate(marks):
                    end = marks[k + 1][0] if k + 1 < len(marks) else n
                    flat.extend(rgba * (end - start))
                att = me.color_attributes.new(name='Col', type='BYTE_COLOR', domain='POINT')
                att.data.foreach_set('color', flat)
                me.color_attributes.active_color = att

    def person(self, loc, look, **extras):
        self.npc(f'p{self.nnpc}', loc, look, **extras)
        self.nnpc += 1

    def mark(self, type, name, loc, look, **extras):
        self.marker(type, name, loc, facing(look), **extras)

    def panel(self, name, loc, look, w, h, kind, **extras):
        """A printed or written surface, drawn by the plugin; readable from the side `look` points to."""
        self.marker('panel', name, loc, facing(look), kind=kind, w=float(w), h=float(h), **extras)


# ------------------------------------------------------------------ small geometry helpers
def bar(b, m, p, q, w, h):
    """Rectangular beam between two 3D points; w = horizontal width, h = depth."""
    P, Q = Vector(p), Vector(q)
    d = (Q - P)
    if d.length < 1e-6:
        return
    d.normalize()
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    up = side.cross(d).normalized()
    c = [side * sx * w / 2 + up * sz * h / 2 for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for i in range(4):
        j = (i + 1) % 4
        b.quad(m, P + c[i], P + c[j], Q + c[j], Q + c[i], face=c[i] + c[j])
    b.quad(m, *[P + k for k in c], face=-d)
    b.quad(m, *[Q + k for k in c], face=d)


def run(b, axis, at, lo, hi, z0, z1, m, t=0.23, ops=(), collide=True, name='w'):
    """Wall parallel to an axis. axis 'x': y = at, from x = lo to hi; axis 'y': x = at, from y = lo to hi.
    ops: dict(c=centre along the axis, w, z0, z1 (above F), kind='door'|'window'|'gap'). One collider per
    stretch between doors, however many windows it has."""
    f = z0
    o2 = [dict(s=o['c'] - o['w'] / 2 - lo, w=o['w'], z0=o.get('z0', 0.0) + F - f, z1=o['z1'] + F - f, kind=o.get('kind', 'door')) for o in ops]
    p, q = ((lo, at), (hi, at)) if axis == 'x' else ((at, lo), (at, hi))
    b.wall(m, p, q, z0, z1, t, openings=o2, collide=False)
    if not collide:
        return
    cur = lo
    gaps = sorted([o for o in ops if o.get('kind', 'door') != 'window'], key=lambda o: o['c'])
    for o in gaps + [None]:
        end = hi if o is None else o['c'] - o['w'] / 2
        if end - cur > 0.02:
            _colrun(b, axis, at, cur, end, z0, z1, t, name)
        if o is None:
            break
        cur = o['c'] + o['w'] / 2
        if F + o['z1'] < z1 - 0.05:
            _colrun(b, axis, at, o['c'] - o['w'] / 2, cur, F + o['z1'], z1, t, name + '_top')


def _colrun(b, axis, at, lo, hi, z0, z1, t, name):
    c, h = (lo + hi) / 2, (hi - lo) / 2
    if axis == 'x':
        b.collider_box((c, at, (z0 + z1) / 2), (h, t / 2, (z1 - z0) / 2), name=name)
    else:
        b.collider_box((at, c, (z0 + z1) / 2), (t / 2, h, (z1 - z0) / 2), name=name)


def skin(b, axis, at, lo, hi, z0, z1, m, ops=(), th=0.014):
    """Thin facing (tiles, dado paint) on a wall face: `at` is the face plane, th > 0 grows to the + side."""
    cuts = sorted((o['c'] - o['w'] / 2, o['c'] + o['w'] / 2, F + o.get('z0', 0.0), F + o['z1']) for o in ops)
    a0, a1 = min(at, at + th), max(at, at + th)

    def put(s, e, u, v):
        if e - s < 0.01 or v - u < 0.01:
            return
        if axis == 'x':
            b.box(m, (s, a0, u), (e, a1, v), skip='y' if th > 0 else 'Y')
        else:
            b.box(m, (a0, s, u), (a1, e, v), skip='x' if th > 0 else 'X')
    cur = lo
    for s, e, u, v in cuts:
        s, e = max(s, lo), min(e, hi)
        if e <= s:
            continue
        put(cur, s, z0, z1)
        put(s, e, z0, min(u, z1))
        put(s, e, max(v, z0), z1)
        cur = e
    put(cur, hi, z0, z1)


def windows(b, axis, at, ops, frame='#F3F1EA', mull=2, rail=None, grille=False, t=0.23):
    """Frames and glass for the 'window' openings of a wall."""
    for o in ops:
        if o.get('kind') != 'window':
            continue
        z0, z1 = F + o.get('z0', 0.0), F + o['z1']
        w = o['w']
        loc = (o['c'], at, 0) if axis == 'x' else (at, o['c'], 0)
        with b.at(loc, 0 if axis == 'x' else 90):
            b.window(ME(frame), 'glass_pane', (-w / 2, 0), 0, w, z0, z1, mullions=o.get('mull', mull))
            if rail:
                zr = z0 + (z1 - z0) * rail
                b.box(ME(frame), (-w / 2, -0.025, zr - 0.025), (w / 2, 0.025, zr + 0.025))
            if grille:
                n = max(2, int(w / 0.16))
                for i in range(1, n):
                    x = -w / 2 + w * i / n
                    b.box(ME(frame), (x - 0.006, 0.05, z0), (x + 0.006, 0.062, z1), skip='zZ')


def gable(b, half, z0, tan, wins=(), m=PL(CREAM_OUT), t=0.2, frame='#F3F1EA', inner=None):
    """Triangular wall standing on z0 over local x -half..half, facing local -Y, with real window openings.
    wins: (centre, width, sill, head) in local x and absolute z."""
    top = lambda x: z0 + (half - abs(x)) * tan
    xs = sorted({-half, 0.0, half, *[c - w / 2 for c, w, _, _ in wins], *[c + w / 2 for c, w, _, _ in wins]})
    for a, c in zip(xs, xs[1:]):
        mid = (a + c) / 2
        hit = next((w for w in wins if abs(mid - w[0]) < w[1] / 2), None)
        spans = [(z0, z0, top(a), top(c))] if not hit else [(z0, z0, hit[2], hit[2]), (hit[3], hit[3], top(a), top(c))]
        for u0, u1, v0, v1 in spans:
            b.poly(m, [(a, -t / 2, u0), (c, -t / 2, u1), (c, -t / 2, v1), (a, -t / 2, v0)], face=(0, -1, 0))
            b.poly(inner or m, [(a, t / 2, u0), (c, t / 2, u1), (c, t / 2, v1), (a, t / 2, v0)], face=(0, 1, 0))
    for c, w, s, h in wins:
        b.box(m, (c - w / 2 - 0.001, -t / 2, s - 0.03), (c + w / 2 + 0.001, t / 2, s))
        b.box(m, (c - w / 2, -t / 2, h), (c + w / 2, t / 2, h + 0.03))
        for x in (c - w / 2, c + w / 2):
            b.quad(m, (x, -t / 2, s), (x, t / 2, s), (x, t / 2, h), (x, -t / 2, h), face=(1 if x < c else -1, 0, 0))
        b.window(ME(frame), 'glass_pane', (c - w / 2, 0), 0, w, s, h, mullions=1)


def rake(b, half, z0, tan, y=0.0, w=0.32, h=0.26, over=0.3, m=PL(COPING)):
    """White coping along the two sloping edges of a gable (they stand proud of the tiles)."""
    zt = z0 + half * tan
    for s in (-1, 1):
        bar(b, m, (s * (half + over), y, z0 - over * tan + 0.06), (0, y, zt + 0.06), w, h)


def slope(b, m, x0, x1, ye, yr, ze, zr, notches=(), down=False, off=0.0):
    """One long roof plane from the eave (y = ye, z = ze) up to the ridge, with V notches where dormers sit.
    notches: (x centre, half width). down=True faces the room."""
    tan = (zr - ze) / abs(yr - ye)
    s = 1 if yr > ye else -1
    sl = math.hypot(1, tan)
    pts = [(x0, ye, ze)]
    for c, hw in sorted(notches):
        pts += [(c - hw, ye, ze), (c, ye + s * hw, ze + hw * tan), (c + hw, ye, ze)]
    pts += [(x1, ye, ze), (x1, yr, zr), (x0, yr, zr)]
    uv = [(p[0], abs(p[1] - ye) * sl) for p in pts]
    b.poly(m, [(p[0], p[1], p[2] - off) for p in pts], uv=uv, face=(0, -s, 1) if not down else (0, s, -1))


def dormer(b, m, c, hw, ye, yg, ze, tan, s, down=False, off=0.0):
    """The two planes of a cross gable: from its gable line y = yg back to the valleys. s = +1 when the main
    slope climbs towards +Y."""
    zd = ze + hw * tan
    sl = math.hypot(1, tan)
    for k in (-1, 1):
        pts = [(c + k * hw, yg, ze), (c, yg, zd), (c, ye + s * hw, zd)]
        if abs(yg - ye) > 1e-4:
            pts.append((c + k * hw, ye, ze))
        uv = [(p[1], (hw - abs(p[0] - c)) * sl) for p in pts]
        b.poly(m, [(p[0], p[1], p[2] - off) for p in pts], uv=uv, face=(k, 0, 1) if not down else (-k, 0, -1))


def small_gable_roof(b, x0, y0, x1, y1, z0, wall, tan, tile, wallc=CREAM_OUT, ridge='x', wins=3):
    """A gabled block standing on a flat roof (the kitchens): low walls, tiled slopes, white coping."""
    if ridge == 'y':
        with b.at((0, 0, 0), 90):
            return small_gable_roof(b, y0, -x1, y1, -x0, z0, wall, tan, tile, wallc, 'x', wins)
    ze, ym, hw = z0 + wall, (y0 + y1) / 2, (y1 - y0) / 2
    b.box(PL(wallc), (x0, y0, z0), (x1, y1, ze), skip='zZ')
    zr = ze + hw * tan
    ov = 0.35
    for ye in (y0 - ov, y1 + ov):
        slope(b, tile, x0 - 0.05, x1 + 0.05, ye, ym, ze - ov * tan + 0.05, zr + 0.05)
        b.quad(PL('#CFC7B8'), (x0, ye, ze - ov * tan + 0.02), (x1, ye, ze - ov * tan + 0.02), (x1, ym, zr + 0.02), (x0, ym, zr + 0.02), face=(0, 0, -1))
    for x, rot in ((x0, -90), (x1, 90)):
        with b.at((x, ym, 0), rot):
            ws = [(k * 0.95, 0.6, ze + 0.25, ze + 0.25 + (hw - abs(k) * 0.95 - 0.3) * tan * 0.62) for k in range(-(wins // 2), wins // 2 + 1)] if wins else []
            gable(b, hw, ze, tan, ws)
            rake(b, hw, ze, tan)
    b.collider_box(((x0 + x1) / 2, ym, (z0 + zr) / 2), ((x1 - x0) / 2, hw * 0.6, (zr - z0) / 2), name='kroof')


def mass(b, ring, z1, col, parapet=0.35, roof='#CFCAC0', band=None, name='mass', open_y=None):
    """Plain walls along an outline (counter-clockwise), with a flat roof and a parapet."""
    n = len(ring)
    for i in range(n):
        (ax, ay), (cx, cy) = ring[i], ring[(i + 1) % n]
        nx, ny = cy - ay, -(cx - ax)
        # the side that touches the hall stays open below the roof: the hatches look into the kitchen
        zb = z1 if open_y is not None and abs(ay - open_y) < 0.3 and abs(cy - open_y) < 0.3 else -0.3
        b.quad(PL(col), (ax, ay, zb), (cx, cy, zb), (cx, cy, z1 + parapet), (ax, ay, z1 + parapet), face=(nx, ny, 0))
        L = math.hypot(cx - ax, cy - ay)
        ang = math.degrees(math.atan2(cy - ay, cx - ax))
        with b.at(((ax + cx) / 2, (ay + cy) / 2, 0), ang):
            b.box(PL(COPING), (-L / 2 - 0.08, -0.08, z1 + parapet), (L / 2 + 0.08, 0.2, z1 + parapet + 0.09))
            b.quad(PL(col), (-L / 2, 0.18, z1), (L / 2, 0.18, z1), (L / 2, 0.18, z1 + parapet), (-L / 2, 0.18, z1 + parapet), face=(0, 1, 0))
            if band and zb < 0:
                b.box(PL(band), (-L / 2 - 0.012, -0.014, 0.0), (L / 2 + 0.012, 0.0, 0.9), skip='Y')
            b.collider_box((0, 0.15, (z1 + parapet) / 2), (L / 2, 0.15, (z1 + parapet) / 2 + 0.3), name=name)
    b.poly(PL(roof), [(x, y, z1) for x, y in ring], face=(0, 0, 1))


def kitchen_windows(b, spots, frame='#F3F1EA'):
    """(x, y, look, w) small ventilator windows with a sunshade, on blind outside walls."""
    for x, y, look, w in spots:
        with b.at((x, y, 0), facing(look)):
            b.box(ME(frame), (-w / 2 - 0.05, -0.04, F + 1.25), (w / 2 + 0.05, 0.02, F + 2.45), skip='Y')
            b.quad(PN('#3C4B52'), (-w / 2, -0.045, F + 1.3), (w / 2, -0.045, F + 1.3), (w / 2, -0.045, F + 2.4), (-w / 2, -0.045, F + 2.4), face=(0, -1, 0))
            for i in range(1, 3):
                xx = -w / 2 + w * i / 3
                b.box(ME(frame), (xx - 0.02, -0.06, F + 1.3), (xx + 0.02, -0.04, F + 2.4), skip='YzZ')
            b.box(PL(COPING), (-w / 2 - 0.2, -0.5, F + 2.6), (w / 2 + 0.2, 0.02, F + 2.68))


def tank(b, x, y, z, r=0.55, h=1.15):
    b.cyl(PN('#232326'), (x, y), r, z, z + h * 0.86, 12, cap=False)
    b.cyl(PN('#232326'), (x, y), r, z + h * 0.86, z + h, 12, r_top=r * 0.45)
    for k in (0.3, 0.6):
        b.cyl(PN('#2E2E32'), (x, y), r + 0.02, z + h * k, z + h * k + 0.05, 12, cap=False)


# ------------------------------------------------------------------ furniture
def chair(b, x, y, z, look, m='chair_0'):
    """Moulded plastic armchair (54 triangles): there are hundreds of them. Faces `look`."""
    with b.at((x, y, z), look - 90):
        b.box(m, (-0.215, -0.2, 0.40), (0.215, 0.215, 0.428), skip='z')
        q = b.quad
        # moulded back: two wings, a panel with three thin slots, a rounded top band; it leans back a little
        q(m, (-0.235, -0.06, 0.42), (-0.165, -0.2, 0.42), (-0.17, -0.268, 0.79), (-0.225, -0.15, 0.72))
        q(m, (0.165, -0.2, 0.42), (0.235, -0.06, 0.42), (0.225, -0.15, 0.72), (0.17, -0.268, 0.79))
        for sx in (-0.128, -0.0435, 0.0435, 0.128):
            q(m, (sx - 0.037, -0.2, 0.42), (sx + 0.037, -0.2, 0.42), (sx + 0.034, -0.258, 0.72), (sx - 0.034, -0.258, 0.72))
        q(m, (-0.17, -0.257, 0.715), (0.17, -0.257, 0.715), (0.17, -0.27, 0.79), (-0.17, -0.27, 0.79))
        q(m, (-0.17, -0.27, 0.79), (0.17, -0.27, 0.79), (0.1, -0.282, 0.835), (-0.1, -0.282, 0.835))
        for s in (-1, 1):
            q(m, (s * 0.2, -0.14, 0.655), (s * 0.262, -0.12, 0.655), (s * 0.275, 0.13, 0.635), (s * 0.215, 0.15, 0.635))
            q(m, (s * 0.215, 0.15, 0.635), (s * 0.275, 0.13, 0.635), (s * 0.262, 0.2, 0.56), (s * 0.215, 0.2, 0.56))
            # legs: folded plastic, two faces each; the front ones run up into the arm rest
            for (lx, ly, top) in ((s * 0.24, 0.195, 0.58), (s * 0.215, -0.2, 0.42)):
                q(m, (lx - 0.018, ly + 0.012, 0), (lx + 0.018, ly + 0.012, 0), (lx + 0.028, ly, top), (lx - 0.028, ly, top))
                q(m, (lx + s * 0.018, ly - 0.03, 0), (lx + s * 0.018, ly + 0.012, 0), (lx + s * 0.028, ly, top), (lx + s * 0.028, ly - 0.06, top))


def table(b, x, y, z, L, w=0.8, h=0.75, m='metal_steel'):
    """Steel-topped table on a tube frame, long axis along X."""
    x0, x1, y0, y1 = x - L / 2, x + L / 2, y - w / 2, y + w / 2
    b.box(m, (x0 + 0.008, y0, z + h - 0.035), (x1 - 0.008, y1, z + h))
    g = ME(STEEL_D)
    for lx in (x0 + 0.1, x1 - 0.1):
        for ly in (y0 + 0.07, y1 - 0.07):
            b.box(g, (lx - 0.02, ly - 0.02, z), (lx + 0.02, ly + 0.02, z + h - 0.035), skip='zZ')
        b.box(g, (lx - 0.015, y0 + 0.07, z + 0.14), (lx + 0.015, y1 - 0.07, z + 0.17), skip='yY')
    b.box(g, (x0 + 0.1, y - 0.015, z + 0.14), (x1 - 0.1, y + 0.015, z + 0.17), skip='xX')
    b.tables += 1


def seat_row(b, name, x0, x1, y, L=2.4, w=0.8, mix=0.0, gaps=(), npcs=(), seats=()):
    """Tables end to end from x0 to x1 with chairs on both sides.
    gaps: chair indexes (side, i) left out; npcs: (side, i, line) someone eats there; seats: extra MK_seat spots."""
    n = int(round((x1 - x0) / L))
    step = L / 4
    off = w / 2 + 0.27
    cx = (x0 + x1) / 2
    for i in range(n):
        table(b, x0 + (i + 0.5) * L, y, F, L, w)
    k = n * 4
    taken = {(s, i) for s, i, _ in npcs}
    for s in (-1, 1):
        for i in range(k):
            if (s, i) in gaps:
                continue
            x = x0 + (i + 0.5) * step
            busy = (s, i) in taken
            j = b.rng.uniform(-0.012, 0.012), b.rng.uniform(-0.02, 0.05), b.rng.uniform(-4, 4)
            chair(b, x + j[0], y + s * (off + (0.05 if busy else j[1])), F, (-90 if s > 0 else 90) + (0 if busy else j[2]),
                  'chair_1' if b.rng.random() < mix else 'chair_0')
            b.seats += 1
    b.collider_box((cx, y, F + 0.375), ((x1 - x0) / 2, w / 2, 0.375), name='tables')
    b.collider_box((cx, y, F + 0.22), ((x1 - x0) / 2, off + 0.24, 0.22), name='chairs')
    b.mark('seatrow', name, (cx, y, F), 90, L=float(x1 - x0), step=float(step), off=float(off),
           gaps=','.join(f'{s}:{i}' for s, i in gaps), busy=','.join(f'{s}:{i}' for s, i in taken))
    for s, i, line in npcs:
        ex = dict(role='student', pose='sit', when='meal')
        if line:
            ex['line'] = line
        b.person((x0 + (i + 0.5) * step, y + s * (off + 0.05), F), -90 if s > 0 else 90, **ex)
    for s, i in seats:
        b.seat(f'{name}_{"a" if s < 0 else "b"}{i}', (x0 + (i + 0.5) * step, y + s * off, F + 0.43), -90 if s > 0 else 90)


def stack_plates(b, x, y, z, n=5, r=0.165):
    """A pile of rounded steel compartment plates."""
    h = 0.0
    for i in range(n):
        d = 0.045 + b.rng.random() * 0.01
        b.cyl('metal_steel', (x + b.rng.uniform(-.006, .006), y), r - 0.02, z + h, z + h + d * 0.55, 10, cap=False)
        b.cyl(ME('#DDE1E3'), (x, y), r, z + h + d * 0.55, z + h + d, 10, cap=(i == n - 1))
        h += d
    return h


def tumblers(b, x0, y0, nx, ny, z, pitch=0.085):
    for i in range(nx):
        for j in range(ny):
            b.cyl('metal_steel', (x0 + i * pitch, y0 + j * pitch), 0.028, z, z + 0.105, 6, r_top=0.035)


def rails(b, L, y=-0.4, z=0.84, n=4, gap=0.085):
    """The ribbed tray slide in front of a counter."""
    for i in range(n):
        b.tube('metal_steel', (-L / 2, y - i * gap, z), (L / 2, y - i * gap, z), 0.02, 6)
    for x in (-L / 2 + 0.12, 0, L / 2 - 0.12):
        b.box(ME(STEEL_D), (x - 0.02, y - (n - 1) * gap - 0.03, z - 0.05), (x + 0.02, y + 0.06, z - 0.018))


def counter_body(b, L, d=0.72, h=0.86, ribs=True):
    y0, y1 = -d / 2, d / 2
    b.box('metal_steel', (-L / 2, y0, 0.12), (L / 2, y1, h - 0.04), skip='zZ')
    b.box(ME('#4A4D50'), (-L / 2 + 0.05, y0 + 0.04, 0.0), (L / 2 - 0.05, y1 - 0.04, 0.12), skip='zZ')
    if ribs:
        for i in range(6):
            z = 0.22 + i * 0.09
            b.box(ME(STEEL_D), (-L / 2 + 0.06, y0 - 0.006, z), (L / 2 - 0.06, y0, z + 0.02), skip='Y')


def guard(b, L, y0=-0.3, z0=0.86, top=1.32, light=True):
    """Sneeze guard: steel posts, a sloping pane, a shelf with a strip light under it."""
    for x in (-L / 2 + 0.06, L / 2 - 0.06):
        b.tube('metal_steel', (x, y0 + 0.25, z0), (x, y0 + 0.25, top), 0.018, 6)
        b.tube('metal_steel', (x, y0 + 0.25, top - 0.02), (x, y0 - 0.02, top - 0.17), 0.012, 4)
    b.box('metal_steel', (-L / 2, y0 + 0.12, top), (L / 2, y0 + 0.5, top + 0.025))
    b.quad('glass_pane', (-L / 2 + 0.05, y0 - 0.03, top - 0.2), (L / 2 - 0.05, y0 - 0.03, top - 0.2), (L / 2 - 0.05, y0 + 0.13, top), (-L / 2 + 0.05, y0 + 0.13, top))
    if light:
        b.box('emit_warm', (-L / 2 + 0.2, y0 + 0.28, top - 0.03), (L / 2 - 0.2, y0 + 0.32, top - 0.001), skip='Z')


def bain(b, x, y, wells, L=2.45, order=0, warm=True, info=None, name='c'):
    """Bain-marie counter, customer side towards -Y. wells: [(slot, width)], laid out from +X to -X (the way
    people walk). Each well gets a marker for the food, a label card and a station for the customer."""
    d, h, wd = 0.72, 0.86, 0.5
    with b.at((x, y, F)):
        counter_body(b, L, d, h)
        n = len(wells)
        ws = [w for _, w in wells]
        gap = (L - sum(ws)) / (n + 1)
        y0, y1 = -d / 2, d / 2
        ya, yb = -wd / 2 + 0.02, wd / 2 + 0.02
        st = 'metal_steel'
        b.box(st, (-L / 2, y0, h - 0.04), (L / 2, ya, h))
        b.box(st, (-L / 2, yb, h - 0.04), (L / 2, y1, h))
        cur = L / 2
        for i, (slot, w) in enumerate(wells):
            xr = cur - gap
            xl = xr - w
            b.box(st, (xr, ya, h - 0.04), (cur, yb, h), skip='yY')
            zf = h - 0.14
            b.quad(ME('#A9AEB2'), (xl, ya, zf), (xr, ya, zf), (xr, yb, zf), (xl, yb, zf), face=(0, 0, 1))
            for p, q, f in (((xl, ya), (xr, ya), (0, 1, 0)), ((xl, yb), (xr, yb), (0, -1, 0)), ((xl, ya), (xl, yb), (1, 0, 0)), ((xr, ya), (xr, yb), (-1, 0, 0))):
                b.quad(ME('#8F9599'), (p[0], p[1], zf), (q[0], q[1], zf), (q[0], q[1], h), (p[0], p[1], h), face=f)
            # rolled rim
            for (u0, v0, u1, v1) in ((xl - .015, ya - .015, xr + .015, ya + .012), (xl - .015, yb - .012, xr + .015, yb + .015), (xl - .015, ya, xl + .012, yb), (xr - .012, ya, xr + .015, yb)):
                b.box(ME('#E4E7E9'), (u0, v0, h), (u1, v1, h + 0.012), skip='z')
            xc = (xl + xr) / 2
            b.mark('well', slot, (xc, 0.02, h - 0.02), -90, slot=slot, w=float(w - 0.03), d=float(wd - 0.03), depth=0.12)
            b.panel(f'label_{slot}', (xc, -0.19, 1.42), -90, 0.46, 0.142, 'label', slot=slot)
            b.mark('station', slot, (xc, -1.05, 0), 90, slot=slot, order=order + i)
            cur = xl
        b.box(st, (-L / 2, ya, h - 0.04), (cur, yb, h), skip='yY')
        guard(b, L, light=warm)
        rails(b, L)
        b.collider_box((0, -0.17, 0.66), (L / 2, 0.54, 0.66), name='counter')
        if info:
            b.mark('info', name, (0, -0.45, 1.0), -90, title=info[0], text=info[1])


def flat_counter(b, x, y, L=1.6, slot=None, order=0, info=None, name='f', what='roti'):
    """Plain steel counter with a tray rail. what: 'roti' = hot case with a basket in front, 'urns' = tea and milk urns."""
    h = 0.86
    with b.at((x, y, F)):
        counter_body(b, L)
        b.box('metal_steel', (-L / 2, -0.36, h - 0.04), (L / 2, 0.36, h))
        rails(b, L)
        b.collider_box((0, -0.17, 0.66), (L / 2, 0.54, 0.66), name='counter')
        if what == 'roti':
            # roti hot case: steel cabinet with a lit glass front, a cloth-lined tray before it
            b.box('metal_steel', (-0.62, -0.02, h), (0.62, 0.34, h + 0.5), skip='yz')
            b.box(ME('#6E4A2A'), (-0.58, 0.24, h + 0.03), (0.58, 0.3, h + 0.46))
            b.box('emit_warm', (-0.55, 0.1, h + 0.455), (0.55, 0.14, h + 0.475), skip='Z')
            b.quad('glass_pane', (-0.6, -0.02, h + 0.02), (0.6, -0.02, h + 0.02), (0.6, -0.02, h + 0.48), (-0.6, -0.02, h + 0.48))
            for zs in (0.02, 0.18, 0.33):
                b.box(ME('#B7BBBE'), (-0.58, 0.0, h + zs), (0.58, 0.24, h + zs + 0.012))
                for k in range(4):
                    xx = -0.42 + k * 0.28
                    b.cyl(PN('#E2C08A'), (xx, 0.12), 0.095, h + zs + 0.012, h + zs + 0.07, 9)
            b.mark('well', slot, (0, -0.19, h + 0.012), -90, slot=slot, w=0.9, d=0.27, depth=0.0)
            b.box(ME('#D5D9DB'), (-0.48, -0.34, h), (0.48, -0.04, h + 0.012))
        elif what == 'urns':
            for k, xx in enumerate((0.48, 0.0, -0.48)):
                b.cyl('metal_steel', (xx, 0.08), 0.17, h + 0.06, h + 0.5, 12, cap=False)
                b.cyl(ME('#DDE1E3'), (xx, 0.08), 0.175, h + 0.5, h + 0.55, 12, r_top=0.05)
                b.cyl(ME('#2A2B2E'), (xx, 0.08), 0.12, h, h + 0.06, 8)
                b.tube(ME('#2A2B2E'), (xx, -0.08, h + 0.13), (xx, -0.18, h + 0.13), 0.014, 5)
                b.tube(ME('#C33A2E' if k == 0 else '#2A2B2E'), (xx, -0.15, h + 0.13), (xx, -0.15, h + 0.17), 0.018, 5)
            b.mark('well', slot, (0, 0.08, h + 0.3), -90, slot=slot, w=1.2, d=0.3, depth=-1.0)
            tumblers(b, -L / 2 + 0.06, -0.3, 5, 2, h)
        if slot:
            b.panel(f'label_{slot}', (0, -0.03, h + 0.58) if what == 'roti' else (0, -0.105, h + 0.34), -90, 0.46, 0.142, 'label', slot=slot)
            b.mark('station', slot, (0, -1.05, 0), 90, slot=slot, order=order)
        if info:
            b.mark('info', name, (0, -0.45, 1.0), -90, title=info[0], text=info[1])


def plate_table(b, x, y, L=1.9):
    """Where the queue begins: piles of plates, a big tray heaped with loose spoons, a tray of bowls."""
    with b.at((x, y, 0)):
        table(b, 0, 0, F, L, 0.72, 0.8)
        z = F + 0.8
        for i, xx in enumerate((L / 2 - 0.22, L / 2 - 0.58)):
            for yy in (-0.17, 0.18):
                stack_plates(b, xx, yy, z, 5 if (i + (yy > 0)) % 2 else 6)
        # spoon tray
        tx0, tx1 = -L / 2 + 0.1, 0.05
        b.box('metal_steel', (tx0, -0.28, z), (tx1, 0.28, z + 0.02))
        for (p0, p1) in (((tx0, -0.28), (tx1, -0.265)), ((tx0, 0.265), (tx1, 0.28)), ((tx0, -0.28), (tx0 + 0.015, 0.28)), ((tx1 - 0.015, -0.28), (tx1, 0.28))):
            b.box('metal_steel', (p0[0], p0[1], z + 0.02), (p1[0], p1[1], z + 0.09), skip='z')
        r = b.rng
        for i in range(70):
            cx, cy = r.uniform(tx0 + 0.12, tx1 - 0.12), r.gauss(0, 0.1)
            cy = max(-0.19, min(0.19, cy))
            a = r.uniform(0, 180)
            zz = z + 0.03 + 0.055 * max(0, 1 - abs(cy) / 0.22) * r.random() + 0.02 * r.random()
            with b.at((cx, cy, zz), a):
                c = ME('#E6E9EA') if i % 3 else ME('#A3A9AD')
                b.quad(c, (-0.09, -0.006, 0), (0.02, -0.006, 0.008), (0.02, 0.006, 0.008), (-0.09, 0.006, 0), face=(0, 0, 1))
                b.poly(c, [(0.02, -0.006, 0.008), (0.045, -0.019, 0.004), (0.078, -0.012, 0.002), (0.078, 0.012, 0.002), (0.045, 0.019, 0.004), (0.02, 0.006, 0.008)], face=(0, 0, 1))
        b.collider_box((0, 0, F + 0.5), (L / 2, 0.37, 0.5), name='plates')
        b.mark('mess', 'plates', (L / 2 - 0.4, -0.95, F), 90)
        b.mark('prop', 'plates0', (L / 2 - 0.4, 0.0, z + 0.36), 90, kind='plate')


def water_point(b, x, y, look):
    """Steel water cooler with three taps and a grid, and a table of upturned tumblers and jugs."""
    with b.at((x, y, F), facing(look)):
        b.box('metal_steel', (-0.45, -0.28, 0.1), (0.45, 0.28, 1.45), skip='z')
        b.box(ME('#3A3D40'), (-0.42, -0.25, 0), (0.42, 0.25, 0.1), skip='zZ')
        b.box(ME('#6E7377'), (-0.4, -0.29, 0.82), (0.4, -0.28, 1.1), skip='Y')
        b.box('metal_steel', (-0.42, -0.46, 0.68), (0.42, -0.28, 0.72))
        for k in (-0.24, 0, 0.24):
            b.tube(ME('#D8DCDE'), (k, -0.29, 1.0), (k, -0.39, 1.0), 0.013, 5)
            b.tube(ME('#1F55B4' if k < 0.2 else '#C33A2E'), (k, -0.385, 1.0), (k, -0.385, 0.94), 0.016, 5)
        b.panel(f'water{b._uid("w")}', (0, -0.292, 1.28), -90, 0.56, 0.17, 'water')
        b.collider_box((0, -0.06, 0.72), (0.45, 0.36, 0.72), name='cooler')
        # tumbler table beside it
        with b.at((1.25, 0, 0)):
            b.box('metal_steel', (-0.6, -0.32, 0.77), (0.6, 0.3, 0.8))
            for sx in (-0.54, 0.54):
                for sy in (-0.27, 0.25):
                    b.box(ME(STEEL_D), (sx - 0.02, sy - 0.02, 0), (sx + 0.02, sy + 0.02, 0.77), skip='zZ')
            tumblers(b, -0.53, -0.26, 8, 5, 0.8)
            for k in (0.33, 0.5):
                b.cyl('metal_steel', (k - 0.05, 0.02), 0.075, 0.8, 1.0, 10, r_top=0.06)
                b.tube('metal_steel', (k + 0.02, 0.02, 0.98), (k + 0.045, 0.02, 0.86), 0.008, 4)
            b.collider_box((0, 0, 0.45), (0.6, 0.32, 0.45), name='glasses')
            b.mark('prop', f'glass{b._uid("g")}', (-0.1, -0.15, 0.93), 90, kind='glass')
        b.mark('sound', f'water{b._uid("ws")}', (0, -0.3, 1.0), 0, kind='tap', radius=5.0)


def basins(b, x, y, look, n=4, frame='#A9774B', pitch=1.05, name='wash', soap=True, rolled=True):
    """Hand-wash: black stone counter, square white basins, taps, one framed mirror over each basin."""
    L = n * pitch
    with b.at((x, y, F), facing(look)):
        G = PN(GRANITE)
        b.box(G, (-L / 2, -0.56, 0.80), (L / 2, -0.44, 0.84))
        b.box(G, (-L / 2, -0.12, 0.80), (L / 2, 0.0, 0.84))
        b.box(G, (-L / 2, -0.575, 0.70), (L / 2, -0.555, 0.84))
        cur = -L / 2
        for i in range(n):
            c = -L / 2 + (i + 0.5) * pitch
            b.box(G, (cur, -0.44, 0.80), (c - 0.25, -0.12, 0.84), skip='yY')
            cur = c + 0.25
            W = PN('#F5F6F4')
            zf = 0.68
            b.quad(W, (c - 0.2, -0.4, zf), (c + 0.2, -0.4, zf), (c + 0.2, -0.16, zf), (c - 0.2, -0.16, zf), face=(0, 0, 1))
            for p, q, pp, qq in (((-.25, -.44), (.25, -.44), (-.2, -.4), (.2, -.4)), ((.25, -.12), (-.25, -.12), (.2, -.16), (-.2, -.16)),
                                 ((-.25, -.12), (-.25, -.44), (-.2, -.16), (-.2, -.4)), ((.25, -.44), (.25, -.12), (.2, -.4), (.2, -.16))):
                b.quad(W, (c + p[0], p[1], 0.835), (c + q[0], q[1], 0.835), (c + qq[0], qq[1], zf), (c + pp[0], pp[1], zf), face=(-p[0] - q[0], -(p[1] + q[1] + .56), 0.3))
            b.cyl(PN('#50555A'), (c, -0.28), 0.025, zf, zf + 0.004, 8)
            # tap and waste pipe
            b.cyl(ME('#D8DCDE'), (c, -0.07), 0.018, 0.84, 0.97, 6)
            b.tube(ME('#D8DCDE'), (c, -0.07, 0.955), (c, -0.2, 0.935), 0.013, 5)
            b.box(ME('#D8DCDE'), (c - 0.012, -0.09, 0.97), (c + 0.012, -0.03, 0.99))
            b.tube(ME('#B9BEC2'), (c, -0.28, 0.68), (c, -0.28, 0.44), 0.022, 6)
            b.tube(ME('#B9BEC2'), (c, -0.28, 0.45), (c, -0.02, 0.45), 0.018, 6)
            # mirror
            mw, mz0, mz1 = 0.5, 1.12, 1.9
            fr = PN(frame)
            b.box(fr, (c - mw / 2, -0.03, mz0), (c + mw / 2, 0.0, mz0 + 0.04)); b.box(fr, (c - mw / 2, -0.03, mz1 - 0.04), (c + mw / 2, 0.0, mz1))
            b.box(fr, (c - mw / 2, -0.03, mz0), (c - mw / 2 + 0.04, 0.0, mz1)); b.box(fr, (c + mw / 2 - 0.04, -0.03, mz0), (c + mw / 2, 0.0, mz1))
            b.quad('metal_mirror', (c - mw / 2 + .04, -0.014, mz0 + .04), (c + mw / 2 - .04, -0.014, mz0 + .04), (c + mw / 2 - .04, -0.014, mz1 - .04), (c - mw / 2 + .04, -0.014, mz1 - .04), face=(0, -1, 0))
            if soap and i < n - 1:
                sx = c + pitch / 2
                b.cyl(PN('#E8C74A' if i % 2 == 0 else '#E3E0DA'), (sx, -0.14), 0.03, 0.84, 0.95, 8)
                b.cyl(PN('#D9534A' if i % 2 else '#F4F2EC'), (sx, -0.14), 0.012, 0.95, 0.99, 6)
        b.box(G, (cur, -0.44, 0.80), (L / 2, -0.12, 0.84), skip='yY')
        for bx in [(-L / 2 + 0.06)] + [(-L / 2 + i * pitch) for i in range(1, n)] + [L / 2 - 0.06]:
            b.poly(G, [(bx, -0.5, 0.8), (bx, -0.01, 0.8), (bx, -0.01, 0.52)]); b.box(G, (bx - 0.02, -0.5, 0.74), (bx + 0.02, 0, 0.8))
        b.collider_box((0, -0.29, 0.5), (L / 2, 0.29, 0.5), name='basin')
        for i in range(n):
            c = -L / 2 + (i + 0.5) * pitch
            b.mark('mess', f'{name}{i}', (c, -0.95, 0), 90, use='wash')
        b.mark('sound', f'{name}', (0, -0.3, 1.0), 0, kind='tap', radius=7.0)
        b.panel(f'{name}_sign', (0, -0.012, 2.12), -90, 0.62, 0.2, 'wash')


def drum_bin(b, x, y, look, label='dry'):
    """Steel drum with a paper label (DRY GARBAGE)."""
    b.cyl('metal_steel', (x, y), 0.31, F, F + 0.78, 14, cap=False)
    b.cyl(ME('#E1E4E6'), (x, y), 0.325, F + 0.76, F + 0.8, 14, cap=False)
    b.cyl(PN('#26282B'), (x, y), 0.29, F + 0.5, F + 0.55, 12)
    b.cyl(ME('#6E7377'), (x, y), 0.3, F + 0.55, F + 0.78, 14, cap=False)
    b.collider_cyl((x, y, F + 0.4), 0.32, 0.4, name='bin')
    a = math.radians(look)
    b.panel(f'bin{b._uid("bin")}', (x + math.cos(a) * 0.318, y + math.sin(a) * 0.318, F + 0.5), look, 0.36, 0.24, label)


def pedal_bin(b, x, y, col='#1E9A78', h=0.62, r=0.2):
    b.cyl(PN(col), (x, y), r * 0.86, F, F + h, 10, r_top=r)
    b.cyl(PN(col), (x, y), r + 0.015, F + h, F + h + 0.05, 10, r_top=r * 0.7)
    b.collider_cyl((x, y, F + h / 2), r, h / 2, name='bin')


def crates(b, x, y, n=4, cols=2, col=BLUE_CRATE, trolley=False):
    z = F + (0.16 if trolley else 0)
    for c in range(cols):
        for i in range(n):
            z0 = z + i * 0.3
            x0 = x + (c - cols / 2) * 0.46
            b.box(PN(col), (x0 + 0.01, y - 0.29, z0), (x0 + 0.45, y + 0.29, z0 + 0.275), skip='zZ' if i < n - 1 else 'z')
            b.box(PN('#2C68CC'), (x0, y - 0.3, z0 + 0.235), (x0 + 0.46, y + 0.3, z0 + 0.275), skip='zZ' if i < n - 1 else 'z')
    if trolley:
        b.box(ME(STEEL_D), (x - 0.48, y - 0.31, F + 0.12), (x + 0.48, y + 0.31, F + 0.155))
        for sx in (-0.4, 0.4):
            for sy in (-0.24, 0.24):
                b.cyl(PN('#26282B'), (x + sx, y + sy), 0.05, F, F + 0.11, 8)
        b.tube('metal_steel', (x + 0.5, y - 0.28, F + 0.14), (x + 0.56, y - 0.28, F + 1.0), 0.015, 5)
        b.tube('metal_steel', (x + 0.5, y + 0.28, F + 0.14), (x + 0.56, y + 0.28, F + 1.0), 0.015, 5)
        b.tube('metal_steel', (x + 0.56, y - 0.28, F + 1.0), (x + 0.56, y + 0.28, F + 1.0), 0.015, 5)
    b.collider_box((x, y, F + 0.16 * trolley + n * 0.15), (cols * 0.24, 0.31, n * 0.15), name='crates')


def fridge(b, x, y, look, col='#1557B0', head='cola_b', w=0.72, d=0.66, h=2.02):
    """Upright glass-door drinks fridge."""
    with b.at((x, y, F), facing(look)):
        b.box(PN(col), (-w / 2, -d / 2 + 0.03, 0.05), (w / 2, d / 2, h), skip='z')
        b.box(PN('#17181B'), (-w / 2 + 0.03, -d / 2, 0.16), (w / 2 - 0.03, -d / 2 + 0.03, h - 0.26))
        b.quad('emit_warm', (-w / 2 + 0.07, -d / 2 - 0.004, 0.22), (w / 2 - 0.07, -d / 2 - 0.004, 0.22), (w / 2 - 0.07, -d / 2 - 0.004, h - 0.32), (-w / 2 + 0.07, -d / 2 - 0.004, h - 0.32), face=(0, -1, 0))
        cols = ['#C22A2A', '#1B4FA8', '#E3862B', '#3F9A4B', '#F0E3C4', '#6B2D1D']
        for r in range(5):
            z = 0.24 + r * 0.29
            b.box(ME('#D5D9DB'), (-w / 2 + 0.07, -d / 2 - 0.02, z - 0.012), (w / 2 - 0.07, -d / 2 - 0.004, z), skip='Y')
            for k in range(7):
                xx = -w / 2 + 0.12 + k * (w - 0.24) / 6
                c = PN(cols[(r * 2 + k // 2) % 6])
                b.box(c, (xx - 0.03, -d / 2 - 0.016, z), (xx + 0.03, -d / 2 - 0.005, z + 0.16), skip='Yz')
                b.box(PN('#F3F1EA'), (xx - 0.012, -d / 2 - 0.014, z + 0.16), (xx + 0.012, -d / 2 - 0.006, z + 0.2), skip='Yz')
        b.box(ME('#C9CDD0'), (w / 2 - 0.1, -d / 2 - 0.05, 0.8), (w / 2 - 0.075, -d / 2 - 0.02, 1.25))
        b.panel(f'fridge{b._uid("fr")}', (0, -d / 2 + 0.024, h - 0.125), -90, w - 0.04, 0.2, head)
        b.collider_box((0, 0, h / 2), (w / 2, d / 2 + 0.02, h / 2), name='fridge')


def freezer(b, x, y, look, body='#4B2A78', w=1.35, head='icecream', top='#E9ECEE'):
    """Chest freezer for ice cream."""
    with b.at((x, y, F), facing(look)):
        b.box(PN(body), (-w / 2, -0.34, 0.06), (w / 2, 0.34, 0.8), skip='zZ')
        b.box(PN(top), (-w / 2 - 0.02, -0.36, 0.8), (w / 2 + 0.02, 0.36, 0.86))
        b.box(PN('#25272A'), (-w / 2 + 0.05, -0.3, 0), (w / 2 - 0.05, 0.3, 0.06), skip='zZ')
        for s in (-1, 1):
            b.box(PN('#B9D4DE'), (s * w / 4 - w / 4 + 0.05, -0.29, 0.86), (s * w / 4 + w / 4 - 0.05, 0.29, 0.875), skip='z')
        b.panel(f'freezer{b._uid("fz")}', (0, -0.345, 0.44), -90, w - 0.06, 0.58, head)
        b.collider_box((0, 0, 0.44), (w / 2 + 0.02, 0.36, 0.44), name='freezer')


def bakery_case(b, x, y, L=2.9):
    """The lit glass counter with pastries (D-Mess): birthday cakes come from here. Customers at -Y."""
    with b.at((x, y, F)):
        b.box('metal_steel', (-L / 2, -0.38, 0.0), (L / 2, 0.38, 0.42), skip='z')
        for k in range(8):
            b.box(ME(STEEL_D), (-L / 2 + 0.04, -0.386, 0.06 + k * 0.045), (L / 2 - 0.04, -0.38, 0.075 + k * 0.045), skip='Y')
        b.box(PN('#17181B'), (-L / 2, -0.38, 1.28), (L / 2, 0.38, 1.33))
        for s in (-L / 2, 0, L / 2):
            b.box(PN('#17181B'), (s - 0.02, -0.38, 0.42), (s + 0.02, -0.34, 1.28)); b.box(PN('#17181B'), (s - 0.02, 0.34, 0.42), (s + 0.02, 0.38, 1.28))
        b.quad('glass_pane', (-L / 2, -0.37, 0.42), (L / 2, -0.37, 0.42), (L / 2, -0.37, 1.28), (-L / 2, -0.37, 1.28))
        b.box('emit_warm', (-L / 2 + 0.08, -0.33, 1.255), (L / 2 - 0.08, -0.3, 1.279), skip='Z')
        r = b.rng
        for lv, z in enumerate((0.43, 0.72, 1.0)):
            b.box('emit_warm' if lv else 'metal_steel', (-L / 2 + 0.03, -0.31, z), (L / 2 - 0.03, 0.31, z + 0.012))
            n = 9
            for k in range(n):
                xx = -L / 2 + 0.2 + k * (L - 0.4) / (n - 1)
                for yy in (-0.18, 0.1):
                    zz = z + 0.014
                    kind = (k + lv * 2) % 4
                    if kind == 0:      # round cake
                        c = r.choice(['#5A2E1B', '#F2E6D8', '#D9486B'])
                        b.cyl(PN(c), (xx, yy), 0.085, zz, zz + 0.075, 9); b.cyl(PN('#C81E2E'), (xx, yy), 0.018, zz + 0.075, zz + 0.1, 5)
                    elif kind == 1:    # pastry slices
                        for q in range(3):
                            b.box(PN(['#F6E3B4', '#7A4326', '#F7EFE6'][q % 3]), (xx - 0.09 + q * 0.062, yy - 0.05, zz), (xx - 0.04 + q * 0.062, yy + 0.05, zz + 0.06), skip='z')
                    elif kind == 2:    # puffs
                        for q in range(4):
                            b.obox(PN('#C98A3C'), (xx - 0.05 + (q % 2) * 0.1, yy - 0.04 + (q // 2) * 0.08, zz + 0.022), (0.08, 0.06, 0.045), rot_z=r.uniform(-15, 15), skip='z')
                    else:              # yellow paper cups
                        for q in range(3):
                            b.cyl(PN('#E9C33C'), (xx - 0.07 + q * 0.07, yy), 0.024, zz, zz + 0.05, 7, r_top=0.034)
        b.collider_box((0, 0, 0.67), (L / 2, 0.39, 0.67), name='bakery')
        b.mark('info', 'bakery', (0, -0.45, 1.0), -90, title='Bakery counter', text='Pastry, puff aur birthday cake. Kisi ka birthday hai? Cake yahin se jaata hai.')
        b.mark('mess', 'bakery', (0, -1.0, 0), 90)


def easel(b, x, y, look, w=1.7, h=1.05):
    """A-Mess menu board: whiteboard on a folding stand."""
    with b.at((x, y, F), facing(look)):
        z0 = 0.72
        b.box(PN('#F4F6F6'), (-w / 2, -0.012, z0), (w / 2, 0.012, z0 + h))
        _board_frame(b, w, h, z0)
        g = ME('#AEB3B7')
        for s in (-1, 1):
            b.tube(g, (s * w * 0.3, -0.02, z0 + 0.04), (s * w * 0.4, -0.38, 0), 0.016, 5)
            b.tube(g, (s * w * 0.3, 0.02, z0 + 0.04), (s * w * 0.4, 0.36, 0), 0.016, 5)
        b.panel('menu', (0, -0.016, z0 + h / 2), -90, w - 0.07, h - 0.07, 'menu')
        b.collider_box((0, 0, 0.9), (w / 2, 0.2, 0.9), name='board')
        b.mark('mess', 'board', (0, -1.0, 0), 90)
        b.mark('info', 'menu_board', (0, -0.3, 1.2), -90, title='Aaj ka menu', text='Breakfast 7:30-9:30, lunch 12:00-2:15, snacks 5:00-6:00, dinner 7:30-9:30.')


def _board_frame(b, w, h, z0):
    g = ME('#B9BEC1')
    for (p, q) in (((-w / 2, z0), (w / 2, z0 + 0.03)), ((-w / 2, z0 + h - 0.03), (w / 2, z0 + h)), ((-w / 2, z0), (-w / 2 + 0.03, z0 + h)), ((w / 2 - 0.03, z0), (w / 2, z0 + h))):
        b.box(g, (p[0], -0.022, p[1]), (q[0], 0.022, q[1]))
    for sx in (-1, 1):
        for zz in (z0, z0 + h - 0.05):
            b.box(PN('#2F6F5B'), (sx * w / 2 - 0.03, -0.028, zz), (sx * w / 2 + 0.03, 0.028, zz + 0.05))


def rolling_board(b, x, y, look, w=2.4, h=1.15):
    """D-Mess (and C-Mess) menu board: white marker board in a steel frame on wheels."""
    with b.at((x, y, F), facing(look)):
        z0 = 0.82
        b.box(PN('#F4F6F6'), (-w / 2, -0.012, z0), (w / 2, 0.012, z0 + h))
        _board_frame(b, w, h, z0)
        g = ME('#83898D')
        for s in (-1, 1):
            b.box(g, (s * (w / 2 + 0.05) - 0.025, -0.025, 0.1), (s * (w / 2 + 0.05) + 0.025, 0.025, z0 + h * 0.62))
            b.box(g, (s * (w / 2 + 0.05) - 0.025, -0.34, 0.07), (s * (w / 2 + 0.05) + 0.025, 0.34, 0.12))
            b.cyl(PN('#B9372C'), (s * (w / 2 + 0.05), 0), 0.025, z0 + h * 0.62, z0 + h * 0.66, 6)
            for yy in (-0.3, 0.3):
                b.cyl(PN('#26282B'), (s * (w / 2 + 0.05), yy), 0.035, 0, 0.07, 7)
        b.box(g, (-w / 2 - 0.05, -0.02, 0.09), (w / 2 + 0.05, 0.02, 0.13))
        b.box(g, (-w / 2 + 0.3, -0.09, z0 - 0.05), (w / 2 - 0.3, -0.015, z0 - 0.02))
        b.box(PN('#8A5A3A'), (-0.1, -0.08, z0 - 0.02), (0.08, -0.03, z0 + 0.015))
        b.panel('menu', (0, -0.016, z0 + h / 2), -90, w - 0.07, h - 0.07, 'menu')
        b.collider_box((0, 0, 0.95), (w / 2 + 0.08, 0.14, 0.95), name='board')
        b.mark('mess', 'board', (0, -1.1, 0), 90)
        b.mark('info', 'menu_board', (0, -0.3, 1.2), -90, title='Aaj ka menu', text='Breakfast 7:30-9:30, lunch 12:00-2:15, snacks 5:00-6:00, dinner 7:30-9:30.')


def desk(b, x, y, look, chair_m='chair_0'):
    """Small desk by the entry with a laptop and a register."""
    with b.at((x, y, F), facing(look)):
        b.box(PN('#8C6A48'), (-0.6, -0.3, 0.7), (0.6, 0.3, 0.735))
        for sx in (-0.55, 0.55):
            for sy in (-0.26, 0.26):
                b.box(ME('#2E3033'), (sx - 0.018, sy - 0.018, 0), (sx + 0.018, sy + 0.018, 0.7), skip='zZ')
        b.box(PN('#3A3D42'), (-0.2, -0.05, 0.735), (0.16, 0.2, 0.75))
        b.quad(PN('#24272B'), (-0.2, -0.05, 0.75), (0.16, -0.05, 0.75), (0.16, -0.13, 0.98), (-0.2, -0.13, 0.98))
        b.box(PN('#7C2B2E'), (0.26, -0.18, 0.735), (0.5, 0.14, 0.76))
        chair(b, 0, 0.62, 0, -90, chair_m)
        b.collider_box((0, 0.1, 0.37), (0.62, 0.45, 0.37), name='desk')
        b.mark('mess', 'desk', (0, -0.8, 0), 90)


def return_window(b, x, y, w=2.0):
    """Plate-return hatch in the kitchen wall (wall plane y, customers at -Y): steel sill, tub, racks behind."""
    with b.at((x, y, F)):
        b.box('metal_steel', (-w / 2 - 0.1, -0.42, 0.86), (w / 2 + 0.1, 0.7, 0.9))
        b.box('metal_steel', (-w / 2 - 0.1, -0.42, 0.72), (w / 2 + 0.1, -0.4, 0.9))
        for s in (-1, 1):
            b.tube(ME(STEEL_D), (s * (w / 2), -0.36, 0), (s * (w / 2), -0.36, 0.86), 0.02, 6)
        # the tub
        tb = PN('#2A5DA8')
        x0, x1, y0, y1, z0, z1 = 0.05, 0.75, -0.3, 0.16, 0.9, 1.14
        b.box(tb, (x0, y0, z0), (x1, y1, z0 + 0.02))
        for (p, q) in (((x0, y0), (x1, y0 + .015)), ((x0, y1 - .015), (x1, y1)), ((x0, y0), (x0 + .015, y1)), ((x1 - .015, y0), (x1, y1))):
            b.box(tb, (p[0], p[1], z0), (q[0], q[1], z1), skip='z')
        for k in range(5):
            b.obox('metal_steel', (0.14 + k * 0.12, -0.07, 1.06), (0.02, 0.33, 0.3), rot_z=b.rng.uniform(-8, 8))
        stack_plates(b, -0.72, -0.1, 0.9, 4)
        tumblers(b, -0.42, -0.24, 3, 4, 0.9)
        b.panel('return', (0, -0.13, 2.3), -90, 1.5, 0.26, 'return')
        b.collider_box((0, 0.1, 0.45), (w / 2 + 0.1, 0.52, 0.45), name='return')
        b.mark('mess', 'return', (0, -0.95, 0), 90, tub='0.4,-0.07,1.2')


def passthrough(b, x0, x1, y, h=2.35, z1=2.5):
    """What you see of the kitchen behind the counter: a shallow tiled room with ranges, a hood and pots.
    The hatch itself is closed by a steel sill, nobody walks in. Wall plane at y, the room behind it (+Y)."""
    xa, xb, d = x0 - 1.0, x1 + 1.0, 4.0
    with b.at((0, 0, F)):
        b.quad(TI('#B9B6A8'), (xa, y, 0.0), (xb, y, 0.0), (xb, y + d, 0.0), (xa, y + d, 0.0), face=(0, 0, 1))
        b.quad(TI('#DADCD6'), (xa, y + d, 0), (xb, y + d, 0), (xb, y + d, 3.2), (xa, y + d, 3.2), face=(0, -1, 0))
        for x, f in ((xa, 1), (xb, -1)):
            b.quad(TI('#DADCD6'), (x, y, 0), (x, y + d, 0), (x, y + d, 3.2), (x, y, 3.2), face=(f, 0, 0))
        b.quad(PL('#C9C6BC'), (xa, y, 3.2), (xb, y, 3.2), (xb, y + d, 3.2), (xa, y + d, 3.2), face=(0, 0, -1))
        b.box('metal_steel', (x0 - 0.05, y - 0.25, 0.86), (x1 + 0.05, y + 0.3, 0.9))
        # range with pots and the hood
        cx = (xa + xb) / 2
        L = min(4.2, xb - xa - 0.6)
        b.box(ME('#6C7276'), (cx - L / 2, y + 2.5, 0), (cx + L / 2, y + 3.5, 0.8), skip='z')
        b.box(ME('#2B2D30'), (cx - L / 2, y + 2.5, 0.8), (cx + L / 2, y + 3.5, 0.83), skip='z')
        n = max(2, int(L / 0.95))
        for k in range(n):
            px = cx - L / 2 + (k + 0.5) * L / n
            hh = (0.42, 0.26, 0.5)[k % 3]
            b.cyl(ME('#AEB4B8'), (px, y + 2.95), 0.32, 0.86, 0.86 + hh, 12, cap=False)
            b.cyl(PN(('#A8541F', '#C98F2A', '#7E3B1C')[k % 3]), (px, y + 2.95), 0.3, 0.86 + hh - 0.08, 0.86 + hh - 0.06, 12)
        hz = 1.95
        for p, q, f in (((cx - L / 2, y + 2.3), (cx + L / 2, y + 2.3), (0, -1, 0.5)),):
            b.quad('metal_steel', (p[0], p[1], hz), (q[0], q[1], hz), (q[0] - 0.3, q[1] + 0.5, hz + 0.6), (p[0] + 0.3, p[1] + 0.5, hz + 0.6), face=f)
        b.box('metal_steel', (cx - L / 2, y + 2.28, hz - 0.12), (cx + L / 2, y + 3.6, hz), skip='')
        b.box(ME('#8D9296'), (cx - 0.35, y + 2.9, hz + 0.5), (cx + 0.35, y + 3.5, 3.2), skip='zZ')
        b.box('emit_tube', (cx - 0.6, y + 1.4, 3.12), (cx + 0.6, y + 1.45, 3.17))
        # utensil shelf on one side
        for zz in (1.1, 1.5):
            b.box('metal_steel', (xa + 0.05, y + 0.6, zz), (xa + 0.4, y + 2.2, zz + 0.02))
            for k in range(4):
                b.cyl('metal_steel', (xa + 0.22, y + 0.8 + k * 0.37), 0.13, zz + 0.02, zz + 0.02 + 0.12 + 0.06 * (k % 2), 9)
    b.mark('sound', f'kitchen{b._uid("k")}', ((x0 + x1) / 2, y + 1.5, F + 1.2), 0, kind='kitchen', radius=14.0)


def scullery(b, x0, x1, y):
    """Behind the plate-return hatch: a narrow tiled washing room with sinks and plate racks."""
    d = 2.6
    with b.at((0, 0, F)):
        b.quad(TI('#A9A698'), (x0, y, 0), (x1, y, 0), (x1, y + d, 0), (x0, y + d, 0), face=(0, 0, 1))
        b.quad(TI('#D6D9D3'), (x0, y + d, 0), (x1, y + d, 0), (x1, y + d, 3.0), (x0, y + d, 3.0), face=(0, -1, 0))
        for x, f in ((x0, 1), (x1, -1)):
            b.quad(TI('#D6D9D3'), (x, y, 0), (x, y + d, 0), (x, y + d, 3.0), (x, y, 3.0), face=(f, 0, 0))
        b.quad(PL('#C9C6BC'), (x0, y, 3.0), (x1, y, 3.0), (x1, y + d, 3.0), (x0, y + d, 3.0), face=(0, 0, -1))
        b.box('metal_steel', (x0 + 0.1, y + d - 0.65, 0.55), (x1 - 0.1, y + d - 0.02, 0.85))
        n = max(2, int((x1 - x0) / 0.9))
        for k in range(n):
            xx = x0 + (k + 0.5) * (x1 - x0) / n
            b.box(ME('#4B5154'), (xx - 0.3, y + d - 0.56, 0.85), (xx + 0.3, y + d - 0.14, 0.856), skip='z')
            b.tube(ME(STEEL_D), (xx, y + d - 0.06, 1.15), (xx, y + d - 0.26, 1.1), 0.016, 5)
        for zz in (1.45, 1.85):
            b.box('metal_steel', (x0 + 0.1, y + d - 0.4, zz), (x1 - 0.1, y + d - 0.04, zz + 0.02))
            for k in range(int((x1 - x0 - 0.4) / 0.09)):
                b.box('metal_steel', (x0 + 0.2 + k * 0.09, y + d - 0.36, zz + 0.02), (x0 + 0.215 + k * 0.09, y + d - 0.08, zz + 0.28), skip='z')
        b.box('emit_tube', ((x0 + x1) / 2 - 0.6, y + 1.2, 2.92), ((x0 + x1) / 2 + 0.6, y + 1.25, 2.97))


def swing_door(b, x, y, w=1.2, h=2.15, col='#D9D4C6'):
    """Closed kitchen door with a round glass, set in the wall at y (customers at -Y)."""
    with b.at((x, y, F)):
        b.box(ME(col), (-w / 2, -0.03, 0.02), (w / 2, 0.03, h))
        b.box(ME('#A6ABAE'), (-w / 2 + 0.05, -0.036, 0.05), (w / 2 - 0.05, -0.03, 0.42), skip='Y')
        b.box(ME('#A6ABAE'), (w / 2 - 0.2, -0.036, 0.95), (w / 2 - 0.08, -0.03, 1.3), skip='Y')
        for rr, yy, c in ((0.21, -0.036, '#8D9296'), (0.17, -0.04, '#33454B')):
            b.poly(ME(c), [(rr * math.cos(k * math.pi / 8), yy, 1.6 + rr * math.sin(k * math.pi / 8)) for k in range(16)], face=(0, -1, 0))


def tube(b, x, y, z, rot=0, L=1.2, drop=0.0, wall=False):
    """White tube light on its batten (hung by two rods when drop > 0)."""
    with b.at((x, y, z), rot):
        b.box(PN('#EDEDE8'), (-L / 2 - 0.03, -0.03, -0.0), (L / 2 + 0.03, 0.03, 0.045))
        b.box('emit_tube', (-L / 2, -0.016, -0.034), (L / 2, 0.016, 0.0), skip='Z')
        if drop:
            for s in (-0.4, 0.4):
                b.tube(PN('#D5D5D0'), (s * L, 0, 0.045), (s * L, 0, drop), 0.008, 4)


def wall_fan(b, x, y, z, look, body='#25453A', r=0.24):
    """Caged wall fan."""
    with b.at((x, y, z), facing(look)):
        g = ME(body)
        b.box(g, (-0.05, -0.05, -0.3), (0.05, 0, -0.12))
        b.tube(g, (0, -0.03, -0.18), (0, -0.16, -0.02), 0.018, 5)
        c = Vector((0, -0.24, 0.0))
        t = math.radians(12)
        ax = Vector((0, -math.cos(t), -math.sin(t)))
        u = Vector((1, 0, 0)); v = ax.cross(u)
        ring = lambda rr, off, n=14: [c + ax * off + u * rr * math.cos(2 * math.pi * i / n) + v * rr * math.sin(2 * math.pi * i / n) for i in range(n)]
        for rr, off in ((r, 0.02), (r * 0.98, -0.06)):
            R = ring(rr, off)
            for i in range(14):
                b.tube(g, R[i], R[(i + 1) % 14], 0.007, 3)
        f, k = ring(r, 0.02), ring(0.05, 0.05)
        for i in range(0, 14):
            b.tube(g, k[i], f[i], 0.0035, 3)
        for i in range(3):
            a = 2 * math.pi * i / 3
            e = u * math.cos(a) + v * math.sin(a); s = ax.cross(e)
            b.quad(PN('#8FB8A8'), c + e * 0.04 - s * 0.03 - ax * 0.02, c + e * 0.04 + s * 0.03, c + e * r * 0.86 + s * 0.085, c + e * r * 0.86 - s * 0.085 - ax * 0.03)
        b.tube(g, c - ax * 0.1, c + ax * 0.03, 0.045, 7)


def pendant(b, x, y, ztop, drop):
    """Hanging bell lamp of the D-Mess hall."""
    z = ztop - drop
    b.tube(PN('#2A2A2C'), (x, y, ztop), (x, y, z + 0.3), 0.008, 4)
    b.cyl(PN('#3A3A3C'), (x, y), 0.05, z + 0.2, z + 0.32, 8)
    b.cyl(PN('#F2EEE2'), (x, y), 0.21, z - 0.06, z + 0.2, 12, r_top=0.09, cap=False)
    b.cyl('emit_warm', (x, y), 0.185, z - 0.055, z - 0.02, 10, r_top=0.12)


def ceiling_fan(b, name, x, y, ztop, drop=0.35, radius=0.7, col='fan_white', speed=10.0):
    """One material, so one draw call for the turning part."""
    b.fan(name, (x, y, ztop), col, col, radius, drop, speed)


def hung_chairs(b, x, y, n, look, m='chair_0'):
    """A stack of spare chairs."""
    for i in range(n):
        a = math.radians(look)
        chair(b, x + math.cos(a) * i * 0.03, y + math.sin(a) * i * 0.03, F + i * 0.085, look, m)
    b.collider_box((x, y, F + 0.5), (0.3, 0.3, 0.5), name='stack')


# ------------------------------------------------------------------ the older messes (A and C share one design)
MENU_COUNTERS = [('bain', [('sabzi1', 0.66), ('sabzi2', 0.66), ('dal', 0.66)]), ('bain', [('rice', 0.9), ('extra', 0.9)]),
                 ('roti', 'roti'), ('bain', [('curd', 0.66), ('salad', 0.66), ('crisp', 0.66)]), ('bain', [('sweet', 0.9), ('pickle', 0.5)]), ('urns', 'drink')]
COUNTER_INFO = [('Sabzi aur dal', 'Do sabzi, ek dal. Rasoi se seedha bain-marie mein.'), ('Chawal counter', 'Chawal ka pahaad banao, dal ka talaab.'),
                ('Roti counter', 'Garam roti hot case se. Jitni chahiye utni bolo.'), ('Thanda counter', 'Dahi, salad, papad.'),
                ('Meetha', 'Jis din gulab jamun, us din line lambi.'), ('Chai aur doodh', 'Chai, coffee, garam aur thanda doodh.')]
SERVER_LINES = ['Sabzi kitni?', 'Chawal? Thoda aur?', 'Roti kitni?', 'Dahi lo, salad bhi lo.', 'Meetha ek hi milega!', 'Chai garam hai, sambhal ke.']


def counters_line(b, x, y, names=COUNTER_INFO, gap=0.3, breaks=None):
    """The serving line from x towards -X. breaks: {index: x to jump to}. Returns the x where it ends."""
    order = 0
    for i, (kind, what) in enumerate(MENU_COUNTERS):
        if breaks and i in breaks:
            x = breaks[i]
        L = 2.45 if kind == 'bain' else 1.7
        if kind == 'bain':
            L = {3: 2.45, 2: 2.45 if i == 1 else 1.95}[len(what)]
            bain(b, x - L / 2, y, what, L, order, info=names[i], warm=i in (0, 1), name=f'counter{i}')
            order += len(what)
        else:
            flat_counter(b, x - L / 2, y, L, what, order, info=names[i], name=f'counter{i}', what=kind)
            order += 1
        b.person((x - L / 2 + (0.45 if kind == 'roti' else 0.2), y + 0.72, F), -90, role='server', pose='counter', when='meal', line=SERVER_LINES[i])
        x -= L + gap
    return x


def truss(b, x, ya, yb, zc, yr, zr, tan, m):
    """White steel-pipe truss across the hall at x: two rafters, a level tie and a zigzag of struts."""
    off = 0.22
    rz_ = lambda y: zr - abs(y - yr) * tan - off
    b.tube(m, (x, ya, zc), (x, yb, zc), 0.045, 5)
    b.tube(m, (x, ya, rz_(ya)), (x, yr, rz_(yr)), 0.045, 5)
    b.tube(m, (x, yb, rz_(yb)), (x, yr, rz_(yr)), 0.045, 5)
    n = 8
    ys = [ya + (yb - ya) * i / n for i in range(n + 1)]
    for i in range(1, n):
        b.tube(m, (x, ys[i], zc), (x, ys[i], rz_(ys[i])), 0.028, 4)
    for i in range(0, n):
        if i < n / 2:
            b.tube(m, (x, ys[i + 1], zc), (x, ys[i], max(zc, rz_(ys[i]))), 0.025, 4)
        else:
            b.tube(m, (x, ys[i], zc), (x, ys[i + 1], max(zc, rz_(ys[i + 1]))), 0.025, 4)


def old_mess(b, c):
    """A-Mess and C-Mess: a long trussed dining hall under one tiled gable with three cross gables, a pillared
    verandah on the lawn side, a flat-roofed serving passage behind it and the kitchens beyond.
    c: the plan numbers (see mess_a.py), front towards -Y."""
    yf, y0, yp, y1 = c['yf'], c['y0'], c['yp'], c['y1']          # verandah edge, hall front wall, pillar line, kitchen wall
    x0, x1, sx0, sx1 = c['x0'], c['x1'], c['sx0'], c['sx1']      # hall ends, serving passage ends
    vx0, vx1 = c['vx0'], c['vx1']
    px, gx = c['porch'], c['gables']                             # middle porch, the two window gables
    tile, tan = RT(c['tile']), 0.52
    ZE = 4.55                                                     # eaves of the main roof
    ov = 0.35
    yr = (y0 + yp) / 2
    hw = (yp - y0) / 2 + ov
    zr = ZE + hw * tan
    W, WI = PL(CREAM_OUT), PL(WHITE_IN)
    floor = ST(c['floor'])

    # ---------------- floors (one stone plinth)
    for (a, e, g, h) in c['floors']:
        b.box(PL('#9A9284'), (a, e, -0.4), (g, h, F), skip='zZ')
        b.quad(floor, (a, e, F), (g, e, F), (g, h, F), (a, h, F), face=(0, 0, 1))
        b.collider_box(((a + g) / 2, (e + h) / 2, F / 2 - 0.3), ((g - a) / 2, (h - e) / 2, F / 2 + 0.3), name='floor')

    # ---------------- hall front wall: groups of white-framed casements
    zt = ZE - 0.08
    wins, xx = [], x0 + 2.2
    while xx < x1 - 1.2:
        if abs(xx - px) > 2.6:
            wins.append(dict(c=xx, w=2.3, z0=1.0, z1=2.45, kind='window', mull=3))
        xx += 3.35
    front = wins + [dict(c=px, w=2.4, z1=2.6, kind='door')]
    run(b, 'x', y0, x0, x1, 0, zt, W, ops=front, name='front')
    windows(b, 'x', y0, front, rail=0.68)
    skin(b, 'x', y0 - 0.115, x0, x1, F, F + 0.95, PL(MAROON), front, th=-0.014)
    # fanlight and glass double door in the middle
    b.window(ME('#6E4A3A'), 'glass_pane', (px - 1.2, y0), 0, 2.4, F + 2.12, F + 2.6, mullions=3)
    b.door('front_l', (px - 1.2, y0), F, 1.19, 2.1, 0, 'metal_door', glass='glass_pane', swing=-1)
    b.door('front_r', (px + 1.2, y0), F, 1.19, 2.1, 180, 'metal_door', glass='glass_pane', swing=1)

    # ---------------- hall ends
    for x, ops, s in ((x0, c['west_ops'], -1), (x1, c['east_ops'], 1)):
        run(b, 'y', x, y0, yp, 0, zt, W, ops=ops, name='end')
        windows(b, 'y', x, ops, rail=0.68)
        skin(b, 'y', x + s * 0.115, y0, yp, F, F + 0.95, PL(MAROON), ops, th=s * 0.014)
        with b.at((x, yr, 0), 90 * s):
            h2 = hw - ov
            gw = [(k * 1.25, 0.75, ZE + 0.5, ZE + 0.5 + (h2 - abs(k) * 1.25 - 0.9) * tan * 0.8) for k in (-2, -1, 0, 1, 2)]
            gable(b, h2, zt, tan, gw, inner=WI)
            rake(b, h2, zt + 0.14, tan, over=ov + 0.1)

    # ---------------- main roof with its six dormers
    fr = [(gx[0], 4.6), (px, 4.6), (gx[1], 4.6)]
    bk = [(g, 4.3) for g in c['back_gables']]
    CEIL = 'plaster_v|#EFEBDF'
    for ye, notch, s in ((y0 - ov, fr, 1), (yp + ov, bk, -1)):
        slope(b, tile, x0 - 0.12, x1 + 0.12, ye, yr, ZE, zr, notch)
        with b.obj(f'INT_ceil{s + 1}'):
            slope(b, CEIL, x0, x1, ye, yr, ZE, zr, notch, down=True, off=0.1)
            for g, dw in notch:
                if not (g == px and s > 0):
                    dormer(b, CEIL, g, dw, ye, {1: y0, -1: yp + 0.5}[s], ZE, tan, s, down=True, off=0.1)
        b.quad(PL('#CFC7B8'), (x0, ye, ZE - 0.02), (x1, ye, ZE - 0.02), (x1, ye + s * (ov + 0.1), ZE - 0.02 + ov * tan * 0), (x0, ye + s * (ov + 0.1), ZE - 0.02), face=(0, 0, -1))
        for g, dw in notch:
            yg = {1: (yf - 0.25 if g == px else y0 - 0.25), -1: yp + 0.75}[s]
            dormer(b, tile, g, dw, ye, yg, ZE, tan, s)
            dormer(b, PL('#CFC7B8'), g, dw, ye, yg, ZE, tan, s, down=True, off=0.06)
            wall_y = {1: (yf + 0.35 if g == px else y0), -1: yp + 0.5}[s]
            with b.at((g, wall_y, 0), 0 if s > 0 else 180):
                h2 = dw - 0.12
                if g == px and s > 0:                   # the porch: a dark open triangle under a white gable
                    b.poly(PL('#55413C'), [(-h2, 0.0, ZE - 0.05), (h2, 0.0, ZE - 0.05), (0, 0.0, ZE + h2 * tan - 0.12)], face=(0, -1, 0))
                    for k in range(-3, 4):
                        b.box(PL('#6A524B'), (k * 1.05 - 0.05, -0.05, ZE), (k * 1.05 + 0.05, 0.0, ZE + (h2 - abs(k) * 1.05) * tan - 0.15), skip='YzZ')
                    bar(b, W, (-h2 - 0.3, -0.12, ZE - 0.3), (h2 + 0.3, -0.12, ZE - 0.3), 0.5, 0.5)
                else:
                    gw = [(k * 1.0, 0.72, ZE + 0.42, ZE + 0.42 + (h2 - abs(k) * 1.0 - 0.85) * tan * 0.86) for k in (-2, -1, 0, 1, 2)]
                    gable(b, h2, zt, tan, gw, inner=WI)
                rake(b, h2, ZE + 0.02, tan, y=-0.2 if not (g == px and s > 0) else -0.35, w=0.36, h=0.3, over=0.25)
    b.quad(tile, (x0 - 0.1, yr - 0.16, zr + 0.03), (x1 + 0.1, yr - 0.16, zr + 0.03), (x1 + 0.1, yr + 0.16, zr + 0.03), (x0 - 0.1, yr + 0.16, zr + 0.03), face=(0, 0, 1))
    # roof colliders: only the camera and birds need them
    for s, ye in ((1, y0 - ov), (-1, yp + ov)):
        b.collider_ramp(((x0 + x1) / 2, ye, ZE), ((x0 + x1) / 2, yr, zr), x1 - x0, 0.15, name='mainroof')

    # ---------------- verandah: flat slab on square pillars along the lawn and round the ends
    zs0, zs1 = 3.55, 3.95
    slabs = [(vx0, yf, px - 4.4, y0), (px + 4.4, yf, vx1, y0)] + c['end_slabs']
    for (a, e, g, h) in slabs:
        b.box(PL(COPING), (a, e, zs0), (g, h, zs1), skip='')
        b.collider_box(((a + g) / 2, (e + h) / 2, (zs0 + zs1) / 2), ((g - a) / 2, (h - e) / 2, (zs1 - zs0) / 2), name='slab')
        b.box(PL('#D9D3C6'), (a - 0.03, e - 0.03, zs1), (g + 0.03, h, zs1 + 0.1))
    cols = [(px - 4.3, yf + 0.3, 0.6), (px + 4.3, yf + 0.3, 0.6)]
    for lo, hi in ((vx0 + 0.3, px - 4.3), (px + 4.3, vx1 - 0.3)):
        n = max(1, round((hi - lo) / 6.2))
        for i in range(n + 1):
            x = lo + (hi - lo) * i / n
            if abs(abs(x - px) - 4.3) > 0.4:
                cols.append((x, yf + 0.27, 0.46))
    for x, y, w in cols + [(x, y, 0.46) for x, y in c['end_cols']]:
        b.column(W, x, y, F, zs0 if w < 0.5 else ZE - 0.4, w, name='pillar')
        b.box(PL(MAROON), (x - w / 2 - 0.02, y - w / 2 - 0.02, F), (x + w / 2 + 0.02, y + w / 2 + 0.02, F + 0.32), skip='zZ')
    # porch steps to the lawn, scuffed at the nosings
    steps(b, (px, yf, 0), -90, 5.0)
    for (sx, sy, look, w) in c['steps']:
        steps(b, (sx, sy, 0), look, w)

    # ---------------- serving passage: flat slab with parapet, end walls, kitchen wall
    zc = 4.0
    zz1 = 4.25
    run(b, 'x', y1, sx0, sx1, 0, zz1, W, ops=c['kitchen_ops'], name='kitchen')
    for x, ops, s in ((sx0, c['pass_west'], -1), (sx1, c['pass_east'], 1)):
        run(b, 'y', x, yp, y1, 0, zz1, W, ops=ops, name='pend')
        windows(b, 'y', x, ops, rail=0.68)
    ya = yp + ov - 0.05
    b.box(PL('#CFCAC0'), (sx0 - 0.1, ya, zc), (sx1 + 0.1, y1 + 0.1, zz1), skip='')
    b.collider_box(((sx0 + sx1) / 2, (yp + y1) / 2, (zc + zz1) / 2), ((sx1 - sx0) / 2, (y1 - yp) / 2, (zz1 - zc) / 2), name='flat')
    for (a, e, g, h) in ((sx0 - 0.12, ya, sx0 + 0.08, y1), (sx1 - 0.08, ya, sx1 + 0.12, y1)):
        b.box(PL(COPING), (a, e, zz1), (g, h, zz1 + 0.35), skip='z')
    if c.get('nook'):
        a, g = c['nook']
        run(b, 'x', yp, a, g, 0, zt, W, name='nook')

    # ---------------- kitchens behind: plain walls, flat roof, two gabled blocks and more beyond
    mass(b, c['rear'], 4.0, '#E3DCCD', band=MAROON, open_y=y1)
    for a, e, g, h, ridge, ww in c['rear_gables']:
        small_gable_roof(b, a, e, g, h, 4.0, 1.0, 0.45, RT(c['rear_tile']), ridge=ridge, wins=ww)
    with b.obj('DET_out'):
        for x, y in c['tanks']:
            tank(b, x, y, 4.25 if y < y1 else 4.0)
        for x, y in c['ducts']:
            b.cyl('metal_steel', (x, y), 0.22, 4.0, 6.4, 10, cap=False)
            b.cyl('metal_steel', (x, y), 0.36, 6.4, 6.75, 10, r_top=0.05)
        kitchen_windows(b, c['rear_windows'])
        # rain pipes, tube lights under the verandah, two stone benches
        for x in (vx0 + 6.7, vx1 - 6.7, px - 9.5, px + 9.5):
            b.tube(PL('#D9D3C6'), (x, y0 - 0.17, F), (x, y0 - 0.17, zs0), 0.05, 6)
        for i in range(6):
            x = x0 + 4 + i * (x1 - x0 - 8) / 5
            b.box('night_tube', (x - 0.6, y0 - 0.16, 3.3), (x + 0.6, y0 - 0.13, 3.35))
            b.light(f'ver{i}', (x, y0 - 0.8, 3.1), color='#EAF0FF', power=9, range=9)
        for x in c['benches']:
            b.box(ST('#6B675C'), (x - 0.9, y0 - 0.62, F + 0.40), (x + 0.9, y0 - 0.2, F + 0.46), collide=True, name='bench')
            for s in (-0.65, 0.65):
                b.box(PL('#B7AFA0'), (x + s - 0.1, y0 - 0.56, F), (x + s + 0.1, y0 - 0.24, F + 0.4), skip='zZ')
            for s in (-0.45, 0.45):
                b.seat(f'bench{int(x)}_{int(s > 0)}', (x + s, y0 - 0.42, F + 0.46), -90)

    # ================= inside
    with b.obj('INT_hall'):
        # tiled dado, skirting line
        zd = F + 1.5
        TW, SK = TI('#E9EDEA'), PL('#33332F')
        for (ax, at, lo, hi, ops, th) in (('x', y1 - 0.115, sx0 + .115, sx1 - .115, c['kitchen_ops'], -0.014),
                                          ('y', sx0 + 0.115, yp, y1, c['pass_west'], 0.014), ('y', sx1 - 0.115, yp, y1, c['pass_east'], -0.014),
                                          ('x', y0 + 0.115, x0 + .115, x1 - .115, front, 0.014),
                                          ('y', x0 + 0.115, y0, yp, c['west_ops'], 0.014), ('y', x1 - 0.115, y0, yp, c['east_ops'], -0.014)):
            skin(b, ax, at, lo, hi, F + 0.1, zd if ax == 'y' or at > yp else F + 1.0, TW, ops, th)
            skin(b, ax, at, lo, hi, F, F + 0.1, SK, ops, th * 1.4)
            skin(b, ax, at, lo, hi, zd if ax == 'y' or at > yp else F + 1.0, (zt if at < yp or ax == 'y' and hi <= yp else 4.0), WI, ops, th * 0.5)
        for (a, e, g, h) in ((x0, y0, x1, yp), (sx0, yp, sx1, y1)):
            b.quad(floor, (a, e, F + 0.002), (g, e, F + 0.002), (g, h, F + 0.002), (a, h, F + 0.002), face=(0, 0, 1))
        for o in c['kitchen_ops']:                       # white door frames
            if o['kind'] == 'door':
                for s in (-1, 1):
                    b.box(PN('#E9DFC6'), (o['c'] + s * o['w'] / 2 - 0.05, y1 - 0.14, F), (o['c'] + s * o['w'] / 2 + 0.05, y1 + 0.13, F + o['z1'] + 0.05))
                b.box(PN('#E9DFC6'), (o['c'] - o['w'] / 2, y1 - 0.14, F + o['z1']), (o['c'] + o['w'] / 2, y1 + 0.13, F + o['z1'] + 0.05))
        # ceiling of the passage with its cross beams
        b.quad(PL('#EDEBE4'), (sx0, yp, zc - 0.01), (sx1, yp, zc - 0.01), (sx1, y1, zc - 0.01), (sx0, y1, zc - 0.01), face=(0, 0, -1))
        for x in c['pillars']:
            b.box(WI, (x - 0.15, yp + 0.2, zc - 0.4), (x + 0.15, y1 - 0.11, zc), skip='yYZ')
        # pillars and the beam between the hall and the passage
        for x in c['pillars']:
            b.column(WI, x, yp, F, zc, 0.5, name='pillar')
            b.box(PL('#3B3A38'), (x - 0.262, yp - 0.262, F), (x + 0.262, yp + 0.262, F + 0.1), skip='zZ')
        b.box(WI, (min(x0, sx0) + 0.1, yp - 0.2, zc - 0.42), (max(sx1, x1) - 0.1, yp + 0.2, zt), collide=True, name='beam')
        # dark joints in the floor, as in the footage
        for y in (yp + 0.33, y1 - 2.95):
            b.box(ST('#3E3D36'), (sx0 + 0.12, y - 0.05, F), (sx1 - 0.12, y + 0.05, F + 0.003), skip='xXyYz')
        # trusses
        m = PN('#F2F1EC')
        n = round((x1 - x0) / 5.4)
        tx = [x0 + (x1 - x0) * i / n for i in range(1, n)]
        zcord = zt - 0.12
        for x in tx:
            truss(b, x, y0 + 0.1, yp - 0.1, zcord, yr, zr - 0.1, tan, m)
        for f in (0.27, 0.73):                           # lattice girders along the hall
            y = y0 + (yp - y0) * f
            zt2 = zr - 0.34 - abs(y - yr) * tan
            b.tube(m, (x0, y, zt2), (x1, y, zt2), 0.035, 4)
            b.tube(m, (x0, y, zcord), (x1, y, zcord), 0.035, 4)
            k = round((x1 - x0) / 1.35)
            for i in range(k):
                xa, xb = x0 + (x1 - x0) * i / k, x0 + (x1 - x0) * (i + 1) / k
                b.tube(m, (xa, y, zcord if i % 2 else zt2), (xb, y, zt2 if i % 2 else zcord), 0.016, 3)

        # ---- dining rows
        c['dining'](b)

        # ---- the serving passage
        c['serve'](b)

        # ---- lights and fans
        fans = [x for x in tx][::2]
        for i, x in enumerate(fans):
            for j, f in enumerate((0.27, 0.73)):
                ceiling_fan(b, f'h{i}_{j}', x + (x1 - x0) / n / 2, y0 + (yp - y0) * f, zcord, 0.45, 0.7)
        for i, x in enumerate(c['passage_fans']):
            ceiling_fan(b, f's{i}', x, (yp + y1) / 2 - 0.3, zc - 0.02, 0.4, 0.68)
        for i, x in enumerate(tx):
            tube(b, x + 1.4, y0 + (yp - y0) * 0.27, zcord - 0.12)
            tube(b, x - 1.4, y0 + (yp - y0) * 0.73, zcord - 0.12)
            if i % 2 == 0:
                b.light(f'hall{i}', (x, yr, F + 3.0), color='#EEF3FF', power=18, range=15, always=True)
        for i, x in enumerate(c['tubes']):
            tube(b, x, y1 - 1.6, zc - 0.12)
            tube(b, x + 1.8, yp + 1.6, zc - 0.12)
            if i % 2 == 0:
                b.light(f'pass{i}', (x, (yp + y1) / 2, F + 2.9), color='#EEF3FF', power=16, range=13, always=True)
        for i, x in enumerate(c['wallfans']):
            wall_fan(b, x, y0 + 0.12, F + 2.95, 90, body='#5E6468')
        b.zone('hall', (x0, y0, F - 0.2), (x1, yp, zr), cam=5, label=c['label'], place=c['place'])
        b.zone('passage', (sx0, yp, F - 0.2), (sx1, y1, zc), cam=5, label=c['label'], place=c['place'])
        b.mark('sound', 'chatter', ((x0 + x1) / 2 - 8, yr, F + 1.2), 0, kind='chatter', radius=26.0, when='meal')
        b.mark('sound', 'chatter2', ((x0 + x1) / 2 + 12, yr, F + 1.2), 0, kind='chatter', radius=26.0, when='meal')
        b.mark('sound', 'fan', (px, yr, F + 3.4), 0, kind='fan', radius=22.0)
        b.mark('sound', 'plates', (c['return_x'], y1, F + 1.0), 0, kind='plates', radius=12.0, when='meal')


def steps(b, top, look, width, n=3, run_=0.32):
    """Steps going down from a floor edge at `top` (x, y, ignored) towards `look`; worn, darker nosings."""
    h = F / n
    with b.at((top[0], top[1], 0), look):
        for i in range(n - 1):
            z = F - (i + 1) * h
            b.box(ST('#8E8878'), (i * run_, -width / 2, -0.3), ((i + 1) * run_, width / 2, z), skip='xz')
            b.box(ST('#6E6A5E'), ((i + 1) * run_ - 0.05, -width / 2, z), ((i + 1) * run_ + 0.004, width / 2, z + 0.004), skip='xz')
            # the pale track worn by twenty batches of slippers
            b.box(ST('#A29C8B'), (i * run_, -width * 0.2, z), ((i + 1) * run_ - 0.06, width * 0.16, z + 0.003), skip='xXyYz')
        b.box(ST('#6E6A5E'), (-0.05, -width / 2, F), (0.004, width / 2, F + 0.004), skip='xz')
        b.collider_ramp((n * run_ + 0.02, 0, -0.02), (0, 0, F), width, 0.3, name='steps')


def write_hero(hero_id, fp, name, **extra):
    """src/heroes/<hero_id>.hero.json from the measured footprint."""
    d = {'id': hero_id, 'glb': f'models/{hero_id}.glb', 'x': fp['origin'][0], 'z': fp['origin'][1], 'angle': fp['angle'],
         'replaces': [fp['osm']], 'interiorDistance': 32, 'detailDistance': 130, 'priority': 30, 'vars': {'name': name}}
    d.update(extra)
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'heroes', f'{hero_id}.hero.json')
    open(p, 'w').write(json.dumps(d, indent=2) + '\n')


def output(b, hero_id):
    here = os.path.dirname(os.path.abspath(__file__))
    b.finish()
    b.export(os.path.join(here, '..', 'public', 'models', f'{hero_id}.glb'))
    ext = sum(len(f) for o in b.objs if not _inside(o) for _, (v, f, u) in o.buckets.items())
    calls = lambda inside: sum(1 for o in b.objs if _inside(o) == inside for _, (v, f, u) in o.buckets.items() if f)
    tris = lambda inside: sum(sum(len(p) - 2 for p in f) for o in b.objs if _inside(o) == inside for _, (v, f, u) in o.buckets.items())
    print(f'[mess] {hero_id}: exterior {calls(False)} calls {tris(False)} tris | interior {calls(True)} calls {tris(True)} tris | '
          f'{b.tables} tables {b.seats} chairs {b.nnpc} npc spots')


def _inside(o):
    while o:
        if o.name.startswith('INT_'):
            return True
        o = o.parent
    return False


# ================================================================== additions for C-Mess and D-Mess
# Everything below was added for mess_c.py and mess_d.py; nothing above this line was changed, so mess_a.py
# builds exactly as before.
def split_long_colliders(b, limit=28.0):
    """Cut every collision box longer than `limit` into equal pieces (very long boxes make the physics
    engine's sweeps unreliable). Call once, just before output()."""
    out, n = [], 0
    for (name, M, parent, props, display) in b.empties:
        if not name.startswith(('COL_box_', 'COL_ramp_')):
            out.append((name, M, parent, props, display))
            continue
        loc, rot, sc = M.decompose()
        pieces = [(name, M)]
        for axis in (0, 1):
            k = int(math.ceil(2 * abs(sc[axis]) / limit))
            if k < 2:
                continue
            nxt = []
            for nm, m in pieces:
                for i in range(k):
                    off = Vector((0, 0, 0)); off[axis] = -1 + (2 * i + 1) / k
                    d = [1.0, 1.0, 1.0, 1.0]; d[axis] = 1.0 / k
                    nxt.append((f'{nm}_s{axis}{i}', m @ Matrix.Translation(off) @ Matrix.Diagonal(d)))
            pieces = nxt
        n += len(pieces) - 1
        out.extend((nm, m, parent, props, display) for nm, m in pieces)
    b.empties[:] = out
    b.ncol += n
    return n


def wells_counter(b, x, y, wells, L=1.95, order=None, prefix='', warm=True, info=None, name='c', rail=True):
    """A bain-marie like bain(), for counters that stand apart from the main line. wells: [(slot, width)].
    order=None: no customer stations (the trays only show the dish of that slot, as on a Jain counter).
    prefix keeps the marker names unique when a slot appears on two counters."""
    d, h, wd = 0.72, 0.86, 0.5
    with b.at((x, y, F)):
        counter_body(b, L, d, h)
        ws = [w for _, w in wells]
        gap = (L - sum(ws)) / (len(wells) + 1)
        y0, y1 = -d / 2, d / 2
        ya, yb = -wd / 2 + 0.02, wd / 2 + 0.02
        st = 'metal_steel'
        b.box(st, (-L / 2, y0, h - 0.04), (L / 2, ya, h))
        b.box(st, (-L / 2, yb, h - 0.04), (L / 2, y1, h))
        cur = L / 2
        for i, (slot, w) in enumerate(wells):
            xr = cur - gap
            xl = xr - w
            b.box(st, (xr, ya, h - 0.04), (cur, yb, h), skip='yY')
            zf = h - 0.14
            b.quad(ME('#A9AEB2'), (xl, ya, zf), (xr, ya, zf), (xr, yb, zf), (xl, yb, zf), face=(0, 0, 1))
            for p, q, f in (((xl, ya), (xr, ya), (0, 1, 0)), ((xl, yb), (xr, yb), (0, -1, 0)), ((xl, ya), (xl, yb), (1, 0, 0)), ((xr, ya), (xr, yb), (-1, 0, 0))):
                b.quad(ME('#8F9599'), (p[0], p[1], zf), (q[0], q[1], zf), (q[0], q[1], h), (p[0], p[1], h), face=f)
            for (u0, v0, u1, v1) in ((xl - .015, ya - .015, xr + .015, ya + .012), (xl - .015, yb - .012, xr + .015, yb + .015), (xl - .015, ya, xl + .012, yb), (xr - .012, ya, xr + .015, yb)):
                b.box(ME('#E4E7E9'), (u0, v0, h), (u1, v1, h + 0.012), skip='z')
            xc = (xl + xr) / 2
            b.mark('well', prefix + slot, (xc, 0.02, h - 0.02), -90, slot=slot, w=float(w - 0.03), d=float(wd - 0.03), depth=0.12)
            b.panel(f'label_{prefix}{slot}', (xc, -0.19, 1.42), -90, 0.46, 0.142, 'label', slot=slot)
            if order is not None:
                b.mark('station', prefix + slot, (xc, -1.05, 0), 90, slot=slot, order=order + i)
            cur = xl
        b.box(st, (-L / 2, ya, h - 0.04), (cur, yb, h), skip='yY')
        guard(b, L, light=warm)
        if rail:
            rails(b, L)
        b.collider_box((0, -0.17 if rail else 0.0, 0.66), (L / 2, 0.54 if rail else 0.38, 0.66), name='counter')
        if info:
            b.mark('info', name, (0, -0.45, 1.0), -90, title=info[0], text=info[1])


def hang_board(b, x, y, ztop, z, w, h, look=-90, col='#17181B', rods=True):
    """A backing plate hung from the ceiling on two rods, centre at height z; lettering comes from a sign or
    a panel placed 2 cm in front of it."""
    with b.at((x, y, 0), facing(look)):
        b.box(PN(col), (-w / 2 - 0.03, -0.012, z - h / 2 - 0.03), (w / 2 + 0.03, 0.012, z + h / 2 + 0.03))
        if rods:
            for s in (-1, 1):
                b.tube(ME('#8D9296'), (s * w * 0.36, 0, z + h / 2), (s * w * 0.36, 0, ztop), 0.008, 4)


def cloth_table(b, x, y, look, L=1.5, w=0.7, cloth='#B8405A', edge='#D9879A'):
    """Table under a cloth that hangs to the floor, cartons and cone boxes on it (the ice-cream corner)."""
    with b.at((x, y, F), facing(look)):
        b.box(PN(cloth), (-L / 2, -w / 2, 0.04), (L / 2, w / 2, 0.78), skip='z')
        b.box(PN(edge), (-L / 2 - 0.012, -w / 2 - 0.012, 0.745), (L / 2 + 0.012, w / 2 + 0.012, 0.785), skip='z')
        for (cx, cw, ch, col) in ((-0.42, 0.3, 0.34, '#EFEDE6'), (-0.07, 0.26, 0.3, '#F4F2EC'), (0.42, 0.3, 0.38, '#E9E2CF')):
            b.box(PN(col), (cx - cw / 2, -0.14, 0.785), (cx + cw / 2, 0.14, 0.785 + ch), skip='z')
            b.box(PN('#C8344E'), (cx - cw / 2 - 0.002, -0.142, 0.785 + ch * 0.55), (cx + cw / 2 + 0.002, -0.14, 0.785 + ch * 0.8), skip='Y')
        b.collider_box((0, 0, 0.4), (L / 2, w / 2, 0.4), name='clothtable')


def tawa_table(b, x, y, L=1.5):
    """Night canteen kit behind the counter: a black dosa tawa with one dosa on, a batter can, a kadhai of
    noodles and a pile of paper plates. Stands against the wall, the cook works from -Y."""
    with b.at((x, y, F)):
        z = 0.84
        b.box('metal_steel', (-L / 2, -0.3, z - 0.035), (L / 2, 0.3, z))
        for sx in (-L / 2 + 0.06, L / 2 - 0.06):
            for sy in (-0.25, 0.25):
                b.box(ME(STEEL_D), (sx - 0.02, sy - 0.02, 0), (sx + 0.02, sy + 0.02, z - 0.035), skip='zZ')
        b.box(ME('#4A4D50'), (-L / 2 + 0.05, -0.27, z), (-L / 2 + 0.93, 0.27, z + 0.07), skip='z')
        b.box(PN('#151517'), (-L / 2 + 0.07, -0.25, z + 0.07), (-L / 2 + 0.91, 0.25, z + 0.085), skip='z')
        b.cyl(PN('#D89A4C'), (-L / 2 + 0.36, 0.0), 0.2, z + 0.085, z + 0.091, 12)
        b.cyl(PN('#C9742C'), (-L / 2 + 0.72, 0.03), 0.13, z + 0.085, z + 0.093, 10)
        b.cyl(ME('#3A3C3F'), (L / 2 - 0.3, -0.02), 0.17, z, z + 0.13, 12, r_top=0.25, cap=False)
        b.cyl(PN('#E3B04A'), (L / 2 - 0.3, -0.02), 0.215, z + 0.09, z + 0.105, 10)
        b.cyl('metal_steel', (L / 2 - 0.3, 0.22), 0.07, z, z + 0.2, 8)
        b.cyl('metal_steel', (0.12, 0.17), 0.1, z, z + 0.26, 10)
        b.cyl(PN('#F4F2EC'), (0.14, -0.16), 0.1, z, z + 0.07, 10)
        b.collider_box((0, 0, 0.45), (L / 2, 0.3, 0.45), name='tawa')


def cash_table(b, x, y, look, name='nc'):
    """Pay and eat: a small table with a cash box, a token pad and a brass bell."""
    with b.at((x, y, F), facing(look)):
        b.box(PN('#8C6A48'), (-0.5, -0.3, 0.72), (0.5, 0.3, 0.755))
        b.box(PN('#6E5238'), (-0.48, -0.29, 0.3), (0.48, -0.27, 0.72), skip='zZ')
        for sx in (-0.45, 0.45):
            for sy in (-0.26, 0.26):
                b.box(ME('#2E3033'), (sx - 0.018, sy - 0.018, 0), (sx + 0.018, sy + 0.018, 0.72), skip='zZ')
        b.box(ME('#3D5A80'), (-0.38, -0.1, 0.755), (-0.08, 0.14, 0.86))
        b.box(ME('#2B4060'), (-0.39, -0.11, 0.86), (-0.07, 0.15, 0.875))
        b.box(PN('#F4F2EC'), (0.08, -0.16, 0.755), (0.24, -0.02, 0.775))
        b.box(PN('#E3C24A'), (0.26, -0.16, 0.755), (0.4, -0.04, 0.768))
        b.cyl(ME('#C9A227'), (0.3, 0.12), 0.045, 0.755, 0.8, 8, r_top=0.012)
        b.collider_box((0, 0, 0.38), (0.5, 0.3, 0.38), name='cash')
        b.mark('mess', f'{name}_cash', (0, -0.8, 0), 90)


class Ground:
    """The real ground under a model, sampled from the game into blender/footprints/<hero>.ground.json
    (plan frame of the model script; heights above the pad). at(x, y) gives it as a model z."""

    def __init__(self, hero_id, lift=0.0):
        self.lift = lift
        self.g = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'footprints', f'{hero_id}.ground.json')))

    def at(self, x, y):
        gx, gy, gh = self.g['x'], self.g['y'], self.g['h']
        u = min(max((x - gx[0]) / (gx[1] - gx[0]), 0), len(gx) - 1.001)
        v = min(max((y - gy[0]) / (gy[1] - gy[0]), 0), len(gy) - 1.001)
        i, j = int(u), int(v)
        u, v = u - i, v - j
        return (gh[j][i] * (1 - u) + gh[j][i + 1] * u) * (1 - v) + (gh[j + 1][i] * (1 - u) + gh[j + 1][i + 1] * u) * v - self.lift

    def low(self, a, e, g, h, n=6):
        return min(self.at(a + (g - a) * i / n, e + (h - e) * j / n) for i in range(n + 1) for j in range(n + 1))


def arch_bay(b, xa, xb, y, zs, rise, ztop, t, m, n=8):
    """Brickwork over one opening of an arcade along X: a segmental arch springing at zs, flat on top."""
    a, cx = (xb - xa) / 2, (xa + xb) / 2
    R = (a * a + rise * rise) / (2 * rise)
    zc = zs + rise - R
    xs = [cx + a * (2 * i / n - 1) for i in range(n + 1)]
    zarc = lambda x: zc + math.sqrt(max(R * R - (x - cx) ** 2, 0.0))
    for i in range(n):
        x0, x1 = xs[i], xs[i + 1]
        z0, z1 = zarc(x0), zarc(x1)
        for s in (-1, 1):
            yy = y + s * t / 2
            b.quad(m, (x0, yy, z0), (x1, yy, z1), (x1, yy, ztop), (x0, yy, ztop), face=(0, s, 0))
        b.quad(m, (x0, y - t / 2, z0), (x1, y - t / 2, z1), (x1, y + t / 2, z1), (x0, y + t / 2, z0), face=(0, 0, -1))
