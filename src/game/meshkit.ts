// Code-only mesh toolkit for the fighters: lofted tubes along paths, sculpted grids,
// bevelled plates and cloth strips. All geometry is generated as one skinned mesh per fighter.
import { Vec3, lerp, clamp01, smoothstep, TAU } from '../engine/math';
import type { SkinData } from '../engine/renderer';

export interface MatOpts {
  color: Vec3; gloss?: number; rim?: number; ao?: number; rimColor?: Vec3;
  emis?: Vec3; ek?: number; seed?: number; matId?: number; hero?: boolean;
}
// Skin weights: parallel bone index / weight lists (up to 4 used per vertex after packing).
export interface Skin { b: number[]; w: number[]; }

export const w1 = (b: number): Skin => ({ b: [b], w: [1] });
export function w2(a: number, wa: number, b: number, wb: number): Skin {
  if (a === b) return w1(a);
  if (wa <= 1e-5) return w1(b);
  if (wb <= 1e-5) return w1(a);
  const s = wa + wb;
  return { b: [a, b], w: [wa / s, wb / s] };
}
export function wN(pairs: [number, number][]): Skin {
  const m = new Map<number, number>();
  for (const [b, w] of pairs) if (w > 1e-5) m.set(b, (m.get(b) ?? 0) + w);
  const b: number[] = [], w: number[] = [];
  let s = 0;
  for (const v of m.values()) s += v;
  if (s <= 0) return w1(0);
  for (const [k, v] of m) if (v / s > 0.012) { b.push(k); w.push(v / s); }
  return { b, w };
}
export function mixS(a: Skin, b: Skin, t: number): Skin {
  if (t <= 0) return a;
  if (t >= 1) return b;
  return wN([
    ...a.b.map((x, i) => [x, a.w[i] * (1 - t)] as [number, number]),
    ...b.b.map((x, i) => [x, b.w[i] * t] as [number, number]),
  ]);
}
export const limbW = (u: number, a: number, b: number, u0 = 0.85, u1 = 1.05): Skin => {
  const t = smoothstep(u0, u1, u);
  return w2(a, 1 - t, b, t);
};

// ---------- small vector helpers ----------
export const vadd = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vsub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vmul = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const vdot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const vcross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const vlen = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const vnorm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const vmix = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const vdist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const cmul = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

// Build an orthonormal frame from an outward normal and an up hint.
export function axesFromNormal(n: Vec3, upHint: Vec3 = [0, 1, 0]): { right: Vec3; up: Vec3; fwd: Vec3 } {
  const fwd = vnorm(n);
  let right = vcross(upHint, fwd);
  if (vlen(right) < 1e-4) right = vcross([0, 0, 1], fwd);
  right = vnorm(right);
  const up = vnorm(vcross(fwd, right));
  return { right, up, fwd };
}

const sgnPow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

// ---------- mesh builder ----------
export class MB {
  pos: number[] = []; ji: number[] = []; jw: number[] = [];
  col: number[] = []; mat: number[] = []; emis: number[] = []; rim: number[] = [];
  idx: number[] = [];
  constructor(public rimColor: Vec3) {}

