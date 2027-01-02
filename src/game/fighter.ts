// One animated body. Controllers (the duel, the menu, the lobby, Battlegrounds) pick exactly one base source per
// frame - a loop, a one-shot, a gait, a strike or a key-pose sequence - and this class adds everything that makes
// it feel alive: stance, breathing, weight, recoil springs, head tracking, cloth, smears and impact flash.
import { HalfBlade } from './halfBlade';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Add, clamp, ease, EaseName, Key, lerp, PoseLib, PoseRig, Spring, strikeTime } from './anim';
import { BURN } from './vfx';
import { BodyUniforms, bodyUniforms, flameMaterial, patchBody } from './fighterMat';
import type { CharId } from './moves';
import { LOOK0, OUTFITS, parseLook, POWERS, WINS } from './looks';
import { hangGear } from './gearParts';

const UP = new THREE.Vector3(0, 1, 0);
const wrap = (d: number) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export const CHAR_SCALE: Record<CharId, number> = [0.98, 1.09, 1.14, 1.05, 1.13, 1.04, 1.03, 1.11, 1.2, 1.0, 1.19, 1.24, 1.13, 1.07, 0.99, 1.08, 1.0, 1.2, 1.02, 1.08, 1.05, 1, 1.07, 1.04, 1.2, 1.1, 1.1, 1.05, 1.16, 1.14, 1.32, 0.95, 1.14, 1.18, 1.03, 1.05, 1.1, 1.02];
/** Ground speed each locomotion clip covers at rate 1, so feet stay planted. */
const GAIT = { walk: 0.95, jog: 2.49, run: 3.21 };
const GLOW: Record<CharId, [number, number, number]> = [[0.75, 0.6, 0.85], [0.6, 0.75, 0.9], [0.85, 0.36, 0.1], [0.3, 0.42, 0.34], [0.7, 0.2, 0.12], [0.35, 0.6, 1.1], [0.85, 0.4, 0.5], [0.5, 0.72, 0.95], [0.8, 0.62, 0.4], [0.95, 0.42, 0.12], [0.8, 0.26, 0.16], [0.28, 0.85, 1], [0.62, 0.36, 1.1], [0.5, 0.56, 0.72], [0.42, 0.4, 0.95], [0.85, 0.3, 0.4], [0.95, 0.3, 0.6], [0.8, 0.45, 0.2], [0.15, 0.85, 0.68], [0.6, 0.12, 0.12], [0.55, 0.28, 1.0], [0.62, 0.95, 0.18], [0.8, 0.25, 1.0], [1.0, 0.82, 0.2], [0.62, 0.2, 1.0], [1, 0.7, 0.18], [1, 0.88, 0.55], [0.35, 0.85, 1.0], [1, 0.16, 0.06], [0.3, 0.68, 1.0], [0.5, 1, 0.5], [1, 0.6, 0.2], [0.55, 0.6, 1], [0.2, 0.21, 0.26], [0.25, 1, 0.66], [1, 0.55, 0.2], [0.25, 1, 0.82], [1, 0.9, 1]];
/** How strong a warm colour can be and still count as skin, bone or gold that dye and mirror colours leave alone. */
const KEEP: Record<CharId, number> = [0.66, 0.66, 0, 0, 1.2, 1.2, 0.66, 1.2, 1.2, 0.72, 0.9, 1.2, 0.9, 0.66, 0.9, 0.9, 0.8, 0.8, 0.85, 0.8, 0.9, 0.85, 0.85, 0.85, 0.9, 0.9, 0.9, 0.88, 0.9, 0.85, 0.85, 0.7, 0.9, 0.95, 0.75, 0.8, 0.9, 0.8];
const MIRROR_HUE: Record<CharId, number> = [2.35, -0.75, -2.55, 1.9, -2.3, 2.2, 2.6, -1.4, 1.2, 2.5, 2.2, 2.6, -1.5, 2.4, -1.6, 1.7, 2.6, 2.2, 2.4, 2.8, 2.2, 2.2, 2.5, 2.6, 2.4, 2.8, 3.0, 2.7, 2.2, 2.6, 2.1, 2.3, 0.6, 0.3, 2.0, 3.0, 1.7, 2.2];

