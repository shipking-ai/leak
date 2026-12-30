// Fighter energy FX and guard barrier. The fighter bodies themselves are real rigged models
// rendered by FighterStage (characters.ts); this module only adds the violet / lightning effects.
import { RenderAPI } from '../engine/renderApi';
import { Vec3, Vec4, clamp01, hash1 } from '../engine/math';
import { computeJointsFor, Joints } from './rig';
import { FighterState, MatchState } from '../sim';
import { MOVES } from './moves';

export interface FighterVisualCtx { f: FighterState; st: MatchState; time: number; flash: number; awakenBurst: number; z?: number; worldX?: number; worldZ?: number; }

export function buildFighterVisual(R: RenderAPI, ctx: FighterVisualCtx) {
  const { f, st, time, flash, awakenBurst } = ctx;
  const face = f.facing;
  const posedState = f.rag ? 'ragdoll' : f.state;
  const J: Joints = f.rag ? f.rag.joints : computeJointsFor({
    char: f.char, x: f.x, facing: face, state: posedState, stateTicks: f.stateTicks,
    attack: f.attack, attackTicks: f.attackTicks, vx: f.vx, time: st.tick,
  });
  const side: 0 | 1 = st.f[1] === f ? 1 : 0;
  if (f.char === 0) rookFX(R, f, J, time, flash, awakenBurst);
  else if (f.char === 1) cableFX(R, f, J, time, flash, awakenBurst);
  else if (f.char === 2) blastFX(R, f, J, time, flash, awakenBurst, side);
  else cipherFX(R, f, J, time, flash, awakenBurst, side);

  // Guard / parry barrier flash in front of a blocking fighter
  if (f.state === 'block' && !f.rag) {
    const parry = f.parryTicks > 0 ? 1 : 0;
    if (f.char === 2) { blastGuard(R, f, time, parry, side); return; }
    if (f.char === 3) { cipherGuard(R, f, time, parry, side); return; }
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
function rookFX(R: RenderAPI, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const hot = 0.9 + flash * 1.35 + aw * 0.75 + burst * 1.25;
  const violetHi: Vec3 = [0.88 * hot, 0.46 * hot, 1.65 * hot];
  if (awakened) {
    const hd = J.head;
    for (const s of [1, -1] as const) R.sphere([hd[0] + face * 0.112, hd[1] + 0.036, s * 0.050], 0.034, { color: violetHi, matId: 1, intensity: 2.2 });
  }
  const atkMv = f.state === 'attack' && f.attack ? MOVES[f.char][f.attack] : null;
  const inHeavy = atkMv !== null && atkMv.id === 'heavy';
  const heavyPhase = atkMv ? clamp01(f.attackTicks / Math.max(1, atkMv.startup)) : 0;
  const strikeAmt = atkMv && f.attackTicks >= atkMv.startup ? 1 : 0;
  const atkCharge = atkMv ? (heavyPhase * (1 - strikeAmt) + strikeAmt * 1.6) * (atkMv.id === 'light1' ? 0.2 : atkMv.id === 'light2' ? 0.35 : atkMv.id === 'light3' ? 0.7 : 0.9) : 0;
  const tendrilLen = 0.70 * (1 + aw * 0.55) * (inHeavy ? 0.75 + heavyPhase * 0.8 + strikeAmt * 1.7 : 1 + atkCharge * 0.45);
  const tendrilBiasFist: Vec3 = inHeavy
    ? [face * (0.55 + heavyPhase * 0.9 + strikeAmt * 1.4), 0.35 - strikeAmt * 0.12, 0.20]
    : atkMv && strikeAmt
      ? [face * (0.85 + atkCharge * 0.5), 0.42, 0.22]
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

function addTendril(R: RenderAPI, base: Vec3, bias: Vec3, len: number, width: number, seed: number, time: number, hot: number, arm: boolean) {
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
function cableFX(R: RenderAPI, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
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
  const atkMv = f.state === 'attack' && f.attack ? MOVES[f.char][f.attack] : null;
  const inWind = atkMv !== null && f.attackTicks <= atkMv.startup;
  const windAmt = atkMv && inWind ? clamp01(f.attackTicks / Math.max(1, atkMv.startup)) : 0;
  const windBoost = atkMv ? windAmt * (atkMv.id === 'heavy' ? 0.6 : atkMv.id === 'light3' ? 0.38 : 0.16) : 0;
  const arcBoost = 0.36 + flash * 1.1 + aw * 0.8 + burst * 1.2 + windBoost + (atkMv && !inWind ? 0.22 : 0);
  const jit = (0.13 + aw * 0.07 + windBoost * 0.2) * (0.9 + Math.sin(time * 3) * 0.1);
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

function addBolt(R: RenderAPI, a: Vec3, b: Vec3, seed: number, time: number, jitter: number, width: number, alpha: number, hot: Vec3, glow: Vec3) {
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

// =====================================================================================
// BLASTFORGE FX — molten core regulator, gauntlet heat, flame hair and (when Awakened) the
// removed core floating in front of the chest with flame phoenix wings and rising embers.
// Side 1 swaps orange for ice-blue so a mirror match reads at a glance.
// =====================================================================================
function forgePal(side: 0 | 1) {
  return side === 1
    ? { hot: [0.45, 0.78, 1.75] as Vec3, hi: [0.85, 1.0, 1.9] as Vec3, deep: [0.12, 0.34, 1.0] as Vec3, white: [1.2, 1.45, 2.0] as Vec3 }
    : { hot: [1.65, 0.66, 0.16] as Vec3, hi: [1.9, 1.15, 0.36] as Vec3, deep: [1.0, 0.32, 0.06] as Vec3, white: [2.0, 1.55, 0.95] as Vec3 };
}

function blastGuard(R: RenderAPI, f: FighterState, time: number, parry: number, side: 0 | 1) {
  const face = f.facing;
  const p = forgePal(side);
  const bx = f.x + face * 0.62;
  const boost = parry ? 1 : 0;
  // molten rock shield: five chunky dark slabs floating in a shield wall, glowing seams and sparks
  for (let i = 0; i < 5; i++) {
    const u = i / 4;
    const y = 0.46 + u * 1.3;
    const wob = parry ? 0.12 : 0.03 * Math.sin(time * 5 + i * 1.3);
    const x = bx + face * (0.04 + Math.sin(u * Math.PI) * 0.1 + wob);
    const z = (i % 2 === 0 ? 1 : -1) * 0.06;
    R.sphere([x, y, 0.3 + z], [0.22, 0.3, 0.13], { color: [0.12, 0.085, 0.07], emissive: p.deep, intensity: 0.35 + boost * 0.9 + 0.12 * Math.sin(time * 8 + i), matId: 0, gloss: 0.25, rim: 0.4, rimColor: p.hot });
  }
  for (let k = 0; k < 3; k++) {
    const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, y = 0.36 + u * 1.55;
      pts.push([bx + face * (0.13 + Math.sin(u * Math.PI) * 0.09 + k * 0.025), y, 0.3 + Math.sin(u * 5 + k * 2.1 + time * 3) * 0.05]);
      widths.push(0.045 + 0.06 * Math.sin(u * Math.PI));
      const a = (parry ? 0.9 : 0.34 + 0.12 * Math.sin(time * 12 + u * 6 + k)) * (0.6 + 0.4 * Math.sin(u * Math.PI));
      const c: Vec3 = k === 1 ? p.hi : p.hot;
      cols.push([c[0] * a, c[1] * a, c[2] * a, 0.95]);
    }
    R.ribbon({ pts, widths, colors: cols, additive: true });
  }
  // sparks jumping off the rock plates
  for (let i = 0; i < 6; i++) {
    const t = time * 3.2 + i * 1.7;
    const sx = bx + face * (0.18 + 0.07 * Math.sin(t * 1.3 + i));
    const sy = 0.5 + ((t * 0.45 + i * 0.21) % 1) * 1.15;
    const sz = 0.3 + 0.16 * Math.sin(t + i * 2.2);
    R.sphere([sx, sy, sz], 0.045 + boost * 0.025, { color: p.hi, matId: 1, intensity: 1.5 + boost * 0.7 });
  }
}

function blastFX(R: RenderAPI, f: FighterState, J: Joints, time: number, flash: number, burst: number, side: 0 | 1) {
  const face = f.facing;
  const p = forgePal(side);
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const ch = J.chest, hd = J.head;
  const atkMv = f.state === 'attack' && f.attack ? MOVES[f.char][f.attack] : null;
  const windAmt = atkMv && f.attackTicks <= atkMv.startup ? clamp01(f.attackTicks / Math.max(1, atkMv.startup)) : 0;
  const strikeAmt = atkMv && f.attackTicks >= atkMv.startup ? 1 : 0;
  const charge = atkMv ? (windAmt * (1 - strikeAmt) + strikeAmt * 1.5) * (atkMv.id === 'heavy' ? 1.0 : atkMv.id === 'light3' ? 0.65 : 0.4) : 0;
  const heat = 1 + flash * 1.1 + aw * 0.8 + burst * 1.3 + charge * 0.8;
  // eye slits glowing in the skull helmet
  for (const s of [1, -1] as const) {
    R.sphere([hd[0] + face * 0.155, hd[1] + 0.085, s * 0.04], 0.032, { color: p.hi, matId: 1, intensity: (awakened ? 2.6 : 1.7) + flash + burst * 1.2 });
  }
  // molten core regulator on the chest (normal) / removed core floating in front (Awakened)
  if (!awakened) {
    R.sphere([ch[0] + face * 0.165, ch[1] - 0.01, 0.0], [0.07, 0.13, 0.13], { color: [p.hot[0] * 0.75, p.hot[1] * 0.75, p.hot[2] * 0.75], matId: 1, intensity: 0.9 + charge * 1.4 + flash * 0.8 });
    R.sphere([ch[0] + face * 0.2, ch[1] - 0.01, 0.0], [0.035, 0.075, 0.075], { color: p.hi, matId: 1, intensity: 1.4 + charge * 1.5 });
  } else {
    const fx = ch[0] + face * (0.42 + 0.04 * Math.sin(time * 3.1));
    const fy = ch[1] + 0.1 + 0.035 * Math.sin(time * 2.4 + 0.6);
    const fz = 0.06;
    // white-hot removed core
    R.sphere([fx, fy, fz], [0.13, 0.19, 0.19], { color: p.white, matId: 1, intensity: 2.1 + burst * 1.2 + 0.25 * Math.sin(time * 11) });
    R.sphere([fx, fy, fz], [0.07, 0.1, 0.1], { color: [1.9, 1.9, 1.9], matId: 1, intensity: 1.6 });
    // regulator halo around the floating core
    for (let k = 0; k < 2; k++) {
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const rad = k === 0 ? 0.22 : 0.15;
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        pts.push([fx + face * 0.03 * k, fy + Math.cos(a) * rad, fz + Math.sin(a) * rad * (k === 0 ? 0.62 : 1)]);
        widths.push(k === 0 ? 0.035 : 0.022);
        cols.push([p.hot[0] * 0.8, p.hot[1] * 0.8, p.hot[2] * 0.85, 0.8]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
    }
    // tether of heat from the chest socket to the floating core
    const tp: Vec3[] = [], tw: number[] = [], tc: Vec4[] = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      tp.push([ch[0] + face * (0.12 + u * 0.3), ch[1] - 0.01 + (fy - ch[1] + 0.01) * u + Math.sin(u * Math.PI + time * 6) * 0.025, 0.02 + fz * u]);
      tw.push(0.07 + 0.04 * Math.sin(u * Math.PI));
      tc.push([p.hot[0] * 0.7, p.hot[1] * 0.7, p.hot[2] * 0.75, 0.5 * Math.sin(u * Math.PI)]);
    }
    R.ribbon({ pts: tp, widths: tw, colors: tc, additive: true });
    // phoenix flame wings behind the back (three feather ribbons per side)
    const wingHot = 1 + burst * 1.4 + flash * 0.6;
    for (const s of [1, -1] as const) {
      for (let k = 0; k < 3; k++) {
        const flap = Math.sin(time * 3.2 + k * 0.7 + (s > 0 ? 0 : 1.2)) * 0.2;
        const base: Vec3 = [ch[0] - face * 0.12, ch[1] + 0.08 + k * 0.1, ch[2] + s * 0.12];
        const span = 1.35 + k * 0.32;
        const lift = 1.25 + k * 0.34 + flap;
        const up: Vec3 = [-face * (0.38 + k * 0.12), lift, s * (0.55 + k * 0.28)];
        const N = 14;
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        for (let i = 0; i < N; i++) {
          const u = i / (N - 1);
          const env = Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.92);
          const curl = Math.sin(u * Math.PI * 1.4 + time * 2.2 + k) * 0.12 * u;
          pts.push([base[0] + up[0] * span * u + curl + face * 0.25 * u * u, base[1] + up[1] * span * u, base[2] + up[2] * span * 0.72 * u + curl * 0.5 * s]);
          widths.push((0.22 + k * 0.03) * (0.35 + 0.85 * env) * (1 - u * 0.45));
          const a = (0.42 + 0.32 * env) * (0.75 + 0.25 * Math.sin(time * 9 + k * 2 + i * 0.5)) * wingHot;
          const c: Vec3 = u < 0.45 ? p.deep : u < 0.8 ? p.hot : p.hi;
          cols.push([c[0] * a, c[1] * a, c[2] * a, 0.9]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
      }
    }
    // orbiting embers around the removed core
    for (let k = 0; k < 5; k++) {
      const a = time * 2.6 + k * 1.257;
      const rad = 0.34 + 0.08 * Math.sin(time * 3 + k);
      R.sphere([fx + Math.cos(a) * 0.05, fy + Math.sin(a) * rad, fz + Math.cos(a) * rad], 0.038 + 0.012 * Math.sin(time * 8 + k), { color: p.hi, matId: 1, intensity: 1.8 });
    }
  }
  // gauntlet heat: fists and forearms glow more as a move charges
  for (const s of [1, -1] as const) {
    const ha = s > 0 ? J.handL : J.handR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const n = s > 0 ? 0 : 1;
    const heavyBias = atkMv && atkMv.id === 'heavy' ? face * (0.25 * charge + 0.1) : (atkMv && atkMv.id === 'light3' ? face * 0.14 * charge : 0);
    R.sphere([ha[0] + face * 0.05 + heavyBias, ha[1] + 0.03, ha[2] + s * 0.02], [0.12 + charge * 0.05, 0.16 + charge * 0.06, 0.14], { color: [p.hot[0] * 0.75, p.hot[1] * 0.75, p.hot[2] * 0.8], matId: 1, intensity: 0.7 + flash * 0.9 + aw * 0.45 + charge * 1.7 + burst * 0.8 + n * 0.02 });
    R.sphere([el[0] - face * 0.02, el[1], el[2] + s * 0.03], 0.055, { color: p.hot, matId: 1, intensity: 0.55 + charge * 0.9 + flash * 0.5 });
  }
  // flame hair wisps rising from the helmet (bigger while Awakened)
  const hairBase: Vec3 = [hd[0] - face * 0.06, hd[1] + 0.2, hd[2]];
  for (let k = 0; k < 3; k++) {
    const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
    const N = 8, len = (0.45 + k * 0.1) * (1 + aw * 0.55);
    const sway = Math.sin(time * 5 + k * 1.7) * 0.08;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      pts.push([hairBase[0] - face * (0.12 + u * 0.34) + sway * u, hairBase[1] + len * u, hairBase[2] + (k - 1) * 0.09 + Math.sin(u * 5 + time * 4 + k) * 0.04]);
      widths.push((0.13 + k * 0.015) * Math.sin(Math.min(1, u * 1.08) * Math.PI) * (1 - u * 0.3));
      const a = (0.55 + 0.35 * Math.sin(time * 11 + i + k)) * (0.8 + aw * 0.4);
      const c: Vec3 = u < 0.5 ? p.deep : u < 0.82 ? p.hot : p.hi;
      cols.push([c[0] * a, c[1] * a, c[2] * a, 0.9]);
    }
    R.ribbon({ pts, widths, colors: cols, additive: true });
  }
  // heat shimmer ribbon around the body while Awakened
  if (awakened) {
    for (let k = 0; k < 2; k++) {
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const rad = 0.52 + k * 0.18;
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        pts.push([J.pelvis[0] + Math.cos(a) * rad * 0.7, 0.12 + 0.05 * Math.sin(a * 4 + time * 5 + k) + k * 0.06, Math.sin(a) * rad * 0.55]);
        widths.push(0.06);
        cols.push([p.hot[0] * 0.55, p.hot[1] * 0.55, p.hot[2] * 0.6, 0.45 * (0.7 + 0.3 * Math.sin(a * 3 + time * 6))]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
    }
  }
  void heat;
}

// =====================================================================================
// CIPHER FX — slit/X eye glow, glitch afterimages on dash and Rewrite Step, the Rewrite
// wind-up scan telegraph, the shard dive trail, glass cut arcs and (Awakened) shard wings,
// crown and rotating floor glyph ring. Side 1 swaps green for magenta.
// =====================================================================================
function cipherPal(side: 0 | 1): { main: Vec3; hot: Vec3; deep: Vec3; white: Vec3 } {
  return side === 1
    ? { main: [1.8, 0.36, 1.45], hot: [2.2, 0.82, 1.95], deep: [0.5, 0.05, 0.4], white: [2.2, 1.5, 2.1] }
    : { main: [0.36, 1.7, 0.78], hot: [0.86, 2.2, 1.3], deep: [0.03, 0.42, 0.18], white: [1.7, 2.2, 1.9] };
}

function cipherGuard(R: RenderAPI, f: FighterState, time: number, parry: number, side: 0 | 1) {
  const face = f.facing;
  const p = cipherPal(side);
  const bx = f.x + face * 0.62;
  const boost = parry ? 1 : 0;
  // floating glass plates hanging in a shield wall
  for (let i = 0; i < 6; i++) {
    const u = i / 5;
    const y = 0.5 + u * 1.25;
    const arc = Math.sin(u * Math.PI);
    const wob = parry ? 0.14 : 0.03 * Math.sin(time * 4.5 + i * 1.3);
    const x = bx + face * (0.03 + arc * 0.1 + wob);
    const z = (i % 2 === 0 ? 1 : -1) * (0.1 + arc * 0.08);
    const spin = time * (parry ? 5 : 1.6) + i * 1.1;
    R.sphere([x, y, 0.3 + z], [0.055, 0.27 + arc * 0.08, 0.17], { color: [p.deep[0] * 0.5, p.deep[1] * 0.5, p.deep[2] * 0.55], emissive: p.main, intensity: 0.5 + boost * 1.1 + 0.15 * Math.sin(time * 9 + i), matId: 0, gloss: 0.85, rim: 0.7, rimColor: p.hot, rot: [0.2, spin, 0.5 * (i % 2 ? 1 : -1)], seed: i + 3 });
  }
  // glowing seams across the wall
  for (let k = 0; k < 3; k++) {
    const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10, y = 0.38 + u * 1.5;
      pts.push([bx + face * (0.13 + Math.sin(u * Math.PI) * 0.09 + k * 0.03), y, 0.3 + Math.sin(u * 5 + k * 2.1 + time * 2.5) * 0.06]);
      widths.push(0.04 + 0.055 * Math.sin(u * Math.PI));
      const a = (parry ? 0.95 : 0.36 + 0.14 * Math.sin(time * 11 + u * 6 + k)) * (0.6 + 0.4 * Math.sin(u * Math.PI));
      const c = k === 1 ? p.hot : p.main;
      cols.push([c[0] * a, c[1] * a, c[2] * a, 0.95]);
    }
    R.ribbon({ pts, widths, colors: cols, additive: true });
  }
  // glitch scan bars flickering across the barrier
  for (let k = 0; k < (parry ? 6 : 3); k++) {
    const s = Math.floor(time * 14 + k * 5.3);
    const h1 = hash1(s * 3.1 + k * 7.7), h2 = hash1(s * 5.3 + k * 2.9);
    const y = 0.55 + h1 * 1.1;
    const w = 0.18 + h2 * 0.34;
    R.cube([bx + face * (0.2 + h1 * 0.05), y, 0.3 - 0.18 + h2 * 0.36], [0.02, 0.035 + h2 * 0.03, w], { color: [p.hot[0] * (parry ? 1.3 : 0.9), p.hot[1] * (parry ? 1.3 : 0.9), p.hot[2] * (parry ? 1.3 : 0.9)], matId: 1, intensity: 1.2 + boost });
  }
}

function cipherFX(R: RenderAPI, f: FighterState, J: Joints, time: number, flash: number, burst: number, side: 0 | 1) {
  const face = f.facing;
  const p = cipherPal(side);
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const hd = J.head, ch = J.chest, pel = J.pelvis;
  // eyes burning through the smooth mask: slit eye on his left, cracked X eye on his right
  // (the character's left is world z = -face, his right is world z = +face)
  const eyeI = (awakened ? 2.4 : 1.7) + flash * 1.0 + burst * 1.1;
  R.sphere([hd[0] + face * 0.185, hd[1] + 0.07, hd[2] - face * 0.058], [0.02, 0.034, 0.086], { color: p.hot, matId: 1, intensity: eyeI });
  for (const a of [0.72, -0.72]) R.sphere([hd[0] + face * 0.185, hd[1] + 0.074, hd[2] + face * 0.056], [0.02, 0.032, 0.098], { color: p.white, matId: 1, intensity: eyeI, rot: [a * face, 0, 0] });
  R.sphere([hd[0] + face * 0.19, hd[1] + 0.066, hd[2] + face * 0.052], 0.03, { color: p.hot, matId: 1, intensity: eyeI * 1.1 });

  // occasional tiny glitch slivers peeling off the cracked side while Awakened (kept subtle so the
  // silhouette stays clean in idle)
  if (awakened) {
    for (let k = 0; k < 2; k++) {
      const tb = Math.floor(time * 8 + k * 3.7);
      const h1 = hash1(tb * 1.31 + k * 7.1 + side * 3.3);
      const h2 = hash1(tb * 2.17 + k * 3.9 + 1.7);
      if (h2 < 0.45) continue;
      const y = 0.6 + h1 * 1.15;
      R.cube([f.x - face * 0.12 + face * (h1 - 0.5) * 0.24, y, 0.14 + face * 0.1 + (h2 - 0.5) * 0.16], [0.12 + h2 * 0.16, 0.014 + h1 * 0.012, 0.02], { color: h1 > 0.5 ? p.hot : p.main, matId: 1, intensity: 0.7 });
    }
  }

  const atkMv = f.state === 'attack' && f.attack ? MOVES[f.char][f.attack] : null;

  // dash: glitch afterimages (fading ghost silhouettes trailing behind) + hard slice bars
  if (f.state === 'dash' && !f.rag) {
    for (let k = 1; k <= 4; k++) {
      const ph = (time * 9 + k * 0.37) % 1;
      const gx = f.x - face * (0.35 + k * 0.42 + ph * 0.25);
      const a = (0.8 - k * 0.16) * (1 - ph * 0.4);
      const c: Vec3 = k % 2 ? p.main : p.hot;
      R.sphere([gx, 1.48, 0.02], [0.2 * a, 0.6 * a, 0.42 * a], { color: [p.deep[0] * a, p.deep[1] * a, p.deep[2] * a], emissive: c, intensity: 0.35 * a, matId: 0, gloss: 0.8, rim: 0.8, rimColor: c });
      R.sphere([gx + face * 0.02, 2.06, 0.02], [0.22 * a, 0.24 * a, 0.22 * a], { color: [p.deep[0] * a, p.deep[1] * a, p.deep[2] * a], emissive: c, intensity: 0.4 * a, matId: 0, gloss: 0.8, rim: 0.8, rimColor: c });
    }
    for (let k = 0; k < 5; k++) {
      const tb = Math.floor(time * 22 + k * 2.3);
      const h1 = hash1(tb * 3.3 + k * 9.1);
      const h2 = hash1(tb * 1.9 + k * 4.3);
      const gx = f.x - face * (0.25 + h1 * 1.5);
      R.cube([gx, 0.5 + h2 * 1.5, 0.05 + (h1 - 0.5) * 0.3], [0.3 + h2 * 0.3, 0.035, 0.22 + h1 * 0.2], { color: [p.hot[0] * 1.2, p.hot[1] * 1.2, p.hot[2] * 1.2], matId: 2, intensity: 1.6 });
    }
  }

  // Rewrite Step: readable 12-tick wind-up (closing rings, locator beam, rising glitch scan bars,
  // converging shards) then a brief arrival afterimage left at the new spot.
  if (atkMv && atkMv.id === 'heavy' && !f.airAttack) {
    const su = atkMv.startup;
    if (f.attackTicks <= su) {
      const u = clamp01(f.attackTicks / Math.max(1, su));
      for (let k = 0; k < 2; k++) {
        const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
        const rad = (1.35 - k * 0.45) * (1 - u * 0.72);
        for (let i = 0; i <= 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          pts.push([f.x + Math.cos(a) * rad, 0.03 + k * 0.01, 0.05 + Math.sin(a) * rad * 0.62]);
          widths.push(0.07 + u * 0.06);
          const c = k === 0 ? p.main : p.hot;
          cols.push([c[0] * (0.5 + u * 0.9), c[1] * (0.5 + u * 0.9), c[2] * (0.5 + u * 0.9), 0.85]);
        }
        R.ribbon({ pts, widths, colors: cols, additive: true });
      }
      const bh = 0.9 + u * 1.25;
      R.sphere([f.x, bh * 0.5 + 0.3, 0.04], [0.03 + u * 0.03, bh, 0.03 + u * 0.03], { color: p.hot, matId: 1, intensity: 0.9 + u * 1.2 });
      R.sphere([f.x, 0.12, 0.05], [0.22 * (1 - u * 0.4), 0.03, 0.16 * (1 - u * 0.4)], { color: p.main, matId: 1, intensity: 0.6 + u });
      for (let k = 0; k < 6; k++) {
        const bu = (u * 1.6 + k / 6) % 1;
        const h = hash1(k * 5.3 + 2.1 + side);
        R.cube([f.x + face * (0.1 + (h - 0.5) * 0.5), 0.35 + bu * 1.8, 0.06 + (k % 3 - 1) * 0.16], [0.34 - k * 0.035, 0.018, 0.022], { color: k % 2 ? p.hot : p.main, matId: 1, intensity: 0.85 + u * 0.9 });
      }
      for (let k = 0; k < 5; k++) {
        const ang = time * 3.4 + k * 1.2566;
        const rr2 = 0.95 - u * 0.55;
        R.sphere([f.x + Math.cos(ang) * rr2 * 0.35, 1.15 + Math.sin(ang * 1.4) * 0.5, 0.08 + Math.sin(ang) * rr2 * 0.28], [0.04, 0.2, 0.09], { color: p.hot, matId: 1, intensity: 1.1 + u, rot: [0.5, ang, 0.6] });
      }
    } else {
      const dt2 = (f.attackTicks - su) / Math.max(1, atkMv.active + atkMv.recovery);
      const a = (1 - clamp01(dt2)) * 0.8;
      if (a > 0.05) R.sphere([f.x - face * 0.35, 1.45, 0.03], [0.18 * a, 0.55 * a, 0.4 * a], { color: [p.deep[0] * a, p.deep[1] * a, p.deep[2] * a], emissive: p.hot, intensity: 0.4 * a, matId: 0, gloss: 0.8, rim: 0.8, rimColor: p.hot });
    }
  }

  // shard dive: glass light streak above the falling body, trailing rings and blade fan
  if ((f.state === 'airslam' || f.airAttack) && f.y > 0.04) {
    const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      pts.push([f.x - face * 0.12 * u + Math.sin(i * 1.7 + time * 20) * 0.04, f.y + 1.4 + u * (1.2 + f.y * 0.8), 0.04 + Math.cos(i * 1.3) * 0.05]);
      widths.push(0.16 * (1 - u * 0.75));
      cols.push([p.hot[0] * (1 - u * 0.6), p.hot[1] * (1 - u * 0.6), p.hot[2] * (1 - u * 0.6), 0.8 * (1 - u * 0.5)]);
    }
    R.ribbon({ pts, widths, colors: cols, additive: true });
    for (let k = 0; k < 3; k++) {
      const ry = 0.1 + ((time * 2.4 + k * 0.33) % 1) * Math.max(0.3, f.y);
      R.sphere([f.x - face * 0.05, ry, 0.04], [0.42 - k * 0.06, 0.035, 0.3 - k * 0.04], { color: p.main, matId: 1, intensity: 0.7 });
    }
    for (const s of [1, -1] as const) {
      const ha = s > 0 ? J.handL : J.handR;
      R.sphere([ha[0] + face * 0.12, ha[1] - 0.2, ha[2]], [0.05, 0.62, 0.11], { color: p.hot, matId: 1, intensity: 1.2 + flash, rot: [0.2, 0, face * s * 0.32] });
    }
  }

  // light chain: glass cut arcs sweeping off the striking hand on the active frames
  const lightMv = atkMv && atkMv.id !== 'heavy' ? atkMv : null;
  if (lightMv && f.attackTicks >= lightMv.startup - 1 && f.attackTicks <= lightMv.startup + lightMv.active + 3) {
    const u = clamp01((f.attackTicks - (lightMv.startup - 1)) / (lightMv.active + 4));
    const a = 1 - u;
    const ha = lightMv.id === 'light2' ? J.handL : J.handR;
    for (let k = 0; k < 2; k++) {
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const rad = (lightMv.id === 'light3' ? 0.86 : 0.62) + k * 0.12;
      const tilt = (lightMv.id === 'light1' ? -0.35 : lightMv.id === 'light2' ? 0.6 : 0.1) + k * 0.5;
      for (let i = 0; i <= 9; i++) {
        const w = (i / 9 - 0.5) * 2.1;
        pts.push([ha[0] + face * (0.32 + Math.cos(w) * rad * 0.6), ha[1] + 0.12 + Math.sin(w) * rad * Math.sin(tilt) * 0.8, ha[2] + Math.sin(w) * rad * 0.5 * Math.cos(tilt) + 0.12]);
        widths.push((0.2 - Math.abs(w) * 0.06) * a * (k ? 0.6 : 1));
        const c = k === 0 ? p.hot : p.main;
        cols.push([c[0] * a * 1.2, c[1] * a * 1.2, c[2] * a * 1.2, 0.9 * a]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
    }
  }

  // Awakening: giant shard wings fanning behind the shoulders, a crown of orbiting shards and a
  // rotating ring of broken code glyphs on the floor.
  if (awakened) {
    const wk = 1 + burst * 1.6 + flash * 0.7;
    for (const s of [1, -1] as const) {
      for (let k = 0; k < 3; k++) {
        const base: Vec3 = [ch[0] - face * 0.2, ch[1] + 0.18 + k * 0.06, ch[2] + s * (0.2 + k * 0.12)];
        const ang = 0.55 + k * 0.3 + Math.sin(time * 2.4 + k * 0.8 + (s > 0 ? 0 : 1.4)) * 0.12;
        const len = (1.15 + k * 0.4) * (0.9 + burst * 0.3);
        const tip: Vec3 = [base[0] - face * Math.cos(ang) * len * 0.55, base[1] + Math.sin(ang) * len, base[2] + s * (0.35 + Math.cos(ang) * 0.4) * len * 0.55];
        const mid: Vec3 = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2, (base[2] + tip[2]) / 2 + 0.01];
        const pts: Vec3[] = [base, mid, tip];
        const widths = [0.1 + k * 0.02, 0.24 + k * 0.03, 0.02];
        // softer than the first pass: the wings should frame the body, not white out the arena
        const cols: Vec4[] = [[p.main[0] * wk * 0.46, p.main[1] * wk * 0.46, p.main[2] * wk * 0.46, 0.48], [p.hot[0] * wk * 0.52, p.hot[1] * wk * 0.52, p.hot[2] * wk * 0.52, 0.64], [p.white[0] * wk * 0.62, p.white[1] * wk * 0.62, p.white[2] * wk * 0.62, 0.8]];
        R.ribbon({ pts, widths, colors: cols, additive: true });
        R.sphere(tip, [0.045, 0.22, 0.07], { color: p.hot, matId: 1, intensity: 1.25 + burst });
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = time * 1.6 + k * 1.047;
      R.sphere([hd[0] + Math.cos(a) * 0.42, hd[1] + 0.36 + Math.sin(a * 2 + k) * 0.06, hd[2] + Math.sin(a) * 0.34], [0.05, 0.22, 0.08], { color: p.hot, matId: 1, intensity: 1.2 + 0.4 * Math.sin(time * 6 + k), rot: [0.4, -a, 0.5] });
    }
    for (let k = 0; k < 2; k++) {
      const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
      const rad = 0.95 + k * 0.3;
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        pts.push([pel[0] + Math.cos(a) * rad, 0.04 + k * 0.02, 0.04 + Math.sin(a) * rad * 0.6]);
        const seg = 0.35 + 0.65 * Math.max(0, Math.sin(a * 7 + time * (k ? -3 : 3)));
        widths.push(0.12 * seg + 0.02);
        cols.push([p.main[0] * 0.85 * seg, p.main[1] * 0.85 * seg, p.main[2] * 0.85 * seg, 0.7]);
      }
      R.ribbon({ pts, widths, colors: cols, additive: true });
    }
  }
}
