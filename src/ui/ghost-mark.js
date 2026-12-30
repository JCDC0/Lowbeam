/**
 * The mark of STEALTH's ghost car on both maps: a pale outline of a car's arrow in a ring that blinks, with one that lags behind it.
 * @param {CanvasRenderingContext2D} g moved to its place @param {number} yaw as the canvas turns, 0 to the right @param {number} size pixels @param {number} time seconds
 */
export function ghostMark(g, yaw, size, time) {
  const on = (time * 2.6) % 1 < 0.62;
  const wave = (time * 1.3) % 1;
  g.lineWidth = size * 0.2;
  g.strokeStyle = `rgba(120, 200, 255, ${(1 - wave).toFixed(2)})`;
  g.beginPath();
  g.arc(0, 0, size * (0.9 + 1.5 * wave), 0, Math.PI * 2);
  g.stroke();
  g.rotate(yaw);
  for (const [back, alpha] of [[size * 0.9, 0.3], [0, on ? 1 : 0.35]]) {
    g.beginPath();
    g.moveTo(size - back, 0);
    g.lineTo(-size * 0.8 - back, -size * 0.75);
    g.lineTo(-size * 0.35 - back, 0);
    g.lineTo(-size * 0.8 - back, size * 0.75);
    g.closePath();
    g.fillStyle = `rgba(90, 170, 255, ${(0.6 * alpha).toFixed(2)})`;
    g.strokeStyle = `rgba(226, 240, 255, ${alpha})`;
    g.fill();
    g.stroke();
  }
}
