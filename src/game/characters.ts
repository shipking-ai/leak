// Real rigged fighters: Quaternius Universal Base Characters (CC0) recolored and dressed with
// bone-attached accessories, animated by clips from Universal Animation Library 1 + 2 (CC0).
// A per-fighter animation state machine cross-fades clips and syncs attacks to the sim hit timings.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MatchState, FighterState } from '../sim';
import { CharId, MOVES, moveTotal, MoveId } from './moves';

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
// ---- BLASTFORGE: flame straight, rising hook, double palm burst, two-handed molten ground slam ----
const BLASTFORGE_MOVES: Record<MoveId, MovePoseSet> = {
  light1: {
    wind: { spine_01: [4, -10, 0], spine_02: [5, -13, 0], spine_03: [4, -13, 0], Head: [0, 16, 0], upperarm_r: [22, 0, -8], lowerarm_r: [-70, 0, 0], upperarm_l: [-28, 0, 10], lowerarm_l: [-78, 0, 0], thigh_r: [-8, 0, 0], calf_r: [10, 0, 0], thigh_l: [6, 0, 0] },
    hit: { spine_01: [10, 12, 0], spine_02: [10, 15, 0], spine_03: [8, 15, 0], Head: [-4, -10, 0], upperarm_r: [-42, 0, 12], lowerarm_r: [10, 0, 0], upperarm_l: [18, 0, 0], lowerarm_l: [-35, 0, 0], thigh_r: [-14, 0, 0], calf_r: [12, 0, 0], thigh_l: [10, 0, 0] },
    follow: { spine_01: [6, 6, 0], spine_02: [6, 8, 0], spine_03: [5, 8, 0], Head: [-2, -5, 0], upperarm_r: [-22, 0, 6], lowerarm_r: [-20, 0, 0], upperarm_l: [5, 0, 0], lowerarm_l: [-45, 0, 0] },
  },
  light2: {
    wind: { spine_01: [6, 12, 0], spine_02: [7, 15, 0], spine_03: [5, 15, 0], Head: [0, -18, 0], upperarm_l: [15, 0, 28], lowerarm_l: [-58, 0, 0], upperarm_r: [-28, 0, -10], lowerarm_r: [-72, 0, 0], thigh_l: [-10, 0, 0], calf_l: [16, 0, 0], thigh_r: [-8, 0, 0] },
    hit: { spine_01: [-4, -14, 0], spine_02: [-6, -18, 0], spine_03: [-5, -18, 0], Head: [-6, 14, 0], upperarm_l: [-62, 0, -18], lowerarm_l: [-40, 0, 0], upperarm_r: [14, 0, 0], lowerarm_r: [-42, 0, 0], thigh_l: [-10, 0, 0], calf_l: [14, 0, 0], thigh_r: [8, 0, 0] },
    follow: { spine_01: [-1, -8, 0], spine_02: [-2, -10, 0], spine_03: [-2, -10, 0], Head: [-3, 8, 0], upperarm_l: [-38, 0, -10], lowerarm_l: [-46, 0, 0], upperarm_r: [5, 0, 0], lowerarm_r: [-50, 0, 0] },
  },
  light3: {
    wind: { spine_01: [-10, 0, 0], spine_02: [-10, 0, 0], Head: [6, 0, 0], upperarm_l: [28, 0, 22], lowerarm_l: [-90, 0, 0], upperarm_r: [28, 0, -22], lowerarm_r: [-90, 0, 0], thigh_l: [-18, 0, 0], calf_l: [28, 0, 0], thigh_r: [-18, 0, 0], calf_r: [28, 0, 0] },
    hit: { spine_01: [16, 0, 0], spine_02: [14, 0, 0], Head: [-8, 0, 0], upperarm_l: [-58, 0, -6], lowerarm_l: [-8, 0, 0], upperarm_r: [-58, 0, 6], lowerarm_r: [-8, 0, 0], thigh_l: [-22, 0, 0], calf_l: [30, 0, 0], thigh_r: [16, 0, 0] },
    follow: { spine_01: [8, 0, 0], spine_02: [7, 0, 0], Head: [-4, 0, 0], upperarm_l: [-30, 0, -4], lowerarm_l: [-15, 0, 0], upperarm_r: [-30, 0, 4], lowerarm_r: [-15, 0, 0], thigh_l: [-12, 0, 0], calf_l: [16, 0, 0], thigh_r: [8, 0, 0] },
  },
  heavy: {
    wind: { spine_01: [-16, 0, 0], spine_02: [-16, 0, 0], spine_03: [-12, 0, 0], Head: [12, 0, 0], upperarm_l: [-105, 0, 12], lowerarm_l: [-20, 0, 0], upperarm_r: [-105, 0, -12], lowerarm_r: [-20, 0, 0], thigh_l: [-24, 0, 0], calf_l: [38, 0, 0], thigh_r: [-24, 0, 0], calf_r: [38, 0, 0] },
    hit: { spine_01: [28, 0, 0], spine_02: [26, 0, 0], spine_03: [18, 0, 0], Head: [-16, 0, 0], upperarm_l: [-10, 0, -8], lowerarm_l: [8, 0, 0], upperarm_r: [-10, 0, 8], lowerarm_r: [8, 0, 0], thigh_l: [-34, 0, 0], calf_l: [48, 0, 0], thigh_r: [-34, 0, 0], calf_r: [48, 0, 0] },
    follow: { spine_01: [16, 0, 0], spine_02: [15, 0, 0], spine_03: [10, 0, 0], Head: [-10, 0, 0], upperarm_l: [5, 0, -6], lowerarm_l: [-10, 0, 0], upperarm_r: [5, 0, 6], lowerarm_r: [-10, 0, 0], thigh_l: [-20, 0, 0], calf_l: [30, 0, 0], thigh_r: [-20, 0, 0], calf_r: [30, 0, 0] },
  },
};
const MOVE_POSES: [Record<MoveId, MovePoseSet>, Record<MoveId, MovePoseSet>, Record<MoveId, MovePoseSet>] = [ROOK_MOVES, CABLE_MOVES, BLASTFORGE_MOVES];
const EMPTY_POSE: Pose = {};

