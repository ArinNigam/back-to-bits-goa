"""CH-2 (copy: CH-3): the small C-side hostel, one courtyard.

No photo is tied to these blocks; the aerial footage shows the C side in the same cream-and-terracotta
family as the A side (tile roofs between flat-topped white towers, bare-earth courtyards with a
volleyball net and banana plants), so the kit of the A side is reused on the OSM outline: 49.6 x 26.4 m
between four corner towers, a 30 x 15 m courtyard, the door on the south side where the covered
footway arrives. Nothing stands across the courtyard (one open yard on the 2026 satellite picture). Corner
towers are washroom towers, and each end wing has a stair hall, as the owner described for the A and C side.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/ch_b.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('ch_b', style='a', seed=23)
b, CW = k.b, k.CW
rect = (-24.8, -13.2, 24.8, 13.2)
court = (-15.2, -7.4, 15.2, 7.4)
GX = -4.5
k.ring_a(rect, court, {
    'S': {'balc': 'alt', 'pas': [(GX, 2.6)]},
    'N': {'balc': 'alt'},
    'W': {'inn': 'win', 'stair': 0.0},
    'E': {'inn': 'win', 'pas': [(0.0, 2.6)], 'stair': 3.4},          # beside the east gateway, which takes the middle
}, towers=('sw', 'se', 'ne', 'nw'), tsize=(6.2, 6.0), tout=(1.4, 1.4), wash=True)
with k.fr(frame_in(court, 'E', 0.0, CW, CW)):
    k.stoop(s_in(court, 'E', 0.0, 0.0, CW, CW), 2.6)

k.court_ground(court, 'earth')
k.net_court(1.5, 0.0, half_w=4.5, half_l=9.0, ang=0.0, slab=None, kind='volleyball')
for (px, py) in ((-13.6, 5.6), (-12.4, -5.4), (12.4, 6.0), (13.0, -5.8), (-12.9, 2.9)):
    k.banana(px, py)
k.clothes_line(-11.0, -6.2, -11.0, 6.2, n=6)

with k.fr(frame_out(rect, 'S')):
    s = s_out(rect, 'S', GX)
    k.porch_a(s, w=4.6, depth=3.0, steps=2)
    gs = k.gate_pts(s, 3.0, 2, (court[1] - rect[1]) + 1.5)
    k.npc((s + 1.5, -1.4, k.F0), look=-90, line='C side ka chhota hostel. Sab ek doosre ko jaante hain.')
k.entrance(GX, rect[1] - 4.5)
with k.fr(frame_out(rect, 'E')):
    s = s_out(rect, 'E', 0.0)
    k.porch_a(s, w=3.4, depth=2.0, steps=5, sign=False)
    ge = k.gate_pts(s, 2.0, 5, (rect[2] - court[2]) + 1.5)
frm, hinges = k.doors['N']
with k.fr(frm):
    k.locked_door(hinges[3], -0.05, 0.0, w=0.9)
    k.npc((hinges[6], -1.3, k.F0), look=-90, line='Shaam ko yahan volleyball hota hai. Aa jaana.')
k.walk('through', gs + [(GX, court[1] + 1.2), (-9.0, court[1] + 1.2), (-9.0, court[3] - 1.2), (11.5, court[3] - 1.2), (11.5, 0.0)] + ge[::-1])
k.walk('around', [(-27.8, -16.2), (-8.1, -16.2), (-8.1, -19.9), (-0.9, -19.9), (-0.9, -16.2), (27.8, -16.2), (27.8, -3.0), (31.5, -3.0), (31.5, 3.0), (27.8, 3.0), (27.8, 16.2), (-27.8, 16.2), (-27.8, -16.2)])
k.finish(preview_cam=[((-50, -60, 45), (0, 0, 4))])
