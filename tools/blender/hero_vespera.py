"""
Vespera GT (vespera_gt): a fictional V12 mid-engined exotic of about 1990 (C10).
A very low wide wedge: a blade of a nose in one straight line from the windshield, closed pop-up lids
over slim lamp strips, five long strakes running from the door into the intake before the rear wheel,
hips far wider than the cabin, flying buttresses round a slatted engine deck, and a tail that is one
black louvered grille with four round lamps behind its slats.
Run after kit.py; writes assets/models/vespera_gt.json. Drawn by ?hero=vespera:vespera_gt.

The car's own frame: y up, ground at 0, +z the front, +x the car's left, the origin under the center
of gravity. Only the left half is written down: `face` adds every polygon and its mirror image. No
wheels: CarModel makes them. The windshield's base and header stand where the lofted body has them
(z 1.18 and 0.22), since the cockpit and its camera are still solved from the loft.
"""

clear()

import os

FRONT, REAR = 1.54, -1.11
WHEEL_Y, WHEEL_X, TIRE_W = 0.33, 0.81, 0.27
SILL, FLOOR = 0.23, 0.14

MATS = {
    'paint': mat('paint', 0xf5f5f5),
    'glass': mat('glass', 0x243345),
    'lamp': mat('lamp', 0xfff9d6, emissive=True),
    'tail': mat('tail', 0xe6161c, emissive=True),
    'trim': mat('trim', 0x1f1f24),
    'under': mat('under', 0x0d0d0f),
    'chrome': mat('chrome', 0xb4b8be),
    'plate': mat('plate', 0xccd0d6),
}
FACES = {k: [] for k in MATS}


def sub(a, b):
    return tuple(p - q for p, q in zip(a, b))


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def normal(pts):
    """Newell's normal, good for a polygon that is not quite flat."""
    n = [0, 0, 0]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            n[i] += (a[j] - b[j]) * (a[k] + b[k])
    return n


def face(key, pts, out=None):
    """A polygon and its mirror image, wound to face `out`, or away from the car's middle."""
    pts = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-5]
    if len(pts) < 3:
        return
    if out is None:
        c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        out = (c[0], c[1] - 0.55, max(0, c[2] - 1.9) + min(0, c[2] + 2.3))
    if dot(normal(pts), out) < 0:
        pts = pts[::-1]
    FACES[key].append(pts)
    FACES[key].append([(-x, y, z) for x, y, z in reversed(pts)])


def strip(key, a, b, out=None):
    """Quads between two lines of points of the same length."""
    for i in range(len(a) - 1):
        face(key[i] if isinstance(key, list) else key, [a[i], a[i + 1], b[i + 1], b[i]], out)


def solid(key, a, b, skip=()):
    """A closed shape between two matching outlines; `skip` leaves out caps ('a', 'b') or sides (index)."""
    c = [sum(p[i] for p in a + b) / (2 * len(a)) for i in range(3)]
    def put(pts):
        m = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        face(key, pts, sub(m, c))
    if 'a' not in skip:
        put(a)
    if 'b' not in skip:
        put(b)
    for i in range(len(a)):
        if i not in skip:
            j = (i + 1) % len(a)
            put([a[i], a[j], b[j], b[i]])


def block(key, x0, x1, y0, y1, z0, z1, skip=()):
    solid(key, [(x0, y0, z0), (x0, y1, z0), (x0, y1, z1), (x0, y0, z1)],
          [(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)], skip)


def ring(x, y, z, r, n, turn=0.5):
    return [(x + r * math.cos(2 * math.pi * (i + turn) / n), y + r * math.sin(2 * math.pi * (i + turn) / n), z) for i in range(n)]


def at(table, z):
    """A value along the car from (z, value) knots, straight between them."""
    if z <= table[0][0]:
        return table[0][1]
    for (z0, v0), (z1, v1) in zip(table, table[1:]):
        if z <= z1:
            return v0 + (v1 - v0) * (z - z0) / (z1 - z0)
    return table[-1][1]


