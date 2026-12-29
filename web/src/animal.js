// Four-legged animals: a body sculpted from a distance field, shell fur with single bristles, and a procedural skeleton with leg IK.
// The wild boar grows without a change of model: every bone has its own size and place for a piglet and for an adult. Units: decimetres of an adult.
import * as THREE from "three";
import { rng, clamp, lerp, smooth, smin, damp, surfaceNets } from "./util.js";
import { height } from "./world.js";
import { patch } from "./materials.js";
import { BOAR, WOLF } from "./species.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), TAIL = 5;
const PARENT = { hips: null, spine: "hips", chest: "spine", neck: "chest", head: "neck", snout: "head", jaw: "head", earL: "head", earR: "head" };
for (const s of ["L", "R"]) Object.assign(PARENT, { [`arm${s}`]: "chest", [`fore${s}`]: `arm${s}`, [`hand${s}`]: `fore${s}`, [`toe${s}`]: `hand${s}`, [`thigh${s}`]: "hips", [`shin${s}`]: `thigh${s}`, [`foot${s}`]: `shin${s}`, [`hoof${s}`]: `foot${s}` });
for (let i = 0; i < TAIL; i++) PARENT[`tail${i}`] = i ? `tail${i - 1}` : "hips";
const NAMES = Object.keys(PARENT), ID = Object.fromEntries(NAMES.map((n, i) => [n, i])), SOFT = new Set([ID.thighL, ID.thighR, ID.armL, ID.armR]);

function primDist(p, x, y, z) {
  if (p.c) { const u = (x - p.c[0]) / p.r[0], v = (y - p.c[1]) / p.r[1], w = (z - p.c[2]) / p.r[2], k0 = Math.sqrt(u * u + v * v + w * w), k1 = Math.hypot(u / p.r[0], v / p.r[1], w / p.r[2]); return k1 < 1e-6 ? -Math.min(...p.r) : (k0 * (k0 - 1)) / k1; }
  const { a, d } = p, px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)); return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - lerp(p.ra, p.rb, t);
}

/* 0 at the eye, 1 away from it: hair rooted in front of the eye must not lie over it. */
const bare = (def, x, y, z) => { const [ex, ey, ez, er] = def.eye.at, dz = z - ez; return 0.03 + 0.97 * smooth(er * 1.3, er * 4, Math.hypot(Math.abs(x) - ex, y - ey, dz > 0 ? dz * 0.6 : dz)); };

