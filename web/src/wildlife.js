// The other animals: rival squirrels, a jay, a pine marten, a mate and the young. `w` is their world: scene, trees, me (the squirrel of the player), camera, audio, S, say, bends, time;
// `focus` is where the animal that is played stands, `active()` whether that is the squirrel.
import * as THREE from "three";
import { clamp, damp, lerp } from "./util.js";
import { dist, normal, height } from "./world.js";
import { Mover } from "./mover.js";
import { Squirrel } from "./squirrel.js";
import { Hawk } from "./props.js";
import { locate, outOf } from "./bend.js";
import { throwTo } from "./leap.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), ahead = V();
export const inView = (w, p, far) => far < 3 || ahead.copy(p).sub(w.camera.position).normalize().dot(w.camera.getWorldDirection(V())) > 0.4;
export const MARTEN_BODY = { size: 2.1, marten: true };
export const DARK = { tone: [0.42, 0.36, 0.42], hair: 0x7a5e5a }, MARTEN = {};

/* A squirrel that forages on its own, watches where others bury food, and digs it up. */
export class Neighbour {
  constructor(w, x, z, look, options = {}) { this.w = w; this.m = new Mover(x, z); this.big = options.size || 1; this.c = new Squirrel(w.scene, { shells: 14, look, ...options }); this.wait = 1; this.goal = V(x, 0, z); this.flat = V(); this.climb = null; this.pose = {}; this.raid = null; }
  /* up the nearest tree */
  flee(hold = 5) { const m = this.m, t = this.w.trees.filter((q) => q.v !== 5).reduce((a, b) => (flat(a, m.pos) < flat(b, m.pos) ? a : b)); this.climb = { t, top: Math.min(m.pos.y + 1.4 + Math.random() * 2, t.y + t.H * 0.6), up: true, hold }; this.wait = 0; this.raid = null; }
  update(dt) {
    const { m, w } = this, p = w.focus, far = m.pos.distanceTo(p), shy = w.active() ? 0.8 : w.shy?.() ?? 2.4, hunted = w.hunted?.(); this.c.root.visible = far < 30 && inView(w, m.pos, far); if (far > 30 || this.gone) { this.c.root.visible = false; this.raid = null; return; } this.c.detail(far < 2.5 ? 14 : far < 8 ? 8 : 4);
    this.wait -= dt; let speed = 1.9, dig = false; this.flat.set(0, 0, 0);
    if (!this.climb && (this.raid ? far < 0.95 || (w.S.chirp > 0.5 && far < 4.5) : !this.friend && far < shy && this.wait > -1)) { if (this.raid) { this.raid.thief = null; this.raid.seen = false; w.say("You chased off the thief"); } this.flee(); w.audio.chip(0.07); }
    if (this.climb) {
      const { t } = this.climb; this.flat.set(t.x - m.pos.x, 0, t.z - m.pos.z).normalize(); speed = hunted && far < 6 ? 3.7 : 2.6; if (hunted && far < 1 && m.grounded && m.surface === "tree" && !(this.leapt > 0)) { this.leapt = 2.5; m.drop(); m.vel.add(V().copy(m.pos).sub(p).setY(0).normalize().multiplyScalar(2)); } this.leapt -= dt; if (hunted && far < 3) this.climb.hold = Math.max(this.climb.hold, 2); this.climb.age = (this.climb.age || 0) + dt; if (this.climb.age > 14 && this.climb.up) this.climb.up = false;
      if (m.stuck > 1.2) { if (this.climb.up) this.climb.top = m.pos.y - 0.05; else if (m.grounded) m.drop(); m.stuck = 0; }
      if (m.pos.y > this.climb.top && this.climb.up) { this.climb.hold -= dt; this.flat.set(0, 0, 0); if (this.climb.hold < 0) this.climb.up = false; }
      else if (!this.climb.up) { if (!(m.at?.limb >= 0)) this.flat.negate(); if (m.up.y > 0.8 && m.surface === "ground") { this.climb = null; this.pick(); } }
    } else if (this.raid) { // run to somebody else's food and dig
      const c = this.raid; this.flat.set(c.p.x - m.pos.x, 0, c.p.z - m.pos.z); speed = 2.4; if (!w.has(c)) this.raid = null; else if (this.flat.length() < 0.12) { this.flat.set(0, 0, 0); dig = true; if ((this.digging += dt) > 3.4) { w.steal(c, "A rival squirrel"); this.flee(2); } } else { this.digging = 0; this.flat.normalize(); }
    } else if (this.friend && w.active()) this.court(dt, far);
    else if (this.wait < 0) { this.flat.set(this.goal.x - m.pos.x, 0, this.goal.z - m.pos.z); if (this.flat.length() < 0.15 || this.wait < -7 || m.stuck > 1.3) { if (m.stuck > 1.3 && m.surface === "tree") m.drop(); this.wait = 0.8 + Math.random() * 5; this.pose = { sit: Math.random() < 0.6, eat: Math.random() < 0.5 }; this.pick(); this.flat.set(0, 0, 0); } else { this.flat.normalize(); this.pose = {}; } }
    const on = m.grounded && m.surface === "tree" && w.trees.find((q) => q.collider === m.collider); m.at = on ? locate(on, m.pos) : null;
    m.step(dt, this.flat, this.pace ?? speed); this.c.update(dt, { pos: m.pos, quat: m.quat, speed: m.speed / this.big, turn: m.turn, grounded: m.grounded, sit: this.pose.sit && m.up.y > 0.8 && !dig, eat: this.pose.eat && this.pose.sit && !dig, dig });
  }
  /* Late winter: the mate runs ahead, and wants to be followed. */
  court(dt, far) {
    const { m, w } = this, p = w.me.pos; this.turnT = (this.turnT || 0) - dt; if (this.turnT < 0) { this.turnT = 1 + Math.random() * 1.6; this.veer = (Math.random() - 0.5) * 2.4; } this.pose = {}; this.pace = far < 1.4 ? 3 : 2;
    if (far < 2.2) { const a = Math.atan2(m.pos.x - p.x, m.pos.z - p.z) + this.veer; this.flat.set(Math.sin(a), 0, Math.cos(a)); if (Math.hypot(m.pos.x, m.pos.z) > 40) this.flat.set(-m.pos.x, 0, -m.pos.z).normalize(); if (w.me.speed > 0.6) w.S.court = (w.S.court || 0) + dt; } else if (far > 5) { this.flat.set(p.x - m.pos.x, 0, p.z - m.pos.z).normalize(); this.pace = 2.6; } else this.pose = { sit: true };
  }
  pick() { const a = Math.random() * 6.28, d = 1 + Math.random() * 5, g = this.goal.set(this.m.pos.x + Math.cos(a) * d, 0, this.m.pos.z + Math.sin(a) * d); if (Math.hypot(g.x, g.z) > 26) g.multiplyScalar(0.6); }
}

