// Shader patches on top of three's PBR material: two sun shadow cascades, wet surfaces, wind, leaf translucency, forest floor.
import * as THREE from "three";
import { SIZE, GRID, WALLOW, heights } from "./world.js";
import { digMap, digCenter, RES, TEX, TILES } from "./soil.js";

export const shared = { uTime: { value: 0 }, uWind: { value: 1 }, uCenter: { value: new THREE.Vector3() }, uSnow: { value: 0 }, uLeaves: { value: 1 }, uGreen: { value: 0 }, uBrown: { value: 0 }, uLitter: { value: 1 }, uBloom: { value: 0 }, uWet: { value: 0 } };

/* Directional light 0 = sun with a sharp map near the player; light 1 lights nothing: it carries the wide map and, in its red channel, how wet the forest is. */
const C = THREE.ShaderChunk;
C.lights_fragment_begin = C.lights_fragment_begin.replace(/#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  #if NUM_DIR_LIGHTS > 1 && ! defined( DRY )
  { float wet = directionalLights[ 1 ].color.r, up = max( 0.0, dot( geometryNormal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
    #ifdef SNOW
      float snow = SNOW;
    #else
      float white = directionalLights[ 1 ].color.g, snow = white > 0.01 ? smoothstep( 1.02 - 0.62 * white, 1.2 - 0.62 * white, up ) : 0.0;
    #endif
    wet *= 1.0 - snow; material.diffuseColor = mix( material.diffuseColor, vec3( 0.46, 0.5, 0.57 ), snow );
    #ifdef STANDARD
      material.diffuseContribution = mix( material.diffuseContribution, vec3( 0.46, 0.5, 0.57 ), snow ); material.roughness = mix( material.roughness, 0.75, snow );
    #endif
    material.diffuseColor *= 1.0 - 0.4 * wet;
    #ifdef STANDARD
      material.diffuseContribution *= 1.0 - 0.4 * wet; material.roughness = mix( material.roughness, 0.34, wet * ( 0.3 + 0.55 * up ) );
    #endif
  }
  #endif
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if ( receiveShadow ) {
    vec2 edge = abs( vDirectionalShadowCoord[ 0 ].xy - 0.5 );
    float wide = smoothstep( 0.4, 0.49, max( edge.x, edge.y ) );
    DirectionalLightShadow s0 = directionalLightShadows[ 0 ], s1 = directionalLightShadows[ 1 ];
    float a = wide < 1.0 ? getShadow( directionalShadowMap[ 0 ], s0.shadowMapSize, 1.0, s0.shadowBias, s0.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
    float b = wide > 0.0 ? getShadow( directionalShadowMap[ 1 ], s1.shadowMapSize, 1.0, s1.shadowBias, s1.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
    directLight.color *= mix( a, b, wide );
  }
  #endif
  #ifdef TRANSLUCENT
    float through = saturate( dot( - geometryNormal, directLight.direction ) ) * 0.75 + 0.12;
    reflectedLight.directDiffuse += through * directLight.color * material.diffuseColor * TRANSLUCENT;
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif
#ifdef FOLIAGE // cheap ambient for masses of leaves: sky above, warm ground below
  reflectedLight.indirectDiffuse += material.diffuseColor * mix( uGroundAmbient, uSkyAmbient, 0.5 + 0.5 * dot( geometryNormal, normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) ) );
#endif`);

/* Twelve shadow taps instead of five: smooth penumbras without a visible dither pattern. */
C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/, /* glsl */`
  #ifdef FEW_TAPS
    #define TAPS 4
  #else
    #define TAPS 10
  #endif
  shadow = 0.0;
  for ( int i = 0; i < TAPS; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, TAPS, phi ) * radius, shadowCoord.z ) );
  shadow /= float( TAPS );`);

export const heightMap = (() => {
  const t = new THREE.DataTexture(new Float32Array(heights), GRID + 1, GRID + 1, THREE.RedFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
})();
export const heightUniforms = { uHeight: { value: heightMap }, uDig: { value: digMap }, uDigC: digCenter };
export const HEIGHT_GLSL = /* glsl */`
uniform sampler2D uHeight, uDig; uniform vec2 uDigC;
/* x: how much the ground was raised or dug out, y: bare earth 0..1 */
vec2 dugAt( vec2 p ) { vec2 d = abs( p - uDigC ); return max( d.x, d.y ) > ${TILES / 2 - 1}.0 ? vec2( 0.0 ) : texture2D( uDig, ( p * ${RES}.0 + 0.5 ) / ${TEX}.0 ).rg; }
float hAt( ivec2 c ) { return texelFetch( uHeight, clamp( c, ivec2( 0 ), ivec2( ${GRID} ) ), 0 ).r; }
float bedrock( vec2 p ) {
  vec2 g = ( p + ${(SIZE / 2).toFixed(1)} ) * ${(GRID / SIZE).toFixed(3)}; ivec2 i = ivec2( floor( g ) ); vec2 f = fract( g );
  return mix( mix( hAt( i ), hAt( i + ivec2( 1, 0 ) ), f.x ), mix( hAt( i + ivec2( 0, 1 ) ), hAt( i + ivec2( 1, 1 ) ), f.x ), f.y );
}
float groundHeight( vec2 p ) { return bedrock( p ) + dugAt( p ).x; }
vec3 groundNormal( vec2 p ) { float e = 0.25; return normalize( vec3( bedrock( p - vec2( e, 0 ) ) - bedrock( p + vec2( e, 0 ) ), 2.0 * e, bedrock( p - vec2( 0, e ) ) - bedrock( p + vec2( 0, e ) ) ) ); }
`;
export const NOISE_GLSL = /* glsl */`
float h21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
float streamAt( vec2 p ) { float s = 0.35 * cos( p.x * 0.07 + 1.0 ) + 0.38 * cos( p.x * 0.19 ); return abs( p.y + 21.0 - 5.0 * sin( p.x * 0.07 + 1.0 ) - 2.0 * sin( p.x * 0.19 ) ) / sqrt( 1.0 + s * s ); }
float lawn( vec2 p ) { vec2 d = abs( p - vec2( -27.0, 15.0 ) ) - vec2( 5.1, 4.3 ); return 1.0 - smoothstep( -0.1, 0.5, max( d.x, d.y ) ); }
float mudAt( vec2 p ) { return smoothstep( ${(WALLOW.r + 0.25).toFixed(2)}, ${(WALLOW.r * 0.55).toFixed(2)}, distance( p, vec2( ${WALLOW.x.toFixed(2)}, ${WALLOW.z.toFixed(2)} ) ) ); }
float mossMask( vec2 p ) { return clamp( max( lawn( p ), smoothstep( 6.0, 2.0, streamAt( p ) ) * 0.6 ) + smoothstep( 0.5, 0.72, vnoise( p * 0.16 + 4.0 ) * 0.7 + vnoise( p * 0.9 ) * 0.3 ), 0.0, 1.0 ); }
`;

/* Adds code to a built-in material. `edits` maps "vertex:chunk" / "fragment:chunk" to a function of the original include. */
export function patch(material, name, uniforms, edits) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    for (const [key, edit] of Object.entries(edits)) {
      const [stage, chunk] = key.split(":"), prop = `${stage}Shader`, inc = `#include <${chunk}>`;
      if (!shader[prop].includes(inc)) continue;
      shader[prop] = shader[prop].replace(inc, edit(inc));
    }
  };
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + name;
  return material;
}

const WIND = /* glsl */`
uniform float uTime, uWind;
vec3 windAt( vec3 w ) {
  float gust = 0.55 + 0.45 * sin( uTime * 0.6 + w.x * 0.11 + w.z * 0.07 );
  return uWind * gust * vec3( sin( uTime * 1.3 + w.x * 0.9 + w.y * 0.5 ), 0.35 * sin( uTime * 1.9 + w.z * 1.3 ), sin( uTime * 1.1 + w.z * 0.8 + 1.7 ) );
}`;

/* Diffuse-only material for foliage; lit by the sun and the FOLIAGE ambient above. */
Object.assign(shared, { uSkyAmbient: { value: new THREE.Color() }, uGroundAmbient: { value: new THREE.Color() } });
export function foliage(options, through) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, ...options });
  m.defines = { FOLIAGE: "", FEW_TAPS: "", TRANSLUCENT: through };
  return patch(m, "foliage", { uSkyAmbient: shared.uSkyAmbient, uGroundAmbient: shared.uGroundAmbient }, { "fragment:common": (s) => `${s}\nuniform vec3 uSkyAmbient, uGroundAmbient;` });
}

