"""ah_hostel: the A-side hostel of BITS Goa (AH-1 .. AH-6 share this plan), with the full interior of AH-2.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/ah_hostel.py

Plan (local metres, +X = long axis, +Y = the A-Mess side, origin = centre of the OSM rectangle), as the owner, who
lived there, corrected it with an annotated satellite picture of AH-1:
  * a ring of wings around ONE open courtyard (x -21.5..21.5): the "QT" badminton court in its west half, the
    single-storey common room beside the path that runs from the entrance passage to the far long wing
  * long wings (top y>0, bottom y<0): rooms on the outside, corridor open to the courtyard, all the way along
  * end wings (|x| 21.5..31.3): closed corridor with rooms on both sides, and in the middle of the courtyard side
    the stair hall (|y| < 1.7), which juts 1.6 m into the courtyard and serves every floor
  * four square, flat-topped corner towers: a washroom on every floor, straight off the corridor corner, a water
    cooler beside each entrance, the water tanks on the roof
  * ground floor +0.45, floors every 3.15 m, eaves at 9.9 m
Room numbers: floor digit (1 = ground) + two digits: 01-08 left wing outside, 09-25 top wing (west to east),
26-33 right wing outside, 34-50 bottom wing, 51-57 left wing courtyard side, 58-64 right wing courtyard side.
The stair halls stand where 54 and 61 would be, so those two numbers do not exist on any floor.
Room 217 (the player's) is top wing slot 8, first floor, next to the main entrance.

Everything outside INT_ groups is the shell that the instanced copies (AH-1, 3, 4, 5, 6) also get.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *

HERE = os.path.dirname(os.path.abspath(__file__))
random.seed(217)


class HB(Builder):
    """Builder with vertex colours: materials made with vmat() are white and take the colour set with
    col() per face (or per vertex with vpoly), so dozens of coloured things cost one draw call."""

    def __init__(self, name):
        super().__init__(name)
        self.vcm = set()
        self.cc = (1.0, 1.0, 1.0, 1.0)

    def vmat(self, name, **kw):
        self.mat(name, '#FFFFFF', **kw)
        self.vcm.add(name)
        return name

    def col(self, c):
        self.cc = hex_rgb(c) if isinstance(c, str) else c
        return self

    def poly(self, m, pts, uv=None, face=None, cols=None):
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
            # the base class may have reversed the winding: match colours to vertices by position
            M = self.stack[-1]
            P = [tuple(round(v, 5) for v in (M @ Vector(p))) for p in pts]
            look = {P[i]: cols[i] for i in range(len(P))}
            for v in bucket[0][n0:]:
                c = look.get(tuple(round(x, 5) for x in v), self.cc)
                store.append(hex_rgb(c) if isinstance(c, str) else c)

    def finish(self):
        super().finish()
        for o in self.objs:
            for mname, cols in getattr(o, 'vc', {}).items():
                base = 'ROOT' if o is self.root else o.name
                me = bpy.data.meshes.get(f'{base}__{mname}')
                if me is None:
                    continue
                assert len(me.vertices) == len(cols), (me.name, len(me.vertices), len(cols))
                attr = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
                attr.data.foreach_set('color', [c for col in cols for c in col])
                me.color_attributes.active_color = attr
                me.color_attributes.render_color_index = 0

    def export(self, path):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False,
                                  export_extras=True, export_cameras=False, export_lights=False,
                                  export_animations=False, export_texcoords=True, export_normals=True,
                                  export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                                  export_active_vertex_color_when_no_material=True)
        nmesh = sum(1 for o in bpy.data.objects if o.type == 'MESH')
        nint = sum(1 for o in bpy.data.objects if o.type == 'MESH' and not o.name.startswith('ROOT'))
        print(f'[bgr] {self.name}: {self.ntri} tris, {nmesh} meshes ({nmesh - nint} exterior + {nint} in groups), '
              f'{len(self.mats)} materials, {self.ncol} colliders, {len(self.empties) - self.ncol} markers '
              f'-> {path} ({os.path.getsize(path) / 1e6:.2f} MB)')


reset()
b = HB('ah_hostel')

# ------------------------------------------------------------------------------------------ materials
WALLC = '#F1E0BC'
CREAM = b.mat('plaster_cream', WALLC)
WHITE = b.mat('plaster_white', '#EFE6D0')                 # room and washroom walls
PV = b.vmat('plaster_vc')                                 # streaks, bands, painted bits
TILE = b.mat('rooftile_terracotta', '#C8694A', two_sided=True)
TILEP = b.mat('rooftile_pale', '#DACDAE', two_sided=True)  # the pale common-room roof
CONC = b.mat('concrete_grey', '#A9A498')
STONE = b.mat('stone_floor', '#666A60', rough=0.32)        # dark grey-green polished slabs
RAIL = b.mat('metal_rail', 'rail_green', rough=0.45)
GRILL = b.mat('metal_grill', '#E4DCC4', rough=0.5)
WIN = b.mat('pane_dark', '#2B3238', rough=0.25)
NWIN = b.mat('night_window', '#7C6646', emit=3.2)        # a drawn curtain by day, lit at night
VX = b.vmat('paint_vc', rough=0.7)                        # doors, louvres, tanks, small coloured things
FAB = b.vmat('fabric_vc', two_sided=True)                 # clothes, curtains, bedding
WOODV = b.vmat('wood_vc', rough=0.6)
GRASS = b.mat('grass_court', '#7C9347')
NTUBE = b.mat('night_tube', 'tube', emit=2.2)
GLASS = b.mat('glass_pane', 'glass', alpha=0.28, two_sided=True)
TILEW = b.mat('tile_white', '#E8E8E2', rough=0.25)
TILET = b.mat('tile_tan', '#B9A37F', rough=0.4)
MIRROR = b.mat('mirror_silver', '#C9D3D6', rough=0.08, metal=0.9)
ETUBE = b.mat('emit_tube217', 'tube', emit=2.4)
ETB = b.mat('emit_tube', 'tube', emit=2.2)
DOORM = b.mat('door_leaf', '#E2D8BC', rough=0.6)
FANM = b.mat('metal_fan', '#E9E4D4', rough=0.5)
ESCR = b.mat('emit_screen', '#3E6FB8', emit=0.55)

# ------------------------------------------------------------------------------------------ dimensions
F = [0.45, 3.60, 6.75]          # floor levels
H = 3.15                        # floor to floor
EAVE = 9.90
ZB = -1.2                       # how far the plinth goes below the pad (sloping sites)
SL = 0.15                       # slab thickness
XO, YO = 31.3, 17.0             # outer faces of the end wings / long wings
CX = (-21.5, 21.5)               # the courtyard, x range
CY = 10.6                       # courtyards span y -CY..CY
RY0, RY1 = 13.27, 16.77         # long-wing rooms (interior), |y|
CW = 13.155                     # corridor wall centre, |y|
CORR = (10.75, 13.04)           # open corridor, |y|
N_TOP = 17
SX0 = -25.2
PITCH = 50.4 / N_TOP
PX0, PX1 = -4.33, -1.60         # entrance passage (slot 7), clear width
TX0, TX1, TY0, TY1 = 25.5, 33.3, 11.5, 18.8   # corner towers (|x|, |y|)
TTOP = 11.0
HX0, HX1, HY0, HY1 = 27.57, 33.07, 11.73, 18.57   # washroom inside a tower (|x|, |y|)
ECW = 27.455                    # end-wing corridor wall (outer rooms side), |x|
ECI = 25.125                    # end-wing corridor wall (courtyard rooms side), |x|
ECORR = (25.2, 27.34)           # end-wing corridor, |x|
# stair halls, one in the middle of each end wing (|x|, |y|): the corridor side is open, the flights climb towards
# the courtyard, the half landings are in the part that juts out
SHY = 1.465                     # half the clear width
SHT = 0.23                      # side and end walls
SHX = 24.0                      # where the flights start: the landing is between here and the corridor
STEPS, RUN = 9, 0.28
SHL = SHX - STEPS * RUN         # 21.48: the half landing starts
SHE = 20.10                     # inside face of the end wall
SLOT217 = 8
R217 = (SX0 + SLOT217 * PITCH + 0.075, SX0 + (SLOT217 + 1) * PITCH - 0.075)   # room 217 interior x range


def slot_x(k):
    return SX0 + k * PITCH


def hbox(m, x0, y0, x1, y1, z0, z1, collide=False, name='w', **kw):
    b.box(m, (x0, y0, z0), (x1, y1, z1), collide=collide, name=name, **kw)


def wall_x(m, x0, x1, yc, t, z0, z1, holes=(), collide=True, name='w'):
    """Wall along X centred on y = yc. holes: (xa, xb, za, zb) rectangles (must not overlap in x)."""
    cur = x0
    for (xa, xb, za, zb) in sorted(holes):
        if xa > cur:
            hbox(m, cur, yc - t / 2, xa, yc + t / 2, z0, z1, collide, name)
        if za > z0:
            hbox(m, xa, yc - t / 2, xb, yc + t / 2, z0, za, collide, name)
        if zb < z1:
            hbox(m, xa, yc - t / 2, xb, yc + t / 2, zb, z1, collide, name)
        cur = xb
    if cur < x1:
        hbox(m, cur, yc - t / 2, x1, yc + t / 2, z0, z1, collide, name)


def wall_y(m, y0, y1, xc, t, z0, z1, holes=(), collide=True, name='w'):
    """Wall along Y centred on x = xc. holes: (ya, yb, za, zb)."""
    cur = y0
    for (ya, yb, za, zb) in sorted(holes):
        if ya > cur:
            hbox(m, xc - t / 2, cur, xc + t / 2, ya, z0, z1, collide, name)
        if za > z0:
            hbox(m, xc - t / 2, ya, xc + t / 2, yb, z0, za, collide, name)
        if zb < z1:
            hbox(m, xc - t / 2, ya, xc + t / 2, yb, zb, z1, collide, name)
        cur = yb
    if cur < y1:
        hbox(m, xc - t / 2, cur, xc + t / 2, y1, z0, z1, collide, name)


SIGNS = ((1, 1), (1, -1), (-1, 1), (-1, -1))


def rng(a, c):
    return (min(a, c), max(a, c))


# ==SHELL==
def qbox(m, sx, sy, ax0, ay0, ax1, ay1, z0, z1, collide=True, name='t', **kw):
    """Box given in the (+x, +y) quadrant, mirrored into quadrant (sx, sy)."""
    x = rng(sx * ax0, sx * ax1)
    y = rng(sy * ay0, sy * ay1)
    hbox(m, x[0], y[0], x[1], y[1], z0, z1, collide, name, **kw)


def floor_slabs(z0, z1, top, well=False):
    """All floors at one level. well: leave the stairwells open (the upper floors)."""
    for sy in (1, -1):
        y = rng(sy * TY0, sy * YO)
        hbox(CREAM, -TX0, y[0], TX0, y[1], z0, z1, True, 'slab', top=top)
        y = rng(sy * CY, sy * TY0)
        for (x0, x1) in ((CX[0], 0.0), (0.0, CX[1])):
            hbox(CREAM, x0, y[0], x1, y[1], z0, z1, True, 'slab', top=top, skip='X' if x1 == 0 else 'x')
    for sx in (1, -1):
        if well:
            x = rng(sx * SHX, sx * XO)
            hbox(CREAM, x[0], -TY0, x[1], TY0, z0, z1, True, 'slab', top=top)
            for sy in (1, -1):
                qbox(CREAM, sx, sy, 21.5, SHY, SHX, TY0, z0, z1, True, 'slab', top=top)
        else:
            x = rng(sx * 21.5, sx * XO)
            hbox(CREAM, x[0], -TY0, x[1], TY0, z0, z1, True, 'slab', top=top)
            x = rng(sx * (SHE - SHT), sx * 21.5)
            hbox(CREAM, x[0], -SHY - SHT, x[1], SHY + SHT, z0, z1, True, 'slab', top=top)
    for sx, sy in SIGNS:
        qbox(CREAM, sx, sy, TX0, TY0, HX0, RY0, z0, z1, True, 'slab', top=top)
        qbox(CREAM, sx, sy, HX0, HY0, HX1, HY1, z0, z1, True, 'slab', top=top)


floor_slabs(ZB, F[0], STONE)
floor_slabs(F[1] - SL, F[1], STONE, well=True)
floor_slabs(F[2] - SL, F[2], STONE, well=True)
floor_slabs(EAVE - SL, EAVE, CONC)

# courtyard ground
for (x0, x1) in ((CX[0], 0.0), (0.0, CX[1])):
    hbox(CONC, x0, -CY, x1, CY, ZB, 0.10, True, 'yard', top=GRASS)

WIN217 = (-0.6, 0.6, F[1] + 0.95, F[1] + 2.15)
DOOR217 = (R217[0] + 0.2, R217[0] + 1.1)
PASS = (PX0, PX1, F[0], F[0] + 2.6)

# ---- long wings
for sy in (1, -1):
    holes = [PASS] + ([WIN217] if sy == 1 else [])
    wall_x(CREAM, -TX0, TX0, sy * (YO - 0.115), 0.23, ZB, EAVE, holes, name='outer')
    holes = [PASS] + ([(DOOR217[0], DOOR217[1], F[1], F[1] + 2.1)] if sy == 1 else [])
    wall_x(CREAM, -HX0, HX0, sy * CW, 0.23, ZB, EAVE, holes, name='corr')
    y = rng(sy * RY0, sy * RY1)
    for xc in (slot_x(7), slot_x(8)):           # side walls of the entrance passage
        wall_y(CREAM, y[0], y[1], xc, 0.23, F[0], F[1] - SL, name='pass')
# room 217: its two partition walls belong to the shell, so nobody ever sees into a void
for xc in (slot_x(8), slot_x(9)):
    wall_y(WHITE, RY0, RY1, xc, 0.15, F[1], F[2] - SL, name='r217')

# ---- end wings
for sx in (1, -1):
    wall_y(CREAM, -TY0, TY0, sx * (XO - 0.115), 0.23, ZB, EAVE, name='outer')
    wall_y(CREAM, -HY0, HY0, sx * ECW, 0.23, ZB, EAVE, name='ecw')
    wall_y(CREAM, -CORR[0], CORR[0], sx * ECI, 0.15, ZB, EAVE, [(-SHY, SHY, F[0], EAVE - SL)], name='eci')
    for sy in (1, -1):
        qbox(CREAM, sx, sy, 21.5, SHY + SHT, 21.73, CORR[0], ZB, EAVE, True, 'yard')
        qbox(CREAM, sx, sy, 21.5, CY, ECORR[0], CORR[0], ZB, EAVE, True, 'iblk')

# ---- the stair halls in the middle of the end wings
for sx in (1, -1):
    for sy in (1, -1):                                                               # side walls
        qbox(CREAM, sx, sy, SHE - SHT, SHY, 25.05, SHY + SHT, ZB, EAVE, True, 'shall')
    # end wall towards the courtyard, with the two big open landing windows
    lw = [F[0] + H / 2 + 0.95, F[0] + H / 2 + 2.35, F[1] + H / 2 + 0.95, F[1] + H / 2 + 2.35]
    for sy in (1, -1):
        qbox(CREAM, sx, sy, SHE - SHT, 0.85, SHE, SHY, ZB, EAVE, True, 'shall')
    x = rng(sx * (SHE - SHT), sx * SHE)
    for (z0, z1) in ((ZB, lw[0]), (lw[1], lw[2]), (lw[3], EAVE)):
        hbox(CREAM, x[0], -0.85, x[1], 0.85, z0, z1, False)
    b.collider_box((sx * (SHE - SHT / 2), 0, (ZB + EAVE) / 2), (SHT / 2, 0.85, (EAVE - ZB) / 2), name='lwin')
    for z in (lw[0], lw[2]):                                                         # green bars across each opening
        for dz in (0.45, 0.9):
            b.tube(RAIL, (sx * (SHE - SHT / 2), -0.85, z + dz), (sx * (SHE - SHT / 2), 0.85, z + dz), 0.028, 5)
    ya, yb = -sx * (SHY - 0.675), sx * (SHY - 0.675)    # one flight goes up from the landing, the other arrives
    ga, gb = -sx * 0.055, sx * 0.055                    # the two rails beside the well
    inw, outw = (180, 0) if sx == 1 else (0, 180)
    for i in (0, 1):
        z = F[i]
        b.stairs(STONE, (sx * SHX, ya, z), inw, 1.35, H / 2, STEPS, RUN, closed=(i == 0), name='st')
        x = rng(sx * SHE, sx * SHL)
        hbox(CREAM, x[0], -SHY, x[1], SHY, z + H / 2 - SL, z + H / 2, True, 'land', top=STONE)
        b.stairs(STONE, (sx * SHL, yb, z + H / 2), outw, 1.35, H / 2, STEPS, RUN, closed=False, name='st')
        b.rail(RAIL, [(sx * SHX, ga, z), (sx * SHL, ga, z + H / 2)], 0.95, post_every=0.84, name='strail')
        b.rail(RAIL, [(sx * SHL, gb, z + H / 2), (sx * SHX, gb, z + H)], 0.95, post_every=0.84, name='strail')
        b.rail(RAIL, [(sx * SHL, ga, z + H / 2), (sx * SHL, gb, z + H / 2)], 0.95, post_every=2, name='strail')
    # ground floor: the space under the far flight is walled off; top floor: a guard where the next flight would be
    x, y = rng(sx * (SHX - 0.15), sx * SHX), rng(gb, sx * SHY)
    hbox(CREAM, x[0], y[0], x[1], y[1], F[0], F[0] + 2.2, True, 'under')
    b.rail(RAIL, [(sx * SHX, -sx * SHY, F[2]), (sx * SHX, 0.0, F[2])], 1.0, post_every=0.7, name='guard')
    b.collider_box((sx * SHX, -sx * SHY / 2, F[2] + 1.5), (0.05, SHY / 2, 1.5), name='guard')

# ---- corner towers: a washroom on every floor, its doorway in the corner where the two corridors meet
WD = (HY0, 13.04, 2.15)             # the doorway: |y| range and head (its jambs are the ends of the corridor walls)
for sx, sy in SIGNS:
    qbox(CREAM, sx, sy, TX1 - 0.23, TY0, TX1, TY1, ZB, TTOP)                       # outer face across the wing end
    qbox(CREAM, sx, sy, TX0, TY1 - 0.23, TX1 - 0.23, TY1, ZB, TTOP)                # outer face along the wing
    qbox(CREAM, sx, sy, HX0, TY0, TX1 - 0.23, HY0, ZB, TTOP)                       # wall towards the end wing
    qbox(CREAM, sx, sy, TX0, RY0, TX0 + 0.23, TY1 - 0.23, ZB, TTOP)                # pipe shaft: wall towards the long wing
    qbox(CREAM, sx, sy, 27.34, RY0, HX0, HY1, ZB, TTOP)                            # washroom | pipe shaft
    for i in range(3):                                                             # over the doorway
        qbox(CREAM, sx, sy, 27.34, WD[0], HX0, WD[1], F[i] + WD[2], F[i + 1] - SL if i < 2 else TTOP, True, 'lintel')
    qbox(CREAM, sx, sy, TX0 + 0.23, RY0, 27.34, RY0 + 0.01, EAVE, TTOP, False)     # shaft top face seen over the roof
    # flat roof, parapet and water tanks
    qbox(CONC, sx, sy, TX0, TY0, TX1, TY1, TTOP - 0.15, TTOP)
    for (a0, c0, a1, c1) in ((TX0, TY0, TX1, TY0 + 0.14), (TX0, TY1 - 0.14, TX1, TY1), (TX0, TY0, TX0 + 0.14, TY1), (TX1 - 0.14, TY0, TX1, TY1)):
        qbox(CREAM, sx, sy, a0, c0, a1, c1, TTOP, TTOP + 0.4, False)
    b.col('tank_black')
    b.cyl(VX, (sx * 29.6, sy * 15.2), 0.8, TTOP, TTOP + 1.35, 14)
    b.cyl(VX, (sx * 29.6, sy * 15.2), 0.22, TTOP + 1.35, TTOP + 1.45, 8)
    b.cyl(VX, (sx * 27.6, sy * 13.4), 0.6, TTOP, TTOP + 1.1, 12)

# ---- roofs: short stepped runs of terracotta tile on the wings, flat concrete over the stair halls and on the towers
RAISE = 0.55
for sy in (1, -1):
    y = rng(sy * CY, sy * YO)
    for k, (x0, x1) in enumerate(((-TX0, -8.5), (-8.5, 8.5), (8.5, TX0))):
        up = RAISE if k == 1 else 0.0
        if up:
            hbox(CREAM, x0, y[0], x1, y[1], EAVE, EAVE + up, False)
        b.roof(TILE, x0, y[0], x1, y[1], EAVE + up, pitch=22, overhang=0.55, kind='gable', ridge='x', gable=CREAM, collide=False)
COPE = 0.16


def coping(x0, x1, y0, y1, z, pitch=22, overhang=0.55, up=0.12):
    """White gable wall standing a hand above the tiles, across a wing (the pale lines of the satellite picture)."""
    ex0, ex1, xm = x0 - overhang, x1 + overhang, (x0 + x1) / 2
    zr = z + (ex1 - ex0) / 2 * math.tan(math.radians(pitch)) + up
    prof = [(ex0, z - 0.14), (ex1, z - 0.14), (ex1, z + up), (xm, zr), (ex0, z + up)]
    for (y, f) in ((y0, -1), (y1, 1)):
        b.poly(CREAM, [(px, y, pz) for (px, pz) in prof], face=(0, f, 0))
    for (p, q, f) in ((prof[4], prof[3], (-1, 0, 2)), (prof[3], prof[2], (1, 0, 2)), (prof[0], prof[4], (-1, 0, 0)), (prof[2], prof[1], (1, 0, 0))):
        b.quad(CREAM, (p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1]), (p[0], y1, p[1]), face=f)


SHO = SHY + SHT
for sx in (1, -1):
    x = rng(sx * 21.5, sx * XO)
    for k, (y0, y1) in enumerate(((-TY0, -SHO), (SHO, TY0))):
        up = RAISE if (k == 0) == (sx == 1) else 0.0
        if up:
            hbox(CREAM, x[0], y0, x[1], y1, EAVE, EAVE + up, False)
        c0, c1 = (y1 - COPE, y1) if k == 0 else (y0, y0 + COPE)
        r0, r1 = (y0, c0 - 0.55) if k == 0 else (c1 + 0.55, y1)
        b.roof(TILE, x[0], r0, x[1], r1, EAVE + up, pitch=22, overhang=0.55, kind='gable', ridge='y', gable=CREAM, collide=False)
        coping(x[0], x[1], c0, c1, EAVE + up)
    # the flat strip over the stair hall, right across the wing, with a low parapet at both ends
    hbox(CREAM, *rng(sx * (SHE - SHT), sx * XO)[:1], -SHO, rng(sx * (SHE - SHT), sx * XO)[1], SHO, EAVE, EAVE + 0.3, False, top=CONC)
    for (a0, a1) in ((SHE - SHT, SHE - SHT + 0.14), (XO - 0.14, XO)):
        x2 = rng(sx * a0, sx * a1)
        hbox(CREAM, x2[0], -SHO, x2[1], SHO, EAVE + 0.3, EAVE + 0.75, False)
    for sy in (1, -1):
        qbox(CREAM, sx, sy, SHE - SHT + 0.14, SHO - 0.14, 21.5, SHO, EAVE + 0.3, EAVE + 0.75, False)
# ==FACADE==
C_WALL = hex_rgb(WALLC)
C_STREAK = hex_rgb('#A9A18B')
C_BAND = '#B4634A'
PLATES = []     # (number, local matrix info) for the report


def streak(x0, x1, z_top, drop, strength=1.0, y=-0.02):
    """Monsoon streak below a ledge: darker at the top, fading into the wall colour (kept subtle)."""
    k = 0.34 * strength
    top = tuple(C_WALL[i] * (1 - k) + C_STREAK[i] * k for i in range(3)) + (1.0,)
    b.poly(PV, [(x0, y, z_top - drop), (x1, y, z_top - drop), (x1, y, z_top), (x0, y, z_top)], face=(0, -1, 0),
           cols=[C_WALL, C_WALL, top, top])


def window(w=1.15, h=1.2, sill=0.95, lit=False, shade=True, bars=6, pane=True):
    """Small boxed window with a concrete sunshade and a steel grill. Local frame: wall face at y = 0, looking -y."""
    x0, x1, z0, z1 = -w / 2, w / 2, sill, sill + h
    d, t = 0.14, 0.08
    b.box(CREAM, (x0 - t, -d, z0 - t), (x1 + t, 0, z0), skip='Y')
    b.box(CREAM, (x0 - t, -d, z1), (x1 + t, 0, z1 + t), skip='Y')
    b.box(CREAM, (x0 - t, -d, z0), (x0, 0, z1), skip='YzZ')
    b.box(CREAM, (x1, -d, z0), (x1 + t, 0, z1), skip='YzZ')
    if pane:
        b.quad(NWIN if lit else WIN, (x0, -0.02, z0), (x1, -0.02, z0), (x1, -0.02, z1), (x0, -0.02, z1), face=(0, -1, 0))
    for i in range(1, bars + 1):
        z = z0 + h * i / (bars + 1)
        b.box(GRILL, (x0, -0.085, z - 0.011), (x1, -0.065, z + 0.011), skip='xXY')
    b.box(GRILL, (-0.013, -0.09, z0), (0.013, -0.07, z1), skip='zZY')
    if shade:
        b.box(CREAM, (x0 - 0.22, -0.5, z1 + 0.17), (x1 + 0.22, 0, z1 + 0.25), skip='Y')
        streak(x0 - 0.2, x1 + 0.2, z0 - t, 0.85, random.uniform(0.5, 1.0))


def louvre(w=0.8, h=0.45, sill=2.12, lit=False):
    """Small high louvred window of a washroom. Local frame as window()."""
    x0, x1, z0, z1 = -w / 2, w / 2, sill, sill + h
    t, d = 0.07, 0.1
    b.box(CREAM, (x0 - t, -d, z0 - t), (x1 + t, 0, z0), skip='Y')
    b.box(CREAM, (x0 - t, -d - 0.12, z1), (x1 + t, 0, z1 + t), skip='Y')
    b.box(CREAM, (x0 - t, -d, z0), (x0, 0, z1), skip='YzZ')
    b.box(CREAM, (x1, -d, z0), (x1 + t, 0, z1), skip='YzZ')
    b.quad(NWIN if lit else WIN, (x0, -0.012, z0), (x1, -0.012, z0), (x1, -0.012, z1), (x0, -0.012, z1), face=(0, -1, 0))
    for k in range(3):
        z = z0 + h * k / 3
        b.quad(GRILL, (x0, -0.085, z + 0.015), (x1, -0.085, z + 0.015), (x1, -0.03, z + h / 3), (x0, -0.03, z + h / 3), face=(0, -1, 1))
    streak(x0 - 0.1, x1 + 0.1, z0 - t, 0.8, random.uniform(0.6, 1.1))


def balcony(lit=False):
    """Small balcony: slab, terracotta-fronted parapet, green pipe rail, a door and a narrow window behind."""
    w, d = 1.25, 0.95
    b.box(CREAM, (-w, -d, -0.14), (w, 0, 0), skip='Y')
    b.col(C_BAND)
    b.box(PV, (-w, -d, 0), (w, -d + 0.1, 0.62), skip='z')
    b.box(CREAM, (-w, -d + 0.1, 0), (-w + 0.1, 0, 0.62), skip='zY')
    b.box(CREAM, (w - 0.1, -d + 0.1, 0), (w, 0, 0.62), skip='zY')
    b.rail(RAIL, [(-w + 0.05, -0.05, 0.62), (-w + 0.05, -d + 0.05, 0.62), (w - 0.05, -d + 0.05, 0.62), (w - 0.05, -0.05, 0.62)],
           height=0.36, post_every=1.2, r=0.024, bars=0, collide=False)
    # door (with a dark pane) and the side window
    b.col('#D9CFB2')
    b.box(VX, (-0.95, -0.03, 0), (-0.15, 0, 2.1), skip='Yz')
    b.quad(NWIN if lit else WIN, (-0.85, -0.035, 1.1), (-0.25, -0.035, 1.1), (-0.25, -0.035, 1.95), (-0.85, -0.035, 1.95), face=(0, -1, 0))
    b.quad(NWIN if lit else WIN, (0.2, -0.02, 0.95), (0.95, -0.02, 0.95), (0.95, -0.02, 2.1), (0.2, -0.02, 2.1), face=(0, -1, 0))
    for i in range(1, 6):
        z = 0.95 + 1.15 * i / 6
        b.box(GRILL, (0.2, -0.06, z - 0.011), (0.95, -0.04, z + 0.011), skip='xXY')
    b.box(CREAM, (-w - 0.1, -d - 0.1, 2.32), (w + 0.1, 0, 2.4), skip='Y')
    streak(-w, w, -0.14, 0.7, random.uniform(0.5, 1.0), y=-0.02)


def door(num, plate=True, vent=True):
    """Closed room door seen from the corridor: frame, cream leaf, louvred ventilator, latch. Local frame as window()."""
    b.col('#CDBF9C')
    b.box(VX, (-0.52, -0.018, 0), (0.52, 0, 2.66 if vent else 2.17), skip='Yz')
    b.col('#E2D8BC')
    b.box(VX, (-0.45, -0.04, 0.01), (0.45, -0.018, 2.1), skip='Yz')
    b.col('#8C8C86')
    b.box(VX, (0.3, -0.06, 1.02), (0.4, -0.04, 1.1), skip='Y')
    if vent:
        b.col('#4B4A44')
        b.box(VX, (-0.45, -0.03, 2.16), (0.45, -0.018, 2.6), skip='Yz')
        b.col('#8A8678')
        for i in range(4):
            z = 2.2 + i * 0.1
            b.quad(VX, (-0.43, -0.032, z), (0.43, -0.032, z), (0.43, -0.05, z + 0.055), (-0.43, -0.05, z + 0.055), face=(0, -1, 1))
    if plate and num:
        b.marker('plate', str(num), (0.74, -0.012, 1.62), 0.0, text=str(num), w=0.2, h=0.125)
        PLATES.append(num)


# which windows glow at night (fixed pattern, about two in five)
def is_lit(*key):
    return (hash(key) * 2654435761 % 100) < 40


# ---- long wings: windows / balconies outside, doors on the corridor
BALC_SLOTS = (2, 3, 13, 14)
for sy in (1, -1):
    out_ang = 180 if sy == 1 else 0          # outside faces away from the courtyard
    in_ang = 0 if sy == 1 else 180
    for k in range(N_TOP):
        xc = slot_x(k) + PITCH / 2
        for i in range(3):
            if i == 0 and k == 7:
                continue                                      # the entrance passage
            mine = (sy == 1 and k == SLOT217 and i == 1)
            num = (i + 1) * 100 + (9 + k if sy == 1 else 34 + (N_TOP - 1 - k))
            if not mine:
                with b.at((xc, sy * YO, F[i]), out_ang):
                    if k in BALC_SLOTS and i >= 1:
                        balcony(is_lit(sy, k, i))
                    else:
                        window(lit=is_lit(sy, k, i))
                dx = slot_x(k) + 0.725 if sy == 1 else slot_x(k + 1) - 0.725
                with b.at((dx, sy * CORR[1], F[i]), in_ang):
                    door(num)

# ---- end wings: outside rooms, courtyard-side rooms (with balconies upstairs), doors on the closed corridor
NE, NI = 8, 7
PE, PI = 2 * TY0 / NE, 2 * CY / NI
for sx in (1, -1):
    oa = 90 if sx == 1 else -90
    for j in range(NE):
        yc = -TY0 + (j + 0.5) * PE
        for i in range(3):
            num = (i + 1) * 100 + (1 + j if sx == -1 else 26 + (NE - 1 - j))
            with b.at((sx * XO, yc, F[i]), oa):
                window(lit=is_lit(sx, j, i, 'e'))
            with b.at((sx * ECORR[1], yc - sx * 0.6, F[i]), -oa):
                door(num)
    for j in range(NI):
        if j == NI // 2:
            continue                                          # the stair hall (no rooms 54 and 61)
        yc = -CY + (j + 0.5) * PI
        for i in range(3):
            num = (i + 1) * 100 + (51 + j if sx == -1 else 58 + j)
            with b.at((sx * 21.5, yc, F[i]), -oa):
                if i >= 1 and j % 2 == 1:
                    balcony(is_lit(sx, j, i, 'i'))
                else:
                    window(lit=is_lit(sx, j, i, 'i'))
            with b.at((sx * ECORR[0], yc + sx * 0.6, F[i]), oa):
                door(num)
    # closed corridor: darker cream band on the lower part of both walls, tube lights on the ceiling
    b.col('#E4D4A8')
    for i in range(3):
        for xw, fx, spans in ((sx * (ECORR[1] - 0.012), -sx, ((-HY0, HY0),)), (sx * (ECORR[0] + 0.012), sx, ((-CORR[0], -SHY), (SHY, CORR[0])))):
            for (y0, y1) in spans:
                b.poly(PV, [(xw, y0, F[i]), (xw, y1, F[i]), (xw, y1, F[i] + 1.15), (xw, y0, F[i] + 1.15)], face=(fx, 0, 0))
        zt = F[i] + H - SL
        for ty in (-7.6, 0.0, 7.6):
            b.box(NTUBE, (sx * 26.27 - 0.03, ty - 0.6, zt - 0.07), (sx * 26.27 + 0.03, ty + 0.6, zt - 0.02))

# ---- towers: the small high louvres of the washrooms (at the same places as the frosted ones inside)
LOUV_Y, LOUV_X = (13.4, 15.15, 16.9), (28.9, 31.0)
for sx, sy in SIGNS:
    for i in range(3):
        for ty in LOUV_Y:
            with b.at((sx * TX1, sy * ty, F[i]), 90 if sx == 1 else -90):
                louvre(lit=is_lit(sx, sy, i, int(ty * 10)))
        for tx in LOUV_X:
            with b.at((sx * tx, sy * TY1, F[i]), 180 if sy == 1 else 0):
                louvre(lit=is_lit(sx, sy, i, int(tx * 10)))
for sx in (1, -1):                      # streaks below the open landing windows of the stair halls
    for z in (F[0] + H / 2 + 0.95, F[1] + H / 2 + 0.95):
        with b.at((sx * (SHE - SHT), 0, 0), -90 if sx == 1 else 90):
            streak(-0.85, 0.85, z, 1.0, 0.8)

# ---- red-brown band along the outer faces of the wings (the tiled string course of the photos)
b.col(C_BAND)
for sy in (1, -1):
    y = rng(sy * YO, sy * (YO + 0.05))
    b.box(PV, (-TX0, y[0], F[2] - 0.38), (TX0, y[1], F[2] - 0.1))
for sx in (1, -1):
    x = rng(sx * XO, sx * (XO + 0.05))
    b.box(PV, (x[0], -TY0, F[2] - 0.38), (x[1], TY0, F[2] - 0.1))

# ---- corridors open to the courtyards: columns, half wall, green pipe rail
COLS_X = (-21.35, -17.0, -12.5, -8.4, -4.75, -1.2, 3.6, 8.1, 12.6, 17.1, 21.35)
GAP_A, GAP_B = (-15.75, -13.75), (9.0, 11.0)     # the ways down to the courtyard on the ground floor, ...
GAP_P = (PX0, PX1)                               # ... and the one straight out of the entrance passage


def parapet(p0, p1, i, axis):
    """Half wall with a pipe rail between plan points p0 and p1 on floor i; the collider is full height."""
    (x0, y0), (x1, y1) = p0, p1
    z = F[i]
    if axis == 'x':
        hbox(CREAM, x0, y0, x1, y1, z, z + 0.8, False)
        yc = (y0 + y1) / 2
        b.rail(RAIL, [(x0 + 0.1, yc, z + 0.8), (x1 - 0.1, yc, z + 0.8)], height=0.26, post_every=1.48, r=0.026, bars=0, collide=False)
        streak_side = None
    else:
        hbox(CREAM, x0, y0, x1, y1, z, z + 0.8, False)
        xc = (x0 + x1) / 2
        b.rail(RAIL, [(xc, y0 + 0.1, z + 0.8), (xc, y1 - 0.1, z + 0.8)], height=0.26, post_every=1.48, r=0.026, bars=0, collide=False)
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, z + (H - SL) / 2), ((x1 - x0) / 2, (y1 - y0) / 2, (H - SL) / 2), name='parapet')


for sy in (1, -1):
    y = rng(sy * CY, sy * (CY + 0.15))
    for x in COLS_X:
        b.column(CREAM, x, sy * (CY + 0.075), 0.1, EAVE - SL, 0.3)
    for i in range(3):
        runs = [(CX[0], 0.0), (0.0, CX[1])]
        if i == 0:
            runs = [(CX[0], GAP_A[0]), (GAP_A[1], GAP_P[0]), (GAP_P[1], GAP_B[0]), (GAP_B[1], CX[1])]
        for (x0, x1) in runs:
            parapet((x0, y[0]), (x1, y[1]), i, 'x')
        # courtyard face of the slab edge: a streak under every floor
        with b.at((0, sy * CY, 0), 180 if sy == 1 else 0):
            streak(CX[0], CX[1], F[i] - 0.02, 0.5, 0.7)
        zt = F[i] + H - SL
        for k in (1, 4, 10, 13, 16):
            xc = slot_x(k) + PITCH / 2
            b.box(NTUBE, (xc - 0.6, sy * 11.9 - 0.03, zt - 0.07), (xc + 0.6, sy * 11.9 + 0.03, zt - 0.02))
    for gap in (GAP_A, GAP_P, GAP_B):
        b.stairs(CONC, ((gap[0] + gap[1]) / 2, sy * (CY - 0.6), 0.10), 90 * sy, gap[1] - gap[0], F[0] - 0.10, 2, 0.3, name='yardstep')

# ---- the two entrances (the passage runs right through the hostel at x = -3)
PXC = (PX0 + PX1) / 2
for sy in (1, -1):
    y = rng(sy * YO, sy * 20.2)
    hbox(CONC, -5.4, y[0], -0.5, y[1], ZB, F[0], True, 'porch', top=STONE)
    for px in (-5.22, -0.68):
        b.column(CREAM, px, sy * 20.0, ZB, 3.25, 0.34)
    hbox(CREAM, -5.4, sy * 20.0 - 0.17, -0.5, sy * 20.0 + 0.17, 3.0, 3.25, False)
    b.roof(TILE, -5.4, y[0], -0.5, y[1], 3.25, pitch=20, overhang=0.35, kind='gable', ridge='y', gable=CREAM, collide=False)
    if sy == 1:
        b.stairs(CONC, (PXC, 20.2 + 0.64, 0.05), -90, 4.9, F[0] - 0.05, 2, 0.32, name='entry')
    else:
        b.stairs(CONC, (PXC, -20.2 - 1.92, -0.67), 90, 4.9, F[0] + 0.67, 6, 0.32, name='entry')
    b.sign(f'name_{"n" if sy == 1 else "s"}', (PXC, sy * 20.215, 3.66), 90 * sy, 'HOSTEL|{name}', 1.5, 0.56, bg='#2FA877', fg='#ffffff', border='#ffffff')

# ---- the green name board by the lawns road, on two posts (as in the footage)
b.col('#6F7772')
for py in (23.9, 25.1):
    b.cyl(VX, (-38.6, py), 0.04, ZB, 2.75, 6)
b.col('#2FA877')
b.box(VX, (-38.66, 23.75, 1.75), (-38.6, 25.25, 2.7))
b.sign('name_road', (-38.675, 24.5, 2.225), 180, 'HOSTEL|{name}', 1.4, 0.86, bg='#2FA877', fg='#ffffff', border='#ffffff')
# ==COURTS==
def cbox(c, lo, hi, m=None, **kw):
    b.col(c)
    b.box(m or VX, lo, hi, **kw)


def ccyl(c, centre, r, z0, z1, n=8, m=None, **kw):
    b.col(c)
    b.cyl(m or VX, centre, r, z0, z1, n, **kw)


def cloth(c, p, w, drop, along=0.0, m=None):
    """A piece of cloth hanging from point p (top centre): a slightly bent two-sided sheet."""
    b.col(c)
    with b.at(p, along):
        b.quad(m or FAB, (-w / 2, 0, -drop), (0, 0.03, -drop), (0, 0.03, 0), (-w / 2, 0, 0))
        b.quad(m or FAB, (0, 0.03, -drop), (w / 2, 0, -drop), (w / 2, 0, 0), (0, 0.03, 0))


CLOTH_COLS = ['#B73A32', '#2F5FA8', '#E8E4D8', '#2E2E36', '#D9A72E', '#3F8C5A', '#8C4A8E', '#D8D8DC', '#C45A28', '#4AA3B8', '#6B6F78', '#F0C8C0']

# ---- west half of the courtyard: "QT", the concrete badminton court
QX, QY = -14.75, 0.0
hbox(CONC, QX - 4.0, -8.5, QX + 4.0, 8.5, 0.0, 0.15, True, 'court')
LW = 0.04


def line(x0, y0, x1, y1):
    b.box(VX, (min(x0, x1) - LW / 2, min(y0, y1) - LW / 2, 0.15), (max(x0, x1) + LW / 2, max(y0, y1) + LW / 2, 0.162), skip='z')


b.col('#E9E6DA')
for lx in (-3.05, -2.59, 2.59, 3.05):
    line(QX + lx, -6.7, QX + lx, 6.7)
for ly in (-6.7, -5.94, -1.98, 1.98, 5.94, 6.7):
    line(QX - 3.05, ly, QX + 3.05, ly)
line(QX, -6.7, QX, -1.98)
line(QX, 1.98, QX, 6.7)
for px in (QX - 3.2, QX + 3.2):
    ccyl('#6E7478', (px, QY), 0.035, 0.15, 1.72, 8, collide=True)
cbox('#F2F2EE', (QX - 3.2, -0.012, 1.62), (QX + 3.2, 0.012, 1.68))
b.col('#3A3F3A')
for i in range(27):
    xx = QX - 3.2 + 6.4 * i / 26
    b.box(VX, (xx - 0.005, -0.004, 0.92), (xx + 0.005, 0.004, 1.62), skip='zZ')
for zz in (0.92, 1.09, 1.27, 1.45):
    b.box(VX, (QX - 3.2, -0.004, zz - 0.005), (QX + 3.2, 0.004, zz + 0.005), skip='xX')
b.collider_box((QX, 0, 0.92), (3.2, 0.03, 0.77), name='net')
# low laterite edging with shrubs behind it (the ground steps up there in the photos)
for (x0, x1) in ((-21.0, -16.1), (-13.4, -8.5)):       # open in front of the steps
    b.col('#8E5B3A')
    hbox(VX, x0, 9.0, x1, 9.35, 0.1, 0.42, True, 'edge')
    hbox(GRASS, x0, 9.35, x1, 10.6, 0.1, 0.36, True, 'edge')
b.col('#3E6B2A')
for (sx_, sy_, r_) in ((-19.6, 9.95, 0.55), (-17.2, 9.9, 0.42), (-11.4, 9.95, 0.5), (-9.6, 9.9, 0.4)):
    b.cyl(VX, (sx_, sy_), r_, 0.36, 0.36 + r_ * 1.5, 7, r_top=r_ * 0.45)
# cricket stumps chalked on the wall at one end, a stray shuttle box, a steel bench
b.col('#8C3B2E')
for k in range(3):
    b.box(VX, (QX - 0.14 + k * 0.14 - 0.012, -CY + 0.001, 0.12), (QX - 0.14 + k * 0.14 + 0.012, -CY + 0.02, 0.83))
cbox('#7B8086', (-20.9, -6.2, 0.1), (-20.45, -4.4, 0.55), collide=True)

# ---- the path from the entrance passage past the common-room door to the passage of the far wing
for (x0, y0, x1, y1) in ((PX0, 7.3, PX1, 10.0), (-5.75, 5.6, PX1, 7.3), (-5.75, -7.3, -3.5, 5.6), (-5.75, -9.0, PX1, -7.3), (PX0, -10.0, PX1, -9.0)):
    hbox(CONC, x0, y0, x1, y1, 0.0, 0.16, True, 'path', skip='z')

# ---- clothes lines at the east end of the lawn, clear of the common room and the way across
for (lx0, ly0, lx1, ly1) in ((13.2, 6.4, 18.4, 6.4), (13.2, 8.3, 18.4, 8.3)):
    for (px, py) in ((lx0, ly0), (lx1, ly1)):
        ccyl('rail_green', (px, py), 0.035, 0.1, 1.95, 6, collide=True)
        cbox('rail_green', (px - 0.02, py - 0.45, 1.9), (px + 0.02, py + 0.45, 1.94))
    for off in (-0.4, 0.0, 0.4):
        b.col('#D9D4C2')
        b.tube(VX, (lx0, ly0 + off, 1.93), (lx1, ly1 + off, 1.93), 0.006, 4)
        n = random.randint(3, 5)
        for j in range(n):
            t = (j + 0.5 + random.uniform(-0.2, 0.2)) / n
            cloth(random.choice(CLOTH_COLS), (lx0 + (lx1 - lx0) * t, ly0 + off, 1.925), random.uniform(0.45, 0.8), random.uniform(0.5, 0.95))
# towels and T-shirts thrown over the corridor rails upstairs
for i in (1, 2):
    for sy in (1, -1):
        for xx in random.sample([-20, -18.4, -15.5, -13.2, -10.6, 1.2, 2.9, 5.2, 7.0, 9.6, 11.4, 14.0, 15.9, 18.3, 20.2], 6):
            with b.at((xx, sy * (CY - 0.015), F[i] + 1.075), 180 if sy == 1 else 0):
                b.col(random.choice(CLOTH_COLS))
                w, d = random.uniform(0.45, 0.75), random.uniform(0.45, 0.8)
                b.quad(FAB, (-w / 2, 0, -d), (w / 2, 0, -d), (w / 2, 0, 0), (-w / 2, 0, 0))
                b.quad(FAB, (-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0.19, -0.02), (-w / 2, 0.19, -0.02))
# ==ROOM217==
EWARM = b.mat('emit_warm', '#FFC878', emit=2.0)
BLK = '#1C1C1F'
STEEL = '#B9BDC0'
BOOKC = ['#B73A32', '#2F5FA8', '#E8E4D8', '#D9A72E', '#3F8C5A', '#8C4A8E', '#C45A28', '#4AA3B8', '#22304F', '#F0C8C0', '#6B1F2A']
SHOEC = ['#3A3A3E', '#E8E4D8', '#2F5FA8', '#C4281C', '#6B6F78', '#22304F', '#D9A72E']


def ctube(c, p, q, r=0.01, n=5, m=None):
    b.col(c)
    b.tube(m or VX, p, q, r, n)


def disc(c, centre, r, normal, n=10, m=None):
    """Flat disc at `centre` facing `normal` ('x', '-x', 'y' or '-y')."""
    cx, cy, cz = centre
    b.col(c)
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        u, v = r * math.cos(a), r * math.sin(a)
        pts.append((cx, cy + u, cz + v) if 'x' in normal else (cx + u, cy, cz + v))
    b.poly(m or VX, pts, face={'x': (1, 0, 0), '-x': (-1, 0, 0), 'y': (0, 1, 0), '-y': (0, -1, 0)}[normal])


def curtain(c1, c2, x0, x1, y, z_top, z_bot, pleats, depth=0.028):
    """Pleated cloth hanging in the plane y: a zigzag of narrow strips in two tones."""
    n = pleats * 2
    for k in range(n):
        xa, xb = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        ya, yb = (y + depth, y - depth) if k % 2 == 0 else (y - depth, y + depth)
        b.col(c1 if k % 2 == 0 else c2)
        b.quad(FAB, (xa, ya, z_bot), (xb, yb, z_bot), (xb, yb, z_top), (xa, ya, z_top))


def books(x_back, y0, z, n):
    """A row of upright books along +y with their spines towards -x. Returns where the row ends."""
    y = y0
    for _ in range(n):
        t, h, d = random.uniform(0.022, 0.05), random.uniform(0.19, 0.27), random.uniform(0.15, 0.2)
        cbox(random.choice(BOOKC), (x_back - d, y, z), (x_back, y + t, z + h))
        y += t + 0.002
    return y


def bucket(c, x, y, z=0.0, mug=None, collide=True):
    """The hostel bucket: a tapered tub with a rim, and a mug beside it."""
    ccyl(c, (x, y), 0.135, z, z + 0.3, 12, r_top=0.165, collide=collide, name='bucket')
    ccyl(c, (x, y), 0.172, z + 0.3, z + 0.312, 12)
    ccyl('#9FC4D8', (x, y), 0.15, z + 0.26, z + 0.262, 12)             # water
    ctube('#D9D9D4', (x - 0.165, y, z + 0.3), (x, y, z + 0.4), 0.005, 4)
    ctube('#D9D9D4', (x + 0.165, y, z + 0.3), (x, y, z + 0.4), 0.005, 4)
    if mug:
        mx, my = x - 0.13, y - 0.2
        ccyl(mug, (mx, my), 0.055, z, z + 0.1, 8)
        cbox(mug, (mx + 0.05, my - 0.012, z + 0.05), (mx + 0.11, my + 0.012, z + 0.075))


# ---- shell side of room 217: every copy of the hostel has the same open window and open doorway
with b.at((0.0, YO, F[1]), 180):
    window(pane=False)
with b.at((-0.757, CORR[1], F[1]), 0):
    b.col('#CDBF9C')
    b.box(VX, (-0.52, -0.018, 0), (-0.45, 0, 2.17), skip='Yz')
    b.box(VX, (0.45, -0.018, 0), (0.52, 0, 2.17), skip='Yz')
    b.box(VX, (-0.52, -0.018, 2.1), (0.52, 0, 2.66), skip='Yz')
    b.col('#4B4A44')
    b.box(VX, (-0.45, -0.03, 2.16), (0.45, -0.018, 2.6), skip='Yz')
    b.col('#8A8678')
    for i in range(4):
        z = 2.2 + i * 0.1
        b.quad(VX, (-0.43, -0.032, z), (0.43, -0.032, z), (0.43, -0.05, z + 0.055), (-0.43, -0.05, z + 0.055), face=(0, -1, 1))
    b.marker('plate', '217', (0.74, -0.012, 1.62), 0.0, text='217', w=0.2, h=0.125)
    PLATES.append(217)
# Only AH-2 has the furnished room and washrooms. In the other five hostels the game shuts these openings
# (a closed door leaf, a dark window pane) at the "shut" markers: position = centre, scale = half extents.
b.marker('shut', 'door217', (-0.757, CW, F[1] + 1.05), 0.0, scale=(0.45, 0.022, 1.05), kind='door')
b.marker('shut', 'win217', (0.0, YO - 0.12, F[1] + 1.55), 0.0, scale=(0.6, 0.008, 0.6), kind='pane')
for i in range(3):
    for sx, sy in SIGNS:
        b.marker('shut', f'wash{i}{"n" if sy > 0 else "s"}{"e" if sx > 0 else "w"}', (sx * ECW, sy * (WD[0] + WD[1]) / 2, F[i] + WD[2] / 2), 0.0,
                 scale=(0.022, (WD[1] - WD[0]) / 2, WD[2] / 2), kind='door')
# one more tube light over the middle of each long corridor (above the entrance, outside 216 / 217)
for sy in (1, -1):
    for i in range(3):
        zt = F[i] + H - SL
        b.box(NTUBE, (PXC - 0.6, sy * 11.9 - 0.03, zt - 0.07), (PXC + 0.6, sy * 11.9 + 0.03, zt - 0.02))


# ---- the entrance doors: two leaves at each end of the passage, they open as you walk up
def main_leaf(w, h=2.28):
    t = 0.022
    b.col('#E9DFC6')
    b.box(VX, (0.0, -t, 0.02), (0.09, t, h))
    b.box(VX, (w - 0.09, -t, 0.02), (w, t, h))
    b.box(VX, (0.09, -t, 0.02), (w - 0.09, t, 0.3))
    b.box(VX, (0.09, -t, 1.0), (w - 0.09, t, 1.12))
    b.box(VX, (0.09, -t, h - 0.1), (w - 0.09, t, h))
    b.box(VX, (w / 2 - 0.02, -0.014, 1.12), (w / 2 + 0.02, 0.014, h - 0.1))
    b.col('#D8CCAE')
    b.box(VX, (0.09, -0.012, 0.3), (w - 0.09, 0.012, 1.0))
    b.col('#5F7885')                                                  # glazing, painted (one material per leaf)
    b.box(VX, (0.09, -0.006, 1.12), (w - 0.09, 0.006, h - 0.1))
    b.col('#9AA0A6')
    for s in (-1, 1):
        y = rng(s * t, s * (t + 0.05))
        b.box(VX, (w - 0.2, y[0], 1.0), (w - 0.16, y[1], 1.3))


for sy in (1, -1):
    yc = sy * (YO - 0.115)
    tag = 'n' if sy == 1 else 's'
    lw = (PX1 - PX0) / 2 - 0.005
    with b.obj(f'DOOR_main_{tag}l', (PX0, yc, F[0]), 0.0):
        main_leaf(lw)
    with b.obj(f'DOOR_main_{tag}r', (PX1, yc, F[0]), 180.0):
        main_leaf(lw)
    b.col('#E9DFC6')
    b.box(VX, (PX0, yc - 0.03, F[0] + 2.3), (PX1, yc + 0.03, F[0] + 2.6))
    b.col('#5F7885')
    b.box(VX, (PX0 + 0.1, yc - 0.036, F[0] + 2.36), (PX1 - 0.1, yc + 0.036, F[0] + 2.54))
    b.collider_box((PXC, yc, F[0] + 2.45), ((PX1 - PX0) / 2, 0.03, 0.15), name='transom')
b.marker('entrance', 'main', (PXC, 22.6, 0.05), place='{place}')


# ==COMMON==
# ---- the single-storey common room in the middle of the courtyard, under its own pale many-sided roof. The shell (walls with their openings,
# window frames, floor, ceiling) belongs to every copy; AH-2 also gets the doors and the furniture, further down.
# It stands beside the path from the entrance (the door on the left as you walk in). Everything about it, shell and
# inside, is written in its own frame, x 9.6..19.4; CRX moves the whole room to its place in the courtyard. Its place
# is measured on the owner's satellite picture: 16.8 m from the middle of the badminton court.
# Plan after the owner's photo: the wide four-leaf window looks north across the courtyard at the lit corridor,
# the double door is in the west wall near its south end, a second window faces south.
CR = (9.6, -4.4, 19.4, 4.4)
CRX = -12.6                                    # its west wall is at x = -3.0 in the hostel
CRF = 0.28                                     # floor of the room (the top of its plinth)
CRH = 2.92                                     # clear height
CRI = (CR[0] + 0.23, CR[1] + 0.23, CR[2] - 0.23, CR[3] - 0.23)      # inside faces of the shell
CRD = (-3.3, -1.5)                             # doorway in the west wall, y range
CRW = ((1, 14.95), (-1, 12.3))                 # windows: (side, centre x)
CW_W, CW_Z0, CW_Z1 = 2.36, 0.80, 2.08          # window width, sill and head above the floor

def pale_roof(z, over=1.0, cut=2.0, pitch=14.0):
    """The low many-sided roof: the rectangle of the room with its corners cut off, eight slopes and a small flat top."""
    x0, y0, x1, y1 = CR[0] - over, CR[1] - over, CR[2] + over, CR[3] + over
    xm, ym = (x0 + x1) / 2, (y0 + y1) / 2
    ring = [(x0 + cut, y0), (x1 - cut, y0), (x1, y0 + cut), (x1, y1 - cut), (x1 - cut, y1), (x0 + cut, y1), (x0, y1 - cut), (x0, y0 + cut)]
    k = 0.12
    zt = z + (y1 - y0) / 2 * (1 - k) * math.tan(math.radians(pitch))
    top = [(xm + (x - xm) * k, ym + (y - ym) * k) for (x, y) in ring]
    for i in range(8):
        (ax, ay), (bx, by), (cx, cy), (dx, dy) = ring[i], ring[(i + 1) % 8], top[(i + 1) % 8], top[i]
        L = math.hypot(bx - ax, by - ay)
        ux, uy = (bx - ax) / L, (by - ay) / L
        uv = []
        for (px, py) in ((ax, ay), (bx, by), (cx, cy), (dx, dy)):     # rows of tiles along the eaves
            u = (px - ax) * ux + (py - ay) * uy
            v = abs((px - ax) * uy - (py - ay) * ux)
            uv.append((u, v * 1.04))
        b.quad(TILEP, (ax, ay, z), (bx, by, z), (cx, cy, zt), (dx, dy, zt), uv=uv, face=(uy, -ux, 1))
        b.quad(TILEP, (ax, ay, z - 0.14), (bx, by, z - 0.14), (bx, by, z), (ax, ay, z), face=(uy, -ux, 0))
    b.poly(TILEP, [(x, y, zt) for (x, y) in top], face=(0, 0, 1))
    b.poly(TILEP, [(x, y, z - 0.14) for (x, y) in ring], face=(0, 0, -1))


with b.at((CRX, 0.0, 0.0)):
    hbox(CONC, CR[0] - 0.5, CR[1] - 0.5, CR[2] + 0.5, CR[3] + 0.5, 0.0, CRF, True, 'cr_plinth', top=STONE)
    wall_y(CREAM, CR[1], CR[3], CR[0] + 0.115, 0.23, CRF, 3.3, [(CRD[0], CRD[1], CRF, CRF + 2.2)], name='common')
    wall_y(CREAM, CR[1], CR[3], CR[2] - 0.115, 0.23, CRF, 3.3, name='common')
    for (sy, xc) in CRW:
        wall_x(CREAM, CRI[0], CRI[2], sy * (CR[3] - 0.115), 0.23, CRF, 3.3,
               [(xc - CW_W / 2, xc + CW_W / 2, CRF + CW_Z0, CRF + CW_Z1)], name='common')
        b.collider_box((xc, sy * (CR[3] - 0.115), CRF + (CW_Z0 + CW_Z1) / 2), (CW_W / 2, 0.06, (CW_Z1 - CW_Z0) / 2), name='cwin')
        # one frame, four leaves, the handles inside, a thin sill outside
        with b.at((xc, sy * (CR[3] - 0.115), CRF), 180 if sy == 1 else 0):
            b.col('#EFEBDD')
            w2 = CW_W / 2
            for (z0, z1) in ((CW_Z0, CW_Z0 + 0.09), (CW_Z1 - 0.09, CW_Z1)):
                b.box(VX, (-w2, -0.05, z0), (w2, 0.05, z1), skip='xX')
            for k in range(5):
                xm = -w2 + 0.05 + k * (CW_W - 0.1) / 4
                t = 0.05 if k in (0, 4) else 0.065
                b.box(VX, (xm - t, -0.05, CW_Z0 + 0.09), (xm + t, 0.05, CW_Z1 - 0.09), skip='zZ')
            b.box(CREAM, (-w2 - 0.1, -0.2, CW_Z0 - 0.07), (w2 + 0.1, -0.115, CW_Z0), skip='Y')
    hbox(CREAM, CRI[0], CRI[1], CRI[2], CRI[3], CRF + CRH, 3.3, True, 'cr_ceil')
    pale_roof(3.36)                                # its underside (0.14 lower) stays above the flat ceiling at 3.2
    CRDC = (CRD[0] + CRD[1]) / 2
    b.col('#F2F0E8')                               # the door frame, and the board over it
    for (y0, y1, z0, z1) in ((CRD[0], CRD[0] + 0.05, 0, 2.2), (CRD[1] - 0.05, CRD[1], 0, 2.2), (CRD[0] + 0.05, CRD[1] - 0.05, 2.13, 2.2)):
        b.box(VX, (CR[0] - 0.02, y0, CRF + z0), (CR[0] + 0.25, y1, CRF + z1), skip='z')
    b.sign('common', (CR[0] - 0.045, CRDC, CRF + 2.47), 180, 'COMMON ROOM', 1.3, 0.2, bg='#6B1F2A', fg='#ffffff')
    # the five copies have nothing inside: their door leaves and panes are shut by the game (hostel/copies.ts)
    for (tag, yc) in (('l', CRDC - 0.425), ('r', CRDC + 0.425)):
        b.marker('shut', f'common_{tag}', (CR[0] + 0.115, yc, CRF + 1.065), 0.0, scale=(0.022, 0.42, 1.065), kind='door')
    for (sy, xc) in CRW:
        b.marker('shut', f'cwin_{"n" if sy == 1 else "s"}', (xc, sy * (CR[3] - 0.115), CRF + (CW_Z0 + CW_Z1) / 2), 0.0,
                 scale=(CW_W / 2, 0.008, (CW_Z1 - CW_Z0) / 2), kind='pane')


# ==INTERIOR==
def room217():
    """The player's room in its own frame: x across (-W .. W), y from the door wall (0) to the window wall (D), z from the floor."""
    W, D, HT = R217[1], RY1 - RY0, H - SL
    e = 0.006
    dx0, dx1 = DOOR217
    # ---- paint: white over the two cream shell walls and the ceiling, dark skirting, smudges beside the bed
    for (x0, x1, z0, z1) in ((-W, dx0, 0, HT), (dx1, W, 0, HT), (dx0, dx1, 2.1, HT)):
        b.quad(WHITE, (x0, e, z0), (x1, e, z0), (x1, e, z1), (x0, e, z1), face=(0, 1, 0))
    for (x0, x1, z0, z1) in ((-W, -0.6, 0, HT), (0.6, W, 0, HT), (-0.6, 0.6, 0, 0.95), (-0.6, 0.6, 2.15, HT)):
        b.quad(WHITE, (x0, D - e, z0), (x1, D - e, z0), (x1, D - e, z1), (x0, D - e, z1), face=(0, -1, 0))
    b.quad(WHITE, (-W, 0, HT - e), (W, 0, HT - e), (W, D, HT - e), (-W, D, HT - e), face=(0, 0, -1))
    b.col('#4A4D48')
    for (lo, hi) in (((-W, D - 0.012, 0), (W, D, 0.08)), ((-W, 0, 0), (-W + 0.012, D, 0.08)), ((W - 0.012, 0, 0), (W, D, 0.08)),
                     ((dx1 + 0.07, 0, 0), (W, 0.012, 0.08)), ((-W, 0, 0), (dx0 - 0.07, 0.012, 0.08))):
        b.box(VX, lo, hi, skip='z')
    wall_c, smudge = hex_rgb('#EFE6D0'), hex_rgb('#CDBD9E')
    b.poly(PV, [(-W + e, 1.5, 0.42), (-W + e, 3.35, 0.42), (-W + e, 3.35, 1.3), (-W + e, 1.5, 1.3)], face=(1, 0, 0), cols=[smudge, smudge, wall_c, wall_c])

    # ---- the door: frame and ventilator on the room side, the leaf with the hook rail and jackets on its back
    b.col('#CDBF9C')
    b.box(VX, (dx0 - 0.07, 0, 0), (dx0, 0.018, 2.17), skip='yz')
    b.box(VX, (dx1, 0, 0), (dx1 + 0.07, 0.018, 2.17), skip='yz')
    b.box(VX, (dx0 - 0.07, 0, 2.1), (dx1 + 0.07, 0.018, 2.66), skip='yz')
    b.col('#4B4A44')
    b.box(VX, (dx0, 0.018, 2.16), (dx1, 0.03, 2.6), skip='yz')
    b.col('#8A8678')
    for i in range(4):
        z = 2.2 + i * 0.1
        b.quad(VX, (dx0 + 0.02, 0.032, z), (dx1 - 0.02, 0.032, z), (dx1 - 0.02, 0.05, z + 0.055), (dx0 + 0.02, 0.05, z + 0.055), face=(0, 1, 1))
    with b.obj('DOOR_room217', (dx0, -0.115, 0), 0.0, auto=False, open=96.0, reach=1.25, label='Open the door'):
        b.col('#E2D8BC')
        b.box(VX, (0.004, -0.02, 0.01), (0.896, 0.02, 2.09))
        b.col('#8C8C86')
        b.box(VX, (0.70, -0.045, 1.02), (0.86, -0.02, 1.07))            # aldrop on the corridor side
        b.box(VX, (0.74, 0.02, 1.2), (0.78, 0.04, 1.36))                # tower bolt inside
        b.box(VX, (0.15, 0.02, 1.74), (0.75, 0.03, 1.78))               # hook rail
        for hx in (0.22, 0.38, 0.54, 0.7):
            b.box(VX, (hx - 0.008, 0.03, 1.72), (hx + 0.008, 0.06, 1.74))
        for (hx, c, drop, wd) in ((0.27, '#1B1B1F', 0.8, 0.26), (0.52, '#6B1F2A', 0.7, 0.24), (0.71, '#3E7C8C', 0.55, 0.17)):
            b.col(c)
            b.box(VX, (hx - 0.035, 0.03, 1.69), (hx + 0.035, 0.075, 1.76))                    # collar on the hook
            b.box(VX, (hx - wd / 2, 0.03, 1.75 - drop), (hx + wd / 2, 0.085, 1.70))           # body
            for s_ in (-1, 1):                                                                 # sleeves hang a little lower in front
                xa, xb = sorted((hx + s_ * (wd / 2 - 0.01), hx + s_ * (wd / 2 + 0.055)))
                b.box(VX, (xa, 0.035, 1.72 - drop * 0.82), (xb, 0.075, 1.68))
        b.col('#E8E4D8')
        b.box(VX, (0.33, 0.085, 0.97), (0.36, 0.088, 1.74))             # the white stripe down the black jacket

    # ---- bed along the left wall: black tube cot, mattress, teal sheet, pillow, the blanket kicked to the foot
    bx0, bx1, by0, by1 = -W + 0.03, -W + 0.95, 1.42, 3.40
    for (x, y, top) in ((bx0, by0, 0.62), (bx1, by0, 0.62), (bx0, by1, 0.97), (bx1, by1, 0.97)):
        cbox(BLK, (x - 0.018, y - 0.018, 0), (x + 0.018, y + 0.018, top))
    for x in (bx0, bx1):
        cbox(BLK, (x - 0.018, by0, 0.36), (x + 0.018, by1, 0.41))
    for (y, top, n) in ((by0, 0.62, 4), (by1, 0.97, 6)):
        cbox(BLK, (bx0, y - 0.018, 0.36), (bx1, y + 0.018, 0.41))
        cbox(BLK, (bx0, y - 0.018, top - 0.035), (bx1, y + 0.018, top))
        for k in range(1, n + 1):
            x = bx0 + (bx1 - bx0) * k / (n + 1)
            cbox(BLK, (x - 0.009, y - 0.009, 0.41), (x + 0.009, y + 0.009, top - 0.035))
    cbox('#7A5A44', (bx0, by0, 0.41), (bx1, by1, 0.43), m=WOODV)
    cbox('#7A2E3A', (bx0 + 0.01, by0 + 0.02, 0.43), (bx1 - 0.01, by1 - 0.02, 0.55), m=FAB)
    cbox('#3F9C98', (bx0 + 0.005, by0 + 0.015, 0.55), (bx1 + 0.005, by1 - 0.015, 0.562), m=FAB)
    b.col('#3F9C98')
    b.quad(FAB, (bx1 + 0.006, by0 + 0.1, 0.44), (bx1 + 0.006, by1 - 0.3, 0.46), (bx1 + 0.006, by1 - 0.3, 0.56), (bx1 + 0.006, by0 + 0.1, 0.56), face=(1, 0, 0))
    b.col('#E8E4D8')
    b.quad(FAB, (bx1 + 0.008, by0 + 0.1, 0.44), (bx1 + 0.008, by1 - 0.3, 0.46), (bx1 + 0.008, by1 - 0.3, 0.478), (bx1 + 0.008, by0 + 0.1, 0.458), face=(1, 0, 0))
    # the pillow: a soft off-white slab with a puffed middle and a faded blue stripe, a little askew
    with b.at(((bx0 + bx1) / 2 - 0.03, by1 - 0.27, 0.562), 6):
        b.col('#E6DFCC')
        b.box(FAB, (-0.30, -0.19, 0.0), (0.30, 0.19, 0.07))
        b.col('#EFE9D8')
        for (px0, py0, px1, py1) in ((-0.26, -0.15, 0.26, 0.15),):
            b.poly(FAB, [(px0, py0, 0.07), (px1, py0, 0.07), (px1 - 0.07, py0 + 0.06, 0.12), (px0 + 0.07, py0 + 0.06, 0.12)], face=(0, -1, 1))
            b.poly(FAB, [(px1, py0, 0.07), (px1, py1, 0.07), (px1 - 0.07, py1 - 0.06, 0.12), (px1 - 0.07, py0 + 0.06, 0.12)], face=(1, 0, 1))
            b.poly(FAB, [(px1, py1, 0.07), (px0, py1, 0.07), (px0 + 0.07, py1 - 0.06, 0.12), (px1 - 0.07, py1 - 0.06, 0.12)], face=(0, 1, 1))
            b.poly(FAB, [(px0, py1, 0.07), (px0, py0, 0.07), (px0 + 0.07, py0 + 0.06, 0.12), (px0 + 0.07, py1 - 0.06, 0.12)], face=(-1, 0, 1))
            b.col('#F4EFE0')
            b.poly(FAB, [(px0 + 0.07, py0 + 0.06, 0.12), (px1 - 0.07, py0 + 0.06, 0.12), (px1 - 0.07, py1 - 0.06, 0.12), (px0 + 0.07, py1 - 0.06, 0.12)], face=(0, 0, 1))
        b.col('#8FA9C4')
        b.box(FAB, (-0.302, -0.192, 0.02), (-0.22, 0.192, 0.05))
    # the blanket, kicked to the foot of the bed: one rumpled, faceted heap (navy with grey and orange bands)
    rnd = random.Random(2170)
    gx, gy = 7, 10
    qx0, qx1, qy0, qy1 = bx0 + 0.05, bx1 + 0.025, by0 + 0.04, by0 + 1.18
    band = ['#22304F', '#22304F', '#8E97A6', '#22304F', '#22304F', '#D9722E', '#22304F', '#8E97A6', '#22304F', '#22304F']
    pts = []
    for i in range(gx + 1):
        row = []
        for j in range(gy + 1):
            u, v = i / gx, j / gy
            edge = min(u, 1 - u, v, 1 - v)
            fold = 0.5 + 0.5 * math.sin(u * 7.0 + v * 4.3 + 0.6) * math.cos(v * 6.5 - u * 2.2)
            heap = math.exp(-((u - 0.42) ** 2 + (v - 0.36) ** 2) * 7.0)
            hgt = 0.006 if edge == 0 else 0.02 + (0.03 + 0.07 * fold + 0.13 * heap) * min(1.0, edge * 5.0) + rnd.uniform(-0.014, 0.014)
            jx = 0.0 if edge == 0 else rnd.uniform(-0.02, 0.02)
            jy = 0.0 if edge == 0 else rnd.uniform(-0.02, 0.02)
            # the far edge is thrown back in a ragged line, not a straight one
            ry = (0.10 * math.sin(u * 5.0) + rnd.uniform(-0.03, 0.03)) * v
            row.append((qx0 + (qx1 - qx0) * u + jx, qy0 + (qy1 - qy0) * v + jy + ry, 0.562 + hgt))
        pts.append(row)
    for i in range(gx):
        for j in range(gy):
            base = hex_rgb(band[j])
            for tri in ((pts[i][j], pts[i + 1][j], pts[i + 1][j + 1]), (pts[i][j], pts[i + 1][j + 1], pts[i][j + 1])):
                k = rnd.uniform(0.82, 1.12)
                b.col((base[0] * k, base[1] * k, base[2] * k, 1.0))
                b.tri(FAB, *tri, face=(0, 0, 1))
    b.col('#22304F')
    b.quad(FAB, (bx1 + 0.012, 1.6, 0.2), (bx1 + 0.012, 2.15, 0.28), (bx1 + 0.012, 2.2, 0.6), (bx1 + 0.012, 1.55, 0.6), face=(1, 0, 0))
    cbox('#1F5D63', (bx0 + 0.12, 1.75, 0.02), (bx0 + 0.6, 2.5, 0.29))                 # suitcase under the bed
    cbox('#15393D', (bx0 + 0.6, 2.0, 0.12), (bx0 + 0.62, 2.25, 0.16))
    b.collider_box(((bx0 + bx1) / 2, (by0 + by1) / 2, 0.29), ((bx1 - bx0) / 2 + 0.02, (by1 - by0) / 2 + 0.02, 0.29), name='bed')

    # ---- study table fixed along the right wall, the black stone shelf above it
    tx0, ty0 = W - 0.56, 1.35
    LAM = '#D9C29C'
    cbox(LAM, (tx0, ty0, 0.74), (W, D, 0.78), m=WOODV)
    cbox('#B79A6C', (tx0 - 0.004, ty0, 0.742), (tx0, D, 0.778), m=WOODV)
    cbox(LAM, (tx0 + 0.04, ty0, 0), (W, ty0 + 0.02, 0.74), m=WOODV)
    cbox(LAM, (tx0 + 0.04, ty0 + 0.62, 0), (W, ty0 + 0.64, 0.74), m=WOODV)
    cbox('#CDB58C', (tx0 + 0.03, ty0 + 0.02, 0.56), (tx0 + 0.05, ty0 + 0.62, 0.735), m=WOODV)
    cbox('#9AA0A6', (tx0 + 0.012, ty0 + 0.24, 0.64), (tx0 + 0.03, ty0 + 0.4, 0.655))
    b.collider_box(((tx0 + W) / 2, (ty0 + D) / 2, 0.39), ((W - tx0) / 2, (D - ty0) / 2, 0.39), name='desk')
    sx0, sz = W - 0.3, 1.452
    cbox('#232326', (sx0, ty0, 1.42), (W, D, sz))
    for y in (ty0 + 0.25, D - 0.3):
        cbox('#3A3A3E', (W - 0.2, y - 0.015, 1.3), (W, y + 0.015, 1.42))
    b.collider_box(((sx0 + W) / 2, (ty0 + D) / 2, 1.436), (0.15, (D - ty0) / 2, 0.016), name='shelf')
    y = books(W - 0.02, ty0 + 0.08, sz, 11)
    y += 0.03
    for k, c in enumerate(('#6B1F2A', '#E8E4D8', '#3F8C5A')):
        cbox(c, (W - 0.24, y, sz + k * 0.03), (W - 0.03, y + 0.17, sz + (k + 1) * 0.03 - 0.003))
    y += 0.26
    ccyl('#1B1B1F', (W - 0.1, y), 0.024, sz, sz + 0.16, 8)                 # deodorant, shampoo, hair oil
    ccyl('#F2F2EE', (W - 0.18, y + 0.02), 0.03, sz, sz + 0.15, 8)
    ccyl('#2F6FB7', (W - 0.18, y + 0.02), 0.018, sz + 0.15, sz + 0.18, 6)
    ccyl('#2F5FA8', (W - 0.1, y + 0.1), 0.032, sz, sz + 0.15, 8)
    y += 0.26
    ccyl('#AEB4B8', (W - 0.13, y), 0.075, sz, sz + 0.12, 12)               # steel tiffin
    ccyl('#8E9498', (W - 0.13, y), 0.03, sz + 0.12, sz + 0.135, 8)
    y += 0.16
    for k in range(3):
        cbox('#F2C400', (W - 0.2, y, sz + k * 0.032), (W - 0.06, y + 0.12, sz + k * 0.032 + 0.03))   # noodle packets
    cbox('#C4281C', (W - 0.18, y + 0.03, sz + 0.094), (W - 0.08, y + 0.09, sz + 0.096))
    y += 0.22
    ccyl('#C9A227', (W - 0.13, y), 0.035, sz, sz + 0.02, 8)                # a small trophy
    ccyl('#C9A227', (W - 0.13, y), 0.012, sz + 0.02, sz + 0.1, 6)
    ccyl('#C9A227', (W - 0.13, y), 0.03, sz + 0.1, sz + 0.19, 8, r_top=0.05)
    for sy_ in (2.05, 3.0):                                                # sockets just above the table top
        cbox('#F3F3EF', (W - 0.016, sy_, 0.9), (W - 0.002, sy_ + 0.26, 1.0))
        for k in range(3):
            cbox('#3A3A3E', (W - 0.018, sy_ + 0.04 + k * 0.08, 0.93), (W - 0.016, sy_ + 0.07 + k * 0.08, 0.96))
    for (yy, zz, c) in ((1.55, 1.08, '#F2E26B'), (1.66, 1.12, '#F0C8C0'), (1.58, 1.2, '#BFE0F0')):   # sticky notes
        cbox(c, (W - 0.004, yy, zz), (W - 0.002, yy + 0.08, zz + 0.08))
    # laptop (open, facing the chair), charger and cable, phone
    with b.at((W - 0.27, 2.38, 0.78), 6):
        cbox('#A9ADB2', (-0.12, -0.165, 0), (0.12, 0.165, 0.014))
        cbox('#2A2B2E', (-0.085, -0.145, 0.014), (0.06, 0.145, 0.016))
        cbox('#A9ADB2', (0.118, -0.165, 0.012), (0.132, 0.165, 0.235))
        b.quad(ESCR, (0.117, -0.152, 0.03), (0.117, 0.152, 0.03), (0.117, 0.152, 0.222), (0.117, -0.152, 0.222), face=(-1, 0, 0))
    cbox('#F3F3EF', (W - 0.1, 2.1, 0.78), (W - 0.05, 2.15, 0.808))
    for (p, q) in (((W - 0.075, 2.125, 0.80), (W - 0.02, 2.13, 0.95)), ((W - 0.1, 2.14, 0.786), (W - 0.2, 2.2, 0.784)), ((W - 0.2, 2.2, 0.784), (W - 0.27, 2.215, 0.786))):
        ctube('#E9E9E4', p, q, 0.004, 4)
    cbox('#141416', (W - 0.47, 1.86, 0.78), (W - 0.395, 2.01, 0.788))
    ccyl('#2F5FA8', (W - 0.12, 1.75), 0.04, 0.78, 0.875, 8)                # pen mug
    for k, c in enumerate(('#C4281C', '#1B1B1F', '#2F8C5A')):
        ctube(c, (W - 0.12 + (k - 1) * 0.012, 1.75, 0.86), (W - 0.12 + (k - 1) * 0.03, 1.75 + (k - 1) * 0.02, 0.97), 0.004, 4)
    ccyl(STEEL, (W - 0.14, 1.52), 0.062, 0.8, 0.95, 10)                    # kettle
    ccyl('#1B1B1F', (W - 0.14, 1.52), 0.066, 0.78, 0.8, 10)
    cbox('#1B1B1F', (W - 0.225, 1.51, 0.82), (W - 0.2, 1.53, 0.93))
    for k, (c, r_) in enumerate((('#22304F', 3), ('#C45A28', -5), ('#E8E4D8', 8))):
        b.col(c)
        b.obox(VX, (W - 0.3, 2.95, 0.789 + k * 0.018), (0.2, 0.27, 0.016), rot_z=r_)      # notebooks
    ctube('#2F5FA8', (W - 0.36, 2.86, 0.842), (W - 0.26, 3.0, 0.842), 0.004, 4)
    ccyl('#3E7CB0', (W - 0.46, 2.7), 0.036, 0.78, 0.99, 8)                 # water bottle
    ccyl('#F3F3EF', (W - 0.46, 2.7), 0.02, 0.99, 1.02, 6)
    ccyl(STEEL, (W - 0.42, 1.62), 0.034, 0.78, 0.88, 8)                    # steel glass
    ccyl('#1B1B1F', (W - 0.15, 3.3), 0.07, 0.78, 0.8, 10)                  # table lamp
    ctube('#1B1B1F', (W - 0.15, 3.3, 0.8), (W - 0.15, 3.3, 1.12), 0.008, 5)
    ctube('#1B1B1F', (W - 0.15, 3.3, 1.12), (W - 0.3, 3.2, 1.2), 0.008, 5)
    ccyl('#1B1B1F', (W - 0.32, 3.18), 0.075, 1.1, 1.2, 8, r_top=0.03)
    b.cyl(EWARM, (W - 0.32, 3.18), 0.035, 1.09, 1.1, 6)

    # ---- chair: plywood seat and back on a black frame, a towel over the back
    with b.at((0.66, 2.38, 0), -8):
        b.col('#B5763F')
        b.box(WOODV, (-0.2, -0.2, 0.43), (0.2, 0.2, 0.452))
        b.box(WOODV, (-0.225, -0.2, 0.68), (-0.205, 0.2, 0.92))
        for (x, y) in ((-0.18, -0.18), (-0.18, 0.18), (0.18, -0.18), (0.18, 0.18)):
            cbox(BLK, (x - 0.012, y - 0.012, 0), (x + 0.012, y + 0.012, 0.43))
        for y in (-0.18, 0.18):
            cbox(BLK, (-0.205, y - 0.012, 0.43), (-0.181, y + 0.012, 0.92))
        b.col('#C4423A')
        b.box(FAB, (-0.245, -0.15, 0.6), (-0.19, 0.15, 0.935))
        b.col('#E9B928')
        b.box(FAB, (-0.248, -0.15, 0.72), (-0.187, 0.15, 0.78))
        b.collider_box((0, 0, 0.46), (0.215, 0.21, 0.46), name='chair')

    # ---- almirah (built in beside the door): one cream door, one oak laminate, loft above
    ax0 = 0.25
    cbox('#DDD3B8', (ax0, 0, 0), (W, 0.58, HT))
    cbox('#E2D8BC', (ax0 + 0.02, 0.58, 0.06), (ax0 + 0.575, 0.598, 2.08))
    cbox('#B98A52', (ax0 + 0.585, 0.58, 0.06), (W - 0.02, 0.598, 2.08), m=WOODV)
    for xx in (ax0 + 0.02, ax0 + 0.585):
        cbox('#E2D8BC', (xx, 0.58, 2.14), (xx + 0.552, 0.598, HT - 0.04))
    for xx in (ax0 + 0.52, ax0 + 0.64):
        ctube(STEEL, (xx, 0.625, 0.98), (xx, 0.625, 1.14), 0.008, 5)
        for z in (0.98, 1.14):
            ctube(STEEL, (xx, 0.598, z), (xx, 0.625, z), 0.007, 4)
    cbox('#C9A227', (ax0 + 0.555, 0.6, 1.2), (ax0 + 0.605, 0.625, 1.25))               # the padlock
    b.collider_box(((ax0 + W) / 2, 0.3, HT / 2), ((W - ax0) / 2, 0.3, HT / 2), name='almirah')

    # ---- switch board between the door and the almirah: three switches and the fan regulator
    cbox('#F3F3EF', (-0.13, e, 1.2), (0.1, 0.02, 1.36))
    for k in range(3):
        cbox('#DADAD4', (-0.11 + k * 0.045, 0.02, 1.3), (-0.08 + k * 0.045, 0.026, 1.34))
    cbox('#C4281C', (0.03, 0.02, 1.235), (0.05, 0.024, 1.255))                         # indicator
    cbox('#F3F3EF', (-W + e, 1.1, 1.22), (-W + 0.03, 1.26, 1.4))                       # the fan regulator, in its own box
    disc('#DADAD4', (-W + 0.031, 1.18, 1.31), 0.045, 'x')
    cbox('#3A3A3E', (-W + 0.031, 1.174, 1.31), (-W + 0.04, 1.186, 1.352))
    for k in range(5):
        a = math.radians(-60 + k * 30)
        cbox('#3A3A3E', (-W + 0.03, 1.18 + 0.062 * math.sin(a) - 0.004, 1.31 + 0.062 * math.cos(a) - 0.004), (-W + 0.032, 1.18 + 0.062 * math.sin(a) + 0.004, 1.31 + 0.062 * math.cos(a) + 0.004))

    # ---- window: two glazed shutters inside the grill, the curtain wire and the curtain, things on the sill
    yw = D + 0.11
    FR = '#E4DCC4'
    for (x0, x1) in ((-0.6, 0.0), (0.0, 0.6)):
        cbox(FR, (x0, yw - 0.018, 0.95), (x0 + 0.04, yw + 0.018, 2.15))
        cbox(FR, (x1 - 0.04, yw - 0.018, 0.95), (x1, yw + 0.018, 2.15))
        cbox(FR, (x0 + 0.04, yw - 0.018, 0.95), (x1 - 0.04, yw + 0.018, 0.99))
        cbox(FR, (x0 + 0.04, yw - 0.018, 2.11), (x1 - 0.04, yw + 0.018, 2.15))
        b.quad(GLASS, (x0 + 0.04, yw, 0.99), (x1 - 0.04, yw, 0.99), (x1 - 0.04, yw, 2.11), (x0 + 0.04, yw, 2.11))
    ctube(STEEL, (-0.88, D - 0.05, 2.25), (0.88, D - 0.05, 2.25), 0.004, 4)
    curtain('#C7702E', '#B25F22', -0.85, -0.38, D - 0.05, 2.25, 0.82, 5)
    curtain('#C7702E', '#B25F22', 0.52, 0.86, D - 0.05, 2.25, 0.82, 4)
    ccyl('#F2F2EE', (0.3, D + 0.05), 0.025, 0.95, 1.07, 6)
    ccyl('#3F8C5A', (0.4, D + 0.06), 0.03, 0.95, 1.0, 8)
    # mirror on the wall between the almirah and the table
    cbox('#9AA0A6', (W - 0.012, 0.68, 0.93), (W - 0.002, 1.27, 1.87))
    b.quad(MIRROR, (W - 0.014, 0.7, 0.95), (W - 0.014, 1.25, 0.95), (W - 0.014, 1.25, 1.85), (W - 0.014, 0.7, 1.85), face=(-1, 0, 0))

    # ---- tube light on the wall opposite the table, the fan, fairy lights over the bed
    cbox('#F3F3EF', (-W, 1.3, 2.5), (-W + 0.05, 2.5, 2.57))
    b.box(ETUBE, (-W + 0.05, 1.36, 2.518), (-W + 0.078, 2.44, 2.552))
    b.fan('fan217', (0.0, 1.85, HT), FANM, FANM, radius=0.62, drop=0.4, speed=9.0)
    n, prev = 13, None
    for k in range(n + 1):
        t = k / n
        p = (-W + 0.02, 1.35 + 2.1 * t, 2.22 - 0.16 * math.sin(math.pi * t) + 0.04 * math.sin(3 * math.pi * t))
        if prev:
            ctube('#3A3A3E', prev, p, 0.003, 3)
        if 0 < k < n:
            b.box(EWARM, (p[0] - 0.012, p[1] - 0.014, p[2] - 0.042), (p[0] + 0.016, p[1] + 0.014, p[2] - 0.012))
        prev = p

    # ---- whiteboard, posters, timetable (lettering is drawn by the game)
    cbox('#9AA0A6', (-W, 1.52, 1.23), (-W + 0.014, 2.28, 1.77))
    cbox('#F7F7F2', (-W + 0.014, 1.545, 1.255), (-W + 0.017, 2.255, 1.745))
    cbox('#9AA0A6', (-W, 1.7, 1.2), (-W + 0.05, 2.1, 1.23))
    cbox('#C4281C', (-W + 0.01, 1.78, 1.23), (-W + 0.04, 1.9, 1.245))
    b.sign('todo', (-W + 0.021, 1.9, 1.5), 0, 'TO DO|Thermo tut 9 am !!|Laundry uthana hai|Mess rebate form|Ghar pe call', 0.68, 0.46, bg='#F7F7F2', fg='#1F3A8A', font='hand')
    b.sign('poster_lite', (-W + 0.009, 2.84, 1.6), 0, 'LITE|LE|YAAR', 0.55, 0.7, bg='#14161A', fg='#F5C518', weight=900)
    b.sign('poster_waves', (ax0 + 0.3, 0.602, 1.5), 90, 'WAVES|Goa ki shaam|Nov 1 - 3', 0.42, 0.56, bg='#0F4C5C', fg='#FFD9A0', font='serif')
    b.sign('timetable', (W - 0.006, 2.6, 1.14), 180, 'TIMETABLE|MWF 9 Thermo|TTh 9 Physics|Thu 8 TUT', 0.62, 0.4, bg='#FFFDF0', fg='#222222', font='mono')

    # ---- a rope across the room with a few clothes, the bucket and mug, a broom, slippers, shoes, bag, bat
    ctube('#D9D4C2', (-W, 2.92, 2.52), (W, 2.92, 2.52), 0.004, 4)
    cloth('#2F5FA8', (0.78, 2.92, 2.515), 0.34, 0.46)
    cloth('#E8E4D8', (1.16, 2.92, 2.515), 0.34, 0.42)
    cloth('#3E3E46', (-1.12, 2.92, 2.515), 0.2, 0.3)
    bucket('#2F6FB7', 1.13, 1.0, mug='#C4281C')
    ctube('#C9A86A', (1.36, 0.66, 0.25), (1.385, 0.62, 1.22), 0.012, 5)
    ccyl('#B8904A', (1.355, 0.665), 0.06, 0.0, 0.3, 6, r_top=0.02)
    for (cx, cy, r_) in ((-0.22, 1.72, 12), (-0.07, 1.75, -4)):
        b.col('#F2F2EE')
        b.obox(VX, (cx, cy, 0.018), (0.1, 0.26, 0.02), rot_z=r_)
        b.col('#2F5FA8')
        b.obox(VX, (cx, cy + 0.05, 0.036), (0.09, 0.03, 0.018), rot_z=r_)
    for (cx, cy, r_) in ((-0.1, 0.2, 4), (0.07, 0.22, -6)):
        b.col('#E8E4D8')
        b.obox(VX, (cx, cy, 0.012), (0.105, 0.275, 0.022), rot_z=r_)
        b.col('#3A3A3E')
        b.obox(VX, (cx, cy - 0.02, 0.055), (0.1, 0.23, 0.07), rot_z=r_)
    cbox('#3A3F4A', (-W + 0.03, 1.08, 0), (-W + 0.3, 1.38, 0.44))
    cbox('#D9722E', (-W + 0.3, 1.13, 0.08), (-W + 0.33, 1.33, 0.26))
    ctube('#D8B98A', (-0.3, D - 0.20, 0.02), (-0.3, D - 0.08, 0.58), 0.05, 4)
    ctube('#2A2B2E', (-0.3, D - 0.08, 0.58), (-0.3, D - 0.021, 0.854), 0.016, 5)
    cbox('#B08A5A', (W - 0.5, 2.05, 0), (W - 0.06, 2.6, 0.3))
    cbox('#D8C9A0', (W - 0.502, 2.3, 0), (W - 0.5, 2.36, 0.3))
    ccyl('#3F6B4A', (W - 0.28, 3.1), 0.11, 0, 0.27, 10, r_top=0.13)
    for k in range(6):
        b.col('#8C2F2F' if k % 2 == 0 else '#D8C9A0')
        b.quad(FAB, (-0.42, 1.5 + k * 0.15, 0.004), (0.18, 1.5 + k * 0.15, 0.004), (0.18, 1.65 + k * 0.15, 0.004), (-0.42, 1.65 + k * 0.15, 0.004), face=(0, 0, 1))

    # ---- markers
    b.spawn('player', (-0.05, 1.5, 0.02), look=90)
    b.zone('room217', (-W, 0.0, 0.0), (W, D, HT), cam=2.1, label='Room 217', place='ah2')
    b.light('tube217', (-W + 0.35, 1.9, 2.45), color='#EEF3FF', power=11.0, range=7.5)
    b.marker('sound', 'fan217', (0.0, 1.85, 2.5), kind='fan', radius=5.0)
    for (name, loc) in (('switch', (-0.06, 0.03, 1.32)), ('regulator', (-W + 0.04, 1.18, 1.31)), ('bed', (-W + 0.5, 2.4, 0.6)), ('desk', (W - 0.3, 2.95, 0.8)),
                        ('laptop', (W - 0.27, 2.38, 0.85)), ('almirah', (0.55, 0.62, 1.1)), ('bucket', (1.13, 1.0, 0.3)), ('window', (0.0, D - 0.1, 1.5)),
                        ('whiteboard', (-W + 0.03, 1.9, 1.5)), ('door', (-0.757, 0.0, 1.0)), ('pillow', (-W + 0.48, 3.13, 0.72)), ('fan', (0.0, 1.85, 2.6)),
                        ('mirror', (W - 0.25, 1.0, 1.4))):
        b.marker('hostel', name, loc)
    b.marker('prop', 'room_ball', (-0.05, D - 0.25, 0.0), kind='tennis')
    b.marker('prop', 'room_bottle', (0.3, 3.2, 0.0), kind='bottle')


