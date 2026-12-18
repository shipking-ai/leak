// Fighter rendering: skinned procedural meshes for both bodies plus energy FX and the guard barrier.
import { Renderer } from '../engine/renderer';
import { Vec3, Vec4, clamp01, hash1 } from '../engine/math';
import { computeJointsFor, Joints } from './rig';
import { FighterState, MatchState } from '../sim';
import { buildRookMesh, animateRookTails } from './rookMesh';
import { buildCableMesh } from './cableMesh';
import { SKIN_FLOATS, writeBodyBones, NB } from './skinRig';

export interface FighterVisualCtx { f: FighterState; st: MatchState; time: number; flash: number; awakenBurst: number; }

const ensured = new WeakSet<Renderer>();
function ensureSkins(R: Renderer) {
  if (ensured.has(R)) return;
  ensured.add(R);
  R.setSkin('rook', buildRookMesh());
  R.setSkin('cable', buildCableMesh());
}
const bonesBuf: [Float32Array, Float32Array] = [new Float32Array(SKIN_FLOATS), new Float32Array(SKIN_FLOATS)];

export function buildFighterVisual(R: Renderer, ctx: FighterVisualCtx) {
  ensureSkins(R);
  const { f, st, time, flash, awakenBurst } = ctx;
  const char = f.char;
  const face = f.facing;
  const posedState = f.rag ? 'ragdoll' : f.state;
  const J: Joints = f.rag ? f.rag.joints : computeJointsFor({
    char, x: f.x, facing: face, state: posedState, stateTicks: f.stateTicks,
    attack: f.attack, attackTicks: f.attackTicks, vx: f.vx, time: st.tick,
  });
  // fill body bone matrices (identity for every unused slot)
  const bones = bonesBuf[char];
  bones.fill(0);
  for (let b = 0; b < NB; b++) { const o = b * 16; bones[o] = 1; bones[o + 5] = 1; bones[o + 10] = 1; bones[o + 15] = 1; }
  const frames = writeBodyBones(char, J, face, bones);
  if (char === 0) {
    const drift = clamp01(Math.abs(f.vx) / 8);
    const flick = f.state === 'dash' ? 1.3 : 1 + (f.awakenTicks > 0 ? 0.2 : 0) + (f.state === 'attack' ? 0.14 : 0);
    animateRookTails(bones, frames[2], time, drift, flick);
  }
  R.drawSkin(char === 0 ? 'rook' : 'cable', bones);
  if (char === 0) rookFX(R, f, J, time, flash, awakenBurst);
  else cableFX(R, f, J, time, flash, awakenBurst);

  // Guard / parry barrier flash in front of a blocking fighter
  if (f.state === 'block' && !f.rag) {
    const parry = f.parryTicks > 0 ? 1 : 0;
    const bx = f.x + face * 0.62;
    const cols: Vec4[] = [];
    const pts: Vec3[] = [];
    const widths: number[] = [];
    for (let i = 0; i < 7; i++) {
      const u = i / 6;
      const y = 0.42 + u * 1.55;
      pts.push([bx + face * Math.sin(u * Math.PI) * 0.12, y, 0.28]);
      widths.push(0.05 + 0.05 * Math.sin(u * Math.PI));
      const a = parry ? 0.85 : 0.18 + 0.08 * Math.sin(time * 14 + u * 5);
      cols.push(parry ? [1.3, 1.1, 2.6, a] : [0.3, 0.65, 1.5, a]);
    }
    R.ribbon({ pts, widths, colors: cols, additive: true });
  }
}

