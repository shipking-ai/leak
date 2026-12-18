// LEAK raw WebGL2 renderer: instanced procedural geometry, HDR bloom, planar ground reflection,
// GPU rain, ribbons, particles and tone-mapped composite. No third-party graphics code.
import { clamp, lerp, Mat4, mat4LookAt, mat4Multiply, mat4Perspective, orientY, Vec3, Vec4, v3 } from './math';

export interface InstOpts {
  color: Vec3;
  emissive?: Vec3;
  intensity?: number;
  gloss?: number;
  rim?: number;
  ao?: number;
  rimColor?: Vec3;
  matId?: number;
  seed?: number;
  grid?: [number, number, number, number];
  rot?: Vec3;
}
export interface RibbonSpec {
  pts: Vec3[];
  widths: number[];
  colors: Vec4[];
  additive?: boolean;
}
export interface Camera {
  pos: Vec3;
  target: Vec3;
  fov: number;
  roll?: number;
}
export interface PointLight {
  pos: Vec3;
  color: Vec3;
  radius: number;
}
export interface FrameEnv {
  time: number;
  camera: Camera;
  aspect: number;
  sunDir: Vec3;
  sunColor: Vec3;
  skyFlash: number;
  flash: number;
  flashColor: Vec3;
  awakenTint: Vec3;
  awakenAmt: number;
  shadows: [number, number];
  shadowY: [number, number];
  exposure: number;
  bloom: number;
  saturation: number;
  finalBlow: number;
  rain: number;
  lights: PointLight[];
  groundGlow: number;
  day: number;
}

const MAX_LIGHTS = 10;
const MAX_INSTANCES = 6500;
export const MAX_SKIN_BONES = 36;
const STRIDE = 32;
const PARTICLE_MAX = 2600;
const RAIN_COUNT = 1900;

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vNdc = p;
  gl_Position = vec4(p, 0.999, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
uniform vec3 uCamF, uCamR, uCamU;
uniform float uAspect, uTan, uTime, uSkyFlash, uAwakenAmt, uMirror, uDay;
uniform vec3 uAwakenTint;
out vec4 o;
float h21(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y);
}
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(11.3,7.1); a*=0.5; } return s; }
void main(){
  vec3 d = normalize(uCamF + uCamR*vNdc.x*uAspect*uTan + uCamU*vNdc.y*uTan);
  // the reflection pass uses a mirrored camera: flip y so it samples the real upper sky
  if(uMirror > 0.5) d.y = -d.y;
  float h = max(d.y, 0.0);
  vec3 zen = vec3(0.0025, 0.007, 0.032);
  vec3 mid = vec3(0.009, 0.028, 0.092);
  vec3 hor = vec3(0.026, 0.072, 0.185);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.22, h));
  col = mix(col, zen, smoothstep(0.16, 0.75, h));
  // city light pollution
  float az = atan(d.x, -d.z);
  col += vec3(1.0, 0.34, 0.16) * 0.115 * exp(-h*11.0) * (0.55 + 0.45*sin(az*2.0 + 0.7));
  col += vec3(0.95, 0.18, 0.55) * 0.12 * exp(-pow((d.x - 0.18)*2.6, 2.0) - h*7.0);
  col += vec3(0.08, 0.68, 0.95) * 0.14 * exp(-pow((d.x + 0.32)*2.2, 2.0) - h*8.0);
  // storm clouds with layered structure
  vec2 cp = d.xz / (d.y + 0.20) * 1.15 + vec2(uTime*0.012, 0.0);
  float c1 = fbm(cp*1.05);
  float c2 = fbm(cp*2.7 + vec2(4.0, 2.0) + vec2(uTime*0.01, 0.0));
  float c = c1*0.66 + c2*0.34;
  float cl = smoothstep(0.43, 0.70, c);
  float lit = smoothstep(0.36, 0.84, c + 0.35*(c2 - 0.5));
  vec3 cloudCol = mix(vec3(0.008, 0.015, 0.040), vec3(0.070, 0.115, 0.235), lit);
  cloudCol += uSkyFlash * vec3(0.55, 0.72, 1.25) * (0.22 + c*1.5);
  col = mix(col, cloudCol, cl * smoothstep(0.0, 0.16, h) * 0.90);
  // distant lightning bolt inside the storm when the flash fires
  float elv = d.y;
  float bx = -0.24 + 0.045*sin(elv*38.0 + uTime*2.5) + 0.03*sin(elv*97.0) + 0.035*sin(elv*17.0 + 1.0) + elv*0.10;
  float bolt = smoothstep(0.016, 0.0, abs(az - bx)) * smoothstep(0.02, 0.09, elv) * smoothstep(0.46, 0.26, elv);
  float br = smoothstep(0.012, 0.0, abs(az - bx - 0.11 - (elv - 0.24)*0.42)) * smoothstep(0.10, 0.18, elv) * smoothstep(0.34, 0.24, elv);
  col += uSkyFlash * vec3(0.95, 1.10, 1.55) * (bolt + 0.45*br) * 2.4;
  // cold moon behind the storm
  float md = dot(d, normalize(vec3(-0.52, 0.46, -0.42)));
  float moon = smoothstep(0.99955, 0.99985, md);
  float halo = pow(max(md, 0.0), 140.0);
  col += vec3(0.75, 0.9, 1.35) * moon * 0.45;
  col += vec3(0.28, 0.46, 0.95) * halo * 0.28;
  // stars
  vec2 sp = d.xz / (d.y + 0.35) * 38.0;
  vec2 si = floor(sp); vec2 sf = fract(sp) - 0.5;
  float star = step(0.992, h21(si)) * smoothstep(0.11, 0.0, length(sf));
  col += vec3(0.65, 0.8, 1.0) * star * (0.6 + 0.4*sin(uTime*2.0 + si.x)) * smoothstep(0.2, 0.55, h) * (1.0 - cl*0.85);
  // lightning sheet
  col += uSkyFlash * vec3(0.36, 0.50, 0.95) * (0.35 + cl*1.4) * smoothstep(-0.05, 0.2, h);
  // awakening tint
  col = mix(col, col*0.62 + uAwakenTint * (0.10 + 0.30*exp(-h*3.5)), uAwakenAmt);
  // distant city haze just above the skyline
  col += vec3(0.10, 0.15, 0.36) * exp(-h*5.5) * 0.14;
  // ---- daylight battleground sky: clear blue, sun glow, bright cumulus, faint cosmic aurora ----
  if(uDay > 0.001){
    vec3 dHor = vec3(0.50, 0.74, 1.0);
    vec3 dZen = vec3(0.11, 0.38, 0.88);
    vec3 dcol = mix(dHor, dZen, smoothstep(0.0, 0.62, h));
    vec3 sdir = normalize(vec3(-0.38, 0.50, -0.78));
    float sdot = max(dot(d, sdir), 0.0);
    dcol += vec3(1.0, 0.84, 0.58) * pow(sdot, 26.0) * 0.55;
    dcol += vec3(1.0, 0.95, 0.82) * smoothstep(0.9986, 0.9996, sdot) * 7.0;
    vec2 dp = d.xz / (d.y + 0.22) * 1.15 + vec2(uTime*0.01, 0.0);
    float dc1 = fbm(dp*0.85 + vec2(1.7, 4.2));
    float dc2 = fbm(dp*2.1 + vec2(8.0, 2.0) + vec2(uTime*0.008, 0.0));
    float dcl = smoothstep(0.49, 0.76, dc1*0.68 + dc2*0.32);
    vec3 dcCol = mix(vec3(0.66, 0.76, 0.90), vec3(1.0, 0.99, 0.97), smoothstep(0.42, 0.84, dc2 + 0.32*(dc1 - 0.5)));
    dcol = mix(dcol, dcCol, dcl * smoothstep(0.0, 0.20, h) * 0.90);
    // LEAK cosmic flavor: soft violet-cyan aurora veil high in the blue
    float aur = pow(max(dot(d, normalize(vec3(-0.30, 0.62, -0.72))), 0.0), 5.0);
    dcol += (vec3(0.46, 0.22, 0.82) + vec3(0.12, 0.30, 0.42)*sin(d.x*5.0 + uTime*0.25)) * aur * 0.20 * smoothstep(0.08, 0.45, h);
    dcol += uSkyFlash * vec3(0.8, 0.9, 1.1) * 0.35;
    col = mix(col, dcol, uDay);
  }
  o = vec4(col, 1.0);
}`;

const INST_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aM0;
layout(location=3) in vec4 aM1;
layout(location=4) in vec4 aM2;
layout(location=5) in vec4 aM3;
layout(location=6) in vec4 aColor;
layout(location=7) in vec4 aEmissive;
layout(location=8) in vec4 aExtras;
layout(location=9) in vec4 aExtra2;
uniform mat4 uViewProj;
out vec3 vWorld; out vec3 vNormal; out vec3 vLocal;
out vec4 vColor; out vec4 vEmissive; out vec4 vExtras; out vec4 vExtra2;
void main(){
  mat4 M = mat4(aM0, aM1, aM2, aM3);
  vec4 wp = M * vec4(aPos, 1.0);
  vWorld = wp.xyz; vLocal = aPos;
  vec3 s = vec3(length(M[0].xyz), length(M[1].xyz), length(M[2].xyz));
  vec3 nn = aNormal / max(s, vec3(1e-5));
  vNormal = normalize(mat3(M) * nn);
  vColor = aColor; vEmissive = aEmissive; vExtras = aExtras; vExtra2 = aExtra2;
  gl_Position = uViewProj * wp;
}`;

