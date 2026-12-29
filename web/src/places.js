// Special places: the stream, the garden with its bird feeder, and the needles of the pines.
import * as THREE from "three";
import { rng } from "./util.js";
import { height, place, GARDEN, streamZ, streamLevel, SIZE } from "./world.js";
import { shared, NOISE_GLSL } from "./materials.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* Water: a ribbon along the bed. Ripples run downstream; in winter it freezes over. */
export function makeWater(look) {
  const pos = [], uv = [], idx = [], W = 1.7; let n = 0;
  for (let x = -SIZE / 2 + 1; x < SIZE / 2 - 1; x += 0.4) { const z = streamZ(x), s = (streamZ(x + 0.2) - streamZ(x - 0.2)) / 0.4, l = Math.hypot(1, s), y = streamLevel(x); for (const e of [-1, 0, 1]) { pos.push(x - (s / l) * W * e, y, z + (1 / l) * W * e); uv.push(x, e * W); } if (n) { const q = n * 3; for (const k of [0, 1]) idx.push(q - 3 + k, q - 2 + k, q + k, q + k, q - 2 + k, q + 1 + k); } n++; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: shared.uTime, uSnow: shared.uSnow, uFog: { value: look.fogColor }, uSun: { value: look.sunDir }, uSunCol: { value: look.sunColor } },
    vertexShader: "varying vec3 vP; varying vec2 vUv; void main() { vP = position; vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 ); }",
    fragmentShader: /* glsl */`varying vec3 vP; varying vec2 vUv; uniform float uTime, uSnow; uniform vec3 uFog, uSun, uSunCol; ${NOISE_GLSL}
      float wave( vec2 p ) { float t = uTime; return vnoise( vec2( p.x * 3.2 - t * 1.7, p.y * 6.0 ) ) * 0.55 + vnoise( vec2( p.x * 7.0 - t * 2.9, p.y * 13.0 + t * 0.4 ) ) * 0.3 + vnoise( vec2( p.x * 17.0 - t * 4.2, p.y * 27.0 ) ) * 0.15; }
      void main() {
        float e = 0.02, h = wave( vUv ), ice = smoothstep( 0.45, 0.8, uSnow ); vec3 n = normalize( vec3( ( h - wave( vUv + vec2( e, 0 ) ) ) * 0.9, 1.0 * e * 14.0, ( h - wave( vUv + vec2( 0, e ) ) ) * 0.9 ) ); n = normalize( mix( n, vec3( 0, 1, 0 ), ice * 0.9 ) );
        vec3 v = normalize( cameraPosition - vP ), r = reflect( - v, n ); float f = 0.03 + 0.97 * pow( 1.0 - max( 0.0, dot( n, v ) ), 5.0 );
        vec3 sky = uFog * ( 1.1 + 1.6 * smoothstep( 0.1, 0.8, r.y ) ); float trees = vnoise( r.xz / max( 0.2, r.y ) * 2.5 + vP.xz * 0.2 ); sky *= mix( 0.35, 1.0, smoothstep( 0.35, 0.65, trees ) );
        vec3 c = sky * f + uSunCol * pow( max( 0.0, dot( r, uSun ) ), 420.0 ) * 1.6 * smoothstep( 0.45, 0.7, trees ); float a = clamp( 0.3 + f * 1.1, 0.0, 1.0 ), foam = smoothstep( 0.7, 0.86, h ) * 0.2; c += uFog * vec3( 0.1, 0.14, 0.1 ) + uFog * foam * 2.0; a += foam;
        float crack = smoothstep( 0.03, 0.0, abs( vnoise( vP.xz * 1.6 ) - 0.5 ) ); vec3 frozen = uFog * vec3( 1.7, 1.95, 2.2 ) * ( 0.55 + 0.35 * vnoise( vP.xz * 4.0 ) ) + uFog * crack * 0.8 + sky * f; gl_FragColor = vec4( mix( c, frozen, ice ), mix( a, 0.92, ice ) ); }` });
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 3; mesh.frustumCulled = false; return mesh;
}

/* Solid boxes, for walls, rails and trays. */
class Box { constructor(x, y, z) { Object.assign(this, { x, y, z }); } dist(a, b, c) { const p = Math.abs(a) - this.x, q = Math.abs(b) - this.y, r = Math.abs(c) - this.z; return Math.hypot(Math.max(p, 0), Math.max(q, 0), Math.max(r, 0)) + Math.min(0, Math.max(p, q, r)); } }
const boxGeo = (w, h, d, k = 1.2) => { const g = new THREE.BoxGeometry(w, h, d), u = g.attributes.uv, s = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let i = 0; i < 24; i++) u.setXY(i, u.getX(i) * s[i >> 2][0] / k, u.getY(i) * s[i >> 2][1] / k); return g; };

