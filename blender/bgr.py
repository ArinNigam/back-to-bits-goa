"""bgr: tiny procedural-building toolkit for Back to BITS Goa hero models (Blender 5.x, bpy).

Run a model script headless:
    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/<model>.py

Conventions (must match src/world/hero.ts, see docs/ENGINE.md):
  * metres; Z is up; a model is built around its own origin with local +X along the building's long
    axis (the placement angle in src/heroes/<id>.hero.json turns it to match the real footprint)
  * geometry is merged into ONE mesh per (object, material): keep the number of objects small
  * material names start with a keyword the game understands: plaster_, rooftile_, paver_, brick_,
    wood_, stone_, concrete_, tile_, checker_, corrugated_, laterite_, fabric_, glass_, emit_, night_, metal_
  * colliders, markers, doors and fans are plain empties/objects with special name prefixes

Angles are degrees, counter-clockwise from +X when seen from above.
"""
import bpy, math, os, json
from contextlib import contextmanager
from mathutils import Matrix, Vector, Euler

# ---------------------------------------------------------------------------------------------
# palette measured from reference footage (research/raw/visual_style.md)
PAL = {
    'cream': '#EFE2C4', 'cream_warm': '#F4D9B4', 'cream_ah': '#F5E8C8', 'white': '#F3F0E8', 'offwhite': '#E9E3D6',
    'peach': '#EBD3BC', 'pink_wall': '#E3C3B8', 'mauve_band': '#7B5B5E', 'brown_band': '#A67B5B', 'brown_dark': '#6E4A3A',
    'tile_orange': '#D9774F', 'tile_red': '#C9603F', 'tile_dark': '#6F6361', 'tile_maroon': '#8E4A3C',
    'brick': '#8A4B3F', 'brick_dark': '#6E3C33', 'laterite': '#B97A41',
    'rail_green': '#1F634A', 'sign_green': '#35BA88', 'door_cream': '#E9DFC6', 'door_wood': '#8A5A3A',
    'stone_dark': '#5A5F5A', 'stone_grey': '#8C8C86', 'stone_red': '#864E3D', 'granite_black': '#2A2B2E',
    'paver_pink': '#D9B3A1', 'paver_grey': '#B4A497', 'asphalt': '#4E4540', 'concrete': '#B9B4A8',
    'steel': '#9AA0A6', 'black': '#1E1E20', 'tank_black': '#232326', 'wood_light': '#D8B98A', 'wood_mid': '#A9774B',
    'lawn': '#82A145', 'hedge': '#3E6B2A', 'water_blue': '#8297B4', 'coke_red': '#D5202A', 'amul_blue': '#1E4FA3',
    'yellow': '#E9B928', 'mustard': '#D6A62A', 'sky_blue': '#7EC3EA', 'teal': '#2D8C8A', 'maroon': '#6B1F2A',
    'glass': '#9FC4D8', 'tube': '#F4F6FF', 'bulb_warm': '#FFD9A0',
}


def hex_rgb(h):
    """'#RRGGBB' (sRGB) -> linear RGBA tuple for Blender."""
    h = PAL.get(h, h).lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2], 1.0)


def reset():
    """Empty scene."""
    bpy.ops.wm.read_factory_settings(use_empty=True)


def rz(deg):
    return Matrix.Rotation(math.radians(deg), 4, 'Z')


def facing(deg):
    """Rotation (degrees about Z) for a marker, sign or character that should LOOK towards `deg`.
    Markers face their local -Y, so a marker looking along +X (deg 0) needs rz 90."""
    return deg + 90.0


class _Obj:
    def __init__(self, name, matrix, parent, props):
        self.name, self.matrix, self.parent, self.props = name, matrix, parent, props
        self.buckets = {}   # material name -> (verts, faces, uvs)
        self.bobj = None


