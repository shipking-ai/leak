// Real rigged fighters: Quaternius Universal Base Characters (CC0) recolored and dressed with
// bone-attached accessories, animated by clips from Universal Animation Library 1 + 2 (CC0).
// A per-fighter animation state machine cross-fades clips and syncs attacks to the sim hit timings.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MatchState, FighterState } from '../sim';
import { MOVES, moveTotal, MoveId } from './moves';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface PlayOpts { fade?: number; once?: boolean; timeScale?: number; startAt?: number; key?: string; restart?: boolean; }

// Ground speed (metres per second) each locomotion clip covers at timeScale 1 and root scale 1.
// Measured from the foot travel in the clips, so timeScale = speed / (native * rootScale) keeps feet planted.
const GAIT = { walk: 0.95, jog: 2.49, run: 3.21 };
// Fraction of each attack clip where the fist / foot reaches the target. The clip is started early so this
// peak lands on the sim's hit timing.
const CONTACT: Record<MoveId, number> = { light1: 0.35, light2: 0.36, light3: 0.64, heavy: 0.39 };

const _q = new THREE.Quaternion();
const AX_X = new THREE.Vector3(1, 0, 0), AX_Y = new THREE.Vector3(0, 1, 0), AX_Z = new THREE.Vector3(0, 0, 1);
const SWAY_BONES = ['spine_02', 'spine_03', 'Head', 'upperarm_l', 'upperarm_r'] as const;

// Additive action-layer poses (degrees around character axes: +X = character left, +Y = up, +Z = forward).
// The clip supplies the body motion; this layer makes each fighter's move read differently: a coiled
// anticipation, a fast release on the exact active tick, then a follow-through and a return to guard.
type Pose = Partial<Record<string, [number, number, number]>>;
const POSE_KEYS = [
  'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
  'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r',
  'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r',
];
interface MovePoseSet { wind: Pose; hit: Pose; follow: Pose; }
const DEG = Math.PI / 180;

// ---- ROOK: sharp jabs and crosses, spinning lunge hook, two-hand tendril launcher ----
const ROOK_MOVES: Record<MoveId, MovePoseSet> = {
  light1: {
    wind: { spine_01: [4, 8, 0], spine_02: [5, 11, 0], spine_03: [4, 11, 0], Head: [0, -14, 0], upperarm_l: [20, 0, 8], lowerarm_l: [-65, 0, 0], upperarm_r: [-25, 0, -10], lowerarm_r: [-75, 0, 0], thigh_l: [-8, 0, 0], calf_l: [10, 0, 0], thigh_r: [6, 0, 0] },
    hit: { spine_01: [10, -8, 0], spine_02: [10, -11, 0], spine_03: [8, -11, 0], Head: [-4, 8, 0], upperarm_l: [-38, 4, -6], lowerarm_l: [15, 0, 0], upperarm_r: [15, 0, 0], lowerarm_r: [-35, 0, 0], thigh_l: [-14, 0, 0], calf_l: [12, 0, 0], thigh_r: [10, 0, 0] },
    follow: { spine_01: [6, -4, 0], spine_02: [6, -6, 0], spine_03: [5, -6, 0], Head: [-2, 4, 0], upperarm_l: [-18, 0, 0], lowerarm_l: [-20, 0, 0], upperarm_r: [5, 0, 0], lowerarm_r: [-45, 0, 0] },
  },
  light2: {
    wind: { spine_01: [4, -10, 0], spine_02: [5, -13, 0], spine_03: [4, -13, 0], Head: [0, 16, 0], upperarm_r: [22, 0, -6], lowerarm_r: [-68, 0, 0], upperarm_l: [-30, 0, 10], lowerarm_l: [-78, 0, 0], thigh_r: [-8, 0, 0], calf_r: [10, 0, 0], thigh_l: [6, 0, 0] },
    hit: { spine_01: [10, 10, 0], spine_02: [10, 13, 0], spine_03: [8, 13, 0], Head: [-4, -8, 0], upperarm_r: [-40, 0, 10], lowerarm_r: [15, 0, 0], upperarm_l: [18, 0, 0], lowerarm_l: [-35, 0, 0], thigh_r: [-14, 0, 0], calf_r: [12, 0, 0], thigh_l: [10, 0, 0] },
    follow: { spine_01: [6, 5, 0], spine_02: [6, 7, 0], spine_03: [5, 7, 0], Head: [-2, -4, 0], upperarm_r: [-20, 0, 5], lowerarm_r: [-20, 0, 0], upperarm_l: [5, 0, 0], lowerarm_l: [-45, 0, 0] },
  },
  light3: {
    wind: { spine_01: [-8, -14, 0], spine_02: [-8, -18, 0], spine_03: [-6, -18, 0], Head: [4, 22, 0], upperarm_r: [10, 0, -35], lowerarm_r: [-55, 0, 0], upperarm_l: [-30, 0, 12], lowerarm_l: [-70, 0, 0], thigh_r: [-12, 0, 0], calf_r: [20, 0, 0], thigh_l: [10, 0, 0] },
    hit: { spine_01: [12, 18, 0], spine_02: [12, 24, 0], spine_03: [10, 24, 0], Head: [-6, -18, 0], upperarm_r: [-42, 0, 28], lowerarm_r: [-15, 0, 0], upperarm_l: [20, 0, 0], lowerarm_l: [-30, 0, 0], thigh_l: [-28, 0, 0], calf_l: [30, 0, 0], thigh_r: [18, 0, 0] },
    follow: { spine_01: [8, 12, 0], spine_02: [8, 15, 0], spine_03: [6, 15, 0], Head: [-4, -10, 0], upperarm_r: [-20, 0, 15], lowerarm_r: [-20, 0, 0], upperarm_l: [10, 0, 0], lowerarm_l: [-45, 0, 0], thigh_l: [-16, 0, 0], calf_l: [18, 0, 0], thigh_r: [10, 0, 0] },
  },
  heavy: {
    wind: { spine_01: [-12, 8, 0], spine_02: [-12, 10, 0], spine_03: [-8, 10, 0], Head: [8, -14, 0], upperarm_l: [28, 0, 12], lowerarm_l: [-50, 0, 0], upperarm_r: [28, 0, -12], lowerarm_r: [-50, 0, 0], thigh_l: [-20, 0, 0], calf_l: [34, 0, 0], thigh_r: [-20, 0, 0], calf_r: [34, 0, 0] },
    hit: { spine_01: [14, -4, 0], spine_02: [14, -6, 0], spine_03: [10, -6, 0], Head: [-10, 6, 0], upperarm_l: [-52, 0, -6], lowerarm_l: [8, 0, 0], upperarm_r: [-52, 0, 6], lowerarm_r: [8, 0, 0], thigh_l: [-10, 0, 0], calf_l: [10, 0, 0], thigh_r: [-10, 0, 0], calf_r: [10, 0, 0] },
    follow: { spine_01: [8, -2, 0], spine_02: [8, -3, 0], spine_03: [6, -3, 0], Head: [-6, 2, 0], upperarm_l: [-30, 0, -4], lowerarm_l: [-10, 0, 0], upperarm_r: [-30, 0, 4], lowerarm_r: [-10, 0, 0], thigh_l: [-6, 0, 0], calf_l: [8, 0, 0], thigh_r: [-6, 0, 0], calf_r: [8, 0, 0] },
  },
};

