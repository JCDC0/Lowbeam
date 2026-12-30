"""
The sprites of the powerups and weapons (P32-1, part C): 35 small machines, each modelled here, rendered on its own and cut down to a cell of 160 px.

  blender --background --factory-startup --python tools/blender/power_sprites.py [-- [--cells=DIR] [--lay] [id ...]]

writes assets/ui/powers.png, COLS cells a row in the order of SPRITES (the same as in src/ui/sprites.js). A rendered cell is kept in DIR (default: the
system's temporary folder), so naming ids redraws only those and lays the rest again as they were; --lay redraws
none that is there. All 35 take about five minutes.

Built in game coordinates (x right, y up, z toward the viewer) with the shapes of loot_cases.py; only `solid` is this file's own, since here a part is a
Blender object with a real material. A color is a number (worn metal) or a string, see `material`.
"""

import math
import os
import random
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import loot_cases as kit  # noqa: E402
from loot_cases import DARK, IRON, STEEL, around, at, bend, bolts, both, cut, flip, lathe, lay, move, ngon, slab, tube, turn  # noqa: E402

OUT = os.path.join(HERE, '..', '..', 'assets', 'ui', 'powers.png')
CELL = 160
OVER = 4
COLS = 6
SAMPLES = 40
CHROME = 'chrome'
GOLD = 'gold'
COPPER = 'copper'
RUBBER = 'rubber'

SPRITES = {}
materials = {}


def sprite(az=32, el=28, roll=0, glow=0xffffff, halo=1.0):
    """Registers a model: where the camera stands (degrees), how far the picture is turned, and the color of the light it gives off."""
    def add(f):
        SPRITES[f.__name__.rstrip('_')] = {'build': f, 'az': az, 'el': el, 'roll': roll, 'glow': glow, 'halo': halo}
        return f
    return add


def linear(c):
    return [((v / 255 + 0.055) / 1.055) ** 2.4 if v > 10 else v / 255 / 12.92 for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255)]


# Materials

class Nodes:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.tree.nodes.clear()
        self.out = self.tree.nodes.new('ShaderNodeOutputMaterial')

    def add(self, kind, inputs=None, **props):
        n = self.tree.nodes.new(f'ShaderNode{kind}')
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.tree.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n

    def ramp(self, fac, stops):
        n = self.add('ValToRGB', {'Fac': fac})
        e = n.color_ramp.elements
        while len(e) < len(stops):
            e.new(0.5)
        for el, (p, c) in zip(e, stops):
            el.position = p
            el.color = (*(linear(c) if isinstance(c, int) else (c, c, c)), 1)
        return n.outputs['Color']

    def math(self, op, a, b=0.0):
        return self.add('Math', {0: a, 1: b}, operation=op).outputs[0]

    def mix(self, fac, a, b, blend='MIX'):
        n = self.add('Mix', data_type='RGBA', blend_type=blend)
        for i, v in ((0, fac), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.tree.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[2]

    def end(self, shader):
        self.tree.links.new(shader.outputs[0], self.out.inputs['Surface'])
        return self.mat


def shade(c, k):
    r = [min(255, max(0, round(((c >> s) & 255) * k))) for s in (16, 8, 0)]
    return r[0] << 16 | r[1] << 8 | r[2]


def worn(name, base, edge, metallic, rough, grime=0.5, wear=1.0):
    """Metal or paint: darker in its recesses and in patches, bright where an edge has been rubbed."""
    n = Nodes(name)
    where = n.add('TexCoord').outputs['Object']
    noise = n.add('TexNoise', {'Vector': where, 'Scale': 4.5, 'Detail': 5.0, 'Roughness': 0.65}).outputs['Fac']
    body = n.mix(n.ramp(noise, [(0.38, grime), (0.6, 1.0)]), (*linear(shade(base, 0.45)), 1), (*linear(base), 1))
    ao = n.add('AmbientOcclusion', {'Distance': 0.22}, samples=6).outputs['AO']
    body = n.mix(1.0, body, n.ramp(ao, [(0.25, 0.2), (0.85, 1.0)]), 'MULTIPLY')
    soft = n.add('Bevel', {'Radius': 0.03}, samples=6).outputs[0]
    flat = n.add('NewGeometry').outputs['Normal']
    bent = n.math('SUBTRACT', 1.0, n.add('VectorMath', {0: soft, 1: flat}, operation='DOT_PRODUCT').outputs['Value'])
    rub = n.math('MULTIPLY', n.ramp(bent, [(0.02, 0.0), (0.1, 1.0)]), n.ramp(noise, [(0.36, 0.25), (0.52, 1.0)]))
    body = n.mix(n.math('MULTIPLY', rub, wear), body, (*linear(edge), 1))
    return n.end(n.add('BsdfPrincipled', {'Base Color': body, 'Metallic': metallic, 'Roughness': rough}))


def material(key):
    """
    A number: worn metal of that color. 'p:hex' chipped paint, 'g:hex' a flat light, 'f:hex' a light that is white hot in its middle (`f:hex,hex` names the
    middle's color), 'v:hex' something to look through, 'm:dark,mid,light' liquid metal; and the names below.
    """
    if key in materials:
        return materials[key]
    kind, _, rest = key.partition(':') if isinstance(key, str) else ('', '', '')
    colors = [int(c, 16) for c in rest.split(',')] if rest else []
    if key == CHROME:
        m = worn(key, 0xb9c2d0, 0xffffff, 0.85, 0.2, 0.85)
    elif key == GOLD:
        m = worn(key, 0xf2ac34, 0xfff0b4, 0.5, 0.3, 0.7)
    elif key == COPPER:
        m = worn(key, 0xc8602c, 0xffc090, 0.6, 0.32, 0.6)
    elif key == RUBBER:
        m = worn(key, 0x3a3d48, 0x7a8294, 0.0, 0.5, 0.75, 0.7)
    elif kind == 'p':
        m = worn(key, colors[0], 0xe6dccb, 0.12, 0.38, 0.62)
    elif kind in ('g', 'f'):
        n = Nodes(key)
        c = colors[0]
        if kind == 'f':
            face = n.add('LayerWeight', {'Blend': 0.5}).outputs['Facing']
            hot = colors[1] if len(colors) > 1 else 0xffffff
            color = n.ramp(face, [(0.1, hot), (0.38, shade(c, 1.35)), (0.75, c), (1.0, shade(c, 0.6))])
        else:
            color = (*linear(c), 1)
        seen = n.add('LightPath').outputs['Is Camera Ray']
        m = n.end(n.add('Emission', {'Color': color, 'Strength': n.math('SUBTRACT', 5.0, n.math('MULTIPLY', seen, 4.0))}))
    elif kind == 'v':
        n = Nodes(key)
        face = n.add('LayerWeight', {'Blend': 0.4}).outputs['Facing']
        tint = n.add('Emission', {'Color': n.ramp(face, [(0.0, shade(colors[0], 0.42)), (0.6, shade(colors[0], 0.8)), (1.0, colors[0])]), 'Strength': 1.0})
        shine = n.add('BsdfGlossy', {'Color': (0.5, 0.5, 0.5, 1), 'Roughness': 0.15})
        solid_ = n.add('AddShader', {0: tint.outputs[0], 1: shine.outputs[0]})
        m = n.end(n.add('MixShader', {0: n.ramp(face, [(0.0, 0.38), (0.55, 0.7), (1.0, 1.0)]), 1: n.add('BsdfTransparent').outputs[0], 2: solid_.outputs[0]}))
    elif kind == 'm':
        n = Nodes(key)
        up = n.add('SeparateXYZ', {0: n.add('TexCoord').outputs['Reflection']})
        dark, mid, light = colors
        h = n.math('ADD', n.math('MULTIPLY', up.outputs[1], 0.5), 0.5)
        sky = n.ramp(h, [(0.0, dark), (0.4, shade(mid, 0.55)), (0.5, dark), (0.6, shade(mid, 0.8)), (0.76, mid), (0.88, light), (0.94, 0xffffff), (1.0, light)])
        m = n.end(n.add('AddShader', {0: n.add('Emission', {'Color': sky, 'Strength': 0.9}).outputs[0], 1: n.add('BsdfGlossy', {'Color': (0.14, 0.14, 0.14, 1), 'Roughness': 0.12}).outputs[0]}))
    else:
        m = worn(str(key), key, 0xc9d2de, 0.55, 0.4)
    materials[key] = m
    return m


# Shapes beside those of loot_cases.py

def put(bm, color, wear=0.016, smooth=38):
    """Makes an object of a mesh built in the current frame."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('part')
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material(color))
    ob = bpy.data.objects.new('part', me)
    bpy.context.scene.collection.objects.link(ob)
    if wear and not str(color).startswith(('g:', 'f:', 'v:')):
        b = ob.modifiers.new('b', 'BEVEL')
        b.width, b.segments, b.limit_method, b.angle_limit = wear, 2, 'ANGLE', math.radians(smooth)
        b.harden_normals = False
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(smooth))
    return ob


def solid(rings, color, wear=0.016, **_):
    bm = bmesh.new()
    vs = [[bm.verts.new(kit.frame[-1] @ Vector(p)) for p in ring] for ring in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(vs[0])
    bm.faces.new(vs[-1][::-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    put(bm, color, wear)


kit.solid = solid


def loop(path, section, color, up=(0, 0, 1), **kw):
    """A closed path with a section of (outward, along `up`) all the way round: straps, belts, links, hoops."""
    P = [Vector(p) for p in path]
    up = Vector(up).normalized()
    bm = bmesh.new()
    vs = []
    for i, p in enumerate(P):
        d = (P[(i + 1) % len(P)] - P[i - 1]).normalized()
        s = d.cross(up).normalized()
        vs.append([bm.verts.new(kit.frame[-1] @ (p + s * u + up * v)) for u, v in section])
    n = len(section)
    for i, a in enumerate(vs):
        b = vs[(i + 1) % len(vs)]
        for k in range(n):
            bm.faces.new([a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]])
    put(bm, color, **kw)


def ring(r, thick, color, sides=28, section=8, **kw):
    """A torus round z."""
    loop([(r * math.cos(2 * math.pi * k / sides), r * math.sin(2 * math.pi * k / sides), 0) for k in range(sides)], ngon(section, thick, 180 / section), color, **kw)


def oval(w, h, r, steps=5):
    """A rectangle with round corners, as a path."""
    out = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        out += [(cx + r * math.cos(math.radians(a0 + 90 * k / steps)), cy + r * math.sin(math.radians(a0 + 90 * k / steps)), 0) for k in range(steps + 1)]
    return out


def horn(path, radii, color, sides=10, **kw):
    """A round bar whose thickness changes along its path."""
    pts = [Vector(p) for p in path]
    rings, up = [], None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        up = up or (Vector((0, 1, 0)) if abs(d.y) < 0.8 else Vector((1, 0, 0)))
        s = d.cross(up).normalized()
        up = s.cross(d).normalized()
        r = max(radii[i] if isinstance(radii, (list, tuple)) else radii(i / (len(pts) - 1)), 0.002)
        rings.append([p + (s * math.cos(2 * math.pi * k / sides) + up * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)])
    solid(rings, color, **kw)


def ball(x, y, z, r, color, ry=None, rz=None, sides=20, **kw):
    with at(move(x, y, z), flip(1, (ry or r) / r, (rz or r) / r)):
        lathe('y', [(-r * math.cos(math.pi * k / 12), r * math.sin(math.pi * k / 12)) for k in range(13)], color, sides, **kw)


def box(w, h, d, color, c=0.06, **kw):
    """A block with its corners cut, round the frame's origin."""
    lay(cut(w, h, c), 'z', [(-d / 2, 0.92), (-d / 2 + c * 0.6, 1), (d / 2 - c * 0.6, 1), (d / 2, 0.92)], color, **kw)


def spark(a, b, color, r=0.035, jag=0.13, seed=1, steps=7, branch=2):
    """A live arc from a to b."""
    rng = random.Random(seed)
    A, B = Vector(a), Vector(b)
    pts = [A]
    for i in range(1, steps):
        pts.append(A.lerp(B, i / steps) + Vector([rng.uniform(-jag, jag) for _ in range(3)]))
    pts.append(B)
    horn(pts, lambda t: r * (1 - 0.5 * t), color, 5)
    for _ in range(branch):
        p = pts[rng.randrange(1, steps)]
        d = (B - A).length * 0.22
        q = p + Vector([rng.uniform(-d, d) for _ in range(3)])
        horn([p, (p + q) / 2 + Vector([rng.uniform(-jag, jag) * 0.6 for _ in range(3)]), q], [r * 0.7, r * 0.5, 0.004], color, 5)


def flame(length, r, color, seed=1, tongues=5, sway=0.12):
    """Fire along +y from the frame's origin: one body and tongues round it."""
    rng = random.Random(seed)
    def lick(x, z, ln, w):
        a, b = rng.uniform(-sway, sway), rng.uniform(-sway, sway)
        n = 9
        horn([(x * (1 - 0.3 * k / n) + a * math.sin(3.4 * k / n) * k / n, ln * k / n, z * (1 - 0.3 * k / n) + b * math.sin(3 * k / n)) for k in range(n + 1)],
             lambda t: w * (0.72 + 1.5 * t - 2.2 * t * t if t < 0.75 else (1 - t) * 2.44), color, 10)
    lick(0, 0, length, r)
    for k in range(tongues):
        th = 2 * math.pi * k / tongues + rng.uniform(-0.3, 0.3)
        lick(r * 0.62 * math.cos(th), r * 0.62 * math.sin(th), length * rng.uniform(0.45, 0.78), r * rng.uniform(0.42, 0.6))


def gear(teeth, r0, r1, half, color, hole=0.0, bow=0.85):
    step = 360 / teeth
    slab([(rad * math.cos(math.radians(step * k + d * step)), rad * math.sin(math.radians(step * k + d * step))) for k in range(teeth) for d, rad in ((-0.36, r0), (-0.2, r1), (0.2, r1), (0.36, r0))], half, color, bow=bow)
    if hole:
        for s in (-1, 1):
            lathe('z', [(s * half, hole), (s * (half + 0.012), hole)], DARK, 16)


def star(points, r0, r1, half, color):
    slab([((r1 if k % 2 == 0 else r0) * math.cos(math.pi * k / points), (r1 if k % 2 == 0 else r0) * math.sin(math.pi * k / points)) for k in range(points * 2)], half, color, bow=0.6)


def words(text, size, color, x=0, y=0, z=0, deep=0.02):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.extrude, cu.offset, cu.align_x, cu.align_y = text, size, deep, size * 0.03, 'CENTER', 'CENTER'
    ob = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.matrix_world = kit.frame[-1] @ move(x, y, z)
    cu.materials.append(material(color))


def lamp(x, y, z, color, power=20, size=0.1):
    li = bpy.data.lights.new('l', 'POINT')
    li.energy, li.color, li.shadow_soft_size = power, linear(color), size
    ob = bpy.data.objects.new('l', li)
    ob.location = kit.frame[-1] @ Vector((x, y, z))
    bpy.context.scene.collection.objects.link(ob)


def tire(r, w, rim, band=None, tread=True):
    """A wheel round z: the tire with its grooves, and a rim of five spokes in it."""
    lathe('z', [(-w, r * 0.66), (-w * 1.05, r * 0.8), (-w * 0.92, r * 0.95), (-w * 0.72, r), (w * 0.72, r), (w * 0.92, r * 0.95), (w * 1.05, r * 0.8), (w, r * 0.66), (w * 0.7, r * 0.6)], RUBBER, 40)
    if tread:
        for f in around(22, 'Z'):
            with f:
                for s in (-1, 1):
                    with at(move(r * 0.992, 0, s * w * 0.42), turn(s * 28, 'X')):
                        box(0.05, r * 0.075, w * 0.6, DARK, 0.008)
    if band:
        for s in (-1, 1):
            loop([(r * 0.86 * math.cos(2 * math.pi * k / 40), r * 0.86 * math.sin(2 * math.pi * k / 40), s * w * 1.0) for k in range(40)], [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.03), (-0.03, 0.03)], band)
    lathe('z', [(w * 0.5, r * 0.62), (w * 1.02, r * 0.66), (w * 1.08, r * 0.62), (w * 0.95, r * 0.57), (w * 0.55, r * 0.54)], rim, 32)
    lathe('z', [(w * 0.3, r * 0.6), (w * 0.52, r * 0.6)], DARK, 24)
    for f in around(5, 'Z', 18):
        with f:
            lay([(-0.1, 0.0), (0.1, 0.0), (0.06, 0.1), (-0.06, 0.1)], 'y', [(0, r, r, 0, w * 0.6), (r * 0.6, r * 1.2, r, 0, w * 0.75)], rim)
    lathe('z', [(w * 0.5, r * 0.17), (w * 1.05, r * 0.15), (w * 1.12, r * 0.1)], rim, 12)


