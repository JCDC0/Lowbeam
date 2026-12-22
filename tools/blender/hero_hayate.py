"""
Hayate RS-4 (hayate_rs4): the player's first car, a fictional mid 1990s rally homologation sedan (C10).
Short, boxy and upright: a tall greenhouse on thin pillars, a blunt nose with a pale intercooler in an
open mouth, a big hood scoop, stepped box flares with flat tops, mud flaps, a short high trunk, tall
lamps at the corners and a two-level wing on upright end plates.
Run after kit.py; writes assets/models/hayate_rs4.json. Drawn by ?hero=hayate:hayate_rs4.

The car's own frame: y up, ground at 0, +z the front, +x the car's left, the origin under the center
of gravity. Only the left half is written down: `face` adds every polygon and its mirror image; the
single exhaust tip is the one part on one side. No wheels: CarModel makes them. The windshield's base
and header stand where the lofted body has them (z 0.86 and 0.08), since the cockpit and its camera
are still solved from the loft.
"""

clear()

import os

FRONT, REAR = 1.06, -1.46
WHEEL_Y, WHEEL_X, TIRE_W = 0.31, 0.74, 0.21
ARCH_R = 0.365
SILL = 0.25

MATS = {
    'paint': mat('paint', 0xf5f5f5),
    'glass': mat('glass', 0x243345),
    'lamp': mat('lamp', 0xfff9d6, emissive=True),
    'tail': mat('tail', 0xe6161c, emissive=True),
    'trim': mat('trim', 0x1f1f24),
    'under': mat('under', 0x0d0d0f),
    'chrome': mat('chrome', 0xb4b8be),
    'plate': mat('plate', 0xccd0d6),
    'lens': mat('lens', 0x98a4ae),
    'signal': mat('signal', 0xff8f0f),
    'cooler': mat('cooler', 0xa4aab0),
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


def face(key, pts, out=None, twin=True):
    """A polygon and (unless `twin` is off) its mirror image, wound to face `out`, or away from the car's middle."""
    pts = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-5]
    if len(pts) < 3:
        return
    if out is None:
        c = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        out = (c[0], c[1] - 0.55, max(0, c[2] - 1.9) + min(0, c[2] + 2.3))
    if dot(normal(pts), out) < 0:
        pts = pts[::-1]
    FACES[key].append(pts)
    if twin:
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


# ---- The sides: five rows of points along the car, the lowest running round the wheel arches. The
# flares stand 6 cm out up to a flat ledge at one height (between the third row and the fourth), which
# steps back to the doors and drops down into the bumpers. ----

A0 = math.asin((SILL - WHEEL_Y) / ARCH_R)
ARCH = [A0, math.radians(20), math.acos((FRONT - 0.79) / ARCH_R), math.acos((FRONT - 0.86) / ARCH_R), math.radians(74), math.pi / 2]
ARCH_DZ = [-ARCH_R * math.cos(a) for a in ARCH] + [ARCH_R * math.cos(a) for a in reversed(ARCH[:-1])]
F0, F1 = FRONT + ARCH_DZ[0], FRONT + ARCH_DZ[-1]
R0, R1 = REAR + ARCH_DZ[0], REAR + ARCH_DZ[-1]
FULL, END = 0.43, 0.475
TAIL_Z, NOSE_Z = -2.37, 1.80
BUMP_R, BUMP_F = -2.00, 1.59
COWL, CORNER = 0.86, 0.79
ZS = [TAIL_Z, BUMP_R, REAR - FULL] + [REAR + d for d in ARCH_DZ] + [REAR + FULL, REAR + END, -0.30,
      FRONT - END, FRONT - FULL] + [FRONT + d for d in ARCH_DZ] + [FRONT + FULL, BUMP_F, NOSE_Z]


def flank(tail, bump, door, flare, nose):
    return [(TAIL_Z, tail), (BUMP_R, bump), (REAR - FULL, flare), (REAR + FULL, flare), (REAR + END, door),
            (FRONT - END, door), (FRONT - FULL, flare), (FRONT + FULL, flare), (BUMP_F, bump), (NOSE_Z, nose)]


