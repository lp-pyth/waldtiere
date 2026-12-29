// Everything that covers the forest floor: leaf litter, grass, plants, rocks, logs, mushrooms.
import * as THREE from "three";
import { rng, noise } from "./util.js";
import { RADIUS, START, WALLOW, streamDist, height, place, Baked } from "./world.js";
import { carpet, plantWind, clearView, foliage } from "./materials.js";

const Y = new THREE.Vector3(0, 1, 0);
const UPWARD = "#include <normal_fragment_begin>\n normal = normalize( vNormal );"; // thin blades are lit from above on both sides

function carpetGeometry(base, count, size, seed) {
  const g = new THREE.InstancedBufferGeometry(), r = rng(seed), off = new Float32Array(count * 2), rnd = new Float32Array(count * 4);
  g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
  for (let i = 0; i < count; i++) { off[i * 2] = r() * size; off[i * 2 + 1] = r() * size; for (let k = 0; k < 4; k++) rnd[i * 4 + k] = r(); }
  g.setAttribute("aOff", new THREE.InstancedBufferAttribute(off, 2));
  g.setAttribute("aRnd", new THREE.InstancedBufferAttribute(rnd, 4));
  g.instanceCount = count;
  return g;
}

/* Fallen leaves as curled blades, picked from the brown and autumn rows of the atlas. */
export function makeLitter(tex, count = 64000, size = 17) {
  const body = /* glsl */`
    float len = step( uSnow * 1.12, fract( aRnd.w * 7.7 ) + 0.1 ) * step( fract( aRnd.z * 9.3 ), uLitter ) * mix( 0.045, 0.105, aRnd.x ) * fade * step( 0.6 * mossMask( p ), aRnd.w + 0.1 );
    float a = aRnd.y * 6.283; vec3 fwd = vec3( cos( a ), 0.0, sin( a ) ), sid = vec3( - fwd.z, 0.0, fwd.x );
    vec2 t = vec2( raw.x - 0.5, raw.y - 0.5 );
    float curl = mix( -0.5, 1.15, aRnd.z ), tilt = ( fract( aRnd.w * 17.0 ) - 0.4 ) * 0.4;
    float lift = curl * ( t.x * t.x * 1.6 + t.y * t.y * 0.7 ) + tilt * t.y + ( fract( aRnd.x * 31.0 ) - 0.5 ) * 0.6 * t.x;
    vec3 up = gn; fwd = normalize( fwd - up * dot( fwd, up ) ); sid = normalize( cross( up, fwd ) );
    cPos = vec3( p.x, groundHeight( p ) + 0.003 + 0.016 * fract( aRnd.z * 13.0 ), p.y ) + ( fwd * t.y + sid * t.x + up * ( lift + max( 0.0, - curl ) * 0.4 ) ) * len;
    cNor = normalize( up - sid * ( curl * 3.2 * t.x ) - fwd * ( curl * 1.4 * t.y + tilt ) );
    float row = fract( aRnd.y * 53.0 ) > 0.16 ? 2.0 : 3.0, col = floor( fract( aRnd.x * 97.0 ) * 4.0 );
    cUv = vec2( ( col + raw.x ) * 0.25, 1.0 - ( row + 1.0 - raw.y ) / 6.0 );`;
  const base = new THREE.PlaneGeometry(1, 1, 2, 2);
  const mat = foliage({ map: tex.leafColor, alphaMap: tex.leafAlpha, alphaTest: 0.45 }, "vec3( 0.55, 0.38, 0.18 )");
  mat.alphaToCoverage = true;
  clearView(carpet(mat, "litter", size, body));
  mat.onBeforeCompile = ((f) => (s, r) => { f(s, r); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vRnd; uniform float uLitter;").replace("#include <normal_fragment_begin>", UPWARD).replace("#include <map_fragment>", "#include <map_fragment>\n diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.4, 0.5, 0.1 ) ) ) * vec3( 0.8, 0.58, 0.4 ), diffuseColor.rgb, smoothstep( 0.3, 1.0, uLitter ) ); diffuseColor.rgb *= mix( vec3( 0.45, 0.41, 0.38 ), vec3( 0.9, 0.87, 0.82 ), vRnd.w ); diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.4, 0.5, 0.1 ) ) ) * vec3( 1.15, 0.95, 0.75 ), diffuseColor.rgb, 0.88 );"); })(mat.onBeforeCompile);
  const m = new THREE.Mesh(carpetGeometry(base, count, size, 3), mat);
  m.customDepthMaterial = carpet(new THREE.MeshDepthMaterial({ alphaMap: tex.leafAlpha, alphaTest: 0.45, side: THREE.DoubleSide }), "litterD", size, body);
  m.frustumCulled = false; m.castShadow = m.receiveShadow = true;
  return m;
}

export function makeGrass(count = 26000, size = 25) {
  const r = rng(8), pos = [], uv = [], idx = [], nor = [];
  for (let b = 0; b < 8; b++) { // one tuft
    const a = r() * 6.28, lean = r.range(0.1, 0.55), h = r.range(0.55, 1), ox = r.range(-0.12, 0.12), oz = r.range(-0.12, 0.12), n0 = pos.length / 3, S = 2;
    for (let i = 0; i <= S; i++) { const t = i / S, w = 0.011 * (1 - t * t) + 0.0008;
      for (const e of [-1, 1]) { pos.push(ox + Math.cos(a) * lean * t * t * h - Math.sin(a) * w * e, h * t * (1 - 0.25 * lean * t), oz + Math.sin(a) * lean * t * t * h + Math.cos(a) * w * e); uv.push(e, t); nor.push(Math.cos(a) * -0.4 - Math.sin(a) * e * 0.4, 0.8, Math.sin(a) * -0.4 + Math.cos(a) * e * 0.4); }
      if (i) { const q = n0 + (i - 1) * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } }
  }
  const base = new THREE.BufferGeometry(); base.setIndex(idx);
  base.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); base.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); base.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const body = /* glsl */`
    float m = mossMask( p ), keep = step( aRnd.w, m * 0.9 + 0.035 );
    float s = ( 1.0 - 0.75 * smoothstep( 0.3, 0.9, uSnow ) ) * mix( 0.06, 0.2, aRnd.x * aRnd.x ) * ( 0.6 + 0.6 * m ) * fade * keep * smoothstep( 0.2, 0.55, distance( cameraPosition, vec3( p.x, groundHeight( p ), p.y ) ) ), a = aRnd.y * 6.283;
    mat2 R = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) );
    vec3 q = position; q.xz = R * q.xz; cNor = normal; cNor.xz = R * cNor.xz; cNor = normalize( cNor + gn * 0.6 );
    cPos = vec3( p.x, groundHeight( p ) - 0.004, p.y ) + q * s;
    cPos += windAt( cPos * 2.0 ) * 0.16 * s * raw.y * raw.y;
    vK = raw.y; cUv = raw;`;
  const mat = foliage({}, "vec3( 0.9, 0.95, 0.4 )");
  carpet(mat, "grass", size, body);
  mat.onBeforeCompile = ((f) => (s, q) => { f(s, q); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vRnd; varying float vK;").replace("#include <normal_fragment_begin>", UPWARD).replace("#include <map_fragment>", "diffuseColor.rgb = mix( vec3( 0.075, 0.09, 0.03 ), mix( vec3( 0.1, 0.16, 0.035 ), vec3( 0.26, 0.21, 0.085 ), vRnd.z * vRnd.z ), smoothstep( -0.1, 0.8, vK ) );"); })(mat.onBeforeCompile);
  const m = new THREE.Mesh(carpetGeometry(base, count, size, 9), mat);
  m.frustumCulled = false; m.receiveShadow = true;
  return m;
}

/* Wood anemones: white stars that cover the floor in spring, before the trees shade it. */
export function makeFlowers(count = 15000, size = 24) {
  const pos = [], nor = [], uv = [], idx = [], tri = (...v) => { const n = pos.length / 3; for (const [x, y, z, k] of v) { pos.push(x, y, z); nor.push(0, 1, 0); uv.push(k, 0); } idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, p = (r, d, y, k) => [Math.cos(a + d) * r, y, Math.sin(a + d) * r, k]; tri(p(0.0, 0, 1, 0.55), p(0.17, -0.42, 1.04, 0.9), p(0.34, 0, 1.0, 1), p(0.17, 0.42, 1.04, 0.9)); }
  tri([-0.05, 1.04, -0.05, 0.5], [0.05, 1.04, -0.05, 0.5], [0.05, 1.04, 0.05, 0.5], [-0.05, 1.04, 0.05, 0.5]); tri([-0.012, 0, 0, 0], [0.012, 0, 0, 0], [0.01, 1, 0, 0.1], [-0.01, 1, 0, 0.1]);
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5, c = Math.cos(a), s = Math.sin(a); tri([0, 0.5, 0, 0.05], [c * 0.25 - s * 0.13, 0.56, s * 0.25 + c * 0.13, 0.2], [c * 0.52, 0.45, s * 0.52, 0.25], [c * 0.25 + s * 0.13, 0.56, s * 0.25 - c * 0.13, 0.2]); }
  const base = new THREE.BufferGeometry(); base.setIndex(idx); base.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); base.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); base.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const mat = foliage({}, "vec3( 0.7, 0.72, 0.6 )");
  carpet(mat, "flowers", size, /* glsl */`
    float patchy = smoothstep( 0.42, 0.62, vnoise( p * 0.32 + 70.0 ) * 0.75 + vnoise( p * 1.3 ) * 0.25 ), s = 0.085 * ( 0.7 + 0.6 * aRnd.x ) * fade * step( aRnd.w, patchy ) * ( 1.0 - lawn( p ) ) * uBloom, a = aRnd.y * 6.283;
    mat2 R = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ); vec3 q = position; q.xz = R * q.xz * 0.42; q.xz += ( aRnd.zx - 0.5 ) * 0.5 * q.y * q.y; cNor = normalize( gn + vec3( aRnd.z - 0.5, 0.0, aRnd.x - 0.5 ) * 0.5 );
    cPos = vec3( p.x, groundHeight( p ) - 0.003, p.y ) + q * s; cPos += windAt( cPos * 2.0 ) * 0.12 * s * q.y; vK = raw.x; cUv = raw;`);
  mat.onBeforeCompile = ((f) => (s, q) => { f(s, q); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vRnd; varying float vK;").replace("#include <normal_fragment_begin>", UPWARD).replace("#include <map_fragment>", "diffuseColor.rgb = vK < 0.4 ? vec3( 0.07, 0.17, 0.035 ) : vK < 0.52 ? vec3( 0.75, 0.55, 0.06 ) : mix( vec3( 0.55, 0.6, 0.42 ), vec3( 0.8, 0.79, 0.8 ), smoothstep( 0.55, 0.9, vK ) );"); })(mat.onBeforeCompile);
  const m = new THREE.Mesh(carpetGeometry(base, count, size, 21), mat); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; return m;
}

/* A light copy of a scanned model for the distance: vertices in the same small cube become one. */
function coarse(g, cell) {
  const p = g.attributes.position, seen = new Map(), to = new Uint32Array(p.count), idx = [];
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}`; if (!seen.has(k)) seen.set(k, i); to[i] = seen.get(k); }
  for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => to[g.index.getX(i + k)]); if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
  const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(idx); return o;
}

/* Instances grouped in square blocks, each hidden beyond its viewing distance. */
export class Blocks {
  constructor(scene) { this.scene = scene; this.list = []; }
  add(geometry, material, matrices, far, { cast = true, block = far < 30 ? 9 : 24, light = 0 } = {}) {
    const low = light && coarse(geometry, light);
    const groups = new Map();
    for (const m of matrices) { const k = `${Math.floor(m.elements[12] / block)},${Math.floor(m.elements[14] / block)}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    for (const ms of groups.values()) {
      const im = new THREE.InstancedMesh(geometry, material, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere(); im.matrixAutoUpdate = false;
      this.scene.add(im); this.list.push({ im, c: im.boundingSphere, far, cast, high: geometry, low });
    }
  }
  update(p, view = 1) { for (const b of this.list) { b.d = Math.hypot(b.c.center.x - p.x, b.c.center.z - p.z) - b.c.radius; b.im.visible = b.d < (b.far > 40 ? b.far : b.far * view); if (b.low) b.im.geometry = b.d > 6 * view ? b.low : b.high; } }
  /* Small plants whose roots were dug away are gone. */
  uproot(x, z, r) { const S = new THREE.Matrix4(); for (const b of this.list) { if (b.far > 30 || Math.hypot(b.c.center.x - x, b.c.center.z - z) > b.c.radius + r) continue; const a = b.im.instanceMatrix.array; for (let i = 0; i < b.im.count; i++) if (a[i * 16 + 5] && Math.hypot(a[i * 16 + 12] - x, a[i * 16 + 14] - z) < r) { S.makeScale(0, 0, 0).setPosition(a[i * 16 + 12], -9, a[i * 16 + 14]); b.im.setMatrixAt(i, S); b.im.instanceMatrix.needsUpdate = true; } } }
  /* Only what stands next to the player casts into the near shadow map, only large things into the wide one. */
  casting(near) { for (const b of this.list) b.im.castShadow = b.cast && (near ? b.d < 7 : b.far > 40); }
}