/** How each fighter carries themselves, layered over every relaxed or guarding pose. */
interface Stance { idle: string; rate: number; bounce: number; bounceHz: number; sink: number; breath: number; breathHz: number; sway: number; add: Add; }
export const STANCE: Record<CharId, Stance> = [
  { idle: 'fight_idle', rate: 1.12, bounce: 0.022, bounceHz: 2.3, sink: 0.05, breath: 1.4, breathHz: 0.42, sway: 1.2,
    add: { spine_01: [5, 0, 0], spine_02: [4, -5, 0], Head: [-4, 4, 0], upperarm_r: [14, 0, 6], lowerarm_r: [22, 0, 0] } },
  { idle: 'fight_idle', rate: 0.72, bounce: 0.012, bounceHz: 1.1, sink: 0.11, breath: 2.6, breathHz: 0.32, sway: 2,
    add: { spine_01: [8, 0, 0], spine_02: [6, 0, 0], Head: [-10, 0, 0], upperarm_l: [6, 0, -14], upperarm_r: [6, 0, 14], lowerarm_l: [16, 0, 0], lowerarm_r: [16, 0, 0] } },
  { idle: 'fight_idle', rate: 0.6, bounce: 0.008, bounceHz: 0.7, sink: 0.03, breath: 3.2, breathHz: 0.24, sway: 1.6,
    add: { spine_01: [-3, 0, 0], spine_03: [-4, 0, 0], Head: [5, 0, 0], upperarm_l: [22, 0, -12], upperarm_r: [22, 0, 12], lowerarm_l: [34, 0, 0], lowerarm_r: [34, 0, 0] } },
  { idle: 'levitate', rate: 0.8, bounce: 0, bounceHz: 0, sink: 0, breath: 1.2, breathHz: 0.2, sway: 3,
    add: { Head: [6, 0, 5], spine_02: [4, 0, 0] } },
  // BLOOD KING: upright, chin down, one fist low as if it already held the axe
  { idle: 'fight_idle', rate: 0.5, bounce: 0.005, bounceHz: 0.6, sink: 0.01, breath: 3.4, breathHz: 0.2, sway: 1.1,
    add: { spine_01: [-7, 8, 0], spine_02: [-5, 6, 0], Head: [9, -12, 0], upperarm_l: [16, 0, -16], upperarm_r: [44, 0, 14], lowerarm_l: [18, 0, 0], lowerarm_r: [52, 0, 0] } },
  // VOLTSTRIKE: side on, weight on the balls of his feet, the live hand held low and open
  { idle: 'fight_idle', rate: 0.95, bounce: 0.016, bounceHz: 1.7, sink: 0.06, breath: 1.8, breathHz: 0.36, sway: 1.4,
    add: { spine_01: [4, 12, 0], spine_02: [2, 8, 0], Head: [6, -18, 0], upperarm_r: [40, 0, 20], lowerarm_r: [34, 0, 0], upperarm_l: [6, 0, -6] } },
  // HALF SWORD: blade low and forward, free hand ready to catch something
  { idle: 'sword_idle', rate: 0.9, bounce: 0.01, bounceHz: 1.3, sink: 0.0, breath: 1.7, breathHz: 0.34, sway: 1.3,
    add: { spine_01: [4, 0, 0], Head: [-3, 0, 0] } },
  // COLDFORGE: does not move unless it is worth it
  { idle: 'fight_idle', rate: 0.42, bounce: 0.004, bounceHz: 0.5, sink: 0.02, breath: 2.6, breathHz: 0.17, sway: 0.8,
    add: { spine_01: [-5, 0, 0], spine_02: [-4, 0, 0], Head: [7, 0, 0], upperarm_l: [34, 0, -18], upperarm_r: [34, 0, 18], lowerarm_l: [26, 0, 0], lowerarm_r: [26, 0, 0] } },
  // EPOCHUS: hangs a little off the floor, hands open at his sides, looking down at you
  { idle: 'levitate', rate: 0.5, bounce: 0, bounceHz: 0, sink: 0, breath: 2.2, breathHz: 0.14, sway: 2.2,
    add: { spine_01: [-5, 0, 0], spine_02: [-4, 0, 0], Head: [13, 0, 0], upperarm_l: [0, 0, -8], upperarm_r: [0, 0, 8] } },
  // LAVA EYES: never settles into one stance, weight on the back foot, always about to be somewhere else
  { idle: 'fight_idle', rate: 1.3, bounce: 0.03, bounceHz: 2.0, sink: 0.07, breath: 1.6, breathHz: 0.4, sway: 2.6,
    add: { spine_01: [8, -20, 0], spine_02: [6, -14, 0], Head: [-8, 30, 0], upperarm_l: [-10, 0, -16], lowerarm_l: [0, 0, -26] } },
  // SKULL BASH: arms held wide because they do not fit any closer, skull pushed forward
  { idle: 'fight_idle', rate: 0.55, bounce: 0.008, bounceHz: 0.7, sink: 0.07, breath: 3.4, breathHz: 0.22, sway: 1.1,
    add: { spine_01: [7, 0, 0], spine_02: [6, 0, 0], Head: [-4, 0, 0], upperarm_l: [10, 0, -22], upperarm_r: [10, 0, 22] } },
  // SHIP KING: stands like the deck is his and the sea is calm. He does not put his guard up for anybody
  { idle: 'sword_idle', rate: 0.5, bounce: 0.01, bounceHz: 0.45, sink: 0, breath: 3, breathHz: 0.18, sway: 2.2,
    add: { spine_01: [-6, 0, 0], spine_02: [-5, 0, 0], Head: [9, 0, 0] } },
  // WOCKEE: weight on one hip, chin up, sword hanging. There is no rush
  { idle: 'sword_idle', rate: 0.42, bounce: 0.008, bounceHz: 0.4, sink: 0, breath: 2.6, breathHz: 0.16, sway: 3.2,
    add: { spine_01: [-5, 0, 3], spine_02: [-5, 0, 3], Head: [4, 0, -7] } },
  // CASSIAN: upright, tired, pistol low
  { idle: 'fight_idle', rate: 0.7, bounce: 0.01, bounceHz: 0.6, sink: 0, breath: 2.2, breathHz: 0.24, sway: 1.8,
    add: { spine_01: [-5, 0, 0], spine_02: [-4, 0, 0], Head: [5, 0, 0], upperarm_r: [14, 0, 8], lowerarm_r: [12, 0, 0] } },
  // SILHOUETTE: low, and so still it is easy to miss her
  { idle: 'sword_guard', rate: 0.4, bounce: 0.004, bounceHz: 0.3, sink: 0.05, breath: 1.2, breathHz: 0.2, sway: 1,
    add: { spine_01: [10, 0, 0], spine_02: [6, 0, 0], Head: [-12, 0, 0] } },
  // THE WIDOW: straight back, chin up, the legs do the worrying
  { idle: 'foldarms', rate: 0.5, bounce: 0.008, bounceHz: 0.35, sink: 0, breath: 2, breathHz: 0.18, sway: 2.4,
    add: { spine_01: [-4, 0, 0], spine_02: [-4, 0, 0], Head: [6, 0, 4] } },
  // VEX: cannot stand still
  { idle: 'fight_idle', rate: 1.25, bounce: 0.03, bounceHz: 1.7, sink: 0.02, breath: 1.6, breathHz: 0.4, sway: 3.4,
    add: { spine_01: [6, 0, 3], spine_02: [2, 0, 0], Head: [-8, 0, 9] } },
  // GUNNER: planted, rifle across him, in no hurry
  { idle: 'fight_idle', rate: 0.55, bounce: 0.008, bounceHz: 0.4, sink: 0.03, breath: 3, breathHz: 0.22, sway: 1.6,
    add: { spine_01: [-3, 0, 0], spine_02: [-3, 0, 0], Head: [3, 0, 0], upperarm_r: [16, 0, 10] } },
  // ECHO: low, listening
  { idle: 'fight_idle', rate: 0.7, bounce: 0.008, bounceHz: 0.5, sink: 0.07, breath: 1.8, breathHz: 0.22, sway: 1.4,
    add: { spine_01: [14, 0, 0], spine_02: [6, 0, 0], Head: [-16, 0, 6] } },
  // MARCUS: stands there
  { idle: 'fight_idle', rate: 0.5, bounce: 0.004, bounceHz: 0.3, sink: 0.01, breath: 2.4, breathHz: 0.2, sway: 0.8,
    add: { spine_01: [-3, 0, 0], spine_02: [-2, 0, 0], Head: [6, 0, 0] } },
  // REFLECT: the right arm hangs heavier than the left
  { idle: 'fight_idle', rate: 0.8, bounce: 0.014, bounceHz: 0.8, sink: 0.02, breath: 2, breathHz: 0.28, sway: 2,
    add: { spine_01: [2, 0, -3], spine_02: [0, 6, -2], Head: [0, -6, 4], upperarm_r: [0, 0, -8] } },
  // GRAVITY KID: barely touching the floor
  { idle: 'fight_idle', rate: 0.9, bounce: 0.03, bounceHz: 0.55, sink: -0.03, breath: 2.2, breathHz: 0.34, sway: 3,
    add: { spine_01: [-4, 0, 0], spine_02: [-2, 0, 0], Head: [4, 0, 0] } },
  // VOIDBANE: still, chin down, looking up at you
  { idle: 'sword_idle', rate: 0.5, bounce: 0.006, bounceHz: 0.3, sink: 0.02, breath: 2, breathHz: 0.2, sway: 1.2,
    add: { spine_01: [5, 0, 0], spine_02: [3, 0, 0], Head: [12, 0, 0] } },
  // SPINOVER: on his toes, cannot stand still
  { idle: 'fight_idle', rate: 1.15, bounce: 0.022, bounceHz: 1.5, sink: 0.05, breath: 1.8, breathHz: 0.4, sway: 2.6,
    add: { spine_01: [9, 0, 0], spine_02: [5, 0, 0], Head: [-10, 0, 0] } },
  // OG BLASTFORGE
  { idle: 'fight_idle', rate: 0.6, bounce: 0.008, bounceHz: 0.3, sink: 0.0, breath: 3, breathHz: 0.2, sway: 1.4, add: { spine_01: [-4, 0, 0], spine_02: [-3, 0, 0], Head: [10, 0, 0] } },
  // AU BLASTFORGE
  { idle: 'fight_idle', rate: 0.8, bounce: 0.014, bounceHz: 0.5, sink: 0.04, breath: 2.6, breathHz: 0.26, sway: 1.8, add: { spine_01: [3, 0, 0], spine_02: [2, 0, 0], Head: [-2, 0, 0] } },
  // SUPERIOR
  { idle: 'fight_idle', rate: 0.7, bounce: 0.01, bounceHz: 0.4, sink: -0.01, breath: 2, breathHz: 0.24, sway: 2.4, add: { spine_01: [-5, 0, 0], spine_02: [-3, 0, 0], Head: [4, 0, 6] } },
  // FORGE-88
  { idle: 'fight_idle', rate: 0.85, bounce: 0.012, bounceHz: 0.6, sink: 0.02, breath: 2, breathHz: 0.28, sway: 2.2, add: { spine_01: [1, 0, 0], spine_02: [0, 5, 0], Head: [-2, -5, 0] } },
  // DEMON-666
  { idle: 'fight_idle', rate: 0.75, bounce: 0.014, bounceHz: 0.4, sink: 0.1, breath: 3.4, breathHz: 0.3, sway: 1.8, add: { spine_01: [14, 0, 0], spine_02: [8, 0, 0], Head: [-16, 0, 0] } },
  // ROBO-FORGE
  { idle: 'idle_ready', rate: 0.4, bounce: 0.0, bounceHz: 0.3, sink: 0.02, breath: 0.2, breathHz: 0.2, sway: 0.2, add: { spine_01: [2, 0, 0] } },
  // PLANET PRIME
  { idle: 'fight_idle', rate: 0.45, bounce: 0.008, bounceHz: 0.2, sink: 0.02, breath: 3.6, breathHz: 0.14, sway: 1, add: { spine_01: [3, 0, 0], spine_02: [2, 0, 0], Head: [6, 0, 0] } },
  // WEAK BLASTFORGE
  { idle: 'fight_idle', rate: 1.3, bounce: 0.03, bounceHz: 2.2, sink: 0.08, breath: 2.4, breathHz: 0.9, sway: 3, add: { spine_01: [8, 0, 0], spine_02: [6, 0, 0], Head: [-10, 0, 0], upperarm_l: [0, 0, -10], upperarm_r: [0, 0, 10] } },
  // ATOMIC FUSION
  { idle: 'fight_idle', rate: 0.7, bounce: 0.01, bounceHz: 0.4, sink: 0.03, breath: 3, breathHz: 0.24, sway: 1.4, add: { spine_01: [4, 0, 0], Head: [-4, 0, 0] } },
  // OBLIVION
  { idle: 'fight_idle', rate: 0.5, bounce: 0.006, bounceHz: 0.25, sink: -0.02, breath: 3.4, breathHz: 0.18, sway: 1.8, add: { spine_01: [-3, 0, 0], spine_02: [6, 0, 0], Head: [8, 0, 0] } },
  // ANTE
  { idle: 'fight_idle', rate: 1.0, bounce: 0.02, bounceHz: 1.1, sink: 0.0, breath: 2.4, breathHz: 0.4, sway: 3, add: { spine_01: [-4, 0, 0], spine_02: [-2, 0, 0], Head: [2, 0, 8] } },
  // FARID
  { idle: 'fight_idle', rate: 0.9, bounce: 0.012, bounceHz: 0.6, sink: 0.06, breath: 2.8, breathHz: 0.32, sway: 1.4, add: { spine_01: [7, 0, 0], spine_02: [4, 0, 0], Head: [-8, 0, 0] } },
  // THE ARCHITECT
  { idle: 'levitate', rate: 0.5, bounce: 0.012, bounceHz: 0.3, sink: -0.06, breath: 1.6, breathHz: 0.22, sway: 2.2, add: { spine_01: [-4, 0, 0], Head: [6, 0, 0] } },
  // PRISM
  { idle: 'fight_idle', rate: 0.9, bounce: 0.016, bounceHz: 0.7, sink: -0.02, breath: 2, breathHz: 0.3, sway: 2.6, add: { spine_01: [-3, 0, 0], spine_02: [-3, 0, 0], Head: [4, 0, 4] } },
];
/** Fighters whose feet never touch the floor. */
const floats = (c: CharId) => c === 3 || c === 8;