ROW_X = [
    flank(0.835, 0.875, 0.825, 0.90, 0.82),
    flank(0.845, 0.88, 0.830, 0.90, 0.83),
    flank(0.845, 0.88, 0.842, 0.90, 0.83),
    flank(0.80, 0.838, 0.841, 0.841, 0.79),
    flank(0.785, 0.815, 0.822, 0.822, 0.775),
]
LEDGE = [(TAIL_Z, 0.60), (BUMP_R, 0.605), (REAR - FULL, 0.73), (FRONT + FULL, 0.725), (BUMP_F, 0.605), (NOSE_Z, 0.60)]
ROW_Y = [
    [(TAIL_Z, 0.30), (REAR - FULL, SILL), (FRONT + FULL, SILL), (NOSE_Z, 0.26)],
    [(TAIL_Z, 0.45), (NOSE_Z, 0.45)],
    LEDGE,
    [(z, y + 0.006) for z, y in LEDGE],
    [(TAIL_Z, 0.965), (REAR, 0.975), (CORNER, 0.945), (FRONT, 0.905), (FRONT + END, 0.825), (NOSE_Z, 0.745)],
]


def arch_y(z):
    for axle in (FRONT, REAR):
        d = abs(z - axle)
        if d < ARCH_R:
            return max(SILL, WHEEL_Y + math.sqrt(ARCH_R ** 2 - d ** 2))
    return 0


def side(row, z):
    y = at(ROW_Y[row], z)
    if row < 2 and arch_y(z) > SILL - 0.001:
        y = max(y, arch_y(z) + (0, 0.02)[row])
    return (at(ROW_X[row], z), y, z)


rows = [[side(r, z) for z in ZS] for r in range(5)]
for r in range(4):
    strip('paint', rows[r], rows[r + 1], (0.3, 1, 0) if r == 2 else (1, 0, 0))


def on_side(z, y, lift):
    """A point standing `lift` out of the side at (z, y), for the parts laid on it."""
    p = [side(r, z) for r in range(5)]
    for a, b in zip(p, p[1:]):
        if y <= b[1]:
            return (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + lift, y, z)
    return (p[4][0] + lift, y, z)


# Wheel wells: a dark lip round the arch and the wall behind the tire, deeper in front for full lock.
for axle, wall_x in ((FRONT, 0.47), (REAR, 0.60)):
    edge = [side(0, axle + d) for d in ARCH_DZ]
    edge = [(edge[0][0], 0.17, edge[0][2])] + edge + [(edge[-1][0], 0.17, edge[-1][2])]
    inner = [(wall_x, y, z) for _, y, z in edge]
    for i in range(len(edge) - 1):
        m = [(edge[i][k] + edge[i + 1][k]) / 2 for k in range(3)]
        face('under', [edge[i], edge[i + 1], inner[i + 1], inner[i]], (0, WHEEL_Y - m[1], axle - m[2]))
    face('under', inner, (1, 0, 0))

for z0, z1, x in ((-2.38, R0, 0.82), (R0, R1, 0.60), (R1, F0, 0.82), (F0, F1, 0.47), (F1, 1.88, 0.78)):
    face('under', [(0, 0.18, z0), (x, 0.18, z0), (x, 0.18, z1), (0, 0.18, z1)], (0, -1, 0))

# Mud flaps, 7 cm behind the tire's reach at full lock (0.315 m from the axle at 0.6 rad).
for axle in (FRONT, REAR):
    block('trim', 0.63, 0.905, 0.09, 0.31, axle - 0.40, axle - 0.384)

# ---- Hood and nose ----

HOOD_Y = [(COWL, 0.955), (FRONT, 0.93), (FRONT + END, 0.85), (NOSE_Z, 0.785)]


def hood(z):
    y = at(HOOD_Y, z)
    return [side(4, z), (0.66, y, z), (0, y + 0.008, z)]


FACE_Z, BUMPER_Z = 1.90, 1.94
EDGE = [side(4, NOSE_Z), (0.72, 0.75, FACE_Z), (0, 0.755, FACE_Z)]
hoods = [hood(z) for z in ZS if z > COWL - 0.001] + [EDGE]
for a, b in zip(hoods, hoods[1:]):
    strip('paint', a, b, (0, 1, 0))


def hood_at(x, z, lift):
    a, b = hood(z)[1:]
    return (x, b[1] + (a[1] - b[1]) * x / a[0] + lift, z)


