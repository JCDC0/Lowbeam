"""
The Kurogane police's cargo helicopter, which lowers police cars onto the road (P1-3): a tandem-rotor
transport in the line of the CH-47, in the same white over blue as heli.py. Run after kit.py.

Three models come out of one script: `heli_cargo` (the body, no rotors), `heli_cargo_rotor` (one
three-blade rotor around its hub at the origin; the game places it twice, turning opposite ways, the rear
one half a blade gap out of step) and `heli_sling` (the frame a police car hangs in, its origin on the
ground under the car's center). The nose faces +z, x is the model's left, y is up. The body's origin is on
the ground under its hook.

Fixed points, which src/police/carrier-view.js copies:
  MAST_FRONT  (0, 4.62, 5.3)     the front rotor's hub
  MAST_REAR   (0, 5.86, -5.5)    the rear rotor's hub, 1.24 m higher so the discs pass over each other
  HOOK        (0, 0.85, 0)       where the cables start
  LAMPS       (0.55, 0.76, 5.9) and (-0.55, 0.76, 5.9) landing lights, (0, 0.62, -2.6) lower beacon
  SLING_EYES  (0.95, 2.42, 2.2) (-0.95, 2.42, 2.2) (-0.95, 2.42, -2.2) (0.95, 2.42, -2.2)
"""

clear()

WHITE = mat('body', 0xe8ecef)
BLUE = mat('band', 0x1d4fa6)
BELLY = mat('belly', 0x5b636b)
GLASS = mat('glass', 0x1b2b3a)
DARK = mat('dark', 0x2a2d31)
METAL = mat('metal', 0x9aa0a4)
BLADE = mat('blade', 0x26292d)
TIP = mat('blade-tip', 0xd8a520)
STEEL = mat('sling', 0xd8a520)
STRAP = mat('strap', 0x3a3d42)
LAMP = mat('landing', 0xfff6e0, emissive=True)
RED = mat('nav-red', 0xff2a1a, emissive=True)
GREEN = mat('nav-green', 0x2aff6a, emissive=True)
BEACON = mat('beacon', 0xff3020, emissive=True)

MAST_FRONT = (0.0, 4.62, 5.3)
MAST_REAR = (0.0, 5.86, -5.5)
EYES = [(0.95, 2.42, 2.2), (-0.95, 2.42, 2.2), (-0.95, 2.42, -2.2), (0.95, 2.42, -2.2)]

# A box with cut corners: the transport's section, as (across, up) from -1 to 1, from the right side up.
SECTION = [(1, -0.62), (1, 0.1), (1, 0.66), (0.74, 1), (-0.74, 1), (-1, 0.66), (-1, 0.1), (-1, -0.62), (-0.74, -1), (0.74, -1)]


def hull(name, material, stations, keep, ends=(True, True)):
    """Skins SECTION through stations (z, bottom, top, half width); keep(zmid, up) picks the faces."""
    bm = bmesh.new()
    rings = []
    for (z, y0, y1, hw) in stations:
        yc = (y0 + y1) / 2
        hh = (y1 - y0) / 2
        rings.append([bm.verts.new(g2b(u * hw, yc + v * hh, z)) for u, v in SECTION])
    n = len(SECTION)
    for i in range(len(rings) - 1):
        zm = (stations[i][0] + stations[i + 1][0]) / 2
        for k in range(n):
            j = (k + 1) % n
            if keep(zm, (SECTION[k][1] + SECTION[j][1]) / 2):
                bm.faces.new([rings[i][k], rings[i][j], rings[i + 1][j], rings[i + 1][k]])
    for idx, on in ((0, ends[0]), (-1, ends[1])):
        if on:
            bm.faces.new(rings[idx])
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    # Every part of the skin faces away from the body's middle line.
    bm.normal_update()
    for f in bm.faces:
        c = f.calc_center_median()
        axis = Vector((0, max(-6.0, min(6.0, c.y)), 2.1))
        if f.normal.dot(c - axis) < 0:
            f.normal_flip()
    return _obj(name, bm, material)


