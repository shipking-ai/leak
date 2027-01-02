// Authoritative, deterministic fighting simulation. Runs in the browser for local play and in the
// Cloudflare Worker referee for online rooms. Pure TypeScript, no DOM or GL dependencies.
import { clamp, lerp } from './engine/math';
import { CHAIN, CharId, MoveDef, MoveId, MOVES, moveTotal, THROW_RANGE } from './game/moves';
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

export const IN_LEFT = 1, IN_RIGHT = 2, IN_BLOCK = 4, IN_LIGHT = 8, IN_HEAVY = 16, IN_DASH = 32, IN_AWAKEN = 64, IN_BREAK = 128, IN_JUMP = 256, IN_AIR_DASH = 512;
const PRESS_MASK = IN_LIGHT | IN_HEAVY | IN_DASH | IN_AWAKEN | IN_BREAK | IN_JUMP | IN_AIR_DASH;

// BLASTFORGE tuning (the only fighter with these extra rules).
export const FORGE_AWAKEN_TICKS = 480; // about 8 seconds
const FORGE_DRAIN_PER_TICK = 2 / 60; // -2 HP per second, visible on the HUD
const FORGE_AWAKEN_MIN_HP = 15;
const FORGE_VULN = 1.12; // takes 12% more damage while the core is out
const FORGE_PATCH_TICKS = 120; // 2 seconds
const FORGE_PATCH_TICK = 15; // damage tick every 0.25 s
const FORGE_PATCH_DMG = 1.5;
const FORGE_PATCH_R = 1.8;
const FORGE_PATCH_R_AW = 2.5;
// CIPHER tuning (fighter 4).
export const CIPHER_HP = 90;
export const CIPHER_AWAKEN_TICKS = 480; // 8 seconds, same length as Blastforge
const CIPHER_VULN = 1.2; // takes 20% more damage while SHATTERED CODE is active
const CIPHER_REWRITE_CD = 84; // Rewrite Step cooldown ticks
const CIPHER_REWRITE_CD_AW = 42; // halved while SHATTERED CODE is active
const CIPHER_REWRITE_RANGE = 3.6; // max target distance for the teleport
const CIPHER_REWRITE_TICK = 11; // teleport on the last startup tick (heavy startup is 12)
const CIPHER_REWRITE_GAP = 1.05; // landing distance behind the target
const CIPHER_REWRITE_BLOCK_LOCK = 20; // extra recovery when Rewrite Step is blocked
const CIPHER_COUNTER_LAUNCH_VX = 4.6;
const CIPHER_COUNTER_LAUNCH_VY = 6.0;
const CIPHER_DIVE_BLOCK_LOCK = 18; // extra recovery when the shard dive is blocked
const CIPHER_DIVE_BOUNCE_VX = 3.0;
const CIPHER_DIVE_BOUNCE_VY = 8.4;
const CIPHER_ECHO_DELAY = 20; // echo shard delay in fight ticks
const CIPHER_ECHO_FACTOR = 0.3; // echo damage = 30% of the landed hit
const CIPHER_ECHO_MAX = 3; // queued echoes per fighter
/** how long a perfect parry stays good for a Payback */
const PAY_T = 110;
const DASH_INVULN: Record<CharId, number> = [7, 5, 5, 9, 5, 7, 7, 5, 8, 8, 5, 10, 11, 7, 9, 6, 9, 6, 9, 8, 9, 8, 9, 10, 8, 8, 9, 9, 9, 9, 8, 9, 8, 8, 9, 8, 9, 9];
const DASH_CD: Record<CharId, number> = [18, 24, 40, 16, 24, 17, 18, 26, 18, 16, 26, 14, 12, 19, 15, 22, 15, 25, 16, 18, 18, 18, 18, 14, 18, 18, 18, 17, 18, 18, 21, 17, 19, 18, 17, 18, 17, 17];
const DASH_DUR: Record<CharId, number> = [14, 16, 24, 12, 16, 13, 14, 16, 13, 13, 16, 13, 13, 14, 12, 15, 12, 17, 13, 13, 13, 13, 13, 12, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13];
const DASH_MOVE: Record<CharId, number> = [14, 16, 15, 12, 16, 13, 14, 16, 13, 13, 16, 13, 13, 14, 12, 15, 12, 17, 13, 13, 13, 13, 13, 12, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13, 13];
const DASH_SPEED: Record<CharId, number> = [25, 20, 26, 30, 22, 28, 26, 20, 28, 28, 21, 30, 32, 25, 30, 23, 29, 21, 28, 27, 27, 26, 27, 31, 25, 25, 27, 27, 26, 27, 22, 28, 25, 25, 28, 25, 27, 28];
const RUN_SPEED: Record<CharId, number> = [6.3, 4.7, 5.2, 6.8, 5.2, 6.5, 6.2, 4.9, 5.9, 6.6, 4.8, 6.8, 7.2, 6.1, 7, 5.5, 6.9, 4.9, 6.5, 6.2, 6.1, 5.9, 5.9, 7, 5.8, 5.8, 6.0, 6.1, 5.9, 6.0, 5.1, 6.4, 5.6, 5.8, 6.3, 5.8, 6.1, 6.4];