def pocket(key, back, x0, x1, y0, y1, z, depth):
    """A hole going `depth` into a flat end face at z (its sign: + for the nose, - for the tail)."""
    s = 1 if z > 0 else -1
    zi = z - s * depth
    a = [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]
    b = [(x, y, zi) for x, y, _ in a]
    for i, out in enumerate(((0, 1, 0), (-1, 0, 0), (0, -1, 0), (1, 0, 0))):
        if not (i == 3 and x0 == 0):
            j = (i + 1) % 4
            face(key, [a[i], a[j], b[j], b[i]], out)
    face(back, b, (0, 0, s))


def rect(key, x0, x1, y0, y1, z):
    face(key, [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], (0, 0, z))


# The lamp band: the grille's frame stands forward, the lamps are stepped back in a dark housing.
rect('trim', 0.30, 0.72, 0.60, 0.75, FACE_Z)
for x0, x1 in ((0.345, 0.515), (0.54, 0.705)):
    rect('lamp', x0, x1, 0.625, 0.725, FACE_Z + 0.008)
face('signal', [side(3, NOSE_Z), side(4, NOSE_Z), (0.72, 0.75, FACE_Z), (0.72, 0.60, FACE_Z)], (0.5, 0, 1))
block('paint', 0, 0.31, 0.60, 0.757, FACE_Z - 0.03, FACE_Z + 0.032, ('a',))
rect('under', 0, 0.275, 0.645, 0.705, FACE_Z + 0.036)

# The bumper: a wide mouth with the intercooler in it, a fog lamp deep in each side.
corner = [side(2, NOSE_Z), side(1, NOSE_Z), side(0, NOSE_Z)]
face('paint', [side(3, NOSE_Z), side(2, NOSE_Z), (0.76, 0.60, BUMPER_Z), (0, 0.60, BUMPER_Z), (0, 0.60, FACE_Z), (0.72, 0.60, FACE_Z)], (0, 1, 0))
strip('paint', corner, [(0.76, 0.60, BUMPER_Z), (0.76, 0.45, BUMPER_Z), (0.76, 0.26, BUMPER_Z)], (0.6, 0, 1))
MX, FX0, FX1, HY0, HY1 = 0.44, 0.51, 0.70, 0.305, 0.51
rect('paint', 0, 0.76, HY1, 0.60, BUMPER_Z)
rect('paint', 0, 0.76, 0.26, HY0, BUMPER_Z)
rect('paint', MX, FX0, HY0, HY1, BUMPER_Z)
rect('paint', FX1, 0.76, HY0, HY1, BUMPER_Z)
pocket('under', 'under', 0, MX, HY0, HY1, BUMPER_Z, 0.10)
rect('cooler', 0, 0.37, 0.325, 0.485, BUMPER_Z - 0.055)
for y in (0.37, 0.41, 0.45):
    rect('trim', 0, 0.37, y - 0.006, y + 0.006, BUMPER_Z - 0.050)
pocket('under', 'under', FX0, FX1, HY0, HY1, BUMPER_Z, 0.06)
face('lamp', ring((FX0 + FX1) / 2, (HY0 + HY1) / 2, BUMPER_Z - 0.045, 0.062, 8), (0, 0, 1))
# The dark lip under it, running round to the wheel.
LIP = [(0, 0.262, BUMPER_Z + 0.01), (0.77, 0.262, BUMPER_Z + 0.01)] + [side(0, z) for z in (NOSE_Z, BUMP_F, FRONT + FULL, F1)]
strip('trim', LIP, [(x, 0.18, z) for x, _, z in LIP], (0.3, 0, 1))
face('trim', [(0, 0.262, BUMPER_Z - 0.01), (0.76, 0.262, BUMPER_Z - 0.01), LIP[1], LIP[0]], (0, 1, 0))

