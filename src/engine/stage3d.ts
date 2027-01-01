// Photographed fight locations. Each stage is one HDR panorama (Poly Haven, CC0) projected from its capture
// point onto simple floor-and-wall geometry, so the camera gets real parallax and the fighters are lit by the
// place they stand in. The floor also takes shadows, contact shading, impact light and wet reflections.
import * as THREE from 'three';

export type StageId = 'alley' | 'rooftop' | 'square' | 'depot' | 'market' | 'garage' | 'skyline' | 'freight' | 'station';

export interface StageDef {
  id: StageId;
  name: string;
  place: string;
  /** panorama to use when it is not this stage's own */
  file?: string;
  /** panorama heading (degrees) seen straight behind the fighters */
  yaw: number;
  /** capture point: height sets the world scale, x / z shift it from the arena centre */
  cam: [number, number, number];
  /** box = flat walls at these distances; dome = open space of that radius */
  shape: { back: number; front: number; side: number; top: number } | { radius: number; sky?: boolean };
  key: { yaw: number; elev: number; color: number; power: number };
  rim: { yaw: number; elev: number; color: number; power: number };
  env: number;
  exposure: number;
  /** how dark the floor gets in shadow */
  shade: number;
  wet: number;
  rain: number;
  dust: number;
  bloom: number;
}

export const STAGES: Record<StageId, StageDef> = {
  alley: {
    id: 'alley', name: 'Shutter Row', place: 'Old market quarter, 2 PM', yaw: 270, cam: [0, 2.05, 0.9],
    shape: { back: 4.4, front: 9, side: 60, top: 13 },
    key: { yaw: 148, elev: 48, color: 0xffdfba, power: 3.0 }, rim: { yaw: 330, elev: 34, color: 0xbcd4ff, power: 2.2 },
    env: 1.0, exposure: 1.0, shade: 0.42, wet: 0, rain: 0, dust: 0.6, bloom: 0.18,
  },
  rooftop: {
    id: 'rooftop', name: 'Level Nine', place: 'Car park roof, dusk', yaw: 44, cam: [0, 1.75, 1.5],
    shape: { radius: 34 },
    key: { yaw: -152, elev: 42, color: 0xffe6cf, power: 2.6 }, rim: { yaw: 31, elev: 24, color: 0xfff0d8, power: 4.2 },
    env: 1.25, exposure: 1.05, shade: 0.4, wet: 0.6, rain: 0.8, dust: 0, bloom: 0.34,
  },
  square: {
    id: 'square', name: 'Hansaplatz', place: 'City square, 1 AM', yaw: 196, cam: [0, 1.75, 1.5],
    shape: { radius: 38 },
    key: { yaw: 59, elev: 42, color: 0xffd09a, power: 2.4 }, rim: { yaw: 180, elev: 26, color: 0xffb871, power: 3.6 },
    env: 1.2, exposure: 1.05, shade: 0.4, wet: 0.6, rain: 0.9, dust: 0, bloom: 0.36,
  },
  depot: {
    id: 'depot', name: 'Line 6 Depot', place: 'Closed bus garage, morning', yaw: 170, cam: [0, 1.75, 1.0],
    shape: { radius: 26 },
    key: { yaw: 18, elev: 38, color: 0xe9f1ff, power: 2.8 }, rim: { yaw: 90, elev: 24, color: 0xffe9cc, power: 2.6 },
    env: 1.0, exposure: 1.0, shade: 0.38, wet: 0, rain: 0, dust: 1, bloom: 0.22,
  },
  market: {
    id: 'market', name: 'Iron Arcade', place: 'Covered market, before opening', yaw: 98, cam: [0, 1.95, 1.2],
    shape: { back: 6.2, front: 9, side: 60, top: 16 },
    key: { yaw: -84, elev: 56, color: 0xeef4ff, power: 2.6 }, rim: { yaw: 2, elev: 34, color: 0xcfe2ff, power: 2.6 },
    env: 1.15, exposure: 1.08, shade: 0.42, wet: 0.2, rain: 0, dust: 0, bloom: 0.22,
  },
  garage: {
    id: 'garage', name: 'Bay 12', place: 'Underground parking, 3 AM', yaw: 168, cam: [0, 1.6, 1.0],
    shape: { radius: 17 },
    key: { yaw: -163, elev: 66, color: 0xfaffdc, power: 2.4 }, rim: { yaw: 141, elev: 30, color: 0xe6f2ff, power: 2.4 },
    env: 1.1, exposure: 1.08, shade: 0.36, wet: 0.28, rain: 0, dust: 0.3, bloom: 0.24,
  },
  skyline: {
    id: 'skyline', name: 'The Roof', place: 'Fourteen floors up, sundown rain', yaw: 20, cam: [0, 5, 0],
    shape: { radius: 400, sky: true },
    key: { yaw: 48, elev: 27, color: 0xffc592, power: 4.2 }, rim: { yaw: -120, elev: 35, color: 0x9fbcff, power: 1.5 },
    env: 1.15, exposure: 1.05, shade: 0.4, wet: 0, rain: 1, dust: 0, bloom: 0.24,
  },
  freight: {
    id: 'freight', name: 'Night Freight', place: 'Northbound goods line, last light', file: 'skyline', yaw: 200, cam: [0, 5, 0],
    shape: { radius: 400, sky: true },
    key: { yaw: 250, elev: 21, color: 0xffb27a, power: 4.6 }, rim: { yaw: 70, elev: 38, color: 0x8fb0ff, power: 2.6 },
    env: 1.45, exposure: 1.14, shade: 0.4, wet: 0, rain: 0.7, dust: 0, bloom: 0.26,
  },
  station: {
    id: 'station', name: 'Last Stop', place: 'Below the plaza, after closing', file: 'garage', yaw: 168, cam: [0, 1.6, 0],
    shape: { radius: 400, sky: true },
    key: { yaw: -140, elev: 74, color: 0xf3f6e4, power: 1.9 }, rim: { yaw: 60, elev: 42, color: 0xbfe0ff, power: 1.3 },
    env: 0.62, exposure: 1.06, shade: 0.36, wet: 0, rain: 0, dust: 0.2, bloom: 0.26,
  },
};
/** Backdrops of the brawl maps. */
export type BrawlStage = 'skyline' | 'freight' | 'station';
/** One-on-one locations. */
export const STAGE_IDS = (Object.keys(STAGES) as StageId[]).filter((k): k is Exclude<StageId, BrawlStage> => !['skyline', 'freight', 'station'].includes(k));

