/**
 * Pure footprint rings and geometric helpers for office blocks, apartment buildings and towers.
 * Every ring runs counter-clockwise when viewed from +Y above (+X right, +Z toward the street).
 */

/** @typedef {[number, number]} V2 */
/** @typedef {'cut' | 'round' | 'corner' | 'bay' | 'step' | 'hex'} PlanKind */
/** @typedef {'front' | 'cornerF' | 'right' | 'left' | 'cornerB' | 'back' | 'bay' | 'step'} EdgeKind */
/**
 * @typedef {{
 *   kind: PlanKind,
 *   pts: V2[],
 *   edges: EdgeKind[],
 *   round: boolean[],
 *   frontStraight: [number, number],
 *   frontZ: number,
 *   cornerArcs: V2[][],
 *   cLeft: number,
 *   cRight: number,
 *   cBack: number,
 *   bay: { half: number, dx: number, out: number } | null,
 *   step: { side: -1 | 1, zCut: number, inset: number, cut: number } | null,
 *   bounds: { x0: number, x1: number, z0: number, z1: number }
 * }} Plan
 */

/** @type {PlanKind[]} */
export const BLOCK_PLANS = ['cut', 'round', 'corner', 'bay', 'step'];
/** @type {PlanKind[]} */
export const TOWER_PLANS = ['cut', 'round', 'hex'];

/**
 * Picks the plan name for a building seed.
 * @param {number} seed @param {boolean} isTower
 * @returns {PlanKind}
 */
export function buildingPlanKind(seed, isTower) {
  const s = (seed | 0) >>> 0;
  return isTower ? TOWER_PLANS[s % 3] : BLOCK_PLANS[s % 5];
}

/**
 * Unit outward XZ normal for a directed edge `a -> b` on a CCW-from-above ring.
 * @param {V2} a @param {V2} b
 * @returns {V2}
 */
export function edgeNormal(a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  return [-dz / len, dx / len];
}

/**
 * Signed area in XZ; positive when the ring runs counter-clockwise viewed from +Y.
 * @param {V2[]} pts
 */
export function ringArea(pts) {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += b[0] * a[1] - a[0] * b[1];
  }
  return sum * 0.5;
}

/**
 * Outward unit miter normal and scale factor at each vertex of a ring.
 * @param {V2[]} pts @param {boolean} [closed]
 * @returns {{ nx: number, nz: number, s: number }[]}
 */
export function ringMiters(pts, closed = true) {
  const n = pts.length;
  /** @type {V2[]} */
  const en = [];
  for (let i = 0; i < n; i++) {
    if (!closed && i === n - 1) en.push(en[n - 2] || [0, 1]);
    else en.push(edgeNormal(pts[i], pts[(i + 1) % n]));
  }
  /** @type {{ nx: number, nz: number, s: number }[]} */
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!closed && i === 0) {
      out.push({ nx: en[0][0], nz: en[0][1], s: 1 });
      continue;
    }
    if (!closed && i === n - 1) {
      out.push({ nx: en[n - 2][0], nz: en[n - 2][1], s: 1 });
      continue;
    }
    const p = en[(i + n - 1) % n];
    const q = en[i];
    const mx = p[0] + q[0];
    const mz = p[1] + q[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-5) {
      out.push({ nx: q[0], nz: q[1], s: 1 });
      continue;
    }
    const nx = mx / ml;
    const nz = mz / ml;
    const dot = nx * q[0] + nz * q[1];
    out.push({ nx, nz, s: 1 / Math.max(0.55, dot) });
  }
  return out;
}

/**
 * Offsets a ring inward (positive `amount`) or outward (negative) along its miter normals.
 * @param {V2[]} pts @param {number} amount
 * @returns {V2[]}
 */
export function insetRing(pts, amount) {
  const m = ringMiters(pts, true);
  return pts.map((p, i) => [p[0] - m[i].nx * amount * m[i].s, p[1] - m[i].nz * amount * m[i].s]);
}