# The powerups

@sprite(az=38, el=26, glow=0xff7a1e)
def supercharger():
    red = 'p:c3161c'
    lay(cut(1.02, 0.7, 0.2), 'z', [(-0.78, 0.86), (-0.7, 1), (0.5, 1), (0.56, 0.94)], STEEL)
    for k in range(7):
        z = -0.62 + k * 0.17
        lay(cut(1.16, 0.82, 0.23), 'z', [(z - 0.035, 0.97), (z - 0.02, 1), (z + 0.02, 1), (z + 0.035, 0.97)], IRON)
    lay(cut(1.2, 0.86, 0.22), 'z', [(0.55, 1), (0.67, 1), (0.7, 0.93)], CHROME)
    bolts([(sx * 0.48, sy * 0.22, 0.69) for sx in (-1, 1) for sy in (-1, 1)] + [(0, 0.34, 0.69)], 'z', 0.05, 0.05, GOLD)
    with at(move(0, -0.5, -0.1)):
        box(1.3, 0.2, 1.5, IRON, 0.07)
    lathe('z', [(0.68, 0.3), (0.84, 0.24), (0.96, 0.24)], IRON, 20)
    for y, r in ((0, 0.36), (-0.82, 0.27)):
        with at(move(0.0 if y else 0, y, 0)):
            lathe('z', [(0.9, r * 1.05), (0.94, r * 1.05), (0.95, r * 0.9), (1.21, r * 0.9), (1.22, r * 1.05), (1.26, r * 1.05), (1.28, r * 0.8)], CHROME, 28)
            lathe('z', [(1.25, r * 0.55), (1.31, r * 0.5), (1.34, r * 0.25)], IRON, 6)
    belt = [(0.36 * math.cos(math.radians(a)), 0.36 * math.sin(math.radians(a)), 1.08) for a in range(-6, 187, 12)] + [(0.27 * math.cos(math.radians(a)), -0.82 + 0.27 * math.sin(math.radians(a)), 1.08) for a in range(186, 355, 12)]
    loop(belt, [(-0.035, -0.11), (0.035, -0.11), (0.035, 0.11), (-0.035, 0.11)], RUBBER)
    lay([(-0.72, 0.36), (0.5, 0.36), (0.62, 0.44), (0.68, 1.06), (0.56, 1.14), (0.1, 1.1), (-0.5, 0.86), (-0.74, 0.62)], 'x', [(-0.56, 0.94), (-0.48, 1), (0.48, 1), (0.56, 0.94)], red, wear=0.03)
    with at(move(0, 0.755, 0.655), turn(-5.5, 'X')):
        lay(cut(1.0, 0.56, 0.12), 'z', [(-0.03, 1), (0.05, 1)], CHROME)
        for x in (-0.31, 0, 0.31):
            with at(move(x, 0, 0)):
                lathe('z', [(0.02, 0.15), (0.085, 0.15), (0.09, 0.13)], IRON, 18)
                lathe('z', [(0.05, 0.125), (0.095, 0.125)], 'g:ff8a1e', 18)
                lay(cut(0.25, 0.045, 0.01), 'z', [(0.09, 1), (0.12, 1)], DARK)
        lamp(0, 0.1, 0.45, 0xff7a1e, 14)


@sprite(az=24, el=20, roll=-30, glow=0x35c8ff)
def nitroTank():
    with at(flip(1.34, 0.94, 1.34)):
        bottle()


def bottle():
    blue = 'p:1c58d8'
    lathe('y', [(-0.98, 0.3), (-0.92, 0.42), (-0.8, 0.47), (0.42, 0.47), (0.6, 0.42), (0.74, 0.28), (0.8, 0.17), (0.95, 0.16)], blue, 32)
    lathe('y', [(-1.04, 0.36), (-0.98, 0.4), (-0.93, 0.36)], CHROME, 28)
    for y in (-0.55, 0.22):
        with at(move(0, y, 0)):
            lathe('y', [(-0.1, 0.5), (-0.085, 0.53), (0.085, 0.53), (0.1, 0.5)], CHROME, 32)
            with at(turn(14), move(0, 0, 0.56)):
                box(0.24, 0.26, 0.12, IRON, 0.05)
                bolts([(-0.06, 0, 0.05), (0.06, 0, 0.05)], 'z', 0.04, 0.04, GOLD)
    with at(turn(22), move(0, -0.16, 0.475)):
        star(4, 0.1, 0.23, 0.02, 'g:eaf6ff')
    lathe('y', [(0.9, 0.2), (0.94, 0.23), (1.06, 0.23), (1.1, 0.2)], GOLD, 6)
    lathe('y', [(1.08, 0.12), (1.3, 0.12), (1.33, 0.09)], CHROME, 14)
    with at(move(0, 1.2, 0), turn(20)):
        lathe('x', [(0, 0.09), (0.36, 0.08), (0.4, 0.13), (0.47, 0.13)], CHROME, 14)
        for f in both('z'):
            with f:
                lathe('x', [(-0.3, 0.02), (-0.27, 0.05), (0.0, 0.05)], IRON, 8)
    with at(move(0, 1.36, 0)):
        lathe('y', [(-0.05, 0.2), (0.0, 0.25), (0.07, 0.25), (0.1, 0.2)], 'p:d32222', 8)
    with at(turn(20), move(0.45, 1.2, 0), turn(-52, 'Z')):
        flame(0.95, 0.19, 'f:1fa8ff', 3)
        lamp(0, 0.3, 0.3, 0x35c8ff, 18)
    lamp(0.6, 0.7, 0.5, 0x35c8ff, 10)


@sprite(az=-34, el=16, glow=0xffc21e)
def slicks():
    with at(move(-0.42, 0.0, -0.62), turn(8, 'Z')):
        tire(1.0, 0.42, GOLD, 'g:ffc61e', tread=False)
    with at(move(0.55, -0.12, 0.42)):
        tire(0.88, 0.46, GOLD, 'g:ffc61e', tread=False)


@sprite(az=20, el=14, roll=-42, glow=0xff2e5a)
def adrenaline():
    lathe('y', [(-0.62, 0.3), (0.5, 0.3)], 'f:ff1e50,ffc0cc', 24)
    for f in around(4, start=20):
        with f:
            lay(cut(0.09, 0.13, 0.02), 'y', [(-0.7, 1, 1, 0.33, 0), (0.6, 1, 1, 0.33, 0)], CHROME)
    for y in (-0.36, -0.08, 0.2):
        with at(move(0, y, 0), turn(90, 'X')):
            ring(0.335, 0.03, IRON, section=6)
    lathe('y', [(-0.94, 0.12), (-0.84, 0.3), (-0.62, 0.41), (-0.54, 0.41)], IRON, 24)
    lathe('y', [(-1.12, 0.07), (-1.06, 0.12), (-0.9, 0.12)], GOLD, 12)
    lathe('y', [(-1.72, 0.008), (-1.62, 0.036), (-1.1, 0.036)], CHROME, 8)
    ball(0, -1.8, 0, 0.062, 'f:ff1e50,ffc0cc', ry=0.09)
    lathe('y', [(0.48, 0.41), (0.56, 0.44), (0.68, 0.44), (0.74, 0.38)], 'p:c3161c', 24)
    with at(move(0, 0.62, 0)):
        lay(cut(1.3, 0.34, 0.1), 'y', [(-0.06, 0.95), (-0.03, 1), (0.05, 1), (0.08, 0.95)], IRON)
        for s in (-1, 1):
            with at(move(s * 0.6, 0.0, 0)):
                lathe('y', [(-0.08, 0.17), (-0.05, 0.2), (0.07, 0.2), (0.1, 0.17)], IRON, 16)
    lathe('y', [(0.7, 0.13), (1.2, 0.13)], CHROME, 14)
    lathe('y', [(1.16, 0.28), (1.21, 0.33), (1.32, 0.33), (1.37, 0.28)], 'p:c3161c', 20)
    lathe('y', [(1.35, 0.17), (1.41, 0.15)], CHROME, 16)
    lamp(0.5, -0.1, 0.5, 0xff2e5a, 16)


@sprite(az=30, el=18, roll=8, glow=0x5a7dff)
def afterburner():
    lathe('x', [(-1.0, 0.36), (-0.95, 0.44), (-0.62, 0.5), (-0.2, 0.55), (-0.1, 0.55)], IRON, 28)
    for x in (-0.86, -0.62, -0.38):
        lathe('x', [(x - 0.045, 0.52), (x - 0.03, 0.57), (x + 0.03, 0.57), (x + 0.045, 0.52)], COPPER, 28)
    for f in around(6, 'X', 15):
        with f:
            tube(bend([(-0.8, 0.5, 0), (-0.8, 0.68, 0), (-0.22, 0.7, 0), (-0.14, 0.54, 0)], 0.08, 2), 0.04, CHROME, 8)
    lathe('x', [(-0.18, 0.56), (-0.14, 0.63), (-0.02, 0.63), (0.02, 0.58)], STEEL, 28)
    for f in around(12, 'X'):
        with f:
            lay([(-0.155, 0.0), (0.155, 0.0), (0.13, 0.05), (-0.13, 0.05)], 'x', [(0.0, 1, 1, 0, 0.55), (0.3, 1.02, 1, 0, 0.56), (0.62, 0.78, 1, 0, 0.42), (0.66, 0.74, 0.6, 0, 0.41)], IRON)
    lathe('x', [(0.3, 0.52), (0.56, 0.4), (0.6, 0.38)], 'g:ff6a1e', 24)
    with at(move(0.45, 0, 0), turn(-90, 'Z')):
        flame(1.45, 0.34, 'f:3c5cff', 7, 6, 0.07)
    lamp(1.0, 0.3, 0.7, 0x4c70ff, 20)
    lamp(0.2, 0.9, 0.7, 0x4c70ff, 6)


