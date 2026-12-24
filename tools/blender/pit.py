"""
The roadside pit: a small repair stop a car drives through beside its lane, for the places where the big
garage (garage.py) does not fit. Nothing stands on its street side, so a car can come in at any angle and speed.

  blender --background --factory-startup --python tools/blender/pit.py -- [--preview DIR]

The lot is 34 m by 10 m, its front (+z) on the street, the traffic beside it going to +x. A roof of 17 m by 8.4 m
hangs over the lane (z -3.4 to 5) from a shallow workshop behind it. The signs on top of both ends stand square to
the traffic. On a slope the game tilts the whole of it with the road (`slope` in the layout's LOTS).
"""

import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'places_kit.py'), encoding='utf-8').read(), 'places_kit.py', 'exec'))

WALL = paint(0xb9bec2, 'metal', tile=6)
SHUTTER = paint(0x9aa0a4, 'shutter')
DADO = paint(0x2d3f56)
DARK = paint(0x1d1f23)
STEEL = paint(0x6c747c)
YELLOW = paint(0xe6b41c)
WHITE = paint(0xd8d8cc)
TRIM = paint(0xff5a1e, glow=True)
LAMP = paint(0xfff0d0, glow=True)
SIGN = mat('sign-garage', 0xffffff, 'sign:garage', emissive=True)

HX = 8.5
BACK, WALL_Z, FRONT = -5.0, -3.5, 4.6
UNDER, TOP = 4.6, 5.1

# The yard reaches a meter under the ground all round, so that no edge of it hangs free on a hillside.
sheet('apron', paint(0x7e7f82, 'concrete', tile=5), -17, -5, 17, 5.3, 0.05)
sheet('floor', paint(0x84898a, 'concrete'), -HX, WALL_Z, HX, 5.0, 0.07)

# The workshop behind: a wall with an open middle, a shutter on either side.
box('back', WALL, 0, -1.0, BACK + 0.1, 2 * HX, UNDER + 1.0, 0.2)
for s in (-1, 1):
    box('end', WALL, s * (HX - 0.1), -1.0, (BACK + WALL_Z) / 2, 0.2, UNDER + 1.0, WALL_Z - BACK)
    box('front', WALL, s * 6.4, 0, WALL_Z, 4.2, UNDER, 0.16)
    box('front-dado', DADO, s * 6.4, 0, WALL_Z + 0.1, 4.2, 0.5, 0.05)
    poly('shutter', SHUTTER, [[(s * 6.4 - 1.6, 0.5, WALL_Z + 0.1), (s * 6.4 + 1.6, 0.5, WALL_Z + 0.1), (s * 6.4 + 1.6, 3.3, WALL_Z + 0.1), (s * 6.4 - 1.6, 3.3, WALL_Z + 0.1)]])
    box('jamb', YELLOW, s * 4.2, 0, WALL_Z + 0.05, 0.3, UNDER, 0.34)
    for k in range(4):
        box('jamb-band', DARK, s * 4.2, 0.35 + k * 0.8, WALL_Z + 0.05, 0.33, 0.38, 0.37)

# The roof hangs from two frames behind.
box('roof', DARK, 0, UNDER, (BACK + FRONT) / 2, 2 * HX + 0.3, TOP - UNDER, FRONT - BACK, bottom=True)
for x in (-HX + 0.6, -2.9, 2.9, HX - 0.6):
    box('rib', STEEL, x, UNDER - 0.22, (WALL_Z + FRONT) / 2, 0.18, 0.22, FRONT - WALL_Z, bottom=True)
    beam('brace', STEEL, (x, 3.1, WALL_Z + 0.1), (x, UNDER - 0.1, WALL_Z + 1.9), 0.14)
for z in (-1.4, 2.6):
    for x in (-5.6, 0, 5.6):
        tube_lamp(x, UNDER - 0.12, z, 2.0, 'x')
