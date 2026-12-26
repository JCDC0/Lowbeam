"""
The racers' den, in two outer shapes: `hideout`, an old warehouse on the waterfront, and
`hideout_barn`, a timber barn or boat shed for the country. From outside both look abandoned, with a
thread of light under the shutter; inside somebody lives there.

  blender --background --factory-startup --python tools/blender/hideout.py -- [--preview DIR] [name ...]

The lot is 44 m by 34 m, its front (+z) on the street, the building 36 m by 22.5 m at its back. Two
7 m doors, both open: in at the left one (x -12.5), round the island (a bend of 9 m), stop, out at the
right one (x 5.5), without reversing. The left hand of the bend is the garage, the right of it the
flat: kitchen, table, sofa, the loft with the bed.
"""

import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'places_kit.py'), encoding='utf-8').read(), 'places_kit.py', 'exec'))

W, FRONT, BACK = 18, 7.0, -15.5
DOORS = [(-16.0, -9.0), (2.0, 9.0)]
SOLID = [(-W, -16.0), (-9.0, 2.0), (9.0, W)]
DOOR_H = 4.7
DEN = 9.9
LAMPS = [(-12.0, -3.0), (-3.6, 1.5), (-3.6, -12.6), (12.6, -3.0), (6.2, -8.5), (-14.0, 3.0)]


