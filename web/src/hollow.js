// The Kobel: a hollow in the trunk of the old oak, with a weathered, uneven entrance and a bed of leaves and twigs.
import * as THREE from "three";
import { rng, noise, smin, smooth, surfaceNets } from "./util.js";
import { patch } from "./materials.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), HOLE = 0.14, LIP = 0.034, ROOM = 0.35, CUT = 0.27;

/* Chooses the smoothest patch of bark facing `towards` and carves the tree's field there. All in the tree's own space. */
export function carve(tree, y, towards) {
  const axis = tree.axis(y), skin = (a, h = y) => { let r = 1.4; const c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < 40; i++) { const d = tree.skel.dist(axis.x + c * r, h, axis.z + s * r); if (d < 0.001) break; r -= d; } return r; };
  let best = 1e9, angle = towards;
  for (let k = -8; k <= 8; k++) { const a = towards + k * 0.12, r = [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.3], [0, -0.3], [0.2, -0.45], [-0.2, -0.45]].map(([u, h]) => skin(a + u, y + h)), cost = Math.max(...r) - Math.min(...r) + Math.abs(k) * 0.012; if (cost < best) { best = cost; angle = a; } }
  const out = V(Math.cos(angle), 0, Math.sin(angle)), R = skin(angle), room = axis.clone().addScaledVector(out, R - 0.55), door = axis.clone().addScaledVector(out, R), floor = y - 0.2;
  const across = (px, py, pz) => Math.hypot((px - axis.x) * out.z - (pz - axis.z) * out.x, py - y); // distance from the line through the entrance
  // where a branch broke off long ago: taller than wide, drawn to a split at the top, no two sides alike
  const edge = (px, py, pz) => { const u = (px - axis.x) * out.z - (pz - axis.z) * out.x, v = py - y, a = Math.atan2(v, u), top = a - 1.75, low = a + 1.2;
    const r = HOLE * (1 - 0.13 * Math.cos(2 * a + 0.4) + 0.08 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a + 2.2) + 0.34 * Math.exp(-top * top * 9)), n = noise(Math.cos(a) * 1.9 + 20, Math.sin(a) * 1.9 + 20), f = noise(Math.cos(a) * 9 + 60, Math.sin(a) * 9 + py * 6 + 60);
    return { rim: Math.hypot(u, v) - r, lip: LIP * (0.35 + 1.1 * n) * (1 - 0.55 * Math.exp(-low * low * 3)) + (f - 0.5) * 0.016 }; };
  const near = (px, py, pz) => (px - door.x) ** 2 + (py - y) ** 2 + (pz - door.z) ** 2 < 1.6;
  const field = { skel: tree.skel, dist(px, py, pz) {
    const d = tree.skel.dist(px, py, pz); if (!near(px, py, pz)) return d;
    const depth = (px - room.x) * out.x + (pz - room.z) * out.z, e = edge(px, py, pz), rough = (noise(px * 16 + pz * 11 + 50, py * 9 + 50) - 0.5) * 0.022;
    const chamber = -smin(-(Math.hypot(px - room.x, (py - y - 0.03) * 0.95, pz - room.z) - ROOM - rough), py - floor, 0.12);
    const hole = smin(chamber, Math.max(e.rim - rough * 0.6, -depth), 0.08), cut = -smin(-d, hole, 0.03);
    return depth > 0 ? smin(cut, Math.hypot(e.rim - 0.018, d) - e.lip, 0.06) : cut;
  } };
  return { field, room: room.clone().setY(floor + 0.05), centre: room.setY(y), door, out, axis, floor, y, across, edge };
}

/* The bark of the trunk leaves out the entrance; the carved surface fills it. */
export function openBark(material, h) {
  const m = material.clone();
  return patch(m, "hollow", { uDoor: { value: h.door }, uOut: { value: h.out } }, {
    "vertex:common": (s) => `${s}\nvarying vec3 vTree;`, "vertex:begin_vertex": (s) => `${s}\nvTree = position;`,
    "fragment:common": (s) => `${s}\nvarying vec3 vTree; uniform vec3 uDoor, uOut;`,
    "fragment:map_fragment": (s) => `{ vec3 q = vTree - uDoor; float a = dot( q, uOut ); if ( a > -0.4 && length( q - uOut * a ) < ${CUT} ) discard; }\n${s}`,
  });
}

