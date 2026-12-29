// The forest of the animals: loading, light, clock, weather and the main loop. Each animal lives in its own file (play-boar.js, play-squirrel.js);
// one is played, the others go on with their day by themselves, and Tab changes over.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { clamp, lerp, smooth, damp } from "./util.js";
import { dist, normal, height, layoutTrees, place, streamDist, streamLevel, streamZ, ice, START, RADIUS } from "./world.js";
import * as soil from "./soil.js";
import { growTree } from "./trees.js";
import { shared, leafMaterial, leafDepth, clearView } from "./materials.js";
import { makeLitter, makeGrass, makeFlowers, Blocks, scatterPlants, scatterRocks, hollowLog, mushrooms } from "./scatter.js";
import { carve, openBark, hollowMesh } from "./hollow.js";
import { bendable } from "./bend.js";
import { Ground } from "./ground.js";
import { mushroomMesh, FallingLeaves, Dirt, dustMotes } from "./props.js";
import { Minimap } from "./map.js";
import { makeNest } from "./nest.js";
import { Post } from "./post.js";
import { Weather } from "./weather.js";
import { Audio } from "./audio.js";
import { Quality } from "./quality.js";
import { Season, shedding } from "./season.js";
import { makeWater, makeGarden, needleTextures } from "./places.js";
import { Photo } from "./photo.js";
import { createBoar } from "./play-boar.js";
import { createMarten } from "./play-marten.js";
import { createButterfly } from "./play-butterfly.js";
import { createCrow } from "./play-crow.js";
import { createSquirrel } from "./play-squirrel.js";

const $ = (id) => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), KEY = "waldtiere";
const DAY = 400, NIGHT = 160; // seconds of light and of night
const SUNSET = 1.05, SUNRISE = 1.42, WRAP = 1.5; // on the clock: 0 = morning, 1 = evening

/* ---------- renderer, lights ---------- */
const canvas = $("view"), renderer = new THREE.WebGLRenderer({ canvas, powerPreference: "high-performance", antialias: false });
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(52, 1, 0.025, 260);
const makeSun = (range, size, bias, nb, radius) => { const l = new THREE.DirectionalLight(0xffffff, 1); l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 190 }); l.shadow.bias = bias; l.shadow.normalBias = nb; l.shadow.radius = radius; l.shadow.autoUpdate = false; l.range = range; scene.add(l, l.target); return l; };
const sun = makeSun(8, 4096, -0.00008, 0.006, 3), wide = makeSun(64, 4096, -0.0005, 0.05, 1.5); wide.color.set(0);
const post = new Post(renderer, sun, wide), audio = new Audio();
const look = { sunDir: V(0.4, 0.7, 0.3).normalize(), sunColor: new THREE.Color(), fogColor: new THREE.Color(), fog: 0.0075, shaft: 0.012, focus: 0.7, dof: 1, exposure: 1.25, fade: 1, tint: V(1, 1, 1), sat: 1.14, sniff: 0 };

/* ---------- loading ---------- */
const manager = new THREE.LoadingManager(); let share = 0;
const progress = (v, text) => { share = Math.max(share, v); $("bar").style.width = `${share * 100}%`; if (text) $("status").textContent = text; };
manager.onProgress = (_, done, total) => progress(0.45 * (done / Math.max(total, 45)));
const breathe = () => new Promise((r) => setTimeout(r, 0));

async function loadTextures() {
  const L = new THREE.TextureLoader(manager), T = {}, get = (key, file, srgb, wrap = true) => L.loadAsync(`assets/textures/${file}.jpg`).then((t) => { if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = wrap ? 6 : 1; T[key] = t; });
  const sets = { g0: "forest_leaves_04", g1: "leaves_forest_ground", g2: "brown_mud_leaves_01", oak: "jolcham_oak_bark_01", willow: "bark_willow_02", brown: "bark_brown_02", plank: "brown_planks_03", tiles: "clay_roof_tiles_02", pebble: "dry_river_pebbles", soil: "brown_mud_dry", mud: "brown_mud_03" };
  await Promise.all([...Object.entries(sets).flatMap(([k, f]) => [get(k, `${f}_diffuse`, true), ...(k === "mud" ? [] : [get(`${k}n`, `${f}_nor_gl`)])]), ...["oak", "willow", "brown"].map((k) => get(`${k}r`, `${sets[k]}_arm`)), get("leafColor", "leaves_color", true, false), get("leafAlpha", "leaves_alpha", false, false)]);
  return T;
}
async function loadModels() {
  const G = new GLTFLoader(manager), L = new THREE.TextureLoader(manager), out = {};
  const alpha = { fern_02: 1, nettle_plant: 1, shrub_sorrel_01: 1, weed_plant_02: 1 };
  await Promise.all(["fern_02", "nettle_plant", "periwinkle_plant", "shrub_sorrel_01", "weed_plant_02", "tree_stump_01", "dead_tree_trunk_02", "rock_moss_set_01", "rock_moss_set_02", "dry_branches_medium_01", "garden_gnome"].map(async (n) => {
    const { scene: s } = await G.loadAsync(`assets/models/${n}/${n}.gltf`); out[n] = []; s.traverse((o) => { if (o.isMesh) { o.material.metalness = 0; o.material.metalnessMap = null; out[n].push(o); } });
    const mat = out[n][0].material; if (alpha[n]) { mat.alphaMap = await L.loadAsync(`assets/models/${n}/textures/alpha.jpg`); mat.alphaMap.flipY = false; }
    for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
  }));
  return out;
}

