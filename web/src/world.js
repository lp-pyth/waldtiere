// World layout and its signed distance field. Everything an animal can touch is in `dist`: the ground, with all its holes, and `solid` things on it.
import { rng, noise, smooth, smin, clamp } from "./util.js";
import { offset } from "./soil.js";

export const SIZE = 160, GRID = 320, CELL = SIZE / GRID, RADIUS = 60; // metres
export const START = { x: 4.4, z: 3.6 }; // the nest where you were born
export const WALLOW = { x: 8.5, z: -7.6, r: 1.9 }; // a muddy hollow near the stream

const N = GRID + 1;
export const heights = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, r = Math.hypot(x, z);
  let h = (noise(x * 0.035 + 7, z * 0.035 + 3) - 0.5) * 5 + (noise(x * 0.11, z * 0.11) - 0.5) * 1.3 + (noise(x * 0.4 + 50, z * 0.4) - 0.5) * 0.24;
  h *= smooth(1.5, 14, r) * 0.9 + 0.1;
  h += smooth(RADIUS - 4, SIZE / 2, r) * 7; // the forest sits in a shallow bowl
  heights[j * N + i] = h;
}

/* The stream crosses the forest north of the old oak; the garden lies to the west on level ground. */
export const GARDEN = { x: -27, z: 15, w: 5.2, d: 4.4 }, BED = 0.95; // half sizes; half width of the stream
export const streamZ = (x) => -21 + 5 * Math.sin(x * 0.07 + 1) + 2 * Math.sin(x * 0.19);
export const streamDist = (x, z) => { const s = 0.35 * Math.cos(x * 0.07 + 1) + 0.38 * Math.cos(x * 0.19); return Math.abs(z - streamZ(x)) / Math.sqrt(1 + s * s); };
const at = (x, z) => heights[clamp(Math.round((z + SIZE / 2) / CELL), 0, GRID) * N + clamp(Math.round((x + SIZE / 2) / CELL), 0, GRID)], level = new Float32Array(N);
for (let i = 0; i < N; i++) { let s = 0; for (let k = -24; k <= 24; k++) { const x = clamp(i + k, 0, GRID) * CELL - SIZE / 2; s += at(clamp(x, -52, 52), streamZ(clamp(x, -52, 52))); } level[i] = s / 49 - 0.35; }
for (let i = 1; i < N; i++) level[i] = Math.min(level[i], level[i - 1]); // water only runs downhill
export const streamLevel = (x) => { const u = clamp((x + SIZE / 2) / CELL, 0, GRID - 1e-3), i = u | 0; return level[i] + (level[i + 1] - level[i]) * (u - i); };
{ const flat = at(GARDEN.x, GARDEN.z); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = i * CELL - SIZE / 2, z = j * CELL - SIZE / 2, k = j * N + i, d = streamDist(x, z), g = Math.max(Math.abs(x - GARDEN.x) - GARDEN.w, Math.abs(z - GARDEN.z) - GARDEN.d);
  if (d < 7) { const w = streamLevel(x), bank = w + 0.16 + 0.1 * d; heights[k] += (bank - heights[k]) * smooth(7, 1.6, d); heights[k] = Math.min(heights[k], w + 0.2 - 0.44 * smooth(1.6, 0.5, d) + (d > 1.6 ? 99 : 0)); }
  if (g < 6) heights[k] += (flat - heights[k]) * smooth(6, 0.6, g);
} }
{ const base = at(WALLOW.x, WALLOW.z); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, d = Math.hypot(i * CELL - SIZE / 2 - WALLOW.x, j * CELL - SIZE / 2 - WALLOW.z); if (d < 5) heights[k] += (base - 0.2 * smooth(WALLOW.r, 0.7, d) - heights[k]) * smooth(5, 1.8, d); } }
export const mudAt = (x, z) => smooth(WALLOW.r + 0.25, WALLOW.r * 0.55, Math.hypot(x - WALLOW.x, z - WALLOW.z));
export const ice = { hard: false };
/* Height of the water, or far below where there is none. */
export const water = (x, z) => (z > -12 || z < -30 || streamDist(x, z) > 1.5 ? -1e3 : streamLevel(x));

