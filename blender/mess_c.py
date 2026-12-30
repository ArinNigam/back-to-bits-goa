"""C-Mess: the dining hall of the C hostels, across the central lawns from A-Mess. At night it is CNC.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/mess_c.py

The same family as A-Mess (one long tiled gable with cross gables, a pillared verandah, a flat-roofed serving
passage, kitchens behind), on its own OpenStreetMap footprint: the front looks north-west over the lawns, so
the whole model is built in the shared plan convention (front towards -Y) and turned by 180 degrees.

What is C's own (2023 official tour and the 2026 skating video, research/raw/youtube_interiors.md):
  * red chairs, square compartment thalis, a marker board on wheels
  * the line starts with roti and rice; a separate NON-VEG COUNTER under a red hanging board, and a Jain counter
  * big food photographs behind the counters, the mint ice-cream freezer with the red top beside a table under
    a pink cloth, blue crates and a small blackboard
  * a hand-wash room of its own (the square block at the walkway end), verandahs wrapped round the front corners
  * three ways in: the porch from the lawns, the covered walkway from CH-4/5/6 at one end, the covered walkway
    from CH-1/2/3 through the back wall at the other
  * after 11 pm the first counters are the night canteen: dosa off the tawa, Maggi, pasta, pay and eat
"""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mess_common import *

fp = load_footprint('mess_c')
reset()
b = MB('mess_c', ['#A82822', '#DDD8CB'])
Y0, YP, Y1 = -20.4, -6.9, 0.14
X0, X1, PX = -29.6, 28.72, 8.04
YF, VX0, VX1 = -23.06, -32.53, 32.53
WASH = (22.36, 0.25, 28.83, 6.31)            # the hand-wash block behind the walkway end
EAST_DOOR, BACK_DOOR, WASH_DOOR = -8.6, -28.4, 25.6
W, WI = PL(CREAM_OUT), PL(WHITE_IN)

# The ground under this footprint is not level in the game: tools/build_campus.py blends the building's pad with
# the pads of the hostels next door, so it climbs 1.3 m towards the CH-4 end and drops 0.9 m towards the CH-3 end
# (flat only in the middle 40 m). The floor has to clear the high end or grass comes up through the hand-wash
# room, so the whole model stands LIFT higher than its pad, on a deeper plinth, and every flight of steps runs
# on down to the real ground. blender/footprints/mess_c.ground.json is that ground, sampled from the game
# (tests/eval.mjs, campus.heightAt). If the pad is ever levelled: LIFT = 0, empty the table, rebuild.
LIFT = 0.95
_G = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'footprints', 'mess_c.ground.json')))


def ground(x, y):
    """Height of the real ground at plan (x, y), as a model z."""
    gx, gy, gh = _G['x'], _G['y'], _G['h']
    u = min(max((x - gx[0]) / (gx[1] - gx[0]), 0), len(gx) - 1.001)
    v = min(max((y - gy[0]) / (gy[1] - gy[0]), 0), len(gy) - 1.001)
    i, j = int(u), int(v)
    u, v = u - i, v - j
    h = (gh[j][i] * (1 - u) + gh[j][i + 1] * u) * (1 - v) + (gh[j + 1][i] * (1 - u) + gh[j + 1][i + 1] * u) * v
    return h - LIFT


def low(a, e, g, h):
    """The lowest ground under a rectangle."""
    n = 6
    return min(ground(a + (g - a) * i / n, e + (h - e) * j / n) for i in range(n + 1) for j in range(n + 1))


def skirt(b, rect, top):
    """The plinth carried down into the ground under one rectangle of the plan."""
    a, e, g, h = rect
    zb = low(a, e, g, h) - 0.35
    if zb < top - 0.02:
        b.box(PL('#9A9284'), (a, e, zb), (g, h, top), skip='zZ')
        b.collider_box(((a + g) / 2, (e + h) / 2, (zb + top) / 2), ((g - a) / 2, (h - e) / 2, (top - zb) / 2 + 0.1), name='plinth')


