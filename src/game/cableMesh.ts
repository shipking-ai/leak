// CABLE — stocky storm brawler sculpted as one skinned mesh.
// Boxy cropped work jacket with an open front, hoodie core, drop hood, pockets, real strip seams
// and reflective bars, puffy sleeves, finger gloves, cargo pants, chunky lugged boots, a helical
// cable coil with plug, plus a broad sculpted head with layered swept hair strands.
import { Vec3, lerp, clamp01, smoothstep, TAU } from '../engine/math';
import { SkinData } from '../engine/renderer';
import {
  MB, MatOpts, Skin, w1, w2, wN, mixS, limbW, loft, sweepChain, sweepPath, plate, rod, gridSurface,
  axesFromNormal, chainFrame, limbPoint, ringPoint, gauss, Prof, blob, Ring, vlen,
  vadd, vsub, vmul, vdot, vcross, vnorm, vmix, vdist,
} from './meshkit';
import { BONE, restJoints } from './skinRig';

export function buildCableMesh(): SkinData {
  const J = restJoints(1);
  const RIM: Vec3 = [0.24, 0.44, 1.12];
  const mb = new MB(RIM);

  // palette: orange nylon jacket, matte grey hoodie, dark red cargo, black pads, steel, leather
  const orange: Vec3 = [0.88, 0.140, 0.024];
  const orangeDark: Vec3 = [0.48, 0.072, 0.014];
  const orangeHi: Vec3 = [0.98, 0.180, 0.038];
  const lining: Vec3 = [0.22, 0.034, 0.007];
  const hoodie: Vec3 = [0.095, 0.102, 0.142];
  const hoodieDark: Vec3 = [0.060, 0.065, 0.096];
  const pants: Vec3 = [0.072, 0.020, 0.026];
  const pantsDark: Vec3 = [0.046, 0.014, 0.020];
  const pad: Vec3 = [0.028, 0.032, 0.050];
  const steel: Vec3 = [0.062, 0.074, 0.104];
  const boots: Vec3 = [0.036, 0.040, 0.064];
  const sole: Vec3 = [0.013, 0.015, 0.024];
  const glove: Vec3 = [0.046, 0.050, 0.078];
  const skinC: Vec3 = [0.54, 0.31, 0.21];
  const skinShade: Vec3 = [0.30, 0.16, 0.115];
  const lipC: Vec3 = [0.20, 0.085, 0.070];
  const hairC: Vec3 = [0.030, 0.033, 0.058];
  const eyeW: Vec3 = [0.70, 0.72, 0.78];
  const eyeP: Vec3 = [0.025, 0.03, 0.06];
  const stripe: Vec3 = [0.80, 0.84, 0.90];
  const stripeGlow: Vec3 = [0.10, 0.11, 0.13];

  const p = J.pelvis, ch = J.chest, nk = J.neck, hd = J.head;
  const up = vnorm(vsub(nk, p));
  const tfwd: Vec3 = vnorm([up[1], -up[0], 0]);
  const RZ: Vec3 = [0, 0, 1];
  const torsoPt = (t: number): Vec3 => vmix(p, nk, t);
  const wrapA = (a: number) => { let w = (a + Math.PI) % TAU; if (w < 0) w += TAU; return w - Math.PI; };
  const torsoW = (t: number): Skin => {
    const a = smoothstep(-0.02, 0.24, t);
    const b = smoothstep(0.56, 0.82, t);
    const c = smoothstep(0.94, 1.04, t);
    return wN([[BONE.pelvis, 1 - a], [BONE.spine, a * (1 - b)], [BONE.chest, a * b * (1 - c)], [BONE.neck, a * b * c]]);
  };

  // ================= HOODIE CORE (torso volume) =================
  type TR = { t: number; rx: number; rz: number; front?: number; back?: number; ao?: number; fold?: number; trap?: number };
  const hoodieProf: TR[] = [
    { t: -0.16, rx: 0.136, rz: 0.122, ao: 0.55 },
    { t: -0.08, rx: 0.180, rz: 0.146, ao: 0.78 },
    { t: 0.00, rx: 0.190, rz: 0.154, ao: 0.88 },
    { t: 0.10, rx: 0.186, rz: 0.152, ao: 0.90 },
    { t: 0.22, rx: 0.182, rz: 0.148, ao: 0.88, fold: 0.012 },
    { t: 0.36, rx: 0.190, rz: 0.154, ao: 0.90, fold: 0.014 },
    { t: 0.50, rx: 0.208, rz: 0.164, ao: 0.96, fold: 0.012 },
    { t: 0.64, rx: 0.224, rz: 0.172, ao: 1.0, fold: 0.010 },
    { t: 0.76, rx: 0.234, rz: 0.174, front: 1.05, back: 0.98, ao: 1.0 },
    { t: 0.84, rx: 0.232, rz: 0.166, ao: 0.98, trap: 0.6 },
    { t: 0.91, rx: 0.196, rz: 0.144, ao: 0.94, trap: 1.0 },
    { t: 0.975, rx: 0.126, rz: 0.108, ao: 0.88, trap: 0.5 },
    { t: 1.03, rx: 0.088, rz: 0.084, ao: 0.80 },
  ];
  loft(mb, hoodieProf.map((r, ri) => ({
    c: torsoPt(r.t), right: RZ, fwd: tfwd, rx: r.rx, rz: r.rz, pow: 2.7, front: r.front, back: r.back,
    mod: (a: number) => {
      let m = 1 + (r.trap ?? 0) * 0.24 * Math.pow(Math.abs(Math.sin(a)), 2.4);
      if (r.fold) m += r.fold * Math.sin(a * 5 + ri * 1.6) * (0.55 + 0.45 * Math.sin(a * 2 + 0.5));
      if (r.t > 0.44 && r.t < 0.86) m -= 0.022 * Math.exp(-Math.pow(wrapA(a) / 0.17, 2));
      return m;
    },
    w: torsoW(r.t),
    mat: { color: hoodie, gloss: 0.16, rim: 0.95, ao: r.ao ?? 1, seed: 0.12 },
  })), 26, false, false, { flip: true });

  // ================= CROPPED BOXY WORK JACKET (open front, real thickness) =================
  type JR = { t: number; rx: number; rz: number; front?: number; back?: number; fold?: number; trap?: number; ao?: number; hem?: boolean };
  const jkRows: JR[] = [
    { t: 0.190, rx: 0.212, rz: 0.180, ao: 0.84, hem: true },
    { t: 0.212, rx: 0.224, rz: 0.190, ao: 0.88, hem: true },
    { t: 0.270, rx: 0.223, rz: 0.188, ao: 0.90, fold: 0.012 },
    { t: 0.360, rx: 0.222, rz: 0.188, ao: 0.96, fold: 0.016 },
    { t: 0.460, rx: 0.228, rz: 0.192, ao: 1.0, fold: 0.016 },
    { t: 0.560, rx: 0.240, rz: 0.198, ao: 1.0, fold: 0.014 },
    { t: 0.650, rx: 0.252, rz: 0.204, front: 1.03, ao: 1.0, fold: 0.010 },
    { t: 0.730, rx: 0.262, rz: 0.206, front: 1.04, ao: 1.0, trap: 0.15 },
    { t: 0.800, rx: 0.264, rz: 0.202, ao: 1.0, trap: 0.35 },
    { t: 0.860, rx: 0.248, rz: 0.188, ao: 0.98, trap: 0.7 },
    { t: 0.910, rx: 0.210, rz: 0.166, ao: 0.95, trap: 1.0 },
    { t: 0.945, rx: 0.154, rz: 0.140, ao: 0.9, trap: 0.6 },
  ];
  const JS = 36;
  const OPEN_COLS = new Set([0, 1, 34, 35]);
  const jkRing = (r: JR, ri: number, scale: number, inner: boolean): Ring => ({
    c: torsoPt(r.t), right: RZ, fwd: tfwd, rx: r.rx * scale, rz: r.rz * scale, pow: 3.3, front: r.front, back: r.back,
    mod: (a: number) => {
      let m = 1 + (r.trap ?? 0) * 0.22 * Math.pow(Math.abs(Math.sin(a)), 2.4);
      if (r.fold) m += r.fold * Math.sin(a * 5 + ri * 1.7) * (0.55 + 0.45 * Math.sin(a * 2 + 0.4));
      if (r.t > 0.28 && r.t < 0.50) m += 0.010 * Math.exp(-Math.pow((wrapA(a) - 0.9) / 0.35, 2)) + 0.010 * Math.exp(-Math.pow((wrapA(a) + 0.9) / 0.35, 2));
      return m;
    },
    w: torsoW(r.t),
    mat: inner
      ? { color: lining, gloss: 0.25, rim: 0.5, ao: 0.5, seed: 0.2 }
      : r.hem
        ? { color: orangeDark, gloss: 0.44, rim: 1.15, ao: r.ao ?? 1, seed: 0.2 }
        : { color: orange, gloss: 0.42, rim: 1.25, ao: r.ao ?? 1, seed: 0.2 },
  });
  const jkSkip = (r: number, j: number) => OPEN_COLS.has(j);
  const rowsO = loft(mb, jkRows.map((r, ri) => jkRing(r, ri, 1, false)), JS, false, false, { skipCol: jkSkip, flip: true });
  const rowsI = loft(mb, jkRows.map((r, ri) => jkRing(r, ri, 0.925, true)), JS, false, false, { skipCol: jkSkip, flip: false });
  // cut edge thickness along the open front
  for (const col of [2, 34]) {
    for (let r = 0; r < rowsO.length - 1; r++) {
      mb.quad(rowsO[r][col], rowsO[r + 1][col], rowsI[r + 1][col], rowsI[r][col]);
    }
  }
  // close hem and neckline edges
  for (let j = 0; j < JS; j++) {
    const j2 = (j + 1) % JS;
    if (!OPEN_COLS.has(j) && !OPEN_COLS.has(j2)) {
      mb.quad(rowsO[0][j], rowsO[0][j2], rowsI[0][j2], rowsI[0][j]);
      mb.quad(rowsO[rowsO.length - 1][j], rowsO[rowsO.length - 1][j2], rowsI[rowsI.length - 1][j2], rowsI[rowsI.length - 1][j]);
    }
  }
  // jacket surface sampler (for pockets, seams, reflective bars)
  const jktPt = (t: number, a: number, lift = 0): { p: Vec3; n: Vec3 } => {
    let i = 0;
    while (i < jkRows.length - 2 && t > jkRows[i + 1].t) i++;
    const A = jkRows[i], B = jkRows[i + 1];
    const u = clamp01((t - A.t) / Math.max(1e-5, B.t - A.t));
    const rg: Ring = {
      c: torsoPt(t), right: RZ, fwd: tfwd, rx: lerp(A.rx, B.rx, u) + lift, rz: lerp(A.rz, B.rz, u) + lift, pow: 3.3,
      front: lerp(A.front ?? 1, B.front ?? 1, u), back: lerp(A.back ?? 1, B.back ?? 1, u), w: w1(0), mat: { color: orange, gloss: 0.4 },
    };
    const pnt = ringPoint(rg, a);
    const n = vnorm(vadd(vmul(tfwd, Math.cos(a) / Math.max(0.1, rg.rz)), vmul(RZ, Math.sin(a) / Math.max(0.1, rg.rx))));
    return { p: pnt, n };
  };

  // jacket collar: thick rolled band around the sides and back of the neck, flaring open at the front
  {
    const cp: Vec3[] = [
      [ch[0] + 0.125, ch[1] + 0.115, 0.150], [ch[0] + 0.050, ch[1] + 0.180, 0.215], [ch[0] - 0.055, ch[1] + 0.210, 0.155],
      [ch[0] - 0.115, ch[1] + 0.215, 0.0], [ch[0] - 0.055, ch[1] + 0.210, -0.155], [ch[0] + 0.050, ch[1] + 0.180, -0.215], [ch[0] + 0.125, ch[1] + 0.115, -0.150],
    ];
    sweepPath(mb, cp, {
      segs: 12, side: [0, 1, 0], capStart: true, capEnd: true,
      prof: (u) => ({ rx: 0.052, rz: 0.062, pow: 2.5, mat: { color: orangeHi, gloss: 0.42, rim: 1.3, ao: 0.9 + 0.1 * Math.sin(u * Math.PI), seed: 0.22 } }),
      w: (u) => mixS(w1(BONE.chest), w1(BONE.neck), 0.3),
    });
    for (const s of [1, -1] as const) {
      plate(mb, [ch[0] + 0.186, ch[1] + 0.070, s * 0.140], axesFromNormal(vnorm([0.88, 0.28, s * 0.36])), 0.085, 0.150, 0.028, 0.014, w1(BONE.chest), { color: orangeDark, gloss: 0.42, rim: 1.2 });
    }
  }
  // hood down: thick grey roll behind the neck and a soft pouch on the upper back
  {
    const hp: Vec3[] = [
      [ch[0] + 0.010, ch[1] + 0.105, 0.240], [ch[0] - 0.090, ch[1] + 0.140, 0.195], [ch[0] - 0.165, ch[1] + 0.150, 0.0],
      [ch[0] - 0.090, ch[1] + 0.140, -0.195], [ch[0] + 0.010, ch[1] + 0.105, -0.240],
    ];
    sweepPath(mb, hp, {
      segs: 14, side: [0, 1, 0], capStart: true, capEnd: true,
      prof: (u) => ({ rx: 0.072, rz: 0.066, pow: 2.3, mod: (a: number) => 1 + 0.07 * Math.sin(a * 3 + u * 8), mat: { color: hoodie, gloss: 0.16, rim: 1.0, ao: 0.84 + 0.12 * Math.sin(u * Math.PI), seed: 0.14 } }),
      w: () => w1(BONE.chest),
    });
    blob(mb, [ch[0] - 0.205, ch[1] + 0.020, 0.0], [0.080, 0.135, 0.175], w1(BONE.chest), { color: hoodieDark, gloss: 0.15, rim: 0.9, ao: 0.82, seed: 0.14 }, 14, 7);
  }

  // pockets with flaps and snaps
  for (const s of [1, -1] as const) {
    const wC = torsoW(0.64);
    const pk = jktPt(0.64, s * 0.62, 0.002);
    plate(mb, vadd(pk.p, vmul(pk.n, 0.006)), axesFromNormal(pk.n, up), 0.128, 0.145, 0.030, 0.014, wC, { color: orangeDark, gloss: 0.40, rim: 1.15 }, { pow: 3.8 });
    plate(mb, vadd(vadd(pk.p, vmul(pk.n, 0.020)), vmul(up, 0.092)), axesFromNormal(pk.n, up), 0.138, 0.050, 0.034, 0.014, wC, { color: orangeHi, gloss: 0.45, rim: 1.25 }, { pow: 3.8 });
    blob(mb, vadd(vadd(pk.p, vmul(pk.n, 0.040)), vmul(up, 0.078)), [0.014, 0.014, 0.014], wC, { color: steel, gloss: 0.7, rim: 0.9, seed: 0.3 }, 8, 4);
    const wL = torsoW(0.36);
    const pl = jktPt(0.36, s * 0.60, 0.002);
    plate(mb, vadd(pl.p, vmul(pl.n, 0.006)), axesFromNormal(pl.n, up), 0.140, 0.120, 0.030, 0.014, wL, { color: orangeDark, gloss: 0.40, rim: 1.15 }, { pow: 3.8 });
    plate(mb, vadd(vadd(pl.p, vmul(pl.n, 0.020)), vmul(up, 0.080)), axesFromNormal(pl.n, up), 0.150, 0.048, 0.034, 0.014, wL, { color: orangeHi, gloss: 0.45, rim: 1.25 }, { pow: 3.8 });
  }
  // reflective bars: two vertical strips down the back plus a horizontal band (real raised strips)
  {
    const stripM: MatOpts = { color: stripe, gloss: 0.3, rim: 0.9, emis: stripeGlow, ek: 0.38, seed: 0.3 };
    for (const s of [1, -1] as const) {
      const pts: Vec3[] = [];
      for (let k = 0; k <= 6; k++) { const t = lerp(0.335, 0.865, k / 6); pts.push(jktPt(t, Math.PI + s * 0.44, 0.007).p); }
      sweepPath(mb, pts, {
        segs: 8, side: [0, 0, 1], capStart: true, capEnd: true,
        prof: () => ({ rx: 0.021, rz: 0.009, pow: 4, mat: stripM }),
        w: (u) => torsoW(lerp(0.335, 0.865, u)),
      });
    }
    const hp: Vec3[] = [];
    for (let k = 0; k <= 8; k++) { const a = Math.PI + lerp(-0.80, 0.80, k / 8); hp.push(jktPt(0.53, a, 0.009).p); }
    sweepPath(mb, hp, {
      segs: 8, side: [0, 1, 0], capStart: true, capEnd: true,
      prof: () => ({ rx: 0.020, rz: 0.009, pow: 4, mat: stripM }),
      w: () => torsoW(0.53),
    });
  }
  // side seams and open-front placket trim
  for (const s of [1, -1] as const) {
    const pts: Vec3[] = [];
    for (let k = 0; k <= 6; k++) { const t = lerp(0.215, 0.90, k / 6); pts.push(jktPt(t, s * Math.PI / 2, 0.003).p); }
    sweepPath(mb, pts, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.006 }), w: (u) => torsoW(lerp(0.215, 0.90, u)), mat: () => ({ color: orangeDark, gloss: 0.42, rim: 0.8, ao: 0.9 }) });
    const plP: Vec3[] = [];
    for (let k = 0; k <= 6; k++) { const t = lerp(0.20, 0.94, k / 6); plP.push(jktPt(t, s * 0.37, 0.004).p); }
    sweepPath(mb, plP, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.011, rz: 0.008, pow: 3 }), w: (u) => torsoW(lerp(0.20, 0.94, u)), mat: () => ({ color: orangeDark, gloss: 0.44, rim: 0.9, ao: 0.95 }) });
  }

  // ================= ARMS + GLOVES =================
  for (const s of [1, -1] as const) {
    const sh = s > 0 ? J.shoulderL : J.shoulderR;
    const el = s > 0 ? J.elbowL : J.elbowR;
    const ha = s > 0 ? J.handL : J.handR;
    const bU = s > 0 ? BONE.armUL : BONE.armUR, bL = s > 0 ? BONE.armLL : BONE.armLR, bH = s > 0 ? BONE.handL : BONE.handR;
    const chain = [sh, el, ha];
    const L1 = vdist(sh, el), L2 = vdist(el, ha), uE = L1 / (L1 + L2);
    const wArm = (u: number) => {
      let w = limbW(u, bU, bL, uE - 0.085, uE + 0.10);
      w = mixS(w, w1(bH), smoothstep(0.95, 1.04, u));
      return mixS(wN([[BONE.chest, 0.32], [bU, 0.68]]), w, smoothstep(0.0, 0.12, u));
    };
    const foldMod = (a: number, u: number) => 1 + 0.024 * Math.sin(a * 5 + u * 23) * (0.5 + 0.5 * Math.sin(a * 2 + 0.7)) * (u < 0.62 ? 1 : 0.3);
    const pr: Prof[] = [];
    const P = (u: number, rx: number, rz: number, mat: MatOpts, mod?: (a: number, u: number) => number, pow?: number) => pr.push({ u, rx, rz, mat, mod, pow });
    const om = (ao: number): MatOpts => ({ color: orange, gloss: 0.42, rim: 1.25, ao, seed: 0.25 });
    P(0.000, 0.105, 0.100, om(0.80));
    P(0.035, 0.136, 0.128, om(0.95), foldMod);
    P(0.110, 0.134, 0.124, om(1.0), foldMod);
    P(0.220, 0.124, 0.116, om(1.0), foldMod);
    P(0.330, 0.116, 0.110, om(0.98), foldMod);
    P(0.430, 0.110, 0.106, om(0.95), foldMod);
    P(0.460, 0.115, 0.111, { color: stripe, gloss: 0.3, rim: 0.95, emis: stripeGlow, ek: 0.34, seed: 0.3 });
    P(0.500, 0.115, 0.111, { color: stripe, gloss: 0.3, rim: 0.95, emis: stripeGlow, ek: 0.34, seed: 0.3 });
    P(0.515, 0.106, 0.102, om(0.9));
    P(uE, 0.100, 0.098, { color: orangeDark, gloss: 0.42, rim: 1.15, ao: 0.88, seed: 0.25 });
    P(uE + 0.06, 0.096, 0.094, om(0.95));
    P(0.600, 0.092, 0.090, om(0.93));
    P(0.615, 0.103, 0.099, { color: orangeDark, gloss: 0.44, rim: 1.2, ao: 0.94, seed: 0.26 });
    P(0.655, 0.103, 0.099, { color: orangeDark, gloss: 0.44, rim: 1.2, ao: 0.94, seed: 0.26 });
    P(0.670, 0.089, 0.087, { color: pad, gloss: 0.42, rim: 1.05, ao: 0.9, seed: 0.35 });
    P(0.720, 0.091, 0.089, { color: pad, gloss: 0.42, rim: 1.05, ao: 0.95, seed: 0.35 });
    P(0.735, 0.097, 0.095, { color: steel, gloss: 0.58, rim: 1.1, ao: 1, seed: 0.4 });
    P(0.765, 0.097, 0.095, { color: steel, gloss: 0.58, rim: 1.1, ao: 1, seed: 0.4 });
    P(0.780, 0.089, 0.087, { color: pad, gloss: 0.42, rim: 1.05, ao: 0.95, seed: 0.35 });
    P(0.835, 0.095, 0.093, { color: steel, gloss: 0.58, rim: 1.1, ao: 1, seed: 0.4 });
    P(0.865, 0.095, 0.093, { color: steel, gloss: 0.58, rim: 1.1, ao: 1, seed: 0.4 });
    P(0.880, 0.085, 0.083, { color: pad, gloss: 0.42, rim: 1.05, ao: 0.95, seed: 0.35 });
    P(0.950, 0.077, 0.075, { color: glove, gloss: 0.42, rim: 1.1, ao: 0.95, seed: 0.45 });
    P(1.000, 0.069, 0.067, { color: glove, gloss: 0.42, rim: 1.1, ao: 0.95, seed: 0.45 });
    sweepChain(mb, chain, pr, { segs: 20, w: wArm, capStart: true, capEnd: true });

    // sleeve patch + bolt emblem on the left upper arm
    if (s > 0) {
      const f = chainFrame(chain, 0.29);
      const c = vadd(f.c, vmul(f.right, 0.128));
      plate(mb, c, axesFromNormal(f.right, f.t), 0.115, 0.120, 0.020, 0.009, w1(bU), { color: [0.035, 0.040, 0.065], gloss: 0.3, rim: 0.8, ao: 0.95, seed: 0.4 }, { pow: 3.8 });
      const e1 = vadd(c, vmul(f.right, 0.014));
      // small light bolt glyph on the patch: three short bars
      const g = (dt: number, df: number): Vec3 => vadd(e1, vadd(vmul(f.t, dt), vmul(f.fwd, df)));
      const gc: MatOpts = { color: [0.42, 0.45, 0.52], gloss: 0.3, rim: 0.4, ao: 0.95 };
      rod(mb, g(0.034, 0.022), g(0.008, 0.006), 0.0055, w1(bU), gc, 6);
      rod(mb, g(0.008, 0.006), g(0.006, -0.022), 0.0055, w1(bU), gc, 6);
      rod(mb, g(0.006, -0.022), g(-0.028, -0.020), 0.0055, w1(bU), gc, 6);
    }

    // ---------- chunky mechanic glove ----------
    const fH = chainFrame(chain, 0.999);
    const t = fH.t, right = fH.right, fwd = fH.fwd;
    const wHand = (u: number) => mixS(w1(bL), w1(bH), smoothstep(0.0, 0.30, u));
    const gloveM = (ao: number, seed = 0.45): MatOpts => ({ color: glove, gloss: 0.42, rim: 1.15, ao, seed });
    // cuff
    sweepPath(mb, [vadd(ha, vmul(t, -0.034)), vadd(ha, vmul(t, 0.004))], {
      segs: 14, side: right, capStart: false, capEnd: true,
      prof: () => ({ rx: 0.078, rz: 0.072, pow: 2.6, mat: { color: pad, gloss: 0.5, rim: 1.2, ao: 0.95, seed: 0.38 } }),
      w: (u) => wHand(u * 0.2),
    });
    // palm
    const hp: Vec3[] = [vadd(ha, vmul(t, -0.020)), vadd(ha, vmul(t, 0.022)), vadd(ha, vmul(t, 0.066)), vadd(ha, vmul(t, 0.104))];
    sweepPath(mb, hp, {
      segs: 14, capStart: true, capEnd: true, side: right,
      prof: (u, i) => ({ rx: [0.058, 0.074, 0.080, 0.076][i], rz: [0.050, 0.062, 0.067, 0.062][i], pow: 3.0, mat: gloveM([0.84, 0.95, 1, 0.96][i]) }),
      w: (u) => wHand(0.25 + u * 0.35),
    });
    // knuckle guard on the back of the hand
    plate(mb, vadd(ha, vadd(vmul(t, 0.082), vmul(fwd, -0.054))), axesFromNormal(vnorm(vsub(vmul(t, 0.42), vmul(fwd, 0.9))), right), 0.132, 0.088, 0.038, 0.016, w1(bH), { color: pad, gloss: 0.58, rim: 1.25, seed: 0.38 }, { pow: 3.6 });
    // four fingers, curled toward the palm (+fwd)
    const fLen = [0.092, 0.104, 0.097, 0.080];
    for (let k = 0; k < 4; k++) {
      const o = (k - 1.5) * 0.034;
      const L = fLen[k];
      const base = vadd(ha, vadd(vadd(vmul(t, 0.098), vmul(right, o)), vmul(fwd, -0.004)));
      const fp: Vec3[] = [
        base,
        vadd(base, vadd(vmul(t, L * 0.40), vmul(fwd, 0.008))),
        vadd(base, vadd(vmul(t, L * 0.72), vmul(fwd, 0.036))),
        vadd(base, vadd(vmul(t, L * 0.74), vmul(fwd, 0.076))),
      ];
      sweepPath(mb, fp, {
        segs: 9, capStart: true, capEnd: true, side: right,
        prof: (u) => ({ rx: lerp(0.0205, 0.0155, u), rz: lerp(0.0215, 0.016, u), pow: 2.4, mat: gloveM(0.92 + 0.08 * smoothstep(0, 0.4, u), 0.46) }),
        w: () => w1(bH),
      });
      // knuckle pad on each finger
      blob(mb, vadd(base, vadd(vmul(t, L * 0.34), vmul(fwd, 0.004))), [0.019, 0.019, 0.019], w1(bH), { color: pad, gloss: 0.5, rim: 1.15, ao: 0.95, seed: 0.38 }, 8, 4);
    }
    // thumb
    {
      const base = vadd(ha, vadd(vadd(vmul(t, 0.030), vmul(right, -s * 0.064)), vmul(fwd, 0.010)));
      const tp: Vec3[] = [
        base,
        vadd(base, vadd(vsub(vmul(t, 0.046), vmul(right, s * 0.018)), vmul(fwd, 0.022))),
        vadd(base, vadd(vsub(vmul(t, 0.080), vmul(right, s * 0.004)), vmul(fwd, 0.042))),
      ];
      sweepPath(mb, tp, {
        segs: 9, capStart: true, capEnd: true, side: right,
        prof: (u) => ({ rx: lerp(0.026, 0.019, u), rz: lerp(0.026, 0.019, u), pow: 2.4, mat: gloveM(0.95, 0.46) }),
        w: () => w1(bH),
      });
    }
  }

  // ================= CARGO PANTS + KNEE PADS + CHUNKY BOOTS =================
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
    const pm = (ao: number, col = pants, gloss = 0.18): MatOpts => ({ color: col, gloss, rim: 1.12, ao, seed: 0.34 });
    const prof: { u: number; rx: number; rz: number; mat: MatOpts; fold?: number }[] = [
      { u: 0.00, rx: 0.128, rz: 0.132, mat: pm(0.84) },
      { u: 0.06, rx: 0.158, rz: 0.150, mat: pm(0.95), fold: 0.016 },
      { u: 0.16, rx: 0.166, rz: 0.156, mat: pm(1.0), fold: 0.018 },
      { u: 0.28, rx: 0.160, rz: 0.150, mat: pm(1.0), fold: 0.016 },
      { u: 0.38, rx: 0.148, rz: 0.140, mat: pm(0.96), fold: 0.014 },
      { u: uK - 0.15, rx: 0.138, rz: 0.132, mat: pm(0.92, pantsDark) },
      { u: uK - 0.11, rx: 0.136, rz: 0.131, mat: pm(0.95), fold: 0.012 },
      { u: uK - 0.06, rx: 0.128, rz: 0.128, mat: pm(0.9) },
      { u: uK, rx: 0.124, rz: 0.126, mat: pm(0.88, pantsDark) },
      { u: uK + 0.06, rx: 0.130, rz: 0.130, mat: pm(0.94) },
      { u: uK + 0.10, rx: 0.136, rz: 0.134, mat: pm(0.92, pantsDark) },
      { u: uK + 0.14, rx: 0.140, rz: 0.138, mat: pm(0.97), fold: 0.014 },
      { u: 0.70, rx: 0.148, rz: 0.146, mat: pm(1.0), fold: 0.018 },
      { u: 0.79, rx: 0.140, rz: 0.138, mat: pm(0.96), fold: 0.016 },
      { u: 0.85, rx: 0.124, rz: 0.126, mat: pm(0.9, pantsDark) },
      { u: 0.90, rx: 0.106, rz: 0.108, mat: pm(0.84, [0.060, 0.012, 0.016]) },
      { u: 0.97, rx: 0.098, rz: 0.100, mat: pm(0.84, [0.060, 0.012, 0.016]) },
    ];
    sweepChain(mb, chain, prof.map((r) => ({
      u: r.u, rx: r.rx, rz: r.rz, pow: 2.6, mat: r.mat,
      mod: r.fold ? (a: number, u: number) => 1 + r.fold! * Math.sin(a * 5 + u * 19) * (0.55 + 0.45 * Math.sin(a * 2 + 0.8)) : undefined,
    })), { segs: 20, w: wLeg, capStart: true, capEnd: true });

    // big cargo pocket on the outer thigh with a flap
    {
      const wT = wLeg(0.50);
      const c0 = vmix(hip, knee, 0.50);
      const ax = axesFromNormal(vnorm([0.22, 0, s * 0.97]));
      const pc = vadd(c0, [0.012, 0, s * 0.156]);
      plate(mb, pc, ax, 0.158, 0.205, 0.038, 0.016, wT, { color: pantsDark, gloss: 0.18, rim: 1.1, ao: 0.96, seed: 0.34 }, { pow: 3.8 });
      plate(mb, vadd(vadd(pc, vmul(ax.fwd, 0.018)), vmul(ax.up, 0.118)), ax, 0.168, 0.055, 0.042, 0.016, wT, { color: pants, gloss: 0.18, rim: 1.12, ao: 1, seed: 0.34 }, { pow: 3.8 });
      const fp = vmix(hip, knee, 0.30);
      plate(mb, vadd(fp, [0.108, 0, s * 0.070]), axesFromNormal(vnorm([0.85, 0, s * 0.5])), 0.085, 0.16, 0.026, 0.012, wLeg(0.30), { color: pantsDark, gloss: 0.18, rim: 1.05, ao: 0.92, seed: 0.34 });
    }
    // knee pad: soft pad, hard cap, straps are built into the trousers band above
    {
      const wKnee = mixS(w1(bT), w1(bS), 0.55);
      const ka = axesFromNormal(vnorm([0.96, 0.12, s * 0.10]));
      plate(mb, vadd(knee, [0.086, 0.0, s * 0.004]), ka, 0.195, 0.225, 0.070, 0.034, wKnee, { color: pad, gloss: 0.46, rim: 1.25, ao: 0.96, seed: 0.4 }, { pow: 3.0, segs: 16 });
      plate(mb, vadd(vadd(knee, [0.132, 0.0, s * 0.008]), vmul(ka.fwd, 0.022)), ka, 0.125, 0.150, 0.036, 0.020, wKnee, { color: steel, gloss: 0.58, rim: 1.25, ao: 1, seed: 0.42 }, { pow: 3.2, segs: 14 });
      // pad rivets
      for (const dy of [0.085, -0.085]) blob(mb, vadd(knee, [0.122, dy, s * 0.065]), [0.013, 0.013, 0.013], wKnee, { color: steel, gloss: 0.65, rim: 1.0, seed: 0.4 }, 8, 4);
    }

    // ---------- chunky sculpted work boot ----------
    const fx = foot[0], fz = foot[2];
    const shaftTop = vmix(knee, foot, 0.82);
    const ankle: Vec3 = [fx, 0.115, fz];
    sweepPath(mb, [shaftTop, vmix(shaftTop, ankle, 0.52), ankle], {
      segs: 18, side: [0, 0, 1], capStart: true,
      prof: (u) => ({ rx: lerp(0.112, 0.124, u), rz: lerp(0.116, 0.132, u), pow: 2.8, mat: { color: boots, gloss: 0.55, rim: 1.25, ao: 0.86 + 0.14 * u, seed: 0.52 } }),
      w: (u) => mixS(w1(bS), w1(bF), smoothstep(0.25, 0.9, u)),
    });
    // boot collar band
    sweepPath(mb, [vsub(shaftTop, vmul(vnorm(vsub(shaftTop, ankle)), 0.008)), vmix(shaftTop, ankle, 0.15)], {
      segs: 18, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: () => ({ rx: 0.122, rz: 0.128, pow: 2.8, mat: { color: [0.060, 0.068, 0.100], gloss: 0.6, rim: 1.25, ao: 0.95, seed: 0.5 } }),
      w: () => w1(bS),
    });
    // boot body from heel to squared toe
    const bp: Vec3[] = [
      [fx - 0.125, 0.090, fz], [fx - 0.075, 0.092, fz], [fx + 0.020, 0.092, fz], [fx + 0.125, 0.086, fz],
      [fx + 0.215, 0.076, fz], [fx + 0.290, 0.062, fz], [fx + 0.345, 0.048, fz],
    ];
    const brx = [0.082, 0.108, 0.118, 0.116, 0.104, 0.078, 0.040];
    const brz = [0.080, 0.100, 0.102, 0.094, 0.080, 0.060, 0.032];
    sweepPath(mb, bp, {
      segs: 16, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u, i) => ({ rx: brx[i], rz: brz[i], pow: 2.6, mat: { color: boots, gloss: 0.55, rim: 1.25, ao: 0.88 + 0.12 * Math.min(1, i / 2), seed: 0.52 } }),
      w: () => w1(bF),
    });
    // steel toe cap
    const tp: Vec3[] = [[fx + 0.190, 0.078, fz], [fx + 0.270, 0.066, fz], [fx + 0.340, 0.050, fz], [fx + 0.372, 0.040, fz]];
    sweepPath(mb, tp, {
      segs: 16, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u, i) => ({ rx: [0.110, 0.094, 0.062, 0.026][i], rz: [0.086, 0.068, 0.044, 0.020][i], pow: 2.6, mat: { color: steel, gloss: 0.6, rim: 1.3, ao: 0.95, seed: 0.44 } }),
      w: () => w1(bF),
    });
    // thick sole slab with a slightly wider welt
    const sp: Vec3[] = [[fx - 0.135, 0.036, fz], [fx - 0.020, 0.034, fz], [fx + 0.120, 0.033, fz], [fx + 0.260, 0.034, fz], [fx + 0.372, 0.038, fz]];
    sweepPath(mb, sp, {
      segs: 14, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: (u, i) => ({ rx: [0.090, 0.118, 0.124, 0.108, 0.050][i], rz: [0.032, 0.031, 0.031, 0.030, 0.022][i], pow: 4.6, mat: { color: sole, gloss: 0.35, rim: 0.85, ao: 0.78, seed: 0.48 } }),
      w: () => w1(bF),
    });
    // heel guard, tongue and laces
    plate(mb, [fx - 0.116, 0.128, fz], axesFromNormal([-0.95, 0.28, 0]), 0.158, 0.150, 0.036, 0.016, w1(bF), { color: pad, gloss: 0.55, rim: 1.25, ao: 0.95 });
    plate(mb, [fx + 0.100, 0.190, fz], axesFromNormal([0.93, 0.36, 0]), 0.108, 0.190, 0.028, 0.013, mixS(w1(bS), w1(bF), 0.4), { color: pad, gloss: 0.5, rim: 1.2, ao: 0.94 });
    for (let k = 0; k < 3; k++) {
      const yy = 0.150 + k * 0.042;
      const xx = fx + 0.128 - k * 0.016;
      rod(mb, [xx, yy, fz - 0.066], [xx, yy, fz + 0.066], 0.009, mixS(w1(bS), w1(bF), 0.25 + k * 0.2), { color: [0.36, 0.39, 0.46], gloss: 0.55, rim: 0.9, ao: 0.95 }, 6);
    }
    // eyelet studs beside the laces
    for (const zz of [-0.070, 0.070]) for (let k = 0; k < 3; k++) {
      blob(mb, [fx + 0.123 - k * 0.016, 0.150 + k * 0.042, fz + zz], [0.012, 0.012, 0.012], mixS(w1(bS), w1(bF), 0.3), { color: steel, gloss: 0.7, rim: 0.9, seed: 0.4 }, 8, 4);
    }
  }

  // ================= HELICAL CABLE COIL + PLUG (over the left shoulder) =================
  {
    const shL = J.shoulderL;
    const cC: Vec3 = [shL[0] - 0.185, shL[1] + 0.045, shL[2] - 0.335];
    const N = 52;
    const pts: Vec3[] = [];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const ang = Math.PI * 0.55 + t * Math.PI * 2 * 2.65;
      const rad = 0.118 + 0.009 * t;
      pts.push([cC[0] + Math.cos(ang) * rad, cC[1] + Math.sin(ang) * rad, cC[2] + (t - 0.5) * 0.115 + Math.sin(ang * 0.5) * 0.026]);
    }
    const cableM: MatOpts = { color: [0.028, 0.032, 0.054], gloss: 0.58, rim: 0.95, ao: 0.92, seed: 0.56 };
    sweepPath(mb, pts, {
      segs: 8, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: () => ({ rx: 0.022, rz: 0.022, pow: 2.0, mat: cableM }),
      w: () => w1(BONE.chest),
    });
    // lead cable down to the chest plug
    const plugPos: Vec3 = [ch[0] + 0.185, ch[1] - 0.215, 0.235];
    const lead: Vec3[] = [
      [cC[0] - 0.02, cC[1] - 0.150, cC[2]], [ch[0] - 0.200, ch[1] - 0.090, 0.060], [ch[0] - 0.150, ch[1] - 0.270, 0.130],
      [ch[0] + 0.040, ch[1] - 0.300, 0.215], vadd(plugPos, [0, 0.045, 0]),
    ];
    sweepPath(mb, lead, {
      segs: 8, side: [0, 0, 1], capStart: true, capEnd: true,
      prof: () => ({ rx: 0.020, rz: 0.020, mat: { color: [0.026, 0.030, 0.050], gloss: 0.56, rim: 0.92, ao: 0.92, seed: 0.56 } }),
      w: () => w1(BONE.chest),
    });
    // plug body and prongs
    const pax = axesFromNormal(vnorm([0.45, -0.25, 0.86]), up);
    plate(mb, plugPos, pax, 0.078, 0.105, 0.072, 0.018, w1(BONE.chest), { color: steel, gloss: 0.66, rim: 1.3, ao: 0.98, seed: 0.46 }, { pow: 3.4, segs: 12 });
    const pdir = vnorm([0.35, -0.88, 0.22]);
    for (const pr of [-1, 1] as const) {
      const pb = vadd(plugPos, vadd(vmul(pdir, 0.035), vmul(RZ, pr * 0.022)));
      rod(mb, pb, vadd(pb, vmul(pdir, 0.075)), 0.009, w1(BONE.chest), { color: [0.50, 0.52, 0.60], gloss: 0.8, rim: 0.8, ao: 1, seed: 0.46 }, 8);
    }
    // clamps holding the coil loops together
    for (let k = 0; k < 2; k++) {
      plate(mb, [cC[0] - 0.012 + k * 0.02, cC[1] + 0.155 - k * 0.01, cC[2] + (k ? 0.030 : -0.030)], axesFromNormal([-0.2, 0.3, 1]), 0.075, 0.055, 0.090, 0.014, w1(BONE.chest), { color: steel, gloss: 0.58, rim: 1.0, ao: 0.94, seed: 0.44 }, { pow: 3.4 });
    }
    // shoulder strap clamp
    plate(mb, [shL[0] + 0.01, shL[1] + 0.108, shL[2] - 0.02], axesFromNormal([0.05, 0.95, 0.3]), 0.10, 0.15, 0.05, 0.018, wN([[BONE.chest, 0.5], [BONE.armUL, 0.5]]), { color: steel, gloss: 0.64, rim: 1.2, ao: 0.96, seed: 0.44 }, { pow: 3.4 });
  }

  // ================= NECK / HEAD =================
  {
    const npts: Vec3[] = [vsub(nk, vmul(up, 0.035)), vadd(nk, vmul(up, 0.045)), vadd(hd, [0, -0.100, 0])];
    sweepPath(mb, npts, {
      segs: 16, capStart: true, capEnd: true, side: [0, 0, 1],
      prof: (u) => ({ rx: lerp(0.088, 0.070, u), rz: lerp(0.080, 0.066, u), pow: 2.3, mat: { color: skinC, gloss: 0.24, rim: 1.0, ao: 0.7 + 0.2 * u, seed: 0.8 } }),
      w: (u) => mixS(wN([[BONE.chest, 0.55], [BONE.neck, 0.45]]), wN([[BONE.neck, 0.25], [BONE.head, 0.75]]), u),
    });
  }
  const hc: Vec3 = vadd(hd, [0.010, 0.022, 0]);
  const wHead = w1(BONE.head);
  // sculpted broad skull: heavy brow, eye sockets, wide nose, strong cheekbones, square jaw, cleft chin
  const headSurf = (th: number, phi: number): { lp: Vec3; n: Vec3 } => {
    const st = Math.sin(th), ct = Math.cos(th);
    const y = Math.sign(ct) * Math.pow(Math.abs(ct), 0.84) * 0.156;
    const bx = st * Math.cos(phi) * 0.136, bz = st * Math.sin(phi) * 0.134;
    const fr = smoothstep(0.10, 0.70, Math.cos(phi));
    const az = Math.abs(bz);
    const sg = Math.sign(bz) || 1;
    let dx = -0.014 * fr * gauss(y, 0.0, 0.085);
    dx += 0.030 * gauss(y, 0.052, 0.024) * gauss(az, 0.062, 0.058) * fr; // heavy brow
    dx -= 0.026 * gauss(y, 0.016, 0.022) * gauss(az, 0.056, 0.028) * fr; // sockets
    dx += 0.015 * gauss(y, -0.026, 0.030) * gauss(az, 0.090, 0.034) * fr; // cheekbones
    let dz = sg * 0.008 * gauss(y, -0.030, 0.030) * gauss(az, 0.098, 0.032) * fr;
    dx -= 0.008 * gauss(y, -0.070, 0.022) * gauss(az, 0.074, 0.024) * fr; // cheek hollow
    dx += 0.046 * gauss(az, 0.0, 0.022) * (0.72 * gauss(y, 0.026, 0.050) + 0.52 * gauss(y, -0.022, 0.026)) * fr; // nose
    dx += 0.016 * gauss(y, -0.030, 0.015) * gauss(az, 0.0, 0.019) * fr;
    dx += 0.010 * gauss(y, -0.038, 0.013) * gauss(az, 0.026, 0.014) * fr;
    dx += 0.011 * gauss(y, -0.084, 0.014) * gauss(az, 0.0, 0.050) * fr; // lips
    dx -= 0.005 * gauss(y, -0.088, 0.005) * gauss(az, 0.0, 0.044) * fr; // mouth line
    dx += 0.006 * gauss(y, -0.101, 0.010) * gauss(az, 0.0, 0.036) * fr; // lower lip
    const jaw = gauss(y, -0.072, 0.050);
    dz += sg * 0.022 * jaw * smoothstep(0.10, 0.60, Math.abs(Math.sin(phi))) * (y < 0.03 ? 1 : 0);
    dx += 0.012 * gauss(y, -0.112, 0.035) * gauss(az, 0.0, 0.070) * fr * (1 - 0.45 * gauss(az, 0.0, 0.013)); // chin with cleft
    const lp: Vec3 = [bx + dx, y, bz + dz];
    const n = vnorm([lp[0] / 0.136, lp[1] / 0.156, lp[2] / 0.134]);
    return { lp, n };
  };
  gridSurface(mb, 24, 32, true, (r, c) => {
    const th = (0.05 + 0.92 * (r / 23)) * Math.PI;
    const phi = (c / 32) * TAU;
    const { lp } = headSurf(th, phi);
    const y = lp[1], az = Math.abs(lp[2]);
    let ao = 1;
    ao -= 0.46 * gauss(y, 0.016, 0.026) * gauss(az, 0.056, 0.034);   // eye sockets
    ao -= 0.16 * gauss(y, 0.042, 0.020) * gauss(az, 0.060, 0.046);   // under the brow ridge
    ao -= 0.22 * gauss(y, -0.046, 0.015) * gauss(az, 0.0, 0.030);    // under nose
    ao -= 0.20 * gauss(y, -0.128, 0.032) * gauss(az, 0.0, 0.090);    // under chin
    ao -= 0.12 * gauss(y, -0.078, 0.010) * gauss(az, 0.0, 0.046);    // mouth shadow
    ao -= 0.18 * smoothstep(0.075, 0.12, y);                          // hair shadow at the hairline
    ao -= 0.12 * smoothstep(0.10, 0.135, az) * smoothstep(0.07, -0.02, y);
    return { p: vadd(hc, lp), w: wHead, mat: { color: skinC, gloss: 0.24, rim: 0.72, ao: Math.max(0.38, ao), seed: 0.8 } };
  });
  // eyes, lids, brows, ears
  for (const s of [1, -1] as const) {
    blob(mb, vadd(hc, [0.098, 0.016, s * 0.054]), [0.012, 0.0105, 0.017], wHead, { color: eyeW, gloss: 0.1, rim: 0.2, ao: 0.45, hero: false }, 12, 6);
    blob(mb, vadd(hc, [0.109, 0.015, s * 0.053]), [0.0045, 0.008, 0.008], wHead, { color: eyeP, gloss: 0.1, rim: 0.1, ao: 0.45, hero: false }, 10, 5);
    // heavy angled eyebrow following the sculpted brow ridge
    const bp: Vec3[] = [];
    for (const ph of [0.16, 0.42, 0.68, 0.90] as const) {
      const q = headSurf(1.215, s * ph);
      bp.push(vadd(hc, vadd(q.lp, vmul(q.n, 0.002 + 0.002 * (1 - ph)))));
    }
    sweepPath(mb, bp, { segs: 8, capStart: true, capEnd: true, prof: (u) => ({ rx: lerp(0.009, 0.005, u), rz: 0.008, pow: 2.6 }), w: () => wHead, mat: () => ({ color: hairC, gloss: 0.3, rim: 0.35, ao: 0.84, seed: 0.9 }) });
    // upper eyelid fold
    const lp2: Vec3[] = [];
    for (const ph of [0.26, 0.42, 0.58] as const) {
      const q = headSurf(1.36, s * ph);
      lp2.push(vadd(hc, vadd(q.lp, vmul(q.n, 0.001))));
    }
    sweepPath(mb, lp2, { segs: 6, capStart: true, capEnd: true, prof: (u) => ({ rx: lerp(0.003, 0.0035, u), rz: 0.0045 }), w: () => wHead, mat: () => ({ color: skinShade, gloss: 0.22, rim: 0.35, ao: 0.72, hero: false }) });
    // ear + helix rim + concha
    const ec: Vec3 = vadd(hc, [-0.020, -0.004, s * 0.120]);
    blob(mb, ec, [0.021, 0.035, 0.013], wHead, { color: vmix(skinC, skinShade, 0.5), gloss: 0.24, rim: 0.55, ao: 0.66, seed: 0.8 }, 12, 7);
    const rimPts: Vec3[] = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * TAU;
      rimPts.push([ec[0] - 0.004 + Math.cos(a) * 0.019, ec[1] + Math.sin(a) * 0.032, ec[2] + s * (0.007 + 0.003 * Math.max(0, Math.cos(a + 0.8)))]);
    }
    sweepPath(mb, rimPts, { segs: 7, capStart: false, capEnd: false, prof: () => ({ rx: 0.0048, rz: 0.0055, pow: 2.2 }), w: () => wHead, mat: () => ({ color: vmix(skinC, skinShade, 0.25), gloss: 0.26, rim: 0.7, ao: 0.8, seed: 0.8 }) });
    blob(mb, vadd(ec, [0.004, -0.004, s * 0.005]), [0.011, 0.018, 0.006], wHead, { color: skinShade, gloss: 0.2, rim: 0.35, ao: 0.52, seed: 0.8 }, 10, 5);
    // sideburn tuft in front of the ear
    const sb: Vec3[] = [[ec[0] + 0.030, ec[1] + 0.050, s * 0.110], [ec[0] + 0.034, ec[1] + 0.020, s * 0.112], [ec[0] + 0.030, ec[1] - 0.008, s * 0.104]];
    sweepPath(mb, sb, { segs: 6, capStart: true, capEnd: true, side: [1, 0, 0], prof: (u) => ({ rx: lerp(0.018, 0.008, u), rz: lerp(0.012, 0.005, u) }), w: () => wHead, mat: () => ({ color: hairC, gloss: 0.28, rim: 0.35, ao: 0.85, seed: 0.9 }) });
  }
  // mouth line + lower lip highlight
  {
    const mp: Vec3[] = [];
    for (const ph of [-0.34, -0.17, 0, 0.17, 0.34] as const) {
      const q = headSurf(2.10, ph);
      mp.push(vadd(hc, vadd(q.lp, vmul(q.n, 0.003))));
    }
    sweepPath(mb, mp, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.0045, rz: 0.006 }), w: () => wHead, mat: () => ({ color: lipC, gloss: 0.25, rim: 0.6, ao: 0.78, seed: 0.8 }) });
    const lpP: Vec3[] = [];
    for (const ph of [-0.24, 0, 0.24] as const) {
      const q = headSurf(2.165, ph);
      lpP.push(vadd(hc, vadd(q.lp, vmul(q.n, 0.0025))));
    }
    sweepPath(mb, lpP, { segs: 6, capStart: true, capEnd: true, prof: () => ({ rx: 0.006, rz: 0.007 }), w: () => wHead, mat: () => ({ color: [0.50, 0.29, 0.21], gloss: 0.3, rim: 0.8, ao: 0.9, seed: 0.8 }) });
  }

  // ================= MESSY LAYERED HAIR =================
  {
    const hairM = (k: number, gloss = 0.26): MatOpts => ({ color: [hairC[0] * k, hairC[1] * k, hairC[2] * k], gloss, rim: 0.20, ao: 0.86, seed: 0.9 });
    // scalp cap with a hairline boundary
    gridSurface(mb, 14, 26, true, (r, c) => {
      const th = (0.04 + 0.84 * (r / 13)) * Math.PI;
      const phi = (c / 26) * TAU;
      const { lp, n } = headSurf(th, phi);
      const edge = 0.034 + 0.052 * smoothstep(-0.02, 0.090, lp[0]) - 0.160 * smoothstep(0.03, -0.080, lp[0]);
      if (lp[1] < edge) return null;
      const bump = 0.004 * Math.sin(c * 2.3 + r * 1.7) + 0.003 * Math.sin(c * 0.9 - r);
      const lift = 0.010 + bump * smoothstep(0.5, 0.2, r / 11);
      return { p: vadd(hc, vadd(lp, vmul(n, lift))), w: wHead, mat: hairM(1.0, 0.24), seed: 0.9 };
    }, undefined, false);

    const addStrand = (rootTh: number, rootPhi: number, sweep: Vec3, len: number, w0: number, lift: number, tipUp: number, seed: number) => {
      const { lp, n } = headSurf(rootTh, rootPhi);
      const root = vadd(hc, vadd(lp, vmul(n, 0.008)));
      const sw = vnorm(sweep);
      let lat = vcross(n, sw);
      if (vlen(lat) < 0.15) lat = vcross(n, [0, 1, 0]);
      lat = vnorm(lat);
      const c0 = vsub(root, vmul(n, 0.016));
      const c1 = vadd(root, vadd(vmul(n, lift), vmul(sw, len * 0.30)));
      const c2 = vadd(root, vadd(vadd(vmul(n, lift * 0.78), vmul(sw, len * 0.68)), [0, tipUp * len * 0.04, 0]));
      const c3 = vadd(root, vadd(vadd(vmul(n, lift * 0.22), vmul(sw, len)), [0, tipUp * len * 0.14, 0]));
      const pts: Vec3[] = [];
      const NS = 7;
      for (let k = 0; k < NS; k++) {
        const t = k / (NS - 1), it = 1 - t;
        pts.push([
          it * it * it * c0[0] + 3 * it * it * t * c1[0] + 3 * it * t * t * c2[0] + t * t * t * c3[0],
          it * it * it * c0[1] + 3 * it * it * t * c1[1] + 3 * it * t * t * c2[1] + t * t * t * c3[1],
          it * it * it * c0[2] + 3 * it * it * t * c1[2] + 3 * it * t * t * c2[2] + t * t * t * c3[2],
        ]);
      }
      const kCol = 0.72 + 0.34 * (0.5 + 0.5 * Math.sin(seed * 5.3));
      sweepPath(mb, pts, {
        segs: 8, side: lat, capStart: true, capEnd: true,
        prof: (u) => ({ rx: w0 * (1 - 0.88 * Math.pow(u, 1.45)) + 0.003, rz: w0 * 0.46 * (1 - 0.85 * Math.pow(u, 1.3)) + 0.002, pow: 2.3, mat: hairM(kCol + 0.10 * u * u) }),
        w: () => wHead,
      });
    };
    // layering: back and side under-layer, top sweep layer, fringe, crown spikes
    let sd = 0.0;
    // under-layer around back and sides
    for (let k = 0; k < 12; k++) {
      sd += 1.7;
      const phi = lerp(0.95, Math.PI * 2 - 0.95, k / 11);
      const th = 1.10 + 0.22 * Math.sin(k * 1.9);
      const dirZ = phi < Math.PI ? 0.55 : -0.55;
      addStrand(th, phi, [-0.78, 0.02 + 0.06 * Math.sin(k * 2.3), dirZ * 1.15], 0.072 + 0.018 * Math.abs(Math.sin(k * 1.3)), 0.020, 0.012, 0.04, sd);
    }
    // mid layer
    for (let k = 0; k < 12; k++) {
      sd += 1.7;
      const phi = lerp(0.6, Math.PI * 2 - 0.6, k / 11);
      const th = 0.82 + 0.18 * Math.sin(k * 2.1 + 0.5);
      const dirZ = phi < Math.PI ? 0.75 : -0.75;
      addStrand(th, phi, [-0.74, 0.13 + 0.09 * Math.sin(k * 1.7), dirZ], 0.092 + 0.020 * Math.abs(Math.cos(k * 1.1)), 0.023, 0.020, 0.07, sd);
    }
    // top spikes pulled up and back
    for (let k = 0; k < 10; k++) {
      sd += 1.7;
      const phi = lerp(0.35, Math.PI * 2 - 0.35, k / 9);
      const th = 0.42 + 0.30 * Math.abs(Math.sin(k * 1.5 + 0.4));
      const dirZ = phi < Math.PI ? 0.42 : -0.42;
      addStrand(th, phi, [-0.86, 0.23 + 0.10 * Math.sin(k * 2.5), dirZ * 0.75], 0.112 + 0.026 * Math.abs(Math.sin(k * 0.9)), 0.025, 0.028, 0.10, sd);
    }
    // fringe strands over the forehead, swept sideways
    for (let k = 0; k < 6; k++) {
      sd += 1.7;
      const side = k % 2 === 0 ? 1 : -1;
      const phi = side * (0.20 + 0.13 * Math.floor(k / 2));
      addStrand(0.86 + 0.05 * Math.floor(k / 2), phi, [0.26, 0.03 + 0.03 * Math.sin(k), side * 0.94], 0.070 + 0.014 * Math.floor(k / 2), 0.021, 0.012, 0.03, sd);
    }
  }

  return mb.finish();
}
