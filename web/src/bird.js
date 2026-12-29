// How a crow gets about: it flies with momentum, brakes to land, perches on branches that give way, and walks on the ground.
import * as THREE from "three";
import { clamp, lerp, smooth, damp } from "./util.js";
import { dist, normal, height, water, solid, RADIUS } from "./world.js";
import { outOf } from "./bend.js";
import { inView } from "./wildlife.js";
import { Crow } from "./crow.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), a = V(), b = V(), n = V(), x = V(), z = V(), q = new THREE.Quaternion(), m = new THREE.Matrix4(), WEIGHT = 0.5, CEILING = 34; // kg, m above the ground
const angle = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/* The place on top of a branch; i may lie between two of its points. */
export function onBranch(bends, t, c, i, out = V()) {
  const k = clamp(Math.floor(i), 0, c.pts.length - 2), f = clamp(i - k), r = lerp(c.rad[k], c.rad[k + 1], f) * t.scale; outOf(t, a.copy(c.pts[k]).lerp(c.pts[k + 1], f), out); out.y += r;
  const at = { chain: c, limb: c.limb, sec: c.sec ?? -1, s: lerp(c.S[k], c.S[k + 1], f), u: c.U ? lerp(c.U[k], c.U[k + 1], f) : 0 }; out.y -= bends.drop(t, at); return { at, r, k };
}

