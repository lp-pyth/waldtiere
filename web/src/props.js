// Small modelled things: acorns, mushrooms, hawk, drifting leaves and dust.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng, noise } from "./util.js";
import { height } from "./world.js";
import { shared } from "./materials.js";

const tint = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) f(p.getX(i), p.getY(i), p.getZ(i)).toArray(c, i * 3); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g; };
const lathe = (pts, n = 28) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const vertexColors = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });

export const ACORN_SCALE = 0.01;
export function acornGeometry() { // cm, lying origin at centre
  const nut = tint(lathe([[0, -1.35], [0.07, -1.28], [0.16, -1.2], [0.42, -1.02], [0.64, -0.65], [0.74, -0.2], [0.74, 0.25], [0.66, 0.5]]), (x, y, z) => new THREE.Color(0.33, 0.17, 0.05).lerp(new THREE.Color(0.2, 0.09, 0.025), 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 14)).lerp(new THREE.Color(0.5, 0.36, 0.17), Math.max(0, y * 0.9)));
  const capG = lathe([[0.7, 0.18], [0.84, 0.24], [0.86, 0.45], [0.72, 0.72], [0.4, 0.92], [0.12, 0.98], [0.09, 1.3], [0, 1.32]], 40), p = capG.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.045 * Math.sin(a * 20 + p.getY(i) * 9) * (p.getY(i) < 0.95 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  capG.computeVertexNormals();
  return mergeGeometries([nut, tint(capG, (x, y, z) => new THREE.Color(0.2, 0.135, 0.075).multiplyScalar(0.75 + 0.5 * noise(x * 12 + 50, z * 12 + y * 9 + 50)))]);
}
export const acornMaterial = () => vertexColors({ roughness: 0.42 });

export function mushroomMesh(spots) {
  const cap = tint(lathe([[0, 2.6], [0.6, 2.55], [1.2, 2.3], [1.65, 1.85], [1.78, 1.45], [1.66, 1.38], [1, 1.5], [0.3, 1.55]], 32), (x, y) => (y < 1.52 ? new THREE.Color(0.55, 0.42, 0.28) : new THREE.Color(0.32, 0.13, 0.045).lerp(new THREE.Color(0.5, 0.27, 0.11), Math.max(0, 2.1 - y))));
  const stem = tint(lathe([[0.42, -0.4], [0.36, 0.3], [0.27, 1], [0.3, 1.6]], 16), () => new THREE.Color(0.62, 0.52, 0.38));
  const m = new THREE.InstancedMesh(mergeGeometries([cap, stem]), vertexColors({ roughness: 0.5, side: THREE.DoubleSide }), spots.length), r = rng(2), q = new THREE.Quaternion();
  spots.forEach((s, i) => m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), q.setFromEuler(new THREE.Euler(r.range(-0.25, 0.25), r() * 6, r.range(-0.25, 0.25))), new THREE.Vector3().setScalar(0.013 * s.w))));
  m.castShadow = m.receiveShadow = true; return m;
}

/* Splits triangles, so that small colour bands on feathers come out. */
const dense = (g) => { let t = g.toNonIndexed(), p = [...t.attributes.position.array]; for (let n = 0; n < 3; n++) { const o = []; for (let i = 0; i < p.length; i += 9) { const [a, b, c] = [0, 3, 6].map((k) => p.slice(i + k, i + k + 3)), m = (u, v) => u.map((x, j) => (x + v[j]) / 2), ab = m(a, b), bc = m(b, c), ca = m(c, a); o.push(...a, ...ab, ...ca, ...ab, ...b, ...bc, ...ca, ...bc, ...c, ...ab, ...bc, ...ca); } p = o; } const q = new THREE.BufferGeometry(); q.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); q.computeVertexNormals(); return q; };