// ---- CABLE: heavy hook, rising body blow, two-arm shoulder charge, overhead ground slam ----
const CABLE_MOVES: Record<MoveId, MovePoseSet> = {
  light1: {
    wind: { spine_01: [-5, 12, 0], spine_02: [-6, 16, 0], spine_03: [-4, 16, 0], Head: [2, -18, 0], upperarm_l: [12, 0, 30], lowerarm_l: [-55, 0, 0], upperarm_r: [-25, 0, -10], lowerarm_r: [-70, 0, 0], thigh_l: [-10, 0, 0], calf_l: [18, 0, 0], thigh_r: [-10, 0, 0], calf_r: [18, 0, 0] },
    hit: { spine_01: [12, -12, 0], spine_02: [12, -16, 0], spine_03: [10, -16, 0], Head: [-4, 12, 0], upperarm_l: [-40, 0, -25], lowerarm_l: [-18, 0, 0], upperarm_r: [15, 0, 0], lowerarm_r: [-40, 0, 0], thigh_l: [-18, 0, 0], calf_l: [22, 0, 0], thigh_r: [12, 0, 0] },
    follow: { spine_01: [7, -8, 0], spine_02: [7, -10, 0], spine_03: [6, -10, 0], Head: [-2, 6, 0], upperarm_l: [-22, 0, -12], lowerarm_l: [-22, 0, 0], upperarm_r: [5, 0, 0], lowerarm_r: [-50, 0, 0], thigh_l: [-10, 0, 0], calf_l: [14, 0, 0], thigh_r: [8, 0, 0] },
  },
  light2: {
    wind: { spine_01: [10, -10, 0], spine_02: [10, -12, 0], spine_03: [8, -12, 0], Head: [-2, 14, 0], upperarm_r: [18, 0, -20], lowerarm_r: [-50, 0, 0], upperarm_l: [-30, 0, 10], lowerarm_l: [-70, 0, 0], thigh_l: [-18, 0, 0], calf_l: [28, 0, 0], thigh_r: [-18, 0, 0], calf_r: [28, 0, 0] },
    hit: { spine_01: [-4, 10, 0], spine_02: [-5, 12, 0], spine_03: [-4, 12, 0], Head: [-6, -8, 0], upperarm_r: [-68, 0, 12], lowerarm_r: [-42, 0, 0], upperarm_l: [12, 0, 0], lowerarm_l: [-45, 0, 0], thigh_l: [-8, 0, 0], calf_l: [12, 0, 0], thigh_r: [-8, 0, 0], calf_r: [12, 0, 0] },
    follow: { spine_01: [-1, 6, 0], spine_02: [-1, 7, 0], spine_03: [-1, 7, 0], Head: [-3, -4, 0], upperarm_r: [-40, 0, 8], lowerarm_r: [-50, 0, 0], upperarm_l: [5, 0, 0], lowerarm_l: [-55, 0, 0], thigh_l: [-4, 0, 0], calf_l: [8, 0, 0], thigh_r: [-4, 0, 0], calf_r: [8, 0, 0] },
  },
  light3: {
    wind: { spine_01: [10, -8, 0], spine_02: [10, -10, 0], spine_03: [8, -10, 0], Head: [-4, 12, 0], upperarm_l: [18, 0, 26], lowerarm_l: [-55, 0, 0], upperarm_r: [18, 0, -26], lowerarm_r: [-55, 0, 0], thigh_l: [-26, 0, 0], calf_l: [40, 0, 0], thigh_r: [-26, 0, 0], calf_r: [40, 0, 0] },
    hit: { spine_01: [22, 6, 0], spine_02: [18, 8, 0], spine_03: [12, 8, 0], Head: [-10, -8, 0], upperarm_l: [-38, 0, -12], lowerarm_l: [-10, 0, 0], upperarm_r: [-38, 0, 12], lowerarm_r: [-10, 0, 0], thigh_l: [-30, 0, 0], calf_l: [42, 0, 0], thigh_r: [-30, 0, 0], calf_r: [42, 0, 0] },
    follow: { spine_01: [12, 3, 0], spine_02: [10, 4, 0], spine_03: [7, 4, 0], Head: [-6, -4, 0], upperarm_l: [-20, 0, -6], lowerarm_l: [-15, 0, 0], upperarm_r: [-20, 0, 6], lowerarm_r: [-15, 0, 0], thigh_l: [-18, 0, 0], calf_l: [28, 0, 0], thigh_r: [-18, 0, 0], calf_r: [28, 0, 0] },
  },
  heavy: {
    wind: { spine_01: [-14, 0, 0], spine_02: [-14, 0, 0], spine_03: [-10, 0, 0], Head: [10, 0, 0], upperarm_l: [-95, 0, 10], lowerarm_l: [-25, 0, 0], upperarm_r: [-95, 0, -10], lowerarm_r: [-25, 0, 0], thigh_l: [-22, 0, 0], calf_l: [36, 0, 0], thigh_r: [-22, 0, 0], calf_r: [36, 0, 0] },
    hit: { spine_01: [24, 0, 0], spine_02: [22, 0, 0], spine_03: [16, 0, 0], Head: [-14, 0, 0], upperarm_l: [-8, 0, -8], lowerarm_l: [8, 0, 0], upperarm_r: [-8, 0, 8], lowerarm_r: [8, 0, 0], thigh_l: [-28, 0, 0], calf_l: [42, 0, 0], thigh_r: [-28, 0, 0], calf_r: [42, 0, 0] },
    follow: { spine_01: [14, 0, 0], spine_02: [13, 0, 0], spine_03: [9, 0, 0], Head: [-8, 0, 0], upperarm_l: [5, 0, -6], lowerarm_l: [-10, 0, 0], upperarm_r: [5, 0, 6], lowerarm_r: [-10, 0, 0], thigh_l: [-18, 0, 0], calf_l: [26, 0, 0], thigh_r: [-18, 0, 0], calf_r: [26, 0, 0] },
  },
};
const MOVE_POSES: [Record<MoveId, MovePoseSet>, Record<MoveId, MovePoseSet>] = [ROOK_MOVES, CABLE_MOVES];
const EMPTY_POSE: Pose = {};