const MAT_CORE = `
uniform vec3 uCamPos, uSunDir, uSunColor, uFogColor, uAwakenTint, uSkyFlashCol;
uniform float uTime, uFogDensity, uSkyFlash, uAwakenAmt, uFlashAmt, uDay;
uniform vec4 uLightPos[${MAX_LIGHTS}];
uniform vec4 uLightCol[${MAX_LIGHTS}];
uniform int uLightCount;
float h31(vec3 p){ p = fract(p*vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec3 shadeLit(vec3 N, vec3 V, vec3 world, vec3 base, float gloss, float seed, float rimStrength, vec3 rimCol, float hero, vec3 emis, float emisI, float camDist){
  float rough = mix(0.90, 0.09, gloss);
  float grain = h31(floor(world * (hero > 0.5 ? 240.0 : 42.0)) + seed * 13.0);
  float brush = sin(world.y * 300.0 + world.x * 23.0 + seed * 7.0) * sin(world.y * 61.0 + world.z * 37.0);
  rough = clamp(rough + (grain - 0.5) * (gloss > 0.62 ? 0.10 : 0.16) + (gloss > 0.62 ? brush * 0.045 : 0.0), 0.05, 0.96);
  float nv = max(dot(N, V), 0.0);
  vec3 keyDir = normalize(vec3(0.26, 0.56, 0.80));
  vec3 keyCol = vec3(0.72, 0.84, 1.0);
  float kd = max(dot(N, keyDir), 0.0);
  float backd = max(dot(N, uSunDir), 0.0);
  // hemisphere ambient (cool sky above, warm street bounce below) + AO under faces
  vec3 skyAmb = mix(vec3(0.020, 0.030, 0.062), vec3(0.085, 0.110, 0.205), N.y * 0.5 + 0.5);
  vec3 bounce = vec3(0.075, 0.050, 0.045) * max(-N.y, 0.0);
  vec3 diff = skyAmb + bounce + uSunColor * backd * (hero > 0.5 ? 0.26 : 0.42);
  diff += keyCol * kd * (hero > 0.5 ? 0.64 : 0.22);
  // daylight fill: bright sky dome + warm directional sun so every surface reads in open shade
  if(uDay > 0.001){
    vec3 sdir = normalize(vec3(-0.38, 0.72, -0.58));
    float sd = max(dot(N, sdir), 0.0);
    vec3 fill = vec3(0.34, 0.40, 0.50) * (0.60 + 0.40*N.y) + vec3(1.05, 0.96, 0.82) * sd * 0.92;
    fill += vec3(0.42, 0.38, 0.32) * max(-N.y, 0.0) * 0.8;
    diff += uDay * fill;
  }
  for(int i=0;i<${MAX_LIGHTS};i++){
    if(i >= uLightCount) break;
    vec3 Lv = uLightPos[i].xyz - world;
    float d = length(Lv);
    float att = clamp(1.0 - d / uLightPos[i].w, 0.0, 1.0);
    att *= att;
    float nl = max(dot(N, Lv/max(d, 0.001)), 0.0);
    diff += uLightCol[i].rgb * (att * (0.20 + 0.80*nl));
  }
  vec3 col = base * diff;
  // warm orange kick from the street glow below
  if(hero > 0.5){
    float kick = dot(N, normalize(vec3(0.12, -0.64, 0.76)));
    float kc = smoothstep(0.0, 0.52, kick);
    col += base * vec3(1.0, 0.36, 0.11) * kc * 0.27;
  }
  // specular: microfacet-style highlight, roughness from material gloss
  float a = rough * rough; float a2 = a * a;
  vec3 H = normalize(V + keyDir);
  float ndh = max(dot(N, H), 0.0);
  float dn = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159 * dn * dn);
  float fres = pow(1.0 - nv, 5.0);
  float F = 0.04 + 0.96 * fres;
  col += keyCol * (D * kd * F * (0.02 + 0.07 * gloss));
  for(int i=0;i<${MAX_LIGHTS};i++){
    if(i >= uLightCount) break;
    vec3 Lv = uLightPos[i].xyz - world;
    float d = length(Lv);
    float att = clamp(1.0 - d / uLightPos[i].w, 0.0, 1.0); att *= att;
    float nl = max(dot(N, Lv/max(d, 0.001)), 0.0);
    vec3 H2 = normalize(V + Lv/max(d, 0.001));
    float ndh2 = max(dot(N, H2), 0.0);
    float dn2 = ndh2 * ndh2 * (a2 - 1.0) + 1.0;
    float D2 = a2 / (3.14159 * dn2 * dn2);
    col += uLightCol[i].rgb * D2 * nl * att * F * (0.02 + 0.06 * gloss);
  }
  // clear rim light for silhouette + wet fresnel sheen
  float rim = pow(1.0 - nv, 3.2) * (0.22 + 0.78 * clamp(backd * 0.8 + 0.45, 0.0, 1.0));
  col += rimCol * rim * rimStrength * (0.30 + 0.26 * gloss);
  col += rimCol * fres * (0.04 + 0.12 * gloss * gloss);
  col += emis * emisI;
  float fog = 1.0 - exp(-camDist * uFogDensity);
  col = mix(col, uFogColor, fog * 0.55);
  return col;
}`;

const INST_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec3 vLocal;
in vec4 vColor; in vec4 vEmissive; in vec4 vExtras; in vec4 vExtra2;
out vec4 o;
${MAT_CORE}
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 col;
  float matId = vExtras.z;
  float camDist = length(uCamPos - vWorld);
  if(matId > 2.5){
    // procedural building facade with lit windows
    vec3 base = vColor.rgb;
    col = base * (0.30 + 0.5*max(N.y, 0.0));
    col += uDay * base * (0.50 + 0.42*max(N.y, 0.0) + 0.30*max(dot(N, uSunDir), 0.0));
    if(abs(vLocal.y) < 0.495){
      float faceSel; vec2 face;
      if(abs(vNormal.x) > 0.5){ face = vec2(vLocal.z, vLocal.y) + 0.5; faceSel = 1.0 + step(0.0, vNormal.x); }
      else { face = vec2(vLocal.x, vLocal.y) + 0.5; faceSel = 4.0 + step(0.0, vNormal.z); }
      vec2 g = vExtra2.xy;
      vec2 cf = face * g;
      vec2 cell = floor(cf); vec2 f = fract(cf);
      float h = h31(vec3(cell, vExtras.w + faceSel*17.0));
      float m = step(0.22, f.x)*step(f.x, 0.78)*step(0.28, f.y)*step(f.y, 0.74);
      float lit = step(h, vExtra2.z);
      float h2 = fract(h*13.73 + 0.11);
      vec3 wc = h2 < 0.62 ? vec3(1.0, 0.70, 0.40) : (h2 < 0.9 ? vec3(0.50, 0.74, 1.0) : vec3(0.86, 0.42, 0.95));
      float flick = 0.86 + 0.14*sin(uTime*1.3 + h*70.0);
      col += vEmissive.rgb * wc * (m * lit * flick * vExtra2.w);
      // daylight glass panes read as cool blue-grey windows
      float shade = 0.75 + 0.25 * step(0.5, fract(f.y * 3.0 + h * 7.0));
      col = mix(col, (vec3(0.10, 0.16, 0.26) + base * 0.25) * shade, m * uDay * 0.62);
      // dark mullions and spill
      col += vEmissive.rgb * vec3(0.06, 0.14, 0.3) * (0.25 + 0.5*f.y) * 0.5 * (1.0 - uDay);
    }
    float fog = 1.0 - exp(-camDist * uFogDensity * 1.15);
    col = mix(col, uFogColor, fog*0.82);
    o = vec4(col, 1.0); return;
  }
  vec3 base = vColor.rgb * vColor.a;
  if(matId > 0.5 && matId < 1.5){
    col = base * max(vEmissive.w, 0.0001) + vEmissive.rgb * vEmissive.w;
  } else {
    float hero = vExtra2.w;
    vec3 rimCol = (hero > 0.5) ? vExtra2.rgb : vec3(0.34, 0.52, 1.0);
    col = shadeLit(N, V, vWorld, base, vExtras.x, vExtras.w, vExtras.y, rimCol, hero, vEmissive.rgb, vEmissive.w, camDist);
  }
  // awakening wash and lightning flash (kept subtle so blacks stay deep)
  col += uAwakenTint * uAwakenAmt * (0.03 + 0.09*max(dot(N, V), 0.0));
  col += uSkyFlashCol * uSkyFlash * (0.06 + 0.22*max(N.y, 0.0));
  o = vec4(col, 1.0);
}`;

// Skinned character mesh: 4 bone influences per vertex, linear blend skinning in the vertex shader.
const SKIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aJI;
layout(location=3) in vec4 aJW;
layout(location=4) in vec4 aColor;
layout(location=5) in vec4 aMat;
layout(location=6) in vec4 aEmis;
layout(location=7) in vec4 aRim;
uniform mat4 uViewProj;
uniform mat4 uBones[${MAX_SKIN_BONES}];
out vec3 vWorld; out vec3 vNormal; out vec3 vLocal;
out vec4 vColor; out vec4 vEmissive; out vec4 vExtras; out vec4 vExtra2;
void main(){
  vec4 sp = vec4(0.0); vec3 sn = vec3(0.0); float ws = 0.0;
  for(int k=0;k<4;k++){
    float w = aJW[k];
    if(w > 0.001){
      int bi = int(aJI[k] + 0.5);
      mat4 M = uBones[bi];
      sp += (M * vec4(aPos, 1.0)) * w;
      sn += (mat3(M) * aNormal) * w;
      ws += w;
    }
  }
  sp /= max(ws, 0.0001);
  vWorld = sp.xyz; vLocal = aPos; vNormal = normalize(sn);
  vColor = aColor; vEmissive = aEmis; vExtras = aMat; vExtra2 = aRim;
  gl_Position = uViewProj * sp;
}`;

