"""hostel_common: a lean exterior kit for the hostels that have no interior in the game
(AH-7/8/9, the C side and the red-brick D side). Used by blender/ah_78.py, ah_9.py, ch_a.py, ch_b.py,
ch_7.py, dh_a.py, dh_5.py and dh_6.py.

Why not blender/ah_hostel.py: that script builds AH-2 with real wall thickness, boxed windows and steel
grills for a player who lives there (44k triangles outside). These blocks are only ever seen from the
road, a courtyard or the air, and several are in view at once, so the kit draws one face per wall,
one quad per pane, and keeps every small part (grills, pipe rails, cross railings, struts) in a DET_
group that the game hides beyond the detail distance.

Two families:
  'a'  the old cream hostels (A side and C side): tiled gable roofs in short stepped runs, flat-topped
       stair towers with black water tanks, open corridors with a parapet and a green pipe rail
  'd'  the newer village (D side, CH-7): exposed red brick ground floor with arches and thin white bands,
       cream upper floors, posts and cross railings on the open corridors, wide red hipped roofs on struts

Frames. Every facade is built in a canonical frame: the wall runs along local +X from 0 to L in the
plane y = 0 and is LOOKED AT from -Y. `frame_out` / `frame_in` give that frame for a side of a
rectangle seen from outside, or for the wing on one side of a courtyard seen from the courtyard.
Sides are 'S' (-y), 'E' (+x), 'N' (+y), 'W' (-x) in the model's own frame.
"""
import sys, os, math, random, json, struct
from contextlib import contextmanager

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from bgr import *

MODELS = os.path.join(HERE, '..', 'public', 'models')
TEXTURED = ('plaster', 'rooftile', 'paver', 'brick', 'wood', 'stone', 'concrete', 'tile', 'checker', 'corrugated',
            'laterite', 'fabric', 'asphalt', 'grass')


class LB(Builder):
    """Builder with vertex colours (as in ah_hostel.py) that writes no UVs for untextured materials."""

    def __init__(self, name):
        super().__init__(name)
        self.vcm = set()
        self.aliases = {}
        self.cc = (1.0, 1.0, 1.0, 1.0)

    def alias(self, name, real, color):
        """A name that draws into the vertex-coloured material `real` in one fixed colour. Lets the parts of
        bgr that take a material name (box, roof, gable ends) share one draw call with everything else."""
        self.aliases[name] = (real, hex_rgb(color) if isinstance(color, str) else color)
        return name

    def vmat(self, name, color='#FFFFFF', **kw):
        self.mat(name, color, **kw)
        self.vcm.add(name)
        return name

    def col(self, c):
        self.cc = hex_rgb(c) if isinstance(c, str) else c
        return self

    def poly(self, m, pts, uv=None, face=None, cols=None):
        if m in self.aliases:
            real, c = self.aliases[m]
            keep, self.cc = self.cc, c
            try:
                return self.poly(real, pts, uv, face)
            finally:
                self.cc = keep
        if m not in self.vcm:
            return super().poly(m, pts, uv, face)
        bucket = self._bucket(m)
        n0 = len(bucket[0])
        super().poly(m, pts, uv, face)
        added = len(bucket[0]) - n0
        if not added:
            return
        store = self.cur.__dict__.setdefault('vc', {}).setdefault(m, [])
        if cols is None:
            store.extend([self.cc] * added)
        else:
            M = self.stack[-1]
            P = [tuple(round(v, 5) for v in (M @ Vector(p))) for p in pts]
            look = {P[i]: cols[i] for i in range(len(P))}
            for v in bucket[0][n0:]:
                c = look.get(tuple(round(x, 5) for x in v), self.cc)
                store.append(hex_rgb(c) if isinstance(c, str) else c)

    def finish(self):
        col = bpy.context.scene.collection
        for o in self.objs:
            if o is self.root:
                continue
            e = bpy.data.objects.new(o.name, None)
            e.empty_display_size = 0.3
            col.objects.link(e)
            o.bobj = e
            for k, v in o.props.items():
                e[k] = v
        for o in self.objs:
            if o is self.root:
                continue
            if o.parent is not self.root:
                o.bobj.parent = o.parent.bobj
            o.bobj.matrix_local = o.matrix
        self.stats = {}
        for o in self.objs:
            for mname, (verts, faces, uvs) in o.buckets.items():
                if not faces:
                    continue
                base = 'ROOT' if o is self.root else o.name
                me = bpy.data.meshes.new(f'{base}__{mname}')
                me.from_pydata(verts, [], faces)
                if mname.split('_')[0] in TEXTURED:
                    uvl = me.uv_layers.new(name='UVMap')
                    uvl.data.foreach_set('uv', [c for uv in uvs for c in uv])
                me.materials.append(self.mats[mname])
                cols = getattr(o, 'vc', {}).get(mname)
                if cols is not None:
                    assert len(me.vertices) == len(cols), (me.name, len(me.vertices), len(cols))
                    attr = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
                    attr.data.foreach_set('color', [c for cc in cols for c in cc])
                    me.color_attributes.active_color = attr
                    me.color_attributes.render_color_index = 0
                me.update()
                ob = bpy.data.objects.new(f'{base}__{mname}', me)
                col.objects.link(ob)
                if o is not self.root:
                    ob.parent = o.bobj
                self.stats[f'{base}__{mname}'] = sum(len(f) - 2 for f in faces)
        for (name, M, parent, props, display) in self.empties:
            e = bpy.data.objects.new(name, None)
            e.empty_display_type = display
            e.empty_display_size = 1.0
            col.objects.link(e)
            if parent is not self.root:
                e.parent = parent.bobj
            e.matrix_local = M
            for k, v in props.items():
                e[k] = v
        bpy.context.view_layer.update()

    def export(self, path, pack=True):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False,
                                  export_extras=True, export_cameras=False, export_lights=False,
                                  export_animations=False, export_texcoords=True, export_normals=True,
                                  export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                                  export_active_vertex_color_when_no_material=True)
        raw = os.path.getsize(path)
        if pack:
            pack_glb(path)
        ext = sum(t for n, t in self.stats.items() if n.startswith('ROOT'))
        det = sum(t for n, t in self.stats.items() if n.startswith('DET_'))
        door = sum(t for n, t in self.stats.items() if n.startswith('DOOR_'))
        nroot = sum(1 for n in self.stats if n.startswith('ROOT'))
        ndet = sum(1 for n in self.stats if n.startswith('DET_'))
        ndoor = sum(1 for n in self.stats if n.startswith('DOOR_'))
        print(f'[kit] {self.name}: {ext + det + door} tris ({ext} shell + {det} detail + {door} doors), '
              f'{nroot} + {ndet} detail + {ndoor} door meshes, {self.ncol} colliders, '
              f'{len(self.empties) - self.ncol} markers -> {os.path.basename(path)} '
              f'{raw / 1e6:.2f} MB raw, {os.path.getsize(path) / 1e6:.2f} MB packed')
        for n, t in sorted(self.stats.items()):
            print(f'        {n:34s} {t}')


