// Procedural broadleaf trees: branch skeleton -> collision field -> bark mesh wrapped onto that field, plus leaves.
import * as THREE from "three";
import { rng, lerp, clamp } from "./util.js";
import { Skeleton } from "./world.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

export function growTree({ seed, H, R, base, spread, limbs, leaf = 0, twigs = 7, leavesPerTwig = 12 }) {
  const r = rng(seed), chains = [], twigEnds = [];
  // every point knows its limb and side branch, and how far along them it sits (0 base, 1 tip), so the tree can bend
  let limbs_ = 0, secs = 0;
  const chain = (pts, rad, level, from) => {
    const n = pts.length - 1, c = { pts, rad, level, limb: -1, sec: -1, L: 1, l: 1 };
    if (level === 1 && from) { c.limb = limbs_++; c.L = pts.reduce((a, p, i) => (i ? a + p.distanceTo(pts[i - 1]) : 0), 0); }
    if (level === 2) Object.assign(c, { limb: from.c.limb, parent: from.c, sec: secs++, L: from.c.L, l: pts.reduce((a, p, i) => (i ? a + p.distanceTo(pts[i - 1]) : 0), 0) });
    if (level === 3) Object.assign(c, { limb: from.c.limb, sec: from.c.sec, L: from.c.L, l: from.c.l });
    c.S = pts.map((_, i) => (c.limb < 0 ? 0 : level === 1 ? i / n : from.c.S[from.i])); c.U = pts.map((_, i) => (level === 2 ? i / n : level === 3 ? from.c.U[from.i] : 0));
    chains.push(c); return c;
  };

  // trunk
  const tp = [], tr = [], lean = r.range(-0.03, 0.03), ph = r() * 6;
  for (let y = -0.4; y < H; y += y < 1.6 ? 0.16 : 0.4) {
    const t = clamp(y / H);
    tp.push(V(Math.sin(y * 0.55 + ph) * 0.13 * t * 2 + lean * y, y, Math.cos(y * 0.47 + ph) * 0.13 * t * 2));
    tr.push(R * Math.pow(1 - t, 0.8) * (1 + 0.3 * Math.exp(-Math.max(0, y) / 0.3)) + Math.min(0.015, R * 0.1));
  }
  chain(tp, tr, 0);
  const trunkAt = (y) => { let i = 0; while (i < tp.length - 2 && tp[i + 1].y < y) i++; const t = clamp((y - tp[i].y) / (tp[i + 1].y - tp[i].y)); return [tp[i].clone().lerp(tp[i + 1], t), lerp(tr[i], tr[i + 1], t)]; };

  // roots
  const nRoots = Math.round(5 + R * 6);
  for (let i = 0; i < nRoots; i++) {
    const a = ((i + r.range(-0.25, 0.25)) / nRoots) * 6.283, L = R * r.range(2.6, 5.2), n = 9, pts = [], rad = [];
    let ang = a;
    const p = V(Math.cos(a) * R * 0.35, R * r.range(0.7, 1.15), Math.sin(a) * R * 0.35).add(V(tp[2].x, 0, tp[2].z)), y0 = p.y;
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      pts.push(V(p.x, lerp(y0, -0.07 - 0.05 * t, 1 - Math.pow(1 - t, 5)) + Math.sin(k * 1.7 + a) * 0.012, p.z));
      rad.push(lerp(R * 0.34, 0.02, Math.pow(t, 0.45)));
      ang += r.range(-0.3, 0.3);
      p.x += (Math.cos(ang) * L) / n; p.z += (Math.sin(ang) * L) / n;
    }
    chain(pts, rad, 1);
  }

  // branches
  const grow = (start, dir, len, r0, level, r1 = 0.006, from = {}) => {
    const step = level === 1 ? 0.3 : level === 2 ? 0.2 : 0.11, n = Math.max(3, Math.round(len / step));
    const pts = [start.clone()], rad = [r0], d = dir.clone(), p = start.clone();
    const wander = level === 1 ? 0.16 : 0.24;
    for (let i = 1; i <= n; i++) {
      d.x += r.range(-wander, wander); d.z += r.range(-wander, wander);
      d.y += r.range(-wander, wander) * 0.7 + (level === 1 ? 0.035 : level === 2 ? 0.02 : -0.03);
      d.normalize(); p.addScaledVector(d, len / n);
      pts.push(p.clone()); rad.push(lerp(r0, r1, Math.pow(i / n, 0.85)));
    }
    return chain(pts, rad, level, from);
  };
  const side = (dir, sign, up) => { // a direction branching off to one side
    const s = V().crossVectors(dir, UP).normalize().multiplyScalar(sign);
    return dir.clone().multiplyScalar(r.range(0.5, 0.9)).add(s.multiplyScalar(r.range(0.7, 1))).add(V(0, r.range(-0.1, 0.35) * up, 0)).normalize();
  };
  let az = r() * 6;
  for (let i = 0; i < limbs; i++) {
    const t = (i + r.range(0, 0.6)) / limbs, y = lerp(base, H * 0.95, Math.pow(t, 0.9)), [s, tr0] = trunkAt(y);
    az += 2.4 + r.range(-0.35, 0.35);
    const pitch = lerp(0.1, 1, t) + r.range(-0.08, 0.14);
    const len = spread * (0.5 + 0.5 * Math.sqrt(1 - t * t)) * r.range(0.8, 1.1) * (t > 0.8 ? 0.6 : 1);
    const dir = V(Math.cos(az) * Math.cos(pitch), Math.sin(pitch), Math.sin(az) * Math.cos(pitch));
    const limb = grow(s, dir, len, Math.max(0.03, Math.min(tr0 * 0.62, 0.03 + len * 0.028)), 1, 0.013);
    const nSec = Math.round(len * 1.9) + 2;
    for (let k = 0; k < nSec; k++) {
      const q = lerp(0.24, 1, (k + r() * 0.5) / nSec), at = Math.min(limb.pts.length - 2, Math.floor(q * (limb.pts.length - 1)));
      const d = limb.pts[at + 1].clone().sub(limb.pts[at]).normalize();
      const sec = grow(limb.pts[at], side(d, k % 2 ? 1 : -1, 1), len * r.range(0.32, 0.5) * (1.25 - q * 0.6), Math.min(limb.rad[at] * 0.6, 0.032), 2, 0.005, { c: limb, i: at });
      for (let m = 0; m < twigs; m++) {
        const u = lerp(0.25, 1, (m + r()) / twigs), a2 = Math.min(sec.pts.length - 2, Math.floor(u * (sec.pts.length - 1)));
        const d2 = sec.pts[a2 + 1].clone().sub(sec.pts[a2]).normalize();
        const tw = grow(sec.pts[a2], side(d2, m % 2 ? 1 : -1, 1.6), r.range(0.3, 0.62), 0.0045, 3, 0.0018, { c: sec, i: a2 });
        twigEnds.push(tw);
      }
    }
  }

  const skel = new Skeleton();
  chains.forEach((c, i) => { if (c.level < 3) for (let k = 0; k < c.pts.length - 1; k++) if (c.rad[k] > 0.0075) skel.add(c.pts[k], c.pts[k + 1], c.rad[k], c.rad[k + 1], i, { c, k }); });

  return {
    skel, chains, height: H, axis: (y) => trunkAt(y)[0],
    radius: spread * 1.45 + 0.6,
    wood: woodMesh(chains, skel, 0), woodFar: woodMesh(chains, skel, 1),
    // near: single leaves among sprays; further away: sprays only, fewer and larger
    leaves: [[leavesPerTwig, 2, 1], [0, 3, 1.12], [0, 1, 1.75]].map(([single, sprays, scale]) => leafMesh(twigEnds, seed, single, sprays, scale, leaf, base + (H - base) * 0.45)),
  };
}