export interface StrikeOpts { limb?: string; hop?: number; spin?: number; flip?: number; lunge?: number; add?: Add; smear?: number; }
type Src =
  | { k: 'loop'; clip: string; rate: number; stance: number }
  | { k: 'once'; clip: string; from: number; to: number; dur: number; ease: EaseName }
  | { k: 'gait' }
  | { k: 'strike'; clip: string; at: number; S: number; A: number; R: number; o: StrikeOpts }
  | { k: 'keys'; keys: Key[]; o: StrikeOpts };

export class Fighter {
  readonly root = new THREE.Group();
  readonly pose: PoseRig;
  readonly u: BodyUniforms = bodyUniforms();
  readonly pos = new THREE.Vector3();
  yaw = 0; private yawT = 0;
  /** how fast the body turns to its new heading */
  turn = 16;
  look: THREE.Vector3 | null = null;
  reachTo: { limb: 'hand_l' | 'hand_r'; at: THREE.Vector3; w: number } | null = null;
  power = 0;
  scale: number;
  /** seconds or frames inside the current source */
  t = 0;
  private src: Src = { k: 'loop', clip: 'idle', rate: 1, stance: 1 };
  private phase = 0; private gx = 0; private gz = 0; private legYaw = 0;
  private free: { q: THREE.Quaternion; p: THREE.Vector3 } | null = null;
  private clock = Math.random() * 10;
  private stanceK = 1;
  private pitch = new Spring(15, 0.34); private roll = new Spring(15, 0.34); private twist = new Spring(13, 0.4);
  private headP = new Spring(20, 0.3); private headR = new Spring(20, 0.3); private dip = new Spring(17, 0.42);
  private leanF = new Spring(11, 0.7); private leanS = new Spring(11, 0.7);
  private lookY = 0; private lookX = 0;
  private lastPos = new THREE.Vector3(); private vel = new THREE.Vector3(); private acc = new THREE.Vector3();
  private cloth = new THREE.Vector3(); private clothV = new THREE.Vector3(); private hip = new THREE.Vector3();
  private body: THREE.SkinnedMesh | null = null;
  private prevM: Float32Array | null = null; private warm = false;
  private fresh = true;
  private smearT = 0; private eyeK = 0;
  /** Half Sword only: the missing half, made of whatever power he holds */
  readonly blade: HalfBlade | null = null;
  private shake = 0; private shakeDir = new THREE.Vector3();
  private meshes: THREE.Mesh[] = [];
  private _v = new THREE.Vector3(); private _w = new THREE.Vector3(); private _iq = new THREE.Quaternion();