export class Bird {
  /* w: { scene, trees, bends, camera, focus } */
  constructor(w, options) { this.w = w; this.body = new Crow(w.scene, options); this.pos = V(); this.vel = V(); this.dir = V(0, 0, 1); this.fwd = V(0, 0, 1); this.up = V(0, 1, 0); this.quat = new THREE.Quaternion(); this.speed = 0; this.turn = 0; this.mode = "perch"; this.spot = null; this.power = 0.5; this.glide = 0; this.flare = 0; this.dive = 0; this.hop = false; this.landed = 0; }
  get flying() { return this.mode === "air" || this.mode === "land"; }
  sits(spot) { this.leaveSpot(); this.mode = "perch"; this.spot = spot; this.pos.copy(spot.p); this.vel.set(0, 0, 0); this.speed = 0; if (spot.f) this.fwd.copy(spot.f); }
  leaveSpot(kick = 0) { if (this.perch) this.w.bends.release(this, kick); this.spot = null; }
  takeOff(to = this.fwd, v = 3.6) { if (this.flying) return; this.leaveSpot(2); this.mode = "air"; this.dir.copy(to).setY(0); if (this.dir.lengthSq() < 0.01) this.dir.copy(this.fwd); this.dir.normalize().setY(0.75).normalize(); this.speed = v; this.vel.copy(this.dir).multiplyScalar(v); this.power = 1; this.flare = 0; this.age = 0; }
  /* want: unit vector of the way it would like to go, v: speed */
  fly(dt, want, v, { power = 0.5, glide = 0, dive = 0, flare = 0, rate = 2.4, thick = 0.2, slip = false } = {}) {
    const { pos, dir } = this, was = Math.atan2(dir.x, dir.z); this.age = (this.age || 0) + dt; this.power = power; this.glide = glide; this.dive = dive; this.flare = flare; n.copy(want); n.y = clamp(n.y, -0.92, 0.62); const over = pos.y - height(pos.x, pos.z); if (over > CEILING) n.y = Math.min(n.y, -0.05); if (over < 0.8 && n.y < 0 && !slip) n.y *= clamp((over - 0.25) * 2);
    const far = Math.hypot(pos.x, pos.z); if (far > RADIUS - 4) { const k = (far - RADIUS + 4) * 0.25; n.x -= (pos.x / far) * k; n.z -= (pos.z / far) * k; } n.normalize();
    const open = dir.angleTo(n); if (open > 1e-4) { if (open > 3) n.applyAxisAngle(UP, 0.4).normalize(); dir.lerp(n, Math.min(1, (rate * clamp(open * 2.2, 0.25, 1) * dt) / open)).normalize(); }
    this.speed += (v - this.speed) * damp(v > this.speed ? 1.6 : 1.1, dt) - dir.y * 3.2 * dt; this.speed = clamp(this.speed, 1.6, 15); this.vel.copy(dir).multiplyScalar(this.speed);
    const steps = Math.max(1, Math.ceil((this.speed * dt) / 0.08)); for (let i = 0; i < steps; i++) { pos.addScaledVector(this.vel, dt / steps); const d = dist(pos.x, pos.y + 0.06, pos.z); if (d < thick) { normal(pos.x, pos.y + 0.06, pos.z, b); pos.addScaledVector(b, Math.min(thick - d, 0.05)); const into = dir.dot(b); if (into < 0) { dir.addScaledVector(b, -into * 0.35).normalize(); this.speed *= 1 + into * 0.05; this.vel.copy(dir).multiplyScalar(this.speed); } } }
    this.turn += (clamp(angle(was, Math.atan2(dir.x, dir.z)) / Math.max(dt, 1e-3), -4, 4) - this.turn) * damp(7, dt); this.fwd.copy(dir);
  }
  /* Finds its own way: straight to the goal, around whatever is in between. */
  go(dt, goal, v, o = {}) {
    x.copy(goal).sub(this.pos); const d = x.length(); if (d > 7 && !o.direct) x.y += Math.min(3, d * 0.16); x.normalize(); if (!o.blind) for (const l of [0.7, 1.5, 2.6]) { if (l > d - 0.4) break; const px = this.pos.x + this.dir.x * l, py = this.pos.y + this.dir.y * l, pz = this.pos.z + this.dir.z * l, e = dist(px, py, pz); if (e < 0.48) { normal(px, py, pz, z); x.addScaledVector(z, (0.8 - e) * 2 / (0.6 + l * 0.5)); } }
    this.fly(dt, x.normalize(), v, { power: 0.45, rate: 3.2, ...o }); return d;
  }
  land(spot, then) { if (this.mode === "land") return; this.leaveSpot(); const d = this.pos.distanceTo(spot.p); this.to = spot; this.then = then; this.mode = "land"; this.lt = 0; this.lT = clamp(d / 4.2 + 0.3, 0.5, 2.6); this.from = this.pos.clone(); this.v0 = this.vel.clone().clampLength(0, 7); this.v1 = spot.p.clone().sub(this.pos).setY(0).normalize().multiplyScalar(1.1).setY(spot.kind === "ground" ? -0.5 : 0.9); }
  landing(dt) { // a curve that ends slowly, from a little below when it aims for a branch
    this.lt += dt; const s = this.to, k = clamp(this.lt / this.lT), T = this.lT, k2 = k * k, k3 = k2 * k; if (s.kind === "limb") onBranch(this.w.bends, s.t, s.c, s.i, s.p); a.copy(this.pos); this.pos.copy(this.from).multiplyScalar(2 * k3 - 3 * k2 + 1).addScaledVector(this.v0, (k3 - 2 * k2 + k) * T).addScaledVector(s.p, 3 * k2 - 2 * k3).addScaledVector(this.v1, (k3 - k2) * T); const g = height(this.pos.x, this.pos.z); if (this.pos.y < g) this.pos.y = g;
    this.vel.copy(this.pos).sub(a).divideScalar(Math.max(dt, 1e-3)); this.speed = Math.min(12, this.vel.length()); this.flare = smooth(0.35, 0.75, k); this.power = 0.7; this.glide = smooth(0.1, 0.3, k) * smooth(0.55, 0.4, k); this.dive = 0; this.turn *= Math.exp(-5 * dt); b.copy(this.vel).setY(this.vel.y * (1 - this.flare)); if (Math.hypot(b.x, b.z) > 0.2) this.fwd.lerp(b.normalize(), damp(8, dt)).normalize(); this.dir.copy(this.fwd);
    if (k >= 1) { const then = this.then; this.then = null; this.landed = 1; const f = s.f; this.sits({ ...s, f: null }); if (s.kind === "ground") { this.mode = "ground"; this.spot = null; } this.fwd.setY(0).normalize(); if (f) this.face = f.clone(); then?.(); }
  }
  /* flat: direction on the ground, 0..1 long */
  walk(dt, flat, speed, hop = false) {
    const p = this.pos, l = Math.min(1, flat.length()), goal = l * speed; this.hop = hop; this.speed += (goal - this.speed) * damp(9, dt); this.turnTo(dt, flat, 7); a.copy(this.fwd).setY(0).normalize(); const nx = p.x + a.x * this.speed * dt, nz = p.z + a.z * this.speed * dt; if (water(nx, nz) - height(nx, nz) < 0.05 && Math.hypot(nx, nz) < RADIUS - 2) { p.x = nx; p.z = nz; } else this.speed = 0;
    const d = solid(p.x, p.y + 0.12, p.z); if (d < 0.1) { const e = 0.02, gx = solid(p.x + e, p.y + 0.12, p.z) - solid(p.x - e, p.y + 0.12, p.z), gz = solid(p.x, p.y + 0.12, p.z + e) - solid(p.x, p.y + 0.12, p.z - e), g = Math.hypot(gx, gz) || 1; p.x += (gx / g) * (0.1 - d); p.z += (gz / g) * (0.1 - d); } p.y += (height(p.x, p.z) - p.y) * damp(20, dt); this.vel.copy(a).multiplyScalar(this.speed);
  }
  turnTo(dt, d, rate = 6) { if (Math.hypot(d.x, d.z) < 0.05) return; const y = Math.atan2(this.fwd.x, this.fwd.z), w = y + angle(y, Math.atan2(d.x, d.z)) * damp(rate, dt); this.fwd.set(Math.sin(w), 0, Math.cos(w)); }
  /* On a branch: across it at rest, along it when it moves. */
  hold(dt, flat = null) {
    const s = this.spot; if (!s) return; if (s.kind === "limb") { const { c, t } = s, e = onBranch(this.w.bends, t, c, s.i, s.p), k = e.k; outOf(t, c.pts[k], a); outOf(t, c.pts[k + 1], b); const long = b.sub(a).length(); b.divideScalar(long); const along = flat ? flat.x * b.x + flat.z * b.z : 0; this.speed += (Math.abs(along) * 0.45 - this.speed) * damp(9, dt); this.hop = true;
      if (Math.abs(along) > 0.2) { const i = s.i + (Math.sign(along) * this.speed * dt) / long, r = onBranch(this.w.bends, t, c, clamp(i, 1, c.pts.length - 1.05), V()).r; if (i > 0.9 && i < c.pts.length - 1.05 && r > 0.007) s.i = i; this.turnTo(dt, flat, 7); } else if (!this.face) { z.set(b.z, 0, -b.x); if (z.dot(this.fwd) < 0) z.negate(); this.turnTo(dt, z, 4); }
      this.w.bends.press(this, t, e.at, WEIGHT, this.landed * 1.6); }
    else { this.speed *= Math.exp(-8 * dt); if (flat && flat.lengthSq() > 0.05) this.turnTo(dt, flat, 5); }
    if (this.face) { this.turnTo(dt, this.face, 7); if (Math.abs(angle(Math.atan2(this.fwd.x, this.fwd.z), Math.atan2(this.face.x, this.face.z))) < 0.05) this.face = null; } this.landed = 0; this.pos.lerp(s.p, damp(26, dt)); this.vel.set(0, 0, 0);
  }
  show(dt, ex = {}) {
    const f = a.copy(this.fwd); if (this.mode === "air") f.y *= 0.75; else f.y *= 0.2; f.normalize(); x.crossVectors(UP, f).normalize(); this.up.crossVectors(f, x).normalize(); q.setFromRotationMatrix(m.makeBasis(x, this.up, f)); this.quat.slerp(q, damp(this.flying ? 12 : 16, dt)); const far = this.pos.distanceTo(this.w.focus), seen = far < 55 && inView(this.w, this.pos, far); this.body.root.visible = seen; this.shown = seen; if (!seen) { this.body.flapped = this.body.stepped = false; return; } this.body.detail(far < 9 ? 1 : 0);
    this.body.update(dt, { pos: this.pos, quat: this.quat, speed: this.speed, fly: this.flying, power: this.power, glide: this.glide, flare: this.flare, dive: this.dive, turn: this.turn, hop: this.hop, grip: this.mode === "perch" ? 1 : 0, ...ex });
  }
}
