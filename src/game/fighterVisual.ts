// Procedural fighter bodies and accessories: ROOK (violet shadow) and CABLE (white-blue storm).
import { Renderer } from '../engine/renderer';
import { Vec3, Vec4, lerp, clamp01, hash1 } from '../engine/math';
import { computeJointsFor, JOINT_NAMES, Joints } from './rig';
import { FighterState, MatchState } from '../sim';

const Z: Vec3 = [0, 0, 1];
const U: Vec3 = [0, 1, 0];
const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const lerpP = (a: Vec3, b: Vec3, t: number): Vec3 => mix(a, b, t);

export interface FighterVisualCtx { f: FighterState; st: MatchState; time: number; flash: number; awakenBurst: number; }

export function buildFighterVisual(R: Renderer, ctx: FighterVisualCtx) {
  const { f, st, time, flash, awakenBurst } = ctx;
  const char = f.char;
  const face = f.facing;
  const posedState = f.rag ? 'ragdoll' : f.state;
  const J: Joints = f.rag ? f.rag.joints : computeJointsFor({
    char, x: f.x, facing: face, state: posedState, stateTicks: f.stateTicks,
    attack: f.attack, attackTicks: f.attackTicks, vx: f.vx, time: st.tick,
  });
  if (char === 0) drawRook(R, f, J, time, flash, awakenBurst);
  else drawCable(R, f, J, time, flash, awakenBurst);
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

function drawRook(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const hot = 0.85 + flash * 1.5 + aw * 0.75 + burst * 1.4;
  const bright = 1 + flash * 2.2 + burst * 1.2;
  const C = (c: Vec3, f2 = 1): Vec3 => [c[0] * bright * f2 + flash * 0.75, c[1] * bright * f2 + flash * 0.72, c[2] * bright * f2 + flash * 0.85];
  const suit = C([0.020, 0.017, 0.048]);
  const suitMid = C([0.036, 0.030, 0.084]);
  const plate = C([0.052, 0.044, 0.108]);
  const wrap = C([0.105, 0.085, 0.185]);
  const black = C([0.014, 0.014, 0.03]);
  const skin = C([0.54, 0.34, 0.24]);
  const violet: [number, number, number] = [0.68 * hot, 0.30 * hot, 1.25 * hot];
  const violetPale: [number, number, number] = [0.95 * hot, 0.62 * hot, 1.6 * hot];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  // Torso: lean dark techwear hoodie, armor chest shell, belt
  R.capsule(p, ch, 0.205, { color: suit, gloss: 0.36, rim: 0.82 }, 0.158);
  R.capsule(lerpP(p, ch, 0.5), lerpP(p, ch, 0.98), 0.228, { color: plate, gloss: 0.42, rim: 0.92 }, 0.178);
  R.capsule(lerpP(p, ch, 0.02), lerpP(p, ch, 0.16), 0.214, { color: suitMid, gloss: 0.5, rim: 0.8 }, 0.168);
  // belt across hips
  R.capsule(J.hipL, J.hipR, 0.09, { color: black, gloss: 0.55, rim: 0.7 });
  R.sphere([p[0] + face * 0.12, p[1] + 0.02, 0.02], [0.11, 0.12, 0.13], { color: plate, gloss: 0.5 });
  R.cube([p[0] + face * 0.175, p[1] + 0.03, 0.03], [0.035, 0.06, 0.075], { color: violetPale, matId: 1, intensity: 2.2 });

  // Shoulders with sharp techwear pauldron spikes
  R.sphere(J.shoulderL, [0.36, 0.32, 0.35], { color: suitMid, gloss: 0.4, rim: 0.9 });
  R.sphere(J.shoulderR, [0.35, 0.31, 0.34], { color: suitMid, gloss: 0.4, rim: 0.9 });
  R.cone(J.shoulderL, [J.shoulderL[0] - face * 0.03, J.shoulderL[1] + 0.27, J.shoulderL[2] + 0.17], 0.13, { color: plate, gloss: 0.45, rim: 1.05 });
  R.cone(J.shoulderR, [J.shoulderR[0] - face * 0.03, J.shoulderR[1] + 0.27, J.shoulderR[2] - 0.17], 0.12, { color: plate, gloss: 0.45, rim: 1.05 });

  // Neck + hooded head
  R.capsule(ch, nk, 0.10, { color: black, gloss: 0.25, rim: 0.8 });
  R.sphere(hd, 0.33, { color: skin, gloss: 0.25, rim: 1.15 });
  // hood shell sits behind the face
  R.sphere([hd[0] - face * 0.10, hd[1] + 0.045, hd[2] - 0.03], [0.43, 0.48, 0.45], { color: suitMid, gloss: 0.32, rim: 0.95 });
  R.cone([hd[0] - face * 0.08, hd[1] + 0.17, hd[2] - 0.03], [hd[0] - face * 0.30, hd[1] + 0.25, hd[2] - 0.05], 0.125, { color: plate, gloss: 0.4, rim: 1.05 });
  // collar of the hoodie
  R.capsule([ch[0] - face * 0.02, ch[1] + 0.02, 0.20], [ch[0] - face * 0.04, ch[1] + 0.22, 0.14], 0.075, { color: suitMid, gloss: 0.35, rim: 1.2 });
  // half mask
  R.sphere([hd[0] + face * 0.075, hd[1] - 0.066, hd[2] + 0.005], [0.185, 0.175, 0.265], { color: black, gloss: 0.5, rim: 1.3 });
  // glowing eye slit
  R.cube([hd[0] + face * 0.158, hd[1] + 0.026, hd[2] + 0.005], [0.03, 0.028, 0.19], { color: violetPale, matId: 1, intensity: 3.4 + aw * 1.5 });
  R.sphere([hd[0] + face * 0.166, hd[1] + 0.026, hd[2] + 0.062], 0.05, { color: [1.2 * hot, 0.8 * hot, 1.8 * hot], matId: 1, intensity: 2.5 });
  R.sphere([hd[0] + face * 0.166, hd[1] + 0.026, hd[2] - 0.052], 0.04, { color: [1.2 * hot, 0.8 * hot, 1.8 * hot], matId: 1, intensity: 2.5 });
  // mask side seam
  R.capsule([hd[0] + face * 0.12, hd[1] - 0.02, hd[2] + 0.11], [hd[0] + face * 0.03, hd[1] - 0.11, hd[2] + 0.12], 0.018, { color: violet, matId: 1, intensity: 2.0 });

  // Arms: sleeves, wraps, fists with glowing knuckles
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? J.shoulderL : J.shoulderR;
    const el = side > 0 ? J.elbowL : J.elbowR;
    const ha = side > 0 ? J.handL : J.handR;
    R.capsule(sh, el, 0.108, { color: suit, gloss: 0.36, rim: 0.85 });
    R.sphere(el, 0.205, { color: suitMid, gloss: 0.4, rim: 0.85 });
    R.capsule(el, ha, 0.09, { color: wrap, gloss: 0.32, rim: 0.8 });
    // wrap bands
    const w1 = lerpP(el, ha, 0.35), w2 = lerpP(el, ha, 0.68);
    const mid: Vec3 = [el[0], el[1], el[2]];
    R.capsule(lerpP(mid, w1, 0.82), lerpP(mid, w1, 1.0), 0.092, { color: suitMid, gloss: 0.4, rim: 1.0 });
    R.capsule(lerpP(mid, w2, 0.92), lerpP(mid, w2, 1.0), 0.09, { color: suitMid, gloss: 0.4, rim: 1.0 });
    R.sphere(ha, [0.195, 0.175, 0.185], { color: black, gloss: 0.45, rim: 0.8 });
    R.sphere([ha[0] + face * 0.055, ha[1] + 0.035, ha[2] + 0.062], 0.095, { color: violetPale, matId: 1, intensity: 1.8 + aw * 1.4 });
  }

  // Legs and boots
  for (const side of [1, -1] as const) {
    const hip = side > 0 ? J.hipL : J.hipR;
    const knee = side > 0 ? J.kneeL : J.kneeR;
    const foot = side > 0 ? J.footL : J.footR;
    R.capsule(hip, knee, 0.128, { color: suit, gloss: 0.34, rim: 0.82 }, 0.123);
    R.sphere(knee, 0.225, { color: plate, gloss: 0.42, rim: 0.9 });
    R.capsule(knee, foot, 0.105, { color: suit, gloss: 0.34, rim: 0.8 });
    // angular shin guard flare
    R.cone(lerpP(knee, foot, 0.42), lerpP(knee, foot, 0.78), 0.115, { color: suitMid, gloss: 0.4, rim: 0.92 });
    // boot
    R.sphere([foot[0] + face * 0.075, foot[1] + 0.03, foot[2]], [0.37, 0.175, 0.195], { color: black, gloss: 0.55, rim: 0.85 });
    R.capsule([foot[0] - face * 0.02, foot[1] + 0.06, foot[2]], [foot[0] + face * 0.03, foot[1] + 0.2, foot[2]], 0.092, { color: plate, gloss: 0.45, rim: 0.85 });
  }

  // Glowing seams (emissive strips that follow the limbs)
  const seam = (a: Vec3, b: Vec3, r = 0.017, k = 2.3) => R.capsule(a, b, r, { color: violetPale, matId: 1, intensity: k + aw * 0.9 });
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? J.shoulderL : J.shoulderR;
    const el = side > 0 ? J.elbowL : J.elbowR;
    const ha = side > 0 ? J.handL : J.handR;
    const hip = side > 0 ? J.hipL : J.hipR;
    const knee = side > 0 ? J.kneeL : J.kneeR;
    const foot = side > 0 ? J.footL : J.footR;
    seam([sh[0] + face * 0.05, sh[1] + 0.055, sh[2] + side * 0.1], [el[0] + face * 0.035, el[1], el[2] + side * 0.095], 0.012, 1.65);
    seam([el[0] + face * 0.035, el[1], el[2] + side * 0.085], [ha[0] + face * 0.02, ha[1] - 0.02, ha[2] + side * 0.07], 0.011, 1.55);
    seam([hip[0] + face * 0.06, hip[1] - 0.02, hip[2] + side * 0.11], [knee[0] + face * 0.055, knee[1] + 0.02, knee[2] + side * 0.085], 0.012, 1.5);
    seam([knee[0] + face * 0.055, knee[1] - 0.04, knee[2] + side * 0.08], [foot[0] + face * 0.06, foot[1] + 0.12, foot[2] + side * 0.065], 0.011, 1.45);
  }
  // torso seams: two clean vertical tech lines instead of a busy web
  seam([ch[0] + face * 0.165, ch[1] - 0.02, 0.09], [lerpP(ch, p, 0.72)[0] + face * 0.155, lerpP(ch, p, 0.72)[1], 0.08], 0.012, 1.5);
  seam([ch[0] + face * 0.06, ch[1] + 0.03, 0.18], [ch[0] + face * 0.02, ch[1] - 0.18, 0.185], 0.011, 1.35);

  // ---------- Flowing violet scarf ----------
  const scarfFlick = f.state === 'dash' ? 1.35 : 1 + aw * 0.22 + (f.state === 'attack' ? 0.18 : 0);
  const base = [nk[0] - face * 0.06, nk[1] + 0.02, nk[2] + 0.06];
  const n = 18;
  const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
  const drift = clamp01(Math.abs(f.vx) / 8);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const dist = u * 1.86 * scarfFlick;
    const wave = time * (3.6 + aw * 1.5) - u * (4.6 + drift * 1.8);
    const trail = u * u * (0.35 + drift * 0.8);
    pts.push([
      base[0] - face * dist * (0.92 + drift * 0.15) - face * trail * 0.45 + Math.sin(wave * 0.5) * 0.05 * u,
      base[1] + 0.12 + Math.sin(wave) * 0.17 * (0.25 + u) + u * 0.42 - u * u * 0.52,
      base[2] + Math.sin(wave * 0.73 + 1.2) * 0.22 * (0.2 + u) + 0.04,
    ]);
    widths.push(0.055 + 0.15 * Math.sin(Math.min(1, u * 1.15) * Math.PI) + 0.02 * u);
    const c0: Vec3 = [0.28, 0.08, 0.68], c1: Vec3 = [0.63, 0.3, 1.0], c2: Vec3 = [0.44, 0.16, 0.92];
    const cc = u < 0.5 ? mix(c0, c1, u * 2) : mix(c1, c2, (u - 0.5) * 2);
    const boost = (0.9 + aw * 0.45 + burst) * (1 - u * 0.15);
    cols.push([cc[0] * boost, cc[1] * boost, cc[2] * boost * 1.15, 0.97]);
  }
  // dark underfold for thickness
  R.ribbon({ pts: pts.map((q) => [q[0], q[1] - 0.035, q[2] - 0.03] as Vec3), widths: widths.map((w) => w * 1.12), colors: cols.map((c) => [c[0] * 0.2, c[1] * 0.1, c[2] * 0.3, 0.85] as Vec4), additive: false });
  R.ribbon({ pts, widths, colors: cols, additive: false });
  R.ribbon({ pts: pts.map((q) => [q[0], q[1] + 0.02, q[2] + 0.02] as Vec3), widths: widths.map((w) => w * 0.24), colors: cols.map((c) => [c[0] * 1.6, c[1] * 1.6, c[2] * 1.8, 0.5] as Vec4), additive: true });

  // ---------- Ink tendrils curling off the fists and back ----------
  const inHeavy = f.state === 'attack' && f.attack === 'heavy';
  const heavyPhase = inHeavy ? clamp01(f.attackTicks / 22) : 0;
  const strikeAmt = inHeavy && f.attackTicks >= 22 ? 1 : 0;
  const tendrilLen = 0.78 * (1 + aw * 0.55) * (inHeavy ? 0.75 + heavyPhase * 0.8 + strikeAmt * 1.7 : 1);
  const tendrilBiasFist: Vec3 = inHeavy
    ? [face * (0.45 + heavyPhase * 0.9 + strikeAmt * 1.4), 0.35 - strikeAmt * 0.12, 0.20]
    : [face * 0.22, 0.62, 0.30];
  const trHot = 0.9 + flash * 1.2 + aw * 0.9 + burst * 1.5;
  for (const side of [1, -1] as const) {
    const ha = side > 0 ? J.handL : J.handR;
    const el = side > 0 ? J.elbowL : J.elbowR;
    for (let k = 0; k < 2; k++) {
      const bias: Vec3 = [tendrilBiasFist[0] + (k === 0 ? 0.12 : -0.08) * face, tendrilBiasFist[1] + k * 0.22, 0.18 + k * 0.2];
      addTendril(R, [ha[0] + face * 0.02, ha[1] + 0.03, ha[2] + side * 0.02], bias, tendrilLen * (k === 0 ? 1 : 0.78), 0.072 + aw * 0.02, side * 1.7 + k * 2.3, time, trHot, false);
    }
  }
  // back tendrils
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? 1 : -1;
    const baseP: Vec3 = [ch[0] - face * 0.11, ch[1] + 0.1 + k * 0.08, ch[2] + side * 0.12];
    addTendril(R, baseP, [-face * (0.5 + k * 0.15), 0.55 + k * 0.22, side * 0.35], 1.05 * (1 + aw * 0.8), 0.085 + aw * 0.025, 4.2 + k * 3.1 + side, time, trHot * 0.9, false);
  }
  // Awakening: four great shadow arms unfurl from the back
  if (awakened) {
    const armHot = 0.85 + burst * 1.8 + flash;
    for (let k = 0; k < 4; k++) {
      const side = k % 2 === 0 ? 1 : -1;
      const tier = Math.floor(k / 2);
      const baseP: Vec3 = [ch[0] - face * 0.12, ch[1] + 0.12 + tier * 0.14, ch[2] + side * (0.13 + tier * 0.04)];
      const bias: Vec3 = [-face * (0.14 - tier * 0.16 + 0.18 * Math.sin(time * 1.2 + k)), 0.52 + tier * 0.16, side * (0.36 + tier * 0.2)];
      addTendril(R, baseP, bias, 1.92 + tier * 0.3, 0.225, k * 2.1 + 0.7, time * 0.8, armHot, true);
    }
  }
  // Awakening glow plates on the torso
  if (awakened) {
    R.sphere([ch[0] + face * 0.13, ch[1] - 0.02, 0.06], [0.08, 0.3, 0.16], { color: [0.45 * hot, 0.18 * hot, 0.9 * hot], matId: 1, intensity: 0.7 + burst * 1.2 });
  }
}

