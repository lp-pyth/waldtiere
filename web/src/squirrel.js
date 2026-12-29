// The red squirrel (Sciurus vulgaris) and the pine marten (Martes martes), whose shapes are in forms.js: body sculpted from a distance field, shell fur, tail and ear tufts of single hairs,
// and a procedural skeleton with leg IK. Units: model cm, enlarged by SCALE.
import * as THREE from "three";
import { rng, clamp, lerp, smooth, smin, damp, surfaceNets } from "./util.js";
import { dist, normal } from "./world.js";
import { patch } from "./materials.js";
import { SQUIRREL, PINE } from "./forms.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const SHELLS = 26, TAIL = 8, SCALE = 0.0123;

const PARENT = { hips: null, spine: "hips", chest: "spine", neck: "chest", head: "neck" };
for (const s of ["L", "R"]) Object.assign(PARENT, { [`arm${s}`]: "chest", [`fore${s}`]: `arm${s}`, [`hand${s}`]: `fore${s}`, [`thigh${s}`]: "hips", [`shin${s}`]: `thigh${s}`, [`foot${s}`]: `shin${s}` });
for (const s of ["L", "R"]) PARENT[`ear${s}`] = "head";
for (let i = 0; i < TAIL; i++) PARENT[`tail${i}`] = i ? `tail${i - 1}` : "hips";
const NAMES = Object.keys(PARENT), ID = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const restOf = (f) => (f.rest ??= Object.fromEntries(NAMES.map((n) => { const m = /^(\w+?)([LR])$/.exec(n), t = /^tail(\d)$/.exec(n); if (t) return [n, V(f.tail0[0], f.tail0[1], f.tail0[2] - t[1] * f.link)]; if (!m) return [n, V(...f.joints[n])]; const [x, y, z] = f.joints[m[1]]; return [n, V(m[2] === "L" ? x : -x, y, z)]; })));

/* Body shape: ellipsoids and tapered capsules, each tied to a bone. */
function primitives(f) {
  const P = [], ell = (bone, c, r, k) => P.push({ b: ID[bone], c, r, k }), cap = (bone, a, b, ra, rb, k) => P.push({ b: ID[bone], a, d: b.map((x, i) => x - a[i]), ra, rb, k });
  f.shape(ell, cap, (n, k) => { const [x, y, z] = f.joints[n]; return [x * k, y, z]; }); return P;
}
function primDist(p, x, y, z) {
  if (p.c) {
    const u = (x - p.c[0]) / p.r[0], v = (y - p.c[1]) / p.r[1], w = (z - p.c[2]) / p.r[2], k0 = Math.sqrt(u * u + v * v + w * w), k1 = Math.hypot(u / p.r[0], v / p.r[1], w / p.r[2]);
    return k1 < 1e-6 ? -Math.min(...p.r) : (k0 * (k0 - 1)) / k1;
  }
  const { a, d } = p, px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * d[0] + py * d[1] + pz * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
  return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - lerp(p.ra, p.rb, t);
}

const THIGHS = new Set([ID.thighL, ID.thighR]); // soft hold, so the belly does not follow the legs
/* Surface nets over the body field, plus ears and tail, with skin weights and fur direction per vertex. */
function bodyGeometry(form) {
  if (form.body) return form.body;
  const REST = restOf(form), LINK = form.link, T0 = form.tail0, P = primitives(form), body = (x, y, z) => { let d = 9; for (const p of P) d = smin(d, primDist(p, x, y, z), p.k); return d; };
  const pos = [], nor = [], si = [], sw = [], fur = [], comb = [], part = [];
  const N = V(), C = V();
  const push = (x, y, z, nx, ny, nz, weights, len, cx, cy, cz, kind, t) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); fur.push(len); part.push(kind, t);
    N.set(nx, ny, nz); C.set(cx, cy, cz); C.addScaledVector(N, -C.dot(N)).normalize(); comb.push(C.x, C.y, C.z);
    weights.sort((a, b) => b[1] - a[1]); const w = weights.slice(0, 4); while (w.length < 4) w.push([0, 0]); const s = w.reduce((a, b) => a + b[1], 0);
    si.push(...w.map((q) => q[0])); sw.push(...w.map((q) => q[1] / s)); return pos.length / 3 - 1;
  };
  const idx = surfaceNets(body, form.box[0], 0.145, form.box[1], 0.03, (x, y, z, g) => {
    const W = new Map(); for (const p of P) { const w = Math.exp(-Math.max(0, primDist(p, x, y, z)) * 3.2); if (w > 0.02) W.set(p.b, Math.max(W.get(p.b) || 0, w * w * (THIGHS.has(p.b) ? 0.75 : 1))); }
    const legs = smooth(3, 1.4, y); return push(x, y, z, ...g, [...W], form.fur(x, y, z), 0, -0.35 - legs, -1 + legs * 0.8, 0, 0);
  });
  // tail: a thin core that carries long, back-combed hair
  { const S = 14, R = 36, first = pos.length / 3, L = TAIL * LINK + 0.2;
    for (let r = 0; r <= R; r++) { const t = r / R, z = T0[2] + 0.4 - t * L, rad = form.core(t), f = clamp((T0[2] - z) / LINK, 0, TAIL - 1), b = Math.floor(f), m = f - b;
      for (let s = 0; s < S; s++) { const a = (s / S) * 6.2832, c = Math.cos(a), d = Math.sin(a);
        const w = [[ID[`tail${b}`], 1 - m + 0.001]]; if (b < TAIL - 1) w.push([ID[`tail${b + 1}`], m]); if (r < 4) w.push([ID.hips, 1 - r / 4]);
        push(c * rad, T0[1] + d * rad, z, c, d, 0, w, lerp(0.4, 1.3, smooth(0, 0.2, t)) * lerp(1, 0.6, smooth(0.7, 1, t)), 0, 0, -1, 2, t); } }
    for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) { const a = first + r * S + s, b = first + r * S + ((s + 1) % S); idx.push(a, a + S, b, b, a + S, b + S); } }
  // ears: cupped blades, front and back
  for (const k of [1, -1]) for (const face of [1, -1]) {
    const { foot: E, up: O, long, wide, cup: bowl } = form.ear, U = 10, W = 14, first = pos.length / 3, x3 = V(E[0] * k, E[1], E[2]).normalize(), up = V(O[0] * k, O[1], O[2]).normalize(), sd = V().crossVectors(up, x3).normalize(); x3.crossVectors(sd, up);
    for (let v = 0; v <= W; v++) for (let u = 0; u <= U; u++) {
      const t = v / W, s = (u / U) * 2 - 1, w = wide(t), cup = bowl * s * s + 0.12 * Math.sin(t * 3);
      const p = REST[k > 0 ? "earL" : "earR"].clone().addScaledVector(up, t * long).addScaledVector(sd, s * w).addScaledVector(x3, cup + face * 0.035 * (1 - s * s) * (1 - t));
      const m = x3.clone().addScaledVector(sd, -s * 0.8).multiplyScalar(face).normalize();
      push(p.x, p.y, p.z, m.x, m.y, m.z, [[ID[k > 0 ? "earL" : "earR"], 1]], (face > 0 ? 0.06 : 0.16) + t * 0.25, up.x, up.y, up.z, 1, face > 0 ? 1 : 0);
    }
    for (let v = 0; v < W; v++) for (let u = 0; u < U; u++) { const a = first + v * (U + 1) + u, b = a + 1, c = a + U + 1, d = c + 1; face > 0 ? idx.push(a, b, c, b, d, c) : idx.push(a, c, b, b, c, d); }
  }
  const g = new THREE.BufferGeometry(), set = (k, a, s, T = THREE.Float32BufferAttribute) => g.setAttribute(k, new T(a, s));
  set("position", pos, 3); set("normal", nor, 3); set("skinIndex", si, 4, THREE.Uint16BufferAttribute); set("skinWeight", sw, 4); set("aFur", fur, 1); set("aComb", comb, 3); set("aPart", part, 2); g.setIndex(idx);
  return (form.body = g);
}

