// The forest floor: nested grids around the player, 1.6 cm fine at the feet and coarser further out, all bent by the same heights the collision uses.
import * as THREE from "three";
import { shared, patch, heightUniforms, HEIGHT_GLSL, NOISE_GLSL } from "./materials.js";
import { RES, TEX } from "./soil.js";

const M = 208, LEVELS = 8; // cells per side; the finest level spans M / 64 metres
function grid(hole) {
  const pos = [], idx = [], at = new Int32Array((M + 1) ** 2).fill(-1), put = (i, j) => { const k = j * (M + 1) + i; if (at[k] < 0) { at[k] = pos.length / 3; pos.push(i - M / 2, 0, j - M / 2); } return at[k]; };
  const a = M / 4 + 2, b = (M * 3) / 4 - 2; // one level overlaps the next by two cells, where both are equal
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { if (hole && i >= a && i < b && j >= a && j < b) continue; const p = put(i, j), q = put(i, j + 1), r = put(i + 1, j + 1), s = put(i + 1, j); idx.push(p, q, s, q, r, s); }
  const g = new THREE.BufferGeometry(), n = new Float32Array(pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); g.setIndex(idx); return g;
}
const PLACE = /* glsl */`
  vec4 cell = modelMatrix * vec4( position, 1.0 ); float space = length( modelMatrix[ 0 ].xyz );
  vec2 far = abs( position.xz ) / ${(M / 2).toFixed(1)}, odd = mod( position.xz, 2.0 ) * space * vec2( 1.0, -1.0 );
  float melt = smoothstep( 0.72, 0.94, max( far.x, far.y ) ), lift = groundHeight( cell.xz );
  if ( melt > 0.0 && abs( odd.x ) + abs( odd.y ) > 0.0 ) lift = mix( lift, 0.5 * ( groundHeight( cell.xz + odd ) + groundHeight( cell.xz - odd ) ), melt ); // seamless towards the coarser level
  transformed.y = lift;`;

export class Ground {
  constructor(scene, tex) {
    const mat = groundMaterial(tex), full = grid(false), ring = grid(true), depth = patch(new THREE.MeshDepthMaterial({ side: THREE.BackSide }), "groundD", heightUniforms, { "vertex:common": (s) => `${s}\n${HEIGHT_GLSL}`, "vertex:begin_vertex": (s) => `${s}\n${PLACE}` });
    this.levels = [...Array(LEVELS)].map((_, l) => { const m = new THREE.Mesh(l ? ring : full, mat); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = l < 2; m.customDepthMaterial = depth; m.scale.set(2 ** l / RES, 1, 2 ** l / RES); scene.add(m); return m; });
  }
  update(p) { for (const m of this.levels) { const s = m.scale.x * 2; m.position.set(Math.round(p.x / s) * s, 0, Math.round(p.z / s) * s); } }
}

