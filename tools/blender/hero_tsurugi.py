"""
Tsurugi GT-X (tsurugi_gtx): the player's flagship, a fictional modern Japanese GT (C10).
A wide 2+2 coupe: long hood with a power bulge and two vents, blister arches standing 5 to 6 cm out
of the doors, a floating double bubble roof on dark pillars, a fixed wing on swan-neck struts, and a
back with four round lamps in a dark panel over a deep bumper, a finned diffuser and four big tips.
Run after kit.py; writes assets/models/tsurugi_gtx.json. Drawn by ?hero=tsurugi:tsurugi_gtx.

The car's own frame: y up, ground at 0, +z the front, +x the car's left, the origin under the center
of gravity. Only the left half is written down: `face` adds every polygon and its mirror image, so the
sides match exactly. No wheels: CarModel makes them. The windshield's base and header stand where the
lofted body has them (z 1.0 and 0.2), since the cockpit and its camera are still solved from the loft.
"""

clear()

import os

FRONT, REAR = 1.26, -1.52
WHEEL_Y, WHEEL_X, TIRE_W = 0.335, 0.79, 0.26
ARCH_R = 0.39
SILL = 0.27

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


# ---- The sides: five rows of points along the car, the lowest running round the wheel arches. The
# arches stand out below a ledge (between the third row and the fourth) steeper than the 38 degrees
# the game smooths, so the blisters keep a crisp edge. ----

A0 = math.asin((SILL - WHEEL_Y) / ARCH_R)
A2 = math.acos((FRONT - 1.0) / ARCH_R)
ARCH = [A0, math.radians(20), A2, math.radians(69), math.pi / 2]
ARCH_DZ = [-ARCH_R * math.cos(a) for a in ARCH] + [ARCH_R * math.cos(a) for a in reversed(ARCH[:-1])]
F0, F1 = FRONT + ARCH_DZ[0], FRONT + ARCH_DZ[-1]
R0, R1 = REAR + ARCH_DZ[0], REAR + ARCH_DZ[-1]
TAIL_Z, NOSE_Z = -2.40, 1.93
ZS = [TAIL_Z, -2.18] + [REAR + d for d in ARCH_DZ] + [-1.075, -0.35, 0.3, 0.815] + [FRONT + d for d in ARCH_DZ] + [1.79, NOSE_Z]

# Half widths: the doors at 0.91, the arches out to 0.97, both ends drawn in.
def flank(tail, tail2, rear, door, front, nose2, nose):
    return [(TAIL_Z, tail), (-2.18, tail2), (R0, rear), (R1, rear), (-1.075, door), (0.815, door), (F0, front), (F1, front), (1.79, nose2), (NOSE_Z, nose)]


ROW_X = [
    flank(0.87, 0.93, 0.97, 0.885, 0.965, 0.93, 0.865),
    flank(0.90, 0.955, 0.97, 0.88, 0.965, 0.94, 0.885),
    flank(0.90, 0.955, 0.97, 0.915, 0.965, 0.935, 0.88),
    flank(0.895, 0.915, 0.915, 0.913, 0.91, 0.90, 0.875),
    flank(0.86, 0.885, 0.89, 0.878, 0.885, 0.88, 0.845),
]
ROW_Y = [
    [(TAIL_Z, 0.30), (-2.18, SILL), (F1, SILL), (NOSE_Z, 0.25)],
    [(TAIL_Z, 0.46), (R0, 0.42), (F1, 0.42), (NOSE_Z, 0.44)],
    [(TAIL_Z, 0.69), (R0, 0.68), (-1.075, 0.66), (0.815, 0.64), (F1, 0.62), (NOSE_Z, 0.585)],
    [(TAIL_Z, 0.71), (R0, 0.72), (-1.075, 0.68), (0.815, 0.66), (F1, 0.67), (NOSE_Z, 0.605)],
    [(TAIL_Z, 0.915), (R0, 0.93), (REAR, 0.94), (-1.075, 0.915), (-0.35, 0.895), (0.815, 0.885), (FRONT, 0.872), (F1, 0.80), (1.79, 0.75), (NOSE_Z, 0.69)],
]


def arch_y(z):
    for axle in (FRONT, REAR):
        d = abs(z - axle)
        if d < ARCH_R:
            return max(SILL, WHEEL_Y + math.sqrt(ARCH_R ** 2 - d ** 2))
    return 0


