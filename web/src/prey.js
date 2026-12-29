// Wood mice: they live in holes at the foot of trees, look for food close by, and run home when they hear a hunter.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { dist, normal, height, streamDist } from "./world.js";
import { Walker, inView } from "./wildlife.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), LOOK = { tone: [0.42, 1.05, 2.1], bib: [0.9, 0.9, 0.9] }, flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), n = V();

export class Mice {
  constructor(w, count = 7) {
    this.w = w; const g = new THREE.CircleGeometry(0.026, 16).rotateX(-Math.PI / 2), dark = new THREE.MeshBasicMaterial({ color: 0x040302 });
    this.list = [...Array(count)].map(() => { const b = new Walker(w, { shells: 8, look: LOOK, size: 0.44, kit: true }, 0.44); b.c.hair.visible = false; for (const e of ["earL", "earR"]) b.c.bones[e].scale.set(1.7, 0.95, 1.5); const hole = new THREE.Mesh(g, dark); w.scene.add(hole); return { b, hole, home: V(0, -99, 0), goal: V(), state: "in", t: Math.random() * 6 }; });
  }
  /* a new hole at the foot of a tree, out of sight */
  settle(m, near = 5) {
    const { trees, focus } = this.w; for (let i = 0; i < 60; i++) { const t = trees[Math.floor(Math.random() * trees.length)], a = Math.random() * 6.28, x = t.x + Math.cos(a) * (t.R + 0.35), z = t.z + Math.sin(a) * (t.R + 0.35), d = Math.hypot(x - focus.x, z - focus.z);
      if (d < near || d > 17 || !t.collider || streamDist(x, z) < 1.8 || dist(x, height(x, z) + 0.06, z) < 0.045) continue; m.home.set(x, height(x, z), z); break; }
    normal(m.home.x, m.home.y + 0.01, m.home.z, n); m.hole.position.copy(m.home).addScaledVector(n, 0.004); m.hole.quaternion.setFromUnitVectors(V(0, 1, 0), n); m.b.pos.copy(m.home); m.state = "in"; m.t = 1 + Math.random() * 8;
  }
  show(on) { this.on = on; for (const m of this.list) { m.hole.visible = on; m.b.c.root.visible = false; if (!on) m.home.y = -99; } }
  caught(m) { m.b.c.root.visible = false; this.settle(m, 9); m.t = 25; }
  update(dt, noise) { // noise: how far the hunter can be heard, in m
    if (!this.on) return; const { w } = this, p = w.focus;
    for (const m of this.list) {
      const { b } = m, far = flat(b.pos, p); if (m.home.y < -50 || flat(m.home, p) > 21) this.settle(m, m.home.y < -50 ? 3 : 8); m.t -= dt; let speed = 0, sit = false;
      if (m.state === "in") { b.c.root.visible = false; if (m.t < 0 && far > noise + 0.6) { m.state = "out"; m.t = 14 + Math.random() * 22; this.stroll(m); b.pos.copy(m.home); } continue; }
      if (m.state !== "flee") m.alarm = far < noise ? (m.alarm || 0) + dt : 0;
      if (m.state !== "flee" && m.alarm > 0.22) { m.state = "flee"; w.audio.chip(0.05 / (0.6 + far), 0); m.zig = 0; }
      if (m.state === "flee") { speed = 2.7; m.goal.copy(m.home); m.zig += dt; if (flat(b.pos, m.home) < 0.06) { m.state = "in"; m.t = 9 + Math.random() * 12; b.c.root.visible = false; continue; } }
      else if (m.t < 0) { m.goal.copy(m.home); speed = 1; if (flat(b.pos, m.home) < 0.06) { m.state = "in"; m.t = 6 + Math.random() * 12; continue; } }
      else if (m.wait > 0) { m.wait -= dt; sit = m.sit; } else { speed = 0.7; if (flat(b.pos, m.goal) < 0.05) { m.wait = 0.6 + Math.random() * 3; m.sit = Math.random() < 0.5; this.stroll(m); } }
      if (speed) { n.copy(m.goal).sub(b.pos).setY(0).normalize(); if (m.state === "flee" && flat(b.pos, m.home) > 0.4) { const z = Math.sin(m.zig * 9) * 0.7; n.set(n.x - n.z * z, 0, n.z + n.x * z).normalize(); } b.fwd.lerp(n, damp(14, dt)); b.pos.addScaledVector(n, speed * dt); }
      b.pos.y = height(b.pos.x, b.pos.z); const d = dist(b.pos.x, b.pos.y + 0.03, b.pos.z); if (d < 0.02) { normal(b.pos.x, b.pos.y + 0.03, b.pos.z, n); b.pos.x += n.x * (0.025 - d); b.pos.z += n.z * (0.025 - d); }
      const h = 0.03; b.up.set(height(b.pos.x - h, b.pos.z) - height(b.pos.x + h, b.pos.z), 2 * h, height(b.pos.x, b.pos.z - h) - height(b.pos.x, b.pos.z + h)).normalize(); b.speed += (speed - b.speed) * damp(12, dt); b.c.detail(far < 3 ? 9 : 5); b.show(dt, { sit, eat: sit }); b.c.root.visible = far < 14 && inView(w, b.pos, far);
    }
  }
  stroll(m) { const a = Math.random() * 6.28, d = 0.4 + Math.random() * 1.6; m.goal.set(m.home.x + Math.cos(a) * d, 0, m.home.z + Math.sin(a) * d); }
}
