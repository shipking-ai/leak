// Puts fighters on screen for the duel, the menu and the online lobby: reads the simulation state each frame and
// tells each body what to do. The animation itself lives in fighter.ts and anim.ts.
import * as THREE from 'three';
import type { FighterState, MatchState } from '../sim';
import type { EmoteId, LobbyActor } from '../lobby';
import { CharId, MoveId, MOVES } from './moves';
import { Fighter, FighterAssets, StrikeOpts } from './fighter';
import { clamp } from './anim';

/** clip, fraction of the clip where it connects, and what the body does around it */
export interface StrikeDef extends StrikeOpts { clip: string; at: number; }
export const STRIKES: Record<CharId, Record<MoveId, StrikeDef>> = [
  { // ROOK: kickboxer with a wrong right arm. Snappy, always turning.
    light1: { clip: 'jab_l', at: 0.5, limb: 'hand_l', lunge: 0.12 },
    light2: { clip: 'cross', at: 0.29, limb: 'hand_r', lunge: 0.2, add: { spine_02: [6, 14, 0], spine_03: [4, 12, 0] } },
    light3: { clip: 'kick_round', at: 0.32, limb: 'foot_r', hop: 0.16, lunge: 0.22 },
    heavy: { clip: 'blast', at: 0.45, limb: 'hand_r', lunge: 0.25, add: { spine_01: [10, 8, 0], upperarm_l: [40, 0, -20] } },
    launcher: { clip: 'kick_front', at: 0.32, limb: 'foot_r', hop: 0.22, flip: 0, add: { spine_01: [-14, 0, 0], spine_02: [-10, 0, 0] } },
    throw: { clip: 'hook', at: 0.62, limb: 'hand_r', lunge: 0.2 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [18, 0, 0] } },
  },
  { // CABLE: wrestler's shoulders. Every hit starts at the hips.
    light1: { clip: 'jab_r', at: 0.38, limb: 'hand_r', lunge: 0.14, add: { spine_02: [6, 8, 0] } },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.2, add: { spine_01: [4, 10, 0], spine_03: [0, 10, 0] } },
    light3: { clip: 'overhead', at: 0.52, limb: 'hand_r', lunge: 0.3, hop: 0.1, add: { spine_01: [12, 0, 0] } },
    heavy: { clip: 'ground_pound', at: 0.27, limb: 'hand_r', hop: 0.55 },
    launcher: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.2, add: { spine_01: [-12, 0, 0] } },
    throw: { clip: 'hook', at: 0.64, limb: 'hand_r', lunge: 0.25 },
    air: { clip: 'jump_attack', at: 0.54, limb: 'hand_r' },
  },
  { // BLASTFORGE: a siege engine. Slow coil, no wasted motion, floor shakes.
    light1: { clip: 'cross', at: 0.29, limb: 'hand_r', lunge: 0.14, add: { spine_02: [4, 10, 0] } },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.18, add: { spine_01: [6, 12, 0] } },
    light3: { clip: 'kick_front', at: 0.32, limb: 'foot_r', lunge: 0.3, add: { spine_01: [-8, 0, 0] } },
    heavy: { clip: 'overhead', at: 0.56, limb: 'hand_r', hop: 0.12, lunge: 0.3, add: { spine_01: [14, 0, 0], spine_02: [10, 0, 0] } },
    launcher: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.2, add: { spine_01: [-14, 0, 0] } },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_r', lunge: 0.2 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [24, 0, 0] } },
  },
  { // CIPHER: never touches the floor. Cuts, spins, unfolds.
    light1: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.2 },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.22, spin: 360 },
    light3: { clip: 'dual_cross', at: 0.39, limb: 'hand_r', lunge: 0.3, hop: 0.15 },
    heavy: { clip: 'dual_cross', at: 0.39, limb: 'hand_r', lunge: 0.35, spin: -360, hop: 0.2 },
    launcher: { clip: 'kick_spin', at: 0.38, limb: 'foot_r', hop: 0.4 },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'dual_cross', at: 0.39, limb: 'hand_r', add: { pelvis: [30, 0, 0] } },
  },
  { // BLOOD KING: straight-backed and unhurried. Every blow is a sentence.
    light1: { clip: 'jab_r', at: 0.38, limb: 'hand_r', lunge: 0.14, add: { spine_01: [-4, 8, 0] } },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.2, add: { spine_01: [2, 12, 0] } },
    light3: { clip: 'kick_front', at: 0.32, limb: 'foot_r', lunge: 0.32, add: { spine_01: [-12, 0, 0] } },
    heavy: { clip: 'overhead', at: 0.56, limb: 'hand_r', hop: 0.2, lunge: 0.35, add: { spine_01: [16, 0, 0], spine_02: [12, 0, 0] } },
    launcher: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.22, add: { spine_01: [-16, 0, 0] } },
    throw: { clip: 'hook', at: 0.64, limb: 'hand_r', lunge: 0.25 },
    air: { clip: 'jump_attack', at: 0.54, limb: 'hand_r' },
  },
  { // VOLTSTRIKE: quick feet, everything whips. The body arrives before you see it leave.
    light1: { clip: 'jab_l', at: 0.5, limb: 'hand_l', lunge: 0.18, add: { spine_02: [4, -10, 0] } },
    light2: { clip: 'dual_cross', at: 0.39, limb: 'hand_r', lunge: 0.24, add: { spine_01: [6, 10, 0] } },
    light3: { clip: 'kick_spin', at: 0.38, limb: 'foot_r', hop: 0.2, lunge: 0.28 },
    heavy: { clip: 'blast', at: 0.45, limb: 'hand_r', lunge: 0.4, hop: 0.12, add: { spine_01: [12, 16, 0], spine_02: [8, 14, 0], upperarm_l: [30, 0, -24] } },
    launcher: { clip: 'kick_front', at: 0.32, limb: 'foot_r', hop: 0.36, add: { spine_01: [-18, 0, 0], spine_02: [-12, 0, 0] } },
    throw: { clip: 'hook', at: 0.62, limb: 'hand_r', lunge: 0.24 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [26, 0, 0] } },
  },
  { // HALF SWORD: fencer's feet, prisoner's temper. The cut is always shorter than it looks, then the other half arrives.
    light1: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.2 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.24 },
    light3: { clip: 'sword_c', at: 0.4, limb: 'hand_r', lunge: 0.32 },
    heavy: { clip: 'slam2h', at: 0.45, limb: 'hand_r', lunge: 0.35, hop: 0.16 },
    launcher: { clip: 'swing2h', at: 0.34, limb: 'hand_r', lunge: 0.22, add: { spine_01: [-16, 0, 0], spine_02: [-10, 0, 0] } },
    throw: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'sword_b', at: 0.44, limb: 'hand_r', add: { pelvis: [24, 0, 0] } },
  },
  { // COLDFORGE: no wind-up you can read and no follow-through he needs.
    light1: { clip: 'cross', at: 0.29, limb: 'hand_r', lunge: 0.14, add: { spine_01: [-4, 8, 0] } },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.18, add: { spine_01: [0, 12, 0] } },
    light3: { clip: 'ground_pound', at: 0.27, limb: 'hand_r', lunge: 0.28, hop: 0.12 },
    heavy: { clip: 'overhead', at: 0.56, limb: 'hand_r', lunge: 0.3, hop: 0.1, add: { spine_01: [14, 0, 0], spine_02: [10, 0, 0] } },
    launcher: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.2, add: { spine_01: [-14, 0, 0] } },
    throw: { clip: 'hook', at: 0.64, limb: 'hand_r', lunge: 0.22 },
    air: { clip: 'jump_attack', at: 0.54, limb: 'hand_r' },
  },
  { // EPOCHUS: he gestures, and it happens to you.
    light1: { clip: 'dual_combo', at: 0.6, limb: 'hand_r', lunge: 0.14, add: { spine_01: [-4, 0, 0] } },
    light2: { clip: 'hook', at: 0.64, limb: 'hand_l', lunge: 0.16, add: { spine_01: [-4, 10, 0] } },
    light3: { clip: 'blast', at: 0.45, limb: 'hand_r', lunge: 0.2, add: { spine_01: [-4, 10, 0] } },
    heavy: { clip: 'ground_pound', at: 0.27, limb: 'hand_r', hop: 0.7 },
    launcher: { clip: 'power_burst', at: 0.5, limb: 'hand_r', hop: 0.3, add: { spine_01: [-12, 0, 0] } },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'overhead', at: 0.52, limb: 'hand_r' },
  },
  { // LAVA EYES: no two strikes from the same school. Boxing, then a low kick, then a spinning heel.
    light1: { clip: 'jab_l', at: 0.5, limb: 'hand_l', lunge: 0.2, add: { spine_01: [4, -12, 0] } },
    light2: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.2 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.28, spin: 360, hop: 0.16 },
    heavy: { clip: 'jump_attack', at: 0.54, limb: 'hand_r', lunge: 0.4, hop: 0.5, spin: 360 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.2, hop: 0.34, flip: -360 },
    throw: { clip: 'dual_cross', at: 0.39, limb: 'hand_r', lunge: 0.22 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [18, 0, 0] } },
  },
  { // SKULL BASH: red arm breaks the guard, green arm finds the gap, and then the head comes down.
    light1: { clip: 'hook', at: 0.64, limb: 'hand_r', lunge: 0.18, add: { spine_01: [8, 16, 0], spine_02: [6, 12, 0] } },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.2, add: { spine_01: [6, -16, 0], spine_02: [4, -12, 0] } },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.34, hop: 0.06, add: { spine_01: [20, 0, 0], spine_02: [16, 0, 0], Head: [22, 0, 0] } },
    heavy: { clip: 'overhead', at: 0.56, limb: 'hand_r', lunge: 0.34, hop: 0.24, add: { spine_01: [20, 0, 0], spine_02: [14, 0, 0] } },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_l', lunge: 0.2, hop: 0.14, add: { spine_01: [-16, 0, 0], spine_02: [-12, 0, 0] } },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.26 },
    air: { clip: 'overhead', at: 0.52, limb: 'hand_r', add: { spine_01: [22, 0, 0] } },
  },
  { // SHIP KING: the anchor does the talking. Wide, heavy, and far too quick for what it weighs.
    light1: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.3 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.32 },
    light3: { clip: 'swing2h', at: 0.34, limb: 'hand_r', lunge: 0.4, spin: 360 },
    heavy: { clip: 'slam2h', at: 0.45, limb: 'hand_r', lunge: 0.5, hop: 0.5 },
    launcher: { clip: 'swing2h', at: 0.34, limb: 'hand_r', lunge: 0.26, hop: 0.2, add: { spine_01: [-18, 0, 0], spine_02: [-12, 0, 0] } },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'sword_b', at: 0.44, limb: 'hand_r', add: { pelvis: [26, 0, 0] } },
  },
  { // WOCKEE: one hand, no effort. The sword has already moved by the time anybody looks.
    light1: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.4 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.42 },
    light3: { clip: 'sword_c', at: 0.68, limb: 'hand_r', lunge: 0.5, spin: 360 },
    heavy: { clip: 'sword_dash', at: 0.2, limb: 'hand_r', lunge: 0.9 },
    launcher: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.3, hop: 0.24, add: { spine_01: [-18, 0, 0], spine_02: [-12, 0, 0] } },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'sword_a', at: 0.5, limb: 'hand_r', add: { pelvis: [26, 0, 0] } },
  },
  { // CASSIAN: short, tidy, and done with the heel of the pistol
    light1: { clip: 'jab_l', at: 0.44, limb: 'hand_l', lunge: 0.2 },
    light2: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24, add: { spine_01: [6, 10, 0] } },
    light3: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.26 },
    heavy: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.5, spin: 360 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.24, hop: 0.2, add: { spine_01: [-14, 0, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.22 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [22, 0, 0] } },
  },
  { // SILHOUETTE: one sword to open them, the other already on its way
    light1: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.34 },
    light2: { clip: 'dual_cross', at: 0.39, limb: 'hand_l', lunge: 0.34 },
    light3: { clip: 'sword_c', at: 0.68, limb: 'hand_r', lunge: 0.42, spin: 360 },
    heavy: { clip: 'sword_dash', at: 0.2, limb: 'hand_r', lunge: 0.95 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.26, hop: 0.34 },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', add: { pelvis: [24, 0, 0] } },
  },
  { // THE WIDOW: she barely uses her hands
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.2 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.22 },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.52, limb: 'hand_r', lunge: 0.4, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.24 },
    throw: { clip: 'blast', at: 0.45, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // VEX: wrists, mostly, and then a boot
    light1: { clip: 'dual_cross', at: 0.39, limb: 'hand_l', lunge: 0.24 },
    light2: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.34, spin: 360 },
    heavy: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.9, spin: 360 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.26, hop: 0.34, add: { spine_01: [-16, 0, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [26, 0, 0] } },
  },
  { // GUNNER: he swings it like a fence post
    light1: { clip: 'jab_l', at: 0.44, limb: 'hand_l', lunge: 0.2 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.24, add: { spine_01: [8, 14, 0] } },
    light3: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.46, hop: 0.2 },
    launcher: { clip: 'hook', at: 0.34, limb: 'hand_r', lunge: 0.22, hop: 0.12, add: { spine_01: [-12, 10, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.22 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [18, 0, 0] } },
  },
  { // ECHO: long hooks with the blade, and her feet
    light1: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.26 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.34 },
    heavy: { clip: 'sword_c', at: 0.68, limb: 'hand_r', lunge: 0.8, spin: 360 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.26, hop: 0.3, add: { spine_01: [-16, 0, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'sword_a', at: 0.5, limb: 'hand_r', add: { pelvis: [24, 0, 0] } },
  },
  { // MARCUS: straight lines, nothing extra
    light1: { clip: 'jab_l', at: 0.44, limb: 'hand_l', lunge: 0.24 },
    light2: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.3, add: { spine_01: [8, 14, 0] } },
    heavy: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.95, add: { spine_01: [14, 8, 0] } },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.24, hop: 0.16 },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [20, 0, 0] } },
  },
  { // REFLECT: the left hand is polite, the right one is not his
    light1: { clip: 'jab_l', at: 0.44, limb: 'hand_l', lunge: 0.22 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.32, spin: 360 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.6, hop: 0.24 },
    launcher: { clip: 'hook', at: 0.34, limb: 'hand_r', lunge: 0.24, hop: 0.2, add: { spine_01: [-14, 10, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [18, 0, 0] } },
  },
  { // GRAVITY KID: swings like his hands weigh a hundred kilos, because they do
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24, add: { spine_01: [6, 8, 0] } },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.32 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.34, add: { spine_01: [8, 0, 0] } },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // VOIDBANE: every cut goes all the way round
    light1: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.26 },
    light2: { clip: 'sword_a', at: 0.5, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'swing2h', at: 0.6, limb: 'hand_r', lunge: 0.32, spin: 360 },
    heavy: { clip: 'sword_c', at: 0.68, limb: 'hand_r', lunge: 0.7, spin: 360 },
    launcher: { clip: 'swing2h', at: 0.6, limb: 'hand_r', lunge: 0.24, hop: 0.24, add: { spine_01: [-16, 0, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'sword_c', at: 0.68, limb: 'hand_r', add: { pelvis: [20, 0, 0] } },
  },
  { // SPINOVER: the blades are on his forearms, so everything is an elbow and a turn
    light1: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.3 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.32 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.34, spin: 360 },
    heavy: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.9, spin: 360 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.26, hop: 0.36, add: { spine_01: [-18, 0, 0] } },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [26, 0, 0] } },
  },
  { // OG BLASTFORGE
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.32 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // AU BLASTFORGE
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // SUPERIOR
    light1: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.26 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.32, spin: 360 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // FORGE-88
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.26 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.32, spin: 360 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.24, hop: 0.34, add: { spine_01: [-16, 0, 0] } },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // DEMON-666
    light1: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.32 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'hook', at: 0.29, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // ROBO-FORGE
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.32 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // PLANET PRIME
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'ground_pound', at: 0.73, limb: 'hand_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // WEAK BLASTFORGE
    light1: { clip: 'jab_r', at: 0.3, limb: 'hand_r', lunge: 0.22 },
    light2: { clip: 'jab_l', at: 0.44, limb: 'hand_l', lunge: 0.22 },
    light3: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.26 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.5 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.2, hop: 0.2 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.2 },
    air: { clip: 'kick_side', at: 0.32, limb: 'foot_r', add: { pelvis: [20, 0, 0] } },
  },
  { // ATOMIC FUSION
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_side', at: 0.32, limb: 'foot_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // OBLIVION
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.3 },
    light3: { clip: 'dual_cross', at: 0.65, limb: 'hand_r', lunge: 0.32 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // ANTE
    light1: { clip: 'jab_r', at: 0.3, limb: 'hand_r', lunge: 0.22 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_spin', at: 0.45, limb: 'foot_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // FARID
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_front', at: 0.42, limb: 'foot_r', lunge: 0.3 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // THE ARCHITECT
    light1: { clip: 'cross', at: 0.36, limb: 'hand_r', lunge: 0.24 },
    light2: { clip: 'sword_b', at: 0.44, limb: 'hand_r', lunge: 0.26 },
    light3: { clip: 'spell', at: 0.4, limb: 'hand_r', lunge: 0.24 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
  { // PRISM
    light1: { clip: 'jab_r', at: 0.3, limb: 'hand_r', lunge: 0.22 },
    light2: { clip: 'hook', at: 0.29, limb: 'hand_r', lunge: 0.28 },
    light3: { clip: 'kick_round', at: 0.44, limb: 'foot_r', lunge: 0.3, spin: 360 },
    heavy: { clip: 'overhead', at: 0.62, limb: 'hand_r', lunge: 0.55, hop: 0.3 },
    launcher: { clip: 'dual_combo', at: 1.35, limb: 'hand_r', lunge: 0.22, hop: 0.3 },
    throw: { clip: 'dual_cross', at: 0.65, limb: 'hand_l', lunge: 0.24 },
    air: { clip: 'overhead', at: 0.62, limb: 'hand_r', add: { pelvis: [22, 0, 0] } },
  },
];
export const WIN_CLIP: Record<CharId, string> = ['foldarms', 'victory2', 'victory', 'greet', 'foldarms', 'victory2', 'sword_guard', 'foldarms', 'levitate', 'victory2', 'victory', 'foldarms', 'foldarms', 'foldarms', 'sword_guard', 'foldarms', 'foldarms', 'foldarms', 'foldarms', 'foldarms', 'foldarms', 'victory', 'foldarms', 'foldarms', 'foldarms', 'victory', 'foldarms', 'foldarms', 'angry', 'idle_ready', 'foldarms', 'dance', 'power_burst', 'foldarms', 'dance2', 'foldarms', 'foldarms', 'victory'];
export const INTRO_CLIP: Record<CharId, string> = ['shakeoff', 'angry', 'power_up', 'power_burst', 'foldarms', 'awaken', 'sword_idle', 'foldarms', 'power_burst', 'nin_idle', 'awaken', 'power_burst', 'sword_idle', 'shakeoff', 'sword_guard', 'foldarms', 'shakeoff', 'power_up', 'shakeoff', 'foldarms', 'power_up', 'power_up', 'foldarms', 'shakeoff', 'power_up', 'shakeoff', 'greet', 'shakeoff', 'power_up', 'power_up', 'power_up', 'greet', 'power_up', 'levitate', 'greet', 'shakeoff', 'levitate', 'levitate'];
export const AIR_CLIP: Record<CharId, string> = ['nin_idle', 'jump_air', 'jump_air', 'levitate', 'jump_air', 'nin_idle', 'jump_air', 'jump_air', 'levitate', 'nin_idle', 'jump_air', 'levitate', 'levitate', 'jump_air', 'nin_idle', 'levitate', 'nin_idle', 'jump_air', 'nin_idle', 'jump_air', 'jump_air', 'jump_air', 'nin_idle', 'nin_idle', 'levitate', 'jump_air', 'nin_idle', 'nin_idle', 'levitate', 'levitate', 'levitate', 'jump_air', 'levitate', 'levitate', 'jump_air', 'jump_air', 'levitate', 'levitate'];
const EMOTE_CLIP: Record<EmoteId, string> = { wave: 'greet', taunt: 'shakeoff', sit: 'sit', cheer: 'dance2' };
const HIT_CLIP: Record<MoveId, string> = { light1: 'hit', light2: 'hit_head', light3: 'knockback', heavy: 'knockback', launcher: 'knockback', throw: 'knockback', air: 'hit_head' };
/** recoil strength and how much of it whips the head */
const HIT_FORCE: Record<MoveId, [number, number]> = { light1: [0.55, 0.9], light2: [0.8, 1], light3: [1.25, 0.6], heavy: [1.6, 0.6], launcher: [1.4, 0.8], throw: [1.2, 0.4], air: [0.9, 1] };

export interface LobbyCtx {
  playerX: number; playerZ: number; playerYaw: number; playerSpeed: number; playerMoving: boolean;
  playerEmote: EmoteId | null; playerEmoteT: number; /** first person: the way the player looks, which can differ from the way they walk */ playerFace: number | null;
  /** height off the street, and a move being thrown */ playerY?: number; playerAir?: boolean; playerAct?: { n: number; clip: string; t: number; dur: number } | null;
  actors: LobbyActor[]; duelActive: boolean; hiddenId: string | null;
}
export interface StageCtx {
  dt: number; time: number; view: MatchState; mode: 'menu' | 'ai' | 'local' | 'online' | 'roam';
  lobby?: LobbyCtx | null; roamChar?: CharId; frozen?: boolean;
  /** menu: which fighter stands where, or null to hide the second */
  solo?: boolean;
  /** how each side is dressed, and the title screen's slow turn */
  looks?: [string | null, string | null]; turn?: number;
}

/** Name floating over a head. */
export class NameTag {
  readonly sprite: THREE.Sprite; private key = ''; private canvas = document.createElement('canvas'); private tex: THREE.CanvasTexture;
  constructor() {
    this.canvas.width = 384; this.canvas.height = 80; this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthWrite: false, toneMapped: false })); this.sprite.scale.set(1.5, 0.3125, 1); this.sprite.renderOrder = 40;
  }
  set(text: string, hp: number, color: string) {
    const key = `${text}|${hp < 0 ? 'x' : Math.round(hp * 40)}|${color}`; if (key === this.key) return; this.key = key;
    const g = this.canvas.getContext('2d')!; g.clearRect(0, 0, 384, 80);
    g.font = '600 34px "Barlow Condensed", "Arial Narrow", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 7; g.fillStyle = color; g.fillText(text, 192, 40); g.shadowBlur = 0;
    if (hp >= 0) { g.fillStyle = 'rgba(8,9,11,.72)'; g.fillRect(92, 52, 200, 9); g.fillStyle = hp > 0.3 ? '#f2efe6' : '#e2452f'; g.fillRect(93, 53, 198 * clamp(hp, 0, 1), 7); }
    this.tex.needsUpdate = true;
  }
  dispose() { this.tex.dispose(); (this.sprite.material as THREE.Material).dispose(); }
}

