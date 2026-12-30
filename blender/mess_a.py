"""A-Mess: the dining hall beside the A hostels, next to Gajalaxmi Snacks.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/mess_a.py

Front (-Y) looks over the lawns road. The covered walkway from AH-1 and AH-2 lands at the +X end, the A-spine
walkway and Gaza are at the -X end. Roof and verandah after the 2009 aerial and the official drone panorama,
inside after the 2020 footage (easel board, DRY GARBAGE drum, fridges, purple freezer, laptop desk by the exit).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mess_common import *

fp = load_footprint('mess_a')
reset()
b = MB('mess_a', ['#8C2322', '#33231F'])
Y0, YP, Y1 = -24.5, -11.2, -4.65
X0, X1, SX0, SX1, PX = -26.5, 28.1, -26.5, 23.9, 0.9


def dining(b):
    ys = [Y0 + 2.0 + i * 2.85 for i in range(4)]
    L = 2.4
    eat = {0: [(1, 5, None), (1, 6, 'Kal ka tut kiya?'), (-1, 5, None), (-1, 6, 'Copy karwa de yaar.')],
           1: [(-1, 25, None), (-1, 26, 'Aaj ki dal theek hai.'), (1, 25, None), (1, 27, 'Dal theek hai? Tu pehle din aaya hai kya.')],
           2: [(1, 12, None), (1, 13, 'Lite le, compre abhi door hai.'), (-1, 12, None), (-1, 13, None), (-1, 14, 'Baad mein Gaza chalenge.')],
           3: [(1, 30, None), (-1, 30, 'Roti dena ek.'), (-1, 31, None), (1, 20, 'Kaunsi movie laga rahe hain aaj?'), (1, 21, None)]}
    for r, y in enumerate(ys):
        xa, n1 = X0 + 1.6, 9
        xb, n2 = PX + 1.75, 9
        left = [e for e in eat[r] if e[1] < n1 * 4]
        seat_row(b, f'l{r}', PX - 1.75 - n1 * L, PX - 1.75, y, L, mix=0.32, npcs=left, seats=[(1, 2), (-1, 9), (1, 17), (-1, 22), (1, 33)],
                 gaps=[(1, 11)] if r % 2 else [(-1, 28)])
        more = [(1, 9, None), (1, 10, 'Extra papad kisko chahiye?'), (-1, 9, None)] if r == 1 else [(-1, 18, None), (-1, 19, 'Chal, 8 baje ki class hai.')] if r == 3 else [(1, 24, None), (-1, 25, None)]
        seat_row(b, f'r{r}', xb, xb + n2 * L, y, L, mix=0.32, npcs=more, seats=[(1, 4), (-1, 14), (1, 20), (-1, 30)], gaps=[(-1, 5)] if r % 2 else [(1, 31)])
    b.person((PX + 0.6, ys[2] + 1.42, F), 200, role='student', pose='stand', when='meal', line='Seat rok ke rakhna!')
    b.person((-14.0, ys[1] + 1.42, F), 90, role='worker', pose='stand', task='wipe', line='Table saaf kar raha hoon, do minute.')
    for i, (x, y, a) in enumerate(((PX - 0.6, ys[3] + 1.5, 40), (25.8, ys[2] + 0.3, 160))):
        b.mark('prop', f'chair{i}', (x, y, F), a, kind='chair')
    hung_chairs(b, X1 - 0.6, Y0 + 0.7, 6, 135, 'chair_0')
    hung_chairs(b, X1 - 1.3, Y0 + 0.7, 5, 120, 'chair_1')


def serve(b):
    yw = Y1 - 0.13                     # face of the kitchen wall
    yc = Y1 - 1.75                     # centre line of the counters
    # ---- entry end: exit to the walkway, hand-wash room, cooler, desk
    wx = SX1 - 4.3
    run(b, 'y', wx, Y1 - 3.3, Y1 - 0.11, F, 4.0, PL(WHITE_IN), t=0.15, ops=[dict(c=Y1 - 2.35, w=1.2, z1=2.25, kind='door')], name='washw')
    run(b, 'x', Y1 - 3.3, wx, SX1 - 0.11, F, 4.0, PL(WHITE_IN), t=0.15, name='washw')
    for ax, at, lo, hi, th, ops in (('y', wx - 0.075, Y1 - 3.375, Y1 - .11, -0.014, [dict(c=Y1 - 2.35, w=1.2, z1=2.25)]), ('x', Y1 - 3.375, wx - .075, SX1 - .11, -0.014, []),
                                    ('y', wx + 0.075, Y1 - 3.225, Y1 - .11, 0.014, [dict(c=Y1 - 2.35, w=1.2, z1=2.25)]), ('x', Y1 - 3.225, wx + .075, SX1 - .11, 0.014, [])):
        skin(b, ax, at, lo, hi, F, F + 2.1, TI('#E9EDEA'), ops, th)
    basins(b, SX1 - 2.15, Y1 - 0.13, -90, n=3, pitch=1.15, frame='#8E979B')
    tube(b, SX1 - 2.15, Y1 - 1.2, 3.86)
    b.person((SX1 - 2.15, Y1 - 1.05, F), 90, role='student', pose='stand', task='wash', when='meal', line='Sabun khatam hai phir se.')
    pedal_bin(b, SX1 - 0.45, Y1 - 2.9, '#1E9A78')
    water_point(b, wx - 1.1, yw - 0.32, -90)
    desk(b, SX1 - 3.4, YP - 0.15, 90, 'chair_0')
    b.person((SX1 - 3.4, YP - 0.85, F), 90, role='worker', pose='sit', line='ID dikhao, phir plate uthao.')
    # ---- fridges, ice-cream freezer, crates
    fridge(b, wx - 3.55, yw - 0.36, -90, '#E8EAEA', 'cold')
    fridge(b, wx - 4.35, yw - 0.36, -90, '#1557B0', 'cola_b')
    freezer(b, wx - 4.1, yw - 1.75, -90, '#4B2A78', 1.35, 'icecream')
    crates(b, wx - 5.4, yw - 0.36, 4, 1)
    b.panel('duty', (wx - 6.35, yw - 0.02, F + 1.95), -90, 0.8, 1.05, 'duty')
    # ---- the board you read before anything else
    drum_bin(b, 9.75, yw - 0.42, -110, 'dry')
    easel(b, 8.55, yw - 1.35, -115)
    # ---- queue, plates, counters
    plate_table(b, 5.7, yc + 0.05)
    end = counters_line(b, 4.2, yc)
    for i, (x, y, l) in enumerate(((6.1, yc - 1.25, 'Aaj kya bana hai?'), (7.0, yc - 1.35, 'Line toh dekho.'), (7.9, yc - 1.5, None), (2.9, yc - 1.2, 'Bhaiya, thoda aur dal.'), (-3.2, yc - 1.2, None))):
        ex = {'line': l} if l else {}
        b.person((x, y, F), 180 if i != 3 else 90, role='student', pose='stand', when='meal', queue=i, **ex)
    b.mark('mess', 'queue', (7.4, yc - 1.3, F), 180)
    # food photographs above the counters (no brands)
    b.panel('mural0', (3.4, yw - 0.02, F + 2.3), -90, 3.6, 1.5, 'mural0')
    b.panel('mural1', (-9.6, yw - 0.02, F + 2.3), -90, 3.6, 1.5, 'mural1')
    b.panel('timings', (9.75, yw - 0.02, F + 2.05), -90, 0.75, 1.0, 'timings')
    b.mark('info', 'timings', (9.75, yw - 0.1, F + 1.5), -90, title='Mess timings', text='Breakfast 7:30-9:30 | Lunch 12:00-2:15 | Snacks 5:00-6:00 | Dinner 7:30-9:30 | Night canteen 11 PM ke baad')
    passthrough(b, -4.4, 0.4, Y1)
    # ---- beyond the counters: water, plate return, bins
    water_point(b, end - 1.0, yw - 0.32, -90) if end > -14.5 else None
    return_window(b, -19.6, Y1, 2.0)
    scullery(b, -20.9, -18.3, Y1 + 0.11)
    swing_door(b, 11.55, Y1 + 0.02)
    b.collider_box((11.55, Y1, F + 1.1), (0.64, 0.13, 1.1), name='kdoor')    # the kit leaves the wall open behind a closed door
    drum_bin(b, -17.7, yw - 0.42, -90, 'wet')
    pedal_bin(b, -17.0, yw - 0.32, '#2A5DA8')
    crates(b, -22.3, yw - 0.42, 3, 2)
    b.person((-19.4, Y1 + 0.95, F), -90, role='worker', pose='counter', when='meal', line='Plate yahan, chamach alag.')
    b.panel('nosmoke', (-24.2, yw - 0.02, F + 2.0), -90, 0.55, 0.75, 'nosmoke')
    b.panel('screen', (SX1 - 4.9, (YP + Y1) / 2 - 1.6, 3.55), 180, 1.05, 0.5, 'screen')
    b.box(PN('#17181B'), (SX1 - 4.89, (YP + Y1) / 2 - 2.15, 3.28), (SX1 - 4.83, (YP + Y1) / 2 - 1.05, 3.82))
    b.tube(PN('#17181B'), (SX1 - 4.86, (YP + Y1) / 2 - 1.6, 3.8), (SX1 - 4.86, (YP + Y1) / 2 - 1.6, 4.0), 0.02, 4)
    b.panel('exit', (SX1 - 0.13, YP + 1.25, F + 2.62), 180, 0.7, 0.2, 'exit')


hatch = lambda c, w, z0=0.9, z1=2.4: dict(c=c, w=w, z0=z0, z1=z1, kind='window')
old_mess(b, dict(
    label='A-Mess', place='a_mess', tile='#97604E', rear_tile='#B98A62', floor=KOTA_A,
    yf=-27.15, y0=Y0, yp=YP, y1=Y1, x0=X0, x1=X1, sx0=SX0, sx1=SX1, vx0=-28.94, vx1=30.71,
    porch=PX, gables=(-16.4, 18.4), back_gables=(-15.5, 1.0, 17.0),
    floors=[(-28.94, -27.15, 30.71, -10.98), (-26.6, -10.98, 24.0, -4.6), (24.0, -10.98, 26.6, -7.6), (-30.73, -16.3, -28.94, -11.69), (-28.94, -11.69, -26.6, -10.98)],
    end_slabs=[(-28.94, Y0, X0 - 0.1, -16.3), (-30.73, -16.3, X0 - 0.1, -11.69), (X1 + 0.1, Y0, 30.71, -10.98), (24.05, -11.05, 30.71, -7.6)],
    end_cols=[(-28.7, -21.0), (-30.45, -16.05), (-30.45, -11.95), (30.45, -21.4), (30.45, -15.4), (30.45, -11.25), (26.35, -7.85)],
    west_ops=[dict(c=-14.0, w=2.0, z1=2.45, kind='door'), hatch(-21.6, 2.3, 1.0, 2.45), hatch(-18.0, 2.3, 1.0, 2.45)],
    east_ops=[hatch(-21.8, 2.3, 1.0, 2.45), hatch(-18.4, 2.3, 1.0, 2.45), dict(c=-12.75, w=1.7, z1=2.45, kind='door')],
    pass_west=[hatch(-8.0, 2.3, 1.0, 2.45)],
    pass_east=[dict(c=YP + 1.45, w=1.9, z1=2.45, kind='door')],
    kitchen_ops=[hatch(-2.0, 4.8, 0.9, 2.5), hatch(-19.6, 2.0, 0.9, 2.1), dict(c=11.55, w=1.25, z1=2.15, kind='door')],
    pillars=[-26.2, -20.6, -13.9, -7.2, -0.5, 6.2, 12.9, 19.0, 23.65],
    nook=(23.9, 28.1),
    steps=[(-30.73, -14.0, 180, 3.6), (30.71, -12.6, 0, 2.7), (26.6, -9.3, 0, 2.8)],
    rear=[(-17.95, -4.55), (20.01, -4.55), (20.01, 9.72), (22.18, 9.72), (22.18, 27.14), (-27.76, 27.15), (-27.77, 20.65), (-20.21, 20.66), (-20.2, 3.01), (-17.95, 3.01)],
    rear_gables=[(-16.8, -1.2, -1.4, 8.9, 'x', 3), (2.2, -1.2, 19.0, 8.9, 'x', 3), (-19.0, 12.4, 13.2, 18.6, 'x', 0), (14.4, 10.6, 21.4, 26.0, 'y', 3)],
    tanks=[(-6.0, -6.2), (-4.6, -6.2), (0.4, 2.0), (0.4, 3.6), (-12.0, 22.5), (-10.4, 22.5), (-8.8, 22.5)],
    ducts=[(-0.4, 6.0), (1.2, 6.6), (6.0, 10.6)],
    rear_windows=[(20.02, -1.5, 0, 1.4), (20.02, 2.5, 0, 1.4), (20.02, 6.5, 0, 1.4), (22.19, 13.0, 0, 1.4), (22.19, 17.0, 0, 1.4), (22.19, 22.0, 0, 1.4), (-17.96, 0.0, 180, 1.4), (-20.21, 6.0, 180, 1.4), (-20.21, 10.0, 180, 1.4),
                  (-20.0, 27.16, 90, 1.4), (-12.0, 27.16, 90, 1.4), (-4.0, 27.16, 90, 1.4), (4.0, 27.16, 90, 1.4), (12.0, 27.16, 90, 1.4)],
    passage_fans=[14.5, 3.0, -9.0], tubes=[-23.5, -17.2, -10.5, -3.8, 2.9, 9.5, 16.0], wallfans=[-22.5, -9.1, 7.6, 21.0],
    benches=[-20.0, 12.5], return_x=-19.6, dining=dining, serve=serve))

# ---- lettering and the ways in
b.mark('entrance', 'main', (31.9, -12.6, 0), 0, place='a_mess')
b.mark('entrance2', 'porch', (PX, -28.6, 0), -90, place='a_mess')
b.sign('name', (30.75, -12.6, 3.75), 0, 'A-MESS', 2.6, 0.42, bg='#1F634A', fg='#F4F1E6', border='#F4F1E6')
b.sign('name_porch', (PX, -27.42, 4.25), -90, 'A-MESS', 3.4, 0.42, bg='none', fg='#6B3A33', size=1.1)
b.person((29.6, -14.6, F), 180, role='student', pose='stand', line='Andar jagah hai kya?')
write_hero('mess_a', fp, 'A-Mess')
output(b, 'mess_a')
