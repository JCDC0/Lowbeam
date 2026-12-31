"""
The landmarks of OKUYAMA and of the farmland (LANDMARKS in src/world/kuroshio/design.mjs), one model each, written to
assets/models/<name>.json. Placed by src/world/kuroshio/landmarks.js, drawn by src/world/build-landmarks.js: flat
colors and emissive lamps only, no textures.

  blender --background --factory-startup --python tools/blender/okuyama_landmarks.py -- [--preview DIR] [name ...]

- oku_ryokan: a three-storey hot spring inn with a bath house and an open-air bath, its door to +z
- oku_station: a ropeway station, its open mouth to +z, the cable leaving at y 6.4, 1.9 m each side of the middle
- oku_pylon: the ropeway's 20 m pylon, its line along z; oku_cabin: a cabin, its origin at the grip on the cable
- oku_lodge: the ski lodge, snow on its roof; oku_liftpole: a chairlift pole, 9.6 m, chairs 2.4 m each side
- oku_shrine: a shrine on a stone terrace, its stair and torii to +z
- oku_dam: an intake weir 104 m long along x, its origin at the water's height, the river falling to +z
- oku_lookout: a timber shelter with a map board and coin binoculars, the view to -z
- farm_elevator: a grain elevator, ten silos under a gallery, 35 m
- farm_market: a roadside market, its stalls to +z
"""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
exec(compile(open(os.path.join(HERE, 'kit.py'), encoding='utf-8').read(), 'kit.py', 'exec'))
OUT = os.path.join(HERE, '..', '..', 'assets', 'models')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = ARGS[ARGS.index('--preview') + 1] if '--preview' in ARGS else None
ONLY = [a for i, a in enumerate(ARGS) if a != '--preview' and (i == 0 or ARGS[i - 1] != '--preview')]


def picture(name):
    """A quick render of the scene from the front left, to look at while modeling."""
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 560
    pts = [ob.matrix_world @ v.co for ob in sc.objects if ob.type == 'MESH' for v in ob.data.vertices]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    mid = (lo + hi) / 2
    cam.location = mid + g2b(-0.62, 0.42, 1.0).normalized() * (hi - lo).length * 1.25
    cam.data.lens = 50
    cam.data.clip_end = 2000
    cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(PREVIEW, name + '.png')
    bpy.ops.render.render(write_still=True)


