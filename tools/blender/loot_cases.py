"""
The five loot boxes of src/race/boxes.js, each a small machine with a silhouette of its own (P30-1):

  blender --background --factory-startup --python tools/blender/loot_cases.py [-- --shots=DIR] [kind ...]

writes assets/models/case_<kind>.json; with --shots it also renders what it wrote, at 4 m and as seen from 60 m, into DIR.

Built in game coordinates (x right, y up, z toward the street). Every part is a closed solid, laid through rings of points. This has an
exporter of its own beside kit.py's, for what the game's materials can show and kit.export does not write, per vertex:
  `color`  sRGB, 0 to 255, with the recesses darkened (rays against the whole model) and the beveled edges worn bright;
  `spill`  0 to 255, how much of the glowing parts' light falls on it (one number: the color is `glow`, linear rgb).
The two groups are `solid` and `glow`. `normal` and `uv` are empty: the game rounds what is round (`smoothNormals`, box-view.js). Faces
nobody can see from outside are left out.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'assets', 'models')

IRON = 0x2e3036
DARK = 0x1a1b20
STEEL = 0x757b85
CHROME = 0xa9afb9
# Degrees between two faces up to which the game rounds the edge between them (CREASE in box-view.js).
CREASE = 32

faces = []
frame = [Matrix.Identity(4)]


def rgb(c):
    return [((c >> s) & 255) / 255 for s in (16, 8, 0)]


class at:
    """`with at(matrix):` places what is built inside; frames nest."""

    def __init__(self, *ms):
        self.m = Matrix.Identity(4)
        for m in ms:
            self.m = self.m @ m

    def __enter__(self):
        frame.append(frame[-1] @ self.m)

    def __exit__(self, *_):
        frame.pop()


def move(x, y, z):
    return Matrix.Translation((x, y, z))


def turn(deg, axis='Y'):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def flip(x=1, y=1, z=1):
    return Matrix.Diagonal((x, y, z, 1))


def solid(rings, color, wear=0.0, glow=False, worn=None, rims=()):
    """A closed solid through rings of as many points each. `wear` is the bevel of its sharp edges in meters, drawn in `worn` as are the walls after the rings in `rims`."""
    bm = bmesh.new()
    vs = [[bm.verts.new(frame[-1] @ Vector(p)) for p in ring] for ring in rings]
    n = len(rings[0])
    rim = []
    for r, (a, b) in enumerate(zip(vs, vs[1:])):
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new([a[i], a[j], b[j], b[i]])
            if r in rims:
                rim.append(f)
    bm.faces.new(vs[0])
    bm.faces.new(vs[-1][::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    base = rgb(color)
    edge = rgb(worn) if worn is not None else [c + (0.68 - c) * 0.45 + 0.07 for c in base]
    cut = set(rim)
    if wear:
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(28)]
        made = bmesh.ops.bevel(bm, geom=sharp, offset=wear, segments=1, profile=0.5, affect='EDGES', clamp_overlap=True)
        cut = set(made['faces'])
    bm.normal_update()
    for f in bm.faces:
        if f.calc_area() < 1e-7:
            continue
        shade = 1 if glow else random.uniform(0.93, 1.05)
        faces.append(([v.co.copy() for v in f.verts], f.normal.copy(), [min(1, c * shade) for c in (edge if f in cut else base)], glow))
    bm.free()


def lay(outline, axis, stations, color, **kw):
    """An outline of (u, v) pushed along an axis: stations are (t, scale) or (t, su, sv, du, dv). Along x the outline is (z, y), along y (x, z), along z (x, y)."""
    rings = []
    for t, su, *more in stations:
        sv, du, dv = (more + [su, 0, 0][len(more):])[:3]
        ring = [(u * su + du, v * sv + dv) for u, v in outline]
        rings.append([(t, v, u) if axis == 'x' else (u, t, v) if axis == 'y' else (u, v, t) for u, v in ring])
    solid(rings, color, **kw)


def ngon(n, r=1.0, rot=0.0):
    return [(r * math.cos(math.radians(rot) + 2 * math.pi * k / n), r * math.sin(math.radians(rot) + 2 * math.pi * k / n)) for k in range(n)]


def cut(w, h, c):
    """A rectangle with its corners cut off."""
    w, h = w / 2, h / 2
    return [(w, -h + c), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c), (-w, -h + c), (-w + c, -h), (w - c, -h)]


def lathe(axis, profile, color, sides=14, **kw):
    """Round about an axis through the frame's origin: profile is (t, r)."""
    lay(ngon(sides, 1, 180 / sides), axis, [(t, max(r, 1e-3)) for t, r in profile], color, **kw)