  /** Admin: grow or shrink the whole body, eased. */
  size(k: number, dt: number) { const s = CHAR_SCALE[this.char] * k; if (Math.abs(s - this.scale) < 1e-3) return; this.scale += (s - this.scale) * (1 - Math.exp(-Math.max(dt, 0.001) * 6)); this.root.scale.setScalar(this.scale); }
  constructor(readonly char: CharId, readonly lib: PoseLib, model: THREE.Object3D, alt: boolean, lite: boolean) {
    this.root.add(model); this.scale = CHAR_SCALE[char]; this.root.scale.setScalar(this.scale);
    model.traverse((o) => { if ((o as THREE.Bone).isBone && /^head$/i.test(o.name)) this.neck = o; }); if (this.neck) { this.root.updateMatrixWorld(true); (this.neck as THREE.Object3D).getWorldQuaternion(this.neck0).invert(); }
    this.pose = new PoseRig(lib, model);
    this.u.uGlow.value.setRGB(...GLOW[char]);
    this.u.uKeep.value = KEEP[char];
    if (alt) this.u.uHue.value = MIRROR_HUE[char];
    model.traverse((o) => {
      const m = o as THREE.SkinnedMesh; if (!m.isMesh) return;
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; this.meshes.push(m);
      const src = m.material as THREE.MeshStandardMaterial;
      m.geometry.computeBoundingBox();
      if (src.name.startsWith('Flame')) {
        const u = { ...this.u, uBox0: { value: new THREE.Vector3() }, uBox1: { value: new THREE.Vector3() } };
        this.boxOf(m, u); m.material = flameMaterial(src.clone(), u, char === 2 || char === 31 ? undefined : BURN[char]?.[0], char === 31); m.castShadow = false; return;
      }
      const mat = src.clone(); mat.envMapIntensity = 1; m.material = mat; this.body = m;
      this.boxOf(m, this.u); patchBody(mat, this.u, !lite); this.u.uHeadBone.value = m.skeleton.bones.findIndex((b) => /^head$/i.test(b.name)); this.u.uCollar.value = ['clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'spine_03', 'neck_01'].map((n) => m.skeleton.bones.findIndex((b) => b.name === n));
    });
    if (char === 6) this.blade = new HalfBlade(model); // after the body: it is not part of it
  }
  private boxOf(m: THREE.Mesh, u: BodyUniforms) { const b = m.geometry.boundingBox!; u.uBox0.value.copy(b.min); b.getSize(u.uBox1.value).max(new THREE.Vector3(1e-4, 1e-4, 1e-4)); }

  setShadows(on: boolean) { for (const m of this.meshes) if (m === this.body) m.castShadow = on; }
  /** First person: this body belongs to the camera, so its head is not drawn and its hands come up. */
  eyes = 0;
  /** first person: fists up, because somebody is close */
  guard = true;
  private neck: THREE.Object3D | null = null; private neck0 = new THREE.Quaternion();
  get jolt() { return this.shake; }
  get speed(): THREE.Vector3 { return this.vel; }
  /** How far the head has turned in the world from facing forward and upright. */
  headTurn(out: THREE.Quaternion) { if (!this.neck) return out.identity(); return this.neck.getWorldQuaternion(out).multiply(this.neck0); }
  private look0 = LOOK0; private gear: (THREE.Object3D | null)[] = [null, null];
  /** The player's choices for this body: dye, power colour, headgear, back piece and win pose. */
  get style() { return this.look0; }
  /** Win clip the player picked, or null for the fighter's own. */
  win: { clip: string; loop: boolean } | null = null;
  dress(look: string | null | undefined) {
    look ??= LOOK0; if (look === this.look0) return; this.look0 = look; const [o, p, h, b, w] = parseLook(look), d = OUTFITS[o], k = POWERS[p], W = WINS[w], model = this.root.children[0];
    this.u.uDye.value.set(d.c?.[0] ?? 0, d.c?.[1] ?? 0, d.c?.[2] ?? 0, d.c ? 0.94 : 0); this.u.uLift.value = d.lift;  this.u.uInk.value.set(k.c?.[0] ?? 0, k.c?.[1] ?? 0, k.c?.[2] ?? 0, k.c ? 1 : 0);
    this.win = W.clip ? { clip: W.clip, loop: !!W.loop } : null;
    for (const g of this.gear) if (g) { g.removeFromParent(); g.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
    this.gear = [hangGear(model, this.char, 'head', h, p), hangGear(model, this.char, 'back', b, p)];
  }
  setAlt(on: boolean) { this.u.uHue.value = on ? MIRROR_HUE[this.char] : 0; }
  set visible(v: boolean) { if (v && !this.root.visible) this.fresh = true; this.root.visible = v; }
  get visible() { return this.root.visible; }

  // ------------------------------------------------------------------ placement
  at(x: number, y: number, z: number, yaw: number, snap = false) {
    if (snap || (x - this.pos.x) ** 2 + (z - this.pos.z) ** 2 > 9) { this.fresh = true; this.yaw = yaw; }
    this.pos.set(x, y, z); this.yawT = yaw; this.free = null;
  }
  /** Hang the body from a world pelvis position and rotation (thrown, knocked down). */
  hang(p: THREE.Vector3, q: THREE.Quaternion, yaw: number) {
    this.yaw = this.yawT = yaw;
    this.pos.set(p.x, Math.max(0, p.y - 0.95 * this.scale), p.z);
    this.free ??= { q: new THREE.Quaternion(), p: new THREE.Vector3() };
    this._iq.setFromAxisAngle(UP, -yaw);
    this.free.q.copy(this._iq).multiply(q);
    this.free.p.copy(p).sub(this.pos).applyQuaternion(this._iq).divideScalar(this.scale);
  }

  // ------------------------------------------------------------------ base sources (call one per frame)
  private begin(key: string, blend: number) {
    if (this.pose.current !== key) { this.pose.source(key, blend); this.t = 0; }
  }
  loop(clip: string, rate = 1, blend = 0.2, stance = 0) { this.begin('loop:' + clip, blend); this.src = { k: 'loop', clip, rate, stance }; }
  idle(blend = 0.22) { const s = STANCE[this.char]; this.loop(s.idle, s.rate, blend, 1); }
  once(key: string, clip: string, dur: number, o: { from?: number; to?: number; ease?: EaseName; blend?: number } = {}) {
    this.begin(key, o.blend ?? 0.07);
    this.src = { k: 'once', clip, from: o.from ?? 0, to: o.to ?? this.lib.dur(clip), dur, ease: o.ease ?? 'lin' };
  }
  /** Move at a world velocity while facing `yaw`; the hips turn so strafing and backing up use real steps. */
  gait(vx: number, vz: number) { this.begin('gait', 0.16); this.src = { k: 'gait' }; this.gx = vx; this.gz = vz; }
  strike(key: string, clip: string, at: number, S: number, A: number, R: number, frame: number, o: StrikeOpts = {}) {
    this.begin(key, S > 12 ? 0.1 : 0.06); this.src = { k: 'strike', clip, at, S, A, R, o }; this.sync(frame);
  }
  keys(key: string, keys: Key[], frame: number, o: StrikeOpts = {}, blend = 0.08) { this.begin(key, blend); this.src = { k: 'keys', keys, o }; this.sync(frame); }
  private sync(f: number) { if (this.t < f || this.t > f + 1.5) this.t = f; }

  // ------------------------------------------------------------------ reactions
  /** Recoil from a hit travelling along (dx, dz) in the world. `high` whips the head. */
  flinch(dx: number, dz: number, power: number, high = 0.5) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), f = dx * s + dz * c, r = dx * c - dz * s;
    this.pitch.v += f * power * 260; this.roll.v += -r * power * 230; this.twist.v += (Math.random() < 0.5 ? -1 : 1) * power * 120;
    this.headP.v += f * power * (260 + 380 * high); this.headR.v += -r * power * 420 * high; this.dip.v += power * 1.1;
  }
  /** Knees absorb a landing or a heavy blow. */
  sink(power: number) { this.dip.v += power; }
  flash(k: number, col?: THREE.Color) { this.u.uFlash.value = Math.max(this.u.uFlash.value, k); if (col) this.u.uFlashCol.value.copy(col); }
  /** Rattle in place while the game is frozen on an impact. */
  rattle(k: number, dx = 1, dz = 0) { this.shake = Math.max(this.shake, k); this.shakeDir.set(dx, 0, dz); }