/* The ground as it was made, without holes. */
export function bedrock(x, z) {
  const u = clamp((x + SIZE / 2) / CELL, 0, GRID - 1e-3), v = clamp((z + SIZE / 2) / CELL, 0, GRID - 1e-3);
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i;
  return (heights[k] * (1 - a) + heights[k + 1] * a) * (1 - b) + (heights[k + N] * (1 - a) + heights[k + N + 1] * a) * b;
}
export const height = (x, z) => bedrock(x, z) + offset(x, z);

/* Colliders are objects with a bounding circle and dist(x, y, z). They are binned in a 2D grid. */
const BIN = 4, bins = new Map();
const binKey = (x, z) => (Math.floor(x / BIN) + 512) * 1024 + Math.floor(z / BIN) + 512;
export function addCollider(c) {
  for (let x = Math.floor((c.x - c.r) / BIN); x <= Math.floor((c.x + c.r) / BIN); x++)
    for (let z = Math.floor((c.z - c.r) / BIN); z <= Math.floor((c.z + c.r) / BIN); z++) {
      const k = (x + 512) * 1024 + z + 512;
      if (!bins.has(k)) bins.set(k, []);
      bins.get(k).push(c);
    }
}

export const hit = { kind: "ground", collider: null };

/* Distance to trees, rocks, logs and fences, up to `far`. */
export function solid(x, y, z, far = 0.5) {
  let d = far; hit.collider = null; const list = bins.get(binKey(x, z));
  if (list) for (const c of list) { if (y > c.top || (x - c.x) ** 2 + (z - c.z) ** 2 > c.r * c.r) continue; const e = c.dist(x, y, z); if (e < d) { d = e; hit.collider = c; } }
  return d;
}
export function dist(x, y, z) {
  const wet = water(x, z) + (ice.hard ? 0.004 : -0.045), soil = height(x, z), swim = wet > soil, ground = (y - (swim ? wet : soil)) * 0.96, d = solid(x, y, z), who = hit.collider;
  hit.kind = who && d < ground ? who.kind : swim ? (ice.hard ? "rock" : "water") : "ground"; hit.collider = who && d < ground ? who : null; return who ? smin(ground, d, who.fillet) : ground;
}

const E = 0.006;
export function normal(x, y, z, out) { // tetrahedral gradient
  const a = dist(x + E, y - E, z - E), b = dist(x - E, y - E, z + E), c = dist(x - E, y + E, z - E), d = dist(x + E, y + E, z + E);
  return out.set(a - b - c + d, -a - b + c + d, -a + b - c + d).normalize();
}

