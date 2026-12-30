"""Ice 'n' Spice ("InS"): the red-roofed hut north-east of AH-1, and the arched gate wall beside it.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/food_ins.py

Writes two models: food_ins (the hut, its red platform and the slab path) and food_ins_wall (the tall
pink-white wall with two arches over the cross road), so the wall can be switched off on its own.
Local frame: front (counter, platform) looks along -Y = south-west; +X = south-east, towards the roundabout.
Refs: photos_food/ice_n_spice_vtour_night, interiors/ice_n_spice_2026, ice_n_spice_counter_2020.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from food_common import *

BASE = 66.45
S = Site(116.56, -158.57, 315, BASE)
HX, BK, FR, CY = 5.0, 3.6, -3.7, -0.3          # half width, back wall, front eave posts, counter line
P0, P1, PX0, PX1 = -9.4, -3.7, -5.6, 4.6        # the open platform


def hut():
    reset()
    b = FB('food_ins')
    common_glow(b, '#FF9A4A', inner='#E0761F', inner_emit=0.42)
    F = round(max(S.span(-HX, FR, HX, BK)[1], S.span(PX0, P0, PX1, P1)[1]) + 0.07, 3)
    print('FLOOR', F)
    EAVE = F + 2.55
    wall_c, edge = '#EFE3CB', '#E9E4DA'

    # ---- floors: kitchen and covered front in cream-grey, open platform in red tiles with a white stone edge
    plinth(b, S, -HX - 0.2, FR, HX + 0.2, BK + 0.15, F, col='#B5674F', edge=edge)
    plinth(b, S, PX0, P0, PX1, P1 + 0.02, F, col='#B4513F', edge=edge, lip=0.3)

    # ---- kitchen: cream outside, orange inside
    T = 0.16
    def two(p, q, z0, z1, inn):
        b.wall(PL(wall_c), p, q, z0, z1, T)
        o = T / 2 + 0.004
        (ax, ay), (bx, by) = p, q
        ix, iy = inn
        b.quad('night_inner', (ax + ix * o, ay + iy * o, z0), (bx + ix * o, by + iy * o, z0), (bx + ix * o, by + iy * o, z1), (ax + ix * o, ay + iy * o, z1), face=(ix, iy, 0))
    two((-HX, BK), (HX, BK), F, EAVE, (0, -1))
    two((-HX, CY), (-HX, BK), F, EAVE, (1, 0))
    two((HX, CY), (HX, BK), F, EAVE, (-1, 0))
    # lintel wall over the counter opening, with the long name board
    b.box(PL(wall_c), (-HX, CY - T / 2, F + 2.12), (HX, CY + T / 2, EAVE + 0.3))
    b.box(PL('#A3161F'), (-HX, CY - 0.1, F), (HX, CY + 0.1, F + 0.96), collide=True, name='counter')
    b.box(ME('#D9D4CB'), (-HX, CY - 0.34, F + 0.96), (HX, CY + 0.3, F + 1.0), collide=True, name='top')
    for x in (-HX + 0.05, -1.75, 1.75, HX - 0.05):
        b.box(PL('#A3161F'), (x - 0.07, CY - 0.1, F + 1.0), (x + 0.07, CY + 0.1, F + 2.12), collide=True, name='pier')
    b.board('counter', (0, CY - T / 2 - 0.006, F + 2.36), -90, 'text', 7.6, 0.46, text="ICE 'N' SPICE   SIPS & SNACKS", bg='#C4202B', fg='#FFFFFF', edge='#FFFFFF', lit=True)

    # ---- the roof: red pyramid, brown corrugated skirt in front, white scallops
    top = b.roof(RT('#C65F50'), -HX, FR + 0.4, HX, BK, EAVE + 0.1, 25, 0.45, 'hip', 'x', soffit=PL('#7A4438'), thick=0.08)
    b.cyl(PL('#A94438'), (0, (FR + 0.4 + BK) / 2), 0.12, top - 0.06, top + 0.16, 8, r_top=0.05)
    corr_sheet(b, '#9A6A58', -HX - 0.5, HX + 0.5, (FR - 0.35, F + 2.3), (FR + 0.55, F + 2.72), pitch=0.2, amp=0.03, under='#6E4A3E')
    scallops(b, WHITE, (-HX - 0.5, FR - 0.36), (HX + 0.5, FR - 0.36), F + 2.31, w=0.2, drop=0.17)
    for x in (-HX, -1.7, 1.7, HX):
        b.box(ME('#8E1F22'), (x - 0.045, FR + 0.02, F), (x + 0.045, FR + 0.11, EAVE), collide=True, name='post')
    b.box(ME('#8E1F22'), (-HX, FR + 0.03, F + 2.42), (HX, FR + 0.1, F + 2.5))
    bunting(b, (-HX, FR + 0.05, F + 2.4), (0, FR + 0.05, F + 2.4), 0.12)
    bunting(b, (0, FR + 0.05, F + 2.4), (HX, FR + 0.05, F + 2.4), 0.12)

    # ---- the lightbox standing on the front of the roof
    LY = FR - 0.12
    b.box(ME('#3A3B40'), (-2.6, LY, F + 2.78), (2.6, LY + 0.16, F + 3.66))
    b.sign('box', (1.45, LY - 0.008, F + 3.22), -90, 'ICE N|SPICE', 2.2, 0.82, bg='#FBFAF5', fg='#151515', weight=800, lit=0.9)
    b.board('boxred', (-1.15, LY - 0.006, F + 3.22), -90, 'hoard', 2.8, 0.82, text='COLD DRINKS', lit=True)
    for x in (-2.3, 2.3):
        b.tube(ME('#55585C'), (x, LY + 0.1, F + 3.4), (x, LY + 1.2, F + 3.05), 0.018, 5)

    # ---- behind the counter
    glass_case(b, -3.4, CY + 0.05, F + 1.0, 0, w=1.5, d=0.6, h=0.72, goods='pastry')
    shawarma(b, 4.1, CY + 0.12, F + 1.0, 0)
    b.box(PN('#F4F1EA'), (3.2, CY - 0.2, F + 1.0), (3.6, CY + 0.12, F + 1.05))
    for k in range(4):
        b.cyl(PN('#E4C48B'), (3.3 + 0.07 * k, CY - 0.05), 0.03, F + 1.05, F + 1.24, 7)
    b.cyl(PN(RED), (2.75, CY - 0.15), 0.04, F + 1, F + 1.2, 8, r_top=0.02)
    b.cyl(PN(YELLOW), (2.63, CY - 0.15), 0.04, F + 1, F + 1.2, 8, r_top=0.02)
    plate_stack(b, 2.3, CY + 0.1, F + 1.0, 7)
    b.box(ME('#C9CDD0'), (-1.3, CY + 0.02, F + 1.0), (-0.95, CY + 0.28, F + 1.12))       # mixer base, two jars
    b.cyl('glass_pane', (-1.13, CY + 0.15), 0.07, F + 1.12, F + 1.36, 10, r_top=0.095)
    b.cyl(PN('#7B5546'), (-1.13, CY + 0.15), 0.062, F + 1.125, F + 1.27, 10, r_top=0.08)
    b.box(ME('#8F9498'), (-4.8, 2.85, F + 0.84), (3.6, 3.45, F + 0.88), collide=True, name='bench')
    for x in (-4.6, -2, 0.8, 3.4):
        b.box(ME('#6B6F73'), (x - 0.03, 2.9, F), (x + 0.03, 3.4, F + 0.84), skip='zZ')
    stove(b, -2.6, 3.1, F + 0.88, 0)
    stove(b, 1.6, 3.1, F + 0.88, 0, tawa=0.27)
    shelf(b, -4.7, -0.6, 3.5, F + 1.5, seed=1); shelf(b, -4.7, -0.6, 3.5, F + 1.92, seed=4); shelf(b, 0.6, 4.6, 3.5, F + 1.5, seed=6)
    jars(b, 2.6, 3.15, F + 0.88, 5)
    gas_cylinder(b, -4.6, 2.4, F); gas_cylinder(b, 4.6, 1.6, F, '#2C5F9E')
    b.board('menuL', (0, 3.505, F + 1.86), -90, 'menu', 1.1, 0.95, lit=True, bg='#7D1218', head='SHAWARMA', cols='Chicken=90,Paneer=90,Extra cheese=20,Double=140')
    # menu boards on the front piers, facing the queue

    # ---- in the covered front: two drinks fridges, the red ICE N SPICE panel, menu standees
    fridge(b, -HX + 0.55, FR + 1.15, F, 90, w=0.72)
    fridge(b, -HX + 0.55, FR + 1.95, F, 90, w=0.72, col=BLUE)
    b.box(PN('#B0181F'), (HX - 0.08, FR + 0.15, F + 0.1), (HX - 0.02, CY - 0.1, F + 2.3), collide=True, name='panel')
    b.board('panelin', (HX - 0.085, (FR + CY) / 2, F + 1.2), 180, 'poster', 3.1, 2.15, text='ICE N SPICE', dish='shake', bg='#C4202B')
    b.board('panelout', (HX - 0.015, (FR + CY) / 2, F + 1.2), 0, 'hoard', 3.1, 2.15, text='ICE N|SPICE', sub='SIPS & SNACKS')
    b.board('menubig', (0.0, CY - 0.115, F + 0.5), -90, 'menu', 3.3, 0.8, bg='#8F1620',
            cols='Maggi=40,Cheese Maggi=60,Veg momos=70;Cold coffee=60,Oreo shake=80,Lime juice=40;Sandwich=60,Cheese burger=70,Masala fries=80')
    b.board('puffs', (-3.4, CY - 0.115, F + 0.5), -90, 'text', 1.6, 0.42, text='Puff   Eclair   Pastry', bg='#5A2B86', fg='#FFFFFF', font='hand')
    b.board('shaw', (3.75, CY - 0.115, F + 0.5), -90, 'text', 1.6, 0.42, text='SHAWARMA', bg='#FFD23A', fg='#8E1218')
    b.board('sideL', (-HX - T / 2 - 0.008, 1.65, F + 1.35), 180, 'hoard', 3.2, 1.7, text='COLD DRINKS', sub="ICE 'N' SPICE")
    tube_light(b, -2.4, 1.4, F + 2.5, 1.2); tube_light(b, 2.4, 1.4, F + 2.5, 1.2)
    tube_light(b, -2.4, -2.0, F + 2.46, 1.2); tube_light(b, 2.4, -2.0, F + 2.46, 1.2)
    led(b, [(-HX - 0.5, FR - 0.37, F + 2.34), (HX + 0.5, FR - 0.37, F + 2.34)], 0.014)

    # ---- tables. Under the roof: two; on the platform: four red rounds with cube stools
    k = 0
    for i, (tx, ty) in enumerate(((-2.4, -2.45), (2.6, -2.45), (-3.6, -5.6), (-0.6, -5.4), (2.5, -5.7), (-2.2, -7.9), (1.2, -8.0))):
        round_table(b, tx, ty, F)
        for a in ((45, 165, 285) if i % 2 else (15, 135, 255)):
            sx, sy = tx + 0.82 * math.cos(math.radians(a)), ty + 0.82 * math.sin(math.radians(a))
            k += 1
            cube_stool(b, sx, sy, F, rot=a, seat=f's{k}', look=a + 180)
    umbrella(b, -3.6, -5.6, F, cols=(RED, WHITE)); umbrella(b, 2.5, -5.7, F, cols=(RED, WHITE))
    wheelie_bin(b, -5.0, -4.35, F, 0, BIN_GREEN); wheelie_bin(b, -5.0, -5.0, F, 0, BIN_BLUE)
    b.box(PN('#D9A51F'), (3.7, -4.5, F), (4.2, -4.0, F + 0.42)); b.collider_box((3.95, -4.25, F + 0.21), (0.25, 0.25, 0.21), name='crate')

    # ---- ways up: to the platform front, from the right corner, and the curved slab path on the lawn
    steps_to(b, S, -0.6, P0, 3.0, 90, F, col='#D8D2C6')
    steps_to(b, S, PX1, -7.4, 2.0, 180, F, col='#D8D2C6')
    pts = [(5.6, -7.4), (7.0, -7.35), (8.4, -7.0), (9.7, -6.35), (10.8, -5.45), (11.7, -4.35), (12.4, -3.1)]
    for i in range(len(pts) - 1):
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        ang = math.atan2(by - ay, bx - ax)
        cx, cy = (ax + bx) / 2, (ay + by) / 2
        ux, uy, w, l = math.cos(ang), math.sin(ang), 0.75, math.hypot(bx - ax, by - ay) / 2 - 0.05
        for side in (-1, 1):                            # two irregular slabs side by side
            c = []
            for (s, t) in ((-l, 0.04), (l - 0.02 * i, 0.04), (l, w), (-l + 0.05, w + 0.03 * (i % 3))):
                x, y = cx + ux * s - uy * t * side, cy + uy * s + ux * t * side
                c.append((x, y, S.at(x, y) + 0.045))
            if side < 0: c.reverse()
            b.poly(ST(('#B9B2A6', '#A8A196', '#C3BCB0')[(i + (side > 0)) % 3]), c, face=(0, 0, 1))
            for a, d in zip(c, c[1:] + c[:1]):
                b.quad(ST('#8F887D'), (a[0], a[1], a[2] - 0.2), (d[0], d[1], d[2] - 0.2), d, a)

    shutter(b, 'ins', [(-HX + 0.12, CY - 0.05, -1.82, CY - 0.05, F + 1.01, F + 2.12), (-1.68, CY - 0.05, 1.68, CY - 0.05, F + 1.01, F + 2.12), (1.82, CY - 0.05, HX - 0.12, CY - 0.05, F + 1.01, F + 2.12)], col='#8E979C')

    # ---- markers
    b.order('ice_n_spice', (0.4, CY - 0.95, F + 0.9), (0.5, CY - 0.16, F + 1.01), -90)
    b.npc('counter', (0.4, 0.55, F), look=-90, role='shopkeeper', pose='counter', joint='ice_n_spice', line='Aao aao, shawarma ya Maggi?')
    b.npc('shawarma', (3.4, 0.6, F), look=-60, role='cook', pose='counter', joint='ice_n_spice', line='Shawarma counter pe line lagi hai, matlab shaam ho gayi.')
    b.npc('cook', (-2.4, 2.35, F), look=90, role='cook', pose='counter', joint='ice_n_spice', line='Cheese Maggi, ek minute!')
    b.npc('wait1', (3.3, -1.45, F), look=90, role='student', pose='stand', joint='ice_n_spice', line='Shawarma counter pe line lagi hai, matlab shaam ho gayi.')
    b.npc('wait2', (1.4, -1.5, F), look=100, role='student', pose='stand', joint='ice_n_spice', line='Fries thande ho rahe hain, jaldi aa.')
    for n, (tx, ty, a, line) in enumerate(((-3.6, -5.6, 15, 'InS ka cheese Maggi aur Oreo shake, assignment baad mein.'), (-3.6, -5.6, 135, 'Ek plate momos share karenge bola tha na?'),
                                           (-0.6, -5.4, 45, 'Kal quiz hai. Pehle shawarma.'), (1.2, -8.0, 15, 'Bill split kaun karega?'))):
        b.npc(f'eat{n + 1}', (tx + 0.82 * math.cos(math.radians(a)), ty + 0.82 * math.sin(math.radians(a)), F + 0.44), look=a + 180, role='student', pose='sit', joint='ice_n_spice', line=line)
    b.marker('entrance', 'ins', (-0.6, P0 - 1.6, S.at(-0.6, P0 - 1.6)), facing(90), place='ice_n_spice')
    b.zone('front', (-HX, FR, F - 0.1), (HX, CY, F + 2.8), cam=4, indoor=0.6, label="Ice 'n' Spice", place='ice_n_spice')
    b.light('front', (0, -2.2, F + 2.25), '#FFC07A', 18, 12)
    b.light('kitchen', (0, 1.4, F + 2.3), '#FFDDAA', 11, 8)
    b.light('platform', (-0.6, -6.6, F + 2.9), '#FFB98A', 12, 11)
    b.marker('sound', 'kitchen', (-2.4, 2.6, F + 1.1), kind='kitchen', radius=10.0)
    b.marker('sound', 'fridge', (-HX + 0.5, FR + 1.5, F + 0.8), kind='fridge', radius=4.0)
    b.marker('sound', 'chatter', (-0.6, -6.4, F + 1.1), kind='chatter', radius=16.0)
    b.marker('sound', 'music', (HX - 0.4, -1.2, F + 2.2), kind='radio', radius=9.0)
    b.marker('prop', 'bottle1', (-0.75, -5.3, F + 0.78), kind='bottle'); b.marker('prop', 'plate1', (2.4, -5.75, F + 0.76), kind='plate')
    b.marker('prop', 'plate2', (1.25, -7.95, F + 0.76), kind='plate'); b.marker('prop', 'ball', (6.6, -9.6, S.at(6.6, -9.6) + 0.15), kind='football')
    for i, (x, y) in enumerate(((6.6, -1.6), (7.3, 1.4), (6.3, 4.6), (1.5, 5.6), (-3.2, 5.8))):
        b.marker('plant', f'bamboo_{i + 1}', (x, y, S.at(x, y)), 40 * i, kind='bamboo')
    b.marker('info', 'menu', (-1.75, CY - 0.4, F + 1.3), facing(-90), title="Ice 'n' Spice: Sips & Snacks", kind='menu', radius=1.1,
             text='\n'.join(('Chicken shawarma 90', 'Paneer shawarma 90', 'Cheese Maggi 60', 'Veg momos 70', 'Masala cheese fries 80', 'Veg cheese burger 70', 'Grilled sandwich 60', 'Oreo shake 80', 'Cold coffee 60', 'Fresh lime juice 40', 'Puff 35, eclair 40')))
    S.write('food_ins', y=BASE, replaces=['w360813952'], interiorDistance=45, priority=42)
    output(b, 'food_ins')


def arches():
    """Tall pink-white wall: a small arch for people, a wide one over the cross road, a side wall behind it."""
    reset()
    b = FB('food_ins_wall')
    C, D, TOP = '#E3C6BC', '#CDAA9F', 4.9
    X, T = 0.0, 0.5
    # openings along Y (the wall runs across the road, which goes along X at y = -22.4, 4.2 m wide)
    Y0, Y1 = -26.2, -17.0
    ops = [(-24.95, -19.85, 2.2), (-19.0, -17.75, 1.75)]           # (y0, y1, spring height)
    G = lambda x, y: S.at(x, y)
    base = min(G(X, Y0), G(X, Y1), G(X, -22)) - 0.5
    topz = max(G(X, Y0), G(X, Y1)) + TOP
    def face(sx):
        x = X + sx * T / 2
        q = lambda y0, y1, z0, z1: b.quad(PL(C), (x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1), face=(sx, 0, 0))
        cur = Y0
        for (a, c, sp) in ops:
            q(cur, a, base, topz)
            r, m, z = (c - a) / 2, (a + c) / 2, G(X, (a + c) / 2) + sp
            rise = r if r < 1 else r * 0.62
            n = 14
            arc = [(m + r * math.cos(math.pi * i / n), z + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]
            for (p, w) in zip(arc, arc[1:]):
                b.quad(PL(C), (x, p[0], p[1]), (x, w[0], w[1]), (x, w[0], topz), (x, p[0], topz), face=(sx, 0, 0))
                if sx > 0:
                    b.quad(PL(D), (X - T / 2, p[0], p[1]), (X - T / 2, w[0], w[1]), (X + T / 2, w[0], w[1]), (X + T / 2, p[0], p[1]), face=(0, m - p[0], z - p[1] - 0.01))
            if sx > 0:
                for yy, d in ((a, 1), (c, -1)):
                    b.quad(PL(D), (X - T / 2, yy, base), (X + T / 2, yy, base), (X + T / 2, yy, z), (X - T / 2, yy, z), face=(0, d, 0))
                b.collider_box((X, m, (z + rise + topz) / 2), (T / 2, r, (topz - z - rise) / 2), name='lintel')
            cur = c
        q(cur, Y1, base, topz)
    face(1); face(-1)
    for (y0, y1) in ((Y0, ops[0][0]), (ops[0][1], ops[1][0]), (ops[1][1], Y1)):
        b.collider_box((X, (y0 + y1) / 2, (base + topz) / 2), (T / 2, (y1 - y0) / 2, (topz - base) / 2), name='pier')
    b.quad(PL(C), (X - T / 2, Y0, base), (X + T / 2, Y0, base), (X + T / 2, Y0, topz), (X - T / 2, Y0, topz), face=(0, -1, 0))
    b.quad(PL(C), (X - T / 2, Y1, base), (X + T / 2, Y1, base), (X + T / 2, Y1, topz), (X - T / 2, Y1, topz), face=(0, 1, 0))
    # stepped gable cap in the middle, coping along the top
    b.box(PL(C), (X - T / 2, -23.6, topz), (X + T / 2, -21.2, topz + 0.55))
    b.box(PL('#F0DDD4'), (X - T / 2 - 0.07, -23.7, topz + 0.55), (X + T / 2 + 0.07, -21.1, topz + 0.66))
    b.box(PL('#F0DDD4'), (X - T / 2 - 0.07, Y0 - 0.07, topz - 0.001), (X + T / 2 + 0.07, -23.6, topz + 0.11))
    b.box(PL('#F0DDD4'), (X - T / 2 - 0.07, -21.2, topz - 0.001), (X + T / 2 + 0.07, Y1 + 0.07, topz + 0.11))
    # the side wall runs back towards the gateway of the covered walk (PORTAL in src/plugins/walkways/network.ts: its front is
    # at x = -3.6) and ends 1.4 m before it: its small arch opens right here, and the walk itself passes inside at x = -8.6
    for (x0, x1, h) in ((-2.2, -T / 2, 3.6),):
        g0 = min(G(x0, Y1), G(x1, Y1))
        z1 = G((x0 + x1) / 2, Y1) + h
        b.box(PL(C), (x0, Y1 - 0.32, g0 - 0.5), (x1, Y1, z1), collide=True, name='side', skip='z')
        b.box(PL('#F0DDD4'), (x0 - 0.05, Y1 - 0.38, z1), (x1, Y1 + 0.06, z1 + 0.09))
    S.write('food_ins_wall', y=BASE, priority=60)
    output(b, 'food_ins_wall')


hut()
arches()