  joint(name: string, out: THREE.Vector3): THREE.Vector3 {
    return this.pose.joint(name, out).multiplyScalar(this.scale).applyAxisAngle(UP, this.yaw).add(this.pos);
  }

  // ------------------------------------------------------------------ per frame
  tick(dt: number, frozen = false) {
    const u = this.u; this.blade?.tick(dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - (dt || 1 / 60) * 5);
    const rx = this.shake > 0.01 ? (Math.random() - 0.5) * this.shake * 0.11 : 0;
    this.root.position.set(this.pos.x + this.shakeDir.x * rx, this.pos.y, this.pos.z + this.shakeDir.z * rx);
    const cut = this.eyes * (this.char === 17 ? 1.9 : 1); /* GUNNER carries a crate and a fur collar */ if (u.uEyes.value !== cut) { u.uEyes.value = cut; for (const m of this.meshes) if (m !== this.body) m.visible = !this.eyes; }
    for (const g of this.gear) if (g) g.visible = !this.eyes;
    if (dt <= 0) return;
    u.uTime.value = (u.uTime.value + dt) % 1000; u.uFlash.value *= Math.exp(-dt * (frozen ? 5 : 15));
    u.uPower.value += (1 + this.power * (1.1 + 0.25 * Math.sin(this.clock * 9)) - u.uPower.value) * (1 - Math.exp(-dt * 8));
    if (frozen) { this.keepBones(dt * 0.15); return; }
    this.clock += dt;
    const P = this.pose, s = this.src, st = STANCE[this.char], air = this.pos.y > 0.04 || !!this.free;
    this.yaw += wrap(this.yawT - this.yaw) * (1 - Math.exp(-dt * this.turn));
    if (this.fresh) { this.lastPos.copy(this.pos); this.yaw = this.yawT; this.vel.set(0, 0, 0); }

    // ---- world motion drives lean and cloth
    const v = this._v.copy(this.pos).sub(this.lastPos).divideScalar(dt); if (v.lengthSq() > 900) v.set(0, 0, 0);
    this.acc.lerp(this._w.copy(v).sub(this.vel).divideScalar(dt), 1 - Math.exp(-dt * 14)); this.vel.copy(v); this.lastPos.copy(this.pos);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);

