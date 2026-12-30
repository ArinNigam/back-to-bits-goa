"""D-Mess: the newer dining hall of the D side (DH-1..6). At night it is DNC.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/mess_d.py

Nothing like A and C: one very big hall under a pitched, boarded ceiling on brown rafters, a row of bright
yellow pillars with slatted brown brackets down one side, the serving aisle behind them under a low flat
ceiling, and brick walls with brown-framed windows on the other three sides (research/raw/youtube_interiors.md,
"D mess"; frames research/frames/interiors/d_mess_*). Outside it speaks the language of the D side: exposed
brick below, cream above, an arcade of brick arches along the front, wide tiled roofs.

On its OpenStreetMap footprint (a T: the hall is the bar, the kitchens the stem). The path from the "D mess
crossroad" arrives at the middle of the long side that looks at DH-2 and DH-3, so that side is the front; the
model is built in the kit's plan (front towards -Y, kitchen at +Y) and turned by 180 degrees.

What is D's own:
  * yellow pillars, brick walls, a polished grey floor, steel tables, white and dark brown chairs, round plates
  * the counters stand free between the pillars and the kitchen wall, cold things first, the hot line after
  * a lit bakery case (birthday cakes), a blue and a red drinks fridge side by side, crates on a trolley
  * the marker board on wheels by the brick wall, notices taped to the pillars, no posters
  * hand-wash at the far end of the serving aisle: four basins under wood-framed mirrors
  * DNC after 11 pm: token table by the pillars, noodles, Maggi and dosa from the first hot counters

Guessed (no photo): everything outside, the three front doors, where the kitchen doors and the return window are.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mess_common import *

fp = load_footprint('mess_d')
reset()
b = MB('mess_d', ['#E8E5DC', '#4A3326'])

# The pad is level under the hall except along the front, where the ground climbs 0.3 m towards one corner:
# the model stands a hand higher than its pad so the verandah floor stays clear of it.
LIFT = 0.15
G = Ground('mess_d', LIFT)

X0, X1 = -30.55, 30.55                       # end walls
YV, Y0, YP, Y1 = -26.15, -23.3, -6.0, 0.38   # verandah edge, front wall of the hall, yellow pillars, kitchen wall
YA = YV + 0.3                                # line of the arcade
ZE, TAN = 5.0, 0.3                           # eaves of the hall roof
YR = (Y0 + YP) / 2
ZR = ZE + (YP - Y0) / 2 * TAN
ZA = 3.8                                     # ceiling of the serving aisle
BAY = (X1 - X0) / 15
BAYS = [X0 + BAY * (i + 0.5) for i in range(15)]
DOORS = {'west': BAYS[2], 'main': BAYS[7], 'east': BAYS[12]}
PILLARS = [-27.495 + 6.11 * i for i in range(10)]
BRICK, BRICK_IN, CREAM, CREAM_IN, YELLOW, WOOD, TILE = '#A0513E', '#9C5A49', '#EADFC2', '#EFE6CF', '#DDB52B', '#5A3B28', '#A35440'
FLOOR = '#6C695D'
W, WI = PL(CREAM), PL(WHITE_IN)
YC = -3.55                                   # centre line of the counters
HATCH, RETURN = (16.0, 21.5), -14.0
ROWS = [Y0 + 2.9 + 2.75 * i for i in range(5)]
BLOCKS = {'a': (-29.3, 3), 'b': (-18.7, 7), 'c': (1.9, 7), 'd': (22.1, 3)}

hatch = lambda c, w, z0=0.9, z1=2.4: dict(c=c, w=w, z0=z0, z1=z1, kind='window')
FRONT = [dict(c=c, w=2.4 if i == 7 else 2.2, z1=2.4, kind='door') if i in (2, 7, 12) else dict(c=c, w=2.3, z0=0.95, z1=2.45, kind='window', mull=3)
         for i, c in enumerate(BAYS)]
END = [hatch(y, 2.2, 0.95, 2.45) for y in (-20.4, -16.3, -12.2, -8.4)]
KOPS = [hatch(RETURN, 2.0, 0.9, 2.1), hatch((HATCH[0] + HATCH[1]) / 2, HATCH[1] - HATCH[0], 0.9, 2.5)]

INFO = {
    'cold': ('Thanda counter', 'Dahi, salad, papad: D-Mess mein line yahin se shuru hoti hai.'),
    'roti': ('Roti counter', 'Garam roti. Raat ko yahin DNC ka dosa utarta hai.'),
    'rice': ('Chawal counter', 'Chawal yahan. Raat ko isi tray mein Maggi.'),
    'sabzi': ('Sabzi aur dal', 'Do sabzi, ek dal. Gol thali mein jagah khud banani padti hai.'),
    'special': ('Special counter', 'Anda, chicken ya aaj ka special. Raat ko Schezwan noodles.'),
    'sweet': ('Meetha', 'Meetha aur achaar. Ek hi milega!'),
    'drink': ('Chai aur doodh', 'Chai, coffee, Bournvita, garam aur thanda doodh.'),
}
LINES = ['DNC ka Schezwan noodles try kiya?', 'Aaj bakery mein pastry aayi hai.', 'Peele pillar ke paas baithte hain.', 'DLT se seedha yahan aaya hoon.',
         'Kal quiz hai, jaldi kha.', 'Roti garam hai aaj.', 'Dal mein namak kam hai.', 'Birthday cake yahin se liya tha.', 'Chal, iske baad DH-3 ke lawn pe.',
         'Ek aur gulab jamun milega kya?', 'Pepsi wala fridge khula hai?', 'D-Mess best hai, behes khatam.', 'Thali gol hai, sab mil jaata hai.',
         'Sabudana vada aaj snacks mein.', 'NAB se bhaag ke aaya hoon.', 'Bournvita le aa yaar.', 'Itni badi mess, phir bhi seat nahi.', 'Sunday ko paneer hai.',
         'Lab report baaki hai abhi.', 'Kofta accha bana hai aaj.']


def ceil_z(y):
    """Underside of the hall ceiling at y."""
    return ZE + 0.07 + (min(y - Y0, YP - y)) * TAN


def shell(b):
    # ---------------- plinth, floors
    for (a, e, g, h) in ((-30.78, YV, 0.0, Y1 + 0.115), (0.0, YV, 30.78, Y1 + 0.115)):
        b.box(PL('#8F887A'), (a, e, -0.95), (g, h, F), skip='zZ')
        b.quad(ST('#8A8577'), (a, e, F), (g, e, F), (g, h, F), (a, h, F), face=(0, 0, 1))
        b.collider_box(((a + g) / 2, (e + h) / 2, F / 2 - 0.4), ((g - a) / 2, (h - e) / 2, F / 2 + 0.4), name='floor')

    # ---------------- the arcade: brick piers, low arches, a parapet in every bay that is not a way in
    ztop, zs = 3.34, F + 1.95
    for i in range(16):
        x = min(max(X0 + BAY * i, X0 + 0.2), X1 - 0.2)
        b.column(PL(BRICK), x, YA, F, zs, 0.6, name='pier')
        b.box(PL(CREAM), (x - 0.3, YA - 0.18, zs), (x + 0.3, YA + 0.18, ztop), skip='zZ')
        b.box(PL('#8F887A'), (x - 0.34, YA - 0.34, F), (x + 0.34, YA + 0.34, F + 0.22), skip='zZ')
        b.box(PL(CREAM), (x - 0.34, YA - 0.34, zs - 0.14), (x + 0.34, YA + 0.34, zs), skip='zZ')
    for i, c in enumerate(BAYS):
        xa, xb = c - BAY / 2 + 0.3, c + BAY / 2 - 0.3
        arch_bay(b, xa, xb, YA, zs, 0.6, ztop, 0.36, PL(CREAM))
        if i not in (2, 7, 12):
            b.box(PL(BRICK), (xa, YA - 0.12, F), (xb, YA + 0.12, F + 0.72), skip='xXz', collide=True, name='parapet')
            b.box(PL(CREAM), (xa, YA - 0.16, F + 0.72), (xb, YA + 0.16, F + 0.79), skip='xX')
    for s, x in ((-1, X0), (1, X1)):          # the two ends of the verandah
        b.box(PL(CREAM), (x - 0.18, YA, zs + 0.5), (x + 0.18, Y0, ztop), skip='y')
        b.box(PL(BRICK), (x - 0.12, YA + 0.3, F), (x + 0.12, Y0 - 0.115, F + 0.72), skip='yYz', collide=True, name='parapet')
        b.box(PL(CREAM), (x - 0.16, YA + 0.3, F + 0.72), (x + 0.16, Y0 - 0.115, F + 0.79), skip='yY')
    b.box(PL(CREAM), (X0 - 0.3, YA - 0.22, ztop), (X1 + 0.3, YA + 0.22, ztop + 0.1))
    # lean-to roof of the verandah, boarded underneath
    ye, yt, ze, zt = YV - 0.55, Y0 - 0.1, 3.3, 4.16
    slope(b, RT(TILE), X0 - 0.7, X1 + 0.7, ye, yt, ze, zt)
    slope(b, PL('#E4D9BD'), X0 - 0.7, X1 + 0.7, ye, yt, ze, zt, down=True, off=0.06)
    b.box(PL(WOOD), (X0 - 0.7, ye - 0.03, ze - 0.14), (X1 + 0.7, ye + 0.03, ze + 0.02))
    for x in DOORS.values():
        steps(b, (x, YV, 0), -90, 3.4)
        b.box(ST('#8E8878'), (x - 1.7, YV - 1.3, G.low(x - 1.7, YV - 1.3, x + 1.7, YV) - 0.4), (x + 1.7, YV, -0.3), skip='zZ')

    # ---------------- the hall: front wall, end walls with gables, the beam on the yellow pillars
    run(b, 'x', Y0, X0, X1, 0, ZE, W, ops=FRONT, name='front')
    windows(b, 'x', Y0, FRONT, frame=WOOD)
    skin(b, 'x', Y0 - 0.115, X0, X1, 0.0, F + 2.75, PL(BRICK), FRONT, th=-0.02)
    for a, g in ((X0 + 1.0, -2.2), (2.2, X1 - 1.0)):
        skin(b, 'x', Y0 - 0.115, a, g, 4.34, 4.8, PL('#3A332C'), th=-0.02)
    for s, x in ((-1, X0), (1, X1)):
        run(b, 'y', x, Y0, YP, 0, ZE, W, ops=END, name='end')
        windows(b, 'y', x, END, frame=WOOD, mull=3)
        run(b, 'y', x, YP, Y1, 0, ZA + 0.6, W, name='end')
        skin(b, 'y', x + s * 0.115, Y0, Y1, 0.0, F + 2.75, PL(BRICK), END, th=s * 0.02)
        with b.at((x, YR, 0), 90 * s):
            gable(b, (YP - Y0) / 2, ZE, TAN, wins=[(0, 1.8, ZE + 0.75, ZE + 1.85)], m=PL(CREAM), inner=PL(CREAM_IN), frame=WOOD)
    run(b, 'x', YP, X0, X1, 3.4, ZE, W, t=0.5, name='beam')
    run(b, 'x', Y1, X0, X1, 0, ZA + 0.6, W, ops=KOPS, name='kitchen')
    for a, g in ((X0, -17.91), (15.45, X1)):
        skin(b, 'x', Y1 + 0.115, a, g, 0.0, F + 2.75, PL(BRICK), th=0.02)
    # roof of the hall (the boards under it are the ceiling), roof slab of the serving aisle
    for ye in (Y0 - 0.65, YP + 0.65):
        ze = ZE + 0.12 - 0.65 * TAN
        slope(b, RT(TILE), X0 - 0.75, X1 + 0.75, ye, YR, ze, ZR + 0.12)
        slope(b, PL('#E8DFC8'), X0 - 0.75, X1 + 0.75, ye, YR, ze, ZR + 0.12, down=True, off=0.05)
        b.box(PL(WOOD), (X0 - 0.75, ye - 0.03, ze - 0.16), (X1 + 0.75, ye + 0.03, ze + 0.01))
    b.box(RT('#8A4636'), (X0 - 0.75, YR - 0.15, ZR + 0.06), (X1 + 0.75, YR + 0.15, ZR + 0.22), skip='z')
    b.box(PL('#CFCAC0'), (X0 - 0.1, YP + 0.25, ZA + 0.05), (X1 + 0.1, Y1 + 0.1, ZA + 0.3), collide=True, name='flat')
    for a, g in ((X0 - 0.12, X0 + 0.12), (X1 - 0.12, X1 + 0.12)):
        b.box(PL(COPING), (a - 0.04, YP + 0.25, ZA + 0.6), (g + 0.04, Y1 + 0.12, ZA + 0.68))
    for a, g in ((X0 - 0.12, -17.91), (15.45, X1 + 0.12)):
        b.box(PL(COPING), (a, Y1 - 0.16, ZA + 0.6), (g, Y1 + 0.16, ZA + 0.68))

    # ---------------- kitchens behind: plain walls on a brick band, a tiled block in the middle, tanks
    mass(b, [(-17.91, Y1), (15.45, Y1), (15.45, 26.16), (-17.91, 26.16)], 4.4, CREAM, band=BRICK, open_y=Y1)
    small_gable_roof(b, -15.4, 4.2, 13.0, 22.4, 4.4, 1.0, 0.42, RT(TILE), wallc=CREAM, ridge='x', wins=0)
    kitchen_windows(b, [(15.46, 5.5, 0, 1.4), (15.46, 12.0, 0, 1.4), (15.46, 19.5, 0, 1.4), (-17.92, 6.0, 180, 1.4), (-17.92, 13.0, 180, 1.4), (-17.92, 20.0, 180, 1.4),
                        (-11.0, 26.17, 90, 1.4), (-5.0, 26.17, 90, 1.4), (7.5, 26.17, 90, 1.4), (12.0, 26.17, 90, 1.4)], frame=WOOD)
    for x, y in ((-16.4, 2.2), (-16.4, 3.6), (13.9, 2.2), (13.9, 24.4), (12.5, 24.4)):
        tank(b, x, y, 4.4)
    for x, y in ((18.6, 1.6), (20.6, 1.9)):
        b.cyl('metal_steel', (x, y), 0.22, 0.0, 5.6, 10, cap=False)
        b.cyl('metal_steel', (x, y), 0.36, 5.6, 5.95, 10, r_top=0.05)
    b.box(ME(WOOD), (0.2, 26.16, F), (2.4, 26.2, 2.75), skip='y')
    b.box(PL('#8F887A'), (-0.5, 26.16, G.low(-0.5, 26.2, 5.0, 27.8) - 0.4), (5.0, 27.8, F), collide=True, name='dock')
    crates(b, 4.0, 26.9, 3, 2)

    # ---------------- doors, lettering, lamps under the verandah, the ways in
    c = DOORS['main']
    b.door('front_l', (c - 1.2, Y0), F, 1.19, 2.35, 0, 'metal_door', glass='glass_pane', swing=-1)
    b.door('front_r', (c + 1.2, Y0), F, 1.19, 2.35, 180, 'metal_door', glass='glass_pane', swing=1)
    for k in ('west', 'east'):
        c = DOORS[k]
        b.door(f'{k}_l', (c - 1.1, Y0), F, 1.09, 2.35, 0, 'metal_door', swing=-1)
        b.door(f'{k}_r', (c + 1.1, Y0), F, 1.09, 2.35, 180, 'metal_door', swing=1)
    b.sign('name', (0, Y0 - 0.14, 4.57), -90, 'D-MESS', 3.6, 0.5, bg='#EADFC2', fg='#5A3B28', border='#5A3B28')
    b.sign('name_arch', (0, YA - 0.19, 3.19), -90, 'D-MESS', 1.3, 0.22, bg='none', fg='#F1E7CF')
    b.sign('dnc', (DOORS['east'], YA - 0.19, 3.19), -90, 'DNC   11 PM - 2 AM', 1.7, 0.24, bg='#22242A', fg='#FFD35C', lit=0.8)
    for i, x in enumerate((-24.4, -12.2, 0.0, 12.2, 24.4)):
        b.box('night_tube', (x - 0.6, Y0 - 0.17, 3.1), (x + 0.6, Y0 - 0.14, 3.15))
        b.light(f'ver{i}', (x, Y0 - 1.2, 2.9), color='#FFF0D6', power=9, range=9)
    for k, c in DOORS.items():
        y = YV - 2.2
        b.mark('entrance' if k == 'main' else 'entrance2', k, (c, y, G.at(c, y)), -90, place='d_mess')
    b.person((DOORS['main'] + 2.4, YV - 2.4, G.at(DOORS['main'] + 2.4, YV - 2.4)), 200, role='student', pose='stand', line='Andar chal, bhookh lagi hai.')
    for x in (-10.2, 10.2):                   # stone benches on the verandah
        b.box(ST('#6B675C'), (x - 0.9, Y0 - 0.66, F + 0.40), (x + 0.9, Y0 - 0.24, F + 0.46), collide=True, name='bench')
        for s in (-0.65, 0.65):
            b.box(PL('#B7AFA0'), (x + s - 0.1, Y0 - 0.6, F), (x + s + 0.1, Y0 - 0.28, F + 0.4), skip='zZ')
        for s in (-0.45, 0.45):
            b.seat(f'bench{int(x)}_{int(s > 0)}', (x + s, Y0 - 0.45, F + 0.46), -90)


def groups(rng, k, n, taken):
    """A few friends eating together: (side, chair, line) for seat_row."""
    out = []
    for _ in range(n):
        i = rng.randrange(1, k - 2)
        cells = [(1, i), (-1, i)] + ([(1, i + 1)] if rng.random() < 0.6 else []) + ([(-1, i + 1)] if rng.random() < 0.35 else [])
        if any((s, j + d) in taken for s, j in cells for d in (-1, 0, 1)):
            continue
        taken.update(cells)
        for j, cell in enumerate(cells):
            out.append((cell[0], cell[1], LINES[(i * 7 + k + len(out)) % len(LINES)] if j == 1 else None))
    return out


def dining(b):
    rng = random.Random(23)
    for name, (xa, n) in BLOCKS.items():
        for i, y in enumerate(ROWS):
            k = n * 4
            taken = set()
            npcs = groups(rng, k, 2 if n > 3 and i % 2 == 0 else 1, taken)
            gap = next(((s, j) for s in (1, -1) for j in range(k - 2, 1, -1) if not any((s, j + d) in taken for d in (-1, 0, 1))), None)
            seats = [(1, 0), (-1, k - 1)] if name in 'bc' and i in (1, 3) and (1, 0) not in taken and (-1, k - 1) not in taken else []
            seat_row(b, f'{name}{i}', xa, xa + n * 2.4, y, mix=0.45, gaps=[gap] if gap else [], npcs=npcs, seats=seats)
    # by the brick wall: the entry desk, the board on wheels, spare chairs, a man with a cloth
    desk(b, -3.0, Y0 + 0.95, 0, 'chair_1')
    b.person((-3.62, Y0 + 0.95, F), 0, role='worker', pose='sit', line='ID card dikhao, phir plate.')
    rolling_board(b, 5.2, Y0 + 0.95, 80)
    hung_chairs(b, X1 - 0.75, Y0 + 0.9, 7, 135, 'chair_0')
    hung_chairs(b, X1 - 0.75, Y0 + 1.7, 6, 150, 'chair_1')
    b.person((-12.0, ROWS[2] + 1.38, F), 90, role='worker', pose='stand', task='wipe', line='Steel ka table hai, chamakna chahiye.')
    for k, c in DOORS.items():
        b.panel(f'exit_{k}', (c, Y0 + 0.13, F + 2.62), 90, 0.7, 0.2, 'exit')
    b.panel('nosmoke', (X0 + 0.14, -10.3, F + 2.0), 0, 0.55, 0.75, 'nosmoke')
    b.panel('rules', (X1 - 0.14, -10.3, F + 1.95), 180, 0.75, 1.0, 'rules')
    # notices taped to the yellow pillars, the screen and the name on the yellow beam
    for i, (x, kind, w, h) in enumerate(((PILLARS[5], 'timings', 0.6, 0.8), (PILLARS[3], 'notice', 0.6, 0.62), (PILLARS[6], 'duty', 0.6, 0.78), (PILLARS[8], 'notice', 0.6, 0.62))):
        b.panel(f'{kind}{i}', (x, YP - 0.365, F + 1.65), -90, w, h, kind)
    b.mark('info', 'timings', (PILLARS[5], YP - 0.5, F + 1.5), -90, title='Mess timings',
           text='Breakfast 7:30-9:30 | Lunch 12:00-2:15 | Snacks 5:00-6:00 | Dinner 7:30-9:30 | DNC 11 PM ke baad')
    b.panel('screen', (0.0, YP - 0.27, 3.95), -90, 1.05, 0.5, 'screen')
    b.sign('hall_name', (-12.22, YP - 0.262, 4.25), -90, 'D - M E S S', 3.0, 0.42, bg='none', fg='#5A3B28')


def serve(b):
    yw = Y1 - 0.13
    # ---- the east end: token table for DNC by the pillars, plates, the queue
    plate_table(b, 24.0, YC + 0.05)
    cash_table(b, 25.6, YP - 1.0, -90, 'dnc')
    chair(b, 25.6, YP - 0.37, F, -90, 'chair_1')
    b.person((25.6, YP - 0.37, F), -90, role='worker', pose='sit', when='meal', line='DNC: pehle token, phir counter.')
    b.sign('dnc_rates', (25.6, YP - 1.315, F + 0.5), -90, 'DNC  PAY AND EAT|Schezwan Noodles 70   Maggi 30|Masala Dosa 40   Bun Omelette 30|Chai 10', 0.94, 0.4,
           bg='#22242A', fg='#FFD35C', font='hand')
    b.mark('info', 'dnc', (25.6, YP - 1.6, F + 1.0), -90, title='DNC: D night canteen', text='Raat 11 se 2 baje tak. Schezwan noodles, Maggi, dosa, chai. Pay and eat: pehle token.')
    for i, (qx, qy, l) in enumerate(((24.9, YC - 1.45, 'Aaj kya bana hai?'), (25.9, YC - 1.3, 'Plate pakad, line badh rahi hai.'), (26.9, YC - 1.45, None))):
        b.person((qx, qy, F), 180, role='student', pose='stand', when='meal', queue=i, **({'line': l} if l else {}))
    b.mark('mess', 'queue', (26.0, YC - 1.4, F), 180)
    # ---- the line: cold first, then roti, rice, sabzi and dal, the special, sweet | tea stands apart
    x = 22.7
    line = [('cold', 2.45, 0, 'counter3', 'Dahi lo, salad bhi lo.'), ('roti', 1.7, 3, 'counter2', 'Roti kitni?'), ('rice', 1.5, 4, 'counter_rice', 'Chawal? Thoda aur?'),
            ('sabzi', 2.45, 5, 'counter0', 'Sabzi kitni?'), ('special', 1.5, 8, 'counter_extra', 'Special ek hi baar milega.'), ('sweet', 1.95, 9, 'counter4', 'Meetha ek hi milega!')]
    spots = {}
    for key, L, order, name, say in line:
        if key == 'sabzi':
            x -= 0.35
        cx = x - L / 2
        spots[key] = cx
        if key == 'roti':
            flat_counter(b, cx, YC, L, 'roti', order, info=INFO[key], name=name, what='roti')
        else:
            wells = {'cold': [('curd', 0.66), ('salad', 0.66), ('crisp', 0.66)], 'rice': [('rice', 0.9)], 'sabzi': [('sabzi1', 0.66), ('sabzi2', 0.66), ('dal', 0.66)],
                     'special': [('extra', 0.9)], 'sweet': [('sweet', 0.9), ('pickle', 0.5)]}[key]
            bain(b, cx, YC, wells, L, order, warm=key in ('rice', 'sabzi', 'special'), info=INFO[key], name=name)
        b.person((cx + (0.45 if key == 'roti' else 0.2), YC + 0.72, F), -90, role='server', pose='counter', when='meal', line=say)
        x -= L + 0.3
    xt = x - 0.9 - 0.85
    flat_counter(b, xt, YC, 1.7, 'drink', 11, info=INFO['drink'], name='counter5', what='urns')
    b.person((xt + 0.2, YC + 0.72, F), -90, role='server', pose='counter', when='meal', line='Bournvita ya chai?')
    # ---- DNC: the board over roti and rice, the tawa behind them
    xr = (spots['roti'] + spots['rice']) / 2
    hang_board(b, xr, YC - 0.42, ZA, F + 2.5, 2.3, 0.76, -90)
    b.panel('canteen', (xr, YC - 0.436, F + 2.5), -90, 2.3, 0.758, 'canteen')
    tawa_table(b, spots['roti'] + 0.2, YC + 1.75)
    crates(b, spots['sweet'] - 0.3, YC + 1.9, 4, 2, trolley=True)
    # ---- the bakery case, lit, with its own man
    bakery_case(b, 1.2, YC)
    b.person((1.4, YC + 0.75, F), -90, role='server', pose='counter', line='Pastry 25, puff 20. Cake ka order ek din pehle.')
    # ---- the kitchen wall: hatch, two dark doors, the blue and the red fridge side by side, water
    passthrough(b, HATCH[0], HATCH[1], Y1)
    for x in (13.4, -4.6):
        swing_door(b, x, yw - 0.02, col=WOOD)
        for s in (-0.66, 0.66):
            b.box(PN('#3E2A1D'), (x + s - 0.05, yw - 0.05, F), (x + s + 0.05, yw, F + 2.22))
        b.box(PN('#3E2A1D'), (x - 0.71, yw - 0.05, F + 2.17), (x + 0.71, yw, F + 2.27))
    fridge(b, 10.6, yw - 0.36, -90, '#1557B0', 'cola_b')
    fridge(b, 9.8, yw - 0.36, -90, '#C81E25', 'cola_a')
    water_point(b, -8.6, yw - 0.32, -90)
    # ---- plates go back at the far end; bins; then the hand-wash on the end wall
    return_window(b, RETURN, Y1, 2.0)
    scullery(b, RETURN - 1.3, RETURN + 1.3, Y1 + 0.11)
    b.person((RETURN + 0.2, Y1 + 0.95, F), -90, role='worker', pose='counter', when='meal', line='Plate yahan, glass alag.')
    b.panel('waste', (RETURN, yw - 0.02, F + 2.75), -90, 1.9, 0.516, 'waste')
    drum_bin(b, RETURN - 1.75, yw - 0.42, -90, 'wet')
    drum_bin(b, RETURN + 1.75, yw - 0.42, -90, 'dry')
    pedal_bin(b, RETURN - 2.5, yw - 0.32, '#2A5DA8')
    crates(b, RETURN + 3.0, yw - 0.42, 4, 2)
    basins(b, X0 + 0.129, (YP + Y1) / 2, 0, n=4)
    pedal_bin(b, X0 + 0.45, YP + 0.7, '#1E9A78')
    b.person((X0 + 1.1, (YP + Y1) / 2 + 0.55, F), 180, role='student', pose='stand', task='wash', when='meal', line='Mirror mein baal theek kar le.')


with b.at((0, 0, 0), 180):
    shell(b)
    with b.obj('INT_hall'):
        # ---- floor, walls: brick to door height, cream above, the dark strip of ventilators; white tiles in the aisle
        b.quad(ST(FLOOR), (X0, Y0, F + 0.002), (X1, Y0, F + 0.002), (X1, Y1, F + 0.002), (X0, Y1, F + 0.002), face=(0, 0, 1))
        BR, SK, CR = PL(BRICK_IN), PL('#33332F'), PL(CREAM_IN)
        for ax, at, lo, hi, ops, th in (('x', Y0 + 0.115, X0 + 0.115, X1 - 0.115, FRONT, 0.02), ('y', X0 + 0.115, Y0, YP, END, 0.02), ('y', X1 - 0.115, Y0, YP, END, -0.02)):
            skin(b, ax, at, lo, hi, F, F + 0.1, SK, ops, th * 1.3)
            skin(b, ax, at, lo, hi, F + 0.1, F + 2.75, BR, ops, th)
            skin(b, ax, at, lo, hi, F + 2.75, F + 2.83, PL('#F4EEDC'), ops, th * 1.6)
            skin(b, ax, at, lo, hi, F + 2.83, ZE + 0.1, CR, ops, th * 0.5)
            if ax == 'x':
                skin(b, ax, at, lo + 1.0, hi - 1.0, 4.34, 4.8, PL('#3A332C'), (), th * 0.8)
            for z in (0.62, 1.14, 1.66, 2.18):   # a few mortar courses are enough to read as brick
                skin(b, ax, at, lo, hi, F + z, F + z + 0.018, PL('#B98674'), ops, th * 1.15)
        TW = TI('#E9EDEA')
        for ax, at, lo, hi, ops, th in (('x', Y1 - 0.115, X0 + 0.115, X1 - 0.115, KOPS, -0.014), ('y', X0 + 0.115, YP, Y1, (), 0.014), ('y', X1 - 0.115, YP, Y1, (), -0.014)):
            skin(b, ax, at, lo, hi, F, F + 0.1, SK, ops, th * 1.4)
            skin(b, ax, at, lo, hi, F + 0.1, F + 1.6, TW, ops, th)
            skin(b, ax, at, lo, hi, F + 1.6, ZA, WI, ops, th * 0.5)
        b.quad(PL('#EDEBE4'), (X0, YP + 0.25, ZA - 0.01), (X1, YP + 0.25, ZA - 0.01), (X1, Y1, ZA - 0.01), (X0, Y1, ZA - 0.01), face=(0, 0, -1))
        # ---- the yellow pillars, the yellow beam over them, the slatted brown brackets
        YL = PL(YELLOW)
        for x in PILLARS:
            b.column(YL, x, YP, F, 3.4, 0.7, name='pillar')
            b.box(PL('#3B3A38'), (x - 0.36, YP - 0.36, F), (x + 0.36, YP + 0.36, F + 0.1), skip='zZ')
            b.box(WI, (x - 0.18, YP + 0.25, ZA - 0.42), (x + 0.18, Y1 - 0.11, ZA - 0.01), skip='yYZ')
            ya, yb, za = YP - 0.36, YP - 2.7, F + 2.45
            zb = ceil_z(yb) - 0.2
            bar(b, PN(WOOD), (x, ya, za), (x, yb, zb), 0.16, 0.2)
            for j in range(5):
                y = ya - 0.38 - j * 0.42
                zl = za + (zb - za) * (ya - y) / (ya - yb) + 0.08
                b.box(PN('#6B4630'), (x - 0.06, y - 0.025, zl), (x + 0.06, y + 0.025, ceil_z(y) - 0.02), skip='zZ')
        b.quad(YL, (X0, YP - 0.255, 3.4), (X1, YP - 0.255, 3.4), (X1, YP - 0.255, ZE + 0.05), (X0, YP - 0.255, ZE + 0.05), face=(0, -1, 0))
        b.quad(YL, (X0, YP + 0.255, 3.4), (X1, YP + 0.255, 3.4), (X1, YP + 0.255, ZA), (X0, YP + 0.255, ZA), face=(0, 1, 0))
        b.quad(YL, (X0, YP - 0.255, 3.399), (X1, YP - 0.255, 3.399), (X1, YP + 0.255, 3.399), (X0, YP + 0.255, 3.399), face=(0, 0, -1))
        # ---- brown rafters under the boarded ceiling, a ridge beam
        RB = PN(WOOD)
        for i in range(21):
            x = X0 + 0.2 + (X1 - X0 - 0.4) * i / 20
            for ye in (Y0 + 0.12, YP - 0.26):
                bar(b, RB, (x, ye, ceil_z(ye) - 0.16), (x, YR, ceil_z(YR) - 0.16), 0.14, 0.26)
        b.box(RB, (X0 + 0.12, YR - 0.1, ceil_z(YR) - 0.42), (X1 - 0.12, YR + 0.1, ceil_z(YR) - 0.02), skip='xX')

        dining(b)
        serve(b)

        # ---- lamps and fans: white pendants in two lines, very large fans, tubes and small fans in the aisle
        ylines = (Y0 + (YR - Y0) * 0.5, YP - (YP - YR) * 0.5)
        for i, x in enumerate(PILLARS):
            for y in ylines:
                zt = ceil_z(y) - 0.3
                pendant(b, x, y, zt, zt - (F + 3.3))
            if i % 2 == 0:
                b.light(f'hall{i}', (x + 3.05, YR, F + 3.3), color='#FFF1D8', power=20, range=17, always=True)
        for i, x in enumerate((-24.44, -12.22, 0.0, 12.22, 24.44)):
            for j, y in enumerate((YR - 4.3, YR + 4.3)):
                zt = ceil_z(y) - 0.3
                ceiling_fan(b, f'h{i}_{j}', x, y, zt, zt - (F + 3.75), 1.05, speed=7.0)
        for i, x in enumerate((-22.0, -3.0, 16.0)):
            ceiling_fan(b, f's{i}', x, YP + 1.5, ZA - 0.02, 0.4, 0.66)
        for i, x in enumerate((-26.0, -19.0, -12.0, -5.0, 2.0, 9.0, 16.0, 23.0)):
            tube(b, x, YC - 0.9, ZA - 0.06)
            tube(b, x + 3.5, Y1 - 0.9, ZA - 0.06)
            if i % 2 == 0:
                b.light(f'aisle{i}', (x + 1.5, (YP + Y1) / 2, F + 2.8), color='#EEF3FF', power=16, range=13, always=True)
        for x in (X0 + BAY * 3, X0 + BAY * 6, X0 + BAY * 9, X0 + BAY * 12):
            wall_fan(b, x, Y0 + 0.14, F + 3.25, 90, body='#5E6468')
        b.zone('hall', (X0, Y0, F - 0.2), (X1, YP, ZR), cam=6, label='D-Mess', place='d_mess')
        b.zone('aisle', (X0, YP, F - 0.2), (X1, Y1, ZA), cam=4.5, label='D-Mess', place='d_mess')
        b.mark('sound', 'chatter', (-13.0, YR, F + 1.2), 0, kind='chatter', radius=28.0, when='meal')
        b.mark('sound', 'chatter2', (13.0, YR, F + 1.2), 0, kind='chatter', radius=28.0, when='meal')
        b.mark('sound', 'fan', (0.0, YR, F + 3.6), 0, kind='fan', radius=24.0)
        b.mark('sound', 'plates', (RETURN, Y1, F + 1.0), 0, kind='plates', radius=12.0, when='meal')

split_long_colliders(b)
output(b, 'mess_d')
write_hero('mess_d', fp, 'D-Mess', y=round(fp['base'] + LIFT, 2))
