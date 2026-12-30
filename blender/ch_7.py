"""CH-7: the newer hostel at the top of the C side, in the brick-and-cream style of the D side.

Seen in the footage: brick-red walls with cream arches and bands, a white upper level, square jaali
screens, red roofs, a covered stair with cross-panel railings and the green "HOSTEL / CH-7" board.
The OSM outline is an irregular cluster; it is read here as one courtyard ring, two bars running east
from it around a second, open yard, a short stair block to the north and the covered walk to the west.
The inside of the plan is a guess.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/ch_7.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('ch_7', style='d', zb=-5.5, seed=31)
b = k.b
D, CW = 8.5, k.CW
rect = (-22.0, -23.0, 8.0, 12.0)
court = (rect[0] + D, rect[1] + D, rect[2] - D, rect[3] - D)
yw = k.bay_centre(court[1], court[3], -7.0)
xs = k.bay_centre(court[0], court[2], -7.0)
k.ring_d(rect, [court], D, passages={'W': [(yw, 2.5)], 'S': [(xs, 2.4)], 'E': [(yw, 2.5)]}, jaali={'S': (1, 7), 'W': (2, 8)})
k.court_d(court, trees=2)

# two bars run east from the ring; the yard between them is open to the east
sb = (rect[2], rect[1], 34.5, rect[1] + D)
nb = (rect[2], rect[3] - D, 32.0, rect[3])
yard = (rect[2], sb[3], 33.0, nb[1])
for (bar, face, inner) in ((sb, 'S', 'S'), (nb, 'N', 'N')):
    with k.fr(frame_out(bar, face)) as L:
        k.wall_d(L, jaali=(3,))
        k.solid(L, 0.0, D - CW, name='bar')
    with k.fr(frame_out(bar, 'E')) as L:
        k.wall_d(L)
    oc = (bar[0], yard[1], bar[2], yard[3])
    frm = frame_in(oc, inner, CW, 0.0, 0.0)
    with k.fr(frm) as L:
        hinges = k.corridor_d(L)
        k.zone((0.0, -CW, k.F0), (L, 0.0, k.F0 + k.H - 0.2), cam=3.4, indoor=0.4)
        if inner == 'N':
            k.npc((hinges[3], -1.4, k.F0), look=-90, line='CH-7 naya hai, isliye sab yahan aana chahte hain.')
    with b.at((rect[2], (bar[1] + bar[3]) / 2, 0), 180):
        k.ext_roof(bar[2] - bar[0], D)
k.court_ground(yard, 'stone')
k.tree(15.0, -9.0, h=4.4, r=2.0)
k.tree(24.5, -2.0, h=4.0, r=1.8)
k.bench(19.5, -5.5, 0.0)
k.hedge(11.0, -12.6, 30.0, -11.9, h=0.6, colour='#4E7F3A')
with k.fr(frame_out(rect, 'E')):
    k.stoop(s_out(rect, 'E', yw), 2.5)

# the stair block on the north side
st = (-2.0, rect[3], 6.5, 22.0)
for side in 'WNE':
    with k.fr(frame_out(st, side)) as L:
        k.wall_d(L, jaali=(0, 1, 2) if side == 'N' else (1,))
        if side == 'N':
            k.solid(L, 0.0, st[3] - st[1], name='stair')
with b.at(((st[0] + st[2]) / 2, rect[3], 0), 270):
    k.ext_roof(st[3] - st[1], D)

# the covered walk from the west, with the name board at its foot
with k.fr(frame_out(rect, 'W')):
    s = s_out(rect, 'W', yw)
    k.porch_d(s, w=2.5, depth=12.5, steps=3, rails=True)
    gw = k.gate_pts(s, 12.5, 3, D + 1.5)
    k.npc((s + 2.6, -13.6, 0.0), look=-90, line='Yeh covered seedhi CH-7 ki pehchaan hai. Baarish mein bhi sukhe pahunchte ho.')
k.entrance(rect[0] - 14.5, yw)
with k.fr(frame_out(rect, 'S')):
    k.porch_d(s_out(rect, 'S', xs), w=2.4, depth=2.4, steps=3)
    gs = k.gate_pts(s_out(rect, 'S', xs), 2.4, 3, D + 1.5)

frm, hinges = k.doors[(0, 'E')]
with k.fr(frm):
    k.locked_door(hinges[0], -0.05, 0.0, colour='#7A4E3A', w=0.95)

k.walk('through', gw + [(court[0] + 1.6, court[1] + 1.8), (xs, court[1] + 1.8)] + gs[::-1])
k.walk('yard', [(40.0, -5.5), (30.0, -5.5), (12.0, yw), (court[2] + 4.0, yw), (court[2] - 1.5, yw), (court[2] - 1.5, court[3] - 1.8), (court[0] + 1.6, court[3] - 1.8), (court[0] + 1.6, yw)])
k.walk('around', [(-23.6, -24.6), (-8.6, -24.6), (-8.6, -28.1), (-2.1, -28.1), (-2.1, -24.6), (36.1, -24.6), (36.1, 13.6), (8.1, 13.6), (8.1, 23.6), (-3.6, 23.6), (-3.6, 13.6), (-23.6, 13.6), (-23.6, -2.0), (-37.4, -2.0), (-37.4, -9.0), (-23.6, -9.0), (-23.6, -24.6)])
k.finish(preview_cam=[((-70, -80, 60), (5, 0, 4))])
