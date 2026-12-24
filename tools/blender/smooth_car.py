"""
Rounds a car model the game already has: reads assets/models/<in>.json, bevels its hard body edges,
subdivides the panels so arches and roof lines curve, and writes assets/models/<out>.json in the same
form (parts by material name, the car's own frame). One script for every car instead of remodeling each.

  blender --background --factory-startup --python tools/blender/smooth_car.py -- tsurugi_gtx hayate_rs4
  blender --background --factory-startup --python tools/blender/smooth_car.py -- --light police_cruiser_full kenney_taxi
  blender --background --factory-startup --python tools/blender/smooth_car.py -- --most=13000 senko_rs

Each <name>.json becomes <name>_smooth.json; the original stays, as the source. `--light` is for the traffic, where
many are drawn at once and the bodies are simple: the edges are rounded and the panels stay flat (curved, a van
turns into a balloon). `--most=N` is for a body whose source is already fine (hero_kit.py's): the rounded parts lose
their flattest triangles until the whole car has about N. The result has no normals or uvs: the game makes
its own (`smoothNormals`).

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
SHARP = math.radians(26)
MERGE = 0.0009
# How near the paint (m) a corner of another part lies on it, and how long its edges may stay on a curve.
ON = 0.03
# The least a line stands off the paint, so a curved panel never swallows it.
PROUD = 0.006
# A lens stands further off: it often wraps a corner, where the curved paint bulges most.
LENS = {'tail', 'lamp', 'lens', 'signal'}
LENS_PROUD = 0.02

names = sys.argv[sys.argv.index('--') + 1:]
LIGHT = '--light' in names
MOST = next((int(n[7:]) for n in names if n.startswith('--most=')), 0)
ROUND = {'paint', 'accent'} if LIGHT else {'paint', 'accent', 'chrome'}
LONG = 0.05
BEVEL = 0.03 if LIGHT else 0.016
SHORT = 0.05 if LIGHT else 0


def part_mesh(model, group):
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
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(2 if LIGHT else 0.6), verts=bm.verts, edges=bm.edges)
    bm.normal_update()
    # Loose pieces one at a time: the narrowest gap in a piece limits the bevel of all of it.
    todo, pieces = set(bm.faces), []
    while todo:
        piece, edge = set(), [todo.pop()]
        while edge:
            f = edge.pop()
            piece.add(f)
            for n in {g for e in f.edges for g in e.link_faces} & todo:
                todo.discard(n)
                edge.append(n)
        # Handles, rungs and badges stay as they are in the traffic: nobody sees their edges.
        size = [max(v.co[k] for f in piece for v in f.verts) - min(v.co[k] for f in piece for v in f.verts) for k in range(3)]
        if not LIGHT or math.hypot(*size) > 0.8:
            pieces.append({e for f in piece for e in f.edges})
    for edges in pieces:
        hard = [e for e in edges if e.is_valid and len(e.link_faces) == 2 and e.calc_face_angle(0) > SHARP and e.calc_length() > SHORT]
        if hard:
            bmesh.ops.bevel(bm, geom=hard, offset=BEVEL, offset_type='OFFSET', segments=2, profile=0.6, affect='EDGES', clamp_overlap=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=MERGE)
    if LIGHT:
        return bm
    # Even quads curve evenly: long fans of triangles leave dents in a door.
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=math.radians(12), angle_shape_threshold=math.radians(70))
    me = bpy.data.meshes.new('part')
    bm.to_mesh(me)
    ob = bpy.data.objects.new('part', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('curve', 'SUBSURF')
    mod.levels = 1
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


def follow(bm, old, new, proud):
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
            v.co = to + face * (max(up, proud) if up > -0.004 else up) + (v.co - at - out * up)


def clear_lenses(bm, lenses):
    """Presses the paint in behind every lens, where the curve bulged through it."""
    for v in bm.verts:
        for tree in lenses:
            at, out, _, _ = tree.find_nearest(v.co, 0.05)
            if at is not None and (v.co - at).dot(out) > -0.012:
                v.co -= out * ((v.co - at).dot(out) + 0.012)


def thinned(bm, share):
    """The mesh with about `share` of its triangles, the flattest gone first, the two sides alike."""
    me = bpy.data.meshes.new('part')
    bm.to_mesh(me)
    ob = bpy.data.objects.new('part', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('thin', 'DECIMATE')
    mod.ratio = share
    mod.use_symmetry = True
    mod.symmetry_axis = 'X'
    out = bmesh.new()
    out.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(ob)
    return out


def smooth(name):
    with open(os.path.join(ROOT, name + '.json')) as f:
        model = json.load(f)
    old_paint = new_paint = None
    for g in model['groups']:
        if model['materials'][g['material']]['name'] == 'paint':
            old_paint = BVHTree.FromBMesh(part_mesh(model, g))
            new_paint = BVHTree.FromBMesh(rounded(part_mesh(model, g)))
    lenses = []
    for g in model['groups']:
        if not LIGHT and model['materials'][g['material']]['name'] in LENS:
            bm = part_mesh(model, g)
            follow(bm, old_paint, new_paint, LENS_PROUD)
            lenses.append(BVHTree.FromBMesh(bm))
    parts = []
    for g in model['groups']:
        part = model['materials'][g['material']]['name']
        bm = part_mesh(model, g)
        if part in ROUND:
            bm = rounded(bm)
            clear_lenses(bm, lenses)
        elif not LIGHT:
            follow(bm, old_paint, new_paint, LENS_PROUD if part in LENS else PROUD)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        parts.append((g, part, bm))
    curved = sum(len(bm.faces) for _, part, bm in parts if part in ROUND)
    rest = sum(len(bm.faces) for _, part, bm in parts if part not in ROUND)
    position, groups = [], []
    for g, part, bm in parts:
        if MOST and part in ROUND and rest + curved > MOST:
            bm = thinned(bm, max(0.1, (MOST - rest) / curved))
        start = len(position) // 3
        for f in bm.faces:
            if f.calc_area() < 1e-7:
                continue
            for v in f.verts:
                position.extend(round(c, 3 if LIGHT else 4) for c in v.co)
        groups.append({**g, 'start': start, 'count': len(position) // 3 - start})
    print(name, len(model['position']) // 9, '->', len(position) // 9)
    model.update(name=name + '_smooth', position=position, normal=[], uv=[], groups=groups)
    with open(os.path.join(ROOT, name + '_smooth.json'), 'w', newline='\n') as f:
        json.dump(model, f, separators=(',', ':'))


for n in names:
    if not n.startswith('--'):
        smooth(n)
