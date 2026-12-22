"""
The landmarks of Kuroshio Coast (LANDMARKS in src/world/kuroshio/design.mjs), one model each, written to
assets/models/kuro_<name>.json. Run after kit.py. Placed by src/world/kuroshio/landmarks.js, drawn by
src/world/build-landmarks.js: flat colors and emissive lamps only, no textures.

- kuro_lighthouse: 34 m, a white tower under a red gallery and lantern room, the keeper's house, a low wall
- kuro_bridge_tower: 58 m over the water, an H frame astride the bridge's deck, red lamps on top
- kuro_torii_sea: a 12 m vermilion torii on a crag, lit from its foot
- kuro_crane: a 40 m container gantry crane, its boom out over the water (+z)
- kuro_containers: a block of containers two long, three wide and up to five high
- kuro_squid_boat: an 18 m squid boat under two strings of white lamps, its origin at the waterline
- kuro_torii_road: a red torii over a 10 m road, 6.6 m clear, its posts 7.2 m off the middle
"""

import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models')
result = {}


def save(name):
    r = export(name, os.path.join(OUT, name + '.json'))
    result[name] = r['verts'] // 3
    clear()


def shell(name, material, faces, about=None):
    """Polygons wound to face away from `about` (their common middle when left out)."""
    pts = [p for f in faces for p in f]
    c = about or [sum(p[i] for p in pts) / len(pts) for i in range(3)]
    out = []
    for f in faces:
        n = [0, 0, 0]
        for a, b in zip(f, f[1:] + f[:1]):
            for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
                n[i] += (a[j] - b[j]) * (a[k] + b[k])
        m = [sum(p[i] for p in f) / len(f) for i in range(3)]
        out.append(f if sum(n[i] * (m[i] - c[i]) for i in range(3)) >= 0 else f[::-1])
    return poly(name, material, out)


def lathe(name, material, cx, cz, rings, sides, top=False, squash=1.0, jitter=None):
    """Walls through rings of (radius, y); `jitter(ring, side)` scales a point's radius."""
    j = jitter or (lambda i, k: 1.0)
    pts = [[(cx + r * squash * math.cos(2 * math.pi * k / sides) * j(i, k), y, cz + r * math.sin(2 * math.pi * k / sides) * j(i, k)) for k in range(sides)] for i, (r, y) in enumerate(rings)]
    faces = []
    for a, b in zip(pts, pts[1:]):
        for k in range(sides):
            n = (k + 1) % sides
            f = [a[k], a[n], b[n], b[k]]
            f = [p for i, p in enumerate(f) if math.dist(p, f[i - 1]) > 1e-4]
            faces.append(f)
    if top:
        faces.append(pts[-1])
    return shell(name, material, faces, (cx, (rings[0][1] + rings[-1][1]) / 2, cz))


def beam(name, material, a, b, w, h=None, ends=True):
    """A square bar from a to b, `w` across and `h` deep."""
    h = h or w
    d = Vector([q - p for p, q in zip(a, b)]).normalized()
    s = d.cross(Vector((0, 1, 0))) if abs(d.y) < 0.95 else Vector((1, 0, 0))
    s.normalize()
    u = s.cross(d)
    c = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    A = [tuple(Vector(a) + s * (p * w / 2) + u * (q * h / 2)) for p, q in c]
    B = [tuple(Vector(b) + s * (p * w / 2) + u * (q * h / 2)) for p, q in c]
    f = [[A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]] for i in range(4)]
    return shell(name, material, f + ([A, B] if ends else []))


# ---- The lighthouse: the front, with the gate, faces +z ----

