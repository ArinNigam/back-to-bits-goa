"""SubSpot row: the sub stall, the ice-cream parlour (Red Chilly Cool Cafe) and the umbrella platform opposite.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/food_subspot.py

Local frame: stalls look along -Y (north-east) over the stone yard; +X = north-west, towards the Library.
Refs: photos_food/subspot_*, interiors/subspot_rc_cafe_day_2026, rc_amul_cool_cafe_2020, subspot_floor_mosaic.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_common import *

S = Site(283.0, -50.0, 139.5)
reset()
b = FB('food_subspot')
common_glow(b, '#FFE2A0', inner='#E2A326', inner_emit=0.36)
MU, CR, DK = '#DFA022', '#EADFC8', '#2A2B2F'
F = round(S.span(-6.0, -0.3, 7.4, 6.6)[1] + 0.32, 3)
print('FLOOR', F)
Y, BK = 2.2, 6.35                        # shop front line, back wall
XA, XB, XC, XD = -5.6, -0.7, 2.4, 7.1    # sub stall | open bay | parlour
WALK = 0.45

# ---- floor: red paver walk in front with one step, shops at the same level
plinth(b, S, XA - 0.5, WALK, XD + 0.5, BK + 0.2, F, col='#A94E3C', edge='#8C5A46')
steps_to(b, S, (XA + XD) / 2, WALK, XD - XA + 0.9, 90, F, col='#A2604C')
b.quad(PL('#8A7F74'), (XB, Y, F + 0.012), (XC, Y, F + 0.012), (XC, BK, F + 0.012), (XB, BK, F + 0.012), face=(0, 0, 1))
for i in range(150):                                              # the grey mosaic floor with dark chips
    x, y = XB + 0.1 + (XC - XB - 0.25) * ((i * 0.61803) % 1), Y + 0.08 + (BK - Y - 0.3) * ((i * 0.41421) % 1)
    b.quad(PL(('#4A3F39', '#5D514A', '#C9BFB2')[i % 3]), (x, y, F + 0.016), (x + 0.16, y, F + 0.016), (x + 0.16, y + 0.07, F + 0.016), (x, y + 0.07, F + 0.016), face=(0, 0, 1))

# ---- one corrugated roof over everything, ridge running front to back
RX, RZ, EL, ER, ZE = 1.0, F + 4.65, -6.5, 8.0, F + 3.42
zr = lambda x: ZE + (RZ - ZE) * ((x - EL) / (RX - EL) if x < RX else (ER - x) / (ER - RX))
with b.at((0, 0, 0), 90):                                         # local x -> world y, local y -> world -x
    corr_sheet(b, '#A39B8E', 0.75, BK + 0.35, (-EL, ZE), (-RX, RZ), pitch=0.24, amp=0.045, under='#5E564C')
    corr_sheet(b, '#A39B8E', 0.75, BK + 0.35, (-ER, ZE), (-RX, RZ), pitch=0.24, amp=0.045, under='#5E564C')
for y in (0.95, 2.0, 3.4, 4.8, 6.2):
    b.tube(ME('#3C3A38'), (EL + 0.1, y, zr(EL + 0.1) - 0.09), (RX, y, RZ - 0.09), 0.035, 4)
    b.tube(ME('#3C3A38'), (ER - 0.1, y, zr(ER - 0.1) - 0.09), (RX, y, RZ - 0.09), 0.035, 4)
for x in (EL + 0.2, -4, -1.5, RX, 3.5, 6, ER - 0.2):
    b.box(ME('#4A4744'), (x - 0.025, 0.8, zr(x) - 0.075), (x + 0.025, BK, zr(x) - 0.035))

# ---- walls: back, sides, dividers; gable infill above the fronts (mustard left, cream right)
T = 0.16
def wall(p, q, z1, col, inner=None):
    b.wall(PL(col), p, q, F, z1, T)
    if inner:
        nx, ny = inner; o = T / 2 + 0.004
        b.quad('night_inner', (p[0] + nx * o, p[1] + ny * o, F), (q[0] + nx * o, q[1] + ny * o, F), (q[0] + nx * o, q[1] + ny * o, z1), (p[0] + nx * o, p[1] + ny * o, z1), face=(nx, ny, 0))
def gable(y, x0, x1, z0, col, f):
    xs = sorted({x0, x1, *([RX] if x0 < RX < x1 else [])})
    b.poly(PL(col), [(x0, y, z0), (x1, y, z0)] + [(x, y, zr(x) - 0.05) for x in reversed(xs)], face=(0, f, 0))
H = F + 2.75
wall((XA, BK), (XB, BK), H, CR, (0, -1)); wall((XB, BK), (XC, BK), H, MU); wall((XC, BK), (XD, BK), H, CR)
wall((XA, Y), (XA, BK), H, MU, (1, 0)); wall((XB, Y), (XB, BK), H, MU, (-1, 0)); wall((XC, Y), (XC, BK), H, CR); wall((XD, Y), (XD, BK), H, CR)
for (x0, x1, c) in ((XA - 0.08, XB + 0.08, MU), (XB + 0.08, XC - 0.08, MU), (XC - 0.08, XD + 0.08, CR)):
    gable(Y - 0.09, x0, x1, H - 0.3, c, -1); gable(BK + 0.09, x0, x1, H - 0.001, c, 1); gable(Y + 0.05, x0, x1, H - 0.3, c, 1)

# ================================================================ the sub stall
OX0, OX1, SILL, HEAD = XA + 0.55, XB - 0.45, F + 1.02, F + 2.32
b.box(PL(MU), (XA, Y - 0.09, F), (OX0, Y + 0.07, H), collide=True, name='pier')
b.box(PL(MU), (OX1, Y - 0.09, F), (XB, Y + 0.07, H), collide=True, name='pier')
b.box(PL('#4A2C20'), (OX0, Y - 0.12, F), (OX1, Y + 0.08, SILL - 0.05), collide=True, name='counter')
for i in range(6):                                                # panelled brown counter front
    x = OX0 + 0.1 + i * (OX1 - OX0 - 0.1) / 6
    b.box(PL('#5E3A2A'), (x, Y - 0.135, F + 0.12), (x + (OX1 - OX0) / 6 - 0.12, Y - 0.12, SILL - 0.15))
b.box(ME('#2A1C16'), (OX0 - 0.05, Y - 0.4, SILL - 0.05), (OX1 + 0.05, Y + 0.32, SILL), collide=True, name='top')
b.box(PL(MU), (OX0, Y - 0.09, HEAD), (OX1, Y + 0.07, H))
b.box(PN('#F4F1E8'), (OX0 - 0.2, Y - 0.14, F + 2.36), (OX1 + 0.2, Y - 0.09, F + 3.06))
b.board('subname', ((OX0 + OX1) / 2, Y - 0.147, F + 2.71), -90, 'text', OX1 - OX0 + 0.4, 0.7, text='SUB SPOT', bg='#F6F2E6', fg='#1E5A2A', lit=True)
b.board('subhex', (OX1 - 0.3, Y - 0.156, F + 2.71), -90, 'hex', 0.74, 0.64, text='SUB|SPOT', lit=True)
b.board('subhex2', (OX0 + 0.65, Y - 0.14, F + 0.5), -90, 'hex', 0.72, 0.62, text='SUB|SPOT')
b.board('subtiles', ((OX0 + OX1) / 2, BK - T / 2 - 0.012, F + 2.05), -90, 'tiles', 4.2, 0.95, lit=True, nx=6,
        cells='sub/Veg/60,sub/Paneer/85,sub/Chicken/95,roll/Roll/65,burger/Burger/80,fries/Fries/60', strip='#2D6B35')
b.board('subrow', ((OX0 + OX1) / 2, Y + 0.36, HEAD - 0.16), -90, 'tiles', 4.4, 0.36, lit=True, nx=8, cells='sub/Tandoori,roll/Wrap,coldcoffee/Coffee,sub/Tikka,sandwich/Toastie,sub/Mint,fries/Peri peri,burger/Mayo', strip='#7A1A16')
glass_case(b, OX0 + 0.85, Y + 0.02, SILL, 0, w=1.5, d=0.62, h=0.56, goods='sub')
for i, c in enumerate(('#C8202A', '#E9B928', '#5E9A3C', '#F1EBDD')):
    b.cyl(PN(c), (OX0 + 2.0 + i * 0.11, Y - 0.12), 0.035, SILL, SILL + 0.2, 8, r_top=0.014)
b.box(PN('#C99A5C'), (OX1 - 0.95, Y - 0.05, SILL), (OX1 - 0.55, Y + 0.22, SILL + 0.16)); b.box(PN('#5B3A28'), (OX1 - 0.45, Y - 0.02, SILL), (OX1 - 0.15, Y + 0.24, SILL + 0.2))
b.box(ME('#8F9498'), (XA + 0.2, BK - 0.7, F + 0.86), (XB - 0.2, BK - 0.12, F + 0.9), collide=True, name='bench')
b.box(ME(DK), (XA + 0.5, BK - 0.62, F + 0.9), (XA + 1.15, BK - 0.2, F + 1.2)); b.box('emit_case', (XA + 0.56, BK - 0.63, F + 0.98), (XA + 1.0, BK - 0.62, F + 1.12))   # toaster oven
stove(b, -2.6, BK - 0.42, F + 0.9, 0, tawa=0.28)
plate_stack(b, -3.6, BK - 0.4, F + 0.9, 7)
fridge(b, XB - 0.5, 4.2, F, -90, w=0.8, col=GREY_BLUE)
tube_light(b, -3.2, 3.9, F + 2.72, 1.2)

# ================================================================ the open bay in the middle
for x in (XB, XC):
    b.box(PL(MU), (x - 0.16, Y - 0.12, F), (x + 0.16, Y + 0.1, H), collide=True, name='pier')
b.box(PL(MU), (XB, Y - 0.12, F + 2.4), (XC, Y + 0.08, H))
b.board('bay', ((XB + XC) / 2, Y - 0.13, F + 2.68), -90, 'hoard', 2.75, 0.5, text='COLD DRINKS', lit=True)
fridge(b, XB + 0.55, BK - 0.5, F, 0, w=0.8); fridge(b, XB + 1.4, BK - 0.5, F, 0, w=0.8, col=DK)
for i, (x, y, z, c) in enumerate(((2.0, 5.7, 0, '#C99A5C'), (2.0, 5.2, 0, '#B98848'), (2.02, 5.6, 0.36, '#D2A869'), (2.0, 4.7, 0, '#C8202A'))):
    b.obox(PN(c), (x, y, F + z + 0.18), (0.42, 0.42, 0.34), 4 * i, collide=z == 0)
b.board('baywall', (XB + T / 2 + 0.01, 3.7, F + 1.55), 0, 'poster', 1.3, 1.5, text='VEG SUB|KISKA THA?', dish='sub', bg='#2D6B35', bg2='#173D1E')
tube_light(b, 0.85, 3.8, F + 2.72, 1.2)

# ================================================================ the ice-cream parlour
PX0, PX1 = XC + 0.32, XD - 0.3
b.box(PL(CR), (XC, Y - 0.1, F), (PX0, Y + 0.08, H), collide=True, name='pier')
b.box(PL(CR), (PX1, Y - 0.1, F), (XD, Y + 0.08, H), collide=True, name='pier')
b.box(PL(CR), (PX0, Y - 0.08, F + 2.5), (PX1, Y + 0.08, H))
shutter_box(b, PX0 - 0.1, PX1 + 0.1, Y - 0.2, F + 2.42)
b.box(ME('#174A96'), (XC - 0.05, Y - 0.3, F + 2.73), (XD + 0.05, Y - 0.24, F + 3.45))
b.board('parlour', ((XC + XD) / 2, Y - 0.308, F + 3.09), -90, 'parlour', 4.78, 0.7, text='RED CHILLY COOL CAFE', sub='Ice-cream Parlour', lit=True)
SC = ['#F1E3B8', '#5A3524', '#F3A81F', '#F2B6C4', '#B7D98C', '#EAB860']
chest_freezer(b, 3.7, Y + 0.42, F, 0, w=1.7, h=0.88, panel='#2C2A86', scoops=SC)
chest_freezer(b, 5.3, Y + 0.42, F, 0, w=1.3, h=0.88, panel='#C8202A')
chest_freezer(b, 6.4, Y + 0.44, F, 0, w=0.76, h=0.88, panel='#5A2B86')
fridge(b, 5.2, BK - 0.45, F, 0, w=0.95, col=DK); fridge(b, 6.2, BK - 0.45, F, 0, w=0.95, col=BLUE)
b.box(PN(DK), (2.7, BK - 0.75, F), (4.3, BK - 0.15, F + 0.95), collide=True, name='desk')
stove(b, 3.6, BK - 0.42, F + 0.95, 0, tawa=0.27)
chip_strings(b, 4.85, Y + 0.3, F + 2.4, n=5, rows=4)
for i, c in enumerate(('#F6E7EA', '#F3EBD6', '#F6E7EA', '#EADFD0')):   # price posters hung in a row
    b.board(f'hang{i + 1}', (3.05 + i * 0.44, Y + 0.24, F + 2.17), -90, 'text', 0.4, 0.5, text=('Scoop|50', 'Cone|50', 'Samosa|15', 'Maggi|40')[i], bg=c, fg='#7A2430', edge='#C98A94')
b.board('rcmenu', (3.75, BK - T / 2 - 0.01, F + 1.85), -90, 'menu', 1.9, 1.05, lit=True, bg='#23408C', head='TODAY', cols='Veg patty burger=45,Veg plater=70,Chole bread=40,Mushroom bread=40;Samosa=15,Batata vada=15,Veg Maggi=40,Scoop=50')
b.board('strip', (XC + 0.16, Y - 0.106, F + 1.25), -90, 'tiles', 0.27, 2.0, nx=1, cells='cone/,samosa/,burger/,maggi/,coldcoffee/,conechoco/', strip='#C8202A', cell='#E05A3A')
tube_light(b, 4.7, 3.9, F + 2.72, 1.3)
bulb(b, 2.9, Y - 0.1, F + 2.66, 0.1)
b.cyl(PN(TEAL), (XD + 0.25, 1.75), 0.2, F, F + 0.48, 12, r_top=0.25, collide=True, name='bin')
for x in (XA + 0.1, XB, XC, XD - 0.1):
    b.box(ME('#6A655D'), (x - 0.04, 0.86, F), (x + 0.04, 0.94, zr(x) - 0.08), collide=True, name='post')

# chairs and a table on the walk's right end, as in 2026
for i, (x, y, l) in enumerate(((5.0, -1.0, 90), (5.9, -1.1, 95), (5.0, -2.5, -90), (5.9, -2.45, -85))):
    plastic_chair(b, x, y, S.at(x, y) + 0.04, l, BLUE, seat=f'b{i + 1}')
g = S.at(5.45, -1.75) + 0.04
b.box(PN('#DADDE2'), (4.75, -2.15, g + 0.7), (6.15, -1.35, g + 0.73))
for sx in (4.85, 6.05):
    for sy in (-2.05, -1.45): b.box(PN('#DADDE2'), (sx - 0.02, sy - 0.02, g), (sx + 0.02, sy + 0.02, g + 0.7), skip='zZ')
b.collider_box((5.45, -1.75, g + 0.36), (0.68, 0.38, 0.36), name='table')

# ================================================================ stone yard and the umbrella platform
QX0, QX1, QY0, QY1 = -10.2, -2.3, -7.7, -1.1
flagstones(b, S, -2.2, -11.9, 8.3, -0.15)
QF = round(S.span(QX0, QY0, QX1, QY1)[1] + 0.33, 3)
plinth(b, S, QX0, QY0, QX1, QY1, QF, col='#A2806C', edge='#8E4E3A', lip=0.28)
steps_to(b, S, QX1, -4.4, 2.2, 180, QF, col='#8E4E3A')
steps_to(b, S, -4.0, QY1, 2.0, 270, QF, col='#8E4E3A') if S.at(-4, -0.6) < QF - 0.1 else None
k = 0
for i, (x, y) in enumerate(((-3.9, -2.7), (-8.4, -2.7), (-3.9, -6.2), (-8.2, -6.0), (-6.1, -4.4))):
    round_table(b, x, y, QF)
    if i != 4: umbrella(b, x, y, QF, r=1.3, h=2.4, cols=(RED, WHITE) if i % 2 else (RED, RED, RED, WHITE))
    for a in ((40, 160, 280), (100, 220, 340), (20, 140, 260), (80, 200, 320), (0, 180, 90))[i]:
        k += 1
        drum_stool(b, x + 0.85 * math.cos(math.radians(a)), y + 0.85 * math.sin(math.radians(a)), QF, RED, r=0.19, h=0.45, seat=f'p{k}', look=a + 180)
# notice board against the hostel-block wall
for x in (-7.5, -5.1):
    b.box(ME('#4A3A2C'), (x - 0.04, -7.58, QF), (x + 0.04, -7.5, QF + 2.15), collide=True, name='post')
b.box(PN('#5C3A22'), (-7.5, -7.57, QF + 0.85), (-5.1, -7.51, QF + 2.15), collide=True, name='notice')
b.board('notice', (-6.3, -7.505, QF + 1.5), 90, 'notice', 2.3, 1.24, text='NOTICE BOARD',
        notes='LOST|Casio calculator|LT-1 ke paas,QUIZ NIGHT|Friday 9 PM|Team of 3,FOR SALE|Cycle|ghanti ke bina,WING TREAT|Venue: InS|Bill: birthday boy,CARROM|SAC|sham 6 baje,FOUND|Ek chappal|Left wali')
for x, y in ((-9.8, -7.2), (-9.8, -1.6), (-2.7, -7.3)):
    pot_plant(b, x, y, QF, s=1.6)

shutter(b, 'subspot', [(OX0, Y - 0.1, OX1, Y - 0.1, SILL + 0.002, HEAD)], col='#8E979C')
shutter(b, 'amul', [(PX0, Y - 0.12, PX1, Y - 0.12, F + 0.01, F + 2.44), (XB + 0.16, Y - 0.06, XC - 0.16, Y - 0.06, F + 0.01, F + 2.44)], col='#6F8894')

# ---------------------------------------------------------------- markers
b.order('subspot', ((OX0 + OX1) / 2 + 0.5, Y - 1.0, F + 0.9), (OX0 + 2.55, Y - 0.2, SILL + 0.01), -90)
b.order('amul', (4.2, Y - 0.9, F + 0.9), (4.4, Y + 0.36, F + 1.25), -90)
b.npc('subs', (-2.9, 3.1, F), look=-90, role='shopkeeper', pose='counter', joint='subspot', line='Kaunsa sub? Sauce sab daalu?')
b.npc('subcook', (-3.9, BK - 1.15, F), look=90, role='cook', pose='counter', joint='subspot', line='Paneer tikka sub, extra mint!')
b.npc('parlour', (4.2, 3.4, F), look=-90, role='shopkeeper', pose='counter', joint='amul', line='Cone ya cup? Kaunsa flavour?')
b.npc('wait1', (-3.6, Y - 1.0, F), look=85, role='student', pose='stand', joint='subspot', line='D side se lib jaate hue ek sub toh banta hai.')
b.npc('wait2', (5.3, Y - 0.95, F), look=90, role='student', pose='stand', joint='amul', line='Lib se break matlab yahan ki cold coffee.')
for n, (cx, cy, a, line) in enumerate(((-3.9, -2.7, 40, 'Veg sub kiska tha? Dono packets same hain.'), (-3.9, -2.7, 280, 'Attendance baad mein dekhenge.'), (-8.4, -2.7, 220, 'Lecture ke beech ek cone, attendance baad mein dekhenge.'), (-6.1, -4.4, 0, 'Notice board padha? Kisi ki left chappal mili hai.'))):
    b.npc(f'eat{n + 1}', (cx + 0.85 * math.cos(math.radians(a)), cy + 0.85 * math.sin(math.radians(a)), QF + 0.45), look=a + 180, role='student', pose='sit', joint='subspot' if n != 2 else 'amul', line=line)
b.marker('entrance', 'subspot', (-2.4, -0.75, S.at(-2.4, -0.75)), facing(90), place='subspot')
b.marker('entrance', 'amul', (4.2, -0.75, S.at(4.2, -0.75) + 0.04), facing(90), place='amul')
b.zone('subspot', (XA, 0.5, F - 0.1), (XB, Y, F + 2.9), cam=4, indoor=0.6, label='SubSpot', place='subspot')
b.zone('amul', (XC - 1.5, 0.5, F - 0.1), (XD, Y, F + 2.9), cam=4, indoor=0.6, label='Red Chilly Cool Cafe', place='amul')
b.zone('bay', (XB + 0.1, Y, F - 0.1), (XC - 0.1, BK, F + 2.9), cam=2.6, indoor=0.8, label='SubSpot row', place='subspot')
b.light('sub', (-3.2, 1.3, F + 2.5), '#FFD48A', 14, 10, joint='subspot')
b.light('parlour', (4.7, 0.95, F + 2.3), '#E8F0FF', 12, 10, joint='amul')
b.light('platform', (-6.1, -4.4, QF + 2.7), '#FFC98A', 12, 11, joint='subspot')
b.marker('sound', 'kitchen', (-2.6, 5.8, F + 1.1), kind='kitchen', radius=9.0)
b.marker('sound', 'fridge', (0.3, 5.8, F + 0.9), kind='fridge', radius=5.0)
b.marker('sound', 'freezer', (4.6, 2.7, F + 0.5), kind='fridge', radius=4.0)
b.marker('sound', 'chatter', (-6.1, -4.4, QF + 1.1), kind='chatter', radius=15.0)
b.marker('prop', 'bottle1', (-3.8, -2.6, QF + 0.77), kind='bottle'); b.marker('prop', 'plate1', (-6.0, -4.45, QF + 0.76), kind='plate')
b.marker('prop', 'bottle2', (5.3, -1.7, g + 0.75), kind='bottle'); b.marker('prop', 'ball', (2.2, -3.4, S.at(2.2, -3.4) + 0.2), kind='football')
b.marker('info', 'subs', (OX0 - 0.2, Y - 0.4, F + 1.3), facing(-90), title='Sub Spot', kind='menu', radius=1.0,
         text='\n'.join(('Veg sub 60', 'Paneer tikka sub 85', 'Chicken tikka sub 95', 'Egg and cheese sub 75', 'Paneer roll 65', 'Chicken burger 80', 'Peri peri fries 60', 'Cold coffee 50')))
b.marker('info', 'rc', (2.35, Y - 0.4, F + 1.3), facing(-90), title='Red Chilly Cool Cafe', kind='menu', radius=0.9,
         text='\n'.join(('Veg patty burger 45', 'Veg plater 70', 'Chole with bread 40', 'Mushroom with bread 40', 'Samosa 15', 'Batata vada 15', 'Veg Maggi 40', 'Scoop / cone 50', 'Cold coffee 45')))
b.marker('info', 'notice', (-6.3, -6.9, QF + 1.3), facing(90), title='Notice Board', kind='notice', radius=1.5,
         text='\n'.join(('LOST: Casio calculator, LT-1 ke paas. Quiz se pehle chahiye.', 'QUIZ NIGHT: Friday 9 PM, team of 3.', 'FOR SALE: Cycle, ghanti ke bina.', 'WING TREAT: Venue InS. Bill: birthday boy.', 'CARROM: SAC, sham 6 baje.', 'FOUND: Ek chappal, left wali.')))
S.write('food_subspot', interiorDistance=45, priority=43)
output(b, 'food_subspot')