# The scoop, its mouth open to the front, and a louver patch on each side of it.
S0, S1 = 1.02, 1.42
rear_edge, front_low = hood_at(0.25, S0, 0.002), hood_at(0.27, S1, 0)
front_top = (0.24, front_low[1] + 0.085, S1 - 0.02)
face('paint', [(0, rear_edge[1] + 0.004, S0), rear_edge, front_top, (0, front_top[1] + 0.006, S1 - 0.02)], (0, 1, 0))
face('paint', [rear_edge, front_low, front_top], (1, 0.3, 0))
face('paint', [(0, front_low[1], S1), front_low, front_top, (0, front_top[1] + 0.006, S1 - 0.02)], (0, 0, 1))
face('under', [(0, front_low[1] + 0.018, S1 + 0.003), (0.235, front_low[1] + 0.016, S1 + 0.003), (0.215, front_top[1] - 0.016, S1 - 0.010), (0, front_top[1] - 0.012, S1 - 0.010)], (0, 0, 1))
face('under', [hood_at(x, z, 0.008) for x, z in ((0.36, 1.16), (0.58, 1.16), (0.58, 1.44), (0.36, 1.44))], (0, 1, 0))
for z in (1.21, 1.30, 1.39):
    face('paint', [hood_at(0.375, z - 0.03, 0.010), hood_at(0.565, z - 0.03, 0.010), hood_at(0.565, z + 0.02, 0.028), hood_at(0.375, z + 0.02, 0.028)], (0, 1, 0))

# ---- The cabin: upright, thin painted pillars, near-flat glass ----

SCREEN_Z, HEAD_Z, BACK_Z = -1.78, 0.08, -1.24
BELT_X = [(SCREEN_Z, 0.765), (-1.30, 0.785), (-0.30, 0.79), (CORNER, 0.77)]
BELT_Y = [(SCREEN_Z, 1.0), (-1.30, 0.99), (-0.30, 0.975), (CORNER, 0.962)]


def belt(z):
    return (at(BELT_X, z), at(BELT_Y, z), z)


def rail(z, drop=0.0):
    """The roof's edge at z, `drop` down the side glass."""
    k = drop / 0.43
    r = (at([(BACK_Z, 0.635), (-0.5, 0.65), (HEAD_Z, 0.64)], z), at([(BACK_Z, 1.395), (-0.5, 1.412), (HEAD_Z, 1.40)], z))
    return (r[0] + 0.145 * k, r[1] - drop, z)


CAB = [z for z in ZS if SCREEN_Z <= z <= CORNER + 1e-6]
CAB = [SCREEN_Z] + CAB
strip('paint', [side(4, z) for z in CAB], [belt(z) for z in CAB], (0.3, 1, 0))

ROOF_Z = (BACK_Z, -0.5, HEAD_Z)
ROOF_Y = (1.415, 1.442, 1.425)
crown = [[rail(z), (0.52, y - 0.006, z), (0, y, z)] for z, y in zip(ROOF_Z, ROOF_Y)]
for a, b in zip(crown, crown[1:]):
    strip('paint', a, b, (0, 1, 0))
strip('paint', [rail(z) for z in ROOF_Z], [rail(z, 0.035) for z in ROOF_Z], (1, 0, 0))

shield = [(0, 0.955, COWL + 0.01), (0.45, 0.953, COWL), (0.71, 0.960, 0.815)]
head = [(0, 1.425, HEAD_Z), (0.52, 1.419, HEAD_Z), (0.60, 1.408, HEAD_Z)]
strip('glass', shield, head, (0, 1, 1))
face('paint', [shield[2], belt(CORNER), rail(HEAD_Z, 0.035), rail(HEAD_Z), head[2]], (0.6, 0.6, 1))
face('trim', [(0, 0.964, COWL), (0.66, 0.957, COWL), side(4, COWL), side(4, CORNER), belt(CORNER), shield[2], shield[1], shield[0]], (0, 1, 0))

screen = [(0, 1.005, SCREEN_Z), (0.63, 1.0, SCREEN_Z)]
strip('glass', screen, [(0, 1.415, BACK_Z), (0.52, 1.409, BACK_Z)], (0, 1, -1))
QUARTER = -1.36
face('paint', [screen[1], belt(SCREEN_Z), rail(BACK_Z), (0.52, 1.409, BACK_Z)], (0.6, 0.4, -1))
face('paint', [belt(SCREEN_Z), belt(QUARTER), rail(BACK_Z + 0.06, 0.035), rail(BACK_Z, 0.035), rail(BACK_Z)], (1, 0.3, 0))


def pane(key, z0, z1, t0, t1):
    face(key, [belt(z0), belt(z1), rail(t1, 0.035), rail(t0, 0.035)], (1, 0.3, 0))


pane('glass', -0.27, CORNER, -0.27, HEAD_Z)
pane('trim', -0.35, -0.27, -0.35, -0.27)
pane('glass', -1.10, -0.35, -1.02, -0.35)
pane('trim', -1.14, -1.10, -1.06, -1.02)
pane('glass', QUARTER, -1.14, BACK_Z + 0.06, -1.06)

