"""Smallest complete hero model: one room with a door, windows, a tiled roof, steps, a railing, a fan,
a sign, an interior zone and a spawn point. Copy the patterns from here.

    caffeinate -dimsu /Applications/Blender.app/Contents/MacOS/Blender -b --python blender/example_room.py

To see it in the game, add src/heroes/_example.hero.json:
    { "id": "_example", "glb": "models/_example.glb", "x": 26, "z": 36, "angle": 30, "vars": { "name": "AH-2" } }
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgr import *
reset()
b = Builder('_example')
P = b.mat('plaster_cream', 'cream_ah'); T = b.mat('rooftile_orange', 'tile_orange', two_sided=True)
F = b.mat('stone_floor', 'stone_dark', rough=0.4); W = b.mat('wood_door', 'door_wood'); G = b.mat('glass_pane', 'glass', alpha=0.3, two_sided=True)
M = b.mat('metal_fan', 'white'); R = b.mat('metal_rail', 'rail_green'); E = b.mat('emit_tube', 'tube', emit=2.0)
b.slab(F, -4, -3, 4, 3, 0.25, 0.45)
b.wall(P, (-4, -3), (4, -3), 0.45, 3.45, openings=[dict(s=3.0, w=1.0, z0=0, z1=2.1, kind='door'), dict(s=5.5, w=1.2, z0=0.9, z1=2.1, kind='window')])
b.wall(P, (4, -3), (4, 3), 0.45, 3.45)
b.wall(P, (4, 3), (-4, 3), 0.45, 3.45, openings=[dict(s=2.0, w=1.6, z0=0.9, z1=2.2, kind='window')])
b.wall(P, (-4, 3), (-4, -3), 0.45, 3.45)
b.door('front', (-1.0, -3), 0.45, 1.0, 2.1, 0, W, auto=False, label='Open the door')
b.roof(T, -4, -3, 4, 3, 3.45, pitch=24, kind='hip')
top = b.stairs(F, (-7, -3.6, 0.0), 0, 1.4, 0.45, 3)
b.rail(R, [(-7, -4.4, 0), (-6.16, -4.4, 0.45), (-4.5, -4.4, 0.45)], 1.0)
with b.obj('INT_room'):
    b.fan('f1', (0, 0, 3.45), M, M)
    b.box(E, (-0.6, 2.85, 2.6), (0.6, 2.88, 2.68))
    b.zone('room', (-4, -3, 0.45), (4, 3, 3.45), cam=0, label='Test room')
    b.light('tube', (0, 2.5, 2.6), power=10)
b.sign('name', (0, -3.13, 2.75), -90, 'HOSTEL|{name}', 1.6, 0.6, bg='#35BA88', fg='#ffffff')
b.spawn('player', (0, 1, 0.5), look=-90)
b.finish()
b.export(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models', '_example.glb'))
preview(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tmp', '_example_preview.png'), cam=(14, -16, 10), look=(0, 0, 1.5))