@sprite(az=-30, el=14, glow=0xff8a2a)
def armorPlate():
    shape = [(-0.62, 0.95), (-0.32, 1.02), (-0.2, 0.86), (0.2, 0.86), (0.32, 1.02), (0.62, 0.95), (0.86, 0.6), (0.78, 0.1), (0.6, -0.55), (0.28, -0.98), (0, -1.08), (-0.28, -0.98), (-0.6, -0.55), (-0.78, 0.1), (-0.86, 0.6)]
    with at(move(0.12, 0.05, -0.3)):
        slab([(x * 1.05, y * 1.05) for x, y in shape], 0.1, IRON)
    with at(move(0.06, 0.02, -0.12)):
        slab([(x * 0.99, y * 0.99) for x, y in shape], 0.05, 'g:ff7a1e')
    slab(shape, 0.12, STEEL, bow=0.7, wear=0.03)
    inner = [(-0.55, 0.62), (-0.18, 0.66), (0.18, 0.66), (0.55, 0.62), (0.6, 0.12), (0.44, -0.46), (0, -0.84), (-0.44, -0.46), (-0.6, 0.12)]
    with at(move(0, 0, 0.13)):
        slab(inner, 0.07, 'p:d98a12', bow=0.6, wear=0.025)
        for k in range(3):
            y = 0.36 - k * 0.4
            w = (0.56, 0.5, 0.26)[k]
            slab([(-w, y - 0.02), (0, y - 0.22), (w, y - 0.02), (w, y + 0.14), (0, y - 0.06), (-w, y + 0.14)], 0.085, DARK, bow=0.8)
    bolts([(-0.7, 0.62, 0.11), (0.7, 0.62, 0.11), (-0.62, -0.1, 0.11), (0.62, -0.1, 0.11), (-0.4, -0.72, 0.11), (0.4, -0.72, 0.11)], 'z', 0.085, 0.08, CHROME)
    for x, y in ((0.26, 0.42), (-0.3, 0.08), (0.12, -0.36)):
        with at(move(x, y, 0.2)):
            star(7, 0.055, 0.12, 0.02, CHROME)
            lathe('z', [(0.0, 0.06), (0.03, 0.06)], 'g:ff7a1e', 10)
    lamp(-0.9, 0.0, 0.3, 0xff8a2a, 5)


@sprite(az=30, el=24, glow=0x2fd8ff)
def shield():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1.0)
    rng = random.Random(4)
    for v in bm.verts:
        if v.co.y < -0.42:
            continue
        mids = [f.calc_center_median().normalized() for f in v.link_faces]
        n = v.co.normalized()
        s = n.cross(Vector((0.3, 1, 0.2))).normalized()
        t = n.cross(s)
        mids.sort(key=lambda p: math.atan2(p.dot(t), p.dot(s)))
        c = sum(mids, Vector()) / len(mids)
        hot = rng.random() < 0.13
        if rng.random() < 0.04:
            continue
        solid([[c + (m - c) * k + n * h for m in mids] for h, k in ((0, 0.84), (0.035, 0.84))], 'g:9ff2ff' if hot else 'v:22b8ff')
    bm.free()
    with at(move(0, -0.62, 0)):
        lay(ngon(6, 1, 0), 'y', [(-0.3, 0.86), (-0.22, 0.94), (-0.06, 0.94), (0.04, 0.72)], IRON, wear=0.03)
        for f in around(6, start=30):
            with f:
                with at(move(0.76, 0.0, 0)):
                    box(0.3, 0.3, 0.34, STEEL, 0.08)
                lay(cut(0.12, 0.12, 0.03), 'x', [(0.88, 1, 1, 0, -0.02), (0.925, 1, 1, 0, -0.02)], 'g:4fe4ff')
        lathe('y', [(0.0, 0.4), (0.1, 0.4), (0.2, 0.3), (0.34, 0.26)], CHROME, 18)
    ball(0, -0.02, 0, 0.32, 'f:22b8ff')
    lamp(0, 0.35, 0.5, 0x2fd8ff, 20)


@sprite(az=-28, el=30, glow=0x5dff7a)
def drone():
    with at(move(0, 0.05, 0), flip(1.32, 1.4, 1.32)):
        lathe('y', [(-0.26, 0.2), (-0.2, 0.36), (-0.02, 0.48), (0.08, 0.48), (0.24, 0.34), (0.3, 0.18)], 'p:e6e2d6', 22)
        lathe('y', [(-0.05, 0.5), (-0.03, 0.52), (0.05, 0.52), (0.07, 0.5)], IRON, 22)
        lathe('y', [(0.28, 0.13), (0.38, 0.11)], 'g:ff4a2a', 12)
        with at(move(0, 0.02, 0.42)):
            lathe('z', [(-0.1, 0.26), (0.06, 0.26), (0.1, 0.22)], IRON, 20)
            lathe('z', [(0.05, 0.19), (0.11, 0.19), (0.15, 0.1)], 'f:18e050,d0ffd8', 18)
    for f in around(4, start=45):
        with f:
            lay(cut(0.18, 0.2, 0.05), 'x', [(0.4, 1.2, 1, 0, 0.05), (0.92, 0.8, 0.8, 0, 0.16)], IRON)
            with at(move(0.98, 0.2, 0)):
                with at(turn(90, 'X')):
                    ring(0.42, 0.1, 'p:f0a90e', 28, 8)
                lathe('y', [(-0.16, 0.1), (0.02, 0.14), (0.1, 0.08)], CHROME, 12)
                for g in around(3, start=17):
                    with g:
                        lay([(-0.1, 0.0), (0.1, 0.04), (0.1, 0.06), (-0.1, 0.02)], 'x', [(0.05, 1), (0.36, 0.8)], 0xb4bcc8)
    tube(bend([(0, -0.3, 0.1), (0, -0.6, 0.2), (0.25, -0.66, 0.65), (0.25, -0.86, 0.78)], 0.12, 3), 0.075, CHROME, 8)
    with at(move(0.25, -0.9, 0.79)):
        lathe('y', [(-0.12, 0.04), (0.0, 0.13), (0.1, 0.13)], COPPER, 10)
    with at(move(0.25, -1.1, 0.8), turn(-28)):
        star(8, 0.13, 0.42, 0.03, 'g:ffe27a')
        star(6, 0.1, 0.22, 0.06, 'g:ffffff')
    lamp(0.25, -0.95, 1.1, 0xbfe8ff, 14)


@sprite(az=-30, el=16, glow=0xffb01e)
def tireCrew():
    with at(move(-0.18, 0.12, -0.4)):
        tire(0.98, 0.36, CHROME)
    # The impact gun, its socket on the wheel's nut.
    with at(move(0.42, -0.18, 0.75), turn(14, 'Z'), turn(-52)):
        lathe('x', [(-0.95, 0.13), (-0.9, 0.17), (-0.62, 0.17), (-0.6, 0.12), (-0.44, 0.12)], CHROME, 6)
        lathe('x', [(-0.48, 0.17), (-0.36, 0.28), (-0.12, 0.31)], IRON, 18)
        lathe('x', [(-0.13, 0.34), (-0.08, 0.38), (0.42, 0.38), (0.55, 0.3), (0.6, 0.18)], 'p:e2a00e', 22)
        for x in (0.06, 0.2, 0.34):
            lathe('x', [(x - 0.03, 0.4), (x + 0.03, 0.4)], DARK, 22)
        lay(cut(0.34, 0.26, 0.08), 'y', [(-1.1, 0.95, 1, 0.26, 0), (-0.92, 1, 1, 0.24, 0), (-0.2, 1, 1, 0.14, 0)], IRON)
        with at(move(-0.03, -0.42, 0), turn(-14, 'Z')):
            box(0.09, 0.26, 0.14, 'p:c3161c', 0.03)
        lathe('y', [(-1.24, 0.07), (-1.08, 0.09)], GOLD, 10)
        lathe('x', [(0.58, 0.1), (0.64, 0.1)], 'g:ffc21e', 12)
    lamp(0.2, 0.1, 0.7, 0xffb01e, 6)


@sprite(az=26, el=14, glow=0x4c8dff)
def scavenger():
    yellow = 'p:f0a90e'
    with at(move(0, 1.06, 0)):
        ring(0.19, 0.075, STEEL, 16)
    lathe('y', [(0.44, 0.34), (0.5, 0.44), (0.8, 0.44), (0.92, 0.24)], IRON, 20, wear=0.03)
    lathe('y', [(0.58, 0.46), (0.7, 0.46)], yellow, 20)
    for f in around(4, start=45):
        with f:
            slab([(0.3, 0.6), (0.6, 0.62), (1.0, 0.3), (1.1, -0.14), (0.94, -0.6), (0.7, -0.62), (0.84, -0.14), (0.74, 0.16), (0.36, 0.4)], 0.12, yellow, bow=0.7, wear=0.02)
            slab([(0.92, -0.54), (0.7, -0.56), (0.56, -0.84), (0.3, -1.06), (0.36, -1.12), (0.72, -0.94)], 0.1, STEEL, bow=0.5, wear=0.02)
            with at(move(0.86, 0.2, 0)):
                lathe('z', [(-0.18, 0.11), (-0.16, 0.14), (0.16, 0.14), (0.18, 0.11)], IRON, 12)
    # What is left of a police car.
    with at(move(0, -0.3, 0), turn(14), turn(10, 'Z')):
        lay([(-0.5, -0.32), (0.55, -0.36), (0.62, 0.02), (0.36, 0.12), (0.24, 0.34), (-0.26, 0.3), (-0.4, 0.06), (-0.6, 0.0)], 'z', [(-0.4, 0.9), (-0.1, 1, 1, 0.03, 0.02), (0.16, 0.94, 1, -0.03, 0.03), (0.5, 0.96)], 'p:e6e2d6', wear=0.03)
        with at(move(0.0, 0.17, 0.44)):
            box(0.46, 0.17, 0.12, 0x10131c, 0.05)
        with at(move(0.03, -0.27, 0.46)):
            box(0.86, 0.13, 0.12, DARK, 0.04)
        for s in (-1, 1):
            with at(move(s * 0.36, -0.08, 0.48)):
                lathe('z', [(0, 0.09), (0.05, 0.09), (0.07, 0.06)], 'g:e8f0ff', 12)
        for s, c in ((-1, 'f:ff1a30,ff9aa0'), (1, 'f:1c5cff,a8c8ff')):
            with at(move(s * 0.17 - 0.02, 0.43, 0.12)):
                box(0.32, 0.2, 0.28, c, 0.06)
    lamp(0.35, 0.25, 0.7, 0x2f7dff, 10)
    lamp(-0.35, 0.25, 0.7, 0xff2a3c, 9)


@sprite(az=-14, el=8, glow=0xff8a1e)
def phoenix():
    for f in both('x'):
        with f:
            for k in range(6):
                a = 78 - k * 23
                ln = (1.26, 1.4, 1.36, 1.16, 0.92, 0.66)[k]
                with at(move(0.2, 0.18 - k * 0.055, -0.05 * k), turn(a - 90, 'Z')):
                    blade = [(-0.07, 0), (0.07, 0), (0.15, ln * 0.55), (0.1, ln * 0.85), (-0.02, ln), (-0.12, ln * 0.7), (-0.13, ln * 0.4)]
                    slab(blade, 0.045, IRON if k % 2 else 'p:c8341a', bow=0.4, wear=0.012)
                    slab([(0.03, ln * 0.3), (0.105, ln * 0.55), (0.07, ln * 0.83), (-0.02, ln * 0.95), (0.03, ln * 0.6)], 0.06, 'g:ffa01e', bow=0.6)
            with at(move(0.22, 0.12, 0.05)):
                lathe('z', [(-0.1, 0.2), (-0.06, 0.24), (0.08, 0.24), (0.13, 0.18)], GOLD, 16)
                bolts([(0, 0, 0.12)], 'z', 0.08, 0.06)
            with at(move(0.12, -0.52, -0.05), turn(-166, 'Z')):
                slab([(-0.06, 0), (0.06, 0), (0.12, 0.42), (0.02, 0.8), (-0.08, 0.4)], 0.04, 'p:c8341a', bow=0.4)
                slab([(0.0, 0.1), (0.07, 0.42), (0.02, 0.74), (-0.02, 0.42)], 0.05, 'g:ffa01e', bow=0.6)
    with at(move(0, -0.55, 0.02), turn(180, 'Z')):
        flame(0.72, 0.13, 'f:ff8a1e', 5, 4)
    lay(cut(0.44, 0.34, 0.1), 'y', [(-0.62, 0.35), (-0.3, 0.8), (0.1, 1.05), (0.34, 0.66), (0.5, 0.42)], IRON, wear=0.03)
    ball(0, -0.02, 0.16, 0.17, 'f:ff8a1e')
    with at(move(0, -0.02, 0.17)):
        ring(0.19, 0.04, GOLD, 18)
    horn([(0, 0.42, 0), (0.01, 0.62, 0.03), (0.04, 0.8, 0.1), (0.1, 0.92, 0.18)], [0.12, 0.11, 0.11, 0.14], STEEL)
    ball(0.12, 0.95, 0.2, 0.155, GOLD, ry=0.14)
    horn([(0.2, 0.95, 0.24), (0.36, 0.93, 0.33), (0.45, 0.82, 0.38)], [0.095, 0.06, 0.004], CHROME)
    ball(0.19, 0.99, 0.32, 0.04, 'g:ffffff')
    for k in range(3):
        horn([(0.06 - k * 0.05, 1.04, 0.16), (-0.02 - k * 0.1, 1.2, 0.1), (-0.12 - k * 0.14, 1.32 - k * 0.09, 0.04)], [0.05, 0.045, 0.004], 'g:ff8a1e', 6)
    lamp(0, 0.05, 0.7, 0xff8a1e, 10)