const SKIN_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vNormal; in vec3 vLocal;
in vec4 vColor; in vec4 vEmissive; in vec4 vExtras; in vec4 vExtra2;
out vec4 o;
${MAT_CORE}
void main(){
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  vec3 base = vColor.rgb * vColor.a;
  vec3 col;
  float matId = vExtras.z;
  if(matId > 2.5){
    col = base;
  } else if(matId > 0.5 && matId < 1.5){
    col = base * max(vEmissive.w, 0.0001) + vEmissive.rgb * vEmissive.w;
  } else {
    float hero = vExtra2.w;
    vec3 rimCol = (hero > 0.5) ? vExtra2.rgb : vec3(0.34, 0.52, 1.0);
    col = shadeLit(N, V, vWorld, base, vExtras.x, vExtras.w, vExtras.y, rimCol, hero, vEmissive.rgb, vEmissive.w, length(uCamPos - vWorld));
  }
  col += uAwakenTint * uAwakenAmt * (0.03 + 0.09*max(dot(N, V), 0.0));
  col += uSkyFlashCol * uSkyFlash * (0.06 + 0.22*max(N.y, 0.0));
  o = vec4(col, 1.0);
}`;

const GROUND_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld; out vec4 vClip;
void main(){
  vWorld = aPos; vClip = uViewProj * vec4(aPos, 1.0);
  gl_Position = vClip;
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec4 vClip;
uniform sampler2D uRefl;
uniform vec2 uRes;
uniform vec3 uCamPos;
uniform float uTime, uAwakenAmt, uSkyFlash, uGroundGlow, uDay;
uniform vec3 uAwakenTint;
uniform vec4 uShadows; // x1, x2, y1, y2 (screen-ish lane z)
out vec4 o;
float h21(vec2 p){ p = fract(p*vec2(123.34, 345.45)); p += dot(p, p+34.345); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.07+vec2(5.2,1.3); a*=0.5; } return s; }
// floor grate panel: x = metal bars, y = inside panel
vec2 grate(vec2 p, vec2 c, vec2 hs, float pitch, float alongX){
  vec2 d = abs(p - c) - hs;
  float inside = step(max(d.x, d.y), 0.0);
  if(inside < 0.5) return vec2(0.0);
  float q = alongX > 0.5 ? p.x : p.y;
  float bar = smoothstep(0.24, 0.38, abs(fract(q / pitch) - 0.5) * 2.0);
  // stout end rails across the channel
  float endRail = 1.0 - smoothstep(0.0, 0.05, hs.y - abs(p.y - c.y) - (alongX > 0.5 ? 0.0 : 0.0));
  return vec2(max(bar, endRail * 0.0), inside);
}
// round floor drain: x = holes, y = metal cover
vec2 drain(vec2 p, vec2 c, float r){
  vec2 d = p - c; float l = length(d);
  float inside = 1.0 - smoothstep(r*0.90, r, l);
  if(inside < 0.01) return vec2(0.0);
  float ang = atan(d.y, d.x);
  float slot = smoothstep(0.42, 0.60, abs(sin(ang*5.0))) * (1.0 - smoothstep(r*0.56, r*0.66, l));
  return vec2(inside * slot, inside * (1.0 - slot));
}
void main(){
  vec2 p = vWorld.xz;
  float edge = smoothstep(13.2, 11.0, abs(p.x)) * smoothstep(6.6, 4.8, abs(p.y));
  // concrete slabs in a running-bond grid, each slab a slightly different tone
  vec2 tp = p / vec2(1.62, 1.30);
  float row = floor(tp.y);
  tp.x += 0.5 * mod(row, 2.0);
  vec2 cell = floor(tp);
  vec2 tf = fract(tp);
  float th = h21(cell + 17.0);
  float sdX = min(tf.x, 1.0 - tf.x) * 1.62;
  float sdY = min(tf.y, 1.0 - tf.y) * 1.30;
  float sdMin = min(sdX, sdY);
  float seamAA = max(0.010, fwidth(sdMin) * 1.1);
  float seam = 1.0 - smoothstep(0.010, 0.010 + seamAA * 2.2, sdMin);
  float grain = vnoise(p*19.0)*0.45 + vnoise(p*53.0)*0.25 + 0.30;
  float stain = fbm(p*0.85 + vec2(7.0, 2.0));
  vec3 concrete = vec3(0.016, 0.021, 0.040) * (0.60 + 0.52*grain + 0.36*th) * (0.76 + 0.48*stain) * (1.0 - seam*0.74);
  // hairline cracks running across the slabs, with a faint raised lit edge
  float cr = fbm(p*1.22 + vec2(4.7, 9.1));
  float crv = abs(cr - 0.487);
  float crackMask = smoothstep(0.42, 0.78, vnoise(p*0.52 + vec2(3.0, 8.0)));
  float crAA = max(0.0035, fwidth(cr) * 0.9);
  float crack = (1.0 - smoothstep(0.002, crAA * 2.4, crv)) * crackMask;
  float crackHi = smoothstep(crAA * 2.0, crAA * 4.0, crv) * (1.0 - smoothstep(crAA * 4.0, crAA * 8.0, crv)) * crackMask;
  concrete *= 1.0 - crack * 0.86;
  concrete += vec3(0.010, 0.015, 0.030) * crackHi * 0.5;
  // puddles: crisp standing water with a darker damp rim and a thin bright meniscus
  float nTop = fbm(p*0.52 + vec2(3.1, 1.7)) - 0.045*seam;
  float puddle = smoothstep(0.548, 0.578, nTop);
  float puddleRim = smoothstep(0.505, 0.548, nTop) * (1.0 - puddle);
  float puddleHi = smoothstep(0.578, 0.586, nTop) * (1.0 - smoothstep(0.586, 0.593, nTop));
  float wet = mix(0.14, 1.0, puddle);
  // projected mirror reflection, sharp in standing water
  vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
  vec2 rp = p*1.35;
  vec2 ripple = vec2(0.0);
  for(int i=0;i<3;i++){
    vec2 g = floor(rp + float(i)*7.31);
    float t = fract(uTime*(0.55 + 0.2*h21(g)) + h21(g+3.0));
    vec2 c = g + vec2(h21(g+1.7), h21(g+8.1));
    vec2 d = rp - c + 0.5;
    float dist = length(d);
    float ring = sin((dist - t*0.85)*34.0) * smoothstep(0.09, 0.0, abs(dist - t*0.85)) * (1.0 - t);
    ripple += normalize(d + 0.0001) * ring * 0.0032;
    rp += 0.41;
  }
  vec2 wob = vec2(vnoise(p*5.0), vnoise(p*5.0 + 9.0)) - 0.5;
  vec2 duv = uv + ripple * (0.10 + 0.62*puddle) + wob * 0.0050 * (1.0 - puddle);
  vec3 refl = texture(uRefl, clamp(duv, vec2(0.002), vec2(0.998))).rgb;
  vec3 reflSoft = (refl * 2.0
    + texture(uRefl, clamp(duv + vec2(0.006, 0.004), vec2(0.002), vec2(0.998))).rgb
    + texture(uRefl, clamp(duv - vec2(0.006, 0.004), vec2(0.002), vec2(0.998))).rgb
    + texture(uRefl, clamp(duv + vec2(0.002, -0.005), vec2(0.002), vec2(0.998))).rgb
    + texture(uRefl, clamp(duv - vec2(0.002, 0.005), vec2(0.002), vec2(0.998))).rgb) / 6.0;
  refl = mix(reflSoft, refl, 0.35 + 0.40 * puddle);
  refl *= 0.88 + 0.12 * (1.0 - smoothstep(2.2, 6.4, p.y));
  refl *= mix(1.0, 1.42, puddle);
  float viewFres = pow(1.0 - clamp(normalize(uCamPos - vWorld).y, 0.0, 1.0), 2.0);
  // fighters' contact shadows: tight dark core plus soft falloff
  float sh = 1.0;
  for(int i=0;i<2;i++){
    vec2 sp = vec2(i==0 ? uShadows.x : uShadows.y, i==0 ? uShadows.z : uShadows.w);
    vec2 q = (p - sp) / vec2(0.58, 0.30);
    vec2 q2 = (p - sp) / vec2(1.15, 0.60);
    sh *= 1.0 - clamp(0.86*exp(-dot(q,q)*1.7) + 0.32*exp(-dot(q2,q2)*1.2), 0.0, 0.94);
  }
  sh = clamp(sh, 0.04, 1.0);
  // puddle rain sparkle
  float spark = step(0.9965, h21(floor(p*30.0) + floor(uTime*22.0))) * puddle;
  vec3 base = concrete * mix(0.66, 0.34, puddle) * mix(1.0, 0.86, puddleRim);
  vec3 col = base * (0.42 + 0.58*sh);
  float reflectAmt = puddle * (0.80 + 0.45*viewFres) + (1.0 - puddle) * wet * (0.18 + 0.34*viewFres) * 0.40;
  col += refl * reflectAmt * mix(0.35 + 0.65*sh, 1.0, puddle);
  col += vec3(0.006, 0.011, 0.022) * puddle * (0.15 + 0.35*viewFres);
  col += vec3(0.028, 0.045, 0.085) * puddleHi * (0.35 + 0.65*viewFres);
  col += vec3(0.6, 0.8, 1.0) * spark * 0.85 * sh;
  // ---------- foreground hard-surface detail: grates, drains, debris ----------
  float det = smoothstep(-2.5, 1.5, p.y);
  float slot = 0.0, bars = 0.0;
  if(det > 0.01){
    vec2 g1 = grate(p, vec2(0.0, 2.52), vec2(5.6, 0.27), 0.12, 0.0);
    vec2 g2 = grate(p, vec2(6.9, 1.90), vec2(0.62, 0.46), 0.13, 1.0);
    vec2 g3 = grate(p, vec2(-7.1, 2.10), vec2(0.62, 0.46), 0.13, 1.0);
    vec2 dr1 = drain(p, vec2(-2.9, 1.55), 0.25);
    vec2 dr2 = drain(p, vec2(3.2, 1.35), 0.22);
    vec2 dr3 = drain(p, vec2(0.6, 3.7), 0.27);
    slot = clamp(g1.y*(1.0-g1.x) + g2.y*(1.0-g2.x) + g3.y*(1.0-g3.x) + dr1.x + dr2.x + dr3.x, 0.0, 1.0);
    bars = clamp(g1.y*g1.x + g2.y*g2.x + g3.y*g3.x + dr1.y + dr2.y + dr3.y, 0.0, 1.0);
    slot *= det; bars *= det;
    vec3 metalCol = vec3(0.060, 0.076, 0.112) + refl * 0.62 + vec3(0.07, 0.10, 0.17) * (0.25 + 0.55*viewFres);
    col = mix(col, vec3(0.003, 0.005, 0.011), slot * 0.94);
    col = mix(col, metalCol, bars * 0.92 * (1.0 - slot));
    // small debris: grit, paper scraps and pebbles
    vec2 dp = p * 15.0;
    vec2 dc = floor(dp);
    vec2 df = fract(dp) - 0.5;
    float dh = h21(dc + 41.0);
    float deb = step(0.945, dh) * (1.0 - smoothstep(0.09, 0.30, length(df * vec2(1.0, 2.1))));
    vec3 debCol = dh > 0.991 ? vec3(0.13, 0.15, 0.19) : (dh > 0.975 ? vec3(0.085, 0.072, 0.058) : vec3(0.022, 0.030, 0.048));
    col = mix(col, debCol * (0.55 + 0.45*sh), deb * det * (1.0 - puddle * 0.65) * 0.85 * (1.0 - bars));
    // chipped slab corners
    float chip = smoothstep(0.045, 0.0, sdMin) * step(0.80, h21(cell + 5.0)) * (1.0 - seam);
    col += vec3(0.03, 0.04, 0.06) * chip * 0.35 * det;
  }
  // orange street glow seeping up through grates near edges
  float grateGlow = smoothstep(0.035, 0.0, abs(abs(p.x) - 9.6)) * smoothstep(4.5, 0.5, abs(p.y));
  col += vec3(1.0, 0.42, 0.12) * grateGlow * 0.45 * uGroundGlow;
  // subtle painted arena ring / hazard mark
  vec2 q = abs(p) - vec2(6.2, 2.4);
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.04;
  float ring = smoothstep(0.035, 0.0, abs(sd));
  float hazard = step(0.5, fract((p.x + p.y)*1.6)) * smoothstep(0.10, 0.06, abs(sd));
  col += vec3(0.10, 0.75, 1.0) * ring * 0.14 + vec3(0.9, 0.55, 0.1) * hazard * 0.08;
  // darken outside arena footprint
  col = mix(vec3(0.006, 0.009, 0.02), col, edge);
  col += uAwakenTint * uAwakenAmt * (0.02 + 0.12*puddle) * sh;
  col += vec3(0.25, 0.4, 0.8) * uSkyFlash * puddle * 0.18;
  // ---------- bright daylight plaza: sunlit concrete, damp patches, painted arena marks ----------
  if(uDay > 0.001){
    vec3 dayC = vec3(0.36, 0.385, 0.43) * (0.62 + 0.50*grain + 0.36*th) * (0.84 + 0.32*stain) * (1.0 - seam*0.66);
    dayC *= 1.0 - crack*0.80;
    float damp = smoothstep(0.49, 0.60, nTop);
    dayC *= mix(1.0, 0.74, damp);
    dayC *= 0.55 + 0.45*sh;
    vec2 qd = abs(p) - vec2(6.2, 2.4);
    float sdd = length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0) - 0.05;
    float ringd = smoothstep(0.085, 0.0, abs(sdd));
    float hazardd = step(0.5, fract((p.x + p.y)*1.6)) * smoothstep(0.19, 0.09, abs(sdd));
    dayC = mix(dayC, vec3(0.08, 0.32, 0.55), ringd*0.92);
    dayC = mix(dayC, vec3(0.82, 0.58, 0.14), hazardd*0.85);
    dayC = mix(dayC, vec3(0.018, 0.021, 0.030), slot*0.88*det);
    dayC = mix(dayC, vec3(0.20, 0.22, 0.27), bars*0.85*det);
    dayC += refl * (0.10 + 0.22*viewFres) * (0.35 + 0.65*damp);
    dayC = mix(vec3(0.24, 0.27, 0.32), dayC, edge);
    dayC += uAwakenTint * uAwakenAmt * 0.07;
    col = mix(col, dayC, uDay);
  }
  o = vec4(col, 1.0);
}`;

