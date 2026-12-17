// Procedural fighter bodies and accessories: ROOK (violet shadow) and CABLE (white-blue storm).
// Every part is built from engine primitives (spheres, capsules, cubes, cones, ribbons).
import { Renderer, InstOpts } from '../engine/renderer';
import { Vec3, Vec4, lerp, clamp01, hash1 } from '../engine/math';
import { computeJointsFor, Joints } from './rig';
import { FighterState, MatchState } from '../sim';

const Z: Vec3 = [0, 0, 1];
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

// =====================================================================================
// ROOK — tall lean shadow fighter. Hood up, violet mask, techwear with glowing seams.
// =====================================================================================
function drawRook(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const hot = 0.9 + flash * 1.35 + aw * 0.75 + burst * 1.25;
  const br = 1 + flash * 1.7 + burst * 0.8;
  const C = (c: Vec3): Vec3 => [c[0] * br + flash * 0.5, c[1] * br + flash * 0.46, c[2] * br + flash * 0.62];
  const RIM: Vec3 = [0.42 * (0.92 + aw * 0.35 + flash * 0.7), 0.17 * hot, 0.95 * (0.88 + aw * 0.28)];
  const L = (col: Vec3, gloss: number, rim = 1, rimColor: Vec3 = RIM, ao = 1): InstOpts => ({ color: col, gloss, rim, ao, rimColor });

  // distinct material tones: satin techwear, hard plates, matte wraps, cloth mask, skin, leather boots
  // near-black midnight cloth with cool desaturated plates so he no longer reads purple
  const suit = C([0.026, 0.026, 0.050]);
  const suitLit = C([0.044, 0.045, 0.082]);
  const plate = C([0.066, 0.068, 0.116]);
  const plateHi = C([0.100, 0.105, 0.168]);
  const wrap = C([0.086, 0.084, 0.120]);
  const wrapDark = C([0.046, 0.046, 0.074]);
  const cloth = C([0.014, 0.014, 0.028]);
  const maskC = C([0.038, 0.026, 0.076]);
  const skin = C([0.80, 0.52, 0.38]);
  const skinShade = C([0.46, 0.27, 0.22]);
  const bootC = C([0.030, 0.028, 0.052]);
  const eyeW = C([0.82, 0.84, 0.90]);
  const eyeP = C([0.03, 0.02, 0.06]);
  const violetE: Vec3 = [0.52 * hot, 0.20 * hot, 1.22 * hot];
  const violetHi: Vec3 = [0.88 * hot, 0.46 * hot, 1.65 * hot];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  const seam = (a: Vec3, b: Vec3, r = 0.013, k = 2.3) => R.capsule(a, b, r * 0.62, { color: violetE, matId: 1, intensity: k * 0.46 + aw * 0.6 });
  const seamDot = (pos: Vec3, s = 0.045) => R.sphere(pos, s * 0.7, { color: violetHi, matId: 1, intensity: 1.6 + aw });

  // ---------- Torso: slim waist, broad angular chest, high collar ----------
  R.capsule(p, lerpP(p, ch, 0.42), 0.158, L(suit, 0.5, 1.05, RIM, 0.84), 0.118);
  R.capsule(lerpP(p, ch, 0.34), lerpP(p, ch, 0.99), 0.188, L(suit, 0.58, 1.15), 0.162);
  // torso creases: soft cloth folds across the waist and ribs (AO darkening in the creases)
  for (let k = 0; k < 3; k++) {
    const fy = lerpP(p, ch, 0.30 + k * 0.17);
    R.capsule([fy[0] + face * 0.105, fy[1], -0.15], [fy[0] + face * 0.155, fy[1] - 0.025, 0.0], 0.030, L(cloth, 0.4, 0.5, RIM, 0.62));
    R.capsule([fy[0] + face * 0.105, fy[1], 0.15], [fy[0] + face * 0.155, fy[1] - 0.025, 0.0], 0.030, L(cloth, 0.4, 0.5, RIM, 0.62));
  }
  // armpit and crotch occlusion volumes
  R.capsule([p[0], p[1] - 0.06, 0.02], [p[0], p[1] - 0.30, 0.02], 0.080, L(cloth, 0.3, 0.3, RIM, 0.35));
  // sculpted chest panels (left / right angular plates)
  for (const s of [1, -1] as const) {
    const ly = lerpP(p, ch, 0.72);
    R.sphere([ly[0] + face * 0.085, ly[1] + 0.02, s * 0.086], [0.16, 0.28, 0.17], L(plate, 0.62, 1.25));
    R.cube([ly[0] + face * 0.16, ly[1] + 0.035, s * 0.092], [0.05, 0.21, 0.125], L(plateHi, 0.68, 1.3, RIM));
  }
  // waist / belt
  R.capsule(J.hipL, J.hipR, 0.085, L(cloth, 0.45, 0.9));
  R.sphere([p[0] + face * 0.14, p[1] + 0.015, 0], [0.20, 0.15, 0.24], L(plate, 0.6, 1.1));
  R.cube([p[0] + face * 0.19, p[1] + 0.02, 0.05], [0.05, 0.075, 0.075], { color: violetHi, matId: 1, intensity: 2.6 + aw });
  // side torso plates
  for (const s of [1, -1] as const) {
    const mid = lerpP(p, ch, 0.56);
    R.capsule([mid[0] - face * 0.02, mid[1] - 0.12, s * 0.175], [mid[0] - face * 0.02, mid[1] + 0.13, s * 0.20], 0.06, L(suitLit, 0.5, 1.1), 0.055);
  }
  // high collar hugging the jaw
  for (const s of [1, -1] as const) R.sphere([ch[0] + face * 0.035, ch[1] + 0.155, s * 0.10], [0.16, 0.23, 0.105], L(plate, 0.56, 1.2));
  R.sphere([ch[0] - face * 0.055, ch[1] + 0.165, 0], [0.25, 0.20, 0.26], L(suitLit, 0.42, 1.1, RIM, 0.78));

  // ---------- Shoulders: angular techwear pauldrons ----------
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    R.sphere(sh, [0.27, 0.23, 0.25], L(suitLit, 0.5, 1.15));
    R.sphere([sh[0] - face * 0.015, sh[1] + 0.035, sh[2] + s * 0.045], [0.25, 0.20, 0.21], L(plate, 0.62, 1.3));
    // sharp upper ridge
    R.cone([sh[0] - face * 0.01, sh[1] + 0.075, sh[2] + s * 0.03], [sh[0] - face * 0.075, sh[1] + 0.235, sh[2] + s * 0.145], 0.105, L(plateHi, 0.66, 1.35));
    seam([sh[0] + face * 0.075, sh[1] + 0.075, sh[2] + s * 0.075], [sh[0] + face * 0.115, sh[1] - 0.045, sh[2] + s * 0.115], 0.016, 2.5);
  }

  // ---------- Head: deep hood, brow and eyes, violet mask ----------
  R.capsule(ch, nk, 0.085, L(cloth, 0.25, 0.9));
  R.sphere([hd[0] + face * 0.015, hd[1] + 0.005, 0], [0.325, 0.335, 0.30], L(skin, 0.22, 0.95));
  // hood shell behind, tall peak leaning back
  R.sphere([hd[0] - face * 0.085, hd[1] + 0.048, -0.01], [0.47, 0.48, 0.44], L(suitLit, 0.42, 1.2));
  R.cone([hd[0] - face * 0.10, hd[1] + 0.20, -0.02], [hd[0] - face * 0.35, hd[1] + 0.39, -0.05], 0.155, L(plate, 0.48, 1.3));
  // hood side panels frame the face from behind so the profile stays readable
  for (const s of [1, -1] as const) R.sphere([hd[0] - face * 0.075, hd[1] + 0.03, s * 0.152], [0.30, 0.38, 0.125], L(suit, 0.38, 1.15, RIM, 0.82));
  // hood brim over the brow
  R.sphere([hd[0] + face * 0.085, hd[1] + 0.15, 0], [0.25, 0.13, 0.335], L(plate, 0.44, 1.3));
  seam([hd[0] + face * 0.19, hd[1] + 0.125, 0.13], [hd[0] + face * 0.205, hd[1] + 0.145, 0], 0.011, 2.0);
  seam([hd[0] + face * 0.19, hd[1] + 0.125, -0.13], [hd[0] + face * 0.205, hd[1] + 0.145, 0], 0.011, 2.0);
  // eyes: white sclera, dark pupils, hard slanted brows
  for (const s of [1, -1] as const) {
    R.cube([hd[0] + face * 0.158, hd[1] + 0.034, s * 0.062], [0.03, 0.042, 0.08], awakened ? { color: violetHi, matId: 1, intensity: 2.2 } : L(eyeW, 0.1, 0.3));
    if (!awakened) R.cube([hd[0] + face * 0.176, hd[1] + 0.031, s * 0.049], [0.02, 0.042, 0.03], L(eyeP, 0.1, 0.1));
    R.cube([hd[0] + face * 0.168, hd[1] + 0.086, s * 0.066], [0.036, 0.036, 0.105], { ...L(cloth, 0.2, 0.8, [0.5, 0.3, 1.0]), rot: [s * 0.30, 0, 0] });
  }
  // cheek / brow shadow strip under the hood
  R.cube([hd[0] + face * 0.125, hd[1] + 0.062, 0], [0.04, 0.05, 0.24], L(suit, 0.2, 0.7, RIM, 0.5));
  // dark violet cloth mask over nose and mouth
  R.sphere([hd[0] + face * 0.078, hd[1] - 0.086, 0], [0.28, 0.20, 0.305], L(maskC, 0.22, 1.25));
  R.sphere([hd[0] + face * 0.115, hd[1] - 0.076, 0], [0.17, 0.15, 0.16], L(maskC, 0.25, 1.15));
  R.capsule([hd[0] + face * 0.195, hd[1] - 0.058, -0.075], [hd[0] + face * 0.195, hd[1] - 0.058, 0.075], 0.016, L(cloth, 0.3, 0.7));
  for (const s of [1, -1] as const) {
    R.cube([hd[0] + face * 0.185, hd[1] - 0.112, s * 0.042], [0.03, 0.016, 0.05], L(cloth, 0.3, 0.6));
    seam([hd[0] + face * 0.13, hd[1] - 0.04, s * 0.125], [hd[0] + face * 0.07, hd[1] - 0.14, s * 0.12], 0.014, 2.1);
  }
  R.sphere([hd[0] - face * 0.01, hd[1] + 0.01, 0.15], [0.09, 0.12, 0.055], L(skinShade, 0.2, 0.8));

  // ---------- Arms: sleeves, wrapped forearms, rune band, fists ----------
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    R.capsule(sh, el, 0.098, L(suit, 0.52, 1.05), 0.092);
    R.sphere(el, 0.185, L(plate, 0.6, 1.2));
    // inner-arm occlusion sleeve
    R.capsule([lerpP(sh, el, 0.12)[0] - face * 0.03, lerpP(sh, el, 0.12)[1], el[2] - s * 0.075], [el[0] - face * 0.02, el[1] + 0.04, el[2] - s * 0.085], 0.055, L(cloth, 0.3, 0.3, RIM, 0.45));
    // wrapped forearm
    R.capsule(el, ha, 0.090, L(wrap, 0.16, 0.95), 0.080);
    for (let k = 0; k < 4; k++) {
      const u = 0.16 + k * 0.2;
      const a = lerpP(el, ha, u), b = lerpP(el, ha, u + 0.075);
      R.capsule(a, b, 0.096, L(wrapDark, 0.14, 0.9), 0.086);
    }
    // knuckle guard + fist
    R.sphere(ha, [0.205, 0.185, 0.195], L(cloth, 0.5, 1.05));
    R.sphere([ha[0] + face * 0.055, ha[1] + 0.04, ha[2] + s * 0.02], [0.17, 0.13, 0.185], L(plate, 0.62, 1.2));
    seamDot([ha[0] + face * 0.095, ha[1] + 0.055, ha[2] + s * 0.055], 0.04);
    // glowing seams down the arm
    seam([sh[0] + face * 0.045, sh[1] + 0.02, sh[2] + s * 0.105], [el[0] + face * 0.065, el[1] + 0.01, el[2] + s * 0.095], 0.013, 2.0);
    seam([el[0] + face * 0.075, el[1], el[2] + s * 0.082], [ha[0] + face * 0.045, ha[1] - 0.01, ha[2] + s * 0.07], 0.011, 1.8);
    if (s > 0) {
      // bright rune band on the left forearm
      const r1 = lerpP(el, ha, 0.34), r2 = lerpP(el, ha, 0.66);
      R.capsule(r1, r2, 0.103, { color: violetE, matId: 1, intensity: 0.85 + aw * 0.6 });
      R.capsule(lerpP(el, ha, 0.34), lerpP(el, ha, 0.40), 0.108, { color: violetHi, matId: 1, intensity: 1.5 + aw * 1.0 });
      R.capsule(lerpP(el, ha, 0.60), lerpP(el, ha, 0.66), 0.108, { color: violetHi, matId: 1, intensity: 1.5 + aw * 1.0 });
      // angular rune glyphs sitting on the band
      const gm = lerpP(el, ha, 0.50);
      R.capsule([gm[0] + face * 0.02, gm[1] - 0.075, gm[2] + 0.088], [gm[0] + face * 0.05, gm[1] + 0.075, gm[2] + 0.088], 0.016, { color: violetHi, matId: 1, intensity: 1.6 + aw });
      R.capsule([gm[0] + face * 0.05, gm[1] + 0.06, gm[2] + 0.088], [gm[0] - face * 0.05, gm[1] + 0.015, gm[2] + 0.088], 0.014, { color: violetHi, matId: 1, intensity: 1.4 + aw });
      R.capsule([gm[0] - face * 0.035, gm[1] - 0.06, gm[2] + 0.088], [gm[0] + face * 0.03, gm[1] - 0.015, gm[2] + 0.092], 0.014, { color: violetHi, matId: 1, intensity: 1.4 + aw });
    }
  }

  // ---------- Legs: fitted trousers, angular knee guards, slim pointed boots ----------
  for (const s of [1, -1] as const) {
    const hip = s > 0 ? J.hipL : J.hipR;
    const knee = s > 0 ? J.kneeL : J.kneeR;
    const foot = s > 0 ? J.footL : J.footR;
    R.sphere(hip, [0.18, 0.175, 0.17], L(suitLit, 0.5, 1.05, RIM, 0.9));
    R.capsule(hip, knee, 0.110, L(suit, 0.5, 1.05, RIM, 0.92), 0.096);
    // inner-leg occlusion strip
    R.capsule([lerpP(hip, knee, 0.15)[0], lerpP(hip, knee, 0.15)[1], hip[2] - s * 0.095], [lerpP(hip, knee, 0.85)[0], lerpP(hip, knee, 0.85)[1], knee[2] - s * 0.085], 0.045, L(cloth, 0.3, 0.25, RIM, 0.5));
    // outer thigh panel
    const tm = lerpP(hip, knee, 0.55);
    R.capsule([tm[0] + face * 0.02, tm[1] + 0.1, tm[2] + s * 0.095], [tm[0] + face * 0.04, tm[1] - 0.11, tm[2] + s * 0.08], 0.06, L(suitLit, 0.55, 1.15), 0.05);
    // knee guard with a raised point
    R.sphere(knee, [0.175, 0.185, 0.17], L(plate, 0.62, 1.25));
    R.cone([knee[0] + face * 0.065, knee[1] + 0.02, knee[2] + s * 0.035], [knee[0] + face * 0.175, knee[1] - 0.045, knee[2] + s * 0.045], 0.07, L(plateHi, 0.66, 1.3));
    R.capsule(knee, foot, 0.090, L(suit, 0.5, 1.0), 0.075);
    // angled shin guard
    R.capsule(lerpP(knee, foot, 0.20), lerpP(knee, foot, 0.60), 0.098, L(suitLit, 0.56, 1.15), 0.085);
    R.cube([lerpP(knee, foot, 0.4)[0] + face * 0.075, lerpP(knee, foot, 0.4)[1], foot[2] + s * 0.01], [0.055, 0.25, 0.08], L(plate, 0.62, 1.22), );
    // slim pointed boot
    const bootTop = lerpP(knee, foot, 0.80);
    R.capsule(bootTop, [foot[0], foot[1] + 0.08, foot[2]], 0.098, L(bootC, 0.72, 1.15), 0.088);
    R.sphere([bootTop[0], bootTop[1] + 0.02, bootTop[2]], [0.205, 0.13, 0.185], L(plate, 0.62, 1.2));
    R.sphere([foot[0] + face * 0.055, foot[1] + 0.045, foot[2]], [0.34, 0.13, 0.155], L(bootC, 0.74, 1.1));
    R.cone([foot[0] + face * 0.15, foot[1] + 0.035, foot[2]], [foot[0] + face * 0.37, foot[1] + 0.012, foot[2]], 0.082, L(bootC, 0.78, 1.05));
    R.cube([foot[0] + face * 0.10, Math.max(0.022, foot[1] - 0.022), foot[2]], [0.36, 0.045, 0.155], L(cloth, 0.4, 0.6));
    R.capsule([foot[0] - face * 0.03, foot[1] + 0.07, foot[2]], [foot[0] - face * 0.05, foot[1] + 0.2, foot[2]], 0.085, L(plate, 0.6, 1.1));
    // seams tracing the leg
    seam([hip[0] + face * 0.065, hip[1] - 0.02, hip[2] + s * 0.115], [knee[0] + face * 0.075, knee[1] + 0.03, knee[2] + s * 0.095], 0.013, 2.0);
    seam([knee[0] + face * 0.08, knee[1] - 0.04, knee[2] + s * 0.08], [foot[0] + face * 0.07, foot[1] + 0.14, foot[2] + s * 0.068], 0.012, 1.8);
    seam([knee[0] - face * 0.02, knee[1] + 0.03, knee[2] + s * 0.10], [knee[0] + face * 0.075, knee[1] + 0.03, knee[2] + s * 0.095], 0.012, 2.1);
  }

  // ---------- Torso seams: angular chest panels and spine line ----------
  seam([ch[0] + face * 0.185, ch[1] + 0.03, 0.10], [ch[0] + face * 0.205, ch[1] - 0.14, 0.085], 0.015, 2.4);
  seam([ch[0] + face * 0.205, ch[1] - 0.14, 0.085], [lerpP(p, ch, 0.55)[0] + face * 0.155, lerpP(p, ch, 0.55)[1], 0.075], 0.014, 2.2);
  seam([ch[0] + face * 0.05, ch[1] + 0.24, 0], [ch[0] + face * 0.19, ch[1] + 0.005, 0], 0.013, 2.2);
  for (const s of [1, -1] as const) {
    seam([ch[0] + face * 0.05, ch[1] + 0.24, 0], [ch[0] + face * 0.17, ch[1] + 0.005, s * 0.092], 0.012, 2.0);
  }
  seam([lerpP(p, ch, 0.22)[0] + face * 0.125, lerpP(p, ch, 0.22)[1], 0], [p[0] + face * 0.14, p[1] + 0.10, 0], 0.012, 1.9);
  seamDot([ch[0] + face * 0.165, ch[1] + 0.03, 0], 0.05);

  // ---------- Bright violet scarf: neck wrap, huge streaming tails ----------
  const scarfFlick = f.state === 'dash' ? 1.3 : 1 + aw * 0.2 + (f.state === 'attack' ? 0.16 : 0);
  const drift = clamp01(Math.abs(f.vx) / 8);
  const base: Vec3 = [nk[0] - face * 0.03, nk[1] + 0.02, nk[2] + 0.03];
  // neck wrap + knot
  R.capsule([nk[0] - face * 0.02, nk[1] - 0.02, 0.11], [nk[0] - face * 0.06, nk[1] + 0.02, -0.10], 0.105, { color: [0.34, 0.12, 0.82], matId: 1, intensity: 0.3 + aw * 0.1 + burst * 0.3 });
  R.sphere([base[0] - face * 0.04, base[1] + 0.02, base[2] + 0.1], [0.17, 0.14, 0.16], { color: [0.42, 0.16, 0.95], matId: 1, intensity: 0.36 + aw * 0.12 + burst * 0.3 });
  const scarfTail = (len: number, n: number, wid: number, seed: number, zOff: number, yOff: number, boost: number) => {
    // pointed, layered cloth ribbon: tapers to a sharp tip and carries a darker under-fold
    const pts: Vec3[] = [], widths: number[] = [], cols: Vec4[] = [], hiC: Vec4[] = [], hiW: number[] = [], hiP: Vec3[] = [];
    const darkC: Vec4[] = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const dist = u * len * scarfFlick;
      const wave = time * (4.6 + aw * 1.6 + drift * 1.5) - u * (5.8 + drift * 1.8) + seed;
      pts.push([
        base[0] - face * dist * (0.82 + drift * 0.12) - face * u * u * (0.28 + drift * 0.5) + Math.sin(wave * 0.62 + 0.4) * 0.16 * u * (0.4 + u),
        base[1] + yOff + Math.sin(wave) * (0.15 + 0.16 * u) + u * 0.26 - u * u * 0.54 + drift * 0.1 * u,
        base[2] + zOff + Math.sin(wave * 0.68 + 0.9) * (0.10 + 0.22 * u) + Math.cos(wave * 0.3) * 0.05 * u,
      ]);
      widths.push(wid * (0.06 + 0.16 * (1 - u) + 0.98 * Math.sin(Math.min(1, u * 1.04) * Math.PI)));
      const c0: Vec3 = [0.22, 0.05, 0.62], c1: Vec3 = [0.40, 0.11, 0.92], c2: Vec3 = [0.28, 0.065, 0.76];
      const cc = u < 0.45 ? mix(c0, c1, u / 0.45) : mix(c1, c2, (u - 0.45) / 0.55);
      const b = (0.86 + aw * 0.35 + burst * 0.7 + flash * 0.35) * boost * (1 - u * 0.12);
      cols.push([cc[0] * b, cc[1] * b, cc[2] * b * 1.08, 0.98]);
      darkC.push([cc[0] * 0.24 * b, cc[1] * 0.1 * b, cc[2] * 0.32 * b, 0.88]);
      hiP.push([pts[i][0], pts[i][1] + 0.018 + 0.02 * u, pts[i][2] + 0.02]);
      hiW.push(widths[i] * (0.09 + 0.11 * Math.sin(u * Math.PI)));
      hiC.push([cc[0] * 1.35 * b, cc[1] * 1.05 * b, cc[2] * 1.25 * b, 0.12]);
    }
    R.ribbon({ pts: pts.map((q) => [q[0], q[1] - 0.034, q[2] - 0.035] as Vec3), widths: widths.map((w) => w * 1.1), colors: darkC, additive: false });
    R.ribbon({ pts, widths, colors: cols, additive: false });
    R.ribbon({ pts: hiP, widths: hiW, colors: hiC, additive: true });
  };
  scarfTail(1.72, 26, 0.150, 0, 0.04, 0.12, 1.0);
  scarfTail(1.42, 22, 0.108, -1.1, -0.05, 0.17, 0.95);
  scarfTail(1.12, 18, 0.082, 1.7, -0.09, 0.02, 1.06);
  scarfTail(0.80, 14, 0.060, 3.1, 0.11, -0.03, 0.9);

  // ---------- Shadow tendrils: fists and back ----------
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
      const bias: Vec3 = [-face * (0.14 - tier * 0.16 + 0.18 * Math.sin(time * 1.2 + k)), 0.52 + tier * 0.16, s * (0.36 + tier * 0.2)];
      addTendril(R, baseP, bias, 1.95 + tier * 0.3, 0.225, k * 2.1 + 0.7, time * 0.8, armHot, true);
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
    const cc = u < 0.55 ? mix(cd, cm, u / 0.55) : mix(cm, ctip, (u - 0.55) / 0.45);
    cols.push([cc[0] * (0.65 + hot * 0.28), cc[1] * (0.65 + hot * 0.28), cc[2] * (0.7 + hot * 0.28), 0.97 - u * 0.12]);
    glowPts.push([q[0], q[1], q[2] + 0.02]);
    glowW.push(widths[i] * (arm ? 1.4 : 0.82));
    const edge = Math.pow(1 - u, 0.8);
    glowC.push([(arm ? 0.25 : 0.22) * hot * edge, (arm ? 0.08 : 0.08) * hot * edge, (arm ? 0.7 : 0.62) * hot * edge, 0.06 + 0.10 * env]);
  }
  R.ribbon({ pts, widths, colors: cols, additive: false });
  R.ribbon({ pts: glowPts, widths: glowW, colors: glowC, additive: true });
}