const DASH_POSES: [Pose, Pose, Pose] = [
  { spine_01: [22, 0, 0], spine_02: [18, 0, 0], spine_03: [14, 0, 0], Head: [-18, 0, 0], upperarm_l: [25, 0, 18], lowerarm_l: [15, 0, 0], upperarm_r: [25, 0, -18], lowerarm_r: [15, 0, 0], thigh_l: [-35, 0, 0], calf_l: [40, 0, 0], thigh_r: [25, 0, 0], calf_r: [15, 0, 0] },
  { spine_01: [14, 0, 0], spine_02: [12, 0, 0], spine_03: [10, 0, 0], Head: [-12, 0, 0], upperarm_l: [-20, 0, 10], lowerarm_l: [-60, 0, 0], upperarm_r: [-28, 0, 10], lowerarm_r: [-60, 0, 0], thigh_l: [-25, 0, 0], calf_l: [30, 0, 0], thigh_r: [18, 0, 0] },
  // BLASTFORGE: rocket burst, torso forward, arms swept back
  { spine_01: [30, 0, 0], spine_02: [24, 0, 0], spine_03: [16, 0, 0], Head: [-20, 0, 0], upperarm_l: [35, 0, 22], lowerarm_l: [-15, 0, 0], upperarm_r: [35, 0, -22], lowerarm_r: [-15, 0, 0], thigh_l: [-40, 0, 0], calf_l: [45, 0, 0], thigh_r: [30, 0, 0], calf_r: [20, 0, 0] },
];

