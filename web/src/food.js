// Everything a boar eats lies in small groups under the leaves or in the soil. It shows only once the hole is deep enough.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng, clamp, noise } from "./util.js";
import { height, solid, streamDist, GARDEN, WALLOW, RADIUS } from "./world.js";
import { offset } from "./soil.js";
import { acornGeometry } from "./props.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), colored = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i), i).toArray(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; }, C = (...c) => new THREE.Color(...c);
function tube(points, radius, taper, sides = 7, n = 18) { const c = new THREE.CatmullRomCurve3(points.map((p) => V(...p))), g = new THREE.TubeGeometry(c, n, radius, sides), p = g.attributes.position, v = V(); for (let i = 0; i < p.count; i++) { const u = Math.floor(i / (sides + 1)) / n, o = c.getPoint(u); v.fromBufferAttribute(p, i).sub(o).multiplyScalar(taper(u)).add(o); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return g; }
/* all in cm */
function rootGeometry() { const r = rng(3), parts = [colored(tube([[-6, 0, 0.4], [-3, 0.5, -0.4], [0, 0.2, 0.3], [3, 0.6, -0.2], [6, 0, 0.5]], 0.75, (u) => (0.55 + 0.45 * Math.sin(u * 3.14)) * (1 + 0.12 * Math.sin(u * 60))), (x, y) => C(0.3, 0.16, 0.075).lerp(C(0.55, 0.4, 0.22), clamp(0.4 + 0.3 * Math.sin(x * 5) + y * 0.4)))]; for (let i = 0; i < 9; i++) { const x = r.range(-5, 5), a = r() * 6.28, l = r.range(1.5, 3.5); parts.push(colored(tube([[x, 0.2, 0], [x + Math.cos(a) * l * 0.5, 0.2 + r.range(-0.3, 0.4), Math.sin(a) * l * 0.6], [x + Math.cos(a) * l, r.range(-0.4, 0.3), Math.sin(a) * l]], 0.11, (u) => 1 - 0.8 * u, 4, 6), () => C(0.36, 0.23, 0.12))); } return mergeGeometries(parts); }
function grubGeometry() { const body = colored(tube([[-1.5, 0.5, 0], [-1.35, 0.5, 1.1], [0, 0.5, 1.75], [1.35, 0.5, 1.1], [1.45, 0.5, 0.1]], 0.62, (u) => (0.78 + 0.32 * u) * (1 + 0.09 * Math.sin(u * 75)) * Math.min(1, 0.5 + u * 5, 0.75 + (1 - u) * 4), 10, 36), (x) => C(0.72, 0.6, 0.4).lerp(C(0.3, 0.27, 0.27), clamp(-x * 0.7 - 0.3))), head = colored(new THREE.SphereGeometry(0.55, 12, 10).translate(1.45, 0.5, -0.25), () => C(0.36, 0.13, 0.03)), parts = [body, head]; for (let i = 0; i < 6; i++) parts.push(colored(tube([[1.0 - (i >> 1) * 0.35, 0.5, 0.7 + (i >> 1) * 0.3], [0.5 - (i >> 1) * 0.2, 0.3 + (i & 1) * 0.5, 0.2 + (i >> 1) * 0.2]], 0.09, () => 1, 4, 3), () => C(0.42, 0.2, 0.06))); return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))); }
function truffleGeometry() { const g = new THREE.IcosahedronGeometry(1.9, 12), p = g.attributes.position, v = V(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize(), big = noise(n.x * 1.7 + 20, n.y * 1.7 + n.z * 1.3 + 20), wart = Math.abs(Math.sin(n.x * 17 + n.y * 5) * Math.sin(n.y * 19 + n.z * 4) * Math.sin(n.z * 16 + n.x * 6)); v.multiplyScalar(0.75 + 0.45 * big + 0.12 * wart); p.setXYZ(i, v.x, v.y, v.z); } g.computeVertexNormals(); return colored(g, (x, y, z) => C(0.03, 0.022, 0.018).multiplyScalar(0.7 + 0.9 * noise(x * 5 + 40, z * 5 + y * 4 + 40))); }
function handful() { const parts = [], r = rng(6); for (const [x, z] of [[0, 0], [2.1, 0.9], [-1.4, 1.9], [0.5, -2.1]]) parts.push(acornGeometry().rotateX(1.35 + r() * 0.3).rotateY(r() * 6).translate(x, 0.4, z)); return mergeGeometries(parts); }

