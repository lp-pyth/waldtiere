// The loose top layer of the ground: a height offset and a "bare earth" value every 1.6 cm. Snouts, hooves and wallowing change it,
// and collision, shaders and food all read the same numbers. Only metres that were touched take memory.
import * as THREE from "three";
import { noise, smooth } from "./util.js";

export const RES = 64, TILES = 32, TEX = RES * TILES; // samples per metre; the texture is a window of 32 m around the player that wraps around
const tiles = new Map(), dirty = new Set(), unsaved = new Set(), loaded = new Int32Array(TILES * TILES * 2).fill(1e6), filled = new Uint8Array(TILES * TILES);
const key = (x, z) => (x + 512) * 1024 + z + 512, mod = (a, n) => ((a % n) + n) % n;
const get = (i, j, k) => { const t = tiles.get(key(i >> 6, j >> 6)); return t ? t[((j & 63) * RES + (i & 63)) * 2 + k] : 0; };
function set(i, j, h, bare) {
  const k = key(i >> 6, j >> 6); let t = tiles.get(k); if (!t) tiles.set(k, (t = new Float32Array(RES * RES * 2)));
  const o = ((j & 63) * RES + (i & 63)) * 2; t[o] = h; t[o + 1] = bare; dirty.add(k); unsaved.add(k);
}
const sample = (x, z, k) => { const u = x * RES, v = z * RES, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; if (!tiles.size) return 0; return (get(i, j, k) * (1 - a) + get(i + 1, j, k) * a) * (1 - b) + (get(i, j + 1, k) * (1 - a) + get(i + 1, j + 1, k) * a) * b; };
export const offset = (x, z) => sample(x, z, 0), bareAt = (x, z) => sample(x, z, 1);

/* Loose earth cannot stand steeper than about 50 degrees: it slides until it can. */
function slump(i0, j0, i1, j1, rounds) {
  const max = 0.85 / RES;
  for (let n = 0; n < rounds; n++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const h = get(i, j, 0), b = get(i, j, 1);
    for (const [p, q] of [[1, 0], [0, 1]]) { const g = get(i + p, j + q, 0), c = get(i + p, j + q, 1), d = h - g; if (Math.abs(d) <= max || Math.max(b, c) < 0.15) continue; const m = (d - Math.sign(d) * max) * 0.24; set(i, j, get(i, j, 0) - m, Math.max(b, Math.min(1, Math.abs(m) * 60))); set(i + p, j + q, g + m, Math.max(c, Math.min(1, Math.abs(m) * 60))); }
  }
}

/* One push of the snout at (x, z) towards (dx, dz): earth is lifted out and falls ahead and to the sides in clods. */
export function push(x, z, dx, dz, r, depth, limit = 0.34) {
  const R = Math.ceil(r * RES), ci = Math.round(x * RES), cj = Math.round(z * RES); let volume = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const u = (i * dx + j * dz) / R, v = (i * -dz + j * dx) / R, q = u * u + v * v * 1.25 + (noise((ci + i) * 0.21, (cj + j) * 0.21) - 0.5) * 0.7; if (q >= 1) continue;
    const h = get(ci + i, cj + j, 0), rough = 0.55 + 0.9 * noise((ci + i) * 0.45 + 90, (cj + j) * 0.45), d = Math.max(0, Math.min(depth * (1 - q) * rough, h + limit)); volume += d; set(ci + i, cj + j, h - d, Math.max(get(ci + i, cj + j, 1), smooth(1, 0.55, q)));
  }
  const clods = 5 + Math.round(R * 0.8), share = (volume * 0.8) / clods;
  for (let n = 0; n < clods; n++) {
    const side = Math.random() < 0.5 ? -1 : 1, a = Math.random() < 0.45 ? (Math.random() - 0.5) * 1.3 : side * (0.8 + Math.random() * 1.1), d = r * (1.05 + Math.random() * 1.1), px = x + (dx * Math.cos(a) - dz * Math.sin(a)) * d, pz = z + (dz * Math.cos(a) + dx * Math.sin(a)) * d;
    const c = Math.max(1.8, R * (0.2 + 0.42 * Math.random())), C = Math.ceil(c), pi = Math.round(px * RES), pj = Math.round(pz * RES), top = (share * 2) / (Math.PI * c * c);
    for (let j = -C; j <= C; j++) for (let i = -C; i <= C; i++) { const q = (i * i + j * j) / (c * c) + (Math.random() - 0.5) * 0.25; if (q < 1) set(pi + i, pj + j, Math.min(0.03 + r * 0.8, get(pi + i, pj + j, 0) + top * (1 - q)), Math.max(get(pi + i, pj + j, 1), 0.95 - q * 0.4)); }
  }
  const W = Math.ceil(R * 2.3); slump(ci - W, cj - W, ci + W, cj + W, 4); return volume / (RES * RES);
}

