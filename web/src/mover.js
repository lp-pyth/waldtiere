// Movement over any surface of the distance field: ground, trunks, branches (also upside down), and through the air.
import * as THREE from "three";
import { clamp, damp, lerp, smooth } from "./util.js";
import { dist, normal, hit, height, RADIUS } from "./world.js";
import { throwTo } from "./leap.js";

const Y = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), q = new THREE.Quaternion(), a = new THREE.Vector3(), m = new THREE.Matrix4(), old = new THREE.Vector3(), wish = new THREE.Vector3(), t = new THREE.Vector3(), r = new THREE.Vector3();

export class Mover {
  constructor(x, z) {
    this.pos = new THREE.Vector3(x, height(x, z), z); this.up = Y.clone(); this.fwd = new THREE.Vector3(0, 0, 1); this.vel = new THREE.Vector3();
    this.viewUp = Y.clone(); this.quat = new THREE.Quaternion(); this.grounded = true; this.hold = 0; this.turn = 0; this.speed = 0; this.surface = "ground"; this.fall = 0; this.landed = 0; this.steer = 0; this.side = 0; this.leap = null; this.at = null;
  }
  /* Turns a horizontal direction into one along the surface: "towards the trunk" becomes "up the trunk". */
  along(flat, out) { q.setFromUnitVectors(Y, this.up.y < -0.999 ? a.set(0.02, -0.9998, 0) : this.up); return out.copy(flat).applyQuaternion(q); }

  climb(input, out, dt) {
    const k = smooth(0.8, 0.45, this.up.y) * smooth(-0.8, -0.45, this.up.y); if (k <= 0) { this.steer = 0; return; }
    t.copy(Y).addScaledVector(this.up, -this.up.y).normalize(); r.crossVectors(t, this.up);
    // a limb ahead? drift around it the shorter way
    let want = 0;
    if (input.y > 0 && !input.x) {
      const p = this.pos, u = this.up, probe = (x, y) => dist(p.x + u.x * 0.05 + t.x * y + r.x * x, p.y + u.y * 0.05 + t.y * y + r.y * x, p.z + u.z * 0.05 + t.z * y + r.z * x);
      if (Math.min(probe(0, 0.18), probe(0, 0.4)) < 0.015) { if (!this.side) this.side = [0.08, 0.16, 0.24, 0.34, 0.46].flatMap((x) => [x, -x]).find((x) => Math.min(probe(x, 0.18), probe(x, 0.38)) > 0.02) < 0 ? -1 : 1; want = this.side; } else this.side = 0;
    }
    if (!want && this.door && input.y > 0 && !input.x) { n.copy(this.door).sub(this.pos); const side = n.dot(r); if (n.y > 0.1 && n.y < 1.3 && Math.abs(side) < 0.4 && n.dot(this.up) > -0.25) want = clamp(side * 4, -0.7, 0.7); } // the nest entrance draws a climber in
    this.steer += (want - this.steer) * damp(6, dt);
    n.copy(t).multiplyScalar(input.y).addScaledVector(r, input.x + this.steer); if (n.lengthSq() > 1) n.normalize();
    out.lerp(n, k);
  }