export function maxHp(char: CharId): number { return char === 3 ? CIPHER_HP : HP_MAX; }
export function awakenMaxTicks(char: CharId): number { return char === 2 ? FORGE_AWAKEN_TICKS : char === 3 ? CIPHER_AWAKEN_TICKS : AWAKEN_TICKS; }
export function dashCooldown(char: CharId): number { return DASH_CD[char]; }
export function isForge(char: CharId): boolean { return char === 2; }

export type Phase = 'intro' | 'fight' | 'finisher' | 'roundOver' | 'matchOver';
export type FState = 'idle' | 'block' | 'attack' | 'dash' | 'hit' | 'ragdoll' | 'getup' | 'awaken' | 'ko' | 'airslam';

export interface RagState { joints: Joints; vel: Record<JointName, [number, number, number]>; ticks: number; settle: number; }

export interface FighterState {
  char: CharId;
  x: number; z: number; vx: number; facing: 1 | -1;
  y: number; vy: number; airDashes: number; airAttack: boolean;
  hp: number; meter: number; roundsWon: number;
  state: FState; stateTicks: number;
  attack: MoveId | null; attackTicks: number; hitDone: boolean; chainQueued: boolean;
  hitMove: MoveId | null; burstKind: 'awaken' | 'breaker' | null;
  stun: number; /** ticks left to cash a perfect parry in */ pay?: number; parryTicks: number; dashCd: number; invuln: number; awakenTicks: number;
  patchX: number | null; patchTicks: number; patchR: number;
  combo: number; comboDmg: number;
  buf: number; bufTicks: number;
  rag: RagState | null;
  // CIPHER state. Plain serialisable data only; default/empty for every other fighter.
  rewriteCd: number; recoverLock: number; echoes: EchoShard[];
}

// One queued SHATTERED CODE echo shard.
export interface EchoShard { t: number; d: number; m: MoveId; }

export interface MatchState {
  tick: number; phase: Phase; phaseTicks: number; round: number; timer: number;
  winner: -1 | 0 | 1; hitstop: number; rng: number;
  f: [FighterState, FighterState];
}

export type SimEvent =
  | { type: 'swing'; attacker: number; move: MoveId; heavy: boolean }
  | { type: 'strike'; attacker: number; move: MoveId; x: number; y: number; heavy: boolean }
  | { type: 'heavy_impact'; attacker: number }
  | { type: 'jumpslam'; attacker: number; x: number; y: number }
  | { type: 'rewrite'; attacker: number; fromX: number; x: number; y: number }
  | { type: 'echo'; attacker: number; target: number; dmg: number; move: MoveId; x: number; y: number; ko: boolean }
  | { type: 'dive'; attacker: number; x: number; y: number }
  | { type: 'burn'; attacker: number; target: number; x: number; y: number; dmg: number }
  | { type: 'dash'; attacker: number }
  | { type: 'hit'; attacker: number; target: number; move: MoveId; dmg: number; x: number; y: number; heavy: boolean; combo: number; ko: boolean; awakened: boolean; payback?: boolean }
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

export function makeFighter(char: CharId, x: number, facing: 1 | -1): FighterState {
  return {
    char, x, z: 0, vx: 0, facing, y: 0, vy: 0, airDashes: 0, airAttack: false, hp: maxHp(char), meter: 0, roundsWon: 0,
    state: 'idle', stateTicks: 0, attack: null, attackTicks: 0, hitDone: false, chainQueued: false,
    hitMove: null, burstKind: null,
    stun: 0, parryTicks: 0, dashCd: 0, invuln: 0, awakenTicks: 0,
    patchX: null, patchTicks: 0, patchR: 0,
    combo: 0, comboDmg: 0, buf: 0, bufTicks: 0, rag: null,
    rewriteCd: 0, recoverLock: 0, echoes: [],
  };
}

export function createMatch(p1Char: CharId = 0, p2Char: CharId = 1, seed = 0x1eafc0de): MatchState {
  const s: MatchState = {
    tick: 0, phase: 'intro', phaseTicks: 0, round: 1, timer: ROUND_TICKS, winner: -1, hitstop: 0, rng: seed >>> 0,
    f: [makeFighter(p1Char, -3.1, 1), makeFighter(p2Char, 3.1, -1)],
  };
  return s;
}