function refine(c) { // short rings where a limb leaves its parent
  const { pts, rad } = c, P = [], Q = [], S = [], U = [];
  for (let k = 0; k < pts.length - 1; k++) { const n = k < 4 ? 5 : 1; for (let i = 0; i < n; i++) { P.push(pts[k].clone().lerp(pts[k + 1], i / n)); Q.push(lerp(rad[k], rad[k + 1], i / n)); S.push(lerp(c.S[k], c.S[k + 1], i / n)); U.push(0); } }
  P.push(pts[pts.length - 1]); Q.push(rad[rad.length - 1]); S.push(1); U.push(0);
  return { ...c, pts: P, rad: Q, S, U };
}

function woodMesh(chains, skel, lod) {
  const pos = [], nor = [], uv = [], idx = [], bend = [], n = V(), p = V(), q = V();
  const grad = (x, y, z) => { const e = 0.004, d = skel.dist(x, y, z); return n.set(skel.dist(x + e, y, z) - d, skel.dist(x, y + e, z) - d, skel.dist(x, y, z + e) - d).normalize(), d; };
  for (const c of chains) {
    const fine = !lod && c.level === 1 ? refine(c) : c, { pts, rad, level } = fine;
    if (lod && level === 3) continue;
    const sides = (lod ? [10, 5, 3] : [40, 14, 7, 3])[level], skip = lod ? (level === 0 ? 2 : 3) : 1;
    const ks = []; for (let k = 0; k < pts.length; k += skip) ks.push(k); if (ks[ks.length - 1] !== pts.length - 1) ks.push(pts.length - 1);
    const wraps = Math.max(1, Math.round((rad[Math.min(3, rad.length - 1)] * 6.283) / 1.1)), first = pos.length / 3;
    let side = Math.abs(pts[1].y - pts[0].y) > 0.8 * pts[1].distanceTo(pts[0]) ? V(1, 0, 0) : V(0, 1, 0), v = (first % 97) / 97;
    ks.forEach((k, ring) => {
      const buried = level && skel.dist(pts[k].x, pts[k].y, pts[k].z) < -1.5 * rad[k] - 0.015; // still inside the parent branch
      const t = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]).normalize();
      const a = side.addScaledVector(t, -side.dot(t)).normalize().clone(), b = V().crossVectors(t, a);
      for (let s = 0; s <= sides; s++) {
        const an = (s / sides) * 6.283185, cs = Math.cos(an), sn = Math.sin(an);
        n.set(a.x * cs + b.x * sn, a.y * cs + b.y * sn, a.z * cs + b.z * sn);
        p.copy(pts[k]).addScaledVector(n, rad[k]);
        if (level < 2 && !buried && rad[k] > 0.012 && !(level === 0 && k === pts.length - 1)) { // wrap onto the smooth union, so joints flow
          q.copy(n);
          for (let it = 0; it < 4; it++) { const e = skel.dist(p.x, p.y, p.z); if (e > -1e-4 && it) break; p.addScaledVector(q, clamp(-e, -0.04, 0.12)); }
          grad(p.x, p.y, p.z); if (!(n.lengthSq() > 0.5)) n.copy(q);
        }
        pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push((s / sides) * wraps, 0); bend.push(c.limb, fine.S[k], c.sec, fine.U[k]);
      }
      if (ring) { // advance the bark by the mean length of the real surface
        let len = 0; const row = (sides + 1) * 3, end = pos.length - row;
        for (let o = end; o < pos.length; o += 3) len += Math.hypot(pos[o] - pos[o - row], pos[o + 1] - pos[o + 1 - row], pos[o + 2] - pos[o + 2 - row]);
        v += (len / (sides + 1)) * wraps / Math.max(0.05, rad[k] * 6.283);
      }
      for (let s = 0, o = uv.length - 1; s <= sides; s++, o -= 2) uv[o] = v;
    });
    for (let ring = 0; ring < ks.length - 1; ring++) for (let s = 0; s < sides; s++) {
      const i = first + ring * (sides + 1) + s, j = i + sides + 1;
      idx.push(i, i + 1, j, j, i + 1, j + 1);
    }
  }
  return finish(pos, nor, uv, idx, { aBend: [bend, 4] });
}

