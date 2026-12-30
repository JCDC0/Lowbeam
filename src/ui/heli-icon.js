/**
 * The police helicopters on the minimap and the map, seen from above with their rotors turning: the hunter (red, stub
 * wings with mines), the spotter with the searchlight (white) and the carrier (two rotors, longer; its load under it).
 */

const LOOK = {
  hunter: { body: '#ff3b45', trim: '#ffd0d3', length: 1.05 },
  gunship: { body: '#c01226', trim: '#ffe3e3', length: 1.28 },
  spotter: { body: '#eef3fa', trim: '#2b7fff', length: 1 },
  carrier: { body: '#9fc0ff', trim: '#eef3fa', length: 1.3 },
};
const EDGE = 'rgba(5, 8, 14, 0.92)';

/**
 * Draws one at the origin, its nose along +x.
 * @param {CanvasRenderingContext2D} g @param {'hunter' | 'spotter' | 'gunship' | 'carrier' | undefined} type
 * @param {number} size from the middle to the nose, px @param {number} time seconds, for the rotors
 */
export function heliIcon(g, type, size, time) {
  const kind = type ?? 'spotter';
  const { body, trim, length } = LOOK[kind];
  const u = size * length;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const hull = () => {
    g.beginPath();
    if (kind === 'carrier') {
      g.moveTo(u, 0);
      g.quadraticCurveTo(u, -u * 0.3, u * 0.6, -u * 0.3);
      g.lineTo(-u * 0.75, -u * 0.3);
      g.quadraticCurveTo(-u, -u * 0.26, -u, 0);
      g.quadraticCurveTo(-u, u * 0.26, -u * 0.75, u * 0.3);
      g.lineTo(u * 0.6, u * 0.3);
      g.quadraticCurveTo(u, u * 0.3, u, 0);
    } else {
      const w = kind === 'hunter' || kind === 'gunship' ? 0.24 : 0.34;
      g.moveTo(u, 0);
      g.quadraticCurveTo(u * 0.8, -u * w, u * 0.25, -u * w);
      g.quadraticCurveTo(-u * 0.2, -u * w, -u * 0.35, -u * 0.09);
      g.lineTo(-u * 1.1, -u * 0.06);
      g.lineTo(-u * 1.2, -u * 0.26);
      g.lineTo(-u * 1.36, -u * 0.26);
      g.lineTo(-u * 1.36, u * 0.26);
      g.lineTo(-u * 1.2, u * 0.26);
      g.lineTo(-u * 1.1, u * 0.06);
      g.lineTo(-u * 0.35, u * 0.09);
      g.quadraticCurveTo(-u * 0.2, u * w, u * 0.25, u * w);
      g.quadraticCurveTo(u * 0.8, u * w, u, 0);
    }
    g.closePath();
  };
  if (kind === 'hunter' || kind === 'gunship') {
    for (const [color, wide] of [[EDGE, 0.34], [body, 0.17]]) {
      g.strokeStyle = /** @type {string} */ (color);
      g.lineWidth = u * /** @type {number} */ (wide);
      g.beginPath();
      g.moveTo(-u * 0.02, -u * 0.62);
      g.lineTo(-u * 0.02, u * 0.62);
      g.stroke();
    }
  }
  hull();
  g.strokeStyle = EDGE;
  g.lineWidth = Math.max(1.6, u * 0.22);
  g.stroke();
  g.fillStyle = body;
  g.fill();
  g.fillStyle = kind === 'spotter' ? trim : EDGE;
  g.beginPath();
  g.ellipse(u * 0.58, 0, u * 0.2, u * (kind === 'hunter' ? 0.11 : 0.17), 0, 0, Math.PI * 2);
  g.fill();
  const hubs = kind === 'carrier' ? [u * 0.62, -u * 0.68] : [u * 0.12];
  hubs.forEach((x, k) => {
    const r = u * (kind === 'carrier' ? 0.78 : 1.02);
    g.fillStyle = 'rgba(225, 235, 250, 0.16)';
    g.beginPath();
    g.arc(x, 0, r, 0, Math.PI * 2);
    g.fill();
    const a = time * 9 * (k ? -1 : 1) + k;
    g.strokeStyle = kind === 'hunter' ? trim : 'rgba(238, 243, 250, 0.95)';
    g.lineWidth = Math.max(1, u * 0.1);
    g.beginPath();
    for (const q of [0, Math.PI / 2]) {
      g.moveTo(x + Math.cos(a + q) * r, Math.sin(a + q) * r);
      g.lineTo(x - Math.cos(a + q) * r, -Math.sin(a + q) * r);
    }
    g.stroke();
  });
}