/* Tail and ear tufts: thousands of single tapered hairs, skinned to the bone they grow from. */
function hairGeometry(form) {
  if (form.locks) return form.locks;
  const REST = restOf(form), LINK = form.link, T0 = form.tail0, tail = form.tail, r = rng(12), pos = [], nor = [], col = [], si = [], sw = [], tips = [], idx = [], P = V(), D = V(), S = V(), N = V(), full = 5;
  const hair = (root, dir, bend, len, width, bones, tone, S4 = full) => { // tone(t) -> colour
    const first = pos.length / 3; D.copy(dir).normalize(); S.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(D).normalize(); P.copy(root); N.copy(dir).normalize();
    for (let i = 0; i <= S4; i++) {
      const t = i / S4, w = width * (1 - t * t * 0.92), c = tone(t);
      for (const e of [-1, 1]) { pos.push(P.x + S.x * w * e, P.y + S.y * w * e, P.z + S.z * w * e); nor.push(N.x, N.y, N.z); col.push(...c); tips.push(t * t * len / 3.9); si.push(bones[0][0], bones[1][0], 0, 0); sw.push(bones[0][1], bones[1][1], 0, 0); }
      if (i) { const q = first + (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
      D.addScaledVector(bend, 1 / S4).normalize(); P.addScaledVector(D, len / S4);
    }
  };
  const L = TAIL * LINK, mix3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
  for (let i = 0; i < tail.n; i++) {
    const t = Math.pow(r(), 0.85), a = r() * 6.2832, c = Math.cos(a), d = Math.sin(a), z = T0[2] + 0.2 - t * L, f = clamp((T0[2] - z) / LINK, 0, TAIL - 1), b = Math.floor(f), m = f - b;
    const len = tail.len(t, c) * r.range(0.6, 1.08), end = smooth(0.75, 1, t), shade = r.range(0.7, 1.15), pale = r() < 0.12 ? 0.5 : 0;
    hair(V(c * tail.root, T0[1] + d * tail.root, z), V(c * (1 - end * 0.65), d * (1 - end * 0.65), -0.42 - end * 1.3), V(r.range(-0.12, 0.12), r.range(-0.12, 0.12), -0.6), len, tail.width,
      [[ID[`tail${b}`], 1 - m], [ID[`tail${Math.min(TAIL - 1, b + 1)}`], m]], (q) => tail.color(q, pale, t).map((x) => x * shade));
  }
  if (form.tuft) for (const k of [1, -1]) for (let i = 0; i < 330; i++) {
    const h = Math.pow(r(), 0.7), up = V(0.2 * k, 1, -0.22).normalize(), root = V(0.86 * k, 7, 5.15).addScaledVector(up, 0.8 + h * 0.92).add(V(r.range(-0.3, 0.3) * (1.15 - h), 0, r.range(-0.3, 0.25) * (1.15 - h))), sh = r.range(0.7, 1.3);
    hair(root, up.clone().add(V(r.range(-0.16, 0.16), 0, r.range(-0.2, 0.12))), V(r.range(-0.1, 0.1), 0, -0.12), r.range(0.8, 1.75) * (0.45 + 0.55 * h), 0.024, [[ID[k > 0 ? "earL" : "earR"], 1], [ID.head, 0]], (q) => mix3([0.13, 0.042, 0.018], [0.075, 0.028, 0.014], q).map((x) => x * sh));
  }
  // guard hairs: longer than the wool, they soften the outline
  { const b = bodyGeometry(form).attributes, n = b.position.count, G = form.guard; for (let i = 0, t = 0; i < G.n && t < G.n * 6; t++) { const k = Math.floor(r() * n); if (b.aPart.getX(k) > 0.5) continue; const p = V().fromBufferAttribute(b.position, k), c = G.color(p.x, p.y, p.z), len = b.aFur.getX(k); if (!c || len < 0.12) continue; i++;
    const m = V().fromBufferAttribute(b.normal, k), l = V().fromBufferAttribute(b.aComb, k), sh = r.range(0.6, 1.35); hair(p, m.clone().multiplyScalar(0.62).add(l).add(V(r.range(-0.2, 0.2), r.range(-0.15, 0.15), 0)), l.clone().multiplyScalar(0.5), len * G.len * r.range(1.1, 1.75), 0.02, [[b.skinIndex.getX(k), b.skinWeight.getX(k)], [b.skinIndex.getY(k), b.skinWeight.getY(k)]], () => c.map((x) => x * sh), 2); } }
  const g = new THREE.BufferGeometry(), set = (n, a, s, T = THREE.Float32BufferAttribute) => g.setAttribute(n, new T(a, s));
  set("position", pos, 3); set("normal", nor, 3); set("color", col, 3); set("aTip", tips, 1); set("skinIndex", si, 4, THREE.Uint16BufferAttribute); set("skinWeight", sw, 4); g.setIndex(idx);
  return (form.locks = g);
}

function furMaterial(state, shells, form, { tone = [1, 1, 1], bib = [1, 1, 1] } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.72, alphaTest: 0.5, envMapIntensity: 0.9 });
  m.alphaToCoverage = true;
  m.defines.DRY = ""; m.defines.TRANSLUCENT = "vec3( 0.35, 0.28, 0.2 )";
  m.uShells = { value: shells };
  return patch(m, "fur " + form.name, { uLag: state.lag, uBreath: state.breath, uShells: m.uShells, uTone: { value: V(...tone) }, uBib: { value: V(...bib) } }, {
    "vertex:common": (s) => `${s}
      attribute float aFur; attribute vec3 aComb; attribute vec2 aPart; uniform float uShells, uBreath; uniform vec3 uLag;
      varying vec3 vRest, vRestN; varying vec2 vPart; varying float vT, vLen;`,
    "vertex:begin_vertex": (s) => `${s}
      vRest = position; vRestN = normal; vPart = aPart; vLen = aFur; vT = float( gl_InstanceID ) / ( uShells - 1.0 );
      vec3 lay = normalize( mix( normal, aComb, aPart.x > 1.5 ? 0.36 + 0.2 * vT + 0.4 * smoothstep( 0.6, 1.0, aPart.y ) : aPart.x > 0.5 ? 0.85 : 0.35 + 0.45 * vT ) + uLag * vT * ( aPart.x > 0.5 && aPart.x < 1.5 ? 0.0 : 0.5 ) );
      transformed += lay * aFur * vT;
      if ( aPart.x < 0.5 ) transformed += normal * uBreath * exp( -position.z * position.z * 0.1 ) * smoothstep( 2.2, 3.4, position.y ); // flanks breathe`,
    "fragment:common": (s) => `${s}\nvarying vec3 vRest, vRestN; varying vec2 vPart; varying float vT, vLen; uniform vec3 uTone, uBib;\n${form.coat}`,
    "fragment:map_fragment": () => /* glsl */`
      float dens = vPart.x > 1.5 ? 17.0 : ${form.density.toFixed(1)};
      vec3 g = vRest * dens, id = floor( g ); float rn = h3( id + 7.0 ), rn2 = h3( id + 91.0 );
      vec3 o = fract( g ) - 0.5 - 0.3 * ( vec3( rn, rn2, h3( id + 33.0 ) ) - 0.5 );
      o -= vRestN * dot( o, vRestN );
      float tall = vPart.x > 1.5 ? 0.35 + 0.65 * rn : 0.55 + 0.45 * rn, w = ( vPart.x > 1.5 ? 1.0 : 0.62 ) * ( 1.0 - pow( vT / tall, 1.5 ) );
      diffuseColor.a = vT < 0.01 ? 1.0 : clamp( 0.5 + ( w - length( o ) ) * 3.0, 0.0, 1.0 ) * step( vT, tall );
      vec3 cc = coat( vRest, vPart, rn2, normalize( vRestN ) );
      cc *= mix( uTone, uBib, smoothstep( 0.35, 0.7, cc.b / cc.r ) ) * ( 0.72 + 0.55 * rn );
      if ( vPart.x > 1.5 ) cc *= 0.8 + 0.5 * vT;
      else cc = mix( cc, cc * 1.35 + 0.02, smoothstep( 0.6, 1.0, vT ) );
      float skin = smoothstep( 0.05, 0.16, vLen );
      diffuseColor.rgb = cc * mix( 0.9, mix( 0.3, 1.0, sqrt( vT ) ), skin );`,
    "fragment:normal_fragment_maps": (s) => `${s}\nnormal = normalize( normal + ( vec3( rn, rn2, h3( id + 5.0 ) ) - 0.5 ) * 0.5 * skin );`,
  });
}