def rect(key, x0, x1, y0, y1, z):
    face(key, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, z))


# ---- The sides: five rows of points along the car, the lowest running round the wheel arches, with
# one crease (a ledge 1.5 cm deep between the third row and the fourth) from nose to tail ----

ARCH_R = {FRONT: 0.385, REAR: 0.395}


def arch_dz(axle):
    r = ARCH_R[axle]
    d = [r * math.cos(a) for a in (math.asin((SILL - WHEEL_Y) / r), math.radians(20), math.radians(44), math.radians(67))]
    return [-v for v in d] + [0] + d[::-1]


def arch_y(z):
    for axle, r in ARCH_R.items():
        d = abs(z - axle)
        if d < r:
            # The arch's feet are under the hub, where the circle has come back in.
            return SILL if d > arch_dz(axle)[-1] - 1e-6 else WHEEL_Y + math.sqrt(r ** 2 - d ** 2)
    return 0


AF, AR = arch_dz(FRONT), arch_dz(REAR)
F0, F1, R0, R1 = FRONT + AF[0], FRONT + AF[-1], REAR + AR[0], REAR + AR[-1]
TAIL_Z, NOSE_Z = -1.85, 2.42
COWL, CORNER = F0, 1.03
IN_A, IN_B = 0.56, -0.62
ZS = [TAIL_Z, -1.62] + [REAR + d for d in AR] + [IN_B, -0.24, IN_A, CORNER] + [FRONT + d for d in AF] + [2.18, NOSE_Z]

WIDE = [(TAIL_Z, 0.99), (-1.62, 1.015), (REAR, 1.03), (IN_B, 1.022), (-0.24, 0.980), (IN_A, 0.940), (CORNER, 0.945), (FRONT, 0.970), (F1, 0.950), (2.18, 0.905), (NOSE_Z, 0.845)]
CREASE_Y = [(TAIL_Z, 0.70), (REAR, 0.755), (R1, 0.68), (IN_B, 0.665), (IN_A, 0.655), (CORNER, 0.67), (FRONT, 0.735), (1.75, 0.68), (F1, 0.545), (2.18, 0.44), (NOSE_Z, 0.355)]
TOP_X = [(TAIL_Z, 0.955), (REAR, 0.965), (IN_B, 0.935), (IN_A, 0.900), (FRONT, 0.905), (F1, 0.895), (2.18, 0.865), (NOSE_Z, 0.82)]
TOP_Y = [(TAIL_Z, 0.875), (-1.62, 0.900), (REAR, 0.915), (IN_B, 0.890), (IN_A, 0.865), (CORNER, 0.850), (FRONT, 0.800), (1.75, 0.745), (F1, 0.655), (2.18, 0.545), (NOSE_Z, 0.440)]
HOOD = [(COWL, 0.835), (2.50, 0.425)]
SILL_Y = [(TAIL_Z, 0.32), (R0, SILL), (F1, SILL), (NOSE_Z, 0.24)]


def side(row, z):
    x, y, a = at(WIDE, z), at(CREASE_Y, z), arch_y(z)
    if row == 0:
        return (x - 0.03, max(at(SILL_Y, z), a), z)
    if row == 1:
        return (x - 0.012, max(min(0.36, y - 0.06), a + 0.012), z)
    if row == 2:
        return (x, y, z)
    if row == 3:
        return (x - 0.016, y + 0.010, z)
    return (at(TOP_X, z), at(TOP_Y, z), z)


rows = [[side(r, z) for z in ZS] for r in range(5)]
for r in range(4):
    for i, z in enumerate(ZS[:-1]):
        if not (r == 1 and IN_B <= z < IN_A):
            strip('paint', rows[r][i:i + 2], rows[r + 1][i:i + 2], (0.3, 1, 0) if r == 2 else (1, 0, 0))

