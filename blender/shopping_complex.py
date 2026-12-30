"""Shopping Complex ("SC"), BITS Goa: mart, salon, Red Chillies, bank, laundry, stationery and the rest.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/shopping_complex.py

Local frame (from tools/footprint.py, OSM relation r5571278): +X points north-west, +Y south-west.
  -X end   entrance porch on round columns, steps up to the hostel road
  +Y wing  J V Shetty Mega Mart (front), New Kheteshwar Electronics, SBI
  -Y wing  ATM cabin, laundry, Maharaja Hair Dressers, Pragati (front court); parlour, tailor,
           vegetable shop, juice corner (back court)
  +X end   Red Chillies, open to the lawn
Which shop sits where follows the official 360 panorama (mart left, ATM right, laundry / brown salon door /
yellow Pragati poster in the right wing), the 2023-26 video frames and the OSM pins for the mart, SBI and RC.

Almost everything uses vertex-coloured materials ("..._v"), so a whole shop costs two or three draw calls.
Write a material as 'paint_v:#rrggbb' to choose the colour of the next faces.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

HERE = os.path.dirname(os.path.abspath(__file__))
R = random.Random(7)


# =============================================================================================
# builder with vertex colours and mesh lettering
class VB(Builder):
    def __init__(self, name):
        super().__init__(name)
        self.vcol = {}
        self.fontcache = {}
        self.font = None
        p = os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'fonts', 'Inter.woff2')
        if os.path.exists(p):
            try:
                self.font = bpy.data.fonts.load(p)
            except Exception as err:
                print('font', err)

    def vmat(self, name, rough=0.8, metal=0.0, two_sided=False):
        self.mat(name, '#FFFFFF', rough=rough, metal=metal, two_sided=two_sided)
        m = self.mats[name]
        n = m.node_tree.nodes.new('ShaderNodeVertexColor')
        n.layer_name = 'Col'
        m.node_tree.links.new(n.outputs['Color'], m.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
        return name

    def poly(self, m, pts, uv=None, face=None, cols=None):
        mn, _, c = m.partition(':')
        rgb = hex_rgb(c)[:3] if c else (1.0, 1.0, 1.0)
        verts = self._bucket(mn)[0]
        n0 = len(verts)
        super().poly(mn, pts, uv, face)
        n = len(verts) - n0
        if n <= 0 or not mn.endswith('_v'):
            return
        lst = self.vcol.setdefault((id(self.cur), mn), [])
        if cols:
            cc = [hex_rgb(k)[:3] if isinstance(k, str) else k for k in cols]
            p0 = self.stack[-1] @ Vector(pts[0])
            if (Vector(verts[n0]) - p0).length > 1e-5:
                cc.reverse()
            lst.extend(cc)
        else:
            lst.extend([rgb] * n)

    def finish(self):
        super().finish()
        for o in self.objs:
            base = 'ROOT' if o is self.root else o.name
            for mname in o.buckets:
                cols = self.vcol.get((id(o), mname))
                ob = bpy.data.objects.get(f'{base}__{mname}')
                if not cols or not ob:
                    continue
                me = ob.data
                if len(me.vertices) != len(cols):
                    raise RuntimeError(f'{ob.name}: {len(me.vertices)} verts, {len(cols)} colours')
                at = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
                flat = []
                for c in cols:
                    flat.extend((c[0], c[1], c[2], 1.0))
                at.data.foreach_set('color', flat)
                me.color_attributes.active_color = at
        for ob in bpy.data.objects:
            if ob.type == 'MESH' and not ob.name.split('__')[-1].startswith(('plaster', 'stone', 'paver', 'rooftile')):
                while ob.data.uv_layers:
                    ob.data.uv_layers.remove(ob.data.uv_layers[0])

    @contextmanager
    def shared(self, name):
        """Like obj(), but every call with the same name adds to the same node (one draw call per material)."""
        o = next((q for q in self.objs if q.name == name), None)
        if o is None:
            with self.obj(name) as o:
                pass
        prev, ps = self.cur, self.stack
        self.cur, self.stack = o, [Matrix.Identity(4)]
        try:
            yield o
        finally:
            self.cur, self.stack = prev, ps

    # ---- lettering as geometry (raised letters, arches, dozens of small labels in one draw call)
    def _glyphs(self, s, bold):
        key = (s, bold)
        if key in self.fontcache:
            return self.fontcache[key]
        cu = bpy.data.curves.new('t', 'FONT')
        cu.body = s
        if self.font:
            cu.font = self.font
        cu.size = 1.0
        cu.resolution_u = 2
        cu.offset = 0.016 if bold else 0.0
        ob = bpy.data.objects.new('t', cu)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.update()
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        me.calc_loop_triangles()
        tris = [[(me.vertices[i].co.x, me.vertices[i].co.y) for i in t.vertices] for t in me.loop_triangles]
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        xs = [p[0] for t in tris for p in t] or [0, 1]
        ys = [p[1] for t in tris for p in t] or [0, 1]
        self.fontcache[key] = (tris, min(xs), max(xs), min(ys), max(ys))
        return self.fontcache[key]

    def text(self, m, s, loc, look, h, w=None, bold=True, raise_=0.0, side=None):
        """One line of letters centred at loc, readable from the side `look` (degrees). h = capital height.
        w: squeeze to at most this width. raise_: stand the letters off the board (with a dark side)."""
        tris, x0, x1, y0, y1 = self._glyphs(s, bold)
        k = h / 0.727
        kx = k
        if w and (x1 - x0) * k > w:
            kx = w / (x1 - x0)
        cx = (x0 + x1) / 2
        with self.at(loc, facing(look)):
            for t in tris:
                P = [((p[0] - cx) * kx, -raise_, (p[1] - 0.3635) * k) for p in t]
                if raise_:
                    self.poly(side or m, [(p[0] + 0.012, -raise_ * 0.35, p[2] - 0.012) for p in P], face=(0, -1, 0))
                self.poly(m, P, face=(0, -1, 0))

    def arc_text(self, m, s, centre, look, r, h, a0, a1):
        """Letters along an arch from angle a0 to a1 (degrees, 90 = top), baseline radius r."""
        n = len(s)
        with self.at(centre, facing(look)):
            for i, ch in enumerate(s):
                if ch == ' ':
                    continue
                a = math.radians(a0 + (a1 - a0) * i / (n - 1))
                tris, x0, x1, _, _ = self._glyphs(ch, True)
                k = h / 0.727
                cx = (x0 + x1) / 2
                tx, tz = math.sin(a), -math.cos(a)
                ux, uz = math.cos(a), math.sin(a)
                for t in tris:
                    P = []
                    for p in t:
                        u, v = (p[0] - cx) * k, r + p[1] * k
                        P.append((tx * u + ux * v, 0, tz * u + uz * v))
                    self.poly(m, P, face=(0, -1, 0))


reset()
b = VB('shopping_complex')

PL = b.vmat('plaster_v', 0.9)
ST = b.vmat('stone_v', 0.38)
PV = b.vmat('paver_v', 0.85)
RT = b.mat('rooftile_dark', '#6A5650', rough=0.9)
PT = b.vmat('paint_v', 0.62)
MT = b.vmat('metal_v', 0.4, metal=0.35)
LF = b.vmat('leaf_v', 0.8, two_sided=True)
GL = b.mat('glass_pane', '#A9C9C6', rough=0.05, alpha=0.22, two_sided=True)
EM = b.mat('emit_tube', '#F4F6FF', emit=1.7)
EB = b.mat('emit_blue', '#3C7BFF', emit=2.4)
NB = b.mat('night_lamp', '#FFE3B0', emit=1.8)

# colours -------------------------------------------------------------------------------------
PEACH = '#F2D2AE'; PEACH_IN = '#F0CBA6'; WHITE = '#F8F0E0'; CEIL = '#F0DDC6'; BAND = '#A87560'; STAIN = '#A98D70'
FLOOR = '#706A5D'; FLOOR2 = '#6A6355'; STRIPE = '#B9AE98'; PORCHF = '#8D9084'; GRANITE = '#7A5148'; GRANITE_D = '#4A3A38'
RED = '#B3161F'; RED_D = '#8E1119'; BLUE = '#24477C'; TEAL = '#2F6F86'; STEEL = '#A9AEB2'; DARK = '#26272A'

F0 = 0.06     # porch and front court
F1 = 0.20     # front shops and verandahs
C2 = 0.42     # back court
F2 = 0.55     # back shops, SBI, Red Chillies (two steps up in the lobby)
HEAD = 2.88   # underside of the beams along the courts
SOF = 3.40    # verandah and shop ceilings
TOP = 4.30    # parapet
DEEP = -1.25  # plinths go this far down (the ground falls away on the lawn side)


def P(c, m='plaster_v'):
    return f'{m}:{c}'


def pt(c):
    return f'paint_v:{c}'


# =============================================================================================
# walls
def wl(a, c, z0, z1, cl=PEACH, cr=PEACH, ops=(), t=0.22, m='plaster_v', collide=True, name='w', cap=None):
    """Wall from a to c. cl / cr: colours of its left and right faces. ops: dicts s, w, z0, z1 (absolute
    heights), kind 'gap' (walk through) | 'win' (keeps a thin collider)."""
    ax, ay = a; bx, by = c
    L = math.hypot(bx - ax, by - ay)
    ang = math.degrees(math.atan2(by - ay, bx - ax))
    h = t / 2

    def piece(s0, s1, lo, hi, ends='', zs=''):
        if s1 - s0 < 1e-4 or hi - lo < 1e-4:
            return
        b.quad(P(cl, m), (s1, h, lo), (s0, h, lo), (s0, h, hi), (s1, h, hi), face=(0, 1, 0))
        b.quad(P(cr, m), (s0, -h, lo), (s1, -h, lo), (s1, -h, hi), (s0, -h, hi), face=(0, -1, 0))
        if '0' in ends: b.quad(P(cl, m), (s0, h, lo), (s0, -h, lo), (s0, -h, hi), (s0, h, hi), face=(-1, 0, 0))
        if '1' in ends: b.quad(P(cl, m), (s1, -h, lo), (s1, h, lo), (s1, h, hi), (s1, -h, hi), face=(1, 0, 0))
        if 't' in zs: b.quad(P(cap or cl, m), (s0, -h, hi), (s1, -h, hi), (s1, h, hi), (s0, h, hi), face=(0, 0, 1))
        if 'b' in zs: b.quad(P(cl, m), (s0, -h, lo), (s1, -h, lo), (s1, h, lo), (s0, h, lo), face=(0, 0, -1))
        if collide:
            b.collider_box(((s0 + s1) / 2, 0, (lo + hi) / 2), ((s1 - s0) / 2, h, (hi - lo) / 2), name=name)

    with b.at((ax, ay, 0), ang):
        cur = 0.0
        for o in sorted(ops, key=lambda o: o['s']):
            s0, s1 = o['s'], o['s'] + o['w']
            piece(cur, s0, z0, z1, '01', 't')
            piece(s0, s1, z0, o['z0'], '', 't')
            piece(s0, s1, o['z1'], z1, '', 'tb')
            if collide and o.get('kind') == 'win':
                b.collider_box(((s0 + s1) / 2, 0, (o['z0'] + o['z1']) / 2), (o['w'] / 2, 0.03, (o['z1'] - o['z0']) / 2), name=name + 'win')
            cur = s1
        piece(cur, L, z0, z1, '01', 't')


def _mix(a, c, k):
    A, C = hex_rgb(a), hex_rgb(c)
    return tuple(A[i] * (1 - k) + C[i] * k for i in range(3))


def _patch(centre, u, v, w, h, base, tint, r, face, strength=.5, drip=False, n=20):
    """Soft blotch: rings whose colour fades from the tint into the surface colour."""
    ph = [r.random() * 6.28 for _ in range(3)]
    def rad(t): return 1 + .13 * math.sin(2 * t + ph[0]) + .09 * math.sin(3 * t + ph[1]) + .05 * math.sin(5 * t + ph[2])
    rings = [(0.0, strength), (.3, strength * .85), (.62, strength * .42), (1.0, 0.0)]
    def pnt(q, t):
        dz = math.sin(t) * h / 2 * rad(t) * q
        if drip and dz < 0: dz *= 1.7
        return centre + u * (math.cos(t) * w / 2 * rad(t) * q) + v * dz
    for (q0, s0), (q1, s1) in zip(rings, rings[1:]):
        for i in range(n):
            t0, t1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            c0, c1 = _mix(base, tint, s0), _mix(base, tint, s1)
            if q0 == 0: b.poly('plaster_v', [pnt(0, t0), pnt(q1, t0), pnt(q1, t1)], face=face, cols=[c0, c1, c1])
            else: b.poly('plaster_v', [pnt(q0, t0), pnt(q1, t0), pnt(q1, t1), pnt(q0, t1)], face=face, cols=[c0, c1, c1, c0])


def stain(cx, cz, w, h, look, plane, base, tint=STAIN, seed=0, drip=False):
    """Damp patch on a wall. plane = (x, y) of a point on the wall, look = the side it is seen from."""
    with b.at((plane[0], plane[1], 0), facing(look)):
        _patch(Vector((cx, -0.004, cz)), Vector((1, 0, 0)), Vector((0, 0, 1)), w, h, base, tint, random.Random(seed * 131 + 7), (0, -1, 0), .55, drip)


def ceil_stain(x, y, z, w, d, seed=1, tint='#8C745C', base=CEIL):
    _patch(Vector((x, y, z - .004)), Vector((1, 0, 0)), Vector((0, 1, 0)), w, d, base, tint, random.Random(seed), (0, 0, -1), .45)


def floor(x0, y0, x1, y1, z, c=FLOOR, m='stone_v', collide=True, down=0.5, edge=None):
    b.box(f'{m}:{edge or c}', (x0, y0, z - down), (x1, y1, z), top=f'{m}:{c}', skip='z', collide=collide, name='floor')


def stripe(x0, y0, x1, y1, z, c=STRIPE, m='stone_v'):
    b.quad(f'{m}:{c}', (x0, y0, z + 0.004), (x1, y0, z + 0.004), (x1, y1, z + 0.004), (x0, y1, z + 0.004), face=(0, 0, 1))


def roofslab(x0, y0, x1, y1):
    b.box(P('#A59C90'), (x0, y0, SOF), (x1, y1, SOF + 0.2), collide=True, name='roofslab', skip='z')
    b.quad(P(CEIL), (x0, y0, SOF), (x1, y0, SOF), (x1, y1, SOF), (x0, y1, SOF), face=(0, 0, -1))


def tubelight(x, y, z, rot=0, L=1.2, name=None, power=11, rng=9, m='emit_tube'):
    with b.at((x, y, z), rot):
        b.box(pt('#E8E8E4'), (-L / 2, -0.035, -0.03), (L / 2, 0.035, 0))
        b.box(m, (-L / 2 + 0.03, -0.02, -0.06), (L / 2 - 0.03, 0.02, -0.03), skip='Z')
    if name:
        b.light(name, (x, y, z - 0.25), color='#F2F4FF', power=power, range=rng)


def pipe(pts, c='#D8D2C6', r=0.03):
    for i in range(len(pts) - 1):
        b.tube(pt(c), pts[i], pts[i + 1], r, 6)


# court facades -------------------------------------------------------------------------------
def facade(a, c, zf, bays, inner=PEACH_IN, zbase=0.0):
    """One side of a court, court on the RIGHT when walking from a to c. bays: (s0, s1, kind) with
    kind open | bench | wall | none. Mauve-brown column fronts and beam band, cream parapet above."""
    ax, ay = a; bx, by = c
    L = math.hypot(bx - ax, by - ay)
    ang = math.degrees(math.atan2(by - ay, bx - ax))
    wl(a, c, HEAD, TOP, PEACH_IN, PEACH, t=0.24, name='beam')
    with b.at((ax, ay, 0), ang):
        b.box(P(BAND), (0, -0.17, HEAD - 0.02), (L, -0.12, HEAD + 0.2), skip='Y')
        b.quad(P(PEACH_IN), (0, -0.12, HEAD), (L, -0.12, HEAD), (L, 0.12, HEAD), (0, 0.12, HEAD), face=(0, 0, -1))
        b.box(P('#CDB9A4'), (0, -0.15, TOP), (L, 0.15, TOP + 0.05))
        cur = 0.0
        for (s0, s1, kind) in bays:
            if s0 > cur + 1e-3:     # solid strip between bays: a column
                x0, x1 = cur, s0
                b.box(P(PEACH), (x0, -0.2, zbase), (x1, 0.2, HEAD), collide=True, name='col', skip='zZ')
                if x1 - x0 < 0.6:
                    b.quad(P(BAND), (x0, -0.204, zbase), (x1, -0.204, zbase), (x1, -0.204, HEAD), (x0, -0.204, HEAD), face=(0, -1, 0))
            if kind == 'wall':
                b.box(P(PEACH), (s0, -0.12, zbase), (s1, 0.12, HEAD), collide=True, name='wall', skip='zZ')
            elif kind == 'bench':
                w = s1 - s0
                b.box(f'stone_v:{GRANITE}', (s0, -0.2, zf - 0.1), (s1, 0.3, zf + 0.44), top=f'stone_v:{GRANITE}')
                b.box(f'stone_v:{GRANITE_D}', (s0, -0.23, zf + 0.44), (s1, 0.32, zf + 0.48))
                b.box(f'stone_v:{GRANITE}', (s0, 0.3, zf - 0.1), (s1, 0.38, zf + 0.92))
                b.collider_box((s0 + w / 2, 0.08, zf + 0.45), (w / 2, 0.31, 0.5), name='bench')
                nm = f'court_{round(ax)}_{round(ay)}_{round(s0)}'
                b.seat(nm, (s0 + w / 2, -0.02, zf + 0.48), -90)
            cur = s1
        if cur < L - 1e-3:
            b.box(P(PEACH), (cur, -0.2, zbase), (L, 0.2, HEAD), collide=True, name='col', skip='zZ')


# =============================================================================================
# foliage
def leaf_bush(cx, cy, z, rx, ry, rz_, n, cols, size=0.16, seed=1):
    r = random.Random(seed)
    for _ in range(n):
        a = r.random() * 2 * math.pi
        e = math.asin(r.random() ** 0.8)
        k = 0.72 + 0.3 * r.random()
        p = Vector((cx + math.cos(a) * math.cos(e) * rx * k, cy + math.sin(a) * math.cos(e) * ry * k, z + math.sin(e) * rz_ * k))
        nrm = Vector((math.cos(a) * math.cos(e) / rx, math.sin(a) * math.cos(e) / ry, math.sin(e) / rz_ + 0.35)).normalized()
        nrm = (nrm + Vector((r.random() - .5, r.random() - .5, r.random() - .5)) * 0.9).normalized()
        u = nrm.cross(Vector((0, 0, 1)))
        u = u.normalized() if u.length > 1e-3 else Vector((1, 0, 0))
        v = nrm.cross(u)
        s = size * (0.7 + r.random() * 0.7)
        c = r.choice(cols)
        dark = tuple(q * 0.55 for q in hex_rgb(c)[:3])
        b.poly('leaf_v', [p - v * s, p + u * s * 0.45, p + v * s, p - u * s * 0.45], face=nrm, cols=[dark, hex_rgb(c)[:3], hex_rgb(c)[:3], hex_rgb(c)[:3]])


def pot(x, y, z, r=0.17, h=0.28, c='#8E4A35', plant=('#3E6B2A', '#4F8433'), size=0.13, n=26, ph=0.45):
    b.cyl(pt(c), (x, y), r * 0.72, z, z + h, 10, r_top=r)
    b.cyl(pt('#3B2B20'), (x, y), r * 0.9, z + h - 0.03, z + h + 0.005, 10)
    leaf_bush(x, y, z + h, r * 1.3, r * 1.3, ph, n, plant, size, seed=int(x * 31 + y * 17))
    b.collider_cyl((x, y, z + 0.4), r, 0.4, name='pot')


# =============================================================================================
# goods and furniture
PACK = ['#D8342B', '#E9B928', '#1F5FA8', '#2E8B4A', '#F2F0EA', '#7B2D8B', '#E4692A', '#0F8C8C', '#C2185B', '#F4D35E', '#3A3F8F', '#9CCB3B', '#B5651D', '#5BB4E5', '#8E1B22']
LABEL = ['#FFFFFF', '#F7E27A', '#D8342B', '#1F3F7A', '#FFF3D6', '#111111', '#BFE3F2']


def item_box(x, w, d, h, c, lab, z, y0=0.02, lean=0.0):
    b.quad(pt(c), (x, y0, z), (x + w, y0, z), (x + w, y0 + lean, z + h), (x, y0 + lean, z + h), face=(0, -1, 0))
    b.quad(pt(c), (x, y0 + lean, z + h), (x + w, y0 + lean, z + h), (x + w, y0 + d, z + h), (x, y0 + d, z + h), face=(0, 0, 1))
    b.quad(pt(c), (x, y0, z), (x, y0 + d, z), (x, y0 + d, z + h), (x, y0 + lean, z + h), face=(-1, 0, 0))
    b.quad(pt(c), (x + w, y0, z), (x + w, y0 + d, z), (x + w, y0 + d, z + h), (x + w, y0 + lean, z + h), face=(1, 0, 0))
    if lab:
        a0, a1 = 0.3, 0.68
        b.quad(pt(lab), (x + w * .1, y0 + lean * a0 - .003, z + h * a0), (x + w * .9, y0 + lean * a0 - .003, z + h * a0),
               (x + w * .9, y0 + lean * a1 - .003, z + h * a1), (x + w * .1, y0 + lean * a1 - .003, z + h * a1), face=(0, -1, 0))


def item_bottle(x, r, h, c, cap, z, y=0.09, lab=None, n=6):
    b.cyl(pt(c), (x, y), r, z, z + h * 0.66, n, cap=False)
    b.cyl(pt(c), (x, y), r, z + h * 0.66, z + h * 0.88, n, cap=False, r_top=r * 0.38)
    b.cyl(pt(cap), (x, y), r * 0.42, z + h * 0.86, z + h, 5, cap=True)
    if lab:
        b.cyl(pt(lab), (x, y), r * 1.03, z + h * 0.24, z + h * 0.5, n, cap=False)


def stock(L, z, gap, depth, theme, r):
    """Fill one shelf board (length L, facing -Y, board top at z, free height gap) with packs."""
    x = 0.03
    while x < L - 0.07:
        c, lab = r.choice(PACK), r.choice(LABEL)
        kind = r.choice(theme)
        run = r.randint(2, 4)
        if kind == 'box':
            w, h = r.uniform(.1, .2), min(gap * .85, r.uniform(.16, .28))
            f = lambda x: item_box(x, w - .008, depth * .8, h, c, lab, z)
        elif kind == 'flat':
            w, h = r.uniform(.16, .24), r.uniform(.045, .07)
            def f(x, w=w, h=h):
                for k in range(max(2, int(min(gap * .8, .26) / h))):
                    item_box(x, w - .01, depth * .7, h * .92, c if k % 2 == 0 else r.choice([c, c, lab]), None, z + k * h)
                b.quad(pt(lab), (x + .02, .015, z + .012), (x + w - .03, .015, z + .012), (x + w - .03, .015, z + h * 1.7), (x + .02, .015, z + h * 1.7), face=(0, -1, 0))
        elif kind == 'pouch':
            w, h = r.uniform(.15, .2), min(gap * .88, r.uniform(.2, .27))
            f = lambda x: item_box(x, w - .006, depth * .45, h, c, lab, z, lean=.07)
        elif kind == 'bottle':
            rr, h = r.uniform(.035, .05), min(gap * .9, r.uniform(.2, .28))
            w = rr * 2 + .012
            cap = r.choice(PACK)
            f = lambda x: item_bottle(x + rr, rr, h, c, cap, z, lab=lab)
        elif kind == 'jar':
            rr, h = r.uniform(.05, .065), min(gap * .8, .17)
            w = rr * 2 + .012
            cap = r.choice(['#C81E24', '#1F5FA8', '#F2F0EA'])
            def f(x, rr=rr, h=h):
                b.cyl(pt(c), (x + rr, .1), rr, z, z + h * .8, 7, cap=False)
                b.cyl(pt(cap), (x + rr, .1), rr * .9, z + h * .8, z + h, 7)
        elif kind == 'books':
            w, h = .22, r.uniform(.05, .2)
            def f(x, w=w, h=h):
                n = max(2, int(h / .022))
                for k in range(n):
                    j = r.uniform(-.008, .008)
                    item_box(x + j, w - .02, depth * .75, .019, r.choice([c, c, '#F2F0EA', '#3A3F8F', '#C2185B']), None, z + k * .021)
        elif kind == 'carton':
            w, h = r.uniform(.28, .4), min(gap * .8, r.uniform(.2, .3))
            c = r.choice(['#B98B5B', '#A87C4F', '#C29A6A'])
            f = lambda x: item_box(x, w - .02, depth * .85, h, c, r.choice(['#D8342B', '#1F5FA8', '#E8DCC2']), z)
        else:   # tub: household plastic
            w, h = r.uniform(.2, .28), min(gap * .85, r.uniform(.14, .24))
            c = r.choice(['#E4692A', '#1F7FC1', '#D8342B', '#2E9B5A', '#E86FA5', '#6FC3E8'])
            def f(x, w=w, h=h):
                b.cyl(pt(c), (x + w / 2, .15), w * .36, z, z + h, 9, r_top=w * .47, cap=False)
                b.cyl(pt(c), (x + w / 2, .15), w * .45, z + h - .012, z + h - .01, 9)
        for _ in range(run):
            if x + w > L - .02:
                x = L
                break
            f(x)
            x += w
        x += r.choice([.01, .01, .02, .07])


def shelf(L, theme, levels=(0.12, 0.46, 0.82, 1.16, 1.48), top=1.86, depth=0.33, edge='#E5702A', seed=1, collide=True, back=True, ends=True):
    """Single-sided shop shelving, front along local -Y at y=0, uprights every ~1 m."""
    r = random.Random(seed)
    n = max(1, round(L / 1.05))
    for i in range(n + 1):
        x = L * i / n
        b.box(pt('#F1F0EC'), (x - .02, depth - .04, 0), (x + .02, depth, top), skip='zY')
    if back:
        b.quad(pt('#4B4D50'), (0, depth - .01, .1), (L, depth - .01, .1), (L, depth - .01, top), (0, depth - .01, top), face=(0, -1, 0))
    for i, z in enumerate(levels):
        d = depth
        b.box(pt('#ECEAE4'), (0, 0, z - .025), (L, d, z), skip='Y')
        b.quad(pt(edge), (0, -.006, z - .05), (L, -.006, z - .05), (L, -.006, z + .012), (0, -.006, z + .012), face=(0, -1, 0))
        k = .3
        while k < L - .1:
            b.quad(pt('#FBF6D9'), (k, -.009, z - .042), (k + .07, -.009, z - .042), (k + .07, -.009, z + .002), (k, -.009, z + .002), face=(0, -1, 0))
            k += r.uniform(.3, .6)
        gap = (levels[i + 1] if i + 1 < len(levels) else top + .1) - z - .04
        stock(L, z, gap, d - .04, theme[i % len(theme)] if isinstance(theme[0], (list, tuple)) else theme, r)
    b.box(pt('#ECEAE4'), (0, .02, 0), (L, depth, .09), skip='zZY')
    if ends:
        for x in (0, L):
            b.box(pt('#F1F0EC'), (x - .012, 0, 0), (x + .012, depth, top - .25), skip='z')
    if collide:
        b.collider_box((L / 2, depth / 2, top / 2), (L / 2, depth / 2, top / 2), name='shelf')


def gondola(x, y0, y1, themeL, themeR, seed, d=0.33, **kw):
    """Double-sided island along Y, centred on x."""
    L = y1 - y0
    with b.at((x - d, y1, F1), -90):    # faces -X
        shelf(L, themeL, seed=seed, collide=False, depth=d, **kw)
    with b.at((x + d, y0, F1), 90):     # faces +X
        shelf(L, themeR, seed=seed + 50, collide=False, depth=d, **kw)
    b.collider_box((x, (y0 + y1) / 2, F1 + 0.93), (d, L / 2, 0.93), name='gondola')


def fridge(c, w=0.72, d=0.66, h=2.02, title='COLD DRINKS', seed=1, tcol='#FFFFFF'):
    """Upright display fridge, front at y=0 facing -Y, centred on x=0."""
    r = random.Random(seed)
    b.box(pt(c), (-w / 2, .02, 0), (w / 2, d, h), skip='zy')
    b.box(pt(c), (-w / 2, 0, 0), (w / 2, .02, .22), skip='zY')
    b.box(pt(c), (-w / 2, -.02, h - .3), (w / 2, .02, h), skip='Y')
    b.text(pt(tcol), title, (0, -.024, h - .15), -90, .085, w * .86)
    b.quad(pt('#E9EEF0'), (-w / 2 + .05, d * .7, .22), (w / 2 - .05, d * .7, .22), (w / 2 - .05, d * .7, h - .3), (-w / 2 + .05, d * .7, h - .3), face=(0, -1, 0))
    for sx in (-1, 1):
        b.box('emit_tube', (sx * (w / 2 - .055) - .012, .03, .26), (sx * (w / 2 - .055) + .012, .05, h - .33), skip='zZY')
        b.box(pt('#2B2C2F'), (sx * (w / 2 - .02) - .02, -.01, .22), (sx * (w / 2 - .02) + .02, .02, h - .3), skip='Y')
    cols = ['#D4212A', '#E9862A', '#3AA651', '#2F6FC0', '#F0E9D0', '#7A3A1E', '#DDE9EF', '#E9D23A']
    for k in range(5):
        z = .28 + k * .29
        b.box(pt('#D5DADC'), (-w / 2 + .06, .06, z - .015), (w / 2 - .06, d * .68, z), skip='zY')
        x = -w / 2 + .11
        while x < w / 2 - .09:
            cc = r.choice(cols)
            for _ in range(r.randint(1, 3)):
                if x > w / 2 - .09: break
                item_bottle(x, .034, .235, cc, r.choice(cols), z, y=.12, lab=r.choice(LABEL), n=5)
                x += .076
    b.quad('glass_pane', (-w / 2 + .04, .0, .22), (w / 2 - .04, .0, .22), (w / 2 - .04, .0, h - .3), (-w / 2 + .04, .0, h - .3))
    b.box(pt('#C9CCCE'), (w / 2 - .1, -.04, .9), (w / 2 - .075, -.012, 1.3))
    b.collider_box((0, d / 2, h / 2), (w / 2, d / 2, h / 2), name='fridge')


def bucket(x, y, z, c, r=.15, h=.27, stack=1):
    for k in range(stack):
        zz = z + k * .07
        b.cyl(pt(c), (x, y), r * .74, zz, zz + h, 11, r_top=r, cap=False)
        b.cyl(pt(c), (x, y), r * 1.05, zz + h - .025, zz + h, 11, cap=False)
    b.cyl(pt('#33363A' if stack == 1 else c), (x, y), r * .93, zz + h - .06, zz + h - .055, 11)


def mug(x, y, z, c):
    b.cyl(pt(c), (x, y), .05, z, z + .13, 8, r_top=.062, cap=False)
    b.cyl(pt(c), (x, y), .057, z + .1, z + .102, 8)
    b.box(pt(c), (x + .055, y - .01, z + .03), (x + .1, y + .01, z + .11))


def rolled_mattress(x, y, z, c, stripec, r=.2, L=.95, rot=0, lying=False):
    n = 14
    if not lying:
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p0, p1 = (x + math.cos(a0) * r, y + math.sin(a0) * r), (x + math.cos(a1) * r, y + math.sin(a1) * r)
            cc = c if i % 2 else stripec
            b.quad(pt(cc), (*p0, z), (*p1, z), (*p1, z + L), (*p0, z + L))
        for k in range(5):
            rr = r * (1 - k * .19)
            b.cyl(pt(c if k % 2 else '#E9E1D0'), (x, y), rr, z + L - .01, z + L + .002 * (k + 1), n)
        for q in (.25, .72):
            b.cyl(pt('#C9B68A'), (x, y), r * 1.02, z + L * q, z + L * q + .03, n, cap=False)
        b.collider_cyl((x, y, z + L / 2), r, L / 2, name='mattress')


def crate(x, y, z, c, w=.52, d=.36, h=.28, rot=0):
    with b.at((x, y, z), rot):
        b.box(pt(c), (-w / 2, -d / 2, 0), (w / 2, d / 2, h), skip='Zz')
        t = .03
        dk = '#%02X%02X%02X' % tuple(int(int(c[i:i + 2], 16) * .62) for i in (1, 3, 5))
        b.quad(pt(dk), (-w / 2 + t, -d / 2 + t, h * .55), (w / 2 - t, -d / 2 + t, h * .55), (w / 2 - t, d / 2 - t, h * .55), (-w / 2 + t, d / 2 - t, h * .55), face=(0, 0, 1))
        for (p, q) in (((-w / 2, -d / 2), (w / 2, -d / 2 + t)), ((-w / 2, d / 2 - t), (w / 2, d / 2)), ((-w / 2, -d / 2), (-w / 2 + t, d / 2)), ((w / 2 - t, -d / 2), (w / 2, d / 2))):
            b.box(pt(c), (*p, h * .55), (*q, h), skip='z')
        for sx in (-1, 1):
            b.quad(pt(dk), (sx * w * .25 - .07, -d / 2 - .003, h * .3), (sx * w * .25 + .07, -d / 2 - .003, h * .3), (sx * w * .25 + .07, -d / 2 - .003, h * .7), (sx * w * .25 - .07, -d / 2 - .003, h * .7), face=(0, -1, 0))


def water_jar(x, y, z, c='#7E6BC4'):
    b.cyl(pt(c), (x, y), .135, z, z + .33, 12, cap=False)
    b.cyl(pt(c), (x, y), .135, z + .33, z + .42, 12, r_top=.035, cap=False)
    b.cyl(pt('#E8E8F2'), (x, y), .036, z + .42, z + .47, 8)
    for q in (.08, .2):
        b.cyl(pt('#6554A6'), (x, y), .139, z + q, z + q + .02, 12, cap=False)


def chair_red(rot=0):
    """Red Chillies chair at the local origin, facing -Y."""
    c = '#C3222B'
    for sx in (-.19, .19):
        b.box(pt(c), (sx - .015, -.19, 0), (sx + .015, -.16, .45), skip='zZ')
        b.box(pt(c), (sx - .015, .17, 0), (sx + .015, .2, .92), skip='z')
    b.box(pt('#A81A22'), (-.21, -.21, .44), (.21, .19, .475))
    for z in (.62, .8):
        b.box(pt(c), (-.19, .175, z), (.19, .195, z + .07), skip='xX')


def table_set(x, y, z, name, plates=0, seats=True, rot=0, chairs=4):
    """1.1 m table with two chairs on each X side (tucked in). One collider for the whole set."""
    r = random.Random(int(x * 13 + y * 7))
    with b.at((x, y, z), rot):
        w, d, h = .37, .56, .75
        b.box(pt('#3A2A2A'), (-w, -d, h - .03), (w, d, h + .004), skip='z')
        for (p, q) in (((-w - .02, -d - .02), (w + .02, -d)), ((-w - .02, d), (w + .02, d + .02)), ((-w - .02, -d), (-w, d)), ((w, -d), (w + .02, d))):
            b.box(pt('#C3222B'), (*p, h - .045), (*q, h + .008))
        for sx in (-w + .05, w - .05):
            for sy in (-d + .06, d - .06):
                b.box(pt('#A81A22'), (sx - .02, sy - .02, 0), (sx + .02, sy + .02, h - .04), skip='zZ')
        for sx, look in ((-1, 0), (1, 180)):
            for sy in (-.28, .28):
                with b.at((sx * .62, sy, 0), facing(look) + r.uniform(-7, 7)):
                    chair_red()
        # sauce, napkins, water
        item_bottle(-.05, .025, .17, '#C81E24', '#F2F0EA', h, y=.0, n=6)
        item_bottle(.05, .025, .17, '#2E6B35', '#F2F0EA', h, y=.03, n=6)
        b.box(pt('#E8E4DA'), (-.07, .1, h), (.07, .16, h + .09), skip='z')
        for k in range(plates):
            sx = -1 if k % 2 == 0 else 1
            sy = -.28 if k < 2 else .28
            plate(sx * .2, sy, h + .008, r)
        b.collider_box((0, 0, .47), (.8, .58, .47), name='tableset')


def plate(x, y, z, r):
    """Red compartment plate with food."""
    b.box(pt('#B51F28'), (x - .13, y - .18, z), (x + .13, y + .18, z + .018), skip='z')
    food = [('#D9862B', -.06, -.09), ('#F1E6C6', .06, -.09), ('#7A3B17', -.06, .08), ('#5E8C2F', .06, .08)]
    for c, dx, dy in food:
        b.cyl(pt(c), (x + dx, y + dy), .048, z + .015, z + .036, 7, r_top=.03)
    b.cyl(pt('#E8C48A'), (x, y), .05, z + .03, z + .04, 8)


def counter(x0, y0, x1, y1, z, h, c, topc='#E8E4DA', top_over=.03):
    b.box(pt(c), (x0, y0, z), (x1, y1, z + h - .04), skip='zZ')
    b.box(pt(topc), (x0 - top_over, y0 - top_over, z + h - .04), (x1 + top_over, y1 + top_over, z + h))
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z + h / 2 + .1), ((x1 - x0) / 2 + .01, (y1 - y0) / 2 + .01, h / 2 + .1), name='counter')


def board(x, y, z, look, w, h, c, t=.06, m='paint_v', frame=None):
    """Sign board body; its face lies t in front of the point, lettering goes at board_face()."""
    with b.at((x, y, z), facing(look)):
        b.box(f'{m}:{c}', (-w / 2, -t, -h / 2), (w / 2, 0, h / 2), skip='Y')
        if frame:
            for (p, q) in (((-w / 2, -h / 2), (w / 2, -h / 2 + .03)), ((-w / 2, h / 2 - .03), (w / 2, h / 2)), ((-w / 2, -h / 2), (-w / 2 + .03, h / 2)), ((w / 2 - .03, -h / 2), (w / 2, h / 2))):
                b.box(pt(frame), (p[0], -t - .012, p[1]), (q[0], -t, q[1]), skip='Y')


def tboard(x, y, z, look, w, h, text, fg, bg, border=None, t=.03, bold=True, size=1.0):
    """Board with lettering in the same mesh (no extra draw call). | breaks lines."""
    lines = text.split('|')
    with b.at((x, y, z), facing(look)):
        b.box(pt(bg), (-w / 2, -t, -h / 2), (w / 2, 0, h / 2), skip='Y')
        if border:
            e = min(.022, h * .06)
            for (p, q) in (((-w / 2 + e, -h / 2 + e), (w / 2 - e, -h / 2 + 2 * e)), ((-w / 2 + e, h / 2 - 2 * e), (w / 2 - e, h / 2 - e)), ((-w / 2 + e, -h / 2 + e), (-w / 2 + 2 * e, h / 2 - e)), ((w / 2 - 2 * e, -h / 2 + e), (w / 2 - e, h / 2 - e))):
                b.quad(pt(border), (p[0], -t - .003, p[1]), (q[0], -t - .003, p[1]), (q[0], -t - .003, q[1]), (p[0], -t - .003, q[1]), face=(0, -1, 0))
        n = len(lines); lh = h * (.86 if n > 1 else 1) / n
        for i, l in enumerate(lines):
            b.text(pt(fg), l, (0, -t - .004, (n - 1) * lh / 2 - i * lh), -90, lh * (.6 if n > 1 else .56) * size, w * .88, bold=bold)


def shopno(n, x, y, z, look):
    """The little blue enamel number plates."""
    with b.at((x, y, z), facing(look)):
        b.box(pt('#1F2F7E'), (-.24, -.012, -.055), (.24, 0, .055), skip='Y')
        b.text(pt('#FFFFFF'), f'SHOP NO - {n}', (0, -.015, 0), -90, .055, .43)


def glazing(a, c, z0, z1, fc, mull=(), transom=None, f=.055, glass=True, collide=True, gaps=()):
    """Framed shopfront between plan points a and c. mull: distances of mullions; gaps: (s0, s1) without glass
    below the transom (a door goes there)."""
    ax, ay = a; bx, by = c
    L = math.hypot(bx - ax, by - ay)
    ang = math.degrees(math.atan2(by - ay, bx - ax))
    h = f / 2
    m = pt(fc)
    with b.at((ax, ay, 0), ang):
        b.box(m, (0, -h, z1 - f), (L, h, z1))
        for s in [0.0, *mull, L - f]:
            b.box(m, (s, -h, z0), (s + f, h, z1))
        edges = [0.0, *mull, L - f]
        for i in range(len(edges) - 1):
            s0, s1 = edges[i], edges[i + 1]
            gap = any(g0 < (s0 + s1) / 2 < g1 for g0, g1 in gaps)
            if transom:
                b.box(m, (s0, -h, transom - h), (s1, h, transom + h))
            if not gap:
                b.box(m, (s0, -h, z0), (s1, h, z0 + f))
            lo = (transom if gap else z0)
            if glass and lo is not None:
                b.quad('glass_pane', (s0, 0, lo), (s1, 0, lo), (s1, 0, z1), (s0, 0, z1))
            if collide:
                if not gap:
                    b.collider_box(((s0 + s1) / 2 + h, 0, (z0 + z1) / 2), ((s1 - s0) / 2 + h, .04, (z1 - z0) / 2), name='glazing')
                elif transom and z1 - transom > .1:
                    b.collider_box(((s0 + s1) / 2, 0, (transom + z1) / 2), ((s1 - s0) / 2, .04, (z1 - transom) / 2), name='glazing')


def ac_unit(x, y, z, look):
    with b.at((x, y, z), facing(look)):
        b.box(pt('#E4E2DA'), (-.4, -.34, 0), (.4, -.04, .56))
        b.cyl(pt('#2C2D30'), (0, 0), .001, 0, .001, 3)
        n = 14
        ring = [(-.1 + math.cos(2 * math.pi * i / n) * .22, -.343, .28 + math.sin(2 * math.pi * i / n) * .22) for i in range(n)]
        b.poly(pt('#34363A'), ring, face=(0, -1, 0))
        for k in range(5):
            b.box(pt('#8C8E90'), (-.32, -.352, .1 + k * .09), (.12, -.345, .108 + k * .09))
        for sx in (-.3, .3):
            b.box(pt('#6B4A36'), (sx - .02, -.36, -.05), (sx + .02, 0, 0))


def dustbin(x, y, z, c='#1E4FA8', rot=0):
    with b.at((x, y, z), rot):
        b.box(pt(c), (-.26, -.3, .08), (.26, .3, .95), skip='zZ')
        b.box(pt(c), (-.29, -.34, .95), (.29, .33, 1.03))
        for sx in (-.27, .27):
            b.cyl(pt(DARK), (sx, .24), .09, .0, .12, 8)
        b.collider_box((0, 0, .52), (.28, .33, .52), name='bin')


# =============================================================================================
#                                      THE BUILDING
# =============================================================================================
# ---- floors
floor(-26.4, -7.4, -22.0, 7.2, F0, PORCHF, down=1.0)
stripe(-22.35, -7.3, -22.2, 7.1, F0, '#E9E7DE'); stripe(-26.3, -4.35, -22.35, -4.2, F0, '#E9E7DE'); stripe(-26.3, 4.2, -22.35, 4.35, F0, '#E9E7DE')
floor(-22.0, -7.4, -11.0, 6.2, F0, '#AD7F6E', 'paver_v', down=1.0)
# grey paver bands across the pink ones (front court)
for x in (-21.7, -18.95, -16.2, -13.45):
    stripe(x - .3, -7.4, x + .3, 6.2, F0, '#6A6461', 'paver_v')
for y in (-6.6, -3.65, 2.35, 5.1):
    for x0, x1 in ((-22, -22), (-21.4, -19.25), (-18.65, -16.5), (-15.9, -13.75), (-13.15, -11)):
        if x1 > x0: stripe(x0, y - .3, x1, y + .3, F0, '#6A6461', 'paver_v')
# apron and the low steps up to the road
floor(-28.3, -5.0, -26.4, 5.0, F0, PORCHF, down=1.0)
floor(-28.7, -5.0, -28.3, 5.0, F0 + .14, PORCHF, down=1.0)
floor(-35.0, -5.0, -28.7, 5.0, F0 + .28, '#8A8F8A', down=1.0)
for x in (-28.3, -28.7):
    stripe(x - .06, -5, x - .01, 5, F0 + (.14 if x > -28.5 else .28), '#D9D6CC')

floor(-23.6, 6.1, -11.0, 18.7, F1, FLOOR)                     # mart
floor(-23.9, -18.7, -7.65, -7.4, F1, FLOOR)                  # laundry, salon, Pragati and their verandah
floor(-11.0, -7.4, -7.65, 12.6, F1, FLOOR)                   # lobby and Kheteshwar
floor(-7.65, -10.6, -7.30, 8.4, F1 + (F2 - F1) / 2, FLOOR)    # two broad steps in the lobby
stripe(-7.65, -10.4, -7.58, 8.3, F1 + (F2 - F1) / 2, STRIPE); stripe(-7.30, -10.4, -7.23, 8.3, F2, STRIPE)
floor(-7.30, 5.7, 10.95, 18.7, F2, FLOOR)                    # SBI wing
floor(-7.30, -18.7, 16.75, -7.5, F2, FLOOR)                  # back shops
floor(-7.30, -7.5, -6.8, 5.7, F2, FLOOR)
floor(7.5, -7.5, 16.75, 5.7, F2, FLOOR)
floor(10.95, 5.7, 18.9, 12.9, F2, FLOOR)
floor(16.75, -12.35, 26.4, 8.29, F2, FLOOR2, down=1.8, edge='#7D7369')
floor(-6.8, -7.5, 7.5, 5.7, C2, '#6B6864', 'paver_v', down=.7)   # back court
for x in (-3.2, .35, 3.9):
    stripe(x - .12, -7.5, x + .12, 5.7, C2, '#8D867E', 'paver_v')
# light stripe lines in the dark verandah floors
for (x0, y0, x1, y1, z) in ((-21.1, -7.95, -7.7, -7.87, F1), (-21.1, -9.95, -7.7, -9.87, F1), (-10.5, -7.8, -10.42, 8.2, F1), (-8.3, -7.8, -8.22, 8.2, F1),
                            (-6.6, 6.25, 10.2, 6.33, F2), (-6.6, 7.85, 10.2, 7.93, F2), (-6.6, -7.95, 10.2, -7.87, F2), (-6.6, -9.95, 10.2, -9.87, F2),
                            (8.0, -7.8, 8.08, 6.2, F2), (9.8, -9.8, 9.88, 3.0, F2)):
    stripe(x0, y0, x1, y1, z)
for x in (-18.5, -15.5, -12.5):
    stripe(x, -9.87, x + .07, -7.95, F1)
for x in (-3.5, 0, 3.5, 7.0):
    stripe(x, 6.33, x + .07, 7.85, F2); stripe(x, -9.87, x + .07, -7.95, F2)

# ---- flat roofs
for q in ((-23.6, 6.1, -11.0, 18.7), (-23.9, -18.7, -6.9, -7.3), (-11.1, -7.3, -6.7, 5.7), (-11.1, 5.7, 10.95, 18.7), (-6.9, -18.7, 16.7, -7.4), (7.4, -7.4, 16.7, 5.7), (10.95, 5.7, 16.7, 16.5)):
    roofslab(*q)
b.box(P('#A59C90'), (16.7, 8.3, SOF), (18.85, 13.0, SOF + .2), collide=True, name='roofslab')

# ---- outer walls (plinth to parapet)
OUT = PEACH
def outer(a, c, ops=(), z1=TOP):
    wl(a, c, DEEP, z1, OUT, OUT, ops, name='outer')
    ax, ay = a; bx, by = c
    L = math.hypot(bx - ax, by - ay); ang = math.degrees(math.atan2(by - ay, bx - ax))
    with b.at((ax, ay, 0), ang):
        b.box(P('#CDB9A4'), (-.1, -.15, z1), (L + .1, .15, z1 + .05))
        b.box(P('#8F7F72'), (0, .11, DEEP), (L, .135, F1 + .02), skip='yz')     # dark plinth, outside = left
        b.box(P(BAND), (0, .11, HEAD + .1), (L, .15, HEAD + .26), skip='y')


def win(s, w=1.0, z0=F1 + 1.75, z1=F1 + 2.45):
    return dict(s=s, w=w, z0=z0, z1=z1, kind='win')


# outside is on the left of each run: go round clockwise seen from above
mart_w = [win(2.0), win(5.0), win(8.0)]
outer((-23.49, 7.2), (-23.49, 18.59), mart_w)
back_w = [win(s, 1.1) for s in (2, 5, 8, 14.5, 18, 21.5, 25, 28.5, 31.5)]
outer((-23.49, 18.59), (10.84, 18.59), back_w)
outer((10.84, 18.59), (10.84, 16.49))
outer((10.84, 16.49), (15.35, 16.49), [win(1.6, 1.1)])
outer((15.35, 16.49), (18.80, 12.82), [win(1.8, 1.2)])
outer((18.80, 12.82), (18.80, 8.29))
outer((16.68, -12.24), (16.68, -18.65))
lau_w = [win(s, 1.0) for s in (2, 5.5, 9, 13, 17, 21, 25, 29, 33, 37)]
outer((16.68, -18.65), (-23.79, -18.65), lau_w)
outer((-23.79, -18.65), (-23.79, -7.4), [win(3, 1.0), win(6, 1.0)])
glass_runs = [((-23.49, 7.2), 90, mart_w), ((-23.49, 18.59), 0, back_w), ((10.84, 16.49), 0, [win(1.6, 1.1)]), ((15.35, 16.49), math.degrees(math.atan2(-3.67, 3.45)), [win(1.8, 1.2)]),
              ((16.68, -18.65), 180, lau_w), ((-23.79, -18.65), 90, [win(3, 1.0), win(6, 1.0)])]
for (o, ang, ws) in glass_runs:
    with b.at((o[0], o[1], 0), ang):
        for w_ in ws:
            s, w, z0, z1 = w_['s'], w_['w'], w_['z0'], w_['z1']
            b.quad(pt('#3D4A4C'), (s, .02, z0), (s + w, .02, z0), (s + w, .02, z1), (s, .02, z1), face=(0, 1, 0))
            b.box(P('#D9C3AB'), (s - .12, .1, z1), (s + w + .12, .42, z1 + .07))                 # chajja
            for k in range(6):
                b.tube(pt('#E8E4DA'), (s + w * (k + .5) / 6, .09, z0), (s + w * (k + .5) / 6, .09, z1), .008, 4)
            b.tube(pt('#E8E4DA'), (s, .09, (z0 + z1) / 2), (s + w, .09, (z0 + z1) / 2), .008, 4)

# ---- party walls (white inside the shops, peach towards the public side)
wl((-11.0, 6.4), (-11.0, 18.6), F1 - .1, SOF, WHITE, PEACH_IN)                             # mart | Kheteshwar
wl((-23.5, 15.95), (-11.0, 15.95), F1, SOF, WHITE, WHITE)                               # mart back store
wl((-21.25, -10.4), (-21.25, -7.4), F1, SOF, PEACH_IN, WHITE, t=.16)                    # ATM | verandah (left = -X = inside the ATM)
wl((-23.8, -10.4), (-21.17, -10.4), F1, SOF, WHITE, WHITE)
wl((-17.5, -18.6), (-17.5, -10.4), F1, SOF, WHITE, WHITE)
wl((-13.0, -18.6), (-13.0, -10.4), F1, SOF, WHITE, WHITE)
wl((-23.8, -16.6), (-7.7, -16.6), F1, SOF, WHITE, WHITE)
wl((-7.65, -18.6), (-7.65, -10.4), F1, SOF, PEACH_IN, PEACH_IN)
wl((-3.0, -18.6), (-3.0, -10.4), F2, SOF, WHITE, WHITE)
wl((.7, -18.6), (.7, -10.4), F2, SOF, WHITE, WHITE)
wl((5.1, -18.6), (5.1, -10.4), F2, SOF, WHITE, WHITE)
wl((10.35, -18.6), (10.35, -10.4), F2, SOF, WHITE, WHITE)
wl((-3.0, -15.0), (10.35, -15.0), F2, SOF, WHITE, WHITE)
wl((-11.0, 12.6), (-7.8, 12.6), F1, SOF, WHITE, WHITE)
wl((-7.8, 8.3), (-7.8, 18.6), F1, SOF, WHITE, WHITE)
wl((-7.8, 13.6), (10.85, 13.6), F2, SOF, WHITE, WHITE)

# ---- front court: mart side (y = 6.2), lobby side (x = -11), shop side (y = -7.4)
MF = 6.2
facade((-20.2, MF), (-11.0, MF), F1, [(.12, 3.35, 'none'), (3.62, 5.1, 'none'), (5.37, 7.6, 'none')], zbase=0)
facade((-11.0, MF), (-11.0, -7.4), F1, [(.5, 2.55, 'open'), (2.85, 5.05, 'open'), (5.35, 7.55, 'open'), (7.85, 10.05, 'open'), (10.35, 11.5, 'open'), (11.8, 13.4, 'wall')])
facade((-11.0, -7.4), (-21.2, -7.4), F1, [(.2, 2.4, 'wall'), (2.4, 5.0, 'open'), (5.3, 6.85, 'bench'), (7.15, 10.1, 'open')])
# ---- back court
facade((-6.8, 5.7), (7.5, 5.7), F2, [(.3, 2.6, 'open'), (2.9, 4.5, 'bench'), (4.8, 8.6, 'open'), (8.9, 10.2, 'bench'), (10.5, 12.4, 'open'), (12.4, 14.0, 'wall')], zbase=.2)
facade((7.5, 5.7), (7.5, -7.5), F2, [(.3, 2.9, 'open'), (3.2, 5.8, 'open'), (6.1, 7.7, 'bench'), (8.0, 10.6, 'open'), (10.9, 12.9, 'open')], zbase=.2)
facade((7.5, -7.5), (-6.8, -7.5), F2, [(.3, 2.9, 'open'), (3.2, 4.8, 'bench'), (5.1, 7.9, 'open'), (8.2, 9.8, 'bench'), (10.1, 13.9, 'open')], zbase=.2)
facade((-6.8, -7.5), (-6.8, 5.7), F2, [(.4, 2.6, 'open'), (2.9, 5.1, 'open'), (5.4, 7.6, 'open'), (7.9, 10.1, 'open'), (10.4, 12.8, 'open')], zbase=.2)

# =============================================================================================
# entrance porch: round columns, two flat canopies, a tiled gable in between
for sy in (1, -1):
    y0, y1 = (4.5, 7.15) if sy > 0 else (-7.35, -4.7)
    b.box(P(PEACH), (-26.55, y0, 2.95), (-20.5 if sy > 0 else -21.2, y1, 3.86), collide=True, name='canopy', top=P('#A59C90'))
    for x in (-25.8, -21.9):
        y = sy * 5.05
        b.cyl(P(PEACH), (x, y), .27, F0 - .1, 2.95, 20, collide=True, cap=False, name='pillar')
        b.cyl(P(PEACH), (x, y), .24, 3.86, 4.75, 18, collide=True, cap=False, name='pillar')
        b.cyl(P('#C9B49C'), (x, y), .285, F0, F0 + .12, 20, cap=False)
    tubelight(-23.7, sy * 5.9, 2.95, 0, 1.2, f'canopy{"L" if sy > 0 else "R"}', 12, 10)


def gable_roof(x0, x1, y0, y1, eave, pitch, along, soffit, thick=.16, rake='#F2D2AE', collide=True, name='gable'):
    """Open gable roof with sloped underside; ridge along 'x' or 'y'."""
    if along == 'y':
        with b.at((0, 0, 0), 90):
            return gable_roof(y0, y1, -x1, -x0, eave, pitch, 'x', soffit, thick, rake, collide, name)
    ym, half = (y0 + y1) / 2, (y1 - y0) / 2
    k = math.tan(math.radians(pitch)); sl = 1 / math.cos(math.radians(pitch))
    zr = eave + half * k
    for s, ye in ((-1, y0), (1, y1)):
        b.quad('rooftile_dark', (x0, ye, eave), (x1, ye, eave), (x1, ym, zr), (x0, ym, zr), uv=[(x0, 0), (x1, 0), (x1, half * sl), (x0, half * sl)], face=(0, s, 1))
        b.quad(P(soffit), (x0, ye, eave - thick), (x1, ye, eave - thick), (x1, ym, zr - thick), (x0, ym, zr - thick), face=(0, -s, -1))
        b.quad(P(rake), (x0, ye, eave - thick), (x1, ye, eave - thick), (x1, ye, eave), (x0, ye, eave), face=(0, s, 0))
        for x, f in ((x0, -1), (x1, 1)):
            b.quad(P(rake), (x, ye, eave - thick), (x, ym, zr - thick), (x, ym, zr), (x, ye, eave), face=(f, 0, 0))
        if collide:
            b.collider_ramp(((x0 + x1) / 2, ye, eave), ((x0 + x1) / 2, ym, zr), x1 - x0, thick, name=name)
    n = int((x1 - x0) / .42)
    for i in range(n):          # ridge tiles
        a0, a1 = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        for s in (-1, 1):
            b.quad('rooftile_dark', (a0, ym + s * .15, zr - .02), (a1, ym + s * .15, zr - .02), (a1 - .03, ym, zr + .09), (a0, ym, zr + .07), uv=[(a0, .3), (a1, .3), (a1, .5), (a0, .5)], face=(0, s, 1))
    return zr


zr = gable_roof(-27.1, -20.6, -6.6, 6.6, 4.62, 24, 'y', '#F3DCC0')
for y in (-5.05, 0, 5.05):      # raking beams under the porch roof
    for s in (-1, 1):
        x_e, x_r = -23.85 + s * 3.05, -23.85
        ze, zz = 4.52, 4.62 + 3.25 * math.tan(math.radians(24)) - .2
        b.poly(P('#F0D3B4'), [(x_e, y - .13, ze - .22), (x_r, y - .13, zz - .32), (x_r, y - .13, zz), (x_e, y - .13, ze + .02)], face=(0, -1, 0))
        b.poly(P('#F0D3B4'), [(x_e, y + .13, ze - .22), (x_r, y + .13, zz - .32), (x_r, y + .13, zz), (x_e, y + .13, ze + .02)], face=(0, 1, 0))
        b.quad(P('#E3C6A6'), (x_e, y - .13, ze - .22), (x_e, y + .13, ze - .22), (x_r, y + .13, zz - .32), (x_r, y - .13, zz - .32), face=(0, 0, -1))
for x in (-25.8, -21.9):
    b.box(P('#F0D3B4'), (x - .15, -5.3, 4.36), (x + .15, 5.3, 4.66))
tubelight(-23.85, 0, 5.55, 90, 1.2, 'porch', 16, 13)
b.box(pt('#E8E8E4'), (-23.87, -.02, 5.55), (-23.83, .02, 5.9))
b.zone('porch', (-26.4, -7.4, F0), (-21.0, 7.2, 4.4), cam=6, indoor=.15)

# =============================================================================================
# mart front
DY = 7.2
wl((-23.5, DY), (-20.2, DY), F0 - .1, SOF, WHITE, PEACH, [dict(s=.35, w=1.85, z0=F1, z1=2.55, kind='gap')], name='martfront')
b.box(f'stone_v:{FLOOR}', (-23.15, DY - .3, F0), (-21.3, DY + .11, F1), collide=True, name='sill')
wl((-20.2, MF), (-20.2, DY), F0 - .1, TOP, PEACH, WHITE, name='martret')
wl((-23.6, DY), (-20.2, DY), SOF, TOP, PEACH, PEACH, name='martpar')
# two glass leaves, the marigold string above
b.door('mart_l', (-23.13, DY), F1 + .01, .91, 2.32, 0, 'metal_v:#B9BDBF', glass='glass_pane', swing=1, open=88)
b.door('mart_r', (-21.32, DY), F1 + .01, .91, 2.32, 180, 'metal_v:#B9BDBF', glass='glass_pane', swing=-1, open=88)
with b.shared('DET_all'):
    r = random.Random(3)
    for i in range(34):
        x = -23.2 + i * .06
        sag = .05 * math.sin(i / 33 * math.pi * 3) ** 2
        c = r.choice(['#F29A1F', '#F2B51F', '#E87817'])
        b.cyl(pt(c), (x, DY - .16), .036, 2.6 - sag, 2.66 - sag, 6, r_top=.02)
        if i % 5 == 2:
            for k in range(5):
                b.cyl(pt(r.choice(['#F29A1F', '#E87817', '#3E7A2C'])), (x, DY - .16), .03, 2.52 - k * .055 - sag, 2.57 - k * .055 - sag, 6, r_top=.018)
    # canopy board and the long fascia board, raised white letters on maroon-brown
    board(-23.6, 4.5, 3.42, -90, 5.0, 1.0, '#7E3336', .07, frame='#5B2426')
    b.text(pt('#F3F1EC'), 'J V SHETTY', (-23.6, 4.5 - .075, 3.62), -90, .3, 3.8, raise_=.05, side=pt('#9A8F88'))
    b.text(pt('#F3F1EC'), 'MEGA MART', (-23.6, 4.5 - .075, 3.2), -90, .3, 3.8, raise_=.05, side=pt('#9A8F88'))
    board(-15.9, MF - .13, 3.66, -90, 7.6, .72, '#83544C', .07, frame='#63403A')
    b.text(pt('#F3F1EC'), 'J V SHETTY MEGA MART', (-15.9, MF - .205, 3.66), -90, .36, 7.0, raise_=.05, side=pt('#9A8F88'))
    # bag hooks on the wall beside the door, bags hanging
    for z in (1.0, 1.5, 2.0):
        b.box(pt('#4A4D52'), (-21.2, DY - .15, z), (-20.35, DY - .125, z + .035))
        for k in range(5):
            b.box(pt('#4A4D52'), (-21.15 + k * .19, DY - .2, z - .05), (-21.13 + k * .19, DY - .12, z))
    def bag(x, z, c, w=.3, h=.42, d=.15, strap=True):
        with b.at((x, DY - .28, z), 0):
            b.poly(pt(c), [(-w / 2, -d / 2, .0), (w / 2, -d / 2, .0), (w / 2 * .92, -d / 2, h * .8), (w * .3, -d / 2 + .03, h), (-w * .3, -d / 2 + .03, h), (-w / 2 * .92, -d / 2, h * .8)], face=(0, -1, 0))
            dk = '#%02X%02X%02X' % tuple(int(int(c[i:i + 2], 16) * .7) for i in (1, 3, 5))
            b.quad(pt(dk), (-w / 2, -d / 2, 0), (-w / 2, d / 2, 0), (-w / 2 * .92, d / 2, h * .8), (-w / 2 * .92, -d / 2, h * .8), face=(-1, 0, 0))
            b.quad(pt(dk), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (w / 2 * .92, d / 2, h * .8), (w / 2 * .92, -d / 2, h * .8), face=(1, 0, 0))
            b.quad(pt(dk), (-w * .33, -d / 2 - .02, h * .1), (w * .33, -d / 2 - .02, h * .1), (w * .33, -d / 2 - .02, h * .48), (-w * .33, -d / 2 - .02, h * .48), face=(0, -1, 0))
            b.quad(pt(dk), (-w / 2, d / 2, 0), (-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), face=(0, 0, -1))
            b.tube(pt(c), (-.03, 0, h * .95), (0, .1, h + .1), .01, 4); b.tube(pt(c), (.03, 0, h * .95), (0, .1, h + .1), .01, 4)
    bag(-21.0, 1.52, '#22242A'); bag(-20.6, 1.5, '#2B3550', .28, .4); bag(-20.95, 1.0, '#B9A98C', .24, .38, .05); bag(-20.55, .98, '#7A2430', .3, .4)
    bag(-21.05, .24, '#3B4148', .34, .46, .2)
    # umbrella leaning on the wall
    b.tube(pt('#23252B'), (-20.45, DY - .3, F0), (-20.4, DY - .15, .85), .028, 6); b.tube(pt('#7A4A2C'), (-20.4, DY - .15, .85), (-20.4, DY - .14, .98), .012, 5)
    # milk crates and water jars stacked outside
    for (x, y, k, c, rt) in ((-25.75, 6.25, 0, '#C9202B', 4), (-25.75, 6.25, 1, '#C9202B', -3), (-25.75, 6.25, 2, '#C9202B', 6), (-25.1, 6.45, 0, '#E9B51E', -5), (-25.1, 6.45, 1, '#E9B51E', 3),
                             (-24.45, 6.55, 0, '#E9B51E', 8), (-25.7, 5.7, 0, '#E9B51E', 2), (-24.4, 6.55, 1, '#2A63B8', 0)):
        crate(x, y, F0 + k * .285, c, rot=rt)
    b.collider_box((-25.1, 6.3, .5), (.95, .4, .5), name='crates')
    for i in range(6):
        water_jar(-19.95 + (i % 3) * .3, MF - .52 + (i // 3) * -.3, F0)
    water_jar(-19.8, MF - .67, F0 + .47)
    b.collider_box((-19.65, MF - .67, .4), (.46, .32, .4), name='jars')
    dustbin(-16.05, MF - .62, F0, '#1E4FA8')

# storefront: red-framed glass, poster panel with a granite bench between
glazing((-20.08, MF + .02), (-16.85, MF + .02), F1, HEAD, '#8E1B22', mull=(1.05, 2.1), transom=2.45)
glazing((-14.83, MF + .02), (-12.6, MF + .02), F1, HEAD, '#8E1B22', mull=(1.1,), transom=2.45)
b.box(P(PEACH), (-16.58, MF - .02, F0), (-15.1, MF + .12, HEAD), collide=True, name='panel')
b.box(f'stone_v:{GRANITE}', (-16.58, MF - .4, F0), (-15.1, MF - .02, F0 + .46), top=f'stone_v:{GRANITE_D}', collide=True, name='bench')
b.box(pt('#1C67B4'), (-16.45, MF - .035, 1.15), (-15.23, MF - .02, 2.7), skip='Y')
b.box(P(PEACH), (-20.08, MF - .1, F0 - .1), (-16.85, MF + .12, F1), collide=True, name='kerb'); b.box(P(PEACH), (-14.83, MF - .1, F0 - .1), (-12.6, MF + .12, F1), collide=True, name='kerb')
b.sign('mart_poster', (-15.84, MF - .04, 1.95), -90, 'BUCKET|MUG|MATTRESS|TAALA|----|SAB|MILEGA', 1.1, 1.4, fg='#FFFFFF', bg='#1C67B4', border='#F4D35E')
b.sign('mart_timing', (-22.68, DY - .035, 2.0), -90, 'SHOP TIMING|08:00 AM|TO|09:30 PM', .42, .36, fg='#4A4320', bg='#EBE27C', border='#4A4320', weight=600)
b.sign('mart_keep', (-22.68, DY - .036, 1.62), -90, 'KEEP YOUR|BELONGING OUT|LIKE UMBRELLA,|RAINCOAT|BAGS, ETC.', .56, .38, fg='#C2242C', bg='#F4F4FA', border='#C2242C', weight=800)

b.marker('entrance', 'supermarket', (-22.2, 5.6, F0), 0, place='supermarket')
b.marker('info', 'mart_timing', (-22.7, DY - .1, 1.6), facing(-90), title='SHOP TIMING', text='08:00 AM TO 09:30 PM|KEEP YOUR BELONGING OUT LIKE UMBRELLA, RAINCOAT BAGS, ETC.')
b.marker('shutter', 'mart', (-22.22, DY - .2, 2.62), facing(-90), w=1.95, h=2.45)

# =============================================================================================
# interiors: the mart
with b.obj('INT_mart'):
    snack = [['flat', 'carton'], ['pouch', 'box'], ['pouch', 'flat'], ['pouch', 'box'], ['jar', 'box']]
    house = [['tub', 'carton'], ['tub', 'bottle'], ['bottle', 'box'], ['box', 'bottle'], ['bottle', 'jar']]
    soap = [['carton', 'bottle'], ['bottle'], ['box', 'flat'], ['box', 'bottle'], ['box', 'jar']]
    noodle = [['carton'], ['pouch', 'flat'], ['pouch'], ['flat', 'box'], ['jar', 'bottle']]
    paper = [['books', 'carton'], ['books'], ['books', 'box'], ['books', 'box'], ['books', 'box']]
    gx = [-21.37 + i * 1.96 for i in range(5)]
    rows = [(noodle, snack), (snack, snack), (snack, soap), (soap, house), (house, house)]
    for i, x in enumerate(gx):
        gondola(x, 10.0, 14.1, rows[i][0], rows[i][1], 100 + i * 7)
        # end cap towards the counter: a dump bin of offers
    with b.at((-23.05, 9.6, F1), 90):
        shelf(6.15, [['tub'], ['pouch', 'box'], ['box', 'jar'], ['flat', 'box'], ['bottle']], seed=11)
    with b.at((-22.6, 15.5, F1), 0):               # back wall: the stationery end
        shelf(10.6, paper, seed=12, depth=.33, edge='#E5702A')
    # shelving behind the shopfront glass (goods face the court) with its own back to the shop
    with b.at((-19.95, 6.32, F1), 0):
        shelf(3.0, [['pouch', 'box'], ['bottle', 'box'], ['flat', 'box'], ['pouch'], ['box', 'jar']], seed=13, depth=.28, edge='#F1F0EC')
    with b.at((-14.75, 6.32, F1), 0):
        shelf(2.05, [['tub'], ['tub', 'bottle'], ['bottle'], ['box'], ['box']], seed=14, depth=.28, edge='#F1F0EC')
    # drinks fridges along the right wall, a chest freezer
    for i, (c, t) in enumerate((('#C3161F', 'COLD DRINKS'), ('#1E4FA3', 'DAHI  LASSI'), ('#C3161F', 'COLD DRINKS'), ('#1D7A46', 'JUICE'))):
        with b.at((-11.78, 10.4 + i * .78, F1), facing(180)):
            fridge(c, title=t, seed=20 + i)
    with b.at((-11.8, 14.1, F1), facing(180)):
        b.box(pt('#EFF2F4'), (-.62, .02, 0), (.62, .64, .84), skip='z'); b.box(pt('#5BB4E5'), (-.62, .0, .3), (.62, .02, .62)); b.box(pt('#33434C'), (-.56, .08, .84), (.56, .58, .87))
        b.text(pt('#FFFFFF'), 'ICE CREAM', (0, -.004, .46), -90, .13)
        b.collider_box((0, .33, .45), (.62, .33, .45), name='freezer')
    # billing counter: L shape, till, sweets jars, weighing scale
    counter(-19.5, 7.75, -16.7, 8.3, F1, .95, '#D9C7A6', '#6E4A3A')
    b.box(pt('#C4AE88'), (-19.4, 8.3, F1 + .1), (-16.8, 8.32, F1 + .8))
    b.text(pt('#8E1B22'), 'BILLING COUNTER', (-18.1, 8.326, F1 + .55), 90, .13)
    b.box(pt('#2B2C30'), (-18.6, 7.85, F1 + .95), (-18.2, 8.15, F1 + 1.02)); b.box(pt('#1C1D20'), (-18.58, 7.98, F1 + 1.02), (-18.22, 8.02, F1 + 1.3)); b.quad(pt('#7FB2E0'), (-18.56, 7.975, F1 + 1.05), (-18.24, 7.975, F1 + 1.05), (-18.24, 7.975, F1 + 1.27), (-18.56, 7.975, F1 + 1.27), face=(0, -1, 0))
    b.box(pt('#D9DBDD'), (-17.9, 7.85, F1 + .95), (-17.55, 8.15, F1 + 1.05)); b.box(pt('#B8BCBF'), (-17.92, 7.86, F1 + 1.05), (-17.53, 8.14, F1 + 1.07))
    r = random.Random(9)
    for i in range(5):
        x = -17.3 + i * .125
        b.cyl(pt(r.choice(['#F2B51F', '#D8342B', '#3E9B4F', '#7B2D8B', '#E86FA5'])), (x, 8.12), .055, F1 + .95, F1 + 1.1, 8, cap=False); b.cyl(pt('#C81E24'), (x, 8.12), .05, F1 + 1.1, F1 + 1.14, 8)
    for i in range(4):
        item_box(-19.4 + i * .17, .16, .2, .1, PACK[i * 3 % len(PACK)], '#FFFFFF', F1 + .95, 7.9)
    # locks on a card board behind the counter, key tags
    b.box(pt('#E8D9B0'), (-19.35, 6.66, F1 + 1.25), (-18.35, 6.7, F1 + 1.95))
    for i in range(6):
        for k in range(3):
            x, z = -19.24 + i * .155, F1 + 1.34 + k * .2
            b.box(pt('#C9A24A' if (i + k) % 3 else '#8C9095'), (x, 6.7, z), (x + .075, 6.735, z + .07)); b.tube(pt('#9AA0A6'), (x + .02, 6.715, z + .07), (x + .02, 6.715, z + .115), .006, 4); b.tube(pt('#9AA0A6'), (x + .055, 6.715, z + .07), (x + .055, 6.715, z + .115), .006, 4); b.tube(pt('#9AA0A6'), (x + .02, 6.715, z + .115), (x + .055, 6.715, z + .115), .006, 4)
    b.text(pt('#8E1B22'), 'TAALA  3 LEVER', (-18.85, 6.705, F1 + 1.9), 90, .05)
    # day-one corner by the door: mattresses rolled, buckets, mugs
    for (x, y, c, s) in ((-23.05, 8.0, '#3C6FB0', '#E8E2D4'), (-23.05, 8.45, '#B5402F', '#EADFC8'), (-23.05, 8.9, '#3F8A57', '#EFE6D2')):
        rolled_mattress(x, y, F1, c, s)
    for (x, y, c, n) in ((-15.6, 7.15, '#1F7FC1', 5), (-15.15, 7.15, '#D8342B', 4), (-14.7, 7.15, '#2E9B5A', 5), (-14.25, 7.15, '#E4692A', 3), (-13.8, 7.15, '#E86FA5', 4)):
        bucket(x, y, F1, c, stack=n)
    for i in range(9):
        mug(-15.65 + i * .23, 7.52, F1, ['#1F7FC1', '#D8342B', '#E9B928'][i % 3])
    b.collider_box((-14.7, 7.25, F1 + .4), (1.12, .33, .4), name='buckets')
    for i, c in enumerate(('#3C6FB0', '#B5402F', '#7B5B9E', '#3F8A57')):
        rolled_mattress(-12.95 + i * .43, 6.75 + (i % 2) * .1, F1, c, '#EFE6D2')
    # the fresher's first-day pile: bucket tower, rolled mattress, mugs, locks, with a hand-written board
    b.box(pt('#A9774B'), (-14.55, 8.35, F1), (-13.35, 9.05, F1 + .3)); b.collider_box((-13.95, 8.7, F1 + .5), (.6, .36, .5), name='kit')
    for x, y, c, n_ in ((-14.35, 8.55, '#1F7FC1', 3), (-14.35, 8.88, '#E4692A', 2), (-14.0, 8.88, '#D8342B', 4)): bucket(x, y, F1 + .3, c, stack=n_, r=.14)
    rolled_mattress(-13.58, 8.8, F1 + .3, '#3C6FB0', '#EFE6D2', r=.17, L=.8)
    for i in range(4): mug(-14.08 + i * .13, 8.47, F1 + .3, ['#D8342B', '#1F7FC1', '#E9B928', '#2E9B5A'][i])
    b.tube(pt('#5B3826'), (-13.95, 8.7, F1 + .3), (-13.95, 8.7, F1 + 1.5), .015, 5)
    tboard(-13.95, 8.68, F1 + 1.55, -90, .9, .36, 'FIRST DAY KIT|SAB YAHIN MILEGA', '#8E1B22', '#FBE27A', '#8E1B22', .015); tboard(-13.95, 8.72, F1 + 1.55, 90, .9, .36, 'FIRST DAY KIT|SAB YAHIN MILEGA', '#8E1B22', '#FBE27A', '#8E1B22', .015)
    # brooms and wipers in the corner
    for i in range(5):
        x = -11.3 - i * .1
        b.tube(pt('#C9A24A'), (x, 8.5, F1), (x + .03, 8.42, F1 + 1.35), .012, 5); b.cyl(pt(['#D8342B', '#1F7FC1', '#2E9B5A'][i % 3]), (x, 8.5), .05, F1, F1 + .3, 7, r_top=.02)
    # hanging category boards (letters in the same mesh)
    for x, t, c in ((-20.4, 'NOODLES  CHIPS', '#C2242C'), (-18.42, 'BISCUIT  NAMKEEN', '#1F5FA8'), (-16.46, 'SOAP  SHAMPOO', '#1D7A46'), (-14.5, 'BALTI  MUG', '#7B2D8B')):
        b.box(pt(c), (x - .52, 9.9, F1 + 2.3), (x + .52, 9.93, F1 + 2.55)); b.text(pt('#FFFFFF'), t, (x, 9.896, F1 + 2.425), -90, .1, .94); b.text(pt('#FFFFFF'), t, (x, 9.934, F1 + 2.425), 90, .1, .94)
        for s in (-.4, .4): b.tube(pt('#888888'), (x + s, 9.915, F1 + 2.55), (x + s, 9.915, SOF), .006, 4)
    b.box(pt('#C2242C'), (-18.6, 15.42, F1 + 2.02), (-16.0, 15.45, F1 + 2.3)); b.text(pt('#FFFFFF'), 'STATIONERY', (-17.3, 15.414, F1 + 2.16), -90, .15)
    # cartons on top of the shelves, as in every such shop
    r = random.Random(21)
    for x in gx:
        y = 10.1
        while y < 13.5:
            w = r.uniform(.35, .55); h = r.uniform(.2, .34)
            if r.random() < .72:
                b.box(pt(r.choice(['#B98B5B', '#A87C4F', '#C29A6A', '#CFAE80'])), (x - .22, y, F1 + 1.9), (x + .22, y + w, F1 + 1.9 + h), skip='z')
                b.box(pt('#D9C39A'), (x - .225, y + w / 2 - .03, F1 + 1.9), (x + .225, y + w / 2 + .03, F1 + 1.905 + h), skip='z')
            y += w + r.uniform(.03, .2)
    for i, (x, y) in enumerate(((-20.4, 11), (-20.4, 13.6), (-16.46, 11), (-16.46, 13.6), (-13.0, 11), (-13.0, 13.6), (-18.5, 8.9), (-14.6, 8.9))):
        tubelight(x, y, SOF, 90 if i < 6 else 0, 1.2, f'mart{i}' if i in (0, 3, 4, 6, 7) else None, 9, 8)
    b.fan('mart', (-18.2, 9.1, SOF), 'paint_v:#E9E4D8', 'paint_v:#D8D2C4', drop=.4)
    b.zone('mart', (-23.4, 6.3, F1), (-11.1, 15.9, SOF), cam=3, label='Shetty Mart', place='supermarket')
    b.npc('mart_shopkeeper', (-18.1, 7.25, F1), 90, pose='counter', role='shopkeeper', line='Bucket, mug, mattress, taala. Sab ready hai.')
    b.npc('mart_helper', (-14.6, 14.75, F1), 90, pose='stand', role='worker', line='Stationery ekdum peeche, bhaiya.')
    b.npc('mart_customer', (-18.4, 12.3, F1), 0, pose='stand', role='student', line='Yaar, chips ka bada packet le lete hain.')
    b.marker('shop', 'mart_counter', (-18.1, 8.85, F1 + .9), facing(90))
    b.marker('sound', 'mart_fridge', (-11.8, 12, F1 + 1), 0, kind='ac', radius=7)
    b.marker('prop', 'mart_bucket1', (-13.1, 7.9, F1 + .02), 0, kind='bucket'); b.marker('prop', 'mart_mug1', (-12.6, 8.3, F1 + .02), 0, kind='mug')
    b.marker('prop', 'mart_bottle1', (-17.0, 9.4, F1 + .02), 0, kind='bottle')
for i, (x, y) in enumerate(((-24.9, 5.4), (-12.4, 5.2))):
    b.marker('prop', f'box{i}', (x, y, F0 + .05), 20 * i, kind='box')

# =============================================================================================
# ATM cabin (blue frame, under the right canopy)
AY = -7.4
wl((-23.9, AY), (-21.2, AY), F0 - .1, SOF, PEACH, WHITE, [dict(s=.75, w=1.1, z0=F1, z1=2.4, kind='gap')], name='atm')
wl((-23.9, AY), (-21.2, AY), SOF, TOP, PEACH, PEACH)
for (x0, x1, z0, z1) in ((-23.35, -23.15, F0, 2.75), (-22.05, -21.85, F0, 2.75), (-23.35, -21.85, 2.4, 2.75)):
    b.box(pt('#22449A'), (x0, AY + .11, z0), (x1, AY + .17, z1))
b.box(f'stone_v:{FLOOR}', (-23.15, AY, F0), (-22.05, AY + .3, F0 + .08), collide=True, name='sill')
b.door('atm', (-23.13, AY), F1 + .01, 1.06, 2.18, 0, 'metal_v:#2A2C31', glass='glass_pane', swing=-1, open=85)
b.text(pt('#FFFFFF'), 'ATM', (-22.6, AY + .174, 2.575), 90, .17)
with b.obj('INT_atm'):
    b.box(pt('#1F3E8E'), (-23.6, -10.27, F1), (-21.4, -10.2, SOF - .3), skip='Yz')
    b.box(pt('#D7DBE0'), (-22.95, -10.2, F1), (-22.25, -9.55, F1 + 1.55), skip='yz'); b.box(pt('#22449A'), (-22.95, -10.2, F1 + 1.55), (-22.25, -9.6, F1 + 1.95), skip='yz')
    b.box(pt('#15181D'), (-22.85, -9.56, F1 + 1.02), (-22.45, -9.54, F1 + 1.36)); b.quad('emit_blue', (-22.82, -9.537, F1 + 1.05), (-22.48, -9.537, F1 + 1.05), (-22.48, -9.537, F1 + 1.33), (-22.82, -9.537, F1 + 1.33), face=(0, 1, 0))
    b.box(pt('#8B9096'), (-22.85, -9.56, F1 + .8), (-22.35, -9.36, F1 + .86)); b.box(pt('#15181D'), (-22.4, -9.56, F1 + 1.1), (-22.3, -9.53, F1 + 1.14)); b.text(pt('#FFFFFF'), 'ATM', (-22.6, -9.596, F1 + 1.75), 90, .15)
    b.collider_box((-22.6, -9.9, F1 + 1), (.38, .36, 1), name='atm')
    b.box(pt('#2F7D4B'), (-21.62, -9.9, F1), (-21.38, -9.66, F1 + .35)); tubelight(-22.6, -8.9, SOF, 0, .9, 'atm', 9, 6)
    b.zone('atm', (-23.75, -10.3, F1), (-21.35, -7.5, SOF), cam=2.4, label='ATM')
    b.marker('sound', 'atm_ac', (-22.6, -9.8, F1 + 2.2), 0, kind='ac', radius=4)
for i in range(3):
    b.npc(f'atm_queue{i}', (-22.35 + i * .1, -6.55 + i * .8, F0), -90, pose='stand', role='student', line=['Cash hai ismein?', 'Out of cash likha aa gaya toh?', 'Mess bill ke liye line, wah.'][i])
tboard(-21.62, AY + .11, 1.75, 90, .32, .3, 'ONLY ONE|PERSON AT|A TIME', '#1F2F7E', '#F4F4FA', '#1F2F7E', .01)

# =============================================================================================
# laundry (Shop No - 1)
LY = -10.4
wl((-17.5, LY), (-21.25, LY), F1, SOF, WHITE, PEACH_IN, [dict(s=.45, w=3.0, z0=F1, z1=2.5, kind='gap')], name='lfront')
for (x0, x1, z0, z1) in ((-21.0, -20.82, F1, 2.62), (-18.08, -17.9, F1, 2.62), (-21.0, -17.9, 2.44, 2.62)):
    b.box(pt(TEAL), (x0, LY + .02, z0), (x1, LY + .17, z1))
b.box(pt('#3C7E94'), (-20.82, LY - .34, 2.46), (-18.08, LY - .12, 2.72))
with b.obj('INT_laundry'):
    b.box(pt('#4F79C9'), (-20.2, LY - .75, F1), (-18.15, LY - .15, F1 + 1.0), skip='zZ'); b.box(pt('#3E63B4'), (-20.23, LY - .78, F1 + 1.0), (-18.12, LY - .12, F1 + 1.04)); b.box(pt('#3B5FAE'), (-19.2, LY - .147, F1), (-19.19, LY - .143, F1 + 1.0))
    b.collider_box((-19.17, LY - .45, F1 + .6), (1.04, .31, .6), name='counter')
    b.box(pt('#E0559A'), (-18.75, LY - .6, F1 + 1.04), (-18.35, LY - .3, F1 + 1.09)); b.box(pt('#E9E4D8'), (-19.9, LY - .55, F1 + 1.04), (-19.6, LY - .3, F1 + 1.07))
    r = random.Random(4)
    def bundles(x0, x1, y0, y1):
        for x in (x0, x1):
            for y in (y0, (y0 + y1) / 2, y1): b.box(pt('#3A3D42'), (x - .02, y - .02, F1), (x + .02, y + .02, F1 + 2.2), skip='z')
        for k in range(5):
            z = F1 + .15 + k * .42
            b.box(pt('#4A4E54'), (x0, y0, z - .03), (x1, y1, z), skip='')
            y = y0 + .06
            while y < y1 - .4:
                w = r.uniform(.42, .56); h = r.uniform(.22, .32)
                c = r.choice(['#EFEDE6', '#E6E3DA', '#F4F2EC', '#DDD9CE'])
                b.box(pt(c), (x0 + .02, y, z), (x1 - .02, y + w, z + h * .78), skip='z')
                b.quad(pt(c), (x0 + .08, y + .06, z + h), (x1 - .08, y + .06, z + h), (x1 - .08, y + w - .06, z + h), (x0 + .08, y + w - .06, z + h), face=(0, 0, 1))
                for (p, q, s, t) in (((x0 + .02, y), (x1 - .02, y), (x1 - .08, y + .06), (x0 + .08, y + .06)), ((x0 + .02, y + w), (x1 - .02, y + w), (x1 - .08, y + w - .06), (x0 + .08, y + w - .06)), ((x0 + .02, y), (x0 + .02, y + w), (x0 + .08, y + w - .06), (x0 + .08, y + .06)), ((x1 - .02, y), (x1 - .02, y + w), (x1 - .08, y + w - .06), (x1 - .08, y + .06))):
                    b.quad(pt(c), (*p, z + h * .78), (*q, z + h * .78), (*s, z + h), (*t, z + h), face=(0, 0, 1))
                b.box(pt(r.choice(['#C2242C', '#1F5FA8', '#2E8B4A'])), (x0 + .015, y + w / 2 - .02, z), (x1 - .015, y + w / 2 + .02, z + h * .8), skip='z')
                y += w + .03
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, F1 + 1.1), ((x1 - x0) / 2, (y1 - y0) / 2, 1.1), name='rack')
    bundles(-23.6, -23.05, -16.3, -11.0); bundles(-18.25, -17.7, -16.3, -12.2)
    # sorting table at the back under a heap of clothes; loud drawstring bags on the floor
    b.box(pt('#8A6A4A'), (-22.3, -16.4, F1 + .78), (-19.0, -15.7, F1 + .83)); [b.box(pt('#6E5238'), (x, y, F1), (x + .06, y + .06, F1 + .78)) for x in (-22.25, -19.1) for y in (-16.35, -15.8)]
    for i in range(34):
        x, y = r.uniform(-22.1, -19.2), r.uniform(-16.3, -15.85); s = r.uniform(.12, .24)
        b.cyl(pt(r.choice(PACK + ['#22242A', '#3B4148', '#5B6B8C'])), (x, y), s, F1 + .83, F1 + .83 + r.uniform(.08, .26), 7, r_top=s * .4)
    b.collider_box((-20.65, -16.05, F1 + .5), (1.65, .36, .5), name='table')
    for i, (x, y) in enumerate(((-22.7, -11.2), (-22.3, -11.0), (-22.75, -11.75), (-21.6, -15.2), (-21.0, -15.3), (-20.3, -15.25), (-22.2, -15.2))):
        c = ['#E0559A', '#C2242C', '#2B2C30', '#5B6B3A', '#1F7FC1', '#E9B928', '#7B2D8B'][i]
        b.cyl(pt(c), (x, y), .2, F1, F1 + .4, 9, r_top=.24, cap=False); b.cyl(pt(c), (x, y), .24, F1 + .4, F1 + .56, 9, r_top=.06)
        b.cyl(pt('#F2F0EA'), (x, y), .243, F1 + .16, F1 + .22, 9, cap=False)
    b.box(pt('#2A5B86'), (-20.0, -16.48, F1 + 2.05), (-19.4, -16.45, F1 + 2.45)); b.cyl(pt('#F2F0EA'), (-19.7, -16.4), .001, 0, .001, 3)
    n = 14; b.poly(pt('#F2F0EA'), [(-19.7 + math.cos(2 * math.pi * i / n) * .14, -16.445, F1 + 2.25 + math.sin(2 * math.pi * i / n) * .14) for i in range(n)], face=(0, 1, 0))
    # small prayer shelf with a diya
    b.box(pt('#5B3826'), (-17.95, -11.9, F1 + 1.75), (-17.62, -11.4, F1 + 1.79)); b.cyl(pt('#C9A24A'), (-17.8, -11.65), .04, F1 + 1.79, F1 + 1.86, 8); b.box('emit_tube', (-17.81, -11.66, F1 + 1.86), (-17.79, -11.64, F1 + 1.9)); b.box(pt('#D8342B'), (-17.66, -11.85, F1 + 1.79), (-17.63, -11.45, F1 + 2.15))
    for y in (-12.5, -14.8):
        tubelight(-22.9, y, F1 + 2.75, 90, 1.2); tubelight(-18.3, y, F1 + 2.75, 90, 1.2)
    b.light('laundry', (-20.6, -13, 2.8), color='#F2F4FF', power=11, range=8)
    b.fan('laundry', (-20.6, -13.4, SOF), 'paint_v:#E9E4D8', 'paint_v:#D8D2C4', drop=.45)
    b.zone('laundry', (-23.7, -16.5, F1), (-17.6, LY - .1, SOF), cam=3, label='Laundry', place='laundry')
    b.npc('laundry_man', (-19.2, LY - 1.15, F1), 90, pose='counter', role='shopkeeper', line='Token sambhal ke rakhna. Kal shaam tak mil jayega.')
    b.marker('sound', 'laundry_fan', (-20.6, -13.4, SOF - .4), 0, kind='fan', radius=5)

tboard(-19.45, LY + .11, 2.79, 90, 3.0, .32, 'LAUNDRY  -  WASH & IRON', '#FFFFFF', '#2E5FAE', '#FFFFFF', .07)
tboard(-17.68, LY + .11, 1.75, 90, .32, .44, 'WASH + IRON|6 KG  RS 245|TOKEN LANA|MAT BHOOLNA', '#22324E', '#F2F0EA', None, .01)
b.marker('entrance', 'laundry', (-20.4, LY + 1.0, F1), 0, place='laundry')
b.marker('shop', 'laundry_counter', (-19.2, LY + .35, F1 + .9), facing(-90))
b.marker('shutter', 'laundry', (-19.45, LY + .1, 2.44), facing(90), w=2.76, h=2.24)

# =============================================================================================
# Maharaja Hair Dressers (Shop No - 3)
WOODF = '#6B3B20'
SH = 2.58     # head of the shopfronts: the name boards above must show under the court beams
wl((-13.0, LY), (-17.5, LY), F1, SOF, WHITE, PEACH_IN, [dict(s=.35, w=3.6, z0=F1, z1=SH, kind='gap')], name='sfront')
# front runs from x = -16.95 to -13.35; the door is the middle panel
glazing((-16.95, LY + .02), (-13.35, LY + .02), F1, SH, WOODF, mull=(1.22, 2.3), transom=2.17, f=.075, gaps=((1.25, 2.3),))
b.door('salon', (-15.62, LY + .02), F1 + .01, .94, 1.91, 0, 'paint_v:' + WOODF, glass='glass_pane', swing=1, open=86)
shopno(3, -17.22, LY + .125, 2.5, 90)
for (x0, x1) in ((-16.85, -15.76), (-14.56, -13.44)):       # cream slatted blinds, half drawn
    for k in range(5):
        z = 2.12 - k * .075
        b.box(pt('#E3DAB4'), (x0, LY - .06, z - .06), (x1, LY - .03, z))
for (x0, x1) in ((-16.85, -15.76), (-14.56, -13.44)):
    b.box(pt('#E3DAB4'), (x0, LY - .05, 2.21), (x1, LY - .03, 2.51))
b.box(pt('#241712'), (-15.68, LY - .01, 2.21), (-14.68, LY + .03, 2.51))
b.text(pt('#FFFFFF'), 'GOD MADE MAN', (-15.18, LY + .036, 2.435), 90, .078, .9)
b.text(pt('#FFFFFF'), 'WE MAKE THEM HANDSOME', (-15.18, LY + .036, 2.29), 90, .068, .92)
# yellow lettering on a black arch, across the left glass panel
def arch_board(cx, cz, r0, r1, look, y, c, n=22, a0=0, a1=180):
    with b.at((cx, y, cz), facing(look)):
        for i in range(n):
            t0, t1 = math.radians(a0 + (a1 - a0) * i / n), math.radians(a0 + (a1 - a0) * (i + 1) / n)
            b.quad(pt(c), (math.cos(t0) * r0, 0, math.sin(t0) * r0), (math.cos(t0) * r1, 0, math.sin(t0) * r1), (math.cos(t1) * r1, 0, math.sin(t1) * r1), (math.cos(t1) * r0, 0, math.sin(t1) * r0), face=(0, -1, 0))
arch_board(-16.3, 1.35, .33, .5, 90, LY + .055, '#15120F', a0=-8, a1=188)
b.arc_text(pt('#F2C62C'), 'MAHARAJA HAIR DRESSERS', (-16.3, LY + .06, 1.35), 90, .365, .085, 180, 0)
with b.at((-16.3, LY + .058, 1.28), facing(90)):            # crossed scissors and a comb, our own drawing
    for s in (-1, 1):
        b.poly(pt('#D9DDE0'), [(s * -.02, 0, -.02), (s * .16, 0, .2), (s * .13, 0, .22), (s * -.05, 0, .0)], face=(0, -1, 0))
        for i in range(10):
            t0, t1 = 2 * math.pi * i / 10, 2 * math.pi * (i + 1) / 10
            b.quad(pt('#C2242C'), *[(s * -.1 + math.cos(t) * q, 0, -.1 + math.sin(t) * q) for t, q in ((t0, .035), (t0, .06), (t1, .06), (t1, .035))], face=(0, -1, 0))
tboard(-15.18, LY + .11, 2.77, 90, 3.4, .34, 'MAHARAJA HAIR DRESSERS', '#F2C62C', '#1B1512', '#F2C62C', .05)
b.marker('entrance', 'hair_salon', (-15.15, LY + 1.1, F1), 0, place='hair_salon')
b.marker('shutter', 'salon', (-15.15, LY + .16, SH), facing(90), w=3.62, h=SH - F1)
with b.obj('INT_salon'):
    X0, X1 = -17.38, -13.12
    b.box(P('#8FB7C2'), (X1 - .008, -16.45, F1), (X1, -10.55, 1.25), skip='X'); b.box(P('#8FB7C2'), (X0, -16.48, F1), (X1, -16.47, 1.25), skip='y')
    # curtain to the back room
    for i in range(12):
        x = -14.4 + i * .09
        b.box(pt('#8A2331' if i % 2 else '#A02C3B'), (x, -16.46 + (i % 2) * .03, F1 + .05), (x + .092, -16.42 + (i % 2) * .03, 2.35))
    b.tube(pt('#C9A24A'), (-14.5, -16.4, 2.38), (-13.25, -16.4, 2.38), .015, 6)
    # mirror wall with a long counter
    CY = (-11.75, -13.35, -14.95)
    b.box(pt('#5B3826'), (X0, -15.95, F1 + .1), (X0 + .36, -10.95, F1 + .74), skip='xz'); b.box(pt('#D8D2C4'), (X0, -15.98, F1 + .74), (X0 + .42, -10.92, F1 + .78))
    b.collider_box((X0 + .2, -13.45, F1 + .6), (.21, 2.52, .6), name='counter')
    r = random.Random(8)
    for k, cy in enumerate(CY):
        b.box(pt('#4A2C1B'), (X0, cy - .58, F1 + .95), (X0 + .035, cy + .58, F1 + 2.2), skip='x')
        z0, z1 = F1 + 1.0, F1 + 2.15
        # painted "reflection": soft vertical gradient with the bright doorway and a tube light in it
        b.poly('metal_v', [(X0 + .04, cy - .53, z0), (X0 + .04, cy + .53, z0), (X0 + .04, cy + .53, z1), (X0 + .04, cy - .53, z1)], face=(1, 0, 0), cols=['#7F9199', '#93A6AD', '#D9E5E8', '#C6D4D9'])
        b.poly('metal_v', [(X0 + .042, cy + .1, z0), (X0 + .042, cy + .4, z0), (X0 + .042, cy + .5, z1), (X0 + .042, cy + .28, z1)], face=(1, 0, 0), cols=['#A5B5BA', '#B9C7CB', '#F4F8F8', '#E6EEF0'])
        b.box('emit_tube', (X0 + .02, cy - .5, F1 + 2.24), (X0 + .07, cy + .5, F1 + 2.28), skip='x')
        # combs in a glass, sprays, powder tin, clipper, folded towel
        for i in range(4):
            y = cy - .48 + i * .1
            item_h = r.uniform(.16, .24)
            b.cyl(pt(r.choice(['#1F5FA8', '#D8342B', '#111111', '#2E8B4A', '#E9B928'])), (X0 + .13, y), .026, F1 + .78, F1 + .78 + item_h, 8); b.cyl(pt('#E8E8E4'), (X0 + .13, y), .012, F1 + .78 + item_h, F1 + .82 + item_h, 6)
        b.cyl(pt('#E86FA5'), (X0 + .2, cy + .02), .04, F1 + .78, F1 + .93, 9); b.cyl(pt('#F2F0EA'), (X0 + .2, cy + .02), .03, F1 + .93, F1 + .96, 9)
        b.cyl(pt('#BFE3F2'), (X0 + .16, cy + .18), .04, F1 + .78, F1 + .9, 9, cap=False)
        for i in range(3): b.tube(pt(['#111111', '#7A4A2C', '#D8342B'][i]), (X0 + .16, cy + .18, F1 + .8), (X0 + .13 + i * .03, cy + .15 + i * .03, F1 + 1.0), .008, 4)
        b.box(pt('#26272A'), (X0 + .22, cy + .3, F1 + .78), (X0 + .27, cy + .46, F1 + .83)); b.box(pt('#EFEDE6'), (X0 + .1, cy + .32, F1 + .78), (X0 + .2, cy + .52, F1 + .84))
        # barber chair, facing the mirror (-X)
        with b.at((-16.2, cy, F1), facing(180)):
            col = '#7A1F26'
            b.cyl(pt('#B9BDC1'), (0, 0), .27, 0, .05, 16); b.cyl(pt('#B9BDC1'), (0, 0), .06, .05, .4, 10)
            b.box(pt(col), (-.27, -.27, .4), (.27, .25, .54)); b.box(pt('#C9CDD0'), (-.29, -.29, .37), (.29, .27, .41))
            b.poly(pt(col), [(-.25, .2, .54), (.25, .2, .54), (.25, .32, 1.12), (-.25, .32, 1.12)], face=(0, -1, 0)); b.poly(pt('#5E161C'), [(-.25, .3, .5), (.25, .3, .5), (.25, .4, 1.12), (-.25, .4, 1.12)], face=(0, 1, 0))
            for s in (-1, 1): b.poly(pt('#5E161C'), [(s * .25, .2, .54), (s * .25, .3, .5), (s * .25, .4, 1.12), (s * .25, .32, 1.12)], face=(s, 0, 0))
            b.quad(pt(col), (-.25, .32, 1.12), (.25, .32, 1.12), (.25, .4, 1.12), (-.25, .4, 1.12), face=(0, 0, 1)); b.box(pt(col), (-.13, .33, 1.16), (.13, .41, 1.32)); b.box(pt('#B9BDC1'), (-.02, .36, 1.1), (.02, .38, 1.18))
            for s in (-1, 1):
                b.box(pt('#26272A'), (s * .31 - .03, -.22, .7), (s * .31 + .03, .24, .75)); b.box(pt('#B9BDC1'), (s * .31 - .012, .05, .45), (s * .31 + .012, .09, .7))
            b.box(pt('#B9BDC1'), (-.2, -.56, .14), (.2, -.36, .17)); b.box(pt('#B9BDC1'), (-.02, -.42, .14), (.02, -.24, .4))
            b.collider_box((0, .02, .55), (.33, .36, .55), name='chair')
    # hair on the floor around the first chair, broom and pan beside it
    for i in range(130):
        a, d = r.random() * 6.283, .38 + r.random() ** 1.6 * .55
        x, y = -16.2 + math.cos(a) * d, CY[0] + math.sin(a) * d
        s, t = r.uniform(.02, .055), r.random() * 6.283
        b.poly(pt(r.choice(['#17120F', '#241A14', '#0F0D0C'])), [(x, y, F1 + .006), (x + math.cos(t) * s, y + math.sin(t) * s, F1 + .008), (x + math.cos(t + .9) * s * .8, y + math.sin(t + .9) * s * .8, F1 + .007)], face=(0, 0, 1))
    b.tube(pt('#C9A24A'), (-13.35, -10.8, F1), (-13.2, -10.75, F1 + 1.1), .012, 5); b.cyl(pt('#C9B068'), (-13.35, -10.8), .08, F1, F1 + .32, 8, r_top=.02)
    # waiting bench with old magazines
    b.box(pt('#5B3826'), (-13.62, -14.6, F1 + .4), (-13.16, -11.5, F1 + .46)); b.box(pt('#5B3826'), (-13.2, -14.6, F1 + .6), (-13.15, -11.5, F1 + .95))
    for y in (-14.5, -13.05, -11.6): b.box(pt('#33363A'), (-13.6, y, F1), (-13.2, y + .05, F1 + .4))
    b.collider_box((-13.38, -13.05, F1 + .48), (.25, 1.56, .48), name='bench')
    for i in range(9):
        y = -14.4 + r.random() * .4 if i < 5 else -12.0 + r.random() * .2
        z = F1 + .46 + (i if i < 5 else i - 5) * .012
        with b.at((-13.4 + r.uniform(-.03, .03), y, z), r.uniform(-25, 25)):
            b.box(pt(r.choice(PACK)), (-.1, -.14, 0), (.1, .14, .011)); b.box(pt('#F2F0EA'), (-.07, .04, .011), (.07, .1, .0125))
    # framed style posters without faces: hair shapes only
    for i, y in enumerate((-15.6, -14.1, -12.6)):
        b.box(pt('#F2EFE6'), (X1 - .03, y - .3, F1 + 1.35), (X1, y + .3, F1 + 2.15), skip='X')
        with b.at((X1 - .034, y, F1 + 1.72), facing(180)):
            n = 14
            b.poly(pt('#D9A97F'), [(math.cos(2 * math.pi * k / n) * .1, 0, math.sin(2 * math.pi * k / n) * .14) for k in range(n)], face=(0, -1, 0))
            pts = [(-.13, 0, .02), (-.12, 0, .13), (-.05, 0, .2 + .03 * i), (.06, 0, .21 + .02 * i), (.13, 0, .12), (.13, 0, .02), (.09, 0, .08), (0, 0, .1), (-.08, 0, .07)]
            b.poly(pt('#1A1412'), [(p[0], -.004, p[2]) for p in pts], face=(0, -1, 0)); b.box(pt('#1A1412'), (-.05, -.005, -.07), (.05, -.001, -.05))
            b.text(pt('#8E1B22'), ['STYLE 1', 'STYLE 2', 'STYLE 3'][i], (0, -.004, -.27), -90, .05)
    b.box(pt('#3C3F44'), (-13.42, -16.1, F1 + 1.5), (-13.14, -15.85, F1 + 1.68)); b.tube(pt('#B9BDC1'), (-13.3, -16.0, F1 + 1.68), (-13.2, -15.7, F1 + 2.0), .005, 4)   # the radio
    for y in (-12.2, -14.6): tubelight(-15.2, y, SOF, 90, 1.2)
    b.light('salon1', (-15.2, -12.2, 2.9), color='#F6F6FF', power=10, range=7); b.light('salon2', (-15.2, -14.9, 2.9), color='#F6F6FF', power=8, range=7)
    # wall fan: a spinner turned to face the room
    b.box(pt('#2B2C30'), (-13.2, -11.02, F1 + 2.3), (-13.12, -10.9, F1 + 2.5)); b.tube(pt('#2B2C30'), (-13.2, -10.96, F1 + 2.4), (-13.36, -11.05, F1 + 2.35), .02, 6)
    with b.obj('ANIM_spin_salonfan', (-13.42, -11.1, F1 + 2.33), 0, speed=16.0) as fan:
        fan.matrix = Matrix.Translation(Vector((-13.42, -11.1, F1 + 2.33))) @ rz(120) @ Matrix.Rotation(math.radians(90), 4, 'X')
        b.cyl(pt('#2B2C30'), (0, 0), .05, -.05, .05, 10)
        for k in range(3):
            with b.at((0, 0, 0), k * 120): b.poly(pt('#7FB2D8'), [(.04, -.03, 0), (.2, -.08, .02), (.21, .05, -.01), (.05, .03, 0)], face=(0, 0, 1)); b.poly(pt('#7FB2D8'), [(.04, -.03, -.002), (.2, -.08, .018), (.21, .05, -.012), (.05, .03, -.002)], face=(0, 0, -1))
        for k in range(20):
            t0, t1 = 2 * math.pi * k / 20, 2 * math.pi * (k + 1) / 20
            b.tube(pt('#2B2C30'), (math.cos(t0) * .24, math.sin(t0) * .24, .03), (math.cos(t1) * .24, math.sin(t1) * .24, .03), .006, 3)
    b.zone('salon', (X0, -16.45, F1), (X1, LY - .05, SOF), cam=2.8, label='Maharaja Hair Dressers', place='hair_salon')
    b.npc('barber', (-15.5, CY[0] + .12, F1), 180, pose='stand', role='barber', line='Short karu ya medium?')
    b.npc('salon_customer', (-16.2, CY[0], F1 + .54), 180, pose='sit', role='student', line='Bhaiya, bas thoda sa. THODA sa.')
    b.npc('salon_waiting', (-13.42, -12.7, F1 + .46), 180, pose='sit', role='student', line='Yeh magazine 2014 ki hai.')
    b.seat('salon_bench1', (-13.42, -13.6, F1 + .46), 180); b.marker('shop', 'salon_chair', (-16.2, CY[1], F1 + .54), facing(180)); b.marker('shop', 'salon_barber2', (-15.45, CY[1] + .1, F1), facing(180))
    b.marker('sound', 'salon_clippers', (-16.1, CY[0], F1 + 1.3), 0, kind='clippers', radius=4); b.marker('sound', 'salon_radio', (-13.3, -16.0, F1 + 1.6), 0, kind='music', radius=6); b.marker('sound', 'salon_fan', (-13.4, -11.1, F1 + 2.3), 0, kind='fan', radius=4)
    b.marker('info', 'salon_rates', (-14.0, -10.62, F1 + 1.6), facing(-90), title='RATE LIST - MAHARAJA HAIR DRESSERS', text='Hair cut 80|Beard trim 40|Shave 50|Hair cut + beard 110|Head massage 70|Hair colour 200|(Machine zero cut: jitna bacha hai utna)')
b.sign('salon_rates', (-15.9, -16.462, 1.95), 90, 'RATE LIST|HAIR CUT ... 80|BEARD TRIM ... 40|SHAVE ... 50|HEAD MASSAGE ... 70|HAIR COLOUR ... 200', 1.1, .9, fg='#1B1512', bg='#F6E27A', border='#8E1B22')

# =============================================================================================
# Pragati stationery (Shop No - 4)
wl((-7.65, LY), (-13.0, LY), F1, SOF, WHITE, PEACH_IN, [dict(s=.45, w=4.3, z0=F1, z1=SH, kind='gap')], name='pfront')
glazing((-12.4, LY + .02), (-8.1, LY + .02), F1, SH, '#D9DBD8', mull=(1.75, 2.8), transom=None, gaps=((1.8, 2.8),))
b.door('pragati', (-9.63, LY + .02), F1 + .01, .98, 2.3, 180, 'metal_v:#C9CDCE', glass='glass_pane', swing=-1, open=88)
b.box(pt('#CFE3D3'), (-9.55, LY - .02, F1 + .05), (-8.16, LY + .01, SH - .05))
b.sign('pragati_poster', (-8.86, LY + .055, 1.4), 90, 'PRAGATI|STATIONERY & XEROX|XEROX|PRINTOUTS|COLOUR PRINTS|LAMINATION|SPIRAL BINDING|SCANING|THISIS BINDING|STATIONERY ITEMS|SCHOOL STATIONERY|POSTER PAINTING|CARTRIDGE REFILLING|GIFT ARTICALS', 1.25, 2.15, fg='#2A2418', bg='#E6D23C', border='#6B6A66', weight=700)
tboard(-10.25, LY + .11, 2.77, 90, 4.3, .34, 'PRAGATI  STATIONERY & XEROX', '#FFFFFF', '#5F6063', '#E6D23C', .05)
shopno(4, -12.7, LY + .125, 2.3, 90)
b.marker('shutter', 'pragati', (-10.25, LY + .16, SH), facing(90), w=4.32, h=SH - F1)
with b.obj('INT_pragati'):
    # window display: glass shelves of calculators, geometry boxes, water bottles
    with b.at((-12.35 + 1.75, LY - .06, F1), 180):
        shelf(1.68, [['box', 'flat'], ['box'], ['jar', 'box'], ['bottle', 'box'], ['box']], levels=(.35, .75, 1.15, 1.55, 1.95), top=2.4, seed=31, depth=.3, edge='#CFE3E6', back=False)
    # pink-front counter along the left, xerox machines behind
    counter(-12.7, -15.0, -12.05 + .3, -12.0, F1, .95, '#D26A97', '#EFEDE6')
    counter(-11.75, -15.0, -9.3, -14.45, F1, .95, '#D26A97', '#EFEDE6')
    with b.at((-12.85 + 0, -16.05, F1), 0):
        shelf(4.9, [['books'], ['books', 'box'], ['books'], ['box', 'books'], ['box']], seed=33, edge='#D26A97')
    with b.at((-8.1, -10.9, F1), -90):
        shelf(3.2, [['box'], ['books', 'box'], ['books'], ['flat', 'box'], ['bottle', 'box']], seed=34, edge='#D26A97')
    for (x, y) in ((-10.9, -14.75), (-9.75, -14.75)):       # copier / printer on the counter
        b.box(pt('#D9DBDD'), (x - .28, y - .22, F1 + .95), (x + .28, y + .22, F1 + 1.3)); b.box(pt('#3B3E43'), (x - .28, y - .22, F1 + 1.3), (x + .28, y + .22, F1 + 1.36)); b.box(pt('#F4F4F0'), (x - .12, y + .2, F1 + 1.05), (x + .12, y + .36, F1 + 1.065))
    r = random.Random(5)
    for i in range(9):
        x = -11.4 + (i % 9) * .32
        b.box(pt(['#22336B', '#8E1B22', '#22336B', '#3B3E43'][i % 4]), (x, -11.6, F1 + 2.35), (x + .22, -11.59, F1 + 2.85)); b.box(pt('#F2F0EA'), (x + .03, -11.605, F1 + 2.42), (x + .19, -11.6, F1 + 2.66)); b.box(pt('#F2F0EA'), (x + .03, -11.59, F1 + 2.42), (x + .19, -11.585, F1 + 2.66))
    b.tube(pt('#888888'), (-12.8, -11.595, F1 + 2.87), (-7.8, -11.595, F1 + 2.87), .008, 4)
    tubelight(-10.4, -12.6, SOF, 0, 1.2, 'pragati', 10, 8); tubelight(-10.4, -14.6, SOF, 0, 1.2)
    b.zone('pragati', (-12.9, -16.5, F1), (-7.75, LY - .05, SOF), cam=3, label='Pragati Stationery')
    b.npc('pragati_man', (-10.4, -15.35, F1), 90, pose='counter', role='shopkeeper', line='Lab report? Spiral binding 5 minute.')
    b.npc('pragati_student', (-10.6, -13.7, F1), -90, pose='stand', role='student', line='Bhaiya jaldi, submission 5 baje hai!')
    b.marker('shop', 'pragati_counter', (-10.1, -13.95, F1 + .9), facing(-90)); b.marker('sound', 'pragati_xerox', (-10.9, -14.7, F1 + 1.2), 0, kind='printer', radius=4)

# =============================================================================================
# lobby: smart lockers, notice board, Kheteshwar, SBI posters
with b.at((-10.86, -5.3, F1), facing(0)):       # smart lockers against the solid bay, facing +X
    b.box(pt('#7F878D'), (-.75, .0, 0), (.75, .42, 1.95), skip='z')
    for i in range(4): b.box(pt('#6B7379'), (-.73 + i * .48, .42, .03), (-.71 + i * .48, .432, 1.92))
    for z in (.04, .97, 1.9): b.box(pt('#6B7379'), (-.74, .42, z), (.74, .432, z + .02))
    for i in range(3):
        for k in range(5):
            x, z = -.72 + i * .485, .1 + k * .365
            if i == 1 and k == 3:
                b.box(pt('#15181D'), (x, -.012, z), (x + .465, .0, z + .345)); b.quad('emit_blue', (x + .09, -.015, z + .08), (x + .37, -.015, z + .08), (x + .37, -.015, z + .28), (x + .09, -.015, z + .28), face=(0, -1, 0)); continue
            b.box(pt('#ECE8DC'), (x, -.014, z), (x + .465, .0, z + .345), skip='Y'); b.box(pt('#7C8086'), (x + .4, -.028, z + .15), (x + .425, -.014, z + .21))
    b.collider_box((0, .2, 1.0), (.75, .23, 1.0), name='lockers')
b.text(pt('#22449A'), 'SMART LOCKERS', (-10.858 + .02, -5.3, F1 + 2.12), 0, .11)
KY = 8.3
wl((-11.0, KY), (-7.8, KY), F1, SOF, WHITE, '#E9E4DA', [dict(s=1.12, w=.86, z0=F1, z1=2.3, kind='gap'), dict(s=2.12, w=.86, z0=F1 + .95, z1=2.15, kind='gap')], name='kfront')
b.box(pt('#EDEAE2'), (-10.93, KY - .15, F1 + .02), (-10.08, KY - .11, 2.3)); b.box(pt('#5B5E62'), (-10.22, KY - .18, 1.15), (-10.14, KY - .15, 1.28)); b.box(pt('#5B5E62'), (-10.96, KY - .14, F1), (-10.93, KY - .11, 2.33))
b.box(pt('#C9CCC8'), (-8.88, KY - .13, F1 + .9), (-8.02, KY + .3, F1 + .95)); b.box(pt('#D9DBD8'), (-8.88, KY - .03, 2.1), (-8.02, KY + .03, 2.15)); b.box(pt('#D9DBD8'), (-8.47, KY - .03, F1 + .95), (-8.43, KY + .03, 2.15))
b.quad('glass_pane', (-8.88, KY, F1 + .95), (-8.45, KY, F1 + .95), (-8.45, KY, 2.15), (-8.88, KY, 2.15)); b.collider_box((-8.45, KY, 1.5), (.45, .1, .6), name='hatch')
b.door('khet', (-9.86, KY), F1 + .01, .82, 2.07, 0, 'paint_v:#EDEAE2', swing=1, open=92)
b.marker('shutter', 'khet', (-9.45, KY - .14, 2.34), facing(-90), w=.98, h=2.14)
b.box(pt('#D9A81E'), (-10.55, KY - .16, 2.4), (-8.15, KY - .11, 3.28))
b.text(pt('#C2242C'), 'New', (-10.3, KY - .165, 3.12), -90, .11); b.text(pt('#1B1512'), 'KHETESHWAR', (-9.3, KY - .165, 3.03), -90, .2, 1.75); b.text(pt('#1B1512'), 'ELECTRONICS', (-9.3, KY - .165, 2.74), -90, .2, 1.75)
b.text(pt('#8E1B22'), 'ALL TYPES OF LAPTOP, MOBILE ACCESSORIES & REPAIR', (-9.35, KY - .165, 2.54), -90, .06, 2.2); b.box(pt('#C2242C'), (-10.55, KY - .17, 2.4), (-8.15, KY - .16, 2.46), skip='Y')
with b.obj('INT_khet'):
    counter(-10.85, 9.7, -8.0, 10.15, F1, .92, '#6C8FA8', '#D9DBD8')
    with b.at((-10.85, 12.15, F1), 0): shelf(2.9, [['carton', 'box'], ['box'], ['box'], ['flat', 'box'], ['box']], seed=41, edge='#EBC62B')
    r = random.Random(6)
    for i in range(7):      # phones, chargers and earphones on the counter and on hooks
        b.box(pt('#15181D'), (-10.7 + i * .2, 9.78, F1 + .92), (-10.62 + i * .2, 9.93, F1 + .932))
    b.box(pt('#26272A'), (-8.75, 9.76, F1 + .92), (-8.35, 10.05, F1 + .94)); b.box(pt('#26272A'), (-8.75, 10.03, F1 + .94), (-8.35, 10.05, F1 + 1.2))
    for i in range(16):
        y = 8.6 + (i % 8) * .13; z = F1 + 1.5 + (i // 8) * .3
        b.box(pt(r.choice(PACK)), (-7.96, y, z), (-7.93, y + .09, z + .2)); b.box(pt('#F2F0EA'), (-7.965, y + .015, z + .1), (-7.96, y + .075, z + .18))
    tubelight(-9.4, 10.6, SOF, 0, 1.2, 'khet', 8, 6)
    b.zone('khet', (-10.9, KY + .1, F1), (-7.9, 12.5, SOF), cam=2.4, label='New Kheteshwar Electronics')
    b.npc('khet_man', (-9.3, 10.6, F1), -90, pose='counter', role='shopkeeper', line='Charger? Original jaisa hi hai.')
    b.marker('shop', 'khet_counter', (-9.4, 9.35, F1 + .9), facing(90))
# the corner beyond: yellow bin, AC unit, bank posters
b.cyl(pt('#D9BE2A'), (-8.05, 7.95), .19, F1, F1 + .55, 12, r_top=.24, cap=False, collide=True); b.cyl(pt('#D9BE2A'), (-8.05, 7.95), .255, F1 + .52, F1 + .56, 12, cap=False); b.cyl(pt('#2B2C2A'), (-8.05, 7.95), .22, F1 + .45, F1 + .46, 12)

# notice board in the lobby, facing the back court side of the bay wall
NBX = 10.24
b.box(pt('#5B3826'), (NBX - .06, -5.6, F2 + .85), (NBX, -2.6, F2 + 2.05), skip='X'); b.box(pt('#23493A'), (NBX - .065, -5.52, F2 + .92), (NBX - .06, -2.68, F2 + 1.98))
r = random.Random(12)
for i in range(13):
    y, z = -5.4 + (i % 7) * .39 + r.uniform(-.03, .03), F2 + 1.0 + (i // 7) * .48
    w, h = r.uniform(.2, .3), r.uniform(.28, .38)
    c = r.choice(['#F4F2EA', '#F4F2EA', '#EBE27C', '#BFE3C6', '#F2C6C6', '#BFD8F2'])
    b.quad(pt(c), (NBX - .07, y, z), (NBX - .07, y + w, z), (NBX - .07, y + w, z + h), (NBX - .07, y, z + h), face=(-1, 0, 0))
    for k in range(5): b.quad(pt('#6B6A70'), (NBX - .073, y + .03, z + h - .08 - k * .05), (NBX - .073, y + w - .03 - r.random() * .08, z + h - .08 - k * .05), (NBX - .073, y + w - .03 - r.random() * .05, z + h - .068 - k * .05), (NBX - .073, y + .03, z + h - .068 - k * .05), face=(-1, 0, 0))
    b.cyl(pt('#D8342B'), (NBX - .075, y + w / 2), .012, z + h - .03, z + h - .01, 6)
b.text(pt('#8E1B22'), 'NOTICE BOARD', (NBX - .005, -4.1, F2 + 2.2), 180, .13)
b.marker('info', 'sc_notices', (NBX - .1, -4.1, F2 + 1.4), facing(180), title='NOTICE BOARD', text='Lost: ek kaala umbrella, mart ke hooks se. Mera hi tha.|Cycle bechni hai, brakes optional.|Tuition: 11th-12th Maths, faculty housing.|RC table booking phone pe nahi hoti.|Flatmate wanted for PS-2, Bangalore.')

# =============================================================================================
# SBI (Shop No - 12): verandah on the back court, long blue board on the parapet
SY = 8.3
wl((-7.8, SY), (10.85, SY), F2, SOF, WHITE, PEACH_IN, [dict(s=4.4, w=2.3, z0=F2, z1=2.85, kind='gap'), dict(s=8.4, w=1.7, z0=F2 + .9, z1=2.75, kind='win'), dict(s=11.2, w=1.7, z0=F2 + .9, z1=2.75, kind='win')], name='sbifront')
for s in (8.4, 11.2):
    glazing((-7.8 + s, SY), (-7.8 + s + 1.7, SY), F2 + .9, 2.75, '#C9CDCE', mull=(.85,), collide=False)
glazing((-3.4, SY), (-1.1, SY), F2, 2.85, '#C9CDCE', mull=(1.1,), transom=2.6, gaps=((1.15, 2.3),))
b.door('sbi', (-1.16, SY), F2 + .01, 1.06, 2.03, 180, 'metal_v:#C9CDCE', glass='glass_pane', swing=-1, open=88)
with b.shared('DET_all'):      # collapsible grille folded to both sides of the entrance
    for x0, n in ((-3.62, 5), (-1.08, 4)):
        for i in range(n):
            x = x0 + i * .06
            b.box(pt('#3A3D42'), (x, SY - .2, F2), (x + .018, SY - .17, 2.85))
        for z in (.9, 1.5, 2.1, 2.6): b.box(pt('#3A3D42'), (x0, SY - .205, z), (x0 + n * .06, SY - .2, z + .03))
    board(.35, 5.7 - .13, 3.78, -90, 11.0, 1.1, '#2C3C86', .12, frame='#23306C')
    b.text(pt('#FFFFFF'), 'SBI', (-2.8, 5.7 - .255, 3.78), -90, .62)
    b.text(pt('#FFFFFF'), 'STATE BANK OF INDIA', (1.6, 5.7 - .255, 3.92), -90, .27, 4.6); b.text(pt('#C9D3F2'), 'BITS PILANI GOA CAMPUS BRANCH', (1.6, 5.7 - .255, 3.52), -90, .15, 4.6)
    board(-11.13, 1.9, 3.66, 180, 3.6, .72, '#2C3C86', .07); b.text(pt('#FFFFFF'), 'SBI', (-11.205, 2.8, 3.66), 180, .36); b.text(pt('#FFFFFF'), 'ATM', (-11.205, 1.0, 3.66), 180, .2)
    board(-11.13, 4.6, 3.66, 180, 1.7, .72, '#83544C', .07); b.text(pt('#F3F1EC'), 'J V SHETTY', (-11.205, 4.6, 3.8), 180, .17, 1.5); b.text(pt('#F3F1EC'), 'MEGA MART', (-11.205, 4.6, 3.54), 180, .17, 1.5)
    # SBI WELCOMES SCHOLARS between the columns
    ac_unit(-7.0, SY - .11, 2.55, -90)
tboard(-.1, 6.0, 2.72, -90, 3.75, .26, 'SBI WELCOMES SCHOLARS', '#FFFFFF', '#6E4A8C', None, .04)
for i, (x, c, t) in enumerate(((-6.6, '#22449A', 'EDUCATION|LOAN'), (-5.4, '#F2F0EA', 'KYC|UPDATE|KARAO'), (-4.4, '#6E4A8C', 'YOU ONLY|NEED ONE|APP'))):
    tboard(x, SY - .11, F2 + 1.45, -90, .75, 1.0, t, '#1F2F7E' if c == '#F2F0EA' else '#FFFFFF', c, '#C9CDCE', .015, size=.55)
shopno(12, 1.1 - .85, SY - .12, 2.95, -90)
b.marker('entrance', 'sbi', (-1.7, 6.9, F2), 0, place='sbi'); b.marker('shutter', 'sbi', (-2.25, SY - .14, 2.86), facing(-90), w=2.4, h=2.3)
pot(-1.75, 6.2, F2, plant=('#2F6B34', '#3F8445', '#EDEFE6')); pot(1.6, 6.2, F2, plant=('#2F6B34', '#3F8445', '#EDEFE6'))
with b.obj('INT_sbi'):
    counter(-6.6, 11.3, 5.4, 11.8, F2, 1.0, '#7E8FBF', '#E8E4DA')
    b.box(pt('#C9CDCE'), (-6.6, 11.5, F2 + 1.0), (5.4, 11.52, F2 + 1.04)); b.quad('glass_pane', (-6.6, 11.51, F2 + 1.15), (5.4, 11.51, F2 + 1.15), (5.4, 11.51, F2 + 1.8), (-6.6, 11.51, F2 + 1.8))
    for x in (-6.6, -3.6, -.6, 2.4, 5.4): b.box(pt('#C9CDCE'), (x - .03, 11.49, F2 + 1.0), (x + .03, 11.53, F2 + 1.85))
    b.collider_box((-.6, 11.51, F2 + 1.4), (6.0, .04, .5), name='glass')
    for x, t in ((-5.1, 'CASH'), (-2.1, 'PASSBOOK'), (.9, 'DEMAND DRAFT'), (3.9, 'ENQUIRY')):
        b.box(pt('#2C3C86'), (x - .6, 11.47, F2 + 1.9), (x + .6, 11.5, F2 + 2.12)); b.text(pt('#FFFFFF'), t, (x, 11.466, F2 + 2.01), -90, .1, 1.05)
        b.box(pt('#26272A'), (x - .25, 12.0, F2 + 1.0), (x + .25, 12.03, F2 + 1.32)); b.box(pt('#D9DBD8'), (x - .7, 11.9, F2 + .9), (x + .7, 12.4, F2 + .94))
    b.box(pt('#E9E4D8'), (6.2, 13.1, F2), (10.4, 13.48, F2 + 2.0))
    for i in range(4): b.box(pt('#8C9095'), (6.25 + i * 1.03, 13.06, F2 + .1), (7.2 + i * 1.03, 13.1, F2 + 1.9))
    # steel chairs in threes, rope posts, a cheque writing ledge
    for x in (3.0, 5.0, 7.0):
        for k in range(3):
            with b.at((x + k * .5, 9.0, F2), 180):
                b.box(pt('#A9AEB2'), (-.22, -.2, .42), (.22, .2, .45)); b.box(pt('#A9AEB2'), (-.22, .18, .5), (.22, .21, .85)); b.box(pt('#6B6F74'), (-.02, -.05, 0), (.02, .05, .42))
            b.seat(f'sbi_{round(x)}_{k}', (x + k * .5, 9.0, F2 + .45), 90)
        b.collider_box((x + .5, 9.0, F2 + .45), (.74, .24, .45), name='chairs')
    for x in (-5.1, -3.3, -1.5):
        b.cyl(pt('#C9A24A'), (x, 10.1), .14, F2, F2 + .03, 10); b.cyl(pt('#C9A24A'), (x, 10.1), .025, F2 + .03, F2 + .95, 8); b.collider_cyl((x, 10.1, F2 + .5), .1, .5, name='post')
    b.tube(pt('#7A1F26'), (-5.1, 10.1, F2 + .88), (-3.3, 10.1, F2 + .8), .018, 6); b.tube(pt('#7A1F26'), (-3.3, 10.1, F2 + .8), (-1.5, 10.1, F2 + .88), .018, 6)
    b.box(pt('#15181D'), (1.0, 13.42, F2 + 2.0), (2.6, 13.48, F2 + 2.5)); b.text(pt('#FF5A3C'), 'TOKEN 87', (1.8, 13.415, F2 + 2.25), -90, .2)
    for x in (-4.2, .6, 5.4): tubelight(x, 10.2, SOF, 0, 1.2, f'sbi{round(x)}', 10, 8)
    b.zone('sbi', (-7.6, SY + .1, F2), (10.7, 13.5, SOF), cam=3, label='SBI Campus Branch', place='sbi')
    for i, x in enumerate((-5.1, -2.1)): b.npc(f'sbi_teller{i}', (x, 12.3, F2), -90, pose='counter', role='shopkeeper', line=['Next token.', 'Lunch ke baad aana.'][i])
    b.npc('sbi_queue', (-5.1, 10.75, F2), 90, pose='stand', role='student', line='KYC teesri baar kara raha hoon.')
    b.marker('sound', 'sbi_ac', (2, 12.5, SOF - .3), 0, kind='ac', radius=8); b.marker('shop', 'sbi_counter', (-2.1, 10.9, F2 + .9), facing(90))
b.npc('sbi_guard', (-3.8, 7.6, F2), -90, pose='stand', role='guard', line='Helmet utaar ke andar jaiye.')
b.marker('info', 'sbi_hours', (-4.4, SY - .15, F2 + 1.4), facing(-90), title='SBI, Shop No. 12', text='Monday to Friday 10 AM to 4 PM|Lunch time mein patience rakhein|ATM: 24 hours, porch ke paas')

# =============================================================================================
# back shops: beauty parlour (closed), tailor, vegetables, juice corner
# ---- parlour
wl((-3.0, LY), (-7.65, LY), F2, SOF, WHITE, PEACH_IN, [dict(s=.5, w=3.4, z0=F2, z1=SH, kind='win')], name='parlour')
with b.at((-6.9, LY + .03, 0), 0):
    BR = '#4A2A1C'
    b.box(pt(BR), (0, -.04, F2), (3.4, .0, SH))
    for (x0, x1, z0, z1, c) in ((.08, 2.15, F2 + 1.22, 2.24, '#5C5A66'), (.08, 1.05, F2 + .08, F2 + 1.14, '#C9BFCF'), (1.13, 2.15, F2 + .08, F2 + 1.14, '#8A5A78'), (.08, 2.15, 2.3, 2.52, '#9FB2A4'), (2.42, 3.2, F2 + .95, 2.2, '#2FA79B'), (2.35, 3.3, 2.3, 2.52, '#9FB2A4')):
        b.box(pt(c), (x0, 0, z0), (x1, .012, z1), skip='y')
    b.box(pt(BR), (2.25, 0, F2), (2.33, .05, 2.45)); b.box(pt('#C9CDCE'), (2.38, .02, F2 + .98), (2.42, .06, F2 + 1.2)); b.box(pt('#C9CDCE'), (2.38, .05, F2 + 1.08), (2.52, .07, F2 + 1.1))
    # abstract hair-wave poster art
    for i in range(7): b.poly(pt(['#3A1D2B', '#5B2B3E', '#7A3B4F'][i % 3]), [(.1 + i * .05, .014 + i * .001, F2 + 1.25), (.2 + i * .06, .014 + i * .001, F2 + 1.25), (.42 + i * .05, .014 + i * .001, 1.95), (.3 + i * .04, .014 + i * .001, 2.22), (.18 + i * .04, .014 + i * .001, 2.22)], face=(0, 1, 0))
b.text(pt('#FFFFFF'), 'GET YOUR', (-5.4, LY + .05, 2.1), 90, .09); b.text(pt('#FFFFFF'), 'MIRROR SHINE', (-5.4, LY + .05, 1.93), 90, .09)
b.text(pt('#FFFFFF'), 'LADIES ONLY', (-4.09, LY + .05, 1.9), 90, .085)
tboard(-5.2, LY + .11, 2.77, 90, 3.4, .33, 'LADIES BEAUTY PARLOUR', '#FFFFFF', '#8A2B63', '#F2C6DA', .05); shopno(5, -3.28, LY + .125, 2.35, 90)
b.marker('shop', 'parlour_door', (-4.1, LY + .5, F2 + .9), facing(-90))
# ---- tailor
wl((.7, LY), (-3.0, LY), F2, SOF, WHITE, PEACH_IN, [dict(s=.45, w=2.8, z0=F2, z1=SH, kind='gap')], name='tailorf')
tboard(-1.15, LY + .11, 2.77, 90, 3.0, .33, 'TAILOR  -  ALTERATION & FITTING', '#1B1512', '#E3D5B0', '#6E4A3A', .05); shopno(6, .44, LY + .125, 2.3, 90)
b.marker('shutter', 'tailor', (-1.15, LY + .1, SH), facing(90), w=2.82, h=SH - F2)
with b.obj('INT_back'):
    counter(-2.4, LY - .85, -.3, LY - .35, F2, .85, '#A9774B', '#D8B98A')
    b.box(pt('#2A2B2E'), (-2.15, -12.55, F2 + .72), (-1.05, -12.05, F2 + .77)); [b.tube(pt('#2A2B2E'), (x, -12.3, F2), (x, -12.3, F2 + .72), .025, 6) for x in (-2.05, -1.15)]
    b.box(pt('#15161A'), (-1.95, -12.36, F2 + .77), (-1.35, -12.24, F2 + .84)); b.box(pt('#15161A'), (-1.45, -12.36, F2 + .84), (-1.33, -12.24, F2 + 1.08)); b.box(pt('#15161A'), (-1.95, -12.35, F2 + 1.0), (-1.33, -12.25, F2 + 1.1)); b.cyl(pt('#C9A24A'), (-1.28, -12.3), .06, F2 + .95, F2 + 1.05, 10)
    b.collider_box((-1.6, -12.3, F2 + .5), (.56, .28, .5), name='machine')
    r = random.Random(14)
    for i in range(12):         # shirts and lab coats on the rail
        x = -2.75 + i * .27; c = r.choice(['#F4F2EA', '#F4F2EA', '#F4F2EA', '#5B6B8C', '#22336B', '#B9C7D9', '#7A2430'])
        b.poly(pt(c), [(x - .02, -14.7, F2 + 1.1), (x + .2, -14.7, F2 + 1.1), (x + .22, -14.7, F2 + 1.95), (x + .09, -14.7, F2 + 2.05), (x - .04, -14.7, F2 + 1.95)], face=(0, 1, 0)); b.poly(pt('#D9D6CC'), [(x + .08, -14.695, F2 + 1.1), (x + .1, -14.695, F2 + 1.1), (x + .1, -14.695, F2 + 1.95), (x + .08, -14.695, F2 + 1.95)], face=(0, 1, 0))
    b.tube(pt('#9AA0A6'), (-2.9, -14.7, F2 + 2.07), (.6, -14.7, F2 + 2.07), .012, 6)
    for i in range(10): b.box(pt(r.choice(PACK)), (.3, -14.4 + i * .28, F2 + 1.0), (.58, -14.2 + i * .28, F2 + 1.0 + r.uniform(.12, .3)))
    b.box(pt('#8A6A4A'), (.28, -14.5, F2 + .96), (.6, -11.5, F2 + 1.0)); b.tube(pt('#F2C62C'), (-1.9, LY - .6, F2 + .86), (-1.2, LY - .5, F2 + .86), .012, 4)
    tubelight(-1.2, -12.4, SOF, 0, 1.2, 'tailor', 8, 6)
    b.npc('tailor', (-1.7, -12.95, F2 + .45), 90, pose='sit', role='shopkeeper', line='Lab coat ki lambai kam karni hai? Do din.'); b.box(pt('#5B3826'), (-1.95, -13.2, F2 + .4), (-1.45, -12.75, F2 + .45)); b.box(pt('#5B3826'), (-1.75, -13.0, F2), (-1.65, -12.9, F2 + .4))
    b.zone('tailor', (-2.9, -14.9, F2), (.6, LY - .05, SOF), cam=2.6, label='Tailor')
    # ---- vegetables and fruit: stepped crates
    r = random.Random(15)
    veg = [('#C8301F', .045), ('#D98A2B', .05), ('#5E8C2F', .06), ('#7A4A8C', .055), ('#E0C22E', .045), ('#B58A56', .05), ('#3E7A2C', .05), ('#E46A1F', .055), ('#8E2F22', .05)]
    for row in range(3):
        for i in range(5):
            x = 1.2 + i * .74; y = LY - .55 - row * .48; z = F2 + .28 + row * .26
            b.box(pt('#8A6A4A'), (x - .34, y - .22, z - .28 if row == 0 else F2), (x + .34, y + .22, z - .02), skip='z') if row < 3 else None
            crate(x, y, z - .02, ['#2E8B4A', '#C2242C', '#1F5FA8'][(i + row) % 3], .66, .42, .16)
            c, rr = veg[(i * 2 + row * 3) % len(veg)]
            for k in range(11):
                px, py = x - .24 + (k % 4) * .155 + r.uniform(-.02, .02), y - .12 + (k // 4) * .12 + r.uniform(-.02, .02)
                b.cyl(pt(c), (px, py), rr, z + .06, z + .06 + rr * 1.1, 6, r_top=rr * .75); 
    b.collider_box((2.72, LY - 1.05, F2 + .5), (1.85, .75, .5), name='veg')
    for i in range(7):          # bananas and garlic strings hanging
        x = 1.3 + i * .5
        b.tube(pt('#B9A98C'), (x, LY - .5, SOF), (x, LY - .5, F2 + 2.2), .006, 4)
        for k in range(5): b.tube(pt('#E9C92E' if i % 2 == 0 else '#EFE8DC'), (x, LY - .5, F2 + 2.2 - k * .03), (x + math.cos(k * 1.3) * .1, LY - .5 + math.sin(k * 1.3) * .1, F2 + 2.05 - k * .03), .02, 5)
    b.box(pt('#D9DBDD'), (4.55, LY - .9, F2 + .95), (4.9, LY - .55, F2 + 1.05)); b.box(pt('#A9774B'), (4.4, LY - 1.1, F2), (5.0, LY - .35, F2 + .95), skip='z'); b.collider_box((4.7, LY - .72, F2 + .55), (.3, .38, .55), name='till')
    b.npc('veg_seller', (2.9, LY - 2.2, F2), 90, pose='counter', role='shopkeeper', line='Kela le lo, chaalis ka dozen.')
    tubelight(2.9, -12.0, SOF, 0, 1.2, 'veg', 8, 6); b.zone('veg', (.8, -14.9, F2), (5.0, LY - .05, SOF), cam=2.8, label='Sabzi aur fruits')
    # ---- juice corner
    counter(5.75, LY - .7, 9.75, LY - .2, F2, 1.0, '#E07B1F', '#F2EFE6')
    b.text(pt('#FFFFFF'), 'FRESH JUICE  -  SHAKES', (7.75, LY - .195, F2 + .55), 90, .17)
    for i in range(3):
        x = 6.2 + i * .4
        b.box(pt('#26272A'), (x - .09, LY - .55, F2 + 1.0), (x + .09, LY - .37, F2 + 1.14)); b.cyl(pt(['#E9862A', '#C2242C', '#E9D23A'][i]), (x, LY - .46), .06, F2 + 1.14, F2 + 1.38, 8, r_top=.085); b.cyl(pt('#26272A'), (x, LY - .46), .08, F2 + 1.38, F2 + 1.41, 8)
    for i in range(10): b.cyl(pt('#E9862A' if i < 6 else '#C8301F'), (8.2 + (i % 5) * .11, LY - .5 + (i // 5) * .11), .05, F2 + 1.0, F2 + 1.07, 7, r_top=.03)
    b.box(pt('#D9DBDD'), (9.1, LY - .6, F2 + 1.0), (9.5, LY - .3, F2 + 1.35)); b.cyl(pt('#E9862A'), (9.3, LY - .45), .1, F2 + 1.35, F2 + 1.6, 9)
    with b.at((5.4, -14.55, F2), 0): shelf(3.6, [['carton'], ['bottle'], ['jar', 'bottle'], ['jar'], ['bottle', 'jar']], seed=44, edge='#E07B1F')
    with b.at((9.75, -14.1, F2), facing(90) - 0): fridge('#1D7A46', title='JUICE', seed=61)
    b.npc('juice_man', (7.4, LY - 1.15, F2), 90, pose='counter', role='shopkeeper', line='Mosambi, bina baraf? Do minute.')
    tubelight(7.6, -12.4, SOF, 0, 1.2, 'juice', 9, 7); b.zone('juice', (5.2, -14.9, F2), (10.25, LY - .05, SOF), cam=2.8, label='Juice Corner')
    b.marker('sound', 'juice_mixer', (6.4, LY - .5, F2 + 1.2), 0, kind='mixer', radius=5)
wl((5.1, LY), (.7, LY), F2, SOF, WHITE, PEACH_IN, [dict(s=.3, w=3.9, z0=F2, z1=SH, kind='gap')], name='vegf')
tboard(2.85, LY + .11, 2.77, 90, 3.9, .33, 'VEGETABLES & FRUITS', '#FFFFFF', '#1D7A46', '#F2E27A', .05); shopno(7, 5.12, LY + .125, 2.3, 90)
b.marker('shutter', 'veg', (2.85, LY + .1, SH), facing(90), w=3.92, h=SH - F2)
wl((10.35, LY), (5.1, LY), F2, SOF, WHITE, PEACH_IN, [dict(s=.45, w=4.3, z0=F2, z1=SH, kind='gap')], name='juicef')
tboard(7.75, LY + .11, 2.77, 90, 4.3, .33, 'JUICE CORNER', '#FFFFFF', '#E07B1F', '#FFFFFF', .05); shopno(8, 10.12, LY + .125, 2.5, 90)
b.marker('shutter', 'juice', (7.75, LY + .1, SH), facing(90), w=4.32, h=SH - F2)
b.marker('shop', 'tailor_counter', (-1.35, LY + .3, F2 + .9), facing(-90)); b.marker('shop', 'veg_counter', (2.9, LY + .3, F2 + .9), facing(-90)); b.marker('shop', 'juice_counter', (7.4, LY + .35, F2 + .9), facing(-90))
tboard(10.12, LY + .11, 1.75, 90, .38, .56, 'MOSAMBI 40|WATERMELON 40|PINEAPPLE 45|MANGO SHAKE 60|OREO SHAKE 70', '#7A3B0E', '#FBE9C6', None, .01)

# =============================================================================================
# back court: a raised bed with a small tree, benches
b.box(f'stone_v:{GRANITE}', (-1.0, -2.3, C2 - .1), (1.9, .6, C2 + .42), top='stone_v:#4B3A2C', collide=True, name='bed'); b.box(f'stone_v:{GRANITE_D}', (-1.08, -2.38, C2 + .36), (1.98, -2.02, C2 + .46)); b.box(f'stone_v:{GRANITE_D}', (-1.08, .32, C2 + .36), (1.98, .68, C2 + .46)); b.box(f'stone_v:{GRANITE_D}', (-1.08, -2.02, C2 + .36), (-.72, .32, C2 + .46)); b.box(f'stone_v:{GRANITE_D}', (1.62, -2.02, C2 + .36), (1.98, .32, C2 + .46))
b.collider_cyl((.45, -.85, 2.2), .16, 1.8, name='trunk')
def limb(p, q, r0, r1, c='#6E5A48', n=7):
    A, B_ = Vector(p), Vector(q); d = (B_ - A).normalized(); u = d.cross(Vector((0, 1, .1))).normalized(); v = d.cross(u)
    for i in range(n):
        t0, t1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        e0, e1 = u * math.cos(t0) + v * math.sin(t0), u * math.cos(t1) + v * math.sin(t1)
        b.quad(pt(c), A + e0 * r0, A + e1 * r0, B_ + e1 * r1, B_ + e0 * r1, face=e0 + e1)
limb((.45, -.85, C2 + .4), (.55, -.8, 2.6), .14, .1); limb((.55, -.8, 2.55), (1.5, -.2, 4.2), .08, .04); limb((.55, -.8, 2.55), (-.5, -1.5, 4.3), .08, .04); limb((.55, -.8, 2.55), (.5, -.4, 4.8), .08, .03)
GREENS = ['#4E7A2E', '#5E8C35', '#3E6B2A', '#6E9A3F', '#557F30']
for (x, y, z, rr, s) in ((1.5, -.2, 4.2, 1.2, 1), (-.5, -1.5, 4.3, 1.25, 2), (.5, -.4, 4.9, 1.35, 3), (.2, .5, 4.1, .95, 4), (1.1, -1.7, 4.4, 1.05, 5)):
    leaf_bush(x, y, z - .2, rr, rr, rr * .75, 430, GREENS, .14, seed=s)
leaf_bush(.45, -.85, C2 + .42, 1.1, 1.1, .4, 300, ['#3E6B2A', '#7A9B3A', '#8C2F4A'], .1, seed=9)
for i, (x, y) in enumerate(((-5.4, -.9), (6.0, -.9))):
    b.box(f'stone_v:{STRIPE}', (x - .25, y - .8, C2 + .38), (x + .25, y + .8, C2 + .46)); [b.box(f'stone_v:{FLOOR}', (x - .2, y + s - .1, C2), (x + .2, y + s + .1, C2 + .38)) for s in (-.55, .55)]
    b.collider_box((x, y, C2 + .35), (.25, .8, .36), name='bench')
    for k in (-.4, .4): b.seat(f'back_{i}_{0 if k < 0 else 1}', (x, y + k, C2 + .46), 0 if i == 0 else 180)
dustbin(6.9, 5.0, C2, '#1E4FA8', 0); dustbin(6.9, -6.7, C2, '#2C5B36', 180)
# front court: the croton bed in a bowed granite ring
def ring(cx, cy, rx, ry, n=26, e=3.0):
    return [(cx + math.copysign(abs(math.cos(2 * math.pi * i / n)) ** (2 / e), math.cos(2 * math.pi * i / n)) * rx, cy + math.copysign(abs(math.sin(2 * math.pi * i / n)) ** (2 / e), math.sin(2 * math.pi * i / n)) * ry) for i in range(n)]
BX, BY = -16.2, -.65
o1, i1 = ring(BX, BY, 1.75, 2.5), ring(BX, BY, 1.5, 2.25)
for k in range(len(o1)):
    j = (k + 1) % len(o1)
    b.quad(f'stone_v:{GRANITE}', (*o1[k], F0), (*o1[j], F0), (*o1[j], F0 + .4), (*o1[k], F0 + .4), face=(o1[k][0] - BX, o1[k][1] - BY, 0)); b.quad('stone_v:#8E655A', (*o1[k], F0 + .4), (*o1[j], F0 + .4), (*i1[j], F0 + .4), (*i1[k], F0 + .4), face=(0, 0, 1)); b.quad(f'stone_v:{GRANITE_D}', (*i1[k], F0 + .25), (*i1[j], F0 + .25), (*i1[j], F0 + .4), (*i1[k], F0 + .4), face=(BX - i1[k][0], BY - i1[k][1], 0))
b.poly('stone_v:#4B3A2C', [(*p, F0 + .28) for p in i1], face=(0, 0, 1))
b.collider_box((BX, BY, F0 + .5), (1.7, 1.9, .5), name='croton'); b.collider_box((BX, BY, F0 + .5), (1.25, 2.45, .5), name='croton')
CROT = ['#E3C21E', '#F0D335', '#C9B422', '#A9B52A', '#6E9A2F', '#E9A81E']
for i in range(16):
    a = 2 * math.pi * i / 16
    leaf_bush(BX + math.cos(a) * 1.05, BY + math.sin(a) * 1.75, F0 + .42, .52, .56, .6, 170, CROT if i % 4 else ['#4E7A2E', '#5E8C35', '#C9B422'], .085, seed=40 + i)
leaf_bush(BX, BY, F0 + .7, 1.0, 1.6, .95, 700, ['#3E6B2A', '#4E7A2E', '#5E8C35', '#6E9A3F'], .11, seed=60); leaf_bush(BX + .1, BY - .2, F0 + 1.3,   .55, .6, .7, 260, ['#4E7A2E', '#6E9A3F', '#8FB84A'], .12, seed=61)

# =============================================================================================
#                                      RED CHILLIES
# =============================================================================================
HX0, HX1, HY0, HY1 = 16.68, 26.29, -12.24, 8.18
EAVE = 4.0
YM = (HY0 + HY1) / 2
PITCH = 21
RK = math.tan(math.radians(PITCH))
RIDGE = EAVE + (HY1 - HY0) / 2 * RK
# side walls (long eaves), white inside
wl((HX0, HY0), (HX1, HY0), DEEP, EAVE, WHITE, PEACH, [dict(s=1.6, w=1.8, z0=F2 + 1.0, z1=F2 + 2.4, kind='win'), dict(s=5.6, w=1.8, z0=F2 + 1.0, z1=F2 + 2.4, kind='win')], name='rcS')
wl((HX0, HY1), (HX1, HY1), DEEP, EAVE, PEACH, WHITE, [dict(s=3.2, w=1.8, z0=F2 + 1.0, z1=F2 + 2.4, kind='win'), dict(s=6.3, w=1.8, z0=F2 + 1.0, z1=F2 + 2.4, kind='win')], name='rcN')
for (y, ss) in ((HY0, (1.6, 5.6)), (HY1, (3.2, 6.3))):
    for s in ss:
        glazing((HX0 + s, y), (HX0 + s + 1.8, y), F2 + 1.0, F2 + 2.4, BLUE, mull=(.87,), collide=False)
# inner wall: kitchen hatch with a blue roll shutter, and the wide low opening to the counter room
ops = [dict(s=10.1, w=2.0, z0=F2 + .95, z1=F2 + 2.35, kind='win'), dict(s=14.6, w=5.4, z0=F2, z1=F2 + 2.4, kind='gap')]
wl((HX0, HY0), (HX0, HY1), F2, EAVE, WHITE, WHITE, ops, name='rcW')
# gable triangles: inner wall and the lawn end
for x, cin, cout, nx in ((HX0, WHITE, PEACH, -1), (HX1, WHITE, PEACH, 1)):
    for dx, c, f in ((-.11, cout if nx < 0 else cin, -1), (.11, cin if nx < 0 else cout, 1)):
        b.poly(P(c), [(x + dx, HY0, EAVE), (x + dx, HY1, EAVE), (x + dx, YM, RIDGE)], face=(f, 0, 0))
    b.collider_box((x, YM, EAVE + 1.0), (.11, 6, 1.0), name='gable')
gable_roof(HX0 - .25, HX1 + 1.25, HY0 - .75, HY1 + .75, EAVE - .75 * RK + .16, PITCH, 'x', '#F8F1E2', name='rcroof')
# lawn side: blue pillars, a low wall with open bays
PY = [HY0 + (HY1 - HY0) * i / 6 for i in range(7)]
for i, y in enumerate(PY):
    b.box(pt(BLUE), (HX1 - .17, y - .17, F2 - .1), (HX1 + .17, y + .17, EAVE), collide=True, name='pillar', skip='zZ')
    b.box(pt('#1B3560'), (HX1 - .19, y - .19, F2 - .1), (HX1 + .19, y + .19, F2 + .3), skip='z')
wl((HX1, HY0), (HX1, HY1), EAVE - .42, EAVE, WHITE, PEACH, name='rcbeam', t=.24)
b.box(P('#8F7F72'), (HX1 - .1, HY0, DEEP), (HX1 + .11, HY1, F2 - .01))
OPEN = (2, 4)
for i in range(6):
    if i in OPEN: continue
    wl((HX1, PY[i] + .17), (HX1, PY[i + 1] - .17), F2, F2 + .72, WHITE, PEACH, t=.18, name='rclow'); b.box(f'stone_v:{GRANITE_D}', (HX1 - .13, PY[i] + .17, F2 + .72), (HX1 + .13, PY[i + 1] - .17, F2 + .77))
for i in OPEN:      # steps down to the lawn
    b.stairs(f'stone_v:{PORCHF}', (HX1 + .11 + 6 * .32, (PY[i] + PY[i + 1]) / 2, F2 - .96), 180, PY[1] - PY[0] - .5, .96, 6, run=.32, name='lawnsteps')
# red board over the lawn side and over the way in from the back court
board(HX1 + .13, YM, EAVE + .78, 0, 6.4, .8, RED, .08, frame='#F2EFE6'); b.text(pt('#FFFFFF'), 'RED CHILLY RESTAURANT', (HX1 + .22, YM, EAVE + .78), 0, .4, 5.8, raise_=.03, side=pt('#7A0E15'))
board(7.5 - .13, .1, 3.72, 180, 6.4, .78, RED, .08, frame='#F2EFE6'); b.text(pt('#FFFFFF'), 'RED CHILLY RESTAURANT', (7.5 - .22, .1, 3.72), 180, .38, 5.8, raise_=.03, side=pt('#7A0E15'))
# counter room
wl((10.3, -10.4), (10.3, 8.3), F2, SOF, PEACH_IN, '#F1DDB4', [dict(s=13.6, w=4.8, z0=F2, z1=2.6, kind='gap')], name='rcfront')
wl((10.3, 1.5), (HX0, 1.5), F2, SOF, '#F1DDB4', WHITE, name='rcback')
wl((10.3, 8.29), (16.8, 8.29), F2, SOF, PEACH, '#F1DDB4', [dict(s=2.3, w=2.4, z0=F2 + .95, z1=F2 + 2.05, kind='win')], name='rcside')
b.quad(pt('#DCE9DA'), (12.6, 8.27, F2 + .95), (15.0, 8.27, F2 + .95), (15.0, 8.27, F2 + 2.05), (12.6, 8.27, F2 + 2.05), face=(0, -1, 0)); glazing((12.6, 8.24), (15.0, 8.24), F2 + .95, F2 + 2.05, '#EDEAE2', mull=(.8, 1.6), collide=False, glass=False)
wl((10.3, -12.3), (HX0, -12.3), F2, SOF, WHITE, WHITE); wl((13.2, -12.3), (13.2, 1.5), F2, SOF, WHITE, WHITE)
tboard(10.19, 5.6, 2.76, 180, 4.8, .34, 'RED CHILLY RESTAURANT', '#FFFFFF', RED, '#F4D35E', .05); shopno(9, 10.18, 2.75, 2.3, 180)
b.marker('entrance', 'red_chillies', (9.2, 5.6, F2), 0, place='red_chillies'); b.marker('entrance', 'shopping_complex', (-24.0, 0, F0), 0, place='shopping_complex')
b.marker('shutter', 'rc', (10.16, 5.6, 2.6), facing(180), w=4.82, h=2.05)
for i in OPEN: b.marker('shutter', f'rc_lawn{i}', (HX1 + .05, (PY[i] + PY[i + 1]) / 2, EAVE - .42), facing(0), w=PY[1] - PY[0] - .36, h=EAVE - .42 - F2)

with b.obj('INT_rc'):
    FL = F2
    # blue beams across the hall, resting on the pillars and the lettering wall
    for y in (PY[1], PY[3], PY[5]): b.box(pt('#2B5C96'), (HX0 + .1, y - .12, EAVE - .34), (HX1 - .1, y + .12, EAVE + .02))
    # wall lettering and the painted trees with people carrying baskets
    wx = HX0 + .115
    b.text(pt('#C2242C'), 'RED CHILLY', (wx + .004, -7.2, FL + 2.55), 0, .52); b.text(pt('#1B1512'), 'RESTAURANT', (wx + .004, -7.2, FL + 1.98), 0, .27)
    def acacia(y, z, s, seed):
        r = random.Random(seed)
        with b.at((wx, y, FL + z), facing(0)):
            def fl(c, pts, d=.004): b.poly(pt(c), [(p[0] * s, -d, p[1] * s) for p in pts], face=(0, -1, 0))
            fl('#6B4A2E', [(-.05, 0), (.05, 0), (.03, .55), (-.03, .55)]); fl('#6B4A2E', [(-.03, .5), (.02, .5), (-.3, .85), (-.36, .85)]); fl('#6B4A2E', [(0, .5), (.04, .5), (.34, .88), (.27, .88)])
            for k in range(9):
                cx, cz, rx, rz2 = r.uniform(-.55, .55), .95 + r.uniform(-.06, .12), r.uniform(.2, .36), r.uniform(.07, .13); n = 10
                fl(r.choice(['#5E7A35', '#6E8C3F', '#4E6A2C', '#8A7A3A']), [(cx + math.cos(2 * math.pi * i / n) * rx, cz + math.sin(2 * math.pi * i / n) * rz2) for i in range(n)], .005 + k * .0008)
            for k, x in enumerate((-.62, -.42, .5)):
                c = ['#C2502B', '#2F6F86', '#C99A2B'][k]
                fl(c, [(x - .07, -.02), (x + .07, -.02), (x + .035, .24), (x - .035, .24)], .014); n = 8
                fl('#3A2317', [(x + math.cos(2 * math.pi * i / n) * .03, .28 + math.sin(2 * math.pi * i / n) * .035) for i in range(n)], .014); fl('#A9774B', [(x - .06, .32), (x + .06, .32), (x + .045, .38), (x - .045, .38)], .015)
    acacia(-10.7, .85, 1.25, 1); acacia(-4.4, .85, 1.25, 2)
    # kitchen hatch: blue frame, rolled shutter, two blue windows above
    hy0, hy1 = HY0 + 10.1, HY0 + 12.1
    for (y0, y1, z0, z1) in ((hy0 - .12, hy0, .0, 2.5), (hy1, hy1 + .12, .0, 2.5), (hy0 - .12, hy1 + .12, 2.35, 2.5)): b.box(pt('#2B5C96'), (HX0 + .1, y0, FL + z0), (HX0 + .18, y1, FL + z1))
    n = 10
    for i in range(n):
        t0, t1 = math.pi * 2 * i / n, math.pi * 2 * (i + 1) / n
        b.quad(pt('#2B5C96'), (HX0 + .26 + math.cos(t0) * .15, hy0 - .1, FL + 2.52 + math.sin(t0) * .15), (HX0 + .26 + math.cos(t1) * .15, hy0 - .1, FL + 2.52 + math.sin(t1) * .15), (HX0 + .26 + math.cos(t1) * .15, hy1 + .1, FL + 2.52 + math.sin(t1) * .15), (HX0 + .26 + math.cos(t0) * .15, hy1 + .1, FL + 2.52 + math.sin(t0) * .15), face=(math.cos(t0) + math.cos(t1), 0, math.sin(t0) + math.sin(t1)))
    b.box(pt('#BFC3C6'), (HX0 - .3, hy0, FL + .92), (HX0 + .28, hy1, FL + .96))
    for y in (hy0 + .05, hy0 + 1.05): b.box(pt('#2B5C96'), (HX0 + .1, y, FL + 2.75), (HX0 + .15, y + .9, FL + 3.25)); b.box(pt('#1E2A33'), (HX0 + .15, y + .08, FL + 2.82), (HX0 + .155, y + .82, FL + 3.18))
    for i in range(4): plate(HX0 - .02 + (i % 2) * .02, hy0 + .3 + i * .45, FL + .96, R)
    # kitchen seen through the hatch: range, pans, steel table
    b.box(pt('#8C9095'), (13.4, -3.8, FL), (14.1, .6, FL + .85), skip='z'); b.collider_box((13.75, -1.6, FL + .6), (.36, 2.2, .6), name='range')
    for i in range(4): b.cyl(pt('#26272A'), (13.75, -3.3 + i * 1.05), .2, FL + .85, FL + .95, 10, r_top=.25); b.cyl(pt(['#C2502B', '#D9862B', '#7A3B17', '#E9C92E'][i]), (13.75, -3.3 + i * 1.05), .22, FL + .93, FL + .94, 10)
    b.box(pt('#B9BDC1'), (13.35, -4.0, FL + 1.75), (14.3, .8, FL + 2.3)); b.box(pt('#D5D8DA'), (13.32, -4.0, FL + 1.2), (13.34, .8, FL + 1.75))
    tubelight(15.0, -1.6, SOF, 90, 1.2, 'rc_kitchen', 9, 6)
    # tables: three columns, the walkway from the counter room to the lawn stays clear
    TX, TY = (18.75, 21.5, 24.25), (-11.0, -8.6, -6.2, -1.15, 1.35)
    busy = {(0, 1): 4, (2, 0): 3, (1, 3): 2, (2, 4): 4}
    for i, x in enumerate(TX):
        for k, y in enumerate(TY):
            if i == 0 and k in (3, 4): continue         # clear space in front of the hatch and the opening
            table_set(x, y, FL, f't{i}{k}', plates=busy.get((i, k), 0))
    # seats: everything except the tables kept for the player
    MINE = {(1, 2), (2, 2), (1, 4)}
    for i, x in enumerate(TX):
        for k, y in enumerate(TY):
            if i == 0 and k in (3, 4): continue
            if (i, k) in MINE: b.marker('shop', f'rc_table{i}{k}', (x, y, FL + .75), facing(0), seat_x=.62, seat_y=.28, seat_h=.475); continue
            for j, (sx, sy, look) in enumerate(((-.62, -.28, 0), (.62, -.28, 180), (-.62, .28, 0), (.62, .28, 180))):
                if (i, k) == (0, 1): b.npc(f'rc_family{j}', (x + sx, y + sy, FL + .475), look, pose='sit', role=['parent', 'parent', 'student', 'student'][j], when='weekend', line=['Beta, mess ka khana theek hai na?', 'Paneer aur mangwa lo.', 'Mummy, sab dekh rahe hain.', 'Papa bill de rahe hain, butter chicken bolo.'][j])
                elif (i, k) in busy and j < busy[(i, k)]: b.npc(f'rc_diner{i}{k}{j}', (x + sx, y + sy, FL + .475), look, pose='sit', role='student', line=['Treat kiski hai aaj?', 'Placement lagi hai, sab iski taraf se.', 'Cheese garlic naan, ek aur.', 'Bill split karein ya UPI?'][j])
                else: b.seat(f'rc_{i}{k}{j}', (x + sx, y + sy, FL + .475), look)
    # long-rod fans and globe lamps
    def slope(y): return EAVE + (min(y - HY0, HY1 - y)) * RK - .05
    for i, (x, y) in enumerate(((20.1, -7.6), (23.6, -7.6), (20.1, 1.4), (23.6, 1.4))):
        drop = slope(y) - (FL + 3.0)
        b.fan(f'rc{i}', (x, y, slope(y)), 'paint_v:#E9E4D8', 'paint_v:#D8D2C4', radius=.68, drop=drop, speed=8 + i * .4)
    for i, (x, y) in enumerate(((18.4, -9.6), (22, -9.6), (25.2, -9.6), (22.0, -4.0), (18.4, 3.6), (22, 3.6), (25.2, 3.6))):
        z = FL + 2.95
        b.tube(pt('#D8D2C4'), (x, y, z), (x, y, slope(y)), .01, 5)
        for q, (r0, r1) in enumerate(((.03, .11), (.11, .13), (.13, .11), (.11, .03))): b.cyl('emit_tube', (x, y), r1, z - .09 + (3 - q) * .06 - .06, z - .09 + (3 - q) * .06, 9, r_top=r0, cap=False)
        if i != 1: b.light(f'rc{i}', (x, y, z - .3), color='#FFF0D8', power=13, range=10)
    # counter room: curved red counter with a blue light line, three red fridges, the board above
    for i, x in enumerate((11.35, 12.15, 12.95)):
        with b.at((x, 2.28, FL), facing(90)): fridge(RED, w=.76, title='COCA-COLA', seed=70 + i)
    arc = [(13.35 + 0, 3.1), (13.5, 3.75), (13.95, 4.25), (14.6, 4.5), (15.4, 4.55), (16.1, 4.45)]
    for i in range(len(arc) - 1):
        p, q = arc[i], arc[i + 1]; d = Vector((q[0] - p[0], q[1] - p[1])); nrm = Vector((-d.y, d.x)).normalized()
        ip, iq = (p[0] - nrm.x * .5, p[1] - nrm.y * .5), (q[0] - nrm.x * .5, q[1] - nrm.y * .5)
        b.quad(pt(RED), (*p, FL), (*q, FL), (*q, FL + 1.02), (*p, FL + 1.02), face=(nrm.x, nrm.y, 0)); b.quad(pt('#D9CDB6'), (*ip, FL), (*iq, FL), (*iq, FL + 1.02), (*ip, FL + 1.02), face=(-nrm.x, -nrm.y, 0)); b.quad(pt('#C9161F'), (*p, FL + 1.02), (*q, FL + 1.02), (*iq, FL + 1.02), (*ip, FL + 1.02), face=(0, 0, 1))
        o = .015
        for z in (.14, .9): b.quad('emit_blue', (p[0] + nrm.x * o, p[1] + nrm.y * o, FL + z), (q[0] + nrm.x * o, q[1] + nrm.y * o, FL + z), (q[0] + nrm.x * o, q[1] + nrm.y * o, FL + z + .022), (p[0] + nrm.x * o, p[1] + nrm.y * o, FL + z + .022), face=(nrm.x, nrm.y, 0))
        m = ((p[0] + q[0]) / 2 - nrm.x * .25, (p[1] + q[1]) / 2 - nrm.y * .25); b.collider_box((*m, FL + .6), (d.length / 2 + .08, .25, .6), rot_z=math.degrees(math.atan2(d.y, d.x)), name='rccounter')
    b.text(pt('#FFFFFF'), 'ORDERED A', (15.0, 4.55, FL + .68), 90, .13, .72); b.text(pt('#FFFFFF'), 'COCA-COLA', (15.0, 4.55, FL + .47), 90, .13, .72); b.text(pt('#FFFFFF'), 'YET?', (15.0, 4.55, FL + .26), 90, .13, .72)
    b.box(pt('#D9C39A'), (14.3, 4.05, FL + 1.02), (14.65, 4.3, FL + 1.1)); b.box(pt('#26272A'), (15.3, 4.1, FL + 1.02), (15.7, 4.35, FL + 1.06)); b.box(pt('#26272A'), (15.3, 4.12, FL + 1.06), (15.7, 4.14, FL + 1.34))
    b.box(pt(RED_D), (15.0, 1.62, FL + .9), (16.5, 1.66, FL + 2.2)); b.text(pt('#FFFFFF'), 'RED CHILLY', (15.75, 1.665, FL + 1.75), 90, .16, 1.35); b.text(pt('#FFFFFF'), 'RESTAURANT', (15.75, 1.665, FL + 1.45), 90, .13, 1.35)
    n = 16; b.poly(pt('#26272A'), [(14.45 + math.cos(2 * math.pi * i / n) * .17, 1.63, FL + 2.45 + math.sin(2 * math.pi * i / n) * .17) for i in range(n)], face=(0, 1, 0)); b.poly(pt('#F2F0EA'), [(14.45 + math.cos(2 * math.pi * i / n) * .14, 1.635, FL + 2.45 + math.sin(2 * math.pi * i / n) * .14) for i in range(n)], face=(0, 1, 0)); b.box(pt('#111111'), (14.445, 1.638, FL + 2.45), (14.455, 1.64, FL + 2.56)); b.box(pt('#111111'), (14.45, 1.638, FL + 2.445), (14.53, 1.64, FL + 2.455))
    tubelight(12.2, 6.2, SOF, 0, 1.2, 'rc_counter1', 11, 8); tubelight(15.0, 5.6, SOF, 0, 1.2, 'rc_counter2', 11, 8)
    b.collider_cyl((11.0, 7.6, FL + .5), .2, .5, name='plant'); pot(11.0, 7.6, FL, plant=('#3E6B2A', '#4F8433'))
    # wash basins and mirror by the side wall
    b.box(pt('#D9DBD8'), (17.2, HY1 - .6, FL + .72), (18.6, HY1 - .12, FL + .8)); b.box(pt('#E9EEF0'), (17.35, HY1 - .52, FL + .8), (17.8, HY1 - .2, FL + .83)); b.box(pt('#E9EEF0'), (18.0, HY1 - .52, FL + .8), (18.45, HY1 - .2, FL + .83)); b.box(pt('#8A5A3A'), (17.2, HY1 - .14, FL + 1.1), (18.6, HY1 - .12, FL + 1.8)); b.quad('metal_v:#BFD0D5', (17.25, HY1 - .145, FL + 1.15), (18.55, HY1 - .145, FL + 1.15), (18.55, HY1 - .145, FL + 1.75), (17.25, HY1 - .145, FL + 1.75), face=(0, -1, 0)); b.collider_box((17.9, HY1 - .36, FL + .5), (.72, .26, .5), name='basin')
    b.zone('rc_counter', (10.4, 1.6, FL), (HX0, 8.2, SOF), cam=3.2, label='Red Chillies', place='red_chillies'); b.zone('rc', (HX0, HY0, FL), (HX1, HY1, RIDGE), cam=4.4, label='Red Chillies', place='red_chillies', indoor=.7)
    b.npc('rc_cashier', (14.7, 3.45, FL), 90, pose='counter', role='shopkeeper', line='Order yahan, baithiye wahan.'); b.npc('rc_waiter1', (20.1, -3.9, FL), 90, pose='stand', role='waiter', line='Table no. 6 ka dragon chicken!'); b.npc('rc_waiter2', (18.2, 2.9, FL), -90, pose='walk', role='waiter', line='Do minute, garam aa raha hai.'); b.npc('rc_cook', (14.6, -1.4, FL), 180, pose='stand', role='cook', line='Naan lagao!')
    b.marker('sound', 'rc_kitchen', (15.5, -1.2, FL + 1.2), 0, kind='kitchen', radius=11); b.marker('sound', 'rc_chatter', (21.5, -5, FL + 1), 0, kind='chatter', radius=12); b.marker('sound', 'rc_fans', (21.8, -3, FL + 3), 0, kind='fan', radius=9)
    b.marker('info', 'rc_menu', (13.0, 2.9, FL + 1.4), facing(90), title='RED CHILLY RESTAURANT', text='Cheese garlic naan 90|Manchow soup 110|Butter chicken 260|Chicken Afghani 280|Dragon chicken 240|Shawarma 100|Paneer tikka 210|Veg fried rice 150', kind='menu')
b.sign('rc_menu1', (11.35, 1.76, FL + 2.42), 90, 'FOOD|ITEMS', .8, .74, fg='#FFFFFF', bg='#C2242C', lit=.7)
b.sign('rc_menu2', (12.25, 1.76, FL + 2.42), 90, 'BUTTER CHICKEN  260|CHICKEN AFGHANI  280|DRAGON CHICKEN  240|MANCHOW SOUP  110|CHEESE GARLIC NAAN  90|SHAWARMA  100', 1.0, .74, fg='#FBE9D8', bg='#7A1B1B', lit=.7)
b.sign('rc_menu3', (13.2, 1.76, FL + 2.42), 90, 'PANEER TIKKA  210|VEG FRIED RICE  150|DAL MAKHANI  180|VEG MANCHURIAN  170|TANDOORI ROTI  20|JEERA RICE  130', .9, .74, fg='#0F2A10', bg='#7FCB3A', lit=.7)
b.sign('rc_menu4', (13.88, 1.76, FL + 2.42), 90, 'BEVERAGES|COLD DRINK  40|LIME SODA  50|LASSI  60', .46, .74, fg='#FFFFFF', bg='#C2242C', lit=.7)

# =============================================================================================
# exterior small stuff: stains, pipes, tanks, dish, bank of meters
with b.shared('DET_all'):
    for i, (cx, cz, w, h, look, plane) in enumerate((
            (0, 2.0, 1.6, 1.6, 90, (-12.0, -7.28)), (0, .6, 2.4, 1.0, -90, (-11.8, 6.08)), (0, 3.95, 2.2, .7, -90, (-13.0, 6.08)), (0, 3.9, 2.0, .7, 90, (-19.4, -7.28)), (0, 3.9, 1.8, .7, 180, (-11.12, -4.6)),
            (0, 1.0, 3.0, 1.6, 90, (-18.0, 18.71)), (0, 3.6, 3.0, 1.1, 90, (-6.0, 18.71)), (0, 1.2, 2.6, 1.6, 90, (4.0, 18.71)), (0, 3.7, 2.4, 1.0, 180, (-23.61, 13.0)), (0, .8, 2.6, 1.4, 180, (-23.61, 16.0)),
            (0, 3.7, 2.8, 1.0, -90, (-15.0, -18.77)), (0, 1.0, 3.0, 1.6, -90, (-4.0, -18.77)), (0, 3.7, 2.6, 1.0, -90, (8.0, -18.77)), (0, 3.8, 2.0, .8, 180, (-23.91, -13.0)))):
        stain(cx, cz, w, h, look, plane, PEACH, seed=i + 1, drip=cz > 3)
    stain(0, 1.6, .9, 1.0, 180, (10.17, -7.6), PEACH_IN, '#A98F78', 31); stain(0, 1.4, .7, 1.2, 90, (-21.17 + .0, -10.28), PEACH_IN, '#A98F78', 32)
    ceil_stain(-9.3, 6.4, SOF, 2.4, 1.8, 3); ceil_stain(-15.0, -8.9, SOF, 2.0, 1.5, 4); ceil_stain(3.2, 7.0, SOF, 2.6, 1.2, 5); ceil_stain(8.9, -3.5, SOF, 1.4, 2.6, 6)
    for (x, y, ny) in ((-20.5, 18.8, 1), (-3, 18.8, 1), (9.8, 18.8, 1), (-20, -18.86, -1), (-9, -18.86, -1), (3, -18.86, -1), (14, -18.86, -1)): pipe([(x, y, TOP - .5), (x, y, -.6)], r=.045)
    for (x, y, look) in ((-6.5, 18.71, 90), (-14.5, 18.71, 90), (-11.5, -18.77, -90), (6.5, -18.77, -90), (-23.61, 10.2, 180)): ac_unit(x, y, 2.1 if look != 180 else 2.0, look)
    for (x, y) in ((-13.5, 15.4), (-12.0, 15.4), (3.5, 15.6), (12.8, -15.6), (14.4, -15.6)):
        b.cyl(pt('#232326'), (x, y), .6, SOF + .45, SOF + 1.35, 14); b.cyl(pt('#232326'), (x, y), .6, SOF + 1.35, SOF + 1.55, 14, r_top=.25); b.cyl(pt('#3A3A3E'), (x, y), .62, SOF + .85, SOF + .9, 14, cap=False); b.box(P('#B9AE9F'), (x - .5, y - .5, SOF + .2), (x + .5, y + .5, SOF + .45), skip='z')
    # satellite dish on the shop-side roof
    dx, dy, dz = -14.2, -9.0, SOF + 1.3
    b.tube(pt('#8C9095'), (dx, dy, SOF + .2), (dx, dy, dz), .035, 6)
    n = 16; dirv = Vector((-.5, .35, .6)).normalized(); u = dirv.cross(Vector((0, 0, 1))).normalized(); v = dirv.cross(u); c0 = Vector((dx, dy, dz))
    for i in range(n):
        t0, t1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        for (q0, q1) in ((0, .3), (.3, .55)):
            P4 = [c0 + dirv * (q * q * .6) + (u * math.cos(t) + v * math.sin(t)) * q for t, q in ((t0, q0), (t0, q1), (t1, q1), (t1, q0))]
            if q0 == 0: P4 = P4[:3]
            b.poly(pt('#E4E2DA'), P4, face=dirv); b.poly(pt('#C9C7BF'), [p_ - dirv * .01 for p_ in P4], face=-dirv)
    b.tube(pt('#8C9095'), c0, c0 + dirv * .5, .012, 5)
    # meter boxes and wires in the verandah, tube lights along it
    pipe([(-21.1, -7.72, 3.33), (-7.8, -7.72, 3.33)], '#EDEAE2', .012); pipe([(-6.6, 5.98, 3.33), (10.1, 5.98, 3.33)], '#EDEAE2', .012)
for i, (x, y, rot) in enumerate(((-19, -8.9, 0), (-12.2, -8.9, 0), (-9.3, -3.5, 90), (-9.3, 3.5, 90), (-3.5, 7.0, 0), (4.5, 7.0, 0), (8.9, -1.5, 90), (-4.0, -8.9, 0), (4.0, -8.9, 0))):
    tubelight(x, y, SOF, rot, 1.2, f'ver{i}', 9, 9)
# sheltered verandahs: rain stops, the camera comes a little closer, no label
for i, (lo, hi) in enumerate((((-21.1, -10.3), (-7.4, -7.4)), ((-11, -7.4), (-6.8, 8.2)), ((-6.8, 5.8), (10.2, 8.2)), ((-6.8, -10.3), (10.2, -7.5)), ((7.5, -7.5), (10.2, 5.8)))):
    b.zone(f'ver{i}', (*lo, F1 - .1), (*hi, SOF), cam=4.2, indoor=.35)

b.spawn('court', (-20, -3, F0 + .05), look=0)
b.finish()
bpy.context.view_layer.update()
OUTP = os.path.join(HERE, '..', 'public', 'models', 'shopping_complex.glb')
b.export(OUTP)


def compact(path):
    """Rewrite the GLB with 8-bit normals and colours (KHR_mesh_quantization): a third of the size."""
    import struct
    import numpy as np
    raw = open(path, 'rb').read()
    jl = struct.unpack_from('<I', raw, 12)[0]
    g = json.loads(raw[20:20 + jl]); binc = raw[28 + jl:]
    CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    kind = {}
    for m in g['meshes']:
        for p in m['primitives']:
            for k, a in p['attributes'].items(): kind[a] = k
    out, views = bytearray(), []
    for i, a in enumerate(g['accessors']):
        bv = g['bufferViews'][a['bufferView']]; n = NC[a['type']]; dt = CT[a['componentType']]
        arr = np.frombuffer(binc, dt, a['count'] * n, bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
        k = kind.get(i); view = {'buffer': 0, 'byteOffset': len(out)}
        if k == 'NORMAL':
            q = np.zeros((len(arr), 4), np.int8); q[:, :3] = np.round(arr * 127); arr = q
            a.update(componentType=5120, normalized=True); view.update(byteStride=4)
        elif k and k.startswith('COLOR'):
            f = arr.astype(np.float32) / (1.0 if dt == np.float32 else np.iinfo(dt).max)
            q = np.full((len(f), 4), 255, np.uint8); q[:, :3] = np.clip(np.round(f[:, :3] * 255), 0, 255); arr = q
            a.update(componentType=5121, normalized=True, type='VEC4'); view.update(byteStride=4)
        for z in ('min', 'max'):
            if k != 'POSITION': a.pop(z, None)
        view['target'] = 34962 if k else 34963
        data = arr.tobytes(); view['byteLength'] = len(data); out += data + b'\0' * (-len(data) % 4)
        a['bufferView'] = len(views); a.pop('byteOffset', None); views.append(view)
    g['bufferViews'] = views; g['buffers'] = [{'byteLength': len(out)}]
    for key in ('extensionsUsed', 'extensionsRequired'): g[key] = sorted(set(g.get(key, [])) | {'KHR_mesh_quantization'})
    js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out))); f.write(struct.pack('<II', len(js), 0x4E4F534A) + js); f.write(struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    print(f'[compact] {len(raw) / 1e6:.2f} -> {os.path.getsize(path) / 1e6:.2f} MB')


compact(OUTP)
# per-group statistics (budget check)
stats = {}
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    g = o.name.split('__')[0]
    k = 'INT' if g.startswith('INT') else g.split('_')[0]
    p = o.parent
    while p:
        if p.name.startswith('INT'): k = p.name; break
        p = p.parent
    if g.startswith('INT'): k = g
    o.data.calc_loop_triangles(); s = stats.setdefault(k, [0, 0]); s[0] += 1; s[1] += len(o.data.loop_triangles)
print('[stats]', {k: tuple(v) for k, v in sorted(stats.items())})
print('[stats] interior', [sum(v[i] for k, v in stats.items() if k.startswith('INT')) for i in (0, 1)], 'exterior', [sum(v[i] for k, v in stats.items() if not k.startswith('INT')) for i in (0, 1)], 'signs', sum(1 for e in b.empties if e[0].startswith('MK_sign')))
if '--preview' in sys.argv:
    preview(os.path.join(HERE, '..', 'tmp', 'shopping_preview.png'), cam=(-60, -38, 42), look=(0, 0, 0))


# Last step: EXT_meshopt_compression (the encoder ships with node_modules/meshoptimizer; the engine's loader has the decoder).
MESHOPT = r'''
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [path, root] = process.argv.slice(2);
const { MeshoptEncoder: E } = await import(pathToFileURL(root + '/node_modules/meshoptimizer/meshopt_encoder.js').href);
await E.ready;
const raw = fs.readFileSync(path), jl = raw.readUInt32LE(12);
const g = JSON.parse(raw.subarray(20, 20 + jl).toString()), bin = raw.subarray(28 + jl);
const bytes = (a, st) => { const v = g.bufferViews[a.bufferView]; return new Uint8Array(bin.subarray(v.byteOffset, v.byteOffset + a.count * st)); };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, SZ = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const out = [], views = []; let at = 0, plain = 0;
const push = (data, count, stride, mode, target) => {
  out.push(data); const pad = (4 - (data.length % 4)) % 4; if (pad) out.push(new Uint8Array(pad));
  views.push({ buffer: 1, byteOffset: plain, byteLength: count * stride, ...(target === 34962 ? { byteStride: stride } : {}), target,
    extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: at, byteLength: data.length, byteStride: stride, count, mode } } });
  at += data.length + pad; plain += count * stride + ((4 - ((count * stride) % 4)) % 4); return views.length - 1;
};
// the exporter shares accessors between equal meshes: give every primitive its own
const own = (i) => g.accessors.push({ ...g.accessors[i] }) - 1, first = g.accessors.length;
for (const m of g.meshes) for (const p of m.primitives) { p.indices = own(p.indices); for (const k in p.attributes) p.attributes[k] = own(p.attributes[k]); }
g.accessors.splice(0, first); for (const m of g.meshes) for (const p of m.primitives) { p.indices -= first; for (const k in p.attributes) p.attributes[k] -= first; }
for (const m of g.meshes) for (const p of m.primitives) {
  const ia = g.accessors[p.indices], ib = bytes(ia, SZ[ia.componentType]);
  const idx = ia.componentType === 5125 ? new Uint32Array(ib.buffer, 0, ia.count) : Uint32Array.from(new Uint16Array(ib.buffer, 0, ia.count));
  const atts = Object.values(p.attributes).map((i) => { const a = g.accessors[i], st = g.bufferViews[a.bufferView].byteStride ?? N[a.type] * SZ[a.componentType]; return { a, st, b: bytes(a, st) }; });
  // weld identical vertices, then order them for the vertex cache
  const seen = new Map(), map = new Uint32Array(atts[0].a.count), src = [];
  for (let i = 0; i < map.length; i++) { let k = ''; for (const t of atts) k += Buffer.from(t.b.buffer, i * t.st, t.st).toString('latin1'); let j = seen.get(k); if (j === undefined) { j = src.length; seen.set(k, j); src.push(i); } map[i] = j; }
  for (let i = 0; i < idx.length; i++) idx[i] = map[idx[i]];
  const [re, n] = E.reorderMesh(idx, true, true);
  for (const t of atts) {
    const d = new Uint8Array(n * t.st); for (let j = 0; j < src.length; j++) if (re[j] !== 0xffffffff) d.set(t.b.subarray(src[j] * t.st, (src[j] + 1) * t.st), re[j] * t.st);
    t.a.count = n; t.a.bufferView = push(E.encodeGltfBuffer(d, n, t.st, 'ATTRIBUTES'), n, t.st, 'ATTRIBUTES', 34962);
  }
  const small = n < 65536, ix = small ? Uint16Array.from(idx) : idx, st = small ? 2 : 4;
  ia.componentType = small ? 5123 : 5125; ia.bufferView = push(E.encodeGltfBuffer(new Uint8Array(ix.buffer), ix.length, st, 'TRIANGLES'), ix.length, st, 'TRIANGLES', 34963);
}
g.bufferViews = views; g.buffers = [{ byteLength: at }, { byteLength: plain, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ['extensionsUsed', 'extensionsRequired']) g[k] = [...new Set([...(g[k] ?? []), 'EXT_meshopt_compression'])];
let js = Buffer.from(JSON.stringify(g)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
const h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + js.length + at, 8); h.writeUInt32LE(js.length, 12); h.writeUInt32LE(0x4e4f534a, 16); h2.writeUInt32LE(at, 0); h2.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(path, Buffer.concat([h, js, h2, ...out])); console.log(`[meshopt] ${(raw.length / 1e6).toFixed(2)} -> ${((28 + js.length + at) / 1e6).toFixed(2)} MB`);
'''
import subprocess, tempfile  # noqa: E402
with tempfile.TemporaryDirectory() as td:
    mjs = os.path.join(td, 'pack.mjs')
    open(mjs, 'w').write(MESHOPT)
    r_ = subprocess.run(['node', mjs, os.path.abspath(OUTP), os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))], capture_output=True, text=True)
    print(r_.stdout.strip() or r_.stderr)