const freeSpot = (r, trees, max = RADIUS + 6) => { for (;;) { const a = r() * 6.283, d = 1.5 + Math.sqrt(r()) * max, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.hypot(x - START.x, z - START.z) > 1.3 && Math.hypot(x - WALLOW.x, z - WALLOW.z) > WALLOW.r + 0.4 && streamDist(x, z) > 1.5 && !trees.some((t) => Math.hypot(t.x - x, t.z - z) < (t.R || 0.35) + 0.35)) return [x, z]; } };
const onGround = (r, x, z, scale, sink = 0, tilt = 0.6) => {
  const n = new THREE.Vector3(height(x - 0.3, z) - height(x + 0.3, z), 0.6, height(x, z - 0.3) - height(x, z + 0.3)).normalize().lerp(Y, 1 - tilt).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(Y, n).multiply(new THREE.Quaternion().setFromAxisAngle(Y, r() * 6.283));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, height(x, z) - sink, z), q, new THREE.Vector3(scale, scale, scale));
};

export function scatterPlants(blocks, models, trees) {
  const r = rng(77);
  const plant = (name, count, scale, far, { alpha, patchy = 0, bend = 0.12, cast = true, seed = 0 }) => {
    const meshes = models[name];
    const mat = meshes[0].material; mat.side = THREE.DoubleSide; mat.transparent = false; mat.alphaTest = alpha ? 0.4 : 0; mat.alphaToCoverage = !!alpha; mat.depthWrite = true;
    mat.defines.TRANSLUCENT = "vec3( 0.8, 0.85, 0.35 )"; plantWind(mat, bend);
    const lists = meshes.map(() => []);
    for (let i = 0, t = 0; i < count && t < count * 30; t++) {
      const [x, z] = freeSpot(r, trees);
      if (patchy && noise(x * 0.17 + seed, z * 0.17) + r.range(-0.12, 0.12) < patchy) continue;
      lists[Math.floor(r() * meshes.length)].push(onGround(r, x, z, r.range(...scale), 0.005)); i++;
    }
    meshes.forEach((m, k) => blocks.add(m.geometry, mat, lists[k], far, { cast }));
  };
  plant("fern_02", 800, [0.6, 1.35], 26, { alpha: 1, patchy: 0.5, seed: 20 });
  plant("weed_plant_02", 850, [0.6, 1.3], 7, { alpha: 1, patchy: 0.45, seed: 40, bend: 0.05 });
  plant("nettle_plant", 130, [0.9, 1.8], 9, { alpha: 1, patchy: 0.58, seed: 60, bend: 0.1 });
  plant("shrub_sorrel_01", 1500, [0.8, 1.6], 6, { alpha: 1, patchy: 0.42, seed: 80, bend: 0.1 });
  plant("periwinkle_plant", 200, [0.5, 0.9], 10, { alpha: 0, patchy: 0.55, seed: 90, bend: 0.1 });

  const twigs = models.dry_branches_medium_01.map(() => []);
  for (let i = 0; i < 420; i++) { const [x, z] = freeSpot(r, trees); twigs[i % 3].push(onGround(r, x, z, r.range(0.25, 0.9), 0.0, 0.9)); }
  models.dry_branches_medium_01.forEach((m, k) => blocks.add(m.geometry, m.material, twigs[k], 9));
}