/* A cloven hoof: two toes side by side, deeper on soft ground. */
export function hoof(x, z, dx, dz, size, deep) {
  const l = 0.034 * size, w = 0.014 * size, R = Math.ceil((l + w) * RES) + 1, ci = Math.round(x * RES), cj = Math.round(z * RES);
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const a = (ci + i) / RES - x, b = (cj + j) / RES - z, u = (a * dx + b * dz) / l, v = Math.abs(a * -dz + b * dx) / w, q = Math.min(1, 1.15 - Math.hypot(u, (v - 1.05) * 0.95)); if (q <= 0) continue;
    const h = get(ci + i, cj + j, 0), c = get(ci + i, cj + j, 1); if (h > -0.07) set(ci + i, cj + j, h - deep * q * smooth(-0.07, 0, h), c);
  }
}
/* A heavy body lies here: smooths and wets the ground. */
export function flatten(x, z, r, amount) {
  const R = Math.ceil(r * RES), ci = Math.round(x * RES), cj = Math.round(z * RES);
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const q = 1 - Math.hypot(i, j) / R; if (q <= 0) continue; const h = get(ci + i, cj + j, 0); set(ci + i, cj + j, h + (-0.05 * q - h) * amount * smooth(0, 0.5, q), Math.max(get(ci + i, cj + j, 1), Math.min(1, q * 2) * amount)); }
}
/* Rain, worms and roots close old holes a little every night. */
export function heal(share) { for (const [k, t] of tiles) { let top = 0; for (let i = 0; i < t.length; i += 2) { t[i] *= 1 - share; t[i + 1] = Math.max(0, t[i + 1] - share * 0.6); top = Math.max(top, Math.abs(t[i]) * 20, t[i + 1]); } dirty.add(k); unsaved.add(k); if (top < 0.05) t.fill(0); } }

/* ---------- on the graphics card ---------- */
export const digMap = new THREE.DataTexture(new Uint16Array(TEX * TEX * 2), TEX, TEX, THREE.RGFormat, THREE.HalfFloatType, undefined, THREE.RepeatWrapping, THREE.RepeatWrapping, THREE.LinearFilter, THREE.LinearFilter); digMap.needsUpdate = true;
export const digCenter = { value: new THREE.Vector2(1e6, 1e6) };
const scratch = new THREE.DataTexture(new Uint16Array(RES * RES * 2), RES, RES, THREE.RGFormat, THREE.HalfFloatType), to = new THREE.Vector2(); scratch.needsUpdate = true;
export function upload(renderer, p) {
  const cx = Math.floor(p.x) - TILES / 2, cz = Math.floor(p.z) - TILES / 2; digCenter.value.set(Math.floor(p.x), Math.floor(p.z)); let budget = 12;
  for (let b = 0; b < TILES; b++) for (let a = 0; a < TILES; a++) {
    const x = cx + a, z = cz + b, s = mod(z, TILES) * TILES + mod(x, TILES), k = key(x, z), fresh = loaded[s] !== k, t = tiles.get(k); if (!fresh && !dirty.has(k)) continue;
    if (!t && !filled[s]) { loaded[s] = k; continue; } if (budget-- <= 0 && !fresh) continue;
    const d = scratch.image.data; if (t) for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(t[i]); else d.fill(0);
    renderer.copyTextureToTexture(scratch, digMap, null, to.set(mod(x, TILES) * RES, mod(z, TILES) * RES)); loaded[s] = k; filled[s] = t ? 1 : 0; dirty.delete(k);
  }
}

/* ---------- kept in the browser ---------- */
const open = () => new Promise((ok, no) => { const q = indexedDB.open("waldtiere", 1); q.onupgradeneeded = () => q.result.createObjectStore("soil"); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
export async function store() { if (!unsaved.size) return; const list = [...unsaved]; unsaved.clear(); const db = await open(), s = db.transaction("soil", "readwrite").objectStore("soil"); for (const k of list) { const t = tiles.get(k); s.put(Int16Array.from(t, (v, i) => Math.round(v * (i & 1 ? 1000 : 10000))), k); } db.close(); }
export async function restore() { const db = await open(), s = db.transaction("soil").objectStore("soil"), wait = (q) => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); const [ks, vs] = await Promise.all([wait(s.getAllKeys()), wait(s.getAll())]); ks.forEach((k, n) => { tiles.set(k, Float32Array.from(vs[n], (v, i) => v / (i & 1 ? 1000 : 10000))); dirty.add(k); }); db.close(); }
export async function wipe() { const db = await open(); await new Promise((ok) => { const q = db.transaction("soil", "readwrite").objectStore("soil").clear(); q.onsuccess = q.onerror = ok; }); db.close(); }
