"""
A tuning garage a car drives through: the lane runs along the street, in at one end of the
workshop and out at the other, so a car slips off its lane, through the light and back onto the
road without a turn tighter than 25 m.

  blender --background --factory-startup --python tools/blender/garage.py -- [--preview DIR]

The lot is 56 m by 24 m, its front (+z) on the street, the traffic beside it going to +x. The
building is 20 m by 21 m: the lane (z 3.6 to 10.4, 6.8 m clear, 4.7 m high) on the street side
behind an open wall, the workshop behind a yellow rail at its other side. The sign is on both ends
and on the street face (sign:garage, painted with the shop's name). `weld` flickers in the game.
"""

import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'places_kit.py'), encoding='utf-8').read(), 'places_kit.py', 'exec'))

WALL = paint(0xb9bec2, 'metal', tile=6)
DADO = paint(0x2d3f56)
ROOF = paint(0x3d4147)
DARK = paint(0x1d1f23)
STEEL = paint(0x6c747c)
YELLOW = paint(0xe6b41c)
TRIM = paint(0xff5a1e, glow=True)
SIGN = mat('sign-garage', 0xffffff, 'sign:garage', emissive=True)
LAMP = paint(0xfff0d0, glow=True)
FLOOR = paint(0x84898a, 'concrete')
APRON = paint(0x7e7f82, 'concrete', tile=5)

HX = 10
BACK, RAIL, NEAR, FAR = -10.5, 3.45, 10.4, 10.7
EAVE, TOP = 5.0, 9.0

sheet('apron', APRON, -28, -12, 28, 12, 0.04)
sheet('floor', FLOOR, -HX, BACK, HX, FAR, 0.06)

# The back and the two ends, the ends open for the lane.
box('back', WALL, 0, 0, BACK - 0.1, 2 * HX, EAVE + 0.6, 0.2)
box('back-dado', DADO, 0, 0, BACK + 0.02, 2 * HX - 0.4, 1.3, 0.05)
for s in (-1, 1):
    x = s * (HX - 0.1)
    mid, deep = (BACK + RAIL) / 2, RAIL - BACK
    box('end', WALL, x, 0, mid, 0.2, EAVE, deep)
    box('end-dado', DADO, x - s * 0.12, 0, mid, 0.05, 1.3, deep - 0.2)
    box('jamb', YELLOW, s * (HX - 0.08), 0, RAIL + 0.03, 0.26, EAVE, 0.24)
    box('jamb', YELLOW, s * (HX - 0.08), 0, NEAR + 0.14, 0.26, EAVE, 0.24)
    for k in range(4):
        box('jamb-band', DARK, s * (HX - 0.08), 0.35 + k * 0.7, RAIL + 0.03, 0.29, 0.34, 0.27)
        box('jamb-band', DARK, s * (HX - 0.08), 0.35 + k * 0.7, NEAR + 0.14, 0.29, 0.34, 0.27)
    # The gable over the mouth carries the sign, square to the traffic.
    box('gable', DARK, x, EAVE - 0.3, (BACK + FAR) / 2, 0.34, TOP - EAVE + 0.3, FAR - BACK)
    fx = s * (HX + 0.09)
    z0, z1 = FAR - 0.6, FAR - 14.6
    f = [(fx, EAVE + 0.1, z0), (fx, EAVE + 0.1, z1), (fx, EAVE + 3.6, z1), (fx, EAVE + 3.6, z0)]
    poly('sign-end', SIGN, [f if s > 0 else f[::-1]])
    box('mouth-light', LAMP, s * (HX + 0.12), EAVE - 0.24, 7, 0.12, 0.12, 6)

# The street wall: posts and a low brick sill, open between, with the big sign over it.
BRICK = paint(0x7c4334)
box('sill', BRICK, 0, 0, (NEAR + FAR) / 2, 2 * HX - 0.5, 0.75, 0.3)
box('sill-cap', STEEL, 0, 0.75, (NEAR + FAR) / 2, 2 * HX - 0.5, 0.06, 0.4)
for i in range(1, 5):
    box('post', STEEL, -HX + i * 4, 0.75, (NEAR + FAR) / 2, 0.22, 3.4, 0.24)