def corridor_decor():
    """What makes the first-floor corridor outside 217 look lived in, and the attendant's desk downstairs."""
    z = F[1]
    yw = CORR[1]
    # notice board between the doors of 216 and 217
    nx0, nx1 = -2.76, -1.53
    cbox('#8A5A3A', (nx0, yw - 0.03, z + 1.12), (nx1, yw, z + 2.02), m=WOODV)
    cbox('#3E6B4A', (nx0 + 0.05, yw - 0.034, z + 1.17), (nx1 - 0.05, yw - 0.03, z + 1.86), m=FAB)
    for (px, pz, w, h, c) in ((nx0 + 0.84, 1.22, 0.14, 0.1, '#F2E26B'), (nx0 + 0.12, 1.2, 0.2, 0.12, '#BFE0F0')):
        cbox(c, (px, yw - 0.037, z + pz), (px + w, yw - 0.035, z + pz + h))
    b.sign('nb_title', ((nx0 + nx1) / 2, yw - 0.036, z + 1.94), -90, 'HOSTEL {name}  NOTICE BOARD', 1.12, 0.1, bg='#6B1F2A', fg='#ffffff')
    b.sign('nb_a', (nx0 + 0.3, yw - 0.038, z + 1.62), -90, 'NOTICE|In-time 10:30 pm|Late? Gate pe register.|- Warden', 0.38, 0.32, bg='#FFFDF0', fg='#222222')
    b.sign('nb_b', (nx0 + 0.68, yw - 0.038, z + 1.48), -90, 'LOST|ek neeli chappal|(left wali)|Room 219', 0.3, 0.26, bg='#FDE9A8', fg='#3A2A10', font='hand')
    b.sign('nb_c', (nx0 + 1.03, yw - 0.038, z + 1.6), -90, 'QT CRICKET|Sunday 5 pm|Wing vs Wing|bat le aana', 0.3, 0.34, bg='#F3F8FF', fg='#16305E')
    b.marker('hostel', 'notice', ((nx0 + nx1) / 2, yw - 0.3, z + 1.5))

    def rack(x0):
        for lv in (0.2, 0.42):
            cbox('#6E7478', (x0, yw - 0.27, z + lv), (x0 + 0.56, yw - 0.01, z + lv + 0.015))
        for lx in (x0, x0 + 0.54):
            for ly in (yw - 0.27, yw - 0.03):
                cbox('#6E7478', (lx, ly, z), (lx + 0.02, ly + 0.02, z + 0.435))
        for lv in (0.0, 0.215, 0.435):
            for s in range(2):
                if random.random() < 0.8:
                    xx = x0 + 0.05 + s * 0.25
                    c = random.choice(SHOEC)
                    cbox(c, (xx, yw - 0.26, z + lv + 0.005), (xx + 0.09, yw - 0.03, z + lv + 0.085))
                    cbox(c, (xx + 0.11, yw - 0.26, z + lv + 0.005), (xx + 0.2, yw - 0.03, z + lv + 0.085))
        b.collider_box((x0 + 0.28, yw - 0.14, z + 0.26), (0.28, 0.14, 0.26), name='rack')

    for k in (4, 6, 8, 9, 11, 13):
        rack(slot_x(k) + 1.5)
    for k in (5, 7, 8, 10, 12):                                          # door mats
        dxc = slot_x(k) + 0.725
        b.col(random.choice(['#8C2F2F', '#3E6B4A', '#6B6F78', '#2F5FA8']))
        b.quad(FAB, (dxc - 0.3, yw - 0.44, z + 0.004), (dxc + 0.3, yw - 0.44, z + 0.004), (dxc + 0.3, yw - 0.05, z + 0.004), (dxc - 0.3, yw - 0.05, z + 0.004), face=(0, 0, 1))
    for k in (3, 5, 7, 10, 12, 14):                                      # chappals left outside the doors
        cx = slot_x(k) + 0.2 + random.uniform(-0.1, 0.1)
        for s in (0, 1):
            b.col('#F2F2EE')
            b.obox(VX, (cx + s * 0.14, yw - 0.2, z + 0.014), (0.1, 0.26, 0.02), rot_z=random.uniform(-25, 25))
            b.col(random.choice(SHOEC))
            b.obox(VX, (cx + s * 0.14, yw - 0.15, z + 0.03), (0.09, 0.03, 0.016), rot_z=0)
    # the folding clothes stand by the rail
    sx_, sy_ = 4.6, 11.08
    for dx in (-0.55, 0.55):
        ctube('#C9CED6', (sx_ + dx, sy_ - 0.25, z), (sx_ + dx, sy_ + 0.25, z + 1.0), 0.012, 5)
        ctube('#C9CED6', (sx_ + dx, sy_ + 0.25, z), (sx_ + dx, sy_ - 0.25, z + 1.0), 0.012, 5)
    for k in range(5):
        ctube('#C9CED6', (sx_ - 0.58, sy_ - 0.3 + k * 0.15, z + 1.0), (sx_ + 0.58, sy_ - 0.3 + k * 0.15, z + 1.0), 0.006, 4)
    for (dx, k, c, w, d) in ((-0.35, 0, '#B73A32', 0.4, 0.5), (0.15, 1, '#E8E4D8', 0.45, 0.45), (-0.1, 3, '#2F5FA8', 0.5, 0.55), (0.35, 4, '#3E3E46', 0.3, 0.35)):
        cloth(c, (sx_ + dx, sy_ - 0.3 + k * 0.15, z + 0.998), w, d)
    b.collider_box((sx_, sy_, z + 0.5), (0.6, 0.33, 0.5), name='stand')
    b.marker('prop', 'corr_dustbin', (-0.6, 11.0, z), kind='dustbin')
    b.marker('prop', 'corr_chair', (7.6, 11.15, z), kind='chair')
    b.marker('prop', 'corr_bucket', (2.55, 12.8, z), kind='bucket')
    b.npc('wing_a', (6.3, 11.2, z), look=-90, role='wingie', pose='stand', line='Lite le yaar, compre abhi door hai.')
    # two talking at the cooler by the corner washroom, out of the way of whoever walks past
    b.npc('wing_b', (-25.15, 11.15, z), look=0, role='wingie', pose='stand', sex='m', line='Cooler ka paani aaj thanda hai. Chamatkar.')
    b.npc('wing_c', (-24.05, 11.15, z), look=180, role='wingie', pose='stand', sex='m', line='Bottle bharne aaya tha. Aadha ghanta ho gaya, gappe hi khatam nahi ho rahe.')
    for k, num in ((5, 214), (6, 215), (7, 216), (9, 218), (10, 219)):
        b.marker('hostel', f'knock_{num}', (slot_x(k) + 0.725, yw - 0.05, z + 1.1), num=num)

    # ---- ground floor: the attendant's desk by the entrance
    z0 = F[0]
    cbox('#A9774B', (0.4, 11.3, z0 + 0.72), (1.6, 11.85, z0 + 0.76), m=WOODV)
    cbox('#8A5A3A', (0.42, 11.8, z0), (1.58, 11.82, z0 + 0.72), m=WOODV)
    for x in (0.42, 1.56):
        cbox('#8A5A3A', (x, 11.32, z0), (x + 0.02, 11.8, z0 + 0.72), m=WOODV)
    cbox('#22304F', (0.75, 11.42, z0 + 0.76), (1.15, 11.7, z0 + 0.785))            # the register
    cbox('#F3F3EF', (0.77, 11.44, z0 + 0.785), (1.13, 11.68, z0 + 0.79))
    ccyl('#C4281C', (1.0, 10.98), 0.22, z0, z0 + 0.44, 10)                         # stool
    b.collider_box((1.0, 11.32, z0 + 0.4), (0.62, 0.54, 0.4), name='desk')
    b.npc('attendant', (1.0, 11.0, z0), look=90, role='guard', pose='sit', line='10:30 ke baad aaye toh register mein entry karna, beta.')
    b.sign('register', (1.0, 11.826, z0 + 0.45), 90, 'ENTRY REGISTER|In-time 10:30 pm', 0.8, 0.22, bg='#6B1F2A', fg='#ffffff')