class Builder:
    def __init__(self, name='hero'):
        self.name = name
        self.mats = {}
        self.root = _Obj('ROOT', Matrix.Identity(4), None, {})
        self.objs = [self.root]
        self.cur = self.root
        self.stack = [Matrix.Identity(4)]   # baked transform inside the current object
        self.empties = []                   # (name, matrix_local, parent_obj, props, display)
        self.counter = {}
        self.ncol = 0
        self.ntri = 0

    # ------------------------------------------------------------------ materials
    def mat(self, name, color, rough=0.85, metal=0.0, alpha=1.0, emit=None, two_sided=False):
        """Create (or fetch) a material. `name` must start with a game keyword, e.g. 'plaster_cream'."""
        if name in self.mats:
            return name
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = hex_rgb(color)
        bsdf.inputs['Roughness'].default_value = rough
        bsdf.inputs['Metallic'].default_value = metal
        if alpha < 1.0:
            bsdf.inputs['Alpha'].default_value = alpha
            try:
                m.surface_render_method = 'BLENDED'
            except Exception:
                pass
        if emit is not None:
            m['emit'] = float(emit)
        m.use_backface_culling = not two_sided
        self.mats[name] = m
        return name

    # ------------------------------------------------------------------ structure
    @contextmanager
    def obj(self, name, loc=(0, 0, 0), rot_z=0.0, **props):
        """A real scene node (use sparingly: one draw call per material inside it).
        Names: INT_<x> interior group, DET_<x> detail group, DOOR_<x>, ANIM_spin_<x>."""
        m = self.stack[-1] @ Matrix.Translation(Vector(loc)) @ rz(rot_z)
        o = _Obj(name, m, self.cur, props)
        self.objs.append(o)
        prev, prev_stack = self.cur, self.stack
        self.cur, self.stack = o, [Matrix.Identity(4)]
        try:
            yield o
        finally:
            self.cur, self.stack = prev, prev_stack

    @contextmanager
    def at(self, loc=(0, 0, 0), rot_z=0.0, mirror_x=False):
        """Baked transform: geometry, colliders and markers made inside are moved/rotated, no new node."""
        m = self.stack[-1] @ Matrix.Translation(Vector(loc)) @ rz(rot_z)
        if mirror_x:
            m = m @ Matrix.Scale(-1, 4, (1, 0, 0))
        self.stack.append(m)
        try:
            yield
        finally:
            self.stack.pop()

    def _uid(self, base):
        n = self.counter.get(base, 0)
        self.counter[base] = n + 1
        return base if n == 0 else f'{base}_{n}'

    # ------------------------------------------------------------------ raw geometry
    def _bucket(self, m):
        if m not in self.mats:
            raise KeyError(f'material "{m}" not created: call b.mat("{m}", colour) first')
        return self.cur.buckets.setdefault(m, ([], [], []))

    def poly(self, m, pts, uv=None, face=None):
        """Planar polygon, counter-clockwise when seen from its visible side.
        `face` (a direction vector) flips the winding if needed so the normal points that way.
        `uv`: per-vertex (u, v) in metres; default = box projection."""
        M = self.stack[-1]
        P = [M @ Vector(p) for p in pts]
        if len(P) < 3:
            return
        n = Vector((0, 0, 0))
        for i in range(len(P)):
            a, c = P[i], P[(i + 1) % len(P)]
            n += Vector(((a.y - c.y) * (a.z + c.z), (a.z - c.z) * (a.x + c.x), (a.x - c.x) * (a.y + c.y)))
        if n.length < 1e-9:
            return
        if M.determinant() < 0:      # mirrored transform flips the winding back
            P.reverse(); n = -n
            if uv: uv = list(reversed(uv))
        if face is not None:
            f = (M.to_3x3() @ Vector(face))
            if n.dot(f) < 0:
                P.reverse(); n = -n
                if uv: uv = list(reversed(uv))
        n.normalize()
        verts, faces, uvs = self._bucket(m)
        base = len(verts)
        verts.extend((p.x, p.y, p.z) for p in P)
        faces.append(tuple(range(base, base + len(P))))
        if uv is None:
            ax = max(range(3), key=lambda i: abs(n[i]))
            if ax == 2:
                uv = [(p.x, p.y) for p in P]
            elif ax == 0:
                uv = [(p.y, p.z) for p in P]
            else:
                uv = [(p.x, p.z) for p in P]
        uvs.extend(uv)
        self.ntri += len(P) - 2

    def quad(self, m, a, b, c, d, uv=None, face=None):
        self.poly(m, [a, b, c, d], uv, face)

    def tri(self, m, a, b, c, face=None):
        self.poly(m, [a, b, c], None, face)

    def box(self, m, lo, hi, collide=False, skip='', top=None, name='b'):
        """Axis-aligned box from corner `lo` to corner `hi`. `skip`: letters of faces to leave out
        from 'x' (x-), 'X' (x+), 'y', 'Y', 'z' (bottom), 'Z' (top). `top`: other material for the top."""
        x0, y0, z0 = (min(lo[i], hi[i]) for i in range(3))
        x1, y1, z1 = (max(lo[i], hi[i]) for i in range(3))
        if x1 - x0 < 1e-6 or y1 - y0 < 1e-6 or z1 - z0 < 1e-6:
            return
        if 'z' not in skip: self.quad(m, (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0))
        if 'Z' not in skip: self.quad(top or m, (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))
        if 'y' not in skip: self.quad(m, (x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1))
        if 'Y' not in skip: self.quad(m, (x1, y1, z0), (x0, y1, z0), (x0, y1, z1), (x1, y1, z1))
        if 'x' not in skip: self.quad(m, (x0, y1, z0), (x0, y0, z0), (x0, y0, z1), (x0, y1, z1))
        if 'X' not in skip: self.quad(m, (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1))
        if collide:
            self.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), ((x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2), name=name)

    def obox(self, m, centre, size, rot_z=0.0, collide=False, **kw):
        """Box of `size` (sx, sy, sz) centred at `centre`, turned by rot_z."""
        sx, sy, sz = size
        with self.at(centre, rot_z):
            self.box(m, (-sx / 2, -sy / 2, -sz / 2), (sx / 2, sy / 2, sz / 2), collide=collide, **kw)

    def cyl(self, m, centre, r, z0, z1, n=12, collide=False, cap=True, r_top=None, name='c'):
        """Vertical cylinder (or cone frustum with r_top) at centre (x, y)."""
        cx, cy = centre[0], centre[1]
        rt = r if r_top is None else r_top
        ring0 = [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), z0) for i in range(n)]
        ring1 = [(cx + rt * math.cos(2 * math.pi * i / n), cy + rt * math.sin(2 * math.pi * i / n), z1) for i in range(n)]
        per = 2 * math.pi * max(r, rt)
        for i in range(n):
            j = (i + 1) % n
            u0, u1 = per * i / n, per * (i + 1) / n
            self.quad(m, ring0[i], ring0[j], ring1[j], ring1[i], uv=[(u0, z0), (u1, z0), (u1, z1), (u0, z1)])
        if cap:
            if rt > 1e-6: self.poly(m, ring1)
            self.poly(m, list(reversed(ring0)))
        if collide:
            self.collider_cyl((cx, cy, (z0 + z1) / 2), max(r, rt), (z1 - z0) / 2, name=name)

    def tube(self, m, a, b, r=0.025, n=6):
        """Thin pipe between two 3D points (railings, posts, frames). No caps, no collider."""
        A, B = Vector(a), Vector(b)
        d = B - A
        if d.length < 1e-6:
            return
        d.normalize()
        up = Vector((0, 0, 1)) if abs(d.z) < 0.95 else Vector((1, 0, 0))
        u = d.cross(up).normalized(); v = d.cross(u)
        ra = [A + (u * math.cos(2 * math.pi * i / n) + v * math.sin(2 * math.pi * i / n)) * r for i in range(n)]
        rb = [p + (B - A) for p in ra]
        for i in range(n):
            j = (i + 1) % n
            self.quad(m, ra[i], rb[i], rb[j], ra[j], face=(ra[i] - A) + (ra[j] - A))

    # ------------------------------------------------------------------ building parts
    def wall(self, m, a, b, z0, z1, t=0.23, openings=(), collide=True, name='w'):
        """Straight wall between plan points a=(x, y) and b=(x, y), from z0 to z1, thickness t (centred).
        openings: dicts {s: distance of the opening's start from a, w: width, z0: sill above the floor
        (0 for a door), z1: head above the floor, kind: 'door' | 'window' | 'gap'}.
        Doors and gaps can be walked through; windows keep a collider."""
        ax, ay = a; bx, by = b
        L = math.hypot(bx - ax, by - ay)
        if L < 1e-4:
            return
        ang = math.degrees(math.atan2(by - ay, bx - ax))
        with self.at((ax, ay, 0), ang):
            cur = 0.0
            for o in sorted(openings, key=lambda o: o['s']):
                s0, s1 = max(0.0, o['s']), min(L, o['s'] + o['w'])
                if s1 <= s0:
                    continue
                if s0 > cur:
                    self.box(m, (cur, -t / 2, z0), (s0, t / 2, z1), collide=collide, name=name)
                oz0, oz1 = z0 + o.get('z0', 0.0), z0 + o.get('z1', 2.1)
                if oz0 > z0 + 1e-4:
                    self.box(m, (s0, -t / 2, z0), (s1, t / 2, oz0), collide=collide, name=name)
                if oz1 < z1 - 1e-4:
                    self.box(m, (s0, -t / 2, oz1), (s1, t / 2, z1), collide=collide, name=name)
                if collide and o.get('kind', 'door') == 'window':
                    self.collider_box(((s0 + s1) / 2, 0, (oz0 + oz1) / 2), ((s1 - s0) / 2, 0.03, (oz1 - oz0) / 2), name=name + '_win')
                cur = s1
            if cur < L:
                self.box(m, (cur, -t / 2, z0), (L, t / 2, z1), collide=collide, name=name)

    def slab(self, m, x0, y0, x1, y1, z0, z1, collide=True, top=None, name='slab'):
        """Rectangular floor / ceiling / plinth."""
        self.box(m, (x0, y0, z0), (x1, y1, z1), collide=collide, top=top, name=name)

    def column(self, m, x, y, z0, z1, size=0.4, collide=True, name='col'):
        h = size / 2
        self.box(m, (x - h, y - h, z0), (x + h, y + h, z1), collide=collide, name=name)

    def roof(self, m, x0, y0, x1, y1, z, pitch=24.0, overhang=0.6, kind='hip', ridge='x', gable=None,
             soffit=None, thick=0.14, collide=True, name='roof'):
        """Pitched tile roof over the rectangle (x0, y0)-(x1, y1) with eaves at height z.
        kind: 'hip' | 'gable' | 'shed' (shed slopes up towards +Y, or +X when ridge='y').
        ridge: axis the ridge runs along. gable: wall material for the triangular gable ends.
        Tile rows always run horizontally (UVs: u along the eave, v up the slope). Returns ridge height."""
        if ridge == 'y':     # build in a swapped frame
            with self.at((0, 0, 0), 90):
                # rotating by +90 maps local (u, v) -> world (-v, u); pick the local rectangle accordingly
                return self.roof(m, y0, -x1, y1, -x0, z, pitch, overhang, kind, 'x', gable, soffit, thick, collide, name)
        ex0, ey0, ex1, ey1 = x0 - overhang, y0 - overhang, x1 + overhang, y1 + overhang
        W = ey1 - ey0
        tanp = math.tan(math.radians(pitch))
        sl = 1 / math.cos(math.radians(pitch))   # slope length per metre of plan
        soffit = soffit or m
        if kind == 'shed':
            h = W * tanp
            self.quad(m, (ex0, ey0, z), (ex1, ey0, z), (ex1, ey1, z + h), (ex0, ey1, z + h),
                      uv=[(ex0, 0), (ex1, 0), (ex1, W * sl), (ex0, W * sl)], face=(0, -1, 1))
            self.quad(soffit, (ex0, ey0, z - thick), (ex1, ey0, z - thick), (ex1, ey1, z + h - thick), (ex0, ey1, z + h - thick), face=(0, 0, -1))
            if gable:
                self.tri(gable, (x0, y0, z), (x0, y1, z), (x0, y1, z + (y1 - ey0) * tanp), face=(-1, 0, 0))
                self.tri(gable, (x1, y0, z), (x1, y1, z), (x1, y1, z + (y1 - ey0) * tanp), face=(1, 0, 0))
            if collide:
                self.collider_ramp(((ex0 + ex1) / 2, ey0, z), ((ex0 + ex1) / 2, ey1, z + h), ex1 - ex0, thick + 0.1, name=name)
            return z + h
        h = (W / 2) * tanp
        ym = (ey0 + ey1) / 2
        inset = (W / 2) if kind == 'hip' else 0.0
        inset = min(inset, (ex1 - ex0) / 2)
        rx0, rx1 = ex0 + inset, ex1 - inset
        hs = (W / 2) * sl
        # two long slopes
        self.quad(m, (ex0, ey0, z), (ex1, ey0, z), (rx1, ym, z + h), (rx0, ym, z + h),
                  uv=[(ex0, 0), (ex1, 0), (rx1, hs), (rx0, hs)], face=(0, -1, 1))
        self.quad(m, (ex1, ey1, z), (ex0, ey1, z), (rx0, ym, z + h), (rx1, ym, z + h),
                  uv=[(-ex1, 0), (-ex0, 0), (-rx0, hs), (-rx1, hs)], face=(0, 1, 1))
        if kind == 'hip' and inset > 1e-6:
            hl = math.hypot(inset, h)
            self.tri(m, (ex0, ey1, z), (ex0, ey0, z), (rx0, ym, z + h), face=(-1, 0, 1))
            self.tri(m, (ex1, ey0, z), (ex1, ey1, z), (rx1, ym, z + h), face=(1, 0, 1))
            _ = hl
        elif gable:
            # gable walls sit on the wall line, not at the overhang
            gh = ((y1 - y0) / 2) * tanp + overhang * tanp
            self.tri(gable, (x0, y0, z), (x0, y1, z), (x0, ym, z + gh), face=(-1, 0, 0))
            self.tri(gable, (x1, y0, z), (x1, y1, z), (x1, ym, z + gh), face=(1, 0, 0))
        # underside (so the eaves are not see-through from below)
        self.quad(soffit, (ex0, ey0, z - 0.02), (ex1, ey0, z - 0.02), (ex1, ey1, z - 0.02), (ex0, ey1, z - 0.02), face=(0, 0, -1))
        # fascia
        for (p, q) in (((ex0, ey0), (ex1, ey0)), ((ex1, ey0), (ex1, ey1)), ((ex1, ey1), (ex0, ey1)), ((ex0, ey1), (ex0, ey0))):
            if kind == 'gable' and p[0] == q[0]:
                continue
            self.quad(soffit, (p[0], p[1], z - thick), (q[0], q[1], z - thick), (q[0], q[1], z + 0.01), (p[0], p[1], z + 0.01))
        if collide:
            self.collider_box(((ex0 + ex1) / 2, ym, z + 0.08), ((ex1 - ex0) / 2, W / 2, 0.1), name=name)
            if h > 1.2:
                self.collider_box(((rx0 + rx1) / 2, ym, z + h / 2), (max(0.3, (rx1 - rx0) / 2), W / 5, h / 2), name=name + '_ridge')
        return z + h

    def stairs(self, m, start, direction, width, rise, steps, run=0.28, collide=True, name='stair', closed=True):
        """Straight flight starting at `start` (x, y, z = bottom landing level), climbing `rise` metres in
        `steps` steps towards `direction` (degrees). The collider is a smooth ramp, so walking feels right.
        Returns the top point (x, y, z)."""
        h = rise / steps
        with self.at(start, direction):
            for i in range(steps):
                z0 = 0.0 if closed else i * h
                self.box(m, (i * run, -width / 2, z0), ((i + 1) * run, width / 2, (i + 1) * h))
            if collide:
                self.collider_ramp((0, 0, 0), (steps * run, 0, rise), width, 0.24, name=name)
        d = math.radians(direction)
        return (start[0] + math.cos(d) * steps * run, start[1] + math.sin(d) * steps * run, start[2] + rise)

    def rail(self, m, pts, height=1.0, post_every=1.4, r=0.022, bars=2, collide=True, name='rail'):
        """Pipe railing along a 3D polyline `pts` (points at floor level)."""
        for k in range(len(pts) - 1):
            a, c = Vector(pts[k]), Vector(pts[k + 1])
            L = (c - a).length
            if L < 1e-4:
                continue
            up = Vector((0, 0, height))
            self.tube(m, a + up, c + up, r * 1.25)
            for bi in range(1, bars + 1):
                f = bi / (bars + 1)
                self.tube(m, a + up * f, c + up * f, r * 0.8)
            n = max(1, round(L / post_every))
            for i in range(n + 1):
                p = a.lerp(c, i / n)
                self.tube(m, p, p + up, r)
            if collide:
                mid = (a + c) / 2 + up / 2
                ang = math.degrees(math.atan2(c.y - a.y, c.x - a.x))
                slope = math.atan2(c.z - a.z, math.hypot(c.x - a.x, c.y - a.y))
                rot = rz(ang) @ Matrix.Rotation(-slope, 4, 'Y')
                self.collider_box(mid, (L / 2, 0.04, height / 2), rot=rot, name=name)

    def window(self, frame_m, glass_m, a, s, w, z0, z1, t=0.23, bars_m=None, mullions=1):
        """Glazing for a wall opening. a/b as for wall(): give the wall start point `a`, its direction via
        `self.at`, or simply call inside `with b.at((ax, ay, 0), wall_angle):` with a=(0, 0)."""
        ax, ay = a
        f = 0.05
        self.box(frame_m, (ax + s, ay - f / 2, z0), (ax + s + w, ay + f / 2, z0 + f))
        self.box(frame_m, (ax + s, ay - f / 2, z1 - f), (ax + s + w, ay + f / 2, z1))
        self.box(frame_m, (ax + s, ay - f / 2, z0), (ax + s + f, ay + f / 2, z1))
        self.box(frame_m, (ax + s + w - f, ay - f / 2, z0), (ax + s + w, ay + f / 2, z1))
        for i in range(1, mullions + 1):
            x = ax + s + w * i / (mullions + 1)
            self.box(frame_m, (x - f / 2, ay - f / 2, z0), (x + f / 2, ay + f / 2, z1))
        if glass_m:
            self.quad(glass_m, (ax + s, ay, z0), (ax + s + w, ay, z0), (ax + s + w, ay, z1), (ax + s, ay, z1))
        if bars_m:
            n = max(2, int((z1 - z0) / 0.14))
            for i in range(1, n):
                z = z0 + (z1 - z0) * i / n
                self.tube(bars_m, (ax + s, ay - t / 2 + 0.03, z), (ax + s + w, ay - t / 2 + 0.03, z), 0.008, 4)

    # ------------------------------------------------------------------ colliders and markers
    def _empty(self, name, matrix, props=None, display='PLAIN_AXES'):
        self.empties.append((name, self.stack[-1] @ matrix, self.cur, props or {}, display))

    def collider_box(self, centre, half, rot_z=0.0, rot=None, name='c'):
        """Invisible collision box. half = half extents (hx, hy, hz)."""
        R = rot if rot is not None else rz(rot_z)
        hx, hy, hz = (max(0.01, abs(v)) for v in half)
        M = Matrix.Translation(Vector(centre)) @ R @ Matrix.Diagonal((hx, hy, hz, 1.0))
        self._empty(self._uid(f'COL_box_{name}'), M, display='CUBE')
        self.ncol += 1

    def collider_ramp(self, a, b, width, thick=0.2, name='ramp'):
        """Sloped walkable box whose TOP surface runs from point a to point b (both on the centre line)."""
        A, B = Vector(a), Vector(b)
        d = B - A
        L = d.length
        ang = math.degrees(math.atan2(d.y, d.x))
        slope = math.atan2(d.z, math.hypot(d.x, d.y))
        R = rz(ang) @ Matrix.Rotation(-slope, 4, 'Y')
        centre = (A + B) / 2 + (R.to_3x3() @ Vector((0, 0, -thick / 2)))
        M = Matrix.Translation(centre) @ R @ Matrix.Diagonal((L / 2, width / 2, thick / 2, 1.0))
        self._empty(self._uid(f'COL_ramp_{name}'), M, display='CUBE')
        self.ncol += 1

    def collider_cyl(self, centre, radius, half_height, name='c'):
        M = Matrix.Translation(Vector(centre)) @ Matrix.Diagonal((radius, radius, half_height, 1.0))
        self._empty(self._uid(f'COL_cyl_{name}'), M, display='CUBE')
        self.ncol += 1

    def marker(self, type, name, loc, rot_z=0.0, scale=(1, 1, 1), **extras):
        """MK_<type>_<name>: a labelled point for the game (extras become custom properties)."""
        M = Matrix.Translation(Vector(loc)) @ rz(rot_z) @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        self._empty(f'MK_{type}_{name}', M, extras, 'ARROWS')

    def spawn(self, name, loc, look=0.0, **extras):
        """Where a character appears; `look` is the direction it faces (degrees)."""
        self.marker('spawn', name, loc, facing(look), **extras)

    def npc(self, name, loc, look=0.0, **extras):
        """A spot for a non-player character. extras: pose='stand'|'sit'|'counter', role='shopkeeper'|..."""
        self.marker('npc', name, loc, facing(look), **extras)

    def seat(self, name, loc, look=0.0, **extras):
        self.marker('seat', name, loc, facing(look), **extras)

    def sign(self, name, loc, look, text, w, h, **style):
        """Text board rendered by the game. loc = centre of the board; it is readable from the side `look`
        points to. style: fg, bg ('none' = cut-out letters), font ('sans'|'serif'|'mono'|'hand'), weight,
        border, lit (glows), double (two-sided), size, narrow (0.4..1: letters squeezed sideways, for tall
        condensed lettering), px (longest side of the drawing in pixels, default 900, up to 2048: raise it
        for one long line that must stay sharp), clear (metres in front of the board that the game keeps free of
        lamp posts, benches and bins). Use | for line breaks."""
        self.marker('sign', name, loc, facing(look), text=text, w=float(w), h=float(h), **style)

    def zone(self, name, lo, hi, **extras):
        """Interior volume (axis-aligned box lo..hi). While the player is inside: rain stops, the camera
        comes closer (cam=metres, 0 = first person), an optional label is shown (label='...')."""
        c = [(lo[i] + hi[i]) / 2 for i in range(3)]
        hlf = [abs(hi[i] - lo[i]) / 2 for i in range(3)]
        self.marker('zone', name, c, 0.0, scale=hlf, **extras)

    def light(self, name, loc, color='#FFE2B0', power=14.0, range=12.0, **extras):
        """A lamp position; the game lights the nearest few at night / indoors."""
        self.marker('light', name, loc, 0.0, color=color, power=float(power), range=float(range), **extras)

    def door(self, name, hinge, z0, width, height, along, m, thick=0.045, glass=None, **extras):
        """A swinging door leaf. hinge = (x, y) of the hinge, the closed leaf runs `width` metres towards
        `along` (degrees). extras: auto (default True: opens when the player comes near), open (degrees),
        swing (+1/-1 to force a direction, default away from the player), locked (True or a message), label."""
        with self.obj(f'DOOR_{name}', (hinge[0], hinge[1], z0), along, **extras):
            if glass:
                f = 0.09
                self.box(m, (0, -thick / 2, 0), (width, thick / 2, f))
                self.box(m, (0, -thick / 2, height - f), (width, thick / 2, height))
                self.box(m, (0, -thick / 2, f), (f, thick / 2, height - f))
                self.box(m, (width - f, -thick / 2, f), (width, thick / 2, height - f))
                self.quad(glass, (f, 0, f), (width - f, 0, f), (width - f, 0, height - f), (f, 0, height - f))
            else:
                self.box(m, (0, -thick / 2, 0), (width, thick / 2, height))

    def fan(self, name, loc, m_blade, m_body, radius=0.6, drop=0.35, speed=9.0):
        """Ceiling fan hanging from loc (the ceiling point). Spins in game."""
        x, y, z = loc
        self.cyl(m_body, (x, y), 0.012, z - drop, z, 6, cap=False)
        with self.obj(f'ANIM_spin_{name}', (x, y, z - drop), 0.0, speed=float(speed)):
            self.cyl(m_body, (0, 0), 0.09, -0.07, 0.0, 10)
            for k in range(3):
                with self.at((0, 0, 0), k * 120):
                    self.box(m_blade, (0.08, -0.055, -0.045), (radius, 0.055, -0.035))

    # ------------------------------------------------------------------ output
    def finish(self):
        """Create the Blender objects. Call once, before export()."""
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
        for o in self.objs:
            for mname, (verts, faces, uvs) in o.buckets.items():
                if not faces:
                    continue
                base = 'ROOT' if o is self.root else o.name
                me = bpy.data.meshes.new(f'{base}__{mname}')
                me.from_pydata(verts, [], faces)
                uvl = me.uv_layers.new(name='UVMap')
                flat = [c for uv in uvs for c in uv]
                uvl.data.foreach_set('uv', flat)
                me.materials.append(self.mats[mname])
                me.validate(clean_customdata=False)
                me.update()
                ob = bpy.data.objects.new(f'{base}__{mname}', me)
                col.objects.link(ob)
                if o is not self.root:
                    ob.parent = o.bobj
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

    def export(self, path):
        """Write the GLB (and print a short summary)."""
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False,
                                  export_extras=True, export_cameras=False, export_lights=False,
                                  export_animations=False, export_texcoords=True, export_normals=True)
        nmesh = sum(1 for o in bpy.data.objects if o.type == 'MESH')
        size = os.path.getsize(path) / 1e6
        print(f'[bgr] {self.name}: {self.ntri} tris, {nmesh} meshes (draw calls), {len(self.mats)} materials, '
              f'{self.ncol} colliders, {len(self.empties) - self.ncol} markers -> {path} ({size:.2f} MB)')

    def save_blend(self, path):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(path))


def load_footprint(hero_id):
    """Footprint written by tools/footprint.py: outline of the real building in the model's local frame."""
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'footprints', f'{hero_id}.json')
    return json.load(open(p))


def preview(path, cam=(40, -40, 30), look=(0, 0, 3), res=(1280, 800), ortho=None):
    """Quick look at the model in Blender itself (workbench render, a second or two). Optional: prefer
    in-game screenshots (node tests/shot.mjs) for anything about colour or light."""
    scn = bpy.context.scene
    cd = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cd); scn.collection.objects.link(co)
    co.location = cam
    d = Vector(look) - Vector(cam)
    co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    if ortho:
        cd.type = 'ORTHO'; cd.ortho_scale = ortho
    cd.clip_end = 3000
    scn.camera = co
    scn.render.engine = 'BLENDER_WORKBENCH'
    scn.display.shading.light = 'STUDIO'
    scn.display.shading.color_type = 'MATERIAL'
    scn.display.shading.show_shadows = True
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(co)
