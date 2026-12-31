// LEAK renderer: three.js scene with photographed stages (stage3d.ts), image-based light, one shadow-casting key
// and one rim light per stage, a small pool of impact lights, instanced FX geometry, ribbons, particles,
// bloom, FXAA and a restrained grade. Fighters are loaded and animated in game/characters.ts on this scene.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { Stage3D } from './stage3d';
import type { FrameEnv } from './renderApi';

export type { FrameEnv } from './renderApi';

const MAX_DYN_LIGHTS = 5;

function h2(x: number, y: number, s: number): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ post grade + FXAA
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.4 },
    uGrain: { value: 0.012 },
    uSat: { value: 1.02 },
    uContrast: { value: 1.05 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Vector3(1, 1, 1) },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uVignette, uGrain, uSat, uContrast, uFlash;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec3 col;
      // very light edge chromatic split (kept tiny so edges stay crisp)
      col.r = texture2D(tDiffuse, vUv + c * r2 * 0.003).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - c * r2 * 0.003).b;
      // filmic contrast + saturation
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.5) * uContrast + 0.5;
      // flash
      col += uFlashColor * uFlash * 0.06;
      // vignette
      float vig = smoothstep(1.02, 0.32, length(c * vec2(1.05, 1.15)) * 1.3);
      col *= mix(1.0, 0.4 + 0.6 * vig, uVignette);
      // film grain
      float g = hash(vUv * vec2(1280.0, 720.0) + fract(uTime) * 71.0) - 0.5;
      col += g * uGrain * (0.55 + 0.6 * (1.0 - l));
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

const FXAAShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, resolution: { value: new THREE.Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform vec2 resolution; varying vec2 vUv;
    void main() {
      vec2 inv = 1.0 / resolution;
      vec3 rgbNW = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * inv).rgb;
      vec3 rgbNE = texture2D(tDiffuse, vUv + vec2(1.0, -1.0) * inv).rgb;
      vec3 rgbSW = texture2D(tDiffuse, vUv + vec2(-1.0, 1.0) * inv).rgb;
      vec3 rgbSE = texture2D(tDiffuse, vUv + vec2(1.0, 1.0) * inv).rgb;
      vec3 rgbM = texture2D(tDiffuse, vUv).rgb;
      vec3 luma = vec3(0.299, 0.587, 0.114);
      float lNW = dot(rgbNW, luma), lNE = dot(rgbNE, luma), lSW = dot(rgbSW, luma), lSE = dot(rgbSE, luma), lM = dot(rgbM, luma);
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
      float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
      float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
      dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * inv;
      vec3 rgbA = 0.5 * (texture2D(tDiffuse, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tDiffuse, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
      vec3 rgbB = rgbA * 0.5 + 0.25 * (texture2D(tDiffuse, vUv + dir * -0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);
      float lB = dot(rgbB, luma);
      vec3 res = (lB < lMin || lB > lMax) ? rgbA : rgbB;
      gl_FragColor = vec4(res, 1.0);
    }`,
};

const RAIN_VERT = /* glsl */`
  attribute float aSeed;
  attribute float aTip;
  uniform float uTime;
  varying float vA;
  void main() {
    float speed = 15.0 + aSeed * 9.0;
    float len = 0.35 + aSeed * 0.5;
    vec3 base = position;
    float yy = mod(base.y - uTime * speed, 16.0);
    float xx = mod(base.x - uTime * 1.3 - cameraPosition.x + 11.0, 22.0) - 11.0 + cameraPosition.x;
    float zz = mod(base.z - cameraPosition.z + 11.0, 22.0) - 11.0 + cameraPosition.z;
    vec3 p = vec3(xx, yy, zz);
    if (aTip > 0.5) p += vec3(-0.09, len, 0.0);
    vA = mix(0.3, 1.0, aSeed) * (aTip > 0.5 ? 0.35 : 1.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const RAIN_FRAG = /* glsl */`
  uniform float uOpacity; uniform vec3 uColor; varying float vA;
  void main() { gl_FragColor = vec4(uColor * uOpacity * vA, uOpacity * vA); }`;

export class ThreeRenderer {
  canvas: HTMLCanvasElement;
  width = 1; height = 1; dpr = 1;
  stage = '';
  scene = new THREE.Scene();
  arena!: Stage3D;
  camera = new THREE.PerspectiveCamera(44, 1, 0.08, 460);
  webgl: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private fxaa!: ShaderPass;
  private grade!: ShaderPass;
  private sun!: THREE.DirectionalLight;
  private rimA!: THREE.DirectionalLight;
  private dynLights: THREE.PointLight[] = [];
  private sunVec = new THREE.Vector3();
  private rain!: THREE.LineSegments;
  readonly lowPower: boolean;
  private rainDrops = 1600;
  /** Effect cost tier: 0 = full, 1 = light, 2 = lightest. Render resolution never changes. */
  private quality = -1;
  private baseQuality = 0;
  private lastT = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.lowPower = (navigator.maxTouchPoints ?? 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
    this.webgl = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.webgl.setPixelRatio(1);
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.02;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;

    this.arena = new Stage3D(this.webgl, this.lowPower);
    this.scene.add(this.arena.group);

    // ---- lights
    this.sun = new THREE.DirectionalLight(0xbfd4ff, 2.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -15; sc.right = 15; sc.top = 14; sc.bottom = -14; sc.near = 1; sc.far = 70;
    this.sun.shadow.bias = -0.00035; this.sun.shadow.normalBias = 0.03;
    this.sun.target.position.set(0, 0.8, 0.4);
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.rimA = new THREE.DirectionalLight(0xffffff, 2);
    this.scene.add(this.rimA, this.rimA.target);
    for (let i = 0; i < MAX_DYN_LIGHTS; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 20, 2);
      l.position.set(0, 2, 2);
      this.scene.add(l); this.dynLights.push(l);
    }

    // ---- rain streak lines (always around the camera)
    const DROPS = this.lowPower ? 900 : 1600;
    this.rainDrops = DROPS;
    const rp = new Float32Array(DROPS * 2 * 3), rs = new Float32Array(DROPS * 2), rt = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = (h2(i, 1, 9) - 0.5) * 22, y = h2(i, 2, 9) * 16, z = (h2(i, 3, 9) - 0.5) * 22;
      for (let k = 0; k < 2; k++) { const o = i * 2 + k; rp[o * 3] = x; rp[o * 3 + 1] = y; rp[o * 3 + 2] = z; rs[o] = h2(i, 5, 9); rt[o] = k; }
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aSeed', new THREE.BufferAttribute(rs, 1));
    rg.setAttribute('aTip', new THREE.BufferAttribute(rt, 1));
    const rainMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.42 }, uColor: { value: new THREE.Color(0.62, 0.64, 0.68) } },
      vertexShader: RAIN_VERT, fragmentShader: RAIN_FRAG,
    });
    this.rain = new THREE.LineSegments(rg, rainMat);
    this.rain.frustumCulled = false; this.rain.renderOrder = 30;
    this.scene.add(this.rain);

    // ---- post chain: HDR render -> bloom -> ACES/sRGB -> FXAA -> film grade
    this.composer = new EffectComposer(this.webgl);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(960, 540), 0.42, 0.55, 0.98);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.fxaa = new ShaderPass(FXAAShader); this.composer.addPass(this.fxaa);
    this.grade = new ShaderPass(GradeShader); this.composer.addPass(this.grade);
    this.baseQuality = this.lowPower ? 1 : 0;
    this.setQuality(this.baseQuality);
  }

  get qualityTier(): number { return Math.max(0, this.quality); }
  get minQualityTier(): number { return this.baseQuality; }

  /** Switch effect-cost tier (0 full, 1 light, 2 lightest). Sharpness wins: DPR / render size are never reduced. */
  setQuality(q: number) {
    const nq = Math.max(this.baseQuality, Math.min(2, Math.round(q)));
    if (nq === this.quality) return;
    this.quality = nq;
    const sm = nq === 0 ? (this.lowPower ? 1024 : 2048) : nq === 1 ? 1024 : 512;
    if (this.sun.shadow.mapSize.x !== sm) {
      this.sun.shadow.mapSize.set(sm, sm);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    this.applyQualitySizes();
  }

  private applyQualitySizes() {
    const q = Math.max(0, this.quality);
    // fewer rain streaks on lighter tiers
    const dropK = q === 0 ? 1 : q === 1 ? 0.55 : 0.3;
    this.rain.geometry.setDrawRange(0, Math.max(120, Math.round(this.rainDrops * dropK)) * 2);
    // bloom glow is blurry by nature: blur it at half resolution on lighter tiers (same look, less fill cost)
    if (this.bloom) {
      const bk = q === 0 ? 1 : 0.5;
      this.bloom.setSize(Math.max(2, Math.floor(this.width * bk)), Math.max(2, Math.floor(this.height * bk)));
    }
    // wet-floor mirror stays small: ripples hide its resolution
    const rw = q === 0 ? 640 : q === 1 ? 384 : 256;
    this.arena?.mirrorRT.setSize(rw, Math.max(140, Math.round(rw * this.height / Math.max(1, this.width))));
    // FXAA only where pixels are sparse (1x screens); at 2x-3x native DPR it only softens edges
    if (this.fxaa) this.fxaa.enabled = this.dpr < 1.5;
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.width = Math.max(1, Math.floor(cssW * dpr));
    this.height = Math.max(1, Math.floor(cssH * dpr));
    this.dpr = dpr;
    this.webgl.setPixelRatio(dpr);
    this.webgl.setSize(cssW, cssH, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(cssW, cssH);
    this.camera.aspect = cssW / Math.max(1, cssH);
    this.camera.updateProjectionMatrix();
    (this.fxaa.material as THREE.ShaderMaterial).uniforms.resolution.value.set(this.width, this.height);
    this.applyQualitySizes();
  }

  render(env: FrameEnv) {
    const cam = env.camera;
    this.lastT = env.time;
    // camera
    this.camera.fov = (cam.fov * 180) / Math.PI;
    this.camera.aspect = env.aspect;
    this.camera.near = 0.08; this.camera.far = 460;
    this.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    if (cam.roll) this.camera.rotateZ(cam.roll);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // ---- stage light
    const def = this.arena.def, tgt = this.sun.target.position;
    if (this.scene.environment !== this.arena.envMap) this.scene.environment = this.arena.envMap;
    this.scene.environmentIntensity = def.env * env.dim;
    tgt.set(env.focus[0], 0.6, env.focus[1]); this.sun.target.updateMatrixWorld();
    this.sun.color.setHex(def.key.color); this.sun.intensity = def.key.power * env.dim;
    this.arena.dirFrom(def.key.yaw, def.key.elev, this.sunVec);
    this.sun.position.copy(this.sunVec).multiplyScalar(30).add(tgt);
    this.rimA.color.setHex(def.rim.color); this.rimA.intensity = def.rim.power * env.dim;
    this.arena.dirFrom(def.rim.yaw, def.rim.elev, this.sunVec);
    this.rimA.position.copy(this.sunVec).multiplyScalar(20).add(tgt);
    this.rimA.target.position.copy(tgt); this.rimA.target.updateMatrixWorld();
    this.webgl.toneMappingExposure = def.exposure * env.exposure;
    const allowEnv = this.stage === '' || this.stage === 'inst';
    this.arena.group.visible = allowEnv && this.arena.envMap !== null;
    this.arena.soft = env.soft;
    this.arena.update(env.time, env.dim, [env.shadows[0], env.shadowY[0], env.shadows[1], env.shadowY[1]]);

    // impact and power lights from the main loop
    const lights = env.lights;
    for (let i = 0; i < MAX_DYN_LIGHTS; i++) {
      const l = this.dynLights[i];
      const src = lights[i];
      if (!src) { l.intensity = 0; continue; }
      const c = src.color;
      const avg = (c[0] + c[1] + c[2]) / 3;
      l.color.setRGB(c[0] / Math.max(0.001, avg), c[1] / Math.max(0.001, avg), c[2] / Math.max(0.001, avg));
      l.intensity = avg * 15;
      l.distance = Math.max(6, src.radius * 1.7);
      l.decay = 2;
      l.position.set(src.pos[0], src.pos[1], src.pos[2]);
    }
    if (env.flash > 0) {
      // impact flash aims from the flash colour, overriding the first pool light when no closer one exists
      this.dynLights[MAX_DYN_LIGHTS - 1].color.setRGB(env.flashColor[0], env.flashColor[1], env.flashColor[2]);
      this.dynLights[MAX_DYN_LIGHTS - 1].intensity = Math.max(this.dynLights[MAX_DYN_LIGHTS - 1].intensity, env.flash * 10);
    }

    // ---- rain
    (this.rain.material as THREE.ShaderMaterial).uniforms.uTime.value = env.time;
    (this.rain.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 0.34 * def.rain * (this.lowPower ? 0.85 : 1);
    this.rain.visible = allowEnv && def.rain > 0.02 && this.stage !== 'fx';

    // ---- bloom + post uniforms
    this.bloom.strength = def.bloom + env.bloom;
    this.bloom.radius = 0.55; this.bloom.threshold = 1.0;
    const gr = this.grade.uniforms;
    gr.uTime.value = env.time;
    gr.uFlash.value = env.flash;
    gr.uFlashColor.value.set(env.flashColor[0], env.flashColor[1], env.flashColor[2]);
    gr.uSat.value = 1.04 - env.finalBlow * 0.35;
    gr.uContrast.value = 1.03 + env.finalBlow * 0.05;
    gr.uVignette.value = 0.42 + env.finalBlow * 0.2;

    if (allowEnv) this.arena.renderMirror(this.scene, this.camera, [this.rain, this.arena.group]);
    this.composer.render();
  }
}
