// The other animals: mother, brothers and sisters, the male in winter, your own young, and the wolf.
// `w` is their world: scene, trees, me (the boar of the player), body, camera, audio, S, food, say, hint, dig, time, night;
// `focus` is where the animal that is played stands, `active()` whether that is the boar.
import * as THREE from "three";
import { clamp, damp } from "./util.js";
import { height, START, WALLOW } from "./world.js";
import { Walker } from "./walker.js";
import { Animal, WOLF } from "./animal.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), rand = (a, b) => a + Math.random() * (b - a), ahead = V();

/* A body with a will: walks to `goal`, or does what `act` says. */
class Beast {
  constructor(w, x, z, { grown = 1, male = false, shells = 14, def } = {}) { this.w = w; this.body = new Animal(w.scene, { grown, male, shells, ...(def && { def }) }); this.shells = shells; this.m = new Walker(x, z, this.body.size, Math.random() * 6); this.goal = V(x, 0, z); this.pace = 1; this.act = {}; this.wish = V(); this.wait = 0; this.stroke = 0; }
  get pos() { return this.m.pos; }
  grow(g) { this.body.grow(g); this.m.size = this.body.size; }
  get walk() { return 0.5 + 0.7 * this.m.size; }
  get run() { return 2.3 + 3.2 * this.m.size; }
  go(dt, near = 0.2) { const m = this.m, d = flat(this.goal, m.pos); this.wish.set(this.goal.x - m.pos.x, 0, this.goal.z - m.pos.z); if (d < near) this.wish.set(0, 0, 0); else this.wish.normalize().multiplyScalar(clamp(d / 0.5, 0.35, 1)); m.step(dt, this.wish, this.pace); return d < near; }
  still(dt) { this.m.step(dt, this.wish.set(0, 0, 0), 0); }
  /* roots at the spot in front of it; small animals only scratch */
  root(dt, power = 1) { if ((this.stroke -= dt) < 0) { this.stroke = 0.16 + Math.random() * 0.1; const at = this.body.snout(V()); this.w.dig(at, this.m, power, this); } }
  /* says something: the mouth opens, and how loud it arrives depends on the distance */
  speak(gain, answer = false) { this.voice = 0.7; this.w.voice(this.m, gain, answer); }
  show(dt) {
    if ((this.voice = (this.voice || 0) - dt) > 0) this.act.call = 1; const p = this.w.focus, far = this.m.pos.distanceTo(p), seen = far < 3 || ahead.copy(this.m.pos).sub(this.w.camera.position).normalize().dot(this.w.camera.getWorldDirection(V())) > 0.35; this.body.root.visible = seen && far < 45; this.body.detail(far < 4 ? this.shells : far < 9 ? Math.ceil(this.shells * 0.6) : 6);
    if (far > 45) { this.body.steps.length = 0; return; } this.body.update(dt, { pos: this.m.pos, quat: this.m.quat, speed: this.m.speed, turn: this.m.turn, grounded: this.m.grounded, vy: this.m.vy, ...this.act }); if (far < 9 && this.body.steps.length) this.w.footfall(this, far);
  }
  remove() { this.w.scene.remove(this.body.root); this.gone = true; }
}

/* A lying sow turns her belly to her left. Returns the place for one drinking piglet: snout at the teats, looking at her. */
export function teat(sow, n, size) {
  const s = sow.size, bx = sow.fwd.z, bz = -sow.fwd.x, along = (-0.22 + 0.135 * n) * s, out = 0.27 * s + 0.8 * size; return { x: sow.pos.x + sow.fwd.x * along + bx * out, z: sow.pos.z + sow.fwd.z * along + bz * out, yaw: Math.atan2(-bx, -bz), side: (p) => (p.x - sow.pos.x) * bx + (p.z - sow.pos.z) * bz, round: (p) => { const e = Math.sign((p.x - sow.pos.x) * sow.fwd.x + (p.z - sow.pos.z) * sow.fwd.z) || 1; return { x: sow.pos.x + sow.fwd.x * e * 1.15 * s + bx * 0.45 * s, z: sow.pos.z + sow.fwd.z * e * 1.15 * s + bz * 0.45 * s }; } };
}
const turnTo = (m, yaw, k) => { m.yaw += Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw)) * k; };