for y in (UNDER + 0.03, TOP - 0.03):
    beam('trim', TRIM, (-HX - 0.17, y, FRONT + 0.02), (HX + 0.17, y, FRONT + 0.02), 0.09)
    for s in (-1, 1):
        beam('trim', TRIM, (s * (HX + 0.17), y, BACK), (s * (HX + 0.17), y, FRONT), 0.09)

# The signs: one at each end square to the traffic, one along the street.
for s in (-1, 1):
    x = s * (HX - 0.1)
    box('sign-box', DARK, x, TOP, 0.6, 0.3, 2.0, 7.6)
    fx = x + s * 0.17
    f = [(fx, TOP + 0.12, 4.3), (fx, TOP + 0.12, -3.1), (fx, TOP + 1.9, -3.1), (fx, TOP + 1.9, 4.3)]
    poly('sign-end', SIGN, [f if s > 0 else f[::-1]])
box('sign-back', DARK, 0, TOP, FRONT - 0.35, 7.4, 1.9, 0.24)
poly('sign-street', SIGN, [[(-3.6, TOP + 0.06, FRONT - 0.2), (3.6, TOP + 0.06, FRONT - 0.2), (3.6, TOP + 1.84, FRONT - 0.2), (-3.6, TOP + 1.84, FRONT - 0.2)]])

# The lane: hatching at its back, arrows both ways in, tire marks.
sheet('lane-line', YELLOW, -HX, WALL_Z + 0.7, HX, WALL_Z + 0.86, 0.085)
for i in range(3):
    x = -6 + i * 6
    poly('arrow', WHITE, [[(x - 1.2, 0.085, 1.42), (x, 0.085, 1.42), (x, 0.085, 1.18), (x - 1.2, 0.085, 1.18)], [(x, 0.085, 1.75), (x + 0.9, 0.085, 1.3), (x, 0.085, 0.85)]])
for z in (0.45, 2.05):
    sheet('tire-mark', paint(0x3a3c3d), -11, z, 11, z + 0.22, 0.08)
for s in (-1, 1):
    for i in range(4):
        x = s * (10 + i * 1.7)
        poly('chevron', YELLOW, [[(x - 0.2, 0.06, -4.6), (x + 0.2, 0.06, -4.6), (x + 1.0 * s + 0.2, 0.06, -3.0), (x + 1.0 * s - 0.2, 0.06, -3.0)]])
with at(12.4, -4.3):
    tires(-1.4, 0, 4)
    tires(-0.6, 0.1, 3)
    drum(0.4, 0, 0xc4281e)
    drum(1.1, 0.05, 0x2f5f8a)
collider(12.2, -4.3, 3.2, 1.0, 0, 1.4)

