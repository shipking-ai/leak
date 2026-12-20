// Authoritative, deterministic fighting simulation. Runs in the browser for local play and in the
// Cloudflare Worker referee for online rooms. Pure TypeScript, no DOM or GL dependencies.
import { clamp, lerp } from './engine/math';
import { CHAIN, MoveDef, MoveId, MOVES, moveTotal } from './game/moves';
import { cloneJoints, computeJointsFor, JOINT_FLOOR, JOINT_NAMES, JointName, Joints, ragConstraints } from './game/rig';

export const TICK = 1 / 60;
export const ARENA_HALF = 10.2;
export const HP_MAX = 100;
export const ROUND_TICKS = 60 * 60;
export const INTRO_TICKS = 128;
export const FINISHER_TICKS = 44;
export const ROUND_OVER_TICKS = 150;
export const AWAKEN_TICKS = 720;
export const AWAKEN_COST = 100;
export const BREAK_COST = 50;
export const ROUNDS_TO_WIN = 2;

export const IN_LEFT = 1, IN_RIGHT = 2, IN_BLOCK = 4, IN_LIGHT = 8, IN_HEAVY = 16, IN_DASH = 32, IN_AWAKEN = 64, IN_BREAK = 128;
const PRESS_MASK = IN_LIGHT | IN_HEAVY | IN_DASH | IN_AWAKEN | IN_BREAK;

export type Phase = 'intro' | 'fight' | 'finisher' | 'roundOver' | 'matchOver';
export type FState = 'idle' | 'block' | 'attack' | 'dash' | 'hit' | 'ragdoll' | 'getup' | 'awaken' | 'ko';

export interface RagState { joints: Joints; vel: Record<JointName, [number, number, number]>; ticks: number; settle: number; }

export interface FighterState {
  char: 0 | 1;
  x: number; z: number; vx: number; facing: 1 | -1;
  hp: number; meter: number; roundsWon: number;
  state: FState; stateTicks: number;
  attack: MoveId | null; attackTicks: number; hitDone: boolean; chainQueued: boolean;
  hitMove: MoveId | null; burstKind: 'awaken' | 'breaker' | null;
  stun: number; parryTicks: number; dashCd: number; invuln: number; awakenTicks: number;
  combo: number; comboDmg: number;
  buf: number; bufTicks: number;
  rag: RagState | null;
}

export interface MatchState {
  tick: number; phase: Phase; phaseTicks: number; round: number; timer: number;
  winner: -1 | 0 | 1; hitstop: number; rng: number;
  f: [FighterState, FighterState];
}

export type SimEvent =
  | { type: 'swing'; attacker: number; move: MoveId; heavy: boolean }
  | { type: 'strike'; attacker: number; move: MoveId; x: number; y: number; heavy: boolean }
  | { type: 'heavy_impact'; attacker: number }
  | { type: 'dash'; attacker: number }
  | { type: 'hit'; attacker: number; target: number; move: MoveId; dmg: number; x: number; y: number; heavy: boolean; combo: number; ko: boolean; awakened: boolean }
  | { type: 'block'; attacker: number; target: number; x: number; y: number; heavy: boolean }
  | { type: 'parry'; attacker: number; target: number; x: number; y: number }
  | { type: 'breaker'; attacker: number; target: number; x: number; y: number }
  | { type: 'awaken'; fighter: number }
  | { type: 'awaken_end'; fighter: number }
  | { type: 'getup'; fighter: number }
  | { type: 'ko'; winner: number; loser: number; x: number; y: number }
  | { type: 'round_start'; round: number }
  | { type: 'fight'; round: number }
  | { type: 'round_end'; winner: number; matchWon: boolean; timeout: boolean }
  | { type: 'new_round'; round: number };