/* What every grown sow does when a wolf comes near: she goes for it. */
function defend(b, dt, range) {
  const { w } = b, foe = w.wolf; if (!foe.hunting || flat(foe.pos, b.pos) > range) return false; b.goal.copy(foe.pos); b.pace = b.run; b.go(dt, 0.7); b.act = { alert: 1, call: 0.6 };
  if (flat(foe.pos, b.pos) < 1.5) { foe.flee(w.S.stage === "child" && b === w.family.mother ? "Your mother drove the wolf away" : "The sows drove the wolf away"); w.audio.sow(0.8); } return true;
}

/* Your mother leads the herd: from one feeding place to the next, a rest at noon, a mud bath in summer. She waits for you while you are small. */
export class Mother extends Beast {
  constructor(w, x, z) { super(w, x, z, { grown: 1, shells: 20 }); this.state = "wait"; this.t = 5; this.nursed = 0; this.callT = 6; }
  next() {
    const { w } = this, { S } = w, p = this.pos, me = w.me.pos, alone = S.kits && S.kits.fed < 3, child = S.stage === "child"; let spots = w.food.spots.filter((s) => s.on && s.items.length && s.kind !== "truffle" && flat(s, p) > 2.5 && flat(s, p) < 13 && Math.hypot(s.x, s.z) < 38 && (!alone || flat(s, START) > 10));
    if (!child && !alone && flat(p, me) > 9) spots = spots.sort((a, b) => flat(a, me) - flat(b, me)).slice(0, 3); // the herd keeps in touch with a grown daughter
    this.state = "walk"; this.t = 25; this.spot = spots[Math.floor(Math.random() * spots.length)]; if (!this.spot) { this.goal.set(rand(-14, 14), 0, rand(-14, 14)); return; } const a = Math.atan2(this.spot.x - p.x, this.spot.z - p.z); this.goal.set(this.spot.x - Math.sin(a) * 0.72, 0, this.spot.z - Math.cos(a) * 0.72);
  }
  /* You called from far away: she comes, and the herd with her. */
  come() { if (["nurse", "come"].includes(this.state) || this.w.wolf.hunting || flat(this.pos, this.w.me.pos) < 5 || this.w.S.kits?.fed < 3) return false; this.state = "come"; this.t = 12 + flat(this.pos, this.w.me.pos); return true; }
  nurse() { if (this.w.S.stage !== "child" || this.state === "nurse" || this.w.wolf.hunting || this.nursed > 0) return false; this.state = "nurse"; this.t = 24; return true; }
  update(dt) {
    const { w } = this, { S } = w, far = flat(this.pos, w.me.pos), child = S.stage === "child"; this.t -= dt; this.nursed -= dt; this.callT -= dt; this.act = {};
    if (defend(this, dt, 12)) { this.state = "wait"; this.t = 3; return this.show(dt); }
    if (this.state === "wait" && this.t < 0 && S.clock < 1) {
      if (this.rested !== S.day && S.clock > 0.42 && S.clock < 0.62) { this.rested = S.day; this.state = "rest"; this.t = 40; } else if (S.season === "summer" && this.bathed !== S.day && S.clock > 0.62) { this.bathed = S.day; this.state = "bath"; this.t = 45; this.goal.set(WALLOW.x, 0, WALLOW.z); }
    }
    if (this.state === "nurse") { this.still(dt); this.act = { nurse: 1, lie: 1 }; if (this.t < 0) { this.state = "wait"; this.t = 4; this.nursed = 45; } }
    else if (this.state === "rest") { this.still(dt); this.act = { lie: 1 }; if (far < 8) w.hint("rest", "At noon the herd rests, close together."); if (this.t < 0) { this.state = "wait"; this.t = 2; } }
    else if (this.state === "bath") { this.pace = this.walk; if (this.go(dt, 0.4)) { this.act = { roll: 1 }; this.body.mud = Math.min(1, this.body.mud + dt * 0.2); } if (this.t < 0) { this.state = "wait"; this.t = 3; } }
    else if (this.state === "come") { this.goal.copy(w.me.pos); this.pace = this.run * 0.45; if (this.go(dt, 2.6) || this.t < 0) { this.state = "wait"; this.t = 8; } }
    else if (this.state === "walk") {
      const wait = child && far > 9; this.pace = this.walk; if (wait) { this.still(dt); this.act = { alert: 1, call: this.callT < 0.8 ? 1 : 0, gaze: 0 }; if (this.callT < 0) { this.callT = 5; this.speak(0.5, true); if (far > 14) w.hint("lost", "Your mother is calling. Pink dots on the map are your herd."); } }
      else if (this.go(dt, 0.25) || this.t < 0) { this.state = this.spot ? "root" : "wait"; this.t = child ? rand(6, 10) : rand(10, 16); }
    } else if (this.state === "root") { const m = this.m; turnTo(m, Math.atan2(this.spot.x - m.pos.x, this.spot.z - m.pos.z), damp(3, dt)); m.yaw += Math.sin(w.time() * 0.9) * 0.25 * dt; this.still(dt); this.act = { root: 1, noseY: -0.02 }; if (this.body.mix.root > 0.85) this.root(dt, 0.55); if (this.t < 0) { this.state = "wait"; this.t = rand(5, 9); } }
    else { this.still(dt); this.act = { sniff: Math.sin(w.time() * 0.5) > 0.2 ? 1 : 0 }; if (this.t < 0) this.next(); }
    this.show(dt);
  }
}