export function scatterRocks(blocks, models, sdf, data, trees) {
  const r = rng(31), baked = {}, get = (n) => (baked[n] ??= new Baked(sdf[n], data));
  const solid = (mesh, x, z, scale, sink, kind) => {
    const f = get(mesh.name), yaw = r() * 6.283, y = height(x, z) - sink, bb = mesh.geometry.boundingBox || (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox);
    const rad = Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.z, bb.max.z)) * scale;
    place(f, { x, y, z, yaw, scale, r: rad + 0.35, top: y + bb.max.y * scale + 0.4, kind, fillet: 0.04 });
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, yaw), new THREE.Vector3(scale, scale, scale));
  };
  const spots = [];
  for (const set of ["rock_moss_set_01", "rock_moss_set_02"]) models[set].forEach((mesh, k) => {
    const list = [];
    for (let i = 0; i < 6; i++) {
      const [x, z] = freeSpot(r, trees), s = r.range(0.22, 0.75) * (r() < 0.15 ? 1.6 : 1);
      list.push(solid(mesh, x, z, s, 0.05 * s, "rock")); spots.push({ x, z, R: s });
    }
    blocks.add(mesh.geometry, mesh.material, list, 48, { block: 12, light: 0.09 });
  });
  const near = [[-4.2, 5.4], [-19, -9], [24, 13], [9, -31], [-28, 26], [38, -22]];
  blocks.add(models.tree_stump_01[0].geometry, models.tree_stump_01[0].material, near.map(([x, z]) => (spots.push({ x, z, R: 0.9 }), solid(models.tree_stump_01[0], x, z, r.range(0.8, 1.15), 0.03, "wood"))), 90, { block: 8, light: 0.06 });
  const logs = [[5.6, -4.4], [-13, 14], [17, -17], [-24, -24], [30, 25], [-40, 4]];
  blocks.add(models.dead_tree_trunk_02[0].geometry, models.dead_tree_trunk_02[0].material, logs.map(([x, z]) => (spots.push({ x, z, R: 1.8 }), solid(models.dead_tree_trunk_02[0], x, z, r.range(0.8, 1.2), -0.2, "wood"))), 90, { block: 8, light: 0.06 });
  return spots;
}