# The strakes: the side between the sill and the crease is open from the door back to the intake, a
# dark channel running deeper toward the wheel, with five painted fins standing across it.
run = [z for z in ZS if IN_B <= z <= IN_A]
DEPTH = [(IN_B, 0.16), (IN_A, 0.0)]


def floor_of(row, z):
    x, y, _ = side(row, z)
    return (x - at(DEPTH, z), y, z)


low, high = [side(1, z) for z in run], [side(2, z) for z in run]
back_low, back_high = [floor_of(1, z) for z in run], [floor_of(2, z) for z in run]
strip('under', back_low, back_high, (1, 0, 0))
strip('under', low, back_low, (0, 1, 0))
strip('under', high, back_high, (0, -1, 0))
face('under', [low[0], high[0], back_high[0], back_low[0]], (0, 0, 1))
for k in range(5):
    t = (k + 0.62) / 5.25
    outer, inner = [], []
    for z, a, b in zip(run, low, high):
        y = a[1] + (b[1] - a[1]) * t
        x = a[0] + (b[0] - a[0]) * t
        outer.append((x, y, z))
        inner.append((x - at(DEPTH, z) * 0.7, y, z))
    H = 0.011
    lift = lambda pts, d: [(x, y + d, z) for x, y, z in pts]
    strip('paint', lift(outer, -H), lift(outer, H), (1, 0, 0))
    strip('paint', lift(outer, H), lift(inner, H), (0, 1, 0))
    strip('under', lift(outer, -H), lift(inner, -H), (0, -1, 0))

for axle, dz, wall_x in ((FRONT, AF, 0.50), (REAR, AR, 0.645)):
    edge = [side(0, axle + d) for d in dz]
    edge = [(edge[0][0], FLOOR, edge[0][2])] + edge + [(edge[-1][0], FLOOR, edge[-1][2])]
    # The hood is lower than the arch inboard of the front fender: the well stays under it.
    inner = [(wall_x, min(y, at(HOOD, z) - 0.03) if axle == FRONT else y, z) for _, y, z in edge]
    for i in range(len(edge) - 1):
        m = [(edge[i][k] + edge[i + 1][k]) / 2 for k in range(3)]
        face('under', [edge[i], edge[i + 1], inner[i + 1], inner[i]], (0, WHEEL_Y - m[1], axle - m[2]))
    face('under', inner, (1, 0, 0))
for z0, z1, x in ((-1.62, R0, 0.98), (R0, R1, 0.645), (R1, F0, 0.90), (F0, F1, 0.50), (F1, 2.40, 0.80)):
    face('under', [(0, FLOOR, z0), (x, FLOOR, z0), (x, FLOOR, z1), (0, FLOOR, z1)], (0, -1, 0))
SKIRT = [(TAIL_Z, 0.255), (R0, FLOOR + 0.005)]
for zs in ([z for z in ZS if z <= R0 + 1e-6], [z for z in ZS if R1 - 1e-6 <= z <= F0 + 1e-6], [z for z in ZS if z >= F1 - 1e-6]):
    top = [side(0, z) for z in zs]
    strip('trim', top, [(x - 0.012, at(SKIRT, z), z) for x, _, z in top], (1, -0.2, 0))

# ---- The nose: one straight line down from the windshield, with the fenders standing over it ----

EDGE = [(0.76, 0.422, 2.49), (0.42, 0.424, 2.525), (0, 0.428, 2.535)]


def hood(z):
    y = at(HOOD, z)
    return [side(4, z), (0.755, y, z), (0.42, y + 0.004, z), (0, y + 0.008, z)]


hood_z = [z for z in ZS if z >= COWL - 1e-6]
hoods = [hood(z) for z in hood_z]
strip('paint', [h[0] for h in hoods], [h[1] for h in hoods], (0.2, 1, 0))
few = [hoods[0], hoods[-1]]
strip('paint', few[0][1:], few[1][1:], (0, 1, 0))
strip('paint', hoods[-1][1:], EDGE, (0, 1, 0))
face('paint', [hoods[-1][0], hoods[-1][1], EDGE[0]], (0.2, 1, 0))


