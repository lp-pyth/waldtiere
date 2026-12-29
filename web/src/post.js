// HDR pipeline: scene -> ambient occlusion + light shafts (half size) -> fog -> bloom -> depth of field, grade, tone map.
import * as THREE from "three";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const vert = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }";
const COMMON = /* glsl */`
precision highp sampler2DShadow; varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uRes; uniform float uFrame;
vec3 viewPos( vec2 uv ) { vec4 p = uInvP * vec4( vec3( uv, texture2D( tDepth, uv ).x ) * 2.0 - 1.0, 1.0 ); return p.xyz / p.w; }
float ign( vec2 p ) { return fract( 52.9829189 * fract( dot( p + 5.588 * mod( uFrame, 8.0 ), vec2( 0.06711056, 0.00583715 ) ) ) ); }`;
const pass = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), vertexShader: vert, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false }));

export class Post {
  constructor(renderer, sun, wide) {
    this.r = renderer; this.sun = sun; this.wide = wide;
    const opt = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.half = new THREE.WebGLRenderTarget(1, 1, opt); this.half2 = new THREE.WebGLRenderTarget(1, 1, opt); this.comp = new THREE.WebGLRenderTarget(1, 1, opt);
    this.effects = pass({ tDepth: null, uInvP: null, uRes: new THREE.Vector2(), uFrame: 0, uP: null, uCam: null, tShadow: null, uShadow: null, uSunDir: new THREE.Vector3() }, /* glsl */`${COMMON}
      uniform mat4 uP, uCam, uShadow; uniform sampler2DShadow tShadow; uniform vec3 uSunDir;
      void main() {
        float z = texture2D( tDepth, vUv ).x; vec3 p = viewPos( vUv ); float ao = 1.0, dist = length( p );
        if ( z < 1.0 && dist < 40.0 ) {
          vec2 t = 1.0 / uRes;
          vec3 l = viewPos( vUv - vec2( t.x, 0 ) ), r = viewPos( vUv + vec2( t.x, 0 ) ), d = viewPos( vUv - vec2( 0, t.y ) ), u = viewPos( vUv + vec2( 0, t.y ) );
          vec3 dx = abs( l.z - p.z ) < abs( r.z - p.z ) ? p - l : r - p, dy = abs( d.z - p.z ) < abs( u.z - p.z ) ? p - d : u - p, n = normalize( cross( dx, dy ) );
          float R = clamp( 0.03 + 0.05 * - p.z, 0.035, 0.8 ), pix = min( R * uP[ 1 ][ 1 ] * 0.5 / - p.z, 0.2 ), a = ign( gl_FragCoord.xy ) * 6.283, o = 0.0;
          for ( int i = 0; i < 9; i ++ ) {
            float f = ( float( i ) + 0.5 ) / 9.0; a += 2.399963;
            vec3 v = viewPos( vUv + vec2( cos( a ) * uRes.y / uRes.x, sin( a ) ) * pix * f ) - p; float vv = dot( v, v );
            o += max( 0.0, dot( v, n ) - 0.02 * R - 0.001 * - p.z ) / ( sqrt( vv ) + 1e-4 ) * smoothstep( R * R * 1.6, 0.0, vv );
          }
          ao = clamp( 1.0 - o / 9.0 * 1.9, 0.0, 1.0 );
        }
        vec3 dir = p / dist, o = uCam[ 3 ].xyz, wd = mat3( uCam ) * dir; float len = min( dist, 48.0 ), j = ign( gl_FragCoord.xy + 17.0 ), acc = 0.0, last = 0.0;
        for ( int i = 0; i < 18; i ++ ) { // march towards the scene, denser near the camera
          float f = ( float( i ) + j ) / 18.0, s = len * f * f; vec3 w = o + wd * s; vec4 c = uShadow * vec4( w, 1.0 );
          acc += ( max( abs( c.x - 0.5 ), abs( c.y - 0.5 ) ) > 0.495 ? 1.0 : texture( tShadow, vec3( c.xy, c.z - 0.0012 ) ) ) * ( s - last ) * exp( - max( 0.0, w.y ) * 0.045 ); last = s;
        }
        gl_FragColor = vec4( ao, acc, dist, 1.0 );
      }`);
    this.blur = pass({ tDepth: null, uInvP: null, uRes: new THREE.Vector2(), uFrame: 0, tIn: null, uDir: new THREE.Vector2() }, /* glsl */`${COMMON} uniform sampler2D tIn; uniform vec2 uDir;
      void main() { vec4 c = texture2D( tIn, vUv ); vec2 s = c.xy; float w = 1.0;
        for ( int i = -3; i <= 3; i ++ ) if ( i != 0 ) { vec4 q = texture2D( tIn, vUv + uDir * float( i ) ); float k = exp( - abs( q.z - c.z ) / ( 0.02 + 0.03 * c.z ) - float( i * i ) * 0.12 ); s += q.xy * k; w += k; }
        gl_FragColor = vec4( s / w, c.z, 1.0 ); }`);
    this.compose = pass({ tDepth: null, uInvP: null, uRes: new THREE.Vector2(), uFrame: 0, tColor: null, tFx: null, uCam: null, uSunDir: new THREE.Vector3(), uSunCol: new THREE.Color(), uFogCol: new THREE.Color(), uFog: 0.013, uShaft: 0.02 }, /* glsl */`${COMMON}
      uniform sampler2D tColor, tFx; uniform mat4 uCam; uniform vec3 uSunDir, uSunCol, uFogCol; uniform float uFog, uShaft;
      void main() {
        vec3 col = texture2D( tColor, vUv ).rgb, p = viewPos( vUv ); float z = texture2D( tDepth, vUv ).x, dist = length( p );
        vec2 t = 1.0 / uRes, fx = vec2( 0.0 ); float w = 0.0; // depth-aware upsampling
        for ( int i = 0; i < 4; i ++ ) { vec4 q = texture2D( tFx, vUv + ( vec2( i & 1, i >> 1 ) - 0.5 ) * t ); float k = 1.0 / ( 0.002 + abs( q.z - dist ) / dist ); fx += q.xy * k; w += k; } fx /= w;
        vec3 wd = mat3( uCam ) * ( p / dist ); float mu = max( 0.0, dot( wd, uSunDir ) ), g = 0.62, phase = ( 1.0 - g * g ) / pow( 1.0 + g * g - 2.0 * g * mu, 1.5 ) * 0.25 + 0.16;
        float lum = dot( col, vec3( 0.3, 0.6, 0.1 ) );
        col *= mix( mix( vec3( fx.x ), vec3( 1.0 ), col * 0.35 / ( 1.0 + col ) ), vec3( 1.0 ), smoothstep( 1.0, 5.0, lum ) );
        float d = z < 1.0 ? dist : 90.0, f = 1.0 - exp( - pow( d * uFog, 1.35 ) ); f *= z < 1.0 ? 1.0 : 0.55 * exp( - max( 0.0, wd.y ) * 2.5 );
        col = mix( col, uFogCol * ( 0.85 + 0.9 * mu * mu ), f );
        col += uSunCol * fx.y * phase * uShaft;
        gl_FragColor = vec4( min( col, 60.0 ), 1.0 );
      }`);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.16, 0.65, 1.15);
    this.final = pass({ tDepth: null, uInvP: null, uRes: new THREE.Vector2(), uFrame: 0, tColor: null, uFocus: 0.7, uDof: 1, uExposure: 1, uFade: 0, uTime: 0, uTaps: 14, uTint: new THREE.Vector3(1, 1, 1), uSat: 1.14, uSniff: 0 }, /* glsl */`${COMMON}
      uniform sampler2D tColor; uniform float uFocus, uDof, uExposure, uFade, uTime, uSat, uSniff; uniform vec3 uTint; uniform int uTaps;
      float lin( vec2 uv ) { return 1.0 / ( uInvP[ 2 ][ 3 ] * ( texture2D( tDepth, uv ).x * 2.0 - 1.0 ) + uInvP[ 3 ][ 3 ] ); }
      float coc( float d ) { return clamp( ( 1.0 / uFocus - 1.0 / d ) * ( d > uFocus ? 0.62 : -0.5 ) * uFocus * 1.25 - 0.18, 0.0, 1.0 ); }
      vec3 aces( vec3 v ) { v = mat3( 0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * v; vec3 a = v * ( v + 0.0245786 ) - 0.000090537, b = v * ( 0.983729 * v + 0.4329510 ) + 0.238081;
        return clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * ( a / b ), 0.0, 1.0 ); }
      void main() {
        vec3 c = texture2D( tColor, vUv ).rgb; float d0 = lin( vUv ), r0 = coc( d0 ), rad = uDof * uRes.y * 0.0036;
        float tot = 1.0, a = ign( gl_FragCoord.xy ) * 6.283;
        if ( uDof > 0.0 ) for ( int i = 1; i <= uTaps; i ++ ) { a += 2.399963; float r = sqrt( float( i ) / float( uTaps ) ); vec2 q = vUv + vec2( cos( a ), sin( a ) ) * r * rad / uRes;
          float d = lin( q ), k = coc( d ); if ( d > d0 ) k = min( k, r0 ); float w = smoothstep( r - 0.2, r + 0.1, k ); c += min( texture2D( tColor, q ).rgb, 6.0 ) * w; tot += w; }
        c /= tot;
        if ( r0 < 0.15 ) { // sharpen what is in focus
          vec2 t = 1.0 / uRes; vec3 n = texture2D( tColor, vUv + vec2( t.x, 0 ) ).rgb + texture2D( tColor, vUv - vec2( t.x, 0 ) ).rgb + texture2D( tColor, vUv + vec2( 0, t.y ) ).rgb + texture2D( tColor, vUv - vec2( 0, t.y ) ).rgb;
          vec3 lo = c * 0.6, hi = c * 1.5 + 0.02; c = clamp( c + ( c - n * 0.25 ) * 0.5 * ( 1.0 - r0 / 0.15 ), lo, hi );
        }
        c = aces( c * uExposure );
        float l = dot( c, vec3( 0.25, 0.65, 0.1 ) ); c = mix( vec3( l ), c, uSat ) * uTint;
        if ( uSniff > 0.0 ) { float g = pow( l, 0.8 ) * 0.62 + 0.012, far = smoothstep( 4.0, 26.0, d0 ); c = mix( c, mix( vec3( g ), vec3( 0.09 ), far * 0.7 ) * vec3( 0.96, 1.0, 1.05 ), uSniff ); } // through the nose: grey, and dim in the distance
        vec2 v = vUv - 0.5; c *= 1.0 - dot( v, v ) * 0.55;
        c = mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
        c += ( fract( sin( dot( gl_FragCoord.xy + uTime, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * 0.018;
        gl_FragColor = vec4( c * ( 1.0 - uFade ), 1.0 );
      }`);
    this.frame = 0;
  }
  size(w, h, samples) { if (this.main.samples !== samples) { this.main.dispose(); this.main.samples = samples; } this.w = w; this.h = h; const a = w >> 1, b = h >> 1; this.main.setSize(w, h); this.comp.setSize(w, h); this.half.setSize(a, b); this.half2.setSize(a, b); this.bloom.setSize(a, b); }
  render(scene, camera, look) {
    const { r, main, half, half2, comp } = this, draw = (q, target, set) => { const u = q.material.uniforms; for (const k in set) u[k].value = set[k]; r.setRenderTarget(target); q.render(r); };
    r.setRenderTarget(main); r.clear(); r.render(scene, camera);
    const res = new THREE.Vector2(this.w, this.h), hres = new THREE.Vector2(this.w >> 1, this.h >> 1);
    const base = { tDepth: main.depthTexture, uInvP: camera.projectionMatrixInverse, uFrame: this.frame++ };
    const map = this.wide.shadow.map;
    draw(this.effects, half, { ...base, uRes: hres, uP: camera.projectionMatrix, uCam: camera.matrixWorld, tShadow: map.depthTexture, uShadow: this.wide.shadow.matrix, uSunDir: look.sunDir });
    draw(this.blur, half2, { ...base, uRes: hres, tIn: half.texture, uDir: new THREE.Vector2(1 / hres.x, 0) }); draw(this.blur, half, { ...base, uRes: hres, tIn: half2.texture, uDir: new THREE.Vector2(0, 1 / hres.y) });
    draw(this.compose, comp, { ...base, uRes: res, tColor: main.texture, tFx: half.texture, uCam: camera.matrixWorld, uSunDir: look.sunDir, uSunCol: look.sunColor, uFogCol: look.fogColor, uFog: look.fog, uShaft: look.shaft });
    this.bloom.render(r, null, comp, 0, false);
    draw(this.final, null, { ...base, uRes: res, tColor: comp.texture, uFocus: look.focus, uTaps: this.taps ?? 14, uDof: look.dof, uExposure: look.exposure, uFade: look.fade, uTint: look.tint, uSat: look.sat, uTime: this.frame % 64, uSniff: look.sniff }); for (const s of this.smells ?? []) s.render(r, camera, main.depthTexture, this.w, this.h);
  }
}