  add(p: Vec3, s: Skin, m: MatOpts, seed = 0): number {
    const i = this.pos.length / 3;
    this.pos.push(p[0], p[1], p[2]);
    const order = s.b.map((b, k) => [b, s.w[k]] as [number, number]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    let sum = 0;
    for (const o of order) sum += o[1];
    if (sum <= 1e-6) { order.length = 0; order.push([0, 1]); sum = 1; }
    for (let k = 0; k < 4; k++) {
      this.ji.push(order[k] ? order[k][0] : 0);
      this.jw.push(order[k] ? order[k][1] / sum : 0);
    }
    this.col.push(m.color[0], m.color[1], m.color[2], m.ao ?? 1);
    this.mat.push(m.gloss ?? 0.35, m.rim ?? 1, m.matId ?? 0, (m.seed ?? 0) + seed);
    const e = m.emis ?? [0, 0, 0];
    this.emis.push(e[0], e[1], e[2], m.ek ?? (m.emis ? 1 : 0));
    const rc = m.rimColor ?? this.rimColor;
    this.rim.push(rc[0], rc[1], rc[2], m.hero === false ? 0 : 1);
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (a !== b && b !== c && a !== c) this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  // area-weighted smooth vertex normals over every generated surface
  finish(): SkinData {
    const n = this.pos.length / 3;
    const acc = new Float64Array(n * 3);
    const P = this.pos, I = this.idx;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k], b = I[k + 1], c = I[k + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const e1x = P[b * 3] - ax, e1y = P[b * 3 + 1] - ay, e1z = P[b * 3 + 2] - az;
      const e2x = P[c * 3] - ax, e2y = P[c * 3 + 1] - ay, e2z = P[c * 3 + 2] - az;
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
      acc[a * 3] += nx; acc[a * 3 + 1] += ny; acc[a * 3 + 2] += nz;
      acc[b * 3] += nx; acc[b * 3 + 1] += ny; acc[b * 3 + 2] += nz;
      acc[c * 3] += nx; acc[c * 3 + 1] += ny; acc[c * 3 + 2] += nz;
    }
    const nrm = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const x = acc[i * 3], y = acc[i * 3 + 1], z = acc[i * 3 + 2];
      const l = Math.hypot(x, y, z);
      if (l > 1e-9) { nrm[i * 3] = x / l; nrm[i * 3 + 1] = y / l; nrm[i * 3 + 2] = z / l; }
      else { nrm[i * 3] = 0; nrm[i * 3 + 1] = 1; nrm[i * 3 + 2] = 0; }
    }
    return {
      pos: new Float32Array(this.pos), nrm, ji: new Float32Array(this.ji), jw: new Float32Array(this.jw),
      color: new Float32Array(this.col), mat: new Float32Array(this.mat), emis: new Float32Array(this.emis),
      rim: new Float32Array(this.rim), idx: new Uint32Array(this.idx),
    };
  }
}

// ---------- lofted ring surfaces ----------
export interface Ring {
  c: Vec3; right: Vec3; fwd: Vec3;
  rx: number; rz: number;
  pow?: number; front?: number; back?: number;
  mod?: (a: number) => number;
  w: Skin;
  mat: MatOpts | ((a: number, u: number) => MatOpts);
  seed?: number;
}

export function ringPoint(r: Ring, a: number): Vec3 {
  const ca = Math.cos(a), sa = Math.sin(a);
  const e = 2 / (r.pow ?? 2);
  const fm = ca >= 0 ? (r.front ?? 1) : (r.back ?? 1);
  const md = r.mod ? r.mod(a) : 1;
  const fx = sgnPow(ca, e) * r.rz * fm * md;
  const sx = sgnPow(sa, e) * r.rx * md;
  return [
    r.c[0] + r.fwd[0] * fx + r.right[0] * sx,
    r.c[1] + r.fwd[1] * fx + r.right[1] * sx,
    r.c[2] + r.fwd[2] * fx + r.right[2] * sx,
  ];
}

export function loft(mb: MB, rings: Ring[], segs = 16, capStart = false, capEnd = false, opt?: { flip?: boolean; skipCol?: (r: number, j: number) => boolean }): number[][] {
  const rows: number[][] = [];
  for (let r = 0; r < rings.length; r++) {
    const rg = rings[r];
    const row: number[] = [];
    const isPole = rg.rx < 1e-4 && rg.rz < 1e-4;
    if (isPole) {
      const m = typeof rg.mat === 'function' ? rg.mat(0, 0) : rg.mat;
      const v = mb.add(rg.c, rg.w, m, rg.seed ?? 0);
      for (let j = 0; j < segs; j++) row.push(v);
    } else {
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * TAU;
        const m = typeof rg.mat === 'function' ? rg.mat(a, 0) : rg.mat;
        row.push(mb.add(ringPoint(rg, a), rg.w, m, rg.seed ?? 0));
      }
    }
    rows.push(row);
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < segs; j++) {
      if (opt?.skipCol && opt.skipCol(r, j)) continue;
      const j2 = (j + 1) % segs;
      const a = rows[r][j], b = rows[r][j2], c = rows[r + 1][j2], d = rows[r + 1][j];
      if (opt?.flip) mb.quad(d, c, b, a); else mb.quad(a, b, c, d);
    }
  }
  const cap = (ri: number, end: boolean) => {
    const rg = rings[ri]; const row = rows[ri];
    const m = typeof rg.mat === 'function' ? rg.mat(0, 0) : rg.mat;
    const ci = mb.add(rg.c, rg.w, m, rg.seed ?? 0);
    for (let j = 0; j < segs; j++) {
      const a = row[j], b = row[(j + 1) % segs];
      if (opt?.flip) mb.tri(ci, end ? b : a, end ? a : b);
      else mb.tri(ci, end ? a : b, end ? b : a);
    }
  };
  if (capStart) cap(0, false);
  if (capEnd) cap(rings.length - 1, true);
  return rows;
}