interface SpecialSet { charge: Pose; burst: Pose; hold: Pose; }
const SPECIAL_POSES: [{ awaken: SpecialSet; breaker: SpecialSet }, { awaken: SpecialSet; breaker: SpecialSet }, { awaken: SpecialSet; breaker: SpecialSet }] = [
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
  {
    // BLASTFORGE CORE REMOVED: clutch the chest core, rip it out, hold it floating in front.
    awaken: {
      charge: { spine_01: [18, 0, 0], spine_02: [14, 0, 0], Head: [10, 0, 0], upperarm_l: [-45, 0, -25], lowerarm_l: [-105, 0, 0], upperarm_r: [-45, 0, 25], lowerarm_r: [-105, 0, 0], thigh_l: [-20, 0, 0], calf_l: [32, 0, 0], thigh_r: [-20, 0, 0], calf_r: [32, 0, 0] },
      burst: { spine_01: [-16, 0, 0], spine_02: [-12, 0, 0], Head: [-12, 0, 0], upperarm_l: [-70, 0, -20], lowerarm_l: [-55, 0, 0], upperarm_r: [-70, 0, 20], lowerarm_r: [-55, 0, 0], thigh_l: [-12, 0, 0], calf_l: [16, 0, 0], thigh_r: [-12, 0, 0], calf_r: [16, 0, 0] },
      hold: { spine_01: [-6, 0, 0], Head: [-4, 0, 0], upperarm_l: [-58, 0, -26], lowerarm_l: [-66, 0, 0], upperarm_r: [12, 0, -24], lowerarm_r: [-30, 0, 0], thigh_l: [-8, 0, 0], calf_l: [12, 0, 0], thigh_r: [-8, 0, 0], calf_r: [12, 0, 0] },
    },
    breaker: {
      charge: { spine_01: [14, 0, 0], Head: [4, 0, 0], upperarm_l: [-35, 0, 30], lowerarm_l: [-95, 0, 0], upperarm_r: [-35, 0, -30], lowerarm_r: [-95, 0, 0], thigh_l: [-20, 0, 0], calf_l: [32, 0, 0], thigh_r: [-20, 0, 0], calf_r: [32, 0, 0] },
      burst: { spine_01: [-14, 0, 0], spine_02: [-10, 0, 0], Head: [-10, 0, 0], upperarm_l: [-20, 0, 62], lowerarm_l: [-5, 0, 0], upperarm_r: [-20, 0, -62], lowerarm_r: [-5, 0, 0], thigh_l: [-8, 0, 0], calf_l: [10, 0, 0], thigh_r: [-8, 0, 0], calf_r: [10, 0, 0] },
      hold: { spine_01: [-6, 0, 0], Head: [-4, 0, 0], upperarm_l: [-6, 0, 40], lowerarm_l: [-10, 0, 0], upperarm_r: [-6, 0, -40], lowerarm_r: [-10, 0, 0], thigh_l: [-4, 0, 0], calf_l: [6, 0, 0], thigh_r: [-4, 0, 0], calf_r: [6, 0, 0] },
    },
  },
];

const HIT_POSES: [Record<MoveId, Pose>, Record<MoveId, Pose>, Record<MoveId, Pose>] = [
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
  {
    // BLASTFORGE: heavy recoil so hits on the armored frame still read clearly.
    light1: { spine_01: [-12, 0, 5], spine_02: [-14, 0, 0], spine_03: [-11, 0, 0], Head: [15, 0, -5], upperarm_l: [-16, 0, 18], lowerarm_l: [-36, 0, 0], upperarm_r: [-16, 0, -18], lowerarm_r: [-36, 0, 0], thigh_r: [8, 0, 0], calf_r: [6, 0, 0] },
    light2: { spine_01: [-16, 8, 0], spine_02: [-18, 12, 0], spine_03: [-13, 14, 0], Head: [18, -14, 0], upperarm_l: [-20, 0, 24], lowerarm_l: [-30, 0, 0], upperarm_r: [-10, 0, -18], lowerarm_r: [-45, 0, 0], thigh_r: [14, 0, 0], calf_r: [10, 0, 0] },
    light3: { spine_01: [-27, -10, 0], spine_02: [-31, -14, 0], spine_03: [-23, -16, 0], Head: [23, 14, 0], upperarm_l: [-31, 0, 38], lowerarm_l: [-30, 0, 0], upperarm_r: [-23, 0, -33], lowerarm_r: [-30, 0, 0], thigh_l: [-16, 0, 0], calf_l: [22, 0, 0], thigh_r: [29, 0, 0], calf_r: [14, 0, 0] },
    heavy: { spine_01: [-25, 0, 0], spine_02: [-27, 0, 0], Head: [21, 0, 0], upperarm_l: [-27, 0, 34], upperarm_r: [-27, 0, -34], thigh_l: [-10, 0, 0], calf_l: [14, 0, 0], thigh_r: [18, 0, 0], calf_r: [8, 0, 0] },
  },
];