with interior():
    sheet('shop-floor', paint(0x4c5f58), -4.1, BACK + 0.2, 4.1, WALL_Z, 0.08)
    tool_wall(-1.6, 1.4, BACK + 0.24, 3.8, 1.6)
    chest(-3.0, BACK + 0.6, 0, 0xc4281e)
    chest(-1.7, BACK + 0.6, 0, 0x23272c)
    engine(0.1, BACK + 0.75, 1.5)
    with at(2.9, BACK + 0.55):
        wheel_rack(2.0, 3)
    for x, c in ((-2.4, 0xff3a8c), (0.4, 0x38d8ff)):
        neon([(x, 3.7, BACK + 0.26), (x + 2.2, 3.7, BACK + 0.26)], c)
    wall_shelf(1.15, 2.95, BACK + 0.2, 1.15, 0, 2)
    for x, k in ((0.88, 0), (1.45, 4)):
        poster(x, 2.2, BACK + 0.21, 0, k, 0.5, 0.72)
    # The clock over the tools.
    cylinder('clock', paint(0xf0ece0), -0.1, 3.05, BACK + 0.2, 0.26, 0.04, 12, axis='z')
    beam('clock-hand', DARK, (-0.1, 3.05, BACK + 0.26), (-0.1, 3.24, BACK + 0.26), 0.03)
    beam('clock-hand', DARK, (-0.1, 3.05, BACK + 0.26), (0.03, 2.98, BACK + 0.26), 0.03)
    # Air and oil on their reels under the roof, a duct behind them.
    for x, c in ((-3.5, 0xd8461c), (3.5, 0x2360b8)):
        cylinder('reel', paint(c), x - 0.1, UNDER - 0.42, -2.6, 0.24, 0.2, 10, axis='x')
        cable([(x, UNDER - 0.62, -2.5), (x + 0.1, 2.9, -2.6), (x, 2.2, -2.9)], 0.045)
    box('duct', paint(0x9aa0a6), 0, UNDER - 0.5, WALL_Z + 0.35, 2 * HX - 0.6, 0.34, 0.34, bottom=True)
    for i in range(8):
        box('duct-seam', paint(0x7c8288), -7 + i * 2, UNDER - 0.51, WALL_Z + 0.35, 0.05, 0.36, 0.36, bottom=True)
    pennants((-HX + 0.2, UNDER - 0.05, FRONT - 0.3), (0, UNDER - 0.05, FRONT - 0.3), 10, 0.3)
    pennants((0, UNDER - 0.05, FRONT - 0.3), (HX - 0.2, UNDER - 0.05, FRONT - 0.3), 10, 0.3)
    # The two shutters: a number on each, an extinguisher between, tins for sale.
    for s, k in ((-1, 0), (1, 1)):
        board('number', DARK, s * 6.4, 2.35, WALL_Z + 0.115, 0.95, 0.95)
        board('digit', YELLOW, s * 6.4, 2.35, WALL_Z + 0.12, 0.16 if k == 0 else 0.5, 0.66)
        if k:
            board('digit-hole', DARK, s * 6.4 - 0.08, 2.51, WALL_Z + 0.125, 0.34, 0.1)
            board('digit-hole', DARK, s * 6.4 + 0.08, 2.19, WALL_Z + 0.125, 0.34, 0.1)
    box('fire', paint(0xd81c14), 4.62, 0.9, WALL_Z + 0.16, 0.18, 0.5, 0.16)
    # The place to stop, painted on the floor.
    for x in (-3.0, 3.0):
        sheet('box-side', WHITE, x - 0.07, -0.5, x + 0.07, 3.1, 0.082)
    for z in (-0.5, 2.96):
        sheet('box-end', WHITE, -3.0, z, 3.0, z + 0.14, 0.082)
    for i in range(12):
        x = -HX + 0.35 + i * 1.42
        poly('hatch', paint(0xc89a18), [[(x, 0.083, WALL_Z + 0.68), (x + 0.4, 0.083, WALL_Z + 0.68), (x + 0.75, 0.083, WALL_Z + 0.1), (x + 0.35, 0.083, WALL_Z + 0.1)]])
    for i, (x, z, r) in enumerate([(-2.2, 2.4, 0.4), (2.0, 0.1, 0.5), (-4.6, 0.2, 0.4)]):
        spot_of('oil', paint(0x2c2e2f), x, z, r, 0.081, 7, i)
vending(-8.0, WALL_Z + 0.42)

light(-5.2, 4.0, 1.2, (2.3, 1.72, 0.98), 13)
light(5.2, 4.0, 1.2, (2.3, 1.72, 0.98), 13)
# The neon and the lamp over the tools.
light(0, 3.3, -3.6, (2.1, 1.05, 1.0), 8)
light(0, 5.9, 7.5, (1.7, 1.0, 0.55), 13)

collider(0, (BACK + WALL_Z) / 2, 2 * HX, WALL_Z - BACK, -1.0, UNDER)
# The roof: over any car, and enough to hide one from above. In three pieces, so that it can follow a slope.
for x in (-5.67, 0, 5.67):
    collider(x, (BACK + FRONT) / 2, 5.67, FRONT - BACK, 3.6, TOP)

save('garage_pit', (-19, 6, 17), (1, 2.2, 0), [((-46, 1.5, 11), (0, 2.4, 3)), ((3, 2.0, 9), (0, 1.8, -4))])