def on_hood(x, z, lift=0.006):
    return (x, at(HOOD, z) + 0.005 + lift, z)


# The closed pop-up lids: four thin dark lines each.
LX0, LX1, LZ0, LZ1, W = 0.40, 0.725, 2.00, 2.31, 0.013
for x0, x1, z0, z1 in ((LX0, LX1, LZ0, LZ0 + W), (LX0, LX1, LZ1 - W, LZ1), (LX0, LX0 + W, LZ0 + W, LZ1 - W), (LX1 - W, LX1, LZ0 + W, LZ1 - W)):
    face('under', [on_hood(x0, z0), on_hood(x1, z0), on_hood(x1, z1), on_hood(x0, z1)], (0, 1, 0))

# The bumper's thin face with the lamp strips in it, the full-width intake, the splitter.
corner = [side(4, NOSE_Z), side(1, NOSE_Z), side(0, NOSE_Z)]
CHIN, MOUTH = 0.325, 0.205


def nose(y, push=0.0):
    return [(x, y, z + push) for x, _, z in EDGE]


strip('paint', EDGE, nose(CHIN, 0.015), (0.2, 0, 1))
face('paint', [side(4, NOSE_Z), side(3, NOSE_Z), side(2, NOSE_Z), side(1, NOSE_Z), nose(CHIN, 0.015)[0], EDGE[0]], (1, 0, 1))
face('paint', [side(1, NOSE_Z), side(0, NOSE_Z), (0.76, MOUTH, 2.49), nose(CHIN, 0.015)[0]], (1, 0, 1))


def on_nose(x, y, lift):
    """A point in front of the bumper's face between its two outer columns."""
    k = (x - 0.42) / 0.34
    z = EDGE[1][2] + (EDGE[0][2] - EDGE[1][2]) * k + 0.015 * (0.424 - y) / 0.10
    return (x, y, z + lift)


for key, x0, x1, y0, y1, lift in (('trim', 0.425, 0.752, 0.342, 0.408, 0.005), ('lamp', 0.44, 0.738, 0.354, 0.396, 0.010)):
    face(key, [on_nose(x0, y0, lift), on_nose(x1, y0, lift), on_nose(x1, y1, lift), on_nose(x0, y1, lift)], (0.1, 0, 1))
strip('under', nose(CHIN, 0.015), nose(CHIN - 0.01, -0.07), (0, -1, 0))
strip('under', nose(CHIN - 0.01, -0.07), nose(MOUTH - 0.02, -0.07), (0, 0, 1))
face('under', [(0.76, CHIN, 2.505), (0.76, MOUTH - 0.02, 2.49), (0.76, MOUTH - 0.02, 2.42), (0.76, CHIN, 2.42)], (-1, 0, 0))
for x in (0.26, 0.52):
    block('trim', x, x + 0.02, MOUTH - 0.01, CHIN, 2.44, 2.505, (3, 0))
SPLIT = [(0, 2.56), (0.42, 2.55), (0.77, 2.51), (0.87, 2.41), (0.945, F1 + 0.02), (0, F1 + 0.02)]
solid('trim', [(x, 0.150, z) for x, z in SPLIT], [(x, 0.188, z) for x, z in SPLIT], (4, 5))
rect('trim', 0, 0.205, 0.228, 0.322, 2.544)
rect('plate', 0, 0.195, 0.232, 0.318, 2.549)

# ---- The cabin: far forward, a short flat roof, and the buttresses running back from it ----

HEAD_Z, BACK_Z, END_Z = 0.22, -0.40, -1.60
BELT = [(END_Z, 0.80, 0.908), (REAR, 0.83, 0.925), (BACK_Z, 0.845, 0.900), (IN_A, 0.845, 0.880), (CORNER, 0.835, 0.862)]
RAIL = [(END_Z, 0.755, 0.920), (BACK_Z, 0.600, 1.130), (HEAD_Z, 0.600, 1.134)]


