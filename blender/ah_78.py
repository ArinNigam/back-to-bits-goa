"""AH-7 (copy: AH-8) and AH-9: the A-side hostels that are not built from the AH-2 model.

They follow the plan the owner described for the A and C side: a long cream block of three floors round
ONE open courtyard, a washroom tower at every corner (high louvres, black tanks), a stair hall in the
middle of each end wing, the entrance in a long wing with the common room on the left of the path and the
badminton court on the right. Drawn lean: these blocks have no interior in the game and several are in
view at once from the lawns.

OSM draws a strip between two holes for AH-7 and AH-8, as it does for AH-2, where there is none. The aerial
photo (research/refs/hostels/aerial_a_side_2009ish.jpg) and the 2026 satellite picture show one courtyard,
in AH-7 with the common room left of the middle and the court right of it. AH-9 is a plain 70 x 33 m
rectangle in OSM; the satellite shows something low and pale across its middle, taken for the common room.
Guesses: the stair halls' size and place (as in AH-2), the exact places in the courtyard, all of AH-9's
inside. AH-7 and AH-8 have the long covered porch on their south side that OSM shows reaching towards the
covered walkway.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/ah_78.py
writes public/models/ah_78.glb and public/models/ah_9.glb.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from hostel_common import *


def build(name, rect, court, hall, seed, porch_depth, north_gate, lines):
    """hall: (from, to) in x of the entrance hall through the south wing."""
    k = Kit(name, style='a', seed=seed)
    b, CW = k.b, k.CW
    x0, y0, x1, y1 = rect
    cx0, cy0, cx1, cy1 = court
    xh, hw = (hall[0] + hall[1]) / 2, hall[1] - hall[0]
    yl = cy0 - CW / 2                  # centre line of the south corridor
    xm, ym = (cx0 + cx1) / 2, (cy0 + cy1) / 2
    px = xh + 2.3                      # the path from the entrance hall, between the common room and the court
    # corridors along the two long wings; the end wings turn their rooms to the courtyard, the stairs in their middle
    k.ring_a(rect, court, {
        'S': {'balc': 'alt', 'pas': [(xh, hw)]},
        'N': {'balc': 'alt', 'pas': [(north_gate, 2.6)], 'gaps': [(px - 1.2, px + 1.2)]},
        'W': {'inn': 'win', 'stair': ym},
        'E': {'inn': 'win', 'stair': ym},
    }, towers=('sw', 'nw', 'se', 'ne'), wash=True)

    # one open courtyard: the common room on the left of the path, the badminton court on the right
    k.court_ground(court, 'grass')
    k.common_room(px - 10.4, ym - 3.6, px - 1.6, ym + 3.6, door='E')
    k.net_court(px + 10.3, ym, ang=0.0)
    k.path((hall[0], cy0, hall[1], cy0 + 1.6), (px - 1.1, cy0 + 1.6, px + 1.1, cy1), (px + 1.1, cy1 - 1.9, north_gate + 1.1, cy1 - 0.3))
    k.clothes_line(cx0 + 2.6, cy0 + 2.0, cx0 + 2.6, cy1 - 2.0, n=7)
    k.clothes_line(cx0 + 4.0, cy0 + 2.0, cx0 + 4.0, cy1 - 2.0, n=6)
    k.tree(cx0 + 8.6, cy1 - 3.6, h=5.0, r=2.3, kind='shade')
    k.tree(cx0 + 8.2, cy0 + 3.6, h=4.4, r=2.0, kind='shade')
    k.bench(px + 10.3, cy1 - 3.0, 180.0)

    # the long covered porch on the south side, and a small one on the north
    with k.fr(frame_out(rect, 'S')):
        s = s_out(rect, 'S', xh)
        k.porch_a(s, w=hw + 0.5, depth=porch_depth, steps=2)
        gs = k.gate_pts(s, porch_depth, 2, (cy0 - y0) - CW / 2)
        k.npc((s - 1.5, -porch_depth + 1.2, k.F0), look=-90, line=lines[0])
        k.npc((s + 1.4, -1.6, k.F0), look=-60, line=lines[1])
    k.entrance(xh, y0 - porch_depth - 1.5)
    with k.fr(frame_out(rect, 'N')):
        s = s_out(rect, 'N', north_gate)
        k.porch_a(s, w=3.4, depth=2.2, steps=2, sign=True)
        gn = k.gate_pts(s, 2.2, 2, (y1 - cy1) + 1.5)
    # a room door on the ground floor that can be tried (the copies only show the painted one)
    frm, hinges = k.doors['S']
    with k.fr(frm):
        k.locked_door(hinges[2], -0.05, 0.0, w=0.9)
    in_ = gs + [(xh + 1.2, yl), (xh + 1.2, cy0 + 1.4)]
    k.walk('through', in_ + [(px, cy0 + 2.6), (px, cy1 - 1.2), (north_gate, cy1 - 1.2)] + gn[::-1])
    k.walk('courtyard', in_ + [(cx0 + 5.6, cy0 + 1.4), (cx0 + 5.6, cy1 - 1.3), (cx1 - 3.0, cy1 - 1.3), (cx1 - 3.0, cy0 + 1.4), (px, cy0 + 1.4), (px, cy1 + CW / 2)])
    # all the way round, outside the towers, stepping out past the two porches
    bx0, by0, bx1, by1 = x0 - 3.6, y0 - 3.4, x1 + 3.6, y1 + 3.4
    hp, far = (hw + 0.5) / 2 + 1.6, y0 - porch_depth - 2.4
    k.walk('around', [(bx0, by0), (xh - hp, by0), (xh - hp, far), (xh + hp, far), (xh + hp, by0), (bx1, by0), (bx1, by1),
                      (north_gate + 3.3, by1), (north_gate + 3.3, y1 + 4.9), (north_gate - 3.3, y1 + 4.9), (north_gate - 3.3, by1), (bx0, by1), (bx0, by0)])
    k.finish(preview_cam=[((-46, -52, 58), (0, 0, 2)), ((px, -2, 5), (-25, 6, 4))])


# AH-7 / AH-8: body 63 x 33.8 m, set 3.4 m north of the middle of the OSM outline (the porch is in the outline)
build('ah_78', (-31.5, -13.5, 31.5, 20.3), (-25.9, -7.0, 23.0, 13.4), (-7.7, -2.85), seed=71, porch_depth=8.2, north_gate=12.0,
      lines=('Mess ka raasta is covered walkway se seedha hai.', 'Yahan ke wingies raat bhar jaagte hain. Subah koi nahi milega.'))
# AH-9: 65.8 x 29 m between the towers
build('ah_9', (-32.9, -14.5, 32.9, 14.5), (-27.0, -8.1, 25.4, 8.1), (-8.5, -3.65), seed=79, porch_depth=3.4, north_gate=12.0,
      lines=('AH-9 sabse kone mein hai. Shaanti chahiye toh yahin aao.', 'Cycle bahar lagana, andar jagah nahi hai.'))