export function makeFighter(char: 0 | 1, x: number, facing: 1 | -1): FighterState {
  return {
    char, x, z: 0, vx: 0, facing, hp: HP_MAX, meter: 0, roundsWon: 0,
    state: 'idle', stateTicks: 0, attack: null, attackTicks: 0, hitDone: false, chainQueued: false,
    hitMove: null, burstKind: null,
    stun: 0, parryTicks: 0, dashCd: 0, invuln: 0, awakenTicks: 0,
    combo: 0, comboDmg: 0, buf: 0, bufTicks: 0, rag: null,
  };
}

export function createMatch(p1Char: 0 | 1 = 0, p2Char: 0 | 1 = 1, seed = 0x1eafc0de): MatchState {
  const s: MatchState = {
    tick: 0, phase: 'intro', phaseTicks: 0, round: 1, timer: ROUND_TICKS, winner: -1, hitstop: 0, rng: seed >>> 0,
    f: [makeFighter(p1Char, -3.1, 1), makeFighter(p2Char, 3.1, -1)],
  };
  return s;
}

export function resetFighterForRound(f: FighterState, x: number, facing: 1 | -1) {
  f.x = x; f.z = 0; f.vx = 0; f.facing = facing; f.hp = HP_MAX; f.state = 'idle'; f.stateTicks = 0;
  f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false;
  f.hitMove = null; f.burstKind = null;
  f.stun = 0; f.parryTicks = 0; f.dashCd = 0; f.invuln = 0; f.awakenTicks = 0;
  f.combo = 0; f.comboDmg = 0; f.buf = 0; f.bufTicks = 0; f.rag = null;
}

function resetForNewRound(st: MatchState, ev: SimEvent[]) {
  st.round++;
  st.phase = 'intro'; st.phaseTicks = 0; st.timer = ROUND_TICKS; st.winner = -1; st.hitstop = 0;
  resetFighterForRound(st.f[0], -3.1, 1);
  resetFighterForRound(st.f[1], 3.1, -1);
  ev.push({ type: 'new_round', round: st.round });
}