export class Hawk {
  constructor(scene, kind = "hawk") {
    const jay = kind === "jay", C = (...c) => new THREE.Color(...c), g = (this.root = new THREE.Group()), col = jay ? (x, y, z) => (z < -0.13 ? C(0.85, 0.83, 0.8) : z > 0.24 && y > 0.02 ? C(0.62, 0.52, 0.46).multiplyScalar(0.6 + 0.6 * noise(x * 90 + 9, z * 90)) : C(0.47, 0.27, 0.2).lerp(C(0.62, 0.42, 0.34), y < -0.02 ? 0.7 : 0)) : (x, y, z) => new THREE.Color(0.13, 0.075, 0.04).lerp(new THREE.Color(0.6, 0.5, 0.38), y < -0.02 ? 0.8 : 0).multiplyScalar(0.6 + 0.8 * noise(x * 40 + 60, z * 40 + 60));
    const mat = vertexColors({ roughness: 0.8, side: THREE.DoubleSide });
    const body = lathe([[0, -0.27], [0.05, -0.2], [0.085, -0.05], [0.095, 0.06], [0.07, 0.16], [0.052, 0.2], [0.05, 0.25], [0.02, 0.29], [0, 0.32]], 20).rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(tint(body, col), mat));
    const fan = new THREE.Shape(); fan.moveTo(-0.03, 0); fan.lineTo(-0.13, -0.24); for (let i = 0; i < 6; i++) fan.lineTo(-0.13 + (i + 0.5) * 0.043, -0.26 - (i % 2) * 0.012); fan.lineTo(0.13, -0.24); fan.lineTo(0.03, 0);
    const tail = new THREE.Mesh(tint(new THREE.ShapeGeometry(fan).rotateX(Math.PI / 2), (x, y, z) => (jay ? C(0.015, 0.015, 0.02) : C(0.34, 0.12, 0.05).multiplyScalar(z < -0.22 ? 0.3 : 1))), mat); tail.position.z = -0.2; g.add(tail);
    this.wings = [1, -1].map((s) => {
      const inner = new THREE.Group(), outer = new THREE.Group(), a = new THREE.Shape(), b = new THREE.Shape();
      a.moveTo(0, 0.1); a.lineTo(0.3, 0.14); a.lineTo(0.3, -0.12); for (let i = 5; i >= 0; i--) a.lineTo(i * 0.055, -0.13 - (i % 2) * 0.015);
      b.moveTo(0, 0.14); b.lineTo(0.16, 0.1); b.lineTo(0.36, -0.03); b.lineTo(0.27, -0.03); b.lineTo(0.36, -0.1); b.lineTo(0.25, -0.08); b.lineTo(0.31, -0.17); b.lineTo(0.2, -0.12); b.lineTo(0.2, -0.2); b.lineTo(0.12, -0.13); b.lineTo(0, -0.12);
      const mk = (sh, tip) => { let q = new THREE.ShapeGeometry(sh, 4); if (jay) q = dense(q); q.rotateX(Math.PI / 2); q.scale(s, 1, 1); return new THREE.Mesh(tint(q, (x, y, z) => jay && tip ? (z > 0.03 ? C(0.05, 0.05, 0.06) : C(0.02, 0.02, 0.025).lerp(C(0.25, 0.25, 0.27), 0.5 + 0.5 * Math.sin(z * 200) > 0.8 ? 0.6 : 0)) : jay ? (z > 0.06 ? C(0.42, 0.25, 0.19) : z > -0.02 && Math.abs(x) > 0.1 ? C(0.06, 0.3, 0.8).multiplyScalar(0.35 + 0.9 * (Math.sin(Math.abs(x) * 260) > 0 ? 1 : 0)) : z > -0.08 && Math.abs(x) < 0.12 ? C(0.8, 0.8, 0.8) : C(0.02, 0.02, 0.025)) : new THREE.Color(0.16, 0.095, 0.05).lerp(new THREE.Color(0.42, 0.33, 0.24), z < 0 ? 0.45 * (0.5 + 0.5 * Math.sin(z * 160)) : 0)), mat); };
      inner.position.x = s * 0.05; outer.position.x = s * 0.3; inner.add(mk(a), outer); outer.add(mk(b, true)); g.add(inner); return { inner, outer, s };
    });
    const part = (geo, color, x, y, z, rough = 0.4) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: rough })); m.position.set(x, y, z); g.add(m); return m; };
    part(new THREE.ConeGeometry(0.018, 0.075, 8).rotateX(Math.PI / 2), 0x16130f, 0, 0.005, 0.335); for (const s of [1, -1]) { part(new THREE.SphereGeometry(0.0085, 12, 8), 0x0a0605, s * 0.036, 0.018, 0.272, 0.05); if (jay) part(new THREE.SphereGeometry(0.011, 10, 8).scale(0.35, 0.6, 1.9), 0x0a0908, s * 0.027, -0.014, 0.266, 0.8).rotation.x = 0.35; }
    this.folded = !jay ? [] : [1, -1].map((s) => { // closed wing: a flat shell along the flank, tips crossing over the tail
      const w = new THREE.SphereGeometry(1, 40, 28).scale(0.022, 0.062, 0.2); const m = new THREE.Mesh(tint(w, (x, y, z) => { const e = y / 0.062, f = z / 0.2; return f > 0.25 && e > -0.55 + f * 0.4 ? C(0.42, 0.25, 0.19) : f > 0.05 && e <= -0.1 ? C(0.06, 0.3, 0.8).multiplyScalar(Math.sin(z * 420) > 0 ? 1.1 : 0.3) : f > -0.4 && e < 0.12 && e > -0.5 && f < 0.05 ? C(0.8, 0.8, 0.8) : C(0.02, 0.02, 0.025); }), mat); m.position.set(s * 0.08, 0.018, -0.035); m.rotation.set(0.1, s * 0.2, s * 0.25); m.visible = false; g.add(m); return m; });
    this.legs = [1, -1].map((s) => { const l = part(new THREE.CylinderGeometry(0.005, 0.004, 0.12, 6), 0x5a4038, s * 0.03, -0.12, -0.03, 0.8); l.visible = false; return l; });
    g.traverse((o) => { o.castShadow = true; }); g.visible = false; g.scale.setScalar(jay ? 0.6 : 1.05); scene.add(g);
  }
  /* Sitting: wings folded along the back. */
  fold() { this.spread(false); }
  spread(on) { for (const { inner } of this.wings) inner.visible = on; for (const m of [...this.folded, ...this.legs]) m.visible = !on; }
  pose(T, flap, tuck) { this.spread(true); const w = Math.sin(T * 9) * flap; for (const { inner, outer, s } of this.wings) { inner.rotation.z = s * (0.14 + w * 0.6 + tuck * 0.5); outer.rotation.z = s * (0.05 + Math.sin(T * 9 - 0.8) * flap * 0.7 - tuck * 0.5); outer.rotation.y = s * tuck * 0.9; } }
}

