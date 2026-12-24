"""
What the player cars of P23-1 (hero_hachi, hero_senko, hero_suzaku) are built with. Runs after kit.py, in the
same namespace, before the car's own script (run_hero.py does all three).

The car's own frame: y up, ground at 0, +z the front, +x the car's left, the origin under the center of
gravity. Only the left half is written down: `face` adds every polygon and its mirror image.

The shell is a stack of loops, each running from the middle of the tail, round the rear corner, along the side
and round the front corner to the middle of the nose, so a bumper and a fender are one surface with no seam.
The cabin is a stack of loops of the same kind from the belt line to the roof. `bands` fills the cells between
two loops with the part a cell belongs to; `cap` closes the top with hood, deck or roof. What lies on the paint
(door lines, lamps, badges) is thrown on it by `lay`, from the front, the back, the side or above.
"""

import math
import os

from mathutils import Vector
from mathutils.bvhtree import BVHTree

clear()

MATS = {
    'paint': mat('paint', 0xf5f5f5),
    'accent': mat('accent', 0x17171a),
    'glass': mat('glass', 0x243345),
    'lamp': mat('lamp', 0xfff9d6, emissive=True),
    'tail': mat('tail', 0xe6161c, emissive=True),
    'trim': mat('trim', 0x1f1f24),
    'under': mat('under', 0x0d0d0f),
    'chrome': mat('chrome', 0xb4b8be),
    'plate': mat('plate', 0xccd0d6),
    'signal': mat('signal', 0xd9791a),
    'lens': mat('lens', 0xc9ced4),
    'fog': mat('fog', 0xe8c23c),
    'cooler': mat('cooler', 0x8b9096),
}
FACES = {k: [] for k in MATS}


# ---- Small sums ----

def sub(a, b):
    return tuple(p - q for p, q in zip(a, b))


def add(a, b, k=1.0):
    return tuple(p + q * k for p, q in zip(a, b))


def dot(a, b):
    return sum(p * q for p, q in zip(a, b))


