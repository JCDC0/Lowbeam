"""
Senko RS (senko_rs): a rotary coupe of the nineties without one straight line (P23-1).
A low hood between round fenders with its lamps up, a teardrop cabin under a double bubble roof, hips over the
rear wheels, a smile of a mouth over a splitter, three round lamps in each end of a dark band across the tail,
a wing on two posts. Run with run_hero.py; writes assets/models/senko_rs.json. The frame is hero_kit.py's.
"""

FRONT, REAR, HUB = 1.21, -1.22, 0.315
ARCH_R, SILL = 0.362, 0.20

# ---- The shell ----

COLS = [-1.95, -1.70] + arch(REAR, ARCH_R, HUB, SILL) + [-0.62, -0.30, 0.02, 0.34, 0.62] + arch(FRONT, ARCH_R, HUB, SILL) + [1.70, 1.84]
HATCH, COWL = COLS.index(-1.70), COLS.index(0.62)
SPANS = [(2, 12), (COWL + 1, COWL + 11)]
WALLS = (0.59, 0.47)
KNOTS = (-1.95, -1.6, -1.22, -0.75, 0, 0.62, 1.21, 1.6, 1.84)
Y = table(KNOTS,
          (0.25, 0.21, 0.20, 0.20, 0.20, 0.20, 0.20, 0.20, 0.19),
          (0.40, 0.37, 0.36, 0.34, 0.33, 0.33, 0.34, 0.33, 0.29),
          (0.555, 0.54, 0.53, 0.50, 0.49, 0.49, 0.50, 0.46, 0.395),
          (0.69, 0.71, 0.715, 0.67, 0.64, 0.64, 0.65, 0.58, 0.475),
          (0.795, 0.825, 0.83, 0.785, 0.75, 0.745, 0.75, 0.665, 0.545),
          (0.85, 0.885, 0.89, 0.85, 0.82, 0.81, 0.80, 0.705, 0.585))
X = table(KNOTS,
          (0.765, 0.825, 0.845, 0.80, 0.785, 0.79, 0.84, 0.81, 0.725),
          (0.81, 0.865, 0.882, 0.845, 0.832, 0.838, 0.872, 0.835, 0.755),
          (0.825, 0.88, 0.894, 0.862, 0.856, 0.858, 0.886, 0.85, 0.765),
          (0.81, 0.87, 0.888, 0.862, 0.855, 0.855, 0.876, 0.835, 0.75),
          (0.765, 0.83, 0.852, 0.825, 0.815, 0.82, 0.832, 0.79, 0.71),
          (0.695, 0.765, 0.782, 0.755, 0.745, 0.75, 0.762, 0.725, 0.655))
sides = flanks(COLS, X, Y, (0, 0.03, 0.055, 0.08, 0.10, 0.10), (0, 0.25, 0.6, 0.9, 1, 1), 0.012)

US = (0, 0.25, 0.48, 0.70, 0.88)
TAIL = ((0.27, -2.05), (0.41, -2.13), (0.555, -2.16), (0.70, -2.155), (0.80, -2.13), (0.862, -2.08))
NOSE = ((0.165, 2.03), (0.215, 2.10), (0.35, 2.14), (0.415, 2.135), (0.465, 2.105), (0.505, 2.035))
rows = [around(s[0], US, y, z, 2.6) + s + around(s[-1], US[::-1], fy, fz, 2.4) for s, (y, z), (fy, fz) in zip(sides, TAIL, NOSE)]
E, S = len(US), len(COLS)
END = len(rows[0]) - 1
# The smile: the mouth's corner is pulled up and closed to a point.
MOUTH = E + S + 1
for r, dy in ((1, 0.055), (2, -0.012)):
    x, y, z = rows[r][MOUTH]
    rows[r][MOUTH] = (x, y + dy, z)


def part(r, c):
    if r == 1 and c >= MOUTH:
        return None
    return 'trim' if r == 0 and c < E else 'paint'


bands(rows, part)
hollow(rows, 1, 2, MOUTH, END, 0.10)
wells(sides, SPANS, HUB, WALLS)
floor([rows[0]], [(a + E, b + E) for a, b in SPANS], WALLS)

top = sides[-1]
HOOD_Y = curve((0.62, 0.862), (1.0, 0.80), (1.21, 0.762), (1.6, 0.65), (1.84, 0.57))
BOW = curve((0.62, 0.15), (0.80, 0.10), (1.1, 0.03), (1.4, 0))
DIP = curve((0.62, 0.0), (1.0, 0.012), (1.5, 0.016), (1.84, 0.004))