/* A fallen hollow log to run through. */
export function hollowLog(scene, x, z, yaw, len, R, bark, inner, lift) {
  const wall = 0.045, y = lift ?? height(x, z) + R * 0.72;
  const field = { dist(px, py, pz) { const q = Math.hypot(py, pz), a = Math.max(q - R, Math.abs(px) - len / 2); return Math.max(a, -(q - (R - wall))); } };
  place(field, { x, y, z, yaw, r: len / 2 + 0.4, top: y + R + 0.35, kind: "wood", fillet: 0.03 });
  const g = new THREE.Group(), tube = (r0, side, mat, s) => {
    const c = new THREE.CylinderGeometry(r0, r0, len, 40, 30, true).rotateZ(Math.PI / 2), p = c.attributes.position, u = c.attributes.uv;
    for (let i = 0; i < p.count; i++) { const k = 1 + (noise(p.getX(i) * 6 + 40, Math.atan2(p.getY(i), p.getZ(i)) * 2 + 9) - 0.5) * 0.05; p.setY(i, p.getY(i) * k); p.setZ(i, p.getZ(i) * k); u.setXY(i, u.getX(i) * s, u.getY(i) * len * 0.8); }
    c.computeVertexNormals(); const m = new THREE.Mesh(c, mat); m.castShadow = m.receiveShadow = true; g.add(m); return m;
  };
  const inside = inner.clone(); inside.side = THREE.BackSide;
  tube(R, 0, bark, 1); tube(R - wall, 1, inside, 2);
  for (const e of [-1, 1]) { const ring = new THREE.Mesh(new THREE.RingGeometry(R - wall * 1.15, R * 1.012, 40, 1).rotateY((e * Math.PI) / 2), inner); ring.position.x = (e * len) / 2; ring.receiveShadow = true; g.add(ring); }
  g.position.set(x, y, z); g.rotation.y = yaw; scene.add(g);
}

export function mushrooms(trees) {
  const r = rng(5), spots = [];
  for (const t of trees) if (r() < 0.45 || !t.v) {
    const n = 2 + Math.floor(r() * 4), a0 = r() * 6.28;
    for (let i = 0; i < n; i++) { const a = a0 + r.range(-0.5, 0.5), d = (t.R || 0.35) * r.range(1.7, 3) + 0.15, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; spots.push(new THREE.Vector4(x, height(x, z), z, r.range(0.6, 1.4))); }
  }
  return spots;
}