@sprite(az=-20, el=12, glow=0xff2a2a)
def ram():
    lay(cut(0.92, 1.0, 0.26), 'z', [(-0.62, 0.7), (-0.5, 0.92), (-0.1, 1.0), (0.2, 0.86, 0.82, 0, -0.06), (0.66, 0.56, 0.58, 0, -0.26), (0.92, 0.5, 0.5, 0, -0.34), (1.0, 0.4, 0.4, 0, -0.36)], IRON, wear=0.035)
    slab_ = [(-0.16, 0.0), (0.16, 0.0), (0.2, 0.05), (0.16, 0.1), (-0.16, 0.1), (-0.2, 0.05)]
    lay(slab_, 'z', [(-0.3, 1.3, 1, 0, 0.44), (0.1, 1.3, 1, 0, 0.42), (0.3, 1.1, 1, 0, 0.29), (0.68, 0.9, 1, 0, 0.0), (0.92, 0.8, 1, 0, -0.12)], STEEL)
    bolts([(0, 0.55, -0.12), (0, 0.44, 0.22)], 'y', 0.07, 0.06, GOLD)
    for f in both('x'):
        with f:
            with at(move(0.3, 0.06, 0.5), turn(24), turn(20, 'Z')):
                lay(cut(0.34, 0.2, 0.06), 'z', [(-0.2, 1), (0.08, 1), (0.1, 0.9)], DARK)
                lay(cut(0.25, 0.11, 0.04), 'z', [(0.08, 1), (0.13, 1)], 'f:ff2222,ffd0a0')
            with at(move(0.12, -0.32, 0.97)):
                lay(cut(0.11, 0.09, 0.03), 'z', [(0, 1), (0.045, 1)], 'g:ff5a1e')
            path, rad = [], []
            for k in range(46):
                t = k / 45
                a = math.radians(62 + 480 * t)
                r = 0.56 * (1 - 0.62 * t)
                path.append((0.46 + 0.62 * t ** 1.15, 0.16 + r * math.sin(a), -0.2 + -r * math.cos(a)))
                rad.append((0.255 * (1 - 0.86 * t)) * (1.0 + (0.1 if k % 4 < 2 else -0.05)))
            horn(path, rad, GOLD, 12, wear=0)
            with at(move(0.36, 0.42, -0.36), turn(20)):
                lathe('x', [(-0.05, 0.32), (0.05, 0.34), (0.12, 0.3)], STEEL, 16)
    with at(move(0, -0.62, 0.35), turn(18, 'X')):
        lay(cut(0.6, 0.26, 0.08), 'z', [(-0.5, 0.8), (0.3, 0.9), (0.42, 0.7)], STEEL)
    lamp(0.0, 0.0, 1.35, 0xff2a2a, 5)


@sprite(az=24, el=20, glow=0xa86bff)
def tesla():
    lay(ngon(8, 1, 22.5), 'y', [(-1.05, 0.66), (-0.98, 0.72), (-0.82, 0.72), (-0.76, 0.6)], IRON, wear=0.03)
    for f in around(4, start=45):
        with f:
            with at(move(0.66, -0.94, 0)):
                box(0.26, 0.26, 0.24, STEEL, 0.07)
                bolts([(0.02, 0.12, 0)], 'y', 0.06, 0.05, GOLD)
    lathe('y', [(-0.78, 0.44), (-0.6, 0.44)], 'g:a86bff', 24)
    lathe('y', [(-0.62, 0.42), (-0.58, 0.48), (-0.5, 0.48), (-0.46, 0.4)], IRON, 24)
    for k in range(11):
        with at(move(0, -0.41 + k * 0.077, 0), turn(90, 'X')):
            ring(0.275 - k * 0.006, 0.046, COPPER, 22, 6)
    lathe('y', [(-0.5, 0.25), (0.46, 0.18)], DARK, 20)
    lathe('y', [(0.42, 0.24), (0.48, 0.28), (0.54, 0.2), (0.7, 0.2)], CHROME, 20)
    with at(move(0, 0.78, 0), turn(90, 'X')):
        ring(0.42, 0.19, CHROME, 32, 14)
    lathe('y', [(0.7, 0.34), (0.86, 0.34)], IRON, 24)
    ball(0, 0.98, 0, 0.17, 'f:a050ff')
    c = 'f:9a50ff'
    spark((0.5, 0.86, 0.2), (1.12, 0.1, 0.35), c, 0.05, 0.12, 5, 7, 3)
    spark((-0.52, 0.8, 0.2), (-1.02, -0.3, 0.3), c, 0.05, 0.12, 9, 8, 3)
    spark((0.1, 1.1, 0), (0.7, 1.48, 0), c, 0.045, 0.1, 3, 5, 2)
    spark((-0.1, 1.08, 0.1), (-0.72, 1.36, 0.1), c, 0.045, 0.1, 12, 5, 2)
    lamp(0.7, 0.6, 0.6, 0xa86bff, 12)
    lamp(-0.8, 0.4, 0.6, 0xa86bff, 12)


@sprite(az=20, el=20, glow=0xff5a1e)
def shrapnel():
    ball(0, 0, 0, 0.52, 'f:ff5a14,fff0b0', sides=24)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    rng = random.Random(11)
    for f in bm.faces:
        n = f.calc_center_median().normalized()
        far = rng.random()
        out = 0.62 if far < 0.62 else rng.uniform(0.8, 1.18)
        c = n * out
        spin = Matrix.Rotation(rng.uniform(-0.9, 0.9) * (out - 0.6) * 2.2, 3, Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))).normalized())
        tri = [v.co.normalized() - n for v in f.verts]
        k = 0.56 if out < 0.7 else 0.5
        solid([[c + spin @ (t * k * s + n * h) for t in tri] for h, s in ((-0.1, 0.7), (0.0, 1), (0.05, 1), (0.1, 0.7))], IRON if rng.random() < 0.6 else STEEL, wear=0.014)
    bm.free()
    for k in range(9):
        d = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.2, 1))).normalized()
        horn([d * 0.6, d * 1.0, d * rng.uniform(1.3, 1.55)], [0.05, 0.035, 0.003], 'g:ffb43c', 5)
    lamp(0, 0, 1.3, 0xff5a1e, 10)


def spill(paint, runs):
    """A liquid that stands over the rim of a bucket of 0.77 at y = 0.5 and runs down it: runs are (degrees, length, half width)."""
    with at(move(0, 0.44, 0)):
        lathe('y', [(0, 0.7), (0.06, 0.8), (0.15, 0.78), (0.2, 0.6), (0.22, 0.1)], paint, 40, wear=0)
    for a, ln, w in runs:
        with at(turn(a)):
            horn([(0, 0.62, 0.62), (0, 0.55, 0.78), (0, 0.42, 0.83), (0, 0.4 - ln * 0.4, 0.8 - ln * 0.03), (0, 0.42 - ln * 0.75, 0.77 - ln * 0.07), (0, 0.42 - ln * 0.92, 0.76 - ln * 0.08), (0, 0.36 - ln, 0.75 - ln * 0.09)],
                 [w * 1.5, w * 1.6, w * 1.35, w * 0.8, w * 0.8, w * 1.1, w * 0.35], paint, 14, wear=0)


def valve(x, z, h, color='f:ff8a1e'):
    """A radio tube on its socket."""
    with at(move(x, 0, z)):
        lathe('y', [(0, 0.25), (0.1, 0.25), (0.14, 0.2)], GOLD, 18)
        lathe('y', [(0.12, 0.2), (0.24, 0.24), (h * 0.7, 0.24), (h * 0.88, 0.16), (h * 0.95, 0.07), (h, 0.02)], 'v:ffa040', 20)
        lay(cut(0.2, 0.12, 0.03), 'y', [(0.2, 1), (h * 0.62, 1)], color)
        for s in (-1, 1):
            tube([(s * 0.13, 0.14, 0), (s * 0.13, h * 0.7, 0)], 0.016, CHROME, 6)
        lathe('y', [(h * 0.62, 0.17), (h * 0.66, 0.17)], CHROME, 14)


@sprite(az=-32, el=24, glow=0xff9a2e)
def amplifier():
    with at(move(0, -0.52, 0)):
        lay(cut(1.9, 1.2, 0.16), 'y', [(-0.36, 0.94), (-0.3, 1), (0.2, 1), (0.28, 0.94)], IRON, wear=0.03)
        with at(move(0, -0.05, 0.6)):
            lay(cut(1.72, 0.42, 0.08), 'z', [(-0.03, 1), (0.05, 1), (0.07, 0.96)], 'p:b8232a')
            with at(move(-0.42, 0, 0.07)):
                lay(cut(0.66, 0.34, 0.06), 'z', [(0, 1), (0.03, 1)], CHROME)
                lay(cut(0.56, 0.25, 0.04), 'z', [(0.02, 1), (0.04, 1)], 'g:ffd890')
                with at(move(0, -0.1, 0.045), turn(-48, 'Z')):
                    lay(cut(0.03, 0.4, 0.008), 'z', [(0, 1, 0.55, 0, 0.1), (0.015, 1, 0.55, 0, 0.1)], 'g:c3161c')
            for x, r in ((0.2, 0.15), (0.6, 0.15)):
                with at(move(x, 0, 0.06)):
                    lathe('z', [(0, r), (0.12, r * 0.92), (0.15, r * 0.75)], CHROME, 14)
                    lay(cut(0.035, 0.13, 0.008), 'z', [(0.14, 1, 1, 0, 0.06), (0.165, 1, 1, 0, 0.06)], 'p:c3161c')
    with at(move(0, -0.25, 0)):
        valve(-0.6, 0.1, 1.2)
        valve(0.02, 0.1, 1.42)
        with at(move(0.64, 0.24, 0.02)):
            box(0.5, 0.62, 0.72, STEEL, 0.1)
            for y in (-0.18, 0, 0.18):
                with at(move(0, y, 0)):
                    box(0.56, 0.06, 0.78, DARK, 0.02)
    for f in both('x', 'z'):
        with f:
            with at(move(0.76, -0.94, 0.42)):
                lathe('y', [(-0.08, 0.13), (0.06, 0.16)], RUBBER, 12)
    lamp(-0.3, 0.5, 0.75, 0xff8a1e, 10)


@sprite(az=28, el=22, glow=0xb8ff3c)
def battery():
    for x, z, r, h in ((-0.42, 0.06, 0.52, 0.72), (0.58, -0.14, 0.4, 0.42)):
        with at(move(x, 0, z)):
            lathe('y', [(-1.02, r * 0.9), (-0.96, r), (-0.86, r), (-0.84, r * 0.93), (h - 0.14, r * 0.93), (h - 0.12, r), (h - 0.02, r), (h + 0.04, r * 0.9)], IRON, 28)
            lathe('y', [(h + 0.02, r * 0.78), (h + 0.07, r * 0.72)], STEEL, 24)
            for y in (-0.84, h - 0.12):
                lathe('y', [(y - 0.04, r * 1.05), (y + 0.04, r * 1.05)], GOLD, 28)
            n = 3 if x < 0 else 2
            for k in range(n):
                y0 = -0.62 + k * 0.4
                with at(turn(16)):
                    for a in range(-28, 29, 14):
                        with at(turn(a)):
                            lay(cut(r * 0.27, 0.05, 0.01), 'y', [(y0, 1, 1, 0, r * 0.94), (y0 + 0.27, 1, 1, 0, r * 0.94)], 'g:b8ff3c')
            with at(turn(16 + 62)):
                lay(cut(0.1, 0.08, 0.02), 'y', [(-0.7, 1, 1, 0, r * 0.96), (h - 0.3, 1, 1, 0, r * 0.96)], CHROME)
    for x, z, y in ((-0.42, 0.06, 0.76), (0.58, -0.14, 0.46)):
        with at(move(x, y, z)):
            lathe('y', [(0, 0.16), (0.08, 0.16), (0.12, 0.1), (0.3, 0.1)], COPPER, 12)
            ball(0, 0.4, 0, 0.14, CHROME)
    spark((-0.32, 1.2, 0.06), (0.52, 0.92, -0.1), 'f:9cf01e', 0.065, 0.13, 21, 7, 4)
    lamp(0.2, 1.1, 0.4, 0xb8ff3c, 8)
    lamp(-0.2, -0.2, 1.1, 0xb8ff3c, 4)


