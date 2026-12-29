// Photo mode: time stands still, the camera flies free, a click saves the picture.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { dist } from "./world.js";

export class Photo {
  constructor(camera, canvas) { Object.assign(this, { camera, canvas, on: false, yaw: 0, pitch: 0, fov: 40, shoot: false }); this.at = new THREE.Vector3(); this.v = new THREE.Vector3(); this.d = new THREE.Vector3(); }
  start() { const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, "YXZ"); this.at.copy(this.camera.position); this.yaw = e.y; this.pitch = e.x; this.fov = this.camera.fov; this.v.set(0, 0, 0); this.on = true; document.body.classList.add("photo"); }
  stop() { this.on = false; document.body.classList.remove("photo"); }
  turn(x, y) { const k = this.fov / 52; this.yaw -= x * 0.002 * k; this.pitch = clamp(this.pitch - y * 0.002 * k, -1.5, 1.5); }
  zoom(d) { this.fov = clamp(this.fov * Math.exp(d * 0.0008), 10, 85); }
  update(dt, keys) { // returns the distance to focus on
    const { camera: c, at, v, d } = this, K = (...k) => k.some((x) => keys.has(x)), speed = K("ShiftLeft", "ShiftRight") ? 3 : 0.8;
    c.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, "YXZ")); d.set((K("KeyD", "ArrowRight") ? 1 : 0) - (K("KeyA", "ArrowLeft") ? 1 : 0), (K("KeyE", "Space") ? 1 : 0) - (K("KeyQ") ? 1 : 0), (K("KeyS", "ArrowDown") ? 1 : 0) - (K("KeyW", "ArrowUp") ? 1 : 0)).applyQuaternion(c.quaternion).multiplyScalar(speed);
    v.lerp(d, damp(7, dt)); d.copy(at).addScaledVector(v, dt); if (dist(d.x, d.y, d.z) > 0.05) at.copy(d); else v.set(0, 0, 0);
    c.position.copy(at); if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
    c.getWorldDirection(d); let t = 0.12; for (let i = 0; i < 60 && t < 30; i++) { const e = dist(at.x + d.x * t, at.y + d.y * t, at.z + d.z * t); if (e < 0.004) break; t += Math.max(0.006, e * 0.85); } return t;
  }
  /* call right after rendering */
  save() { if (!this.shoot) return false; this.shoot = false; this.canvas.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `waldtiere-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, "image/png"); return true; }
}