clear()
WHITE, RED, DARK = mat('white', 0xe9e8e2), mat('red', 0xc0281c), mat('dark', 0x2a2c30)
STONE, ROOF = mat('stone', 0x8d8b84), mat('roof', 0x7a3226)
GLOW, WARM = mat('lantern', 0xfff2c4, emissive=True), mat('window', 0xffc879, emissive=True)
lathe('plinth', STONE, 0, 0, [(4.9, -2.5), (4.6, 1.3)], 12, top=True)
lathe('tower', WHITE, 0, 0, [(3.35, 1.3), (2.75, 14.0), (2.35, 27.0)], 12)
lathe('gallery', RED, 0, 0, [(2.35, 26.2), (3.7, 27.2), (3.7, 27.7)], 12, top=True)
lathe('rail', RED, 0, 0, [(3.6, 28.55), (3.6, 28.75)], 12)
for k in range(6):
    a = 2 * math.pi * (k + 0.5) / 6
    box(f'post{k}', RED, 3.12 * 1.115 * math.cos(a), 27.7, 3.12 * 1.115 * math.sin(a), 0.14, 0.9, 0.14, top=False)
lathe('curb', RED, 0, 0, [(1.95, 27.7), (1.95, 28.5)], 8)
lathe('lantern', GLOW, 0, 0, [(1.75, 28.5), (1.75, 31.2)], 8)
for k in range(8):
    a = 2 * math.pi * k / 8
    box(f'mullion{k}', RED, 1.8 * math.cos(a), 28.5, 1.8 * math.sin(a), 0.16, 2.7, 0.16, top=False)
lathe('cap', RED, 0, 0, [(1.7, 31.2), (2.3, 31.2), (0.35, 33.2), (0.35, 34.0)], 8, top=True)
box('door', DARK, 0, 1.3, 3.22, 1.2, 2.3, 0.5)
box('door-hood', RED, 0, 3.6, 3.4, 1.7, 0.25, 0.9, bottom=True)
for y, r in ((9.0, 3.0), (15.5, 2.7), (22.0, 2.52)):
    box(f'slit{y}', DARK, 0, y, r - 0.12, 0.7, 1.4, 0.4)
HX, HZ, HW, HD, HH = -9.5, 3.0, 9.0, 6.4, 3.0
box('house', WHITE, HX, -1.5, HZ, HW, HH + 1.5, HD, top=False)
e, rx0, rx1, rz = HH - 0.15, HX - HW / 2 - 0.5, HX + HW / 2 + 0.5, HD / 2 + 0.6
shell('house-roof', ROOF, [[(rx0, e, HZ + rz), (rx1, e, HZ + rz), (rx1, e + 2.0, HZ), (rx0, e + 2.0, HZ)], [(rx0, e, HZ - rz), (rx1, e, HZ - rz), (rx1, e + 2.0, HZ), (rx0, e + 2.0, HZ)]], (HX, 0, HZ))
for x in (HX - HW / 2, HX + HW / 2):
    shell('gable', WHITE, [[(x, HH - 0.2, HZ - HD / 2), (x, HH - 0.2, HZ + HD / 2), (x, HH + 1.65, HZ)]], (HX, 0, HZ))
box('chimney', STONE, HX - 2.6, 3.6, HZ - 1.2, 0.8, 2.2, 0.8)
box('house-door', DARK, HX + 0.4, 0.1, HZ + HD / 2 + 0.03, 1.1, 2.1, 0.1)
for x in (HX - 2.8, HX + 2.8):
    box('house-window', WARM, x, 1.0, HZ + HD / 2 + 0.03, 1.5, 1.2, 0.1)
box('side-window', WARM, HX - HW / 2 - 0.03, 1.0, HZ, 0.1, 1.2, 1.5)
X0, X1, Z0, Z1 = -17.0, 9.0, -9.0, 13.0
for n, (x, z, w, d) in enumerate(((X0, 2, 0.45, 22), (X1, 2, 0.45, 22), (-4, Z0, 26, 0.45), (-10.6, Z1, 12.8, 0.45), (4.9, Z1, 8.2, 0.45))):
    box(f'wall{n}', WHITE, x, -2.0, z, w, 2.95, d)
    collider(x, z, w, d, -2, 0.95)