const RIBBON_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main(){ vColor = aColor; gl_Position = uViewProj * vec4(aPos, 1.0); }`;

const RIBBON_FS = `#version 300 es
precision highp float;
in vec4 vColor; out vec4 o;
void main(){ o = vColor; }`;

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aPosSize;
layout(location=2) in vec4 aColor;
uniform mat4 uViewProj; uniform vec3 uCamR, uCamU;
out vec2 vUv; out vec4 vColor;
void main(){
  vUv = aCorner;
  vec3 wp = aPosSize.xyz + (uCamR*aCorner.x + uCamU*aCorner.y) * aPosSize.w;
  vColor = aColor;
  gl_Position = uViewProj * vec4(wp, 1.0);
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec4 vColor; out vec4 o;
void main(){
  float r = length(vUv);
  if(r > 1.0) discard;
  float soft = smoothstep(1.0, 0.15, r);
  float core = smoothstep(0.55, 0.0, r);
  o = vec4(vColor.rgb * (soft*0.6 + core*0.9), vColor.a * soft);
}`;

const RAIN_FS = `#version 300 es
precision highp float;
in float vA; uniform float uIntensity; uniform vec3 uTint; out vec4 o;
void main(){ o = vec4(uTint * vA * uIntensity, 0.0); }`;

