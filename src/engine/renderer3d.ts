// LEAK modern renderer: three.js scene with PBR materials, sun shadows, environment light, HDR bloom
// and ACES tone mapping. Same immediate-mode API as the old raw renderer, so the arena / FX builders
// keep working unchanged. Characters are loaded and animated in game/characters.ts on this scene.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { FrameEnv, InstOpts, RenderAPI, RibbonSpec, SkinData } from './renderApi';
import type { Vec3 } from './math';

export type { FrameEnv, InstOpts, RenderAPI, RibbonSpec, SkinData } from './renderApi';

type Kind = 'cube' | 'sphere' | 'capsule' | 'cone';
type MatKind = 'matte' | 'std' | 'gloss' | 'emissive' | 'facadeDay' | 'facadeNight';

const PARTICLE_MAX = 2600;

function makeGroundCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  g.fillStyle = '#b8b3a9'; g.fillRect(0, 0, 1024, 1024);
  let s = 1337;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const N = 8, T = 1024 / N;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = 0.88 + rnd() * 0.2;
    g.fillStyle = `rgb(${Math.round(178 * t)},${Math.round(172 * t)},${Math.round(160 * t)})`;
    g.fillRect(x * T + 2, y * T + 2, T - 4, T - 4);
    // subtle bevel highlight and shade
    g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x * T + 3, y * T + 3, T - 6, 3);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(x * T + 3, y * T + T - 6, T - 6, 3);
  }
  // grout lines
  g.strokeStyle = 'rgba(70,66,60,.55)'; g.lineWidth = 3;
  for (let i = 0; i <= N; i++) { g.beginPath(); g.moveTo(i * T, 0); g.lineTo(i * T, 1024); g.stroke(); g.beginPath(); g.moveTo(0, i * T); g.lineTo(1024, i * T); g.stroke(); }
  // speckle noise
  for (let i = 0; i < 26000; i++) {
    const x = rnd() * 1024, y = rnd() * 1024, a = rnd() * 0.10;
    g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(20,18,16,${a})`;
    g.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // soft stains and scuffs
  for (let i = 0; i < 26; i++) {
    const x = rnd() * 1024, y = rnd() * 1024, r = 40 + rnd() * 130;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(60,55,48,${0.05 + rnd() * 0.07})`); gr.addColorStop(1, 'rgba(60,55,48,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // hairline cracks
  g.strokeStyle = 'rgba(55,50,45,.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    let x = rnd() * 1024, y = rnd() * 1024; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 70; y += (rnd() - 0.3) * 55; g.lineTo(x, y); }
    g.stroke();
  }
  return c;
}

