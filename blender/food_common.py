"""Shared kit for the food joints (food_gaza, food_ins, food_fk, food_subspot, dominos).

Two ideas keep every joint under 18 draw calls:
  * FB is a bgr.Builder whose materials can carry VERTEX COLOURS: a material written as
    'plaster_v|#EFE2C4' goes into the single 'plaster_v' mesh with that colour painted on its vertices.
    So one draw call covers every painted wall, one every bit of painted metal, one every plastic thing.
  * boards (MK_board_*) are drawn by src/plugins/food into ONE texture atlas and one or two meshes per joint.

Markers understood by the food plugin:
  MK_board_<n>   kind = text | menu | hoard | hex | parlour | poster | notice, w, h, lit (glows while open) ...
  MK_order_<joint>  counter where "Order karo" appears        MK_dish_<joint>  where the plate lands
Nodes: SHUT_<n> = rolling shutter, origin at its TOP edge; the plugin scales it down when the joint closes.

Ground: Site(x, z, angle) reads the game's height grid, so plinths and paths follow the real slope.
"""
import bpy, math, os, sys, json, struct
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

ROOT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

RED = '#C8202A'; DEEP_RED = '#A3161F'; CREAM = '#EFE2C4'; WHITE = '#F3F0E8'; BLACK = '#1E1E20'
YELLOW = '#E9B928'; MUSTARD = '#D99A16'; BROWN = '#4A2C20'; STEEL = '#A9AFB4'; TIN = '#8B857B'
ORANGE = '#E8701E'; BIN_BLUE = '#2A3FA8'; BIN_GREEN = '#2F6E3E'; TERRACOTTA = '#B4614A'; CONCRETE = '#B9B4A8'
PLINTH_RED = '#A32420'; BLUE = '#1E4FA3'; PURPLE = '#3B2A86'; TEAL = '#1F9A8C'; GREY_BLUE = '#5F7885'


def PL(c): return 'plaster_v|' + c      # painted masonry
def ME(c): return 'metal_v|' + c        # painted steel
def PN(c): return 'plain_v|' + c        # plastic, cloth, food, paper
def CO(c): return 'corrugated_v|' + c   # sheet metal
def PV(c): return 'paver_v|' + c        # small floor tiles
def RT(c): return 'rooftile_v|' + c     # roof tiles
def ST(c): return 'stone_v|' + c        # stone slabs


class Site:
    """The real ground around a placement, in the model's local frame (z relative to the model origin)."""
    _grid = None

    def __init__(self, x, z, angle, base=None):
        self.x, self.z, self.angle = x, z, angle
        if Site._grid is None:
            meta = json.load(open(os.path.join(ROOT_DIR, 'public/data/campus.json')))['terrain']
            raw = open(os.path.join(ROOT_DIR, 'public/data', meta['file']), 'rb').read()
            Site._grid = (meta, struct.unpack(f'<{len(raw) // 2}H', raw))
        self.base = base if base is not None else self.world(x, z)

    def world(self, x, z):
        m, h = Site._grid
        fx, fz = (x - m['x0']) / m['cell'], (z - m['z0']) / m['cell']
        ix, iz = int(fx), int(fz)
        ax, az = fx - ix, fz - iz
        g = lambda i, j: m['min'] + h[(iz + j) * m['nx'] + ix + i] * m['scale']
        if ax + az <= 1:
            return g(0, 0) + ax * (g(1, 0) - g(0, 0)) + az * (g(0, 1) - g(0, 0))
        return g(1, 1) + (1 - ax) * (g(0, 1) - g(1, 1)) + (1 - az) * (g(1, 0) - g(1, 1))

    def at(self, lx, ly):
        a = math.radians(self.angle)
        e = lx * math.cos(a) - ly * math.sin(a)
        n = lx * math.sin(a) + ly * math.cos(a)
        return self.world(self.x + e, self.z - n) - self.base

    def span(self, x0, y0, x1, y1, n=8):
        v = [self.at(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * j / n) for i in range(n + 1) for j in range(n + 1)]
        return min(v), max(v)

    def write(self, hero_id, **extra):
        spec = {'id': hero_id, 'glb': f'models/{hero_id}.glb', 'x': self.x, 'z': self.z, 'angle': self.angle, **extra}
        with open(os.path.join(ROOT_DIR, 'src/heroes', f'{hero_id}.hero.json'), 'w') as f:
            json.dump(spec, f, indent=2)
            f.write('\n')