// Frame + point along a piecewise-linear chain, parameterised by arc length u in [0, 1].
export interface ChainFrame { c: Vec3; t: Vec3; right: Vec3; fwd: Vec3; }
export function chainFrame(chain: Vec3[], u: number, side: Vec3 = [0, 0, 1]): ChainFrame {
  const lens: number[] = []; let total = 0;
  for (let i = 0; i < chain.length - 1; i++) { const l = vdist(chain[i], chain[i + 1]); lens.push(l); total += l; }
  const at = (uu: number): Vec3 => {
    let d = clamp01(uu) * total; let i = 0;
    while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i++; }
    return vmix(chain[i], chain[i + 1], lens[i] > 1e-6 ? d / lens[i] : 0);
  };
  const c = at(u);
  const t = vnorm(vsub(at(Math.min(1, u + 0.012)), at(Math.max(0, u - 0.012))));
  let right = vsub(side, vmul(t, vdot(t, side)));
  if (vlen(right) < 1e-4) { const s2: Vec3 = Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; right = vsub(s2, vmul(t, vdot(t, s2))); }
  right = vnorm(right);
  const fwd = vnorm(vcross(right, t));
  return { c, t, right, fwd };
}
// Point on a limb surface: angle a = 0 is the front (+fwd), PI/2 is the outer (+right).
export function limbPoint(chain: Vec3[], u: number, rx: number, rz: number, a: number, lift = 0, side: Vec3 = [0, 0, 1]): Vec3 {
  const f = chainFrame(chain, u, side);
  return vadd(f.c, vadd(vmul(f.fwd, Math.cos(a) * (rz + lift)), vmul(f.right, Math.sin(a) * (rx + lift))));
}

export interface Prof {
  u: number; rx: number; rz?: number; pow?: number; front?: number; back?: number;
  mod?: (a: number, u: number) => number;
  mat?: MatOpts | ((a: number, u: number) => MatOpts);
  w?: Skin;
  seed?: number;
}

export function sweepChain(mb: MB, chain: Vec3[], profs: Prof[], opt: {
  segs?: number; w: (u: number) => Skin; mat?: (u: number, a: number) => MatOpts;
  capStart?: boolean; capEnd?: boolean; side?: Vec3; flip?: boolean;
}): Ring[] {
  const side = opt.side ?? ([0, 0, 1] as Vec3);
  const rings: Ring[] = profs.map((p) => {
    const f = chainFrame(chain, p.u, side);
    const w = p.w ?? opt.w(p.u);
    const mat = p.mat ?? ((a: number) => opt.mat!(p.u, a));
    return {
      c: f.c, right: f.right, fwd: f.fwd, rx: p.rx, rz: p.rz ?? p.rx, pow: p.pow, front: p.front, back: p.back,
      mod: p.mod ? (a: number) => p.mod!(a, p.u) : undefined, w, mat, seed: p.seed,
    };
  });
  loft(mb, rings, opt.segs ?? 16, opt.capStart, opt.capEnd, { flip: opt.flip });
  return rings;
}