export class FallingLeaves {
  constructor(scene, tex, count = 90) {
    const g = new THREE.PlaneGeometry(0.075, 0.075, 2, 2).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getX(i) ** 2 * 7);
    g.computeVertexNormals(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.25 + uv.getX(i) * 0.25, (2 + uv.getY(i)) / 6);
    const m = new THREE.MeshStandardMaterial({ map: tex.leafColor, alphaMap: tex.leafAlpha, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6 }); m.defines.TRANSLUCENT = "vec3( 1.2, 0.9, 0.4 )";
    this.mesh = new THREE.InstancedMesh(g, m, count); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; scene.add(this.mesh);
    this.list = [...Array(count)].map(() => ({ p: new THREE.Vector3(0, -99, 0), a: Math.random() * 6, s: 0.6 + Math.random() * 0.8, w: 1 + Math.random() * 1.5 }));
  }
  update(dt, T, c, wind = 1) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), S = new THREE.Vector3();
    this.list.forEach((l, i) => {
      if (l.p.y < height(l.p.x, l.p.z) || Math.hypot(l.p.x - c.x, l.p.z - c.z) > 13) { const first = l.p.y < -50; l.p.set(c.x + (Math.random() - 0.5) * 20, 0, c.z + (Math.random() - 0.5) * 20); l.p.y = height(l.p.x, l.p.z) + (first ? Math.random() * 9 : 7 + Math.random() * 5); }
      const s = Math.sin(T * l.w + l.a); l.p.x += (Math.cos(T * l.w * 0.7 + l.a) * 0.5 + 0.3 * wind * wind) * dt; l.p.z += (s * 0.45 + 0.1 * wind) * dt; l.p.y -= (0.42 + 0.3 * Math.abs(s)) * dt;
      M.compose(l.p, q.setFromEuler(e.set(s * 0.8, l.a + T * 0.6, Math.cos(T * l.w + l.a) * 0.9)), S.setScalar(l.s)); this.mesh.setMatrixAt(i, M);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/* Crumbs of earth and torn leaves thrown up by digging and running. */
export class Dirt {
  constructor(scene, count = 420) {
    const g = new THREE.IcosahedronGeometry(0.006, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.7 + 0.6 * noise(p.getX(i) * 300 + 50, p.getZ(i) * 300 + p.getY(i) * 200 + 50); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), count); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; scene.add(this.mesh); this.p = [...Array(count)].map(() => ({ p: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), life: 0, s: 1, flat: 1 })); this.i = 0;
    const c = new THREE.Color(); for (let i = 0; i < count; i++) this.mesh.setColorAt(i, c.setRGB(0.045, 0.03, 0.02).multiplyScalar(0.7 + Math.random() * 0.8));
  }
  /* leaf: share of brown leaf shreds */
  spray(at, dir, n, power, size = 1, leaf = 0) { const c = new THREE.Color(); for (let k = 0; k < n; k++) { const i = this.i++ % this.p.length, d = this.p[i], l = Math.random() < leaf; d.p.copy(at).add(d.v.set((Math.random() - 0.5) * 0.08, 0.01, (Math.random() - 0.5) * 0.08).multiplyScalar(size)); d.v.set((Math.random() - 0.5) * 1.1, Math.random() * 1.2 + 0.4, (Math.random() - 0.5) * 1.1).addScaledVector(dir, 0.5 + Math.random()).multiplyScalar(power); d.life = 1.6; d.s = (0.3 + Math.random() ** 2 * 1.7) * size * (l ? 2.6 : 1); d.flat = l ? 0.12 : 1; d.a = Math.random() * 6; this.mesh.setColorAt(i, l ? c.setRGB(0.2, 0.1, 0.04).multiplyScalar(0.6 + Math.random()) : c.setRGB(0.05, 0.033, 0.021).multiplyScalar(0.6 + Math.random() * 0.9)); } this.mesh.instanceColor.needsUpdate = true; }
  update(dt) { const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), S = new THREE.Vector3(); this.p.forEach((d, i) => { if (d.life > 0) { d.life -= dt; d.v.y -= 9.8 * dt; if (d.flat < 1) d.v.multiplyScalar(1 - 2.5 * dt); d.p.addScaledVector(d.v, dt); const h = height(d.p.x, d.p.z); if (d.p.y < h) { d.p.y = h; d.v.set(0, 0, 0); } else d.a += dt * 7; } const s = d.life > 0 ? d.s * Math.min(1, d.life * 3) : 0; M.compose(d.p, q.setFromEuler(e.set(d.a * 0.7, d.a, d.a * 1.3)), S.set(s, s * d.flat, s)); this.mesh.setMatrixAt(i, M); }); this.mesh.instanceMatrix.needsUpdate = true; }
}