@sprite(az=-24, el=14, roll=8, glow=0xff4f9a)
def overclock():
    with at(move(0.5, -0.42, -0.24), turn(9, 'Z')):
        gear(11, 0.5, 0.64, 0.1, GOLD)
    lathe('z', [(-0.24, 0.7), (-0.16, 0.82), (0.1, 0.82), (0.18, 0.74)], IRON, 36)
    for f in around(12, 'Z', 15):
        with f:
            with at(move(0.83, 0, -0.03)):
                box(0.09, 0.1, 0.2, STEEL, 0.03)
    with at(move(0, 0, 0.17)):
        ring(0.7, 0.075, GOLD, 40, 8)
    lathe('z', [(0.14, 0.66), (0.17, 0.66)], 0x14151b, 36)
    for k in range(12):
        with at(turn(k * 30, 'Z')):
            big = k % 3 == 0
            hot = k in (0, 1, 2, 3)
            lay(cut(0.17 if big else 0.1, 0.07 if big else 0.045, 0.01), 'z', [(0.17, 1, 1, 0.52, 0), (0.195, 1, 1, 0.52, 0)], 'g:ff2a4a' if hot else 'g:ffe0ee')
    # The red quarter the hand is in.
    slab([(0, 0)] + [(0.42 * math.cos(math.radians(a)), 0.42 * math.sin(math.radians(a))) for a in range(0, 91, 10)], 0.185, 'g:c0184e', bow=0.98)
    with at(turn(-52, 'Z')):
        slab([(-0.05, -0.16), (0.05, -0.16), (0.02, 0.5), (-0.02, 0.5)], 0.22, 'g:ffffff', bow=0.9)
    lathe('z', [(0.2, 0.09), (0.26, 0.09), (0.29, 0.05)], GOLD, 14)
    lathe('y', [(0.78, 0.15), (0.98, 0.15)], STEEL, 14)
    lathe('y', [(0.97, 0.22), (1.01, 0.25), (1.17, 0.25), (1.21, 0.2)], GOLD, 10)
    for s in (-1, 1):
        with at(turn(s * 40, 'Z')):
            lathe('y', [(0.78, 0.09), (0.94, 0.09)], STEEL, 12)
            lathe('y', [(0.93, 0.14), (1.05, 0.14), (1.08, 0.1)], 'p:c3161c', 12)
    lamp(0, 0, 0.9, 0xff4f9a, 5)


@sprite(az=26, el=24, glow=0xff9ae0)
def mirrorPaint():
    lathe('y', [(-1.0, 0.56), (-0.95, 0.62), (-0.88, 0.62), (-0.86, 0.58), (0.36, 0.72), (0.38, 0.77), (0.5, 0.77), (0.52, 0.72)], IRON, 32)
    lathe('y', [(-0.6, 0.625), (0.0, 0.69)], 'p:e0338f', 32)
    paint = 'm:1a1240,7c92d6,e4f6ff'
    spill(paint, ((-52, 0.66, 0.15), (-20, 1.24, 0.17), (12, 0.6, 0.15), (42, 0.98, 0.17), (76, 0.5, 0.15)))
    tube([(0.8 * math.cos(math.radians(a)), 0.4 + 0.86 * math.sin(math.radians(a)), -0.3 * math.sin(math.radians(a))) for a in range(0, 181, 12)], 0.045, CHROME, 8)
    for s in (-1, 1):
        with at(move(s * 0.78, 0.4, 0)):
            lathe('x', [(-0.06, 0.1), (0.06, 0.1)], STEEL, 12)
    with at(move(0.2, 0.56, 0.12), turn(-30, 'Z'), turn(-12, 'X')):
        lay(cut(0.42, 0.16, 0.03), 'y', [(0.0, 0.9), (0.28, 1)], paint, wear=0)
        lay(cut(0.42, 0.16, 0.03), 'y', [(0.26, 1), (0.4, 1)], 0xe6d4a4)
        lay(cut(0.48, 0.2, 0.04), 'y', [(0.38, 1), (0.6, 1)], CHROME)
        lay(cut(0.2, 0.15, 0.05), 'y', [(0.58, 1.8, 1), (0.74, 1), (1.05, 1.2), (1.18, 0.8)], 'p:f0a90e')
    with at(move(-0.42, 0.72, 0.62), turn(26)):
        star(4, 0.05, 0.3, 0.02, 'g:ffffff')
    with at(move(0.62, -0.02, 0.9), turn(26)):
        star(4, 0.04, 0.22, 0.02, 'g:ffffff')


@sprite(az=-22, el=16, roll=20, glow=0xffd23d)
def magnet():
    def arm(a0, a1, r0, r1):
        n = 18
        return [(r1 * math.cos(math.radians(a0 + (a1 - a0) * k / n)), r1 * math.sin(math.radians(a0 + (a1 - a0) * k / n))) for k in range(n + 1)] + [(r0 * math.cos(math.radians(a1 + (a0 - a1) * k / n)), r0 * math.sin(math.radians(a1 + (a0 - a1) * k / n))) for k in range(n + 1)]
    u = arm(0, 180, 0.4, 0.9)
    half = len(u) // 2
    shape = [(0.9, -0.42)] + u[:half] + [(-0.9, -0.42), (-0.4, -0.42)] + u[half:] + [(0.4, -0.42)]
    slab(shape, 0.24, 'p:d3161e', bow=0.8, wear=0.03)
    for s in (-1, 1):
        with at(move(s * 0.65, -0.62, 0)):
            box(0.52, 0.42, 0.5, CHROME, 0.06)
            with at(move(0, 0.24, 0)):
                box(0.58, 0.1, 0.56, IRON, 0.03)
    for a in (35, 90, 145):
        with at(turn(a, 'Z')):
            bolts([(0.65, 0, 0.23)], 'z', 0.09, 0.07, GOLD)
    with at(move(0.02, -0.84, 0.05), turn(18), turn(-12, 'Z')):
        lathe('z', [(-0.07, 0.32), (-0.05, 0.36), (0.05, 0.36), (0.07, 0.32)], GOLD, 28)
        words('¥', 0.56, 'g:fff2b0', 0, 0, 0.06)
    with at(move(-0.38, -1.28, 0.1), turn(40), turn(20, 'X')):
        lathe('z', [(-0.05, 0.2), (0.05, 0.2)], GOLD, 20)
    with at(move(0.48, -1.32, -0.05), turn(-30), turn(30, 'X')):
        lathe('z', [(-0.05, 0.22), (0.05, 0.22)], GOLD, 20)
    spark((-0.46, -0.72, 0.26), (0.44, -0.6, 0.26), 'f:3aa0ff', 0.05, 0.1, 6, 7, 3)
    lamp(0, -0.7, 0.8, 0xffd23d, 6)


@sprite(az=-16, el=10, glow=0xffc83c)
def luckyCharm():
    g = GOLD
    lathe('y', [(-1.02, 0.52), (-0.96, 0.62), (-0.7, 0.68), (-0.3, 0.6), (0.05, 0.42), (0.18, 0.34)], g, 28)
    for s in (-1, 1):
        ball(s * 0.34, -0.92, 0.42, 0.21, g, ry=0.15, rz=0.28)
    ball(0, 0.5, 0.04, 0.54, g, ry=0.45, rz=0.46, sides=28)
    for s in (-1, 1):
        with at(move(s * 0.33, 0.8, 0.02), turn(-s * 20, 'Z')):
            lay(ngon(3, 1, 90), 'z', [(-0.1, 0.2), (0.0, 0.27), (0.1, 0.18)], g, wear=0.03)
            lay(ngon(3, 1, 90), 'z', [(0.09, 0.13), (0.115, 0.13)], 'p:d3161e')
        with at(move(s * 0.2, 0.52, 0.475), turn(s * 22)):
            slab([(-0.12, -0.03), (-0.04, 0.045), (0.06, 0.045), (0.13, -0.02), (0.05, -0.05), (-0.04, -0.055)], 0.03, 'g:ff3a6a', bow=0.8)
        for k in range(2):
            tube([(s * 0.26, 0.38 - k * 0.07, 0.45), (s * 0.56, 0.4 - k * 0.13, 0.36)], 0.014, DARK, 5)
    ball(0, 0.38, 0.5, 0.05, DARK, ry=0.035)
    ball(0, 0.31, 0.44, 0.13, g, ry=0.08, rz=0.1)
    # The paw that calls the money in.
    horn([(0.44, -0.14, 0.1), (0.66, 0.1, 0.16), (0.74, 0.44, 0.2), (0.72, 0.74, 0.24)], [0.18, 0.18, 0.165, 0.17], g, 14)
    ball(0.71, 0.86, 0.27, 0.21, g, ry=0.18)
    for k in (-1, 0, 1):
        ball(0.71 + k * 0.1, 0.8, 0.45, 0.045, 'p:d3161e')
    lathe('y', [(0.05, 0.44), (0.09, 0.485), (0.17, 0.46), (0.2, 0.4)], 'p:d3161e', 28)
    ball(0, 0.02, 0.5, 0.12, CHROME)
    with at(move(-0.12, -0.46, 0.66), turn(14, 'Z'), turn(-8, 'X')):
        slab([(0.27 * math.cos(2 * math.pi * k / 24), 0.41 * math.sin(2 * math.pi * k / 24)) for k in range(24)], 0.06, 0xffd860, bow=0.8)
        words('大', 0.3, DARK, 0, 0.12, 0.06)
        words('吉', 0.3, DARK, 0, -0.15, 0.06)
    horn([(-0.42, -0.18, 0.2), (-0.5, -0.4, 0.46), (-0.3, -0.48, 0.68)], [0.17, 0.16, 0.14], g, 14)
    lamp(0, 0.4, 1.1, 0xff3a6a, 2)


@sprite(az=-26, el=14, glow=0x43ffd0)
def plates():
    def plate(face, ink, top, big):
        slab(cut(1.9, 1.02, 0.12), 0.06, face, bow=0.75, wear=0.02)
        with at(move(0, 0, 0.065)):
            loop([(x, y, 0) for x, y in cut(1.72, 0.84, 0.09)], [(-0.025, -0.015), (0.025, -0.015), (0.025, 0.015), (-0.025, 0.015)], ink)
        words(top, 0.23, ink, 0.04, 0.24, 0.065)
        words(big, 0.6, ink, 0, -0.13, 0.065)
        bolts([(s * 0.66, 0.27, 0.06) for s in (-1, 1)], 'z', 0.065, 0.05, GOLD)
    # The one for the police to read, and the one that takes its place.
    with at(move(0.12, 0.62, -0.34), turn(17, 'Z')):
        plate(0x0c1a1e, 'g:43ffd0', '幽霊 000', '00-00')
    with at(move(-0.08, -0.38, 0.22), turn(-7, 'Z')):
        plate('p:f2f0e4', 'p:0c5a30', '黒金 330', '13-31')
    with at(move(-0.96, 0.18, -0.1)):
        lathe('z', [(-0.36, 0.13), (0.3, 0.13), (0.34, 0.1)], IRON, 14)
        lathe('z', [(-0.1, 0.19), (0.06, 0.19)], CHROME, 10)
    slab([(-1.04, 0.1), (-0.9, 0.06), (-0.72, 0.52), (-0.86, 0.6)], 0.05, IRON)
    slab([(-1.06, 0.26), (-0.88, 0.26), (-0.84, -0.4), (-0.98, -0.44)], 0.06, IRON)
    lamp(0.2, 0.9, 0.3, 0x43ffd0, 6)


# The weapons

@sprite(az=28, el=20, roll=14, glow=0x38e1ff)
def emp():
    lay(cut(0.7, 0.72, 0.2), 'x', [(-1.12, 0.74), (-1.04, 0.92), (-0.5, 1), (-0.3, 0.84)], IRON, wear=0.03)
    for x in (-0.94, -0.8, -0.66):
        lay(cut(0.78, 0.8, 0.22), 'x', [(x - 0.03, 1), (x + 0.03, 1)], STEEL)
    with at(move(-0.78, -0.55, 0), turn(-14, 'Z')):
        box(0.26, 0.5, 0.26, DARK, 0.07)
    lathe('x', [(-0.32, 0.27), (0.12, 0.27)], DARK, 20)
    for k in range(4):
        with at(move(-0.24 + k * 0.115, 0, 0), turn(90)):
            ring(0.3, 0.05, COPPER, 24, 6)
    lathe('x', [(0.1, 0.32), (0.14, 0.38), (0.26, 0.38), (0.3, 0.3)], CHROME, 24)
    for f in around(3, 'X', 90):
        with f:
            claw = [(0.12, 0.34), (0.36, 0.42), (0.6, 0.68), (0.98, 0.66), (1.24, 0.34), (1.05, 0.46), (0.76, 0.5), (0.5, 0.28), (0.24, 0.2)]
            slab(claw, 0.09, IRON, bow=0.6, wear=0.02)
            with at(move(0.6, 0.55, 0)):
                lathe('z', [(-0.13, 0.08), (0.13, 0.08)], GOLD, 12)
    ball(0.78, 0, 0, 0.32, 'f:22c8ff', sides=24)
    c = 'f:22c8ff'
    spark((0.95, 0.2, 0.1), (1.16, 0.38, 0.0), c, 0.03, 0.05, 2, 4, 1)
    for k, (a, b) in enumerate((((0.98, 0.05, 0.2), (1.6, 0.26, 0.2)), ((0.95, -0.12, 0.2), (1.48, -0.42, 0.25)), ((0.7, -0.2, 0.25), (0.5, -0.5, 0.5)))):
        spark(a, b, c, 0.045, 0.09, 31 + k, 6, 2)
    with at(move(-0.7, 0.42, 0.0)):
        box(0.5, 0.14, 0.22, IRON, 0.04)
        box(0.36, 0.17, 0.12, 'g:38e1ff', 0.03)
    lamp(0.8, 0.5, 0.7, 0x38e1ff, 12)