def curve(table, z):
    return (at([(k[0], k[1]) for k in table], z), at([(k[0], k[2]) for k in table], z), z)


def cab(z, t):
    """A point on the cabin's side at z: t 0 at the belt, 1 at the rail."""
    a, b = curve(BELT, z), curve(RAIL, z)
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z)


CAB = [z for z in ZS if END_Z <= z <= CORNER]
strip('paint', [side(4, z) for z in [END_Z] + CAB], [cab(z, 0) for z in [END_Z] + CAB], (0.3, 1, 0))
face('paint', [side(4, CORNER), side(4, COWL), hoods[0][1], cab(CORNER, 0)], (0, 1, 0))
crown = [[cab(z, 1), (0.50, y - 0.004, z), (0, y, z)] for z, y in ((BACK_Z, 1.152), (-0.08, 1.160), (HEAD_Z, 1.154))]
for a, b in zip(crown, crown[1:]):
    strip('paint', a, b, (0, 1, 0))

shield = [(0, 0.842, COWL + 0.01), (0.46, 0.838, COWL), (0.765, 0.850, 1.055)]
head = [(0, 1.154, HEAD_Z), (0.50, 1.150, HEAD_Z), (0.560, 1.141, HEAD_Z)]
strip('glass', shield, head, (0, 1, 1))
face('trim', [shield[2], cab(CORNER, 0), cab(HEAD_Z, 0.95), cab(HEAD_Z, 1), head[2]], (0.6, 0.8, 1))
face('trim', [(0, 0.846, COWL), (0.755, 0.838, COWL), cab(CORNER, 0), shield[2], shield[1], shield[0]], (0, 1, 0))

# The side window, its lower line kicking up at the rear, and the buttress's outer skin behind it.
KICK, POINT, TOP_B = -0.12, cab(-0.50, 0.58), -0.36
face('glass', [cab(KICK, 0), cab(IN_A, 0), cab(CORNER, 0), cab(HEAD_Z, 0.95), cab(TOP_B, 0.95), POINT], (1, 0.4, 0))
face('paint', [cab(HEAD_Z, 0.95), cab(HEAD_Z, 1), cab(BACK_Z, 1), cab(TOP_B, 0.95)], (1, 0.4, 0))
face('paint', [cab(TOP_B, 0.95), cab(BACK_Z, 1), cab(-0.72, 1), POINT], (1, 0.4, 0))
face('paint', [POINT, cab(-0.72, 1), cab(-0.72, 0), cab(BACK_Z, 0), cab(KICK, 0)], (1, 0.4, 0))
tail_of = (-0.72, REAR, END_Z)
strip('paint', [cab(z, 0) for z in tail_of], [cab(z, 1) for z in tail_of], (1, 0.4, 0))

# The buttress's top edge and inner wall, the rear window between the two, and the slats.
IN = 0.055
ridge = [cab(z, 1) for z in (BACK_Z, -0.72, REAR, END_Z)]
inner_top = [(x - IN, y + 0.004, z) for x, y, z in ridge]
DECK = [(END_Z, 0.905), (-0.60, 0.915)]
inner_low = [(x, at(DECK, z), z) for x, _, z in inner_top]
strip('paint', ridge, inner_top, (0, 1, 0))
strip('paint', inner_top, inner_low, (-1, 0, 0))
WX = inner_top[0][0]
face('glass', [(0, 1.150, BACK_Z), (WX, 1.134, BACK_Z), (WX, 0.915, -0.56), (0, 0.915, -0.56)], (0, 0.3, -1))
strip('under', inner_low, [(0, y, z) for _, y, z in inner_low], (0, 1, 0))
for k in range(6):
    z = -0.66 - k * 0.155
    x = curve(RAIL, z - 0.05)[0] - IN + 0.01
    y = at([(END_Z, 0.905), (-0.60, 0.965)], z)
    front, rear = (y + 0.004, z), (y + 0.022, z - 0.105)
    face('trim', [(0, front[0], front[1]), (x, front[0], front[1]), (x, rear[0], rear[1]), (0, rear[0], rear[1])], (0, 1, 0))
    face('trim', [(0, rear[0], rear[1]), (x, rear[0], rear[1]), (x, rear[0] - 0.02, rear[1]), (0, rear[0] - 0.02, rear[1])], (0, 0, -1))

