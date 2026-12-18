// ROOK — tall lean shadow fighter sculpted as one skinned mesh.
// Lofted limbs, a single torso volume, sculpted skull under a draped hood, cloth mask,
// beveled plates, wrapped forearms, slim trousers, pointed boots and four skinned scarf tails.
import { Vec3, lerp, clamp01, smoothstep, TAU } from '../engine/math';
import { SkinData } from '../engine/renderer';
import {
  MB, MatOpts, Skin, w1, w2, wN, mixS, limbW, loft, sweepChain, sweepPath, plate, rod, gridSurface,
  axesFromNormal, chainFrame, limbPoint, gauss, Prof, blob,
  vadd, vsub, vmul, vdot, vcross, vnorm, vmix, vdist,
} from './meshkit';
import { BONE, restJoints, restFrames, Frame, mkFrame, writeBoneMatrix, rigidFrom, followPoint, followDir, TAIL_BONES } from './skinRig';

const NECK = 1; // rest neck joint accessor is via restJoints
// ---------- Scarf tails: rest paths, bones and animation ----------
export interface RookTailDef { len: number; hw: number; th: number; z0: number; y0: number; x0: number; lift: number; drop: number; zs: number; seed: number; ph: number; }
export const ROOK_TAILS: RookTailDef[] = [
  { len: 1.22, hw: 0.064, th: 0.016, z0: 0.060, y0: 0.020, x0: -0.040, lift: 0.14, drop: 0.56, zs: 0.22, seed: 0.0, ph: 0.0 },
  { len: 1.04, hw: 0.052, th: 0.014, z0: -0.060, y0: 0.045, x0: -0.050, lift: 0.18, drop: 0.48, zs: -0.28, seed: 1.3, ph: 0.8 },
  { len: 0.86, hw: 0.044, th: 0.013, z0: 0.095, y0: 0.000, x0: -0.032, lift: 0.08, drop: 0.62, zs: 0.34, seed: 2.4, ph: 1.9 },
  { len: 0.66, hw: 0.036, th: 0.012, z0: -0.085, y0: 0.015, x0: -0.038, lift: 0.10, drop: 0.40, zs: -0.40, seed: 3.7, ph: 2.8 },
];
const tailCache: Vec3[][] = [];
export function rookTailRestPath(i: number): Vec3[] {
  if (tailCache[i]) return tailCache[i];
  const nk = restJoints(0).neck;
  const d = ROOK_TAILS[i];
  const pts: Vec3[] = [];
  for (let k = 0; k < 5; k++) {
    const s = k / 4;
    pts.push([
      nk[0] + d.x0 - d.len * s * 0.97,
      nk[1] + d.y0 + d.lift * Math.sin(s * 1.8) - d.drop * s * s + 0.05 * Math.sin(s * 5 + d.seed) * s,
      nk[2] + d.z0 + d.zs * s * 0.6 + 0.06 * Math.sin(s * 3.4 + d.seed) * s,
    ]);
  }
  tailCache[i] = pts;
  return pts;
}
const tailFrameCache: Frame[][] = [];
function rookTailRestFrames(i: number): Frame[] {
  if (tailFrameCache[i]) return tailFrameCache[i];
  const p = rookTailRestPath(i);
  const fr: Frame[] = [];
  for (let k = 0; k < 4; k++) fr.push(mkFrame(p[k], vsub(p[k + 1], p[k]), [0, 0, 1]));
  tailFrameCache[i] = fr;
  return fr;
}
const rotZ = (v: Vec3, a: number): Vec3 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
const rotY = (v: Vec3, a: number): Vec3 => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];

// Bend the four cloth tails with travelling waves; the root follows the chest bone.
export function animateRookTails(out: Float32Array, chestCur: Frame, time: number, drift: number, flick: number): void {
  const ff = rigidFrom(chestCur, restFrames(0)[BONE.chest]);
  for (let i = 0; i < 4; i++) {
    const d = ROOK_TAILS[i];
    const path = rookTailRestPath(i);
    const rf = rookTailRestFrames(i);
    let q = followPoint(ff, path[0]);
    const w0 = 4.0 + i * 0.4 + drift * 2.4;
    for (let k = 0; k < 4; k++) {
      const rd = vnorm(vsub(path[k + 1], path[k]));
      const restLen = vdist(path[k + 1], path[k]);
      const dirB = followDir(ff, rd);
      const wave = time * (w0 * 0.42 + k * 0.06) - k * 0.95 + d.ph + d.seed * 0.7;
      const pitch = Math.sin(wave) * (0.075 + 0.075 * k) * (0.7 + drift * 0.6) + drift * 0.07;
      const yaw = Math.sin(wave * 0.73 + 1.3) * (0.06 + 0.045 * k) * (0.7 + drift * 0.6);
      const dir = rotY(rotZ(dirB, pitch), yaw);
      const len = restLen * flick * (0.95 + 0.07 * Math.sin(wave * 1.3 - k * 0.4));
      const cur = mkFrame(q, dir, followDir(ff, rf[k].z));
      writeBoneMatrix(out, TAIL_BONES + i * 4 + k, rf[k], cur);
      q = vadd(q, vmul(dir, len));
    }
  }
}