/* Surface nets over the body field, plus ears and tail, with skin weights and fur direction per vertex. */
function bodyGeometry(def) {
  if (def.body) return def.body;
  const P = []; def.shape({ ell: (b, c, r, k) => P.push({ b: ID[b], c, r, k }), cap: (b, a, e, ra, rb, k) => P.push({ b: ID[b], a, d: e.map((x, i) => x - a[i]), ra, rb, k }) }, def.joints);
  const field = (x, y, z) => { let d = 9; for (const p of P) d = smin(d, primDist(p, x, y, z), p.k); return d; }, pos = [], nor = [], si = [], sw = [], fur = [], comb = [], part = [], N = V(), C = V();
  const push = (x, y, z, nx, ny, nz, weights, len, cx, cy, cz, kind, t) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); fur.push(len); part.push(kind, t); N.set(nx, ny, nz); C.set(cx, cy, cz); C.addScaledVector(N, -C.dot(N)).normalize(); comb.push(C.x, C.y, C.z);
    weights.sort((a, b) => b[1] - a[1]); const w = weights.slice(0, 4); while (w.length < 4) w.push([0, 0]); const s = w.reduce((a, b) => a + b[1], 0); si.push(...w.map((q) => q[0])); sw.push(...w.map((q) => q[1] / s)); return pos.length / 3 - 1;
  };
  const { lo, h, n } = def.box, idx = surfaceNets(field, lo, h, n, 0.03, (x, y, z, g) => {
    const W = new Map(); for (const p of P) { const w = Math.exp(-Math.max(0, primDist(p, x, y, z)) * 2.6); if (w > 0.02) W.set(p.b, Math.max(W.get(p.b) || 0, w * w * (SOFT.has(p.b) ? 0.7 : 1))); }
    const legs = smooth(3.4, 1.8, y); return push(x, y, z, ...g, [...W], def.fur(x, y, z) * bare(def, x, y, z), 0, -0.3 - legs, -1 + legs * 0.75, 0, 0);
  });
  { const S = 10, R = 20, first = pos.length / 3, top = def.joints.tail0, end = def.joints[`tail${TAIL - 1}`], L = (top[1] - end[1]) * 1.2; // tail: hangs down in the rest pose
    for (let r = 0; r <= R; r++) { const t = r / R, y = top[1] + 0.25 - t * L, rad = def.tail * Math.pow(1 - t, 0.5) * (1 - 0.4 * t) + 0.03, f = clamp(((top[1] - y) / (top[1] - end[1])) * (TAIL - 1), 0, TAIL - 1), b = Math.floor(f), m = f - b;
      for (let s = 0; s < S; s++) { const a = (s / S) * 6.2832, c = Math.cos(a), d = Math.sin(a), w = [[ID[`tail${b}`], 1 - m + 0.001]]; if (b < TAIL - 1) w.push([ID[`tail${b + 1}`], m]); if (r < 3) w.push([ID.hips, 1 - r / 3]); push(c * rad, y, top[2] + d * rad, c, 0, d, w, def.tailFur * smooth(0, 0.2, t), 0, -1, 0, 2, t); } }
    for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) { const a = first + r * S + s, b = first + r * S + ((s + 1) % S); idx.push(a, b, a + S, b, b + S, a + S); } }
  for (const k of [1, -1]) for (const face of [1, -1]) { // ears: cupped blades, front and back
    const U = 10, W = 12, first = pos.length / 3, E = def.ear, root = V(...def.joints[k > 0 ? "earL" : "earR"]), x3 = V(E.face[0] * k, E.face[1], E.face[2]).normalize(), up = V(E.up[0] * k, E.up[1], E.up[2]).normalize(), sd = V().crossVectors(up, x3).normalize(); x3.crossVectors(sd, up);
    for (let v = 0; v <= W; v++) for (let u = 0; u <= U; u++) {
      const t = v / W, s = (u / U) * 2 - 1, w = E.w * Math.pow(Math.max(0, 1 - t), 0.6) * (0.72 + 0.95 * t), cup = (0.42 - 0.2 * t) * s * s * E.w * 1.5 + 0.12 * Math.sin(t * 3), p = root.clone().addScaledVector(up, t * E.h - 0.12).addScaledVector(sd, s * w).addScaledVector(x3, cup + face * 0.045 * (1 - s * s) * (1 - t * 0.8)), m = x3.clone().addScaledVector(sd, -s * 0.7).multiplyScalar(face).normalize();
      push(p.x, p.y, p.z, m.x, m.y, m.z, [[ID[k > 0 ? "earL" : "earR"], 1]], (face > 0 ? 0.12 : 0.22) + 0.12 * Math.abs(s), up.x, up.y, up.z, 1, face > 0 ? 1 : 0);
    }
    for (let v = 0; v < W; v++) for (let u = 0; u < U; u++) { const a = first + v * (U + 1) + u, b = a + 1, c = a + U + 1, d = c + 1; face > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
  }
  const g = new THREE.BufferGeometry(), set = (k, a, s, T = THREE.Float32BufferAttribute) => g.setAttribute(k, new T(a, s));
  set("position", pos, 3); set("normal", nor, 3); set("skinIndex", si, 4, THREE.Uint16BufferAttribute); set("skinWeight", sw, 4); set("aFur", fur, 1); set("aComb", comb, 3); set("aPart", part, 2); g.setIndex(idx); def.field = field; return (def.body = g);
}