interface Track { state: string; ticks: number; serial: number; won: boolean; }

export class FighterStage {
  assets!: FighterAssets;
  loaded = false; error: string | null = null;
  private scene: THREE.Scene | null = null;
  private pool = new Map<string, Fighter>();
  private tracks = new WeakMap<Fighter, Track>();
  private walkers = new Map<string, { f: Fighter; tag: NameTag }>();
  private pair: [Fighter | null, Fighter | null] = [null, null];
  private torso = new THREE.Vector3(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private v = new THREE.Vector3();
  private UP = new THREE.Vector3(0, 1, 0);

  constructor(private phone = false) {}
  async load(scene: THREE.Scene, onProgress?: (loaded: number, total: number) => void) {
    this.scene = scene; this.assets = new FighterAssets(this.phone, this.phone ? 4 : 8);
    try { await this.assets.load(onProgress); this.loaded = true; }
    catch (e) { this.error = String((e as Error)?.stack ?? e); console.error('fighters failed to load', e); }
  }
  private get(char: CharId, side: 0 | 1): Fighter {
    const key = `${char}|${side}`; let f = this.pool.get(key);
    if (!f) { f = this.assets.make(char, false, false); f.visible = false; this.scene!.add(f.root); this.pool.set(key, f); }
    return f;
  }
  /** Body on the given side of the duel or menu. */
  body(side: 0 | 1): Fighter | null { return this.pair[side]; }
  hideAll() { for (const f of this.pool.values()) f.visible = false; for (const w of this.walkers.values()) w.f.visible = false; }

  update(ctx: StageCtx) {
    if (!this.loaded) return;
    const dt = Math.min(0.05, Math.max(0, ctx.dt)), roam = ctx.mode === 'roam', lobby = ctx.lobby ?? null;
    const a = this.get(roam ? ctx.roamChar ?? 0 : ctx.view.f[0].char, 0), b = roam || ctx.solo ? null : this.get(ctx.view.f[1].char, 1);
    this.pair = [a, b];
    for (const f of this.pool.values()) { const on = f === a || f === b; if (f.visible !== on) f.visible = on; }
    a.dress(ctx.looks?.[0]); if (b) { b.dress(ctx.looks?.[1]); b.setAlt(b.char === a.char && a.style === b.style); }
    this.lobbyWalkers(lobby, dt);
    if (roam && lobby) {
      a.at(lobby.playerX, lobby.playerY ?? 0, lobby.playerZ, lobby.playerFace ?? lobby.playerYaw);
      if (lobby.playerAct) a.once('act' + lobby.playerAct.n, lobby.playerAct.clip, lobby.playerAct.dur);
      else if (lobby.playerAir) a.loop('jump_air', 1, 0.12);
      else if (lobby.playerEmote) a.loop(EMOTE_CLIP[lobby.playerEmote], 1, 0.25);
      else if (lobby.playerSpeed > 0.45) a.gait(Math.sin(lobby.playerYaw) * lobby.playerSpeed, Math.cos(lobby.playerYaw) * lobby.playerSpeed);
      else a.loop('idle', 1, 0.25);
      a.tick(dt); return;
    }
    if (ctx.mode === 'menu') {
      const [fa, fb] = ctx.view.f;
      a.at(fa.x, 0, 0, b ? (fa.x <= fb.x ? 0.62 : -0.62) : 0.25 + (ctx.turn ?? 0)); a.idle(0.3); a.look = null; a.tick(dt);
      if (b) { b.at(fb.x, 0, 0, fb.x >= fa.x ? -0.62 : 0.62); b.idle(0.3); b.look = null; b.tick(dt); }
      return;
    }
    for (const side of [0, 1] as const) {
      const rig = this.pair[side]!; this.fight(rig, ctx.view.f[side], ctx.view.f[1 - side], ctx.view, side);
      rig.tick(dt, ctx.frozen);
    }
  }

  private fight(rig: Fighter, f: FighterState, foe: FighterState, st: MatchState, side: number) {
    let tr = this.tracks.get(rig); if (!tr) { tr = { state: '', ticks: 0, serial: 0, won: false }; this.tracks.set(rig, tr); }
    const entered = tr.state !== f.state || f.stateTicks < tr.ticks; if (entered) tr.serial++;
    tr.state = f.state; tr.ticks = f.stateTicks;
    const n = tr.serial, yaw = f.facing * Math.PI * 0.5;
    rig.power = f.awakenTicks > 0 ? 1 : 0; rig.blade?.take(f.awakenTicks > 0 ? 6 : null); rig.look = this.v.set(foe.x, foe.y + 1.5, 0).clone();
    if (f.rag) {
      const p = f.rag.joints.pelvis, c = f.rag.joints.chest;
      this.torso.set(c[0] - p[0], c[1] - p[1], c[2] - p[2]); if (this.torso.lengthSq() < 1e-5) this.torso.set(0, 1, 0); this.torso.normalize();
      this.q.setFromUnitVectors(this.UP, this.torso).multiply(this.q2.setFromAxisAngle(this.UP, yaw));
      rig.hang(this.v.set(p[0], Math.max(0.16, p[1]), p[2]), this.q, yaw);
      rig.once('rag' + n, f.hp <= 0 ? 'ko' : 'knockback', 0.5, { to: f.hp <= 0 ? 0.55 : 0.42, ease: 'out', blend: 0.1 });
      return;
    }
    rig.at(f.x, f.y, 0, yaw);
    if (f.state === 'attack' && f.attack) {
      const m = MOVES[f.char][f.attack], d = STRIKES[f.char][f.attack];
      rig.strike(`${f.attack}${n}`, d.clip, d.at, m.startup, m.active, m.recovery, f.attackTicks, d);
    } else if (f.state === 'airslam') rig.once('slam' + n, 'jump_attack', 0.5, { from: 0.55, to: 1.3, ease: 'in' });
    else if (f.state === 'block') rig.loop('block', 1, 0.07, 0);
    else if (f.state === 'dash') rig.once('dash' + n, 'dash', 0.3, { from: 0.08, to: 0.62, ease: 'out', blend: 0.05 });
    else if (f.state === 'hit') {
      const mv = f.hitMove ?? 'light1', clip = HIT_CLIP[mv];
      if (entered) { const [p, h] = HIT_FORCE[mv]; rig.flinch(-f.facing, 0, p, h); rig.flash(0.9); rig.rattle(p, 1, 0); }
      rig.once('hit' + n, clip, f.stun / 60, { ease: 'out', blend: 0.04 });
    } else if (f.state === 'awaken') rig.once('awaken' + n, f.burstKind === 'breaker' ? 'awaken' : 'power_burst', 0.8, { from: 0.1, to: 1.5, ease: 'out', blend: 0.08 });
    else if (f.state === 'getup') rig.once('getup' + n, 'getup', 0.62, { ease: 'io', blend: 0.18 });
    else if (f.state === 'ko') rig.once('ko', 'ko', 1.5, { blend: 0.06 });
    else {
      const won = (st.phase === 'roundOver' || st.phase === 'matchOver') && f.hp > 0 && st.winner === side, sp = Math.abs(f.vx);
      if (won) { const w = rig.win?.clip ?? WIN_CLIP[f.char]; if (rig.win?.loop || w === 'foldarms' || w === 'greet' || w === 'levitate' || w === 'sword_guard') rig.loop(w, 1, 0.35); else rig.once('win', w, rig.lib.dur(w), { blend: 0.3 }); rig.look = null; }
      else if (st.phase === 'intro' && f.stateTicks < 84) rig.once('intro', INTRO_CLIP[f.char], 1.5, { to: 1.6, blend: 0.3 });
      else if (f.y > 0.05) rig.loop(AIR_CLIP[f.char], 1.2, 0.1);
      else if (sp > 0.45) rig.gait(f.vx, 0);
      else rig.idle();
    }
  }

  private lobbyWalkers(lobby: LobbyCtx | null, dt: number) {
    const used = new Set<string>();
    if (lobby) for (const ac of lobby.actors) {
      if (ac.id === lobby.hiddenId) continue;
      const key = `${ac.id}|${ac.char}`; used.add(key);
      let w = this.walkers.get(key);
      if (!w) {
        w = { f: this.assets.make(ac.char, ac.side === 1, true), tag: new NameTag() };
        w.f.root.add(w.tag.sprite); w.tag.sprite.position.set(0, 2.25, 0); this.scene!.add(w.f.root); this.walkers.set(key, w);
      }
      w.f.dress(ac.look); w.f.visible = true; w.f.at(ac.dx, 0, ac.dz, ac.dyaw); w.tag.set(ac.name, -1, ac.online ? '#ffd58a' : '#f2efe6');
      if (ac.act) w.f.once('act' + ac.act.n, ac.act.clip, 0.55); else if (ac.emote) w.f.loop(EMOTE_CLIP[ac.emote], 1, 0.25);
      else if (ac.dmoving) { const s = Math.max(0.85, ac.dspeed); w.f.gait(Math.sin(ac.dyaw) * s, Math.cos(ac.dyaw) * s); } else w.f.loop('idle', 1, 0.3);
      w.f.setShadows(Math.hypot(ac.dx - lobby.playerX, ac.dz - lobby.playerZ) < 6); w.f.tick(dt);
    }
    for (const [key, w] of this.walkers) if (!used.has(key)) {
      w.f.visible = false;
      if (this.walkers.size > 10) { this.scene!.remove(w.f.root); w.tag.dispose(); this.walkers.delete(key); }
    }
  }
}
