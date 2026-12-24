"""
Hachi 1600 (hachi_1600): a light old hatchback of 1983 in two colors (P23-1).
A wedge of a nose with its square lamps up, the paint over a dark lower half, a boxy cabin with a long side
window, a slanted hatch that ends in a rubber lip, wide square tail lamps with a dark garnish between them.
Run with run_hero.py; writes assets/models/hachi_1600.json. The frame is hero_kit.py's.
"""

FRONT, REAR, HUB = 1.13, -1.27, 0.295
ARCH_R, SILL = 0.345, 0.21
SPLIT = 0.53

# ---- The shell ----

COLS = [-2.13, -1.90] + arch(REAR, ARCH_R, HUB, SILL) + [-0.60, -0.25, 0.10, 0.42, 0.70] + arch(FRONT, ARCH_R, HUB, SILL) + [1.62, 1.77]
HATCH, COWL = COLS.index(-1.90), COLS.index(0.70)
SPANS = [(2, 12), (COWL + 1, COWL + 11)]
WALLS = (0.56, 0.44)
KNOTS = (-2.13, -1.7, -1.27, -0.9, 0, 0.7, 1.13, 1.5, 1.77)
Y = table(KNOTS,
          (0.27, 0.22, 0.21, 0.21, 0.21, 0.21, 0.21, 0.21, 0.22),
          (0.42, 0.38, 0.36, 0.36, 0.36, 0.36, 0.36, 0.37, 0.40),
          (0.545, 0.54, 0.535, SPLIT, SPLIT, SPLIT, SPLIT, SPLIT, 0.525),
          (0.62, 0.74, 0.75, 0.745, 0.73, 0.72, 0.715, 0.67, 0.585),
          (0.905, 0.915, 0.915, 0.90, 0.885, 0.87, 0.83, 0.76, 0.69))
X = table(KNOTS,
          (0.755, 0.785, 0.79, 0.775, 0.77, 0.775, 0.79, 0.785, 0.755),
          (0.785, 0.803, 0.808, 0.80, 0.795, 0.80, 0.808, 0.80, 0.785),
          (0.795, 0.813, 0.816, 0.813, 0.812, 0.812, 0.816, 0.81, 0.79),
          (0.775, 0.803, 0.814, 0.813, 0.812, 0.812, 0.813, 0.80, 0.765),
          (0.745, 0.77, 0.785, 0.788, 0.788, 0.785, 0.775, 0.76, 0.735))
sides = flanks(COLS, X, Y, (0, 0.03, 0.065, 0.11, 0.10), (0, 0.3, 0.8, 1, 1), 0.008)

US = (0, 0.27, 0.52, 0.76, 0.94)
TAIL = ((0.27, -2.21), (0.42, -2.265), (0.545, -2.27), (0.575, -2.19), (0.895, -2.165))
NOSE = ((0.21, 1.88), (0.40, 1.925), (0.525, 1.93), (0.555, 1.85), (0.665, 1.825))
rows = [around(s[0], US, y, z, 7) + s + around(s[-1], US[::-1], fy, fz, 5) for s, (y, z), (fy, fz) in zip(sides, TAIL, NOSE)]
E = len(US)
low_arch = [c + E for (a, b) in SPANS for c in range(a + 2, b - 2)]


def part(r, c):
    """Dark under the split; at both ends the bumper's upper half is painted, and the paint runs down over the wheels."""
    if r > 1 or c in low_arch:
        return 'paint'
    return 'paint' if r == 1 and (c < E or c >= E + len(COLS) - 1) else 'accent'


bands(rows, part)
wells(sides, SPANS, HUB, WALLS)
floor([rows[0]], [(a + E, b + E) for a, b in SPANS], WALLS)

top = sides[-1]
HOOD_Y = curve((0.70, 0.905), (1.13, 0.862), (1.5, 0.785), (1.77, 0.70))
BOW = curve((0.70, 0.07), (0.80, 0.05), (1.1, 0))


def hood(p):
    x, y, z = p
    return [p] + [(x * u, HOOD_Y(z) + (y - HOOD_Y(z)) * u ** 5, z + BOW(z) * (1 - u * u)) for u in US[::-1]]