function addTendril(R: Renderer, base: Vec3, bias: Vec3, len: number, width: number, seed: number, time: number, hot: number, arm: boolean) {
  const N = arm ? 14 : 10;
  const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [];
  const glowPts: Vec3[] = [], glowW: number[] = [], glowC: Vec4[] = [];
  const speed = arm ? 1.5 : 2.8;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const ang = seed * 1.3 + u * (arm ? 2.6 : 5.0) + time * speed * (arm ? 0.75 : 1);
    const env = Math.sin(Math.min(1, u * 1.08) * Math.PI);
    const rad = (arm ? 0.34 : 0.21) * env * (0.7 + 0.3 * Math.sin(ang * 0.6 + seed));
    const wob = Math.sin(ang * 0.8 + seed * 2.0);
    const q: Vec3 = [
      base[0] + bias[0] * len * u + Z[0] * Math.cos(ang) * rad + (arm ? 0.1 * wob * env : 0.0),
      base[1] + bias[1] * len * u + Math.sin(ang) * rad * (arm ? 0.95 : 0.85) + Math.sin(ang * 1.3) * rad * 0.35,
      base[2] + bias[2] * len * u + Math.cos(ang * 0.9 + seed) * rad * 0.85,
    ];
    pts.push(q);
    widths.push((arm ? width * (0.72 + 0.55 * env) * (1 - u * 0.3) : width * (0.38 + 0.72 * env) * (1 - u * 0.35)));
    const cd: Vec3 = arm ? [0.035, 0.008, 0.125] : [0.045, 0.015, 0.17];
    const cm: Vec3 = arm ? [0.2, 0.06, 0.55] : [0.22, 0.07, 0.6];
    const ctip: Vec3 = arm ? [0.55, 0.22, 1.1] : [0.72, 0.35, 1.25];
    const cc = u < 0.55 ? mix(cd, cm, u / 0.55) : mix(cm, ctip, (u - 0.55) / 0.45);
    cols.push([cc[0] * (0.65 + hot * 0.28), cc[1] * (0.65 + hot * 0.28), cc[2] * (0.7 + hot * 0.28), 0.97 - u * 0.12]);
    glowPts.push([q[0], q[1], q[2] + 0.02]);
    glowW.push(widths[i] * (arm ? 1.4 : 1.15));
    const edge = Math.pow(1 - u, 0.8);
    glowC.push([(arm ? 0.25 : 0.32) * hot * edge, (arm ? 0.08 : 0.12) * hot * edge, (arm ? 0.7 : 0.9) * hot * edge, 0.18 + 0.16 * env]);
  }
  R.ribbon({ pts, widths, colors: cols, additive: false });
  R.ribbon({ pts: glowPts, widths: glowW, colors: glowC, additive: true });
}