/* ---------- world ---------- */
const trees = [];
async function build(tex, models, sdf, data) {
  const bark = (k, color) => new THREE.MeshStandardMaterial({ map: tex[k], normalMap: tex[`${k}n`], roughnessMap: tex[`${k}r`], aoMap: tex[`${k}r`], normalScale: new THREE.Vector2(1.7, 1.7), color });
  const barks = [bark("oak", 0xffffff), bark("brown", 0xf4eee4), bark("willow", 0xe2e2da)];
  const kinds = [
    { seed: 4, H: 24, R: 0.8, base: 2.4, spread: 9.5, limbs: 24, leaf: 0, bark: 0, gold: 0.14, tint: 0xc4d29a }, // old oak
    { seed: 21, H: 21, R: 0.44, base: 3.2, spread: 6.4, limbs: 19, leaf: 0, bark: 0, gold: 0.1, tint: 0xb4c88c, twigs: 5 }, // oak
    { seed: 33, H: 24, R: 0.4, base: 4, spread: 6.2, limbs: 21, leaf: 1, bark: 2, gold: 0.26, tint: 0xd8e6a8, twigs: 5 }, // beech
    { seed: 47, H: 15, R: 0.25, base: 2.6, spread: 5.2, limbs: 16, leaf: 1, bark: 1, gold: 0.6, tint: 0xe6e8a0, twigs: 5 }, // hornbeam
    { seed: 58, H: 7, R: 0.095, base: 1.3, spread: 2.2, limbs: 11, leaf: 1, bark: 2, gold: 0.08, tint: 0xc8e090, twigs: 4, keep: 0.6 }, // young beech, holds on to its brown leaves
    { seed: 71, H: 3.8, R: 0.032, base: 0.4, spread: 1.5, limbs: 9, leaf: 1, bark: 1, gold: 0.3, tint: 0xcfe29a, twigs: 4 }, // hazel
    { seed: 83, H: 21, R: 0.32, base: 6.5, spread: 3.7, limbs: 30, leaf: 0, bark: 3, gold: 0, tint: 0xffffff, twigs: 5, leavesPerTwig: 5, evergreen: true }, // pine
  ], grown = [], needles = needleTextures(); barks.push(bark("brown", 0xe8a878));
  for (const [i, k] of kinds.entries()) { grown.push(growTree(k)); progress(0.5 + i * 0.05, "Growing trees"); await breathe(); }
  const spots = [{ x: 0, z: 0, yaw: 0.6, scale: 1, v: 0 }, ...layoutTrees(150, 70)];
  // the old oak has a hollow, 1.9 m up on the side facing the start
  const oakYaw = spots[0].yaw, kobel = carve(grown[0], 1.9, Math.atan2(START.z, START.x) + oakYaw), oakBark = bendable(openBark(barks[0], kobel)), bendBark = barks.map((m) => bendable(m.clone())), woodDepth = bendable(new THREE.MeshDepthMaterial());
  const foliage = (k, m) => bendable(k.evergreen ? m : shedding(m, k.keep ?? 1)), mats = kinds.map((k) => foliage(k, clearView(leafMaterial(k.evergreen ? needles : tex, k.tint, k.gold, k.evergreen)))), depths = kinds.map((k) => foliage(k, leafDepth(k.evergreen ? needles : tex)));
  for (const s of spots) {
    const t = grown[s.v], k = kinds[s.v], y = height(s.x, s.z), o = new THREE.Group(); s.R = k.R * s.scale; s.y = y; s.H = k.H * s.scale; s.crown = k.spread * s.scale * 0.8; const wood = s.v ? bendBark[k.bark] : oakBark;
    o.position.set(s.x, y, s.z); o.rotation.y = s.yaw; o.scale.setScalar(s.scale);
    const add = (g, m, d) => { const q = new THREE.Mesh(g, m); q.castShadow = q.receiveShadow = true; if (d) q.customDepthMaterial = d; o.add(q); return q; };
    s.wood = [add(t.wood, wood, woodDepth), add(t.woodFar, wood, woodDepth)]; s.leaves = t.leaves.map((g) => add(g, mats[s.v], depths[s.v]));
    if (!s.v) { o.add(hollowMesh(kobel, barks[0], tex)); s.nest = kobel.room; s.door = kobel.door; s.out = kobel.out; }
    scene.add(o); s.group = o; o.updateMatrixWorld(true); o.traverse((q) => { q.matrixAutoUpdate = false; });
    if (Math.hypot(s.x, s.z) < RADIUS + 4) s.collider = place(s.v ? t.skel : kobel.field, { x: s.x, y, z: s.z, yaw: s.yaw, scale: s.scale, r: t.radius * s.scale, top: y + k.H * s.scale + 1.5, kind: "tree", fillet: 0.12 });
    if (s.collider) s.collider.axis = (h) => t.axis((h - y) / s.scale).multiplyScalar(s.scale).applyAxisAngle(V(0, 1, 0), s.yaw).add(o.position);
    trees.push(s);
  }
  progress(0.86, "Covering the forest floor"); await breathe();
  const garden = makeGarden(scene, tex, models.garden_gnome[0]); scene.add(makeWater(look)); makeNest(scene);
  const blocks = new Blocks(scene), rocks = scatterRocks(blocks, models, sdf, data, trees), inner = bark("brown", 0x8a6a48);
  for (const [x, z, a, l, r] of [[-3.4, -3.6, 0.5, 2.6, 0.2], [14, 8, 2, 3.2, 0.24], [-16, 22, 1.2, 2.8, 0.19], [27, -6, 0.2, 3, 0.22], [-33, -14, 2.6, 3.4, 0.25]]) { hollowLog(scene, x, z, a, l, r, barks[0], inner); rocks.push({ x, z, R: l / 2 }); }
  hollowLog(scene, 1, streamZ(1), 1.45, 3.4, 0.17, barks[0], inner, streamLevel(1) + 0.3); // a log across the stream
  scatterPlants(blocks, models, [...trees, ...rocks, { ...garden, R: 6.6 }, { ...START, R: 1.2 }]);
  for (const n of ["fern_02", "nettle_plant", "weed_plant_02"]) clearView(models[n][0].material);
  const litter = makeLitter(tex), grass = makeGrass(); const flowers = makeFlowers(); scene.add(litter, grass, flowers);
  return { ground: new Ground(scene, tex), garden, blocks, flowers, litter, grass, den: { nest: trees[0].group.localToWorld(trees[0].nest.clone()), door: trees[0].group.localToWorld(trees[0].door.clone()), out: trees[0].out.clone().transformDirection(trees[0].group.matrixWorld) } };
}