/* Leaves on trees: flutter and a slight crown sway, matched in the shadow pass. */
export function leafWind(material) {
  return patch(material, "leafWind", shared, {
    "vertex:common": (s) => `${s}\n${WIND}\nattribute vec2 aLeaf; varying float vHue;`,
    "vertex:begin_vertex": (s) => `${s}
      vHue = aLeaf.x;
      vec3 lw = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
      transformed += windAt( lw ) * 0.012 + aLeaf.y * 0.02 * uWind * vec3( sin( uTime * 5.0 + aLeaf.x * 60.0 ), cos( uTime * 4.3 + aLeaf.x * 90.0 ), 0.0 );`,
  });
}
/* Ground plants: bend from the root. */
export function plantWind(material, amount) {
  return patch(material, "plantWind" + amount, shared, {
    "vertex:common": (s) => `${s}\n${WIND}`,
    "vertex:begin_vertex": (s) => `${s}
      #ifdef USE_INSTANCING
      vec3 pw = ( modelMatrix * instanceMatrix * vec4( position, 1.0 ) ).xyz;
      #else
      vec3 pw = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
      #endif
      transformed += windAt( pw * 2.0 ) * ${amount.toFixed(3)} * position.y;`,
  });
}

export function leafMaterial(tex, tint, gold, evergreen = false) {
  const m = foliage({ map: tex.leafColor, alphaMap: tex.leafAlpha, alphaTest: 0.45, color: tint }, "vec3( 1.25, 1.2, 0.45 )");
  m.alphaToCoverage = true;
  leafWind(m);
  return patch(m, "leafTint", { uGold: { value: gold }, uGreen: evergreen ? { value: 0 } : shared.uGreen, uBrown: evergreen ? { value: 0 } : shared.uBrown }, {
    "fragment:common": (s) => `${s}\nvarying float vHue; uniform float uGold, uGreen, uBrown;`,
    "fragment:map_fragment": (s) => `${s}
      float turned = clamp( uGold * ( 1.0 - uGreen ) + uBrown * 0.7, 0.0, 1.0 ), gold = smoothstep( 1.0 - turned, 1.12 - turned, vHue );
      float lum = dot( diffuseColor.rgb, vec3( 0.3, 0.6, 0.1 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb * ( 0.72 + 0.5 * fract( vHue * 7.0 ) ), lum * mix( vec3( 2.3, 1.45, 0.25 ), vec3( 1.7, 0.85, 0.32 ), uBrown * ( 0.4 + 0.6 * fract( vHue * 13.0 ) ) ), gold );
      diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.95, 1.12, 0.6 ), uGreen * ( 1.0 - gold ) );`,
  });
}
export function leafDepth(tex) {
  return leafWind(new THREE.MeshDepthMaterial({ alphaMap: tex.leafAlpha, alphaTest: 0.45, side: THREE.DoubleSide }));
}