for x in (-4.0, 0.6):
    box('gatepost', STONE, x, -1.5, Z1, 0.7, 3.0, 0.7)
    box('gatelamp', WARM, x, 1.5, Z1, 0.4, 0.45, 0.4)
collider(0, 0, 8.0, 8.0, -2.5, 34)
collider(HX, HZ, HW, HD, -1.5, 5)
light(-1.7, 2.6, Z1 + 0.6, (1.5, 1.05, 0.55), 13)
light(HX, 2.4, HZ + HD / 2 + 2.0, (1.4, 0.95, 0.5), 11)
save('kuro_lighthouse')

# ---- The bridge tower: the deck runs along z between the legs, 6.65 m each side of the middle ----

STEEL, FOOT = mat('steel', 0xb9c6cc), mat('footing', 0x7d7f80)
BEACON = mat('beacon', 0xff2a18, emissive=True)
LEG = 9.5
for s in (-1, 1):
    x = s * LEG
    box('footing', FOOT, x, -9, 0, 5.4, 10.4, 9.0)
    box('leg', STEEL, x, 1.4, 0, 2.8, 30.6, 4.4)
    box('leg-top', STEEL, x, 32, 0, 2.2, 24.5, 3.4)
    box('cap', STEEL, x, 56.5, 0, 2.9, 0.7, 4.2, bottom=True)
    box('lamp', BEACON, x, 57.2, 0, 0.9, 0.8, 0.9)
    box('lamp-mid', BEACON, x + s * 1.25, 32.2, 0, 0.5, 0.7, 0.7)
    collider(x, 0, 2.8, 4.4, -9, 57)
    light(s * 7.6, 12.5, 0, (0.75, 0.85, 1.15), 17)
box('beam-low', STEEL, 0, 1.6, 0, 16.4, 2.6, 3.4, bottom=True)
box('beam-deck', STEEL, 0, 17.0, 0, 16.4, 2.6, 3.2, bottom=True)
box('beam-top', STEEL, 0, 49.0, 0, 17.0, 3.0, 2.6, bottom=True)
for y0, y1 in ((19.6, 31.5), (31.5, 49.0)):
    beam('brace', STEEL, (-8.2, y0, 0), (8.2, y1, 0), 0.8, ends=False)
    beam('brace', STEEL, (8.2, y0, 0), (-8.2, y1, 0), 0.8, ends=False)
save('kuro_bridge_tower')


# ---- The two torii ----

