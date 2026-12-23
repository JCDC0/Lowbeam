"""
The police attack helicopter that hunts low over the road and lays stun mines (P12-1, P12-3): narrow, two seats
one behind the other under stepped canopies, stub wings with a mine rack under each, skids, a shrouded tail rotor.
Panda livery, white over black with 警察 on the flanks.

  blender --background --factory-startup --python tools/blender/heli_hunter.py

`-- --preview DIR` also renders it from four sides into DIR. Three models come out: `heli_hunter` (the body),
`heli_hunter_rotor` (around its hub at the origin, spinning about y) and `heli_hunter_tail` (the fan in the shroud,
around its hub at the origin, spinning about x). The nose faces +z, x is its left, the skids stand on y 0.
They carry no normals or uvs: `meshOf` smooths them as it does the rounded cars.

Fixed points, in the frame HELI_PARTS uses:
  MAST   (0, 3.22, 0.1)             the main rotor's hub
  TAIL   (0, 2.16, -6.2)            the fan's hub, in the middle of the shroud
  LIGHT  (0, 0.62, 3.75)            the nose lamp's glass, where the searchlight starts
  RACKS  (1.36, 0.7, 0.05) and (-1.36, 0.7, 0.05)   the mouth of each mine rack, where a mine falls from
`strobe-red` and `strobe-blue` are materials of their own, so the view can flash them.
"""

import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'kit.py'), encoding='utf-8').read(), 'kit.py', 'exec'))

from mathutils.bvhtree import BVHTree

clear()

WHITE = mat('body', 0xe9edf0)
BLACK = mat('black', 0x22262c)
GREY = mat('belly', 0x343a41)
GLASS = mat('glass', 0x18242f)
DARK = mat('dark', 0x33373c)
METAL = mat('metal', 0x8d949a)
BLADE = mat('blade', 0x2a2e32)
TIP = mat('blade-tip', 0xe0b020)
GOLD = mat('crest', 0xe2b23a)
MINE = mat('mine', 0x4b5560)
LAMP = mat('searchlight', 0xfff6e0, emissive=True)
RED = mat('strobe-red', 0xff2418, emissive=True)
BLUE = mat('strobe-blue', 0x2a5cff, emissive=True)
GREEN = mat('nav-green', 0x2aff6a, emissive=True)
AMBER = mat('mine-light', 0xff5a20, emissive=True)

MAST = (0.0, 3.22, 0.1)
TAIL = (0.0, 2.16, -6.2)
FAN = 0.56


def sample(stations, per):
    """Stations with `per` steps between each two, on a Catmull-Rom curve."""
    out = []
    n = len(stations)
    for i in range(n - 1):
        p = [stations[max(0, i - 1)], stations[i], stations[i + 1], stations[min(n - 1, i + 2)]]
        for s in range(per):
            t = s / per
            out.append(tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(*p)))
    out.append(stations[-1])
    return out