def washroom(i, sx, sy):
    """The washroom of the corner tower (sx, sy) on floor i, in a frame whose z = 0 is that floor. Written in the
    (+x, +y) quadrant (a = |x|, c = |y|): the doorway is at a = 27.57, c 11.73..13.04, straight off the corridor corner.
    Toilets along the outer wall, bathing stalls along the wall away from the courtyard, basins on the corridor side."""
    A0, A1, C0, C1 = HX0, HX1, HY0, HY1
    e, TH, HT = 0.006, WD[2] - 0.05, H - SL
    ax, ay = ('x', 'X') if sx > 0 else ('X', 'x'), ('y', 'Y') if sy > 0 else ('Y', 'y')
    tag = f'{i}{"n" if sy > 0 else "s"}{"e" if sx > 0 else "w"}'
    home = (i == 1 and sx < 0 and sy > 0)                 # the one nearest to room 217 has a little more in it

    def sk(letters):
        """box faces to skip, given in quadrant directions (a, A, c, C for low/high |x| and |y|; z, Z)"""
        return ''.join({'a': ax[0], 'A': ax[1], 'c': ay[0], 'C': ay[1]}.get(k, k) for k in letters)

    def q(a, c):
        return (sx * a, sy * c)

    def bx(m, c, lo, hi, skip=''):
        if c:
            b.col(c)
        b.box(m, (sx * lo[0], sy * lo[1], lo[2]), (sx * hi[0], sy * hi[1], hi[2]), skip=sk(skip))

    def quad(m, c, pts, face):
        if c:
            b.col(c)
        b.quad(m, *[(sx * p[0], sy * p[1], p[2]) for p in pts], face=(sx * face[0], sy * face[1], face[2]))

    def solid(a0, c0, a1, c1, z1, name, z0=0.0):
        b.collider_box((sx * (a0 + a1) / 2, sy * (c0 + c1) / 2, (z0 + z1) / 2), ((a1 - a0) / 2, (c1 - c0) / 2, (z1 - z0) / 2), name=name)

    # ---- tiles on the floor and up the walls, a black trim on top of them
    quad(TILET, None, [(A0, C0, 0.008), (A1, C0, 0.008), (A1, C1, 0.008), (A0, C1, 0.008)], (0, 0, 1))
    for (a, c0, c1, f) in ((A0 + e, WD[1], C1, 1), (A1 - e, C0, C1, -1)):
        quad(TILEW, None, [(a, c0, 0), (a, c1, 0), (a, c1, TH), (a, c0, TH)], (f, 0, 0))
        bx(VX, '#2A2B2E', (min(a, a + f * 0.014), c0, TH), (max(a, a + f * 0.014), c1, TH + 0.04), 'cCz' + ('a' if f > 0 else 'A'))
    for (c, f) in ((C0 + e, 1), (C1 - e, -1)):
        quad(TILEW, None, [(A0, c, 0), (A1, c, 0), (A1, c, TH), (A0, c, TH)], (0, f, 0))
        bx(VX, '#2A2B2E', (A0, min(c, c + f * 0.014), TH), (A1, max(c, c + f * 0.014), TH + 0.04), 'aAz' + ('c' if f > 0 else 'C'))

    # ---- basins on your left as you come in: black stone counter, three white bowls, a long mirror
    c0, c1 = 13.45, 16.0
    bx(VX, '#232326', (A0, c0, 0.8), (A0 + 0.55, c1, 0.84), 'a')
    bx(VX, '#232326', (A0, c0, 0.84), (A0 + 0.03, c1, 0.98), 'az')
    for c in (c0, c1 - 0.04):
        bx(TILEW, None, (A0, c, 0), (A0 + 0.5, c + 0.04, 0.8), 'azZ')
    for c in (13.92, 14.72, 15.52):
        p = q(A0 + 0.29, c)                               # sunk into the stone: two discs, white rim and grey bowl
        for (col, r, z, n) in (('#F2F2EE', 0.2, 0.843, 10), ('#B4BEC3', 0.15, 0.845, 8)):
            b.col(col)
            b.poly(VX, [(p[0] + r * math.cos(k * 2 * math.pi / n), p[1] + r * math.sin(k * 2 * math.pi / n), z) for k in range(n)], face=(0, 0, 1))
        bx(VX, STEEL, (A0 + 0.055, c - 0.014, 0.84), (A0 + 0.085, c + 0.014, 0.975), 'zZ')
        bx(VX, STEEL, (A0 + 0.055, c - 0.014, 0.955), (A0 + 0.19, c + 0.014, 0.98), 'a')
    bx(VX, '#3A3A3E', (A0 + e, 13.6, 1.05), (A0 + 0.02, 15.85, 1.95), 'a')
    quad(MIRROR, None, [(A0 + 0.022, 13.63, 1.08), (A0 + 0.022, 15.82, 1.08), (A0 + 0.022, 15.82, 1.92), (A0 + 0.022, 13.63, 1.92)], (1, 0, 0))
    solid(A0, c0, A0 + 0.55, c1, 0.84, 'basin')
    # two urinals further along the same wall
    for c in (16.45, 17.05):
        bx(VX, '#F2F2EE', (A0 + e, c - 0.17, 0.55), (A0 + 0.3, c + 0.17, 1.15), 'a')
        quad(VX, '#D4D9DA', [(A0 + 0.303, c - 0.12, 0.62), (A0 + 0.303, c + 0.12, 0.62), (A0 + 0.303, c + 0.12, 1.08), (A0 + 0.303, c - 0.12, 1.08)], (1, 0, 0))
        bx(VX, STEEL, (A0 + 0.05, c - 0.012, 1.15), (A0 + 0.075, c + 0.012, 1.42), 'az')
    bx(TILEW, None, (A0 + e, 16.73, 0.45), (A0 + 0.42, 16.77, 1.45), 'a')
    solid(A0, 16.2, A0 + 0.42, 17.25, 1.3, 'urinal')

    # ---- five toilets along the outer wall; the doors are shut, green or red says whether somebody is in there
    af, cr = A1 - 1.35, C1 - 1.35                         # the fronts of the two rows
    n = 5
    w = (cr - C0) / n
    bx(TILEW, None, (af, C0, 0), (af + 0.06, cr, TH), 'zcC')
    for k in range(1, n):
        bx(TILEW, None, (af + 0.06, C0 + k * w - 0.03, 0), (A1, C0 + k * w + 0.03, TH), 'zaA')
    for k in range(n):
        d0 = C0 + k * w + (w - 0.75) / 2
        bx(VX, '#E2D8BC', (af - 0.022, d0, 0.06), (af, d0 + 0.75, 1.93), 'A')
        bx(VX, '#8C8C86', (af - 0.036, d0 + 0.06, 1.0), (af - 0.022, d0 + 0.15, 1.04), 'A')
        quad(VX, '#3F8C5A' if (k + i + sx) % 3 else '#C4281C', [(af - 0.024, d0 + 0.07, 1.06), (af - 0.024, d0 + 0.11, 1.06), (af - 0.024, d0 + 0.11, 1.1), (af - 0.024, d0 + 0.07, 1.1)], (-1, 0, 0))
    solid(af, C0, A1, C1, TH, 'stalls')

    # ---- three bathing stalls along the far wall; the first stands open
    a0 = A0 + 0.55
    m = 3
    w = (af - a0) / m
    for k in range(m + 1):
        a = a0 + k * w
        bx(TILEW, None, (a - 0.03, cr, 0), (a + 0.03, C1, TH), 'zC')
        if k == m:
            continue
        d0 = a + (w - 0.75) / 2
        bx(TILEW, None, (a + 0.03, cr, 0), (d0, cr + 0.06, TH), 'za')
        bx(TILEW, None, (d0 + 0.75, cr, 0), (a + w - 0.03, cr + 0.06, TH), 'zA')
        bx(TILEW, None, (d0, cr, 1.95), (d0 + 0.75, cr + 0.06, TH), 'aA')
        if k == 0:
            bx(VX, '#E2D8BC', (d0 + 0.72, cr + 0.06, 0.06), (d0 + 0.75, cr + 0.8, 1.93), 'zc')      # leaf swung in
            for (p0, p1, r0, r1) in ((a - 0.03, a + 0.03, cr, C1), (a + w - 0.03, a + w + 0.03, cr, C1), (a, d0, cr, cr + 0.06), (d0 + 0.75, a + w, cr, cr + 0.06)):
                solid(p0, r0, p1, r1, TH, 'stall')
        else:
            bx(VX, '#E2D8BC', (d0, cr - 0.022, 0.06), (d0 + 0.75, cr, 1.93), 'C')
            bx(VX, '#8C8C86', (d0 + 0.6, cr - 0.036, 1.0), (d0 + 0.69, cr - 0.022, 1.04), 'C')
    solid(a0 + w, cr, af, C1, TH, 'stalls')
    # inside the open one: tap, shower, the bucket and the mug, soap on its ledge
    am = a0 + w / 2
    bx(VX, STEEL, (am - 0.3, C1 - 0.13, 0.93), (am - 0.27, C1 - e, 0.96), 'C')
    bx(VX, STEEL, (am - 0.305, C1 - 0.14, 0.87), (am - 0.265, C1 - 0.1, 0.96))
    bx(VX, STEEL, (am + 0.05, C1 - 0.03, 1.1), (am + 0.07, C1 - 0.01, 1.98), 'zC')
    bx(VX, STEEL, (am + 0.05, C1 - 0.24, 1.96), (am + 0.07, C1 - 0.01, 1.98), 'C')
    ccyl(STEEL, q(am + 0.06, C1 - 0.25), 0.05, 1.9, 1.96, 6)

    def tub(c, a, cc, mug=None):
        """a lean hostel bucket: eight sides, water in it"""
        p = q(a, cc)
        ccyl(c, p, 0.135, 0.008, 0.31, 8, r_top=0.17, cap=False)
        b.col('#9FC4D8')
        b.poly(VX, [(p[0] + 0.162 * math.cos(k * math.pi / 4), p[1] + 0.162 * math.sin(k * math.pi / 4), 0.27) for k in range(8)], face=(0, 0, 1))
        if mug:
            ccyl(mug, q(a + 0.17, cc - 0.16), 0.055, 0.008, 0.11, 6)

    if home:
        x, y = q(am - 0.25, C1 - 0.42)
        bucket('#2F6FB7', x, y, 0.008, mug='#C4281C')
    else:
        tub(('#2F6FB7', '#C4281C', '#3F8C5A')[(i + sx + sy) % 3], am - 0.25, C1 - 0.42, mug='#E9B928')
        solid(am - 0.41, C1 - 0.58, am - 0.09, C1 - 0.26, 0.31, 'bucket')
    bx(VX, '#F0C8C0', (am + 0.25, C1 - 0.1, 1.0), (am + 0.33, C1 - 0.01, 1.02), 'C')

    # ---- the corner beside them: the geyser, and everybody's buckets waiting under it for the hot water
    ccyl('#F2F2EE', q(A0 + 0.28, C1 - 0.3), 0.2, 2.25, 2.8, 10)
    bx(VX, '#8E9498', (A0 + 0.27, C1 - 0.04, 2.2), (af, C1 - 0.02, 2.225), 'C')
    tub('#C4281C', A0 + 0.27, C1 - 0.25)
    tub('#3F8C5A' if (i + sy) % 2 else '#E9B928', A0 + 0.25, C1 - 0.63)
    if home:
        tub('#E9B928', A0 + 0.27, C1 - 1.0, mug='#2F6FB7')
    solid(A0, cr, a0 - 0.03, C1, 0.5, 'queue')

    # ---- the frosted louvres (the same small high windows the tower shows outside), two tube lights
    z0, z1 = 2.12, 2.57
    for c in LOUV_Y:
        quad(VX, '#DCE5E6', [(A1 - e - 0.004, c - 0.4, z0), (A1 - e - 0.004, c + 0.4, z0), (A1 - e - 0.004, c + 0.4, z1), (A1 - e - 0.004, c - 0.4, z1)], (-1, 0, 0))
        for zz in (z0 - 0.03, z0 + 0.14, z0 + 0.29, z1 - 0.01):
            bx(VX, '#E4DCC4', (A1 - 0.03, c - 0.42, zz), (A1 - e, c + 0.42, zz + 0.04), 'AcC')
    for a in LOUV_X:
        quad(VX, '#DCE5E6', [(a - 0.4, C1 - e - 0.004, z0), (a + 0.4, C1 - e - 0.004, z0), (a + 0.4, C1 - e - 0.004, z1), (a - 0.4, C1 - e - 0.004, z1)], (0, -1, 0))
        for zz in (z0 - 0.03, z0 + 0.14, z0 + 0.29, z1 - 0.01):
            bx(VX, '#E4DCC4', (a - 0.42, C1 - 0.03, zz), (a + 0.42, C1 - e, zz + 0.04), 'CaA')
    for a in (28.9, 31.0):
        bx(VX, '#F3F3EF', (a - 0.05, 14.0, HT - 0.05), (a + 0.05, 15.24, HT), 'Z')
        bx(ETB, None, (a - 0.02, 14.04, HT - 0.085), (a + 0.02, 15.2, HT - 0.05), 'Z')

    # ---- the water cooler beside the doorway, against the wall of the pipe shaft, its taps to the corridor
    k0, k1, r0, r1 = 26.0, 26.6, 12.54, 13.04
    bx(VX, '#6E7478', (k0 + 0.04, r0 + 0.04, 0), (k1 - 0.04, r1, 0.08), 'zZC')
    bx(VX, STEEL, (k0, r0, 0.08), (k1, r1, 1.2), 'CZ')
    bx(VX, '#2F6FB7', (k0, r0, 1.2), (k1, r1, 1.3), 'Cz')
    bx(VX, '#8E9498', (k0 + 0.05, r0 - 0.16, 0.62), (k1 - 0.05, r0, 0.66), 'C')
    for (a, c) in ((k0 + 0.18, '#C4281C'), (k1 - 0.18, '#2F6FB7')):
        bx(VX, '#6E7478', (a - 0.015, r0 - 0.075, 0.92), (a + 0.015, r0, 0.95), 'C')
        bx(VX, c, (a - 0.02, r0 - 0.08, 0.88), (a + 0.02, r0 - 0.05, 0.92), 'Z')
    ccyl(STEEL, q(k0 + 0.18, r0 - 0.08), 0.032, 0.66, 0.75, 6)
    solid(k0 - 0.01, r0 - 0.1, k1 + 0.01, r1, 1.3, 'cooler')

    # ---- markers
    x, y = rng(sx * (A0 - 0.1), sx * A1), rng(sy * C0, sy * C1)
    b.zone(f'wash{tag}', (x[0], y[0], 0.0), (x[1], y[1], HT), cam=2.2, label='Washroom', place='ah2')
    b.light(f'wash{tag}', (sx * 29.8, sy * 14.8, HT - 0.35), color='#EEF3FF', power=10.0, range=9.0)
    b.marker('hostel', f'cooler{tag}', (sx * (k0 + k1) / 2, sy * (r0 - 0.25), 1.0))
    b.marker('hostel', f'washbucket{tag}', (*q(am - 0.1, C1 - 0.5), 0.3))
    b.marker('hostel', f'basin{tag}', (*q(A0 + 0.55, 14.72), 1.0))
    if home:
        # one hum for all twelve coolers: the plugin keeps it at the one nearest to the player
        b.marker('sound', 'cooler', (*q((k0 + k1) / 2, 12.8), 0.6), kind='fridge', radius=4.5)
        b.marker('prop', 'wash_bucket', (*q(29.6, 16.4), 0.008), kind='bucket')
        b.marker('prop', 'wash_mug', (*q(29.9, 16.75), 0.008), kind='mug')
    if home:                                              # (a sign is a draw call of its own: one is enough)
        b.sign(f'washroom{tag}', (sx * 27.335, sy * (WD[0] + WD[1]) / 2, WD[2] + 0.2), 180 if sx > 0 else 0, 'WASHROOM', 0.7, 0.16, bg='#6B1F2A', fg='#ffffff')