    // ---- base pose
    let smear = 0, stance = 0, calm = 0;
    if (s.k === 'loop') { this.t += dt * s.rate; P.clip(s.clip, this.t, true); stance = s.stance; calm = 1; }
    else if (s.k === 'once') { this.t += dt; P.clip(s.clip, lerp(s.from, s.to, ease(s.ease, this.t / s.dur))); }
    else if (s.k === 'gait') this.gaitPose(dt, sy, cy);
    else if (s.k === 'strike') {
      this.t += dt * 60; const T = s.S + s.A + s.R, dur = this.lib.dur(s.clip);
      P.thrown(s.clip, (lead) => strikeTime(this.t + (this.t < s.S + s.A ? lead : lead * 0.4), s.S, s.A, s.R, s.at * dur, dur));
      const o = s.o, w = clamp((this.t - s.S * 0.45) / (s.S * 0.55 + s.A), 0, 1), out = 1 - ease('io', clamp((this.t - s.S - s.A) / s.R, 0, 1)), k = this.t / T;
      const pl = P.place;
      if (o.hop) pl.y = o.hop * Math.sin(Math.PI * clamp((this.t - s.S * 0.35) / (s.S * 0.65 + s.A + s.R * 0.45), 0, 1));
      if (o.spin) pl.spin = o.spin * ease('io', w); if (o.flip) pl.flip = o.flip * ease('io', w);
      pl.z = (o.lunge ?? 0.07) * (this.t < s.S ? -0.5 * Math.sin(Math.PI * clamp(this.t / (s.S * 0.8), 0, 1)) + ease('in', this.t / s.S) : out);
      if (o.add) P.add(o.add, ease('in', this.t / s.S) * out);
      if (k < 0.96 && this.t > s.S * 0.55 && this.t < s.S + s.A + 2) smear = o.smear ?? 1;
    } else { this.t += dt * 60; P.keys(s.keys, this.t); smear = s.o.smear ?? 0.9; }

