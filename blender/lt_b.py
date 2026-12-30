"""LT-2 (and, as an exterior copy, LT-4): the hall with steep, straight tiers.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/lt_b.py

Same 36 x 19 m hexagon and the same outside vocabulary as lt_a (shared code lives there), but a different
room, after the one video frame that shows an LT with straight rows: every row is a single long bench with a
grey-white front and red numbers that snake (9 to 13 in row 1, 36 to 31 in row 2, 54 to 61 in row 3, 90 to 81 in
row 4), a grey panelled back wall and brown wood on both sides.
Local frame: +X along the long axis, -Y = front (courtyard side).
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lt_a import *


V_B = [(-9.0, -9.0), (9.0, -9.0), (18.06, 0.0), (9.0, 10.0), (-9.0, 10.0), (-18.06, 0.0)]
EAVE = 7.35
RISE = 0.33
Z0 = FLOOR + 0.15
Y0B = -3.0
SEATS = [21, 24, 24, 31, 33, 37, 35, 32, 29, 27, 24, 21]
SPACING = 0.70
N = len(SEATS)
I = inset(V_B, WALL_T)
# the brown wood side walls: they cut the pointed tips off the room, so it opens like a fan
SIDE = [(8.9, I[0][1]), (9.6, -3.0), (14.92, 3.0)]


def X(y):
    """Half width of the room at y."""
    if y <= SIDE[1][1]:
        a, c = SIDE[0], SIDE[1]
    elif y <= SIDE[2][1]:
        a, c = SIDE[1], SIDE[2]
    else:
        a, c = SIDE[2], I[3]
    return a[0] + (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1])


def tz(i):
    return Z0 + RISE * i


def half(i):
    return SEATS[i] * SPACING / 2 + 0.10


def row(i, h=None):
    h = half(i) if h is None else h
    return lambda s: [(-h, Y0B + s), (h, Y0B + s)]


def build_b():
    b = Builder('lt_b')
    materials(b)
    arch = lambda s: dict(s=s, w=1.15, z0=5.15, z1=6.45, arch=True)
    shell(b, V_B, EAVE, {1: [arch(4.3), arch(8.6)], 2: [arch(5.2), arch(8.9)], 4: [arch(3.35), arch(7.05)], 5: [arch(3.0), arch(7.3)]})
    doors(b, V_B[0][1])
    b.mat('laminate_beige', '#D9D0BA', rough=0.8)       # grey-white fronts
    b.mat('laminate_top', '#F3DDAE', rough=0.8)
    b.mat('plaster_panel', '#BDB8A9')           # grey panelled back wall
    b.mat('wood_slat', '#7A4A30', rough=0.6)
    interior_materials(b)

    with b.obj('INT_hall'):
        H = [(-SIDE[0][0], SIDE[0][1]), (SIDE[0][0], SIDE[0][1]), SIDE[1], SIDE[2], I[3], I[4], (-SIDE[2][0], SIDE[2][1]), (-SIDE[1][0], SIDE[1][1])]
        b.poly('stone_kota', [(-SIDE[1][0], -8.7, FLOOR), (SIDE[1][0], -8.7, FLOOR), (SIDE[1][0], -2.9, FLOOR), (-SIDE[1][0], -2.9, FLOOR)], face=(0, 0, 1))
        b.collider_box((0, -5.8, FLOOR - 0.25), (9.9, 3.2, 0.25), name='floor')
        # ---- dais
        by, dz = -8.1, FLOOR + 0.26
        D = [(-5.7, by), (-5.7, -6.2), (-4.9, -5.4), (4.9, -5.4), (5.7, -6.2), (5.7, by)]
        b.poly('stone_kota', [(*p, dz) for p in D], face=(0, 0, 1))
        for p, q in zip(D, D[1:]):
            d = norm(q[0] - p[0], q[1] - p[1])
            b.quad('stone_kota', (*p, FLOOR), (*q, FLOOR), (*q, dz), (*p, dz), face=(-d[1], d[0], 0))
            o = lambda v: (v[0] - d[1] * .006, v[1] + d[0] * .006)
            b.quad('stone_step', (*o(p), dz - 0.03), (*o(q), dz - 0.03), (*o(q), dz + .004), (*o(p), dz + .004), face=(-d[1], d[0], 0))
        b.collider_box((0, (by - 5.4) / 2, dz / 2), (4.9, (-5.4 - by) / 2, dz / 2), name='dais')
        b.collider_box((0, (by - 6.2) / 2, dz / 2), (5.7, (-6.2 - by) / 2, dz / 2), name='dais')
        for sx in (-1, 1):
            b.collider_box((sx * 4.9, -6.2, dz / 2), (0.566, 0.566, dz / 2), rot_z=45, name='dais')
        # ---- board wall
        W = [(-6.15, I[0][1]), (-5.7, by), (5.7, by), (6.15, I[0][1])]
        for p, q in zip(W, W[1:]):
            d = norm(q[0] - p[0], q[1] - p[1]); L = math.hypot(q[0] - p[0], q[1] - p[1])
            b.quad('plaster_cream', (*p, FLOOR), (*q, FLOOR), (*q, 5.6), (*p, 5.6), uv=[(0, 0), (L, 0), (L, 5), (0, 5)], face=(-d[1], d[0], 0))
        b.box('wood_slat', (-5.7, by, dz), (5.7, by + 0.025, dz + 0.16), skip='xXyz')
        b.collider_box((0, (I[0][1] + by) / 2, 3.0), (5.75, (by - I[0][1]) / 2, 2.6), name='boardwall')
        for sx in (-1, 1):
            b.collider_box((sx * 5.80, -8.52, 3.0), (0.34, 0.2, 2.6), rot_z=-sx * 53, name='boardwall')
            # vertical wood fins frame the boards
            for k in range(7):
                x = sx * (5.12 + k * 0.09)
                b.box('wood_slat', (x - 0.025, by, dz), (x + 0.025, by + 0.09, 4.9), skip='yz')

        # ---- tiers: straight, right across the room
        ribbon(b, 'laminate_top', row(0, 9.0), -0.75, 0.0, FLOOR, Z0, faces='ft')
        b.collider_box((0, Y0B - 0.3, Z0 / 2), (9.0, 0.45, Z0 / 2), name='tier')
        for i in range(N):
            y0, y1 = Y0B + i * PITCH, Y0B + (i + 1) * PITCH
            if i == N - 1:
                y1 = I[3][1]
            z, zb = tz(i), (FLOOR if i == 0 else tz(i - 1))
            x0 = X(y0)
            b.quad('laminate_beige', (-x0, y0, zb), (x0, y0, zb), (x0, y0, z), (-x0, y0, z), face=(0, -1, 0))
            pts = [(-x0, y0, z), (x0, y0, z)]
            if y0 < 3.0 < y1:
                pts.append((X(3.0), 3.0, z))
            pts += [(X(y1), y1, z), (-X(y1), y1, z)]
            if y0 < 3.0 < y1:
                pts.append((-X(3.0), 3.0, z))
            b.poly('concrete_tier', pts, face=(0, 0, 1))
            back = y1 if i == N - 1 else y1 + 0.25
            b.collider_box((0, (y0 + back) / 2, z / 2), (X((y0 + y1) / 2) + 0.05, (back - y0) / 2, z / 2), name='tier')
            # half steps up both side aisles
            if i < N - 1:
                for sx in (-1, 1):
                    ym = y0 + PITCH / 2
                    xa, xm, xb = half(i) + 0.06, X(ym), X(y1)
                    zt = z + RISE / 2
                    b.quad('laminate_top', (sx * xa, ym, zt), (sx * xm, ym, zt), (sx * xb, y1, zt), (sx * xa, y1, zt), face=(0, 0, 1))
                    b.quad('laminate_beige', (sx * xa, ym, z), (sx * xm, ym, z), (sx * xm, ym, zt), (sx * xa, ym, zt), face=(0, -1, 0))
                    b.quad('laminate_beige', (sx * xa, ym, z), (sx * xa, y1, z), (sx * xa, y1, zt), (sx * xa, ym, zt), face=(-sx, 0, 0))
                    b.quad('edge_red', (sx * xa, ym - .003, zt - .025), (sx * xm, ym - .003, zt - .025), (sx * xm, ym - .003, zt + .003), (sx * xa, ym - .003, zt + .003), face=(0, -1, 0))
                    xh = max(half(i), half(i + 1))
                    b.quad('edge_red', (sx * xh, y1 - .003, z + RISE - .025), (sx * xb, y1 - .003, z + RISE - .025), (sx * xb, y1 - .003, z + RISE + .003), (sx * xh, y1 - .003, z + RISE + .003), face=(0, -1, 0))
                    # feet follow one smooth slope through the step edges
                    xe = xm + 0.25
                    b.collider_ramp((sx * (xa + xe) / 2, y0, z), (sx * (xa + xe) / 2, y1, z + RISE), xe - xa, 0.2, name='aisle')
        # ---- rows
        n, k = 1, 0
        for i in range(N):
            f, s = row(i), i * PITCH
            z, below = tz(i), (Z0 if i == 0 else tz(i - 1))
            seats = [0.10 + SPACING * (j + 0.5) for j in range(SEATS[i])]
            flip = i % 2 == 1
            desk(b, f, s, z, below, seats, n + SEATS[i] - 1 if flip else n, SPACING, -1 if flip else 1, seam=2.1)
            bench(b, f, s, z)
            for u in seats:
                k += 1
                if (k * 6151) % 29 < 4:
                    p, d, nn = at_len(f(s), u)
                    notebook(b, p, d, nn, z + 0.74, k)
            n += SEATS[i]
        print('[lt_b] seats:', n - 1)
        zt = tz(N - 1)
        # ---- grey panelled back wall
        yb = I[3][1]
        b.box('plaster_panel', (-I[3][0], yb - 0.04, zt), (I[3][0], yb, 6.62), skip='xXYz')
        for j in range(1, 12):
            x = -I[3][0] + 2 * I[3][0] * j / 12
            b.quad('metal_vent', (x - .006, yb - .042, zt), (x + .006, yb - .042, zt), (x + .006, yb - .042, 6.62), (x - .006, yb - .042, 6.62), face=(0, -1, 0))
        # ---- brown slatted side walls, then maroon drapes under the arched windows
        for sx in (-1, 1):
            S = [(sx * x, y) for x, y in SIDE]
            for p, q in zip(S, S[1:]):
                d = norm(q[0] - p[0], q[1] - p[1]); L = math.hypot(q[0] - p[0], q[1] - p[1])
                nn = (-d[1] * sx, d[0] * sx)
                b.quad('wood_dark', (*p, FLOOR), (*q, FLOOR), (*q, 6.7), (*p, 6.7), uv=[(0, 0), (L, 0), (L, 6), (0, 6)], face=(*nn, 0))
                m = int(L / 0.24)
                for j in range(m):
                    t = (j + 0.5) * L / m
                    c = (p[0] + d[0] * t + nn[0] * 0.02, p[1] + d[1] * t + nn[1] * 0.02, (FLOOR + 6.7) / 2)
                    b.obox('wood_slat', c, (0.13, 0.05, 6.7 - FLOOR), rot_z=math.degrees(math.atan2(d[1], d[0])), skip='zZ')
                mid = ((p[0] + q[0]) / 2 - nn[0] * 0.15, (p[1] + q[1]) / 2 - nn[1] * 0.15, 3.6)
                b.collider_box(mid, (L / 2 + 0.05, 0.15, 3.4), rot_z=math.degrees(math.atan2(d[1], d[0])), name='side')
            # drapes at the joint and near the back corner
            a, c = SIDE[2], I[3]
            d = norm(c[0] - a[0], c[1] - a[1]); nn = (-d[1], d[0])
            for t0, w in ((0.05, 0.75), (3.2, 0.7), (7.0, 0.7)):
                m = int(w / 0.09)
                for j in range(m):
                    e = [(a[0] + d[0] * (t0 + w * jj / m) + nn[0] * (0.05 + 0.05 * (jj % 2)), a[1] + d[1] * (t0 + w * jj / m) + nn[1] * (0.05 + 0.05 * (jj % 2))) for jj in (j, j + 1)]
                    zl = max(tz(min(N - 1, int((e[0][1] - Y0B) / PITCH))) + 0.05, 2.4)
                    b.quad('fabric_curtain', (sx * e[0][0], e[0][1], zl), (sx * e[1][0], e[1][1], zl), (sx * e[1][0], e[1][1], 6.6), (sx * e[0][0], e[0][1], 6.6), face=(sx * nn[0], nn[1], 0))

        # ---- ceiling
        zceil = 7.0
        ceiling(b, H, zceil, rim=0.95, within=lambda x, y: -3.6 < y < 8.4 and abs(x) < X(y) - 1.7)
        yf, ye = -8.7, -4.3
        xe = X(ye)
        slope = lambda y: 4.85 + (y - yf) / (ye - yf) * 0.95
        b.quad('plaster_soffit', (-8.9, yf, slope(yf)), (8.9, yf, slope(yf)), (xe, ye, slope(ye)), (-xe, ye, slope(ye)), face=(0, 0, -1))
        b.quad('plaster_soffit', (-xe, ye, slope(ye)), (xe, ye, slope(ye)), (xe, ye, zceil), (-xe, ye, zceil), face=(0, 1, 0))
        b.quad('metal_dark', (-xe, ye + .004, slope(ye)), (xe, ye + .004, slope(ye)), (xe, ye + .004, slope(ye) + 0.09), (-xe, ye + .004, slope(ye) + 0.09), face=(0, 1, 0))
        for x in (-7.2, -4.3, -1.45, 1.45, 4.3, 7.2):
            z = slope(-5.9) - 0.012
            b.poly('emit_panel', [(x + 0.1 * math.cos(math.pi * j / 5), -5.9 + 0.1 * math.sin(math.pi * j / 5), z) for j in range(10)], face=(0, 0, -1))
        for x in (-7.5, 7.5):
            for r, m in ((0.32, 'metal_vent'), (0.25, 'metal_dark'), (0.18, 'metal_vent'), (0.1, 'metal_dark')):
                zz = [slope(y) - 0.01 - (0.32 - r) * 0.05 for y in (-4.9 - r, -4.9 + r)]
                b.quad(m, (x - r, -4.9 - r, zz[0]), (x + r, -4.9 - r, zz[0]), (x + r, -4.9 + r, zz[1]), (x - r, -4.9 + r, zz[1]), face=(0, 0, -1))

        # ---- two boards side by side, and the screen half pulled down on the right
        z0, z1 = dz + 0.92, dz + 2.42
        yb = by + 0.034
        chalkboard(b, 1.62, 4.92, z0, z1, by)
        chalkboard(b, -1.72, 1.52, z0, z1, by)
        b.box('metal_frame', (-4.98, by, dz + 3.3), (-1.98, by + 0.14, dz + 3.45))
        b.quad('screen_white', (-4.86, by + .08, dz + 1.45), (-2.1, by + .08, dz + 1.45), (-2.1, by + .08, dz + 3.32), (-4.86, by + .08, dz + 3.32), face=(0, 1, 0))
        b.box('metal_dark', (-4.86, by + .065, dz + 1.42), (-2.1, by + .095, dz + 1.46))
        b.sign('nosignal', (-3.48, by + .086, dz + 2.42), 90, 'NO SIGNAL|HDMI 1', 2.62, 1.6, bg='#1546B8', fg='#FFFFFF', lit=0.8, size=0.36)
        code = ['#include <stdio.h>                     ', 'int main() {                                ', '    int i, neend = 1;                     ',
                '    for (i = 8; i < 9; i++)               ', '        printf("%d am class\\n", i);', '    while (neend) snooze();         ',
                '    return 0;                              ', '}                                               ']
        b.sign('code', (3.42, yb, z0 + 0.76), 90, '|'.join(code), 2.8, 1.42, bg='none', fg='#E9F1E8', font='hand', weight=400, size=1.05)
        # the doodle on the second board: a sleeping cat, a finished game, and what everybody thinks at 8:07
        cat = [circle(0.30, 0.18, 0.30, 16, 0, 360, 0.18), circle(-0.06, 0.26, 0.13, 12), [(-0.17, 0.33), (-0.18, 0.47), (-0.09, 0.39)], [(-0.02, 0.39), (0.05, 0.47), (0.06, 0.32)],
               [(-0.13, 0.27), (-0.10, 0.25), (-0.07, 0.27)], [(-0.03, 0.27), (0.0, 0.25), (0.03, 0.27)], [(-0.06, 0.22), (-0.04, 0.20), (-0.08, 0.20), (-0.06, 0.22)],
               [(-0.2, 0.22), (-0.30, 0.24)], [(-0.2, 0.19), (-0.30, 0.17)], [(0.08, 0.22), (0.17, 0.24)], circle(0.42, 0.10, 0.24, 9, -30, -170, 0.12),
               [(-0.5, -0.02), (0.9, -0.02)]]
        for zx, zy, zs in ((0.02, 0.56, 0.08), (0.14, 0.68, 0.11), (0.30, 0.82, 0.15)):
            cat.append([(zx, zy + zs), (zx + zs, zy + zs), (zx, zy), (zx + zs, zy)])
        chalk(b, yb, cat, 0.013, x0=0.88, z0=z0 + 0.42, k=1.0)
        t = 0.17
        game = [[(t, 0), (t, 3 * t)], [(2 * t, 0), (2 * t, 3 * t)], [(0, t), (3 * t, t)], [(0, 2 * t), (3 * t, 2 * t)]]
        for cx, cy, o in ((0, 2, 0), (1, 1, 0), (2, 0, 0), (1, 2, 1), (2, 1, 1), (0, 0, 1)):
            mx, my = (cx + .5) * t, (cy + .5) * t
            game += [circle(mx, my, 0.052, 10)] if o else [[(mx - .05, my - .05), (mx + .05, my + .05)], [(mx - .05, my + .05), (mx + .05, my - .05)]]
        game.append([(-0.03, 3 * t + .03), (3 * t + .03, -0.03)])
        chalk(b, yb, game, 0.012, x0=-0.72, z0=z0 + 0.62)
        b.sign('lite', (-0.15, yb, z0 + 0.22), 90, 'attendance > marks', 1.7, 0.25, bg='none', fg='#CFE0D2', font='hand', weight=400)
        smear(b, -0.9, z0 + 1.28, 0.8, 0.24, yb + 0.002, 2.2)
        for x in (2.2, 2.34, -0.4):
            b.obox('chalk_white', (x, by + 0.08, z0 - 0.032), (0.07, 0.012, 0.012), rot_z=(x * 50) % 30)
        b.obox('wood_bench', (4.3, by + 0.075, z0 - 0.02), (0.15, 0.055, 0.03))

        # ---- furniture
        table(b, -1.1, -6.6, 1.1, -5.9, dz)
        lectern(b, 4.2, -6.75, dz)
        b.obox('metal_dark', (0.45, -6.3, dz + 0.79), (0.34, 0.24, 0.02), rot_z=6)
        b.obox('metal_dark', (0.45, -6.18, dz + 0.90), (0.34, 0.015, 0.22), rot_z=6)
        b.obox('paper_white', (-0.5, -6.2, dz + 0.785), (0.21, 0.3, 0.012), rot_z=-14)
        projector(b, -3.48, -4.9, 4.95, slope(-4.9))
        for sx, nm in ((1, 'l'), (-1, 'r')):
            clock(b, f'clock_{nm}', (sx * 7.25, I[0][1] + 0.05, 3.95), 90)
            speaker(b, (sx * 8.45, I[0][1] + 0.05, 3.9), 90)
        # plastic chair for the invigilator, a bin, an AC tower by the door
        for sx in (-1, 1):
            b.box('metal_frame', (sx * 8.3, -5.6, FLOOR), (sx * 8.85, -5.05, FLOOR + 1.85), collide=True, name='actower')
            b.box('metal_dark', (sx * 8.295, -5.52, FLOOR + 1.35), (sx * 8.30, -5.13, FLOOR + 1.72), skip='yYzZ')

        # ---- markers
        b.zone('hall', (-9.4, -8.9, 0.2), (9.4, 9.9, EAVE), cam=5, label='{name}', place='{id}', indoor=0.85)
        b.zone('wide', (-14.4, -1.5, 0.2), (14.4, 5.2, EAVE), cam=5, place='{id}', indoor=0.85)
        for j, (x, y, z, p) in enumerate(((0, -5.0, 4.5, 26), (-6.2, -3.6, 5.0, 20), (6.2, -3.6, 5.0, 20), (0, 1.0, 6.0, 30), (-8.5, 1.5, 6.0, 26), (8.5, 1.5, 6.0, 26), (0, 6.4, 6.5, 22), (-6.5, 6.0, 6.5, 20), (6.5, 6.0, 6.5, 20))):
            b.light(f'hall{j}', (x, y, z), color='#FFF6E8', power=p * 2.6, range=22.0)

        def sit(method, name, r, j, **extra):
            x = -half(r) + 0.10 + SPACING * (j + 0.5)
            getattr(b, method)(name, (x, Y0B + r * PITCH + 0.90, tz(r) + 0.44), -90, **extra)
        for j, (r, s) in enumerate(((0, 10), (1, 5), (2, 18), (4, 16), (5, 3), (7, 25), (9, 13), (11, 4), (11, 17))):
            sit('seat', f'lec{j}', r, s, kind='lecture', board_x=1.6)
        b.npc('professor', (2.4, -6.3, dz), look=90, role='professor', pose='stand', hours='8-17', line='Semicolon bhool gaye? Zero marks.')
        for j, (r, s, line) in enumerate(((0, 7, 'Bhai iska segmentation fault kyun aa raha hai?'), (0, 13, 'Slides mein toh kuch aur likha tha.'), (2, 9, 'Lab mein yeh hi aayega, likh le.'),
                                          (3, 22, 'Projector phir se nahi chal raha.'), (4, 6, 'Mera laptop charge pe laga hai, dekhna.'), (5, 30, 'Yahan se board aadha dikhta hai.'), (8, 10, 'Tutorial mein attendance hoti hai kya?'))):
            sit('npc', f'student{j}', r, s, role='student', pose='sit', hours='8-17', line=line)
        sit('npc', 'sleeper', 11, 9, role='student', pose='sit', asleep=True, hours='8-17', line='Zzz... class khatam hui kya?')
        for nm, p, kind, r in (('ac_l', (-7.5, -4.9, 5.4), 'ac', 9), ('ac_r', (7.5, -4.9, 5.4), 'ac', 9), ('fan', (0, 1.0, 6.8), 'fan', 12), ('chalk', (2.6, by + .1, z0 + .7), 'chalk', 10), ('murmur', (0, 2.6, 2.8), 'chatter', 14)):
            b.marker('sound', nm, p, kind=kind, radius=float(r), hours='8-17' if kind in ('chalk', 'chatter') else '7-21')
        b.marker('prop', 'chalk', (-0.2, -6.4, dz + 0.80), kind='chalk')
        b.marker('prop', 'duster', (-0.9, -6.35, dz + 0.80), kind='duster')
        b.marker('prop', 'bottle', (0.85, -6.1, dz + 0.80), kind='bottle')
        b.marker('lecture', 'board', (1.6, by, dz + 1.8), facing(90))
    return b


if __name__ == '__main__':
    reset()
    b = build_b()
    finish(b, 'lt_b')
