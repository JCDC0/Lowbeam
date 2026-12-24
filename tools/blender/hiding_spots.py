"""
The hiding spots: places just off the road where the police lose a car, as in Most Wanted. Eight
models on one plan, so that the way in is the same everywhere.

  blender --background --factory-startup --python tools/blender/hiding_spots.py -- [--preview DIR] [name ...]

The lot is 22 m by 14 m, its front (+z) on the street, the traffic beside it going to +x. The bay
(5 m by 8 m inside, `BAYS` in src/world/lots.js) stands behind at (4, -1.6), turned 50 degrees off the
road: a car leaves its lane in one bend of 19 m, which it can take at 50 km/h, and the police that
follow see its walls, not its mouth. In the bay's own frame (`with bay():`) z runs from the back (-4) to the
mouth (4) and +x is the side toward the road. A dim blue lamp marks every mouth.
"""

import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'places_kit.py'), encoding='utf-8').read(), 'places_kit.py', 'exec'))

TURN = math.radians(-40)
HX, BACK, MOUTH = 2.5, -4.0, 4.0


def bay():
    return at(4.0, -1.6, TURN)


def solids(top=3.6, near=0.3, far=0.3):
    """The walls of the bay, its roof, and the two boxes that hide it from the road (eyes only, no car touches them)."""
    with bay():
        collider(0, BACK - 0.15, 2 * HX + 0.6, 0.3, 0, top)
        collider(HX + near / 2, 0, near, MOUTH - BACK, 0, top)
        collider(-HX - far / 2, 0, far, MOUTH - BACK, 0, top)
        collider(0, 0, 2 * HX, MOUTH - BACK, 2.6, top + 0.6, sight=7.6)
        for x, w in ((HX + 1.95, 3.9), (-HX - 2.2, 4.4)):
            collider(x, 0.65, w, MOUTH - BACK + 1.3, -1.0, -0.5, sight=3.2)


def ground(color=0x86878a, floor=0x6e6f72, tex='concrete'):
    sheet('apron', paint(color, tex, tile=5), -11, -7, 11, 7, 0.04)
    with bay():
        sheet('floor', paint(floor, tex), -HX, BACK, HX, MOUTH + 0.4, 0.06)
        for x in (-0.85, 0.65):
            sheet('ruts', paint(0x2b2c2e), x, BACK + 0.6, x + 0.2, MOUTH + 2.6, 0.075)
        spot_of('oil', paint(0x232527), 0.1, -0.8, 0.6, 0.08, 7, 2)


def lamp(x=HX + 0.05, y=2.75, z=MOUTH + 0.12):
    """The blue lamp at the mouth: just enough to be found."""
    with bay():
        box('blue-foot', paint(0x24272b), x, y - 0.1, z, 0.46, 0.38, 0.12)
        box('blue-lamp', paint(0x4f8cff, glow=True), x, y - 0.04, z + 0.1, 0.36, 0.26, 0.12, bottom=True)
        light(x - 0.7, y - 0.3, z + 0.9, (0.18, 0.42, 1.25), 9)


def weeds(points):
    m = paint(0x3a4322)
    for i, (x, z) in enumerate(points):
        for k in range(3):
            a = k * 1.05 + i
            poly('weed', m, [[(x - 0.32 * math.cos(a), 0.04, z - 0.32 * math.sin(a)), (x + 0.32 * math.cos(a), 0.04, z + 0.32 * math.sin(a)), (x + 0.08, 0.6, z + 0.1)]])