def den():
    """Everything inside, the same in both shapes."""
    with interior():
        wood = paint(0x7a5a36)
        dark = paint(0x2a2c30)
        # The island between the doors: a half built car, two covered ones, the motorbike, crates.
        sheet('rug', paint(0x3a3230), -8.6, -6.6, 1.6, 6.4, 0.075)
        with at(-6.6, 1.0, 0.12):
            car_shell(0x3d6a8c, 'rv_wedge_full', wheels='stands')
        engine(-5.0, 4.9, 0.9)
        chest(-8.0, 5.0, 0.5, 0xc4281e, 0.95, 0.9)
        with at(-3.2, 0.2, -0.1):
            covered_car(0x8c8f86)
        with at(0.3, 0.7, 0.05):
            covered_car(0x5d6f7c, 'rv_v8drift_full')
        motorbike(-1.3, -4.2, 1.1)
        tires(-4.4, -3.5, 4)
        crate(-3.4, -4.9, 0.9, 0.2)
        crate(-4.3, -4.8, 0.8, -0.1)
        crate(-3.8, -4.8, 0.7, 0.5, 0.78)
        crate(0.9, 5.4, 0.8, 0.1)
        crate(0.8, 4.4, 0.7, 0.4)
        # The back wall: the workbench, tools, a flag.
        workbench(-6.2, BACK + 0.62, 2.6)
        tool_wall(-6.2, 1.3, BACK + 0.2, 3.0, 1.3)
        for i, x in enumerate((-3.7, -2.8, -1.9)):
            poster(x, 1.9, BACK + 0.22, 0, i + 1)
        calendar(-1.0, 1.8, BACK + 0.22)
        board('flag', paint(0xe4e0d4), 2.4, 3.2, BACK + 0.24, 2.6, 1.7)
        cylinder('flag-sun', paint(0xb8281e), 2.4, 3.2, BACK + 0.25, 0.52, 0.02, 14, axis='z')
        drum(-W + 0.8, -13.8)
        drum(-W + 0.7, -12.9, 0x8a4a2a)
        drum(-W + 1.5, -14.3, 0x3a6a40)
        with at(-W + 0.75, -8.0, -math.pi / 2):
            wheel_rack(3.6, 2)
        # The flat, on a boarded floor.
        sheet('boards', paint(0x6a4c30), DEN + 0.15, BACK + 0.3, W - 0.3, FRONT - 0.3, 0.09)
        for i in range(8):
            sheet('board-gap', paint(0x3e2c1c), DEN + 1.1 + i, BACK + 0.3, DEN + 1.14 + i, FRONT - 0.3, 0.1)
        beam('kerb', dark, (DEN + 0.08, 0.1, BACK + 0.3), (DEN + 0.08, 0.1, FRONT - 0.3), 0.16, 0.2)
        # Sofa, carpet, a low table, the television.
        sheet('carpet', paint(0x6e2a34), 10.8, 0.6, 15.4, 4.6, 0.11)
        sheet('carpet-in', paint(0xa88a50), 11.2, 1.0, 15.0, 4.2, 0.115)
        sofa(12.9, 0.9, 0.0, 0x4a5a3c, 2.2)
        sofa(15.7, 2.6, -math.pi / 2, 0x4a5a3c, 1.3)
        box('low-table', wood, 12.9, 0.1, 2.6, 1.3, 0.36, 0.7)
        box('cans', paint(0xc4281e), 12.6, 0.46, 2.5, 0.09, 0.16, 0.09)
        box('cans', paint(0x2a66b0), 13.2, 0.46, 2.7, 0.09, 0.16, 0.09)
        box('tv-stand', dark, 12.9, 0.1, 5.6, 1.9, 0.5, 0.5)
        box('tv', paint(0x15171a), 12.9, 0.62, 5.6, 1.7, 1.0, 0.16)
        board('tv-face', paint(0x6ea8e0, glow=True), 12.9, 1.13, 5.5, 1.54, 0.84, math.pi)
        board('tv-car', paint(0xf0d060, glow=True), 13.1, 1.0, 5.49, 0.5, 0.2, math.pi)
        light(12.9, 1.4, 4.3, (0.4, 0.7, 1.2), 6)
        # The table with the maps and the radios.
        with at(12.6, -3.0):
            box('table', wood, 0, 0.82, 0, 2.6, 0.08, 1.3)
            for x in (-1.15, 1.15):
                box('table-leg', dark, x, 0.1, 0, 0.1, 0.72, 1.0)
            board_ = paint(0xe2dcc4)
            sheet('map', board_, -1.1, -0.5, 0.35, 0.5, 0.905)
            for i, (x0, z0, x1, z1) in enumerate([(-1.0, 0.3, -0.4, -0.1), (-0.4, -0.1, 0.25, 0.2), (-0.7, 0.4, -0.5, -0.4)]):
                beam('map-road', paint([0xc4281e, 0x2a66b0, 0x5a5c60][i]), (x0, 0.912, z0), (x1, 0.912, z1), 0.04, 0.006)
            box('scanner', paint(0x1c1e22), 0.85, 0.9, -0.25, 0.7, 0.34, 0.36)
            board('scanner-face', paint(0x58ff88, glow=True), 0.7, 1.1, -0.06, 0.32, 0.12)
            board('scanner-lamp', paint(0xff3020, glow=True), 1.05, 1.1, -0.06, 0.08, 0.08)
            beam('aerial', paint(0xc9ced4), (1.15, 1.2, -0.3), (1.3, 2.1, -0.4), 0.02)
            box('radio', paint(0x3c4438), 0.8, 0.9, 0.3, 0.4, 0.22, 0.26, 0.4)
            for x, z in ((-0.7, 1.05), (0.6, 1.1)):
                box('stool', paint(0x5a3c24), x, 0.1, z, 0.42, 0.46, 0.42, 0.2)
            light(0.8, 1.5, 0.3, (0.3, 1.1, 0.5), 5)
        with at(W - 0.22, -3.0, -math.pi / 2):
            board('wall-map', paint(0xd8d0b4), 0, 1.9, 0, 2.4, 1.5)
            for i in range(5):
                beam('string', paint(0xc4281e), (-0.9 + i * 0.4, 1.5 + (i % 3) * 0.3, 0.02), (-0.5 + i * 0.4, 1.5 + ((i + 1) % 3) * 0.3, 0.02), 0.02)
        # The kitchen against the front wall's corner and the side.
        with at(W - 0.55, -8.0, -math.pi / 2):
            box('counter', paint(0xb8b0a0), 0, 0.1, 0, 3.4, 0.82, 0.62)
            box('counter-top', paint(0x3a3632), 0, 0.92, 0, 3.5, 0.05, 0.68)
            box('sink', paint(0xc9ced4), -0.8, 0.95, 0.02, 0.6, 0.03, 0.4)
            box('stove', paint(0x24272b), 0.5, 0.97, 0, 0.6, 0.08, 0.42)
            cylinder('kettle', paint(0xc4281e), 0.5, 1.05, 0, 0.12, 0.18, 7)
            box('shelf', wood, -0.2, 1.7, -0.2, 2.6, 0.05, 0.26)
            for i in range(7):
                box('jar', paint([0xd8a020, 0xc4281e, 0xe4e0d4, 0x3a6a40][i % 4]), -1.3 + i * 0.36, 1.75, -0.2, 0.16, 0.18 + 0.05 * (i % 3), 0.16)
            box('fridge', paint(0xd8dcd8), 2.15, 0.1, 0, 0.72, 1.65, 0.66)
            box('fridge-grip', dark, 1.9, 0.9, 0.34, 0.05, 0.5, 0.04)
        # The loft over the back right corner, its ladder and railing.
        ly = 2.75
        box('loft', wood, 14.0, ly, -12.6, 7.6, 0.16, 5.4, bottom=True)
        for x, z in ((10.4, -10.1), (14.0, -10.1), (17.5, -10.1), (10.4, -15.1)):
            box('loft-post', dark, x, 0.1, z, 0.18, ly - 0.1, 0.18)
        for y in (0.5, 0.98):
            beam('railing', dark, (10.3, ly + y, -9.98), (16.3, ly + y, -9.98), 0.06)
            beam('railing', dark, (10.3, ly + y, -9.98), (10.3, ly + y, -15.2), 0.06)
        for x in (10.3, 11.8, 13.3, 14.8, 16.3):
            box('railing-post', dark, x, ly + 0.16, -9.98, 0.06, 0.85, 0.06)
        for x in (16.6, 17.2):
            beam('ladder', wood, (x, 0.1, -9.0), (x, ly + 0.9, -10.0), 0.08)
        for i in range(8):
            y = 0.4 + i * 0.34
            beam('rung', wood, (16.6, y, -9.08 - i * 0.092), (17.2, y, -9.08 - i * 0.092), 0.06)
        with at(14.6, -13.3, 0, y=ly + 0.16):
            box('bed', wood, 0, 0, 0, 2.1, 0.3, 1.5)
            box('mattress', paint(0xd8d4c8), 0, 0.3, 0, 2.0, 0.22, 1.4)
            box('quilt', paint(0x3a5a7c), -0.35, 0.34, 0, 1.35, 0.22, 1.46)
            box('pillow', paint(0xf0ece0), 0.75, 0.52, 0, 0.36, 0.14, 0.9)
            box('bed-lamp-foot', dark, 1.6, 0, 0.4, 0.4, 0.5, 0.4)
            box('bed-lamp', paint(0xffc070, glow=True), 1.6, 0.6, 0.4, 0.26, 0.26, 0.26)
            light(1.2, 1.2, 0.6, (1.5, 0.9, 0.4), 7)
            box('trunk', paint(0x5a3c24), -2.6, 0, -0.6, 0.9, 0.5, 0.5)
        poster(13.2, ly + 1.4, BACK + 0.22, 0, 4)
        poster(14.1, ly + 1.4, BACK + 0.22, 0, 0)
        # Under the loft: lockers and boxes.
        for i in range(4):
            box('locker', paint([0x5a7080, 0x506474][i % 2]), 11.2 + i * 0.62, 0.1, BACK + 0.55, 0.6, 1.9, 0.5)
            box('locker-vent', dark, 11.2 + i * 0.62, 1.55, BACK + 0.81, 0.3, 0.2, 0.02)
        crate(14.8, -14.4, 0.9, 0.1)
        crate(15.8, -14.5, 0.8, -0.2)
        crate(15.1, -14.4, 0.7, 0.3, 0.8)
        # String lights from post to post over the flat, and three shaded lamps.
        warm = paint(0xffc46a, glow=True)
        for (x0, z0, x1, z1) in ((10.3, 6.4, 17.6, 1.4), (17.6, 1.4, 10.3, -4.0), (10.3, -4.0, 17.6, -8.6)):
            pts = [(x0 + (x1 - x0) * k / 8, 3.55 - 0.55 * math.sin(math.pi * k / 8), z0 + (z1 - z0) * k / 8) for k in range(9)]
            cable(pts, 0.018)
            for p in pts[1:-1]:
                box('bulb', warm, p[0], p[1] - 0.13, p[2], 0.09, 0.12, 0.09)
        for x, z in LAMPS:
            shade_lamp(x, z)
        # The way through: the marks of every car that came round the bend.
        for r in (8.15, 9.65):
            skid(-3.5, -1.6, r, -math.pi, 0)
            for s, x in ((-1, -3.5 - r - 0.2), (1, -3.5 + r)):
                sheet('skid', paint(0x2e2f31), x, -1.6, x + 0.2, FRONT + 1.5, 0.07)
        # Stripes round the walls, and over the bench a mountain in neon with the sun behind it.
        for i, c in enumerate((0xb8402c, 0xe0c890, 0x2f5f70)):
            y = 2.62 + i * 0.34
            box('stripe', paint(c), -W + 0.215, y, (BACK + FRONT) / 2, 0.02, 0.26, FRONT - BACK - 0.4)
            box('stripe', paint(c), 6.8, y, BACK + 0.015, 6.2, 0.26, 0.02)
        nz = BACK + 0.12
        neon([(-9.4, 3.1, nz), (-7.0, 4.5, nz), (-6.6, 4.35, nz), (-6.2, 4.55, nz), (-5.8, 4.35, nz), (-5.4, 4.5, nz), (-3.0, 3.1, nz)], 0x38d8ff, 0.08)
        neon([(-6.2 + 0.95 * math.cos(k * math.pi / 8), 4.4 + 0.95 * math.sin(k * math.pi / 8), nz - 0.03) for k in range(9)], 0xff3a6c, 0.08)
        for z, k in ((-1.0, 0), (1.4, 4), (3.8, 2)):
            wall_shelf(-W + 0.22, 1.85, z, 1.9, math.pi / 2, k)
        for i, z in enumerate((-2.6, 5.4)):
            poster(-W + 0.22, 1.9, z, math.pi / 2, i * 3, 0.8, 1.1)
        tires(-W + 0.8, 0.9, 3)
        # Bulbs over the garage's half too.
        pts = [(-17.6 + 9 * k / 7, 4.5 - 0.7 * math.sin(math.pi * k / 7), 6.2 - 15 * k / 7) for k in range(8)]
        cable(pts, 0.018)
        for p in pts[1:-1]:
            box('bulb', warm, p[0], p[1] - 0.13, p[2], 0.09, 0.12, 0.09)
        for i, (x, z, r) in enumerate([(-12.6, 2.0, 0.6), (-4.6, 3.0, 0.8), (-6.6, 4.0, 0.5), (4.6, -6.0, 0.7), (5.4, 3.0, 0.5)]):
            spot_of('oil', paint(0x26282a), x, z, r, 0.085, 7, i)
    for x, z in LAMPS[:4]:
        light(x, 3.4, z, (2.9, 1.86, 0.8), 15)
    light(14.0, 3.0, 3.0, (2.3, 1.35, 0.52), 9)
    light(LAMPS[4][0], 3.4, LAMPS[4][1], (2.9, 1.86, 0.8), 15)
    light(LAMPS[5][0], 3.4, LAMPS[5][1], (2.3, 1.45, 0.62), 13)
    light(-6.2, 4.0, BACK + 1.3, (1.5, 0.4, 0.75), 8)


