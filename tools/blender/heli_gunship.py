"""
The police gunship of the highest heats (P38-1, Part D): two rotors one over the other, twin tails, a broad black
body with a red line, a gun ball under the nose, and on each wing a pod of four EMP missiles and a pair of mine racks.
Beside the slim white hunter it has to look like what comes when the police stop asking.

  blender --background --factory-startup --python tools/blender/heli_gunship.py

`-- --preview DIR` also renders it from four sides into DIR. Three models come out: `heli_gunship` (the body),
`heli_gunship_rotor` (the lower rotor) and `heli_gunship_upper` (the upper one, which turns the other way), both
around their hub at the origin, spinning about y. The nose faces +z, x is its left, the wheels stand on y 0.

Fixed points, in the frame HELI_PARTS uses:
  MAST   (0, 3.62, 0.0)              the lower rotor's hub
  UPPER  (0, 4.58, 0.0)              the upper rotor's hub
  LIGHT  (0, 0.52, 4.3)              the gun ball's lamp, where the searchlight starts
  RACKS  (1.5, 0.95, 0.0) and (-1.5, 0.95, 0.0)     where a mine falls from
  PODS   (2.62, 1.26, 1.25) and (-2.62, 1.26, 1.25)   the mouth of each pod, where a missile leaves
  ROLL   (0, 0.62, -1.2)             the drum the spike strip comes off
"""

import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'kit.py'), encoding='utf-8').read(), 'kit.py', 'exec'))
exec(compile(open(os.path.join(HERE, 'heli_kit.py'), encoding='utf-8').read(), 'heli_kit.py', 'exec'))

clear()

HULL = mat('body', 0x262b33)
PLATE = mat('plate', 0x3b424d)
BELLY = mat('belly', 0x171a1f)
TRIM = mat('trim', 0xb3141c)
GLASS = mat('glass', 0x3a1a10)
DARK = mat('dark', 0x101216)
METAL = mat('metal', 0x7d858e)
BLADE = mat('blade', 0x1b1e22)
TIP = mat('blade-tip', 0xd02020)
GOLD = mat('crest', 0xe2b23a)
MINE = mat('mine', 0x4b5560)
MISSILE = mat('missile', 0xc9ced4)
LAMP = mat('searchlight', 0xfff6e0, emissive=True)
EYE = mat('eye', 0xff2a18, emissive=True)
RED = mat('strobe-red', 0xff2418, emissive=True)
BLUE = mat('strobe-blue', 0x2a5cff, emissive=True)
CYAN = mat('emp-tip', 0x38e1ff, emissive=True)
AMBER = mat('mine-light', 0xff5a20, emissive=True)
HOT = mat('pipe-glow', 0xff7a2a, emissive=True)

MAST = (0.0, 3.62, 0.0)
UPPER = (0.0, 4.58, 0.0)

# The hull: a chin that juts out, shoulders as wide as a car, a short deep boom.
BODY = [
    (5.30, 1.34, 0.05, 0.05, 0.05, 2.0),
    (5.05, 1.34, 0.34, 0.24, 0.34, 2.6),
    (4.30, 1.42, 0.58, 0.40, 0.58, 3.0),
    (3.00, 1.56, 0.76, 0.56, 0.78, 3.3),
    (1.20, 1.66, 0.92, 0.80, 0.90, 3.4),
    (-0.80, 1.72, 0.94, 0.90, 0.92, 3.3),
    (-2.30, 1.86, 0.72, 0.74, 0.70, 3.0),
    (-3.60, 2.06, 0.46, 0.50, 0.46, 2.8),
    (-5.20, 2.26, 0.32, 0.32, 0.30, 2.6),
    (-6.30, 2.36, 0.22, 0.22, 0.22, 2.4),
]
hull = skin(BODY, 20)


def line(z):
    """The red line: level along the cabin, up the boom."""
    return 1.36 if z > -1.0 else 1.36 + (-1.0 - z) * 0.17