/* Every other member of the herd follows somebody: piglets their mother, the aunt and last year's young the leading sow, your own young you. */
export class Youngster extends Beast {
  constructor(w, x, z, i, own, { kind = "piglet", male = false, age = null } = {}) { super(w, x, z, { grown: age ? age(w.S) : 0, shells: kind === "piglet" ? 11 : 15 }); this.i = i; this.own = own; this.kind = kind; this.male = male; this.age = age; this.side = V(); this.veer = 0; this.mood = null; this.moodT = rand(1, 4); }
  update(dt, leader) {
    const { w } = this, L = leader.pos, far = flat(this.pos, L), me = w.me; this.act = {}; this.moodT -= dt; if ((this.veer -= dt) < 0) { this.veer = rand(1.5, 4); this.side.set(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(0.4 + 0.5 * leader.size + 0.6 * this.m.size); }
    const fear = w.wolf.hunting && flat(w.wolf.pos, this.pos) < 14, call = this.own && w.S.call > 0; if (fear || call) this.mood = null;
    const slot = ((this.i % 2 ? 1 : -1) * (0.35 + 0.1 * this.i)) * (0.4 + leader.size * 0.5 + this.m.size), back = (fear || call ? 0.35 : 0.75 + 0.28 * this.i) * (0.4 + leader.size * 0.6 + 0.6 * this.m.size);
    if (this.kind === "aunt" && defend(this, dt, 9)) return this.show(dt);
    if (this.mood === "lie" || this.mood === "suckle") { this.still(dt); this.act = { lie: 1, nurse: this.mood === "suckle" ? 1 : 0 }; return this.show(dt); }
    if (this.mood === "huddle") { const a = this.i * 2.4, d = 0.5 * (leader.size + this.m.size) + 0.1 * (this.i % 3); this.goal.set(L.x + Math.cos(a) * d, 0, L.z + Math.sin(a) * d); this.pace = this.walk; if (this.go(dt, 0.35) || (this.lay = (this.lay || 0) + dt) > 9) this.act = { lie: 1 }; return this.show(dt); } this.lay = 0;
    if (this.mood === "milk") { // walks round the sow to her belly, then drinks
      const q = teat(leader, this.i, this.m.size), way = q.side(this.pos) < 0.3 * leader.size ? q.round(this.pos) : q; this.goal.set(way.x, 0, way.z); this.pace = this.walk * 1.4; const d = flat(q, this.pos);
      if (d < 0.16) { this.still(dt); this.pos.x += (q.x - this.pos.x) * damp(5, dt); this.pos.z += (q.z - this.pos.z) * damp(5, dt); turnTo(this.m, q.yaw, damp(7, dt)); this.act = { eat: 0.3 }; } else this.go(dt, 0.06); return this.show(dt);
    }
    if (this.mood === "wallow") { this.goal.set(WALLOW.x + Math.cos(this.i * 1.6) * 0.8, 0, WALLOW.z + Math.sin(this.i * 1.6) * 0.8); this.pace = this.run * 0.6; if (this.go(dt, 0.3)) { this.act = { roll: 1 }; this.body.mud = Math.min(1, this.body.mud + dt * 0.25); } if (this.moodT < 0) this.mood = null; return this.show(dt); }
    if (this.meal) { const q = this.meal; if (!w.food.shown.includes(q)) this.meal = null; else { this.goal.set(q.x, 0, q.z); this.pace = this.run * 0.55; if (this.go(dt, 0.8 * this.m.size + 0.05)) { this.act = { eat: 1 }; if ((this.chew = (this.chew || 0) + dt) > 1.5) { this.chew = 0; this.meal = null; if (w.food.take(q)) { w.audio.eat(0.25); if (this.own) w.taught("dig"); } } } } return this.show(dt); }
    if (this.mood === "root" && far < 5) { this.still(dt); this.act = { root: 1, noseY: 0 }; if (this.body.mix.root > 0.8) this.root(dt, 0.45); if (this.moodT < 0) this.mood = null; return this.show(dt); }
    this.goal.set(L.x - leader.fwd.x * back + leader.fwd.z * slot + this.side.x, 0, L.z - leader.fwd.z * back - leader.fwd.x * slot + this.side.z); this.pace = far > 3.2 || fear ? this.run : Math.max(this.walk, Math.min(leader.speed * 1.15 + 0.2, this.run)); const there = this.go(dt, 0.35);
    if (there && this.moodT < 0) { this.moodT = rand(2, 5); if (Math.random() < 0.45) this.mood = "root"; } if (there) this.act = { sniff: this.i % 2 && Math.sin(w.time() * 0.7 + this.i) > 0.3 ? 1 : 0 };
    this.show(dt);
  }
}

/* The herd. Sows stay together for life: your mother leads, with her sister, last year's young, and this year's piglets of both. Young males leave. */
export class Family {
  constructor(w) { this.w = w; this.kin = []; this.kids = []; this.off = []; this.replies = []; this.mother = null; }
  sync() {
    const { w } = this, S = w.S, me = w.me; if (!this.mother) {
      const x = me.pos.x, z = me.pos.z, first = S.stage === "child", far = first ? 1 : 3, add = (i, kind, male, age, lead) => { if (male && !first) return; const k = new Youngster(w, x - far * (1 + 0.45 * i), z + far * (1.6 - 0.35 * (i % 4)), i, false, { kind, male, age }); k.lead = lead; this.kin.push(k); };
      this.mother = new Mother(w, x - 1.4 * far, z + 0.9 * far); add(3, "aunt", false, () => 1, "mother"); [false, false, true].forEach((m, i) => add(i, "piglet", m, (S) => S.g * (0.9 + 0.05 * i), "mother")); [false, true].forEach((m, i) => add(i, "piglet", m, (S) => S.g * (0.82 + 0.05 * i), "aunt")); [false, true].forEach((m, i) => add(5 + i, "yearling", m, (S) => Math.min(1, 0.5 + S.g * 0.7), "mother"));
      for (let i = 0; i < Math.min(2, S.daughters || 0); i++) add(7 + i, "yearling", false, () => 0.75, "mother");
    }
    const n = S.kits ? 4 : 0; while (this.kids.length < n) this.kids.push(new Youngster(w, START.x + rand(-0.5, 0.5), START.z + rand(-0.5, 0.5), this.kids.length, true, { male: this.kids.length > 1 }));
    if (!n && this.kids.length) { for (const k of this.kids) { k.own = false; if (k.male || (S.daughters || 0) >= 2) this.send(k); else { S.daughters = (S.daughters || 0) + 1; const from = S.day, g = k.body.grown; k.kind = "yearling"; k.i = 6 + S.daughters; k.lead = "mother"; k.age = (S) => Math.min(1, g + (S.day - from) * 0.12); this.kin.push(k); } } this.kids = []; }
  }
  send(k) { k.t = 0; k.meal = k.mood = null; this.off.push(k); }
  /* young males go their own way before they are grown */
  brothersLeave() { for (const k of this.kin) if (k.male) this.send(k); this.kin = this.kin.filter((k) => !k.male); }
  get aunt() { return this.kin.find((k) => k.kind === "aunt"); }
  get all() { return [this.mother, ...this.kin, ...this.kids, ...this.off, this.male].filter((b) => b && !b.gone); }
  /* A herd is never silent: everyone keeps in touch with soft grunts, less often while resting. */
  chatter(dt) {
    const quiet = ["rest", "nurse"].includes(this.mother.state) ? 3 : 1; for (const b of this.all) { if (b === this.male) continue; b.talkT ??= rand(1, 12); if ((b.talkT -= dt / quiet) < 0) { b.talkT = rand(7, 20); b.speak(b === this.mother ? 0.3 : 0.2); } }
    for (const r of this.replies) if ((r.t -= dt) < 0) r.b.speak(r.b === this.mother ? 0.6 : 0.4, true); this.replies = this.replies.filter((r) => r.t >= 0);
  }
  /* Your call: the mother first, then those closest to you. Returns how far away she is, or null when nobody hears you. */
  answer() {
    const p = this.w.me.pos, near = this.all.filter((b) => b !== this.male && !this.off.includes(b) && flat(b.pos, p) < 45).sort((a, b) => (b === this.mother) - (a === this.mother) || flat(a.pos, p) - flat(b.pos, p)).slice(0, 4); this.replies = near.map((b, i) => ({ b, t: 0.7 + i * 0.5 + rand(0, 0.25) })); return near.length ? flat(this.mother.pos, p) : null;
  }
  update(dt) {
    const { w } = this, S = w.S, me = w.me, mum = this.mother; this.sync(); this.chatter(dt); mum.update(dt); const aunt = this.aunt;
    for (const k of this.kin) {
      const g = k.age(S); if (Math.abs(g - k.body.grown) > 0.002) k.grow(g); const small = k.kind === "piglet" && S.stage === "child", lead = k.lead === "aunt" ? aunt.m : mum.m;
      if (mum.state === "nurse") k.mood = k === aunt ? (flat(k.pos, mum.pos) > 1.3 ? "suckle" : null) : small ? "milk" : k.mood; else if (mum.state === "rest") k.mood = k === aunt && flat(k.pos, mum.pos) < 2.6 && flat(k.pos, mum.pos) > 0.9 ? "lie" : "huddle"; else if (mum.state === "bath" && k.body.size < 0.75 && k.i < 4) { if (k.mood !== "wallow") { k.mood = "wallow"; k.moodT = mum.t; } } else if (["milk", "suckle", "lie", "huddle"].includes(k.mood)) k.mood = null;
      if (k.mood === "milk" && k.lead === "aunt" && aunt.mood !== "suckle") k.mood = null;
      if (!k.meal && !k.mood && Math.random() < dt * 0.2) { const q = w.food.nearest(k.pos, 1.6); if (q && flat(q, me.pos) > 2) k.meal = q; } k.update(dt, lead);
    }
    if (S.kits) for (const k of this.kids) { k.grow(S.kits.g * (0.92 + 0.04 * k.i)); if (S.kits.fed < 3) { k.mood = S.nursing ? "milk" : k.mood === "milk" ? null : k.mood; if (!S.nursing) { k.goal.set(START.x + Math.cos(k.i * 1.57) * 0.5, 0, START.z + Math.sin(k.i * 1.57) * 0.5); k.pace = k.walk; const lying = k.go(dt, 0.2); k.act = lying && flat(me.pos, START) > 1.5 ? { lie: 1 } : { gaze: 0, sniff: lying && Math.sin(w.time() + k.i * 2) > 0.4 ? 1 : 0 }; k.show(dt); continue; } } else { if (!k.meal && !k.mood && Math.random() < dt * 1.2) { const q = w.food.nearest(k.pos, 3.2); if (q && !this.kids.some((o) => o.meal === q)) k.meal = q; } if (S.rolling && flat(me.pos, k.pos) < 6 && k.mood !== "wallow") { k.mood = "wallow"; k.moodT = 7; k.meal = null; } } k.update(dt, me); }
    for (const k of this.off) { k.t += dt; k.goal.set(k.pos.x + 9 * Math.cos(k.i * 0.4), 0, k.pos.z + 9 * Math.sin(k.i * 0.4)); k.pace = k.walk; k.act = {}; k.go(dt); k.show(dt); if (k.t > 45 || flat(k.pos, me.pos) > 34) k.remove(); } this.off = this.off.filter((k) => !k.gone);
    this.suitor(dt);
  }
  /* Grown males live alone. Only in winter one joins the herd, following the smell of a grown sow. Stay near him and he stays near you. */
  suitor(dt) {
    const { w } = this, S = w.S, me = w.me, ready = S.stage === "adult" && S.season === "winter" && !S.mate && !S.kits; let b = this.male; if (ready && !b && w.active() && !w.wolf.hunting) { const a = rand(0, 6.28); b = this.male = new Beast(w, me.pos.x + Math.cos(a) * 11, me.pos.z + Math.sin(a) * 11, { grown: 1, male: true, shells: 20 }); S.court = 0; w.say("The rut has begun: a male has joined the herd. Stay close to him.", 7); w.audio.sow(0.3); }
    if (!b) return; if (b.gone) { this.male = null; return; } const far = flat(b.pos, me.pos); b.act = {}; b.t = (b.t || 0) + dt;
    if (!ready) { b.goal.set(b.pos.x * 1.4 + 9, 0, b.pos.z * 1.4 + 5); b.pace = b.walk; b.go(dt); b.show(dt); if (far > 30 || (b.off = (b.off || 0) + dt) > 40) b.remove(); return; }
    b.turnT = (b.turnT || 0) - dt; if (b.turnT < 0) { b.turnT = rand(2.5, 5); b.around = rand(0, 6.28); } b.goal.set(me.pos.x + Math.cos(b.around) * 1.25, 0, me.pos.z + Math.sin(b.around) * 1.25); b.pace = far > 4 ? b.run * 0.6 : b.walk; if (b.go(dt, 0.3)) b.act = { sniff: 1, call: Math.sin(b.t * 0.8) > 0.8 ? 1 : 0 }; if (far < 3 && w.playing()) { S.court += dt; if (Math.random() < dt * 0.35) w.audio.grunt(1.1, 0.25); } b.show(dt);
    if (S.court > 20) { S.mate = true; w.say("You are pregnant. In spring, leave the herd and sleep in your nest to give birth.", 9); w.save(); }
  }
}

/* The wolf takes piglets. It fears a grown sow that comes at it. */
export class Wolf extends Beast {
  constructor(w) { super(w, 0, 50, { def: WOLF, shells: 14 }); this.state = "away"; this.t = 200; this.body.root.visible = false; }
  get hunting() { return this.state === "stalk" || this.state === "charge"; }
  get walk() { return 1.5; }
  get run() { return 5.2; }
  prey() { const { S, me } = this.w; if (S.stage === "child") return { m: me, own: true }; const k = this.w.family.kids; return S.kits?.fed >= 3 && k.length ? k.reduce((a, b) => (flat(a.pos, this.pos) < flat(b.pos, this.pos) ? a : b)) : null; }
  start() { const p = this.w.me.pos, a = rand(0, 6.28); this.m.pos.set(p.x + Math.cos(a) * 24, 0, p.z + Math.sin(a) * 24); this.m.pos.clampLength(0, 58); this.m.pos.y = height(this.m.pos.x, this.m.pos.z); this.state = "stalk"; this.t = 60; this.w.say(this.w.S.stage === "child" ? "You smell a wolf! Run to your mother." : "A wolf is after your young! Call them with C and charge at it.", 7); this.w.audio.sow(0.4); }
  flee(text) { if (!this.hunting) return; if (text) this.w.say(text, 5); this.state = "flee"; this.t = 12; }
  update(dt) {
    const { w } = this, { S, me } = w, prey = this.prey(); this.t -= dt; this.act = {};
    if (this.state === "away") { this.body.root.visible = false; if (this.t < 0) { if (prey && S.day > 1 && w.family.mother?.state !== "nurse" && !S.busy) this.start(); else this.t = 25; } return; }
    if (this.state === "flee") { const p = me.pos; this.goal.set(this.pos.x * 2 - p.x, 0, this.pos.z * 2 - p.z); this.pace = this.run; this.go(dt); this.show(dt); if (this.t < 0) { this.state = "away"; this.t = 220 + Math.random() * 200; } return; }
    if (!prey) return this.flee(); if (this.t < 0) return this.flee("The wolf gives up"); const target = prey.m, d = flat(this.pos, target.pos), mine = flat(this.pos, me.pos), big = S.g > 0.6;
    if (big && ((mine < 2.4 && me.speed > 1.7 && me.fwd.dot(V().copy(this.pos).sub(me.pos).normalize()) > 0.3) || (S.call > 0.3 && mine < 2.6))) { S.brave = (S.brave || 0) + 1; w.audio.sow(0.9); return this.flee("You drove the wolf away"); }
    this.goal.copy(target.pos); if (this.state === "stalk") { this.pace = this.walk; if (d < 7 || this.t < 35) this.state = "charge"; } else this.pace = prey.own ? 1.9 + 1.6 * target.size : 2.9; this.go(dt, 0.4); if (this.state === "charge") this.act = { alert: 1 }; this.show(dt);
    if (d < 0.75 && this.state === "charge") { this.flee(); if (prey.own) w.caught(V().copy(me.pos).sub(this.pos).setY(0).normalize()); else { w.audio.squeal(0.4); prey.m.shove.copy(prey.m.pos).sub(this.pos).setY(0).normalize().multiplyScalar(3); S.kits.g = Math.max(0, S.kits.g - 0.03); w.say("The wolf hurt one of your young, but it got away", 6); } }
  }
}