# The vent at the front of the roof: dark, so it reads on the light paints.
solid('trim', [(0, 1.425, 0.02), (0, 1.49, -0.02), (0, 1.445, -0.24)], [(0.17, 1.422, 0.02), (0.15, 1.485, -0.02), (0.17, 1.436, -0.24)], ('a', 2))

# ---- Trunk and tail ----

BACK, REAR_BUMP = -2.42, -2.46
HALF = 0.76
DECK_Z = [z for z in ZS if z < SCREEN_Z] + [SCREEN_Z]


def deck_row(z):
    y = at([(TAIL_Z, 0.985), (SCREEN_Z, 1.0)], z)
    return [side(4, z), (at([(TAIL_Z, 0.72), (SCREEN_Z, 0.765)], z), y, z), (0, y + 0.006, z)]


decks = [[side(4, TAIL_Z), (HALF, 0.965, BACK), (0, 0.975, BACK)]] + [deck_row(z) for z in DECK_Z]
for a, b in zip(decks, decks[1:]):
    strip('paint', a, b, (0, 1, 0))
face('paint', [side(3, TAIL_Z), side(4, TAIL_Z), (HALF, 0.965, BACK), (HALF, 0.60, BACK)], (0.6, 0, -1))

# The panel round the plate's recess, then the lamps: red over clear in one dark frame at the corner.
PX, PY0, PY1, LX = 0.235, 0.675, 0.865, 0.545
face('paint', [(0, PY1, BACK), (LX, PY1, BACK), (LX, 0.968, BACK), (0, 0.975, BACK)], (0, 0, -1))
rect('paint', PX, LX, PY0, PY1, BACK)
rect('paint', 0, LX, 0.60, PY0, BACK)
pocket('trim', 'trim', 0, PX, PY0, PY1, BACK, 0.035)
rect('plate', 0, 0.165, 0.688, 0.852, BACK + 0.027)
block('trim', 0, 0.26, 0.885, 0.91, BACK - 0.014, BACK, ('a',))
rect('trim', LX, HALF, 0.60, 0.966, BACK)
for key, y0, y1 in (('tail', 0.735, 0.945), ('lens', 0.625, 0.722)):
    x0, x1, z = LX + 0.018, HALF - 0.012, BACK - 0.014
    solid(key if key == 'lens' else 'trim', [(x0, y0, BACK), (x1, y0, BACK), (x1, y1, BACK), (x0, y1, BACK)],
          [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], ('a', 'b'))
    rect(key, x0, x1, y0, y1, z)

# The squared bumper, its dark lower lip and the notch the exhaust comes out of.
face('paint', [side(3, TAIL_Z), side(2, TAIL_Z), (0.785, 0.60, REAR_BUMP), (0, 0.60, REAR_BUMP), (0, 0.60, BACK), (HALF, 0.60, BACK)], (0, 1, 0))
rect('paint', 0, 0.785, 0.345, 0.60, REAR_BUMP)
face('paint', [side(2, TAIL_Z), side(1, TAIL_Z), (0.785, 0.345, REAR_BUMP), (0.785, 0.60, REAR_BUMP)], (0.6, 0, -1))
face('paint', [side(1, TAIL_Z), side(0, TAIL_Z), (0.785, 0.30, REAR_BUMP), (0.785, 0.345, REAR_BUMP)], (0.6, 0, -1))
face('trim', [side(0, TAIL_Z), (0.835, 0.20, TAIL_Z), (0.785, 0.20, REAR_BUMP + 0.01), (0.785, 0.30, REAR_BUMP)], (0.6, 0, -1))
face('trim', [side(0, TAIL_Z), side(0, BUMP_R), (0.862, 0.19, BUMP_R), (0.835, 0.20, TAIL_Z)], (1, 0, 0))
face('trim', [side(0, BUMP_R), side(0, REAR - FULL), side(0, R0), (0.90, 0.18, R0), (0.862, 0.19, BUMP_R)], (1, 0, 0))
face('trim', [(0, 0.345, REAR_BUMP), (0.785, 0.345, REAR_BUMP), (0.785, 0.20, REAR_BUMP + 0.01), (0, 0.20, REAR_BUMP + 0.01)], (0, 0, -1))
rect('trim', 0, 0.40, 0.445, 0.462, REAR_BUMP - 0.005)