// ---------- mesh ----------
export function buildRookMesh(): SkinData {
  const J = restJoints(0);
  const F = restFrames(0);
  const RIM: Vec3 = [0.42, 0.17, 0.95];
  const mb = new MB(RIM);

  // palette: near-black midnight techwear, cool desaturated plates, cloth wraps, violet accents
  const suit: Vec3 = [0.026, 0.026, 0.050];
  const suitLit: Vec3 = [0.046, 0.047, 0.086];
  const plateC: Vec3 = [0.050, 0.052, 0.090];
  const plateHi: Vec3 = [0.082, 0.088, 0.142];
  const wrapC: Vec3 = [0.086, 0.084, 0.120];
  const wrapDark: Vec3 = [0.046, 0.046, 0.074];
  const cloth: Vec3 = [0.014, 0.014, 0.028];
  const clothIn: Vec3 = [0.010, 0.010, 0.022];
  const maskC: Vec3 = [0.040, 0.027, 0.082];
  const skinC: Vec3 = [0.80, 0.52, 0.38];
  const skinShade: Vec3 = [0.40, 0.235, 0.19];
  const bootC: Vec3 = [0.030, 0.028, 0.052];
  const eyeW: Vec3 = [0.66, 0.68, 0.74];
  const eyeP: Vec3 = [0.025, 0.018, 0.05];
  const violetE: Vec3 = [0.52, 0.20, 1.22];
  const violetHi: Vec3 = [0.88, 0.46, 1.65];
  const scarfC: Vec3 = [0.30, 0.11, 0.72];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  const up = vnorm(vsub(nk, p));
  const tfwd: Vec3 = vnorm([up[1], -up[0], 0]);
  const RZ: Vec3 = [0, 0, 1];
  const torsoPt = (t: number): Vec3 => vmix(p, nk, t);
  const wrapA = (a: number) => { let w = (a + Math.PI) % TAU; if (w < 0) w += TAU; return w - Math.PI; };

  // torso skinning by height: pelvis -> spine -> chest -> neck
  const torsoW = (t: number): Skin => {
    const a = smoothstep(-0.02, 0.24, t);
    const b = smoothstep(0.60, 0.88, t);
    const c = smoothstep(0.96, 1.05, t);
    return wN([[BONE.pelvis, 1 - a], [BONE.spine, a * (1 - b)], [BONE.chest, a * b * (1 - c)], [BONE.neck, a * b * c]]);
  };

  // ================= TORSO (single sculpted volume) =================
  type TR = { t: number; rx: number; rz: number; front?: number; back?: number; pow?: number; ao?: number; lit?: number; fold?: number; trap?: number };
  const tProf: TR[] = [
    { t: -0.17, rx: 0.100, rz: 0.082, ao: 0.50 },
    { t: -0.09, rx: 0.150, rz: 0.110, ao: 0.72 },
    { t: 0.00, rx: 0.160, rz: 0.118, ao: 0.86 },
    { t: 0.10, rx: 0.150, rz: 0.112, ao: 0.88 },
    { t: 0.20, rx: 0.131, rz: 0.096, ao: 0.82, fold: 0.020 },
    { t: 0.31, rx: 0.140, rz: 0.104, ao: 0.86, fold: 0.017 },
    { t: 0.44, rx: 0.166, rz: 0.118, ao: 0.93, fold: 0.010 },
    { t: 0.57, rx: 0.192, rz: 0.134, ao: 1.00 },
    { t: 0.68, rx: 0.212, rz: 0.146, front: 1.07, back: 0.95, ao: 1.0, lit: 0.15 },
    { t: 0.77, rx: 0.222, rz: 0.142, front: 1.05, back: 0.96, ao: 1.0, lit: 0.30 },
    { t: 0.85, rx: 0.218, rz: 0.130, ao: 0.98, trap: 0.5, lit: 0.25 },
    { t: 0.92, rx: 0.196, rz: 0.116, ao: 0.94, trap: 1.0, lit: 0.15 },
    { t: 0.985, rx: 0.120, rz: 0.094, ao: 0.88, trap: 0.5 },
    { t: 1.05, rx: 0.074, rz: 0.070, ao: 0.80 },
  ];
  loft(mb, tProf.map((r, ri) => {
    const fold = r.fold ?? 0, trap = r.trap ?? 0, t = r.t;
    return {
      c: torsoPt(t), right: RZ, fwd: tfwd, rx: r.rx, rz: r.rz, pow: r.pow ?? 2.25, front: r.front, back: r.back,
      mod: (a: number) => {
        const wa = wrapA(a);
        let m = 1 + trap * 0.26 * Math.pow(Math.abs(Math.sin(a)), 2.4);
        if (fold) m += fold * Math.sin(a * 5 + ri * 1.7) * (0.55 + 0.45 * Math.sin(a * 2 + 0.6));
        if (t > 0.42 && t < 0.90) m -= 0.026 * (Math.exp(-Math.pow(wa / 0.16, 2)) + Math.exp(-Math.pow((Math.abs(wa) - Math.PI) / 0.20, 2)));
        return m;
      },
      w: torsoW(t),
      mat: { color: vmix(suit, suitLit, r.lit ?? 0), gloss: 0.5, rim: 1.08, ao: r.ao ?? 1, seed: 0.11 },
    };
  }), 24, false, false, { flip: true });

  // high collar hugging the jaw, open at the front
  const collarProf: { t: number; rx: number; rz: number; dip: number }[] = [
    { t: 0.965, rx: 0.104, rz: 0.098, dip: 0.06 },
    { t: 1.02, rx: 0.116, rz: 0.106, dip: 0.12 },
    { t: 1.08, rx: 0.128, rz: 0.114, dip: 0.22 },
    { t: 1.135, rx: 0.138, rz: 0.120, dip: 0.34 },
  ];
  loft(mb, collarProf.map((r) => ({
    c: torsoPt(r.t), right: RZ, fwd: tfwd, rx: r.rx, rz: r.rz, pow: 2.2,
    mod: (a: number) => 1 - r.dip * Math.exp(-Math.pow(wrapA(a) / 0.62, 2)),
    w: mixS(torsoW(r.t), w1(BONE.neck), smoothstep(1.0, 1.12, r.t) * 0.45),
    mat: { color: suitLit, gloss: 0.44, rim: 1.18, ao: 0.9, seed: 0.15 },
  })), 20, false, false, { flip: true });

  // waist belt + buckle
  loft(mb, [
    { c: torsoPt(0.085), right: RZ, fwd: tfwd, rx: 0.154, rz: 0.116, pow: 3.4, w: torsoW(0.085), mat: { color: cloth, gloss: 0.45, rim: 0.9, ao: 0.9 } },
    { c: torsoPt(0.118), right: RZ, fwd: tfwd, rx: 0.158, rz: 0.119, pow: 3.4, w: torsoW(0.118), mat: { color: plateC, gloss: 0.58, rim: 1.05 } },
    { c: torsoPt(0.152), right: RZ, fwd: tfwd, rx: 0.152, rz: 0.114, pow: 3.4, w: torsoW(0.152), mat: { color: cloth, gloss: 0.45, rim: 0.9, ao: 0.9 } },
  ], 20, false, false, { flip: true });
  {
    const bc = vadd(torsoPt(0.118), vmul(tfwd, 0.120));
    plate(mb, bc, axesFromNormal(tfwd, [0, 1, 0]), 0.095, 0.078, 0.032, 0.014, torsoW(0.118), { color: plateC, gloss: 0.62, rim: 1.15 });
    plate(mb, vadd(bc, vmul(tfwd, 0.018)), axesFromNormal(tfwd, [0, 1, 0]), 0.036, 0.040, 0.018, 0.008, torsoW(0.118), { color: violetHi, gloss: 0.5, matId: 1, emis: violetHi, ek: 2.2 });
  }

  // ================= CHEST / SHOULDER PLATES =================
  for (const s of [1, -1] as const) {
    const wChest = torsoW(0.70);
    const ax = axesFromNormal(vnorm([0.95, 0.10, s * 0.32]));
    const pc: Vec3 = [ch[0] + 0.116, ch[1] + 0.045, s * 0.086];
    plate(mb, pc, ax, 0.142, 0.195, 0.032, 0.015, wChest, { color: plateC, gloss: 0.62, rim: 1.25, seed: 0.2 }, { pow: 4.6 });
    plate(mb, [ch[0] + 0.136, ch[1] + 0.170, s * 0.086], axesFromNormal(vnorm([0.80, 0.54, s * 0.28])), 0.155, 0.070, 0.032, 0.014, torsoW(0.80), { color: plateHi, gloss: 0.68, rim: 1.3 });
    plate(mb, [ch[0] + 0.086, ch[1] - 0.105, s * 0.074], axesFromNormal(vnorm([0.98, -0.10, s * 0.26])), 0.118, 0.10, 0.030, 0.013, torsoW(0.54), { color: plateC, gloss: 0.6, rim: 1.15 });
    // emissive seam lines on the chest plates
    const sp = (o: Vec3): Vec3 => vadd(pc, vadd(vadd(vmul(ax.fwd, o[0]), vmul(ax.right, o[1])), vmul(ax.up, o[2])));
    rod(mb, sp([0.020, s * -0.052, 0.075]), sp([0.020, s * -0.058, -0.070]), 0.004, wChest, { color: violetE, matId: 1, emis: violetE, ek: 0.55 });
    rod(mb, sp([0.020, s * 0.050, 0.075]), sp([0.020, s * 0.056, 0.010]), 0.0035, wChest, { color: violetHi, matId: 1, emis: violetHi, ek: 0.5 });
    // side rib plate
    plate(mb, [torsoPt(0.55)[0] - 0.005, torsoPt(0.55)[1], s * 0.176], axesFromNormal([0.05, 0.04, s]), 0.175, 0.20, 0.026, 0.012, torsoW(0.55), { color: suitLit, gloss: 0.5, rim: 1.05 });
    // shoulder pauldrons
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const wSh = wN([[BONE.chest, 0.35], [s > 0 ? BONE.armUL : BONE.armUR, 0.65]]);
    plate(mb, vadd(sh, [0.0, 0.052, s * 0.026]), axesFromNormal(vnorm([0.22, 0.90, s * 0.38])), 0.180, 0.190, 0.034, 0.016, wSh, { color: plateC, gloss: 0.64, rim: 1.3 });
    plate(mb, vadd(sh, [0.0, 0.004, s * 0.080]), axesFromNormal(vnorm([0.10, 0.30, s * 0.95])), 0.155, 0.165, 0.028, 0.014, wSh, { color: plateHi, gloss: 0.68, rim: 1.3 });
    plate(mb, vadd(sh, [-0.02, 0.100, s * 0.050]), axesFromNormal(vnorm([0.18, 0.86, s * 0.48])), 0.042, 0.175, 0.026, 0.012, wSh, { color: plateHi, gloss: 0.7, rim: 1.35 });
  }
  // spine seam line down the back
  {
    const bk: Vec3[] = [];
    for (let k = 0; k <= 4; k++) { const t = 0.30 + k * 0.11; bk.push([torsoPt(t)[0] - 0.118 - 0.03 * Math.sin(k), torsoPt(t)[1], 0]); }
    sweepPath(mb, bk, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.007 }), w: (u) => torsoW(0.3 + u * 0.44), mat: () => ({ color: violetE, matId: 1, emis: violetE, ek: 0.40 }) });
  }

  // ================= ARMS (one continuous loft each) =================
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    const bU = s > 0 ? BONE.armUL : BONE.armUR, bL = s > 0 ? BONE.armLL : BONE.armLR, bH = s > 0 ? BONE.handL : BONE.handR;
    const chain = [sh, el, ha];
    const L1 = vdist(sh, el), L2 = vdist(el, ha), uE = L1 / (L1 + L2);
    const wArm = (u: number) => mixS(limbW(u, bU, bL, uE - 0.085, uE + 0.10), w1(bH), smoothstep(0.95, 1.04, u));
    const foldMod = (a: number, u: number) => 1 + 0.020 * Math.sin(a * 5 + u * 26) * (u < 0.5 ? 1 - u * 1.2 : 0.25);
    const pr: Prof[] = [];
    const P = (u: number, rx: number, rz: number, mat: MatOpts, mod?: (a: number, u: number) => number, pow?: number) => pr.push({ u, rx, rz, mat, mod, pow });
    const suitM = (ao: number): MatOpts => ({ color: suit, gloss: 0.5, rim: 1.08, ao, seed: 0.3 });
    P(0.000, 0.072, 0.070, suitM(0.82));
    P(0.035, 0.098, 0.094, suitM(0.94), foldMod);
    P(0.110, 0.096, 0.090, suitM(1.0), foldMod);
    P(0.220, 0.086, 0.084, suitM(1.0), foldMod);
    P(0.340, 0.078, 0.078, suitM(0.95), foldMod);
    P(uE - 0.075, 0.070, 0.072, suitM(0.86));
    P(uE, 0.067, 0.070, { color: suitLit, gloss: 0.52, rim: 1.1, ao: 0.84, seed: 0.3 });
    P(uE + 0.07, 0.074, 0.074, { color: wrapC, gloss: 0.16, rim: 0.95, ao: 0.9, seed: 0.5 });
    // wrapped forearm: raised ribbed bands
    for (let k = 0; k < 9; k++) {
      const u0 = lerp(uE + 0.09, 0.955, k / 9), u1 = lerp(uE + 0.09, 0.955, (k + 0.80) / 9);
      const rx = 0.075 - 0.021 * (k / 9) + (k % 2 ? 0.0035 : 0);
      P(u0, rx + 0.004, rx + 0.004, { color: wrapDark, gloss: 0.14, rim: 0.9, ao: 0.86, seed: 0.55 });
      P(u1, rx, rx, { color: wrapC, gloss: 0.16, rim: 0.95, ao: 0.92, seed: 0.5 });
    }
    // rune band on the left forearm
    if (s > 0) {
      for (const [ua, ub] of [[lerp(uE + 0.09, 0.955, 0.10), lerp(uE + 0.09, 0.955, 0.26)], [lerp(uE + 0.09, 0.955, 0.46), lerp(uE + 0.09, 0.955, 0.60)]] as [number, number][]) {
        P(ua, 0.082, 0.082, { color: [0.34, 0.13, 0.80], gloss: 0.35, rim: 1.3, emis: violetE, ek: 0.5, seed: 0.6 });
        P(ub, 0.081, 0.081, { color: [0.34, 0.13, 0.80], gloss: 0.35, rim: 1.3, emis: violetE, ek: 0.5, seed: 0.6 });
      }
    }
    P(0.975, 0.054, 0.052, { color: cloth, gloss: 0.4, rim: 0.85, ao: 0.82, seed: 0.4 });
    P(1.000, 0.046, 0.045, { color: cloth, gloss: 0.4, rim: 0.85, ao: 0.82, seed: 0.4 });
    pr.sort((a, b) => a.u - b.u);
    sweepChain(mb, chain, pr, { segs: 18, w: wArm, capStart: true, capEnd: true });

    // glowing seams along the arm
    const rAt = (u: number) => u <= uE ? lerp(0.096, 0.070, smoothstep(0.05, uE, u)) : lerp(0.076, 0.056, smoothstep(uE, 1, u));
    const seamPts: Vec3[] = [];
    for (let k = 0; k <= 4; k++) { const u = lerp(0.10, 0.44, k / 4); seamPts.push(limbPoint(chain, u, rAt(u), rAt(u), Math.PI / 2 + 0.25, 0.004)); }
    sweepPath(mb, seamPts, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.0045 }), w: (u) => wArm(lerp(0.10, 0.44, u)), mat: () => ({ color: violetE, matId: 1, emis: violetE, ek: 0.42 }) });
    const seamPts2: Vec3[] = [];
    for (let k = 0; k <= 4; k++) { const u = lerp(0.56, 0.92, k / 4); seamPts2.push(limbPoint(chain, u, rAt(u), rAt(u), Math.PI / 2 + 0.5, 0.006)); }
    sweepPath(mb, seamPts2, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.0045 }), w: (u) => wArm(lerp(0.56, 0.92, u)), mat: () => ({ color: violetE, matId: 1, emis: violetE, ek: 0.38 }) });

    // ---------- fist: palm block, knuckle guard, four curled fingers, thumb ----------
    const fH = chainFrame(chain, 0.999);
    const t = fH.t, right = fH.right, fwd = fH.fwd;
    const wHand = (u: number) => mixS(w1(bL), w1(bH), smoothstep(0.0, 0.35, u));
    const hp: Vec3[] = [vadd(ha, vmul(t, -0.012)), vadd(ha, vmul(t, 0.032)), vadd(ha, vmul(t, 0.080)), vadd(ha, vmul(t, 0.112))];
    sweepPath(mb, hp, {
      segs: 12, capStart: true, capEnd: true, side: right,
      prof: (u, i) => ({ rx: [0.044, 0.060, 0.064, 0.048][i], rz: [0.040, 0.052, 0.056, 0.042][i], pow: 3.0, mat: { color: cloth, gloss: 0.46, rim: 1.05, ao: [0.84, 0.95, 1, 0.94][i], seed: 0.7 } }),
      w: (u) => wHand(u),
    });
    plate(mb, vadd(ha, vadd(vmul(t, 0.092), vmul(fwd, 0.046))), axesFromNormal(vnorm(vadd(vmul(t, 0.55), vmul(fwd, 0.80))), fwd), 0.104, 0.074, 0.032, 0.014, w1(bH), { color: plateC, gloss: 0.64, rim: 1.25, seed: 0.2 });
    plate(mb, vadd(ha, vadd(vmul(t, 0.100), vmul(fwd, 0.064))), axesFromNormal(vnorm(vadd(vmul(t, 0.55), vmul(fwd, 0.80))), fwd), 0.032, 0.030, 0.016, 0.006, w1(bH), { color: violetHi, gloss: 0.5, matId: 1, emis: violetHi, ek: 1.8 });
    for (let k = -1.5; k <= 1.5; k += 1) {
      const zk = vmul(right, k * 0.027);
      const fp: Vec3[] = [
        vadd(ha, vadd(vadd(vmul(t, 0.088), zk), vmul(fwd, 0.050))),
        vadd(ha, vadd(vadd(vmul(t, 0.118), zk), vmul(fwd, 0.040))),
        vadd(ha, vadd(vadd(vmul(t, 0.124), zk), vmul(fwd, 0.012))),
        vadd(ha, vadd(vadd(vmul(t, 0.098), zk), vmul(fwd, -0.022))),
      ];
      sweepPath(mb, fp, { segs: 8, capStart: true, capEnd: true, side: right, prof: () => ({ rx: 0.0175, rz: 0.019, pow: 2.6 }), w: () => w1(bH), mat: () => ({ color: suitLit, gloss: 0.44, rim: 1.0, ao: 0.92, seed: 0.75 }) });
    }
    {
      const tp: Vec3[] = [
        vadd(ha, vadd(vmul(t, 0.018), vmul(right, -s * 0.048))),
        vadd(ha, vadd(vadd(vmul(t, 0.046), vmul(right, -s * 0.062)), vmul(fwd, 0.032))),
        vadd(ha, vadd(vadd(vmul(t, 0.082), vmul(right, -s * 0.044)), vmul(fwd, 0.048))),
      ];
      sweepPath(mb, tp, { segs: 8, capStart: true, capEnd: true, side: right, prof: (u) => ({ rx: lerp(0.024, 0.019, u), rz: lerp(0.025, 0.020, u), pow: 2.4 }), w: (u) => wHand(u * 0.5), mat: () => ({ color: cloth, gloss: 0.44, rim: 1.0, ao: 0.9, seed: 0.7 }) });
    }
  }

  // ================= LEGS (one continuous loft each) + boots =================
  for (const s of [1, -1] as const) {
    const hip = s > 0 ? J.hipL : J.hipR;
    const knee = s > 0 ? J.kneeL : J.kneeR;
    const foot = s > 0 ? J.footL : J.footR;
    const bT = s > 0 ? BONE.thighL : BONE.thighR, bS = s > 0 ? BONE.shinL : BONE.shinR, bF = s > 0 ? BONE.footL : BONE.footR;
    const chain = [hip, knee, foot];
    const L1 = vdist(hip, knee), L2 = vdist(knee, foot), uK = L1 / (L1 + L2);
    const wLeg = (u: number) => {
      let w = limbW(u, bT, bS, uK - 0.075, uK + 0.095);
      w = mixS(w, w1(bF), smoothstep(0.93, 1.02, u));
      return mixS(wN([[BONE.pelvis, 0.45], [bT, 0.55]]), w, smoothstep(0.0, 0.14, u));
    };
    const prof: { u: number; rx: number; rz: number; mat: MatOpts; fold?: number; pow?: number }[] = [
      { u: 0.00, rx: 0.084, rz: 0.098, mat: { color: suit, gloss: 0.5, rim: 1.05, ao: 0.86, seed: 0.31 } },
      { u: 0.07, rx: 0.094, rz: 0.104, mat: { color: suit, gloss: 0.5, rim: 1.05, ao: 0.95, seed: 0.31 }, fold: 0.012 },
      { u: 0.18, rx: 0.096, rz: 0.108, mat: { color: suit, gloss: 0.5, rim: 1.08, ao: 1, seed: 0.31 }, fold: 0.014 },
      { u: 0.30, rx: 0.090, rz: 0.100, mat: { color: suit, gloss: 0.5, rim: 1.08, ao: 0.98, seed: 0.31 }, fold: 0.012 },
      { u: 0.40, rx: 0.080, rz: 0.090, mat: { color: suit, gloss: 0.5, rim: 1.05, ao: 0.92, seed: 0.31 } },
      { u: uK - 0.06, rx: 0.073, rz: 0.082, mat: { color: suit, gloss: 0.5, rim: 1.05, ao: 0.88, seed: 0.31 } },
      { u: uK, rx: 0.070, rz: 0.080, mat: { color: suitLit, gloss: 0.52, rim: 1.08, ao: 0.86, seed: 0.31 } },
      { u: uK + 0.08, rx: 0.078, rz: 0.090, mat: { color: suit, gloss: 0.5, rim: 1.08, ao: 0.94, seed: 0.31 } },
      { u: 0.68, rx: 0.080, rz: 0.092, mat: { color: suit, gloss: 0.5, rim: 1.08, ao: 0.98, seed: 0.31 }, fold: 0.010 },
      { u: 0.80, rx: 0.066, rz: 0.076, mat: { color: suit, gloss: 0.5, rim: 1.05, ao: 0.94, seed: 0.31 }, fold: 0.010 },
      { u: 0.88, rx: 0.056, rz: 0.062, mat: { color: suitLit, gloss: 0.5, rim: 1.05, ao: 0.9, seed: 0.31 } },
      { u: 0.94, rx: 0.059, rz: 0.065, mat: { color: cloth, gloss: 0.4, rim: 0.85, ao: 0.82, seed: 0.4 } },
      { u: 1.00, rx: 0.052, rz: 0.056, mat: { color: cloth, gloss: 0.4, rim: 0.85, ao: 0.82, seed: 0.4 } },
    ];
    sweepChain(mb, chain, prof.map((r) => ({
      u: r.u, rx: r.rx, rz: r.rz, pow: r.pow, mat: r.mat,
      mod: r.fold ? (a: number, u: number) => 1 + r.fold! * Math.sin(a * 5 + u * 21) : undefined,
    })), { segs: 18, w: wLeg, capStart: true, capEnd: true });

    // outer thigh panel
    plate(mb, vadd(vmix(hip, knee, 0.48), [0.012, 0, s * 0.086]), axesFromNormal(vnorm([0.18, 0, s * 0.98])), 0.105, 0.23, 0.024, 0.012, wLeg(0.48), { color: suitLit, gloss: 0.54, rim: 1.12 });
    // knee guard with a raised point
    const wKnee = mixS(w1(bT), w1(bS), 0.55);
    plate(mb, vadd(knee, [0.072, 0.0, s * 0.004]), axesFromNormal(vnorm([0.95, 0.16, s * 0.10])), 0.112, 0.165, 0.046, 0.020, wKnee, { color: plateC, gloss: 0.64, rim: 1.25 });
    plate(mb, vadd(knee, [0.104, -0.038, s * 0.012]), axesFromNormal(vnorm([0.80, -0.56, s * 0.16])), 0.070, 0.10, 0.030, 0.012, mixS(w1(bT), w1(bS), 0.45), { color: plateHi, gloss: 0.68, rim: 1.3 });
    // shin guard
    plate(mb, vadd(vmix(knee, foot, 0.32), [0.056, 0, s * 0.004]), axesFromNormal(vnorm([0.96, 0.10, s * 0.05])), 0.080, 0.21, 0.030, 0.013, wLeg(0.66), { color: plateC, gloss: 0.62, rim: 1.2 });

    // glowing seams down the leg
    const lAt = (u: number) => u <= uK ? lerp(0.094, 0.072, smoothstep(0.05, uK, u)) : lerp(0.080, 0.056, smoothstep(uK, 0.9, u));
    for (const [ua, ub] of [[0.08, 0.42], [0.58, 0.84]] as [number, number][]) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= 4; k++) { const u = lerp(ua, ub, k / 4); pts.push(limbPoint(chain, u, lAt(u), lAt(u) * 1.05, Math.PI / 2, 0.004)); }
      sweepPath(mb, pts, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.006 }), w: (u) => wLeg(lerp(ua, ub, u)), mat: () => ({ color: violetE, matId: 1, emis: violetE, ek: 0.55 }) });
    }

    // ---------- slim pointed boot ----------
    const fx = foot[0], fz = foot[2];
    const bootTop = vmix(knee, foot, 0.80);
    const ankle: Vec3 = [fx - 0.004, 0.118, fz];
    sweepPath(mb, [bootTop, vmix(bootTop, ankle, 0.5), ankle], {
      segs: 16, side: [0, 0, 1], capStart: true,
      prof: (u) => ({ rx: lerp(0.058, 0.072, smoothstep(0, 0.35, u)) - 0.01 * smoothstep(0.6, 1, u), rz: lerp(0.064, 0.080, smoothstep(0, 0.35, u)) - 0.012 * smoothstep(0.6, 1, u), mat: { color: bootC, gloss: 0.70, rim: 1.15, ao: 0.88 + 0.12 * u, seed: 0.6 } }),
      w: (u) => mixS(w1(bS), w1(bF), smoothstep(0.22, 0.9, u)),
    });
    // boot cuff band
    sweepPath(mb, [vadd(bootTop, vmul(vnorm(vsub(bootTop, ankle)), -0.005)), vmix(bootTop, ankle, 0.17)], {
      segs: 16, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: () => ({ rx: 0.074, rz: 0.082, pow: 2.6, mat: { color: plateC, gloss: 0.64, rim: 1.2, seed: 0.3 } }),
      w: () => w1(bS),
    });
    // foot body: heel to pointed toe
    const fp: Vec3[] = [
      [fx - 0.088, 0.092, fz], [fx - 0.062, 0.086, fz], [fx + 0.018, 0.080, fz], [fx + 0.108, 0.070, fz],
      [fx + 0.198, 0.057, fz], [fx + 0.282, 0.042, fz], [fx + 0.348, 0.028, fz],
    ];
    const frx = [0.050, 0.060, 0.062, 0.058, 0.048, 0.032, 0.012];
    const frz = [0.070, 0.080, 0.078, 0.066, 0.050, 0.032, 0.012];
    sweepPath(mb, fp, {
      segs: 14, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u, i) => ({ rx: frx[i], rz: frz[i], pow: 2.3, mat: { color: bootC, gloss: 0.74, rim: 1.15, ao: 0.86 + 0.14 * Math.min(1, i / 2), seed: 0.62 } }),
      w: () => w1(bF),
    });
    // sole and slim ankle guard / heel counter
    const sp2: Vec3[] = [[fx - 0.080, 0.014, fz], [fx + 0.02, 0.012, fz], [fx + 0.14, 0.012, fz], [fx + 0.24, 0.014, fz], [fx + 0.322, 0.018, fz]];
    sweepPath(mb, sp2, {
      segs: 10, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u, i) => ({ rx: [0.052, 0.060, 0.058, 0.044, 0.020][i], rz: [0.011, 0.011, 0.011, 0.010, 0.008][i], pow: 4.5, mat: { color: cloth, gloss: 0.35, rim: 0.7, ao: 0.75 } }),
      w: () => w1(bF),
    });
    plate(mb, [fx + 0.058, 0.155, fz], axesFromNormal([0.92, 0.38, 0]), 0.086, 0.15, 0.028, 0.012, mixS(w1(bS), w1(bF), 0.35), { color: plateC, gloss: 0.62, rim: 1.2 });
    plate(mb, [fx - 0.092, 0.120, fz], axesFromNormal([-0.95, 0.30, 0]), 0.086, 0.15, 0.024, 0.010, w1(bF), { color: plateC, gloss: 0.6, rim: 1.1 });
  }

  // ================= NECK / HEAD =================
  {
    const npts: Vec3[] = [vsub(nk, vmul(up, 0.03)), vadd(nk, vmul(up, 0.035)), vadd(hd, [0, -0.095, 0])];
    sweepPath(mb, npts, {
      segs: 14, capStart: true, capEnd: true, side: [0, 0, 1],
      prof: (u) => ({ rx: lerp(0.062, 0.052, u), rz: lerp(0.058, 0.050, u), pow: 2.3, mat: { color: cloth, gloss: 0.3, rim: 0.9, ao: 0.78 + 0.12 * u } }),
      w: (u) => mixS(wN([[BONE.chest, 0.55], [BONE.neck, 0.45]]), wN([[BONE.neck, 0.3], [BONE.head, 0.7]]), u),
    });
  }
  const hc: Vec3 = vadd(hd, [0.012, 0.020, 0]);
  const wHead = w1(BONE.head);
  const thetaForY = (yy: number) => {
    const c = Math.sign(yy) * Math.pow(Math.abs(yy / 0.150), 1 / 0.86);
    return Math.acos(Math.max(-0.998, Math.min(0.998, c)));
  };
  // sculpted skull: brow ridge, eye sockets, nose, cheekbones, jaw and chin shaped into the surface
  const headSurf = (th: number, phi: number): { lp: Vec3; n: Vec3 } => {
    const st = Math.sin(th), ct = Math.cos(th);
    const y = Math.sign(ct) * Math.pow(Math.abs(ct), 0.86) * 0.150;
    const bx = st * Math.cos(phi) * 0.128, bz = st * Math.sin(phi) * 0.112;
    const fr = smoothstep(0.10, 0.72, Math.cos(phi));
    const az = Math.abs(bz);
    const sg = Math.sign(bz) || 1;
    let dx = -0.012 * fr * gauss(y, 0.0, 0.08);
    dx += 0.020 * gauss(y, 0.048, 0.022) * gauss(az, 0.058, 0.052) * fr; // brow ridge
    dx -= 0.024 * gauss(y, 0.014, 0.022) * gauss(az, 0.052, 0.026) * fr; // eye sockets
    dx += 0.011 * gauss(y, -0.026, 0.028) * gauss(az, 0.082, 0.030) * fr; // cheekbones
    let dz = sg * 0.006 * gauss(y, -0.030, 0.030) * gauss(az, 0.090, 0.030) * fr;
    dx -= 0.007 * gauss(y, -0.068, 0.020) * gauss(az, 0.068, 0.022) * fr; // cheek hollow
    dx += 0.034 * gauss(az, 0.0, 0.018) * (0.72 * gauss(y, 0.024, 0.048) + 0.52 * gauss(y, -0.024, 0.024)) * fr; // nose bridge
    dx += 0.014 * gauss(y, -0.030, 0.014) * gauss(az, 0.0, 0.016) * fr; // nose tip
    dx += 0.008 * gauss(y, -0.036, 0.012) * gauss(az, 0.022, 0.012) * fr; // nostril wings
    dx += 0.020 * gauss(y, -0.118, 0.026) * gauss(az, 0.0, 0.036) * fr; // chin
    dz += sg * 0.016 * gauss(y, -0.070, 0.045) * smoothstep(0.15, 0.65, Math.abs(Math.sin(phi))) * (y < 0 ? 1 : 0);
    const lp: Vec3 = [bx + dx, y, bz + dz];
    const n = vnorm([lp[0] / 0.128, lp[1] / 0.150, lp[2] / 0.112]);
    return { lp, n };
  };
  gridSurface(mb, 22, 28, true, (r, c) => {
    const th = (0.05 + 0.92 * (r / 21)) * Math.PI;
    const phi = (c / 28) * TAU;
    const { lp } = headSurf(th, phi);
    const y = lp[1], az = Math.abs(lp[2]);
    const faceAO = 0.82 + 0.18 * smoothstep(0.10, -0.05, y);
    const eyeAO = 1 - 0.22 * gauss(y, 0.014, 0.024) * gauss(az, 0.052, 0.032);
    return { p: vadd(hc, lp), w: wHead, mat: { color: skinC, gloss: 0.24, rim: 1.15, ao: faceAO * eyeAO, seed: 0.8 } };
  });

  // cloth mask over nose and lower face: its own shell with thickness and fold ripples
  gridSurface(mb, 8, 20, false, (r, c) => {
    const v = r / 7, u = c / 19;
    const phi = lerp(-1.02, 1.02, u);
    const zEdge = Math.sin(0.58 * Math.PI) * Math.sin(phi) * 0.112;
    const yEdge = -0.038 + 0.060 * Math.exp(-Math.pow(zEdge / 0.036, 2));
    const thTop = thetaForY(yEdge);
    const th = lerp(Math.PI * 0.935, thTop, v);
    const { lp, n } = headSurf(th, phi);
    const edgeK = Math.min(1, Math.min(u, 1 - u) * 6, Math.min(v, 1 - v) * 5);
    const off = 0.0035 + 0.0095 * smoothstep(0, 1, edgeK) + 0.0028 * Math.sin(lp[1] * 95 + lp[2] * 55) * v;
    const pnt = vadd(hc, vadd(lp, vmul(n, off)));
    const ao = 0.78 + 0.22 * smoothstep(0, 0.3, v) - 0.10 * Math.max(0, Math.sin(lp[1] * 95 + lp[2] * 55)) * v;
    return { p: pnt, w: wHead, mat: { color: maskC, gloss: 0.26, rim: 1.3, ao, seed: 0.82 } };
  }, undefined, true);
  // mask centre seam + glowing cheek vents
  {
    const mp: Vec3[] = [];
    for (let k = 0; k <= 4; k++) {
      const v = k / 4; const phi = 0;
      const yEdge = -0.038 + 0.060;
      const th = lerp(Math.PI * 0.935, thetaForY(yEdge), v);
      const { lp, n } = headSurf(th, phi);
      mp.push(vadd(hc, vadd(lp, vmul(n, 0.0165))));
    }
    sweepPath(mb, mp, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.0045, rz: 0.008 }), w: () => wHead, mat: () => ({ color: cloth, gloss: 0.3, rim: 0.8, ao: 0.8 }) });
    for (const s of [1, -1] as const) {
      const vp: Vec3[] = [];
      for (let k = 0; k <= 2; k++) { const u = 0.72 + k * 0.04; const phi = s * u; const yEdge = -0.038 + 0.060 * Math.exp(-Math.pow((Math.sin(0.58 * Math.PI) * Math.sin(phi) * 0.112) / 0.036, 2)); const { lp, n } = headSurf(lerp(thetaForY(yEdge), Math.PI * 0.90, 0.45), phi); vp.push(vadd(hc, vadd(lp, vmul(n, 0.0175)))); }
      sweepPath(mb, vp, { segs: 5, capStart: true, capEnd: true, prof: () => ({ rx: 0.0045 }), w: () => wHead, mat: () => ({ color: violetHi, matId: 1, emis: violetHi, ek: 1.2 }) });
    }
  }
  // eyes: sclera + pupil set into the sockets, plus angled brows and ears
  for (const s of [1, -1] as const) {
    blob(mb, vadd(hc, [0.091, 0.014, s * 0.050]), [0.0145, 0.0115, 0.018], wHead, { color: eyeW, gloss: 0.1, rim: 0.2, ao: 0.6, hero: false }, 12, 6);
    blob(mb, vadd(hc, [0.104, 0.013, s * 0.049]), [0.0058, 0.009, 0.009], wHead, { color: eyeP, gloss: 0.1, rim: 0.1, ao: 0.6, hero: false }, 10, 5);
    const bp: Vec3[] = [];
    for (const ph of [0.18, 0.44, 0.72] as const) { const q = headSurf(1.215, s * ph); bp.push(vadd(hc, vadd(q.lp, vmul(q.n, 0.004)))); }
    sweepPath(mb, bp, { segs: 6, capStart: true, capEnd: true, prof: (u) => ({ rx: lerp(0.0065, 0.004, u), rz: 0.0075, pow: 2.6 }), w: () => wHead, mat: () => ({ color: cloth, gloss: 0.3, rim: 0.7, ao: 0.78 }) });
    // ear
    blob(mb, vadd(hc, [-0.014, -0.006, s * 0.108]), [0.021, 0.034, 0.012], wHead, { color: skinShade, gloss: 0.22, rim: 0.6, ao: 0.68, seed: 0.8 }, 10, 6);
  }

  // ================= HOOD (single draped volume with face opening, rolled rim and peak) =================
  const hoodW = (y: number): Skin => {
    const a = smoothstep(-0.20, -0.06, y);
    const b = smoothstep(-0.08, 0.06, y);
    return wN([[BONE.chest, 1 - a], [BONE.neck, a * (1 - b)], [BONE.head, a * b]]);
  };
  type HR = { y: number; cx: number; rx: number; rz: number };
  const hoodRings: HR[] = [
    { y: -0.185, cx: -0.075, rx: 0.122, rz: 0.130 },
    { y: -0.130, cx: -0.065, rx: 0.136, rz: 0.144 },
    { y: -0.075, cx: -0.058, rx: 0.143, rz: 0.151 },
    { y: -0.015, cx: -0.052, rx: 0.146, rz: 0.157 },
    { y: 0.045, cx: -0.050, rx: 0.146, rz: 0.160 },
    { y: 0.100, cx: -0.052, rx: 0.138, rz: 0.156 },
    { y: 0.148, cx: -0.058, rx: 0.120, rz: 0.147 },
    { y: 0.186, cx: -0.072, rx: 0.094, rz: 0.131 },
    { y: 0.216, cx: -0.100, rx: 0.064, rz: 0.106 },
    { y: 0.240, cx: -0.150, rx: 0.036, rz: 0.072 },
    { y: 0.262, cx: -0.225, rx: 0.015, rz: 0.036 },
    { y: 0.280, cx: -0.300, rx: 0.0, rz: 0.0 },
  ];
  const hoodFaceW = [0, 0, 0.40, 0.68, 0.84, 0.80, 0.56, 0, 0, 0, 0, 0];
  const HOOD_SEGS = 36;
  const hoodSkip = (r: number, j: number) => {
    const w = Math.max(hoodFaceW[r], hoodFaceW[r + 1]);
    if (w <= 0) return false;
    const am = ((j + 0.5) / HOOD_SEGS) * TAU;
    return Math.abs(wrapA(am)) < w;
  };
  const hoodRing = (hh: HR, ri: number, scale: number, inner: boolean) => ({
    c: [hd[0] + hh.cx, hd[1] + hh.y, hd[2]] as Vec3, right: RZ, fwd: [1, 0, 0] as Vec3,
    rx: hh.rx * scale, rz: hh.rz * scale, pow: 2.15,
    w: hoodW(hh.y),
    mat: inner
      ? { color: clothIn, gloss: 0.2, rim: 0.5, ao: 0.44, seed: 0.9 }
      : { color: vmix(suitLit, plateC, ri >= 7 ? 0.4 : 0.1), gloss: 0.44, rim: 1.26, ao: ri <= 1 ? 0.78 : 0.95, seed: 0.18 },
  });
  loft(mb, hoodRings.map((hh, ri) => hoodRing(hh, ri, 1, false)), HOOD_SEGS, false, false, { skipCol: hoodSkip, flip: true });
  loft(mb, hoodRings.slice(1, 8).map((hh, ri) => hoodRing(hh, ri + 1, 0.925, true)), HOOD_SEGS, false, false, { skipCol: (r, j) => hoodSkip(r + 1, j), flip: false });
  // rolled rim around the face opening
  {
    const rimPts: Vec3[] = [];
    const N = 40;
    for (let k = 0; k <= N; k++) {
      const ph = (k / N) * TAU;
      const s = Math.sin(ph), c = Math.cos(ph);
      rimPts.push([
        hd[0] + 0.084 + 0.042 * Math.max(s, 0) - 0.024 * Math.max(-s, 0) - 0.016 * c * c,
        hd[1] + 0.022 + 0.118 * s,
        hd[2] + 0.112 * c,
      ]);
    }
    sweepPath(mb, rimPts, {
      segs: 10, side: [0, 0, 1], capStart: false, capEnd: false,
      prof: (u) => ({ rx: 0.011, rz: 0.016, pow: 2.2, mat: { color: suitLit, gloss: 0.28, rim: 0.95, ao: 0.86, seed: 0.2 } }),
      w: (u) => { const ph = u * TAU; return hoodW(0.022 + 0.118 * Math.sin(ph)); },
    });
  }
  // raised seam along the hood crown to the peak
  {
    const sp3: Vec3[] = [
      [hd[0] - 0.036, hd[1] + 0.150, hd[2]], [hd[0] - 0.058, hd[1] + 0.205, hd[2]],
      [hd[0] - 0.105, hd[1] + 0.250, hd[2]], [hd[0] - 0.190, hd[1] + 0.284, hd[2]], [hd[0] - 0.285, hd[1] + 0.305, hd[2]],
    ];
    sweepPath(mb, sp3, { segs: 6, capStart: true, capEnd: true, side: [0, 0, 1], prof: (u) => ({ rx: 0.014 - 0.008 * u, rz: 0.010 }), w: (u) => hoodW(0.15 + u * 0.15), mat: () => ({ color: plateC, gloss: 0.5, rim: 1.25, ao: 0.92, seed: 0.2 }) });
  }

  // ================= SCARF WRAP + KNOT + 4 TAILS =================
  {
    const N = 18;
    const pts: Vec3[] = [];
    for (let k = 0; k <= N; k++) {
      const ph = (k / N) * TAU;
      pts.push([nk[0] - 0.014 + Math.cos(ph) * 0.104, nk[1] + 0.018 - 0.020 * Math.cos(ph) + 0.012 * Math.cos(ph * 2), Math.sin(ph) * 0.118]);
    }
    const wScarf = wN([[BONE.chest, 0.35], [BONE.neck, 0.65]]);
    sweepPath(mb, pts, {
      segs: 12, side: [0, 0, 1], capStart: false, capEnd: false,
      prof: (u) => ({ rx: 0.040, rz: 0.044, pow: 2.3, mat: (a: number) => ({ color: vmix([0.12, 0.038, 0.30], [0.23, 0.075, 0.54], 0.5 + 0.5 * Math.sin(a * 2 + u * 6)), gloss: 0.36, rim: 1.35, ao: 0.84 + 0.14 * Math.cos(a), emis: [0.08, 0.02, 0.22], ek: 0.22, seed: 0.5 }) }),
      w: () => wScarf, mat: () => ({ color: [0.065, 0.020, 0.17], gloss: 0.36 }),
    });
    blob(mb, [nk[0] - 0.058, nk[1] + 0.038, nk[2] - 0.010], [0.044, 0.038, 0.060], wScarf, { color: [0.15, 0.048, 0.36], gloss: 0.36, rim: 1.35, ao: 0.84, emis: [0.08, 0.02, 0.22], ek: 0.22, seed: 0.5 }, 12, 7);
  }
  // four layered pointed cloth tails, skinned to their own bone chains
  for (let i = 0; i < 4; i++) {
    const d = ROOK_TAILS[i];
    const path = rookTailRestPath(i);
    const N = 13;
    const pts: Vec3[] = [];
    for (let k = 0; k < N; k++) {
      const s = k / (N - 1);
      const f = s * 4; // piecewise path along the 4 rest segments
      const a = path[Math.min(4, Math.floor(f))], b = path[Math.min(4, Math.floor(f) + 1)];
      pts.push(vmix(a, b, f - Math.floor(f)));
    }
    const tw = (s: number): Skin => {
      const f = clamp01(s) * 4;
      const k = Math.min(3, Math.floor(f)); const t = f - k;
      const base = TAIL_BONES + i * 4;
      if (t < 0.32 && k > 0) { const a = 0.5 * (1 - t / 0.32); return w2(base + k, 1 - a, base + k - 1, a); }
      if (t > 0.68 && k < 3) { const a = 0.5 * ((t - 0.68) / 0.32); return w2(base + k, 1 - a, base + k + 1, a); }
      return w1(base + k);
    };
    sweepPath(mb, pts, {
      segs: 8, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u) => {
        const shape = 0.08 + 0.16 * (1 - u) + 0.98 * Math.sin(Math.min(1, u * 1.03) * Math.PI);
        const hw = d.hw * shape;
        const th = d.th * (0.35 + 0.65 * Math.sin(Math.min(1, u * 1.05) * Math.PI)) + 0.003;
        const c0: Vec3 = [0.060, 0.017, 0.18], c1: Vec3 = [0.105, 0.032, 0.27], c2: Vec3 = [0.078, 0.022, 0.21];
        const cc = u < 0.45 ? vmix(c0, c1, u / 0.45) : vmix(c1, c2, (u - 0.45) / 0.55);
        return {
          rx: hw, rz: th, pow: 4.2, twist: 0.62 + i * 0.10,
          mat: (a: number) => {
            const under = Math.cos(a) > 0 ? 1.0 : 0.58;
            return { color: vmix(cc, cc, (0.9 + 0.1 * Math.sin(a * 3 + u * 9)) * under), gloss: 0.36, rim: 0.8, ao: 0.82 + 0.18 * u, emis: [0.05, 0.015, 0.14], ek: 0.05, seed: 0.5 };
          },
        };
      },
      w: (u) => tw(u),
    });
  }

  void F; void NECK;
  return mb.finish();
}