/* Single bristles, rooted on the skin: mane, tail tuft, beard and a loose cover over the back. */
function hairGeometry(def) {
  if (def.hair) return def.hair;
  const src = bodyGeometry(def), r = rng(12), A = src.attributes, pos = [], nor = [], col = [], si = [], sw = [], off = [], idx = [], P = V(), D = V(), S = V(), N = V(), B = V(), S4 = 4;
  const strand = (v, len, width, lift, droop, shade, tip) => {
    const first = pos.length / 3; P.fromBufferAttribute(A.position, v); P.x += r.range(-0.07, 0.07); P.z += r.range(-0.07, 0.07); B.copy(P); N.fromBufferAttribute(A.normal, v); D.fromBufferAttribute(A.aComb, v).multiplyScalar(1 - lift).addScaledVector(N, lift).add(S.set(r.range(-0.16, 0.16), r.range(-0.1, 0.1), r.range(-0.16, 0.16))).normalize(); S.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(D).normalize();
    for (let i = 0; i <= S4; i++) {
      const t = i / S4, w = width * (1 - t * t * 0.9), c = lerp(shade, tip, smooth(0.55, 1, t)); for (const e of [-1, 1]) { pos.push(P.x + S.x * w * e, P.y + S.y * w * e, P.z + S.z * w * e); nor.push(N.x, N.y, N.z); col.push(c, t, 0); off.push(P.x - B.x, P.y - B.y, P.z - B.z, t); for (let k = 0; k < 4; k++) { si.push(A.skinIndex.getComponent(v, k)); sw.push(A.skinWeight.getComponent(v, k)); } }
      if (i) { const q = first + (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } D.y -= droop / S4; D.normalize(); P.addScaledVector(D, len / S4);
    }
  };
  for (let v = 0, n = A.position.count; v < n * def.bristles; v++) { const i = Math.floor(r() * n), h = bare(def, A.position.getX(i), A.position.getY(i), A.position.getZ(i)) > 0.9 && def.strand(A.position.getX(i), A.position.getY(i), A.position.getZ(i), A.aPart.getX(i), A.aPart.getY(i), r); if (h) strand(i, h.len * r.range(0.65, 1.1), h.width ?? 0.012, h.lift, h.droop ?? 0.1, r.range(0.55, 1.1), r.range(0.8, 1) + (r() < (h.pale ?? 0.3) ? 1.9 : 0)); }
  const g = new THREE.BufferGeometry(), set = (n, a, s, T = THREE.Float32BufferAttribute) => g.setAttribute(n, new T(a, s));
  set("position", pos, 3); set("normal", nor, 3); set("aTone", col, 3); set("aOff", off, 4); set("skinIndex", si, 4, THREE.Uint16BufferAttribute); set("skinWeight", sw, 4); g.setIndex(idx); return (def.hair = g);
}

const COMMON = /* glsl */`uniform float uYoung, uRed, uMud, uMale, uShells; float h3( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
  float n3( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`;
function furMaterial(def, u, shells) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.78, alphaTest: 0.5, envMapIntensity: 0.8 }); m.alphaToCoverage = true; m.defines.DRY = ""; m.defines.TRANSLUCENT = "vec3( 0.25, 0.2, 0.15 )"; m.uShells = { value: shells };
  return patch(m, `fur-${def.name}`, { ...u, uShells: m.uShells }, {
    "vertex:common": (s) => `${s}\nattribute float aFur; attribute vec3 aComb; attribute vec2 aPart; uniform float uShells, uBreath, uShort, uYoung; varying vec3 vRest, vRestN; varying vec2 vPart; varying float vT, vLen;`,
    "vertex:begin_vertex": (s) => `${s}
      vRest = position; vRestN = normal; vPart = aPart; vLen = aFur; vT = max( 0.0, 1.0 - float( gl_InstanceID ) / ( uShells - 1.0 ) ); // outermost first: hidden layers are skipped by the depth test
      vec3 lay = normalize( mix( normal, aComb, aPart.x > 1.5 ? 0.5 : aPart.x > 0.5 ? 0.7 : 0.6 + 0.28 * vT ) ); transformed += lay * ( aFur * uShort + 0.12 * uYoung * smoothstep( 0.06, 0.2, aFur ) ) * vT;
      if ( aPart.x < 0.5 ) transformed += normal * uBreath * exp( - position.z * position.z * 0.12 ) * smoothstep( 3.0, 4.6, position.y );`,
    "fragment:common": (s) => `${s}\nvarying vec3 vRest, vRestN; varying vec2 vPart; varying float vT, vLen;\n${COMMON}\n${def.coat}`,
    "fragment:map_fragment": () => /* glsl */`
      vec3 g = ( vRest * vec3( 11.0, 11.0, 7.5 ) + 1.7 * vec3( n3( vRest * 4.3 ), n3( vRest * 4.3 + 17.0 ), n3( vRest * 4.3 + 41.0 ) ) + vRest.zxy * vec3( 3.1, 2.3, 1.9 ) ) * mix( 2.0, 1.75, uYoung ), id = floor( g ); vec3 gx = dFdx( vRest ), gy = dFdy( vRest ); float far = smoothstep( 0.25, 0.9, sqrt( max( dot( gx, gx ), dot( gy, gy ) ) ) * 20.0 ); // far: single hairs are smaller than a pixel
      float rn = h3( id + 7.0 ), rn2 = h3( id + 91.0 ), rn3 = h3( id + 33.0 );
      vec3 o = fract( g ) - 0.5 - 0.35 * ( vec3( rn, rn2, rn3 ) - 0.5 ); o -= vRestN * dot( o, vRestN );
      float tall = 0.45 + 0.55 * rn, w = 0.6 * ( 1.0 - pow( vT / tall, 1.6 ) ), clump = n3( vRest * vec3( 3.1, 3.1, 1.5 ) );
      float skin = smoothstep( 0.03, 0.12, vLen ), clay = uMud * smoothstep( 0.62, 0.42, n3( vRest * 1.3 + 9.0 ) * 0.7 + n3( vRest * 6.0 ) * 0.3 + smoothstep( 4.0, 8.2, vRest.y ) * 0.22 - 0.12 * uMud );
      diffuseColor.a = vT < 0.01 ? 1.0 : clamp( 0.5 + ( w - length( o ) ) * 3.0, 0.0, 1.0 ) * step( vT, tall * mix( 1.0, 0.45, clay ) ) * step( 0.035, vLen ) * step( fract( vT * floor( vLen * 45.0 ) - 1e-4 ), floor( vLen * 45.0 ) / ( uShells - 1.0 ) ); // short hair needs few layers, bare skin none
      vec3 cc = coat( vRest, vPart, rn2, rn3, vT, normalize( vRestN ) ) * ( 0.5 + mix( 0.42 * rn, 0.21, far ) + 0.32 * clump + 0.34 * n3( vRest * vec3( 8.0, 8.0, 1.5 ) + 5.0 ) );
      cc = mix( cc, vec3( 0.105, 0.078, 0.055 ) * ( 0.6 + 0.6 * clump + 0.25 * rn ), clay );
      diffuseColor.rgb = cc * mix( 1.0, mix( 0.34, 1.12, sqrt( vT ) ), skin );`,
    "fragment:normal_fragment_maps": (s) => `${s}\nnormal = normalize( normal + ( vec3( rn, rn2, h3( id + 5.0 ) ) - 0.5 ) * 0.4 * skin * ( 1.0 - far ) );`,
  });
}

