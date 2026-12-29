// The Kessel: a round nest of twigs, grass and leaves, where young are born and the family sleeps.
import * as THREE from "three";
import { rng } from "./util.js";
import { bedrock, START } from "./world.js";

export function makeNest(scene) {
  const r = rng(14), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color();
  const blade = new THREE.PlaneGeometry(0.0065, 0.42, 1, 5), p = blade.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 0.42 + 0.5; p.setZ(i, 0.09 * Math.sin(t * 3.14)); p.setX(i, p.getX(i) * (1 - t * 0.8) + 0.03 * t * t); } blade.rotateX(Math.PI / 2); blade.computeVertexNormals(); const twig = new THREE.CylinderGeometry(0.0015, 0.004, 0.46, 5, 3), q = twig.attributes.position; for (let i = 0; i < q.count; i++) q.setX(i, q.getX(i) + 0.03 * Math.sin(q.getY(i) * 9)); twig.rotateX(Math.PI / 2); twig.computeVertexNormals();
  const heap = (geo, mat, n, low, hi, color) => { const m = new THREE.InstancedMesh(geo, mat, n); for (let i = 0; i < n; i++) { const a = r() * 6.283, d = 0.35 + 0.62 * Math.sqrt(r()) + r.range(-0.12, 0.16), x = START.x + Math.cos(a) * d, z = START.z + Math.sin(a) * d, rim = Math.exp(-(((d - 0.86) / 0.24) ** 2)); M.compose(V.set(x, bedrock(x, z) + 0.01 + rim * r.range(low, hi), z), Q.setFromEuler(E.set(r.range(-0.22, 0.22), -a + r.range(-0.8, 0.8), r() * 6.28, "YXZ")), S.setScalar(r.range(0.7, 1.35))); m.setMatrixAt(i, M); m.setColorAt(i, C.setRGB(...color).multiplyScalar(r.range(0.55, 1.25))); } m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); };
  heap(blade, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 }), 6500, 0, 0.2, [0.36, 0.26, 0.13]); heap(twig, new THREE.MeshStandardMaterial({ roughness: 0.9 }), 260, 0.02, 0.2, [0.13, 0.085, 0.055]);
}