const FS_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = p*0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;
// (rain_vs fix below: remove invalid chained assignment)

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform float uThreshold; out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb;
  float br = max(c.r, max(c.g, c.b));
  float knee = uThreshold*0.5;
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0*knee);
  soft = soft*soft/(4.0*knee + 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  o = vec4(c * contrib, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform sampler2D uTex; uniform vec2 uDir; out vec4 o;
void main(){
  vec3 c = texture(uTex, vUv).rgb * 0.227027;
  c += (texture(uTex, vUv + uDir*1.3846).rgb + texture(uTex, vUv - uDir*1.3846).rgb) * 0.316216;
  c += (texture(uTex, vUv + uDir*3.2307).rgb + texture(uTex, vUv - uDir*3.2307).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene, uBloom;
uniform vec2 uTexel;
uniform float uTime, uBloomAmt, uFlash, uExposure, uSaturation, uFinalBlow, uVignette, uSharpen, uDay;
uniform vec3 uFlashColor, uAwakenTint;
uniform float uAwakenAmt;
out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 fxaa(vec2 uv){
  vec3 rgbM = texture(uScene, uv).rgb;
  float lM = lum(rgbM);
  float lN = lum(texture(uScene, uv + vec2(0.0, uTexel.y)).rgb);
  float lS = lum(texture(uScene, uv - vec2(0.0, uTexel.y)).rgb);
  float lE = lum(texture(uScene, uv + vec2(uTexel.x, 0.0)).rgb);
  float lW = lum(texture(uScene, uv - vec2(uTexel.x, 0.0)).rgb);
  float lMin = min(lM, min(min(lN, lS), min(lE, lW)));
  float lMax = max(lM, max(max(lN, lS), max(lE, lW)));
  if(lMax - lMin < max(0.035, lMax * 0.125)) return rgbM;
  vec2 dir = vec2(-((lN - lS)), (lE - lW));
  float reduce = max((lN + lS) * 0.25, (lE + lW) * 0.25) * 0.125;
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max(reduce, 0.0078125));
  dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (texture(uScene, uv + dir * (1.0/3.0 - 0.5)).rgb + texture(uScene, uv + dir * (2.0/3.0 - 0.5)).rgb);
  vec3 rgbB = rgbA * 0.5 + 0.25 * (texture(uScene, uv + dir * -0.5).rgb + texture(uScene, uv + dir * 0.5).rgb);
  float lB = lum(rgbB);
  if(lB < lMin || lB > lMax) return rgbA;
  return mix(rgbA, rgbB, 0.5);
}
void main(){
  vec2 uv = vUv;
  vec2 cc = uv - 0.5;
  float r2 = dot(cc, cc);
  vec3 scene = fxaa(uv);
  // mild unsharp mask: keeps edges crisp when the render scale is below native
  vec3 n = texture(uScene, uv + vec2(0.0, uTexel.y)).rgb;
  vec3 s = texture(uScene, uv - vec2(0.0, uTexel.y)).rgb;
  vec3 e = texture(uScene, uv + vec2(uTexel.x, 0.0)).rgb;
  vec3 w = texture(uScene, uv - vec2(uTexel.x, 0.0)).rgb;
  scene = max(scene + (scene - 0.25*(n + s + e + w)) * uSharpen, 0.0);
  // very small chromatic punch
  float ab = 0.0004 + r2 * 0.0016 + uFinalBlow * 0.0012;
  scene.r = mix(scene.r, texture(uScene, uv + cc*ab).r, 0.7);
  scene.b = mix(scene.b, texture(uScene, uv - cc*ab).b, 0.7);
  vec3 bloom = texture(uBloom, uv).rgb;
  vec3 col = scene + bloom * uBloomAmt;
  col += uFlashColor * uFlash * (0.22 + 0.42*(1.0 - r2*1.4));
  col *= uExposure;
  col = aces(col);
  // filmic grade: cool shadows, deep navy blacks, crisp highlights
  float luma = lum(col);
  col = mix(vec3(luma), col, uSaturation);
  col = mix(col, col*vec3(0.88, 0.96, 1.12), (1.0 - luma) * 0.55 * (1.0 - 0.72*uDay));
  col = mix(col, col + uAwakenTint * 0.07 * (0.3 + luma), uAwakenAmt);
  col = mix(col, vec3(luma)*vec3(0.75, 0.82, 1.15), uFinalBlow * 0.22);
  // contrast crush: keeps blacks deep navy rather than grey
  col = pow(max(col, 0.0), vec3(1.10));
  col = max(col - 0.012, 0.0) / 0.988;
  float vig = smoothstep(0.88, 0.20, sqrt(r2) * (1.04 + uVignette * 0.3));
  col *= mix(1.0, vig, 0.55 * (1.0 - 0.55*uDay));
  float g = fract(sin(dot(gl_FragCoord.xy + uTime*13.0, vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - 0.5) * 0.010 * (1.0 - 0.5*uDay);
  col = pow(max(col, 0.0), vec3(1.0/2.2));
  o = vec4(col, 1.0);
}`;
// The rain vertex shader is defined cleanly here.
const RAIN_VERT = RAIN_VS_TEMPLATE();
function RAIN_VS_TEMPLATE(): string {
  return `#version 300 es
precision highp float;
layout(location=0) in vec4 aSeed;
uniform mat4 uViewProj; uniform float uTime, uIntensity; uniform vec3 uCamPos;
out float vA;
void main(){
  float sp = 26.0 + aSeed.z*16.0;
  float y = mod(aSeed.z*57.0 - uTime*sp, 26.0);
  float x = mod(aSeed.x*46.0 - uCamPos.x + 23.0, 46.0) - 23.0 + uCamPos.x;
  float z = mod(aSeed.y*26.0 - uCamPos.z + 6.0, 26.0) - 18.0 + uCamPos.z*0.3;
  float len = 0.55 + aSeed.w*0.9;
  vec3 p = vec3(x + y*0.085, y, z);
  if(aSeed.w > 0.5){ p += vec3(-0.035, 0.95, 0.0) * len; }
  vA = aSeed.w > 0.5 ? 0.012 : 0.30;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    throw new Error('Shader compile failed: ' + log + '\n' + src.split('\n').slice(0, 8).join('\n'));
  }
  return sh;
}
function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Program link failed: ' + gl.getProgramInfoLog(p));
  return p;
}
function U(gl: WebGL2RenderingContext, p: WebGLProgram) {
  const cache = new Map<string, WebGLUniformLocation | null>();
  return (name: string) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name)!;
  };
}

interface MeshData { pos: number[]; nrm: number[]; idx: number[]; }

function cubeMesh(): MeshData {
  const faces: { n: Vec3; v: Vec3[] }[] = [
    { n: [1, 0, 0], v: [[.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5], [.5, -.5, .5]] },
    { n: [-1, 0, 0], v: [[-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5], [-.5, -.5, -.5]] },
    { n: [0, 1, 0], v: [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5]] },
    { n: [0, -1, 0], v: [[-.5, -.5, .5], [-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5]] },
    { n: [0, 0, 1], v: [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]] },
    { n: [0, 0, -1], v: [[-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5], [.5, -.5, -.5]] },
  ];
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  faces.forEach((f, fi) => {
    f.v.forEach((v) => { pos.push(...v); nrm.push(...f.n); });
    const o = fi * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { pos, nrm, idx };
}

function sphereMesh(latSeg = 16, lonSeg = 22): MeshData {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  for (let i = 0; i <= latSeg; i++) {
    const theta = (i / latSeg) * Math.PI;
    for (let j = 0; j <= lonSeg; j++) {
      const phi = (j / lonSeg) * Math.PI * 2;
      const nx = Math.sin(theta) * Math.cos(phi), ny = Math.cos(theta), nz = Math.sin(theta) * Math.sin(phi);
      pos.push(nx * 0.5, ny * 0.5, nz * 0.5);
      nrm.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < latSeg; i++) {
    for (let j = 0; j < lonSeg; j++) {
      const a = i * (lonSeg + 1) + j, b = a + lonSeg + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos, nrm, idx };
}

// Capsule geometry: radius 1, endpoints at y=0 and y=1 with hemispherical caps.
function capsuleMesh(seg = 16): MeshData {
  const rings: { y: number; r: number; ny: number }[] = [];
  const hemi = 6;
  for (let i = 0; i <= hemi; i++) { const a = -Math.PI / 2 + (i / hemi) * (Math.PI / 2); rings.push({ y: Math.sin(a), r: Math.cos(a), ny: Math.sin(a) }); }
  for (let i = 0; i <= hemi; i++) { const a = (i / hemi) * (Math.PI / 2); rings.push({ y: 1 + Math.sin(a), r: Math.cos(a), ny: Math.sin(a) }); }
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  rings.forEach((rg) => {
    for (let j = 0; j <= seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      const cx = Math.cos(ph), cz = Math.sin(ph);
      pos.push(cx * rg.r, rg.y, cz * rg.r);
      nrm.push(cx * Math.sqrt(Math.max(0, 1 - rg.ny * rg.ny)), rg.ny, cz * Math.sqrt(Math.max(0, 1 - rg.ny * rg.ny)));
    }
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { pos, nrm, idx };
}

function coneMesh(seg = 24): MeshData {
  const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
  // side
  for (let j = 0; j <= seg; j++) {
    const ph = (j / seg) * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
    pos.push(c, 0, s); nrm.push(c * 0.9, 0.45, s * 0.9);
    pos.push(0, 1, 0); nrm.push(c * 0.9, 0.45, s * 0.9);
  }
  for (let j = 0; j < seg; j++) {
    const a = j * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  // base
  const baseStart = pos.length / 3;
  pos.push(0, 0, 0); nrm.push(0, -1, 0);
  for (let j = 0; j <= seg; j++) {
    const ph = (j / seg) * Math.PI * 2;
    pos.push(Math.cos(ph), 0, Math.sin(ph)); nrm.push(0, -1, 0);
  }
  for (let j = 0; j < seg; j++) idx.push(baseStart, baseStart + 2 + j, baseStart + 1 + j);
  return { pos, nrm, idx };
}

export interface SkinData {
  pos: Float32Array; nrm: Float32Array; ji: Float32Array; jw: Float32Array;
  color: Float32Array; mat: Float32Array; emis: Float32Array; rim: Float32Array; idx: Uint32Array;
}

// One merged, skinned character mesh. Attached to a VAO once; vertices follow the bone matrices.
class SkinBatch {
  gl: WebGL2RenderingContext;
  vao: WebGLVertexArrayObject;
  count: number;
  constructor(gl: WebGL2RenderingContext, data: SkinData) {
    this.gl = gl; this.count = data.idx.length;
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const attr = (loc: number, size: number, arr: Float32Array, divisor: number) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      if (divisor) gl.vertexAttribDivisor(loc, divisor);
    };
    attr(0, 3, data.pos, 0); attr(1, 3, data.nrm, 0); attr(2, 4, data.ji, 0); attr(3, 4, data.jw, 0);
    attr(4, 4, data.color, 0); attr(5, 4, data.mat, 0); attr(6, 4, data.emis, 0); attr(7, 4, data.rim, 0);
    const eb = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }
  draw() {
    if (this.count === 0) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawElements(this.gl.TRIANGLES, this.count, this.gl.UNSIGNED_INT, 0);
  }
}

class Batch {
  gl: WebGL2RenderingContext;
  vao: WebGLVertexArrayObject;
  inst: WebGLBuffer;
  count = 0;
  max: number;
  buf: Float32Array;
  constructor(gl: WebGL2RenderingContext, prog: WebGLProgram, mesh: MeshData, max: number) {
    this.gl = gl; this.max = max;
    this.buf = new Float32Array(max * STRIDE);
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.pos), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const nb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.nrm), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const eb = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.idx), gl.STATIC_DRAW);
    this.inst = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferData(gl.ARRAY_BUFFER, max * STRIDE * 4, gl.DYNAMIC_DRAW);
    const stride = STRIDE * 4;
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 4, gl.FLOAT, false, stride, i * 16);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(6 + i);
      gl.vertexAttribPointer(6 + i, 4, gl.FLOAT, false, stride, 64 + i * 16);
      gl.vertexAttribDivisor(6 + i, 1);
    }
    gl.bindVertexArray(null);
  }
  push(m: Mat4, o: InstOpts) {
    if (this.count >= this.max) return;
    const b = this.buf, f = this.count * STRIDE;
    for (let i = 0; i < 16; i++) b[f + i] = m[i];
    b[f + 16] = o.color[0]; b[f + 17] = o.color[1]; b[f + 18] = o.color[2]; b[f + 19] = o.ao ?? 1;
    const ev = o.emissive ?? [0, 0, 0];
    const inten = o.intensity ?? (o.emissive ? 1 : o.matId === 1 ? 1 : 0);
    b[f + 20] = ev[0]; b[f + 21] = ev[1]; b[f + 22] = ev[2]; b[f + 23] = inten;
    b[f + 24] = o.gloss ?? 0.35; b[f + 25] = o.rim ?? 1; b[f + 26] = o.matId ?? 0; b[f + 27] = o.seed ?? 0;
    // aExtra2: building windows (grid xyz + lit) OR hero rim tint (rgb) + hero flag (a)
    const g = o.grid ?? [o.rimColor?.[0] ?? 0, o.rimColor?.[1] ?? 0, o.rimColor?.[2] ?? 0, o.rimColor ? 1 : 0];
    b[f + 28] = g[0]; b[f + 29] = g[1]; b[f + 30] = g[2]; b[f + 31] = g[3];
    this.count++;
  }
  upload() {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.inst);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.buf.subarray(0, this.count * STRIDE));
  }
  draw() {
    if (this.count === 0) return;
    this.gl.bindVertexArray(this.vao);
    this.gl.drawElementsInstanced(this.gl.TRIANGLES, this.indices, this.gl.UNSIGNED_SHORT, 0, this.count);
  }
  indices = 0;
}