function srand(st: MatchState): number {
  st.rng = (st.rng + 0x6d2b79f5) >>> 0;
  let t = st.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function isAwakened(f: FighterState): boolean { return f.awakenTicks > 0; }
function isBlocking(f: FighterState): boolean { return f.state === 'block'; }

export function stepMatch(st: MatchState, masks: [number, number]): SimEvent[] {
  const ev: SimEvent[] = [];
  st.tick++;
  if (st.hitstop > 0) {
    st.hitstop--;
    // Keep buffering attack presses during hitstop so chain inputs are never dropped.
    for (let i = 0; i < 2; i++) {
      const f = st.f[i], press = masks[i] & PRESS_MASK;
      if (press) { f.buf |= press; f.bufTicks = Math.max(f.bufTicks, 18); }
    }
    return ev;
  }
  if (st.phase === 'matchOver') return ev;

  if (st.phase === 'intro') {
    st.phaseTicks++;
    st.f[0].stateTicks++; st.f[1].stateTicks++;
    if (st.phaseTicks === 1) ev.push({ type: 'round_start', round: st.round });
    if (st.phaseTicks >= INTRO_TICKS) {
      st.phase = 'fight'; st.phaseTicks = 0;
      st.f[0].stateTicks = 0; st.f[1].stateTicks = 0;
      ev.push({ type: 'fight', round: st.round });
    }
    return ev;
  }

  if (st.phase === 'finisher') {
    st.phaseTicks++;
    stepRagdoll(st, 0, ev); stepRagdoll(st, 1, ev);
    if (st.phaseTicks >= FINISHER_TICKS) {
      st.phase = 'roundOver'; st.phaseTicks = 0;
      const w = st.winner;
      ev.push({ type: 'round_end', winner: w, matchWon: w >= 0 && st.f[w === 0 ? 0 : 1].roundsWon >= ROUNDS_TO_WIN, timeout: false });
    }
    return ev;
  }

  if (st.phase === 'roundOver') {
    st.phaseTicks++;
    stepRagdoll(st, 0, ev); stepRagdoll(st, 1, ev);
    if (st.phaseTicks >= ROUND_OVER_TICKS) {
      if (st.winner >= 0 && st.f[st.winner === 0 ? 0 : 1].roundsWon >= ROUNDS_TO_WIN) {
        st.phase = 'matchOver';
      } else {
        resetForNewRound(st, ev);
      }
    }
    return ev;
  }

  // ----- FIGHT -----
  st.phaseTicks++;
  st.timer = Math.max(0, st.timer - 1);
  const [m0, m1] = masks;
  tickFighter(st, 0, m0, ev);
  tickFighter(st, 1, m1, ev);
  if (st.phase === 'fight') {
    separate(st);
    resolveAttack(st, 0, ev);
    if (st.phase === 'fight') resolveAttack(st, 1, ev);
  }
  if (st.phase === 'fight' && st.timer <= 0) {
    const a = st.f[0].hp, b = st.f[1].hp;
    const w: -1 | 0 | 1 = a > b ? 0 : b > a ? 1 : -1;
    if (w >= 0) st.f[w === 0 ? 0 : 1].roundsWon++;
    st.winner = w;
    st.phase = 'roundOver'; st.phaseTicks = 0;
    ev.push({ type: 'round_end', winner: w, matchWon: w >= 0 && st.f[w === 0 ? 0 : 1].roundsWon >= ROUNDS_TO_WIN, timeout: true });
  }
  return ev;
}

function startAttack(f: FighterState, mv: MoveId) {
  f.state = 'attack'; f.attack = mv; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false; f.stateTicks = 0; f.parryTicks = 0;
  f.hitMove = null; f.burstKind = null;
}

function clearBuffer(f: FighterState) { f.buf = 0; f.bufTicks = 0; }

function startHit(f: FighterState, stun: number, vx: number, hitMove: MoveId | null = null) {
  f.state = 'hit'; f.stateTicks = 0; f.stun = stun; f.vx = vx; f.attack = null; f.chainQueued = false; f.parryTicks = 0; f.hitDone = false;
  f.hitMove = hitMove; f.burstKind = null;
}

function startDash(st: MatchState, i: number, ev: SimEvent[]) {
  const f = st.f[i];
  f.state = 'dash'; f.stateTicks = 0; f.attack = null; f.invuln = Math.max(f.invuln, f.char === 0 ? 7 : 5);
  f.hitMove = null; f.burstKind = null;
  f.dashCd = f.char === 0 ? 18 : 24; clearBuffer(f);
  ev.push({ type: 'dash', attacker: i });
}

function tickFighter(st: MatchState, i: number, mask: number, ev: SimEvent[]) {
  const f = st.f[i], o = st.f[1 - i];
  if (f.dashCd > 0) f.dashCd--;
  if (f.invuln > 0) f.invuln--;
  if (f.parryTicks > 0) f.parryTicks--;
  if (f.bufTicks > 0) { f.bufTicks--; if (f.bufTicks === 0) f.buf &= ~PRESS_MASK; }
  if (f.awakenTicks > 0) {
    f.awakenTicks--;
    if (f.awakenTicks === 0) { ev.push({ type: 'awaken_end', fighter: i }); if (f.state === 'idle') f.stateTicks = 0; }
  }
  // Buffer new button presses
  const presses = mask & PRESS_MASK;
  if (presses) {
    f.buf |= presses;
    // Only refresh the buffer timer for actions (not block)
    f.bufTicks = Math.max(f.bufTicks, 18);
  }
  if (f.rag) {
    stepRagdoll(st, i, ev);
    return;
  }
  f.stateTicks++;
  const awakened = isAwakened(f);
  const speedMul = awakened ? 1.13 : 1.0;

  // Combo breaker: escape hitstun (or block pressure) for meter.
  if ((f.buf & IN_BREAK) && f.meter >= BREAK_COST && (f.state === 'hit' || f.state === 'block')) {
    f.meter -= BREAK_COST; f.buf &= ~IN_BREAK;
    f.state = 'awaken'; f.stateTicks = 0; f.invuln = 34; f.attack = null; f.chainQueued = false; f.stun = 0;
    f.burstKind = 'breaker'; f.hitMove = null;
    o.state = 'hit'; o.stateTicks = 0; o.stun = 28; o.attack = null; o.chainQueued = false;
    o.vx = (o.x >= f.x ? 1 : -1) * 8.5; o.invuln = 0; o.hitDone = false; o.hitMove = 'light3'; o.burstKind = null;
    ev.push({ type: 'breaker', attacker: i, target: 1 - i, x: (f.x + o.x) / 2, y: 1.2 });
    st.hitstop = 8;
    return;
  }

  const actionable = f.state === 'idle' || f.state === 'block';
  if (actionable) {
    f.facing = o.x >= f.x ? 1 : -1;
    if ((f.buf & IN_AWAKEN) && f.meter >= AWAKEN_COST && f.awakenTicks <= 0) {
      f.buf &= ~IN_AWAKEN; f.meter = 0; f.awakenTicks = AWAKEN_TICKS;
      f.state = 'awaken'; f.stateTicks = 0; f.invuln = 34; f.attack = null; f.vx = 0; f.hitMove = null; f.burstKind = 'awaken'; clearBuffer(f);
      // Awakening burst pushes the opponent away
      const dir = o.x >= f.x ? 1 : -1;
      if (o.rag) { /* leave them */ } else if (o.state !== 'block') { o.state = 'hit'; o.stateTicks = 0; o.stun = 22; o.vx = dir * 9.5; o.attack = null; o.hitMove = null; o.burstKind = null; }
      else { o.x = clamp(o.x + dir * 1.3, -ARENA_HALF, ARENA_HALF); }
      ev.push({ type: 'awaken', fighter: i });
      st.hitstop = 10;
      return;
    }
    if (f.buf & IN_DASH) {
      if (f.dashCd <= 0) { f.buf &= ~IN_DASH; startDash(st, i, ev); return; }
    }
    if (f.buf & IN_HEAVY) { clearBuffer(f); startAttack(f, 'heavy'); return; }
    if (f.buf & IN_LIGHT) { clearBuffer(f); startAttack(f, 'light1'); return; }
    // block / movement
    if (mask & IN_BLOCK) {
      if (f.state !== 'block') { f.state = 'block'; f.stateTicks = 0; f.parryTicks = 10; }
      f.vx = 0;
    } else {
      if (f.state === 'block') { f.state = 'idle'; f.stateTicks = 0; f.parryTicks = 0; }
      const dir = ((mask & IN_RIGHT) ? 1 : 0) - ((mask & IN_LEFT) ? 1 : 0);
      const maxSpeed = (f.char === 0 ? 6.3 : 4.7) * speedMul;
      const target = dir * maxSpeed;
      f.vx = lerp(f.vx, target, dir !== 0 ? 0.3 : 0.45);
      f.x += f.vx * TICK;
    }
    return;
  }

  if (f.state === 'awaken') {
    f.vx *= 0.8; f.x += f.vx * TICK;
    if (f.stateTicks >= 36) { f.state = 'idle'; f.stateTicks = 0; f.parryTicks = 0; f.burstKind = null; }
    return;
  }

  if (f.state === 'block') {
    if (!(mask & IN_BLOCK)) { f.state = 'idle'; f.stateTicks = 0; f.parryTicks = 0; }
    f.vx = 0;
    return;
  }

  if (f.state === 'dash') {
    if (f.buf & IN_LIGHT) { clearBuffer(f); startAttack(f, 'light1'); f.vx = 0; return; }
    if (f.buf & IN_HEAVY) { clearBuffer(f); startAttack(f, 'heavy'); f.vx = 0; return; }
    const dur = f.char === 0 ? 14 : 16;
    if (f.stateTicks <= dur) {
      const u = f.stateTicks / dur;
      const sp = (f.char === 0 ? 25 : 20) * speedMul * (1 - u * 0.72);
      f.vx = f.facing * sp;
      f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    }
    if (f.stateTicks >= dur) { f.state = 'idle'; f.stateTicks = 0; f.vx = 0; }
    return;
  }

  if (f.state === 'attack') {
    const mv = MOVES[f.char][f.attack ?? 'light1'];
    // chain queuing
    if ((f.buf & IN_LIGHT) && !f.chainQueued && CHAIN[mv.id] && f.attackTicks >= Math.max(1, mv.startup - 1)) {
      f.chainQueued = true; f.buf &= ~IN_LIGHT;
    }
    f.attackTicks++;
    if (f.attackTicks === 1) ev.push({ type: 'swing', attacker: i, move: mv.id, heavy: mv.heavy || mv.id === 'light3' });
    // lunge forward during startup (each move has its own step length)
    if (f.attackTicks <= mv.startup) {
      f.vx = f.facing * mv.lunge * 60;
      f.x = clamp(f.x + f.facing * mv.lunge, -ARENA_HALF, ARENA_HALF);
    } else {
      f.vx = 0;
    }
    // release frame: the active window starts here, so the visible strike lands with the hitbox
    if (f.attackTicks === mv.startup) {
      ev.push({
        type: 'strike', attacker: i, move: mv.id, heavy: mv.heavy || mv.id === 'light3',
        x: clamp(f.x + f.facing * mv.fxReach, -11, 11), y: f.char === 0 ? 1.3 : 1.12,
      });
    }
    if (f.attackTicks === mv.startup + 1 && mv.heavy) {
      ev.push({ type: 'heavy_impact', attacker: i });
    }
    const total = moveTotal(mv);
    const nextMove = f.chainQueued ? CHAIN[mv.id] : null;
    // On a connected light, cancel the recovery into the next chain hit for a tight 3-hit string.
    if (nextMove && f.hitDone && f.attackTicks >= mv.startup + mv.active) {
      startAttack(f, nextMove);
    } else if (f.attackTicks >= total) {
      if (nextMove) { startAttack(f, nextMove); }
      else { f.state = 'idle'; f.stateTicks = 0; f.attack = null; f.chainQueued = false; f.vx = 0; f.hitMove = null; }
    }
    // no extra movement from held input while attacking
    return;
  }

  if (f.state === 'hit') {
    f.vx *= 0.86;
    f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    f.stun--;
    if (f.stun <= 0) { f.state = 'idle'; f.stateTicks = 0; f.vx = 0; f.combo = 0; f.comboDmg = 0; f.hitMove = null; }
    return;
  }

  if (f.state === 'getup') {
    f.vx = 0;
    if (f.stateTicks >= 27) { f.state = 'idle'; f.stateTicks = 0; f.facing = o.x >= f.x ? 1 : -1; }
    return;
  }
  if (f.state === 'ko') return;
}

function separate(st: MatchState) {
  const a = st.f[0], b = st.f[1];
  if (a.rag || b.rag) return;
  if (a.state === 'dash' || b.state === 'dash') return;
  const dx = b.x - a.x;
  const min = 1.02;
  if (Math.abs(dx) < min) {
    const push = (min - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
    a.x = clamp(a.x - push, -ARENA_HALF, ARENA_HALF);
    b.x = clamp(b.x + push, -ARENA_HALF, ARENA_HALF);
  }
  a.x = clamp(a.x, -ARENA_HALF, ARENA_HALF);
  b.x = clamp(b.x, -ARENA_HALF, ARENA_HALF);
}

function launchRagdoll(st: MatchState, targetIdx: number, dir: number, vx: number, vy: number, ev: SimEvent[]) {
  const t = st.f[targetIdx];
  const opp = st.f[1 - targetIdx];
  const ctx = { char: t.char, x: t.x, facing: t.facing, state: t.state, stateTicks: t.stateTicks, attack: t.attack, attackTicks: t.attackTicks, vx: t.vx, time: st.tick * 1.0 };
  const j = computeJointsFor(ctx);
  for (const n of JOINT_NAMES) {
    j[n][1] = Math.max(j[n][1], JOINT_FLOOR[n] + 0.01);
  }
  const pelvisY = j.pelvis[1];
  const vel = {} as Record<JointName, [number, number, number]>;
  for (const n of JOINT_NAMES) {
    const h = (j[n][1] - pelvisY);
    const r1 = srand(st) - 0.5, r2 = srand(st) - 0.5, r3 = srand(st) - 0.5;
    // apply velocity, and subtract relative rotational component so every joint keeps world position at spawn
    vel[n] = [vx + r1 * 1.6 - h * 2.3 * dir, vy + r2 * 1.8 + Math.max(0, h) * 1.0, r3 * 2.4];
  }
  t.rag = { joints: cloneJoints(j), vel, ticks: 0, settle: 0 };
  t.state = 'ragdoll'; t.stateTicks = 0; t.attack = null; t.attackTicks = 0; t.chainQueued = false; t.hitDone = false; t.hitMove = null; t.burstKind = null;
  t.vx = vx; t.x = clamp(j.pelvis[0], -ARENA_HALF, ARENA_HALF); t.combo = 0; t.comboDmg = 0; t.parryTicks = 0;
  // turn target to face the attacker as they fly
  t.facing = (opp.x >= t.x ? 1 : -1) as 1 | -1;
  void ev;
}

export function stepRagdoll(st: MatchState, i: number, ev: SimEvent[]) {
  const f = st.f[i];
  const r = f.rag;
  if (!r) return;
  r.ticks++;
  const cons = ragConstraints(f.char);
  const dt = TICK;
  const anyPhase = st.phase;
  // integrate
  for (const n of JOINT_NAMES) {
    const p = r.joints[n], v = r.vel[n];
    v[1] -= 34 * dt;
    const damp = Math.pow(0.992, 1);
    v[0] *= damp; v[1] *= damp; v[2] *= damp;
    const sp = Math.hypot(v[0], v[1], v[2]);
    if (sp > 26) { const k = 26 / sp; v[0] *= k; v[1] *= k; v[2] *= k; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
  }
  // constraints
  for (let it = 0; it < 4; it++) {
    for (const c of cons) {
      const a = r.joints[c.a], b = r.joints[c.b];
      let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const d = Math.hypot(dx, dy, dz) || 1e-5;
      const k = ((d - c.rest) / d) * 0.5 * c.stiff * 0.85;
      dx *= k; dy *= k; dz *= k;
      a[0] += dx; a[1] += dy; a[2] += dz;
      b[0] -= dx; b[1] -= dy; b[2] -= dz;
    }
    // ground + bounds
    for (const n of JOINT_NAMES) {
      const p = r.joints[n], v = r.vel[n], fl = JOINT_FLOOR[n];
      if (p[1] < fl) {
        p[1] = fl;
        if (v[1] < 0) v[1] = -v[1] * 0.22;
        v[0] *= 0.74; v[2] *= 0.74;
      }
      if (p[0] > ARENA_HALF + 0.4) { p[0] = ARENA_HALF + 0.4; v[0] *= -0.35; }
      if (p[0] < -ARENA_HALF - 0.4) { p[0] = -ARENA_HALF - 0.4; v[0] *= -0.35; }
      if (p[2] > 1.4) { p[2] = 1.4; v[2] *= -0.3; }
      if (p[2] < -1.4) { p[2] = -1.4; v[2] *= -0.3; }
    }
  }
  const pv = r.joints.pelvis;
  f.x = pv[0]; f.vx = r.vel.pelvis[0];
  // settle detection
  let speed = 0;
  for (const n of JOINT_NAMES) speed += Math.hypot(r.vel[n][0], r.vel[n][1], r.vel[n][2]);
  speed /= JOINT_NAMES.length;
  if (r.ticks > 28 && pv[1] < 0.55 && speed < 1.4) r.settle++; else r.settle = 0;
  if (f.hp <= 0) {
    if (r.settle > 55) for (const n of JOINT_NAMES) { r.vel[n][0] = r.vel[n][1] = r.vel[n][2] = 0; }
    return;
  }
  if (anyPhase === 'fight' && r.settle > 20 && r.ticks > 42) {
    // stand up
    const opp = st.f[1 - i];
    f.rag = null; f.state = 'getup'; f.stateTicks = 0; f.invuln = Math.max(f.invuln, 36);
    f.x = clamp(pv[0], -ARENA_HALF, ARENA_HALF); f.vx = 0; f.stun = 0; f.combo = 0; f.comboDmg = 0; f.hitMove = null; f.burstKind = null;
    f.facing = (opp.x >= f.x ? 1 : -1) as 1 | -1;
    ev.push({ type: 'getup', fighter: i });
  }
}

function resolveAttack(st: MatchState, i: number, ev: SimEvent[]) {
  const f = st.f[i], t = st.f[1 - i];
  if (st.phase !== 'fight') return;
  if (f.state !== 'attack' || !f.attack || f.hitDone) return;
  const mv = MOVES[f.char][f.attack];
  if (f.attackTicks < mv.startup || f.attackTicks >= mv.startup + mv.active) return;
  if (t.invuln > 0 || t.rag || t.hp <= 0) return;
  const awakened = isAwakened(f);
  const dxf = (t.x - f.x) * f.facing;
  const dist = Math.abs(t.x - f.x);
  const bonus = awakened ? (mv.heavy ? 0.5 : 0.15) : 0;
  let reach = mv.range + bonus;
  let ok = dxf >= -0.35 && dist <= reach;
  // Cable's slam hits everything on the rooftop floor within its shock radius
  if (mv.id === 'heavy' && f.char === 1) ok = dist <= reach + 0.75 && dxf >= -reach * 0.8;
  // Rook tendril reaches far in front
  if (mv.id === 'heavy' && f.char === 0) ok = dxf >= -0.2 && dxf <= reach && dist <= reach + 0.35;
  if (!ok) return;
  f.hitDone = true;

  const dir = f.facing;
  const hx = t.x - dir * 0.25, hy = t.char === 0 ? 1.32 : 1.16, hz = 0.2;
  const blocking = isBlocking(t) && (f.x - t.x) * t.facing > -0.2;

  // ---- Perfect parry ----
  if (blocking && t.parryTicks > 0) {
    t.parryTicks = 0; t.meter = Math.min(AWAKEN_COST, t.meter + 18);
    startHit(f, 36, -dir * 4.5, 'light3');
    f.x = clamp(f.x - dir * 0.35, -ARENA_HALF, ARENA_HALF);
    ev.push({ type: 'parry', attacker: i, target: 1 - i, x: hx, y: hy });
    st.hitstop = 9;
    return;
  }
  // ---- Block ----
  if (blocking) {
    const dmg = Math.max(1, Math.round(mv.damage * (awakened ? 1.3 : 1) * 0.12));
    t.hp = Math.max(0, t.hp - dmg);
    t.x = clamp(t.x + dir * (mv.heavy ? 0.9 : 0.38), -ARENA_HALF, ARENA_HALF);
    f.x = clamp(f.x - dir * 0.16, -ARENA_HALF, ARENA_HALF);
    if (!isAwakened(t)) t.meter = Math.min(AWAKEN_COST, t.meter + 4);
    if (!isAwakened(f)) f.meter = Math.min(AWAKEN_COST, f.meter + 2);
    ev.push({ type: 'block', attacker: i, target: 1 - i, x: hx, y: hy, heavy: mv.heavy });
    st.hitstop = mv.heavy ? 8 : 4;
    if (t.hp <= 0) ko(st, i, 1 - i, dir, mv, ev);
    return;
  }

  // ---- Clean hit ----
  const comboBefore = t.combo;
  const scaling = Math.max(0.42, Math.pow(0.86, comboBefore));
  const dmg = Math.max(2, Math.round(mv.damage * (awakened ? 1.3 : 1) * scaling));
  t.hp = Math.max(0, t.hp - dmg);
  t.combo = comboBefore + 1; t.comboDmg += dmg;
  const stunAdd = awakened ? 3 : 0;
  const weight = t.char === 1 ? 0.9 : 1.04;
  if (!isAwakened(f)) f.meter = Math.min(AWAKEN_COST, f.meter + dmg * 0.85);
  if (!isAwakened(t)) t.meter = Math.min(AWAKEN_COST, t.meter + dmg * 0.5);
  const pushVx = dir * mv.push * weight;
  const koNow = t.hp <= 0;
  ev.push({ type: 'hit', attacker: i, target: 1 - i, move: mv.id, dmg, x: hx, y: hy, heavy: mv.heavy, combo: t.combo, ko: koNow, awakened });
  st.hitstop = Math.max(st.hitstop, mv.heavy ? 13 : mv.id === 'light3' ? 9 : mv.id === 'light2' ? 5 : 4 + (comboBefore > 0 ? 1 : 0) + (awakened ? 1 : 0));

  if (koNow) {
    ko(st, i, 1 - i, dir, mv, ev);
    return;
  }
  if (mv.launch) {
    launchRagdoll(st, 1 - i, dir, mv.launchVx * (awakened ? 1.18 : 1), mv.launchVy * (awakened ? 1.1 : 1) + (t.char === 1 ? -0.6 : 0), ev);
  } else {
    startHit(t, mv.hitStun + stunAdd, pushVx, mv.id);
    t.x = clamp(t.x + dir * (mv.id === 'light3' ? 0.4 : 0.05), -ARENA_HALF, ARENA_HALF);
  }
}

function ko(st: MatchState, attacker: number, target: number, dir: number, mv: MoveDef, ev: SimEvent[]) {
  const f = st.f[attacker], t = st.f[target];
  // Always launch the loser into a ragdoll, even for light finishers.
  const vx = dir * (mv.launch ? mv.launchVx * 1.15 : 7.2 + Math.min(3, t.combo * 0.4));
  const vy = mv.launch ? mv.launchVy * 1.04 : 5.6;
  // make sure pose FK uses the current state before switching
  launchRagdoll(st, target, dir, vx, vy, ev);
  f.roundsWon++;
  st.winner = attacker as 0 | 1;
  st.phase = 'finisher'; st.phaseTicks = 0; st.hitstop = Math.max(st.hitstop, 14);
  ev.push({ type: 'ko', winner: attacker, loser: target, x: t.x, y: 1.2 });
  // winner recovers to idle
  f.state = 'idle'; f.stateTicks = 0; f.attack = null; f.attackTicks = 0; f.vx = 0; f.chainQueued = false; f.buf = 0; f.bufTicks = 0; f.hitMove = null; f.burstKind = null;
  f.invuln = 999;
}

// Compact snapshot helpers for the online room.
export function cloneState(st: MatchState): MatchState { return JSON.parse(JSON.stringify(st)) as MatchState; }
export function phaseLabel(st: MatchState): string {
  if (st.phase === 'intro') return 'ROUND ' + st.round;
  if (st.phase === 'finisher') return 'K.O.';
  return '';
}