/* A jay: perches, watches, and takes what was buried in its sight. Its scream also warns of the marten and the hawk. */
export class Jay {
  constructor(w) { this.w = w; this.b = new Hawk(w.scene, "jay"); this.state = "away"; this.t = 25 + Math.random() * 30; this.from = V(); this.to = V(); this.dir = V(0, 0, 1); }
  get pos() { return this.b.root.position; }
  get watching() { return this.state === "watch"; }
  fly(to, then) { this.from.copy(this.pos); this.to.copy(to); this.state = "fly"; this.then = then; this.t = 0; this.span = Math.max(0.7, this.from.distanceTo(to) / 6.5); }
  scream(gain = 0.35) { const d = this.pos.distanceTo(this.w.focus); this.w.audio.clip(Math.random() < 0.5 ? "jay1" : "jay2", (gain * 5) / (4 + d), clamp((this.pos.x - this.w.focus.x) / 8, -0.8, 0.8)); }
  leave() { this.goal = null; const a = Math.random() * 6.28; this.fly(this.pos.clone().add(V(Math.cos(a) * 22, 9, Math.sin(a) * 22)), "away"); }
  perch() { // a free spot on a limb with a view of the player
    const p = this.w.focus, near = this.w.trees.filter((t) => t.collider && t.v < 4 && flat(t, p) < 11 && flat(t, p) > 2.5); if (!near.length) return null; const t = near[Math.floor(Math.random() * near.length)], of = t.collider.skel.of;
    for (let i = 0; i < 60; i++) { const { c, k } = of[Math.floor(Math.random() * of.length)]; if (c.level !== 1 || c.limb < 0 || c.S[k] < 0.3) continue; const q = outOf(t, c.pts[k]); q.y += c.rad[k] * t.scale; if (q.y - p.y > 2.5 && q.y - p.y < 8 && flat(q, p) < 11) return q; } return null;
  }
  update(dt) {
    const { w, b } = this, p = w.focus, r = b.root, day = w.night() < 0.3 && w.weather.now.rain < 0.4; this.t += this.state === "fly" ? dt : -dt;
    if (this.state === "away") { r.visible = false; if (this.t < 0) { const q = day && this.perch(); if (!q) { this.t = 15; return; } r.position.copy(q).add(V((Math.random() - 0.5) * 24, 7, (Math.random() - 0.5) * 24)); r.visible = true; this.fly(q, "watch"); } return; }
    r.visible = true;
    if (this.state === "fly") { const k = clamp(this.t / this.span), e = k * k * (3 - 2 * k), q = V().lerpVectors(this.from, this.to, e); q.y += Math.sin(k * Math.PI) * 0.08 * this.from.distanceTo(this.to); this.dir.copy(q).sub(r.position); r.position.copy(q); if (this.dir.lengthSq() > 1e-7) r.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(this.dir, V(), UP)), damp(9, dt)); b.pose(w.time() * 1.7, k > 0.85 ? 1.2 : 0.85, 0); if (k >= 1) { this.state = this.then; this.t = { watch: 28 + Math.random() * 25, away: 60 + Math.random() * 70, peck: 3.2 }[this.then]; if (this.state === "watch") { this.scream(0.25); w.hint("jay", "A jay is watching you. What it sees you bury, it will take. Dig with E without food to fool it."); } } return; }
    const face = Math.atan2(p.x - r.position.x, p.z - r.position.z), hop = Math.abs(Math.sin(w.time() * 1.1)) > 0.97 ? 0.5 : 0; b.fold(); r.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(this.state === "peck" ? 0.5 + 0.45 * Math.sin(w.time() * 9) : -0.24, face + hop, 0, "YXZ")), damp(6, dt));
    const far = r.position.distanceTo(p), call = w.S.chirp > 0.5 && far < 5;
    if (this.state === "watch") { const c = w.active() && w.S.buried.find((q) => q.seen === "jay" && q.p.distanceTo(p) > 2.4) || w.S.fakes.find((q) => q.seen === "jay" && q.p.distanceTo(p) > 2.4); if (c) { this.goal = c; c.thief = "jay"; this.fly(c.p.clone().add(V(0, 0.03, 0)), "peck"); } else if (this.t < 0 || far < 0.8 || !day) this.leave(); }
    else if (this.state === "peck") { const c = this.goal; if (far < 1.3 || call) { if (c) { c.seen = false; c.thief = null; } this.scream(); w.say("The jay flies off empty-beaked"); this.leave(); } else if (this.t < 0) { if (c && w.has(c)) w.steal(c, "A jay"); this.scream(); this.leave(); } }
  }
}