@sprite(az=-34, el=16, glow=0xa070ff)
def shockwave():
    lathe('z', [(-0.95, 0.3), (-0.88, 0.4), (-0.5, 0.42), (-0.42, 0.34)], IRON, 24)
    for z in (-0.82, -0.7, -0.58):
        lathe('z', [(z - 0.03, 0.48), (z + 0.03, 0.48)], STEEL, 24)
    prof = [(-0.45, 0.3), (-0.2, 0.36), (0.05, 0.52), (0.22, 0.78), (0.3, 0.98), (0.36, 1.02), (0.42, 1.0)]
    lathe('z', prof + [(0.42, 0.9), (0.3, 0.84), (0.16, 0.6), (0.0, 0.4), (-0.1, 0.36)], 'p:5a3cae', 40, wear=0.02)
    lathe('z', [(-0.14, 0.42), (-0.05, 0.4)], 'f:b080ff,f4e8ff', 32)
    for r, z in ((0.52, 0.09), (0.7, 0.225)):
        with at(move(0, 0, z)):
            ring(r, 0.03, 'g:a070ff', 40, 6)
    with at(move(0, 0, 0.39)):
        ring(0.955, 0.075, CHROME, 44, 8)
    for f in around(8, 'Z', 22.5):
        with f:
            bolts([(0.955, 0, 0.43)], 'z', 0.055, 0.06, GOLD)
    lathe('z', [(-0.1, 0.22), (0.1, 0.24), (0.3, 0.14), (0.42, 0.03)], CHROME, 20)
    for f in around(3, 'Z', 90):
        with f:
            lay(cut(0.07, 0.12, 0.02), 'x', [(0.16, 1, 1, 0.08, 0), (0.86, 1, 1, 0.36, 0)], IRON)
    for s in (-1, 1):
        slab_ = [(s * 0.3, -0.5), (s * 0.55, -0.5), (s * 0.95, -1.12), (s * 0.62, -1.12)]
        with at(move(0, 0, -0.1)):
            slab(slab_, 0.13, IRON, bow=0.8)
        with at(move(s * 0.8, -1.14, 0)):
            box(0.46, 0.14, 0.6, STEEL, 0.05)
    lamp(0, 0, 0.55, 0xa070ff, 10)


@sprite(az=20, el=30, glow=0xff3a1e)
def mine():
    lathe('y', [(-0.3, 1.02), (-0.24, 1.2), (-0.06, 1.24), (0.12, 1.12), (0.2, 0.9)], IRON, 12, wear=0.035)
    lathe('y', [(-0.16, 1.25), (-0.05, 1.26)], 'p:f0a90e', 12)
    for f in around(12, start=15):
        with f:
            with at(move(1.02, 0.17, 0), turn(-30, 'Z')):
                box(0.2, 0.05, 0.22, DARK, 0.015)
    lathe('y', [(0.18, 0.84), (0.26, 0.84)], 'g:ff3a1e', 32)
    lathe('y', [(0.24, 0.78), (0.4, 0.7), (0.54, 0.46), (0.58, 0.26)], STEEL, 8, wear=0.03)
    for f in around(4, start=68):
        with f:
            lay(cut(0.26, 0.1, 0.03), 'x', [(0.44, 1, 1, 0, 0.51), (0.66, 1.3, 1, 0, 0.41)], 'g:ff5a2a')
    lathe('y', [(0.54, 0.2), (0.7, 0.2), (0.74, 0.14)], GOLD, 6)
    # Three prongs somebody drives over, and short claws in the road.
    for f in around(3, start=80):
        with f:
            horn([(0.02, 0.68, 0), (0.08, 0.98, 0), (0.5, 1.5, 0)], [0.12, 0.1, 0.05], CHROME, 8)
    ball(0, 0.98, 0, 0.2, 'f:ff3a1e')
    for f in around(6, start=20):
        with f:
            slab([(1.08, 0.0), (1.26, 0.02), (1.44, -0.44), (1.24, -0.28), (1.08, -0.22)], 0.13, IRON, bow=0.5, wear=0.02)
    lamp(0, 1.0, 0.9, 0xff3a1e, 10)


def snail(housing, hot):
    """A turbo seen from its compressor's side: the volute round z, wheel and mouth in front."""
    path, rad = [], []
    for k in range(40):
        t = k / 39
        a = math.radians(-70 + 395 * t)
        r = 0.5 + 0.1 * t
        path.append((r * math.cos(a), r * math.sin(a), 0))
        rad.append(0.13 + 0.19 * t)
    d = Vector(path[-1]) - Vector(path[-2])
    path += [tuple(Vector(path[-1]) + d.normalized() * s) for s in (0.2, 0.5)]
    rad += [0.32, 0.32]
    horn(path, rad, housing, 16, wear=0)
    end = Vector(path[-1])
    with at(Matrix.Translation(end) @ d.to_track_quat('Y', 'Z').to_matrix().to_4x4()):
        lathe('y', [(-0.06, 0.38), (0.04, 0.38), (0.06, 0.35)], CHROME, 20)
        lathe('y', [(0.05, 0.27), (0.075, 0.27)], hot, 20)
    lathe('z', [(-0.3, 0.5), (0.0, 0.6), (0.24, 0.5), (0.3, 0.46), (0.42, 0.48), (0.46, 0.45), (0.46, 0.38), (0.3, 0.36), (0.2, 0.34)], housing, 32)
    lathe('z', [(0.1, 0.37), (0.22, 0.37)], hot, 28)
    for f in around(9, 'Z'):
        with f:
            with at(move(0.2, 0, 0.29), turn(38, 'X')):
                box(0.3, 0.035, 0.17, 0xd8dee8, 0.008, wear=0.005)
    lathe('z', [(0.2, 0.13), (0.4, 0.1), (0.46, 0.04)], CHROME, 6)


@sprite(az=-30, el=14, glow=0xff6a1e)
def turbo():
    snail(STEEL, 'g:ff8a2a')
    lathe('z', [(-0.62, 0.3), (-0.28, 0.3)], IRON, 20)
    for z in (-0.54, -0.44, -0.34):
        lathe('z', [(z - 0.02, 0.4), (z + 0.02, 0.4)], IRON, 20)
    with at(move(0, 0, -0.92)):
        lathe('z', [(-0.42, 0.34), (-0.34, 0.56), (0.0, 0.76), (0.24, 0.62), (0.32, 0.36)], 'p:7a2412', 26)
        lathe('z', [(-0.2, 0.74), (0.16, 0.76)], 'g:ff5a14', 26)
        with at(move(-0.62, 0.32, 0), turn(38, 'Z')):
            lathe('y', [(-0.3, 0.26), (0.5, 0.26), (0.54, 0.36), (0.64, 0.36)], IRON, 18)
            with at(move(0, 0.6, 0)):
                flame(0.72, 0.2, 'f:ff6a1e', 8)
    tube(bend([(0.1, -0.62, 0.2), (0.12, -0.98, 0.18), (0.1, -0.98, -0.5), (0.05, -0.5, -0.5)], 0.14, 3), 0.055, COPPER, 8)
    lamp(-0.7, 0.4, -0.1, 0xff6a1e, 14)
    lamp(0, 0, 0.75, 0xff7a2a, 4)


@sprite(az=26, el=16, roll=-34, glow=0xffd21e)
def sprint():
    lathe('y', [(-1.1, 0.5), (-1.04, 0.56), (-0.98, 0.56), (-0.95, 0.48), (-0.9, 0.48), (-0.88, 0.52), (-0.46, 0.52), (-0.42, 0.49)], GOLD, 30)
    lathe('y', [(-0.44, 0.47), (0.36, 0.47)], 'p:d8201c', 24)
    for f in around(12):
        with f:
            lay(cut(0.09, 0.07, 0.02), 'y', [(-0.36, 1, 1, 0, 0.47), (0.3, 1, 1, 0, 0.47)], 'p:a01412')
    lathe('y', [(0.28, 0.5), (0.32, 0.55), (0.46, 0.55), (0.5, 0.48)], CHROME, 28)
    for f in around(7, start=12):
        with f:
            lay([(-0.17, 0), (0.17, 0), (0.15, 0.05), (-0.15, 0.05)], 'y', [(0.44, 1, 1, 0, 0.46), (0.66, 1, 1, 0, 0.56), (0.86, 0.7, 1, 0, 0.72), (1.0, 0.2, 1, 0, 0.8)], IRON)
    lathe('y', [(0.44, 0.42), (0.56, 0.42)], 'g:ffb01e', 24)
    with at(move(0, 0.55, 0)):
        flame(1.15, 0.33, 'f:ffb81e', 14, 6, 0.1)
    with at(turn(24), move(0, -0.06, 0.53)):
        slab([(0.02, 0.32), (-0.18, -0.04), (-0.03, -0.04), (-0.08, -0.32), (0.18, 0.08), (0.02, 0.08), (0.12, 0.32)], 0.03, 'g:ffe27a', bow=0.8)
    lamp(0.4, 0.9, 0.8, 0xffc21e, 16)


@sprite(az=-28, el=18, glow=0x3dff86)
def jammer():
    with at(move(0, -0.5, 0)):
        lay(cut(1.9, 0.96, 0.18), 'z', [(-0.4, 0.92), (-0.32, 1), (0.3, 1), (0.38, 0.93)], IRON, wear=0.035)
        for f in both('x'):
            with f:
                with at(move(0.88, 0, 0)):
                    box(0.26, 1.06, 0.92, 'p:3c7a4a', 0.09)
                    bolts([(0, y, 0.46) for y in (-0.34, 0.34)], 'z', 0.07, 0.05, GOLD)
        with at(move(-0.3, -0.02, 0.37)):
            lathe('z', [(0, 0.36), (0.05, 0.36), (0.07, 0.32)], CHROME, 24)
            lathe('z', [(0.05, 0.3), (0.08, 0.3)], DARK, 24)
            for f in around(7, 'Z'):
                with f:
                    with at(move(0.17, 0, 0.09), turn(30, 'X')):
                        box(0.22, 0.11, 0.02, STEEL, 0.02)
            lathe('z', [(0.08, 0.09), (0.13, 0.07)], 'g:3dff86', 12)
        with at(move(0.36, 0.0, 0.38)):
            box(0.56, 0.56, 0.06, DARK, 0.05)
            for k, h in enumerate((0.14, 0.34, 0.22, 0.42, 0.18)):
                with at(move(-0.18 + k * 0.09, -0.2 + h / 2, 0.03)):
                    lay(cut(0.06, h, 0.004), 'z', [(0, 1), (0.02, 1)], 'g:3dff86')
    # Four rods like organ pipes, one a band, and the waves they send.
    for k, (h, r) in enumerate(((1.5, 0.085), (1.16, 0.1), (0.84, 0.115), (0.56, 0.13))):
        with at(move(-0.62 + k * 0.4, -0.04, 0)):
            lathe('y', [(0, r * 1.8), (0.1, r * 1.8), (0.14, r * 1.2)], GOLD, 6)
            lathe('y', [(0.12, r), (h, r * 0.8)], STEEL, 14)
            lathe('y', [(h - 0.02, r * 1.5), (h + 0.02, r * 1.7), (h + 0.1, r * 1.7), (h + 0.14, r * 1.4)], 'f:1fe070', 16)
    for k in range(3):
        rad = 0.34 + k * 0.24
        with at(move(-0.62, 1.52, 0)):
            horn([(rad * math.cos(math.radians(-32 + j * 9)), rad * math.sin(math.radians(-32 + j * 9)), 0) for j in range(9)], lambda t: 0.055 * math.sin(math.pi * (0.12 + 0.76 * t)), 'g:6dffa6', 6)
    lamp(0, 1.2, 0.5, 0x3dff86, 8)


