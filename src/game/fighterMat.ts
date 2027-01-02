// Fighter surface shader: three's PBR material plus cloth swing, smear frames, hit flash, power glow and an
// alternate colourway for mirror matches. BLASTFORGE's fire has its own flame shader on the same rig data.
import * as THREE from 'three';

export interface BodyUniforms {
  uTime: { value: number };
  uPrev: { value: THREE.DataTexture | null };
  /** cloth offset at the loosest vertices (metres, model space) and flutter strength */
  uCloth: { value: THREE.Vector3 };
  uWind: { value: number };
  uSmear: { value: number };
  /** how far the whole body travelled in the smear window, so lunges do not smear the torso */
  uCarry: { value: THREE.Vector3 };
  uFlash: { value: number };
  uFlashCol: { value: THREE.Color };
  uPower: { value: number };
  uHue: { value: number };
  /** tint and strength of the light coming out of the body */
  uGlow: { value: THREE.Color };
  uFade: { value: number };
  /** the player's own colours: cloth dye (strength in w), how far it lifts dark cloth, what stays undyed, and the power colour */
  uDye: { value: THREE.Vector4 }; uLift: { value: number }; uKeep: { value: number }; uInk: { value: THREE.Vector4 };
  /** first person: 1 hides this body's own head, and anything touching the lens */
  uEyes: { value: number };
  uHeadBone: { value: number }; uCollar: { value: number[] };
  uBox0: { value: THREE.Vector3 };
  uBox1: { value: THREE.Vector3 };
}
export function bodyUniforms(): BodyUniforms {
  return {
    uTime: { value: 0 }, uPrev: { value: null }, uCloth: { value: new THREE.Vector3() }, uWind: { value: 0.02 }, uSmear: { value: 0 }, uCarry: { value: new THREE.Vector3() },
    uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 1, 1) }, uPower: { value: 1 }, uHue: { value: 0 }, uGlow: { value: new THREE.Color(1, 1, 1) }, uFade: { value: 1 }, uDye: { value: new THREE.Vector4(0, 0, 0, 0) }, uLift: { value: 0 }, uKeep: { value: 0 }, uInk: { value: new THREE.Vector4(0, 0, 0, 0) }, uEyes: { value: 0 }, uHeadBone: { value: -1 },
    uBox0: { value: new THREE.Vector3() }, uBox1: { value: new THREE.Vector3(1, 1, 1) }, uCollar: { value: [-1, -1, -1, -1, -1, -1] },
  };
}

const VERT_HEAD = /* glsl */`
  uniform float uTime, uWind, uSmear; uniform vec3 uCloth, uCarry, uBox0, uBox1;
  uniform highp sampler2D uPrev;
  uniform float uHeadBone, uCollar[6]; varying float vHead, vCollar;
  attribute float _loose; varying float vHang; varying vec3 vP01;
  float fh(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.55); }
  mat4 prevBone(float i) {
    int size = textureSize(uPrev, 0).x, j = int(i) * 4, x = j % size, y = j / size;
    return mat4(texelFetch(uPrev, ivec2(x, y), 0), texelFetch(uPrev, ivec2(x + 1, y), 0), texelFetch(uPrev, ivec2(x + 2, y), 0), texelFetch(uPrev, ivec2(x + 3, y), 0));
  }`;
const SWING = /* glsl */`
  vP01 = (position - uBox0) / uBox1; vHang = _loose; vHead = 0.0; vCollar = 0.0;
  #ifdef USE_SKINNING
  vHead = dot(skinWeight, vec4(lessThan(abs(skinIndex - vec4(uHeadBone)), vec4(0.5))));
  for (int i = 0; i < 6; i++) vCollar += dot(skinWeight, vec4(lessThan(abs(skinIndex - vec4(uCollar[i])), vec4(0.5))));
  #endif
  if (_loose > 0.001) {
    vec3 ph = vP01 * vec3(9.0, 5.0, 7.0);
    float wv = sin(uTime * 4.3 + ph.x * 2.0 + ph.y * 1.6) + 0.6 * sin(uTime * 7.1 - ph.z * 2.6 + ph.x);
    transformed += uCloth * _loose + objectNormal * wv * uWind * _loose;
  }`;