def solids(top):
    collider(0, BACK - 0.1, 2 * W, 0.4, 0, top)
    for s in (-1, 1):
        collider(s * (W - 0.1), (BACK + FRONT) / 2, 0.4, FRONT - BACK, 0, top)
    for a, b in SOLID:
        collider((a + b) / 2, FRONT, b - a, 0.4, 0, top)
    collider((DEN + W) / 2, (BACK + FRONT) / 2, W - DEN, FRONT - BACK, 0, 1.0)
    # The island: narrow at the back, where the bend goes round it.
    collider(-3.4, 1.8, 10.0, 9.6, 0, 1.3)
    collider(-2.6, -4.3, 4.6, 2.6, 0, 1.3)
    collider(-6.2, BACK + 0.6, 2.8, 1.0, 0, 1.0)
    collider(-W + 0.9, -9.9, 1.6, 9.4, 0, 1.6)
    collider(0, (BACK + FRONT) / 2, 2 * W, FRONT - BACK, 2.6, top, sight=8.0)


def yard():
    """The forecourt: weeds, pallets, a dead lamp."""
    sheet('apron', paint(0x9a9b9c, 'concrete', tile=5), -22, -17, 22, 17, 0.04)
    sheet('floor', paint(0x77736c, 'concrete'), -W, BACK, W, FRONT, 0.06)
    weed = paint(0x3a4322)
    for i in range(16):
        x = -21 + (i * 11.3) % 42
        z = [16.2, 7.5, 12.8, -16.2][i % 4]
        if any(a - 1 < x < b + 1 for a, b in DOORS) and z < 15:
            continue
        for k in range(3):
            a = k * 1.05 + i
            poly('weed', weed, [[(x - 0.3 * math.cos(a), 0.05, z - 0.3 * math.sin(a)), (x + 0.3 * math.cos(a), 0.05, z + 0.3 * math.sin(a)), (x + 0.1, 0.55, z + 0.08)]])
    for i in range(3):
        box('pallet', paint(0x7a5c3a), 14.6 + 0.1 * i, 0.04 + i * 0.16, 9.2, 1.2, 0.14, 1.0, 0.1 * i)
    collider(14.7, 9.2, 1.6, 1.4, 0, 0.6)
    drum(16.4, 8.6, 0x6a4a34)
    drum(17.0, 9.2, 0x5a5e60)
    collider(16.7, 8.9, 1.3, 1.3, 0, 0.9)


