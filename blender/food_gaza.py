"""Shree Gajalaxmi Snacks ("Gaza" / "Gaja"): the little sheet-roofed shed beside the A-side covered walkway.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/food_gaza.py

Local frame: front (counter) looks along -Y, which is north-west in the world, so that somebody coming down
the covered walkway towards A-Mess sees it on the left, as in the 2020 footage. +X is the walkway side.
Refs: frames/interiors/gajalakshmi_shed*, a_side_covered_walkway*, food_shops.md "Gajalaxmi".
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_common import *

S = Site(-59.65, -32.9, 225.4)
reset()
b = FB('food_gaza')
common_glow(b, '#FFC23C', inner='#B9382F', inner_emit=0.5)
F = round(S.span(-2.9, -3.7, 2.9, 3.5)[1] + 0.07, 3)       # floor level: just above the highest ground under it
SHEET, WALLW = '#F1ECE2', '#E4DDD0'
Wx, D = 2.8, 3.4                                            # half width, depth of the shed
OPEN0, OPEN1, SILL, HEAD = -2.62, 1.18, F + 0.95, F + 2.18

plinth(b, S, -2.95, -3.7, 2.95, 3.5, F, col='#9C9186', edge='#8F857A', m=PL)

# ---- walls: ribbed sheet, white outside, warm red inside (it glows at night)
def sheet_wall(p, q, z0, z1, inside):
    """thin sheet from p to q; `inside` = direction (x, y) of the room"""
    (ax, ay), (bx, by) = p, q
    o = 0.03
    b.quad(CO(WALLW), (ax, ay, z0), (bx, by, z0), (bx, by, z1), (ax, ay, z1), face=(-inside[0], -inside[1], 0))
    b.quad('night_inner', (ax + inside[0] * o, ay + inside[1] * o, z0), (bx + inside[0] * o, by + inside[1] * o, z0),
           (bx + inside[0] * o, by + inside[1] * o, z1), (ax + inside[0] * o, ay + inside[1] * o, z1), face=(inside[0], inside[1], 0))
    b.collider_box(((ax + bx) / 2, (ay + by) / 2, (z0 + z1) / 2), (max(abs(bx - ax) / 2, 0.05), max(abs(by - ay) / 2, 0.05), (z1 - z0) / 2), name='wall')

RIDGE = F + 3.02
BACK = F + 2.42
sheet_wall((-Wx, D), (Wx, D), F, BACK, (0, -1))
for sx, inn in ((-Wx, 1), (Wx, -1)):
    sheet_wall((sx, 0), (sx, D), F, BACK, (inn, 0))
    for f, col in ((-inn, WALLW), (inn, '#9E3028')):        # gable above the side wall
        b.tri(CO(col), (sx + (0.03 * inn if f == inn else 0), 0.1, RIDGE - 0.03), (sx + (0.03 * inn if f == inn else 0), 0, BACK), (sx + (0.03 * inn if f == inn else 0), D, BACK), face=(f, 0, 0))
# front: counter wall, opening, the panel that carries the red menu board
b.box(PL('#B0201F'), (-Wx, -0.06, F), (OPEN1, 0.06, SILL), collide=True, name='counter')
b.box(PL('#E9E3D6'), (OPEN1, -0.05, F), (Wx, 0.05, RIDGE - 0.06), collide=True, name='wall')
b.box(PL('#E9E3D6'), (-Wx, -0.05, HEAD), (OPEN1, 0.05, RIDGE - 0.06), collide=True, name='lintel')     # or one climbs over the counter, head through the board
b.box(PL('#E9E3D6'), (-Wx, -0.05, SILL), (OPEN0, 0.05, HEAD), collide=True, name='wall')
b.box(ME('#C9CCCE'), (-2.66, -0.38, SILL - 0.04), (OPEN1 + 0.02, 0.42, SILL + 0.01), collide=True, name='top')
b.box(PN('#D9A85C'), (-2.6, -0.075, F + 0.62), (1.1, -0.062, F + 0.86))

# ---- roof: two white corrugated slopes, the front one long enough to shelter the queue
b.box(ME('#7E1B1E'), (-3.0, -3.52, F + 2.36), (3.0, -3.46, F + 2.42))
corr_sheet(b, SHEET, -3.05, 3.05, (-3.62, F + 2.44), (0.12, RIDGE + 0.03), pitch=0.2, amp=0.03, under='#CFC8BA')
corr_sheet(b, SHEET, -3.05, 3.05, (D + 0.3, F + 2.36), (0.08, RIDGE + 0.03), pitch=0.2, amp=0.03, under='#CFC8BA')
b.collider_box((0, -1.75, F + 2.76), (3.05, 1.9, 0.05), rot=Matrix.Rotation(math.atan2(0.59, 3.74), 4, 'X'), name='roof')
b.collider_box((0, 1.89, F + 2.7), (3.05, 1.86, 0.05), rot=Matrix.Rotation(-math.atan2(0.69, 3.62), 4, 'X'), name='roof')     # the slope over the kitchen
for x in (-2.9, 0, 2.9):                                    # porch rafters
    b.tube(ME('#7E1B1E'), (x, -3.5, F + 2.36), (x, 0, RIDGE - 0.12), 0.025, 5)
for x in (-2.88, 2.88):
    b.box(ME('#8E1F22'), (x - 0.035, -3.52, F - 0.02), (x + 0.035, -3.45, F + 2.4), collide=True, name='post')

# ---- the fascia on the porch edge: white name board between two red ones, scalloped valance, bunting
for i, x in enumerate((-2.25, 2.25)):
    b.box(ME('#B51A22'), (x - 0.77, -3.60, F + 2.44), (x + 0.77, -3.56, F + 3.06))
b.box(ME('#EDEAE2'), (-1.48, -3.61, F + 2.44), (1.48, -3.56, F + 3.10))
b.sign('name', (0, -3.615, F + 2.77), -90, 'SHREE GAJLAXMI SNACKS', 2.94, 0.62, bg='#FBFAF5', fg='#151515', weight=800, lit=0.8)
b.board('coldL', (-2.25, -3.606, F + 2.75), -90, 'hoard', 1.52, 0.60, text='COLD DRINKS', lit=True)
b.board('coldR', (2.25, -3.606, F + 2.75), -90, 'hoard', 1.52, 0.60, text='COLD DRINKS', lit=True)
for x in (-1.0, 1.0):                                       # stays that hold the board up
    b.tube(ME('#55585C'), (x, -3.55, F + 3.0), (x, -2.7, F + 2.6), 0.012, 4)
scallops(b, WHITE, (-3.02, -3.6), (3.02, -3.6), F + 2.45, w=0.2, drop=0.2, band=0.09)
bunting(b, (-2.88, -3.4, F + 2.21), (0, -3.4, F + 2.22), 0.04, size=0.14)
bunting(b, (0, -3.4, F + 2.22), (2.88, -3.4, F + 2.21), 0.04, size=0.14)
bunting(b, (-2.86, -3.4, F + 2.36), (-2.86, -0.1, F + 2.62), 0.1)
bunting(b, (2.86, -3.4, F + 2.36), (2.86, -0.1, F + 2.62), 0.1)

# ---- boards
b.board('menu', (1.99, -0.056, F + 1.5), -90, 'menu', 1.5, 1.6, lit=True, bg='#B3151D', head='SHREE GAJALAXMI SNACKS', headcol='#FFFFFF',
        cols='VEGETARIAN:Vada Pav,Alu Pav,Mirchi Pav,Mirchi Pakoda,Butter Pav,Cheese Vada Pav,Butter Cheese Alu,French Toast;'
             'NON-VEGETARIAN:Omelette Pav,Half Fry Pav,Palti Pav,Cheese Omelette,Bhurjee Pav,Cheese Palti Pav,Double Omelette,Cheese Fr. Toast',
        colhead='#FFD23A', fg='#FFF6E0', foot='BEVERAGES')
b.board('tea', (-0.1, -0.392, F + 0.72), -90, 'text', 0.95, 0.26, text='Tea & Coffee|Served Here', bg='#FFD23A', fg='#6A1712', font='hand')
b.board('side', (Wx + 0.012, 1.7, F + 1.18), 0, 'hoard', 3.1, 1.95, text='COLD DRINKS', sub='SHREE GAJALAXMI SNACKS')
b.board('strip', (-Wx - 0.012, 0.42, F + 1.2), 180, 'hoard', 0.62, 1.9, text='COLD|DRINKS')
b.board('strip2', (-2.05, -0.066, F + 2.55), -90, 'hoard', 1.0, 0.42, text='COLD DRINKS')
b.board('open', (0.4, -0.056, F + 2.52), -90, 'text', 1.9, 0.32, text='RAAT 2:30 TAK KHULA', bg='#1C1C1E', fg='#FFD23A', lit=True)
# the tall red hoarding on its own frame at the left of the porch, with the pav poster below
b.box(ME('#2B2B2E'), (-3.62, -3.36, F - 0.4), (-3.57, -3.30, F + 2.5), collide=True, name='post')
b.box(ME('#2B2B2E'), (-3.62, -1.86, F - 0.4), (-3.57, -1.80, F + 2.5), collide=True, name='post')
b.box(PN('#B0181F'), (-3.625, -3.34, F + 0.15), (-3.565, -1.82, F + 2.45), collide=True, name='hoarding')
b.board('poster', (-3.63, -2.58, F + 1.3), 180, 'poster', 1.44, 2.2, text="YOUR|FOOD'S|BEST|FRIEND", dish='pav')
b.board('poster2', (-3.56, -2.58, F + 1.3), 0, 'poster', 1.44, 2.2, text="YOUR|FOOD'S|BEST|FRIEND", dish='pav')

# ---- counter and kitchen
stove(b, 0.62, 0.12, SILL + 0.01, 0, tawa=0.33)
glass_case(b, -1.55, 0.0, SILL + 0.01, 0, w=1.25, d=0.5, h=0.52, goods='pav')
plate_stack(b, -0.6, -0.12, SILL + 0.01, 8)
plate_stack(b, -0.6, 0.2, SILL + 0.01, 5)
b.cyl(PN('#B4231E'), (-0.35, -0.2), 0.035, SILL, SILL + 0.17, 8, r_top=0.02)      # ketchup, green chutney
b.cyl(PN('#4F8A2E'), (-0.25, -0.2), 0.035, SILL, SILL + 0.17, 8, r_top=0.02)
b.box(PN('#D8B06A'), (-0.86, 0.02, SILL + 0.01), (-0.72, 0.3, SILL + 0.12))         # tray of pavs
for k in range(6):
    b.obox(PN('#CF9550'), (0.12 + 0.11 * (k % 2), -0.18 + 0.11 * (k // 2), SILL + 0.045), (0.1, 0.1, 0.065))
b.box(ME('#8F9498'), (-2.5, 2.75, F + 0.82), (2.4, 3.3, F + 0.86), collide=True, name='bench')
for x in (-2.4, 0, 2.3):
    b.box(ME('#6B6F73'), (x - 0.03, 2.8, F), (x + 0.03, 3.25, F + 0.82), skip='zZ')
shelf(b, -2.5, 0.4, 3.36, F + 1.42, seed=2)
shelf(b, -2.5, 0.4, 3.36, F + 1.86, seed=5)
jars(b, 0.7, 3.05, F + 0.86, 5)
stove(b, -1.4, 3.0, F + 0.86, 0, tawa=0.28)
b.cyl(ME('#C9CDD0'), (1.7, 3.0), 0.2, F + 0.86, F + 1.2, 14)                        # chai pateela
b.box(PN('#F4E9D0'), (-0.4, 2.85, F + 0.86), (0.1, 3.2, F + 1.05)); b.box(PN('#EFE6D4'), (-0.36, 2.88, F + 1.05), (0.04, 3.16, F + 1.2))   # egg trays
gas_cylinder(b, 2.3, 2.4, F)
gas_cylinder(b, 2.3, 1.95, F, '#B3222B')
fridge(b, -2.42, -0.72, F, 0, w=0.7, d=0.62, h=1.9)
tube_light(b, -0.7, 0.55, RIDGE - 0.32, 1.2)
tube_light(b, 0.3, -1.7, F + 2.55, 1.2)
for x in (-1.9, 1.9):
    bulb(b, x, -3.2, F + 2.45, 0.22)
led(b, [(-3.0, -3.63, F + 3.12), (3.0, -3.63, F + 3.12)], 0.016)

# ---- buckets, stools, tables
for x, y, c in ((-0.35, -0.62, ORANGE), (0.1, -0.66, ORANGE), (2.55, -0.45, ORANGE)):
    bucket(b, x, y, F, c)
standing_table(b, 1.75, -2.35, F)
plate_stack(b, 1.72, -2.3, F + 1.05, 1)
b.cyl(PN('#C98A46'), (1.72, -2.3), 0.05, F + 1.065, F + 1.11, 8, r_top=0.03)
GND = lambda x, y: S.at(x, y)
for i, (x, y, c, look) in enumerate(((-1.95, -2.75, RED, 40), (-1.2, -2.2, RED, 200), (-2.0, -1.75, BLUE, -20))):
    drum_stool(b, x, y, F, c, r=0.17, h=0.44, seat=f's{i + 1}', look=look)
b.box(ME('#8F9498'), (-1.88, -2.48, F + 0.0), (-1.36, -2.02, F + 0.02), skip='zZ')
# plastic table and chairs on the earth to the left, under the trees
tx, ty = -5.2, -1.2
g = GND(tx, ty)
b.box(PN('#EDE8DC'), (tx - 0.42, ty - 0.42, g + 0.70), (tx + 0.42, ty + 0.42, g + 0.73))
for sx in (-0.36, 0.36):
    for sy in (-0.36, 0.36):
        b.box(PN('#EDE8DC'), (tx + sx - 0.025, ty + sy - 0.025, g - 0.1), (tx + sx + 0.025, ty + sy + 0.025, g + 0.7), skip='zZ')
b.collider_box((tx, ty, g + 0.36), (0.4, 0.4, 0.36), name='table')
for i, (dx, dy, look) in enumerate(((-0.8, 0, 0), (0.8, 0, 180), (0, -0.8, 90))):
    plastic_chair(b, tx + dx, ty + dy, GND(tx + dx, ty + dy), look, RED if i != 1 else BLUE, seat=f'c{i + 1}')
wheelie_bin(b, -3.6, -0.6, GND(-3.6, -0.6), 90, BIN_GREEN)
for i, (x, y) in enumerate(((3.55, -3.4), (3.75, -2.9), (3.5, -2.45), (3.8, -1.95))):   # red flower pots by the walkway
    pot_plant(b, x, y, GND(x, y), '#B4402F', ('#5B8A3A', '#8A9A3A')[i % 2], 1.0 + 0.15 * (i % 2))
# porch step, only where the ground is lower
steps_to(b, S, 0.0, -3.7, 3.4, 90, F, col='#9C9186')

shutter(b, 'gaza', [(OPEN0, -0.03, OPEN1, -0.03, SILL + 0.012, HEAD)], col='#8E979C')

# ---- markers
b.order('gaza', (-0.2, -0.75, F + 0.9), (-0.25, -0.24, SILL + 0.02), -90)
b.npc('cook', (0.45, 0.85, F), look=-90, role='cook', pose='counter', joint='gaza', line='Bolo bhai, cheese palti ya bhurjee?')
b.npc('counter', (-0.7, 0.85, F), look=-90, role='shopkeeper', pose='counter', joint='gaza', line='Chhutta dena bhaiya!')
b.npc('wait1', (0.35, -1.45, F), look=90, role='student', pose='stand', joint='gaza', line='Mess mein kya bana hai? Chhodo, Gaja chalte hain.')
b.npc('wait2', (1.15, -1.75, F), look=100, role='student', pose='stand', joint='gaza', line='Bhaiya ek butter cheese aloo... aur ek french toast bhi.')
b.npc('sit1', (tx - 0.8, ty, GND(tx - 0.8, ty) + 0.44), look=0, role='student', pose='sit', joint='gaza', line='3 AM, pet khaali, raasta ek hi: A side wala Gaja.')
b.marker('entrance', 'gaza', (0.2, -4.6, S.at(0.2, -4.6)), facing(90), place='gaza')
b.zone('porch', (-3.0, -3.6, F - 0.1), (3.0, 0.1, F + 3.0), cam=4, indoor=0.6, label='Gaja: Shree Gajalaxmi Snacks', place='gaza')
b.light('porch', (0, -1.7, F + 2.3), '#FFC27A', 16, 11)
b.light('kitchen', (-0.4, 0.9, F + 2.3), '#FFE2B0', 10, 7)
b.marker('sound', 'tawa', (0.6, 0.2, F + 1.1), kind='kitchen', radius=9.0)
b.marker('sound', 'fridge', (-2.42, -0.7, F + 0.8), kind='fridge', radius=4.0)
b.marker('sound', 'chatter', (0, -2.6, F + 1.2), kind='chatter', radius=12.0)
b.marker('prop', 'bottle1', (1.9, -2.45, F + 1.08), kind='bottle')
b.marker('prop', 'plate1', (tx + 0.1, ty + 0.1, g + 0.75), kind='plate')
b.marker('prop', 'bucket1', (0.55, -0.7, F + 0.02), kind='bucket')
b.marker('prop', 'ball', (-4.2, -4.2, S.at(-4.2, -4.2) + 0.15), kind='football')
b.marker('info', 'menu', (1.99, -0.3, F + 1.3), facing(-90), title='Shree Gajalaxmi Snacks', kind='menu', radius=1.3,
         text='Vada pav 20\nAlu pav 20\nMirchi pav 20\nMirchi pakoda 30\nButter pav 20\nOmelette pav 40 (single) / 60 (double)\nHalf fry pav 40\nPalti pav 45\nCheese palti pav 60\nBhurjee pav 50\nFrench toast 40 / with cheese 55\nTea 12, Coffee 20')

S.write('food_gaza', interiorDistance=45, priority=40)
output(b, 'food_gaza')
print('FLOOR', F)
