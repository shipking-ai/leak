// Procedural skeleton, poses and forward kinematics shared by simulation (ragdoll spawn) and renderer.
import { clamp01, easeInOut, easeOutCubic, lerp, Vec3 } from '../engine/math';
import { CharId, MoveDef, MoveId, MOVES, moveTotal } from './moves';

export const JOINT_NAMES = [
  'pelvis', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'handL', 'shoulderR', 'elbowR', 'handR',
  'hipL', 'kneeL', 'footL', 'hipR', 'kneeR', 'footR',
] as const;
export type JointName = (typeof JOINT_NAMES)[number];
export type Joints = Record<JointName, Vec3>;

export interface CharDims {
  hipY: number; torso: number; neck: number; headOff: number; headR: number;
  upperArm: number; foreArm: number; thigh: number; shin: number;
  shoulderZ: number; hipZ: number; shoulderDrop: number; bodyR: number;
}
export const DIMS: Record<CharId, CharDims> = [
  { hipY: 1.055, torso: 0.58, neck: 0.10, headOff: 0.19, headR: 0.155, upperArm: 0.48, foreArm: 0.48, thigh: 0.52, shin: 0.52, shoulderZ: 0.235, hipZ: 0.125, shoulderDrop: 0.06, bodyR: 0.145 },
  { hipY: 0.86, torso: 0.56, neck: 0.14, headOff: 0.28, headR: 0.16, upperArm: 0.40, foreArm: 0.38, thigh: 0.42, shin: 0.42, shoulderZ: 0.36, hipZ: 0.215, shoulderDrop: 0.07, bodyR: 0.19 },
  // BLASTFORGE: tall, broad armored middleweight
  { hipY: 0.97, torso: 0.58, neck: 0.11, headOff: 0.20, headR: 0.16, upperArm: 0.46, foreArm: 0.44, thigh: 0.49, shin: 0.49, shoulderZ: 0.275, hipZ: 0.145, shoulderDrop: 0.065, bodyR: 0.165 },
  // CIPHER: tall, lean levitating swordsman (long split coat tails, floating shard blades, glass halo)
  { hipY: 1.035, torso: 0.58, neck: 0.105, headOff: 0.20, headR: 0.152, upperArm: 0.47, foreArm: 0.46, thigh: 0.515, shin: 0.515, shoulderZ: 0.225, hipZ: 0.122, shoulderDrop: 0.06, bodyR: 0.14 },
  // BLOOD KING: plate armour, wide shoulders
  { hipY: 0.98, torso: 0.58, neck: 0.11, headOff: 0.21, headR: 0.165, upperArm: 0.46, foreArm: 0.44, thigh: 0.49, shin: 0.49, shoulderZ: 0.29, hipZ: 0.145, shoulderDrop: 0.065, bodyR: 0.17 },
  // VOLTSTRIKE: athletic, long coat
  { hipY: 1.0, torso: 0.58, neck: 0.105, headOff: 0.2, headR: 0.156, upperArm: 0.47, foreArm: 0.45, thigh: 0.505, shin: 0.505, shoulderZ: 0.255, hipZ: 0.13, shoulderDrop: 0.06, bodyR: 0.15 },
  // HALF SWORD: lean, one shoulder armoured
  { hipY: 0.99, torso: 0.58, neck: 0.105, headOff: 0.2, headR: 0.156, upperArm: 0.47, foreArm: 0.45, thigh: 0.5, shin: 0.5, shoulderZ: 0.25, hipZ: 0.13, shoulderDrop: 0.06, bodyR: 0.15 },
  // COLDFORGE: full plate
  { hipY: 0.98, torso: 0.58, neck: 0.11, headOff: 0.21, headR: 0.165, upperArm: 0.46, foreArm: 0.44, thigh: 0.49, shin: 0.49, shoulderZ: 0.29, hipZ: 0.145, shoulderDrop: 0.065, bodyR: 0.17 },
  // EPOCHUS: tallest of them, robes over nothing much
  { hipY: 1.04, torso: 0.6, neck: 0.11, headOff: 0.21, headR: 0.165, upperArm: 0.48, foreArm: 0.46, thigh: 0.52, shin: 0.52, shoulderZ: 0.29, hipZ: 0.14, shoulderDrop: 0.065, bodyR: 0.17 },
  // LAVA EYES: lean, quick, long coat
  { hipY: 1.0, torso: 0.58, neck: 0.105, headOff: 0.2, headR: 0.156, upperArm: 0.47, foreArm: 0.45, thigh: 0.505, shin: 0.505, shoulderZ: 0.25, hipZ: 0.13, shoulderDrop: 0.06, bodyR: 0.15 },
  // SKULL BASH: the widest of them
  { hipY: 0.97, torso: 0.6, neck: 0.09, headOff: 0.21, headR: 0.17, upperArm: 0.48, foreArm: 0.46, thigh: 0.49, shin: 0.49, shoulderZ: 0.33, hipZ: 0.16, shoulderDrop: 0.06, bodyR: 0.2 }, 
  // SHIP KING: tall, and carries it
  { hipY: 1.06, torso: 0.62, neck: 0.11, headOff: 0.21, headR: 0.165, upperArm: 0.5, foreArm: 0.47, thigh: 0.53, shin: 0.53, shoulderZ: 0.3, hipZ: 0.14, shoulderDrop: 0.065, bodyR: 0.18 },
  // WOCKEE: long lines
  { hipY: 1.05, torso: 0.6, neck: 0.12, headOff: 0.2, headR: 0.158, upperArm: 0.47, foreArm: 0.45, thigh: 0.53, shin: 0.53, shoulderZ: 0.26, hipZ: 0.125, shoulderDrop: 0.06, bodyR: 0.155 },
  // CASSIAN, SILHOUETTE, THE WIDOW
  { hipY: 1.0, torso: 0.57, neck: 0.11, headOff: 0.19, headR: 0.152, upperArm: 0.44, foreArm: 0.42, thigh: 0.5, shin: 0.5, shoulderZ: 0.245, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
  { hipY: 0.94, torso: 0.53, neck: 0.1, headOff: 0.18, headR: 0.146, upperArm: 0.41, foreArm: 0.39, thigh: 0.47, shin: 0.47, shoulderZ: 0.22, hipZ: 0.115, shoulderDrop: 0.06, bodyR: 0.14 },
  { hipY: 1.0, torso: 0.56, neck: 0.11, headOff: 0.19, headR: 0.15, upperArm: 0.43, foreArm: 0.41, thigh: 0.5, shin: 0.5, shoulderZ: 0.235, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.148 },
  // VEX, GUNNER
  { hipY: 0.95, torso: 0.54, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.41, foreArm: 0.39, thigh: 0.475, shin: 0.475, shoulderZ: 0.22, hipZ: 0.115, shoulderDrop: 0.06, bodyR: 0.14 },
  { hipY: 1.1, torso: 0.66, neck: 0.12, headOff: 0.21, headR: 0.18, upperArm: 0.49, foreArm: 0.46, thigh: 0.55, shin: 0.55, shoulderZ: 0.3, hipZ: 0.15, shoulderDrop: 0.06, bodyR: 0.2 },
  // ECHO, MARCUS, REFLECT
  { hipY: 0.97, torso: 0.55, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.42, foreArm: 0.4, thigh: 0.485, shin: 0.485, shoulderZ: 0.22, hipZ: 0.115, shoulderDrop: 0.06, bodyR: 0.14 },
  { hipY: 1.01, torso: 0.6, neck: 0.11, headOff: 0.19, headR: 0.16, upperArm: 0.45, foreArm: 0.42, thigh: 0.505, shin: 0.505, shoulderZ: 0.27, hipZ: 0.13, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 0.99, torso: 0.58, neck: 0.11, headOff: 0.19, headR: 0.16, upperArm: 0.44, foreArm: 0.41, thigh: 0.495, shin: 0.495, shoulderZ: 0.26, hipZ: 0.125, shoulderDrop: 0.06, bodyR: 0.16 },
  // GRAVITY KID, VOIDBANE, SPINOVER
  { hipY: 0.95, torso: 0.56, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.42, foreArm: 0.39, thigh: 0.475, shin: 0.475, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
  { hipY: 1, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.44, foreArm: 0.41, thigh: 0.5, shin: 0.5, shoulderZ: 0.23, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
  { hipY: 0.98, torso: 0.57, neck: 0.11, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
  // OG BLASTFORGE, AU BLASTFORGE, SUPERIOR, FORGE-88, DEMON-666, ROBO-FORGE, PLANET PRIME, WEAK BLASTFORGE
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.18 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 1.02, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.16 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.20 },
  { hipY: 0.92, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.14 },
  // ATOMIC FUSION, OBLIVION, ANTE, FARID, THE ARCHITECT, PRISM
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.18 },
  { hipY: 1.00, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
  { hipY: 1.02, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.16 },
  { hipY: 1.07, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.17 },
  { hipY: 0.99, torso: 0.57, neck: 0.1, headOff: 0.18, headR: 0.15, upperArm: 0.43, foreArm: 0.4, thigh: 0.49, shin: 0.49, shoulderZ: 0.25, hipZ: 0.12, shoulderDrop: 0.06, bodyR: 0.15 },
];

// 11 pose parameters + root vertical offset. Angles are absolute, measured from straight down, positive forward.
export interface Pose {
  hipY: number; rootY: number; lean: number;
  aL1: number; aL2: number; aR1: number; aR2: number;
  lL1: number; lL2: number; lR1: number; lR2: number;
}
const P = (hipY: number, rootY: number, lean: number, aL1: number, aL2: number, aR1: number, aR2: number, lL1: number, lL2: number, lR1: number, lR2: number): Pose =>
  ({ hipY, rootY, lean, aL1, aL2, aR1, aR2, lL1, lL2, lR1, lR2 });

function blend(a: Pose, b: Pose, t: number): Pose {
  return {
    hipY: lerp(a.hipY, b.hipY, t), rootY: lerp(a.rootY, b.rootY, t), lean: lerp(a.lean, b.lean, t),
    aL1: lerp(a.aL1, b.aL1, t), aL2: lerp(a.aL2, b.aL2, t), aR1: lerp(a.aR1, b.aR1, t), aR2: lerp(a.aR2, b.aR2, t),
    lL1: lerp(a.lL1, b.lL1, t), lL2: lerp(a.lL2, b.lL2, t), lR1: lerp(a.lR1, b.lR1, t), lR2: lerp(a.lR2, b.lR2, t),
  };
}

export interface PoseCtx {
  char: CharId; x: number; facing: number; state: string; stateTicks: number;
  attack: MoveId | null; attackTicks: number; vx: number; time: number;
}

export function idlePose(char: CharId, t: number): Pose {
  const s = Math.sin(t * 0.085), s2 = Math.sin(t * 0.17 + 1.3);
  if (char === 0) {
    // ROOK: tall, chest open, fists low and ready
    return P(1.06 + s * 0.022, 0, 0.06 + s2 * 0.018, 0.50 + s * 0.04, 1.08 + s * 0.05, 0.20 - s * 0.035, 0.86 - s * 0.04, 0.30, 0.10, -0.32, -0.06);
  }
  if (char === 2) {
    // BLASTFORGE: braced heavy stance, armored fists forward and low
    return P(0.97 + s * 0.022, 0, 0.09 + s2 * 0.018, 0.52 + s * 0.04, 1.06 + s * 0.05, 0.26 - s * 0.035, 0.92 - s * 0.04, 0.42, 0.12, -0.46, -0.08);
  }
  if (char === 3) {
    // CIPHER: levitating on pointed toes, arms loose and slightly out, calm sway
    return P(1.03 + s * 0.02, 0.085 + s2 * 0.028, 0.035 + s2 * 0.014, 0.16 + s * 0.035, 0.5 + s * 0.05, 0.1 - s * 0.035, 0.4 - s * 0.04, 0.06 + s * 0.02, 0.16, -0.05 - s * 0.02, 0.1);
  }
  // CABLE: wide heavy stance, fists low, face clear
  return P(0.86 + s * 0.024, 0, 0.10 + s2 * 0.02, 0.45 + s * 0.045, 1.02 + s * 0.05, 0.28 - s * 0.04, 0.92 - s * 0.04, 0.56, 0.12, -0.57, -0.10);
}

function runPose(char: CharId, t: number): Pose {
  const ph = t * 0.42;
  const s = Math.sin(ph), c = Math.cos(ph * 2);
  if (char === 0) {
    const thL = s * 0.8 + 0.1, thR = -s * 0.8 + 0.1;
    return {
      hipY: 1.02 + Math.abs(c) * 0.045, rootY: 0.015, lean: 0.30,
      aL1: -s * 0.75 + 0.1, aL2: 1.75 - s * 0.55, aR1: s * 0.75 + 0.1, aR2: 1.75 + s * 0.55,
      lL1: thL, lL2: thL - 0.25 - Math.max(0, -s) * 0.85, lR1: thR, lR2: thR - 0.25 - Math.max(0, s) * 0.85,
    };
  }
  if (char === 2) {
    const thL = s * 0.7 + 0.1, thR = -s * 0.7 + 0.1;
    return {
      hipY: 0.92 + Math.abs(c) * 0.045, rootY: 0.014, lean: 0.28,
      aL1: -s * 0.7 + 0.15, aL2: 1.85 - s * 0.5, aR1: s * 0.7 + 0.15, aR2: 1.85 + s * 0.5,
      lL1: thL, lL2: thL - 0.25 - Math.max(0, -s) * 0.78, lR1: thR, lR2: thR - 0.25 - Math.max(0, s) * 0.78,
    };
  }
  if (char === 3) {
    // CIPHER: gliding stride, feet skimming and toes down, coat streaming
    const thL = s * 0.42 + 0.14, thR = -s * 0.42 + 0.1;
    return {
      hipY: 1.02 + Math.abs(c) * 0.025, rootY: 0.05, lean: 0.24,
      aL1: -s * 0.4 + 0.1, aL2: 0.75 - s * 0.3, aR1: s * 0.4 + 0.08, aR2: 0.7 + s * 0.3,
      lL1: thL, lL2: thL - 0.12 - Math.max(0, -s) * 0.35, lR1: thR, lR2: thR - 0.1 - Math.max(0, s) * 0.35,
    };
  }
  const thL = s * 0.62 + 0.12, thR = -s * 0.62 + 0.12;
  return {
    hipY: 0.82 + Math.abs(c) * 0.04, rootY: 0.012, lean: 0.32,
    aL1: -s * 0.65 + 0.2, aL2: 1.95 - s * 0.45, aR1: s * 0.65 + 0.2, aR2: 1.95 + s * 0.45,
    lL1: thL, lL2: thL - 0.25 - Math.max(0, -s) * 0.7, lR1: thR, lR2: thR - 0.25 - Math.max(0, s) * 0.7,
  };
}

function dashPose(char: CharId): Pose {
  if (char === 0) return P(0.98, 0.03, 0.62, -0.85, -0.25, -1.05, -0.5, 1.05, 0.85, -0.85, -1.25);
  if (char === 2) return P(0.9, 0.03, 0.68, -0.9, -0.3, -1.1, -0.55, 0.95, 0.7, -0.9, -1.15);
  if (char === 3) return P(1.0, 0.07, 0.52, -0.7, 0.35, -0.95, -0.2, 0.75, 0.55, -0.7, -0.9);
  return P(0.8, 0.03, 0.55, -0.75, 0.1, -0.95, -0.3, 0.85, 0.35, -0.85, -0.75);
}

function blockPose(char: CharId): Pose {
  if (char === 0) return P(0.985, 0, 0.05, 0.92, 2.58, 0.80, 2.48, 0.48, 0.22, -0.48, -0.22);
  if (char === 2) return P(0.9, 0, 0.10, 0.95, 2.56, 0.84, 2.46, 0.58, 0.16, -0.6, -0.2);
  if (char === 3) return P(1.0, 0.06, 0.07, 0.95, 2.62, 0.82, 2.5, 0.32, 0.42, -0.38, 0.3);
  return P(0.765, 0, 0.12, 0.98, 2.58, 0.86, 2.46, 0.68, 0.16, -0.66, -0.2);
}

function hitPose(char: CharId): Pose {
  if (char === 0) return P(0.99, 0, -0.36, 0.95, 1.35, -0.55, 0.7, 0.45, 0.25, -0.3, -0.25);
  if (char === 2) return P(0.89, 0, -0.3, 1.03, 1.4, -0.45, 0.8, 0.52, 0.2, -0.46, -0.2);
  if (char === 3) return P(1.0, 0.06, -0.34, 1.0, 1.4, -0.5, 0.75, 0.42, 0.35, -0.3, 0.2);
  return P(0.79, 0, -0.3, 1.05, 1.45, -0.4, 0.85, 0.55, 0.18, -0.42, -0.2);
}

function awakenPose(char: CharId): Pose {
  if (char === 0) return P(1.10, 0.02, -0.12, 1.95, 2.55, 1.25, 1.95, 0.42, 0.16, -0.44, -0.12);
  if (char === 2) return P(0.98, 0.02, -0.14, 1.75, 2.3, 1.25, 2.05, 0.5, 0.16, -0.52, -0.14);
  if (char === 3) return P(1.06, 0.2, -0.16, 1.8, 2.25, 1.4, 2.0, 0.3, 0.55, -0.34, 0.45);
  return P(0.87, 0.015, -0.08, 1.7, 2.35, 1.15, 2.0, 0.6, 0.14, -0.6, -0.14);
}

function getupPose(char: CharId, t: number): Pose {
  const base = idlePose(char, 0);
  const prone = char === 0
    ? P(0.32, 0.0, -0.95, 0.55, 1.5, 0.2, 1.3, 0.3, 0.2, -0.1, -0.1)
    : P(0.28, 0.0, -0.9, 0.6, 1.4, 0.25, 1.2, 0.35, 0.2, -0.1, -0.1);
  const u = easeInOut(clamp01(t / 26));
  const p = blend(prone, base, u);
  p.rootY = lerp(-0.42, 0, u);
  return p;
}

interface Key { t: number; p: Pose }

function attackKeys(char: CharId, move: MoveDef): Key[] {
  const total = moveTotal(move);
  const su = move.startup, ac = move.active, rec = move.recovery;
  const idle = idlePose(char, 0);
  if (char === 0) {
    switch (move.id) {
      case 'light1': {
        const wind = P(1.055, 0, 0.16, 0.18, 1.25, 0.5, 2.05, 0.4, 0.18, -0.45, -0.25);
        const strike = P(1.02, 0, 0.34, 1.54, 1.57, 0.22, 1.72, 0.6, 0.3, -0.62, -0.62);
        return [{ t: 0, p: idle }, { t: su * 0.5, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.45, p: blend(strike, idle, 0.6) }, { t: total, p: idle }];
      }
      case 'light2': {
        const wind = P(1.04, 0, 0.18, 0.62, 2.1, 0.12, 1.15, 0.45, 0.24, -0.5, -0.4);
        const strike = P(0.99, 0, 0.42, 0.24, 1.62, 1.56, 1.6, 0.68, 0.38, -0.7, -0.78);
        return [{ t: 0, p: idle }, { t: su * 0.5, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.45, p: blend(strike, idle, 0.6) }, { t: total, p: idle }];
      }
      case 'light3': {
        const wind = P(0.97, 0, 0.12, 0.75, 2.1, 0.45, 1.9, 0.4, 0.25, -0.35, 0.1);
        const strike = P(1.16, 0.08, -0.28, -0.65, 0.45, 1.25, 2.25, 1.5, 1.42, -0.12, -0.06);
        return [{ t: 0, p: idle }, { t: su * 0.5, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.4, p: blend(strike, idle, 0.5) }, { t: total, p: idle }];
      }
      default: {
        const wind = P(0.94, 0, 0.02, 0.05, 1.0, 0.18, 1.15, 0.45, 0.25, -0.5, -0.25);
        const strike = P(0.91, 0, 0.5, 1.48, 1.52, 1.42, 1.5, 0.78, 0.38, -0.82, -0.95);
        return [{ t: 0, p: idle }, { t: su * 0.62, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.5, p: blend(strike, idle, 0.55) }, { t: total, p: idle }];
      }
    }
  }
  switch (move.id) {
    case 'light1': {
      const wind = P(0.84, 0, 0.16, 0.15, 1.05, 0.62, 2.2, 0.58, 0.15, -0.6, -0.25);
      const strike = P(0.8, 0, 0.36, 1.45, 1.78, 0.45, 2.1, 0.72, 0.22, -0.7, -0.62);
      return [{ t: 0, p: idle }, { t: su * 0.5, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.45, p: blend(strike, idle, 0.6) }, { t: total, p: idle }];
    }
    case 'light2': {
      const wind = P(0.81, 0, 0.2, 0.7, 2.2, 0.22, 1.15, 0.62, 0.2, -0.65, -0.45);
      const strike = P(0.77, 0, 0.42, 0.4, 2.0, 1.35, 1.52, 0.82, 0.35, -0.78, -0.72);
      return [{ t: 0, p: idle }, { t: su * 0.5, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.45, p: blend(strike, idle, 0.6) }, { t: total, p: idle }];
    }
    case 'light3': {
      const wind = P(0.88, 0.06, -0.18, 0.85, 2.15, 2.72, 2.95, 0.58, 0.2, -0.6, -0.3);
      const strike = P(0.78, 0, 0.44, 0.5, 1.95, 1.42, 1.62, 0.82, 0.32, -0.78, -0.75);
      return [{ t: 0, p: idle }, { t: su * 0.55, p: wind }, { t: su, p: strike }, { t: su + ac, p: strike }, { t: su + ac + rec * 0.45, p: blend(strike, idle, 0.55) }, { t: total, p: idle }];
    }
    default: {
      const rise = P(0.93, 0.22, -0.18, 2.6, 2.95, 1.45, 2.6, 0.5, 0.2, -0.5, -0.15);
      const apex = P(0.96, 0.46, -0.26, 2.85, 3.05, 2.75, 3.0, 0.55, 0.25, -0.55, -0.22);
      const impact = P(0.68, 0, 0.58, 0.62, 0.42, 0.55, 0.35, 0.88, 0.18, -0.88, -0.12);
      const low = P(0.64, 0, 0.5, 0.6, 0.45, 0.55, 0.4, 0.9, 0.22, -0.9, -0.15);
      return [
        { t: 0, p: idle }, { t: su * 0.45, p: rise }, { t: su * 0.82, p: apex }, { t: su, p: impact },
        { t: su + ac, p: impact }, { t: su + ac + rec * 0.3, p: low }, { t: su + ac + rec * 0.62, p: blend(low, idle, 0.6) }, { t: total, p: idle },
      ];
    }
  }
}

function sampleKeys(keys: Key[], t: number): Pose {
  if (t <= keys[0].t) return keys[0].p;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (t <= b.t) {
      const u = easeInOut((t - a.t) / Math.max(1e-5, b.t - a.t));
      return blend(a.p, b.p, u);
    }
  }
  return keys[keys.length - 1].p;
}

export function poseFor(ctx: PoseCtx): Pose {
  const char = ctx.char;
  const base = idlePose(char, ctx.time);
  let p: Pose;
  switch (ctx.state) {
    case 'attack': {
      const mv = MOVES[char][ctx.attack ?? 'light1'];
      p = sampleKeys(attackKeys(char, mv), ctx.attackTicks);
      break;
    }
    case 'dash': p = blend(base, dashPose(char), Math.min(1, ctx.stateTicks / 3)); break;
    case 'block': p = blend(base, blockPose(char), Math.min(1, ctx.stateTicks / 3)); break;
    case 'hit': {
      const h = hitPose(char);
      p = blend(base, h, Math.min(1, ctx.stateTicks / 2));
      p.lean += Math.sin(ctx.stateTicks * 1.3) * 0.05 * clamp01(1 - ctx.stateTicks / 18);
      break;
    }
    case 'awaken': {
      const u = ctx.stateTicks / 36;
      const a = awakenPose(char);
      p = u < 0.35 ? blend(base, a, easeOutCubic(u / 0.35)) : blend(a, base, easeInOut((u - 0.55) / 0.45));
      p.hipY += Math.sin(ctx.stateTicks * 0.9) * 0.015 * (1 - clamp01(u));
      break;
    }
    case 'getup': p = getupPose(char, ctx.stateTicks); break;
    case 'intro': {
      // subtle ready stance breathing
      p = base;
      break;
    }
    default: {
      const moving = Math.abs(ctx.vx) > 0.6;
      p = moving && ctx.state !== 'finisher' ? blend(base, runPose(char, ctx.time * (char === 0 ? 1.22 : 1.0)), clamp01(Math.abs(ctx.vx) / 5)) : base;
      break;
    }
  }
  // awakening idle overlay: stronger stance while not attacking/hit
  if (ctx.state === 'idle' && ctx.stateTicks >= 0) {
    // caller sets state 'idle'; visual overlay occurs through renderer aura, keep pose clean
  }
  return p;
}

export function computeJoints(char: CharId, p: Pose, x: number, facing: number): Joints {
  const d = DIMS[char];
  const f = facing;
  const pv: Vec3 = [0, p.hipY + p.rootY, 0];
  const sl = Math.sin(p.lean), cl = Math.cos(p.lean);
  const chest: Vec3 = [pv[0] + sl * d.torso, pv[1] + cl * d.torso, 0];
  const neck: Vec3 = [chest[0] + sl * d.neck, chest[1] + cl * d.neck, 0];
  const head: Vec3 = [neck[0] + Math.sin(p.lean * 0.55) * d.headOff, neck[1] + Math.cos(p.lean * 0.55) * d.headOff, 0];
  const armX = (base: Vec3, a1: number, a2: number, zOff: number, side: number): [Vec3, Vec3] => {
    const elbow: Vec3 = [base[0] + Math.sin(a1) * d.upperArm, base[1] - Math.cos(a1) * d.upperArm, base[2] + zOff * side];
    const hand: Vec3 = [elbow[0] + Math.sin(a2) * d.foreArm, elbow[1] - Math.cos(a2) * d.foreArm, elbow[2] + zOff * 0.35 * side];
    return [elbow, hand];
  };
  const shL: Vec3 = [chest[0], chest[1] - d.shoulderDrop, chest[2] + d.shoulderZ];
  const shR: Vec3 = [chest[0], chest[1] - d.shoulderDrop, chest[2] - d.shoulderZ];
  const [elL, haL] = armX(shL, p.aL1, p.aL2, 0.06, 1);
  const [elR, haR] = armX(shR, p.aR1, p.aR2, 0.06, -1);
  const hipL: Vec3 = [pv[0], pv[1] - 0.02, pv[2] + d.hipZ];
  const hipR: Vec3 = [pv[0], pv[1] - 0.02, pv[2] - d.hipZ];
  const kL: Vec3 = [hipL[0] + Math.sin(p.lL1) * d.thigh, hipL[1] - Math.cos(p.lL1) * d.thigh, hipL[2] + 0.015];
  const fL: Vec3 = [kL[0] + Math.sin(p.lL2) * d.shin, kL[1] - Math.cos(p.lL2) * d.shin, kL[2]];
  const kR: Vec3 = [hipR[0] + Math.sin(p.lR1) * d.thigh, hipR[1] - Math.cos(p.lR1) * d.thigh, hipR[2] - 0.015];
  const fR: Vec3 = [kR[0] + Math.sin(p.lR2) * d.shin, kR[1] - Math.cos(p.lR2) * d.shin, kR[2]];
  const J = (v: Vec3): Vec3 => [v[0] * f + x, Math.max(0.015, v[1]), v[2]];
  return {
    pelvis: J(pv), chest: J(chest), neck: J(neck), head: J(head),
    shoulderL: J(shL), elbowL: J(elL), handL: J(haL),
    shoulderR: J(shR), elbowR: J(elR), handR: J(haR),
    hipL: J(hipL), kneeL: J(kL), footL: J(fL),
    hipR: J(hipR), kneeR: J(kR), footR: J(fR),
  };
}

export function computeJointsFor(ctx: PoseCtx): Joints {
  return computeJoints(ctx.char, poseFor(ctx), ctx.x, ctx.facing);
}

export interface RagConstraint { a: JointName; b: JointName; rest: number; stiff: number; }
const ragCache: RagConstraint[][] = Object.values(DIMS).map(() => []);
export function ragConstraints(char: CharId): RagConstraint[] {
  const cached = ragCache[char];
  if (cached.length) return cached;
  const d = DIMS[char];
  const pairs: [JointName, JointName, number, number][] = [
    ['pelvis', 'chest', 0, 1], ['chest', 'neck', 0, 1], ['neck', 'head', 0, 1],
    ['chest', 'shoulderL', d.shoulderZ, 1], ['chest', 'shoulderR', d.shoulderZ, 1],
    ['shoulderL', 'elbowL', 0, 1], ['elbowL', 'handL', 0, 1],
    ['shoulderR', 'elbowR', 0, 1], ['elbowR', 'handR', 0, 1],
    ['pelvis', 'hipL', d.hipZ, 1], ['pelvis', 'hipR', d.hipZ, 1],
    ['hipL', 'kneeL', 0, 1], ['kneeL', 'footL', 0, 1], ['hipR', 'kneeR', 0, 1], ['kneeR', 'footR', 0, 1],
    ['pelvis', 'shoulderL', 0, 0.35], ['pelvis', 'shoulderR', 0, 0.35],
    ['shoulderL', 'shoulderR', 0, 0.8], ['hipL', 'hipR', 0, 0.8],
    ['chest', 'hipL', 0, 0.25], ['chest', 'hipR', 0, 0.25],
  ];
  const p0 = idlePose(char, 0);
  const j = computeJoints(char, p0, 0, 1);
  for (const [a, b, fixed, stiff] of pairs) {
    let rest = fixed;
    if (rest === 0) {
      if (a === 'pelvis' && b === 'chest') rest = d.torso;
      else if (a === 'chest' && b === 'neck') rest = d.neck;
      else if (a === 'neck' && b === 'head') rest = d.headOff;
      else if (a.includes('shoulder') && b.includes('elbow')) rest = d.upperArm;
      else if (a.includes('elbow') && b.includes('hand')) rest = d.foreArm;
      else if (a.includes('hip') && b.includes('knee')) rest = d.thigh;
      else if (a.includes('knee') && b.includes('foot')) rest = d.shin;
      else rest = Math.hypot(j[a][0] - j[b][0], j[a][1] - j[b][1], j[a][2] - j[b][2]);
    }
    cached.push({ a, b, rest, stiff });
  }
  return cached;
}

export const JOINT_FLOOR: Record<JointName, number> = {
  pelvis: 0.14, chest: 0.17, neck: 0.13, head: 0.15,
  shoulderL: 0.16, elbowL: 0.09, handL: 0.08, shoulderR: 0.14, elbowR: 0.09, handR: 0.08,
  hipL: 0.14, kneeL: 0.11, footL: 0.11, hipR: 0.14, kneeR: 0.11, footR: 0.11,
};

export function cloneJoints(j: Joints): Joints {
  const o = {} as Joints;
  for (const n of JOINT_NAMES) o[n] = [j[n][0], j[n][1], j[n][2]];
  return o;
}

const _tmpP: Pose = { hipY: 0, rootY: 0, lean: 0, aL1: 0, aL2: 0, aR1: 0, aR2: 0, lL1: 0, lL2: 0, lR1: 0, lR2: 0 };
export function makePose(x: number, y: number): Pose { return { ..._tmpP, hipY: x, rootY: y }; }