const DASH_POSES: [Pose, Pose] = [
  { spine_01: [22, 0, 0], spine_02: [18, 0, 0], spine_03: [14, 0, 0], Head: [-18, 0, 0], upperarm_l: [25, 0, 18], lowerarm_l: [15, 0, 0], upperarm_r: [25, 0, -18], lowerarm_r: [15, 0, 0], thigh_l: [-35, 0, 0], calf_l: [40, 0, 0], thigh_r: [25, 0, 0], calf_r: [15, 0, 0] },
  { spine_01: [14, 0, 0], spine_02: [12, 0, 0], spine_03: [10, 0, 0], Head: [-12, 0, 0], upperarm_l: [-20, 0, 10], lowerarm_l: [-60, 0, 0], upperarm_r: [-28, 0, 10], lowerarm_r: [-60, 0, 0], thigh_l: [-25, 0, 0], calf_l: [30, 0, 0], thigh_r: [18, 0, 0] },
];

interface SpecialSet { charge: Pose; burst: Pose; hold: Pose; }
const SPECIAL_POSES: [{ awaken: SpecialSet; breaker: SpecialSet }, { awaken: SpecialSet; breaker: SpecialSet }] = [
  {
    awaken: {
      charge: { spine_01: [16, 0, 0], spine_02: [12, 0, 0], Head: [8, 0, 0], upperarm_l: [-25, 0, -20], lowerarm_l: [-95, 0, 0], upperarm_r: [-25, 0, 20], lowerarm_r: [-95, 0, 0], thigh_l: [-18, 0, 0], calf_l: [28, 0, 0], thigh_r: [-18, 0, 0], calf_r: [28, 0, 0] },
      burst: { spine_01: [-14, 0, 0], spine_02: [-10, 0, 0], Head: [-10, 0, 0], upperarm_l: [-15, 0, 55], lowerarm_l: [-10, 0, 0], upperarm_r: [-15, 0, -55], lowerarm_r: [-10, 0, 0], thigh_l: [-8, 0, 0], calf_l: [10, 0, 0], thigh_r: [-8, 0, 0], calf_r: [10, 0, 0] },
      hold: { spine_01: [-6, 0, 0], upperarm_l: [-5, 0, 30], lowerarm_l: [-15, 0, 0], upperarm_r: [-5, 0, -30], lowerarm_r: [-15, 0, 0] },
    },
    breaker: {
      charge: { spine_01: [8, 14, 0], spine_02: [6, 10, 0], upperarm_l: [-20, 0, -25], lowerarm_l: [-90, 0, 0], upperarm_r: [-20, 0, 25], lowerarm_r: [-90, 0, 0], thigh_l: [-12, 0, 0], calf_l: [20, 0, 0], thigh_r: [-12, 0, 0], calf_r: [20, 0, 0] },
      burst: { spine_01: [-6, -30, 0], spine_02: [-4, -24, 0], Head: [0, 22, 0], upperarm_l: [-10, 0, 60], lowerarm_l: [-5, 0, 0], upperarm_r: [-10, 0, -60], lowerarm_r: [-5, 0, 0], thigh_l: [-6, 0, 0], calf_l: [8, 0, 0], thigh_r: [-6, 0, 0], calf_r: [8, 0, 0] },
      hold: { spine_01: [0, -10, 0], upperarm_l: [0, 0, 35], upperarm_r: [0, 0, -35], lowerarm_l: [-10, 0, 0], lowerarm_r: [-10, 0, 0] },
    },
  },
  {
    awaken: {
      charge: { spine_01: [10, 0, 0], Head: [8, 0, 0], upperarm_l: [-85, 0, 15], lowerarm_l: [-20, 0, 0], upperarm_r: [-85, 0, -15], lowerarm_r: [-20, 0, 0], thigh_l: [-14, 0, 0], calf_l: [22, 0, 0], thigh_r: [-14, 0, 0], calf_r: [22, 0, 0] },
      burst: { spine_01: [28, 0, 0], spine_02: [16, 0, 0], Head: [-10, 0, 0], upperarm_l: [10, 0, 35], lowerarm_l: [-15, 0, 0], upperarm_r: [10, 0, -35], lowerarm_r: [-15, 0, 0], thigh_l: [-24, 0, 0], calf_l: [36, 0, 0], thigh_r: [-24, 0, 0], calf_r: [36, 0, 0] },
      hold: { spine_01: [10, 0, 0], upperarm_l: [5, 0, 18], lowerarm_l: [-30, 0, 0], upperarm_r: [5, 0, -18], lowerarm_r: [-30, 0, 0], thigh_l: [-10, 0, 0], calf_l: [16, 0, 0], thigh_r: [-10, 0, 0], calf_r: [16, 0, 0] },
    },
    breaker: {
      charge: { spine_01: [14, 0, 0], Head: [-4, 0, 0], upperarm_l: [20, 0, 20], lowerarm_l: [-50, 0, 0], upperarm_r: [20, 0, -20], lowerarm_r: [-50, 0, 0], thigh_l: [-20, 0, 0], calf_l: [32, 0, 0], thigh_r: [-20, 0, 0], calf_r: [32, 0, 0] },
      burst: { spine_01: [-10, 0, 0], Head: [-8, 0, 0], upperarm_l: [-25, 0, 55], lowerarm_l: [-5, 0, 0], upperarm_r: [-25, 0, -55], lowerarm_r: [-5, 0, 0], thigh_l: [-6, 0, 0], calf_l: [8, 0, 0], thigh_r: [-6, 0, 0], calf_r: [8, 0, 0] },
      hold: { spine_01: [-4, 0, 0], upperarm_l: [-10, 0, 32], lowerarm_l: [-10, 0, 0], upperarm_r: [-10, 0, -32], lowerarm_r: [-10, 0, 0], thigh_l: [-4, 0, 0], calf_l: [6, 0, 0], thigh_r: [-4, 0, 0], calf_r: [6, 0, 0] },
    },
  },
];

