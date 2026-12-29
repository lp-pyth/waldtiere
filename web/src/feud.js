// A squirrel after the eggs of the crows. It climbs on the far side of the trunk, waits for its chance, grabs an egg and runs;
// a crow that swoops at it drives it around the trunk, and after a few blows it loses its nerve.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { dist, height, solid } from "./world.js";
import { Walker, surfaceAt, DARK } from "./wildlife.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), a = V(), NERVE = 3, turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/* Is there wood between the two? */
export const exposed = (from, to) => { const d = from.distanceTo(to); for (let k = 0.14; k < d - 0.1; k += 0.12) if (dist(to.x + ((from.x - to.x) * k) / d, to.y + ((from.y - to.y) * k) / d, to.z + ((from.z - to.z) * k) / d) < 0.02) return false; return true; };

export class Thief {
  /* w: { scene, camera, focus, audio, nest (with tree and a, the angle of the nest seen from the trunk), birds(), eggs(), sitting(), take(), say, egg: mesh of an egg } */
  constructor(w) { this.w = w; this.b = new Walker(w, { shells: 14, look: DARK }, 1); this.b.c.root.visible = false; this.state = "away"; this.t = 50; this.pos = this.b.pos; this.egg = w.egg(); this.egg.visible = false; w.scene.add(this.egg); }
  get active() { return this.state !== "away"; }
  get aloft() { return ["climb", "lurk", "grab"].includes(this.state); }
  get atNest() { return this.state === "grab" && this.rim > 0.7; }
  come() { const { nest } = this.w, t = nest.tree, k = Math.random() * 6.283; Object.assign(this, { state: "come", t: 0, hits: 0, safe: 0, loot: false, y: t.y + 0.3, a: k, rim: 0, side: Math.random() < 0.5 ? 1 : -1, age: 0, lunge: 0 }); for (let d = 9; d > 2; d -= 0.5) { this.pos.set(t.x + Math.cos(k) * d, 0, t.z + Math.sin(k) * d); if (solid(this.pos.x, height(this.pos.x, this.pos.z) + 0.1, this.pos.z) > 0.2) break; } this.pos.y = height(this.pos.x, this.pos.z); this.b.up.copy(UP); }
  end(wait) { this.state = "away"; this.t = wait; this.b.c.root.visible = this.egg.visible = false; }
  /* struck by a crow */
  hit(from) {
    if (!this.aloft && this.state !== "flee") return false; if (this.safe > 0) return false; this.safe = 0.7; this.hits++; this.w.audio.chip(0.16); this.w.audio.chip(0.12, 0, 0.12); a.copy(this.pos).sub(from).setY(0).normalize();
    if (this.loot && Math.random() < 0.6) { this.loot = false; this.egg.visible = false; this.w.say("The squirrel dropped the egg. It broke on the ground.", 4); }
    if (this.hits >= NERVE || this.state === "flee") { if (this.state !== "flee") this.w.beaten(this.loot); if (this.pos.y - height(this.pos.x, this.pos.z) > 1 && Math.random() < 0.5) { this.state = "fall"; this.v = a.clone().multiplyScalar(1.8).setY(1.2); } else { this.state = "flee"; this.rim = 0; } }
    else if (this.atNest && from.distanceTo(this.w.nest) < 0.35) { this.lunge = 1; this.gt = Math.max(0, this.gt - 0.6); } // it stands its ground and strikes back
    else { this.state = "climb"; this.rim = 0; this.y -= 0.3; this.dodge = 1.1; this.side = -this.side; } return true;
  }
  scare() { if (this.aloft && this.safe <= 0) { this.safe = 0.4; this.dodge = 1.3; if (this.state === "grab" && !this.loot && Math.random() < 0.4) { this.state = "climb"; this.rim = 0; this.y -= 0.25; } } }
  update(dt) {
    const { w, b, pos } = this, { nest } = w, t = nest.tree; this.t -= dt; if (this.state === "away") return; this.safe -= dt; this.age += dt; this.dodge = Math.max(0, (this.dodge || 0) - dt); this.lunge = Math.max(0, this.lunge - dt * 2.5); const was = pos.clone(), extra = {};
    let near = null, d = 7; for (const q of w.birds()) { const e = q.pos.distanceTo(pos); if (e < d) { d = e; near = q; } }
    if (this.state === "come" || this.state === "run") {
      const come = this.state === "come"; a.set(t.x - pos.x, 0, t.z - pos.z); const e = a.length(); a.normalize().multiplyScalar(come ? 1 : -1); const go = Math.sin(this.age * 2.3) > -0.55 || !come ? (come ? 2.2 : 3.6) : 0; pos.addScaledVector(a, go * dt); for (const s of [1]) { const h = height(pos.x, pos.z) + 0.1, g = solid(pos.x, h, pos.z); if (g < 0.1 && e > t.R + 0.4) pos.add(V(-a.z, 0, a.x).multiplyScalar(s * 3 * dt)); } pos.y = height(pos.x, pos.z); b.up.lerp(UP, damp(12, dt)).normalize(); if (go) b.fwd.lerp(a, damp(10, dt)); else extra.sit = true;
      const foot = surfaceAt(t, t.y + 0.3, Math.atan2(pos.z - t.z, pos.x - t.x)).p; if (come && Math.hypot(foot.x - pos.x, foot.z - pos.z) < 0.16) { this.state = "climb"; this.a = Math.atan2(pos.z - t.z, pos.x - t.x); this.y = t.y + 0.25; this.t = 90; w.seen(); } if (!come && e > 11) this.end(70 + Math.random() * 60);
    } else if (this.state === "fall") { this.v.y -= 9.81 * dt; this.v.multiplyScalar(1 - 0.35 * dt); pos.addScaledVector(this.v, dt); b.up.lerp(UP, damp(5, dt)).normalize(); b.fwd.lerp(a.copy(this.v).setY(0).normalize(), damp(4, dt)); const s = solid(pos.x, pos.y, pos.z, 0.2); if (s < 0.06) { a.set(pos.x - t.x, 0, pos.z - t.z).normalize(); pos.addScaledVector(a, 2 * dt); } if (pos.y <= height(pos.x, pos.z) + 0.01) { pos.y = height(pos.x, pos.z); this.state = "run"; w.audio.land?.(2, "ground"); } }
    else {
      const from = near && Math.atan2(near.pos.z - t.collider.axis(this.y).z, near.pos.x - t.collider.axis(this.y).x), hide = near && (near.pos.y > this.y - 1.5 || d < 2.5) ? from + Math.PI : nest.a + Math.PI * 0.85 * this.side, rest = Math.sin(this.age * 1.9) < -0.6 && !this.dodge && d > 3; let up = 0, goal = hide, rate = this.dodge ? 4.2 : 2;
      if (this.state === "climb") { up = rest || this.dodge > 0.5 ? 0 : 1.3; if (this.y > nest.y - 0.5) { this.state = "lurk"; this.lt = 1.5 + Math.random() * 3; } }
      else if (this.state === "lurk") { this.y += (nest.y - 0.45 - this.y) * damp(3, dt); this.lt -= dt; const busy = w.sitting() || (near?.flying && d < 1.4 && !this.dodge); if (this.lt < 0 && (!busy || this.lt < -7)) { this.state = "grab"; this.gt = 0; this.rim = 0; } }
      else if (this.state === "grab") { goal = nest.a; rate = 4.5; this.y += (nest.y + 0.08 - this.y) * damp(4, dt); if (Math.abs(turn(this.a, goal)) < 0.25 && Math.abs(this.y - nest.y - 0.08) < 0.12) { this.rim = Math.min(1, this.rim + dt * 2.2); if (this.rim >= 1) { this.gt += dt; if (w.sitting()) { extra.chirp = true; if (this.gt > 5) { this.state = "flee"; this.rim = 0; w.beaten(false); } } else if (this.gt > 3) { if (w.take()) { this.loot = true; } this.state = "flee"; this.rim = 0; } } } if (near && d < 0.7 && !near.flying && !this.lunge && Math.random() < dt * 1.6) { this.lunge = 1; w.audio.chip(0.1); near.start = 0.5; } }
      else { up = -1.9; if (this.y < t.y + 0.3) { this.state = "run"; pos.y = height(pos.x, pos.z); } }
      if (rest && this.state === "climb") goal = this.a; const step = clamp(turn(this.a, goal), -rate * dt, rate * dt); this.a += step; this.y += up * dt; const s = surfaceAt(t, this.y, this.a), r = clamp(this.rim); a.copy(nest).add(V(Math.cos(nest.a) * -0.19, 0.012, Math.sin(nest.a) * -0.19)); const arc = Math.sin(r * Math.PI) * 0.06; s.p.lerp(a, r); s.p.y += arc; if (this.lunge) s.p.addScaledVector(a.set(Math.cos(nest.a), 0, Math.sin(nest.a)), Math.sin(this.lunge * Math.PI) * 0.09);
      if (this.state !== "run") { pos.lerp(s.p, damp(18, dt)); b.up.lerp(a.copy(s.up).lerp(UP, r), damp(12, dt)).normalize(); a.copy(pos).sub(was); if (r > 0.6) b.fwd.lerp(V(Math.cos(nest.a), 0, Math.sin(nest.a)), damp(9, dt)); else if (a.length() / dt > 0.25) b.fwd.lerp(a.normalize(), damp(9, dt)); else if (this.state === "lurk") b.fwd.lerp(UP, damp(3, dt)); } if (r > 0.9) extra.dig = !near || d > 0.8; if (near && d < 2.2 && Math.sin(this.age * 5) > 0) extra.chirp = true; if (extra.chirp && Math.random() < dt * 4) w.audio.chip(0.05);
    }
    b.speed += (Math.min(6, pos.distanceTo(was) / Math.max(dt, 1e-3)) - b.speed) * damp(12, dt); const far = pos.distanceTo(w.focus); b.c.detail(far < 3 ? 18 : far < 8 ? 9 : 4); b.show(dt, { carry: this.loot, grounded: this.state !== "fall", ...extra }); this.egg.visible = this.loot && b.c.root.visible; if (this.egg.visible) { b.c.mouth(this.egg.position, false); this.egg.quaternion.copy(b.quat); this.egg.rotateZ(1.57); }
  }
}
