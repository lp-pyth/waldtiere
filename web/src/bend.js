// Branches give way under weight and swing back. Each limb and each side branch is a beam fixed at its base: how far and
// how fast it swings follows from its thickness and length. The shader moves wood and leaves, `collider.bent` moves the
// surface the squirrel stands on by exactly the same amount.
import * as THREE from "three";
import { clamp } from "./util.js";
import { patch } from "./materials.js";

const N = 6, WEIGHT = 0.33, E = 1.8e8, WOOD = 750, LEAVES = 0.05; // beams at once; kg; stiffness in Pa, a good deal softer than real wood, so that it shows; kg/m³; kg per m
const none = () => new THREE.Vector4(1e6, 1e6, -9, -9), A = { value: [...Array(N)].map(none) }, B = { value: [...Array(N)].map(() => new THREE.Vector2(0, 1)) };
const beam = (s, c) => (s < c ? (s * s * (3 * c - s)) / (2 * c ** 3) : (3 * s - c) / (2 * c)); // 1 where the weight sits

export function bendable(material) { // aBend: limb, place on the limb, side branch, place on the side branch
  return patch(material, "bend", { uBendA: A, uBendB: B }, {
    "vertex:common": (s) => `${s}\nattribute vec4 aBend; uniform vec4 uBendA[ ${N} ]; uniform vec2 uBendB[ ${N} ];
      float beam( float s, float c ) { return s < c ? s * s * ( 3.0 * c - s ) / ( 2.0 * c * c * c ) : ( 3.0 * s - c ) / ( 2.0 * c ); }`,
    "vertex:begin_vertex": (s) => `${s}
      for ( int i = 0; i < ${N}; i ++ ) if ( distance( uBendA[ i ].xy, modelMatrix[ 3 ].xz ) < 0.05 && abs( uBendA[ i ].z - aBend.x ) < 0.5 ) {
        if ( uBendA[ i ].w < -0.5 ) transformed.y -= uBendB[ i ].x * beam( aBend.y, uBendB[ i ].y );
        else if ( abs( uBendA[ i ].w - aBend.z ) < 0.5 ) transformed.y -= uBendB[ i ].x * beam( aBend.w, uBendB[ i ].y );
      }`,
  });
}

/* Stiffness (N/m) and swinging mass (kg) of a branch loaded at `at` (0 base, 1 tip). */
function spring(c, at, long) {
  const n = c.pts.length - 1, h = long / n; let give = 0, mass = 0;
  for (let i = 0; i < n; i++) { const x = (i + 0.5) / n, r = (c.rad[i] + c.rad[i + 1]) / 2, arm = Math.max(0, at - x) * long; give += (arm * arm * h) / ((E * Math.PI * r ** 4) / 4); mass += (WOOD * Math.PI * r * r + LEAVES) * h * Math.min(2, beam(x, at)) ** 2; }
  return { k: 1 / Math.max(give, 1e-7), mass };
}

