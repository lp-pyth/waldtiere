// Two bodies for one skeleton (see squirrel.js): the red squirrel and the pine marten, drawn from photographs. Units: a squirrel's cm.
// joints: rest position of every bone · shape: the body field · ear: a cupped blade · tail and guard: long single hairs · coat: colour in GLSL · move: how it stands, sits and bounds
import { clamp, lerp, smooth } from "./util.js";

const both = (f) => { for (const [s, k] of [["L", 1], ["R", -1]]) f(s, k); }, mix3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t));
const NOISE = /* glsl */`
  float h3( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }`;
const paws = (cap, s, k, h, f, w, n) => { // toes spread from the paw
  cap("hand" + s, h, [h[0], 0.3 * w, h[2] + 0.55], 0.3 * w, 0.27 * w, 0.15); cap("foot" + s, f, [f[0] + 0.1 * k, 0.3 * w, f[2] + 1.9], 0.36 * w, 0.33 * w, 0.2);
  for (let i = 0; i < n; i++) { const m = (n - 1) / 2, o = (i - m) * 0.2 * w, l = 0.85 - Math.abs(i - m) * 0.14;
    cap("hand" + s, [h[0] + o * 0.8, 0.26 * w, h[2] + 0.6], [h[0] + o * 1.8, 0.14 * w, h[2] + 0.7 + l], 0.14 * w, 0.09 * w, 0.06);
    cap("foot" + s, [f[0] + 0.1 * k + o, 0.27 * w, f[2] + 2], [f[0] + 0.1 * k + o * 1.9, 0.14 * w, f[2] + 2.15 + l], 0.15 * w, 0.1 * w, 0.07); }
};