/* ---------- input ---------- */
const keys = new Set(), pressed = new Set(), lives = {}; let playing = false, quit = false, active = null, flight = null;
addEventListener("keydown", (e) => { if (!playing) return; if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(e.code)) e.preventDefault(); if (!e.repeat) pressed.add(e.code); keys.add(e.code); });
addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
addEventListener("mousemove", (e) => { if (!playing || document.pointerLockElement !== canvas) return; if (photo.on) photo.turn(e.movementX, e.movementY); else if (!flight) active.turn(e.movementX, e.movementY); });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); photo.on ? photo.zoom(e.deltaY) : active?.wheel(e.deltaY); }, { passive: false });
canvas.addEventListener("click", () => { if (!playing) return; if (photo.on && document.pointerLockElement === canvas) photo.shoot = true; else lock(); });
const lock = () => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* playable with the keyboard alone */ } };
document.addEventListener("pointerlockchange", () => { if (!document.pointerLockElement && playing) pause(); });
addEventListener("keydown", (e) => { if (e.code === "Escape" && playing) pause(); });
const setPlaying = (v) => { playing = v; document.body.classList.toggle("playing", v); keys.clear(); };
const pause = () => { photo.stop(); save(); setPlaying(false); $("play").textContent = "Continue"; audio.ctx?.suspend(); choose(active.key); $("play").focus(); };
const chosen = () => document.querySelector("[name=animal]:checked").value;
const choose = (key) => { document.querySelector(`[name=animal][value=${key}]`).checked = true; document.body.dataset.animal = key; };
$("animals").addEventListener("change", () => { document.body.dataset.animal = chosen(); });
$("play").addEventListener("click", () => { const fresh = !began; began = true; setPlaying(true); canvas.focus(); lock(); audio.start(); if (chosen() !== active.key) switchTo(chosen(), fresh); });
$("reset").addEventListener("click", () => { if (confirm("Start over with all animals? Your progress, buried food and every hole you dug will be deleted.")) { quit = true; localStorage.removeItem(KEY); soil.wipe().catch(() => {}).then(() => location.reload()); } });