box('header', WALL, 0, 4.1, (NEAR + FAR) / 2, 2 * HX, EAVE - 4.1, 0.3)
box('facade', DARK, 0, EAVE, FAR - 0.17, 2 * HX, TOP - EAVE, 0.34)
poly('sign-street', SIGN, [[(-7, EAVE + 0.2, FAR + 0.03), (7, EAVE + 0.2, FAR + 0.03), (7, EAVE + 3.7, FAR + 0.03), (-7, EAVE + 3.7, FAR + 0.03)]])
for (a, b) in [((-HX, FAR), (HX, FAR)), ((HX, FAR), (HX, BACK)), ((-HX, BACK), (-HX, FAR))]:
    d = 0.14
    ax, az = a[0] + math.copysign(d if a[0] == b[0] else 0, a[0]), a[1] + (d if a[1] == b[1] else 0)
    bx, bz = b[0] + math.copysign(d if a[0] == b[0] else 0, b[0]), b[1] + (d if a[1] == b[1] else 0)
    beam('trim', TRIM, (ax, TOP - 0.12, az), (bx, TOP - 0.12, bz), 0.12)
    beam('trim', TRIM, (ax, EAVE - 0.02, az), (bx, EAVE - 0.02, bz), 0.09)

# The roof, seen from inside too, on five trusses.
box('roof', ROOF, 0, EAVE + 0.6, (BACK + FAR) / 2, 2 * HX - 0.3, 0.2, FAR - BACK - 0.3, bottom=True)
for x in (-5, 0, 5):
    box('truss', STEEL, x, EAVE + 0.25, (BACK + FAR) / 2, 0.16, 0.34, FAR - BACK - 0.4, bottom=True)
box('roof-unit', STEEL, -4, EAVE + 0.8, -5, 2.4, 1.3, 1.8)
cylinder('roof-pipe', STEEL, 5, EAVE + 0.8, -7, 0.3, 2.0, 8)
for x in (-7.5, -2.5, 2.5, 7.5):
    tube_lamp(x, 4.86, 7, 1.9, 'x')

# The lane: a line down each side, hatching at the mouths, an arrow, tire marks.
WHITE = paint(0xd8d8cc)
for z in (RAIL + 0.35, NEAR - 0.35):
    sheet('lane-line', YELLOW, -HX, z - 0.08, HX, z + 0.08, 0.075)
for i in range(3):
    x = -6 + i * 6
    poly('arrow', WHITE, [[(x - 1.2, 0.075, 7.12), (x, 0.075, 7.12), (x, 0.075, 6.88), (x - 1.2, 0.075, 6.88)], [(x, 0.075, 7.45), (x + 0.9, 0.075, 7), (x, 0.075, 6.55)]])
RUBBER = paint(0x3a3c3d)
for z in (6.15, 7.75):
    sheet('tire-mark', RUBBER, -9.8, z, 9.8, z + 0.22, 0.07)
for i in range(14):
    x = -27 + i * 4.1
    if abs(x) > HX:
        sheet('forecourt-line', WHITE, x, 11.3, x + 2, 11.5, 0.055)
for x0, x1 in ((-22, -11), (11, 22)):
    sheet('guide', YELLOW, x0, 3.5, x1, 3.7, 0.055)
with at(17, -9.6):
    wheel_rack(4.2, 1)
    collider(0, 0, 4.4, 0.9, 0, 1.4)
drum(-14.6, -10.6, 0xc4281e)
drum(-15.3, -10.4)
drum(-14.9, -9.8, 0x3a6a40)
collider(-14.9, -10.3, 1.5, 1.6, 0, 1)

# The rail between the lane and the workshop: what is behind it needs no bumper of its own.
for i in range(6):
    box('rail-post', YELLOW, -9.4 + i * 3.76, 0, RAIL - 0.02, 0.12, 0.92, 0.12)