const HIT_POSES: [Record<MoveId, Pose>, Record<MoveId, Pose>] = [
  {
    light1: { spine_01: [-8, 0, 4], spine_02: [-10, 0, 0], spine_03: [-8, 0, 0], Head: [12, 0, -4], upperarm_l: [-12, 0, 14], lowerarm_l: [-35, 0, 0], upperarm_r: [-12, 0, -14], lowerarm_r: [-35, 0, 0] },
    light2: { spine_01: [-12, 6, 0], spine_02: [-14, 10, 0], spine_03: [-10, 12, 0], Head: [14, -12, 0], upperarm_l: [-16, 0, 20], lowerarm_l: [-30, 0, 0], upperarm_r: [-8, 0, -14], lowerarm_r: [-45, 0, 0], thigh_r: [10, 0, 0] },
    light3: { spine_01: [-20, -8, 0], spine_02: [-24, -12, 0], spine_03: [-18, -14, 0], Head: [18, 12, 0], upperarm_l: [-25, 0, 30], lowerarm_l: [-30, 0, 0], upperarm_r: [-18, 0, -26], lowerarm_r: [-30, 0, 0], thigh_l: [-12, 0, 0], calf_l: [18, 0, 0], thigh_r: [22, 0, 0], calf_r: [10, 0, 0] },
    heavy: { spine_01: [-18, 0, 0], spine_02: [-20, 0, 0], Head: [16, 0, 0], upperarm_l: [-20, 0, 26], upperarm_r: [-20, 0, -26] },
  },
  {
    light1: { spine_01: [-10, 0, 5], spine_02: [-12, 0, 0], spine_03: [-9, 0, 0], Head: [14, 0, -5], upperarm_l: [-14, 0, 16], lowerarm_l: [-35, 0, 0], upperarm_r: [-14, 0, -16], lowerarm_r: [-35, 0, 0] },
    light2: { spine_01: [-14, 7, 0], spine_02: [-16, 11, 0], spine_03: [-12, 13, 0], Head: [16, -13, 0], upperarm_l: [-18, 0, 22], lowerarm_l: [-30, 0, 0], upperarm_r: [-9, 0, -16], lowerarm_r: [-45, 0, 0], thigh_r: [12, 0, 0], calf_r: [8, 0, 0] },
    light3: { spine_01: [-24, -9, 0], spine_02: [-28, -13, 0], spine_03: [-21, -15, 0], Head: [21, 13, 0], upperarm_l: [-28, 0, 34], lowerarm_l: [-30, 0, 0], upperarm_r: [-21, 0, -30], lowerarm_r: [-30, 0, 0], thigh_l: [-14, 0, 0], calf_l: [20, 0, 0], thigh_r: [26, 0, 0], calf_r: [12, 0, 0] },
    heavy: { spine_01: [-22, 0, 0], spine_02: [-24, 0, 0], Head: [19, 0, 0], upperarm_l: [-24, 0, 30], upperarm_r: [-24, 0, -30] },
  },
];

class FighterRig {
  root = new THREE.Group();
  clips: Record<string, THREE.AnimationClip>;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction> = {};
  currentKey = ''; currentName = ''; current: THREE.AnimationAction | null = null;
  char: 0 | 1;
  baseEmissive: { m: THREE.MeshStandardMaterial; base: number }[] = [];
  awakenGlow = 0;
  // smooth turning toward the target yaw (never snaps between facings)
  yaw = 0; yawTarget = 0; ragdoll = false;
  // procedural breathing layer on top of the mixer pose for idle / guard states
  sway = 0; swayTarget = 0; clock = 0;
  prevState = ''; prevTicks = 0;
  // additive action-layer state (wind-up / release / follow-through, hit recoil, specials)
  atk: { move: MoveId; ticks: number; startup: number; active: number; recovery: number } | null = null;
  hitAnim: { move: MoveId; ticks: number; stun: number } | null = null;
  special: { kind: 'awaken' | 'breaker'; ticks: number; total: number } | null = null;
  specialT = 0;
  dashTicks = 0;
  hitGlow = 0;
  private mats: { m: THREE.MeshStandardMaterial; col: THREE.Color; inten: number }[] = [];
  private bones = new Map<string, THREE.Object3D>();
  private _pq = new THREE.Quaternion(); private _pm = new THREE.Quaternion(); private _pmi = new THREE.Quaternion();
  private _dm = new THREE.Quaternion(); private _dp = new THREE.Quaternion(); private _qa = new THREE.Quaternion(); private _qb = new THREE.Quaternion();
  private _flashCol = new THREE.Color(1.0, 0.93, 0.88);