def hood(p):
    """A crown in the middle, a valley beside it, and the fender's round shoulder."""
    x, y, z = p
    return [p] + [(x * u, HOOD_Y(z) + (y - HOOD_Y(z)) * u ** 3 - DIP(z) * math.sin(math.pi * min(1, u / 0.95)) ** 2, z + BOW(z) * (1 - u * u)) for u in US[::-1]]


hoods = [hood(p) for p in top[COWL:-1]] + [rows[-1][E + S - 1:]]
cap('paint', hoods)
x, y, z = top[HATCH]
deck = [top[HATCH]] + [(x * u, 0.90 + (y - 0.90) * u ** 3, -1.74 - 0.12 * (1 - u * u)) for u in US[::-1]]
cap('paint', [rows[-1][E::-1], deck])

# ---- The cabin: a teardrop, its side glass ending in a point ----

UC = (0, 0.3, 0.58, 0.82, 0.955)
BELT_X, BELT_Y = table((-1.66, -1.1, -0.6, 0, 0.57), (0.585, 0.672, 0.712, 0.722, 0.70), (0.895, 0.893, 0.868, 0.845, 0.832))
RAIL_X, RAIL_Y = table((-0.98, -0.80, -0.45, -0.16), (0.475, 0.51, 0.535, 0.515), (1.085, 1.128, 1.158, 1.135))
GLASS = [(-1.66, -0.98), (-1.45, -0.90), (-1.30, -0.815), (-0.66, -0.60), (-0.58, -0.535), (-0.08, -0.36), (0.49, -0.20), (0.57, -0.16)]
KEYS = ['paint', 'paint', 'glass', 'trim', 'glass', 'glass', 'paint']
BUBBLE = curve((-1.1, 0.02), (-0.45, 0.034), (-0.05, 0.016))


def roof(zt, u, dz=0.0):
    z = zt + dz * (1 - u * u)
    return (RAIL_X(zt) * u, RAIL_Y(zt) + 0.052 * (1 - u ** 2.2) + BUBBLE(z) * math.sin(math.pi * min(1, u / 0.98)) ** 2, z)


base = [(BELT_X(-1.66) * u, 0.895 + 0.01 * (1 - u * u), -1.66 - 0.13 * (1 - u * u)) for u in UC] + [(BELT_X(z), BELT_Y(z), z) for z, _ in GLASS] + [(BELT_X(0.57) * u, 0.832 + 0.038 * (1 - u * u), 0.57 + 0.16 * (1 - u * u)) for u in UC[::-1]]
head = [roof(-0.98, u, -0.03) for u in UC] + [roof(t, 1) for _, t in GLASS] + [roof(-0.16, u, 0.11) for u in UC[::-1]]


def pane(r, c):
    if r == 2:
        return 'paint'
    if c < E or c >= E + len(GLASS) - 1:
        return 'trim' if c in (E - 1, E + len(GLASS) - 1) else 'glass'
    return KEYS[c - E]


def lean(c):
    return (0.022, 0.008, 0) if E <= c < E + len(GLASS) else (0, 0.018, 0.025) if c > E else (0, 0.035, -0.02)


cabin(base, head, (0, 0.5, 0.93, 1), lean, pane)
cap('paint', [head[E::-1]] + [[roof(t, u) for u in (1,) + UC[::-1]] for _, t in GLASS[1:-1]] + [head[E + len(GLASS) - 1:]])
seam('paint', top[HATCH:COWL + 1], base[E:E + len(GLASS)], (0.3, 1, 0))
strip('trim', hoods[0], base[E + len(GLASS) - 1:], (0, 1, 0))
strip('trim', deck, base[E::-1], (0, 1, 0))
skin()

# ---- The nose ----

block('trim', 0, 0.36, 0.282, 0.292, 2.045, 2.075, inner=False)
patch('signal', 'front', [(0.55, 0.395), (0.70, 0.42), (0.69, 0.455), (0.57, 0.44)], 0.02, 3)
patch('under', 'front', [(0.58, 0.24), (0.69, 0.265), (0.685, 0.335), (0.60, 0.33)], 0.006, 2, 2)
nose = sides[0][SPANS[1][1]:] + rows[0][E + S:]
blade('trim', nose, [0.012, 0.03, 0.045] + [0.05] * (len(nose) - 3), 0.135, 0.168)
line('top', [(0.69, 0.80), (0.655, 1.1), (0.665, 1.30)], 0.009)
# The vents: two slots that lean outward, over the wheels' back edge.
patch('under', 'top', [(0.16, 1.02), (0.42, 0.98), (0.40, 1.12), (0.17, 1.18)], 0.006, 4, 2)
for k in (0.25, 0.6):
    a, b = mix((0.165, 1.02), (0.172, 1.18), k), mix((0.415, 0.98), (0.398, 1.12), k)
    patch('trim', 'top', [a, b, (b[0], b[1] + 0.028), (a[0], a[1] + 0.028)], 0.016, 3)