# ---- The tail ----

BACK, HALF = -1.925, 0.935
EDGE_Y, GRILLE, BUMPER = 0.868, 0.595, 0.465
LIP = [(0.945, 0.920, -1.935), (0, 0.930, -1.935)]
deck = [cab(END_Z, 0), cab(END_Z, 1), (0, 0.912, END_Z)]
aft = [(0.88, 0.888, TAIL_Z), (0.70, 0.888, TAIL_Z), (0, 0.892, TAIL_Z)]
strip('paint', deck, aft, (0, 1, 0))
face('paint', [side(4, END_Z), side(4, -1.62), side(4, TAIL_Z), aft[0], deck[0]], (0.2, 1, 0))
face('paint', [aft[0], aft[1], aft[2], LIP[1], LIP[0]], (0, 1, 0.3))
face('paint', [side(4, TAIL_Z), aft[0], LIP[0]], (0.5, 1, 0))
face('paint', [LIP[0], LIP[1], (0, EDGE_Y, BACK), (HALF, EDGE_Y, BACK)], (0, 0, -1))
face('paint', [side(4, TAIL_Z), LIP[0], (HALF, EDGE_Y, BACK), side(3, TAIL_Z)], (1, 0, -0.6))
face('paint', [side(3, TAIL_Z), (HALF, EDGE_Y, BACK), (HALF, GRILLE, BACK), side(2, TAIL_Z)], (1, 0, -0.6))
face('paint', [side(2, TAIL_Z), (HALF, GRILLE, BACK), (HALF, BUMPER, BACK - 0.01), side(1, TAIL_Z)], (1, 0, -0.6))
face('paint', [side(1, TAIL_Z), (HALF, BUMPER, BACK - 0.01), (0.90, 0.32, -1.87), side(0, TAIL_Z)], (1, 0, -0.6))

# The grille: a black box across the whole back, four round lamps in it and five thin slats over them.
DEEP = BACK + 0.06
rect('under', 0, HALF - 0.02, GRILLE, EDGE_Y, DEEP)
face('under', [(0, GRILLE, BACK), (HALF, GRILLE, BACK), (HALF - 0.02, GRILLE, DEEP), (0, GRILLE, DEEP)], (0, 1, 0))
face('under', [(0, EDGE_Y, BACK), (HALF, EDGE_Y, BACK), (HALF - 0.02, EDGE_Y, DEEP), (0, EDGE_Y, DEEP)], (0, -1, 0))
face('under', [(HALF, GRILLE, BACK), (HALF, EDGE_Y, BACK), (HALF - 0.02, EDGE_Y, DEEP), (HALF - 0.02, GRILLE, DEEP)], (-1, 0, 0))
LAMP_Y = (GRILLE + EDGE_Y) / 2
for x in (0.775, 0.535):
    face('tail', ring(x, LAMP_Y, BACK + 0.028, 0.102, 12), (0, 0, -1))
for k in range(5):
    y, h = LAMP_Y + (k - 2) * 0.050, 0.0065
    face('trim', [(0, y - h, BACK), (HALF, y - h, BACK), (HALF, y + h, BACK), (0, y + h, BACK)], (0, 0, -1))
    face('trim', [(0, y + h, BACK), (HALF, y + h, BACK), (HALF - 0.01, y + h, BACK + 0.02), (0, y + h, BACK + 0.02)], (0, 1, 0))

