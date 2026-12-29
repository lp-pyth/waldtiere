// Weather: slow changes between clear, cloudy, misty, rainy and stormy skies, with falling rain, splashes and lightning.
import * as THREE from "three";
import { damp, lerp } from "./util.js";
import { shared, heightUniforms, HEIGHT_GLSL } from "./materials.js";

const KINDS = { // cover: clouds, sun: share of direct light, fog: density factor
  clear: { label: "clear", cover: 0.12, rain: 0, fog: 1, wind: 0.8, sun: 1, wet: 0, storm: 0, next: ["cloudy", "cloudy", "mist"] },
  cloudy: { label: "cloudy", cover: 0.95, rain: 0, fog: 1.5, wind: 1.2, sun: 0.16, wet: 0, storm: 0, next: ["clear", "clear", "rain", "rain", "mist"] },
  mist: { label: "misty", cover: 0.55, rain: 0, fog: 5, wind: 0.35, sun: 0.4, wet: 0.35, storm: 0, next: ["clear", "cloudy"] },
  rain: { label: "rain", cover: 1, rain: 0.55, fog: 2.2, wind: 1.3, sun: 0.09, wet: 1, storm: 0, next: ["cloudy", "clear", "storm", "mist"] },
  storm: { label: "thunderstorm", cover: 1, rain: 1, fog: 2.6, wind: 2.3, sun: 0.04, wet: 1, storm: 1, next: ["rain", "cloudy"] },
};
const ORDER = Object.keys(KINDS), BLEND = ["cover", "rain", "fog", "wind", "sun", "storm"], DROPS = 6000, SPLASHES = 1100, FLAKES = 12000;

