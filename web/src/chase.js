// The camera behind a small animal, shared by marten, caterpillar and butterfly.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { dist, normal } from "./world.js";
import { shared } from "./materials.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), dir = V(), eye = V(), aim = V();
export const newCam = (dist) => ({ yaw: 0.5, pitch: 0.24, dist, cur: dist, target: V(0, 1e3, 0), last: -9 });

/* o: { up: direction and height above the animal to look at, follow: yaw to drift to or null, pitch, rate, clear: radius kept free of leaves, gap, fov } */
export function chase(cam, camera, look, pos, dt, o) {
  if (o.follow != null) { const d = Math.atan2(Math.sin(o.follow - cam.yaw), Math.cos(o.follow - cam.yaw)); if (Math.abs(d) < 2.5) cam.yaw += d * damp(o.rate ?? 0.9, dt); if (o.pitch != null) cam.pitch += (o.pitch - cam.pitch) * damp(0.8, dt); }
  aim.copy(pos).add(o.up); if (cam.target.distanceTo(aim) > 3) cam.target.copy(aim); cam.target.lerp(aim, damp(o.stiff ?? 14, dt)); const gap = o.gap ?? 0.035;
  dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  let t = gap; while (t < cam.dist) { const d = dist(cam.target.x + dir.x * t, cam.target.y + dir.y * t, cam.target.z + dir.z * t); if (d < gap) break; t += Math.max(gap * 0.4, (d - gap * 0.8) * 0.8); }
  t = clamp(t, Math.min(cam.dist, gap * 3), cam.dist); cam.cur += (t - cam.cur) * damp(t < cam.cur ? 30 : 4, dt); eye.copy(cam.target).addScaledVector(dir, cam.cur);
  const free = dist(eye.x, eye.y, eye.z); if (free < gap) { normal(eye.x, eye.y, eye.z, dir); eye.addScaledVector(dir, gap - free); }
  camera.position.copy(eye); camera.lookAt(cam.target); const fov = o.fov ?? 52; if (Math.abs(fov - camera.fov) > 0.05) { camera.fov += (fov - camera.fov) * damp(4, dt); camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld(); shared.uSubject.value.copy(pos).applyMatrix4(camera.matrixWorldInverse); shared.uClear.value = o.clear ?? 0.1; look.focus = Math.max(0.05, camera.position.distanceTo(pos));
}
export const turnCam = (cam, dx, dy, time, lo = -1.25, hi = 1.35) => { cam.yaw -= dx * 0.0024; cam.pitch = clamp(cam.pitch + dy * 0.0021, lo, hi); if (Math.abs(dx) + Math.abs(dy) > 1) cam.last = time; };
