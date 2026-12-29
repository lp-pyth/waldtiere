export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt); // frame-rate independent lerp factor

export function rng(seed) { // mulberry32
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (a, b) => a + (b - a) * next();
  next.pick = (list) => list[Math.floor(next() * list.length)];
  return next;
}

const hash2 = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y) { // value noise, 0..1
  const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), a), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), a), b);
}

// Polynomial smooth minimum: joins two distance fields with a fillet of size k.
export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.min(a, b) - (h * h) / (4 * k) : Math.min(a, b);
};

/* Surface nets: meshes the zero level of a distance field over a grid. vertex(x, y, z, normal) stores a point and returns its index, or -1 to leave a gap. */
export function surfaceNets(field, lo, h, n, e, vertex) {
  const F = new Float32Array(n[0] * n[1] * n[2]), at = (i, j, k) => (k * n[1] + j) * n[0] + i, cell = new Int32Array(F.length).fill(-1), idx = [];
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[at(i, j, k)] = field(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const edges = []; for (let q = 0; q < 12; q++) { const ax = q >> 2, a = [0, 0, 0]; a[(ax + 1) % 3] = q & 1; a[(ax + 2) % 3] = (q >> 1) & 1; const b = [...a]; b[ax] = 1; edges.push([a, b, at(...a), at(...b)]); }
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let sx = 0, sy = 0, sz = 0, c = 0; const o = at(i, j, k);
    for (const [a, b, p, q] of edges) { const f0 = F[o + p], f1 = F[o + q]; if (f0 < 0 === f1 < 0) continue; const t = f0 / (f0 - f1); sx += a[0] + (b[0] - a[0]) * t; sy += a[1] + (b[1] - a[1]) * t; sz += a[2] + (b[2] - a[2]) * t; c++; }
    if (!c) continue;
    const x = lo[0] + (i + sx / c) * h, y = lo[1] + (j + sy / c) * h, z = lo[2] + (k + sz / c) * h, d = field(x, y, z);
    const g = [field(x + e, y, z) - field(x - e, y, z), field(x, y + e, z) - field(x, y - e, z), field(x, y, z + e) - field(x, y, z - e)], l = Math.hypot(...g) || 1; g[0] /= l; g[1] /= l; g[2] /= l;
    cell[o] = vertex(x - g[0] * d, y - g[1] * d, z - g[2] * d, g);
  }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const s = F[at(i, j, k)] < 0, quad = (a, b, c, d) => { if (Math.min(a, b, c, d) < 0) return; s ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c); };
    if (s !== F[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)]);
    if (s !== F[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)]);
    if (s !== F[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)]);
  }
  return idx;
}