def tube(path, r, color, sides=8, **kw):
    """A round bar along points."""
    pts = [Vector(p) for p in path]
    rings = []
    up = None
    for i, p in enumerate(pts):
        d = ((pts[i] - pts[i - 1]).normalized() if i else Vector()) + ((pts[i + 1] - pts[i]).normalized() if i + 1 < len(pts) else Vector())
        d.normalize()
        up = up or (Vector((0, 1, 0)) if abs(d.y) < 0.8 else Vector((1, 0, 0)))
        s = d.cross(up).normalized()
        up = s.cross(d).normalized()
        rings.append([p + (s * math.cos(2 * math.pi * k / sides) + up * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)])
    solid(rings, color, **kw)


def bend(points, cut_by, steps=3):
    """Points of a path with its inner corners rounded."""
    P = [Vector(p) for p in points]
    out = [P[0]]
    for a, b, c in zip(P, P[1:], P[2:]):
        u, w = b + (a - b).normalized() * cut_by, b + (c - b).normalized() * cut_by
        for i in range(steps + 1):
            t = i / steps
            out.append(u * (1 - t) ** 2 + b * 2 * t * (1 - t) + w * t ** 2)
    return out + [P[-1]]


def bolts(places, axis, r=0.026, h=0.022, color=STEEL):
    """Six-sided heads standing on places, off along an axis: 'x', 'y', 'z', or with a minus."""
    s = -1 if axis[0] == '-' else 1
    for p in places:
        with at(move(*p)):
            lay(ngon(6, r, 15), axis[-1], [(-0.01 * s, 1.15), (h * s, 0.8)], color)


def around(n, axis='Y', start=0.0):
    for k in range(n):
        yield at(turn(start + 360 * k / n, axis))


def both(*ax):
    """Frames for a part and its mirror images across the axes named."""
    out = [flip()]
    for a in ax:
        out += [m @ flip(**{a: -1}) for m in out]
    return [at(m) for m in out]


# PARTS BOX: a canister in amber armor under a cog, its light behind six ribs, held by two clamps.

def parts():
    amber, brown = 0xb06a18, 0x3a2614
    hexa = ngon(6, 1, 0)
    lay(hexa, 'y', [(-0.5, 0.36), (0.5, 0.36)], DARK)
    lay(hexa, 'y', [(-0.17, 0.385), (0.17, 0.385)], 0xffa22e, glow=True)
    for f in both('y'):
        with f:
            lay(hexa, 'y', [(0.12, 0.43), (0.19, 0.52), (0.36, 0.52), (0.5, 0.36)], amber, wear=0.013)
            lay(hexa, 'y', [(0.48, 0.32), (0.55, 0.32), (0.58, 0.28)], IRON, wear=0.01)
            lay(hexa, 'y', [(0.255, 0.535), (0.3, 0.535)], brown)
    for f in around(6):
        with f:
            lay(cut(0.075, 0.11, 0.022), 'y', [(-0.27, 1, 1, 0.47, 0), (-0.17, 1, 1, 0.41, 0), (0.17, 1, 1, 0.41, 0), (0.27, 1, 1, 0.47, 0)], IRON)
    for f in around(6, start=30):
        with f:
            lay(cut(0.035, 0.05, 0.01), 'y', [(-0.2, 1, 1, 0.345, 0), (0.2, 1, 1, 0.345, 0)], DARK)
            bolts([(0.45, y, 0) for y in (-0.33, 0.33)], 'x', 0.03, 0.026)
    for f in both('x'):
        with f:
            jaw = [(0.34, 0.6), (0.56, 0.44), (0.62, 0.3), (0.62, 0.1), (0.57, 0.04), (0.57, -0.04), (0.62, -0.1), (0.62, -0.3), (0.56, -0.44), (0.34, -0.6),
                   (0.3, -0.5), (0.49, -0.36), (0.52, -0.2), (0.49, -0.08), (0.49, 0.08), (0.52, 0.2), (0.49, 0.36), (0.3, 0.5)]
            slab(jaw, 0.09, IRON, bow=0.8)
            bolts([(0.555, s * 0.3, 0.09) for s in (-1, 1)], 'z', 0.034, 0.026)
            bolts([(0.555, s * 0.3, -0.09) for s in (-1, 1)], '-z', 0.034, 0.026)
            with at(move(0.565, 0, 0)):
                lathe('z', [(-0.15, 0.04), (-0.14, 0.055), (0.14, 0.055), (0.15, 0.04)], CHROME, 12)
    teeth = [(rad * math.cos(math.radians(36 * k + d)), rad * math.sin(math.radians(36 * k + d))) for k in range(10) for d, rad in ((-12, 0.3), (-6.5, 0.395), (6.5, 0.395), (12, 0.3))]
    with at(move(0, 0.665, 0), turn(-90, 'X')):
        slab(teeth, 0.055, STEEL, bow=0.72)
    lathe('y', [(0.55, 0.23), (0.63, 0.23)], 0xffa22e, 12, glow=True)
    lathe('y', [(0.7, 0.2), (0.735, 0.17)], IRON, 12)
    lay(hexa, 'y', [(0.72, 0.13), (0.8, 0.13), (0.825, 0.1)], CHROME, wear=0.009)
    lathe('y', [(0.81, 0.06), (0.87, 0.05)], DARK, 8)
    for f in around(4, start=45):
        with f:
            slab([(0.2, -0.5), (0.34, -0.42), (0.5, -0.52), (0.52, -0.74), (0.44, -0.74), (0.4, -0.6), (0.2, -0.6)], 0.05, IRON, bow=0.75)
    for f in around(2, start=60):
        with f:
            tube(bend([(0.2, 0.54, 0), (0.37, 0.6, 0), (0.555, 0.38, 0), (0.555, 0.14, 0), (0.42, 0.06, 0)], 0.08, 2), 0.03, STEEL, 8)