export const SQUIRREL = {
  name: "squirrel", link: 1.75, tail0: [0, 4.4, -5.6], box: [[-3.4, -0.2, -7.1], [48, 62, 116]], toes: 4, paw: 1, density: 13,
  joints: { hips: [0, 4.3, -3], spine: [0, 4.9, -0.6], chest: [0, 4.6, 2], neck: [0, 5, 4], head: [0, 5.9, 5.5], ear: [0.86, 7, 5.15], arm: [1.25, 3.9, 3], fore: [1.6, 2.3, 1.9], hand: [1.4, 0.7, 3.2], thigh: [1.3, 4, -3.5], shin: [2.05, 2.8, -1.3], foot: [1.8, 0.8, -4] },
  shape(ell, cap, at) {
    ell("hips", [0, 4.25, -3.2], [2.2, 2.6, 2.85], 0.8); ell("spine", [0, 4.35, -0.8], [2.0, 2.3, 3.0], 1); ell("chest", [0, 4.05, 2.0], [1.75, 2, 2.6], 1); cap("neck", [0, 4.6, 3.3], [0, 5.7, 5.1], 1.65, 1.35, 0.9);
    ell("head", [0, 6.12, 5.8], [1.5, 1.52, 1.72], 0.7); cap("head", [0, 5.92, 6.6], [0, 5.52, 7.72], 1.04, 0.52, 0.6); cap("head", [0, 5.25, 6.35], [0, 5.1, 7.4], 0.62, 0.32, 0.4);
    both((s, k) => { ell("head", [0.68 * k, 5.45, 6.3], [0.74, 0.78, 0.95], 0.5); cap("arm" + s, [1.1 * k, 3.9, 2.8], at("fore", k), 1.05, 0.62, 0.6); cap("fore" + s, at("fore", k), at("hand", k), 0.58, 0.34, 0.2);
      cap("thigh" + s, [1.2 * k, 3.9, -3.3], at("shin", k), 1.95, 1.1, 0.7); cap("shin" + s, at("shin", k), at("foot", k), 0.85, 0.36, 0.35); paws(cap, s, k, at("hand", k), at("foot", k), 1, 4); });
  },
  fur(x, y, z) { let l = 0.44; l = lerp(l, 0.2, smooth(4.6, 6, z)); l = lerp(l, 0.05, smooth(6.5, 7.6, z)); l = lerp(l, 0.045, smooth(2.2, 0.7, y)); return y > 1 && y < 3.4 && z < 4 ? l * 1.15 : l; },
  ear: { foot: [0.72, 0.12, 0.68], up: [0.2, 1, -0.22], long: 1.75, wide: (t) => 0.62 * Math.pow(Math.max(0, 1 - t), 0.55) * (0.8 + 0.5 * t), cup: 0.34 },
  core: (t) => 0.62 * Math.pow(1 - t, 0.6) + 0.1, tuft: true,
  tail: { n: 11500, len: (t, c) => lerp(0.9, 3.7, smooth(0, 0.22, t)) * (0.74 + 0.26 * Math.abs(c)), width: 0.03, root: 0.45, color: (q, pale) => mix3(mix3([0.1, 0.026, 0.009], [0.3, 0.068, 0.014], smooth(0.05, 0.5, q)), [0.52, 0.17, 0.04], smooth(0.55, 1, q) * (0.6 + pale)), glow: "vec3( 0.55, 0.34, 0.2 )" },
  guard: { n: 2600, len: 0.75, color: (x, y, z) => (y > 3.6 && z < 5.2 ? mix3([0.34, 0.085, 0.02], [0.24, 0.06, 0.018], smooth(5.2, 6.6, y)) : null) },
  eye: { at: [1.06, 6.42, 6.5], r: 0.44, lid: [1.24, 6.44, 6.57], ring: 0.4 }, nose: { at: [0, 5.7, 8.16], r: 0.2, color: 0x2c1512 }, whisker: [0.5, 5.4, 7.5], hairs: 6, reach: 1,
  move: { sit: 0.95, drop: 1.1, upright: true, arch: 0.2, flex: 1, fore: 0, hind: 0, low: 0.25 },
  coat: NOISE + /* glsl */`
  vec3 coat( vec3 p, vec2 part, float n, vec3 nrm ) { // summer coat of the red form: fox red, greyer face, clean white underside
    vec3 red = vec3( 0.37, 0.09, 0.019 ), back = vec3( 0.27, 0.066, 0.018 ), orange = vec3( 0.46, 0.135, 0.026 ), face = vec3( 0.29, 0.12, 0.052 ), buff = vec3( 0.55, 0.35, 0.19 ), white = vec3( 0.84, 0.78, 0.68 );
    if ( part.x > 1.5 ) return mix( back * 0.8, red, n );
    if ( part.x > 0.5 ) return mix( mix( face * 0.75, vec3( 0.12, 0.05, 0.025 ), smoothstep( 7.6, 8.9, p.y ) ), vec3( 0.36, 0.2, 0.15 ), part.y * 0.65 );
    float j = ( n - 0.5 ) * 0.07, s = atan( abs( p.x ), p.y - 4.1 ) / 1.5708 + j;
    vec3 c = mix( back, red, smoothstep( 0.1, 0.55, s ) );
    c = mix( c, orange, smoothstep( 0.75, 1.15, s ) * 0.7 ); c = mix( c, orange, ( 1.0 - smoothstep( 1.8, 3.4, p.y ) ) * 0.85 ); // legs
    float inner = smoothstep( 1.55, 1.15, abs( p.x ) + j ) * max( smoothstep( 2.3, 3.0, p.y ), smoothstep( 1.1, 0.8, abs( p.x ) ) );
    c = mix( c, white, smoothstep( -0.3, -0.55, nrm.y + j ) * smoothstep( 1.1, 1.5, p.y ) * inner * smoothstep( -5.4, -4.4, p.z ) );
    c = mix( c, white, smoothstep( 0.25, 0.5, nrm.z + j ) * ( 1.0 - smoothstep( 4.6, 5.2, p.y ) ) * smoothstep( 1.6, 2.6, p.z ) * inner );
    float head = smoothstep( 4.7, 5.8, p.z );
    if ( head > 0.0 ) {
      vec3 f = mix( mix( face, red, 0.45 ), red, smoothstep( 6.4, 7.3, p.y ) * 0.5 ); f = mix( f, face, smoothstep( 0.5, 1.1, abs( p.x ) ) );
      float ring = length( vec2( p.y - 6.42, p.z - 6.5 ) * vec2( 1.0, 0.92 ) ); f = mix( f, buff, smoothstep( 0.74, 0.58, ring + j ) * smoothstep( 0.6, 0.9, abs( p.x ) ) * 0.85 ); // pale eye ring
      f = mix( f, buff * 0.9, smoothstep( 5.75, 5.3, p.y + j ) * 0.8 ); f = mix( f, buff * 0.7, smoothstep( 7.2, 7.9, p.z ) * 0.6 ); f = mix( f, white, smoothstep( 5.2, 4.95, p.y + j ) ); c = mix( c, f, head );
    }
    return c;
  }`,
};