/* ---------- game state ---------- */
const saved = JSON.parse(localStorage.getItem(KEY) || "{}"), T = { day: saved.day || 1, clock: saved.clock ?? 0.1, fade: 1, fadeTo: 0, message: 0 }; let began = !!saved.day; // shared by all animals
/* gives the state of one animal the common clock */
const common = (s) => { for (const k of ["day", "clock", "fade", "fadeTo", "message"]) Object.defineProperty(s, k, { get: () => T[k], set: (v) => { T[k] = v; } }); return s; };
const save = () => { if (quit || !active) return; localStorage.setItem(KEY, JSON.stringify({ day: T.day, clock: T.clock, active: active.key, ...Object.fromEntries(Object.values(lives).map((l) => [l.key, l.save()])) })); soil.store().catch((e) => console.error("soil", e)); };
let time = 0, world, weather, leaves, dirt, motes, shrooms; const season = new Season(), photo = new Photo(camera, canvas), ground = V();
const say = (text, seconds = 3.5) => { $("message").textContent = text; $("message").classList.add("on"); T.message = time + seconds; };

/* A new morning for everyone. */
function newDay(slept) {
  T.day++; T.clock = 0.03; for (const s of shrooms) if (s.eaten) { s.eaten = false; shrooms.mesh.setMatrixAt(s.i, s.m); } shrooms.mesh.instanceMatrix.needsUpdate = true; season.update(0, T.day, T.clock, 0);
  const n = season.now; let news; for (const l of Object.values(lives)) { const q = l.morning(slept); if (l === active) news = q; } say(...(news || [`${n.name[0].toUpperCase()}${n.name.slice(1)}, day ${n.day} of ${n.of}`])); save();
}

/* ---------- changing over ---------- */
/* The camera flies from one animal to the other, over whatever lies between them. */
function switchTo(key, cut = false) {
  if (flight || active.key === key) return; const from = { p: camera.position.clone(), q: camera.quaternion.clone(), at: active.me.pos.clone() }, hidden = active.inside > 0.5; active.leave(); active = lives[key]; if (camera.near !== 0.025) { camera.near = 0.025; camera.updateProjectionMatrix(); } active.enter(); choose(key); aimSun(); const far = from.at.distanceTo(active.me.pos);
  if (cut) { T.fade = 1; active.camera(1); } else { flight = { from, t: 0, T: clamp(1.5 + far * 0.05, 1.7, 3.8), far }; if (hidden || active.inside > 0.5) T.fade = 1; } save();
}
function fly(dt) {
  const f = flight, k = Math.min(1, (f.t += dt) / f.T), e = smooth(0, 1, k), to = camera.position.clone(), q = camera.quaternion.clone(); camera.position.lerpVectors(f.from.p, to, e); camera.position.y += Math.sin(Math.PI * e) * Math.min(5, 0.7 + 0.16 * f.far);
  const c = camera.position, d = dist(c.x, c.y, c.z); if (d < 0.35 && e > 0.02 && e < 0.98) c.addScaledVector(normal(c.x, c.y, c.z, V()), (0.35 - Math.max(d, 0)) * Math.sin(Math.PI * e)); camera.quaternion.slerpQuaternions(f.from.q, q, e); camera.updateMatrixWorld(); if (k >= 1) flight = null;
}
const aimSun = () => { const [range, bias, nb] = active.sun, c = sun.shadow.camera; sun.range = range; Object.assign(c, { left: -range, right: range, top: range, bottom: -range }); c.updateProjectionMatrix(); sun.shadow.bias = bias; sun.shadow.normalBias = nb; sun.shadow.needsUpdate = true; };