function makeFacadeCanvas(night: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = night ? '#cfd3dd' : '#e4e2de'; g.fillRect(0, 0, 512, 512);
  let s = 991; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  // concrete panel lines
  g.strokeStyle = night ? 'rgba(40,44,60,.25)' : 'rgba(90,88,84,.22)'; g.lineWidth = 2;
  for (let i = 0; i < 8; i++) { const y = i * 64; g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  for (let i = 0; i < 6; i++) { const x = i * 102.4; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke(); }
  // windows 5 columns x 7 rows
  for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++) {
    const x = col * 102.4 + 17, y = r * 73.1 + 14 + (r === 0 ? 6 : 0), w = 68, h = 48;
    // frame / sill
    g.fillStyle = night ? 'rgba(30,34,52,.9)' : 'rgba(245,244,240,.95)';
    g.fillRect(x - 4, y - 4, w + 8, h + 10);
    const lit = rnd() > (night ? 0.55 : 0.9);
    if (night && lit) {
      const warm = rnd();
      g.fillStyle = warm > 0.35 ? `rgba(255,${200 + Math.round(rnd() * 35)},${120 + Math.round(rnd() * 60)},1)` : `rgba(150,210,255,1)`;
    } else {
      const gr = g.createLinearGradient(x, y, x + w, y + h);
      gr.addColorStop(0, night ? '#22304a' : '#5f7da3'); gr.addColorStop(0.5, night ? '#16233a' : '#3f587a'); gr.addColorStop(1, night ? '#0e1728' : '#314662');
      g.fillStyle = gr;
    }
    g.fillRect(x, y, w, h);
    // mullions
    g.fillStyle = night ? 'rgba(25,30,44,.9)' : 'rgba(235,233,228,.95)';
    g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.42, w, 3);
    // reflection streak
    if (!night || !lit) { g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(x + 6, y + h); g.lineTo(x + 26, y); g.lineTo(x + 38, y); g.lineTo(x + 18, y + h); g.fill(); }
  }
  // faint weathering
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(${night ? '20,24,40' : '80,76,70'},${0.03 + rnd() * 0.05})`;
    g.fillRect(0, rnd() * 512, 512, 2 + rnd() * 10);
  }
  return c;
}

function makeAsphaltCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3a404c'; g.fillRect(0, 0, 512, 512);
  let s = 4242; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 15000; i++) {
    const v = Math.round(40 + rnd() * 70);
    g.fillStyle = `rgba(${v},${v + 4},${v + 12},${0.18 + rnd() * 0.25})`;
    g.fillRect(rnd() * 512, rnd() * 512, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  for (let i = 0; i < 12; i++) {
    const x = rnd() * 512, y = rnd() * 512, r = 30 + rnd() * 80;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(10,14,24,.28)'); gr.addColorStop(1, 'rgba(10,14,24,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return c;
}

function makeHazardCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e0a516'; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#1c1d22';
  for (let i = -2; i < 12; i++) { g.beginPath(); g.moveTo(i * 32, 32); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 32, 0); g.lineTo(i * 32 + 16, 32); g.fill(); }
  return c;
}

class Bucket {
  mesh: THREE.InstancedMesh | null = null;
  count = 0;
  cap = 0;
  constructor(private scene: THREE.Scene, private geo: THREE.BufferGeometry, private mat: THREE.Material, private casts: boolean) {}
  private make(cap: number) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry = this.geo; }
    this.cap = cap;
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.frustumCulled = false;
    m.castShadow = this.casts; m.receiveShadow = this.casts;
    m.matrixAutoUpdate = false;
    this.scene.add(m); this.mesh = m;
  }
  add(matrix: THREE.Matrix4, r: number, g: number, b: number) {
    if (!this.mesh) this.make(64);
    if (this.count >= this.cap) {
      const old = this.mesh!;
      const oldMat = new Float32Array(old.instanceMatrix.array as Float32Array);
      const oldCol = new Float32Array(old.instanceColor!.array as Float32Array);
      const oldCount = this.count, oldCap = this.cap;
      this.make(this.cap * 2);
      (this.mesh!.instanceMatrix.array as Float32Array).set(oldMat.subarray(0, oldCap * 16));
      (this.mesh!.instanceColor!.array as Float32Array).set(oldCol.subarray(0, oldCount * 3));
    }
    const m = this.mesh!;
    const arr = m.instanceMatrix.array as Float32Array;
    matrix.toArray(arr, this.count * 16);
    const col = m.instanceColor!.array as Float32Array;
    col[this.count * 3] = r; col[this.count * 3 + 1] = g; col[this.count * 3 + 2] = b;
    this.count++;
  }
  finalize() {
    const m = this.mesh;
    if (!m) return;
    m.count = this.count;
    m.visible = this.count > 0;
    if (this.count > 0) {
      m.instanceMatrix.needsUpdate = true;
      (m.instanceColor as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
  }
  begin() { this.count = 0; }
}

export class ThreeRenderer implements RenderAPI {
  canvas: HTMLCanvasElement;
  width = 1; height = 1; dpr = 1;
  stage = '';
  externalSkins = true;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(44, 1, 0.08, 420);
  webgl: THREE.WebGLRenderer;
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private flashLight!: THREE.PointLight;
  private roofWarm!: THREE.PointLight;
  private sky!: Sky;
  private nightDome!: THREE.Mesh;
  private envMap!: THREE.Texture;
  private dayFog = new THREE.Fog(0x9fc2e8, 40, 170);
  private nightFog = new THREE.Fog(0x0a1326, 22, 105);
  private ground!: THREE.Mesh;
  private groundDay!: THREE.MeshStandardMaterial;
  private groundNight!: THREE.MeshStandardMaterial;
  private arenaRing!: THREE.Mesh;
  private arenaHazard!: THREE.Mesh;
  private buckets = new Map<string, Bucket>();
  private geos: Record<Kind, THREE.BufferGeometry>;
  private mats: Record<MatKind, THREE.Material> = {} as Record<MatKind, THREE.Material>;
  private ribbons: RibbonSpec[] = [];
  private ribbonGeo!: THREE.BufferGeometry;
  private ribbonPos!: Float32Array;
  private ribbonCol!: Float32Array;
  private ribbonCap = 0;
  private particleGeo!: THREE.InstancedBufferGeometry;
  private particlePos!: THREE.InstancedBufferAttribute;
  private particleCol!: THREE.InstancedBufferAttribute;
  private tmpM = new THREE.Matrix4();
  private tmpP = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private tmpS = new THREE.Vector3();
  private tmpQ2 = new THREE.Quaternion();
  private tmpDir = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private sunVec = new THREE.Vector3();
  private ribbonMesh: THREE.Mesh | null = null;
  private particleMesh: THREE.Mesh | null = null;
  private texGround: THREE.CanvasTexture;
  private facadeDay: THREE.CanvasTexture;
  private facadeNight: THREE.CanvasTexture;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.webgl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false });
    this.webgl.setPixelRatio(1);
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    this.webgl.toneMapping = THREE.ACESFilmicToneMapping;
    this.webgl.toneMappingExposure = 1.0;
    this.webgl.shadowMap.enabled = true;
    this.webgl.shadowMap.type = THREE.PCFSoftShadowMap;

    // geometries
    this.geos = {
      cube: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(0.5, 18, 12),
      capsule: new THREE.CapsuleGeometry(0.25, 0.5, 4, 10),
      cone: new THREE.ConeGeometry(0.5, 1, 14),
    };
    // materials
    this.mats.matte = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.45 });
    this.mats.std = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68, metalness: 0.04, envMapIntensity: 0.6 });
    this.mats.gloss = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.26, metalness: 0.35, envMapIntensity: 0.9 });
    this.mats.emissive = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const fDay = new THREE.CanvasTexture(makeFacadeCanvas(false)); fDay.colorSpace = THREE.SRGBColorSpace;
    const fNight = new THREE.CanvasTexture(makeFacadeCanvas(true)); fNight.colorSpace = THREE.SRGBColorSpace;
    this.facadeDay = fDay; this.facadeNight = fNight;
    this.mats.facadeDay = new THREE.MeshStandardMaterial({ color: 0xffffff, map: fDay, roughness: 0.72, metalness: 0.04, envMapIntensity: 0.45 });
    this.mats.facadeNight = new THREE.MeshStandardMaterial({ color: 0x29334a, map: fNight, emissive: 0xffffff, emissiveMap: fNight, emissiveIntensity: 0.85, roughness: 0.62, metalness: 0.08, envMapIntensity: 0.6 });

    // sky + environment
    const pmrem = new THREE.PMREMGenerator(this.webgl);
    this.envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envMap;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    this.sky = new Sky(); this.sky.scale.setScalar(12000);
    const su = this.sky.material.uniforms;
    su.turbidity.value = 2.2; su.rayleigh.value = 1.15; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.82;
    this.scene.add(this.sky);
    this.nightDome = new THREE.Mesh(
      new THREE.SphereGeometry(300, 24, 14),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: { uFlash: { value: 0 }, uTop: { value: new THREE.Color(0x050b1c) }, uHor: { value: new THREE.Color(0x1a2b52) } },
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `varying vec3 vDir; uniform float uFlash; uniform vec3 uTop; uniform vec3 uHor;
          float h21(vec2 p){ p = fract(p*vec2(123.34,345.45)); p += dot(p,p+34.345); return fract(p.x*p.y); }
          void main(){ float h = clamp(vDir.y, 0.0, 1.0);
            vec3 col = mix(uHor, uTop, pow(h, 0.55));
            vec2 sp = vDir.xz / (vDir.y + 0.35) * 46.0; vec2 si = floor(sp); vec2 sf = fract(sp) - 0.5;
            float star = step(0.993, h21(si)) * smoothstep(0.10, 0.0, length(sf));
            col += vec3(0.7, 0.85, 1.0) * star * smoothstep(0.15, 0.45, h) * 0.6;
            col += vec3(0.35, 0.5, 0.95) * uFlash * (0.25 + 0.9 * h);
            gl_FragColor = vec4(col, 1.0); }`,
      }),
    );
    this.nightDome.visible = false; this.nightDome.frustumCulled = false;
    this.scene.add(this.nightDome);

    // lights
    this.sun = new THREE.DirectionalLight(0xfff1dd, 3.0);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -19; sc.right = 19; sc.top = 19; sc.bottom = -19; sc.near = 1; sc.far = 85;
    this.sun.shadow.bias = -0.00035; this.sun.shadow.normalBias = 0.035;
    this.sun.target.position.set(0, 0, 3);
    this.scene.add(this.sun); this.scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbdd7ff, 0x8a7a66, 1.0);
    this.scene.add(this.hemi);
    this.flashLight = new THREE.PointLight(0xffffff, 0, 18, 2); this.flashLight.position.set(0, 2.2, 2);
    this.scene.add(this.flashLight);
    this.roofWarm = new THREE.PointLight(0xff9a4a, 0, 26, 2); this.roofWarm.position.set(0, 3.5, 0.5);
    this.scene.add(this.roofWarm);

    // ground
    const gc = makeGroundCanvas();
    this.texGround = new THREE.CanvasTexture(gc); this.texGround.colorSpace = THREE.SRGBColorSpace;
    this.texGround.wrapS = this.texGround.wrapT = THREE.RepeatWrapping; this.texGround.repeat.set(10, 8.5);
    this.texGround.anisotropy = Math.min(8, this.webgl.capabilities.getMaxAnisotropy());
    this.groundDay = new THREE.MeshStandardMaterial({ map: this.texGround, bumpMap: this.texGround, bumpScale: 0.06, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.35 });
    const ac = makeAsphaltCanvas();
    const tAsph = new THREE.CanvasTexture(ac); tAsph.colorSpace = THREE.SRGBColorSpace; tAsph.wrapS = tAsph.wrapT = THREE.RepeatWrapping; tAsph.repeat.set(10, 8.5);
    this.groundNight = new THREE.MeshStandardMaterial({ map: tAsph, roughness: 0.34, metalness: 0.22, envMapIntensity: 0.8, color: 0x9aa6bd });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 94), this.groundDay);
    this.ground.rotation.x = -Math.PI / 2; this.ground.position.set(0, 0, 7);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    // painted arena rings on the plaza floor
    const ringMat = new THREE.MeshStandardMaterial({ color: 0x1f8fd0, roughness: 0.62, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.arenaRing = new THREE.Mesh(new THREE.RingGeometry(5.92, 6.08, 96), ringMat);
    this.arenaRing.rotation.x = -Math.PI / 2; this.arenaRing.position.set(0, 0.018, 0.9);
    const hz = new THREE.CanvasTexture(makeHazardCanvas()); hz.wrapS = hz.wrapT = THREE.RepeatWrapping; hz.repeat.set(44, 1); hz.colorSpace = THREE.SRGBColorSpace;
    this.arenaHazard = new THREE.Mesh(new THREE.RingGeometry(6.22, 6.42, 96), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.7, metalness: 0.06, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.arenaHazard.rotation.x = -Math.PI / 2; this.arenaHazard.position.set(0, 0.019, 0.9);
    this.scene.add(this.arenaRing); this.scene.add(this.arenaHazard);

    // camera-facing particle quads (dust, sparks, shock flashes) driven by audio FX buffer
    const pg = new THREE.InstancedBufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    pg.setIndex([0, 1, 2, 2, 1, 3]);
    this.particlePos = new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_MAX * 4), 4); this.particlePos.setUsage(THREE.DynamicDrawUsage);
    this.particleCol = new THREE.InstancedBufferAttribute(new Float32Array(PARTICLE_MAX * 4), 4); this.particleCol.setUsage(THREE.DynamicDrawUsage);
    pg.setAttribute('aPosSize', this.particlePos); pg.setAttribute('aColor', this.particleCol);
    pg.instanceCount = 0;
    this.particleGeo = pg;
    const particleMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      uniforms: { uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: `attribute vec4 aPosSize; attribute vec4 aColor; uniform vec3 uCamR, uCamU; varying vec2 vUv; varying vec4 vColor;
        void main(){ vUv = position.xy; vec3 wp = aPosSize.xyz + (uCamR * position.x + uCamU * position.y) * aPosSize.w; vColor = aColor; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vColor; void main(){ float r = length(vUv); if (r > 1.0) discard; float soft = smoothstep(1.0, 0.15, r); float core = smoothstep(0.55, 0.0, r); gl_FragColor = vec4(vColor.rgb * (soft * 0.6 + core * 0.9), vColor.a * soft); }`,
    });
    this.particleMesh = new THREE.Mesh(pg, particleMat);
    this.particleMesh.frustumCulled = false; this.particleMesh.renderOrder = 20;
    this.scene.add(this.particleMesh);

    // ribbons (shadow tendrils, lightning bolts, beams, rings)
    this.ribbonGeo = new THREE.BufferGeometry();
    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation,
      vertexShader: `attribute vec4 aColor; varying vec4 vColor; void main(){ vColor = aColor; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec4 vColor; void main(){ gl_FragColor = vColor; }`,
    }));
    this.ribbonMesh.frustumCulled = false; this.ribbonMesh.renderOrder = 21;
    this.ribbonMesh.visible = false;
    this.scene.add(this.ribbonMesh);

    // post-processing
    this.composer = new EffectComposer(this.webgl);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.25, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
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
  }

  private bucket(kind: Kind, matKind: MatKind): Bucket {
    const key = kind + ':' + matKind;
    let b = this.buckets.get(key);
    if (!b) {
      const casts = matKind !== 'emissive';
      b = new Bucket(this.scene, this.geos[kind], this.mats[matKind], casts);
      this.buckets.set(key, b);
    }
    return b;
  }

  private addInst(kind: Kind, o: InstOpts, pos: THREE.Vector3, quat: THREE.Quaternion, scl: THREE.Vector3) {
    const gloss = o.gloss ?? 0.25;
    let mk: MatKind;
    if (o.matId === 1) mk = 'emissive';
    else if (o.matId === 3) mk = this.dayMode ? 'facadeDay' : 'facadeNight';
    else if (gloss >= 0.68) mk = 'gloss';
    else if (gloss >= 0.34) mk = 'std';
    else mk = 'matte';
    this.tmpM.compose(pos, quat, scl);
    let r = o.color[0], g = o.color[1], b = o.color[2];
    if (mk === 'emissive') { const k = o.intensity ?? 1; r *= k; g *= k; b *= k; }
    else if (mk === 'facadeDay') {
      // keep facades in a natural daylight value range, soften neon-bright base colours
      const l = (r + g + b) / 3; const k = 0.86 / Math.max(0.25, l);
      r *= k; g *= k; b *= k;
    }
    this.bucket(kind, mk).add(this.tmpM, r, g, b);
  }
  private dayMode = true;

  begin() {
    for (const b of this.buckets.values()) b.begin();
    this.ribbons.length = 0;
  }
  setSkin(_key: string, _data: SkinData) { /* fighters are real models, see characters.ts */ }
  drawSkin(_key: string, _bones: Float32Array) { /* no-op */ }
  cube(pos: Vec3, scale: Vec3, o: InstOpts) {
    this.tmpP.set(pos[0], pos[1], pos[2]); this.tmpS.set(scale[0], scale[1], scale[2]);
    if (o.rot) this.tmpQ.setFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2])); else this.tmpQ.identity();
    this.addInst('cube', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  sphere(pos: Vec3, diam: number | Vec3, o: InstOpts) {
    this.tmpP.set(pos[0], pos[1], pos[2]);
    if (typeof diam === 'number') this.tmpS.set(diam, diam, diam); else this.tmpS.set(diam[0], diam[1], diam[2]);
    if (o.rot) this.tmpQ.setFromEuler(new THREE.Euler(o.rot[0], o.rot[1], o.rot[2])); else this.tmpQ.identity();
    this.addInst('sphere', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  capsule(a: Vec3, b: Vec3, r: number, o: InstOpts, r2?: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    this.tmpDir.set(dx / len, dy / len, dz / len);
    this.tmpQ.setFromUnitVectors(this.up, this.tmpDir);
    this.tmpP.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    this.tmpS.set(r * 4, len, (r2 ?? r) * 4);
    this.addInst('capsule', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  cone(base: Vec3, tip: Vec3, r: number, o: InstOpts) {
    const dx = tip[0] - base[0], dy = tip[1] - base[1], dz = tip[2] - base[2];
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    this.tmpDir.set(dx / len, dy / len, dz / len);
    this.tmpQ.setFromUnitVectors(this.up, this.tmpDir);
    this.tmpP.set((base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2);
    this.tmpS.set(r * 2, len, r * 2);
    this.addInst('cone', o, this.tmpP, this.tmpQ, this.tmpS);
  }
  ribbon(spec: RibbonSpec) { if (spec.pts.length >= 2) this.ribbons.push(spec); }

  private buildRibbonData(camPos: Vec3): number {
    const out: number[] = [];
    for (const rb of this.ribbons) {
      const pts = rb.pts, n = pts.length;
      const sides: [number, number, number][] = [];
      for (let i = 0; i < n; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(n - 1, i + 1)];
        const tx = p1[0] - p0[0], ty = p1[1] - p0[1], tz = p1[2] - p0[2];
        const vx = pts[i][0] - camPos[0], vy = pts[i][1] - camPos[1], vz = pts[i][2] - camPos[2];
        let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
        const sl = Math.hypot(sx, sy, sz) || 1;
        sx /= sl; sy /= sl; sz /= sl;
        sides.push([sx, sy, sz]);
      }
      const vert = (i: number, sign: number): number[] => {
        const w = (rb.widths[i] ?? 0.1) * 0.5, p = pts[i], s = sides[i];
        const c = rb.colors[i] ?? [1, 1, 1, 1];
        const a = Math.max(0, Math.min(1, c[3]));
        return [p[0] + s[0] * w * sign, p[1] + s[1] * w * sign, p[2] + s[2] * w * sign, c[0] * a, c[1] * a, c[2] * a, rb.additive ? 0 : a];
      };
      for (let i = 0; i < n - 1; i++) {
        const a = vert(i, -1), b = vert(i, 1), c = vert(i + 1, 1), d = vert(i + 1, -1);
        out.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    const verts = out.length / 7;
    if (!verts) return 0;
    if (verts > this.ribbonCap) {
      this.ribbonCap = Math.max(verts, 6000);
      this.ribbonPos = new Float32Array(this.ribbonCap * 3);
      this.ribbonCol = new Float32Array(this.ribbonCap * 4);
      this.ribbonGeo.setAttribute('position', new THREE.BufferAttribute(this.ribbonPos, 3).setUsage(THREE.DynamicDrawUsage));
      this.ribbonGeo.setAttribute('aColor', new THREE.BufferAttribute(this.ribbonCol, 4).setUsage(THREE.DynamicDrawUsage));
    }
    for (let i = 0; i < verts; i++) {
      this.ribbonPos[i * 3] = out[i * 7]; this.ribbonPos[i * 3 + 1] = out[i * 7 + 1]; this.ribbonPos[i * 3 + 2] = out[i * 7 + 2];
      this.ribbonCol[i * 4] = out[i * 7 + 3]; this.ribbonCol[i * 4 + 1] = out[i * 7 + 4]; this.ribbonCol[i * 4 + 2] = out[i * 7 + 5]; this.ribbonCol[i * 4 + 3] = out[i * 7 + 6];
    }
    this.ribbonGeo.setDrawRange(0, verts);
    (this.ribbonGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.ribbonGeo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    return verts;
  }

  render(env: FrameEnv, particles: Float32Array, particleCount: number) {
    const cam = env.camera;
    const day = env.day > 0.5;
    this.dayMode = day;
    // camera
    this.camera.fov = (cam.fov * 180) / Math.PI;
    this.camera.aspect = env.aspect;
    this.camera.near = 0.08; this.camera.far = 420;
    this.camera.position.set(cam.pos[0], cam.pos[1], cam.pos[2]);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    if (cam.roll) this.camera.rotateZ(cam.roll);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // sun + sky
    this.sunVec.set(env.sunDir[0], env.sunDir[1], env.sunDir[2]).normalize();
    const sc = env.sunColor;
    const smax = Math.max(0.001, Math.max(sc[0], sc[1], sc[2]));
    this.sun.color.setRGB(sc[0] / smax, sc[1] / smax, sc[2] / smax);
    this.sun.intensity = day ? 3.7 : 1.25;
    this.sun.position.copy(this.sunVec).multiplyScalar(34).add(this.sun.target.position);
    this.sun.target.updateMatrixWorld();
    if (day) {
      this.hemi.color.setRGB(0.66, 0.80, 1.0); this.hemi.groundColor.setRGB(0.42, 0.35, 0.28); this.hemi.intensity = 0.58;
      this.scene.fog = this.dayFog; this.scene.environmentIntensity = 0.38;
      this.webgl.toneMappingExposure = env.exposure * 0.86;
      this.sky.visible = true; this.nightDome.visible = false;
      const su = this.sky.material.uniforms;
      su.sunPosition.value.copy(this.sunVec).multiplyScalar(1000);
      su.turbidity.value = 2.2; su.rayleigh.value = 1.15; su.mieCoefficient.value = 0.004;
      this.webgl.setClearColor(0x9fc1e6, 1);
      this.ground.material = this.groundDay;
      this.groundDay.map = this.texGround;
      this.roofWarm.intensity = 0;
      this.arenaRing.visible = true; this.arenaHazard.visible = true;
    } else {
      this.hemi.color.setRGB(0.24, 0.36, 0.68); this.hemi.groundColor.setRGB(0.24, 0.14, 0.10); this.hemi.intensity = 0.72;
      this.scene.fog = this.nightFog; this.scene.environmentIntensity = 0.28;
      this.webgl.toneMappingExposure = env.exposure * 0.92;
      this.sky.visible = false; this.nightDome.visible = true;
      (this.nightDome.material as THREE.ShaderMaterial).uniforms.uFlash.value = env.skyFlash;
      this.webgl.setClearColor(0x070d1c, 1);
      this.ground.material = this.groundNight;
      this.roofWarm.intensity = 42;
      this.arenaRing.visible = false; this.arenaHazard.visible = false;
    }
    this.flashLight.color.setRGB(env.flashColor[0], env.flashColor[1], env.flashColor[2]);
    this.flashLight.intensity = env.flash * 26;
    this.flashLight.position.set(cam.target[0], 2.2, Math.max(0.5, cam.target[2] + 1.6));

    // bloom + exporter
    this.bloom.strength = day ? env.bloom * 0.48 : env.bloom * 0.85;
    this.bloom.radius = 0.42; this.bloom.threshold = 0.9;

    // finalize instance buckets
    const allowEnv = this.stage === '' || this.stage === 'inst';
    for (const b of this.buckets.values()) { if (allowEnv) b.finalize(); else b.count = 0, b.finalize(); }

    // particles
    if (this.particleMesh) {
      const n = Math.min(particleCount, PARTICLE_MAX);
      if (n > 0) {
        const pa = this.particlePos.array as Float32Array, ca = this.particleCol.array as Float32Array;
        // input layout is interleaved [x,y,z,size, r,g,b,a] per particle; attributes need two separate vec4 streams
        for (let i = 0; i < n; i++) {
          const s = i * 8, d = i * 4;
          pa[d] = particles[s]; pa[d + 1] = particles[s + 1]; pa[d + 2] = particles[s + 2]; pa[d + 3] = particles[s + 3];
          ca[d] = particles[s + 4]; ca[d + 1] = particles[s + 5]; ca[d + 2] = particles[s + 6]; ca[d + 3] = particles[s + 7];
        }
        this.particlePos.needsUpdate = true; this.particleCol.needsUpdate = true;
        this.particleGeo.instanceCount = n;
        const e = this.camera.matrixWorld.elements;
        const u = (this.particleMesh.material as THREE.ShaderMaterial).uniforms;
        u.uCamR.value.set(e[0], e[1], e[2]); u.uCamU.value.set(e[4], e[5], e[6]);
        this.particleMesh.visible = true;
      } else this.particleMesh.visible = false;
    }
    // ribbons
    if (this.ribbonMesh) {
      const v = this.buildRibbonData(cam.pos);
      this.ribbonMesh.visible = v > 0;
    }

    this.composer.render();
  }
}