def frustum(name, material, low, high):
    """A block between two level rectangles (x0, x1, z0, z1, y), for pylons and sponsons."""
    bm = bmesh.new()
    rings = []
    for (x0, x1, z0, z1, y) in (low, high):
        rings.append([bm.verts.new(g2b(x, y, z)) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new([rings[0][i], rings[0][j], rings[1][j], rings[1][i]])
    bm.faces.new(rings[1])
    bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


HULL = [
    (7.75, 1.45, 2.1, 0.55),
    (7.25, 1.1, 2.72, 1.0),
    (6.35, 0.92, 3.22, 1.26),
    (5.0, 0.88, 3.36, 1.32),
    (0.0, 0.88, 3.36, 1.32),
    (-4.9, 0.88, 3.36, 1.32),
    (-6.5, 1.5, 3.42, 1.28),
    (-7.75, 2.3, 3.46, 1.05),
]


def cockpit(z, up):
    return (z > 5.6 and 0.3 < up < 0.95) or (6.4 < z < 7.0 and up > 0.3)


def band(z, up):
    return not cockpit(z, up) and -0.4 < up < 0.35


def belly(z, up):
    return up < -0.4


hull('body-glass', GLASS, HULL, cockpit, (False, False))
hull('body-band', BLUE, HULL, band, (True, False))
hull('body-belly', BELLY, HULL, belly, (False, False))
hull('body-white', WHITE, HULL, lambda z, up: not cockpit(z, up) and not band(z, up) and not belly(z, up), (False, True))
# The frames of the windshield, so the nose does not read as one black patch.
for x in (-0.36, 0.36):
    a = (x - 0.05, 2.75, 7.27)
    b = (x + 0.05, 2.75, 7.27)
    poly(f'body-frame{x}', WHITE, [[a, b, (x + 0.05, 3.27, 6.33), (x - 0.05, 3.27, 6.33)]])

# The pylons: the front one low over the cockpit, the rear one tall like a fin.
frustum('body-pylon-front', WHITE, (-0.85, 0.85, 3.7, 6.5, 3.3), (-0.5, 0.5, 4.5, 6.0, 4.32))
frustum('body-pylon-rear', WHITE, (-0.8, 0.8, -7.7, -3.7, 3.36), (-0.36, 0.36, -6.9, -4.9, 5.5))
frustum('body-fin-band', BLUE, (-0.63, 0.63, -7.36, -4.24, 4.3), (-0.53, 0.53, -7.2, -4.48, 4.8))
box('body-spine', WHITE, 0, 3.36, 0, 0.9, 0.24, 7.6)
cylinder('body-mast-front', DARK, MAST_FRONT[0], 4.3, MAST_FRONT[2], 0.2, 0.32, 8)
cylinder('body-mast-rear', DARK, MAST_REAR[0], 5.48, MAST_REAR[2], 0.2, 0.38, 8)

for sx in (-1, 1):
    # Engines on the shoulders of the rear pylon.
    cylinder(f'body-engine{sx}', WHITE, sx * 1.12, 4.0, -4.3, 0.44, -2.3, 8, axis='z')
    cylinder(f'body-intake{sx}', DARK, sx * 1.12, 4.0, -4.28, 0.34, 0.06, 8, axis='z')
    cylinder(f'body-exhaust{sx}', DARK, sx * 1.12, 4.0, -6.58, 0.34, -0.3, 8, axis='z')
    # Fuel sponsons along the belly, and the wheels under them.
    lo, hi = sorted((sx * 1.2, sx * 1.84))
    li, hl = sorted((sx * 1.2, sx * 1.72))
    frustum(f'body-sponson{sx}', BLUE, (lo, hi, -4.6, 3.9, 0.82), (li, hl, -4.3, 3.4, 1.72))
    for z in (3.1, -3.7):
        cylinder(f'body-wheel{sx}{z}', DARK, sx * 1.52 - 0.17, 0.42, z, 0.42, 0.34, 10, axis='x')
        box(f'body-leg{sx}{z}', METAL, sx * 1.52, 0.42, z, 0.14, 0.5, 0.16)
    # The cabin's round windows, kept as small squares.
    for z in (3.4, 1.7, 0.0, -1.7, -3.4):
        box(f'body-window{sx}{z}', GLASS, sx * 1.31, 2.42, z, 0.08, 0.46, 0.46)
    box(f'body-landing{sx}', LAMP, sx * 0.55, 0.76, 5.9, 0.42, 0.2, 0.42, bottom=True)
box('body-door', DARK, 1.31, 1.35, 4.6, 0.06, 1.75, 0.9)
box('body-ramp-line', DARK, 0, 1.55, -6.72, 1.9, 0.1, 0.2)
box('body-hook', METAL, 0, 0.72, 0, 0.36, 0.2, 0.36, bottom=True)
box('body-nav-l', RED, 1.9, 1.2, 0.4, 0.14, 0.2, 0.34)
box('body-nav-r', GREEN, -1.9, 1.2, 0.4, 0.14, 0.2, 0.34)
box('body-beacon-low', BEACON, 0, 0.62, -2.6, 0.4, 0.28, 0.4, bottom=True)
box('body-beacon-top', BEACON, 0, 5.5, -6.6, 0.24, 0.24, 0.3)

# One rotor around its hub: three blades 7 m long with yellow tips.
cylinder('rotor-hub', DARK, 0, -0.12, 0, 0.42, 0.26, 8)
for i in range(3):
    yaw = 2 * math.pi / 3 * i
    s = math.sin(yaw)
    c = math.cos(yaw)
    box(f'rotor-blade{i}', BLADE, s * 3.45, 0.0, c * 3.45, 0.62, 0.07, 6.2, yaw=yaw, bottom=True)
    box(f'rotor-tip{i}', TIP, s * 6.78, 0.0, c * 6.78, 0.62, 0.07, 0.45, yaw=yaw, bottom=True)

# The sling: a frame over the roof, four eyes for the cables, straps down to the wheels.
for sx in (-1, 1):
    box(f'sling-rail{sx}', STEEL, sx * 1.03, 2.12, 0, 0.14, 0.16, 5.0, bottom=True)
for z in (-2.2, 0.0, 2.2):
    box(f'sling-cross{z}', STEEL, 0, 2.14, z, 1.92, 0.12, 0.14, bottom=True)
for i, (x, y, z) in enumerate(EYES):
    box(f'sling-eye{i}', STRAP, x, 2.26, z, 0.12, y - 2.26, 0.2)
for sx in (-1, 1):
    for z in (-1.4, 1.4):
        box(f'sling-strap{sx}{z}', STRAP, sx * 1.06, 0.12, z, 0.05, 2.02, 0.16)
        box(f'sling-cradle{sx}{z}', STRAP, sx * 1.0, 0.1, z, 0.16, 0.06, 0.6, bottom=True)

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models') if '__file__' in globals() else r'C:/GitHub/Lowbeam/assets/models'
result = [
    export('heli_cargo', os.path.join(OUT, 'heli_cargo.json'), only=lambda n: n.startswith('body-')),
    export('heli_cargo_rotor', os.path.join(OUT, 'heli_cargo_rotor.json'), only=lambda n: n.startswith('rotor-')),
    export('heli_sling', os.path.join(OUT, 'heli_sling.json'), only=lambda n: n.startswith('sling-')),
]