  constructor(char: 0 | 1, model: THREE.Object3D, clips: Record<string, THREE.AnimationClip>) {
    this.char = char; this.clips = clips;
    this.root.add(model);
    this.root.scale.setScalar(char === 0 ? 0.94 : 1.12);
    this.root.scale.y = char === 0 ? 1.0 : 1.04;
    this.mixer = new THREE.AnimationMixer(model);
    for (const [name, clip] of Object.entries(clips)) {
      // skip anything that could hold the rest pose
      if (!clip || clip.duration < 0.05 || !clip.tracks.length) continue;
      const a = this.mixer.clipAction(clip);
      a.enabled = true;
      this.actions[name] = a;
    }
    for (const n of [...SWAY_BONES, ...POSE_KEYS]) { const b = model.getObjectByName(n); if (b) this.bones.set(n, b); }
    const seen = new Set<THREE.Material>();
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!m || !m.isMeshStandardMaterial || seen.has(m)) return;
      seen.add(m);
      this.mats.push({ m, col: m.emissive.clone(), inten: m.emissiveIntensity });
      if (m.emissiveIntensity > 0.9) this.baseEmissive.push({ m, base: m.emissiveIntensity });
    });
  }

  faceYaw(target: number) { this.yawTarget = target; }

  play(name: string, o: PlayOpts = {}) {
    const clip = this.clips[name];
    const next = this.actions[name];
    if (!clip || !next) return;
    const key = o.key ?? name;
    const prev = this.current;
    const ts = o.timeScale ?? 1;
    if (this.currentKey === key && !o.restart) {
      if (prev) { prev.timeScale = ts; prev.setEffectiveTimeScale(ts); }
      return;
    }
    const fade = Math.max(0.02, o.fade ?? 0.16);
    const restartingSelf = prev === next;
    next.reset();
    next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, o.once ? 1 : Infinity);
    next.clampWhenFinished = !!o.once;
    next.timeScale = ts;
    next.setEffectiveTimeScale(ts);
    next.setEffectiveWeight(1);
    next.time = clamp(o.startAt ?? 0, 0, Math.max(0, clip.duration - 0.001));
    next.play();
    if (prev && !restartingSelf) {
      next.crossFadeFrom(prev, fade, false);
    } else if (!restartingSelf) {
      next.fadeIn(fade);
    }
    this.currentKey = key; this.currentName = name; this.current = next;
  }

  private applySway(w: number) {
    const t = this.clock;
    const rot = (name: string, ax: THREE.Vector3, ang: number) => {
      const b = this.bones.get(name); if (!b) return;
      _q.setFromAxisAngle(ax, ang * w); b.quaternion.multiply(_q);
    };
    // slow breathing + weight shift + arm float on top of the clip pose
    rot('spine_02', AX_X, Math.sin(t * 1.9) * 0.032);
    rot('spine_02', AX_Z, Math.sin(t * 1.25 + 0.7) * 0.02);
    rot('spine_03', AX_Y, Math.sin(t * 1.05 + 0.4) * 0.04);
    rot('Head', AX_X, Math.sin(t * 1.9 + 0.6) * -0.028);
    rot('Head', AX_Y, Math.sin(t * 0.8) * 0.045);
    rot('upperarm_r', AX_X, Math.sin(t * 1.9 + 0.3) * 0.05);
    rot('upperarm_l', AX_X, Math.sin(t * 1.9 + 0.9) * -0.05);
  }

  // Rotate a bone around a character-space axis (+X left, +Y up, +Z forward), independent of the
  // bone's rest orientation, so additive poses behave the same on every joint.
  private rotBone(name: string, x: number, y: number, z: number) {
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-4) return;
    const b = this.bones.get(name);
    if (!b || !b.parent) return;
    this._dm.setFromAxisAngle(AX_X, x);
    this._dm.multiply(this._qa.setFromAxisAngle(AX_Y, y));
    this._dm.multiply(this._qb.setFromAxisAngle(AX_Z, z));
    b.parent.updateWorldMatrix(true, false);
    b.parent.getWorldQuaternion(this._pq);
    this._pm.copy(this.root.quaternion).invert().multiply(this._pq);
    this._pmi.copy(this._pm).invert();
    this._dp.copy(this._pmi).multiply(this._dm).multiply(this._pm);
    b.quaternion.premultiply(this._dp);
  }

  private applyMix(a: Pose, b: Pose, t: number, k = 1) {
    if (k <= 0.002) return;
    for (const n of POSE_KEYS) {
      const av = a[n], bv = b[n];
      const x = ((av ? av[0] : 0) + ((bv ? bv[0] : 0) - (av ? av[0] : 0)) * t) * k;
      const y = ((av ? av[1] : 0) + ((bv ? bv[1] : 0) - (av ? av[1] : 0)) * t) * k;
      const z = ((av ? av[2] : 0) + ((bv ? bv[2] : 0) - (av ? av[2] : 0)) * t) * k;
      if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 0.02) this.rotBone(n, x * DEG, y * DEG, z * DEG);
    }
  }

  private applyAction() {
    const c = this.char;
    if (this.atk) {
      const { move, ticks, startup, active, recovery } = this.atk;
      const set = MOVE_POSES[c][move];
      if (ticks < startup) {
        const u = clamp(ticks / Math.max(1, startup - 1), 0, 1);
        const e = u * u * (3 - 2 * u);
        this.applyMix(EMPTY_POSE, set.wind, e);
      } else if (ticks < startup + active) {
        const u = clamp((ticks - startup) / Math.max(1, active - 1), 0, 1);
        this.applyMix(set.hit, set.follow, u);
      } else {
        const u = clamp((ticks - startup - active) / Math.max(1, recovery), 0, 1);
        const e = u * u * (3 - 2 * u);
        this.applyMix(set.follow, EMPTY_POSE, e);
      }
    } else if (this.hitAnim) {
      const { move, ticks, stun } = this.hitAnim;
      const dur = Math.max(8, stun);
      const u = clamp(ticks / dur, 0, 1);
      const env = Math.min(1, 0.55 + ticks * 0.25) * Math.pow(1 - u, 1.25) * (0.75 + 0.25 * Math.exp(-u * 9));
      this.applyMix(HIT_POSES[c][move], EMPTY_POSE, 0, env);
    } else if (this.special) {
      const { kind } = this.special;
      const set = SPECIAL_POSES[c][kind];
      // driven by real time (not sim ticks) so the burst pose plays through hitstop with the push
      const u = clamp(this.specialT / 0.6, 0, 1);
      if (u < 0.22) {
        const k = u / 0.22; this.applyMix(EMPTY_POSE, set.charge, k * k * (3 - 2 * k));
      } else if (u < 0.42) {
        const k = (u - 0.22) / 0.2; this.applyMix(set.charge, set.burst, k * k * (3 - 2 * k));
      } else if (u < 0.74) {
        const k = (u - 0.42) / 0.32; this.applyMix(set.burst, set.hold, k);
      } else {
        const k = (u - 0.74) / 0.26; const e = k * k * (3 - 2 * k); this.applyMix(set.hold, EMPTY_POSE, e);
      }
    } else if (this.dashTicks > 0) {
      const k = Math.min(1, this.dashTicks / 3) * (1 - clamp((this.dashTicks - 8) / 8, 0, 1));
      this.applyMix(EMPTY_POSE, DASH_POSES[c], k);
    }
  }

  tick(dt: number) {
    // When the game loop is paused (dt = 0) keep the current pose untouched: re-running the mixer and
    // additive layers with zero delta would stack the same rotations on top of themselves every frame.
    if (dt > 0) {
      this.clock += dt;
      if (this.special) this.specialT += dt; else this.specialT = 0;
      this.mixer.update(dt);
      let d = this.yawTarget - this.yaw;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * (1 - Math.exp(-dt * 14));
      if (!this.ragdoll) {
        this.root.quaternion.setFromAxisAngle(UP, this.yaw);
        this.sway += (this.swayTarget - this.sway) * (1 - Math.exp(-dt * 8));
        if (this.sway > 0.002) this.applySway(this.sway);
        this.applyAction();
      }
    }
    // hit flash: drives every body material briefly toward white on impact
    const glow = this.ragdoll ? 0 : this.hitGlow;
    for (const e of this.mats) {
      const glowMatBase = e.inten > 0.9;
      const base = e.inten * (glowMatBase ? 1 + this.awakenGlow * 0.9 : 1);
      if (glow > 0.002) {
        e.m.emissive.copy(e.col).lerp(this._flashCol, glow * 0.16);
        e.m.emissiveIntensity = base + glow * (glowMatBase ? 0.3 : 0.075);
      } else {
        if (!e.m.emissive.equals(e.col)) e.m.emissive.copy(e.col);
        if (e.m.emissiveIntensity !== base) e.m.emissiveIntensity = base;
      }
    }
  }
}

