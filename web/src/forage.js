// Everything a squirrel eats: acorns on the ground, hazelnuts and pine cones up on the branches.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "./util.js";
import { height, dist, streamDist, RADIUS } from "./world.js";
import { acornGeometry, acornMaterial, ACORN_SCALE } from "./props.js";
import { outOf } from "./bend.js";
import { eggGeometry } from "./crow.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), colored = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
function hazelnut() { // cm: a round nut in its frayed green husk
  const nut = colored(new THREE.LatheGeometry([[0, -0.85], [0.3, -0.78], [0.62, -0.5], [0.76, -0.05], [0.68, 0.4], [0.4, 0.72], [0, 0.85]].map((p) => new THREE.Vector2(...p)), 20), (x, y, z) => new THREE.Color(0.38, 0.19, 0.075).lerp(new THREE.Color(0.55, 0.4, 0.24), Math.max(0, y)).multiplyScalar(0.85 + 0.2 * Math.sin(Math.atan2(z, x) * 11)));
  const husk = new THREE.LatheGeometry([[0.1, 1.15], [0.3, 0.95], [0.66, 0.6], [0.86, 0.1], [0.95, -0.35], [1.05, -0.7]].map((p) => new THREE.Vector2(...p)), 28), p = husk.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = Math.max(0, -p.getY(i)); p.setY(i, p.getY(i) + k * 0.7 * Math.sin(a * 7)); p.setX(i, p.getX(i) * (1 + k * 0.15 * Math.cos(a * 9))); } husk.computeVertexNormals();
  return mergeGeometries([nut, colored(husk, (x, y) => new THREE.Color(0.3, 0.34, 0.1).lerp(new THREE.Color(0.42, 0.3, 0.12), Math.max(0, -y)))]);
}
function pineCone() { // cm: scales in a spiral around a spindle, tip down
  const parts = [], scale = new THREE.SphereGeometry(0.5, 7, 5); scale.scale(0.8, 0.28, 1);
  for (let i = 0; i < 64; i++) { const t = i / 63, a = i * 2.39996, r = 1.15 * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.86)) + 0.08, g = scale.clone().scale(0.65 + r * 0.4, 1, 0.65 + r * 0.4).rotateX(0.55 - t * 0.7).translate(0, 0, r * 0.75).rotateY(a).translate(0, 1.7 - t * 3.7, 0), s = 0.75 + 0.5 * ((i * 0.618) % 1); parts.push(colored(g, (x, y, z) => new THREE.Color(0.2, 0.115, 0.055).lerp(new THREE.Color(0.42, 0.29, 0.16), Math.min(1, Math.max(0, Math.hypot(x, z) - 0.8))).multiplyScalar(s))); }
  return mergeGeometries(parts);
}
export const FOOD = { acorn: { name: "acorn", energy: 0.45, scale: ACORN_SCALE }, nut: { name: "hazelnut", energy: 0.4, scale: 0.0105 }, cone: { name: "pine cone", energy: 0.55, scale: 0.0115 }, egg: { name: "egg", energy: 0.8, scale: 1 } };

