// Skin skeleton for the procedural fighter meshes: rest frames, per-frame bone matrices
// and the ROOK scarf-tail chains. Bones map rest-pose geometry to the animated joints.
import { Vec3, v3 } from '../engine/math';
import { Joints, computeJoints, idlePose } from './rig';
import { MAX_SKIN_BONES } from '../engine/renderer';
import type { CharId } from './moves';

export const BONE = {
  pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4,
  armUL: 5, armLL: 6, handL: 7, armUR: 8, armLR: 9, handR: 10,
  thighL: 11, shinL: 12, footL: 13, thighR: 14, shinR: 15, footR: 16,
} as const;
export const NB = 17;
export const TAIL_BONES = 17; // 4 tails x 4 segments, starting at bone 17

export interface Frame { x: Vec3; y: Vec3; z: Vec3; o: Vec3 }

export function mkFrame(o: Vec3, y: Vec3, zRef: Vec3): Frame {
  const yN = v3.norm(y);
  let z = v3.sub(zRef, v3.scale(yN, v3.dot(yN, zRef)));
  if (v3.len(z) < 1e-4) {
    const alt: Vec3 = Math.abs(yN[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    z = v3.sub(alt, v3.scale(yN, v3.dot(yN, alt)));
  }
  const zN = v3.norm(z);
  const xN = v3.cross(yN, zN);
  return { x: xN, y: yN, z: zN, o };
}

function bodyFrames(J: Joints, face: number): Frame[] {
  const F: Frame[] = new Array(NB);
  const Z: Vec3 = [0, 0, 1];
  F[0] = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: J.pelvis };
  F[1] = mkFrame(J.pelvis, v3.sub(J.chest, J.pelvis), Z);
  F[2] = mkFrame(J.chest, v3.sub(J.neck, J.chest), Z);
  F[3] = mkFrame(J.neck, v3.sub(J.head, J.neck), Z);
  F[4] = mkFrame(J.head, v3.sub(J.head, J.neck), Z);
  F[5] = mkFrame(J.shoulderL, v3.sub(J.elbowL, J.shoulderL), Z);
  F[6] = mkFrame(J.elbowL, v3.sub(J.handL, J.elbowL), Z);
  F[7] = mkFrame(J.handL, v3.sub(J.handL, J.elbowL), Z);
  F[8] = mkFrame(J.shoulderR, v3.sub(J.elbowR, J.shoulderR), Z);
  F[9] = mkFrame(J.elbowR, v3.sub(J.handR, J.elbowR), Z);
  F[10] = mkFrame(J.handR, v3.sub(J.handR, J.elbowR), Z);
  F[11] = mkFrame(J.hipL, v3.sub(J.kneeL, J.hipL), Z);
  F[12] = mkFrame(J.kneeL, v3.sub(J.footL, J.kneeL), Z);
  F[13] = mkFrame(J.footL, [face, 0, 0], [0, 0, face]);
  F[14] = mkFrame(J.hipR, v3.sub(J.kneeR, J.hipR), Z);
  F[15] = mkFrame(J.kneeR, v3.sub(J.footR, J.kneeR), Z);
  F[16] = mkFrame(J.footR, [face, 0, 0], [0, 0, face]);
  return F;
}

const restJCache: (Joints | null)[] = [null, null, null];
const restFCache: (Frame[] | null)[] = [null, null, null];

export function restJoints(char: CharId): Joints {
  if (!restJCache[char]) restJCache[char] = computeJoints(char, idlePose(char, 0), 0, 1);
  return restJCache[char]!;
}
export function restFrames(char: CharId): Frame[] {
  if (!restFCache[char]) restFCache[char] = bodyFrames(restJoints(char), 1);
  return restFCache[char]!;
}

function writeMat(out: Float32Array, b: number, r: Frame, c: Frame): void {
  // R = Rc * Rr^T (sum of outer products), t = Oc - R * Or
  const R = new Array<number>(9);
  for (let i = 0; i < 3; i++) {
    const ci = i === 0 ? c.x : i === 1 ? c.y : c.z;
    for (let j = 0; j < 3; j++) {
      const rj = j === 0 ? r.x : j === 1 ? r.y : r.z;
      R[i * 3 + j] = ci[0] * rj[0] + ci[1] * rj[1] + ci[2] * rj[2];
    }
  }
  const tx = c.o[0] - (R[0] * r.o[0] + R[1] * r.o[1] + R[2] * r.o[2]);
  const ty = c.o[1] - (R[3] * r.o[0] + R[4] * r.o[1] + R[5] * r.o[2]);
  const tz = c.o[2] - (R[6] * r.o[0] + R[7] * r.o[1] + R[8] * r.o[2]);
  const o = b * 16;
  out[o] = R[0]; out[o + 1] = R[3]; out[o + 2] = R[6]; out[o + 3] = 0;
  out[o + 4] = R[1]; out[o + 5] = R[4]; out[o + 6] = R[7]; out[o + 7] = 0;
  out[o + 8] = R[2]; out[o + 9] = R[5]; out[o + 10] = R[8]; out[o + 11] = 0;
  out[o + 12] = tx; out[o + 13] = ty; out[o + 14] = tz; out[o + 15] = 1;
}

// Fill the 17 body bone matrices (world space) from the animated joints.
// Returns the current body frames (used to anchor cloth chains such as ROOK's scarf tails).
export function writeBodyBones(char: CharId, J: Joints, face: number, out: Float32Array): Frame[] {
  const cur = bodyFrames(J, face);
  const rest = restFrames(char);
  for (let b = 0; b < NB; b++) writeMat(out, b, rest[b], cur[b]);
  return cur;
}

// Rigid transform (rotation + translation) that maps rest-pose points to the current pose.
export interface Rigid { x: Vec3; y: Vec3; z: Vec3; t: Vec3 }
export function rigidFrom(bodyCur: Frame, bodyRest: Frame): Rigid {
  // R = Rc * Rr^T, t = Oc - R * Or
  const R = new Array<number>(9);
  for (let i = 0; i < 3; i++) {
    const ci = i === 0 ? bodyCur.x : i === 1 ? bodyCur.y : bodyCur.z;
    for (let j = 0; j < 3; j++) {
      const rj = j === 0 ? bodyRest.x : j === 1 ? bodyRest.y : bodyRest.z;
      R[i * 3 + j] = ci[0] * rj[0] + ci[1] * rj[1] + ci[2] * rj[2];
    }
  }
  const o = bodyRest.o;
  return {
    x: [R[0], R[3], R[6]], y: [R[1], R[4], R[7]], z: [R[2], R[5], R[8]],
    t: [
      bodyCur.o[0] - (R[0] * o[0] + R[1] * o[1] + R[2] * o[2]),
      bodyCur.o[1] - (R[3] * o[0] + R[4] * o[1] + R[5] * o[2]),
      bodyCur.o[2] - (R[6] * o[0] + R[7] * o[1] + R[8] * o[2]),
    ],
  };
}
export function followPoint(rig: Rigid, p: Vec3): Vec3 {
  return [
    rig.x[0] * p[0] + rig.y[0] * p[1] + rig.z[0] * p[2] + rig.t[0],
    rig.x[1] * p[0] + rig.y[1] * p[1] + rig.z[1] * p[2] + rig.t[1],
    rig.x[2] * p[0] + rig.y[2] * p[1] + rig.z[2] * p[2] + rig.t[2],
  ];
}
export function followDir(rig: Rigid, d: Vec3): Vec3 {
  return [
    rig.x[0] * d[0] + rig.y[0] * d[1] + rig.z[0] * d[2],
    rig.x[1] * d[0] + rig.y[1] * d[1] + rig.z[1] * d[2],
    rig.x[2] * d[0] + rig.y[2] * d[1] + rig.z[2] * d[2],
  ];
}
export { writeMat as writeBoneMatrix };
export const SKIN_FLOATS = MAX_SKIN_BONES * 16;
