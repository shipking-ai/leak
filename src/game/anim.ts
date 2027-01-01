// Pose engine. Clips are treated as a library of key poses, not as movies to play back: every strike is
// re-timed (coil, snap, hold on contact, ease out), every change of move is blended inertially from
// whatever the body was doing, and springs, reach IK and additive poses are layered on top.
import * as THREE from 'three';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const DEG = Math.PI / 180;

export type EaseName = 'lin' | 'in' | 'out' | 'io' | 'snap' | 'back' | 'hold';
const EASE: Record<EaseName, (u: number) => number> = {
  lin: (u) => u,
  in: (u) => u * u * u,
  out: (u) => 1 - (1 - u) ** 3,
  io: (u) => u * u * (3 - 2 * u),
  snap: (u) => 1 - (1 - u) ** 5,
  back: (u) => { const s = 1.9, k = u - 1; return k * k * ((s + 1) * k + s) + 1; },
  hold: (u) => (u >= 1 ? 1 : 0),
};
export const ease = (n: EaseName, u: number) => EASE[n](clamp(u, 0, 1));

/** Local bone rotations plus the pelvis offset. */
export interface Pose { q: Float32Array; p: Float32Array; }

interface ClipData { dur: number; n: number; fps: number; rot: Float32Array[]; pos: Float32Array | null; }

/** Degrees around the character's own axes: +x leans / raises forward-down, +y turns left, +z tips toward the right. */
export type Add = Partial<Record<string, readonly [number, number, number]>>;

/** One key pose in a hand-timed sequence. */
export interface Key {
  /** frame (60 per second) */
  f: number;
  /** source clip and time inside it */
  c: string; t: number;
  /** easing INTO this key */
  e?: EaseName;
  /** extra body placement: height, forward, sideways (m); spin / flip / roll (degrees, accumulate past 360) */
  y?: number; z?: number; x?: number; spin?: number; flip?: number; roll?: number;
  add?: Add;
}
export interface Placement { y: number; z: number; x: number; spin: number; flip: number; roll: number; }

export class PoseLib {
  names: string[] = [];
  index = new Map<string, number>();
  parent: Int16Array;
  rest: Pose;
  offset: Float32Array;
  pelvis: number;
  clips = new Map<string, ClipData>();

  constructor(model: THREE.Object3D, clips: THREE.AnimationClip[]) {
    let top: THREE.Object3D | null = null;
    model.traverse((o) => { if (!top && (o as THREE.Bone).isBone) top = o; });
    if (!top) throw new Error('fighter model has no skeleton');
    const bones: THREE.Object3D[] = [];
    const walk = (o: THREE.Object3D) => { bones.push(o); for (const c of o.children) if ((c as THREE.Bone).isBone) walk(c); };
    walk(top);
    const n = bones.length;
    this.parent = new Int16Array(n); this.offset = new Float32Array(n * 3);
    this.rest = this.make();
    this.rest.q = new Float32Array(n * 4);
    bones.forEach((b, i) => {
      this.names.push(b.name); this.index.set(b.name, i);
      this.parent[i] = i ? bones.indexOf(b.parent as THREE.Object3D) : -1;
      b.quaternion.toArray(this.rest.q, i * 4); b.position.toArray(this.offset, i * 3);
    });
    this.pelvis = this.index.get('pelvis') ?? 1;
    this.rest.p.set(this.offset.subarray(this.pelvis * 3, this.pelvis * 3 + 3));
    for (const c of clips) this.addClip(c);
  }

  make(): Pose { return { q: new Float32Array(this.names.length * 4), p: new Float32Array(3) }; }
  copy(a: Pose, b: Pose) { a.q.set(b.q); a.p.set(b.p); }