def torii(y0, h, half, r, sides, cap_ends):
    """A myojin torii: posts at +-half standing at y0, h tall, the lintel's ends swept up."""
    red, black = mat('vermilion', 0xd23a1e), mat('ink', 0x1c1b1d)
    top = y0 + h
    for s in (-1, 1):
        a = 2 * math.pi / sides
        foot, head = s * half, s * (half - h * 0.035)
        ring = lambda x, rad, y: [(x + rad * math.cos(a * k), y, rad * math.sin(a * k)) for k in range(sides)]
        lo, mid, hi = ring(foot, r * 1.25, y0 - 2.0), ring(foot, r * 1.25, y0 + h * 0.09), ring(head, r * 0.9, top - h * 0.12)
        base = ring(foot, r, y0 + h * 0.09)
        shell('post', red, [[base[k], base[(k + 1) % sides], hi[(k + 1) % sides], hi[k]] for k in range(sides)], (foot, y0 + h / 2, 0))
        shell('sleeve', black, [[lo[k], lo[(k + 1) % sides], mid[(k + 1) % sides], mid[k]] for k in range(sides)] + [mid], (foot, y0 - 0.5, 0))
    nuki = h * 0.055
    box('nuki', red, 0, top - h * 0.265, 0, half * 2 + r * 5, nuki, r * 1.0, bottom=True)
    box('strut', red, 0, top - h * 0.265 + nuki, 0, r * 1.5, h * 0.265 - nuki - h * 0.12, r * 0.8, top=False)
    span = half + r * 4.5
    # Two lintels, red under black, each bent up at the ends.
    for key, y, t, w, ext in ((red, top - h * 0.125, h * 0.06, r * 1.15, 0.0), (black, top - h * 0.065, h * 0.045, r * 1.6, r * 0.9)):
        xs = [-(span + ext), -half * 0.55, half * 0.55, span + ext]
        up = [h * 0.045, 0, 0, h * 0.045]
        lo = [(x, y + u) for x, u in zip(xs, up)]
        hi = [(x + (cap_ends if i == 3 else -cap_ends if i == 0 else 0), y + u + t) for i, (x, u) in enumerate(zip(xs, up))]
        faces = []
        for i in range(3):
            q = [lo[i], lo[i + 1], hi[i + 1], hi[i]]
            faces += [[(a, b, w) for a, b in q], [(a, b, -w) for a, b in q]]
            for e0, e1 in ((lo[i], lo[i + 1]), (hi[i], hi[i + 1])):
                faces.append([(e0[0], e0[1], w), (e1[0], e1[1], w), (e1[0], e1[1], -w), (e0[0], e0[1], -w)])
        for i in (0, 3):
            faces.append([(lo[i][0], lo[i][1], w), (hi[i][0], hi[i][1], w), (hi[i][0], hi[i][1], -w), (lo[i][0], lo[i][1], -w)])
        shell('lintel', key, faces, (0, y + t / 2 + h * 0.012, 0))


ROCK, ROCK2 = mat('rock', 0x55565a), mat('rock-dark', 0x404247)
wob = lambda i, k: 1.0 + 0.13 * math.sin(k * 2.4 + i * 1.7) + 0.07 * math.sin(k * 5.1 + i)
lathe('crag', ROCK, 0, 0, [(9.5, -4.0), (8.6, 0.6), (6.6, 2.4), (5.4, 3.2)], 11, top=True, squash=1.35, jitter=wob)
lathe('crag2', ROCK2, -10.5, -4.0, [(4.6, -4.0), (3.6, 1.6), (1.2, 4.6)], 7, top=True, jitter=wob)
lathe('crag3', ROCK2, 10.8, 3.6, [(3.8, -4.0), (3.0, 0.6), (1.0, 2.2)], 7, top=True, jitter=wob)
torii(3.1, 12.0, 4.4, 0.5, 8, 0.35)
UP = mat('uplight', 0xffd9a0, emissive=True)
for s in (-1, 1):
    box('uplight', UP, s * 3.0, 3.1, 2.5, 0.5, 0.35, 0.4)
    light(s * 3.2, 4.6, 3.4, (2.2, 1.35, 0.75), 15)
    light(s * 3.2, 9.0, -2.6, (1.3, 0.75, 0.4), 11)
collider(0, 0, 17, 11, -4, 3.2)
save('kuro_torii_sea')

torii(0.0, 9.2, 7.2, 0.36, 5, 0.25)
LANTERN = mat('lantern-warm', 0xffc070, emissive=True)
for s in (-1, 1):
    box('lantern', LANTERN, s * 8.2, -0.2, 0, 0.45, 0.95, 0.45)
    light(s * 8.0, 1.9, 1.2, (1.7, 1.0, 0.5), 11)
    collider(s * 7.2, 0, 0.9, 0.9, -2, 8)
save('kuro_torii_road')

# ---- The gantry crane: the rails run along x, the water is at +z, the origin under the sea legs ----