# One big tip on the car's right, where the game's flame comes out (TIPS in exhaust-fx.js).
TX, TY, N = -0.5, 0.27, 12
root, outer, hole = ring(TX, TY, -2.40, 0.078, N), ring(TX, TY, -2.505, 0.078, N), ring(TX, TY, -2.505, 0.060, N)
face('under', ring(TX, TY + 0.004, REAR_BUMP - 0.004, 0.098, N), (0, 0, -1), twin=False)
for i in range(N):
    j = (i + 1) % N
    m = [(outer[i][k] + outer[j][k]) / 2 for k in range(2)]
    face('chrome', [root[i], root[j], outer[j], outer[i]], (m[0] - TX, m[1] - TY, 0), twin=False)
    face('chrome', [outer[i], outer[j], hole[j], hole[i]], (0, 0, -1), twin=False)
face('under', [(x, y, z + 0.003) for x, y, z in hole], (0, 0, -1), twin=False)

# ---- The wing: two planes between upright end plates that stand on the trunk ----

TOP = 1.50
WING = [(-2.10, TOP - 0.035), (-2.20, TOP - 0.012), (-2.41, TOP), (-2.41, TOP - 0.022), (-2.20, TOP - 0.045)]
solid('paint', [(0, y, z) for z, y in WING], [(0.72, y, z) for z, y in WING], ('a', 'b'))
LOWER = [(-2.13, 1.225), (-2.36, 1.25), (-2.36, 1.225), (-2.13, 1.205)]
solid('trim', [(0, y, z) for z, y in LOWER], [(0.72, y, z) for z, y in LOWER], ('a', 'b'))
END_PLATE = [(-2.09, 0.975), (-2.06, 1.50), (-2.43, 1.53), (-2.43, 1.20), (-2.35, 0.965)]
solid('paint', [(0.72, y, z) for z, y in END_PLATE], [(0.745, y, z) for z, y in END_PLATE])

# ---- Skirts, mirrors and the lines on the sides ----

skirt = [(0.862, 0.262, R1 + 0.005), (0.862, 0.262, F0 - 0.04)]
strip('trim', skirt, [(0.872, 0.155, z) for _, _, z in skirt], (1, 0, 0))
strip('trim', skirt, [(0.80, 0.275, z) for _, _, z in skirt], (0, 1, 0))
for x, y, z in skirt:
    face('trim', [(x, y, z), (0.872, 0.155, z), (0.80, 0.155, z), (0.80, 0.275, z)], (0, 0, z + 0.2))

solid('trim', [(0.80, 1.0, 0.70), (0.80, 1.115, 0.68), (0.80, 1.115, 0.58), (0.80, 1.0, 0.58)],
      [(0.955, 1.01, 0.65), (0.965, 1.115, 0.64), (0.965, 1.115, 0.58), (0.955, 1.01, 0.58)])


def line(z0, y0, z1, y1, w=0.016):
    """A dark strip on the side from (z0, y0) to (z1, y1), bent where the side's rows bend."""
    ys = [y0] + [r for r in (side(1, z0)[1], side(2, z0)[1]) if y0 + 0.01 < r < y1 - 0.01] + [y1]
    zs = [z0 + (z1 - z0) * (y - y0) / (y1 - y0) for y in ys]
    strip('under', [on_side(z - w / 2, y, 0.006) for z, y in zip(zs, ys)], [on_side(z + w / 2, y, 0.006) for z, y in zip(zs, ys)], (1, 0, 0))


line(0.555, 0.28, 0.555, 0.94)
line(-0.31, 0.28, -0.31, 0.95)
line(-0.955, 0.28, -0.955, 0.725)
line(-0.955, 0.742, -1.10, 0.955)
for z in (-0.18, -0.88):
    face('under', [on_side(z, 0.83, 0.008), on_side(z + 0.17, 0.83, 0.008), on_side(z + 0.17, 0.865, 0.008), on_side(z, 0.865, 0.008)], (1, 0, 0))

for key, faces in FACES.items():
    poly(key, MATS[key], faces)

result = export('hayate_rs4', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models', 'hayate_rs4.json'))
result['triangles'] = result['verts'] // 3