def side(row, z):
    y = at(ROW_Y[row], z)
    if arch_y(z) > SILL - 0.001:
        y = max(y, arch_y(z) + (0, 0.03, 0.06, 0.085, 0)[row])
    return (at(ROW_X[row], z), y, z)


rows = [[side(r, z) for z in ZS] for r in range(5)]
for r in range(4):
    strip('paint', rows[r], rows[r + 1], (1, 0, 0))


def on_side(z, y, lift):
    """A point standing `lift` out of the side at (z, y), for the parts laid on it."""
    p = [side(r, z) for r in range(5)]
    for a, b in zip(p, p[1:]):
        if y <= b[1]:
            return (a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + lift, y, z)
    return (p[4][0] + lift, y, z)


# Wheel wells: a dark lip round the arch and the wall behind the tire.
for axle in (FRONT, REAR):
    edge = [side(0, axle + d) for d in ARCH_DZ]
    wall_x = WHEEL_X - TIRE_W / 2 - 0.03
    edge = [(edge[0][0], 0.17, edge[0][2])] + edge + [(edge[-1][0], 0.17, edge[-1][2])]
    inner = [(wall_x, y, z) for _, y, z in edge]
    for i in range(len(edge) - 1):
        m = [(edge[i][k] + edge[i + 1][k]) / 2 for k in range(3)]
        face('under', [edge[i], edge[i + 1], inner[i + 1], inner[i]], (0, WHEEL_Y - m[1], axle - m[2]))
    face('under', inner, (1, 0, 0))

# The floor, closed between the wells.
for z0, z1, x in ((-2.2, R0, 0.86), (R0, R1, 0.63), (R1, F0, 0.86), (F0, F1, 0.63), (F1, 2.05, 0.8)):
    face('under', [(0, 0.18, z0), (x, 0.18, z0), (x, 0.18, z1), (0, 0.18, z1)], (0, -1, 0))

# ---- Hood and nose ----

HOOD_Z = [1.0] + [z for z in ZS if z > 1.01 and z < NOSE_Z]
CREST = [(1.0, 0.915), (FRONT, 0.892), (F1, 0.832), (1.79, 0.78)]
VALLEY = [(1.0, 0.885), (FRONT, 0.85), (F1, 0.79), (1.79, 0.75)]
BULGE = [(1.0, 0.018), (1.10, 0.045), (F1, 0.05), (1.79, 0.04)]


def hood(z):
    v = at(VALLEY, z)
    b = at(BULGE, z)
    return [side(4, z), (at([(1.0, 0.775), (1.79, 0.75)], z), at(CREST, z), z), (at([(1.0, 0.65), (1.79, 0.62)], z), v, z),
            (0.40, v + 0.006, z), (0.36, v + b, z), (0, v + b + 0.012, z)]


NOSE = [(0.845, 0.69, NOSE_Z), (0.72, 0.685, 2.02), (0.58, 0.672, 2.07), (0.40, 0.67, 2.10), (0.36, 0.68, 2.10), (0, 0.684, 2.10)]
hoods = [hood(z) for z in HOOD_Z] + [NOSE]
for a, b in zip(hoods, hoods[1:]):
    strip('paint', a, b, (0, 1, 0))


def nose_row(y, push, corner):
    return [corner] + [(x, y, z + push) for x, _, z in NOSE[1:4]] + [(0, y, 2.10 + push)]


top = NOSE[:4] + [NOSE[5]]
low = nose_row(0.585, 0.03, rows[2][-1])
chin = nose_row(0.44, 0.05, rows[1][-1])
base = nose_row(0.25, 0.035, rows[0][-1])
strip(['trim', 'trim', 'paint', 'paint'], top, low, (0.2, 0, 1))
face('paint', [NOSE[3], NOSE[4], NOSE[5]], (0, 0, 1))
strip('paint', low, chin, (0.2, 0, 1))
strip(['paint', 'under', 'under', 'under'], chin, base, (0.2, 0, 1))