def stairs_decor():
    """Floor boards and fire extinguishers on the first-floor landings of the two stair halls."""
    z = F[1]
    for sx in (1, -1):
        # on the side wall of the landing, seen as you turn in from 217's side
        b.sign(f'floor1_{"e" if sx > 0 else "w"}', (sx * 24.55, -(SHY - 0.008), z + 1.95), 90,
               'FIRST FLOOR|Rooms 201 - 264|Neeche: bahar ka rasta', 0.95, 0.42, bg='#6B1F2A', fg='#ffffff')
        x, y = sx * 24.75, SHY - 0.09
        ccyl('#C4281C', (x, y), 0.07, z + 0.95, z + 1.4, 8)
        ccyl('#1B1B1F', (x, y), 0.03, z + 1.4, z + 1.47, 6)
        cbox('#1B1B1F', (x - 0.04, y - 0.02, z + 0.9), (x + 0.04, y + 0.02, z + 0.95))


# ==COMMON ROOM, INSIDE==
CRP = b.vmat('plaster_common_vc')                          # its own paint: the game lights it with the tubes


def common_room():
    """The furnished common room of AH-2, z from its floor. Everything that moves or glows (fans, tubes, the TV
    picture, bats, cards, phones) is drawn by src/plugins/hostel/common.ts at the MK_common_* markers."""
    X0, Y0, X1, Y1 = CRI
    e, HT = 0.006, CRH
    rnd = random.Random(4217)                              # own dice: room 217 must come out as before
    PAINT, SCUFF, GREYT = '#E9E0C9', '#B3A483', '#6B6C66'
    YF = Y1 - 0.35                                         # face of the window wall beside the recess
    RX0, RX1, RZ = 12.25, 17.65, 2.12                      # the recess and the underside of its lintel

    # ---- paint: ceiling, four walls, the deep recess round the wide window
    def pane_x(y, f, x0, x1, z0, z1, c=PAINT):
        b.col(c)
        b.quad(CRP, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), face=(0, f, 0))

    def pane_y(x, f, y0, y1, z0, z1, c=PAINT):
        b.col(c)
        b.quad(CRP, (x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1), face=(f, 0, 0))

    b.col('#F0EDE4')
    b.quad(CRP, (X0, Y0, HT - e), (X1, Y0, HT - e), (X1, YF, HT - e), (X0, YF, HT - e), face=(0, 0, -1))
    pane_x(YF, -1, X0, RX0, 0, HT)
    pane_x(YF, -1, RX1, X1, 0, HT)
    pane_x(YF, -1, RX0, RX1, RZ, HT)
    b.col('#D8D1BE')
    b.quad(CRP, (RX0, YF, RZ), (RX1, YF, RZ), (RX1, Y1, RZ), (RX0, Y1, RZ), face=(0, 0, -1))
    pane_y(RX0, 1, YF, Y1, 0, RZ, '#E2DAC6')
    pane_y(RX1, -1, YF, Y1, 0, RZ, '#E2DAC6')
    for (x0, x1) in ((X0, RX0), (RX1, X1)):
        b.collider_box(((x0 + x1) / 2, (YF + Y1) / 2, HT / 2), ((x1 - x0) / 2, 0.175, HT / 2), name='cr_pier')
    b.collider_box(((RX0 + RX1) / 2, (YF + Y1) / 2, (RZ + HT) / 2), ((RX1 - RX0) / 2, 0.175, (HT - RZ) / 2), name='cr_lintel')
    for (sy, xc) in CRW:
        yw, (a0, a1) = (Y1 - e, (RX0, RX1)) if sy == 1 else (Y0 + e, (X0, X1))
        w0, w1, top = xc - CW_W / 2, xc + CW_W / 2, RZ if sy == 1 else HT
        for (x0, x1, z0, z1) in ((a0, w0, 0, top), (w1, a1, 0, top), (w0, w1, 0, CW_Z0), (w0, w1, CW_Z1, top)):
            pane_x(yw, -sy, x0, x1, z0, z1)
        # the four panes, and a white handle on every leaf
        yg = sy * (CR[3] - 0.115)
        for k in range(4):
            p = (CW_W - 0.1) / 4
            xa = w0 + 0.05 + k * p + 0.05
            b.quad(GLASS, (xa, yg, CW_Z0 + 0.09), (xa + p - 0.1, yg, CW_Z0 + 0.09), (xa + p - 0.1, yg, CW_Z1 - 0.09), (xa, yg, CW_Z1 - 0.09))
            xh = xa - 0.05 if k in (1, 3) else xa + p - 0.05
            y0, y1 = rng(yg - sy * 0.05, yg - sy * 0.075)
            cbox('#F6F5F0', (xh - 0.06, y0, 1.37), (xh + 0.06, y1, 1.395))
    pane_y(X1 - e, -1, Y0, YF, 0, HT)
    for (y0, y1, z0, z1) in ((Y0, CRD[0], 0, HT), (CRD[1], YF, 0, HT), (CRD[0], CRD[1], 2.2, HT)):
        pane_y(X0 + e, 1, y0, y1, z0, z1)
    # skirting of the floor tile
    b.col(GREYT)
    for (lo, hi) in (((X0, YF - 0.014, 0), (RX0, YF, 0.09)), ((RX0, Y1 - 0.014, 0), (RX1, Y1, 0.09)), ((RX1, YF - 0.014, 0), (X1, YF, 0.09)),
                     ((X0, Y0, 0), (X1, Y0 + 0.014, 0.09)), ((X1 - 0.014, Y0, 0), (X1, YF, 0.09)),
                     ((X0, Y0, 0), (X0 + 0.014, CRD[0], 0.09)), ((X0, CRD[1], 0), (X0 + 0.014, YF, 0.09))):
        b.box(CRP, lo, hi, skip='z' + ('xXY' if hi[0] - lo[0] > hi[1] - lo[1] and lo[1] > 0 else 'xXy' if hi[0] - lo[0] > hi[1] - lo[1] else 'yY' + ('X' if lo[0] > 14 else 'x')))
    # years of shoulders, chairs and footballs: soft smudges low on the walls, a few dark ticks
    pc, sc = hex_rgb(PAINT), hex_rgb(SCUFF)
    mid = tuple(pc[i] * 0.45 + sc[i] * 0.55 for i in range(3)) + (1.0,)
    for (x0, x1, z0, z1, y, f) in ((12.6, 14.6, 0.09, 0.62, Y1 - e, -1), (14.9, 17.3, 0.09, 0.45, Y1 - e, -1), (10.2, 11.9, 0.09, 0.8, YF, -1),
                                   (14.2, 18.8, 0.09, 0.7, Y0 + e, 1)):
        yy = y + f * 0.004
        b.poly(CRP, [(x0, yy, z0), (x1, yy, z0), (x1 - 0.2, yy, z1), (x0 + 0.2, yy, z1)], face=(0, f, 0), cols=[mid, mid, pc, pc])
    for (y0, y1, z1) in ((-3.6, -0.9, 0.7), (0.2, 3.0, 0.95)):
        b.poly(CRP, [(X1 - e - 0.004, y0, 0.09), (X1 - e - 0.004, y1, 0.09), (X1 - e - 0.004, y1 - 0.2, z1), (X1 - e - 0.004, y0 + 0.2, z1)],
               face=(-1, 0, 0), cols=[mid, mid, pc, pc])
    b.col('#8F8470')
    for _ in range(9):
        x, z, d = rnd.uniform(RX0 + 0.2, RX1 - 0.3), rnd.uniform(0.3, 0.72), rnd.uniform(0.03, 0.09)
        b.tri(CRP, (x, Y1 - e - 0.004, z), (x + d, Y1 - e - 0.004, z + rnd.uniform(-0.02, 0.02)), (x + d * 0.5, Y1 - e - 0.004, z + 0.012), face=(0, -1, 0))
    b.col('#5E5A50')                                       # the round box in the ceiling where a lamp once hung
    b.poly(CRP, [(18.3 + 0.06 * math.cos(k * math.pi / 4), 1.2 + 0.06 * math.sin(k * math.pi / 4), HT - 0.012) for k in range(8)], face=(0, 0, -1))

    # ---- the table-tennis table: 2.74 x 1.525 m, blue top, red apron and castor frame, black legs
    tx, ty = 14.3, 0.0
    BLUE, RED = '#1F4FA6', '#B3262B'
    cbox(BLUE, (tx - 1.37, ty - 0.7625, 0.735), (tx + 1.37, ty + 0.7625, 0.76), skip='z')
    b.col('#F1F1EC')
    for (x0, y0, x1, y1) in ((-1.37, -0.7625, 1.37, -0.7425), (-1.37, 0.7425, 1.37, 0.7625), (-1.37, -0.7425, -1.35, 0.7425), (1.35, -0.7425, 1.37, 0.7425), (-1.35, -0.004, 1.35, 0.004)):
        b.quad(VX, (tx + x0, ty + y0, 0.7615), (tx + x1, ty + y0, 0.7615), (tx + x1, ty + y1, 0.7615), (tx + x0, ty + y1, 0.7615), face=(0, 0, 1))
    for f in (-1, 1):
        for h in (-1, 1):                                  # the apron, open in the middle where the halves fold
            x0, x1 = rng(tx + h * 0.05, tx + h * 1.355)
            cbox(RED, (x0, ty + f * 0.74 - 0.014, 0.665), (x1, ty + f * 0.74 + 0.014, 0.735), skip='Z')
        cbox(RED, (tx + f * 1.35 - 0.014, ty - 0.726, 0.665), (tx + f * 1.35 + 0.014, ty + 0.726, 0.735), skip='yYZ')
        for s_ in (-1, 1):
            cbox(BLK, (tx + f * 1.08 - 0.03, ty + s_ * 0.6 - 0.03, 0), (tx + f * 1.08 + 0.03, ty + s_ * 0.6 + 0.03, 0.7), skip='zZ')
            cbox(BLK, (tx + f * 0.4 - 0.025, ty + s_ * 0.46 - 0.025, 0.16), (tx + f * 0.4 + 0.025, ty + s_ * 0.46 + 0.025, 0.7), skip='zZ')
            x0, x1 = rng(tx + f * 0.4, tx + f * 1.08)
            cbox(RED, (x0, ty + s_ * 0.53 - 0.012, 0.5), (x1, ty + s_ * 0.53 + 0.012, 0.535), skip='xX')
            for cx in (-0.19, 0.19):                       # castors: a grey fork and a dark wheel
                wx, wy = tx + f * 0.4 + cx, ty + s_ * 0.46
                for q in (-1, 1):
                    disc('#2B2B2E', (wx, wy + q * 0.013, 0.05), 0.05, 'y' if q > 0 else '-y', 8)
                cbox('#A9ABAE', (wx - 0.02, wy - 0.02, 0.06), (wx + 0.02, wy + 0.02, 0.13), skip='zZ')
            cbox(RED, (tx + f * 0.4 - 0.27, ty + s_ * 0.46 - 0.03, 0.12), (tx + f * 0.4 + 0.27, ty + s_ * 0.46 + 0.03, 0.175))
        cbox(RED, (tx + f * 0.4 - 0.02, ty - 0.46, 0.24), (tx + f * 0.4 + 0.02, ty + 0.46, 0.275), skip='yY')
        cbox(BLK, (tx - 0.016, ty + f * 0.8 - 0.022, 0.68), (tx + 0.016, ty + f * 0.8 + 0.022, 0.92))        # net posts
    b.col('#1B2B55')
    b.quad(FAB, (tx, ty - 0.8, 0.765), (tx, ty + 0.8, 0.765), (tx, ty + 0.8, 0.9), (tx, ty - 0.8, 0.9))
    cbox('#F1F1EC', (tx - 0.004, ty - 0.8, 0.897), (tx + 0.004, ty + 0.8, 0.9125), skip='yY')
    b.collider_box((tx, ty, 0.38), (1.37, 0.7625, 0.38), name='crtt')
    b.collider_box((tx, ty, 0.836), (0.01, 0.8, 0.0765), name='crttnet')
    cbox('#D9D5C8', (tx - 0.42, ty + 0.05, 0.0), (tx - 0.02, ty + 0.34, 0.012), skip='z')                  # a newspaper lies under it
    b.marker('common', 'table', (tx, ty, 0.76), facing(0))

    # ---- the carrom board on its black folding stand, in front of the window
    kx, ky, kz = 14.75, 2.62, 0.74
    with b.at((kx, ky, 0), 3):
        cbox('#D8B27C', (-0.37, -0.37, kz - 0.02), (0.37, 0.37, kz), m=WOODV)
        for f in (-1, 1):
            y0, y1 = rng(f * 0.37, f * 0.445)
            cbox('#1D1A19', (-0.445, y0, kz - 0.03), (0.445, y1, kz + 0.025))
            cbox('#1D1A19', (y0, -0.37, kz - 0.03), (y1, 0.37, kz + 0.025), skip='yY')
        z = kz + 0.0015
        for f in (-1, 1):                                  # base lines, centre circle, pockets
            for (o, w, c) in ((0.255, 0.004, '#2A2420'), (0.222, 0.004, '#2A2420')):
                b.col(c)
                b.quad(VX, (-0.23, f * o - w, z), (0.23, f * o - w, z), (0.23, f * o + w, z), (-0.23, f * o + w, z), face=(0, 0, 1))
                b.quad(VX, (f * o - w, -0.23, z), (f * o + w, -0.23, z), (f * o + w, 0.23, z), (f * o - w, 0.23, z), face=(0, 0, 1))
            for h in (-1, 1):
                b.col('#141212')
                b.poly(VX, [(f * 0.34 + 0.03 * math.cos(k * math.pi / 4), h * 0.34 + 0.03 * math.sin(k * math.pi / 4), z) for k in range(8)], face=(0, 0, 1))
        b.col('#A5342C')
        for k in range(12):
            a0, a1 = k * math.pi / 6, (k + 1) * math.pi / 6
            b.quad(VX, *[(r * math.cos(a), r * math.sin(a), z) for (r, a) in ((0.082, a0), (0.088, a0), (0.088, a1), (0.082, a1))], face=(0, 0, 1))
        for f in (-1, 1):                                  # two crossed frames
            ctube(BLK, (f * 0.33, -0.3, kz - 0.03), (f * 0.33, 0.3, 0.0), 0.012, 4)
            ctube(BLK, (f * 0.33, 0.3, kz - 0.03), (f * 0.33, -0.3, 0.0), 0.012, 4)
            ctube(BLK, (-0.33, f * 0.3, 0.02), (0.33, f * 0.3, 0.02), 0.012, 4)
        b.collider_box((0, 0, 0.38), (0.445, 0.445, 0.38), name='carrom')
    b.marker('common', 'carrom', (kx, ky, kz), facing(0))

    # ---- the mattress in the north-east corner, under a purple printed sheet with green bands
    mx0, mx1, my0, my1, mz = 17.13, X1 - 0.03, 1.95, YF - 0.02, 0.13
    PUR, GRN = '#4B2C5E', '#7E9A3A'
    cbox('#5A3A6C', (mx0, my0, 0), (mx1, my1, mz - 0.004), m=FAB, skip='zZ')
    n = 15
    for k in range(n):
        x0, x1 = mx0 + (mx1 - mx0) * k / n, mx0 + (mx1 - mx0) * (k + 1) / n
        c = GRN if k % 5 == 2 else ('#6A4482' if k % 5 in (0, 4) else PUR)
        b.col(c)
        lift = 0.004 if k % 2 else 0.0                     # the sheet is not ironed
        b.quad(FAB, (x0, my0, mz), (x1, my0, mz), (x1, my1, mz + lift), (x0, my1, mz + lift), face=(0, 0, 1))
        b.quad(FAB, (x0, my0 - 0.004, 0.02 + lift * 4), (x1, my0 - 0.004, 0.03), (x1, my0 - 0.004, mz), (x0, my0 - 0.004, mz), face=(0, -1, 0))
    for k in range(4):
        cbox(GRN if k % 2 else '#8E6AA6', (mx0 + 0.03, my0 + 0.2 + k * 0.45, mz + 0.004), (mx1 - 0.03, my0 + 0.23 + k * 0.45, mz + 0.0055), m=FAB, skip='zxXyY')
    with b.at((18.78, 2.3, mz), 78):
        cbox('#D9D2C0', (-0.28, -0.17, 0.0), (0.28, 0.17, 0.085), m=FAB, skip='z')
        cbox('#8FA9C4', (-0.283, -0.172, 0.02), (-0.2, 0.172, 0.088), m=FAB, skip='z')
    b.collider_box(((mx0 + mx1) / 2, (my0 + my1) / 2, mz / 2), ((mx1 - mx0) / 2, (my1 - my0) / 2, mz / 2), name='mattress')
    b.marker('common', 'mat', ((mx0 + mx1) / 2, (my0 + my1) / 2, mz), facing(0), scale=((mx1 - mx0) / 2, (my1 - my0) / 2, 0.1))
    # who sits where on it: two at cards, one leaning in the corner with his phone, and a place for the player
    for (name, x, y, look) in (('cards_a', 17.62, 3.33, -52), ('cards_b', 17.55, 2.42, 32), ('phone', 18.72, 3.36, -128), ('player', 18.42, 2.62, 172)):
        b.marker('common', name, (x, y, mz), facing(look))
    b.marker('common', 'deal', (18.0, 2.88, mz + 0.006), facing(0))
    for (cx, cy, r_) in ((16.95, 2.3, 14), (16.92, 2.46, -8), (16.98, 3.05, 40), (16.88, 3.22, 20)):       # slippers beside it
        b.col('#2F5FA8' if cy > 2.6 else '#22252B')
        b.obox(VX, (cx, cy, 0.012), (0.1, 0.26, 0.022), rot_z=r_ + 90)

    # ---- split AC high on the window wall, left of the recess, with its pipe and socket
    ax0, ax1 = 10.62, 11.62
    cbox('#F4F4F1', (ax0, YF - 0.21, 2.34), (ax1, YF, 2.63), skip='Y')
    cbox('#26282B', (ax0 + 0.04, YF - 0.2, 2.332), (ax1 - 0.06, YF - 0.05, 2.34), skip='Z')
    cbox('#D5D8DA', (ax0 + 0.02, YF - 0.214, 2.375), (ax1 - 0.02, YF - 0.21, 2.383), skip='Y')
    cbox('#E9E4D4', (ax1, YF - 0.07, 2.5), (ax1 + 0.5, YF, 2.56), skip='xY')
    b.marker('common', 'acled', (ax1 - 0.17, YF - 0.2125, 2.45), facing(-90))

    # ---- switchboards and sockets
    def board(x, z, w=0.24, h=0.09, n=3):
        cbox('#F3F3EF', (x - w / 2, YF - 0.018, z), (x + w / 2, YF, z + h), skip='Y')
        for k in range(n):
            xx = x - w / 2 + (k + 0.5) * w / n
            cbox('#C9C7BE', (xx - 0.018, YF - 0.022, z + 0.02), (xx + 0.018, YF - 0.018, z + h - 0.02), skip='Y')

    board(11.1, 1.87, 0.12, 0.1, 1)
    board(10.75, 0.98, 0.26, 0.09, 3)
    board(18.42, 1.7, 0.1, 0.1, 1)
    board(18.2, 0.95, 0.27, 0.09, 3)
    cbox('#F3F3EF', (X0, CRD[1] + 0.12, 1.2), (X0 + 0.02, CRD[1] + 0.42, 1.36), skip='x')                 # the room's switches, by the door
    for k in range(4):
        cbox('#C9C7BE', (X0 + 0.02, CRD[1] + 0.145 + k * 0.066, 1.27), (X0 + 0.026, CRD[1] + 0.19 + k * 0.066, 1.33), skip='x')

    # ---- the wooden desk against the west wall and the folding chair beside it
    dy0, dy1 = 2.15, 3.4
    cbox('#B9824F', (X0 + 0.01, dy0, 0.71), (X0 + 0.63, dy1, 0.74), m=WOODV)
    for y in (dy0 + 0.03, dy1 - 0.06):
        cbox('#A8713F', (X0 + 0.02, y, 0), (X0 + 0.6, y + 0.03, 0.71), m=WOODV, skip='zZ')
    cbox('#A8713F', (X0 + 0.56, dy0 + 0.06, 0.12), (X0 + 0.58, dy1 - 0.06, 0.71), m=WOODV, skip='zZ')
    b.collider_box((X0 + 0.32, (dy0 + dy1) / 2, 0.37), (0.31, (dy1 - dy0) / 2, 0.37), name='crdesk')
    cbox('#2F8FB0', (X0 + 0.2, 2.95, 0.74), (X0 + 0.42, 3.2, 0.765), skip='z')                            # notebooks and a bottle left behind
    cbox('#D9D5C8', (X0 + 0.22, 2.97, 0.765), (X0 + 0.44, 3.17, 0.78), skip='z')
    ccyl('#3E7CB0', (X0 + 0.2, 2.4), 0.034, 0.74, 0.96, 6)
    with b.at((11.0, 3.22, 0), 200):
        cbox('#B5763F', (-0.2, -0.2, 0.43), (0.2, 0.2, 0.448), m=WOODV)
        cbox('#B5763F', (-0.2, 0.2, 0.68), (0.2, 0.216, 0.9), m=WOODV)
        for f in (-1, 1):                                  # crossed tubes, as folding chairs have
            ctube(BLK, (f * 0.21, 0.21, 0.92), (f * 0.21, -0.2, 0.0), 0.011, 4)
            ctube(BLK, (f * 0.19, -0.19, 0.43), (f * 0.19, 0.24, 0.0), 0.011, 4)
        b.collider_box((0, 0.01, 0.45), (0.22, 0.22, 0.45), name='crchair')

    # ---- the TV on the south wall across from the mattress, a low cabinet under it with the set-top box
    vx, vz = 17.2, 1.18
    cbox('#141417', (vx - 0.58, Y0, vz), (vx + 0.58, Y0 + 0.07, vz + 0.68), skip='y')
    b.marker('common', 'tv', (vx, Y0 + 0.0725, vz + 0.345), facing(90), scale=(0.555, 1.0, 0.315))
    cbox('#8A5A3A', (vx - 0.5, Y0 + 0.02, 0.08), (vx + 0.5, Y0 + 0.4, 0.55), m=WOODV, skip='yz')
    for f in (-1, 1):
        cbox('#7A4D30', (vx + f * 0.25 - 0.235, Y0 + 0.4, 0.1), (vx + f * 0.25 + 0.235, Y0 + 0.412, 0.53), m=WOODV, skip='y')
    cbox('#26282B', (vx - 0.16, Y0 + 0.1, 0.55), (vx + 0.14, Y0 + 0.3, 0.595), skip='z')
    b.collider_box((vx, Y0 + 0.21, 0.29), (0.51, 0.21, 0.29), name='crtv')
    b.collider_box((vx, Y0 + 0.035, vz + 0.34), (0.58, 0.035, 0.34), name='crtv')

    # ---- the double door: glazed leaves that open as you walk up, like the hostel's entrance doors
    lw = (CRD[1] - CRD[0] - 0.1) / 2 - 0.004
    for (tag, y, turn) in (('l', CRD[0] + 0.05, 90.0), ('r', CRD[1] - 0.05, -90.0)):
        with b.obj(f'DOOR_common_{tag}', (CR[0] + 0.115, y, 0.0), turn):
            b.col('#E9E4D4')
            for (x0, x1, z0, z1) in ((0, 0.09, 0.01, 2.12), (lw - 0.09, lw, 0.01, 2.12), (0.09, lw - 0.09, 0.01, 0.28), (0.09, lw - 0.09, 0.95, 1.05), (0.09, lw - 0.09, 2.02, 2.12)):
                b.box(VX, (x0, -0.02, z0), (x1, 0.02, z1), skip='xX' if x0 == 0.09 else '')
            b.col('#D8CCAE')
            b.box(VX, (0.09, -0.01, 0.28), (lw - 0.09, 0.01, 0.95), skip='xXzZ')
            b.col('#9AA0A6')
            for s_ in (-1, 1):
                ya, yb = rng(s_ * 0.02, s_ * 0.06)
                b.box(VX, (lw - 0.065, ya, 1.1), (lw - 0.03, yb, 1.4))

    # ---- markers: the volume, two lamps, where the moving things hang, who stands where, sounds
    b.zone('common', (X0 - 0.12, Y0, -0.05), (X1, Y1, HT), cam=3.4, label='Common Room', place='ah2')
    for (k, (x, lx, ly)) in enumerate(((12.1, 12.7, -2.3), (16.6, 16.4, 1.35))):
        b.light(f'common{k}', (lx, ly, 2.0), color='#FFF6E6', power=19.0, range=9.5)
        b.marker('common', f'fan{k}', (x, -0.55, HT), 0.0)
    for (k, (x, y, look)) in enumerate(((12.4, Y0 + 0.03, 90), (15.3, Y0 + 0.03, 90), (X0 + 0.03, 1.2, 0))):
        b.marker('common', f'tube{k}', (x, y, 2.62), facing(look))
    b.marker('common', 'tt_w', (tx - 2.0, ty, 0), facing(0))
    b.marker('common', 'tt_e', (tx + 2.0, ty, 0), facing(180))
    b.marker('common', 'striker', (kx - 0.78, ky, 0), facing(0))
    b.marker('common', 'fairy_a', (-1.3 - CRX, CORR[1] - 0.06, F[0] + 2.28 - CRF), 0.0)
    b.marker('common', 'fairy_b', (20.4, CORR[1] - 0.06, F[0] + 2.28 - CRF), 0.0)
    b.marker('sound', 'common_fan', (tx, ty, 2.5), kind='fan', radius=6.5)
    b.marker('sound', 'common_ac', (11.1, YF - 0.2, 2.4), kind='ac', radius=4.0, hours='18-2')
    b.marker('sound', 'common_tv', (vx, Y0 + 0.2, vz + 0.3), kind='tv', radius=6.0, hours='18-2')
    b.marker('sound', 'common_tt', (tx, ty, 0.9), kind='tt', radius=11.0, hours='17-2')
    b.marker('sound', 'common_chat', (18.0, 2.9, 0.8), kind='chatter', radius=8.0, hours='21-2')