/* depth in m, food: how filling for a young boar, n: groups in the forest, group: how many lie together, when: share per season (spring, summer, autumn, winter) */
export const FOOD = {
  acorn: { name: "acorns", smell: "Acorns", color: 0xffa21a, depth: [0.006, 0.03], food: 0.13, n: 210, group: [2, 5], when: [0.25, 0.08, 1, 0.75], geo: handful, size: 0.01 },
  root: { name: "root", smell: "Roots", color: 0x62e04a, depth: [0.045, 0.11], food: 0.12, n: 220, group: [2, 4], when: [1, 1, 0.8, 1], geo: rootGeometry, size: 0.01 },
  grub: { name: "grubs", smell: "Grubs", color: 0x35c9ff, depth: [0.03, 0.09], food: 0.15, n: 230, group: [2, 5], when: [1, 1, 0.8, 0.4], geo: grubGeometry, size: 0.011 },
  truffle: { name: "truffle", smell: "Truffles", color: 0xd457ff, depth: [0.1, 0.19], food: 0.42, n: 60, group: [1, 2], when: [0.4, 0.9, 1, 0.8], geo: truffleGeometry, size: 0.012 },
};
const SEASONS = ["spring", "summer", "autumn", "winter"], KINDS = Object.keys(FOOD);

