// The life of a red squirrel: what the player can do, its camera, its enemies, and what it does on its own while another animal is played.
// `F` is the forest that all animals share (see game.js).
import * as THREE from "three";
import { clamp, lerp, smooth, damp } from "./util.js";
import { dist, normal, height, streamDist, streamLevel, ice, START } from "./world.js";
import * as soil from "./soil.js";
import { shared } from "./materials.js";
import { Hawk } from "./props.js";
import { Squirrel } from "./squirrel.js";
import { Mover } from "./mover.js";
import { Bends, locate } from "./bend.js";
import { aimedLeap } from "./leap.js";
import { Tracks } from "./season.js";
import { Forage, FOOD } from "./forage.js";
import { eggMaterial } from "./crow.js";
import { Smell, SMELLS } from "./smell.js";
import { Neighbour, Jay, Marten, Family, DARK, inView } from "./wildlife.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), GOAL = 20, NOSE = 2, FOREIGN = 60; // food buried for the winter, reach of the nose in m, stores of other squirrels after autumn

export function createSquirrel(F, saved = {}) {
  const { SUNRISE, scene, camera, trees, season, weather, look, pressed, save } = F, world = { ...F.world, ...F.world.den }, cam = { yaw: 0.5, pitch: 0.24, dist: 0.85, cur: 0.85, target: V(), kick: 0, nest: 0 };
  // the same sounds and crumbs as for a boar, but for an animal of 300 g
  const audio = Object.assign(Object.create(F.audio), { step: F.audio.paw, land: F.audio.pounce, dig: F.audio.scratch }), dirt = { spray: (at, d, n, power) => F.dirt.spray(at, d, n, power, 0.55, 0.15) };
  const place3 = ([x, z, kind]) => ({ p: V(x, height(x, z), z), kind, vx: (Math.random() - 0.5) * 2.6, vz: (Math.random() - 0.5) * 2.6 }), old = [...Array(6)].map((_, i) => [Math.cos(i * 2.4 + 0.5) * (3.2 + i * 0.5), Math.sin(i * 2.4 + 0.5) * (3.2 + i * 0.5), i % 3 ? "acorn" : "nut"]); // left over from last winter
  const S = F.common({ carrying: null, energy: saved.energy ?? 1, buried: (saved.caches || old).map(place3), fakes: [], fooled: 0, lost: saved.lost || 0, raised: saved.raised || 0, court: 0, mate: !!saved.mate, kits: saved.kits || null, feeder: 6, thirst: 0, buds: 0, starve: 0, action: null, chirp: 0, hints: saved.hints || {}, scent: 0, foreign: (saved.foreign || []).map(place3) });
  let on = false, lent = false, time = 0, night = 0, playing = false, was = null, friend = null, eaten = 0, lastMouse = -9, danger = { t: 60, state: "away" };
  const bends = new Bends(), [x0, z0] = saved.at || [START.x - 1.6, START.z - 0.75], me = new Mover(x0, z0), body = new Squirrel(scene), forage = new Forage(scene, trees, bends), tracks = new Tracks(scene), hawk = new Hawk(scene); me.fwd.set(-0.5, 0, 0.8).normalize(); me.door = world.door;
  /* Other squirrels hide food, too: near trees, all over the part of the forest where squirrels live. */
  const hoard = (n) => { for (let i = 0; S.foreign.length < n && i < 2000; i++) { const t = trees[Math.floor(Math.random() * trees.length)], a = Math.random() * 6.28, d = t.R + 0.4 + Math.random() * 3, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (Math.hypot(x, z) < 32 && streamDist(x, z) > 1.8 && dist(x, height(x, z) + 0.05, z) > 0.03) S.foreign.push(place3([x, z, ["acorn", "acorn", "nut", "cone"][Math.floor(Math.random() * 4)]])); } }; if (!saved.foreign) hoard(FOREIGN * 0.75);
  /* The nose of a squirrel reaches only 2 m and only along the ground, and its clouds are small and faint. */
  const smell = new Smell({ scale: 0.4, strength: 1, linger: 12 }), scentOf = (b) => (b.smell ??= { kind: b.kind, on: true, items: [b], warm: 0, seed: Math.random(), sx: b.p.x + (Math.random() - 0.5) * 0.16, sz: b.p.z + (Math.random() - 0.5) * 0.16 });
  const held = new THREE.Mesh(forage.geometry("acorn"), forage.mat); held.castShadow = true; held.visible = false; scene.add(held);
  const say = (text, seconds) => { if (on) F.say(text, seconds); }, hint = (key, text) => { if (on && !S.hints[key]) { S.hints[key] = 1; say(text, 7); } };
  const act = (kind, seconds, done) => { S.action = { kind, t: 0, seconds, done }; };
  const eat = (v) => { S.energy = Math.min(1, S.energy + v); S.starve = 0; };
  const covered = () => { // is there bark, rock or the nest overhead?
    if (me.surface === "tree" && me.up.y < 0.75) return true; const p = me.pos; if (p.distanceTo(world.nest) < 0.45) return true;
    for (let h = 0.12; h < 1.6; h += 0.07) if (dist(p.x + me.up.x * 0.05, p.y + h, p.z + me.up.z * 0.05) < 0.03) return true; return false;
  };
  const scrape = () => { if (me.surface === "ground" && streamDist(me.pos.x, me.pos.z) > 1.3) soil.push(me.pos.x + me.fwd.x * 0.07, me.pos.z + me.fwd.z * 0.07, -me.fwd.x, -me.fwd.z, 0.034, 0.0022, 0.02); }; // a shallow dent

  /* Who saw this? Rivals and the jay remember where something was buried. */
  const watcher = (p) => (jay.watching && jay.pos.distanceTo(p) < 14 ? "jay" : neighbours.find((n) => n !== friend && !n.climb && !n.raid && n.m.pos.distanceTo(p) < 7) || null);
  function steal(c, who) { const list = c.fake ? S.fakes : S.buried; list.splice(list.indexOf(c), 1); if (c.fake) { S.fooled++; say(`${who} fell for your trick`); } else { S.lost++; say(`${who} stole one of your ${FOOD[c.kind].name}s`); save(); } }
  function thieves(dt) { for (const c of [...S.buried, ...S.fakes]) { if (!c.seen) continue; c.age = (c.age || 0) + dt; if (c.seen !== "jay" && !c.thief && c.age > 7 && c.p.distanceTo(me.pos) > 2.2) { if (c.seen.climb) continue; c.thief = "rival"; c.seen.raid = c; if (!c.fake) hint("raid", "A rival is after your food (red on the map). Run at it, or press C close by."); } if (c.thief === "rival" && c.seen.raid !== c) { c.thief = null; c.seen = null; } } S.fakes = S.fakes.filter((c) => (c.age = (c.age || 0) + dt * 0.5) < 60); }
  function caught(text, push) { say(text, 5); S.carrying = null; S.energy = Math.max(0.12, S.energy - 0.3); me.vel.copy(push).multiplyScalar(2.2).setY(2.6); me.grounded = false; me.leap = null; me.hold = 0.3; cam.kick = 1; }
  function interact(dt) {
    const { shrooms } = F, p = me.pos, home = cam.nested || p.distanceTo(world.nest) < 0.42, free = !S.carrying, food = free && forage.near(p, 0.21), shroom = free && season.snow < 0.4 && shrooms.find((s) => !s.eaten && Math.hypot(s.x - p.x, s.z - p.z) < 0.18 && Math.abs(s.y - p.y) < 0.2), cache = free && (S.buried.find((b) => b.p.distanceTo(p) < 0.2) || (smell.on && S.foreign.find((b) => b.smell?.scent > 0.3 && b.p.distanceTo(p) < 0.24)));
    const hungry = S.kits && S.kits.fed < 4, wet = streamDist(p.x, p.z) < 1.35 && Math.abs(p.y - streamLevel(p.x)) < 0.25 && !ice.hard; S.thirst -= dt; S.buds -= dt; let prompt = null, use = null; const crows = F.lives.crow, loot = free && crows?.loot(p);
    if (loot) { prompt = crows.covered() ? "The crow sits on its eggs" : "Steal an egg"; use = () => { if (!crows.covered()) act("pick", 1.1, () => { if (!crows.loot(me.pos)) return; crows.robbed(); S.carrying = "egg"; audio.pick(); say("You have an egg! Eat it with F when you are safe from the crows.", 6); }); }; }
    else if (food) { prompt = `Pick up ${FOOD[food.kind].name}`; use = () => act("pick", 0.32, () => { if (food.gone) return; forage.take(food); S.carrying = food.kind; audio.pick(); hint("pick", "Press E on soft ground to bury it, or F to eat it."); }); }
    else if (cache) { prompt = `Dig up ${FOOD[cache.kind].name}`; use = () => act("dig", 1, () => { const list = S.buried.includes(cache) ? S.buried : S.foreign; if (!list.includes(cache)) return; list.splice(list.indexOf(cache), 1); if (list === S.foreign) say(`You found another squirrel's ${FOOD[cache.kind].name}`); S.carrying = cache.kind; audio.pick(); save(); }); }
    else if (shroom) { prompt = "Nibble mushroom"; use = () => act("eat", 1.8, () => { eat(0.3); shroom.eaten = true; shrooms.mesh.setMatrixAt(shroom.i, new THREE.Matrix4().makeScale(0, 0, 0)); shrooms.mesh.instanceMatrix.needsUpdate = true; }); }
    else if (home && hungry && !free) { prompt = "Feed the young"; use = () => act("pick", 0.5, () => { S.carrying = null; S.kits.fed++; audio.crunch(); for (let i = 0; i < 5; i++) audio.chip(0.05, 0, i * 0.16); say(S.kits.fed < 4 ? `The young are fed (${S.kits.fed} of 4)` : "The young are strong enough to come with you. Teach them to climb and to leap!", S.kits.fed < 4 ? 3 : 8); save(); }); }
    else if (home) { prompt = "Sleep until morning"; use = () => { S.fadeTo = 1; act("sleep", 1.6, () => { S.fadeTo = 0; F.newDay(true); }); }; }
    else if (free && S.feeder > 0 && p.distanceTo(world.garden.feeder) < 0.3) { prompt = "Eat seeds"; use = () => act("eat", 2.2, () => { eat(0.28); S.feeder--; }); }
    else if (free && wet && S.thirst < 0) { prompt = "Drink"; use = () => act("sip", 1.8, () => { eat(0.06); S.thirst = 60; }); }
    else if (free && season.now.name === "spring" && S.buds < 0 && me.at && me.at.sec >= 0 && me.at.u > 0.3) { prompt = "Eat fresh buds"; use = () => act("eat", 1.6, () => { eat(0.14); S.buds = 18; }); }
    else if (!free && S.carrying !== "egg" && me.surface === "ground" && !cam.nested) prompt = `Bury ${FOOD[S.carrying].name}`; // E digs, as for the boar
    if (!me.grounded || S.action) prompt = null;
    F.prompt(prompt);
    if (pressed.has("KeyE") && prompt && use) use();
    if (pressed.has("KeyF") && !S.action && me.grounded) free ? say("Nothing to eat") : act("eat", 2.8, () => { eat(FOOD[S.carrying].energy); S.carrying = null; });
    else if (pressed.has("KeyE") && !use && !S.action && me.grounded && !cam.nested) {
      if (S.carrying === "egg") say("An egg cannot be buried. Eat it with F."); else if (me.surface !== "ground") say("Find soil to dig in");
      else act("dig", 1.3, () => { const at = me.pos.clone().addScaledVector(me.fwd, 0.09), seen = watcher(at), who = seen === "jay" ? "The jay" : "A rival"; if (!S.carrying) { if (seen) { S.fakes.push({ p: at, fake: true, seen }); say(`${who} thinks you buried something here`); } return; } S.buried.push({ ...place3([at.x, at.z, S.carrying]), seen }); S.carrying = null; save(); say(seen ? `${who} saw that! Stay close, or fake another hole with E.` : S.buried.length === GOAL ? "Your winter store is full. Well done!" : "Buried"); });
    }
    if (pressed.has("KeyQ")) { smell.on = !smell.on; if (smell.on) hint("sniff", "Your nose finds food buried within 2 m: your own and that of other squirrels. Dig where the scent rises."); }
    if (pressed.has("KeyC")) { S.chirp = 0.55; for (let i = 0; i < 4; i++) audio.chip(0.16, 0, i * 0.13); }
    // in the cold, buried food is found by its smell
    let near = 9; if (free) for (const b of S.buried) near = Math.min(near, b.p.distanceTo(p)); S.scent = season.cold ? clamp(1 - (near - 0.15) / 2.6) : 0;
  }
  /* Season, hunger, mate, young. */
  function year(dt) {
    if (forage.season !== season.now.name) forage.turn(season.now.name); if (was !== season.now.name && !season.cold) S.court = 0; was = season.now.name; if (!playing) return;
    if (S.energy <= 0) { if ((S.starve += dt) > 6) { S.starve = 0; S.fadeTo = 1; act("sleep", 1.6, () => { S.fadeTo = 0; me.pos.copy(world.nest); me.up.set(0, 1, 0); me.vel.set(0, 0, 0); me.at = me.tree = null; F.newDay(false); S.energy = 0.4; say("You fainted from hunger and lost a day", 6); }); } else hint("hunger", "You are starving! Find food quickly."); }
    const n = season.now, time4love = (S.day > 1 || time > 150) && !S.mate && !S.kits && ((n.name === "winter" && n.day === n.of) || (n.name === "spring" && n.day < n.of)); if (time4love && !friend && !cam.nested) { const a = Math.random() * 6.28; friend = new Neighbour(w, me.pos.x + Math.cos(a) * 5, me.pos.z + Math.sin(a) * 5); friend.friend = true; neighbours.push(friend); say("Another squirrel is interested in you. Run after it!", 7); }
    if (friend?.friend && S.court > 12) { friend.friend = false; friend.pace = null; S.mate = true; friend = null; say(n.name === "spring" ? "You found a mate! Sleep in your Kobel." : "You found a mate! In spring, sleep in your Kobel.", 8); save(); }
    if (S.kits?.fed >= 4 && S.kits.climb >= 25 && S.kits.leaps >= 5) { S.kits = null; S.raised += 3; say("Your young can climb and leap like you. They set off into the forest.", 9); save(); }
  }
  function updateHawk(dt) {
    const h = danger, p = me.pos, r = hawk.root; if (h.state !== "away" || (night < 0.2 && weather.now.rain < 0.3 && marten.state === "away")) h.t -= dt; // hawks rest at night and in the rain
    if (h.state === "away") { r.visible = false; if (h.t < 0) { Object.assign(h, { state: "circle", t: 11, a: Math.random() * 6 }); audio.hawk(0.4); say("Hawk! Hide on a trunk, under wood or rock, or in your nest.", 6); if (jay.watching) jay.scream(0.5); neighbours.forEach((n, i) => n.c.root.visible && [0, 1, 2].forEach((k) => audio.chip(0.04, i - 1, 0.4 + k * 0.16 + i * 0.07))); } return; }
    r.visible = true; const before = r.position.clone();
    if (h.state === "circle") { h.a += dt * 0.55; const R = 7 + h.t * 0.5; r.position.set(p.x + Math.cos(h.a) * R, p.y + 11 + h.t * 0.9, p.z + Math.sin(h.a) * R); hawk.pose(time, 0.12, 0); if (h.t < 0) { if (covered()) { h.state = "leave"; h.t = 6; say("The hawk lost sight of you"); } else { h.state = "dive"; h.t = 1.9; h.from = r.position.clone(); h.aim = p.clone(); audio.hawk(); } } }
    else if (h.state === "dive") { if (h.t > 0.4) h.aim.lerp(p, damp(7, dt)); const k = smooth(0, 1, 1 - h.t / 1.9); r.position.lerpVectors(h.from, h.aim, k * k); r.position.y += 0.12; hawk.pose(time, 0.05, 0.9 * (1 - smooth(0.85, 1, k)));
      if (h.t < 0) { audio.whoosh(); if (h.aim.distanceTo(p) < 0.32 && !covered()) { caught("Caught! You wriggled free.", V(Math.random() - 0.5, 0, Math.random() - 0.5).normalize()); } else say("That was close"); h.state = "leave"; h.t = 6; } }
    else { r.position.addScaledVector(V(0.6, 0.62, 0.35), dt * 7); hawk.pose(time, 0.7, 0); if (h.t < 0) { h.state = "away"; h.t = 90 + Math.random() * 110; } }
    const d = r.position.clone().sub(before); if (d.lengthSq() > 1e-6) r.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(d, V(), V(0, 1, 0))), damp(6, dt));
  }
  /* ---------- camera ---------- */
  const aimAt = V(), dir = V(), eye = V(), den = V(), via = V(), gaze = V();
  const inNest = () => { const { door, nest, out } = world, p = me.pos; return (p.x - door.x) * out.x + (p.z - door.z) * out.z < 0.03 && Math.abs(p.y - door.y) < 0.36 && Math.hypot(p.x - nest.x, p.z - nest.z) < 0.6; };
  function updateCamera(dt) {
    const nested = inNest(); if (nested && !cam.nested) { cam.settle = 1.4; cam.pitch = 0.2; } cam.nested = nested; cam.nest += ((nested ? 1 : 0) - cam.nest) * damp(nested ? 4 : 5, dt); cam.settle = Math.max(0, (cam.settle || 0) - dt);
    if (cam.settle) { const w = Math.atan2(world.out.x, world.out.z); cam.yaw += Math.atan2(Math.sin(w - cam.yaw), Math.cos(w - cam.yaw)) * damp(5, dt); } // come in looking from the entrance
    const climbing = me.grounded && me.up.y < 0.62, idle = time - lastMouse > (climbing ? 0.5 : 1.4);
    if (idle && me.speed > 0.3 && !nested) { // drift behind the squirrel, or to the outside of the trunk
      const c = climbing && me.collider?.axis?.(me.pos.y), out = c ? V(me.pos.x - c.x, 0, me.pos.z - c.z) : me.up; // seen from the trunk axis: bumps in the bark do not swing the camera
      const w = climbing ? Math.atan2(out.x, out.z) : Math.atan2(-me.fwd.x, -me.fwd.z), diff = Math.atan2(Math.sin(w - cam.yaw), Math.cos(w - cam.yaw));
      if (climbing || Math.abs(diff) < 2.4) cam.yaw += diff * damp(climbing ? 2 : 0.9, dt);
      cam.pitch += ((climbing ? -0.12 : 0.24) - cam.pitch) * damp(0.8, dt);
    }
    aimAt.copy(me.pos).addScaledVector(me.viewUp, 0.07).add(V(0, 0.035 * cam.dist / 0.6, 0)); if (!me.grounded) aimAt.addScaledVector(me.vel, 0.055); cam.hang = lerp(cam.hang || 0, me.hang || 0, damp(3, dt)); aimAt.y += clamp((me.hang || 0) - cam.hang, -0.14, 0.14); // the view swings less than the branch
    if (cam.target.distanceTo(aimAt) > 3) cam.target.copy(aimAt); cam.target.lerp(aimAt, damp(16, dt));
    dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    let t = 0.05; while (t < cam.dist) { const d = dist(cam.target.x + dir.x * t, cam.target.y + dir.y * t, cam.target.z + dir.z * t); if (d < 0.035) break; t += Math.max(0.012, (d - 0.03) * 0.8); }
    t = Math.max(0.13, Math.min(t, cam.dist)); cam.cur += (t - cam.cur) * damp(t < cam.cur ? 30 : 4, dt); eye.copy(cam.target).addScaledVector(dir, cam.cur);
    gaze.copy(cam.target);
    if (cam.nest > 0.002) { // inside, the camera hangs in the free air of the hollow and only turns; the way in leads through the entrance
      const pitch = clamp(cam.pitch, -0.35, 0.75), b = smooth(0, 1, cam.nest); dir.set(Math.sin(cam.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(cam.yaw) * Math.cos(pitch)); den.copy(world.nest).setY(world.nest.y + 0.15);
      let s = 0.04; while (s < 0.5) { const d = dist(den.x + dir.x * s, den.y + dir.y * s, den.z + dir.z * s); if (d < 0.06) break; s += Math.max(0.01, (d - 0.05) * 0.7); }
      cam.den = lerp(cam.den ?? s, s, damp(8, dt)); den.addScaledVector(dir, Math.min(s, cam.den)); via.copy(world.door).addScaledVector(world.out, 0.34).setY(world.door.y + 0.05);
      eye.multiplyScalar((1 - b) * (1 - b)).addScaledVector(via, 2 * b * (1 - b)).addScaledVector(den, b * b); aimAt.copy(world.nest).lerp(me.pos, 0.7); aimAt.y += 0.06; gaze.lerp(aimAt, b);
    }
    const free = dist(eye.x, eye.y, eye.z); if (free < 0.045) { normal(eye.x, eye.y, eye.z, dir); eye.addScaledVector(dir, 0.045 - free); } // never cut into wood
    cam.kick *= Math.exp(-4 * dt); const k = cam.kick * 0.02; camera.position.copy(eye).add(V(Math.sin(time * 60) * k, Math.cos(time * 53) * k, 0)); camera.lookAt(gaze);
    const fov = 52 + smooth(2.4, 4.2, me.speed) * 7 + cam.nest * 24; if (Math.abs(fov - camera.fov) > 0.05) { camera.fov += (fov - camera.fov) * damp(4, dt); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); shared.uSubject.value.copy(me.pos).addScaledVector(me.viewUp, 0.045).applyMatrix4(camera.matrixWorldInverse); shared.uClear.value = 0.1; look.focus = Math.max(0.15, camera.position.distanceTo(me.pos));
  }
  /* ---------- played ---------- */
  const flat = V(), mouthAt = V();
  /* Jump: a short crouch, then either a leap to the branch the player is aiming at, or a free jump. */
  const takeOff = (ix, iy, sprint) => aimedLeap({ me, cam, camera, trees, flat, ix, iy, sprint });
  /* In the nest: walk on the bed only, and find the entrance on the way out. */
  function denMove(f) {
    const { nest, out } = world, x = me.pos.x - nest.x, z = me.pos.z - nest.z, o = x * out.x + z * out.z, l = x * out.z - z * out.x; let a = f.x * out.x + f.z * out.z, b = f.x * out.z - f.z * out.x;
    if (o > 0.17 || a > 0.35) b = clamp(-l * 7, -0.6, 0.6); // in line with the entrance
    else { const r = Math.hypot(o, l), away = (a * o + b * l) / Math.max(r, 1e-3); if (r > 0.1 && away > 0) { const k = away * smooth(0.1, 0.17, r); a -= (o / r) * k; b -= (l / r) * k; } }
    f.set(out.x * a + out.z * b, 0, out.z * a - out.x * b);
  }
  /* What it stands on: a branch that gives way, a trunk, or the ground. */
  function footing(dt) {
    me.tree = me.surface === "tree" && me.grounded ? trees.find((t) => t.collider === me.collider) : me.grounded ? null : me.tree;
    me.at = me.grounded && me.tree ? locate(me.tree, me.pos) : null; const on = me.at?.limb >= 0, before = on ? bends.drop(me.tree, me.at) : 0;
    if (on) bends.press(me, me.tree, me.at, undefined, me.landed * clamp(me.up.y)); else bends.release(me, me.grounded ? 0 : 2);
    bends.update(dt); me.hang = on ? bends.drop(me.tree, me.at) : 0; me.pos.y -= me.hang - before; // the branch carries the squirrel along
  }
  function carry(kind) {
    const eating = kind === "eat"; held.visible = !!S.carrying || eating; if (S.carrying) held.geometry = forage.geometry(S.carrying), held.material = S.carrying === "egg" ? eggMaterial() : forage.mat;
    if (held.visible) { held.position.copy(body.mouth(mouthAt, eating)); held.quaternion.copy(body.root.quaternion); held.rotateZ(eating ? 1.57 + Math.sin(time * 2.2) * 0.7 : 1.57); held.scale.setScalar((FOOD[S.carrying] ?? FOOD.acorn).scale * (eating ? 1.05 - 0.6 * (S.action.t / S.action.seconds) : 0.85)); }
  }
  function prints() {
    if (body.stepped) { const hind = Math.floor(body.phase * 2) % 2 === 1; audio.step(cam.nested ? "ground" : me.surface, cam.nested ? 0.3 : me.speed, hind, cam.nested ? 0 : Math.max(weather.now.wet, season.snow * 0.8)); if (hind && me.surface === "ground" && season.snow > 0.35 && !cam.nested) tracks.add(me.pos, me.up, me.fwd); if (me.surface === "ground" && me.speed > 3) dirt.spray(me.pos, me.fwd.clone().multiplyScalar(-1), 2, 0.6); }
  }
  function played(dt) {
    const K = F.held, ix = (K("KeyD", "ArrowRight") ? 1 : 0) - (K("KeyA", "ArrowLeft") ? 1 : 0), iy = (K("KeyW", "ArrowUp") ? 1 : 0) - (K("KeyS", "ArrowDown") ? 1 : 0);
    const busy = S.action && S.action.kind !== "pick", sprint = K("ShiftLeft", "ShiftRight") && S.energy > 0.05, stand = K("KeyX") && me.up.y > 0.7;
    flat.set(-Math.sin(cam.yaw) * iy + Math.cos(cam.yaw) * ix, 0, -Math.cos(cam.yaw) * iy - Math.sin(cam.yaw) * ix); if (flat.lengthSq() > 1) flat.normalize(); if (busy || stand) flat.set(0, 0, 0);
    const climb = me.up.y < 0.5, speed = (K("ControlLeft", "AltLeft") ? 0.45 : sprint ? 4 : smell.on ? 1.2 : 2) * (climb ? 0.72 : me.surface === "water" ? 0.5 : 1) * (1 - 0.5 * cam.nest) * lerp(0.7, 1, smooth(0, 0.15, S.energy));
    if (cam.nested) denMove(flat);
    if (pressed.has("Space") && !busy && !cam.nested) { if (me.grounded && !S.coil) S.coil = 0.085; }
    if (S.coil && (S.coil = Math.max(0, S.coil - dt)) === 0) { if (takeOff(ix, iy, sprint)) { S.energy = Math.max(0, S.energy - 0.008); if (me.leap && family.out) S.kits.leaps++; audio.step(me.surface, 3, true, weather.now.wet); } }
    if (!me.grounded && !me.leap && me.up.y > 0.5 && !K("Space") && me.vel.y > 1.4 && playing) me.vel.y -= 14 * dt; // short press, short hop
    const pulse = body.phase * 12.566, drive = speed * (1 + Math.sin(pulse) * (climb ? 0.24 : 0.1) * smooth(0.4, 1.6, me.speed)); // every push of the hind legs shows
    me.step(dt, flat, drive * (S.coil ? 0.5 : 1), { x: busy || stand ? 0 : ix, y: busy || stand ? 0 : iy }); if (playing) S.energy = Math.max(0, S.energy - dt * (season.cold ? 1.5 : 1) * (me.speed > 2.6 ? 0.012 : me.speed > 0.2 ? 0.0026 : 0.0008));
    footing(dt);
    const thin = me.grounded && me.at ? smooth(0.05, 0.016, me.at.r) * smooth(0.3, 0.8, me.up.y) : 0; if (me.landed > 0.6) S.wobble = thin * Math.min(1, me.landed * 0.5); S.wobble = (S.wobble || 0) * Math.exp(-1.6 * dt);
    if (me.landed > 0.6) { audio.land(me.landed, me.surface); if (me.surface === "ground") dirt.spray(me.pos, V(), Math.min(14, me.landed * 4), 0.7); }
    if (playing && !F.flight) { interact(dt); thieves(dt); }
    if (S.action) { const a = S.action; a.t += dt; if (a.kind === "dig") { if (Math.floor(a.t * 11) !== Math.floor((a.t - dt) * 11)) { audio.dig(); scrape(); dirt.spray(me.pos.clone().addScaledVector(me.fwd, 0.055), me.fwd.clone().multiplyScalar(-1), 6, 0.75); } } if (a.kind === "eat" && Math.floor(a.t * 8) !== Math.floor((a.t - dt) * 8)) audio.crunch(); if (a.t > a.seconds) { S.action = null; a.done(); } }
    S.chirp -= dt; const kind = S.action?.kind;
    body.update(dt, { pos: me.pos, quat: me.quat, speed: me.speed, turn: me.turn, grounded: me.grounded, sit: stand || kind === "eat", eat: kind === "eat", dig: kind === "dig" || kind === "pick" || kind === "sip", chirp: S.chirp > 0, carry: !!S.carrying, coil: S.coil ? 1 : 0, thin, wobble: S.wobble, glide: smooth(0.5, 0.8, me.fall), reach: me.leap && !me.grounded ? smooth(0.24, 0.1, me.leap.t) : 0 });
    carry(kind); prints();
  }

  /* ---------- on its own ---------- */
  /* It looks for food, buries some in autumn, digs it up when hungry, climbs, rests, and spends the night in its Kobel. */
  const P = { state: "idle", t: 1, age: 0 }, UP = V(0, 1, 0), begin = (state, t = 0, more) => Object.assign(P, { state, t, age: 0, ...more });
  const put = (q, home) => { me.pos.copy(q); if (!home) me.pos.y = height(q.x, q.z); me.up.copy(UP); me.vel.set(0, 0, 0); me.grounded = true; me.leap = null; me.tree = me.at = null; };
  const closest = (list, at, r) => { let best = null; for (const q of list) { const d = at(q).distanceTo(me.pos); if (d < r) { r = d; best = q; } } return best; };
  function choose() {
    const p = me.pos, autumn = season.now.name === "autumn";
    if (S.carrying) return autumn && S.energy > 0.6 && S.buried.length < GOAL ? wander("bury", 1.5 + Math.random() * 3) : begin("eat", 3);
    if (S.energy < 0.5 && S.buried.length) { const c = closest(S.buried, (b) => b.p, 60); if (c) return begin("dig", 1, { c }); }
    if (S.energy < 0.85 || (autumn && S.buried.length < GOAL)) { const item = closest(forage.list.filter((a) => !a.gone && !a.tree && a !== P.skip), (a) => a.p, 14); if (item) return begin("fetch", 0, { item }); }
    if (Math.random() < 0.3) { const tree = closest(trees.filter((t) => t.collider && t.v < 5), (t) => V(t.x, p.y, t.z), 9); if (tree) return begin("climb", 4 + Math.random() * 6, { tree, top: Math.min(p.y + 1.5 + Math.random() * 2.5, tree.y + tree.H * 0.6) }); }
    wander("walk", 1.5 + Math.random() * 5);
  }
  function wander(state, d) { const a = Math.random() * 6.28, goal = V(me.pos.x + Math.cos(a) * d, 0, me.pos.z + Math.sin(a) * d); if (Math.hypot(goal.x, goal.z) > 26) goal.multiplyScalar(0.6); begin(state, 1.3, { goal }); }
  function alone(dt) {
    const p = me.pos, far = p.distanceTo(F.focus), dark = S.clock > 0.98 && S.clock < SUNRISE, unseen = far > 9, pose = {}; let speed = 1.9, input = null; P.age += dt; flat.set(0, 0, 0); cam.nested = inNest();
    const to = (q, stop = 0.1) => { flat.set(q.x - p.x, 0, q.z - p.z); const d = flat.length(); if (d < stop) flat.set(0, 0, 0); else flat.divideScalar(d); return d < stop; };
    if (dark && !["home", "sleep", "down"].includes(P.state)) begin(me.tree ? "down" : "home");
    if (me.stuck > 1.3 && P.state !== "home" && P.state !== "out") { me.stuck = 0; if (P.state === "climb") P.top = p.y - 0.05; else { if (me.tree && me.grounded) me.drop(); if (P.state !== "down") begin("idle", 0.5, { skip: P.item }); } } // got nowhere: rest, let go, or think again
    const foe = F.hunted && !cam.nested && P.state !== "sleep" && far < (P.state === "flee" ? 8 : F.shy) ? F.focus : null; if (foe && P.state !== "flee") { begin("flee", 0, { calm: 0 }); S.carrying = null; F.audio.chip(0.1); }
    if (P.state === "flee") { // from the marten: up a tree, and off it again when the hunter gets close
      P.t -= dt; P.calm = foe ? 0 : P.calm + dt; speed = 3.9; if (P.calm > 2.5 || P.age > 40) begin(me.tree ? "down" : "idle", 0.5); else if (me.tree) { if (foe && far < 1 && P.t < 0 && me.grounded) { P.t = 2.5; P.tree = null; me.drop(); me.vel.add(V().copy(p).sub(foe).setY(0).normalize().multiplyScalar(2.2)); } else if (p.y < me.tree.y + me.tree.H * 0.6 && foe) { to(me.tree, 0); input = { x: 0, y: 1 }; } }
      else if (foe) { P.tree = P.t > 0 ? null : (P.tree ??= closest(trees.filter((t) => t.collider && t.v < 4 && Math.hypot(t.x - foe.x, t.z - foe.z) > Math.hypot(t.x - p.x, t.z - p.z)), (t) => V(t.x, p.y, t.z), 9)); if (P.tree) to(P.tree, 0); else flat.copy(p).sub(foe).setY(0).normalize(); }
    }
    else if (P.state === "idle") { Object.assign(pose, { sit: P.sit }); if ((P.t -= dt) < 0) choose(); }
    else if (P.state === "walk") { if (to(P.goal, 0.15) || P.age > 8) begin("idle", 1 + Math.random() * 4, { sit: Math.random() < 0.6 }); }
    else if (P.state === "fetch") { speed = 2.2; if (P.item.gone) begin("idle"); else if (to(P.item.p, 0.11)) { forage.take(P.item); S.carrying = P.item.kind; begin("idle", 0.5); } else if (P.age > 12) begin("idle", 0, { skip: P.item }); }
    else if (P.state === "bury") { if (to(P.goal, 0.15) || P.age > 8) { if (me.surface !== "ground") return choose(); pose.dig = true; if ((P.t -= dt) < 0) { const at = p.clone().addScaledVector(me.fwd, 0.09); S.buried.push(place3([at.x, at.z, S.carrying])); S.carrying = null; begin("idle", 2); } } }
    else if (P.state === "dig") { speed = 2.2; if (!S.buried.includes(P.c) || P.age > 45) begin("walk", 0, { goal: p.clone() }); else if (to(P.c.p, 0.12)) { pose.dig = true; if ((P.t -= dt) < 0) { S.buried.splice(S.buried.indexOf(P.c), 1); S.carrying = P.c.kind; begin("eat", 3); } } }
    else if (P.state === "eat") { pose.sit = pose.eat = true; if ((P.t -= dt) < 0) { if (S.carrying) eat(FOOD[S.carrying].energy); S.carrying = null; begin("idle", 1.5); } }
    else if (P.state === "climb") { if (p.y < P.top && P.age < 9) { to(P.tree, 0); speed = 2.4; } else if ((P.t -= dt) < 0) begin("down"); }
    else if (P.state === "down") { const t = me.tree; if (!t && me.grounded && me.up.y > 0.8) begin("idle", 1); else if (t) { to(t, 0); if (!(me.at?.limb >= 0)) flat.negate(); if (P.age > 20) { if (unseen) put(p); else if (me.grounded) me.jump(2); P.age = 12; } } }
    else if (P.state === "home") { // up the old oak and in through the entrance
      const { door, out } = world, foot = V(door.x + out.x * 0.35, 0, door.z + out.z * 0.35); speed = 2.4; if (p.distanceTo(door) < 0.17 || (P.age > 35 && unseen) || P.age > 90) { put(world.nest, true); begin("sleep"); } else if (me.tree === trees[0] || Math.hypot(foot.x - p.x, foot.z - p.z) < 0.3) { to(trees[0], 0); input = { x: 0, y: 1 }; } else to(foot, 0);
    } else if (P.state === "sleep") { if (!dark && S.clock < 0.95) begin("out"); }
    else if (P.state === "out") { if (!cam.nested) begin("down"); else if (P.age > 9) { put(V(world.door.x + world.out.x * 0.4, 0, world.door.z + world.out.z * 0.4)); begin("idle", 2); } else { flat.copy(world.out).setY(0).normalize(); denMove(flat); speed = 1; } }
    me.step(dt, flat, speed, input); footing(dt); if (Math.hypot(p.x, p.z) > 90 || !Number.isFinite(p.y)) put(world.nest, true);
    body.root.visible = far < 30 && inView(w, p, far); body.detail(far < 2.5 ? 18 : far < 8 ? 10 : 4); body.update(dt, { pos: p, quat: me.quat, speed: me.speed, turn: me.turn, grounded: me.grounded, sit: pose.sit && me.up.y > 0.8, eat: pose.eat, dig: pose.dig, carry: !!S.carrying });
    held.visible = body.root.visible && !!S.carrying; if (held.visible) { held.geometry = forage.geometry(S.carrying), held.material = S.carrying === "egg" ? eggMaterial() : forage.mat; held.position.copy(body.mouth(mouthAt, !!pose.eat)); held.quaternion.copy(body.root.quaternion); held.rotateZ(1.57); held.scale.setScalar(FOOD[S.carrying].scale * 0.85); } S.energy = Math.max(0.35, S.energy - dt * 0.0012); if (far < 4 && body.stepped) audio.step(me.surface, me.speed, Math.floor(body.phase * 2) % 2 === 1, weather.now.wet);
  }

  const w = { scene, trees, me, camera, audio, S, say, hint, bends, weather, world, steal, caught, has: (c) => S.buried.includes(c) || S.fakes.includes(c), night: () => night, time: () => time, nested: () => cam.nested, busy: () => danger.state !== "away" || !!friend?.friend, active: () => on, shy: () => F.shy, hunted: () => F.hunted, lair: () => F.lives?.marten?.me.pos, get focus() { return F.focus; } };
  const neighbours = [[1.2, 4.6], [-5, 2.5], [6, -7]].map(([x, z], i) => new Neighbour(w, x, z, i === 1 ? DARK : undefined)), jay = (w.jay = new Jay(w)), marten = new Marten(w), family = new Family(w);

  const api = {
    key: "squirrel", name: "Squirrel", S, me, body, cam, w, P, forage, bends, jay, marten, family, neighbours, range: 14, sun: [6.5, -0.00006, 0.004], clear: 1, danger: () => danger, friend: () => friend, takeOff,
    nest: Object.assign(world.nest, { name: "Kobel" }), get on() { return on; }, smell, get inside() { return cam.nest; }, get dof() { return (1 - 0.6 * cam.nest) * (1 - smell.show); }, get gain() { return 1 + 0.55 * cam.nest; }, ahead: 2.5, centre: 0.5,
    enter() { on = true; lent = false; body.root.visible = true; lastMouse = -9; cam.nested = inNest(); cam.nest = cam.nested ? 1 : 0; cam.yaw = Math.atan2(-me.fwd.x, -me.fwd.z); cam.pitch = 0.24; cam.target.set(0, 1e3, 0); S.coil = 0; const first = !S.hints.met; S.hints.met = 1; F.say(first ? "You are a red squirrel. A few stores from last winter are still in the ground (dots on the map)." : S.bitten ? "You are the squirrel again. The marten nearly got you." : eaten ? `A wild boar found ${eaten === 1 ? "one" : eaten} of your stores` : cam.nested ? "You are the squirrel again, in your Kobel" : "You are the squirrel again", 5); eaten = 0; S.bitten = 0; },
    leave() { on = false; smell.on = false; S.action = null; S.coil = 0; S.scent = 0; F.prompt(null); bends.release(me); hawk.root.visible = false; danger = { t: 60, state: "away" }; if (marten.state !== "away") { marten.state = "away"; marten.t = 260; } for (const c of S.buried) c.seen = c.thief = null; S.fakes = []; for (const n of neighbours) n.raid = null; begin(inNest() ? "sleep" : me.tree ? "down" : "idle", 1); },
    turn(dx, dy) { cam.yaw -= dx * 0.0024; cam.pitch = clamp(cam.pitch + dy * 0.0021, -1.25, 1.35); if (Math.abs(dx) + Math.abs(dy) > 1) lastMouse = time; },
    wheel(d) { cam.dist = clamp(cam.dist * Math.exp(d * 0.001), 0.28, 2.6); },
    /* a boar dug up a store */
    raided(c) { const i = S.buried.indexOf(c); if (i < 0) return; S.buried.splice(i, 1); S.lost++; if (on) say("A wild boar found one of your stores"); else eaten++; },
    /* a blow from a crow: it costs strength, and the third in a row costs the grip */
    pecked(from) { if (time < (S.sore || 0) || cam.nested) return false; S.sore = time + 0.8; S.blows = time - (S.blow || -9) < 7 ? (S.blows || 0) + 1 : 1; S.blow = time; if (on) S.energy = Math.max(0.1, S.energy - 0.05); audio.chip(0.18); audio.chip(0.13, 0, 0.11); if (S.blows >= 3 && me.grounded && me.surface !== "ground") { S.blows = 0; me.drop(); me.vel.add(V().copy(me.pos).sub(from).setY(0).normalize().multiplyScalar(1.6)); say("The crow knocked you off the tree!", 4); } else if (on) hint("pecked", "The crows peck at you! Slip round to the other side of the trunk."); if (!on) begin(me.tree ? "down" : "idle", 1); return true; },
    /* it is the one that searches the caterpillar's bush: meanwhile its own body stays out of sight */
    lend(v) { lent = v; if (v) body.root.visible = held.visible = false; },
    /* the marten got hold of it: it always tears itself free, but that costs strength */
    escape(from) { if (time < (S.safe || 0) || cam.nested) return false; S.safe = time + 25; S.energy = Math.max(0.35, S.energy - 0.25); S.bitten = 1; if (me.grounded) me.drop(); me.vel.copy(me.pos).sub(from).setY(0).normalize().multiplyScalar(4).setY(2.4); begin("flee", 2.5, { calm: 0, tree: null }); return true; },
    step(dt) {
      time = F.time; night = F.night; playing = F.playing && on; year(dt); if (on) played(dt); else if (F.playing && !lent) alone(dt);
      if (F.playing || on) { neighbours.forEach((n) => n.update(dt)); family.update(dt); } if (F.playing) jay.update(dt); if (playing) { marten.update(dt); updateHawk(dt); }
      forage.update(dt, F.focus); tracks.update(season.snow); F.world.garden.show(S.feeder / 6);
      const low = me.pos.y - height(me.pos.x, me.pos.z) < 0.5; smell.update(dt, { spots: [...S.buried, ...S.foreign].map(scentOf) }, me.pos, on && low ? NOSE : 0, []);
    },
    camera: (dt) => updateCamera(dt),
    detail(q) { if (on) body.detail(Math.round((cam.cur < 0.5 ? 26 : cam.cur < 1 ? 20 : 12) * q.shells)); },
    /* a new morning; winter nights cost strength, others restore it */
    morning(slept) {
      S.feeder = 6; if (season.now.name === "autumn") hoard(FOREIGN); if (slept) S.energy = season.cold ? Math.max(0.15, S.energy - 0.3) : 1; danger = { t: 60, state: "away" }; const n = season.now;
      if (on && S.mate && !S.kits && n.name === "spring" && slept) { S.kits = { fed: 0, climb: 0, leaps: 0 }; S.mate = false; return ["Three young were born in your Kobel! Bring them food four times.", 8]; } if (on && S.kits && n.name === "autumn") { S.kits = null; return ["Your young have left the nest", 6]; }
      return n.day === 1 && [{ autumn: "Autumn. Bury as much as you can before the snow.", winter: "Winter. Follow your nose to the food you buried. The bird feeder in the garden helps, too.", spring: "Spring. The buds are fresh.", summer: "Summer. Enjoy it, autumn comes soon." }[n.name], 7];
    },
    evening: "The sun is setting. You can sleep in your nest, or stay out under the moon.",
    hud() { const kits = S.kits, note = kits ? (kits.fed < 4 ? `Young fed ${kits.fed} / 4` : `Lesson: climbed ${Math.min(25, kits.climb | 0)} / 25 m, leaps ${Math.min(5, kits.leaps)} / 5`) : friend?.friend ? `Courting ${Math.min(100, Math.round((S.court / 12) * 100))}%` : S.raised ? `Young raised ${S.raised}` : ""; return { fact: "Buried", detail: season.now.name === "autumn" ? ` ${S.buried.length} / ${GOAL}` : ` ${S.buried.length}`, note, scent: season.cold && !S.carrying ? S.scent : null, smells: smell.show > 0.5 ? [...(smell.kinds || [])].sort().map((q) => [SMELLS[q].color, SMELLS[q].smell]) : [] }; },
    marks: () => [...S.buried.map((b) => (b.thief ? { x: b.p.x, z: b.p.z, color: "danger", r: 5 } : season.cold ? { x: b.p.x + b.vx, z: b.p.z + b.vz, color: "acorn", vague: 2.4 } : { x: b.p.x, z: b.p.z, color: "acorn", r: 2.2 })), ...(marten.state === "hunt" ? [{ x: marten.pos.x, z: marten.pos.z, color: "danger", r: 5 }] : [])],
    save: () => ({ energy: S.energy, caches: S.buried.map((b) => [+b.p.x.toFixed(2), +b.p.z.toFixed(2), b.kind]), foreign: S.foreign.map((b) => [+b.p.x.toFixed(2), +b.p.z.toFixed(2), b.kind]), lost: S.lost, raised: S.raised, mate: S.mate, kits: S.kits, hints: S.hints, at: Math.hypot(me.pos.x, me.pos.z) > 1.6 ? [me.pos.x, me.pos.z] : undefined }),
  };
  return api;
}