const dry = (m) => { m.defines.DRY = ""; return m; };
export function hollowMesh(h, bark, tex) {
  const { field, out, axis, y, floor, across, edge, centre } = h, g = new THREE.Group(), pos = [], nor = [], uv = [], col = [];
  const S = 0.0145, n = [82, 70, 82], lo = [centre.x + out.x * 0.15 - 0.59, y - 0.46, centre.z + out.z * 0.15 - 0.59];
  const idx = surfaceNets((a, b, c) => field.dist(a, b, c), lo, S, n, 0.006, (px, py, pz, m) => {
    const q = across(px, py, pz), rx = px - axis.x, rz = pz - axis.z, depth = (px - centre.x) * out.x + (pz - centre.z) * out.z, rad = Math.hypot(rx, rz), outer = m[0] * rx + m[2] * rz > 0 && depth > 0.3;
    if (outer && q > CUT + 0.05) return -1; // the trunk mesh takes over
    const sink = outer ? smooth(CUT, CUT + 0.05, q) * 0.006 : 0; pos.push(px - m[0] * sink, py, pz - m[2] * sink); nor.push(...m);
    const inside = outer ? 0 : smooth(0.5, 0.26, depth), callus = smooth(0.075, 0.02, edge(px, py, pz).rim) * (1 - inside), a = Math.atan2(rz, rx);
    uv.push(0, 0);
    const streak = 0.75 + 0.5 * noise(a * 30 + 90, py * 5 + 20), k = (outer ? 0.8 + 0.2 * callus : 1) * (1 - inside * 0.55) * (inside ? streak : 1) * (0.55 + 0.45 * smooth(floor - 0.05, floor + 0.12, py));
    col.push((1 + callus * 0.5) * k, (1 + callus * 0.22) * k, (1 - callus * 0.05) * k * (1 - inside * 0.25)); return pos.length / 3 - 1;
  });
  const geo = new THREE.BufferGeometry(), set = (k, a, s) => geo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); set("position", pos, 3); set("normal", nor, 3); set("uv", uv, 2); set("color", col, 3); geo.setIndex(idx);
  const wood = patch(dry(new THREE.MeshStandardMaterial({ map: bark.map, vertexColors: true, roughness: 0.9 })), "wood", {}, { // the bark texture projected from three sides, so it never smears
    "vertex:common": (t) => `${t}\nvarying vec3 vTree, vFace;`, "vertex:begin_vertex": (t) => `${t}\nvTree = position; vFace = normal;`, "fragment:common": (t) => `${t}\nvarying vec3 vTree, vFace;`,
    "fragment:map_fragment": () => `vec3 w = pow( abs( normalize( vFace ) ), vec3( 4.0 ) ); w /= w.x + w.y + w.z; vec3 q = vTree / 1.1;
      vec3 grain = texture2D( map, q.zy ).rgb * w.x + texture2D( map, q.xz ).rgb * w.y + texture2D( map, q.xy ).rgb * w.z; diffuseColor.rgb *= grain;`,
    "fragment:normal_fragment_maps": (t) => `${t}
      { float rise = dot( grain, vec3( 0.33 ) ) * 0.03; vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition ), a = cross( py, normal ), b = cross( normal, px ); float det = dot( px, a );
        normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( rise ) * a + dFdy( rise ) * b ) ); }`,
  });
  g.add(new THREE.Mesh(geo, wood));

  // bed: a ring of twigs filled with dry leaves
  const r = rng(17), M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = V(), d = V();
  const scatter = (count, geometry, material, make) => { const m = new THREE.InstancedMesh(geometry, material, count); for (let i = 0; i < count; i++) { make(); m.setMatrixAt(i, M); } g.add(m); };
  scatter(150, new THREE.CylinderGeometry(0.0022, 0.0034, 1, 5), dry(new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.9 })), () => { const a = r() * 6.283, k = r.range(0.17, 0.25); p.set(centre.x + Math.cos(a) * k, floor + r.range(0.005, 0.05), centre.z + Math.sin(a) * k); d.set(-Math.sin(a) + r.range(-0.4, 0.4), r.range(-0.12, 0.12), Math.cos(a) + r.range(-0.4, 0.4)).normalize(); M.compose(p, q.setFromUnitVectors(V(0, 1, 0), d), V(1, r.range(0.08, 0.17), 1)); });
  const leaf = new THREE.PlaneGeometry(0.1, 0.1), lu = leaf.attributes.uv; for (let i = 0; i < lu.count; i++) lu.setXY(i, 0.25 + lu.getX(i) * 0.25, (3 + lu.getY(i)) / 6);
  scatter(130, leaf, dry(new THREE.MeshStandardMaterial({ map: tex.leafColor, alphaMap: tex.leafAlpha, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, color: 0xa08c78 })), () => { const a = r() * 6.283, k = Math.sqrt(r()) * 0.24; p.set(centre.x + Math.cos(a) * k, floor + 0.004 + k * k * 0.7 + r() * 0.012, centre.z + Math.sin(a) * k); d.set(r.range(-0.35, 0.35) - Math.cos(a) * k, 1, r.range(-0.35, 0.35) - Math.sin(a) * k).normalize(); M.compose(p, q.setFromUnitVectors(V(0, 0, 1), d).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), r() * 6.28)), V(1, 1, 1).multiplyScalar(r.range(0.6, 1))); });
  g.children.forEach((m) => { m.receiveShadow = true; });
  // the trunk casts its shadow from the far side, so a hidden shell keeps the sun out, except through the entrance
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.3, 40, 1, false, Math.atan2(out.x, out.z) + 0.27, 6.2832 - 0.54), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }));
  shell.position.set(axis.x, y, axis.z); shell.castShadow = true; g.add(shell);
  return g;
}