def mix(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def middle(pts):
    return tuple(sum(p[i] for p in pts) / len(pts) for i in range(3))


def unit(v):
    n = math.sqrt(dot(v, v)) or 1
    return tuple(p / n for p in v)


def normal(pts):
    """Newell's normal, good for a polygon that is not quite flat."""
    n = [0, 0, 0]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
            n[i] += (a[j] - b[j]) * (a[k] + b[k])
    return n


def curve(*knots):
    """A smooth line through (z, value) knots that never overshoots them (Fritsch and Carlson)."""
    zs, vs = zip(*sorted(knots))
    n = len(zs)
    d = [(vs[i + 1] - vs[i]) / (zs[i + 1] - zs[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def value(z):
        if z <= zs[0]:
            return vs[0]
        if z >= zs[-1]:
            return vs[-1]
        i = next(k for k in range(n - 1) if z <= zs[k + 1])
        h = zs[i + 1] - zs[i]
        t = (z - zs[i]) / h
        return ((2 * t ** 3 - 3 * t ** 2 + 1) * vs[i] + (t ** 3 - 2 * t ** 2 + t) * h * m[i]
                + (3 * t ** 2 - 2 * t ** 3) * vs[i + 1] + (t ** 3 - t ** 2) * h * m[i + 1])
    return value


def table(zs, *rows):
    """One curve for each row of values over the same places along the car."""
    return [curve(*zip(zs, row)) for row in rows]


# ---- Faces ----

def face(key, pts, out=None, twin=True):
    """A polygon and its mirror image, wound as given (counter-clockwise from outside) or to face `out`."""
    pts = [p for i, p in enumerate(pts) if math.dist(p, pts[i - 1]) > 1e-4]
    if len(pts) < 3:
        return
    if out is not None and dot(normal(pts), out) < 0:
        pts = pts[::-1]
    FACES[key].append(pts)
    if twin:
        FACES[key].append([(-x, y, z) for x, y, z in reversed(pts)])


def strip(key, a, b, out, twin=True):
    """Quads between two lines of points of the same length."""
    for i in range(len(a) - 1):
        face(key[i] if isinstance(key, list) else key, [a[i], a[i + 1], b[i + 1], b[i]], out, twin)


def seam(key, a, b, out):
    """Closes the gap between two lines of points that run the same way but not in step."""
    i = j = 0
    while i < len(a) - 1 or j < len(b) - 1:
        if j == len(b) - 1 or (i < len(a) - 1 and math.dist(a[i + 1], b[j]) <= math.dist(a[i], b[j + 1])):
            face(key, [a[i], a[i + 1], b[j]], out)
            i += 1
        else:
            face(key, [a[i], b[j + 1], b[j]], out)
            j += 1


def tube(key, rings, caps=(True, True), twin=True):
    """A closed skin through rings of the same number of points: a pod, a pipe, a wing."""
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        c = middle(a + b)
        for i in range(n):
            q = [a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]]
            face(key, q, sub(middle(q), c), twin)
    for on, end, next_ in ((caps[0], rings[0], rings[1]), (caps[1], rings[-1], rings[-2])):
        if on:
            face(key, end, sub(middle(end), middle(next_)), twin)


def block(key, x0, x1, y0, y1, z0, z1, twin=True, inner=True):
    """A box; without its inner end when it meets its own mirror image."""
    side = lambda x: [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    tube(key, [side(x0), side(x1)], (inner, True), twin)


def ring(x, y, z, r, n, squash=1.0):
    return [(x + r * math.cos(2 * math.pi * (i + 0.5) / n), y + r * squash * math.sin(2 * math.pi * (i + 0.5) / n), z) for i in range(n)]


def pipe(x, y, z0, z1, r, n=14):
    """An exhaust tip from z0 back to z1, on its own side only: a rolled lip and a dark hole."""
    wall = r * 0.2
    tube('chrome', [ring(x, y, z0, r, n), ring(x, y, z1 + 0.008, r, n), ring(x, y, z1, r - wall * 0.4, n), ring(x, y, z1 + 0.004, r - wall, n)], (False, False), False)
    face('under', ring(x, y, z1 + 0.012, r - wall * 0.9, n), (0, 0, -1), False)


# ---- The shell ----

# How far a dark lining stays behind the paint's edge: flush with it, smooth_car.py would lay it on top.
TUCK = 0.012


def smax(a, b, k=0.02):
    """The larger of two, rounded where they cross."""
    return 0.5 * (a + b + math.sqrt((a - b) ** 2 + k * k)) - k / 2


def arch(axle, r, hub, sill, n=11):
    """The columns over a wheel: (z on the arch, its height there, z once the columns have spread evenly)."""
    a0 = math.asin((sill - hub) / r)
    out = []
    for i in range(n):
        a = a0 + (math.pi - 2 * a0) * i / (n - 1)
        z = axle - r * math.cos(a)
        out.append((z, hub + r * math.sin(a), axle + r * math.cos(a0) * (2 * i / (n - 1) - 1)))
    return out


def flanks(cols, X, Y, gap, spread, flare):
    """
    The rows of a side. `cols` are places along the car or an arch's columns; row 0 runs round the arches, and
    every row above keeps `gap` over them while its columns `spread` from the arch's to even ones. A row lifted by an
    arch takes the width the side has at that height, or its lip would face the ground; `flare` is how far the arch stands out.
    """
    low = min(c[1] for c in cols if isinstance(c, tuple))
    rows = []
    for r in range(len(X)):
        row = []
        for c in cols:
            if isinstance(c, tuple):
                z = c[0] + (c[2] - c[0]) * spread[r]
                y = c[1] if r == 0 else smax(Y[r](z), c[1] + gap[r])
                lift = min(1, max(0, c[1] - low) / 0.2)
                x = curve(*[(Y[k](z), X[k](z)) for k in range(len(X))])(y) + flare * lift * (1 - r / (len(X) - 1)) ** 1.5
            else:
                z, y = c, Y[r](c)
                x = X[r](z)
            row.append((x, y, z))
        rows.append(row)
    return rows


def around(corner, us, y, z, power):
    """The end of a loop, from its corner to the middle: `us` are shares of the corner's half width, y and z the middle's."""
    x0, y0, z0 = corner
    return [(x0 * u, y + (y0 - y) * u * u, z + (z0 - z) * u ** power) for u in us]


def bands(rows, key):
    """The cells between loops that run from the tail to the nose, the lowest first; `key(row, column)` names each, None leaves it open."""
    for r, (a, b) in enumerate(zip(rows, rows[1:])):
        for c in range(len(a) - 1):
            k = key(r, c)
            if k:
                face(k, [a[c], b[c], b[c + 1], a[c + 1]])


def cap(key, rows):
    """A top through cross rows from the side to the middle, the rearmost first."""
    for a, b in zip(rows, rows[1:]):
        for i in range(len(a) - 1):
            face(key, [a[i], a[i + 1], b[i + 1], b[i]], (0, 1, 0))


def hollow(rows, r0, r1, c0, c1, depth, wall='under', back='under'):
    """A mouth where `bands` left the cells of rows r0 to r1 and columns c0 to c1 open: walls going in along z, and a back."""
    dz = -depth if rows[r0][c0][2] > 0 else depth
    deep = lambda p: (p[0], p[1], p[2] + dz)
    rows = [[(x, y, z + (TUCK if dz > 0 else -TUCK)) for x, y, z in row] for row in rows]
    low, high = rows[r0][c0:c1 + 1], rows[r1][c0:c1 + 1]
    strip(wall, low, [deep(p) for p in low], (0, 1, 0))
    strip(wall, high, [deep(p) for p in high], (0, -1, 0))
    for c, s in ((c0, 1), (c1, -1)):
        if rows[r0][c][0] > 0.001:
            end = [rows[r][c] for r in range(r0, r1 + 1)]
            inward = 1 if rows[r0][c0][0] < rows[r0][c1][0] else -1
            strip(wall, end, [deep(p) for p in end], (s * inward, 0, 0))
    strip(back, [deep(p) for p in low], [deep(p) for p in high], (0, 0, -dz))


def wells(rows, spans, hub, walls):
    """The wheel wells, closed: a dark lip in from the arch and a wall behind the tire. `spans` are the arches' columns (first, last)."""
    for (c0, c1), wall in zip(spans, walls):
        edge = [(x - TUCK, y, z) for x, y, z in rows[0][c0:c1 + 1]]
        axle = (edge[0][2] + edge[-1][2]) / 2
        edge = [(edge[0][0], 0.17, edge[0][2])] + edge + [(edge[-1][0], 0.17, edge[-1][2])]
        inner = [(wall, y, z) for _, y, z in edge]
        for i in range(len(edge) - 1):
            m = mix(edge[i], edge[i + 1], 0.5)
            face('under', [edge[i], edge[i + 1], inner[i + 1], inner[i]], (0, hub - m[1], axle - m[2]))
        face('under', inner, (1, 0, 0))


def floor(rows, spans, walls):
    """The underside at 17 cm, narrow between the wells, and the turn under from the sills and bumpers down to it."""
    low = rows[0]
    (r0, r1), (f0, f1) = spans
    under = lambda p: (p[0] * 0.97, 0.17, p[2] * 0.99)
    for c0, c1 in ((0, r0), (r1, f0), (f1, len(low) - 1)):
        line = low[c0:c1 + 1]
        edge = [(p[0], 0.17, p[2]) if i in (r0, r1, f0, f1) else under(p) for i, p in enumerate(line, c0)]
        for i in range(len(line) - 1):
            m = middle([line[i], line[i + 1]])
            face('under', [line[i], line[i + 1], edge[i + 1], edge[i]], (m[0], -0.3, m[2] if c0 != r1 else 0))
        face('under', [(0, 0.17, edge[0][2])] + edge + [(0, 0.17, edge[-1][2])], (0, -1, 0))
    for (c0, c1), wall in zip(spans, walls):
        face('under', [(0, 0.17, low[c0][2]), (wall, 0.17, low[c0][2]), (wall, 0.17, low[c1][2]), (0, 0.17, low[c1][2])], (0, -1, 0))


def blade(key, line, reach, y0, y1):
    """A lip along a line of points (a splitter, a skirt), standing `reach` out of it from y0 up to y1."""
    out = []
    for i, p in enumerate(line):
        a, b = line[max(0, i - 1)], line[min(len(line) - 1, i + 1)]
        n = unit((-(b[2] - a[2]), 0, b[0] - a[0]))
        if n[0] * p[0] + n[2] * p[2] < 0:
            n = (-n[0], 0, -n[2])
        if p[0] < 1e-6:
            n = (0, 0, 1 if p[2] > 0 else -1)
        k = reach[i] if isinstance(reach, list) else reach
        out.append((p[0] + n[0] * k, p[2] + n[2] * k))
    top, low = [(x, y1, z) for x, z in out], [(x, y0, z) for x, z in out]
    strip(key, [(p[0] * 0.97, y1 + 0.004, p[2] * 0.985) for p in line], top, (0, 1, 0))
    strip(key, [(p[0] * 0.9, y0, p[2] * 0.95) for p in line], low, (0, -1, 0))
    for i in range(len(line) - 1):
        m = middle([top[i], top[i + 1]])
        face(key, [top[i], top[i + 1], low[i + 1], low[i]], sub(m, middle([line[i], line[i + 1]])))
    for i in (0, -1):
        if line[i][0] > 1e-6:
            j = 1 if i == 0 else -2
            face(key, [(line[i][0] * 0.97, y1, line[i][2]), top[i], low[i], (line[i][0] * 0.9, y0, line[i][2])], sub(line[i], line[j]))


# ---- The cabin ----

def cabin(base, top, levels, bulge, key):
    """
    Glass and pillars between the belt and the roof: matching loops of points, `levels` the shares of the way up
    and `bulge(column)` how far a column leans out halfway. Returns the loops.
    """
    rows = []
    for t in levels:
        rows.append([add(mix(b, u, t), bulge(c), 4 * t * (1 - t)) for c, (b, u) in enumerate(zip(base, top))])
    bands(rows, key)
    return rows


# ---- Laying things on the paint ----

VIEWS = {
    'front': lambda a, b: ((a, b, 5), (0, 0, -1)),
    'rear': lambda a, b: ((a, b, -5), (0, 0, 1)),
    'side': lambda a, b: ((5, b, a), (-1, 0, 0)),
    'top': lambda a, b: ((a, 5, b), (0, -1, 0)),
}
SKIN = []


def skin():
    """Remembers the shell as it is now, for `lay`."""
    faces = FACES['paint'] + FACES['accent'] + FACES['chrome'] + FACES['glass']
    verts = [Vector(p) for f in faces for p in f]
    polys, n = [], 0
    for f in faces:
        polys.append(list(range(n, n + len(f))))
        n += len(f)
    SKIN[:] = [BVHTree.FromPolygons(verts, polys)]


def lay(view, a, b, lift=0.007):
    """The point of the shell seen at (a, b) from a side, `lift` off it: x, y from the front and back, z, y from the side, x, z from above."""
    o, d = VIEWS[view](a, b)
    at, n, _, _ = SKIN[0].ray_cast(Vector(o), Vector(d))
    if at is None:
        raise ValueError(f'nothing to lay on, {view} at {a}, {b}')
    if n.dot(Vector(d)) > 0:
        n = -n
    return tuple(at + n * lift)


def patch(key, view, corners, lift=0.007, n=4, m=1, twin=True):
    """A four-cornered piece laid on the shell, in n by m cells: corners a, b along one edge, c, d back along the other."""
    a, b, c, d = corners
    p = lambda i, j: lay(view, *mix(mix(a, b, i / n), mix(d, c, i / n), j / m), lift)
    away = tuple(-v for v in VIEWS[view](0, 0)[1])
    for j in range(m):
        strip(key, [p(i, j) for i in range(n + 1)], [p(i, j + 1) for i in range(n + 1)], away, twin)


def line(view, pts, w=0.012, key='under', lift=0.006, step=0.09, twin=True):
    """A thin strip along a path on the shell: a gap between panels."""
    path = [pts[0]]
    for a, b in zip(pts, pts[1:]):
        k = max(1, math.ceil(math.dist(a, b) / step))
        path += [mix(a, b, i / k) for i in range(1, k + 1)]
    left, right = [], []
    for i, p in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        l = math.dist(a, b)
        n = (-(b[1] - a[1]) / l * w / 2, (b[0] - a[0]) / l * w / 2)
        left.append(lay(view, p[0] + n[0], p[1] + n[1], lift))
        right.append(lay(view, p[0] - n[0], p[1] - n[1], lift))
    strip(key, left, right, tuple(-v for v in VIEWS[view](0, 0)[1]), twin)


def disc(key, at, n, r, sides=16, r0=0.0, squash=1.0, twin=True):
    """A round face, or a ring from r0 to r, about a point, facing n."""
    n = unit(n)
    u = unit((n[2], 0, -n[0]))
    v = (n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0])
    spot = lambda k, q: add(add(at, u, math.cos(2 * math.pi * (k + 0.5) / sides) * q), v, math.sin(2 * math.pi * (k + 0.5) / sides) * q * squash)
    if not r0:
        face(key, [spot(k, r) for k in range(sides)], n, twin)
        return
    for k in range(sides):
        face(key, [spot(k, r), spot(k + 1, r), spot(k + 1, r0), spot(k, r0)], n, twin)


def can(key, at, n, r, depth, sides=16, squash=1.0, twin=True):
    """The wall of a round housing from its face back into the body."""
    n = unit(n)
    u = unit((n[2], 0, -n[0]))
    v = (n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0])
    circle = lambda c: [add(add(c, u, math.cos(2 * math.pi * (k + 0.5) / sides) * r), v, math.sin(2 * math.pi * (k + 0.5) / sides) * r * squash) for k in range(sides)]
    tube(key, [circle(at), circle(add(at, n, -depth))], (False, False), twin)


def finish(name):
    """Hands every part to Blender and writes assets/models/<name>.json."""
    for key, faces in FACES.items():
        if faces:
            poly(key, MATS[key], faces)
    out = export(name, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models', name + '.json'))
    print(name, out['verts'] // 3, 'triangles', {k: sum(len(f) - 2 for f in v) for k, v in FACES.items() if v})