@sprite(az=-40, el=22, glow=0xffb01e, halo=0)
def oil():
    ink = 'm:030304,14110f,6a4a18'
    yellow = 'p:f0a90e'
    with at(move(0, 0, -0.2), turn(6, 'X')):
        lathe('z', [(-0.98, 0.62), (-0.93, 0.7), (-0.84, 0.7), (-0.82, 0.66), (0.7, 0.66), (0.72, 0.71), (0.84, 0.71), (0.87, 0.66), (0.84, 0.6), (0.7, 0.58)], yellow, 36)
        for z in (-0.34, 0.2):
            lathe('z', [(z - 0.06, 0.66), (z - 0.03, 0.72), (z + 0.03, 0.72), (z + 0.06, 0.66)], yellow, 36)
        lathe('z', [(-0.29, 0.673), (0.15, 0.673)], DARK, 36)
        lathe('z', [(0.68, 0.59), (0.74, 0.59)], ink, 28, wear=0)
        with at(turn(-20, 'Z'), move(0.672, 0, -0.07), turn(90)):
            slab([(0, 0.21), (-0.2, -0.15), (0.2, -0.15)], 0.03, 'g:ffd02a', bow=0.8)
    # It pours over the lower lip and lies in a pool in front.
    horn([(0, 0.05, 0.45), (0, -0.02, 0.78), (0, -0.24, 0.98), (0, -0.55, 1.06), (0, -0.78, 1.12)], [0.42, 0.44, 0.36, 0.34, 0.5], ink, 20, wear=0)
    pool = [((0.95 + 0.12 * math.sin(3 * a + 1)) * math.cos(a), (0.78 + 0.1 * math.sin(2 * a + 1)) * math.sin(a) + 1.12) for a in [2 * math.pi * k / 36 for k in range(36)]]
    lay(pool, 'y', [(-0.92, 0.95), (-0.86, 0.97), (-0.78, 0.96), (-0.74, 0.88)], ink, wear=0)
    for x, z, rr in ((-1.12, 1.5, 0.13), (1.14, 1.3, 0.1)):
        ball(x, -0.84, z, rr, ink, ry=0.07)


@sprite(az=-32, el=18, glow=0xff3d7f)
def dump():
    with at(move(0, -0.02, 0)):
        for f in both('x'):
            with f:
                with at(move(0.86, 0, 0)):
                    lay(cut(0.26, 0.52, 0.08), 'y', [(-0.88, 0.94), (-0.82, 1), (0.82, 1), (0.88, 0.94)], IRON, wear=0.03)
                    bolts([(0, y, 0.25) for y in (-0.6, 0, 0.6)], 'z', 0.06, 0.05, GOLD)
        for y in (-0.8, 0.8):
            with at(move(0, y, 0)):
                box(1.6, 0.22, 0.46, STEEL, 0.07)
        with at(move(0, 0, -0.06)):
            box(1.5, 1.45, 0.18, 'g:ff1e6a', 0.02)
        for k in range(11):
            with at(move(-0.65 + k * 0.13, 0, 0.09)):
                lay(cut(0.055, 0.2, 0.015), 'y', [(-0.72, 1), (0.72, 1)], ('p:8a1a3c' if 2 < k < 8 else IRON))
        for y in (-0.38, 0.0, 0.38):
            with at(move(0, y, 0.12)):
                lay(cut(0.07, 0.07, 0.02), 'x', [(-0.76, 1), (0.76, 1)], 'g:ffb0c8')
    for x in (-0.44, 0.44):
        with at(move(x, 0.86, 0)):
            lathe('y', [(0, 0.24), (0.08, 0.26), (0.34, 0.2), (0.4, 0.24), (0.46, 0.24)], CHROME, 18)
            lathe('y', [(0.45, 0.17), (0.48, 0.17)], 'g:ffd0e0', 16)
            with at(move(0, 0.42, 0)):
                flame(0.82, 0.18, 'f:ff3d7f', 4 if x < 0 else 9, 5)
    with at(move(0.86, 0.45, 0.4)):
        ring(0.22, 0.05, 'p:c3161c', 20)
        lathe('z', [(-0.18, 0.05), (0.06, 0.06)], CHROME, 8)
        for f in around(3, 'Z', 30):
            with f:
                tube([(0, 0, 0), (0.22, 0, 0)], 0.03, 'p:c3161c', 6)
    tube(bend([(-0.86, -0.7, 0.2), (-0.86, -0.7, 0.5), (-0.4, -1.08, 0.5), (0.3, -1.08, 0.4)], 0.14, 3), 0.09, COPPER, 10)
    lamp(0, 0, 0.8, 0xff3d7f, 14)


@sprite(az=0, el=10, glow=0x5dffcf)
def chain():
    c = 'f:18d8a0'
    def link(color, gap=0):
        path = oval(0.92, 1.3, 0.45, 7)
        if gap:
            path = path[gap:] + path[:gap - 6]
            horn(path, lambda t: 0.17, color, 8)
            return path[0], path[-1]
        loop(path, ngon(8, 0.17, 22.5), color)
    with at(turn(-45, 'Z')):
        with at(move(0, 1.02, 0), turn(34)):
            link(IRON)
        with at(move(0, 0.14, 0), turn(-50)):
            link(COPPER)
        # The last one has burst open, and the current jumps the gap.
        with at(move(0, -0.74, 0), turn(34)):
            for p in link(IRON, 19):
                ball(*p, 0.18, c)
        spark((-0.62, 1.5, 0.3), (0.62, 0.7, 0.6), c, 0.06, 0.12, 4, 6, 2)
        spark((0.62, 0.7, 0.6), (-0.56, -0.2, 0.6), c, 0.06, 0.12, 8, 7, 1)
        spark((-0.56, -0.2, 0.6), (0.1, -1.1, 0.5), c, 0.06, 0.12, 15, 6, 2)
        lamp(0.5, 0.6, 1.0, 0x5dffcf, 6)
        lamp(-0.3, -1.2, 0.8, 0x5dffcf, 8)


@sprite(az=-28, el=16, roll=-14, glow=0x4c7dff)
def radio():
    lay(cut(0.92, 1.5, 0.2), 'z', [(-0.3, 0.9), (-0.22, 1), (0.2, 1), (0.28, 0.93)], IRON, wear=0.035)
    with at(move(0, -0.62, 0)):
        box(1.0, 0.4, 0.66, DARK, 0.1)
    for f in both('x'):
        with f:
            lay(cut(0.1, 0.4, 0.03), 'y', [(-0.3, 1, 1, 0.47, 0), (0.45, 1, 1, 0.47, 0)], 'p:e2a00e')
    with at(move(0, -0.12, 0.27)):
        slab(cut(0.68, 0.62, 0.12), 0.04, STEEL, bow=0.8)
        for k in range(4):
            with at(move(0, 0.2 - k * 0.135, 0.04)):
                lay(cut(0.5, 0.06, 0.02), 'z', [(0, 1), (0.02, 1)], DARK)
    with at(move(0, 0.42, 0.27)):
        slab(cut(0.66, 0.32, 0.06), 0.035, DARK, bow=0.8)
        slab(cut(0.56, 0.23, 0.03), 0.045, 'g:5b9cff', bow=0.9)
        for k, h in enumerate((0.06, 0.13, 0.08, 0.17, 0.11, 0.05)):
            with at(move(-0.2 + k * 0.08, 0, 0.045)):
                lay(cut(0.035, h, 0.004), 'z', [(0, 1), (0.012, 1)], 'g:0c1c50')
    with at(move(-0.26, 0.74, 0)):
        lathe('y', [(0, 0.15), (0.14, 0.15), (0.18, 0.11)], GOLD, 12)
        lathe('y', [(0.16, 0.1), (0.6, 0.085), (0.63, 0.05)], RUBBER, 14)
        for y in (0.28, 0.42):
            lathe('y', [(y, 0.12), (y + 0.05, 0.12)], STEEL, 14)
        ball(0, 0.7, 0, 0.14, 'f:3c70ff')
        for r in (0.32, 0.54):
            for a0 in (-38, 142):
                with at(move(0, 0.7, 0)):
                    horn([(r * math.cos(math.radians(a0 + k * 9.5)), r * math.sin(math.radians(a0 + k * 9.5)), 0) for k in range(9)], lambda t: 0.06 * math.sin(math.pi * (0.12 + 0.76 * t)), 'g:5b90ff', 6)
    with at(move(0.12, 0.74, 0)):
        lathe('y', [(0, 0.09), (0.16, 0.085)], CHROME, 10)
    with at(move(0.32, 0.74, 0)):
        lathe('y', [(0, 0.09), (0.2, 0.085)], 'p:c3161c', 10)
    lamp(-0.2, 1.5, 0.5, 0x4c7dff, 10)


@sprite(az=-38, el=20, glow=0xb8c4ff)
def ghost():
    with at(move(0, -0.8, 0)):
        lathe('y', [(-0.3, 0.72), (-0.22, 0.82), (-0.06, 0.82), (0.04, 0.6)], IRON, 8, wear=0.03)
        for f in around(4, start=45):
            with f:
                with at(move(0.76, -0.16, 0)):
                    box(0.26, 0.26, 0.3, STEEL, 0.07)
        lathe('y', [(0.0, 0.5), (0.1, 0.46)], CHROME, 24)
        lathe('y', [(0.08, 0.36), (0.13, 0.32)], 'g:e6ecff', 24)
    for f in around(6, start=10):
        with f:
            horn([(0.24, -0.68, 0), (0.62, -0.08, 0)], [0.05, 0.014], 'g:8e9cff', 5)
    # A car that is not there.
    with at(move(0, 0.06, 0), turn(-6, 'Z')):
        with at(flip(1.12, 1.25, 1.12)):
            body = [(-1.12, 0.0), (-1.16, 0.2), (-1.08, 0.38), (-0.62, 0.44), (-0.34, 0.72), (0.24, 0.74), (0.58, 0.44), (1.05, 0.34), (1.18, 0.16), (1.12, 0.0)]
            lay(body, 'z', [(-0.46, 0.96), (-0.4, 1), (0.4, 1), (0.46, 0.96)], 'v:c4ccff')
            for z in (-0.47, 0.47):
                horn([(x, y, z) for x, y in body] + [(body[0][0], body[0][1], z)], lambda t: 0.024, 'g:f0f2ff', 5)
            for x in (-0.68, 0.68):
                with at(move(x, 0.02, 0.46)):
                    lathe('z', [(-0.06, 0.2), (0.06, 0.2)], 'g:8e9cff', 18)
                    lathe('z', [(0.05, 0.11), (0.075, 0.11)], 'g:f0f2ff', 14)
            with at(move(0, 0, 0.465)):
                slab([(-0.52, 0.44), (-0.3, 0.66), (-0.06, 0.67), (-0.06, 0.44)], 0.02, 'g:5a68c8')
                slab([(0.02, 0.44), (0.02, 0.67), (0.2, 0.67), (0.46, 0.44)], 0.02, 'g:5a68c8')
            with at(move(1.13, 0.22, 0)):
                for z in (-0.3, 0.3):
                    with at(move(0.02, 0, z)):
                        box(0.08, 0.1, 0.18, 'g:ffffff', 0.02)
            for y in (0.1, 0.24):
                lay(cut(0.03, 0.03, 0.005), 'x', [(-1.0, 1, 1, 0.475, y), (1.0, 1, 1, 0.475, y)], 'g:8e9cff')
    lamp(0, -0.3, 0.9, 0xb8c4ff, 8)


