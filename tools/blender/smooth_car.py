"""
Rounds a car model the game already has: reads assets/models/<in>.json, bevels its hard body edges,
subdivides the panels so arches and roof lines curve, and writes assets/models/<out>.json in the same
form (parts by material name, the car's own frame). One script for every car instead of remodeling each.

  blender --background --factory-startup --python tools/blender/smooth_car.py -- tsurugi_gtx tsurugi_smooth

Only `ROUND` parts are beveled and curved. What lies on the paint (door lines, lamps, badges) is moved
with it, at the height it had over the old surface.
"""

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils.bvhtree import BVHTree

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'models')
ROUND = {'paint', 'accent', 'chrome'}
BEVEL = 0.016
SHARP = math.radians(26)
MERGE = 0.0009
# How near the paint (m) a corner of another part lies on it, and how long its edges may stay on a curve.
ON = 0.03
LONG = 0.05
# The least a line stands off the paint, so a curved panel never swallows it.
PROUD = 0.006

args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[0], args[1]
levels = int(args[2]) if len(args) > 2 else 1
with open(os.path.join(ROOT, src + '.json')) as f:
    model = json.load(f)


def part_mesh(group):
    """One part's triangles as a bmesh with its loose corners joined and flat triangles merged into panels."""
    bm = bmesh.new()
    p = model['position']
    for t in range(group['start'], group['start'] + group['count'], 3):
        bm.faces.new([bm.verts.new(p[k * 3:k * 3 + 3]) for k in range(t, t + 3)])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=MERGE)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=MERGE)
    return bm


def rounded(bm):
    """Bevels the hard edges and curves the panels between them."""
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.6), verts=bm.verts, edges=bm.edges)
    bm.normal_update()
    hard = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > SHARP]
    bmesh.ops.bevel(bm, geom=hard, offset=BEVEL, offset_type='OFFSET', segments=2, profile=0.6, affect='EDGES', clamp_overlap=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=MERGE)
    # Even quads curve evenly: long fans of triangles leave dents in a door.
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=math.radians(12), angle_shape_threshold=math.radians(70))
    if not levels:
        return bm
    me = bpy.data.meshes.new('part')
    bm.to_mesh(me)
    ob = bpy.data.objects.new('part', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('curve', 'SUBSURF')
    mod.levels = levels
    mod.boundary_smooth = 'PRESERVE_CORNERS'
    crease = me.attributes.new('crease_edge', 'FLOAT', 'EDGE')
    for e in me.edges:
        crease.data[e.index].value = 0.0
    for i, e in enumerate(bm.edges):
        if e.is_boundary:
            crease.data[i].value = 1.0
    out = bmesh.new()
    out.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(ob)
    return out


def follow(bm, old, new):
    """Keeps what lies on the paint on it: each corner goes to the same height over the new surface."""
    for _ in range(5):
        edges = [e for e in bm.edges if e.calc_length() > LONG and all(old.find_nearest(v.co, ON)[0] is not None for v in e.verts)]
        if not edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1)
        bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        at, out, _, _ = old.find_nearest(v.co, ON)
        if at is None:
            continue
        up = (v.co - at).dot(out)
        to, face, _, _ = new.find_nearest(at, 0.1)
        if to is not None:
            v.co = to + face * (max(up, PROUD) if up > 0.002 else up) + (v.co - at - out * up)


old_paint = new_paint = None
for g in model['groups']:
    if model['materials'][g['material']]['name'] == 'paint':
        old_paint = BVHTree.FromBMesh(part_mesh(g))
        new_paint = BVHTree.FromBMesh(rounded(part_mesh(g)))

position, normal, uv, groups = [], [], [], []
for g in model['groups']:
    name = model['materials'][g['material']]['name']
    bm = part_mesh(g)
    if name in ROUND:
        bm = rounded(bm)
    elif old_paint:
        follow(bm, old_paint, new_paint)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    start = len(position) // 3
    for f in bm.faces:
        if f.calc_area() < 1e-7:
            continue
        for v in f.verts:
            position.extend(round(c, 4) for c in v.co)
            normal.extend(round(c, 3) for c in f.normal)
            uv.extend((0, 0))
    groups.append({**g, 'start': start, 'count': len(position) // 3 - start})
    print(name, g['count'] // 3, '->', groups[-1]['count'] // 3)

model.update(name=dst, position=position, normal=normal, uv=uv, groups=groups)
with open(os.path.join(ROOT, dst + '.json'), 'w') as f:
    json.dump(model, f, separators=(',', ':'))
print('triangles', len(position) // 9)