def mix(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def fwd(p, dx=0.004, dz=0.012):
    return (p[0] + dx, p[1], p[2] + dz)


# The lamps: a slim lit blade in a dark housing that runs back into the fender.
blade_top = [fwd(mix(top[i], low[i], t)) for i, t in ((0, 0.22), (1, 0.34), (2, 0.46))]
blade_low = [fwd(mix(top[i], low[i], t)) for i, t in ((0, 0.52), (1, 0.66), (2, 0.72))]
strip('lamp', blade_top, blade_low, (0.2, 0, 1))
horn = on_side(1.66, 0.735, 0.008)
face('trim', [on_side(NOSE_Z, 0.685, 0.008), on_side(NOSE_Z, 0.59, 0.008), on_side(1.79, 0.655, 0.008), horn, on_side(1.79, 0.728, 0.008)], (1, 0, 0))
face('lamp', [on_side(NOSE_Z, 0.67, 0.014), on_side(NOSE_Z, 0.635, 0.014), on_side(1.75, 0.712, 0.014)], (1, 0, 0))

# The grille: an angular dark mouth over the bumper bar, with two bright-edged slats.
GRILLE = [(0, 0.655, 2.125), (0.29, 0.652, 2.125), (0.385, 0.565, 2.15), (0.30, 0.475, 2.158), (0, 0.475, 2.158)]
face('under', GRILLE, (0, 0, 1))
for y, x, z in ((0.60, 0.33, 2.132), (0.53, 0.33, 2.148)):
    block('trim', 0, x, y - 0.012, y + 0.012, z, z + 0.018, ('a', 'b'))
# The lower mouth: a bar across it, uprights at its thirds, the splitter under it.
strip('trim', [(x, 0.355, z + 0.012) for x, _, z in chin[1:]], [(x, 0.325, z + 0.012) for x, _, z in chin[1:]], (0.2, 0, 1))
solid('paint', [(0.47, 0.44, 2.135), (0.52, 0.44, 2.125), (0.46, 0.25, 2.115), (0.41, 0.25, 2.12)],
      [(0.47, 0.44, 2.158), (0.52, 0.44, 2.148), (0.46, 0.25, 2.140), (0.41, 0.25, 2.146)], ('a',))
SPLIT = [(0, 2.17), (0.42, 2.17), (0.74, 2.09), (0.90, 1.96), (0.93, F1 + 0.02), (0, F1 + 0.02)]
solid('trim', [(x, 0.15, z) for x, z in SPLIT], [(x, 0.185, z) for x, z in SPLIT], (4, 5))
strip('under', base, [(x, 0.18, z - 0.02) for x, _, z in base], (0.2, 0, 1))
face('trim', [rows[0][-1], rows[0][-2], (0.92, 0.18, 1.79), (0.85, 0.18, NOSE_Z)], (1, 0, 0))
face('trim', [rows[0][-2], rows[0][-3], (0.95, 0.18, F1), (0.92, 0.18, 1.79)], (1, 0, 0))


def deck(x, z, lift):
    h = hood(z)
    for a, b in zip(h, h[1:]):
        if x >= b[0]:
            return (x, b[1] + (a[1] - b[1]) * (x - b[0]) / (a[0] - b[0]) + lift, z)


# Two vents in the hood beside the bulge, each a dark slot under two raised slats.
face('under', [deck(0.43, 1.40, 0.010), deck(0.60, 1.40, 0.010), deck(0.57, 1.70, 0.010), deck(0.43, 1.70, 0.010)], (0, 1, 0))
for z in (1.50, 1.62):
    face('trim', [deck(0.43, z - 0.03, 0.012), deck(0.585, z - 0.03, 0.012), deck(0.585, z + 0.015, 0.03), deck(0.43, z + 0.015, 0.03)], (0, 1, 0))

# ---- The cabin ----

SCREEN_Z = R0
BELT_X = [(SCREEN_Z, 0.71), (-1.22, 0.79), (-0.35, 0.80), (ZS[16], 0.775)]
BELT_Y = [(SCREEN_Z, 0.955), (-1.22, 0.935), (-0.35, 0.915), (ZS[16], 0.905)]
COWL = ZS[16]


def belt(z):
    return (at(BELT_X, z), at(BELT_Y, z), z)


cab = [z for z in ZS if SCREEN_Z <= z <= COWL + 1e-6]
strip('paint', [side(4, z) for z in cab], [belt(z) for z in cab], (0.3, 1, 0))
face('paint', [side(4, COWL), side(4, 1.0), hoods[0][1], belt(COWL)], (0, 1, 0))

HEAD = [(0, 1.305, 0.20), (0.31, 1.318, 0.20), (0.55, 1.285, 0.19), (0.61, 1.272, 0.17)]
MID = [(0, 1.322, -0.35), (0.31, 1.342, -0.35), (0.56, 1.310, -0.35), (0.635, 1.288, -0.35)]
BACK = [(0, 1.272, -0.95), (0.31, 1.288, -0.95), (0.54, 1.262, -0.95), (0.61, 1.246, -0.93)]
strip('paint', HEAD, MID, (0, 1, 0))
strip('paint', MID, BACK, (0, 1, 0))
SHIELD = [(0, 0.895, 1.0), (0.42, 0.888, 1.0), (0.705, 0.898, 0.93)]
strip('glass', HEAD[:3], SHIELD, (0, 1, 1))
face('trim', [HEAD[2], HEAD[3], belt(COWL), SHIELD[2]], (0.5, 1, 1))
face('trim', [hoods[0][3], hoods[0][2], hoods[0][1], belt(COWL), SHIELD[2], SHIELD[1]], (0, 1, 0))
SCREEN = [(0, 0.965, SCREEN_Z), (0.36, 0.962, SCREEN_Z), (0.62, 0.958, SCREEN_Z)]
strip('glass', BACK[:3], SCREEN, (0, 1, -1))
face('trim', [SCREEN[2], belt(SCREEN_Z), belt(-1.22), BACK[3], BACK[2]], (0.8, 1, -0.6))


def pane(key, z0, z1, t0, t1):
    """Part of the side glass from belt z0 to z1 and from roof edge z t0 to t1 (z0 the rear)."""
    def edge(z):
        a, b = (MID[3], HEAD[3]) if z > MID[3][2] else (BACK[3], MID[3])
        return mix(a, b, (z - a[2]) / (b[2] - a[2]))
    face(key, [belt(z0), belt(z1), edge(t1), edge(t0)], (1, 0.4, 0))


pane('glass', -0.35, COWL, -0.35, HEAD[3][2])
pane('trim', -0.43, -0.35, -0.42, -0.35)
pane('glass', -1.22, -0.43, BACK[3][2], -0.42)

# ---- Deck and tail ----

DECK_Z = [z for z in ZS if z <= SCREEN_Z]
EDGE_Z, PANEL_Z = -2.47, -2.435
HALF = 0.775


def deck_row(z):
    y = at([(-2.40, 0.932), (SCREEN_Z, 0.955)], z)
    return [side(4, z), (at([(-2.40, 0.76), (SCREEN_Z, 0.71)], z), y, z), (0, y + 0.01, z)]


lip = [(HALF, 0.945, PANEL_Z), (HALF, 0.945, EDGE_Z), (0, 0.955, EDGE_Z)]
decks = [lip] + [deck_row(z) for z in DECK_Z]
for a, b in zip(decks, decks[1:]):
    strip('paint', a, b, (0, 1, 0))

# The tail, top to bottom: the deck's lip, the dark panel, the bumper, the diffuser.
LIP_LOW, PANEL_LOW = 0.895, 0.685
face('paint', [(0, 0.955, EDGE_Z), (HALF, 0.945, EDGE_Z), (HALF, LIP_LOW, EDGE_Z), (0, LIP_LOW, EDGE_Z)], (0, 0, -1))
face('paint', [(0, LIP_LOW, EDGE_Z), (HALF, LIP_LOW, EDGE_Z), (HALF, LIP_LOW, PANEL_Z), (0, LIP_LOW, PANEL_Z)], (0, -1, 0))
face('trim', [(0, LIP_LOW, PANEL_Z), (HALF, LIP_LOW, PANEL_Z), (HALF, PANEL_LOW, PANEL_Z), (0, PANEL_LOW, PANEL_Z)], (0, 0, -1))
face('paint', [(HALF, 0.945, PANEL_Z), (HALF, 0.945, EDGE_Z), (HALF, LIP_LOW, EDGE_Z), (HALF, LIP_LOW, PANEL_Z)], (1, 0, 0))
face('paint', [rows[4][0], (HALF, 0.945, PANEL_Z), (HALF, 0.71, PANEL_Z), rows[3][0]], (0.5, 0, -1))
face('paint', [rows[3][0], (HALF, 0.71, PANEL_Z), (HALF, PANEL_LOW, PANEL_Z), rows[2][0]], (0.5, 0, -1))

BUMPER = [(PANEL_LOW, -2.465), (0.60, -2.49), (0.44, -2.48)]
face('paint', [(0, PANEL_LOW, PANEL_Z), (HALF, PANEL_LOW, PANEL_Z), (HALF, PANEL_LOW, -2.465), (0, PANEL_LOW, -2.465)], (0, 1, 0))
face('paint', [rows[2][0], (HALF, PANEL_LOW, PANEL_Z), (HALF, PANEL_LOW, -2.465)], (0.3, 1, 0))
strip('paint', [(0, y, z) for y, z in BUMPER], [(HALF, y, z) for y, z in BUMPER], (0, 0, -1))
# A dark slot down each corner of the bumper.
face('under', [(0.80, 0.63, -2.476), (0.855, 0.63, -2.438), (0.835, 0.47, -2.445), (0.80, 0.47, -2.468)], (0.5, 0, -1))
corner = [rows[2][0], mix(rows[2][0], rows[1][0], 0.4), rows[1][0]]
strip('paint', [(HALF, y, z) for y, z in BUMPER], corner, (0.5, 0, -1))
face('paint', [(HALF, 0.44, -2.48), rows[1][0], rows[0][0], (0.72, 0.27, -2.43)], (0.5, 0, -1))
face('trim', [rows[0][0], rows[0][1], (0.90, 0.19, -2.18), (0.84, 0.21, -2.38)], (1, 0, 0))
face('trim', [rows[0][1], rows[0][2], (0.93, 0.18, R0), (0.90, 0.19, -2.18)], (1, 0, 0))
face('trim', [(0.72, 0.27, -2.43), rows[0][0], (0.84, 0.21, -2.38), (0.72, 0.20, -2.40)], (0, 0, -1))

face('trim', [(0, 0.44, -2.48), (HALF, 0.44, -2.48), (0.72, 0.41, -2.43), (0, 0.41, -2.43)], (0, -1, -1))
face('under', [(0, 0.41, -2.43), (0.72, 0.41, -2.43), (0.72, 0.18, -2.31), (0, 0.18, -2.31)], (0, 0, -1))
for x in (0.13, 0.69):
    solid('trim', [(x, 0.42, -2.45), (x, 0.17, -2.47), (x, 0.15, -2.10), (x, 0.20, -2.10)],
          [(x + 0.03, 0.42, -2.45), (x + 0.03, 0.17, -2.47), (x + 0.03, 0.15, -2.10), (x + 0.03, 0.20, -2.10)], (3,))

# Four round lamps: a lit ring round a dark middle, each in a shallow can with a thin bright bezel, so
# they still read on black paint and by day, when the lamps are off.
for x in (0.64, 0.425):
    z = PANEL_Z - 0.02
    rim, lit, dark = ring(x, 0.79, z, 0.092, 12), ring(x, 0.79, z - 0.004, 0.082, 12), ring(x, 0.79, z - 0.004, 0.042, 12)
    can = ring(x, 0.79, PANEL_Z, 0.092, 12)
    for i in range(12):
        j = (i + 1) % 12
        m = mix(rim[i], rim[j], 0.5)
        face('trim', [can[i], can[j], rim[j], rim[i]], (m[0] - x, m[1] - 0.79, 0))
        face('tail', [lit[i], lit[j], dark[j], dark[i]], (0, 0, -1))
    face('chrome', rim, (0, 0, -1))
    face('under', dark, (0, 0, -1))

# The exhaust: four big tips where the game's flames come out (TIPS in exhaust-fx.js).
for x in (0.30, 0.54):
    lipz, n = -2.525, 10
    root, outer, inner = ring(x, 0.34, -2.30, 0.07, n), ring(x, 0.34, lipz, 0.07, n), ring(x, 0.34, lipz, 0.054, n)
    for i in range(n):
        j = (i + 1) % n
        m = mix(outer[i], outer[j], 0.5)
        face('chrome', [root[i], root[j], outer[j], outer[i]], (m[0] - x, m[1] - 0.34, 0))
        face('chrome', [outer[i], outer[j], inner[j], inner[i]], (0, 0, -1))
    face('under', ring(x, 0.34, lipz + 0.002, 0.054, n), (0, 0, -1))

# The plates, each one flat face, the rear one in a dark recess.
face('trim', [(0, 0.63, -2.4915), (0.23, 0.63, -2.4915), (0.23, 0.46, -2.4915), (0, 0.46, -2.4915)], (0, 0, -1))
face('plate', [(0, 0.62, -2.498), (0.17, 0.62, -2.498), (0.17, 0.47, -2.498), (0, 0.47, -2.498)], (0, 0, -1))
face('plate', [(0, 0.42, 2.168), (0.16, 0.42, 2.168), (0.16, 0.28, 2.168), (0, 0.28, 2.168)], (0, 0, 1))

# ---- The wing: the blade 12 cm under the roof, hung from two swan necks ----

WY = 1.19
BLADE = [(-2.15, WY - 0.012), (-2.28, WY + 0.004), (-2.45, WY + 0.045), (-2.45, WY + 0.022), (-2.28, WY - 0.03)]
solid('paint', [(0, y, z) for z, y in BLADE], [(0.80, y, z) for z, y in BLADE], ('a', 'b'))
PLATE = [(-2.12, WY - 0.05), (-2.14, WY + 0.035), (-2.47, WY + 0.075), (-2.47, WY - 0.09)]
solid('trim', [(0.80, y, z) for z, y in PLATE], [(0.822, y, z) for z, y in PLATE])
NECK = [(-2.13, 0.93), (-1.98, 0.94), (-2.04, 1.10), (-2.12, 1.225), (-2.22, 1.243), (-2.34, WY + 0.012), (-2.25, WY + 0.002), (-2.20, 1.208), (-2.16, 1.195), (-2.10, 1.08)]
for i, j, k, l in ((0, 1, 2, 9), (9, 2, 3, 8), (8, 3, 4, 7), (7, 4, 5, 6)):
    q = [NECK[n] for n in (i, j, k, l)]
    solid('trim', [(0.42, y, z) for z, y in q], [(0.45, y, z) for z, y in q], (0, 2))

# ---- Skirts, mirrors and the lines on the sides ----

skirt_top = [(-1.115, 0.40), (-1.03, 0.40), (-0.80, 0.295), (0.86, 0.285)]
outer = [(x, y, z) for (z, y), x in zip(skirt_top, (0.965, 0.96, 0.925, 0.925))]
strip('trim', outer, [(x + 0.01, 0.16, z) for x, y, z in outer], (1, 0, 0))
strip('trim', outer, [(0.87, y + 0.012, z) for x, y, z in outer], (0, 1, 0))
face('trim', [outer[0], (0.975, 0.16, -1.115), (0.87, 0.16, -1.115), (0.87, 0.41, -1.115)], (0, 0, -1))
face('trim', [outer[3], (0.935, 0.16, 0.86), (0.87, 0.16, 0.86), (0.87, 0.297, 0.86)], (0, 0, 1))

solid('trim', [(0.80, 0.915, 0.74), (0.80, 0.935, 0.74), (0.80, 0.935, 0.68), (0.80, 0.915, 0.68)],
      [(0.93, 0.965, 0.74), (0.93, 0.985, 0.74), (0.93, 0.985, 0.68), (0.93, 0.965, 0.68)], ('a', 'b'))
solid('trim', [(0.90, 0.955, 0.80), (0.90, 1.055, 0.78), (0.90, 1.065, 0.66), (0.90, 0.945, 0.66)],
      [(1.03, 0.985, 0.76), (1.05, 1.055, 0.75), (1.06, 1.065, 0.66), (1.05, 0.965, 0.66)])


def line(z0, y0, z1, y1, w=0.016):
    """A dark strip on the side from (z0, y0) to (z1, y1), bent where the side's rows bend."""
    ys = [y0] + [r for r in (side(1, z0)[1], side(2, z0)[1]) if y0 < r < y1] + [y1]
    zs = [z0 + (z1 - z0) * (y - y0) / (y1 - y0) for y in ys]
    strip('under', [on_side(z - w / 2, y, 0.006) for z, y in zip(zs, ys)], [on_side(z + w / 2, y, 0.006) for z, y in zip(zs, ys)], (1, 0, 0))


line(0.60, 0.30, 0.64, 0.875)
line(-0.72, 0.30, -0.62, 0.885)
face('under', [on_side(-0.56, 0.755, 0.008), on_side(-0.36, 0.755, 0.008), on_side(-0.36, 0.785, 0.008), on_side(-0.56, 0.785, 0.008)], (1, 0, 0))
# The trunk's side lines, from the rear screen to the lip.
strip('under', [(0.645, at([(-2.40, 0.932), (SCREEN_Z, 0.955)], z) + 0.008, z) for z in DECK_Z] , [(0.661, at([(-2.40, 0.932), (SCREEN_Z, 0.955)], z) + 0.008, z) for z in DECK_Z], (0, 1, 0))
# The gill behind the front wheel.
face('under', [on_side(0.77, 0.45, 0.008), on_side(0.77, 0.635, 0.008), on_side(0.67, 0.635, 0.008), on_side(0.71, 0.45, 0.008)], (1, 0, 0))

for key, faces in FACES.items():
    poly(key, MATS[key], faces)

result = export('tsurugi_gtx', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models', 'tsurugi_gtx.json'))
result['triangles'] = result['verts'] // 3