def flight(b, top, look, width, rise=0.15, run_=0.32):
    """More of the kit's steps below its three, down to the real ground. Returns how far out the flight ends."""
    c, s = math.cos(math.radians(look)), math.sin(math.radians(look))
    at = lambda d: ground(top[0] + c * d, top[1] + s * d)
    x0, j = 2 * run_, 0
    while -j * rise > at(x0 + (j + 0.5) * run_) + 0.03 and j < 24:
        j += 1
    if j == 0:
        return x0
    zb = min(at(x0), at(x0 + j * run_)) - 0.4
    with b.at((top[0], top[1], 0), look):
        for k in range(j):
            z = -k * rise
            b.box(ST('#8E8878'), (x0 + k * run_, -width / 2, zb), (x0 + (k + 1) * run_, width / 2, z), skip='z')
            b.box(ST('#6E6A5E'), (x0 + (k + 1) * run_ - 0.05, -width / 2, z), (x0 + (k + 1) * run_ + 0.004, width / 2, z + 0.004), skip='xz')
            b.box(ST('#A29C8B'), (x0 + k * run_, -width * 0.2, z), (x0 + (k + 1) * run_ - 0.06, width * 0.16, z + 0.003), skip='xXyYz')
        b.collider_ramp((x0 + (j + 1) * run_, 0, rise - (j + 1) * rise), (x0, 0, rise), width, 0.3, name='steps')
    return x0 + j * run_

INFO = {
    'roti': ('Roti counter', 'Garam roti hot case se. Raat ko yahin dosa utarta hai.'),
    'rice': ('Chawal counter', 'Chawal yahan. Raat ko isi tray mein Maggi.'),
    'nonveg': ('Non-veg counter', 'Anda, chicken ya aaj ka special: laal board ke neeche.'),
    'sabzi': ('Sabzi aur dal', 'Do sabzi, ek dal. Square thali ke teen khaane isi ke liye hain.'),
    'cold': ('Thanda counter', 'Dahi, salad, papad.'),
    'sweet': ('Meetha', 'Meetha aur achaar. Ek hi milega!'),
    'drink': ('Chai aur doodh', 'Chai, coffee, garam aur thanda doodh.'),
    'jain': ('Jain counter', 'Bina pyaaz-lahsun ka khana alag tray mein.'),
}


def dining(b):
    ys = [Y0 + 2.0 + i * 2.85 for i in range(4)]
    L = 2.4
    xa, xb, xc = -26.51, -10.51, PX + 1.75                       # three blocks: 6, 7 and 7 tables
    talk = {
        0: ([(1, 4, None), (1, 5, 'Laal kursi pakad, main thali leke aaya.'), (-1, 4, None)],
            [(-1, 11, None), (-1, 12, 'Aaj Wednesday hai. Mess mein chicken.'), (1, 12, None)],
            [(1, 20, None), (-1, 20, 'Jain counter pe line chhoti hai.')]),
        1: ([(-1, 15, None), (-1, 16, 'CNC ka pasta try kiya?'), (1, 16, None)],
            [(1, 3, None), (1, 4, 'Kal ka tut copy karwa de.'), (-1, 3, None), (-1, 4, None)],
            [(-1, 8, 'Extra papad kisko chahiye?'), (1, 8, None), (1, 9, None)]),
        2: ([(1, 9, None), (-1, 9, 'Lawns pe chalein iske baad?')],
            [(-1, 22, None), (-1, 23, 'Lite le, compre abhi door hai.'), (1, 22, None), (1, 23, None)],
            [(1, 14, None), (-1, 14, 'Roti dena ek.'), (-1, 15, None)]),
        3: ([(1, 20, None), (1, 21, 'Lib se nikle, seedha CNC.'), (-1, 20, None)],
            [(1, 10, None), (-1, 10, 'Dal theek hai aaj.'), (-1, 11, None)],
            [(-1, 4, None), (1, 4, 'Chal, 2 baje lab hai.'), (1, 5, None)]),
    }
    for r, y in enumerate(ys):
        ta, tb, tc = talk[r]
        seat_row(b, f'a{r}', xa, xa + 6 * L, y, L, mix=0.1, npcs=ta, seats=[(1, 2), (-1, 13), (1, 22)], gaps=[(1, 17)] if r % 2 else [(-1, 7)])
        seat_row(b, f'b{r}', xb, xb + 7 * L, y, L, mix=0.1, npcs=tb, seats=[(-1, 1), (1, 15), (-1, 26)], gaps=[(-1, 18)] if r % 2 else [(1, 6)])
        n = 6 if r == 3 else 7                                   # the last row is shorter: room for the desk by the walkway door
        seat_row(b, f'c{r}', xc, xc + n * L, y, L, mix=0.1, npcs=tc, seats=[(1, 1), (-1, 12), (1, 22)], gaps=[(1, 19)] if r % 2 else [(-1, 10)])
    b.person((PX - 0.5, ys[1] + 1.42, F), 160, role='student', pose='stand', when='meal', line='Seat rok ke rakhna, main thali leke aaya!')
    b.person((-19.0, ys[2] + 1.42, F), 90, role='worker', pose='stand', task='wipe', line='Table saaf kar raha hoon, do minute.')
    for i, (x, y, a) in enumerate(((PX + 0.5, ys[3] + 1.45, 215), (-11.3, ys[0] + 0.2, 20), (27.3, ys[1] + 0.4, 170))):
        b.mark('prop', f'chair{i}', (x, y, F), a, kind='chair')
    hung_chairs(b, X0 + 0.65, YP - 1.0, 7, 45, 'chair_0')
    hung_chairs(b, X0 + 0.65, YP - 1.8, 5, 30, 'chair_1')
    # the walkway end: desk, rules, the cork board; a screen under the beam, the way out over the west door
    desk(b, 26.9, -10.7, 90, 'chair_0')
    b.person((26.9, -11.32, F), 90, role='worker', pose='sit', line='ID dikhao, phir thali uthao.')
    b.panel('rules', (X1 - 0.13, -11.6, F + 1.95), 180, 0.75, 1.0, 'rules')
    b.panel('notice', (X1 - 0.13, -13.0, F + 1.95), 180, 1.0, 1.02, 'notice')
    b.panel('exit', (X1 - 0.13, EAST_DOOR, F + 2.42), 180, 0.7, 0.2, 'exit')
    b.panel('exit_w', (X0 + 0.13, -18.4, F + 2.62), 0, 0.7, 0.2, 'exit')
    hang_board(b, PX, YP - 0.26, 4.0, 3.38, 1.08, 0.52, -90, rods=False)
    b.panel('screen', (PX, YP - 0.275, 3.38), -90, 1.05, 0.5, 'screen')
    b.panel('nosmoke', (X0 + 0.13, -12.2, F + 2.0), 0, 0.55, 0.75, 'nosmoke')