/* Follows a line of points over ground, trunks and limbs. Used by the marten and the young. */
export class Walker {
  constructor(w, options, size) { this.w = w; this.c = new Squirrel(w.scene, options); this.pos = V(); this.up = V(0, 1, 0); this.fwd = V(0, 0, 1); this.quat = new THREE.Quaternion(); this.speed = 0; this.size = size; }
  show(dt, extra = {}) {
    this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)); if (this.fwd.lengthSq() < 1e-5) this.fwd.crossVectors(this.up, V(1, 0, 0.01)); this.fwd.normalize(); const x = V().crossVectors(this.up, this.fwd).normalize(), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, this.up, V().crossVectors(x, this.up))); this.quat.slerp(q, damp(12, dt));
    const far = this.pos.distanceTo(this.w.focus); this.c.root.visible = inView(this.w, this.pos, far) && far < 40; this.c.update(dt, { pos: this.pos, quat: this.quat, speed: this.speed / this.size, turn: 0, grounded: true, ...extra });
  }
}

export const surfaceAt = (t, y, a) => { // point on the bark of a trunk at height y and angle a
  const c = t.collider, ax = c.axis(y), d = V(Math.cos(a), 0, Math.sin(a)); let r = t.R * 2.2; for (let i = 0; i < 14; i++) { const e = c.dist(ax.x + d.x * r, y, ax.z + d.z * r); if (e < 0.003) break; r -= e * 0.9; } return { p: V(ax.x + d.x * r, y, ax.z + d.z * r), up: d };
};

