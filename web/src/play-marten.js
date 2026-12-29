// The life of a pine marten: it hunts mice and squirrels, on the ground and through the trees, rests in an old nest of twigs,
// finds a mate in summer and raises its young in spring. `F` is the forest that all animals share (see game.js).
import * as THREE from "three";
import { clamp, lerp, smooth, damp, rng } from "./util.js";
import { dist, height, streamDist } from "./world.js";
import { Squirrel } from "./squirrel.js";
import { Mover } from "./mover.js";
import { locate, outOf } from "./bend.js";
import { aimedLeap } from "./leap.js";
import { chase, newCam, turnCam } from "./chase.js";
import { Smell, SMELLS } from "./smell.js";
import { Neighbour, Family, MARTEN, MARTEN_BODY, inView } from "./wildlife.js";
import { Mice } from "./prey.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), SIZE = MARTEN_BODY.size, WEIGHT = 1.2, THIN = 0.0115, NOSE = 13, UP = V(0, 1, 0); // kg, radius of a branch that still carries it, reach of the nose in m
const FOOD = { mouse: { name: "mouse", energy: 0.4 }, squirrel: { name: "squirrel", energy: 0.9 } };

/* An old nest of twigs on a limb, close to the trunk. */
function lair(scene, trees) {
  const r = rng(31); let best = null;
  for (const t of trees) { const d = Math.hypot(t.x, t.z); if (!t.collider || t.v < 1 || t.v > 3 || d < 9 || d > 24 || streamDist(t.x, t.z) < 4) continue; for (const c of new Set(t.collider.skel.of.map((o) => o.c))) { if (c.level !== 1 || c.limb < 0) continue; const k = Math.min(3, c.pts.length - 2), p = outOf(t, c.pts[k]), h = p.y - t.y, flat = Math.abs(c.pts[k + 1].y - c.pts[k - 1].y) / c.pts[k + 1].distanceTo(c.pts[k - 1]), cost = Math.abs(h - 4.2) + flat * 3 + Math.abs(d - 13) * 0.15; if (h > 2.8 && (!best || cost < best.cost)) best = { cost, t, c, k, p }; } }
  const { t, c, k, p } = best, at = p.clone(); at.y += c.rad[k] * t.scale + 0.01; const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0035, 0.005, 1, 5), new THREE.MeshStandardMaterial({ color: 0x6a5038, roughness: 0.95 }), 420), M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = V(), C = new THREE.Color();
  for (let i = 0; i < m.count; i++) { const a = r() * 6.283, rim = Math.sqrt(r()), R = 0.05 + 0.2 * rim, y = -0.06 + 0.12 * rim * rim * r() + (1 - rim) * -0.02, dir = V(-Math.sin(a) + r.range(-0.5, 0.5), r.range(-0.12, 0.2), Math.cos(a) + r.range(-0.5, 0.5)).normalize(); M.compose(V(at.x + Math.cos(a) * R, at.y + y, at.z + Math.sin(a) * R), q.setFromUnitVectors(UP, dir), S.set(1, r.range(0.14, 0.34), 1)); m.setMatrixAt(i, M); m.setColorAt(i, C.setScalar(r.range(0.5, 1.25))); }
  m.castShadow = m.receiveShadow = true; scene.add(m); const ax = t.collider.axis(at.y); return Object.assign(at, { tree: t, name: "nest", out: V(at.x - ax.x, 0, at.z - ax.z).normalize() });
}

