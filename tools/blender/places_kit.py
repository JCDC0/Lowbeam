"""
What the scripts of the garages, the hideouts, the hiding spots and the spike strip share: kit.py, a
frame that can be moved and turned, a palette, and the furniture that stands in more than one of
them. Each script runs by itself, with no Blender window open:

  blender --background --factory-startup --python tools/blender/garage.py -- [--preview DIR] [name ...]

A material whose name starts with `in-` belongs to the interior: the game draws those only when the
lot is within 160 m (`INTERIOR_DRAW` in src/world/build-lots.js). Inside `with interior():` the
palette's materials are made that way. A collider with `sight` hides a car from the police and does
not touch one: its y1 lies under the ground.
"""

import contextlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'kit.py'), encoding='utf-8').read(), 'kit.py', 'exec'))
OUT = os.path.join(HERE, '..', '..', 'assets', 'models')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
ONLY = [a for i, a in enumerate(ARGS) if a != '--preview' and (i == 0 or ARGS[i - 1] != '--preview')]
clear()

_FRAME = [0.0, 0.0, 0.0, 0.0]
_INSIDE = [False]
_g2b, _collider, _light = g2b, collider, light


def place(x, y, z):
    """A point of the current frame in the model's."""
    fx, fy, fz, yaw = _FRAME
    c, s = math.cos(yaw), math.sin(yaw)
    return fx + x * c + z * s, fy + y, fz - x * s + z * c


def g2b(x, y, z):
    return _g2b(*place(x, y, z))


def collider(cx, cz, w, d, y0=0.0, y1=10.0, yaw=0.0, sight=None):
    x, y, z = place(cx, 0, cz)
    return _collider(x, z, w, d, y + y0, y + y1, yaw + _FRAME[3], sight)


def light(x, y, z, color, rng, spot=0, flicker=False):
    return _light(*place(x, y, z), color, rng, spot, flicker)


@contextlib.contextmanager
def at(x, z, yaw=0.0, y=0.0):
    """Everything made inside stands at (x, z) of the frame around it, turned by yaw."""
    old = list(_FRAME)
    _FRAME[:] = [*place(x, y, z), old[3] + yaw]
    yield
    _FRAME[:] = old


@contextlib.contextmanager
def interior():
    old = _INSIDE[0]
    _INSIDE[0] = True
    yield
    _INSIDE[0] = old


def paint(color, tex='', glow=False, tile=4.0, name=None):
    """A material by its color, of the interior or the shell as the case may be."""
    key = ('in-' if _INSIDE[0] else '') + (name or f"{tex or ('glow' if glow else 'flat')}-{color:06x}")
    return mat(key, color, tex, glow, tile)