def slab(outline, half, color, bow=0.86, **kw):
    """A plate cut to any outline of (x, y), convex or not, `half` thick either way of z = 0, its faces a little smaller than its middle."""
    cx = sum(p[0] for p in outline) / len(outline)
    cy = sum(p[1] for p in outline) / len(outline)
    n = len(outline)
    inner = []
    for i, p in enumerate(outline):
        a, b = Vector(outline[i - 1]), Vector(outline[(i + 1) % n])
        q = Vector(p)
        t = ((b - q).normalized() + (q - a).normalized()).normalized()
        area = sum(outline[k][0] * outline[(k + 1) % n][1] - outline[(k + 1) % n][0] * outline[k][1] for k in range(n))
        nrm = Vector((-t.y, t.x)) * (1 if area > 0 else -1)
        inner.append(q + nrm * half * (1 - bow))
    rings = [[(x, y, -half) for x, y in inner], [(x, y, -half * bow) for x, y in outline], [(x, y, half * bow) for x, y in outline], [(x, y, half) for x, y in inner]]
    solid(rings, color, rims=(0, 2), **kw)


# TOOLBOX: a gabled red chest in three iron hoops that carry a round bar, with the exhausts of a racer low on its flanks.

def tool():
    red = 0xb3201a
    low = [(0.25, -0.4), (0.33, -0.33), (0.44, 0.0), (0.44, 0.045), (-0.44, 0.045), (-0.44, 0.0), (-0.33, -0.33), (-0.25, -0.4)]
    lid = [(0.44, 0.095), (0.44, 0.14), (0.3, 0.3), (0.13, 0.36), (-0.13, 0.36), (-0.3, 0.3), (-0.44, 0.14), (-0.44, 0.095)]
    ends = [(-0.66, 0.74), (-0.52, 1), (0.52, 1), (0.66, 0.74)]
    lay(low, 'x', ends, red, wear=0.013)
    lay(lid, 'x', ends, red, wear=0.013)
    lay([(0.405, 0.03), (0.405, 0.11), (-0.405, 0.11), (-0.405, 0.03)], 'x', [(-0.6, 0.86, 1), (-0.52, 1), (0.52, 1), (0.6, 0.86, 1)], 0xff5a24, glow=True)
    hoop = [(0.27, -0.45), (0.36, -0.37), (0.49, 0.0), (0.49, 0.15), (0.34, 0.35), (0.12, 0.44), (0.085, 0.56), (0.04, 0.6), (-0.04, 0.6), (-0.085, 0.56), (-0.12, 0.44),
            (-0.34, 0.35), (-0.49, 0.15), (-0.49, 0.0), (-0.36, -0.37), (-0.27, -0.45)]
    for x in (-0.42, 0.42):
        with at(move(x, 0, 0), turn(90)):
            slab(hoop, 0.055, IRON, bow=0.75)
            bolts([(s * u, v, z) for s in (-1, 1) for u, v in ((0.4, -0.1), (0.3, 0.27)) for z in (0.055,)], 'z', 0.026, 0.02)
            bolts([(s * u, v, z) for s in (-1, 1) for u, v in ((0.4, -0.1), (0.3, 0.27)) for z in (-0.055,)], '-z', 0.026, 0.02)
    with at(move(0, 0.52, 0)):
        lathe('x', [(-0.72, 0.03), (-0.7, 0.045), (0.7, 0.045), (0.72, 0.03)], CHROME, 12)
        lathe('x', [(-0.24, 0.05), (-0.22, 0.064), (0.22, 0.064), (0.24, 0.05)], DARK, 12)
        for f in both('x'):
            with f:
                lathe('x', [(0.55, 0.05), (0.56, 0.075), (0.63, 0.075), (0.64, 0.05)], IRON, 12)
    for f in both('z'):
        with f:
            for x in (-0.18, 0.18):
                with at(move(x, 0.07, 0.455)):
                    lay(cut(0.13, 0.2, 0.03), 'z', [(-0.04, 1), (0.025, 1), (0.05, 0.75)], STEEL, rims=(1,))
                    lay(cut(0.05, 0.05, 0.015), 'z', [(0.04, 1), (0.06, 0.8)], 0xff5a24, glow=True)
            for k in range(4):
                y = -0.08 - 0.055 * k
                z = 0.44 + (y - 0.0) * 0.333
                with at(move(0, y, z), turn(-38, 'X')):
                    lay(cut(0.5 - 0.04 * k, 0.022, 0.008), 'z', [(-0.05, 1), (0.035, 0.94)], IRON)
            tube(bend([(-0.42, -0.34, 0.3), (-0.42, -0.36, 0.42), (0.56, -0.36, 0.42), (0.74, -0.27, 0.42)], 0.07, 2), 0.045, CHROME, 12)
            with at(move(0.735, -0.273, 0.42), turn(26.5, 'Z')):
                lathe('x', [(-0.08, 0.045), (0.0, 0.066), (0.05, 0.066), (0.02, 0.05)], STEEL, 12)
                lathe('x', [(0.0, 0.045), (0.03, 0.045)], 0xff5a24, 12, glow=True)
    for f in both('x'):
        with f, at(move(0.62, -0.02, 0)):
            lathe('x', [(-0.06, 0.19), (0.05, 0.17), (0.07, 0.14)], IRON, 14)
            lathe('x', [(0.05, 0.115), (0.085, 0.1)], 0xff5a24, 14, glow=True)
            for g in around(3, 'X'):
                with g:
                    lay(cut(0.045, 0.32, 0.015), 'x', [(0.03, 1), (0.1, 0.8)], IRON)