function attachToBone(root: THREE.Object3D, boneName: string, mesh: THREE.Mesh, worldPos: THREE.Vector3, euler?: THREE.Euler) {
  const bone = root.getObjectByName(boneName);
  if (!bone) return;
  root.add(mesh);
  mesh.position.copy(worldPos);
  if (euler) mesh.rotation.copy(euler);
  root.updateMatrixWorld(true);
  bone.attach(mesh);
}

function std(color: number, rough: number, metal = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, envMapIntensity: 0.7 });
}
function glowMat(color: number, emissive: number, intensity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: intensity, roughness: 0.35, metalness: 0.1, envMapIntensity: 0.6 });
}

function dressRook(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const P = (name: string) => { const b = root.getObjectByName(name); const v = new THREE.Vector3(); if (b) b.getWorldPosition(v); return v; };
  const head = P('Head'), spine = P('spine_03'), pelvis = P('pelvis'), neck = P('neck_01');
  const dark = std(0x15141d, 0.86, 0.02); dark.side = THREE.DoubleSide;
  const cloth = std(0x1b1927, 0.8, 0.03); cloth.side = THREE.DoubleSide;
  const armor = std(0x252233, 0.5, 0.25);
  const violet = glowMat(0x1b0b2e, 0x9a5cff, 2.4);
  // hood: partial sphere with a face opening toward +Z, plus a drooping peak
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.176, 24, 16, Math.PI * 0.5 + 0.66, Math.PI * 2 - 1.32, 0.0, Math.PI * 0.84), dark);
  hood.position.set(head.x, head.y + 0.105, head.z - 0.018); hood.scale.set(1.02, 1.13, 1.08);
  attachToBone(root, 'Head', hood, hood.position.clone());
  const peak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.21, 9), dark);
  peak.position.set(head.x, head.y + 0.205, head.z - 0.115); peak.rotation.x = -0.95;
  attachToBone(root, 'Head', peak, peak.position.clone(), peak.rotation.clone());
  // violet visor slit
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.03, 0.035), violet);
  visor.position.set(head.x, head.y + 0.118, head.z + 0.108);
  attachToBone(root, 'Head', visor, visor.position.clone());
  // hood collar / scarf
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.05, 8, 20), cloth);
  collar.position.set(neck.x, neck.y + 0.035, neck.z - 0.005); collar.rotation.x = Math.PI / 2;
  attachToBone(root, 'neck_01', collar, collar.position.clone(), collar.rotation.clone());
  // chest harness + violet core strip
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.21, 0.235), armor);
  chest.position.set(spine.x, spine.y - 0.035, spine.z - 0.005);
  attachToBone(root, 'spine_03', chest, chest.position.clone());
  const core = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.17, 0.03), violet);
  core.position.set(spine.x + 0.075, spine.y - 0.04, spine.z + 0.118);
  attachToBone(root, 'spine_03', core, core.position.clone());
  const core2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.17, 0.03), violet);
  core2.position.set(spine.x - 0.075, spine.y - 0.04, spine.z + 0.118);
  attachToBone(root, 'spine_03', core2, core2.position.clone());
  // belt + shoulder guards
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.032, 8, 22), violet);
  belt.position.set(pelvis.x, pelvis.y + 0.085, pelvis.z); belt.rotation.x = Math.PI / 2; belt.scale.set(1.0, 0.78, 1.0);
  attachToBone(root, 'pelvis', belt, belt.position.clone(), belt.rotation.clone());
  for (const s of ['l', 'r'] as const) {
    const sh = P('upperarm_' + s);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), armor);
    pad.scale.set(1.16, 0.74, 1.02); pad.position.set(sh.x, sh.y + 0.02, sh.z);
    attachToBone(root, 'upperarm_' + s, pad, pad.position.clone());
  }
}