    // ---- layers
    this.stanceK += (stance - this.stanceK) * (1 - Math.exp(-dt * 9));
    const t = this.clock, br = Math.sin(t * st.breathHz * Math.PI * 2), sk = this.stanceK;
    if (sk > 0.01) { P.add(st.add, sk); }
    const b = st.breath * (calm ? 1 : 0.4) * (1 + this.power * 0.6);
    P.rot('spine_02', -br * b * 0.5, 0, Math.sin(t * 0.9) * st.sway * 0.4 * calm); P.rot('spine_03', -br * b * 0.7, Math.sin(t * 0.63) * st.sway * calm, 0);
    P.rot('clavicle_l', 0, 0, br * b * 0.8); P.rot('clavicle_r', 0, 0, -br * b * 0.8);
    P.rot('Head', br * b * 0.5 - 1.5 * Math.sin(t * 0.7) * calm, Math.sin(t * 0.47) * 3 * calm, 0);
    const pi = this.pitch.step(0, dt), ro = this.roll.step(0, dt), tw = this.twist.step(0, dt), hp = this.headP.step(0, dt), hr = this.headR.step(0, dt);
    for (const n of ['spine_01', 'spine_02', 'spine_03']) P.rot(n, clamp(pi, -48, 48) * 0.36, clamp(tw, -40, 40) * 0.33, clamp(ro, -40, 40) * 0.33);
    P.rot('neck_01', clamp(hp, -40, 40) * 0.4, 0, clamp(hr, -35, 35) * 0.4); P.rot('Head', clamp(hp, -40, 40) * 0.6, 0, clamp(hr, -35, 35) * 0.6);
    P.rot('upperarm_l', -pi * 0.5, 0, pi * 0.35); P.rot('upperarm_r', -pi * 0.5, 0, -pi * 0.35);
    // weight: lean into acceleration, away from braking
    const af = this.acc.x * sy + this.acc.z * cy, as = this.acc.x * cy - this.acc.z * sy, g = air ? 0 : 1;
    const lf = this.leanF.step(clamp(af * 0.42, -11, 13) * g, dt), ls = this.leanS.step(clamp(-as * 0.42, -11, 11) * g, dt);
    if (!this.free) { P.rot('pelvis', lf * 0.7, 0, ls * 0.8); P.rot('spine_02', lf * 0.5, 0, ls * 0.4); }
    // eyes on the opponent
    let ly = 0, lx = 0;
    if (this.look && !this.free) {
      const dx = this.look.x - this.pos.x, dz = this.look.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.3) { ly = clamp(wrap(Math.atan2(dx, dz) - this.yaw) * 57.3, -70, 70); lx = clamp(-Math.atan2(this.look.y - this.pos.y - 1.55, d) * 57.3, -30, 30); if (Math.abs(ly) >= 70) ly = 0; }
    }
    const lk = (1 - Math.exp(-dt * 9)); this.lookY += (ly - this.lookY) * lk; this.lookX += (lx - this.lookX) * lk;
    const hk = s.k === 'loop' || s.k === 'gait' ? 1 : 0.35;
    P.rot('spine_03', 0, this.lookY * 0.2 * hk, 0); P.rot('neck_01', this.lookX * 0.4 * hk, this.lookY * 0.3 * hk, 0); P.rot('Head', this.lookX * 0.5 * hk, this.lookY * 0.4 * hk, 0);
    if (floats(this.char) && !this.free) P.place.y += (0.13 + 0.035 * Math.sin(t * 1.9)) * (air ? 0.4 : 1);

    this.eyeK += ((this.eyes && this.guard && (s.k === 'loop' || s.k === 'gait') && !air ? 1 : 0) - this.eyeK) * (1 - Math.exp(-dt * 10));
    if (this.fresh) P.snap();
    if (this.char === 6) P.hold('sword_idle', 'r');
    P.solve(dt, this.free);
    if (!air && !floats(this.char)) {
      const bounce = st.bounce * (0.5 - 0.5 * Math.cos(t * st.bounceHz * Math.PI * 2)) * sk;
      P.crouch(clamp(st.sink * sk + bounce + this.dip.step(0, dt), -0.03, 0.34));
    } else this.dip.step(0, dt);
    const r = this.reachTo;
    if (r) {
      this._w.copy(r.at).sub(this.pos).applyAxisAngle(UP, -this.yaw).divideScalar(this.scale);
      const side = r.limb.slice(-1); P.reach('upperarm_' + side, 'lowerarm_' + side, r.limb, this._w, r.w);
    }
    if (this.eyeK > 0.01) for (const side of ['l', 'r'] as const) { // seen from inside, the fists ride up into a loose guard
      const m = side === 'l' ? 1 : -1, w = Math.sin(this.phase * Math.PI * 2 + (m > 0 ? 0 : Math.PI)) * Math.min(1, this.vel.length() / 6);
      P.joint('Head', this._w); this._w.set(this._w.x + m * (0.165 + br * 0.004), this._w.y - 0.165 + br * 0.008 + w * 0.035 + (m > 0 ? 0.01 : 0), this._w.z + 0.42 + w * 0.05 + (m > 0 ? 0.09 : 0));
      P.reach('upperarm_' + side, 'lowerarm_' + side, 'hand_' + side, this._w, this.eyeK);
    }
    P.write();
    this.root.quaternion.setFromAxisAngle(UP, this.yaw);

    // ---- cloth: a weight on a string behind the hips
    this.joint('pelvis', this._w);
    if (this.fresh) { this.hip.copy(this._w); this.cloth.copy(this._w); this.clothV.set(0, 0, 0); this.warm = false; }
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.clothV.addScaledVector(this._v.copy(this._w).sub(this.cloth), 95 * h).multiplyScalar(Math.exp(-h * 7.5)); this.cloth.addScaledVector(this.clothV, h);
    }
    const spinV = Math.abs(wrap(this.yawT - this.yaw)) + (P.place.spin ? 0.6 : 0);
    u.uCloth.value.copy(this.cloth).sub(this._w).multiplyScalar(1.05).clampLength(0, 0.3).applyAxisAngle(UP, -this.yaw).divideScalar(this.scale);
    u.uWind.value = 0.018 + clamp(this.vel.length() * 0.006 + spinV * 0.05, 0, 0.075) + this.power * 0.02;
    this.smearT += (smear - this.smearT) * (1 - Math.exp(-dt * 40)); u.uSmear.value = this.smearT;
    u.uCarry.value.copy(this.vel).multiplyScalar(s.k === 'once' ? 0 : 0.03).applyAxisAngle(UP, -this.yaw).divideScalar(this.scale);
    this.keepBones(dt); this.fresh = false;
  }

  private gaitPose(dt: number, sy: number, cy: number) {
    const f = this.gx * sy + this.gz * cy, r = this.gx * cy - this.gz * sy, sp = Math.hypot(f, r);
    // legs point along the travel direction (within 90 degrees); backwards travel runs the cycle in reverse
    let a = sp > 0.1 ? Math.atan2(r, f) : 0, dir = 1;
    if (Math.abs(a) > 1.75) { a = wrap(a + Math.PI); dir = -1; }
    this.legYaw += wrap(a - this.legYaw) * (1 - Math.exp(-dt * 12));
    const w = GAIT.walk * this.scale, j = GAIT.jog * this.scale, R = GAIT.run * this.scale;
    const lo = sp < j, k = lo ? clamp((sp - w * 1.25) / (j - w * 1.25), 0, 1) : clamp((sp - j) / (R * 1.25 - j), 0, 1);
    const A = lo ? 'walk' : 'jog', B = lo ? 'jog' : 'run';
    const stride = lerp((lo ? w : j) * this.lib.dur(A), (lo ? j : R) * this.lib.dur(B), k);
    // past a full run the stride lengthens instead of the legs whirring
    const over = Math.max(0, sp / R - 1), rate = clamp((sp / stride) * (1 + 0.38 * over) / (1 + over), 0.5, 2.5);
    this.phase = (this.phase + dir * dt * rate + 1) % 1;
    this.pose.pair(A, B, ease('io', k), this.phase);
    const d = this.legYaw * 57.3, P = this.pose;
    P.rot('pelvis', 0, d, 0); P.rot('spine_01', 0, -d * 0.4, 0); P.rot('spine_02', 0, -d * 0.35, 0); P.rot('spine_03', 0, -d * 0.25, 0);
    if (over > 0 && dir > 0) { const o = Math.min(1.5, over); P.add({ pelvis: [7, 0, 0], spine_01: [5, 0, 0], spine_02: [4, 0, 0], Head: [-9, 0, 0], lowerarm_l: [10, 0, 0], lowerarm_r: [10, 0, 0] }, o); P.place.y += 0.05 * o * Math.abs(Math.sin(this.phase * Math.PI * 2)); }
    if (this.char === 1) P.add({ spine_02: [6, 0, 0], upperarm_l: [0, 0, -10], upperarm_r: [0, 0, 10] }, 1);
    if (this.char === 4) P.add({ spine_01: [-5, 0, 0], spine_02: [-3, 0, 0], Head: [5, 0, 0], upperarm_l: [0, 0, -9], upperarm_r: [0, 0, 9] }, 1);
    if (this.char === 5) P.add({ spine_01: [6, 0, 0], Head: [-6, 0, 0], upperarm_l: [14, 0, -8], upperarm_r: [14, 0, 8] }, Math.min(1.4, sp / 5));
    if (this.char === 6) P.add({ spine_01: [5, 0, 0], Head: [-5, 0, 0], upperarm_r: [-6, 0, 10], lowerarm_r: [-8, 0, 0] }, Math.min(1.2, sp / 5));
    if (this.char === 7) P.add({ spine_01: [-4, 0, 0], Head: [4, 0, 0], upperarm_l: [0, 0, -10], upperarm_r: [0, 0, 10] }, 1);
    if (this.char === 9) P.add({ spine_01: [9, 0, 0], Head: [-8, 0, 0], upperarm_l: [20, 0, -6], upperarm_r: [20, 0, 6] }, Math.min(1.4, sp / 5));
    if (this.char === 10) P.add({ spine_01: [6, 0, 0], Head: [-4, 0, 0], upperarm_l: [0, 0, -20], upperarm_r: [0, 0, 20] }, 1);
    if (this.char === 2) P.add({ spine_01: [5, 0, 0], upperarm_l: [0, 0, -12], upperarm_r: [0, 0, 12] }, 1);
  }

  /** Debug stepping skips rendering, which is what normally refreshes these. */
  refreshBones() { this.root.updateMatrixWorld(true); this.body?.skeleton.update(); }

  /** Bone matrices from a moment ago; the shader stretches fast limbs back toward them. */
  private keepBones(dt: number) {
    const sk = this.body?.skeleton; if (!sk || !sk.boneTexture) return;
    const m = sk.boneMatrices as Float32Array;
    if (!this.prevM || this.prevM.length !== m.length) {
      this.prevM = new Float32Array(m); const w = sk.boneTexture.image.width as number;
      this.u.uPrev.value = new THREE.DataTexture(this.prevM as Float32Array<ArrayBuffer>, w, w, THREE.RGBAFormat, THREE.FloatType);
    }
    if (!this.warm) { this.prevM.set(m); this.warm = true; }
    else { const k = 1 - Math.exp(-dt / 0.03); for (let i = 0; i < m.length; i++) this.prevM[i] += (m[i] - this.prevM[i]) * k; }
    this.u.uPrev.value!.needsUpdate = true;
  }
}