# POLICE LOCKER: a vault of eight armor plates about a blue eye that looks out on both sides.

def locker():
    white, navy, blue = 0xd6dce8, 0x1c202a, 0x2f7dff
    octa = ngon(8, 1, 22.5)
    lay(octa, 'z', [(-0.2, 0.46), (0.2, 0.46)], DARK)
    lay(octa, 'z', [(-0.13, 0.545), (0.13, 0.545)], blue, glow=True)

    def plate(half_deg, r0, r1, chamfer):
        a = math.radians(half_deg)
        o = [(r0 * math.cos(a), -r0 * math.sin(a)), (r1 * math.cos(a) , -r1 * math.sin(a) + chamfer), (r1 * math.cos(a) + chamfer * 0.55, -r1 * math.sin(a) + chamfer * 2.1)]
        return o + [(x, -y) for x, y in reversed(o)]

    def armor(o, z, color):
        cx = 0.3
        lay(o, 'z', [(-z, 0.8, 0.86, cx * 0.17, 0), (-z * 0.55, 1), (z * 0.55, 1), (z, 0.8, 0.86, cx * 0.17, 0)], color, wear=0.013)

    for f in around(4, 'Z', 0):
        with f:
            armor(plate(25, 0.3, 0.66, 0.035), 0.3, white)
            for z, ax in ((0.29, 'z'), (-0.29, '-z')):
                bolts([(0.52, s * 0.13, z) for s in (-1, 1)], ax, 0.028, 0.024)
                with at(move(0.42, 0, z * 1.01)):
                    lay(cut(0.045, 0.17, 0.015), 'z', [(-0.03, 1), (0.012 * (1 if z > 0 else -1), 0.9)], navy)
    for f in around(4, 'Z', 45):
        with f:
            armor(plate(13.5, 0.32, 0.6, 0.02), 0.24, navy)
            tube([(0.52, 0, -0.27), (0.52, 0, 0.27)], 0.035, STEEL, 8)
    for s in (1, -1):
        with at(flip(z=s)):
            lathe('z', [(0.2, 0.33), (0.3, 0.31), (0.345, 0.26), (0.33, 0.2), (0.27, 0.19)], IRON, 16)
            lathe('z', [(0.26, 0.19), (0.3, 0.175), (0.335, 0.12), (0.35, 0.05)], blue, 16, glow=True)
            for f in around(6, 'Z', 15):
                with f:
                    lay([(0.12, -0.012), (0.27, -0.045), (0.27, 0.045), (0.12, 0.012)], 'z', [(0.3, 1), (0.36, 0.96)], DARK)
    for f in both('x'):
        with f:
            tube(bend([(0.6, 0.2, 0), (0.76, 0.2, 0), (0.76, -0.2, 0), (0.6, -0.2, 0)], 0.07), 0.03, IRON, 8)
    lay(cut(0.3, 0.2, 0.04), 'y', [(0.6, 1), (0.71, 0.86)], navy, wear=0.008)
    for x, c in ((0.075, 0x2f7dff), (-0.075, 0xff2a2a)):
        lay(cut(0.11, 0.13, 0.03), 'y', [(0.7, 1, 1, x, 0), (0.76, 0.9, 0.9, x, 0), (0.785, 0.55, 0.55, x, 0)], c, glow=True)