export function makeGarden(scene, tex, gnome) {
  const { x: X, z: Z, w: W, d: D } = GARDEN, Y = height(X, Z), g = new THREE.Group(), r = rng(8); g.position.set(X, Y, Z); scene.add(g);
  const wood = (color) => new THREE.MeshStandardMaterial({ map: tex.plank, normalMap: tex.plankn, roughness: 0.85, color }), paint = wood(0xffffff), dark = wood(0xd9ae84), beam = wood(0xd0b698), tiles = new THREE.MeshStandardMaterial({ map: tex.tiles, normalMap: tex.tilesn, roughness: 0.8 });
  const add = (geo, mat, x, y, z, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(0, ry, rz); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  const solid = (field, x, y, z, rad, top, yaw = 0) => place(field, { x: X + x, y: Y + y, z: Z + z, yaw, r: rad, top: Y + top + 0.35, kind: "wood", fillet: 0.02 });

  // picket fence with an opening towards the forest; its top is a road for squirrels
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), slats = [], picket = new THREE.BoxGeometry(0.07, 0.8, 0.016); { const p = picket.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) - Math.abs(p.getX(i)) * 0.6); picket.computeVertexNormals(); }
  const run = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(z1 - z0, x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.floor(L / 0.115), at = (t) => [x0 + (x1 - x0) * t, z0 + (z1 - z0) * t];
    for (let i = 0; i <= n; i++) { const [x, z] = at(i / n); slats.push(M.clone().compose(V(x, 0.42 + r.range(-0.012, 0.012), z), Q.setFromEuler(new THREE.Euler(0, -a, r.range(-0.03, 0.03))), V(1, 1, 1))); }
    for (const y of [0.2, 0.6]) add(boxGeo(L, 0.06, 0.03), paint, cx, y, cz, -a).translateZ(-0.022); for (let i = 0; i <= L / 1.7; i++) { const [x, z] = at(Math.min(1, (i * 1.7) / L)); add(boxGeo(0.08, 0.86, 0.08), paint, x, 0.42, z, -a).translateZ(-0.06); }
    solid(new Box(L / 2, 0.4, 0.028), cx, 0.41, cz, L / 2 + 0.3, 0.85, -a); };
  run(-W, -D, W, -D); run(-W, D, W, D); run(-W, -D, -W, D); run(W, -D, W, -0.6); run(W, 0.6, W, D);
  const fence = new THREE.InstancedMesh(picket, new THREE.MeshStandardMaterial({ map: tex.plank, color: 0xe8e4da, roughness: 0.8 }), slats.length); slats.forEach((m, i) => fence.setMatrixAt(i, m)); fence.castShadow = fence.receiveShadow = true; g.add(fence);

  // shed with a tiled roof
  const sx = -W + 1.9, sz = -D + 1.6, hw = 1.2, hd = 0.95, H = 1.9, slope = 0.62, len = (hw + 0.22) / Math.cos(slope), ridge = H + hw * Math.tan(slope);
  add(boxGeo(hw * 2, H, hd * 2), dark, sx, H / 2, sz); add(boxGeo(0.8, 1.6, 0.04), beam, sx + 0.35, 0.82, sz + hd + 0.02); add(boxGeo(0.42, 0.42, 0.03), new THREE.MeshStandardMaterial({ color: 0x1c2428, roughness: 0.15, metalness: 0.2 }), sx - 0.65, 1.25, sz + hd + 0.015); for (const [a, b, w, h] of [[-0.65, 1.25, 0.52, 0.035], [-0.65, 1.03, 0.52, 0.05], [-0.65, 1.47, 0.52, 0.05], [-0.89, 1.25, 0.05, 0.48], [-0.41, 1.25, 0.05, 0.48]]) add(boxGeo(w, h, 0.05), paint, sx + a, b, sz + hd + 0.02);
  const gable = new THREE.Shape([[-hw, 0], [hw, 0], [0, hw * Math.tan(slope)]].map((p) => new THREE.Vector2(...p))); for (const e of [-1, 1]) { const m = add(new THREE.ShapeGeometry(gable), dark, sx, H, sz + e * (hd - 0.001)); if (e < 0) m.rotation.y = Math.PI; }
  for (const e of [-1, 1]) add(boxGeo(len, 0.07, hd * 2 + 0.4, 1), tiles, sx + (e * len * Math.cos(slope)) / 2, ridge + 0.04 - (len * Math.sin(slope)) / 2, sz, 0, -e * slope);
  const sn = Math.sin(slope), cs = Math.cos(slope), wall = new Box(hw, H / 2, hd); solid({ dist: (a, b, c) => { const plane = Math.abs(a) * sn + (b - ridge + H / 2 - 0.09) * cs, roof = Math.max(plane, -plane - 0.12, Math.abs(c) - hd - 0.2, Math.abs(a) - hw - 0.22); return Math.min(wall.dist(a, b, c), roof); } }, sx, H / 2, sz, 2.2, ridge + 0.2);

  // bird feeder: a post, a tray of seeds under a little roof
  const fx = 1.6, fz = 1.4, T = 1.3; add(boxGeo(0.07, T, 0.07), beam, fx, T / 2, fz); add(boxGeo(0.42, 0.025, 0.42), beam, fx, T, fz); for (const [a, b, w, d] of [[0, 0.2, 0.42, 0.018], [0, -0.2, 0.42, 0.018], [0.2, 0, 0.018, 0.42], [-0.2, 0, 0.018, 0.42]]) add(boxGeo(w, 0.045, d), beam, fx + a, T + 0.025, fz + b);
  for (const a of [-1, 1]) for (const b of [-1, 1]) add(boxGeo(0.02, 0.3, 0.02), beam, fx + a * 0.18, T + 0.15, fz + b * 0.18); for (const e of [-1, 1]) add(boxGeo(0.32, 0.02, 0.54), dark, fx + e * 0.13, T + 0.35, fz, 0, -e * 0.5);
  solid({ dist: (() => { const a = new Box(0.035, T / 2, 0.035), b = new Box(0.21, 0.014, 0.21), c = new Box(0.27, 0.06, 0.27); return (x, y, z) => Math.min(a.dist(x, y + T / 2, z), b.dist(x, y, z), c.dist(x, y - 0.36, z)); })() }, fx, T, fz, 0.75, T + 0.5);
  const seedGeo = new THREE.SphereGeometry(0.0045, 6, 5); seedGeo.scale(0.7, 0.5, 1.3); const seeds = new THREE.InstancedMesh(seedGeo, new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 0.6 }), 420); for (let i = 0; i < 420; i++) { const a = r() * 6.283, k = Math.sqrt(r()) * 0.17; seeds.setMatrixAt(i, M.compose(V(fx + Math.cos(a) * k, T + 0.018 + (1 - k / 0.17) * 0.02 * r(), fz + Math.sin(a) * k), Q.setFromEuler(new THREE.Euler(r() * 0.6, r() * 6, r() * 0.6)), V(1, 1, 1))); } seeds.receiveShadow = true; g.add(seeds);

  // the gnome keeps an eye on everything
  const dwarf = new THREE.Mesh(gnome.geometry, gnome.material); gnome.geometry.computeBoundingBox(); const b = gnome.geometry.boundingBox, k = 0.42 / (b.max.y - b.min.y); dwarf.scale.setScalar(k); dwarf.position.set(3.4, -b.min.y * k, -0.9); dwarf.rotation.y = 1.3; dwarf.castShadow = dwarf.receiveShadow = true; g.add(dwarf);
  solid(new Box(0.07, 0.19, 0.07), 3.4, 0.2, -0.9, 0.5, 0.45);
  return { x: X, z: Z, feeder: V(X + fx, Y + T + 0.02, Z + fz), show: (share) => { seeds.count = Math.round(420 * share); } };
}