/* ---------- light of the day ---------- */
/* clock, elevation, light colour and strength, haze colour, ambient, night. The moon takes over while the light is out. */
const SKY = [
  [0, 0.16, 0xffa860, 7.5, 0x9c8a70, 0.4, 0], [0.18, 0.5, 0xffd09a, 9.5, 0x8f9c7c, 0.55, 0], [0.5, 0.98, 0xfff0d8, 10.5, 0x8fa388, 0.62, 0], [0.78, 0.5, 0xffcb8e, 9.5, 0xa09670, 0.55, 0], [0.92, 0.22, 0xff9c50, 8, 0xb08a68, 0.44, 0], [1, 0.09, 0xff7a3c, 5, 0xa8705f, 0.32, 0.12],
  [SUNSET, 0.04, 0xff5a34, 0, 0x5c5474, 0.2, 0.6], [1.12, 0.6, 0xa9c0ff, 0.85, 0x33425f, 0.13, 1], [1.24, 0.95, 0xb4c8ff, 1.05, 0x2e3d5a, 0.12, 1], [1.37, 0.6, 0xa9c0ff, 0.85, 0x33425f, 0.13, 1], [SUNRISE, 0.03, 0xff7a50, 0, 0x6a6078, 0.2, 0.6], [WRAP, 0.16, 0xffa860, 7.5, 0x9c8a70, 0.4, 0],
].map(([t, el, c, i, f, e, n]) => ({ t, el, c: new THREE.Color(c).multiplyScalar(i), f: new THREE.Color(f).multiplyScalar(e), e, n }));
const phase = () => (T.clock < 0.28 || T.clock > SUNRISE ? "Morning" : T.clock < 0.45 ? "Late morning" : T.clock < 0.8 ? "Afternoon" : T.clock < 1.08 ? "Evening" : "Night");
let sky, night = 0, wideAt = V(1e9), wideDir = V();
const GREY = new THREE.Color(), SNOWLIGHT = new THREE.Color(0.75, 0.85, 1);
function updateLight() {
  const now = T.clock, w = weather.now; let k = 0; while (k < SKY.length - 2 && SKY[k + 1].t < now) k++; const a = SKY[k], b = SKY[k + 1], t = clamp((now - a.t) / (b.t - a.t)), el = lerp(a.el, b.el, t), moon = now > SUNSET && now < SUNRISE, az = moon ? 0.9 + (now - SUNSET) * 3 : -0.6 + (now > SUNRISE ? now - WRAP : now) * 2.6;
  night = lerp(a.n, b.n, t); const amb = lerp(a.e, b.e, t) * (1 + 0.3 * w.cover) * (1 - 0.35 * w.storm * (1 - night)), flash = weather.flash;
  look.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)); look.sunColor.copy(a.c).lerp(b.c, t); GREY.setScalar(look.sunColor.r * 0.45 + look.sunColor.g * 0.45 + look.sunColor.b * 0.1); look.sunColor.lerp(GREY, w.cover * 0.7).multiplyScalar(w.sun);
  look.fogColor.copy(a.f).lerp(b.f, t); GREY.setScalar(look.fogColor.r * 0.3 + look.fogColor.g * 0.6 + look.fogColor.b * 0.1); GREY.b *= 1.1; look.fogColor.lerp(GREY, w.cover * 0.75).multiplyScalar((1 + 0.25 * w.cover) * (1 - 0.4 * w.storm * (1 - night))).addScalar(flash * 0.12);
  look.shaft = 0.012 * (1 - 0.9 * season.snow); look.fog = 0.0075 * w.fog * (1 - 0.75 * season.snow * (1 - w.cover)); look.exposure = lerp(1.25, 2.9 + 0.9 * w.cover, night) * (1 + 0.2 * w.cover) * (1 - 0.52 * season.snow * (1 - night)); look.exposure *= active.gain; look.dof = flight ? 0 : active.dof; look.sniff = Math.max(...post.smells.map((s) => s.show)); look.sat = lerp(lerp(1.14, 0.98, w.cover), 0.72, night); look.tint.set(lerp(1, 0.8, night), lerp(1, 0.93, night), lerp(1, 1.2, night)); if (w.cover > 0) look.tint.x *= 1 - 0.04 * w.cover;
  sun.color.copy(look.sunColor); sun.intensity = 1; wide.color.setRGB(w.wet, season.snow, 0); shared.uWet.value = w.wet; scene.environmentIntensity = amb * 1.7 + flash * 0.7; shared.uSkyAmbient.value.copy(look.fogColor).multiplyScalar(2.6); shared.uGroundAmbient.value.setRGB(0.55, 0.4, 0.24).lerp(SNOWLIGHT, season.snow * 0.8).multiplyScalar(amb * 1.5); motes.material.uniforms.uColor.value.copy(look.sunColor).multiplyScalar(0.05 * (1 - w.rain));
  const u = sky.material.uniforms; u.uSun.value.copy(look.sunDir); u.uSunCol.value.copy(look.sunColor); u.uHaze.value.copy(look.fogColor); u.uNight.value = night; u.uMoon.value = moon ? 1 : 0; u.uCover.value = w.cover; u.uFlash.value = flash;
  const aimLight = (l, c) => { // snap to shadow texels, so shadows do not crawl
    const texel = (l.range * 2) / l.shadow.mapSize.x, f = look.sunDir, r = V(f.z, 0, -f.x).normalize(), u = V().crossVectors(f, r), x = Math.round(c.dot(r) / texel) * texel, y = Math.round(c.dot(u) / texel) * texel, z = c.dot(f);
    l.target.position.copy(r).multiplyScalar(x).addScaledVector(u, y).addScaledVector(f, z); l.position.copy(l.target.position).addScaledVector(f, 80); l.target.updateMatrixWorld(); l.updateMatrixWorld();
  };
  // the wide map changes slowly: refresh it only when needed, on frames without the near map
  const p = ground, stale = wideAt.distanceTo(p) > 5 || wideDir.distanceTo(look.sunDir) > 0.012; world.litter.castShadow = !stale;
  if (stale) { aimLight(wide, V(p.x * 0.6, p.y, p.z * 0.6)); wide.shadow.needsUpdate = true; wideAt.copy(p); wideDir.copy(look.sunDir); }
  else if (++count % quality.now.every === 0) { aimLight(sun, p.clone().addScaledVector(camera.getWorldDirection(V()).setY(0), active.ahead)); sun.shadow.needsUpdate = true; }
}
function makeSky() {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uSun: { value: V() }, uSunCol: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uTime: shared.uTime, uNight: { value: 0 }, uMoon: { value: 0 }, uCover: { value: 0 }, uFlash: { value: 0 } }, vertexShader: "varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }",
    fragmentShader: /* glsl */`varying vec3 vD; uniform vec3 uSun, uSunCol, uHaze; uniform float uTime, uNight, uMoon, uCover, uFlash; float h( vec2 p ) { return fract( sin( dot( p, vec2( 12.99, 78.23 ) ) ) * 43758.5 ); } float n( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
      void main() { vec3 d = normalize( vD ); float y = max( d.y, 0.02 ), mu = max( dot( d, uSun ), 0.0 ); vec3 blue = mix( vec3( 0.3, 0.66, 1.1 ) * ( 0.4 + 1.3 * uSun.y ), vec3( 0.012, 0.022, 0.055 ), uNight ), c = mix( uHaze * 1.25, blue, pow( y, 0.45 ) );
        vec3 g = floor( d * 190.0 ); float s = fract( sin( dot( g, vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.5 ); c += uNight * smoothstep( 0.9975, 1.0, s ) * smoothstep( 0.6, 0.1, length( fract( d * 190.0 ) - 0.5 ) ) * ( 0.7 + 0.3 * sin( uTime * 3.0 + s * 9e4 ) ) * smoothstep( 0.05, 0.4, y ) * 0.9;
        float disc = uMoon * smoothstep( 0.99955, 0.99965, mu ); c = mix( c, vec3( 1.5, 1.45, 1.3 ) * ( 0.75 + 0.35 * n( d.xy * 90.0 ) ), disc );
        vec2 q = d.xz / ( y + 0.12 ) * 1.4 + uTime * 0.004; float k = n( q ) * 0.5 + n( q * 2.1 ) * 0.27 + n( q * 4.3 ) * 0.15 + n( q * 8.7 ) * 0.08; c = mix( c, uHaze * 1.1 + uSunCol * 0.13, smoothstep( mix( 0.54, 0.05, uCover ), mix( 0.84, 0.5, uCover ), k ) * mix( 0.8, 1.0, uCover ) * smoothstep( 0.015, 0.11, d.y ) ); c *= 1.0 - uCover * 0.3 * k; c += uFlash * ( 0.3 + k );
        c += uSunCol * ( pow( mu, 24.0 ) * 0.12 + pow( mu, 1200.0 ) * 8.0 * ( 1.0 - uMoon ) ); gl_FragColor = vec4( c, 1.0 ); }` });
  sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m); sky.frustumCulled = false; sky.renderOrder = 10; scene.add(sky);
}