def serve(b):
    yw = Y1 - 0.13                     # face of the kitchen wall
    yc = Y1 - 1.75                     # centre line of the counters
    zc = 4.0                           # ceiling of the passage
    # ---- the walkway end: water, the board on wheels, bins
    water_point(b, 21.3, yw - 0.32, -90)
    rolling_board(b, 18.4, yw - 0.95, -100)
    drum_bin(b, 16.85, yw - 0.42, -90, 'dry')
    b.panel('timings', (19.9, yw - 0.02, F + 2.05), -90, 0.75, 1.0, 'timings')
    b.mark('info', 'timings', (19.9, yw - 0.1, F + 1.5), -90, title='Mess timings', text='Breakfast 7:30-9:30 | Lunch 12:00-2:15 | Snacks 5:00-6:00 | Dinner 7:30-9:30 | CNC 11 PM ke baad')
    # ---- plates, then the line: roti, rice, the non-veg counter | sabzi and dal, cold, sweet
    plate_table(b, 15.2, yc + 0.05)
    x = 13.9
    line = [('roti', 1.7, 0, 'counter2', 'Roti kitni?'), ('rice', 1.5, 1, 'counter_rice', 'Chawal? Thoda aur?'), ('nonveg', 1.5, 2, 'counter_extra', 'Yeh sirf ek baar milega.'),
            ('sabzi', 2.45, 3, 'counter0', 'Sabzi kitni?'), ('cold', 2.45, 6, 'counter3', 'Dahi lo, salad bhi lo.'), ('sweet', 1.95, 9, 'counter4', 'Meetha ek hi milega!')]
    spots = {}
    for key, L, order, name, say in line:
        if key == 'sabzi':
            x -= 0.35                  # a wider gap where the hot kitchen counters begin
        cx = x - L / 2
        spots[key] = cx
        if key == 'roti':
            flat_counter(b, cx, yc, L, 'roti', order, info=INFO[key], name=name, what='roti')
        else:
            wells = {'rice': [('rice', 0.9)], 'nonveg': [('extra', 0.9)], 'sabzi': [('sabzi1', 0.66), ('sabzi2', 0.66), ('dal', 0.66)],
                     'cold': [('curd', 0.66), ('salad', 0.66), ('crisp', 0.66)], 'sweet': [('sweet', 0.9), ('pickle', 0.5)]}[key]
            bain(b, cx, yc, wells, L, order, warm=key in ('rice', 'nonveg', 'sabzi'), info=INFO[key], name=name)
        b.person((cx + (0.45 if key == 'roti' else 0.2), yc + 0.72, F), -90, role='server', pose='counter', when='meal', line=say)
        x -= L + 0.3
    # ---- further on, standing apart: the Jain counter, then tea
    xj = x - 0.9 - 0.975
    wells_counter(b, xj, yc, [('dal', 0.66), ('sabzi2', 0.66)], 1.95, None, 'jain_', warm=False, info=INFO['jain'], name='jain')
    b.panel('jain', (xj, yc - 0.06, F + 1.62), -90, 0.9, 0.257, 'jain')
    b.person((xj + 0.2, yc + 0.72, F), -90, role='server', pose='counter', when='meal', line='Jain khana yahan se.')
    xt = xj - 0.975 - 0.9 - 0.85
    flat_counter(b, xt, yc, 1.7, 'drink', 11, info=INFO['drink'], name='counter5', what='urns')
    b.person((xt + 0.2, yc + 0.72, F), -90, role='server', pose='counter', when='meal', line='Chai garam hai, sambhal ke.')
    # ---- the red board over the non-veg counter, the night canteen board over roti and rice
    xn = spots['nonveg']
    hang_board(b, xn, yc - 0.42, zc, F + 2.42, 1.5, 0.36, -90, col='#B3201C')
    b.sign('nonveg', (xn, yc - 0.436, F + 2.42), -90, 'NON-VEG COUNTER', 1.5, 0.36, bg='#B3201C', fg='#FFFFFF', border='#FFFFFF')
    xr = (spots['roti'] + spots['rice']) / 2
    hang_board(b, xr, yc - 0.42, zc, F + 2.62, 2.3, 0.76, -90)
    b.panel('canteen', (xr, yc - 0.436, F + 2.62), -90, 2.3, 0.758, 'canteen')
    tawa_table(b, spots['roti'] + 0.1, yw - 0.33)
    xk = spots['rice'] - 0.1
    cash_table(b, xk, YP + 1.05, 90, 'cnc')
    chair(b, xk, YP + 0.42, F, 90, 'chair_1')
    b.person((xk, YP + 0.42, F), 90, role='worker', pose='sit', when='meal', line='Pehle token, phir counter.')
    b.sign('cnc_rates', (xk, YP + 1.365, F + 0.5), 90, 'CNC  PAY AND EAT|Maggi 30   Cheese Maggi 40|Masala Dosa 40   Pasta 50|Chai 10   Omelette 25', 0.94, 0.4,
           bg='#22242A', fg='#FFD35C', font='hand')
    b.mark('info', 'cnc', (xk, YP + 1.6, F + 1.0), 90, title='CNC: C night canteen', text='Raat 11 se 2 baje tak. Maggi, dosa, pasta, chai. Pay and eat: pehle token, phir counter.')
    # ---- the queue
    for i, (qx, qy, l) in enumerate(((15.6, yc - 1.25, 'Aaj kya bana hai?'), (16.5, yc - 1.35, 'Line toh dekho.'), (17.4, yc - 1.5, None), (spots['sabzi'] + 0.7, yc - 1.2, 'Bhaiya, thoda aur dal.'), (spots['sweet'], yc - 1.2, None))):
        ex = {'line': l} if l else {}
        b.person((qx, qy, F), 180 if i < 3 else 90, role='student', pose='stand', when='meal', queue=i, **ex)
    b.mark('mess', 'queue', (16.9, yc - 1.3, F), 180)
    # ---- the wall: two big food photographs, the kitchen behind the hatch
    b.panel('mural2', (11.3, yw - 0.02, F + 2.45), -90, 5.0, 1.62, 'mural2')
    b.panel('mural3', ((xj + xt) / 2, yw - 0.02, F + 2.45), -90, 5.0, 1.62, 'mural3')
    passthrough(b, HATCH[0], HATCH[1], Y1)
    swing_door(b, KDOOR, Y1 + 0.02)
    b.collider_box((KDOOR, Y1, F + 1.1), (0.64, 0.13, 1.1), name='kdoor')    # the kit leaves the wall open behind a closed door
    # ---- the ice-cream corner: red fridge, mint freezer with the red top, the table under a pink cloth, crates, blackboard
    xi = xt - 0.85 - 0.75
    fridge(b, xi, yw - 0.36, -90, '#C81E25', 'cola_a')
    freezer(b, xi - 1.25, yw - 0.4, -90, '#8FD6C4', 1.35, 'icecream2', top='#A8203A')
    cloth_table(b, xi - 3.0, yw - 0.4, -90)
    pedal_bin(b, xi - 4.1, yw - 0.32, '#1E9A78')
    crates(b, xi - 4.95, yw - 0.42, 3, 2)
    hang_board(b, xi - 4.95, yw - 0.02, zc, F + 1.95, 0.92, 0.66, -90, col='#6E4A2A', rods=False)
    b.sign('special', (xi - 4.95, yw - 0.036, F + 1.95), -90, 'AAJ KA SPECIAL|Cold coffee 30|Cone 20  Kulfi 25', 0.9, 0.64, bg='#24282B', fg='#F2F0E6', font='hand')
    # ---- plates go back here
    return_window(b, RETURN, Y1, 2.0)
    scullery(b, RETURN - 1.3, RETURN + 1.3, Y1 + 0.11)
    b.person((RETURN + 0.2, Y1 + 0.95, F), -90, role='worker', pose='counter', when='meal', line='Plate yahan, chamach alag.')
    b.panel('waste', (RETURN, yw - 0.02, F + 2.75), -90, 1.9, 0.516, 'waste')
    drum_bin(b, RETURN - 1.75, yw - 0.42, -90, 'wet')
    pedal_bin(b, RETURN - 2.45, yw - 0.32, '#2A5DA8')
    crates(b, RETURN + 2.0, yw - 0.42, 4, 1)
    # ---- the far end: the walkway from CH-1/2/3 comes in through the back wall; water beside it
    water_point(b, X0 + 0.45, -5.9, 0)
    b.panel('exit_b', (BACK_DOOR, yw - 0.02, F + 2.42), -90, 0.7, 0.2, 'exit')
    b.panel('duty', (-18.9, yw - 0.02, F + 1.95), -90, 0.8, 1.05, 'duty')
    b.person((-26.6, -3.6, F), 60, role='student', pose='stand', when='meal', line='CH-3 wale isi darwaze se aate hain.')

    # ---- the hand-wash room: five basins under wood-framed mirrors, white tiles all round
    x0, y0, x1, y1 = WASH[0], Y1 + 0.115, X1 - 0.115, WASH[3] - 0.225
    zr = 3.4
    b.quad(ST(KOTA_A), (x0, y0 - 0.23, F + 0.002), (x1, y0 - 0.23, F + 0.002), (x1, y1, F + 0.002), (x0, y1, F + 0.002), face=(0, 0, 1))
    b.quad(PL('#EDEBE4'), (x0, y0, zr), (x1, y0, zr), (x1, y1, zr), (x0, y1, zr), face=(0, 0, -1))
    door = [dict(c=WASH_DOOR, w=1.8, z1=2.45)]
    for ax, at, lo, hi, th, ops in (('x', y1, x0, x1, -0.014, []), ('y', x1, y0, y1, -0.014, [WASH_WIN]), ('y', x0, y0, y1, 0.035, []), ('x', y0, x0, x1, 0.014, door)):
        skin(b, ax, at, lo, hi, F, F + 2.1, TI('#E9EDEA'), ops, th)
        skin(b, ax, at, lo, hi, F + 2.1, zr, WI, ops, th * 0.5)
    basins(b, (x0 + x1) / 2, y1 - 0.014, -90, n=5, pitch=1.1)
    tube(b, (x0 + x1) / 2, y1 - 1.3, zr - 0.05)
    tube(b, (x0 + x1) / 2, y0 + 1.6, zr - 0.05)
    b.light('wash', ((x0 + x1) / 2, (y0 + y1) / 2, F + 2.6), color='#EEF3FF', power=10, range=8, always=True)
    pedal_bin(b, x0 + 0.4, y0 + 0.45, '#1E9A78')
    b.person(((x0 + x1) / 2 - 1.1, y1 - 0.97, F), 90, role='student', pose='stand', task='wash', when='meal', line='Sabun khatam hai phir se.')
    b.zone('wash', (x0, y0 - 0.2, F - 0.2), (x1, y1, zr), cam=3.2, label='C-Mess', place='c_mess')