# BLACK CASE: a faceted black casket with gold in its seams, a burning core in its chest and a broken halo behind it.

def black():
    coal, gold, fire = 0x1a1b22, 0xf2b03c, 0xffb63a
    coffin = [(0.22, -0.72), (0.43, 0.27), (0.25, 0.62), (-0.25, 0.62), (-0.43, 0.27), (-0.22, -0.72)]
    lid = [(0.12, -0.54), (0.25, 0.22), (0.14, 0.44), (-0.14, 0.44), (-0.25, 0.22), (-0.12, -0.54)]
    rings = [[(x, y, -0.27) for x, y in lid], [(x, y, -0.1) for x, y in coffin], [(x, y, 0.1) for x, y in coffin], [(x, y, 0.27) for x, y in lid]]
    solid(rings, coal, wear=0.017, worn=0xffc04c)
    lay([(x * 1.035, y * 1.03) for x, y in coffin], 'z', [(-0.022, 1), (0.022, 1)], fire, glow=True)
    for s in (1, -1):
        with at(flip(z=s)):
            slab_z([(0.035, -0.5), (0.05, -0.16), (0.0, -0.1), (-0.05, -0.16), (-0.035, -0.5)], 0.25, 0.295, gold)
            slab_z([(0.05, 0.4), (0.09, 0.24), (0.0, 0.2), (-0.09, 0.24), (-0.05, 0.4)], 0.25, 0.295, gold)
            slab_z([(0.012, -0.44), (0.02, -0.2), (-0.02, -0.2), (-0.012, -0.44)], 0.28, 0.305, fire, glow=True)
            with at(move(0, 0.05, 0)):
                lay(ngon(4, 1, 0), 'z', [(0.24, 0.2), (0.3, 0.18), (0.31, 0.15)], gold, wear=0.008)
                lay(ngon(4, 1, 0), 'z', [(0.3, 0.13), (0.34, 0.1), (0.385, 0.012)], fire, glow=True)
            for f in both('x'):
                with f:
                    for y, x in ((0.27, 0.43), (-0.1, 0.352), (-0.45, 0.277)):
                        claw(x, y, gold)
    for a in (-58, -29, 0, 29, 58):
        with at(move(0, 0.24, 0), turn(a, 'Z')):
            L = 0.68 if a == 0 else 0.62 if abs(a) == 29 else 0.6
            slab([(-0.045, 0.36), (0.045, 0.36), (0.05, L - 0.1), (0.0, L), (-0.05, L - 0.1)], 0.03, gold, bow=0.6)
    halo(0.53, 0.035, gold)


def slab_z(outline, z0, z1, color, **kw):
    lay(outline, 'z', [(z0, 1), (z1, 0.9)], color, **kw)


def claw(x, y, color):
    """A gold hook round the casket's edge, from its rim to its lid."""
    p = [(x + 0.03, 0.0), (x + 0.03, 0.13), (x - 0.1, 0.25), (x - 0.13, 0.22), (x - 0.02, 0.09), (x - 0.02, 0.0)]
    solid([[(u, y - 0.035, z) for u, z in p], [(u, y + 0.035, z) for u, z in p]], color, wear=0.007)


def halo(r, w, color):
    with at(move(0, 0.24, 0)):
        for a0, a1 in ((-18, 24), (38, 84), (96, 142), (156, 198)):
            n = 4
            ring = []
            for k in range(n + 1):
                a = math.radians(a0 + (a1 - a0) * k / n)
                c, s = math.cos(a), math.sin(a)
                ring.append([((r + u) * c, (r + u) * s, z) for u, z in ((-w, 0), (0, 0.03), (w, 0), (0, -0.03))])
            solid(ring, color)