def save(name):
    if not ONLY or name in ONLY:
        r = export(name, os.path.join(OUT, name + '.json'))
        print(name, r['verts'] // 3, 'triangles', r['materials'], 'materials')
        if PREVIEW:
            picture(name)
    clear()


def gable(name, m, cx, cz, w, d, y, rise, over=0.7, thick=0.22, along='x'):
    """A closed gabled roof over w by d whose eaves stand at y; the ridge runs along x or z."""
    hx, hz = w / 2 + over, d / 2 + over
    if along == 'x':
        P = lambda a, b, h: (cx + a * hx, y + h, cz + b * hz)
    else:
        P = lambda a, b, h: (cx + b * hx, y + h, cz + a * hz)
    drop = -over * rise / ((d if along == 'x' else w) / 2)
    lo = [P(-1, -1, drop), P(1, -1, drop), P(1, 1, drop), P(-1, 1, drop)]
    top = [P(-1, 0, rise + thick), P(1, 0, rise + thick)]
    up = [(p[0], p[1] + thick, p[2]) for p in lo]
    under = [P(-1, 0, rise), P(1, 0, rise)]
    faces = [[up[0], up[1], top[1], top[0]], [up[3], up[2], top[1], top[0]], [lo[0], lo[1], under[1], under[0]], [lo[3], lo[2], under[1], under[0]],
             [lo[0], lo[1], up[1], up[0]], [lo[3], lo[2], up[2], up[3]]]
    for i, (a, b) in enumerate(((0, 3), (1, 2))):
        faces.append([lo[a], up[a], top[i], under[i]])
        faces.append([lo[b], up[b], top[i], under[i]])
    ob = shell(name, m, faces, (cx, y + rise * 0.55, cz))
    return ob


def gable_wall(name, m, cx, cz, w, d, y, rise, along='x'):
    """The triangles of wall under a gabled roof."""
    if along == 'x':
        f = [[(cx + s * w / 2, y, cz - d / 2), (cx + s * w / 2, y, cz + d / 2), (cx + s * w / 2, y + rise, cz)] for s in (-1, 1)]
    else:
        f = [[(cx - w / 2, y, cz + s * d / 2), (cx + w / 2, y, cz + s * d / 2), (cx, y + rise, cz + s * d / 2)] for s in (-1, 1)]
    shell(name, m, f, (cx, y, cz))


def irimoya(name, m, trim, cx, cz, w, d, y, rise, over=1.3):
    """A hipped roof with a gable on top, the roof of temples and old inns; its eaves turn up at the corners."""
    hx, hz = w / 2 + over, d / 2 + over
    lift = rise * 0.10
    ix, iz, mid = w / 2 - d * 0.18, d * 0.27, y + rise * 0.48
    eave = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        eave.append((cx + sx * hx, y + lift, cz + sz * hz))
    midp = [((eave[i][0] + eave[(i + 1) % 4][0]) / 2, y - 0.12, (eave[i][2] + eave[(i + 1) % 4][2]) / 2) for i in range(4)]
    inn = [(cx + sx * ix, mid, cz + sz * iz) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    faces = []
    for i in range(4):
        j = (i + 1) % 4
        im = tuple((inn[i][k] + inn[j][k]) / 2 for k in range(3))
        faces += [[eave[i], midp[i], im, inn[i]], [midp[i], eave[j], inn[j], im]]
        faces += [[eave[i], midp[i], (cx, y + 0.2, cz)], [midp[i], eave[j], (cx, y + 0.2, cz)]]
    shell(name, m, faces, (cx, y + 0.1, cz))
    top = y + rise
    gx = ix + 0.5
    r = [(cx - gx, top, cz), (cx + gx, top, cz)]
    e = [(cx - gx, mid - 0.2, cz - iz - 0.15), (cx + gx, mid - 0.2, cz - iz - 0.15), (cx + gx, mid - 0.2, cz + iz + 0.15), (cx - gx, mid - 0.2, cz + iz + 0.15)]
    shell(name + '-top', m, [[e[0], e[1], r[1], r[0]], [e[3], e[2], r[1], r[0]]], (cx, mid - 1, cz))
    gable_wall(name + '-gable', trim, cx, cz, ix * 2 + 0.2, iz * 2, mid - 0.1, rise * 0.5)
    box(name + '-ridge', m, cx, top - 0.12, cz, gx * 2 + 0.4, 0.42, 0.5)


def sign(name, text, m, x, y, z, height, face='z'):
    """Flat lettering standing before a wall, read from +z (or from +x)."""
    cu = bpy.data.curves.new(name, 'FONT')
    cu.body, cu.resolution_u, cu.align_x, cu.align_y, cu.size = text, 1, 'CENTER', 'CENTER', height
    ob = bpy.data.objects.new(name + '-type', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(ob, do_unlink=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        v.co = g2b(x + v.co.x, y + v.co.y, z) if face == 'z' else g2b(x, y + v.co.y, z - v.co.x)
    return _obj(name, bm, m)


def pane_rows(name, frame, glow, x0, x1, y, h, z, n, dark=None, skip=(), t=0.12):
    """A row of lit paper windows between posts along x, on a wall facing z's sign."""
    step = (x1 - x0) / n
    s = 1 if z > 0 else -1
    for i in range(n):
        m = dark if dark and i in skip else glow
        box(name, m, x0 + (i + 0.5) * step, y, z + s * t / 2, step - 0.34, h, t)
    for i in range(n + 1):
        box(name + '-post', frame, x0 + i * step, y - 0.5, z + s * 0.12, 0.2, h + 1.0, 0.24)


clear()

# ---- The inn ----

WOOD, PLASTER, TILE = mat('timber', 0x4d3526), mat('plaster', 0xcdbf9f), mat('tile', 0x363c45)
STONE, WARM, DIM = mat('stone', 0x7f7b73), mat('shoji', 0xffc27a, emissive=True), mat('dark-window', 0x2a2420)
CLOTH, BATH, INK = mat('noren', 0x27356b), mat('bath', 0x4f8f92), mat('ink', 0xece4d2)
W, DEP = 28.0, 12.0
box('foot', STONE, 0, -4, 0, W + 1.6, 4.5, DEP + 1.6)
for f in range(3):
    y = 0.5 + f * 3.3
    inset = 0 if f == 0 else 0.7
    w, d = W - inset * 2, DEP - inset * 2
    box('wall', PLASTER if f else WOOD, 0, y, 0, w, 3.3, d, top=False)
    for sz in (-1, 1):
        lit = {0: (1, 8), 1: (2, 5, 6), 2: (0, 4, 7, 9)}[f]
        pane_rows('win', WOOD, WARM, -w / 2 + 0.3, w / 2 - 0.3, y + 0.8, 1.7, sz * d / 2, 10, DIM, lit if sz > 0 else (0, 1, 3, 4, 6, 8, 9))
        box('rail', WOOD, 0, y + 0.45, sz * (d / 2 + 0.25), w, 0.14, 0.12, bottom=True)
    for sx in (-1, 1):
        for k in (-1, 1):
            box('win', WARM if (f + k + sx) % 3 else DIM, sx * (w / 2 + 0.03), y + 0.9, k * d / 4, 0.1, 1.4, 1.8)
    if f < 2:
        e, h = 1.5, 0.75
        a = [(sx * (w / 2 + e), y + 3.05, sz * (d / 2 + e)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        b = [(sx * (w / 2 - 0.7), y + 3.05 + h, sz * (d / 2 - 0.7)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        shell('skirt', TILE, [[a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]] for i in range(4)] + [a], (0, y + 3.2, 0))
irimoya('roof', TILE, PLASTER, 0, 0, W - 1.4, DEP - 1.4, 10.4, 5.0, 1.9)
box('porch-floor', STONE, 0, -1, 7.6, 7.2, 1.35, 4.0)
for sx in (-1, 1):
    box('porch-post', WOOD, sx * 2.9, 0.3, 9.1, 0.32, 3.1, 0.32)
    lathe('lantern', WARM, sx * 3.6, 9.4, [(0.2, 1.9), (0.42, 2.1), (0.42, 2.8), (0.2, 3.0)], 6, top=True)
gable('porch-roof', TILE, 0, 7.8, 6.6, 3.6, 3.4, 1.6, 0.7, along='z')
gable_wall('porch-front', PLASTER, 0, 7.8, 6.4, 3.4, 3.4, 1.5, along='z')
for i in range(5):
    box('noren', CLOTH, -2.2 + i * 1.1, 1.95, 6.2, 1.04, 1.15, 0.05, bottom=True)
sign('yu', 'ゆ', INK, 0, 2.45, 6.26, 1.0)
sign('name', '奥湯', WOOD, 0, 4.05, 9.55, 0.9)
# The bath house, its louvered ridge, and the pool among rocks behind a bamboo fence.
box('bath', WOOD, -20.5, -4, -0.5, 10.5, 7.4, 8.5, top=False)
pane_rows('bath-win', WOOD, WARM, -25.2, -15.8, 1.7, 1.0, 3.75, 5)
gable('bath-roof', TILE, -20.5, -0.5, 10.5, 8.5, 3.4, 2.4, 0.9)
gable_wall('bath-gable', PLASTER, -20.5, -0.5, 10.5, 8.5, 3.4, 2.3)
box('louver', WOOD, -20.5, 5.4, -0.5, 4.2, 1.0, 1.4)
gable('louver-roof', TILE, -20.5, -0.5, 4.2, 1.4, 6.4, 0.6, 0.4, 0.12)
box('pool-foot', STONE, 21.0, -4, 0, 10.5, 4.3, 9.0)
lathe('pool', BATH, 21.0, 0, [(3.3, 0.35), (3.3, 0.42)], 10, top=True)
for i in range(11):
    a = 2 * math.pi * i / 11
    r = 0.55 + 0.25 * ((i * 7) % 5) / 4
    lathe('rock', STONE, 21.0 + math.cos(a) * 3.8, math.sin(a) * 3.8, [(r * 1.1, 0.2), (r, 0.3 + r * 0.7), (r * 0.4, 0.35 + r)], 6, top=True)
FENCE = mat('bamboo', 0x9a8a55)
for a, b in (((26.1, 0, -4.3), (26.1, 0, 4.3)), ((16.0, 0, -4.4), (26.0, 0, -4.4))):
    beam('fence', FENCE, (a[0], 1.35, a[2]), (b[0], 1.35, b[2]), 0.1, 1.9)
    beam('fence-cap', WOOD, (a[0], 2.35, a[2]), (b[0], 2.35, b[2]), 0.2, 0.14)
lathe('toro', STONE, 17.2, 3.4, [(0.35, 0.3), (0.16, 0.5), (0.16, 1.2), (0.42, 1.3)], 6, top=True)
lathe('toro-lamp', WARM, 17.2, 3.4, [(0.28, 1.3), (0.28, 1.75)], 6)
lathe('toro-cap', STONE, 17.2, 3.4, [(0.55, 1.75), (0.1, 2.15)], 6, top=True)
collider(0, 0, W + 1.6, DEP + 1.6, -4, 14)
collider(0, 8.0, 7.2, 4.0, -1, 5)
collider(-20.5, -0.5, 10.5, 8.5, -4, 6)
collider(21.0, 0, 10.5, 9.0, -4, 2.4)
for x, y, z, r in ((-3.6, 2.6, 10.2, 11), (3.6, 2.6, 10.2, 11), (-10, 5.2, 8.5, 13), (10, 5.2, 8.5, 13), (-20.5, 2.4, 6.0, 10), (18, 1.9, 2.4, 9)):
    light(x, y, z, (1.7, 1.0, 0.45), r)
save('oku_ryokan')

# ---- The ropeway ----

CONC, STEEL, RED = mat('concrete', 0x8f9294), mat('steel', 0x59616b), mat('red', 0xb8321f)
GLASS, CREAM, SNOW = mat('lit-glass', 0xffd9a0, emissive=True), mat('cream', 0xd9d6c8), mat('snow', 0xdfe6f2)
DARK = mat('dark', 0x25282d)
box('base', CONC, 0, -12, -2, 13.0, 15.4, 18.0)
box('hall-back', CREAM, 0, 3.4, -9.0, 12.4, 5.2, 3.4)
for sx in (-1, 1):
    box('hall-side', GLASS, sx * 6.0, 4.4, -1.0, 0.14, 2.6, 12.4)
    box('hall-sill', CREAM, sx * 6.0, 3.4, -1.0, 0.4, 1.0, 13.0)
    box('hall-head', CREAM, sx * 6.0, 7.0, -1.0, 0.4, 1.2, 13.0, bottom=True)
    for k in range(6):
        box('mullion', STEEL, sx * 6.05, 4.3, -7.0 + k * 2.4, 0.22, 2.9, 0.18)
    beam('strut', STEEL, (sx * 5.6, 0.5, 7.0), (sx * 5.6, 8.0, 9.4), 0.4)
shell('roof', RED, [[(-7.2, 8.0, -11.6), (7.2, 8.0, -11.6), (7.2, 10.6, 10.4), (-7.2, 10.6, 10.4)], [(-7.2, 8.5, -11.6), (7.2, 8.5, -11.6), (7.2, 11.1, 10.4), (-7.2, 11.1, 10.4)],
                    [(-7.2, 10.6, 10.4), (7.2, 10.6, 10.4), (7.2, 11.1, 10.4), (-7.2, 11.1, 10.4)], [(-7.2, 8.0, -11.6), (7.2, 8.0, -11.6), (7.2, 8.5, -11.6), (-7.2, 8.5, -11.6)],
                    [(-7.2, 8.0, -11.6), (-7.2, 8.5, -11.6), (-7.2, 11.1, 10.4), (-7.2, 10.6, 10.4)], [(7.2, 8.0, -11.6), (7.2, 8.5, -11.6), (7.2, 11.1, 10.4), (7.2, 10.6, 10.4)]], (0, 9.55, -0.6))
shell('roof-snow', SNOW, [[(-6.7, 8.62, -11.2), (6.7, 8.62, -11.2), (6.7, 10.95, 8.6), (-6.7, 10.95, 8.6)]], (0, 5, 0))
lathe('wheel', DARK, 0, 1.6, [(2.0, 6.2), (2.0, 6.5)], 16, top=True)
box('gantry', STEEL, 0, 6.5, 1.6, 11.6, 0.5, 0.6, bottom=True)
box('platform-edge', RED, 0, 3.42, 6.9, 13.0, 0.14, 0.3)
box('door', GLASS, 0, 0.0, -11.05, 3.4, 2.6, 0.14)
box('ticket', CREAM, 0, -2, -12.3, 6.4, 5.2, 2.4)
box('ticket-door', GLASS, 0, 0.2, -13.55, 3.6, 2.4, 0.12)
box('ticket-roof', RED, 0, 3.2, -12.9, 7.6, 0.3, 4.6, bottom=True)
collider(0, -2, 13.0, 18.0, -12, 11)
collider(0, -12.3, 6.4, 2.4, -2, 3.5)
light(0, 6.0, 4.5, (1.5, 1.25, 0.8), 15)
light(0, 2.4, -15.5, (1.6, 1.25, 0.75), 12)
light(-8, 5.0, -2, (0.9, 0.7, 0.4), 11)
light(8, 5.0, -2, (0.9, 0.7, 0.4), 11)
save('oku_station')

STEEL, RED, BEACON = mat('steel', 0x7a848c), mat('red', 0xa33626), mat('beacon', 0xff2a18, emissive=True)
CONC = mat('concrete', 0x8f9294)
LEGS = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
at = lambda i, y: (LEGS[i][0] * (2.3 - y * 0.082), y, LEGS[i][1] * (2.3 - y * 0.082))
for i in range(4):
    box('foot', CONC, LEGS[i][0] * 2.35, -4, LEGS[i][1] * 2.35, 1.3, 4.5, 1.3)
    beam('leg', STEEL, at(i, 0), at(i, 19.0), 0.3)
    j = (i + 1) % 4
    for k, (y0, y1) in enumerate(((0.4, 6.4), (6.4, 12.4), (12.4, 18.6))):
        beam('brace', STEEL, at(i, y0) if k % 2 else at(j, y0), at(j, y1) if k % 2 else at(i, y1), 0.15, ends=False)
        beam('ring', STEEL, at(i, y1), at(j, y1), 0.16, ends=False)
box('arm', RED, 0, 19.0, 0, 5.6, 0.55, 0.8, bottom=True)
for sx in (-1, 1):
    box('sheave', STEEL, sx * 1.9, 19.55, 0, 0.35, 0.5, 3.4, bottom=True)
box('lamp', BEACON, 0, 19.6, 0, 0.4, 0.45, 0.4)
collider(0, 0, 5.6, 5.6, -4, 8)
save('oku_pylon')

RED, CREAM, GLASS = mat('red', 0xc23a22), mat('cream', 0xe6e0cc), mat('lit-glass', 0xffe0a8, emissive=True)
DARK = mat('dark', 0x2a2d31)
box('grip', DARK, 0, -0.5, 0, 0.35, 0.6, 1.2, bottom=True)
beam('hanger', DARK, (0, -0.4, 0), (0, -2.6, 0), 0.16)
box('cap', CREAM, 0, -2.8, 0, 2.2, 0.24, 3.2, bottom=True)
box('glass', GLASS, 0, -4.1, 0, 2.3, 1.3, 3.3, top=False)
for sx in (-1, 1):
    for z in (-1.66, -0.55, 0.55, 1.66):
        box('pillar', CREAM, sx * 1.16, -4.12, z, 0.1, 1.36, 0.14)
box('body', RED, 0, -5.1, 0, 2.4, 1.0, 3.5, bottom=True)
box('band', CREAM, 0, -4.35, 0, 2.44, 0.14, 3.54)
save('oku_cabin')

# ---- The ski ground ----

WOOD, STONE, SNOW = mat('timber', 0x5e3f28), mat('stone', 0x77736c), mat('snow', 0xdfe6f2)
WARM, TRIM, INK = mat('lit-glass', 0xffc67e, emissive=True), mat('trim', 0x2d4a3c), mat('ink', 0xf0ead8)
box('base', STONE, 0, -4, 0, 25.0, 7.0, 12.0)
box('upper', WOOD, 0, 3.0, 0, 24.0, 3.0, 11.0, top=False)
gable('roof', TRIM, 0, 0, 24.0, 11.0, 6.0, 5.2, 1.5, 0.3)
gable_wall('roof-wall', WOOD, 0, 0, 24.0, 11.0, 6.0, 5.0)
gable('snow', SNOW, 0, 0, 22.6, 9.8, 6.55, 4.75, 1.4, 0.34)
gable('front-roof', TRIM, 0, 4.6, 9.4, 7.6, 6.0, 4.6, 1.2, 0.3, along='z')
gable('front-snow', SNOW, 0, 4.4, 8.4, 6.8, 6.55, 4.15, 1.1, 0.3, along='z')
box('front', WOOD, 0, 3.0, 6.0, 9.0, 3.0, 4.4, top=False)
gable_wall('front-wall', WOOD, 0, 4.6, 9.0, 7.2, 6.0, 4.3, along='z')
for i in range(4):
    box('great-window', WARM, -3.0 + i * 2.0, 3.5, 8.24, 1.72, 2.4, 0.12)
shell('gable-window', WARM, [[(-2.7, 6.3, 8.3), (-0.12, 6.3, 8.3), (-0.12, 8.9, 8.3)]], (0, 7, 0))
shell('gable-window', WARM, [[(2.7, 6.3, 8.3), (0.12, 6.3, 8.3), (0.12, 8.9, 8.3)]], (0, 7, 0))
for i in range(4):
    for s in (-1, 1):
        box('window', WARM, s * (6.0 + i * 1.65), 3.9, 5.56, 1.2, 1.3, 0.1)
        box('low-window', WARM, s * (5.8 + i * 1.75), 0.9, 6.05, 1.3, 1.3, 0.1)
box('deck', WOOD, 0, 2.75, 9.4, 24.0, 0.28, 3.0, bottom=True)
box('deck-rail', WOOD, 0, 3.95, 10.8, 24.0, 0.14, 0.14, bottom=True)
for i in range(9):
    box('deck-post', WOOD, -11.8 + i * 2.95, -1.0 if i % 2 == 0 else 3.0, 10.8, 0.2, 5.0 if i % 2 == 0 else 1.0, 0.2)
box('door', WARM, 0, 0.1, 6.06, 3.2, 2.4, 0.12)
box('board', TRIM, 0, 2.95, 10.95, 11.0, 1.5, 0.12, bottom=True)
sign('name', '白峰スキー場', INK, 0, 3.7, 11.04, 1.25)
box('chimney', STONE, 8.2, 7.0, -2.0, 1.7, 6.2, 1.7)
for i in range(7):
    beam('ski', [TRIM, INK, WOOD][i % 3], (-10.8 + i * 0.5, 0.0, 6.7), (-10.8 + i * 0.5, 1.9, 6.2), 0.12, 0.05)
collider(0, 0, 25.0, 12.0, -4, 11)
for i in range(0, 9, 2):
    collider(-11.8 + i * 2.95, 10.8, 0.3, 0.3, -1, 4)
collider(0, 7.0, 9.0, 3.0, 2.7, 9)
for x, y, z, r in ((0, 5.0, 12.0, 17), (-9, 2.6, 9.0, 12), (9, 2.6, 9.0, 12)):
    light(x, y, z, (1.7, 1.1, 0.55), r)
save('oku_lodge')

STEEL, YELLOW = mat('steel', 0x8b949b), mat('yellow', 0xc9a02c)
lathe('pole', STEEL, 0, 0, [(0.42, -4), (0.26, 9.2)], 8)
box('arm', STEEL, 0, 9.1, 0, 5.4, 0.3, 0.4, bottom=True)
for sx in (-1, 1):
    box('sheaves', YELLOW, sx * 2.4, 9.35, 0, 0.22, 0.36, 2.2, bottom=True)
for k in range(8):
    box('rung', STEEL, 0, 1.6 + k * 0.9, 0.42, 0.5, 0.06, 0.06, bottom=True)
collider(0, 0, 0.9, 0.9, -4, 9)
save('oku_liftpole')

# ---- The shrine at the pass ----

STONE, RED, INKB = mat('stone', 0x85827a), mat('vermilion', 0xc7361c), mat('ink', 0x1d1c1e)
COPPER, PLASTER, WARM = mat('copper', 0x4c7367), mat('plaster', 0xdad3c2), mat('shoji', 0xffbe72, emissive=True)
WOOD, ROPE = mat('timber', 0x5a3d2a), mat('rope', 0xd9c48c)
box('terrace', STONE, 0, -5, -2.5, 15.0, 8.0, 12.0)
box('terrace-edge', STONE, 0, 2.9, -2.5, 15.6, 0.25, 12.6)
for i in range(10):
    box('step', STONE, 0, -1.5, 3.7 + i * 0.52, 5.0, 1.5 + 3.0 - i * 0.3, 0.55)
for s in (-1, 1):
    beam('stair-wall', STONE, (s * 2.8, 3.1, 3.4), (s * 2.8, 0.2, 9.2), 0.5, 0.7)
    box('fence', RED, s * 5.1, 3.75, 3.4, 4.6, 0.14, 0.14, bottom=True)
    for k in range(4):
        box('fence-post', RED, s * (2.9 + k * 1.5), 3.1, 3.4, 0.18, 0.95, 0.18)
    for z in (11.2, 14.2):
        lathe('toro', STONE, s * 4.0, z, [(0.5, -1), (0.45, 0.3), (0.2, 0.45), (0.2, 1.5), (0.52, 1.65)], 6, top=True)
        lathe('toro-lamp', WARM, s * 4.0, z, [(0.34, 1.65), (0.34, 2.2)], 6)
        lathe('toro-cap', STONE, s * 4.0, z, [(0.72, 2.2), (0.14, 2.75)], 6, top=True)
box('floor', WOOD, 0, 3.0, -3.6, 9.0, 0.9, 6.6)
box('hall', PLASTER, 0, 3.9, -4.2, 7.0, 3.2, 4.6, top=False)
for x in (-3.5, -1.2, 1.2, 3.5):
    for z in (-1.0, -6.5):
        box('post', RED, x, 3.9, z, 0.3, 3.3, 0.3)
for x in (-2.35, 0, 2.35):
    box('door', WARM, x, 4.1, -1.86, 1.9, 2.5, 0.1)
    for k in (-0.5, 0, 0.5):
        box('lattice', WOOD, x + k, 4.1, -1.78, 0.07, 2.5, 0.07)
box('beam', RED, 0, 7.0, -1.0, 7.6, 0.34, 0.34, bottom=True)
irimoya('roof', COPPER, PLASTER, 0, -3.8, 7.6, 6.0, 7.3, 3.6, 1.7)
beam('rope', ROPE, (-1.9, 6.6, -0.8), (0, 6.25, -0.75), 0.24)
beam('rope', ROPE, (1.9, 6.6, -0.8), (0, 6.25, -0.75), 0.24)
box('coffer', WOOD, 0, 3.9, -0.6, 1.7, 0.8, 0.8)
for s in (-1, 1):
    lathe('torii-post', RED, s * 3.0, 13.0, [(0.38, 0.5), (0.3, 6.2)], 8)
    lathe('torii-foot', INKB, s * 3.0, 13.0, [(0.46, -2), (0.46, 0.6)], 8, top=True)
box('torii-nuki', RED, 0, 4.9, 13.0, 7.6, 0.42, 0.26, bottom=True)
box('torii-gaku', INKB, 0, 5.2, 13.05, 0.8, 1.1, 0.3, bottom=True)
for x0, x1, y0, y1 in ((-4.7, 0, 6.65, 6.3), (0, 4.7, 6.3, 6.65)):
    beam('torii-shimaki', RED, (x0, y0 - 0.1, 13.0), (x1, y1 - 0.1, 13.0), 0.44, 0.34)
    beam('torii-kasagi', INKB, (x0 * 1.06, y0 + 0.24, 13.0), (x1 * 1.06, y1 + 0.24, 13.0), 0.6, 0.3)
collider(0, -2.5, 15.6, 12.6, -5, 11)
collider(0, 6.2, 6.0, 5.6, -2, 3)
for s in (-1, 1):
    for z in (11.2, 14.2):
        collider(s * 4.0, z, 0.8, 0.8, -1, 2.7)
for s in (-1, 1):
    collider(s * 3.0, 13.0, 0.9, 0.9, -2, 6.5)
    light(s * 4.0, 2.2, 12.8, (1.7, 0.85, 0.35), 10)
light(0, 5.6, 0.4, (1.7, 0.95, 0.45), 13)
light(0, 3.4, 15.4, (1.0, 0.35, 0.2), 10)
save('oku_shrine')

# ---- The intake weir: the pond on -z, the fall on +z ----

CONC, WET, STEEL = mat('concrete', 0x868988), mat('wet', 0x4c5254), mat('steel', 0x3d5a63)
FOAM, WARM, ROOF = mat('foam', 0xb9cdd2), mat('window', 0xffc879, emissive=True), mat('roof', 0x3a4148)
shell('wall', CONC, [[(-52, 2.2, -1.4), (52, 2.2, -1.4), (52, 2.2, 1.4), (-52, 2.2, 1.4)], [(-52, 2.2, 1.4), (52, 2.2, 1.4), (52, -22, 9.0), (-52, -22, 9.0)],
                     [(-52, 2.2, -1.4), (52, 2.2, -1.4), (52, -8, -1.4), (-52, -8, -1.4)], [(-52, 2.2, -1.4), (-52, 2.2, 1.4), (-52, -22, 9), (-52, -22, -1.4)], [(52, 2.2, -1.4), (52, 2.2, 1.4), (52, -22, 9), (52, -22, -1.4)]], (0, -8, 0))
for i in range(3):
    x = -9.0 + i * 9.0
    shell('fall', FOAM, [[(x - 2.6, 0.5, 2.1), (x + 2.6, 0.5, 2.1), (x + 3.0, -20, 9.0), (x - 3.0, -20, 9.0)]], (x, -10, 0))
    box('gate', STEEL, x, 0.4, 1.3, 5.6, 3.4, 0.5)
for i in range(4):
    x = -13.5 + i * 9.0
    shell('pier', CONC, [[(x - 0.9, 7.0, -2.2), (x + 0.9, 7.0, -2.2), (x + 0.9, 7.0, 2.2), (x - 0.9, 7.0, 2.2)], [(x - 0.9, 7.0, 2.2), (x + 0.9, 7.0, 2.2), (x + 0.9, -21, 10.6), (x - 0.9, -21, 10.6)],
                         [(x - 0.9, 7.0, 2.2), (x - 0.9, 7.0, -2.2), (x - 0.9, -8, -2.2), (x - 0.9, -21, 10.6)], [(x + 0.9, 7.0, 2.2), (x + 0.9, 7.0, -2.2), (x + 0.9, -8, -2.2), (x + 0.9, -21, 10.6)],
                         [(x - 0.9, 7.0, -2.2), (x + 0.9, 7.0, -2.2), (x + 0.9, -8, -2.2), (x - 0.9, -8, -2.2)]], (x, -3, 1))
box('bridge', CONC, 0, 6.9, 0, 31.0, 0.5, 3.6, bottom=True)
for z in (-1.7, 1.7):
    box('bridge-rail', STEEL, 0, 8.2, z, 31.0, 0.12, 0.12, bottom=True)
    for k in range(9):
        box('bridge-post', STEEL, -15 + k * 3.75, 7.4, z, 0.12, 0.9, 0.12)
    box('walk-rail', STEEL, -33, 3.2, z * 0.75, 37, 0.1, 0.1, bottom=True)
    box('walk-rail', STEEL, 33, 3.2, z * 0.75, 37, 0.1, 0.1, bottom=True)
box('house', CONC, 19.5, 2.2, 0, 7.0, 7.4, 4.4, top=False)
box('house-roof', ROOF, 19.5, 9.6, 0, 8.0, 0.5, 5.4, bottom=True)
for x in (17.6, 21.2):
    box('house-window', WARM, x, 6.6, 2.25, 1.7, 1.4, 0.1)
    box('house-window', WARM, x, 6.6, -2.25, 1.7, 1.4, 0.1)
for x in (-13.5, 4.5, 13.5):
    box('lamp', WARM, x, 8.9, 1.7, 0.4, 0.3, 0.4)
light(0, 6.0, 8.0, (1.2, 1.15, 1.0), 26)
light(-14, 5.0, 8.0, (1.2, 1.15, 1.0), 22)
light(19.5, 5.0, 5.0, (1.5, 1.05, 0.55), 12)
save('oku_dam')

# ---- The lookout ----

WOOD, STONE, ROOF = mat('timber', 0x64472f), mat('stone', 0x7f7b73), mat('roof', 0x3c4a44)
STEEL, WARM, PALE, GREENB = mat('steel', 0x6c747a), mat('lamp', 0xffd08a, emissive=True), mat('board', 0xd6d0bc), mat('panel', 0x2f5a45)
box('floor', STONE, 0, -4, 0, 13.0, 4.35, 5.6)
for x in (-5.4, 0, 5.4):
    for z in (-2.2, 2.2):
        box('post', WOOD, x, 0.3, z, 0.3, 3.1, 0.3)
    beam('brace', WOOD, (x, 2.5, -2.2), (x, 3.3, -1.0), 0.16)
    beam('brace', WOOD, (x, 2.5, 2.2), (x, 3.3, 1.0), 0.16)
for z in (-2.2, 2.2):
    box('plate', WOOD, 0, 3.3, z, 11.6, 0.28, 0.28, bottom=True)
gable('roof', ROOF, 0, 0, 11.4, 5.0, 3.55, 1.7, 1.0, 0.2)
gable_wall('roof-end', WOOD, 0, 0, 11.4, 5.0, 3.5, 1.65)
for x in (-3.4, 3.4):
    box('bench', WOOD, x, 0.75, 0.4, 3.2, 0.12, 0.6, bottom=True)
    box('bench-leg', STONE, x, 0.3, 0.4, 2.2, 0.45, 0.4)
box('rail', WOOD, 0, 1.3, -2.65, 13.0, 0.14, 0.14, bottom=True)
for k in range(8):
    box('rail-post', WOOD, -6.3 + k * 1.8, 0.3, -2.65, 0.14, 1.05, 0.14)
for x in (-1.6, 1.6):
    lathe('scope-post', STEEL, x, -1.9, [(0.2, 0.35), (0.1, 0.5), (0.1, 1.35)], 6)
    beam('scope', STEEL, (x, 1.52, -1.6), (x, 1.44, -2.25), 0.34, 0.3)
box('map', GREENB, -9.2, 1.0, 1.4, 3.6, 1.9, 0.16, bottom=True)
box('map-face', PALE, -9.2, 1.15, 1.5, 3.2, 1.6, 0.06)
for x in (-10.6, -7.8):
    box('map-post', WOOD, x, -1, 1.4, 0.18, 3.9, 0.18)
sign('map-text', '雲海展望台', GREENB, -9.2, 2.3, 1.56, 0.52)
box('lamp', WARM, 0, 3.0, 0, 0.6, 0.24, 0.6, bottom=True)
collider(0, 0, 13.0, 5.6, -4, 0.35)
collider(0, -2.65, 13.0, 0.3, 0, 1.4)
for x in (-5.4, 0, 5.4):
    for z in (-2.2, 2.2):
        collider(x, z, 0.4, 0.4, 0, 3.5)
collider(-9.2, 1.4, 3.6, 0.3, -1, 3)
light(0, 2.8, 0.5, (1.6, 1.05, 0.55), 13)
save('oku_lookout')

# ---- The grain elevator ----

SILO, BANDC, TIN = mat('silo', 0xb9bdb8), mat('band', 0x4f7f4a), mat('tin', 0x8b949a)
DARK, WARM, BEACON, INK = mat('dark', 0x2f3337), mat('window', 0xffcf8a, emissive=True), mat('beacon', 0xff2a18, emissive=True), mat('ink', 0x2c4a34)
for i in range(5):
    for z in (-3.6, 3.6):
        x = -14.4 + i * 7.2
        lathe('silo', SILO, x, z, [(3.45, -2), (3.45, 21.2)], 14)
        lathe('silo-band', BANDC, x, z, [(3.5, 18.2), (3.5, 19.6)], 14)
        lathe('silo-cap', TIN, x, z, [(3.6, 21.2), (0.8, 23.0)], 14, top=True)
box('gallery', TIN, -1.5, 22.6, 0, 36.0, 2.8, 3.6, bottom=True)
gable('gallery-roof', BANDC, -1.5, 0, 36.0, 3.6, 25.4, 0.9, 0.3, 0.12)
gable_wall('gallery-end', TIN, -1.5, 0, 36.0, 3.6, 25.4, 0.85)
for i in range(9):
    for s in (-1, 1):
        box('gallery-window', WARM if i % 3 else DARK, -16.5 + i * 3.7, 23.5, s * 1.84, 1.1, 0.9, 0.08)
box('tower', TIN, 20.6, -2, 0, 7.0, 35.0, 7.4)
box('tower-band', BANDC, 20.6, 28.8, 0, 7.1, 1.4, 7.5)
box('tower-cap', BANDC, 20.6, 33.0, 0, 7.6, 0.5, 8.0, bottom=True)
for y in (4, 9, 14, 19, 24):
    box('tower-window', WARM if y != 14 else DARK, 20.6, y, 3.74, 1.3, 1.7, 0.08)
    box('tower-window', DARK if y != 19 else WARM, 24.13, y, 1.2, 0.08, 1.7, 1.3)
sign('mark', '稲', INK, -10.8, 14.4, 7.16, 5.0)
sign('mark', '穂', INK, -3.6, 14.4, 7.16, 5.0)
box('shed', TIN, 9.0, -2, 11.5, 20.0, 8.6, 8.4, top=False)
gable('shed-roof', BANDC, 9.0, 11.5, 20.0, 8.4, 6.6, 2.0, 0.6, 0.18)
gable_wall('shed-end', TIN, 9.0, 11.5, 20.0, 8.4, 6.6, 1.95)
for x in (3.2, 9.0, 14.8):
    box('bay', WARM if x != 14.8 else DARK, x, 0.1, 15.73, 4.4, 4.6, 0.1)
    box('bay-head', DARK, x, 4.7, 15.78, 4.9, 0.5, 0.2, bottom=True)
beam('conveyor', TIN, (14.0, 7.6, 9.0), (19.4, 25.5, 2.6), 1.5, 1.7)
for x, y, z in ((17.4, 33.5, 3.7), (23.8, 33.5, -3.7), (-19.2, 26.6, 0)):
    box('beacon', BEACON, x, y, z, 0.5, 0.6, 0.5)
collider(-0.0, 0, 36.2, 14.4, -2, 23)
collider(20.6, 0, 7.0, 7.4, -2, 33)
collider(9.0, 11.5, 20.0, 8.4, -2, 8)
for x in (3.2, 9.0):
    light(x, 4.0, 18.2, (1.7, 1.25, 0.7), 15)
light(-10, 3.0, 9.6, (1.0, 1.05, 1.0), 16)
save('farm_elevator')

# ---- The roadside market ----

WOOD, ROOF, CREAM = mat('timber', 0x6d4c31), mat('roof', 0x4a3a34), mat('cream', 0xd8ccb2)
WARM, STONE, INK = mat('lamp', 0xffcf86, emissive=True), mat('stone', 0x8a867d), mat('ink', 0xf2ead6)
REDC, GREENC, ORANGE, GOLDC, BLUEC = mat('red', 0xb8321f), mat('green', 0x5d8a3a), mat('orange', 0xd67a26), mat('gold', 0xd9b23c), mat('blue', 0x2c4d7d)
box('floor', STONE, 0, -3, 0, 37.0, 3.2, 13.0)
box('hall', CREAM, 0, 0.2, -2.6, 34.0, 3.7, 6.0, top=False)
irimoya('roof', ROOF, CREAM, 0, 0, 34.0, 10.5, 3.9, 4.4, 1.4)
for i in range(8):
    x = -16.4 + i * 4.68
    box('post', WOOD, x, 0.2, 4.9, 0.3, 3.7, 0.3)
box('head', WOOD, 0, 3.4, 4.9, 33.4, 0.5, 0.3, bottom=True)
for i in range(7):
    x = -14.0 + i * 4.68
    box('back-light', WARM, x, 1.2, 0.42, 3.7, 1.9, 0.08)
    box('stall', WOOD, x, 0.2, 3.3, 3.6, 0.8, 1.3)
    goods = [ORANGE, GREENC, REDC, GOLDC, GREENC, ORANGE, REDC]
    for k in range(3):
        box('crate', [goods[i], goods[(i + 2) % 7], goods[(i + 5) % 7]][k], x - 1.15 + k * 1.15, 1.0, 3.3, 0.95, 0.26, 1.05)
    box('lamp', WARM, x, 3.05, 3.2, 0.7, 0.16, 0.3, bottom=True)
box('sign-board', BLUEC, 0, 4.35, 6.4, 11.0, 1.7, 0.2, bottom=True)
sign('name', '道の駅 稲穂', INK, 0, 5.2, 6.52, 1.35)
for i in range(6):
    x = -17.5 + i * 7.0
    box('flag-pole', STONE, x, -1, 7.7, 0.06, 5.0, 0.06)
    box('flag', [REDC, GREENC, ORANGE, BLUEC, REDC, GOLDC][i], x + 0.36, 1.5, 7.7, 0.66, 2.3, 0.03, bottom=True)
collider(0, -2.6, 34.0, 6.0, -3, 8)
collider(0, 3.3, 33.0, 1.4, 0, 1.4)
for i in range(8):
    collider(-16.4 + i * 4.68, 4.9, 0.4, 0.4, 0, 4)
for x in (-12, -4, 4, 12):
    light(x, 3.0, 5.6, (1.8, 1.25, 0.65), 12)
save('farm_market')
