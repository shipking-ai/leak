// Real rigged fighters: Quaternius Universal Base Characters (CC0) recolored and dressed with
// bone-attached accessories, animated by clips from Universal Animation Library 1 + 2 (CC0).
// A per-fighter animation state machine cross-fades clips and syncs attacks to the sim hit timings.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { MatchState, FighterState } from '../sim';
import { CharId, MOVES, moveTotal, MoveId } from './moves';
import { dressRook, dressCable, dressBlastforge, dressCipher } from './gear';
import { EMOTE_DUR, EmoteId, LobbyActor } from '../lobby';

const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface PlayOpts { fade?: number; once?: boolean; timeScale?: number; startAt?: number; key?: string; restart?: boolean; }

// Ground speed (metres per second) each locomotion clip covers at timeScale 1 and root scale 1.
// Measured from the foot travel in the clips, so timeScale = speed / (native * rootScale) keeps feet planted.
const GAIT = { walk: 0.95, jog: 2.49, run: 3.21 };
// Fraction of each attack clip where the fist / foot reaches the target. The clip is started early so this
// peak lands on the sim's hit timing.
// k scales the hand-keyed layer on top of the clip: motion-captured strikes need little of it.
interface AttackClip { clip: string; at: number; k: number; }
const ATTACK_CLIPS: Record<MoveId, AttackClip>[] = [
  { // ROOK: kickboxer. Jab, side kick, roundhouse.
    light1: { clip: 'jab_l', at: 0.5, k: 0.15 }, light2: { clip: 'kick_side', at: 0.32, k: 0 }, light3: { clip: 'kick_round', at: 0.32, k: 0 },
    heavy: { clip: 'blast', at: 0.45, k: 0.7 }, launcher: { clip: 'kick_front', at: 0.32, k: 0 }, throw: { clip: 'hook', at: 0.62, k: 0 }, air: { clip: 'kick_side', at: 0.32, k: 0 },
  },
  { // CABLE: brawler. Straight, hook, overhead, ground pound.
    light1: { clip: 'jab_r', at: 0.38, k: 0.15 }, light2: { clip: 'hook', at: 0.62, k: 0.1 }, light3: { clip: 'overhead', at: 0.52, k: 0 },
    heavy: { clip: 'ground_pound', at: 0.27, k: 0 }, launcher: { clip: 'light2', at: 0.36, k: 1 }, throw: { clip: 'hook', at: 0.62, k: 0 }, air: { clip: 'jump_attack', at: 0.54, k: 0 },
  },
  { // BLASTFORGE: siege engine. Cross, hook, stomping front kick, two-handed slam.
    light1: { clip: 'cross', at: 0.29, k: 0.15 }, light2: { clip: 'hook', at: 0.62, k: 0.1 }, light3: { clip: 'kick_front', at: 0.32, k: 0 },
    heavy: { clip: 'overhead', at: 0.56, k: 0.2 }, launcher: { clip: 'light2', at: 0.36, k: 1 }, throw: { clip: 'blast', at: 0.45, k: 0.2 }, air: { clip: 'kick_side', at: 0.32, k: 0 },
  },
  { // CIPHER: blades. Cuts, crossing slash, spinning kick riser.
    light1: { clip: 'light1', at: 0.35, k: 0.8 }, light2: { clip: 'hook', at: 0.62, k: 0.3 }, light3: { clip: 'dual_cross', at: 0.39, k: 0 },
    heavy: { clip: 'dual_cross', at: 0.39, k: 0.5 }, launcher: { clip: 'kick_spin', at: 0.38, k: 0 }, throw: { clip: 'blast', at: 0.45, k: 0.2 }, air: { clip: 'dual_cross', at: 0.39, k: 0 },
  },
];
const IDLE_CLIP = ['fight_idle', 'fight_idle', 'fight_idle', 'levitate'];
const INTRO_CLIP = ['shakeoff', 'angry', 'power_up', 'levitate'];
const WIN_CLIP = ['foldarms', 'victory2', 'victory', 'greet'];
const AIR_CLIP = ['nin_idle', 'jump_air', 'jump_air', 'levitate'];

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
// Command moves borrow the closest core pose.
const POSE_OF: Record<MoveId, 'light1' | 'light2' | 'light3' | 'heavy'> = { light1: 'light1', light2: 'light2', light3: 'light3', heavy: 'heavy', launcher: 'light2', throw: 'light3', air: 'light2' };
interface MovePoseSet { wind: Pose; hit: Pose; follow: Pose; }
const DEG = Math.PI / 180;