class FighterRig {
  root = new THREE.Group();
  clips: Record<string, THREE.AnimationClip>;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction> = {};
  currentKey = ''; currentName = ''; current: THREE.AnimationAction | null = null;
  char: CharId;
  side: 0 | 1;
  private hair: THREE.Object3D | null = null;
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

  constructor(char: CharId, side: 0 | 1, model: THREE.Object3D, clips: Record<string, THREE.AnimationClip>) {
    this.char = char; this.side = side; this.clips = clips;
    this.root.add(model);
    this.root.scale.setScalar(char === 0 ? 0.94 : char === 1 ? 1.12 : 1.07);
    this.root.scale.y = char === 0 ? 1.0 : char === 1 ? 1.04 : 1.07;
    this.hair = model.getObjectByName('blastHair') ?? null;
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

  /** Clear animation memory when this rig goes off screen, so it starts fresh when picked again. */
  resetDisplay() {
    this.currentKey = ''; this.currentName = ''; this.current = null;
    this.atk = null; this.hitAnim = null; this.special = null; this.specialT = 0; this.dashTicks = 0; this.hitGlow = 0;
    this.ragdoll = false; this.sway = 0; this.swayTarget = 0; this.prevState = ''; this.prevTicks = 0;
    for (const a of Object.values(this.actions)) a.stop();
  }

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
      if (this.hair) {
        // flame hair grows while the core is out
        const k = this.awakenGlow;
        this.hair.scale.set(1.04 + k * 0.22, 1 + k * 0.7, 1.04 + k * 0.22);
      }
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

function attachToBone(root: THREE.Object3D, boneName: string, mesh: THREE.Object3D, worldPos: THREE.Vector3, euler?: THREE.Euler) {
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

// BLASTFORGE — combustion-powered armored fighter. Built on the same Quaternius base body and
// clips as Rook/Cable, dressed with black/bronze segmented armor, a skull-like pointed helmet,
// flame hair, a glowing molten chest core, heavy gauntlets and boots. P2 (side 1) swaps molten
// orange for an ice-blue core/hair palette so mirror matches stay readable.
function dressBlastforge(root: THREE.Object3D, side: 0 | 1) {
  root.updateMatrixWorld(true);
  const P = (name: string) => { const b = root.getObjectByName(name); const v = new THREE.Vector3(); if (b) b.getWorldPosition(v); return v; };
  const head = P('Head'), neck = P('neck_01'), spine = P('spine_03'), pelvis = P('pelvis');
  const blue = side === 1;
  const coreEm = blue ? 0x3a9bff : 0xff6a1a;
  const dimEm = blue ? 0x2a78ff : 0xe0440a;
  const hairEm = blue ? 0x4ab0ff : 0xff7a22;
  const hairHi = blue ? 0xc8ecff : 0xffe07a;
  const armor = std(0x2a211c, 0.46, 0.62);
  const dark = std(0x141114, 0.5, 0.55);
  const bronze = std(0x8a5a2c, 0.36, 0.8);
  const molten = glowMat(0x2a0d04, coreEm, 2.8);
  const moltenDim = glowMat(0x1c0803, dimEm, 1.7);
  const ember = glowMat(0x351203, hairEm, 2.6);
  const emberHot = glowMat(0x4a2506, hairHi, 3.0);
  const put = (bone: string, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz);
    attachToBone(root, bone, m, new THREE.Vector3(x, y, z), new THREE.Euler(rx, ry, rz));
    m.scale.set(sx, sy, sz);
    return m;
  };
  // ---- skull-like pointed helmet with glowing eye slits ----
  put('Head', new THREE.SphereGeometry(0.185, 16, 12), dark, head.x, head.y + 0.115, head.z - 0.008, 0, 0, 0, 1.04, 1.08, 1.1);
  put('Head', new THREE.BoxGeometry(0.21, 0.17, 0.09), armor, head.x, head.y + 0.08, head.z + 0.105);
  put('Head', new THREE.BoxGeometry(0.235, 0.036, 0.06), bronze, head.x, head.y + 0.157, head.z + 0.125);
  for (const s of [-1, 1]) {
    put('Head', new THREE.BoxGeometry(0.045, 0.155, 0.115), armor, head.x + s * 0.105, head.y + 0.04, head.z + 0.055);
    put('Head', new THREE.BoxGeometry(0.062, 0.026, 0.022), molten, head.x + s * 0.052, head.y + 0.108, head.z + 0.153);
    // cheek fin + swept horn of the skull crest
    put('Head', new THREE.ConeGeometry(0.045, 0.16, 5), bronze, head.x + s * 0.135, head.y + 0.18, head.z - 0.02, -0.3, 0, -s * 0.55);
  }
  put('Head', new THREE.BoxGeometry(0.13, 0.07, 0.075), bronze, head.x, head.y - 0.02, head.z + 0.105);
  put('Head', new THREE.BoxGeometry(0.03, 0.11, 0.038), bronze, head.x, head.y + 0.06, head.z + 0.155);
  put('Head', new THREE.ConeGeometry(0.088, 0.32, 6), armor, head.x, head.y + 0.3, head.z - 0.05, -0.28);
  put('Head', new THREE.ConeGeometry(0.042, 0.16, 6), bronze, head.x, head.y + 0.45, head.z - 0.12, -0.55);
  // flame hair: a bone-attached group so the rig can grow it during Awakening
  const hair = new THREE.Group(); hair.name = 'blastHair';
  const plumes: [number, number, number, number, number, number, number, boolean][] = [
    [0, 0.23, -0.05, -0.35, 0, 0.075, 0.38, false],
    [-0.085, 0.16, -0.04, -0.42, 0.34, 0.058, 0.3, false],
    [0.085, 0.16, -0.04, -0.42, -0.34, 0.058, 0.3, false],
    [-0.04, 0.1, -0.13, -0.8, 0.16, 0.052, 0.26, false],
    [0.045, 0.09, -0.14, -0.86, -0.18, 0.05, 0.24, false],
    [0, 0.2, 0.01, -0.18, 0, 0.04, 0.22, true],
    [-0.05, 0.13, 0.0, -0.26, 0.2, 0.03, 0.17, true],
    [0.05, 0.13, 0.0, -0.26, -0.2, 0.03, 0.17, true],
  ];
  for (const [x, y, z, rx, rz, r, h, hot] of plumes) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), hot ? emberHot : ember);
    cone.position.set(x, y, z); cone.rotation.set(rx, 0, rz);
    hair.add(cone);
  }
  attachToBone(root, 'Head', hair, new THREE.Vector3(head.x, head.y + 0.19, head.z - 0.05));
  // ---- torso: cuirass, bronze collar, ab plates, molten cracks, circular core regulator ----
  put('spine_03', new THREE.SphereGeometry(0.27, 14, 10), armor, spine.x, spine.y - 0.055, spine.z - 0.005, 0, 0, 0, 1.12, 0.95, 0.86);
  put('spine_03', new THREE.BoxGeometry(0.36, 0.2, 0.12), armor, spine.x, spine.y + 0.08, spine.z + 0.135);
  put('spine_03', new THREE.BoxGeometry(0.27, 0.085, 0.095), dark, spine.x, spine.y - 0.245, spine.z + 0.14);
  put('spine_03', new THREE.BoxGeometry(0.24, 0.08, 0.085), armor, spine.x, spine.y - 0.34, spine.z + 0.125);
  put('spine_03', new THREE.TorusGeometry(0.165, 0.045, 8, 18), bronze, neck.x, neck.y + 0.02, neck.z, Math.PI / 2);
  put('spine_03', new THREE.TorusGeometry(0.106, 0.032, 8, 20), bronze, spine.x, spine.y + 0.005, spine.z + 0.183);
  put('spine_03', new THREE.TorusGeometry(0.075, 0.016, 8, 18), dark, spine.x, spine.y + 0.005, spine.z + 0.196);
  put('spine_03', new THREE.CylinderGeometry(0.062, 0.062, 0.03, 14), molten, spine.x, spine.y + 0.005, spine.z + 0.2, Math.PI / 2);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    put('spine_03', new THREE.SphereGeometry(0.018, 6, 5), bronze, spine.x + Math.cos(a) * 0.106, spine.y + 0.005 + Math.sin(a) * 0.106, spine.z + 0.2);
  }
  // molten cracks across the chest and abdomen
  put('spine_03', new THREE.BoxGeometry(0.028, 0.13, 0.026), moltenDim, spine.x - 0.145, spine.y + 0.07, spine.z + 0.175, 0, 0, 0.5);
  put('spine_03', new THREE.BoxGeometry(0.026, 0.11, 0.026), moltenDim, spine.x + 0.15, spine.y + 0.06, spine.z + 0.17, 0, 0, -0.55);
  put('spine_03', new THREE.BoxGeometry(0.026, 0.17, 0.026), moltenDim, spine.x + 0.055, spine.y - 0.26, spine.z + 0.185, 0, 0, -0.25);
  put('spine_03', new THREE.BoxGeometry(0.024, 0.12, 0.026), moltenDim, spine.x - 0.06, spine.y - 0.3, spine.z + 0.175, 0, 0, 0.35);
  // ---- shoulders, arms, gauntlets ----
  for (const s of ['l', 'r'] as const) {
    const sh = P('upperarm_' + s), el = P('elbow_' + s), ha = P('hand_' + s), lo = P('lowerarm_' + s);
    const sx = sh.x >= spine.x ? 1 : -1;
    put('upperarm_' + s, new THREE.SphereGeometry(0.17, 14, 10), bronze, sh.x, sh.y - 0.005, sh.z, 0, 0, 0, 1.22, 0.56, 1.12);
    put('upperarm_' + s, new THREE.SphereGeometry(0.165, 14, 10), armor, sh.x, sh.y + 0.06, sh.z, 0, 0, 0, 1.26, 0.8, 1.16);
    put('upperarm_' + s, new THREE.ConeGeometry(0.042, 0.16, 5), bronze, sh.x + sx * 0.18, sh.y + 0.1, sh.z - 0.02, 0, 0, -sx * 0.85);
    put('upperarm_' + s, new THREE.CylinderGeometry(0.083, 0.075, 0.25, 8), dark, (sh.x + el.x) / 2, (sh.y + el.y) / 2, (sh.z + el.z) / 2);
    put('upperarm_' + s, new THREE.SphereGeometry(0.078, 10, 8), bronze, el.x, el.y, el.z);
    put('lowerarm_' + s, new THREE.CylinderGeometry(0.095, 0.11, 0.24, 8), armor, (el.x + ha.x) / 2, (el.y + ha.y) / 2, (el.z + ha.z) / 2);
    put('lowerarm_' + s, new THREE.TorusGeometry(0.102, 0.028, 7, 14), bronze, lo.x, lo.y, lo.z, Math.PI / 2);
    put('lowerarm_' + s, new THREE.BoxGeometry(0.035, 0.14, 0.03), moltenDim, (el.x + ha.x) / 2 + sx * 0.075, (el.y + ha.y) / 2, (el.z + ha.z) / 2 + 0.055);
    put('hand_' + s, new THREE.BoxGeometry(0.145, 0.115, 0.16), armor, ha.x, ha.y + 0.02, ha.z + 0.03);
    put('hand_' + s, new THREE.BoxGeometry(0.115, 0.028, 0.03), molten, ha.x, ha.y + 0.055, ha.z + 0.115);
  }
  // ---- belt, faulds, thigh plates, heavy boots ----
  put('pelvis', new THREE.TorusGeometry(0.19, 0.046, 8, 20), bronze, pelvis.x, pelvis.y + 0.075, pelvis.z, Math.PI / 2, 0, 0, 1.05, 0.85, 1.0);
  put('pelvis', new THREE.BoxGeometry(0.165, 0.21, 0.075), armor, pelvis.x, pelvis.y - 0.06, pelvis.z + 0.14, 0.16);
  put('pelvis', new THREE.BoxGeometry(0.028, 0.15, 0.03), moltenDim, pelvis.x, pelvis.y - 0.06, pelvis.z + 0.18, 0.16);
  for (const s of [-1, 1]) {
    put('pelvis', new THREE.BoxGeometry(0.095, 0.2, 0.17), armor, pelvis.x + s * 0.185, pelvis.y - 0.045, pelvis.z + 0.02, 0, 0, s * 0.12);
  }
  for (const s of ['l', 'r'] as const) {
    const th = P('thigh_' + s), kn = P('knee_' + s), ft = P('foot_' + s), ca = P('calf_' + s);
    put('thigh_' + s, new THREE.CylinderGeometry(0.108, 0.092, 0.28, 8), armor, (th.x + kn.x) / 2, (th.y + kn.y) / 2, (th.z + kn.z) / 2);
    put('thigh_' + s, new THREE.SphereGeometry(0.082, 10, 8), bronze, kn.x, kn.y, kn.z);
    put('calf_' + s, new THREE.CylinderGeometry(0.108, 0.128, 0.26, 8), dark, (kn.x + ft.x) / 2, (kn.y + ft.y) / 2 + 0.01, (kn.z + ft.z) / 2);
    put('calf_' + s, new THREE.BoxGeometry(0.032, 0.13, 0.03), moltenDim, (kn.x + ft.x) / 2, (kn.y + ft.y) / 2 + 0.03, (kn.z + ft.z) / 2 + 0.1);
    put('foot_' + s, new THREE.BoxGeometry(0.165, 0.12, 0.29), armor, ft.x, ft.y + 0.045, ft.z + 0.065);
    put('foot_' + s, new THREE.BoxGeometry(0.17, 0.085, 0.085), bronze, ft.x, ft.y + 0.04, ft.z + 0.2);
  }
}