export function dustMotes(count = 500) { // specks that light up in the sun
  const g = new THREE.BufferGeometry(), a = new Float32Array(count * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 6; g.setAttribute("position", new THREE.BufferAttribute(a, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...shared, uColor: { value: new THREE.Color() } },
    vertexShader: "uniform float uTime; varying float vA; void main() { vec3 p = position + vec3( uTime * 0.05 + sin( uTime * 0.4 + position.y * 5.0 ) * 0.12, sin( uTime * 0.3 + position.x * 4.0 ) * 0.1, cos( uTime * 0.35 + position.x * 3.0 ) * 0.12 ); p = mod( p - cameraPosition + 3.0, 6.0 ) - 3.0; vA = smoothstep( 3.0, 1.5, length( p ) ) * smoothstep( 0.15, 0.5, length( p ) ) * ( 0.4 + 0.6 * sin( uTime * 1.5 + position.z * 20.0 ) ); vec4 v = viewMatrix * vec4( p + cameraPosition, 1.0 ); gl_Position = projectionMatrix * v; gl_PointSize = clamp( 3.2 / - v.z, 1.0, 4.0 ); }",
    fragmentShader: "uniform vec3 uColor; varying float vA; void main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( uColor * max( 0.0, vA ) * smoothstep( 0.5, 0.0, d ), 1.0 ); }" });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