face('paint', [(0, GRILLE, BACK), (HALF, GRILLE, BACK), (HALF, BUMPER, BACK - 0.01), (0, BUMPER, BACK - 0.01)], (0, 0, -1))
rect('trim', 0, 0.235, 0.478, 0.584, BACK - 0.012)
rect('plate', 0, 0.22, 0.482, 0.580, BACK - 0.017)

# The diffuser, four fins under it, and the four tips in a block at its middle (TIPS in exhaust-fx.js).
face('trim', [(0, BUMPER, BACK - 0.01), (HALF, BUMPER, BACK - 0.01), (0.90, 0.44, -1.885), (0, 0.44, -1.885)], (0, -1, -1))
face('under', [(0, 0.44, -1.885), (0.90, 0.44, -1.885), (0.90, 0.32, -1.87), (0.88, FLOOR, -1.62), (0, FLOOR, -1.62)], (0, 0, -1))
face('trim', [(0.90, 0.32, -1.87), side(0, TAIL_Z), (0.978, 0.255, TAIL_Z), (0.88, FLOOR, -1.62)], (0, 0, -1))
for x in (0.42, 0.70):
    solid('trim', [(x, 0.45, -1.90), (x, 0.185, -1.90), (x, 0.13, -1.62), (x, 0.20, -1.62)],
          [(x + 0.025, 0.45, -1.90), (x + 0.025, 0.185, -1.90), (x + 0.025, 0.13, -1.62), (x + 0.025, 0.20, -1.62)], (3,))
block('trim', 0, 0.355, 0.315, 0.455, -1.915, -1.70, ('a', 0))
N = 8
for x in (0.10, 0.26):
    root, outer, hole = (ring(x, 0.388, z, r, N) for z, r in ((-1.90, 0.060), (-1.985, 0.060), (-1.985, 0.045)))
    for i in range(N):
        j = (i + 1) % N
        m = [(outer[i][k] + outer[j][k]) / 2 for k in range(2)]
        face('chrome', [root[i], root[j], outer[j], outer[i]], (m[0] - x, m[1] - 0.388, 0))
        face('chrome', [outer[i], outer[j], hole[j], hole[i]], (0, 0, -1))
    face('under', [(a, b, z + 0.003) for a, b, z in hole], (0, 0, -1))

# ---- Mirrors and the door lines ----

solid('trim', [(0.80, 0.868, 0.90), (0.80, 0.882, 0.90), (0.80, 0.882, 0.875), (0.80, 0.868, 0.875)],
      [(0.955, 0.950, 0.87), (0.955, 0.964, 0.87), (0.955, 0.964, 0.845), (0.955, 0.950, 0.845)], ('a', 'b'))
solid('trim', [(0.935, 0.940, 0.90), (0.935, 1.005, 0.88), (0.935, 1.010, 0.80), (0.935, 0.935, 0.80)],
      [(1.055, 0.955, 0.86), (1.055, 1.005, 0.85), (1.065, 1.010, 0.80), (1.065, 0.945, 0.80)])


def line(z0, z1, from_row, w=0.015):
    """A dark shut line up the side from row `from_row` at z0 to the shoulder at z1."""
    pts = []
    for k in range(from_row, 5):
        z = z0 + (z1 - z0) * (k - from_row) / max(1, 4 - from_row)
        x, y, _ = side(k, z)
        pts.append((x + 0.006, y, z))
    strip('under', [(x, y, z - w / 2) for x, y, z in pts], [(x, y, z + w / 2) for x, y, z in pts], (1, 0, 0))


line(0.90, 0.97, 0)
line(-0.36, -0.30, 2)

for key, faces in FACES.items():
    poly(key, MATS[key], faces)

result = export('vespera_gt', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models', 'vespera_gt.json'))
result['triangles'] = result['verts'] // 3