/* A tree or log made of tapered capsules, looked up through a local 3D grid. */
export class Skeleton {
  constructor(cell = 0.5) { this.seg = []; this.chain = []; this.of = []; this.cells = new Map(); this.cell = cell; this.margin = 0.3; }
  key(x, y, z) { return ((x + 128) * 256 + y + 64) * 256 + z + 128; }
  add(a, b, ra, rb, chain, of) {
    const id = this.chain.length, m = Math.max(ra, rb) + this.margin, c = this.cell;
    this.seg.push(a.x, a.y, a.z, b.x - a.x, b.y - a.y, b.z - a.z, ra, rb - ra, 1 / Math.max(1e-9, (b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (b.z - a.z) ** 2));
    this.chain.push(chain); this.of.push(of);
    const lo = (p, q) => Math.floor((Math.min(p, q) - m) / c), hi = (p, q) => Math.floor((Math.max(p, q) + m) / c);
    for (let x = lo(a.x, b.x); x <= hi(a.x, b.x); x++) for (let y = lo(a.y, b.y); y <= hi(a.y, b.y); y++) for (let z = lo(a.z, b.z); z <= hi(a.z, b.z); z++) {
      // skip grid cells the segment cannot reach
      const px = (x + 0.5) * c, py = (y + 0.5) * c, pz = (z + 0.5) * c;
      if (this.one(id, px, py, pz) > this.margin + c * 0.87) continue;
      const k = this.key(x, y, z);
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k).push(id);
    }
  }
  /* Segments around a point. A bent tree hangs lower, so there the cell above counts as well. */
  around(x, y, z) {
    const c = this.cell, k = this.key(Math.floor(x / c), Math.floor(y / c), Math.floor(z / c)), list = this.cells.get(k); if (!this.bent) return list;
    this.pairs ??= new Map(); if (!this.pairs.has(k)) { const above = this.cells.get(k + 256); this.pairs.set(k, above ? [...new Set([...(list ?? []), ...above])].sort((a, b) => a - b) : list); } return this.pairs.get(k);
  }
  one(i, x, y, z) {
    const bend = this.bent?.get(i); if (bend) return this.hung(i, x, y, z, bend[0], bend[1]);
    const s = this.seg, o = i * 9, px = x - s[o], py = y - s[o + 1], pz = z - s[o + 2];
    let t = (px * s[o + 3] + py * s[o + 4] + pz * s[o + 5]) * s[o + 8];
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - s[o + 3] * t, dy = py - s[o + 4] * t, dz = pz - s[o + 5] * t;
    this.t = t; this.r = s[o + 6] + s[o + 7] * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - this.r;
  }
  hung(i, x, y, z, a, b) { // the same with both ends lowered
    const s = this.seg, o = i * 9, px = x - s[o], py = y - s[o + 1] + a, pz = z - s[o + 2], ex = s[o + 3], ey = s[o + 4] + a - b, ez = s[o + 5], t = clamp((px * ex + py * ey + pz * ez) / Math.max(1e-9, ex * ex + ey * ey + ez * ez));
    this.t = t; this.r = s[o + 6] + s[o + 7] * t; return Math.hypot(px - ex * t, py - ey * t, pz - ez * t) - this.r;
  }
  /* The branch under a point: limb, side branch, place along them, radius, direction. */
  locate(x, y, z) {
    const list = this.around(x, y, z); if (!list) return null;
    let best = 0.12, id = -1; for (const i of list) { const d = this.one(i, x, y, z); if (d < best) { best = d; id = i; } } if (id < 0) return null;
    this.one(id, x, y, z); const { c: h, k } = this.of[id], t = this.t, ends = (h.ends ??= this.ends(h)), o = id * 9, len = 1 / Math.sqrt(this.seg[o + 8]), mix = (a) => a[k] + (a[k + 1] - a[k]) * t;
    return { chain: h, left: h.level && h.limb < 0 ? 9 : Math.max(0, ends[k] - t / Math.sqrt(this.seg[id * 9 + 8])), limb: h.limb, sec: h.sec, s: mix(h.S), u: mix(h.U), L: h.L, l: h.l, r: this.r, dx: this.seg[o + 3] / len, dy: this.seg[o + 4] / len, dz: this.seg[o + 5] / len, ds: (h.S[k + 1] - h.S[k]) / len, du: (h.U[k + 1] - h.U[k]) / len };
  }
  ends(h) { const out = []; let sum = 0; for (let k = h.pts.length - 2; k >= 0; k--) { if (h.rad[k] > 0.0075) sum += h.pts[k].distanceTo(h.pts[k + 1]); out[k] = sum; } return out; } // from each point to the end that still carries a squirrel
  dist(x, y, z) {
    const list = this.around(x, y, z);
    if (!list) return this.margin;
    let total = this.margin, r0 = 0.3, cur = 1e9, rc = 0, chain = -1;
    for (let n = 0; n <= list.length; n++) {
      const i = list[n], ch = n < list.length ? this.chain[i] : -2;
      if (ch !== chain) { // hard union inside a branch, smooth union between branches
        if (cur < 1e8) {
          const k = Math.min(0.22, 0.7 * Math.min(r0, rc) + 0.004);
          if (cur < total) { total = smin(total, cur, k); r0 = rc; } else total = smin(total, cur, k);
        }
        cur = 1e9; chain = ch;
        if (ch === -2) break;
      }
      const d = this.one(i, x, y, z);
      if (d < cur) { cur = d; rc = this.r; }
    }
    return total;
  }
}