/* Three scanned grounds blended by noise and by their own brightness; below them dark humus, then lighter loam with stones and fine roots. */
function groundMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, normalMap: tex.g0n }); m.defines.SNOW = "lying";
  const u = { ...heightUniforms, uSnow: shared.uSnow, uWet: shared.uWet }; for (const [k, t] of Object.entries({ g0: "g0", g1: "g1", g2: "g2", g1n: "g1n", g2n: "g2n", gp: "pebble", gs: "soil", gsn: "soiln", gm: "mud" })) u[k] = { value: tex[t] };
  return patch(m, "ground", u, {
    "vertex:common": (s) => `${s}\nvarying vec3 vW; ${HEIGHT_GLSL}`,
    "vertex:defaultnormal_vertex": (s) => `${s}\ntransformedNormal = ( viewMatrix * vec4( groundNormal( ( modelMatrix * vec4( position, 1.0 ) ).xz ), 0.0 ) ).xyz;`,
    "vertex:begin_vertex": (s) => `${s}\n${PLACE}\nvW = vec3( cell.x, lift, cell.z );`,
    "fragment:common": (s) => `${s}\nvarying vec3 vW; uniform sampler2D g0, g1, g2, g1n, g2n, gp, gs, gsn, gm; uniform float uSnow, uWet; vec3 gw; ${HEIGHT_GLSL} ${NOISE_GLSL}
      vec2 rot( vec2 p ) { return mat2( 0.8, 0.6, -0.6, 0.8 ) * p; }`,
    "fragment:map_fragment": () => /* glsl */`
      vec2 q = vW.xz;
      vec3 c0 = texture2D( g0, q * 0.55 ).rgb, c1 = texture2D( g1, rot( q ) * 0.5 ).rgb, c2 = texture2D( g2, q * 0.7 ).rgb;
      c2.b = min( c2.b, c2.r * 0.8 ); // drop stray blue petals
      float moss = mossMask( q ), path = smoothstep( 0.55, 0.75, vnoise( q * 0.22 + 31.0 ) );
      gw = vec3( 1.0 - moss, 0.0, moss ); gw = mix( gw, vec3( 0.25, 0.75, 0.0 ), path * ( 1.0 - moss ) );
      gw *= vec3( 0.35 ) + vec3( dot( c0, vec3( 1 ) ), dot( c1, vec3( 1 ) ), dot( c2, vec3( 1 ) ) ); gw = pow( gw, vec3( 3.0 ) ); gw /= gw.x + gw.y + gw.z;
      diffuseColor.rgb = c0 * gw.x + c1 * gw.y + c2 * gw.z;
      diffuseColor.rgb *= 0.7 + 0.55 * vnoise( q * 0.35 + 9.0 );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.85, 1.08, 0.7 ), moss );
      float bed = smoothstep( 1.25, 0.8, streamAt( q ) + 0.3 * vnoise( q * 2.0 ) ), shore = smoothstep( 2.0, 1.1, streamAt( q ) ); if ( shore > 0.0 ) { diffuseColor.rgb *= mix( 1.0, 0.6, shore ); diffuseColor.rgb = mix( diffuseColor.rgb, texture2D( gp, q * 0.9 ).rgb * vec3( 0.42, 0.45, 0.38 ), bed ); }
      float grassy = lawn( q ); diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.6, 1.15, 0.4 ), grassy );
      vec2 dug = dugAt( q ); vec3 cs = texture2D( gs, q * 1.15 ).rgb, cf = texture2D( gs, rot( q ) * 3.1 ).rgb; float lumS = dot( cs, vec3( 0.4 ) ) + dot( cf, vec3( 0.25 ) );
      float bare = smoothstep( 0.3, 0.62, dug.y + ( lumS - 0.18 ) * 0.9 + ( vnoise( q * 41.0 ) - 0.5 ) * 0.22 ) * ( 1.0 - bed ), deep = clamp( - dug.x, 0.0, 0.4 );
      if ( bare > 0.0 ) { // humus, then loam: the deeper, the lighter and warmer; what was thrown out dries at the top
        float layer = smoothstep( 0.05, 0.16, deep + ( vnoise( q * 9.0 ) - 0.5 ) * 0.05 ); vec3 earth = ( cs * 0.65 + cf * 0.45 ) * mix( vec3( 0.36, 0.29, 0.24 ), vec3( 0.56, 0.45, 0.36 ), layer );
        float stone = smoothstep( 0.8, 0.84, vnoise( q * 23.0 + 7.0 ) ) * smoothstep( 0.02, 0.06, deep ); earth = mix( earth, vec3( 0.2, 0.19, 0.17 ) * ( 0.6 + lumS ), stone * 0.8 );
        float vein = min( abs( vnoise( q * 7.0 + 0.6 * vnoise( q * 19.0 ) ) - 0.5 ), abs( vnoise( rot( q ) * 11.0 + 40.0 ) - 0.5 ) * 1.4 ), root = smoothstep( 0.016, 0.006, vein ) * smoothstep( 0.025, 0.05, deep ) * smoothstep( 0.45, 0.6, vnoise( q * 3.0 ) ); earth = mix( earth, vec3( 0.26, 0.15, 0.075 ) * ( 0.7 + lumS ), root * 0.85 );
        diffuseColor.rgb = mix( diffuseColor.rgb, earth * ( 1.0 - 0.45 * smoothstep( 0.02, 0.24, deep ) + clamp( dug.x, 0.0, 0.05 ) * 5.0 ), bare );
      }
      float muddy = mudAt( q ), pool = muddy * smoothstep( 0.1, 0.45, muddy + ( vnoise( q * 2.6 ) - 0.5 ) * 0.5 + clamp( - dug.x * 3.0, -0.3, 0.2 ) - 0.35 ); if ( muddy > 0.0 ) diffuseColor.rgb = mix( diffuseColor.rgb, texture2D( gm, q * 0.6 ).rgb * mix( vec3( 0.62, 0.5, 0.4 ), vec3( 0.3, 0.24, 0.19 ), pool ), smoothstep( 0.0, 0.5, muddy + ( vnoise( q * 6.0 ) - 0.5 ) * 0.5 ) );
      float drift = vnoise( q * 1.7 + 3.0 ) * 0.6 + vnoise( q * 0.35 ) * 0.4 + dot( diffuseColor.rgb, vec3( 0.35 ) ) * 0.5, lying = smoothstep( 1.12 - 1.3 * uSnow, 1.32 - 1.3 * uSnow, drift + 0.12 );
      lying = uSnow < 0.01 ? 0.0 : lying * ( 1.0 - bare ) * ( 1.0 - 0.8 * pool ) * ( 1.0 - 0.35 * smoothstep( 0.004, 0.02, deep ) );`,
    "fragment:roughnessmap_fragment": () => "float roughnessFactor = mix( mix( roughness, 0.82, bare * ( 1.0 - lying ) ), 0.12, pool * ( 1.0 - uSnow ) );",
    "fragment:normal_fragment_maps": () => /* glsl */`
      vec2 n0 = texture2D( normalMap, q * 0.55 ).xy * 2.0 - 1.0, n1 = texture2D( g1n, rot( q ) * 0.5 ).xy * 2.0 - 1.0, n2 = texture2D( g2n, q * 0.7 ).xy * 2.0 - 1.0;
      n1 = n1 * mat2( 0.8, 0.6, -0.6, 0.8 );
      vec2 nn = ( n0 * gw.x + n1 * gw.y + n2 * gw.z ) * 1.3, ns = ( texture2D( gsn, q * 1.15 ).xy * 2.0 - 1.0 ) * 1.5 + ( texture2D( gsn, rot( q ) * 3.1 ).xy * 2.0 - 1.0 ) * mat2( 0.8, 0.6, -0.6, 0.8 ) * 1.1; nn = mix( nn, ns, bare );
      if ( muddy > 0.0 ) nn = mix( nn, ( texture2D( g2n, q * 0.45 ).xy * 2.0 - 1.0 ) * 1.4, smoothstep( 0.1, 0.5, muddy ) ) * ( 1.0 - 0.95 * pool );
      nn = mix( nn, nn * 0.12 + 0.16 * vec2( vnoise( q * 3.0 ) - 0.5, vnoise( q * 3.0 + 50.0 ) - 0.5 ), lying );
      float e = 1.2 / ${RES}.0; vec2 slope = vec2( dugAt( q + vec2( e, 0.0 ) ).x - dugAt( q - vec2( e, 0.0 ) ).x, dugAt( q + vec2( 0.0, e ) ).x - dugAt( q - vec2( 0.0, e ) ).x ) / ( 2.0 * e ) * ( 1.0 - 0.9 * pool );
      vec3 wn = inverseTransformDirection( normal, viewMatrix );
      normal = normalize( ( viewMatrix * vec4( normalize( wn + vec3( nn.x - slope.x, 0.0, - nn.y - slope.y ) ), 0.0 ) ).xyz );`,
  });
}