# WEAPON CASE: a long case of olive plates over a dark frame, a red light along its flanks, a muzzle at one end and a stock at the other.

def weapon():
    olive, sand, red = 0x515f36, 0xb0983f, 0xff3a22
    top = [(0.285, 0.065), (0.32, 0.1), (0.32, 0.14), (0.19, 0.26), (0, 0.305), (-0.19, 0.26), (-0.32, 0.14), (-0.32, 0.1), (-0.285, 0.065)]
    low = [(0.285, -0.015), (0.32, -0.05), (0.32, -0.08), (0.18, -0.225), (0, -0.265), (-0.18, -0.225), (-0.32, -0.08), (-0.32, -0.05), (-0.285, -0.015)]
    lay(cut(0.44, 0.42, 0.12), 'x', [(-0.84, 0.85), (-0.76, 1), (0.76, 1), (0.84, 0.85)], DARK)
    lay([(0.29, -0.015), (0.29, 0.065), (-0.29, 0.065), (-0.29, -0.015)], 'x', [(-0.7, 1), (0.7, 1)], red, glow=True)
    for o in (top, low):
        lay(o, 'x', [(-0.76, 0.72), (-0.6, 1), (-0.36, 1)], olive, wear=0.013)
        lay(o, 'x', [(-0.27, 1), (0.27, 1)], olive, wear=0.013)
        lay(o, 'x', [(0.36, 1), (0.6, 1), (0.76, 0.72)], olive, wear=0.013)
    band = [(0.36, -0.1), (0.36, 0.15), (0.2, 0.3), (0, 0.345), (-0.2, 0.3), (-0.36, 0.15), (-0.36, -0.1), (-0.19, -0.285), (0.19, -0.285)]
    for x in (-0.315, 0.315):
        lay(band, 'x', [(x - 0.055, 0.96), (x - 0.035, 1), (x + 0.035, 1), (x + 0.055, 0.96)], IRON, wear=0.01)
        bolts([(x, 0.025, 0.36)], 'z', 0.032, 0.03, sand)
        bolts([(x, 0.025, -0.36)], '-z', 0.032, 0.03, sand)
    for f in both('z'):
        with f:
            tube([(-0.74, -0.17, 0.33), (0.74, -0.17, 0.33)], 0.032, STEEL, 12)
            for x in (-0.66, 0.0, 0.66):
                lay(cut(0.13, 0.1, 0.03), 'x', [(x - 0.045, 1, 1, 0.32, -0.17), (x + 0.045, 1, 1, 0.32, -0.17)], IRON)
            for x in (-0.12, -0.04, 0.04, 0.12):
                with at(move(x, 0.2, 0.25), turn(-45, 'X')):
                    lay(cut(0.035, 0.13, 0.012), 'z', [(-0.02, 1), (0.02, 0.85)], DARK)
    with at(move(0.8, 0.02, 0)):
        lay(cut(0.5, 0.5, 0.14), 'x', [(-0.06, 1), (0.05, 0.92), (0.1, 0.66)], IRON, wear=0.012)
        lathe('x', [(0.08, 0.17), (0.17, 0.17), (0.19, 0.145), (0.15, 0.11)], STEEL, 14)
        lathe('x', [(0.1, 0.115), (0.165, 0.105)], red, 14, glow=True)
    with at(move(-0.8, 0.02, 0)):
        lay(cut(0.5, 0.5, 0.14), 'x', [(0.06, 1), (-0.05, 0.92), (-0.1, 0.7)], IRON, wear=0.012)
        for z in (-0.13, 0.13):
            with at(move(-0.06, 0, z)):
                slab([(0.0, 0.2), (-0.1, 0.13), (-0.13, -0.1), (-0.06, -0.24), (0.02, -0.2)], 0.035, sand, wear=0.007)
    tube(bend([(-0.24, 0.26, 0), (-0.19, 0.42, 0), (0.19, 0.42, 0), (0.24, 0.26, 0)], 0.07, 2), 0.028, STEEL, 8)
    tube([(-0.12, 0.42, 0), (0.12, 0.42, 0)], 0.043, DARK, 10)
    with at(move(0.52, 0.29, 0)):
        lathe('y', [(0.0, 0.085), (0.035, 0.08)], IRON, 12)
        lathe('y', [(0.03, 0.06), (0.075, 0.055), (0.105, 0.025)], red, 12, glow=True)


