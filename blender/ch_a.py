"""CH-1 (copies: CH-4, CH-5): the large C-side hostel, two courtyards in two blocks that step past each other.

OSM shows all three with the same handedness: a west block set 9 m south of the east block, each round
its own courtyard, towers on the outer corners. No photo is tied to their walls; the aerial footage shows
the C side in the cream-and-terracotta family of the A side, so that kit is reused (see ch_b.py). The door
is on the south side of the west block; a passage through the middle joins the two courtyards and a
second door leaves the east block on the north. The wing between the courtyards is real: OSM and the 2026 satellite
picture both show two rings. Corner towers are washroom towers and the two outer end wings have a stair hall
in their middle, as the owner described for the A and C side (size and place as in AH-2, a guess here).

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/ch_a.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('ch_a', style='a', seed=37)
b, CW = k.b, k.CW
XM = 1.0
rL = (-34.0, -23.0, XM, 14.0)
cA = (-26.5, -13.0, -5.0, 5.5)
rR = (XM, -14.0, 34.0, 23.0)
cB = (5.0, -6.5, 26.5, 12.5)
GX, NX, TS, TO = -8.0, 15.0, (6.5, 6.5), (1.5, 1.5)
k.ring_a(rL, cA, {
    'S': {'balc': 'alt', 'pas': [(GX, 2.6)]},
    'N': {'balc': 'alt'},
    'W': {'inn': 'win', 'stair': (cA[1] + cA[3]) / 2},
    'E': {'run': (-18.0, -14.0), 'pas': [(0.0, 2.6)]},
}, towers=('sw', 'nw', 'se'), tsize=TS, tout=TO, wash=True)
west_doors = dict(k.doors)
k.ring_a(rR, cB, {
    'S': {'balc': 'alt'},
    'N': {'balc': 'alt', 'pas': [(NX, 2.6)]},
    'E': {'inn': 'win', 'stair': (cB[1] + cB[3]) / 2},
    'W': {'run': (14.0, 18.0), 'inn': 'win', 'pas': [(0.0, 2.6)], 'ibalc': ()},
}, towers=('se', 'ne', 'nw'), tsize=TS, tout=TO, wash=True)
with k.fr(frame_in(cB, 'W', 0.0, CW, CW)):
    k.stoop(s_in(cB, 'W', 0.0, 0.0, CW, CW), 2.6)

# west courtyard: bare earth, the volleyball net, banana plants; east courtyard: grass and the badminton court
k.court_ground(cA, 'earth')
k.net_court((cA[0] + cA[2]) / 2 + 0.3, (cA[1] + cA[3]) / 2 + 2.6, half_w=4.5, half_l=9.0, ang=0.0, slab=None, kind='volleyball')
for (px, py) in ((cA[0] + 1.6, cA[1] + 1.8), (cA[0] + 2.2, cA[3] - 1.6), (cA[2] - 1.8, cA[3] - 1.7), (cA[0] + 6.0, cA[1] + 1.5), (cA[2] - 4.5, cA[1] + 1.6)):
    k.banana(px, py)
k.clothes_line(cA[0] + 9.0, cA[1] + 2.6, cA[2] - 6.5, cA[1] + 2.6, n=6)
k.court_ground(cB, 'grass')
k.net_court((cB[0] + cB[2]) / 2 + 0.4, (cB[1] + cB[3]) / 2 - 1.5, ang=0.0)
k.tree(cB[0] + 3.2, cB[3] - 3.2, h=4.8, r=2.2, kind='shade')
k.tree(cB[2] - 3.0, cB[3] - 3.0, h=4.2, r=1.9, kind='shade')
k.bench(cB[0] + 8.0, cB[3] - 1.6, 180.0)

with k.fr(frame_out(rL, 'S')):
    s = s_out(rL, 'S', GX)
    k.porch_a(s, w=4.9, depth=3.2, steps=2)
    gs = k.gate_pts(s, 3.2, 2, (cA[1] - rL[1]) + 1.5)
    k.npc((s - 1.6, -1.5, k.F0), look=-90, line='C side mein swagat hai. Mess paas hai, class door.')
k.entrance(GX, rL[1] - 4.8)
with k.fr(frame_out(rR, 'N')):
    s = s_out(rR, 'N', NX)
    k.porch_a(s, w=3.6, depth=2.2, steps=5)
    gn = k.gate_pts(s, 2.2, 5, (rR[3] - cB[3]) + 1.5)
frm, hinges = west_doors['N']
with k.fr(frm):
    k.locked_door(hinges[3], -0.05, 0.0, w=0.9)
    k.npc((hinges[5], -1.3, k.F0), look=-90, line='Do courtyard hain. Naye log hamesha galat wale mein pahunchte hain.')
k.walk('through', gs + [(GX, cA[1] + 1.4), (cA[2] - 1.4, cA[1] + 1.4), (cA[2] - 1.4, 0.0), (cB[0] + 1.6, 0.0), (cB[0] + 1.6, cB[3] - 1.4), (NX, cB[3] - 1.4)] + gn[::-1])
k.walk('around', [(-37.1, -26.1), (-11.8, -26.1), (-11.8, -28.6), (-4.2, -28.6), (-4.2, -26.1), (4.1, -26.1), (4.1, -17.1), (37.1, -17.1), (37.1, 26.1), (18.4, 26.1), (18.4, 28.6), (11.6, 28.6), (11.6, 26.1), (-2.1, 26.1), (-2.1, 17.1), (-37.1, 17.1), (-37.1, -26.1)])
k.finish(preview_cam=[((-70, -80, 60), (0, 0, 4))])
