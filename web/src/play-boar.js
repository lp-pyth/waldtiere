// The life of a wild boar: what the player can do, how she grows, her camera, and what she does on her own while another animal is played.
// `F` is the forest that all animals share (see game.js).
import * as THREE from "three";
import { clamp, lerp, smooth, damp } from "./util.js";
import { dist, normal, height, streamDist, mudAt, ice, START, WALLOW } from "./world.js";
import * as soil from "./soil.js";
import { shared } from "./materials.js";
import { Animal } from "./animal.js";
import { Walker, separate } from "./walker.js";
import { Food, FOOD } from "./food.js";
import { Smell, SMELLS } from "./smell.js";
import { Family, Wolf, Youngster, teat } from "./herd.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), flat2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const YEARLING = 0.4, ADULT = 0.7, LESSONS = { smell: 3, dig: 6, wallow: 1 };

export function createBoar(F, saved = {}) {
  const { DAY, NIGHT, scene, camera, trees, season, weather, audio, dirt, look, pressed, save } = F, GROWING = 5.2 * (DAY + NIGHT), KIDS = 2.6 * (DAY + NIGHT); // seconds until fully grown, until the young can leave
  const world = { nest: V(START.x, height(START.x, START.z), START.z) }, cam = { yaw: 2.4, pitch: 0.24, zoom: 1, cur: 1.2, target: V(), kick: 0, up: 0 };
  const S = F.common({ g: 0, energy: 0.8, stage: "child", eaten: 0, dug: 0, raised: 0, mate: false, daughters: 0, kits: null, hints: {}, ...saved, action: null, call: 0, court: 0, starve: 0, milk: 0, season: "spring", get busy() { return !on; } }); // g: growth 0..1
  let on = false, time = 0, night = 0, playing = false, stroke = 0, left = null, lastMouse = -9;
  const [x0, z0, yaw0] = saved.at || [START.x + 0.2, START.z + 0.1, 0.6], body = new Animal(scene, { shells: 26, grown: S.g }), me = new Walker(x0, z0, body.size, yaw0); body.mud = saved.mud || 0; cam.yaw = yaw0 + Math.PI;
  const food = new Food(scene, trees), smell = new Smell();
  const say = (text, seconds) => { if (on) F.say(text, seconds); }, hint = (key, text, seconds = 7) => { if (!on || S.hints[key]) return false; S.hints[key] = 1; say(text, seconds); return true; };
  const act = (kind, seconds, done) => { S.action = { kind, t: 0, seconds, done }; };
  const eat = (v) => { S.energy = Math.min(1, S.energy + v / (0.45 + 0.75 * me.size)); S.starve = 0; };
  const weight = () => 95 * me.size ** 3;

  /* One push of a snout into the ground. Small and young animals dig shallow, frost makes the soil hard. */
  function dig(at, m, power, who) {
    const hard = (season.cold ? 0.45 : 1) * (1 + 0.3 * weather.now.wet) * power, s = m.size, r = lerp(0.042, 0.115, s) * (0.85 + Math.random() * 0.3); if (streamDist(at.x, at.z) < 1.3) return;
    const covered = 1 - soil.bareAt(at.x, at.z); soil.push(at.x, at.z, m.fwd.x, m.fwd.z, r, lerp(0.016, 0.036, s) * hard, lerp(0.095, 0.3, s)); F.world.blocks.uproot(at.x, at.z, r * 1.2);
    const near = at.distanceTo(F.focus); if (near < 9) { dirt.spray(at.clone().setY(height(at.x, at.z) + 0.02), m.fwd.clone().multiplyScalar(0.5 + 0.4 * s), Math.round(4 + 6 * s), 0.6 + 0.5 * s, 0.5 + 0.8 * s, covered * 0.6 * (1 - season.snow)); if (near < 5) audio.dig(s * power, weather.now.wet); }
    if (who === body) food.search(at.x, at.z); const found = food.uncover(at.x, at.z, r); if (who !== body || !found.length) return; S.ate = true; S.found = 0.9; // stop and look at it
    S.dug += found.length; audio.grunt(me.size, 0.22); say(`Found: ${FOOD[found[0].kind].name}. Tap E to eat, or keep holding it.`, 3);
  }
  /* Every hoof that comes down leaves a print in soft ground and makes a sound. */
  function footfall(who, far = 0) {
    const { m, body: b } = who, s = m.size, wet = Math.max(weather.now.wet, season.snow > 0.3 ? 1 : 0, mudAt(m.pos.x, m.pos.z)); b.steps.forEach((L, i) => { if (m.surface === "ground" || m.surface === "mud") { const soft = Math.max(wet, soil.bareAt(L.w.x, L.w.z)); if (soft > 0.25) soil.hoof(L.w.x, L.w.z, m.fwd.x, m.fwd.z, 0.6 + 0.6 * s, (0.006 + 0.016 * s) * soft); } if (!i && far < 6) audio.step(m.surface, s, m.speed, wet, 1 / (1 + far * 0.8)); });
  }
  /* The voice of an animal in the forest: softer and duller from far away, and from the side where it stands. */
  function voice(m, gain, answer) {
    const far = m.pos.distanceTo(F.focus), g = gain * Math.min(1, 6 / (far + 3)), side = m.pos.clone().sub(camera.position).normalize().dot(V(1, 0, 0).applyQuaternion(camera.quaternion)), o = { pan: clamp(side * Math.min(1, far / 3), -0.8, 0.8), tone: 12000 / (1 + far * 0.1) }; if (g < 0.02) return;
    if (m.size < 0.55) answer || Math.random() < 0.25 ? audio.squeal(g * 0.45, 1.5 - m.size * 0.6, o) : audio.grunt(m.size, g * 0.8, o); else answer ? audio.sow(g, o) : audio.grunt(m.size, g, o);
  }
  /* The young learned something. */
  function taught(what) { const k = S.kits; if (!k || k.fed < 3 || k[what] >= LESSONS[what]) return; k[what]++; if (k[what] === LESSONS[what]) { say({ smell: "Your young can now find food by smell", dig: "Your young have learned what is good to eat", wallow: "Your young love the mud" }[what], 5); save(); } }
  function caught(push) { say("The wolf got hold of you, but you tore yourself free. Stay near your mother!", 7); S.energy = Math.max(0.12, S.energy - 0.3); me.shove.copy(push).multiplyScalar(4); audio.squeal(0.5, 1.2); cam.kick = 1; S.action = null; }
  const w = { scene, trees, me, body, camera, audio, S, food, say, hint, save, caught, taught, dig, footfall, voice, time: () => time, night: () => night, playing: () => playing, active: () => on, get focus() { return F.focus; } };
  const family = (w.family = new Family(w)), wolf = (w.wolf = new Wolf(w)); family.sync();

  function interact(dt) {
    const { shrooms } = F, p = me.pos, tip = body.snout(V()), free = !S.action, mum = family.mother, atNest = flat2(p, world.nest) < 0.9 + 0.4 * me.size, mud = mudAt(p.x, p.z) > 0.35, wet = streamDist(p.x, p.z) < 1.5 && !ice.hard, reach = 0.22 + 0.42 * me.size, open = food.nearest(me.ahead(0.72), reach), shroom = season.snow < 0.4 && shrooms.find((s) => !s.eaten && Math.hypot(s.x - tip.x, s.z - tip.z) < 0.14 + 0.22 * me.size);
    S.milk -= dt; S.call -= dt; S.thirst = (S.thirst || 0) - dt; const belly = mum.state === "nurse" && teat(mum.m, 3, me.size), milk = belly && S.stage === "child" && S.milk < 0 && flat2(p, mum.pos) < 1.6, nurse = S.kits?.fed < 3 && flat2(p, world.nest) < 1.6 && S.milk < 0; let text = null, use = null;
    if (open) { text = `Eat ${FOOD[open.kind].name}`; use = () => act("eat", 0.95, () => { if (!food.take(open)) return; eat(FOOD[open.kind].food); S.g = Math.min(1, S.g + 0.0022); S.eaten++; S.fed = true; if (open.kind === "truffle") say("A truffle! Nothing smells better.", 4); }); }
    else if (milk && belly.side(p) < 0.2) text = "Walk round to her belly"; 
    else if (milk) { text = "Drink milk"; use = () => act("milk", 5, () => { eat(0.4); S.milk = 40; S.g = Math.min(1, S.g + 0.008); }); }
    else if (nurse) { text = "Lie down and nurse"; use = () => { S.nursing = true; act("nurse", 9, () => { S.nursing = false; S.kits.fed++; S.kits.g = Math.min(1, S.kits.g + 0.035); S.milk = 25; S.energy = Math.max(0.1, S.energy - 0.12); say(S.kits.fed < 3 ? `The piglets are full (${S.kits.fed} of 3). Eat something yourself, then come back.` : "Your young are strong enough to follow you. Lead them to the herd and show them how to find food!", 8); save(); }); }; }
    else if (atNest && (S.clock > 0.8 || (S.mate && S.season === "spring") || S.energy > 0.4)) { text = "Sleep until morning"; use = () => { S.fadeTo = 1; act("sleep", 1.9, () => { S.fadeTo = 0; F.newDay(true); }); }; }
    else if (mud) { text = "Wallow in the mud"; use = () => { S.rolling = true; act("roll", 4.5, () => { S.rolling = false; hint("mud", "The mud protects you from heat and flies. You use less energy while it lasts."); if (S.kits?.fed >= 3) taught("wallow"); save(); }); }; }
    else if (shroom) { text = "Eat mushroom"; use = () => act("eat", 0.9, () => { eat(0.09); S.eaten++; S.fed = true; shroom.eaten = true; shrooms.mesh.setMatrixAt(shroom.i, new THREE.Matrix4().makeScale(0, 0, 0)); shrooms.mesh.instanceMatrix.needsUpdate = true; }); }
    else if (wet && S.thirst < 0) { text = "Drink"; use = () => act("eat", 1.8, () => { eat(0.05); S.thirst = 60; }); }
    if (!free || !me.grounded || smell.on && !open) text = null; F.prompt(text);
    if (pressed.has("KeyE") && text) { use?.(); S.ate = true; S.found = 0; } else if (S.found > 0 && (S.found -= dt) <= 0 && F.held("KeyE") && open && free) use(); // still holding E: eat, then dig on
    if (S.ate && !(S.found > 0) && !S.action && S.fed) { S.ate = S.fed = false; } if (!F.held("KeyE")) S.ate = false;
    // rooting: hold E and walk; the snout ploughs a furrow
    const soft = me.surface === "ground" || me.surface === "mud"; S.rooting = free && !S.ate && F.held("KeyE") && me.grounded && soft && !me.swim; if (F.held("KeyE") && pressed.has("KeyE") && !text && !soft) say("Find soil to dig in");
    if (S.rooting && body.mix.root > 0.75 && (stroke -= dt) < 0) { stroke = 0.13; dig(tip, me, 1, body); S.energy = Math.max(0, S.energy - 0.0005); }
    if (pressed.has("KeyQ")) { smell.on = !smell.on; if (smell.on) hint("sniff", "Each colour is one kind of food. It rises roughly above it once you are near and lingers a while behind you.", 8); }
    if (pressed.has("KeyC") && S.call <= 0) { S.call = 1.4; me.size < 0.55 ? audio.squeal(0.18, 1.5 - me.size * 0.6) : audio.sow(0.45); const far = family.answer(), child = S.stage === "child"; if (far === null) say("No answer. The herd is too far away to hear you."); else if (far > 7) say(mum.come() ? `${child ? "Your mother" : "The herd"} answers and comes to you` : "The herd answers from far away"); else if (!mum.nurse()) say(!child ? "The herd answers" : mum.nursed > 0 ? "Your mother has just fed you" : "Your mother answers"); }
    // lesson: when you sniff close to buried food, the young come and sniff too
    if (S.kits?.fed >= 3 && smell.show > 0.8 && smell.near?.d < 2.2 && smell.near.spot !== S.lesson && family.kids.some((k) => flat2(k.pos, p) < 4)) { S.sniffed = (S.sniffed || 0) + dt; if (S.sniffed > 2) { S.sniffed = 0; S.lesson = smell.near.spot; for (const k of family.kids) { k.mood = null; k.act = { sniff: 1 }; } taught("smell"); } }
  }
  /* Growing up, hunger, seasons. */
  function life(dt) {
    if (S.season !== season.now.name || food.season !== season.now.name) { S.season = season.now.name; food.turn(S.season); } if (!F.playing) return;
    const calm = smooth(0.12, 0.5, S.energy); S.g = Math.min(1, S.g + (dt / GROWING) * calm); body.grow(S.g); me.size = body.size; if (S.kits?.fed >= 1) S.kits.g = Math.min(1, S.kits.g + dt / KIDS);
    if (!on) { S.energy += (0.65 - S.energy) * damp(0.02, dt); S.starve = 0; }
    const hot = S.season === "summer" ? 1.35 : season.cold ? 1.5 : 1, use = me.speed > 2.4 * Math.sqrt(me.size) + 0.4 ? 0.0055 : S.rooting ? 0.0022 : me.speed > 0.2 ? 0.0019 : 0.001; if (on) S.energy = Math.max(0, S.energy - dt * use * (season.cold ? hot : lerp(hot, 0.8, body.mud))); body.mud = Math.max(0, body.mud - dt * (0.0025 + 0.02 * weather.now.rain + (me.surface === "water" ? 0.12 : 0)));
    if (S.stage === "child" && S.g >= YEARLING) { S.stage = "yearling"; family.brothersLeave(); say("You are a yearling now. Your brothers set off on their own; sows stay with the herd for life.", 9); save(); }
    if (S.stage === "yearling" && S.g >= ADULT) { S.stage = "adult"; say("You are a grown sow now. In winter, a male will visit the herd.", 9); save(); }
    if (S.kits?.fed >= 3 && Object.keys(LESSONS).every((k) => S.kits[k] >= LESSONS[k]) && S.kits.g >= 0.33) { S.kits = null; S.raised += 4; say("Your young are grown. The sons leave, the daughters stay with the herd.", 10); audio.sow(0.4); save(); }
    if (S.energy <= 0) { if ((S.starve += dt) > 8) { S.starve = 0; S.fadeTo = 1; act("sleep", 1.9, () => { S.fadeTo = 0; me.pos.copy(world.nest); F.newDay(false); S.energy = 0.45; say("You fainted from hunger and lost a day", 6); }); } else hint("hunger", "You are starving! Find food quickly."); }
    // the first steps, one hint after another
    if (S.stage === "child" && time > (S.tip ?? 9) && time > S.message) { S.tip = time + 14; hint("follow", "This is your herd: your mother, her sister, last year's young and the piglets of both. Follow your mother, she breaks the ground open.") || (S.energy < 0.7 && hint("milk", "Hungry? Press C near your mother and she lies down to nurse you.")) || (time > 30 && hint("nose", "Press Q to smell what lies hidden in the ground.")) || (S.hints.sniff && !S.dug && hint("dig", "Hold E to dig with your snout. Keep walking to plough on.")); }
  }
  /* ---------- camera ---------- */
  const aimAt = V(), dir = V(), eye = V();
  function updateCamera(dt) {
    const s = me.size, want = (0.62 + 2.45 * s) * cam.zoom * (S.rooting ? 0.86 : 1), idle = time - lastMouse > 1.6;
    if (idle && me.speed > 0.35 * s) { const to = Math.atan2(-me.fwd.x, -me.fwd.z), d = Math.atan2(Math.sin(to - cam.yaw), Math.cos(to - cam.yaw)); if (Math.abs(d) < 2.2) cam.yaw += d * damp(0.75, dt); }
    aimAt.copy(me.pos).addScaledVector(me.fwd, 0.2 * s); aimAt.y += (0.58 + 0.12 * cam.zoom) * s - (S.rooting ? 0.16 * s : 0); if (cam.target.distanceTo(aimAt) > 5) cam.target.copy(aimAt); cam.target.lerp(aimAt, damp(11, dt));
    const cast = (pitch) => { dir.set(Math.sin(cam.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(cam.yaw) * Math.cos(pitch)); let t = 0.1; while (t < want) { const d = dist(cam.target.x + dir.x * t, cam.target.y + dir.y * t, cam.target.z + dir.z * t); if (d < 0.05) break; t += Math.max(0.02, (d - 0.04) * 0.8); } return t; };
    // a tree behind the boar: look down from above, so the camera stays out of the fur
    const need = Math.min(want, 1.75 * s); let up = 0; while (cast(cam.pitch + up) < need && cam.pitch + up < 1.3) up += 0.12; cam.up += (up - cam.up) * damp(up > cam.up ? 9 : 2, dt); let t = cast(Math.min(1.4, cam.pitch + cam.up));
    t = Math.max(0.95 * s, Math.min(t, want)); cam.cur += (t - cam.cur) * damp(t < cam.cur ? 16 : 3, dt); eye.copy(cam.target).addScaledVector(dir, cam.cur); const free = dist(eye.x, eye.y, eye.z); if (free < 0.07) { normal(eye.x, eye.y, eye.z, dir); eye.addScaledVector(dir, 0.07 - free); }
    cam.kick *= Math.exp(-4 * dt); const k = cam.kick * 0.03; camera.position.copy(eye).add(V(Math.sin(time * 60) * k, Math.cos(time * 53) * k, 0)); camera.lookAt(cam.target);
    const fov = 50 + smooth(2.5, 6, me.speed) * 7; if (Math.abs(fov - camera.fov) > 0.05) { camera.fov += (fov - camera.fov) * damp(4, dt); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); shared.uSubject.value.copy(me.pos).setY(me.pos.y + 0.45 * s).applyMatrix4(camera.matrixWorldInverse); shared.uClear.value = 0.12 + 0.34 * s; look.focus = Math.max(0.3, camera.position.distanceTo(me.pos));
  }
  /* ---------- played ---------- */
  const wish = V();
  function played(dt) {
    if (playing && !F.flight) interact(dt); const K = F.held, ix = (K("KeyD", "ArrowRight") ? 1 : 0) - (K("KeyA", "ArrowLeft") ? 1 : 0), iy = (K("KeyW", "ArrowUp") ? 1 : 0) - (K("KeyS", "ArrowDown") ? 1 : 0), kind = S.action?.kind, s = me.size;
    wish.set(-Math.sin(cam.yaw) * iy + Math.cos(cam.yaw) * ix, 0, -Math.cos(cam.yaw) * iy - Math.sin(cam.yaw) * ix); if (wish.lengthSq() > 1) wish.normalize(); if (S.action) wish.set(0, 0, 0);
    const sprint = K("ShiftLeft", "ShiftRight") && S.energy > 0.05, speed = (S.rooting ? 0.13 + 0.17 * s : K("ControlLeft", "AltLeft") ? 0.35 + 0.4 * s : smell.on && !sprint ? 0.6 + 0.6 * s : sprint ? 2.4 + 3.6 * s : 1.0 + 0.95 * s) * lerp(0.7, 1, smooth(0, 0.15, S.energy));
    if (pressed.has("Space") && !S.action && playing && me.jump()) S.energy = Math.max(0, S.energy - 0.006); me.step(dt, wish, speed); if (me.landed > 1) audio.land(s);
    if (S.action) { const a = S.action; a.t += dt; const tick = (f) => Math.floor(a.t * f) !== Math.floor((a.t - dt) * f); if (a.kind === "milk") { const q = teat(family.mother.m, 3, s), k = damp(5, dt); me.pos.x += (q.x - me.pos.x) * k; me.pos.z += (q.z - me.pos.z) * k; me.yaw += Math.atan2(Math.sin(q.yaw - me.yaw), Math.cos(q.yaw - me.yaw)) * k; } if (a.kind === "milk" && tick(1.3)) audio.grunt(s, 0.1); if (a.kind === "eat" && tick(3)) audio.eat(0.3); if (a.kind === "roll") { body.mud = Math.min(1, body.mud + dt * 0.3); if (tick(3)) { audio.splash(); soil.flatten(me.pos.x, me.pos.z, 0.25 + 0.45 * s, 0.25); dirt.spray(me.pos.clone().setY(me.pos.y + 0.1), V(), 8, 1.1, 0.7 + s); } if (tick(0.8)) audio.grunt(s, 0.3); } if (a.kind === "nurse" && tick(0.7)) audio.grunt(1, 0.18); if (a.t > a.seconds) { S.action = null; a.done(); } }
    body.update(dt, { pos: me.pos, quat: me.quat, speed: me.speed, turn: me.turn, grounded: me.grounded, vy: me.vy, root: S.rooting ? 1 : 0, noseY: -0.03 * s, sniff: smell.on && !sprint ? 1 : 0, eat: kind === "eat" ? 1 : kind === "milk" ? 0.3 : 0, lie: kind === "nurse" || kind === "sleep", nurse: kind === "nurse", roll: kind === "roll", call: S.call > 0 ? 1 : 0, alert: wolf.hunting ? 1 : 0 }); if (body.steps.length) footfall({ m: me, body });
    if (smell.on && Math.floor(time * 0.45) !== Math.floor((time - dt) * 0.45)) audio.grunt(s, 0.07, { tone: 1800 });
    if (me.speed > 2.2 && me.surface === "ground" && body.steps.length) dirt.spray(me.pos, me.fwd.clone().multiplyScalar(-0.8), 2, 0.7, 0.4 + 0.6 * s, 0.7);
  
  }

  /* ---------- on her own ---------- */
  /* She stays with the herd like any other of its young, or keeps her newborn warm in the nest. */
  const self = Object.assign(Object.create(Youngster.prototype), { w, body, m: me, shells: 20, goal: V(), pace: 1, act: {}, wish: V(), wait: 0, stroke: 0, i: 4, own: false, kind: "piglet", side: V(), veer: 0, mood: null, moodT: 2 });
  function alone(dt) {
    const mum = family.mother, near = mum.state; self.act = {};
    if (S.kits && S.kits.fed < 3) { self.goal.copy(world.nest); self.pace = self.walk * 1.3; if (self.go(dt, 0.35)) self.act = { lie: 1, nurse: 1 }; return self.show(dt); }
    const small = S.stage === "child"; self.kind = small ? "piglet" : "yearling"; self.i = small ? 3 : 4;
    if (near === "nurse" && small) self.mood = "milk"; else if (near === "rest") self.mood = "huddle"; else if (["milk", "huddle"].includes(self.mood)) self.mood = null;
    if (!self.meal && !self.mood && Math.random() < dt * 0.2) self.meal = food.nearest(me.pos, 1.6); self.update(dt, mum.m); me.size = body.size;
  }

  const api = {
    key: "boar", name: "Wild boar", S, me, body, cam, w, food, smell, family, wolf, range: 20, sun: [8, -0.00008, 0.006], clear: 1.35,
    nest: Object.assign(world.nest, { name: "nest" }), get on() { return on; }, get inside() { return 0.35 * smell.show; }, get dof() { return 0.8 - 0.8 * smell.show; }, gain: 1, get ahead() { return 1.4 + 2.2 * me.size; }, centre: 0.6,
    dig, taught,
    enter() {
      on = true; self.meal = self.mood = null; body.root.visible = true; lastMouse = -9; cam.yaw = me.yaw + Math.PI; cam.pitch = 0.24; cam.target.set(0, 1e3, 0); food.stores(F.stores(), F.raided); const grown = left && left !== S.stage; left = null; const first = !S.hints.met; S.hints.met = 1;
      F.say(first && S.stage === "child" ? "You are a piglet in a herd of wild boar. Stay close to your mother." : grown ? { yearling: "Time has passed: you are a yearling now, and your brothers have left.", adult: "Time has passed: you are a grown sow now." }[S.stage] : S.kits ? "Your young are waiting for you" : S.stage === "child" ? "You are the piglet again, with your herd" : "You are the boar again, with your herd", 5);
    },
    leave() { on = false; left = S.stage; S.action = null; S.nursing = S.rolling = S.rooting = false; smell.on = false; F.prompt(null); if (wolf.hunting) wolf.flee(); },
    turn(dx, dy) { cam.yaw -= dx * 0.0024; cam.pitch = clamp(cam.pitch + dy * 0.0021, -0.35, 1.3); if (Math.abs(dx) + Math.abs(dy) > 1) lastMouse = time; },
    wheel(d) { cam.zoom = clamp(cam.zoom * Math.exp(d * 0.001), 0.5, 2.4); },
    step(dt) {
      time = F.time; night = F.night; playing = F.playing && on; life(dt); if (on) played(dt); else if (F.playing) alone(dt);
      if (F.playing) { family.update(dt); wolf.update(dt); separate([{ pos: me.pos, size: S.action ? me.size * 0.6 : me.size }, ...family.all.filter((b) => b.mood !== "milk").map((b) => b.m)]); }
      food.reach = 0.72 * lerp(0.095, 0.3, me.size); food.update(dt, F.focus);
      const scents = on ? family.all.filter((b) => b.pos && flat2(b.pos, me.pos) > 2.5).map((b) => ({ kind: b === family.male ? "mate" : "family", pos: b.pos, r: 0.3 })) : []; if (on && wolf.hunting) scents.push({ kind: "danger", pos: wolf.pos, r: 0.6 }); smell.update(dt, food, me.pos, 5 + 4 * me.size, scents);
    },
    camera: (dt) => updateCamera(dt),
    detail(q) { if (on) body.detail(Math.round((cam.cur < 1.2 ? 24 : 20) * q.shells)); },
    /* a new morning; returns what there is to say */
    morning(slept) {
      if (slept) { const calm = smooth(0.1, 0.5, S.energy); S.g = Math.min(1, S.g + (NIGHT / GROWING) * calm); if (S.kits) S.kits.g = Math.min(1, S.kits.g + NIGHT / KIDS); S.energy = Math.max(0.2, S.energy - (season.cold ? 0.3 : 0.15)); } soil.heal(0.1); food.draw(); const n = season.now;
      if (on && S.mate && n.name === "spring" && slept) { S.mate = false; S.kits = { fed: 0, smell: 0, dig: 0, wallow: 0, g: 0 }; audio.squeal(0.15, 1.35); return ["Four striped piglets were born in the night! Lie down with them and nurse them.", 9]; }
      return n.day === 1 && [{ spring: "Spring. The ground is soft and full of roots and grubs.", summer: "Summer. A mud bath keeps you cool and the flies away.", autumn: "Autumn. Acorns are falling. Eat as much as you can.", winter: "Winter. The ground is hard. Follow your nose." }[n.name], 7];
    },
    evening: "The sun is setting. Sleep in the nest, or forage under the moon.",
    hud() {
      const k = S.kits, stage = { child: "Piglet", yearling: "Yearling", adult: "Sow" }[S.stage], kg = weight(), kinds = smell.show > 0.5 ? [...(smell.kinds || [])].sort() : [];
      const note = k ? (k.fed < 3 ? `Nursed ${k.fed} / 3` : `Lessons: smell ${k.smell} / 3, food ${k.dig} / 6, mud ${k.wallow} / 1`) : family.male && S.court ? `Courting ${Math.min(100, Math.round(S.court * 5))}%` : S.mate ? "Expecting young" : S.raised ? `Young raised ${S.raised}` : "";
      return { fact: stage, detail: `, ${kg < 10 ? kg.toFixed(1) : Math.round(kg)} kg`, note, smells: kinds.map((q) => [SMELLS[q].color, SMELLS[q].smell]) };
    },
    marks: () => [{ ...WALLOW, color: "mud", r: 7 }, ...family.all.map((b) => ({ x: b.pos.x, z: b.pos.z, color: "family", r: b.m.size > 0.6 ? 4.5 : 2.5 })), ...(wolf.hunting ? [{ x: wolf.pos.x, z: wolf.pos.z, color: "danger", r: 5 }] : [])],
    save() { const { g, energy, stage, eaten, dug, raised, daughters, mate, kits, hints } = S; return { g, energy, stage, eaten, dug, raised, daughters, mate, kits, hints, mud: body.mud, at: [me.pos.x, me.pos.z, me.yaw] }; },
  };
  return api;
}