def inside(kind):
    """What somebody left at the back of the bay, under one warm bulb, all of it flat on the walls or in the corners, where no car gets to."""
    wood, steel, dark = 0x7a5c3a, 0x8c9298, 0x24272b
    with interior(), bay():
        shade_lamp(-1.3, -2.7, 2.62, {'tarp': 3.5, 'containers': 2.95, 'carport': 3.4, 'petrol': 3.4, 'carwash': 3.5}.get(kind, 3.9), 0.26, 0xffb45a)
        for s in (-1, 1):
            sheet('line', paint(0xb8a060), s * 2.18 - 0.05, BACK + 1.2, s * 2.18 + 0.05, MOUTH, 0.073)
        sheet('stop', paint(0xb8a060), -2.2, BACK + 1.15, 2.2, BACK + 1.3, 0.073)
        back, left, right = BACK + 0.02, -HX + 0.02, HX - 0.02
        if kind == 'containers':
            back = BACK - 0.13
            poster(0.2, 1.75, back, 0, 3)
            poster(0.95, 1.7, back, 0, 0)
            box('locker', paint(0x506474), 1.05, 0.06, BACK + 0.3, 0.55, 1.75, 0.4)
            box('radio', paint(0xb03028), -1.6, 1.06, BACK + 0.6, 0.42, 0.24, 0.16, 0.2)
            box('radio-dial', paint(0xffc46a, glow=True), -1.58, 1.2, BACK + 0.7, 0.2, 0.05, 0.03, 0.2)
        elif kind == 'carwash':
            tile = paint(0x9ab0ba)
            for s in (-1, 1):
                for y in (0.45, 0.8, 2.0, 2.4, 2.8):
                    box('joint', tile, s * (HX - 0.004), y, 0, 0.012, 0.025, 7.9)
            for y in (0.8, 1.2, 1.6, 2.0, 2.4, 2.8):
                box('joint', tile, 0, y, BACK + 0.005, 5.0, 0.025, 0.012)
            for i in range(9):
                sheet('drain', paint([dark, 0x4a4e54][i % 2]), -0.35, -3.0 + i * 0.7, 0.35, -2.62 + i * 0.7, 0.078)
            board('prices', paint(0x1f4f90), right, 1.95, 2.4, 0.9, 1.0, -math.pi / 2)
            for i in range(3):
                board('price', paint([0xf0ece0, 0xf0d060, 0xf0ece0][i], glow=True), right - 0.01, 2.2 - i * 0.26, 2.4, 0.66, 0.09, -math.pi / 2)
            for x, c in ((1.9, 0x2a66b0), (2.2, 0xd8a020)):
                cylinder('soap', paint(c), x, 0.06, BACK + 0.35, 0.13, 0.5, 8)
        elif kind == 'barn':
            straw = paint(0xa8843a)
            for i, (x, z, r) in enumerate([(-1.0, -2.6, 0.9), (0.9, -2.4, 0.7)]):
                spot_of('straw', straw, x, z, r, 0.078, 7, i)
            for i, z in enumerate((-2.4, 0.4, 2.4)):
                cylinder('horseshoe', paint(steel), right - 0.02, 1.9, z, 0.15, 0.03, 9, axis='x')
                cylinder('horseshoe-in', paint(0x5a3a28), right - 0.03, 1.9, z, 0.09, 0.02, 9, axis='x')
            beam('fork', paint(wood), (left + 0.05, 0.1, -2.0), (left + 0.02, 1.75, -1.7), 0.05)
            for k in (-1, 0, 1):
                beam('tine', paint(steel), (left + 0.03, 1.75, -1.7 + k * 0.09), (left + 0.03, 2.1, -1.65 + k * 0.1), 0.025)
            cable([(right, 2.5, -1.4), (right - 0.04, 1.6, -1.1), (right, 2.5, -0.8)], 0.05, 0xb09a6a)
            wall_shelf(-0.2, 1.95, back, 1.8, 0, 1)
        elif kind == 'boatshed':
            # What the boat hangs by.
            for z in (-2.4, 0.4):
                for s in (-1, 1):
                    cable([(s * 0.62, 3.3, z), (s * 0.3, 4.25, z)], 0.035, 0xc8b890)
                beam('sling', paint(0xc8b890), (-0.62, 3.2, z), (0.62, 3.2, z), 0.06)
            for i, z in enumerate((1.6, 1.95)):
                beam('oar', paint(0xb08a52), (left + 0.03, 0.3, z), (left + 0.03, 2.5, z + 0.1), 0.055)
                box('oar-blade', paint(0xc4281e), left + 0.03, 2.2, z + 0.1, 0.03, 0.6, 0.17)
            cylinder('ring', paint(0xe8641c), 0.7, 1.95, back, 0.36, 0.09, 12, axis='z')
            for k in range(4):
                a = math.pi / 4 + k * math.pi / 2
                box('ring-band', paint(0xf0ece0), 0.7 + 0.28 * math.cos(a), 1.88 + 0.28 * math.sin(a), back + 0.08, 0.15, 0.15, 0.04)
            cylinder('ring-hole', paint(0x54666c), 0.7, 1.95, back + 0.08, 0.2, 0.03, 12, axis='z')
            wall_shelf(-0.9, 1.6, back, 1.4, 0, 3)
            cable([(1.9, 0.1, BACK + 0.4), (1.7, 0.16, BACK + 0.7), (2.1, 0.2, BACK + 0.8), (2.2, 0.24, BACK + 0.4), (1.8, 0.28, BACK + 0.4)], 0.07, 0xb09a6a)
        elif kind == 'tarp':
            for y in range(4):
                for i in range(4 - y % 2):
                    box('block', paint([0x9a9890, 0x86847c][(i + y) % 2]), -0.1 + i * 0.3 + 0.15 * (y % 2), 0.06 + y * 0.17, BACK + 0.2, 0.28, 0.16, 0.2)
            for s in (-1, 1):
                beam('ladder', paint(0xc8cdd2), (1.7 + s * 0.2, 0.06, BACK + 0.55), (1.7 + s * 0.2, 3.2, BACK - 0.05), 0.05)
            for i in range(8):
                beam('rung', paint(0xc8cdd2), (1.5, 0.45 + i * 0.35, BACK + 0.49 - i * 0.067), (1.9, 0.45 + i * 0.35, BACK + 0.49 - i * 0.067), 0.035)
            board('plan', paint(0xe8e6dc), left + 0.1, 1.95, 0.0, 1.3, 0.9, math.pi / 2)
            for i in range(4):
                board('plan-line', paint(0x2a66b0), left + 0.11, 1.65 + i * 0.2, 0.1 * (i % 2), 1.0 - 0.2 * (i % 3), 0.03, math.pi / 2)
            for i, c in enumerate((0xe8b820, 0xe8b820, 0xf0f0ea)):
                lathe('helmet', paint(c), right + 0.05, 0.6 + i * 0.45, [(0.17, 1.24), (0.14, 1.36), (0.03, 1.42)], 7)
        elif kind == 'carport':
            for i, y in enumerate((0.5, 1.1, 1.7, 2.3)):
                box('fence-rail', paint(0x5c6468), left + 0.02, y, 0, 0.05, 0.08, 7.8)
            box('meter', paint(0xc9ced4), right - 0.06, 1.3, -2.6, 0.14, 0.5, 0.4)
            cable([(right - 0.03, 1.8, -2.6), (right - 0.03, 3.2, -2.6)], 0.04)
            for i, z in enumerate((-0.4, 0.0)):
                cylinder('gas', paint(0x8c9298), right - 0.2, 0.06, z - 3.2, 0.17, 1.25, 9)
            for i in range(3):
                poster(right, 1.7, 0.2 + i * 0.85, -math.pi / 2, i + 1)
            board('lantern', paint(0xd84a20, glow=True), right - 0.01, 2.5, -1.2, 0.34, 0.6, -math.pi / 2)
            board('lantern-mark', paint(0xf8e8c0, glow=True), right - 0.02, 2.5, -1.2, 0.08, 0.4, -math.pi / 2)
            tires(0.6, BACK + 0.45, 3)
        elif kind == 'timber':
            for y, c in ((1.95, 0xb8bcc0),):
                cylinder('saw', paint(c), 0.4, y, back - 0.02, 0.42, 0.04, 16, axis='z')
                cylinder('saw-eye', paint(dark), 0.4, y, back + 0.02, 0.09, 0.03, 8, axis='z')
            for x in (-1.0, 1.35):
                cable([(x, 2.5, back + 0.03), (x + 0.12, 1.5, back + 0.05), (x + 0.28, 2.5, back + 0.03)], 0.045, 0x6c747c)
            for i, (x, z, r) in enumerate([(-1.3, -2.7, 0.8), (0.9, -2.6, 0.6)]):
                spot_of('sawdust', paint(0xa88a58), x, z, r, 0.078, 7, i)
            for i in range(5):
                box('split', paint([0xc09a62, 0xa88250][i % 2]), 1.3 + (i % 3) * 0.32, 0.06 + (i // 3) * 0.24, BACK + 0.4, 0.28, 0.22, 0.6, 0.06 * i)
        elif kind == 'petrol':
            box('tube-on', paint(0xe8f0d8, glow=True), 0, 3.27, -2.4, 1.5, 0.04, 0.14, bottom=True)
            wall_shelf(0.2, 1.75, back, 2.0, 0, 5)
            for i in range(4):
                poster(left + 0.0, 1.95, -2.8 + i * 1.0, math.pi / 2, i, 0.56, 0.8)
            for i, z in enumerate((-2.2, -1.5, -0.8)):
                cylinder('belt', paint(dark), right, 2.1, z, 0.24, -0.04, 12, axis='x')
                cylinder('belt-in', paint(0xb0a898), right - 0.035, 2.1, z, 0.18, -0.02, 12, axis='x')
            for y in (0.6, 0.0):
                box('peeled', paint(0x8a8274), left - 0.005, 0.4 + y * 3, 2.4 - y, 0.012, 0.5, 0.9)
        light(-1.3, 2.4, -2.5, (1.25, 0.68, 0.26), 6.5)


def container(x, y, z, length, color, along='z', w=2.44, h=2.7):
    """A shipping container, ribbed, its doors at the + end."""
    with at(x, z, 0 if along == 'z' else math.pi / 2, y=y):
        c = paint(color)
        edge = paint(((color >> 1) & 0x7f7f7f))
        box('container', c, 0, 0.05, 0, w, h - 0.1, length, bottom=True)
        for s in (-1, 1):
            for i in range(int(length / 0.8)):
                box('rib', edge, s * w / 2, 0.2, -length / 2 + 0.4 + i * 0.8, 0.05, h - 0.4, 0.1)
            for y1 in (0, h - 0.16):
                box('rail', edge, s * (w / 2 - 0.04), y1, 0, 0.14, 0.16, length + 0.04)
        for s in (-1, 1):
            box('door-bar', paint(0xb8bcc0), s * 0.35, 0.2, length / 2 + 0.03, 0.05, h - 0.4, 0.05)
            box('door-bar', paint(0xb8bcc0), s * 0.8, 0.2, length / 2 + 0.03, 0.05, h - 0.4, 0.05)


def containers():
    ground(0x8a8b8e)
    with bay():
        container(HX + 1.22, 0, -0.1, 8.4, 0x9a3a28)
        container(-HX - 1.22, 0, 1.0, 6.1, 0x2a5a80)
        box('back', paint(0x5c6266, 'metal', tile=4), 0, 0, BACK - 0.2, 5.4, 2.9, 0.12)
        for i, (z, c) in enumerate([(2.7, 0xb0842c), (0.2, 0x3c6a4a), (-2.3, 0x8c8f92)]):
            container(0.1 * (i - 1), 2.9, z, 9.9, c, 'x')
        container(2.0, 5.6, 1.4, 6.1, 0x9a3a28, 'x')
        box('pallet', paint(0x7a5c3a), -1.6, 0.06, BACK + 0.7, 1.2, 0.14, 1.0)
        crate(-1.6, BACK + 0.7, 0.9, 0.1, 0.2)
        drum(1.9, BACK + 0.6, 0x8a4a2a)
    solids(4.4, 2.4, 2.4)
    lamp(HX + 0.3, 2.45, MOUTH + 0.2)
    weeds([(-9.5, -5.8), (-6.2, -6.4), (9.8, 5.6)])
    inside('containers')
    save('hide_containers', *VIEW)


def carwash():
    WALL = paint(0xc4ccd0)
    BLUE = paint(0x2a66b0)
    ground()
    with bay():
        for s in (-1, 1):
            box('wall', WALL, s * (HX + 0.15), 0, 0, 0.3, 3.5, 8)
            box('band', BLUE, s * (HX + 0.15), 1.0, 0, 0.33, 0.6, 8.02)
            box('rail', paint(0xe6b41c), s * (HX - 0.12), 0.05, 0.4, 0.12, 0.14, 6.6)
            for z in (-2.6, -0.6):
                cylinder('brush', paint(0x2360b8), s * (HX - 0.34), 0.4, z, 0.3, 2.3, 9)
                cylinder('brush-core', paint(0xd8dcde), s * (HX - 0.34), 0.2, z, 0.07, 2.9, 6)
        box('back', WALL, 0, 0, BACK - 0.15, 5.6, 3.5, 0.3)
        cylinder('top-brush', paint(0xc4281e), -2.1, 2.9, -1.6, 0.3, 4.2, 9, axis='x')
        box('roof', paint(0x4a4e54), 0, 3.5, 0, 6.2, 0.22, 8.6, bottom=True)
        box('fascia', BLUE, 0, 3.35, MOUTH + 0.2, 6.2, 1.05, 0.16)
        for i in range(4):
            box('letter', paint(0xe8ecee), -2.1 + i * 1.25, 3.6, MOUTH + 0.3, 0.75, 0.55, 0.04)
        for i in range(5):
            box('strip', paint([0x9aa4aa, 0x808a90][i % 2]), -2.2 + i * 1.1, 1.9, BACK + 0.5, 0.5, 1.6, 0.04)
        # The coin machine and the hose, facing the way in.
        box('coin', paint(0xd8a020), HX + 0.15, 0, MOUTH + 0.42, 0.55, 1.4, 0.4)
        board('coin-face', paint(0x18191b), HX + 0.15, 1.0, MOUTH + 0.63, 0.36, 0.4)
    with at(9.2, 3.2, TURN):
        box('vacuum', paint(0xb03028), 0, 0, 0, 0.7, 1.5, 0.6)
        cable([(0.3, 1.2, 0.3), (0.6, 0.5, 0.6), (0.1, 0.1, 1.0)], 0.07)
        collider(0, 0, 0.8, 0.7, 0, 1.5)
    solids()
    lamp()
    weeds([(-9.5, -5.8), (10.2, -4.4), (9.8, 5.6)])
    inside('carwash')
    save('hide_carwash', *VIEW)


def gable_roof(material, inner, eave, ridge, over=0.35, z0=BACK - 0.3, z1=MOUTH + 0.5, hx=HX + 0.3):
    """A pitched roof along the bay, its ridge in the middle."""
    x = hx + over
    ye = eave - over * (ridge - eave) / hx
    for s in (-1, 1):
        shell('roof', material, [[(s * x, ye, z0), (s * x, ye, z1), (0, ridge, z1), (0, ridge, z0)]], (0, 0, 0))
        shell('roof-in', inner, [[(s * x, ye - 0.1, z0), (s * x, ye - 0.1, z1), (0, ridge - 0.1, z1), (0, ridge - 0.1, z0)]], (0, 50, 0))
        beam('barge', inner, (s * x, ye - 0.05, z1), (0, ridge - 0.05, z1), 0.14)


def barn():
    WOOD = paint(0x6a4630)
    WOOD2 = paint(0x5a3a28)
    BEAM = paint(0x3c2a1c)
    ground(0x5a5246, 0x4c4236, '')
    with bay():
        for s in (-1, 1):
            for i in range(8):
                box('board', [WOOD, WOOD2][(i + (s > 0)) % 2], s * (HX + 0.15), 0, -3.5 + i, 0.2, 2.95 + 0.1 * (i % 3 == 0), 0.97)
            box('post', BEAM, s * (HX + 0.12), 0, MOUTH, 0.3, 3.1, 0.3)
        for i in range(6):
            box('back-board', [WOOD, WOOD2][i % 2], -2.33 + i * 0.93, 0, BACK - 0.15, 0.9, 3.1, 0.2)
        shell('gable', WOOD2, [[(-2.8, 3.05, BACK - 0.1), (2.8, 3.05, BACK - 0.1), (0, 4.7, BACK - 0.1)]], (0, 3.5, 0))
        gable_roof(paint(0x50565a, 'metal', tile=5), BEAM, 3.1, 4.8)
        for z in (-1.4, 1.4):
            beam('tie', BEAM, (-2.6, 3.1, z), (2.6, 3.1, z), 0.18)
        hay = paint(0xc0983e)
        for x, y, z in ((-1.7, 0, -3.4), (-0.4, 0, -3.45), (0.9, 0, -3.4), (-1.1, 0.62, -3.4), (0.3, 0.62, -3.45)):
            box('bale', hay, x, y + 0.06, z, 1.2, 0.6, 0.8, 0.04)
        for z in (-0.5, 1.5):
            box('hung-tool', BEAM, -HX + 0.1, 1.0, z, 0.05, 1.5, 0.08)
    # An old harrow, a trough and a woodpile on the road side.
    with at(8.4, 3.9, TURN):
        for r in range(3):
            for i in range(7 - r):
                cylinder('log', paint([0x8a6b42, 0x7a5c3a][i % 2]), -1.4 + i * 0.4 + r * 0.2, 0.2 + r * 0.34, -0.5, 0.19, 1.0, 6, axis='z')
        collider(-0.2, 0, 3.0, 1.1, 0, 1.0)
    solids(3.4)
    lamp()
    weeds([(-9.5, -5.8), (-4.0, -6.3), (10.2, -4.4), (9.8, 5.6), (-10.2, 1.0)])
    inside('barn')
    save('hide_barn', *VIEW)


def boatshed():
    TIN = paint(0x7a9096, 'metal', tile=4)
    RUST = paint(0x8a6a52, 'metal', tile=4)
    WOOD = paint(0x6e6a5c)
    ground(0x8e8a80, 0x747068)
    with bay():
        box('wall', TIN, HX + 0.15, 0, 0, 0.2, 3.2, 8)
        box('wall', RUST, -HX - 0.15, 0, 0, 0.2, 3.2, 8)
        box('back', TIN, 0, 0, BACK - 0.15, 5.5, 3.2, 0.2)
        shell('gable', paint(0x7a5e4a), [[(-2.7, 3.2, BACK - 0.1), (2.7, 3.2, BACK - 0.1), (0, 4.5, BACK - 0.1)]], (0, 3.5, 0))
        for s in (-1, 1):
            box('post', WOOD, s * (HX + 0.12), 0, MOUTH, 0.28, 3.2, 0.28)
        gable_roof(RUST, paint(0x3a3430), 3.2, 4.6)
        # A boat hung under the ridge, floats and a net on the walls.
        with at(0, -1.2, y=2.95):
            loft('boat', paint(0xe0e4e4), [(-2.2, 0.35, 0.55, 0.32), (0, 0.32, 0.72, 0.36), (1.6, 0.38, 0.45, 0.32), (2.4, 0.5, 0.06, 0.12)], 7)
        for i in range(6):
            cylinder('float', paint([0xd8641c, 0xe8e4d8][i % 2]), HX + 0.05, 1.7 + 0.25 * (i % 2), -2.6 + i * 0.7, 0.16, -0.24, 7, axis='x')
        beam('float-line', paint(0xb09a6a), (HX - 0.02, 2.14, -3.0), (HX - 0.02, 2.14, 1.4), 0.03)
        for i in range(5):
            beam('net', paint(0x2f5a50), (-HX + 0.1, 2.5, -3 + i * 0.8), (-HX + 0.1, 0.7, -2.4 + i * 0.8), 0.03, ends=False)
            beam('net', paint(0x2f5a50), (-HX + 0.1, 0.7, -3 + i * 0.8), (-HX + 0.1, 2.5, -2.4 + i * 0.8), 0.03, ends=False)
        for i, x in enumerate((-1.8, -1.0)):
            box('fish-box', paint([0x2a66b0, 0xd8a020][i]), x, 0.06, BACK + 0.5, 0.7, 0.36, 0.5, 0.1)
    # A dinghy keel up on the road side.
    with at(8.3, 3.7, TURN + math.pi / 2):
        loft('dinghy', paint(0x2f6a78), [(-1.8, 0.2, 0.62, 0.45), (0.4, 0.22, 0.68, 0.5), (1.7, 0.2, 0.1, 0.2)], 8)
        collider(0, 0, 1.3, 3.4, 0, 0.8)
    solids(3.6)
    lamp()
    weeds([(-9.5, -5.8), (10.2, -4.4), (-10.0, 0.5)])
    inside('boatshed')
    save('hide_boatshed', *VIEW)


def tarp():
    PIPE = paint(0xa8acb0)
    TARP = paint(0x2f66a8)
    TARP2 = paint(0x28568e)
    PLANK = paint(0x8a6b42)
    ground(0x6a6054, 0x584e42, '')
    with bay():
        # Scaffold tubes under a blue tarpaulin, sagging between them.
        for s in (-1, 1):
            for z in (-3.9, -1.3, 1.3, 3.9):
                cylinder('tube', PIPE, s * (HX + 0.18), 0, z, 0.05, 3.7, 6)
                box('tube-foot', PLANK, s * (HX + 0.18), 0.03, z, 0.36, 0.06, 0.36)
            for y in (1.2, 3.55):
                beam('tube', PIPE, (s * (HX + 0.18), y, -4.2), (s * (HX + 0.18), y, 4.2), 0.08)
            for i, (z0, z1) in enumerate(((-3.9, -1.3), (-1.3, 1.3), (1.3, 3.9))):
                zm = (z0 + z1) / 2
                a = s * (HX + 0.28)
                shell('tarp-side', [TARP, TARP2][i % 2], [[(a, 0.15 + 0.12 * (i % 2), z0), (a + s * 0.12, 0.3, zm), (a + s * 0.12, 3.5, zm), (a, 3.62, z0)], [(a + s * 0.12, 0.3, zm), (a, 0.12, z1), (a, 3.62, z1), (a + s * 0.12, 3.5, zm)]], (0, 1.8, 0))
        for i, (z0, z1) in enumerate(((-4.1, -1.3), (-1.3, 1.3), (1.3, 4.3))):
            zm = (z0 + z1) / 2
            w = HX + 0.3
            shell('tarp-top', [TARP2, TARP][i % 2], [[(-w, 3.62, z0), (w, 3.62, z0), (w, 3.45, zm), (-w, 3.45, zm)], [(-w, 3.45, zm), (w, 3.45, zm), (w, 3.62, z1), (-w, 3.62, z1)]], (0, 0, 0))
        shell('tarp-back', TARP, [[(-2.8, 0.1, BACK - 0.2), (2.8, 0.1, BACK - 0.2), (2.8, 3.62, BACK - 0.2), (-2.8, 3.62, BACK - 0.2)]], (0, 1, 0))
        shell('tarp-flap', TARP2, [[(-2.8, 3.62, MOUTH + 0.32), (-1.5, 3.62, MOUTH + 0.32), (-2.0, 2.7, MOUTH + 0.45), (-2.8, 2.5, MOUTH + 0.4)]], (0, 3, 0))
        for i in range(4):
            box('sack', paint(0xb8b0a0), -1.8 + (i % 2) * 0.7, 0.06 + (i // 2) * 0.2, BACK + 0.6, 0.65, 0.2, 0.45, 0.1 * i)
        for i in range(4):
            beam('plank', PLANK, (1.2 + i * 0.16, 0.1 + 0.02 * i, BACK + 0.2), (1.2 + i * 0.16, 0.1, BACK + 2.6), 0.15, 0.05)
    # The builders' hoarding toward the road, a mixer, pipes, cones.
    with at(8.0, 4.3, TURN):
        for i in range(3):
            box('hoarding', paint(0xe4e6e4), -1.7 + i * 1.7, 0.1, 0, 1.66, 2.0, 0.08)
            box('hoarding-band', paint(0xe6b41c), -1.7 + i * 1.7, 1.7, 0.02, 1.66, 0.22, 0.09)
        collider(0, 0, 5.2, 0.2, 0, 2.1)
    with at(9.2, 0.8, 0.6):
        lathe('mixer', paint(0xd87a18), 0, 0, [(0.3, 0.7), (0.52, 1.0), (0.5, 1.35), (0.28, 1.7)], 8)
        for x in (-0.45, 0.45):
            beam('mixer-leg', paint(0x3c4046), (x, 0, -0.4), (x * 0.8, 1.1, 0), 0.08)
            beam('mixer-leg', paint(0x3c4046), (x, 0, 0.4), (x * 0.8, 1.1, 0), 0.08)
        collider(0, 0, 1.1, 1.1, 0, 1.6)
    for x, z in ((-10.2, 5.8), (-10.2, -2.0), (10.4, 6.2)):
        lathe('cone', paint(0xe85a1c), x, z, [(0.2, 0.05), (0.05, 0.7)], 7)
        lathe('cone-band', paint(0xf0f0ea), x, z, [(0.15, 0.32), (0.115, 0.48)], 7)
        box('cone-foot', paint(0x24272b), x, 0.03, z, 0.46, 0.04, 0.46)
    solids(3.6)
    lamp(HX + 0.3)
    inside('tarp')
    save('hide_tarp', *VIEW)


def carport():
    WALL = paint(0xb8aa90)
    ground()
    with bay():
        # The shop: its back is the bay's wall, its shut front looks at the road.
        sx = HX + 0.3 + 1.7
        box('shop', WALL, sx, 0, -0.5, 3.4, 3.3, 6.6)
        box('shop-roof', paint(0x4a4e54), sx, 3.3, -0.5, 3.8, 0.24, 7.0)
        box('shop-dado', paint(0x6a5a48), sx, 0, -0.5, 3.44, 0.6, 6.64)
        poly('shop-shutter', paint(0xa8a49a, 'shutter'), [[(sx + 1.72, 0.1, 2.0), (sx + 1.72, 0.1, -1.6), (sx + 1.72, 2.5, -1.6), (sx + 1.72, 2.5, 2.0)]])
        box('awning', paint(0x8a2c28), sx + 2.0, 2.55, 0.2, 0.75, 0.1, 4.2, bottom=True)
        for i in range(4):
            box('awning-stripe', paint(0xd8d0c0), sx + 2.0, 2.56, -1.4 + i * 1.05, 0.77, 0.1, 0.35)
        box('shop-door', paint(0x3a3630), sx + 1.72, 0.05, -2.7, 0.06, 2.1, 0.9)
        box('shop-unit', paint(0x9aa0a6), sx - 0.6, 3.54, -2.0, 1.0, 0.7, 0.8)
        box('shop-board', paint(0x2f5a50), sx + 1.75, 2.75, 0.2, 0.08, 0.5, 3.6)
        # The car port: posts, corrugated plastic, a tall fence at its other side.
        for x in (-HX - 0.1, HX + 0.1):
            for z in (-3.8, 3.8):
                box('post', paint(0x8c9298), x, 0, z, 0.14, 3.3, 0.14)
        for i in range(8):
            box('fence', paint([0x7c8488, 0x6e767a][i % 2]), -HX - 0.15, 0.05, -3.5 + i, 0.08, 2.5, 0.98)
        box('fence-back', paint(0x6e767a), 0, 0.05, BACK - 0.15, 5.4, 2.5, 0.1)
        for i in range(8):
            shell('sheet', paint([0x8aa0a4, 0x7c9296][i % 2]), [[(-2.9, 3.3, -4.2 + i * 1.06), (2.85, 3.62, -4.2 + i * 1.06), (2.85, 3.62, -3.14 + i * 1.06), (-2.9, 3.3, -3.14 + i * 1.06)]], (0, 0, 0))
        beam('gutter', paint(0x5c6266), (-2.92, 3.24, -4.2), (-2.92, 3.24, 4.3), 0.14)
        box('beer-crates', paint(0xd8a020), -2.0, 0.06, BACK + 0.5, 0.5, 0.9, 0.4)
        box('beer-crates', paint(0xc4281e), -1.4, 0.06, BACK + 0.5, 0.5, 0.6, 0.4)
        box('bin', paint(0x2f6a48), 1.8, 0.06, BACK + 0.6, 0.7, 1.05, 0.7)
    solids(3.5, near=3.7)
    lamp(HX + 0.6, 2.7, MOUTH - 0.05)
    weeds([(-9.5, -5.8), (-10.0, 0.5)])
    inside('carport')
    save('hide_carport', *VIEW)


def timber():
    BEAM = paint(0x4a3626)
    BARK = paint(0x5a4432)
    CUT = paint(0xc09a62)
    ground(0x5a544c, 0x4a443c, '')
    with bay():
        # Stacks of logs are its walls.
        for s in (-1, 1):
            n = 6
            for r in range(n):
                for k in range(2 if s > 0 else 1):
                    x = s * (HX + 0.32 + k * 0.5)
                    cylinder('log', BARK, x, 0.26 + r * 0.44, -3.9, 0.24, 7.8 - 0.25 * ((r + k) % 3), 7, axis='z')
                    for z in (3.93 - 0.25 * ((r + k) % 3),):
                        cylinder('log-cut', CUT, x, 0.26 + r * 0.44, z, 0.2, 0.02, 7, axis='z')
            for z in (-3.9, 0, 3.9):
                box('post', BEAM, s * (HX + 0.02), 0, z, 0.2, 3.2, 0.2)
        for r in range(7):
            box('back-slab', [BEAM, BARK][r % 2], 0, 0.05 + r * 0.42, BACK - 0.15, 5.6, 0.4, 0.16)
        gable_roof(paint(0x3e4246), BEAM, 3.2, 4.9, over=0.7, z0=BACK - 0.6, z1=MOUTH + 0.8)
        for z in (-3.9, 0, 3.9):
            beam('tie', BEAM, (-2.7, 3.15, z), (2.7, 3.15, z), 0.2)
            beam('king', BEAM, (0, 3.15, z), (0, 4.7, z), 0.16)
        box('block', BARK, -1.6, 0.06, BACK + 0.7, 0.6, 0.5, 0.6)
        beam('axe', CUT, (-1.6, 0.55, BACK + 0.7), (-1.2, 1.2, BACK + 0.8), 0.05)
    with at(8.4, 4.2, TURN + math.pi / 2):
        for r in range(4):
            for i in range(5 - r):
                cylinder('pile', BARK, -1.0 + i * 0.5 + r * 0.25, 0.26 + r * 0.43, -1.7, 0.24, 3.4, 7, axis='z')
                cylinder('pile-cut', CUT, -1.0 + i * 0.5 + r * 0.25, 0.26 + r * 0.43, 1.7, 0.2, 0.02, 7, axis='z')
        collider(0, 0, 2.7, 3.5, 0, 1.8)
    weeds([(-9.6, -5.2), (-7.6, -6.0), (10.0, -5.0)])
    solids(3.4, near=0.9, far=0.6)
    lamp()
    inside('timber')
    save('hide_timber', *VIEW)


def petrol():
    WALL = paint(0xb0a898)
    RED = paint(0x9a3428)
    CREAM = paint(0xd0c4a4)
    ground(0x8c8d90)
    with bay():
        # The wash bay of the old station, its kiosk between it and the road.
        kx = HX + 0.3 + 1.6
        box('kiosk', WALL, kx, 0, -0.6, 3.2, 3.0, 5.4)
        box('kiosk-band', RED, kx, 2.55, -0.6, 3.26, 0.5, 5.46)
        for i, z in enumerate((-2.2, -0.6, 1.0)):
            box('boarded', paint([0x7a5c3a, 0x6a5032, 0x7a5c3a][i]), kx + 1.61, 0.8, z, 0.06, 1.4, 1.3)
            beam('boarded-bar', paint(0x8a6b42), (kx + 1.67, 1.0, z - 0.6), (kx + 1.67, 2.0, z + 0.6), 0.16, 0.05)
        box('wall', WALL, HX + 0.15, 0, 0, 0.3, 3.4, 8)
        box('wall', WALL, -HX - 0.15, 0, 0, 0.3, 3.4, 8)
        box('back', WALL, 0, 0, BACK - 0.15, 5.6, 3.4, 0.3)
        for s in (-1, 1):
            box('stripe', RED, s * (HX + 0.15), 1.0, 0, 0.34, 0.35, 8.02)
        box('canopy', CREAM, 1.2, 3.4, 0.6, 9.4, 0.45, 9.6, bottom=True)
        box('canopy-band', RED, 1.2, 3.5, 0.6, 9.5, 0.16, 9.7, top=False)
        tires(-1.8, BACK + 0.6, 4)
        drum(1.9, BACK + 0.6, 0x9a3428)
        drum(1.2, BACK + 0.55, 0x5a5e60)
        for i in range(3):
            box('old-tube', paint(0x3c4046), 0, 3.32, -2.4 + i * 2.2, 1.6, 0.08, 0.2, bottom=True)
    # A dead pump on its island by the road, and the pole of the sign with an empty frame.
    box('island', paint(0x8c8a84), 7.6, 0.04, 5.7, 3.4, 0.16, 0.9)
    for x, c in ((7.0, RED), (8.3, CREAM)):
        box('pump', c, x, 0.2, 5.7, 0.62, 1.5, 0.45)
        cylinder('pump-globe', paint(0xd8d8cc), x, 1.7, 5.7, 0.24, 0.34, 8)
        box('pump-face', paint(0x24272b), x, 1.15, 5.94, 0.42, 0.35, 0.03)
    collider(7.6, 5.7, 3.4, 0.9, 0, 1.7)
    box('pole', paint(0x8c9298), 10.3, 0, 5.8, 0.2, 5.6, 0.2)
    for y in (3.8, 5.5):
        box('frame', paint(0x8c9298), 10.3, y, 5.8, 0.14, 0.12, 1.9)
    box('frame-board', CREAM, 10.3, 4.0, 5.3, 0.06, 1.4, 0.8)
    collider(10.3, 5.8, 0.3, 0.3, 0, 5.6)
    solids(3.5, near=3.5)
    lamp(HX + 0.15, 2.8)
    weeds([(-9.5, -5.8), (-10.0, 0.5), (10.2, -4.4), (5.6, 6.4)])
    inside('petrol')
    save('hide_petrol', *VIEW)


VIEW = ((-13, 6.5, 14), (3, 1.2, -1), [((-30, 1.4, 14), (2, 1.5, -2))])
for make in (containers, carwash, barn, boatshed, tarp, carport, timber, petrol):
    make()