export class Food {
  constructor(scene, trees) {
    this.r = rng(Math.floor(Math.random() * 1e9)); this.trees = trees.filter((t) => Math.hypot(t.x, t.z) < RADIUS - 4); this.spots = []; this.shown = []; this.reach = 0.08; this.season = "spring"; const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    this.mesh = {}; for (const k of KINDS) { const m = (this.mesh[k] = new THREE.InstancedMesh(FOOD[k].geo(), mat, 40)); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); for (let i = 0; i < FOOD[k].n; i++) { const s = { kind: k, items: [] }; this.spots.push(s); this.place(s); } }
  }
  /* A new group somewhere it belongs: acorns under oaks, truffles near roots, grubs also under the lawn. Trees never report more than about 0.25 m, so ask for less. */
  place(s, away = null) {
    const r = this.r, f = FOOD[s.kind]; s.rest = 0; s.on = r() < f.when[SEASONS.indexOf(this.season)];
    for (let n = 0; n < 60; n++) {
      if (s.kind === "acorn" || s.kind === "truffle") { const t = r.pick(this.trees.filter((q) => (s.kind === "acorn" ? q.v < 2 : q.v < 4)).slice(0, 90)), a = r() * 6.28, d = t.R + (s.kind === "acorn" ? 0.4 + r() * 4 : 0.7 + r() * 1.8); s.x = t.x + Math.cos(a) * d; s.z = t.z + Math.sin(a) * d; }
      else if (s.kind === "grub" && r() < 0.05) { s.x = GARDEN.x + r.range(-0.8, 0.8) * GARDEN.w; s.z = GARDEN.z + r.range(-0.8, 0.8) * GARDEN.d; } else { const a = r() * 6.28, d = 3 + r() ** 0.72 * (RADIUS - 9); s.x = Math.cos(a) * d; s.z = Math.sin(a) * d; }
      if (streamDist(s.x, s.z) > 2.2 && Math.hypot(s.x - WALLOW.x, s.z - WALLOW.z) > WALLOW.r + 0.6 && Math.hypot(s.x, s.z) < RADIUS - 2 && solid(s.x, height(s.x, s.z) + 0.05, s.z) > 0.2 && (!away || Math.hypot(s.x - away.x, s.z - away.z) > 12)) break;
    }
    s.seed = r(); s.warm = s.scent = 0;
    s.items = [...Array(Math.round(r.range(...f.group)))].map(() => { const a = r() * 6.28, d = Math.sqrt(r()) * 0.34, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; return { kind: s.kind, spot: s, x, z, yaw: r() * 6.28, tilt: r.range(-0.3, 0.3), scale: r.range(0.85, 1.2), depth: r.range(...f.depth) - offset(x, z), out: false }; });
    const q = s.items[0], b = r() * 6.28, d = 0.1 + r() * 0.25; s.goal = q; s.sx = q.x + Math.cos(b) * d; s.sz = q.z + Math.sin(b) * d; // the smell sits a little beside the first find
  }
  /* What the squirrel buried smells, too. A boar that digs it up has robbed the store. */
  stores(list, raided) {
    this.raided = raided; this.spots = this.spots.filter((s) => !s.cache || (list.includes(s.cache) && s.items.length)); this.shown = this.shown.filter((q) => this.spots.includes(q.spot));
    for (const b of list) if (b.kind !== "cone" && !this.spots.some((s) => s.cache === b)) { const s = { kind: "acorn", on: true, rest: 0, cache: b, seed: this.r(), warm: 0, scent: 0, x: b.p.x, z: b.p.z, sx: b.p.x + 0.1, sz: b.p.z }; s.items = [{ kind: "acorn", spot: s, x: s.x, z: s.z, yaw: this.r() * 6.28, tilt: 0.1, scale: 1, depth: 0.03 - offset(s.x, s.z), out: false }]; this.spots.push(s); } this.draw();
  }
  turn(season) { this.season = season; const i = SEASONS.indexOf(season); for (const s of this.spots) if (!s.cache && !s.items.some((q) => q.out)) s.on = this.r() < FOOD[s.kind].when[i]; }
  /* After every push of a snout: what lies open now? */
  uncover(x, z, r) { const reach = this.reach; const found = [], deep = -offset(x, z) + 0.004; for (const s of this.spots) { if (!s.on || Math.abs(s.x - x) > 1.5 || Math.abs(s.z - z) > 1.5) continue; for (const q of s.items) if (!q.out && Math.hypot(q.x - x, q.z - z) < r + 0.07 && Math.max(deep, 0.004 - offset(q.x, q.z)) >= Math.min(q.depth, reach)) { q.out = true; this.shown.push(q); found.push(q); } } if (found.length) this.draw(); return found; }
  /* The one who sniffs digs here: the cloud draws together over the closest hidden piece, and that piece comes a little nearer, so a search always ends with a find. */
  search(x, z) {
    let best = null, d = 0.85; for (const s of this.spots) if (s.on && Math.abs(s.x - x) < 1.5 && Math.abs(s.z - z) < 1.5) for (const q of s.items) { const e = Math.hypot(q.x - x, q.z - z); if (!q.out && e < d) { d = e; best = q; } }
    if (!best) return; const s = best.spot; s.goal = best; s.warm = Math.min(1, s.warm + 0.045); best.x += (x - best.x) * 0.04; best.z += (z - best.z) * 0.04;
  }
  nearest(p, r) { let best = null; for (const q of this.shown) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < r) { r = d; best = q; } } return best; }
  take(q) { const i = this.shown.indexOf(q); if (i < 0) return false; this.shown.splice(i, 1); q.spot.items.splice(q.spot.items.indexOf(q), 1); if (!q.spot.items.length) { if (q.spot.cache) { this.spots.splice(this.spots.indexOf(q.spot), 1); this.raided(q.spot.cache); } else q.spot.rest = 90 + this.r() * 120; } this.draw(); return true; }
  draw() { const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), e = new THREE.Euler(), n = Object.fromEntries(KINDS.map((k) => [k, 0])); if (this.shown.length > 60) this.take(this.shown[0]); for (const q of this.shown) { const m = this.mesh[q.kind], s = FOOD[q.kind].size * q.scale; if (n[q.kind] >= 40) continue; m.setMatrixAt(n[q.kind]++, M.compose(V(q.x, height(q.x, q.z) + (q.kind === "truffle" ? 0.012 : 0.004), q.z), Q.setFromEuler(e.set(q.tilt, q.yaw, q.tilt * 0.7)), V(s, s, s))); } for (const k of KINDS) { this.mesh[k].count = n[k]; this.mesh[k].instanceMatrix.needsUpdate = true; } }
  update(dt, p) { for (const s of this.spots) if (s.warm > 0 && s.items.length) { if (!s.items.includes(s.goal)) s.goal = s.items.find((q) => !q.out) ?? s.items[0]; const k = (1 - Math.exp(-1.6 * dt)) * s.warm; s.sx += (s.goal.x - s.sx) * k; s.sz += (s.goal.z - s.sz) * k; } for (const s of this.spots) if (s.rest > 0 && (s.rest -= dt) <= 0) this.place(s, p); }
}
