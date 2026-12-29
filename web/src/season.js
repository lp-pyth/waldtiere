// The year: born in spring, growing through summer and autumn, mating in winter, own young the next spring. Drives snow, leaves and colours.
import * as THREE from "three";
import { clamp, lerp, smooth, damp } from "./util.js";
import { shared, patch } from "./materials.js";

const DAYS = { spring: 2, summer: 2, autumn: 2, winter: 2 }; // days per season
export const NAMES = Object.keys(DAYS), YEAR = NAMES.reduce((a, n) => a + DAYS[n], 0);

/* day 1 is the first day of spring; clock 0..1.5 runs from morning to morning */
export function seasonOf(day) { let d = (day - 1) % YEAR; for (const name of NAMES) { if (d < DAYS[name]) return { name, day: d + 1, of: DAYS[name], year: Math.floor((day - 1) / YEAR) + 1 }; d -= DAYS[name]; } }

export class Season {
  constructor() { this.now = seasonOf(1); this.snow = this.leaves = null; }
  get cold() { return this.now.name === "winter"; }
  update(dt, day, clock, falling) { // falling: how hard it snows right now
    const s = (this.now = seasonOf(day)), t = (s.day - 1 + clamp(clock / 1.5)) / s.of; // 0..1 through the season
    const goal = { autumn: { leaves: 1 - 0.55 * smooth(0.35, 1, t), green: 0.55 * (1 - smooth(0, 0.4, t)), brown: 0.75 * smooth(0.3, 1, t), snow: 0 }, winter: { leaves: 0.05, green: 0, brown: 1, snow: 0.8 + 0.2 * falling }, spring: { leaves: 0.05 + 0.95 * smooth(0.05, 0.6, t), green: 1, brown: 0, snow: 0 }, summer: { leaves: 1, green: 0.8, brown: 0, snow: 0 } }[s.name];
    const first = this.snow == null, k = first ? 1 : damp(0.035, dt); this.snow = lerp(this.snow ?? 0, goal.snow, k * (goal.snow > this.snow ? 1 : 0.8)); this.leaves = lerp(this.leaves ?? 1, goal.leaves, k); this.green = lerp(this.green ?? 0, goal.green, k); this.brown = lerp(this.brown ?? 0, goal.brown, k);
    if (first) this.snow = goal.snow; shared.uSnow.value = this.snow; shared.uLeaves.value = this.leaves; shared.uGreen.value = this.green; shared.uBrown.value = this.brown; shared.uLitter.value = { autumn: 1, winter: 1, spring: 0.55, summer: 0.4 }[s.name]; shared.uBloom.value = s.name === "spring" ? smooth(0.02, 0.2, t) * smooth(1, 0.8, t) * (1 - this.snow) : 0;
  }
}

/* Leaves drop one by one: each has its own moment, given by its hue. */
export const shedding = (material, share = 1) => patch(material, "shed" + share, { uLeaves: shared.uLeaves }, {
  "vertex:common": (s) => `${s}\nuniform float uLeaves;`,
  "vertex:begin_vertex": (s) => `${s}\nif ( fract( aLeaf.x * 37.7 ) > mix( 1.0, uLeaves, ${share.toFixed(2)} ) ) transformed = vec3( 0.0, - 50.0, 0.0 );`,
});

/* Tracks in the snow: a ring of small dents that follow the paws. */
export class Tracks {
  constructor(scene, count = 700) {
    const g = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2); this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x5d7190, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.MultiplyBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -2 }), count);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.i = 0; this.count = count; const M = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, M); scene.add(this.mesh);
  }
  add(p, up, fwd, size = 1) { // the four prints of one bound: small front feet, large hind feet ahead of them
    const M = new THREE.Matrix4(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up), r = new THREE.Vector3().crossVectors(up, fwd).normalize(), S = new THREE.Vector3();
    for (const [x, z, w, l] of [[0.013, -0.02, 0.006, 0.008], [-0.013, -0.026, 0.006, 0.008], [0.024, 0.02, 0.008, 0.016], [-0.024, 0.026, 0.008, 0.016]]) {
      const at = p.clone().addScaledVector(r, x * size).addScaledVector(fwd, z * size).addScaledVector(up, 0.004); M.compose(at, new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(fwd.x, fwd.z)).multiply(q), S.set(w * size, 1, l * size)); this.mesh.setMatrixAt(this.i++ % this.count, M); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  update(snow) { this.mesh.visible = snow > 0.35; this.mesh.material.opacity = 0.85 * smooth(0.35, 0.7, snow); }
}
