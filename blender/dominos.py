"""Domino's: the small campus-style outlet south of the New Academic Block.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/dominos.py

White walls, orange-pink tile roof with a dark eave edge, blue letters standing on the front slope, an order
window at the left end, a wall mural and seating behind a low white wall: from the one 2026 frame that shows
it. Glass front, door and the whole inside are a guess. Plain lettering only.
Local frame: front looks along -Y (north-west, towards the road); +X = south-west.
Ref: frames/exteriors/keJeFrR0PAk_t0356_crop.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_common import *

BASE = 73.85
S = Site(550.36, -6.19, 213.2, BASE)
reset()
b = FB('dominos')
common_glow(b, '#BFD8FF')
b.mat('night_letters', '#1560B0', emit=1.7)
W, BL, RD, DK = '#F1EDE4', '#0E5A9C', '#C8202A', '#2B2D31'
F = 0.12
X0, X1, Y0, Y1 = -9.4, 9.4, -2.6, 4.6              # walls
TX0, TX1, TY = -10.9, 10.9, -5.25                  # terrace
EAVE = F + 3.2
DX0, DX1 = -4.75, -3.65                            # the door
T = 0.2

plinth(b, S, TX0, TY, TX1, Y1 + 0.35, F, col='#C9B49A', edge='#E4DFD4', lip=0.2)
b.quad(PV('#D9D2C4'), (X0, Y0, F + 0.012), (X1, Y0, F + 0.012), (X1, Y1, F + 0.012), (X0, Y1, F + 0.012), face=(0, 0, 1))

# ---- shell
b.wall(PL(W), (X0, Y1), (X1, Y1), F, EAVE, T)
b.wall(PL(W), (X0, Y0), (X0, Y1), F, EAVE, T, openings=[dict(s=3.2, w=1.6, z0=1.0, z1=2.2, kind='window')])
b.wall(PL(W), (X1, Y0), (X1, Y1), F, EAVE, T, openings=[dict(s=1.4, w=1.8, z0=0.9, z1=2.3, kind='window'), dict(s=4.2, w=1.8, z0=0.9, z1=2.3, kind='window')])
fr = [dict(s=1.1, w=3.1, z0=1.0, z1=2.35, kind='gap'), dict(s=DX0 - X0, w=DX1 - DX0, z0=0, z1=2.3, kind='door'), dict(s=6.0, w=3.6, z0=0.35, z1=2.45, kind='window'), dict(s=15.6, w=2.6, z0=0.9, z1=2.35, kind='window')]
b.wall(PL(W), (X0, Y0), (X1, Y0), F, EAVE, T, openings=fr)
b.collider_box((X0 + 2.65, Y0, F + 1.7), (1.55, 0.03, 0.68), name='window')
for (p, a, s, w, z0, z1, mu) in (((X0, Y0), 0, 6.0, 3.6, 0.35, 2.45, 2), ((X0, Y0), 0, 15.6, 2.6, 0.9, 2.35, 1), ((X0, Y0), 90, 3.2, 1.6, 1.0, 2.2, 1), ((X1, Y0), 90, 1.4, 1.8, 0.9, 2.3, 1), ((X1, Y0), 90, 4.2, 1.8, 0.9, 2.3, 1)):
    with b.at((p[0], p[1], 0), a):
        b.window(ME(DK), 'glass_pane', (0, 0), s, w, F + z0, F + z1, mullions=mu)
b.quad(PL('#EFEAE0'), (X0, Y0, EAVE - 0.05), (X1, Y0, EAVE - 0.05), (X1, Y1, EAVE - 0.05), (X0, Y1, EAVE - 0.05), face=(0, 0, -1))
b.box(PL('#D8D0C0'), (X0 - T / 2 - 0.02, Y0 - T / 2 - 0.02, F), (DX0, Y0 - T / 2, F + 0.32)); b.box(PL('#D8D0C0'), (DX1, Y0 - T / 2 - 0.02, F), (X1 + T / 2 + 0.02, Y0 - T / 2, F + 0.32))
b.door('front', (DX0 + 0.02, Y0), F + 0.01, DX1 - DX0 - 0.04, 2.27, 0, 'metal_v|' + BL, glass='glass_pane', label='Door')

# ---- roof and the blue letters on its front slope
top = b.roof(RT('#D08763'), TX0, TY + 0.1, TX1, Y1 + 0.3, EAVE, 17, 0.4, 'hip', 'x', soffit=PL('#E9E2D4'), thick=0.13)
b.box(ME('#4A2F28'), (TX0 - 0.42, TY - 0.34, EAVE - 0.17), (TX1 + 0.42, TY - 0.3, EAVE + 0.03))
for x in (TX0 + 0.12, -6.6, -2.3, 2.3, 6.6, TX1 - 0.12):
    b.box(ME(DK), (x - 0.045, TY + 0.1, F), (x + 0.045, TY + 0.19, EAVE - 0.05), collide=True, name='post')
LY, LZ = TY + 1.0, EAVE + 0.62
b.text3d('night_letters', "Domino's", (-3.2, LY, LZ), -90, 1.15, depth=0.1, spacing=1.03)
for x in (-5.6, -3.2, -0.8):
    b.tube(ME(DK), (x, LY + 0.08, LZ - 0.25), (x, LY + 0.08, LZ + 0.7), 0.025, 5)
b.tube(ME(DK), (-6.0, LY + 0.08, LZ - 0.03), (-0.4, LY + 0.08, LZ - 0.03), 0.025, 5)

# ---- fascia under the eave: blue and red, plain letters
FY = Y0 - T / 2 - 0.09
b.box(ME(BL), (X0 + 0.7, FY, F + 2.5), (0.3, FY + 0.09, F + 3.02)); b.box(ME(RD), (0.3, FY, F + 2.5), (3.2, FY + 0.09, F + 3.02))
b.board('fasB', ((X0 + 1.0) / 2, FY - 0.006, F + 2.76), -90, 'text', 9.0, 0.52, text="DOMINO'S", bg=BL, fg='#FFFFFF', lit=True)
b.board('fasR', (1.75, FY - 0.006, F + 2.76), -90, 'text', 2.9, 0.52, text='PIZZA', bg=RD, fg='#FFFFFF', lit=True)
b.board('mural', (2.95, Y0 - T / 2 - 0.007, F + 1.42), -90, 'text', 4.9, 1.7, text='GARMA GARAM|PIZZA', sub='LIB SE BREAK?  YAHIN AAO', bg='#F1EDE4', fg='#26323C', subcol='#C8202A', font='hand')
b.board('takeaway', (X0 + 0.55, FY + 0.075, F + 1.75), -90, 'text', 0.85, 0.6, text='ORDER|YAHAN', bg=RD, fg='#FFFFFF')
b.board('winmenu', (-6.75, Y0 + 0.13, F + 2.2), -90, 'tiles', 3.0, 0.32, nx=6, lit=True, cells='pizza/119,pizza/259,pizza/319,toast/119,lava/109,cola/60', strip=BL, cell='#F2C46A')
# the order window: sill, a roll-up shutter over it and over the door
b.box(ME('#BFC4C8'), (X0 + 1.05, Y0 - 0.42, F + 0.96), (X0 + 4.25, Y0 + 0.35, F + 1.0), collide=True, name='sill')

# ---- low white wall with railing round the terrace; gap at the steps
def low(p, q):
    b.wall(PL(W), p, q, F, F + 0.42, 0.18)
    b.box(PL('#D9D3C6'), (min(p[0], q[0]) - 0.02, min(p[1], q[1]) - 0.11, F + 0.42), (max(p[0], q[0]) + 0.02, max(p[1], q[1]) + 0.11, F + 0.46))
    b.rail(ME(DK), [(p[0], p[1], F + 0.46), (q[0], q[1], F + 0.46)], 0.52, 1.6, bars=1)
SX0, SX1 = -5.6, -2.8
low((TX0 + 0.1, TY + 0.1), (SX0, TY + 0.1)); low((SX1, TY + 0.1), (TX1 - 0.1, TY + 0.1))
low((TX0 + 0.1, TY + 0.1), (TX0 + 0.1, -2.7)); low((TX1 - 0.1, TY + 0.1), (TX1 - 0.1, -2.7))
ex, ey = steps_to(b, S, (SX0 + SX1) / 2, TY, SX1 - SX0, 90, F, col='#CFC7B8')

# ---- terrace tables
for i, (x, seats) in enumerate(((-8.9, 0), (0.0, 1), (3.4, 1), (6.9, 1))):
    if not seats: continue
    b.box(ME('#D7DADD'), (x - 0.4, -4.35, F + 0.7), (x + 0.4, -3.6, F + 0.735)); b.cyl(ME(DK), (x, -3.97), 0.035, F, F + 0.7, 8, cap=False); b.cyl(ME(DK), (x, -3.97), 0.24, F, F + 0.03, 12)
    b.collider_box((x, -3.97, F + 0.37), (0.38, 0.36, 0.37), name='table')
    plastic_chair(b, x - 0.8, -3.97, F, 0, BL, seat=f't{i}a'); plastic_chair(b, x + 0.8, -3.97, F, 180, RD, seat=f't{i}b')
b.box(PN(BL), (10.0, -4.6, F), (10.5, -4.1, F + 1.05), collide=True, name='bin'); b.box(PN('#0A3F70'), (9.97, -4.63, F + 1.05), (10.53, -4.07, F + 1.12))

# ================================================================ inside
CX = -5.05                                                          # counter line: staff to the left of it
b.box(PL(BL), (CX - 0.3, -1.2, F), (CX, 2.6, F + 1.0), collide=True, name='counter')
b.box(ME('#E8EAEC'), (CX - 0.42, -1.25, F + 1.0), (CX + 0.12, 2.65, F + 1.04), collide=True, name='top')
b.box(PL(RD), (CX, -1.2, F + 0.62), (CX + 0.012, 2.6, F + 0.78))
b.box(ME(DK), (CX - 0.25, 0.1, F + 1.04), (CX - 0.05, 0.45, F + 1.36)); b.box('emit_case', (CX - 0.26, 0.13, F + 1.08), (CX - 0.25, 0.42, F + 1.33))
glass_case(b, CX - 0.12, 1.95, F + 1.04, 90, w=0.95, d=0.42, h=0.46, goods='pastry')
b.box(PL(W), (CX - 0.16, 2.65, F), (CX, Y1, EAVE - 0.05), collide=True, name='part')
b.box(ME(DK), (CX - 0.12, -1.3, F + 2.06), (CX - 0.05, 2.65, F + 2.82))
for y in (-1.1, 2.4): b.tube(ME(DK), (CX - 0.08, y, F + 2.8), (CX - 0.08, y, EAVE - 0.05), 0.015, 4)
b.board('menuin', (CX - 0.044, 0.68, F + 2.44), 0, 'tiles', 3.8, 0.72, nx=6, lit=True, head="MENU", headbg=BL, headcol='#FFFFFF', cells='pizza/Margherita/119,pizza/Farmhouse/259,pizza/Paneer/259,pizza/Chicken/319,toast/Breadsticks/119,lava/Choco lava/109', strip=RD, cell='#F2C46A')
# ovens, make line, box stacks
b.box(ME('#AEB4B8'), (-9.2, 0.6, F), (-8.1, 3.6, F + 0.8), collide=True, name='oven'); b.box(ME('#C4C9CD'), (-9.2, 0.6, F + 0.84), (-8.1, 3.6, F + 1.62), collide=True, name='oven')
b.box('night_led', (-8.095, 1.0, F + 1.05), (-8.09, 3.2, F + 1.22)); b.box(PN(BLACK), (-8.1, 0.9, F + 0.98), (-8.094, 3.3, F + 1.32))
b.box(ME('#C4C9CD'), (-8.6, 4.0, F + 0.86), (-5.4, 4.5, F + 0.9), collide=True, name='bench')
for i in range(3):
    for k in range(7 - i * 2): b.obox(PN(('#EDE7DA', '#E4DCCB')[k % 2]), (-8.1 + i * 0.75, 4.25, F + 0.925 + k * 0.045), (0.42, 0.42, 0.042), 3 * ((k * 5) % 3 - 1))
b.box(ME('#C4C9CD'), (-8.9, Y0 + 0.75, F + 0.86), (-6.2, Y0 + 1.25, F + 0.9), collide=True, name='bench')
for i in range(3):
    b.cyl(PN('#D9A458'), (-8.4 + i * 0.8, Y0 + 1.0), 0.19, F + 0.9, F + 0.92, 16); b.cyl(PN(('#C5402A', '#F2C752', '#F2C752')[i]), (-8.4 + i * 0.8, Y0 + 1.0), 0.165, F + 0.92, F + 0.925, 16)
# dining room
k = 0
for (x, y) in ((-1.6, 2.9), (1.2, 2.9), (4.0, 2.9), (7.0, 2.9), (1.2, -0.9), (4.4, -0.9), (7.4, -0.9)):
    b.box(PN('#E9DFCE'), (x - 0.42, y - 0.38, F + 0.71), (x + 0.42, y + 0.38, F + 0.75)); b.cyl(ME(DK), (x, y), 0.035, F, F + 0.71, 8, cap=False); b.cyl(ME(DK), (x, y), 0.22, F, F + 0.03, 12)
    b.collider_box((x, y, F + 0.37), (0.4, 0.36, 0.37), name='table')
    for sx in (-1, 1):
        k += 1
        with b.at((x + sx * 0.78, y, F), 0 if sx < 0 else 180):
            c = PN(RD if k % 2 else BL)
            b.box(c, (-0.2, -0.2, 0.42), (0.2, 0.2, 0.46)); b.box(c, (-0.22, -0.2, 0.46), (-0.18, 0.2, 0.86))
            for a in (-0.17, 0.17):
                for d in (-0.17, 0.17): b.tube(ME(STEEL), (a, d, 0), (a, d, 0.42), 0.012, 4)
            b.collider_box((0, 0, 0.23), (0.2, 0.2, 0.23), name='chair')
            b.seat(f'd{k}', (0, 0, 0.46), look=0)
b.cyl(PN('#E9E4DA'), (4.0, 2.9), 0.2, F + 0.75, F + 0.76, 18); b.cyl(PN('#C98C42'), (4.0, 2.9), 0.17, F + 0.76, F + 0.775, 18); b.cyl(PN('#F2C752'), (4.0, 2.9), 0.15, F + 0.775, F + 0.78, 18)
for (x, w) in ((-2.0, 3.6), (3.2, 3.6), (7.4, 2.6)):
    b.box(PL((BL, RD, BL)[int((x + 2) // 5) % 3]), (x - w / 2, Y1 - T / 2 - 0.02, F + 1.15), (x + w / 2, Y1 - T / 2, F + 1.2))
b.board('in1', (0.3, Y1 - T / 2 - 0.012, F + 2.0), -90, 'poster', 2.4, 1.2, text='CHEESE BURST', dish='pizza', bg=BL, bg2='#083A66')
b.board('in2', (5.4, Y1 - T / 2 - 0.012, F + 2.0), -90, 'text', 3.4, 1.0, text='LATE NIGHT?|HUM KHULE HAIN.', bg=RD, fg='#FFFFFF')
fridge(b, -3.9, Y1 - 0.5, F, 0, w=0.8, col=BL)
for (x, y) in ((-1.6, 1.0), (3.0, 1.0), (7.2, 1.0), (-7.2, 1.0)): tube_light(b, x, y, EAVE - 0.09, 1.5)
for x in (-7.6, -1.6, 4.6, 8.8): tube_light(b, x, -3.9, EAVE - 0.17, 1.2)

shutter(b, 'dominos', [(X0 + 1.1, Y0 - T / 2 - 0.03, X0 + 4.2, Y0 - T / 2 - 0.03, F + 1.005, F + 2.42), (DX0 - 0.1, Y0 - T / 2 - 0.03, DX1 + 0.1, Y0 - T / 2 - 0.03, F + 0.01, F + 2.42)], col='#8E979C')

# ---- delivery scooters, on the real ground beside the steps
for i, (x, y, r) in enumerate(((-7.0, -6.55, 78), (-8.1, -6.6, 84), (-9.2, -6.5, 96))):
    scooter(b, x, y, S.at(x, y) + 0.01, r, body=('#EDEDEA', '#C8202A', '#EDEDEA')[i], box=(BL, RD, BL)[i])

# ---------------------------------------------------------------- markers
b.order('dominos', (CX + 0.95, 0.9, F + 0.9), (CX - 0.12, 0.95, F + 1.05), 0)
b.marker('order', 'dominos_window', (-6.7, Y0 - 1.05, F + 0.9), facing(-90), joint='dominos')
b.marker('dish', 'dominos_window', (-6.7, Y0 - 0.22, F + 1.01), facing(-90), joint='dominos')
b.npc('counter', (CX - 0.95, 0.9, F), look=0, role='shopkeeper', pose='counter', joint='dominos', line='Regular, medium ya large?')
b.npc('window', (-6.9, Y0 + 0.5, F), look=-90, role='shopkeeper', pose='counter', joint='dominos', line='Takeaway? Yahin se le lo.')
b.npc('cook', (-7.45, 2.2, F), look=180, role='cook', pose='counter', joint='dominos', line='Oven mein gaya, bas aa raha hai.')
b.npc('wait1', (CX + 1.2, -0.2, F), look=170, role='student', pose='stand', joint='dominos', line='Juniors ko campus mein hi pizza mil gaya, humne toh Gaja se kaam chalaya.')
b.npc('eat1', (4.0 - 0.78, 2.9, F + 0.46), look=0, role='student', pose='sit', joint='dominos', line='Aakhri slice kiska? Mera. Mera hi hai.')
b.npc('eat2', (4.0 + 0.78, 2.9, F + 0.46), look=180, role='student', pose='sit', joint='dominos', line='Oregano extra le lena, wing mein kaam aayega.')
b.npc('eat3', (3.4 - 0.8, -3.97, F + 0.44), look=0, role='student', pose='sit', joint='dominos', line='NAB ka lab khatam, ab pizza.')
b.marker('entrance', 'dominos', ((SX0 + SX1) / 2, ey - 0.6, S.at((SX0 + SX1) / 2, ey - 0.6)), facing(90), place='dominos')
b.zone('hall', (X0, Y0 + 0.1, F - 0.1), (X1, Y1, EAVE), cam=3.6, indoor=0.85, label="Domino's", place='dominos')
b.zone('terrace', (TX0, TY, F - 0.1), (TX1, Y0, EAVE), cam=4, indoor=0.6, label="Domino's", place='dominos')
b.light('hall', (2.0, 1.2, F + 2.7), '#FFF1DC', 24, 14)
b.light('kitchen', (-6.9, 1.2, F + 2.7), '#F4F6FF', 14, 9)
b.light('front', (-5.2, -4.0, F + 2.6), '#FFF1DC', 16, 11)
b.marker('sound', 'kitchen', (-7.4, 2.0, F + 1.1), kind='kitchen', radius=9.0); b.marker('sound', 'fridge', (-3.9, 4.0, F + 0.9), kind='fridge', radius=5.0)
b.marker('sound', 'chatter', (3.5, 1.2, F + 1.1), kind='chatter', radius=12.0); b.marker('sound', 'ac', (8.6, 4.2, F + 2.4), kind='ac', radius=8.0)
b.marker('prop', 'bottle1', (1.3, 2.95, F + 0.78), kind='bottle'); b.marker('prop', 'plate1', (6.9, -3.95, F + 0.75), kind='plate')
b.marker('prop', 'box1', (0.05, -4.0, F + 0.78), kind='box'); b.marker('prop', 'ball', (8.6, -6.9, S.at(8.6, -6.9) + 0.16), kind='football')
b.marker('info', 'menu', (CX + 0.5, -1.0, F + 1.3), facing(0), title="Domino's Pizza", kind='menu', radius=0.8,
         text='\n'.join(('Margherita 119', 'Farmhouse 259', 'Peppy paneer 259', 'Chicken dominator 319', 'Garlic breadsticks 119', 'Choco lava cake 109', 'Cold drink 60', 'Subah 11 se raat 3 tak')))
S.write('dominos', y=BASE, replaces=['w1465670505'], interiorDistance=45, priority=44)
output(b, 'dominos')
print('FLOOR', F, 'steps end', ex, ey)