export class Weather {
  constructor(scene, dry, thunder) { // dry: a tree, kept free of drops inside
    this.kind = "clear"; this.now = { ...KINDS.clear }; this.t = 110; this.flash = 0; this.strike = 8; this.thunder = thunder; this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const u = (this.u = { uTime: shared.uTime, ...heightUniforms, uRain: { value: 0 }, uWindX: { value: 1 }, uColor: { value: new THREE.Color() }, uDry: { value: new THREE.Vector3(dry.x, dry.z, dry.R * 0.9) } });
    const quad = new THREE.InstancedBufferGeometry(), rnd = (n, k) => new THREE.InstancedBufferAttribute(new Float32Array(n * k).map(() => Math.random()), k);
    quad.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.setAttribute("aRnd", rnd(DROPS, 4));
    const mat = (vertexShader, fragmentShader) => new THREE.ShaderMaterial({ uniforms: u, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.drops = new THREE.Mesh(quad, mat(/* glsl */`
      attribute vec4 aRnd; uniform float uTime, uRain, uWindX; uniform vec3 uDry; varying float vA;
      void main() {
        vec3 box = vec3( 14.0, 9.0, 14.0 ), v = vec3( uWindX * 0.9, -7.5 - aRnd.w * 2.0, uWindX * 0.4 );
        vec3 p = mod( aRnd.xyz * box + v * uTime - cameraPosition + box * 0.5, box ) - box * 0.5 + cameraPosition;
        float d = distance( p, cameraPosition ); vec3 along = normalize( v ), side = normalize( cross( along, p - cameraPosition ) );
        p += - along * position.y * 0.22 + side * position.x * ( 0.0008 + 0.0007 * d );
        vA = smoothstep( 0.25, 0.8, d ) * smoothstep( 7.0, 4.0, d ) * step( uDry.z, distance( p.xz, uDry.xy ) ) * ( 0.5 + 0.5 * aRnd.w );
        gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
      }`, "uniform vec3 uColor; varying float vA; void main() { gl_FragColor = vec4( uColor, vA * 0.6 ); }"));
    const pts = new THREE.BufferGeometry(); pts.setAttribute("position", new THREE.BufferAttribute(new Float32Array(SPLASHES * 3).map(() => Math.random()), 3));
    this.splashes = new THREE.Points(pts, mat(/* glsl */`
      ${HEIGHT_GLSL} uniform float uTime; uniform vec3 uDry; varying float vK, vA;
      void main() {
        float c = uTime * ( 2.2 + position.y ) + position.z * 17.0, n = floor( c ); vK = fract( c );
        vec2 q = ( fract( position.xz + n * vec2( 0.7548, 0.5698 ) ) - 0.5 ) * 9.0 + floor( cameraPosition.xz );
        vec4 v = viewMatrix * vec4( q.x, groundHeight( q ) + 0.008 + 0.02 * vK, q.y, 1.0 ); vA = 1.0 - vK; vA *= step( uDry.z, distance( q, uDry.xy ) );
        gl_Position = projectionMatrix * v; gl_PointSize = clamp( ( 8.0 + 20.0 * vK ) / - v.z, 1.0, 22.0 );
      }`, "uniform vec3 uColor; varying float vK, vA; void main() { vec2 q = ( gl_PointCoord - 0.5 ) * vec2( 1.0, 2.2 ); float d = abs( length( q ) - 0.38 * vK - 0.06 ); gl_FragColor = vec4( uColor, vA * 0.75 * smoothstep( 0.1, 0.0, d ) ); }"));
    const air = new THREE.BufferGeometry(); air.setAttribute("position", new THREE.BufferAttribute(new Float32Array(FLAKES * 3).map(() => Math.random()), 3));
    this.flakes = new THREE.Points(air, mat(/* glsl */`
      uniform float uTime, uWindX; uniform vec3 uDry; varying float vA;
      void main() {
        vec3 box = vec3( 12.0, 8.0, 12.0 ); float w = fract( position.x * 91.7 );
        vec3 p = position * box + vec3( uWindX * 0.55, -0.75 - 0.5 * w, uWindX * 0.25 ) * uTime + 0.22 * vec3( sin( uTime * ( 0.8 + w ) + position.y * 40.0 ), 0.0, cos( uTime * ( 0.7 + w ) + position.z * 40.0 ) );
        p = mod( p - cameraPosition + box * 0.5, box ) - box * 0.5 + cameraPosition; float d = distance( p, cameraPosition );
        vA = smoothstep( 0.2, 0.6, d ) * smoothstep( 6.0, 3.5, d ) * step( uDry.z, distance( p.xz, uDry.xy ) ); vec4 v = viewMatrix * vec4( p, 1.0 );
        gl_Position = projectionMatrix * v; gl_PointSize = clamp( ( 7.0 + 9.0 * w ) / - v.z, 1.5, 26.0 );
      }`, "uniform vec3 uColor; varying float vA; void main() { gl_FragColor = vec4( uColor * 1.5 + 0.1, vA * 0.9 * smoothstep( 0.5, 0.15, length( gl_PointCoord - 0.5 ) ) ); }"));
    for (const m of [this.drops, this.splashes, this.flakes]) { m.frustumCulled = false; m.renderOrder = 20; scene.add(m); }
  }
  set(kind) { this.kind = kind; this.t = kind === "storm" ? 80 + Math.random() * 60 : 110 + Math.random() * 130; }
  skip() { this.set(ORDER[(ORDER.indexOf(this.kind) + 1) % ORDER.length]); this.hurry = 5; } // the R key: change within a few seconds
  get label() { return (this.cold && { rain: "snowfall", storm: "snowstorm", mist: "freezing fog" }[this.kind]) || KINDS[this.kind].label; }
  update(dt, look) {
    if ((this.t -= dt) < 0) { const n = KINDS[this.kind].next; this.set(n[Math.floor(Math.random() * n.length)]); }
    this.hurry = Math.max(0, (this.hurry || 0) - dt); const goal = KINDS[this.kind], w = this.now, k = damp(this.hurry ? 0.9 : 0.11, dt);
    for (const p of BLEND) w[p] += (goal[p] - w[p]) * k;
    w.wet = lerp(w.wet, Math.max(goal.wet * 0.35, Math.min(1, w.rain * 2)) * (this.cold ? 0 : 1), damp(w.rain > 0.1 ? 0.12 : 0.03, dt)); // soaks fast, dries slowly
    this.flash *= Math.exp(-7 * dt);
    if (w.storm > 0.6 && !this.cold && (this.strike -= dt) < 0) { this.strike = 9 + Math.random() * 16; const far = 0.6 + Math.random() * 3.2; if (!this.calm) this.flash = 1.1 - far * 0.2; this.thunder(far); }
    this.drops.geometry.instanceCount = Math.round(DROPS * w.rain); this.splashes.geometry.setDrawRange(0, Math.round(SPLASHES * w.rain));
    this.drops.visible = this.splashes.visible = w.rain > 0.02 && !this.cold; this.flakes.visible = w.rain > 0.02 && !!this.cold; this.flakes.geometry.setDrawRange(0, Math.round(FLAKES * Math.min(1, w.rain * 1.2))); this.u.uWindX.value = w.wind; this.u.uColor.value.copy(look.fogColor).multiplyScalar(1.7).addScalar(0.02 + this.flash * 0.5);
  }
}