for y in (0.42, 0.82):
    beam('rail', YELLOW, (-9.7, y, RAIL - 0.02), (9.7, y, RAIL - 0.02), 0.09)

with interior():
    # The two-post lift, a stripped shell on it.
    with at(-4.6, -0.6):
        blue = paint(0x2360b8)
        for z in (-1.75, 1.75):
            box('lift-post', blue, 0, 0, z, 0.34, 3.7, 0.3)
            box('lift-foot', paint(0x24272b), 0, 0, z, 0.9, 0.05, 0.6)
            for x in (-0.95, 0.95):
                beam('lift-arm', paint(0xe6b41c), (0, 1.62, z * 0.9), (x, 1.62, z * 0.42), 0.12)
        beam('lift-bridge', blue, (0, 3.66, -1.75), (0, 3.66, 1.75), 0.2)
        with at(0, 0, math.pi / 2, y=1.42):
            car_shell(0xc8c4b8, wheels='none', doors=False, hood=False)
        box('drip-tray', paint(0x18191b), 0.9, 0.06, 0, 0.9, 0.08, 0.6)
    # A finished car waiting at the back, and an engine out of it on the crane.
    with at(5.4, -5.2, -0.5):
        car_shell(0xd8461c, wheels='rims')
    engine(-0.2, 1.3, 0.7)
    with at(1.9, 0.6, 0.4):
        crane = paint(0xd8b020)
        beam('crane-post', crane, (0, 0, -0.6), (0, 1.7, -0.6), 0.14)
        beam('crane-boom', crane, (0, 1.68, -0.7), (0, 2.15, 0.9), 0.13)
        for x in (-0.42, 0.42):
            beam('crane-leg', crane, (x, 0.08, -0.7), (x * 1.3, 0.08, 0.8), 0.1)
        beam('crane-foot', crane, (-0.46, 0.08, -0.6), (0.46, 0.08, -0.6), 0.1)
        beam('crane-chain', paint(0x9aa0a6), (0, 2.12, 0.86), (0, 1.35, 0.86), 0.04)
        with at(0, 0.86, 0, y=0.75):
            engine(0, 0, 0, stand=False)
    # The wall of tools and what stands along it.
    tool_wall(-5.2, 1.35, BACK + 0.12, 6.6, 1.7)
    workbench(-6.6, BACK + 0.55, 3.0)
    for i, (x, c) in enumerate([(-4.2, 0xc4281e), (-2.9, 0xc4281e), (-1.6, 0x23272c)]):
        chest(x, BACK + 0.45, 0, c)
    chest(-1.8, 2.4, 0.3, 0xc4281e, 0.95, 0.9)
    chest(4.4, 2.5, -0.2, 0x2360b8, 0.95, 0.9)
    with at(HX - 0.7, -1.2, math.pi / 2):
        wheel_rack(5.0, 3)
    # The welding corner behind its curtain.
    with at(-8.2, -5.4):
        for i in range(5):
            box('curtain', paint([0xc85a14, 0xb04a10][i % 2]), 1.5, 0.3, -1.1 + i * 0.5, 0.05, 1.9, 0.5, 0.2 if i % 2 else -0.2)
        beam('curtain-rod', paint(0x8c9298), (1.5, 2.22, -1.4), (1.5, 2.22, 1.3), 0.05)
        box('weld-table', paint(0x4a4e54), 0, 0.75, 0, 1.4, 0.08, 0.9)
        for x in (-0.6, 0.6):
            box('weld-leg', paint(0x2c2f33), x, 0, 0, 0.09, 0.75, 0.7)
        beam('weld-tube', paint(0x9aa0a6), (-0.5, 0.95, 0.1), (0.5, 0.95, -0.1), 0.1)
        box('weld-spark', mat('in-weld', 0xbfe4ff, emissive=True), 0.1, 0.98, 0, 0.16, 0.12, 0.16)
        cylinder('gas', paint(0x3a6a40), -0.95, 0, -0.7, 0.14, 1.4, 8)
        cylinder('gas', paint(0x9a2018), -0.65, 0, -0.85, 0.14, 1.4, 8)
        light(0.1, 1.5, 0.2, (0.9, 1.5, 2.4), 9, flicker=True)
    # Air, oil, rubber.
    with at(8.6, 2.2, 0.0):
        cylinder('air-tank', paint(0x2360b8), -0.75, 0.5, 0, 0.32, 1.5, 10, axis='x')
        box('air-pump', paint(0x2c2f33), 0.1, 0.8, 0, 0.6, 0.45, 0.4)
        for x in (-0.6, 0.6):
            box('air-foot', paint(0x2c2f33), x, 0, 0, 0.1, 0.3, 0.4)
    for i, (x, z, c) in enumerate([(6.9, 2.5, 0x2f5f8a), (6.3, 2.2, 0xc4281e), (6.6, 1.7, 0x3a6a40)]):
        drum(x, z, c)
    tires(-8.9, 2.4, 5)
    tires(-8.2, 2.5, 3)
    tires(3.0, 2.6, 4)
    # Where they wait: a sofa, a machine, a table, the race on the wall.
    sofa(4.6, BACK + 0.65, 0.0)
    vending(7.4, BACK + 0.45)
    vending(8.5, BACK + 0.45, 0.0, 0x2360b8)
    box('low-table', paint(0x7a5a36), 4.6, 0.05, BACK + 1.7, 1.1, 0.4, 0.6)
    box('magazine', paint(0xe8c040), 4.4, 0.46, BACK + 1.7, 0.3, 0.02, 0.22, 0.3)
    for i, x in enumerate((1.6, 2.5, 3.4)):
        poster(x, 1.95, BACK + 0.03, 0, i)
    calendar(0.6, 1.8, BACK + 0.03)
    for i, z in enumerate((-8.6, -7.6, -4.4)):
        poster(-HX + 0.24, 2.6, z, math.pi / 2, i + 3)
    # Neon: a car's outline over the tools, a wave over the sofa.
    oy, oz = 3.3, BACK + 0.16
    prof = [(-2.1, 0.05), (-2.0, 0.55), (-1.2, 0.68), (-0.5, 1.15), (0.6, 1.17), (1.3, 0.66), (2.1, 0.45), (2.2, 0.05)]
    neon([(-5.2 + x, oy + y, oz) for x, y in prof], 0xff3a8c, closed=True)
    for wx in (-1.3, 1.35):
        neon([(-5.2 + wx + 0.32 * math.cos(k * math.pi / 3), oy + 0.06 + 0.32 * math.sin(k * math.pi / 3), oz + 0.05) for k in range(6)], 0x38d8ff, 0.06, closed=True)
    neon([(1.4 + i * 0.55, 3.55 + (0.35 if i % 2 else 0), oz) for i in range(13)], 0x38d8ff)
    neon([(1.4, 3.3, oz), (8.0, 3.3, oz)], 0xff3a8c)
    # Lamps and what hangs from the trusses.
    for x, z in ((-4.6, -2.8), (-4.6, 1.4), (4.4, -5.5), (4.4, -1.0), (-0.2, -7.6)):
        tube_lamp(x, 4.2, z, 1.7, 'x')
        cable([(x - 0.6, 4.33, z), (x - 0.6, 5.3, z)], 0.02)
        cable([(x + 0.6, 4.33, z), (x + 0.6, 5.3, z)], 0.02)
    cable([(0, 5.2, 2), (0.5, 4.5, 1.6), (0.9, 4.3, 0.4), (1.2, 4.6, -1.5), (0, 5.2, -3)], 0.05)
    cable([(-5, 5.2, -4), (-6.2, 4.4, -4.6), (-7.6, 4.1, -5.2), (-8.1, 2.0, -5.4)], 0.05)
    cable([(-1.9, 5.2, 2.9), (-1.9, 1.5, 2.9)], 0.05, 0xd8461c)
    box('hook', paint(0xe6b41c), -1.9, 1.3, 2.9, 0.16, 0.24, 0.1)
    for i in range(5):
        box('duct', paint(0x9aa0a6), -8 + i * 4, 4.75, -8.9, 3.9, 0.4, 0.4, bottom=True)
    # Pennants along the lane, boards with the numbers of the bays, tins on the side walls.
    for x0, x1 in ((-9.7, -5.1), (-4.9, -0.1), (0.1, 4.9), (5.1, 9.7)):
        pennants((x0, 5.15, RAIL + 0.1), (x1, 5.15, RAIL + 0.1), 6, 0.35)
    for z, k in ((-1.6, 1), (-3.0, 5)):
        wall_shelf(-HX + 0.22, 2.0, z, 1.2, math.pi / 2, k)
    # The race mat under the finished car.
    with at(5.4, -5.2, -0.5):
        for i in range(4):
            for j in range(7):
                sheet('mat', paint([0x24272b, 0xd8d4c8][(i + j) % 2]), -1.4 + i * 0.7, -2.45 + j * 0.7, -0.7 + i * 0.7, -1.75 + j * 0.7, 0.082)
    # The floor in the workshop: green paint, bays, oil.
    sheet('shop-floor', paint(0x4c5f58), -9.8, BACK + 0.1, 9.8, RAIL - 0.15, 0.07)
    for x0, x1 in ((-7.4, -7.3), (-1.9, -1.8), (2.6, 2.7), (8.2, 8.3)):
        sheet('bay-line', paint(0xd8d8cc), x0, -7.2, x1, 2.8, 0.08)
    for i, (x, z, r) in enumerate([(-4.0, 0.6, 0.8), (-0.4, 0.9, 0.7), (1.8, -3.0, 0.9), (5.6, -3.0, 0.6), (-6.8, -8.2, 0.7), (8.0, 1.2, 0.5)]):
        spot_of('oil', paint(0x2c3230), x, z, r, 0.085, 7, i)
    box('fire', paint(0xd81c14), HX - 0.4, 0.8, RAIL - 0.6, 0.18, 0.5, 0.18)