/* ---- pose helpers ---- */
const Q = () => new THREE.Quaternion(), M1 = new THREE.Matrix4(), M2 = new THREE.Matrix4();
const basis = (m, d, pole) => { const x = d.clone().normalize(), y = pole.clone().addScaledVector(x, -pole.dot(x)).normalize(), z = V().crossVectors(x, y); return m.makeBasis(x, y, z); };
const aim = (rd, rp, d, p) => Q().setFromRotationMatrix(basis(M1, d, p).multiply(basis(M2, rd, rp).transpose()));
const euler = (x, y = 0, z = 0) => Q().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));

export class Squirrel {
  constructor(scene, { shells = SHELLS, look = {}, size = 1, marten = false, kit = false } = {}) { // look: tone and hair colour, bib colour
    const form = (this.form = marten ? PINE : SQUIRREL), REST = (this.rest = restOf(form)); this.S = SCALE * size;
    const state = { lag: { value: V() }, breath: { value: 0 }, time: { value: 0 }, sweep: { value: [...Array(TAIL)].map(() => V()) } };
    const src = bodyGeometry(form), g = new THREE.InstancedBufferGeometry();
    for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.index = src.index; g.instanceCount = shells;
    this.state = state; this.root = new THREE.Group(); this.root.scale.setScalar(this.S); scene.add(this.root);
    this.bones = {}; for (const n of NAMES) { const b = (this.bones[n] = new THREE.Bone()), p = PARENT[n]; b.position.copy(REST[n]); if (p) { b.position.sub(REST[p]); this.bones[p].add(b); } }
    const mesh = new THREE.SkinnedMesh(g, furMaterial(state, shells, form, look)), skeleton = new THREE.Skeleton(NAMES.map((n) => this.bones[n]), NAMES.map((n) => new THREE.Matrix4().makeTranslation(REST[n].clone().negate())));
    mesh.add(this.bones.hips); mesh.bind(skeleton, new THREE.Matrix4()); mesh.frustumCulled = false; mesh.receiveShadow = true; this.root.add(mesh); this.mesh = mesh;
    const caster = new THREE.SkinnedMesh(src, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); caster.bind(skeleton, new THREE.Matrix4()); caster.frustumCulled = false; caster.castShadow = true; this.root.add(caster);
    const hm = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }); hm.defines.TRANSLUCENT = form.tail.glow; hm.defines.FEW_TAPS = ""; hm.defines.DRY = ""; if (look.hair) hm.color.set(look.hair).multiplyScalar(1.6);
    patch(hm, "hair " + form.name, { uSweep: state.sweep, uClock: state.time }, {
      "vertex:common": (q) => `${q}\nattribute float aTip; uniform vec3 uSweep[ ${TAIL} ]; uniform float uClock;`,
      "vertex:begin_vertex": (q) => `${q}
        float link = skinIndex.x - ${ID.tail0}.0;
        if ( link > -0.5 ) { vec3 drift = mix( uSweep[ int( link + 0.5 ) ], uSweep[ int( min( link + 1.5, ${TAIL - 1}.0 ) ) ], skinWeight.y ); // hair trails the moving tail
          transformed += aTip * ( drift + ( 0.05 + 0.1 * length( drift ) ) * sin( uClock * vec3( 5.1, 6.3, 4.2 ) + position * vec3( 2.1, 1.7, 0.9 ) ) ); }`,
      "fragment:normal_fragment_begin": (q) => `${q}\nnormal = normalize( vNormal );` });
    if (kit) this.bones.head.scale.setScalar(1.22);
    const hair = new THREE.SkinnedMesh(hairGeometry(form), hm); hair.bind(skeleton, new THREE.Matrix4()); hair.frustumCulled = false; hair.castShadow = hair.receiveShadow = true; this.root.add(hair); this.hair = hair;
    this.face();
    this.W = {}; this.J = {}; for (const n of NAMES) { this.W[n] = Q(); this.J[n] = REST[n].clone(); }
    this.phase = 0; this.gait = 0; this.sit = 0; this.air = 0; this.dig = 0; this.look = V(); this.lookT = V(); this.nextLook = 0; this.hop = 0; this.puff = 0; this.flag = 0; this.breathing = 0; this.time = Math.random() * 9; this.nextBlink = 0;
    this.vel = V(); this.from = null; this.down = true; this.dip = 0; this.dipV = 0; this.climb = 0; this.down_ = 0; this.coil = 0; this.thin = 0; this.glide = 0; this.reach = 0; this.act = null; this.idle = 0; this.pause = 2; this.mix = {}; this.ears = [0, 1].map(() => ({ a: 0, v: 0, next: 0 }));
    this.chain = [...Array(TAIL)].map(() => ({ p: V(), v: V(), q: Q() })); this.anchor = null;
  }
  face() {
    const { form, rest: REST } = this, head = this.bones.head, add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z).sub(REST.head); head.add(m); return m; };
    const eye = new THREE.MeshPhysicalMaterial({ color: 0x0a0503, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2 }), lid = new THREE.MeshStandardMaterial({ color: 0x1a0f0a, roughness: 0.8 }), E = form.eye, N = form.nose;
    this.eyes = [];
    for (const k of [1, -1]) {
      this.eyes.push(add(new THREE.SphereGeometry(E.r, 28, 20), eye, E.at[0] * k, E.at[1], E.at[2]));
      const ring = add(new THREE.TorusGeometry(E.ring, E.r * 0.125, 10, 30), lid, E.lid[0] * k, E.lid[1], E.lid[2]); ring.rotation.y = k * 1.25; ring.scale.y = 0.94;
    }
    const nose = add(new THREE.SphereGeometry(N.r, 18, 14), new THREE.MeshStandardMaterial({ color: N.color, roughness: 0.4 }), ...N.at); nose.scale.set(1.1, 0.8, 0.7); this.nose = nose;
    const r = rng(4), hair = new THREE.MeshStandardMaterial({ color: 0x1e1612, roughness: 0.5 }), W = form.whisker, l = form.reach; this.whiskers = new THREE.Group(); this.whiskers.position.copy(REST.head).negate(); head.add(this.whiskers);
    for (const k of [1, -1]) for (let i = 0; i < form.hairs; i++) { // stiff, swept back in one gentle arc
      const f = i / (form.hairs - 1) - 0.5, a = V(W[0] * k, W[1] + f * 0.28, W[2] + r.range(-0.25, 0.1)), b = V((2.3 + r() * 0.9) * k * l, W[1] + f * 1.9 * l + r.range(-0.1, 0.1), W[2] - r.range(0.5, 1.3) * l), m = a.clone().lerp(b, 0.5).add(V(0.1 * k, 0.16, 0.38)); this.whiskers.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, m, b), 10, 0.0055, 3), hair)); }
    const w = form.paw, n5 = form.toes, claw = new THREE.ConeGeometry(0.05 * w, 0.3 * w, 6).rotateX(1.9), cm = new THREE.MeshStandardMaterial({ color: w > 1 ? 0x8a7a66 : 0x2a201a, roughness: 0.4 });
    for (const [s, k] of [["L", 1], ["R", -1]]) for (const [n, dx, dz, sp] of [["hand", 0, 0.8, 1.8], ["foot", 0.1 * k, 2.27, 1.9]]) for (let i = 0; i < n5; i++) { const m = (n5 - 1) / 2, o = (i - m) * 0.2 * w, c = new THREE.Mesh(claw, cm); c.position.set(dx + o * sp, 0.13 * w - REST[n + s].y, dz + 0.85 - Math.abs(i - m) * 0.14); this.bones[n + s].add(c); }
  }

  detail(n) { this.hair.castShadow = n > 8; this.mesh.geometry.instanceCount = n; this.mesh.material.uShells.value = n; }

  /* Little habits while standing still, so it never freezes. */
  habit(dt, s, still, level) {
    if (!still) { this.act = null; this.idle = 0; return; }
    this.idle += dt; if (this.act) { if ((this.act.t += dt) > this.act.d) { this.act = null; this.idle = 0; this.pause = 1 + Math.random() * 3; } return; }
    if (this.idle < this.pause) return;
    const all = [["sniff", 1.6], ["flick", 0.9], ...(level ? [["alert", 2.6], ...(s.carry ? [] : [["groom", 2.8]])] : [])], [kind, d] = all[Math.floor(Math.random() * all.length)];
    this.act = { kind, d: d * (0.8 + Math.random() * 0.5), t: 0 };
  }

  /* Tail: links with mass that follow the body from behind. Muscles pull each link towards its pose, stiff at the root and loose at the tip;
     air drag, gravity and inertia do the rest, so it streams in a sprint, lifts in a fall and whips over after a landing. */
  swing(dt, curl, sway, level) {
    const { W, J, chain, rest: REST } = this, R = this.root.quaternion, L = this.form.link * this.S, seat = J.hips.clone().add(REST.tail0.clone().sub(REST.hips).applyQuaternion(W.hips)), anchor = (this.seat ??= seat.clone()).lerp(seat, damp(lerp(40, 5, this.gait), dt)).clone().applyMatrix4(this.root.matrixWorld); // the bounce of the hips hardly reaches the tail
    const goal = R.clone().multiply(W.hips).multiply(euler(level)), base = (this.poise ??= goal.clone()), back = V(0, 0, -1), d = V(), want = V(), v = V(), pv = V(), p = V(), Qp = Q(), Qt = Q(), Qs = Q(), turn = Q(), n = V(), bend = curl.map((x, i) => euler(x, sway[i]));
    const fresh = !this.anchor || this.anchor.distanceTo(anchor) > 0.4; if (fresh) { this.anchor = anchor.clone(); base.copy(goal); this.flow = null; } base.slerp(goal, damp(lerp(16, 6, this.gait), dt)); // the root of the tail evens out the single bounds
    const N = clamp(Math.ceil(dt * 120), 1, 10), h = Math.max(dt / N, 1e-4), av = anchor.clone().sub(this.anchor).divideScalar(h * N), flow = (this.flow ??= av.clone()).lerp(av, damp(7, dt)), gust = 0.25 * Math.sin(this.time * 0.9) + 0.2 * Math.sin(this.time * 2.3);
    for (let step = 1; step <= N; step++) {
      p.copy(this.anchor).lerp(anchor, step / N); pv.copy(av); Qp.copy(base); Qs.copy(base); // Qs: the pose itself, Qp: where the link before really points
      for (let i = 0; i < TAIL; i++) {
        const c = chain[i], f = i / (TAIL - 1), k = lerp(900, 130, Math.sqrt(f)), c2 = 1.5 * Math.sqrt(k);
        Qs.multiply(bend[i]); Qt.copy(Qp).multiply(bend[i]).slerp(Qs, 0.55); want.copy(back).applyQuaternion(Qt);
        if (fresh) { c.p.copy(p).addScaledVector(want, L); c.v.copy(av); }
        v.copy(p).addScaledVector(want, L).sub(c.p).multiplyScalar(k).addScaledVector(c.v, -lerp(1, 2.2, f)).addScaledVector(n.copy(pv).lerp(flow, lerp(0.35, 0.8, this.gait)).sub(c.v), c2); v.y -= 1.2; v.x += gust; v.z += gust * 0.6;
        c.v.addScaledVector(v, h); n.copy(c.p); c.p.addScaledVector(c.v, h);
        d.copy(c.p).sub(p).normalize(); const a = d.angleTo(want), max = lerp(0.3, 0.6, f); if (a > max) d.lerp(want, 1 - max / a).normalize();
        c.p.copy(p).addScaledVector(d, L);
        if (step === N) { const gap = lerp(1, 2.1, f) * this.S, e = dist(c.p.x, c.p.y, c.p.z); if (e < gap) { normal(c.p.x, c.p.y, c.p.z, v); c.p.addScaledVector(v, (gap - e) * 0.6); d.copy(c.p).sub(p).normalize(); c.p.copy(p).addScaledVector(d, L); } }
        c.v.copy(c.p).sub(n).divideScalar(h); if (fresh) c.v.copy(av); c.v.clampLength(0, 12);
        Qp.copy(turn.setFromUnitVectors(want, d)).multiply(Qt); c.q.copy(Qp); p.copy(c.p); pv.copy(c.v);
      }
    }
    this.anchor.copy(anchor);
    const Ri = R.clone().invert();
    for (let i = 0; i < TAIL; i++) { // hand over to the bones; the hair lags behind each link
      const n = `tail${i}`, par = PARENT[n], c = chain[i]; W[n].copy(Ri).multiply(c.q); J[n].copy(REST[n]).sub(REST[par]).applyQuaternion(W[par]).add(J[par]);
      this.state.sweep.value[i].lerp(d.copy(c.v).applyQuaternion(turn.copy(c.q).invert()).multiplyScalar(-0.42).clampLength(0, 1.5), damp(18, dt));
    }
  }

  /* s: { pos, quat, speed, turn, grounded, sit, dig, chirp, eat, carry } */
  update(dt, s) {
    this.time += dt; const T = this.time, { W, J, rest: REST, form } = this, M = form.move, gnaw = (this.gnaw = (this.gnaw ?? 0) + ((s.eat && !M.upright ? 1 : 0) - (this.gnaw ?? 0)) * damp(8, dt)); if (gnaw && s.eat && !M.upright) s = { ...s, sit: false }; const k = (v, r) => damp(r, dt) * v;
    this.root.position.copy(s.pos); this.root.quaternion.copy(s.quat); this.root.updateMatrixWorld(true);
    const up = V(0, 1, 0).applyQuaternion(s.quat), was = this.vel.dot(up);
    if (dt > 0) { const v = s.pos.clone().sub(this.from ?? s.pos).divideScalar(dt); if (v.length() > 15) v.set(0, 0, 0); this.vel.lerp(v, damp(45, dt)); this.from = s.pos.clone(); }
    // landing: legs give way and spring back
    if (s.grounded && !this.down) this.dipV -= Math.min(4, Math.max(0, -was)) * 21; this.down = s.grounded;
    for (let i = 0, h = Math.min(dt, 0.05) / 4; i < 4; i++) { this.dipV += (-480 * this.dip - 21 * this.dipV) * h; this.dip = clamp(this.dip + this.dipV * h, -1.7, 0.6); }

    const nose = V(0, 0, 1).applyQuaternion(s.quat).y, climbing = s.grounded ? smooth(0.72, 0.3, up.y) : 0; this.climb += k(climbing - this.climb, 9); this.down_ += k(climbing * smooth(0.25, 0.75, -nose) - this.down_, 7);
    for (const [n, r] of [["coil", 34], ["thin", 7], ["glide", 7], ["reach", 22]]) this[n] += k((s[n] || 0) - this[n], r); const { climb, down_: down, coil, thin, glide, reach } = this;
    const run = clamp(s.speed / 1.4), moving = clamp(s.speed / 0.25), level = up.y > 0.75;
    this.habit(dt, s, s.grounded && moving < 0.2 && !s.sit && !s.dig && !s.eat && !s.chirp, level);
    const act = this.act?.kind, ease = (n, r) => { this.mix[n] = (this.mix[n] ?? 0) + k((act === n ? 1 : 0) - (this.mix[n] ?? 0), r); return this.mix[n]; }, groom = ease("groom", 7), sniffing = ease("sniff", 8), alert = ease("alert", 10);
    this.gait += k(run - this.gait, 10); this.sit += k((s.sit || act === "groom" || act === "alert" ? 1 : 0) - this.sit, 9); this.air += k((s.grounded ? 0 : 1) - this.air, 16); this.dig += k((s.dig ? 1 : 0) - this.dig, 10); this.hop += k((this.gait > 0.5 ? 1 : 0) - this.hop, 9); this.puff += k((s.speed > 2.6 ? 1 : 0) - this.puff, s.speed > 2.6 ? 0.4 : 0.15);
    const freq = s.speed < 0.02 ? 0 : clamp(2.2 + s.speed * 1.25, 0, 7.4), before = this.phase; this.phase += freq * dt; this.stepped = Math.floor(before * 2) !== Math.floor(this.phase * 2) && s.grounded && s.speed > 0.05;
    const { gait, sit, air, dig } = this, on = moving * (1 - air) * (1 - sit), p1 = this.phase % 1, cyc = (at) => Math.cos((p1 - at) * 6.2832);
    if (T > this.nextLook) { this.nextLook = T + 0.4 + Math.random() * (alert > 0.5 ? 0.7 : 2.2); this.lookT.set((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 1.6 * (1 - moving) * (1 - groom), (Math.random() - 0.5) * 0.36); }
    this.look.lerp(this.lookT, damp(17, dt)); this.breathing += dt * lerp(11, 27, this.puff);
    const breath = Math.sin(this.breathing), bound = gait * this.hop * on, walk = (1 - this.hop) * on;

    // a bound: hind legs push off (0.66), stretched flight, front feet land (0), back arches, hind feet swing past them (0.42)
    const lobe = (c, w) => { const x = Math.abs(((p1 - c + 1.5) % 1) - 0.5) / w; return x < 1 ? 0.5 + 0.5 * Math.cos(x * Math.PI) : 0; }, hop = bound * (1 - 0.72 * climb) * (1.75 * lobe(0.84, 0.27) + 0.5 * lobe(0.33, 0.15));
    const rise = clamp(this.vel.dot(up) / 3, -1, 1) * air, dip = this.dip * (1 - air), bark = s.chirp ? Math.pow(Math.max(0, Math.sin(T * 24)), 3) : 0;
    const hipsPos = REST.hips.clone(); hipsPos.y += hop + dip + walk * 0.12 * Math.cos(this.phase * 12.566) + breath * 0.03 * (1 - moving) - sit * M.drop - dig * 0.2 - gnaw * 1.3 + air * 0.2 - (1 - moving) * M.low * (1 - sit) - bark * 0.12 - climb * 0.75 - thin * 0.35 - coil * 1.25; hipsPos.z -= sit * 0.7 + dip * 0.15; hipsPos.x += walk * 0.14 * Math.sin(this.phase * 6.2832);
    const surge = bound * 0.2 * cyc(0.12), calm = (1 - sit) * (1 - air) * (1 - dig) * (1 - gait) * (1 - climb), pitch = surge - sit * M.sit - calm * M.arch * 0.35 + dig * 0.32 + gnaw * 0.12 - coil * 0.16 - rise * 0.5 * (1 - glide) - dip * 0.06, flex = bound * 0.4 * M.flex * cyc(0.36) + calm * M.arch - air * 0.16 - rise * 0.08 + sit * (0.32 + groom * 0.16) - dip * 0.12, turn = clamp(s.turn * 0.07, -0.45, 0.45), lean = turn * clamp(s.speed / 2.5) * 0.5;
    const snake = climb * on * 0.17 * Math.sin(this.phase * 6.2832), tip = (s.wobble || 0) * Math.sin(T * 10.5) * 0.42 + thin * (1 - moving) * 0.05 * Math.sin(T * 2.3); // climbing bends the spine from side to side; a thin branch makes it sway
    W.hips.copy(euler(pitch - flex * 0.6, -turn * 0.4 + walk * 0.07 * Math.sin(this.phase * 6.2832) + snake, -lean + tip)); J.hips.copy(hipsPos);
    const child = (n, q) => { const p = PARENT[n]; W[n].copy(W[p]).multiply(q); J[n].copy(REST[n]).sub(REST[p]).applyQuaternion(W[p]).add(J[p]); };
    child("spine", euler(flex * 0.55, turn * 0.7 - walk * 0.1 * Math.sin(this.phase * 6.2832) - snake * 1.1, -turn * 0.2 - tip * 0.5)); child("chest", euler(flex * 0.6 + sit * 0.06 + sniffing * 0.12, turn * 0.8 - snake * 0.9, lean * 0.4 - tip * 0.5));
    // the head stays level while the body works; it nibbles in bursts, washes, sniffs and calls
    const chew = s.eat ? clamp(Math.sin(T * 2.1) * 3 + 1.6) : 0, nib = chew * Math.sin(T * 42) * 0.05, wash = Math.sin(T * 17), spot = Math.sin(T * 9) * 0.08 * sniffing;
    child("neck", euler(-(pitch + sit * M.sit) * 0.45 + gnaw * 0.5 + sit * M.sit * 0.47 - flex * 0.2 * (1 - sit) + dig * 0.4 + sniffing * 0.42 - alert * 0.12 - climb * (1 - moving) * 0.3 - reach * 0.12 + groom * 0.2 + this.look.x * 0.4 * (1 - sniffing), turn * 0.5 + this.look.y * 0.4 + spot, lean * 0.3));
    child("head", euler(-(pitch + sit * M.sit) * 0.5 + gnaw * 0.45 + sit * M.sit * 0.5 - flex * 0.35 + (s.eat ? 0.16 : 0) + nib + spot + bark * -0.24 + sniffing * 0.25 + groom * (0.28 + wash * 0.12) + this.look.x * 0.6 * (1 - sniffing), turn * 0.5 + this.look.y * 0.6 + groom * 0.22 * Math.sin(T * 2.6), this.look.z + turn * 0.2 + lean * 0.3 + groom * 0.2 * Math.sin(T * 2.6)));

    // ears: perked when alert, laid back in a sprint, with a twitch now and then
    for (const [i, side, sg] of [[0, "L", 1], [1, "R", -1]]) {
      const e = this.ears[i]; if (T > e.next) { e.next = T + 0.8 + Math.random() * 4; if (moving < 0.5) e.v += (Math.random() < 0.5 ? -1 : 1) * 9; }
      const tgt = -0.42 * gait * on * clamp(s.speed / 3) - air * 0.35 + alert * 0.1 - groom * 0.25 * (0.5 + 0.5 * wash) - dip * 0.12, h = Math.min(dt, 0.033);
      e.v += (tgt - e.a) * 420 * h; e.v *= Math.exp(-17 * h); e.a += e.v * h; child(`ear${side}`, euler(e.a, -e.a * 0.5 * sg, -e.a * 0.25 * sg));
    }

    // tail pose: S-curve at rest, up along the back when sitting, trailing on the move, flagging when it calls
    const REST_CURL = [0.32, 0.3, 0.2, 0.08, -0.12, -0.24, -0.28, -0.2], SIT_CURL = [0.75, 0.62, 0.42, 0.16, -0.12, -0.4, -0.5, -0.42], RUN_CURL = [0.2, 0.08, 0, -0.05, -0.07, -0.06, -0.04, 0];
    const rest = (1 - moving) * (1 - sit) * (1 - air), go = (1 - rest) * (1 - sit), beat = act === "flick" ? Math.sin(clamp(this.act.t / this.act.d) * Math.PI) : 0, flag = this.flag += k((s.chirp ? 0.6 : beat * 0.7) - this.flag, 12), curl = [], sway = [];
    for (let i = 0; i < TAIL; i++) {
      const f = i / (TAIL - 1), wave = Math.sin(T * 19 - i * 0.6);
      curl[i] = (1 - 0.6 * climb - 0.75 * glide) * rest * REST_CURL[i] + sit * SIT_CURL[i] + go * RUN_CURL[i] + (1 - moving) * 0.05 * Math.sin(T * 1.5 - i * 0.55) + flag * (wave * 0.3 + (i < 3 ? 0.16 : 0)) - rise * 0.06;
      sway[i] = -turn * 0.16 - tip * (i < 4 ? 1.1 : 0.4) + thin * moving * 0.1 * Math.sin(this.phase * 6.2832 - i * 0.7) + (1 - moving * 0.7) * (0.075 * Math.sin(T * 0.83 - i * 0.5) + 0.05 * Math.sin(T * 1.9 - i * 0.8) * f) + flag * 0.1 * Math.cos(T * 19 - i * 0.6);
    }
    if (!M.upright) for (let i = 0; i < TAIL; i++) curl[i] = curl[i] * 0.2 + (i ? 0.035 : -0.3); // carried low and straight
    this.swing(dt, curl, sway, -(pitch - flex * 0.6) * (1 - 0.25 * bound));

    // legs: gait target -> snap to surface -> two-bone IK
    const inv = this.root.matrixWorld.clone().invert(), duty = lerp(0.62, 0.3, bound), stride = clamp((s.speed / Math.max(freq, 0.1)) / this.S * duty, 0, lerp(5, 7.5, bound)) * on;
    for (const [side, sg] of [["L", 1], ["R", -1]]) for (const front of [true, false]) {
      const n = front ? ["arm", "fore", "hand"] : ["thigh", "shin", "foot"], [a, b, c] = n.map((x) => x + side);
      const slow = (front ? 0 : 0.5) + (sg > 0 ? 0 : 0.5), fast = (front ? 0 : 0.58) + (sg > 0 ? 0 : 0.07 + climb * 0.13); // phase offsets: walk, bound
      let u = (this.phase + lerp(slow, fast, this.hop)) % 1, z, y = 0, heel = 0;
      if (u < duty) { z = 0.5 - u / duty; heel = smooth(0.5, 1, u / duty); }
      else { const w = (u - duty) / (1 - duty); z = -0.5 + w * w * (3 - 2 * w); y = Math.sin(w * Math.PI) * lerp(0.7, front ? 1.2 : 1.6, gait) * on + hop * Math.sin(w * Math.PI); heel = 1 - smooth(0, 0.55, w); }
      heel *= front ? 0 : on; y += heel * 0.55;
      const t = REST[c].clone(); t.z += z * stride + (front ? 0.3 : 1.2) * bound; t.y += y; if (!front) { t.z += sit * 2.3; t.x *= 1 + sit * 0.12 + bound * 0.18; } // haunches fold forward when sitting
      t.x *= (1 + climb * (front ? 0.75 : 0.6)) * (1 - 0.5 * thin); if (front) t.z += climb * 0.6 + gnaw * 1.1; else t.z += coil * 1.2 - down * 2.4; // arms wide around the trunk, feet close together on a twig, hind feet turned back when it runs down
      if (dig > 0.01 && front) { const w = Math.sin(T * 34 + sg * 1.57); t.z += dig * (0.6 + w * 1.3); t.y += dig * (0.2 + 0.7 * Math.cos(T * 34 + sg * 1.57)); t.x *= 1 - dig * 0.35; }
      if (front && !M.upright) { t.x *= 1 - 0.25 * sit - 0.3 * gnaw; if (sg > 0) t.y += groom * (1.6 + 0.5 * wash); }
      if (air < 0.6 && !(front && sit > 0.3 && M.upright)) { // rest on whatever is really below
        const w = t.clone(); w.y -= REST[c].y + y; w.applyMatrix4(this.root.matrixWorld);
        const d = clamp(dist(w.x, w.y, w.z) / this.S, -1.6, 1.8); t.y -= d * (1 - air);
      }
      if (air > 0.01) { const fall = Math.max(0, -rise); t.lerp(V((front ? 1.4 : 2) * sg, (front ? 2.9 : 2.2) - fall * (front ? 1.5 : 1.1) + Math.max(0, rise) * (front ? 0.9 : -0.5), front ? 5.9 + M.fore : lerp(-7.2, -2.6, fall) + M.hind).lerp(V((front ? 3.7 : 4.2) * sg, 3.4, front ? 4.9 + M.fore : -5 + M.hind), glide).lerp(V((front ? 0.9 : 1.4) * sg, front ? 3.3 : 1.5, front ? 7.2 + M.fore : -0.6 + M.hind), reach), air); } // stretched on the way up, feet forward to land
      if (front && sit > 0.01 && M.upright) {
        const q = V(0.75 * sg, 3.1, 5.1).sub(REST.chest).applyQuaternion(W.chest).add(J.chest);
        if (s.eat) q.set(0.45 * sg, -1.3 + nib, 2.35).applyQuaternion(W.head).add(J.head);
        else if (groom > 0.01) { const w = 0.5 + 0.5 * Math.sin(T * 17 + sg * 0.35); q.lerp(V((0.5 + 0.75 * w) * sg, -0.95 + 1.35 * w, 2.75 - 1.2 * w).applyQuaternion(W.head).add(J.head), groom); }
        t.lerp(q, sit);
      }
      const par = PARENT[a], base = J[a].copy(REST[a]).sub(REST[par]).applyQuaternion(W[par]).add(J[par]);
      const u1 = REST[b].clone().sub(REST[a]), u2 = REST[c].clone().sub(REST[b]), l1 = u1.length(), l2 = u2.length(), D = t.clone().sub(base), L = clamp(D.length(), Math.abs(l1 - l2) + 0.05, (l1 + l2) * 0.985);
      D.normalize(); t.copy(base).addScaledVector(D, L);
      const line = REST[c].clone().sub(REST[a]).normalize(), rp = u1.clone().addScaledVector(line, -u1.dot(line)).normalize(), pole = rp.clone().applyQuaternion(W[par]); pole.addScaledVector(D, -pole.dot(D)).normalize();
      const cs = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), knee = base.clone().addScaledVector(D, l1 * cs).addScaledVector(pole, l1 * Math.sqrt(1 - cs * cs));
      J[b].copy(knee); J[c].copy(t);
      W[a].copy(aim(u1, rp, knee.clone().sub(base), pole)); W[b].copy(aim(u2, rp, t.clone().sub(knee), pole));
      const tilt = heel * 0.65 + (front ? y * 0.35 : 0) + air * (front ? 0.5 - 0.4 * Math.max(0, -rise) : lerp(1.5, 0.1, Math.max(0, -rise))); W[c].copy(euler(tilt * (1 - down * 0.7), front ? -0.3 * climb * sg : 0.1 * sg + down * 2.6 * sg)); if (front && sit > 0.01 && M.upright) W[c].slerp(W.chest.clone().multiply(euler(0.5 - groom * 0.9, -0.9 * sg, 0)), sit);
    }
    for (const n of NAMES) { const p = PARENT[n], b = this.bones[n]; if (p) b.quaternion.copy(W[p]).invert().multiply(W[n]); else { b.quaternion.copy(W[n]); b.position.copy(J[n]); } }
    const sniff = Math.sin(T * 34) * lerp(Math.sin(T * 1.3) > 0 ? 1 : 0.2, 1.8, sniffing); this.nose.position.y = form.nose.at[1] - REST.head.y + sniff * 0.025; this.whiskers.position.y = -REST.head.y + sniff * 0.03;
    if (T > this.nextBlink) this.nextBlink = T + 1.5 + Math.random() * 5; const blink = this.nextBlink - T < 0.1 || groom > 0.6 ? 0.1 : 1; for (const e of this.eyes) e.scale.y = blink;
    this.state.lag.value.lerp(V(0, -0.12, -clamp(s.speed * 0.14, 0, 0.6)), damp(6, dt)); this.state.breath.value = breath * lerp(0.07, 0.15, this.puff); this.state.time.value = T;
    this.inv = inv;
  }
  /* world position in front of the mouth, where the paws hold an acorn */
  mouth(out, held) { return out.set(0, held ? -1.05 : -0.85, held ? 3.0 : 2.75).applyQuaternion(this.W.head).add(this.J.head).applyMatrix4(this.root.matrixWorld); }
}