for n in ((0, 1.36, -1.0), (0, 1.44, -1.0)):
    cut(hull, n, (0, 1, 0))
    cut(hull, n, (0, 1, 0.17))
for z in (4.72, -1.0, -4.9, -5.25):
    cut(hull, (0, 0, z), (0, 0, 1))
cut(hull, (0, 0.98, 0), (0, 1, 0))


def livery(x, y, z):
    if z > 4.72:
        return DARK
    if -5.25 < z < -4.9:
        return GOLD
    if line(z) < y < line(z) + 0.08:
        return TRIM
    return BELLY if y < line(z) else HULL


paint('body-hull', hull, livery)

# Armor plates that stand off the flanks, each with its edge cut back.
for sx in (-1, 1):
    for i, (z0, z1, y0, y1, x) in enumerate(((3.9, 2.6, 0.95, 1.95, 0.70), (2.35, 0.75, 0.9, 2.2, 0.86), (-1.1, -2.6, 1.1, 2.3, 0.80))):
        c = 0.18
        slab(f'body-plate{sx}{i}', PLATE, [(z0 - c, y1), (z0, y1 - c), (z0 - 0.05, y0 + c), (z0 - c, y0), (z1 + c, y0), (z1, y0 + c), (z1 + 0.05, y1 - c), (z1 + c, y1)], 'x', sx * (x - 0.05), sx * (x + 0.09), 0.9)

# The canopy: two seats side by side under flat panes, a heavy frame between them, amber glass.
canopy = skin([(4.62, 1.72, 0.30, 0.10, 0.3, 2.6), (4.10, 1.78, 0.52, 0.46, 0.4, 3.0), (3.20, 1.86, 0.66, 0.84, 0.4, 3.2), (2.30, 1.92, 0.68, 0.90, 0.4, 3.2), (1.62, 1.92, 0.66, 0.82, 0.4, 3.2)], 14)
BARS = (3.62, 2.62)
for z in BARS:
    cut(canopy, (0, 0, z + 0.06), (0, 0, 1))
    cut(canopy, (0, 0, z - 0.06), (0, 0, 1))
for x in (-0.07, 0.07):
    cut(canopy, (x, 0, 0), (1, 0, 0))
cut(canopy, (0, 2.04, 0), (0, 1, 0))
cut(canopy, (0, 0, 1.78), (0, 0, 1))
paint('body-canopy', canopy, lambda x, y, z: HULL if y < 2.04 or z < 1.78 or abs(x) < 0.07 or any(abs(z - b) < 0.06 for b in BARS) else GLASS)

# The engines: two long boxes on the shoulders, a mouth with a grille in front and a glowing pipe turned out behind.
paint('body-deck', skin([(1.55, 2.5, 0.34, 0.24, 0.3, 3.0), (0.9, 2.55, 0.42, 0.62, 0.4, 3.2), (-0.9, 2.55, 0.42, 0.66, 0.4, 3.2), (-2.1, 2.45, 0.32, 0.44, 0.4, 3.0), (-3.1, 2.4, 0.12, 0.12, 0.2, 2.4)], 14), lambda x, y, z: HULL)
for sx in (-1, 1):
    paint(f'body-engine{sx}', skin([(1.10, 2.62, 0.34, 0.30, 0.30, 3.4), (0.90, 2.62, 0.38, 0.36, 0.34, 3.6), (-1.10, 2.62, 0.38, 0.34, 0.34, 3.6), (-1.90, 2.60, 0.27, 0.24, 0.26, 3.0)], 12, 2, sx * 0.78), lambda x, y, z: DARK if z > 0.95 else PLATE if y > 2.86 else HULL)
    box(f'body-mouth{sx}', DARK, sx * 0.78, 2.40, 1.08, 0.5, 0.44, 0.08, bottom=True)
    for k in range(4):
        box(f'body-grille{sx}{k}', METAL, sx * 0.78, 2.46 + k * 0.1, 1.13, 0.5, 0.03, 0.05, bottom=True)
    tube(f'body-pipe{sx}', DARK, [(sx * 0.80, 2.62, -1.7), (sx * 0.92, 2.68, -2.1), (sx * 1.20, 2.78, -2.4)], 0.23, 10)
    tube(f'body-glow{sx}', HOT, [(sx * 1.18, 2.775, -2.385), (sx * 1.225, 2.79, -2.425)], 0.17, 10)
