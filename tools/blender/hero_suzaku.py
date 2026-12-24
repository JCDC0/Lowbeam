"""
Suzaku RZ (suzaku_rz): the big turbo coupe of the nineties (P23-1).
A long hood, a short tail and heavy round hips; wide three-cornered lamp clusters with their round projectors
inside, one wide mouth with the intercooler behind it, four round lamps a side at the back in two sizes, and
the big hoop of a wing standing from the hips. Run with run_hero.py; writes assets/models/suzaku_rz.json. The
frame is hero_kit.py's.
"""

FRONT, REAR, HUB = 1.18, -1.37, 0.325
ARCH_R, SILL = 0.375, 0.20

# ---- The shell ----

COLS = [-2.22, -1.90] + arch(REAR, ARCH_R, HUB, SILL) + [-0.76, -0.42, -0.08, 0.26, 0.55] + arch(FRONT, ARCH_R, HUB, SILL) + [1.67, 1.80]
HATCH, COWL = COLS.index(-1.90), COLS.index(0.55)
SPANS = [(2, 12), (COWL + 1, COWL + 11)]
WALLS = (0.60, 0.48)
KNOTS = (-2.22, -1.85, -1.37, -0.85, -0.1, 0.55, 1.18, 1.6, 1.80)
Y = table(KNOTS,
          (0.27, 0.22, 0.20, 0.20, 0.20, 0.20, 0.20, 0.20, 0.20),
          (0.44, 0.40, 0.38, 0.35, 0.34, 0.34, 0.35, 0.34, 0.32),
          (0.60, 0.575, 0.56, 0.525, 0.51, 0.51, 0.52, 0.50, 0.46),
          (0.765, 0.765, 0.76, 0.71, 0.68, 0.675, 0.69, 0.635, 0.575),
          (0.88, 0.89, 0.885, 0.83, 0.795, 0.785, 0.79, 0.735, 0.665),
          (0.945, 0.955, 0.945, 0.895, 0.86, 0.85, 0.842, 0.782, 0.71))
X = table(KNOTS,
          (0.785, 0.845, 0.865, 0.81, 0.795, 0.80, 0.855, 0.83, 0.765),
          (0.835, 0.885, 0.902, 0.855, 0.842, 0.846, 0.888, 0.86, 0.80),
          (0.85, 0.90, 0.915, 0.872, 0.864, 0.866, 0.903, 0.872, 0.81),
          (0.835, 0.89, 0.91, 0.872, 0.862, 0.863, 0.892, 0.858, 0.795),
          (0.79, 0.845, 0.87, 0.835, 0.822, 0.826, 0.848, 0.812, 0.755),
          (0.715, 0.765, 0.79, 0.765, 0.755, 0.76, 0.775, 0.745, 0.695))
sides = flanks(COLS, X, Y, (0, 0.03, 0.055, 0.08, 0.10, 0.10), (0, 0.25, 0.6, 0.9, 1, 1), 0.014)

US = (0, 0.25, 0.48, 0.68, 0.87)
TAIL = ((0.28, -2.32), (0.43, -2.39), (0.59, -2.42), (0.75, -2.415), (0.885, -2.39), (0.955, -2.34))
NOSE = ((0.165, 2.03), (0.21, 2.085), (0.425, 2.10), (0.50, 2.09), (0.565, 2.055), (0.62, 1.99))
rows = [around(s[0], US, y, z, 3.2) + s + around(s[-1], US[::-1], fy, fz, 3) for s, (y, z), (fy, fz) in zip(sides, TAIL, NOSE)]
E, S = len(US), len(COLS)
END = len(rows[0]) - 1
MOUTH = E + S + 1
for r, dy in ((1, 0.02), (2, -0.015)):
    x, y, z = rows[r][MOUTH]
    rows[r][MOUTH] = (x, y + dy, z)
# The lamp's inner end comes to a point: its lower edge climbs to meet the hood there.
LAMP0, LAMP1 = E + S + 2, E + SPANS[1][1] + 1
x, y, z = rows[3][LAMP0]
rows[3][LAMP0] = mix(rows[3][LAMP0], rows[4][LAMP0], 0.8)


def part(r, c):
    if r == 1 and c >= MOUTH:
        return None
    if r == 3 and E + S - 3 <= c < LAMP0 or r == 4 and E + S - 3 <= c < LAMP0:
        return 'chrome'
    return 'trim' if r == 0 and c < E else 'paint'


