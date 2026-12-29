// Small map: the view direction points up, the animal stays in the middle.

export class Minimap {
  constructor(canvas, label, trees) {
    Object.assign(this, { canvas, label, trees }); this.c = canvas.getContext("2d");
    const css = getComputedStyle(canvas), v = (n) => css.getPropertyValue(n).trim(); this.ink = { ground: v("--map-ground"), crown: v("--map-crown"), trunk: v("--map-trunk"), nest: v("--map-nest"), family: v("--map-family"), mud: v("--map-mud"), acorn: v("--map-acorn"), other: v("--map-other"), danger: v("--map-danger"), me: v("--ink"), edge: v("--surface") };
  }
  /* range: metres from the centre to the edge, nest: { x, y, z, name }, marks: { x, z, color, r, vague } */
  draw({ pos, fwd, yaw, marks, nest, range: RANGE }) {
    const { canvas, c, ink } = this, ratio = Math.min(devicePixelRatio, 2), W = canvas.clientWidth, R = W / 2, k = R / RANGE, cs = Math.cos(yaw), sn = Math.sin(yaw);
    if (canvas.width !== W * ratio) canvas.width = canvas.height = W * ratio;
    const at = (x, z) => { const dx = x - pos.x, dz = z - pos.z; return [(dx * cs - dz * sn) * k, (dx * sn + dz * cs) * k]; }, dot = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, 6.2832); c.fillStyle = fill; c.fill(); };
    c.setTransform(ratio, 0, 0, ratio, R * ratio, R * ratio); c.clearRect(-R, -R, W, W); c.save(); dot(0, 0, R, ink.ground); c.clip();
    const near = this.trees.filter((t) => Math.hypot(t.x - pos.x, t.z - pos.z) < RANGE + 8);
    c.globalAlpha = 0.35; for (const t of near) dot(...at(t.x, t.z), t.crown * k, ink.crown);
    c.globalAlpha = 1; for (const t of near) dot(...at(t.x, t.z), Math.max(1.5, t.R * 1.3 * k), ink.trunk);
    for (const m of marks) { c.globalAlpha = m.vague ? 0.45 : 1; dot(...at(m.x, m.z), m.vague ? m.vague * k : m.r, ink[m.color]); } c.globalAlpha = 1;
    c.restore();
    // the nest: a little house, held at the edge when it is further away
    let [x, y] = at(nest.x, nest.z); const far = Math.hypot(x, y), max = R - 11; if (far > max) { x *= max / far; y *= max / far; }
    dot(x, y, 10, ink.edge); dot(x, y, 8.5, ink.nest); c.fillStyle = ink.edge; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 5, y); c.lineTo(x + 3, y); c.lineTo(x + 3, y + 4); c.lineTo(x - 3, y + 4); c.lineTo(x - 3, y); c.lineTo(x - 5, y); c.fill();
    c.save(); const [fx, fy] = at(pos.x + fwd.x, pos.z + fwd.z); c.rotate(Math.atan2(fx, -fy)); c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fillStyle = ink.me; c.strokeStyle = ink.edge; c.lineWidth = 2; c.stroke(); c.fill(); c.restore();
    const d = Math.round(pos.distanceTo(nest)), text = d < 1 ? `At the ${nest.name}` : `${nest.name[0].toUpperCase()}${nest.name.slice(1)} ${d} m`; if (text !== this.text) this.label.textContent = this.text = text;
  }
}