// Vertices on the trailing side of a fast limb stay behind for a moment, in uneven streaks: a drawn smear.
const SMEAR = /* glsl */`
  #ifdef USE_SKINNING
  if (uSmear > 0.001) {
    vec4 pv = bindMatrix * vec4(position, 1.0);
    vec4 ps = prevBone(skinIndex.x) * pv * skinWeight.x + prevBone(skinIndex.y) * pv * skinWeight.y + prevBone(skinIndex.z) * pv * skinWeight.z + prevBone(skinIndex.w) * pv * skinWeight.w;
    vec3 vel = transformed - (bindMatrixInverse * ps).xyz - uCarry; float sp = length(vel);
    float k = smoothstep(0.13, 0.32, sp) * uSmear;
    if (k > 0.0) {
      vec3 dir = vel / sp; float back = smoothstep(0.25, -0.75, dot(dir, normalize(objectNormal)));
      transformed -= dir * min(sp, 0.34) * k * back * (0.3 + 0.7 * fh(vP01 * vec3(46.0, 60.0, 46.0)));
    }
  }
  #endif`;
const FRAG_HEAD = /* glsl */`
  uniform float uFlash, uPower, uHue, uFade, uTime; uniform vec3 uFlashCol, uGlow; varying float vHang; varying vec3 vP01;
  vec3 hueTurn(vec3 c, float a){ vec3 k = vec3(0.57735); float s = sin(a), o = cos(a); return max(vec3(0.0), c * o + cross(k, c) * s + k * dot(k, c) * (1.0 - o)); }
  uniform vec4 uDye, uInk; uniform float uLift, uKeep;
  // Dye: keep the folds and the wear, change the colour. Skin, bone and gold are warm and only mildly saturated, so they stay.
  float skin(vec3 c) {
    vec3 s = sqrt(c); float hi = max(s.r, max(s.g, s.b)), lo = min(s.r, min(s.g, s.b)), sat = (hi - lo) / max(hi, 1e-3);
    return smoothstep(0.0, 0.05, s.r - s.g) * smoothstep(0.02, 0.09, (s.g - s.b) / max(hi, 1e-3)) * smoothstep(0.14, 0.24, sat) * (1.0 - smoothstep(uKeep - 0.08, uKeep, sat)) * smoothstep(0.16, 0.3, hi);
  }
  vec3 dyed(vec3 c) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, uDye.rgb * mix(l * 1.9, 0.05 + pow(l, 0.6) * 1.05, uLift), uDye.w * (1.0 - skin(c))); }
  vec3 inked(vec3 c) { return mix(c, uInk.rgb * max(c.r, max(c.g, c.b)) * 0.85, uInk.w); }`;

/** Patch a loaded fighter material in place. */
export function patchBody(m: THREE.MeshStandardMaterial, u: BodyUniforms, smear: boolean) {
  const eyes = /* glsl */`if (uEyes > 0.5 && (vHead > 0.45 || length(vViewPosition) < 0.13 || (vCollar > 0.4 && vViewPosition.y < 0.16 * uEyes * uEyes && length(vViewPosition) < 0.62 * uEyes))) discard; // shoulder plates and collars never stand in front of the eyes`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_HEAD}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${SWING}\n${smear ? SMEAR : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n uniform float uEyes; varying float vHead, vCollar;\n${FRAG_HEAD}`)
      .replace('#include <map_fragment>', eyes + '\n#include <map_fragment>\n if (uHue != 0.0) { float sk = uKeep < 1.0 ? skin(diffuseColor.rgb) : 0.0; diffuseColor.rgb = mix(hueTurn(diffuseColor.rgb, uHue), diffuseColor.rgb, sk); } if (uDye.w > 0.0) diffuseColor.rgb = dyed(diffuseColor.rgb);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= uGlow;\n if (uHue != 0.0) totalEmissiveRadiance = hueTurn(totalEmissiveRadiance, uHue);\n if (uInk.w > 0.0) totalEmissiveRadiance = inked(totalEmissiveRadiance);\n totalEmissiveRadiance *= uPower;')
      .replace('#include <opaque_fragment>', `
        float fres = pow(1.0 - saturate(dot(normalize(vViewPosition), normal)), 2.4);
        outgoingLight = mix(outgoingLight, uFlashCol * (0.5 + 1.8 * fres), uFlash * (0.16 + 0.84 * fres));
        if (uFade < 0.999) { vec2 g = mod(floor(gl_FragCoord.xy), 4.0); float b = fract(dot(g, vec2(0.5, 0.25)) + g.x * g.y * 0.0625); if (b > uFade) discard; }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (smear ? 'body-smear' : 'body');
  m.needsUpdate = true;
}