export class Bends {
  constructor() { this.slots = [...Array(N)].map(() => ({ tree: null, limb: -9, sec: -9, at: 0.1, d: 0, v: 0, k: 1, mass: 1, load: 0, max: 0.1 })); this.touched = new Set(); }
  /* One beam under load. When the weight moves along it, the branch keeps its shape. */
  lean(tree, c, sec, at, weight, impact) {
    at = Math.max(0.06, at); let q = this.slots.find((q) => q.tree === tree && q.limb === c.limb && q.sec === sec);
    if (!q) { q = this.slots.filter((q) => !q.load).sort((a, b) => !!a.tree - !!b.tree || Math.abs(a.d) - Math.abs(b.d))[0]; if (!q) return null; Object.assign(q, { tree, limb: c.limb, sec, at, d: 0, v: 0 }); }
    const long = sec < 0 ? c.L : c.l, keep = beam(at, q.at); q.d *= keep; q.v *= keep; Object.assign(q, { at, load: weight, max: Math.min(sec < 0 ? 0.2 : 0.42, 0.45 * at * long) }, spring(c, at, long)); q.v += (impact * weight) / (weight + q.mass); return q;
  }
  /* at: result of Skeleton.locate. `who` loads one limb and one side branch at a time. impact: downward speed in m/s. */
  press(who, tree, at, weight = WEIGHT, impact = 0) {
    const c = at.chain, old = who.perch || []; for (const q of old) q.load = 0;
    who.perch = [this.lean(tree, at.sec < 0 ? c : c.parent, -9, at.s, weight, impact), at.sec < 0 ? null : this.lean(tree, c, at.sec, at.u, weight, impact)].filter(Boolean);
  }
  release(who, kick = 0) { for (const q of who.perch || []) { q.v += (kick * WEIGHT) / q.mass / 2; q.load = 0; } who.perch = null; } // pushing off sets the branch swinging
  drop(tree, at) { // how far a point of a tree hangs below its place of rest
    let d = 0; for (const q of this.slots) if (q.tree === tree && q.limb === at.limb) { if (q.sec < 0) d += q.d * beam(at.s, q.at); else if (q.sec === at.sec) d += q.d * beam(at.u, q.at); } return d * tree.scale;
  }
  update(dt) {
    const n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
    this.slots.forEach((q, i) => {
      if (!q.tree) return; const m = q.load + q.mass, w = Math.sqrt(q.k / m), soft = q.max * 0.6, rub = 2 * (q.load ? 0.13 : 0.09) * w; // swings a few times before it comes to rest
      for (let j = 0; j < n; j++) { const s = Math.min(h, 0.6 / w); q.v += ((q.load * 9.81 - q.k * q.d * (1 + (q.d / soft) ** 2)) / m - rub * q.v) * s; q.d += q.v * s; if (Math.abs(q.d) > q.max) { q.d = Math.sign(q.d) * q.max; q.v *= -0.2; } }
      A.value[i].set(q.tree.x, q.tree.z, q.limb, q.sec); B.value[i].set(q.d, q.at);
      if (!q.load && Math.abs(q.d) < 6e-4 && Math.abs(q.v) < 6e-3) { this.touched.add(q.tree); q.tree = null; q.limb = q.sec = -9; q.d = q.v = 0; A.value[i].copy(none()); B.value[i].set(0, 1); }
    });
    for (const t of this.touched) if (t.collider) t.collider.bent = null; this.touched.clear();
    for (const q of this.slots) if (q.tree?.collider && !this.touched.has(q.tree)) { this.touched.add(q.tree); this.shape(q.tree); }
  }
  /* The collision field of a tree follows: how far both ends of every segment hang, in the tree's own space. */
  shape(tree) {
    const { skel } = tree.collider, bent = (tree.collider.bent = new Map()), limbs = (skel.byLimb ??= skel.of.reduce((m, o, i) => { if (o.c.limb >= 0) (m.get(o.c.limb) ?? m.set(o.c.limb, []).get(o.c.limb)).push(i); return m; }, new Map()));
    for (const limb of new Set(this.slots.filter((q) => q.tree === tree).map((q) => q.limb))) for (const i of limbs.get(limb) ?? []) {
      const { c, k } = skel.of[i], end = (j) => this.drop(tree, { limb, sec: c.sec, s: c.S[j], u: c.U[j] }) / tree.scale; bent.set(i, [end(k), end(k + 1)]);
    }
  }
}

/* Which branch is under this point? In world space, for a tree of the forest. */
export function locate(tree, p) {
  const c = tree.collider, q = c.local(p.x, p.y, p.z); if (!c.skel) return null; c.skel.bent = c.bent; const at = c.skel.locate(q[0], q[1], q[2]); c.skel.bent = null; if (!at) return null;
  const cs = Math.cos(tree.yaw), sn = Math.sin(tree.yaw), { dx, dz } = at; at.dx = dx * cs + dz * sn; at.dz = -dx * sn + dz * cs; at.r *= tree.scale; return at;
}

/* From a tree's own space to the world. */
export const outOf = (t, p, out = new THREE.Vector3()) => { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); return out.set(t.x + (p.x * c + p.z * s) * t.scale, t.y + p.y * t.scale, t.z + (-p.x * s + p.z * c) * t.scale); };