// -------------------------------------------------------------------- loading
const BASE = import.meta.env.BASE_URL;
export const CHAR_FILES = ['rook', 'cable', 'blastforge', 'cipher', 'bloodking', 'voltstrike', 'halfsword', 'coldforge', 'epochus', 'lavaeyes', 'skullbash', 'shipking', 'wockee', 'cassian', 'silhouette', 'widow', 'vex', 'gunner', 'echo', 'marcus', 'reflect', 'gravity', 'voidbane', 'spinover', 'og', 'au', 'sup', 'f88', 'f666', 'robo', 'prime', 'weak', 'atomic', 'oblivion', 'ante', 'farid', 'architect', 'prism'];

export class FighterAssets {
  lib!: PoseLib;
  private full: (THREE.Object3D | null)[] = CHAR_FILES.map(() => null);
  private lite: (THREE.Object3D | null)[] = CHAR_FILES.map(() => null);
  constructor(private phone: boolean, private aniso: number) {}

  async load(onProgress?: (loaded: number, total: number) => void) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    // decode embedded textures as plain images: strict hosts refuse to fetch() blob URLs
    loader.register((parser) => { (parser as unknown as { textureLoader: THREE.Loader }).textureLoader = new THREE.TextureLoader(); return { name: 'plain-images' }; });
    const tag = this.phone ? '-lite' : '';
    const urls = [...CHAR_FILES.map((n) => `${BASE}assets/chars/${n}${tag}.glb`), `${BASE}assets/anim/clips.glb`], got = urls.map(() => 0), size = urls.map(() => 0);
    const report = () => { const known = size.filter(Boolean).length; const tot = size.reduce((a, b) => a + b, 0); if (known) onProgress?.(got.reduce((a, b) => a + b, 0), (tot / known) * urls.length); };
    const res = await Promise.all(urls.map((u, i) => loader.loadAsync(u, (e) => { got[i] = e.loaded; size[i] = e.total || e.loaded * 1.5; report(); })));
    const dst = this.phone ? this.lite : this.full;
    CHAR_FILES.forEach((_, i) => { dst[i] = this.prep(res[i].scene); });
    this.lib = new PoseLib(res[0].scene, res[CHAR_FILES.length].animations);
    // the light bodies for crowds arrive quietly after the first screen is up
    if (!this.phone) void Promise.all(CHAR_FILES.map((n, i) => loader.loadAsync(`${BASE}assets/chars/${n}-lite.glb`).then((g) => { this.lite[i] = this.prep(g.scene); }))).catch(() => {});
  }
  private prep(o: THREE.Object3D) {
    o.traverse((n) => { const m = (n as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!m) return; for (const t of [m.map, m.normalMap, m.roughnessMap, m.emissiveMap]) if (t) t.anisotropy = this.aniso; });
    return o;
  }
  make(char: CharId, alt = false, lite = false): Fighter {
    const useLite = (lite && !!this.lite[char]) || !this.full[char], src = useLite ? this.lite[char] : this.full[char];
    return new Fighter(char, this.lib, cloneSkinned(src!), alt, useLite);
  }
}
