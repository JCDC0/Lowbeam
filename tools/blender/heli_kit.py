"""The shapes the attack helicopters are made of (heli_hunter.py, heli_gunship.py). Run after kit.py, in the same names."""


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