/* Pine needles, drawn into an atlas laid out like the one of the leaves (4 columns, 6 rows of sprays). */
export function needleTextures() {
  const S = 384, draw = (mask) => { const c = document.createElement("canvas"); c.width = S * 4; c.height = S * 6; const x = c.getContext("2d"), r = rng(5); x.fillStyle = mask ? "#000" : "#3c4a22"; x.fillRect(0, 0, c.width, c.height); x.lineCap = "round";
    for (let i = 0; i < 24; i++) { const ox = (i % 4) * S, oy = Math.floor(i / 4) * S; x.save(); x.beginPath(); x.rect(ox + 2, oy + 2, S - 4, S - 4); x.clip();
      const stem = [[0, -1.57, 0.92], [0.3, -1.05, 0.5], [0.3, -2.1, 0.5], [0.55, -1.15, 0.36], [0.55, -2, 0.36]]; for (const [f, a, l] of stem) { const x0 = ox + S / 2, y0 = oy + S * (0.98 - f * 0.9), L = S * l * 0.94;
        for (let n = 0; n < 330 * l + 80; n++) { const t = r(), px = x0 + Math.cos(a) * L * t, py = y0 + Math.sin(a) * L * t, e = r() < 0.5 ? -1 : 1, q = a + e * r.range(0.3, 0.85), k = S * r.range(0.075, 0.135) * (1 - 0.3 * t); x.strokeStyle = mask ? "#fff" : `hsl(${r.range(78, 108)} ${r.range(28, 44)}% ${r.range(20, 38)}%)`; x.lineWidth = mask ? 2.2 : 2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(q) * k, py + Math.sin(q) * k); x.stroke(); }
        x.strokeStyle = mask ? "#fff" : "#6b5136"; x.lineWidth = 4; x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + Math.cos(a) * L * 0.93, y0 + Math.sin(a) * L * 0.93); x.stroke(); } x.restore(); }
    const t = new THREE.CanvasTexture(c); if (!mask) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { leafColor: draw(false), leafAlpha: draw(true) };
}