/**
 * Offsets an open polyline inward by `amount` along its miter normals.
 * @param {V2[]} pts @param {number} amount
 * @returns {V2[]}
 */
export function insetArc(pts, amount) {
  const m = ringMiters(pts, false);
  return pts.map((p, i) => [p[0] - m[i].nx * amount * m[i].s, p[1] - m[i].nz * amount * m[i].s]);
}

/**
 * Scales a plan ring uniformly about (0, 0).
 * @param {Plan} plan @param {number} k
 * @returns {Plan}
 */
export function scalePlan(plan, k) {
  return {
    ...plan,
    pts: plan.pts.map((p) => [p[0] * k, p[1] * k]),
    edges: [...plan.edges],
    round: [...plan.round],
    frontStraight: [plan.frontStraight[0] * k, plan.frontStraight[1] * k],
    frontZ: plan.frontZ * k,
    cornerArcs: plan.cornerArcs.map((arc) => arc.map((p) => [p[0] * k, p[1] * k])),
    cLeft: plan.cLeft * k,
    cRight: plan.cRight * k,
    cBack: plan.cBack * k,
    bay: plan.bay ? { half: plan.bay.half * k, dx: plan.bay.dx * k, out: plan.bay.out * k } : null,
    step: plan.step ? { ...plan.step, zCut: plan.step.zCut * k, inset: plan.step.inset * k, cut: plan.step.cut * k } : null,
    bounds: {
      x0: plan.bounds.x0 * k,
      x1: plan.bounds.x1 * k,
      z0: plan.bounds.z0 * k,
      z1: plan.bounds.z1 * k,
    },
  };
}

/**
 * Builds an arc from `a0` to `a1` in `steps` chords around `(cx, cz)` using `(sin a, cos a)`.
 * @param {number} cx @param {number} cz @param {number} r @param {number} a0 @param {number} a1 @param {number} steps
 * @returns {V2[]}
 */
function arcPts(cx, cz, r, a0, a1, steps) {
  /** @type {V2[]} */
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + (i / steps) * (a1 - a0);
    out.push([cx + Math.sin(a) * r, cz + Math.cos(a) * r]);
  }
  return out;
}

/**
 * Tests whether `(cx, cz)` lies strictly inside every directed edge of a CCW-from-above ring.
 * @param {V2[]} pts @param {number} cx @param {number} cz
 */
export function inKernel(pts, cx, cz) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const [nx, nz] = edgeNormal(a, b);
    if ((cx - a[0]) * nx + (cz - a[1]) * nz >= -1e-6) return false;
  }
  return true;
}

/**
 * Computes the geometric center of a plan's bounding box.
 * @param {Plan} plan
 * @returns {V2}
 */
export function planCenter(plan) {
  return [(plan.bounds.x0 + plan.bounds.x1) * 0.5, (plan.bounds.z0 + plan.bounds.z1) * 0.5];
}

/**
 * Generates a building footprint plan inside `bounds` (defaults to `[-hw, hw] x [-hd, hd]`).
 * @param {number} hw @param {number} hd @param {number} seed
 * @param {{ isTower?: boolean, forceKind?: PlanKind, upper?: boolean, bounds?: { x0: number, x1: number, z0: number, z1: number } }} [opts]
 * @returns {Plan}
 */