/** Living fire: tongues lick upward and trail behind movement; hot at the root, red and ragged at the tips. */
export function flameMaterial(src: THREE.MeshStandardMaterial, u: BodyUniforms, tint?: readonly [number, number, number], /** candles: several small flames in one mesh, so height up the box means nothing */ tiny = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: 'Flame', color: 0x000000, roughness: 1, side: THREE.DoubleSide, transparent: true, depthWrite: true });
  src.dispose();
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u, { uBurn: { value: tint ? new THREE.Vector4(...tint, 1) : new THREE.Vector4() } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n uniform float uTime, uPower; uniform vec3 uCloth, uBox0, uBox1; varying vec3 vP01; varying float vHang;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        vP01 = (position - uBox0) / uBox1; float up = ${tiny ? '0.16' : 'clamp(vP01.y, 0.0, 1.0)'}; vHang = up;
        float lick = up * up * (0.6 + 0.4 * uPower);
        vec3 n = normalize(objectNormal);
        transformed += n * (sin(uTime * 11.0 - up * 9.0 + vP01.x * 7.0) * 0.022 + sin(uTime * 17.0 - up * 14.0 + vP01.z * 9.0) * 0.012) * up;
        transformed.y += lick * (0.05 + 0.05 * sin(uTime * 13.0 + vP01.x * 12.0)) ;
        transformed.x += sin(uTime * 7.0 - up * 6.0) * 0.03 * up;
        transformed += uCloth * 0.55 * lick;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_HEAD}
        uniform vec4 uBurn; float fn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float r = 0.0;
          for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1); vec3 w = mix(1.0 - f, f, o); r += w.x * w.y * w.z * fract(sin(dot(i + o, vec3(12.99, 78.23, 37.72))) * 43758.55); } return r; }`)
      .replace('#include <opaque_fragment>', `
        float face = abs(dot(normalize(vViewPosition), normal)); float n1 = fn(vec3(vP01.x * 7.0, vP01.y * 5.0 - uTime * 3.2, vP01.z * 7.0)), n2 = fn(vec3(vP01.x * 15.0, vP01.y * 9.0 - uTime * 6.0, vP01.z * 15.0));
        float heat = face * 1.05 + (n1 * 0.7 + n2 * 0.35 - 0.5) - vHang * 0.75;
        vec3 fire = mix(vec3(0.55, 0.03, 0.0), vec3(3.2, 0.62, 0.04), smoothstep(-0.25, 0.3, heat)); fire = mix(fire, vec3(6.5, 3.3, 0.85), smoothstep(0.35, 0.95, heat));
        if (uBurn.w > 0.0) fire = uBurn.rgb * (0.1 + 0.62 * dot(fire, vec3(0.34, 0.24, 0.1))) + vec3(1.6) * smoothstep(0.7, 1.2, heat);
        if (heat < -0.34 + vHang * 0.12) discard;
        if (uHue != 0.0) fire = hueTurn(fire, uHue); if (uInk.w > 0.0) fire = mix(inked(fire), fire, smoothstep(3.5, 9.0, fire.r + fire.g) * 0.35);
        outgoingLight = fire * uPower; diffuseColor.a = smoothstep(-0.4, 0.0, heat);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (tiny ? 'candle' : 'flame');
  return m;
}