// =====================================================================================
// ROOK FX — shadow tendrils from fists and back, awakened shadow arms, eye glow.
// =====================================================================================
function rookFX(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const hot = 0.9 + flash * 1.35 + aw * 0.75 + burst * 1.25;
  const violetHi: Vec3 = [0.88 * hot, 0.46 * hot, 1.65 * hot];
  if (awakened) {
    const hd = J.head;
    for (const s of [1, -1] as const) R.sphere([hd[0] + face * 0.112, hd[1] + 0.036, s * 0.050], 0.034, { color: violetHi, matId: 1, intensity: 2.2 });
  }
  const inHeavy = f.state === 'attack' && f.attack === 'heavy';
  const heavyPhase = inHeavy ? clamp01(f.attackTicks / 22) : 0;
  const strikeAmt = inHeavy && f.attackTicks >= 22 ? 1 : 0;
  const tendrilLen = 0.70 * (1 + aw * 0.55) * (inHeavy ? 0.75 + heavyPhase * 0.8 + strikeAmt * 1.7 : 1);
  const tendrilBiasFist: Vec3 = inHeavy
    ? [face * (0.55 + heavyPhase * 0.9 + strikeAmt * 1.4), 0.35 - strikeAmt * 0.12, 0.20]
    : [face * 0.62, 0.56, 0.22];
  const trHot = 0.9 + flash * 1.2 + aw * 0.9 + burst * 1.5;
  for (const s of [1, -1] as const) {
    const ha = s > 0 ? J.handL : J.handR;
    addTendril(R, [ha[0] + face * 0.03, ha[1] + 0.03, ha[2] + s * 0.02], [tendrilBiasFist[0] + s * 0.08 * face, tendrilBiasFist[1], tendrilBiasFist[2] + s * 0.08], tendrilLen, 0.062 + aw * 0.02, s * 1.7, time, trHot, false);
  }
  const ch = J.chest;
  for (let k = 0; k < 2; k++) {
    const s = k === 0 ? 1 : -1;
    const baseP: Vec3 = [ch[0] - face * 0.14, ch[1] + 0.06 + k * 0.1, ch[2] + s * 0.13];
    addTendril(R, baseP, [-face * (0.5 + k * 0.14), 0.62 + k * 0.2, s * 0.34], 0.82 * (1 + aw * 0.8), 0.060 + aw * 0.025, 4.2 + k * 3.1 + s, time, trHot * 0.9, false);
  }
  // Awakening: four great shadow arms unfurl from the back
  if (awakened) {
    const armHot = 0.85 + burst * 1.8 + flash;
    for (let k = 0; k < 4; k++) {
      const s = k % 2 === 0 ? 1 : -1;
      const tier = Math.floor(k / 2);
      const baseP: Vec3 = [ch[0] - face * 0.13, ch[1] + 0.12 + tier * 0.14, ch[2] + s * (0.13 + tier * 0.04)];
      const bias: Vec3 = [-face * (0.30 - tier * 0.16 + 0.18 * Math.sin(time * 1.2 + k)), 0.34 + tier * 0.14, s * (0.46 + tier * 0.22)];
      addTendril(R, baseP, bias, 1.80 + tier * 0.25, 0.175, k * 2.1 + 0.7, time * 0.8, armHot, true);
    }
    R.sphere([ch[0] + face * 0.15, ch[1] - 0.02, 0.06], [0.09, 0.32, 0.17], { color: [0.5 * hot, 0.2 * hot, 1.0 * hot], matId: 1, intensity: 0.7 + burst * 1.2 });
  }
}