export function createMarten(F, saved = {}) {
  const { SUNRISE, T, scene, camera, trees, season, weather, look, pressed, save, squirrel } = F, bends = squirrel.bends, nest = lair(scene, trees), cam = newCam(1.5), hunter = squirrel.marten;
  const audio = Object.assign(Object.create(F.audio), { step: F.audio.paw, land: F.audio.pounce, dig: F.audio.scratch });
  const S = F.common({ energy: saved.energy ?? 0.8, carrying: null, caught: saved.caught || 0, raised: saved.raised || 0, mate: !!saved.mate, kits: saved.kits || null, court: 0, hints: saved.hints || {}, action: null, chirp: 0 });
  const [x0, z0] = saved.at || [nest.x, nest.z], me = new Mover(x0, z0), body = new Squirrel(scene, { look: MARTEN, ...MARTEN_BODY }), smell = new Smell({ scale: 0.8, linger: 15 }); if (!saved.at) me.pos.copy(nest);
  let on = false, time = 0, playing = false, slip = 0, friend = null, was = null, hush = 0; const flat = V(), mouth = V(), UPV = V();
  const say = (text, seconds) => { if (on) F.say(text, seconds); }, hint = (key, text) => { if (on && !S.hints[key]) { S.hints[key] = 1; say(text, 7); } };
  const act = (kind, seconds, done) => { S.action = { kind, t: 0, seconds, done }; };
  const nested = () => me.pos.distanceTo(nest) < 0.42, w = { scene, trees, me, camera, audio, S, say, hint, bends, weather, world: { nest, out: nest.out }, night: () => F.night, time: () => time, nested, busy: () => !!friend, active: () => on, young: { scale: 1.7, options: { look: MARTEN, marten: true } }, get focus() { return F.focus; } };
  const mice = new Mice(w), family = new Family(w), rivals = squirrel.neighbours;
  // what it carries home
  const fur = new THREE.MeshStandardMaterial({ roughness: 0.95 }), bundle = new THREE.Group(), lump = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), fur), rope = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.05, 2.4, 8), fur); lump.scale.set(0.62, 0.6, 1.25); rope.position.set(0, -0.9, 1.6); rope.rotation.x = -0.6; lump.castShadow = true; bundle.add(lump, rope); bundle.visible = false; scene.add(bundle);

  function take(kind) { S.carrying = kind; S.caught++; me.vel.multiplyScalar(0.4); audio.squeal(0.05, 2.4); audio.pick(); say(S.kits?.fed < 4 ? `You caught a ${kind}! Eat it with F, or carry it to your young.` : `You caught a ${kind}! Press F to eat it.`, 5); }
  function hunt() {
    if (S.carrying || S.action) return; const p = me.pos, r = me.grounded ? 0.28 : 0.38;
    for (const m of mice.list) if (m.state !== "in" && m.b.pos.distanceTo(p) < r) { mice.caught(m); return take("mouse"); }
    for (const n of rivals) if (!n.gone && n.m.pos.distanceTo(p) < r + 0.06) { n.gone = true; n.climb = null; return take("squirrel"); }
    if (squirrel.me.pos.distanceTo(p) < r + 0.06 && squirrel.escape(p)) { S.energy = Math.min(1, S.energy + 0.05); audio.chip(0.2); say("Your own squirrel! It tore itself free.", 5); }
  }
  function interact() {
    const home = nested(), hungry = home && S.kits?.fed < 4, free = !S.carrying, day = T.clock > 0.06 && T.clock < 0.9; let text = null, use;
    if (hungry && !free) { text = "Feed the young"; use = () => act("pick", 0.6, () => { S.carrying = null; S.kits.fed++; for (let i = 0; i < 4; i++) audio.chip(0.05, 0, i * 0.17); say(S.kits.fed < 4 ? `The young are fed (${S.kits.fed} of 4)` : "The young are strong enough to come with you. Teach them to climb and to leap!", 6); save(); }); }
    else if (home) { text = day ? "Sleep until dusk" : "Sleep until morning"; use = () => { S.fadeTo = 1; act("sleep", 1.6, () => { S.fadeTo = 0; if (day) { T.clock = 0.93; S.energy = Math.min(1, S.energy + 0.1); say("Dusk. The mice are coming out.", 5); save(); } else F.newDay(true); }); }; }
    else if (free && streamDist(me.pos.x, me.pos.z) < 1.15 && me.surface !== "tree" && !season.cold) { text = "Drink"; use = () => act("sip", 1.4, () => { S.energy = Math.min(1, S.energy + 0.04); }); }
    if (!me.grounded || S.action) text = null; F.prompt(text); if (pressed.has("KeyE") && text) use();
    if (pressed.has("KeyF") && !S.action && me.grounded) S.carrying ? act("eat", 2.6, () => { S.energy = Math.min(1, S.energy + FOOD[S.carrying].energy); S.carrying = null; save(); }) : say("Nothing to eat");
    if (pressed.has("KeyQ")) { smell.on = !smell.on; if (smell.on) hint("sniff", "Your nose finds mice and squirrels from far away. Sneak up with Ctrl, then sprint."); }
    if (pressed.has("KeyC")) { S.chirp = 0.5; audio.tone("sawtooth", [[0, 520], [0.08, 820], [0.3, 380]], 0.03); }
  }
  /* The young, the mate and the hints. */
  function year(dt) {
    if (!on || !F.playing) return; const n = season.now;
    if (n.name === "summer" && !S.mate && !S.kits && !friend && time > (year.t ??= time + 25)) { const a = Math.random() * 6.28; friend = new Neighbour(w, me.pos.x + Math.cos(a) * 6, me.pos.z + Math.sin(a) * 6, MARTEN, MARTEN_BODY); friend.friend = true; say("Another marten is interested in you. Run after it!", 7); }
    if (friend) { friend.update(dt); if (S.court > 12) { friend.friend = false; S.court = 0; S.mate = true; const f = friend; friend = null; f.c.root.visible = false; say("You found a mate! Your young will be born in spring, when you sleep in your nest.", 8); save(); } }
    if (S.kits?.fed >= 4 && S.kits.climb >= 25 && S.kits.leaps >= 5) { S.kits = null; S.raised += 3; say("Your young hunt on their own now. They set off into the forest.", 9); save(); }
  }
  /* The surface it stands on: branches give way more than under a squirrel, thin ones do not carry it at all. */
  function ride() { if (me.at?.limb >= 0 && me.tree) { const now = bends.drop(me.tree, me.at); me.pos.y -= now - (me.hang || 0); me.hang = now; } }
  function footing(dt) {
    me.tree = me.surface === "tree" && me.grounded ? trees.find((t) => t.collider === me.collider) : me.grounded ? null : me.tree; me.at = me.grounded && me.tree ? locate(me.tree, me.pos) : null;
    if (me.at?.limb >= 0) { bends.press(me, me.tree, me.at, WEIGHT, me.landed * clamp(me.up.y)); me.hang = bends.drop(me.tree, me.at); slip = me.at.r < THIN ? slip + dt : 0; if (slip > 0.45) { slip = 0; me.drop(); bends.release(me, 1); audio.rustle?.(); say("This twig is too thin for you", 3); } } else { bends.release(me, me.grounded ? 0 : 2); me.hang = 0; }
    const den = F.world.den; if (me.pos.distanceTo(den.door) < 0.2) { me.pos.addScaledVector(den.out, 0.21 - me.pos.distanceTo(den.door)); hint("narrow", "The squirrel's Kobel. You are too big for the entrance."); }
  }
  function show(dt, extra) {
    body.update(dt, { pos: me.pos, quat: me.quat, speed: me.speed / 1.55, turn: me.turn, grounded: me.grounded, carry: !!S.carrying, glide: smooth(0.5, 0.8, me.fall), ...extra });
    bundle.visible = body.root.visible && !!S.carrying; if (bundle.visible) { bundle.position.copy(body.mouth(mouth, !!extra.eat)); bundle.quaternion.copy(body.root.quaternion); bundle.rotateY(1.57); const big = S.carrying === "squirrel"; bundle.scale.setScalar((big ? 0.05 : 0.021) * (extra.eat ? 1.05 - 0.7 * (S.action.t / S.action.seconds) : 1)); fur.color.set(big ? 0x8a3f16 : 0x5a4632); }
  }
  function played(dt) {
    const K = F.held, ix = (K("KeyD", "ArrowRight") ? 1 : 0) - (K("KeyA", "ArrowLeft") ? 1 : 0), iy = (K("KeyW", "ArrowUp") ? 1 : 0) - (K("KeyS", "ArrowDown") ? 1 : 0), busy = S.action && S.action.kind !== "pick", stand = K("KeyX") && me.up.y > 0.7, sneak = K("ControlLeft", "AltLeft"), sprint = !sneak && K("ShiftLeft", "ShiftRight") && S.energy > 0.05;
    ride(); flat.set(-Math.sin(cam.yaw) * iy + Math.cos(cam.yaw) * ix, 0, -Math.cos(cam.yaw) * iy - Math.sin(cam.yaw) * ix); if (flat.lengthSq() > 1) flat.normalize(); if (busy || stand) flat.set(0, 0, 0);
    const climb = me.up.y < 0.5, speed = (sneak ? 0.7 : sprint ? 5 : smell.on ? 1.9 : 2.6) * (climb ? 0.72 : me.surface === "water" ? 0.5 : 1) * lerp(0.7, 1, smooth(0, 0.15, S.energy));
    if (pressed.has("Space") && !busy && me.grounded && aimedLeap({ me, cam, camera, trees, flat, ix, iy, sprint, power: 1.12 })) { S.energy = Math.max(0, S.energy - 0.006); if (me.leap && family.out) S.kits.leaps++; audio.step(me.surface, 3, true, weather.now.wet); }
    const pulse = body.phase * 12.566; me.step(dt, flat, speed * (1 + Math.sin(pulse) * 0.1 * smooth(0.6, 2, me.speed)), { x: busy || stand ? 0 : ix, y: busy || stand ? 0 : iy }); if (playing) S.energy = Math.max(0, S.energy - dt * (season.cold ? 1.4 : 1) * (me.speed > 3.2 ? 0.011 : me.speed > 0.3 ? 0.0022 : 0.0009)); footing(dt);
    if (me.landed > 0.6) { audio.land(me.landed * 1.3, me.surface); if (me.surface === "ground") F.dirt.spray(me.pos, V(), Math.min(14, me.landed * 4), 0.8, 0.6, 0.2); }
    if (playing && !F.flight) { interact(); hunt(); } if (S.action) { const a = S.action; a.t += dt; if (a.kind === "eat" && Math.floor(a.t * 7) !== Math.floor((a.t - dt) * 7)) audio.crunch(); if (a.t > a.seconds) { S.action = null; a.done(); } }
    const loud = me.speed > 3.2 ? 4.6 : me.speed > 1.1 ? 2.6 : me.speed > 0.2 ? 0.75 : 0.5; hush += (loud - hush) * damp(loud > hush ? 8 : 1.5, dt); mice.update(playing ? dt : 0, hush * (weather.now.rain > 0.4 ? 0.7 : 1));
    S.chirp -= dt; const kind = S.action?.kind; body.root.visible = true; show(dt, { sit: stand || kind === "eat", eat: kind === "eat", dig: kind === "pick" || kind === "sip", chirp: S.chirp > 0, thin: me.at && me.grounded ? smooth(0.06, 0.02, me.at.r) * smooth(0.3, 0.8, me.up.y) : 0, reach: me.leap && !me.grounded ? smooth(0.24, 0.1, me.leap.t) : 0 });
    if (body.stepped) audio.step(me.surface, me.speed * (sneak ? 0.4 : 1.2), Math.floor(body.phase * 2) % 2 === 1, Math.max(weather.now.wet, season.snow * 0.8));
    if (S.energy < 0.25) hint("hungry", "You are hungry. Mice live in holes at the foot of the trees. Press Q to smell them."); else if (time > (played.t ??= time + 14)) hint("mice", "Mice hear you coming. Sneak with Ctrl until you are close, then sprint into them.");
  }

  /* ---------- on its own: asleep by day, on the prowl at night. While the squirrel is played, it may come hunting (see wildlife.js) ---------- */
  const P = { state: "sleep", t: 0, goal: V() };
  function alone(dt) {
    const p = me.pos, far = p.distanceTo(F.focus), dark = T.clock > 0.97 && T.clock < SUNRISE + 0.05; let sit = false, input = null, speed = 1.9; S.energy = Math.max(0.4, S.energy - dt * 0.0008); flat.set(0, 0, 0);
    if (hunter.state !== "away") { p.copy(hunter.pos); me.up.copy(UP); me.grounded = true; me.tree = me.at = null; P.state = "prowl"; P.t = 0; body.root.visible = bundle.visible = false; return; }
    if (P.state === "sleep") { if (p.distanceTo(nest) > 0.05) { p.copy(nest); me.up.copy(UP); me.grounded = true; } sit = true; me.speed = 0; if (dark && Math.random() < dt * 0.05) P.state = far > 9 ? "prowl" : "sleep"; if (P.state === "prowl") { p.set(nest.tree.x + nest.out.x * (nest.tree.R + 0.4), 0, nest.tree.z + nest.out.z * (nest.tree.R + 0.4)); p.y = height(p.x, p.z); } }
    else if (P.state === "prowl") {
      if (!dark) P.state = "home"; if ((P.t -= dt) < 0 || Math.hypot(P.goal.x - p.x, P.goal.z - p.z) < 0.3 || me.stuck > 1.3) { if (me.stuck > 1.3 && me.surface === "tree") me.drop(); me.stuck = 0; const a = Math.random() * 6.28, d = 3 + Math.random() * 7; P.goal.set(p.x + Math.cos(a) * d, 0, p.z + Math.sin(a) * d); if (Math.hypot(P.goal.x, P.goal.z) > 30) P.goal.multiplyScalar(0.6); P.t = 9; if (Math.random() < 0.3) S.energy = Math.min(1, S.energy + 0.15); }
      flat.copy(P.goal).sub(p).setY(0).normalize();
    } else { const t = nest.tree; if (far > 9 || p.y > nest.y - 0.25) { P.state = "sleep"; S.carrying = null; } flat.set(t.x - p.x, 0, t.z - p.z).normalize(); if (me.surface === "tree") input = { x: 0, y: 1 }; if (me.stuck > 2) P.state = "sleep"; }
    if (P.state !== "sleep") { me.step(dt, flat, speed, input); me.at = null; } const near = far < 30 && inView(w, p, far); body.root.visible = near; if (near) { body.detail(far < 3 ? 16 : 7); show(dt, { sit }); }
  }
  return {
    key: "marten", get wary() { return Math.min(3.4, 0.9 + hush * 0.8); }, // a creeping marten gets close to squirrels too
    name: "Marten", S, me, body, cam, w, mice, family, rivals, P, nest, smell, range: 18, sun: [8, -0.00008, 0.006], clear: 1, ahead: 3, centre: 0.5, inside: 0, get on() { return on; }, get dof() { return 0.9 * (1 - smell.show); }, get gain() { return 1 + 0.4 * F.night; }, friend: () => friend,
    pecked(from) { if (time < (S.sore || 0) || nested()) return false; S.sore = time + 0.9; if (on) { S.energy = Math.max(0.1, S.energy - 0.03); hint("crows", "The crows drive you away from their nest."); } else if (me.surface === "tree" && me.grounded) me.drop(); return true; },
    enter() {
      on = true; body.root.visible = true; cam.last = -9; cam.yaw = Math.atan2(-me.fwd.x, -me.fwd.z); cam.pitch = 0.24; cam.target.set(0, 1e3, 0); mice.show(true); me.vel.set(0, 0, 0); year.t = undefined; const first = !S.hints.met; S.hints.met = 1; if (P.state === "home") P.state = "prowl";
      F.say(first ? "You are a pine marten. You hunt mice and squirrels, and rest in an old nest up in a tree." : nested() ? "You are the marten again, in your nest" : "You are the marten again", 5);
    },
    leave() { on = false; smell.on = false; S.action = null; F.prompt(null); bends.release(me); mice.show(false); if (friend) { friend.c.root.visible = false; friend = null; } P.state = nested() ? "sleep" : "prowl"; P.t = 0; if (me.surface === "tree" && !nested()) me.drop(); },
    turn: (dx, dy) => turnCam(cam, dx, dy, time), wheel(d) { cam.dist = clamp(cam.dist * Math.exp(d * 0.001), 0.6, 4); },
    step(dt) {
      time = F.time; playing = F.playing && on; year(dt); if (on) played(dt); else if (F.playing) alone(dt); if (F.playing) family.update(dt);
      const scents = []; if (on) { for (const m of mice.list) if (m.home.y > -50) scents.push({ kind: "mouse", pos: m.state === "in" ? m.home : m.b.pos, r: 0.12 }); for (const n of rivals) if (!n.gone) scents.push({ kind: "squirrel", pos: n.m.pos, r: 0.25 }); scents.push({ kind: "squirrel", pos: squirrel.me.pos, r: 0.25 }); if (friend) scents.push({ kind: "mate", pos: friend.m.pos, r: 0.3 }); }
      smell.update(dt, { spots: [] }, me.pos, NOSE, scents);
    },
    camera(dt) {
      const climbing = me.grounded && me.up.y < 0.62, idle = time - cam.last > (climbing ? 0.5 : 1.4), c = climbing && me.collider?.axis?.(me.pos.y), out = c ? V(me.pos.x - c.x, 0, me.pos.z - c.z) : me.up;
      cam.hang = lerp(cam.hang || 0, me.hang || 0, damp(3, dt)); UPV.copy(me.viewUp).multiplyScalar(0.14).add(V(0, 0.05 + clamp((me.hang || 0) - cam.hang, -0.14, 0.14), 0));
      chase(cam, camera, look, me.pos, dt, { up: UPV, follow: idle && me.speed > 0.4 ? (climbing ? Math.atan2(out.x, out.z) : Math.atan2(-me.fwd.x, -me.fwd.z)) : null, rate: climbing ? 2 : 0.9, pitch: climbing ? -0.12 : 0.24, clear: 0.16, fov: 52 + smooth(3, 5, me.speed) * 7 });
    },
    detail(q) { if (on) body.detail(Math.round((cam.cur < 1 ? 26 : cam.cur < 2 ? 20 : 12) * q.shells)); },
    morning(slept) {
      for (const n of rivals) n.gone = false; const n = season.now; if (slept) S.energy = on ? Math.max(0.2, S.energy - (season.cold ? 0.25 : 0.1)) : 0.8;
      if (on && S.mate && !S.kits && n.name === "spring" && slept) { S.kits = { fed: 0, climb: 0, leaps: 0 }; S.mate = false; return ["Three young were born in your nest! Bring them prey four times.", 8]; } if (S.kits && n.name === "autumn") { S.kits = null; return ["Your young have gone their own way", 6]; }
      return n.day === 1 && [{ spring: "Spring. The forest is full of mice.", summer: "Summer. Time to find a mate.", autumn: "Autumn. The mice are fat with acorns.", winter: "Winter. Hunting is hard now. Follow your nose." }[n.name], 7];
    },
    evening: "The sun is setting. Your hunting time begins.",
    hud() { const k = S.kits, note = k ? (k.fed < 4 ? `Young fed ${k.fed} / 4` : `Lesson: climbed ${Math.min(25, k.climb | 0)} / 25 m, leaps ${Math.min(5, k.leaps)} / 5`) : friend ? `Courting ${Math.min(100, Math.round((S.court / 12) * 100))}%` : S.mate ? "Expecting young" : S.raised ? `Young raised ${S.raised}` : ""; return { fact: "Caught", detail: ` ${S.caught}`, note, smells: smell.show > 0.5 ? [...(smell.kinds || [])].sort().map((q) => [SMELLS[q].color, SMELLS[q].smell]) : [] }; },
    marks: () => (friend ? [{ x: friend.m.pos.x, z: friend.m.pos.z, color: "family", r: 4.5 }] : []),
    save: () => ({ energy: S.energy, caught: S.caught, raised: S.raised, mate: S.mate, kits: S.kits, hints: S.hints, at: me.pos.distanceTo(nest) > 1 ? [me.pos.x, me.pos.z] : undefined }),
  };
}