  jump(power) {
    if (!this.grounded) return false;
    const wall = this.up.y < 0.5;
    this.vel.addScaledVector(this.up, wall ? power * 0.8 : power * 0.55).addScaledVector(Y, this.up.y < -0.3 ? 0 : wall ? power * 0.5 : power * 0.5);
    this.grounded = false; this.hold = 0.13; this.fall = 0; return true;
  }
  /* On a thin branch: run along it, stay on top of it, and sit lengthwise. `at` comes from the game, one frame old. */
  balance(out) {
    const at = this.at; this.roll = 0; if (!at || at.limb < 0 || at.r > 0.09 || Math.abs(at.dy) > 0.88) return; const k = smooth(0.09, 0.035, at.r);
    r.set(at.dx, at.dy, at.dz); const len = out.length(), side = out.dot(r); if (len > 0.01) { t.copy(out).addScaledVector(r, -side); out.addScaledVector(t, -k); if (Math.abs(side) > 0.25 * len && out.lengthSq() > 1e-4) out.setLength(lerp(out.length(), len, k)); }
    t.copy(Y).addScaledVector(r, -at.dy).normalize(); t.addScaledVector(this.up, -t.dot(this.up)); this.roll = k * at.r * 9; this.top = (this.top ??= new THREE.Vector3()).copy(t);
    if (len < 0.05) { const s = this.fwd.dot(r) < 0 ? -1 : 1; this.fwd.addScaledVector(r, s * 0.06 * k); }
  }
  /* The end of a branch or trunk stops a squirrel, unless there is something to step onto. */
  halt() {
    const at = this.at; if (!at || !(at.left < 0.5)) return; r.set(at.dx, at.dy, at.dz); const v = this.vel.dot(r), cap = Math.max(0, at.left - 0.03) * 8; if (v <= cap) return;
    const far = at.left + 0.1; if (dist(this.pos.x + r.x * far, this.pos.y + r.y * far, this.pos.z + r.z * far) > 0.05) this.vel.addScaledVector(r, cap - v);
  }
  /* Lets go and drops, a little to the side. */
  drop() { const s = Math.random() * 6.28; this.vel.copy(this.up).multiplyScalar(1).add(a.set(Math.cos(s) * 1.3, 0.5, Math.sin(s) * 1.3)); this.grounded = false; this.hold = 0.4; this.fall = 0; this.stuck = 0; }
  /* Counts the seconds it has been running without getting anywhere. */
  progress(dt, push) { this.mark ??= this.pos.clone(); if (push < 0.3 || this.mark.distanceTo(this.pos) > 0.6) { this.mark.copy(this.pos); this.stuck = 0; } else this.stuck = (this.stuck || 0) + dt; }
  /* A leap to a chosen spot. The flight is corrected gently, as long as the player does not pull away. */
  launch(found) {
    if (!this.grounded) return false; a.copy(this.vel).addScaledVector(Y, 2.2); this.vel.copy(a.lerp(found.v, found.pull));
    this.grounded = false; this.hold = 0.12; this.fall = 0; this.leap = { to: found.to.clone(), t: found.t, tree: found.tree }; return true;
  }
  /* input {x, y}: on steep bark, y means straight up the trunk and x around it, whatever the camera angle. */
  step(dt, flat, speed, input) {
    this.landed = 0; this.hold -= dt; old.copy(this.fwd);
    const edge = Math.hypot(this.pos.x, this.pos.z); // gently turn back at the edge of the forest
    wish.copy(flat); if (edge > RADIUS && wish.x * this.pos.x + wish.z * this.pos.z > 0) { const k = (wish.x * this.pos.x + wish.z * this.pos.z) / (edge * edge); wish.x -= this.pos.x * k * 1.2; wish.z -= this.pos.z * k * 1.2; }
    const push = Math.min(1, wish.length()); this.progress(dt, push);
    if (this.grounded && this.up.y < -0.3 && !this.at && this.surface !== "tree") { this.vel.copy(this.up).multiplyScalar(0.6); this.grounded = false; this.hold = 0.3; } // no running round and round logs and stones
    if (this.grounded) {
      this.along(wish, a); if (input) this.climb(input, a, dt); this.balance(a); const target = a.multiplyScalar(speed);
      this.vel.lerp(target, damp(push > 0.05 ? 10 : 14, dt)); this.halt();
      const s = this.vel.length(), steps = Math.max(1, Math.ceil((s * dt) / 0.02));
      for (let i = 0; i < steps && this.grounded; i++) {
        this.pos.addScaledVector(this.vel, dt / steps); if (this.roll) this.pos.addScaledVector(this.top, (this.roll * dt) / steps);
        let d = dist(this.pos.x, this.pos.y, this.pos.z);
        if (d > 0.09) { this.grounded = false; this.hold = 0.05; break; }
        for (let k = 0; k < 3; k++) { normal(this.pos.x, this.pos.y, this.pos.z, n); this.pos.addScaledVector(n, -clamp(d, -0.05, 0.05)); d = dist(this.pos.x, this.pos.y, this.pos.z); if (Math.abs(d) < 0.0008) break; }
        this.surface = hit.kind; this.collider = hit.collider;
        a.copy(this.up).lerp(n, steps > 1 ? 0.5 : 0.4).normalize(); // follow the surface, carrying velocity and heading along
        if (a.lengthSq() > 0.5) { q.setFromUnitVectors(this.up, a); this.vel.applyQuaternion(q); this.fwd.applyQuaternion(q); this.up.copy(a); }
        this.vel.addScaledVector(this.up, -this.vel.dot(this.up));
      }
      if (this.vel.length() > 0.06) this.fwd.lerp(a.copy(this.vel).normalize(), damp(13, dt));
      this.fall = 0;
    } else {
      this.fall += dt; this.vel.y -= 9.81 * dt; const goal = this.leap;
      if (goal && (goal.t -= dt) > 0.05) { a.copy(goal.to).sub(this.pos); if (push > 0.5 && a.x * wish.x + a.z * wish.z < -0.2 * Math.hypot(a.x, a.z)) this.leap = null; else this.vel.add(throwTo(this.pos, goal.to, goal.t, a).sub(this.vel).clampLength(0, 11 * dt)); }
      else { if (goal && goal.t < -0.25) this.leap = null; this.vel.addScaledVector(wish, (goal ? 0.6 : 3.4) * dt).multiplyScalar(1 - 0.12 * dt); }
      if (this.fall > 0.45 && this.vel.y < -3) this.vel.y += (this.vel.y * this.vel.y * 0.1) * dt; // limbs and tail spread out slow a long fall
      const steps = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.02));
      let d = 1;
      for (let i = 0; i < steps; i++) {
        this.pos.addScaledVector(this.vel, dt / steps); d = dist(this.pos.x, this.pos.y, this.pos.z);
        if (d < 0.3) {
          normal(this.pos.x, this.pos.y, this.pos.z, n);
          if (d < 0.1 && this.hold < 0) this.vel.addScaledVector(n, ((this.leap ? -16 : -8) * dt) / steps); // reach for nearby bark
          if (d < 0.008 && (this.hold < 0 || this.vel.dot(n) < 0)) {
            const impact = Math.max(0, -this.vel.dot(n));
            this.surface = hit.kind; this.collider = hit.collider; this.pos.addScaledVector(n, -d); this.vel.addScaledVector(n, -this.vel.dot(n)); this.vel.clampLength(0, 4.4); if (this.leap) { this.vel.multiplyScalar(0.3); this.leap = null; }
            this.grounded = true; this.up.copy(n); this.landed = impact; break;
          }
        }
      }
      if (!this.grounded) { a.copy(Y); if (d < 0.3) a.lerp(n, clamp(1.1 - d * 3.6)); this.up.lerp(a.normalize(), damp(this.up.y < 0.3 ? 14 : 8, dt)).normalize(); a.copy(this.vel).setY(this.vel.y * 0.45); if (a.length() > 0.4) this.fwd.lerp(a.normalize(), damp(6, dt)); }
      if (this.pos.y < height(this.pos.x, this.pos.z) - 0.5) { this.pos.y = height(this.pos.x, this.pos.z); this.grounded = true; }
    }
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)); if (this.fwd.lengthSq() < 1e-4) this.fwd.crossVectors(this.up, a.set(1, 0, 0.01)); this.fwd.normalize();
    this.turn += (clamp(a.crossVectors(old, this.fwd).dot(this.up) / Math.max(dt, 1e-3), -8, 8) - this.turn) * damp(10, dt);
    this.speed = this.grounded ? this.vel.length() : this.vel.length() * 0.6;
    this.viewUp.lerp(this.up, damp(this.grounded ? 16 : 10, dt)).normalize();
    const x = a.crossVectors(this.viewUp, this.fwd).normalize(), z = n.crossVectors(x, this.viewUp);
    this.quat.slerp(q.setFromRotationMatrix(m.makeBasis(x, this.viewUp, z)), damp(24, dt));
  }
}
