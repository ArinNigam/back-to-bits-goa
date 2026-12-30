"""Food King ("FK"): the courtyard south of the Library, with the coffee kiosk in its corner.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/food_fk.py

Kiosk as in the 2026 footage (cream walls, red tile roof with a white scalloped edge, red FOODKING letters),
sheds, benches and yellow LED strips as in the virtual-tour photos.
Local frame: the courtyard opens to the road at -X (south-west); +X runs into its corner; +Y = library side.
Refs: interiors/food_king_2026, photos_food/food_king_*.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_common import *

S = Site(258.0, -24.0, 49.3)
reset()
b = FB('food_fk')
common_glow(b, '#FFC62E', inner='#E8B32A', inner_emit=0.34)
b.mat('night_letters', '#D41F2A', emit=1.0)
K, SAND, YW = '#1F2023', '#B49A78', '#E3AE2C'
CREAMW = '#E9DCC2'

# ---------------------------------------------------------------- the courtyard floor
paving(b, S, -13.5, -6.3, 13.8, 2.6, SAND, step=1.5)

# ---------------------------------------------------------------- the kiosk
F = 0.47
X0, X1, Y0, Y1, PX = 3.0, 9.4, -6.3, -2.0, 0.7          # kitchen box; PX = porch edge towards the road
EAVE = F + 2.75
plinth(b, S, PX - 0.1, Y0 - 0.1, X1 + 0.15, Y1 + 0.95, F, col='#B0604A', edge=PLINTH_RED)
T = 0.18
b.wall(PL(CREAMW), (X0, Y0), (X1, Y0), F, EAVE, T)
b.wall(PL(CREAMW), (X1, Y0), (X1, Y1), F, EAVE, T)
b.wall(PL(CREAMW), (X0, Y1), (X1, Y1), F, EAVE, T, openings=[dict(s=0.45, w=2.3, z0=0.95, z1=2.2, kind='window'), dict(s=3.55, w=0.6, z0=0.8, z1=2.1, kind='window'), dict(s=4.75, w=0.9, z0=0, z1=2.1, kind='window')])
with b.at((X0, Y1, 0), 0):
    b.window(ME('#6B4A2E'), 'glass_pane', (0, 0), 0.45, 2.3, F + 0.95, F + 2.2, mullions=0)
    b.window(ME('#6B4A2E'), 'glass_pane', (0, 0), 3.55, 0.6, F + 0.8, F + 2.1, mullions=0)
    b.box(ME('#5A3B26'), (4.75, -0.03, F), (5.65, 0.03, F + 2.1))
    b.box(ME('#C9B08A'), (5.52, 0.03, F + 1.0), (5.56, 0.07, F + 1.12))
    b.box(ST('#C9BCA4'), (0.35, 0.06, F + 0.88), (2.85, 0.2, F + 0.95))
for i in range(3):                                               # little pots on the window sill
    pot_plant(b, X0 + 0.9 + i * 0.65, Y1 + 0.13, F + 0.95, '#B4602F', s=0.42)
for (p, q, n) in (((X0, Y0), (X1, Y0), (0, 1)), ((X1, Y0), (X1, Y1), (-1, 0))):
    o = T / 2 + 0.004
    b.quad('night_inner', (p[0] + n[0] * o, p[1] + n[1] * o, F), (q[0] + n[0] * o, q[1] + n[1] * o, F), (q[0] + n[0] * o, q[1] + n[1] * o, EAVE), (p[0] + n[0] * o, p[1] + n[1] * o, EAVE), face=(n[0], n[1], 0))
b.quad(PL('#D9C9A8'), (X0, Y0, EAVE - 0.04), (X1, Y0, EAVE - 0.04), (X1, Y1, EAVE - 0.04), (X0, Y1, EAVE - 0.04), face=(0, 0, -1))
# counter front towards the porch: open from the counter top up
OY0, OY1 = Y0 + 0.35, Y1 - 0.3
b.box(PL(CREAMW), (X0 - T / 2, Y0, F), (X0 + T / 2, OY0, EAVE), collide=True, name='pier')
b.box(PL(CREAMW), (X0 - T / 2, OY1, F), (X0 + T / 2, Y1 + T / 2, EAVE), collide=True, name='pier')
b.box(PL('#A3161F'), (X0 - T / 2, OY0, F), (X0 + T / 2, OY1, F + 1.0), collide=True, name='counter')
b.box(ME('#25262A'), (X0 - 0.42, OY0 - 0.06, F + 1.0), (X0 + 0.3, OY1 + 0.06, F + 1.04), collide=True, name='top')
b.box(PL(CREAMW), (X0 - T / 2, OY0, F + 2.2), (X0 + T / 2, OY1, EAVE))
b.board('fkmenu', (X0 - T / 2 - 0.008, (OY0 + OY1) / 2, F + 2.47), 180, 'menu', 3.6, 0.5, lit=True, bg='#8F1018', cols='Masala dosa=60,Cheese Mysore=90;Fried Maggi=60,Cheese Maggi=60;Egg roll=50,Chicken roll=70')
b.board('fkc', (X0 - T / 2 - 0.008, (OY0 + OY1) / 2, F + 0.52), 180, 'hoard', 3.3, 0.72, text='FOOD KING')

# roof over kitchen and porch, white scallops, red letters on a frame above the porch edge
top = b.roof(RT('#B4523E'), PX, Y0, X1, Y1 + 0.1, EAVE, 23, 0.5, 'hip', 'x', soffit=PL('#6E3A2C'), thick=0.1)
xe, ye0, ye1 = PX - 0.5, Y0 - 0.45, Y1 + 0.6
scallops(b, WHITE, (xe - 0.01, ye0), (xe - 0.01, ye1), EAVE + 0.02, w=0.2, drop=0.24, band=0.11)
scallops(b, WHITE, (xe, ye1 + 0.01), (X1 + 0.5, ye1 + 0.01), EAVE + 0.02, w=0.2, drop=0.24, band=0.11)
for y in (Y0 + 0.08, (Y0 + Y1) / 2, Y1 - 0.02):
    b.box(ME(K), (PX + 0.02, y - 0.045, F), (PX + 0.11, y + 0.045, EAVE + 0.05), collide=True, name='post')
LX, LZ = PX - 0.32, EAVE + 0.34
for y in (Y0 + 0.2, (Y0 + Y1) / 2, Y1 - 0.2):
    b.tube(ME(K), (LX + 0.05, y, EAVE), (LX + 0.05, y, LZ + 0.5), 0.02, 5)
    b.tube(ME(K), (LX + 0.05, y, LZ + 0.4), (LX + 0.95, y, EAVE + 0.5), 0.015, 4)
b.tube(ME(K), (LX + 0.05, Y0 + 0.1, LZ - 0.03), (LX + 0.05, Y1 - 0.1, LZ - 0.03), 0.022, 5)
b.text3d('night_letters', 'FOODKING', (LX, (Y0 + Y1) / 2 + 0.42, LZ), 180, 0.78, depth=0.08, spacing=1.04)
b.board('fkround', (LX - 0.02, Y0 - 0.14, LZ + 0.32), 180, 'hex', 0.7, 0.66, text='FK', bg='#1E1E22', fg='#FFFFFF')
led(b, [(xe - 0.02, ye0, EAVE - 0.24), (xe - 0.02, ye1 + 0.02, EAVE - 0.24), (X1 + 0.5, ye1 + 0.02, EAVE - 0.24)], 0.018)

# steps up to the porch, rail on the road side
steps_to(b, S, PX - 0.1, -4.2, 2.6, 0, F, col='#B0604A')
steps_to(b, S, 1.8, Y1 + 0.95, 1.9, 270, F, col='#B0604A')
b.rail(ME(K), [(PX + 0.05, -2.75, F), (PX + 0.05, Y1 + 0.85, F)], 0.9, 1.0)
standing_table(b, 6.0, Y1 + 0.55, F, r=0.3)
standing_table(b, 1.55, Y0 + 0.65, F, r=0.32)
# inside
b.box(ME('#8F9498'), (X1 - 0.75, Y0 + 0.2, F + 0.84), (X1 - 0.12, Y1 - 1.3, F + 0.88), collide=True, name='bench')
stove(b, X1 - 0.42, -4.7, F + 0.88, -90, tawa=0.42)
b.cyl(PN('#D7A14C'), (X1 - 0.42, -4.52), 0.36, F + 1.045, F + 1.05, 18)                  # a dosa on the tawa
b.box(ME('#6B6F73'), (4.0, Y0 + 0.12, F + 0.84), (8.3, Y0 + 0.62, F + 0.88), collide=True, name='bench')
stove(b, 5.0, Y0 + 0.38, F + 0.88, 0)
jars(b, 6.4, Y0 + 0.36, F + 0.88, 6)
shelf(b, 3.9, 8.6, Y0 + 0.4, F + 1.5, seed=3); shelf(b, 3.9, 8.6, Y0 + 0.4, F + 1.9, seed=8)
glass_case(b, X0 + 0.02, OY0 + 0.6, F + 1.04, -90, w=1.0, d=0.5, h=0.55, goods='pastry')
plate_stack(b, X0 - 0.05, -3.1, F + 1.04, 8); plate_stack(b, X0 - 0.05, -2.75, F + 1.04, 4)
for k in range(3): b.box(PN('#E7B32C'), (X0 - 0.3, -3.75, F + 1.045 + k * 0.022), (X0 + 0.12, -3.4, F + 1.06 + k * 0.022))   # yellow trays
gas_cylinder(b, 8.9, -2.6, F); gas_cylinder(b, 8.5, -2.55, F, '#2C5F9E')
fridge(b, X0 - 0.5, Y0 + 0.32, F, 180, w=0.7, d=0.55)
tube_light(b, 5.5, -4.1, EAVE - 0.07, 1.3); tube_light(b, 1.8, -4.1, EAVE - 0.1, 1.3)
shutter(b, 'fk', [(X0 - T / 2 - 0.02, OY0, X0 - T / 2 - 0.02, OY1, F + 1.045, F + 2.2)], col='#8E979C')

# ---------------------------------------------------------------- open sheds under corrugated sheets
def shed(x0, x1, y0, y1, zf, zb, bays, floor=0.13, sheet='#B9AC8E'):
    plinth(b, S, x0 - 0.15, y0 - 0.05, x1 + 0.15, y1 + 0.1, floor, col='#A98F6C', edge=PLINTH_RED)
    corr_sheet(b, sheet, x0 - 0.55, x1 + 0.55, (y0 - 0.65, zf), (y1 + 0.3, zb), pitch=0.26, amp=0.05, under='#A08A4E')
    roofz = lambda y: zf + (zb - zf) * (y - (y0 - 0.65)) / (y1 + 0.3 - y0 + 0.65)
    n = bays
    for i in range(n + 1):
        x = x0 + (x1 - x0) * i / n
        for y in (y0 + 0.05, y1):
            b.box(PL(YW), (x - 0.17, y - 0.17, floor), (x + 0.17, y + 0.17, floor + 0.45))
            b.box(ME(K), (x - 0.05, y - 0.05, floor + 0.45), (x + 0.05, y + 0.05, roofz(y) - 0.07))
            b.collider_box((x, y, floor + 1.2), (0.16, 0.16, 1.2), name='post')
        truss(b, (x, y0 + 0.05), (x, y1), lambda t: roofz(y0 + (y1 - y0) * t) - 0.42, lambda t: roofz(y0 + (y1 - y0) * t) - 0.08, 6, K)
    for y in (y0 + 0.05, (y0 + y1) / 2, y1):
        b.box(ME(K), (x0 - 0.45, y - 0.025, roofz(y) - 0.09), (x1 + 0.45, y + 0.025, roofz(y) - 0.045))
    z = lambda y: roofz(y) - 0.1
    ya, yb = y0 - 0.02, y1 + 0.05
    led(b, [(x0 - 0.1, yb, z(yb)), (x0 - 0.1, ya, z(ya)), (x1 + 0.1, ya, z(ya)), (x1 + 0.1, yb, z(yb))], 0.02)
    b.collider_box(((x0 + x1) / 2, (y0 + y1) / 2, (zf + zb) / 2 + 0.03), ((x1 - x0) / 2 + 0.5, (y1 - y0) / 2 + 0.45, 0.04), rot=Matrix.Rotation(math.atan2(zb - zf, y1 - y0 + 0.95), 4, 'X'), name='roof')
    return floor

# the long shed on the library side, with the red FOOD KING hoarding as its back wall
sf = shed(-6.5, 3.4, 3.0, 6.6, 3.35, 2.75, 3)
b.box(ME('#8E1218'), (-6.3, 6.62, sf), (3.2, 6.68, sf + 2.35), collide=True, name='hoarding')
b.board('fkwall1', (-3.95, 6.612, sf + 1.35), -90, 'hoard', 4.6, 1.9, text='FOOD KING', sub='DOSA  ·  MAGGI  ·  ROLLS')
b.board('fkwall2', (0.85, 6.612, sf + 1.35), -90, 'poster', 4.6, 1.9, text='FRIED MAGGI', dish='maggi', bg='#D8481F')
k = 0
for i, x in enumerate((-4.85, -1.55, 1.75)):
    steel = i == 1
    if steel:
        steel_table_set(b, x, 4.7, sf, 0, 1.7, seats='sh2')
    else:
        b.box(PL(YW), (x - 0.75, 4.42, sf), (x + 0.75, 4.98, sf + 0.7)); b.box(ME('#232427'), (x - 0.8, 4.36, sf + 0.7), (x + 0.8, 5.04, sf + 0.75))
        b.collider_box((x, 4.7, sf + 0.375), (0.8, 0.34, 0.375), name='table')
        block_bench(b, x, 3.85, sf, 1.6, seats=f'sh{i + 1}a', look=90)
        block_bench(b, x, 5.65, sf, 1.6, seats=f'sh{i + 1}b', look=-90)
tube_light(b, -1.5, 4.7, 2.72, 1.3)

# the small yellow-walled shed next to it
sf2 = shed(5.4, 9.0, 2.6, 5.35, 3.15, 2.7, 1)
for (p, q, n) in (((5.4, 5.42), (9.0, 5.42), (0, -1)), ((9.08, 2.9), (9.08, 5.42), (-1, 0))):
    b.wall(PL(YW), p, q, sf2, sf2 + 2.2, 0.12)
    o = 0.066
    b.quad('night_inner', (p[0] + n[0] * o, p[1] + n[1] * o, sf2), (q[0] + n[0] * o, q[1] + n[1] * o, sf2), (q[0] + n[0] * o, q[1] + n[1] * o, sf2 + 2.2), (p[0] + n[0] * o, p[1] + n[1] * o, sf2 + 2.2), face=(n[0], n[1], 0))
steel_table_set(b, 7.1, 4.0, sf2, 0, 2.2, seats='ys')
b.board('ysp', (7.2, 5.35, sf2 + 1.55), -90, 'poster', 1.1, 1.1, text='DOSA', dish='dosa', bg='#7A1218')

# ---------------------------------------------------------------- the coffee kiosk in the corner
CX0, CX1, CY0, CY1 = 11.2, 13.3, -1.2, 1.4
cf = 0.12
plinth(b, S, CX0 - 0.1, CY0 - 0.1, CX1 + 0.1, CY1 + 0.1, cf, col='#9C9186', edge='#8F857A')
RK = '#C2181F'
b.box(ME(RK), (CX1 - 0.05, CY0, cf), (CX1, CY1, cf + 2.5), collide=True, name='kw')
for y in (CY0, CY1 - 0.05):
    b.box(ME(RK), (CX0, y, cf), (CX1, y + 0.05, cf + 2.5), collide=True, name='kw')
b.box(ME(RK), (CX0, CY0, cf), (CX0 + 0.05, CY1, cf + 1.0), collide=True, name='counter')
b.box(ME(RK), (CX0, CY0, cf + 2.1), (CX0 + 0.05, CY1, cf + 2.5))
b.box(ME('#F1EDE4'), (CX0 - 0.32, CY0 - 0.02, cf + 1.0), (CX0 + 0.35, CY1 + 0.02, cf + 1.04), collide=True, name='top')
b.box(ME('#8E1218'), (CX0 - 0.55, CY0 - 0.15, cf + 2.5), (CX1 + 0.12, CY1 + 0.15, cf + 2.62))
for i in range(8):                                               # striped awning
    y0, y1 = CY0 - 0.1 + i * (CY1 - CY0 + 0.2) / 8, CY0 - 0.1 + (i + 1) * (CY1 - CY0 + 0.2) / 8
    b.quad(PN((RED, WHITE)[i % 2]), (CX0 - 0.8, y0, cf + 2.02), (CX0 - 0.8, y1, cf + 2.02), (CX0, y1, cf + 2.4), (CX0, y0, cf + 2.4), face=(-1, 0, 1))
scallops(b, WHITE, (CX0 - 0.8, CY0 - 0.1), (CX0 - 0.8, CY1 + 0.1), cf + 2.03, w=0.2, drop=0.13)
b.box(ME(RK), (CX0 - 0.55, CY0 + 0.1, cf + 2.62), (CX0 - 0.45, CY1 - 0.1, cf + 3.16))
b.board('coffee', (CX0 - 0.556, (CY0 + CY1) / 2, cf + 2.89), 180, 'text', 2.36, 0.5, text='COFFEE', bg='#C2181F', fg='#FFFFFF', lit=True)
b.board('cofmenu', (CX0 - 0.006, (CY0 + CY1) / 2, cf + 0.52), 180, 'menu', 2.3, 0.82, bg='#5A1A12', head='CHAI NAHI, COFFEE', cols='Hot coffee=20,Cold coffee=45,Frappe=50;Iced tea=30,Maggi=35,Veg puff=25')
b.quad(ME('#E8D9BC'), (CX1 - 0.056, CY0 + 0.06, cf), (CX1 - 0.056, CY1 - 0.06, cf), (CX1 - 0.056, CY1 - 0.06, cf + 2.45), (CX1 - 0.056, CY0 + 0.06, cf + 2.45), face=(-1, 0, 0))
b.box(ME('#2A2B2F'), (CX0 - 0.05, 0.35, cf + 1.04), (CX0 + 0.32, 0.85, cf + 1.62)); b.box('emit_case', (CX0 - 0.056, 0.42, cf + 1.42), (CX0 - 0.05, 0.78, cf + 1.55))
b.cyl(PN('#F2EFE6'), (CX0 - 0.12, 0.6), 0.035, cf + 1.05, cf + 1.13, 8, r_top=0.045)
for i in range(3): b.cyl(PN('#F2EFE6'), (CX0 + 0.1, -0.9 + i * 0.12), 0.045, cf + 1.04, cf + 1.2 + 0.05 * i, 8, r_top=0.04)
with b.at((CX1 - 0.08, CY1 - 0.15, 0), -90):
    shelf(b, 0, 2.2, 0, cf + 1.5, seed=2); shelf(b, 0, 2.2, 0, cf + 1.9, seed=5)
tube_light(b, CX0 + 0.8, 0.1, cf + 2.4, 1.0, 90)
shutter(b, 'coffee', [(CX0 - 0.03, CY0 + 0.05, CX0 - 0.03, CY1 - 0.05, cf + 1.045, cf + 2.1)], col='#9A1A20')

# ---------------------------------------------------------------- tables in the open, sink, bins, stools
for i, (x, y, r) in enumerate(((-10.6, -3.4, 15), (-6.6, -4.4, -8), (-9.9, 0.4, 80), (-3.0, -3.0, 20))):
    z = max(S.at(x + dx, y + dy) for dx in (-0.8, 0.8) for dy in (-0.8, 0.8)) + 0.045
    steel_table_set(b, x, y, z, r, 1.6, seats=f'um{i + 1}')
    umbrella(b, x, y, z, r=1.35, h=2.45, cols=(RED, '#B5151C'), pole=WHITE, base=False)
for i, (x, y, lk) in enumerate(((-6.4, 0.9, 200), (-5.6, 1.5, 230), (-12.6, -1.7, 40), (10.0, 0.9, 180), (10.1, -0.6, 200))):
    b.cyl(PL(YW), (x, y), 0.2, S.at(x, y), S.at(x, y) + 0.48, 14, collide=True, name='stool')
    b.cyl(ME('#232427'), (x, y), 0.215, S.at(x, y) + 0.46, S.at(x, y) + 0.5, 14)
    b.seat(f'st{i + 1}', (x, y, S.at(x, y) + 0.5), look=lk)
sink(b, 10.05, -4.6, S.at(10.05, -4.6), 90)
for i, (x, y, c, r) in enumerate(((-7.15, 3.4, BIN_BLUE, 0), (-7.15, 4.1, BIN_BLUE, 0), (-0.2, -6.0, BIN_GREEN, 90), (10.2, 2.1, BIN_GREEN, 180))):
    wheelie_bin(b, x, y, S.at(x, y), r, c)
for x, y in ((-13.0, 2.0), (-13.1, 1.5), (4.45, 2.6), (4.45, 5.6)):
    pot_plant(b, x, y, S.at(x, y), s=1.5)

# ---------------------------------------------------------------- markers
b.order('food_king', (X0 - 0.95, -3.7, F + 0.9), (X0 - 0.18, -3.0, F + 1.05), 180)
b.order('nescafe', (CX0 - 0.95, 0.0, cf + 0.9), (CX0 - 0.15, -0.35, cf + 1.05), 180)
b.npc('counter', (X0 + 0.75, -3.9, F), look=180, role='shopkeeper', pose='counter', joint='food_king', line='Bolo, dosa lagau ya fried Maggi?')
b.npc('cook', (X1 - 1.15, -4.7, F), look=0, role='cook', pose='counter', joint='food_king', line='Dosa plate se lamba, tray peeli, dost bhookhe.')
b.npc('coffee', (CX0 + 0.85, 0.0, cf), look=180, role='shopkeeper', pose='counter', joint='nescafe', line='Garam ya thandi?')
b.npc('wait1', (1.55, -5.1, F), look=0, role='student', pose='stand', joint='food_king', line='Fried Maggi thoda zyada teekha, phir bhi wahi order.')
b.npc('wait2', (1.5, -2.6, F), look=-10, role='student', pose='stand', joint='food_king', line='Maggi bole the na? Dosa dekh ke plan badal gaya.')
for n, (x, y, z, lk, line) in enumerate(((-4.85 - 0.4, 3.85, sf + 0.46, 90, 'Raat 8 ke baad FK pe poori wing mil jaati thi.'), (-4.85 + 0.4, 5.65, sf + 0.46, -90, 'Lib mein jagah nahi mili. FK mein try karein?'),
                                         (1.75, 3.85, sf + 0.46, 90, 'Dosa plate se lamba, tray peeli, dost bhookhe.'), (6.7, 4.0 + 0.74, sf2 + 0.455, -90, 'Tray utha, table pakad!'))):
    b.npc(f'eat{n + 1}', (x, y, z), look=lk, role='student', pose='sit', joint='food_king', line=line)
b.marker('entrance', 'fk', (-1.6, -3.6, S.at(-1.6, -3.6) + 0.045), facing(0), place='food_king')
b.marker('entrance', 'coffee', (9.6, 0.1, S.at(9.6, 0.1) + 0.045), facing(0), place='nescafe')
b.zone('porch', (PX, Y0, F - 0.1), (X0, Y1 + 0.2, EAVE), cam=4, indoor=0.6, label='Food King', place='food_king')
b.zone('shed', (-6.6, 2.7, 0), (3.5, 6.7, 3.0), cam=4, indoor=0.6, label='Food King sheds', place='food_king')
b.zone('yellow', (5.3, 2.4, 0), (9.0, 5.4, 2.8), cam=4, indoor=0.6, label='Food King sheds', place='food_king')
b.light('shed', (-1.5, 4.4, 2.5), '#FFC23A', 26, 14, joint='food_king')
b.light('yellow', (7.1, 3.6, 2.4), '#FFC23A', 14, 9, joint='food_king')
b.light('porch', (1.6, -4.1, F + 2.4), '#FFE0A8', 14, 10, joint='food_king')
b.light('coffee', (CX0 - 0.3, 0.1, cf + 1.95), '#FFD9A0', 9, 7, joint='nescafe')
b.marker('sound', 'kitchen', (X1 - 0.8, -4.7, F + 1.1), kind='kitchen', radius=11.0)
b.marker('sound', 'chatter', (-1.5, 4.7, 1.3), kind='chatter', radius=17.0)
b.marker('sound', 'plates', (3.0, -3.4, F + 1.1), kind='plates', radius=8.0)
b.marker('sound', 'fridge', (X0 - 0.5, Y0 + 0.4, F + 0.8), kind='fridge', radius=4.0)
b.marker('prop', 'plate1', (-1.7, 4.65, sf + 0.77), kind='plate'); b.marker('prop', 'bottle1', (1.9, 4.75, sf + 0.77), kind='bottle')
b.marker('prop', 'bottle2', (-10.6, -3.2, S.at(-10.6, -3.2) + 0.82), kind='bottle'); b.marker('prop', 'ball', (-4.5, 1.6, S.at(-4.5, 1.6) + 0.18), kind='football')
b.marker('info', 'menu', (X0 - 0.5, -5.55, F + 1.3), facing(180), title='Food King', kind='menu', radius=1.0,
         text='\n'.join(('Masala dosa 60', 'Cheese Mysore masala dosa 90', 'Aloo paratha 45', 'Fried Maggi 60', 'Cheese Maggi 60', 'Egg roll 50', 'Paneer roll 65', 'Chicken roll 70', 'Cold chocolate 60', 'Frappe 60', 'Iced tea 35')))
S.write('food_fk', interiorDistance=45, priority=41)
output(b, 'food_fk')