export function resetFighterForRound(f: FighterState, x: number, facing: 1 | -1) {
  f.x = x; f.z = 0; f.vx = 0; f.facing = facing; f.y = 0; f.vy = 0; f.airDashes = 0; f.airAttack = false; f.hp = maxHp(f.char); f.state = 'idle'; f.stateTicks = 0;
  f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false;
  f.hitMove = null; f.burstKind = null;
  f.stun = 0; f.parryTicks = 0; f.dashCd = 0; f.invuln = 0; f.awakenTicks = 0;
  f.patchX = null; f.patchTicks = 0; f.patchR = 0;
  f.combo = 0; f.comboDmg = 0; f.buf = 0; f.bufTicks = 0; f.rag = null;
  f.rewriteCd = 0; f.recoverLock = 0; f.echoes = [];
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

// Room rows and snapshots written before CIPHER existed do not carry the CIPHER fields. Fill the
// defaults once at the sim entry point, so every read below sees plain numbers and an array. A
// normal state already has them, so its bytes never change.
export function hydrateState(st: MatchState): void {
  for (const f of st.f) {
    if (!Number.isFinite(f.rewriteCd)) f.rewriteCd = 0;
    if (!Number.isFinite(f.recoverLock)) f.recoverLock = 0;
    if (!Array.isArray(f.echoes)) f.echoes = [];
  }
}

export function stepMatch(st: MatchState, masks: [number, number]): SimEvent[] {
  hydrateState(st);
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
    applyEchoes(st, ev);
    if (st.phase === 'fight') resolveAttack(st, 0, ev);
    if (st.phase === 'fight') resolveAttack(st, 1, ev);
    if (st.phase === 'fight') applyPatches(st, ev);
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
  f.hitMove = null; f.burstKind = null; f.airAttack = false; f.recoverLock = 0;
}

// CIPHER Rewrite Step: spends the cooldown and starts the heavy. Returns false while on cooldown.
function startCipherHeavy(f: FighterState): boolean {
  if ((f.rewriteCd ?? 0) > 0) return false;
  f.rewriteCd = isAwakened(f) ? CIPHER_REWRITE_CD_AW : CIPHER_REWRITE_CD;
  startAttack(f, 'heavy');
  return true;
}

// CIPHER Rewrite Step teleport: appears behind the target at the end of the telegraph.
function rewriteStep(st: MatchState, i: number, ev: SimEvent[]) {
  const f = st.f[i], t = st.f[1 - i];
  const fromX = f.x;
  const behind = t.x >= f.x ? 1 : -1;
  f.x = clamp(t.x + behind * CIPHER_REWRITE_GAP, -ARENA_HALF, ARENA_HALF);
  f.vx = 0;
  // Face the target; when both clamp to the same wall coordinate, split the same way separate() will.
  f.facing = f.x > t.x ? -1 : f.x < t.x ? 1 : (i === 0 ? 1 : -1);
  ev.push({ type: 'rewrite', attacker: i, fromX, x: f.x, y: 0 });
}

function clearBuffer(f: FighterState) { f.buf = 0; f.bufTicks = 0; }

function startHit(f: FighterState, stun: number, vx: number, hitMove: MoveId | null = null) {
  f.state = 'hit'; f.stateTicks = 0; f.stun = stun; f.vx = vx; f.attack = null; f.chainQueued = false; f.parryTicks = 0; f.hitDone = false;
  f.hitMove = hitMove; f.burstKind = null; f.airAttack = false; f.recoverLock = 0;
}

function startDash(st: MatchState, i: number, ev: SimEvent[]) {
  const f = st.f[i];
  f.state = 'dash'; f.stateTicks = 0; f.attack = null; f.invuln = Math.max(f.invuln, DASH_INVULN[f.char]);
  f.hitMove = null; f.burstKind = null; f.airAttack = false; f.recoverLock = 0;
  f.dashCd = DASH_CD[f.char]; clearBuffer(f);
  ev.push({ type: 'dash', attacker: i });
}

function tickFighter(st: MatchState, i: number, mask: number, ev: SimEvent[]) {
  const f = st.f[i], o = st.f[1 - i];
  if (f.dashCd > 0) f.dashCd--;
  if (f.rewriteCd > 0) f.rewriteCd--;
  if (f.invuln > 0) f.invuln--;
  if (f.parryTicks > 0) f.parryTicks--; if (f.pay) f.pay = f.state === 'hit' ? 0 : f.pay - 1;
  if (f.bufTicks > 0) { f.bufTicks--; if (f.bufTicks === 0) f.buf &= ~PRESS_MASK; }
  if (f.patchTicks > 0) { f.patchTicks--; if (f.patchTicks <= 0) { f.patchX = null; f.patchR = 0; } }
  if (f.awakenTicks > 0) {
    f.awakenTicks--;
    // BLASTFORGE cost: the removed core drains 2 HP per second while Awakened (stops at 1 HP).
    if (f.char === 2) f.hp = Math.max(1, f.hp - FORGE_DRAIN_PER_TICK);
    if (f.awakenTicks === 0) { ev.push({ type: 'awaken_end', fighter: i }); if (f.char === 3) f.echoes = []; if (f.state === 'idle') f.stateTicks = 0; }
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
    f.burstKind = 'breaker'; f.hitMove = null; f.airAttack = false; f.recoverLock = 0;
    const forge = f.char === 2;
    o.state = 'hit'; o.stateTicks = 0; o.stun = forge ? 32 : 28; o.attack = null; o.chainQueued = false;
    o.vx = (o.x >= f.x ? 1 : -1) * (forge ? 10.8 : 8.5); o.invuln = 0; o.hitDone = false; o.hitMove = 'light3'; o.burstKind = null; o.airAttack = false;
    ev.push({ type: 'breaker', attacker: i, target: 1 - i, x: (f.x + o.x) / 2, y: 1.2 });
    st.hitstop = 8;
    return;
  }

  const actionable = f.state === 'idle' || f.state === 'block';
  if (actionable) {
    f.facing = o.x >= f.x ? 1 : -1;
    const grounded = f.y <= 0.001 && f.vy === 0;
    if (grounded && (f.buf & IN_AWAKEN) && f.meter >= AWAKEN_COST && f.awakenTicks <= 0) {
      if (f.char === 2 && f.hp < FORGE_AWAKEN_MIN_HP) {
        // BLASTFORGE cannot Awaken below 15 HP.
        f.buf &= ~IN_AWAKEN;
      } else {
        f.buf &= ~IN_AWAKEN; f.meter = 0; f.awakenTicks = awakenMaxTicks(f.char);
        f.state = 'awaken'; f.stateTicks = 0; f.invuln = 34; f.attack = null; f.vx = 0; f.hitMove = null; f.burstKind = 'awaken'; f.recoverLock = 0; clearBuffer(f);
        // Awakening burst pushes the opponent away
        const dir = o.x >= f.x ? 1 : -1;
        if (o.rag) { /* leave them */ } else if (o.state !== 'block') { o.state = 'hit'; o.stateTicks = 0; o.stun = 22; o.vx = dir * 9.5; o.attack = null; o.hitMove = null; o.burstKind = null; o.airAttack = false; }
        else { o.x = clamp(o.x + dir * 1.3, -ARENA_HALF, ARENA_HALF); }
        ev.push({ type: 'awaken', fighter: i });
        st.hitstop = 10;
        return;
      }
    }
    if (grounded) {
      if (f.buf & IN_JUMP) {
        // Shared jump control: Space for P1, ArrowUp for P2. One air-dash per jump.
        f.buf &= ~IN_JUMP; f.state = 'idle'; f.stateTicks = 0; f.parryTicks = 0;
        f.vy = 12.2; f.y = 0.02; f.airDashes = 1;
        return;
      }
      if (f.buf & IN_DASH) {
        if (f.dashCd <= 0) { f.buf &= ~IN_DASH; startDash(st, i, ev); return; }
      }
      // Holding block turns the attack buttons into command moves: heavy = launcher, light up close = throw.
      if ((mask & IN_BLOCK) && (f.buf & IN_HEAVY)) { clearBuffer(f); startAttack(f, 'launcher'); return; }
      if ((mask & IN_BLOCK) && (f.buf & IN_LIGHT) && Math.abs(o.x - f.x) <= THROW_RANGE) { clearBuffer(f); startAttack(f, 'throw'); return; }
      if (f.buf & IN_HEAVY) {
        if (f.char === 3) {
          // Rewrite Step is unavailable while on cooldown; the press is dropped, not buffered.
          if ((f.rewriteCd ?? 0) > 0) { f.buf &= ~IN_HEAVY; }
          else { clearBuffer(f); startCipherHeavy(f); return; }
        } else { clearBuffer(f); startAttack(f, 'heavy'); return; }
      }
      if (f.buf & IN_LIGHT) { clearBuffer(f); startAttack(f, 'light1'); return; }
      // block / movement
      if (mask & IN_BLOCK) {
        if (f.state !== 'block') { f.state = 'block'; f.stateTicks = 0; f.parryTicks = 10; }
        f.vx = 0;
      } else {
        if (f.state === 'block') { f.state = 'idle'; f.stateTicks = 0; f.parryTicks = 0; }
        const dir = ((mask & IN_RIGHT) ? 1 : 0) - ((mask & IN_LEFT) ? 1 : 0);
        const maxSpeed = RUN_SPEED[f.char] * speedMul;
        const target = dir * maxSpeed;
        f.vx = lerp(f.vx, target, dir !== 0 ? 0.3 : 0.45);
        f.x += f.vx * TICK;
      }
      return;
    }
    // ---- airborne (shared jump) ----
    if (f.char === 3 && (f.buf & IN_HEAVY) && f.y > 0.3) {
      // CIPHER shard dive: diagonal falling strike; rebounds off a clean hit.
      clearBuffer(f); f.state = 'airslam'; f.stateTicks = 0; f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false; f.parryTicks = 0;
      f.hitMove = null; f.burstKind = null; f.airAttack = false; f.recoverLock = 0;
      f.vy = -22; f.vx = f.facing * 5.5;
      return;
    }
    if (f.char === 2 && (f.buf & IN_HEAVY) && f.y > 0.3) {
      // Falling gauntlet slam.
      clearBuffer(f); f.state = 'airslam'; f.stateTicks = 0; f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false; f.parryTicks = 0;
      f.hitMove = null; f.burstKind = null; f.airAttack = false;
      f.vy = -19; f.vx = f.facing * 3.0;
      return;
    }
    if (f.buf & IN_LIGHT) {
      // Jump-in strike: keeps the jump arc and ends on landing.
      const vx = f.vx; clearBuffer(f); startAttack(f, 'air'); f.vx = vx;
      return;
    }
    if (((f.buf & IN_AIR_DASH) || (f.buf & IN_DASH)) && f.airDashes > 0) {
      // Shift (P1) or dash key (P2) in the air: one air-dash per jump.
      f.buf &= ~(IN_DASH | IN_AIR_DASH); f.airDashes--;
      f.state = 'dash'; f.stateTicks = 0; f.attack = null; f.hitMove = null; f.burstKind = null; f.parryTicks = 0; f.airAttack = false; f.recoverLock = 0;
      f.vy = 0; f.vx = f.facing * DASH_SPEED[f.char] * 0.9 * speedMul; f.invuln = Math.max(f.invuln, 5); f.dashCd = Math.max(f.dashCd, 8);
      ev.push({ type: 'dash', attacker: i });
      return;
    }
    const dir = ((mask & IN_RIGHT) ? 1 : 0) - ((mask & IN_LEFT) ? 1 : 0);
    const target = dir * RUN_SPEED[f.char] * speedMul * 0.72;
    f.vx = lerp(f.vx, target, dir !== 0 ? 0.24 : 0.14);
    f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    f.vy -= 34 * TICK; f.y += f.vy * TICK;
    if (f.y <= 0) { f.y = 0; f.vy = 0; f.airDashes = 0; f.vx *= 0.5; }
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

  if (f.state === 'airslam') {
    f.vy -= 42 * TICK; f.y += f.vy * TICK;
    f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    if (f.y <= 0) {
      f.y = 0; f.vy = 0; f.vx = 0; f.airDashes = 0;
      f.state = 'attack'; f.attack = 'heavy'; f.airAttack = true;
      const hm = MOVES[f.char].heavy;
      f.attackTicks = hm.startup + hm.active - 2; f.stateTicks = 0; f.hitDone = false; f.chainQueued = false; f.buf = 0; f.bufTicks = 0;
      if (f.char === 3) ev.push({ type: 'dive', attacker: i, x: f.x, y: 0 });
      else ev.push({ type: 'jumpslam', attacker: i, x: f.x, y: 0 });
    }
    return;
  }

  if (f.state === 'dash') {
    const airDash = f.y > 0.001;
    // BLASTFORGE cannot cancel the last 9 ticks of the dash (recovery is punishable).
    const canCancel = !airDash && (f.char !== 2 || f.stateTicks <= 6);
    if (f.buf & IN_LIGHT) { if (canCancel) { clearBuffer(f); startAttack(f, 'light1'); f.vx = 0; return; } }
    if (f.buf & IN_HEAVY) {
      if (canCancel) {
        if (f.char === 3) {
          if ((f.rewriteCd ?? 0) <= 0) { clearBuffer(f); startCipherHeavy(f); f.vx = 0; return; }
        } else { clearBuffer(f); startAttack(f, 'heavy'); f.vx = 0; return; }
      }
    }
    const dur = DASH_DUR[f.char], moveDur = DASH_MOVE[f.char];
    if (f.stateTicks <= moveDur) {
      const u = f.stateTicks / moveDur;
      const decay = f.char === 2 ? 0.6 : 0.72;
      const sp = DASH_SPEED[f.char] * speedMul * (1 - u * decay) * (airDash ? 0.9 : 1);
      f.vx = f.facing * sp;
      f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    } else {
      f.vx = 0;
    }
    if (f.stateTicks >= dur) { f.state = 'idle'; f.stateTicks = 0; f.vx = 0; if (airDash) f.vy = -3; }
    return;
  }

  if (f.state === 'attack') {
    const mv = MOVES[f.char][f.attack ?? 'light1'];
    // chain queuing
    if ((f.buf & IN_LIGHT) && !f.chainQueued && CHAIN[mv.id] && f.attackTicks >= Math.max(1, mv.startup - 1)) {
      f.chainQueued = true; f.buf &= ~IN_LIGHT;
    }
    // A connected light1 / light2 cancels into the launcher (hold block + heavy).
    if (f.hitDone && (mv.id === 'light1' || mv.id === 'light2') && (mask & IN_BLOCK) && (f.buf & IN_HEAVY) && f.attackTicks >= mv.startup + mv.active) {
      clearBuffer(f); startAttack(f, 'launcher');
      return;
    }
    f.attackTicks++;
    if (f.attackTicks === 1) ev.push({ type: 'swing', attacker: i, move: mv.id, heavy: mv.heavy || mv.id === 'light3' });
    // lunge forward during startup (each move has its own step length)
    if (mv.id === 'air') {
      f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
      f.vy -= 34 * TICK; f.y += f.vy * TICK;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0; f.airDashes = 0; f.vx = 0;
        f.state = 'idle'; f.stateTicks = 0; f.attack = null; f.chainQueued = false; f.hitMove = null;
        return;
      }
    } else if (f.attackTicks <= mv.startup) {
      f.vx = f.facing * mv.lunge * 60;
      f.x = clamp(f.x + f.facing * mv.lunge, -ARENA_HALF, ARENA_HALF);
    } else {
      f.vx = 0;
    }
    // CIPHER Rewrite Step: glitch behind the opponent on the last telegraph tick.
    if (f.char === 3 && f.attack === 'heavy' && !f.airAttack && f.attackTicks === CIPHER_REWRITE_TICK) {
      const canRewrite = o.hp > 0 && !o.rag && o.y <= 0.6 && Math.abs(o.x - f.x) <= CIPHER_REWRITE_RANGE;
      if (canRewrite) rewriteStep(st, i, ev);
    }
    // release frame: the active window starts here, so the visible strike lands with the hitbox
    if (f.attackTicks === mv.startup) {
      ev.push({
        type: 'strike', attacker: i, move: mv.id, heavy: mv.heavy || mv.id === 'light3',
        x: clamp(f.x + f.facing * mv.fxReach, -11, 11), y: f.char === 0 ? 1.3 : f.char === 1 ? 1.12 : 1.2,
      });
    }
    if (f.attackTicks === mv.startup + 1 && mv.heavy) {
      if (f.char === 2 && !f.airAttack) {
        // Molten ground slam leaves one burning patch (2 s); it is bigger while Awakened.
        f.patchX = clamp(f.x + f.facing * 1.15, -ARENA_HALF, ARENA_HALF);
        f.patchTicks = FORGE_PATCH_TICKS;
        f.patchR = f.awakenTicks > 0 ? FORGE_PATCH_R_AW : FORGE_PATCH_R;
      }
      ev.push({ type: 'heavy_impact', attacker: i });
    }
    const total = moveTotal(mv);
    const nextMove = f.chainQueued ? CHAIN[mv.id] : null;
    // On a connected light, cancel the recovery into the next chain hit for a tight 3-hit string.
    if (nextMove && f.hitDone && f.attackTicks >= mv.startup + mv.active) {
      startAttack(f, nextMove);
    } else if (f.attackTicks >= total) {
      if (nextMove) { startAttack(f, nextMove); }
      else if (f.recoverLock > 0) {
        // Extra recovery after a blocked Rewrite Step or blocked shard dive.
        f.recoverLock--;
        f.attackTicks = total;
        f.vx = 0;
      } else { f.state = 'idle'; f.stateTicks = 0; f.attack = null; f.chainQueued = false; if (mv.id !== 'air') f.vx = 0; f.hitMove = null; f.airAttack = false; }
    }
    // no extra movement from held input while attacking
    return;
  }

  if (f.state === 'hit') {
    f.vx *= 0.86;
    f.x = clamp(f.x + f.vx * TICK, -ARENA_HALF, ARENA_HALF);
    // A fighter caught in the air (for example by CIPHER's NULL POINTER swap) still falls during hitstun.
    // Grounded hits have y = 0 and vy = 0, so nothing changes for them.
    if (f.y > 0 || f.vy !== 0) { f.vy -= 34 * TICK; f.y += f.vy * TICK; if (f.y <= 0) { f.y = 0; f.vy = 0; } }
    f.stun--;
    if (f.stun <= 0) { f.state = 'idle'; f.stateTicks = 0; f.vx = 0; f.combo = 0; f.comboDmg = 0; f.hitMove = null; f.airAttack = false; }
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
  t.vx = vx; t.x = clamp(j.pelvis[0], -ARENA_HALF, ARENA_HALF); t.combo = 0; t.comboDmg = 0; t.parryTicks = 0; t.airAttack = false; t.airDashes = 0; t.recoverLock = 0;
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
  const jumpSlam = f.airAttack && f.attack === 'heavy';
  const baseMv = MOVES[f.char][f.attack];
  // Falling gauntlet slam: lighter than the ground slam, treated as a finisher-strength hit.
  // CIPHER's shard dive uses its own lighter hit data.
  const mv: MoveDef = jumpSlam
    ? (f.char === 3
      ? { ...baseMv, id: 'light3', damage: 10, range: 2.1, hitStun: 22, push: 3.6, launch: false, launchVx: 0, launchVy: 0, heavy: false, fxReach: 1.8, active: 3, recovery: 18 }
      : { ...baseMv, id: 'light3', damage: 14, range: 2.45, hitStun: 26, push: 4.8, launch: false, launchVx: 0, launchVy: 0, heavy: false, fxReach: 2.0, active: 3, recovery: 20 })
    : baseMv;
  if (f.attackTicks < baseMv.startup || f.attackTicks >= baseMv.startup + baseMv.active) return;
  if (t.invuln > 0 || t.rag || t.hp <= 0) return;
  const awakened = isAwakened(f);
  const dxf = (t.x - f.x) * f.facing;
  const dist = Math.abs(t.x - f.x);
  const bonus = awakened ? (mv.heavy ? 0.5 : 0.15) : 0;
  let reach = mv.range + bonus;
  let ok = dxf >= -0.35 && dist <= reach;
  if (!jumpSlam) {
    // Cable's slam hits everything on the rooftop floor within its shock radius
    if (mv.id === 'heavy' && f.char === 1) ok = dist <= reach + 0.75 && dxf >= -reach * 0.8;
    // Rook tendril reaches far in front
    if (mv.id === 'heavy' && f.char === 0) ok = dxf >= -0.2 && dxf <= reach && dist <= reach + 0.35;
    // Blastforge's molten slam covers a wide floor shock in front and around the landing point
    if (mv.id === 'heavy' && f.char === 2) ok = dist <= reach + 0.35 && dxf >= -reach * 0.45;
  } else {
    ok = dxf >= -0.45 && dist <= reach + 0.2;
    if (t.y > 0.6) return; // the falling gauntlet only hits near the floor
  }
  // Height rules: a strike on the ground passes under a jumping opponent. Launchers and heavies reach up.
  if (mv.id === 'air') ok = ok && Math.abs(t.y - f.y) < 1.7;
  else if (mv.id === 'throw') ok = dxf >= -0.2 && dist <= reach && t.y <= 0.05 && t.state !== 'hit' && t.state !== 'getup';
  else if (!jumpSlam && !mv.heavy && mv.id !== 'launcher' && t.y > 1.3) ok = false;
  if (!ok) return;
  f.hitDone = true;

  const dir = f.facing;
  const hx = t.x - dir * 0.25, hy = jumpSlam ? 0.5 : t.char === 0 ? 1.32 : t.char === 1 ? 1.16 : 1.22, hz = 0.2;
  const blocking = mv.id !== 'throw' && isBlocking(t) && (f.x - t.x) * t.facing > -0.2;
  // CIPHER light3 launches only when it catches an opponent mid-attack (startup or active frames).
  const tAtk = t.state === 'attack' && t.attack ? MOVES[t.char][t.attack] : null;
  const cipherCounter = f.char === 3 && !jumpSlam && mv.id === 'light3' && tAtk !== null && t.attackTicks <= tAtk.startup + tAtk.active;

  // ---- Perfect parry ----
  if (blocking && t.parryTicks > 0) {
    if (t.char === 3) {
      // CIPHER's perfect parry is NULL POINTER: swap places, no damage, +18 meter.
      t.parryTicks = 0; t.pay = PAY_T; t.meter = Math.min(AWAKEN_COST, t.meter + 18);
      const attackerX = f.x;
      f.x = t.x; t.x = attackerX;
      f.facing = (t.x >= f.x ? 1 : -1) as 1 | -1;
      t.facing = (f.x >= t.x ? 1 : -1) as 1 | -1;
      startHit(f, 36, 0, 'light3');
      ev.push({ type: 'parry', attacker: i, target: 1 - i, x: hx, y: hy });
      st.hitstop = 9;
      return;
    }
    // BLASTFORGE's perfect parry is CORE FLARE: more push, more meter, a brief flame ring.
    const coreFlare = t.char === 2;
    t.parryTicks = 0; t.pay = PAY_T; t.meter = Math.min(AWAKEN_COST, t.meter + (coreFlare ? 26 : 18));
    startHit(f, coreFlare ? 38 : 36, -dir * (coreFlare ? 7.8 : 4.5), 'light3');
    f.x = clamp(f.x - dir * (coreFlare ? 0.55 : 0.35), -ARENA_HALF, ARENA_HALF);
    ev.push({ type: 'parry', attacker: i, target: 1 - i, x: hx, y: hy });
    st.hitstop = 9;
    return;
  }
  // ---- Block ----
  const vulnT = t.char === 2 && isAwakened(t) ? FORGE_VULN : t.char === 3 && isAwakened(t) ? CIPHER_VULN : 1;
  if (blocking) {
    const dmg = Math.max(1, Math.round(mv.damage * (awakened ? 1.3 : 1) * 0.12 * vulnT));
    t.hp = Math.max(0, t.hp - dmg);
    t.x = clamp(t.x + dir * (mv.heavy ? 0.9 : 0.38), -ARENA_HALF, ARENA_HALF);
    f.x = clamp(f.x - dir * 0.16, -ARENA_HALF, ARENA_HALF);
    if (!isAwakened(t)) t.meter = Math.min(AWAKEN_COST, t.meter + 4);
    if (!isAwakened(f)) f.meter = Math.min(AWAKEN_COST, f.meter + 2);
    ev.push({ type: 'block', attacker: i, target: 1 - i, x: hx, y: hy, heavy: mv.heavy });
    if (f.char === 3) {
      // Rewrite Step and shard dive leave CIPHER open longer when blocked.
      if (jumpSlam) f.recoverLock = CIPHER_DIVE_BLOCK_LOCK;
      else if (mv.id === 'heavy') f.recoverLock = CIPHER_REWRITE_BLOCK_LOCK;
    }
    st.hitstop = mv.heavy ? 8 : 4;
    if (t.hp <= 0) ko(st, i, 1 - i, dir, mv, ev);
    return;
  }

  // ---- Clean hit ----
  const comboBefore = t.combo;
  const scaling = Math.max(0.42, Math.pow(0.86, comboBefore));
  // CIPHER's three-hit light chain is tuned to total 17 (4 + 5 + 8) even as a true combo,
  // so its own light hits skip the combo damage decay; everything else scales as before.
  const cipherLight = f.char === 3 && !jumpSlam && (mv.id === 'light1' || mv.id === 'light2' || mv.id === 'light3');
  const payback = !!f.pay && f.pay > 0; if (payback) f.pay = 0; // a perfect parry pays out on the next clean hit
  const dmg = Math.max(2, Math.round(mv.damage * (awakened ? 1.3 : 1) * (cipherLight ? 1 : scaling) * vulnT) + (payback ? 9 : 0));
  t.hp = Math.max(0, t.hp - dmg);
  t.combo = comboBefore + 1; t.comboDmg += dmg;
  const stunAdd = awakened ? 3 : 0;
  const weight = t.char === 0 ? 1.04 : t.char === 1 ? 0.9 : t.char === 2 ? 0.93 : 0.98;
  if (!isAwakened(f)) f.meter = Math.min(AWAKEN_COST, f.meter + dmg * 0.85);
  if (!isAwakened(t)) t.meter = Math.min(AWAKEN_COST, t.meter + dmg * 0.5);
  const pushVx = dir * mv.push * weight;
  const koNow = t.hp <= 0;
  ev.push({ type: 'hit', attacker: i, target: 1 - i, move: mv.id, dmg, x: hx, y: hy, heavy: mv.heavy, combo: t.combo, ko: koNow, awakened, ...(payback ? { payback } : {}) });
  if (payback) st.hitstop = 18;
  st.hitstop = Math.max(st.hitstop, mv.heavy ? 13 : mv.id === 'launcher' || mv.id === 'throw' ? 11 : mv.id === 'light3' ? 9 : mv.id === 'air' ? 7 : mv.id === 'light2' ? 5 : 4 + (comboBefore > 0 ? 1 : 0) + (awakened ? 1 : 0));

  // SHATTERED CODE: clean light hits queue an echo shard that repeats the hit at 30% damage.
  if (f.char === 3 && awakened && !jumpSlam && (mv.id === 'light1' || mv.id === 'light2' || mv.id === 'light3')) {
    if (!f.echoes) f.echoes = [];
    f.echoes.push({ t: CIPHER_ECHO_DELAY, d: Math.max(1, Math.round(dmg * CIPHER_ECHO_FACTOR)), m: mv.id });
    while (f.echoes.length > CIPHER_ECHO_MAX) f.echoes.shift();
  }

  if (koNow) {
    ko(st, i, 1 - i, dir, mv, ev);
    return;
  }
  // Shard dive rebounds off a clean hit.
  if (jumpSlam && f.char === 3) {
    f.state = 'idle'; f.stateTicks = 0; f.attack = null; f.attackTicks = 0; f.hitDone = false; f.chainQueued = false; f.hitMove = null; f.burstKind = null; f.airAttack = false; f.recoverLock = 0;
    f.y = Math.max(f.y, 0.02); f.vy = CIPHER_DIVE_BOUNCE_VY; f.vx = -dir * CIPHER_DIVE_BOUNCE_VX; f.airDashes = 0;
  }
  if (mv.launch) {
    launchRagdoll(st, 1 - i, dir, mv.launchVx * (awakened ? 1.18 : 1), mv.launchVy * (awakened ? 1.1 : 1) + (t.char === 1 ? -0.6 : 0), ev);
  } else if (cipherCounter) {
    // CIPHER light3 counter-hit: launch (uses light3's stored launch values, unused by normal hits).
    launchRagdoll(st, 1 - i, dir, (mv.launchVx || CIPHER_COUNTER_LAUNCH_VX) * (awakened ? 1.18 : 1), (mv.launchVy || CIPHER_COUNTER_LAUNCH_VY) * (awakened ? 1.1 : 1), ev);
  } else {
    startHit(t, mv.hitStun + stunAdd, pushVx, mv.id);
    t.x = clamp(t.x + dir * (mv.id === 'light3' ? 0.4 : 0.05), -ARENA_HALF, ARENA_HALF);
  }
}

// SHATTERED CODE echo shards: fire after CIPHER_ECHO_DELAY fight ticks. No hitstun, hitstop,
// meter or combo change; fizzle if the target is gone, ragdolled or invulnerable.
function applyEchoes(st: MatchState, ev: SimEvent[]) {
  for (let i = 0; i < 2; i++) {
    const owner = st.f[i], t = st.f[1 - i];
    const list = owner.echoes;
    if (!list || list.length === 0) continue;
    for (let k = 0; k < list.length; k++) {
      const e = list[k];
      e.t--;
      if (e.t > 0) continue;
      list.splice(k, 1); k--;
      if (st.phase !== 'fight') continue;
      if (t.hp <= 0 || t.rag || t.invuln > 0) continue;
      t.hp = Math.max(0, t.hp - e.d);
      const koNow = t.hp <= 0;
      ev.push({ type: 'echo', attacker: i, target: 1 - i, dmg: e.d, move: e.m, x: clamp(t.x, -11, 11), y: t.char === 0 ? 1.32 : t.char === 1 ? 1.16 : 1.22, ko: koNow });
      if (koNow) {
        const dir = t.x >= owner.x ? 1 : -1;
        ko(st, i, 1 - i, dir, MOVES[owner.char][e.m], ev);
        return;
      }
    }
  }
}

// Burning patches left by BLASTFORGE's molten ground slam: one per fighter, 2 s, small ticks.
function applyPatches(st: MatchState, ev: SimEvent[]) {
  for (let i = 0; i < 2; i++) {
    const owner = st.f[i], t = st.f[1 - i];
    if (owner.patchTicks <= 0 || owner.patchX == null || t.hp <= 0 || t.rag) continue;
    if (t.y > 0.06) continue;
    if (Math.abs(t.x - owner.patchX) > owner.patchR) continue;
    if (owner.patchTicks % FORGE_PATCH_TICK !== 0) continue;
    const dmg = FORGE_PATCH_DMG;
    t.hp = Math.max(0, t.hp - dmg);
    ev.push({ type: 'burn', attacker: i, target: 1 - i, x: t.x, y: 0.25, dmg });
    if (t.hp <= 0) {
      const dir = t.x >= owner.x ? 1 : -1;
      ko(st, i, 1 - i, dir, MOVES[owner.char].heavy, ev);
      return;
    }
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
  // KO clears any pending SHATTERED CODE echoes for both fighters.
  f.recoverLock = 0; f.echoes = [];
  t.recoverLock = 0; t.echoes = [];
}

// Compact snapshot helpers for the online room.
export function cloneState(st: MatchState): MatchState { return JSON.parse(JSON.stringify(st)) as MatchState; }
export function phaseLabel(st: MatchState): string {
  if (st.phase === 'intro') return 'ROUND ' + st.round;
  if (st.phase === 'finisher') return 'K.O.';
  return '';
}