function drawCable(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const bright = 1 + flash * 2.0 + burst * 1.3 + aw * 0.08;
  const C = (c: Vec3): Vec3 => [c[0] * bright + flash * 0.8, c[1] * bright + flash * 0.78, c[2] * bright + flash * 0.9];
  const orange = C([0.95, 0.265, 0.032]);
  const orangeDark = C([0.58, 0.145, 0.018]);
  const hoodie = C([0.032, 0.037, 0.058]);
  const pants = C([0.235, 0.04, 0.05]);
  const pantsDark = C([0.15, 0.026, 0.036]);
  const pad = C([0.052, 0.058, 0.078]);
  const boots = C([0.021, 0.024, 0.036]);
  const skin = C([0.56, 0.35, 0.245]);
  const hair = C([0.018, 0.02, 0.032]);
  const glove = C([0.032, 0.034, 0.048]);
  const stripe = C([0.78, 0.80, 0.58]);
  const steel = C([0.11, 0.135, 0.18]);
  const boltHot: Vec3 = [0.72 + burst * 0.5, 0.9 + burst * 0.4, 1.65 + burst * 0.6];
  const boltGlow: Vec3 = [0.22, 0.5, 1.3];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  // Wide torso: dark hoodie core, cropped orange work jacket on top, reflective bands
  R.capsule(p, ch, 0.275, { color: hoodie, gloss: 0.3, rim: 1.1 }, 0.195);
  const jStart = lerpP(p, ch, 0.36);
  R.capsule(jStart, lerpP(p, ch, 1.0), 0.315, { color: orange, gloss: 0.38, rim: 1.3, emissive: [0.7, 0.16, 0.01], intensity: aw * 0.35 }, 0.225);
  // cropped hem lip
  R.capsule(lerpP(p, ch, 0.31), lerpP(p, ch, 0.4), 0.328, { color: orangeDark, gloss: 0.4, rim: 1.2 }, 0.238);
  // reflective hi-vis chest band (two short capsules wrap torso)
  R.capsule(lerpP(p, ch, 0.68), lerpP(p, ch, 0.76), 0.32, { color: stripe, gloss: 0.35, rim: 1.1, emissive: [0.65, 0.68, 0.5], intensity: 0.38 + aw * 0.25 }, 0.232);
  R.capsule(lerpP(p, ch, 0.58), lerpP(p, ch, 0.61), 0.318, { color: stripe, gloss: 0.35, rim: 1.1, emissive: [0.65, 0.68, 0.5], intensity: 0.3 + aw * 0.2 }, 0.231);
  // front zipper / jacket opening and pocket plates
  const front = lerpP(p, ch, 0.62);
  R.cube([front[0] + face * 0.22, front[1] + 0.05, 0.01], [0.035, 0.56, 0.075], { color: hoodie, gloss: 0.3, rim: 0.8 });
  R.cube([lerpP(p, ch, 0.58)[0] + face * 0.215, lerpP(p, ch, 0.58)[1], 0.16], [0.045, 0.17, 0.14], { color: orangeDark, gloss: 0.4 });
  R.cube([lerpP(p, ch, 0.58)[0] + face * 0.215, lerpP(p, ch, 0.58)[1], -0.14], [0.045, 0.17, 0.14], { color: orangeDark, gloss: 0.4 });
  // collar
  R.sphere([ch[0] - face * 0.04, ch[1] + 0.1, 0], [0.25, 0.27, 0.56], { color: hoodie, gloss: 0.3, rim: 1.1 });

  // Shoulders (broad) and sleeves
  R.sphere(J.shoulderL, [0.39, 0.36, 0.40], { color: orange, gloss: 0.36, rim: 1.35, emissive: [0.65, 0.15, 0.01], intensity: aw * 0.3 });
  R.sphere(J.shoulderR, [0.385, 0.35, 0.39], { color: orange, gloss: 0.36, rim: 1.35, emissive: [0.65, 0.15, 0.01], intensity: aw * 0.3 });
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? J.shoulderL : J.shoulderR;
    const el = side > 0 ? J.elbowL : J.elbowR;
    const ha = side > 0 ? J.handL : J.handR;
    // sleeve upper puff
    R.capsule(sh, lerpP(sh, el, 0.72), 0.125, { color: orange, gloss: 0.36, rim: 1.3 });
    // short reflective sleeve stripe
    R.capsule(lerpP(sh, el, 0.28), lerpP(sh, el, 0.38), 0.134, { color: stripe, gloss: 0.35, rim: 1.1, emissive: [0.65, 0.68, 0.5], intensity: 0.32 });
    R.sphere(el, 0.25, { color: orangeDark, gloss: 0.38, rim: 1.25 });
    R.capsule(el, ha, 0.105, { color: hoodie, gloss: 0.35, rim: 1.25 });
    // cuff
    R.capsule(lerpP(el, ha, 0.82), lerpP(el, ha, 0.94), 0.118, { color: pad, gloss: 0.42, rim: 1.2 });
    // big mechanic glove
    R.sphere(ha, [0.255, 0.225, 0.24], { color: glove, gloss: 0.5, rim: 1.35 });
    R.sphere([ha[0] + face * 0.075, ha[1] + 0.045, ha[2] + 0.065], [0.11, 0.095, 0.11], { color: steel, gloss: 0.62, rim: 1.3 });
    R.capsule([lerpP(el, ha, 0.9)[0], lerpP(el, ha, 0.9)[1], lerpP(el, ha, 0.9)[2] + 0.035], [ha[0] - face * 0.02, ha[1] + 0.05, ha[2] + 0.08], 0.095, { color: steel, gloss: 0.55, rim: 1.2 });
  }

  // Head, hair, face
  R.capsule(ch, nk, 0.105, { color: hoodie, gloss: 0.25, rim: 0.8 });
  R.sphere(hd, [0.325, 0.33, 0.315], { color: skin, gloss: 0.25, rim: 1.15 });
  // jaw/chin block
  R.sphere([hd[0] + face * 0.045, hd[1] - 0.075, 0], [0.27, 0.19, 0.27], { color: skin, gloss: 0.25, rim: 1.0 });
  // hair mass and spikes
  R.sphere([hd[0] - face * 0.035, hd[1] + 0.095, 0], [0.355, 0.29, 0.35], { color: hair, gloss: 0.3, rim: 1.45 });
  R.cone([hd[0] - face * 0.10, hd[1] + 0.15, 0.04], [hd[0] - face * 0.24, hd[1] + 0.33, 0.08], 0.115, { color: hair, gloss: 0.3, rim: 1.5 });
  R.cone([hd[0] + face * 0.02, hd[1] + 0.18, -0.07], [hd[0] - face * 0.07, hd[1] + 0.38, -0.11], 0.10, { color: hair, gloss: 0.3, rim: 1.5 });
  R.cone([hd[0] - face * 0.01, hd[1] + 0.16, 0.1], [hd[0] + face * 0.10, hd[1] + 0.3, 0.17], 0.085, { color: hair, gloss: 0.3, rim: 1.5 });
  R.sphere([hd[0] + face * 0.095, hd[1] + 0.125, 0.085], [0.2, 0.11, 0.12], { color: hair, gloss: 0.3, rim: 1.4, rot: [0, 0, 0.35] });
  // eyes and brow
  R.cube([hd[0] + face * 0.168, hd[1] + 0.010, 0.068], [0.03, 0.024, 0.075], { color: [0.62, 0.82, 1.15], matId: 1, intensity: 1.3 });
  R.cube([hd[0] + face * 0.168, hd[1] + 0.010, -0.062], [0.03, 0.024, 0.068], { color: [0.62, 0.82, 1.15], matId: 1, intensity: 1.3 });
  R.cube([hd[0] + face * 0.165, hd[1] + 0.062, 0.075], [0.035, 0.035, 0.105], { color: hair, rot: [0, 0, -0.2] });
  R.cube([hd[0] + face * 0.165, hd[1] + 0.062, -0.07], [0.035, 0.035, 0.105], { color: hair, rot: [0, 0, 0.2] });
  // ear
  R.sphere([hd[0] - face * 0.01, hd[1] - 0.005, 0.155], [0.075, 0.11, 0.05], { color: skin, gloss: 0.25 });
  // stubble chin shadow
  R.sphere([hd[0] + face * 0.065, hd[1] - 0.1, 0], [0.24, 0.105, 0.24], { color: C([0.2, 0.14, 0.12]), gloss: 0.2, rim: 0.8 });

  // Cargo pants, pads, heavy boots
  R.capsule([p[0], p[1] - 0.01, 0.205], [p[0], p[1] - 0.01, -0.205], 0.165, { color: pants, gloss: 0.3, rim: 1.1 });
  for (const side of [1, -1] as const) {
    const hip = side > 0 ? J.hipL : J.hipR;
    const knee = side > 0 ? J.kneeL : J.kneeR;
    const foot = side > 0 ? J.footL : J.footR;
    R.capsule(hip, knee, 0.17, { color: pants, gloss: 0.32, rim: 1.25 }, 0.165);
    // cargo pocket
    const midT = lerpP(hip, knee, 0.56);
    R.cube([midT[0] - face * 0.01, midT[1], midT[2] + side * 0.155], [0.24, 0.24, 0.09], { color: pantsDark, gloss: 0.32, rim: 1.1, rot: [0, 0, 0.06 * face] });
    R.cube([midT[0] - face * 0.01, midT[1] + 0.11, midT[2] + side * 0.165], [0.25, 0.05, 0.095], { color: pants, gloss: 0.32 });
    // knee pad
    R.sphere(knee, [0.29, 0.27, 0.3], { color: pad, gloss: 0.42, rim: 1.3 });
    R.sphere([knee[0] + face * 0.11, knee[1], knee[2] + side * 0.02], [0.17, 0.2, 0.24], { color: steel, gloss: 0.55, rim: 1.3 });
    // lower leg tucked into boot
    R.capsule(knee, lerpP(knee, foot, 0.68), 0.145, { color: pants, gloss: 0.32, rim: 1.2 }, 0.14);
    // boot shaft, toe and sole
    const ankle = lerpP(knee, foot, 0.88);
    R.capsule(ankle, [foot[0] - face * 0.015, foot[1] + 0.08, foot[2]], 0.155, { color: boots, gloss: 0.55, rim: 1.35 });
    R.sphere([foot[0] + face * 0.095, foot[1] + 0.03, foot[2]], [0.46, 0.26, 0.30], { color: boots, gloss: 0.58, rim: 1.4 });
    R.cube([foot[0] + face * 0.07, Math.max(0.022, foot[1] - 0.095), foot[2]], [0.47, 0.07, 0.31], { color: C([0.012, 0.014, 0.02]), gloss: 0.35, rim: 0.8 });
    R.capsule([foot[0] + face * 0.04, foot[1] + 0.115, foot[2] - 0.14], [foot[0] + face * 0.04, foot[1] + 0.115, foot[2] + 0.14], 0.032, { color: steel, gloss: 0.6 });
    // toe cap
    R.sphere([foot[0] + face * 0.23, foot[1] + 0.035, foot[2]], [0.16, 0.21, 0.28], { color: pad, gloss: 0.6, rim: 1.4 });
  }

  // ---------- Coil of heavy cable over the shoulder ----------
  const shL = J.shoulderL, shR = J.shoulderR;
  for (let loop = 0; loop < 2; loop++) {
    const o = loop * 0.055;
    const pts: Vec3[] = [
      [shL[0] + face * 0.14, shL[1] + 0.0 + o, shL[2] + 0.13],
      [shL[0] + face * 0.08, shL[1] + 0.30 + o, shL[2] + 0.10],
      [shL[0] - face * 0.05, shL[1] + 0.45 + o, shL[2] + 0.02],
      [shL[0] - face * 0.24, shL[1] + 0.31 + o, shL[2] - 0.04],
      [shL[0] - face * 0.22, shL[1] - 0.22 + o, shL[2] - 0.05],
      [ch[0] - face * 0.18, ch[1] - 0.28 + o, ch[2] - 0.16],
      [J.hipR[0] - face * 0.10, J.hipR[1] + 0.08 + o, J.hipR[2] - 0.10],
    ];
    for (let i = 0; i < pts.length - 1; i++) {
      R.capsule(pts[i], pts[i + 1], 0.048, { color: C([0.028, 0.032, 0.045]), gloss: 0.62, rim: 1.35 });
      // lighter cable rib highlight
      const a = pts[i], b = pts[i + 1];
      R.capsule([a[0], a[1] + 0.022, a[2] + 0.025], [b[0], b[1] + 0.022, b[2] + 0.025], 0.017, { color: steel, gloss: 0.55, rim: 1.0 });
    }
    // clamp hardware
    R.cube([shL[0] + face * 0.085, shL[1] + 0.31 + o, shL[2] + 0.13], [0.13, 0.10, 0.12], { color: steel, gloss: 0.6 });
    R.cube([J.hipR[0] - face * 0.10, J.hipR[1] + 0.08 + o, J.hipR[2] - 0.145], [0.10, 0.11, 0.09], { color: steel, gloss: 0.6 });
  }
  // dangling cable tail at the hip
  R.capsule([J.hipR[0] - face * 0.14, J.hipR[1] + 0.05, J.hipR[2] - 0.11], [J.hipR[0] - face * 0.24 + Math.sin(time * 5) * 0.03, J.hipR[1] - 0.26, J.hipR[2] - 0.08], 0.042, { color: C([0.03, 0.035, 0.05]), gloss: 0.55, rim: 1.2 });
  // glowing charge segments on the coil
  for (let i = 0; i < 2; i++) {
    const u = 0.2 + i * 0.12;
    const a = lerpP(shL, [shL[0] - face * 0.24, shL[1] + 0.31, shL[2]], u);
    const b: Vec3 = [a[0], a[1] + 0.09, a[2] - 0.03];
    R.capsule(a, b, 0.056, { color: boltHot, matId: 1, intensity: 1.2 + aw * 1.3 * (0.6 + 0.4 * Math.sin(time * 22 + i)) });
  }

  // ---------- White-blue lightning arcs ----------
  const heavyWind = f.state === 'attack' && f.attack === 'heavy' && f.attackTicks <= 36;
  const arcBoost = 1 + flash * 1.2 + aw * 0.8 + burst * 1.6 + (heavyWind ? 0.6 : 0);
  const jit = (0.24 + aw * 0.08 + (heavyWind ? 0.14 : 0)) * (0.9 + Math.sin(time * 3) * 0.1);
  // shoulder to fist on both arms
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? J.shoulderL : J.shoulderR;
    const el = side > 0 ? J.elbowL : J.elbowR;
    const ha = side > 0 ? J.handL : J.handR;
    addBolt(R, lerpP(sh, el, 0.35), ha, 1.3 + side * 2.1, time, jit, 0.034, arcBoost, boltHot, boltGlow);
    addBolt(R, el, [ha[0] + face * 0.12, ha[1] + 0.12, ha[2] + 0.15], 2.7 + side * 1.7, time + 0.4, jit * 0.8, 0.026, arcBoost * 0.9, boltHot, boltGlow);
    // crackle around the fist
    const ring = (k: number): Vec3 => [ha[0] + face * (0.16 + k * 0.1), ha[1] + 0.1 + k * 0.14, ha[2] + 0.12];
    addBolt(R, ha, ring(1), 5.1 + side * 3.3, time + 0.2, jit * 0.55, 0.026, arcBoost * 1.1, boltHot, boltGlow);
    addBolt(R, ring(1), ring(2), 6.4 + side * 2.2, time + 0.55, jit * 0.7, 0.022, arcBoost, boltHot, boltGlow);
  }
  // arc leaping across behind the shoulders
  const top: Vec3 = [ch[0] - face * 0.10, ch[1] + 0.42, 0.03];
  addBolt(R, lerpP(shL, shR, 0.1), top, 8.2, time * 1.1, jit, 0.034, arcBoost, boltHot, boltGlow);
  addBolt(R, top, lerpP(shR, shL, 0.1), 9.6, time * 1.1 + 0.3, jit, 0.034, arcBoost, boltHot, boltGlow);
  if (awakened) {
    // storm crown arcs rising behind the head
    for (let k = 0; k < 3; k++) {
      const a: Vec3 = [ch[0] - face * (0.15 + k * 0.08), ch[1] + 0.2 + k * 0.12, -0.1 + k * 0.12];
      const b: Vec3 = [ch[0] - face * (0.9 + k * 0.35), ch[1] + 0.9 + k * 0.2, 0.15 - k * 0.15];
      addBolt(R, a, b, 12.0 + k * 3.7, time + k * 0.3, 0.42, 0.045, arcBoost * 1.1, boltHot, boltGlow);
    }
    // extra arcs shoulder to ground-ish sides
    addBolt(R, J.shoulderL, [J.pelvis[0] + face * 0.7, 0.32, 0.3], 17.2, time, 0.4, 0.036, arcBoost, boltHot, boltGlow);
    addBolt(R, J.shoulderR, [J.pelvis[0] - face * 0.7, 0.32, -0.2], 18.4, time + 0.5, 0.4, 0.036, arcBoost, boltHot, boltGlow);
  }
  // awakening static over the jacket
  if (awakened) {
    R.sphere([ch[0] + face * 0.2, ch[1] + 0.02, 0.1], [0.06, 0.32, 0.34], { color: [0.35, 0.65, 1.25], matId: 1, intensity: 0.4 + burst * 0.7 + 0.2 * Math.sin(time * 18) });
  }
}