# What makes it, the color of its light, and its scale.
KINDS = {'parts': (parts, 0xffb04a, 0.88), 'tool': (tool, 0xff6a3a, 0.9), 'locker': (locker, 0x4a92ff, 0.9), 'black': (black, 0xffb43c, 0.86), 'weapon': (weapon, 0xff4a30, 0.96)}


def rays(n):
    """Directions spread evenly over a ball."""
    g = math.pi * (3 - math.sqrt(5))
    return [Vector((math.sqrt(1 - (1 - 2 * (k + 0.5) / n) ** 2) * math.cos(g * k), 1 - 2 * (k + 0.5) / n, math.sqrt(1 - (1 - 2 * (k + 0.5) / n) ** 2) * math.sin(g * k))) for k in range(n)]


BALL = rays(110)


def baked(kind):
    """Builds a kind and returns its triangles as (points, colors, spill, glow), its middle at the origin."""
    faces.clear()
    random.seed(7)
    make, _, scale = KINDS[kind]
    with at(Matrix.Scale(scale, 4)):
        make()
    lo = [min(p[k] for f in faces for p in f[0]) for k in range(3)]
    hi = [max(p[k] for f in faces for p in f[0]) for k in range(3)]
    mid = Vector([(a + b) / 2 for a, b in zip(lo, hi)])
    verts, polys = [], []
    for ps, *_rest in faces:
        for p in ps:
            p -= mid
        polys.append(range(len(verts), len(verts) + len(ps)))
        verts += ps
    tree = BVHTree.FromPolygons(verts, [list(p) for p in polys])
    lamps = [(sum(ps, Vector()) / len(ps), n, sum((ps[i] - ps[0]).cross(ps[i + 1] - ps[0]).length / 2 for i in range(1, len(ps) - 1))) for ps, n, _c, g in faces if g]

    def look(p, n, far):
        """The share of the sky over a point that nothing hides within `far` meters."""
        o = p + n * 0.004
        seen = [tree.ray_cast(o, d, far)[0] is None for d in BALL if d.dot(n) > 0.08]
        return sum(seen) / len(seen)

    known = {}
    out = []
    for ps, n, color, glow in faces:
        c = sum(ps, Vector()) / len(ps)
        rim = ps + [(p + q) / 2 for p, q in zip(ps, ps[1:] + ps[:1])]
        spots = [c] + [p.lerp(c, t) for t in (0.06, 0.35, 0.65) for p in rim]
        if not any(look(p, n, 9) for p in spots):
            continue
        cols, spill = [], []
        for p in ps:
            key = (*(round(v, 3) for v in p), *(round(v, 1) for v in n))
            if key not in known:
                q = p.lerp(c, 0.04)
                light = 0.0
                for at_, ln, area in lamps:
                    d = at_ - q
                    r2 = d.length_squared + 0.004
                    light += area * max(0.0, d.dot(n) / math.sqrt(r2) + 0.15) * max(0.15, -d.dot(ln) / math.sqrt(r2)) / r2
                known[key] = (look(q, n, 0.35), light)
            ao, light = known[key]
            # Dust and soot below, clean above.
            k = 1 if glow else (0.2 + 0.8 * ao ** 0.9) * (0.88 + 0.2 * max(-0.6, min(0.6, p.y)))
            cols.append([v * k for v in color])
            spill.append(0 if glow else min(1.0, light * 0.32 * (0.35 + 0.65 * ao)))
        for tri in cut_up(ps, n):
            out.append(([ps[i] for i in tri], [cols[i] for i in tri], [spill[i] for i in tri], glow))
    out.sort(key=lambda t: t[3])
    return out


def cut_up(ps, n):
    """The corners of a face's triangles, wound to its normal; those that rounding would empty are dropped."""
    ps = [Vector([round(v, 4) for v in p]) for p in ps]
    tris = []
    for a, b, c in tessellate_polygon([ps]):
        w = (ps[b] - ps[a]).cross(ps[c] - ps[a])
        if w.length < 1e-6:
            continue
        tris.append((a, b, c) if w.dot(n) > 0 else (a, c, b))
    return tris


def linear(c):
    return [round(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4, 4) for v in rgb(c)]