hoods = [hood(p) for p in top[COWL:-1]] + [rows[-1][E + len(COLS) - 1:]]
cap('paint', hoods)
x, y, z = top[HATCH]
deck = [top[HATCH]] + [(x * u, 0.93, -1.93 - 0.05 * (1 - u * u)) for u in US[::-1]]
cap('paint', [rows[-1][E::-1], deck])

# ---- The cabin: boxy, thin pillars, one long window behind the door ----

UC = (0, 0.3, 0.58, 0.82, 0.955)
BELT_X, BELT_Y = table((-1.90, -1.5, -0.6, 0.2, 0.66), (0.665, 0.705, 0.738, 0.738, 0.71), (0.93, 0.93, 0.917, 0.90, 0.885))
RAIL_X, RAIL_Y = table((-1.04, -0.5, 0.10), (0.55, 0.58, 0.565), (1.268, 1.305, 1.285))
GLASS = [(-1.90, -1.04), (-1.56, -1.0), (-1.08, -0.80), (-0.62, -0.585), (-0.53, -0.50), (0.02, -0.20), (0.585, 0.045), (0.66, 0.10)]
KEYS = ['paint', 'glass', 'glass', 'trim', 'glass', 'glass', 'paint']
CROWN = 0.032


def roof(zt, u, dz=0.0):
    return (RAIL_X(zt) * u, RAIL_Y(zt) + CROWN * (1 - u ** 2.4), zt + dz * (1 - u * u))


base = [(BELT_X(-1.90) * u, 0.93, -1.90 - 0.05 * (1 - u * u)) for u in UC] + [(BELT_X(z), BELT_Y(z), z) for z, _ in GLASS] + [(BELT_X(0.66) * u, 0.885 + 0.012 * (1 - u * u), 0.66 + 0.08 * (1 - u * u)) for u in UC[::-1]]
head = [roof(-1.04, u, -0.02) for u in UC] + [roof(t, 1) for _, t in GLASS] + [roof(0.10, u, 0.06) for u in UC[::-1]]


def pane(r, c):
    if r == 2:
        return 'paint'
    if c < E or c >= E + len(GLASS) - 1:
        return 'trim' if c in (E - 1, E + len(GLASS) - 1) else 'glass'
    return KEYS[c - E]


def lean(c):
    return (0.012, 0, 0) if E <= c < E + len(GLASS) else (0, 0.012, 0.02) if c > E else (0, 0.012, -0.015)


cabin(base, head, (0, 0.5, 0.94, 1), lean, pane)
cap('paint', [head[E::-1]] + [[roof(t, u) for u in (1,) + UC[::-1]] for _, t in GLASS[1:-1]] + [head[E + len(GLASS) - 1:]])
seam('paint', top[HATCH:COWL + 1], base[E:E + len(GLASS)], (0.3, 1, 0))
strip('trim', hoods[0], base[E + len(GLASS) - 1:], (0, 1, 0))
strip('trim', deck, base[E::-1], (0, 1, 0))
skin()

# ---- The nose ----

patch('under', 'front', [(0, 0.578), (0.34, 0.578), (0.34, 0.642), (0, 0.642)], 0.006)
patch('trim', 'front', [(0, 0.605), (0.33, 0.605), (0.33, 0.615), (0, 0.615)], 0.012)
patch('signal', 'front', [(0.42, 0.435), (0.66, 0.435), (0.66, 0.505), (0.42, 0.505)], 0.02, 3)
patch('signal', 'side', [(1.64, 0.435), (1.80, 0.435), (1.80, 0.505), (1.64, 0.505)], 0.02, 2)
patch('under', 'front', [(0, 0.25), (0.33, 0.25), (0.35, 0.35), (0, 0.35)], 0.006)
patch('plate', 'front', [(0, 0.355), (0.165, 0.355), (0.165, 0.505), (0, 0.505)], 0.014, 1)
at = add(lay('front', 0.50, 0.315, 0), (0, 0, 1), 0.028)
disc('fog', at, (0, 0, 1), 0.052, 14)
can('trim', at, (0, 0, 1), 0.062, 0.06, 14)
disc('chrome', at, (0, 0, 1), 0.062, 14, 0.052)
nose = sides[0][SPANS[1][1]:] + rows[0][E + len(COLS):]
blade('trim', nose, 0.028, 0.155, 0.215)
line('top', [(0.69, 0.80), (0.70, 1.2), (0.675, 1.74)], 0.010)