cylinder('body-mast', DARK, 0, 3.0, 0, 0.17, 1.66, 12)
cylinder('body-mastcollar', METAL, 0, 3.24, 0, 0.27, 0.16, 12)
cylinder('body-mastcollar2', METAL, 0, 4.12, 0, 0.24, 0.16, 12)

# The wings: thick, drooping, with the racks inside and the missile pods outside, and a plate at the tip.
for sx in (-1, 1):
    wing = [(sx * 0.7, 0.98), (sx * 3.05, 0.62), (sx * 3.05, -0.42), (sx * 0.7, -0.86)]
    slab(f'body-wing{sx}', HULL, wing, 'y', 1.72, 1.84, 0.9)
    slab(f'body-wing-low{sx}', BELLY, wing, 'y', 1.72, 1.61, 0.84)
    slab(f'body-wing-edge{sx}', TRIM, [(sx * 0.7, 1.02), (sx * 3.05, 0.66), (sx * 3.05, 0.58), (sx * 0.7, 0.92)], 'y', 1.68, 1.76)
    slab(f'body-tip{sx}', HULL, [(0.95, 1.56), (0.7, 1.95), (-0.5, 2.2), (-0.78, 2.12), (-0.6, 1.5)], 'x', sx * 3.02, sx * 3.12, 0.9)
    box(f'body-pylon{sx}', DARK, sx * 1.5, 1.4, 0.0, 0.14, 0.24, 0.9)
    box(f'body-pylon2{sx}', DARK, sx * 2.62, 1.52, 0.1, 0.14, 0.2, 1.1)
    # Two racks of mines under the inner pylon.
    for side in (-0.21, 0.21):
        box(f'body-rack{sx}{side}', BELLY, sx * 1.5 + side, 1.2, 0.0, 0.38, 0.1, 1.9, bottom=True)
        for i in range(5):
            z = 0.76 - i * 0.38
            cylinder(f'body-mine{sx}{side}{i}', MINE, sx * 1.5 + side, 1.2, z, 0.165, -0.17, 8)
            cylinder(f'body-minelamp{sx}{side}{i}', AMBER, sx * 1.5 + side, 1.04, z, 0.05, -0.03, 4)
    # The pod: an eight-sided box, four mouths, a missile in each with a glowing tip.
    pod = [(math.cos(math.radians(22.5 + 45 * k)) * 0.42, math.sin(math.radians(22.5 + 45 * k)) * 0.42) for k in range(8)]
    bm = bmesh.new()
    rings = [[bm.verts.new(g2b(sx * 2.62 + x * s, 1.26 + y * s, z)) for x, y in pod] for z, s in ((1.22, 0.94), (1.16, 1.0), (-0.86, 1.0), (-1.1, 0.72))]
    for a, b in zip(rings, rings[1:]):
        for k in range(8):
            bm.faces.new([a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]])
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    paint(f'body-pod{sx}', bm, lambda x, y, z: DARK if z > 1.2 else PLATE)
    for k, (x, y) in enumerate(((-0.17, 0.17), (0.17, 0.17), (-0.17, -0.17), (0.17, -0.17))):
        at = (sx * 2.62 + x, 1.26 + y)
        cylinder(f'body-tube{sx}{k}', METAL, at[0], at[1], 1.2, 0.145, 0.06, 12, axis='z')
        cylinder(f'body-hole{sx}{k}', DARK, at[0], at[1], 1.255, 0.12, 0.012, 12, axis='z')
        cylinder(f'body-missile{sx}{k}', MISSILE, at[0], at[1], 1.24, 0.08, 0.10, 10, axis='z')
        cylinder(f'body-emptip{sx}{k}', CYAN, at[0], at[1], 1.34, 0.05, 0.09, 8, axis='z')
    box(f'body-podband{sx}', TRIM, sx * 2.62, 1.255, 0.5, 0.86, 0.02, 0.16, bottom=True)