function addBolt(R: Renderer, a: Vec3, b: Vec3, seed: number, time: number, jitter: number, width: number, alpha: number, hot: Vec3, glow: Vec3) {
  const N = 7;
  const step = Math.floor(time * 26 + seed * 3.1);
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = Math.hypot(dx, dy) || 1;
  const px = -dy / l, py = dx / l;
  const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [], gpts: Vec3[] = [], gw: number[] = [], gc: Vec4[] = [];
  const flick = 0.72 + 0.28 * Math.sin(time * 34 + seed * 5.3);
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    const env = Math.sin(u * Math.PI) * 0.92 + 0.08 * u;
    const h1 = hash1(seed * 31.7 + i * 13.1 + step * 7.7) - 0.5;
    const h2 = hash1(seed * 19.3 + i * 7.3 + step * 3.1) - 0.5;
    const h3 = hash1(seed * 43.9 + i * 3.7 + step * 11.3) - 0.5;
    const q: Vec3 = [
      lerp(a[0], b[0], u) + (px * h1 + 0.35 * h3) * jitter * env * 2.0,
      lerp(a[1], b[1], u) + (py * h1 + 0.5 * h2) * jitter * env * 2.0,
      lerp(a[2], b[2], u) + h3 * jitter * 1.2 * env + 0.04,
    ];
    pts.push(q);
    widths.push(width * (0.55 + 0.75 * env) * (i === 0 || i === N - 1 ? 0.6 : 1));
    cols.push([hot[0] * alpha * flick, hot[1] * alpha * flick, hot[2] * alpha * flick, 0.95]);
    gpts.push(q); gw.push(width * 3.0 * (0.6 + env));
    gc.push([glow[0] * alpha * 0.55 * flick, glow[1] * alpha * 0.55 * flick, glow[2] * alpha * 0.55 * flick, 0.4]);
  }
  R.ribbon({ pts: gpts, widths: gw, colors: gc, additive: true });
  R.ribbon({ pts, widths, colors: cols, additive: true });
}