/* Baked distance grid of a scanned model. */
export class Baked {
  constructor(meta, data) { Object.assign(this, meta); this.data = data; this.k = (this.cell * 8) / 32767; }
  dist(x, y, z) {
    const [nx, ny, nz] = this.dim, c = this.cell, o = this.org;
    const u = (x - o[0]) / c, v = (y - o[1]) / c, w = (z - o[2]) / c;
    const cu = clamp(u, 0, nx - 1.001), cv = clamp(v, 0, ny - 1.001), cw = clamp(w, 0, nz - 1.001);
    const outside = Math.hypot(u - cu, v - cv, w - cw) * c;
    const i = cu | 0, j = cv | 0, k = cw | 0, a = cu - i, b = cv - j, e = cw - k, D = this.data, X = nx, Y = nx * ny, q = this.off + k * Y + j * X + i;
    const f = (p) => (D[p] * (1 - a) + D[p + 1] * a) * (1 - b) + (D[p + X] * (1 - a) + D[p + X + 1] * a) * b;
    return (f(q) * (1 - e) + f(q + Y) * e) * this.k + outside;
  }
}

/* Places a local field in the world: rotation about Y, uniform scale. */
export function place(field, { x, y, z, yaw = 0, scale = 1, r, top, kind, fillet = 0.05 }) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), inv = 1 / scale;
  const c = { x, z, r, top, kind, fillet, y, yaw, scale, bent: null, skel: field.skel ?? (field.seg && field) };
  c.local = (px, py, pz) => { const dx = (px - x) * inv, dz = (pz - z) * inv; return [dx * cs - dz * sn, (py - y) * inv, dx * sn + dz * cs]; };
  c.dist = (px, py, pz) => {
    const dx = (px - x) * inv, dy = (py - y) * inv, dz = (pz - z) * inv;
    if (c.skel) c.skel.bent = c.bent; const d = field.dist(dx * cs - dz * sn, dy, dx * sn + dz * cs) * scale; if (c.skel) c.skel.bent = null; return d;
  };
  addCollider(c);
  return c;
}

/* The old oak stands at the origin with a ring of neighbours whose crowns reach into its own.
   Spacing is below twice the branch length everywhere, so the canopy can be crossed without touching the ground. */
export const HAZELS = [[12.5, 3.5], [14.6, 6.2], [11.5, 7.6], [-8, -11.5], [-20.5, 4]];
export function layoutTrees(count, young) {
  const r = rng(11), out = [], free = (x, z, gap) => !out.some((t) => Math.hypot(t.x - x, t.z - z) < gap) && Math.hypot(x, z) > gap && Math.hypot(x - START.x, z - START.z) > 3.4;
  const add = (x, z, v, scale) => out.push({ x, z, v, scale, yaw: r() * 6.28 });
  for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + r.range(-0.2, 0.2), d = r.range(7.2, 9.6); add(Math.cos(a) * d, Math.sin(a) * d, 1 + (i % 3), r.range(0.92, 1.1)); }
  for (let tries = 0; out.length < count && tries < 20000; tries++) {
    const a = r() * 6.283, d = 8 + Math.sqrt(r()) * (RADIUS + 9), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (free(x, z, 5.2)) add(x, z, r.pick([1, 1, 2, 2, 3]), r.range(0.82, 1.12));
  }
  for (let n = 0, tries = 0; n < young && tries < 9000; tries++) { // understory
    const a = r() * 6.283, d = 4 + Math.sqrt(r()) * (RADIUS + 9), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (free(x, z, 1.7)) { add(x, z, 4, r.pick([0.4, 0.6, 1]) * r.range(0.8, 1.15)); n++; }
  }
  out.forEach((t, i) => { if ((t.v === 3 || t.v === 2) && i % 5 === 1 && Math.hypot(t.x, t.z) > 11) t.v = 6; }); // some are pines
  for (const [x, z] of HAZELS) for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), d = i ? r.range(0.25, 0.6) : 0; out.push({ x: x + Math.cos(a) * d, z: z + Math.sin(a) * d, v: 5, scale: r.range(0.75, 1.15), yaw: r() * 6.28 }); }
  return out.filter((t) => Math.hypot(t.x - WALLOW.x, t.z - WALLOW.z) > WALLOW.r + 0.9 && streamDist(t.x, t.z) > (t.v < 4 ? 2.4 : 1.8) && !(Math.abs(t.x - GARDEN.x) < GARDEN.w + 1.6 && Math.abs(t.z - GARDEN.z) < GARDEN.d + 1.6) && (t.v === 5 || !HAZELS.some(([x, z]) => Math.hypot(t.x - x, t.z - z) < 1.6)));
}