# the dice stand where they stood before the washrooms and stairs changed places, so that the books on 217's shelf and
# the shoes in its corridor stay the ones the owner knows
random.seed(217)
for _ in range(813):
    random.getrandbits(32)

with b.obj('INT_ah2'):
    with b.at((0.0, RY0, F[1])):
        room217()
    corridor_decor()
    for i in range(3):
        for sx, sy in SIGNS:
            with b.at((0.0, 0.0, F[i])):
                washroom(i, sx, sy)
    stairs_decor()
    with b.at((CRX, 0.0, CRF)):
        common_room()

# ==MARKERS==
# ---- sheltered volumes (every copy gets them): corridors, stair halls, entrance passages
ZP = dict(place='{place}')
for i in range(3):
    z0, z1 = F[i], F[i] + H - SL
    for sy, tag in ((1, 'n'), (-1, 's')):
        y = rng(sy * CY, sy * CORR[1])
        b.zone(f'c{i}{tag}', (-27.34, y[0], z0), (27.34, y[1], z1), cam=3.0, indoor=0.45, **ZP)
    for sx, tag in ((1, 'e'), (-1, 'w')):
        x = rng(sx * ECORR[0], sx * ECORR[1])
        b.zone(f'c{i}{tag}', (x[0], -HY0, z0), (x[1], HY0, z1), cam=2.6, indoor=0.8, **ZP)