/* The pine marten hunts squirrels through the trees. It is fast, but too heavy for thin branches, and too big for the Kobel. */
const THIN = 0.026; // branch radius
export class Marten {
  constructor(w) { this.w = w; this.b = new Walker(w, { shells: 16, look: MARTEN, ...MARTEN_BODY }, 2.1); this.state = "away"; this.t = 240; this.at = { kind: "ground" }; this.path = []; this.b.c.root.visible = false; }
  get pos() { return this.b.pos; }
  get near() { return this.state === "away" ? 99 : this.pos.distanceTo(this.w.me.pos); }
  start() { const p = this.w.me.pos, a = Math.random() * 6.28, lair = this.w.lair?.(); if (lair && flat(lair, p) > 7 && flat(lair, p) < 24) this.pos.copy(lair); else this.pos.set(p.x + Math.cos(a) * 13, 0, p.z + Math.sin(a) * 13); this.pos.y = height(this.pos.x, this.pos.z); Object.assign(this, { state: "hunt", t: 70, at: { kind: "ground" }, path: [], plan: 0, stuck: 0, fly: null }); this.w.say("A pine marten is hunting you! Get onto thin branches or into your Kobel.", 6); this.w.jay.state === "watch" ? this.w.jay.scream(0.6) : this.w.audio.clip("jay1", 0.3); }
  leave(text) { if (text) this.w.say(text); this.state = "leave"; this.t = 9; this.plan = 0; }
  limb(t, id) { const s = t.collider.skel; return (s.limbs ??= {})[id] ??= s.of.find((o) => o.c.level === 1 && o.c.limb === id)?.c; }
  onLimb(t, c, i) { const k = clamp(Math.round(i), 0, c.pts.length - 1), a = outOf(t, c.pts[Math.max(0, k - 1)]), b = outOf(t, c.pts[Math.min(c.pts.length - 1, k + 1)]).sub(a).normalize(), up = V(0, 1, 0).addScaledVector(b, -b.y).normalize(); const p = outOf(t, c.pts[k]).addScaledVector(up, c.rad[k] * t.scale); p.y -= this.w.bends.drop(t, { limb: c.limb, sec: -1, s: c.S[k] }); return { p, up, r: c.rad[k] * t.scale }; }
  /* down from where it is, across, and up to where the player is */
  /* thin branches do not carry a marten */
  safe() { const { me } = this.w, a = me.at; if (!me.grounded || !me.tree || !a || a.limb < 0) return false; if (a.sec >= 0) return a.u > 0.12; const c = this.limb(me.tree, a.limb); return !!c && this.onLimb(me.tree, c, a.s * (c.pts.length - 1)).r < THIN; }
  route() {
    const me = this.w.me, out = [], cur = this.at, tree = this.state === "leave" ? null : me.tree, atLimb = tree && me.at && me.at.limb >= 0 ? me.at : null, add = (q, at) => out.push({ ...q, at });
    const trunk = (t, y0, y1, a0, a1) => { const n = Math.max(2, Math.ceil(Math.abs(y1 - y0) / 0.16)); let d = Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0)); for (let i = 0; i <= n; i++) { const y = lerp(y0, y1, i / n), a = a0 + (d * i) / n; add(surfaceAt(t, y, a), { kind: "trunk", tree: t, y, a }); } };
    const along = (t, id, i0, i1) => { const c = this.limb(t, id); if (!c) return; const s = Math.sign(i1 - i0) || 1; for (let i = i0; s > 0 ? i <= i1 : i >= i1; i += s) { const q = this.onLimb(t, c, i); if (s > 0 && q.r < THIN * 1.25) break; add(q, { kind: "limb", tree: t, limb: id, i }); } };
    const root = (t, id) => { const q = outOf(t, this.limb(t, id).pts[2]), ax = t.collider.axis(q.y); return { y: q.y, a: Math.atan2(q.z - ax.z, q.x - ax.x) }; };
    const same = cur.tree && cur.tree === tree; let y, a;
    if (cur.kind === "limb") { if (same && atLimb && atLimb.limb === cur.limb) { along(tree, cur.limb, cur.i, Math.round(atLimb.s * (this.limb(tree, cur.limb).pts.length - 1))); return out; } along(cur.tree, cur.limb, cur.i, 2); ({ y, a } = root(cur.tree, cur.limb)); } else if (cur.kind === "trunk") ({ y, a } = cur);
    if (cur.tree && !same) { trunk(cur.tree, y, cur.tree.y + 0.25, a, a); }
    const goal = this.state === "leave" ? this.pos.clone().sub(me.pos).setY(0).normalize().multiplyScalar(26).add(this.pos) : me.pos, from = out.length ? out[out.length - 1].p : this.pos;
    if (tree) { if (!same) { const ax = tree.collider.axis(tree.y + 0.3); a = Math.atan2(from.z - ax.z, from.x - ax.x); y = tree.y + 0.25; this.walk(add, from, surfaceAt(tree, y, a).p); } const ax = tree.collider.axis(me.pos.y), end = atLimb ? root(tree, atLimb.limb) : { y: me.pos.y, a: Math.atan2(me.pos.z - ax.z, me.pos.x - ax.x) }; trunk(tree, y, Math.max(tree.y + 0.25, end.y), a, end.a); if (atLimb) along(tree, atLimb.limb, 2, Math.round(atLimb.s * (this.limb(tree, atLimb.limb).pts.length - 1))); }
    else this.walk(add, from, goal);
    return out;
  }
  walk(add, a, b) { const n = Math.max(1, Math.ceil(flat(a, b) / 0.2)), q = V(); let sx = 0, sz = 0; for (let i = 1; i <= n; i++) { q.lerpVectors(a, b, i / n); let x = q.x + sx, z = q.z + sz, y = height(x, z) + 0.05; const d = dist(x, y, z); if (d < 0.25 && i < n - 2) { const m = normal(x, y, z, V()); sx += m.x * (0.27 - d); sz += m.z * (0.27 - d); x = q.x + sx; z = q.z + sz; } sx *= 0.93; sz *= 0.93; add({ p: V(x, height(x, z), z), up: UP }, { kind: "ground" }); } }
  update(dt) {
    const { w, b } = this, me = w.me, p = me.pos, far = this.pos.distanceTo(p); this.t -= dt;
    if (this.state === "away") { b.c.root.visible = false; if (this.t < 0) { if (w.S.day > 1 && !w.nested() && !w.busy()) this.start(); else this.t = 20; } return; }
    b.c.detail(far < 3 ? 14 : 7); if (this.t < 0) { if (this.state === "leave") { this.state = "away"; this.t = 260 + Math.random() * 220; return; } return this.leave("The marten gives up"); }
    if (this.fly) { const f = this.fly; f.t += dt; b.pos.addScaledVector(f.v, dt); f.v.y -= 9.81 * dt; b.fwd.copy(f.v); b.speed = 2; if (f.t > f.T) { this.at = f.at; this.fly = null; this.plan = 0; } b.show(dt, { grounded: false }); if (this.state === "hunt" && far < 0.24 && !this.safe()) this.catch(); return; }
    if ((this.plan -= dt) < 0) { this.plan = 0.55; this.path = this.route(); this.i = 0; }
    let left = (this.state === "leave" ? 3.2 : 2.75) * (this.at.kind === "ground" ? 1.12 : 0.85) * dt; const was = b.pos.clone();
    while (left > 0 && this.i < this.path.length) { const q = this.path[this.i], d = b.pos.distanceTo(q.p); if (d <= left) { b.pos.copy(q.p); this.at = q.at; b.up.lerp(q.up, 0.5).normalize(); left -= d; this.i++; } else { b.fwd.copy(q.p).sub(b.pos).normalize(); b.pos.addScaledVector(b.fwd, left); b.up.lerp(q.up, damp(14, dt)).normalize(); left = 0; } }
    b.speed += (b.pos.distanceTo(was) / Math.max(dt, 1e-3) - b.speed) * damp(12, dt); const waiting = this.state === "hunt" && b.speed < 0.3; if (waiting) b.fwd.lerp(V().copy(p).sub(b.pos).normalize(), damp(4, dt)); b.show(dt, { sit: waiting && b.up.y > 0.8 });
    if (this.state !== "hunt") return; if (far < 0.24 && !w.nested() && !this.safe()) return this.catch();
    this.stuck = waiting || w.nested() ? this.stuck + dt : Math.max(0, this.stuck - dt * 0.5); if (this.stuck > 9) return this.leave(w.nested() ? "The marten cannot get in. You are safe." : "The marten does not dare to go out there. It gives up.");
    if (far > 24) return this.leave("You shook off the marten");
    if (me.tree && this.at.kind !== "ground" && me.tree !== this.at.tree && me.at?.limb >= 0 && far < 2.6 && far > 0.5 && me.grounded) { const c = this.limb(me.tree, me.at.limb), i = Math.round(me.at.s * (c.pts.length - 1)), q = this.onLimb(me.tree, c, i); if (q.r > 0.024) { const T = 0.42 + 0.08 * far; this.fly = { t: 0, T, v: throwTo(b.pos, q.p, T, V()), at: { kind: "limb", tree: me.tree, limb: me.at.limb, i } }; } } // it leaps after you
  }
  catch() { const { w } = this, me = w.me; w.caught("The marten got hold of you, but you tore yourself free.", V().copy(me.pos).sub(this.pos).setY(0).normalize()); this.leave(); }
}

