/**
 * Cuts a mesh that holds one thing for the whole map (every bridge, every lamp) into squares, so that each camera, the shadow maps' too, is
 * given only the squares it sees: three.js leaves out a mesh whose sphere is outside the view, and the whole map's never is.
 */

import * as THREE from 'three';
import { boundGeometry } from '../render/builder.js';

/**
 * @param {THREE.Mesh} mesh merged triangles, without an index or with one, one material or groups
 * @param {number} size side of a square, meters
 * @returns {THREE.Mesh[]} in its place, on the same materials
 */
export function cutMesh(mesh, size) {
  const geo = mesh.geometry;
  const at = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('position'));
  const index = geo.index;
  const count = index ? index.count : at.count;
  const groups = geo.groups.length ? geo.groups : [{ start: 0, count, materialIndex: 0 }];
  /** @type {Map<string, { start: number, count: number, materialIndex: number, list: number[] }[]>} */
  const cells = new Map();
  const v = (/** @type {number} */ i) => (index ? index.getX(i) : i);
  for (const g of groups) {
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const [a, b, c] = [v(i), v(i + 1), v(i + 2)];
      const key = `${Math.floor((at.getX(a) + at.getX(b) + at.getX(c)) / 3 / size)},${Math.floor((at.getZ(a) + at.getZ(b) + at.getZ(c)) / 3 / size)}`;
      let parts = cells.get(key);
      if (!parts) cells.set(key, (parts = []));
      let part = parts[parts.length - 1];
      if (!part || part.materialIndex !== g.materialIndex) parts.push((part = { start: 0, count: 0, materialIndex: g.materialIndex ?? 0, list: [] }));
      part.list.push(a, b, c);
    }
  }
  return [...cells.values()].map((parts) => {
    const verts = parts.flatMap((p) => p.list);
    const out = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geo.attributes)) {
      const from = /** @type {THREE.BufferAttribute} */ (attr);
      const n = from.itemSize;
      const to = new /** @type {any} */ (from.array.constructor)(verts.length * n);
      for (let i = 0; i < verts.length; i++) for (let j = 0; j < n; j++) to[i * n + j] = from.array[verts[i] * n + j];
      out.setAttribute(name, new THREE.BufferAttribute(to, n, from.normalized));
    }
    let start = 0;
    if (Array.isArray(mesh.material)) for (const p of parts) { out.addGroup(start, p.list.length, p.materialIndex); start += p.list.length; }
    boundGeometry(out);
    const piece = new THREE.Mesh(out, mesh.material);
    piece.name = mesh.name;
    return piece;
  });
}

/** A part of a mesh that covers less than this share of its surface is not drawn from afar: a shop's sign, a curb, a window sill. */
const LEAST = 0.07;

/**
 * The parts (groups) of a mesh that make its shape. Each part is a draw call, and a town block has a dozen, most of them a pixel wide from 500 m.
 * @param {THREE.Mesh} mesh @returns {THREE.GeometryGroup[] | null} null if there is nothing to leave out
 */
export function mainGroups(mesh) {
  const geo = mesh.geometry;
  const at = /** @type {THREE.BufferAttribute} */ (geo.getAttribute('position'));
  if (geo.groups.length < 2 || !Array.isArray(mesh.material)) return null;
  const p = at.array;
  const v = (/** @type {number} */ i) => 3 * (geo.index ? geo.index.getX(i) : i);
  const area = geo.groups.map((g) => {
    let sum = 0;
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const [a, b, c] = [v(i), v(i + 1), v(i + 2)];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [wx, wy, wz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      sum += Math.sqrt((uy * wz - uz * wy) ** 2 + (uz * wx - ux * wz) ** 2 + (ux * wy - uy * wx) ** 2);
    }
    return sum;
  });
  const all = area.reduce((x, y) => x + y, 0);
  const main = geo.groups.filter((_, i) => area[i] > all * LEAST);
  return main.length < geo.groups.length ? main : null;
}