const PANO_GLSL = /* glsl */`
  uniform sampler2D uPano; uniform float uYaw; uniform vec2 uPanoSize; uniform float uSoft;
  vec3 panoAt(vec3 d) {
    vec2 uv = vec2(fract((atan(d.x, -d.z) + uYaw) * 0.15915494 + 0.5), asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
    // derivatives that survive the wrap seam
    vec2 a = vec2(fract(uv.x + 0.5), uv.y);
    vec2 dx = dFdx(uv), dy = dFdy(uv), ax = dFdx(a), ay = dFdy(a);
    if (abs(ax.x) < abs(dx.x)) dx = ax;
    if (abs(ay.x) < abs(dy.x)) dy = ay;
    float k = exp2(uSoft);
    vec3 e = pow(textureGrad(uPano, uv, dx * k, dy * k).rgb, vec3(2.2));
    return e / max(vec3(1.0) - e, vec3(0.008));
  }`;

const wallVert = /* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const wallFrag = /* glsl */`${PANO_GLSL}
  uniform vec3 uEye; uniform float uDim; varying vec3 vW;
  void main(){ vec3 p = panoAt(normalize(vW - uEye)); float l = max(p.r, max(p.g, p.b)); p *= min(1.0, (1.1 + 0.9 * (1.0 - exp(-max(l - 1.1, 0.0) * 0.5))) / max(l, 1e-3)); gl_FragColor = vec4(p * uDim, 1.0); }`;

const floorVert = /* glsl */`
  #include <common>
  #include <shadowmap_pars_vertex>
  uniform mat4 uMirrorM; varying vec3 vW; varying vec4 vMir;
  void main(){
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vW = worldPosition.xyz; vMir = uMirrorM * worldPosition;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
    #include <shadowmap_vertex>
  }`;