function makeTarget(gl: WebGL2RenderingContext, w: number, h: number, hdr: boolean, withDepth: boolean) {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, hdr ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let depth: WebGLRenderbuffer | null = null;
  if (withDepth) {
    depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, depth, w, h };
}
type Target = ReturnType<typeof makeTarget>;

export class Renderer {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  width = 1; height = 1; dpr = 1;
  private progInst: WebGLProgram; private progSky: WebGLProgram; private progGround: WebGLProgram;
  private progSkin: WebGLProgram;
  private progRibbon: WebGLProgram; private progParticle: WebGLProgram; private progRain: WebGLProgram;
  private progBright: WebGLProgram; private progBlur: WebGLProgram; private progComp: WebGLProgram;
  private uInst: (n: string) => WebGLUniformLocation | null;
  private uSkin: (n: string) => WebGLUniformLocation | null;
  private uSky: (n: string) => WebGLUniformLocation | null;
  private uGround: (n: string) => WebGLUniformLocation | null;
  private uRibbon: (n: string) => WebGLUniformLocation | null;
  private uParticle: (n: string) => WebGLUniformLocation | null;
  private uRain: (n: string) => WebGLUniformLocation | null;
  private uBright: (n: string) => WebGLUniformLocation | null;
  private uBlur: (n: string) => WebGLUniformLocation | null;
  private uComp: (n: string) => WebGLUniformLocation | null;
  private batches: Record<'cube' | 'sphere' | 'capsule' | 'cone', Batch>;
  private skinBatches = new Map<string, SkinBatch>();
  private skinQueue: { batch: SkinBatch; bones: Float32Array }[] = [];
  private dummyVao: WebGLVertexArrayObject;
  private groundVao: WebGLVertexArrayObject;
  private ribbonVao: WebGLVertexArrayObject; private ribbonVbo: WebGLBuffer; private ribbonCap = 0;
  private particleVao: WebGLVertexArrayObject; private particleVbo: WebGLBuffer;
  private rainVao: WebGLVertexArrayObject;
  private hdr = true;
  private sceneT!: Target; private reflT!: Target; private bloomA!: Target; private bloomB!: Target;
  private ribbons: RibbonSpec[] = [];
  private hdrSupported: boolean;
  stage = '';
  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    this.hdrSupported = !!gl.getExtension('EXT_color_buffer_float');
    this.hdr = this.hdrSupported;
    gl.getExtension('OES_texture_float_linear');
    this.progInst = program(gl, INST_VS, INST_FS);
    this.progSkin = program(gl, SKIN_VS, SKIN_FS);
    this.progSky = program(gl, SKY_VS, SKY_FS);
    this.progGround = program(gl, GROUND_VS, GROUND_FS);
    this.progRibbon = program(gl, RIBBON_VS, RIBBON_FS);
    this.progParticle = program(gl, PARTICLE_VS, PARTICLE_FS);
    this.progRain = program(gl, RAIN_VERT, RAIN_FS);
    this.progBright = program(gl, FS_VS, BRIGHT_FS);
    this.progBlur = program(gl, FS_VS, BLUR_FS);
    this.progComp = program(gl, FS_VS, COMPOSITE_FS);
    this.uInst = U(gl, this.progInst); this.uSkin = U(gl, this.progSkin); this.uSky = U(gl, this.progSky);
    this.uGround = U(gl, this.progGround); this.uRibbon = U(gl, this.progRibbon);
    this.uParticle = U(gl, this.progParticle); this.uRain = U(gl, this.progRain);
    this.uBright = U(gl, this.progBright); this.uBlur = U(gl, this.progBlur); this.uComp = U(gl, this.progComp);
    // batches
    const cube = new Batch(gl, this.progInst, cubeMesh(), MAX_INSTANCES);
    cube.indices = 36;
    const sphere = new Batch(gl, this.progInst, sphereMesh(), 3200); sphere.indices = 16 * 22 * 6;
    const capsule = new Batch(gl, this.progInst, capsuleMesh(), 2600); capsule.indices = 16 * 13 * 6;
    const cone = new Batch(gl, this.progInst, coneMesh(), 500); cone.indices = 24 * 6;
    this.batches = { cube, sphere, capsule, cone };
    this.dummyVao = gl.createVertexArray()!;
    // ground quad
    this.groundVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.groundVao);
    const gb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, gb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-16, 0, 9, 16, 0, 9, 16, 0, -10, -16, 0, 9, 16, 0, -10, -16, 0, -10]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    // ribbons
    this.ribbonVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.ribbonVao);
    this.ribbonVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonVbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 7 * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 7 * 4, 12);
    // particles
    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);
    const qb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.particleVbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
    gl.bufferData(gl.ARRAY_BUFFER, PARTICLE_MAX * 8 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(2, 1);
    // rain
    this.rainVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.rainVao);
    const rb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, rb);
    const rd = new Float32Array(RAIN_COUNT * 2 * 4);
    let s = 1337;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = rnd(), z = rnd(), seed = rnd(), len = rnd();
      rd.set([x, z, seed, len], i * 8);
      rd.set([x, z, seed, 1], i * 8 + 4);
    }
    gl.bufferData(gl.ARRAY_BUFFER, rd, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const gl = this.gl;
    this.width = Math.max(1, Math.floor(cssW * dpr));
    this.height = Math.max(1, Math.floor(cssH * dpr));
    this.dpr = dpr;
    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      this.canvas.width = this.width; this.canvas.height = this.height;
    }
    const w = this.width, h = this.height;
    const hw = Math.max(64, Math.floor(w / 2)), hh = Math.max(64, Math.floor(h / 2));
    const qw = Math.max(32, Math.floor(w / 4)), qh = Math.max(32, Math.floor(h / 4));
    const dispose = (t: Target | undefined) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); if (t.depth) gl.deleteRenderbuffer(t.depth); } };
    dispose(this.sceneT); dispose(this.reflT); dispose(this.bloomA); dispose(this.bloomB);
    this.sceneT = makeTarget(gl, w, h, this.hdr, true);
    this.reflT = makeTarget(gl, hw, hh, this.hdr, true);
    this.bloomA = makeTarget(gl, qw, qh, this.hdr, false);
    this.bloomB = makeTarget(gl, qw, qh, this.hdr, false);
  }

  begin() {
    for (const k of ['cube', 'sphere', 'capsule', 'cone'] as const) this.batches[k].count = 0;
    this.ribbons.length = 0;
    this.skinQueue.length = 0;
  }
  // Upload (or replace) a named skinned mesh. Call once per mesh; geometry is static.
  setSkin(key: string, data: SkinData) {
    this.skinBatches.set(key, new SkinBatch(this.gl, data));
  }
  // Queue a skinned mesh for this frame with world-space bone matrices (MAX_SKIN_BONES * 16 floats).
  drawSkin(key: string, bones: Float32Array) {
    const b = this.skinBatches.get(key);
    if (b) this.skinQueue.push({ batch: b, bones });
  }
  private push(key: 'cube' | 'sphere' | 'capsule' | 'cone', m: Mat4, o: InstOpts) { this.batches[key].push(m, o); }
  cube(pos: Vec3, scale: Vec3, o: InstOpts) { this.push('cube', composeWrap(pos, scale, o.rot), o); }
  sphere(pos: Vec3, diam: number | Vec3, o: InstOpts) {
    const d = typeof diam === 'number' ? [diam, diam, diam] as Vec3 : diam;
    this.push('sphere', composeWrap(pos, d, o.rot), o);
  }
  capsule(a: Vec3, b: Vec3, r: number, o: InstOpts, r2?: number) {
    const len = Math.max(1e-4, v3.dist(a, b));
    const { m } = orientY(a, b);
    const rx = r, rz = r2 ?? r;
    m[0] *= rx; m[1] *= rx; m[2] *= rx;
    m[4] *= len; m[5] *= len; m[6] *= len;
    m[8] *= rz; m[9] *= rz; m[10] *= rz;
    this.push('capsule', m, o);
  }
  cone(base: Vec3, tip: Vec3, r: number, o: InstOpts) {
    const len = Math.max(1e-4, v3.dist(base, tip));
    const { m } = orientY(base, tip);
    m[0] *= r; m[1] *= r; m[2] *= r; m[4] *= len; m[5] *= len; m[6] *= len; m[8] *= r; m[9] *= r; m[10] *= r;
    this.push('cone', m, o);
  }
  ribbon(spec: RibbonSpec) { if (spec.pts.length >= 2) this.ribbons.push(spec); }

  private bindInstUniforms(prog: WebGLProgram, u: (n: string) => WebGLUniformLocation | null, vp: Mat4, camPos: Vec3, env: FrameEnv, reflect: boolean) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u('uViewProj'), false, vp);
    gl.uniform3fv(u('uCamPos'), camPos);
    gl.uniform3fv(u('uSunDir'), env.sunDir);
    gl.uniform3fv(u('uSunColor'), env.sunColor);
    gl.uniform1f(u('uDay'), env.day);
    const dayF = env.day > 0.5;
    gl.uniform3fv(u('uFogColor'), dayF ? [0.48, 0.64, 0.86] : [0.020, 0.044, 0.10]);
    gl.uniform1f(u('uFogDensity'), dayF ? 0.0075 : 0.013);
    gl.uniform1f(u('uTime'), env.time);
    gl.uniform3fv(u('uAwakenTint'), env.awakenTint);
    gl.uniform1f(u('uAwakenAmt'), env.awakenAmt);
    gl.uniform1f(u('uSkyFlash'), env.skyFlash);
    gl.uniform3fv(u('uSkyFlashCol'), [0.55, 0.72, 1.25]);
    const n = Math.min(MAX_LIGHTS, env.lights.length);
    const lp = new Float32Array(MAX_LIGHTS * 4), lc = new Float32Array(MAX_LIGHTS * 4);
    for (let i = 0; i < n; i++) {
      const l = env.lights[i];
      lp.set([l.pos[0], l.pos[1], l.pos[2], l.radius], i * 4);
      lc.set([l.color[0], l.color[1], l.color[2], 1], i * 4);
    }
    gl.uniform4fv(u('uLightPos'), lp);
    gl.uniform4fv(u('uLightCol'), lc);
    gl.uniform1i(u('uLightCount'), n);
  }

  private drawSky(vp: Mat4, camPos: Vec3, target: Vec3, env: FrameEnv, fov: number, aspect: number, roll = 0, mirror = false) {
    const gl = this.gl;
    gl.useProgram(this.progSky);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // camera basis matching lookAt view matrix rows
    const view = mat4LookAt(camPos, target, [0, 1, 0], roll);
    const r: Vec3 = [view[0], view[4], view[8]];
    const u: Vec3 = [view[1], view[5], view[9]];
    const f: Vec3 = [-view[2], -view[6], -view[10]];
    gl.uniform3fv(this.uSky('uCamF'), f); gl.uniform3fv(this.uSky('uCamR'), r); gl.uniform3fv(this.uSky('uCamU'), u);
    gl.uniform1f(this.uSky('uAspect'), aspect);
    gl.uniform1f(this.uSky('uTan'), Math.tan(fov / 2));
    gl.uniform1f(this.uSky('uTime'), env.time);
    gl.uniform1f(this.uSky('uSkyFlash'), env.skyFlash);
    gl.uniform1f(this.uSky('uAwakenAmt'), env.awakenAmt);
    gl.uniform1f(this.uSky('uMirror'), mirror ? 1 : 0);
    gl.uniform1f(this.uSky('uDay'), env.day);
    gl.uniform3fv(this.uSky('uAwakenTint'), env.awakenTint);
    gl.bindVertexArray(this.dummyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  private drawInstances(vp: Mat4, camPos: Vec3, env: FrameEnv, reflect: boolean) {
    const gl = this.gl;
    this.bindInstUniforms(this.progInst, this.uInst, vp, camPos, env, reflect);
    for (const k of ['cube', 'sphere', 'capsule', 'cone'] as const) this.batches[k].draw();
  }

  private drawSkins(vp: Mat4, camPos: Vec3, env: FrameEnv) {
    if (!this.skinQueue.length) return;
    const gl = this.gl;
    this.bindInstUniforms(this.progSkin, this.uSkin, vp, camPos, env, false);
    for (const s of this.skinQueue) {
      gl.uniformMatrix4fv(this.uSkin('uBones'), false, s.bones);
      s.batch.draw();
    }
  }

  private buildRibbonVerts(camPos: Vec3): Float32Array {
    const out: number[] = [];
    for (const rb of this.ribbons) {
      const pts = rb.pts, n = pts.length;
      const sides: Vec3[] = [];
      for (let i = 0; i < n; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
        const tan = v3.sub(p1, p0);
        const viewDir = v3.sub(pts[i], camPos);
        let side = v3.cross(tan, viewDir);
        const sl = v3.len(side);
        side = sl > 1e-6 ? v3.scale(side, 1 / sl) : [0, 1, 0];
        sides.push(side);
      }
      const vert = (i: number, sign: number): number[] => {
        const w = (rb.widths[i] ?? 0.1) * 0.5;
        const p = pts[i], s = sides[i];
        const c = rb.colors[i] ?? [1, 1, 1, 1];
        const a = clamp(c[3], 0, 1);
        const mul = rb.additive ? a : a;
        return [p[0] + s[0] * w * sign, p[1] + s[1] * w * sign, p[2] + s[2] * w * sign, c[0] * mul, c[1] * mul, c[2] * mul, rb.additive ? 0 : a];
      };
      for (let i = 0; i < n - 1; i++) {
        const a = vert(i, -1), b = vert(i, 1), c = vert(i + 1, 1), d = vert(i + 1, -1);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    return new Float32Array(out);
  }

  private drawRibbons(vp: Mat4, camPos: Vec3) {
    if (!this.ribbons.length) return;
    const gl = this.gl;
    const data = this.buildRibbonVerts(camPos);
    gl.bindVertexArray(this.ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonVbo);
    if (data.length > this.ribbonCap) {
      this.ribbonCap = Math.max(data.length, 6000 * 7);
      gl.bufferData(gl.ARRAY_BUFFER, this.ribbonCap * 4, gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
    gl.useProgram(this.progRibbon);
    gl.uniformMatrix4fv(this.uRibbon('uViewProj'), false, vp);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 7);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  private drawParticles(vp: Mat4, camPos: Vec3, camR: Vec3, camU: Vec3, data: Float32Array, count: number) {
    if (count <= 0) return;
    const gl = this.gl;
    const n = Math.min(count, PARTICLE_MAX);
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * 8));
    gl.useProgram(this.progParticle);
    gl.uniformMatrix4fv(this.uParticle('uViewProj'), false, vp);
    gl.uniform3fv(this.uParticle('uCamR'), camR);
    gl.uniform3fv(this.uParticle('uCamU'), camU);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  private drawRain(vp: Mat4, camPos: Vec3, env: FrameEnv) {
    const gl = this.gl;
    gl.useProgram(this.progRain);
    gl.uniformMatrix4fv(this.uRain('uViewProj'), false, vp);
    gl.uniform1f(this.uRain('uTime'), env.time);
    gl.uniform1f(this.uRain('uIntensity'), env.rain);
    gl.uniform3fv(this.uRain('uCamPos'), camPos);
    gl.uniform3fv(this.uRain('uTint'), [0.45, 0.62, 0.95]);
    gl.bindVertexArray(this.rainVao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.drawArrays(gl.LINES, 0, RAIN_COUNT * 2);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private fullscreen(prog: WebGLProgram, target: Target | null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, target ? target.w : this.width, target ? target.h : this.height);
    gl.useProgram(prog);
    gl.bindVertexArray(this.dummyVao);
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  }

  render(env: FrameEnv, particles: Float32Array, particleCount: number) {
    const gl = this.gl;
    const cam = env.camera;
    const aspect = env.aspect;
    const view = mat4LookAt(cam.pos, cam.target, [0, 1, 0], cam.roll ?? 0);
    const proj = mat4Perspective(cam.fov, aspect, 0.1, 140);
    const vp = mat4Multiply(proj, view);
    // upload instances once
    for (const k of ['cube', 'sphere', 'capsule', 'cone'] as const) this.batches[k].upload();

    const stage = this.stage;
    // 1. reflection pass (mirrored camera, half resolution)
    if (stage !== 'sky' && stage !== 'ground') {
    const rEye: Vec3 = [cam.pos[0], -cam.pos[1], cam.pos[2]];
    const rTar: Vec3 = [cam.target[0], -cam.target[1], cam.target[2]];
    const rView = mat4LookAt(rEye, rTar, [0, 1, 0], -(cam.roll ?? 0));
    const rVp = mat4Multiply(proj, rView);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflT.fbo);
    gl.viewport(0, 0, this.reflT.w, this.reflT.h);
    if (env.day > 0.5) gl.clearColor(0.42, 0.58, 0.82, 1); else gl.clearColor(0.01, 0.02, 0.05, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(rVp, rEye, rTar, env, cam.fov, aspect, -(cam.roll ?? 0), true);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    this.drawInstances(rVp, rEye, env, true);
    this.drawSkins(rVp, rEye, env);
    this.drawRibbons(rVp, rEye);
    }

    // 2. main HDR pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneT.fbo);
    gl.viewport(0, 0, this.sceneT.w, this.sceneT.h);
    if (env.day > 0.5) gl.clearColor(0.40, 0.56, 0.80, 1); else gl.clearColor(0.008, 0.014, 0.03, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(vp, cam.pos, cam.target, env, cam.fov, aspect, cam.roll ?? 0);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    // ground
    if (stage !== 'sky') {
    gl.useProgram(this.progGround);
    gl.uniformMatrix4fv(this.uGround('uViewProj'), false, vp);
    gl.uniform3fv(this.uGround('uCamPos'), cam.pos);
    gl.uniform1i(this.uGround('uRefl'), 0);
    gl.uniform2f(this.uGround('uRes'), this.width, this.height);
    gl.uniform1f(this.uGround('uTime'), env.time);
    gl.uniform1f(this.uGround('uAwakenAmt'), env.awakenAmt);
    gl.uniform3fv(this.uGround('uAwakenTint'), env.awakenTint);
    gl.uniform1f(this.uGround('uSkyFlash'), env.skyFlash);
    gl.uniform1f(this.uGround('uGroundGlow'), env.groundGlow);
    gl.uniform1f(this.uGround('uDay'), env.day);
    gl.uniform4f(this.uGround('uShadows'), env.shadows[0], env.shadows[1], env.shadowY[0], env.shadowY[1]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.reflT.tex);
    gl.bindVertexArray(this.groundVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    // opaque world
    if (stage === '' || stage === 'inst' || stage === 'fx') this.drawInstances(vp, cam.pos, env, false);
    if (stage === '' || stage === 'inst' || stage === 'skin') this.drawSkins(vp, cam.pos, env);
    // particles + energy ribbons
    const camR: Vec3 = [view[0], view[4], view[8]];
    const camU: Vec3 = [view[1], view[5], view[9]];
    if (stage === '' || stage === 'fx') {
      this.drawParticles(vp, cam.pos, camR, camU, particles, particleCount);
      if (env.rain > 0.001) this.drawRain(vp, cam.pos, env);
    }
    if (stage === '' || stage === 'inst') this.drawRibbons(vp, cam.pos);

    // 3. bloom: bright + separable blur (two-pass at quarter res, then second blur)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomA.fbo);
    gl.viewport(0, 0, this.bloomA.w, this.bloomA.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(this.progBright);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneT.tex);
    gl.uniform1i(this.uBright('uTex'), 0);
    gl.uniform1f(this.uBright('uThreshold'), 0.90);
    gl.bindVertexArray(this.dummyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    const blurPass = (src: Target, dst: Target, dx: number, dy: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, dst.w, dst.h);
      gl.useProgram(this.progBlur);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.uBlur('uTex'), 0);
      gl.uniform2f(this.uBlur('uDir'), dx / dst.w, dy / dst.h);
      gl.bindVertexArray(this.dummyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    blurPass(this.bloomA, this.bloomB, 1.0, 0);
    blurPass(this.bloomB, this.bloomA, 0, 1.0);
    blurPass(this.bloomA, this.bloomB, 1.8, 0);
    blurPass(this.bloomB, this.bloomA, 0, 1.8);

    // 4. composite to canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.width, this.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(this.progComp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.sceneT.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.bloomA.tex);
    gl.uniform1i(this.uComp('uScene'), 0); gl.uniform1i(this.uComp('uBloom'), 1);
    gl.uniform1f(this.uComp('uTime'), env.time);
    gl.uniform1f(this.uComp('uBloomAmt'), env.bloom);
    gl.uniform2f(this.uComp('uTexel'), 1 / this.sceneT.w, 1 / this.sceneT.h);
    gl.uniform1f(this.uComp('uSharpen'), 0.24);
    gl.uniform1f(this.uComp('uFlash'), env.flash);
    gl.uniform3fv(this.uComp('uFlashColor'), env.flashColor);
    gl.uniform1f(this.uComp('uExposure'), env.exposure);
    gl.uniform1f(this.uComp('uSaturation'), env.saturation);
    gl.uniform1f(this.uComp('uFinalBlow'), env.finalBlow);
    gl.uniform1f(this.uComp('uVignette'), 0.4);
    gl.uniform3fv(this.uComp('uAwakenTint'), env.awakenTint);
    gl.uniform1f(this.uComp('uAwakenAmt'), env.awakenAmt);
    gl.uniform1f(this.uComp('uDay'), env.day);
    gl.bindVertexArray(this.dummyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  }
}

function composeWrap(pos: Vec3, scale: Vec3, rot?: Vec3): Mat4 {
  // local import avoided: replicate small compose via math module function
  return composeM(pos, scale, rot);
}
import { compose as composeM } from './math';