  /** Resample every track to an even 60 Hz grid so playback is a cheap table lookup. */
  private addClip(c: THREE.AnimationClip) {
    const fps = 60, n = Math.max(2, Math.round(c.duration * fps) + 1);
    const rot = this.names.map(() => null as Float32Array | null);
    let pos: Float32Array | null = null;
    for (const tr of c.tracks) {
      const [bone, prop] = tr.name.split('.'), i = this.index.get(bone);
      if (i === undefined) continue;
      const it = (tr as unknown as { createInterpolant(): { evaluate(t: number): ArrayLike<number> } }).createInterpolant();
      const size = prop === 'quaternion' ? 4 : 3, out = new Float32Array(n * size);
      for (let k = 0; k < n; k++) {
        const v = it.evaluate(Math.min(c.duration, k / fps));
        let s = 1;
        if (size === 4 && k && out[k * 4 - 4] * v[0] + out[k * 4 - 3] * v[1] + out[k * 4 - 2] * v[2] + out[k * 4 - 1] * v[3] < 0) s = -1;
        for (let j = 0; j < size; j++) out[k * size + j] = v[j] * s;
      }
      if (size === 4) rot[i] = out; else if (i === this.pelvis) pos = out;
    }
    const full = rot.map((r, i) => {
      if (r) return r;
      const o = new Float32Array(n * 4);
      for (let k = 0; k < n; k++) o.set(this.rest.q.subarray(i * 4, i * 4 + 4), k * 4);
      return o;
    });
    this.clips.set(c.name, { dur: c.duration, n, fps, rot: full, pos });
  }

  dur(name: string): number { return this.clips.get(name)?.dur ?? 1; }

  /** Bones in the order a body throws them: hips and legs, the trunk, then shoulders, arms, head and hands. */
  private chains: Int16Array[] | null = null;
  chain(n: number): Int16Array {
    if (!this.chains) { const g: number[][] = [[], [], []]; this.names.forEach((b, i) => g[/^(root|pelvis|thigh|calf|foot|ball)/i.test(b) ? 0 : /^spine/i.test(b) ? 1 : 2].push(i)); this.chains = g.map((a) => Int16Array.from(a)); }
    return this.chains[n];
  }

  sample(name: string, t: number, out: Pose, loop = false, only: Int16Array | null = null) {
    const c = this.clips.get(name);
    if (!c) { if (!only) this.copy(out, this.rest); return; }
    if (loop) { t %= c.dur; if (t < 0) t += c.dur; }
    const f = clamp(t, 0, c.dur) * c.fps, a = Math.min(c.n - 1, Math.floor(f)), b = Math.min(c.n - 1, a + 1), u = f - a;
    for (let n = 0, m = only ? only.length : c.rot.length; n < m; n++) {
      const i = only ? only[n] : n, r = c.rot[i], ia = a * 4, ib = b * 4, o = i * 4;
      const x = r[ia] + (r[ib] - r[ia]) * u, y = r[ia + 1] + (r[ib + 1] - r[ia + 1]) * u, z = r[ia + 2] + (r[ib + 2] - r[ia + 2]) * u, w = r[ia + 3] + (r[ib + 3] - r[ia + 3]) * u;
      const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
      out.q[o] = x * l; out.q[o + 1] = y * l; out.q[o + 2] = z * l; out.q[o + 3] = w * l;
    }
    if (only && only !== this.chains?.[0]) return;
    if (c.pos) for (let j = 0; j < 3; j++) out.p[j] = c.pos[a * 3 + j] + (c.pos[b * 3 + j] - c.pos[a * 3 + j]) * u;
    else out.p.set(this.rest.p);
  }

  blend(a: Pose, b: Pose, u: number, out: Pose, only: Int16Array | null = null) {
    if (only) { for (const i of only) slerp(a.q, i * 4, b.q, i * 4, u, out.q, i * 4); if (only !== this.chains?.[0]) return; }
    else for (let o = 0; o < a.q.length; o += 4) slerp(a.q, o, b.q, o, u, out.q, o);
    for (let j = 0; j < 3; j++) out.p[j] = lerp(a.p[j], b.p[j], u);
  }
}