/* A carpet of instances that wraps around the player, so detail is dense near the camera and free elsewhere. */
export function carpet(material, name, size, vertexBody, extra = {}) {
  const u = { ...shared, ...heightUniforms, ...extra };
  patch(material, name, u, {
    "vertex:common": (s) => `${s}\n${WIND}\n${HEIGHT_GLSL}\n${NOISE_GLSL}
      attribute vec2 aOff; attribute vec4 aRnd; uniform vec3 uCenter; uniform float uSnow, uLitter, uBloom; varying vec4 vRnd; varying float vK; vec3 cPos, cNor; vec2 cUv;
      void carpetPlace( vec2 raw ) {
        vRnd = aRnd;
        vec2 p = mod( aOff - uCenter.xz + ${(size / 2).toFixed(2)}, ${size.toFixed(2)} ) - ${(size / 2).toFixed(2)};
        float fade = 1.0 - smoothstep( ${(size * 0.36).toFixed(2)}, ${(size * 0.49).toFixed(2)}, length( p ) );
        p += uCenter.xz;
        vec2 dug = dugAt( p ); fade *= step( 1.15, streamAt( p ) ) * step( 0.35, 1.0 - mudAt( p ) - 0.3 * aRnd.y ) * smoothstep( 0.5, 0.25, dug.y + ( aRnd.x - 0.5 ) * 0.4 ); vec3 gn = groundNormal( p );
        ${vertexBody}
      }`,
    "vertex:uv_vertex": () => `carpetPlace( uv );
      #ifdef USE_MAP
        vMapUv = cUv;
      #endif
      #ifdef USE_ALPHAMAP
        vAlphaMapUv = cUv;
      #endif`,
    "vertex:beginnormal_vertex": () => "vec3 objectNormal = cNor;",
    "vertex:begin_vertex": () => "vec3 transformed = cPos;",
  });
  return material;
}

/* Foliage between the camera and the animal dissolves. uSubject = animal in view space, uClear = radius. */
shared.uSubject = { value: new THREE.Vector3(0, 0, -1) }; shared.uClear = { value: 0.1 };
export function clearView(material) {
  return patch(material, "clearView", { uSubject: shared.uSubject, uClear: shared.uClear }, {
    "fragment:common": (s) => `${s}\nuniform vec3 uSubject; uniform float uClear;`,
    "fragment:alphatest_fragment": (s) => `${s}
      { vec3 P = - vViewPosition; float t = clamp( dot( P, uSubject ) / dot( uSubject, uSubject ), 0.0, 1.0 ), r = mix( 0.7, 1.0, t ) * uClear, l = length( P - uSubject * t );
        if ( t < 0.93 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > smoothstep( 0.45 * r, r, l ) ) discard; }`,
  });
}