# ------------------------------------------------------------------------------------------ GLB packing
def pack_glb(path):
    """Rewrite a GLB with smaller vertex data (KHR_mesh_quantization, read natively by three.js):
    positions as normalised int16 (the mesh node takes the scale and offset), normals as int8,
    colours as uint8. UVs and indices stay as they are. About 40% smaller."""
    data = open(path, 'rb').read()
    magic, ver, total = struct.unpack_from('<III', data, 0)
    jlen, jtype = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + jlen].decode('utf8'))
    boff = 20 + jlen
    blen, btype = struct.unpack_from('<II', data, boff)
    bin_ = data[boff + 8:boff + 8 + blen]
    views, accs = gltf['bufferViews'], gltf['accessors']
    FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
    NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def read(ai):
        a = accs[ai]
        v = views[a['bufferView']]
        n = NC[a['type']]
        f = FMT[a['componentType']]
        size = struct.calcsize(f) * n
        stride = v.get('byteStride', size)
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        out = []
        for i in range(a['count']):
            out.append(struct.unpack_from('<' + f * n, bin_, start + i * stride))
        return out

    mesh_nodes = {}
    for ni, nd in enumerate(gltf['nodes']):
        if 'mesh' in nd:
            mesh_nodes.setdefault(nd['mesh'], []).append(ni)
    new_bin = bytearray()
    new_views = []
    done = {}     # accessor index -> True once rewritten

    def add_view(blob, target=None, stride=None):
        while len(new_bin) % 4:
            new_bin.append(0)
        v = {'buffer': 0, 'byteOffset': len(new_bin), 'byteLength': len(blob)}
        if target:
            v['target'] = target
        if stride:
            v['byteStride'] = stride
        new_bin.extend(blob)
        new_views.append(v)
        return len(new_views) - 1

    def keep(ai, target=None):
        if ai in done:
            return
        a = accs[ai]
        v = views[a['bufferView']]
        n = NC[a['type']]
        size = struct.calcsize(FMT[a['componentType']]) * n
        start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        blob = bin_[start:start + size * a['count']]
        a['bufferView'] = add_view(blob, target or v.get('target'))
        a.pop('byteOffset', None)
        done[ai] = True

    quantised = False
    for mi, mesh in enumerate(gltf['meshes']):
        nodes = mesh_nodes.get(mi, [])
        plain = len(nodes) == 1 and not any(k in gltf['nodes'][nodes[0]] for k in ('matrix', 'translation', 'rotation', 'scale'))
        # one scale and offset for the whole mesh (all its primitives share the node)
        lo, hi = [1e9] * 3, [-1e9] * 3
        for prim in mesh['primitives']:
            a = accs[prim['attributes']['POSITION']]
            for i in range(3):
                lo[i], hi[i] = min(lo[i], a['min'][i]), max(hi[i], a['max'][i])
        centre = [(lo[i] + hi[i]) / 2 for i in range(3)]
        half = [max((hi[i] - lo[i]) / 2, 1e-4) for i in range(3)]
        for prim in mesh['primitives']:
            at = prim['attributes']
            if 'indices' in prim:
                keep(prim['indices'], 34963)
            pi = at['POSITION']
            if plain and pi not in done:
                pts = read(pi)
                q = [tuple(max(-32767, min(32767, round((p[i] - centre[i]) / half[i] * 32767))) for i in range(3)) for p in pts]
                blob = b''.join(struct.pack('<hhhh', *t, 0) for t in q)
                a = accs[pi]
                a['bufferView'] = add_view(blob, 34962, 8)
                a.pop('byteOffset', None)
                a['componentType'], a['normalized'] = 5122, True
                a['min'] = [min(t[i] for t in q) for i in range(3)]
                a['max'] = [max(t[i] for t in q) for i in range(3)]
                done[pi] = True
                quantised = True
            else:
                keep(pi, 34962)
            if 'NORMAL' in at and at['NORMAL'] not in done:
                ni_ = at['NORMAL']
                nrm = read(ni_)
                # the node's scale is not uniform: normals are transformed by its inverse transpose in the
                # shader, so pre-multiply by the scale here to get the true normal back after that
                sc = half if plain else [1, 1, 1]
                out = []
                for v in nrm:
                    w = [v[i] * sc[i] for i in range(3)]
                    l = math.sqrt(sum(c * c for c in w)) or 1.0
                    out.append(tuple(max(-127, min(127, round(c / l * 127))) for c in w))
                blob = b''.join(struct.pack('<bbbb', *t, 0) for t in out)
                a = accs[ni_]
                a['bufferView'] = add_view(blob, 34962, 4)
                a.pop('byteOffset', None)
                a['componentType'], a['normalized'] = 5120, True
                a.pop('min', None); a.pop('max', None)
                done[ni_] = True
                quantised = True
            for key in list(at):
                ai = at[key]
                if ai in done:
                    continue
                if key == 'COLOR_0':
                    cols = read(ai)
                    a = accs[ai]
                    scale = {5126: 255.0, 5123: 255.0 / 65535.0, 5121: 1.0}[a['componentType']]
                    nc = NC[a['type']]
                    blob = b''.join(struct.pack('<BBBB', *[max(0, min(255, round(c[i] * scale))) if i < nc else 255 for i in range(4)]) for c in cols)
                    a['bufferView'] = add_view(blob, 34962, 4)
                    a.pop('byteOffset', None)
                    a['componentType'], a['normalized'], a['type'] = 5121, True, 'VEC4'
                    a.pop('min', None); a.pop('max', None)
                    done[ai] = True
                else:
                    keep(ai, 34962)
        if plain and nodes:
            nd = gltf['nodes'][nodes[0]]
            nd['translation'] = centre
            nd['scale'] = half
    # anything else (none expected) keeps its bytes
    for ai in range(len(accs)):
        if ai not in done and 'bufferView' in accs[ai]:
            keep(ai)
    gltf['bufferViews'] = new_views
    while len(new_bin) % 4:
        new_bin.append(0)
    gltf['buffers'] = [{'byteLength': len(new_bin)}]
    if quantised:
        for key in ('extensionsUsed', 'extensionsRequired'):
            lst = gltf.setdefault(key, [])
            if 'KHR_mesh_quantization' not in lst:
                lst.append('KHR_mesh_quantization')
    js = json.dumps(gltf, separators=(',', ':')).encode('utf8')
    while len(js) % 4:
        js += b' '
    out = struct.pack('<III', magic, 2, 12 + 8 + len(js) + 8 + len(new_bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js \
        + struct.pack('<II', len(new_bin), 0x004E4942) + bytes(new_bin)
    open(path, 'wb').write(out)


# ------------------------------------------------------------------------------------------ frames
def frame_out(rect, side):
    """(origin, angle, length) of the canonical frame for `side` of a rectangle, seen from outside."""
    x0, y0, x1, y1 = rect
    return {'S': ((x0, y0), 0, x1 - x0), 'E': ((x1, y0), 90, y1 - y0),
            'N': ((x1, y1), 180, x1 - x0), 'W': ((x0, y1), 270, y1 - y0)}[side]


def s_out(rect, side, v):
    """Model coordinate (x for S/N, y for E/W) -> distance along the canonical frame of frame_out."""
    x0, y0, x1, y1 = rect
    return {'S': v - x0, 'E': v - y0, 'N': x1 - v, 'W': y1 - v}[side]


def frame_in(court, side, off=0.0, e0=0.0, e1=0.0):
    """Frame for the wing on `side` of a courtyard, seen from the courtyard. The wall plane lies `off`
    metres behind the courtyard edge and runs e0 / e1 metres past the two corners."""
    cx0, cy0, cx1, cy1 = court
    if side == 'S':
        return ((cx1 + e0, cy0 - off), 180, cx1 - cx0 + e0 + e1)
    if side == 'N':
        return ((cx0 - e0, cy1 + off), 0, cx1 - cx0 + e0 + e1)
    if side == 'E':
        return ((cx1 + off, cy1 + e0), 270, cy1 - cy0 + e0 + e1)
    return ((cx0 - off, cy0 - e0), 90, cy1 - cy0 + e0 + e1)


def s_in(court, side, v, off=0.0, e0=0.0, e1=0.0):
    org = frame_in(court, side, off, e0, e1)[0]
    return {'S': org[0] - v, 'N': v - org[0], 'E': org[1] - v, 'W': v - org[1]}[side]


def arc_pts(xa, xb, zs, rise, n=6):
    """Points of a segmental arch from (xa, zs) to (xb, zs) with its crown `rise` above the springing."""
    hw = (xb - xa) / 2
    R = (hw * hw + rise * rise) / (2 * rise)
    zc = zs + rise - R
    a0 = math.asin(hw / R)
    xm = (xa + xb) / 2
    return [(xm + R * math.sin(-a0 + 2 * a0 * i / n), zc + R * math.cos(-a0 + 2 * a0 * i / n)) for i in range(n + 1)]


CURTAINS = ['#7C6646', '#8A5A44', '#5F6E7A', '#8C7F5A', '#6E5A6E', '#9A7350', '#56705E', '#A08462']
CLOTHES = ['#B73A32', '#2F5FA8', '#E8E4D8', '#2E2E36', '#D9A72E', '#3F8C5A', '#8C4A8E', '#D8D8DC', '#C45A28', '#4AA3B8']


class Kit:
    def __init__(self, name, style='a', zb=-3.0, seed=7, f0=None):
        reset()
        self.b = b = LB(name)
        self.name = name
        self.style = style
        self.rnd = random.Random(seed)
        self.ZB = zb
        self.F0 = f0 if f0 is not None else (0.36 if style == 'a' else 0.46)   # ground-floor level above the pad
        self.GZ = self.F0 - 0.26                                              # courtyard level: one step below
        self.PH = 2.7          # clear height of a passage
        self.LIT = 0.36        # share of windows that glow at night
        if style == 'a':
            self.H, self.EAVE, self.TTOP = 3.18, 9.9, 11.0
            self.WALLC, tile = '#F1E0BC', '#C8694A'
            self.CW = 2.45         # open corridor incl. the parapet
            self.PITCH = 3.0
        else:
            self.H, self.EAVE, self.TTOP = 3.3, 10.26, 11.4
            self.WALLC, tile = '#F2E7CF', '#C4573C'
            self.CW = 2.9          # arcade / corridor incl. the 0.4 m arcade wall
            self.PITCH = 3.4
        self.F = [self.F0, self.F0 + self.H, self.F0 + 2 * self.H]
        self.SL = 0.15
        # Few materials, because every material of every hostel is a draw call (two with shadows): walls, paint,
        # panes, lawns and foliage share one vertex-coloured plaster material; roofs one; floors and paving one.
        self.PV = b.vmat('plaster_vc')
        self.VX = self.PV
        self.CREAM = b.alias('cream', self.PV, self.WALLC)
        self.GRASS = b.alias('lawn', self.PV, '#7C9347')
        b.vmat('rooftile_vc', two_sided=True)
        self.TILE = b.alias('tile', 'rooftile_vc', tile)
        self.TILE2 = b.alias('tile_pink', 'rooftile_vc', '#C58E80')
        self.SV = b.vmat('stone_vc', rough=0.5)
        self.NV = b.vmat('night_vc', '#FFD49A', emit=1.05)
        self.MV = b.vmat('metal_vc', rough=0.45, two_sided=True)
        if style == 'd':
            self.BRICK = b.mat('brick_red', '#8F4E3E')
        self.C_WALL = hex_rgb(self.WALLC)
        self.C_NV = hex_rgb('#FFD49A')
        with b.obj('DET_small') as o:
            pass
        self.DET = o
        self.nlight = 0
        self.nzone = 0
        self.nnpc = 0
        self.ndoor = 0
        self.nuid = 0
        self.doors = {}                 # side (or (court number, side)) -> (frame, ground-floor door hinge positions)
        self.site = {'courts': [], 'gates': [], 'walks': {}}   # where the model meets the ground, for tests/hostels_cd_check.mjs

    # ---------------------------------------------------------------- small helpers
    def uid(self, base):
        self.nuid += 1
        return f'{base}{self.nuid}'

    def pt(self, x, y):
        """A point of the current frame in the model's own coordinates (for walk routes)."""
        v = self.b.stack[-1] @ Vector((x, y, 0.0))
        return (round(v.x, 2), round(v.y, 2))

    def walk(self, name, pts):
        """A route the test walks (model coordinates): through gateways, corridors and courtyards."""
        self.site['walks'][name] = [list(q) for q in pts]

    def gate_pts(self, s, depth, nsteps, reach, run=0.32):
        """Route points for a gateway in the canonical outer frame: beyond the foot of the steps, on the porch,
        and `reach` metres inside the wall line (normally just inside the courtyard)."""
        return [self.pt(s, -depth - nsteps * run - 1.2), self.pt(s, -depth + 0.5), self.pt(s, reach)]

    def entrance(self, x, y, name='main'):
        self.b.marker('entrance', name, (x, y, 0.2), place='{place}')

    @contextmanager
    def det(self):
        """Geometry made inside goes to the DET_ group (hidden when far). No markers or colliders here."""
        b = self.b
        prev = b.cur
        b.cur = self.DET
        try:
            yield
        finally:
            b.cur = prev

    @contextmanager
    def fr(self, frame):
        (org, ang, L) = frame
        with self.b.at((org[0], org[1], 0), ang):
            yield L

    def q(self, m, xa, xb, y, za, zb, face=(0, -1, 0)):
        if xb - xa < 1e-4 or zb - za < 1e-4:
            return
        self.b.quad(m, (xa, y, za), (xb, y, za), (xb, y, zb), (xa, y, zb), face=face)

    def hq(self, m, xa, ya, xb, yb, z, up=True):
        self.b.quad(m, (xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z), face=(0, 0, 1 if up else -1))

    def vwall(self, m, x0, x1, y, z0, z1, holes=(), face=(0, -1, 0)):
        """Wall face in the plane y with rectangular holes (xa, xb, za, zb)."""
        cur = x0
        for (a, c, za, zb) in sorted(holes):
            a, c = max(a, x0), min(c, x1)
            if c <= a or zb <= z0 or za >= z1:
                continue
            if a > cur:
                self.q(m, cur, a, y, z0, z1, face)
            if za > z0:
                self.q(m, a, c, y, z0, za, face)
            if zb < z1:
                self.q(m, a, c, y, zb, z1, face)
            cur = max(cur, c)
        if cur < x1:
            self.q(m, cur, x1, y, z0, z1, face)

    def pane(self, xa, xb, za, zb, y=-0.024, lit=None):
        """A window pane: dark by day, or a drawn curtain that glows at night."""
        b = self.b
        if lit is None:
            lit = self.rnd.random() < self.LIT
        if lit:
            c = hex_rgb(self.rnd.choice(CURTAINS))
            b.col(tuple(min(1.0, c[i] / self.C_NV[i]) for i in range(3)) + (1.0,))
            self.q(self.NV, xa, xb, y, za, zb)
        else:
            b.col(self.rnd.choice(['#2B3238', '#30383C', '#262C33']))
            self.q(self.VX, xa, xb, y, za, zb)

    def streak(self, x0, x1, z_top, drop, strength=1.0, y=-0.012):
        k = 0.30 * strength
        dark = hex_rgb('#A9A18B')
        top = tuple(self.C_WALL[i] * (1 - k) + dark[i] * k for i in range(3)) + (1.0,)
        self.b.poly(self.PV, [(x0, y, z_top - drop), (x1, y, z_top - drop), (x1, y, z_top), (x0, y, z_top)], face=(0, -1, 0),
                    cols=[self.C_WALL, self.C_WALL, top, top])

    def light(self, loc, color='#EEF3FF', power=9.0, rng=11.0):
        self.b.light(f'l{self.nlight}', loc, color=color, power=power, range=rng)
        self.nlight += 1

    def zone(self, lo, hi, cam=3.2, indoor=0.5, name=None):
        self.b.zone(name or f'z{self.nzone}', lo, hi, cam=cam, indoor=indoor, place='{place}')
        self.nzone += 1

    def npc(self, loc, look, line, role='student', pose='stand'):
        self.b.npc(f's{self.nnpc}', loc, look=look, role=role, pose=pose, line=line)
        self.nnpc += 1

    def tube(self, xc, y, z, length=1.2):
        """Corridor tube light under a ceiling at height z (glows at night)."""
        b = self.b
        b.col((1, 1, 1, 1))
        self.hq(self.NV, xc - length / 2, y - 0.04, xc + length / 2, y + 0.04, z - 0.05, up=False)
        self.q(self.NV, xc - length / 2, xc + length / 2, y - 0.04, z - 0.05, z)

    # ---------------------------------------------------------------- A family: openings
    def window_a(self, small=False, lit=None):
        """Small window with a concrete sunshade. Local: wall face y = 0 seen from -y, z = 0 the floor."""
        b = self.b
        w, h, sill = (0.9, 1.0, 1.1) if small else (1.15, 1.2, 0.95)
        x0, x1, z0, z1 = -w / 2, w / 2, sill, sill + h
        b.col('#DCCBA4')
        self.q(self.PV, x0 - 0.08, x1 + 0.08, -0.012, z0 - 0.08, z1 + 0.08)
        self.pane(x0, x1, z0, z1, lit=lit)
        with self.det():
            b.box(self.CREAM, (x0 - 0.22, -0.5, z1 + 0.17), (x1 + 0.22, 0, z1 + 0.25), skip='Y')
            self.streak(x0 - 0.2, x1 + 0.2, z0 - 0.08, 0.85, self.rnd.uniform(0.5, 1.0))
            b.col('#E4DCC4')
            for i in range(1, 4):
                z = z0 + h * i / 4
                self.q(self.MV, x0, x1, -0.07, z - 0.012, z + 0.012)
            self.q(self.MV, -0.013, 0.013, -0.075, z0, z1)

    def balcony_a(self, lit=None):
        """Small balcony with a terracotta-fronted parapet, a door and a narrow window behind."""
        b = self.b
        w, d, ph = 1.25, 0.95, 0.62
        b.box(self.CREAM, (-w, -d, -0.14), (w, 0, 0), skip='Y')
        b.col('#B4634A')
        self.q(self.PV, -w, w, -d, 0, ph)
        b.col(self.C_WALL)
        self.q(self.PV, -w, w, -d + 0.02, 0, ph, face=(0, 1, 0))
        for sx in (-1, 1):
            x = sx * w
            b.quad(self.PV, (x, -d, 0), (x, 0, 0), (x, 0, ph), (x, -d, ph), face=(sx, 0, 0))
            b.quad(self.PV, (x - sx * 0.02, -d, 0), (x - sx * 0.02, 0, 0), (x - sx * 0.02, 0, ph), (x - sx * 0.02, -d, ph), face=(-sx, 0, 0))
        b.col('#D9CFB2')
        self.q(self.VX, -0.95, -0.15, -0.015, 0, 2.1)
        self.pane(-0.85, -0.25, 1.1, 1.95, y=-0.03, lit=lit)
        self.pane(0.2, 0.95, 0.95, 2.1, lit=lit)
        with self.det():
            b.box(self.CREAM, (-w - 0.1, -d - 0.1, 2.32), (w + 0.1, 0, 2.4), skip='Y')
            self.streak(-w, w, -0.14, 0.7, self.rnd.uniform(0.5, 1.0))
            b.col('rail_green')
            pts = [(-w + 0.05, -0.05, ph + 0.3), (-w + 0.05, -d + 0.05, ph + 0.3), (w - 0.05, -d + 0.05, ph + 0.3), (w - 0.05, -0.05, ph + 0.3)]
            for i in range(3):
                b.tube(self.MV, pts[i], pts[i + 1], 0.028, 3)
            for p in pts[1:3]:
                b.tube(self.MV, (p[0], p[1], ph), p, 0.022, 3)

    def door_a(self, vent=True):
        """A closed room door on a corridor wall (painted on: one quad and its ventilator)."""
        b = self.b
        b.col('#E2D8BC')
        self.q(self.VX, -0.45, 0.45, -0.012, 0.01, 2.1)
        if vent:
            b.col('#5A584F')
            self.q(self.VX, -0.45, 0.45, -0.012, 2.16, 2.6)

    # ---------------------------------------------------------------- A family: facades
    def wall_a(self, L, x0=0.0, x1=None, z0=None, top=None, kind='win', floors=3, passages=(), balc=(), small=False,
               band=False, pitch=None, skip=()):
        """Plain cream wall with windows. kind 'win' | 'blank'. balc: bay numbers with a balcony upstairs, or 'alt'.
        passages: (centre, width) openings on the ground floor. skip: (bay, floor) pairs left blank."""
        b = self.b
        x1 = L if x1 is None else x1
        if x1 - x0 < 0.3:
            return
        z0 = self.ZB if z0 is None else z0
        top = self.EAVE if top is None else top
        holes = [(s - w / 2, s + w / 2, self.F0, self.F0 + self.PH) for (s, w) in passages]
        self.vwall(self.CREAM, x0, x1, 0.0, z0, top, holes)
        if band:
            b.col('#B4634A')
            self.q(self.PV, x0, x1, -0.03, self.F[2] - 0.38, self.F[2] - 0.1)
        if kind == 'blank':
            return
        pitch = pitch or self.PITCH
        n = max(1, round((x1 - x0) / pitch))
        p = (x1 - x0) / n
        for k in range(n):
            xc = x0 + (k + 0.5) * p
            for i in range(floors):
                if (k, i) in skip:
                    continue
                if i == 0 and any(abs(xc - s) < w / 2 + 0.85 for (s, w) in passages):
                    continue
                with b.at((xc, 0, self.F[i])):
                    if i >= 1 and not small and (balc == 'alt' and k % 2 == 1 or (balc != 'alt' and k in balc)):
                        self.balcony_a()
                    else:
                        self.window_a(small=small)

    def corridor_a(self, L, wall=None, floor=None, edge=None, gaps=(), passages=(), cols=(True, True), doors=True,
                   steps=True, lights=True):
        """Open corridor on three floors in front of a wall of room doors. Canonical frame: the wall of doors
        is y = 0, the corridor floor y = -CW .. 0, the courtyard is beyond y = -CW.
        wall / floor / edge: (from, to) along x of the door wall, the floor slabs and the open edge.
        gaps: (from, to) openings in the ground-floor parapet where one steps down into the courtyard."""
        b, F, CW, SL, EAVE = self.b, self.F, self.CW, self.SL, self.EAVE
        w0, w1 = wall or (0, L)
        f0, f1 = floor or (0, L)
        e0, e1 = edge or (0, L)
        holes = [(s - w / 2, s + w / 2, F[0], F[0] + self.PH) for (s, w) in passages]
        self.vwall(self.CREAM, w0, w1, 0.0, F[0], EAVE, holes)
        hinges = []
        if doors:
            n = max(1, round((w1 - w0) / self.PITCH))
            p = (w1 - w0) / n
            for k in range(n):
                xd = w0 + k * p + 0.75
                for i in range(3):
                    if i == 0 and any(abs(xd - s) < w / 2 + 0.6 for (s, w) in passages):
                        continue
                    if i == 0:
                        hinges.append(xd - 0.45)
                    with b.at((xd, 0, F[i])):
                        self.door_a()
        # floors
        b.col('#666A60')
        self.hq(self.SV, f0, -CW, f1, 0, F[0])
        b.col('#A9A498')
        self.q(self.SV, e0, e1, -CW, self.GZ - 0.5, F[0])
        b.collider_box(((f0 + f1) / 2, -CW / 2, (self.ZB + F[0]) / 2), ((f1 - f0) / 2, CW / 2, (F[0] - self.ZB) / 2), name='corr')
        for i in (1, 2):
            b.col('#666A60')
            self.hq(self.SV, f0, -CW, f1, 0, F[i])
            self.hq(self.CREAM, f0, -CW, f1, 0, F[i] - SL, up=False)
            self.q(self.CREAM, e0, e1, -CW, F[i] - 0.32, F[i])
            self.streak(e0, e1, F[i] - 0.32, 0.45, 0.7, y=-CW - 0.012)
        self.hq(self.CREAM, f0, -CW, f1, 0, EAVE - SL, up=False)
        self.q(self.CREAM, e0, e1, -CW, EAVE - 0.32, EAVE)
        # columns
        nc = max(1, round((e1 - e0) / 4.4))
        for j in range(nc + 1):
            if (j == 0 and not cols[0]) or (j == nc and not cols[1]):
                continue
            xc = e0 + (e1 - e0) * j / nc
            xc = min(max(xc, e0 + 0.15), e1 - 0.15)
            if any(ga - 0.1 < xc < gb + 0.1 for (ga, gb) in gaps):
                continue                  # no column in a way through
            b.box(self.CREAM, (xc - 0.15, -CW, self.GZ - 0.5), (xc + 0.15, -CW + 0.3, EAVE - SL), skip='zZ')
            b.collider_box((xc, -CW + 0.15, 1.5), (0.15, 0.15, 1.5), name='col')
        # parapets and the green pipe rail
        for i in range(3):
            runs = [(e0, e1)]
            if i == 0:
                runs, cur = [], e0
                for (ga, gb) in sorted(gaps):
                    if ga > cur:
                        runs.append((cur, min(ga, e1)))
                    cur = max(cur, gb)
                if cur < e1:
                    runs.append((cur, e1))
            for (ra, rb) in runs:
                z = F[i]
                self.q(self.CREAM, ra, rb, -CW, z, z + 0.8)
                self.q(self.CREAM, ra, rb, -CW + 0.15, z, z + 0.8, face=(0, 1, 0))
                self.hq(self.CREAM, ra, -CW, rb, -CW + 0.15, z + 0.8)
                if i == 0:
                    b.collider_box(((ra + rb) / 2, -CW + 0.075, z + 0.55), ((rb - ra) / 2, 0.08, 0.55), name='parapet')
                with self.det():
                    b.col('rail_green')
                    b.tube(self.MV, (ra + 0.1, -CW + 0.075, z + 1.06), (rb - 0.1, -CW + 0.075, z + 1.06), 0.03, 3)
                    npost = max(1, round((rb - ra) / 2.2))
                    for j in range(npost + 1):
                        xp = ra + 0.1 + (rb - ra - 0.2) * j / npost
                        b.tube(self.MV, (xp, -CW + 0.075, z + 0.8), (xp, -CW + 0.075, z + 1.06), 0.022, 3)
        if steps:
            b.col('#A9A498')
            for (ga, gb) in gaps:
                b.box(self.SV, (ga, -CW - 0.34, self.GZ - 0.5), (gb, -CW, self.GZ + 0.13), skip='zY')
                b.collider_box(((ga + gb) / 2, -CW - 0.17, self.GZ - 0.2), ((gb - ga) / 2, 0.17, 0.33), name='step')
        if lights:
            nt = max(1, round((e1 - e0) / 9.0))
            for i in range(3):
                zt = (F[i + 1] if i < 2 else EAVE) - SL
                for j in range(nt):
                    self.tube(e0 + (e1 - e0) * (j + 0.5) / nt, -CW * 0.45, zt)
        return hinges

    def tower_a(self, xa, ya, xb, yb, outer='SW', top=None, tank=True, wash=False):
        """Square flat-topped corner tower with small boxed windows on its outward faces and a water tank.
        wash: a washroom tower, with short louvres high under each ceiling and a soil pipe instead of the windows."""
        b = self.b
        T = top or self.TTOP
        P = T + 0.4
        rect = (xa, ya, xb, yb)
        for s in 'SENW':
            with self.fr(frame_out(rect, s)) as L:
                if s in outer and wash:
                    self.vwall(self.CREAM, 0, L, 0.0, self.ZB, P)
                    self.louvres_a(L)
                elif s in outer:
                    self.wall_a(L, kind='win', small=True, top=P, pitch=L / 2)
                else:
                    self.vwall(self.CREAM, 0, L, 0.0, self.ZB, P)
                self.q(self.CREAM, 0, L, 0.0, T, P, face=(0, 1, 0))       # inner face of the parapet
        b.col('#A9A498')
        self.hq(self.SV, xa, ya, xb, yb, T)
        if tank:
            b.col('tank_black')
            cx, cy = (xa + xb) / 2 + 0.6, (ya + yb) / 2 - 0.3
            b.cyl(self.VX, (cx, cy), 0.8, T, T + 1.35, 9)
            b.cyl(self.VX, (cx - 2.0, cy + 1.6), 0.6, T, T + 1.1, 8)
        b.collider_box(((xa + xb) / 2, (ya + yb) / 2, (self.ZB + P) / 2), ((xb - xa) / 2, (yb - ya) / 2, (P - self.ZB) / 2), name='tower')

    def louvres_a(self, L):
        """The outer face of a washroom tower: two short louvred openings high on every floor, one soil pipe."""
        b = self.b
        w, h, sill = 0.85, 0.46, 1.95
        for z in self.F:
            for xc in (L * 0.28, L * 0.72):
                xa, xb, za, zb = xc - w / 2, xc + w / 2, z + sill, z + sill + h
                b.col('#DCCBA4')
                self.q(self.PV, xa - 0.07, xb + 0.07, -0.012, za - 0.07, zb + 0.07)
                self.pane(xa, xb, za, zb, lit=False)
                with self.det():
                    b.col('#C9D2D2')
                    for i in range(4):
                        zz = za + h * (i + 0.5) / 4
                        b.quad(self.MV, (xa, -0.09, zz - 0.045), (xb, -0.09, zz - 0.045), (xb, -0.03, zz + 0.03), (xa, -0.03, zz + 0.03), face=(0, -1, 0))
                    self.streak(xa, xb, za - 0.07, 0.8, self.rnd.uniform(0.5, 1.0))
        b.col('#6E6A5E')
        b.box(self.VX, (L / 2 - 0.06, -0.12, 0.0), (L / 2 + 0.06, 0.0, self.TTOP), skip='Yz')

    def stair_a(self, s, hw, jut=1.6, top=None):
        """The stair hall in the middle of an end wing, seen from the courtyard: a block that stands `jut` metres out
        of the wall, open at the two half landings behind green rails. Closed for the player, like the rooms."""
        b = self.b
        T = self.EAVE + 0.5 if top is None else top
        z0 = self.GZ - 0.2
        wins = [(s - 0.85, s + 0.85, z + self.H / 2 + 0.9, z + self.H / 2 + 2.15) for z in self.F[:2]]
        zm = self.F[1] + 1.4                                  # vwall takes one hole above another only in two bands
        self.vwall(self.CREAM, s - hw, s + hw, -jut, z0, zm, wins[:1])
        self.vwall(self.CREAM, s - hw, s + hw, -jut, zm, T, wins[1:])
        for (xa, xb, za, zb) in wins:
            b.col('#4A4840')                                  # the shaded stair behind the opening
            self.q(self.PV, xa, xb, -jut + 0.22, za, zb)
            b.col('#CDBE97')
            for (x, f) in ((xa, 1), (xb, -1)):
                b.quad(self.PV, (x, -jut, za), (x, -jut + 0.22, za), (x, -jut + 0.22, zb), (x, -jut, zb), face=(f, 0, 0))
            self.hq(self.PV, xa, -jut, xb, -jut + 0.22, za)
            b.col((1, 1, 1, 1))
            self.q(self.NV, s - 0.45, s + 0.45, -jut + 0.2, zb - 0.16, zb - 0.1)
            with self.det():
                b.col('rail_green')
                for zz in (za + 0.35, za + 0.75):
                    self.q(self.MV, xa, xb, -jut + 0.04, zz - 0.022, zz + 0.022)
        for (x, f) in ((s - hw, -1), (s + hw, 1)):
            b.quad(self.CREAM, (x, -jut, z0), (x, 0, z0), (x, 0, T), (x, -jut, T), face=(f, 0, 0))
        b.col('#A9A498')
        self.hq(self.SV, s - hw, -jut, s + hw, 0, T)
        b.collider_box((s, -jut / 2, (z0 + T) / 2), (hw, jut / 2, (T - z0) / 2), name='stairhall')
        # for the test: the middle of its front, and a point 3 m before it in the courtyard
        self.site.setdefault('stairs', []).append([list(self.pt(s, -jut)), list(self.pt(s, -jut - 3.0))])

    def stair_roof_a(self, s, hw, d):
        """The flat strip over a stair hall, across the wing between two tiled roofs (canonical outer frame)."""
        b = self.b
        T = self.EAVE + 0.5
        for (y, f) in ((0.0, -1), (d, 1)):
            self.q(self.CREAM, s - hw, s + hw, y, self.EAVE, T, face=(0, f, 0))
        b.col('#A9A498')
        self.hq(self.SV, s - hw, 0.0, s + hw, d, T)

    def path(self, *rects):
        """Concrete footpaths in a courtyard, flush with its ground."""
        self.b.col('#A9A498')
        for (x0, y0, x1, y1) in rects:
            self.hq(self.SV, x0, y0, x1, y1, self.GZ + 0.02)

    def gables(self, L, x0, x1, d, seg=17.0, first_up=False, z=None, y0=0.0):
        """Tile roof over a wing in short stepped runs (canonical frame: wing x0..x1, depth y0..d)."""
        b = self.b
        z = self.EAVE if z is None else z
        n = max(1, round((x1 - x0) / seg))
        for k in range(n):
            xa, xb = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
            up = 0.55 if (k % 2 == 1) != first_up and n > 1 else 0.0
            if up:
                b.box(self.CREAM, (xa, y0, z), (xb, d, z + up), skip='zZ')
            b.roof(self.TILE, xa, y0, xb, d, z + up, pitch=22, overhang=0.55, kind='gable', ridge='x', gable=self.CREAM, collide=False)

    def flat_roof(self, x0, y0, x1, y1, z=None, parapet=0.45, tanks=()):
        b = self.b
        z = self.EAVE if z is None else z
        b.col('#A9A498')
        self.hq(self.SV, x0, y0, x1, y1, z + 0.03)
        if parapet:
            rect = (x0, y0, x1, y1)
            for s in 'SENW':
                with self.fr(frame_out(rect, s)) as L:
                    self.q(self.CREAM, 0, L, 0.0, z - 0.2, z + parapet)
                    self.q(self.CREAM, 0, L, 0.0, z, z + parapet, face=(0, 1, 0))
        b.col('tank_black')
        for (tx, ty) in tanks:
            b.cyl(self.VX, (tx, ty), 0.85, z, z + 1.4, 9)

    # ---------------------------------------------------------------- shared: solids, passages, steps
    def solid(self, L, y0, y1, passages=(), top=None, name='blk'):
        """Collision for a block of rooms (canonical frame), split around ground-floor passages."""
        b = self.b
        top = self.EAVE if top is None else top
        cur = 0.0
        for (s, w) in sorted(passages):
            if s - w / 2 > cur:
                b.collider_box(((cur + s - w / 2) / 2, (y0 + y1) / 2, (self.ZB + top) / 2), ((s - w / 2 - cur) / 2, (y1 - y0) / 2, (top - self.ZB) / 2), name=name)
            zl = self.F0 + self.PH
            b.collider_box((s, (y0 + y1) / 2, (zl + top) / 2), (w / 2, (y1 - y0) / 2, (top - zl) / 2), name=name + '_lintel')
            cur = s + w / 2
        if cur < L:
            b.collider_box(((cur + L) / 2, (y0 + y1) / 2, (self.ZB + top) / 2), ((L - cur) / 2, (y1 - y0) / 2, (top - self.ZB) / 2), name=name)

    def passage(self, s, w, y0, y1, zone=True, light=True, wall=None, walls=(True, True)):
        """Walk-through opening on the ground floor: floor, side walls and ceiling between y0 and y1."""
        b = self.b
        z0, z1 = self.F0, self.F0 + self.PH
        xa, xb = s - w / 2, s + w / 2
        m = wall or self.CREAM
        b.col('#666A60' if self.style == 'a' else '#8C8478')
        self.hq(self.SV, xa, y0, xb, y1, z0)
        if walls[0]:
            b.quad(m, (xa, y0, z0), (xa, y1, z0), (xa, y1, z1), (xa, y0, z1), face=(1, 0, 0))
        if walls[1]:
            b.quad(m, (xb, y0, z0), (xb, y1, z0), (xb, y1, z1), (xb, y0, z1), face=(-1, 0, 0))
        self.hq(self.CREAM, xa, y0, xb, y1, z1, up=False)
        b.collider_box((s, (y0 + y1) / 2, (self.ZB + z0) / 2), (w / 2, (y1 - y0) / 2, (z0 - self.ZB) / 2), name='passfloor')
        if zone:
            self.zone((xa, y0, z0), (xb, y1, z1 + 0.1), cam=3.0, indoor=0.5)
        if light:
            self.tube(s, (y0 + y1) / 2, z1, 0.9)
            self.light((s, (y0 + y1) / 2, z1 - 0.3), color='#FFE2B0', power=9.0, rng=9.0)

    def steps(self, s, w, n, y0=0.0, z_top=None, rise=0.18, run=0.32, colour='#A9A498', name='steps'):
        """Steps going down and away from a wall (towards -y), starting at y0 on level z_top."""
        b = self.b
        z_top = self.F0 if z_top is None else z_top
        zlow = z_top - (n + 1) * rise - 0.6
        b.col(colour)
        for j in range(1, n + 1):
            b.box(self.SV, (s - w / 2, y0 - j * run, zlow), (s + w / 2, y0 - (j - 1) * run, z_top - j * rise), skip='zY')
        b.collider_ramp((s, y0, z_top), (s, y0 - n * run, z_top - n * rise), w, 0.35 + n * rise * 0.8, name=name)
        M = b.stack[-1]
        top, foot = M @ Vector((s, y0 + 0.4, z_top)), M @ Vector((s, y0 - n * run - 0.5, z_top - n * rise))
        self.site['gates'].append({'top': [round(v, 2) for v in top], 'foot': [round(v, 2) for v in foot], 'run': round(n * run, 2)})

    def stoop(self, s, w, y=0.0):
        """One tread down from a doorway at floor level into a courtyard (canonical frame, courtyard towards -y)."""
        b = self.b
        b.col('#A9A498')
        b.box(self.SV, (s - w / 2, y - 0.34, self.GZ - 0.5), (s + w / 2, y, self.GZ + 0.13), skip='zY')
        b.collider_box((s, y - 0.17, self.GZ - 0.2), (w / 2, 0.17, 0.33), name='step')

    def name_board(self, x, y, look, width=1.4, z=0.0):
        """The green HOSTEL board on two posts (the lettering is drawn by the game)."""
        b = self.b
        a = math.radians(look + 90)
        dx, dy = math.cos(a) * width / 2, math.sin(a) * width / 2
        b.col('#6F7772')
        for s in (-1, 1):
            b.cyl(self.VX, (x + s * dx * 0.86, y + s * dy * 0.86), 0.04, z - 1.5, z + 2.75, 5, cap=False)
        f = math.radians(look)
        b.sign(self.uid('board'), (x + math.cos(f) * 0.06, y + math.sin(f) * 0.06, z + 2.25), look,
               'HOSTEL|{name}', width, 0.86, bg='#2FA877', fg='#ffffff', border='#ffffff', double=True)

    def locked_door(self, x, y, along, z=None, w=0.95, h=2.1, colour='#E2D8BC', msg='Yeh tumhara hostel nahi hai.', label='Door is locked'):
        """A real door leaf that answers with a line when tried. Only the first placement gets it (copies are
        drawn without door nodes), so the same door is also painted on the wall behind."""
        b = self.b
        z = self.F0 if z is None else z
        self.ndoor += 1
        with b.obj(f'DOOR_locked{self.ndoor}', (x, y, z), along, locked=msg, auto=False, label=label):
            b.col(colour)
            b.box(self.VX, (0.0, -0.02, 0.01), (w, 0.02, h))
            b.col('#8C8C86')
            b.box(self.VX, (w - 0.16, -0.045, 1.0), (w - 0.08, 0.045, 1.08))

    # ---------------------------------------------------------------- A family: one ring of wings round a courtyard
    def ring_a(self, rect, court, sides, towers=(), tsize=(7.8, 7.3), tout=(2.0, 1.8), seg=17.0, wash=False):
        """A ring of wings around one courtyard.
        sides: {'S': {...}, 'E': ..., 'N': ..., 'W': ...} with
          out   'win' | 'blank' | None    the outside face
          inn   'corr' | 'win' | 'blank' | None   the face on the courtyard ('corr' = open corridor with doors)
          pas   [(model coordinate, width)]  walk-through passages on the ground floor
          gaps  [(from, to)] model coordinates of openings in the corridor parapet
          balc  bays with balconies on the outside ('alt' or a tuple), ibalc the same for the courtyard face
          run   (from, to) model coordinates: draw the outside face only there
          roof  'gable' (default) | 'flat' | None,  roof_run (from, to) model coordinates
          stair model coordinate of a stair hall that juts into the courtyard (only with inn 'win' or 'blank')
        towers: corners with a tower: 'sw', 'se', 'ne', 'nw'.  wash: they are washroom towers."""
        b = self.b
        x0, y0, x1, y1 = rect
        cx0, cy0, cx1, cy1 = court
        order = ['S', 'E', 'N', 'W']
        depth = {'S': cy0 - y0, 'E': x1 - cx1, 'N': y1 - cy1, 'W': cx0 - x0}
        c_start = {'S': 'sw', 'E': 'se', 'N': 'ne', 'W': 'nw'}
        c_end = {'S': 'se', 'E': 'ne', 'N': 'nw', 'W': 'sw'}
        CW = self.CW
        SW = 1.7                           # half width of a stair hall
        for i, s in enumerate(order):
            sp = sides.get(s) or {}
            prev, nxt = order[i - 1], order[(i + 1) % 4]
            d, dl, dr = depth[s], depth[prev], depth[nxt]
            along_x = s in 'SN'
            tin = (tsize[0] - tout[0]) if along_x else (tsize[1] - tout[1])
            tl = tin if c_start[s] in towers else 0.0
            tr = tin if c_end[s] in towers else 0.0
            org, ang, L = frame_out(rect, s)
            out, inn = sp.get('out', 'win'), sp.get('inn', 'corr')
            pas = [(s_out(rect, s, v), w) for (v, w) in sp.get('pas', ())]
            corr = inn == 'corr'
            rd = d - CW if corr else d
            with self.fr((org, ang, L)):
                if out:
                    a, c = tl, L - tr
                    if 'run' in sp:
                        r = sorted(s_out(rect, s, v) for v in sp['run'])
                        a, c = max(a, r[0]), min(c, r[1])
                    self.wall_a(L, x0=a, x1=c, kind=out, passages=pas, balc=sp.get('balc', ()), band=sp.get('band', True))
                self.solid(L, 0.0, rd, pas)
                if rd > 0.2 and not sp.get('nopas'):
                    for (ps, w) in pas:
                        self.passage(ps, w, 0.0, rd)
                roof = sp.get('roof', 'gable')
                a = max(tl, 0.0 if along_x else dl)
                c = L - max(tr, 0.0 if along_x else dr)
                if wash:                       # run on to the tower, or the corner beside it is open to the sky
                    a, c = (tl + 0.55 if tl else a), (L - tr - 0.55 if tr else c)      # the overhang ends at its wall
                if 'roof_run' in sp:
                    r = sorted(s_out(rect, s, v) for v in sp['roof_run'])
                    a, c = r
                if roof == 'gable' and 'stair' in sp:
                    m = s_out(rect, s, sp['stair'])
                    self.gables(L, a, m - SW, d, seg=seg)
                    self.stair_roof_a(m, SW, d)
                    self.gables(L, m + SW, c, d, seg=seg)
                elif roof == 'gable':
                    self.gables(L, a, c, d, seg=seg, first_up=sp.get('first_up', False))
                elif roof == 'flat':
                    self.flat_roof(a, 0.0, c, d, tanks=sp.get('tanks', ()))
            pc = (sides.get(prev) or {}).get('inn', 'corr') == 'corr'
            nc = (sides.get(nxt) or {}).get('inn', 'corr') == 'corr'
            # seen from the courtyard every side starts at its corner with `nxt` and ends at the one with `prev`
            if corr:
                # the sides along x own the corner squares where two corridors meet
                e0 = CW if (along_x and nc) else 0.0
                e1 = CW if (along_x and pc) else 0.0
                frm = frame_in(court, s, CW, e0, e1)
                with self.fr(frm) as Lc:
                    ipas = [(s_in(court, s, v, CW, e0, e1), w) for (v, w) in sp.get('pas', ())]
                    gaps = [tuple(sorted((s_in(court, s, ga, CW, e0, e1), s_in(court, s, gb, CW, e0, e1)))) for (ga, gb) in sp.get('gaps', ())]
                    gaps += [(ps - w / 2 - 0.25, ps + w / 2 + 0.25) for (ps, w) in ipas]
                    wall = (0.0, Lc) if along_x else (-CW if nc else 0.0, Lc + (CW if pc else 0.0))
                    cols = (True, True) if along_x else (not nc, not pc)
                    self.doors[s] = (frm, self.corridor_a(Lc, wall=wall, edge=(e0, Lc - e1), gaps=gaps, passages=ipas, cols=cols))
                    self.zone((0.0, -CW, self.F0), (Lc, 0.0, self.F0 + self.H - 0.2), cam=3.2, indoor=0.45)
            elif inn in ('win', 'blank'):
                # the wall also closes the end of a neighbour's corridor
                e0, e1 = (CW if nc else 0.0), (CW if pc else 0.0)
                with self.fr(frame_in(court, s, 0.0, e0, e1)) as Lc:
                    ipas = [(s_in(court, s, v, 0.0, e0, e1), w) for (v, w) in sp.get('pas', ())]
                    parts = [(0.0, Lc)]
                    if 'stair' in sp:
                        m = s_in(court, s, sp['stair'], 0.0, e0, e1)
                        parts = [(0.0, m - SW), (m + SW, Lc)]
                        self.stair_a(m, SW)
                    for (pa, pb) in parts:
                        self.wall_a(Lc, x0=pa, x1=pb, z0=0.0, kind=inn, passages=[w for w in ipas if pa <= w[0] <= pb], balc=sp.get('ibalc', 'alt'),
                                    small=sp.get('ismall', False), band=False)
        for c in towers:
            sx, sy = (-1 if 'w' in c else 1), (-1 if 's' in c else 1)
            xa = (x0 - tout[0]) if sx < 0 else (x1 + tout[0] - tsize[0])
            ya = (y0 - tout[1]) if sy < 0 else (y1 + tout[1] - tsize[1])
            self.tower_a(xa, ya, xa + tsize[0], ya + tsize[1], outer=('S' if sy < 0 else 'N') + ('W' if sx < 0 else 'E'), wash=wash)

    # ---------------------------------------------------------------- courtyards
    def court_ground(self, court, kind='grass', z=None):
        """Ground of a courtyard (the terrain under a hostel is a flat pad at z = 0)."""
        b = self.b
        cx0, cy0, cx1, cy1 = court
        z = self.GZ if z is None else z
        if kind == 'grass':
            self.hq(self.GRASS, cx0, cy0, cx1, cy1, z)
        else:
            b.col({'earth': '#A98863', 'stone': '#9C9184', 'concrete': '#A9A498'}[kind])
            self.hq(self.PV if kind == 'earth' else self.SV, cx0, cy0, cx1, cy1, z)
        b.collider_box(((cx0 + cx1) / 2, (cy0 + cy1) / 2, (self.ZB + z) / 2), ((cx1 - cx0) / 2, (cy1 - cy0) / 2, (z - self.ZB) / 2), name='yard')
        self.site['courts'].append({'rect': [round(v, 2) for v in court], 'z': round(z, 3)})
        self.zone((cx0, cy0, z - 0.3), (cx1, cy1, z + 3.0), cam=11.0, indoor=0.0)

    def net_court(self, cx, cy, half_w=3.05, half_l=6.7, ang=90.0, slab='#A9A498', kind='badminton'):
        """Concrete court with painted lines and a net (the hostel 'QT' court), long axis towards `ang`."""
        b = self.b
        with b.at((cx, cy, self.GZ), ang):
            if slab:
                b.col(slab)
                b.box(self.SV, (-half_l - 1.6, -half_w - 0.95, -0.05), (half_l + 1.6, half_w + 0.95, 0.05), skip='z')
                b.collider_box((0, 0, 0.0), (half_l + 1.6, half_w + 0.95, 0.05), name='court')
            z = 0.062 if slab else 0.02
            b.col('#E9E6DA')
            lw = 0.045
            lines = [(-half_l, -half_w, half_l, -half_w), (-half_l, half_w, half_l, half_w), (-half_l, -half_w, -half_l, half_w), (half_l, -half_w, half_l, half_w)]
            if kind == 'badminton':
                lines += [(-1.98, -half_w, -1.98, half_w), (1.98, -half_w, 1.98, half_w), (-half_l, 0, -1.98, 0), (1.98, 0, half_l, 0)]
            for (xa, ya, xb, yb) in lines:
                self.hq(self.VX, min(xa, xb) - lw / 2, min(ya, yb) - lw / 2, max(xa, xb) + lw / 2, max(ya, yb) + lw / 2, z)
            top = 1.55 if kind == 'badminton' else 2.43
            b.col('#6E7478')
            for sy in (-1, 1):
                b.cyl(self.VX, (0, sy * (half_w + 0.2)), 0.04, 0, top + 0.08, 5, cap=False)
                b.collider_cyl((0, sy * (half_w + 0.2), top / 2), 0.06, top / 2, name='netpost')
            with self.det():
                b.col('#F2F2EE')
                b.quad(self.MV, (0, -half_w - 0.2, top - 0.06), (0, half_w + 0.2, top - 0.06), (0, half_w + 0.2, top), (0, -half_w - 0.2, top))
                b.col('#4A4F4A')
                for k in range(1, 5):
                    zz = top - 0.06 - k * (0.7 if kind == 'badminton' else 0.95) / 5
                    b.quad(self.MV, (0, -half_w - 0.2, zz - 0.012), (0, half_w + 0.2, zz - 0.012), (0, half_w + 0.2, zz + 0.012), (0, -half_w - 0.2, zz + 0.012))
            b.collider_box((0, 0, top - 0.4), (0.03, half_w + 0.2, 0.4), name='net')

    def common_room(self, x0, y0, x1, y1, door='W', roof='#C58E80'):
        """The single-storey common room in a courtyard (a closed shell with a hipped roof)."""
        b = self.b
        zf, zt = self.GZ + 0.18, self.GZ + 3.2
        b.col('#A9A498')
        b.box(self.SV, (x0 - 0.5, y0 - 0.5, self.GZ - 0.3), (x1 + 0.5, y1 + 0.5, zf), skip='z')
        rect = (x0, y0, x1, y1)
        for s in 'SENW':
            with self.fr(frame_out(rect, s)) as L:
                self.vwall(self.CREAM, 0, L, 0.0, zf, zt)
                if s == door:
                    b.col('#F2F0E8')
                    self.q(self.VX, L / 2 - 0.9, L / 2 + 0.9, -0.012, zf, zf + 2.2)
                    self.pane(L / 2 - 0.8, L / 2 - 0.08, zf + 1.0, zf + 2.05, lit=False)
                    self.pane(L / 2 + 0.08, L / 2 + 0.8, zf + 1.0, zf + 2.05, lit=False)
                    b.sign(self.uid('common'), (L / 2, -0.03, zf + 2.5), -90, 'COMMON ROOM', 1.3, 0.2, bg='#6B1F2A', fg='#ffffff')
                    self.locked_door(L / 2 - 0.9, -0.05, 0.0, z=zf, w=0.9, h=2.2, colour='#F2F0E8', msg='Common room band hai. Apne hostel ka TT khelo.')
                elif L > 6:
                    nw = max(1, round(L / 3.2))
                    for k in range(nw):
                        xc = L * (k + 0.5) / nw
                        b.col('#F2F0E8')
                        self.q(self.VX, xc - 1.1, xc + 1.1, -0.012, zf + 0.95, zf + 2.25)
                        self.pane(xc - 1.02, xc - 0.03, zf + 1.03, zf + 2.17, lit=(k == nw // 2))
                        self.pane(xc + 0.03, xc + 1.02, zf + 1.03, zf + 2.17, lit=(k == nw // 2))
        tp = self.TILE2 if roof else self.TILE
        b.roof(tp, x0, y0, x1, y1, zt, pitch=24, overhang=0.7, kind='hip', ridge='x' if (x1 - x0) >= (y1 - y0) else 'y', collide=False)
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (zt + 1.5) / 2), ((x1 - x0) / 2 + 0.5, (y1 - y0) / 2 + 0.5, (zt + 1.5) / 2), name='common')

    def clothes_line(self, xa, ya, xb, yb, n=5):
        b = self.b
        b.col('rail_green')
        g = self.GZ
        for (px, py) in ((xa, ya), (xb, yb)):
            b.cyl(self.VX, (px, py), 0.035, g, g + 1.85, 5, cap=False)
            b.collider_cyl((px, py, g + 0.9), 0.05, 0.95, name='pole')
        with self.det():
            b.col('#D9D4C2')
            b.tube(self.MV, (xa, ya, g + 1.83), (xb, yb, g + 1.83), 0.008, 3)
            L = math.hypot(xb - xa, yb - ya)
            ang = math.degrees(math.atan2(yb - ya, xb - xa))
            for j in range(n):
                t = (j + 0.5 + self.rnd.uniform(-0.2, 0.2)) / n
                w, drop = self.rnd.uniform(0.45, 0.8), self.rnd.uniform(0.5, 0.95)
                b.col(self.rnd.choice(CLOTHES))
                with b.at((xa + (xb - xa) * t, ya + (yb - ya) * t, g + 1.825), ang):
                    b.quad(self.MV, (-w / 2, 0, -drop), (w / 2, 0, -drop), (w / 2, 0, 0), (-w / 2, 0, 0))

    def tree(self, x, y, h=4.2, r=1.9, kind='frangipani', z=None):
        """A small low-poly tree (trunk and a few leaf clumps)."""
        b = self.b
        z = self.GZ if z is None else z
        b.col('#7B6A58' if kind == 'frangipani' else '#5F4A38')
        b.cyl(self.VX, (x, y), 0.13, z, z + h * 0.55, 5, cap=False, r_top=0.08)
        b.collider_cyl((x, y, z + 1.0), 0.16, 1.0, name='trunk')
        greens = ['#4F7F3A', '#5E8F42', '#46733A'] if kind == 'frangipani' else ['#3F6B2E', '#4B7A34', '#35602A']
        blobs = [(0, 0, h * 0.78, r), (r * 0.55, r * 0.3, h * 0.62, r * 0.7), (-r * 0.5, r * 0.35, h * 0.66, r * 0.72), (0.1, -r * 0.6, h * 0.6, r * 0.66)]
        for (dx, dy, dz, rr) in blobs:
            cz = z + dz
            ox, oy = x + dx, y + dy
            lo = [(ox + rr * math.cos(2 * math.pi * i / 6), oy + rr * math.sin(2 * math.pi * i / 6), cz - rr * 0.12) for i in range(6)]
            hi = [(ox + rr * 0.72 * math.cos(2 * math.pi * (i + 0.5) / 6), oy + rr * 0.72 * math.sin(2 * math.pi * (i + 0.5) / 6), cz + rr * 0.34) for i in range(6)]
            top, bot = (ox, oy, cz + rr * 0.6), (ox, oy, cz - rr * 0.5)
            for i in range(6):
                j = (i + 1) % 6
                out = (lo[i][0] + lo[j][0] - 2 * ox, lo[i][1] + lo[j][1] - 2 * oy)
                b.col(self.rnd.choice(greens))
                b.tri(self.VX, lo[j], lo[i], bot, face=(out[0], out[1], -2.0))
                b.tri(self.VX, lo[i], lo[j], hi[i], face=(out[0], out[1], 0.6))
                b.tri(self.VX, hi[i], lo[j], hi[j], face=(lo[j][0] - ox, lo[j][1] - oy, 0.6))
                b.tri(self.VX, hi[i], hi[j], top, face=(hi[i][0] + hi[j][0] - 2 * ox, hi[i][1] + hi[j][1] - 2 * oy, 2.0))
        if kind == 'frangipani':
            b.col('#F4EEDC')
            for k in range(5):
                a = self.rnd.uniform(0, 6.28)
                px, py = x + math.cos(a) * r * 0.6, y + math.sin(a) * r * 0.6
                b.quad(self.VX, (px - 0.14, py - 0.14, z + h * 0.93), (px + 0.14, py - 0.14, z + h * 0.93), (px + 0.14, py + 0.14, z + h * 0.93), (px - 0.14, py + 0.14, z + h * 0.93), face=(0, 0, 1))

    def banana(self, x, y, z=None):
        b = self.b
        z = self.GZ if z is None else z
        b.col('#7E8F4A')
        b.cyl(self.VX, (x, y), 0.11, z, z + 1.7, 5, cap=False, r_top=0.07)
        for k in range(6):
            a = math.radians(k * 60 + self.rnd.uniform(-15, 15))
            b.col(self.rnd.choice(['#4E8A36', '#5C9A3E', '#437A30']))
            dx, dy = math.cos(a), math.sin(a)
            nx, ny = -dy * 0.28, dx * 0.28
            p0 = (x + dx * 0.1, y + dy * 0.1, z + 1.7)
            p1 = (x + dx * 1.0, y + dy * 1.0, z + 2.5)
            p2 = (x + dx * 1.9, y + dy * 1.9, z + 1.9)
            with self.det():
                b.quad(self.MV, (p0[0] - nx, p0[1] - ny, p0[2]), (p0[0] + nx, p0[1] + ny, p0[2]), (p1[0] + nx, p1[1] + ny, p1[2]), (p1[0] - nx, p1[1] - ny, p1[2]))
                b.quad(self.MV, (p1[0] - nx, p1[1] - ny, p1[2]), (p1[0] + nx, p1[1] + ny, p1[2]), (p2[0] + nx * 0.5, p2[1] + ny * 0.5, p2[2]), (p2[0] - nx * 0.5, p2[1] - ny * 0.5, p2[2]))

    def hedge(self, x0, y0, x1, y1, h=0.75, z=None, colour='#3E6B2A'):
        b = self.b
        z = self.GZ if z is None else z
        b.col(colour)
        b.box(self.VX, (x0, y0, z), (x1, y1, z + h), skip='z')
        b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z + h / 2), ((x1 - x0) / 2, (y1 - y0) / 2, h / 2), name='hedge')

    def bench(self, x, y, ang=0.0, z=None):
        b = self.b
        z = self.GZ if z is None else z
        with b.at((x, y, z), ang):
            b.col('#8A8F8C')
            b.box(self.SV, (-0.9, -0.22, 0.38), (0.9, 0.22, 0.46))
            b.box(self.SV, (-0.8, -0.18, 0.0), (-0.62, 0.18, 0.38), skip='zZ')
            b.box(self.SV, (0.62, -0.18, 0.0), (0.8, 0.18, 0.38), skip='zZ')
            b.collider_box((0, 0, 0.23), (0.9, 0.22, 0.23), name='bench')
            b.seat(self.uid('bench'), (0, 0, 0.46), look=-90)

    def porch_a(self, s, w=4.9, depth=3.2, steps=1, sign=True, posts=None, step_colour='#A9A498'):
        """Entrance porch in front of a passage (canonical outer frame): a slab at floor level, cream posts,
        a small tiled gable and the green name board over the door."""
        b = self.b
        F0 = self.F0
        hw = w / 2
        b.col('#666A60')
        b.box(self.SV, (s - hw, -depth, self.ZB), (s + hw, 0, F0), skip='zY')
        b.collider_box((s, -depth / 2, (self.ZB + F0) / 2), (hw, depth / 2, (F0 - self.ZB) / 2), name='porch')
        np_ = posts or max(2, round(depth / 2.8) + 1)
        for sx in (-1, 1):
            for j in range(1, np_):
                py = -depth * j / (np_ - 1) + 0.2
                px = s + sx * (hw - 0.18)
                b.box(self.CREAM, (px - 0.17, py - 0.17, F0), (px + 0.17, py + 0.17, 3.25), skip='zZ')
                b.collider_box((px, py, 1.8), (0.17, 0.17, 1.5), name='post')
            b.box(self.CREAM, (s + sx * hw - (0.34 if sx > 0 else 0), -depth, 3.0), (s + sx * hw + (0.34 if sx < 0 else 0), 0, 3.25), skip='zZ')
        b.box(self.CREAM, (s - hw, -depth, 3.0), (s + hw, -depth + 0.34, 3.25), skip='zZ')
        b.roof(self.TILE, s - hw, -depth, s + hw, 0, 3.25, pitch=20, overhang=0.35, kind='gable', ridge='y', gable=self.CREAM, collide=False)
        if sign:
            b.sign(self.uid('name'), (s, -depth - 0.02, 3.62), -90, 'HOSTEL|{name}', 1.5, 0.56, bg='#2FA877', fg='#ffffff', border='#ffffff')
        if steps:
            self.steps(s, w, steps, y0=-depth, colour=step_colour)
        self.zone((s - hw, -depth, F0), (s + hw, 0, 3.2), cam=4.0, indoor=0.35)
        self.light((s, -depth / 2, 2.85), color='#FFE2B0', power=10.0, rng=10.0)
        b.col((1, 1, 1, 1))
        b.box(self.NV, (s - 0.12, -depth / 2 - 0.12, 2.75), (s + 0.12, -depth / 2 + 0.12, 2.98), skip='Z')

    # ================================================================ D family
    def arch_panel(self, xc, hw, zb, zs, rise, y=-0.03, colour=None):
        b = self.b
        b.col(colour or '#EFE3C8')
        pts = [(xc - hw, y, zb), (xc + hw, y, zb)] + [(px, y, pz) for (px, pz) in reversed(arc_pts(xc - hw, xc + hw, zs, rise, 6))]
        b.poly(self.PV, pts, face=(0, -1, 0))

    def window_d(self, lit=None, w=1.05, h=1.25, sill=0.95):
        b = self.b
        b.col('#6E4A3A')
        self.q(self.VX, -w / 2 - 0.09, w / 2 + 0.09, -0.012, sill - 0.09, sill + h + 0.09)
        self.pane(-w / 2, w / 2, sill, sill + h, lit=lit)
        b.col('#6E4A3A')
        self.q(self.VX, -0.025, 0.025, -0.03, sill, sill + h)

    def jaali(self, w=1.5, h=1.5, sill=0.8):
        """A square white screen of small openings (the stair bays of the newer blocks)."""
        b = self.b
        b.col('#E9E2D0')
        self.q(self.PV, -w / 2, w / 2, -0.02, sill, sill + h)
        with self.det():
            b.col('#4A4038')
            n = 4
            for i in range(n):
                for j in range(n):
                    xa = -w / 2 + w * (i + 0.2) / n
                    za = sill + h * (j + 0.2) / n
                    self.q(self.MV, xa, xa + w * 0.6 / n, -0.03, za, za + h * 0.6 / n)

    def wall_d(self, L, x0=0.0, x1=None, z0=None, top=None, passages=(), floors=3, pitch=None, struts=True, jaali=(), blank=False):
        """Outside face of the newer blocks: brick ground floor with cream arched panels and thin white bands,
        cream upper floors, timber struts under the eaves."""
        b, F = self.b, self.F
        x1 = L if x1 is None else x1
        if x1 - x0 < 0.3:
            return
        z0 = self.ZB if z0 is None else z0
        top = self.EAVE if top is None else top
        holes = [(s - w / 2, s + w / 2, F[0], F[0] + self.PH) for (s, w) in passages]
        self.vwall(self.BRICK, x0, x1, 0.0, z0, F[1], holes)
        self.vwall(self.CREAM, x0, x1, 0.0, F[1], top)
        b.col('#E9DFC6')
        for zb in (F[0] + 0.95, F[0] + 1.9):
            self.vwall(self.PV, x0, x1, -0.018, zb, zb + 0.09, holes)
        b.col('#EFE3C8')
        b.box(self.PV, (x0, -0.1, F[1] - 0.14), (x1, 0, F[1] + 0.1), skip='Yx' + 'X')
        if blank:
            return
        pitch = pitch or self.PITCH
        n = max(1, round((x1 - x0) / pitch))
        p = (x1 - x0) / n
        for k in range(n):
            xc = x0 + (k + 0.5) * p
            near = any(abs(xc - s) < w / 2 + p / 2 - 0.2 for (s, w) in passages)
            if not near:
                self.arch_panel(xc, p / 2 - 0.5, F[0] + 0.02, F[0] + 1.9, 0.5)
                self.pane(xc - 0.5, xc + 0.5, F[0] + 0.9, F[0] + 2.05, y=-0.045)
            for i in range(1, floors):
                with b.at((xc, 0, F[i])):
                    if k in jaali:
                        self.jaali()
                    else:
                        self.window_d()
        if struts:
            with self.det():
                b.col('#6E4A3A')
                for k in range(n + 1):
                    xs = min(max(x0 + k * p, x0 + 0.1), x1 - 0.1)
                    b.quad(self.MV, (xs - 0.05, -0.02, top - 1.45), (xs + 0.05, -0.02, top - 1.45), (xs + 0.05, -1.0, top - 0.42), (xs - 0.05, -1.0, top - 0.42))
        for (s, w) in passages:       # a cream surround to each gateway
            zh = F[0] + self.PH
            b.col('#EFE3C8')
            self.q(self.PV, s - w / 2 - 0.28, s - w / 2, -0.03, 0.0, zh + 0.28)
            self.q(self.PV, s + w / 2, s + w / 2 + 0.28, -0.03, 0.0, zh + 0.28)
            self.q(self.PV, s - w / 2, s + w / 2, -0.03, zh, zh + 0.28)

    def corridor_d(self, L, wall=None, floor=None, edge=None, passages=(), ends=(True, True), lanterns=True, doors=True):
        """Ground-floor brick arcade with open corridors above (posts and cross railings), seen from the
        courtyard. Canonical frame as corridor_a."""
        b, F, CW, SL, EAVE = self.b, self.F, self.CW, self.SL, self.EAVE
        w0, w1 = wall or (0, L)
        f0, f1 = floor or (0, L)
        e0, e1 = edge or (0, L)
        AT = 0.4
        yf, yb = -CW, -CW + AT
        holes = [(s - w / 2, s + w / 2, F[0], F[0] + self.PH) for (s, w) in passages]
        self.vwall(self.CREAM, w0, w1, 0.0, F[0], EAVE, holes)
        nb = max(1, round((e1 - e0) / self.PITCH))
        bw = (e1 - e0) / nb
        hinges = []
        if doors:
            nd = max(1, round((w1 - w0) / self.PITCH))
            pd = (w1 - w0) / nd
            for k in range(nd):
                xd = w0 + (k + 0.5) * pd
                for i in range(3):
                    if i == 0 and any(abs(xd - s) < w / 2 + 1.3 for (s, w) in passages):
                        continue
                    if i == 0:
                        hinges.append(xd - 1.1)
                    b.col('#7A4E3A')
                    self.q(self.VX, xd - 1.1, xd - 0.15, -0.012, F[i] + 0.01, F[i] + 2.1)
                    self.pane(xd + 0.25, xd + 1.1, F[i] + 1.0, F[i] + 2.1)
        # floors
        b.col('#8C8478')
        self.hq(self.SV, f0, -CW, f1, 0, F[0])
        b.col('#8E4A3C')
        self.q(self.SV, e0, e1, -CW + 0.2, self.GZ, F[0])
        b.box(self.SV, (e0, -CW - 0.36, self.GZ - 0.5), (e1, -CW + 0.2, self.GZ + 0.13), skip='zYxX')
        b.collider_box(((e0 + e1) / 2, -CW - 0.08, self.GZ - 0.2), ((e1 - e0) / 2, 0.28, 0.33), name='step')
        b.collider_box(((f0 + f1) / 2, -CW / 2 + 0.1, (self.ZB + F[0]) / 2), ((f1 - f0) / 2, CW / 2 - 0.1, (F[0] - self.ZB) / 2), name='arcade')
        for i in (1, 2):
            b.col('#8C8478')
            self.hq(self.SV, f0, -CW, f1, 0, F[i])
            self.hq(self.CREAM, f0, -CW, f1, 0, F[i] - SL, up=False)
            b.col('#EFE3C8')
            self.q(self.PV, e0, e1, -CW - 0.05, F[i] - 0.3, F[i] + 0.04)
        self.hq(self.CREAM, f0, -CW, f1, 0, EAVE - SL, up=False)
        b.col('#EFE3C8')
        self.q(self.PV, e0, e1, -CW - 0.05, EAVE - 0.3, EAVE)
        # brick arcade
        zt, zs, rise, pw = F[1] - 0.3, F[0] + 2.0, 0.55, 0.8
        for j in range(nb + 1):
            xp = e0 + j * bw
            xa, xb = max(e0, xp - pw / 2), min(e1, xp + pw / 2)
            self.q(self.BRICK, xa, xb, yf, self.GZ - 0.5, zt)
            self.q(self.BRICK, xa, xb, yb, F[0], zt, face=(0, 1, 0))
            b.col('#E9DFC6')
            for zb in (F[0] + 0.95, F[0] + 1.9):
                self.q(self.PV, xa, xb, yf - 0.015, zb, zb + 0.09)
            b.collider_box(((xa + xb) / 2, (yf + yb) / 2, 1.6), ((xb - xa) / 2, AT / 2, 1.6), name='pier')
            # posts on the two upper floors
            b.col('#9C5238')
            for i in (1, 2):
                ztop = (F[i + 1] if i < 2 else EAVE) - 0.3
                px = min(max(xp, e0 + 0.15), e1 - 0.15)
                b.box(self.PV, (px - 0.15, yf, F[i]), (px + 0.15, yf + 0.3, ztop), skip='zZ')
        for j in range(nb):
            xa, xb = e0 + j * bw + pw / 2, e0 + (j + 1) * bw - pw / 2
            pts = arc_pts(xa, xb, zs, rise, 6)
            for (p, q2) in zip(pts[:-1], pts[1:]):
                b.quad(self.BRICK, (p[0], yf, p[1]), (q2[0], yf, q2[1]), (q2[0], yf, zt), (p[0], yf, zt), face=(0, -1, 0))
                b.quad(self.BRICK, (p[0], yb, p[1]), (q2[0], yb, q2[1]), (q2[0], yb, zt), (p[0], yb, zt), face=(0, 1, 0))
                b.quad(self.BRICK, (p[0], yf, p[1]), (q2[0], yf, q2[1]), (q2[0], yb, q2[1]), (p[0], yb, p[1]), face=(0, 0, -1))
            b.quad(self.BRICK, (xa, yf, self.GZ), (xa, yb, self.GZ), (xa, yb, zs), (xa, yf, zs), face=(1, 0, 0))
            b.quad(self.BRICK, (xb, yf, self.GZ), (xb, yb, self.GZ), (xb, yb, zs), (xb, yf, zs), face=(-1, 0, 0))
            xm = (xa + xb) / 2
            with self.det():
                b.col('#8E4A3C')
                for i in (1, 2):
                    z = F[i]
                    ya = yf + 0.15
                    self.q(self.MV, xa - 0.25, xb + 0.25, ya, z + 0.95, z + 1.02)
                    self.q(self.MV, xa - 0.25, xb + 0.25, ya, z + 0.08, z + 0.14)
                    for (xs, xe) in ((xa - 0.25, xm), (xm, xb + 0.25)):
                        b.quad(self.MV, (xs, ya, z + 0.14), (xs + 0.07, ya, z + 0.14), (xe, ya, z + 0.95), (xe - 0.07, ya, z + 0.95))
                        b.quad(self.MV, (xe - 0.07, ya, z + 0.14), (xe, ya, z + 0.14), (xs + 0.07, ya, z + 0.95), (xs, ya, z + 0.95))
                    self.q(self.MV, xm - 0.03, xm + 0.03, ya, z + 0.14, z + 0.95)
            if lanterns and j % 2 == 0:
                b.col((1, 1, 1, 1))
                b.box(self.NV, (xm - 0.13, yf + AT + 0.5, zt - 0.75), (xm + 0.13, yf + AT + 0.76, zt - 0.4), skip='Z')
                with self.det():
                    b.col('#3A3A3E')
                    b.tube(self.MV, (xm, yf + AT + 0.63, zt - 0.4), (xm, yf + AT + 0.63, zt + 0.15), 0.012, 3)
            if j % 3 == 1:
                for i in (1, 2):
                    self.tube(xm, -CW * 0.45, (F[i + 1] if i < 2 else EAVE) - SL)
        return hinges

    def ring_roof_d(self, rect, courts, D, z=None, pitch=24.0, ov=1.0, pavilions=True):
        """Hipped tile roof over a ring (or a figure of eight) of wings that are all D metres deep:
        four slopes round the outside and four round each courtyard, meeting on the ridge."""
        b = self.b
        z = self.EAVE if z is None else z
        t = math.tan(math.radians(pitch))
        sl = 1 / math.cos(math.radians(pitch))
        ze, zr = z - ov * t, z + D / 2 * t
        vs = (D / 2 + ov) * sl

        def loop(er, rr, soff, flip):
            (ex0, ey0, ex1, ey1), (rx0, ry0, rx1, ry1) = er, rr
            E = [(ex0, ey0), (ex1, ey0), (ex1, ey1), (ex0, ey1)]
            R = [(rx0, ry0), (rx1, ry0), (rx1, ry1), (rx0, ry1)]
            S = [(soff[0], soff[1]), (soff[2], soff[1]), (soff[2], soff[3]), (soff[0], soff[3])]
            cx, cy = (ex0 + ex1) / 2, (ey0 + ey1) / 2
            for i in range(4):
                j = (i + 1) % 4
                ax = 0 if i % 2 == 0 else 1
                uv = [(E[i][ax], 0), (E[j][ax], 0), (R[j][ax], vs), (R[i][ax], vs)]
                mx, my = (E[i][0] + E[j][0]) / 2 - cx, (E[i][1] + E[j][1]) / 2 - cy
                f = (mx, my, 1.0) if not flip else (-mx, -my, 1.0)
                l = math.hypot(f[0], f[1]) or 1.0
                b.quad(self.TILE, (E[i][0], E[i][1], ze), (E[j][0], E[j][1], ze), (R[j][0], R[j][1], zr), (R[i][0], R[i][1], zr), uv=uv,
                       face=(f[0] / l * 0.5, f[1] / l * 0.5, 1.0))
                b.col('#E9DFC6')
                b.quad(self.VX, (E[i][0], E[i][1], ze - 0.03), (E[j][0], E[j][1], ze - 0.03), (S[j][0], S[j][1], ze - 0.03), (S[i][0], S[i][1], ze - 0.03), face=(0, 0, -1))
                b.col('#8E4A3C')
                b.quad(self.VX, (E[i][0], E[i][1], ze - 0.03), (E[j][0], E[j][1], ze - 0.03), (E[j][0], E[j][1], ze + 0.1), (E[i][0], E[i][1], ze + 0.1),
                       face=(f[0], f[1], 0.0))

        x0, y0, x1, y1 = rect
        loop((x0 - ov, y0 - ov, x1 + ov, y1 + ov), (x0 + D / 2, y0 + D / 2, x1 - D / 2, y1 - D / 2), rect, False)
        for (cx0, cy0, cx1, cy1) in courts:
            loop((cx0 + ov, cy0 + ov, cx1 - ov, cy1 - ov), (cx0 - D / 2, cy0 - D / 2, cx1 + D / 2, cy1 + D / 2), (cx0, cy0, cx1, cy1), True)
        if pavilions:
            for (px, py) in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
                sx, sy = (1 if px == x0 else -1), (1 if py == y0 else -1)
                self.pavilion(px + sx * D / 2, py + sy * D / 2, 2.4, zr + 0.55)

    def pavilion(self, cx, cy, half, z, drop=1.7, rise=1.3, ov=0.45):
        """The small raised roof over a corner of the newer blocks: a short cream drum with a pyramid of tiles."""
        b = self.b
        c = [(cx - half, cy - half), (cx + half, cy - half), (cx + half, cy + half), (cx - half, cy + half)]
        h2 = half + ov
        e = [(cx - h2, cy - h2), (cx + h2, cy - h2), (cx + h2, cy + h2), (cx - h2, cy + h2)]
        ze = z - ov * rise / half
        hs = math.hypot(h2, rise + z - ze)
        for i in range(4):
            j = (i + 1) % 4
            mx, my = (c[i][0] + c[j][0]) / 2 - cx, (c[i][1] + c[j][1]) / 2 - cy
            ax = 0 if i % 2 == 0 else 1
            b.poly(self.TILE, [(e[i][0], e[i][1], ze), (e[j][0], e[j][1], ze), (cx, cy, z + rise)],
                   uv=[(e[i][ax], 0), (e[j][ax], 0), ((e[i][ax] + e[j][ax]) / 2, hs)], face=(mx, my, 1.0))
            b.col('#EFE3C8')
            b.quad(self.PV, (c[i][0], c[i][1], z - drop), (c[j][0], c[j][1], z - drop), (c[j][0], c[j][1], z), (c[i][0], c[i][1], z), face=(mx, my, 0.0))
        b.col('#E9DFC6')
        b.quad(self.VX, (e[0][0], e[0][1], ze - 0.02), (e[1][0], e[1][1], ze - 0.02), (e[2][0], e[2][1], ze - 0.02), (e[3][0], e[3][1], ze - 0.02), face=(0, 0, -1))

    def ext_roof(self, length, D, z=None, pitch=24.0, ov=1.0, end='hip'):
        """Roof of a wing that runs out from a ring: local frame, the ring's wall plane is x = 0 (the ring lies
        towards +x), the wing occupies x = -length .. 0, y = -D/2 .. D/2. Its slopes run into the ring's roof."""
        b = self.b
        z = self.EAVE if z is None else z
        t = math.tan(math.radians(pitch))
        sl = 1 / math.cos(math.radians(pitch))
        ze, zr = z - ov * t, z + D / 2 * t
        yE = D / 2 + ov
        vs = yE * sl
        xw = -length - ov
        xh = -length + D / 2 if end == 'hip' else xw
        for sy in (1, -1):
            b.quad(self.TILE, (xw, sy * yE, ze), (-ov, sy * yE, ze), (-ov, 0, zr), (xh, 0, zr),
                   uv=[(sy * xw, 0), (sy * -ov, 0), (sy * -ov, vs), (sy * xh, vs)], face=(0, sy * 0.5, 1.0))
            b.poly(self.TILE, [(-ov, sy * yE, ze), (D / 2, 0, zr), (-ov, 0, zr)], uv=[(sy * -ov, 0), (sy * D / 2, vs), (sy * -ov, vs)], face=(0, sy * 0.5, 1.0))
            b.col('#E9DFC6')
            b.quad(self.VX, (xw, sy * yE, ze - 0.03), (0, sy * yE, ze - 0.03), (0, sy * D / 2, ze - 0.03), (xw, sy * D / 2, ze - 0.03), face=(0, 0, -1))
            b.col('#8E4A3C')
            b.quad(self.VX, (xw, sy * yE, ze - 0.03), (-ov, sy * yE, ze - 0.03), (-ov, sy * yE, ze + 0.1), (xw, sy * yE, ze + 0.1), face=(0, sy, 0))
        if end == 'hip':
            b.poly(self.TILE, [(xw, yE, ze), (xw, -yE, ze), (xh, 0, zr)], uv=[(-yE, 0), (yE, 0), (0, vs)], face=(-0.5, 0, 1.0))
            b.col('#E9DFC6')
            b.quad(self.VX, (xw, -yE, ze - 0.03), (xw, yE, ze - 0.03), (-length, yE, ze - 0.03), (-length, -yE, ze - 0.03), face=(0, 0, -1))
            b.col('#8E4A3C')
            b.quad(self.VX, (xw, -yE, ze - 0.03), (xw, yE, ze - 0.03), (xw, yE, ze + 0.1), (xw, -yE, ze + 0.1), face=(-1, 0, 0))

    def ring_d(self, rect, courts, D, passages=None, mid='win', pavilions=True, jaali=None):
        """A ring of the newer blocks: brick-and-cream faces outside, an arcade with open corridors round
        each courtyard. With two courtyards the wing between them has rooms on both faces.
        passages: {'S': [(model coordinate, width)], ...} gateways through the outer wings."""
        b = self.b
        CW = self.CW
        passages = passages or {}
        x0, y0, x1, y1 = rect
        for s in 'SENW':
            pas = [(s_out(rect, s, v), w) for (v, w) in passages.get(s, ())]
            with self.fr(frame_out(rect, s)) as L:
                self.wall_d(L, passages=pas, jaali=(jaali or {}).get(s, ()))
                self.solid(L, 0.0, D - CW, pas)
                for (ps, w) in pas:
                    self.passage(ps, w, 0.0, D - CW, wall=self.BRICK)
        cs = sorted(courts, key=lambda c: (c[1], c[0]))
        for ci, court in enumerate(cs):
            cx0, cy0, cx1, cy1 = court
            for s in 'SENW':
                # is this side of the courtyard the wing shared with the other courtyard?
                shared = len(cs) == 2 and self._shared(cs, ci, s)
                side_rect_pas = []
                if not shared:
                    # passages of the outer wing on this side, in this courtyard's frame
                    for (v, w) in passages.get(s, ()):
                        if (s in 'SN' and cx0 - CW < v < cx1 + CW) or (s in 'EW' and cy0 - CW < v < cy1 + CW):
                            side_rect_pas.append((v, w))
                order = 'SENW'
                prev, nxt = order[order.index(s) - 1], order[(order.index(s) + 1) % 4]
                if shared and mid == 'win':
                    with self.fr(frame_in(court, s, 0.0, CW, CW)) as Lc:      # also closes the ends of the two corridors
                        self.wall_d(Lc, z0=0.0, struts=True)
                    continue
                sh = {x: (len(cs) == 2 and mid == 'win' and self._shared(cs, ci, x)) for x in (prev, nxt)}
                nc, pc = not sh[nxt], not sh[prev]
                own = s in 'SN'
                e0 = CW if (own and nc) else 0.0
                e1 = CW if (own and pc) else 0.0
                frm = frame_in(court, s, CW, e0, e1)
                with self.fr(frm) as Lc:
                    ipas = [(s_in(court, s, v, CW, e0, e1), w) for (v, w) in side_rect_pas]
                    wall = (0.0, Lc) if own else (-CW if nc else 0.0, Lc + (CW if pc else 0.0))
                    self.doors[(ci, s)] = (frm, self.corridor_d(Lc, wall=wall, edge=(e0, Lc - e1), passages=ipas))
                    self.zone((0.0, -CW, self.F0), (Lc, 0.0, self.F0 + self.H - 0.2), cam=3.4, indoor=0.4)
        if len(cs) == 2:
            a, c = cs
            if c[1] > a[3]:      # stacked in y: the shared wing runs along x
                b.collider_box(((x0 + x1) / 2, (a[3] + c[1]) / 2, (self.ZB + self.EAVE) / 2), ((x1 - x0) / 2 - D + CW, (c[1] - a[3]) / 2, (self.EAVE - self.ZB) / 2), name='mid')
            else:
                b.collider_box(((a[2] + c[0]) / 2, (y0 + y1) / 2, (self.ZB + self.EAVE) / 2), ((c[0] - a[2]) / 2, (y1 - y0) / 2 - D + CW, (self.EAVE - self.ZB) / 2), name='mid')
        self.ring_roof_d(rect, courts, D, pavilions=pavilions)

    @staticmethod
    def _shared(cs, ci, s):
        """Is side `s` of courtyard ci the wing between the two courtyards?"""
        a, c = cs
        if c[1] >= a[3] - 0.1:       # stacked along y
            return (s == 'N' and ci == 0) or (s == 'S' and ci == 1)
        return (s == 'E' and ci == 0) or (s == 'W' and ci == 1)

    def bay_centre(self, lo, hi, v):
        """Nearest arcade bay centre to v on a courtyard side running from lo to hi (for placing gateways)."""
        n = max(1, round((hi - lo) / self.PITCH))
        k = min(n - 1, max(0, int((v - lo) / (hi - lo) * n)))
        return lo + (k + 0.5) * (hi - lo) / n

    def court_d(self, court, trees=3, seed_shift=0):
        """Stone-paved courtyard of the newer blocks: a paved floor, stepped brick-edged planters, frangipani
        trees, a clipped hedge and a bench or two."""
        b = self.b
        cx0, cy0, cx1, cy1 = court
        self.court_ground(court, 'stone')
        w, d = cx1 - cx0, cy1 - cy0
        long_x = w >= d
        # two stepped planters along the long axis, leaving the middle free to walk through
        m = 3.2
        if long_x:
            beds = [(cx0 + m, cy0 + m + 0.6, cx0 + w / 2 - 2.2, cy1 - m - 0.6), (cx0 + w / 2 + 2.2, cy0 + m + 0.6, cx1 - m, cy1 - m - 0.6)]
        else:
            beds = [(cx0 + m + 0.6, cy0 + m, cx1 - m - 0.6, cy0 + d / 2 - 2.2), (cx0 + m + 0.6, cy0 + d / 2 + 2.2, cx1 - m - 0.6, cy1 - m)]
        k = 0
        for (bx0, by0, bx1, by1) in beds:
            if bx1 - bx0 < 2.5 or by1 - by0 < 2.5:
                continue
            g = self.GZ
            b.col('#8E4A3C')
            b.box(self.SV, (bx0, by0, g - 0.3), (bx1, by1, g + 0.16), skip='z')
            b.collider_box(((bx0 + bx1) / 2, (by0 + by1) / 2, g), ((bx1 - bx0) / 2, (by1 - by0) / 2, 0.16), name='bed')
            i0, j0, i1, j1 = bx0 + 0.5, by0 + 0.5, bx1 - 0.5, by1 - 0.5
            b.col('#8E4A3C')
            b.box(self.SV, (i0, j0, g + 0.16), (i1, j1, g + 0.32), skip='zZ')
            self.hq(self.GRASS, i0, j0, i1, j1, g + 0.32)
            b.collider_box(((i0 + i1) / 2, (j0 + j1) / 2, g + 0.16), ((i1 - i0) / 2, (j1 - j0) / 2, 0.16), name='bed')
            nt = max(1, trees // 2 + (1 if k == 0 and trees % 2 else 0))
            for t in range(nt):
                f = (t + 0.5) / nt
                tx = i0 + (i1 - i0) * (f if long_x else 0.5) + self.rnd.uniform(-0.5, 0.5)
                ty = j0 + (j1 - j0) * (0.5 if long_x else f) + self.rnd.uniform(-0.5, 0.5)
                self.tree(tx, ty, h=self.rnd.uniform(3.6, 4.6), r=self.rnd.uniform(1.6, 2.1), z=g + 0.32)
            if long_x:
                self.hedge(i0 + 0.3, j1 - 0.9, i1 - 0.3, j1 - 0.2, h=0.6, z=g + 0.32, colour='#4E7F3A')
            else:
                self.hedge(i1 - 0.9, j0 + 0.3, i1 - 0.2, j1 - 0.3, h=0.6, z=g + 0.32, colour='#4E7F3A')
            k += 1
        if long_x:
            self.bench(cx0 + w / 2, cy0 + 1.6, 0.0)
            self.bench(cx0 + w / 2, cy1 - 1.6, 180.0)
        else:
            self.bench(cx0 + 1.6, cy0 + d / 2, 90.0)
            self.bench(cx1 - 1.6, cy0 + d / 2, 270.0)

    def porch_d(self, s, w=3.4, depth=3.6, steps=3, sign=True, lantern=True, rails=False):
        """Tall gabled porch on brown posts in front of a gateway (the covered-walkway look of the new village),
        with a hanging lantern. Canonical outer frame."""
        b = self.b
        F0 = self.F0
        hw = w / 2 + 0.55
        zt = 3.9
        b.col('#8C8478')
        b.box(self.SV, (s - hw, -depth, self.ZB), (s + hw, 0, F0), skip='zY')
        b.collider_box((s, -depth / 2, (self.ZB + F0) / 2), (hw, depth / 2, (F0 - self.ZB) / 2), name='porch')
        npost = max(1, round(depth / 3.2))
        for sx in (-1, 1):
            px = s + sx * (hw - 0.2)
            for j in range(npost):
                py = -depth + 0.25 + (depth - 0.25) * j / npost
                b.col('#8E4A3C')
                b.box(self.PV, (px - 0.2, py - 0.2, F0), (px + 0.2, py + 0.2, F0 + 0.9), skip='z')
                b.col('#9C5238')
                b.box(self.PV, (px - 0.14, py - 0.14, F0 + 0.9), (px + 0.14, py + 0.14, zt), skip='zZ')
                b.collider_box((px, py, 1.9), (0.2, 0.2, 1.6), name='post')
            if rails:
                b.collider_box((px, -depth / 2, F0 + 0.5), (0.06, depth / 2, 0.5), name='rail')
                with self.det():
                    b.col('#8E4A3C')
                    for j in range(npost):
                        ya = -depth + 0.25 + (depth - 0.25) * j / npost + 0.2
                        yb2 = -depth + 0.25 + (depth - 0.25) * (j + 1) / npost - (0.2 if j < npost - 1 else 0.0)
                        for (za, zb2) in ((F0 + 0.1, F0 + 0.16), (F0 + 0.92, F0 + 0.99)):
                            b.quad(self.MV, (px, ya, za), (px, yb2, za), (px, yb2, zb2), (px, ya, zb2))
                        b.quad(self.MV, (px, ya, F0 + 0.16), (px, ya + 0.07, F0 + 0.16), (px, yb2, F0 + 0.92), (px, yb2 - 0.07, F0 + 0.92))
                        b.quad(self.MV, (px, yb2 - 0.07, F0 + 0.16), (px, yb2, F0 + 0.16), (px, ya + 0.07, F0 + 0.92), (px, ya, F0 + 0.92))
        b.col('#F2EBDA')
        b.roof(self.TILE, s - hw, -depth, s + hw, 0, zt, pitch=30, overhang=0.6, kind='gable', ridge='y', gable=self.PV, collide=False)
        self.hq(self.VX, s - hw, -depth, s + hw, 0, zt - 0.06, up=False)
        if sign:
            b.sign(self.uid('name'), (s, -depth - 0.03, zt + 0.5), -90, 'HOSTEL|{name}', 1.5, 0.56, bg='#2FA877', fg='#ffffff', border='#ffffff')
        if lantern:
            nl = max(1, round(depth / 5.0))
            for j in range(nl):
                ly = -depth * (j + 0.5) / nl
                b.col((1, 1, 1, 1))
                b.box(self.NV, (s - 0.16, ly - 0.16, zt - 1.25), (s + 0.16, ly + 0.16, zt - 0.8))
                with self.det():
                    b.col('#3A3A3E')
                    b.tube(self.MV, (s, ly, zt - 0.8), (s, ly, zt), 0.014, 3)
                self.light((s, ly, zt - 1.3), color='#FFD9A0', power=11.0, rng=11.0)
        if steps:
            self.steps(s, 2 * hw, steps, y0=-depth, colour='#8E4A3C')
        self.zone((s - hw, -depth, F0), (s + hw, 0, zt), cam=4.5, indoor=0.3)

    # ---------------------------------------------------------------- output
    def finish(self, preview_cam=None, pack=True):
        b = self.b
        b.finish()
        out = os.environ.get('HOSTEL_OUT')          # a trial build: model and site file go there, not into the game
        path = os.path.join(out or MODELS, f'{self.name}.glb')
        b.export(path, pack=pack)
        self.site['f0'], self.site['gz'] = self.F0, round(self.GZ, 3)
        json.dump(self.site, open(os.path.join(out or os.path.join(HERE, 'footprints'), f'{self.name}.site.json'), 'w'), indent=1)
        if '--preview' in sys.argv:
            for i, (cam, look) in enumerate(preview_cam or [((-70, -80, 60), (0, 0, 4))]):
                preview(os.path.join(HERE, '..', 'screenshots', 'wip', f'{self.name}_pre{i}.png'), cam=cam, look=look, res=(1400, 900))