// =====================================================================================
// CABLE — short stocky storm brawler. Orange cropped work jacket, red cargo pants, big boots.
// =====================================================================================
function drawCable(R: Renderer, f: FighterState, J: Joints, time: number, flash: number, burst: number) {
  const face = f.facing;
  const awakened = f.awakenTicks > 0;
  const aw = awakened ? 1 : 0;
  const br = 1 + flash * 1.7 + burst * 1.2 + aw * 0.08;
  const C = (c: Vec3): Vec3 => [c[0] * br + flash * 0.6, c[1] * br + flash * 0.58, c[2] * br + flash * 0.68];
  const RIM: Vec3 = [0.24 * (0.9 + aw * 0.3 + flash * 0.8), 0.44 * (0.95 + aw * 0.25 + flash * 0.6), 1.12 * (0.9 + aw * 0.3)];
  const L = (col: Vec3, gloss: number, rim = 1, rimColor: Vec3 = RIM, ao = 1): InstOpts => ({ color: col, gloss, rim, ao, rimColor });

  // distinct materials: bright orange nylon jacket, matte grey hoodie, matte dark-red cargo, black pads, leather boots
  const orange = C([1.0, 0.165, 0.028]);
  const orangeDark = C([0.55, 0.085, 0.016]);
  const orangeHi = C([1.1, 0.215, 0.048]);
  const hoodie = C([0.108, 0.115, 0.158]);
  const hoodieDark = C([0.066, 0.072, 0.105]);
  const pants = C([0.235, 0.042, 0.048]);
  const pantsDark = C([0.145, 0.026, 0.032]);
  const pad = C([0.048, 0.054, 0.082]);
  const steel = C([0.125, 0.150, 0.205]);
  const boots = C([0.040, 0.046, 0.072]);
  const sole = C([0.020, 0.022, 0.034]);
  const glove = C([0.052, 0.056, 0.085]);
  const skin = C([0.68, 0.425, 0.30]);
  const skinShade = C([0.46, 0.265, 0.21]);
  const lip = C([0.25, 0.115, 0.095]);
  const hair = C([0.048, 0.052, 0.088]);
  const eyeW = C([0.84, 0.86, 0.92]);
  const eyeP = C([0.03, 0.035, 0.065]);
  const stripe = C([0.80, 0.84, 0.90]);
  const stripeGlow: Vec3 = [0.10, 0.11, 0.13];
  const boltHot: Vec3 = [0.62 + burst * 0.4, 0.80 + burst * 0.35, 1.50 + burst * 0.5];
  const boltGlow: Vec3 = [0.14, 0.34, 0.95];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  const ax = lerpP(p, ch, 0.30), hem = lerpP(p, ch, 0.24), jacketTop = lerpP(p, ch, 0.985);

  // ---------- Torso: grey hoodie core, boxy cropped orange jacket ----------
  R.capsule(p, lerpP(p, ch, 0.55), 0.25, L(hoodieDark, 0.15, 0.9, RIM, 0.85), 0.20);
  R.capsule(ax, jacketTop, 0.305, L(orange, 0.42, 1.25, RIM), 0.235);
  // cropped hem band and button placket
  R.capsule(hem, lerpP(p, ch, 0.345), 0.322, L(orangeDark, 0.45, 1.15), 0.252);
  const hemF: Vec3 = [lerpP(p, ch, 0.38)[0] + face * 0.25, lerpP(p, ch, 0.38)[1], 0.02];
  const colF: Vec3 = [ch[0] + face * 0.165, ch[1] + 0.06, 0.02];
  // open front showing the grey hoodie
  R.capsule(colF, hemF, 0.062, L(hoodie, 0.15, 0.9), 0.088);
  R.capsule([colF[0] + face * 0.02, colF[1] - 0.03, 0.07], [colF[0] - face * 0.01, colF[1] - 0.25, 0.115], 0.019, L(stripe, 0.3, 0.6), 0.019);
  R.capsule([colF[0] + face * 0.02, colF[1] - 0.03, -0.05], [colF[0] - face * 0.01, colF[1] - 0.25, -0.09], 0.019, L(stripe, 0.3, 0.6), 0.019);
  // nylon folds: crease capsules across the jacket and side seams
  for (let k = 0; k < 3; k++) {
    const fy = lerpP(ax, jacketTop, 0.22 + k * 0.26);
    R.capsule([fy[0] + face * 0.245, fy[1], fy[2] - 0.14], [fy[0] + face * 0.29, fy[1] - 0.03, fy[2]], 0.034, L(orangeDark, 0.4, 0.6, RIM, 0.75));
    R.capsule([fy[0] + face * 0.245, fy[1], fy[2] + 0.14], [fy[0] + face * 0.29, fy[1] - 0.03, fy[2]], 0.034, L(orangeDark, 0.4, 0.6, RIM, 0.75));
  }
  for (const s of [1, -1] as const) {
    const sy0 = lerpP(ax, jacketTop, 0.30), sy1 = lerpP(ax, jacketTop, 0.88);
    R.capsule([sy0[0] - face * 0.05, sy0[1], sy0[2] + s * 0.275], [sy1[0] - face * 0.04, sy1[1], sy1[2] + s * 0.255], 0.020, L(orangeDark, 0.45, 0.7, RIM, 0.85), 0.018);
  }
  // jacket collar
  for (const s of [1, -1] as const) R.sphere([ch[0] + face * 0.04, ch[1] + 0.095, s * 0.175], [0.17, 0.15, 0.12], L(orangeHi, 0.42, 1.3));
  R.sphere([ch[0] - face * 0.07, ch[1] + 0.12, 0], [0.27, 0.19, 0.29], L(orange, 0.4, 1.25));
  // hood down: thick grey roll behind the neck
  R.sphere([ch[0] - face * 0.115, ch[1] + 0.09, 0], [0.33, 0.22, 0.41], L(hoodie, 0.15, 1.05));
  R.sphere([ch[0] - face * 0.215, ch[1] + 0.035, 0], [0.25, 0.22, 0.35], L(hoodieDark, 0.15, 1.0));

  // chest pockets (left / right) with flaps
  for (const s of [1, -1] as const) {
    const pc = lerpP(p, ch, 0.67);
    R.cube([pc[0] + face * 0.245, pc[1], s * 0.155], [0.07, 0.175, 0.165], L(orangeDark, 0.4, 1.15));
    R.cube([pc[0] + face * 0.265, pc[1] + 0.095, s * 0.155], [0.06, 0.055, 0.175], L(orangeHi, 0.45, 1.25));
    R.sphere([pc[0] + face * 0.285, pc[1] + 0.08, s * 0.155], 0.036, L(steel, 0.65, 0.8, RIM));
    const pl = lerpP(p, ch, 0.44);
    R.cube([pl[0] + face * 0.275, pl[1], s * 0.175], [0.07, 0.16, 0.175], L(orangeDark, 0.4, 1.15));
    R.cube([pl[0] + face * 0.29, pl[1] + 0.085, s * 0.175], [0.06, 0.05, 0.185], L(orangeHi, 0.45, 1.25));
  }
  // white reflective braces on the back + horizontal band
  for (const s of [1, -1] as const) {
    const bk = lerpP(p, ch, 0.70);
    R.cube([bk[0] - face * 0.245, bk[1], s * 0.115], [0.06, 0.50, 0.075], { color: stripe, gloss: 0.3, rim: 0.9, rimColor: RIM, emissive: stripeGlow, intensity: 0.35 });
  }
  const bkH = lerpP(p, ch, 0.50);
  R.cube([bkH[0] - face * 0.265, bkH[1], 0], [0.055, 0.085, 0.38], { color: stripe, gloss: 0.3, rim: 0.9, rimColor: RIM, emissive: stripeGlow, intensity: 0.35 });

  // ---------- Shoulders and arms ----------
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    R.sphere(sh, [0.37, 0.32, 0.36], L(orange, 0.40, 1.3));
    // armpit occlusion
    R.capsule([sh[0] - face * 0.02, sh[1] - 0.10, sh[2] - s * 0.09], [lerpP(sh, el, 0.45)[0] - face * 0.02, lerpP(sh, el, 0.45)[1], lerpP(sh, el, 0.45)[2] - s * 0.09], 0.085, L(orangeDark, 0.3, 0.3, RIM, 0.5));
    // puffy upper sleeve to the elbow
    R.capsule(sh, lerpP(sh, el, 0.86), 0.145, L(orange, 0.40, 1.25), 0.140);
    for (let k = 0; k < 3; k++) {
      const fq = lerpP(sh, el, 0.2 + k * 0.22);
      R.capsule([fq[0] - face * 0.02, fq[1], fq[2] - 0.132], [fq[0] + face * 0.06, fq[1] - 0.02, fq[2] + 0.132], 0.028, L(orangeDark, 0.38, 0.55, RIM, 0.72));
    }
    R.sphere(el, 0.26, L(orangeDark, 0.42, 1.2));
    // reflective band on the sleeve
    R.capsule(lerpP(sh, el, 0.56), lerpP(sh, el, 0.68), 0.152, { color: stripe, gloss: 0.3, rim: 0.95, rimColor: RIM, emissive: stripeGlow, intensity: 0.24 });
    if (s > 0) {
      // small dark patch on the upper sleeve
      const pm = lerpP(sh, el, 0.46);
      R.cube([pm[0] - face * 0.01, pm[1], pm[2] + 0.142], [0.115, 0.115, 0.03], L([0.035, 0.04, 0.065], 0.3, 0.7));
      R.cube([pm[0] + face * 0.012, pm[1] + 0.002, pm[2] + 0.158], [0.016, 0.046, 0.014], L([0.42, 0.45, 0.52], 0.3, 0.4));
      R.cube([pm[0] + face * 0.026, pm[1] + 0.021, pm[2] + 0.156], [0.026, 0.016, 0.014], L([0.42, 0.45, 0.52], 0.3, 0.4));
      R.cube([pm[0] + face * 0.026, pm[1] - 0.021, pm[2] + 0.156], [0.026, 0.016, 0.014], L([0.42, 0.45, 0.52], 0.3, 0.4));
    }
    // dark hoodie forearm and heavy guard
    R.capsule(el, ha, 0.112, L(hoodie, 0.18, 1.0), 0.104);
    R.capsule(lerpP(el, ha, 0.22), lerpP(el, ha, 0.74), 0.140, L(pad, 0.5, 1.25), 0.128);
    R.capsule(lerpP(el, ha, 0.40), lerpP(el, ha, 0.46), 0.146, L(steel, 0.55, 1.1), 0.134);
    R.capsule(lerpP(el, ha, 0.62), lerpP(el, ha, 0.68), 0.146, L(steel, 0.55, 1.1), 0.134);
    R.capsule(lerpP(el, ha, 0.74), lerpP(el, ha, 0.88), 0.148, L(steel, 0.6, 1.2), 0.136);
    // big mechanic glove
    R.sphere(ha, [0.285, 0.25, 0.265], L(glove, 0.42, 1.25));
    R.sphere([ha[0] + face * 0.085, ha[1] + 0.055, ha[2] + s * 0.015], [0.135, 0.115, 0.15], L(pad, 0.58, 1.2));
    // finger ridges (four fingers)
    for (let k = -1.5; k <= 1.5; k += 1) {
      R.capsule([ha[0] + face * 0.10, ha[1] + 0.065 + k * 0.002, ha[2] + k * 0.050], [ha[0] + face * 0.168, ha[1] - 0.006, ha[2] + k * 0.052], 0.036, L(glove, 0.35, 1.05), 0.033);
    }
    // thumb
    R.sphere([ha[0] + face * 0.04, ha[1] - 0.01, ha[2] - s * 0.10], [0.12, 0.14, 0.10], L(glove, 0.38, 1.1));
  }

  // ---------- Head: strong face, messy spiky hair ----------
  R.capsule(ch, nk, 0.11, L(hoodie, 0.2, 0.9, RIM, 0.7));
  R.sphere(hd, [0.315, 0.335, 0.30], L(skin, 0.22, 1.0));
  // heavy jaw and chin
  R.sphere([hd[0] + face * 0.035, hd[1] - 0.082, 0], [0.265, 0.20, 0.275], L(skin, 0.22, 0.95));
  R.sphere([hd[0] + face * 0.09, hd[1] - 0.145, 0], [0.15, 0.10, 0.17], L(skin, 0.22, 0.95));
  // jaw side shade
  R.sphere([hd[0] + face * 0.01, hd[1] - 0.06, 0], [0.285, 0.19, 0.29], L(skinShade, 0.2, 0.8));
  R.sphere([hd[0] + face * 0.06, hd[1] - 0.095, 0], [0.235, 0.155, 0.25], L(skin, 0.22, 0.95));
  // sculpted face: brow ridge, shaded eye sockets, cheekbones, rounded nose
  for (const s of [1, -1] as const) {
    R.sphere([hd[0] + face * 0.098, hd[1] + 0.028, s * 0.070], [0.045, 0.085, 0.105], L(skinShade, 0.22, 0.35, RIM, 0.68));
    R.sphere([hd[0] + face * 0.112, hd[1] - 0.032, s * 0.088], [0.085, 0.070, 0.080], L(skin, 0.28, 0.9));
    R.capsule([hd[0] + face * 0.152, hd[1] + 0.062, s * 0.018], [hd[0] + face * 0.142, hd[1] + 0.066, s * 0.112], 0.022, L(hair, 0.25, 0.5, RIM, 0.8));
  }
  R.capsule([hd[0] + face * 0.158, hd[1] + 0.048, 0], [hd[0] + face * 0.182, hd[1] - 0.030, 0], 0.034, L(skin, 0.3, 1.0));
  R.sphere([hd[0] + face * 0.182, hd[1] - 0.038, 0], [0.065, 0.060, 0.075], L(skin, 0.32, 1.05));
  R.sphere([hd[0] + face * 0.176, hd[1] - 0.048, 0], [0.04, 0.03, 0.085], L(skinShade, 0.22, 0.5, RIM, 0.7));
  for (const s of [1, -1] as const) {
    R.cube([hd[0] + face * 0.141, hd[1] + 0.026, s * 0.070], [0.030, 0.034, 0.076], awakened ? { color: [0.72, 0.9, 1.6], matId: 1, intensity: 2.0 } : L(eyeW, 0.1, 0.3));
    if (!awakened) R.cube([hd[0] + face * 0.158, hd[1] + 0.023, s * 0.058], [0.022, 0.036, 0.03], L(eyeP, 0.1, 0.1));
    // heavy angled eyebrow
    R.cube([hd[0] + face * 0.154, hd[1] + 0.076, s * 0.074], [0.04, 0.04, 0.112], { ...L(hair, 0.25, 0.9), rot: [s * 0.30, 0, 0] });
    // ear
    R.sphere([hd[0] - face * 0.01, hd[1] - 0.01, s * 0.152], [0.075, 0.12, 0.06], L(skinShade, 0.2, 0.85));
  }
  // mouth: firm line
  R.cube([hd[0] + face * 0.148, hd[1] - 0.098, 0], [0.035, 0.022, 0.10], L(lip, 0.25, 0.7));
  R.cube([hd[0] + face * 0.152, hd[1] - 0.078, 0], [0.025, 0.016, 0.08], L(skinShade, 0.2, 0.6));

  // hair: matte dark spikes with a low rim so they never glow over the face
  const HL = (g: number): InstOpts => L(hair, g, 0.22);
  R.sphere([hd[0] - face * 0.05, hd[1] + 0.145, -0.01], [0.355, 0.235, 0.335], HL(0.28));
  R.cone([hd[0] + face * 0.045, hd[1] + 0.195, 0.01], [hd[0] + face * 0.195, hd[1] + 0.108, 0.085], 0.070, HL(0.28));
  R.cone([hd[0] + face * 0.02, hd[1] + 0.195, -0.07], [hd[0] + face * 0.165, hd[1] + 0.10, -0.135], 0.072, HL(0.28));
  R.cone([hd[0] - face * 0.05, hd[1] + 0.20, 0.07], [hd[0] + face * 0.07, hd[1] + 0.08, 0.16], 0.068, HL(0.28));
  R.cone([hd[0] - face * 0.08, hd[1] + 0.235, 0.03], [hd[0] - face * 0.19, hd[1] + 0.33, 0.07], 0.085, HL(0.28));
  R.cone([hd[0] - face * 0.02, hd[1] + 0.255, -0.08], [hd[0] - face * 0.09, hd[1] + 0.36, -0.11], 0.080, HL(0.28));
  R.cone([hd[0] - face * 0.12, hd[1] + 0.20, 0.09], [hd[0] - face * 0.29, hd[1] + 0.34, 0.18], 0.09, HL(0.28));
  R.cone([hd[0] - face * 0.10, hd[1] + 0.22, -0.02], [hd[0] - face * 0.32, hd[1] + 0.27, -0.04], 0.10, HL(0.28));
  R.cone([hd[0] - face * 0.03, hd[1] + 0.24, 0.13], [hd[0] - face * 0.07, hd[1] + 0.42, 0.25], 0.085, HL(0.28));

  // ---------- Cargo pants, pockets, knee pads ----------
  R.capsule([p[0], p[1] - 0.01, 0.19], [p[0], p[1] - 0.01, -0.19], 0.175, L(pants, 0.18, 1.0), 0.165);
  // crotch occlusion between the legs
  R.capsule([p[0], p[1] - 0.06, 0], [p[0], p[1] - 0.30, 0], 0.115, L(pantsDark, 0.15, 0.25, RIM, 0.40));
  for (const s of [1, -1] as const) {
    const hip = s > 0 ? J.hipL : J.hipR;
    const knee = s > 0 ? J.kneeL : J.kneeR;
    const foot = s > 0 ? J.footL : J.footR;
    R.sphere(hip, [0.22, 0.21, 0.21], L(pants, 0.18, 1.05));
    R.capsule(hip, knee, 0.175, L(pants, 0.18, 1.15), 0.160);
    // cargo cloth folds above the knee
    const km = lerpP(hip, knee, 0.80);
    R.capsule([km[0] - face * 0.05, km[1] + 0.03, km[2] - 0.16], [km[0] + face * 0.06, km[1] - 0.02, km[2] + 0.16], 0.032, L(pantsDark, 0.18, 0.5, RIM, 0.7));
    // big cargo pocket on the outer thigh
    const tm = lerpP(hip, knee, 0.54);
    R.cube([tm[0] - face * 0.01, tm[1], tm[2] + s * 0.168], [0.245, 0.25, 0.085], L(pantsDark, 0.18, 1.0));
    R.cube([tm[0] - face * 0.01, tm[1] + 0.115, tm[2] + s * 0.185], [0.26, 0.055, 0.075], L(pants, 0.18, 0.9));
    // front pocket seam
    R.cube([tm[0] + face * 0.13, tm[1] + 0.02, tm[2] + s * 0.06], [0.075, 0.20, 0.14], L(pantsDark, 0.18, 0.95));
    // knee pad with straps and hard cap
    R.sphere(knee, [0.31, 0.285, 0.315], L(pad, 0.45, 1.25));
    R.sphere([knee[0] + face * 0.10, knee[1], knee[2] + s * 0.02], [0.19, 0.21, 0.25], L(steel, 0.58, 1.25));
    R.capsule([knee[0] + face * 0.01, knee[1] + 0.115, knee[2] + s * 0.13], [knee[0] + face * 0.01, knee[1] + 0.115, knee[2] - s * 0.02], 0.045, L(pantsDark, 0.2, 0.8), 0.035);
    // baggy lower leg tucked into the boot
    R.capsule(knee, lerpP(knee, foot, 0.70), 0.175, L(pants, 0.18, 1.15), 0.165);
    const tuck = lerpP(knee, foot, 0.72);
    R.sphere([tuck[0] - face * 0.01, tuck[1], tuck[2]], [0.31, 0.17, 0.30], L(pantsDark, 0.18, 1.05));
    // ---------- Huge chunky work boots ----------
    const shaftTop = lerpP(knee, foot, 0.83);
    const ankle: Vec3 = [foot[0], foot[1] + 0.10, foot[2]];
    R.capsule(shaftTop, ankle, 0.178, L(boots, 0.55, 1.25), 0.166);
    R.capsule(shaftTop, lerpP(shaftTop, ankle, 0.16), 0.190, L(boots, 0.6, 1.25), 0.178);
    R.sphere([foot[0] + face * 0.085, foot[1] + 0.075, foot[2]], [0.50, 0.30, 0.34], L(boots, 0.62, 1.3));
    R.sphere([foot[0] + face * 0.24, foot[1] + 0.08, foot[2]], [0.30, 0.30, 0.345], L(pad, 0.62, 1.3));
    R.cube([foot[0] + face * 0.105, Math.max(0.05, foot[1] - 0.045), foot[2]], [0.56, 0.10, 0.36], L(sole, 0.35, 0.9));
    // sole lugs
    for (let k = -2; k <= 2; k++) {
      R.cube([foot[0] + face * (0.105 + k * 0.105), Math.max(0.016, foot[1] - 0.095), foot[2]], [0.065, 0.038, 0.375], L(pad, 0.3, 0.7));
    }
    // heel guard and laces
    R.sphere([foot[0] - face * 0.085, foot[1] + 0.11, foot[2]], [0.16, 0.19, 0.26], L(pad, 0.55, 1.2));
    for (let k = 0; k < 3; k++) {
      const lq = lerpP(shaftTop, ankle, 0.22 + k * 0.24);
      R.cube([lq[0] + face * 0.155, lq[1], lq[2]], [0.035, 0.032, 0.15], L(steel, 0.5, 0.8));
    }
    // toe steel cap ridge
    R.capsule([foot[0] + face * 0.19, foot[1] + 0.185, foot[2]], [foot[0] + face * 0.19, foot[1] + 0.185, foot[2]], 0.02, L(steel, 0.6, 0.8));
  }

  // ---------- Looped black cable coil over the shoulder, down the back ----------
  const shL = J.shoulderL;
  const coilPts = (loop: number): Vec3[] => {
    const o = loop * 0.042;
    const c: Vec3 = [shL[0] - face * 0.20, shL[1] + 0.15 + o, shL[2] - 0.10];
    const pts: Vec3[] = [];
    const N = 18;
    for (let i = 0; i < N; i++) {
      const a = Math.PI + (i / (N - 1)) * Math.PI * 2 * 0.88;
      pts.push([c[0] + Math.cos(a) * 0.165, c[1] + Math.sin(a) * 0.165, c[2] + Math.sin(a * 0.5) * 0.05 + loop * 0.025]);
    }
    return pts;
  };
  for (let loop = 0; loop < 3; loop++) {
    const pts = coilPts(loop);
    for (let i = 0; i < pts.length - 1; i++) {
      R.capsule(pts[i], pts[i + 1], 0.042, L([0.050, 0.055, 0.085], 0.72, 1.35));
      if (i % 2 === 0) {
        const a = pts[i], b = pts[i + 1];
        R.capsule([a[0], a[1] + 0.024, a[2] + 0.03], [b[0], b[1] + 0.024, b[2] + 0.03], 0.018, L(steel, 0.6, 0.9), 0.018);
      }
    }
  }
  // coil bundle running down the back to the hip
  R.capsule([shL[0] - face * 0.22, shL[1] + 0.16, shL[2] - 0.10], [ch[0] - face * 0.27, ch[1] - 0.18, 0.03], 0.060, L([0.046, 0.052, 0.080], 0.70, 1.30));
  R.capsule([ch[0] - face * 0.27, ch[1] - 0.18, 0.03], [J.hipR[0] - face * 0.16, J.hipR[1] + 0.10, -0.02], 0.055, L([0.040, 0.045, 0.070], 0.70, 1.25));
  // shoulder clamp and hip clip
  R.cube([shL[0] + face * 0.02, shL[1] + 0.115, shL[2] - 0.01], [0.19, 0.10, 0.16], L(steel, 0.66, 1.1));
  R.cube([J.hipR[0] - face * 0.15, J.hipR[1] + 0.11, 0.0], [0.11, 0.12, 0.13], L(steel, 0.66, 1.1));
  // hanging plug end at the chest
  const plugTop: Vec3 = [ch[0] + face * 0.14, ch[1] + 0.08, 0.20];
  R.capsule([ch[0] - face * 0.08, ch[1] + 0.26, 0.16], plugTop, 0.048, L([0.046, 0.052, 0.080], 0.7, 1.2));
  R.capsule([plugTop[0], plugTop[1], plugTop[2]], [plugTop[0] + face * 0.045, plugTop[1] - 0.17, plugTop[2] + 0.03], 0.052, L([0.055, 0.060, 0.090], 0.72, 1.25));
  R.cube([plugTop[0] + face * 0.06, plugTop[1] - 0.21, plugTop[2] + 0.04], [0.09, 0.11, 0.10], L(steel, 0.66, 1.2));
  for (const pr of [-1, 1] as const) R.capsule([plugTop[0] + face * 0.10, plugTop[1] - 0.25, plugTop[2] + 0.04 + pr * 0.028], [plugTop[0] + face * 0.16, plugTop[1] - 0.30, plugTop[2] + 0.04 + pr * 0.028], 0.014, L([0.5, 0.52, 0.6], 0.8, 0.6));
  // steel clamps holding the coil loops together
  for (let i = 0; i < 2; i++) {
    const q = [shL[0] - face * (0.25 + i * 0.045), shL[1] + 0.26 + i * 0.03, shL[2] - 0.10 - i * 0.02] as Vec3;
    R.capsule([q[0], q[1] - 0.06, q[2]], [q[0], q[1] + 0.06, q[2]], 0.062, L(steel, 0.6, 0.9));
  }

  // ---------- White-blue lightning arcs: fists, elbows, shoulders, coil ----------
  const heavyWind = f.state === 'attack' && f.attack === 'heavy' && f.attackTicks <= 36;
  const arcBoost = 0.95 + flash * 0.9 + aw * 0.6 + burst * 1.2 + (heavyWind ? 0.5 : 0);
  const jit = (0.20 + aw * 0.07 + (heavyWind ? 0.12 : 0)) * (0.9 + Math.sin(time * 3) * 0.1);
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    addBolt(R, lerpP(sh, el, 0.30), ha, 1.3 + s * 2.1, time, jit, 0.032, arcBoost, boltHot, boltGlow);
    addBolt(R, el, [ha[0] + face * 0.14, ha[1] + 0.13, ha[2] + 0.15], 2.7 + s * 1.7, time + 0.4, jit * 0.85, 0.026, arcBoost * 0.95, boltHot, boltGlow);
    // crackle around the fist
    const ring = (k: number): Vec3 => [ha[0] + face * (0.13 + k * 0.08), ha[1] + 0.09 + k * 0.13, ha[2] + 0.12];
    addBolt(R, ha, ring(1), 5.1 + s * 3.3, time + 0.2, jit * 0.6, 0.026, arcBoost * 1.15, boltHot, boltGlow);
    // shoulder and elbow snap arcs
    addBolt(R, sh, [sh[0] - face * (0.32 + 0.06 * s), sh[1] + 0.10, sh[2] + s * 0.24], 7.7 + s * 1.9, time + 0.15, jit * 0.7, 0.026, arcBoost * 0.9, boltHot, boltGlow);
    addBolt(R, lerpP(sh, el, 0.5), [el[0] - face * 0.22, el[1] + 0.06, el[2] + s * 0.24], 8.3 + s * 2.4, time + 0.7, jit * 0.65, 0.024, arcBoost * 0.85, boltHot, boltGlow);
  }
  // arcs leaping across behind the shoulders and around the coil
  const arcTop: Vec3 = [ch[0] - face * 0.30, ch[1] + 0.20, -0.02];
  addBolt(R, lerpP(shL, J.shoulderR, 0.1), arcTop, 8.2, time * 1.1, jit, 0.030, arcBoost, boltHot, boltGlow);
  addBolt(R, arcTop, lerpP(J.shoulderR, shL, 0.1), 9.6, time * 1.1 + 0.3, jit, 0.030, arcBoost, boltHot, boltGlow);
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
      lerp(a[0], b[0], u) + (px * h1 + 0.35 * h3) * jitter * env * 2.0,
      lerp(a[1], b[1], u) + (py * h1 + 0.5 * h2) * jitter * env * 2.0,
      lerp(a[2], b[2], u) + h3 * jitter * 1.2 * env + 0.04,
    ];
    pts.push(q);
    widths.push(width * (0.55 + 0.75 * env) * (i === 0 || i === N - 1 ? 0.6 : 1));
    cols.push([hot[0] * alpha * flick, hot[1] * alpha * flick, hot[2] * alpha * flick, 0.95]);
    gpts.push(q); gw.push(width * 2.2 * (0.6 + env));
    gc.push([glow[0] * alpha * 0.4 * flick, glow[1] * alpha * 0.4 * flick, glow[2] * alpha * 0.4 * flick, 0.28]);
  }
  R.ribbon({ pts: gpts, widths: gw, colors: gc, additive: true });
  R.ribbon({ pts, widths, colors: cols, additive: true });
}