const setLod = (t, l) => { if (t.lod === l) return; t.lod = l; t.wood[0].visible = l === 0; t.wood[1].visible = l > 0; t.leaves.forEach((m, i) => { m.visible = i === l; }); };
function lod() { const c = camera.position, q = quality.now; for (const t of trees) { const d = Math.max(0, Math.hypot(t.x - c.x, t.z - c.z) - t.R * 5), k = t.want === 0 ? 1 : 0; t.want = d < (5 + k) * q.detail ? 0 : d < (20 + (t.want === 1 ? 1.5 : 0)) * q.detail ? 1 : 2; setLod(t, t.want); } active.detail(q); }

/* ---------- frame ---------- */
let fps = 60, count = 0;
const quality = new Quality($("quality"), resize);
function resize() {
  const w = innerWidth, h = innerHeight, scale = quality.scale, q = quality.now; renderer.setPixelRatio(scale); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.size(Math.floor(w * scale), Math.floor(h * scale), scale > 1.3 ? 2 : 4);
  post.taps = q.taps; if (world) for (const m of [world.litter, world.grass, world.flowers]) m.geometry.instanceCount = m.geometry.attributes.aOff.count * q.carpet;
}
addEventListener("resize", resize);

function step(dt) {
  time += dt; F.time = time; F.night = night; F.playing = playing; F.flight = flight; if (playing) {
    const before = T.clock; T.clock += T.clock < 1 ? dt / DAY : ((WRAP - 1) * dt) / NIGHT; if (before < 0.97 && T.clock >= 0.97) say(active.evening, 6); if (T.clock >= WRAP) newDay(false);
    if (pressed.has("KeyT")) { const at = [0.05, 0.36, 0.62, 0.93, 1.2].find((x) => x > T.clock + 0.02); T.fade = 1; if (at === undefined) newDay(false); else T.clock = at; }
    if (pressed.has("KeyR")) { weather.skip(); say(`Weather: ${weather.label}`); } weather.update(dt, look);
    if (pressed.has("Tab") && !flight && !["sleep", "nurse"].includes(active.S.action?.kind)) { const all = Object.keys(lives); switchTo(all[(all.indexOf(active.key) + 1) % all.length]); F.flight = flight; }
  }
  season.update(dt, T.day, T.clock, weather.now.rain); weather.cold = season.cold; ice.hard = season.snow > 0.6; shared.uTime.value = time; shared.uWind.value = weather.now.wind * (1 + 0.45 * Math.sin(time * 0.13));
  const p = active.me.pos; audio.mood({ sun: smooth(0.02, 0.2, T.clock) * smooth(1.02, 0.85, T.clock), night, dawn: T.clock < 0.3 || T.clock > SUNRISE ? 1 : 0, rain: weather.now.rain, wind: weather.now.wind / 2.3, inside: active.inside, cold: season.cold, song: season.cold ? 0.3 : 1, leaves: season.leaves, stream: (ice.hard ? 0.12 : 1) * smooth(16, 0, streamDist(p.x, p.z)) });
  for (const l of Object.values(lives)) l.step(dt);
  shrooms.mesh.visible = season.snow < 0.4; world.flowers.visible = shared.uBloom.value > 0.01; leaves.mesh.count = Math.round(90 * { autumn: 1, winter: 0.04, spring: 0, summer: 0.05 }[season.now.name]); dirt.update(dt); leaves.update(dt, time, p, weather.now.wind);
  active.camera(dt); if (flight) fly(dt); ground.copy(p); if (flight) ground.set(camera.position.x, height(camera.position.x, camera.position.z), camera.position.z); // what lies below the camera
  shared.uCenter.value.copy(camera.position).lerp(ground, active.centre); world.ground.update(shared.uCenter.value); soil.upload(renderer, ground); world.blocks.update(ground, quality.now.view * active.clear); T.fade += (T.fadeTo - T.fade) * damp(T.fadeTo ? 4 : 3, dt); look.fade = T.fade;
  updateLight(); if (time > T.message) $("message").classList.remove("on"); pressed.clear();
}
let hudKey = "", map, mapAge = 0;
function hud() {
  const n = season.now, h = active.hud(), id = JSON.stringify([h, Math.round(active.S.energy * 50), T.day, phase(), weather.label, active.key]); if (id === hudKey) return; hudKey = id;
  $("fact").textContent = h.fact; $("detail").textContent = h.detail; $("season").textContent = `${n.name[0].toUpperCase()}${n.name.slice(1)} ${n.day} / ${n.of}`; $("phase").textContent = phase(); $("weather").textContent = weather.label; $("energy").value = active.S.energy; $("family").hidden = !h.note; $("family").textContent = h.note; $("scent-row").hidden = h.scent == null; $("scent").value = h.scent ?? 0;
  $("smells").hidden = !h.smells.length; $("smells").replaceChildren(...h.smells.map(([color, name]) => { const li = document.createElement("li"), dot = document.createElement("i"); dot.style.background = `#${color.toString(16).padStart(6, "0")}`; li.append(dot, name); return li; }));
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame); const ms = now - last; last = now; if (document.hidden) return; renderer.info.reset();
  const dt = clamp(ms / 1000, 0.001, 0.04); if (playing && !flight && pressed.has("KeyP")) { pressed.clear(); photo.on ? photo.stop() : photo.start(); }
  if (photo.on) { pressed.clear(); look.focus = photo.update(dt, keys); lod(); post.render(scene, camera, look); if (photo.save()) say("Picture saved to your downloads"); return; }
  step(dt); hud();
  if (playing && ++mapAge % 3 === 0) map.draw({ pos: active.me.pos, fwd: active.me.fwd, yaw: active.cam.yaw, range: active.range, nest: active.nest, marks: [...active.marks(), ...Object.values(lives).filter((l) => l !== active).map((l) => ({ x: l.me.pos.x, z: l.me.pos.z, color: "other", r: 4 }))] });
  lod(); if (wide.shadow.needsUpdate || sun.shadow.needsUpdate) shadows(); post.render(scene, camera, look); fps += (1000 / Math.max(ms, 1) - fps) * 0.05; if (playing) quality.watch(ms);
}
/* Shadow maps are drawn in their own pass, with lighter trees than the camera sees and without things that cast none. */
const tiny = new THREE.WebGLRenderTarget(1, 1), nowhere = new THREE.PerspectiveCamera(1, 1, 0.001, 0.002); nowhere.position.set(0, 500, 0);
for (const l of [sun, wide]) { l.layers.enable(9); const f = l.shadow.updateMatrices.bind(l.shadow); l.shadow.updateMatrices = (x) => { nowhere.layers.enableAll(); f(x); }; } // this camera sees only the lights until the shadow pass starts
function shadows() { world.blocks.casting(sun.shadow.needsUpdate); for (const t of trees) setLod(t, t.want === 0 && sun.shadow.needsUpdate ? 1 : 2); renderer.setRenderTarget(tiny); nowhere.layers.set(9); nowhere.updateMatrixWorld(); renderer.render(scene, nowhere); renderer.setRenderTarget(null); for (const t of trees) setLod(t, t.want); }