/* The young: first in the nest, waiting for food, later on their parent's heels, copying every climb and leap. */
export class Family {
  constructor(w) { this.w = w; this.kids = []; this.trail = []; }
  sync() { const n = this.w.S.kits ? 3 : 0; while (this.kids.length < n) { const k = new Walker(this.w, { shells: 10, size: (0.46 + this.kids.length * 0.03) * (this.w.young?.scale ?? 1), kit: true, ...this.w.young?.options }, 0.5 * (this.w.young?.scale ?? 1)); k.i = this.kids.length; this.kids.push(k); } this.kids.forEach((k) => { k.c.root.visible = n > 0; }); }
  get out() { return this.w.S.kits?.fed >= 4; }
  update(dt) {
    const { w } = this, me = w.me, S = w.S; this.sync(); if (!S.kits) return; const last = this.trail[0]; if (!last || flat(last.p, me.pos) + Math.abs(last.p.y - me.pos.y - (me.hang || 0)) > 0.035) { this.trail.unshift({ p: me.pos.clone().setY(me.pos.y + (me.hang || 0)), tree: me.tree, at: me.at?.limb >= 0 ? me.at : null, up: me.up.clone(), f: me.fwd.clone(), g: me.grounded, d: (last?.d || 0) + (last ? Math.min(0.5, last.p.distanceTo(me.pos)) : 0) }); if (this.trail.length > 260) this.trail.pop(); }
    if (!this.out) { const { nest, out } = w.world; for (const k of this.kids) { if (nest.distanceTo(w.focus) > 9) { k.c.root.visible = false; continue; } const a = Math.atan2(-out.z, -out.x) + (k.i - 1) * 0.95; k.pos.set(nest.x + Math.cos(a) * 0.12, nest.y, nest.z + Math.sin(a) * 0.12); for (let i = 0; i < 5; i++) k.pos.y -= dist(k.pos.x, k.pos.y, k.pos.z); k.up.set(0, 1, 0); k.fwd.lerp(V().copy(me.pos).sub(k.pos).setY(0).normalize(), damp(3, dt)); k.speed = 0; k.c.detail(10); k.show(dt, { sit: true, chirp: me.pos.distanceTo(nest) < 0.7 && Math.sin(w.time() * 0.9 + k.i * 2) > 0.75 }); } return; }
    const head = this.trail[0].d; for (const k of this.kids) { // somewhere on the trail, a little behind the one before
      const want = head - 0.3 - k.i * 0.24; k.d = Math.min(want, Math.max((k.d ?? want - 0.5) + dt * clamp((want - (k.d ?? want)) * 3, 0, 4.4), want - 6)); let j = 0; while (j < this.trail.length - 2 && this.trail[j + 1].d > k.d) j++; const a = this.trail[Math.min(j + 1, this.trail.length - 1)], b = this.trail[j], t = clamp((k.d - a.d) / Math.max(1e-4, b.d - a.d)), was = k.pos.clone(); const low = (q) => (q.at ? w.bends.drop(q.tree, q.at) : 0); k.pos.lerpVectors(a.p, b.p, t); k.pos.y -= lerp(low(a), low(b), t); k.up.lerpVectors(a.up, b.up, t).normalize(); k.fwd.lerpVectors(a.f, b.f, t);
      const s = k.pos.distanceTo(was) / Math.max(dt, 1e-3); k.speed += ((s > 8 ? 0 : s) - k.speed) * damp(12, dt); k.c.detail(10); k.show(dt, { grounded: b.g, sit: k.speed < 0.1 && k.up.y > 0.8 && k.i === 1 }); }
    const y = me.pos.y + (me.hang || 0); if (w.active() && me.tree && this.lastY != null && y > this.lastY) S.kits.climb += y - this.lastY; this.lastY = y; // a swinging branch is no climb
  }
}