# Twin tails on a level plane, canted out.
slab('body-plane', HULL, [(-1.72, -6.35), (-1.72, -5.72), (-0.25, -5.25), (0.25, -5.25), (1.72, -5.72), (1.72, -6.35), (0, -6.5)], 'y', 2.34, 2.44, 0.95)
for sx in (-1, 1):
    pts = [(-5.45, 1.92), (-5.3, 2.4), (-6.0, 3.78), (-6.55, 3.92), (-6.72, 3.2), (-6.45, 2.0), (-6.2, 1.62)]
    bm = bmesh.new()
    mz, my = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    lean = lambda y: sx * (1.70 + (y - 2.4) * 0.16)
    edge = [bm.verts.new(g2b(lean(y), y, z)) for z, y in pts]
    for s in (-1, 1):
        inner = [bm.verts.new(g2b(lean(y) + s * 0.08, my + (y - my) * 0.74, mz + (z - mz) * 0.74)) for z, y in pts]
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            bm.faces.new([edge[i], edge[j], inner[j], inner[i]])
        bm.faces.new(inner)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cut(bm, (0, 3.42, 0), (0, 1, 0))
    paint(f'body-tail{sx}', bm, lambda x, y, z: TRIM if y > 3.42 else HULL)

# Under the chin: the gun ball with three barrels, a red eye and the searchlight; on the roof of the nose a camera.
paint('body-ball', skin([(4.72, 0.62, 0.05, 0.05, 0.05, 2), (4.62, 0.62, 0.22, 0.22, 0.22, 2), (4.3, 0.62, 0.34, 0.33, 0.32, 2), (3.98, 0.62, 0.22, 0.22, 0.22, 2), (3.88, 0.62, 0.05, 0.05, 0.05, 2)], 14, 1), lambda x, y, z: DARK)
cylinder('body-ballneck', DARK, 0, 0.74, 4.3, 0.24, 0.3, 12)
cylinder('body-lamp', LAMP, 0, 0.38, 4.3, 0.2, -0.06, 12)
cylinder('body-eye', EYE, 0.17, 0.72, 4.56, 0.07, 0.06, 10, axis='z')
for k in range(3):
    a = 2 * math.pi * k / 3
    tube(f'body-barrel{k}', METAL, [(-0.12 + 0.05 * math.cos(a), 0.60 + 0.05 * math.sin(a), 4.5), (-0.12 + 0.05 * math.cos(a), 0.60 + 0.05 * math.sin(a), 5.35)], 0.026, 6)
cylinder('body-muzzle', DARK, -0.12, 0.60, 5.24, 0.095, 0.08, 10, axis='z')
slab('body-wirecutter', METAL, [(4.2, 2.2), (3.86, 2.72), (3.76, 2.70), (3.9, 2.3)], 'x', -0.025, 0.025)

# The drum of the spike strip under the belly, between two arms.
cylinder('body-drum', METAL, -0.55, 0.62, -1.2, 0.27, 1.1, 14, axis='x')
for k in range(9):
    a = 2 * math.pi * k / 9
    box(f'body-spike{k}', TRIM, 0, 0.62 + math.sin(a) * 0.28, -1.2 + math.cos(a) * 0.28, 0.96, 0.05, 0.05)
for sx in (-1, 1):
    box(f'body-drumarm{sx}', DARK, sx * 0.62, 0.58, -1.2, 0.09, 0.42, 0.22, bottom=True)