BLUE, GREY, HOUSE = mat('crane', 0x3f78a8), mat('crane-dark', 0x33383e), mat('house', 0xd9dbd6)
FLOOD = mat('flood', 0xfff6dc, emissive=True)
BEACON = mat('beacon', 0xff2a18, emissive=True)
for x in (-8.5, 8.5):
    for z in (0, -18):
        box('leg', BLUE, x, -2.5, z, 1.3, 31.5, 1.5, top=False)
        box('bogie', GREY, x, -0.8, z, 3.4, 1.8, 1.7)
        collider(x, z, 3.4, 1.7, -2.5, 29)
    beam('portal', BLUE, (x, 13.5, 0), (x, 13.5, -18), 1.1, 1.6, ends=False)
    beam('brace', BLUE, (x, 14.0, 0), (x, 28.0, -18), 0.7, ends=False)
    box('girder', BLUE, x * 0.42, 28.6, 4.0, 1.1, 1.9, 78.0, bottom=True)
    beam('mast', BLUE, (x, 29.0, 0), (x * 0.35, 40.0, -3), 1.0, ends=False)
    beam('stay-out', GREY, (x * 0.35, 39.6, -3), (x * 0.42, 30.3, 38), 0.35, ends=False)
    beam('stay-back', GREY, (x * 0.35, 39.6, -3), (x * 0.42, 30.3, -32), 0.35, ends=False)
for z in (0, -18):
    box('cross', BLUE, 0, 27.0, z, 18.3, 1.7, 1.5, bottom=True)
    box('sill', BLUE, 0, 2.2, z, 17.0, 1.2, 1.0, bottom=True)
box('apex', BLUE, 0, 39.2, -3, 7.0, 0.8, 0.9, bottom=True)
for z in (42.5, -34.5):
    box('tie', BLUE, 0, 28.8, z, 7.2, 1.4, 0.8, bottom=True)
box('machinery', HOUSE, 0, 30.5, -22, 7.6, 4.0, 11.0)
box('trolley', GREY, 0, 28.0, 19, 6.0, 0.7, 4.0, bottom=True)
box('cab', HOUSE, 2.6, 25.2, 15.8, 2.2, 2.6, 2.6, bottom=True)
for x in (-2.2, 2.2):
    beam('rope', GREY, (x, 28.0, 19), (x, 15.6, 19), 0.12, ends=False)
box('spreader', mat('spreader', 0xe0a81c), 0, 15.0, 19, 12.0, 0.6, 2.2, bottom=True)
for z in (-9, 9, 30):
    box('flood', FLOOD, 0, 28.2, z, 6.2, 0.3, 0.5, bottom=True)
box('beacon', BEACON, 0, 40.0, -3, 0.8, 0.8, 0.8)
box('beacon-tip', BEACON, 0, 30.2, 42.5, 0.7, 0.7, 0.7)
light(0, 13, -9, (1.8, 1.7, 1.4), 26)
light(0, 9, 8, (1.5, 1.45, 1.25), 22)
save('kuro_crane')

# ---- The containers, 12.2 by 2.44 by 2.6 m, only the faces that show ----

TINTS = [mat(n, c) for n, c in (('box-red', 0x9c3a2c), ('box-blue', 0x2f5f8f), ('box-green', 0x3f7355), ('box-ochre', 0xb98630), ('box-white', 0xc3c4bd))]
STACK = [[5, 4, 5], [3, 5, 4]]
CW, CD, CH = 12.2, 2.44, 2.6
faces = {m.name: [] for m in TINTS}
for i, row in enumerate(STACK):
    for j, tall in enumerate(row):
        x0, z0 = -CW - 0.15 + i * (CW + 0.3), (j - 1.5) * (CD + 0.08)
        x1, z1 = x0 + CW, z0 + CD
        n = lambda a, b: STACK[a][b] if 0 <= a < 2 and 0 <= b < 3 else 0
        for k in range(tall):
            y0, y1 = k * CH + 0.05, (k + 1) * CH
            f = faces[TINTS[(i * 3 + j * 2 + k * 3 + (k * j) % 2) % 5].name]
            if n(i, j - 1) <= k:
                f.append([(x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)])
            if n(i, j + 1) <= k:
                f.append([(x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)])
            if n(i - 1, j) <= k:
                f.append([(x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)])
            if n(i + 1, j) <= k:
                f.append([(x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)])
            if k == tall - 1:
                f.append([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)])
