// What a nose sees: coloured wisps that rise near buried food and drift with the wind. Drawn after everything else, on top of the grey picture.
import * as THREE from "three";
import { clamp, smooth } from "./util.js";
import { height } from "./world.js";
import { shared } from "./materials.js";
import { FOOD } from "./food.js";

const RISE = 1.5, MAX = 3200, OTHER = { family: { smell: "Family", color: 0xffe9c9 }, danger: { smell: "Danger", color: 0xff2a1a }, mate: { smell: "Mate", color: 0xff7fae }, nut: { smell: "Hazelnuts", color: 0xc8e04a }, cone: { smell: "Pine cones", color: 0x35c9a0 }, mouse: { smell: "Mice", color: 0xf2c14e }, squirrel: { smell: "Squirrels", color: 0xff7a3a } };
export const SMELLS = { ...FOOD, ...OTHER };

const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Smell {
  /* scale: size of the clouds, strength: how dense they are, linger: seconds until a scent has faded */
  constructor({ scale = 1, strength = 1, linger = 25 } = {}) {
    Object.assign(this, { scale, strength, linger }); this.on = false; this.show = 0; this.age = 9; this.scene = new THREE.Scene(); const g = new THREE.InstancedBufferGeometry(), attr = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("aAt", (this.at = attr())); g.setAttribute("aCol", (this.col = attr())); g.setAttribute("aRnd", (this.rnd = attr())); g.instanceCount = 0; for (let i = 0; i < MAX * 4; i++) this.rnd.array[i] = Math.random();
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: shared.uTime, uWind: shared.uWind, uShow: { value: 0 }, uScale: { value: scale }, tDepth: { value: null }, uInvP: { value: null }, uRes: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */`attribute vec4 aAt, aCol, aRnd; uniform float uTime, uWind, uScale; varying vec2 vQ; varying vec4 vC; varying float vZ, vS;
        void main() {
          float t = fract( uTime * mix( 0.07, 0.13, aRnd.x ) + aRnd.y ), a = aRnd.z * 6.283, r = sqrt( aRnd.w ) * aAt.w * ( 1.0 - 0.6 * t ), tall = 1.15 * uScale; vec3 p = aAt.xyz + vec3( cos( a ) * r, 0.03 + t * tall * mix( 0.6, 1.3, aRnd.x ), sin( a ) * r );
          p.xz += uScale * uWind * t * t * vec2( 0.55, 0.22 ) + uScale * 0.12 * t * vec2( sin( uTime * 0.7 + aRnd.x * 40.0 + t * 5.0 ), cos( uTime * 0.6 + aRnd.w * 40.0 + t * 4.0 ) );
          float size = uScale * mix( 0.2, 0.34, t ) * mix( 0.8, 1.25, aRnd.w ) * ( 0.6 + 0.4 * aAt.w ); vec4 v = viewMatrix * vec4( p, 1.0 ); float spin = ( aRnd.x - 0.5 ) * 1.5 + 0.3 * sin( uTime * 0.4 + aRnd.y * 20.0 ); vQ = position.xy; vS = aRnd.x * 50.0 + t * 1.4;
          v.xy += mat2( cos( spin ), sin( spin ), - sin( spin ), cos( spin ) ) * ( position.xy * vec2( 0.62, 1.15 ) ) * size; vZ = - v.z; vC = vec4( aCol.rgb, min( aCol.w, 1.0 ) * sin( 3.1416 * pow( t, 0.7 ) ) * smoothstep( 0.25 * uScale, 0.8 * uScale, vZ ) ); gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */`varying vec2 vQ; varying vec4 vC; varying float vZ, vS; uniform float uShow; uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uRes;
        float h( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main() { float d = 1.0 - dot( vQ, vQ ); if ( d <= 0.0 ) discard; vec2 q = vQ * 1.6 + vS; q += 0.9 * vec2( n( q * 1.3 + 3.0 ), n( q * 1.3 + 19.0 ) ); float w = n( q * 1.4 ) * 0.65 + n( q * 3.1 ) * 0.35, a = d * d * smoothstep( 0.3, 0.72, w );
          float z = 1.0 / ( uInvP[ 2 ][ 3 ] * ( texture2D( tDepth, gl_FragCoord.xy / uRes ).x * 2.0 - 1.0 ) + uInvP[ 3 ][ 3 ] ); a *= mix( 0.3, 1.0, smoothstep( -0.12, 0.12, z - vZ ) ); // fainter behind things
          a *= vC.a * uShow * 0.36 * ( 1.0 + 0.9 * smoothstep( 3.0, 11.0, vZ ) ); gl_FragColor = vec4( vC.rgb * a * 0.9, a * 0.7 ); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  /* A scent rises once the animal comes within reach of its nose, lingers where it has been and fades after it has left.
     nose: that reach in m, extra: moving sources { kind, pos, r } */
  update(dt, food, p, nose, extra) {
    this.show += ((this.on ? 1 : 0) - this.show) * (1 - Math.exp(-(this.on ? 3.5 : 6) * dt)); this.mat.uniforms.uShow.value = this.show; this.mesh.visible = this.show > 0.01; if ((this.age += dt) < 0.1) return;
    const past = Math.min(this.age, 1); this.age = 0; for (const s of food.spots) s.scent = clamp((s.scent || 0) + (Math.hypot(s.sx - p.x, s.sz - p.z) < nose ? past / RISE : -past / this.linger), 0, 1); if (!this.mesh.visible) return;
    const list = extra.map((e) => ({ ...e, d: e.pos.distanceTo(p), x: e.pos.x, y: e.pos.y + 0.1, z: e.pos.z, far: { danger: 60, mate: 26 }[e.kind] ?? nose * 1.3, n: 22 })); for (const s of food.spots) if (s.on && s.items.length && s.scent > 0) { const d = Math.hypot(s.sx - p.x, s.sz - p.z); list.push({ kind: s.kind, d, x: s.sx, y: null, z: s.sz, r: (0.42 - 0.28 * s.warm) * this.scale, n: Math.round(14 + s.items.length * 3 + 14 * s.warm), spot: s }); }
    list.sort((a, b) => a.d - b.d); const c = new THREE.Color(); let i = 0; this.kinds = new Set(); this.near = null;
    for (const s of list) { if (i + s.n > MAX) break; const k = (s.spot ? smooth(0, 1, s.spot.scent) : (0.6 + 0.4 * smooth(s.far, s.far * 0.3, s.d)) * smooth(s.far, s.far * 0.8, s.d)) * (s.kind === "truffle" ? 1 : 0.85) * this.strength; if (k <= 0.01) continue; this.kinds.add(s.kind); if (s.spot && !this.near) this.near = s; c.set(SMELLS[s.kind].color).convertLinearToSRGB(); const y = s.y ?? height(s.x, s.z), seed = s.spot ? s.spot.seed : 0.5; for (let j = 0; j < s.n; j++, i++) { this.at.setXYZW(i, s.x, y, s.z, s.r); this.col.setXYZW(i, c.r, c.g, c.b, k); const u = seed * 97 + j; this.rnd.setXYZW(i, hash(u, 1), hash(u, 2), hash(u, 3), hash(u, 4)); } }
    this.mesh.geometry.instanceCount = i; this.at.needsUpdate = this.col.needsUpdate = this.rnd.needsUpdate = true;
  }
  render(renderer, camera, depth, w, h) { if (!this.mesh.visible) return; const u = this.mat.uniforms; u.tDepth.value = depth; u.uInvP.value = camera.projectionMatrixInverse; u.uRes.value.set(w, h); renderer.setRenderTarget(null); const auto = renderer.autoClear; renderer.autoClear = false; renderer.render(this.scene, camera); renderer.autoClear = auto; }
}