function dressCable(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const P = (name: string) => { const b = root.getObjectByName(name); const v = new THREE.Vector3(); if (b) b.getWorldPosition(v); return v; };
  const head = P('Head'), spine = P('spine_03'), pelvis = P('pelvis');
  const hardHat = std(0xffb21e, 0.42, 0.08);
  const vest = std(0xff8a1a, 0.68, 0.04); vest.side = THREE.DoubleSide;
  const reflective = new THREE.MeshStandardMaterial({ color: 0xe8eef4, emissive: 0x9fb6c9, emissiveIntensity: 0.28, roughness: 0.3, metalness: 0.55, envMapIntensity: 0.9 });
  const armor = std(0x2a2d36, 0.55, 0.2);
  const rubber = std(0x15171c, 0.8, 0.03);
  const cyan = glowMat(0x0a2233, 0x58c4ff, 2.2);
  // hard hat: dome + brim
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hardHat);
  dome.position.set(head.x, head.y + 0.158, head.z - 0.005); dome.scale.set(0.99, 0.98, 1.1);
  attachToBone(root, 'Head', dome, dome.position.clone());
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.176, 0.032, 22), hardHat);
  brim.position.set(head.x, head.y + 0.162, head.z + 0.022); brim.scale.set(1.0, 1.0, 1.2);
  attachToBone(root, 'Head', brim, brim.position.clone());
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.32), std(0xd98f10, 0.45, 0.08));
  ridge.position.set(head.x, head.y + 0.298, head.z - 0.005);
  attachToBone(root, 'Head', ridge, ridge.position.clone());
  // hi-vis vest shell + reflective bands
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.262, 0.232, 0.52, 18, 1, true), vest);
  shell.position.set(spine.x, spine.y - 0.075, spine.z); shell.scale.set(1.0, 1.0, 0.7);
  attachToBone(root, 'spine_03', shell, shell.position.clone());
  for (const dy of [0.07, -0.15]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.268, 0.268, 0.055, 18, 1, true), reflective);
    band.position.set(spine.x, spine.y - 0.075 + dy, spine.z); band.scale.set(1.0, 1.0, 0.705);
    attachToBone(root, 'spine_03', band, band.position.clone());
  }
  // shoulder pads
  for (const s of ['l', 'r'] as const) {
    const sh = P('upperarm_' + s);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), armor);
    pad.scale.set(1.06, 0.78, 1.04); pad.position.set(sh.x, sh.y + 0.02, sh.z);
    attachToBone(root, 'upperarm_' + s, pad, pad.position.clone());
  }
  // coil of cable over the shoulder with a live blue core
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.052, 9, 24), rubber);
  coil.position.set(spine.x + 0.03, spine.y + 0.19, spine.z - 0.12); coil.rotation.set(1.12, 0.25, 0.35);
  attachToBone(root, 'spine_03', coil, coil.position.clone(), coil.rotation.clone());
  const coilCore = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.019, 8, 24), cyan);
  coilCore.position.set(spine.x + 0.03, spine.y + 0.19, spine.z - 0.12); coilCore.rotation.copy(coil.rotation);
  attachToBone(root, 'spine_03', coilCore, coilCore.position.clone(), coilCore.rotation.clone());
  // tool belt
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.04, 8, 22), armor);
  belt.position.set(pelvis.x, pelvis.y + 0.085, pelvis.z); belt.rotation.x = Math.PI / 2; belt.scale.set(1.02, 0.8, 1.0);
  attachToBone(root, 'pelvis', belt, belt.position.clone(), belt.rotation.clone());
}

export interface RoamView { x: number; z: number; yaw: number; speed: number; moving: boolean; }
export interface StageCtx {
  dt: number; time: number;
  view: MatchState; mode: 'menu' | 'ai' | 'local' | 'online' | 'roam';
  roam?: RoamView | null;
}

export class FighterStage {
  private rigs: [FighterRig, FighterRig] | null = null;
  private qYaw = new THREE.Quaternion(); private qUp = new THREE.Quaternion(); private qOut = new THREE.Quaternion();
  private torso = new THREE.Vector3();
  loaded = false;
  error: string | null = null;