export function makePlan(hw, hd, seed, opts = {}) {
  const s = (seed | 0) >>> 0;
  const isTower = !!opts.isTower;
  const bounds = opts.bounds ?? { x0: -hw, x1: hw, z0: -hd, z1: hd };
  const { x0, x1, z0, z1 } = bounds;
  const w = x1 - x0;
  const d = z1 - z0;
  const kind = opts.forceKind ?? buildingPlanKind(s, isTower);
  const clampCut = (/** @type {number} */ v) => Math.min(v, w * 0.35, d * 0.35);

  /** @type {V2[]} */
  const pts = [];
  /** @type {EdgeKind[]} */
  const edges = [];
  /** @type {boolean[]} */
  const round = [];
  /** @type {V2[][]} */
  const cornerArcs = [];

  /** @param {V2} p @param {EdgeKind} e @param {boolean} isRound */
  const add = (p, e, isRound = false) => {
    pts.push(p);
    edges.push(e);
    round.push(isRound);
  };

  /** @param {V2[]} arc @param {EdgeKind} e @param {boolean} isRound */
  const addArc = (arc, e, isRound) => {
    if (isRound) cornerArcs.push(arc);
    for (let i = 0; i < arc.length - 1; i++) add(arc[i], e, isRound);
  };

  let cLeft = clampCut(0.9);
  let cRight = cLeft;
  let cBack = cLeft;
  /** @type {Plan['bay']} */
  let bay = null;
  /** @type {Plan['step']} */
  let step = null;
  let frontX0 = x0 + cLeft;
  let frontX1 = x1 - cRight;

  if (kind === 'hex') {
    const c = Math.min(0.3 * Math.min(w * 0.5, d * 0.5), w * 0.42, d * 0.42);
    cLeft = cRight = cBack = c;
    frontX0 = x0 + c;
    frontX1 = x1 - c;
    add([x0, z1 - c], 'cornerF');
    add([x0 + c, z1], 'front');
    add([x1 - c, z1], 'cornerF');
    add([x1, z1 - c], 'right');
    add([x1, z0 + c], 'cornerB');
    add([x1 - c, z0], 'back');
    add([x0 + c, z0], 'cornerB');
    add([x0, z0 + c], 'left');
  } else if (kind === 'round') {
    const r = Math.min(3, 0.22 * w, 0.22 * d);
    cLeft = cRight = r;
    cBack = clampCut(0.5);
    frontX0 = x0 + r;
    frontX1 = x1 - r;
    addArc(arcPts(x0 + r, z1 - r, r, Math.PI * 1.5, Math.PI * 2, 6), 'cornerF', true);
    add([x0 + r, z1], 'front');
    addArc(arcPts(x1 - r, z1 - r, r, 0, Math.PI * 0.5, 6), 'cornerF', true);
    add([x1, z1 - r], 'right');
    add([x1, z0 + cBack], 'cornerB');
    add([x1 - cBack, z0], 'back');
    add([x0 + cBack, z0], 'cornerB');
    add([x0, z0 + cBack], 'left');
  } else if (kind === 'corner') {
    const leftRound = ((s >>> 3) & 1) === 0;
    const r = Math.min(5, 0.38 * w, 0.38 * d);
    const cb = clampCut(0.5);
    cBack = cb;
    if (leftRound) {
      cLeft = r;
      cRight = cb;
      frontX0 = x0 + r;
      frontX1 = x1 - cb;
      addArc(arcPts(x0 + r, z1 - r, r, Math.PI * 1.5, Math.PI * 2, 8), 'cornerF', true);
      add([x0 + r, z1], 'front');
      add([x1 - cb, z1], 'cornerF');
      add([x1, z1 - cb], 'right');
    } else {
      cLeft = cb;
      cRight = r;
      frontX0 = x0 + cb;
      frontX1 = x1 - r;
      add([x0, z1 - cb], 'cornerF');
      add([x0 + cb, z1], 'front');
      addArc(arcPts(x1 - r, z1 - r, r, 0, Math.PI * 0.5, 8), 'cornerF', true);
      add([x1, z1 - r], 'right');
    }
    add([x1, z0 + cb], 'cornerB');
    add([x1 - cb, z0], 'back');
    add([x0 + cb, z0], 'cornerB');
    add([x0, z0 + cb], 'left');
  } else if (kind === 'bay') {
    const c = clampCut(0.9);
    cLeft = cRight = cBack = c;
    frontX0 = x0 + c;
    frontX1 = x1 - c;
    const midX = (x0 + x1) * 0.5;
    const frac = 0.4 + ((s >>> 4) % 16) * 0.01;
    const maxHalf = Math.max(0.6, (frontX1 - frontX0) * 0.5 - 0.5);
    const half = Math.min(w * 0.5 * frac, maxHalf);
    const out = 0.7;
    const dx = Math.min(out / Math.tan(Math.PI / 3), half * 0.42);
    if (opts.upper && half > 0.9) bay = { half, dx, out };
    add([x0, z1 - c], 'cornerF');
    if (bay) {
      add([x0 + c, z1], 'front');
      add([midX - half, z1], 'bay');
      add([midX - half + dx, z1 + out], 'bay');
      add([midX + half - dx, z1 + out], 'bay');
      add([midX + half, z1], 'front');
    } else {
      add([x0 + c, z1], 'front');
    }
    add([x1 - c, z1], 'cornerF');
    add([x1, z1 - c], 'right');
    add([x1, z0 + c], 'cornerB');
    add([x1 - c, z0], 'back');
    add([x0 + c, z0], 'cornerB');
    add([x0, z0 + c], 'left');
  } else if (kind === 'step') {
    const c = clampCut(0.6);
    cLeft = cRight = cBack = c;
    const side = /** @type {-1 | 1} */ (((s >>> 3) & 1) === 0 ? 1 : -1);
    const inset = Math.min(1.2, Math.max(0, w - c * 2 - 2.6));
    const zCut = Math.min(z1 - c - 0.6, z1 - d / 3);
    if (opts.upper && inset > 0.3 && zCut > z0 + c + 0.6) {
      step = { side, zCut, inset, cut: c };
    }
    if (!step) {
      frontX0 = x0 + c;
      frontX1 = x1 - c;
      add([x0, z1 - c], 'cornerF');
      add([x0 + c, z1], 'front');
      add([x1 - c, z1], 'cornerF');
      add([x1, z1 - c], 'right');
      add([x1, z0 + c], 'cornerB');
      add([x1 - c, z0], 'back');
      add([x0 + c, z0], 'cornerB');
      add([x0, z0 + c], 'left');
    } else if (side > 0) {
      frontX0 = x0 + c;
      frontX1 = x1 - inset - c;
      add([x0, z1 - c], 'cornerF');
      add([x0 + c, z1], 'front');
      add([x1 - inset - c, z1], 'cornerF');
      add([x1 - inset, z1 - c], 'step');
      add([x1 - inset, zCut], 'step');
      add([x1, zCut], 'right');
      add([x1, z0 + c], 'cornerB');
      add([x1 - c, z0], 'back');
      add([x0 + c, z0], 'cornerB');
      add([x0, z0 + c], 'left');
    } else {
      frontX0 = x0 + inset + c;
      frontX1 = x1 - c;
      add([x0 + inset, z1 - c], 'cornerF');
      add([x0 + inset + c, z1], 'front');
      add([x1 - c, z1], 'cornerF');
      add([x1, z1 - c], 'right');
      add([x1, z0 + c], 'cornerB');
      add([x1 - c, z0], 'back');
      add([x0 + c, z0], 'cornerB');
      add([x0, z0 + c], 'left');
      add([x0, zCut], 'step');
      add([x0 + inset, zCut], 'step');
    }
  } else {
    const c = clampCut(0.9);
    cLeft = cRight = cBack = c;
    frontX0 = x0 + c;
    frontX1 = x1 - c;
    add([x0, z1 - c], 'cornerF');
    add([x0 + c, z1], 'front');
    add([x1 - c, z1], 'cornerF');
    add([x1, z1 - c], 'right');
    add([x1, z0 + c], 'cornerB');
    add([x1 - c, z0], 'back');
    add([x0 + c, z0], 'cornerB');
    add([x0, z0 + c], 'left');
  }

  return { kind, pts, edges, round, frontStraight: [frontX0, frontX1], frontZ: z1, cornerArcs, cLeft, cRight, cBack, bay, step, bounds };
}
