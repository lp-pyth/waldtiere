// What makes a boar a boar and a wolf a wolf: joints, body shape, coat. Decimetres; the animal stands on y = 0 and looks along +z.
const both = (list) => { const o = {}; for (const [k, [x, y, z]] of Object.entries(list)) { o[`${k}L`] = [x, y, z]; o[`${k}R`] = [-x, y, z]; } return o; };
const tail = (y, z, step) => Object.fromEntries([...Array(5)].map((_, i) => [`tail${i}`, [0, y - i * step, z]]));
const between = (a, b, x) => { if (x <= a) return 0; if (x >= b) return 1; const t = (x - a) / (b - a); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;

export const BOAR = {
  name: "boar", belly: 2.35, flank: 1.75, carry: 0.05, tip: [0, 5.02, 9.5], tail: 0.16, tailFur: 0.12, bristles: 2.3, box: { lo: [-2.7, -0.1, -6.5], h: 0.135, n: [41, 70, 126] },
  joints: {
    hips: [0, 5.75, -3.3], spine: [0, 6.1, -0.6], chest: [0, 6.1, 2.1], neck: [0, 6.3, 3.9], head: [0, 6.35, 5.6], snout: [0, 5.75, 7.5], jaw: [0, 5.35, 6.3],
    ...both({ ear: [0.82, 7.35, 5.35], arm: [1.0, 4.9, 3.0], fore: [1.15, 3.45, 2.15], hand: [1.05, 1.85, 2.75], toe: [1.05, 0, 2.95], thigh: [0.95, 5.2, -3.6], shin: [1.2, 3.75, -2.75], foot: [1.05, 2.05, -4.25], hoof: [1.05, 0, -3.95] }), ...tail(6.35, -5.55, 0.62),
  },
  shape({ ell, cap }, J) {
    ell("hips", [0, 5.45, -3.3], [1.66, 2.1, 2.3], 0.8); ell("spine", [0, 5.38, -0.7], [1.8, 2.38, 3.1], 1); ell("chest", [0, 5.6, 2.1], [1.72, 2.62, 2.55], 1); ell("chest", [0, 7.05, 2.0], [0.9, 1.45, 2.6], 1.2);
    cap("neck", [0, 6.35, 3.3], [0, 6.35, 5.1], 1.95, 1.5, 1.1);
    ell("head", [0, 6.45, 5.75], [1.2, 1.3, 1.45], 0.7); cap("head", [0, 6.2, 6.3], [0, 5.7, 7.6], 1.14, 0.84, 0.6); cap("snout", [0, 5.68, 7.4], [0, 5.14, 8.7], 0.83, 0.57, 0.4); cap("jaw", [0, 5.25, 6.0], [0, 4.78, 8.2], 0.85, 0.36, 0.4);
    for (const [s, k] of [["L", 1], ["R", -1]]) {
      const at = (n) => J[n + s]; ell("head", [0.68 * k, 5.75, 6.15], [0.6, 0.85, 1.0], 0.5); ell("head", [0.55 * k, 6.95, 6.35], [0.42, 0.32, 0.75], 0.35);
      cap(`arm${s}`, [0.95 * k, 5.2, 2.9], at("fore"), 1.3, 0.72, 0.7); cap(`fore${s}`, at("fore"), at("hand"), 0.62, 0.36, 0.3); cap(`hand${s}`, at("hand"), [1.05 * k, 0.55, 2.8], 0.34, 0.25, 0.15); cap(`toe${s}`, [1.05 * k, 0.55, 2.8], [1.05 * k, 0.32, 2.95], 0.27, 0.23, 0.12);
      cap(`thigh${s}`, [0.8 * k, 5.4, -3.6], at("shin"), 1.75, 0.95, 0.8); cap(`shin${s}`, at("shin"), at("foot"), 0.85, 0.4, 0.4); cap(`foot${s}`, at("foot"), [1.05 * k, 0.55, -4.05], 0.36, 0.26, 0.15); cap(`hoof${s}`, [1.05 * k, 0.55, -4.05], [1.05 * k, 0.32, -3.92], 0.28, 0.23, 0.12);
    }
  },
  fur(x, y, z) { let l = 0.72; l = mix(l, 0.4, between(4.8, 6, z)); l = mix(l, 0.14, between(6.4, 7.6, z)); l = mix(l, 0.015, between(8.4, 9.05, z)); if (y < 4.4) l = mix(l, 0.17, between(4.2, 2.6, y)); if (z > 4.6 && z < 7 && y < 5.6) l += 0.2; if (y > 7.2 && z < 5.4) l += 0.25; return l; },
  ear: { h: 1.75, w: 0.82, up: [0.5, 1, -0.05], face: [0.62, 0.05, 0.75] }, eye: { at: [0.83, 6.45, 6.95, 0.2], look: [0.8, 0.08, 0.55], color: 0x2c180b, pupil: 0.45, lid: [0.035, 0.028, 0.025], lidYoung: [0.09, 0.05, 0.03] },
  nose: { at: [0, 5.08, 9.3], r: [0.58, 0.53, 0.26], holes: [0.23, -0.02], hole: [0.11, 0.15], deep: 0.2, color: [0.12, 0.095, 0.088], young: [0.17, 0.095, 0.078] },
  /* where long bristles grow */
  strand(x, y, z, part, t, r) {
    if (part > 1.5) return t > 0.55 ? { len: 1.0, lift: 0.35, droop: 0.4, pale: 0.05 } : null; if (part > 0.5) return r() < 0.35 ? { len: 0.4, lift: 0.25, width: 0.008 } : null; if (y < 2.9 || z > 7.2) return null;
    const crest = between(0.62, 0.15, Math.abs(x)) * between(6.8, 7.6, y); if (crest > 0.05 && z > -4 && z < 6) return { len: mix(0.9, 1.75, crest) * mix(0.6, 1, between(-4, 0, z)), lift: 0.36, droop: 0.05, width: 0.015, pale: 0.25 };
    if (z > 4.8) return y < 5.8 && r() < 0.8 ? { len: 0.75, lift: 0.35, droop: 0.5, pale: 0.5 } : r() < 0.3 ? { len: 0.4, lift: 0.25 } : null; if (y < 3.9) return r() < 0.7 ? { len: 0.8, lift: 0.25, droop: 0.8 } : null; return r() < 0.8 ? { len: 0.95, lift: 0.14, droop: 0.12, pale: 0.35 } : null;
  },
  coat: /* glsl */`
vec3 coat( vec3 p, vec2 part, float n, float n2, float t, vec3 nrm ) {
  float legs = smoothstep( 4.2, 2.7, p.y ), face = smoothstep( 5.2, 6.4, p.z ), tip = smoothstep( 0.5, 0.95, t ) * step( 0.45, n2 );
  vec3 adult = mix( vec3( 0.086, 0.066, 0.05 ) * ( 0.7 + 0.6 * smoothstep( 0.3, 0.75, n3( p * vec3( 2.6, 2.6, 0.9 ) ) ) ), vec3( 0.34, 0.25, 0.16 ), tip * 0.7 ); float ruff = smoothstep( 3.2, 5.2, p.z ) * smoothstep( 9.0, 8.0, p.z ) * smoothstep( 7.6, 6.2, p.y ); adult = mix( adult, mix( vec3( 0.1, 0.08, 0.062 ), vec3( 0.42, 0.35, 0.265 ), smoothstep( 0.35, 0.95, t ) * ( 0.35 + 0.65 * n2 ) ), ruff * 0.75 ); adult = mix( adult, vec3( 0.045, 0.036, 0.031 ), smoothstep( 7.9, 8.7, p.z ) * 0.8 ); adult = mix( adult, vec3( 0.02, 0.017, 0.016 ), legs * 0.9 );
  vec3 red = mix( vec3( 0.125, 0.066, 0.036 ), vec3( 0.36, 0.235, 0.14 ), tip * 0.7 ); red = mix( red, vec3( 0.24, 0.2, 0.165 ), face * smoothstep( 6.2, 7.6, p.z ) * 0.8 ); red = mix( red, vec3( 0.035, 0.025, 0.02 ), legs * 0.85 );
  float s = atan( abs( p.x ), p.y - 5.3 ) / 3.1416 + ( n - 0.5 ) * 0.02 + 0.012 * sin( p.z * 2.3 ) + 0.03 * ( n3( vec3( p.x * 2.0, p.y * 0.8, p.z * 1.1 ) ) - 0.5 ), band = s * 13.5, zone = smoothstep( 5.0, 4.0, p.z ) * smoothstep( 0.62, 0.5, s ) * smoothstep( 3.6, 4.4, p.y ), light = smoothstep( -0.35, 0.75, 0.3 * ( n2 - 0.5 ) + cos( band * 3.1416 + 2.6 ) );
  vec3 tawny = mix( vec3( 0.19, 0.108, 0.056 ), vec3( 0.36, 0.24, 0.14 ), tip * 0.6 ), striped = mix( vec3( 0.075, 0.043, 0.026 ), vec3( 0.46, 0.32, 0.185 ), light ), piglet = mix( tawny, striped, zone * 0.85 );
  piglet = mix( piglet, vec3( 0.42, 0.32, 0.22 ), smoothstep( 0.62, 0.8, s ) * smoothstep( 6.0, 4.6, p.z ) * 0.75 ); piglet = mix( piglet, vec3( 0.13, 0.075, 0.045 ), smoothstep( 7.0, 8.6, p.z ) * 0.8 ); piglet = mix( piglet, vec3( 0.25, 0.14, 0.072 ), legs * 0.7 );
  vec3 c = mix( mix( adult, red, uRed ), piglet, uYoung );
  if ( part.x > 1.5 ) return mix( c, mix( vec3( 0.03, 0.024, 0.02 ), vec3( 0.2, 0.1, 0.05 ), uYoung ), 0.7 );
  if ( part.x > 0.5 ) return mix( mix( mix( vec3( 0.045, 0.036, 0.031 ), vec3( 0.09, 0.05, 0.03 ), uRed ), vec3( 0.36, 0.18, 0.08 ), uYoung ), vec3( 0.16, 0.11, 0.09 ), part.y * 0.5 );
  vec3 skin = mix( vec3( 0.062, 0.05, 0.047 ), vec3( 0.13, 0.075, 0.06 ), uYoung ); float bald = smoothstep( 8.6, 9.1, p.z ); c = mix( c, skin * ( 0.8 + 0.4 * n3( p * 7.0 ) ), bald );
  float eye = length( vec3( abs( p.x ) - 0.95, p.y - 6.45, p.z - 6.95 ) ); c *= mix( 0.4, 1.0, smoothstep( 0.2, 0.42, eye ) ); c = mix( c, vec3( 0.42, 0.28, 0.16 ), 0.35 * uYoung * smoothstep( 0.4, 0.5, eye ) * smoothstep( 0.85, 0.6, eye ) );
  float mouth = abs( p.y - ( 4.86 - ( p.z - 8.8 ) * 0.2 + 0.06 * sin( p.z * 3.0 ) ) ); c *= 1.0 - 0.75 * smoothstep( 0.05, 0.015, mouth ) * smoothstep( 6.9, 7.3, p.z ) * smoothstep( 9.2, 8.95, p.z );
  return c;
}`,
  extras({ at, horn, animal, THREE }) { // hooves, dewclaws, and the tusks of a male
    const toe = new THREE.CylinderGeometry(0.1, 0.175, 0.42, 10, 3), p = toe.attributes.position; for (let i = 0; i < p.count; i++) { const h = 0.21 - p.getY(i); p.setZ(i, p.getZ(i) * (1 + h * 0.9) + h * 0.42); p.setX(i, p.getX(i) * 0.86); } toe.computeVertexNormals(); const dew = new THREE.ConeGeometry(0.07, 0.24, 7).rotateX(Math.PI * 0.86);
    for (const [s, k] of [["L", 1], ["R", -1]]) for (const [b, z] of [["toe", 2.92], ["hoof", -3.95]]) for (const e of [-1, 1]) { const m = at(b + s, toe, horn, 1.05 * k + e * 0.15, 0.2, z); m.rotation.y = e * 0.12; m.castShadow = true; at(b + s, dew, horn, 1.05 * k + e * 0.2, 0.56, z - 0.24); }
    const t = new THREE.Group(), ivory = new THREE.MeshStandardMaterial({ color: 0xd9ccab, roughness: 0.35 }); t.position.set(0, 5.1 - 5.75, 8.1 - 7.5); animal.bones.snout.add(t); animal.tusks = t;
    for (const k of [1, -1]) { const c = new THREE.CatmullRomCurve3([[0.42, -0.12, 0.1], [0.66, 0.06, 0.16], [0.79, 0.36, 0.08], [0.75, 0.68, -0.08]].map(([x, y, z]) => new THREE.Vector3(x * k, y, z))), g = new THREE.TubeGeometry(c, 12, 0.085, 8), q = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < q.count; i++) { const u = Math.floor(i / 9) / 12, o = c.getPoint(u); v.fromBufferAttribute(q, i).sub(o).multiplyScalar(1 - 0.88 * u).add(o); q.setXYZ(i, v.x, v.y, v.z); } t.add(new THREE.Mesh(g, ivory)); }
  },
  young: { // a piglet is no small adult: slim trunk, long legs, large head, short snout
    joint: (n, [x, y, z]) => { if (/^tail/.test(n)) { const i = +n[4]; return [0, 6.35 - i * 0.55, -4.45]; } const head = ["head", "snout", "jaw", "earL", "earR"].includes(n), Z = z * 0.8; if (head) { const [hy, hz] = [6.55, 4.35]; return [x * 1.1, hy + (y - 6.35) * 1.08, hz + (z - 5.6) * 0.98]; } return [x * 0.82, /^(arm|thigh)/.test(n) ? y + 0.1 : y, n === "neck" ? 3.0 : Z]; },
    scale: { hips: [0.82, 0.76, 0.8], spine: [0.8, 0.7, 0.82], chest: [0.8, 0.68, 0.8], neck: [0.86, 0.78, 0.85], head: [0.98, 1.0, 1.04], snout: [0.82, 0.8, 1.02], jaw: [0.88, 0.88, 1.0], ear: [0.86, 0.82, 0.9], arm: [0.8, 1, 0.8], fore: [0.82, 1, 0.85], hand: [0.84, 1, 0.84], toe: [0.95, 1, 0.95], thigh: [0.82, 1, 0.8], shin: [0.8, 1, 0.82], foot: [0.86, 1, 0.86], hoof: [0.95, 1, 0.95], tail: [0.9, 0.9, 0.9] },
  },
};