class FB(Builder):
    """Builder with vertex-coloured materials ('name|#hex')."""

    def __init__(self, name):
        super().__init__(name)
        self.paint = {}      # (object, material) -> [(first vertex index, linear rgba)]
        for n, rough in (('plaster_v', 0.9), ('metal_v', 0.5), ('corrugated_v', 0.7), ('paver_v', 0.85),
                         ('rooftile_v', 0.85), ('stone_v', 0.8)):
            self.vmat(n, rough)
        self.vmat('plain_v', 0.62, two_sided=True)
        self.mat('glass_pane', 'glass', alpha=0.24, two_sided=True)

    def vmat(self, name, rough, two_sided=False):
        self.mat(name, '#FFFFFF', rough=rough, two_sided=two_sided)
        nt = self.mats[name].node_tree
        node = nt.nodes.new('ShaderNodeVertexColor')
        node.layer_name = 'Col'
        nt.links.new(node.outputs['Color'], nt.nodes.get('Principled BSDF').inputs['Base Color'])

    # the many little glows of a kitchen share three materials (= three draw calls)
    ALIAS = {'night_bulb': 'night_led', 'night_flame': 'emit_case', 'emit_cool': 'emit_case', 'emit_warm': 'emit_case', 'emit_hot': 'night_led'}

    def _bucket(self, m):
        m = self.ALIAS.get(m, m)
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
        # keep the vertex count of every bucket: verts are never shared, so painting by index is exact
        super().finish()
        for o in self.objs:
            base = 'ROOT' if o is self.root else o.name
            for mname in o.buckets:
                marks = self.paint.get((id(o), mname))
                ob = bpy.data.objects.get(f'{base}__{mname}')
                if not marks or ob is None:
                    continue
                me = ob.data
                n = len(me.vertices)
                if n != len(o.buckets[mname][0]):
                    raise RuntimeError(f'{base}__{mname}: vertices were merged, colours would shift')
                flat = []
                for k, (start, rgba) in enumerate(marks):
                    end = marks[k + 1][0] if k + 1 < len(marks) else n
                    flat.extend(rgba * (end - start))
                att = me.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
                att.data.foreach_set('color', flat)
                me.color_attributes.active_color = att

    # ---- text cut from solid material (FOODKING, the pizza place's roof letters)
    def text3d(self, m, text, loc, look, size, depth=0.06, spacing=1.0):
        cu = bpy.data.curves.new('t', 'FONT')
        cu.body, cu.size, cu.extrude, cu.resolution_u = text, size, depth / 2, 2
        cu.align_x, cu.align_y, cu.space_character = 'CENTER', 'BOTTOM_BASELINE', spacing
        cu.offset = 0.012 * size     # a touch bolder
        ob = bpy.data.objects.new('t', cu)
        bpy.context.scene.collection.objects.link(ob)
        dg = bpy.context.evaluated_depsgraph_get()
        me = ob.evaluated_get(dg).to_mesh()
        with self.at(loc, facing(look)):
            for p in me.polygons:
                self.poly(m, [(me.vertices[i].co.x, -me.vertices[i].co.z, me.vertices[i].co.y) for i in p.vertices])
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)

    def board(self, name, loc, look, kind, w, h, **extras):
        self.marker('board', name, loc, facing(look), kind=kind, w=float(w), h=float(h), **extras)

    def order(self, joint, loc, dish, look):
        self.marker('order', joint, loc, facing(look), joint=joint)
        self.marker('dish', joint, dish, facing(look), joint=joint)


# --------------------------------------------------------------------------------------------- surfaces

def corr_sheet(b, col, x0, x1, a, c, pitch=0.18, amp=0.035, under=None, m=PL):
    """Real corrugated sheet: ridges run from a=(y, z) to c=(y, z), waves march along X. Both faces."""
    n = max(4, int(round((x1 - x0) / pitch)) * 4)
    ny, nz = -(c[1] - a[1]), (c[0] - a[0])
    L = math.hypot(ny, nz); ny, nz = ny / L, nz / L
    if nz < 0: ny, nz = -ny, -nz
    off = [amp, 0, -amp, 0]
    P = []
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        o = off[i % 4]
        P.append(((x, a[0] + ny * o, a[1] + nz * o), (x, c[0] + ny * o, c[1] + nz * o)))
    for i in range(n):
        (p, q), (r, s) = P[i], P[i + 1]
        b.quad(m(col), p, r, s, q, face=(0, ny, nz))
        d = 0.012
        lo = lambda v: (v[0], v[1] - ny * d, v[2] - nz * d)
        b.quad(m(under or col), lo(p), lo(r), lo(s), lo(q), face=(0, -ny, -nz))


def scallops(b, col, p0, p1, z, w=0.16, drop=0.12, band=0.06, m=PN):
    """White scalloped trim hanging from height z between two plan points."""
    (ax, ay), (bx, by) = p0, p1
    L = math.hypot(bx - ax, by - ay)
    n = max(1, round(L / w))
    ux, uy = (bx - ax) / L, (by - ay) / L
    at = lambda s, h: (ax + ux * s, ay + uy * s, z - h)
    b.quad(m(col), at(0, 0), at(L, 0), at(L, band), at(0, band))
    for i in range(n):
        s0, s1 = L * i / n, L * (i + 1) / n
        c, r = (s0 + s1) / 2, (s1 - s0) / 2
        b.poly(m(col), [at(c - r * math.cos(t * math.pi / 5), band + (drop - band) * math.sin(t * math.pi / 5)) for t in range(6)])