  async load(scene: THREE.Scene) {
    try {
      const loader = new GLTFLoader();
      const [base, clipGltf] = await Promise.all([
        loader.loadAsync('/assets/chars/fighter_base.glb'),
        loader.loadAsync('/assets/anim/clips.glb'),
      ]);
      const cableTex = await new THREE.TextureLoader().loadAsync('/assets/chars/cable.webp');
      cableTex.flipY = false; cableTex.colorSpace = THREE.SRGBColorSpace;
      cableTex.anisotropy = 8;
      const clips: Record<string, THREE.AnimationClip> = {};
      for (const c of clipGltf.animations) clips[c.name] = c;
      const make = (char: 0 | 1): FighterRig => {
        const model = cloneSkinned(base.scene);
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
          const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
          mesh.material = mat;
          const n = (mat.name || '').toLowerCase();
          if (n.includes('superhero')) {
            if (char === 1) { mat.map = cableTex; mat.needsUpdate = true; }
            mat.roughness = 0.6; mat.metalness = 0.05; mat.envMapIntensity = 0.75;
          } else if (n.includes('hair')) {
            mat.color.set(0x1a1822); mat.roughness = 0.75; mat.metalness = 0.0; mat.envMapIntensity = 0.4;
          } else {
            mat.roughness = 0.35; mat.envMapIntensity = 0.8;
          }
        });
        if (char === 0) dressRook(model); else dressCable(model);
        return new FighterRig(char, model, clips);
      };
      this.rigs = [make(0), make(1)];
      for (const rig of this.rigs) scene.add(rig.root);
      this.loaded = true;
    } catch (e) {
      this.error = String((e as Error)?.stack ?? e);
      console.error('fighter stage load failed', e);
    }
  }

  private place(rig: FighterRig, x: number, y: number, z: number, yaw: number) {
    // teleporting between modes snaps the facing; small moves turn smoothly
    if (Math.abs(rig.root.position.x - x) + Math.abs(rig.root.position.z - z) > 2.5) rig.yaw = yaw;
    rig.root.position.set(x, y, z);
    rig.ragdoll = false;
    rig.faceYaw(yaw);
  }

  // stride-matched locomotion: timeScale follows ground speed so the feet stay planted
  private gait(rig: FighterRig, speed: number, scale: number) {
    const w = GAIT.walk * scale, j = GAIT.jog * scale, r = GAIT.run * scale;
    if (speed < w * 1.7) rig.play('walk', { fade: 0.18, timeScale: clamp(speed / w, 0.7, 1.75) });
    else if (speed < j * 1.38) rig.play('jog', { fade: 0.16, timeScale: clamp(speed / j, 0.72, 1.45) });
    else rig.play('run', { fade: 0.14, timeScale: clamp(speed / r, 0.85, 2.25) });
  }

  private fightState(rig: FighterRig, f: FighterState) {
    const clips = rig.clips;
    rig.atk = null; rig.hitAnim = null; rig.special = null; rig.dashTicks = 0; rig.hitGlow = 0;
    // ragdoll: follow the sim ragdoll's pelvis and torso so launches and KOs read like real throws
    if (f.rag) {
      const pel = f.rag.joints.pelvis, ch = f.rag.joints.chest;
      this.torso.set(ch[0] - pel[0], ch[1] - pel[1], ch[2] - pel[2]);
      if (this.torso.lengthSq() < 1e-5) this.torso.set(0, 1, 0); else this.torso.normalize();
      this.qUp.setFromUnitVectors(UP, this.torso);
      this.qYaw.setFromAxisAngle(UP, f.facing * Math.PI * 0.5);
      this.qOut.copy(this.qUp).multiply(this.qYaw);
      rig.ragdoll = true;
      rig.yaw = f.facing * Math.PI * 0.5; rig.yawTarget = rig.yaw;
      rig.root.quaternion.copy(this.qOut);
      const foot = lerp(0.17, 0.95, clamp(this.torso.y, 0, 1));
      rig.root.position.set(pel[0], Math.max(0.03, pel[1] - foot), pel[2]);
      rig.swayTarget = 0;
      if (f.hp <= 0) {
        rig.play('ko', { once: true, timeScale: 1.15, fade: 0.06, key: 'rag:ko' });
      } else {
        rig.play('knockback', { once: true, timeScale: 1.45, fade: 0.06, key: 'rag:kb' });
      }
      rig.prevState = 'ragdoll'; rig.prevTicks = f.stateTicks;
      return;
    }
    rig.ragdoll = false;
    rig.root.position.set(f.x, 0, 0);
    rig.faceYaw(f.facing * Math.PI * 0.5);
    const st = f.state;
    let sway = 0;
    if (st === 'attack' && f.attack) {
      const name = f.attack;
      const mv = MOVES[f.char][name];
      const clip = clips[name];
      const dur = clip?.duration ?? 0.8;
      const totalSec = moveTotal(mv) / 60;
      const startupSec = mv.startup / 60;
      const contactT = CONTACT[name] * dur;
      // fit the clip to the sim move, but keep punches readable (cap the playback speed)
      let ts = Math.min(dur / totalSec, 2.3);
      let startAt = contactT - startupSec * ts;
      if (startAt < 0) {
        // clip would reach its peak before the sim hit: slow it so contact and hit line up
        ts = contactT / Math.max(0.08, startupSec);
        startAt = 0;
      }
      rig.play(name, { once: true, timeScale: ts, startAt, fade: 0.08, key: 'atk:' + name });
      rig.atk = { move: name, ticks: f.attackTicks, startup: mv.startup, active: mv.active, recovery: mv.recovery };
    } else if (st === 'block') {
      rig.play('block', { fade: 0.14, timeScale: 1.0 });
      sway = 1;
    } else if (st === 'dash') {
      // hold the lunge section of the dash clip for the short sim dash
      rig.play('dash', { once: true, timeScale: 1.9, startAt: 0.05, fade: 0.05, key: 'dash' });
      rig.dashTicks = Math.max(1, f.stateTicks);
    } else if (st === 'hit') {
      const hitMove = f.hitMove ?? 'light1';
      // light3 and parry stagger use the full knockback clip; jabs and crosses use the chest recoil
      const clipName = hitMove === 'light3' ? 'knockback' : 'hit';
      const restart = rig.prevState !== 'hit' || f.stateTicks < rig.prevTicks || rig.currentKey !== 'hit:' + clipName;
      const ts = clamp(clips[clipName].duration / Math.max(0.2, f.stun / 60), 1.0, 2.6);
      rig.play(clipName, { once: true, timeScale: ts, fade: 0.05, key: 'hit:' + clipName, restart });
      rig.hitAnim = { move: hitMove, ticks: f.stateTicks, stun: f.stun };
      rig.hitGlow = clamp(1 - f.stateTicks / 6, 0, 1);
    } else if (st === 'awaken') {
      const kind = f.burstKind === 'breaker' ? 'breaker' : 'awaken';
      const key = 'awaken:' + kind;
      const fresh = rig.prevState !== 'awaken' || rig.currentKey !== key;
      rig.play('awaken', { once: true, timeScale: 1.35, fade: 0.08, key, restart: fresh });
      if (fresh) rig.specialT = 0;
      rig.special = { kind, ticks: Math.round(rig.specialT * 60), total: 36 };
    } else if (st === 'getup') {
      rig.play('getup', { once: true, timeScale: 2.4, fade: 0.1, key: 'getup' });
    } else if (st === 'ko') {
      rig.play('ko', { once: true, timeScale: 1.15, fade: 0.06, key: 'ko' });
    } else {
      // idle / locomotion
      const standing = rig.currentKey === 'getup' && rig.current !== null && rig.current.time < clips.getup.duration - 0.12;
      if (standing && rig.current?.isRunning()) {
        // let the stand-up animation finish even after the sim returns to idle
        rig.play('getup', { once: true, timeScale: 2.4, key: 'getup' });
      } else {
        const sp = Math.abs(f.vx);
        const scale = f.char === 0 ? 0.94 : 1.12;
        if (sp > 0.45) {
          this.gait(rig, sp, scale);
        } else if (f.awakenTicks > 0) {
          rig.play('awaken_idle', { fade: 0.25, timeScale: 1.0 });
          sway = 0.7;
        } else {
          rig.play('idle_ready', { fade: 0.22, timeScale: 1.0 });
          sway = 1;
        }
      }
    }
    rig.swayTarget = sway;
    rig.prevState = st; rig.prevTicks = f.stateTicks;
  }

  update(ctx: StageCtx) {
    if (!this.rigs) return;
    const [rook, cable] = this.rigs;
    const dt = Math.min(0.05, Math.max(0, ctx.dt));
    if (ctx.mode === 'roam' && ctx.roam) {
      const r = ctx.roam;
      this.place(rook, r.x, 0, r.z, r.yaw);
      if (r.speed > 0.45) {
        this.gait(rook, r.speed, 0.94);
        rook.swayTarget = 0;
      } else {
        rook.play('idle_ready', { fade: 0.22, timeScale: 1.0 });
        rook.swayTarget = 1;
      }
      // Cable waits inside the arena ring as the fighter you walk up to
      const cx = 3.2, cz = 0.9;
      const yaw = Math.atan2(r.x - cx, r.z - cz);
      this.place(cable, cx, 0, cz, yaw);
      cable.play('idle', { fade: 0.25, timeScale: 1.0 });
      cable.swayTarget = 1;
      rook.tick(dt); cable.tick(dt);
      return;
    }
    if (ctx.mode === 'menu') {
      this.place(rook, -0.62, 0, 0, 0.86);
      this.place(cable, 0.48, 0, 0, -0.86);
      rook.play('idle_ready', { fade: 0.3, timeScale: 0.95 }); rook.swayTarget = 1;
      cable.play('idle_ready', { fade: 0.3, timeScale: 0.9 }); cable.swayTarget = 1;
      rook.tick(dt); cable.tick(dt);
      return;
    }
    for (const rig of this.rigs) {
      const f = ctx.view.f[rig.char];
      this.fightState(rig, f);
      const aw = f.awakenTicks > 0;
      rig.awakenGlow = lerp(rig.awakenGlow, aw ? 1 : 0, 1 - Math.exp(-dt * 5));
      rig.tick(dt);
    }
  }
}