function addTendril(R: Renderer, base: Vec3, bias: Vec3, len: number, width: number, seed: number, time: number, hot: number, arm: boolean) {
  const N = arm ? 14 : 10;
  const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
  const glowPts: Vec3[] = [], glowW: number[] = [], glowC: Vec4[] = [];
  const speed = arm ? 1.5 : 2.8;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const ang = seed * 1.3 + u * (arm ? 2.6 : 2.8) + time * speed * (arm ? 0.75 : 1);
    const env = Math.sin(Math.min(1, u * 1.08) * Math.PI);
    const rad = (arm ? 0.34 : 0.15) * env * (0.7 + 0.3 * Math.sin(ang * 0.6 + seed));
    const wob = Math.sin(ang * 0.8 + seed * 2.0);
    const q: Vec3 = [
      base[0] + bias[0] * len * u + Math.cos(ang) * rad + (arm ? 0.1 * wob * env : 0.0),
      base[1] + bias[1] * len * u + Math.sin(ang) * rad * (arm ? 0.95 : 0.85) + Math.sin(ang * 1.3) * rad * 0.35,
      base[2] + bias[2] * len * u + Math.cos(ang * 0.9 + seed) * rad * 0.85,
    ];
    pts.push(q);
    widths.push((arm ? width * (0.72 + 0.55 * env) * (1 - u * 0.3) : width * (0.30 + 0.75 * env * (0.6 + 0.4 * u)) * (1 - u * 0.3)));
    const cd: Vec3 = arm ? [0.035, 0.008, 0.125] : [0.040, 0.012, 0.155];
    const cm: Vec3 = arm ? [0.2, 0.06, 0.55] : [0.20, 0.06, 0.54];
    const ctip: Vec3 = arm ? [0.55, 0.22, 1.1] : [0.62, 0.26, 1.2];
    const cc = u < 0.55 ? mix3(cd, cm, u / 0.55) : mix3(cm, ctip, (u - 0.55) / 0.45);
    cols.push([cc[0] * (0.65 + hot * 0.28), cc[1] * (0.65 + hot * 0.28), cc[2] * (0.7 + hot * 0.28), 0.97 - u * 0.12]);
    glowPts.push([q[0], q[1], q[2] + 0.02]);
    glowW.push(widths[i] * (arm ? 1.4 : 0.82));
    const edge = Math.pow(1 - u, 0.8);
    glowC.push([(arm ? 0.25 : 0.22) * hot * edge, (arm ? 0.08 : 0.08) * hot * edge, (arm ? 0.7 : 0.62) * hot * edge, 0.06 + 0.10 * env]);
  }
  R.ribbon({ pts, widths, colors: cols, additive: false });
  R.ribbon({ pts: glowPts, widths: glowW, colors: glowC, additive: true });
}
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// =====================================================================================
// CABLE FX — white-blue lightning arcs on fists, elbows, shoulders, coil and Awakening.
// =====================================================================================
function cableFX(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const ch = J.chest;
  const boltHot: Vec3 = [0.62 + burst * 0.4, 0.80 + burst * 0.35, 1.50 + burst * 0.5];
  const boltGlow: Vec3 = [0.14, 0.34, 0.95];
  if (awakened) {
    const hd = J.head;
    for (const s of [1, -1] as const) R.sphere([hd[0] + face * 0.118, hd[1] + 0.038, s * 0.054], 0.036, { color: [0.72, 0.9, 1.6], matId: 1, intensity: 2.2 });
  }
  const heavyWind = f.state === 'attack' && f.attack === 'heavy' && f.attackTicks <= 36;
  const arcBoost = 0.36 + flash * 1.1 + aw * 0.8 + burst * 1.2 + (heavyWind ? 0.6 : 0);
  const jit = (0.13 + aw * 0.07 + (heavyWind ? 0.12 : 0)) * (0.9 + Math.sin(time * 3) * 0.1);
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    addBolt(R, lerp3(sh, el, 0.30), ha, 1.3 + s * 2.1, time, jit, 0.032, arcBoost, boltHot, boltGlow);
    addBolt(R, el, [ha[0] + face * 0.14, ha[1] + 0.13, ha[2] + 0.15], 2.7 + s * 1.7, time + 0.4, jit * 0.85, 0.026, arcBoost * 0.95, boltHot, boltGlow);
    const ring = (k: number): Vec3 => [ha[0] + face * (0.13 + k * 0.08), ha[1] + 0.09 + k * 0.13, ha[2] + 0.12];
    addBolt(R, ha, ring(1), 5.1 + s * 3.3, time + 0.2, jit * 0.6, 0.026, arcBoost * 1.15, boltHot, boltGlow);
    addBolt(R, sh, [sh[0] - face * (0.32 + 0.06 * s), sh[1] + 0.10, sh[2] + s * 0.24], 7.7 + s * 1.9, time + 0.15, jit * 0.7, 0.026, arcBoost * 0.9, boltHot, boltGlow);
    addBolt(R, lerp3(sh, el, 0.5), [el[0] - face * 0.22, el[1] + 0.06, el[2] + s * 0.24], 8.3 + s * 2.4, time + 0.7, jit * 0.65, 0.024, arcBoost * 0.85, boltHot, boltGlow);
  }
  // arcs leaping across behind the shoulders and around the coil
  const arcTop: Vec3 = [ch[0] - face * 0.30, ch[1] + 0.20, -0.02];
  const shL = J.shoulderL;
  addBolt(R, lerp3(shL, J.shoulderR, 0.1), arcTop, 8.2, time * 1.1, jit, 0.030, arcBoost, boltHot, boltGlow);
  addBolt(R, arcTop, lerp3(J.shoulderR, shL, 0.1), 9.6, time * 1.1 + 0.3, jit, 0.030, arcBoost, boltHot, boltGlow);
  if (awakened) {
    for (let k = 0; k < 3; k++) {
      const a: Vec3 = [ch[0] - face * (0.15 + k * 0.08), ch[1] + 0.2 + k * 0.12, -0.1 + k * 0.12];
      const b: Vec3 = [ch[0] - face * (0.9 + k * 0.35), ch[1] + 0.9 + k * 0.2, 0.15 - k * 0.15];
      addBolt(R, a, b, 12.0 + k * 3.7, time + k * 0.3, 0.42, 0.040, arcBoost * 1.05, boltHot, boltGlow);
    }
    addBolt(R, J.shoulderL, [J.pelvis[0] + face * 0.7, 0.32, 0.3], 17.2, time, 0.4, 0.032, arcBoost, boltHot, boltGlow);
    addBolt(R, J.shoulderR, [J.pelvis[0] - face * 0.7, 0.32, -0.2], 18.4, time + 0.5, 0.4, 0.032, arcBoost, boltHot, boltGlow);
    R.sphere([ch[0] + face * 0.2, ch[1] + 0.02, 0.1], [0.06, 0.32, 0.34], { color: [0.30, 0.58, 1.15], matId: 1, intensity: 0.28 + burst * 0.5 + 0.16 * Math.sin(time * 18) });
  }
}
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function addBolt(R: Renderer, a: Vec3, b: Vec3, seed: number, time: number, jitter: number, width: number, alpha: number, hot: Vec3, glow: Vec3) {
  const N = 7;
  const step = Math.floor(time * 26 + seed * 3.1);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  const px = -dy / l, py = dx / l;
  const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [], gpts: Vec3[] = [], gw: number[] = [], gc: Vec4[] = [];
  const flick = 0.74 + 0.26 * Math.sin(time * 34 + seed * 5.3);
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const env = Math.sin(u * Math.PI) * 0.92 + 0.08 * u;
    const h1 = hash1(seed * 31.7 + i * 13.1 + step * 7.7) - 0.5;
    const h2 = hash1(seed * 19.3 + i * 7.3 + step * 3.1) - 0.5;
    const h3 = hash1(seed * 43.9 + i * 3.7 + step * 11.3) - 0.5;
    const q: Vec3 = [
      lerp3a(a[0], b[0], u) + (px * h1 + 0.35 * h3) * jitter * env * 2.0,
      lerp3a(a[1], b[1], u) + (py * h1 + 0.5 * h2) * jitter * env * 2.0,
      lerp3a(a[2], b[2], u) + h3 * jitter * 1.2 * env + 0.04,
    ];
    pts.push(q);
    widths.push(width * 0.58 * (0.55 + 0.75 * env) * (i === 0 || i === N - 1 ? 0.6 : 1));
    cols.push([hot[0] * alpha * flick, hot[1] * alpha * flick, hot[2] * alpha * flick, 0.8]);
    gpts.push(q); gw.push(width * 1.25 * (0.6 + env));
    gc.push([glow[0] * alpha * 0.4 * flick, glow[1] * alpha * 0.4 * flick, glow[2] * alpha * 0.4 * flick, 0.28]);
  }
  R.ribbon({ pts: gpts, widths: gw, colors: gc, additive: true });
  R.ribbon({ pts, widths, colors: cols, additive: true });
}
const lerp3a = (a: number, b: number, t: number) => a + (b - a) * t;