for i, (x, z, r) in enumerate([(-3, 6.6, 0.5), (4.6, 8.0, 0.7), (-15, 7, 0.9), (16, 6, 0.8)]):
    spot_of('stain', paint(0x3c3e3e), x, z, r, 0.068 if abs(x) < 10 else 0.05, 7, i)

# Light: warm inside, spilling out at both mouths and through the open wall.
for x in (-6.5, 0, 6.5):
    light(x, 4.3, 7, (1.9, 1.4, 0.8), 13)
light(-4.6, 3.9, -2, (2.7, 2.0, 1.15), 13)
light(4.4, 3.9, -4, (2.7, 2.0, 1.15), 13)
light(-3, 3.2, -8.8, (2.2, 0.42, 1.25), 9)
for s in (-1, 1):
    light(s * 13.5, 4.4, 7.5, (1.7, 1.25, 0.72), 16)
light(0, 6.5, 13.5, (1.9, 1.1, 0.6), 14)

collider(0, BACK - 0.1, 2 * HX, 0.4, 0, TOP)
for s in (-1, 1):
    collider(s * (HX - 0.1), (BACK + RAIL) / 2, 0.4, RAIL - BACK, 0, TOP)
collider(0, RAIL - 0.02, 2 * HX, 0.2, 0, 1.0)
collider(0, (NEAR + FAR) / 2, 2 * HX, 0.3, 0, TOP)
# The roof: over any car, and enough to hide one from above.
collider(0, (BACK + FAR) / 2, 2 * HX, FAR - BACK, 2.6, TOP)

save('garage', (-26, 7, 24), (0, 2.5, 2), more=[((-9.5, 1.8, 7), (2, 1.5, -1)), ((9, 2, 9), (-6, 1.6, -5)), ((-60, 1.6, 15), (0, 4, 7)), ((0, 1.6, 9.8), (0, 1.8, -8))])