for m in TINTS:
    poly('stack-' + m.name, m, faces[m.name])
collider(0, 0, 25, 7.7, -1, 13)
save('kuro_containers')

# ---- The squid boat: bow at +z, the waterline at y 0 ----

HULL, STRIPE, DECK = mat('hull', 0xdfe3e4), mat('stripe', 0x24568f), mat('deck', 0x6f7f78)
CABIN, GLASS, GREY = mat('cabin', 0xf0f0ea), mat('glass', 0x1d2833), mat('crane-dark', 0x33383e)
BULB, NAV = mat('bulb', 0xf4fff6, emissive=True), mat('beacon', 0xff2a18, emissive=True)
plan = [(1.7, -9.0), (2.15, -4.0), (2.15, 3.0), (1.3, 7.0), (0.0, 9.6)]
sheer = [1.5, 1.35, 1.5, 2.1, 2.7]
rim = [(x, y, z) for (x, z), y in zip(plan, sheer)]
mark = [(x * 0.97, y - 0.55, z * 0.99) for x, y, z in rim]
keel = [(x * 0.72, -1.1, z * 0.90) for x, y, z in rim]
flip = lambda p: (-p[0], p[1], p[2])
for key, a, b in ((STRIPE, rim, mark), (HULL, mark, keel)):
    f = []
    for i in range(4):
        q = [a[i], a[i + 1], b[i + 1], b[i]]
        f += [q, [flip(p) for p in q]]
    f.append([a[0], flip(a[0]), flip(b[0]), b[0]])
    shell('hull', key, f, (0, 0.6, 0))
low = [(x * 0.96, 0.95 + 0.25 * max(0, z) / 9, z * 0.97) for x, y, z in rim]
shell('deck', DECK, [[low[i], low[i + 1], flip(low[i + 1]), flip(low[i])] for i in range(4)], (0, -5, 0))
box('house', CABIN, 0, 0.9, -4.6, 2.9, 2.5, 4.4)
box('bridge', CABIN, 0, 3.4, -4.0, 2.5, 1.7, 2.6)
box('bridge-glass', GLASS, 0, 4.0, -3.98, 2.56, 0.75, 2.66, top=False)
box('roof', STRIPE, 0, 5.1, -4.0, 2.9, 0.2, 3.1, bottom=True)
box('mast-fore', GREY, 0, 1.2, 6.4, 0.22, 5.6, 0.22)
box('mast-aft', GREY, 0, 5.3, -5.0, 0.22, 2.6, 0.22)
box('nav', NAV, 0, 7.9, -5.0, 0.35, 0.35, 0.35)
for s in (-1, 1):
    a, b = (s * 1.25, 5.7, -7.8), (s * 0.75, 5.7, 6.4)
    beam('string', GREY, a, b, 0.10, ends=False)
    beam('yard', GREY, (0, 5.7, b[2]), b, 0.10, ends=False)
    beam('post', GREY, (s * 1.25, 1.2, -7.8), a, 0.14, ends=False)
    for k in range(9):
        t = (k + 0.5) / 9
        x, z = a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t
        r, y = 0.24, 5.32
        ring = [(x + r, y, z), (x, y, z + r), (x - r, y, z), (x, y, z - r)]
        shell('bulb', BULB, [[ring[i], ring[(i + 1) % 4], (x, y - 0.34, z)] for i in range(4)] + [[ring[i], ring[(i + 1) % 4], (x, y + 0.34, z)] for i in range(4)], (x, y, z))
light(0, 4.6, 3.0, (2.0, 2.2, 2.0), 24)
light(0, 4.6, -6.5, (1.6, 1.8, 1.65), 20)
collider(0, 0, 4.3, 18, -1, 5)
save('kuro_squid_boat')
