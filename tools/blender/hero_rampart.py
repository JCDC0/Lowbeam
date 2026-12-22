"""
Rampart 440 (rampart_440): a fictional American-style muscle coupe of the late 1960s (C10).
A very long flat hood with a black shaker scoop through it, a deep full-width grille with four round
lamps sunk in its ends, coke-bottle sides under one crease from nose to tail, a fastback on wide solid
pillars, and a concave dark tail panel with six upright lamps between a ducktail lip and a chrome blade.
Run after kit.py; writes assets/models/rampart_440.json. Drawn by ?hero=rampart:rampart_440.

The car's own frame: y up, ground at 0, +z the front, +x the car's left, the origin under the center
of gravity. Only the left half is written down: `face` adds every polygon and its mirror image. No
wheels: CarModel makes them. The windshield's base and header stand where the lofted body has them
(z 0.52 and -0.12), since the cockpit and its camera are still solved from the loft. The stripes are
faces of the body in the `accent` material, so each paint brings its own and nothing overlaps.
"""

clear()

import os

FRONT, REAR = 1.28, -1.64
WHEEL_Y, WHEEL_X, TIRE_W = 0.34, 0.78, 0.25
SILL = 0.25

MATS = {
    'paint': mat('paint', 0xf5f5f5),
    'accent': mat('accent', 0x111111),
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


# ---- The sides: five rows of points along the car, the lowest running round the wheel arches. The
# crease is a ledge 2 cm deep (between the third row and the fourth), steeper than the 38 degrees the
# game smooths, so it stays one sharp line from nose to tail. ----

# Each arch as (radius, highest point): the rear one is cut flat and low over the tire.
ARCHES = {FRONT: (0.40, 0.745), REAR: (0.42, 0.70)}


def arch_dz(axle):
    r, top = ARCHES[axle]
    a = [math.asin((SILL - WHEEL_Y) / r), math.radians(18), math.radians(40)]
    a.append(math.asin(min(0.999, (top - WHEEL_Y) / r)) if top - WHEEL_Y < r else math.radians(65))
    d = [r * math.cos(v) for v in a]
    return [-v for v in d] + [0] + d[::-1]


def arch_y(z):
    for axle, (r, top) in ARCHES.items():
        d = abs(z - axle)
        if d < r:
            # The arch's feet are under the hub, where the circle has come back in.
            if d > arch_dz(axle)[-1] - 1e-6:
                return SILL
            return max(SILL, min(top, WHEEL_Y + math.sqrt(r ** 2 - d ** 2)))
    return 0


TAIL_Z, NOSE_Z = -2.62, 2.14
COWL, CORNER = 0.52, 0.44
FAST_Z = -2.42
AF, AR = arch_dz(FRONT), arch_dz(REAR)
ZS = [TAIL_Z, FAST_Z, -2.20] + [REAR + d for d in AR] + [-0.98, -0.55, -0.10, CORNER, COWL] + [FRONT + d for d in AF] + [1.92, NOSE_Z]

# The coke bottle, seen from above: pinched at the doors, widest over the rear wheels.
CREASE_X = [(TAIL_Z, 0.905), (FAST_Z, 0.935), (REAR - 0.25, 0.958), (REAR + 0.20, 0.955), (-0.98, 0.918), (-0.55, 0.895), (-0.10, 0.89), (COWL, 0.905), (FRONT - 0.2, 0.935), (1.70, 0.935), (1.92, 0.93), (NOSE_Z, 0.905)]
CREASE_Y = [(TAIL_Z, 0.795), (REAR, 0.825), (-0.98, 0.765), (-0.55, 0.735), (-0.10, 0.73), (COWL, 0.755), (FRONT, 0.80), (NOSE_Z, 0.80)]
TOP_Y = [(TAIL_Z, 0.965), (FAST_Z, 0.985), (REAR, 1.005), (-0.98, 0.975), (-0.10, 0.955), (COWL, 0.965), (FRONT, 0.955), (NOSE_Z, 0.905)]
SILL_Y = [(TAIL_Z, 0.36), (REAR - 0.42, 0.29), (REAR + 0.42, SILL), (1.70, SILL), (NOSE_Z, 0.30)]


def side(row, z):
    x, y = at(CREASE_X, z), at(CREASE_Y, z)
    a = arch_y(z)
    if row == 0:
        return (x - 0.035, max(at(SILL_Y, z), a), z)
    if row == 1:
        return (x - 0.022, max(0.48, a + 0.02), z)
    if row == 2:
        return (x, y, z)
    if row == 3:
        return (x - 0.020, y + 0.012, z)
    return (x - 0.075, at(TOP_Y, z), z)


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
for axle, dz, wall_x in ((FRONT, AF, 0.47), (REAR, AR, 0.625)):
    edge = [side(0, axle + d) for d in dz]
    edge = [(edge[0][0], 0.17, edge[0][2])] + edge + [(edge[-1][0], 0.17, edge[-1][2])]
    inner = [(wall_x, y, z) for _, y, z in edge]
    for i in range(len(edge) - 1):
        m = [(edge[i][k] + edge[i + 1][k]) / 2 for k in range(3)]
        face('under', [edge[i], edge[i + 1], inner[i + 1], inner[i]], (0, WHEEL_Y - m[1], axle - m[2]))
    face('under', inner, (1, 0, 0))

F0, F1, R0, R1 = FRONT + AF[0], FRONT + AF[-1], REAR + AR[0], REAR + AR[-1]
for z0, z1, x in ((-2.60, R0, 0.86), (R0, R1, 0.625), (R1, F0, 0.84), (F0, F1, 0.47), (F1, 2.12, 0.86)):
    face('under', [(0, 0.20, z0), (x, 0.20, z0), (x, 0.20, z1), (0, 0.20, z1)], (0, -1, 0))
# The dark skirt that closes the sides down to the floor.
for run in ([z for z in ZS if z <= R0 + 1e-6], [z for z in ZS if R1 - 1e-6 <= z <= F0 + 1e-6], [z for z in ZS if z >= F1 - 1e-6]):
    top = [side(0, z) for z in run]
    strip('trim', top, [(x - 0.03, 0.20, z) for x, _, z in top], (1, -0.2, 0))

# ---- The top: hood, roof, fastback and deck share the stripes' columns ----

S0, S1 = 0.075, 0.30
KEYS = ['paint', 'accent', 'paint']


def across(x, y, z, crown=0.008):
    """The points of the top at z, from (x, y) at its edge to the center, split at the stripes."""
    return [(x, y, z), (S1, y + crown * 0.7, z), (S0, y + crown, z), (0, y + crown, z)]


FACE_Z = 2.19
HOOD_Y = [(COWL, 0.985), (FRONT, 0.965), (NOSE_Z, 0.915)]


def hood(z):
    return [side(4, z)] + across(0.78, at(HOOD_Y, z), z)


hoods = [hood(z) for z in (COWL, FRONT, 1.92, NOSE_Z)]
hoods.append([side(4, NOSE_Z)] + across(0.80, 0.895, FACE_Z))
# The fender's edge follows every station of the side; the flat of the hood needs only four.
for a, b in zip(hoods, hoods[1:]):
    strip(KEYS, a[1:], b[1:], (0, 1, 0))
fender = [z for z in ZS if z >= COWL]
strip('paint', [side(4, z) for z in fender], [(0.78, at(HOOD_Y, z), z) for z in fender], (0, 1, 0))
face('paint', [side(4, NOSE_Z), hoods[-2][1], hoods[-1][1]], (0, 1, 0))


def hood_y(z):
    return at(HOOD_Y, z) + 0.006


# The shaker: a tall squared scoop standing in a dark cutout, its mouth to the front.
Z0, Z1 = 0.90, 1.42
face('under', [(0, hood_y(Z0 - 0.05) + 0.007, Z0 - 0.05), (0.285, hood_y(Z0 - 0.05) + 0.007, Z0 - 0.05), (0.285, hood_y(Z1 + 0.05) + 0.007, Z1 + 0.05), (0, hood_y(Z1 + 0.05) + 0.007, Z1 + 0.05)], (0, 1, 0))
solid('trim', [(0.25, hood_y(Z0), Z0), (0.215, hood_y(Z0) + 0.075, Z0 + 0.05), (0.215, hood_y(Z1) + 0.125, Z1 - 0.03), (0.25, hood_y(Z1), Z1)],
      [(0, hood_y(Z0), Z0), (0, hood_y(Z0) + 0.075, Z0 + 0.05), (0, hood_y(Z1) + 0.125, Z1 - 0.03), (0, hood_y(Z1), Z1)], ('b', 3))
face('chrome', [(0, hood_y(Z1) + 0.024, Z1 + 0.003), (0.225, hood_y(Z1) + 0.024, Z1 + 0.003), (0.200, hood_y(Z1) + 0.112, Z1 - 0.018), (0, hood_y(Z1) + 0.112, Z1 - 0.018)], (0, 0, 1))
face('under', [(0, hood_y(Z1) + 0.032, Z1 + 0.006), (0.216, hood_y(Z1) + 0.032, Z1 + 0.006), (0.193, hood_y(Z1) + 0.104, Z1 - 0.013), (0, hood_y(Z1) + 0.104, Z1 - 0.013)], (0, 0, 1))
# Two thin spears, pointed at both ends.
spear = [(0.50, 0.75), (0.525, 1.00), (0.525, 1.80), (0.50, 2.08), (0.475, 1.80), (0.475, 1.00)]
for i in range(len(spear)):
    a, b = spear[i], spear[(i + 1) % len(spear)]
    ridge = [(0.50, hood_y(min(max(z, 1.0), 1.8)) + 0.024, min(max(z, 1.0), 1.8)) for _, z in (a, b)]
    face('paint', [(a[0], hood_y(a[1]) - 0.004, a[1]), (b[0], hood_y(b[1]) - 0.004, b[1]), ridge[1], ridge[0]], ((a[0] + b[0]) / 2 - 0.50, 0.5, 0))

# ---- The cabin: a low roof falling in one line to the tail, on wide solid pillars ----

HEAD_Z, BACK_Z, GLASS_A, GLASS_B = -0.12, -0.92, -1.02, -1.98
BELT = [(FAST_Z, 0.80, 0.995), (REAR, 0.80, 1.012), (-0.98, 0.785, 0.985), (-0.10, 0.775, 0.968), (CORNER, 0.775, 0.978)]
RAIL = [(FAST_Z, 0.745, 1.005), (GLASS_B, 0.70, 1.085), (GLASS_A, 0.625, 1.268), (BACK_Z, 0.615, 1.290), (-0.45, 0.62, 1.318), (HEAD_Z, 0.605, 1.306)]
RIDGE = [(FAST_Z, 1.010), (GLASS_B, 1.108), (GLASS_A, 1.300), (BACK_Z, 1.318), (-0.45, 1.340), (HEAD_Z, 1.326)]


def curve(table, z):
    return (at([(k[0], k[1]) for k in table], z), at([(k[0], k[2]) for k in table], z), z)


def belt(z):
    return curve(BELT, z)


def rail(z, drop=0.0):
    x, y, _ = curve(RAIL, z)
    return (x + 0.40 * drop, y - drop, z)


CAB = [z for z in ZS if FAST_Z <= z <= CORNER]
strip('paint', [side(4, z) for z in CAB], [belt(z) for z in CAB], (0.3, 1, 0))
roof = [[rail(z)] + across(0.52, at(RIDGE, z) - 0.008, z) for z, _ in RIDGE]
for a, b in zip(roof, roof[1:]):
    if a[0][2] == GLASS_B:
        face('paint', [a[0], b[0], b[1], a[1]], (0.2, 1, 0))
        strip('glass', a[1:], b[1:], (0, 1, 0))
    else:
        strip(['paint'] + KEYS, a, b, (0, 1, 0))

# The solid quarter: from the rail down to the belt, behind the one side window.
WIN_B, WIN_T = -0.86, -0.72
strip('paint', [rail(z) for z in (BACK_Z, -0.45, HEAD_Z)], [rail(z, 0.03) for z in (BACK_Z, -0.45, HEAD_Z)], (1, 0, 0))
face('paint', [belt(WIN_B), belt(-0.98), rail(BACK_Z), rail(BACK_Z, 0.03), rail(WIN_T, 0.03)], (1, 0.3, 0))
sail_low = [belt(z) for z in (-0.98, REAR, FAST_Z)]
sail_top = [rail(BACK_Z), rail(GLASS_A), rail(GLASS_B), rail(FAST_Z)]
face('paint', [sail_low[0], sail_low[1], sail_top[1], sail_top[0]], (1, 0.3, 0))
face('paint', [sail_low[1], sail_top[2], sail_top[1]], (1, 0.3, 0))
face('paint', [sail_low[1], sail_low[2], sail_top[3], sail_top[2]], (1, 0.3, 0))
# Three short louvers in it, following the window's slant.
n = normal([sail_low[0], sail_low[1], sail_top[1]])
n = [v / math.sqrt(dot(n, n)) * (1 if n[0] > 0 else -1) for v in n]


def on_sail(z, t, lift):
    """A point on the quarter panel: t 0 at the belt, 1 at the rail."""
    a, b = belt(z), rail(z)
    x = sail_low[0][0] - (n[1] * (a[1] + (b[1] - a[1]) * t - sail_low[0][1]) + n[2] * (z - sail_low[0][2])) / n[0]
    return (x + lift, a[1] + (b[1] - a[1]) * t, z)


for z in (-1.10, -1.21, -1.32):
    face('under', [on_sail(z, 0.22, 0.008), on_sail(z - 0.055, 0.22, 0.008), on_sail(z + 0.005, 0.78, 0.008), on_sail(z + 0.06, 0.78, 0.008)], (1, 0.3, 0))

shield = [(0, 0.988, COWL + 0.01), (0.45, 0.985, COWL), (0.71, 0.985, 0.465)]
head = [(0, 1.326, HEAD_Z), (0.52, 1.318, HEAD_Z), (0.565, 1.312, HEAD_Z)]
strip('glass', shield, head, (0, 1, 1))
face('paint', [shield[2], belt(CORNER), rail(HEAD_Z, 0.03), rail(HEAD_Z), head[2]], (0.6, 0.6, 1))
face('trim', [(0, 0.995, COWL), (0.78, 0.985, COWL), side(4, COWL), side(4, CORNER), belt(CORNER), shield[2], shield[1], shield[0]], (0, 1, 0))
face('glass', [belt(WIN_B), belt(-0.10), belt(CORNER), rail(HEAD_Z, 0.03), rail(-0.45, 0.03), rail(WIN_T, 0.03)], (1, 0.3, 0))

# ---- Deck and tail ----

BACK, HALF = -2.69, 0.865
LIP_Z = -2.725
deck = [[rail(FAST_Z)] + roof[0][1:], [(0.80, 0.985, TAIL_Z)] + across(0.52, 0.985, TAIL_Z), [(0.845, 1.015, LIP_Z)] + across(0.52, 1.022, LIP_Z)]
for a, b in zip(deck, deck[1:]):
    strip(['paint'] + KEYS, a, b, (0, 1, 0))
face('paint', [side(4, FAST_Z), belt(FAST_Z), rail(FAST_Z), deck[1][0], side(4, TAIL_Z)], (0.2, 1, 0))
face('paint', [side(4, TAIL_Z), deck[1][0], deck[2][0]], (0.6, 1, 0))
LIP_Y, PAN_Y = 0.935, 0.655
strip(['paint'] + KEYS, deck[2], [(x, LIP_Y, BACK) for x, _, _ in deck[2][:1]] + [(x, LIP_Y, BACK) for x, _, _ in deck[2][1:]], (0, 0, -1))
face('paint', [side(4, TAIL_Z), deck[2][0], (0.845, LIP_Y, BACK), side(3, TAIL_Z)], (1, 0, -0.5))

# The concave panel: it folds in along its middle, and the lamps fold with it.
FOLD_Y, FOLD_Z = 0.795, BACK + 0.065


def panel_z(y):
    return at([(PAN_Y, BACK), (FOLD_Y, FOLD_Z), (LIP_Y, BACK)], y)


strip('trim', [(0, y, panel_z(y)) for y in (PAN_Y, FOLD_Y, LIP_Y)], [(0.845, y, panel_z(y)) for y in (PAN_Y, FOLD_Y, LIP_Y)], (0, 0, -1))
face('paint', [(0.845, PAN_Y, BACK), (0.845, FOLD_Y, FOLD_Z), (0.845, LIP_Y, BACK), side(3, TAIL_Z), side(2, TAIL_Z)], (1, 0, -0.5))
for x0 in (0.330, 0.500, 0.670):
    for key, grow, lift in (('chrome', 0.008, 0.008), ('tail', 0, 0.014)):
        ys = (0.683 - grow, FOLD_Y, 0.907 + grow)
        strip(key, [(x0 - grow, y, panel_z(y) - lift) for y in ys], [(x0 + 0.146 + grow, y, panel_z(y) - lift) for y in ys], (0, 0, -1))


def blade(z_face, y0, y1, reach, wrap):
    """A chrome bumper blade across an end, folded round the corner and running back along the side."""
    s = 1 if z_face > 0 else -1
    line = [(0, z_face), (0.80, z_face), (0.925, z_face - s * 0.10), (0.965, z_face - s * wrap)]
    back = [(0, z_face - s * reach), (0.76, z_face - s * reach), (0.86, z_face - s * (0.10 + reach * 0.6)), (0.90, z_face - s * wrap)]
    ym = (y0 + y1) / 2 + 0.012
    out = [(x - (0.012 if i else 0), z - s * 0.014) for i, (x, z) in enumerate(line)]
    strip('chrome', [(x, y0, z) for x, z in out], [(x, ym, z) for x, z in line], (0.4, -0.3, s))
    strip('chrome', [(x, ym, z) for x, z in line], [(x, y1, z) for x, z in out], (0.4, 0.3, s))
    strip('chrome', [(x, y1, z) for x, z in out], [(x, y1, z) for x, z in back], (0, 1, 0))
    strip('chrome', [(x, y0, z) for x, z in out], [(x, y0, z) for x, z in back], (0, -1, 0))
    face('chrome', [(out[3][0], y0, out[3][1]), (line[3][0], ym, line[3][1]), (out[3][0], y1, out[3][1]), (back[3][0], y1, back[3][1]), (back[3][0], y0, back[3][1])], (0, 0, -s))


blade(-2.765, 0.545, 0.640, 0.09, 0.36)
face('paint', [(0, PAN_Y, BACK), (0.845, PAN_Y, BACK), (0.845, 0.52, BACK), (0, 0.52, BACK)], (0, 0, -1))
face('paint', [(0, 0.52, BACK), (0.845, 0.52, BACK), (0.82, 0.345, -2.655), (0, 0.345, -2.655)], (0, 0, -1))
face('paint', [side(2, TAIL_Z), side(1, TAIL_Z), (0.845, 0.52, BACK), (0.845, PAN_Y, BACK)], (0.6, 0, -1))
face('paint', [side(1, TAIL_Z), side(0, TAIL_Z), (0.82, 0.345, -2.655), (0.845, 0.52, BACK)], (0.6, 0, -1))
face('under', [(0, 0.345, -2.655), (0.82, 0.345, -2.655), side(0, TAIL_Z), (0.84, 0.20, -2.58), (0, 0.20, -2.58)], (0, 0, -1))
rect('trim', 0, 0.195, 0.352, 0.532, -2.700)
rect('plate', 0, 0.17, 0.362, 0.522, -2.706)

# Twin tips under the tail, where the game's flames come out (TIPS in exhaust-fx.js).
TX, TY, N = 0.62, 0.28, 10
root, outer, hole = (ring(TX, TY, z, r, N) for z, r in ((-2.50, 0.062), (-2.795, 0.062), (-2.795, 0.047)))
for i in range(N):
    j = (i + 1) % N
    m = [(outer[i][k] + outer[j][k]) / 2 for k in range(2)]
    face('chrome', [root[i], root[j], outer[j], outer[i]], (m[0] - TX, m[1] - TY, 0))
    face('chrome', [outer[i], outer[j], hole[j], hole[i]], (0, 0, -1))
face('under', [(x, y, z + 0.003) for x, y, z in hole], (0, 0, -1))

# ---- The nose: a blunt frame round a deep black grille ----

GX, GY0, GY1, DEEP = 0.835, 0.585, 0.835, 0.15
HX = 0.865
strip(KEYS, hoods[-1][1:], [(0.80, GY1, FACE_Z)] + [(x, GY1, FACE_Z) for x in (S1, S0, 0)], (0, 0, 1))
face('paint', [hoods[-1][1], (0.80, GY1, FACE_Z), (HX, GY1, FACE_Z), side(3, NOSE_Z), side(4, NOSE_Z)], (0.4, 0, 1))
face('paint', [(HX, GY1, FACE_Z), (GX, GY1, FACE_Z), (GX, GY0, FACE_Z), (HX, GY0, FACE_Z)], (0, 0, 1))
face('paint', [side(3, NOSE_Z), side(2, NOSE_Z), side(1, NOSE_Z), (HX, 0.48, FACE_Z), (HX, GY1, FACE_Z)], (1, 0, 0.6))
rect('paint', 0, HX, 0.48, GY0, FACE_Z)
face('paint', [(0, 0.48, FACE_Z), (HX, 0.48, FACE_Z), (0.84, 0.29, 2.155), (0, 0.29, 2.155)], (0, 0, 1))
face('paint', [side(1, NOSE_Z), side(0, NOSE_Z), (0.84, 0.29, 2.155), (HX, 0.48, FACE_Z)], (0.8, 0, 1))
face('trim', [(0, 0.29, 2.155), (0.84, 0.29, 2.155), side(0, NOSE_Z), (0.84, 0.20, 2.10), (0, 0.20, 2.10)], (0, 0, 1))
GZ = FACE_Z - DEEP
face('under', [(0, GY1, FACE_Z), (GX, GY1, FACE_Z), (GX, GY1, GZ), (0, GY1, GZ)], (0, -1, 0))
face('under', [(0, GY0, FACE_Z), (GX, GY0, FACE_Z), (GX, GY0, GZ), (0, GY0, GZ)], (0, 1, 0))
face('under', [(GX, GY0, FACE_Z), (GX, GY1, FACE_Z), (GX, GY1, GZ), (GX, GY0, GZ)], (-1, 0, 0))
rect('under', 0, GX, GY0, GY1, GZ)
for y in (0.647, 0.71, 0.773):
    face('trim', [(0, y - 0.011, GZ + 0.05), (0.40, y - 0.011, GZ + 0.05), (0.40, y + 0.011, GZ + 0.05), (0, y + 0.011, GZ + 0.05)], (0, 0, 1))
for x in (0.715, 0.51):
    z, n8 = FACE_Z - 0.075, 10
    can, rim, lit = ring(x, 0.71, GZ, 0.095, n8), ring(x, 0.71, z, 0.095, n8), ring(x, 0.71, z + 0.001, 0.078, n8)
    for i in range(n8):
        j = (i + 1) % n8
        m = [(rim[i][k] + rim[j][k]) / 2 for k in range(2)]
        face('trim', [can[i], can[j], rim[j], rim[i]], (m[0] - x, m[1] - 0.71, 0))
        face('chrome', [rim[i], rim[j], lit[j], lit[i]], (0, 0, 1))
    face('lamp', lit, (0, 0, 1))
blade(2.252, 0.475, 0.560, 0.08, 0.34)
rect('trim', 0, 0.185, 0.302, 0.462, 2.196)
rect('plate', 0, 0.165, 0.310, 0.454, 2.202)

# ---- Mirrors and the lines on the sides ----

solid('chrome', [(0.80, 0.985, 0.34), (0.80, 1.005, 0.34), (0.80, 1.005, 0.30), (0.80, 0.985, 0.30)],
      [(0.90, 1.02, 0.34), (0.90, 1.04, 0.34), (0.90, 1.04, 0.30), (0.90, 1.02, 0.30)], ('a', 'b'))
solid('chrome', [(0.88, 1.01, 0.37), (0.88, 1.09, 0.37), (0.88, 1.10, 0.28), (0.88, 1.00, 0.28)],
      [(1.00, 1.02, 0.35), (1.00, 1.08, 0.35), (1.01, 1.09, 0.28), (1.01, 1.01, 0.28)])


def line(z0, z1, w=0.016):
    """A dark shut line up the side, from the sill at z0 to the belt at z1, bent at the crease."""
    pts = []
    for k in range(5):
        z = z0 + (z1 - z0) * k / 4
        p = side(k, z)
        pts.append((p[0] + 0.006, p[1], z))
    strip('under', [(x, y, z - w / 2) for x, y, z in pts], [(x, y, z + w / 2) for x, y, z in pts], (1, 0, 0))


line(0.36, 0.40)
line(-0.88, -0.80)
face('chrome', [on_side(-0.72, 0.83, 0.010), on_side(-0.54, 0.83, 0.010), on_side(-0.54, 0.856, 0.010), on_side(-0.72, 0.856, 0.010)], (1, 0, 0))

for key, faces in FACES.items():
    poly(key, MATS[key], faces)

result = export('rampart_440', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models', 'rampart_440.json'))
result['triangles'] = result['verts'] // 3