/* ---------- start ---------- */
/* what every animal may use */
const F = { DAY, NIGHT, SUNRISE, T, common, scene, camera, trees, season, look, audio, keys, pressed, say, save, newDay, time: 0, night: 0, playing: false, flight: null, held: (...c) => !flight && c.some((k) => keys.has(k)), get focus() { return active ? active.me.pos : ground; },
  prompt(text) { $("prompt").hidden = !text; if (text) $("prompt-text").textContent = text; }, stores: () => lives.squirrel.S.buried, raided: (c) => lives.squirrel.raided(c), lives, aimSun: () => aimSun(),
  get hunted() { return active?.key === "marten"; }, get shy() { return { boar: 2.4, marten: lives.marten?.wary }[active?.key] ?? 0; } }; // hunted: the player is after the squirrels, shy: how far they keep away
async function main() {
  const [tex, models, sdf, data, hdr] = await Promise.all([loadTextures(), loadModels(), fetch("assets/models/sdf.json").then((r) => r.json()), fetch("assets/models/sdf.bin").then((r) => r.arrayBuffer()).then((b) => new Int16Array(b)), new HDRLoader(manager).loadAsync("assets/textures/autumn_forest_01.hdr"), saved.day ? soil.restore().catch((e) => console.error("soil", e)) : soil.wipe().catch(() => {})]);
  hdr.mapping = THREE.EquirectangularReflectionMapping; const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); pm.dispose();
  world = await build(tex, models, sdf, data); makeSky(); resize(); progress(0.93, "Waking the animals"); await breathe();
  const m = mushrooms(trees); shrooms = m.map((s, i) => ({ x: s.x, y: s.y, z: s.z, i, m: new THREE.Matrix4() })); shrooms.mesh = mushroomMesh(m); scene.add(shrooms.mesh); shrooms.forEach((q) => shrooms.mesh.getMatrixAt(q.i, q.m));
  leaves = new FallingLeaves(scene, tex); dirt = new Dirt(scene); motes = dustMotes(); scene.add(motes); map = new Minimap($("map"), $("map-label"), trees); weather = new Weather(scene, trees[0], (far) => audio.thunder(far)); season.update(0, T.day, T.clock, 0);
  Object.assign(F, { world, weather, dirt, shrooms }); lives.squirrel = createSquirrel(F, saved.squirrel); await breathe(); lives.boar = createBoar(F, saved.boar); await breathe(); F.squirrel = lives.squirrel; lives.marten = createMarten(F, saved.marten); await breathe(); lives.butterfly = createButterfly(F, saved.butterfly); await breathe(); lives.crow = createCrow(F, saved.crow); await breathe(); post.smells = Object.values(lives).flatMap((l) => l.smell ?? []);
  active = lives[saved.active] || lives.squirrel; active.enter(); choose(active.key); aimSun(); weather.update(0, look); step(0.001); active.camera(1); lod(); updateLight(); progress(1, ""); $("loading").hidden = true; $("play").hidden = false; $("reset").hidden = !localStorage.getItem(KEY); $("play").focus();
  globalThis.game = { T, F, lives, switchTo, post, weather, season, trees, world, soil, photo, newDay, save, night: () => night, keys, pressed, look, renderer, camera, scene, setPlaying, step, quality, dist, height, get active() { return active; }, get flight() { return flight; }, get S() { return active.S; }, get me() { return active.me; }, get cam() { return active.cam; }, get body() { return active.body; }, get fps() { return fps; }, get scale() { return renderer.getPixelRatio(); }, get wolf() { return lives.boar.wolf; }, get herd() { return lives.boar.family; }, get food() { return lives.boar.food; }, get smell() { return lives.boar.smell; } };
  requestAnimationFrame((t) => { last = t; frame(t); }); setInterval(() => playing && save(), 30000);
}
main().catch((e) => { console.error(e); $("status").textContent = "The forest could not be loaded. Reload the page to try again."; });