export const WOLF = {
  name: "wolf", belly: 1.6, flank: 1.25, carry: 0.34, tip: [0, 6.8, 7.0], tail: 0.34, tailFur: 0.95, bristles: 1.5, stride: 1.25, box: { lo: [-2, -0.1, -4.9], h: 0.1, n: [41, 90, 124] },
  joints: {
    hips: [0, 6.0, -2.6], spine: [0, 6.2, -0.5], chest: [0, 6.1, 1.5], neck: [0, 6.6, 2.6], head: [0, 7.35, 4.2], snout: [0, 7.05, 5.2], jaw: [0, 6.85, 4.8],
    ...both({ ear: [0.56, 8.0, 3.95], arm: [0.7, 5.2, 2.0], fore: [0.75, 3.9, 1.35], hand: [0.7, 1.6, 1.75], toe: [0.7, 0, 1.95], thigh: [0.65, 5.7, -2.8], shin: [0.85, 4.1, -2.0], foot: [0.75, 1.95, -3.35], hoof: [0.75, 0, -3.1] }), ...tail(6.3, -4.0, 0.8),
  },
  shape({ ell, cap }, J) {
    ell("hips", [0, 5.95, -2.6], [1.0, 1.2, 1.6], 0.6); ell("spine", [0, 5.95, -0.5], [1.04, 1.2, 2.4], 0.8); ell("chest", [0, 5.7, 1.5], [1.14, 1.68, 1.9], 0.8); cap("neck", [0, 6.25, 2.2], [0, 7.15, 3.75], 1.3, 1.0, 0.7);
    ell("head", [0, 7.42, 4.35], [0.92, 0.76, 0.98], 0.4); cap("snout", [0, 7.1, 5.05], [0, 6.98, 6.5], 0.56, 0.37, 0.32); cap("jaw", [0, 6.85, 4.8], [0, 6.7, 6.25], 0.42, 0.24, 0.16);
    for (const [s, k] of [["L", 1], ["R", -1]]) {
      const at = (n) => J[n + s]; ell("head", [0.52 * k, 7.08, 4.3], [0.5, 0.55, 0.7], 0.35); ell("head", [0.34 * k, 7.72, 4.9], [0.26, 0.16, 0.32], 0.25);
      cap(`arm${s}`, [0.65 * k, 5.4, 1.9], at("fore"), 0.9, 0.48, 0.5); cap(`fore${s}`, at("fore"), at("hand"), 0.42, 0.27, 0.2); cap(`hand${s}`, at("hand"), [0.7 * k, 0.4, 1.8], 0.28, 0.24, 0.12); cap(`thigh${s}`, [0.6 * k, 5.7, -2.7], at("shin"), 1.2, 0.64, 0.6); cap(`shin${s}`, at("shin"), at("foot"), 0.54, 0.26, 0.3); cap(`foot${s}`, at("foot"), [0.75 * k, 0.4, -3.2], 0.27, 0.23, 0.12);
      for (const [b, x, z] of [["toe", 0.7, 1.95], ["hoof", 0.75, -3.08]]) { ell(b + s, [x * k, 0.24, z - 0.08], [0.27, 0.22, 0.32], 0.12); for (const [o, f] of [[-0.24, 0.16], [-0.085, 0.3], [0.085, 0.3], [0.24, 0.16]]) ell(b + s, [x * k + o, 0.15, z + f], [0.105, 0.14, 0.2], 0.05); }
    }
  },
  fur(x, y, z) { let l = 0.72; l = mix(l, 0.95, between(0.6, 2, z) * between(4.6, 5.6, y)); l = mix(l, 0.62, between(3.2, 3.9, z)); l = mix(l, y < 7.1 ? 0.42 : 0.2, between(3.9, 4.5, z)); l = mix(l, 0.07, between(4.6, 5.3, z)); l = mix(l, 0.02, between(6.5, 6.75, z)); if (y < 5) l = mix(l, 0.11, between(5, 3.5, y)); if (y < 0.5) l = 0.06; return l; },
  ear: { h: 1.02, w: 0.5, up: [0.24, 1, -0.08], face: [0.4, 0.05, 0.9] }, eye: { at: [0.5, 7.44, 5.0, 0.125], look: [0.5, 0.08, 0.86], color: 0xb07a1e, pupil: 0.27, lid: [0.02, 0.016, 0.014] },
  nose: { at: [0, 7.04, 6.76], r: [0.22, 0.18, 0.17], holes: [0.1, 0.0], hole: [0.045, 0.05], deep: 0.09, pad: true, color: [0.02, 0.018, 0.018] },
  strand(x, y, z, part, t, r) { if (part > 1.5) return { len: 1.0, lift: 0.3, droop: 0.15, pale: 0.1 }; if (part > 0.5 || y < 4.6 || z > 4.4) return null; if (z > 1 && y > 5) return { len: 1.0, lift: 0.24, pale: 0.25 }; return y > 6.4 && z > -1 ? { len: 0.95, lift: 0.22, pale: 0.25 } : r() < 0.7 ? { len: 0.75, lift: 0.14, pale: 0.25 } : null; },
  coat: /* glsl */`
vec3 coat( vec3 p, vec2 part, float n, float n2, float t, vec3 nrm ) {
  float tip = smoothstep( 0.45, 0.85, t ), back = smoothstep( 5.7, 7.0, p.y + ( n3( p * vec3( 1.6, 1.6, 0.9 ) ) - 0.5 ) * 1.2 ), low = smoothstep( 5.5, 4.4, p.y );
  vec3 c = mix( vec3( 0.2, 0.155, 0.108 ), vec3( 0.27, 0.225, 0.17 ), tip * step( 0.5, n ) ); c = mix( c, vec3( 0.04, 0.035, 0.032 ), back * mix( 0.45, 1.0, tip ) * step( 0.25, n2 ) * 0.9 ); c = mix( c, vec3( 0.27, 0.195, 0.125 ), low * 0.85 ); c = mix( c, vec3( 0.36, 0.31, 0.245 ), smoothstep( 6.3, 5.4, p.y ) * smoothstep( 1.4, 2.8, p.z ) * 0.7 );
  if ( part.x > 1.5 ) return mix( c * 0.85, vec3( 0.02 ), max( smoothstep( 0.72, 0.92, part.y ), 0.6 * tip * step( 0.4, n2 ) ) ); if ( part.x > 0.5 ) return mix( vec3( 0.25, 0.155, 0.09 ), vec3( 0.42, 0.36, 0.29 ), part.y ) * ( 0.8 + 0.4 * n );
  float head = smoothstep( 3.7, 4.4, p.z ); vec3 crown = mix( vec3( 0.2, 0.16, 0.12 ), vec3( 0.07, 0.06, 0.052 ), step( 0.4, n2 ) * 0.5 ), pale = vec3( 0.47, 0.41, 0.335 );
  vec3 f = mix( pale, crown, smoothstep( 7.0, 7.3, p.y + 0.12 * ( n - 0.5 ) ) ); f = mix( f, vec3( 0.31, 0.185, 0.095 ), smoothstep( 4.9, 5.4, p.z ) * smoothstep( 7.12, 7.32, p.y ) * 0.85 ); f = mix( f, pale * 0.85, 0.6 * smoothstep( 0.2, 0.08, length( vec3( abs( p.x ) - 0.36, p.y - 7.74, ( p.z - 5.05 ) * 0.7 ) ) ) );
  f *= mix( 0.16, 1.0, smoothstep( 0.13, 0.22, length( vec3( abs( p.x ) - 0.6, p.y - 7.44, p.z - 5.02 ) ) ) ); f *= 1.0 - 0.85 * smoothstep( 0.035, 0.01, abs( p.y - 6.76 - 0.05 * sin( p.z * 2.5 ) ) ) * smoothstep( 5.0, 5.3, p.z ); c = mix( c, f, head ); if ( p.z > 6.72 ) c *= 0.3; return c;
}`,
};