@sprite(az=28, el=16, roll=12, glow=0x38c8ff)
def pulse():
    # A horn of a gun on a sled: rings of air leave its mouth one after the other, each wider.
    lathe('x', [(-0.9, 0.2), (-0.84, 0.34), (-0.5, 0.36), (-0.3, 0.3), (0.0, 0.34), (0.26, 0.5), (0.42, 0.74), (0.5, 0.8), (0.55, 0.76), (0.5, 0.64), (0.3, 0.42), (0.1, 0.26)], CHROME, 32)
    for x in (-0.74, -0.56, -0.38):
        lathe('x', [(x - 0.05, 0.36), (x - 0.03, 0.45), (x + 0.03, 0.45), (x + 0.05, 0.36)], COPPER, 28)
    lathe('x', [(0.08, 0.2), (0.2, 0.3), (0.34, 0.4)], 'g:9fe8ff', 28)
    for x in (-0.65, -0.47):
        lathe('x', [(x - 0.02, 0.38), (x + 0.02, 0.38)], 'g:38c8ff', 28)
    for x, r, w in ((0.82, 0.5, 0.05), (1.12, 0.68, 0.042), (1.44, 0.88, 0.032)):
        loop([(x, r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(0, 360, 12)], ngon(6, w), 'g:9fe8ff' if x < 1 else 'g:38c8ff')
    for z in (-0.3, 0.3):
        lay(cut(0.1, 0.12, 0.02), 'x', [(-0.95, 1, 1, z, -0.56), (0.3, 1, 1, z, -0.56)], IRON)
        for x in (-0.7, 0.05):
            tube([(x, -0.52, z), (x, -0.26, z * 0.6)], 0.05, STEEL, 10)
    lathe('x', [(-1.12, 0.1), (-1.1, 0.16), (-0.9, 0.18)], DARK, 20)
    for y, z in ((0.5, 0.2), (0.5, -0.2)):
        tube(bend([(-0.98, 0.05, z * 0.5), (-1.0, y, z), (-0.5, y, z), (-0.4, 0.3, z)], 0.14, 5), 0.045, RUBBER, 10)
    lamp(0.7, 0.1, 0.9, 0x38c8ff, 14)


@sprite(az=-30, el=20, glow=0xff8a1e)
def burner():
    ink = 'm:030304,14110f,5c6a14'
    # A furnace of an engine: it swallows oil at the top and has fire behind its bars.
    lathe('y', [(-0.98, 0.5), (-0.94, 0.6), (-0.8, 0.62), (-0.74, 0.7), (0.1, 0.78), (0.2, 0.74), (0.34, 0.5), (0.42, 0.42)], IRON, 30, wear=0.03)
    for y, r in ((-0.72, 0.72), (0.08, 0.8)):
        lathe('y', [(y - 0.06, r - 0.04), (y - 0.03, r + 0.03), (y + 0.03, r + 0.03), (y + 0.06, r - 0.04)], COPPER, 30)
    with at(move(0, -0.32, 0.62)):
        slab(cut(0.86, 0.62, 0.14), 0.12, DARK, bow=0.85)
        slab(cut(0.7, 0.46, 0.1), 0.14, 'g:ff6a10', bow=0.95)
        for k in range(5):
            with at(move(-0.26 + k * 0.13, 0, 0.15)):
                lathe('y', [(-0.26, 0.03), (0.26, 0.03)], STEEL, 8)
    lathe('y', [(0.4, 0.2), (0.56, 0.2), (0.62, 0.26), (0.98, 0.56), (1.04, 0.56), (1.02, 0.5), (0.7, 0.2)], CHROME, 28)
    lathe('y', [(0.9, 0.46), (0.94, 0.46)], ink, 24, wear=0)
    horn([(-0.06, 1.72, 0.0), (0.02, 1.5, 0.05), (-0.02, 1.24, 0.0), (0, 0.92, 0)], [0.05, 0.17, 0.12, 0.2], ink, 16, wear=0)
    for f in both('x'):
        with f:
            tube(bend([(0.66, -0.1, -0.1), (1.0, -0.1, -0.1), (1.04, 0.5, -0.1)], 0.2, 5), 0.12, CHROME, 14)
            with at(move(1.04, 0.46, -0.1)):
                lathe('y', [(0, 0.12), (0.03, 0.17), (0.12, 0.17), (0.14, 0.12)], COPPER, 16)
                flame(0.95, 0.19, 'f:ff7a12', 6, 5)
    lamp(0, -0.3, 1.2, 0xff7a1e, 16)
    lamp(0, 1.2, 0.7, 0xb4d334, 5)


@sprite(az=32, el=14, roll=10, glow=0xff5a1e)
def flame_():
    # Two tanks, a hose and a lance with a shroud of holes; the fire comes out thick and curls up.
    for z in (-0.24, 0.24):
        with at(move(-0.86, 0.1, z)):
            lathe('y', [(-0.56, 0.02), (-0.52, 0.16), (-0.44, 0.22), (0.4, 0.22), (0.5, 0.16), (0.56, 0.07), (0.62, 0.07), (0.64, 0.02)], 'p:a8201c', 26, wear=0.03)
            for y in (-0.3, 0.26):
                lathe('y', [(y - 0.035, 0.235), (y + 0.035, 0.235)], STEEL, 26)
    lay(cut(0.1, 0.5, 0.02), 'y', [(-0.3, 1, 1, -0.86, 0), (0.4, 1, 1, -0.86, 0)], IRON)
    tube(bend([(-0.86, 0.76, 0.24), (-0.86, 0.98, 0.24), (-0.4, 0.98, 0.1), (-0.3, 0.3, 0.0), (-0.1, 0.12, 0.0)], 0.2, 6), 0.055, RUBBER, 12)
    lathe('x', [(-0.4, 0.09), (-0.34, 0.15), (0.1, 0.15), (0.14, 0.11), (0.62, 0.11)], DARK, 24)
    lathe('x', [(0.3, 0.19), (0.34, 0.21), (0.66, 0.21), (0.72, 0.26), (0.76, 0.24), (0.7, 0.15)], CHROME, 26, wear=0.03)
    for x in (0.4, 0.5, 0.6):
        for k in range(8):
            a = math.radians(k * 45)
            with at(move(x, 0.205 * math.cos(a), 0.205 * math.sin(a))):
                box(0.05, 0.03, 0.03, 'g:ff7a1e', 0.005)
    with at(move(-0.2, -0.2, 0), turn(-14, 'Z')):
        slab([(-0.09, 0.1), (0.09, 0.1), (0.06, -0.3), (-0.13, -0.28)], 0.12, 'p:3a2416', bow=0.9)
    tube([(0.05, -0.12, 0), (0.66, -0.17, 0)], 0.035, COPPER, 10)
    with at(move(0.72, 0.0, 0), turn(-82, 'Z')):
        flame(1.5, 0.36, 'f:ff6a12', 11, 7, 0.16)
    lamp(1.2, 0.2, 0.8, 0xff7a1e, 18)


# Taking the pictures

def stage():
    """An empty scene with its three lights: a hard warm one from the upper left, a cold one behind on the right, and a little violet from below."""
    for coll in (bpy.data.objects, bpy.data.meshes, bpy.data.lights, bpy.data.cameras, bpy.data.curves):
        for x in list(coll):
            coll.remove(x)
    kit.frame[:] = [Matrix.Identity(4)]
    scene = bpy.context.scene
    r = scene.render
    r.engine = 'CYCLES'
    scene.cycles.samples = SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.sample_clamp_indirect = 3
    r.film_transparent = True
    r.resolution_x = r.resolution_y = CELL * OVER
    r.resolution_percentage = 100
    r.image_settings.file_format = 'PNG'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.color_depth = '16'
    scene.view_settings.view_transform = 'Standard'
    if not scene.world:
        scene.world = bpy.data.worlds.new('w')
    w = scene.world
    w.use_nodes = True
    t = w.node_tree
    t.nodes.clear()
    out = t.nodes.new('ShaderNodeOutputWorld')
    bg = t.nodes.new('ShaderNodeBackground')
    ramp = t.nodes.new('ShaderNodeValToRGB')
    sep = t.nodes.new('ShaderNodeSeparateXYZ')
    co = t.nodes.new('ShaderNodeTexCoord')
    half = t.nodes.new('ShaderNodeMath')
    half.operation = 'MULTIPLY_ADD'
    half.inputs[1].default_value = half.inputs[2].default_value = 0.5
    e = ramp.color_ramp.elements
    stops = [(0.0, 0x2c2440), (0.46, 0x171624), (0.54, 0x3c4660), (0.72, 0x8a98b8), (0.8, 0xfff4e0), (0.9, 0x6a7490)]
    while len(e) < len(stops):
        e.new(0.5)
    for el, (p, c) in zip(e, stops):
        el.position, el.color = p, (*linear(c), 1)
    bg.inputs[1].default_value = 0.8
    for a, b in ((co.outputs['Generated'], sep.inputs[0]), (sep.outputs[1], half.inputs[0]), (half.outputs[0], ramp.inputs[0]), (ramp.outputs[0], bg.inputs[0]), (bg.outputs[0], out.inputs[0])):
        t.links.new(a, b)


def shoot(name, path):
    s = SPRITES[name]
    stage()
    scene = bpy.context.scene
    random.seed(name)
    s['build']()
    bpy.context.view_layer.update()
    az, el = math.radians(s['az']), math.radians(s['el'])
    back = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
    right = Vector((0, 1, 0)).cross(back).normalized()
    up = back.cross(right)
    a = math.radians(s['roll'])
    right, up = right * math.cos(a) + up * math.sin(a), up * math.cos(a) - right * math.sin(a)
    P = np.array([(ob.matrix_world @ v.co)[:] for ob in scene.objects if ob.type == 'MESH' for v in ob.data.vertices])
    u, v = P @ np.array(right), P @ np.array(up)
    mid = right * float((u.min() + u.max()) / 2) + up * float((v.min() + v.max()) / 2)
    size = max(np.ptp(u), np.ptp(v))
    cd = bpy.data.cameras.new('c')
    cam = bpy.data.objects.new('c', cd)
    scene.collection.objects.link(cam)
    scene.camera = cam
    cd.type = 'ORTHO'
    cd.ortho_scale = size * CELL / (CELL - 14)
    m = Matrix((right, up, back)).transposed().to_4x4()
    m.translation = mid + back * 12
    cam.matrix_world = m
    for (x, y, z), color, power, wide in (((-0.62, 0.9, 0.62), 0xffe2b4, 5.0, 0.12), ((0.9, 0.5, -0.75), 0x7fb4ff, 7.0, 0.2), ((0.5, -0.9, 0.5), 0x7a5ad0, 0.7, 1.0)):
        li = bpy.data.lights.new('l', 'SUN')
        li.energy, li.color, li.angle = power, linear(color), wide
        ob = bpy.data.objects.new('l', li)
        ob.matrix_world = (right * x + up * y + back * z).to_track_quat('Z', 'Y').to_matrix().to_4x4()
        scene.collection.objects.link(ob)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def read(path):
    im = bpy.data.images.load(path)
    im.colorspace_settings.name = 'Non-Color'
    im.alpha_mode = 'CHANNEL_PACKED'
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    return px.reshape(h, w, 4)[::-1]


def write(path, px):
    h, w = px.shape[:2]
    im = bpy.data.images.new('o', w, h, alpha=True)
    im.alpha_mode = 'CHANNEL_PACKED'
    im.pixels.foreach_set(px[::-1].astype(np.float32).ravel())
    im.filepath_raw = path
    im.file_format = 'PNG'
    im.save()
    bpy.data.images.remove(im)


def grown(mask, r):
    """A mask with r pixels more all round."""
    out = mask.copy()
    n = int(math.ceil(r))
    for dy in range(-n, n + 1):
        for dx in range(-n, n + 1):
            if dx * dx + dy * dy <= r * r + 0.3:
                out |= np.roll(mask, (dy, dx), (0, 1))
    return out


def blurred(a, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
    k /= k.sum()
    for axis in (0, 1):
        a = np.apply_along_axis(lambda m: np.convolve(m, k, 'same'), axis, a)
    return a


def few(colors, n):
    """The n colors that stand for these best, and which of them each is."""
    rng = np.random.default_rng(5)
    look = colors * np.array([1.0, 1.25, 0.9])
    c = look[[int(rng.integers(len(look)))]]
    for _ in range(n - 1):
        d = ((look[:, None] - c[None]) ** 2).sum(2).min(1)
        c = np.vstack([c, look[rng.choice(len(look), p=d / d.sum())]])
    for _ in range(14):
        who = ((look[:, None] - c[None]) ** 2).sum(2).argmin(1)
        c = np.array([look[who == k].mean(0) if (who == k).any() else c[k] for k in range(n)])
    return c[who] / np.array([1.0, 1.25, 0.9])


def drawn(path, glow, halo):
    """The render as a sprite: light that spills, fewer pixels, more contrast, few colors, a dark line round it."""
    px = read(path)
    a = px[..., 3:]
    rgb = px[..., :3] * a
    light = np.clip(rgb.max(2) - 0.8, 0, 1) * np.clip((rgb.max(2) - rgb.min(2)) * 2.2, 0, 1)
    bloom = np.stack([blurred(rgb[..., k] * light, 9) for k in range(3)], 2)
    n = OVER
    small = lambda x: x.reshape(CELL, n, CELL, n, -1).mean((1, 3))
    a, rgb, bloom = small(a), small(rgb), small(bloom)
    inside = a[..., 0] > 0.42
    c = rgb / np.maximum(a, 1e-3)
    c = np.clip(c + bloom * 1.5, 0, 1)
    c = c * c * (3 - 2 * c) * 0.45 + c * 0.55
    grey = c.mean(2, keepdims=True)
    c = np.clip(grey + (c - grey) * 1.22, 0, 1) ** 0.88
    out = np.zeros((CELL, CELL, 4), np.float32)
    # What glows throws two steps of light on the air round it.
    air = blurred(small(light[..., None])[..., 0], 5) * halo
    g = [((glow >> s) & 255) / 255 for s in (16, 8, 0)]
    for least, alpha in ((0.035, 0.16), (0.1, 0.34)):
        out[air > least] = (*g, alpha)
    out[grown(inside, 2)] = (0.02, 0.02, 0.035, 1)
    out[inside, :3] = few(c[inside], 26)
    out[inside, 3] = 1
    return out


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    folder = next((a[8:] for a in args if a.startswith('--cells=')), os.path.join(tempfile.gettempdir(), 'lowbeam-powers'))
    os.makedirs(folder, exist_ok=True)
    named = [a for a in args if a in SPRITES]
    names = list(SPRITES)
    sheet = np.zeros((CELL * math.ceil(len(names) / COLS), CELL * COLS, 4), np.float32)
    for i, name in enumerate(names):
        path = os.path.join(folder, f'{name}.png')
        if name in named or not os.path.exists(path) or (not named and '--lay' not in args):
            shoot(name, path)
        y, x = i // COLS * CELL, i % COLS * CELL
        sheet[y:y + CELL, x:x + CELL] = drawn(path, SPRITES[name]['glow'], SPRITES[name]['halo'])
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    write(OUT, sheet)
    print('wrote', len(names), 'sprites', ', '.join(names))


if __name__ == '__main__':
    main()