bands(rows, part)
hollow(rows, 1, 2, MOUTH, END, 0.14)
wells(sides, SPANS, HUB, WALLS)
floor([rows[0]], [(a + E, b + E) for a, b in SPANS], WALLS)

top = sides[-1]
HOOD_Y = curve((0.55, 0.895), (0.9, 0.862), (1.18, 0.822), (1.6, 0.738), (1.80, 0.685))
BOW = curve((0.55, 0.15), (0.75, 0.10), (1.05, 0.03), (1.4, 0))


def hood(p):
    x, y, z = p
    return [p] + [(x * u, HOOD_Y(z) + (y - HOOD_Y(z)) * u ** 3 - 0.008 * math.sin(math.pi * u) ** 2, z + BOW(z) * (1 - u * u)) for u in US[::-1]]


hoods = [hood(p) for p in top[COWL:-1]] + [rows[-1][E + S - 1:]]
cap('paint', hoods)
x, y, z = top[HATCH]
deck = [top[HATCH]] + [(x * u, 0.975 + (y - 0.975) * u ** 3, -1.92 - 0.10 * (1 - u * u)) for u in US[::-1]]
cap('paint', [rows[-1][E::-1], deck])

# ---- The cabin ----

UC = (0, 0.3, 0.58, 0.82, 0.955)
BELT_X, BELT_Y = table((-1.86, -1.3, -0.65, 0, 0.51), (0.60, 0.685, 0.728, 0.735, 0.712), (0.965, 0.945, 0.908, 0.882, 0.868))
RAIL_X, RAIL_Y = table((-1.12, -0.85, -0.5, -0.20), (0.495, 0.535, 0.555, 0.535), (1.135, 1.185, 1.21, 1.185))
GLASS = [(-1.86, -1.12), (-1.63, -1.03), (-1.47, -0.94), (-0.74, -0.68), (-0.65, -0.605), (-0.12, -0.42), (0.43, -0.245), (0.51, -0.20)]
KEYS = ['paint', 'paint', 'glass', 'trim', 'glass', 'glass', 'paint']


def roof(zt, u, dz=0.0):
    return (RAIL_X(zt) * u, RAIL_Y(zt) + 0.062 * (1 - u ** 2.2), zt + dz * (1 - u * u))


base = [(BELT_X(-1.86) * u, 0.965 + 0.012 * (1 - u * u), -1.86 - 0.11 * (1 - u * u)) for u in UC] + [(BELT_X(z), BELT_Y(z), z) for z, _ in GLASS] + [(BELT_X(0.51) * u, 0.868 + 0.034 * (1 - u * u), 0.51 + 0.16 * (1 - u * u)) for u in UC[::-1]]
head = [roof(-1.12, u, -0.03) for u in UC] + [roof(t, 1) for _, t in GLASS] + [roof(-0.20, u, 0.10) for u in UC[::-1]]


def pane(r, c):
    if r == 2:
        return 'paint'
    if c < E or c >= E + len(GLASS) - 1:
        return 'trim' if c in (E - 1, E + len(GLASS) - 1) else 'glass'
    return KEYS[c - E]


def lean(c):
    return (0.02, 0.006, 0) if E <= c < E + len(GLASS) else (0, 0.018, 0.025) if c > E else (0, 0.03, -0.02)


cabin(base, head, (0, 0.5, 0.93, 1), lean, pane)
cap('paint', [head[E::-1]] + [[roof(t, u) for u in (1,) + UC[::-1]] for _, t in GLASS[1:-1]] + [head[E + len(GLASS) - 1:]])
seam('paint', top[HATCH:COWL + 1], base[E:E + len(GLASS)], (0.3, 1, 0))
strip('trim', hoods[0], base[E + len(GLASS) - 1:], (0, 1, 0))
strip('trim', deck, base[E::-1], (0, 1, 0))
skin()

# ---- The nose ----

# The intercooler in the mouth, its fins and its two tanks.
block('cooler', 0, 0.44, 0.225, 0.405, 1.95, 2.00, inner=False)
for y in (0.255, 0.285, 0.315, 0.345, 0.375):
    block('under', 0, 0.44, y - 0.004, y + 0.004, 2.0, 2.006, inner=False)
# The projectors: a big one outside, a smaller one inside, and the amber lamp at the back corner.
for x, y, r in ((0.665, 0.625, 0.062), (0.535, 0.595, 0.050)):
    n = unit(add(unit(sub(lay('front', x, y, 1), lay('front', x, y, 0))), (0, 0, 1), 0.7))
    at = add(lay('front', x, y, 0), n, 0.022)
    can('trim', at, n, r, 0.10, 16)
    disc('trim', at, n, r, 16, r * 0.8)
    disc('lamp', add(at, n, 0.002), n, r * 0.8, 16)