def yard_lamp():
    """The last lamp that works, over the wall between the doors."""
    box('lamp-arm', paint(0x3c4046), -3.5, 4.25, FRONT + 0.4, 0.1, 0.1, 0.8)
    box('lamp-shade', paint(0x3c4046), -3.5, 4.1, FRONT + 0.85, 0.5, 0.14, 0.4)
    box('lamp-bulb', paint(0xffb45a, glow=True), -3.5, 4.04, FRONT + 0.85, 0.34, 0.06, 0.26, bottom=True)
    light(-3.5, 3.9, FRONT + 1.6, (1.5, 0.95, 0.42), 17)


def thread(x0, x1):
    """The light under a closed shutter."""
    box('thread', paint(0xffc46a, glow=True), (x0 + x1) / 2, 0.05, FRONT + 0.13, x1 - x0, 0.07, 0.03)


def warehouse():
    RUST = paint(0x8a6a52, 'metal', tile=6)
    METAL = paint(0x7d8a8e, 'metal', tile=6)
    ROOF = paint(0x4e4a46, 'metal', tile=8)
    STEEL = paint(0x6f7478)
    GLASS = paint(0x23303a)
    H = 7.6
    mid, deep = (BACK + FRONT) / 2, FRONT - BACK
    box('back', RUST, 0, 0, BACK - 0.1, 2 * W, H, 0.2)
    box('left', METAL, -W + 0.1, 0, mid, 0.2, H, deep)
    box('right', RUST, W - 0.1, 0, mid, 0.2, H, deep)
    for i, (a, b) in enumerate(SOLID):
        box('front', [METAL, RUST, METAL][i], (a + b) / 2, 0, FRONT, b - a, H, 0.2)
    for a, b in DOORS:
        box('door-head', RUST, (a + b) / 2, DOOR_H, FRONT, b - a, H - DOOR_H, 0.2)
        box('door-roll', STEEL, (a + b) / 2, DOOR_H + 0.02, FRONT + 0.28, b - a + 0.3, 0.62, 0.5)
        for x in (a, b):
            box('door-rail', STEEL, x, 0, FRONT + 0.14, 0.18, DOOR_H, 0.14)
    # A third door, shut for years.
    poly('shutter', paint(0x8d8478, 'shutter'), [[(10.6, 0.1, FRONT + 0.12), (16.8, 0.1, FRONT + 0.12), (16.8, 4.2, FRONT + 0.12), (10.6, 4.2, FRONT + 0.12)]])
    thread(10.6, 16.8)
    # A low gable of sheet iron, holes in it, and a clerestory of broken panes.
    ridge = 9.6
    for z0, z1, y0, y1 in ((FRONT + 0.4, mid, H, ridge), (mid, BACK - 0.4, ridge, H)):
        poly('roof', ROOF, [[(-W - 0.3, y0, z0), (W + 0.3, y0, z0), (W + 0.3, y1, z1), (-W - 0.3, y1, z1)]])
        poly('roof-in', paint(0x2c2a28), [[(-W - 0.28, y1 - 0.12, z1), (W + 0.28, y1 - 0.12, z1), (W + 0.28, y0 - 0.12, z0), (-W - 0.28, y0 - 0.12, z0)]])
    for s in (-1, 1):
        shell('gable', RUST, [[(s * (W - 0.05), H, FRONT), (s * (W - 0.05), H, BACK), (s * (W - 0.05), ridge, mid)]], (0, H, mid))
        # A textured face has one side: this is the gable from inside.
        shell('gable-in', paint(0x4a3a30), [[(s * (W - 0.12), H - 0.1, FRONT), (s * (W - 0.12), H - 0.1, BACK), (s * (W - 0.12), ridge, mid)]], (0, H, mid))
    poly('clerestory', GLASS, [[(-17, 6.2, FRONT + 0.12), (17, 6.2, FRONT + 0.12), (17, 7.2, FRONT + 0.12), (-17, 7.2, FRONT + 0.12)]])
    for i in range(16):
        box('mullion', STEEL, -17 + i * 34 / 15, 6.2, FRONT + 0.14, 0.09, 1.0, 0.06)
    for x in (-14, -6.5, 1, 12):
        poly('pane-lit', paint(0x8a6430, glow=True), [[(x, 6.35, FRONT + 0.135), (x + 1.2, 6.35, FRONT + 0.135), (x + 1.2, 7.05, FRONT + 0.135), (x, 7.05, FRONT + 0.135)]])
    for i in range(4):
        box('truss', STEEL, -13.5 + i * 9, H - 0.55, mid, 0.16, 0.3, deep - 0.4, bottom=True)
    # The old company's board, its letters gone, a pipe and a ladder on the side.
    box('old-board', paint(0x5c5348), -3.5, 4.9, FRONT + 0.16, 8.4, 1.1, 0.08)
    for i in range(5):
        box('old-letter', paint(0x3f3a34), -6.6 + i * 1.55, 5.1, FRONT + 0.21, 0.9 - 0.1 * (i % 3), 0.66, 0.04)
    cylinder('pipe', STEEL, -8.5, 0, FRONT + 0.3, 0.12, H, 6)
    solids(H)