# Wheels on bent legs.
for sx in (-1, 1):
    tube(f'body-leg{sx}', DARK, [(sx * 0.72, 1.0, 1.9), (sx * 1.12, 0.62, 1.95), (sx * 1.16, 0.3, 1.95)], 0.075, 8)
    cylinder(f'body-wheel{sx}', DARK, sx * 1.16 - 0.1, 0.3, 1.95, 0.3, 0.2, 14, axis='x')
    cylinder(f'body-rim{sx}', METAL, sx * 1.16 - 0.11, 0.3, 1.95, 0.14, 0.22, 10, axis='x')
tube('body-tailleg', DARK, [(0, 1.9, -4.5), (0, 1.0, -4.75), (0, 0.24, -4.8)], 0.06, 8)
cylinder('body-tailwheel', DARK, -0.07, 0.24, -4.8, 0.24, 0.14, 12, axis='x')

box('body-strobe-l', RED, 0.2, 3.24, -1.3, 0.26, 0.14, 0.4)
box('body-strobe-r', BLUE, -0.2, 3.24, -1.3, 0.26, 0.14, 0.4)
box('body-strobe-low-l', RED, 0.24, 0.70, 0.7, 0.26, 0.12, 0.36, bottom=True)
box('body-strobe-low-r', BLUE, -0.24, 0.70, 0.7, 0.26, 0.12, 0.36, bottom=True)

# Two rotors of three broad blades, swept at the tip; the upper one is the lower one's mirror image.
for part, hand in (('rotor', 1), ('upper', -1)):
    cylinder(f'{part}-hub', DARK, 0, -0.11, 0, 0.3, 0.24, 14)
    cylinder(f'{part}-cap', METAL, 0, 0.13, 0, 0.16, 0.1, 12)
    for i in range(3):
        a = 2 * math.pi * i / 3
        s, c = math.sin(a), math.cos(a)

        def at(r, across, y, s=s, c=c, hand=hand):
            return (s * r + c * across * hand, y, c * r - s * across * hand)

        tube(f'{part}-arm{i}', METAL, [at(0.2, 0, 0), at(1.0, 0, 0.03)], 0.075, 8)
        for name, m, rows in (
            ('blade', BLADE, [(0.8, -0.13, 0.16, 0.03), (1.3, -0.26, 0.24, 0.04), (5.1, -0.26, 0.24, 0.14)]),
            ('tip', TIP, [(5.1, -0.26, 0.24, 0.14), (5.45, -0.32, 0.14, 0.145), (5.8, -0.52, -0.22, 0.15)]),
        ):
            bm = bmesh.new()
            rings = [[bm.verts.new(g2b(*at(r, e, y + dy))) for e, dy in ((lead, 0.0), ((lead + trail) / 2, 0.036), (trail, 0.006), ((lead + trail) / 2, -0.026))] for r, trail, lead, y in rows]
            for p, q in zip(rings, rings[1:]):
                for k in range(4):
                    j = (k + 1) % 4
                    bm.faces.new([p[k], p[j], q[j], q[k]])
            bm.faces.new(rings[0])
            bm.faces.new(rings[-1])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            _obj(f'{part}-{name}{i}', bm, m)

OUT = os.path.join(HERE, '..', '..', 'assets', 'models')
for name, part in (('heli_gunship', 'body-'), ('heli_gunship_rotor', 'rotor-'), ('heli_gunship_upper', 'upper-')):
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
        elif ob.name.startswith('upper-'):
            ob.location = g2b(*UPPER)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 540
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.lens = 50
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, eye, look in (('front', (7, 3.6, 12.5), (0, 1.9, 0.4)), ('side', (16.5, 2.4, -0.6), (0, 2.4, -0.6)), ('rear', (-8, 5.6, -13.5), (0, 2.1, -1.2)), ('low', (4.4, -1.8, 9), (0, 1.8, 0.4))):
        cam.location = g2b(*eye)
        cam.rotation_euler = (g2b(*look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'gunship_{name}.png')
        bpy.ops.render.render(write_still=True)