function slerp(a: Float32Array, ao: number, b: Float32Array, bo: number, u: number, out: Float32Array, o: number) {
  let bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3];
  let d = ax * bx + ay * by + az * bz + aw * bw;
  if (d < 0) { d = -d; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let s0 = 1 - u, s1 = u;
  if (d < 0.9995) { const th = Math.acos(d), s = Math.sin(th); s0 = Math.sin((1 - u) * th) / s; s1 = Math.sin(u * th) / s; }
  const x = ax * s0 + bx * s1, y = ay * s0 + by * s1, z = az * s0 + bz * s1, w = aw * s0 + bw * s1, l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
}

/** Damped spring; under-damped so bodies overshoot and settle. */
export class Spring {
  x = 0; v = 0;
  constructor(public freq: number, public damp: number) {}
  step(target: number, dt: number) {
    for (let left = dt; left > 1e-5; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += ((target - this.x) * this.freq * this.freq - this.v * 2 * this.damp * this.freq) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  reset() { this.x = 0; this.v = 0; }
}

/**
 * Clip time for a strike. S / A / R are frames of start-up, active and recovery, c is the clip time of contact.
 * The coil is reached early and held, the last few frames cover most of the distance, contact is held, and the
 * follow-through starts slowly: the timing used by hand-keyed fighting games.
 */
export function strikeTime(t: number, S: number, A: number, R: number, c: number, dur: number): number {
  const coil = Math.max(0, c - Math.min(0.2, c * 0.45)), from = Math.max(0, coil - 0.34);
  if (t < S) {
    const u = clamp(t / S, 0, 1), k = S > 20 ? 0.8 : 0.62;
    return u < k ? lerp(from, coil, 1 - (1 - u / k) ** 2.4) : lerp(coil, c, ((u - k) / (1 - k)) ** 1.7);
  }
  t -= S;
  if (t < A) return c + 0.035 * ease('out', t / A);
  t -= A;
  const u = clamp(t / R, 0, 1), end = Math.min(dur, c + 0.62);
  return lerp(c + 0.035, end, u * u * (2.1 - 1.1 * u));
}

/** Frames by which hips, trunk and arms run ahead of the clock. The arms are on it: they are what has to land on time. */
const LEAD = [2.6, 1.3, 0] as const;
const KEYS_A: Placement = { y: 0, z: 0, x: 0, spin: 0, flip: 0, roll: 0 };

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q4 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3();

/** Runs one body: source pose -> inertial blend -> additive layers -> IK -> bones. */
export class PoseRig {
  bones: THREE.Object3D[];
  private last: Pose; private L: Float32Array; private pp = new Float32Array(3);
  readonly place: Placement = { y: 0, z: 0, x: 0, spin: 0, flip: 0, roll: 0 };
  private tgt: Pose; private tmp: Pose; private tmp2: Pose;
  private off: Pose; private blendT = 1; private blendD = 0.12; private pending = -1;
  private g: Float32Array; private gp: Float32Array;
  private adds: Float32Array; private has: Uint8Array;
  private key = '';
  private first = true;

  constructor(readonly lib: PoseLib, model: THREE.Object3D) {
    this.bones = lib.names.map((n) => model.getObjectByName(n) as THREE.Object3D);
    this.last = lib.make(); this.L = new Float32Array(lib.names.length * 4); this.tgt = lib.make(); this.tmp = lib.make(); this.tmp2 = lib.make(); this.off = lib.make();
    const n = lib.names.length;
    this.g = new Float32Array(n * 4); this.gp = new Float32Array(n * 3); this.adds = new Float32Array(n * 4); this.has = new Uint8Array(n);
  }

  /** Name the source that is about to be written. A new name blends in from the current body over `blend` seconds. */
  source(key: string, blend: number) {
    if (key === this.key) return;
    this.key = key;
    if (!this.first) this.pending = blend;
  }
  get current() { return this.key; }
  /** Show the next pose as it is, without blending from the last one. */
  snap() { this.blendT = 1; this.pending = -1; }

  clip(name: string, t: number, loop = false) { this.lib.sample(name, t, this.tgt, loop); this.zero(); }
  /** A strike thrown from the floor up: `at(lead)` is the clip time a few frames further on. */
  thrown(name: string, at: (lead: number) => number) { for (let n = 0; n < 3; n++) this.lib.sample(name, at(LEAD[n]), this.tgt, false, this.lib.chain(n)); this.zero(); }
  /** Two loops in step with each other (walk into jog into run). */
  pair(a: string, b: string, u: number, phase: number) {
    this.lib.sample(a, phase * this.lib.dur(a), this.tgt, true);
    if (u > 0.001) { this.lib.sample(b, phase * this.lib.dur(b), this.tmp, true); this.lib.blend(this.tgt, this.tmp, u, this.tgt); }
    this.zero();
  }
  private zero() { const p = this.place; p.y = p.z = p.x = p.spin = p.flip = p.roll = 0; }

  /** Key-pose sequence. */
  keys(ks: Key[], f: number) {
    let a = ks[0], b = a, u = 0;
    // every joint arriving together is what makes key poses look like a puppet: the hips go first, the hands come last
    for (let n = 0; n < 3; n++) {
      const g = f + LEAD[n]; let i = 0; while (i < ks.length - 1 && ks[i + 1].f <= g) i++;
      a = ks[i]; b = ks[Math.min(ks.length - 1, i + 1)]; const only = this.lib.chain(n);
      u = a === b ? 0 : ease(b.e ?? 'io', (g - a.f) / Math.max(1, b.f - a.f));
      if (a.c === b.c) this.lib.sample(a.c, lerp(a.t, b.t, u), this.tgt, false, only);
      else { this.lib.sample(a.c, a.t, this.tmp, false, only); this.lib.sample(b.c, b.t, this.tmp2, false, only); this.lib.blend(this.tmp, this.tmp2, u, this.tgt, only); }
    }
    const p = this.place;
    for (const k of Object.keys(KEYS_A) as (keyof Placement)[]) p[k] = lerp(a[k] ?? 0, b[k] ?? 0, u);
    if (a.add) this.add(a.add, a === b ? 1 : 1 - u);
    if (b.add && a !== b) this.add(b.add, b.e === 'snap' ? u * (1 + 0.45 * Math.sin(Math.PI * u) * u) : u); // a snap carries past the pose and settles back into it
  }

  /** Keep one hand closed the way it is in `clip`, whatever the rest of the body does: a fist that never lets go of a weapon. */
  hold(clip: string, side: 'l' | 'r') {
    let h = this.grips.get(clip + side);
    if (!h) { const p = this.lib.make(), ids = this.lib.names.flatMap((n, i) => (/^(thumb|index|middle|ring|pinky)_/.test(n) && n.endsWith('_' + side) ? [i] : [])); this.lib.sample(clip, 0, p); this.grips.set(clip + side, (h = { ids, q: p.q })); }
    for (const i of h.ids) for (let k = i * 4; k < i * 4 + 4; k++) this.tgt.q[k] = h.q[k];
  }
  private grips = new Map<string, { ids: number[]; q: Float32Array }>();

  /** Layer character-space rotations (degrees) over the pose. */
  add(set: Add, k: number) {
    if (Math.abs(k) < 0.002) return;
    for (const n in set) { const r = set[n]!; this.rot(n, r[0] * k, r[1] * k, r[2] * k); }
  }
  rot(name: string, x: number, y: number, z: number) {
    const i = this.lib.index.get(name);
    if (i === undefined || Math.abs(x) + Math.abs(y) + Math.abs(z) < 0.02) return;
    _q.setFromAxisAngle(Y, y * DEG).multiply(_q2.setFromAxisAngle(X, x * DEG)).multiply(_q2.setFromAxisAngle(Z, z * DEG));
    if (this.has[i]) { _q3.fromArray(this.adds, i * 4); _q.multiply(_q3); }
    _q.toArray(this.adds, i * 4); this.has[i] = 1;
  }

  /**
   * Resolve the frame: additive layers and whole-body rotation first, then the inertial blend from whatever the
   * body showed when the source changed. `free` hangs the body from a pelvis transform (throws, knockdowns).
   */
  solve(dt: number, free: { q: THREE.Quaternion; p: THREE.Vector3 } | null = null) {
    const { lib, tgt, L, off, last, adds, has } = this, n = lib.names.length, pi = lib.pelvis, pl = this.place;
    L.set(tgt.q); this.pp.set(tgt.p);
    if (free) {
      _q.copy(free.q);
      if (has[pi]) _q.multiply(_q2.fromArray(adds, pi * 4));
      _q.toArray(adds, pi * 4); has[pi] = 1;
      this.pp[0] = free.p.x; this.pp[1] = -free.p.z; this.pp[2] = free.p.y;
    } else if (pl.spin || pl.flip || pl.roll || pl.x || pl.y || pl.z) {
      // turn the whole body around its centre of mass
      _q.setFromAxisAngle(Y, pl.spin * DEG).multiply(_q2.setFromAxisAngle(X, pl.flip * DEG)).multiply(_q2.setFromAxisAngle(Z, pl.roll * DEG));
      _v.set(this.pp[0], this.pp[2] - 0.95, -this.pp[1]).applyQuaternion(_q);
      this.pp[0] = _v.x + pl.x; this.pp[2] = _v.y + 0.95 + pl.y; this.pp[1] = -(_v.z + pl.z);
      if (has[pi]) _q.multiply(_q2.fromArray(adds, pi * 4));
      _q.toArray(adds, pi * 4); has[pi] = 1;
    }
    for (let i = 0; i < n; i++) this.forward(i, has[i] ? adds : null);
    has.fill(0);
    if (this.pending >= 0) {
      for (let i = 0; i < n; i++) {
        _q.fromArray(L, i * 4).invert(); _q2.fromArray(last.q, i * 4).multiply(_q);
        if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
        _q2.toArray(off.q, i * 4);
      }
      for (let j = 0; j < 3; j++) off.p[j] = last.p[j] - this.pp[j];
      this.blendT = 0; this.blendD = Math.max(0.001, this.pending); this.pending = -1;
    }
    this.first = false;
    this.blendT = Math.min(1, this.blendT + dt / this.blendD);
    const u = this.blendT, k = (1 - u) ** 3 * (1 + 3 * u + 6 * u * u);
    if (k > 0.001) {
      for (let i = 0; i < n; i++) _q.identity().slerp(_q2.fromArray(off.q, i * 4), k).multiply(_q3.fromArray(L, i * 4)).toArray(L, i * 4);
      for (let j = 0; j < 3; j++) this.pp[j] += off.p[j] * k;
      for (let i = 0; i < n; i++) this.forward(i, null);
    }
    last.q.set(L); last.p.set(this.pp);
  }

  /** Sink the hips by c metres with both feet kept where they are. */
  crouch(c: number) {
    if (Math.abs(c) < 0.002) return;
    const feet = ['foot_l', 'foot_r'].map((f) => this.joint(f, new THREE.Vector3())), g = feet.map((_, k) => new THREE.Quaternion().fromArray(this.g, this.lib.index.get(k ? 'foot_r' : 'foot_l')! * 4));
    this.pp[2] -= c; this.refresh(this.lib.pelvis);
    ['l', 'r'].forEach((s, k) => {
      this.reach('thigh_' + s, 'calf_' + s, 'foot_' + s, feet[k], 1);
      const i = this.lib.index.get('foot_' + s)!; // soles stay flat
      _q.fromArray(this.g, this.lib.parent[i] * 4).invert().multiply(g[k]).toArray(this.L, i * 4); this.refresh(i);
    });
  }

  private forward(i: number, adds: Float32Array | null) {
    const p = this.lib.parent[i], o = this.lib.offset, { L, g, gp } = this;
    if (p < 0) { _q.identity(); _v.set(0, 0, 0); } else { _q.fromArray(g, p * 4); _v.fromArray(gp, p * 3); }
    _q2.fromArray(L, i * 4);
    if (i === this.lib.pelvis) _v2.fromArray(this.pp); else _v2.fromArray(o, i * 3);
    _v2.applyQuaternion(_q).add(_v).toArray(gp, i * 3);
    if (adds) { // D * Gp * local, expressed back in the parent's frame
      _q3.fromArray(adds, i * 4); _q4.copy(_q).multiply(_q2).premultiply(_q3);
      _q4.toArray(g, i * 4); _q2.copy(_q).invert().multiply(_q4).toArray(L, i * 4);
    } else _q.multiply(_q2).toArray(g, i * 4);
  }

  /** Character-space position of a joint after solve(). */
  joint(name: string, out: THREE.Vector3): THREE.Vector3 { const i = this.lib.index.get(name) ?? 0; return out.fromArray(this.gp, i * 3); }

  /** Two-bone reach (arm or leg) toward a character-space point. */
  reach(a: string, b: string, c: string, target: THREE.Vector3, w: number) {
    if (w < 0.01) return;
    const lib = this.lib, ia = lib.index.get(a)!, ib = lib.index.get(b)!, ic = lib.index.get(c)!;
    const A = _v.fromArray(this.gp, ia * 3).clone(), B = _v2.fromArray(this.gp, ib * 3).clone(), C = _v3.fromArray(this.gp, ic * 3).clone();
    const T = C.clone().lerp(target, w), l1 = A.distanceTo(B), l2 = B.distanceTo(C);
    const at = T.clone().sub(A); const d = clamp(at.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.998); at.normalize();
    // swing the whole chain at the target, then open or close the middle joint in its own bend plane
    const swing = _q.setFromUnitVectors(_v4.copy(C).sub(A).normalize(), at).clone();
    const B2 = B.clone().sub(A).applyQuaternion(swing), axis = _v5.copy(at).cross(B2);
    if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0); axis.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), want = Math.acos(cosA), have = Math.acos(clamp(B2.clone().normalize().dot(at), -1, 1));
    const fix = new THREE.Quaternion().setFromAxisAngle(axis, want - have);
    const D1 = fix.multiply(swing);
    this.turn(ia, D1);
    this.refresh(ia);
    const B3 = new THREE.Vector3().fromArray(this.gp, ib * 3), C3 = new THREE.Vector3().fromArray(this.gp, ic * 3), goal = A.clone().addScaledVector(at, d);
    const D2 = new THREE.Quaternion().setFromUnitVectors(C3.sub(B3).normalize(), goal.sub(B3).normalize());
    this.turn(ib, D2);
    this.refresh(ib);
  }
  private turn(i: number, D: THREE.Quaternion) {
    const p = this.lib.parent[i], G = new THREE.Quaternion().fromArray(this.g, i * 4).premultiply(D);
    new THREE.Quaternion().fromArray(this.g, p * 4).invert().multiply(G).toArray(this.L, i * 4);
  }
  private refresh(root: number) {
    const par = this.lib.parent, n = par.length, dirty = new Uint8Array(n); dirty[root] = 1;
    for (let i = root; i < n; i++) if (i === root || (par[i] >= 0 && dirty[par[i]])) { dirty[i] = 1; this.forward(i, null); }
  }

  /** Copy the result onto the model's bones. */
  write() {
    for (let i = 0; i < this.bones.length; i++) this.bones[i].quaternion.fromArray(this.L, i * 4);
    this.bones[this.lib.pelvis].position.fromArray(this.pp);
  }
}
