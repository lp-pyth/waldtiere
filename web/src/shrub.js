// An alder buckthorn: the only bush on which brimstone butterflies lay their eggs. Its twigs and leaves are a small world of
// their own, on which a caterpillar can walk and which it can eat, bite by bite.
import * as THREE from "three";
import { rng, clamp, lerp } from "./util.js";
import { height } from "./world.js";
import { patch, shared } from "./materials.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), MU = 24, MV = 40, COLS = 16; // bite mask per leaf
export const WIDE = 0.29; // half the width of a leaf, in leaf lengths
export const outline = (z) => WIDE * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(clamp(z), 0.86))), 0.72); // half width at z: 0 stalk, 1 tip
const rise = (x, z) => 0.2 * Math.abs(x) - 0.2 * z * z + 0.05 * Math.sin(z * 3.1) + 0.006 * Math.cos((z * 9 - Math.abs(x) * 9) * 6.283) * Math.min(1, Math.abs(x) * 12); // folded along the midrib, drooping, arched between the veins

function leafTexture() {
  const c = document.createElement("canvas"), W = (c.width = 512), H = (c.height = 768), g = c.getContext("2d"), r = rng(5); g.fillStyle = "#4f7f2a"; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? "28,62,14" : "140,176,70"},${r() * 0.12})`; g.fillRect(r() * W, r() * H, 1 + r() * 5, 1 + r() * 5); }
  const line = (w, col, a, b, q) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = "round"; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(...q, ...b); g.stroke(); };
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const y = H * (0.05 + i * 0.1), to = [W / 2 + s * W * 0.47, y + H * 0.17], q = [W / 2 + s * W * 0.27, y + H * 0.02]; line(12, "rgba(30,64,16,0.35)", [W / 2, y + 6], [to[0], to[1] + 7], [q[0], q[1] + 8]); line(4.5, "rgba(176,200,110,0.75)", [W / 2, y], to, q); for (let k = 0; k < 7; k++) { const f = 0.15 + k * 0.12, x = W / 2 + s * W * 0.47 * f; line(1.2, "rgba(160,190,95,0.4)", [x, y + H * 0.12 * f * f + 6], [x + s * 10, y + H * 0.1 + H * 0.1 * f], [x + s * 14, y + H * 0.06]); } }
  line(9, "rgba(196,206,130,0.95)", [W / 2, 0], [W / 2, H], [W / 2, H / 2]); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; return t;
}

export class Shrub {
  constructor(scene, x, z) {
    this.pos = V(x, height(x, z), z); this.stems = []; this.leaves = []; const r = rng(77);
    const grow = (from, dir, len, r0, r1, parent, i, level) => { // points 1 cm apart
      const n = Math.max(4, Math.round(len / 0.01)), pts = [from.clone()], rad = [r0], d = dir.clone().normalize(), p = from.clone(), bow = V(r.range(-1, 1), 0, r.range(-1, 1)).multiplyScalar(0.012);
      for (let k = 1; k <= n; k++) { d.add(bow).addScaledVector(UP, level ? 0.006 : 0.004); d.x += r.range(-0.04, 0.04); d.z += r.range(-0.04, 0.04); d.normalize(); p.addScaledVector(d, len / n); pts.push(p.clone()); rad.push(lerp(r0, r1, k / n)); }
      const s = { id: this.stems.length, pts, rad, parent, i, side: [], len: n }; this.stems.push(s); if (parent) parent.side.push({ i, stem: s }); return s;
    };
    const leaf = (s, k, a, long) => { const t = s.pts[Math.min(k + 1, s.len)].clone().sub(s.pts[Math.max(0, k - 1)]).normalize(), e = V(Math.cos(a), 0, Math.sin(a)); e.addScaledVector(t, -e.dot(t)).normalize();
      const d = e.clone().multiplyScalar(k >= s.len ? 0.25 : 0.9).addScaledVector(t, 0.55).addScaledVector(UP, 0.12).normalize(), side = V().crossVectors(UP, d).normalize(), n = V().crossVectors(d, side).normalize(), q = { id: this.leaves.length, stem: s, i: k, d, side, n, L: long, o: s.pts[k].clone().addScaledVector(d, 0.009 + s.rad[k]), hue: r() }; this.leaves.push(q); s.side.push({ i: k, leaf: q }); };
    for (let m = 0; m < 6; m++) { const a = m * 1.047 + r.range(-0.3, 0.3), s = grow(this.pos.clone().add(V(Math.cos(a) * 0.03, -0.02, Math.sin(a) * 0.03)), V(Math.cos(a) * r.range(0.25, 0.6), 1, Math.sin(a) * r.range(0.25, 0.6)), r.range(0.55, 0.95), 0.0075, 0.0018, null, 0, 0); let b = r() * 6;
      for (let k = 14; k < s.len - 4; k += Math.round(r.range(7, 11))) { b += 2.4; const t = grow(s.pts[k], V(Math.cos(b), r.range(0.2, 0.7), Math.sin(b)), r.range(0.12, 0.26) * (1.1 - (0.5 * k) / s.len), 0.0026, 0.0011, s, k, 1); let c = r() * 6; for (let j = 5; j < t.len - 1; j += Math.round(r.range(4, 6))) { c += 2.9; leaf(t, j, c, r.range(0.038, 0.056)); } leaf(t, t.len, b, r.range(0.04, 0.052)); }
      leaf(s, s.len, b, 0.045); }
    for (const s of this.stems) s.side.sort((a, b) => a.i - b.i); this.build(scene); this.top = Math.max(...this.leaves.map((l) => l.o.y));
  }
  build(scene) {
    const pos = [], idx = [], col = [], c = new THREE.Color(), tube = (pts, rad, S, dark, lit) => { const b = pos.length / 3; pts.forEach((p, k) => { const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(0, k - 1)]).normalize(), u = V(1, 0, 0).addScaledVector(t, -t.x).normalize(), w = V().crossVectors(t, u); for (let j = 0; j < S; j++) { const a = (j / S) * 6.283, x = Math.cos(a), y = Math.sin(a), R = rad[k] * (1 + 0.07 * Math.sin(k * 2.1 + j)); pos.push(p.x + (u.x * x + w.x * y) * R, p.y + (u.y * x + w.y * y) * R, p.z + (u.z * x + w.z * y) * R); c.set(dark).lerp(new THREE.Color(lit), (k * 7 + j * 5) % 23 === 0 ? 1 : 0.25 * Math.abs(Math.sin(k * 0.7 + j * 2))); col.push(c.r, c.g, c.b); } if (k) for (let j = 0; j < S; j++) { const i = b + (k - 1) * S, n = (j + 1) % S; idx.push(i + j, i + S + j, i + n, i + n, i + S + j, i + S + n); } }); };
    for (const s of this.stems) tube(s.pts, s.rad, s.parent ? 7 : 10, s.parent ? 0x5a4a2a : 0x4a3a2c, 0xa89a80); for (const l of this.leaves) { const a = l.stem.pts[l.i]; tube([a, a.clone().lerp(l.o, 0.5), l.o], [0.0008, 0.0006, 0.0005], 5, 0x7a8a3a, 0x8a9a4a); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); this.wood = new THREE.Mesh(g, bark); patch(bark, "clearTwig", { uSubject: shared.uSubject, uClear: shared.uClear }, { "fragment:common": (s) => `${s}\nuniform vec3 uSubject; uniform float uClear;`, "fragment:color_fragment": (s) => `${s}\n{ vec3 P = - vViewPosition; float t = clamp( dot( P, uSubject ) / dot( uSubject, uSubject ), 0.0, 1.0 ), r = mix( 0.5, 1.0, t ) * uClear, l = length( P - uSubject * t ); if ( t < 0.88 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > smoothstep( 0.45 * r, r, l ) ) discard; }` });
    // leaves: one curved blade, drawn many times; a mask says what is left of each
    const X = 10, Z = 18, lp = [], uv = [], li = []; for (let j = 0; j <= Z; j++) for (let i = 0; i <= X; i++) { const u = (i / X) * 2 - 1, z = j / Z, x = u * WIDE; lp.push(x, rise(x, z), z); uv.push((u + 1) / 2, z); if (i < X && j < Z) { const a = j * (X + 1) + i; li.push(a, a + X + 1, a + 1, a + 1, a + X + 1, a + X + 2); } }
    const lg = new THREE.InstancedBufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); lg.setIndex(li); lg.computeVertexNormals();
    const N = this.leaves.length, rows = Math.ceil(N / COLS); this.rows = rows; this.data = new Uint8Array(MU * COLS * MV * rows); this.mask = new THREE.DataTexture(this.data, MU * COLS, MV * rows, THREE.RedFormat); this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter;
    this.full = 0; for (let v = 0; v < MV; v++) for (let u = 0; u < MU; u++) if (this.inside(u, v)) this.full++; for (const l of this.leaves) this.regrow(l);
    lg.setAttribute("aCell", new THREE.InstancedBufferAttribute(new Float32Array(this.leaves.flatMap((l) => [l.id % COLS, Math.floor(l.id / COLS), l.hue])), 3)); this.turned = { value: 0 }; this.under = { value: -1 }; // the leaf the caterpillar sits on stays whole for the camera
    const edits = (m) => patch(m, "bitten", { uMask: { value: this.mask }, uTurned: this.turned }, {
      "vertex:common": (s) => `${s}\nattribute vec3 aCell; varying vec3 vCell; varying vec2 vLeaf;`, "vertex:begin_vertex": (s) => `${s}\nvCell = aCell; vLeaf = uv;`,
      "fragment:common": (s) => `${s}\nvarying vec3 vCell; varying vec2 vLeaf; uniform sampler2D uMask; uniform float uTurned;`,
      "fragment:map_fragment": (s) => `${s}\nvec2 cell = vec2( ${COLS}.0, ${rows}.0 ), q = clamp( vLeaf, vec2( ${(0.5 / MU).toFixed(4)}, ${(0.5 / MV).toFixed(4)} ), 1.0 - vec2( ${(0.5 / MU).toFixed(4)}, ${(0.5 / MV).toFixed(4)} ) ); float left = texture2D( uMask, ( vCell.xy + q ) / cell ).r, half_ = ${WIDE} * pow( max( 0.0, sin( 3.14159 * pow( vLeaf.y, 0.86 ) ) ), 0.72 ), edge = half_ - abs( vLeaf.x - 0.5 ) * 2.0 * ${WIDE};
        if ( left < 0.5 || edge < 0.0 ) discard; float turned = smoothstep( vCell.z * 0.7, vCell.z * 0.7 + 0.3, uTurned );
        diffuseColor.rgb *= 0.85 + 0.35 * fract( vCell.z * 7.0 ); diffuseColor.rgb = mix( diffuseColor.rgb, dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) ) * vec3( 2.6, 1.9, 0.3 ), turned ); diffuseColor.rgb = mix( vec3( 0.16, 0.1, 0.03 ), diffuseColor.rgb, smoothstep( 0.5, 0.68, left ) ); ` });
    const tex = leafTexture(), blade = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.2, side: THREE.DoubleSide, roughness: 0.42 }); blade.defines.TRANSLUCENT = "vec3( 1.1, 1.25, 0.4 )"; const mat = edits(blade), depth = edits(new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, map: tex })); patch(mat, "clearLeaf", { uSubject: shared.uSubject, uClear: shared.uClear, uUnder: this.under }, { "fragment:common": (s) => `${s}\nuniform vec3 uSubject; uniform float uClear, uUnder;`, "fragment:alphatest_fragment": (s) => `${s}\nif ( abs( vCell.y * ${COLS}.0 + vCell.x - uUnder ) > 0.5 ) { vec3 P = - vViewPosition; float t = clamp( dot( P, uSubject ) / dot( uSubject, uSubject ), 0.0, 1.0 ), r = mix( 0.5, 1.0, t ) * uClear, l = length( P - uSubject * t ); if ( t < 0.95 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > smoothstep( 0.45 * r, r, l ) ) discard; }` });
    this.blades = new THREE.InstancedMesh(lg, mat, N); this.blades.customDepthMaterial = depth; const M = new THREE.Matrix4(); for (const l of this.leaves) this.blades.setMatrixAt(l.id, M.makeBasis(l.side, l.n, l.d).scale(V(l.L, l.L, l.L)).setPosition(l.o));
    for (const m of [this.wood, this.blades]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); }
  }
  inside(u, v) { const x = ((u + 0.5) / MU) * 2 - 1, z = (v + 0.5) / MV; return Math.abs(x) * WIDE < outline(z); }
  at(l, u, v) { return (Math.floor(l.id / COLS) * MV + v) * MU * COLS + (l.id % COLS) * MU + u; }
  regrow(l) { l.left = this.full; for (let v = 0; v < MV; v++) for (let u = 0; u < MU; u++) this.data[this.at(l, u, v)] = 255; this.mask.needsUpdate = true; }
  cell(x, z) { return [clamp(Math.floor((x / WIDE + 1) * 0.5 * MU), 0, MU - 1), clamp(Math.floor(z * MV), 0, MV - 1)]; }
  solid(l, x, z) { if (z < 0 || z > 1 || Math.abs(x) > outline(z)) return false; return this.data[this.at(l, ...this.cell(x, z))] > 127; }
  /* takes a round bite of radius r (in m) and returns how many cells it held. Loose bits fall off. With `at` (where the caterpillar sits) a bite that would cut it off from the stalk is refused: -1 */
  bite(l, x, z, r, keep, at) {
    const R = r / l.L, cut = []; for (let v = Math.max(0, Math.floor((z - R) * MV)); v <= Math.min(MV - 1, (z + R) * MV); v++) for (let u = 0; u < MU; u++) { const cx = (((u + 0.5) / MU) * 2 - 1) * WIDE, cz = (v + 0.5) / MV; if (this.data[this.at(l, u, v)] && Math.hypot(cx - x, cz - z) < R && !keep?.has(v * MU + u)) cut.push([u, v]); }
    if (!cut.length) return 0; for (const [u, v] of cut) this.data[this.at(l, u, v)] = 0;
    const seen = new Uint8Array(MU * MV), queue = []; for (let v = 0; v < 4; v++) for (const u of [MU / 2 - 1, MU / 2]) if (this.data[this.at(l, u, v)]) { queue.push(v * MU + u); seen[v * MU + u] = 1; }
    for (const i of queue) { const u = i % MU, v = Math.floor(i / MU); for (const [a, c] of [[u - 1, v], [u + 1, v], [u, v - 1], [u, v + 1]]) { const j = c * MU + a; if (a < 0 || c < 0 || a >= MU || c >= MV || seen[j] || !this.inside(a, c) || !this.data[this.at(l, a, c)]) continue; seen[j] = 1; queue.push(j); } }
    if (at) { const [u0, v0] = this.cell(at.x, at.z); let held = false; for (let v = Math.max(0, v0 - 2); v <= Math.min(MV - 1, v0 + 2); v++) for (let u = Math.max(0, u0 - 2); u <= Math.min(MU - 1, u0 + 2); u++) held ||= seen[v * MU + u] > 0; if (!held) { for (const [u, v] of cut) this.data[this.at(l, u, v)] = 255; return -1; } }
    const n = cut.filter(([u, v]) => this.inside(u, v)).length; l.left = 0; for (let v = 0; v < MV; v++) for (let u = 0; u < MU; u++) if (this.inside(u, v)) { if (seen[v * MU + u]) l.left++; else this.data[this.at(l, u, v)] = 0; } this.mask.needsUpdate = true; return n;
  }
  /* the nearest bit of the edge that is left: caterpillars eat from the edge inwards */
  nearest(l, x, z, keep) { const gone = (u, v) => u < 0 || v < 0 || u >= MU || v >= MV || !this.inside(u, v) || !this.data[this.at(l, u, v)]; let best = null, b = 9; for (let v = 0; v < MV; v++) for (let u = 0; u < MU; u++) { if (gone(u, v) || !(gone(u - 1, v) || gone(u + 1, v) || gone(u, v - 1) || gone(u, v + 1)) || keep?.has(v * MU + u)) continue; const cx = (((u + 0.5) / MU) * 2 - 1) * WIDE, cz = (v + 0.5) / MV, d = Math.hypot(cx - x, cz - z); if (d < b) { b = d; best = { x: cx, z: cz, d }; } } return best; }
  /* the way over what is left of the leaf to the next bit of edge outside `keep`: a point a few cells ahead and the `end`, or null */
  path(l, x, z, keep) {
    const ok = (u, v) => u >= 0 && v >= 0 && u < MU && v < MV && this.inside(u, v) && this.data[this.at(l, u, v)] > 127, at = (i) => ({ x: (((i % MU) + 0.5) / MU * 2 - 1) * WIDE, z: (Math.floor(i / MU) + 0.5) / MV }), [u0, v0] = this.cell(x, z); let start = -1, b = 4;
    for (let v = v0 - 3; v <= v0 + 3; v++) for (let u = u0 - 3; u <= u0 + 3; u++) { const d = Math.hypot(u - u0, v - v0); if (d < b && ok(u, v)) { b = d; start = v * MU + u; } } if (start < 0) return null;
    const from = new Int16Array(MU * MV).fill(-1), queue = [start]; from[start] = start;
    for (const i of queue) { const u = i % MU, v = Math.floor(i / MU), near = [[u - 1, v], [u + 1, v], [u, v - 1], [u, v + 1]]; if (!keep.has(i) && near.some(([a, c]) => !ok(a, c))) { const way = [i]; while (way[way.length - 1] !== start) way.push(from[way[way.length - 1]]); return { ...at(way[Math.max(0, way.length - 3)]), end: at(i) }; } for (const [a, c] of near) if (ok(a, c) && from[c * MU + a] < 0) { from[c * MU + a] = i; queue.push(c * MU + a); } }
    return null;
  }
  /* the cells under a body: it does not eat the leaf from under itself */
  covered(l, points, r) { const set = new Set(), R = r / l.L; for (const q of points) { const d = q.p.clone().sub(l.o), x = d.dot(l.side) / l.L, z = d.dot(l.d) / l.L; for (let v = Math.max(0, Math.floor((z - R) * MV)); v <= Math.min(MV - 1, (z + R) * MV); v++) for (let u = 0; u < MU; u++) if (Math.hypot((((u + 0.5) / MU) * 2 - 1) * WIDE - x, (v + 0.5) / MV - z) < R) set.add(v * MU + u); } return set; }
  /* world position and normal on the upper side of a leaf */
  point(l, x, z, out, nor) { const e = 0.02, y = rise(x, z), sx = (rise(x + e, z) - rise(x - e, z)) / (2 * e), sz = (rise(x, z + e) - rise(x, z - e)) / (2 * e); out.copy(l.o).addScaledVector(l.side, x * l.L).addScaledVector(l.n, y * l.L).addScaledVector(l.d, z * l.L); nor?.copy(l.n).addScaledVector(l.side, -sx).addScaledVector(l.d, -sz).normalize(); return out; }
  along(s, t, out) { const k = clamp(t, 0, s.len - 1e-4), i = Math.floor(k); return out.copy(s.pts[i]).lerp(s.pts[i + 1], k - i); }
  /* from the ground to a place on a stem */
  way(s, i) { const up = []; for (let q = s, k = Math.round(i); q; k = q.i, q = q.parent) for (let j = Math.min(k, q.len); j >= 0; j -= 2) up.push({ p: q.pts[j], s: q, j }); return up.reverse(); }
  season(n, green) { this.blades.visible = n.name !== "winter"; this.turned.value = n.name === "autumn" ? 0.35 + 0.6 * (n.day / n.of) : 0; }
}
