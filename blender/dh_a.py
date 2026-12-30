"""DH-1 (copies: DH-2, DH-3, DH-4): one block of the newer hostel village on the D side.

OSM draws the four as touching rectangles (a 2 x 2 grid, 62 m by 41 m apart); the aerial shows rings
of three-storey bars with narrow lanes between them, so the ring is 57 x 34 m and the lanes are
5 to 7 m wide. Brick ground floor, cream floors above, red hipped roof with a raised roof on each
corner, a stone courtyard with frangipani trees. Gateways on the north side and at the west end.

The owner's correction (an alumnus): an open centre lane runs straight from the D-Mess door to the end of
the D-Spine, with DH-3 and DH-2, then DH-4 and DH-1 beside it. The two rows therefore stand only 6 m apart
and nothing may reach into the lane: the north gateway has a shallow landing against the wall and its two
flights run sideways along the wall instead of straight out. For DH-3 and DH-4 that landing is on the lane
(their floor is 1.6 m above it); for DH-1 and DH-2 it is on the covered way behind them.

The covered way of the D side passes each gateway (src/plugins/walkways): 3.0 m from the north wall and 6.7 m
from the west wall, with eaves 1.95 m wide. So that nobody steps into the rain between it and the door, the
porch roofs reach it: lean-to wings over the two side flights of the north gateway (no further than 1.6 m
from the wall, the lane stays open), and the west porch roof carries on over its steps on two more posts.
These roofs have colliders: the rain and the test both ask the physics what is overhead.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/dh_a.py
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *

k = Kit('dh_a', style='d', seed=11)
b = k.b
D = 8.5
rect = (-28.5, -17.0, 28.5, 17.0)
court = (rect[0] + D, rect[1] + D, rect[2] - D, rect[3] - D)
xn = k.bay_centre(court[0], court[2], 0.0)
GW = 2.5
ZT = 3.9          # eaves of the kit's gateway porch (Kit.porch_d)
WX = 4.8          # how far the roof of the west porch reaches from the wall (its eaves 0.6 m more)


def porch_cover(s, hw, depth):
    """The kit draws the porch roof without a collider. Give it one: it is a roof for the rain as well."""
    b.collider_box((s, -depth / 2 - 0.3, ZT + 0.08), (hw + 0.6, depth / 2 + 0.3, 0.1), name='porch_roof')


k.ring_d(rect, [court], D, passages={'N': [(xn, GW)], 'W': [(0.0, GW)]},
         jaali={'S': (8,), 'N': (3, 13)})
k.court_d(court, trees=4)

# gateways: the north one is the main door. Its landing is 1.3 m deep and the two flights go down sideways,
# along the wall, so that nothing stands in the lane. Ten risers: enough for the two blocks whose floor is
# 1.6 m above the lane; elsewhere the lower treads sink into the ground.
ND, NSTEPS, NRISE, NRUN = 1.3, 10, 0.166, 0.30
with k.fr(frame_out(rect, 'N')):
    s = s_out(rect, 'N', xn)
    hw = GW / 2 + 0.55
    k.porch_d(s, w=GW, depth=ND, steps=0)
    for sx in (-1, 1):
        with b.at((s + sx * hw, -ND / 2, 0), 90 * sx):
            k.steps(0.0, ND, NSTEPS, y0=0.0, rise=NRISE, run=NRUN, colour='#8E4A3C', name='steps_n')
    # brick parapet across the front of the landing, between the two posts
    b.col('#8E4A3C')
    b.box(k.PV, (s - hw + 0.4, -ND, k.F0), (s + hw - 0.4, -ND + 0.14, k.F0 + 0.92), skip='z')
    b.col('#8C8478')
    b.box(k.SV, (s - hw + 0.36, -ND - 0.03, k.F0 + 0.92), (s + hw - 0.36, -ND + 0.17, k.F0 + 0.98))
    b.collider_box((s, -ND + 0.07, k.F0 + 0.5), (hw - 0.4, 0.09, 0.5), name='parapet')
    porch_cover(s, hw, ND)
    # a lean-to wing over each flight, from the porch roof to a little past the foot of the steps
    for sx in (-1, 1):
        xa, xb = s + sx * (hw + 0.9), s + sx * (hw + NSTEPS * NRUN + 0.9)
        b.col('#F2EBDA')
        b.roof(k.TILE, min(xa, xb), -ND, max(xa, xb), -0.3, 3.0, pitch=15, overhang=0.3, kind='shed', name='wing')
    foot = hw + NSTEPS * NRUN
    gn = [k.pt(s + foot + 1.0, -ND / 2), k.pt(s + hw - 0.3, -0.5), k.pt(s, -0.5), k.pt(s, D + 1.5)]
    k.npc((s - 0.95, -0.9, k.F0), look=-90, line='DH ka gate yahi hai. Andar sirf DH wale.')
k.entrance(xn, rect[3] + 2.6)
# the west gateway opens on a lane 5 m wide (DH-2, DH-3), so it is shallow too
with k.fr(frame_out(rect, 'W')):
    sw = s_out(rect, 'W', 0.0)
    hw = GW / 2 + 0.55
    k.porch_d(sw, w=GW, depth=1.2, steps=5, sign=False)
    gw = k.gate_pts(sw, 1.2, 5, D + 1.5)
    porch_cover(sw, hw, 1.2)
    # the same gable carries on from the porch's eaves over the steps to the covered way; the name board
    # moves to its outer gable, where it shows above the roof of the covered way
    b.col('#F2EBDA')
    b.roof(k.TILE, sw - hw, -WX, sw + hw, -2.4, ZT, pitch=30, overhang=0.6, kind='gable', ridge='y', gable=k.PV, name='porch_roof')
    k.hq(k.VX, sw - hw, -WX, sw + hw, -1.8, ZT - 0.06, up=False)
    for sx in (-1, 1):
        px, py = sw + sx * (hw - 0.2), -WX + 0.2
        b.col('#8E4A3C')
        b.box(k.PV, (px - 0.2, py - 0.2, k.ZB), (px + 0.2, py + 0.2, k.F0), skip='z')
        b.col('#9C5238')
        b.box(k.PV, (px - 0.14, py - 0.14, k.F0), (px + 0.14, py + 0.14, ZT), skip='zZ')
        b.collider_box((px, py, 1.4), (0.2, 0.2, 2.5), name='post')
    b.sign(k.uid('name'), (sw, -WX - 0.03, ZT + 0.5), -90, 'HOSTEL|{name}', 1.5, 0.56, bg='#2FA877', fg='#ffffff', border='#ffffff')
    k.npc((sw - 2.6, -1.0, 0.0), look=-90, line='D side door hai, par raat ko yahan sabse zyada shanti hai.')

# one room door that can be tried (a real leaf on DH-1 only; the copies show the painted door behind it)
frm, hinges = k.doors[(0, 'N')]
with k.fr(frm):
    k.locked_door(hinges[4], -0.05, 0.0, colour='#7A4E3A', w=0.95)
    k.npc((hinges[8], -1.4, k.F0), look=-90, line='Courtyard mein champa ke ped hain. Exam time pe yahin baithte hain.')

k.walk('through', gn + [(xn, 4.0), (-17.0, 4.0), (-17.0, 0.0)] + gw[::-1])
# all the way round, stepping out past the two flights of steps; on the west side between the foot of the steps
# (31.3 m) and the posts of the porch (32.9 m): beyond the posts DH-2 and DH-3 have the neighbour's wall at 33.85 m
k.walk('around', [(-30.1, -18.6), (30.1, -18.6), (30.1, 19.5), (-30.1, 19.5), (-30.1, 3.2), (-32.1, 3.2), (-32.1, -3.2), (-30.1, -3.2), (-30.1, -18.6)])
k.finish(preview_cam=[((-60, -70, 55), (0, 0, 4))])