const BROWN = [0.15, 0.078, 0.04], DARK = [0.045, 0.025, 0.017];
export const PINE = {
  name: "marten", link: 1.3, tail0: [0, 5.2, -7.9], box: [[-3.3, -0.2, -9.0], [46, 66, 140]], toes: 5, paw: 1.45, density: 10.5,
  joints: { hips: [0, 4.9, -5.2], spine: [0, 5.4, -1.6], chest: [0, 5.0, 2.4], neck: [0, 5.5, 4.9], head: [0, 6.8, 7.1], ear: [1.0, 7.55, 6.85], arm: [1.2, 4.5, 3.5], fore: [1.5, 2.75, 2.2], hand: [1.35, 0.85, 3.7], thigh: [1.2, 4.7, -5.4], shin: [1.75, 3.1, -3.5], foot: [1.55, 0.95, -6.2] },
  shape(ell, cap, at) {
    ell("hips", [0, 4.85, -5.3], [1.75, 2.0, 2.7], 0.8); ell("spine", [0, 5.15, -1.7], [1.6, 1.75, 3.9], 1); ell("chest", [0, 4.9, 2.2], [1.6, 1.9, 2.9], 1); cap("neck", [0, 5.3, 3.8], [0, 6.6, 6.7], 1.5, 1.25, 0.9);
    ell("head", [0, 6.92, 7.4], [1.42, 1.12, 1.6], 0.6); cap("head", [0, 6.8, 8.1], [0, 6.45, 9.72], 0.84, 0.32, 0.5); cap("head", [0, 6.3, 7.9], [0, 6.15, 9.3], 0.58, 0.2, 0.35);
    both((s, k) => { ell("head", [0.68 * k, 6.6, 7.5], [0.72, 0.78, 1.05], 0.5); cap("arm" + s, [1.0 * k, 4.5, 3.2], at("fore", k), 1.1, 0.72, 0.6); cap("fore" + s, at("fore", k), at("hand", k), 0.68, 0.46, 0.25);
      cap("thigh" + s, [1.05 * k, 4.6, -5.2], at("shin", k), 1.6, 1.0, 0.7); cap("shin" + s, at("shin", k), at("foot", k), 0.85, 0.46, 0.35); paws(cap, s, k, at("hand", k), at("foot", k), 1.45, 5); });
  },
  fur(x, y, z) { let l = 0.72; l = lerp(l, 0.3, smooth(5.6, 7.2, z)); l = lerp(l, 0.06, smooth(8.2, 9.5, z)); l = lerp(l, 0.16, smooth(3.2, 1.2, y)); return l * clamp((Math.hypot(Math.max(0, Math.abs(z - 8.62) - 0.12), y - 7.1) - 0.2) / 0.55, y > 6.4 && z > 7.6 && Math.abs(x) > 0.4 ? 0.06 : 1); } /* short round the eyes */,
  ear: { foot: [0.42, 0.05, 0.9], up: [0.5, 1, -0.2], long: 1.35, wide: (t) => 0.98 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 1.35 - 0.35), 2.6))), cup: 0.42 },
  core: (t) => 0.62 * Math.pow(1 - t, 0.5) + 0.12, tuft: false,
  tail: { n: 9500, len: (t) => lerp(0.8, 2.15, smooth(0, 0.35, t)), width: 0.034, root: 0.45, color: (q, pale, t) => mix3(mix3([0.11, 0.06, 0.034], [0.085, 0.043, 0.025], q), DARK, smooth(0.25, 1, t) * 0.75 + pale * 0.2), glow: "vec3( 0.32, 0.22, 0.15 )" },
  guard: { n: 9000, len: 1.0, color: (x, y, z) => (z < 6.4 && y > 2.4 && !(z > 2.8 && y < 6 && Math.abs(x) < 1.4) ? mix3(DARK, [0.12, 0.062, 0.034], smooth(2.4, 5.2, y)) : null) },
  eye: { at: [0.72, 7.12, 8.46], r: 0.33, lid: [0.87, 7.13, 8.54], ring: 0.29 }, nose: { at: [0, 6.56, 10.02], r: 0.21, color: 0x241614 }, whisker: [0.42, 6.35, 9.4], hairs: 9, reach: 1.25,
  move: { sit: 0.4, drop: 2.0, upright: false, arch: 0.32, flex: 1.45, fore: 0.5, hind: -2.2, low: 0.35 },
  coat: NOISE + /* glsl */`
  vec3 coat( vec3 p, vec2 part, float n, vec3 nrm ) { // chocolate brown with paler underwool, dark legs, a cream-yellow throat patch, pale rims on the ears
    vec3 brown = vec3( 0.125, 0.064, 0.032 ), wool = vec3( 0.25, 0.155, 0.09 ), dark = vec3( 0.045, 0.026, 0.018 ), cream = vec3( 0.7, 0.52, 0.26 );
    if ( part.x > 1.5 ) return mix( brown * 0.6, dark, smoothstep( 0.2, 0.9, part.y ) );
    if ( part.x > 0.5 ) { float t = clamp( dot( p - vec3( 1.0 * sign( p.x ), 7.55, 6.85 ), vec3( 0.44 * sign( p.x ), 0.88, -0.176 ) ) / 1.35, 0.0, 1.0 ); vec3 rim = vec3( 0.62, 0.5, 0.33 ); return part.y > 0.5 ? mix( vec3( 0.3, 0.2, 0.14 ), rim, smoothstep( 0.45, 0.85, t ) ) : mix( brown * 0.75, rim, smoothstep( 0.8, 0.95, t ) ); }
    float j = ( n - 0.5 ) * 0.3; vec3 c = mix( brown, wool, ( 0.22 + 0.3 * n ) * smoothstep( 2.6, 4.2, p.y ) * smoothstep( 6.0, 4.8, p.z ) );
    c = mix( c, brown * 0.8, smoothstep( 6.2, 7.0, p.y ) * smoothstep( 6.0, 4.0, p.z ) * 0.6 ); c = mix( dark, c, smoothstep( 1.4, 3.7, p.y + j ) );
    float front = p.z - ( p.y - 5.0 ) * 0.9, bib = smoothstep( 2.5, 3.1, front + j ) * smoothstep( 0.32, 0.02, nrm.y + j * 0.5 + 0.25 * smoothstep( 1.0, 1.5, abs( p.x ) ) ) * smoothstep( 3.1, 3.7, p.y + j * 0.6 ) * smoothstep( 1.75, 1.3, abs( p.x ) + j * 0.4 ) * smoothstep( 7.9, 7.3, p.z + j * 0.3 );
    float head = smoothstep( 5.8, 7.0, p.z ) * smoothstep( 5.9, 6.4, p.y ); vec3 f = mix( vec3( 0.17, 0.092, 0.05 ), vec3( 0.2, 0.12, 0.072 ), n ); f = mix( f, vec3( 0.075, 0.042, 0.028 ), smoothstep( 8.3, 9.4, p.z ) * 0.75 ); // darker muzzle
    c = mix( c, f, head ); c = mix( c, cream * ( 0.85 + 0.3 * n ), bib ); return c;
  }`,
};