hatch = lambda c, w, z0=0.9, z1=2.4: dict(c=c, w=w, z0=z0, z1=z1, kind='window')
win = lambda c: hatch(c, 2.3, 1.0, 2.45)
HATCH, RETURN, KDOOR = (0.7, 6.9), -16.0, 15.2
WASH_WIN = dict(c=3.4, w=1.6, z0=1.25, z1=2.25, kind='window')
BACK_WINS = [win(-24.6), win(-20.9)]

# The walkway from CH-1/2/3 arrives two metres below the floor (see LIFT) and its roof leaves no room for steps
# outside, so it walks in through the back wall at its own level and the stairs are inside: a well in the floor.
WELL = (-29.72, -4.1, -27.2, 0.25)
FLOORS = [(-29.72, YF, 0.0, -6.78), (0.0, YF, 28.83, -6.78), (WELL[2], -6.78, 0.0, 0.25), (WELL[0], -6.78, WELL[2], WELL[1]), (0.0, -6.78, 28.83, 0.25),
          (VX0, YF, -29.72, -16.39), (28.83, YF, VX1, -12.61), WASH]


def stairwell(b):
    """Thirteen steps up from the walkway to the serving passage, inside the back wall."""
    x0, x1, yi = X0 + 0.115, WELL[2], Y1 - 0.115
    zg = max(ground(x, y) for x in (x0, (x0 + x1) / 2, x1) for y in (WELL[3] + 0.8, WELL[3], -1.0, -2.0, -3.0, WELL[1])) + 0.04
    zb = low(*WELL) - 0.35
    n, run_ = 13, 0.3
    rise = (F - zg) / n
    ybot = WELL[1] + n * run_
    S, N, P = ST('#8E8878'), ST('#6E6A5E'), PL('#9A9284')
    b.box(S, (x0, ybot, zb), (x1, yi, zg), skip='z')                                              # the foot of the stairs
    b.box(S, (BACK_DOOR - 0.9, yi, zb), (BACK_DOOR + 0.9, WELL[3] + 0.75, zg), skip='z')         # threshold, out to the walkway
    for k in range(n):
        z = zg + (k + 1) * rise
        ya, yb = ybot - (k + 1) * run_, ybot - k * run_
        b.box(S, (x0, ya, zb), (x1, yb, z), skip='z')
        b.box(N, (x0, yb - 0.05, z), (x1, yb + 0.004, z + 0.004), skip='z')
        b.box(ST('#A29C8B'), (x0 + 0.55, ya + 0.06, z), (x1 - 0.6, yb - 0.06, z + 0.003), skip='xXyYz')
    b.collider_ramp(((x0 + x1) / 2, ybot, zg), ((x0 + x1) / 2, WELL[1], F), x1 - x0, 0.3, name='stairs')
    # the walls of the well below the floor, and a parapet along its open side
    b.box(P, (WELL[0], WELL[1], zb), (x0, WELL[3], 0.0), skip='zZ', collide=True, name='well')
    b.box(P, (x0, yi, zb), (BACK_DOOR - 0.9, WELL[3], 0.0), skip='zZ', collide=True, name='well')
    b.box(P, (BACK_DOOR + 0.9, yi, zb), (x1, WELL[3], 0.0), skip='zZ', collide=True, name='well')
    b.box(WI, (x1, WELL[1] + 0.02, F), (x1 + 0.12, yi, F + 0.95), skip='z', collide=True, name='parapet')
    b.box(PL(MAROON), (x1 - 0.02, WELL[1], F + 0.95), (x1 + 0.14, yi, F + 1.0))
    b.zone('stair', (WELL[0], WELL[1], zg - 0.3), (x1, Y1, F + 2.5), cam=3.2, label='C-Mess', place='c_mess')
    return zg