patch('signal', 'side', [(1.60, 0.70), (1.72, 0.655), (1.72, 0.685), (1.61, 0.735)], 0.02, 2)
patch('signal', 'front', [(0.62, 0.40), (0.75, 0.415), (0.745, 0.45), (0.62, 0.438)], 0.02, 3)
patch('under', 'front', [(0.62, 0.25), (0.745, 0.27), (0.735, 0.36), (0.62, 0.35)], 0.006, 2, 2)
nose = sides[0][SPANS[1][1]:] + rows[0][E + S:]
blade('trim', nose, [0.010, 0.02, 0.028] + [0.03] * (len(nose) - 3), 0.135, 0.168)
line('top', [(0.70, 0.72), (0.675, 1.1), (0.655, 1.5), (0.60, 1.74)], 0.009)

# ---- The tail ----

patch('trim', 'rear', [(0.185, 0.655), (0.745, 0.665), (0.735, 0.835), (0.195, 0.825)], 0.008, 6, 2)
for x, r in ((0.655, 0.067), (0.503, 0.067), (0.364, 0.044), (0.255, 0.044)):
    at = add(lay('rear', x, 0.748, 0), (0, 0, -1), 0.022)
    can('chrome', at, (0, 0, -1), r, 0.03, 14)
    disc('chrome', at, (0, 0, -1), r, 14, r * 0.86)
    disc('tail', add(at, (0, 0, -1), 0.002), (0, 0, -1), r * 0.86, 14, r * 0.34)
    disc('under', add(at, (0, 0, -1), 0.002), (0, 0, -1), r * 0.34, 14)
patch('trim', 'rear', [(0, 0.45), (0.25, 0.45), (0.235, 0.615), (0, 0.615)], 0.006, 2)
patch('plate', 'rear', [(0, 0.458), (0.165, 0.458), (0.165, 0.605), (0, 0.605)], 0.014, 1)
pipe(-0.50, 0.285, -2.20, -2.50, 0.078, 16)

# The hoop: up from each hip, over the tail in one bend.
PATH = [(0.700, 0.915, -2.075), (0.705, 0.99, -2.105), (0.700, 1.07, -2.14), (0.675, 1.135, -2.17), (0.62, 1.18, -2.19), (0.53, 1.20, -2.20), (0.28, 1.21, -2.205), (0, 1.213, -2.21)]
FOIL = [(0.135, 0), (0.07, 0.016), (-0.02, 0.020), (-0.135, 0.012), (-0.135, -0.004), (-0.02, -0.014), (0.07, -0.013)]
hoop = []
for i, p in enumerate(PATH):
    a, b = PATH[max(0, i - 1)], PATH[min(len(PATH) - 1, i + 1)]
    t = unit((b[0] - a[0], b[1] - a[1], 0)) if i < len(PATH) - 1 else (-1, 0, 0)
    up = (t[1], -t[0], 0)
    chord = 0.88 if i < 3 else 1
    hoop.append([(p[0] + up[0] * h, p[1] + up[1] * h, p[2] + z * chord) for z, h in FOIL])
tube('paint', hoop, (False, False))

# ---- The sides ----

line('side', [(0.44, 0.225), (0.42, 0.50), (0.47, 0.84)], 0.011)
line('side', [(-0.68, 0.225), (-0.71, 0.50), (-0.69, 0.895)], 0.011)
patch('under', 'side', [(-0.93, 0.44), (-0.80, 0.46), (-0.84, 0.63), (-0.93, 0.61)], 0.006, 2, 2)
patch('trim', 'side', [(-0.60, 0.765), (-0.44, 0.765), (-0.44, 0.80), (-0.60, 0.80)], 0.012, 2)
skirt = sides[0][SPANS[0][1]:SPANS[1][0] + 1]
blade('paint', skirt, 0.014, 0.145, 0.195)
tube('paint', [[(x, y + d * k, z + e * k) for d, e in ((-0.045, 0.01), (-0.02, 0.05), (0.03, 0.045), (0.05, 0), (0.03, -0.045), (-0.03, -0.045))] for x, y, z, k in ((0.75, 0.93, 0.36, 0.5), (0.82, 0.955, 0.35, 0.9), (0.89, 0.97, 0.335, 1.05), (0.943, 0.97, 0.32, 0.8))])

finish('suzaku_rz')