def picture(name, eye, look, lens=32):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 1000, 600
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.location = _g2b(*eye)
    cam.data.lens = lens
    cam.data.clip_end = 2000
    cam.rotation_euler = (_g2b(*look) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(PREVIEW, name + '.png')
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def save(name, eye=(-20, 14, 28), look=(0, 2, 0), more=()):
    """Writes the scene as a model and empties it; `more` are further cameras for the preview, (eye, look) each."""
    if not ONLY or name in ONLY:
        r = export(name, os.path.join(OUT, name + '.json'))
        print(name, r['verts'] // 3, 'triangles', r['materials'], 'materials', r['colliders'], 'colliders', r['lights'], 'lights')
        if PREVIEW:
            picture(name, eye, look)
            for i, (e, l) in enumerate(more):
                picture(f'{name}-{i + 1}', e, l, 20)
    clear()


def sheet(name, material, x0, z0, x1, z1, y):
    """A flat piece of floor, seen from above."""
    poly(name, material, [[(x0, y, z1), (x1, y, z1), (x1, y, z0), (x0, y, z0)]])


def board(name, material, cx, cy, cz, w, h, yaw=0.0):
    """An upright picture, w by h round its middle, facing yaw (0 is +z)."""
    c, s = math.cos(yaw), math.sin(yaw)
    p = lambda u, v: (cx + u * c, cy + v, cz - u * s)
    poly(name, material, [[p(-w / 2, -h / 2), p(w / 2, -h / 2), p(w / 2, h / 2), p(-w / 2, h / 2)]])


def spot_of(name, material, x, z, r, y=0.07, sides=7, seed=0):
    """A stain on the floor."""
    pts = [(x + r * (0.7 + 0.3 * math.sin(seed + k * 2.4)) * math.cos(-2 * math.pi * k / sides), y, z + r * (0.7 + 0.3 * math.sin(seed + k * 2.4)) * math.sin(-2 * math.pi * k / sides)) for k in range(sides)]
    poly(name, material, [pts])


def tires(x, z, n=4, r=0.34):
    for i in range(n):
        with at(x + 0.03 * ((i * 7) % 3 - 1), z + 0.03 * ((i * 5) % 3 - 1), y=i * 0.25):
            lathe('tire', paint(0x17181a), 0, 0, [(r * 0.86, 0), (r, 0.06), (r, 0.18), (r * 0.86, 0.24)], 8)
            if i == n - 1:
                lathe('tire-top', paint(0x202225), 0, 0, [(r * 0.86, 0.24), (r * 0.5, 0.2)], 8)


def wheel_rack(length, rows=2):
    """Tires standing in a rack along x."""
    steel = paint(0x5c6470)
    for x in (-length / 2, length / 2):
        for z in (-0.3, 0.3):
            box('rack-post', steel, x, 0, z, 0.07, 0.4 + rows * 0.95, 0.07)
    for r in range(rows):
        y = 0.25 + r * 0.95
        for z in (-0.22, 0.22):
            box('rack-rail', steel, 0, y, z, length, 0.06, 0.06)
        n = int(length / 0.42)
        for i in range(n):
            x = -length / 2 + 0.28 + i * 0.42
            if (i * 5 + r * 3) % 7 == 0:
                continue
            cylinder('rack-tire', paint(0x17181a), x, y + 0.36, 0, 0.33, 0.24, 8, axis='x')
            cylinder('rack-rim', paint([0xb8bec6, 0xc8a040, 0xd8dcde][(i + r) % 3]), x + 0.24, y + 0.36, 0, 0.19, 0.012, 6, axis='x')


def drum(x, z, color=0x2f5f8a, y=0.0):
    cylinder('drum', paint(color), x, y, z, 0.29, 0.88, 8)
    cylinder('drum-band', paint(0xb8b4a8), x, y + 0.42, z, 0.3, 0.05, 8, top=False)


def crate(x, z, s=0.8, yaw=0.0, y=0.0, color=0x8a6b42):
    box('crate', paint(color), x, y, z, s, s * 0.8, s, yaw)
    box('crate-lid', paint(0x6a5032), x, y + s * 0.8, z, s * 1.05, 0.05, s * 1.05, yaw)


def chest(x, z, yaw=0.0, color=0xc4281e, h=1.25, w=1.1):
    """A tool chest on wheels, its drawers to +z."""
    with at(x, z, yaw):
        box('chest', paint(color), 0, 0.12, 0, w, h - 0.12, 0.5)
        box('chest-foot', paint(0x18191b), 0, 0, 0, w * 0.9, 0.12, 0.42)
        n = 5
        for i in range(n):
            y = 0.2 + i * (h - 0.28) / n
            box('drawer', paint(0xc9ced4), 0, y + 0.1, 0.255, w * 0.86, 0.035, 0.03)
        box('chest-mat', paint(0x222427), 0, h, 0, w, 0.03, 0.5)
        box('chest-tool', paint(0xd8b020), -0.2, h + 0.03, 0, 0.36, 0.14, 0.18, 0.4)


def tool_wall(x, y, z, w, h, yaw=0.0):
    """A pegboard with the shapes of its tools, facing +z."""
    with at(x, z, yaw):
        box('pegboard', paint(0x2a3a48), 0, y, 0, w, h, 0.06)
        n = int(w / 0.34)
        for r in range(2):
            for i in range(n):
                k = (i * 7 + r * 11) % 5
                px = -w / 2 + 0.25 + i * (w - 0.5) / max(1, n - 1)
                py = y + h * (0.3 + 0.42 * r)
                c = paint([0xc9ced4, 0xd8b020, 0xc4281e, 0xc9ced4, 0xe0e4e6][k])
                box('tool', c, px, py - 0.18, 0.05, 0.06, [0.36, 0.28, 0.4, 0.22, 0.32][k], 0.03)
                if k in (0, 2, 4):
                    box('tool-head', c, px, py + [0.18, 0, 0.2, 0, 0.12][k] - 0.03, 0.05, 0.16, 0.08, 0.04)


def workbench(x, z, w=2.4, yaw=0.0):
    with at(x, z, yaw):
        box('bench', paint(0x7a5a36), 0, 0.82, 0, w, 0.08, 0.75)
        for px in (-w / 2 + 0.08, w / 2 - 0.08):
            box('bench-leg', paint(0x3c4046), px, 0, 0, 0.1, 0.82, 0.65)
        box('bench-shelf', paint(0x3c4046), 0, 0.3, 0, w - 0.2, 0.05, 0.6)
        box('vise', paint(0x2f6fb0), w * 0.32, 0.9, 0.15, 0.2, 0.2, 0.32)
        box('gearbox', paint(0x9aa0a6), -w * 0.12, 0.9, 0, 0.5, 0.3, 0.32, 0.3)
        box('tin', paint(0xd84a20), -w * 0.38, 0.9, -0.1, 0.16, 0.22, 0.16)
        box('box-low', paint(0x9a8a60), 0.3, 0.35, 0, 0.6, 0.3, 0.4)


def engine(x, z, yaw=0.0, stand=True):
    """A straight engine with its head cover, on a stand."""
    with at(x, z, yaw):
        y = 0.72 if stand else 0.0
        if stand:
            for px in (-0.32, 0.32):
                box('stand-foot', paint(0xd87a18), px, 0.04, 0, 0.08, 0.08, 0.95)
            box('stand-post', paint(0xd87a18), 0, 0.08, -0.42, 0.12, 1.0, 0.1)
            box('stand-bar', paint(0xd87a18), 0, 0.06, -0.42, 0.7, 0.08, 0.08)
        box('block', paint(0x8c9298), 0, y, 0, 0.42, 0.4, 0.7)
        box('sump', paint(0x2c2f33), 0, y - 0.14, 0, 0.32, 0.14, 0.5)
        box('head', paint(0xb03020), 0, y + 0.4, 0, 0.32, 0.14, 0.66)
        cylinder('pulley', paint(0x1c1d20), 0, y + 0.14, 0.35, 0.15, 0.07, 8, axis='z')
        for k in range(4):
            box('runner', paint(0xc9ced4), 0.27, y + 0.3, -0.24 + k * 0.16, 0.16, 0.07, 0.07)
        cylinder('turbo', paint(0xa89060), -0.3, y + 0.24, 0.1, 0.13, 0.16, 8, axis='z')


CAR = [(-2.12, 0.62, 0.72), (-1.95, 0.42, 0.98), (-1.2, 0.3, 1.0), (1.2, 0.3, 0.9), (1.9, 0.36, 0.78), (2.14, 0.5, 0.66)]
CABIN = [(-1.75, 0.98), (-1.05, 1.36), (0.2, 1.38), (1.0, 0.9)]


def car_shell(color, wheels='rims', doors=True, hood=True):
    """A plain sports coupe along z, nose to +z, 4.3 by 1.7 m, on its wheels, on stands or bare."""
    body = paint(color)
    dark = paint(0x141517)
    hw = 0.84
    side = [(z, lo) for z, lo, hi in CAR] + [(z, hi) for z, lo, hi in reversed(CAR)]
    for s in (-1, 1):
        shell('car-side', body, [[(s * hw, y, z) for z, y in side]], (0, 0.6, 0))
    for (z0, l0, h0), (z1, l1, h1) in zip(CAR, CAR[1:]):
        bare = not hood and z0 >= 1.2
        shell('car-top', dark if bare else body, [[(-hw, h0 - (0.3 if bare else 0), z0), (hw, h0 - (0.3 if bare else 0), z0), (hw, h1 - (0.2 if bare else 0), z1), (-hw, h1 - (0.2 if bare else 0), z1)]], (0, 0, 0))
        shell('car-floor', dark, [[(-hw, l0, z0), (hw, l0, z0), (hw, l1, z1), (-hw, l1, z1)]], (0, 2, 0))
    for (z, lo, hi), sgn in ((CAR[0], -1), (CAR[-1], 1)):
        shell('car-end', body, [[(-hw, lo, z), (hw, lo, z), (hw, hi, z), (-hw, hi, z)]], (0, 0.6, 0))
        box('car-lamp', paint(0xe8ecec if sgn > 0 else 0x9a1812), -0.56, 0.62 if sgn > 0 else 0.76, z, 0.42, 0.11, 0.05)
        box('car-lamp', paint(0xe8ecec if sgn > 0 else 0x9a1812), 0.56, 0.62 if sgn > 0 else 0.76, z, 0.42, 0.11, 0.05)
    glass = paint(0x1c2830)
    cw = 0.66
    for i, ((z0, y0), (z1, y1)) in enumerate(zip(CABIN, CABIN[1:])):
        w0, w1 = (cw + 0.1 if i == 0 else cw), (cw + 0.1 if i == 2 else cw)
        shell('car-roof', body if i == 1 else glass, [[(-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1)]], (0, 0, 0))
    for s in (-1, 1):
        shell('car-window', glass if doors else dark, [[(s * (cw + 0.1), CABIN[0][1], CABIN[0][0]), (s * cw, CABIN[1][1], CABIN[1][0]), (s * cw, CABIN[2][1], CABIN[2][0]), (s * (cw + 0.1), CABIN[3][1], CABIN[3][0])]], (0, 1, 0))
        if not doors:
            shell('car-door-hole', dark, [[(s * (hw + 0.01), 0.42, -0.55), (s * (hw + 0.01), 0.42, 0.75), (s * (hw + 0.01), 0.88, 0.7), (s * (hw + 0.01), 0.94, -0.55)]], (0, 0.6, 0))
        for z in (-1.3, 1.32):
            cylinder('car-arch', dark, s * (hw - 0.02), 0.34, z, 0.37, s * 0.035, 9, axis='x')
            if wheels == 'rims':
                cylinder('car-wheel', paint(0x17181a), s * (hw - 0.2), 0.31, z, 0.31, s * 0.24, 9, axis='x')
                cylinder('car-rim', paint(0xc8a040), s * (hw + 0.04), 0.31, z, 0.19, s * 0.02, 6, axis='x')
            elif wheels == 'stands':
                box('axle-stand', paint(0xc4281e), s * 0.6, 0, z, 0.2, 0.34, 0.2)


def covered_car(color=0x8c8f86):
    """A car under a sheet, along z."""
    sheet_ = paint(color)
    fold = paint(0x74776f)
    st = [(-2.3, 0.05, 0.9), (-2.15, 0.94, 0.92), (-1.7, 1.02, 0.94), (-0.95, 1.4, 0.72), (0.25, 1.42, 0.72), (1.05, 0.96, 0.94), (2.05, 0.8, 0.92), (2.25, 0.05, 0.9)]
    for i, ((z0, y0, w0), (z1, y1, w1)) in enumerate(zip(st, st[1:])):
        shell('sheet-top', sheet_, [[(-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1)]], (0, 0, 0))
        if 0 < i < 6:
            for s in (-1, 1):
                shell('sheet-side', fold if i % 2 else sheet_, [[(s * w0, y0, z0), (s * w1, y1, z1), (s * 1.02, 0.04, z1), (s * (1.0 if i % 2 else 0.95), 0.04, z0)]], (0, 0.6, 0))


def motorbike(x, z, yaw=0.0, color=0x1f6fc0):
    with at(x, z, yaw):
        for wz in (-0.68, 0.7):
            cylinder('bike-wheel', paint(0x17181a), -0.06, 0.31, wz, 0.31, 0.12, 10, axis='x')
            cylinder('bike-rim', paint(0xc9ced4), 0.06, 0.31, wz, 0.17, 0.012, 6, axis='x')
            cylinder('bike-rim', paint(0xc9ced4), -0.06, 0.31, wz, 0.17, -0.012, 6, axis='x')
        box('bike-engine', paint(0x8c9298), 0, 0.26, 0, 0.3, 0.36, 0.44)
        beam('bike-fork', paint(0xc9ced4), (0, 0.34, 0.7), (0, 0.98, 0.42), 0.16, 0.05)
        loft('bike-tank', paint(color), [(-0.12, 0.78, 0.1, 0.09), (0.15, 0.86, 0.17, 0.14), (0.42, 0.82, 0.12, 0.12)], 6)
        beam('bike-seat', paint(0x17181a), (0, 0.8, -0.1), (0, 0.86, -0.72), 0.24, 0.09)
        beam('bike-tail', paint(color), (0, 0.76, -0.3), (0, 0.9, -0.95), 0.18, 0.09)
        beam('bike-bar', paint(0x2c2f33), (-0.36, 1.02, 0.36), (0.36, 1.02, 0.36), 0.045)
        cylinder('bike-pipe', paint(0xc9ced4), 0.2, 0.3, -0.1, 0.06, -0.8, 6, axis='z')


def sofa(x, z, yaw=0.0, color=0x6a2c26, w=1.9):
    """Its seat to +z."""
    with at(x, z, yaw):
        m = paint(color)
        box('sofa-seat', m, 0, 0.12, 0.05, w, 0.32, 0.75)
        box('sofa-back', m, 0, 0.12, -0.36, w, 0.78, 0.22)
        for s in (-1, 1):
            box('sofa-arm', m, s * (w / 2 + 0.08), 0.1, 0, 0.2, 0.55, 0.85)
        box('sofa-pillow', paint(0xc8a050), -w * 0.25, 0.44, -0.12, 0.4, 0.34, 0.14, 0.15)


def vending(x, z, yaw=0.0, color=0xc4281e):
    """A drinks machine, its front to +z, lit."""
    with at(x, z, yaw):
        box('vend', paint(color), 0, 0, 0, 1.0, 1.85, 0.72)
        board('vend-face', paint(0xdff0ff, glow=True), 0, 1.22, 0.37, 0.86, 1.0)
        for r in range(3):
            for i in range(5):
                box('can', paint([0xc4281e, 0x2a66b0, 0x2f8a48, 0xd8a020][(i + r * 2) % 4]), -0.32 + i * 0.16, 0.8 + r * 0.32, 0.38, 0.09, 0.2, 0.03)
        board('vend-slot', paint(0x141517), 0, 0.3, 0.37, 0.7, 0.24)


def poster(x, y, z, yaw=0.0, k=0, w=0.62, h=0.88):
    """A race poster, a girlie-free one: a sky, a car's shape and a strip of type."""
    bg = [0xd84a20, 0x1f4f90, 0xe8c040, 0x20242a, 0xb02860, 0x2f8a78][k % 6]
    with at(x, z, yaw):
        board('poster', paint(bg), 0, y, 0.012, w, h)
        board('poster-sun', paint(0xf0e8d0), 0.08, y + h * 0.18, 0.018, w * 0.4, h * 0.22)
        board('poster-car', paint(0x15171a if k % 2 else 0xe4e8ea), 0, y - h * 0.08, 0.02, w * 0.8, h * 0.14)
        board('poster-type', paint(0xf4f4ee), 0, y - h * 0.36, 0.018, w * 0.8, h * 0.1)


def calendar(x, y, z, yaw=0.0):
    with at(x, z, yaw):
        board('calendar', paint(0xf0eee6), 0, y, 0.012, 0.5, 0.7)
        board('calendar-photo', paint(0x3a78a8), 0, y + 0.16, 0.018, 0.44, 0.3)
        for r in range(3):
            board('calendar-week', paint(0x8a8c90), 0, y - 0.08 - r * 0.09, 0.018, 0.42, 0.03)
        board('calendar-day', paint(0xc4281e), 0.12, y - 0.17, 0.02, 0.06, 0.05)


def tube_lamp(x, y, z, length=1.4, along='x', color=0xfff2d8):
    """A shaded tube hanging from the ceiling."""
    w, d = (length, 0.16) if along == 'x' else (0.16, length)
    box('tube', paint(color, glow=True), x, y, z, w, 0.06, d, bottom=True)
    box('tube-shade', paint(0x3c4046), x, y + 0.06, z, w + 0.12, 0.07, d + 0.16)


def cable(points, r=0.035, color=0x141517):
    for a, b in zip(points, points[1:]):
        beam('cable', paint(color), a, b, r, ends=False)


def neon(points, color, w=0.07, closed=False):
    """A glass tube bent through the points."""
    m = paint(color, glow=True)
    for a, b in zip(points, points[1:] + (points[:1] if closed else [])):
        beam('neon', m, a, b, w)


def shade_lamp(x, z, y=3.46, top=6.6, r=0.42, color=0xffc46a):
    """A bulb under a tin shade, on its cable."""
    cable([(x, top, z), (x, y + 0.29, z)], 0.025)
    lathe('shade', paint(0x2f4a3c), x, z, [(r, y + 0.04), (r * 0.24, y + 0.32)], 8)
    box('shade-bulb', paint(color, glow=True), x, y, z, r * 0.48, 0.1, r * 0.48, bottom=True)


def pennants(a, b, n=9, sag=0.4, colors=(0xd84a20, 0xf0e8d0, 0x2a66b0)):
    """A string of small flags from a to b."""
    p = [tuple(a[i] + (b[i] - a[i]) * k / n - (sag * math.sin(math.pi * k / n) if i == 1 else 0) for i in range(3)) for k in range(n + 1)]
    cable(p, 0.014, 0xc9ced4)
    for k in range(n):
        q = [tuple(p[k][i] + (p[k + 1][i] - p[k][i]) * t for i in range(3)) for t in (0.15, 0.85)]
        poly('pennant', paint(colors[k % len(colors)]), [[q[0], ((q[0][0] + q[1][0]) / 2, q[0][1] - 0.34, (q[0][2] + q[1][2]) / 2), q[1]]])


def skid(cx, cz, r, a0, a1, w=0.2, y=0.07, n=14):
    """The mark of a tire round a bend, from angle a0 to a1."""
    p = lambda k, q: (cx + q * math.cos(a0 + (a1 - a0) * k / n), y, cz + q * math.sin(a0 + (a1 - a0) * k / n))
    shell('skid', paint(0x2e2f31), [[p(k, r), p(k + 1, r), p(k + 1, r + w), p(k, r + w)] for k in range(n)], (cx, -50, cz))


def wall_shelf(x, y, z, w=1.6, yaw=0.0, seed=0):
    """A board on brackets with tins and boxes on it, its back to the wall at z."""
    with at(x, z, yaw):
        box('shelf', paint(0x6a5032), 0, y, 0.13, w, 0.04, 0.26, bottom=True)
        for s in (-1, 1):
            beam('shelf-arm', paint(0x3c4046), (s * w * 0.4, y - 0.2, 0.01), (s * w * 0.4, y, 0.22), 0.03)
        n = int(w / 0.23)
        for i in range(n):
            k = (i * 5 + seed) % 7
            if k == 3:
                continue
            box('tin', paint([0xc4281e, 0xd8a020, 0x9aa0a6, 0, 0x2a66b0, 0xe4e0d4, 0x3a6a40][k]), -w / 2 + 0.15 + i * 0.23, y + 0.04, 0.12, 0.13 + 0.03 * (k % 2), 0.14 + 0.05 * (k % 3), 0.14)