export interface RoamView { x: number; z: number; yaw: number; speed: number; moving: boolean; }
export interface StageCtx {
  dt: number; time: number;
  view: MatchState; mode: 'menu' | 'ai' | 'local' | 'online' | 'roam';
  roam?: RoamView | null;
  roamChar?: CharId;
}

export class FighterStage {
  private rigs: FighterRig[] = [];
  private rigFor(char: CharId, side: 0 | 1): FighterRig { return this.rigs[char * 2 + side]; }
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
      const make = (char: CharId, side: 0 | 1): FighterRig => {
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
            if (char === 2) { mat.map = null; mat.color.set(0x2a2220); mat.metalness = 0.35; mat.roughness = 0.5; }
            mat.roughness = char === 2 ? 0.5 : 0.6; mat.metalness = char === 2 ? 0.35 : 0.05; mat.envMapIntensity = 0.75;
          } else if (n.includes('hair')) {
            mat.color.set(char === 2 ? 0x2a150c : 0x1a1822); mat.roughness = 0.75; mat.metalness = 0.0; mat.envMapIntensity = 0.4;
          } else {
            mat.roughness = 0.35; mat.envMapIntensity = 0.8;
          }
        });
        if (char === 0) dressRook(model); else if (char === 1) dressCable(model); else dressBlastforge(model, side);
        return new FighterRig(char, side, model, clips);
      };
      this.rigs = [];
      for (const char of [0, 1, 2] as CharId[]) {
        for (const side of [0, 1] as (0 | 1)[]) {
          const rig = make(char, side);
          rig.root.visible = false;
          scene.add(rig.root);
          this.rigs.push(rig);
        }
      }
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
    rig.root.position.set(f.x, f.y, 0);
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
    } else if (st === 'airslam') {
      // Falling gauntlet slam: heavy wind-up pose high in the air, slam pose as he drops.
      rig.play('heavy', { once: true, timeScale: 2.0, startAt: 0.06, fade: 0.06, key: 'atk:airslam' });
      rig.atk = { move: 'heavy', ticks: f.y > 0.55 ? 12 : 38, startup: 36, active: 7, recovery: 32 };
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
        const scale = f.char === 0 ? 0.94 : f.char === 1 ? 1.12 : 1.07;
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
    if (!this.rigs.length) return;
    const dt = Math.min(0.05, Math.max(0, ctx.dt));
    let a: FighterRig, b: FighterRig;
    if (ctx.mode === 'roam') {
      const pc: CharId = ctx.roamChar ?? 0;
      const oc: CharId = pc === 1 ? 0 : 1;
      a = this.rigFor(pc, 0); b = this.rigFor(oc, 1);
    } else {
      a = this.rigFor(ctx.view.f[0].char, 0); b = this.rigFor(ctx.view.f[1].char, 1);
    }
    for (const rig of this.rigs) {
      if (rig === a || rig === b) rig.root.visible = true;
      else if (rig.root.visible) { rig.root.visible = false; rig.resetDisplay(); }
    }
    if (ctx.mode === 'roam' && ctx.roam) {
      const r = ctx.roam;
      const psc = a.char === 0 ? 0.94 : a.char === 1 ? 1.12 : 1.07;
      this.place(a, r.x, 0, r.z, r.yaw);
      if (r.speed > 0.45) {
        this.gait(a, r.speed, psc);
        a.swayTarget = 0;
      } else {
        a.play('idle_ready', { fade: 0.22, timeScale: 1.0 });
        a.swayTarget = 1;
      }
      // the next opponent waits inside the arena ring as the fighter you walk up to
      const cx = 3.2, cz = 0.9;
      const yaw = Math.atan2(r.x - cx, r.z - cz);
      this.place(b, cx, 0, cz, yaw);
      b.play('idle', { fade: 0.25, timeScale: 1.0 });
      b.swayTarget = 1;
      a.tick(dt); b.tick(dt);
      return;
    }
    if (ctx.mode === 'menu') {
      const x0 = ctx.view.f[0].x, x1 = ctx.view.f[1].x;
      this.place(a, x0, 0, 0, x0 <= x1 ? 0.86 : -0.86);
      this.place(b, x1, 0, 0, x1 >= x0 ? -0.86 : 0.86);
      a.play('idle_ready', { fade: 0.3, timeScale: 0.95 }); a.swayTarget = 1;
      b.play('idle_ready', { fade: 0.3, timeScale: 0.9 }); b.swayTarget = 1;
      a.tick(dt); b.tick(dt);
      return;
    }
    for (const rig of [a, b]) {
      const f = ctx.view.f[rig.side];
      this.fightState(rig, f);
      const aw = f.awakenTicks > 0;
      rig.awakenGlow = lerp(rig.awakenGlow, aw ? 1 : 0, 1 - Math.exp(-dt * 5));
      rig.tick(dt);
    }
  }
}