# The lamps, up: a rounded pod whose lid falls back into the hood.
PX, PZ, PT = 0.545, 1.64, 0.79
PHI = [math.radians(a) for a in (-35, 0, 30, 60, 90, 120, 150, 180, 215)]


def pod(z, w, y0, h):
    sx = lambda a: math.copysign(abs(math.cos(a)) ** 0.55, math.cos(a))
    sy = lambda a: math.copysign(abs(math.sin(a)) ** 0.55, math.sin(a))
    return [(PX + w * sx(a), y0 + h * sy(a), z) for a in PHI]


hoody = lambda z: lay('top', PX, z, 0)[1]
tube('paint', [pod(PZ, 0.140, 0.69, PT - 0.69), pod(PZ - 0.10, 0.142, 0.705, PT - 0.705), pod(PZ - 0.21, 0.136, hoody(PZ - 0.21) - 0.01, 0.055), pod(PZ - 0.30, 0.122, hoody(PZ - 0.30) - 0.02, 0.012)])
tube('trim', [pod(PZ - 0.02, 0.128, 0.688, PT - 0.70), pod(PZ + 0.010, 0.128, 0.688, PT - 0.70)], (False, True))
face('lamp', pod(PZ + 0.014, 0.110, 0.688, PT - 0.713), (0, 0, 1))

# ---- The tail ----

patch('trim', 'rear', [(0, 0.628), (0.735, 0.632), (0.725, 0.768), (0, 0.772)], 0.008, 7, 2)
for x in (0.645, 0.50, 0.355):
    at = add(lay('rear', x, 0.70, 0), (0, 0, -1), 0.023)
    can('trim', at, (0, 0, -1), 0.062, 0.03, 14)
    disc('tail', add(at, (0, 0, -1), 0.001), (0, 0, -1), 0.054, 14)
    disc('under', at, (0, 0, -1), 0.062, 14, 0.054)
patch('trim', 'rear', [(0, 0.445), (0.24, 0.445), (0.225, 0.60), (0, 0.60)], 0.006, 2)
patch('plate', 'rear', [(0, 0.452), (0.165, 0.452), (0.165, 0.592), (0, 0.592)], 0.014, 1)
for x in (0.14, 0.34):
    block('trim', x, x + 0.022, 0.17, 0.33, -2.13, -1.95)
for x in (-0.44, -0.585):
    pipe(x, 0.285, -2.00, -2.215, 0.050)

# The wing: a thin blade on two posts, its ends turned down.
WING = [(-1.965, 0), (-2.02, 0.016), (-2.10, 0.022), (-2.185, 0.028), (-2.185, 0.014), (-2.08, -0.006), (-2.00, -0.014)]
tube('paint', [[(x, y + d, z + e) for z, d in WING] for x, y, e in ((0, 1.085, 0), (0.35, 1.083, 0), (0.62, 1.072, 0.004), (0.74, 1.045, 0.012), (0.775, 1.005, 0.02), (0.78, 0.965, 0.03))], (False, True))
POST = ((0, -0.05), (0.011, 0), (0.008, 0.05), (-0.008, 0.05), (-0.011, 0))
tube('paint', [[(0.46 + dx + s, y, z + dz) for dx, dz in POST] for y, z, s in ((0.85, -1.955, 0.02), (0.94, -1.985, 0.01), (1.075, -2.06, 0))], (False, False))

# ---- The sides ----

line('side', [(0.50, 0.225), (0.485, 0.50), (0.54, 0.80)], 0.011)
line('side', [(-0.565, 0.225), (-0.60, 0.50), (-0.62, 0.845)], 0.011)
patch('under', 'side', [(0.62, 0.40), (0.76, 0.42), (0.72, 0.56), (0.62, 0.53)], 0.006, 2, 2)
patch('under', 'side', [(-0.555, 0.735), (-0.50, 0.735), (-0.50, 0.80), (-0.57, 0.80)], 0.008, 1)
skirt = sides[0][SPANS[0][1]:SPANS[1][0] + 1]
blade('trim', skirt, 0.018, 0.145, 0.195)
tube('paint', [[(x, y + d * k, z + e * k) for d, e in ((-0.045, 0.01), (-0.02, 0.05), (0.03, 0.045), (0.05, 0), (0.03, -0.045), (-0.03, -0.045))] for x, y, z, k in ((0.735, 0.90, 0.40, 0.5), (0.80, 0.925, 0.39, 0.85), (0.87, 0.94, 0.375, 1), (0.922, 0.94, 0.36, 0.75))])

finish('senko_rs')