for sx, tag in ((1, 'e'), (-1, 'w')):
    x = rng(sx * SHE, sx * 25.2)
    b.zone(f'st{tag}', (x[0], -SHY, F[0]), (x[1], SHY, EAVE - SL), cam=2.6, indoor=0.7, **ZP)
for sy, tag in ((1, 'n'), (-1, 's')):
    y = rng(sy * CORR[1], sy * 20.2)
    b.zone(f'pass{tag}', (PX0, y[0], F[0]), (PX1, y[1], F[0] + 2.8), cam=3.0, indoor=0.5, **ZP)
# ---- lamps for the night (the game lights the nearest few)
nl = 0
for i in range(3):
    zl = F[i] + H - SL - 0.25
    spots = [(x, sy * 11.9) for sy in (1, -1) for x in (-15.0, PXC, 12.0)] + [(sx * 25.6, 0.0) for sx in (1, -1)] \
        + [(sx * 26.3, sy * 11.9) for sx, sy in SIGNS]
    for (x, y) in spots:
        b.light(f'l{nl}', (x, y, zl), color='#EEF3FF', power=9.0, range=11.0)
        nl += 1
for sx in (1, -1):                          # over the half landings
    for i in (0, 1):
        b.light(f'st{"e" if sx > 0 else "w"}{i}', (sx * 20.9, 0.0, F[i] + H / 2 + 2.4), color='#EEF3FF', power=7.0, range=8.0)
for sy in (1, -1):
    b.light(f'porch{"n" if sy > 0 else "s"}', (PXC, sy * 18.6, 2.9), color='#FFE2B0', power=10.0, range=10.0)

b.finish()
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else os.path.join(HERE, '..', 'public', 'models', 'ah_hostel.glb')
b.export(OUT)
if '--preview' in sys.argv:
    preview(os.path.join(HERE, '..', 'tmp', 'ah_hostel_preview.png'), cam=(-60, 70, 55), look=(0, 0, 4))
