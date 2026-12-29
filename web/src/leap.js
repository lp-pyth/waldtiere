// Finds a branch or trunk worth jumping to: close to the wanted direction, within reach, with a free flight path.
import * as THREE from "three";
import { dist } from "./world.js";
import { clamp, smooth } from "./util.js";

const G = 9.81, REACH = 5.3; // m/s a squirrel can push off with, good for about 2.8 m on the level
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), p = new THREE.Vector3(), d = new THREE.Vector3();

/* Launch velocity that passes through `to` after t seconds. */
export const throwTo = (from, to, t, out) => out.copy(to).sub(from).divideScalar(t).setY((to.y - from.y) / t + (G * t) / 2);

export function findLanding(me, want, trees, strict = 0.8) {
  const from = me.pos, found = [];
  for (const tree of trees) {
    const c = tree.collider; if (!c || Math.hypot(tree.x - from.x, tree.z - from.z) > c.r + 2.5) continue;
    const { skel, scale } = c, [lx, ly, lz] = c.local(from.x, from.y, from.z), cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), S = skel.seg, max = 3.2 / scale;
    for (let i = 0; i < skel.of.length; i++) {
      const o = i * 9, x = S[o] + S[o + 3] * 0.5 - lx, hang = c.bent?.get(i), y = S[o + 1] + S[o + 4] * 0.5 - ly - (hang ? (hang[0] + hang[1]) / 2 : 0), z = S[o + 2] + S[o + 5] * 0.5 - lz; if (Math.abs(x) > max || Math.abs(z) > max || y > 1.4 || y < -2.4) continue;
      const { c: h } = skel.of[i], trunk = h.level === 0; if (h.level === 1 && h.limb < 0) continue; // no roots
      const r = (S[o + 6] + S[o + 7] * 0.5) * scale; d.set((x * cs + z * sn) * scale, y * scale, (-x * sn + z * cs) * scale);
      if (trunk) { const k = Math.hypot(d.x, d.z); if (k < r + 0.3) continue; d.x *= (k - r) / k; d.z *= (k - r) / k; } else if (Math.abs(S[o + 4]) > 0.85 * Math.hypot(S[o + 3], S[o + 4], S[o + 5])) continue; else d.y += r;
      const flat = Math.hypot(d.x, d.z), len = d.length(); if (flat < 0.4 || len < 0.55) continue;
      if (me.at && me.tree === tree && h.limb === me.at.limb && len < 1.1) continue; // somewhere new
      const cos = d.dot(want) / len; if (cos < strict) continue;
      const t = Math.sqrt((2 * len) / G) * 0.93, v = Math.hypot(flat / t, d.y / t + (G * t) / 2); if (v > REACH) continue;
      found.push({ to: d.clone().add(from), t, cos, tree, score: cos * 5 - Math.abs(len - 1.5) * 0.3 + Math.min(r, 0.03) * 18 - (trunk ? 0.35 : 0) + (d.y > -0.6 ? 0.15 : 0) });
    }
  }
  found.sort((a, b) => b.score - a.score); const v = new THREE.Vector3();
  for (const f of found.slice(0, 24)) { // is the way free?
    throwTo(from, f.to, f.t, v); if (v.dot(me.up) < 0.25) continue; let free = true;
    for (let k = 1; k <= 9 && free; k++) { const t = f.t * (0.12 + k * 0.082); p.copy(from).addScaledVector(v, t).addScaledVector(me.up, 0.012); p.y -= (G * t * t) / 2; if (dist(p.x, p.y, p.z) < 0.035) free = false; }
    if (free) return { ...f, v, pull: smooth(strict, Math.min(0.94, strict + 0.1), f.cos) };
  }
  return null;
}

/* A jump of the player: to the branch they are aiming at, or free. */
export function aimedLeap({ me, cam, camera, trees, flat, ix, iy, sprint, power = 1 }) {
  const want = V();
  const wall = me.up.y < 0.5, look3 = camera.getWorldDirection(V()), outward = look3.dot(me.up) > 0.25; let strict = 0.78;
  if (flat.lengthSq() < 0.01) flat.copy(me.fwd).setY(0).normalize();
  if (wall && !outward) { // facing the trunk: W springs up along it, A and D to the sides, S and nothing push away from it
    const up = V(0, 1, 0).addScaledVector(me.up, -me.up.y).normalize(), right = V().crossVectors(up, me.up);
    if (iy > 0 && !ix) { me.vel.copy(up).multiplyScalar(sprint ? 3.6 : 3).addScaledVector(me.up, 0.55); me.grounded = false; me.hold = 0.1; me.fall = 0; return true; }
    want.copy(me.up).multiplyScalar(ix ? 0.75 : 1).addScaledVector(right, ix); strict = 0.62;
  } else { want.copy(iy || ix ? flat : look3).setY(clamp(0.18 - (cam.pitch - 0.24) * 1.15, -0.7, 0.9)); if (me.surface === "ground") strict = 0.9; }
  const found = findLanding(me, want.normalize(), trees, strict); return found ? me.launch(found) : me.jump((sprint ? 4.1 : 3.4) * power);
}