def write(kind, tris):
    solids = sum(1 for t in tris if not t[3])
    pts = [p for t in tris for p in t[0]]
    size = [round(max(p[k] for p in pts) - min(p[k] for p in pts), 2) for k in range(3)]
    data = {
        'name': f'case_{kind}', 'size': size, 'glow': linear(KINDS[kind][1]),
        'materials': [{'name': 'solid', 'color': 0xffffff, 'tex': '', 'emissive': False}, {'name': 'glow', 'color': KINDS[kind][1], 'tex': '', 'emissive': True}],
        'groups': [{'material': 0, 'start': 0, 'count': solids * 3}, {'material': 1, 'start': solids * 3, 'count': (len(tris) - solids) * 3}],
        'position': [round(v, 4) for p in pts for v in p],
        'color': [round(max(0, min(1, v)) * 255) for t in tris for c in t[1] for v in c],
        'spill': [round(v * 255) for t in tris for v in t[2]],
        'normal': [], 'uv': [], 'colliders': [], 'lights': [],
    }
    with open(os.path.join(OUT, f'case_{kind}.json'), 'w', newline='\n') as f:
        json.dump(data, f, separators=(',', ':'))
    print('CASE', kind, 'triangles', len(tris), 'glowing', len(tris) - solids, 'size', size)


def shots(kind, folder):
    """Pictures of what was written: three sides at about 4 m, and as big as it is at 60 m on a 480 line screen, enlarged six times."""
    with open(os.path.join(OUT, f'case_{kind}.json')) as f:
        d = json.load(f)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    P = d['position']
    n = len(P) // 3
    me = bpy.data.meshes.new(kind)
    me.from_pydata([(P[i * 3], -P[i * 3 + 2], P[i * 3 + 1]) for i in range(n)], [], [(i, i + 1, i + 2) for i in range(0, n, 3)])
    col = me.color_attributes.new('col', 'BYTE_COLOR', 'CORNER')
    emit = me.color_attributes.new('emit', 'FLOAT_COLOR', 'CORNER')
    solids = d['groups'][0]['count']
    for i in range(n):
        c = [v / 255 for v in d['color'][i * 3:i * 3 + 3]]
        col.data[i].color_srgb = (*c, 1)
        s = d['spill'][i] / 255
        lin = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
        emit.data[i].color = (*([v * 1.6 for v in lin] if i >= solids else [s * g * (0.25 + 0.75 * l) for g, l in zip(d['glow'], lin)]), 1)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=5e-4)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(CREASE))
    m = bpy.data.materials.new(kind)
    m.use_nodes = True
    nt = m.node_tree
    bs = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    for name, sock in (('col', 'Base Color'), ('emit', 'Emission Color')):
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = name
        nt.links.new(a.outputs[0], bs.inputs[sock])
    bs.inputs['Emission Strength'].default_value = 1.0
    bs.inputs['Roughness'].default_value = 0.45
    me.materials.append(m)
    scene = bpy.context.scene
    turns = [(28, 0, 0), (0, 0, 0), (118, 12, 0)]
    for i, (yaw, tip, _) in enumerate(turns):
        o = bpy.data.objects.new(kind, me)
        o.rotation_euler = (math.radians(tip), 0, math.radians(yaw))
        o.location = ((i - 1) * 1.95, 0, 0)
        w = o.modifiers.new('w', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
        scene.collection.objects.link(o)
    for at_, energy, color, size in (((-3, -4, 3.5), 260, (1, 0.82, 0.6), 1.5), ((4, 3, 2.5), 200, (0.5, 0.65, 1), 2), ((2, -4, -1), 30, (0.7, 0.8, 1), 3)):
        ld = bpy.data.lights.new('l', 'AREA')
        ld.energy, ld.color, ld.size = energy, color, size
        lo = bpy.data.objects.new('l', ld)
        lo.location = at_
        lo.rotation_euler = (-Vector(at_)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(lo)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = next(x for x in world.node_tree.nodes if x.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.035, 0.04, 0.055, 1)
    scene.world = world
    cd = bpy.data.cameras.new('c')
    cam = bpy.data.objects.new('c', cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for engine in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            pass
    scene.view_settings.view_transform = 'Standard'
    cd.lens_unit = 'FOV'
    cd.angle = math.radians(62)
    cam.location = (0, -4.9, 1.0)
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.render.resolution_x, scene.render.resolution_y = 1560, 620
    scene.render.filepath = os.path.join(folder, f'{kind}.png')
    bpy.ops.render.render(write_still=True)
    # At 60 m a 60 degree view of 480 lines has 7 lines a meter.
    cd.type = 'ORTHO'
    cd.ortho_scale = 6.2
    scene.render.resolution_x, scene.render.resolution_y = 43, 14
    scene.render.filter_size = 1.0
    scene.render.filepath = os.path.join(folder, f'{kind}_far.png')
    bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    folder = next((a[8:] for a in args if a.startswith('--shots=')), None)
    for kind in [a for a in args if a in KINDS] or KINDS:
        write(kind, baked(kind))
        if folder:
            shots(kind, folder)