const floorFrag = /* glsl */`
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  ${PANO_GLSL}
  uniform vec3 uEye; uniform float uDim, uShade, uWet, uTime, uRain; uniform vec4 uFeet; uniform sampler2D uMirror;
  varying vec3 vW; varying vec4 vMir;
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  float blob(vec2 c){ vec2 d = (vW.xz - c) / vec2(0.62, 0.46); return exp(-dot(d, d) * 1.6); }
  void main(){
    vec3 base = panoAt(normalize(vW - uEye));
    float edge = smoothstep(16.0, 10.0, max(abs(vW.x), abs(vW.z)));
    float lit = mix(1.0, getShadowMask(), edge);
    float ao = 1.0 - 0.55 * max(blob(uFeet.xy), blob(uFeet.zw));
    vec3 col = base * mix(uShade, 1.0, lit) * ao * uDim;
    // impact and power light falling on the ground
    vec3 alb = clamp(base * 1.6, vec3(0.03), vec3(0.5));
    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        vec3 lp = (vec4(pointLights[i].position, 1.0) * viewMatrix).xyz - (vec4(viewMatrix[3].xyz, 0.0) * viewMatrix).xyz;
        vec3 L = lp - vW; float r = length(L);
        float win = clamp(1.0 - pow(r / max(pointLights[i].distance, 0.01), 4.0), 0.0, 1.0);
        col += alb * pointLights[i].color * max(L.y / r, 0.0) * win * win / max(r * r, 0.4) * 0.32;
      }
    #endif
    if (uWet > 0.0) {
      vec3 V = normalize(cameraPosition - vW);
      float fres = 0.05 + 0.95 * pow(1.0 - max(V.y, 0.0), 4.0);
      float pud = smoothstep(0.42, 0.7, vn(vW.xz * 0.55) * 0.65 + vn(vW.xz * 1.9) * 0.35);
      vec2 rip = (vec2(vn(vW.xz * 9.0 + uTime * 2.2), vn(vW.xz * 9.0 - uTime * 2.0 + 7.0)) - 0.5) * (0.004 + 0.02 * uRain);
      vec4 mir = texture2D(uMirror, vMir.xy / vMir.w + rip);
      float k = uWet * mix(0.35, 1.0, pud) * clamp(fres * 2.6, 0.0, 0.75) * edge;
      col = mix(col * mix(1.0, 0.82, uWet * pud), mir.rgb, k * mir.a);
    }
    gl_FragColor = vec4(col, 1.0);
  }`;