/* The bare nose: a flat disc with a rim for a boar, a rounded pad for a wolf, both with real nostrils. */
function noseGeometry({ r, holes, hole, deep, pad }) {
  const R = 34, S = 72, pos = [], col = [], idx = [], n = (x, y) => 0.5 + 0.25 * Math.sin(x * 47 + Math.sin(y * 31) * 2) + 0.25 * Math.sin(y * 53 + Math.sin(x * 37) * 2);
  for (let i = 0; i <= R; i++) for (let j = 0; j < S; j++) {
    const t = i / R, a = (j / S) * 6.2832, f = Math.min(1, t / 0.72), back = Math.max(0, (t - 0.72) / 0.28), k = pad ? Math.sin(t * 2.2) / 0.97 : f < 1 ? f : 1 - 0.14 * back, x = Math.cos(a) * k * r[0] * (1 + 0.05 * Math.sin(a)), y = Math.sin(a) * k * r[1] * (pad && Math.sin(a) < 0 ? 1 - 0.25 * Math.abs(Math.cos(a)) : 1);
    let z = pad ? Math.cos(t * 2.2) * r[2] : -r[2] * back + 0.028 * smooth(0.6, 0.9, f) * (1 - back) - 0.06 * smooth(0.93, 1, f), dark = 0; if (!pad || t < 0.75) for (const s of [1, -1]) { const u = (x - s * holes[0] - s * (pad ? 0.25 : -0.12) * (y - holes[1])) / hole[0], v = (y - holes[1]) / hole[1], q = Math.exp(-((u * u + v * v) ** 1.6)); z -= deep * q; dark = Math.max(dark, q); }
    if (!pad) z -= 0.02 * Math.exp(-((x / 0.035) ** 2)) * (y > 0.12 ? 1 : 0); else z -= 0.025 * Math.exp(-((x / 0.018) ** 2)) * (y < 0.02 ? 1 : 0); const c = (0.75 + 0.35 * n(x * 1.7, y * 1.7)) * (1 - 0.93 * smooth(0.25, 0.8, dark)); pos.push(x, y, z); col.push(c, c, c); if (i < R) { const p = i * S + j, q = i * S + ((j + 1) % S); idx.push(p, p + S, q, q, p + S, q + S); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

/* ---- pose helpers ---- */
const M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4(), basis = (m, d, pole) => { const x = d.clone().normalize(), y = pole.clone().addScaledVector(x, -pole.dot(x)).normalize(); return m.makeBasis(x, y, V().crossVectors(x, y)); };
const aim = (rd, rp, d, p) => Q().setFromRotationMatrix(basis(M1, d, p).multiply(basis(M2, rd, rp).transpose())), euler = (x, y = 0, z = 0) => Q().setFromEuler(new THREE.Euler(x, y, z, "YXZ")), wrap = (x) => x - Math.floor(x);
const LEGS = []; for (const [side, sg] of [["L", 1], ["R", -1]]) for (const front of [true, false]) LEGS.push({ front, sg, a: (front ? "arm" : "thigh") + side, b: (front ? "fore" : "shin") + side, c: (front ? "hand" : "foot") + side, d: (front ? "toe" : "hoof") + side,
  walk: front ? (sg > 0 ? 0.25 : 0.75) : sg > 0 ? 0 : 0.5, trot: front ? (sg > 0 ? 0.5 : 1) : sg > 0 ? 0 : 0.5, run: front ? (sg > 0 ? 0.52 : 0.62) : sg > 0 ? 0 : 0.12 });

export class Animal {
  constructor(scene, { def = BOAR, shells = 20, grown = 1, male = false } = {}) {
    this.def = def; this.u = { uYoung: { value: 0 }, uRed: { value: 0 }, uMud: { value: 0 }, uMale: { value: male ? 1 : 0 }, uBreath: { value: 0 }, uShort: { value: 1 }, uSway: { value: V() }, uClock: { value: 0 } }; this.male = male;
    const src = bodyGeometry(def), g = new THREE.InstancedBufferGeometry(); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.index = src.index; g.instanceCount = shells;
    this.root = new THREE.Group(); scene.add(this.root); this.bones = {}; for (const n of NAMES) { this.bones[n] = new THREE.Bone(); this.root.add(this.bones[n]); }
    const skeleton = new THREE.Skeleton(NAMES.map((n) => this.bones[n]), NAMES.map((n) => new THREE.Matrix4().makeTranslation(V(...def.joints[n]).negate()))), add = (geo, mat, cast) => { const m = new THREE.SkinnedMesh(geo, mat); m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = !cast; m.castShadow = !!cast; this.root.add(m); return m; };
    this.mesh = add(g, furMaterial(def, this.u, shells)); this.caster = add(src, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), true);
    const hm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, envMapIntensity: 0.8 }); hm.defines.DRY = ""; hm.defines.FEW_TAPS = "";
    this.hair = add(hairGeometry(def), patch(hm, `hair-${def.name}`, this.u, {
      "vertex:common": (q) => `${q}\nattribute vec3 aTone; attribute vec4 aOff; uniform vec3 uSway; uniform float uClock, uShort, uYoung; varying vec3 vTone, vRest;`,
      "vertex:begin_vertex": (q) => `${q}\nvTone = aTone; vRest = position; transformed -= aOff.xyz * ( 1.0 - uShort * ( 1.0 - 0.72 * uYoung ) ); transformed += aOff.w * aOff.w * ( uSway * 0.5 + 0.035 * sin( uClock * vec3( 2.1, 2.7, 1.9 ) + position.zxy * 1.7 ) );`,
      "fragment:common": (q) => `${q}\nvarying vec3 vTone, vRest; ${COMMON}\n${def.coat}`, "fragment:map_fragment": () => `diffuseColor.rgb = coat( vRest, vec2( 0.0 ), 0.5, 0.5, vTone.y * 0.7, vec3( sign( vRest.x ) * 0.8, 0.5, 0.0 ) ) * vTone.x * 0.9; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.1, 0.075, 0.052 ), uMud * 0.8 * smoothstep( 8.6, 6.0, vRest.y ) );`,
      "fragment:normal_fragment_begin": (q) => `${q}\nnormal = normalize( vNormal );` }));
    this.hairShare = 1; const strands = this.hair.geometry.index.count; this.hair.onBeforeRender = () => this.hair.geometry.setDrawRange(0, Math.floor((strands * this.hairShare) / 24) * 24);
    this.REST = {}; this.OFF = {}; this.W = {}; this.J = {}; for (const n of NAMES) { this.REST[n] = V(); this.OFF[n] = V(); this.W[n] = Q(); this.J[n] = V(); } this.face();
    this.phase = Math.random(); this.time = Math.random() * 9; this.mix = {}; this.look = V(); this.lookT = V(); this.nextLook = 0; this.gait = 0; this.dip = 0; this.dipV = 0; this.breathing = 0; this.steps = []; this.wag = [...Array(TAIL)].map(() => ({ a: 0, v: 0, s: 0, sv: 0 })); this.ears = [0, 1].map(() => ({ a: 0, v: 0, next: 0 })); this.nextBlink = 0; this.nose = V(); this.neckBend = 0; this.lift = {}; this.seen = null; this.down = true; this.grow(grown);
  }
  face() {
    const { def } = this, at = (bone, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat), j = def.joints[bone]; m.position.set(x - j[0], y - j[1], z - j[2]); this.bones[bone].add(m); return m; };
    const eye = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.8 }), lid = (this.lid = new THREE.MeshStandardMaterial({ roughness: 0.8, envMapIntensity: 0.3 })), horn = new THREE.MeshStandardMaterial({ color: 0x1b1613, roughness: 0.55 }), [ex, ey, ez, er] = def.eye.at; this.eyes = [];
    for (const k of [1, -1]) {
      let sx = 3; while (sx > 0.1 && def.field(sx, ey, ez) > 0) sx -= 0.01; // sits in the surface of the head
      const e = new THREE.Group(), look = V(def.eye.look[0] * k, def.eye.look[1], def.eye.look[2]).normalize(), ball = new THREE.SphereGeometry(er, 40, 28), q = ball.attributes.position, c = new Float32Array(q.count * 3), v = V(), iris = new THREE.Color(def.eye.color), col = new THREE.Color();
      for (let i = 0; i < q.count; i++) { const a = v.fromBufferAttribute(q, i).normalize().angleTo(look); col.copy(iris).multiplyScalar(1 - 0.75 * smooth(0.55, 0.8, a) + 0.25 * Math.sin(a * 60)); if (a > 0.85) col.setRGB(0.05, 0.035, 0.03); col.multiplyScalar(smooth(def.eye.pupil, def.eye.pupil + 0.08, a) * 0.98 + 0.02).toArray(c, i * 3); } ball.setAttribute("color", new THREE.BufferAttribute(c, 3));
      const lids = [new THREE.SphereGeometry(er * 1.13, 24, 10, 0, 6.2832, 0, 1.12), new THREE.SphereGeometry(er * 1.13, 24, 10, 0, 6.2832, 2.36, 0.782)].map((g) => { const m = new THREE.Mesh(g, lid); e.add(m); return m; }); e.add(new THREE.Mesh(ball, eye)); e.lid = lids[0]; e.k = k; const j = def.joints.head; e.position.set((sx - er * 0.66) * k - j[0], ey - j[1], ez - j[2]); this.bones.head.add(e); this.eyes.push(e);
    }
    const nm = (this.noseSkin = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.68, clearcoat: 0.15, clearcoatRoughness: 0.5, envMapIntensity: 0.3 })); for (const m of [nm, lid, eye, horn]) m.defines.DRY = ""; at("snout", def.nose.geo ??= noseGeometry(def.nose), nm, ...def.nose.at);
    def.extras?.({ at, horn, animal: this, THREE });
    this.root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) o.receiveShadow = true; }); // or snout and eyes glow in the shade
  }
  /* 0 = newborn, 1 = adult */
  grow(g) {
    const { def } = this, k = def.young ? 1 - smooth(0, 0.85, g) : 0; this.grown = g; this.young = k; this.size = def.young ? lerp(0.29, 1, Math.pow(clamp(g), 0.9)) * (this.male ? lerp(1, 1.18, clamp(g)) : 1) : 1; this.S = 0.1 * this.size; this.root.scale.setScalar(this.S);
    for (const n of NAMES) { const a = def.joints[n], b = def.young?.joint(n, a) ?? a; this.REST[n].set(...a.map((x, i) => lerp(x, b[i], k))); const s = def.young?.scale[n.replace(/[LR]$/, "").replace(/\d$/, "")] ?? [1, 1, 1]; this.bones[n].scale.set(...s.map((x) => lerp(1, x, k))); }
    if (this.male) for (const n of ["chest", "neck"]) this.bones[n].scale.multiply(V(1.08, 1.07, 1));
    for (const n of NAMES) { const p = PARENT[n]; this.OFF[n].copy(this.REST[n]); if (p) this.OFF[n].sub(this.REST[p]); }
    const u = this.u; u.uYoung.value = smooth(0.42, 0.18, g); u.uRed.value = smooth(0.18, 0.42, g) * smooth(0.95, 0.62, g); u.uShort.value = lerp(1, 0.5, k); this.noseSkin.color.setRGB(...def.nose.color.map((c, i) => lerp(c, (def.nose.young ?? def.nose.color)[i], u.uYoung.value))); this.lid.color.setRGB(...def.eye.lid.map((c, i) => lerp(c, (def.eye.lidYoung ?? def.eye.lid)[i], u.uYoung.value))); this.tusks?.scale.setScalar(this.male ? smooth(0.5, 1, g) + 1e-3 : 1e-3);
  }
  set mud(v) { this.u.uMud.value = v; }
  get mud() { return this.u.uMud.value; }
  detail(n) { this.mesh.geometry.instanceCount = n; this.mesh.material.uShells.value = n; this.hair.visible = n > 7; this.hairShare = n > 16 ? 1 : 0.45; }

  /* s: { pos, quat, speed, turn, grounded, root 0..1 (snout in the ground), noseY, sniff, eat, lie, roll, call, alert } */
  update(dt, s) {
    this.time += dt; const T = this.time, { W, J, OFF, REST, S, def } = this, to = (n, v, r) => (this.mix[n] = (this.mix[n] ?? 0) + ((v || 0) - (this.mix[n] ?? 0)) * damp(r, dt));
    this.root.position.copy(s.pos); this.root.quaternion.copy(s.quat); this.root.updateMatrixWorld(true); const size = Math.sqrt(this.size), v = s.speed / size;
    const root = to("root", s.root, 5), sniff = to("sniff", s.sniff, 5), eat = to("eat", s.eat, 9), lie = to("lie", s.lie || s.roll ? 1 : 0, 3.2), side = to("side", s.roll || s.nurse ? 1 : 0, 2.6), call = to("call", s.call, 12), alert = to("alert", s.alert, 6), air = to("air", s.grounded ? 0 : 1, 14), moving = to("moving", clamp(s.speed / (0.16 * size)), 9), trot = to("trot", smooth(1.15, 1.9, v), 5), run = to("run", smooth(3.1, 4.4, v), 5);
    const stride = this.size * lerp(lerp(0.62, 1.05, clamp(v / 1.6)), 2.5, run) * (def.stride ?? 1), freq = s.speed < 0.02 ? 0 : Math.min(s.speed / stride, 5.2), before = this.phase; this.phase += freq * dt; const p0 = this.phase, on = moving * (1 - air) * (1 - lie);
    if (s.grounded && !this.down) this.dipV -= 7; this.down = s.grounded; for (let i = 0, h = Math.min(dt, 0.05) / 3; i < 3; i++) { this.dipV += (-320 * this.dip - 24 * this.dipV) * h; this.dip = clamp(this.dip + this.dipV * h, -1.2, 0.4); }
    if (T > this.nextLook) { this.nextLook = T + 0.8 + Math.random() * 3; this.lookT.set((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 1.1 * (1 - moving), 0); } if (s.gaze != null) this.lookT.set(0, s.gaze, 0); this.look.lerp(this.lookT, damp(5, dt));
    this.breathing += dt * lerp(2.2, 7.5, Math.max(run, lie * 0)) * (1.6 - 0.6 * this.size); const breath = Math.sin(this.breathing), c1 = (x, a = 0) => Math.cos((p0 * x - a) * 6.2832), turn = clamp(s.turn * 0.16, -0.5, 0.5);

    // trunk: sways at a walk, bounces at a trot, rocks at a gallop; crouches to dig
    const plow = root * Math.sin(T * 7.5), J0 = J.hips.copy(REST.hips); J0.y += on * (0.05 * c1(2) * (1 - trot) + 0.13 * trot * (1 - run) * c1(2, 0.1) + 0.42 * run * c1(1, 0.32)) + this.dip - Math.max(root, eat * 0.8) * (0.3 + 0.95 * this.young) - breath * 0.012; J0.x += on * (1 - trot) * 0.09 * c1(1, 0.25);
    const low = lie * (1 - side) * (REST.hips.y - def.belly) + side * (REST.hips.y - def.flank); J0.y -= low; const writhe = s.roll ? side * Math.sin(T * 3.1) : 0, pitch = on * run * 0.16 * c1(1, 0.05) + Math.max(root, eat * 0.8) * (0.13 + 0.08 * this.young) + plow * 0.012 - clamp((s.vy || 0) * 0.09, -0.35, 0.35) * air, flex = on * run * 0.2 * c1(1, 0.3);
    W.hips.copy(euler(pitch - flex * 0.5, -turn * 0.35 + on * (1 - run) * 0.045 * c1(1), -turn * 0.12 * clamp(v / 3) + side * (1.42 + writhe * 0.5)));
    const child = (n, q) => { const p = PARENT[n]; W[n].copy(W[p]).multiply(q); J[n].copy(OFF[n]).applyQuaternion(W[p]).add(J[p]); };
    child("spine", euler(flex * 0.5, turn * 0.6 - on * 0.05 * c1(1))); child("chest", euler(flex * 0.5 + root * 0.06, turn * 0.6 + plow * 0.02));

    // head: carried low, nods with the steps; to root, the neck bends until the snout is where it should be
    const swing = (root * 0.16 * Math.sin(T * 3.1) + sniff * 0.2 * Math.sin(T * 1.9)) * (1 - 0.5 * moving), chew = eat * Math.sin(T * 17) * 0.5 + 0.5 * eat, tipO = V(...def.tip).sub(V(...def.joints.snout)).multiply(this.bones.snout.scale), pose = (a) => { child("neck", euler(a * 0.62, turn * 0.6 + swing * 0.7 + this.look.y * 0.35 * (1 - root), 0)); child("head", euler(a * 0.38 - (root + sniff) * 0.05 + call * -0.16 * Math.max(0, Math.sin(T * 5)) + this.look.x * (1 - root), turn * 0.4 + swing + this.look.y * 0.5 * (1 - root), swing * -0.2)); child("snout", euler(-root * 0.1 + 0.05 * Math.sin(T * 13) * Math.max(root, sniff * 0.7), 0.05 * Math.sin(T * 9.5) * sniff)); return this.nose.copy(tipO).applyQuaternion(W.snout).add(J.snout).y; };
    const carry = def.carry - alert * 0.22 + on * (0.05 * c1(2, 0.15) * (1 - run) - run * 0.18 * c1(1, 0.1)) + trot * -0.05 - lie * (1 - side) * 0.18, want = Math.max(root, sniff, eat);
    if (want > 0.02) { const tx = this.nose.clone().applyMatrix4(this.root.matrixWorld), floor = (height(tx.x, tx.z) - s.pos.y) / S, goal = floor + (s.noseY ?? 0) / S * root + sniff * (1 - root) * (0.75 + 0.3 * Math.sin(T * 1.3)) + 0.12 + plow * 0.12; let a = -0.2, b = 1.35; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; pose(m) > goal ? (a = m) : (b = m); } this.reach = (this.reach ?? a) + ((a + b) / 2 - (this.reach ?? a)) * damp(12, dt); } else this.reach = carry;
    pose(lerp(carry, this.reach, clamp(want * 1.15)) + side * 0.12); child("jaw", euler(0.04 + chew * 0.2 + call * 0.22 * Math.max(0, Math.sin(T * 5))));

    for (const [i, n, sg] of [[0, "earL", 1], [1, "earR", -1]]) { const e = this.ears[i], h = Math.min(dt, 0.033); if (T > e.next) { e.next = T + 0.7 + Math.random() * 4; e.v += (Math.random() < 0.5 ? -1 : 1) * 7; } e.v += ((-0.5 * run - 0.15 * root + alert * 0.12 - lie * 0.12) - e.a) * 300 * h; e.v *= Math.exp(-14 * h); e.a += e.v * h; child(n, euler(e.a, -e.a * 0.4 * sg, -e.a * 0.35 * sg)); }
    for (let i = 0; i < TAIL; i++) { const q = this.wag[i], h = Math.min(dt, 0.033), swish = (moving > 0.3 || root > 0.3 ? 0.13 : 0.07) * Math.sin(T * (root > 0.3 ? 9 : 4.2) - i * 0.7) * (1 + (Math.sin(T * 0.6) > 0.5 ? 1.5 : 0)), goal = (i ? 0.07 : 0.3 + (def.young ? 1.05 : 0.3) * run + 0.25 * alert); q.v += ((goal - q.a) * 120 - q.v * 13) * h; q.a += q.v * h; q.sv += ((swish - turn * 0.2 - q.s) * 120 - q.sv * 13) * h; q.s += q.sv * h; child(`tail${i}`, euler(q.a, 0, q.s)); }

    // legs: hoof target from the gait -> snapped to the ground -> cannon bone -> two-bone IK
    this.steps.length = 0; const duty = lerp(lerp(0.64, 0.47, trot), 0.3, run), span = clamp((stride * duty) / S, 0, 7.2) * on;
    for (const L of LEGS) {
      const { front, sg, a, b, c, d } = L, u0 = lerp(lerp(L.walk, L.trot, trot), L.run, run), was = wrap(before - u0), u = wrap(p0 - u0), hoof = REST[d], t = hoof.clone(); let y = 0, fold = 0; if (was > u && s.grounded && on > 0.3) this.steps.push(L);
      if (u < duty) { t.z += (0.5 - u / duty) * span; fold = smooth(0.7, 1, u / duty) * 0.5; } else { const w = (u - duty) / (1 - duty); t.z += (-0.5 + w * w * (3 - 2 * w)) * span; y = Math.sin(w * Math.PI) * on * lerp(front ? 0.75 : 0.6, 1.5, Math.max(trot * 0.4, run)); fold = 0.5 + 0.5 * Math.sin(Math.min(1, w * 1.35) * Math.PI) * (1 - 0.2 * w); if (w > 0.75) fold *= (1 - w) * 4; }
      fold *= on; t.y += y; if (front) { t.z += root * 0.45; t.x *= 1 + root * 0.18; if (root > 0.4 && on < 0.3 && sg > 0) { const k = Math.max(0, Math.sin(T * 1.1)) ** 8; t.y += k * 0.5; t.z += k * 0.3; } }
      const w = t.clone().setY(0).applyMatrix4(this.root.matrixWorld), drop = clamp((height(w.x, w.z) - w.y) / S, -2.4, 2); this.lift[d] = (this.lift[d] ?? drop) + (drop - (this.lift[d] ?? drop)) * damp(22, dt); t.y += this.lift[d] * (1 - air); L.w = w;
      if (air > 0.01) t.lerp(V(hoof.x, hoof.y + 1.6, hoof.z + (front ? 1.8 : -1.6)), air);
      if (lie > 0.01) { const flat = V(hoof.x * 1.15, 0.12, hoof.z + (front ? 1.6 : 2.3)); if (side > 0.01) { const kick = s.roll ? 0.5 * Math.sin(T * 6 + (front ? 0 : 2) + sg) : 0; flat.lerp(hoof.clone().add(V(0, 1.4 + kick, front ? 1.1 : 0.9 + kick)).sub(REST.hips).applyQuaternion(W.hips).add(J.hips), side); } t.lerp(flat, lie); fold = lerp(fold, front ? 0.85 : 0.75, lie * (1 - side)); }
      const cannon = REST[c].clone().sub(hoof), bend = Q().setFromAxisAngle(V(1, 0, 0), front ? fold * 1.25 - 0.08 * on * (u < duty ? (0.5 - u / duty) * 2 : 0) : fold * 0.75 + (u < duty ? (u / duty - 0.4) * 0.5 : 0.1) * on), body = Q().slerp(W.hips, side); cannon.applyQuaternion(bend).applyQuaternion(body); const knee2 = t.clone().add(cannon), par = PARENT[a]; J[a].copy(OFF[a]).applyQuaternion(W[par]).add(J[par]); const base = J[a];
      const u1 = OFF[b], u2 = OFF[c], l1 = u1.length(), l2 = u2.length(), D = knee2.clone().sub(base), len = clamp(D.length(), Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.992); D.normalize(); knee2.copy(base).addScaledVector(D, len);
      const line = u1.clone().add(u2).normalize(), rp = u1.clone().addScaledVector(line, -u1.dot(line)).normalize(), pole = rp.clone().applyQuaternion(W[par]); pole.addScaledVector(D, -pole.dot(D)).normalize(); const cs = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), mid = base.clone().addScaledVector(D, l1 * cs).addScaledVector(pole, l1 * Math.sqrt(1 - cs * cs));
      J[b].copy(mid); J[c].copy(knee2); W[a].copy(aim(u1, rp, mid.clone().sub(base), pole)); W[b].copy(aim(u2, rp, knee2.clone().sub(mid), pole)); W[c].copy(body).multiply(bend); J[d].copy(OFF[d]).applyQuaternion(W[c]).add(J[c]); W[d].copy(body).multiply(euler(fold * (front ? 1.5 : 1.2)));
    }
    for (const n of NAMES) { this.bones[n].quaternion.copy(W[n]); this.bones[n].position.copy(J[n]); }
    if (T > this.nextBlink) this.nextBlink = T + 1.5 + Math.random() * 5; const shut = this.nextBlink - T < 0.13 || s.roll || (s.lie && Math.sin(T * 0.4) > -0.3); for (const e of this.eyes) { e.scale.setScalar(1 + 0.16 * this.young); e.lid.rotation.z += (-e.k * (shut ? 1.15 : 0.12) - e.lid.rotation.z) * damp(28, dt); }
    this.u.uBreath.value = breath * lerp(0.05, 0.1, run); this.u.uClock.value = T; this.u.uSway.value.lerp(V(0, on * 0.14 * c1(2), -clamp(v * 0.05, 0, 0.3)), damp(8, dt));
  }
  /* world position of the tip of the snout */
  snout(out) { return out.copy(this.nose).applyMatrix4(this.root.matrixWorld); }
}
export { BOAR, WOLF };