# The lamps, up: a square box that falls back into the hood, a dark frame, a square lens.
PX0, PX1, PZ, PT = 0.385, 0.675, 1.72, 0.872
hoody = lambda z: HOOD_Y(z) - 0.02
BOX = [(PZ, hoody(PZ) - 0.02), (PZ, PT - 0.012), (PZ - 0.02, PT), (PZ - 0.12, PT - 0.004), (PZ - 0.27, hoody(PZ - 0.27) + 0.03), (PZ - 0.27, hoody(PZ - 0.27) - 0.02)]
tube('paint', [[(x, y, z) for z, y in BOX] for x in (PX0, PX1)])
frame = [(PX0 + 0.012, hoody(PZ) + 0.03), (PX1 - 0.012, hoody(PZ) + 0.03), (PX1 - 0.012, PT - 0.018), (PX0 + 0.012, PT - 0.018)]
tube('trim', [[(x, y, PZ - 0.02) for x, y in frame], [(x, y, PZ + 0.012) for x, y in frame]], (False, True))
face('lamp', [(PX0 + 0.03, frame[0][1] + 0.012, PZ + 0.016), (PX1 - 0.03, frame[0][1] + 0.012, PZ + 0.016), (PX1 - 0.03, PT - 0.03, PZ + 0.016), (PX0 + 0.03, PT - 0.03, PZ + 0.016)], (0, 0, 1))

# ---- The tail ----

patch('trim', 'rear', [(0, 0.612), (0.728, 0.612), (0.728, 0.822), (0, 0.822)], 0.008, 6, 2)
patch('tail', 'rear', [(0.325, 0.711), (0.705, 0.711), (0.705, 0.81), (0.325, 0.81)], 0.022, 4)
patch('signal', 'rear', [(0.53, 0.652), (0.705, 0.652), (0.705, 0.700), (0.53, 0.700)], 0.022, 2)
patch('lens', 'rear', [(0.325, 0.652), (0.52, 0.652), (0.52, 0.700), (0.325, 0.700)], 0.022, 2)
patch('plate', 'rear', [(0, 0.638), (0.17, 0.638), (0.17, 0.795), (0, 0.795)], 0.02, 1)
patch('signal', 'side', [(-2.12, 0.45), (-1.98, 0.45), (-1.98, 0.515), (-2.12, 0.515)], 0.02, 2)
# The rubber lip on the hatch.
LIP = [(-1.99, 0.925), (-2.10, 0.955), (-2.215, 0.985), (-2.225, 0.965), (-2.16, 0.90)]
tube('trim', [[(x, y - d, z + e) for z, y in LIP] for x, d, e in ((0, 0, 0), (0.52, 0, 0), (0.66, 0.012, 0.02), (0.69, 0.035, 0.05))], (False, True))
pipe(0.46, 0.222, -2.05, -2.31, 0.034, 12)

# ---- The sides ----

line('side', [(0.565, 0.235), (0.565, 0.52)], 0.012)
line('side', [(0.565, 0.54), (0.60, 0.865)], 0.012)
line('side', [(-0.575, 0.235), (-0.575, 0.52)], 0.012)
line('side', [(-0.575, 0.54), (-0.565, 0.885)], 0.012)
patch('trim', 'side', [(-0.50, 0.785), (-0.35, 0.785), (-0.35, 0.82), (-0.50, 0.82)], 0.014, 2)
tube('trim', [[(x, y + dy, z) for z, y in ((0.52, 0.945 + k), (0.60, 0.95 + k), (0.60, 1.03 - k), (0.52, 1.035 - k))] for x, dy, k in ((0.775, -0.02, 0.025), (0.83, 0, 0), (0.94, 0.005, 0), (0.96, 0.005, 0.015))])

finish('hachi_1600')
