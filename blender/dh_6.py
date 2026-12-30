"""DH-6: the last block of the D-side village, on a plot with a slanted south edge.

OSM gives only the outline (58 x 57 m with the south side cut at an angle); no ground footage. The plan
is a guess in the family style: one large courtyard ring along the north of the plot and a short wing
running south down the long west edge, with a paved yard in the corner between them.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/dh_6.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('dh_6', style='d', seed=53)
b = k.b
D = 8.5
rect = (-29.0, -11.5, 29.0, 28.5)
court = (rect[0] + D, rect[1] + D, rect[2] - D, rect[3] - D)
ye = k.bay_centre(court[1], court[3], 8.5)
xs = k.bay_centre(court[0], court[2], 1.7)
xn = k.bay_centre(court[0], court[2], -7.0)
k.ring_d(rect, [court], D, passages={'E': [(ye, 2.4)], 'S': [(xs, 2.5)], 'N': [(xn, 2.4)]}, jaali={'N': (4, 12), 'W': (5,)})
k.court_d(court, trees=5)

ext = (-29.0, -26.0, -20.5, -11.5)
for side in 'WSE':
    with k.fr(frame_out(ext, side)) as L:
        k.wall_d(L, jaali=(1,) if side == 'S' else ())
        if side == 'S':
            k.solid(L, 0.0, ext[3] - ext[1], name='ext')
with b.at(((ext[0] + ext[2]) / 2, rect[1], 0), 90):
    k.ext_roof(ext[3] - ext[1], D)

with k.fr(frame_out(rect, 'E')):
    s = s_out(rect, 'E', ye)
    k.porch_d(s, w=2.4, depth=2.6, steps=5)
    ge = k.gate_pts(s, 2.6, 5, D + 1.5)
    k.npc((s + 2.6, -1.0, 0.0), look=-90, line='DH-6 last wala hostel hai. Iske aage sirf jungle.')
k.entrance(rect[2] + 4.0, ye)
with k.fr(frame_out(rect, 'S')):
    k.porch_d(s_out(rect, 'S', xs), w=2.5, depth=2.4, steps=4)
    gs = k.gate_pts(s_out(rect, 'S', xs), 2.4, 4, D + 1.5)

# The north gateway faces the covered way of the D side, which passes 7.2 m from this wall and 2.2 m below
# the floor (the owner: one covered way links all the D hostels). Twelve steps go down to it under a tiled
# roof that follows them from the porch gable and laps over the roof of the covered way.
NS = 12
with k.fr(frame_out(rect, 'N')):
    sn = s_out(rect, 'N', xn)
    hw = 2.4 / 2 + 0.55
    k.porch_d(sn, w=2.4, depth=1.2, steps=NS)
    gn = k.gate_pts(sn, 1.2, NS, D + 1.5)
    b.collider_box((sn, -0.9, 3.98), (hw + 0.6, 0.9, 0.1), name='porch_roof')
    b.col('#F2EBDA')
    b.roof(k.TILE, sn - hw, -5.4, sn + hw, -1.8, 1.66, pitch=24, overhang=0.6, kind='shed', name='stair_roof')
    # its posts stand beside the steps, half way down: nothing stands where the steps meet the covered way
    for sx in (-1, 1):
        px, py = sn + sx * (hw + 0.25), -3.4
        b.col('#8E4A3C')
        b.box(k.PV, (px - 0.2, py - 0.2, k.ZB), (px + 0.2, py + 0.2, 0.12), skip='z')
        b.col('#9C5238')
        b.box(k.PV, (px - 0.14, py - 0.14, 0.12), (px + 0.14, py + 0.14, 2.8), skip='zZ')
        b.collider_box((px, py, 0.0), (0.2, 0.2, 2.8), name='post')

frm, hinges = k.doors[(0, 'E')]
with k.fr(frm):
    k.locked_door(hinges[1], -0.05, 0.0, colour='#7A4E3A', w=0.95)
frm, hinges = k.doors[(0, 'N')]
with k.fr(frm):
    k.npc((hinges[6], -1.4, k.F0), look=-90, line='Subah yahan mor aate hain. Sach mein.')

k.walk('through', ge + [(court[2] - 2.0, court[3] - 2.0), (court[0] + 2.0, court[3] - 2.0), (court[0] + 2.0, court[1] + 2.0), (xs, court[1] + 2.0)] + gs[::-1])
k.walk('north gate', gn + [(xn, court[3] - 2.0), (court[2] - 2.0, court[3] - 2.0)])
k.walk('around', [(-30.6, -27.6), (-18.9, -27.6), (-18.9, -13.1), (-1.4, -13.1), (-1.4, -16.9), (4.8, -16.9), (4.8, -13.1), (30.6, -13.1), (30.6, 5.4), (34.9, 5.4), (34.9, 11.6), (30.6, 11.6), (30.6, 30.1), (xn + 3.4, 30.1), (xn + 3.4, 35.3), (xn - 3.4, 35.3), (xn - 3.4, 30.1), (-30.6, 30.1), (-30.6, -27.6)])
k.finish(preview_cam=[((-70, -80, 60), (0, 5, 4))])