export class Forage {
  constructor(scene, trees, bends, counts = { acorn: 190, nut: 90, cone: 110 }) {
    this.r = rng(99); this.trees = trees; this.bends = bends; this.list = []; this.kinds = {}; const mat = acornMaterial(), geo = { acorn: acornGeometry(), nut: hazelnut(), cone: pineCone() }; this.mat = mat;
    for (const kind in counts) { const mesh = new THREE.InstancedMesh(geo[kind], mat, counts[kind]); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; scene.add(mesh); this.kinds[kind] = mesh; for (let i = 0; i < counts[kind]; i++) { const a = { i, kind, p: V(), rest: 0, v: 0, q: new THREE.Quaternion(), gone: false, wait: 0 }; this.list.push(a); this.grow(a, false); } }
  }
  geometry(kind) { return kind === "egg" ? (this.egg ??= eggGeometry()) : this.kinds[kind].geometry; }
  grow(a, fall = true) {
    const r = this.r; a.gone = false; a.v = 0; a.tree = null;
    if (a.kind === "acorn") { // below a random oak, more often the big one
      const oaks = (this.oaks ??= this.trees.filter((t) => t.v < 2 && Math.hypot(t.x, t.z) < RADIUS - 4)); do { const t = r() < 0.3 ? oaks[0] : r.pick(oaks), k = r() * 6.28, d = t.R + 0.25 + r() * (t.v ? 3.5 : 7); a.p.set(t.x + Math.cos(k) * d, 0, t.z + Math.sin(k) * d); } while (streamDist(a.p.x, a.p.z) < 1.8);
      let y = height(a.p.x, a.p.z); for (let i = 0; i < 30 && dist(a.p.x, y, a.p.z) < 0.006; i++) y += 0.03; a.rest = y + 0.0105; a.p.y = fall ? y + 7 : a.rest; a.q.setFromEuler(new THREE.Euler(1.35 + r() * 0.4, r() * 6, r() * 6));
    } else { // hangs from a side branch
      const v = a.kind === "nut" ? 5 : 6, from = (this[a.kind] ??= this.trees.filter((t) => t.v === v && t.collider)); if (!from.length) { a.gone = true; return; } const t = r.pick(from), of = t.collider.skel.of; let s; for (let i = 0; i < 300; i++) { s = of[Math.floor(r() * of.length)]; if (s.c.limb >= 0 && (a.kind === "nut" ? s.c.U[s.k] > 0.15 || s.c.S[s.k] > 0.4 : s.c.level === 2 && s.c.U[s.k] > 0.2)) break; }
      a.tree = t; a.at = { limb: s.c.limb, sec: s.c.sec, s: s.c.S[s.k], u: s.c.U[s.k] }; outOf(t, s.c.pts[s.k], a.p); a.rest = a.p.y -= (a.kind === "nut" ? 0.012 : 0.026) + s.c.rad[s.k] * t.scale; a.q.setFromEuler(new THREE.Euler(r.range(-0.25, 0.25), r() * 6, r.range(-0.25, 0.25)));
    }
    this.set(a);
  }
  set(a) { const m = this.kinds[a.kind]; m.setMatrixAt(a.i, new THREE.Matrix4().compose(a.p, a.q, V(1, 1, 1).multiplyScalar(a.gone ? 0 : FOOD[a.kind].scale * 1.15))); m.instanceMatrix.needsUpdate = true; }
  take(a) { a.gone = true; a.wait = 60 + Math.random() * 80; this.set(a); }
  /* Most grows in autumn. Winter hides what is left on the ground; in spring and summer a few old acorns turn up, and unripe nuts in summer. */
  turn(season) { this.season = season; for (const a of this.list) { if (season === "winter") { if (a.kind !== "cone" || a.i % 3) { a.gone = true; this.set(a); } } else if (season === "autumn" && a.gone) this.grow(a, false); else if (season !== "autumn" && a.kind !== "cone") { const some = a.kind === "acorn" ? a.i % 4 === 0 : season === "summer" && a.i % 2; if (some && a.gone) this.grow(a, false); else if (!some) { a.gone = true; this.set(a); } } } }
  update(dt, p) {
    for (const a of this.list) {
      if (a.gone) { if (this.season === "autumn" && (a.wait -= dt) < 0) this.grow(a); continue; }
      if (a.tree) { if (Math.abs(a.p.x - p.x) < 5 && Math.abs(a.p.z - p.z) < 5) { const y = a.rest - this.bends.drop(a.tree, a.at); if (Math.abs(y - a.p.y) > 5e-4) { a.p.y = y; this.set(a); } } }
      else if (a.p.y > a.rest) { a.v += 9.8 * dt; a.p.y = Math.max(a.rest, a.p.y - a.v * dt); this.set(a); }
    }
  }
  near(p, r) { let best = null, d = r; for (const a of this.list) if (!a.gone) { const e = a.p.distanceTo(p); if (e < d) { d = e; best = a; } } return best; }
}