def bunting(b, p0, p1, sag=0.25, cols=(RED, WHITE), step=0.28, size=0.17):
    A, B = Vector(p0), Vector(p1)
    n = max(2, round((B - A).length / step))
    pts = [A.lerp(B, i / n) - Vector((0, 0, sag * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)]
    for i in range(n):
        p, q = pts[i], pts[i + 1]
        b.tube(PN(WHITE), p, q, 0.004, 3)
        mid = (p + q) / 2 - Vector((0, 0, size))
        b.tri(PN(cols[i % len(cols)]), p.lerp(q, 0.08), p.lerp(q, 0.92), mid)


def led(b, pts, r=0.022, m='night_led'):
    for p, q in zip(pts, pts[1:]):
        b.tube(m, p, q, r, 4)


def plinth(b, site, x0, y0, x1, y1, top, col=TERRACOTTA, edge=PLINTH_RED, m=PV, side=PL, name='plinth', lip=0.12):
    """Raised floor whose skirt goes well below the lowest ground around it, with a painted edge band."""
    lo = min(site.span(x0 - 0.3, y0 - 0.3, x1 + 0.3, y1 + 0.3)[0], top - 0.1) - 0.45
    b.box(side(edge), (x0, y0, lo), (x1, y1, top), collide=True, skip='zZ', name=name)
    b.quad(side(edge), (x0, y0, top), (x1, y0, top), (x1, y1, top), (x0, y1, top))
    b.quad(m(col), (x0 + lip, y0 + lip, top + 0.006), (x1 - lip, y0 + lip, top + 0.006), (x1 - lip, y1 - lip, top + 0.006), (x0 + lip, y1 - lip, top + 0.006))


def steps_to(b, site, x, y, width, direction, top, col=CONCRETE, m=PL, run=0.34, name='steps'):
    """Steps that climb towards `direction` and END at (x, y, top); as many as the real ground needs."""
    d = math.radians(direction)
    n = 1
    for _ in range(6):
        fx, fy = x - math.cos(d) * run * n, y - math.sin(d) * run * n
        rise = top - site.at(fx - math.cos(d) * 0.3, fy - math.sin(d) * 0.3)
        need = max(1, math.ceil(rise / 0.17))
        if need <= n:
            break
        n = need
    rise = max(0.08, rise)
    b.stairs(m(col), (x - math.cos(d) * run * n, y - math.sin(d) * run * n, top - rise), direction, width, rise, n, run=run, name=name)
    # skirt under the lowest step, so nothing floats on a cross slope
    with b.at((x, y, 0), direction):
        b.box(m(col), (-run * n, -width / 2, top - rise - 0.4), (0, width / 2, top - rise), skip='Z')
    return x - math.cos(d) * run * n, y - math.sin(d) * run * n


# --------------------------------------------------------------------------------------------- furniture

def drum_stool(b, x, y, z, col=RED, r=0.2, h=0.45, seat=None, look=0, n=14):
    b.cyl(PN(col), (x, y), r, z, z + h, n, collide=True, name='stool')
    b.cyl(PN(WHITE), (x, y), r + 0.004, z + h * 0.42, z + h * 0.6, n, cap=False)
    if seat: b.seat(seat, (x, y, z + h), look=look)


def cube_stool(b, x, y, z, col=RED, s=0.38, h=0.44, rot=0, seat=None, look=0):
    b.obox(PN(col), (x, y, z + h / 2), (s, s, h), rot, collide=True, name='stool')
    b.obox(PN(WHITE), (x, y, z + h * 0.52), (s + 0.008, s + 0.008, 0.08), rot)
    if seat: b.seat(seat, (x, y, z + h), look=look)


def round_table(b, x, y, z, col=RED, top='#B5151C', r=0.45, h=0.74, n=20):
    b.cyl(PN(col), (x, y), 0.24, z, z + 0.08, 12)
    b.cyl(PN(col), (x, y), 0.11, z + 0.08, z + h - 0.05, 10, cap=False)
    b.cyl(PN(top), (x, y), r, z + h - 0.05, z + h, n)
    b.cyl(PN(WHITE), (x, y), r * 0.58, z + h, z + h + 0.003, n)
    b.cyl(PN(top), (x, y), r * 0.5, z + h + 0.002, z + h + 0.005, n)
    b.collider_cyl((x, y, z + h / 2), r * 0.92, h / 2, name='table')


def umbrella(b, x, y, z, r=1.25, h=2.25, cols=(RED, WHITE), pole=WHITE, base=True):
    b.cyl(ME(pole), (x, y), 0.022, z, z + h + 0.02, 8, cap=False)
    if base: b.cyl(PL(CONCRETE), (x, y), 0.2, z, z + 0.08, 10)
    top = (x, y, z + h)
    ring = [(x + r * math.cos(k * math.pi / 4 + 0.2), y + r * math.sin(k * math.pi / 4 + 0.2), z + h - 0.42) for k in range(8)]
    for k in range(8):
        p, q = ring[k], ring[(k + 1) % 8]
        c = PN(cols[k % len(cols)])
        mid = lambda t, v: tuple(top[i] + (v[i] - top[i]) * t + (0.05 if i == 2 else 0) for i in range(3))
        b.tri(c, mid(0.5, p), mid(0.5, q), top)
        b.quad(c, p, q, mid(0.5, q), mid(0.5, p))
        b.quad(PN(cols[(k + 1) % len(cols)]), p, q, (q[0], q[1], q[2] - 0.17), (p[0], p[1], p[2] - 0.17))
        b.tube(ME(STEEL), (x, y, z + h - 0.35), p, 0.006, 3)
    b.collider_cyl((x, y, z + h / 2), 0.05, h / 2, name='pole')


def block_bench(b, x, y, z, L, rot=0, w=0.42, h=0.46, col=YELLOW, seats=None, look=0):
    """Yellow masonry block with a polished black top (Food King)."""
    with b.at((x, y, z), rot):
        b.box(PL(col), (-L / 2, -w / 2, 0), (L / 2, w / 2, h - 0.04), collide=False, skip='zZ')
        b.box(ME('#232427'), (-L / 2 - 0.02, -w / 2 - 0.02, h - 0.04), (L / 2 + 0.02, w / 2 + 0.02, h))
        b.collider_box((0, 0, h / 2), (L / 2, w / 2, h / 2), name='bench')
        if seats:
            n = max(1, int(L / 0.65))
            for i in range(n):
                b.seat(f'{seats}_{i + 1}', ((i + 0.5) / n * L - L / 2, 0, h), look=look - rot)


def steel_table_set(b, x, y, z, rot=0, L=1.5, seats=None):
    """Black steel table with two loose benches."""
    K = ME('#202124')
    with b.at((x, y, z), rot):
        b.box(K, (-L / 2, -0.36, 0.71), (L / 2, 0.36, 0.75))
        b.collider_box((0, 0, 0.375), (L / 2, 0.34, 0.375), name='table')
        for sx in (-L / 2 + 0.1, L / 2 - 0.1):
            for sy in (-0.28, 0.28):
                b.box(K, (sx - 0.02, sy - 0.02, 0), (sx + 0.02, sy + 0.02, 0.71), skip='zZ')
        for k, sy in enumerate((-0.74, 0.74)):
            b.box(K, (-L / 2, sy - 0.15, 0.42), (L / 2, sy + 0.15, 0.455))
            for sx in (-L / 2 + 0.12, L / 2 - 0.12):
                b.box(K, (sx - 0.02, sy - 0.12, 0), (sx + 0.02, sy + 0.12, 0.42), skip='zZ')
            b.collider_box((0, sy, 0.23), (L / 2, 0.15, 0.23), name='bench')
            if seats:
                for i, sx in enumerate((-0.36, 0.36)):
                    b.seat(f'{seats}_{k}{i}', (sx, sy, 0.455), look=90 if sy < 0 else -90)


def standing_table(b, x, y, z, r=0.36, h=1.05, top=STEEL):
    b.cyl(ME('#2A2B2E'), (x, y), 0.24, z, z + 0.03, 14)
    b.cyl(ME('#2A2B2E'), (x, y), 0.03, z + 0.03, z + h - 0.03, 8, cap=False)
    b.cyl(ME(top), (x, y), r, z + h - 0.03, z + h, 18)
    b.collider_cyl((x, y, z + h / 2), r * 0.85, h / 2, name='table')


def plastic_chair(b, x, y, z, look, col=BLUE, seat=None):
    """Moulded armchair facing `look`."""
    c = PN(col)
    with b.at((x, y, z), look):
        b.box(c, (-0.21, -0.22, 0.40), (0.22, 0.22, 0.44))
        for sx in (-0.18, 0.18):
            for sy in (-0.19, 0.19):
                b.box(c, (sx - 0.02, sy - 0.02, 0), (sx + 0.02, sy + 0.02, 0.40), skip='zZ')
        for k in range(4):
            b.box(c, (-0.26, -0.2 + k * 0.11, 0.44), (-0.225, -0.13 + k * 0.11, 0.80))
        b.box(c, (-0.265, -0.22, 0.78), (-0.22, 0.22, 0.86))
        for sy in (-0.235, 0.235):
            b.box(c, (-0.24, sy - 0.02, 0.62), (0.16, sy + 0.02, 0.65))
            b.box(c, (0.12, sy - 0.02, 0.44), (0.16, sy + 0.02, 0.62), skip='zZ')
    b.collider_box((x, y, z + 0.22), (0.2, 0.2, 0.22), name='chair')
    if seat: b.seat(seat, (x, y, z + 0.44), look=look)


def wheelie_bin(b, x, y, z, rot=0, col=BIN_BLUE):
    with b.at((x, y, z), rot):
        c = PN(col)
        lo, hi = 0.23, 0.29
        q = lambda s, h: [(-s, -s, h), (s, -s, h), (s, s, h), (-s, s, h)]
        A, B = q(lo, 0.06), q(hi, 0.92)
        for i in range(4):
            j = (i + 1) % 4
            b.quad(c, A[i], A[j], B[j], B[i])
        prev = None
        for t in range(6):
            a = math.pi * t / 5
            p = (-hi * math.cos(a), 0.92 + 0.26 * math.sin(a))
            if prev: b.quad(c, (prev[0], -hi, prev[1]), (p[0], -hi, p[1]), (p[0], hi, p[1]), (prev[0], hi, prev[1]))
            prev = p
        b.box(PN('#101114'), (-0.16, -hi - 0.004, 0.95), (0.16, -hi + 0.01, 1.1))
        b.box(PN('#101114'), (-0.25, 0.2, 0), (0.25, 0.27, 0.12))
        b.collider_box((0, 0, 0.55), (0.28, 0.28, 0.55), name='bin')


def bucket(b, x, y, z, col=ORANGE, r=0.15, h=0.3):
    b.cyl(PN(col), (x, y), r * 0.78, z, z + h, 14, cap=False, r_top=r)
    b.cyl(PN('#4C3A30'), (x, y), r * 0.9, z + h * 0.72, z + h * 0.74, 14)
    b.cyl(PN(col), (x, y), r + 0.012, z + h - 0.025, z + h, 14, cap=False)


# --------------------------------------------------------------------------------------------- kitchen

BOTTLES = ['#C8202A', '#E8701E', '#2E7D3A', '#1E4FA3', '#E9B928', '#5B2A1C', '#DCE8EE']


def fridge(b, x, y, z, rot=0, w=0.72, d=0.65, h=1.95, col=RED, bright='emit_cool'):
    """Glass-door drinks fridge, always lit inside. Opens towards local -Y."""
    with b.at((x, y, z), rot):
        c = ME(col)
        b.box(c, (-w / 2, d / 2 - 0.05, 0), (w / 2, d / 2, h))
        for sx in (-w / 2, w / 2 - 0.04):
            b.box(c, (sx, -d / 2, 0), (sx + 0.04, d / 2, h))
        b.box(c, (-w / 2, -d / 2, 0), (w / 2, d / 2, 0.28))
        b.box(c, (-w / 2, -d / 2, h - 0.26), (w / 2, d / 2, h))
        b.quad(bright, (-w / 2 + 0.05, d / 2 - 0.06, 0.3), (w / 2 - 0.05, d / 2 - 0.06, 0.3), (w / 2 - 0.05, d / 2 - 0.06, h - 0.28), (-w / 2 + 0.05, d / 2 - 0.06, h - 0.28), face=(0, -1, 0))
        b.quad('glass_pane', (-w / 2 + 0.04, -d / 2 + 0.01, 0.28), (w / 2 - 0.04, -d / 2 + 0.01, 0.28), (w / 2 - 0.04, -d / 2 + 0.01, h - 0.26), (-w / 2 + 0.04, -d / 2 + 0.01, h - 0.26))
        rows = 4
        for r in range(rows):
            zz = 0.3 + r * (h - 0.6) / rows
            b.box(ME(STEEL), (-w / 2 + 0.05, -d / 2 + 0.08, zz), (w / 2 - 0.05, d / 2 - 0.08, zz + 0.012))
            k = int((w - 0.16) / 0.085)
            for i in range(k):
                px = -w / 2 + 0.11 + i * 0.085
                cc = BOTTLES[(i // 2 + r * 2) % len(BOTTLES)]
                b.cyl(PN(cc), (px, -d / 2 + 0.14), 0.03, zz + 0.012, zz + 0.17, 6, cap=False)
                b.cyl(PN(cc), (px, -d / 2 + 0.14), 0.03, zz + 0.17, zz + 0.25, 6, r_top=0.012)
        b.box(ME('#D7DADC'), (w / 2 - 0.1, -d / 2 - 0.03, 0.8), (w / 2 - 0.075, -d / 2, 1.2))
        b.collider_box((0, 0, h / 2), (w / 2, d / 2, h / 2), name='fridge')


def chest_freezer(b, x, y, z, rot=0, w=1.3, d=0.62, h=0.86, body='#F1F1EE', panel=BLUE, scoops=None):
    """Ice-cream freezer; with `scoops` (list of colours) it is a glass-top scoop counter."""
    with b.at((x, y, z), rot):
        b.box(PN(body), (-w / 2, -d / 2, 0.08), (w / 2, d / 2, h))
        b.box(PN('#26272A'), (-w / 2 + 0.05, -d / 2 + 0.04, 0), (w / 2 - 0.05, d / 2 - 0.04, 0.08))
        b.box(PN(panel), (-w / 2 + 0.04, -d / 2 - 0.006, 0.14), (w / 2 - 0.04, -d / 2, h - 0.08))
        # abstract ice-cream blobs on the panel: no brand art
        for i, cc in enumerate(('#F2C6CF', '#F3E3B3', '#7A4A33')):
            cx = -w / 2 + w * (i + 1) / 4
            ring = [(cx + min(0.2, w * 0.12) * math.cos(t * math.pi / 7), -d / 2 - 0.009, 0.2 + min(0.24, w * 0.15) * math.sin(t * math.pi / 7)) for t in range(8)]
            b.poly(PN(cc), ring, face=(0, -1, 0))
        if scoops:
            b.box('glass_pane', (-w / 2 + 0.02, -d / 2 + 0.02, h), (w / 2 - 0.02, d / 2 - 0.12, h + 0.34), skip='zY')
            b.box(ME(STEEL), (-w / 2, d / 2 - 0.12, h + 0.32), (w / 2, d / 2 - 0.02, h + 0.36))
            n = len(scoops)
            for i, cc in enumerate(scoops):
                cx = -w / 2 + w * (i + 0.5) / n
                b.box(PN('#E3E6E8'), (cx - w / n / 2 + 0.02, -d / 2 + 0.08, h), (cx + w / n / 2 - 0.02, d / 2 - 0.16, h + 0.03))
                b.cyl(PN(cc), (cx, -0.05), w / n * 0.4, h + 0.03, h + 0.1, 9, r_top=w / n * 0.22)
        else:
            b.box('glass_pane', (-w / 2 + 0.05, -d / 2 + 0.05, h), (w / 2 - 0.05, d / 2 - 0.05, h + 0.03), skip='z')
        b.collider_box((0, 0, h / 2 + (0.17 if scoops else 0)), (w / 2, d / 2, h / 2 + (0.17 if scoops else 0)), name='freezer')


def glass_case(b, x, y, z, rot=0, w=1.2, d=0.55, h=0.62, base=0.0, goods='pastry', trim=STEEL, light='emit_warm'):
    """Glass pastry / puff case standing on a counter (base = extra cabinet height below)."""
    with b.at((x, y, z), rot):
        if base:
            b.box(ME('#D8D2C8'), (-w / 2, -d / 2, 0), (w / 2, d / 2, base))
        z0 = base
        for sx in (-w / 2, w / 2 - 0.025):
            for sy in (-d / 2, d / 2 - 0.025):
                b.box(ME(trim), (sx, sy, z0), (sx + 0.025, sy + 0.025, z0 + h), skip='zZ')
        b.box(ME(trim), (-w / 2, -d / 2, z0 + h - 0.03), (w / 2, d / 2, z0 + h))
        b.box(light, (-w / 2 + 0.04, d / 2 - 0.08, z0 + h - 0.05), (w / 2 - 0.04, d / 2 - 0.05, z0 + h - 0.031))
        b.quad('glass_pane', (-w / 2, -d / 2, z0), (w / 2, -d / 2, z0), (w / 2, -d / 2, z0 + h), (-w / 2, -d / 2, z0 + h))
        for sx in (-w / 2, w / 2):
            b.quad('glass_pane', (sx, -d / 2, z0), (sx, d / 2, z0), (sx, d / 2, z0 + h), (sx, -d / 2, z0 + h))
        for r in range(2):
            zz = z0 + 0.03 + r * h * 0.45
            b.box(ME('#DADDE0'), (-w / 2 + 0.03, -d / 2 + 0.05, zz), (w / 2 - 0.03, d / 2 - 0.05, zz + 0.012))
            n = int((w - 0.1) / 0.15)
            for i in range(n):
                px = -w / 2 + 0.12 + i * 0.15
                for py in (-d / 4, d / 8):
                    if goods == 'pastry':
                        cc = ('#D79A4E', '#5B2F20', '#F2D9DF', '#C98B45')[(i // 2 + r) % 4]
                        b.obox(PN(cc), (px, py, zz + 0.045), (0.105, 0.09, 0.06), 12 * (i % 3))
                        if cc != '#D79A4E': b.obox(PN('#F6F0E4'), (px, py, zz + 0.082), (0.1, 0.085, 0.014), 12 * (i % 3))
                    elif goods == 'pav':
                        b.cyl(PN('#C98A46'), (px, py), 0.058, zz + 0.012, zz + 0.07, 8, r_top=0.035)
                    else:
                        b.obox(PN('#D9A85C'), (px, py, zz + 0.04), (0.12, 0.06, 0.05), 90)
                        b.obox(PN('#5E9A3C'), (px, py, zz + 0.045), (0.126, 0.066, 0.012), 90)
        b.collider_box((0, 0, (z0 + h) / 2), (w / 2, d / 2, (z0 + h) / 2), name='case')


def stove(b, x, y, z, rot=0, tawa=0.36, with_pan=True):
    """Two-burner gas stove with the big iron tawa and a steel kettle."""
    with b.at((x, y, z), rot):
        b.box(ME(STEEL), (-0.5, -0.26, 0), (0.5, 0.26, 0.1))
        for sx in (-0.38, -0.14, 0.14, 0.38):
            b.box(PN(BLACK), (sx - 0.02, -0.285, 0.035), (sx + 0.02, -0.26, 0.075))
        b.cyl(ME('#25262A'), (-0.17, 0.02), tawa, 0.13, 0.155, 22)
        b.cyl(ME('#3A3B40'), (-0.17, 0.02), tawa, 0.155, 0.185, 22, cap=False, r_top=tawa + 0.02)
        b.cyl('night_flame', (-0.17, 0.02), 0.13, 0.1, 0.13, 10, cap=False)
        # what is on it right now: an omelette, two pavs pressed in butter
        b.cyl(PN('#EFC24F'), (-0.26, 0.06), 0.13, 0.156, 0.166, 12)
        b.cyl(PN('#7FA050'), (-0.24, 0.03), 0.03, 0.166, 0.17, 6)
        for k in range(2):
            b.obox(PN('#D19A55'), (-0.02, -0.08 + k * 0.17, 0.185), (0.11, 0.11, 0.05), 8 * k)
        b.box(ME(STEEL), (0.03, 0.12, 0.165), (0.38, 0.15, 0.175))
        if with_pan:
            b.cyl(ME('#C9CDD0'), (0.33, 0), 0.13, 0.12, 0.3, 14)
            b.cyl(ME('#C9CDD0'), (0.33, 0), 0.13, 0.3, 0.34, 14, r_top=0.03)
            b.tube(ME('#C9CDD0'), (0.22, -0.05, 0.2), (0.12, -0.1, 0.3), 0.014, 5)


def gas_cylinder(b, x, y, z, col='#B3222B'):
    b.cyl(ME(col), (x, y), 0.16, z + 0.03, z + 0.5, 12)
    b.cyl(ME(col), (x, y), 0.16, z + 0.5, z + 0.58, 12, r_top=0.07)
    b.cyl(ME(col), (x, y), 0.1, z + 0.6, z + 0.68, 10, cap=False)
    b.cyl(ME(col), (x, y), 0.13, z, z + 0.05, 10, cap=False)


def plate_stack(b, x, y, z, n=6, r=0.13):
    for i in range(n):
        b.cyl(ME('#D5D9DC'), (x, y), r * 0.8, z + i * 0.014, z + i * 0.014 + 0.012, 14, r_top=r)


def jars(b, x, y, z, n=4, cols=('#D79A4E', '#8A4B2A', '#E9C46A', '#B23A2E'), rot=0):
    with b.at((x, y, z), rot):
        for i in range(n):
            b.cyl(PN(cols[i % len(cols)]), (i * 0.17, 0), 0.065, 0, 0.16, 9)
            b.cyl(PN('#F2EFE6'), (i * 0.17, 0), 0.06, 0.16, 0.18, 9)
            b.cyl(PN(RED), (i * 0.17, 0), 0.068, 0.18, 0.21, 9)


def shelf(b, x0, x1, y, z, goods=True, depth=0.24, seed=0):
    b.box(ME('#6B6F73'), (x0, y - depth, z), (x1, y, z + 0.025))
    if not goods: return
    x, i = x0 + 0.08, seed
    pal = ['#E9B928', '#C8202A', '#2F7D4F', '#1E4FA3', '#E8701E', '#F2EFE6', '#8B3FA0']
    while x < x1 - 0.12:
        w = 0.09 + 0.05 * ((i * 7) % 3)
        h = 0.14 + 0.05 * ((i * 5) % 4)
        b.box(PN(pal[i % len(pal)]), (x, y - depth + 0.04, z + 0.025), (x + w, y - 0.05, z + 0.025 + h), skip='zY')
        x += w + 0.02; i += 1


def chip_strings(b, x, y, z, n=4, rows=6, step=0.17):
    """Strings of chip packets hanging from z downwards."""
    pal = ['#2F9E8F', '#E9A21B', '#8C2F1E', '#D9391E', '#2E7D3A', '#E9C21B']
    for i in range(n):
        for r in range(rows):
            px, pz = x + i * step, z - 0.1 - r * 0.2
            c = pal[(i + r // 3) % len(pal)]
            b.box(PN(c), (px - 0.065, y - 0.025, pz - 0.17), (px + 0.065, y + 0.025, pz - 0.01))
            b.box(PN('#F6E9C8'), (px - 0.04, y - 0.029, pz - 0.12), (px + 0.04, y - 0.025, pz - 0.06))
        b.tube(PN(WHITE), (x + i * step, y, z), (x + i * step, y, z - rows * 0.2), 0.004, 3)


def tube_light(b, x, y, z, L=1.1, rot=0, m='night_tube'):
    with b.at((x, y, z), rot):
        b.box(ME('#E8E8E4'), (-L / 2, -0.035, 0), (L / 2, 0.035, 0.03))
        b.box(m, (-L / 2 + 0.03, -0.018, -0.032), (L / 2 - 0.03, 0.018, 0.0))


def bulb(b, x, y, z, drop=0.3):
    b.tube(PN(BLACK), (x, y, z), (x, y, z - drop), 0.006, 4)
    b.cyl('night_bulb', (x, y), 0.03, z - drop - 0.11, z - drop - 0.05, 8, r_top=0.045)
    b.cyl('night_bulb', (x, y), 0.045, z - drop - 0.05, z - drop, 8, r_top=0.02)


def shawarma(b, x, y, z, rot=0):
    """Vertical grill: steel back, red-hot element, the cone on its spit."""
    with b.at((x, y, z), rot):
        b.box(ME(STEEL), (-0.3, 0.12, 0), (0.3, 0.2, 0.95))
        b.box(ME(STEEL), (-0.3, -0.25, 0), (0.3, 0.2, 0.06))
        b.box(ME(STEEL), (-0.3, -0.2, 0.9), (0.3, 0.2, 0.95))
        b.box('emit_hot', (-0.2, 0.1, 0.18), (0.2, 0.119, 0.8))
        with b.obj('ANIM_spin_shawarma', (0, -0.07, 0.06), 0.0, speed=0.9):
            b.cyl(PN('#8E4B24'), (0, 0), 0.07, 0.08, 0.3, 10, r_top=0.12)
            b.cyl(PN('#A85F2E'), (0, 0), 0.12, 0.3, 0.68, 10, r_top=0.17)
            b.cyl(PN('#7C3E1E'), (0, 0), 0.17, 0.68, 0.72, 10, r_top=0.12)
            b.cyl(PN('#D8432F'), (0, 0), 0.05, 0.72, 0.8, 8)
            for k in range(5):
                a = k * 1.256
                b.obox(PN('#C98B52'), (0.125 * math.cos(a), 0.125 * math.sin(a), 0.45), (0.05, 0.05, 0.2), math.degrees(a))


def sink(b, x, y, z, rot=0):
    with b.at((x, y, z), rot):
        c = ME('#B7BCC0')
        b.box(c, (-0.42, -0.26, 0.55), (0.42, 0.26, 0.85), skip='Z')
        b.quad(ME('#7E8488'), (-0.38, -0.22, 0.72), (0.38, -0.22, 0.72), (0.38, 0.22, 0.72), (-0.38, 0.22, 0.72), face=(0, 0, 1))
        for (p, q) in (((-0.42, -0.26), (0.42, -0.22)), ((-0.42, 0.22), (0.42, 0.26)), ((-0.42, -0.26), (-0.38, 0.26)), ((0.38, -0.26), (0.42, 0.26))):
            b.box(c, (p[0], p[1], 0.82), (q[0], q[1], 0.86))
        b.box(c, (-0.42, 0.26, 0.85), (0.42, 0.29, 1.15))
        for sx in (-0.38, 0.38):
            for sy in (-0.22, 0.22):
                b.tube(c, (sx, sy, 0), (sx, sy, 0.55), 0.018, 5)
        for sx in (-0.18, 0.18):
            b.tube(ME('#D5D9DC'), (sx, 0.27, 1.02), (sx, 0.08, 1.02), 0.014, 5)
            b.tube(ME('#D5D9DC'), (sx, 0.08, 1.02), (sx, 0.08, 0.94), 0.014, 5)
        b.collider_box((0, 0, 0.55), (0.42, 0.27, 0.55), name='sink')


def pot_plant(b, x, y, z, col='#B4402F', green='#4F7A35', s=1.0):
    b.cyl(PN(col), (x, y), 0.11 * s, z, z + 0.24 * s, 10, r_top=0.15 * s)
    for k in range(7):
        a = k * 0.9
        r = 0.2 * s
        p = (x, y, z + 0.2 * s)
        t = (x + r * math.cos(a), y + r * math.sin(a), z + (0.5 + 0.12 * (k % 3)) * s)
        w = 0.05 * s
        b.quad(PN(green), p, (x + r * .5 * math.cos(a) - w * math.sin(a), y + r * .5 * math.sin(a) + w * math.cos(a), z + 0.4 * s), t,
               (x + r * .5 * math.cos(a) + w * math.sin(a), y + r * .5 * math.sin(a) - w * math.cos(a), z + 0.4 * s))


def shutter(b, name, panels, col=GREY_BLUE):
    """Rolling shutters that come down together. panels: [(x0, y0, x1, y1, z_bottom)], all with the same top."""
    top = panels[0][5]
    with b.obj(f'SHUT_{name}', (0, 0, top)):
        for (x0, y0, x1, y1, zb, zt) in panels:
            assert abs(zt - top) < 1e-6, 'shutters of one node share their top edge'
            L = math.hypot(x1 - x0, y1 - y0)
            ang = math.degrees(math.atan2(y1 - y0, x1 - x0))
            h = top - zb
            with b.at((x0, y0, 0), ang):
                n = max(3, int(h / 0.11))
                for i in range(n):
                    a, c = -h * i / n, -h * (i + 1) / n
                    m = (a + c) / 2
                    for s in (1, -1):
                        d = 0.012 * s
                        b.quad(ME(col), (0, 0.004 * s, a), (L, 0.004 * s, a), (L, d, m), (0, d, m), face=(0, s, 0))
                        b.quad(ME(col), (0, d, m), (L, d, m), (L, 0.004 * s, c), (0, 0.004 * s, c), face=(0, s, 0))


def shutter_box(b, x0, x1, y, z, col=GREY_BLUE, d=0.28, h=0.3):
    b.box(ME(col), (x0, y - d / 2, z), (x1, y + d / 2, z + h))


def scooter(b, x, y, z, rot=0, body='#EDEDEA', box=None):
    """Parked step-through scooter, front towards local +X; `box` = colour of a delivery box."""
    with b.at((x, y, z), rot):
        K = PN('#17181A')
        for wx in (-0.6, 0.62):
            with b.at((wx, 0, 0), 0):
                ring = lambda r, yy: [(r * math.cos(t * math.pi / 6), yy, 0.22 + r * math.sin(t * math.pi / 6)) for t in range(12)]
                A, B = ring(0.22, -0.05), ring(0.22, 0.05)
                for i in range(12):
                    j = (i + 1) % 12
                    b.quad(K, A[i], A[j], B[j], B[i])
                b.poly(ME('#9AA0A6'), [(p[0] * .6, p[1], (p[2] - .22) * .6 + .22) for p in A], face=(0, -1, 0))
                b.poly(K, A, face=(0, -1, 0)); b.poly(K, B, face=(0, 1, 0))
                b.poly(ME('#9AA0A6'), [(p[0] * .6, p[1] + .004, (p[2] - .22) * .6 + .22) for p in B], face=(0, 1, 0))
        c = PN(body)
        b.box(c, (-0.72, -0.15, 0.34), (-0.12, 0.15, 0.66))                      # rear body
        b.box(c, (-0.14, -0.14, 0.24), (0.34, 0.14, 0.30))                       # floorboard
        for (p, q) in ((((0.3, 0.26)), (0.46, 0.92)),):                           # leg shield
            b.poly(c, [(p[0], -0.19, p[1]), (p[0], 0.19, p[1]), (q[0], 0.17, q[1]), (q[0], -0.17, q[1])])
            b.poly(c, [(p[0] + .07, -0.19, p[1]), (p[0] + .07, 0.19, p[1]), (q[0] + .07, 0.17, q[1]), (q[0] + .07, -0.17, q[1])])
        b.box(c, (0.42, -0.13, 0.86), (0.6, 0.13, 1.02))
        b.box(PN('#F7F3DF'), (0.6, -0.07, 0.89), (0.612, 0.07, 0.98))
        b.box(c, (0.48, -0.07, 0.42), (0.86, 0.07, 0.47))                        # front mudguard
        b.tube(ME('#55585C'), (0.6, 0, 0.3), (0.47, 0, 0.95), 0.025, 6)
        b.tube(K, (0.44, -0.32, 1.03), (0.44, 0.32, 1.03), 0.018, 6)
        for sy in (-0.27, 0.27):
            b.tube(K, (0.44, sy, 1.03), (0.48, sy * 1.15, 1.18), 0.006, 4)
            b.box(K, (0.475, sy * 1.15 - 0.05, 1.17), (0.485, sy * 1.15 + 0.05, 1.24))
        b.box(K, (-0.62, -0.14, 0.66), (0.02, 0.14, 0.75))                       # seat
        b.box(PN('#C81E1E'), (-0.735, -0.08, 0.5), (-0.72, 0.08, 0.58))
        b.tube(ME('#55585C'), (-0.1, 0.12, 0.26), (-0.16, 0.3, 0.0), 0.012, 4)
        if box:
            b.box(PN(box), (-0.92, -0.24, 0.78), (-0.44, 0.24, 1.26))
            b.box(PN(WHITE), (-0.925, -0.17, 0.95), (-0.92, 0.17, 1.12))
        b.collider_box((0, 0, 0.5), (0.8, 0.2, 0.5), name='scooter')


def common_glow(b, led_col='#FFC83A', inner=None, inner_emit=0.45):
    """Night materials. Their glow follows darkness (core) and the shop's hours (food plugin)."""
    b.mat('night_led', led_col, emit=3.0)
    b.mat('night_tube', '#F4F6FF', emit=2.6)
    b.mat('emit_case', '#F2F1E4', emit=0.95)
    if inner:
        b.mat('night_inner', inner, emit=inner_emit, two_sided=True)


def output(b, hero_id):
    b.finish()
    b.export(os.path.join(ROOT_DIR, 'public/models', f'{hero_id}.glb'))


def paving(b, site, x0, y0, x1, y1, col, m=PV, step=1.5, lift=0.045, hole=None):
    """Thin paving that follows the real ground; `hole(x, y)` leaves cells out."""
    nx, ny = max(1, round((x1 - x0) / step)), max(1, round((y1 - y0) / step))
    X = [x0 + (x1 - x0) * i / nx for i in range(nx + 1)]
    Y = [y0 + (y1 - y0) * j / ny for j in range(ny + 1)]
    p = lambda i, j: (X[i], Y[j], site.at(X[i], Y[j]) + lift)
    inside = lambda i, j: 0 <= i < nx and 0 <= j < ny and not (hole and hole((X[i] + X[i + 1]) / 2, (Y[j] + Y[j + 1]) / 2))
    for i in range(nx):
        for j in range(ny):
            if not inside(i, j): continue
            a, c, d, e = p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)
            b.quad(m(col), a, c, d, e, face=(0, 0, 1))
            for (u, v, n) in ((a, c, (i, j - 1)), (c, d, (i + 1, j)), (d, e, (i, j + 1)), (e, a, (i - 1, j))):
                if not inside(*n):          # short skirt round the outside
                    lo = lambda q: (q[0], q[1], q[2] - 0.25)
                    b.quad(m(col), lo(u), lo(v), v, u, face=(X[min(max(n[0], 0), nx - 1)] - X[i] or (0 if n[0] == i else n[0] - i), n[1] - j, 0))


def flagstones(b, site, x0, y0, x1, y1, cols=('#A79F92', '#B8B0A2', '#98907F', '#C2BAAC'), size=1.5, lift=0.04, hole=None, seed=3):
    """Large irregular stone slabs with dark joints, laid on the real ground."""
    nx, ny = max(1, round((x1 - x0) / size)), max(1, round((y1 - y0) / size))
    j = lambda i, k, q: 0.26 * size * (((i * 73 + k * 151 + q * 31 + seed * 17) % 97) / 97 - 0.5)
    def p(i, k):
        ex = 0 if i in (0, nx) else j(i, k, 0)
        ey = 0 if k in (0, ny) else j(i, k, 1)
        return x0 + (x1 - x0) * i / nx + ex, y0 + (y1 - y0) * k / ny + ey
    for i in range(nx):
        for k in range(ny):
            q = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)]
            cx, cy = sum(v[0] for v in q) / 4, sum(v[1] for v in q) / 4
            if hole and hole(cx, cy): continue
            top = [(cx + (x - cx) * 0.975, cy + (y - cy) * 0.975, site.at(x, y) + lift) for x, y in q]
            b.poly(ST(cols[(i * 5 + k * 3 + (i * k) % 3) % len(cols)]), top, face=(0, 0, 1))
            b.poly(ST('#6F675B'), [(x, y, site.at(x, y) + lift - 0.012) for x, y in q], face=(0, 0, 1))


def truss(b, a, c, z0, z1, n=8, col='#1F2023', r=0.018):
    """Light steel truss between plan points a and c: chords at z0 / z1 and a zigzag."""
    P = lambda t, z: (a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, z)
    h = z1 if callable(z1) else (lambda t: z1)
    l = z0 if callable(z0) else (lambda t: z0)
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        b.tube(ME(col), P(t0, l(t0)), P(t1, l(t1)), r, 4)
        b.tube(ME(col), P(t0, h(t0)), P(t1, h(t1)), r, 4)
        b.tube(ME(col), P(t0, l(t0) if i % 2 else h(t0)), P(t1, h(t1) if i % 2 else l(t1)), r * 0.7, 4)