export class Stage3D {
  readonly group = new THREE.Group();
  readonly floor: THREE.Mesh;
  def: StageDef = STAGES.alley;
  envMap: THREE.Texture | null = null;
  /** 0 sharp, higher = the background falls out of focus */
  soft = 0;
  private wall: THREE.Mesh;
  private wallMat: THREE.ShaderMaterial;
  private floorMat: THREE.ShaderMaterial;
  private pano: THREE.Texture | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private token = 0;
  private loadedId: string | null = null;
  mirrorRT = new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType });
  private mirrorCam = new THREE.PerspectiveCamera();

  constructor(private gl: THREE.WebGLRenderer, private small: boolean) {
    const shared = { uPano: { value: null }, uYaw: { value: 0 }, uPanoSize: { value: new THREE.Vector2(1, 1) }, uEye: { value: new THREE.Vector3() }, uDim: { value: 1 } };
    this.wallMat = new THREE.ShaderMaterial({ uniforms: { ...shared, uSoft: { value: 0 } }, vertexShader: wallVert, fragmentShader: wallFrag, side: THREE.BackSide });
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...shared, uSoft: { value: 0 },
        uShade: { value: 0.4 }, uWet: { value: 0 }, uTime: { value: 0 }, uRain: { value: 0 }, uFeet: { value: new THREE.Vector4() },
        uMirror: { value: this.mirrorRT.texture }, uMirrorM: { value: new THREE.Matrix4() },
      },
      vertexShader: floorVert, fragmentShader: floorFrag, lights: true,
    });
    this.wall = new THREE.Mesh(new THREE.BufferGeometry(), this.wallMat);
    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), this.floorMat);
    this.floor.receiveShadow = true;
    this.wall.frustumCulled = this.floor.frustumCulled = false;
    this.wall.renderOrder = -10; this.floor.renderOrder = -9;
    this.group.add(this.wall, this.floor);
    this.group.visible = false;
  }

  /** Load a stage. Resolves false when a newer request replaced this one. */
  async load(id: StageId, onProgress?: (f: number) => void): Promise<boolean> {
    const def = STAGES[id], tok = ++this.token;
    const key = `${id} ${def.file ?? ''} ${def.yaw} ${def.env}`; if (this.loadedId === key) { this.def = def; onProgress?.(1); return true; }
    const url = `${import.meta.env.BASE_URL}assets/stages/${def.file ?? id}${this.small || this.gl.capabilities.maxTextureSize < 8192 ? '-s' : ''}.webp`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`stage ${id}: ${res.status}`);
    onProgress?.(0.4);
    const bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (tok !== this.token) { bmp.close(); return false; }
    onProgress?.(0.8);
    const tex = new THREE.Texture(bmp as unknown as HTMLImageElement);
    tex.flipY = false; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
    tex.anisotropy = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    this.pano?.dispose(); this.pano = tex; this.def = def; this.loadedId = key;
    for (const m of [this.wallMat, this.floorMat]) {
      m.uniforms.uPano.value = tex; m.uniforms.uYaw.value = (def.yaw * Math.PI) / 180;
      m.uniforms.uEye.value.set(def.cam[0], def.cam[1], def.cam[2]);
    }
    this.floorMat.uniforms.uShade.value = def.shade; this.floorMat.uniforms.uWet.value = def.wet; this.floorMat.uniforms.uRain.value = def.rain;
    this.buildGeometry(def);
    this.buildEnv(tex, def);
    this.group.visible = true;
    onProgress?.(1);
    return true;
  }

  private buildGeometry(def: StageDef) {
    this.wall.geometry.dispose(); this.floor.geometry.dispose();
    const s = def.shape;
    this.floor.visible = !('sky' in s);
    if ('radius' in s) {
      this.wall.geometry = new THREE.SphereGeometry(s.radius, 64, 32, 0, Math.PI * 2, 0, s.sky ? Math.PI : Math.PI / 2);
      this.floor.geometry = new THREE.CircleGeometry(s.radius, 64).rotateX(-Math.PI / 2);
    } else {
      const d = s.back + s.front, cz = def.cam[2] + (s.front - s.back) / 2;
      this.wall.geometry = new THREE.BoxGeometry(s.side * 2, s.top, d).translate(def.cam[0], s.top / 2, cz);
      this.floor.geometry = new THREE.PlaneGeometry(s.side * 2, d).rotateX(-Math.PI / 2).translate(def.cam[0], 0.002, cz);
    }
  }

  private buildEnv(tex: THREE.Texture, def: StageDef) {
    const scene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      uniforms: { uPano: { value: tex }, uYaw: { value: (def.yaw * Math.PI) / 180 }, uPanoSize: { value: new THREE.Vector2(1, 1) }, uSoft: { value: 2 }, uEye: { value: new THREE.Vector3() }, uDim: { value: 1 } },
      vertexShader: wallVert, fragmentShader: wallFrag.replace('* uDim, 1.0)', '* uDim, 1.0); gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(24.0))'), side: THREE.BackSide, depthWrite: false,
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat); scene.add(ball);
    const pm = new THREE.PMREMGenerator(this.gl);
    const rt = pm.fromScene(scene, 0.01, 0.1, 50);
    pm.dispose(); mat.dispose(); ball.geometry.dispose();
    this.envRT?.dispose(); this.envRT = rt; this.envMap = rt.texture;
  }

  dirFrom(yawDeg: number, elevDeg: number, out: THREE.Vector3): THREE.Vector3 {
    const a = ((yawDeg - this.def.yaw) * Math.PI) / 180, e = (elevDeg * Math.PI) / 180;
    return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  }

  update(time: number, dim: number, feet: [number, number, number, number]) {
    this.wallMat.uniforms.uSoft.value = this.soft;
    this.wallMat.uniforms.uDim.value = dim; this.floorMat.uniforms.uDim.value = dim;
    this.floorMat.uniforms.uSoft.value = this.soft * 0.4;
    this.floorMat.uniforms.uTime.value = time;
    this.floorMat.uniforms.uFeet.value.set(feet[0], feet[1], feet[2], feet[3]);
  }

  /** Render the mirrored scene for wet floors. The background comes from the panorama, so only actors are drawn. */
  renderMirror(scene: THREE.Scene, cam: THREE.PerspectiveCamera, hide: THREE.Object3D[]) {
    if (this.def.wet <= 0 || !this.group.visible) return;
    const m = this.mirrorCam;
    m.projectionMatrix.copy(cam.projectionMatrix); m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    const flip = new THREE.Matrix4().makeScale(1, -1, 1);
    // camera reflected in y = 0; the extra x flip keeps triangle winding, and is undone in the lookup matrix
    m.matrixAutoUpdate = false;
    m.matrixWorld.copy(flip).multiply(cam.matrixWorld).multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    m.matrixWorldAutoUpdate = false;
    const bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    (this.floorMat.uniforms.uMirrorM.value as THREE.Matrix4).copy(bias).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    this.floor.visible = false;
    const prev = this.gl.getRenderTarget(), auto = this.gl.shadowMap.autoUpdate, tone = this.gl.toneMapping;
    this.gl.shadowMap.autoUpdate = false; this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.setRenderTarget(this.mirrorRT); this.gl.clear(); this.gl.render(scene, m);
    this.gl.setRenderTarget(prev); this.gl.shadowMap.autoUpdate = auto; this.gl.toneMapping = tone;
    this.floor.visible = true; hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}