def barn():
    BOARD = paint(0x5e3a2a)
    BOARD2 = paint(0x523224)
    TRIM = paint(0xa89c86)
    ROOF = paint(0x50565a, 'metal', tile=5)
    BEAM = paint(0x3c2a1c)
    H = 5.6
    mid, deep = (BACK + FRONT) / 2, FRONT - BACK
    box('back', BOARD, 0, 0, BACK - 0.1, 2 * W, H, 0.2)
    for s in (-1, 1):
        box('side', BOARD if s > 0 else BOARD2, s * (W - 0.1), 0, mid, 0.2, H, deep)
    for a, b in SOLID:
        box('front', BOARD, (a + b) / 2, 0, FRONT, b - a, H, 0.2)
        n = int((b - a) / 1.0)
        for i in range(n):
            box('batten', BOARD2, a + 0.5 + i * (b - a) / n, 0, FRONT + 0.12, 0.1, H, 0.06)
    for a, b in DOORS:
        box('door-head', BOARD2, (a + b) / 2, DOOR_H, FRONT, b - a, H - DOOR_H, 0.2)
        # The sliding leaves, pushed aside on their rail.
        beam('door-track', TRIM, (a - 1.2, DOOR_H + 0.12, FRONT + 0.3), (b + 1.2, DOOR_H + 0.12, FRONT + 0.3), 0.14)
        for x in (a, b):
            box('door-frame', TRIM, x, 0, FRONT + 0.13, 0.22, DOOR_H, 0.1)
    for x0, x1 in ((-8.7, -5.3), (9.3, 12.7)):
        box('leaf', BOARD2, (x0 + x1) / 2, 0.12, FRONT + 0.26, x1 - x0, DOOR_H - 0.1, 0.1)
        for a, b in (((x0, 0.2), (x1, 4.5)), ((x0, 4.5), (x1, 0.2))):
            beam('leaf-brace', TRIM, (a[0], a[1], FRONT + 0.34), (b[0], b[1], FRONT + 0.34), 0.16, 0.05)
    thread(9.3, 12.7)
    # A gambrel roof, the hay door in its front, dark.
    prof = [(FRONT + 0.6, H - 0.1), (FRONT - 4.2, 8.6), (mid, 10.2), (BACK + 4.2, 8.6), (BACK - 0.6, H - 0.1)]
    for (z0, y0), (z1, y1) in zip(prof, prof[1:]):
        poly('roof', ROOF, [[(-W - 0.5, y0, z0), (W + 0.5, y0, z0), (W + 0.5, y1, z1), (-W - 0.5, y1, z1)]])
        poly('roof-in', paint(0x2e241a), [[(-W + 0.2, y1 - 0.14, z1), (W - 0.2, y1 - 0.14, z1), (W - 0.2, y0 - 0.14, z0), (-W + 0.2, y0 - 0.14, z0)]])
    for s in (-1, 1):
        shell('gable', BOARD, [[(s * (W - 0.05), y, z) for z, y in prof]], (0, H, mid))
        box('gable-door', BEAM, s * W, 6.0, mid, 0.12, 1.9, 1.8)
        box('gable-trim', TRIM, s * W, 7.9, mid, 0.2, 0.14, 2.1)
    for i in range(4):
        x = -13.5 + i * 9
        beam('tie-beam', BEAM, (x, H - 0.3, FRONT - 0.2), (x, H - 0.3, BACK + 0.2), 0.2, 0.3)
        beam('strut', BEAM, (x, H - 0.2, FRONT - 0.3), (x, 8.4, FRONT - 4.2), 0.16)
        beam('strut', BEAM, (x, H - 0.2, BACK + 0.3), (x, 8.4, BACK + 4.2), 0.16)
        beam('collar', BEAM, (x, 8.4, FRONT - 4.2), (x, 8.4, BACK + 4.2), 0.16)
    # An old boat on its cradle and nets by the wall: a farm, or a shore.
    with at(-19.9, -2.0, 0.05):
        loft('boat', paint(0x5a7888), [(-2.6, 0.75, 0.5, 0.3), (0, 0.72, 0.8, 0.42), (2.2, 0.8, 0.45, 0.34), (3.0, 1.0, 0.05, 0.1)], 6)
        for z in (-1.4, 1.2):
            box('cradle', BEAM, 0, 0, z, 1.4, 0.35, 0.16)
    collider(-19.9, -1.8, 1.8, 5.8, 0, 1.2)
    solids(H)


VIEWS = [((-12.5, 1.7, 6.0), (0, 1.6, -9)), ((-6, 2.2, -13), (13, 1.6, -4)), ((5.5, 1.7, -8.0), (15, 1.8, -3)), ((-2, 2.6, -11), (-5, 1.0, 3))]
for name, shape in (('hideout', warehouse), ('hideout_barn', barn)):
    yard()
    shape()
    yard_lamp()
    den()
    save(name, (-24, 9, 34), (0, 2.5, 0), more=VIEWS)
