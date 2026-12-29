// Walking, running, swimming and hopping on four legs: the body goes where it points and leans with the ground.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { height, solid, water, ice, hit, streamDist, mudAt, RADIUS } from "./world.js";

const m = new THREE.Matrix4(), x = new THREE.Vector3(), z = new THREE.Vector3(), q = new THREE.Quaternion(), turnTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class Walker {
  constructor(px, pz, size = 1, yaw = 0) { this.pos = new THREE.Vector3(px, height(px, pz), pz); this.size = size; this.yaw = yaw; this.fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)); this.up = new THREE.Vector3(0, 1, 0); this.quat = new THREE.Quaternion(); this.shove = new THREE.Vector3(); this.speed = 0; this.vy = 0; this.turn = 0; this.grounded = true; this.landed = 0; this.surface = "ground"; }
  floor(px, pz) { const h = height(px, pz), w = water(px, pz); this.swim = !ice.hard && w - 0.42 * this.size > h; return this.swim ? w - 0.42 * this.size : ice.hard ? Math.max(h, w) : h; }
  jump() { if (!this.grounded || this.swim) return false; this.vy = 1.9 + 1.5 * this.size; this.grounded = false; return true; }
  /* wish: direction on the ground, its length 0..1 scales the speed */
  step(dt, wish, speed) {
    const { pos, size: s } = this, push = Math.min(1, wish.length()), was = this.yaw; this.landed = 0;
    if (push > 0.02) this.yaw += turnTo(this.yaw, Math.atan2(wish.x, wish.z)) * damp((this.grounded ? 5.2 : 1.5) * (1.35 - 0.45 * s), dt);
    const ahead = push > 0.02 ? Math.cos(turnTo(this.yaw, Math.atan2(wish.x, wish.z))) : 1, goal = push * speed * clamp(0.35 + 0.65 * ahead, 0.15, 1) * (this.swim ? 0.55 : 1); this.speed += (goal - this.speed) * damp(goal > this.speed ? 4.5 : 7, dt);
    this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); pos.addScaledVector(this.fwd, this.speed * dt).addScaledVector(this.shove, dt); this.shove.multiplyScalar(Math.exp(-5 * dt));
    const y = pos.y + 0.36 * s, r = 0.19 * s; let blocked = 0; // two spheres, at the shoulders and at the hips, slide along trees and rocks
    for (const o of [0.42, 0, -0.32]) for (let k = 0; k < 2; k++) { const a = pos.x + this.fwd.x * o * s, b = pos.z + this.fwd.z * o * s, d = solid(a, y, b); if (d >= r) break; const e = 0.02, gx = solid(a + e, y, b) - solid(a - e, y, b), gz = solid(a, y, b + e) - solid(a, y, b - e), l = Math.hypot(gx, gz) || 1; pos.x += (gx / l) * (r - d); pos.z += (gz / l) * (r - d); blocked = Math.max(blocked, -(gx * this.fwd.x + gz * this.fwd.z) / l); if (o > 0 && push > 0.02) this.yaw += Math.sign(this.fwd.x * gz - this.fwd.z * gx || 1) * -1.6 * dt * blocked; }
    if (blocked > 0.5) this.speed *= Math.exp(-6 * dt); const edge = Math.hypot(pos.x, pos.z); if (edge > RADIUS) { pos.x *= RADIUS / edge; pos.z *= RADIUS / edge; }
    const l = 0.33 * s, w = 0.13 * s, f = this.floor(pos.x + this.fwd.x * l, pos.z + this.fwd.z * l), b = this.floor(pos.x - this.fwd.x * l, pos.z - this.fwd.z * l), L = this.floor(pos.x + this.fwd.z * w, pos.z - this.fwd.x * w), R = this.floor(pos.x - this.fwd.z * w, pos.z + this.fwd.x * w), ground = (f + b) / 2;
    if (this.grounded) { pos.y += (ground - pos.y) * damp(18, dt); if (pos.y > ground + 0.25 * s) this.grounded = false; this.vy = 0; } else { this.vy -= 9.81 * dt; pos.y += this.vy * dt; if (pos.y <= ground && this.vy <= 0) { this.landed = -this.vy; this.grounded = true; pos.y = ground; } }
    z.set(this.fwd.x * 2 * l, clamp(f - b, -1.2 * l, 1.2 * l), this.fwd.z * 2 * l); x.set(this.fwd.z * 2 * w, clamp(L - R, -w, w) * 0.6, -this.fwd.x * 2 * w); const n = z.clone().cross(x).normalize(); if (!this.grounded) n.set(0, 1, 0); this.up.lerp(n, damp(9, dt)).normalize();
    x.crossVectors(this.up, this.fwd).normalize(); z.crossVectors(x, this.up); this.quat.slerp(q.setFromRotationMatrix(m.makeBasis(x, this.up, z)), damp(20, dt));
    this.turn += (clamp(turnTo(was, this.yaw) / Math.max(dt, 1e-3), -5, 5) - this.turn) * damp(8, dt);
    const near = solid(pos.x, pos.y + 0.02, pos.z, 0.06); this.surface = this.swim || (streamDist(pos.x, pos.z) < 1.1 && !ice.hard) ? "water" : near < 0.03 && hit.collider ? hit.collider.kind : mudAt(pos.x, pos.z) > 0.4 ? "mud" : "ground";
  }
  /* world point in front of the feet, where the snout reaches the ground */
  ahead(k = 0.78) { return new THREE.Vector3(this.pos.x + this.fwd.x * k * this.size, 0, this.pos.z + this.fwd.z * k * this.size); }
}
/* Animals do not walk through each other. */
export function separate(list) { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], b = list[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 0.01, r = 0.3 * (a.size + b.size); if (d >= r || Math.abs(a.pos.y - b.pos.y) > 0.5) continue; const k = ((r - d) / d) * 0.35, w = b.size / (a.size + b.size); a.pos.x -= dx * k * w; a.pos.z -= dz * k * w; b.pos.x += dx * k * (1 - w); b.pos.z += dz * k * (1 - w); } }