function finish(pos, nor, uv, idx, extra = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  for (const [k, [a, s]] of Object.entries(extra)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/* Folded blades, either one leaf or a whole spray of leaves. */
export const ROWS = 6; // atlas: 4 rows of leaves, 2 rows of leaf sprays
function leafMesh(twigs, seed, single, sprays, scale, row, midY) {
  const r = rng(seed + 5), pos = [], nor = [], uv = [], idx = [], tint = [], bend = [];
  const d = V(), s = V(), n = V(), p = V(), o = V(), out = V();
  for (const { pts, limb, sec, S, U } of twigs) for (let i = 0; i < single + sprays; i++) {
    const spray = i >= single, per = spray ? sprays : single, at = spray ? i - single : i;
    const t = Math.pow((at + 0.5) / per, 0.8) * (pts.length - 1), k = Math.min(pts.length - 2, t | 0);
    o.copy(pts[k]).lerp(pts[k + 1], t - k);
    d.copy(pts[k + 1]).sub(pts[k]).normalize();
    const a = i * 2.4 + r() * 0.8;
    s.set(Math.cos(a), r.range(-0.2, 0.45), Math.sin(a));
    d.multiplyScalar(0.7).add(s).normalize();
    n.set(r.range(-0.45, 0.45), 1, r.range(-0.45, 0.45)); s.crossVectors(d, n).normalize(); n.crossVectors(s, d).normalize();
    const L = (spray ? r.range(0.5, 0.78) * scale : r.range(0.09, 0.15)), W = L * 0.5, col = Math.floor(r() * 4), droop = r.range(0.05, 0.35), hue = r();
    const flip = r() < 0.5 ? 0.25 : 0;
    out.copy(o).setY((o.y - midY) * 0.8).normalize();
    const b = pos.length / 3, segs = scale > 1.5 ? 1 : 2;
    for (let j = 0; j <= segs; j++) {
      const f = j / segs;
      for (const e of [-1, 1]) {
        p.copy(o).addScaledVector(d, f * L).addScaledVector(s, e * W).addScaledVector(n, 0.12 * L * (j === 1 && segs > 1 ? 1 : 0));
        p.y -= droop * f * f * L;
        pos.push(p.x, p.y, p.z);
        // normals lean outwards, so the crown reads as one soft volume
        nor.push(n.x * 0.6 + out.x * 0.5, n.y * 0.6 + out.y * 0.5, n.z * 0.6 + out.z * 0.5);
        uv.push(col * 0.25 + Math.abs(flip - (e * 0.125 + 0.125)), 1 - (row + (spray ? 5 : 1) - f) / ROWS);
        tint.push(hue, f); bend.push(limb, S[0], sec, U[0]);
      }
      if (j) { const q = b + (j - 1) * 2; idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
    }
  }
  return finish(pos, nor, uv, idx, { aLeaf: [tint, 2], aBend: [bend, 4] });
}