def skin(stations, sides, per=2, cx=0.0):
    """A bmesh along z from (z, y middle, half width, up, down, squareness): 2 is an ellipse, more is boxier."""
    bm = bmesh.new()
    rings = []
    for (z, yc, hw, up, down, sq) in sample(stations, per):
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, s = math.cos(a), math.sin(a)
            x = math.copysign(abs(c) ** (2 / sq), c) * max(hw, 0.004)
            y = math.copysign(abs(s) ** (2 / sq), s) * max(up if s > 0 else down, 0.004)
            ring.append(bm.verts.new(g2b(cx + x, yc + y, z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new([a[k], a[j], b[j], b[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def cut(bm, point, normal):
    """Splits the faces a plane crosses, so that a color can end on a clean line."""
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4, plane_co=g2b(*point), plane_no=g2b(*normal))


def paint(name, bm, pick):
    """One object from a bmesh whose faces take the material `pick(x, y, z)` gives for their middle."""
    mats = []
    for f in bm.faces:
        m = pick(*b2g(f.calc_center_median()))
        if m not in mats:
            mats.append(m)
        f.material_index = mats.index(m)
    ob = _obj(name, bm, mats[0])
    for m in mats[1:]:
        ob.data.materials.append(m)
    return ob


def tube(name, material, pts, r, sides=6):
    """A round bar through game-space points."""
    bm = bmesh.new()
    ps = [g2b(*p) for p in pts]
    rings = []
    for i, p in enumerate(ps):
        d = (ps[min(i + 1, len(ps) - 1)] - ps[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
        v = d.cross(u)
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r) for k in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new([a[k], a[j], b[j], b[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


def slab(name, material, outline, axis, lo, hi, taper=1.0):
    """
    A flat part from an outline. axis 'x' stands it along the body, points (z, y), from x lo to hi;
    axis 'y' lays it level, points (x, z). `taper` shrinks the hi face toward its middle.
    """
    bm = bmesh.new()
    mu = sum(p[0] for p in outline) / len(outline)
    mv = sum(p[1] for p in outline) / len(outline)
    place = (lambda u, v, w: g2b(w, v, u)) if axis == 'x' else (lambda u, v, w: g2b(u, w, v))
    a = [bm.verts.new(place(u, v, lo)) for u, v in outline]
    b = [bm.verts.new(place(mu + (u - mu) * taper, mv + (v - mv) * taper, hi)) for u, v in outline]
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([a[i], a[j], b[j], b[i]])
    bm.faces.new(a)
    bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


# The hull, nose to the shroud: a slim keel under the seats, a waist behind the engines, a long thin boom.
HULL = [
    (4.62, 1.18, 0.05, 0.05, 0.05, 2.0),
    (4.40, 1.18, 0.27, 0.22, 0.24, 2.2),
    (3.80, 1.24, 0.42, 0.36, 0.40, 2.5),
    (2.60, 1.34, 0.52, 0.46, 0.56, 2.8),
    (1.10, 1.42, 0.60, 0.62, 0.66, 2.9),
    (-0.40, 1.50, 0.62, 0.72, 0.70, 2.8),
    (-1.60, 1.64, 0.52, 0.62, 0.56, 2.5),
    (-2.60, 1.80, 0.33, 0.40, 0.36, 2.2),
    (-3.80, 1.92, 0.22, 0.26, 0.25, 2.1),
    (-5.45, 2.04, 0.15, 0.18, 0.18, 2.0),
]


def waist(z):
    """The height where white ends and black begins: level along the cabin, climbing the boom to the tail."""
    return 1.44 if z > 0.6 else 1.44 + (0.6 - z) * 0.115


hull = skin(HULL, 16)
cut(hull, (0, 1.44, 0.6), (0, 1, 0))
cut(hull, (0, 1.44, 0.6), (0, 1, 0.115))
for z in (4.12, 0.6, -4.55, -4.95):
    cut(hull, (0, 0, z), (0, 0, 1))
cut(hull, (0, 0.98, 0), (0, 1, 0))


def livery(x, y, z):
    if z > 4.12:
        return BLACK
    if -4.95 < z < -4.55:
        return GOLD
    if y < 0.98:
        return GREY
    return BLACK if y < waist(z) else WHITE


hull_tree = BVHTree.FromBMesh(hull)
paint('body-hull', hull, livery)

# Two canopies, the gunner's low in front and the pilot's a step higher behind, framed in body color.
for name, st, bars in (
    ('front', [(3.98, 1.50, 0.05, 0.04, 0.2, 2.0), (3.55, 1.52, 0.33, 0.30, 0.3, 2.2), (2.85, 1.58, 0.42, 0.56, 0.3, 2.4),
               (2.20, 1.62, 0.44, 0.62, 0.3, 2.4), (1.86, 1.62, 0.44, 0.60, 0.3, 2.4)], (3.30, 2.52)),
    ('rear', [(2.16, 1.70, 0.36, 0.30, 0.3, 2.2), (1.72, 1.76, 0.45, 0.70, 0.3, 2.4), (1.10, 1.80, 0.48, 0.82, 0.3, 2.4),
              (0.40, 1.80, 0.48, 0.80, 0.3, 2.5), (0.02, 1.80, 0.46, 0.74, 0.3, 2.5)], (1.50, 0.74)),
):
    c = skin(st, 12)
    for z in bars:
        cut(c, (0, 0, z + 0.035), (0, 0, 1))
        cut(c, (0, 0, z - 0.035), (0, 0, 1))
    for x in (-0.045, 0.045):
        cut(c, (x, 0, 0), (1, 0, 0))
    sill = 1.80 if name == 'front' else 1.96
    cut(c, (0, sill, 0), (0, 1, 0))
    end = st[-1][0] + 0.12
    cut(c, (0, 0, end), (0, 0, 1))

    def pane(x, y, z, bars=bars, sill=sill, end=end):
        frame = y < sill or z < end or abs(x) < 0.045 or any(abs(z - b) < 0.035 for b in bars)
        return WHITE if frame else GLASS

    paint(f'body-canopy-{name}', c, pane)

# The engine deck: the gearbox hump with an engine on each side, their mouths open forward, pipes turned out behind.
paint('body-deck', skin([(0.62, 2.2, 0.20, 0.36, 0.3, 2.6), (0.30, 2.2, 0.34, 0.60, 0.3, 2.8), (-0.60, 2.2, 0.36, 0.58, 0.3, 2.8),
                         (-1.60, 2.14, 0.26, 0.40, 0.3, 2.5), (-2.50, 2.08, 0.08, 0.10, 0.2, 2.0)], 14), lambda x, y, z: WHITE)
for sx in (-1, 1):
    paint(f'body-engine{sx}', skin([(0.42, 2.24, 0.23, 0.22, 0.22, 2.3), (0.20, 2.24, 0.27, 0.27, 0.27, 2.4), (-0.90, 2.22, 0.27, 0.26, 0.27, 2.4),
                                    (-1.45, 2.20, 0.19, 0.18, 0.19, 2.1)], 10, 2, sx * 0.56), lambda x, y, z: BLACK if z > 0.4 else WHITE)
    cylinder(f'body-intake{sx}', DARK, sx * 0.56, 2.24, 0.40, 0.17, 0.05, 12, axis='z')
    tube(f'body-exhaust{sx}', DARK, [(sx * 0.56, 2.2, -1.36), (sx * 0.62, 2.24, -1.62), (sx * 0.78, 2.30, -1.84)], 0.15, 8)
cylinder('body-mast', DARK, MAST[0], 2.72, MAST[2], 0.11, 0.46, 10)
paint('body-swash', skin([(0.42, 2.84, 0.10, 0.05, 0.05, 2), (0.10, 2.84, 0.26, 0.06, 0.06, 2), (-0.22, 2.84, 0.10, 0.05, 0.05, 2)], 8), lambda x, y, z: DARK)

# Stub wings with a rack of five mines under each, and a plate at the tip.
for sx in (-1, 1):
    wing = [(sx * 0.45, 0.62), (sx * 1.86, 0.36), (sx * 1.86, -0.38), (sx * 0.45, -0.62)]
    slab(f'body-wing{sx}', WHITE, wing, 'y', 1.46, 1.53, 0.9)
    slab(f'body-wing-low{sx}', BLACK, wing, 'y', 1.46, 1.38, 0.82)
    slab(f'body-tip{sx}', BLACK, [(0.55, 1.36), (0.42, 1.58), (-0.42, 1.74), (-0.55, 1.70), (-0.46, 1.32)], 'x', sx * 1.85, sx * 1.91, 0.92)
    box(f'body-pylon{sx}', DARK, sx * 1.36, 1.16, 0.0, 0.10, 0.26, 0.62)
    slab(f'body-rack{sx}', BLACK, [(1.02, 0.96), (0.86, 1.17), (-0.86, 1.17), (-0.96, 0.96)], 'x', sx * 1.36 - 0.25, sx * 1.36 + 0.25, 1.0)
    for i in range(5):
        z = 0.76 - i * 0.36
        cylinder(f'body-mine{sx}{i}', MINE, sx * 1.36, 0.97, z, 0.165, -0.17, 8)
        cylinder(f'body-minelamp{sx}{i}', AMBER, sx * 1.36, 0.81, z, 0.055, -0.03, 4)
    for side in (-0.23, 0.23):
        box(f'body-rail{sx}{side}', METAL, sx * 1.36 + side, 0.86, 0.04, 0.035, 0.1, 1.84, bottom=True)

# Skids on two bowed cross tubes, turned up at the front.
for sx in (-1, 1):
    tube(f'body-skid{sx}', DARK, [(sx * 0.98, 0.42, 2.72), (sx * 1.02, 0.17, 2.48), (sx * 1.04, 0.055, 2.1), (sx * 1.04, 0.055, 0.2), (sx * 1.04, 0.055, -1.35)], 0.055, 6)
for z in (1.55, -0.65):
    tube(f'body-cross{z}', DARK, [(-1.04, 0.07, z), (-0.90, 0.46, z), (-0.56, 0.80, z), (0.56, 0.80, z), (0.90, 0.46, z), (1.04, 0.07, z)], 0.05, 6)

# The nose: a ball with the searchlight, a camera beside it, a wire cutter over the canopy.
paint('body-ball', skin([(4.02, 0.72, 0.05, 0.05, 0.05, 2), (3.94, 0.72, 0.17, 0.17, 0.17, 2), (3.75, 0.72, 0.24, 0.23, 0.22, 2),
                         (3.56, 0.72, 0.17, 0.17, 0.17, 2), (3.48, 0.72, 0.05, 0.05, 0.05, 2)], 12, 1), lambda x, y, z: DARK)
cylinder('body-lamp', LAMP, 0, 0.52, 3.75, 0.17, -0.05, 12)
cylinder('body-lampfront', LAMP, 0, 0.72, 3.99, 0.12, 0.05, 10, axis='z')
box('body-ballneck', DARK, 0, 0.8, 3.72, 0.2, 0.2, 0.3)
slab('body-cutter', DARK, [(2.34, 2.2), (2.12, 2.52), (2.04, 2.5), (2.1, 2.2)], 'x', -0.02, 0.02)
for sx in (-1, 1):
    box(f'body-pitot{sx}', METAL, sx * 0.34, 1.22, 4.32, 0.03, 0.03, 0.5, bottom=True)

# The tail: a deep fin with the fan let into it, a small keel, a level tailplane with end plates.
N = 20
FY, FZ = TAIL[1], TAIL[2]


def shroud():
    """The duct as a turned ring, thick at the hub's height, that fairs into the fin and the boom."""
    bm = bmesh.new()
    prof = [(FAN + 0.02, 0.13), (FAN + 0.10, 0.17), (FAN + 0.22, 0.12), (FAN + 0.28, 0.0), (FAN + 0.22, -0.12), (FAN + 0.10, -0.17), (FAN + 0.02, -0.13)]
    rings = [[bm.verts.new(g2b(x, FY + math.sin(2 * math.pi * i / N) * r, FZ + math.cos(2 * math.pi * i / N) * r)) for r, x in prof] for i in range(N)]
    for i in range(N):
        a, b = rings[i], rings[(i + 1) % N]
        for k in range(len(prof)):
            j = (k + 1) % len(prof)
            bm.faces.new([a[k], a[j], b[j], b[k]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


paint('body-shroud', shroud(), lambda x, y, z: BLACK if math.hypot(y - FY, z - FZ) < FAN + 0.06 else WHITE)
for i in range(3):
    a = math.pi / 2 + 2 * math.pi * i / 3
    tube(f'body-stator{i}', DARK, [(-0.08, FY, FZ), (-0.08, FY + math.sin(a) * (FAN + 0.05), FZ + math.cos(a) * (FAN + 0.05))], 0.028, 5)


def fin(name, pts, half, pick):
    """A blade standing in the middle plane: its outline (z, y) swells to `half` inside its edges."""
    bm = bmesh.new()
    mz = sum(p[0] for p in pts) / len(pts)
    my = sum(p[1] for p in pts) / len(pts)
    edge = [bm.verts.new(g2b(0, y, z)) for z, y in pts]
    for s in (-1, 1):
        inner = [bm.verts.new(g2b(s * half, my + (y - my) * 0.72, mz + (z - mz) * 0.72)) for z, y in pts]
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new([edge[i], edge[j], inner[j], inner[i]])
        bm.faces.new(inner)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    paint(name, bm, pick)


fin('body-fin', [(-5.72, 2.72), (-6.18, 3.30), (-6.62, 3.86), (-7.02, 3.90), (-6.98, 3.30), (-6.72, 2.62), (-6.2, 2.88)], 0.075, lambda x, y, z: BLACK)
fin('body-keel', [(-5.90, 1.44), (-6.42, 1.40), (-6.74, 0.98), (-6.60, 0.94), (-6.24, 1.08)], 0.05, lambda x, y, z: BLACK)
slab('body-plane', WHITE, [(-1.30, -4.98), (-1.30, -4.62), (0, -4.36), (1.30, -4.62), (1.30, -4.98), (0, -5.0)], 'y', 1.98, 2.05, 0.96)
for sx in (-1, 1):
    slab(f'body-endplate{sx}', BLACK, [(-4.52, 1.94), (-4.72, 2.36), (-5.10, 2.46), (-5.06, 1.80), (-4.74, 1.70)], 'x', sx * 1.29, sx * 1.34, 0.94)

# Lights: red and blue strobes over the deck and under the belly, red to the left and green to the right.
box('body-strobe-l', RED, 0.13, 2.62, -1.02, 0.2, 0.14, 0.34)
box('body-strobe-r', BLUE, -0.13, 2.62, -1.02, 0.2, 0.14, 0.34)
box('body-strobe-low-l', RED, 0.11, 0.70, 0.75, 0.2, 0.14, 0.32, bottom=True)
box('body-strobe-low-r', BLUE, -0.11, 0.70, 0.75, 0.2, 0.14, 0.32, bottom=True)
box('body-nav-l', RED, 1.93, 1.50, 0.12, 0.06, 0.07, 0.2, bottom=True)
box('body-nav-r', GREEN, -1.93, 1.50, 0.12, 0.06, 0.07, 0.2, bottom=True)


def lettering(name, text, material, z, y, height, side):
    """Painted letters: flat type laid on the hull from one side, read from that side."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body = text
    cu.resolution_u = 1
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.size = height
    ob = bpy.data.objects.new(name + '-type', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.objects.remove(ob, do_unlink=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        gz = z - side * v.co.x
        gy = y + v.co.y
        hit = hull_tree.ray_cast(g2b(side * 3, gy, gz), g2b(-side, 0, 0))[0]
        v.co = g2b((abs(b2g(hit)[0]) + 0.012) * side, gy, gz)
    return _obj(name, bm, material)


for sx in (-1, 1):
    lettering(f'body-keisatsu{sx}', '警察', WHITE, -1.16, 1.38, 0.56, sx)

# The main rotor: four blades with swept yellow tips on a jointed hub, turned about y.
cylinder('rotor-hub', DARK, 0, -0.09, 0, 0.2, 0.2, 12)
cylinder('rotor-cap', METAL, 0, 0.11, 0, 0.1, 0.07, 10)
for i in range(4):
    a = math.pi / 2 * i
    s, c = math.sin(a), math.cos(a)

    def at(r, across, y, s=s, c=c):
        return (s * r + c * across, y, c * r - s * across)

    tube(f'rotor-arm{i}', METAL, [at(0.15, 0, 0), at(0.8, 0, 0.02)], 0.055, 6)
    for name, m, rows in (
        ('blade', BLADE, [(0.62, -0.10, 0.12, 0.02), (1.05, -0.18, 0.16, 0.03), (4.55, -0.18, 0.16, 0.11)]),
        ('tip', TIP, [(4.55, -0.18, 0.16, 0.11), (4.80, -0.20, 0.13, 0.115), (5.05, -0.32, -0.10, 0.12)]),
    ):
        bm = bmesh.new()
        rings = [[bm.verts.new(g2b(*at(r, e, y + dy))) for e, dy in ((lead, 0.0), ((lead + trail) / 2, 0.028), (trail, 0.006), ((lead + trail) / 2, -0.02))] for r, trail, lead, y in rows]
        for p, q in zip(rings, rings[1:]):
            for k in range(4):
                j = (k + 1) % 4
                bm.faces.new([p[k], p[j], q[j], q[k]])
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        _obj(f'rotor-{name}{i}', bm, m)

# The fan: nine twisted blades about x.
cylinder('tail-hub', DARK, -0.07, 0, 0, 0.13, 0.15, 10, axis='x')
cylinder('tail-cap', METAL, 0.08, 0, 0, 0.07, 0.03, 8, axis='x')
for i in range(9):
    a = 2 * math.pi * i / 9
    s, c = math.sin(a), math.cos(a)
    quad = [(0.10, -0.045, 0.045), (FAN - 0.01, -0.02, 0.055)]
    pts = [(-t, s * r + c * w, c * r - s * w) for r, t, w in ((quad[0][0], 0.045, -0.04), (quad[1][0], 0.02, -0.055), (quad[1][0], -0.02, 0.055), (quad[0][0], -0.045, 0.04))]
    poly(f'tail-blade{i}', BLADE, [pts])

OUT = os.path.join(HERE, '..', '..', 'assets', 'models')
for name, part in (('heli_hunter', 'body-'), ('heli_hunter_rotor', 'rotor-'), ('heli_hunter_tail', 'tail-')):
    path = os.path.join(OUT, name + '.json')
    print(export(name, path, only=lambda n, part=part: n.startswith(part)))
    with open(path) as f:
        data = json.load(f)
    data['normal'] = []
    data['uv'] = []
    print(name, len(data['position']) // 9, 'triangles', data['size'])
    with open(path, 'w') as f:
        json.dump(data, f, separators=(',', ':'))

if '--preview' in sys.argv:
    out = sys.argv[sys.argv.index('--preview') + 1]
    for ob in bpy.context.scene.objects:
        if ob.name.startswith('rotor-'):
            ob.location = g2b(*MAST)
        elif ob.name.startswith('tail-'):
            ob.location = g2b(*TAIL)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 1100, 620
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, eye, look in (('front', (6, 3.2, 11), (0, 1.6, 0.6)), ('side', (14.5, 1.9, -1.2), (0, 1.9, -1.2)), ('rear', (-6.5, 4.6, -12), (0, 1.7, -1.5)), ('low', (3.4, -1.2, 7.4), (0, 1.4, 0.8))):
        cam.location = g2b(*eye)
        cam.rotation_euler = (g2b(*look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'hunter_{name}.png')
        bpy.ops.render.render(write_still=True)
