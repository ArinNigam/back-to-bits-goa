"""DH-5: the large block of the D-side village, on its own wedge-shaped plot.

OSM gives only the outline (a trapezoid 77 x 64 m) and there is no ground footage, so the plan is a
guess in the family style: two long courtyards side by side with a double-loaded bar between them,
and the north bar run out to fill the wide end of the plot.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/dh_5.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('dh_5', style='d', seed=41)
b = k.b
D = 8.5
rect = (-19.5, -31.5, 38.5, 31.5)
cA = (-11.0, -23.0, 30.0, -4.25)
cB = (-11.0, 4.25, 30.0, 23.0)
yA = k.bay_centre(cA[1], cA[3], -13.6)
yB = k.bay_centre(cB[1], cB[3], 13.6)
k.ring_d(rect, [cA, cB], D, passages={'W': [(yA, 2.3), (yB, 2.3)], 'E': [(yA, 2.3)]},
         jaali={'S': (2, 14), 'N': (2, 14), 'E': (9,)})
k.court_d(cA, trees=4)
k.court_d(cB, trees=4)

# the north bar carries on to the wide end of the plot
ext = (-35.5, 23.0, -19.5, 31.5)
for side in 'SWN':
    with k.fr(frame_out(ext, side)) as L:
        k.wall_d(L, jaali=(1,) if side == 'W' else ())
        if side == 'S':
            k.solid(L, 0.0, D, name='ext')
with b.at((rect[0], (ext[1] + ext[3]) / 2, 0), 0):
    k.ext_roof(ext[2] - ext[0], D)

# Gateways. The lane to DH-6 on the south side is only 6 m wide, so nothing opens onto it: the two doors
# are on the west side, towards the road, and a long flight goes down the bank on the east.
with k.fr(frame_out(rect, 'W')):
    s = s_out(rect, 'W', yB)
    k.porch_d(s, w=2.3, depth=2.4, steps=4)
    gb = k.gate_pts(s, 2.4, 4, D + 1.5)
    k.npc((s - 2.6, -1.0, 0.0), look=-90, line='DH-5 sabse bada hai. Andar do courtyard hain, kho mat jaana.')
    k.porch_d(s_out(rect, 'W', yA), w=2.3, depth=2.4, steps=4, sign=False)
    ga = k.gate_pts(s_out(rect, 'W', yA), 2.4, 4, D + 1.5)
k.entrance(rect[0] - 4.5, yB)
with k.fr(frame_out(rect, 'E')):
    se = s_out(rect, 'E', yA)
    hw = 2.3 / 2 + 0.55
    k.porch_d(se, w=2.3, depth=2.4, steps=13, sign=False)
    ge = k.gate_pts(se, 2.4, 13, D + 1.5)
    # This flight comes down to the covered way of the D side (its roof starts 7.2 m from the wall). A tiled
    # roof follows the steps down from under the porch gable and laps over it, so the way in is dry; the kit
    # draws the porch roof without a collider, so it gets one here (the rain asks the physics what is overhead).
    b.collider_box((se, -1.5, 3.98), (hw + 0.6, 1.5, 0.1), name='porch_roof')
    b.col('#F2EBDA')
    b.roof(k.TILE, se - hw, -7.6, se + hw, -3.0, 1.5, pitch=22, overhang=0.6, kind='shed', name='stair_roof')
    # its posts stand beside the steps, half way down: nothing stands where the steps meet the covered way
    for sx in (-1, 1):
        px, py = se + sx * (hw + 0.25), -5.0
        b.col('#8E4A3C')
        b.box(k.PV, (px - 0.2, py - 0.2, k.ZB), (px + 0.2, py + 0.2, -0.1), skip='z')
        b.col('#9C5238')
        b.box(k.PV, (px - 0.14, py - 0.14, -0.1), (px + 0.14, py + 0.14, 2.77), skip='zZ')
        b.collider_box((px, py, -0.1), (0.2, 0.2, 2.9), name='post')

frm, hinges = k.doors[(0, 'S')]
with k.fr(frm):
    k.locked_door(hinges[3], -0.05, 0.0, colour='#7A4E3A', w=0.95)
frm, hinges = k.doors[(1, 'N')]
with k.fr(frm):
    k.npc((hinges[5], -1.4, k.F0), look=-90, line='Is courtyard mein signal nahi aata. Isliye padhai ho jaati hai.')

k.walk('south court', ga + [(cA[0] + 1.6, cA[1] + 2.0), (cA[2] - 1.6, cA[1] + 2.0), (cA[2] - 1.6, yA)] + ge[::-1])
k.walk('north court', gb + [(cB[0] + 1.6, cB[3] - 2.0), (cB[2] - 2.0, cB[3] - 2.0), (cB[2] - 2.0, cB[1] + 2.0), (cB[0] + 1.6, cB[1] + 2.0), (cB[0] + 1.6, yB)] + gb[::-1][1:])
k.walk('around', [(-21.1, -33.1), (40.1, -33.1), (40.1, -15.4), (47.4, -15.4), (47.4, -8.7), (40.1, -8.7), (40.1, 33.1), (-37.1, 33.1), (-37.1, 21.4), (-21.1, 21.4), (-21.1, 15.2), (-24.9, 15.2), (-24.9, 8.9), (-21.1, 8.9), (-21.1, -8.9), (-24.9, -8.9), (-24.9, -15.2), (-21.1, -15.2), (-21.1, -33.1)])
k.finish(preview_cam=[((-80, -90, 70), (5, 0, 4))])