// ---- ROOK: sharp jabs and crosses, spinning lunge hook, two-hand tendril launcher ----
const ROOK_MOVES: Record<'light1' | 'light2' | 'light3' | 'heavy', MovePoseSet> = {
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
const CABLE_MOVES: Record<'light1' | 'light2' | 'light3' | 'heavy', MovePoseSet> = {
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
const BLASTFORGE_MOVES: Record<'light1' | 'light2' | 'light3' | 'heavy', MovePoseSet> = {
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
// ---- CIPHER: blade-led glass cuts — right slash, rising left slash, crossing double cut, Rewrite Step ----
const CIPHER_MOVES: Record<'light1' | 'light2' | 'light3' | 'heavy', MovePoseSet> = {
  light1: {
    wind: { spine_01: [0, 12, 0], spine_02: [0, 14, 0], spine_03: [0, 12, 0], Head: [0, -14, 0], upperarm_r: [24, 0, -18], lowerarm_r: [-72, 0, 0], upperarm_l: [-12, 0, 16], lowerarm_l: [-58, 0, 0] },
    hit: { spine_01: [4, -12, 0], spine_02: [4, -16, 0], spine_03: [3, -14, 0], Head: [-2, 10, 0], upperarm_r: [-66, 0, 28], lowerarm_r: [-8, 0, 0], upperarm_l: [12, 0, 18], lowerarm_l: [-46, 0, 0] },
    follow: { spine_01: [2, -6, 0], spine_02: [2, -8, 0], spine_03: [2, -7, 0], Head: [-1, 5, 0], upperarm_r: [-34, 0, 14], lowerarm_r: [-26, 0, 0], upperarm_l: [6, 0, 12], lowerarm_l: [-52, 0, 0] },
  },
  light2: {
    wind: { spine_01: [4, -12, 0], spine_02: [4, -15, 0], spine_03: [3, -15, 0], Head: [0, 18, 0], upperarm_l: [22, 0, 20], lowerarm_l: [-74, 0, 0], upperarm_r: [-14, 0, -16], lowerarm_r: [-58, 0, 0] },
    hit: { spine_01: [-2, 14, 0], spine_02: [-2, 18, 0], spine_03: [-2, 16, 0], Head: [-4, -12, 0], upperarm_l: [-74, 0, -30], lowerarm_l: [-6, 0, 0], upperarm_r: [12, 0, -18], lowerarm_r: [-46, 0, 0] },
    follow: { spine_01: [-1, 7, 0], spine_02: [-1, 9, 0], spine_03: [-1, 8, 0], Head: [-2, -6, 0], upperarm_l: [-40, 0, -16], lowerarm_l: [-24, 0, 0], upperarm_r: [6, 0, -12], lowerarm_r: [-52, 0, 0] },
  },
  light3: {
    wind: { spine_01: [-8, 0, 0], spine_02: [-8, 0, 0], spine_03: [-6, 0, 0], Head: [6, 0, 0], upperarm_l: [30, 0, 26], lowerarm_l: [-88, 0, 0], upperarm_r: [30, 0, -26], lowerarm_r: [-88, 0, 0], thigh_l: [-14, 0, 0], calf_l: [22, 0, 0], thigh_r: [-14, 0, 0], calf_r: [22, 0, 0] },
    hit: { spine_01: [14, 0, 0], spine_02: [12, 0, 0], spine_03: [8, 0, 0], Head: [-8, 0, 0], upperarm_l: [-62, 0, -10], lowerarm_l: [-6, 0, 0], upperarm_r: [-62, 0, 12], lowerarm_r: [-6, 0, 0], thigh_l: [-18, 0, 0], calf_l: [26, 0, 0], thigh_r: [14, 0, 0] },
    follow: { spine_01: [8, 0, 0], spine_02: [7, 0, 0], spine_03: [5, 0, 0], Head: [-4, 0, 0], upperarm_l: [-32, 0, -6], lowerarm_l: [-16, 0, 0], upperarm_r: [-32, 0, 6], lowerarm_r: [-16, 0, 0], thigh_l: [-10, 0, 0], calf_l: [14, 0, 0], thigh_r: [8, 0, 0] },
  },
  heavy: {
    wind: { spine_01: [10, 0, 0], spine_02: [8, 0, 0], spine_03: [6, 0, 0], Head: [8, 0, 0], upperarm_l: [-52, 0, -18], lowerarm_l: [-84, 0, 0], upperarm_r: [-52, 0, 18], lowerarm_r: [-84, 0, 0], thigh_l: [-10, 0, 0], calf_l: [16, 0, 0], thigh_r: [-10, 0, 0], calf_r: [16, 0, 0] },
    hit: { spine_01: [-12, 0, 0], spine_02: [-10, 0, 0], spine_03: [-8, 0, 0], Head: [-10, 0, 0], upperarm_l: [-14, 0, 58], lowerarm_l: [-6, 0, 0], upperarm_r: [-14, 0, -58], lowerarm_r: [-6, 0, 0], thigh_l: [-6, 0, 0], calf_l: [8, 0, 0], thigh_r: [8, 0, 0] },
    follow: { spine_01: [-4, 0, 0], spine_02: [-4, 0, 0], Head: [-4, 0, 0], upperarm_l: [-6, 0, 36], lowerarm_l: [-14, 0, 0], upperarm_r: [-6, 0, -36], lowerarm_r: [-14, 0, 0] },
  },
};
type CoreMove = 'light1' | 'light2' | 'light3' | 'heavy';
const MOVE_POSES: Record<CoreMove, MovePoseSet>[] = [ROOK_MOVES, CABLE_MOVES, BLASTFORGE_MOVES, CIPHER_MOVES];
const EMPTY_POSE: Pose = {};

const DASH_POSES: Pose[] = [
  { spine_01: [22, 0, 0], spine_02: [18, 0, 0], spine_03: [14, 0, 0], Head: [-18, 0, 0], upperarm_l: [25, 0, 18], lowerarm_l: [15, 0, 0], upperarm_r: [25, 0, -18], lowerarm_r: [15, 0, 0], thigh_l: [-35, 0, 0], calf_l: [40, 0, 0], thigh_r: [25, 0, 0], calf_r: [15, 0, 0] },
  { spine_01: [14, 0, 0], spine_02: [12, 0, 0], spine_03: [10, 0, 0], Head: [-12, 0, 0], upperarm_l: [-20, 0, 10], lowerarm_l: [-60, 0, 0], upperarm_r: [-28, 0, 10], lowerarm_r: [-60, 0, 0], thigh_l: [-25, 0, 0], calf_l: [30, 0, 0], thigh_r: [18, 0, 0] },
  // BLASTFORGE: rocket burst, torso forward, arms swept back
  { spine_01: [30, 0, 0], spine_02: [24, 0, 0], spine_03: [16, 0, 0], Head: [-20, 0, 0], upperarm_l: [35, 0, 22], lowerarm_l: [-15, 0, 0], upperarm_r: [35, 0, -22], lowerarm_r: [-15, 0, 0], thigh_l: [-40, 0, 0], calf_l: [45, 0, 0], thigh_r: [30, 0, 0], calf_r: [20, 0, 0] },
  // CIPHER: glitch step — coat streaming, arms trailing wide, legs swept back off the floor
  { spine_01: [24, 0, 0], spine_02: [20, 0, 0], spine_03: [14, 0, 0], Head: [-16, 0, 0], upperarm_l: [26, 0, 34], lowerarm_l: [-10, 0, 0], upperarm_r: [26, 0, -34], lowerarm_r: [-10, 0, 0], thigh_l: [-28, 0, 0], calf_l: [44, 0, 0], thigh_r: [20, 0, 0], calf_r: [30, 0, 0] },
];

interface SpecialSet { charge: Pose; burst: Pose; hold: Pose; }
const SPECIAL_POSES: { awaken: SpecialSet; breaker: SpecialSet }[] = [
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
  {
    // CIPHER SHATTERED CODE: draw the blades in across the chest, then fling them wide as the code breaks loose.
    awaken: {
      charge: { spine_01: [12, 0, 0], spine_02: [10, 0, 0], Head: [10, 0, 0], upperarm_l: [-46, 0, -26], lowerarm_l: [-96, 0, 0], upperarm_r: [-46, 0, 26], lowerarm_r: [-96, 0, 0], thigh_l: [-12, 0, 0], calf_l: [18, 0, 0], thigh_r: [-12, 0, 0], calf_r: [18, 0, 0] },
      burst: { spine_01: [-16, 0, 0], spine_02: [-12, 0, 0], Head: [-12, 0, 0], upperarm_l: [-18, 0, 64], lowerarm_l: [-6, 0, 0], upperarm_r: [-18, 0, -64], lowerarm_r: [-6, 0, 0], thigh_l: [-4, 0, 0], calf_l: [22, 0, 0], thigh_r: [6, 0, 0], calf_r: [26, 0, 0] },
      hold: { spine_01: [-6, 0, 0], Head: [-4, 0, 0], upperarm_l: [-6, 0, 42], lowerarm_l: [-12, 0, 0], upperarm_r: [-6, 0, -42], lowerarm_r: [-12, 0, 0], thigh_l: [-2, 0, 0], calf_l: [14, 0, 0], thigh_r: [4, 0, 0], calf_r: [18, 0, 0] },
    },
    breaker: {
      charge: { spine_01: [10, 16, 0], spine_02: [8, 12, 0], Head: [2, -10, 0], upperarm_l: [-30, 0, -30], lowerarm_l: [-92, 0, 0], upperarm_r: [-30, 0, 30], lowerarm_r: [-92, 0, 0], thigh_l: [-10, 0, 0], calf_l: [16, 0, 0], thigh_r: [-10, 0, 0], calf_r: [16, 0, 0] },
      burst: { spine_01: [-8, -34, 0], spine_02: [-6, -26, 0], Head: [0, 24, 0], upperarm_l: [-16, 0, 66], lowerarm_l: [-4, 0, 0], upperarm_r: [-16, 0, -66], lowerarm_r: [-4, 0, 0], thigh_l: [-4, 0, 0], calf_l: [10, 0, 0], thigh_r: [-4, 0, 0], calf_r: [10, 0, 0] },
      hold: { spine_01: [0, -12, 0], Head: [0, 8, 0], upperarm_l: [-4, 0, 40], upperarm_r: [-4, 0, -40], lowerarm_l: [-10, 0, 0], lowerarm_r: [-10, 0, 0], calf_l: [8, 0, 0], calf_r: [8, 0, 0] },
    },
  },
];

const HIT_POSES: Record<CoreMove, Pose>[] = [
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
  {
    // CIPHER: whiplash recoil that lifts him back off the floor — glass body reads every hit.
    light1: { spine_01: [-14, 0, 6], spine_02: [-16, 0, 0], spine_03: [-12, 0, 0], Head: [16, 0, -6], upperarm_l: [-18, 0, 20], lowerarm_l: [-38, 0, 0], upperarm_r: [-18, 0, -20], lowerarm_r: [-38, 0, 0], calf_l: [12, 0, 0], calf_r: [10, 0, 0] },
    light2: { spine_01: [-18, 9, 0], spine_02: [-20, 13, 0], spine_03: [-15, 15, 0], Head: [20, -15, 0], upperarm_l: [-22, 0, 26], lowerarm_l: [-32, 0, 0], upperarm_r: [-12, 0, -20], lowerarm_r: [-46, 0, 0], thigh_r: [14, 0, 0], calf_r: [12, 0, 0] },
    light3: { spine_01: [-29, -11, 0], spine_02: [-33, -15, 0], spine_03: [-25, -17, 0], Head: [25, 15, 0], upperarm_l: [-33, 0, 40], lowerarm_l: [-30, 0, 0], upperarm_r: [-25, 0, -35], lowerarm_r: [-30, 0, 0], thigh_l: [-18, 0, 0], calf_l: [24, 0, 0], thigh_r: [31, 0, 0], calf_r: [16, 0, 0] },
    heavy: { spine_01: [-27, 0, 0], spine_02: [-29, 0, 0], Head: [23, 0, 0], upperarm_l: [-29, 0, 38], upperarm_r: [-29, 0, -38], thigh_l: [-12, 0, 0], calf_l: [16, 0, 0], thigh_r: [20, 0, 0], calf_r: [10, 0, 0] },
  },
];

// CIPHER's Blender-built model (public/assets/chars/cipher.glb). Textures are neutral (charcoal cloth,
// white crack / glyph masks); the side palette drives the cloth tint, the glow colour and the glass shards.
// Materials are matched by name (cp_*), so P2 is a pure recolour: no second texture set.
const CIPHER_PAL = [
  { glow: [0.12, 1.0, 0.42], cloth: [0.98, 1.0, 0.98], suit: [0.018, 0.021, 0.019], leather: [0.010, 0.011, 0.012], glass: [0.04, 0.14, 0.07] },
  { glow: [1.0, 0.14, 0.82], cloth: [1.0, 0.88, 1.06], suit: [0.021, 0.018, 0.023], leather: [0.012, 0.010, 0.013], glass: [0.14, 0.04, 0.11] },
] as const;
function applyCipherPalette(model: THREE.Object3D, side: 0 | 1) {
  const pal = CIPHER_PAL[side];
  const glow = new THREE.Color(pal.glow[0], pal.glow[1], pal.glow[2]);
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const raw of mats) {
      const m = raw as THREE.MeshStandardMaterial;
      if (!m || !m.name) continue;
      const n = m.name.split('.')[0];
      if (n === 'cp_cloth') { m.color.setRGB(pal.cloth[0], pal.cloth[1], pal.cloth[2]); m.emissive.copy(glow); m.emissiveIntensity = 1.35; m.roughness = 0.82; m.metalness = 0.02; }
      else if (n === 'cp_lining') { m.color.setRGB(1, 1, 1); m.emissive.copy(glow); m.emissiveIntensity = 1.6; m.roughness = 0.55; m.metalness = 0; }
      else if (n === 'cp_glass') { m.color.setRGB(pal.glass[0], pal.glass[1], pal.glass[2]); m.emissive.copy(glow); m.emissiveIntensity = 1.5; m.roughness = 0.08; m.metalness = 0; }
      else if (n === 'cp_glass_core') { m.color.setRGB(pal.glass[0] * 4, pal.glass[1] * 4, pal.glass[2] * 4); m.emissive.copy(glow); m.emissiveIntensity = 2.4; m.roughness = 0.06; m.metalness = 0; }
      else if (n === 'cp_eye') { m.color.setRGB(0.25, 0.6, 0.35); m.emissive.copy(glow); m.emissiveIntensity = 3.0; m.roughness = 0.05; m.metalness = 0; }
      else if (n === 'cp_suit') { m.color.setRGB(pal.suit[0], pal.suit[1], pal.suit[2]); m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
      else if (n === 'cp_leather') { m.color.setRGB(pal.leather[0], pal.leather[1], pal.leather[2]); m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
      else if (n === 'cp_mask') { m.color.setRGB(0.009, 0.010, 0.012); m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; m.roughness = 0.46; m.metalness = 0.05; }
      else if (n === 'cp_metal') { m.color.setRGB(0.055, 0.060, 0.066); m.emissive.setRGB(0, 0, 0); m.emissiveIntensity = 0; }
    }
  });
}

class FighterRig {
  root = new THREE.Group();
  clips: Record<string, THREE.AnimationClip>;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction> = {};
  currentKey = ''; currentName = ''; current: THREE.AnimationAction | null = null;
  char: CharId;
  side: 0 | 1;
  private hair: THREE.Object3D | null = null;
  private hairBase: THREE.Euler | null = null;
  private model: THREE.Object3D;
  // CIPHER: floating shard blades and orbiting shoulder shards, plus airborne flag for the float lift
  private cparts: { node: THREE.Object3D; pos: THREE.Vector3; quat: THREE.Quaternion; orbit: boolean; axis: THREE.Vector3 }[] = [];
  inAir = false;
  private cloth: { node: THREE.Object3D; rx: number; rz: number; phase: number }[] = [];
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
  // lobby emote layer (procedural bone poses played on top of the relaxed idle)
  emote: EmoteId | null = null; emoteT = 0; emoteLift = 0;
  baseScale = 1;
  private meshes: THREE.Mesh[] = [];
  private shadowsOn = true;
  private mats: { m: THREE.MeshStandardMaterial; col: THREE.Color; inten: number }[] = [];
  private bones = new Map<string, THREE.Object3D>();
  private _pq = new THREE.Quaternion(); private _pm = new THREE.Quaternion(); private _pmi = new THREE.Quaternion();
  private _dm = new THREE.Quaternion(); private _dp = new THREE.Quaternion(); private _qa = new THREE.Quaternion(); private _qb = new THREE.Quaternion();
  private _flashCol = new THREE.Color(1.0, 0.93, 0.88);

  constructor(char: CharId, side: 0 | 1, model: THREE.Object3D, clips: Record<string, THREE.AnimationClip>) {
    this.char = char; this.side = side; this.clips = clips;
    this.model = model;
    this.root.add(model);
    this.root.scale.setScalar(char === 0 ? 0.94 : char === 1 ? 1.12 : char === 3 ? 1.03 : 1.07);
    this.root.scale.y = char === 0 ? 1.0 : char === 1 ? 1.04 : char === 3 ? 1.05 : 1.07;
    this.baseScale = this.root.scale.y;
    this.hair = model.getObjectByName('blastHair') ?? null;
    if (this.hair) this.hairBase = this.hair.rotation.clone();
    if (char === 3) {
      for (const nm of ['cipherBladeL', 'cipherBladeR', 'cipherOrbit', 'cipherOrbit2']) {
        const node = model.getObjectByName(nm);
        if (!node || !node.parent) continue;
        const pq = new THREE.Quaternion(); node.parent.getWorldQuaternion(pq);
        this.cparts.push({ node, pos: node.position.clone(), quat: node.quaternion.clone(), orbit: nm.startsWith('cipherOrbit'), axis: UP.clone().applyQuaternion(pq.invert()).normalize() });
      }
    }
    this.cloth = (model.userData?.clothGroups ?? []) as { node: THREE.Object3D; rx: number; rz: number; phase: number }[];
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
      if (mesh.isMesh) this.meshes.push(mesh);
      const m = mesh.material as THREE.MeshStandardMaterial | undefined;
      if (!m || !m.isMeshStandardMaterial || seen.has(m)) return;
      seen.add(m);
      this.mats.push({ m, col: m.emissive.clone(), inten: m.emissiveIntensity });
      if (m.emissiveIntensity > 0.9) this.baseEmissive.push({ m, base: m.emissiveIntensity });
    });
  }

  faceYaw(target: number) { this.yawTarget = target; }

  /** Toggle shadow casting for cheap lobby walkers (only nearby walkers cast). */
  setShadows(on: boolean) {
    if (this.shadowsOn === on) return;
    this.shadowsOn = on;
    for (const mesh of this.meshes) mesh.castShadow = on;
  }

  /** Clear animation memory when this rig goes off screen, so it starts fresh when picked again. */
  resetDisplay() {
    this.currentKey = ''; this.currentName = ''; this.current = null;
    this.atk = null; this.hitAnim = null; this.special = null; this.specialT = 0; this.dashTicks = 0; this.hitGlow = 0;
    this.ragdoll = false; this.sway = 0; this.swayTarget = 0; this.prevState = ''; this.prevTicks = 0;
    this.emote = null; this.emoteT = 0; this.emoteLift = 0;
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
      const set = MOVE_POSES[c][POSE_OF[move]], k = ATTACK_CLIPS[c][move].k;
      if (k <= 0) { /* the clip carries the whole move */ } else if (ticks < startup) {
        const u = clamp(ticks / Math.max(1, startup - 1), 0, 1);
        const e = u * u * (3 - 2 * u);
        this.applyMix(EMPTY_POSE, set.wind, e, k);
      } else if (ticks < startup + active) {
        const u = clamp((ticks - startup) / Math.max(1, active - 1), 0, 1);
        this.applyMix(set.hit, set.follow, u, k);
      } else {
        const u = clamp((ticks - startup - active) / Math.max(1, recovery), 0, 1);
        const e = u * u * (3 - 2 * u);
        this.applyMix(set.follow, EMPTY_POSE, e, k);
      }
    } else if (this.hitAnim) {
      const { move, ticks, stun } = this.hitAnim;
      const dur = Math.max(8, stun);
      const u = clamp(ticks / dur, 0, 1);
      const env = Math.min(1, 0.55 + ticks * 0.25) * Math.pow(1 - u, 1.25) * (0.75 + 0.25 * Math.exp(-u * 9));
      this.applyMix(HIT_POSES[c][POSE_OF[move]], EMPTY_POSE, 0, env * 0.7);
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
    } else if (this.emote) {
      this.applyEmotePose();
    } else {
      this.emoteLift = 0;
    }
  }

  // Lobby emotes: hand-keyed bone animation layered over the relaxed idle clip.
  // Angles are degrees in character space: +X = left, +Y = up, +Z = forward.
  private applyEmotePose() {
    const id = this.emote;
    if (!id) { this.emoteLift = 0; return; }
    const t = this.emoteT, dur = EMOTE_DUR[id];
    const env = clamp(Math.min(t / 0.28, (dur - t) / 0.34), 0, 1);
    const s = env * env * (3 - 2 * env);
    const pose: Pose = {};
    if (id === 'wave') {
      const w = Math.sin(t * 8.5);
      // one arm straight overhead, forearm sweeping side to side
      pose.upperarm_r = [-160, 0, -26]; pose.lowerarm_r = [-12 + 24 * w, 0, 8 * w]; pose.hand_r = [0, 0, 16 * w];
      pose.upperarm_l = [10, 0, 14]; pose.lowerarm_l = [-22, 0, 0];
      pose.spine_01 = [-3, 0, -3]; pose.spine_02 = [-3, 3 * Math.sin(t * 2.1), -4]; pose.spine_03 = [-2, 5 * Math.sin(t * 2.1), -3];
      pose.Head = [-4, -5 + 4 * Math.sin(t * 2.1), 5];
      pose.thigh_l = [-4, 0, 0]; pose.thigh_r = [4, 0, 0];
      this.emoteLift = 0;
    } else if (id === 'taunt') {
      const w = Math.sin(t * 7.5);
      pose.spine_01 = [7 + 2 * w, 0, 0]; pose.spine_02 = [5, 6 * Math.sin(t * 3.7), 0];
      pose.Head = [5, 0, 7 * Math.sin(t * 3.7)];
      pose.upperarm_l = [-58, 0, 22]; pose.lowerarm_l = [-92 + 30 * w, 0, 0];
      pose.upperarm_r = [-58, 0, -22]; pose.lowerarm_r = [-92 - 30 * w, 0, 0];
      pose.thigh_l = [-8, 0, 0]; pose.calf_l = [12, 0, 0]; pose.thigh_r = [-8, 0, 0]; pose.calf_r = [12, 0, 0];
      this.emoteLift = 0;
    } else if (id === 'sit') {
      pose.thigh_l = [-86, 0, 7]; pose.calf_l = [84, 0, 0]; pose.foot_l = [-6, 0, 0];
      pose.thigh_r = [-86, 0, -7]; pose.calf_r = [84, 0, 0]; pose.foot_r = [-6, 0, 0];
      pose.spine_01 = [7, 0, 0]; pose.spine_02 = [5, 0, 0];
      pose.Head = [2 + 4 * Math.sin(t * 1.5), 0, 0];
      pose.upperarm_l = [6, 0, 12]; pose.lowerarm_l = [-55, 0, 0];
      pose.upperarm_r = [6, 0, -12]; pose.lowerarm_r = [-55, 0, 0];
      this.emoteLift = -0.46 * this.baseScale * s;
    } else {
      // cheer: both arms pumped overhead with a little hop
      const w = Math.sin(t * 10);
      pose.spine_01 = [-5, 0, 0]; pose.spine_02 = [-4, 4 * Math.sin(t * 5), 0]; pose.Head = [-8, 0, 0];
      pose.upperarm_l = [-150 + 10 * w, 0, 28]; pose.lowerarm_l = [-18 - 10 * w, 0, 0];
      pose.upperarm_r = [-150 - 10 * w, 0, -28]; pose.lowerarm_r = [-18 + 10 * w, 0, 0];
      pose.thigh_l = [-8, 0, 0]; pose.calf_l = [14, 0, 0]; pose.thigh_r = [-8, 0, 0]; pose.calf_r = [14, 0, 0];
      this.emoteLift = Math.abs(Math.sin(t * 9)) * 0.11 * this.baseScale * s;
    }
    this.applyMix(EMPTY_POSE, pose, s);
  }

  tick(dt: number) {
    // When the game loop is paused (dt = 0) keep the current pose untouched: re-running the mixer and
    // additive layers with zero delta would stack the same rotations on top of themselves every frame.
    if (dt > 0) {
      this.clock += dt;
      if (this.special) this.specialT += dt; else this.specialT = 0;
      if (this.emote) this.emoteT += dt;
      this.mixer.update(dt);
      if (this.hair) {
        // flame hair grows while the core is out and flickers with the heat
        const k = this.awakenGlow;
        this.hair.scale.set(1.04 + k * 0.22, 1 + k * 0.7, 1.04 + k * 0.22);
        if (this.hairBase) {
          this.hair.rotation.set(this.hairBase.x + Math.sin(this.clock * 5.1 + 1) * 0.02, this.hairBase.y, this.hairBase.z + Math.sin(this.clock * 7.3) * 0.035 * (0.5 + k));
        }
      }
      // cloth sway: Rook's scarf tails trail and flutter in the wind
      for (const c of this.cloth) {
        const k = 1 + this.awakenGlow * 0.7;
        c.node.rotation.x = c.rx + Math.sin(this.clock * 2.2 + c.phase) * 0.085 * k;
        c.node.rotation.z = c.rz + Math.sin(this.clock * 1.55 + c.phase * 1.7) * 0.05 * k;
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
      if (this.char === 3) {
        // levitation: body floats off the floor on pointed toes; blades bob, shoulder shards orbit
        let lift = 0.16 + 0.035 * Math.sin(this.clock * 2.1);
        if (this.ragdoll) lift = 0;
        else if (this.inAir) lift = 0.02;
        else if (this.dashTicks > 0) lift = 0.075 + 0.015 * Math.sin(this.clock * 7);
        else if (this.atk) lift = this.atk.move === 'heavy' ? 0.1 : 0.085;
        else if (this.hitAnim) lift = 0.05;
        else if (this.special) lift = 0.17;
        this.model.position.y = lift * this.baseScale;
        const t = this.clock, glowK = 1 + this.awakenGlow * 0.6;
        for (let k = 0; k < this.cparts.length; k++) {
          const c = this.cparts[k];
          c.node.position.copy(c.pos);
          if (c.orbit) {
            c.node.quaternion.copy(c.quat).premultiply(_q.setFromAxisAngle(c.axis, t * (k === 2 ? 0.9 : -1.35) + k * 1.7));
            c.node.position.y += Math.sin(t * 1.9 + k) * 0.035 * glowK;
            c.node.scale.setScalar(1 + this.awakenGlow * 0.35);
          } else {
            c.node.position.y += Math.sin(t * 2.2 + k * 1.4) * 0.022 * glowK;
            c.node.position.z += Math.sin(t * 1.6 + k) * 0.014;
            c.node.quaternion.copy(c.quat).multiply(_q.setFromAxisAngle(AX_Z, Math.sin(t * 1.8 + k * 2.1) * 0.09));
            c.node.scale.setScalar(1 + this.awakenGlow * 0.16);
          }
        }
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

export interface LobbyCtx {
  playerX: number; playerZ: number; playerYaw: number; playerSpeed: number; playerMoving: boolean;
  playerEmote: EmoteId | null; playerEmoteT: number; playerFirstPerson: boolean;
  actors: LobbyActor[];
  duelActive: boolean;
  hiddenId: string | null;
}
export interface StageCtx {
  dt: number; time: number;
  view: MatchState; mode: 'menu' | 'ai' | 'local' | 'online' | 'roam';
  lobby?: LobbyCtx | null;
  roamChar?: CharId;
}

interface WalkerLabel { sprite: THREE.Sprite; tex: THREE.CanvasTexture; key: string; }
const CHAR_ACCENT = ['#b48cff', '#ffb066', '#ff8a4a', '#3dff8a'];

export class FighterStage {
  private rigs: FighterRig[] = [];
  private rigFor(char: CharId, side: 0 | 1): FighterRig { return this.rigs[char * 2 + side]; }
  private qYaw = new THREE.Quaternion(); private qUp = new THREE.Quaternion(); private qOut = new THREE.Quaternion();
  private torso = new THREE.Vector3();
  loaded = false;
  error: string | null = null;

  private models: (THREE.Object3D | null)[] = [];
  private maxAniso = 8;
  private scene: THREE.Scene | null = null;
  private builder: ((char: CharId, side: 0 | 1, lite: boolean) => FighterRig) | null = null;
  // Lobby walkers: lightweight clones (shared geometry, no per-walker material clones, shadows off by default).
  // Each actor keeps its own rig so two walkers with the same fighter never share a body.
  private walkers = new Map<string, FighterRig>();
  private labels = new Map<FighterRig, WalkerLabel>();

  private walkerFor(actor: LobbyActor): FighterRig {
    const key = actor.id + '|' + actor.char + '|' + actor.side;
    let rig = this.walkers.get(key);
    if (!rig && this.builder) {
      rig = this.builder(actor.char, actor.side, true);
      rig.root.visible = false;
      rig.faceYaw(actor.dyaw); rig.yaw = actor.dyaw;
      this.scene?.add(rig.root);
      this.walkers.set(key, rig);
    }
    return rig as FighterRig;
  }

  private syncLabel(rig: FighterRig, actor: LobbyActor) {
    const key = actor.name + '|' + (actor.online ? 'o' : 'a') + '|' + actor.char;
    let lab = this.labels.get(rig);
    if (lab && lab.key === key) { lab.sprite.visible = true; return; }
    if (!lab) {
      const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(1.55, 0.39, 1);
      sprite.renderOrder = 4;
      rig.root.add(sprite);
      lab = { sprite, tex, key: '' };
      this.labels.set(rig, lab);
    } else if (lab.key) {
      const mat = lab.sprite.material as THREE.SpriteMaterial;
      if (mat.map && mat.map !== lab.tex) mat.map.dispose();
    }
    const canvas = lab.tex.image as HTMLCanvasElement;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, 256, 64);
    g.font = '700 26px ui-monospace, Menlo, Consolas, monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(4,8,18,0.88)'; g.strokeText(actor.name, 128, 27);
    g.fillStyle = actor.online ? '#e6f8ff' : '#ecebf5'; g.fillText(actor.name, 128, 27);
    g.fillStyle = actor.online ? '#7fe6ff' : (CHAR_ACCENT[actor.char] ?? '#ffffff');
    const w = Math.min(120, 20 + actor.name.length * 12);
    g.fillRect(128 - w / 2, 46, w, 4);
    if (actor.online) { g.beginPath(); g.arc(128 - w / 2 - 12, 48, 4.5, 0, Math.PI * 2); g.fill(); }
    lab.tex.needsUpdate = true;
    lab.key = key;
    lab.sprite.visible = true;
    lab.sprite.position.set(0, actor.char === 0 ? 2.14 : actor.char === 1 ? 2.2 : actor.char === 3 ? 2.42 : 2.3, 0);
  }

  async load(scene: THREE.Scene, onProgress?: (loaded: number, total: number) => void) {
    try {
      const loader = new GLTFLoader();
      // Real byte progress across the five GLB downloads (sizes are the shipped file sizes).
      const files: [string, number][] = [
        ['/assets/chars/rook.glb', 2190936],
        ['/assets/chars/cable.glb', 2116612],
        ['/assets/chars/blastforge.glb', 1970364],
        ['/assets/chars/cipher.glb', 938296],
        ['/assets/anim/clips.glb', 1727968],
      ];
      const totalBytes = files.reduce((n, f) => n + f[1], 0);
      const got = files.map(() => 0);
      const report = () => onProgress?.(got.reduce((n, v) => n + v, 0), totalBytes);
      // Settled per file: a missing or broken model never blocks the loader or the menu.
      //  - CIPHER's own GLB missing/broken -> CIPHER falls back to the old Blastforge body + code gear.
      //  - clips.glb or a base body missing -> the old path (no rigged bodies; FX still draw).
      const results = await Promise.allSettled(files.map(([url, size], i) => new Promise<any>((resolve, reject) => {
        loader.load(url, (gltf) => { got[i] = size; report(); resolve(gltf); }, (ev) => {
          const loaded = Number((ev as ProgressEvent)?.loaded) || 0;
          const next = Math.min(size, loaded);
          if (next > got[i]) { got[i] = next; report(); }
        }, (err) => { got[i] = size; report(); reject(err); });
      })));
      const gltfAt = (i: number): any => (results[i].status === 'fulfilled' ? (results[i] as PromiseFulfilledResult<any>).value : null);
      const rookG = gltfAt(0), cableG = gltfAt(1), blastG = gltfAt(2), cipherG = gltfAt(3), clipGltf = gltfAt(4);
      for (let i = 0; i < files.length; i++) {
        if (results[i].status === 'rejected') console.warn('fighter asset failed, using fallback:', files[i][0], (results[i] as PromiseRejectedResult).reason);
      }
      if (!rookG || !cableG || !blastG || !clipGltf) {
        this.loaded = false;
        this.error = 'fighter assets incomplete: ' + files.filter((_, i) => results[i].status === 'rejected').map((f) => f[0]).join(', ');
        console.error('fighter stage load failed', this.error);
        return;
      }
      this.models = [rookG.scene, cableG.scene, blastG.scene, cipherG ? cipherG.scene : null];
      const clips: Record<string, THREE.AnimationClip> = {};
      for (const c of clipGltf.animations) clips[c.name] = c;
      const make = (char: CharId, side: 0 | 1, lite: boolean): FighterRig => {
        // CIPHER: own Blender-built model when present, else the old Blastforge body + code-built gear
        const useOldCipher = char === 3 && !this.models[3];
        const model = cloneSkinned((this.models[char === 3 && useOldCipher ? 2 : char] ?? this.models[2])!);
        const mag = side === 1;
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = !lite; mesh.receiveShadow = !lite; mesh.frustumCulled = false;
          if (lite && char !== 3) return;
          const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
          mesh.material = mat;
          const n = (mat.name || '').toLowerCase();
          if (mat.map) { mat.map.anisotropy = this.maxAniso; }
          if (mat.normalMap) { mat.normalMap.anisotropy = this.maxAniso; }
          if (char === 3 && useOldCipher) {
            // old CIPHER fallback: matte black technical fabric (violet-black on P2)
            if (n.includes('outfit')) {
              mat.color.setRGB(mag ? 0.42 : 0.34, mag ? 0.33 : 0.36, mag ? 0.6 : 0.42);
              mat.roughness = 0.8; mat.metalness = 0.06; mat.envMapIntensity = 0.95;
              mat.emissive.setHex(0x000000); mat.emissiveIntensity = 0;
            } else if (n.includes('hands')) {
              mat.color.setRGB(0.13, 0.13, 0.15); mat.roughness = 0.62; mat.metalness = 0.1; mat.envMapIntensity = 0.6;
            } else if (n.includes('head')) {
              mat.color.setRGB(0.16, 0.16, 0.19); mat.roughness = 0.6; mat.metalness = 0.05; mat.envMapIntensity = 0.5;
              mat.emissive.setHex(0x000000); mat.emissiveIntensity = 0;
            } else if (n.includes('eyes')) {
              mat.color.setRGB(0.04, 0.04, 0.05); mat.roughness = 0.3; mat.emissive.setHex(0x000000); mat.emissiveIntensity = 0;
            } else if (n.includes('hair')) {
              mat.color.setRGB(0.06, 0.06, 0.07); mat.roughness = 0.8; mat.envMapIntensity = 0.4;
            }
            return;
          }
          if (n.includes('outfit')) {
            mat.envMapIntensity = 1.25;
            if (char === 0) { mat.color.setRGB(1.78, 1.56, 2.02); mat.emissive.setHex(0x1b0e36); mat.emissiveIntensity = 0.34; mat.roughness = 0.7; }
            if (char === 1) { mat.color.setRGB(1.14, 1.1, 1.06); mat.envMapIntensity = 1.35; mat.roughness = 0.66; }
            if (char === 2) { mat.envMapIntensity = 1.4; mat.color.setRGB(1.12, 1.1, 1.14); if (side === 1) mat.color.setRGB(0.9, 0.98, 1.12); }
          } else if (n.includes('hands')) {
            mat.envMapIntensity = 0.9;
            if (char === 0) { mat.color.setRGB(1.3, 1.2, 1.45); mat.emissive.setHex(0x130928); mat.emissiveIntensity = 0.2; }
            if (char === 2 && side === 1) mat.color.setRGB(0.84, 0.92, 1.06);
          } else if (n.includes('head')) {
            mat.envMapIntensity = 0.6; mat.roughness = 0.6; mat.metalness = 0.0;
          } else if (n.includes('eyes')) {
            mat.envMapIntensity = 0.85; mat.roughness = 0.28;
          } else if (n.includes('hair')) {
            mat.envMapIntensity = 0.45; mat.roughness = 0.8;
          }
        });
        if (char === 3 && !useOldCipher) applyCipherPalette(model, side);
        else if (char === 0) dressRook(model, side); else if (char === 1) dressCable(model, side); else if (char === 2) dressBlastforge(model, side); else dressCipher(model, side);
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = !lite; mesh.receiveShadow = !lite; mesh.frustumCulled = false;
          if (lite) return;
          const m = mesh.material as THREE.MeshStandardMaterial;
          if (m && m.normalMap) m.normalMap.anisotropy = this.maxAniso;
        });
        const rig = new FighterRig(char, side, model, clips);
        if (lite) rig.setShadows(false);
        return rig;
      };
      this.builder = make;
      this.scene = scene;
      this.rigs = [];
      for (const char of [0, 1, 2, 3] as CharId[]) {
        for (const side of [0, 1] as (0 | 1)[]) {
          const rig = make(char, side, false);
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

  private fightState(rig: FighterRig, f: FighterState, phase: string, winner: number) {
    const clips = rig.clips;
    rig.atk = null; rig.hitAnim = null; rig.special = null; rig.dashTicks = 0; rig.hitGlow = 0;
    rig.emote = null; rig.emoteT = 0; rig.emoteLift = 0;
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
      rig.inAir = false;
      if (f.hp <= 0) {
        rig.play('ko', { once: true, timeScale: 1.15, fade: 0.06, key: 'rag:ko' });
      } else {
        rig.play('knockback', { once: true, timeScale: 1.45, fade: 0.06, key: 'rag:kb' });
      }
      rig.prevState = 'ragdoll'; rig.prevTicks = f.stateTicks;
      return;
    }
    rig.ragdoll = false;
    rig.inAir = f.y > 0.02 || f.state === 'airslam';
    rig.root.position.set(f.x, f.y, 0);
    rig.faceYaw(f.facing * Math.PI * 0.5);
    const st = f.state;
    let sway = 0;
    if (st === 'attack' && f.attack) {
      const name = f.attack;
      const mv = MOVES[f.char][name];
      const ac = ATTACK_CLIPS[f.char][name];
      const clip = clips[ac.clip];
      const dur = clip?.duration ?? 0.8;
      const totalSec = moveTotal(mv) / 60;
      const startupSec = mv.startup / 60;
      const contactT = ac.at * dur;
      // fit the clip to the sim move, but keep punches readable (cap the playback speed)
      let ts = Math.min(dur / totalSec, 2.3);
      let startAt = contactT - startupSec * ts;
      if (startAt < 0) {
        // clip would reach its peak before the sim hit: slow it so contact and hit line up
        ts = contactT / Math.max(0.08, startupSec);
        startAt = 0;
      }
      rig.play(ac.clip, { once: true, timeScale: ts, startAt, fade: 0.07, key: 'atk:' + name });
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
      const clipName = hitMove === 'light3' || hitMove === 'air' ? 'knockback' : hitMove === 'light2' ? 'hit_head' : 'hit';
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
        const scale = this.charScale(f.char);
        const won = (phase === 'roundOver' || phase === 'matchOver') && f.hp > 0 && winner === rig.side;
        if (won) {
          const w = WIN_CLIP[f.char];
          rig.play(w, { fade: 0.35, timeScale: 1, key: 'win', once: w === 'victory' || w === 'victory2' });
        } else if (phase === 'intro' && f.stateTicks < 84) {
          rig.play(INTRO_CLIP[f.char], { fade: 0.3, timeScale: 1, once: f.char === 2, key: 'intro' });
        } else if (f.y > 0.05) {
          rig.play(AIR_CLIP[f.char], { fade: 0.1, timeScale: 1.2, key: 'air' });
        } else if (sp > 0.45 && Math.sign(f.vx) !== f.facing) {
          rig.play('walk_back', { fade: 0.14, timeScale: clamp(sp / (1.9 * scale), 0.8, 2.4) });
        } else if (sp > 0.45) {
          this.gait(rig, sp, scale);
        } else if (f.awakenTicks > 0) {
          rig.play('awaken_idle', { fade: 0.25, timeScale: 1.0 });
          sway = 0.7;
        } else {
          rig.play(IDLE_CLIP[f.char], { fade: 0.22, timeScale: 1.0 });
          sway = 1;
        }
      }
    }
    rig.swayTarget = sway;
    rig.prevState = st; rig.prevTicks = f.stateTicks;
  }

  private charScale(c: CharId): number { return c === 0 ? 0.94 : c === 1 ? 1.12 : c === 3 ? 1.03 : 1.07; }

  // Place and animate one lobby walker (AI or remote player) on a lightweight rig.
  private placeWalker(rig: FighterRig, actor: LobbyActor, focusX: number, focusZ: number) {
    rig.root.visible = true;
    rig.ragdoll = false;
    const jumped = Math.abs(rig.root.position.x - actor.dx) + Math.abs(rig.root.position.z - actor.dz) > 3;
    if (jumped) rig.yaw = actor.dyaw;
    rig.yaw = actor.dyaw; rig.yawTarget = actor.dyaw;
    rig.root.position.set(actor.dx, 0, actor.dz);
    rig.root.quaternion.setFromAxisAngle(UP, actor.dyaw);
    if (actor.emote) { rig.emote = actor.emote; rig.emoteT = actor.emoteT; }
    else if (rig.emote) { rig.emote = null; rig.emoteT = 0; } 
    if (actor.emote) {
      if (rig.currentKey !== 'idle') rig.play('idle', { fade: 0.25, timeScale: 1.0 });
      rig.swayTarget = 0.35;
    } else if (actor.dmoving) {
      this.gait(rig, Math.max(0.85, actor.dspeed), this.charScale(rig.char));
      rig.swayTarget = 0;
    } else {
      if (rig.currentKey !== 'idle') rig.play('idle', { fade: 0.32, timeScale: 1.0 });
      rig.swayTarget = 1;
    }
    rig.root.position.y = rig.emoteLift;
    // only walkers close to the action cast a shadow; distant ones stay cheap
    rig.setShadows(Math.hypot(actor.dx - focusX, actor.dz - focusZ) < 4.6);
    this.syncLabel(rig, actor);
  }

  update(ctx: StageCtx) {
    if (!this.rigs.length) return;
    const dt = Math.min(0.05, Math.max(0, ctx.dt));
    const lobby = ctx.lobby ?? null;
    let a: FighterRig, b: FighterRig;
    if (ctx.mode === 'roam') {
      a = this.rigFor(ctx.roamChar ?? 0, 0);
      b = a;
    } else {
      a = this.rigFor(ctx.view.f[0].char, 0); b = this.rigFor(ctx.view.f[1].char, 1);
    }
    // lobby walkers: live in ROAM and keep walking behind a duel that started in the lobby
    const usedWalkers = new Set<FighterRig>();
    const focusX = lobby ? lobby.playerX : 0, focusZ = lobby ? lobby.playerZ : 0;
    if (lobby) {
      for (const actor of lobby.actors) {
        if (actor.id === lobby.hiddenId) continue;
        const wr = this.walkerFor(actor);
        if (!wr) continue;
        usedWalkers.add(wr);
        this.placeWalker(wr, actor, focusX, focusZ);
      }
    }
    for (const rig of this.rigs) {
      if (rig === a || rig === b) rig.root.visible = true;
      else if (rig.root.visible) { rig.root.visible = false; rig.resetDisplay(); }
    }
    for (const wr of this.walkers.values()) {
      if (!usedWalkers.has(wr) && wr.root.visible) { wr.root.visible = false; wr.resetDisplay(); }
    }
    // keep the walker pool bounded when remote players come and go
    if (this.walkers.size > 10) {
      for (const [key, wr] of this.walkers) {
        if (this.walkers.size <= 8) break;
        if (usedWalkers.has(wr)) continue;
        this.scene?.remove(wr.root);
        const lab = this.labels.get(wr);
        if (lab) { this.labels.delete(wr); lab.tex.dispose(); }
        this.walkers.delete(key);
      }
    }
    if (ctx.mode === 'roam' && lobby) {
      // the player's own fighter
      if (lobby.playerFirstPerson) {
        a.root.visible = false; a.emote = null; a.emoteLift = 0;
        for (const wr of usedWalkers) wr.tick(dt);
        return;
      }
      a.root.visible = true;
      this.place(a, lobby.playerX, 0, lobby.playerZ, lobby.playerYaw);
      if (lobby.playerEmote) { a.emote = lobby.playerEmote; a.emoteT = lobby.playerEmoteT; }
      else { a.emote = null; a.emoteT = 0; }
      if (a.emote) {
        if (a.currentKey !== 'idle') a.play('idle', { fade: 0.25, timeScale: 1.0 });
        a.swayTarget = 0.35;
      } else if (lobby.playerSpeed > 0.45) {
        this.gait(a, lobby.playerSpeed, this.charScale(a.char));
        a.swayTarget = 0;
      } else {
        if (a.currentKey !== 'idle') a.play('idle', { fade: 0.25, timeScale: 1.0 });
        a.swayTarget = 1;
      }
      a.root.position.y = a.emoteLift;
      a.tick(dt);
      for (const wr of usedWalkers) wr.tick(dt);
      return;
    }
    if (ctx.mode === 'menu') {
      const x0 = ctx.view.f[0].x, x1 = ctx.view.f[1].x;
      this.place(a, x0, 0, 0, x0 <= x1 ? 0.86 : -0.86);
      this.place(b, x1, 0, 0, x1 >= x0 ? -0.86 : 0.86);
      a.play(IDLE_CLIP[a.char], { fade: 0.3, timeScale: 0.9 }); a.swayTarget = 1;
      b.play(IDLE_CLIP[b.char], { fade: 0.3, timeScale: 0.85 }); b.swayTarget = 1;
      a.tick(dt); b.tick(dt);
      return;
    }
    // duel: the fighters are driven by the sim; lobby walkers keep roaming behind them
    for (const wr of usedWalkers) wr.tick(dt);
    for (const rig of [a, b]) {
      const f = ctx.view.f[rig.side];
      this.fightState(rig, f, ctx.view.phase, ctx.view.winner);
      const aw = f.awakenTicks > 0;
      rig.awakenGlow = lerp(rig.awakenGlow, aw ? 1 : 0, 1 - Math.exp(-dt * 5));
      rig.tick(dt);
    }
  }
}