export function sweepPath(mb: MB, pts: Vec3[], opt: {
  segs?: number;
  side?: Vec3 | ((i: number, t: Vec3) => Vec3);
  prof: (u: number, i: number) => { rx: number; rz?: number; pow?: number; twist?: number; mod?: (a: number, u: number) => number; mat?: MatOpts | ((a: number, u: number) => MatOpts); w?: Skin; seed?: number } | null;
  w: (u: number, i: number) => Skin;
  mat?: (u: number, a: number, i: number) => MatOpts;
  capStart?: boolean; capEnd?: boolean; flip?: boolean;
}): Ring[] {
  const n = pts.length;
  const ls: number[] = [0];
  for (let i = 1; i < n; i++) ls.push(ls[i - 1] + vdist(pts[i - 1], pts[i]));
  const total = ls[n - 1] || 1;
  const rings: Ring[] = [];
  for (let i = 0; i < n; i++) {
    const u = ls[i] / total;
    const p = opt.prof(u, i);
    if (!p) continue;
    const t = vnorm(vsub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    let sv = typeof opt.side === 'function' ? opt.side(i, t) : (opt.side ?? [0, 0, 1]);
    let right = vsub(sv, vmul(t, vdot(t, sv)));
    if (vlen(right) < 1e-4) { sv = Math.abs(t[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; right = vsub(sv, vmul(t, vdot(t, sv))); }
    right = vnorm(right);
    let fwd = vnorm(vcross(right, t));
    let rr = right;
    if (p.twist) {
      const ct = Math.cos(p.twist), st = Math.sin(p.twist);
      rr = vadd(vmul(right, ct), vmul(fwd, st));
      fwd = vadd(vmul(fwd, ct), vmul(right, -st));
    }
    const w = p.w ?? opt.w(u, i);
    const mat = p.mat ?? ((a: number) => opt.mat!(u, a, i));
    rings.push({
      c: pts[i], right: rr, fwd, rx: p.rx, rz: p.rz ?? p.rx, pow: p.pow,
      mod: p.mod ? (a: number) => p.mod!(a, u) : undefined, w, mat, seed: p.seed,
    });
  }
  loft(mb, rings, opt.segs ?? 10, opt.capStart, opt.capEnd, { flip: opt.flip });
  return rings;
}

// Bevelled plate / soft box: rounded-rectangle cross-section swept along its thickness axis.
export function plate(mb: MB, c: Vec3, axes: { right: Vec3; up: Vec3; fwd: Vec3 }, w: number, h: number, d: number, bevel: number, skin: Skin, mat: MatOpts, opt?: { pow?: number; segs?: number; bend?: number }): void {
  const b = Math.min(bevel, d * 0.45, Math.min(w, h) * 0.42);
  const p = opt?.pow ?? 4.2;
  const rg = (off: number, sw: number, sh: number): Ring => ({
    c: vadd(c, vmul(axes.fwd, off)), right: axes.right, fwd: axes.up, rx: sw, rz: sh, pow: p, w: skin, mat, seed: 0.37,
  });
  loft(mb, [
    rg(-d / 2, w / 2 - b, h / 2 - b),
    rg(-d / 2 + b * 0.75, w / 2, h / 2),
    rg(d / 2 - b * 0.75, w / 2, h / 2),
    rg(d / 2, w / 2 - b, h / 2 - b),
  ], opt?.segs ?? 12, true, true, { flip: true });
}

// Small round rod/tube between two points (seams, trims, laces, brows).
export function rod(mb: MB, a: Vec3, b: Vec3, r: number, skin: Skin, mat: MatOpts, segs = 8, r2?: number): void {
  const n = 4; // a tiny mid-ring keeps the tube from looking faceted at sharp angles
  const pts: Vec3[] = [];
  for (let i = 0; i < n; i++) pts.push(vmix(a, b, i / (n - 1)));
  sweepPath(mb, pts, {
    segs, capStart: true, capEnd: true,
    prof: (u) => ({ rx: lerp(r, r2 ?? r, u), pow: 2 }),
    w: () => skin, mat: () => mat,
  });
}

// Generic vertex grid surface (heads, hood, scalp). fn returns null to leave a hole.
export function gridSurface(mb: MB, rows: number, cols: number, closed: boolean, fn: (r: number, c: number) => { p: Vec3; w: Skin; mat: MatOpts; seed?: number } | null, skip?: (r: number, c: number) => boolean, flip = false): (number | null)[][] {
  const grid: (number | null)[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: (number | null)[] = [];
    for (let c = 0; c < cols; c++) {
      const v = fn(r, c);
      row.push(v ? mb.add(v.p, v.w, v.mat, v.seed ?? 0) : null);
    }
    grid.push(row);
  }
  const cN = closed ? cols : cols - 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cN; c++) {
      if (skip && skip(r, c)) continue;
      const c2 = (c + 1) % cols;
      const a = grid[r][c], b = grid[r][c2], d = grid[r + 1][c2], e = grid[r + 1][c];
      if (a == null || b == null || d == null || e == null) continue;
      if (flip) mb.quad(e, d, b, a); else mb.quad(a, b, d, e);
    }
  }
  return grid;
}

// Smooth gaussian lobe helper used by the face sculpting code.
export const gauss = (v: number, c: number, s: number) => {
  const t = (v - c) / s;
  return Math.exp(-t * t);
};

// Smooth ellipsoid blob (eyes, ears, small organic lumps).
export function blob(mb: MB, c: Vec3, r: Vec3, skin: Skin, mat: MatOpts, segs = 12, rows = 6, seed = 0): void {
  gridSurface(mb, rows, segs, true, (ri, ci) => {
    const th = (0.05 + 0.90 * ri / (rows - 1)) * Math.PI;
    const ph = (ci / segs) * TAU;
    return { p: [c[0] + Math.sin(th) * Math.cos(ph) * r[0], c[1] + Math.cos(th) * r[1], c[2] + Math.sin(th) * Math.sin(ph) * r[2]], w: skin, mat, seed };
  });
}