with b.at((0, 0, 0), 180):
    old_mess(b, dict(
        label='C-Mess', place='c_mess', tile='#9C5F4A', rear_tile='#B5855F', floor=KOTA_A,
        yf=YF, y0=Y0, yp=YP, y1=Y1, x0=X0, x1=X1, sx0=X0, sx1=X1, vx0=VX0, vx1=VX1,
        porch=PX, gables=(-20.5, 22.6), back_gables=(-19.0, -1.5, 16.0),
        floors=FLOORS,
        end_slabs=[(VX0, Y0, X0 - 0.1, -16.39), (X1 + 0.1, Y0, VX1, -12.61)],
        end_cols=[(VX0 + 0.28, -19.7), (VX0 + 0.28, -16.65), (VX1 - 0.28, -19.6), (VX1 - 0.28, -16.2), (VX1 - 0.28, -12.9)],
        west_ops=[dict(c=-18.4, w=2.0, z1=2.45, kind='door'), win(-14.1), win(-10.2)],
        east_ops=[win(-18.3), win(-14.5), dict(c=EAST_DOOR, w=1.8, z1=2.2, kind='door')],
        pass_west=[], pass_east=[win(-3.4)],
        kitchen_ops=[dict(c=BACK_DOOR, w=1.8, z0=-F, z1=2.2, kind='door')] + BACK_WINS + [hatch(RETURN, 2.0, 0.9, 2.1), hatch((HATCH[0] + HATCH[1]) / 2, HATCH[1] - HATCH[0], 0.9, 2.5),
                     dict(c=KDOOR, w=1.25, z1=2.15, kind='door'), dict(c=WASH_DOOR, w=1.8, z1=2.45, kind='door')],
        pillars=[-29.3, -22.9, -16.5, -10.1, -3.7, 2.7, 9.1, 15.5, 21.9, 28.42],
        steps=[(-31.12, -16.39, 90, 2.2), (30.68, -12.61, 90, 2.8), (28.83, EAST_DOOR, 0, 2.6)],
        rear=[(-17.63, 0.25), (2.4, 0.25), (22.36, 0.25), (22.36, 11.6), (22.36, 23.06), (1.3, 23.06), (-19.79, 23.06), (-19.79, 2.28), (-17.62, 2.28)],
        rear_gables=[(-17.6, 3.6, -1.2, 12.6, 'x', 3), (2.2, 3.6, 20.4, 12.6, 'x', 3), (-17.6, 15.2, 20.4, 21.4, 'x', 0)],
        tanks=[(-9.6, -1.9), (-8.2, -1.9), (0.5, 13.9), (-0.9, 13.9), (21.2, 1.6)],
        ducts=[(4.0, 2.2), (6.2, 2.5), (0.5, 8.2)],
        rear_windows=[(22.37, 9.5, 0, 1.4), (22.37, 14.0, 0, 1.4), (22.37, 19.0, 0, 1.4), (-19.8, 6.0, 180, 1.4), (-19.8, 11.0, 180, 1.4), (-19.8, 16.0, 180, 1.4), (-19.8, 20.5, 180, 1.4),
                      (-14.0, 23.07, 90, 1.4), (-7.0, 23.07, 90, 1.4), (7.0, 23.07, 90, 1.4), (14.0, 23.07, 90, 1.4)],
        passage_fans=[22.5, 11.0, -1.0, -13.0, -24.5], tubes=[-26.0, -19.6, -13.2, -6.8, -0.4, 6.0, 12.4, 18.8, 25.0], wallfans=[-25.0, -12.0, 1.4, 14.6, 25.4],
        benches=[-23.6, 16.2], return_x=RETURN, dining=dining, serve=serve))

    # ---- the deeper plinth and the longer steps (see LIFT)
    for r in FLOORS:
        skirt(b, r, -0.4)
    for r in ((-17.745, Y1, 22.36, 23.175), (-19.905, 2.165, -17.745, 23.175)):
        skirt(b, r, 0.0)
    ends = {k: flight(b, t, look, w) for k, (t, look, w) in dict(main=((PX, YF), -90, 5.0), west=((-31.12, -16.39), 90, 2.2), wing=((30.68, -12.61), 90, 2.8),
                                                                 east=((28.83, EAST_DOOR), 0, 2.6)).items()}
    zs = stairwell(b)
    print('[mess_c] flights end', {k: round(v, 2) for k, v in ends.items()})

    # ---- outside: glass in the back-wall windows, the wash block, door leaves, the kitchen's back door
    windows(b, 'x', Y1, BACK_WINS, rail=0.68)
    skin(b, 'x', Y1 + 0.115, X0, -17.63, F, F + 0.95, PL(MAROON), [dict(c=BACK_DOOR, w=1.8, z1=2.2)] + BACK_WINS, th=0.014)
    wx0, wy0, wx1, wy1 = WASH
    zw = 3.6
    run(b, 'y', X1, Y1 + 0.115, wy1, 0, zw, W, ops=[WASH_WIN], name='washx')
    windows(b, 'y', X1, [WASH_WIN], mull=1)
    run(b, 'x', wy1 - 0.11, wx0, wx1, 0, zw, W, name='washx')
    kitchen_windows(b, [(24.3, wy1 + 0.01, 90, 1.2), (26.9, wy1 + 0.01, 90, 1.2)])
    skin(b, 'y', X1 + 0.115, Y1 + 0.115, wy1, F, F + 0.95, PL(MAROON), th=0.014)
    skin(b, 'x', wy1 + 0.005, wx0, wx1, 0.0, 0.9, PL(MAROON), th=0.014)
    b.box(PL('#CFCAC0'), (wx0, Y1 + 0.1, zw), (wx1 + 0.1, wy1 + 0.1, zw + 0.2), collide=True, name='washroof')
    b.box(PL(COPING), (wx0, wy1 - 0.1, zw + 0.2), (wx1 + 0.1, wy1 + 0.1, zw + 0.5), skip='z')
    b.box(PL(COPING), (wx1 - 0.1, Y1 + 0.1, zw + 0.2), (wx1 + 0.1, wy1 - 0.1, zw + 0.5), skip='z')
    # small canopies over the two walkway doors
    for (a, e, g, h) in ((X1 + 0.1, EAST_DOOR - 1.6, X1 + 1.5, EAST_DOOR + 1.6), (BACK_DOOR - 1.5, Y1 + 0.1, BACK_DOOR + 1.5, Y1 + 1.4)):
        b.box(PL(COPING), (a, e, 3.25), (g, h, 3.39), collide=True, name='canopy')
    b.door('east_l', (X1, EAST_DOOR - 0.9), F, 0.89, 2.15, 90, 'metal_door')
    b.door('east_r', (X1, EAST_DOOR + 0.9), F, 0.89, 2.15, -90, 'metal_door')
    # the service door and loading step of the kitchen, on the road behind
    b.box(ME('#6E4A3A'), (2.9, 23.175, F), (5.1, 23.215, 2.75), skip='y')
    b.box(PL('#9A9284'), (2.2, 23.175, low(2.2, 23.1, 7.8, 24.7) - 0.35), (7.8, 24.7, F), collide=True, name='dock')
    crates(b, 6.75, 23.7, 3, 2)
    b.box('night_tube', (X1 + 0.7, EAST_DOOR - 0.6, 3.2), (X1 + 0.76, EAST_DOOR + 0.6, 3.25))
    b.box('night_tube', (BACK_DOOR - 0.6, Y1 + 0.7, 3.2), (BACK_DOOR + 0.6, Y1 + 0.76, 3.25))
    b.light('east', (X1 + 1.0, EAST_DOOR, 2.7), color='#EAF0FF', power=9, range=9)
    b.light('back', (BACK_DOOR, Y1 + 1.0, 2.7), color='#EAF0FF', power=9, range=9)

    # ---- lettering and the ways in
    b.mark('entrance', 'main', (PX, YF - ends['main'] - 1.0, ground(PX, YF - ends['main'] - 1.0)), -90, place='c_mess')
    b.mark('entrance2', 'east', (X1 + ends['east'] + 1.2, EAST_DOOR, ground(X1 + ends['east'] + 1.2, EAST_DOOR)), 0, place='c_mess')
    b.mark('entrance2', 'back', (BACK_DOOR, Y1 + 1.6, ground(BACK_DOOR, Y1 + 1.6)), 90, place='c_mess')
    b.sign('name_porch', (PX, YF - 0.27, 4.25), -90, 'C-MESS', 3.4, 0.42, bg='none', fg='#6B3A33', size=1.1)
    b.sign('name', (X1 + 0.13, EAST_DOOR, F + 2.5), 0, 'C-MESS', 1.7, 0.36, bg='#1F634A', fg='#F4F1E6', border='#F4F1E6')
    b.sign('name_back', (BACK_DOOR, Y1 + 0.13, F + 2.5), 90, 'C-MESS', 1.7, 0.36, bg='#1F634A', fg='#F4F1E6', border='#F4F1E6')
    b.sign('cnc', (X1 + 0.13, EAST_DOOR - 1.75, F + 1.75), 0, 'CNC|11 PM - 2 AM', 0.8, 0.46, bg='#22242A', fg='#FFD35C', lit=0.8)
    b.person((X1 + 1.9, EAST_DOOR - 2.2, ground(X1 + 1.9, EAST_DOOR - 2.2)), 150, role='student', pose='stand', line='Andar jagah hai kya?')

split_long_colliders(b)
output(b, 'mess_c')
write_hero('mess_c', fp, 'C-Mess', y=round(fp['base'] + LIFT, 2))
